import { V, type Vec } from './art'

const PAD = 0.44 // Soldier capsule radius (0.375) + clearance margin

export type StaticBox = {
  x: number
  z: number
  halfW: number
  halfD: number
  yaw: number
  height: number
  barrierId?: number
  minY?: number // optional base elevation (obstacles raised above ground, e.g. upper-floor walls/cover)
}

export type NavMapConfig = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  cellSize: number
  obstacles: readonly StaticBox[]
  elevationFn: (wx: number, wz: number) => number
  extraBlockedFn?: (wx: number, wz: number, ix?: number, iz?: number) => boolean
  maxRayDist?: number
  maxExpansions?: number
}

// Ground-level static obstacles matching src/range.ts (bunker, backstop, freight containers, concrete barriers)
const STATIC_OBSTACLES: readonly StaticBox[] = [
  // Range control bunker (01) — lower roof deck (4.35m) + recessed upper observation gallery (6.7m)
  { x: -10.5, z: -2.7, halfW: 5.3, halfD: 3.6, yaw: 0, height: 4.35 },
  { x: -11.3, z: -3.4, halfW: 4.28, halfD: 2.8, yaw: 0, height: 6.7 },
  // Backstop & access gate (02)
  { x: 1.6, z: -18.0, halfW: 7.0, halfD: 2.0, yaw: 0, height: 4.9 },
  // Ground-level shipping containers (freight y === 0)
  { x: 11.4, z: 0.95, halfW: 3.5, halfD: 1.5, yaw: 0, height: 5.8 }, // double-stacked container
  { x: 13.0, z: -9.0, halfW: 1.5, halfD: 3.5, yaw: 0, height: 2.9 },
  { x: -12.0, z: -13.0, halfW: 3.5, halfD: 1.5, yaw: 0, height: 2.9 },
  { x: 15.0, z: 12.0, halfW: 1.5, halfD: 3.5, yaw: 0, height: 2.9 },
  { x: -15.0, z: 14.0, halfW: 1.5, halfD: 3.5, yaw: 0, height: 2.9 },
  { x: 5.0, z: 18.0, halfW: 3.5, halfD: 1.5, yaw: 0, height: 2.9 },
  // Low concrete barriers (destructible IDs 0..5 matching DestructibleEnvironment)
  { x: 5.72, z: 6.43, halfW: 1.78, halfD: 0.36, yaw: -0.18, height: 1.12, barrierId: 0 },
  { x: -2.84, z: -5.22, halfW: 1.78, halfD: 0.36, yaw: 0.1, height: 1.12, barrierId: 1 },
  { x: -9.0, z: 7.2, halfW: 1.78, halfD: 0.36, yaw: 0, height: 1.12, barrierId: 2 },
  { x: 8.0, z: -8.82, halfW: 1.78, halfD: 0.36, yaw: 0.7, height: 1.12, barrierId: 3 },
  { x: -5.5, z: 16.0, halfW: 1.78, halfD: 0.36, yaw: 0, height: 1.12, barrierId: 4 },
  { x: -15.0, z: -9.0, halfW: 1.78, halfD: 0.36, yaw: 0, height: 1.12, barrierId: 5 },
]

export type NavHazard = {
  x: number
  z: number
  radius: number
}

function pointInsideBox(px: number, pz: number, b: StaticBox, pad: number): boolean {
  const dx = px - b.x
  const dz = pz - b.z
  if (b.yaw === 0) {
    return Math.abs(dx) <= b.halfW + pad && Math.abs(dz) <= b.halfD + pad
  }
  const cos = Math.cos(b.yaw)
  const sin = Math.sin(b.yaw)
  const lx = dx * cos - dz * sin
  const lz = dx * sin + dz * cos
  return Math.abs(lx) <= b.halfW + pad && Math.abs(lz) <= b.halfD + pad
}

function rangeElevation(wx: number, wz: number): number {
  // Elevated concrete platform (x in [14.5, 19.5], z in [-6.5, 0.5], top y = 2.0)
  if (wx >= 14.55 && wx <= 19.3 && wz >= -6.4 && wz <= 0.5) return 2.0
  // Walkable stair approach (x in [15.0, 19.0], z in [0.5, 4.5], rising from 0.2 at z=4.5 to 2.0 at z=0.5)
  if (wx >= 15.0 && wx <= 19.0 && wz > 0.5 && wz <= 4.7) {
    const t = Math.max(0, Math.min(1, (4.7 - wz) / 4.2))
    return t * 2.0
  }
  return 0
}

export const RANGE_NAV_CONFIG: NavMapConfig = {
  minX: -21,
  maxX: 21,
  minZ: -21,
  maxZ: 21,
  cellSize: 1.0,
  obstacles: STATIC_OBSTACLES,
  elevationFn: rangeElevation,
  extraBlockedFn: (wx, wz) => wx > 19.1 && wz >= -6.6 && wz <= 0.6,
  maxRayDist: 44,
  maxExpansions: 380,
}

export type NavPoint = { x: number; y: number; z: number }

