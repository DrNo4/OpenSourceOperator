import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, random, type Vec } from '../art'
import { enhanceBatchMaterial } from '../shaders'
import type { CoverObstacle } from '../ai'
import type { StaticBox } from '../nav'
import {
  OPEN_WORLD_BASE_BLUEPRINTS,
  OPEN_WORLD_CHUNK_GRID,
  OPEN_WORLD_CHUNK_SIZE,
  OPEN_WORLD_CORRIDOR_LANDMARKS,
  OPEN_WORLD_HALF,
  OPEN_WORLD_MINOR_POIS,
  OPEN_WORLD_RIM_HALF,
  OPEN_WORLD_ROADS,
  sampleRegionId,
  sampleRoadProximity,
  sampleTerrainHeight,
  sampleTerrainSlope,
  type OpenWorldRegionId,
} from './terrainField'

export type TacticalBoulderRecord = {
  id: number
  kind: 'boulder' | 'spire'
  instanceIndex: number
  x: number
  y: number
  z: number
  rx: number
  ry: number
  rz: number
  yaw: number
}

type TriMeshTemplate = {
  verts: Float32Array
  indices: Uint32Array
}

type ScatterChunkData = {
  gx: number
  gz: number
  cx: number
  cz: number
  boulders: TacticalBoulderRecord[]
  boulderMatrices: Float32Array
  boulderColors: Uint32Array
  spireMatrices: Float32Array
  spireColors: Uint32Array
  scrubMatrices: Float32Array
  scrubColors: Uint32Array
  roadsideMatrices: Float32Array
  roadsideColors: Uint32Array
  railMatrices: Float32Array
  railColors: Uint32Array
  mountedVisual: boolean
  mountedPhysics: boolean
  visualGroup: T.Group | null
  boulderMesh: T.InstancedMesh | null
  spireMesh: T.InstancedMesh | null
  scrubMesh: T.InstancedMesh | null
  pylonMesh: T.InstancedMesh | null
  railMesh: T.InstancedMesh | null
  destroyedBoulders: Uint8Array | null
  destroyedSpires: Uint8Array | null
  destroyedScrub: Uint8Array | null
  destroyedPylons: Uint8Array | null
  destroyedRails: Uint8Array | null
  boulderDestroyed: Uint8Array | null
  colliders: (R.Collider | null)[]
}

const VISUAL_STREAM_IN = 420
const VISUAL_STREAM_OUT = 480
const PHYSICS_STREAM_IN = 195
const PHYSICS_STREAM_OUT = 235

const BOULDER_PALETTE: Record<OpenWorldRegionId, readonly number[]> = {
  sunstone: [0xb46d40, 0x9b5733, 0xc37f4e, 0x824c30],
  redrock: [0xa64a2c, 0x8e3b22, 0xbf5b37, 0x733220],
  alkali: [0x9e8c73, 0x887964, 0xb09f87, 0x756857],
  ironspine: [0x4c4440, 0x3b3533, 0x624c41, 0x2f2c2b],
}

const SCRUB_PALETTE: Record<OpenWorldRegionId, readonly number[]> = {
  sunstone: [0x6e6a35, 0x86753d, 0x56572b, 0x9b8347],
  redrock: [0x6d6134, 0x806a38, 0x524c2a, 0x916e3f],
  alkali: [0x8b8367, 0x78735b, 0x69674c, 0x9e9478],
  ironspine: [0x504d39, 0x454338, 0x61553f, 0x3a3931],
}

const _dummy = new T.Object3D()
const _tmpCol = new T.Color()

function mergeSimpleGeos(geos: T.BufferGeometry[]): T.BufferGeometry {
  let totalVerts = 0
  let totalIndices = 0
  const nonIdx = geos.map((g) => (g.index ? g.toNonIndexed() : g))
  for (const g of nonIdx) {
    totalVerts += g.attributes.position.count
    totalIndices += g.attributes.position.count
  }
  const pos = new Float32Array(totalVerts * 3)
  const norm = new Float32Array(totalVerts * 3)
  let offset = 0
  for (const g of nonIdx) {
    if (!g.attributes.normal) g.computeVertexNormals()
    const p = g.attributes.position
    const n = g.attributes.normal
    for (let i = 0; i < p.count; i++) {
      const k = (offset + i) * 3
      pos[k] = p.getX(i)
      pos[k + 1] = p.getY(i)
      pos[k + 2] = p.getZ(i)
      norm[k] = n.getX(i)
      norm[k + 1] = n.getY(i)
      norm[k + 2] = n.getZ(i)
    }
    offset += p.count
    if (!geos.includes(g)) g.dispose()
  }
  const out = new T.BufferGeometry()
  out.setAttribute('position', new T.BufferAttribute(pos, 3))
  out.setAttribute('normal', new T.BufferAttribute(norm, 3))
  if (totalIndices > 0) out.computeBoundingSphere()
  return out
}

/**
 * Extract a compact welded triangle-mesh template `(verts, indices)` directly from a Three.js BufferGeometry
 * so Rapier trimesh colliders match the rendered instanced rock/spire silhouette to sub-millimeter precision.
 */
