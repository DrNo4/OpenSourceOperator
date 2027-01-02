import { V, type Vec } from '../art'
import type { SoldierRole } from '../soldier'
import type { TerritoryController } from '../territory'
import {
  OPEN_WORLD_BASE_BLUEPRINTS,
  OPEN_WORLD_BASE_MAP,
  OPEN_WORLD_CORRIDOR_LANDMARKS,
  OPEN_WORLD_MINOR_POIS,
  sampleTerrainHeight,
  type CorridorLandmarkBlueprint,
  type MinorPoiBlueprint,
  type OpenWorldBaseBlueprint,
  type OpenWorldPerkId,
} from './terrainField'
import type {
  OpenWorldAggression,
  OpenWorldCorridorEvents,
  OpenWorldPatrolDensity,
  OpenWorldSandboxOptions,
  SavedLandmarkState,
  SavedMinorPoiState,
  SavedVirtualPatrol,
} from './worldSave'

export type VirtualSquadKind = 'patrol' | 'poi' | 'garrison' | 'assault'

export type VirtualSquad = {
  id: string
  team: 'enemy' | 'friendly'
  kind: VirtualSquadKind
  homeBaseId?: string
  targetBaseId?: string
  poiId?: string
  pos: Vec
  yaw: number
  route: Vec[]
  routeIdx: number
  speed: number
  members: SoldierRole[]
  hydrated: boolean
  /** True while an orbital drop-pod salvo is actively descending to deploy this squad. */
  deploying?: boolean
  /** Newly assigned checkpoint garrison awaiting Orbital Drop Pod deployment when near the player. */
  pendingPodDeploy?: boolean
  skirmishWithId: string | null
  skirmishTimer: number
  waitTimer: number
}

export type MinorPoiRuntimeState = {
  spec: MinorPoiBlueprint
  cleared: boolean
  targetDestroyed: boolean
  respawnTimer: number
  squadId: string
  owner: 'friendly' | 'hostile'
}

export type CorridorLandmarkRuntimeState = {
  spec: CorridorLandmarkBlueprint
  cleared: boolean
  relayDestroyed: boolean
  squadId: string
}

export type OpenWorldPerks = {
  logisticsSupply: boolean
  reconGrid: boolean
  airEw: boolean
  naniteFoundry: boolean
  armyLogistics: boolean
  orbitalOverdrive: boolean
  defenseNetwork: boolean
  eliteGarrisons: boolean
  frontierSupremacy: boolean
  airstrikeCooldownSec: number
  qrfCooldownMult: number
  friendlyCapBonus: number
  heavyDropSquad: boolean
  passiveSupplyPerMin: number
  thrusterRechargeMult: number
  raidCooldownMult: number
}

export type DirectorTickOutput = {
  hydrateSquads: VirtualSquad[]
  podDeploySquads: VirtualSquad[]
  dehydrateSquadIds: string[]
  passiveSuppliesAdded: number
  syndicateRebuildBaseId: string | null
  syndicateRaidBaseId: string | null
  aegisLaunchAssault: { fromBaseId: string; targetBaseId: string; roles: SoldierRole[] } | null
  aegisAutoCaptureBaseId: string | null
  aegisSiegeWearBase: { baseId: string; casualties: number } | null
  spawnConvoyRoute: { fromBaseId: string; targetBaseId: string } | null
  spawnCrucibleDrop: boolean
  spawnDistressFlare: boolean
  spawnApexHunters: boolean
  banners: string[]
}

export type FrontlineSkirmishMarker = {
  x: number
  z: number
  intensity: number
}

const HYDRATE_DIST = 210
const DEHYDRATE_DIST = 265
const SKIRMISH_ENGAGE_DIST = 48
const SKIRMISH_ATTRITION_SEC = 6.2
const POI_RESPAWN_SEC = 280
const SYNDICATE_REBUILD_WAIT_SEC = 210

const PATROL_CAPS: Record<OpenWorldPatrolDensity, { enemy: number; friendly: number }> = {
  off: { enemy: 0, friendly: 0 },
  low: { enemy: 3, friendly: 2 },
  standard: { enemy: 6, friendly: 4 },
  high: { enemy: 10, friendly: 6 },
}

const AGGRESSION_MULT: Record<OpenWorldAggression, number> = {
  off: 0,
  low: 0.55,
  standard: 1.0,
  relentless: 1.85,
}

const CORRIDOR_EVENT_RATE: Record<OpenWorldCorridorEvents, number> = {
  off: 0,
  standard: 1.0,
  high: 1.85,
}

const ENEMY_PATROL_ROLES: readonly SoldierRole[][] = [
  ['rifleman', 'recon', 'rifleman', 'grenadier'],
  ['rifleman', 'heavy', 'grenadier', 'medic'],
  ['recon', 'marksman', 'rifleman', 'heavy'],
  ['heavy', 'rifleman', 'medic', 'grenadier', 'marksman'],
]

const FRIENDLY_PATROL_ROLES: readonly SoldierRole[][] = [
  ['rifleman', 'heavy', 'medic', 'rifleman'],
  ['rifleman', 'recon', 'grenadier', 'heavy'],
  ['heavy', 'rifleman', 'marksman', 'medic'],
]

const PERK_BIT_BY_ID: Record<OpenWorldPerkId, number> = {
  home: 0,
  logistics_supply: 1 << 0,
  recon_grid: 1 << 1,
  air_ew: 1 << 2,
  nanite_foundry: 1 << 3,
  army_logistics: 1 << 4,
  orbital_overdrive: 1 << 5,
  defense_network: 1 << 6,
  frontier_supremacy: 1 << 7,
}

const BASE_PERK_BIT = new Map<string, number>()
for (const bp of OPEN_WORLD_BASE_BLUEPRINTS) {
  if (bp.perkId) BASE_PERK_BIT.set(bp.id, PERK_BIT_BY_ID[bp.perkId])
}

/**
 * Industry-Standard "A-Life" Open-World Director for Sector 06 (Redrock Expanse):
 * - Runs virtualized patrols, minor roadside POI garrisons, and offscreen frontline border skirmishes at 2 Hz.
 * - Hydrates nearby squads (`<= 210m`) cleanly into real 3D Rapier bots and dehydrates distant ones (`> 265m`)
 *   preserving exact surviving roles & coordinates!
 * - Tracks all 8 Sector 06 perks, territory Voronoi ownership, passive War Supplies income, minor POI salvage,
 *   and configurable Syndicate counter-raids & ruin-rebuild attempts.
 */
