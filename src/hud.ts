import { V, type Vec } from './art'
import { archetypeOrder, archetypes, type ArchetypeId } from './archetypes'
import {
  firearmForKit,
  firearmModeCount,
  firearmModeLabels,
  saberMeta,
  WEAPON_GROUPS,
  weaponById,
  weaponForKit,
} from './weapons'
import {
  CORPSE_DURATION_STEPS,
  corpseDurationStepIndex,
  defaults,
  formatCorpseDuration,
  formatRespawnTime,
  RESPAWN_TIME_STEPS,
  respawnTimeStepIndex,
  type CrouchMode,
  type EnemyReinforcementMode,
  type ObjectiveHudMode,
  type ResolvedObjectiveHudState,
  type Sandbox,
  type SandboxSettings,
  type UnitMarkerMode,
  type VitalOverlayMode,
} from './sandbox'
import type { HitZone } from './anatomy'
import { AI_PROFILES, THREAT_ORDER, THREAT_PROFILES, type AILevel, type ThreatTier } from './ai'
import { currentEyeDrop } from './locomotion'
import type { FriendlyResilience, SquadPreset } from './soldier'
import { getSectorMeta, isMissionSector, SECTOR_CATALOG, type SectorId } from './sector'
import {
  clampTacticalMapView,
  hitTestTacticalMap,
  mapClientToWorld,
  mapDragDeltaToWorld,
  renderTacticalMap,
  type TacticalMapView,
} from './tacticalMap'
import { OPEN_WORLD_BASE_MAP } from './world/terrainField'
import {
  hasOpenWorldSave,
  type OpenWorldAggression,
  type OpenWorldCorridorEvents,
  type OpenWorldPatrolDensity,
  type OpenWorldRedeployStyle,
} from './world/worldSave'
import { AIRSTRIKE_COOLDOWN_SEC } from './airstrike'
import { FRIENDLY_MISSION_COOLDOWN_SEC, FRIENDLY_SANDBOX_DEBOUNCE_SEC } from './reinforcements'
import {
  formatGrenadeCount,
  grenadeSpec,
  isDroneGrenade,
  isHeGrenade,
  type GrenadeKind,
  type GrenadeSupplyMode,
  type NovaDeliveryMode,
  type ResolvedNovaDelivery,
} from './grenades'
import {
  BUILTIN_PRESETS,
  deleteCustomProfile,
  diffSettingsFromDefaults,
  loadCustomProfiles,
  parseTuningJson,
  saveCustomProfile,
  serializeSettingsJson,
} from './presets'

export type CommandTab =
  | 'overview'
  | 'sectors'
  | 'operator'
  | 'arsenal'
  | 'ai'
  | 'world'
  | 'presets'
  | 'settings'
  | 'controls'

type QuickDrawerTab = 'playstyle' | 'move' | 'combat' | 'ai' | 'world'

export function el<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T
}
function text(id: string, value: string | number) {
  const node = el(id)
  const str = String(value)
  if (node.textContent !== str) node.textContent = str
}
const clampScale = (ratio: number) => {
  const v = Number.isFinite(ratio) ? Math.max(0, Math.min(1, ratio)) : 0
  return v <= 0.0005 ? 'scaleX(0)' : v >= 0.9995 ? 'scaleX(1)' : `scaleX(${v.toFixed(3)})`
}

type NumericSettingKey = {
  [K in keyof SandboxSettings]: SandboxSettings[K] extends number ? K : never
}[keyof SandboxSettings]

type SliderDef = {
  id: NumericSettingKey
  container: string
  tab: CommandTab
  group: string
  title: string
  min: number
  max: number
  step: number
  search: string
  stepped?: 'corpseDuration'
}

const SLIDER_DEFS: readonly SliderDef[] = [
  // Operator & Mobility -> Movement
  { id: 'speed', container: 'slidersMove', tab: 'operator', group: 'mobility', title: 'Move speed', min: 2, max: 11, step: 0.1, search: 'move walk speed movement' },
  { id: 'sprintMult', container: 'slidersMove', tab: 'operator', group: 'mobility', title: 'Sprint speed mult', min: 0.75, max: 2.25, step: 0.05, search: 'sprint run speed mult mobility' },
  { id: 'jumpHeight', container: 'slidersMove', tab: 'operator', group: 'mobility', title: 'Jump height', min: 0.5, max: 12, step: 0.1, search: 'jump height apex vertical mobility' },
  { id: 'gravity', container: 'slidersMove', tab: 'operator', group: 'mobility', title: 'Gravity', min: 8, max: 34, step: 0.5, search: 'gravity fall physics weight' },
  { id: 'dash', container: 'slidersMove', tab: 'operator', group: 'mobility', title: 'Dash distance', min: 3, max: 13, step: 0.5, search: 'dash distance rush q' },
  { id: 'dashCooldownMult', container: 'slidersMove', tab: 'operator', group: 'mobility', title: 'Dash cooldown', min: 0.2, max: 2.0, step: 0.1, search: 'dash cooldown q mobility' },
  { id: 'exoFuelMult', container: 'slidersMove', tab: 'operator', group: 'mobility', title: 'Exo-Glide fuel drain', min: 0, max: 2.5, step: 0.1, search: 'exo glide fuel thruster drain infinite' },
  // Operator & Mobility -> Reflexes
  { id: 'bulletTimeScale', container: 'slidersReflex', tab: 'operator', group: 'reflex', title: 'Bullet time scale', min: 0.1, max: 0.6, step: 0.02, search: 'bullet time slow motion scale focus e' },
  { id: 'btDrainMult', container: 'slidersReflex', tab: 'operator', group: 'reflex', title: 'Focus drain rate', min: 0, max: 2.0, step: 0.1, search: 'bullet time focus drain infinite' },
  { id: 'btRechargeMult', container: 'slidersReflex', tab: 'operator', group: 'reflex', title: 'Focus recharge rate', min: 0.5, max: 3.0, step: 0.1, search: 'bullet time focus recharge recovery' },
  { id: 'vitalGrace', container: 'slidersReflex', tab: 'operator', group: 'reflex', title: 'Vital grace mult', min: 0.5, max: 2, step: 0.05, search: 'vital grace heart head aim hitbox' },
  { id: 'playerDamageMult', container: 'slidersReflex', tab: 'operator', group: 'reflex', title: 'Player damage taken', min: 0.25, max: 2.5, step: 0.05, search: 'player damage taken armor health lethality' },
  // Arsenal & Destruction -> Weapons
  { id: 'recoil', container: 'slidersWeapon', tab: 'arsenal', group: 'arsenal', title: 'Weapon recoil', min: 0, max: 2, step: 0.1, search: 'weapon recoil kick gun handling' },
  // Arsenal & Destruction -> Ordnance & Cooldowns
  { id: 'heBlastRadius', container: 'slidersOrdnance', tab: 'arsenal', group: 'destruction', title: 'HE blast radius', min: 2.5, max: 12, step: 0.5, search: 'he blast radius demolition grenade crater' },
  { id: 'novaBlastRadius', container: 'slidersOrdnance', tab: 'arsenal', group: 'destruction', title: 'Nova sphere radius', min: 2, max: 10, step: 0.5, search: 'nova sphere radius vaporization obsidian' },
  { id: 'airstrikeCooldownMult', container: 'slidersOrdnance', tab: 'arsenal', group: 'destruction', title: 'Air strike cooldown', min: 0, max: 2.0, step: 0.1, search: 'airstrike nova strike cooldown instant valkyrie' },
  { id: 'podCooldownSec', container: 'slidersOrdnance', tab: 'arsenal', group: 'destruction', title: 'Drop pod cooldown', min: 0, max: 24, step: 1, search: 'drop pod orbital reinforcement cooldown instant' },
  // Arsenal & Destruction -> Gore & Persistence
  { id: 'gore', container: 'slidersGore', tab: 'arsenal', group: 'destruction', title: 'Gore intensity', min: 0.25, max: 2, step: 0.05, search: 'gore blood intensity dismemberment' },
  { id: 'corpseDuration', container: 'slidersGore', tab: 'arsenal', group: 'destruction', title: 'Corpse duration', min: 0, max: CORPSE_DURATION_STEPS.length - 1, step: 1, search: 'corpse duration ragdoll persistence bodies', stepped: 'corpseDuration' },
  // AI, Squads & Threat -> Enemy Lethality
  { id: 'enemyDamage', container: 'enemySliders', tab: 'ai', group: 'ai', title: 'Enemy damage', min: 0.5, max: 2.5, step: 0.05, search: 'enemy damage hostile lethality' },
  { id: 'enemyShotSpeed', container: 'enemySliders', tab: 'ai', group: 'ai', title: 'Bullet velocity', min: 0.4, max: 2.0, step: 0.05, search: 'enemy bullet velocity shot speed projectile' },
  { id: 'enemyFireRate', container: 'enemySliders', tab: 'ai', group: 'ai', title: 'Enemy fire rate', min: 0.5, max: 2.0, step: 0.05, search: 'enemy fire rate cadence burst' },
  // AI, Squads & Threat -> Stealth
  { id: 'stealthDetectMult', container: 'slidersStealth', tab: 'ai', group: 'ai', title: 'Stealth detection rate', min: 0, max: 2.0, step: 0.1, search: 'stealth detection awareness vision cone ghost' },
  // AI, Squads & Threat -> Forces
  { id: 'friendlyCapOverride', container: 'slidersForces', tab: 'ai', group: 'forces', title: 'Friendly army cap', min: 0, max: 48, step: 4, search: 'friendly army cap allies max limit' },
  // Display & Audio -> Camera
  { id: 'sensitivity', container: 'slidersCamera', tab: 'settings', group: 'camera', title: 'Mouse sensitivity', min: 0.2, max: 3, step: 0.05, search: 'mouse sensitivity look aim' },
  { id: 'adsSensMult', container: 'slidersCamera', tab: 'settings', group: 'camera', title: 'ADS sensitivity mult', min: 0.25, max: 1.25, step: 0.05, search: 'ads zoom aim down sights sensitivity' },
  { id: 'fov', container: 'slidersCamera', tab: 'settings', group: 'camera', title: 'Field of view', min: 50, max: 100, step: 1, search: 'field of view fov camera' },
  // Display & Audio -> Audio
  { id: 'volume', container: 'slidersAudio', tab: 'settings', group: 'display', title: 'Master volume', min: 0, max: 1, step: 0.05, search: 'volume sound audio dsp' },
]

const SLIDER_BY_ID = new Map<NumericSettingKey, SliderDef>(SLIDER_DEFS.map((d) => [d.id, d]))

const RESET_GROUPS: Record<string, readonly (keyof SandboxSettings)[]> = {
  mobility: ['speed', 'sprintMult', 'jumpHeight', 'gravity', 'dash', 'dashCooldownMult', 'exoFuelMult', 'superMobility', 'overdriveMult'],
  reflex: ['archetype', 'bulletTimeScale', 'btDrainMult', 'btRechargeMult', 'vitalGrace', 'playerDamageMult', 'vitalOverlay', 'god'],
  arsenal: ['recoil', 'infiniteAmmo', 'grenadeSupply', 'novaDelivery'],
  destruction: ['heBlastRadius', 'novaBlastRadius', 'airstrikeCooldownMult', 'podCooldownSec', 'gore', 'corpseDuration'],
  ai: ['threatTier', 'aiLevel', 'squad', 'enemyDamage', 'enemyShotSpeed', 'enemyFireRate', 'stealthDetectMult', 'enemyRockets', 'enemyCombos', 'hostile'],
  forces: ['reinforcementSize', 'friendlyResilience', 'friendlyCapOverride', 'enemyReinforcements', 'counterRaids', 'friendlyFire', 'respawn', 'respawnTime'],
  world: ['patrolDensity', 'syndicateAggression', 'corridorEvents', 'redeployStyle', 'freeSandboxRepairs'],
  camera: ['third', 'crouchMode', 'sensitivity', 'adsSensMult', 'fov', 'invertY'],
  display: ['quality', 'volume', 'tint', 'objectiveHud', 'unitMarkers', 'ballisticsHud', 'hints'],
}

const TAB_SETTINGS_MAP: Partial<Record<CommandTab, readonly (keyof SandboxSettings)[]>> = {
  operator: [...RESET_GROUPS.mobility, ...RESET_GROUPS.reflex],
  arsenal: [...RESET_GROUPS.arsenal, ...RESET_GROUPS.destruction],
  ai: [...RESET_GROUPS.ai, ...RESET_GROUPS.forces],
  world: [...RESET_GROUPS.world, 'debugOverlay'],
  settings: [...RESET_GROUPS.camera, ...RESET_GROUPS.display],
}

const DEV_ONLY_TABS = new Set<CommandTab>(['operator', 'arsenal', 'ai', 'world', 'presets'])

const TINT_SWATCHES = ['#ff7824', '#ffb020', '#28d8ff', '#ff384c', '#3cf296', '#b86cff', '#e6edf5'] as const

const formatMult = (val: number) => `${Number(val.toFixed(2))}×`

const formatSliderValue = (id: NumericSettingKey, val: number): string => {
  switch (id) {
    case 'corpseDuration':
      return formatCorpseDuration(val)
    case 'jumpHeight':
    case 'heBlastRadius':
    case 'novaBlastRadius':
      return `${val.toFixed(1)}m`
    case 'btDrainMult':
    case 'exoFuelMult':
      return val <= 0.001 ? 'Infinite' : formatMult(val)
    case 'airstrikeCooldownMult':
      return val <= 0.001 ? 'Instant' : formatMult(val)
    case 'podCooldownSec':
      return val <= 0 ? 'Instant' : `${Math.round(val)}s`
    case 'stealthDetectMult':
      return val <= 0.001 ? 'Ghost' : formatMult(val)
    case 'friendlyCapOverride':
      return val < 8 ? 'Auto' : String(Math.round(val))
    case 'enemyDamage':
    case 'enemyShotSpeed':
    case 'enemyFireRate':
    case 'sprintMult':
    case 'dashCooldownMult':
    case 'btRechargeMult':
    case 'playerDamageMult':
    case 'adsSensMult':
    case 'overdriveMult':
      return formatMult(val)
    case 'fov':
      return `${Math.round(val)}°`
    case 'volume':
      return `${Math.round(val * 100)}%`
    default:
      return String(val)
  }
}

function setRangeFill(rangeEl: HTMLInputElement) {
  const min = Number(rangeEl.min) || 0
  const max = Number(rangeEl.max) || 1
  const val = Number(rangeEl.value)
  const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0
  rangeEl.style.setProperty('--pct', `${pct.toFixed(1)}%`)
}

function isSettingModified(current: SandboxSettings, key: keyof SandboxSettings): boolean {
  const cur = current[key]
  const def = defaults[key]
  if (typeof cur === 'number' && typeof def === 'number') {
    if (cur === def) return false
    if (Number.isFinite(cur) && Number.isFinite(def) && Math.abs(cur - def) < 1e-4) return false
    return true
  }
  return cur !== def
}

const input = (id: string) => el<HTMLInputElement>(id)
const selectEl = (id: string) => el<HTMLSelectElement>(id)
const checks = [
  'hostile',
  'respawn',
  'god',
  'hints',
  'ballisticsHud',
  'enemyRockets',
  'enemyCombos',
  'friendlyFire',
  'counterRaids',
  'debugOverlay',
  'infiniteAmmo',
  'invertY',
] as const
const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
const DEFAULT_TMAP_HINT =
  'CLICK HOSTILE BASE TO ORDER ASSAULT · CLICK CAPTURED BASE / FOB TO FAST-TRAVEL · RMB TO DEFEND'
const OPEN_WORLD_TMAP_HINT =
  'SCROLL TO ZOOM · DRAG TO PAN · CLICK BASE TO INSPECT/REPAIR/DIRECTOR · SHIFT+CLICK FRIENDLY ZONE FOR ORBITAL DROP'

type WeaponSlotDom = {
  root: HTMLDivElement
  svg: SVGSVGElement
  use: SVGUseElement
  pips: HTMLElement[]
}

const _mPos = new V()
const _mScreen = new V()
const _wpVec = new V()
const _wpCamFwd = new V()
const _wpTo = new V()