function extractTriMeshTemplate(geo: T.BufferGeometry): TriMeshTemplate {
  const pos = geo.attributes.position
  const idx = geo.index
  const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3)
  const vertMap = new Map<string, number>()
  const verts: number[] = []
  const indices: number[] = []

  const getVert = (rawIdx: number): number => {
    const x = pos.getX(rawIdx)
    const y = pos.getY(rawIdx)
    const z = pos.getZ(rawIdx)
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`
    const existing = vertMap.get(key)
    if (existing !== undefined) return existing
    const nextIdx = verts.length / 3
    verts.push(x, y, z)
    vertMap.set(key, nextIdx)
    return nextIdx
  }

  for (let t = 0; t < triCount; t++) {
    const r0 = idx ? idx.getX(t * 3) : t * 3
    const r1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1
    const r2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2
    const i0 = getVert(r0)
    const i1 = getVert(r1)
    const i2 = getVert(r2)
    if (i0 === i1 || i1 === i2 || i0 === i2) continue
    const ax = verts[i0 * 3],
      ay = verts[i0 * 3 + 1],
      az = verts[i0 * 3 + 2]
    const e1x = verts[i1 * 3] - ax,
      e1y = verts[i1 * 3 + 1] - ay,
      e1z = verts[i1 * 3 + 2] - az
    const e2x = verts[i2 * 3] - ax,
      e2y = verts[i2 * 3 + 1] - ay,
      e2z = verts[i2 * 3 + 2] - az
    const cx = e1y * e2z - e1z * e2y
    const cy = e1z * e2x - e1x * e2z
    const cz = e1x * e2y - e1y * e2x
    if (cx * cx + cy * cy + cz * cz < 1e-10) continue
    indices.push(i0, i1, i2)
  }

  return {
    verts: new Float32Array(verts),
    indices: new Uint32Array(indices),
  }
}

/**
 * Chunked Instanced Desert Formations, Biome Props & Roadside Highway Infrastructure for Sector 06:
 * - Deterministically builds clustered sandstone spires/buttes + talus cover boulders, branched desert flora,
 *   and roadside highway utility pylons / guardrails per `128m` chunk (strictly clear of bases, POIs & landmarks!)
 * - Streams instanced meshes within `420m` (budgeted `<= 2` chunks/frame) and Rapier cover colliders within `195m`.
 */
export class ScatterChunkManager {
  readonly root = new T.Group()
  private chunks: ScatterChunkData[] = []
  private stoneGeo: T.BufferGeometry
  private spireGeo: T.BufferGeometry
  private stoneTemplate: TriMeshTemplate
  private spireTemplate: TriMeshTemplate
  private scrubGeo: T.BufferGeometry
  private pylonGeo: T.BufferGeometry
  private railGeo: T.BufferGeometry
  private scatterMat: T.MeshStandardMaterial
  private metalMat: T.MeshStandardMaterial
  private colliderHandles = new Set<number>()
  private nextCoverId = 4000

  constructor(
    parent: T.Object3D,
    private world: R.World,
  ) {
    this.root.name = 'openWorldScatter'
    parent.add(this.root)

    // 1. Weathered sandstone boulder geometry
    this.stoneGeo = new T.IcosahedronGeometry(1, 1)
    const sPos = this.stoneGeo.attributes.position
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i)
      const vy = sPos.getY(i)
      const vz = sPos.getZ(i)
      const warp = 0.78 + 0.28 * Math.sin(vx * 3.5 + vy * 2.3) * Math.cos(vz * 3.1 - vx * 1.8)
      sPos.setXYZ(i, vx * warp, vy * warp * 0.72, vz * warp)
    }
    this.stoneGeo.computeVertexNormals()
    this.stoneGeo.userData.shared = true
    this.stoneTemplate = extractTriMeshTemplate(this.stoneGeo)

    // 2. Angular stepped Monument-Valley rock spire / tabular mini-butte geometry (height ~1, radius ~1)
    const baseTier = new T.CylinderGeometry(0.76, 1.18, 0.42, 7)
    baseTier.translate(0, 0.21, 0)
    const midTier = new T.CylinderGeometry(0.62, 0.78, 0.36, 7)
    midTier.rotateY(0.32)
    midTier.translate(0.05, 0.56, -0.04)
    const capTier = new T.CylinderGeometry(0.56, 0.68, 0.24, 7)
    capTier.rotateY(-0.2)
    capTier.translate(0.02, 0.86, 0.03)
    this.spireGeo = mergeSimpleGeos([baseTier, midTier, capTier])
    baseTier.dispose()
    midTier.dispose()
    capTier.dispose()
    this.spireGeo.userData.shared = true
    this.spireTemplate = extractTriMeshTemplate(this.spireGeo)

    // 3. Multi-branched Desert Joshua-tree / Creosote clump silhouette (dramatically richer than single cones!)
    const trunk = new T.CylinderGeometry(0.07, 0.14, 0.95, 5)
    trunk.translate(0, 0.45, 0)
    const armA = new T.CylinderGeometry(0.045, 0.075, 0.62, 5)
    armA.rotateZ(0.62)
    armA.translate(-0.24, 0.78, 0.05)
    const armB = new T.CylinderGeometry(0.045, 0.075, 0.58, 5)
    armB.rotateZ(-0.58)
    armB.rotateY(0.9)
    armB.translate(0.22, 0.72, -0.1)
    const crownA = new T.DodecahedronGeometry(0.22, 0)
    crownA.scale(1.15, 0.78, 1.1)
    crownA.translate(-0.42, 1.02, 0.06)
    const crownB = new T.DodecahedronGeometry(0.2, 0)
    crownB.scale(1.1, 0.75, 1.1)
    crownB.translate(0.38, 0.94, -0.16)
    const crownC = new T.DodecahedronGeometry(0.24, 0)
    crownC.scale(1.2, 0.7, 1.15)
    crownC.translate(0, 0.98, 0)
    this.scrubGeo = mergeSimpleGeos([trunk, armA, armB, crownA, crownB, crownC])
    trunk.dispose()
    armA.dispose()
    armB.dispose()
    crownA.dispose()
    crownB.dispose()
    crownC.dispose()
    this.scrubGeo.userData.shared = true

    // 4. Roadside desert utility / comms pylon (tall weathered steel pole + twin cross-arms!)
    const mast = new T.BoxGeometry(0.22, 6.2, 0.22)
    mast.translate(0, 3.1, 0)
    const armTop = new T.BoxGeometry(2.1, 0.14, 0.16)
    armTop.translate(0, 5.65, 0)
    const armLow = new T.BoxGeometry(1.45, 0.12, 0.14)
    armLow.translate(0, 4.85, 0)
    const footing = new T.BoxGeometry(0.68, 0.52, 0.68)
    footing.translate(0, 0.26, 0)
    this.pylonGeo = mergeSimpleGeos([mast, armTop, armLow, footing])
    mast.dispose()
    armTop.dispose()
    armLow.dispose()
    footing.dispose()
    this.pylonGeo.userData.shared = true

    // 5. Roadside rusted guardrail / battered highway barrier segment
    const beam = new T.BoxGeometry(0.14, 0.34, 4.8)
    beam.translate(0, 0.68, 0)
    const postA = new T.BoxGeometry(0.12, 0.92, 0.12)
    postA.translate(0, 0.44, -1.9)
    const postB = new T.BoxGeometry(0.12, 0.92, 0.12)
    postB.translate(0, 0.44, 0)
    const postC = new T.BoxGeometry(0.12, 0.92, 0.12)
    postC.translate(0, 0.44, 1.9)
    this.railGeo = mergeSimpleGeos([beam, postA, postB, postC])
    beam.dispose()
    postA.dispose()
    postB.dispose()
    postC.dispose()
    this.railGeo.userData.shared = true

    this.scatterMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.66,
    })
    enhanceBatchMaterial(this.scatterMat, 'matte')

    this.metalMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.66,
      metalness: 0.42,
      envMapIntensity: 0.82,
    })
    enhanceBatchMaterial(this.metalMat, 'metal')

    this.generateChunkSpecs()
  }

  private readonly _roadScratch = { dist: 0, roadY: 0, roadMask: 0, gradeMask: 0 }

  private isClearOfSites(x: number, z: number, padMargin: number): boolean {
    if (Math.abs(x) > OPEN_WORLD_HALF - 18 || Math.abs(z) > OPEN_WORLD_HALF - 18) return false
    for (let i = 0; i < OPEN_WORLD_BASE_BLUEPRINTS.length; i++) {
      const b = OPEN_WORLD_BASE_BLUEPRINTS[i]
      const lim = b.flatRadius + padMargin
      const dx = x - b.x
      const dz = z - b.z
      if (dx * dx + dz * dz < lim * lim) return false
    }
    for (let i = 0; i < OPEN_WORLD_MINOR_POIS.length; i++) {
      const p = OPEN_WORLD_MINOR_POIS[i]
      const lim = 20 + padMargin * 0.4
      const dx = x - p.x
      const dz = z - p.z
      if (dx * dx + dz * dz < lim * lim) return false
    }
    for (let i = 0; i < OPEN_WORLD_CORRIDOR_LANDMARKS.length; i++) {
      const l = OPEN_WORLD_CORRIDOR_LANDMARKS[i]
      const lim = l.radius + padMargin * 0.6
      const dx = x - l.x
      const dz = z - l.z
      if (dx * dx + dz * dz < lim * lim) return false
    }
    return true
  }

  private isClearForScatter(x: number, z: number, minPadMargin: number): boolean {
    if (!this.isClearOfSites(x, z, minPadMargin)) return false
    const road = sampleRoadProximity(x, z, this._roadScratch)
    if (road.dist < 12.0) return false
    return true
  }

  private generateChunkSpecs() {
    // Pre-bucket deterministic roadside utility pylons & guardrails along all 13 highway corridors!
    type RoadProp = { x: number; y: number; z: number; yaw: number; color: number }
    const pylonBuckets = new Map<string, RoadProp[]>()
    const railBuckets = new Map<string, RoadProp[]>()
    const pushBucket = (map: Map<string, RoadProp[]>, x: number, z: number, prop: RoadProp) => {
      const gx = Math.max(
        0,
        Math.min(OPEN_WORLD_CHUNK_GRID - 1, Math.floor((x + OPEN_WORLD_RIM_HALF) / OPEN_WORLD_CHUNK_SIZE)),
      )
      const gz = Math.max(
        0,
        Math.min(OPEN_WORLD_CHUNK_GRID - 1, Math.floor((z + OPEN_WORLD_RIM_HALF) / OPEN_WORLD_CHUNK_SIZE)),
      )
      const k = `${gx},${gz}`
      let list = map.get(k)
      if (!list) {
        list = []
        map.set(k, list)
      }
      list.push(prop)
    }

    const roadRand = random(44091)
    for (let sIdx = 0; sIdx < OPEN_WORLD_ROADS.length; sIdx++) {
      const seg = OPEN_WORLD_ROADS[sIdx]
      const dx = seg.bx - seg.ax
      const dz = seg.bz - seg.az
      const len = Math.hypot(dx, dz)
      if (len < 65) continue
      const ux = dx / len
      const uz = dz / len
      // Perpendicular shoulder normal
      const nx = -uz
      const nz = ux
      const roadYaw = Math.atan2(dx, dz)
      const step = 56
      for (let d = 52; d < len - 52; d += step) {
        const side = Math.floor(d / step) % 2 === 0 ? 1 : -1
        const px = seg.ax + ux * d + nx * (seg.width * 0.5 + 3.8) * side
        const pz = seg.az + uz * d + nz * (seg.width * 0.5 + 3.8) * side
        if (this.isClearOfSites(px, pz, 8)) {
          const py = sampleTerrainHeight(px, pz)
          pushBucket(pylonBuckets, px, pz, {
            x: px,
            y: py - 0.12,
            z: pz,
            yaw: roadYaw + (roadRand() - 0.5) * 0.08,
            color: roadRand() > 0.4 ? 0x6f685f : 0x5c5752,
          })
        }
        // Occasional battered guardrail strip on the opposite shoulder
        if (roadRand() > 0.42) {
          const rx = seg.ax + ux * (d + 16) - nx * (seg.width * 0.5 + 1.9) * side
          const rz = seg.az + uz * (d + 16) - nz * (seg.width * 0.5 + 1.9) * side
          if (this.isClearOfSites(rx, rz, 7)) {
            const ry = sampleTerrainHeight(rx, rz)
            pushBucket(railBuckets, rx, rz, {
              x: rx,
              y: ry - 0.05,
              z: rz,
              yaw: roadYaw,
              color: roadRand() > 0.5 ? 0x86684f : 0x6e6a64,
            })
          }
        }
      }
    }

    for (let gz = 0; gz < OPEN_WORLD_CHUNK_GRID; gz++) {
      for (let gx = 0; gx < OPEN_WORLD_CHUNK_GRID; gx++) {
        const minX = -OPEN_WORLD_RIM_HALF + gx * OPEN_WORLD_CHUNK_SIZE
        const minZ = -OPEN_WORLD_RIM_HALF + gz * OPEN_WORLD_CHUNK_SIZE
        const cx = minX + OPEN_WORLD_CHUNK_SIZE * 0.5
        const cz = minZ + OPEN_WORLD_CHUNK_SIZE * 0.5
        const rand = random(91003 + gx * 197 + gz * 3889)

        const boulders: TacticalBoulderRecord[] = []
        const bMats: number[] = []
        const bCols: number[] = []
        const spMats: number[] = []
        const spCols: number[] = []
        const sMats: number[] = []
        const sCols: number[] = []

        const pushMat = (dst: number[]) => {
          const me = _dummy.matrix.elements
          for (let k = 0; k < 16; k++) dst.push(me[k])
        }

        // A. 3–4 Sculptural Sandstone Spires / Mini-Buttes per chunk (dramatic midground silhouettes!)
        for (let i = 0; i < 4; i++) {
          const x = minX + rand() * OPEN_WORLD_CHUNK_SIZE
          const z = minZ + rand() * OPEN_WORLD_CHUNK_SIZE
          if (!this.isClearForScatter(x, z, 14)) continue
          const reg = sampleRegionId(x, z)
          // Keep Alkali Flats slightly more open so the salt-pan vistas & freighter wreck breathe
          if (reg === 'alkali' && rand() < 0.55) continue
          const slope = sampleTerrainSlope(x, z)
          if (slope > 0.58) continue
          const y = sampleTerrainHeight(x, z)
          const pal = BOULDER_PALETTE[reg]
          const rBase = reg === 'redrock' ? 2.4 + rand() * 2.4 : reg === 'ironspine' ? 1.8 + rand() * 1.9 : 2.0 + rand() * 2.0
          const hTall = reg === 'redrock' ? 5.2 + rand() * 6.4 : reg === 'ironspine' ? 4.8 + rand() * 5.8 : 3.2 + rand() * 4.2
          const zScale = 0.82 + rand() * 0.36
          const yaw = rand() * Math.PI * 2
          const spireInstIdx = spCols.length
          _dummy.position.set(x, y - 0.35, z)
          _dummy.rotation.set((rand() - 0.5) * 0.08, yaw, (rand() - 0.5) * 0.08)
          _dummy.scale.set(rBase, hTall, rBase * zScale)
          _dummy.updateMatrix()
          pushMat(spMats)
          spCols.push(pal[i % pal.length])
          boulders.push({
            id: this.nextCoverId++,
            kind: 'spire',
            instanceIndex: spireInstIdx,
            x,
            y,
            z,
            rx: rBase * 0.92,
            ry: Math.min(4.6, hTall * 0.52),
            rz: rBase * zScale * 0.92,
            yaw,
          })

          // Cluster 2–3 talus rubble boulders around the spire's skirt for organic geology!
          const talusCount = 2 + Math.floor(rand() * 2)
          for (let t = 0; t < talusCount; t++) {
            const ta = yaw + (t / talusCount) * Math.PI * 2 + rand() * 0.9
            const td = rBase * (0.95 + rand() * 0.9)
            const tx = x + Math.cos(ta) * td
            const tz = z + Math.sin(ta) * td
            if (!this.isClearForScatter(tx, tz, 6)) continue
            const ty = sampleTerrainHeight(tx, tz)
            const trx = 0.65 + rand() * 0.95
            const tryH = 0.45 + rand() * 0.68
            const trz = 0.6 + rand() * 0.85
            _dummy.position.set(tx, ty + tryH * 0.32, tz)
            _dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25)
            _dummy.scale.set(trx, tryH, trz)
            _dummy.updateMatrix()
            pushMat(bMats)
            bCols.push(pal[(i + t + 1) % pal.length])
          }
        }

        // B. 22 tactical cover outcrops & scattered desert rocks per chunk (biome-tinted!)
        for (let i = 0; i < 24; i++) {
          const x = minX + rand() * OPEN_WORLD_CHUNK_SIZE
          const z = minZ + rand() * OPEN_WORLD_CHUNK_SIZE
          if (!this.isClearForScatter(x, z, 10)) continue
          const slope = sampleTerrainSlope(x, z)
          if (slope > 0.62) continue
          const y = sampleTerrainHeight(x, z)
          const reg = sampleRegionId(x, z)
          const pal = BOULDER_PALETTE[reg]
          const isTactical = i < 7
          const rx = isTactical ? 1.55 + rand() * 1.45 : 0.45 + rand() * 0.9
          const ry = isTactical ? 1.15 + rand() * 1.05 : 0.28 + rand() * 0.52
          const rz = isTactical ? 1.35 + rand() * 1.35 : 0.4 + rand() * 0.82
          const yaw = rand() * Math.PI * 2
          const boulderInstIdx = bCols.length
          _dummy.position.set(x, y + ry * 0.36, z)
          _dummy.rotation.set((rand() - 0.5) * 0.22, yaw, (rand() - 0.5) * 0.22)
          _dummy.scale.set(rx, ry, rz)
          _dummy.updateMatrix()
          pushMat(bMats)
          bCols.push(pal[i % pal.length])
          if (isTactical) {
            boulders.push({
              id: this.nextCoverId++,
              kind: 'boulder',
              instanceIndex: boulderInstIdx,
              x,
              y,
              z,
              rx,
              ry,
              rz,
              yaw,
            })
          }
        }

        // C. 44 biome-scaled branched desert trees / creosote scrub per chunk
        for (let i = 0; i < 44; i++) {
          const x = minX + rand() * OPEN_WORLD_CHUNK_SIZE
          const z = minZ + rand() * OPEN_WORLD_CHUNK_SIZE
          if (!this.isClearForScatter(x, z, 4)) continue
          if (sampleTerrainSlope(x, z) > 0.48) continue
          const reg = sampleRegionId(x, z)
          if (reg === 'alkali' && rand() < 0.62) continue
          const y = sampleTerrainHeight(x, z)
          const isTree = reg !== 'alkali' && i < 12
          const sc = isTree ? 1.55 + rand() * 1.35 : 0.62 + rand() * 0.72
          _dummy.position.set(x, y - 0.05, z)
          _dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI * 2, (rand() - 0.5) * 0.14)
          _dummy.scale.set(sc * (0.9 + rand() * 0.3), sc * (isTree ? 1.25 : 0.85), sc * (0.9 + rand() * 0.3))
          _dummy.updateMatrix()
          pushMat(sMats)
          const spal = SCRUB_PALETTE[reg]
          sCols.push(spal[i % spal.length])
        }

        // D. Highway roadside utility pylons & guardrails in this chunk
        const key = `${gx},${gz}`
        const rMats: number[] = []
        const rCols: number[] = []
        const pList = pylonBuckets.get(key)
        if (pList) {
          for (const p of pList) {
            _dummy.position.set(p.x, p.y, p.z)
            _dummy.rotation.set(0, p.yaw, 0)
            _dummy.scale.set(1, 1, 1)
            _dummy.updateMatrix()
            pushMat(rMats)
            rCols.push(p.color)
          }
        }
        const gMats: number[] = []
        const gCols: number[] = []
        const gList = railBuckets.get(key)
        if (gList) {
          for (const g of gList) {
            _dummy.position.set(g.x, g.y, g.z)
            _dummy.rotation.set(0, g.yaw, 0)
            _dummy.scale.set(1, 1, 1)
            _dummy.updateMatrix()
            pushMat(gMats)
            gCols.push(g.color)
          }
        }

        this.chunks.push({
          gx,
          gz,
          cx,
          cz,
          boulders,
          boulderMatrices: new Float32Array(bMats),
          boulderColors: new Uint32Array(bCols),
          spireMatrices: new Float32Array(spMats),
          spireColors: new Uint32Array(spCols),
          scrubMatrices: new Float32Array(sMats),
          scrubColors: new Uint32Array(sCols),
          roadsideMatrices: new Float32Array(rMats),
          roadsideColors: new Uint32Array(rCols),
          railMatrices: new Float32Array(gMats),
          railColors: new Uint32Array(gCols),
          mountedVisual: false,
          mountedPhysics: false,
          visualGroup: null,
          boulderMesh: null,
          spireMesh: null,
          scrubMesh: null,
          pylonMesh: null,
          railMesh: null,
          destroyedBoulders: null,
          destroyedSpires: null,
          destroyedScrub: null,
          destroyedPylons: null,
          destroyedRails: null,
          boulderDestroyed: null,
          colliders: [],
        })
      }
    }
  }

  private addInstancedLayer(
    g: T.Group,
    geo: T.BufferGeometry,
    mat: T.Material,
    matrices: Float32Array,
    colors: Uint32Array,
    castShadow: boolean,
    destroyed: Uint8Array | null,
  ): T.InstancedMesh | null {
    if (colors.length === 0) return null
    const inst = new T.InstancedMesh(geo, mat, colors.length)
    const dst = inst.instanceMatrix.array as Float32Array
    dst.set(matrices)
    if (destroyed) {
      for (let i = 0; i < colors.length; i++) {
        if (destroyed[i]) dst.fill(0, i * 16, i * 16 + 16)
      }
    }
    for (let i = 0; i < colors.length; i++) {
      inst.setColorAt(i, _tmpCol.setHex(colors[i]))
    }
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    inst.computeBoundingSphere()
    inst.castShadow = castShadow
    inst.receiveShadow = true
    inst.userData.noCarve = true
    g.add(inst)
    return inst
  }

  private mountVisual(ch: ScatterChunkData) {
    if (ch.mountedVisual) return
    const g = new T.Group()
    ch.boulderMesh = this.addInstancedLayer(
      g,
      this.stoneGeo,
      this.scatterMat,
      ch.boulderMatrices,
      ch.boulderColors,
      true,
      ch.destroyedBoulders,
    )
    ch.spireMesh = this.addInstancedLayer(
      g,
      this.spireGeo,
      this.scatterMat,
      ch.spireMatrices,
      ch.spireColors,
      true,
      ch.destroyedSpires,
    )
    ch.scrubMesh = this.addInstancedLayer(
      g,
      this.scrubGeo,
      this.scatterMat,
      ch.scrubMatrices,
      ch.scrubColors,
      false,
      ch.destroyedScrub,
    )
    ch.pylonMesh = this.addInstancedLayer(
      g,
      this.pylonGeo,
      this.metalMat,
      ch.roadsideMatrices,
      ch.roadsideColors,
      true,
      ch.destroyedPylons,
    )
    ch.railMesh = this.addInstancedLayer(
      g,
      this.railGeo,
      this.metalMat,
      ch.railMatrices,
      ch.railColors,
      false,
      ch.destroyedRails,
    )
    this.root.add(g)
    ch.visualGroup = g
    ch.mountedVisual = true
  }

  private unmountVisual(ch: ScatterChunkData) {
    if (!ch.mountedVisual || !ch.visualGroup) return
    this.root.remove(ch.visualGroup)
    ch.visualGroup.traverse((o) => {
      if (o instanceof T.InstancedMesh) o.dispose()
    })
    ch.visualGroup = null
    ch.boulderMesh = null
    ch.spireMesh = null
    ch.scrubMesh = null
    ch.pylonMesh = null
    ch.railMesh = null
    ch.mountedVisual = false
  }

  isScatterCollider(handle: number): boolean {
    return this.colliderHandles.has(handle)
  }

  private mountPhysics(ch: ScatterChunkData) {
    if (ch.mountedPhysics) return
    for (let i = 0; i < ch.boulders.length; i++) {
      if (ch.boulderDestroyed?.[i]) {
        ch.colliders.push(null)
        continue
      }
      const b = ch.boulders[i]
      const tpl = b.kind === 'spire' ? this.spireTemplate : this.stoneTemplate
      const mats = b.kind === 'spire' ? ch.spireMatrices : ch.boulderMatrices
      const off = b.instanceIndex * 16
      const m0 = mats[off],
        m1 = mats[off + 1],
        m2 = mats[off + 2]
      const m4 = mats[off + 4],
        m5 = mats[off + 5],
        m6 = mats[off + 6]
      const m8 = mats[off + 8],
        m9 = mats[off + 9],
        m10 = mats[off + 10]
      const m12 = mats[off + 12],
        m13 = mats[off + 13],
        m14 = mats[off + 14]
      const src = tpl.verts
      const worldVerts = new Float32Array(src.length)
      for (let v = 0; v < src.length; v += 3) {
        const lx = src[v],
          ly = src[v + 1],
          lz = src[v + 2]
        worldVerts[v] = m0 * lx + m4 * ly + m8 * lz + m12
        worldVerts[v + 1] = m1 * lx + m5 * ly + m9 * lz + m13
        worldVerts[v + 2] = m2 * lx + m6 * ly + m10 * lz + m14
      }
      const col = this.world.createCollider(R.ColliderDesc.trimesh(worldVerts, tpl.indices))
      this.colliderHandles.add(col.handle)
      ch.colliders.push(col)
    }
    ch.mountedPhysics = true
  }

  private unmountPhysics(ch: ScatterChunkData) {
    if (!ch.mountedPhysics) return
    for (const c of ch.colliders) {
      if (c) {
        this.colliderHandles.delete(c.handle)
        this.world.removeCollider(c, false)
      }
    }
    ch.colliders.length = 0
    ch.mountedPhysics = false
  }

  /**
   * Vaporize (Nova) or shatter/clear (HE) desert boulders, sandstone spires, scrub trees, roadside utility pylons,
   * and highway guardrails inside a blast sphere so scatter NEVER floats intact over a newly blasted crater!
   */
  applyBlast(
    center: Vec,
    radius: number,
    mode: 'he' | 'nova',
  ): {
    bouldersDestroyed: number
    propsDestroyed: number
    destroyedPositions: Vec[]
    destroyedColliderHandles: number[]
  } {
    const safeR = Math.max(1.2, radius)
    const reach = OPEN_WORLD_CHUNK_SIZE * 0.55 + safeR + 4
    let bouldersDestroyed = 0
    let propsDestroyed = 0
    const destroyedPositions: Vec[] = []
    const destroyedColliderHandles: number[] = []
    let collidersChanged = false

    const blastLayer = (
      matrices: Float32Array,
      count: number,
      mesh: T.InstancedMesh | null,
      getMask: () => Uint8Array,
      existingMask: Uint8Array | null,
      effR: number,
      recordPos: boolean,
    ) => {
      if (count === 0) return
      const rSq = effR * effR
      let mask = existingMask
      let meshDirty = false
      for (let i = 0; i < count; i++) {
        if (mask && mask[i]) continue
        const off = i * 16
        const ix = matrices[off + 12]
        const iy = matrices[off + 13]
        const iz = matrices[off + 14]
        const dx = ix - center.x
        const dz = iz - center.z
        const dy = (iy - center.y) * 0.55
        if (dx * dx + dy * dy + dz * dz > rSq) continue
        if (!mask) mask = getMask()
        mask[i] = 1
        propsDestroyed++
        if (recordPos && destroyedPositions.length < 12) {
          destroyedPositions.push(new V(ix, iy + 0.5, iz))
        }
        if (mesh) {
          ;(mesh.instanceMatrix.array as Float32Array).fill(0, off, off + 16)
          meshDirty = true
        }
      }
      if (meshDirty && mesh) {
        mesh.instanceMatrix.needsUpdate = true
      }
    }

    for (const ch of this.chunks) {
      if (Math.abs(ch.cx - center.x) > reach || Math.abs(ch.cz - center.z) > reach) continue
      const isNova = mode === 'nova'
      const boulderR = isNova ? safeR + 1.4 : safeR * 1.18 + 0.8
      const spireR = isNova ? safeR + 0.9 : safeR >= 4.2 ? safeR * 0.95 : 0
      const scrubR = isNova ? safeR + 1.8 : safeR * 1.42 + 0.8
      const roadPropR = isNova ? safeR + 1.5 : safeR * 1.35 + 0.6

      blastLayer(
        ch.boulderMatrices,
        ch.boulderColors.length,
        ch.boulderMesh,
        () => (ch.destroyedBoulders = new Uint8Array(ch.boulderColors.length)),
        ch.destroyedBoulders,
        boulderR,
        true,
      )
      if (spireR > 0) {
        blastLayer(
          ch.spireMatrices,
          ch.spireColors.length,
          ch.spireMesh,
          () => (ch.destroyedSpires = new Uint8Array(ch.spireColors.length)),
          ch.destroyedSpires,
          spireR,
          true,
        )
      }
      blastLayer(
        ch.scrubMatrices,
        ch.scrubColors.length,
        ch.scrubMesh,
        () => (ch.destroyedScrub = new Uint8Array(ch.scrubColors.length)),
        ch.destroyedScrub,
        scrubR,
        false,
      )
      blastLayer(
        ch.roadsideMatrices,
        ch.roadsideColors.length,
        ch.pylonMesh,
        () => (ch.destroyedPylons = new Uint8Array(ch.roadsideColors.length)),
        ch.destroyedPylons,
        roadPropR,
        true,
      )
      blastLayer(
        ch.railMatrices,
        ch.railColors.length,
        ch.railMesh,
        () => (ch.destroyedRails = new Uint8Array(ch.railColors.length)),
        ch.destroyedRails,
        roadPropR,
        true,
      )

      // Remove Rapier trimesh colliders in strict 1:1 lockstep with blasted visual boulders & spires!
      if (ch.boulders.length > 0) {
        for (let i = 0; i < ch.boulders.length; i++) {
          if (ch.boulderDestroyed?.[i]) continue
          const b = ch.boulders[i]
          const isSpire = b.kind === 'spire'
          const visualMask = isSpire ? ch.destroyedSpires : ch.destroyedBoulders
          let hit = !!(visualMask && visualMask[b.instanceIndex])
          if (!hit) {
            const effR = isSpire ? spireR : boulderR
            if (effR > 0) {
              const dx = b.x - center.x
              const dz = b.z - center.z
              const dy = (b.y - center.y) * 0.55
              if (dx * dx + dy * dy + dz * dz <= effR * effR) {
                hit = true
                // Keep visual instance strictly in lockstep if center-proximity caught it
                if (isSpire) {
                  if (!ch.destroyedSpires) ch.destroyedSpires = new Uint8Array(ch.spireColors.length)
                  ch.destroyedSpires[b.instanceIndex] = 1
                  if (ch.spireMesh) {
                    ;(ch.spireMesh.instanceMatrix.array as Float32Array).fill(
                      0,
                      b.instanceIndex * 16,
                      b.instanceIndex * 16 + 16,
                    )
                    ch.spireMesh.instanceMatrix.needsUpdate = true
                  }
                } else {
                  if (!ch.destroyedBoulders) ch.destroyedBoulders = new Uint8Array(ch.boulderColors.length)
                  ch.destroyedBoulders[b.instanceIndex] = 1
                  if (ch.boulderMesh) {
                    ;(ch.boulderMesh.instanceMatrix.array as Float32Array).fill(
                      0,
                      b.instanceIndex * 16,
                      b.instanceIndex * 16 + 16,
                    )
                    ch.boulderMesh.instanceMatrix.needsUpdate = true
                  }
                }
              }
            }
          }
          if (!hit) continue
          if (!ch.boulderDestroyed) ch.boulderDestroyed = new Uint8Array(ch.boulders.length)
          ch.boulderDestroyed[i] = 1
          bouldersDestroyed++
          if (ch.mountedPhysics && ch.colliders[i]) {
            const col = ch.colliders[i]!
            destroyedColliderHandles.push(col.handle)
            this.colliderHandles.delete(col.handle)
            this.world.removeCollider(col, false)
            ch.colliders[i] = null
            collidersChanged = true
          }
        }
      }
    }

    if (collidersChanged) this.world.propagateModifiedBodyPositionsToColliders()
    return { bouldersDestroyed, propsDestroyed, destroyedPositions, destroyedColliderHandles }
  }

  /** Restore all blasted desert boulders, spires, scrub, utility pylons & guardrails on reset / load! */
  reset() {
    let collidersChanged = false
    for (const ch of this.chunks) {
      const hadDestroyed =
        !!ch.destroyedBoulders ||
        !!ch.destroyedSpires ||
        !!ch.destroyedScrub ||
        !!ch.destroyedPylons ||
        !!ch.destroyedRails ||
        !!ch.boulderDestroyed
      if (!hadDestroyed) continue
      ch.destroyedBoulders = null
      ch.destroyedSpires = null
      ch.destroyedScrub = null
      ch.destroyedPylons = null
      ch.destroyedRails = null
      ch.boulderDestroyed = null
      if (ch.mountedVisual) {
        this.unmountVisual(ch)
        this.mountVisual(ch)
      }
      if (ch.mountedPhysics) {
        this.unmountPhysics(ch)
        this.mountPhysics(ch)
        collidersChanged = true
      }
    }
    if (collidersChanged) this.world.propagateModifiedBodyPositionsToColliders()
  }

  update(focusPos: Vec, forceFull = false) {
    let mountBudget = forceFull ? 999 : 2
    for (const ch of this.chunks) {
      const d = Math.hypot(ch.cx - focusPos.x, ch.cz - focusPos.z)
      if (!ch.mountedVisual && d <= VISUAL_STREAM_IN && mountBudget > 0) {
        this.mountVisual(ch)
        mountBudget--
      } else if (ch.mountedVisual && d > VISUAL_STREAM_OUT) {
        this.unmountVisual(ch)
      }

      if (!ch.mountedPhysics && d <= PHYSICS_STREAM_IN) {
        this.mountPhysics(ch)
      } else if (ch.mountedPhysics && d > PHYSICS_STREAM_OUT) {
        this.unmountPhysics(ch)
      }
    }
  }

  /** Collect tactical boulder obstacles & cover around a sliding nav window center. */
  collectObstaclesNear(cx: number, cz: number, halfExtent: number, outObs: StaticBox[], outCover?: CoverObstacle[]) {
    for (const ch of this.chunks) {
      if (
        Math.abs(ch.cx - cx) > halfExtent + OPEN_WORLD_CHUNK_SIZE * 0.6 ||
        Math.abs(ch.cz - cz) > halfExtent + OPEN_WORLD_CHUNK_SIZE * 0.6
      ) {
        continue
      }
      for (let i = 0; i < ch.boulders.length; i++) {
        if (ch.boulderDestroyed?.[i]) continue
        const b = ch.boulders[i]
        if (Math.abs(b.x - cx) > halfExtent || Math.abs(b.z - cz) > halfExtent) continue
        const hw = b.rx * 0.72
        const hd = b.rz * 0.72
        const h = b.kind === 'spire' ? b.ry * 1.8 : b.ry * 0.94
        outObs.push({ x: b.x, z: b.z, halfW: hw, halfD: hd, yaw: b.yaw, height: h, minY: b.y })
        if (outCover) {
          outCover.push({ id: b.id, x: b.x, z: b.z, halfW: hw, halfD: hd, yaw: b.yaw, low: h < 1.55, y: b.y })
        }
      }
    }
  }

  getActiveCounts() {
    let visual = 0
    let physics = 0
    for (const ch of this.chunks) {
      if (ch.mountedVisual) visual++
      if (ch.mountedPhysics) physics++
    }
    return { visual, physics }
  }

  dispose() {
    for (const ch of this.chunks) {
      this.unmountVisual(ch)
      this.unmountPhysics(ch)
    }
    this.chunks.length = 0
    this.stoneGeo.dispose()
    this.spireGeo.dispose()
    this.scrubGeo.dispose()
    this.pylonGeo.dispose()
    this.railGeo.dispose()
    this.scatterMat.dispose()
    this.metalMat.dispose()
    this.root.parent?.remove(this.root)
  }
}