export class WorldDirector {
  squads: VirtualSquad[] = []
  pois: MinorPoiRuntimeState[] = []
  landmarks: CorridorLandmarkRuntimeState[] = []
  private squadMap = new Map<string, VirtualSquad>()
  private poiMap = new Map<string, MinorPoiRuntimeState>()
  private landmarkMap = new Map<string, CorridorLandmarkRuntimeState>()
  private starvedBases = new Map<string, number>()
  private nextSquadSeq = 1
  private simAccum = 0
  private supplyAccum = 0
  private patrolSpawnTimer = 4.0
  private raidDirectorTimer = 48.0
  private aegisAssaultTimer = 26.0
  private convoyTimer = 26.0
  private crucibleTimer = 78.0
  private distressTimer = 54.0
  private hunterTimer = 145.0
  private destroyedTimers = new Map<string, number>()
  aegisFrontFromBaseId: string | null = 'fob_home'
  aegisFrontTargetBaseId: string | null = 'dustgate'
  aegisManualTargetBaseId: string | null = null
  tempReconTimer = 0
  private cachedDefaultPerkBits = -1
  private cachedDefaultCapturedCount = -1
  private cachedDefaultPerks: OpenWorldPerks | null = null
  private cachedLivePerkBits = -1
  private cachedLivePassive = -1
  private cachedLivePerks: OpenWorldPerks | null = null
  private readonly _skirmishesOut: FrontlineSkirmishMarker[] = []
  private readonly _tickOut: DirectorTickOutput = {
    hydrateSquads: [],
    podDeploySquads: [],
    dehydrateSquadIds: [],
    passiveSuppliesAdded: 0,
    syndicateRebuildBaseId: null,
    syndicateRaidBaseId: null,
    aegisLaunchAssault: null,
    aegisAutoCaptureBaseId: null,
    aegisSiegeWearBase: null,
    spawnConvoyRoute: null,
    spawnCrucibleDrop: false,
    spawnDistressFlare: false,
    spawnApexHunters: false,
    banners: [],
  }
  basesRepaired = 0

  reset() {
    this.squads.length = 0
    this.pois.length = 0
    this.landmarks.length = 0
    this.squadMap.clear()
    this.poiMap.clear()
    this.landmarkMap.clear()
    this.starvedBases.clear()
    this.destroyedTimers.clear()
    this.cachedDefaultPerkBits = -1
    this.cachedDefaultCapturedCount = -1
    this.cachedDefaultPerks = null
    this.cachedLivePerkBits = -1
    this.cachedLivePassive = -1
    this.cachedLivePerks = null
    this.nextSquadSeq = 1
    this.simAccum = 0
    this.supplyAccum = 0
    this.patrolSpawnTimer = 3.0
    this.raidDirectorTimer = 48.0
    this.aegisAssaultTimer = 24.0
    this.aegisFrontFromBaseId = 'fob_home'
    this.aegisFrontTargetBaseId = 'dustgate'
    this.aegisManualTargetBaseId = null
    this.tempReconTimer = 0
    this.convoyTimer = 24.0
    this.crucibleTimer = 72.0
    this.distressTimer = 52.0
    this.hunterTimer = 140.0
    this.basesRepaired = 0

    // Seed all 16 Minor Roadside POIs with their initial virtualized guard squads
    for (let i = 0; i < OPEN_WORLD_MINOR_POIS.length; i++) {
      const spec = OPEN_WORLD_MINOR_POIS[i]
      const squad = this.createPoiSquad(spec)
      const st: MinorPoiRuntimeState = {
        spec,
        cleared: false,
        targetDestroyed: false,
        respawnTimer: 0,
        squadId: squad.id,
        owner: 'hostile',
      }
      this.pois.push(st)
      this.poiMap.set(spec.id, st)
    }

    // Seed all 9 Corridor Landmarks (setpieces, base-linked sabotage relays & field clone-fab outposts)
    for (let i = 0; i < OPEN_WORLD_CORRIDOR_LANDMARKS.length; i++) {
      const spec = OPEN_WORLD_CORRIDOR_LANDMARKS[i]
      const squad = this.createLandmarkSquad(spec)
      const st: CorridorLandmarkRuntimeState = {
        spec,
        cleared: false,
        relayDestroyed: false,
        squadId: squad.id,
      }
      this.landmarks.push(st)
      this.landmarkMap.set(spec.id, st)
    }

    // Seed initial Syndicate & Aegis roving patrols across the frontier so the world feels alive from second 0!
    this.seedInitialPatrols()
  }

  private createLandmarkSquad(spec: CorridorLandmarkBlueprint): VirtualSquad {
    const id = `lm_${spec.id}_${this.nextSquadSeq++}`
    const roles: SoldierRole[] = []
    if (spec.kind === 'relay_pylon') {
      roles.push('heavy', 'rifleman', 'recon', 'medic')
      if (spec.guardCount >= 5) roles.push('marksman')
    } else if (spec.kind === 'clone_outpost') {
      roles.push('heavy', 'heavy', 'grenadier', 'marksman', 'rifleman', 'medic')
    } else {
      roles.push('rifleman', 'recon', 'grenadier', 'heavy')
      if (spec.guardCount >= 5) roles.push('medic')
    }
    const y = sampleTerrainHeight(spec.x, spec.z)
    const sq: VirtualSquad = {
      id,
      team: 'enemy',
      kind: 'poi',
      poiId: spec.id,
      pos: new V(spec.x, y, spec.z),
      yaw: spec.yaw,
      route: [new V(spec.x, y, spec.z)],
      routeIdx: 0,
      speed: 0,
      members: roles,
      hydrated: false,
      skirmishWithId: null,
      skirmishTimer: 0,
      waitTimer: 0,
    }
    this.squads.push(sq)
    this.squadMap.set(id, sq)
    return sq
  }

  private createPoiSquad(spec: MinorPoiBlueprint): VirtualSquad {
    const id = `poi_${spec.id}_${this.nextSquadSeq++}`
    const roles: SoldierRole[] = []
    if (spec.kind === 'watchtower') {
      roles.push('marksman', 'marksman', 'recon')
      if (spec.guardCount >= 4) roles.push('rifleman')
    } else if (spec.kind === 'sensor_post') {
      roles.push('heavy', 'rifleman', 'marksman', 'grenadier')
      if (spec.guardCount >= 5) roles.push('medic')
    } else if (spec.kind === 'field_harvester') {
      roles.push('heavy', 'rifleman', 'recon', 'grenadier')
      if (spec.guardCount >= 5) roles.push('medic')
    } else {
      roles.push('rifleman', 'rifleman', 'grenadier', 'heavy')
      if (spec.guardCount >= 5) roles.push('medic')
    }
    const y = sampleTerrainHeight(spec.x, spec.z)
    const sq: VirtualSquad = {
      id,
      team: 'enemy',
      kind: 'poi',
      poiId: spec.id,
      pos: new V(spec.x, y, spec.z),
      yaw: spec.yaw,
      route: [new V(spec.x, y, spec.z)],
      routeIdx: 0,
      speed: 0,
      members: roles,
      hydrated: false,
      skirmishWithId: null,
      skirmishTimer: 0,
      waitTimer: 0,
    }
    this.squads.push(sq)
    this.squadMap.set(id, sq)
    return sq
  }

  private seedInitialPatrols() {
    // 1 friendly Aegis vanguard fireteam staged just behind the Home FOB forward barricades facing the South Highway Blockade
    this.spawnPatrolBetween('fob_home', 'dustgate', 'friendly', 0.095)
    // 4 Syndicate patrols walking connected hostile highways
    this.spawnPatrolBetween('dustgate', 'saltwind', 'enemy', 0.5)
    this.spawnPatrolBetween('dustgate', 'valkyrie', 'enemy', 0.55)
    this.spawnPatrolBetween('ironworks', 'sunbreak', 'enemy', 0.45)
    this.spawnPatrolBetween('redstone', 'blackridge', 'enemy', 0.5)
  }