const NEIGHBOR_DX = [1, -1, 0, 0, 1, -1, 1, -1]
const NEIGHBOR_DZ = [0, 0, 1, -1, 1, 1, -1, -1]
const NEIGHBOR_COST = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414]

const THREAT_RAYS = 144
const THREAT_RAY_DX = new Float64Array(THREAT_RAYS)
const THREAT_RAY_DZ = new Float64Array(THREAT_RAYS)
for (let r = 0; r < THREAT_RAYS; r++) {
  const ang = (r / THREAT_RAYS) * Math.PI * 2
  THREAT_RAY_DX[r] = Math.cos(ang)
  THREAT_RAY_DZ[r] = Math.sin(ang)
}

/**
 * Lightweight elevation-aware tactical navigation grid with A* pathfinding,
 * stair transitions, sightline-exposure cost weighting, and string-pulling smoothing.
 */
export class TacticalNav {
  private minX: number
  private maxX: number
  private minZ: number
  private maxZ: number
  private cellSize: number
  private invCellSize: number
  private dimX: number
  private dimZ: number
  private cellCount: number
  private maxRayDist: number
  private baseMaxExpansions: number
  private baseBlocked: Uint8Array
  private permanentBlocked: Uint8Array
  private blocked: Uint8Array
  private elev: Float32Array
  private baseOpaqueHeight: Float32Array
  private opaqueHeight: Float32Array
  private cellBarrierId: Int8Array
  private barrierCells = new Map<number, number[]>()
  private exposure: Float32Array
  private hazard: Float32Array
  private threatReady = false
  private terrainVer = 0
  private lastExpTerrainVer = -1
  private lastExpX = NaN
  private lastExpY = NaN
  private lastExpZ = NaN
  private lastExpFx = NaN
  private lastExpFz = NaN
  private hadHazards = false
  // Pre-allocated generation-stamped A* scratch buffers (zero allocations or full-grid wipes during path queries!)
  private gScore: Float32Array
  private fScore: Float32Array
  private cameFrom: Int32Array
  private visitedGen: Uint32Array
  private closedGen: Uint32Array
  private searchGen = 0
  private openHeap: Int32Array
  private heapPos: Int32Array
  private heapSize = 0
  private rawPath: number[] = []

  constructor(config: NavMapConfig = RANGE_NAV_CONFIG) {
    this.minX = config.minX
    this.maxX = config.maxX
    this.minZ = config.minZ
    this.maxZ = config.maxZ
    this.cellSize = config.cellSize
    this.invCellSize = 1 / this.cellSize
    this.dimX = Math.ceil((this.maxX - this.minX) / this.cellSize - 1e-9)
    this.dimZ = Math.ceil((this.maxZ - this.minZ) / this.cellSize - 1e-9)
    this.cellCount = this.dimX * this.dimZ
    this.maxRayDist = config.maxRayDist ?? Math.hypot(this.maxX - this.minX, this.maxZ - this.minZ)
    this.baseMaxExpansions = config.maxExpansions ?? 380

    this.baseBlocked = new Uint8Array(this.cellCount)
    this.permanentBlocked = new Uint8Array(this.cellCount)
    this.blocked = new Uint8Array(this.cellCount)
    this.elev = new Float32Array(this.cellCount)
    this.baseOpaqueHeight = new Float32Array(this.cellCount)
    this.opaqueHeight = new Float32Array(this.cellCount)
    this.cellBarrierId = new Int8Array(this.cellCount)
    this.exposure = new Float32Array(this.cellCount)
    this.hazard = new Float32Array(this.cellCount)
    this.gScore = new Float32Array(this.cellCount)
    this.fScore = new Float32Array(this.cellCount)
    this.cameFrom = new Int32Array(this.cellCount)
    this.visitedGen = new Uint32Array(this.cellCount)
    this.closedGen = new Uint32Array(this.cellCount)
    this.openHeap = new Int32Array(this.cellCount)
    this.heapPos = new Int32Array(this.cellCount)

    this.populateGrid(config)
  }

