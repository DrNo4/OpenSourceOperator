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
  extraBlockedFn?: (wx: number, wz: number) => boolean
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
  private readonly minX: number
  private readonly maxX: number
  private readonly minZ: number
  private readonly maxZ: number
  private readonly cellSize: number
  private readonly invCellSize: number
  private readonly dimX: number
  private readonly dimZ: number
  private readonly cellCount: number
  private readonly maxRayDist: number
  private readonly baseMaxExpansions: number
  private baseBlocked: Uint8Array
  private blocked: Uint8Array
  private elev: Float32Array
  private baseOpaqueHeight: Float32Array
  private opaqueHeight: Float32Array
  private cellBarrierId: Int8Array
  private exposure: Float32Array
  private hazard: Float32Array
  private threatReady = false
  // Pre-allocated generation-stamped A* scratch buffers (zero allocations or full-grid wipes during path queries!)
  private gScore: Float32Array
  private fScore: Float32Array
  private cameFrom: Int32Array
  private visitedGen: Uint32Array
  private closedGen: Uint32Array
  private searchGen = 0
  private openHeap: Int32Array
  private heapSize = 0
  private rawPath: number[] = []

  constructor(config: NavMapConfig = RANGE_NAV_CONFIG) {
    this.minX = config.minX
    this.maxX = config.maxX
    this.minZ = config.minZ
    this.maxZ = config.maxZ
    this.cellSize = config.cellSize
    this.invCellSize = 1 / this.cellSize
    this.dimX = Math.round((this.maxX - this.minX) / this.cellSize)
    this.dimZ = Math.round((this.maxZ - this.minZ) / this.cellSize)
    this.cellCount = this.dimX * this.dimZ
    this.maxRayDist = config.maxRayDist ?? Math.hypot(this.maxX - this.minX, this.maxZ - this.minZ)
    this.baseMaxExpansions = config.maxExpansions ?? 380

    this.baseBlocked = new Uint8Array(this.cellCount)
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
    this.openHeap = new Int32Array(this.cellCount * 2)

    this.cellBarrierId.fill(-1)
    const obstacles = config.obstacles
    const borderXMin = this.minX + 0.4
    const borderXMax = this.maxX - 0.4
    const borderZMin = this.minZ + 0.4
    const borderZMax = this.maxZ - 0.4

    for (let iz = 0; iz < this.dimZ; iz++) {
      const wz = this.minZ + (iz + 0.5) * this.cellSize
      for (let ix = 0; ix < this.dimX; ix++) {
        const wx = this.minX + (ix + 0.5) * this.cellSize
        const idx = iz * this.dimX + ix
        const cellY = config.elevationFn(wx, wz)
        this.elev[idx] = cellY
        // Perimeter boundary check
        if (wx < borderXMin || wx > borderXMax || wz < borderZMin || wz > borderZMax) {
          this.blocked[idx] = 1
          continue
        }
        let hit = false
        let obsH = 0
        for (let k = 0; k < obstacles.length; k++) {
          const obs = obstacles[k]
          const baseY = obs.minY ?? 0
          const topY = baseY + obs.height
          // Only block walking if the obstacle spans this cell's standing elevation
          if (cellY + 1.5 > baseY && cellY < topY - 0.15 && pointInsideBox(wx, wz, obs, PAD)) {
            hit = true
          }
          // Sightline opacity tracks world-space top height of any obstacle on this footprint
          if (pointInsideBox(wx, wz, obs, 0.08) && topY > obsH) {
            obsH = topY
            if (obs.barrierId !== undefined) this.cellBarrierId[idx] = obs.barrierId
          }
        }
        if (config.extraBlockedFn && config.extraBlockedFn(wx, wz)) hit = true
        this.blocked[idx] = hit ? 1 : 0
        this.baseBlocked[idx] = hit ? 1 : 0
        this.baseOpaqueHeight[idx] = obsH
        this.opaqueHeight[idx] = obsH
      }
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
    for (let i = 0; i < this.cellCount; i++) {
      if (this.cellBarrierId[i] === barrierId) {
        this.opaqueHeight[i] = height
      }
    }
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
          this.blocked[idx] = 0
          this.opaqueHeight[idx] = Math.min(this.opaqueHeight[idx], Math.max(0, cellY))
        }
      }
    }
  }

  clearThreatMap() {
    this.exposure.fill(0)
    this.hazard.fill(0)
    this.threatReady = false
  }

  resetDynamicState() {
    this.blocked.set(this.baseBlocked)
    this.opaqueHeight.set(this.baseOpaqueHeight)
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
    this.exposure.fill(0)
    this.hazard.fill(0)
    this.threatReady = true

    const fwdLen = Math.hypot(playerFwdX, playerFwdZ)
    const fx = fwdLen > 1e-4 ? playerFwdX / fwdLen : 0
    const fz = fwdLen > 1e-4 ? playerFwdZ / fwdLen : -1

    const STEP = 0.65
    const MAX_DIST = this.maxRayDist
    const soldierEyeH = 1.38
    const minX = this.minX
    const minZ = this.minZ
    const invCellSize = this.invCellSize
    const dimX = this.dimX
    const rayMinX = minX + 0.1
    const rayMaxX = this.maxX - 0.1
    const rayMinZ = minZ + 0.1
    const rayMaxZ = this.maxZ - 0.1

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
        const idx = iz * dimX + ix

        const obsH = this.opaqueHeight[idx]
        if (obsH > 0.35) {
          const slope = (obsH - playerY) / dist
          if (slope > maxBlockSlope) maxBlockSlope = slope
          // Full-height obstruction above player eye blocks everything behind along this ray
          if (obsH >= playerY + 0.15) break
          continue
        }

        const cellStandH = this.elev[idx] + soldierEyeH
        const targetSlope = (cellStandH - playerY) / dist
        if (targetSlope > maxBlockSlope) {
          const distFalloff = Math.max(0.35, 1 - dist / (MAX_DIST + 2))
          const exp = viewWeight * distFalloff
          if (exp > this.exposure[idx]) this.exposure[idx] = exp
        }
      }
    }

    if (hazards && hazardCount > 0) {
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
              const idx = iz * this.dimX + ix
              if (weight > this.hazard[idx]) this.hazard[idx] = weight
            }
          }
        }
      }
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
    let prevElev = this.elevationAt(ax, az)
    const maxEndExp =
      respectThreat && this.threatReady
        ? Math.max(this.exposureAt(ax, az), this.exposureAt(bx, bz)) + 0.18
        : 2
    const minX = this.minX + 0.4
    const maxX = this.maxX - 0.4
    const minZ = this.minZ + 0.4
    const maxZ = this.maxZ - 0.4
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const px = ax + dx * t
      const pz = az + dz * t
      if (px < minX || px > maxX || pz < minZ || pz > maxZ) return false
      const ix = this.toCellX(px)
      const iz = this.toCellZ(pz)
      const idx = iz * this.dimX + ix
      if (this.blocked[idx]) return false
      if (respectThreat && this.threatReady && (this.hazard[idx] > 0.25 || this.exposure[idx] > maxEndExp)) {
        return false
      }
      const curElev = this.elev[idx]
      if (Math.abs(curElev - prevElev) > 0.65) return false
      prevElev = curElev
    }
    return true
  }

  private pushHeap(idx: number) {
    if (this.heapSize >= this.openHeap.length) return
    let i = this.heapSize++
    this.openHeap[i] = idx
    const f = this.fScore[idx]
    while (i > 0) {
      const p = (i - 1) >> 1
      const pIdx = this.openHeap[p]
      if (this.fScore[pIdx] <= f) break
      this.openHeap[i] = pIdx
      i = p
    }
    this.openHeap[i] = idx
  }

  private popHeap(): number {
    const top = this.openHeap[0]
    const last = this.openHeap[--this.heapSize]
    if (this.heapSize > 0) {
      let i = 0
      const f = this.fScore[last]
      while (true) {
        const l = (i << 1) + 1
        const r = l + 1
        let smallest = i
        let smallestF = f
        if (l < this.heapSize && this.fScore[this.openHeap[l]] < smallestF) {
          smallest = l
          smallestF = this.fScore[this.openHeap[l]]
        }
        if (r < this.heapSize && this.fScore[this.openHeap[r]] < smallestF) {
          smallest = r
        }
        if (smallest === i) break
        this.openHeap[i] = this.openHeap[smallest]
        i = smallest
      }
      this.openHeap[i] = last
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
    const useThreatMap = stealthWeight > 0 && this.threatReady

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

    const gx = gIdx % this.dimX
    const gz = (gIdx / this.dimX) | 0

    if (++this.searchGen >= 0xffffffff) {
      this.visitedGen.fill(0)
      this.closedGen.fill(0)
      this.searchGen = 1
    }
    const gen = this.searchGen
    this.heapSize = 0

    this.visitedGen[sIdx] = gen
    this.gScore[sIdx] = 0
    this.cameFrom[sIdx] = -1
    const sdx = gx - (sIdx % this.dimX)
    const sdz = gz - ((sIdx / this.dimX) | 0)
    this.fScore[sIdx] = Math.sqrt(sdx * sdx + sdz * sdz)
    this.pushHeap(sIdx)

    let bestNode = sIdx
    let bestH = this.fScore[sIdx]
    let expansions = 0
    const MAX_EXPANSIONS = useThreatMap ? Math.round(this.baseMaxExpansions * 1.28) : this.baseMaxExpansions

    while (this.heapSize > 0 && expansions < MAX_EXPANSIONS) {
      const cur = this.popHeap()
      if (this.closedGen[cur] === gen) continue
      this.closedGen[cur] = gen
      expansions++

      if (cur === gIdx) {
        bestNode = cur
        break
      }

      const cx = cur % this.dimX
      const cz = (cur / this.dimX) | 0
      const curElev = this.elev[cur]
      const hdx = gx - cx
      const hdz = gz - cz
      const hCur = Math.sqrt(hdx * hdx + hdz * hdz)
      if (hCur < bestH) {
        bestH = hCur
        bestNode = cur
      }

      for (let d = 0; d < 8; d++) {
        const nx = cx + NEIGHBOR_DX[d]
        const nz = cz + NEIGHBOR_DZ[d]
        if (nx < 0 || nx >= this.dimX || nz < 0 || nz >= this.dimZ) continue
        const nIdx = nz * this.dimX + nx
        if (this.blocked[nIdx] || this.closedGen[nIdx] === gen) continue

        // Prevent corner-cutting on diagonals through obstacle corners
        if (d >= 4) {
          const adj1 = cz * this.dimX + nx
          const adj2 = nz * this.dimX + cx
          if (this.blocked[adj1] || this.blocked[adj2]) continue
        }

        // Enforce walkable stair elevation delta (blocks stepping off raised ledges!)
        const nElev = this.elev[nIdx]
        if (Math.abs(nElev - curElev) > 0.68) continue

        let stepCost = NEIGHBOR_COST[d]
        // Threat-avoidance preference: gently penalize cells close to open center right in front of threat
        if (avoidThreat) {
          const wx = this.cellCenterX(nx)
          const wz = this.cellCenterZ(nz)
          const tdx = wx - avoidThreat.x
          const tdz = wz - avoidThreat.z
          const dSq = tdx * tdx + tdz * tdz
          if (dSq < 30.25) stepCost += (5.5 - Math.sqrt(dSq)) * 0.48
        }
        // Sightline exposure & live hazard avoidance (routes flankers behind containers & out of player crosshair!)
        if (useThreatMap) {
          stepCost += this.exposure[nIdx] * stealthWeight + this.hazard[nIdx] * 6.5
        } else if (this.threatReady && this.hazard[nIdx] > 0.05) {
          stepCost += this.hazard[nIdx] * 5.0
        }

        const tentativeG = this.gScore[cur] + stepCost
        if (this.visitedGen[nIdx] !== gen || tentativeG < this.gScore[nIdx]) {
          this.visitedGen[nIdx] = gen
          this.cameFrom[nIdx] = cur
          this.gScore[nIdx] = tentativeG
          const ndx = gx - nx
          const ndz = gz - nz
          this.fScore[nIdx] = tentativeG + Math.sqrt(ndx * ndx + ndz * ndz)
          this.pushHeap(nIdx)
        }
      }
    }

    // Reconstruct raw cell chain
    this.rawPath.length = 0
    let node = bestNode
    while (node !== -1 && node !== sIdx) {
      this.rawPath.push(node)
      node = this.cameFrom[node]
    }
    this.rawPath.reverse()

    if (this.rawPath.length === 0) {
      out.push({ x: goal.x, y: goal.y, z: goal.z })
      return out
    }

    // String-pulling / line-of-sight smoothing for natural human cornering (respects stealth shadows when active!)
    let anchorX = start.x
    let anchorZ = start.z
    let i = 0
    while (i < this.rawPath.length) {
      let farthest = i
      for (let j = this.rawPath.length - 1; j > i; j--) {
        const cIdx = this.rawPath[j]
        const wx = this.cellCenterX(cIdx % this.dimX)
        const wz = this.cellCenterZ((cIdx / this.dimX) | 0)
        if (this.hasClearSegment(anchorX, anchorZ, wx, wz, useThreatMap)) {
          farthest = j
          break
        }
      }
      const chosen = this.rawPath[farthest]
      const wx = this.cellCenterX(chosen % this.dimX)
      const wz = this.cellCenterZ((chosen / this.dimX) | 0)
      const wy = this.elev[chosen] + 0.99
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