  /**
   * Synchronously hydrate virtual squads already inside HYDRATE_DIST on Frame 0 (avoids 0.45s pop-in at spawn).
   * Marks enemy squads already facing a nearby friendly vanguard (<= 56m) as `combatHot` for balanced immediate firefights.
   */
  collectImmediateHydrations(
    focusPos: Vec,
    maxEnemyBots = 48,
    maxFriendlyBots = 28,
  ): { squad: VirtualSquad; combatHot: boolean }[] {
    const out: { squad: VirtualSquad; combatHot: boolean }[] = []
    let projEnemy = 0
    let projFriendly = 0
    const sorted = [...this.squads].sort(
      (a, b) =>
        Math.hypot(a.pos.x - focusPos.x, a.pos.z - focusPos.z) -
        Math.hypot(b.pos.x - focusPos.x, b.pos.z - focusPos.z),
    )
    for (let i = 0; i < sorted.length; i++) {
      const sq = sorted[i]
      if (sq.hydrated || sq.members.length === 0) continue
      const d = Math.hypot(sq.pos.x - focusPos.x, sq.pos.z - focusPos.z)
      if (d > HYDRATE_DIST) break
      if (sq.team === 'enemy') {
        if (projEnemy + sq.members.length > maxEnemyBots) continue
        projEnemy += sq.members.length
      } else {
        if (projFriendly + sq.members.length > maxFriendlyBots) continue
        projFriendly += sq.members.length
      }
      sq.hydrated = true
      const combatHot =
        sq.team === 'enemy' &&
        this.squads.some(
          (other) =>
            other.team === 'friendly' &&
            other.members.length > 0 &&
            Math.hypot(other.pos.x - sq.pos.x, other.pos.z - sq.pos.z) <= 56,
        )
      out.push({ squad: sq, combatHot })
    }
    return out
  }

  spawnPatrolBetween(
    fromBaseId: string,
    toBaseId: string,
    team: 'enemy' | 'friendly',
    startFrac = 0.15,
    customRoles?: SoldierRole[],
  ): VirtualSquad | null {
    const a = OPEN_WORLD_BASE_MAP.get(fromBaseId)
    const b = OPEN_WORLD_BASE_MAP.get(toBaseId)
    if (!a || !b) return null
    const id = `pat_${team[0]}_${this.nextSquadSeq++}`
    const sx = a.x + (b.x - a.x) * startFrac
    const sz = a.z + (b.z - a.z) * startFrac
    const sy = sampleTerrainHeight(sx, sz)
    const pool = team === 'friendly' ? FRIENDLY_PATROL_ROLES : ENEMY_PATROL_ROLES
    const roles = customRoles
      ? [...customRoles]
      : [...pool[this.nextSquadSeq % pool.length]]
    const route = [
      new V(a.x, a.padY, a.z),
      new V((a.x + b.x) * 0.5, sampleTerrainHeight((a.x + b.x) * 0.5, (a.z + b.z) * 0.5), (a.z + b.z) * 0.5),
      new V(b.x, b.padY, b.z),
    ]
    const sq: VirtualSquad = {
      id,
      team,
      kind: 'patrol',
      homeBaseId: fromBaseId,
      targetBaseId: toBaseId,
      pos: new V(sx, sy, sz),
      yaw: Math.atan2(b.x - a.x, b.z - a.z),
      route,
      routeIdx: startFrac > 0.5 ? 2 : 1,
      speed: team === 'friendly' ? 4.4 : 4.1,
      members: roles,
      hydrated: false,
      skirmishWithId: null,
      skirmishTimer: 0,
      waitTimer: 0,
    }
    this.squads.push(sq)
    this.squadMap.set(id, sq)
    return sq
  }

  getSquad(id: string): VirtualSquad | undefined {
    return this.squadMap.get(id)
  }

  getPoiState(id: string): MinorPoiRuntimeState | undefined {
    return this.poiMap.get(id)
  }

  getLandmarkState(id: string): CorridorLandmarkRuntimeState | undefined {
    return this.landmarkMap.get(id)
  }

  /** Record temporary base starvation (e.g. from intercepting a Syndicate supply convoy heading to `baseId`). */
  markBaseStarved(baseId: string, durationSec = 120) {
    const prev = this.starvedBases.get(baseId) ?? 0
    this.starvedBases.set(baseId, Math.max(prev, durationSec))
  }

  getBaseStarvedRemaining(baseId: string): number {
    return this.starvedBases.get(baseId) ?? 0
  }

  /** Station a 2-man friendly Aegis Checkpoint Garrison at a cleared roadblock or watchtower! */
  spawnCheckpointGarrison(spec: MinorPoiBlueprint, pendingPodDeploy = false): VirtualSquad {
    const id = `garr_${spec.id}_${this.nextSquadSeq++}`
    const y = sampleTerrainHeight(spec.x, spec.z)
    const sq: VirtualSquad = {
      id,
      team: 'friendly',
      kind: 'garrison',
      poiId: spec.id,
      pos: new V(spec.x, y, spec.z),
      yaw: spec.yaw,
      route: [new V(spec.x, y, spec.z)],
      routeIdx: 0,
      speed: 0,
      members: ['rifleman', spec.kind === 'watchtower' ? 'marksman' : 'heavy'],
      hydrated: false,
      deploying: false,
      pendingPodDeploy,
      skirmishWithId: null,
      skirmishTimer: 0,
      waitTimer: 0,
    }
    this.squads.push(sq)
    this.squadMap.set(id, sq)
    return sq
  }

  /** Sync live hydrated bot positions & surviving roles back into their VirtualSquad record. */
  syncHydratedSquad(
    squadId: string,
    avgPos: Vec,
    survivingRoles: readonly SoldierRole[],
  ): {
    clearedPoi?: MinorPoiRuntimeState
    clearedLandmark?: CorridorLandmarkRuntimeState
    spawnedGarrison?: VirtualSquad
  } {
    const sq = this.squadMap.get(squadId)
    if (!sq) return {}
    // Copy roles rather than aliasing caller scratch array!
    sq.members.length = survivingRoles.length
    for (let i = 0; i < survivingRoles.length; i++) sq.members[i] = survivingRoles[i]
    if (survivingRoles.length > 0) {
      sq.pos.copy(avgPos)
      return {}
    }
    // Squad wiped out!
    sq.hydrated = false
    let clearedPoi: MinorPoiRuntimeState | undefined
    let clearedLandmark: CorridorLandmarkRuntimeState | undefined
    let spawnedGarrison: VirtualSquad | undefined
    if (sq.kind === 'poi' && sq.poiId) {
      const poi = this.poiMap.get(sq.poiId)
      if (poi && poi.squadId === squadId && !poi.cleared) {
        poi.cleared = true
        poi.respawnTimer = POI_RESPAWN_SEC
        if (poi.spec.kind === 'roadblock' || poi.spec.kind === 'watchtower') {
          poi.owner = 'friendly'
          spawnedGarrison = this.spawnCheckpointGarrison(poi.spec, true)
        }
        clearedPoi = poi
      } else {
        const lm = this.landmarkMap.get(sq.poiId)
        if (lm && lm.squadId === squadId && !lm.cleared) {
          lm.cleared = true
          clearedLandmark = lm
        }
      }
    }
    this.removeSquad(squadId)
    return { clearedPoi, clearedLandmark, spawnedGarrison }
  }