  /** Rebuild the grid in-place (reusing all 16 TypedArrays when dimensions match — zero GC churn on sliding nav windows!). */
  rebuild(config: NavMapConfig) {
    this.minX = config.minX
    this.maxX = config.maxX
    this.minZ = config.minZ
    this.maxZ = config.maxZ
    this.cellSize = config.cellSize
    this.invCellSize = 1 / this.cellSize
    const nextDimX = Math.ceil((this.maxX - this.minX) / this.cellSize - 1e-9)
    const nextDimZ = Math.ceil((this.maxZ - this.minZ) / this.cellSize - 1e-9)
    const nextCount = nextDimX * nextDimZ
    this.maxRayDist = config.maxRayDist ?? Math.hypot(this.maxX - this.minX, this.maxZ - this.minZ)
    this.baseMaxExpansions = config.maxExpansions ?? 380

    if (nextCount !== this.cellCount) {
      this.dimX = nextDimX
      this.dimZ = nextDimZ
      this.cellCount = nextCount
      this.baseBlocked = new Uint8Array(this.cellCount)
      this.permanentBlocked = new Uint8Array(this.cellCount)
      this.blocked = new Uint8Array(this.cellCount)
      this.elev = new Float32Array(this.cellCount)
      this.baseOpaqueHeight = new Float32Array(this.cellCount)
      this.opaqueHeight = new Float32Array(this.cellCount)
      this.cellBarrierId = new Int8Array(this.cellCount)
      this.exposure = new Float32Array(this.cellCount)
      this.hazard = new Float32Array(this.cellCount)
      this.gScore = new Float32Array(this.cellCount)
      this.fScore = new Float32Array(this.cellCount)
      this.cameFrom = new Int32Array(this.cellCount)
      this.visitedGen = new Uint32Array(this.cellCount)
      this.closedGen = new Uint32Array(this.cellCount)
      this.openHeap = new Int32Array(this.cellCount)
      this.heapPos = new Int32Array(this.cellCount)
    } else {
      this.dimX = nextDimX
      this.dimZ = nextDimZ
      this.baseBlocked.fill(0)
      this.permanentBlocked.fill(0)
      this.blocked.fill(0)
      this.baseOpaqueHeight.fill(0)
      this.opaqueHeight.fill(0)
      this.exposure.fill(0)
      this.hazard.fill(0)
      this.visitedGen.fill(0)
      this.closedGen.fill(0)
    }

    this.searchGen = 0
    this.heapSize = 0
    this.threatReady = false
    this.terrainVer++
    this.lastExpTerrainVer = -1
    this.lastExpX = NaN
    this.lastExpY = NaN
    this.lastExpZ = NaN
    this.lastExpFx = NaN
    this.lastExpFz = NaN
    this.hadHazards = false
    this.barrierCells.clear()

    this.populateGrid(config)
  }

  private populateGrid(config: NavMapConfig) {
    this.cellBarrierId.fill(-1)
    const obstacles = config.obstacles
    const borderXMin = this.minX + 0.4
    const borderXMax = this.maxX - 0.4
    const borderZMin = this.minZ + 0.4
    const borderZMax = this.maxZ - 0.4
    const extraBlockedFn = config.extraBlockedFn

    // Pass 1: Elevation, perimeter border cells & extra terrain walkability blockers
    for (let iz = 0; iz < this.dimZ; iz++) {
      const wz = this.minZ + (iz + 0.5) * this.cellSize
      const rowBase = iz * this.dimX
      const zBorder = wz < borderZMin || wz > borderZMax
      for (let ix = 0; ix < this.dimX; ix++) {
        const wx = this.minX + (ix + 0.5) * this.cellSize
        const idx = rowBase + ix
        this.elev[idx] = config.elevationFn(wx, wz)
        if (zBorder || wx < borderXMin || wx > borderXMax) {
          this.blocked[idx] = 1
          this.baseBlocked[idx] = 1
          this.permanentBlocked[idx] = 1
          continue
        }
        if (extraBlockedFn && extraBlockedFn(wx, wz, ix, iz)) {
          this.blocked[idx] = 1
          this.baseBlocked[idx] = 1
          this.permanentBlocked[idx] = 1
        }
      }
    }

    // Pass 2: Tight rotated-AABB obstacle rasterization (preserves exact obstacle ordering, border skipping & f32 tie-breaks!)
    const maxIxLim = this.dimX - 1
    const maxIzLim = this.dimZ - 1
    for (let k = 0; k < obstacles.length; k++) {
      const obs = obstacles[k]
      const c = Math.cos(obs.yaw)
      const s = Math.sin(obs.yaw)
      const absC = Math.abs(c)
      const absS = Math.abs(s)
      const extX = (obs.halfW + PAD) * absC + (obs.halfD + PAD) * absS
      const extZ = (obs.halfW + PAD) * absS + (obs.halfD + PAD) * absC
      const minIx = Math.max(0, Math.floor((obs.x - extX - this.minX) * this.invCellSize))
      const maxIx = Math.min(maxIxLim, Math.floor((obs.x + extX - this.minX) * this.invCellSize))
      if (minIx > maxIx) continue
      const minIz = Math.max(0, Math.floor((obs.z - extZ - this.minZ) * this.invCellSize))
      const maxIz = Math.min(maxIzLim, Math.floor((obs.z + extZ - this.minZ) * this.invCellSize))
      if (minIz > maxIz) continue

      const baseY = obs.minY ?? 0
      const topY = baseY + obs.height
      const topYF32 = Math.fround(topY)
      const padW = obs.halfW + PAD
      const padD = obs.halfD + PAD
      const opW = obs.halfW + 0.08
      const opD = obs.halfD + 0.08
      const bid = obs.barrierId

      for (let iz = minIz; iz <= maxIz; iz++) {
        const wz = this.minZ + (iz + 0.5) * this.cellSize
        if (wz < borderZMin || wz > borderZMax) continue
        const dz = wz - obs.z
        const rowBase = iz * this.dimX
        for (let ix = minIx; ix <= maxIx; ix++) {
          const wx = this.minX + (ix + 0.5) * this.cellSize
          if (wx < borderXMin || wx > borderXMax) continue
          const dx = wx - obs.x
          const lx = Math.abs(dx * c - dz * s)
          if (lx > padW) continue
          const lz = Math.abs(dx * s + dz * c)
          if (lz > padD) continue
          const idx = rowBase + ix
          const cellY = this.elev[idx]
          if (cellY + 1.5 > baseY && cellY < topY - 0.15) {
            this.blocked[idx] = 1
            this.baseBlocked[idx] = 1
          }
          if (lx <= opW && lz <= opD && topYF32 > this.baseOpaqueHeight[idx]) {
            this.baseOpaqueHeight[idx] = topYF32
            this.opaqueHeight[idx] = topYF32
            if (bid !== undefined) this.cellBarrierId[idx] = bid
          }
        }
      }
    }

    for (let i = 0; i < this.cellCount; i++) {
      const bid = this.cellBarrierId[i]
      if (bid < 0) continue
      let list = this.barrierCells.get(bid)
      if (!list) {
        list = []
        this.barrierCells.set(bid, list)
      }
      list.push(i)
    }
  }

