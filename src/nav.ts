import { V, type Vec } from './art'

const GRID_MIN = -21
const GRID_MAX = 21
const CELL_SIZE = 1.0
const GRID_DIM = Math.round((GRID_MAX - GRID_MIN) / CELL_SIZE) // 42x42 = 1764 cells
const CELL_COUNT = GRID_DIM * GRID_DIM
const PAD = 0.44 // Soldier capsule radius (0.375) + clearance margin

type StaticBox = {
  x: number
  z: number
  halfW: number
  halfD: number
  yaw: number
  height: number
  barrierId?: number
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

function cellElevation(wx: number, wz: number): number {
  // Elevated concrete platform (x in [14.5, 19.5], z in [-6.5, 0.5], top y = 2.0)
  if (wx >= 14.55 && wx <= 19.3 && wz >= -6.4 && wz <= 0.5) return 2.0
  // Walkable stair approach (x in [15.0, 19.0], z in [0.5, 4.5], rising from 0.2 at z=4.5 to 2.0 at z=0.5)
  if (wx >= 15.0 && wx <= 19.0 && wz > 0.5 && wz <= 4.7) {
    const t = Math.max(0, Math.min(1, (4.7 - wz) / 4.2))
    return t * 2.0
  }
  return 0
}

export type NavPoint = { x: number; y: number; z: number }

const NEIGHBOR_DX = [1, -1, 0, 0, 1, -1, 1, -1]
const NEIGHBOR_DZ = [0, 0, 1, -1, 1, 1, -1, -1]
const NEIGHBOR_COST = [1, 1, 1, 1, 1.414, 1.414, 1.414, 1.414]

/**
 * Lightweight 42x42 tactical navigation grid over Dustfall Range with A* pathfinding,
 * elevation-aware stair transitions, sightline-exposure cost weighting, and string-pulling smoothing.
 */
export class TacticalNav {
  private blocked = new Uint8Array(CELL_COUNT)
  private elev = new Float32Array(CELL_COUNT)
  private baseOpaqueHeight = new Float32Array(CELL_COUNT)
  private opaqueHeight = new Float32Array(CELL_COUNT)
  private cellBarrierId = new Int8Array(CELL_COUNT)
  private exposure = new Float32Array(CELL_COUNT)
  private hazard = new Float32Array(CELL_COUNT)
  private threatReady = false
  // Pre-allocated A* scratch buffers (zero allocations during path queries!)
  private gScore = new Float32Array(CELL_COUNT)
  private fScore = new Float32Array(CELL_COUNT)
  private cameFrom = new Int32Array(CELL_COUNT)
  private closed = new Uint8Array(CELL_COUNT)
  private openHeap = new Int32Array(CELL_COUNT * 2)
  private rawPath: number[] = []

  constructor() {
    this.cellBarrierId.fill(-1)
    for (let iz = 0; iz < GRID_DIM; iz++) {
      const wz = GRID_MIN + (iz + 0.5) * CELL_SIZE
      for (let ix = 0; ix < GRID_DIM; ix++) {
        const wx = GRID_MIN + (ix + 0.5) * CELL_SIZE
        const idx = iz * GRID_DIM + ix
        this.elev[idx] = cellElevation(wx, wz)
        // Perimeter boundary check
        if (Math.abs(wx) > 20.6 || Math.abs(wz) > 20.6) {
          this.blocked[idx] = 1
          continue
        }
        // Check static ground obstacles (elevated platform itself is walkable at y=2!)
        let hit = false
        let obsH = 0
        for (let k = 0; k < STATIC_OBSTACLES.length; k++) {
          const obs = STATIC_OBSTACLES[k]
          if (pointInsideBox(wx, wz, obs, PAD)) {
            hit = true
          }
          // Sightline opacity uses true obstacle footprint (small 0.08m margin) so cover shadows stay crisp
          if (pointInsideBox(wx, wz, obs, 0.08) && obs.height > obsH) {
            obsH = obs.height
            if (obs.barrierId !== undefined) this.cellBarrierId[idx] = obs.barrierId
          }
        }
        // Platform east railing (x=19.45) and narrow gap between platform & shipping container
        if (wx > 19.1 && wz >= -6.6 && wz <= 0.6) hit = true
        this.blocked[idx] = hit ? 1 : 0
        this.baseOpaqueHeight[idx] = obsH
        this.opaqueHeight[idx] = obsH
      }
    }
  }

  private toCellX(x: number): number {
    return Math.max(0, Math.min(GRID_DIM - 1, Math.floor((x - GRID_MIN) / CELL_SIZE)))
  }

  private toCellZ(z: number): number {
    return Math.max(0, Math.min(GRID_DIM - 1, Math.floor((z - GRID_MIN) / CELL_SIZE)))
  }

  private cellCenterX(ix: number): number {
    return GRID_MIN + (ix + 0.5) * CELL_SIZE
  }

  private cellCenterZ(iz: number): number {
    return GRID_MIN + (iz + 0.5) * CELL_SIZE
  }

  isWalkable(x: number, z: number): boolean {
    const ix = this.toCellX(x)
    const iz = this.toCellZ(z)
    return this.blocked[iz * GRID_DIM + ix] === 0
  }

  elevationAt(x: number, z: number): number {
    const ix = this.toCellX(x)
    const iz = this.toCellZ(z)
    return this.elev[iz * GRID_DIM + ix]
  }

  exposureAt(x: number, z: number): number {
    if (!this.threatReady) return 0
    const ix = this.toCellX(x)
    const iz = this.toCellZ(z)
    return this.exposure[iz * GRID_DIM + ix]
  }

  hazardAt(x: number, z: number): number {
    if (!this.threatReady) return 0
    const ix = this.toCellX(x)
    const iz = this.toCellZ(z)
    return this.hazard[iz * GRID_DIM + ix]
  }

  /** Update sightline height for a destructible concrete barrier (0..5) when chewed down to rubble. */
  setBarrierCoverHeight(barrierId: number, height: number) {
    for (let i = 0; i < CELL_COUNT; i++) {
      if (this.cellBarrierId[i] === barrierId) {
        this.opaqueHeight[i] = height
      }
    }
  }

  clearThreatMap() {
    this.exposure.fill(0)
    this.hazard.fill(0)
    this.threatReady = false
  }

  resetDynamicState() {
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

    const RAYS = 144
    const STEP = 0.65
    const MAX_DIST = 44
    const soldierEyeH = 1.38

    for (let r = 0; r < RAYS; r++) {
      const ang = (r / RAYS) * Math.PI * 2
      const dx = Math.cos(ang)
      const dz = Math.sin(ang)
      // Constant view-cone factor along this ray: directly in crosshair = 1.0, peripheral = 0.48, behind back = 0.24
      const dot = dx * fx + dz * fz
      const viewWeight = dot > 0.5 ? 0.55 + (dot - 0.5) * 0.9 : 0.24 + Math.max(0, dot + 0.35) * 0.36
      let maxBlockSlope = -Infinity

      for (let dist = 1.0; dist <= MAX_DIST; dist += STEP) {
        const wx = playerX + dx * dist
        const wz = playerZ + dz * dist
        if (Math.abs(wx) > 20.9 || Math.abs(wz) > 20.9) break
        const ix = this.toCellX(wx)
        const iz = this.toCellZ(wz)
        const idx = iz * GRID_DIM + ix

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
          const distFalloff = Math.max(0.35, 1 - dist / 46)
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
              const idx = iz * GRID_DIM + ix
              if (weight > this.hazard[idx]) this.hazard[idx] = weight
            }
          }
        }
      }
    }
  }

  private findNearestOpen(ix: number, iz: number): number {
    const startIdx = iz * GRID_DIM + ix
    if (this.blocked[startIdx] === 0) return startIdx
    for (let r = 1; r <= 4; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue
          const nx = ix + dx
          const nz = iz + dz
          if (nx < 0 || nx >= GRID_DIM || nz < 0 || nz >= GRID_DIM) continue
          const ni = nz * GRID_DIM + nx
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
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const px = ax + dx * t
      const pz = az + dz * t
      if (Math.abs(px) > 20.6 || Math.abs(pz) > 20.6) return false
      const ix = this.toCellX(px)
      const iz = this.toCellZ(pz)
      const idx = iz * GRID_DIM + ix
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

    const gx = gIdx % GRID_DIM
    const gz = (gIdx / GRID_DIM) | 0

    this.gScore.fill(Infinity)
    this.closed.fill(0)
    this.cameFrom.fill(-1)

    let heapSize = 0
    const pushHeap = (idx: number) => {
      if (heapSize >= this.openHeap.length) return
      let i = heapSize++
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

    const popHeap = (): number => {
      const top = this.openHeap[0]
      const last = this.openHeap[--heapSize]
      if (heapSize > 0) {
        let i = 0
        const f = this.fScore[last]
        while (true) {
          const l = (i << 1) + 1
          const r = l + 1
          let smallest = i
          let smallestF = f
          if (l < heapSize && this.fScore[this.openHeap[l]] < smallestF) {
            smallest = l
            smallestF = this.fScore[this.openHeap[l]]
          }
          if (r < heapSize && this.fScore[this.openHeap[r]] < smallestF) {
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

    this.gScore[sIdx] = 0
    this.fScore[sIdx] = Math.hypot(gx - (sIdx % GRID_DIM), gz - ((sIdx / GRID_DIM) | 0))
    pushHeap(sIdx)

    let bestNode = sIdx
    let bestH = this.fScore[sIdx]
    let expansions = 0
    const MAX_EXPANSIONS = useThreatMap ? 480 : 380

    while (heapSize > 0 && expansions < MAX_EXPANSIONS) {
      const cur = popHeap()
      if (this.closed[cur]) continue
      this.closed[cur] = 1
      expansions++

      if (cur === gIdx) {
        bestNode = cur
        break
      }

      const cx = cur % GRID_DIM
      const cz = (cur / GRID_DIM) | 0
      const curElev = this.elev[cur]
      const hCur = Math.hypot(gx - cx, gz - cz)
      if (hCur < bestH) {
        bestH = hCur
        bestNode = cur
      }

      for (let d = 0; d < 8; d++) {
        const nx = cx + NEIGHBOR_DX[d]
        const nz = cz + NEIGHBOR_DZ[d]
        if (nx < 0 || nx >= GRID_DIM || nz < 0 || nz >= GRID_DIM) continue
        const nIdx = nz * GRID_DIM + nx
        if (this.blocked[nIdx] || this.closed[nIdx]) continue

        // Prevent corner-cutting on diagonals through obstacle corners
        if (d >= 4) {
          const adj1 = cz * GRID_DIM + nx
          const adj2 = nz * GRID_DIM + cx
          if (this.blocked[adj1] || this.blocked[adj2]) continue
        }

        // Enforce walkable stair elevation delta (blocks stepping off 2m platform side walls!)
        const nElev = this.elev[nIdx]
        if (Math.abs(nElev - curElev) > 0.68) continue

        let stepCost = NEIGHBOR_COST[d]
        // Threat-avoidance preference: gently penalize cells close to open center right in front of threat
        if (avoidThreat) {
          const wx = this.cellCenterX(nx)
          const wz = this.cellCenterZ(nz)
          const dThreat = Math.hypot(wx - avoidThreat.x, wz - avoidThreat.z)
          if (dThreat < 5.5) stepCost += (5.5 - dThreat) * 0.48
        }
        // Sightline exposure & live hazard avoidance (routes flankers behind containers & out of player crosshair!)
        if (useThreatMap) {
          stepCost += this.exposure[nIdx] * stealthWeight + this.hazard[nIdx] * 6.5
        } else if (this.threatReady && this.hazard[nIdx] > 0.05) {
          stepCost += this.hazard[nIdx] * 5.0
        }

        const tentativeG = this.gScore[cur] + stepCost
        if (tentativeG < this.gScore[nIdx]) {
          this.cameFrom[nIdx] = cur
          this.gScore[nIdx] = tentativeG
          this.fScore[nIdx] = tentativeG + Math.hypot(gx - nx, gz - nz)
          pushHeap(nIdx)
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
        const wx = this.cellCenterX(cIdx % GRID_DIM)
        const wz = this.cellCenterZ((cIdx / GRID_DIM) | 0)
        if (this.hasClearSegment(anchorX, anchorZ, wx, wz, useThreatMap)) {
          farthest = j
          break
        }
      }
      const chosen = this.rawPath[farthest]
      const wx = this.cellCenterX(chosen % GRID_DIM)
      const wz = this.cellCenterZ((chosen / GRID_DIM) | 0)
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
