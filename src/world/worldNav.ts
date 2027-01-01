import { V, type Vec } from '../art'
import { TacticalNav, type NavHazard, type NavPoint, type StaticBox } from '../nav'
import type { BuiltBaseCell, BuiltMinorPoiCell } from './baseTemplates'
import type { BuiltCorridorLandmarkCell } from './corridorLandmarks'
import type { ScatterChunkManager } from './scatterChunks'
import type { TerrainChunkManager } from './terrainChunks'
import {
  OPEN_WORLD_BASE_BLUEPRINTS,
  OPEN_WORLD_CORRIDOR_LANDMARKS,
  OPEN_WORLD_HALF,
  OPEN_WORLD_MINOR_POIS,
  OPEN_WORLD_ROADS,
  sampleTerrainHeight,
  sampleTerrainSlope,
} from './terrainField'

type MacroNode = {
  id: number
  x: number
  z: number
  edges: { to: number; dist: number }[]
}

const SLIDING_HALF = 72 // 144m × 144m local wilderness tactical combat grid around player
const SLIDING_CELL = 2.0
const SLIDING_RECENTER_DIST = 36

/**
 * Industry-Standard Hierarchical Open-World Navigation for Sector 06 (`1.2 km × 1.2 km`):
 * - Extends `TacticalNav` transparently so `ai.ts`, `sandbox.ts`, and `reinforcements.ts` work with zero API friction!
 * - **Layer 1 (Macro Graph):** ~68 connected road/base/POI corridor nodes for instant cross-map A* (`< 0.05ms`).
 * - **Layer 2 (Local Micro Grids):** Per-hydrated-base `TacticalNav` (walls/ramps/upper decks) + a player-centered
 *   `144m × 144m` sliding wilderness grid (terrain slopes + scatter boulders + minor POIs) for full 2.5D sightline-shadow flanking!
 */
export class WorldNav extends TacticalNav {
  private macroNodes: MacroNode[] = []
  private slidingGrid!: TacticalNav
  private slidingCenterX = NaN
  private slidingCenterZ = NaN
  private slidingObsScratch: StaticBox[] = []
  private readonly _slopeZRowA = new Float64Array(73)
  private readonly _slopeZRowB = new Float64Array(73)
  private readonly _firstVecScratch = new V()
  private lastThreatArgs: {
    px: number
    py: number
    pz: number
    fx: number
    fz: number
  } | null = null

  constructor(
    private bases: readonly BuiltBaseCell[],
    private pois: readonly BuiltMinorPoiCell[],
    private terrain: TerrainChunkManager,
    private scatter: ScatterChunkManager,
    private landmarks: readonly BuiltCorridorLandmarkCell[] = [],
  ) {
    // Minimal 1-cell stub for parent class (all public queries route through hierarchical layers below)
    super({
      minX: 0,
      maxX: 2,
      minZ: 0,
      maxZ: 2,
      cellSize: 2,
      obstacles: [],
      elevationFn: () => 0,
    })
    this.buildMacroGraph()
    this.recenterSlidingWindow(0, 420, true)
  }