  private toCellX(x: number): number {
    const u = (x - this.minX) * this.invCellSize
    const maxIx = this.dimX - 1
    return !(u > 0) ? 0 : u >= maxIx ? maxIx : u | 0
  }

  private toCellZ(z: number): number {
    const u = (z - this.minZ) * this.invCellSize
    const maxIz = this.dimZ - 1
    return !(u > 0) ? 0 : u >= maxIz ? maxIz : u | 0
  }

  private cellCenterX(ix: number): number {
    return this.minX + (ix + 0.5) * this.cellSize
  }

  private cellCenterZ(iz: number): number {
    return this.minZ + (iz + 0.5) * this.cellSize
  }

  isWalkable(x: number, z: number): boolean {
    if (!(x >= this.minX + 0.4 && x <= this.maxX - 0.4 && z >= this.minZ + 0.4 && z <= this.maxZ - 0.4)) {
      return false
    }
    const ix = this.toCellX(x)
    const iz = this.toCellZ(z)
    return this.blocked[iz * this.dimX + ix] === 0
  }

  elevationAt(x: number, z: number): number {
    const ix = this.toCellX(x)
    const iz = this.toCellZ(z)
    return this.elev[iz * this.dimX + ix]
  }

  exposureAt(x: number, z: number): number {
    if (!this.threatReady) return 0
    const ix = this.toCellX(x)
    const iz = this.toCellZ(z)
    return this.exposure[iz * this.dimX + ix]
  }

  hazardAt(x: number, z: number): number {
    if (!this.threatReady) return 0
    const ix = this.toCellX(x)
    const iz = this.toCellZ(z)
    return this.hazard[iz * this.dimX + ix]
  }

  /** Update sightline height for a destructible concrete barrier when chewed down to rubble. */
  setBarrierCoverHeight(barrierId: number, height: number) {
    const cells = this.barrierCells.get(barrierId)
    if (!cells) return
    const h32 = Math.fround(height)
    let changed = false
    for (let i = 0; i < cells.length; i++) {
      const idx = cells[i]
      if (this.opaqueHeight[idx] !== h32) {
        this.opaqueHeight[idx] = h32
        changed = true
      }
    }
    if (changed) this.terrainVer++
  }

  /** Open walkable & sightline cells inside a wall/cover breach carved by HE or Nova explosives. */
  carveBlastOpening(center: Vec, radius: number) {
    const rSq = radius * radius
    const minIx = Math.max(1, this.toCellX(center.x - radius))
    const maxIx = Math.min(this.dimX - 2, this.toCellX(center.x + radius))
    const minIz = Math.max(1, this.toCellZ(center.z - radius))
    const maxIz = Math.min(this.dimZ - 2, this.toCellZ(center.z + radius))
    for (let iz = minIz; iz <= maxIz; iz++) {
      const wz = this.cellCenterZ(iz)
      const dz = wz - center.z
      for (let ix = minIx; ix <= maxIx; ix++) {
        const wx = this.cellCenterX(ix)
        const dx = wx - center.x
        const dSq = dx * dx + dz * dz
        if (dSq > rSq) continue
        const idx = iz * this.dimX + ix
        const cellY = this.elev[idx]
        // Clear opaque cover & walking blockage if the blast cavity breaches eye/standing elevation
        if (center.y - radius <= cellY + 1.25 && center.y + radius >= cellY + 0.35) {
          if (!this.permanentBlocked[idx]) this.blocked[idx] = 0
          this.opaqueHeight[idx] = Math.min(this.opaqueHeight[idx], Math.max(0, cellY))
        }
      }
    }
    this.terrainVer++
  }

  clearThreatMap() {
    this.exposure.fill(0)
    this.hazard.fill(0)
    this.threatReady = false
    this.lastExpTerrainVer = -1
    this.hadHazards = false
  }