  /** Called when a squad dehydrates cleanly past `> 265m` — keeps surviving members & exact position! */
  markDehydrated(squadId: string, avgPos?: Vec, survivingRoles?: readonly SoldierRole[]) {
    const sq = this.squadMap.get(squadId)
    if (!sq) return
    sq.hydrated = false
    if (avgPos) sq.pos.copy(avgPos)
    if (survivingRoles) {
      sq.members.length = survivingRoles.length
      for (let i = 0; i < survivingRoles.length; i++) sq.members[i] = survivingRoles[i]
    }
    // Drop any stale frontline skirmish link BEFORE the wipeout check so re-dehydrated squads
    // never apply cross-map remote attrition through a dangling opponent pointer!
    this.clearSkirmish(sq)
    if (sq.members.length === 0) {
      this.removeSquad(squadId)
    }
  }

  /** Reciprocally clear a squad's frontline skirmish link on BOTH sides (never leave dangling pointers!). */
  private clearSkirmish(sq: VirtualSquad) {
    const oppId = sq.skirmishWithId
    sq.skirmishWithId = null
    sq.skirmishTimer = 0
    if (oppId) {
      const opp = this.squadMap.get(oppId)
      if (opp && opp.skirmishWithId === sq.id) {
        opp.skirmishWithId = null
        opp.skirmishTimer = 0
      }
    }
  }

  private removeSquad(id: string) {
    const sq = this.squadMap.get(id)
    if (!sq) return
    this.clearSkirmish(sq)
    this.squadMap.delete(id)
    const idx = this.squads.indexOf(sq)
    if (idx >= 0) this.squads.splice(idx, 1)
  }

  /** Spawn a virtualized autonomous Aegis Assault Task Force marching from `fromBaseId` toward `targetBaseId`. */
  spawnAegisAssaultSquad(
    fromBaseId: string,
    targetBaseId: string,
    roles: readonly SoldierRole[],
    startFrac = 0.14,
  ): VirtualSquad | null {
    const a = OPEN_WORLD_BASE_MAP.get(fromBaseId)
    const b = OPEN_WORLD_BASE_MAP.get(targetBaseId)
    if (!a || !b) return null
    const id = `aegis_assault_${this.nextSquadSeq++}`
    const sx = a.x + (b.x - a.x) * startFrac
    const sz = a.z + (b.z - a.z) * startFrac
    const sy = sampleTerrainHeight(sx, sz)
    const mx = (a.x + b.x) * 0.5
    const mz = (a.z + b.z) * 0.5
    const sq: VirtualSquad = {
      id,
      team: 'friendly',
      kind: 'assault',
      homeBaseId: fromBaseId,
      targetBaseId,
      pos: new V(sx, sy, sz),
      yaw: Math.atan2(b.x - a.x, b.z - a.z),
      route: [
        new V(a.x, a.padY, a.z),
        new V(mx, sampleTerrainHeight(mx, mz), mz),
        new V(b.x, b.padY, b.z),
      ],
      routeIdx: startFrac > 0.5 ? 2 : 1,
      speed: 5.4,
      members: [...roles],
      hydrated: false,
      skirmishWithId: null,
      skirmishTimer: 0,
      waitTimer: 0,
    }
    this.squads.push(sq)
    this.squadMap.set(id, sq)
    return sq
  }

  /** Direct Aegis HQ's Autonomous Commander to prioritize a specific hostile base (or clear manual override). */
  setManualFrontTarget(baseId: string | null) {
    this.aegisManualTargetBaseId = baseId
  }

  /** Grant temporary Wideband Recon (e.g. from destroying a Syndicate Forward Sensor Post). */
  grantTempRecon(durationSec = 90) {
    this.tempReconTimer = Math.max(this.tempReconTimer, durationSec)
  }

  hasWidebandRecon(territory: TerritoryController): boolean {
    return this.tempReconTimer > 0 || this.getPerks(territory).reconGrid
  }

  /** Resolve Aegis HQ's current frontline offensive pair `(fromBaseId -> targetBaseId)`. */
  resolveAegisFront(territory: TerritoryController): { fromBaseId: string; targetBaseId: string } | null {
    const friendlyIds: string[] = ['fob_home']
    for (const b of territory.bases) {
      if (b.status === 'captured' || b.status === 'contested') friendlyIds.push(b.spec.id)
    }
    const isAttackable = (id: string) => {
      const tb = territory.getBase(id)
      return !!tb && (tb.status === 'hostile' || tb.status === 'capturing')
    }
    const nearestFriendlyTo = (targetId: string): string => {
      const tBp = OPEN_WORLD_BASE_MAP.get(targetId)
      if (!tBp) return 'fob_home'
      let bestId = 'fob_home'
      let bestD = Infinity
      for (const fid of friendlyIds) {
        const fBp = OPEN_WORLD_BASE_MAP.get(fid)
        if (!fBp) continue
        const d = Math.hypot(tBp.x - fBp.x, tBp.z - fBp.z)
        if (d < bestD) {
          bestD = d
          bestId = fid
        }
      }
      return bestId
    }

    // Honor player's explicit map assault selection while that base remains hostile/capturing!
    if (this.aegisManualTargetBaseId) {
      if (isAttackable(this.aegisManualTargetBaseId)) {
        const fromBaseId = nearestFriendlyTo(this.aegisManualTargetBaseId)
        this.aegisFrontFromBaseId = fromBaseId
        this.aegisFrontTargetBaseId = this.aegisManualTargetBaseId
        return { fromBaseId, targetBaseId: this.aegisManualTargetBaseId }
      }
      this.aegisManualTargetBaseId = null
    }

    // Pick best frontline hostile base adjacent to any friendly territory (prefer lower tier, capturing, or starved)
    let bestPair: { fromBaseId: string; targetBaseId: string; score: number } | null = null
    for (const fid of friendlyIds) {
      const fBp = OPEN_WORLD_BASE_MAP.get(fid)
      if (!fBp) continue
      for (const nid of fBp.neighbors) {
        if (!isAttackable(nid)) continue
        const nBp = OPEN_WORLD_BASE_MAP.get(nid)
        const tb = territory.getBase(nid)
        if (!nBp || !tb) continue
        const dist = Math.hypot(nBp.x - fBp.x, nBp.z - fBp.z)
        const capBonus = tb.status === 'capturing' ? -240 : 0
        const starveBonus = this.getBaseStarvedRemaining(nid) > 0 ? -90 : 0
        const score = nBp.tier * 130 + dist * 0.35 + capBonus + starveBonus
        if (!bestPair || score < bestPair.score) {
          bestPair = { fromBaseId: fid, targetBaseId: nid, score }
        }
      }
    }
    if (bestPair) {
      this.aegisFrontFromBaseId = bestPair.fromBaseId
      this.aegisFrontTargetBaseId = bestPair.targetBaseId
      return { fromBaseId: bestPair.fromBaseId, targetBaseId: bestPair.targetBaseId }
    }

    // Fallback if all adjacent neighbors were cratered: pick closest remaining hostile base
    let fbPair: { fromBaseId: string; targetBaseId: string; dist: number } | null = null
    for (const b of territory.bases) {
      if (!isAttackable(b.spec.id)) continue
      const fid = nearestFriendlyTo(b.spec.id)
      const fBp = OPEN_WORLD_BASE_MAP.get(fid)
      const nBp = OPEN_WORLD_BASE_MAP.get(b.spec.id)
      if (!fBp || !nBp) continue
      const dist = Math.hypot(nBp.x - fBp.x, nBp.z - fBp.z) + nBp.tier * 90
      if (!fbPair || dist < fbPair.dist) {
        fbPair = { fromBaseId: fid, targetBaseId: b.spec.id, dist }
      }
    }
    if (fbPair) {
      this.aegisFrontFromBaseId = fbPair.fromBaseId
      this.aegisFrontTargetBaseId = fbPair.targetBaseId
      return { fromBaseId: fbPair.fromBaseId, targetBaseId: fbPair.targetBaseId }
    }
    this.aegisFrontFromBaseId = null
    this.aegisFrontTargetBaseId = null
    return null
  }

