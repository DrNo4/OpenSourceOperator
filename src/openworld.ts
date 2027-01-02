import * as T from 'three'
import type R from '@dimforge/rapier3d-compat'
import { V, group, type Vec } from './art'
import type { CoverObstacle } from './ai'
import { DestructibleEnvironment, type DestructibleLayout, type GlassPaneSpec } from './destructibles'
import type { CarvableBoxSpec } from './destruction'
import type { SurfaceType } from './effects'
import {
  disposeSectorObject,
  type BaseAirstrikeZone,
  type BaseCraterStyle,
  type CaptureVisualState,
  type FastTravelPoint,
  type InteractiveTerminal,
  type PropSpawnSpec,
  type SectorInstance,
  type TacticalMapMeta,
  type TacticalMapPoi,
  type TacticalMapRect,
} from './sector'
import { StrongholdSystem, type BaseOwnership, type SubsystemSpec, type TurretSpec } from './stronghold'
import type { TerritoryBaseSpec } from './territory'
import {
  buildMinorPoiCell,
  buildOpenWorldBaseCell,
  type BuiltBaseCell,
  type BuiltMinorPoiCell,
} from './world/baseTemplates'
import { BaseRepairSystem } from './world/baseRepair'
import { PoiCellStreamer } from './world/cellStreamer'
import { CorridorEventSystem } from './world/corridorEvents'
import { buildCorridorLandmarkCell, type BuiltCorridorLandmarkCell } from './world/corridorLandmarks'
import { ScatterChunkManager } from './world/scatterChunks'
import { TerrainChunkManager } from './world/terrainChunks'
import {
  OPEN_WORLD_BASE_BLUEPRINTS,
  OPEN_WORLD_CORRIDOR_LANDMARKS,
  OPEN_WORLD_HALF,
  OPEN_WORLD_MINOR_POIS,
  OPEN_WORLD_ROAD_LINKS,
  bakeOpenWorldTopoCanvas,
  sampleTerrainHeight,
  sampleTerrainSurface,
} from './world/terrainField'
import { WingmanSkiffSystem } from './world/wingmanSkiffs'
import { WorldDirector } from './world/worldDirector'
import { WorldNav } from './world/worldNav'

export const OPEN_WORLD_FOB_POS = new V(0, 1.0, 420)
export const OPEN_WORLD_SPAWN_POS = new V(0, 1.93, 407.5)

export type OpenWorldRuntime = {
  terrain: TerrainChunkManager
  scatter: ScatterChunkManager
  streamer: PoiCellStreamer
  worldNav: WorldNav
  director: WorldDirector
  repair: BaseRepairSystem
  events: CorridorEventSystem
  wingmanSkiffs: WingmanSkiffSystem
  topoCanvas: HTMLCanvasElement
  bases: readonly BuiltBaseCell[]
  pois: readonly BuiltMinorPoiCell[]
  landmarks: readonly BuiltCorridorLandmarkCell[]
  updateStreaming: (
    focusPos: Vec,
    extraPhysicsPoints?: readonly Vec[],
    forceIds?: ReadonlySet<string>,
    forceFull?: boolean,
    urgentForceIds?: ReadonlySet<string>,
  ) => void
  stampTerrainCrater: (x: number, z: number, radius: number, depth: number, mode: 'he' | 'nova') => void
  getHydratedBaseIds: () => string[]
  getTelemetry: () => {
    terrain: ReturnType<TerrainChunkManager['getStats']>
    cells: ReturnType<PoiCellStreamer['getStats']>
    scatter: ReturnType<ScatterChunkManager['getActiveCounts']>
    director: ReturnType<WorldDirector['getStats']>
    macroNodes: number
  }
}