  resetDynamicState() {
    this.blocked.set(this.baseBlocked)
    this.opaqueHeight.set(this.baseOpaqueHeight)
    this.terrainVer++
    this.clearThreatMap()
  }

  /**
   * 2.5D horizon-shadowcasting tactical exposure & hazard map from the player's 3D vantage.
   * Zero allocations, <0.05ms per update: paints sightline shadows behind containers/bunkers/barriers,
   * weights cells inside the player's forward view cone higher than blind-spot flank lanes, and
   * marks active grenades / ignited barrels as high-cost hazard zones for stealth A* routing.
   */
  updateThreatMap(
    playerX: number,
    playerY: number,
    playerZ: number,
    playerFwdX: number,
    playerFwdZ: number,
    hazards?: readonly NavHazard[],
    hazardCount = hazards?.length ?? 0,
  ) {
    const fwdLen = Math.hypot(playerFwdX, playerFwdZ)
    const fx = fwdLen > 1e-4 ? playerFwdX / fwdLen : 0
    const fz = fwdLen > 1e-4 ? playerFwdZ / fwdLen : -1

    const exposureValid =
      this.threatReady &&
      this.lastExpTerrainVer === this.terrainVer &&
      Math.abs(playerX - this.lastExpX) < 1e-5 &&
      Math.abs(playerY - this.lastExpY) < 1e-5 &&
      Math.abs(playerZ - this.lastExpZ) < 1e-5 &&
      Math.abs(fx - this.lastExpFx) < 1e-5 &&
      Math.abs(fz - this.lastExpFz) < 1e-5

    this.threatReady = true

    if (!exposureValid) {
      this.exposure.fill(0)
      this.lastExpTerrainVer = this.terrainVer
      this.lastExpX = playerX
      this.lastExpY = playerY
      this.lastExpZ = playerZ
      this.lastExpFx = fx
      this.lastExpFz = fz

      const STEP = 0.65
      const MAX_DIST = this.maxRayDist
      const soldierEyeH = 1.38
      const minX = this.minX
      const minZ = this.minZ
      const invCellSize = this.invCellSize
      const dimX = this.dimX
      const dimZ = this.dimZ
      const rayMinX = minX + 0.1
      const rayMaxX = Math.min(this.maxX - 0.1, minX + dimX * this.cellSize - 1e-4)
      const rayMinZ = minZ + 0.1
      const rayMaxZ = Math.min(this.maxZ - 0.1, minZ + dimZ * this.cellSize - 1e-4)
      const opaqueHeight = this.opaqueHeight
      const elev = this.elev
      const exposure = this.exposure

      for (let r = 0; r < THREAT_RAYS; r++) {
        const dx = THREAT_RAY_DX[r]
        const dz = THREAT_RAY_DZ[r]
        // Constant view-cone factor along this ray: directly in crosshair = 1.0, peripheral = 0.48, behind back = 0.24
        const dot = dx * fx + dz * fz
        const viewWeight = dot > 0.5 ? 0.55 + (dot - 0.5) * 0.9 : 0.24 + Math.max(0, dot + 0.35) * 0.36
        let maxBlockSlope = -Infinity

        for (let dist = 1.0; dist <= MAX_DIST; dist += STEP) {
          const wx = playerX + dx * dist
          const wz = playerZ + dz * dist
          if (!(wx >= rayMinX && wx <= rayMaxX && wz >= rayMinZ && wz <= rayMaxZ)) break
          const ix = ((wx - minX) * invCellSize) | 0
          const iz = ((wz - minZ) * invCellSize) | 0
          if (ix < 0 || ix >= dimX || iz < 0 || iz >= dimZ) break
          const idx = iz * dimX + ix

          const obsH = opaqueHeight[idx]
          if (obsH > 0.35) {
            const slope = (obsH - playerY) / dist
            if (slope > maxBlockSlope) maxBlockSlope = slope
            // Full-height obstruction above player eye blocks everything behind along this ray
            if (obsH >= playerY + 0.15) break
            continue
          }

          const cellStandH = elev[idx] + soldierEyeH
          const targetSlope = (cellStandH - playerY) / dist
          if (targetSlope > maxBlockSlope) {
            const distFalloff = Math.max(0.35, 1 - dist / (MAX_DIST + 2))
            const exp = viewWeight * distFalloff
            if (exp > exposure[idx]) exposure[idx] = exp
          }
        }
      }
    }

    if (this.hadHazards) {
      this.hazard.fill(0)
    }
    if (hazards && hazardCount > 0) {
      const hazard = this.hazard
      const dimX = this.dimX
      for (let h = 0; h < hazardCount; h++) {
        const hz = hazards[h]
        const rad = Math.max(1, hz.radius)
        const minIx = this.toCellX(hz.x - rad)
        const maxIx = this.toCellX(hz.x + rad)
        const minIz = this.toCellZ(hz.z - rad)
        const maxIz = this.toCellZ(hz.z + rad)
        for (let iz = minIz; iz <= maxIz; iz++) {
          const wz = this.cellCenterZ(iz)
          for (let ix = minIx; ix <= maxIx; ix++) {
            const wx = this.cellCenterX(ix)
            const d = Math.hypot(wx - hz.x, wz - hz.z)
            if (d < rad) {
              const weight = 1 - d / rad
              const idx = iz * dimX + ix
              if (weight > hazard[idx]) hazard[idx] = weight
            }
          }
        }
      }
      this.hadHazards = true
    } else {
      this.hadHazards = false
    }
  }