  /** Record destruction of a Field Bore-Harvester or Forward Sensor Post core! */
  markPoiTargetDestroyed(poiId: string): { ok: boolean; supplies: number; grantRecon: boolean; label: string } {
    const poi = this.poiMap.get(poiId)
    if (!poi || poi.targetDestroyed) {
      return { ok: false, supplies: 0, grantRecon: false, label: '' }
    }
    poi.targetDestroyed = true
    poi.cleared = true
    poi.respawnTimer = POI_RESPAWN_SEC
    const grantRecon = poi.spec.kind === 'sensor_post'
    if (grantRecon) this.grantTempRecon(90)
    return {
      ok: true,
      supplies: poi.spec.supplyReward,
      grantRecon,
      label: poi.spec.label,
    }
  }

  /** Evaluate all 8 Sector 06 unique live territory perks (dual-cached for default vs live harvester rate). */
  getPerks(territory: TerritoryController, harvesterOmPerMin?: number): OpenWorldPerks {
    let bits = 0
    const bases = territory.bases
    for (let i = 0; i < bases.length; i++) {
      const b = bases[i]
      if (b.status !== 'captured' && b.status !== 'contested') continue
      const bit = BASE_PERK_BIT.get(b.spec.id)
      if (bit) bits |= bit
    }
    const capturedCount = territory.capturedCount
    const logisticsSupply = (bits & (1 << 0)) !== 0
    const livePassive =
      (logisticsSupply ? 12 : 0) +
      (harvesterOmPerMin !== undefined ? harvesterOmPerMin : capturedCount * 4)
    if (harvesterOmPerMin === undefined) {
      if (
        this.cachedDefaultPerks &&
        bits === this.cachedDefaultPerkBits &&
        capturedCount === this.cachedDefaultCapturedCount
      ) {
        return this.cachedDefaultPerks
      }
    } else if (
      this.cachedLivePerks &&
      bits === this.cachedLivePerkBits &&
      livePassive === this.cachedLivePassive
    ) {
      return this.cachedLivePerks
    }
    const reconGrid = (bits & (1 << 1)) !== 0
    const airEw = (bits & (1 << 2)) !== 0
    const naniteFoundry = (bits & (1 << 3)) !== 0
    const armyLogistics = (bits & (1 << 4)) !== 0
    const orbitalOverdrive = (bits & (1 << 5)) !== 0
    const defenseNetwork = (bits & (1 << 6)) !== 0
    const frontierSupremacy = (bits & (1 << 7)) !== 0
    const passiveSupplyPerMin = livePassive

    const perks: OpenWorldPerks = {
      logisticsSupply,
      reconGrid,
      airEw,
      naniteFoundry,
      armyLogistics,
      orbitalOverdrive,
      defenseNetwork,
      eliteGarrisons: defenseNetwork,
      frontierSupremacy,
      airstrikeCooldownSec: airEw ? 5.0 : 10.5,
      qrfCooldownMult: airEw ? 1.35 : 1.0,
      friendlyCapBonus: armyLogistics ? 12 : 0,
      heavyDropSquad: armyLogistics,
      passiveSupplyPerMin,
      thrusterRechargeMult: orbitalOverdrive ? 1.35 : 1.0,
      raidCooldownMult: frontierSupremacy ? 3.2 : 1.0,
    }
    if (harvesterOmPerMin === undefined) {
      this.cachedDefaultPerkBits = bits
      this.cachedDefaultCapturedCount = capturedCount
      this.cachedDefaultPerks = perks
    } else {
      this.cachedLivePerkBits = bits
      this.cachedLivePassive = livePassive
      this.cachedLivePerks = perks
    }
    return perks
  }

  /** Voronoi nearest-base ownership check: determines if `(x, z)` lies inside Friendly Aegis Territory! */
  isPointInFriendlyTerritory(x: number, z: number, territory: TerritoryController): boolean {
    let bestBp: OpenWorldBaseBlueprint = OPEN_WORLD_BASE_BLUEPRINTS[0]
    let bestDistSq = Infinity
    for (let i = 0; i < OPEN_WORLD_BASE_BLUEPRINTS.length; i++) {
      const bp = OPEN_WORLD_BASE_BLUEPRINTS[i]
      const dx = x - bp.x
      const dz = z - bp.z
      const dSq = dx * dx + dz * dz
      if (dSq < bestDistSq) {
        bestDistSq = dSq
        bestBp = bp
      }
    }
    if (bestBp.tier === 0) return true
    const tb = territory.getBase(bestBp.id)
    return !!tb && (tb.status === 'captured' || tb.status === 'contested')
  }

  /** Collect pulsing frontline clash coordinates for the [Tab] Strategic World Map. */
  getActiveSkirmishes(): readonly FrontlineSkirmishMarker[] {
    const out = this._skirmishesOut
    out.length = 0
    for (let i = 0; i < this.squads.length; i++) {
      const sq = this.squads[i]
      const oppId = sq.skirmishWithId
      // Hydrated squads fight as real 3D bots — never emit ghost clash markers for them!
      if (sq.hydrated || !oppId || sq.id > oppId) continue
      const opp = this.squadMap.get(oppId)
      if (!opp || opp.hydrated || opp.skirmishWithId !== sq.id) continue
      out.push({
        x: (sq.pos.x + opp.pos.x) * 0.5,
        z: (sq.pos.z + opp.pos.z) * 0.5,
        intensity: Math.min(1, (sq.members.length + opp.members.length) / 6),
      })
    }
    return out
  }

  /** Fast check if the next `update(worldDt, ...)` call will execute the 2 Hz simulation step. */
  willRunSimStep(worldDt: number): boolean {
    return worldDt > 0 && this.simAccum + worldDt >= 0.45
  }