function formatMissionTime(sec: number): string {
  const total = Math.max(0, Math.floor(sec))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

type MarkerCache = {
  x: number
  y: number
  minimal: boolean
  clotting: boolean
  qrfCall: boolean
  tag: string
  tagEl: HTMLElement
  plateW: string
  plateEl: HTMLElement
  limbs: [string, string, string, string]
  limbEls: HTMLElement[]
}

const diagramParts: HitZone[] = ['head', 'vitals', 'torso', 'armR', 'armL', 'legR', 'legL']
const zoneName = (z: HitZone) =>
  z === 'head'
    ? 'HEAD'
    : z === 'vitals'
      ? 'HEART CORE'
      : z === 'torso'
        ? 'OUTER TORSO'
        : z === 'armR'
          ? 'R. ARM'
          : z === 'armL'
            ? 'L. ARM'
            : z === 'legR'
              ? 'R. LEG'
              : 'L. LEG'

export class Hud {
  private ticks: { tick: HTMLDivElement; label: HTMLElement }[] = []
  private bucket = NaN
  private kit = -1
  private lastAmmoMode = -1
  private lastSlotSelection = WEAPON_GROUPS.map(() => -1)
  private archId: ArchetypeId | '' = ''
  private weaponSlots: WeaponSlotDom[] = []
  private markerCache = new WeakMap<HTMLDivElement, MarkerCache>()

  // Cached HUD DOM nodes
  private locationEl = el('location')
  private tuneToggleEl = el<HTMLButtonElement>('tuneToggle')
  private tuneSepEl = el('tuneSep')
  private helpTuneHintEl = el('helpTuneHint')
  private modeToggleEl = el('modeToggle')
  private modeLabelEl = el('modeLabel')
  private menuEl = el('menu')
  private ccMainEl = el('ccMain')
  private ccSearchEl = input('ccSearch')
  private ccSearchClearEl = el<HTMLButtonElement>('ccSearchClear')
  private ccSearchCountEl = el('ccSearchCount')
  private ccSearchBannerEl = el('ccSearchBanner')
  private ccSearchSummaryEl = el('ccSearchSummary')
  private quickDrawerEl = el('quickDrawer')
  private qdBodyEl = el('qdBody')
  private qdTelemetryEl = el('qdTelemetry')
  private qdHintEl = el('qdHint')
  private activeTab: CommandTab = 'overview'
  private activeQdTab: QuickDrawerTab = 'playstyle'
  private qdOpen = false
  private qdPinned = false
  private qdPassthrough = false
  private qdTelemetryTick = 0
  private navButtons = new Map<CommandTab, HTMLButtonElement>()
  private panes = new Map<CommandTab, HTMLElement>()
  private archCards = new Map<ArchetypeId, HTMLButtonElement>()
  private tintSwatches: HTMLButtonElement[] = []
  private ccDevSwitchEl: HTMLElement | null = null
  private ccModChipEl = el('ccModChip')
  private defaultsBadgeEl = el('defaultsBadge')
  private settingRows: { el: HTMLElement; key: keyof SandboxSettings }[] = []
  private tabBadges: { el: HTMLElement; keys: readonly (keyof SandboxSettings)[] }[] = []
  private lastHelpTuneHintDevOn: boolean | null = null
  private lastTeleportTargetsSig = ''
  private onQualityResize: () => void
  private missionTrackerEl = el('missionTracker')
  private mTitleEl = el('mTitle')
  private mCompactSummaryEl = el('mCompactSummary')
  private mToggleCompactEl = el<HTMLButtonElement>('mToggleCompact')
  private mToggleIconEl = el('mToggleIcon')
  private mHideBtnEl = el<HTMLButtonElement>('mHideBtn')
  private mCompactProgressEl = el('mCompactProgress')
  private mCompactProgressFillEl = el('mCompactProgressFill')
  private mObjectivesEl = el('mObjectives')
  private alertBadgeEl = el('alertBadge')
  private frontierTrackerEl = el('frontierTracker')
  private ftControlPctEl = el('ftControlPct')
  private ftSuppliesEl = el('ftSupplies')
  private ftControlFillEl = el('ftControlFill')
  private ftBasesListEl = el('ftBasesList')
  private perkStagingEl = el('perkStaging')
  private perkAirEwEl = el('perkAirEw')
  private perkLogisticsEl = el('perkLogistics')
  private perkDominationEl = el('perkDomination')
  private objInfiltrateEl = el('objInfiltrate')
  private objInfiltrateTextEl = el('objInfiltrateText')
  private objUploadEl = el('objUpload')
  private objUploadTextEl = el('objUploadText')
  private uploadWrapEl = el('uploadWrap')
  private uploadFillEl = el('uploadFill')
  private uploadPctEl = el('uploadPct')
  private objHvtEl = el('objHvt')
  private objHvtTextEl = el('objHvtText')
  private vipEvacWrapEl = el('vipEvacWrap')
  private vipEvacFillEl = el('vipEvacFill')
  private vipEvacTimeEl = el('vipEvacTime')
  private objExfilEl = el('objExfil')
  private objAirstrikeHintEl = el('objAirstrikeHint')
  private subsystemsRowEl = el('subsystemsRow')
  private subAaEl = el('subAa')
  private subCommsEl = el('subComms')
  private subPowerEl = el('subPower')
  private subCoreEl = el('subCore')
  private miniRadarWrapEl = el('miniRadarWrap')
  private miniRadarCanvasEl = el<HTMLCanvasElement>('miniRadarCanvas')
  private miniRadarTitleEl = el('miniRadarTitle')
  private tacticalMapOverlayEl = el('tacticalMapOverlay')
  private tmapTitleEl = el('tmapTitle')
  private tmapForcesEl = el('tmapForces')
  private tmapCloseEl = el<HTMLButtonElement>('tmapClose')
  private tmapFrontierBarEl = el('tmapFrontierBar')
  private tmapTerritoryStatsEl = el('tmapTerritoryStats')
  private tmapJoinFrontBtnEl = el<HTMLButtonElement>('tmapJoinFrontBtn')
  private tmapDropModeBtnEl = el<HTMLButtonElement>('tmapDropModeBtn')
  private tmapSlingModeBtnEl = el<HTMLButtonElement>('tmapSlingModeBtn')
  private tmapBeaconModeBtnEl = el<HTMLButtonElement>('tmapBeaconModeBtn')
  private tmapCenterBtnEl = el<HTMLButtonElement>('tmapCenterBtn')
  private tmapZoomResetBtnEl = el<HTMLButtonElement>('tmapZoomResetBtn')
  private tmapRallyBtnEl = el<HTMLButtonElement>('tmapRallyBtn')
  private tmapRaidBtnEl = el<HTMLButtonElement>('tmapRaidBtn')
  private tmapSaveBtnEl = el<HTMLButtonElement>('tmapSaveBtn')
  private tmapLoadBtnEl = el<HTMLButtonElement>('tmapLoadBtn')
  private tmapHintEl = el('tmapHint')
  private tacticalMapCanvasEl = el<HTMLCanvasElement>('tacticalMapCanvas')
  private tmapInspectorEl = el('tmapInspector')
  private tiNameEl = el('tiName')
  private tiStatusEl = el('tiStatus')
  private tiMetaEl = el('tiMeta')
  private tiStatsEl = el('tiStats')
  private tiIntegrityEl = el('tiIntegrity')
  private tiSubsEl = el('tiSubs')
  private tiTurretsLabelEl = el('tiTurretsLabel')
  private tiTurretsEl = el('tiTurrets')
  private tiHarvesterEl = el('tiHarvester')
  private tiPerkEl = el('tiPerk')
  private tiActionsEl = el('tiActions')
  private tiDirectorEl = el('tiDirector')
  private tiAssaultEl = el<HTMLButtonElement>('tiAssault')
  private tiDefendEl = el<HTMLButtonElement>('tiDefend')
  private tiStageAssaultEl = el<HTMLButtonElement>('tiStageAssault')
  private tiSlingArmyEl = el<HTMLButtonElement>('tiSlingArmy')
  private tiRedeployEl = el<HTMLButtonElement>('tiRedeploy')
  private tiInstantWarpEl = el<HTMLButtonElement>('tiInstantWarp')
  private tiRepairEl = el<HTMLButtonElement>('tiRepair')
  private tiDirRepairEl = el<HTMLButtonElement>('tiDirRepair')
  private tiDirFlipAegisEl = el<HTMLButtonElement>('tiDirFlipAegis')
  private tiDirFlipSyndEl = el<HTMLButtonElement>('tiDirFlipSynd')
  private tiDirRaidEl = el<HTMLButtonElement>('tiDirRaid')
  private tiDirCraterJdamEl = el<HTMLButtonElement>('tiDirCraterJdam')
  private tiDirCraterNovaEl = el<HTMLButtonElement>('tiDirCraterNova')
  private tiDirPatrolEl = el<HTMLButtonElement>('tiDirPatrol')
  private tiDirConvoyEl = el<HTMLButtonElement>('tiDirConvoy')
  private tiDirCrucibleEl = el<HTMLButtonElement>('tiDirCrucible')
  private tiDirDistressEl = el<HTMLButtonElement>('tiDirDistress')
  private redeployHudEl = el('redeployHud')
  private redeployTitleEl = el('redeployTitle')
  private redeployAltEl = el('redeployAlt')
  private speederHudEl = el('speederHud')
  private speederTagEl = el('speederTag')
  private speederSpeedEl = el('speederSpeed')
  private speederBoostBarEl = el('speederBoostBar')
  private thrusterRowEl = el('thrusterRow')
  private thrusterValEl = el('thrusterVal')
  private thrusterBarEl = el('thrusterBar')
  private mobilityBadgeEl = el('mobilityBadge')
  private mapView: TacticalMapView = { zoom: 1, centerX: 0, centerZ: 0 }
  private mapDropMode = false
  private mapSlingMode = false
  private mapBeaconMode = false
  private mapDragging = false
  private mapDragged = false
  private mapDragLastX = 0
  private mapDragLastY = 0
  private lastInspectorKey = ''
  private lastRedeployVisible = false
  private lastRedeployLabel = ''
  private lastRedeployAlt = ''
  private lastSpeederVisible = false
  private lastSpeederSpeed = ''
  private lastSpeederTag = ''
  private lastSpeederBoosting = false
  private lastSpeederBoostTr = ''
  private lastThrusterVisible = false
  private lastThrusterVal = ''
  private lastMobilityText = ''
  private squadOrderSlotEl = el<HTMLButtonElement>('squadOrderSlot')
  private squadOrderTagEl = el('squadOrderTag')
  private squadOrderCountEl = el('squadOrderCount')
  private interactPromptEl = el('interactPrompt')
  private interactTextEl = el('interactText')
  private missionDebriefEl = el('missionDebrief')
  private debriefCardEl = el('debriefCard')
  private debriefEyebrowEl = el('debriefEyebrow')
  private debriefTitleEl = el('debriefTitle')
  private debriefRatingEl = el('debriefRating')
  private debriefTimeEl = el('debriefTime')
  private debriefKillsEl = el('debriefKills')
  private debriefArchiveLabelEl = el('debriefArchiveLabel')
  private debriefArchiveEl = el('debriefArchive')
  private wpMainframeEl = el('wpMainframe')
  private wpMainframeLabelEl = el('wpMainframeLabel')
  private wpMainframeDistEl = el('wpMainframeDist')
  private wpHvtEl = el('wpHvt')
  private wpHvtLabelEl = el('wpHvtLabel')
  private wpHvtDistEl = el('wpHvtDist')
  private wpExfilEl = el('wpExfil')
  private wpExfilDistEl = el('wpExfilDist')
  private designatorHudEl = el('designatorHud')
  private desHeaderEl = el('desHeader')
  private desFlightEl = el('desFlight')
  private desRangeEl = el('desRange')
  private desStatusEl = el('desStatus')
  private desGridEl = el('desGrid')
  private grenadeSlotEl = el<HTMLButtonElement>('grenadeSlot')
  private grenadeIconUseEl = document.getElementById('grenadeIconUse') as unknown as SVGUseElement
  private grenadeTagEl = el('grenadeTag')
  private grenadeCountEl = el('grenadeCount')
  private grenadeFuseBarEl = el('grenadeFuseBar')
  private reinforceSlotEl = el<HTMLButtonElement>('reinforceSlot')
  private reinforceTagEl = el('reinforceTag')
  private reinforceCountEl = el('reinforceCount')
  private reinforceBarEl = el('reinforceBar')
  private levelGridEl = el('levelGrid')
  private levelThreatBarEl = el('levelThreatBar')
  private levelCards = new Map<SectorId, HTMLElement>()
  private levelThreatBtns = new Map<ThreatTier, HTMLButtonElement>()
  private ticksEl = el('ticks')
  private archNameEl = el('archName')
  private archTagEl = el('archTag')
  private stanceBadgeEl = el('stanceBadge')
  private healthEl = el('health')
  private armorEl = el('armor')
  private focusValEl = el('focusVal')
  private hpEl = el('hp')
  private blueEl = el('blue')
  private focusBarEl = el('focusBar')
  private killsEl = el('kills')
  private combatToggleEl = el('combatToggle')
  private combatLabelEl = el('combatLabel')
  private btVigEl = el('btVignette')
  private btSlotEl = el('btSlot')
  private btSlotBar = el('btSlot').lastElementChild as HTMLElement
  private damageEl = el('damage')
  private suppressionEl = el('suppression')
  private hitArcsEl = el('hitArcs')
  private hitArcNodes: HTMLDivElement[] = []
  private hitArcCache: { op: string; deg: number; heavy: boolean }[] = []
  private vw = Math.max(1, innerWidth)
  private vh = Math.max(1, innerHeight)
  private grenadeWarnEl = el('grenadeWarn')
  private grenadeArrowEl = el('grenadeArrow')
  private grenadeLabelEl = el('grenadeLabel')
  private grenadeDistEl = el('grenadeDist')
  private hitEl = el('hit')
  private calloutEl = el('callout')
  private oracleHudEl = el('oracleHud')
  private oraclePayloadEl = el('oraclePayload')
  private oracleDetailEl = el('oracleDetail')
  private reticleEl = el('reticle')
  private messageEl = el('message')
  private helpEl = el('help')
  private kitsEl = el('kits')
  private stackBarEl = el('stackBar')
  private gunNameEl = el('gunName')
  private ammoModeBtnEl = el<HTMLButtonElement>('ammoModeBtn')
  private ammoModeListEl = el('ammoModeList')
  private ammoEl = el('ammo')
  private ammoValEl = el('ammo').firstElementChild as HTMLElement
  private caliberTagEl = el('caliberTag')
  private magEl = el('mag')
  private magBar = el('mag').firstElementChild as HTMLElement
  private rushBar = el('rush').lastElementChild as HTMLElement
  private ballisticsEl = el('ballistics')
  private hitTargetEl = el('hitTarget')
  private hitDetailEl = el('hitDetail')
  private hitStatusEl = el('hitStatus')
  private debugHudEl = el('debugHud')
  private diagramEls = new Map<HitZone, SVGElement>()

  // Dirty-check caches for per-frame DOM writes
  private lastDebugHudVisible = false
  private lastDebugHudHtml = ''
  private lastOracleHidden = true
  private lastOraclePayload = ''
  private lastOracleDetail = ''
  private lastOracleAccent = ''
  private lastOracleCls = ''
  private lastSubsystemsHidden = true
  private lastSubAaCls = ''
  private lastSubCommsCls = ''
  private lastSubPowerCls = ''
  private lastSubCoreCls = ''
  private lastMiniRadarHidden = true
  private lastTmapHidden = true
  private lastTmapForces = ''
  private lastTmapTerritoryStats = ''
  private lastTmapCursor = 'default'
  private lastTmapHint = ''
  private lastGarrisonsRallied: boolean | null = null
  private hoveredMapId: string | null = null
  private ftBaseRows: {
    li: HTMLLIElement
    nameEl: HTMLSpanElement
    statusEl: HTMLElement
    cls: string
    name: string
    status: string
  }[] = []
  private lastPerkStaging: boolean | null = null
  private lastPerkAirEw: boolean | null = null
  private lastPerkLogistics: boolean | null = null
  private lastPerkDomination: boolean | null = null
  private lastFtControlPct = ''
  private lastFtSupplies = ''
  private lastFtControlScale = ''
  private lastSquadOrderHidden = true
  private lastSquadOrderTag = ''
  private lastSquadOrderCount = ''
  private lastSquadOrderCls = ''
  private mapFrameTick = 0
  private lastBallisticsHidden = true
  private lastHitTarget = ''
  private lastHitDetail = ''
  private lastHitDetailClass = ''
  private lastHitStatus = ''
  private lastPartClasses = new Map<HitZone, string>()
  private lastTicksTransform = ''
  private lastHealth = ''
  private lastArmor = ''
  private lastFocus = ''
  private lastKills = ''
  private lastHostile: boolean | null = null
  private lastCrouching: boolean | null = null
  private lastHpTr = ''
  private lastBlueTr = ''
  private lastFocusTr = ''
  private lastBtOpacity = ''
  private lastBtActive: boolean | null = null
  private lastBtSlotTr = ''
  private lastDamageOp = ''
  private lastSuppressionOp = ''
  private lastGrenadeHidden = true
  private lastGrenadeLabel = 'GRENADE'
  private lastGrenadeWarnCls = ''
  private lastGrenadeDist = ''
  private lastGrenadeRot = ''
  private lastGrenadeSlotKind: GrenadeKind | '' = ''
  private lastGrenadeCountText = ''
  private lastGrenadeEmpty: boolean | null = null
  private lastGrenadeAiming: boolean | null = null
  private lastGrenadeCooking: boolean | null = null
  private lastGrenadeFuseTr = ''
  private lastReinforceTag = ''
  private lastReinforceCount = ''
  private lastReinforceBarTr = ''
  private lastReinforceCls = ''
  private lastDesignatorNova: boolean | null = null
  private lastNovaDelivery: ResolvedNovaDelivery | '' = ''
  private lastHitOpacity = ''
  private lastHitColor = ''
  private lastHitTransform = ''
  private lastCalloutText = ''
  private lastCalloutOpacity = ''
  private lastCalloutClass = ''
  private lastReticleHidden: boolean | null = null
  private lastSpread = ''
  private lastMessage = ''
  private lastHelpHidden: boolean | null = null
  private lastAmmoText = ''
  private lastMagBarTr = ''
  private lastMagBarBg = ''
  private lastRushTr = ''
  private lastMode: SectorId | '' = ''
  private lastTrackerDisplay: ResolvedObjectiveHudState | '' = ''
  private lastCompactSummary = ''
  private lastCompactTone = ''
  private lastCompactProgressHidden = true
  private lastCompactProgressScale = ''
  private lastCompactProgressTone = ''
  private lastAlertBadgeText = ''
  private lastAlertBadgeClass = ''
  private lastObjInfiltrate = false
  private lastObjUploadCls = ''
  private lastObjUploadText = ''
  private lastUploadHidden = true
  private lastUploadPct = ''
  private lastUploadScale = ''
  private lastObjHvtCls = ''
  private lastObjHvtText = ''
  private lastVipEvacHidden = true
  private lastVipEvacScale = ''
  private lastVipEvacTime = ''
  private lastWpHvtLabel = ''
  private lastWpHvtUrgent = false
  private lastObjExfilHidden = true
  private lastObjExfilDone = false
  private lastInteractHidden = true
  private lastInteractText = ''
  private lastDebriefHidden = true
  private lastDebriefKey = ''
  private lastDebriefRating = ''
  private lastDebriefTime = ''
  private lastDebriefKills = ''
  private lastDebriefArchive = ''
  private lastAirstrikeHintHidden = true
  private lastAirstrikeHintHtml = ''
  private lastDesignatorHidden = true
  private lastDesRange = ''
  private lastDesGrid = ''
  private lastDesStatus = ''
  private lastDesStatusCls = ''
  private lastDesFlight = ''
  private lastObjInfiltrateText = ''
  private lastWpMainframeLabel = ''
  private wpCache = new WeakMap<HTMLElement, { hidden: boolean; tr: string; dist: string }>()

  constructor(
    private g: Sandbox,
    resize: () => void,
    private hooks?: {
      openLevelMenu?: () => void
      selectLevel?: (id: SectorId, restart?: boolean) => void
      onTacticalMapClosed?: () => void
      onTacticalMapHidden?: () => void
      onToggleQuickDrawer?: () => void
      onCloseQuickDrawer?: () => void
      onOpenFullFromDrawer?: () => void
      onPinQuickDrawer?: (pinned: boolean) => void
      onDevToolsChanged?: (enabled: boolean) => void
      onOpenMapFromMenu?: () => void
      onResume?: () => void
    },
  ) {
    this.onQualityResize = resize
    const s = g.settings
    const svgNs = 'http://www.w3.org/2000/svg'
    const rushSlot = el('rush')
    for (let i = 0; i < WEAPON_GROUPS.length; i++) {
      const group = WEAPON_GROUPS[i]
      const initial = weaponById(group.weapons[0])
      const slotEl = document.createElement('div')
      slotEl.className = 'slot weaponSlot'
      slotEl.id = `slot-${group.id}`
      slotEl.dataset.slot = String(i)

      const num = document.createElement('span')
      num.textContent = String(group.key)
      slotEl.append(num)

      const svg = document.createElementNS(svgNs, 'svg')
      if (initial.wideIcon) svg.classList.add('wide')
      const use = document.createElementNS(svgNs, 'use')
      use.setAttribute('href', initial.icon)
      svg.append(use)
      slotEl.append(svg)

      const pips: HTMLElement[] = []
      if (group.weapons.length > 1) {
        const pipsWrap = document.createElement('div')
        pipsWrap.className = 'pips'
        for (let k = 0; k < group.weapons.length; k++) {
          const pip = document.createElement('i')
          if (k === 0) pip.className = 'on'
          pipsWrap.append(pip)
          pips.push(pip)
        }
        slotEl.append(pipsWrap)
      }

      this.kitsEl.insertBefore(slotEl, rushSlot)
      this.weaponSlots.push({ root: slotEl, svg, use, pips })
    }
    for (const part of diagramParts) {
      const node = document.querySelector<SVGElement>(`#bodyDiagram [data-part="${part}"]`)
      if (node) this.diagramEls.set(part, node)
    }
    for (let i = -15; i <= 15; i++) {
      const tick = document.createElement('div')
      tick.style.left = i * 1.1 + 'rem'
      const label = document.createElement('b')
      label.hidden = true
      tick.append(label)
      this.ticks.push({ tick, label })
      this.ticksEl.append(tick)
    }
    for (let i = 0; i < 6; i++) {
      const arc = document.createElement('div')
      arc.className = 'hitArc'
      this.hitArcsEl.append(arc)
      this.hitArcNodes.push(arc)
      this.hitArcCache.push({ op: '0', deg: NaN, heavy: false })
    }
    // Build all categorized Command Center sliders with tactical fill tracks & click-to-reset outputs
    for (const def of SLIDER_DEFS) {
      const row = document.createElement('label')
      row.className = 'ccRow sliderRow'
      row.dataset.setting = def.id
      row.dataset.search = `${def.title.toLowerCase()} ${def.search}`
      row.innerHTML = `<span class="ccRowLabel">${def.title}</span><input id="${def.id}" type="range" min="${def.min}" max="${def.max}" step="${def.step}"><output id="${def.id}Out" title="Click to reset to default"></output>`
      el(def.container).append(row)
      const inp = input(def.id)
      const out = el(`${def.id}Out`)
      inp.oninput = () => {
        if (def.stepped === 'corpseDuration') {
          const idx = Math.max(0, Math.min(CORPSE_DURATION_STEPS.length - 1, Math.round(+inp.value)))
          s.corpseDuration = CORPSE_DURATION_STEPS[idx]
        } else {
          ;(s as Record<string, unknown>)[def.id] = +inp.value
          if (def.id === 'volume') g.fx.audio.volume = s.volume
        }
        setRangeFill(inp)
        text(`${def.id}Out`, formatSliderValue(def.id, s[def.id]))
        this.refreshModifiedIndicators()
        if (this.qdOpen) this.renderQuickDrawerBody()
      }
      out.onclick = (e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!isSettingModified(s, def.id)) return
        ;(s as Record<string, unknown>)[def.id] = defaults[def.id]
        if (def.id === 'volume') g.fx.audio.volume = s.volume
        this.prepare()
      }
    }
    const respawnTimeInput = input('respawnTime')
    respawnTimeInput.min = '0'
    respawnTimeInput.max = String(RESPAWN_TIME_STEPS.length - 1)
    respawnTimeInput.step = '1'
    respawnTimeInput.oninput = () => {
      const idx = Math.max(0, Math.min(RESPAWN_TIME_STEPS.length - 1, Math.round(+respawnTimeInput.value)))
      s.respawnTime = RESPAWN_TIME_STEPS[idx]
      setRangeFill(respawnTimeInput)
      text('respawnTimeOut', formatRespawnTime(s.respawnTime))
      this.refreshModifiedIndicators()
    }
    el('respawnTimeOut').onclick = (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (!isSettingModified(s, 'respawnTime')) return
      s.respawnTime = defaults.respawnTime
      this.prepare()
    }
    for (const id of checks) {
      input(id).onchange = () => {
        if (id === 'hostile') g.toggleHostile(input(id).checked)
        else if (id === 'debugOverlay') g.setDebugOverlay(input(id).checked)
        else {
          s[id] = input(id).checked
          if (id === 'respawn') el('respawnTimeRow').classList.toggle('muted', !s.respawn)
        }
        this.syncCommandHeaderAndActions()
        this.refreshModifiedIndicators()
        if (this.qdOpen) this.syncQuickDrawerHeader()
      }
    }
    // Master Dev / Sandbox Tools toggle
    input('devToolsEnabled').onchange = () => {
      s.devToolsEnabled = input('devToolsEnabled').checked
      this.applyDevToolsMode()
      this.hooks?.onDevToolsChanged?.(s.devToolsEnabled)
    }
    this.tuneToggleEl.onclick = () => {
      this.hooks?.onToggleQuickDrawer?.()
      this.tuneToggleEl.blur()
    }
    this.combatToggleEl.onclick = () => {
      g.toggleHostile()
      this.lastHostile = g.settings.hostile
      this.combatToggleEl.className = g.settings.hostile ? 'live' : 'passive'
      this.combatLabelEl.textContent = g.settings.hostile ? 'ENGAGING' : 'PASSIVE'
      if (this.qdOpen) this.syncQuickDrawerHeader()
      this.combatToggleEl.blur()
    }
    this.ammoModeBtnEl.onclick = () => {
      g.cycleAmmoMode()
      this.ammoModeBtnEl.blur()
    }
    this.modeToggleEl.onclick = () => {
      if (this.hooks?.openLevelMenu) this.hooks.openLevelMenu()
      else {
        g.toggleMode()
        this.prepare()
      }
      this.modeToggleEl.blur()
    }
    this.mToggleCompactEl.onclick = () => {
      const cur = g.resolveObjectiveHudState()
      g.setObjectiveHud(cur === 'compact' ? 'expanded' : 'compact', true)
      this.prepare()
      this.mToggleCompactEl.blur()
    }
    this.mHideBtnEl.onclick = () => {
      g.setObjectiveHud('hidden', true)
      this.prepare()
      this.mHideBtnEl.blur()
    }
    selectEl('sectorMode').onchange = () => {
      g.setMode(selectEl('sectorMode').value as SectorId)
      this.prepare()
      this.prepareLevelMenu()
    }
    el('debriefReplay').onclick = () => {
      g.reset()
      this.prepare()
      this.updateMissionHud()
      el('debriefReplay').blur()
    }
    el('debriefRoam').onclick = () => {
      g.dismissMissionDebrief()
      this.updateMissionHud()
      el('debriefRoam').blur()
    }
    el('debriefSectors').onclick = () => {
      if (this.hooks?.openLevelMenu) this.hooks.openLevelMenu()
      el('debriefSectors').blur()
    }
    el('debriefSandbox').onclick = () => {
      g.setMode('sandbox')
      this.prepare()
      this.updateMissionHud()
      el('debriefSandbox').blur()
    }
    this.buildLevelMenuCards()
    this.buildLevelThreatBar()
    this.initCommandCenterChrome()
    this.initQuickDrawer()
    input('tint').oninput = () => {
      s.tint = input('tint').value
      this.syncTintSwatches()
      this.refreshModifiedIndicators()
    }
    selectEl('archetype').onchange = () => {
      g.setArchetype(selectEl('archetype').value as ArchetypeId, true)
      this.prepare()
    }
    selectEl('squad').onchange = () => {
      g.rebuildSquad(selectEl('squad').value as SquadPreset)
      text('add', 'Add soldier')
      this.refreshModifiedIndicators()
    }
    selectEl('aiLevel').onchange = () => {
      g.setAILevel(selectEl('aiLevel').value as AILevel)
      text('aiSummary', AI_PROFILES[s.aiLevel].summary)
      this.refreshModifiedIndicators()
    }
    selectEl('threatTier').onchange = () => {
      g.setThreatTier(selectEl('threatTier').value as ThreatTier)
      this.prepare()
      this.prepareLevelMenu()
    }
    this.grenadeSlotEl.onclick = () => {
      g.cycleGrenade()
      this.grenadeSlotEl.blur()
    }
    this.reinforceSlotEl.onclick = () => {
      g.callFriendlyReinforcements()
      this.reinforceSlotEl.blur()
    }
    this.squadOrderSlotEl.onclick = () => {
      g.cycleSquadOrder()
      this.squadOrderSlotEl.blur()
    }
    this.tmapCloseEl.onclick = () => {
      g.toggleTacticalMap(false)
      this.tmapCloseEl.blur()
      this.hooks?.onTacticalMapClosed?.()
    }
    this.tmapRallyBtnEl.onclick = () => {
      g.toggleRallyGarrisons()
      this.tmapRallyBtnEl.blur()
      renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
    }
    this.tmapRaidBtnEl.onclick = () => {
      const ok = g.triggerTerritoryCounterRaid()
      if (!ok) g.say('CAPTURE A BASE WHILE HOSTILES REMAIN TO TRIGGER A COUNTER-RAID', 2.2)
      this.tmapRaidBtnEl.blur()
      renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
    }
    this.tmapCenterBtnEl.onclick = () => {
      this.mapView.centerX = g.renderPosition.x
      this.mapView.centerZ = g.renderPosition.z
      if (this.mapView.zoom < 1.8) this.mapView.zoom = 2.0
      clampTacticalMapView(g, this.mapView)
      this.tmapZoomResetBtnEl.textContent = `${this.mapView.zoom.toFixed(1)}×`
      this.tmapCenterBtnEl.blur()
      renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
    }
    this.tmapZoomResetBtnEl.onclick = () => {
      this.mapView.zoom = 1.0
      this.mapView.centerX = 0
      this.mapView.centerZ = 0
      clampTacticalMapView(g, this.mapView)
      this.tmapZoomResetBtnEl.textContent = `${this.mapView.zoom.toFixed(1)}×`
      this.tmapZoomResetBtnEl.blur()
      renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
    }
    this.tmapSaveBtnEl.onclick = () => {
      const ok = g.saveOpenWorld()
      g.say(ok ? 'OPEN-WORLD SANDBOX SAVED TO LOCAL STORAGE' : 'UNABLE TO SAVE WORLD', 2.0)
      this.tmapSaveBtnEl.blur()
      this.prepare()
    }
    this.tmapLoadBtnEl.onclick = () => {
      const ok = g.loadOpenWorld()
      if (!ok) g.say('NO OPEN-WORLD SAVE FOUND', 2.0)
      this.tmapLoadBtnEl.blur()
      this.prepare()
      this.refreshOpenWorldInspector(true)
      renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
    }

    // Pan & Zoom handlers for the Sector 06 Open-World Strategic Map
    this.tacticalMapCanvasEl.addEventListener(
      'wheel',
      (e) => {
        if (!g.tacticalMapOpen || !g.sector.openWorld) return
        e.preventDefault()
        const factor = e.deltaY < 0 ? 1.22 : 1 / 1.22
        const prevZoom = this.mapView.zoom
        const nextZoom = Math.max(1.0, Math.min(4.5, prevZoom * factor))
        if (Math.abs(nextZoom - prevZoom) > 0.001) {
          const pt = mapClientToWorld(this.tacticalMapCanvasEl, g, e.clientX, e.clientY, this.mapView)
          if (pt && nextZoom > prevZoom) {
            this.mapView.centerX += (pt.worldX - this.mapView.centerX) * 0.25
            this.mapView.centerZ += (pt.worldZ - this.mapView.centerZ) * 0.25
          }
          this.mapView.zoom = nextZoom
          clampTacticalMapView(g, this.mapView)
          this.tmapZoomResetBtnEl.textContent = `${this.mapView.zoom.toFixed(1)}×`
          renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
        }
      },
      { passive: false },
    )
    this.tacticalMapCanvasEl.onmousedown = (e) => {
      if (e.button !== 0) return
      this.mapDragged = false
      if (!g.tacticalMapOpen || !g.sector.openWorld || this.mapView.zoom <= 1.01) return
      this.mapDragging = true
      this.mapDragLastX = e.clientX
      this.mapDragLastY = e.clientY
    }
    window.addEventListener('mouseup', (e) => {
      if (!this.mapDragging || e.button !== 0) return
      this.mapDragging = false
      if (e.target !== this.tacticalMapCanvasEl) this.mapDragged = false
    })
    window.addEventListener('blur', () => {
      this.mapDragging = false
      this.mapDragged = false
    })
    this.tacticalMapCanvasEl.onmousemove = (e) => {
      if (!g.tacticalMapOpen) return
      if (this.mapDragging && (e.buttons & 1) === 0) {
        this.mapDragging = false
        this.mapDragged = false
      }
      if (this.mapDragging && g.sector.openWorld && this.mapView.zoom > 1.01) {
        const dx = e.clientX - this.mapDragLastX
        const dy = e.clientY - this.mapDragLastY
        if (Math.hypot(dx, dy) > 2) {
          this.mapDragged = true
          const d = mapDragDeltaToWorld(this.tacticalMapCanvasEl, g, dx, dy, this.mapView)
          this.mapView.centerX += d.dwx
          this.mapView.centerZ += d.dwz
          clampTacticalMapView(g, this.mapView)
          this.mapDragLastX = e.clientX
          this.mapDragLastY = e.clientY
          renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
          return
        }
      }
      const prevHover = this.hoveredMapId
      const hit = hitTestTacticalMap(this.tacticalMapCanvasEl, g, e.clientX, e.clientY, this.mapView)
      const nextId = hit?.kind === 'base' ? hit.baseId : hit?.kind === 'fob' ? hit.id : null
      this.hoveredMapId = nextId
      const nextCursor = hit ? 'pointer' : 'default'
      if (nextCursor !== this.lastTmapCursor) {
        this.tacticalMapCanvasEl.style.cursor = this.lastTmapCursor = nextCursor
      }
      let hint = g.sector.openWorld ? OPEN_WORLD_TMAP_HINT : DEFAULT_TMAP_HINT
      if (hit?.kind === 'fob') {
        hint = `CLICK TO ${g.sector.openWorld ? 'ORBITAL REDEPLOY' : 'FAST-TRAVEL'} → ${hit.label}`
      } else if (hit?.kind === 'base') {
        if (g.sector.openWorld) {
          hint = `CLICK TO SELECT ${hit.label} (INSPECT / REPAIR / REDEPLOY / DIRECTOR) · RMB: DEFEND`
        } else if (hit.status === 'captured' || hit.status === 'contested') {
          hint = `LMB: FAST-TRAVEL → ${hit.label}  ·  RMB: SEND ARMY TO DEFEND`
        } else if (hit.status === 'destroyed') {
          hint = `${hit.label} DESTROYED  ·  CLICK TO PING SQUAD MOVE`
        } else {
          hint = `CLICK TO ORDER ARMY ASSAULT → ${hit.label}`
        }
      }
      if (hint !== this.lastTmapHint) {
        this.tmapHintEl.textContent = this.lastTmapHint = hint
      }
      if (nextId !== prevHover) {
        renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
      }
    }
    this.tacticalMapCanvasEl.onmouseleave = () => {
      const prevHover = this.hoveredMapId
      this.resetTmapHover()
      if (prevHover !== null && g.tacticalMapOpen) {
        renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
      }
    }
    const clearMapModes = () => {
      this.mapDropMode = false
      this.mapSlingMode = false
      this.mapBeaconMode = false
      this.tmapDropModeBtnEl.classList.remove('dropArmed')
      this.tmapDropModeBtnEl.textContent = 'Drop Pod LZ'
      this.tmapSlingModeBtnEl.classList.remove('dropArmed')
      this.tmapSlingModeBtnEl.textContent = 'Orbital Sling'
      this.tmapBeaconModeBtnEl.classList.remove('dropArmed')
      this.tmapBeaconModeBtnEl.textContent = 'Rally Beacon'
      this.tacticalMapCanvasEl.style.cursor = ''
    }
    this.tmapJoinFrontBtnEl.onclick = () => {
      if (!g.sector.openWorld) return
      clearMapModes()
      if (g.joinFrontlineBattle()) this.hooks?.onTacticalMapClosed?.()
    }
    this.tmapDropModeBtnEl.onclick = () => {
      if (!g.sector.openWorld) return
      const next = !this.mapDropMode
      clearMapModes()
      this.mapDropMode = next
      this.tmapDropModeBtnEl.classList.toggle('dropArmed', next)
      this.tmapDropModeBtnEl.textContent = next ? 'Drop Pod LZ: ARMED' : 'Drop Pod LZ'
      this.tacticalMapCanvasEl.style.cursor = next ? 'crosshair' : ''
    }
    this.tmapSlingModeBtnEl.onclick = () => {
      if (!g.sector.openWorld) return
      const next = !this.mapSlingMode
      clearMapModes()
      this.mapSlingMode = next
      this.tmapSlingModeBtnEl.classList.toggle('dropArmed', next)
      this.tmapSlingModeBtnEl.textContent = next ? 'Orbital Sling: ARMED' : 'Orbital Sling'
      this.tacticalMapCanvasEl.style.cursor = next ? 'crosshair' : ''
    }
    this.tmapBeaconModeBtnEl.onclick = () => {
      if (!g.sector.openWorld) return
      const next = !this.mapBeaconMode
      clearMapModes()
      this.mapBeaconMode = next
      this.tmapBeaconModeBtnEl.classList.toggle('dropArmed', next)
      this.tmapBeaconModeBtnEl.textContent = next ? 'Rally Beacon: ARMED' : 'Rally Beacon'
      this.tacticalMapCanvasEl.style.cursor = next ? 'crosshair' : ''
    }
    this.tacticalMapCanvasEl.onclick = (e) => {
      if (!g.tacticalMapOpen) return
      if (this.mapDragged) {
        this.mapDragged = false
        return
      }
      if (g.sector.openWorld && this.mapSlingMode) {
        const pt = mapClientToWorld(this.tacticalMapCanvasEl, g, e.clientX, e.clientY, this.mapView)
        if (pt) {
          g.orbitalSlingArmy(new V(pt.worldX, g.nav.elevationAt(pt.worldX, pt.worldZ), pt.worldZ))
          clearMapModes()
          renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
        }
        return
      }
      if (g.sector.openWorld && this.mapBeaconMode) {
        const pt = mapClientToWorld(this.tacticalMapCanvasEl, g, e.clientX, e.clientY, this.mapView)
        if (pt) {
          g.deployForwardRallyBeacon(pt.worldX, pt.worldZ)
          clearMapModes()
          renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
        }
        return
      }
      if (g.sector.openWorld && (this.mapDropMode || e.shiftKey)) {
        const pt = mapClientToWorld(this.tacticalMapCanvasEl, g, e.clientX, e.clientY, this.mapView)
        if (pt) {
          const hit = hitTestTacticalMap(this.tacticalMapCanvasEl, g, e.clientX, e.clientY, this.mapView)
          const ok =
            hit?.kind === 'fob'
              ? g.orbitalDropToBase(hit.id)
              : hit?.kind === 'base'
                ? g.orbitalDropToBase(hit.baseId)
                : g.redeployToPoint(pt.worldX, pt.worldZ, g.yaw, 'ORBITAL DROP LZ', false, false, { forcePod: true })
          if (ok) {
            clearMapModes()
            this.hooks?.onTacticalMapClosed?.()
          }
        }
        return
      }
      const hit = hitTestTacticalMap(this.tacticalMapCanvasEl, g, e.clientX, e.clientY, this.mapView)
      if (!hit) return
      if (hit.kind === 'fob') {
        if (g.fastTravelTo(hit.id)) this.hooks?.onTacticalMapClosed?.()
      } else if (hit.kind === 'base') {
        if (g.sector.openWorld) {
          g.selectedMapBaseId = hit.baseId
          this.refreshOpenWorldInspector(true)
          renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
          return
        }
        if (hit.status === 'captured' || hit.status === 'contested') {
          if (g.fastTravelTo(hit.baseId)) this.hooks?.onTacticalMapClosed?.()
        } else {
          g.orderArmyToBase(hit.baseId, 'assault')
          renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
        }
      } else {
        g.issueSquadPing(new V(hit.worldX, g.nav.elevationAt(hit.worldX, hit.worldZ), hit.worldZ))
        renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
      }
    }
    this.tacticalMapCanvasEl.oncontextmenu = (e) => {
      e.preventDefault()
      if (!g.tacticalMapOpen) return
      const hit = hitTestTacticalMap(this.tacticalMapCanvasEl, g, e.clientX, e.clientY, this.mapView)
      if (hit?.kind === 'base') {
        g.orderArmyToBase(hit.baseId, 'defend')
        renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
      } else if (hit?.kind === 'point' && g.sector.openWorld) {
        g.issueSquadPing(new V(hit.worldX, g.nav.elevationAt(hit.worldX, hit.worldZ), hit.worldZ))
        renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
      }
    }

    // Sector 06 Base Inspector & Sandbox Director button bindings
    const runWithSelected = (fn: (id: string) => void) => {
      const bid = g.selectedMapBaseId
      if (!bid) return
      fn(bid)
      this.refreshOpenWorldInspector(true)
      renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
    }
    this.tiAssaultEl.onclick = () => runWithSelected((id) => g.orderArmyToBase(id, 'assault'))
    this.tiDefendEl.onclick = () => runWithSelected((id) => g.orderArmyToBase(id, 'defend'))
    this.tiStageAssaultEl.onclick = () => runWithSelected((id) => g.stageAssaultOnBase(id))
    this.tiSlingArmyEl.onclick = () =>
      runWithSelected((id) => {
        const b = g.territory.getBase(id)
        if (b) g.orbitalSlingArmy(b.spec.center)
      })
    this.tiRedeployEl.onclick = () => {
      const bid = g.selectedMapBaseId
      if (bid && g.orbitalDropToBase(bid)) this.hooks?.onTacticalMapClosed?.()
    }
    this.tiInstantWarpEl.onclick = () => {
      const bid = g.selectedMapBaseId
      if (bid && g.fastTravelTo(bid, true)) this.hooks?.onTacticalMapClosed?.()
    }
    this.tiRepairEl.onclick = () => runWithSelected((id) => g.startBaseRepair(id))
    this.tiDirRepairEl.onclick = () => runWithSelected((id) => g.runDirectorAction(id, 'repair'))
    this.tiDirFlipAegisEl.onclick = () => runWithSelected((id) => g.runDirectorAction(id, 'flip_friendly'))
    this.tiDirFlipSyndEl.onclick = () => runWithSelected((id) => g.runDirectorAction(id, 'flip_hostile'))
    this.tiDirRaidEl.onclick = () => runWithSelected((id) => g.runDirectorAction(id, 'raid'))
    this.tiDirCraterJdamEl.onclick = () => runWithSelected((id) => g.runDirectorAction(id, 'crater_jdam'))
    this.tiDirCraterNovaEl.onclick = () => runWithSelected((id) => g.runDirectorAction(id, 'crater_nova'))
    this.tiDirPatrolEl.onclick = () => runWithSelected((id) => g.runDirectorAction(id, 'spawn_patrol'))
    this.tiDirConvoyEl.onclick = () => {
      g.spawnCorridorConvoy()
      renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
    }
    this.tiDirCrucibleEl.onclick = () => {
      g.spawnCrucibleDrop()
      renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
    }
    this.tiDirDistressEl.onclick = () => {
      g.spawnDistressFlare()
      renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
    }

    // Sector 06 Open-World Sandbox settings bindings in Command Center
    selectEl('patrolDensity').onchange = () => {
      s.patrolDensity = selectEl('patrolDensity').value as OpenWorldPatrolDensity
      this.refreshModifiedIndicators()
    }
    selectEl('syndicateAggression').onchange = () => {
      s.syndicateAggression = selectEl('syndicateAggression').value as OpenWorldAggression
      this.refreshModifiedIndicators()
    }
    selectEl('corridorEvents').onchange = () => {
      s.corridorEvents = selectEl('corridorEvents').value as OpenWorldCorridorEvents
      this.refreshModifiedIndicators()
    }
    selectEl('redeployStyle').onchange = () => {
      s.redeployStyle = selectEl('redeployStyle').value as OpenWorldRedeployStyle
      this.refreshModifiedIndicators()
    }
    input('freeSandboxRepairs').onchange = () => {
      s.freeSandboxRepairs = input('freeSandboxRepairs').checked
      this.refreshModifiedIndicators()
    }
    input('superMobility').onchange = () => {
      s.superMobility = input('superMobility').checked
      this.refreshModifiedIndicators()
    }
    input('overdriveMult').oninput = () => {
      s.overdriveMult = +input('overdriveMult').value
      setRangeFill(input('overdriveMult'))
      text('overdriveMultOut', formatMult(s.overdriveMult))
      this.refreshModifiedIndicators()
    }
    el('overdriveMultOut').onclick = (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (!isSettingModified(s, 'overdriveMult')) return
      s.overdriveMult = defaults.overdriveMult
      this.prepare()
    }
    el('owSaveBtn').onclick = () => {
      const ok = g.saveOpenWorld()
      this.prepare()
      text('owSaveBtn', ok ? 'Saved ✓' : 'Save failed')
    }
    el('owLoadBtn').onclick = () => {
      const ok = g.loadOpenWorld()
      this.prepare()
      text('owLoadBtn', ok ? 'Loaded ✓' : 'No save')
    }
    el('owClearSaveBtn').onclick = () => {
      g.resetOpenWorldSave()
      this.prepare()
      text('owClearSaveBtn', 'Save cleared ✓')
    }
    const reinSizeInput = input('reinforcementSize')
    reinSizeInput.oninput = () => {
      g.setReinforcementSize(+reinSizeInput.value)
      setRangeFill(reinSizeInput)
      text('reinforcementSizeOut', s.reinforcementSize)
      this.refreshModifiedIndicators()
    }
    el('reinforcementSizeOut').onclick = (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (!isSettingModified(s, 'reinforcementSize')) return
      g.setReinforcementSize(defaults.reinforcementSize)
      this.prepare()
    }
    selectEl('friendlyResilience').onchange = () => {
      g.setFriendlyResilience(selectEl('friendlyResilience').value as FriendlyResilience)
      this.refreshModifiedIndicators()
    }
    selectEl('enemyReinforcements').onchange = () => {
      s.enemyReinforcements = selectEl('enemyReinforcements').value as EnemyReinforcementMode
      this.refreshModifiedIndicators()
    }
    el('callQrf').onclick = () => {
      const ok = g.callEnemyQrf()
      text('callQrf', ok ? 'QRF Inbound ✓' : 'Call Enemy QRF')
    }
    selectEl('grenadeSupply').onchange = () => {
      g.setGrenadeSupply(selectEl('grenadeSupply').value as GrenadeSupplyMode)
      this.refreshModifiedIndicators()
    }
    selectEl('novaDelivery').onchange = () => {
      g.setNovaDelivery(selectEl('novaDelivery').value as NovaDeliveryMode)
      this.refreshModifiedIndicators()
    }
    selectEl('vitalOverlay').onchange = () => {
      s.vitalOverlay = selectEl('vitalOverlay').value as VitalOverlayMode
      this.refreshModifiedIndicators()
    }
    selectEl('view').onchange = () => {
      s.third = !!selectEl('view').selectedIndex
      this.refreshModifiedIndicators()
    }
    selectEl('crouchMode').onchange = () => {
      g.setCrouchMode(selectEl('crouchMode').value as CrouchMode)
      this.refreshModifiedIndicators()
    }
    selectEl('objectiveHud').onchange = () => {
      g.setObjectiveHud(selectEl('objectiveHud').value as ObjectiveHudMode, false)
      this.refreshModifiedIndicators()
    }
    selectEl('unitMarkers').onchange = () => {
      s.unitMarkers = selectEl('unitMarkers').value as UnitMarkerMode
      this.refreshModifiedIndicators()
      if (this.qdOpen) this.renderQuickDrawerBody()
    }
    selectEl('quality').onchange = () => {
      s.quality = +selectEl('quality').value
      this.refreshModifiedIndicators()
      resize()
    }
    el('reset').onclick = () => {
      g.reset()
      this.prepare()
      text('reset', g.isMissionMode ? 'Mission restarted ✓' : 'Range reset ✓')
    }
    el('add').onclick = () => {
      text('add', g.addBot() ? `Soldiers: ${g.bots.length}` : 'Range full')
      g.sync()
      this.syncOverviewStats()
    }
    el('defaults').onclick = () => {
      const squadChanged = s.squad !== defaults.squad
      if (s.hostile !== defaults.hostile) g.toggleHostile(defaults.hostile)
      Object.assign(s, defaults)
      g.fx.audio.volume = s.volume
      if (g.isMissionMode) s.respawn = false
      g.setGrenadeSupply(defaults.grenadeSupply)
      g.setNovaDelivery(defaults.novaDelivery)
      g.setReinforcementSize(defaults.reinforcementSize)
      g.setFriendlyResilience(defaults.friendlyResilience)
      g.setAILevel(defaults.aiLevel)
      g.setThreatTier(defaults.threatTier)
      g.setDebugOverlay(defaults.debugOverlay)
      g.setCrouchMode(defaults.crouchMode)
      if (squadChanged) g.rebuildSquad(defaults.squad)
      g.setArchetype(defaults.archetype, true)
      this.prepare()
      this.prepareLevelMenu()
      resize()
    }
    this.prepare()
  }

  private initCommandCenterChrome() {
    const g = this.g
    const s = g.settings

    // Navigation buttons & panes
    const navEls = document.querySelectorAll<HTMLButtonElement>('#ccNav .ccNavBtn[data-tab]')
    for (let i = 0; i < navEls.length; i++) {
      const btn = navEls[i]
      const tab = btn.dataset.tab as CommandTab
      this.navButtons.set(tab, btn)
      btn.onclick = () => {
        this.clearSearch()
        this.setActiveTab(tab)
      }
    }
    const paneEls = document.querySelectorAll<HTMLElement>('#ccMain .ccPane[data-pane]')
    for (let i = 0; i < paneEls.length; i++) {
      const pane = paneEls[i]
      this.panes.set(pane.dataset.pane as CommandTab, pane)
    }
    this.ccDevSwitchEl = document.querySelector<HTMLElement>('.ccDevSwitch')
    this.settingRows = Array.from(this.ccMainEl.querySelectorAll<HTMLElement>('[data-setting]')).map((row) => ({
      el: row,
      key: row.dataset.setting as keyof SandboxSettings,
    }))
    this.tabBadges = []
    for (const [tab, keys] of Object.entries(TAB_SETTINGS_MAP) as [
      CommandTab,
      readonly (keyof SandboxSettings)[],
    ][]) {
      const badge = document.querySelector<HTMLElement>(`.ccTabBadge[data-badge="${tab}"]`)
      if (badge) this.tabBadges.push({ el: badge, keys })
    }

    // Search filter across all settings
    this.ccSearchEl.oninput = () => this.applySearch(this.ccSearchEl.value)
    this.ccSearchClearEl.onclick = () => {
      this.clearSearch()
      this.ccSearchEl.focus()
    }
    el('ccSearchReset').onclick = () => this.clearSearch()

    // Quick-Action Bar buttons
    el('ccActCombat').onclick = () => {
      g.toggleHostile()
      this.prepare()
    }
    el('ccActGod').onclick = () => {
      s.god = !s.god
      this.prepare()
    }
    el('ccActInfAmmo').onclick = () => {
      s.infiniteAmmo = !s.infiniteAmmo
      this.prepare()
    }
    el('ccActHeal').onclick = () => {
      g.healAndResupply()
      this.syncOverviewStats()
      text('ccActHeal', 'Resupplied ✓')
    }
    el('ccActPods').onclick = () => {
      const ok = g.callFriendlyReinforcements()
      this.syncOverviewStats()
      text('ccActPods', ok ? 'Pods Inbound ✓' : '+Drop Pods')
    }
    el('ccActCorpses').onclick = () => {
      g.clearBattlefieldCorpses()
      this.syncOverviewStats()
      text('ccActCorpses', 'Corpses Cleared ✓')
    }
    el('ccActCraters').onclick = () => {
      g.clearBattlefieldCraters()
      this.syncOverviewStats()
      text('ccActCraters', 'Craters Cleared ✓')
    }
    el('ccBtnClearCorpses').onclick = () => {
      g.clearBattlefieldCorpses()
      this.syncOverviewStats()
    }
    el('ccBtnClearCraters').onclick = () => {
      g.clearBattlefieldCraters()
      this.syncOverviewStats()
    }

    // Overview hero & cross-navigation buttons
    el('ccHeroSectors').onclick = () => this.setActiveTab('sectors')
    el('ccHeroMap').onclick = () => this.hooks?.onOpenMapFromMenu?.()
    el('ccHeroDrawer').onclick = () => this.hooks?.onToggleQuickDrawer?.()
    el('ccOpenLiveDrawer').onclick = () => this.hooks?.onToggleQuickDrawer?.()
    el('ccGoPresets').onclick = () => this.setActiveTab('presets')
    el('ccOpenMapFromWorld').onclick = () => this.hooks?.onOpenMapFromMenu?.()
    el('ccDeployOpenWorld').onclick = () => this.hooks?.selectLevel?.('openworld', false)
    el('ccAddSup250').onclick = () => {
      if (g.grantWarSupplies(250)) this.prepare()
    }
    el('ccAddSup1000').onclick = () => {
      if (g.grantWarSupplies(1000)) this.prepare()
    }

    // Per-card reset buttons
    const resetBtns = document.querySelectorAll<HTMLButtonElement>('[data-reset-group]')
    for (let i = 0; i < resetBtns.length; i++) {
      const btn = resetBtns[i]
      const groupKey = btn.dataset.resetGroup!
      btn.onclick = () => {
        const keys = RESET_GROUPS[groupKey]
        if (!keys) return
        const patch: Partial<SandboxSettings> = {}
        for (const k of keys) {
          ;(patch as Record<string, unknown>)[k] = defaults[k]
        }
        g.applySettingsPatch(patch, this.onQualityResize)
        this.prepare()
        this.prepareLevelMenu()
      }
    }

    // Visual Soldier Class Cards (Overview)
    const archWrap = el('ccArchCards')
    archWrap.innerHTML = ''
    for (const id of archetypeOrder) {
      const a = archetypes[id]
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'ccArchCard'
      btn.dataset.arch = id
      btn.style.setProperty('--card-accent', a.accentHex)
      const armorPct = Math.round((a.maxArmor / 100) * 100)
      const speedPct = Math.round(((a.speedMult - 0.75) / 0.5) * 100)
      const btPct = Math.round((a.btMaxFocus / 130) * 100)
      btn.innerHTML = `
        <div class="ccArchTop">
          <span class="ccArchName">${a.name}</span>
          <span class="ccArchTag">${a.tag}</span>
        </div>
        <div class="ccArchMeters">
          <div class="ccArchMeterRow"><span>ARMOR</span><div class="ccArchTrack"><i style="width:${armorPct}%"></i></div></div>
          <div class="ccArchMeterRow"><span>SPEED</span><div class="ccArchTrack"><i style="width:${Math.max(20, Math.min(100, speedPct))}%"></i></div></div>
          <div class="ccArchMeterRow"><span>FOCUS</span><div class="ccArchTrack"><i style="width:${btPct}%"></i></div></div>
        </div>
      `
      btn.onclick = () => {
        g.setArchetype(id, true)
        this.prepare()
      }
      archWrap.append(btn)
      this.archCards.set(id, btn)
    }

    // Armor Accent Swatches
    const swWrap = el('ccTintSwatches')
    swWrap.innerHTML = ''
    this.tintSwatches = []
    for (const hex of TINT_SWATCHES) {
      const sw = document.createElement('button')
      sw.type = 'button'
      sw.className = 'ccSwatch'
      sw.style.background = hex
      sw.dataset.hex = hex
      sw.title = hex
      sw.onclick = () => {
        s.tint = hex
        input('tint').value = hex
        this.syncTintSwatches()
        this.refreshModifiedIndicators()
      }
      swWrap.append(sw)
      this.tintSwatches.push(sw)
    }

    // Build Curated Playstyle Presets (Overview strip + Full Presets tab)
    const quickStrip = el('ccQuickPresets')
    const fullGrid = el('ccPresetGrid')
    quickStrip.innerHTML = ''
    fullGrid.innerHTML = ''
    const applyPreset = (patch: Partial<SandboxSettings>, label: string) => {
      g.applySettingsPatch(patch, this.onQualityResize)
      this.prepare()
      this.prepareLevelMenu()
      g.say(`PRESET APPLIED  /  ${label.toUpperCase()}`, 1.8)
    }
    for (const p of BUILTIN_PRESETS) {
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.className = 'ccPresetChip'
      chip.dataset.preset = p.id
      chip.style.setProperty('--preset-accent', p.accent)
      chip.innerHTML = `<span>${p.name}</span><em>${p.badge}</em>`
      chip.title = p.summary
      chip.onclick = () => applyPreset(p.patch, p.name)
      quickStrip.append(chip)

      const card = document.createElement('div')
      card.className = 'ccPresetCard'
      card.dataset.preset = p.id
      card.style.setProperty('--preset-accent', p.accent)
      card.innerHTML = `
        <div class="ccPresetCardHead">
          <strong>${p.name}</strong>
          <span>${p.badge}</span>
        </div>
        <p>${p.summary}</p>
        <div class="ccPresetTags">${p.tags.map((t) => `<span>${t}</span>`).join('')}</div>
        <button type="button" class="ccPresetApply">Apply Preset</button>
      `
      card.querySelector<HTMLButtonElement>('.ccPresetApply')!.onclick = () => applyPreset(p.patch, p.name)
      fullGrid.append(card)
    }

    // Custom Profiles Save / Load / Delete
    const profNameEl = input('ccProfileName')
    el('ccProfileSave').onclick = () => {
      const rawName = profNameEl.value.trim() || `Profile ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      const saved = saveCustomProfile(rawName, s)
      if (saved) {
        profNameEl.value = ''
        this.renderCustomProfiles()
        g.say(`PROFILE SAVED  /  ${saved.name.toUpperCase()}`, 1.6)
      }
    }

    // Config JSON Export / Import
    const jsonArea = el<HTMLTextAreaElement>('ccJsonArea')
    const jsonStatus = el('ccJsonStatus')
    const setJsonStatus = (msg: string, cls: '' | 'ok' | 'err' = '') => {
      jsonStatus.textContent = msg
      jsonStatus.className = cls ? `ccJsonStatus ${cls}` : 'ccJsonStatus'
    }
    const copyConfig = (overridesOnly: boolean) => {
      const txt = serializeSettingsJson(s, overridesOnly)
      jsonArea.value = txt
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(txt).then(
          () => setJsonStatus(overridesOnly ? 'Copied overrides JSON to clipboard ✓' : 'Copied full JSON to clipboard ✓', 'ok'),
          () => setJsonStatus('Loaded JSON into box below (copy manually)', 'ok'),
        )
      } else {
        setJsonStatus('Loaded JSON into box below', 'ok')
      }
    }
    el('ccJsonCopyDiff').onclick = () => copyConfig(true)
    el('ccJsonCopyFull').onclick = () => copyConfig(false)
    el('ccJsonLoadCurrent').onclick = () => {
      jsonArea.value = serializeSettingsJson(s, true)
      const diffCount = Object.keys(diffSettingsFromDefaults(s)).length
      setJsonStatus(diffCount > 0 ? `Showing ${diffCount} modified override(s)` : 'All settings at defaults', 'ok')
    }
    el('ccJsonImportBtn').onclick = () => {
      const parsed = parseTuningJson(jsonArea.value)
      if (!parsed.ok) {
        setJsonStatus(`Import error: ${parsed.error}`, 'err')
        return
      }
      g.applySettingsPatch(parsed.patch, this.onQualityResize)
      this.prepare()
      this.prepareLevelMenu()
      setJsonStatus(`Applied ${parsed.count} tuning setting(s) ✓`, 'ok')
      g.say(`CONFIG JSON APPLIED  /  ${parsed.count} SETTINGS`, 1.8)
    }

    this.renderCustomProfiles()
  }

  private renderCustomProfiles() {
    const list = el('ccProfileList')
    const profiles = loadCustomProfiles()
    list.replaceChildren()
    if (profiles.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'ccCardSub'
      empty.append('No custom profiles saved yet. Tune your sliders and click ')
      const b = document.createElement('b')
      b.textContent = 'Save Snapshot'
      empty.append(b, '.')
      list.append(empty)
      return
    }
    for (const p of profiles) {
      const item = document.createElement('div')
      item.className = 'ccProfileItem'
      const d = new Date(p.savedAt)
      const stamp = Number.isFinite(d.getTime()) ? d.toLocaleDateString() : ''
      const archName = p.settings.archetype ? archetypes[p.settings.archetype].name : 'Custom'

      const info = document.createElement('div')
      const titleEl = document.createElement('strong')
      titleEl.textContent = p.name
      const metaEl = document.createElement('small')
      metaEl.textContent = `${archName}${stamp ? ` · ${stamp}` : ''}`
      info.append(titleEl, metaEl)

      const btns = document.createElement('div')
      btns.className = 'ccProfileBtns'
      const applyBtn = document.createElement('button')
      applyBtn.type = 'button'
      applyBtn.className = 'apply'
      applyBtn.textContent = 'Apply'
      applyBtn.onclick = () => {
        this.g.applySettingsPatch(p.settings, this.onQualityResize)
        this.prepare()
        this.prepareLevelMenu()
        this.g.say(`PROFILE LOADED  /  ${p.name.toUpperCase()}`, 1.6)
      }
      const delBtn = document.createElement('button')
      delBtn.type = 'button'
      delBtn.className = 'del'
      delBtn.textContent = 'Delete'
      delBtn.onclick = () => {
        deleteCustomProfile(p.id)
        this.renderCustomProfiles()
      }
      btns.append(applyBtn, delBtn)

      item.append(info, btns)
      list.append(item)
    }
  }

  private initQuickDrawer() {
    const g = this.g
    const s = g.settings

    el('qdClose').onclick = () => this.hooks?.onCloseQuickDrawer?.()
    el('qdOpenFull').onclick = () => this.hooks?.onOpenFullFromDrawer?.()
    el('qdPin').onclick = () => {
      this.qdPinned = !this.qdPinned
      this.hooks?.onPinQuickDrawer?.(this.qdPinned)
      this.syncQuickDrawerHeader()
    }
    el('qdCombat').onclick = () => {
      g.toggleHostile()
      this.syncQuickDrawerHeader()
      this.prepare()
    }
    el('qdGod').onclick = () => {
      s.god = !s.god
      this.syncQuickDrawerHeader()
      this.prepare()
    }
    el('qdInfAmmo').onclick = () => {
      s.infiniteAmmo = !s.infiniteAmmo
      this.syncQuickDrawerHeader()
      this.prepare()
    }
    el('qdDebug').onclick = () => {
      g.setDebugOverlay(!s.debugOverlay)
      this.syncQuickDrawerHeader()
      this.prepare()
    }
    el('qdHeal').onclick = () => g.healAndResupply()
    el('qdPods').onclick = () => g.callFriendlyReinforcements()
    el('qdQrf').onclick = () => g.callEnemyQrf()
    el('qdCorpses').onclick = () => g.clearBattlefieldCorpses()
    el('qdCraters').onclick = () => g.clearBattlefieldCraters()
    el('qdExtraAction').onclick = () => {
      if (g.territory.active) {
        g.grantWarSupplies(500)
      } else if (!g.isMissionMode) {
        g.addBot()
        g.sync()
      } else {
        g.reset()
      }
      this.syncQuickDrawerHeader()
    }

    const qdTabEls = document.querySelectorAll<HTMLButtonElement>('#qdTabs .qdTab[data-qdtab]')
    for (let i = 0; i < qdTabEls.length; i++) {
      const btn = qdTabEls[i]
      btn.onclick = () => {
        this.activeQdTab = btn.dataset.qdtab as QuickDrawerTab
        for (let k = 0; k < qdTabEls.length; k++) {
          qdTabEls[k].classList.toggle('active', qdTabEls[k] === btn)
        }
        this.renderQuickDrawerBody()
      }
    }
  }

  setQuickDrawerState(open: boolean, pinned: boolean, passthrough: boolean) {
    this.qdOpen = open
    this.qdPinned = pinned
    this.qdPassthrough = passthrough
    this.quickDrawerEl.hidden = !open
    this.quickDrawerEl.classList.toggle('passthrough', passthrough)
    el('game').classList.toggle('qd-open', open)
    this.tuneToggleEl.classList.toggle('open', open)
    if (open) {
      this.syncQuickDrawerHeader()
      this.renderQuickDrawerBody()
    }
  }

  private syncQuickDrawerHeader() {
    const g = this.g
    const s = g.settings
    const pinBtn = el('qdPin')
    pinBtn.textContent = this.qdPinned ? 'PINNED' : 'AUTO'
    pinBtn.classList.toggle('pinned', this.qdPinned)

    const cBtn = el('qdCombat')
    cBtn.textContent = s.hostile ? 'ENGAGING' : 'PASSIVE'
    cBtn.className = s.hostile ? 'qdPill live' : 'qdPill'
    el('qdGod').className = s.god ? 'qdPill on' : 'qdPill'
    el('qdInfAmmo').className = s.infiniteAmmo ? 'qdPill on' : 'qdPill'
    el('qdDebug').className = s.debugOverlay ? 'qdPill on' : 'qdPill'

    const extraBtn = el('qdExtraAction')
    extraBtn.textContent = g.territory.active ? '+500 OM' : !g.isMissionMode ? '+Soldier' : 'Restart'
    this.qdHintEl.textContent = this.qdPassthrough ? 'PINNED · [F1] EDIT' : 'CLICK CANVAS TO TEST'
  }

  private renderQuickDrawerBody() {
    const g = this.g
    const s = g.settings
    const body = this.qdBodyEl
    body.innerHTML = ''

    const addSlider = (id: NumericSettingKey) => {
      const def = SLIDER_BY_ID.get(id)
      if (!def) return
      const row = document.createElement('label')
      row.className = 'qdRow'
      const curVal = def.stepped === 'corpseDuration' ? corpseDurationStepIndex(s.corpseDuration) : s[id]
      row.innerHTML = `<span>${def.title}</span><input type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${curVal}"><output>${formatSliderValue(id, s[id])}</output>`
      const rng = row.querySelector<HTMLInputElement>('input')!
      const out = row.querySelector<HTMLOutputElement>('output')!
      setRangeFill(rng)
      rng.oninput = () => {
        let menuVal = rng.value
        if (def.stepped === 'corpseDuration') {
          const idx = Math.max(0, Math.min(CORPSE_DURATION_STEPS.length - 1, Math.round(+rng.value)))
          s.corpseDuration = CORPSE_DURATION_STEPS[idx]
          menuVal = String(idx)
        } else {
          ;(s as Record<string, unknown>)[id] = +rng.value
          if (id === 'volume') g.fx.audio.volume = s.volume
        }
        setRangeFill(rng)
        const formatted = formatSliderValue(id, s[id])
        out.textContent = formatted
        const menuInp = input(id)
        menuInp.value = menuVal
        setRangeFill(menuInp)
        text(`${id}Out`, formatted)
        this.refreshModifiedIndicators()
      }
      body.append(row)
    }

    if (this.activeQdTab === 'playstyle') {
      const lblA = document.createElement('div')
      lblA.className = 'qdSectionLabel'
      lblA.textContent = 'SOLDIER CLASS'
      body.append(lblA)
      const archGrid = document.createElement('div')
      archGrid.className = 'qdMiniPills'
      for (const id of archetypeOrder) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = s.archetype === id ? 'qdMiniPill active' : 'qdMiniPill'
        b.textContent = archetypes[id].name
        b.onclick = () => {
          g.setArchetype(id, true)
          this.prepare()
          this.renderQuickDrawerBody()
        }
        archGrid.append(b)
      }
      body.append(archGrid)

      const lblP = document.createElement('div')
      lblP.className = 'qdSectionLabel'
      lblP.textContent = 'PLAYSTYLE PRESETS'
      body.append(lblP)
      const pGrid = document.createElement('div')
      pGrid.className = 'qdMiniPills'
      for (const p of BUILTIN_PRESETS) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'qdMiniPill'
        b.textContent = p.name
        b.title = p.summary
        b.onclick = () => {
          g.applySettingsPatch(p.patch, this.onQualityResize)
          this.prepare()
          this.prepareLevelMenu()
          this.syncQuickDrawerHeader()
          this.renderQuickDrawerBody()
          g.say(`PRESET  /  ${p.name.toUpperCase()}`, 1.5)
        }
        pGrid.append(b)
      }
      body.append(pGrid)

      const lblT = document.createElement('div')
      lblT.className = 'qdSectionLabel'
      lblT.textContent = 'INSTANT WARP / BASE TELEPORT'
      body.append(lblT)
      const warpRow = document.createElement('div')
      warpRow.className = 'qdRow'
      const sel = document.createElement('select')
      sel.style.flex = '1'
      sel.style.maxWidth = 'none'
      const targets = this.collectTeleportTargets()
      for (const t of targets) {
        const opt = document.createElement('option')
        opt.value = t.id
        opt.textContent = `${t.label} (${t.tag})`
        sel.append(opt)
      }
      const goBtn = document.createElement('button')
      goBtn.type = 'button'
      goBtn.className = 'qdActBtn accent'
      goBtn.textContent = 'Warp'
      goBtn.onclick = () => {
        g.devTeleportTo(sel.value, true)
      }
      warpRow.append(sel, goBtn)
      body.append(warpRow)
      return
    }

    if (this.activeQdTab === 'move') {
      addSlider('speed')
      addSlider('sprintMult')
      addSlider('jumpHeight')
      addSlider('gravity')
      addSlider('dash')
      addSlider('dashCooldownMult')
      addSlider('exoFuelMult')
      // Overdrive mult slider
      const odRow = document.createElement('label')
      odRow.className = 'qdRow'
      odRow.innerHTML = `<span>Overdrive boost</span><input type="range" min="1.0" max="2.0" step="0.05" value="${s.overdriveMult}"><output>${formatMult(s.overdriveMult)}</output>`
      const odInp = odRow.querySelector<HTMLInputElement>('input')!
      const odOut = odRow.querySelector<HTMLOutputElement>('output')!
      setRangeFill(odInp)
      odInp.oninput = () => {
        s.overdriveMult = +odInp.value
        setRangeFill(odInp)
        const formatted = formatMult(s.overdriveMult)
        odOut.textContent = formatted
        const menuOd = input('overdriveMult')
        menuOd.value = odInp.value
        setRangeFill(menuOd)
        text('overdriveMultOut', formatted)
        this.refreshModifiedIndicators()
      }
      body.append(odRow)
      addSlider('fov')
      return
    }

    if (this.activeQdTab === 'combat') {
      addSlider('bulletTimeScale')
      addSlider('btDrainMult')
      addSlider('btRechargeMult')
      addSlider('vitalGrace')
      addSlider('playerDamageMult')
      addSlider('recoil')
      addSlider('heBlastRadius')
      addSlider('novaBlastRadius')
      addSlider('airstrikeCooldownMult')
      addSlider('podCooldownSec')
      addSlider('gore')
      return
    }

    if (this.activeQdTab === 'ai') {
      const lblT = document.createElement('div')
      lblT.className = 'qdSectionLabel'
      lblT.textContent = 'OUTPOST THREAT TIER'
      body.append(lblT)
      const tGrid = document.createElement('div')
      tGrid.className = 'qdMiniPills'
      for (const tier of THREAT_ORDER) {
        const b = document.createElement('button')
        b.type = 'button'
        b.className = s.threatTier === tier ? 'qdMiniPill active' : 'qdMiniPill'
        b.textContent = THREAT_PROFILES[tier].shortLabel
        b.onclick = () => {
          g.setThreatTier(tier)
          this.prepare()
          this.prepareLevelMenu()
          this.renderQuickDrawerBody()
        }
        tGrid.append(b)
      }
      body.append(tGrid)

      addSlider('enemyDamage')
      addSlider('enemyFireRate')
      addSlider('enemyShotSpeed')
      addSlider('stealthDetectMult')
      addSlider('friendlyCapOverride')
      return
    }

    // World tab in Quick Drawer
    const addSelectRow = (
      labelText: string,
      options: readonly [string, string][],
      current: string,
      onChange: (val: string) => void,
    ) => {
      const row = document.createElement('label')
      row.className = 'qdRow'
      const span = document.createElement('span')
      span.textContent = labelText
      const sel = document.createElement('select')
      for (const [val, txt] of options) {
        const opt = document.createElement('option')
        opt.value = val
        opt.textContent = txt
        if (val === current) opt.selected = true
        sel.append(opt)
      }
      sel.onchange = () => {
        onChange(sel.value)
        this.prepare()
      }
      row.append(span, sel)
      body.append(row)
    }

    addSelectRow(
      'Patrol density',
      [
        ['off', 'Off'],
        ['low', 'Low'],
        ['standard', 'Standard'],
        ['high', 'High'],
      ],
      s.patrolDensity,
      (v) => (s.patrolDensity = v as OpenWorldPatrolDensity),
    )
    addSelectRow(
      'Aggression',
      [
        ['off', 'Off'],
        ['low', 'Low'],
        ['standard', 'Standard'],
        ['relentless', 'Relentless'],
      ],
      s.syndicateAggression,
      (v) => (s.syndicateAggression = v as OpenWorldAggression),
    )
    addSelectRow(
      'Corridor events',
      [
        ['off', 'Off'],
        ['standard', 'Standard'],
        ['high', 'High'],
      ],
      s.corridorEvents,
      (v) => (s.corridorEvents = v as OpenWorldCorridorEvents),
    )
    addSelectRow(
      'Redeploy style',
      [
        ['pod', 'Drop-Pod'],
        ['instant', 'Instant'],
      ],
      s.redeployStyle,
      (v) => (s.redeployStyle = v as OpenWorldRedeployStyle),
    )
    addSelectRow(
      'Unit markers',
      [
        ['off', 'Off (Clean)'],
        ['minimal', 'Minimal'],
        ['full', 'Full AI Tags'],
      ],
      s.unitMarkers,
      (v) => (s.unitMarkers = v as UnitMarkerMode),
    )
    const freeRow = document.createElement('div')
    freeRow.className = 'qdMiniPills'
    const freeBtn = document.createElement('button')
    freeBtn.type = 'button'
    freeBtn.className = s.freeSandboxRepairs ? 'qdMiniPill active' : 'qdMiniPill'
    freeBtn.textContent = s.freeSandboxRepairs ? 'Free Repairs: ON' : 'Free Repairs: OFF'
    freeBtn.onclick = () => {
      s.freeSandboxRepairs = !s.freeSandboxRepairs
      this.prepare()
      this.renderQuickDrawerBody()
    }
    const mapBtn = document.createElement('button')
    mapBtn.type = 'button'
    mapBtn.className = 'qdMiniPill'
    mapBtn.textContent = 'Director Map [TAB]'
    mapBtn.onclick = () => {
      if (this.hooks?.onOpenMapFromMenu) this.hooks.onOpenMapFromMenu()
      else g.toggleTacticalMap(true)
    }
    freeRow.append(freeBtn, mapBtn)
    body.append(freeRow)

    if (g.isOpenWorldSandbox) {
      const saveRow = document.createElement('div')
      saveRow.className = 'qdMiniPills'
      const sv = document.createElement('button')
      sv.type = 'button'
      sv.className = 'qdMiniPill'
      sv.textContent = 'Save World'
      sv.onclick = () => {
        const ok = g.saveOpenWorld()
        g.say(ok ? 'OPEN WORLD SAVED' : 'SAVE FAILED', 1.6)
      }
      const ld = document.createElement('button')
      ld.type = 'button'
      ld.className = 'qdMiniPill'
      ld.textContent = 'Load World'
      ld.disabled = !hasOpenWorldSave()
      ld.onclick = () => {
        g.loadOpenWorld()
        this.prepare()
      }
      saveRow.append(sv, ld)
      body.append(saveRow)
    } else {
      const depBtn = document.createElement('button')
      depBtn.type = 'button'
      depBtn.className = 'qdActBtn accent'
      depBtn.textContent = 'Deploy Sector 06 (Redrock Expanse)'
      depBtn.onclick = () => {
        this.hooks?.selectLevel?.('openworld', false)
      }
      body.append(depBtn)
    }
  }

  getActiveTab(): CommandTab {
    return this.activeTab
  }

  setActiveTab(tab: CommandTab) {
    const resolved: CommandTab = !this.g.settings.devToolsEnabled && DEV_ONLY_TABS.has(tab) ? 'overview' : tab
    this.activeTab = resolved
    for (const [id, btn] of this.navButtons) {
      btn.classList.toggle('active', id === resolved)
    }
    for (const [id, pane] of this.panes) {
      pane.classList.toggle('active', id === resolved)
    }
    if (resolved === 'sectors') this.prepareLevelMenu()
    if (resolved === 'overview') this.syncOverviewStats()
    if (resolved === 'world') this.syncWorldTab()
    if (resolved === 'presets') this.renderCustomProfiles()
  }

  hasActiveSearch(): boolean {
    return this.ccMainEl.classList.contains('searching') || this.ccSearchEl.value.trim().length > 0
  }

  clearSearch() {
    if (!this.ccSearchEl.value && !this.ccMainEl.classList.contains('searching')) return
    this.ccSearchEl.value = ''
    this.applySearch('')
  }

  private applySearch(rawQuery: string) {
    const q = rawQuery.trim().toLowerCase()
    const searching = q.length > 0
    this.ccMainEl.classList.toggle('searching', searching)
    this.ccSearchClearEl.hidden = !searching
    this.ccSearchBannerEl.hidden = !searching
    this.ccSearchCountEl.hidden = !searching

    const devOn = this.g.settings.devToolsEnabled
    const rows = this.ccMainEl.querySelectorAll<HTMLElement>('[data-search]')
    let totalMatches = 0

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      if (!searching) {
        delete row.dataset.searchMatch
        continue
      }
      const inDevHidden = !devOn && !!row.closest('[data-dev-only="true"]')
      const hay = `${row.dataset.search ?? ''} ${row.textContent ?? ''}`.toLowerCase()
      const matched = !inDevHidden && !row.hidden && hay.includes(q)
      row.dataset.searchMatch = matched ? 'true' : 'false'
      if (matched) totalMatches++
    }

    const cards = this.ccMainEl.querySelectorAll<HTMLElement>('.ccCard')
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i]
      if (!searching) {
        delete card.dataset.searchEmpty
        continue
      }
      const hasMatch = !!card.querySelector('[data-search-match="true"]')
      card.dataset.searchEmpty = hasMatch ? 'false' : 'true'
    }

    for (const [, pane] of this.panes) {
      if (!searching) {
        delete pane.dataset.searchEmpty
        continue
      }
      const hasMatch = !!pane.querySelector('[data-search-match="true"]')
      pane.dataset.searchEmpty = hasMatch ? 'false' : 'true'
    }

    if (searching) {
      this.ccSearchCountEl.textContent = `${totalMatches}`
      this.ccSearchSummaryEl.textContent =
        totalMatches > 0
          ? `Found ${totalMatches} matching control${totalMatches === 1 ? '' : 's'} for "${rawQuery.trim()}"`
          : `No settings matched "${rawQuery.trim()}"`
    }
  }

  private applyDevToolsMode() {
    const devOn = this.g.settings.devToolsEnabled
    input('devToolsEnabled').checked = devOn
    this.menuEl.classList.toggle('player-mode', !devOn)
    this.ccDevSwitchEl?.classList.toggle('off', !devOn)
    this.tuneToggleEl.hidden = !devOn
    this.tuneSepEl.hidden = !devOn
    if (this.lastHelpTuneHintDevOn !== devOn) {
      this.lastHelpTuneHintDevOn = devOn
      this.helpTuneHintEl.innerHTML = devOn
        ? 'Quick-Tune / Sectors <kbd>F1</kbd> <kbd>F2</kbd>'
        : 'Sector / World select <kbd>F2</kbd>'
    }
    if (!devOn && DEV_ONLY_TABS.has(this.activeTab)) {
      this.setActiveTab('overview')
    }
    if (this.ccSearchEl.value.trim()) this.applySearch(this.ccSearchEl.value)
  }

  private syncTintSwatches() {
    const cur = this.g.settings.tint.toLowerCase()
    for (const sw of this.tintSwatches) {
      sw.classList.toggle('active', (sw.dataset.hex ?? '').toLowerCase() === cur)
    }
  }

  private collectTeleportTargets(): { id: string; label: string; tag: string; cls: string }[] {
    const g = this.g
    const list: { id: string; label: string; tag: string; cls: string }[] = [
      { id: 'spawn', label: `${g.sector.title} Spawn`, tag: 'SPAWN', cls: 'friendly' },
    ]
    if (g.sector.fastTravelPoints) {
      for (const ft of g.sector.fastTravelPoints) {
        if (!ft.baseId) {
          list.push({ id: ft.id, label: ft.label, tag: 'FOB', cls: 'friendly' })
        }
      }
    }
    if (g.territory.active) {
      for (const b of g.territory.bases) {
        const cls = b.status === 'captured' || b.status === 'contested' ? 'friendly' : 'hostile'
        list.push({
          id: b.spec.id,
          label: b.spec.name,
          tag: b.status === 'captured' ? 'AEGIS' : b.status === 'destroyed' ? 'RUIN' : `T${b.spec.tier}`,
          cls,
        })
      }
    }
    return list
  }

  private syncWorldTab() {
    const g = this.g
    el('ccDeployOpenWorld').hidden = g.isOpenWorldSandbox
    const hasTerritory = g.territory.active
    text(
      'ccSuppliesVal',
      hasTerritory
        ? g.sector.openWorld
          ? `${g.territory.warSupplies} OM (+${g.sector.openWorld.director.getPerks(g.territory, g.sector.stronghold?.getFriendlyHarvesterRate()).passiveSupplyPerMin}/m)`
          : `${g.territory.warSupplies} OM`
        : 'N/A (Territory / S06)',
    )
    ;(el('ccAddSup250') as HTMLButtonElement).disabled = !hasTerritory
    ;(el('ccAddSup1000') as HTMLButtonElement).disabled = !hasTerritory

    const targets = this.collectTeleportTargets()
    let sig = ''
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i]
      sig += `${t.id}\x1f${t.label}\x1f${t.tag}\x1f${t.cls}\x1e`
    }
    if (sig !== this.lastTeleportTargetsSig) {
      this.lastTeleportTargetsSig = sig
      const tpGrid = el('ccTeleportList')
      tpGrid.replaceChildren()
      for (const t of targets) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = `ccTeleportBtn ${t.cls}`
        const lbl = document.createElement('span')
        lbl.textContent = t.label
        const tag = document.createElement('em')
        tag.textContent = t.tag
        btn.append(lbl, tag)
        btn.onclick = () => {
          if (g.devTeleportTo(t.id, true)) {
            this.hooks?.onResume?.()
          }
        }
        tpGrid.append(btn)
      }
    }

    const dUse = g.destruction.getUsageCounts()
    const seed = g.getSeed()
    let stats =
      `SECTOR: ${g.sector.title.toUpperCase()} (${g.mode}) · SEED: ${seed === null ? 'RANDOM' : seed}\n` +
      `FORCES: ${g.activeFriendlyCount()}/${g.friendlyCap()} AEGIS · ${g.activeEnemyCount()} HOSTILE · ${g.corpses.length} CORPSES\n` +
      `DESTRUCTION: ${dUse.carves}/${dUse.maxCarves} CARVES`
    if (g.sector.openWorld) {
      const tel = g.sector.openWorld.getTelemetry()
      stats +=
        `\nOPEN WORLD: HF ${tel.terrain.activeHeightfields} · CRATERS ${tel.terrain.totalCraters} · BASES ${tel.cells.basesHydrated}/${tel.cells.basesTotal} HYDRATED` +
        `\nA-LIFE: ${tel.director.hydratedSquads} HYDRATED / ${tel.director.virtualSquads} VIRTUAL · SKIRMISHES ${tel.director.skirmishes}`
    }
    text('ccWorldStats', stats)
  }

  private syncOverviewStats() {
    const g = this.g
    const meta = getSectorMeta(g.mode)
    text('ccHeroEyebrow', `ACTIVE OPERATION // ${meta.code}`)
    text('ccHeroTitle', meta.name.toUpperCase())
    text('ccHeroDesc', meta.description)
    text('ovKills', String(g.kills).padStart(2, '0'))
    text('ovAllies', `${g.activeFriendlyCount()} / ${g.friendlyCap()}`)
    text('ovEnemies', String(g.activeEnemyCount()))
    text(
      'ovTerritory',
      g.territory.active ? `${g.territory.controlPct}% · ${g.territory.warSupplies} OM` : meta.kind.toUpperCase(),
    )
    const dUse = g.destruction.getUsageCounts()
    text('ovCarves', `${dUse.carves}/${dUse.maxCarves} · ${g.corpses.length}`)
    for (const [id, btn] of this.archCards) {
      btn.classList.toggle('active', g.settings.archetype === id)
    }
  }

  private syncCommandHeaderAndActions() {
    const g = this.g
    const s = g.settings
    const meta = getSectorMeta(g.mode)
    text('ccSectorChip', `${meta.code} · ${meta.name.toUpperCase()}`)
    text('ccClassChip', archetypes[s.archetype].name.toUpperCase())
    text('ccThreatChip', THREAT_PROFILES[s.threatTier].shortLabel)

    const actCombat = el('ccActCombat')
    actCombat.classList.toggle('live', s.hostile)
    actCombat.querySelector('span')!.textContent = s.hostile ? 'Combat: ENGAGING' : 'Combat: PASSIVE'
    el('ccActGod').classList.toggle('active', s.god)
    el('ccActInfAmmo').classList.toggle('active', s.infiniteAmmo)
    text('ccActHeal', 'Heal & Resupply')
    text('ccActPods', '+Drop Pods')
    text('ccActCorpses', 'Clear Corpses')
    text('ccActCraters', 'Clear Craters')
  }

  private refreshModifiedIndicators() {
    const s = this.g.settings
    const diff = diffSettingsFromDefaults(s)
    // Ignore devToolsEnabled from modified tuning count so turning preview mode off doesn't look like a tuning drift
    delete diff.devToolsEnabled
    const totalMod = Object.keys(diff).length

    this.ccModChipEl.hidden = totalMod === 0
    if (totalMod > 0) this.ccModChipEl.textContent = `${totalMod} MODIFIED`

    this.defaultsBadgeEl.hidden = totalMod === 0
    if (totalMod > 0) this.defaultsBadgeEl.textContent = String(totalMod)

    // Per-row modified highlight (cached static DOM references)
    for (let i = 0; i < this.settingRows.length; i++) {
      const entry = this.settingRows[i]
      entry.el.classList.toggle('modified', isSettingModified(s, entry.key))
    }

    // Per-tab modified count badges (cached static DOM references)
    for (let i = 0; i < this.tabBadges.length; i++) {
      const { el: badge, keys } = this.tabBadges[i]
      let count = 0
      for (let j = 0; j < keys.length; j++) {
        if (isSettingModified(s, keys[j])) count++
      }
      badge.hidden = count === 0
      if (count > 0) badge.textContent = String(count)
    }
  }

  private buildLevelMenuCards() {
    this.levelGridEl.innerHTML = ''
    this.levelCards.clear()
    for (const meta of SECTOR_CATALOG) {
      const card = document.createElement('div')
      card.className = meta.id === 'openworld' ? 'levelCard featured' : 'levelCard'
      card.dataset.sector = meta.id
      card.style.setProperty('--card-accent', meta.accent)
      card.innerHTML = `
        <div class="levelCardTop">
          <span class="levelCode">${meta.code}</span>
          <div class="levelBadges">
            ${meta.id === 'openworld' ? '<span class="levelMainPill">MAIN OPEN WORLD</span>' : ''}
            <span class="levelActivePill" hidden>ACTIVE</span>
            <kbd>${meta.key}</kbd>
          </div>
        </div>
        <div class="levelName">${meta.name}</div>
        <div class="levelCardSub">${meta.subtitle}</div>
        <p class="levelDesc">${meta.description}</p>
        <div class="levelTags">${meta.tags.map((t) => `<span>${t}</span>`).join('')}</div>
        <div class="levelCardActions">
          <button class="primary levelDeploy" data-action="deploy">Deploy</button>
          <button class="levelRestart" data-action="restart" hidden>Restart</button>
        </div>
      `
      const deployBtn = card.querySelector<HTMLButtonElement>('.levelDeploy')!
      const restartBtn = card.querySelector<HTMLButtonElement>('.levelRestart')!
      deployBtn.onclick = (e) => {
        e.stopPropagation()
        this.hooks?.selectLevel?.(meta.id, false)
      }
      restartBtn.onclick = (e) => {
        e.stopPropagation()
        this.hooks?.selectLevel?.(meta.id, true)
      }
      card.onclick = () => {
        this.hooks?.selectLevel?.(meta.id, false)
      }
      this.levelGridEl.append(card)
      this.levelCards.set(meta.id, card)
    }
    this.prepareLevelMenu()
  }

  private buildLevelThreatBar() {
    this.levelThreatBarEl.innerHTML = ''
    this.levelThreatBtns.clear()
    for (const tier of THREAT_ORDER) {
      const prof = THREAT_PROFILES[tier]
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'levelThreatBtn'
      btn.dataset.tier = tier
      btn.textContent = prof.shortLabel
      btn.title = prof.summary
      btn.onclick = () => {
        this.g.setThreatTier(tier)
        this.prepare()
        this.prepareLevelMenu()
      }
      this.levelThreatBarEl.append(btn)
      this.levelThreatBtns.set(tier, btn)
    }
    this.prepareLevelMenu()
  }

  prepareLevelMenu() {
    for (const meta of SECTOR_CATALOG) {
      const card = this.levelCards.get(meta.id)
      if (!card) continue
      const isCur = this.g.mode === meta.id
      card.classList.toggle('current', isCur)
      card.querySelector<HTMLElement>('.levelActivePill')!.hidden = !isCur
      card.querySelector<HTMLButtonElement>('.levelDeploy')!.textContent = isCur ? 'Resume' : 'Deploy'
      card.querySelector<HTMLButtonElement>('.levelRestart')!.hidden = !isCur
    }
    for (const [tier, btn] of this.levelThreatBtns) {
      btn.classList.toggle('active', this.g.settings.threatTier === tier)
    }
  }

  resize(w: number, h: number) {
    this.vw = Math.max(1, w)
    this.vh = Math.max(1, h)
  }

  prepare() {
    const s = this.g.settings
    const isMission = isMissionSector(this.g.mode)
    selectEl('sectorMode').value = this.g.mode
    selectEl('archetype').value = s.archetype
    selectEl('squad').value = s.squad
    selectEl('aiLevel').value = s.aiLevel
    selectEl('threatTier').value = s.threatTier
    text('archSummary', archetypes[s.archetype].summary)
    text('aiSummary', AI_PROFILES[s.aiLevel].summary)
    text('threatSummary', THREAT_PROFILES[s.threatTier].summary)
    selectEl('vitalOverlay').value = s.vitalOverlay
    selectEl('grenadeSupply').value = s.grenadeSupply
    selectEl('novaDelivery').value = s.novaDelivery
    const reinInp = input('reinforcementSize')
    reinInp.value = String(s.reinforcementSize)
    setRangeFill(reinInp)
    text('reinforcementSizeOut', s.reinforcementSize)
    selectEl('friendlyResilience').value = s.friendlyResilience
    selectEl('enemyReinforcements').value = s.enemyReinforcements
    text('callQrf', 'Call Enemy QRF')
    selectEl('view').selectedIndex = +s.third
    selectEl('crouchMode').value = s.crouchMode
    selectEl('objectiveHud').value = s.objectiveHud
    selectEl('unitMarkers').value = s.unitMarkers
    for (const def of SLIDER_DEFS) {
      const inp = input(def.id)
      inp.value =
        def.stepped === 'corpseDuration' ? String(corpseDurationStepIndex(s.corpseDuration)) : String(s[def.id])
      setRangeFill(inp)
      text(`${def.id}Out`, formatSliderValue(def.id, s[def.id]))
    }
    const respInp = input('respawnTime')
    respInp.value = String(respawnTimeStepIndex(s.respawnTime))
    setRangeFill(respInp)
    text('respawnTimeOut', formatRespawnTime(s.respawnTime))
    el('squadRow').hidden = isMission
    el('respawnRow').hidden = isMission
    el('respawnTimeRow').hidden = isMission
    el('respawnTimeRow').classList.toggle('muted', !s.respawn)
    el('add').hidden = isMission
    selectEl('patrolDensity').value = s.patrolDensity
    selectEl('syndicateAggression').value = s.syndicateAggression
    selectEl('corridorEvents').value = s.corridorEvents
    selectEl('redeployStyle').value = s.redeployStyle
    input('freeSandboxRepairs').checked = s.freeSandboxRepairs
    input('superMobility').checked = s.superMobility
    const odInp = input('overdriveMult')
    odInp.value = String(s.overdriveMult)
    setRangeFill(odInp)
    text('overdriveMultOut', formatMult(s.overdriveMult))
    const hasSave = hasOpenWorldSave()
    ;(el('owSaveBtn') as HTMLButtonElement).disabled = !this.g.isOpenWorldSandbox
    ;(el('owLoadBtn') as HTMLButtonElement).disabled = !this.g.isOpenWorldSandbox || !hasSave
    this.tmapLoadBtnEl.disabled = !hasSave
    text('owSaveBtn', 'Save World')
    text('owLoadBtn', hasSave ? 'Load World' : 'No Save')
    text('owClearSaveBtn', 'Clear Save')
    for (const id of checks) input(id).checked = s[id]
    selectEl('quality').value = String(s.quality)
    input('tint').value = s.tint
    this.syncTintSwatches()
    text('add', 'Add soldier')
    text('reset', this.g.isOpenWorldSandbox ? 'Reset Frontier' : isMission ? 'Restart mission' : 'Reset range')
    this.applyDevToolsMode()
    this.syncCommandHeaderAndActions()
    this.syncOverviewStats()
    this.syncWorldTab()
    this.refreshModifiedIndicators()
    if (this.qdOpen) this.syncQuickDrawerHeader()
  }

  private refreshOpenWorldInspector(force = false) {
    const g = this.g
    const ow = g.sector.openWorld
    if (!ow || !g.tacticalMapOpen) {
      this.tmapInspectorEl.hidden = true
      return
    }
    this.tmapInspectorEl.hidden = false
    const bid = g.selectedMapBaseId ?? g.territory.bases[0]?.spec.id ?? null
    if (bid && g.selectedMapBaseId !== bid) g.selectedMapBaseId = bid
    const base = bid ? g.territory.getBase(bid) : undefined
    if (!base) return
    const bp = OPEN_WORLD_BASE_MAP.get(base.spec.id)
    const sh = g.sector.stronghold
    const hw = sh?.getBaseIntegrityStats(base.spec.id)
    const harv = sh?.getBaseHarvesterStatus(base.spec.id)
    const quote = g.getBaseRepairQuote(base.spec.id)
    const job = ow.repair.getActiveJob(base.spec.id)
    const harvPct = harv ? Math.round(harv.selfRepairPct * 100) : 0
    const key = `${base.spec.id}|${base.status}|${base.underRaid ? 1 : 0}|${hw ? Math.round(hw.hpRatio * 100) : 100}|${hw?.subAlive}|${hw?.turretAlive}|${harv?.online ? 1 : 0}|${harv?.selfRepairBlocked ? 1 : 0}|${harvPct}|${job ? Math.round(job.elapsed) : -1}|${quote?.blockedReason ?? ''}|${quote?.cost ?? -1}|${quote?.needsRepair ? 1 : 0}|${quote?.isRebuild ? 1 : 0}|${g.territory.warSupplies}|${g.settings.freeSandboxRepairs}`
    if (!force && key === this.lastInspectorKey) return
    this.lastInspectorKey = key

    this.tiNameEl.textContent = base.spec.name
    const statusText = job
      ? `${job.isRebuild ? 'REBUILDING' : 'REPAIRING'} ${Math.round((job.elapsed / job.duration) * 100)}%`
      : base.underRaid
        ? 'UNDER RAID'
        : base.status.toUpperCase()
    this.tiStatusEl.textContent = statusText
    this.tiStatusEl.className = job
      ? 'repairing'
      : base.underRaid
        ? 'contested'
        : base.status === 'captured'
          ? 'captured'
          : base.status === 'destroyed'
            ? 'destroyed'
            : 'hostile'
    const disruptedSec = Math.ceil(sh?.getBaseDisruptionRemaining(base.spec.id) ?? 0)
    const starvedSec = Math.ceil(ow.director.getBaseStarvedRemaining(base.spec.id))
    const statusExtras: string[] = []
    if (disruptedSec > 0) {
      statusExtras.push(hw?.turretTotal ? `AA/TURRETS DISRUPTED (${disruptedSec}s)` : `AA & CLONE-FAB DISRUPTED (${disruptedSec}s)`)
    }
    if (starvedSec > 0) statusExtras.push(`REINFORCEMENTS STARVED (${starvedSec}s)`)
    this.tiMetaEl.textContent = `${bp?.regionLabel ?? 'FRONTIER'} · TIER ${base.spec.tier} · ${base.spec.perkSummary}${statusExtras.length > 0 ? ' · ' + statusExtras.join(' · ') : ''}`
    this.tiStageAssaultEl.disabled = base.status === 'captured' || base.status === 'destroyed'
    this.tiStatsEl.hidden = false
    this.tiActionsEl.hidden = false
    this.tiDirectorEl.hidden = !g.settings.devToolsEnabled

    const integ = quote ? quote.integrityPct : 100
    this.tiIntegrityEl.textContent = `${integ}%`
    this.tiSubsEl.textContent = hw ? `${hw.subAlive}/${hw.subTotal}` : '—'
    if (hw && hw.turretTotal === 0) {
      this.tiTurretsLabelEl.textContent = 'GARRISON'
      const isFriendlyBaseNow = base.status === 'captured' || base.status === 'contested'
      if (base.status === 'destroyed' || base.cratered) {
        this.tiTurretsEl.textContent = '0 · RUIN'
      } else {
        const expected = isFriendlyBaseNow ? base.spec.friendlyGarrison.length : base.spec.initialBots.length + base.spec.reserveBots.length
        this.tiTurretsEl.textContent = isFriendlyBaseNow ? `${expected} AEGIS` : `${expected} HOSTILE`
      }
    } else {
      this.tiTurretsLabelEl.textContent = 'TURRETS'
      this.tiTurretsEl.textContent = hw ? `${hw.turretAlive}/${hw.turretTotal}` : '—'
    }
    this.tiHarvesterEl.textContent = !harv
      ? '—'
      : harv.online
        ? base.status === 'captured' || base.status === 'contested'
          ? `ONLINE +${harv.omRate}/m`
          : `HOSTILE (+${harv.omRate}/m)`
        : harv.selfRepairBlocked
          ? 'CRATERED'
          : `SEED CORE ${harvPct}%`
    this.tiPerkEl.textContent = base.spec.perkLabel

    const isFriendlyBase = base.status === 'captured' || base.status === 'contested'
    const aaJammed = !isFriendlyBase && !g.settings.freeSandboxRepairs && !!sh?.isAirspaceJammed(base.spec.fastTravelPos)
    const perks = ow.director.getPerks(g.territory, sh?.getFriendlyHarvesterRate())
    const hotDropFree = isFriendlyBase || perks.orbitalOverdrive || g.settings.freeSandboxRepairs
    this.tiRedeployEl.disabled = aaJammed || (!hotDropFree && g.territory.warSupplies < 35)
    this.tiRedeployEl.textContent = aaJammed
      ? 'Drop Jammed (AA)'
      : isFriendlyBase
        ? 'Orbital Drop'
        : hotDropFree
          ? 'Hot-Drop (FREE)'
          : 'Hot-Drop (35 OM)'
    this.tiInstantWarpEl.disabled = !isFriendlyBase
    if (job) {
      this.tiRepairEl.textContent = `${job.isRebuild ? 'Rebuilding' : 'Repairing'} ${Math.round((job.elapsed / job.duration) * 100)}%`
      this.tiRepairEl.disabled = true
    } else if (quote && quote.needsRepair && !quote.blockedReason) {
      const verb = quote.isRebuild ? 'Rebuild' : 'Repair'
      this.tiRepairEl.textContent = quote.cost > 0 ? `${verb} (${quote.cost} OM)` : `${verb} (FREE)`
      this.tiRepairEl.disabled = g.territory.warSupplies < quote.cost
    } else {
      this.tiRepairEl.textContent = quote?.blockedReason === 'BASE AT 100% INTEGRITY' ? '100% Intact' : 'Repair Locked'
      this.tiRepairEl.disabled = true
    }
    this.tiDirRaidEl.disabled = base.status !== 'captured'
  }

  private compass() {
    const angle = (-this.g.yaw * 180) / Math.PI
    const bucket = Math.floor(angle / 5)
    if (this.bucket !== bucket) {
      this.bucket = bucket
      for (let i = 0; i < this.ticks.length; i++) {
        const { tick, label } = this.ticks[i]
        const n = ((((bucket + i - 15) % 72) + 72) % 72) * 5
        const major = n % 15 === 0
        const nextTickClass = major ? 'major' : ''
        if (tick.className !== nextTickClass) tick.className = nextTickClass
        if (major) {
          if (label.hidden) label.hidden = false
          const isCardinal = n % 45 === 0
          const nextLabelClass = isCardinal ? 'cardinal' : ''
          if (label.className !== nextLabelClass) label.className = nextLabelClass
          const nextLabelText = isCardinal ? cardinals[n / 45] : String(n)
          if (label.textContent !== nextLabelText) label.textContent = nextLabelText
        } else if (!label.hidden) {
          label.hidden = true
        }
      }
    }
    const transform = `translateX(${-(angle / 5 - bucket) * 1.1}rem)`
    if (transform !== this.lastTicksTransform) {
      this.lastTicksTransform = transform
      this.ticksEl.style.transform = transform
    }
  }

  private markers() {
    const g = this.g
    const effectiveMode: UnitMarkerMode = g.settings.debugOverlay ? 'full' : g.settings.unitMarkers
    if (effectiveMode === 'off') {
      for (const b of g.bots) {
        if (!b.marker.hidden) b.marker.hidden = true
      }
      return
    }
    const isMinimal = effectiveMode === 'minimal'
    const vw = this.vw
    const vh = this.vh
    for (const b of g.bots) {
      const m = b.marker
      let cache = this.markerCache.get(m)
      if (!cache) {
        const tagEl = m.querySelector<HTMLElement>('.tag')!
        const limbsWrap = m.querySelector<HTMLElement>('.limbs')!
        const plateEl = m.querySelector<HTMLElement>('.plateBar')!
        cache = {
          x: NaN,
          y: NaN,
          minimal: false,
          clotting: false,
          qrfCall: false,
          tag: '',
          tagEl,
          plateW: '',
          plateEl,
          limbs: ['', '', '', ''],
          limbEls: Array.from(limbsWrap.children) as HTMLElement[],
        }
        this.markerCache.set(m, cache)
      }

      if (!b.anatomy.alive || b.ai.extracted) {
        if (!m.hidden) m.hidden = true
        continue
      }

      const eyeDrop = currentEyeDrop(b.loc, b.anatomy)
      _mPos.copy(b.model.root.position)
      _mPos.y += Math.max(0.52, 1.56 - eyeDrop * 0.92)
      _mScreen.copy(_mPos)
      _mScreen.y += b.loc.downedBlend > 0.35 ? 0.56 : 0.62
      _mScreen.project(g.camera)

      let hidden =
        !Number.isFinite(_mScreen.x) ||
        !Number.isFinite(_mScreen.y) ||
        !Number.isFinite(_mScreen.z) ||
        _mScreen.z > 1 ||
        _mScreen.z < 0 ||
        Math.abs(_mScreen.x) > 1 ||
        Math.abs(_mScreen.y) > 1

      if (!hidden) {
        hidden = !g.canSeeBotMarker(g.camera.position, _mPos, b.collider)
      }

      if (hidden) {
        if (!m.hidden) m.hidden = true
        continue
      }

      if (m.hidden) m.hidden = false

      if (isMinimal !== cache.minimal) {
        cache.minimal = isMinimal
        m.classList.toggle('minimal', isMinimal)
      }

      const px = Math.round((_mScreen.x + 1) * 0.5 * vw * 2) / 2
      const py = Math.round((1 - _mScreen.y) * 0.5 * vh * 2) / 2
      if (px !== cache.x || py !== cache.y) {
        cache.x = px
        cache.y = py
        m.style.transform = `translate3d(${px}px,${py}px,0) translate(-50%,-100%)`
      }

      const clotting = b.anatomy.clotFlash > 0
      if (clotting !== cache.clotting) {
        cache.clotting = clotting
        m.classList.toggle('clotting', clotting)
      }

      if (isMinimal) {
        if (cache.tag !== '') {
          cache.tag = ''
          cache.tagEl.textContent = ''
          cache.tagEl.hidden = true
        }
        if (cache.qrfCall) {
          cache.qrfCall = false
          m.classList.toggle('qrf-call', false)
        }
        continue
      }

      const tag =
        b.team === 'friendly'
          ? b.ai.callTag
            ? `ALLY · ${b.ai.callTag}`
            : `ALLY · ${b.role.toUpperCase()}`
          : g.settings.hostile
            ? b.ai.callTag
            : b.ai.isHvt
              ? 'DIRECTOR'
              : ''
      if (tag !== cache.tag) {
        cache.tag = tag
        cache.tagEl.textContent = tag
        cache.tagEl.hidden = !tag
      }
      const callingQrf = b.team === 'enemy' && b.ai.qrfCallTimer > 0
      if (callingQrf !== cache.qrfCall) {
        cache.qrfCall = callingQrf
        m.classList.toggle('qrf-call', callingQrf)
      }

      const plateW =
        b.team === 'friendly'
          ? `${Math.max(0, Math.min(100, Math.round((b.hp / Math.max(1, b.maxHp)) * 100)))}%`
          : b.anatomy.plateMax > 0 && (b.anatomy.plateHp < b.anatomy.plateMax || b.anatomy.clotCount > 0)
            ? `${Math.round((b.anatomy.plateHp / b.anatomy.plateMax) * 100)}%`
            : '0'
      if (cache.plateW !== plateW) {
        cache.plateW = plateW
        cache.plateEl.style.width = plateW
      }

      const l0 = b.anatomy.severed.armR ? 'gone' : b.anatomy.limbs.armR < 100 ? 'hurt' : ''
      const l1 = b.anatomy.severed.armL ? 'gone' : b.anatomy.limbs.armL < 100 ? 'hurt' : ''
      const l2 = b.anatomy.severed.legR ? 'gone' : b.anatomy.limbs.legR < 100 ? 'hurt' : ''
      const l3 = b.anatomy.severed.legL ? 'gone' : b.anatomy.limbs.legL < 100 ? 'hurt' : ''
      if (cache.limbs[0] !== l0) cache.limbEls[0].className = cache.limbs[0] = l0
      if (cache.limbs[1] !== l1) cache.limbEls[1].className = cache.limbs[1] = l1
      if (cache.limbs[2] !== l2) cache.limbEls[2].className = cache.limbs[2] = l2
      if (cache.limbs[3] !== l3) cache.limbEls[3].className = cache.limbs[3] = l3
    }
  }

  private refreshWeaponReadout() {
    const g = this.g
    this.kit = g.kit
    this.lastAmmoMode = g.ammoModeIndex
    const meta = weaponForKit(g.kit)
    this.lastNovaDelivery = meta.id === 'novastrike' ? g.resolvedNovaDelivery(true) : ''

    for (let i = 0; i < WEAPON_GROUPS.length; i++) {
      const group = WEAPON_GROUPS[i]
      const dom = this.weaponSlots[i]
      const activeIdx = g.slotSelection[i] ?? 0
      this.lastSlotSelection[i] = activeIdx
      const slotMeta = weaponById(group.weapons[activeIdx] ?? group.weapons[0])
      const chosen = i === meta.slot
      dom.root.classList.toggle('chosen', chosen)
      const activeGun = chosen ? g.currentFirearmOrNull() : undefined
      dom.root.style.setProperty('--slot-accent', activeGun ? activeGun.accentColor : slotMeta.accentColor)
      dom.svg.classList.toggle('wide', !!slotMeta.wideIcon)
      if (dom.use.getAttribute('href') !== slotMeta.icon) dom.use.setAttribute('href', slotMeta.icon)
      for (let k = 0; k < dom.pips.length; k++) {
        dom.pips[k].classList.toggle('on', k === activeIdx)
      }
    }

    const activeGroup = WEAPON_GROUPS[meta.slot]
    const gun = g.currentFirearmOrNull()
    if (activeGroup && activeGroup.weapons.length > 1) {
      this.stackBarEl.hidden = false
      this.stackBarEl.style.setProperty('--slot-accent', gun ? gun.accentColor : meta.accentColor)
      const items = activeGroup.weapons
        .map((id) => {
          const item = weaponById(id)
          return `<span${id === meta.id ? ' class="active"' : ''}>${item.shortName}</span>`
        })
        .join('<em>·</em>')
      this.stackBarEl.innerHTML = `<kbd>${activeGroup.key}</kbd>${items}`
    } else {
      this.stackBarEl.hidden = true
    }

    if (gun) {
      const baseGun = firearmForKit(g.kit)!
      const modeCount = firearmModeCount(baseGun)
      if (modeCount > 1) {
        const labels = firearmModeLabels(baseGun)
        this.ammoModeBtnEl.hidden = false
        this.ammoModeBtnEl.style.setProperty('--ammo-accent', gun.accentColor)
        this.ammoModeListEl.innerHTML = labels
          .map((lbl, idx) => `<span${idx === gun.modeIndex ? ' class="active"' : ''}>${lbl}</span>`)
          .join('<em>·</em>')
      } else {
        this.ammoModeBtnEl.hidden = true
      }
      this.caliberTagEl.style.color = gun.modeIndex > 0 ? gun.accentColor : ''
      this.gunNameEl.innerHTML = `${gun.code} <span>/</span> ${gun.modeIndex > 0 ? gun.modeShortLabel : gun.role}`
      this.ammoEl.innerHTML = '<strong></strong><span>/</span><b>∞</b>'
      this.magEl.style.setProperty('--pips', String(Math.min(gun.magSize, 20)))
      if (this.caliberTagEl.textContent !== gun.tagline) this.caliberTagEl.textContent = gun.tagline
    } else if (meta.id === 'airstrike' || meta.id === 'novastrike') {
      if (meta.id === 'novastrike') {
        const delivery = g.resolvedNovaDelivery(true)
        this.ammoModeBtnEl.hidden = false
        this.ammoModeBtnEl.style.setProperty('--ammo-accent', meta.accentColor)
        this.ammoModeListEl.innerHTML = `<span${delivery === 'orbit' ? ' class="active"' : ''}>ORBITAL</span><em>·</em><span${delivery === 'player' ? ' class="active"' : ''}>PLAYER</span>`
        this.caliberTagEl.style.color = meta.accentColor
      } else {
        this.ammoModeBtnEl.hidden = true
        this.caliberTagEl.style.color = ''
      }
      this.gunNameEl.innerHTML = `${meta.code} <span>/</span> ${meta.role}`
      this.ammoEl.innerHTML = '<strong>RDY</strong>'
      this.magEl.style.setProperty('--pips', '1')
      if (this.caliberTagEl.textContent !== meta.tagline) this.caliberTagEl.textContent = meta.tagline
    } else if (meta.id === 'saber') {
      this.ammoModeBtnEl.hidden = true
      this.caliberTagEl.style.color = ''
      this.gunNameEl.innerHTML = `${saberMeta.code} <span>/</span> ${saberMeta.role}`
      this.ammoEl.innerHTML = '<strong>∞</strong>'
      this.magEl.style.setProperty('--pips', '1')
      if (this.caliberTagEl.textContent !== saberMeta.tagline)
        this.caliberTagEl.textContent = saberMeta.tagline
    } else {
      this.ammoModeBtnEl.hidden = true
      this.caliberTagEl.style.color = ''
      this.gunNameEl.innerHTML = `${meta.code} <span>/</span> ${meta.role}`
      this.ammoEl.innerHTML = meta.usesEnergy
        ? '<strong></strong><span>/</span><b>100</b>'
        : '<strong>∞</strong>'
      this.magEl.style.setProperty('--pips', meta.usesEnergy ? '10' : '1')
      if (this.caliberTagEl.textContent !== meta.tagline) this.caliberTagEl.textContent = meta.tagline
    }
    this.ammoValEl = this.ammoEl.firstElementChild as HTMLElement
    this.lastAmmoText = ''
    this.lastMagBarTr = ''
    this.lastMagBarBg = ''
  }

  private ballistics() {
    const g = this.g
    const rep = g.lastHit
    const showCard = g.settings.ballisticsHud || g.settings.debugOverlay
    const hide = !showCard || !rep || g.time - rep.time > 4.6
    if (hide !== this.lastBallisticsHidden) {
      this.lastBallisticsHidden = hide
      this.ballisticsEl.hidden = hide
    }
    if (hide || !rep) return

    const a = rep.anatomy ?? rep.bot.anatomy
    const fresh = g.time - rep.time < 0.45
    for (const [part, node] of this.diagramEls) {
      let cls = ''
      if (a.frozen) {
        if (a.frozenShattered) cls = 'gone'
        else if (part === 'head' && !a.headIntact) cls = 'gone'
        else if (
          (part === 'armR' || part === 'armL' || part === 'legR' || part === 'legL') &&
          a.severed[part]
        ) {
          cls = 'gone'
        } else cls = 'frozen'
      } else if (part === 'head') {
        if (!a.headIntact || (!a.alive && rep.zone === 'head')) cls = 'vital'
        else if (a.helmetHp > 0) cls = 'armored'
        else if (a.helmetMax > 0) cls = 'hurt'
      } else if (part === 'vitals') {
        if (a.chestRuptured || (!a.alive && rep.zone === 'vitals')) cls = 'vital'
        else if (a.plateHp > 0) cls = 'armored'
        else if (a.plateMax > 0) cls = 'hurt'
      } else if (part === 'torso') {
        if (a.torsoStage === 2) cls = 'vital'
        else if (a.torsoStage === 1 || (a.clotCount > 0 && rep.zone === 'torso')) cls = 'hurt'
      } else {
        if (a.severed[part]) cls = 'gone'
        else if (a.limbs[part] < 100) cls = 'hurt'
      }
      if (fresh && part === rep.zone) cls = cls ? `${cls} struck` : 'struck'
      if (this.lastPartClasses.get(part) !== cls) {
        this.lastPartClasses.set(part, cls)
        node.setAttribute('class', cls)
      }
    }

    const tags: string[] = []
    if (a.frozen) {
      tags.push(a.frozenShattered ? 'SHATTERED' : a.iceHp <= 65 ? 'ICE CRACKED' : 'FROZEN SOLID')
    } else if (!a.alive) tags.push('DOWN')
    else {
      if (a.burning) tags.push('BURNING')
      else if (a.charred >= 0.85) tags.push('CHARRED')
      if (a.bisected) tags.push('BISECTED')
      if (a.disintegrating || a.disintegrated) tags.push('VAPORIZED')
      if (a.helmetMax > 0 && a.helmetHp === 0) tags.push('HELMET CRUMBLED')
      else if (a.helmetMax > 0 && a.helmetHp <= a.helmetMax * 0.5) tags.push('HELMET CRACKED')
      if (a.plateMax > 0 && a.plateHp === 0) tags.push('PLATE BROKEN')
      if (a.torsoStage >= 1) tags.push('TORSO TORN')
      if (a.clotFlash > 0) tags.push('CLOTTED')
    }
    const targetText = tags.length ? `${rep.label}  ·  ${tags.join(' · ')}` : rep.label
    if (targetText !== this.lastHitTarget) this.hitTargetEl.textContent = this.lastHitTarget = targetText

    const suffix = rep.frozenShattered
      ? 'ICE SHATTERED'
      : rep.frozen && rep.lethal
        ? 'CRYO FROZEN SOLID'
        : rep.iceCracked
          ? rep.headDestroyed
            ? 'FROZEN HEAD SHATTERED'
            : 'ICE CRACKED'
          : rep.lethal
            ? rep.barrierPierced
              ? 'BARRIER PIERCED'
              : rep.armorPierced
                ? 'ARMOR PIERCED'
                : rep.grace
                  ? 'CALIBER GRACE'
                  : rep.headDestroyed
                    ? 'HEAD DESTROYED'
                    : rep.chestRuptured
                      ? 'CHEST CAVED'
                      : 'VITAL KILL'
            : rep.helmetCrumbled
              ? 'HELMET CRUMBLED'
              : rep.helmetDeflected
                ? 'HELMET DEFLECT'
                : rep.armorBroken
                  ? 'PLATE SHATTER'
                  : rep.barrierPierced
                    ? 'BARRIER PIERCED'
                    : rep.armorPierced
                      ? 'ARMOR PIERCED'
                      : rep.armorHit
                        ? 'ARMOR HIT'
                        : rep.severed
                          ? 'SEVERED'
                          : rep.fractured
                            ? 'FRACTURED'
                            : 'CLOTTED'
    const detailText = `${zoneName(rep.zone)}  ·  ${suffix}`
    if (detailText !== this.lastHitDetail) this.hitDetailEl.textContent = this.lastHitDetail = detailText
    const detailCls = rep.lethal ? 'lethal' : rep.armorHit || rep.helmetDeflected ? 'armor' : ''
    if (detailCls !== this.lastHitDetailClass) {
      this.hitDetailEl.className = this.lastHitDetailClass = detailCls
    }

    const plateStatus = a.plateMax > 0 ? `PLATE ${Math.ceil(a.plateHp)} / ${a.plateMax}` : 'UNARMORED'
    const helmStatus =
      a.helmetMax > 0
        ? rep.armorPierced && rep.zone === 'head' && a.headgearOn
          ? '  ·  HELMET PIERCED'
          : a.helmetHp > 0
            ? `  ·  HELMET ${Math.ceil(a.helmetHp)} / ${a.helmetMax}`
            : '  ·  HELMET CRUMBLED'
        : ''
    const statusText = a.frozen
      ? a.frozenShattered
        ? 'CRYO STATUE SHATTERED'
        : `ICE INTEGRITY ${Math.ceil(a.iceHp)} / ${a.iceMaxHp}`
      : a.disintegrating || a.disintegrated
        ? 'MOLECULARLY VAPORIZED · ZERO CORPSE'
        : a.bisected
          ? 'EXACT-PLANE BISECTION · 2 HALVES'
          : a.burning
            ? `THERMAL IGNITION · ${Math.max(0, a.burnTimer).toFixed(1)}s`
            : a.charred >= 0.85
              ? 'INCINERATED · CHARRED REMAINS'
              : `${plateStatus}${helmStatus}`
    if (statusText !== this.lastHitStatus) this.hitStatusEl.textContent = this.lastHitStatus = statusText
  }

  private projectWaypoint(node: HTMLElement, distEl: HTMLElement, worldPos: Vec | null) {
    let cache = this.wpCache.get(node)
    if (!cache) {
      cache = { hidden: node.hidden, tr: '', dist: '' }
      this.wpCache.set(node, cache)
    }
    if (!worldPos) {
      if (!cache.hidden) {
        node.hidden = true
        cache.hidden = true
      }
      return
    }
    const g = this.g
    const dist = Math.round(g.camera.position.distanceTo(worldPos))
    const distStr = `${dist}m`
    _wpVec.copy(worldPos).project(g.camera)
    g.camera.getWorldDirection(_wpCamFwd)
    _wpTo.copy(worldPos).sub(g.camera.position)
    const behind = _wpTo.dot(_wpCamFwd) < 0
    let sx = (_wpVec.x + 1) * 0.5 * this.vw
    let sy = (1 - _wpVec.y) * 0.5 * this.vh
    if (behind) {
      sx = this.vw - sx
      sy = this.vh - 48
    }
    const padX = 56
    const padY = 64
    sx = Math.max(padX, Math.min(this.vw - padX, sx))
    sy = Math.max(padY, Math.min(this.vh - padY, sy))
    if (!Number.isFinite(sx)) sx = Math.max(padX, Math.min(this.vw - padX, this.vw * 0.5))
    if (!Number.isFinite(sy))
      sy = Math.max(padY, Math.min(this.vh - padY, behind ? this.vh - 48 : this.vh * 0.5))
    const px = Math.round(sx * 2) / 2
    const py = Math.round(sy * 2) / 2
    const tr = `translate3d(${px}px,${py}px,0) translate(-50%,-50%)`

    if (cache.hidden) {
      node.hidden = false
      cache.hidden = false
    }
    if (tr !== cache.tr) {
      cache.tr = tr
      node.style.transform = tr
    }
    if (distStr !== cache.dist) {
      cache.dist = distStr
      distEl.textContent = distStr
    }
  }

  private resetTmapHover() {
    this.hoveredMapId = null
    if (this.lastTmapCursor !== 'default') {
      this.tacticalMapCanvasEl.style.cursor = this.lastTmapCursor = 'default'
    }
    const defaultHint = this.g.sector.openWorld ? OPEN_WORLD_TMAP_HINT : DEFAULT_TMAP_HINT
    if (this.lastTmapHint !== defaultHint) {
      this.tmapHintEl.textContent = this.lastTmapHint = defaultHint
    }
  }

  private syncCompactStrip(
    isCompact: boolean,
    summary: string,
    tone: '' | 'active' | 'danger' | 'done' = '',
    progress: number | null = null,
    progressTone: '' | 'active' | 'danger' = '',
  ) {
    if (!isCompact) {
      if (!this.lastCompactProgressHidden) {
        this.lastCompactProgressHidden = true
        this.mCompactProgressEl.hidden = true
      }
      return
    }
    if (summary !== this.lastCompactSummary) {
      this.mCompactSummaryEl.textContent = this.lastCompactSummary = summary
    }
    const cls = tone ? `mCompactSummary ${tone}` : 'mCompactSummary'
    if (cls !== this.lastCompactTone) {
      this.mCompactSummaryEl.className = this.lastCompactTone = cls
    }
    const hideProg = progress === null
    if (hideProg !== this.lastCompactProgressHidden) {
      this.lastCompactProgressHidden = hideProg
      this.mCompactProgressEl.hidden = hideProg
    }
    if (!hideProg) {
      const pCls = progressTone ? `mCompactProgress ${progressTone}` : 'mCompactProgress'
      if (pCls !== this.lastCompactProgressTone) {
        this.mCompactProgressEl.className = this.lastCompactProgressTone = pCls
      }
      const scale = clampScale(progress)
      if (scale !== this.lastCompactProgressScale) {
        this.mCompactProgressFillEl.style.transform = this.lastCompactProgressScale = scale
      }
    }
  }

  private updateMissionHud() {
    const g = this.g
    const isMission = g.isMissionMode
    const isBlueprint = g.sector.missionKind === 'blueprint'
    const isStronghold = g.sector.missionKind === 'stronghold'
    const isFrontier = g.sector.missionKind === 'frontier' || g.sector.missionKind === 'openworld'
    const isFullOpenWorld = g.sector.missionKind === 'openworld'

    if (this.lastMode !== g.mode) {
      this.lastMode = g.mode
      this.locationEl.innerHTML = g.sector.locationHtml
      this.modeToggleEl.classList.toggle('mission', isMission)
      this.modeLabelEl.textContent = 'SECTORS'
      this.missionTrackerEl.classList.toggle('openworld', isFullOpenWorld)
      this.mObjectivesEl.hidden = isFrontier
      this.frontierTrackerEl.hidden = !isFrontier
      this.miniRadarTitleEl.textContent = isFullOpenWorld
        ? 'EXPANSE RADAR'
        : isFrontier
          ? 'FRONTIER RADAR'
          : 'REDROCK RADAR'
      if (isMission) {
        this.mTitleEl.textContent = g.sector.contractTitle ?? 'CONTRACT // BLACKGLASS'
      }
      this.mapView = { zoom: 1.0, centerX: 0, centerZ: 0 }
      this.lastInspectorKey = ''
      this.lastDebriefKey = ''
      this.resetTmapHover()
      this.prepareLevelMenu()
    }

    const trackerDisplay: ResolvedObjectiveHudState = isMission ? g.resolveObjectiveHudState() : 'hidden'
    const isCompact = trackerDisplay === 'compact'
    if (trackerDisplay !== this.lastTrackerDisplay) {
      this.lastTrackerDisplay = trackerDisplay
      this.missionTrackerEl.hidden = trackerDisplay === 'hidden'
      this.missionTrackerEl.classList.toggle('compact', isCompact)
      this.mCompactSummaryEl.hidden = !isCompact
      this.mToggleIconEl.textContent = isCompact ? '▸' : '▾'
      this.mToggleCompactEl.title = isCompact
        ? 'Expand full tracker (or press O to cycle)'
        : 'Minimize to compact bar (or press O to cycle)'
      this.mToggleCompactEl.setAttribute('aria-expanded', String(!isCompact))
    }

    // Contextual interactive console prompt ([F] ...)
    const term = g.held ? null : g.nearbyTerminal
    const hideInteract = !term
    if (hideInteract !== this.lastInteractHidden) {
      this.lastInteractHidden = hideInteract
      this.interactPromptEl.hidden = hideInteract
    }
    if (term && term.label !== this.lastInteractText) {
      this.interactTextEl.textContent = this.lastInteractText = term.label
    }

    const hideSubsystems = !isStronghold
    if (hideSubsystems !== this.lastSubsystemsHidden) {
      this.lastSubsystemsHidden = hideSubsystems
      this.subsystemsRowEl.hidden = hideSubsystems
    }

    if (isFrontier && g.territory.active) {
      const tr = g.territory
      const raidBase = tr.activeRaidBaseId ? tr.getBase(tr.activeRaidBaseId) : undefined
      const capBase = tr.bases.find((b) => b.status === 'capturing')
      const anyAlerted = !tr.completed && !raidBase && !capBase && tr.bases.some((b) => b.alerted)

      const alertText = tr.completed
        ? 'SECURED'
        : raidBase
          ? 'RAID ALERT'
          : capBase
            ? 'CAPTURING'
            : anyAlerted
              ? 'COMBAT'
              : 'OPEN WORLD'
      const alertCls = tr.completed
        ? 'stealth'
        : raidBase
          ? 'alarm'
          : capBase || anyAlerted
            ? 'suspicious'
            : 'stealth'
      if (alertText !== this.lastAlertBadgeText) {
        this.alertBadgeEl.textContent = this.lastAlertBadgeText = alertText
      }
      if (alertCls !== this.lastAlertBadgeClass) {
        this.alertBadgeEl.className = this.lastAlertBadgeClass = alertCls
      }

      if (trackerDisplay === 'expanded') {
        const perks = tr.getActivePerks()
        const pctStr = `TERRITORY ${tr.controlPct}%`
        if (pctStr !== this.lastFtControlPct) {
          this.ftControlPctEl.textContent = this.lastFtControlPct = pctStr
        }
        const omRate = g.sector.openWorld
          ? g.sector.openWorld.director.getPerks(tr, g.sector.stronghold?.getFriendlyHarvesterRate())
              .passiveSupplyPerMin
          : 0
        const supStr = omRate > 0 ? `OM ${tr.warSupplies} (+${omRate}/m)` : `OM ${tr.warSupplies}`
        if (supStr !== this.lastFtSupplies) {
          this.ftSuppliesEl.textContent = this.lastFtSupplies = supStr
        }
        const ctrlScale = clampScale(tr.controlPct / 100)
        if (ctrlScale !== this.lastFtControlScale) {
          this.ftControlFillEl.style.transform = this.lastFtControlScale = ctrlScale
        }

        if (tr.bases.length !== this.ftBaseRows.length) {
          this.ftBasesListEl.textContent = ''
          this.ftBaseRows = []
          for (let i = 0; i < tr.bases.length; i++) {
            const li = document.createElement('li')
            const nameEl = document.createElement('span')
            const statusEl = document.createElement('em')
            li.append(nameEl, statusEl)
            this.ftBasesListEl.append(li)
            this.ftBaseRows.push({ li, nameEl, statusEl, cls: '', name: '', status: '' })
          }
        }
        for (let i = 0; i < tr.bases.length; i++) {
          const b = tr.bases[i]
          const row = this.ftBaseRows[i]
          const cls =
            b.underRaid || b.status === 'contested'
              ? 'contested'
              : b.status === 'captured'
                ? 'captured'
                : b.status === 'capturing'
                  ? 'capturing'
                  : b.status === 'destroyed'
                    ? 'destroyed'
                    : ''
          const statusTag = b.underRaid
            ? `RAID ${Math.round(b.raidProgress * 100)}%`
            : b.status === 'capturing'
              ? `CAP ${Math.round(b.captureProgress * 100)}%`
              : b.status === 'captured'
                ? `AEGIS · +${b.spec.perkLabel}`
                : b.status === 'destroyed'
                  ? 'DESTROYED'
                  : b.status === 'core_destroyed'
                    ? 'CORE LOST'
                    : `T${b.spec.tier} · HOSTILE`
          if (cls !== row.cls) row.li.className = row.cls = cls
          if (b.spec.shortName !== row.name) row.nameEl.textContent = row.name = b.spec.shortName
          if (statusTag !== row.status) row.statusEl.textContent = row.status = statusTag
        }

        if (perks.staging !== this.lastPerkStaging) {
          this.lastPerkStaging = perks.staging
          this.perkStagingEl.classList.toggle('on', perks.staging)
        }
        if (perks.airEw !== this.lastPerkAirEw) {
          this.lastPerkAirEw = perks.airEw
          this.perkAirEwEl.classList.toggle('on', perks.airEw)
        }
        if (perks.logistics !== this.lastPerkLogistics) {
          this.lastPerkLogistics = perks.logistics
          this.perkLogisticsEl.classList.toggle('on', perks.logistics)
        }
        if (perks.domination !== this.lastPerkDomination) {
          this.lastPerkDomination = perks.domination
          this.perkDominationEl.classList.toggle('on', perks.domination)
        }

        const hideAirHint = tr.completed
        if (hideAirHint !== this.lastAirstrikeHintHidden) {
          this.lastAirstrikeHintHidden = hideAirHint
          this.objAirstrikeHintEl.hidden = hideAirHint
        }
        if (!hideAirHint) {
          const hintHtml = '<kbd>TAB</kbd> CLICK BASES TO ASSAULT / FAST-TRAVEL · <kbd>X</kbd> ARMY'
          if (hintHtml !== this.lastAirstrikeHintHtml) {
            this.objAirstrikeHintEl.innerHTML = this.lastAirstrikeHintHtml = hintHtml
          }
        }
      }

      if (raidBase) {
        this.syncCompactStrip(
          isCompact,
          isFullOpenWorld
            ? `! RAID ${raidBase.spec.shortName} ${Math.round(raidBase.raidProgress * 100)}% · AEGIS QRF · ${tr.warSupplies} OM`
            : `! RAID ${raidBase.spec.shortName} ${Math.round(raidBase.raidProgress * 100)}% · ${tr.warSupplies} OM`,
          'danger',
          raidBase.raidProgress,
          'danger',
        )
      } else if (capBase) {
        this.syncCompactStrip(
          isCompact,
          `CAP ${capBase.spec.shortName} ${Math.round(capBase.captureProgress * 100)}% · ${tr.warSupplies} OM`,
          'active',
          capBase.captureProgress,
          'active',
        )
      } else if (tr.completed) {
        this.syncCompactStrip(
          isCompact,
          `${tr.controlPct}% · ${tr.capturedCount}/${tr.bases.length} AEGIS · ${tr.warSupplies} OM`,
          'done',
        )
      } else {
        const frontId = isFullOpenWorld ? g.sector.openWorld?.director.aegisFrontTargetBaseId : null
        const frontShort = frontId ? tr.getBase(frontId)?.spec.shortName : undefined
        this.syncCompactStrip(
          isCompact,
          frontShort
            ? `FRONT: AEGIS → ${frontShort} · ${tr.capturedCount}/${tr.bases.length} · ${tr.warSupplies} OM`
            : `${tr.controlPct}% · ${tr.capturedCount}/${tr.bases.length} BASES · ${tr.warSupplies} OM`,
        )
      }

      // 3D World Waypoint: prioritize Under-Raid base -> Actively Capturing Core -> Nearest Hostile Core!
      // In Sector 06 Open World, keep distant passive base pills off the horizon unless approaching (<= 150m),
      // actively capturing/defending, expanded tracker, or [F3] debug overlay (and hide when tracker is hidden via [O]).
      const wpBase = raidBase ?? capBase ?? tr.findNearestHostileBase(g.renderPosition)
      const showWp =
        !!wpBase &&
        !tr.completed &&
        (!isFullOpenWorld ||
          (trackerDisplay !== 'hidden' &&
            (wpBase.underRaid ||
              wpBase.status === 'capturing' ||
              trackerDisplay === 'expanded' ||
              g.settings.debugOverlay ||
              g.renderPosition.distanceTo(wpBase.spec.corePos) <= 150)))
      if (showWp && wpBase) {
        const wpLbl = wpBase.underRaid
          ? `! DEFEND ${wpBase.spec.shortName}`
          : wpBase.status === 'capturing'
            ? `HOLD ${wpBase.spec.shortName} ${Math.round(wpBase.captureProgress * 100)}%`
            : `${wpBase.spec.shortName} CORE`
        if (wpLbl !== this.lastWpMainframeLabel) {
          this.wpMainframeLabelEl.textContent = this.lastWpMainframeLabel = wpLbl
        }
        _mPos.set(wpBase.spec.corePos.x, wpBase.spec.corePos.y + 2.65, wpBase.spec.corePos.z)
        this.projectWaypoint(this.wpMainframeEl, this.wpMainframeDistEl, _mPos)
      } else {
        this.projectWaypoint(this.wpMainframeEl, this.wpMainframeDistEl, null)
      }
      this.projectWaypoint(this.wpHvtEl, this.wpHvtDistEl, null)
      this.projectWaypoint(this.wpExfilEl, this.wpExfilDistEl, null)

      // Theater Complete Debrief Card (with Free Roam to keep experimenting in Sandbox!)
      const showDebrief = tr.completed && !tr.dismissedDebrief
      const hideDebrief = !showDebrief
      if (hideDebrief !== this.lastDebriefHidden) {
        this.lastDebriefHidden = hideDebrief
        this.missionDebriefEl.hidden = hideDebrief
      }
      if (showDebrief) {
        const dKey = `frontier:${tr.capturedCount}:${tr.destroyedCount}:${tr.warSupplies}`
        if (dKey !== this.lastDebriefKey) {
          this.lastDebriefKey = dKey
          this.debriefCardEl.classList.toggle('failed', false)
          this.debriefEyebrowEl.textContent = 'THEATER COMPLETE // SECTOR 05'
          this.debriefTitleEl.textContent =
            tr.capturedCount === tr.bases.length
              ? 'IRON MESA FRONTIER LIBERATED'
              : tr.capturedCount === 0
                ? 'IRON MESA FRONTIER ANNIHILATED'
                : 'IRON MESA FRONTIER SECURED'
          this.debriefArchiveLabelEl.textContent = 'TERRITORY OUTCOME'
        }
        if (tr.rating !== this.lastDebriefRating) {
          this.debriefRatingEl.textContent = this.lastDebriefRating = tr.rating
        }
        const tStr = formatMissionTime(tr.elapsedSec)
        if (tStr !== this.lastDebriefTime) {
          this.debriefTimeEl.textContent = this.lastDebriefTime = tStr
        }
        const kStr = String(tr.guardsEliminated).padStart(2, '0')
        if (kStr !== this.lastDebriefKills) {
          this.debriefKillsEl.textContent = this.lastDebriefKills = kStr
        }
        const aStr = `${tr.capturedCount} CAP · ${tr.destroyedCount} DEST · ${tr.warSupplies} OM`
        if (aStr !== this.lastDebriefArchive) {
          this.debriefArchiveEl.textContent = this.lastDebriefArchive = aStr
          this.debriefArchiveEl.className = tr.capturedCount > 0 ? 'ok' : 'fail'
        }
      }
      return
    }

    if (!isMission) {
      this.syncCompactStrip(false, '')
      this.projectWaypoint(this.wpMainframeEl, this.wpMainframeDistEl, null)
      this.projectWaypoint(this.wpHvtEl, this.wpHvtDistEl, null)
      this.projectWaypoint(this.wpExfilEl, this.wpExfilDistEl, null)
      if (!this.lastAirstrikeHintHidden) {
        this.lastAirstrikeHintHidden = true
        this.objAirstrikeHintEl.hidden = true
      }
      if (!this.lastDebriefHidden) {
        this.lastDebriefHidden = true
        this.missionDebriefEl.hidden = true
      }
      return
    }

    const m = g.mission
    const hvtName = g.sector.hvtName ?? 'Dr. Kestrel'
    const hvtTitle = g.sector.hvtTitle ?? 'Lead Director'
    const baseCratered = !!g.sector.isBaseCratered?.()
    const vipUrgent = m.vipPhase === 'breakout' || m.vipPhase === 'evac_hold'
    const alertText = m.failed
      ? 'FAILED'
      : isStronghold && m.strongholdState === 'captured'
        ? 'CAPTURED'
        : baseCratered
          ? 'CRATERED'
          : isStronghold && m.coreDestroyed
            ? 'CORE LOST'
            : isStronghold && m.captureState === 'capturing'
              ? 'CAPTURING'
              : isStronghold && m.baseLost
                ? 'OVERRUN'
                : vipUrgent
                  ? 'HVT EVAC'
                  : m.lockdownActive && m.uploadState === 'uploading'
                    ? 'LOCKDOWN'
                    : m.alertLevel === 'alarm'
                      ? 'ALARM'
                      : m.alertLevel === 'suspicious'
                        ? 'SPOTTED'
                        : 'STEALTH'
    const alertCls =
      isStronghold && (m.strongholdState === 'captured' || (m.baseLost && !m.coreDestroyed))
        ? 'stealth'
        : m.failed || baseCratered || (isStronghold && m.coreDestroyed) || vipUrgent || m.alertLevel === 'alarm'
          ? 'alarm'
          : m.alertLevel === 'suspicious'
            ? 'suspicious'
            : 'stealth'
    if (alertText !== this.lastAlertBadgeText) {
      this.alertBadgeEl.textContent = this.lastAlertBadgeText = alertText
    }
    if (alertCls !== this.lastAlertBadgeClass) {
      this.alertBadgeEl.className = this.lastAlertBadgeClass = alertCls
    }

    const infText = baseCratered
      ? `${g.sector.title} Leveled by Air Strike`
      : isStronghold
        ? 'Assault & Breach Redrock Stronghold'
        : `Breach ${g.sector.title}`
    if (infText !== this.lastObjInfiltrateText) {
      this.objInfiltrateTextEl.textContent = this.lastObjInfiltrateText = infText
    }
    if (m.infiltrated !== this.lastObjInfiltrate) {
      this.lastObjInfiltrate = m.infiltrated
      this.objInfiltrateEl.classList.toggle('done', m.infiltrated)
    }

    const uploadDone = isStronghold ? m.captureState === 'captured' : m.uploadState === 'complete'
    const uploadActive = isStronghold
      ? (m.captureState === 'capturing' || m.captureState === 'paused') && !m.coreDestroyed
      : (m.uploadState === 'uploading' || m.uploadState === 'paused') && !m.blueprintDestroyed
    const uploadCls = uploadDone
      ? 'done'
      : (isStronghold ? m.coreDestroyed : m.blueprintDestroyed)
        ? 'danger'
        : uploadActive
          ? 'active'
          : ''
    if (uploadCls !== this.lastObjUploadCls) {
      this.objUploadEl.className = this.lastObjUploadCls = uploadCls
    }
    const uploadLabel = isStronghold
      ? m.coreDestroyed
        ? 'Command Core Destroyed · Prototype Lost (Consequence)'
        : uploadDone
          ? 'Stronghold Captured · Base Converted to Aegis'
          : m.captureState === 'paused'
            ? 'Capture Paused — Return to Command Citadel'
            : m.captureState === 'capturing'
              ? `Capturing Command Core (${Math.ceil(m.captureTimeRemaining)}s)`
              : 'Capture Fragile Command Core Intact (+Base Flip)'
      : isBlueprint
        ? m.blueprintDestroyed
          ? 'Secret Blueprint Destroyed in Blast (No Bonus)'
          : uploadDone
            ? 'Secret Blueprint Stolen · +Bonus Secured'
            : m.uploadState === 'paused'
              ? 'Download Paused — Return to Vault'
              : m.uploadState === 'uploading'
                ? `Downloading Blueprint (${Math.ceil(m.uploadTimeRemaining)}s)`
                : 'Download Secret Blueprint (+Bonus)'
        : uploadDone
          ? 'Mainframe Virus Uploaded · Data Wiped'
          : m.uploadState === 'paused'
            ? 'Upload Paused — Return to Bio-Lab'
            : m.uploadState === 'uploading'
              ? `Uploading Virus (${Math.ceil(m.uploadTimeRemaining)}s)`
              : 'Connect to Mainframe & Upload Virus'
    if (uploadLabel !== this.lastObjUploadText) {
      this.objUploadTextEl.textContent = this.lastObjUploadText = uploadLabel
    }
    const hideUploadBar = !uploadActive
    if (hideUploadBar !== this.lastUploadHidden) {
      this.lastUploadHidden = hideUploadBar
      this.uploadWrapEl.hidden = hideUploadBar
    }
    if (uploadActive) {
      const prog = isStronghold ? m.captureProgress : m.uploadProgress
      const pct = `${Math.round(prog * 100)}%`
      if (pct !== this.lastUploadPct) {
        this.lastUploadPct = pct
        this.uploadPctEl.textContent = pct
      }
      const uploadTr = clampScale(prog)
      if (uploadTr !== this.lastUploadScale) {
        this.lastUploadScale = uploadTr
        this.uploadFillEl.style.transform = uploadTr
      }
    }

    const aliveEnemiesNow = g.activeEnemyCount()
    const hvtCls = isStronghold
      ? m.completed
        ? 'done'
        : m.subsystemsDestroyed.aa && m.subsystemsDestroyed.comms && m.subsystemsDestroyed.power
          ? 'done'
          : 'active'
      : m.hvtEliminated
        ? 'done'
        : m.failed || vipUrgent
          ? 'danger'
          : m.vipPhase === 'bunker'
            ? 'active'
            : ''
    if (hvtCls !== this.lastObjHvtCls) {
      this.objHvtEl.className = this.lastObjHvtCls = hvtCls
    }
    const hvtLabel = isStronghold
      ? m.strongholdState === 'captured'
        ? `Aegis Base Online · ${g.activeFriendlyCount()} Allies / ${aliveEnemiesNow} Hostiles`
        : m.baseLost
          ? `Base Abandoned · ${aliveEnemiesNow} Survivors (QRF Aborted)`
          : m.alertLevel === 'alarm'
            ? `Garrison Alarmed · ${aliveEnemiesNow} Active${m.subsystemsDestroyed.comms ? ' (QRF Cut Off)' : ' (QRF Active)'}`
            : `Hostile Resistance · ${aliveEnemiesNow} Active (Sabotage Subsystems)`
      : m.hvtEliminated
        ? m.hvtKilledByAirstrike
          ? `${hvtTitle} Eliminated (Air Strike)`
          : `${hvtTitle} Eliminated (${hvtName})`
        : m.vipPhase === 'escaped'
          ? `FAILED — ${hvtName} Escaped (${m.vipEvacLabel})`
          : m.vipPhase === 'evac_hold'
            ? `HVT Extracting at ${m.vipEvacLabel} (${Math.ceil(m.vipEvacTimeRemaining)}s)`
            : m.vipPhase === 'breakout'
              ? `Intercept ${hvtName} — Breaking for ${m.vipEvacLabel}`
              : m.vipPhase === 'bunker'
                ? `${hvtName} Bunkered (Command Suite)`
                : `Eliminate ${hvtTitle} (${hvtName})`
    if (hvtLabel !== this.lastObjHvtText) {
      this.objHvtTextEl.textContent = this.lastObjHvtText = hvtLabel
    }
    const hideVipEvac = isStronghold || m.vipPhase !== 'evac_hold'
    if (hideVipEvac !== this.lastVipEvacHidden) {
      this.lastVipEvacHidden = hideVipEvac
      this.vipEvacWrapEl.hidden = hideVipEvac
    }
    if (!hideVipEvac) {
      const evacTr = clampScale(m.vipEvacProgress)
      if (evacTr !== this.lastVipEvacScale) {
        this.lastVipEvacScale = evacTr
        this.vipEvacFillEl.style.transform = evacTr
      }
      const secStr = `${Math.ceil(m.vipEvacTimeRemaining)}s`
      if (secStr !== this.lastVipEvacTime) {
        this.lastVipEvacTime = secStr
        this.vipEvacTimeEl.textContent = secStr
      }
    }

    // Live Stronghold Subsystem Chips (AA / COMMS / POWER / CORE)
    if (isStronghold && g.sector.stronghold) {
      const sh = g.sector.stronghold
      const chipCls = (kind: 'aa_radar' | 'comms' | 'power' | 'core') => {
        const node = sh.getSubsystem(kind)
        if (!node) return 'subChip dead'
        if (node.state === 'captured') return 'subChip friendly'
        if (node.state === 'destroyed') return kind === 'core' ? 'subChip lost' : 'subChip cleared'
        if (node.state === 'damaged') return 'subChip damaged'
        return kind === 'core' ? 'subChip core' : 'subChip active'
      }
      const cAa = chipCls('aa_radar')
      const cCm = chipCls('comms')
      const cPw = chipCls('power')
      const cCr = chipCls('core')
      if (cAa !== this.lastSubAaCls) this.subAaEl.className = this.lastSubAaCls = cAa
      if (cCm !== this.lastSubCommsCls) this.subCommsEl.className = this.lastSubCommsCls = cCm
      if (cPw !== this.lastSubPowerCls) this.subPowerEl.className = this.lastSubPowerCls = cPw
      if (cCr !== this.lastSubCoreCls) this.subCoreEl.className = this.lastSubCoreCls = cCr
    }

    const hideExfil = !m.exfilUnlocked
    if (hideExfil !== this.lastObjExfilHidden) {
      this.lastObjExfilHidden = hideExfil
      this.objExfilEl.hidden = hideExfil
    }
    if (m.completed !== this.lastObjExfilDone) {
      this.lastObjExfilDone = m.completed
      this.objExfilEl.classList.toggle('done', m.completed)
    }

    const hideAirHint = (!isBlueprint && !isStronghold) || baseCratered || m.completed || m.failed
    if (hideAirHint !== this.lastAirstrikeHintHidden) {
      this.lastAirstrikeHintHidden = hideAirHint
      this.objAirstrikeHintEl.hidden = hideAirHint
    }
    if (!hideAirHint && isStronghold) {
      const aaDown = m.subsystemsDestroyed.aa
      const hintHtml = aaDown
        ? 'AA CLEARED: <kbd>6</kbd> AIR STRIKE READY · <kbd>TAB</kbd> MAP'
        : 'AA RADAR JAMMING <kbd>6</kbd> · DESTROY WEST RIDGE AA DISH'
      if (hintHtml !== this.lastAirstrikeHintHtml) {
        this.objAirstrikeHintEl.innerHTML = this.lastAirstrikeHintHtml = hintHtml
      }
    } else if (!hideAirHint && isBlueprint) {
      const hintHtml = 'OPT: <kbd>6</kbd> CALL AIR STRIKE TO CRATER BASE'
      if (hintHtml !== this.lastAirstrikeHintHtml) {
        this.objAirstrikeHintEl.innerHTML = this.lastAirstrikeHintHtml = hintHtml
      }
    }

    if (isStronghold) {
      if (baseCratered) {
        this.syncCompactStrip(isCompact, 'STRONGHOLD CRATERED', 'danger')
      } else if (m.strongholdState === 'captured') {
        this.syncCompactStrip(isCompact, `AEGIS BASE ONLINE · ${g.activeFriendlyCount()} ALLIES`, 'done')
      } else if (m.coreDestroyed) {
        this.syncCompactStrip(isCompact, `CORE LOST · ${aliveEnemiesNow} HOSTILES`, 'danger')
      } else if (uploadActive) {
        this.syncCompactStrip(
          isCompact,
          m.captureState === 'paused'
            ? 'CAPTURE PAUSED · COMMAND CORE'
            : `CAP CORE ${Math.round(m.captureProgress * 100)}%`,
          'active',
          m.captureProgress,
          'active',
        )
      } else {
        const downSubs =
          (m.subsystemsDestroyed.aa ? 1 : 0) +
          (m.subsystemsDestroyed.comms ? 1 : 0) +
          (m.subsystemsDestroyed.power ? 1 : 0)
        this.syncCompactStrip(isCompact, `SUBS ${downSubs}/3 · CORE · ${aliveEnemiesNow} HOSTILES`)
      }
    } else if (m.failed) {
      this.syncCompactStrip(isCompact, 'CONTRACT FAILED', 'danger')
    } else if (m.completed) {
      this.syncCompactStrip(isCompact, 'CONTRACT COMPLETE', 'done')
    } else if (m.vipPhase === 'evac_hold') {
      this.syncCompactStrip(
        isCompact,
        `HVT EVAC ${Math.ceil(m.vipEvacTimeRemaining)}s`,
        'danger',
        m.vipEvacProgress,
        'danger',
      )
    } else if (uploadActive) {
      this.syncCompactStrip(
        isCompact,
        `${isBlueprint ? 'BLUEPRINT' : 'UPLOAD'} ${Math.round(m.uploadProgress * 100)}%`,
        'active',
        m.uploadProgress,
        'active',
      )
    } else if (m.exfilUnlocked) {
      this.syncCompactStrip(isCompact, 'EXFIL READY · REACH HELIPAD', 'done')
    } else {
      const doneCount =
        (m.infiltrated ? 1 : 0) + (uploadDone ? 1 : 0) + (m.hvtEliminated ? 1 : 0)
      const nextStep = !m.infiltrated
        ? 'BREACH COMPOUND'
        : !uploadDone && !(isBlueprint && m.blueprintDestroyed)
          ? isBlueprint
            ? 'BLUEPRINT VAULT'
            : 'MAINFRAME UPLOAD'
          : !m.hvtEliminated
            ? 'ELIMINATE HVT'
            : 'EXTRACTION'
      this.syncCompactStrip(
        isCompact,
        `${doneCount}/3 OBJ · ${nextStep}`,
        m.vipPhase === 'breakout' ? 'danger' : '',
      )
    }

    // 3D Projected Objective Waypoints
    const mfLabel = isStronghold ? 'COMMAND CORE' : isBlueprint ? 'BLUEPRINT VAULT' : 'MAINFRAME'
    if (mfLabel !== this.lastWpMainframeLabel) {
      this.wpMainframeLabelEl.textContent = this.lastWpMainframeLabel = mfLabel
    }
    const mfTerm = g.sector.terminals.find((t) => t.id === (isStronghold ? 'core' : 'mainframe'))
    const hideCoreWp = isStronghold
      ? uploadDone || m.coreDestroyed || baseCratered
      : uploadDone || m.blueprintDestroyed || baseCratered || m.failed
    if (mfTerm && !hideCoreWp) {
      _mPos.set(mfTerm.pos.x, mfTerm.pos.y + 2.55, mfTerm.pos.z)
      this.projectWaypoint(this.wpMainframeEl, this.wpMainframeDistEl, _mPos)
    } else {
      this.projectWaypoint(this.wpMainframeEl, this.wpMainframeDistEl, null)
    }

    const hvtBot =
      !isStronghold && !m.hvtEliminated && !m.failed
        ? g.bots.find((b) => b.ai.isHvt && b.anatomy.alive && !b.ai.extracted)
        : undefined
    if (hvtBot) {
      const hvtShort = isBlueprint ? 'ARCHITECT' : 'DIRECTOR'
      const wpLabel =
        m.vipPhase === 'evac_hold'
          ? `HVT · ${m.vipEvacLabel} ${Math.ceil(m.vipEvacTimeRemaining)}s`
          : m.vipPhase === 'breakout'
            ? `HVT → ${m.vipEvacLabel}`
            : m.vipPhase === 'bunker'
              ? 'HVT · BUNKERED'
              : `HVT · ${hvtShort}`
      if (wpLabel !== this.lastWpHvtLabel) {
        this.wpHvtLabelEl.textContent = this.lastWpHvtLabel = wpLabel
      }
      if (vipUrgent !== this.lastWpHvtUrgent) {
        this.lastWpHvtUrgent = vipUrgent
        this.wpHvtEl.classList.toggle('urgent', vipUrgent)
      }
      _mPos.copy(hvtBot.model.root.position)
      _mPos.y += 2.35
      this.projectWaypoint(this.wpHvtEl, this.wpHvtDistEl, _mPos)
    } else {
      this.projectWaypoint(this.wpHvtEl, this.wpHvtDistEl, null)
    }

    if (m.exfilUnlocked && !m.completed && !m.failed && g.sector.exfilPos) {
      _mPos.set(g.sector.exfilPos.x, 2.1, g.sector.exfilPos.z)
      this.projectWaypoint(this.wpExfilEl, this.wpExfilDistEl, _mPos)
    } else {
      this.projectWaypoint(this.wpExfilEl, this.wpExfilDistEl, null)
    }

    // Mission Complete / Failed Debrief Card
    const showDebrief = (m.completed || m.failed) && !m.dismissedDebrief
    const hideDebrief = !showDebrief
    if (hideDebrief !== this.lastDebriefHidden) {
      this.lastDebriefHidden = hideDebrief
      this.missionDebriefEl.hidden = hideDebrief
    }
    if (showDebrief) {
      const sectorCode = isStronghold ? 'SECTOR 04' : isBlueprint ? 'SECTOR 03' : 'SECTOR 02'
      const debriefKey = `${g.mode}:${m.failed}:${m.airstrikeUsed}:${m.strongholdOutcome}`
      if (debriefKey !== this.lastDebriefKey) {
        this.lastDebriefKey = debriefKey
        this.debriefCardEl.classList.toggle('failed', m.failed)
        this.debriefEyebrowEl.textContent = m.failed
          ? `CONTRACT FAILED // ${sectorCode}`
          : isStronghold
            ? `OPERATION COMPLETE // ${sectorCode}`
            : `CONTRACT COMPLETE // ${sectorCode}`
        this.debriefTitleEl.textContent = m.failed
          ? `${hvtName.toUpperCase()} ESCAPED`
          : isStronghold
            ? m.strongholdOutcome === 'captured'
              ? 'REDROCK STRONGHOLD CAPTURED'
              : m.strongholdOutcome === 'scorched_earth'
                ? 'REDROCK ANNIHILATED'
                : 'STRONGHOLD CLEARED'
            : isBlueprint
              ? m.airstrikeUsed
                ? 'IRONSPIRE CRATERED'
                : 'IRONSPIRE NEUTRALIZED'
              : 'BLACKGLASS NEUTRALIZED'
        this.debriefArchiveLabelEl.textContent = isStronghold
          ? 'PROTOTYPE CORE'
          : isBlueprint
            ? 'BLUEPRINT'
            : 'BIO ARCHIVE'
      }
      const ratingStr = m.failed ? 'FAILED' : m.rating
      if (ratingStr !== this.lastDebriefRating) {
        this.debriefRatingEl.textContent = this.lastDebriefRating = ratingStr
      }
      const timeStr = formatMissionTime(m.elapsedSec)
      if (timeStr !== this.lastDebriefTime) {
        this.debriefTimeEl.textContent = this.lastDebriefTime = timeStr
      }
      const killsStr = String(m.guardsEliminated).padStart(2, '0')
      if (killsStr !== this.lastDebriefKills) {
        this.debriefKillsEl.textContent = this.lastDebriefKills = killsStr
      }
      const archStr = isStronghold
        ? m.prototypeSecured
          ? 'SECURED · AEGIS BASE'
          : 'DESTROYED (LOST)'
        : isBlueprint
          ? m.blueprintStolen
            ? 'STOLEN (+BONUS)'
            : m.blueprintDestroyed
              ? 'DESTROYED (NO BONUS)'
              : 'INTACT'
          : uploadDone
            ? 'WIPED'
            : 'INTACT'
      if (archStr !== this.lastDebriefArchive) {
        this.lastDebriefArchive = archStr
        this.debriefArchiveEl.textContent = archStr
        this.debriefArchiveEl.className = isStronghold
          ? m.prototypeSecured
            ? 'ok'
            : 'fail'
          : isBlueprint
            ? m.blueprintStolen
              ? 'ok'
              : 'fail'
            : uploadDone
              ? 'ok'
              : 'fail'
      }
    }
  }

  private updateDesignatorHud(inFirstPerson: boolean) {
    const g = this.g
    const isNova = g.weaponId === 'novastrike'
    const show = (g.weaponId === 'airstrike' || isNova) && g.aiming && !g.held && inFirstPerson
    const hide = !show
    if (hide !== this.lastDesignatorHidden) {
      this.lastDesignatorHidden = hide
      this.designatorHudEl.hidden = hide
    }
    if (!show) return

    if (this.lastDesignatorNova !== isNova) {
      this.lastDesignatorNova = isNova
      this.designatorHudEl.classList.toggle('nova', isNova)
      this.desHeaderEl.textContent = isNova
        ? 'LD-9 NOVA // DRONE VAPORIZATION DESIGNATOR'
        : 'LD-9 VALKYRIE // LASER TARGET DESIGNATOR'
    }

    const as = g.airstrike
    const pv = as.preview
    const rangeStr = pv.valid ? `${pv.distance.toFixed(1)}m` : '---.-m'
    if (rangeStr !== this.lastDesRange) this.desRangeEl.textContent = this.lastDesRange = rangeStr

    const gridStr = pv.valid ? `${pv.point.x.toFixed(1)} / ${pv.point.z.toFixed(1)}` : '--- / ---'
    if (gridStr !== this.lastDesGrid) this.desGridEl.textContent = this.lastDesGrid = gridStr

    const novaDelivery = isNova ? g.resolvedNovaDelivery(true) : 'orbit'
    const flightStr = as.active
      ? isNova
        ? as.activeNovaDelivery === 'player'
          ? 'NOVA DRONE · PLAYER LAUNCHED'
          : 'NOVA DRONE · ORBITAL DIVE'
        : 'VALKYRIE FLIGHT · ATTACK RUN'
      : as.cooldown > 0
        ? isNova
          ? `NOVA DRONE · REARMING ${Math.ceil(as.cooldown)}s`
          : `VALKYRIE-1 · REARMING ${Math.ceil(as.cooldown)}s`
        : isNova
          ? novaDelivery === 'player'
            ? 'NOVA DRONE · PLAYER ROCKET READY'
            : 'NOVA DRONE · ORBITAL READY'
          : 'VALKYRIE-1 · ON STATION'
    if (flightStr !== this.lastDesFlight) this.desFlightEl.textContent = this.lastDesFlight = flightStr

    const statusStr = as.statusText
    if (statusStr !== this.lastDesStatus) this.desStatusEl.textContent = this.lastDesStatus = statusStr

    const statusCls = as.active
      ? 'desStatus inbound'
      : pv.mode === 'jammed'
        ? 'desStatus jammed'
        : pv.mode === 'danger'
          ? 'desStatus danger'
          : pv.mode === 'base'
            ? 'desStatus base'
            : 'desStatus'
    if (statusCls !== this.lastDesStatusCls) {
      this.desStatusEl.className = this.lastDesStatusCls = statusCls
    }
  }

  update() {
    const g = this.g
    const arch = g.archetype
    const inFirstPerson = !g.settings.third || g.camera.position.distanceTo(g.eye) <= 0.73
    this.compass()
    this.markers()
    this.updateMissionHud()
    this.updateDesignatorHud(inFirstPerson)
    this.ballistics()

    // Archetype badge & CSS accent
    if (this.archId !== arch.id) {
      this.archId = arch.id
      this.archNameEl.textContent = arch.name.toUpperCase()
      this.archTagEl.textContent = arch.tag
      document.documentElement.style.setProperty('--arch', arch.accentHex)
      this.btVigEl.style.background = `radial-gradient(ellipse 68% 72% at 50% 50%, transparent 46%, ${arch.btTint} 100%)`
      this.btVigEl.style.boxShadow = `inset 0 0 44px ${arch.btTint}`
    }
    let slotSelectionChanged = this.kit !== g.kit || this.lastAmmoMode !== g.ammoModeIndex
    if (!slotSelectionChanged) {
      for (let i = 0; i < WEAPON_GROUPS.length; i++) {
        if ((g.slotSelection[i] ?? 0) !== this.lastSlotSelection[i]) {
          slotSelectionChanged = true
          break
        }
      }
      if (
        !slotSelectionChanged &&
        g.weaponId === 'novastrike' &&
        g.resolvedNovaDelivery(true) !== this.lastNovaDelivery
      ) {
        slotSelectionChanged = true
      }
    }
    if (slotSelectionChanged) {
      this.refreshWeaponReadout()
    }

    // Vitals & Focus (Bullet Time)
    const healthStr = String(Math.ceil(g.health))
    if (healthStr !== this.lastHealth) this.healthEl.textContent = this.lastHealth = healthStr
    const armorStr = String(Math.ceil(g.armor))
    if (armorStr !== this.lastArmor) this.armorEl.textContent = this.lastArmor = armorStr
    const focusStr = String(Math.floor(g.focus))
    if (focusStr !== this.lastFocus) this.focusValEl.textContent = this.lastFocus = focusStr
    const hpTr = clampScale(g.health / 100)
    if (hpTr !== this.lastHpTr) this.hpEl.style.transform = this.lastHpTr = hpTr
    const blueTr = clampScale(g.armor / arch.maxArmor)
    if (blueTr !== this.lastBlueTr) this.blueEl.style.transform = this.lastBlueTr = blueTr
    const focusTr = clampScale(g.focus / arch.btMaxFocus)
    if (focusTr !== this.lastFocusTr) this.focusBarEl.style.transform = this.lastFocusTr = focusTr
    const killsStr = String(g.kills).padStart(2, '0')
    if (killsStr !== this.lastKills) this.killsEl.textContent = this.lastKills = killsStr

    if (this.lastHostile !== g.settings.hostile) {
      this.lastHostile = g.settings.hostile
      this.combatToggleEl.className = g.settings.hostile ? 'live' : 'passive'
      this.combatLabelEl.textContent = g.settings.hostile ? 'ENGAGING' : 'PASSIVE'
    }

    const isCrouched = g.crouching || g.crouch > 0.35
    if (this.lastCrouching !== isCrouched) {
      this.lastCrouching = isCrouched
      this.stanceBadgeEl.hidden = !isCrouched
    }

    // Bullet Time screen vignette & E slot indicator
    const btOp = !(g.bulletTimeBlend > 0.01) ? '0' : Math.min(1, g.bulletTimeBlend).toFixed(2)
    if (btOp !== this.lastBtOpacity) this.btVigEl.style.opacity = this.lastBtOpacity = btOp
    if (this.lastBtActive !== g.bulletTime) {
      this.lastBtActive = g.bulletTime
      this.btSlotEl.classList.toggle('active', g.bulletTime)
    }
    if (focusTr !== this.lastBtSlotTr) {
      this.lastBtSlotTr = focusTr
      this.btSlotBar.style.transform = focusTr
    }

    const damageOp = g.damage > 0 ? Math.min(1, g.damage * 1.8).toFixed(2) : '0'
    if (damageOp !== this.lastDamageOp) this.damageEl.style.opacity = this.lastDamageOp = damageOp

    const suppOp = g.suppression > 0.02 ? String(Math.min(1, g.suppression).toFixed(2)) : '0'
    if (suppOp !== this.lastSuppressionOp) this.suppressionEl.style.opacity = this.lastSuppressionOp = suppOp

    // Directional hit-indicator arcs pointing toward recent off-screen/on-screen threats
    const fwdX = -Math.sin(g.yaw)
    const fwdZ = -Math.cos(g.yaw)
    const rightX = Math.cos(g.yaw)
    const rightZ = -Math.sin(g.yaw)
    const px = g.renderPosition.x
    const pz = g.renderPosition.z
    for (let i = 0; i < this.hitArcNodes.length; i++) {
      const node = this.hitArcNodes[i]
      const cache = this.hitArcCache[i]
      const ind = g.hitIndicators[i]
      if (!ind) {
        if (cache.op !== '0') {
          cache.op = '0'
          node.style.opacity = '0'
        }
        continue
      }
      const dx = ind.pos.x - px
      const dz = ind.pos.z - pz
      const deg = Math.round((Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ) * 180) / Math.PI)
      const op = Math.min(1, (ind.ttl / ind.max) * 1.25).toFixed(2)
      if (cache.heavy !== ind.heavy) {
        cache.heavy = ind.heavy
        node.className = ind.heavy ? 'hitArc heavy' : 'hitArc'
      }
      if (cache.deg !== deg) {
        cache.deg = deg
        node.style.transform = `rotate(${deg}deg)`
      }
      if (cache.op !== op) {
        cache.op = op
        node.style.opacity = op
      }
    }

    // Nearby armed grenade (Frag / HE / Nova) OR incoming hostile rocket warning badge & directional arrow
    let warnPos: Vec | undefined
    let warnDist = Infinity
    let warnLabel = 'GRENADE'
    let warnCls = ''
    for (const rk of g.rockets) {
      if (rk.deflected || rk.team === 'friendly') continue
      const dx = rk.pos.x - px
      const dy = rk.pos.y - g.renderPosition.y
      const dz = rk.pos.z - pz
      const d = Math.hypot(dx, dy, dz)
      if (d > 56) continue
      // Warn if rocket is heading toward player OR close enough to splash!
      const headingToward = d > 1e-3 ? (-dx * rk.dir.x - dy * rk.dir.y - dz * rk.dir.z) / d : 1
      if ((headingToward > 0.35 || d < 16) && d < warnDist) {
        warnDist = d
        warnPos = rk.pos
        warnLabel = 'ROCKET'
        warnCls = 'rocket'
      }
    }
    if (!warnPos) {
      let bestDist = Infinity
      for (const gr of g.grenades) {
        if (!gr.fromPlayer && gr.team === 'friendly') continue
        const gKind = gr.kind ?? 'frag'
        const isHe = isHeGrenade(gKind)
        const dangerR =
          gKind === 'nova'
            ? (gr.blastRadius ?? g.settings.novaBlastRadius) + 2.2
            : isHe
              ? (gr.blastRadius ?? g.settings.heBlastRadius) + 2.8
              : 7.5
        const d = Math.hypot(gr.pos.x - px, gr.pos.y - g.renderPosition.y, gr.pos.z - pz)
        if (d < dangerR && d < bestDist) {
          bestDist = d
          warnPos = gr.pos
          warnDist = d
          warnLabel = gKind === 'nova' ? 'NOVA' : isHe ? 'HE BLAST' : 'GRENADE'
          warnCls = gKind === 'nova' ? 'nova' : isHe ? 'he' : ''
        }
      }
      for (const dr of g.novaDrones) {
        const isHe = dr.payload === 'he'
        const dangerR = dr.radius + (isHe ? 2.8 : 2.2)
        const d = Math.hypot(dr.targetPos.x - px, dr.targetPos.y - g.renderPosition.y, dr.targetPos.z - pz)
        if (d < dangerR && d < bestDist) {
          bestDist = d
          warnPos = dr.targetPos
          warnDist = d
          warnLabel = isHe ? 'HE DRONE' : 'NOVA'
          warnCls = isHe ? 'he' : 'nova'
        }
      }
    }
    const hideGrenade = !warnPos
    if (hideGrenade !== this.lastGrenadeHidden) {
      this.lastGrenadeHidden = hideGrenade
      this.grenadeWarnEl.hidden = hideGrenade
    }
    if (warnPos) {
      if (warnLabel !== this.lastGrenadeLabel) {
        this.grenadeLabelEl.textContent = this.lastGrenadeLabel = warnLabel
      }
      if (warnCls !== this.lastGrenadeWarnCls) {
        this.lastGrenadeWarnCls = warnCls
        this.grenadeWarnEl.className = warnCls
      }
      const distStr = `${warnDist.toFixed(1)}m`
      if (distStr !== this.lastGrenadeDist) this.grenadeDistEl.textContent = this.lastGrenadeDist = distStr
      const dx = warnPos.x - px
      const dz = warnPos.z - pz
      const deg = Math.round((Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ) * 180) / Math.PI)
      const rot = `rotate(${deg}deg)`
      if (rot !== this.lastGrenadeRot) this.grenadeArrowEl.style.transform = this.lastGrenadeRot = rot
    }

    // Hitmarker & anatomical callout
    const hitOp = g.hit > 0 ? Math.min(1, g.hit * 8).toFixed(2) : '0'
    if (hitOp !== this.lastHitOpacity) this.hitEl.style.opacity = this.lastHitOpacity = hitOp
    const hitCol = g.hitKind === 'critical' ? '#ff4028' : g.hitKind === 'armor' ? '#75e7ff' : 'white'
    if (hitCol !== this.lastHitColor) this.hitEl.style.color = this.lastHitColor = hitCol
    const hitTr = `translate(-50%, -50%) scale(${g.lethal ? 1.25 : 1})`
    if (hitTr !== this.lastHitTransform) this.hitEl.style.transform = this.lastHitTransform = hitTr

    if (g.hitCalloutTimer > 0 && g.hitCallout) {
      if (g.hitCallout !== this.lastCalloutText) {
        this.calloutEl.textContent = this.lastCalloutText = g.hitCallout
      }
      const callOp = Math.min(1, g.hitCalloutTimer * 2.2).toFixed(2)
      if (callOp !== this.lastCalloutOpacity) {
        this.calloutEl.style.opacity = this.lastCalloutOpacity = callOp
      }
      const callCls = g.lethal
        ? g.hitGrace
          ? 'vital grace'
          : 'vital'
        : g.hitKind === 'armor'
          ? 'armor'
          : 'clot'
      if (callCls !== this.lastCalloutClass) {
        this.calloutEl.className = this.lastCalloutClass = callCls
      }
    } else if (this.lastCalloutOpacity !== '0') {
      this.calloutEl.style.opacity = this.lastCalloutOpacity = '0'
    }

    const reticleHidden = g.aiming && inFirstPerson
    if (reticleHidden !== this.lastReticleHidden) {
      this.lastReticleHidden = reticleHidden
      this.reticleEl.hidden = reticleHidden
    }
    const wId = g.weaponId
    const hideOracle =
      wId !== 'sr01' || !!g.held || g.redeployActive || g.speeder.isRiding
    if (hideOracle !== this.lastOracleHidden) {
      this.lastOracleHidden = hideOracle
      this.oracleHudEl.hidden = hideOracle
    }
    if (!hideOracle) {
      const scan = g.oracleScan
      if (scan.payloadLabel !== this.lastOraclePayload) {
        this.oraclePayloadEl.textContent = this.lastOraclePayload = scan.payloadLabel
      }
      if (scan.detailLabel !== this.lastOracleDetail) {
        this.oracleDetailEl.textContent = this.lastOracleDetail = scan.detailLabel
      }
      if (scan.accentCss !== this.lastOracleAccent) {
        this.lastOracleAccent = scan.accentCss
        this.oracleHudEl.style.setProperty('--oracle-accent', scan.accentCss)
      }
      const orCls = `${g.aiming ? 'ads' : 'hip'}${scan.locked ? ' locked' : ''}${scan.blocked ? ' blocked' : ''}`
      if (orCls !== this.lastOracleCls) {
        this.oracleHudEl.className = this.lastOracleCls = orCls
      }
    }
    const crouchTighten = 1 - g.crouch * 0.32
    const rawSpread =
      (wId === 'sg12'
        ? g.ammoModeId === 'breacher'
          ? 5 + g.kick * 6
          : 12 + g.kick * 8
        : wId === 'm90'
          ? g.kick * 4 + g.motion * 1.5
          : wId === 'sr01'
            ? g.kick * 3.8 + g.motion * 1.5
            : wId === 'm77'
              ? 4.5 + g.kick * 5 + g.motion * 1.8
              : wId === 'p42'
              ? g.kick * 4.5 + g.motion * 1.8
              : g.kick * 7 + g.motion * 3) * crouchTighten
    const spread = `${Math.round(rawSpread * 20) / 20}px`
    if (spread !== this.lastSpread) {
      this.lastSpread = spread
      this.reticleEl.style.setProperty('--spread', spread)
    }

    const msg = g.reinforcePrime
      ? `DESIGNATING ORBITAL DROP ZONE (×${g.settings.reinforcementSize})  ·  ${Math.round(g.reinforcements.preview.distance)}m${g.reinforcements.preview.snapped ? ' · OUTDOOR LZ' : ''}  ·  RELEASE [X] / [LMB] DROP  ·  [RMB] CANCEL`
      : g.grenadePrime
        ? g.grenadePrime.kind === 'nova'
          ? `DESIGNATING ${grenadeSpec('nova').code} (${g.resolvedNovaDelivery(false) === 'orbit' ? 'ORBITAL DRONE' : 'ROCKET DRONE'})  ·  RELEASE [G] / [LMB] LAUNCH  ·  [R] MODE  ·  [RMB] CANCEL`
          : isDroneGrenade(g.grenadePrime.kind)
            ? `DESIGNATING ${grenadeSpec(g.grenadePrime.kind).code} (${g.grenadePrime.kind === 'he_strike' ? 'ORBITAL DRONE' : 'ROCKET DRONE'})  ·  ${Math.round(g.grenadePreviewRange)}m  ·  RELEASE [G] / [LMB] LAUNCH  ·  [R] MODE  ·  [RMB] CANCEL`
            : g.grenadePrime.cooking
              ? `COOKING ${grenadeSpec(g.grenadePrime.kind).code}  ·  ${Math.round(g.grenadePreviewRange)}m  ·  ${Math.max(0, g.grenadePrime.fuse).toFixed(1)}s  ·  RELEASE [G] TO THROW`
              : `AIMING ${grenadeSpec(g.grenadePrime.kind).code}  ·  ${Math.round(g.grenadePreviewRange)}m  ·  RELEASE [G] THROW  ·  [LMB / R] COOK  ·  [RMB] CANCEL`
        : g.notice > 0
          ? g.message
          : g.held
            ? 'LMB  Throw   ·   F  Drop'
            : g.reload > 0
              ? 'Reloading'
              : (wId === 'airstrike' || wId === 'novastrike') && !g.aiming
                ? g.airstrike.statusText
                : g.guarding
                  ? wId === 'saber'
                    ? 'Saber Guard · Deflect'
                    : 'Guarding'
                  : g.bulletTime
                    ? `BULLET TIME  ·  ${Math.round(g.worldScale * 100)}%`
                    : ''
    if (msg !== this.lastMessage) this.messageEl.textContent = this.lastMessage = msg

    const helpHidden = !g.settings.hints
    if (helpHidden !== this.lastHelpHidden) {
      this.lastHelpHidden = helpHidden
      this.helpEl.hidden = helpHidden
    }

    const gun = g.currentFirearmOrNull()
    const meta = weaponForKit(g.kit)
    let magRatio = 1
    let magCol = meta.barColor
    if (gun) {
      const ammoStr = g.settings.infiniteAmmo ? '∞' : String(g.mags[g.kit])
      if (ammoStr !== this.lastAmmoText) this.ammoValEl.textContent = this.lastAmmoText = ammoStr
      magRatio = g.settings.infiniteAmmo ? 1 : g.mags[g.kit] / gun.magSize
      magCol = g.settings.infiniteAmmo ? '#5cf4ff' : gun.barColor
    } else if (wId === 'airstrike' || wId === 'novastrike') {
      const as = g.airstrike
      const ammoStr = as.active ? 'INB' : as.cooldown > 0 ? `${Math.ceil(as.cooldown)}s` : 'RDY'
      if (ammoStr !== this.lastAmmoText) this.ammoValEl.textContent = this.lastAmmoText = ammoStr
      magRatio = as.active
        ? 1
        : as.cooldown > 0
          ? 1 - as.cooldown / Math.max(1, as.cooldownDuration || AIRSTRIKE_COOLDOWN_SEC)
          : 1
      magCol = as.active
        ? wId === 'novastrike'
          ? '#5cf4ff'
          : '#ff3824'
        : as.preview.mode === 'base'
          ? wId === 'novastrike'
            ? '#7ef8ff'
            : '#4ef2a4'
          : as.cooldown > 0
            ? '#ffb438'
            : meta.barColor
    } else if (wId === 'saber') {
      magRatio = Math.max(0.04, g.saberDeploy)
      magCol = g.saberFlare > 0.55 ? '#b4ffff' : saberMeta.barColor
    } else if (meta.usesEnergy) {
      const manaStr = String(Math.floor(g.mana))
      if (manaStr !== this.lastAmmoText) this.ammoValEl.textContent = this.lastAmmoText = manaStr
      magRatio = g.mana / 100
      magCol = meta.barColor
    }
    const magTr = clampScale(magRatio)
    if (magTr !== this.lastMagBarTr) {
      this.lastMagBarTr = magTr
      this.magBar.style.transform = magTr
    }
    if (magCol !== this.lastMagBarBg) {
      this.lastMagBarBg = magCol
      this.magBar.style.backgroundColor = magCol
    }

    const dashMax = arch.id === 'reaper' ? 1.2 : 1.6
    const rushTr = clampScale(1 - g.cooldown / dashMax)
    if (rushTr !== this.lastRushTr) {
      this.lastRushTr = rushTr
      this.rushBar.style.transform = rushTr
    }

    // Player Throwable Grenade HUD slot ([G] Throw / Cook · [T] Cycle Frag / HE / Nova)
    const activeGKind = g.grenadePrime ? g.grenadePrime.kind : g.selectedGrenade
    const gSpec = grenadeSpec(activeGKind)
    if (this.lastGrenadeSlotKind !== activeGKind) {
      this.lastGrenadeSlotKind = activeGKind
      this.grenadeSlotEl.dataset.grenade = activeGKind
      this.grenadeSlotEl.style.setProperty('--grenade-accent', gSpec.accentColor)
      if (this.grenadeIconUseEl.getAttribute('href') !== gSpec.icon) {
        this.grenadeIconUseEl.setAttribute('href', gSpec.icon)
      }
      this.grenadeTagEl.textContent = gSpec.hudTag
    }
    const gRem = g.remainingGrenades(activeGKind)
    const gCountText = formatGrenadeCount(gRem)
    if (gCountText !== this.lastGrenadeCountText) {
      this.grenadeCountEl.textContent = this.lastGrenadeCountText = gCountText
    }
    const gEmpty = gRem <= 0
    if (gEmpty !== this.lastGrenadeEmpty) {
      this.lastGrenadeEmpty = gEmpty
      this.grenadeSlotEl.classList.toggle('empty', gEmpty)
    }
    const gAiming = !!g.grenadePrime && !g.grenadePrime.cooking
    if (gAiming !== this.lastGrenadeAiming) {
      this.lastGrenadeAiming = gAiming
      this.grenadeSlotEl.classList.toggle('aiming', gAiming)
    }
    const gCooking = !!g.grenadePrime && g.grenadePrime.cooking
    if (gCooking !== this.lastGrenadeCooking) {
      this.lastGrenadeCooking = gCooking
      this.grenadeSlotEl.classList.toggle('cooking', gCooking)
    }
    const gBarRatio = g.grenadePrime
      ? Math.max(0, g.grenadePrime.fuse / g.grenadePrime.maxFuse)
      : g.grenadeCooldown > 0
        ? Math.max(0, 1 - g.grenadeCooldown / 0.34)
        : gEmpty
          ? 0
          : 1
    const gFuseTr = clampScale(gBarRatio)
    if (gFuseTr !== this.lastGrenadeFuseTr) {
      this.lastGrenadeFuseTr = gFuseTr
      this.grenadeFuseBarEl.style.transform = gFuseTr
    }

    // Friendly Orbital Reinforcements HUD slot ([X] Tap / Hold to Designate Drop Pods)
    const rf = g.reinforcements
    const activeAllies = g.activeFriendlyCount()
    const podInbound = rf.hasActiveDropPods
    const maxCd = g.isMissionMode ? FRIENDLY_MISSION_COOLDOWN_SEC : FRIENDLY_SANDBOX_DEBOUNCE_SEC
    const rTag = g.reinforcePrime
      ? 'AIM LZ'
      : podInbound
        ? 'INBOUND'
        : rf.friendlyCooldown > 0
          ? `${Math.ceil(rf.friendlyCooldown)}s`
          : 'PODS'
    if (rTag !== this.lastReinforceTag) {
      this.reinforceTagEl.textContent = this.lastReinforceTag = rTag
    }
    const rCount = activeAllies > 0 ? `${activeAllies}·∞` : `×${g.settings.reinforcementSize}`
    if (rCount !== this.lastReinforceCount) {
      this.reinforceCountEl.textContent = this.lastReinforceCount = rCount
    }
    const rCls = g.reinforcePrime
      ? 'slot aiming'
      : podInbound
        ? 'slot inbound'
        : !g.canCallFriendlyReinforcements()
          ? 'slot cooldown'
          : 'slot'
    if (rCls !== this.lastReinforceCls) {
      this.reinforceSlotEl.className = this.lastReinforceCls = rCls
    }
    const rRatio = podInbound
      ? 1
      : rf.friendlyCooldown > 0 && maxCd > 0
        ? Math.max(0, 1 - rf.friendlyCooldown / maxCd)
        : g.canCallFriendlyReinforcements()
          ? 1
          : 0.25
    const rBarTr = clampScale(rRatio)
    if (rBarTr !== this.lastReinforceBarTr) {
      this.lastReinforceBarTr = rBarTr
      this.reinforceBarEl.style.transform = rBarTr
    }

    // Tactical Friendly Squad Command Slot ([Z] / [C])
    const showSquadOrder = g.isOpenWorldMode || activeAllies > 0 || g.squadOrderActive
    const hideSquadOrder = !showSquadOrder
    if (hideSquadOrder !== this.lastSquadOrderHidden) {
      this.lastSquadOrderHidden = hideSquadOrder
      this.squadOrderSlotEl.hidden = hideSquadOrder
    }
    if (showSquadOrder) {
      const ordTag = g.squadOrderMode.toUpperCase()
      if (ordTag !== this.lastSquadOrderTag) {
        this.squadOrderTagEl.textContent = this.lastSquadOrderTag = ordTag
      }
      const ordCount = activeAllies > 0 ? `×${activeAllies}/${g.friendlyCap()}` : 'AEGIS'
      if (ordCount !== this.lastSquadOrderCount) {
        this.squadOrderCountEl.textContent = this.lastSquadOrderCount = ordCount
      }
      const ordCls =
        g.squadOrderMode === 'assault'
          ? 'slot orderActive'
          : g.squadOrderMode === 'hold'
            ? 'slot orderHold'
            : g.squadOrderMode === 'follow'
              ? 'slot orderFollow'
              : 'slot'
      if (ordCls !== this.lastSquadOrderCls) {
        this.squadOrderSlotEl.className = this.lastSquadOrderCls = ordCls
      }
    }

    // Compact Open-World Corner Radar (Sectors 04 & 05) + Full [Tab] Strategic Battle Map Overlay (all sectors)
    const showMiniRadar = g.isOpenWorldMode && !g.tacticalMapOpen
    const hideMiniRadar = !showMiniRadar
    if (hideMiniRadar !== this.lastMiniRadarHidden) {
      this.lastMiniRadarHidden = hideMiniRadar
      this.miniRadarWrapEl.hidden = hideMiniRadar
    }
    const hideTmap = !g.tacticalMapOpen
    if (hideTmap !== this.lastTmapHidden) {
      this.lastTmapHidden = hideTmap
      this.tacticalMapOverlayEl.hidden = hideTmap
      if (hideTmap) {
        this.mapDropMode = false
        this.mapSlingMode = false
        this.mapBeaconMode = false
        this.tmapDropModeBtnEl.classList.remove('dropArmed')
        this.tmapDropModeBtnEl.textContent = 'Drop Pod LZ'
        this.tmapSlingModeBtnEl.classList.remove('dropArmed')
        this.tmapSlingModeBtnEl.textContent = 'Orbital Sling'
        this.tmapBeaconModeBtnEl.classList.remove('dropArmed')
        this.tmapBeaconModeBtnEl.textContent = 'Rally Beacon'
        this.tacticalMapCanvasEl.style.cursor = ''
        this.mapDragging = false
        this.mapDragged = false
        this.resetTmapHover()
        this.tmapInspectorEl.hidden = true
        this.hooks?.onTacticalMapHidden?.()
      } else {
        const isOw = !!g.sector.openWorld
        this.resetTmapHover()
        this.tmapTitleEl.textContent = `TACTICAL MAP // ${g.sector.title.toUpperCase()}`
        this.tmapFrontierBarEl.hidden = !g.territory.active
        this.tmapHintEl.hidden = !g.territory.active
        this.tmapJoinFrontBtnEl.hidden = !isOw
        this.tmapDropModeBtnEl.hidden = !isOw
        this.tmapSlingModeBtnEl.hidden = !isOw
        this.tmapBeaconModeBtnEl.hidden = !isOw
        this.tmapCenterBtnEl.hidden = !isOw
        this.tmapZoomResetBtnEl.hidden = !isOw
        this.tmapSaveBtnEl.hidden = !isOw
        this.tmapLoadBtnEl.hidden = !isOw
        this.tmapLoadBtnEl.disabled = !hasOpenWorldSave()
        this.tmapZoomResetBtnEl.textContent = `${this.mapView.zoom.toFixed(1)}×`
        this.refreshOpenWorldInspector(true)
        renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
      }
    }
    this.mapFrameTick++
    if (showMiniRadar && this.mapFrameTick % 3 === 0) {
      renderTacticalMap(this.miniRadarCanvasEl, g, false)
    }
    if (!hideTmap) {
      const fStr = `AEGIS ${activeAllies}/${g.friendlyCap()} · HOSTILE ${g.activeEnemyCount()}`
      if (fStr !== this.lastTmapForces) {
        this.tmapForcesEl.textContent = this.lastTmapForces = fStr
      }
      if (g.territory.active) {
        const tr = g.territory
        const omRate = g.sector.openWorld
          ? g.sector.openWorld.director.getPerks(tr, g.sector.stronghold?.getFriendlyHarvesterRate()).passiveSupplyPerMin
          : 0
        const frontTarget = g.sector.openWorld?.director.aegisFrontTargetBaseId
          ? tr.getBase(g.sector.openWorld.director.aegisFrontTargetBaseId)?.spec.shortName
          : undefined
        const frontTag = frontTarget ? ` · FRONT: ${frontTarget}` : ''
        const tStat =
          omRate > 0
            ? `CONTROL ${tr.controlPct}% · OM ${tr.warSupplies} (+${omRate}/m) · ${tr.capturedCount}/${tr.bases.length}${frontTag}`
            : `CONTROL ${tr.controlPct}% · OM ${tr.warSupplies} · CAPTURED ${tr.capturedCount}/${tr.bases.length}${frontTag}`
        if (tStat !== this.lastTmapTerritoryStats) {
          this.tmapTerritoryStatsEl.textContent = this.lastTmapTerritoryStats = tStat
        }
        if (g.garrisonsRallied !== this.lastGarrisonsRallied) {
          this.lastGarrisonsRallied = g.garrisonsRallied
          this.tmapRallyBtnEl.textContent = g.garrisonsRallied ? 'Hold Garrisons' : 'Rally Garrisons'
          this.tmapRallyBtnEl.classList.toggle('active', g.garrisonsRallied)
        }
      }
      if (this.mapFrameTick % 2 === 0) {
        if (g.sector.openWorld) this.refreshOpenWorldInspector(false)
        renderTacticalMap(this.tacticalMapCanvasEl, g, true, this.hoveredMapId, this.mapView)
      }
    }

    // Sector 06 Exo-Thruster Gauge, Overdrive Badge & Orbital Drop-Pod Redeploy Altitude Banner
    const showThruster = g.isSuperMobilityActive
    if (showThruster !== this.lastThrusterVisible) {
      this.lastThrusterVisible = showThruster
      this.thrusterRowEl.hidden = !showThruster
    }
    if (showThruster) {
      const tv = String(Math.round(g.thrusterFuel))
      if (tv !== this.lastThrusterVal) {
        this.lastThrusterVal = tv
        this.thrusterValEl.textContent = tv
        this.thrusterBarEl.style.transform = clampScale(g.thrusterFuel / 100)
      }
    }
    const mobTag = g.speeder.isRiding
      ? g.speeder.boosting
        ? 'VX-SKIFF BOOST'
        : 'VX-SKIFF'
      : g.gliding
        ? 'EXO-GLIDE'
        : g.overdriveBlend > 0.35
          ? 'OVERDRIVE'
          : ''
    if (mobTag !== this.lastMobilityText) {
      this.lastMobilityText = mobTag
      this.mobilityBadgeEl.hidden = !mobTag
      if (mobTag) this.mobilityBadgeEl.textContent = mobTag
    }
    const showSpeeder = g.speeder.isRiding
    if (showSpeeder !== this.lastSpeederVisible) {
      this.lastSpeederVisible = showSpeeder
      this.speederHudEl.hidden = !showSpeeder
    }
    if (showSpeeder) {
      const spStr = `${Math.round(Math.abs(g.speeder.speed))} M/S`
      if (spStr !== this.lastSpeederSpeed) {
        this.lastSpeederSpeed = spStr
        this.speederSpeedEl.textContent = spStr
      }
      const spTag =
        g.speeder.state === 'printing'
          ? 'AEGIS VX-SKIFF // PRINTING'
          : g.speeder.boosting
            ? 'AEGIS VX-SKIFF // AFTERBURNER'
            : 'AEGIS VX-SKIFF // CRUISE'
      if (spTag !== this.lastSpeederTag) {
        this.lastSpeederTag = spTag
        this.speederTagEl.textContent = spTag
      }
      if (g.speeder.boosting !== this.lastSpeederBoosting) {
        this.lastSpeederBoosting = g.speeder.boosting
        this.speederHudEl.classList.toggle('boosting', g.speeder.boosting)
      }
      const boostTr = clampScale(g.speeder.boostFuel / 100)
      if (boostTr !== this.lastSpeederBoostTr) {
        this.speederBoostBarEl.style.transform = this.lastSpeederBoostTr = boostTr
      }
    }
    if (g.redeployActive !== this.lastRedeployVisible) {
      this.lastRedeployVisible = g.redeployActive
      this.redeployHudEl.hidden = !g.redeployActive
    }
    if (g.redeployActive) {
      if (g.redeployLabel !== this.lastRedeployLabel) {
        this.lastRedeployLabel = g.redeployLabel
        this.redeployTitleEl.textContent = g.redeployLabel
      }
      const altStr = `${Math.round(g.redeployAltitude)}m`
      if (altStr !== this.lastRedeployAlt) {
        this.lastRedeployAlt = altStr
        this.redeployAltEl.textContent = altStr
      }
    }

    const showDebug = !!g.settings.debugOverlay
    if (showDebug !== this.lastDebugHudVisible) {
      this.lastDebugHudVisible = showDebug
      this.debugHudEl.hidden = !showDebug
    }
    if (this.qdOpen) {
      this.qdTelemetryTick++
      if (this.qdTelemetryTick % 6 === 0) {
        const spd = Math.hypot(g.velocity.x, g.velocity.z)
        const dUse = g.destruction.getUsageCounts()
        this.qdTelemetryEl.textContent = `${spd.toFixed(1)}m/s · Y${g.renderPosition.y.toFixed(1)} · ${activeAllies}A/${g.activeEnemyCount()}E · CSG ${dUse.carves}`
      }
    }
    if (showDebug) {
      const t = g.telemetry
      const aliveEnemies = g.activeEnemyCount()
      const aliveFriendlies = g.activeFriendlyCount()
      const seed = g.getSeed()
      const lastThrow = t.lastPlayerThrow()
      const throwLine = lastThrow
        ? `LAST THROW: ${lastThrow.kind.toUpperCase()} ${lastThrow.range.toFixed(1)}m (err ${lastThrow.error.toFixed(2)}m)`
        : 'LAST THROW: —'
      let owLine = ''
      if (g.sector.openWorld) {
        const tel = g.sector.openWorld.getTelemetry()
        const dUse = g.destruction.getUsageCounts()
        owLine =
          `\nWORLD: LOD0/1/2 ${tel.terrain.lod0}/${tel.terrain.lod1}/${tel.terrain.lod2} · HF ${tel.terrain.activeHeightfields} · CRATERS ${tel.terrain.totalCraters}` +
          `\nCELLS: BASES ${tel.cells.basesHydrated}/${tel.cells.basesTotal} · POIs ${tel.cells.poisHydrated}/${tel.cells.poisTotal} · A-LIFE ${tel.director.hydratedSquads}h/${tel.director.virtualSquads}v · CLASH ${tel.director.skirmishes} · CSG ${dUse.carves}/${dUse.maxCarves}`
      }
      const recent = t.events
        .slice(-3)
        .map((ev) => `[${ev.time.toFixed(1)}s] ${ev.detail}`)
        .join('\n')
      const html =
        `<b>TACTICAL DEBUG [F3]</b> · ${g.mode.toUpperCase()} · SEED ${seed === null ? 'RAND' : seed}\n` +
        `ENEMIES ${aliveEnemies} · ALLIES ${aliveFriendlies} · PODS ${g.reinforcements.activePodCount} · QRF ${g.reinforcements.activeGunshipCount}\n` +
        `RK ${t.rocketsFired} fired / <em>${t.rocketsHeld + t.rocketsAborted} held</em> · FRAGS ${t.grenadesFired} fired / <em>${t.grenadesHeld + t.grenadesAborted} held</em>\n` +
        `${throwLine}${owLine}` +
        (recent ? `\n${recent}` : '')
      if (html !== this.lastDebugHudHtml) {
        this.lastDebugHudHtml = html
        this.debugHudEl.innerHTML = html
      }
    }
  }
}