  private findNearestOpen(ix: number, iz: number): number {
    const startIdx = iz * this.dimX + ix
    if (this.blocked[startIdx] === 0) return startIdx
    for (let r = 1; r <= 4; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue
          const nx = ix + dx
          const nz = iz + dz
          if (nx < 0 || nx >= this.dimX || nz < 0 || nz >= this.dimZ) continue
          const ni = nz * this.dimX + nx
          if (this.blocked[ni] === 0) return ni
        }
      }
    }
    return -1
  }

  /**
   * Check whether a straight segment between two world points stays clear of static obstacles
   * and avoids sudden elevation drop-offs (used for path string-pulling).
   */
  hasClearSegment(ax: number, az: number, bx: number, bz: number, respectThreat = false): boolean {
    const dx = bx - ax
    const dz = bz - az
    const dist = Math.hypot(dx, dz)
    if (dist < 0.25) return true
    const steps = Math.ceil(dist / 0.45)
    const invSteps = 1 / steps
    const stepX = dx * invSteps
    const stepZ = dz * invSteps
    const minX = this.minX + 0.4
    const maxX = this.maxX - 0.4
    const minZ = this.minZ + 0.4
    const maxZ = this.maxZ - 0.4
    const p1x = ax + stepX
    const p1z = az + stepZ
    if (
      !(
        p1x >= minX &&
        p1x <= maxX &&
        p1z >= minZ &&
        p1z <= maxZ &&
        bx >= minX &&
        bx <= maxX &&
        bz >= minZ &&
        bz <= maxZ
      )
    ) {
      return false
    }
    const checkThreat = respectThreat && this.threatReady
    let prevElev = this.elevationAt(ax, az)
    const maxEndExp = checkThreat
      ? Math.max(this.exposureAt(ax, az), this.exposureAt(bx, bz)) + 0.18
      : 2
    const gridMinX = this.minX
    const gridMinZ = this.minZ
    const invCellSize = this.invCellSize
    const dimX = this.dimX
    const maxIx = dimX - 1
    const maxIz = this.dimZ - 1
    const blocked = this.blocked
    const elev = this.elev
    const hazard = this.hazard
    const exposure = this.exposure
    let px = ax
    let pz = az
    let prevIdx = -1
    for (let i = 1; i <= steps; i++) {
      px += stepX
      pz += stepZ
      const ux = (px - gridMinX) * invCellSize
      const uz = (pz - gridMinZ) * invCellSize
      const ix = !(ux > 0) ? 0 : ux >= maxIx ? maxIx : ux | 0
      const iz = !(uz > 0) ? 0 : uz >= maxIz ? maxIz : uz | 0
      const idx = iz * dimX + ix
      if (idx === prevIdx) continue
      prevIdx = idx
      if (blocked[idx]) return false
      if (checkThreat && (hazard[idx] > 0.25 || exposure[idx] > maxEndExp)) {
        return false
      }
      const curElev = elev[idx]
      if (Math.abs(curElev - prevElev) > 0.65) return false
      prevElev = curElev
    }
    return true
  }

  private siftUp(pos: number) {
    const heap = this.openHeap
    const heapPos = this.heapPos
    const fScore = this.fScore
    let i = pos
    const idx = heap[i]
    const f = fScore[idx]
    while (i > 0) {
      const p = (i - 1) >> 1
      const pIdx = heap[p]
      if (fScore[pIdx] <= f) break
      heap[i] = pIdx
      heapPos[pIdx] = i
      i = p
    }
    heap[i] = idx
    heapPos[idx] = i
  }

  private pushHeap(idx: number) {
    const i = this.heapSize++
    this.openHeap[i] = idx
    this.heapPos[idx] = i
    this.siftUp(i)
  }

  private popHeap(): number {
    const heap = this.openHeap
    const heapPos = this.heapPos
    const fScore = this.fScore
    const top = heap[0]
    heapPos[top] = -1
    const size = --this.heapSize
    if (size > 0) {
      const last = heap[size]
      let i = 0
      const f = fScore[last]
      while (true) {
        const l = (i << 1) + 1
        const r = l + 1
        let smallest = i
        let smallestF = f
        if (l < size && fScore[heap[l]] < smallestF) {
          smallest = l
          smallestF = fScore[heap[l]]
        }
        if (r < size && fScore[heap[r]] < smallestF) {
          smallest = r
        }
        if (smallest === i) break
        const sIdx = heap[smallest]
        heap[i] = sIdx
        heapPos[sIdx] = i
        i = smallest
      }
      heap[i] = last
      heapPos[last] = i
    }
    return top
  }

  /**
   * Compute a smooth waypoint path from `start` to `goal`.
   * If `avoidThreat` is provided, cells close to threat receive a penalty; if `stealthWeight > 0`
   * and the threat exposure grid is populated, A* actively routes through sightline shadows behind
   * containers/bunkers and outside the player's forward view cone while steering clear of hazards.
   */
  findPath(start: Vec, goal: Vec, avoidThreat?: Vec, out: NavPoint[] = [], stealthWeight = 0): NavPoint[] {
    out.length = 0
    const threatReady = this.threatReady
    const useThreatMap = stealthWeight > 0 && threatReady

    // Fast path when straight line is unobstructed and no threat-avoidance routing is requested
    if (!avoidThreat && !useThreatMap && this.hasClearSegment(start.x, start.z, goal.x, goal.z)) {
      out.push({ x: goal.x, y: goal.y, z: goal.z })
      return out
    }

    const sIdx = this.findNearestOpen(this.toCellX(start.x), this.toCellZ(start.z))
    const gIdx = this.findNearestOpen(this.toCellX(goal.x), this.toCellZ(goal.z))
    if (sIdx < 0 || gIdx < 0 || sIdx === gIdx) {
      out.push({ x: goal.x, y: goal.y, z: goal.z })
      return out
    }

    const dimX = this.dimX
    const dimZ = this.dimZ
    const minX = this.minX
    const minZ = this.minZ
    const cellSize = this.cellSize
    const blocked = this.blocked
    const elev = this.elev
    const exposure = this.exposure
    const hazard = this.hazard
    const gScore = this.gScore
    const fScore = this.fScore
    const cameFrom = this.cameFrom
    const visitedGen = this.visitedGen
    const closedGen = this.closedGen

    const gx = gIdx % dimX
    const gz = (gIdx / dimX) | 0

    if (++this.searchGen >= 0xffffffff) {
      visitedGen.fill(0)
      closedGen.fill(0)
      this.searchGen = 1
    }
    const gen = this.searchGen
    this.heapSize = 0

    visitedGen[sIdx] = gen
    gScore[sIdx] = 0
    cameFrom[sIdx] = -1
    const sdx = gx - (sIdx % dimX)
    const sdz = gz - ((sIdx / dimX) | 0)
    const sHSq = sdx * sdx + sdz * sdz
    fScore[sIdx] = Math.sqrt(sHSq)
    this.pushHeap(sIdx)

    let bestNode = sIdx
    let bestHSq = sHSq
    let expansions = 0
    const MAX_EXPANSIONS = useThreatMap ? Math.round(this.baseMaxExpansions * 1.28) : this.baseMaxExpansions
    const hasAvoid = !!avoidThreat
    const avoidX = avoidThreat ? avoidThreat.x : 0
    const avoidZ = avoidThreat ? avoidThreat.z : 0

    while (this.heapSize > 0 && expansions < MAX_EXPANSIONS) {
      const cur = this.popHeap()
      if (closedGen[cur] === gen) continue
      closedGen[cur] = gen
      expansions++

      if (cur === gIdx) {
        bestNode = cur
        break
      }

      const cx = cur % dimX
      const cz = (cur / dimX) | 0
      const curElev = elev[cur]
      const hdx = gx - cx
      const hdz = gz - cz
      const hCurSq = hdx * hdx + hdz * hdz
      if (hCurSq < bestHSq) {
        bestHSq = hCurSq
        bestNode = cur
      }

      const curG = gScore[cur]
      for (let d = 0; d < 8; d++) {
        const nx = cx + NEIGHBOR_DX[d]
        const nz = cz + NEIGHBOR_DZ[d]
        if (nx < 0 || nx >= dimX || nz < 0 || nz >= dimZ) continue
        const nIdx = nz * dimX + nx
        if (blocked[nIdx] || closedGen[nIdx] === gen) continue

        // Prevent corner-cutting on diagonals through obstacle corners
        if (d >= 4) {
          const adj1 = cz * dimX + nx
          const adj2 = nz * dimX + cx
          if (blocked[adj1] || blocked[adj2]) continue
        }

        // Enforce walkable stair elevation delta (blocks stepping off raised ledges!)
        const nElev = elev[nIdx]
        if (Math.abs(nElev - curElev) > 0.68) continue

        let stepCost = NEIGHBOR_COST[d]
        // Threat-avoidance preference: gently penalize cells close to open center right in front of threat
        if (hasAvoid) {
          const wx = minX + (nx + 0.5) * cellSize
          const wz = minZ + (nz + 0.5) * cellSize
          const tdx = wx - avoidX
          const tdz = wz - avoidZ
          const dSq = tdx * tdx + tdz * tdz
          if (dSq < 30.25) stepCost += (5.5 - Math.sqrt(dSq)) * 0.48
        }
        // Sightline exposure & live hazard avoidance (routes flankers behind containers & out of player crosshair!)
        if (useThreatMap) {
          stepCost += exposure[nIdx] * stealthWeight + hazard[nIdx] * 6.5
        } else if (threatReady && hazard[nIdx] > 0.05) {
          stepCost += hazard[nIdx] * 5.0
        }

        const tentativeG = curG + stepCost
        const alreadyOpen = visitedGen[nIdx] === gen
        if (!alreadyOpen || tentativeG < gScore[nIdx]) {
          visitedGen[nIdx] = gen
          cameFrom[nIdx] = cur
          gScore[nIdx] = tentativeG
          const ndx = gx - nx
          const ndz = gz - nz
          fScore[nIdx] = tentativeG + Math.sqrt(ndx * ndx + ndz * ndz)
          if (alreadyOpen) this.siftUp(this.heapPos[nIdx])
          else this.pushHeap(nIdx)
        }
      }
    }

    // Reconstruct raw cell chain
    const rawPath = this.rawPath
    rawPath.length = 0
    let node = bestNode
    while (node !== -1 && node !== sIdx) {
      rawPath.push(node)
      node = cameFrom[node]
    }
    rawPath.reverse()

    if (rawPath.length === 0) {
      out.push({ x: goal.x, y: goal.y, z: goal.z })
      return out
    }

    // String-pulling / line-of-sight smoothing for natural human cornering (respects stealth shadows when active!)
    let anchorX = start.x
    let anchorZ = start.z
    let i = 0
    while (i < rawPath.length) {
      let farthest = i
      for (let j = rawPath.length - 1; j > i; j--) {
        const cIdx = rawPath[j]
        const wx = minX + ((cIdx % dimX) + 0.5) * cellSize
        const wz = minZ + (((cIdx / dimX) | 0) + 0.5) * cellSize
        if (this.hasClearSegment(anchorX, anchorZ, wx, wz, useThreatMap)) {
          farthest = j
          break
        }
      }
      const chosen = rawPath[farthest]
      const wx = minX + ((chosen % dimX) + 0.5) * cellSize
      const wz = minZ + (((chosen / dimX) | 0) + 0.5) * cellSize
      const wy = elev[chosen] + 0.99
      out.push({ x: wx, y: wy, z: wz })
      anchorX = wx
      anchorZ = wz
      i = farthest + 1
    }

    // Snap final waypoint to exact requested goal if reachable from last smoothed node
    if (bestNode === gIdx && out.length > 0) {
      out[out.length - 1] = { x: goal.x, y: this.elevationAt(goal.x, goal.z) + 0.99, z: goal.z }
    }
    return out
  }
}