  /** Main A-Life Director update (runs lightweight 2 Hz offscreen world simulation + hydration dispatch). */
  update(
    worldDt: number,
    playerPos: Vec,
    hostileEnabled: boolean,
    territory: TerritoryController,
    opts: OpenWorldSandboxOptions,
    activeEnemyBots: number,
    activeFriendlyBots: number,
    maxEnemyBots: number,
    maxFriendlyBots: number,
    hasActiveRepairAt: (baseId: string) => boolean,
    harvesterOmPerMin?: number,
    getOffscreenBaseDefenderCount?: (baseId: string) => number,
  ): DirectorTickOutput {
    const out = this._tickOut
    out.hydrateSquads.length = 0
    out.podDeploySquads.length = 0
    out.dehydrateSquadIds.length = 0
    out.passiveSuppliesAdded = 0
    out.syndicateRebuildBaseId = null
    out.syndicateRaidBaseId = null
    out.aegisLaunchAssault = null
    out.aegisAutoCaptureBaseId = null
    out.aegisSiegeWearBase = null
    out.spawnConvoyRoute = null
    out.spawnCrucibleDrop = false
    out.spawnDistressFlare = false
    out.spawnApexHunters = false
    out.banners.length = 0
    if (worldDt <= 0) return out

    if (this.tempReconTimer > 0) {
      this.tempReconTimer = Math.max(0, this.tempReconTimer - worldDt)
    }

    // Tick down base starvation timers
    if (this.starvedBases.size > 0) {
      for (const [bid, rem] of this.starvedBases) {
        const next = rem - worldDt
        if (next <= 0) this.starvedBases.delete(bid)
        else this.starvedBases.set(bid, next)
      }
    }

    const perks = this.getPerks(territory, harvesterOmPerMin)

    // 1. Passive Omnimatter trickle from intact friendly Base Harvesters & Dustgate Logistics perk
    if (perks.passiveSupplyPerMin > 0) {
      this.supplyAccum += (perks.passiveSupplyPerMin / 60) * worldDt
      if (this.supplyAccum >= 5) {
        const whole = Math.floor(this.supplyAccum)
        this.supplyAccum -= whole
        out.passiveSuppliesAdded = whole
      }
    }

    // 2. Tick A-Life virtualized patrols, skirmishes & POI respawns at ~2 Hz (0.5s step)
    this.simAccum += worldDt
    const stepDt = this.simAccum
    if (stepDt < 0.45) return out
    this.simAccum = 0

    const caps = PATROL_CAPS[opts.patrolDensity]
    const aggMult = AGGRESSION_MULT[opts.syndicateAggression]
    const eventRate = CORRIDOR_EVENT_RATE[opts.corridorEvents ?? 'standard']

    // 2a. Move non-hydrated patrols & autonomous Aegis assault task forces along connected base corridors
    for (let i = this.squads.length - 1; i >= 0; i--) {
      const sq = this.squads[i]
      if (sq.members.length === 0 && sq.kind !== 'poi') {
        this.removeSquad(sq.id)
        continue
      }
      // Hydrated squads fight as real 3D bots — drop any stale virtual skirmish link (reciprocally!)
      // so distant virtual patrols never ghost-marker or remote-attrit against live combat.
      if (sq.hydrated) {
        if (sq.skirmishWithId) this.clearSkirmish(sq)
        continue
      }
      if (sq.kind !== 'patrol' && sq.kind !== 'assault') continue

      // Handle offscreen Frontline Skirmish attrition
      if (sq.skirmishWithId) {
        const opp = this.squadMap.get(sq.skirmishWithId)
        if (!opp || opp.members.length === 0 || opp.hydrated || opp.skirmishWithId !== sq.id) {
          this.clearSkirmish(sq)
        } else {
          sq.skirmishTimer += stepDt
          if (sq.skirmishTimer >= SKIRMISH_ATTRITION_SEC) {
            sq.skirmishTimer = 0
            // Slight edge for Aegis assault task forces in open-road skirmishes
            const aegisEdge = sq.kind === 'assault' ? 0.62 : opp.kind === 'assault' ? 0.38 : 0.52
            if (Math.random() < aegisEdge) opp.members.pop()
            else sq.members.pop()
            if (opp.members.length === 0) {
              // Splicing a lower-indexed opponent shifts `sq` down — compensate so this
              // reverse loop never double-steps `sq` in a single tick!
              const oppIdx = this.squads.indexOf(opp)
              this.removeSquad(opp.id)
              if (oppIdx >= 0 && oppIdx < i) i--
              sq.skirmishWithId = null
            } else if (sq.members.length === 0) {
              this.removeSquad(sq.id)
              continue
            }
          }
          continue
        }
      }

      if (sq.waitTimer > 0) {
        sq.waitTimer = Math.max(0, sq.waitTimer - stepDt)
        continue
      }

      const wp = sq.route[sq.routeIdx]
      if (!wp) continue
      const dx = wp.x - sq.pos.x
      const dz = wp.z - sq.pos.z
      const d = Math.hypot(dx, dz)
      const move = sq.speed * stepDt
      if (d <= Math.max(4.5, move)) {
        sq.pos.x = wp.x
        sq.pos.z = wp.z
        sq.pos.y = sampleTerrainHeight(wp.x, wp.z)
        if (sq.routeIdx < sq.route.length - 1) {
          sq.routeIdx++
        } else if (sq.kind === 'assault') {
          // Autonomous Aegis Assault Task Force arrived at its target base offscreen -> balanced tug-of-war siege!
          const tid = sq.targetBaseId
          const tb = tid ? territory.getBase(tid) : undefined
          if (tb && (tb.status === 'hostile' || tb.status === 'capturing') && !tb.coreDestroyed) {
            const defCount = getOffscreenBaseDefenderCount
              ? getOffscreenBaseDefenderCount(tb.spec.id)
              : tb.spec.initialBots.length
            const power = sq.members.length + (perks.eliteGarrisons ? 1 : 0)
            // Weakened base (<= 3 defenders or wiped to 0 by siege) -> Aegis autonomously captures it!
            if (defCount <= Math.min(3, power - 1)) {
              if (!out.aegisAutoCaptureBaseId) {
                out.aegisAutoCaptureBaseId = tb.spec.id
              }
            } else {
              // Balanced tug-of-war clash: wears down the hostile garrison so next wave or player push cracks it!
              const casualties = Math.min(defCount - 1, Math.max(2, Math.round(power * 0.65)))
              if (!out.aegisSiegeWearBase) {
                out.aegisSiegeWearBase = { baseId: tb.spec.id, casualties }
              }
              out.banners.push(
                `AEGIS ASSAULT CLASH AT ${tb.spec.shortName}  /  GARRISON WEAKENED (${Math.max(1, defCount - casualties)} LEFT)`,
              )
            }
          }
          this.removeSquad(sq.id)
          continue
        } else {
          // Arrived at target base -> pick a new neighbor patrol destination!
          const curId = sq.targetBaseId ?? sq.homeBaseId
          const curBp = curId ? OPEN_WORLD_BASE_MAP.get(curId) : undefined
          if (curBp && curBp.neighbors.length > 0) {
            const nextId = curBp.neighbors[Math.floor(Math.random() * curBp.neighbors.length)]
            const nextBp = OPEN_WORLD_BASE_MAP.get(nextId)
            if (nextBp) {
              sq.homeBaseId = curId
              sq.targetBaseId = nextId
              const mx = (curBp.x + nextBp.x) * 0.5
              const mz = (curBp.z + nextBp.z) * 0.5
              sq.route = [
                new V(curBp.x, curBp.padY, curBp.z),
                new V(mx, sampleTerrainHeight(mx, mz), mz),
                new V(nextBp.x, nextBp.padY, nextBp.z),
              ]
              sq.routeIdx = 1
              sq.waitTimer = 3.0
            }
          }
        }
      } else {
        const inv = move / d
        sq.pos.x += dx * inv
        sq.pos.z += dz * inv
        sq.pos.y = sampleTerrainHeight(sq.pos.x, sq.pos.z)
        sq.yaw = Math.atan2(dx, dz)
      }
    }

    // 2b. Detect new offscreen Frontline Skirmishes between opposing roving patrols & assault squads
    if (hostileEnabled) {
      for (let i = 0; i < this.squads.length; i++) {
        const a = this.squads[i]
        if (a.hydrated || (a.kind !== 'patrol' && a.kind !== 'assault') || a.skirmishWithId || a.members.length === 0) continue
        for (let j = i + 1; j < this.squads.length; j++) {
          const b = this.squads[j]
          if (b.hydrated || (b.kind !== 'patrol' && b.kind !== 'assault') || b.team === a.team || b.skirmishWithId || b.members.length === 0) {
            continue
          }
          if (Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) <= SKIRMISH_ENGAGE_DIST) {
            a.skirmishWithId = b.id
            b.skirmishWithId = a.id
            a.skirmishTimer = 0
            b.skirmishTimer = 0
            break
          }
        }
      }
    }