  private buildMacroGraph() {
    const nodes: MacroNode[] = []
    const addNode = (x: number, z: number): number => {
      // Deduplicate nearby waypoints (< 22m)
      for (let i = 0; i < nodes.length; i++) {
        if (Math.hypot(nodes[i].x - x, nodes[i].z - z) < 22) return i
      }
      const id = nodes.length
      nodes.push({ id, x, z, edges: [] })
      return id
    }
    const link = (a: number, b: number) => {
      if (a === b) return
      const na = nodes[a]
      const nb = nodes[b]
      const d = Math.hypot(na.x - nb.x, na.z - nb.z)
      if (!na.edges.some((e) => e.to === b)) na.edges.push({ to: b, dist: d })
      if (!nb.edges.some((e) => e.to === a)) nb.edges.push({ to: a, dist: d })
    }

    // 1. Add every base center + fast-travel gate apron
    for (const bp of OPEN_WORLD_BASE_BLUEPRINTS) {
      const cId = addNode(bp.x, bp.z)
      const gateX = bp.x + Math.sin(bp.yaw) * (bp.radius + 8)
      const gateZ = bp.z + Math.cos(bp.yaw) * (bp.radius + 8)
      const gId = addNode(gateX, gateZ)
      link(cId, gId)
    }

    // 2. Subdivide every highway road corridor every ~75m so long-distance squads follow roads cleanly!
    for (const seg of OPEN_WORLD_ROADS) {
      const len = Math.hypot(seg.bx - seg.ax, seg.bz - seg.az)
      const steps = Math.max(2, Math.round(len / 75))
      let prev = addNode(seg.ax, seg.az)
      for (let s = 1; s <= steps; s++) {
        const t = s / steps
        const nx = seg.ax + (seg.bx - seg.ax) * t
        const nz = seg.az + (seg.bz - seg.az) * t
        const cur = addNode(nx, nz)
        link(prev, cur)
        prev = cur
      }
    }

    // 3. Connect all 16 minor POIs & 9 corridor landmarks to their 2 nearest macro road nodes
    for (const poi of OPEN_WORLD_MINOR_POIS) {
      const pid = addNode(poi.x, poi.z)
      const nearest = nodes
        .filter((n) => n.id !== pid)
        .map((n) => ({ id: n.id, d: Math.hypot(n.x - poi.x, n.z - poi.z) }))
        .sort((a, b) => a.d - b.d)
      for (let k = 0; k < Math.min(2, nearest.length); k++) {
        if (nearest[k].d < 220) link(pid, nearest[k].id)
      }
    }
    for (const lm of OPEN_WORLD_CORRIDOR_LANDMARKS) {
      const lid = addNode(lm.x, lm.z)
      const nearest = nodes
        .filter((n) => n.id !== lid)
        .map((n) => ({ id: n.id, d: Math.hypot(n.x - lm.x, n.z - lm.z) }))
        .sort((a, b) => a.d - b.d)
      for (let k = 0; k < Math.min(2, nearest.length); k++) {
        if (nearest[k].d < 240) link(lid, nearest[k].id)
      }
    }

    this.macroNodes = nodes
  }

  /** Force-rebuild the sliding wilderness grid in place (called when a base is cratered or restored!). */
  invalidateSlidingWindow() {
    if (Number.isFinite(this.slidingCenterX) && Number.isFinite(this.slidingCenterZ)) {
      this.recenterSlidingWindow(this.slidingCenterX, this.slidingCenterZ, true)
    }
  }

  /** Re-center the player-following `144m × 144m` wilderness combat grid whenever player moves > 36m. */
  recenterSlidingWindow(cx: number, cz: number, force = false) {
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) return
    if (!force && Math.hypot(cx - this.slidingCenterX, cz - this.slidingCenterZ) < SLIDING_RECENTER_DIST) {
      return
    }
    this.slidingCenterX = cx
    this.slidingCenterZ = cz
    const obs = this.slidingObsScratch
    obs.length = 0

    // Gather scatter cover boulders, nearby minor POIs, corridor landmarks & non-cratered base walls inside window!
    this.scatter.collectObstaclesNear(cx, cz, SLIDING_HALF + 6, obs)
    for (let i = 0; i < this.pois.length; i++) {
      const p = this.pois[i]
      if (Math.abs(p.center.x - cx) <= SLIDING_HALF + 16 && Math.abs(p.center.z - cz) <= SLIDING_HALF + 16) {
        for (let j = 0; j < p.navObstacles.length; j++) obs.push(p.navObstacles[j])
      }
    }
    for (let i = 0; i < this.landmarks.length; i++) {
      const l = this.landmarks[i]
      if (Math.abs(l.center.x - cx) <= SLIDING_HALF + 28 && Math.abs(l.center.z - cz) <= SLIDING_HALF + 28) {
        for (let j = 0; j < l.navObstacles.length; j++) obs.push(l.navObstacles[j])
      }
    }
    const overlappingBases: BuiltBaseCell[] = []
    for (let i = 0; i < this.bases.length; i++) {
      const b = this.bases[i]
      if (b.cratered) continue
      const pad = Math.max(44, b.radius + 16)
      if (Math.abs(b.center.x - cx) <= SLIDING_HALF + pad && Math.abs(b.center.z - cz) <= SLIDING_HALF + pad) {
        overlappingBases.push(b)
        for (let j = 0; j < b.navObstacles.length; j++) obs.push(b.navObstacles[j])
      }
    }

    const minX = cx - SLIDING_HALF
    const maxX = cx + SLIDING_HALF
    const minZ = cz - SLIDING_HALF
    const maxZ = cz + SLIDING_HALF
    const dimX = Math.ceil((maxX - minX) / SLIDING_CELL - 1e-9)

    // Shared-edge central-difference slope sampling (SLIDING_CELL === 2.0, eps === 1.0 => exact 50% sample reuse!)
    let curRow = this._slopeZRowA
    let nextRow = this._slopeZRowB
    let cachedIz = -1
    let prevHR = 0
    let prevHIx = -2
    const sampleRowZ = (zEdge: number, dst: Float64Array) => {
      for (let i = 0; i < dimX; i++) {
        dst[i] = sampleTerrainHeight(minX + (i + 0.5) * SLIDING_CELL, zEdge)
      }
    }

