import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { random, type Vec } from '../art'
import { enhanceBatchMaterial } from '../shaders'
import type { CoverObstacle } from '../ai'
import type { StaticBox } from '../nav'
import {
  OPEN_WORLD_BASE_BLUEPRINTS,
  OPEN_WORLD_CHUNK_GRID,
  OPEN_WORLD_CHUNK_SIZE,
  OPEN_WORLD_HALF,
  OPEN_WORLD_MINOR_POIS,
  OPEN_WORLD_RIM_HALF,
  sampleRoadProximity,
  sampleTerrainHeight,
  sampleTerrainSlope,
} from './terrainField'

export type TacticalBoulderRecord = {
  id: number
  x: number
  y: number
  z: number
  rx: number
  ry: number
  rz: number
  yaw: number
}

type ScatterChunkData = {
  gx: number
  gz: number
  cx: number
  cz: number
  boulders: TacticalBoulderRecord[]
  boulderMatrices: Float32Array
  boulderColors: Uint32Array
  scrubMatrices: Float32Array
  scrubColors: Uint32Array
  mountedVisual: boolean
  mountedPhysics: boolean
  visualGroup: T.Group | null
  colliders: R.Collider[]
}

const VISUAL_STREAM_IN = 380
const VISUAL_STREAM_OUT = 440
const PHYSICS_STREAM_IN = 195
const PHYSICS_STREAM_OUT = 235

const BOULDER_COLORS = [0xb67247, 0x995838, 0xc7895c, 0x7a513e] as const
const SCRUB_COLORS = [0x827841, 0x9a8248, 0x625f34, 0xb29156] as const

const _dummy = new T.Object3D()
const _tmpCol = new T.Color()

/**
 * Chunked Instanced Desert Scatter & Natural Cover Boulders for Sector 06:
 * - Deterministically generates boulders & sagebrush per `128m` chunk (strictly clear of bases, minor POIs & highways!)
 * - Streams instanced visual meshes within `380m` (budgeted `<= 2` chunks/frame)
 * - Streams Rapier3D physics colliders + cover obstacles for large cover boulders within `195m` so open-desert
 *   skirmishes have genuine natural cover for both players and AI!
 */
export class ScatterChunkManager {
  readonly root = new T.Group()
  private chunks: ScatterChunkData[] = []
  private stoneGeo: T.BufferGeometry
  private scrubGeo: T.BufferGeometry
  private scatterMat: T.MeshStandardMaterial
  private nextCoverId = 4000