    // 2b-ii. Autonomous Aegis Commander: maintain live frontline target & schedule offensive waves!
    const front = this.resolveAegisFront(territory)
    if (hostileEnabled && front) {
      const activeAssaults = this.squads.filter((s) => s.kind === 'assault' && s.members.length > 0).length
      const maxAssaults = perks.eliteGarrisons ? 3 : 2
      if (activeAssaults < maxAssaults) {
        const tempoMult = perks.eliteGarrisons ? 1.32 : 1.0
        this.aegisAssaultTimer -= stepDt * tempoMult
        if (this.aegisAssaultTimer <= 0) {
          this.aegisAssaultTimer = Math.max(28.0, 44.0 - territory.capturedCount * 1.8)
          const roles: SoldierRole[] =
            perks.eliteGarrisons || perks.heavyDropSquad
              ? ['heavy', 'heavy', 'marksman', 'grenadier', 'medic']
              : ['heavy', 'rifleman', 'grenadier', 'medic']
          out.aegisLaunchAssault = {
            fromBaseId: front.fromBaseId,
            targetBaseId: front.targetBaseId,
            roles,
          }
        }
      }
    }

    // 2c. Spawn fresh patrols from active friendly & hostile bases up to patrolDensity caps
    //     Strictly require spawn coordinates > HYDRATE_DIST + 12m from player so fresh patrols
    //     NEVER pop into thin air in front of the player (especially leaving Home FOB at start)!
    if (opts.patrolDensity !== 'off') {
      this.patrolSpawnTimer -= stepDt
      if (this.patrolSpawnTimer <= 0) {
        this.patrolSpawnTimer = 14.0
        const minSpawnDistSq = (HYDRATE_DIST + 12) * (HYDRATE_DIST + 12)
        const collectOffscreenRoutes = (baseIds: readonly string[], startFrac: number) => {
          const routes: { fromId: string; toId: string }[] = []
          for (let i = 0; i < baseIds.length; i++) {
            const a = OPEN_WORLD_BASE_MAP.get(baseIds[i])
            if (!a) continue
            for (let j = 0; j < a.neighbors.length; j++) {
              const b = OPEN_WORLD_BASE_MAP.get(a.neighbors[j])
              if (!b) continue
              const sx = a.x + (b.x - a.x) * startFrac
              const sz = a.z + (b.z - a.z) * startFrac
              const dx = sx - playerPos.x
              const dz = sz - playerPos.z
              if (dx * dx + dz * dz > minSpawnDistSq) {
                routes.push({ fromId: a.id, toId: b.id })
              }
            }
          }
          return routes
        }

        let enemyPatrols = 0
        let friendlyPatrols = 0
        for (const sq of this.squads) {
          if (sq.kind !== 'patrol') continue
          if (sq.team === 'enemy') enemyPatrols++
          else friendlyPatrols++
        }
        if (enemyPatrols < caps.enemy) {
          const hostileIds = territory.bases.filter((b) => b.status === 'hostile').map((b) => b.spec.id)
          const routes = collectOffscreenRoutes(hostileIds, 0.14)
          if (routes.length > 0) {
            const pick = routes[Math.floor(Math.random() * routes.length)]
            this.spawnPatrolBetween(pick.fromId, pick.toId, 'enemy', 0.14)
          }
        }
        if (friendlyPatrols < caps.friendly) {
          const friendlyIds = ['fob_home', ...territory.bases.filter((b) => b.status === 'captured').map((b) => b.spec.id)]
          const routes = collectOffscreenRoutes(friendlyIds, 0.14)
          if (routes.length > 0) {
            const pick = routes[Math.floor(Math.random() * routes.length)]
            this.spawnPatrolBetween(pick.fromId, pick.toId, 'friendly', 0.14)
          }
        }
      }
    }

    // 2d. Minor POI slow refresh in distant hostile territory (keeps roaming interesting!)
    if (aggMult > 0) {
      for (const poi of this.pois) {
        if (!poi.cleared) continue
        if (Math.hypot(poi.spec.x - playerPos.x, poi.spec.z - playerPos.z) < 340) continue
        if (this.isPointInFriendlyTerritory(poi.spec.x, poi.spec.z, territory)) continue
        poi.respawnTimer -= stepDt * aggMult
        if (poi.respawnTimer <= 0) {
          const prevSq = this.squadMap.get(poi.squadId)
          if (prevSq?.hydrated) continue
          if (prevSq) this.removeSquad(poi.squadId)
          poi.cleared = false
          poi.targetDestroyed = false
          poi.owner = 'hostile'
          const sq = this.createPoiSquad(poi.spec)
          poi.squadId = sq.id
        }
      }
    }

    // 2g. Dynamic Corridor Events cadence (Syndicate Convoys, Crucible Drops, Distress Flares, Apex Hunters!)
    if (hostileEnabled && eventRate > 0 && territory.hostileCount > 0) {
      this.convoyTimer -= stepDt * eventRate
      if (this.convoyTimer <= 0) {
        this.convoyTimer = 78.0
        const hostileIds = new Set(territory.bases.filter((b) => b.status === 'hostile').map((b) => b.spec.id))
        const pairs: { fromBaseId: string; targetBaseId: string }[] = []
        for (const bp of OPEN_WORLD_BASE_BLUEPRINTS) {
          if (!hostileIds.has(bp.id)) continue
          for (const nid of bp.neighbors) {
            if (hostileIds.has(nid)) pairs.push({ fromBaseId: bp.id, targetBaseId: nid })
          }
        }
        if (pairs.length > 0) {
          out.spawnConvoyRoute = pairs[Math.floor(Math.random() * pairs.length)]
        }
      }

      this.crucibleTimer -= stepDt * eventRate
      if (this.crucibleTimer <= 0) {
        this.crucibleTimer = 145.0
        out.spawnCrucibleDrop = true
      }

      this.distressTimer -= stepDt * eventRate
      if (this.distressTimer <= 0) {
        this.distressTimer = 115.0
        out.spawnDistressFlare = true
      }

      if (aggMult >= 1.0 && territory.capturedCount >= 2) {
        this.hunterTimer -= stepDt * eventRate * aggMult
        if (this.hunterTimer <= 0) {
          this.hunterTimer = 185.0
          out.spawnApexHunters = true
        }
      }
    }