    const config = {
      minX,
      maxX,
      minZ,
      maxZ,
      cellSize: SLIDING_CELL,
      obstacles: obs,
      elevationFn: (wx: number, wz: number) => {
        for (let i = 0; i < overlappingBases.length; i++) {
          const ov = overlappingBases[i].elevationOverride?.(wx, wz)
          if (ov !== null && ov !== undefined) return ov
        }
        return this.terrain.sampleHeightWithCraters(wx, wz)
      },
      extraBlockedFn: (wx: number, wz: number, ix?: number, iz?: number) => {
        if (Math.abs(wx) > OPEN_WORLD_HALF - 16 || Math.abs(wz) > OPEN_WORLD_HALF - 16) return true
        if (ix === undefined || iz === undefined || dimX > curRow.length) {
          return sampleTerrainSlope(wx, wz) > 0.68
        }
        if (iz !== cachedIz) {
          if (cachedIz >= 0 && iz === cachedIz + 1) {
            const tmp = curRow
            curRow = nextRow
            nextRow = tmp
            sampleRowZ(wz + 1.0, nextRow)
          } else {
            sampleRowZ(wz - 1.0, curRow)
            sampleRowZ(wz + 1.0, nextRow)
          }
          cachedIz = iz
          prevHIx = -2
        }
        const hL = prevHIx === ix - 1 ? prevHR : sampleTerrainHeight(wx - 1.0, wz)
        const hR = sampleTerrainHeight(wx + 1.0, wz)
        prevHR = hR
        prevHIx = ix
        const gx = (hR - hL) * 0.5
        const gz = (nextRow[ix] - curRow[ix]) * 0.5
        return Math.hypot(gx, gz) > 0.68
      },
      maxRayDist: 86,
      maxExpansions: 780,
    }

    if (this.slidingGrid) {
      this.slidingGrid.rebuild(config)
    } else {
      this.slidingGrid = new TacticalNav(config)
    }