  constructor(
    parent: T.Object3D,
    private world: R.World,
  ) {
    this.root.name = 'openWorldScatter'
    parent.add(this.root)

    // Perturbed sandstone boulder geometry shared across all chunks
    this.stoneGeo = new T.IcosahedronGeometry(1, 1)
    const sPos = this.stoneGeo.attributes.position
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i)
      const vy = sPos.getY(i)
      const vz = sPos.getZ(i)
      const warp = 0.8 + 0.25 * Math.sin(vx * 3.5 + vy * 2.3) * Math.cos(vz * 3.1 - vx * 1.8)
      sPos.setXYZ(i, vx * warp, vy * warp * 0.72, vz * warp)
    }
    this.stoneGeo.computeVertexNormals()
    this.stoneGeo.userData.shared = true

    this.scrubGeo = new T.ConeGeometry(0.18, 0.72, 5)
    this.scrubGeo.translate(0, 0.32, 0)
    this.scrubGeo.userData.shared = true

    this.scatterMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.04,
      envMapIntensity: 0.72,
    })
    enhanceBatchMaterial(this.scatterMat, 'matte')

    this.generateChunkSpecs()
  }

  private readonly _roadScratch = { dist: 0, roadY: 0, roadMask: 0, gradeMask: 0 }

  private isClearForScatter(x: number, z: number, minPadMargin: number): boolean {
    if (Math.abs(x) > OPEN_WORLD_HALF - 18 || Math.abs(z) > OPEN_WORLD_HALF - 18) return false
    const road = sampleRoadProximity(x, z, this._roadScratch)
    if (road.dist < 11.5) return false
    for (let i = 0; i < OPEN_WORLD_BASE_BLUEPRINTS.length; i++) {
      const b = OPEN_WORLD_BASE_BLUEPRINTS[i]
      const lim = b.flatRadius + minPadMargin
      const dx = x - b.x
      const dz = z - b.z
      if (dx * dx + dz * dz < lim * lim) return false
    }
    for (let i = 0; i < OPEN_WORLD_MINOR_POIS.length; i++) {
      const p = OPEN_WORLD_MINOR_POIS[i]
      const lim = 20 + minPadMargin * 0.4
      const dx = x - p.x
      const dz = z - p.z
      if (dx * dx + dz * dz < lim * lim) return false
    }
    return true
  }

  private generateChunkSpecs() {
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
        const sMats: number[] = []
        const sCols: number[] = []

        // 18 boulders/rocks per chunk (including ~5 tactical cover-sized outcrops)
        for (let i = 0; i < 24; i++) {
          const x = minX + rand() * OPEN_WORLD_CHUNK_SIZE
          const z = minZ + rand() * OPEN_WORLD_CHUNK_SIZE
          if (!this.isClearForScatter(x, z, 10)) continue
          const slope = sampleTerrainSlope(x, z)
          if (slope > 0.62) continue
          const y = sampleTerrainHeight(x, z)
          const isTactical = i < 7
          const rx = isTactical ? 1.55 + rand() * 1.45 : 0.45 + rand() * 0.85
          const ry = isTactical ? 1.15 + rand() * 1.05 : 0.28 + rand() * 0.48
          const rz = isTactical ? 1.35 + rand() * 1.35 : 0.4 + rand() * 0.78
          const yaw = rand() * Math.PI * 2
          _dummy.position.set(x, y + ry * 0.38, z)
          _dummy.rotation.set((rand() - 0.5) * 0.22, yaw, (rand() - 0.5) * 0.22)
          _dummy.scale.set(rx, ry, rz)
          _dummy.updateMatrix()
          const me = _dummy.matrix.elements
          for (let k = 0; k < 16; k++) bMats.push(me[k])
          bCols.push(BOULDER_COLORS[i % BOULDER_COLORS.length])
          if (isTactical) {
            boulders.push({ id: this.nextCoverId++, x, y, z, rx, ry, rz, yaw })
          }
        }

        // 34 desert scrub / sagebrush tufts per chunk
        for (let i = 0; i < 38; i++) {
          const x = minX + rand() * OPEN_WORLD_CHUNK_SIZE
          const z = minZ + rand() * OPEN_WORLD_CHUNK_SIZE
          if (!this.isClearForScatter(x, z, 4)) continue
          if (sampleTerrainSlope(x, z) > 0.48) continue
          const y = sampleTerrainHeight(x, z)
          const sc = 0.65 + rand() * 1.05
          _dummy.position.set(x, y - 0.04, z)
          _dummy.rotation.set((rand() - 0.5) * 0.25, rand() * Math.PI * 2, (rand() - 0.5) * 0.25)
          _dummy.scale.set(sc * 1.25, sc, sc * 1.1)
          _dummy.updateMatrix()
          const me = _dummy.matrix.elements
          for (let k = 0; k < 16; k++) sMats.push(me[k])
          sCols.push(SCRUB_COLORS[i % SCRUB_COLORS.length])
        }

        this.chunks.push({
          gx,
          gz,
          cx,
          cz,
          boulders,
          boulderMatrices: new Float32Array(bMats),
          boulderColors: new Uint32Array(bCols),
          scrubMatrices: new Float32Array(sMats),
          scrubColors: new Uint32Array(sCols),
          mountedVisual: false,
          mountedPhysics: false,
          visualGroup: null,
          colliders: [],
        })
      }
    }
  }

  private mountVisual(ch: ScatterChunkData) {
    if (ch.mountedVisual) return
    const g = new T.Group()
    if (ch.boulderColors.length > 0) {
      const inst = new T.InstancedMesh(this.stoneGeo, this.scatterMat, ch.boulderColors.length)
      ;(inst.instanceMatrix.array as Float32Array).set(ch.boulderMatrices)
      for (let i = 0; i < ch.boulderColors.length; i++) {
        inst.setColorAt(i, _tmpCol.setHex(ch.boulderColors[i]))
      }
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
      inst.computeBoundingSphere()
      inst.castShadow = true
      inst.receiveShadow = true
      inst.userData.noCarve = true
      g.add(inst)
    }
    if (ch.scrubColors.length > 0) {
      const inst = new T.InstancedMesh(this.scrubGeo, this.scatterMat, ch.scrubColors.length)
      ;(inst.instanceMatrix.array as Float32Array).set(ch.scrubMatrices)
      for (let i = 0; i < ch.scrubColors.length; i++) {
        inst.setColorAt(i, _tmpCol.setHex(ch.scrubColors[i]))
      }
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
      inst.computeBoundingSphere()
      inst.castShadow = false
      inst.receiveShadow = true
      inst.userData.noCarve = true
      g.add(inst)
    }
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
    ch.mountedVisual = false
  }

  private mountPhysics(ch: ScatterChunkData) {
    if (ch.mountedPhysics) return
    for (const b of ch.boulders) {
      const halfY = b.ry * 0.68
      const col = this.world.createCollider(
        R.ColliderDesc.cuboid(b.rx * 0.72, halfY, b.rz * 0.72)
          .setTranslation(b.x, b.y + halfY * 0.75, b.z)
          .setRotation({ x: 0, y: Math.sin(b.yaw * 0.5), z: 0, w: Math.cos(b.yaw * 0.5) }),
      )
      ch.colliders.push(col)
    }
    ch.mountedPhysics = true
  }

  private unmountPhysics(ch: ScatterChunkData) {
    if (!ch.mountedPhysics) return
    for (const c of ch.colliders) this.world.removeCollider(c, false)
    ch.colliders.length = 0
    ch.mountedPhysics = false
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
      for (const b of ch.boulders) {
        if (Math.abs(b.x - cx) > halfExtent || Math.abs(b.z - cz) > halfExtent) continue
        const hw = b.rx * 0.72
        const hd = b.rz * 0.72
        const h = b.ry * 1.15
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
    this.scrubGeo.dispose()
    this.scatterMat.dispose()
    this.root.parent?.remove(this.root)
  }
}