    // 2e. Syndicate Engineer Rebuild attempts on abandoned destroyed bases (living tug-of-war!)
    if (hostileEnabled && aggMult > 0 && territory.hostileCount > 0) {
      for (const b of territory.bases) {
        if (b.status !== 'destroyed' || hasActiveRepairAt(b.spec.id)) {
          this.destroyedTimers.delete(b.spec.id)
          continue
        }
        if (Math.hypot(b.spec.center.x - playerPos.x, b.spec.center.z - playerPos.z) < 230) continue
        const prev = this.destroyedTimers.get(b.spec.id) ?? 0
        const next = prev + stepDt * aggMult
        this.destroyedTimers.set(b.spec.id, next)
        if (next >= SYNDICATE_REBUILD_WAIT_SEC && !out.syndicateRebuildBaseId) {
          this.destroyedTimers.set(b.spec.id, 0)
          out.syndicateRebuildBaseId = b.spec.id
          out.banners.push(`SYNDICATE ENGINEERS REBUILDING ${b.spec.name}  /  INTERCEPT OR CLAIM IT!`)
        }
      }
    }

    // 2f. Dynamic Frontline Counter-Raid cadence scaled by Syndicate Aggression + Overlord Supremacy perk
    if (hostileEnabled && aggMult > 0 && territory.capturedCount > 0 && !territory.activeRaidBaseId) {
      const rate = aggMult / perks.raidCooldownMult
      this.raidDirectorTimer -= stepDt * rate
      if (this.raidDirectorTimer <= 0) {
        this.raidDirectorTimer = 64.0
        // Prefer frontline captured bases adjacent to a hostile base!
        const captured = territory.bases.filter((b) => b.status === 'captured')
        const frontline = captured.filter((b) => {
          const bp = OPEN_WORLD_BASE_MAP.get(b.spec.id)
          return !!bp?.neighbors.some((nid) => {
            const nb = territory.getBase(nid)
            return nb && (nb.status === 'hostile' || nb.status === 'capturing')
          })
        })
        const pool = frontline.length > 0 ? frontline : captured
        if (pool.length > 0 && territory.hostileCount > 0) {
          const chosen = pool[Math.floor(Math.random() * pool.length)]
          out.syndicateRaidBaseId = chosen.spec.id
        }
      }
    }

    // 3. Seamless Hydration / Dehydration Bubble around Player (priority sorted by distance!)
    let projEnemy = activeEnemyBots
    let projFriendly = activeFriendlyBots
    const sorted = [...this.squads].sort(
      (a, b) =>
        Math.hypot(a.pos.x - playerPos.x, a.pos.z - playerPos.z) -
        Math.hypot(b.pos.x - playerPos.x, b.pos.z - playerPos.z),
    )

    for (const sq of sorted) {
      if (sq.deploying) continue
      const d = Math.hypot(sq.pos.x - playerPos.x, sq.pos.z - playerPos.z)
      if (!sq.hydrated && sq.members.length > 0 && d <= HYDRATE_DIST) {
        if (sq.pendingPodDeploy && sq.team === 'friendly') {
          if (projFriendly + sq.members.length <= maxFriendlyBots) {
            projFriendly += sq.members.length
            out.podDeploySquads.push(sq)
          }
        } else if (sq.team === 'enemy' && projEnemy + sq.members.length <= maxEnemyBots) {
          sq.hydrated = true
          projEnemy += sq.members.length
          out.hydrateSquads.push(sq)
        } else if (sq.team === 'friendly' && projFriendly + sq.members.length <= maxFriendlyBots) {
          sq.hydrated = true
          projFriendly += sq.members.length
          out.hydrateSquads.push(sq)
        }
      } else if (!sq.hydrated && sq.pendingPodDeploy && d > HYDRATE_DIST) {
        // Player left the cleared checkpoint before pods dropped — clear pod flag so it hydrates cleanly at horizon on return
        sq.pendingPodDeploy = false
      } else if (sq.hydrated && d > DEHYDRATE_DIST) {
        out.dehydrateSquadIds.push(sq.id)
      }
    }

    return out
  }

  exportPoiStates(): SavedMinorPoiState[] {
    return this.pois.map((p) => ({
      id: p.spec.id,
      cleared: p.cleared,
      targetDestroyed: p.targetDestroyed,
      respawnTimer: Math.round(p.respawnTimer),
      owner: p.owner,
    }))
  }

  exportLandmarkStates(): SavedLandmarkState[] {
    return this.landmarks.map((l) => ({
      id: l.spec.id,
      cleared: l.cleared,
      relayDestroyed: l.relayDestroyed,
    }))
  }

  exportPatrols(): SavedVirtualPatrol[] {
    return this.squads
      .filter((s) => (s.kind === 'patrol' || s.kind === 'assault') && s.members.length > 0)
      .map((s) => ({
        id: s.id,
        team: s.team,
        homeBaseId: s.homeBaseId,
        targetBaseId: s.targetBaseId,
        x: Math.round(s.pos.x * 10) / 10,
        z: Math.round(s.pos.z * 10) / 10,
        members: [...s.members],
      }))
  }

  importState(
    pois: readonly SavedMinorPoiState[],
    patrols: readonly SavedVirtualPatrol[],
    landmarks?: readonly SavedLandmarkState[],
  ) {
    for (const saved of pois) {
      const p = this.poiMap.get(saved.id)
      if (!p) continue
      p.cleared = !!saved.cleared
      p.targetDestroyed = !!saved.targetDestroyed
      p.respawnTimer = saved.respawnTimer || 0
      p.owner = saved.owner === 'friendly' ? 'friendly' : 'hostile'
      if (p.cleared) {
        const sq = this.squadMap.get(p.squadId)
        if (sq) {
          sq.members = []
          sq.hydrated = false
        }
      }
    }
    if (landmarks) {
      for (const saved of landmarks) {
        const lm = this.landmarkMap.get(saved.id)
        if (!lm) continue
        lm.cleared = !!saved.cleared
        lm.relayDestroyed = !!saved.relayDestroyed
        if (lm.cleared) {
          const sq = this.squadMap.get(lm.squadId)
          if (sq) {
            sq.members = []
            sq.hydrated = false
          }
        }
      }
    }
    // Replace existing non-POI patrols with saved patrols
    for (let i = this.squads.length - 1; i >= 0; i--) {
      if (this.squads[i].kind === 'patrol' || this.squads[i].kind === 'assault') this.removeSquad(this.squads[i].id)
    }
    for (const sp of patrols) {
      if (!sp.homeBaseId || !sp.targetBaseId || !sp.members?.length) continue
      const sq = this.spawnPatrolBetween(sp.homeBaseId, sp.targetBaseId, sp.team, 0.5, sp.members)
      if (sq) {
        sq.pos.set(sp.x, sampleTerrainHeight(sp.x, sp.z), sp.z)
      }
    }
  }

  getStats() {
    let virtualSquads = 0
    let hydratedSquads = 0
    let patrols = 0
    let poisCleared = 0
    for (const s of this.squads) {
      if (s.members.length === 0) continue
      if (s.hydrated) hydratedSquads++
      else virtualSquads++
      if (s.kind === 'patrol') patrols++
    }
    for (const p of this.pois) if (p.cleared) poisCleared++
    return {
      virtualSquads,
      hydratedSquads,
      patrols,
      poisCleared,
      poisTotal: this.pois.length,
      skirmishes: this.getActiveSkirmishes().length,
    }
  }
}