    if (this.lastThreatArgs) {
      const t = this.lastThreatArgs
      this.slidingGrid.updateThreatMap(t.px, t.py, t.pz, t.fx, t.fz)
    }
  }

  /** Locate the hydrated non-cratered base whose local nav grid contains `(x, z)` (if any). */
  private findBaseLocalNav(x: number, z: number): BuiltBaseCell | undefined {
    for (let i = 0; i < this.bases.length; i++) {
      const b = this.bases[i]
      if (!b.streamed || b.cratered) continue
      const pad = Math.max(44, b.radius + 14)
      if (Math.abs(x - b.center.x) <= pad && Math.abs(z - b.center.z) <= pad) {
        return b
      }
    }
    return undefined
  }

  private insideSliding(x: number, z: number): boolean {
    return (
      Math.abs(x - this.slidingCenterX) <= SLIDING_HALF - 3 &&
      Math.abs(z - this.slidingCenterZ) <= SLIDING_HALF - 3
    )
  }

  override isWalkable(x: number, z: number): boolean {
    if (Math.abs(x) > OPEN_WORLD_HALF - 14 || Math.abs(z) > OPEN_WORLD_HALF - 14) return false
    const base = this.findBaseLocalNav(x, z)
    if (base) return base.localNav.isWalkable(x, z)
    if (this.insideSliding(x, z)) return this.slidingGrid.isWalkable(x, z)
    return sampleTerrainSlope(x, z) <= 0.68
  }

  override elevationAt(x: number, z: number): number {
    for (let i = 0; i < this.bases.length; i++) {
      const b = this.bases[i]
      if (b.cratered && b.craterStyle === 'nova' && b.novaHoleRadius > 0 && b.novaDepth > 0) {
        const outerR = b.novaHoleRadius + 2.4
        const dx = x - b.center.x
        const dz = z - b.center.z
        const dSq = dx * dx + dz * dz
        if (dSq <= outerR * outerR) {
          const t = Math.sqrt(dSq) / outerR
          const bowlY =
            t <= 0.88
              ? -b.novaDepth * Math.cos((t / 0.88) * Math.PI * 0.5)
              : (1 - (t - 0.88) / 0.12) * 0.45 - 0.02
          return b.padY + bowlY
        }
      } else if (b.streamed && !b.cratered && b.elevationOverride) {
        const ov = b.elevationOverride(x, z)
        if (ov !== null) return ov
      }
    }
    return this.terrain.sampleHeightWithCraters(x, z)
  }

  override exposureAt(x: number, z: number): number {
    const base = this.findBaseLocalNav(x, z)
    if (base) return base.localNav.exposureAt(x, z)
    if (this.insideSliding(x, z)) return this.slidingGrid.exposureAt(x, z)
    return 0
  }

  override hazardAt(x: number, z: number): number {
    const base = this.findBaseLocalNav(x, z)
    if (base) return base.localNav.hazardAt(x, z)
    if (this.insideSliding(x, z)) return this.slidingGrid.hazardAt(x, z)
    return 0
  }

  override setBarrierCoverHeight(barrierId: number, height: number) {
    for (const b of this.bases) {
      if (b.streamed) b.localNav.setBarrierCoverHeight(barrierId, height)
    }
  }

  override carveBlastOpening(center: Vec, radius: number) {
    const base = this.findBaseLocalNav(center.x, center.z)
    if (base) base.localNav.carveBlastOpening(center, radius)
    if (this.insideSliding(center.x, center.z)) this.slidingGrid.carveBlastOpening(center, radius)
  }

  override clearThreatMap() {
    this.lastThreatArgs = null
    for (const b of this.bases) b.localNav.clearThreatMap()
    this.slidingGrid.clearThreatMap()
  }

  override resetDynamicState() {
    for (const b of this.bases) b.localNav.resetDynamicState()
    this.slidingGrid.resetDynamicState()
  }

  override updateThreatMap(
    playerX: number,
    playerY: number,
    playerZ: number,
    playerFwdX: number,
    playerFwdZ: number,
    hazards?: readonly NavHazard[],
    hazardCount = hazards?.length ?? 0,
  ) {
    this.lastThreatArgs = { px: playerX, py: playerY, pz: playerZ, fx: playerFwdX, fz: playerFwdZ }
    this.recenterSlidingWindow(playerX, playerZ, false)
    this.slidingGrid.updateThreatMap(playerX, playerY, playerZ, playerFwdX, playerFwdZ, hazards, hazardCount)
    for (const b of this.bases) {
      if (!b.streamed || b.cratered) continue
      if (Math.hypot(b.center.x - playerX, b.center.z - playerZ) <= b.radius + 95) {
        b.localNav.updateThreatMap(playerX, playerY, playerZ, playerFwdX, playerFwdZ, hazards, hazardCount)
      }
    }
  }

  override hasClearSegment(ax: number, az: number, bx: number, bz: number, respectThreat = false): boolean {
    const baseA = this.findBaseLocalNav(ax, az)
    if (baseA && this.findBaseLocalNav(bx, bz) === baseA) {
      return baseA.localNav.hasClearSegment(ax, az, bx, bz, respectThreat)
    }
    if (this.insideSliding(ax, az) && this.insideSliding(bx, bz)) {
      return this.slidingGrid.hasClearSegment(ax, az, bx, bz, respectThreat)
    }
    const dist = Math.hypot(bx - ax, bz - az)
    if (dist < 1) return true
    const steps = Math.min(24, Math.ceil(dist / 6))
    for (let i = 1; i < steps; i++) {
      const t = i / steps
      const sx = ax + (bx - ax) * t
      const sz = az + (bz - az) * t
      if (sampleTerrainSlope(sx, sz) > 0.68) return false
    }
    return true
  }

  /** Instant macro A* over road/base/POI waypoint graph (~68 nodes, <0.05ms!). */
  findMacroRoute(startX: number, startZ: number, goalX: number, goalZ: number): NavPoint[] {
    if (!Number.isFinite(startX + startZ + goalX + goalZ)) return []
    const nodes = this.macroNodes
    const n = nodes.length
    if (n === 0) return [{ x: goalX, y: sampleTerrainHeight(goalX, goalZ) + 0.99, z: goalZ }]

    let startId = 0
    let goalId = 0
    let bestS = Infinity
    let bestG = Infinity
    for (let i = 0; i < n; i++) {
      const ds = Math.hypot(nodes[i].x - startX, nodes[i].z - startZ)
      if (ds < bestS) {
        bestS = ds
        startId = i
      }
      const dg = Math.hypot(nodes[i].x - goalX, nodes[i].z - goalZ)
      if (dg < bestG) {
        bestG = dg
        goalId = i
      }
    }

    if (startId === goalId) {
      return [{ x: goalX, y: this.elevationAt(goalX, goalZ) + 0.99, z: goalZ }]
    }

    const gScore = new Float64Array(n).fill(Infinity)
    const fScore = new Float64Array(n).fill(Infinity)
    const prev = new Int32Array(n).fill(-1)
    const closed = new Uint8Array(n)
    gScore[startId] = 0
    fScore[startId] = Math.hypot(nodes[goalId].x - nodes[startId].x, nodes[goalId].z - nodes[startId].z)

    for (let iter = 0; iter < n; iter++) {
      let cur = -1
      let bestF = Infinity
      for (let i = 0; i < n; i++) {
        if (!closed[i] && fScore[i] < bestF) {
          bestF = fScore[i]
          cur = i
        }
      }
      if (cur < 0 || cur === goalId) break
      closed[cur] = 1
      const edges = nodes[cur].edges
      for (let e = 0; e < edges.length; e++) {
        const to = edges[e].to
        if (closed[to]) continue
        const candG = gScore[cur] + edges[e].dist
        if (candG < gScore[to]) {
          gScore[to] = candG
          prev[to] = cur
          fScore[to] = candG + Math.hypot(nodes[goalId].x - nodes[to].x, nodes[goalId].z - nodes[to].z)
        }
      }
    }

    const chain: number[] = []
    let u = goalId
    while (u !== -1 && u !== startId) {
      chain.push(u)
      u = prev[u]
    }
    chain.reverse()

    const pts: NavPoint[] = []
    for (const id of chain) {
      const nd = nodes[id]
      pts.push({ x: nd.x, y: this.elevationAt(nd.x, nd.z) + 0.99, z: nd.z })
    }
    pts.push({ x: goalX, y: this.elevationAt(goalX, goalZ) + 0.99, z: goalZ })
    return pts
  }

  override findPath(
    start: Vec,
    goal: Vec,
    avoidThreat?: Vec,
    out: NavPoint[] = [],
    stealthWeight = 0,
  ): NavPoint[] {
    out.length = 0
    if (!Number.isFinite(start.x + start.z + goal.x + goal.z)) return out
    const dist = Math.hypot(goal.x - start.x, goal.z - start.z)

    // 1. Inside the same hydrated non-cratered base -> full high-res base localNav A*!
    const baseS = this.findBaseLocalNav(start.x, start.z)
    const baseG = this.findBaseLocalNav(goal.x, goal.z)
    if (baseS && baseS === baseG) {
      return baseS.localNav.findPath(start, goal, avoidThreat, out, stealthWeight)
    }

    // 2. Both endpoints inside sliding wilderness combat window -> full high-res wilderness A*!
    if (dist <= 110 && this.insideSliding(start.x, start.z) && this.insideSliding(goal.x, goal.z)) {
      return this.slidingGrid.findPath(start, goal, avoidThreat, out, stealthWeight)
    }

    // 3. Long-distance hierarchical route: Macro Graph -> local A* into first macro waypoint!
    const macro = this.findMacroRoute(start.x, start.z, goal.x, goal.z)
    if (macro.length === 0) {
      out.push({ x: goal.x, y: this.elevationAt(goal.x, goal.z) + 0.99, z: goal.z })
      return out
    }
    const first = macro[0]
    if (baseS) {
      // Clamp exit target strictly inside base localNav interior bounds before routing to macro[0]
      const pad = Math.max(44, baseS.radius + 14) - 2.5
      const ex = Math.max(baseS.center.x - pad, Math.min(baseS.center.x + pad, first.x))
      const ez = Math.max(baseS.center.z - pad, Math.min(baseS.center.z + pad, first.z))
      const clampedOutside = Math.abs(ex - first.x) > 0.5 || Math.abs(ez - first.z) > 0.5
      this._firstVecScratch.set(ex, this.elevationAt(ex, ez) + 0.99, ez)
      baseS.localNav.findPath(start, this._firstVecScratch, avoidThreat, out, 0)
      if (clampedOutside) out.push(first)
      for (let i = 1; i < macro.length; i++) out.push(macro[i])
      return out
    }
    if (this.insideSliding(start.x, start.z)) {
      const lim = SLIDING_HALF - 4.0
      const ex = Math.max(this.slidingCenterX - lim, Math.min(this.slidingCenterX + lim, first.x))
      const ez = Math.max(this.slidingCenterZ - lim, Math.min(this.slidingCenterZ + lim, first.z))
      const clampedOutside = Math.abs(ex - first.x) > 0.5 || Math.abs(ez - first.z) > 0.5
      this._firstVecScratch.set(ex, this.elevationAt(ex, ez) + 0.99, ez)
      this.slidingGrid.findPath(start, this._firstVecScratch, avoidThreat, out, stealthWeight * 0.5)
      if (clampedOutside) out.push(first)
      for (let i = 1; i < macro.length; i++) out.push(macro[i])
      return out
    }
    for (const pt of macro) out.push(pt)
    return out
  }

  getMacroNodeCount(): number {
    return this.macroNodes.length
  }
}
