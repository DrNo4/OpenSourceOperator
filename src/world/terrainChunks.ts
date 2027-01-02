import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Vec } from '../art'
import {
  MAX_GPU_BASE_CUTOUTS,
  MAX_GPU_TERRAIN_CRATERS,
  TERRAIN_CRATER_TEX_H,
  TERRAIN_CRATER_TEX_W,
  enhanceWorldSurfaceMaterial,
} from '../shaders'
import {
  OPEN_WORLD_CHUNK_GRID,
  OPEN_WORLD_CHUNK_SIZE,
  OPEN_WORLD_RIM_HALF,
  bakeOpenWorldTerrainSplatBytes,
  sampleRegionWeights,
  sampleTerrainHeight,
  sampleTerrainMaterialWeights,
  sampleTerrainNormal,
} from './terrainField'

export type TerrainCraterStamp = {
  x: number
  z: number
  radius: number
  depth: number
  mode: 'he' | 'nova'
}

export type TerrainCutoutCircle = {
  cx: number
  cz: number
  radius: number
  heat?: number
}

type GpuTerrainCrater = TerrainCraterStamp & {
  heat: number
  seed: number
  baseY: number
}

export type TerrainChunkStats = {
  totalChunks: number
  lod0: number
  lod1: number
  lod2: number
  activeHeightfields: number
  totalCraters: number
}

const LOD_RES: readonly [number, number, number] = [32, 16, 8]
const CRATER_LOD_RES: readonly [number, number, number] = [96, 32, 16]
const CRATER_PHYS_RES = 64
const LOD0_DIST = 235
const LOD1_DIST = 510
const HYSTERESIS = 22
const MAX_CRATERS_PER_CHUNK = 24
const MAX_CRATER_RADIUS = 26
const MAX_ACTIVE_HEIGHTFIELDS = 16
const SKIRT_DROP = 2.6

function craterSeedFor(x: number, z: number, radius: number): number {
  const raw = Math.abs(Math.sin(x * 12.9898 + z * 78.233 + radius * 37.719) * 43758.5453)
  return (raw % 97.3) + 0.7
}

function evalTerrainHeRimFactor(dx: number, dz: number, seed: number): number {
  const ang = dx * dx + dz * dz > 1e-12 ? Math.atan2(dz, dx) : 0
  const j = Math.sin(ang * 3 + seed * 0.8) * 0.032 + Math.sin(ang * 5 + seed * 1.7) * 0.024
  return 0.94 + j
}

type ChunkState = {
  gx: number
  gz: number
  key: string
  minX: number
  minZ: number
  cx: number
  cz: number
  lod: 0 | 1 | 2
  mesh: T.Mesh
  craters: TerrainCraterStamp[]
  cutouts: TerrainCutoutCircle[]
  dirtyVisual: boolean
  dirtyPhysics: boolean
  collider: R.Collider | null
  colliderHandle: number
  pendingBroadphaseSync: boolean
  physicsLastTouch: number
  baseHeights: Float64Array | null
  baseHeights64: Float64Array | null
  baseHeights96: Float64Array | null
  baseNormals: Float32Array | null
  baseColors: Float32Array | null
}

const _tmpNrm = new V()
const _tmpReg = { sunstone: 0, redrock: 0, alkali: 0, ironspine: 0 }
const _tmpMatW = { r: 1, g: 0, b: 0, a: 0 }
const _tmpCrater = { dy: 0, scorch: 0, obsidian: 0 }
const _tmpSurface = { y: 0, nx: 0, ny: 1, nz: 0, inside: false }

/**
 * Industry-standard Chunked Terrain Grid (`10×10` chunks of `128m × 128m` = `1,280m × 1,280m`):
 * - 3 visual LOD rings (`32×32`, `16×16`, `8×8` quads) with 2.6m vertical skirt borders eliminating LOD seam cracks
 * - Streamed Rapier3D `ColliderDesc.heightfield` colliders mounted only for active chunks around player/combat (`<= 16`)
 * - Per-chunk open-terrain blast crater stamping (real walkable terrain craters + scorch/obsidian tint without consuming CSG wall slots!)
 * - Clean circular Nova mega-crater cutout support for cratered bases (switches single pad chunk to trimesh cutout seamlessly)
 */
export class TerrainChunkManager {
  readonly root = new T.Group()
  readonly material: T.MeshStandardMaterial
  readonly splatTexture: T.DataTexture
  readonly craterTexture: T.DataTexture
  private readonly craterDataBuf = new Float32Array(TERRAIN_CRATER_TEX_W * TERRAIN_CRATER_TEX_H * 4)
  private readonly uCraterCount = { value: 0 }
  private readonly uCutoutCount = { value: 0 }
  private readonly uTerrainTime = { value: 0 }
  private gpuCraters: GpuTerrainCrater[] = []
  private gpuCutouts: { cx: number; cz: number; radius: number; heat: number }[] = []
  private _craterVersion = 0
  private chunks: ChunkState[] = []
  private chunkMap = new Map<string, ChunkState>()
  private colliderHandles = new Set<number>()
  private pendingSyncChunks = new Set<ChunkState>()
  private readonly _desiredPhysics = new Set<ChunkState>()
  private readonly _nonDesiredMounted: ChunkState[] = []
  private frameCounter = 0

  get craterVersion(): number {
    return this._craterVersion
  }

  get activeGpuCraterCount(): number {
    return this.gpuCraters.length
  }

  get maxActiveCraterHeat(): number {
    let m = 0
    for (let i = 0; i < this.gpuCraters.length; i++) {
      if (this.gpuCraters[i].heat > m) m = this.gpuCraters[i].heat
    }
    return m
  }

