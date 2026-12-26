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
}

// Ground-level static obstacles matching src/range.ts (bunker, backstop, freight containers, concrete barriers)
const STATIC_OBSTACLES: readonly StaticBox[] = [
  // Range control bunker (01)
  { x: -10.5, z: -2.7, halfW: 5.3, halfD: 3.6, yaw: 0 },
  // Backstop & access gate (02)
  { x: 1.6, z: -18.0, halfW: 7.0, halfD: 2.0, yaw: 0 },
  // Ground-level shipping containers (freight y === 0)
  { x: 11.4, z: 0.95, halfW: 3.5, halfD: 1.5, yaw: 0 },
  { x: 13.0, z: -9.0, halfW: 1.5, halfD: 3.5, yaw: 0 },
  { x: -12.0, z: -13.0, halfW: 3.5, halfD: 1.5, yaw: 0 },
  { x: 15.0, z: 12.0, halfW: 1.5, halfD: 3.5, yaw: 0 },
  { x: -15.0, z: 14.0, halfW: 1.5, halfD: 3.5, yaw: 0 },
  { x: 5.0, z: 18.0, halfW: 3.5, halfD: 1.5, yaw: 0 },
  // Low concrete barriers
  { x: 5.72, z: 6.43, halfW: 1.78, halfD: 0.36, yaw: -0.18 },
  { x: -2.84, z: -5.22, halfW: 1.78, halfD: 0.36, yaw: 0.1 },
  { x: -9.0, z: 7.2, halfW: 1.78, halfD: 0.36, yaw: 0 },
  { x: 8.0, z: -8.82, halfW: 1.78, halfD: 0.36, yaw: 0.7 },
  { x: -5.5, z: 16.0, halfW: 1.78, halfD: 0.36, yaw: 0 },
  { x: -15.0, z: -9.0, halfW: 1.78, halfD: 0.36, yaw: 0 },
]

function pointInsideBox(px: number, pz: number, b: StaticBox, pad: number): boolean {
  const dx = px - b.x
  const dz = pz - b.z
  if (b.yaw === 0) {
    return Math.abs(dx) <= b.halfW + pad && Math.abs(dz) <= b.halfD + pad
  }
  const cos = Math.cos(-b.yaw)
  const sin = Math.sin(-b.yaw)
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
  // Pre-allocated A* scratch buffers (zero allocations during path queries!)
  private gScore = new Float32Array(CELL_COUNT)
  private fScore = new Float32Array(CELL_COUNT)
  private cameFrom = new Int32Array(CELL_COUNT)
  private closed = new Uint8Array(CELL_COUNT)
  private openHeap = new Int32Array(CELL_COUNT * 2)
  private rawPath: number[] = []

  constructor() {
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
        for (let k = 0; k < STATIC_OBSTACLES.length; k++) {
          if (pointInsideBox(wx, wz, STATIC_OBSTACLES[k], PAD)) {
            hit = true
            break
          }
        }
        // Platform east railing (x=19.45) and narrow gap between platform & shipping container
        if (wx > 19.1 && wz >= -6.6 && wz <= 0.6) hit = true
        this.blocked[idx] = hit ? 1 : 0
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
  hasClearSegment(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax
    const dz = bz - az
    const dist = Math.hypot(dx, dz)
    if (dist < 0.25) return true
    const steps = Math.ceil(dist / 0.45)
    let prevElev = this.elevationAt(ax, az)
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const px = ax + dx * t
      const pz = az + dz * t
      if (Math.abs(px) > 20.6 || Math.abs(pz) > 20.6) return false
      const ix = this.toCellX(px)
      const iz = this.toCellZ(pz)
      const idx = iz * GRID_DIM + ix
      if (this.blocked[idx]) return false
      const curElev = this.elev[idx]
      if (Math.abs(curElev - prevElev) > 0.65) return false
      prevElev = curElev
    }
    return true
  }

  /**
   * Compute a smooth waypoint path from `start` to `goal`.
   * If `avoidThreat` is provided, cells directly between the soldier and threat receive a mild
   * exposure penalty so flanking/cover-seeking soldiers naturally route behind containers and barriers.
   */
  findPath(start: Vec, goal: Vec, avoidThreat?: Vec, out: NavPoint[] = []): NavPoint[] {
    out.length = 0

    // Fast path when straight line is unobstructed and no threat-avoidance routing is requested
    if (!avoidThreat && this.hasClearSegment(start.x, start.z, goal.x, goal.z)) {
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
    const MAX_EXPANSIONS = 380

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

    // String-pulling / line-of-sight smoothing for natural human cornering!
    let anchorX = start.x
    let anchorZ = start.z
    let i = 0
    while (i < this.rawPath.length) {
      let farthest = i
      for (let j = this.rawPath.length - 1; j > i; j--) {
        const cIdx = this.rawPath[j]
        const wx = this.cellCenterX(cIdx % GRID_DIM)
        const wz = this.cellCenterZ((cIdx / GRID_DIM) | 0)
        if (this.hasClearSegment(anchorX, anchorZ, wx, wz)) {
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
 */
export function computeSquadSeparation(
  selfIndex: number,
  selfPos: Vec,
  allPositions: readonly Vec[],
  allAlive: readonly boolean[],
  out: Vec,
): Vec {
  out.setScalar(0)
  const minDist = 1.55
  const minDistSq = minDist * minDist
  for (let i = 0; i < allPositions.length; i++) {
    if (i === selfIndex || !allAlive[i]) continue
    const other = allPositions[i]
    const dx = selfPos.x - other.x
    const dz = selfPos.z - other.z
    const dSq = dx * dx + dz * dz
    if (dSq >= minDistSq || dSq < 1e-6) continue
    const d = Math.sqrt(dSq)
    const weight = ((minDist - d) / minDist) * 2.4
    out.x += (dx / d) * weight
    out.z += (dz / d) * weight
  }
  if (out.lengthSq() > 4.5 * 4.5) {
    _sepVec.copy(out).setLength(4.5)
    out.copy(_sepVec)
  }
  return out
}