const _sepVec = new V()

/**
 * Compute smooth inter-soldier personal-space separation velocity so squadmates never stack or overlap.
 * When `threatPos` is provided (Advanced/Apex AI), soldiers standing behind a teammate along the
 * player's firing line also step laterally to avoid lining up for over-penetration / collateral shots.
 */
export function computeSquadSeparation(
  selfIndex: number,
  selfPos: Vec,
  allPositions: readonly Vec[],
  allAlive: readonly boolean[],
  out: Vec,
  threatPos?: Vec,
): Vec {
  out.setScalar(0)
  const minDist = 1.55
  const minDistSq = minDist * minDist
  const sx = threatPos ? selfPos.x - threatPos.x : 0
  const sz = threatPos ? selfPos.z - threatPos.z : 0
  const sDist = threatPos ? Math.hypot(sx, sz) : 0
  for (let i = 0; i < allPositions.length; i++) {
    if (i === selfIndex || !allAlive[i]) continue
    const other = allPositions[i]
    const dx = selfPos.x - other.x
    const dz = selfPos.z - other.z
    const dSq = dx * dx + dz * dz
    if (dSq < minDistSq && dSq >= 1e-6) {
      const d = Math.sqrt(dSq)
      const weight = ((minDist - d) / minDist) * 2.4
      out.x += (dx / d) * weight
      out.z += (dz / d) * weight
    }
    // Anti-collinear spread: step laterally out of a teammate's line of fire from threat
    if (threatPos && sDist > 2.0) {
      const ox = other.x - threatPos.x
      const oz = other.z - threatPos.z
      const oDist = Math.hypot(ox, oz)
      if (oDist > 1.2 && sDist > oDist + 0.35 && sDist - oDist < 12.5) {
        const ux = ox / oDist
        const uz = oz / oDist
        const lateral = sx * uz - sz * ux
        if (Math.abs(lateral) < 1.2) {
          const side = Math.abs(lateral) < 0.08 ? (selfIndex % 2 === 0 ? 1 : -1) : lateral > 0 ? 1 : -1
          const w = ((1.2 - Math.abs(lateral)) / 1.2) * 1.45
          out.x += uz * side * w
          out.z += -ux * side * w
        }
      }
    }
  }
  if (out.lengthSq() > 4.5 * 4.5) {
    _sepVec.copy(out).setLength(4.5)
    out.copy(_sepVec)
  }
  return out
}