  constructor(
    parent: T.Object3D,
    private world: R.World,
  ) {
    this.root.name = 'openWorldTerrain'
    parent.add(this.root)

    // Bake 512×512 linear world-space splat texture (crisp roads, dry arroyos, cavity AO, alkali brine)
    const splatSize = 512
    const splatBytes = bakeOpenWorldTerrainSplatBytes(splatSize)
    this.splatTexture = new T.DataTexture(splatBytes, splatSize, splatSize, T.RGBAFormat)
    this.splatTexture.colorSpace = T.NoColorSpace
    this.splatTexture.magFilter = T.LinearFilter
    this.splatTexture.minFilter = T.LinearMipmapLinearFilter
    this.splatTexture.generateMipmaps = true
    this.splatTexture.wrapS = T.ClampToEdgeWrapping
    this.splatTexture.wrapT = T.ClampToEdgeWrapping
    this.splatTexture.needsUpdate = true

    // GPU per-pixel crater & base-cutout DataTexture (128×4 RGBA FloatType: obsidian bowls, jagged HE scorch, cooling heat)
    this.craterTexture = new T.DataTexture(
      this.craterDataBuf,
      TERRAIN_CRATER_TEX_W,
      TERRAIN_CRATER_TEX_H,
      T.RGBAFormat,
      T.FloatType,
    )
    this.craterTexture.minFilter = T.NearestFilter
    this.craterTexture.magFilter = T.NearestFilter
    this.craterTexture.wrapS = T.ClampToEdgeWrapping
    this.craterTexture.wrapT = T.ClampToEdgeWrapping
    this.craterTexture.generateMipmaps = false
    this.craterTexture.flipY = false
    this.craterTexture.needsUpdate = true

    this.material = new T.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.03,
      envMapIntensity: 0.68,
      side: T.FrontSide,
    })
    enhanceWorldSurfaceMaterial(this.material, 'terrain', {
      splatMap: this.splatTexture,
      uTime: this.uTerrainTime,
      craterTex: this.craterTexture,
      uCraterCount: this.uCraterCount,
      uCutoutCount: this.uCutoutCount,
    })

    for (let gz = 0; gz < OPEN_WORLD_CHUNK_GRID; gz++) {
      for (let gx = 0; gx < OPEN_WORLD_CHUNK_GRID; gx++) {
        const minX = -OPEN_WORLD_RIM_HALF + gx * OPEN_WORLD_CHUNK_SIZE
        const minZ = -OPEN_WORLD_RIM_HALF + gz * OPEN_WORLD_CHUNK_SIZE
        const cx = minX + OPEN_WORLD_CHUNK_SIZE * 0.5
        const cz = minZ + OPEN_WORLD_CHUNK_SIZE * 0.5
        const key = `${gx},${gz}`
        const mesh = new T.Mesh(new T.BufferGeometry(), this.material)
        mesh.castShadow = false
        mesh.receiveShadow = true
        mesh.frustumCulled = true
        mesh.userData.noCarve = true
        mesh.userData.isTerrainChunk = true
        this.root.add(mesh)

        const ch: ChunkState = {
          gx,
          gz,
          key,
          minX,
          minZ,
          cx,
          cz,
          lod: 2,
          mesh,
          craters: [],
          cutouts: [],
          dirtyVisual: true,
          dirtyPhysics: false,
          collider: null,
          colliderHandle: -1,
          pendingBroadphaseSync: false,
          physicsLastTouch: 0,
          baseHeights: null,
          baseHeights64: null,
          baseHeights96: null,
          baseNormals: null,
          baseColors: null,
        }
        this.chunks.push(ch)
        this.chunkMap.set(key, ch)
      }
    }
  }

  /** Fast check if a Rapier collider handle belongs to any streamed terrain chunk. */
  isTerrainCollider(handle: number): boolean {
    return this.colliderHandles.has(handle)
  }

  /** Fast O(1) check whether the terrain chunk at `(x, z)` currently has a mounted Rapier collider. */
  hasPhysicsAt(x: number, z: number): boolean {
    return !!this.getChunk(this.chunkGx(x), this.chunkGz(z))?.collider
  }

  /** True if any terrain heightfield/trimesh collider was mounted or replaced since the last `world.step()`. */
  hasPendingBroadphaseSync(): boolean {
    return this.pendingSyncChunks.size > 0
  }

  /** True if the terrain chunk covering `(x, z)` was just mounted/replaced and is not yet indexed in `world.broadPhase`. */
  isPendingBroadphaseAt(x: number, z: number): boolean {
    if (this.pendingSyncChunks.size === 0) return false
    return !!this.getChunk(this.chunkGx(x), this.chunkGz(z))?.pendingBroadphaseSync
  }

  /**
   * Exact surface Y of a freshly mounted/rebuilt terrain chunk collider at `(x, z)` before `world.step()`
   * inserts it into `world.broadPhase`, or `null` if `(x, z)` is not on a pending chunk (or lies in a cutout).
   */
  samplePendingColliderY(x: number, z: number): number | null {
    if (this.pendingSyncChunks.size === 0) return null
    const ch = this.getChunk(this.chunkGx(x), this.chunkGz(z))
    if (!ch || !ch.pendingBroadphaseSync || !ch.collider || !ch.collider.isValid() || !ch.collider.isEnabled()) {
      return null
    }
    const originY = this.sampleHeightWithCraters(x, z) + 12
    const ray = new R.Ray({ x, y: originY, z }, { x: 0, y: -1, z: 0 })
    const toi = ch.collider.castRay(ray, 48, true)
    if (toi >= 0 && toi <= 48) {
      return originY - toi
    }
    return null
  }

  /** Called right after `world.step()` once Rapier has indexed all newly mounted terrain colliders into broadPhase. */
  markBroadphaseSynced() {
    if (this.pendingSyncChunks.size === 0) return
    for (const ch of this.pendingSyncChunks) ch.pendingBroadphaseSync = false
    this.pendingSyncChunks.clear()
  }

  private passesPendingQueryFilter(
    filterFlags?: R.QueryFilterFlags,
    filterGroups?: number,
  ): boolean {
    if (filterFlags !== undefined && (filterFlags & R.QueryFilterFlags.EXCLUDE_FIXED) !== 0) return false
    if (filterGroups !== undefined) {
      const qFilter = filterGroups & 0xffff
      const qMember = (filterGroups >>> 16) & 0xffff
      if (qFilter === 0 || qMember === 0) return false
    }
    return true
  }

  /**
   * Exact same-tick Rapier collider raycast against ONLY freshly mounted/replaced terrain chunks
   * not yet indexed into `world.broadPhase` (cleared on the next normal `world.step()`).
   * Avoids calling `world.timestep = 0; world.step()` mid-tick, which blows up Rapier's contact solver!
   */
  castRayPending(
    ray: R.Ray,
    maxToi: number,
    solid: boolean,
    filterFlags?: R.QueryFilterFlags,
    filterGroups?: number,
    excludeColliderHandle?: number,
    filterPredicate?: (handle: number) => boolean,
  ): R.RayColliderHit | null {
    if (this.pendingSyncChunks.size === 0 || !this.passesPendingQueryFilter(filterFlags, filterGroups)) {
      return null
    }
    let bestCol: R.Collider | null = null
    let bestToi = maxToi
    for (const ch of this.pendingSyncChunks) {
      const col = ch.collider
      if (!col || !col.isValid() || !col.isEnabled()) continue
      if (excludeColliderHandle !== undefined && ch.colliderHandle === excludeColliderHandle) continue
      if (filterPredicate && !filterPredicate(ch.colliderHandle)) continue
      const toi = col.castRay(ray, bestToi, solid)
      if (toi >= 0 && toi <= bestToi) {
        bestToi = toi
        bestCol = col
      }
    }
    return bestCol ? new R.RayColliderHit(bestCol, bestToi) : null
  }

  castRayAndGetNormalPending(
    ray: R.Ray,
    maxToi: number,
    solid: boolean,
    filterFlags?: R.QueryFilterFlags,
    filterGroups?: number,
    excludeColliderHandle?: number,
    filterPredicate?: (handle: number) => boolean,
  ): R.RayColliderIntersection | null {
    if (this.pendingSyncChunks.size === 0 || !this.passesPendingQueryFilter(filterFlags, filterGroups)) {
      return null
    }
    let bestCol: R.Collider | null = null
    let bestInter: R.RayIntersection | null = null
    let bestToi = maxToi
    for (const ch of this.pendingSyncChunks) {
      const col = ch.collider
      if (!col || !col.isValid() || !col.isEnabled()) continue
      if (excludeColliderHandle !== undefined && ch.colliderHandle === excludeColliderHandle) continue
      if (filterPredicate && !filterPredicate(ch.colliderHandle)) continue
      const inter = col.castRayAndGetNormal(ray, bestToi, solid)
      if (inter && inter.timeOfImpact >= 0 && inter.timeOfImpact <= bestToi) {
        bestToi = inter.timeOfImpact
        bestCol = col
        bestInter = inter
      }
    }
    return bestCol && bestInter
      ? new R.RayColliderIntersection(
          bestCol,
          bestInter.timeOfImpact,
          bestInter.normal,
          bestInter.featureType,
          bestInter.featureId,
        )
      : null
  }

  private chunkGx(x: number): number {
    return Math.max(
      0,
      Math.min(OPEN_WORLD_CHUNK_GRID - 1, Math.floor((x + OPEN_WORLD_RIM_HALF) / OPEN_WORLD_CHUNK_SIZE)),
    )
  }

  private chunkGz(z: number): number {
    return Math.max(
      0,
      Math.min(OPEN_WORLD_CHUNK_GRID - 1, Math.floor((z + OPEN_WORLD_RIM_HALF) / OPEN_WORLD_CHUNK_SIZE)),
    )
  }

  private getChunk(gx: number, gz: number): ChunkState | undefined {
    if (gx < 0 || gx >= OPEN_WORLD_CHUNK_GRID || gz < 0 || gz >= OPEN_WORLD_CHUNK_GRID) return undefined
    return this.chunks[gz * OPEN_WORLD_CHUNK_GRID + gx]
  }

  /** Lazily cache exact immutable 33×33 LOD0 base heights once per visited chunk (shared by visuals & physics). */
  private ensureBaseHeights(ch: ChunkState): Float64Array {
    if (ch.baseHeights) return ch.baseHeights
    const res = LOD_RES[0]
    const n = res + 1
    const step = OPEN_WORLD_CHUNK_SIZE / res
    const heights = new Float64Array(n * n)
    for (let iz = 0; iz <= res; iz++) {
      const wz = ch.minZ + iz * step
      const rowBase = iz * n
      for (let ix = 0; ix <= res; ix++) {
        heights[rowBase + ix] = sampleTerrainHeight(ch.minX + ix * step, wz)
      }
    }
    ch.baseHeights = heights
    return heights
  }

  /** Lazily cache exact immutable 65×65 physics (2.0m) base heights ONLY on cratered/cutout chunks! */
  private ensureBaseHeights64(ch: ChunkState): Float64Array {
    if (ch.baseHeights64) return ch.baseHeights64
    const res = CRATER_PHYS_RES
    const n = res + 1
    const step = OPEN_WORLD_CHUNK_SIZE / res
    const heights = new Float64Array(n * n)
    for (let iz = 0; iz <= res; iz++) {
      const wz = ch.minZ + iz * step
      const rowBase = iz * n
      for (let ix = 0; ix <= res; ix++) {
        heights[rowBase + ix] = sampleTerrainHeight(ch.minX + ix * step, wz)
      }
    }
    ch.baseHeights64 = heights
    return heights
  }

  /** Lazily cache exact immutable 97×97 high-res visual (1.33m) base heights ONLY on cratered/cutout LOD0 chunks! */
  private ensureBaseHeights96(ch: ChunkState): Float64Array {
    if (ch.baseHeights96) return ch.baseHeights96
    const res = CRATER_LOD_RES[0]
    const n = res + 1
    const step = OPEN_WORLD_CHUNK_SIZE / res
    const heights = new Float64Array(n * n)
    for (let iz = 0; iz <= res; iz++) {
      const wz = ch.minZ + iz * step
      const rowBase = iz * n
      for (let ix = 0; ix <= res; ix++) {
        heights[rowBase + ix] = sampleTerrainHeight(ch.minX + ix * step, wz)
      }
    }
    ch.baseHeights96 = heights
    return heights
  }

  /** Lazily cache immutable 33×33 LOD0 base normals & pre-scorch albedo RGB (reused across craters & LOD swaps). */
  private ensureBaseVisuals(ch: ChunkState): {
    heights: Float64Array
    normals: Float32Array
    colors: Float32Array
  } {
    const heights = this.ensureBaseHeights(ch)
    if (ch.baseNormals && ch.baseColors) {
      return { heights, normals: ch.baseNormals, colors: ch.baseColors }
    }
    const res = LOD_RES[0]
    const n = res + 1
    const step = OPEN_WORLD_CHUNK_SIZE / res
    const normals = new Float32Array(n * n * 3)
    const colors = new Float32Array(n * n * 3)
    for (let iz = 0; iz <= res; iz++) {
      const wz = ch.minZ + iz * step
      for (let ix = 0; ix <= res; ix++) {
        const wx = ch.minX + ix * step
        const vi = iz * n + ix
        sampleTerrainNormal(wx, wz, _tmpNrm)
        normals[vi * 3] = _tmpNrm.x
        normals[vi * 3 + 1] = _tmpNrm.y
        normals[vi * 3 + 2] = _tmpNrm.z

        const reg = sampleRegionWeights(wx, wz, _tmpReg)
        const mw = sampleTerrainMaterialWeights(wx, wz, _tmpMatW)

        // Physically calibrated LINEAR vertex albedos (prevents sRGB-in-linear whiteout under HDR sun!)
        const sandR = 0.56 * reg.sunstone + 0.46 * reg.redrock + 0.52 * reg.alkali + 0.23 * reg.ironspine
        const sandG = 0.32 * reg.sunstone + 0.17 * reg.redrock + 0.38 * reg.alkali + 0.155 * reg.ironspine
        const sandB = 0.135 * reg.sunstone + 0.08 * reg.redrock + 0.24 * reg.alkali + 0.115 * reg.ironspine

        const rockR = 0.34 * (1 - reg.ironspine * 0.55)
        const rockG = 0.135 * (1 - reg.ironspine * 0.42)
        const rockB = 0.072 * (1 - reg.ironspine * 0.24)

        colors[vi * 3] = sandR * mw.r + rockR * mw.g + 0.48 * mw.b + 0.105 * mw.a
        colors[vi * 3 + 1] = sandG * mw.r + rockG * mw.g + 0.41 * mw.b + 0.112 * mw.a
        colors[vi * 3 + 2] = sandB * mw.r + rockB * mw.g + 0.31 * mw.b + 0.122 * mw.a
      }
    }
    ch.baseNormals = normals
    ch.baseColors = colors
    return { heights, normals, colors }
  }

  /** Evaluate exact deformed terrain height at `(x, z)` including stamped open-world blast craters! */
  sampleHeightWithCraters(x: number, z: number): number {
    let h = sampleTerrainHeight(x, z)
    const ch = this.getChunk(this.chunkGx(x), this.chunkGz(z))
    if (!ch || ch.craters.length === 0) return h
    h += this.computeCraterOffset(ch, x, z, _tmpCrater).dy
    return h
  }

  /** Exact terrain height + upward surface normal + crater-interior flag at `(x, z)` for rubble & barrier conforming! */
  sampleSurfaceWithCraters(
    x: number,
    z: number,
  ): { y: number; nx: number; ny: number; nz: number; inside: boolean } {
    const ch = this.getChunk(this.chunkGx(x), this.chunkGz(z))
    const baseH = sampleTerrainHeight(x, z)
    let dy = 0
    if (ch && ch.craters.length > 0) {
      dy = this.computeCraterOffset(ch, x, z, _tmpCrater).dy
    }
    const y = baseH + dy
    const eps = 0.35
    const hL = this.sampleHeightWithCraters(x - eps, z)
    const hR = this.sampleHeightWithCraters(x + eps, z)
    const hD = this.sampleHeightWithCraters(x, z - eps)
    const hU = this.sampleHeightWithCraters(x, z + eps)
    const gx = (hR - hL) / (2 * eps)
    const gz = (hU - hD) / (2 * eps)
    const invL = 1 / Math.hypot(gx, 1, gz)
    _tmpSurface.y = y
    _tmpSurface.nx = -gx * invL
    _tmpSurface.ny = invL
    _tmpSurface.nz = -gz * invL
    _tmpSurface.inside = dy < -0.05
    return _tmpSurface
  }

  private computeCraterOffset(
    ch: ChunkState,
    x: number,
    z: number,
    out = _tmpCrater,
  ): { dy: number; scorch: number; obsidian: number } {
    let dy = 0
    let scorch = 0
    let obsidian = 0
    const craters = ch.craters
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i]
      const dx = x - c.x
      const dz = z - c.z
      const outer = c.radius * (c.mode === 'nova' ? 1.05 : 1.56)
      const dSq = dx * dx + dz * dz
      if (dSq >= outer * outer) continue
      const d = Math.sqrt(dSq)
      if (c.mode === 'nova') {
        const u = d / c.radius
        if (u < 1.0) {
          // Forever War exact constant-curvature spherical cap vaporization (smooth crisp beveled lip, zero vertical cliff sawtooth!)
          const rCap = (c.radius * c.radius + c.depth * c.depth) / Math.max(0.001, 2 * c.depth)
          const yCap = rCap - c.depth
          const dep = Math.min(0, yCap - Math.sqrt(Math.max(1e-4, rCap * rCap - dSq)))
          if (dep < dy) dy = dep
          obsidian = Math.max(obsidian, Math.min(1, (1 - u * 0.5) * 1.25))
        }
      } else {
        const seed = craterSeedFor(c.x, c.z, c.radius)
        const effR = Math.max(0.25, c.radius * evalTerrainHeRimFactor(dx, dz, seed))
        const u = d / effR
        if (u < 1.0) {
          // Smooth C1-continuous concave blast pit (zero lip step-discontinuity -> zero polygon sawtooth!)
          const t = 1 - u * u
          const dep = -c.depth * t * (0.44 + 0.56 * t)
          if (dep < dy) dy = dep
          scorch = Math.max(scorch, Math.min(1, (1 - u * 0.45) * 1.2))
        } else if (u < 1.52) {
          // Broad C1-continuous natural blasted-earth ejecta berm (0 at u=1.0, smooth peak at u=1.17, 0 at u=1.52)
          const bT = (u - 1.0) / 0.52
          const mound = 4 * bT * (1 - bT) * (1 - bT)
          dy += mound * c.depth * 0.22
          scorch = Math.max(scorch, (1 - bT) * 0.72)
        }
      }
    }
    out.dy = dy
    out.scorch = scorch
    out.obsidian = obsidian
    return out
  }

  private isInsideCutout(ch: ChunkState, x: number, z: number): boolean {
    for (let i = 0; i < ch.cutouts.length; i++) {
      const c = ch.cutouts[i]
      const dx = x - c.cx
      const dz = z - c.cz
      // Cut terrain out to `c.radius + 0.85` so innermost kept vertices stay >= `c.radius - 0.09`
      // while the 64-segment circular obsidian collar covers cleanly out to `c.radius + 3.2` — ZERO rim poke-through!
      const rCut = c.radius + 0.85
      if (dx * dx + dz * dz < rCut * rCut) return true
    }
    return false
  }

  private isVertexNearCraterOrCutout(ch: ChunkState, wx: number, wz: number, step: number): boolean {
    const padStep = step * 1.5 + 2.0
    for (let i = 0; i < ch.craters.length; i++) {
      const c = ch.craters[i]
      const lim = c.radius * 1.88 + padStep
      const dx = wx - c.x
      const dz = wz - c.z
      if (dx * dx + dz * dz <= lim * lim) return true
    }
    for (let i = 0; i < ch.cutouts.length; i++) {
      const cut = ch.cutouts[i]
      const lim = cut.radius + 6.5 + padStep
      const dx = wx - cut.cx
      const dz = wz - cut.cz
      if (dx * dx + dz * dz <= lim * lim) return true
    }
    return false
  }

  /** Build seam-free skirted LOD chunk mesh (`res×res` interior quads + 4 edge drop skirts). */
  private rebuildChunkMesh(ch: ChunkState) {
    const hasCraters = ch.craters.length > 0
    const hasCutouts = ch.cutouts.length > 0
    const highRes = hasCraters || hasCutouts
    const res = highRes ? CRATER_LOD_RES[ch.lod] : LOD_RES[ch.lod]
    const n = res + 1
    const step = OPEN_WORLD_CHUNK_SIZE / res
    const topVertCount = n * n
    const skirtVertCount = 4 * n
    const totalVerts = topVertCount + skirtVertCount

    const positions = new Float32Array(totalVerts * 3)
    const normals = new Float32Array(totalVerts * 3)
    const colors = new Float32Array(totalVerts * 3)
    const uvs = new Float32Array(totalVerts * 2)
    const craterProx = new Float32Array(totalVerts)

    const baseRes = LOD_RES[0]
    const baseN = baseRes + 1
    const useCache =
      res >= baseRes || !!(ch.baseNormals && ch.baseColors && ch.baseHeights)
    const cached = useCache ? this.ensureBaseVisuals(ch) : null
    const heightsHi = res === CRATER_LOD_RES[0] ? this.ensureBaseHeights96(ch) : null
    const nHi = CRATER_LOD_RES[0] + 1

    for (let iz = 0; iz <= res; iz++) {
      const wz = ch.minZ + iz * step
      for (let ix = 0; ix <= res; ix++) {
        const wx = ch.minX + ix * step
        const vi = iz * n + ix
        let h: number
        let cr: number
        let cg: number
        let cb: number
        if (heightsHi && cached) {
          // Adaptive 96×96 (1.33m) cratered/cutout LOD0: ultra-smooth crater curvature + fast bilinear base colors/normals
          h = heightsHi[iz * nHi + ix]
          const gx = (ix * baseRes) / res
          const gz = (iz * baseRes) / res
          const x0 = Math.min(baseRes, Math.floor(gx))
          const z0 = Math.min(baseRes, Math.floor(gz))
          const x1 = Math.min(baseRes, x0 + 1)
          const z1 = Math.min(baseRes, z0 + 1)
          const tx = gx - x0
          const tz = gz - z0
          const w00 = (1 - tx) * (1 - tz)
          const w10 = tx * (1 - tz)
          const w01 = (1 - tx) * tz
          const w11 = tx * tz
          const i00 = (z0 * baseN + x0) * 3
          const i10 = (z0 * baseN + x1) * 3
          const i01 = (z1 * baseN + x0) * 3
          const i11 = (z1 * baseN + x1) * 3
          const nx =
            cached.normals[i00] * w00 +
            cached.normals[i10] * w10 +
            cached.normals[i01] * w01 +
            cached.normals[i11] * w11
          const ny =
            cached.normals[i00 + 1] * w00 +
            cached.normals[i10 + 1] * w10 +
            cached.normals[i01 + 1] * w01 +
            cached.normals[i11 + 1] * w11
          const nz =
            cached.normals[i00 + 2] * w00 +
            cached.normals[i10 + 2] * w10 +
            cached.normals[i01 + 2] * w01 +
            cached.normals[i11 + 2] * w11
          const nLen = Math.hypot(nx, ny, nz) || 1
          normals[vi * 3] = nx / nLen
          normals[vi * 3 + 1] = ny / nLen
          normals[vi * 3 + 2] = nz / nLen
          cr =
            cached.colors[i00] * w00 +
            cached.colors[i10] * w10 +
            cached.colors[i01] * w01 +
            cached.colors[i11] * w11
          cg =
            cached.colors[i00 + 1] * w00 +
            cached.colors[i10 + 1] * w10 +
            cached.colors[i01 + 1] * w01 +
            cached.colors[i11 + 1] * w11
          cb =
            cached.colors[i00 + 2] * w00 +
            cached.colors[i10 + 2] * w10 +
            cached.colors[i01 + 2] * w01 +
            cached.colors[i11 + 2] * w11
        } else if (cached) {
          const stride = baseRes / res
          const svi = iz * stride * baseN + ix * stride
          h = cached.heights[svi]
          normals[vi * 3] = cached.normals[svi * 3]
          normals[vi * 3 + 1] = cached.normals[svi * 3 + 1]
          normals[vi * 3 + 2] = cached.normals[svi * 3 + 2]
          cr = cached.colors[svi * 3]
          cg = cached.colors[svi * 3 + 1]
          cb = cached.colors[svi * 3 + 2]
        } else {
          h = sampleTerrainHeight(wx, wz)
          sampleTerrainNormal(wx, wz, _tmpNrm)
          normals[vi * 3] = _tmpNrm.x
          normals[vi * 3 + 1] = _tmpNrm.y
          normals[vi * 3 + 2] = _tmpNrm.z

          const reg = sampleRegionWeights(wx, wz, _tmpReg)
          const mw = sampleTerrainMaterialWeights(wx, wz, _tmpMatW)

          // Physically calibrated LINEAR vertex albedos (matches ensureBaseVisuals 1:1)
          const sandR = 0.56 * reg.sunstone + 0.46 * reg.redrock + 0.52 * reg.alkali + 0.23 * reg.ironspine
          const sandG = 0.32 * reg.sunstone + 0.17 * reg.redrock + 0.38 * reg.alkali + 0.155 * reg.ironspine
          const sandB = 0.135 * reg.sunstone + 0.08 * reg.redrock + 0.24 * reg.alkali + 0.115 * reg.ironspine

          const rockR = 0.34 * (1 - reg.ironspine * 0.55)
          const rockG = 0.135 * (1 - reg.ironspine * 0.42)
          const rockB = 0.072 * (1 - reg.ironspine * 0.24)

          cr = sandR * mw.r + rockR * mw.g + 0.48 * mw.b + 0.105 * mw.a
          cg = sandG * mw.r + rockG * mw.g + 0.41 * mw.b + 0.112 * mw.a
          cb = sandB * mw.r + rockB * mw.g + 0.31 * mw.b + 0.122 * mw.a
        }

        if (hasCraters) {
          const co = this.computeCraterOffset(ch, wx, wz, _tmpCrater)
          h += co.dy
          // Deep linear software-mode vertex fallback (hardware GPU shader renders full per-pixel obsidian & soot!)
          if (co.scorch > 0) {
            cr = cr * (1 - co.scorch * 0.84) + 0.045 * co.scorch * 0.84
            cg = cg * (1 - co.scorch * 0.85) + 0.036 * co.scorch * 0.85
            cb = cb * (1 - co.scorch * 0.86) + 0.030 * co.scorch * 0.86
          }
          if (co.obsidian > 0) {
            cr = cr * (1 - co.obsidian * 0.94) + 0.020 * co.obsidian * 0.94
            cg = cg * (1 - co.obsidian * 0.94) + 0.020 * co.obsidian * 0.94
            cb = cb * (1 - co.obsidian * 0.92) + 0.026 * co.obsidian * 0.92
          }
        }

        if (highRes && this.isVertexNearCraterOrCutout(ch, wx, wz, step)) {
          craterProx[vi] = 1.0
        }

        positions[vi * 3] = wx
        positions[vi * 3 + 1] = h
        positions[vi * 3 + 2] = wz

        uvs[vi * 2] = wx * 0.0625
        uvs[vi * 2 + 1] = wz * 0.0625

        colors[vi * 3] = cr
        colors[vi * 3 + 1] = cg
        colors[vi * 3 + 2] = cb
      }
    }

    // Recompute exact smooth normals around craters so blast depressions catch dramatic sunlight!
    if (hasCraters) {
      for (let iz = 1; iz < res; iz++) {
        for (let ix = 1; ix < res; ix++) {
          const vi = iz * n + ix
          const hL = positions[(vi - 1) * 3 + 1]
          const hR = positions[(vi + 1) * 3 + 1]
          const hD = positions[(vi - n) * 3 + 1]
          const hU = positions[(vi + n) * 3 + 1]
          _tmpNrm.set(hL - hR, 2 * step, hD - hU).normalize()
          normals[vi * 3] = _tmpNrm.x
          normals[vi * 3 + 1] = _tmpNrm.y
          normals[vi * 3 + 2] = _tmpNrm.z
        }
      }
    }

    const maxIndices = res * res * 6 + 4 * res * 6
    const indices = new Uint16Array(maxIndices)
    let idxWrite = 0
    for (let iz = 0; iz < res; iz++) {
      const cellMidZ = ch.minZ + (iz + 0.5) * step
      for (let ix = 0; ix < res; ix++) {
        if (hasCutouts) {
          const cellMidX = ch.minX + (ix + 0.5) * step
          if (this.isInsideCutout(ch, cellMidX, cellMidZ)) continue
        }
        const a = iz * n + ix
        const b = a + 1
        const c = a + n
        const d = c + 1
        indices[idxWrite++] = a
        indices[idxWrite++] = c
        indices[idxWrite++] = b
        indices[idxWrite++] = b
        indices[idxWrite++] = c
        indices[idxWrite++] = d
      }
    }

    // Add 4 border drop skirts (industry-standard LOD crack elimination!)
    let sv = topVertCount
    const copySkirtVert = (srcVi: number) => {
      positions[sv * 3] = positions[srcVi * 3]
      positions[sv * 3 + 1] = positions[srcVi * 3 + 1] - SKIRT_DROP
      positions[sv * 3 + 2] = positions[srcVi * 3 + 2]
      normals[sv * 3] = normals[srcVi * 3]
      normals[sv * 3 + 1] = normals[srcVi * 3 + 1]
      normals[sv * 3 + 2] = normals[srcVi * 3 + 2]
      colors[sv * 3] = colors[srcVi * 3]
      colors[sv * 3 + 1] = colors[srcVi * 3 + 1]
      colors[sv * 3 + 2] = colors[srcVi * 3 + 2]
      uvs[sv * 2] = uvs[srcVi * 2]
      uvs[sv * 2 + 1] = uvs[srcVi * 2 + 1]
      craterProx[sv] = craterProx[srcVi]
      return sv++
    }

    // North edge (iz = 0, ix = 0..res)
    const northBase = sv
    for (let ix = 0; ix <= res; ix++) copySkirtVert(ix)
    for (let ix = 0; ix < res; ix++) {
      if (hasCutouts && this.isInsideCutout(ch, ch.minX + (ix + 0.5) * step, ch.minZ)) continue
      const t0 = ix
      const t1 = ix + 1
      const s0 = northBase + ix
      const s1 = s0 + 1
      indices[idxWrite++] = t0
      indices[idxWrite++] = t1
      indices[idxWrite++] = s0
      indices[idxWrite++] = t1
      indices[idxWrite++] = s1
      indices[idxWrite++] = s0
    }
    // South edge (iz = res, ix = 0..res)
    const southBase = sv
    for (let ix = 0; ix <= res; ix++) copySkirtVert(res * n + ix)
    for (let ix = 0; ix < res; ix++) {
      if (
        hasCutouts &&
        this.isInsideCutout(ch, ch.minX + (ix + 0.5) * step, ch.minZ + OPEN_WORLD_CHUNK_SIZE)
      ) {
        continue
      }
      const t0 = res * n + ix
      const t1 = t0 + 1
      const s0 = southBase + ix
      const s1 = s0 + 1
      indices[idxWrite++] = t0
      indices[idxWrite++] = s0
      indices[idxWrite++] = t1
      indices[idxWrite++] = t1
      indices[idxWrite++] = s0
      indices[idxWrite++] = s1
    }
    // West edge (ix = 0, iz = 0..res)
    const westBase = sv
    for (let iz = 0; iz <= res; iz++) copySkirtVert(iz * n)
    for (let iz = 0; iz < res; iz++) {
      if (hasCutouts && this.isInsideCutout(ch, ch.minX, ch.minZ + (iz + 0.5) * step)) continue
      const t0 = iz * n
      const t1 = (iz + 1) * n
      const s0 = westBase + iz
      const s1 = s0 + 1
      indices[idxWrite++] = t0
      indices[idxWrite++] = s0
      indices[idxWrite++] = t1
      indices[idxWrite++] = t1
      indices[idxWrite++] = s0
      indices[idxWrite++] = s1
    }
    // East edge (ix = res, iz = 0..res)
    const eastBase = sv
    for (let iz = 0; iz <= res; iz++) copySkirtVert(iz * n + res)
    for (let iz = 0; iz < res; iz++) {
      if (
        hasCutouts &&
        this.isInsideCutout(ch, ch.minX + OPEN_WORLD_CHUNK_SIZE, ch.minZ + (iz + 0.5) * step)
      ) {
        continue
      }
      const t0 = iz * n + res
      const t1 = (iz + 1) * n + res
      const s0 = eastBase + iz
      const s1 = s0 + 1
      indices[idxWrite++] = t0
      indices[idxWrite++] = t1
      indices[idxWrite++] = s0
      indices[idxWrite++] = t1
      indices[idxWrite++] = s1
      indices[idxWrite++] = s0
    }

    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(positions, 3))
    geo.setAttribute('normal', new T.BufferAttribute(normals, 3))
    geo.setAttribute('color', new T.BufferAttribute(colors, 3))
    geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
    geo.setAttribute('aCraterProx', new T.BufferAttribute(craterProx, 1))
    geo.setIndex(new T.BufferAttribute(idxWrite === maxIndices ? indices : indices.subarray(0, idxWrite), 1))
    geo.computeBoundingSphere()
    geo.computeBoundingBox()

    ch.mesh.geometry.dispose()
    ch.mesh.geometry = geo
    ch.dirtyVisual = false
  }

  /**
   * Mount/rebuild Rapier3D physics collider for this chunk:
   * - Untouched chunks use fast 32×32 (4m) `ColliderDesc.heightfield`; cratered/cutout chunks upgrade
   *   seamlessly to 64×64 (2m) matching LOD0 1:1 so even small M-RPG & barrel craters are genuinely walkable!
   * - Column-major indexing: `heights[ix * (nrows + 1) + iz]` (`ix` along X, `iz` along Z!).
   * - Chunks with active Nova circular cutouts use a matching perforated 64×64 `ColliderDesc.trimesh`.
   */
  private mountChunkCollider(ch: ChunkState) {
    this.unmountChunkCollider(ch)
    const hasCraters = ch.craters.length > 0
    const highRes = hasCraters || ch.cutouts.length > 0
    const res = highRes ? CRATER_PHYS_RES : LOD_RES[0]
    const step = OPEN_WORLD_CHUNK_SIZE / res
    const baseHeights = highRes ? this.ensureBaseHeights64(ch) : this.ensureBaseHeights(ch)
    const n = res + 1

    if (ch.cutouts.length > 0) {
      const verts = new Float32Array(n * n * 3)
      for (let iz = 0; iz <= res; iz++) {
        const wz = ch.minZ + iz * step
        const rowBase = iz * n
        for (let ix = 0; ix <= res; ix++) {
          const wx = ch.minX + ix * step
          const vi = rowBase + ix
          let h = baseHeights[vi]
          if (hasCraters) h += this.computeCraterOffset(ch, wx, wz, _tmpCrater).dy
          verts[vi * 3] = wx
          verts[vi * 3 + 1] = h
          verts[vi * 3 + 2] = wz
        }
      }
      const idx = new Uint32Array(res * res * 6)
      let idxWrite = 0
      for (let iz = 0; iz < res; iz++) {
        const cz = ch.minZ + (iz + 0.5) * step
        for (let ix = 0; ix < res; ix++) {
          const cx = ch.minX + (ix + 0.5) * step
          if (this.isInsideCutout(ch, cx, cz)) continue
          const a = iz * n + ix
          const b = a + 1
          const c = a + n
          const d = c + 1
          idx[idxWrite++] = a
          idx[idxWrite++] = c
          idx[idxWrite++] = b
          idx[idxWrite++] = b
          idx[idxWrite++] = c
          idx[idxWrite++] = d
        }
      }
      const col = this.world.createCollider(
        R.ColliderDesc.trimesh(verts, idxWrite === idx.length ? idx : idx.subarray(0, idxWrite)),
      )
      ch.collider = col
      ch.colliderHandle = col.handle
      this.colliderHandles.add(col.handle)
    } else {
      const nrows = res // Z cells
      const ncols = res // X cells
      const heights = new Float32Array((nrows + 1) * (ncols + 1))
      for (let ix = 0; ix <= ncols; ix++) {
        const wx = ch.minX + ix * step
        const colBase = ix * (nrows + 1)
        for (let iz = 0; iz <= nrows; iz++) {
          const wz = ch.minZ + iz * step
          let h = baseHeights[iz * n + ix]
          if (hasCraters) h += this.computeCraterOffset(ch, wx, wz, _tmpCrater).dy
          heights[colBase + iz] = h
        }
      }
      const desc = R.ColliderDesc.heightfield(nrows, ncols, heights, {
        x: OPEN_WORLD_CHUNK_SIZE,
        y: 1.0,
        z: OPEN_WORLD_CHUNK_SIZE,
      }).setTranslation(ch.cx, 0, ch.cz)
      const col = this.world.createCollider(desc)
      ch.collider = col
      ch.colliderHandle = col.handle
      this.colliderHandles.add(col.handle)
    }
    ch.pendingBroadphaseSync = true
    this.pendingSyncChunks.add(ch)
    ch.dirtyPhysics = false
  }

  private syncBroadphase() {
    // Propagate collider metadata without EVER stepping `world.step()` with `dt = 0` mid-tick!
    // (Stepping Rapier with dt=0 blows up contact/joint penetration bias and launches awake ragdolls sky-high.)
    // Same-tick raycasts hit newly created chunks via `castRayPending` / `castRayAndGetNormalPending` until the
    // single normal end-of-tick `world.step()` indexes them into `world.broadPhase` and calls `markBroadphaseSynced()`.
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  private unmountChunkCollider(ch: ChunkState) {
    if (!ch.collider) return
    this.colliderHandles.delete(ch.colliderHandle)
    if (ch.pendingBroadphaseSync) {
      ch.pendingBroadphaseSync = false
      this.pendingSyncChunks.delete(ch)
    }
    // Pass wakeUp=false: never wake sleeping corpses/props 100m away on an untouched corner of a 128m chunk
    // (or drop distant sleeping corpses into the void on eviction); Sandbox.wakeDynamicBodiesNear wakes local blast bodies!
    this.world.removeCollider(ch.collider, false)
    ch.collider = null
    ch.colliderHandle = -1
  }

  /**
   * Update visual LOD rings and streamed Rapier3D physics heightfields around `focusPos` (player)
   * plus any `extraPhysicsPoints` (active combat zones, drop pods, gunships).
   * Budgeted rebuilds keep per-frame cost smooth during high-speed Overdrive / Glide traversal.
   */
  update(focusPos: Vec, extraPhysicsPoints?: readonly Vec[], forceFull = false) {
    this.frameCounter++
    const pgx = this.chunkGx(focusPos.x)
    const pgz = this.chunkGz(focusPos.z)

    // 1. Mark desired physics chunks (3×3 around player + immediate chunks of active events)
    const desiredPhysics = this._desiredPhysics
    desiredPhysics.clear()
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const ch = this.getChunk(pgx + dx, pgz + dz)
        if (ch) {
          desiredPhysics.add(ch)
          ch.physicsLastTouch = this.frameCounter
        }
      }
    }
    if (extraPhysicsPoints) {
      for (let i = 0; i < extraPhysicsPoints.length && desiredPhysics.size < MAX_ACTIVE_HEIGHTFIELDS; i++) {
        const pt = extraPhysicsPoints[i]
        const ch = this.getChunk(this.chunkGx(pt.x), this.chunkGz(pt.z))
        if (ch) {
          desiredPhysics.add(ch)
          ch.physicsLastTouch = this.frameCounter
        }
      }
    }

    // 2. Unmount stale physics colliders strictly enforcing `<= MAX_ACTIVE_HEIGHTFIELDS` (including newly desired chunks!)
    const nonDesiredMounted = this._nonDesiredMounted
    nonDesiredMounted.length = 0
    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i]
      if (ch.collider && !desiredPhysics.has(ch)) nonDesiredMounted.push(ch)
    }
    // Evict oldest-touched non-desired chunks first so total mounted NEVER exceeds MAX_ACTIVE_HEIGHTFIELDS!
    if (nonDesiredMounted.length > 1) {
      nonDesiredMounted.sort((a, b) => a.physicsLastTouch - b.physicsLastTouch)
    }
    let projectedActive = desiredPhysics.size + nonDesiredMounted.length
    for (let i = 0; i < nonDesiredMounted.length; i++) {
      const ch = nonDesiredMounted[i]
      const stale = forceFull || this.frameCounter - ch.physicsLastTouch > 25 || projectedActive > MAX_ACTIVE_HEIGHTFIELDS
      if (stale) {
        this.unmountChunkCollider(ch)
        projectedActive--
      }
    }

    // 3. Mount / rebuild needed physics chunks immediately (critical so player/bots NEVER fall through!)
    let physicsChanged = false
    for (const ch of desiredPhysics) {
      if (!ch.collider || ch.dirtyPhysics) {
        this.mountChunkCollider(ch)
        physicsChanged = true
      }
    }
    if (physicsChanged) this.syncBroadphase()

    // 4. Update visual LOD rings with hysteresis & budgeted mesh rebuilds
    let rebuildBudget = forceFull ? 999 : 4
    // Always prioritize dirty chunks (craters / cutouts) and LOD0 chunks nearest to player first
    for (const ch of this.chunks) {
      const dist = Math.hypot(ch.cx - focusPos.x, ch.cz - focusPos.z)
      let targetLod: 0 | 1 | 2 = ch.lod
      if (ch.lod === 0) {
        if (dist > LOD0_DIST + HYSTERESIS) targetLod = dist > LOD1_DIST + HYSTERESIS ? 2 : 1
      } else if (ch.lod === 1) {
        if (dist < LOD0_DIST - HYSTERESIS) targetLod = 0
        else if (dist > LOD1_DIST + HYSTERESIS) targetLod = 2
      } else {
        if (dist < LOD0_DIST - HYSTERESIS) targetLod = 0
        else if (dist < LOD1_DIST - HYSTERESIS) targetLod = 1
      }

      if (targetLod !== ch.lod) {
        ch.lod = targetLod
        ch.dirtyVisual = true
      }
    }

    // Pass A: immediate rebuilds for cratered/dirty LOD0 or initial full build
    for (const ch of this.chunks) {
      if (!ch.dirtyVisual) continue
      if (forceFull || ch.lod === 0 || desiredPhysics.has(ch)) {
        this.rebuildChunkMesh(ch)
        rebuildBudget--
      }
    }
    // Pass B: budgeted distant LOD transitions
    for (const ch of this.chunks) {
      if (!ch.dirtyVisual || rebuildBudget <= 0) continue
      this.rebuildChunkMesh(ch)
      rebuildBudget--
    }
  }

  private syncCraterTexture() {
    const buf = this.craterDataBuf
    const cCount = Math.min(MAX_GPU_TERRAIN_CRATERS, this.gpuCraters.length)
    const bCount = Math.min(MAX_GPU_BASE_CUTOUTS, this.gpuCutouts.length)
    this.uCraterCount.value = cCount
    this.uCutoutCount.value = bCount
    const row1 = TERRAIN_CRATER_TEX_W * 4
    const row2 = TERRAIN_CRATER_TEX_W * 8

    for (let i = 0; i < cCount; i++) {
      const c = this.gpuCraters[i]
      const o = i * 4
      buf[o] = c.x
      buf[o + 1] = c.z
      buf[o + 2] = c.radius
      buf[o + 3] = c.depth
      const o1 = row1 + o
      buf[o1] = c.mode === 'nova' ? 2 : 1
      buf[o1 + 1] = c.heat
      buf[o1 + 2] = c.seed
      buf[o1 + 3] = c.baseY
    }
    for (let i = cCount; i < MAX_GPU_TERRAIN_CRATERS; i++) {
      const o = i * 4
      buf[o] = 0
      buf[o + 1] = 0
      buf[o + 2] = 0
      buf[o + 3] = 0
      const o1 = row1 + o
      buf[o1] = 0
      buf[o1 + 1] = 0
      buf[o1 + 2] = 0
      buf[o1 + 3] = 0
    }
    for (let i = 0; i < bCount; i++) {
      const cut = this.gpuCutouts[i]
      const o2 = row2 + i * 4
      buf[o2] = cut.cx
      buf[o2 + 1] = cut.cz
      buf[o2 + 2] = cut.radius
      buf[o2 + 3] = cut.heat
    }
    for (let i = bCount; i < MAX_GPU_BASE_CUTOUTS; i++) {
      const o2 = row2 + i * 4
      buf[o2] = 0
      buf[o2 + 1] = 0
      buf[o2 + 2] = 0
      buf[o2 + 3] = 0
    }
    this.craterTexture.needsUpdate = true
  }

  /** Smoothly cool fresh glowing Nova obsidian plasma veins & HE blast embers down to cooled obsidian / charred earth! */
  updateHeat(worldDt: number) {
    if (worldDt <= 0) return
    let dirty = false
    const buf = this.craterDataBuf
    const row1 = TERRAIN_CRATER_TEX_W * 4
    const row2 = TERRAIN_CRATER_TEX_W * 8
    for (let i = 0; i < this.gpuCraters.length; i++) {
      const c = this.gpuCraters[i]
      if (c.heat > 0) {
        const rate = c.mode === 'nova' ? 0.15 : c.radius >= 6.2 ? 0.11 : 0.22
        c.heat = Math.max(0, c.heat - worldDt * rate)
        buf[row1 + i * 4 + 1] = c.heat
        dirty = true
      }
    }
    for (let i = 0; i < this.gpuCutouts.length; i++) {
      const cut = this.gpuCutouts[i]
      if (cut.heat > 0) {
        cut.heat = Math.max(0, cut.heat - worldDt * 0.14)
        buf[row2 + i * 4 + 3] = cut.heat
        dirty = true
      }
    }
    if (dirty) this.craterTexture.needsUpdate = true
  }

  /** Stamp a real, walkable blast crater directly into overlapping heightfield terrain chunks + GPU shader! */
  stampCrater(x: number, z: number, radius: number, depth: number, mode: 'he' | 'nova') {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(radius) || !Number.isFinite(depth)) return
    const r = Math.max(2.2, Math.min(MAX_CRATER_RADIUS, radius))
    const d = Math.max(0.45, Math.min(5.2, depth))
    // Pad covers outer HE radial blast soot halo (`1.82 * r`) so halos never clip at chunk borders!
    const pad = r * 1.88 + 2.0
    const minGx = this.chunkGx(x - pad)
    const minGz = this.chunkGz(z - pad)
    const maxGx = this.chunkGx(x + pad)
    const maxGz = this.chunkGz(z + pad)
    const stamp: TerrainCraterStamp = { x, z, radius: r, depth: d, mode }

    if (this.gpuCraters.length >= MAX_GPU_TERRAIN_CRATERS) this.gpuCraters.shift()
    this.gpuCraters.push({
      ...stamp,
      heat: 1.0,
      seed: craterSeedFor(x, z, r),
      baseY: sampleTerrainHeight(x, z),
    })
    this._craterVersion++
    this.syncCraterTexture()

    let physicsChanged = false
    for (let gz = minGz; gz <= maxGz; gz++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        const ch = this.getChunk(gx, gz)
        if (!ch) continue
        if (ch.craters.length >= MAX_CRATERS_PER_CHUNK) ch.craters.shift()
        ch.craters.push(stamp)
        ch.dirtyVisual = true
        ch.dirtyPhysics = true
        this.rebuildChunkMesh(ch)
        if (ch.collider) {
          this.mountChunkCollider(ch)
          physicsChanged = true
        }
      }
    }
    if (physicsChanged) this.syncBroadphase()
  }

  /** Clear all open-terrain craters inside a base zone (used when Nanite Repair / Rebuild restores a base!). */
  clearCratersInZone(cx: number, cz: number, radius: number) {
    // `stampCrater` copies a stamp into every chunk within `r * 1.88 + 2` of its center, and the zone
    // filter matches craters up to `r * 0.5` beyond `radius` — scan full `r * 2.45 + 4` reach so no
    // chunk-seam half-crater copy is ever sheared or resurrected as a Save/Load zombie!
    const pad = radius + MAX_CRATER_RADIUS * 2.45 + 4
    const minGx = this.chunkGx(cx - pad)
    const minGz = this.chunkGz(cz - pad)
    const maxGx = this.chunkGx(cx + pad)
    const maxGz = this.chunkGz(cz + pad)
    const prevGpu = this.gpuCraters.length
    this.gpuCraters = this.gpuCraters.filter((c) => Math.hypot(c.x - cx, c.z - cz) > radius + c.radius * 0.5)
    let anyChanged = this.gpuCraters.length !== prevGpu
    let physicsChanged = false
    for (let gz = minGz; gz <= maxGz; gz++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        const ch = this.getChunk(gx, gz)
        if (!ch || ch.craters.length === 0) continue
        const before = ch.craters.length
        ch.craters = ch.craters.filter((c) => Math.hypot(c.x - cx, c.z - cz) > radius + c.radius * 0.5)
        if (ch.craters.length !== before) {
          anyChanged = true
          ch.dirtyVisual = true
          ch.dirtyPhysics = true
          this.rebuildChunkMesh(ch)
          if (ch.collider) {
            this.mountChunkCollider(ch)
            physicsChanged = true
          }
        }
      }
    }
    if (anyChanged) {
      this._craterVersion++
      this.syncCraterTexture()
    }
    if (physicsChanged) this.syncBroadphase()
  }

  /** Toggle a circular Nova mega-crater cutout around a cratered base pad (restored cleanly on rebuild!). */
  setBaseCutouts(cutouts: readonly TerrainCutoutCircle[]) {
    const prevByKey = new Map<string, number>()
    for (const old of this.gpuCutouts) {
      prevByKey.set(`${old.cx.toFixed(1)},${old.cz.toFixed(1)}`, old.heat)
    }
    this.gpuCutouts = cutouts.slice(0, MAX_GPU_BASE_CUTOUTS).map((c) => ({
      cx: c.cx,
      cz: c.cz,
      radius: c.radius,
      heat: c.heat ?? prevByKey.get(`${c.cx.toFixed(1)},${c.cz.toFixed(1)}`) ?? 0,
    }))
    this.syncCraterTexture()

    let physicsChanged = false
    for (const ch of this.chunks) {
      const relevant: TerrainCutoutCircle[] = []
      for (const c of cutouts) {
        const nearX = Math.max(ch.minX, Math.min(ch.minX + OPEN_WORLD_CHUNK_SIZE, c.cx))
        const nearZ = Math.max(ch.minZ, Math.min(ch.minZ + OPEN_WORLD_CHUNK_SIZE, c.cz))
        if (Math.hypot(nearX - c.cx, nearZ - c.cz) <= c.radius + 8) {
          relevant.push(c)
        }
      }
      const changed =
        relevant.length !== ch.cutouts.length ||
        relevant.some(
          (r, i) =>
            Math.abs(r.cx - ch.cutouts[i].cx) > 0.1 ||
            Math.abs(r.cz - ch.cutouts[i].cz) > 0.1 ||
            Math.abs(r.radius - ch.cutouts[i].radius) > 0.1,
        )
      if (changed) {
        ch.cutouts = relevant
        ch.dirtyVisual = true
        ch.dirtyPhysics = true
        this.rebuildChunkMesh(ch)
        if (ch.collider) {
          this.mountChunkCollider(ch)
          physicsChanged = true
        }
      }
    }
    if (physicsChanged) {
      this._craterVersion++
      this.syncBroadphase()
    }
  }

  /** Export deduplicated open-terrain craters for Save/Load persistence. */
  exportCraters(): TerrainCraterStamp[] {
    const out: TerrainCraterStamp[] = []
    const seen = new Set<string>()
    for (const ch of this.chunks) {
      for (const c of ch.craters) {
        const k = `${c.x.toFixed(1)},${c.z.toFixed(1)},${c.radius.toFixed(1)},${c.mode}`
        if (seen.has(k)) continue
        seen.add(k)
        out.push({ ...c })
      }
    }
    return out
  }

  /** Clear all craters & restore from saved list. */
  importCraters(stamps: readonly TerrainCraterStamp[]) {
    this.gpuCraters.length = 0
    for (const ch of this.chunks) {
      if (ch.craters.length > 0) {
        ch.craters = []
        ch.dirtyVisual = true
        ch.dirtyPhysics = true
      }
    }
    for (const s of stamps) {
      if (
        !s ||
        !Number.isFinite(s.x) ||
        !Number.isFinite(s.z) ||
        !Number.isFinite(s.radius) ||
        !Number.isFinite(s.depth) ||
        s.radius <= 0 ||
        s.depth <= 0
      ) {
        continue
      }
      const clean: TerrainCraterStamp = {
        x: Math.max(-620, Math.min(620, s.x)),
        z: Math.max(-620, Math.min(620, s.z)),
        radius: Math.max(2.2, Math.min(MAX_CRATER_RADIUS, s.radius)),
        depth: Math.max(0.45, Math.min(5.2, s.depth)),
        mode: s.mode === 'nova' ? 'nova' : 'he',
      }
      if (this.gpuCraters.length >= MAX_GPU_TERRAIN_CRATERS) this.gpuCraters.shift()
      this.gpuCraters.push({
        ...clean,
        heat: 0,
        seed: craterSeedFor(clean.x, clean.z, clean.radius),
        baseY: sampleTerrainHeight(clean.x, clean.z),
      })
      const pad = clean.radius * 1.78 + 2.0
      const minGx = this.chunkGx(clean.x - pad)
      const minGz = this.chunkGz(clean.z - pad)
      const maxGx = this.chunkGx(clean.x + pad)
      const maxGz = this.chunkGz(clean.z + pad)
      for (let gz = minGz; gz <= maxGz; gz++) {
        for (let gx = minGx; gx <= maxGx; gx++) {
          const ch = this.getChunk(gx, gz)
          if (!ch) continue
          if (ch.craters.length < MAX_CRATERS_PER_CHUNK) ch.craters.push({ ...clean })
          ch.dirtyVisual = true
          ch.dirtyPhysics = true
        }
      }
    }
    this._craterVersion++
    this.syncCraterTexture()
    let physicsChanged = false
    for (const ch of this.chunks) {
      if (ch.dirtyVisual) this.rebuildChunkMesh(ch)
      if (ch.dirtyPhysics && ch.collider) {
        this.mountChunkCollider(ch)
        physicsChanged = true
      }
    }
    if (physicsChanged) this.syncBroadphase()
  }

  clearAllCraters() {
    this.importCraters([])
    this.setBaseCutouts([])
  }

  /** Advance slow drifting desert cloud shadow uniform once per frame. */
  animate(time: number) {
    this.uTerrainTime.value = time
  }

  getStats(): TerrainChunkStats {
    let lod0 = 0
    let lod1 = 0
    let lod2 = 0
    let activeHeightfields = 0
    const seen = new Set<string>()
    for (const ch of this.chunks) {
      if (ch.lod === 0) lod0++
      else if (ch.lod === 1) lod1++
      else lod2++
      if (ch.collider) activeHeightfields++
      for (const c of ch.craters) seen.add(`${c.x.toFixed(1)},${c.z.toFixed(1)}`)
    }
    return {
      totalChunks: this.chunks.length,
      lod0,
      lod1,
      lod2,
      activeHeightfields,
      totalCraters: seen.size,
    }
  }

  dispose() {
    for (const ch of this.chunks) {
      this.unmountChunkCollider(ch)
      ch.mesh.geometry.dispose()
      ch.baseHeights = null
      ch.baseHeights64 = null
      ch.baseHeights96 = null
      ch.baseNormals = null
      ch.baseColors = null
    }
    this.chunks.length = 0
    this.chunkMap.clear()
    this.colliderHandles.clear()
    this.pendingSyncChunks.clear()
    this._desiredPhysics.clear()
    this._nonDesiredMounted.length = 0
    this.gpuCraters.length = 0
    this.gpuCutouts.length = 0
    this.splatTexture.dispose()
    this.craterTexture.dispose()
    this.material.dispose()
    this.root.parent?.remove(this.root)
  }
}
