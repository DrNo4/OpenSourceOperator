import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Vec } from '../art'
import { enhanceWorldSurfaceMaterial } from '../shaders'
import {
  OPEN_WORLD_CHUNK_GRID,
  OPEN_WORLD_CHUNK_SIZE,
  OPEN_WORLD_RIM_HALF,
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
const LOD0_DIST = 235
const LOD1_DIST = 510
const HYSTERESIS = 22
const MAX_CRATERS_PER_CHUNK = 24
const MAX_ACTIVE_HEIGHTFIELDS = 16
const SKIRT_DROP = 2.6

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
  physicsLastTouch: number
}

const _tmpNrm = new V()
const _tmpReg = { sunstone: 0, redrock: 0, alkali: 0, ironspine: 0 }
const _tmpMatW = { r: 1, g: 0, b: 0, a: 0 }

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
  private chunks: ChunkState[] = []
  private chunkMap = new Map<string, ChunkState>()
  private colliderHandles = new Set<number>()
  private frameCounter = 0

  constructor(
    parent: T.Object3D,
    private world: R.World,
  ) {
    this.root.name = 'openWorldTerrain'
    parent.add(this.root)

    this.material = new T.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.03,
      envMapIntensity: 0.72,
      side: T.FrontSide,
    })
    enhanceWorldSurfaceMaterial(this.material, 'terrain')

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
          physicsLastTouch: 0,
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

  private chunkCoordsAt(x: number, z: number): [number, number] {
    const gx = Math.max(
      0,
      Math.min(OPEN_WORLD_CHUNK_GRID - 1, Math.floor((x + OPEN_WORLD_RIM_HALF) / OPEN_WORLD_CHUNK_SIZE)),
    )
    const gz = Math.max(
      0,
      Math.min(OPEN_WORLD_CHUNK_GRID - 1, Math.floor((z + OPEN_WORLD_RIM_HALF) / OPEN_WORLD_CHUNK_SIZE)),
    )
    return [gx, gz]
  }

  private getChunk(gx: number, gz: number): ChunkState | undefined {
    if (gx < 0 || gx >= OPEN_WORLD_CHUNK_GRID || gz < 0 || gz >= OPEN_WORLD_CHUNK_GRID) return undefined
    return this.chunks[gz * OPEN_WORLD_CHUNK_GRID + gx]
  }

  /** Evaluate exact deformed terrain height at `(x, z)` including stamped open-world blast craters! */
  sampleHeightWithCraters(x: number, z: number): number {
    let h = sampleTerrainHeight(x, z)
    const [gx, gz] = this.chunkCoordsAt(x, z)
    const ch = this.getChunk(gx, gz)
    if (!ch || ch.craters.length === 0) return h
    h += this.computeCraterOffset(ch, x, z).dy
    return h
  }

  private computeCraterOffset(
    ch: ChunkState,
    x: number,
    z: number,
  ): { dy: number; scorch: number; obsidian: number } {
    let dy = 0
    let scorch = 0
    let obsidian = 0
    const craters = ch.craters
    for (let i = 0; i < craters.length; i++) {
      const c = craters[i]
      const dx = x - c.x
      const dz = z - c.z
      const outer = c.radius * 1.28
      const dSq = dx * dx + dz * dz
      if (dSq >= outer * outer) continue
      const d = Math.sqrt(dSq)
      const u = d / c.radius
      if (u < 1.0) {
        // Parabolic / spherical crater bowl
        const bowl = c.mode === 'nova' ? Math.sqrt(Math.max(0, 1 - u * u)) : (1 - u * u) * (1 - u * u * 0.25)
        const dep = -c.depth * bowl
        if (dep < dy) dy = dep
        if (c.mode === 'nova') {
          obsidian = Math.max(obsidian, Math.min(1, (1 - u * 0.65) * 1.25))
        } else {
          scorch = Math.max(scorch, Math.min(1, (1 - u * 0.55) * 1.15))
        }
      } else {
        // Raised blasted earthen ejecta rim
        const rimT = 1 - (u - 1.0) / 0.28
        const rim = rimT * rimT * (3 - 2 * rimT) * c.depth * (c.mode === 'nova' ? 0.14 : 0.2)
        dy += rim
        scorch = Math.max(scorch, rimT * 0.52)
      }
    }
    return { dy, scorch, obsidian }
  }

  private isInsideCutout(ch: ChunkState, x: number, z: number): boolean {
    for (let i = 0; i < ch.cutouts.length; i++) {
      const c = ch.cutouts[i]
      const dx = x - c.cx
      const dz = z - c.cz
      if (dx * dx + dz * dz < c.radius * c.radius) return true
    }
    return false
  }

  /** Build seam-free skirted LOD chunk mesh (`res×res` interior quads + 4 edge drop skirts). */
  private rebuildChunkMesh(ch: ChunkState) {
    const res = LOD_RES[ch.lod]
    const n = res + 1
    const step = OPEN_WORLD_CHUNK_SIZE / res
    const topVertCount = n * n
    const skirtVertCount = 4 * n
    const totalVerts = topVertCount + skirtVertCount

    const positions = new Float32Array(totalVerts * 3)
    const normals = new Float32Array(totalVerts * 3)
    const colors = new Float32Array(totalVerts * 3)
    const uvs = new Float32Array(totalVerts * 2)

    for (let iz = 0; iz <= res; iz++) {
      const wz = ch.minZ + iz * step
      for (let ix = 0; ix <= res; ix++) {
        const wx = ch.minX + ix * step
        const vi = iz * n + ix
        let h = sampleTerrainHeight(wx, wz)
        let scorch = 0
        let obsidian = 0
        if (ch.craters.length > 0) {
          const co = this.computeCraterOffset(ch, wx, wz)
          h += co.dy
          scorch = co.scorch
          obsidian = co.obsidian
        }

        positions[vi * 3] = wx
        positions[vi * 3 + 1] = h
        positions[vi * 3 + 2] = wz

        sampleTerrainNormal(wx, wz, _tmpNrm)
        normals[vi * 3] = _tmpNrm.x
        normals[vi * 3 + 1] = _tmpNrm.y
        normals[vi * 3 + 2] = _tmpNrm.z

        uvs[vi * 2] = wx * 0.0625
        uvs[vi * 2 + 1] = wz * 0.0625

        // Compute multi-region desert vertex albedo matching existing desert.ts warm terracotta palette!
        const reg = sampleRegionWeights(wx, wz, _tmpReg)
        const mw = sampleTerrainMaterialWeights(wx, wz, _tmpMatW)

        // Sub-region sand base color (Sunstone golden ochre vs Redrock rust vs Ironspine dusty umber)
        const sandR = 0.89 * reg.sunstone + 0.82 * reg.redrock + 0.86 * reg.alkali + 0.66 * reg.ironspine
        const sandG = 0.69 * reg.sunstone + 0.51 * reg.redrock + 0.72 * reg.alkali + 0.50 * reg.ironspine
        const sandB = 0.48 * reg.sunstone + 0.35 * reg.redrock + 0.54 * reg.alkali + 0.39 * reg.ironspine

        // Stratified cliff rock, pale alkali salt flats, and weathered asphalt highway colors
        const rockR = 0.68 * (1 - reg.ironspine * 0.35)
        const rockG = 0.41 * (1 - reg.ironspine * 0.38)
        const rockB = 0.29 * (1 - reg.ironspine * 0.32)

        const alkaliR = 0.87
        const alkaliG = 0.82
        const alkaliB = 0.73

        const roadR = 0.34
        const roadG = 0.36
        const roadB = 0.39

        let cr = sandR * mw.r + rockR * mw.g + alkaliR * mw.b + roadR * mw.a
        let cg = sandG * mw.r + rockG * mw.g + alkaliG * mw.b + roadG * mw.a
        let cb = sandB * mw.r + rockB * mw.g + alkaliB * mw.b + roadB * mw.a

        if (scorch > 0) {
          cr = cr * (1 - scorch * 0.74) + 0.14 * scorch * 0.74
          cg = cg * (1 - scorch * 0.76) + 0.11 * scorch * 0.76
          cb = cb * (1 - scorch * 0.78) + 0.09 * scorch * 0.78
        }
        if (obsidian > 0) {
          cr = cr * (1 - obsidian * 0.88) + 0.10 * obsidian * 0.88
          cg = cg * (1 - obsidian * 0.88) + 0.09 * obsidian * 0.88
          cb = cb * (1 - obsidian * 0.85) + 0.12 * obsidian * 0.85
        }

        colors[vi * 3] = cr
        colors[vi * 3 + 1] = cg
        colors[vi * 3 + 2] = cb
      }
    }

    // Recompute exact smooth normals around craters so blast depressions catch dramatic sunlight!
    if (ch.craters.length > 0) {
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

    const indices: number[] = []
    const hasCutouts = ch.cutouts.length > 0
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
        indices.push(a, c, b, b, c, d)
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
      return sv++
    }

    // North edge (iz = 0, ix = 0..res)
    const northBase = sv
    for (let ix = 0; ix <= res; ix++) copySkirtVert(ix)
    for (let ix = 0; ix < res; ix++) {
      const t0 = ix
      const t1 = ix + 1
      const s0 = northBase + ix
      const s1 = s0 + 1
      indices.push(t0, t1, s0, t1, s1, s0)
    }
    // South edge (iz = res, ix = 0..res)
    const southBase = sv
    for (let ix = 0; ix <= res; ix++) copySkirtVert(res * n + ix)
    for (let ix = 0; ix < res; ix++) {
      const t0 = res * n + ix
      const t1 = t0 + 1
      const s0 = southBase + ix
      const s1 = s0 + 1
      indices.push(t0, s0, t1, t1, s0, s1)
    }
    // West edge (ix = 0, iz = 0..res)
    const westBase = sv
    for (let iz = 0; iz <= res; iz++) copySkirtVert(iz * n)
    for (let iz = 0; iz < res; iz++) {
      const t0 = iz * n
      const t1 = (iz + 1) * n
      const s0 = westBase + iz
      const s1 = s0 + 1
      indices.push(t0, s0, t1, t1, s0, s1)
    }
    // East edge (ix = res, iz = 0..res)
    const eastBase = sv
    for (let iz = 0; iz <= res; iz++) copySkirtVert(iz * n + res)
    for (let iz = 0; iz < res; iz++) {
      const t0 = iz * n + res
      const t1 = (iz + 1) * n + res
      const s0 = eastBase + iz
      const s1 = s0 + 1
      indices.push(t0, t1, s0, t1, s1, s0)
    }

    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(positions, 3))
    geo.setAttribute('normal', new T.BufferAttribute(normals, 3))
    geo.setAttribute('color', new T.BufferAttribute(colors, 3))
    geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
    geo.setIndex(indices)
    geo.computeBoundingSphere()
    geo.computeBoundingBox()

    ch.mesh.geometry.dispose()
    ch.mesh.geometry = geo
    ch.dirtyVisual = false
  }

  /**
   * Mount/rebuild Rapier3D physics collider for this chunk:
   * - Standard chunks use fast `ColliderDesc.heightfield(nrows, ncols, heights, scale)` where
   *   `heights[ix * (nrows + 1) + iz]` (verified column-major: `ix` along X, `iz` along Z!).
   * - Chunks with active Nova circular cutouts use a matching perforated `ColliderDesc.trimesh`.
   */
  private mountChunkCollider(ch: ChunkState) {
    this.unmountChunkCollider(ch)
    const res = LOD_RES[0] // Always high-resolution 32×32 (4m) physics matching LOD0 1:1!
    const step = OPEN_WORLD_CHUNK_SIZE / res

    if (ch.cutouts.length > 0) {
      const n = res + 1
      const verts = new Float32Array(n * n * 3)
      for (let iz = 0; iz <= res; iz++) {
        const wz = ch.minZ + iz * step
        for (let ix = 0; ix <= res; ix++) {
          const wx = ch.minX + ix * step
          let h = sampleTerrainHeight(wx, wz)
          if (ch.craters.length > 0) h += this.computeCraterOffset(ch, wx, wz).dy
          const vi = iz * n + ix
          verts[vi * 3] = wx
          verts[vi * 3 + 1] = h
          verts[vi * 3 + 2] = wz
        }
      }
      const idx: number[] = []
      for (let iz = 0; iz < res; iz++) {
        const cz = ch.minZ + (iz + 0.5) * step
        for (let ix = 0; ix < res; ix++) {
          const cx = ch.minX + (ix + 0.5) * step
          if (this.isInsideCutout(ch, cx, cz)) continue
          const a = iz * n + ix
          const b = a + 1
          const c = a + n
          const d = c + 1
          idx.push(a, c, b, b, c, d)
        }
      }
      const col = this.world.createCollider(R.ColliderDesc.trimesh(verts, new Uint32Array(idx)))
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
          let h = sampleTerrainHeight(wx, wz)
          if (ch.craters.length > 0) h += this.computeCraterOffset(ch, wx, wz).dy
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
    ch.dirtyPhysics = false
  }

  private syncBroadphase() {
    // Sync Rapier's internal query/broadphase pipeline immediately when streaming new heightfield/trimesh colliders
    // so same-frame raycasts, craters, and Orbital Drop-Pod landings never miss freshly mounted ground!
    const prevDt = this.world.timestep
    this.world.timestep = 0
    this.world.step()
    this.world.timestep = prevDt
  }

  private unmountChunkCollider(ch: ChunkState) {
    if (!ch.collider) return
    this.colliderHandles.delete(ch.colliderHandle)
    this.world.removeCollider(ch.collider, true)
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
    const [pgx, pgz] = this.chunkCoordsAt(focusPos.x, focusPos.z)

    // 1. Mark desired physics chunks (3×3 around player + immediate chunks of active events)
    const desiredPhysics = new Set<ChunkState>()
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
        const [egx, egz] = this.chunkCoordsAt(pt.x, pt.z)
        const ch = this.getChunk(egx, egz)
        if (ch) {
          desiredPhysics.add(ch)
          ch.physicsLastTouch = this.frameCounter
        }
      }
    }

    // 2. Unmount stale physics colliders strictly enforcing `<= MAX_ACTIVE_HEIGHTFIELDS` (including newly desired chunks!)
    let toMountCount = 0
    for (const ch of desiredPhysics) if (!ch.collider) toMountCount++
    const nonDesiredMounted: ChunkState[] = []
    for (const ch of this.chunks) {
      if (ch.collider && !desiredPhysics.has(ch)) nonDesiredMounted.push(ch)
    }
    // Evict oldest-touched non-desired chunks first so total mounted NEVER exceeds MAX_ACTIVE_HEIGHTFIELDS!
    nonDesiredMounted.sort((a, b) => a.physicsLastTouch - b.physicsLastTouch)
    let projectedActive = desiredPhysics.size - toMountCount + nonDesiredMounted.length + toMountCount
    for (const ch of nonDesiredMounted) {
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

  /** Stamp a real, walkable blast crater directly into overlapping heightfield terrain chunks! */
  stampCrater(x: number, z: number, radius: number, depth: number, mode: 'he' | 'nova') {
    const r = Math.max(2.2, Math.min(26, radius))
    const d = Math.max(0.45, Math.min(5.2, depth))
    const pad = r * 1.35
    const [minGx, minGz] = this.chunkCoordsAt(x - pad, z - pad)
    const [maxGx, maxGz] = this.chunkCoordsAt(x + pad, z + pad)
    const stamp: TerrainCraterStamp = { x, z, radius: r, depth: d, mode }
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
    const pad = radius + 24
    const [minGx, minGz] = this.chunkCoordsAt(cx - pad, cz - pad)
    const [maxGx, maxGz] = this.chunkCoordsAt(cx + pad, cz + pad)
    let physicsChanged = false
    for (let gz = minGz; gz <= maxGz; gz++) {
      for (let gx = minGx; gx <= maxGx; gx++) {
        const ch = this.getChunk(gx, gz)
        if (!ch || ch.craters.length === 0) continue
        const before = ch.craters.length
        ch.craters = ch.craters.filter((c) => Math.hypot(c.x - cx, c.z - cz) > radius + c.radius * 0.5)
        if (ch.craters.length !== before) {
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
    if (physicsChanged) this.syncBroadphase()
  }

  /** Toggle a circular Nova mega-crater cutout around a cratered base pad (restored cleanly on rebuild!). */
  setBaseCutouts(cutouts: readonly TerrainCutoutCircle[]) {
    for (const ch of this.chunks) {
      const relevant: TerrainCutoutCircle[] = []
      for (const c of cutouts) {
        const nearX = Math.max(ch.minX, Math.min(ch.minX + OPEN_WORLD_CHUNK_SIZE, c.cx))
        const nearZ = Math.max(ch.minZ, Math.min(ch.minZ + OPEN_WORLD_CHUNK_SIZE, c.cz))
        if (Math.hypot(nearX - c.cx, nearZ - c.cz) <= c.radius + 6) {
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
          this.syncBroadphase()
        }
      }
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
    for (const ch of this.chunks) {
      if (ch.craters.length > 0) {
        ch.craters = []
        ch.dirtyVisual = true
        ch.dirtyPhysics = true
      }
    }
    for (const s of stamps) {
      const pad = s.radius * 1.35
      const [minGx, minGz] = this.chunkCoordsAt(s.x - pad, s.z - pad)
      const [maxGx, maxGz] = this.chunkCoordsAt(s.x + pad, s.z + pad)
      for (let gz = minGz; gz <= maxGz; gz++) {
        for (let gx = minGx; gx <= maxGx; gx++) {
          const ch = this.getChunk(gx, gz)
          if (!ch) continue
          if (ch.craters.length < MAX_CRATERS_PER_CHUNK) ch.craters.push({ ...s })
          ch.dirtyVisual = true
          ch.dirtyPhysics = true
        }
      }
    }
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
    }
    this.chunks.length = 0
    this.chunkMap.clear()
    this.colliderHandles.clear()
    this.material.dispose()
    this.root.parent?.remove(this.root)
  }
}