/**
 * SECTOR 06 — REDROCK EXPANSE (1.2 km × 1.2 km Full Open-World Sandbox)
 * Built on industry-standard large-world systems:
 * - 10×10 Chunked Heightfield Terrain with 3 skirted visual LOD rings & streamed Rapier heightfields
 * - Chunked Instanced Desert Scatter & natural tactical cover boulders
 * - 9 Modular Bases (Home FOB + 8 Escalating Syndicate Bases) + 16 Minor Roadside POIs with HLOD proxies
 * - Hierarchical Open-World Navigation (Macro Road Graph + Local Base Grids + Sliding Wilderness Window)
 * - A-Life Virtualization Director (Roving Patrols, Frontline Skirmishes, Dynamic Hydration Bubble)
 * - Aegis Nanite Base Repair & Ruin Reconstruction System
 */
export function openworld(
  scene: T.Scene,
  world: R.World,
  _accentLights?: readonly T.PointLight[],
): SectorInstance {
  const root = group(scene)
  root.name = 'sector06_openworld'

  // 1. Sculpted Chunked Terrain + Instanced Scatter
  const terrain = new TerrainChunkManager(root, world)
  const scatter = new ScatterChunkManager(root, world)

  // 2. Build All 9 Modular Bases + 16 Minor Roadside POIs + 9 Corridor Landmarks (start dehydrated -> HLOD visible)
  const coverIdRef = { next: 100 }
  const builtBases: BuiltBaseCell[] = []
  const builtPois: BuiltMinorPoiCell[] = []
  const builtLandmarks: BuiltCorridorLandmarkCell[] = []

  const allCarvableBoxes: CarvableBoxSpec[] = []
  const allSubsystems: SubsystemSpec[] = []
  const allTurrets: TurretSpec[] = []
  const allBarriers: [number, number, number, number][] = []
  const allGlass: GlassPaneSpec[] = []
  const allLamps: [number, number, number, number?][] = []
  const allBeacons: [number, number, number][] = []
  const allProps: PropSpawnSpec[] = []
  const allCover: CoverObstacle[] = []
  const territoryBases: TerritoryBaseSpec[] = []

  for (const bp of OPEN_WORLD_BASE_BLUEPRINTS) {
    const cell = buildOpenWorldBaseCell(root, world, bp, coverIdRef)
    builtBases.push(cell)
    allCarvableBoxes.push(...cell.carvableBoxes)
    allSubsystems.push(...cell.subsystems)
    allTurrets.push(...cell.turrets)
    allBarriers.push(...cell.barriers)
    allGlass.push(...cell.glassPanes)
    allLamps.push(...cell.lamps)
    allBeacons.push(...cell.beacons)
    allProps.push(...cell.props)
    allCover.push(...cell.cover)
    if (cell.spec) territoryBases.push(cell.spec)
  }

  for (const poiBp of OPEN_WORLD_MINOR_POIS) {
    const poi = buildMinorPoiCell(root, world, poiBp, coverIdRef)
    builtPois.push(poi)
    allCarvableBoxes.push(...poi.carvableBoxes)
    allProps.push(...poi.props)
    allCover.push(...poi.cover)
  }

  for (const lmBp of OPEN_WORLD_CORRIDOR_LANDMARKS) {
    const lm = buildCorridorLandmarkCell(root, world, lmBp, coverIdRef)
    builtLandmarks.push(lm)
    allCarvableBoxes.push(...lm.carvableBoxes)
    allProps.push(...lm.props)
    allCover.push(...lm.cover)
  }

  // 3. Shared Destructibles & Stronghold Infrastructure (streamed per-base via PoiCellStreamer!)
  const destructibleLayout: DestructibleLayout = {
    barriers: allBarriers,
    glassPanes: allGlass,
    lamps: allLamps,
    beacons: allBeacons,
  }
  const destructibles = new DestructibleEnvironment(scene, world, destructibleLayout)
  const stronghold = new StrongholdSystem(root, world, allSubsystems, allTurrets)

  // 4. Cell Streamer, Hierarchical Navigation, Repair, Dynamic Corridor Events, Wingman Skiffs & A-Life Director
  const streamer = new PoiCellStreamer(world, builtBases, builtPois, terrain, stronghold, destructibles, builtLandmarks)
  const worldNav = new WorldNav(builtBases, builtPois, terrain, scatter, builtLandmarks)
  streamer.onBaseGeometryChanged = () => worldNav.invalidateSlidingWindow()
  const repair = new BaseRepairSystem(root, streamer, stronghold)
  const events = new CorridorEventSystem(root, world)
  const wingmanSkiffs = new WingmanSkiffSystem(root)
  const director = new WorldDirector()
  director.reset()

  // Initial synchronous stream mount around Home FOB spawn so Frame 0 is 100% solid & ready!
  terrain.update(OPEN_WORLD_SPAWN_POS, undefined, true)
  scatter.update(OPEN_WORLD_SPAWN_POS, true)
  streamer.update(OPEN_WORLD_SPAWN_POS, undefined, true)
  worldNav.recenterSlidingWindow(OPEN_WORLD_SPAWN_POS.x, OPEN_WORLD_SPAWN_POS.z, true)

  // 5. Pre-baked Topographic Hillshade Canvas + TacticalMap Meta
  const topoCanvas = bakeOpenWorldTopoCanvas(512)
  const mapRects: TacticalMapRect[] = []
  const mapPois: TacticalMapPoi[] = []
  for (const b of builtBases) {
    const isHome = b.blueprint.tier === 0
    const span = isHome ? 56 : b.blueprint.tier === 3 ? 84 : b.blueprint.tier === 2 ? 58 : 44
    const depth = isHome ? 30 : b.blueprint.tier === 3 ? 72 : b.blueprint.tier === 2 ? 54 : 38
    mapRects.push({
      x: b.center.x,
      z: b.center.z,
      w: span,
      d: depth,
      kind: isHome ? 'fob' : 'wall',
      label: b.blueprint.shortName,
      baseId: isHome ? undefined : b.id,
    })
    mapPois.push({
      x: b.center.x,
      z: b.center.z,
      label: b.blueprint.name,
      kind: isHome
        ? 'fob'
        : b.blueprint.tier === 3
          ? 'stronghold'
          : b.blueprint.template === 'industrial_depot'
            ? 'depot'
            : b.blueprint.template === 'mesa_relay'
              ? 'ridge'
              : 'checkpoint',
      baseId: isHome ? undefined : b.id,
      radius: b.radius,
    })
  }
  const mapConfig: TacticalMapMeta = {
    minX: -OPEN_WORLD_HALF,
    maxX: OPEN_WORLD_HALF,
    minZ: -OPEN_WORLD_HALF,
    maxZ: OPEN_WORLD_HALF,
    rects: mapRects,
    pois: mapPois,
    links: OPEN_WORLD_ROAD_LINKS,
  }

  // 6. Fast-Travel Points, Air Strike Zones & Interactive Field Terminals
  const homeCell = builtBases[0]
  const fastTravelPoints: FastTravelPoint[] = [
    {
      id: 'fob_home',
      label: 'AEGIS HOME FOB',
      pos: OPEN_WORLD_SPAWN_POS.clone(),
      yaw: 0,
      alwaysUnlocked: true,
    },
    ...territoryBases.map((b) => ({
      id: `ft_${b.id}`,
      baseId: b.id,
      label: b.name,
      pos: b.fastTravelPos.clone(),
      yaw: b.fastTravelYaw,
    })),
  ]

  const airstrikeZones: BaseAirstrikeZone[] = territoryBases.map((b) => ({
    id: b.id,
    center: b.center.clone(),
    radius: b.radius,
  }))

  const terminals: InteractiveTerminal[] = [
    ...territoryBases.map(
      (b): InteractiveTerminal => ({
        id: 'core',
        baseId: b.id,
        pos: b.corePos.clone(),
        radius: 4.2,
        label: `CAPTURE ${b.name} CORE (+${b.perkLabel})`,
      }),
    ),
    ...territoryBases.map(
      (b): InteractiveTerminal => ({
        id: 'resupply',
        baseId: b.id,
        pos: b.resupplyPos.clone(),
        radius: 3.6,
        label: `${b.shortName} ARMORY · RESUPPLY & REPAIR`,
      }),
    ),
    ...territoryBases.map(
      (b): InteractiveTerminal => ({
        id: 'repair',
        baseId: b.id,
        pos: b.center.clone(),
        radius: 6.5,
        label: `OMNIMATTER REBUILD ${b.name}`,
      }),
    ),
    ...builtPois
      .filter((p) => !!p.salvagePos)
      .map(
        (p): InteractiveTerminal => ({
          id: 'salvage',
          poiId: p.blueprint.id,
          pos: p.salvagePos!.clone(),
          radius: 3.8,
          label: `SALVAGE ${p.blueprint.label} (+${p.blueprint.supplyReward} OM)`,
        }),
      ),
    ...builtLandmarks
      .filter((l) => !!l.salvagePos)
      .map(
        (l): InteractiveTerminal => ({
          id: 'salvage',
          landmarkId: l.id,
          pos: l.salvagePos!.clone(),
          radius: 3.8,
          label: `SALVAGE ${l.blueprint.label} (+${l.blueprint.supplyReward} OM)`,
        }),
      ),
    ...builtLandmarks
      .filter((l) => !!l.mortarTerminalPos)
      .map(
        (l): InteractiveTerminal => ({
          id: 'mortar',
          landmarkId: l.id,
          baseId: l.blueprint.linkedBaseId,
          pos: l.mortarTerminalPos!.clone(),
          radius: 4.0,
          label: `HIJACK ${l.blueprint.label} · FIRE SUPPORT SALVO`,
        }),
      ),
    {
      id: 'resupply',
      pos: homeCell.resupplyPos.clone(),
      radius: 3.6,
      label: 'AEGIS HOME ARMORY · REFILL AMMO, ARMOR & ORDNANCE',
    },
    ...(homeCell.returnPos
      ? [
          {
            id: 'return' as const,
            pos: homeCell.returnPos.clone(),
            radius: 3.6,
            label: 'SECTOR DISPATCH · SWITCH LEVEL OR SANDBOX',
          },
        ]
      : []),
  ]

  // 7. Open-World Runtime Bundle
  const openWorldRuntime: OpenWorldRuntime = {
    terrain,
    scatter,
    streamer,
    worldNav,
    director,
    repair,
    events,
    wingmanSkiffs,
    topoCanvas,
    bases: builtBases,
    pois: builtPois,
    landmarks: builtLandmarks,
    updateStreaming(focusPos, extraPhysicsPoints, forceIds, forceFull = false, urgentForceIds) {
      terrain.update(focusPos, extraPhysicsPoints, forceFull)
      scatter.update(focusPos, forceFull)
      streamer.update(focusPos, forceIds, forceFull, urgentForceIds)
      worldNav.recenterSlidingWindow(focusPos.x, focusPos.z, forceFull)
    },
    stampTerrainCrater(x, z, radius, depth, mode) {
      terrain.stampCrater(x, z, radius, depth, mode)
    },
    getHydratedBaseIds() {
      const out: string[] = []
      for (const b of builtBases) if (b.streamed && b.blueprint.tier > 0) out.push(b.id)
      return out
    },
    getTelemetry() {
      return {
        terrain: terrain.getStats(),
        cells: streamer.getStats(),
        scatter: scatter.getActiveCounts(),
        director: director.getStats(),
        macroNodes: worldNav.getMacroNodeCount(),
      }
    },
  }

  const surfaceAt = (pos: Vec, _normal?: Vec, dynamicBody = false): SurfaceType => {
    if (dynamicBody) return 'metal'
    return sampleTerrainSurface(pos.x, pos.z)
  }

  const setAlarmVisual = (active: boolean) => {
    for (const b of builtBases) {
      if (b.blueprint.tier > 0) {
        b.alarmActive = active
        if (!active) b.raidActive = false
      }
    }
    destructibles.setAlarmMode(active)
  }

  const setBaseOwnership = (owner: BaseOwnership) => {
    for (const b of builtBases) {
      if (b.blueprint.tier > 0) streamer.setBaseOwnershipAt(b.id, owner)
    }
  }

  const setCaptureVisual = (state: CaptureVisualState, progress: number) => {
    for (const b of builtBases) {
      if (b.blueprint.tier > 0) streamer.setBaseCaptureVisualAt(b.id, state, progress)
    }
  }

  const dispose = () => {
    wingmanSkiffs.dispose()
    events.dispose()
    repair.dispose()
    streamer.dispose()
    scatter.dispose()
    terrain.dispose()
    destructibles.dispose()
    stronghold.dispose()
    disposeSectorObject(scene, root)
  }

  return {
    id: 'openworld',
    title: 'Redrock Expanse',
    locationHtml: 'OPEN WORLD SANDBOX <b>/</b> REDROCK EXPANSE',
    missionKind: 'openworld',
    contractTitle: 'OPEN WORLD // REDROCK EXPANSE',
    root,
    spawn: OPEN_WORLD_SPAWN_POS.clone(),
    spawnYaw: 0,
    boundsRadius: OPEN_WORLD_HALF + 28,
    minFloorY: -14,
    navBoundsLimit: OPEN_WORLD_HALF - 18,
    flankBoundsLimit: OPEN_WORLD_HALF - 22,
    destructibles,
    carvableBoxes: allCarvableBoxes,
    nav: worldNav,
    cover: allCover,
    crateCoverIds: [],
    barrierCount: allBarriers.length,
    propsSpec: allProps,
    botSpawns: [], // Streamed dynamically by WorldDirector + base hydration!
    qrfLzPoints: territoryBases.flatMap((b) => b.qrfLzPoints),
    terminals,
    fobPos: OPEN_WORLD_FOB_POS.clone(),
    stronghold,
    territoryBases,
    fastTravelPoints,
    mapConfig,
    openWorld: openWorldRuntime,
    airstrikeZones,
    getRuinSmokePoints: () => streamer.getRuinSmokePoints(),
    surfaceAt,
    groundSurfaceAt: surfaceAt,
    animate: (time: number) => {
      terrain.animate(time)
      streamer.animate(time)
    },
    setAlarmVisual,
    setCaptureVisual,
    setBaseOwnership,
    setBaseAlarmAt: (baseId, active) => streamer.setBaseAlarmAt(baseId, active),
    setBaseOwnershipAt: (baseId, owner) => streamer.setBaseOwnershipAt(baseId, owner),
    setBaseCaptureVisualAt: (baseId, state, progress) => streamer.setBaseCaptureVisualAt(baseId, state, progress),
    setBaseRaidVisualAt: (baseId, active) => streamer.setBaseRaidVisualAt(baseId, active),
    isAirspaceJammed: (pt) => stronghold.isAirspaceJammed(pt),
    isQrfBlocked: () => stronghold.isQrfBlocked(),
    craterBaseAt: (baseId, style) => {
      repair.cancelJob(baseId)
      streamer.craterBaseAt(baseId, style)
    },
    restoreBase: () => {
      events.clear()
      wingmanSkiffs.clear()
      repair.clear()
      scatter.reset()
      streamer.restoreAllBases()
      for (const l of builtLandmarks) {
        if (l.blueprint.kind === 'relay_pylon') streamer.setLandmarkRelayDestroyed(l.id, false)
        if (l.blueprint.kind === 'mortar_battery') {
          streamer.setLandmarkMortarHijacked(l.id, false)
          l.mortarCooldown = 0
        }
        l.cleared = false
        l.salvaged = false
      }
      director.reset()
    },
    restoreBaseAt: (baseId, owner = 'friendly') => streamer.restoreBaseAt(baseId, owner),
    isBaseCratered: () => builtBases.some((b) => b.cratered),
    isBaseCrateredAt: (baseId) => !!streamer.getBase(baseId)?.cratered,
    getCraterStyle: () =>
      builtBases.some((b) => b.cratered && b.craterStyle === 'nova')
        ? 'nova'
        : builtBases.some((b) => b.cratered)
          ? 'jdam'
          : 'none',
    isBaseCollider: (c) => streamer.isBaseColliderHandle(c.handle),
    isTerrainCollider: (c) => terrain.isTerrainCollider(c.handle),
    dispose,
  }
}

export { sampleTerrainHeight }
