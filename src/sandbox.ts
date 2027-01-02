import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Vec, shadow } from './art'
import { range, propModel } from './range'
import { compound } from './compound'
import { vault } from './vault'
import { redrock } from './redrock'
import { frontier } from './frontier'
import { openworld } from './openworld'
import {
  resolveHardwareDamage,
  type BaseOwnership,
  type SubsystemHitResult,
  type TurretHitResult,
  type TurretTargetCandidate,
} from './stronghold'
import {
  DEFAULT_OPEN_WORLD_OPTIONS,
  clearOpenWorldSave,
  loadOpenWorldFromStorage,
  saveOpenWorldToStorage,
  validateOpenWorldSave,
  type OpenWorldSandboxOptions,
  type OpenWorldSaveData,
} from './world/worldSave'
import { OPEN_WORLD_BASE_MAP, sampleTerrainHeight } from './world/terrainField'
import type { VirtualSquad } from './world/worldDirector'
import type { BaseRepairQuote } from './world/baseRepair'
import {
  getSectorMeta,
  isMissionSector,
  type BaseAirstrikeZone,
  type BotSpawnSpec,
  type InteractiveTerminal,
  type SectorId,
  type SectorInstance,
} from './sector'
import { MissionController, type MissionBotView } from './mission'
import { TerritoryController } from './territory'
import {
  AIRSTRIKE_COOLDOWN_SEC,
  AirstrikeController,
  type AirstrikeImpactEvent,
  type AirstrikeOrdnance,
} from './airstrike'
import {
  POD_COVER_ID_BASE,
  QRF_CALL_DURATION_SEC,
  ReinforcementController,
  type PodDeployEvent,
  type PodImpactEvent,
  type QrfDeployEvent,
} from './reinforcements'
import { OmnimatterSpeeder } from './speeder'
import { PlayerDropPod } from './playerPod'
import {
  DestructibleEnvironment,
  getDestructiblePrewarmMaterials,
  type BarrierStage,
  type DestructibleHitResult,
} from './destructibles'
import { WorldDestructionSystem } from './destruction'
import { SeededRng } from './rng'
import {
  CombatTelemetry,
  DebugOverlay,
  type DebugBotSnapshot,
  type DebugGrenadeSnapshot,
  type GrenadeRejectReason,
  type RocketRejectReason,
} from './debug'
import {
  buildGrenadeInventory,
  fixedDroneDelivery,
  formatGrenadeCount,
  GRENADE_ORDER,
  GRENADE_SPECS,
  grenadeSpec,
  isDroneGrenade,
  isHeGrenade,
  nextGrenadeKind,
  type GrenadeKind,
  type GrenadeSpec,
  type GrenadeSupplyMode,
  type NovaDeliveryMode,
  type ResolvedNovaDelivery,
} from './grenades'
import {
  ROLES,
  ROLE_ORDER,
  applyBisectionHalf,
  applyCharredRig,
  applyCryoFreezeRig,
  applyDisintegrateRig,
  clearBisectionRig,
  clearCharredRig,
  clearCryoFreezeRig,
  clearDisintegrateRig,
  createSoldierTarget,
  disposeSoldier,
  friendlyRoleForSlot,
  getCryoPrewarmMaterials,
  prewarmCryoAssets,
  resetSoldierPose,
  restoreStumpMaterials,
  setCryoCrackedRig,
  setSoldierMatrixAutoUpdate,
  updateCharredRigHeat,
  updateDisintegrateRig,
  type FriendlyResilience,
  type RoleSpec,
  type SoldierRig,
  type SoldierRole,
  type SoldierTeam,
  type SquadPreset,
} from './soldier'
import {
  Effects,
  type BolterVisual,
  type CasingKind,
  type DecalClipSupport,
  type GrenadeVisual,
  type NovaDroneVisual,
  type RocketVisual,
  type SawDiscVisual,
  type SingularityVisual,
  type SlagVisual,
  type SurfaceType,
} from './effects'
import {
  GoreSystem,
  type BloodSurfaceInfo,
  type DecalOverlayQuad,
  type DecalRayHit,
  type DecalReceiver,
  type SprayStyle,
  type StaticDecalTriQuery,
} from './gore'
import {
  OBJECT_IMPACT_CONFIG,
  resolveBodyWound,
  resolveGrazingProfile,
  resolveStructureDamage,
  resolveSurfaceImpact,
  type ImpactSurface,
  type WeaponImpactKind,
} from './impacts'
import {
  PLAYER_BOT_GROUPS,
  QUERY_NO_RAGDOLL,
  Ragdoll,
  type BoneId,
  type ImpactStyle,
  type RagdollImpactEvent,
} from './ragdoll'
import {
  AI_PROFILES,
  GRENADE_FOLLOW_SEC,
  GRENADE_WINDUP_SEC,
  ROCKET_WINDUP_SEC,
  SquadCoordinator,
  THREAT_PROFILES,
  computeGrenadeArc,
  createBotAI,
  findBestCover,
  findSafeVipCover,
  resetBotAI,
  type AILevel,
  type BotAI,
  type CoverObstacle,
  type GuardAlertState,
  type SquadHvtContext,
  type SquadMemberView,
  type ThreatTier,
} from './ai'
import { TacticalNav, computeSquadSeparation, type NavHazard } from './nav'
import {
  applySoldierPose,
  createLocomotion,
  currentEyeDrop,
  resetLocomotion,
  updateLocomotion,
  type SoldierLocomotion,
} from './locomotion'
import { archetypes, type ArchetypeId, type ArchetypeSpec } from './archetypes'
import {
  firearms,
  firearmForKit,
  firearmModeCount,
  isFirearmKit,
  isMeleeWeapon,
  kitForWeapon,
  resolveFirearmSpec,
  TOTAL_KITS,
  WEAPON_GROUPS,
  WEAPON_ORDER,
  weaponForKit,
  type AmmoModeId,
  type FirearmSpec,
  type HeadTrauma,
  type LimbDismember,
  type ResolvedFirearmSpec,
  type WeaponId,
} from './weapons'
import {
  createAnatomy,
  fracturedLegCount,
  isDowned,
  raycastAnatomy,
  renderedPartBounds,
  resetAnatomy,
  severedArmCount,
  severedLegCount,
  snapWoundAndComputeExit,
  stanceDrop,
  updateRigBoneMatrices,
  type AnatomyState,
  type DeathPoolMode,
  type HitSubPart,
  type HitZone,
  type LimbZone,
  type TorsoStage,
} from './anatomy'

export type VitalOverlayMode = 'bt' | 'always' | 'off'
export type CrouchMode = 'hold' | 'toggle'
export type ObjectiveHudMode = 'auto' | 'compact' | 'expanded' | 'hidden'
export type ResolvedObjectiveHudState = 'compact' | 'expanded' | 'hidden'
export type UnitMarkerMode = 'off' | 'minimal' | 'full'
export type EnemyReinforcementMode = 'missions' | 'all' | 'off'

export const CORPSE_DURATION_STEPS = [4, 7.5, 15, 30, 60, 180, 300, 900, Infinity] as const
export const RESPAWN_TIME_STEPS = [0.5, 1, 2, 3, 5, 7.5, 10, 15, 20, 30, 60] as const

export function formatCorpseDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'Always'
  if (seconds >= 60) {
    const mins = seconds / 60
    return Number.isInteger(mins) ? `${mins} min` : `${mins.toFixed(1)} min`
  }
  return `${seconds}s`
}

export const formatRespawnTime = formatCorpseDuration

function nearestStepIndex(steps: readonly number[], value: number): number {
  if (!Number.isFinite(value)) return steps.length - 1
  let bestIdx = 0
  let bestDiff = Infinity
  for (let i = 0; i < steps.length; i++) {
    if (!Number.isFinite(steps[i])) continue
    const diff = Math.abs(steps[i] - value)
    if (diff < bestDiff) {
      bestDiff = diff
      bestIdx = i
    }
  }
  return bestIdx
}

export function corpseDurationStepIndex(seconds: number): number {
  return nearestStepIndex(CORPSE_DURATION_STEPS, seconds)
}

export function respawnTimeStepIndex(seconds: number): number {
  return nearestStepIndex(RESPAWN_TIME_STEPS, seconds)
}

export const defaults = {
  archetype: 'vanguard' as ArchetypeId,
  squad: 'mixed' as SquadPreset,
  aiLevel: 'advanced' as AILevel,
  threatTier: 'supersoldier' as ThreatTier,
  enemyDamage: 1.0,
  enemyShotSpeed: 1.0,
  enemyFireRate: 1.0,
  enemyRockets: true,
  enemyCombos: true,
  bulletTimeScale: 0.22,
  vitalGrace: 1,
  gore: 1.3,
  corpseDuration: 300, // seconds (5 min default); Infinity = always keep ragdolls
  respawnTime: 7.5, // seconds before a killed opponent respawns in the sandbox
  vitalOverlay: 'bt' as VitalOverlayMode,
  speed: 5.4,
  sensitivity: 1,
  fov: 68,
  gravity: 21,
  jumpHeight: 3, // meters (configurable super-soldier jump apex height)
  dash: 7,
  recoil: 1,
  volume: 0.65,
  third: false,
  crouchMode: 'hold' as CrouchMode,
  hostile: false,
  respawn: true,
  god: false,
  hints: true,
  objectiveHud: 'auto' as ObjectiveHudMode,
  unitMarkers: 'off' as UnitMarkerMode,
  ballisticsHud: true,
  debugOverlay: false,
  tint: '#ff7824',
  quality: 1,
  grenadeSupply: 'unlimited' as GrenadeSupplyMode,
  heBlastRadius: 5.5, // meters (configurable High Explosive concussive demolition radius)
  novaBlastRadius: 4.5, // meters (configurable Forever War Nova exact vaporization sphere radius)
  novaDelivery: 'auto' as NovaDeliveryMode, // 'auto' (level default) | 'player' (shoulder rocket-drone) | 'orbit' (orbital drone from above)
  reinforcementSize: 4, // default 4-man orbital reinforcement fireteam (adjustable 1..8)
  friendlyResilience: 'standard' as FriendlyResilience, // 'standard' (mortal fireteam) | 'hardened' (2x) | 'supersoldier' (vitals-only)
  friendlyFire: false, // player -> friendly damage disabled by default for crisp Bullet Time flow
  enemyReinforcements: 'missions' as EnemyReinforcementMode, // 'missions' (Blackglass/Ironspire) | 'all' (+Sandbox auto-waves) | 'off'
  counterRaids: true, // Syndicate QRF counter-raids against captured bases in Sector 05 Iron Mesa Frontier
  // Sector 06 Open-World Sandbox tuning defaults
  patrolDensity: DEFAULT_OPEN_WORLD_OPTIONS.patrolDensity,
  syndicateAggression: DEFAULT_OPEN_WORLD_OPTIONS.syndicateAggression,
  corridorEvents: DEFAULT_OPEN_WORLD_OPTIONS.corridorEvents,
  freeSandboxRepairs: DEFAULT_OPEN_WORLD_OPTIONS.freeSandboxRepairs,
  redeployStyle: DEFAULT_OPEN_WORLD_OPTIONS.redeployStyle,
  superMobility: DEFAULT_OPEN_WORLD_OPTIONS.superMobility,
  overdriveMult: DEFAULT_OPEN_WORLD_OPTIONS.overdriveMult,
  // Studio / Playtester Command Center tunables (all neutral defaults)
  devToolsEnabled: true,
  infiniteAmmo: false,
  btDrainMult: 1.0,
  btRechargeMult: 1.0,
  playerDamageMult: 1.0,
  sprintMult: 1.0,
  exoFuelMult: 1.0,
  dashCooldownMult: 1.0,
  airstrikeCooldownMult: 1.0,
  podCooldownSec: 0,
  adsSensMult: 0.62,
  invertY: false,
  stealthDetectMult: 1.0,
  friendlyCapOverride: 0,
}

export type SandboxSettings = typeof defaults

type WeaponBloodProfile = {
  corpsePoolMode: DeathPoolMode
  nonVitalWallRange: number
  lethalWallRange: number
  nonVitalWallScale: number
  lethalWallScale: number
  nonVitalFloorScale: number
  corpsePoolScale: number
  cranialPoolScale: number
  bleedPerHit: number
  lethalBleed: number
  groundMicros: number
  wideCone?: boolean
  postMortemPoolScale: number
}

const WEAPON_BLOOD_PROFILES: Record<WeaponImpactKind, WeaponBloodProfile> = {
  p42: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 3.4,
    lethalWallRange: 4.5,
    nonVitalWallScale: 0.38,
    lethalWallScale: 0.58,
    nonVitalFloorScale: 0,
    corpsePoolScale: 1.05,
    cranialPoolScale: 0.85,
    bleedPerHit: 0.16,
    lethalBleed: 0.45,
    groundMicros: 3,
    postMortemPoolScale: 0.42,
  },
  vx07: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 4.8,
    lethalWallRange: 6.4,
    nonVitalWallScale: 0.7,
    lethalWallScale: 1.12,
    nonVitalFloorScale: 0.54,
    corpsePoolScale: 1.72,
    cranialPoolScale: 1.32,
    bleedPerHit: 0.36,
    lethalBleed: 0.95,
    groundMicros: 6,
    postMortemPoolScale: 0.68,
  },
  enemy_rifle: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 4.6,
    lethalWallRange: 6.0,
    nonVitalWallScale: 0.66,
    lethalWallScale: 1.04,
    nonVitalFloorScale: 0.5,
    corpsePoolScale: 1.65,
    cranialPoolScale: 1.25,
    bleedPerHit: 0.34,
    lethalBleed: 0.9,
    groundMicros: 5,
    postMortemPoolScale: 0.64,
  },
  enemy_marksman: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 5.8,
    lethalWallRange: 7.4,
    nonVitalWallScale: 0.86,
    lethalWallScale: 1.28,
    nonVitalFloorScale: 0.66,
    corpsePoolScale: 1.88,
    cranialPoolScale: 1.48,
    bleedPerHit: 0.46,
    lethalBleed: 1.1,
    groundMicros: 7,
    postMortemPoolScale: 0.78,
  },
  sg12: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 5.4,
    lethalWallRange: 6.8,
    nonVitalWallScale: 0.98,
    lethalWallScale: 1.54,
    nonVitalFloorScale: 0.8,
    corpsePoolScale: 2.12,
    cranialPoolScale: 1.68,
    bleedPerHit: 0.6,
    lethalBleed: 1.4,
    groundMicros: 10,
    wideCone: true,
    postMortemPoolScale: 0.95,
  },
  k50: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 7.2,
    lethalWallRange: 8.8,
    nonVitalWallScale: 1.22,
    lethalWallScale: 1.78,
    nonVitalFloorScale: 0.94,
    corpsePoolScale: 2.38,
    cranialPoolScale: 1.85,
    bleedPerHit: 0.82,
    lethalBleed: 1.7,
    groundMicros: 11,
    postMortemPoolScale: 1.15,
  },
  m90: {
    corpsePoolMode: 'railgun',
    nonVitalWallRange: 7.6,
    lethalWallRange: 9.6,
    nonVitalWallScale: 1.14,
    lethalWallScale: 1.68,
    nonVitalFloorScale: 0.84,
    corpsePoolScale: 2.02,
    cranialPoolScale: 1.65,
    bleedPerHit: 0.68,
    lethalBleed: 1.4,
    groundMicros: 9,
    postMortemPoolScale: 1.05,
  },
  bolter: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 7.4,
    lethalWallRange: 9.2,
    nonVitalWallScale: 1.32,
    lethalWallScale: 1.88,
    nonVitalFloorScale: 1.02,
    corpsePoolScale: 2.42,
    cranialPoolScale: 1.92,
    bleedPerHit: 0.9,
    lethalBleed: 1.8,
    groundMicros: 12,
    wideCone: true,
    postMortemPoolScale: 1.2,
  },
  cryo: {
    corpsePoolMode: 'cryo',
    nonVitalWallRange: 0,
    lethalWallRange: 0,
    nonVitalWallScale: 0,
    lethalWallScale: 0,
    nonVitalFloorScale: 0,
    corpsePoolScale: 0,
    cranialPoolScale: 0,
    bleedPerHit: 0,
    lethalBleed: 0,
    groundMicros: 0,
    postMortemPoolScale: 0,
  },
  singularity: {
    corpsePoolMode: 'railgun',
    nonVitalWallRange: 6.4,
    lethalWallRange: 8.2,
    nonVitalWallScale: 1.1,
    lethalWallScale: 1.62,
    nonVitalFloorScale: 0.8,
    corpsePoolScale: 1.95,
    cranialPoolScale: 1.55,
    bleedPerHit: 0.72,
    lethalBleed: 1.45,
    groundMicros: 8,
    postMortemPoolScale: 1.0,
  },
  m77: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 6.8,
    lethalWallRange: 8.8,
    nonVitalWallScale: 1.18,
    lethalWallScale: 1.85,
    nonVitalFloorScale: 0.96,
    corpsePoolScale: 2.35,
    cranialPoolScale: 1.82,
    bleedPerHit: 0.76,
    lethalBleed: 1.75,
    groundMicros: 12,
    wideCone: true,
    postMortemPoolScale: 1.12,
  },
  dragons_breath: {
    corpsePoolMode: 'thermal',
    nonVitalWallRange: 4.0,
    lethalWallRange: 4.8,
    nonVitalWallScale: 0.65,
    lethalWallScale: 0.9,
    nonVitalFloorScale: 0.55,
    corpsePoolScale: 1.45,
    cranialPoolScale: 0.9,
    bleedPerHit: 0.1,
    lethalBleed: 0.1,
    groundMicros: 4,
    postMortemPoolScale: 0.5,
  },
  breacher_slug: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 7.2,
    lethalWallRange: 9.4,
    nonVitalWallScale: 1.28,
    lethalWallScale: 1.92,
    nonVitalFloorScale: 0.98,
    corpsePoolScale: 2.38,
    cranialPoolScale: 1.88,
    bleedPerHit: 0.85,
    lethalBleed: 1.72,
    groundMicros: 11,
    wideCone: true,
    postMortemPoolScale: 1.18,
  },
  disintegrator: {
    corpsePoolMode: 'disintegrated',
    nonVitalWallRange: 0,
    lethalWallRange: 0,
    nonVitalWallScale: 0,
    lethalWallScale: 0,
    nonVitalFloorScale: 0,
    corpsePoolScale: 0,
    cranialPoolScale: 0,
    bleedPerHit: 0,
    lethalBleed: 0,
    groundMicros: 0,
    postMortemPoolScale: 0,
  },
  katana: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 4.5,
    lethalWallRange: 5.4,
    nonVitalWallScale: 0.96,
    lethalWallScale: 1.45,
    nonVitalFloorScale: 0.74,
    corpsePoolScale: 2.04,
    cranialPoolScale: 1.62,
    bleedPerHit: 0.64,
    lethalBleed: 1.48,
    groundMicros: 8,
    postMortemPoolScale: 0.92,
  },
  blade: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 4.5,
    lethalWallRange: 5.4,
    nonVitalWallScale: 0.96,
    lethalWallScale: 1.45,
    nonVitalFloorScale: 0.74,
    corpsePoolScale: 2.04,
    cranialPoolScale: 1.62,
    bleedPerHit: 0.64,
    lethalBleed: 1.48,
    groundMicros: 8,
    postMortemPoolScale: 0.92,
  },
  grenade: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 5.8,
    lethalWallRange: 7.2,
    nonVitalWallScale: 0.98,
    lethalWallScale: 1.48,
    nonVitalFloorScale: 0.84,
    corpsePoolScale: 2.15,
    cranialPoolScale: 1.65,
    bleedPerHit: 0.7,
    lethalBleed: 1.5,
    groundMicros: 9,
    wideCone: true,
    postMortemPoolScale: 0.98,
  },
  he_grenade: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 6.4,
    lethalWallRange: 8.2,
    nonVitalWallScale: 1.12,
    lethalWallScale: 1.68,
    nonVitalFloorScale: 0.96,
    corpsePoolScale: 2.28,
    cranialPoolScale: 1.75,
    bleedPerHit: 0.82,
    lethalBleed: 1.65,
    groundMicros: 11,
    wideCone: true,
    postMortemPoolScale: 1.08,
  },
  frag_shrapnel: {
    corpsePoolMode: 'bleed',
    nonVitalWallRange: 3.4,
    lethalWallRange: 4.6,
    nonVitalWallScale: 0.62,
    lethalWallScale: 1.02,
    nonVitalFloorScale: 0.54,
    corpsePoolScale: 1.52,
    cranialPoolScale: 1.18,
    bleedPerHit: 0.34,
    lethalBleed: 0.95,
    groundMicros: 5,
    postMortemPoolScale: 0.62,
  },
  x4: {
    corpsePoolMode: 'thermal',
    nonVitalWallRange: 0,
    lethalWallRange: 3.6,
    nonVitalWallScale: 0,
    lethalWallScale: 0.7,
    nonVitalFloorScale: 0,
    corpsePoolScale: 0.95,
    cranialPoolScale: 0.65,
    bleedPerHit: 0,
    lethalBleed: 0,
    groundMicros: 0,
    postMortemPoolScale: 0.55,
  },
  saber: {
    corpsePoolMode: 'thermal',
    nonVitalWallRange: 0,
    lethalWallRange: 3.8,
    nonVitalWallScale: 0,
    lethalWallScale: 0.74,
    nonVitalFloorScale: 0,
    corpsePoolScale: 0.95,
    cranialPoolScale: 0.65,
    bleedPerHit: 0,
    lethalBleed: 0,
    groundMicros: 0,
    postMortemPoolScale: 0.55,
  },
  arc: {
    corpsePoolMode: 'electric',
    nonVitalWallRange: 0,
    lethalWallRange: 3.8,
    nonVitalWallScale: 0,
    lethalWallScale: 0.74,
    nonVitalFloorScale: 0,
    corpsePoolScale: 0.92,
    cranialPoolScale: 0.6,
    bleedPerHit: 0,
    lethalBleed: 0,
    groundMicros: 0,
    postMortemPoolScale: 0.52,
  },
  breacher: {
    corpsePoolMode: 'blunt',
    nonVitalWallRange: 0,
    lethalWallRange: 0,
    nonVitalWallScale: 0,
    lethalWallScale: 0,
    nonVitalFloorScale: 0,
    corpsePoolScale: 0,
    cranialPoolScale: 0.44,
    bleedPerHit: 0.04,
    lethalBleed: 0.08,
    groundMicros: 0,
    postMortemPoolScale: 0,
  },
  blunt_prop: {
    corpsePoolMode: 'blunt',
    nonVitalWallRange: 0,
    lethalWallRange: 0,
    nonVitalWallScale: 0,
    lethalWallScale: 0,
    nonVitalFloorScale: 0,
    corpsePoolScale: 0,
    cranialPoolScale: 0.42,
    bleedPerHit: 0.04,
    lethalBleed: 0.08,
    groundMicros: 0,
    postMortemPoolScale: 0,
  },
}

export const step = 1 / 60
const MAX_CORPSES = 32
const BASE_DECAL_OWNER = -9001
const STAND_HALF_H = 0.555
const CROUCH_HALF_H = 0.205
const CAPSULE_RADIUS = 0.345
const STAND_EYE_OFFSET = 0.753
const CROUCH_EYE_OFFSET = 0.41
const up = new V(0, 1, 0)
const spawn = new V(0, 0.93, 14.3)
const vec = (p: R.Vector) => new V(p.x, p.y, p.z)
const starts = [
  [-3.22, 3.95],
  [1.97, -4.4],
  [4.78, 0.95],
  [-8.1, -8.6],
  [16.3, -10.5],
]
const extra = [
  [2.9, 2],
  [-4.2, 8],
  [3.3, 10],
  [-0.6, -10],
  [6.1, -5.5],
  [-8, 4],
  [10, 9],
  [-11, 11],
  [1, 6],
]

type BarrelLeak = {
  localPos: Vec
  localNormal: Vec
  ttl: number
  timer: number
  flaming: boolean
  spillTimer: number
}

type Prop = {
  body: R.RigidBody
  model: T.Group
  shade: T.Mesh
  home: Vec
  previous: Vec
  curPos: Vec
  curQuat: T.Quaternion
  sleepSynced: boolean
  streamDisabled: boolean
  stageMeshes: T.Mesh[][]
  thrown: number
  isBarrel: boolean
  hp: number
  maxHp: number
  stage: 0 | 1 | 2 | 3
  destroyed: boolean
  ignitedFuse: number
  leaks: BarrelLeak[]
  lastWeapon?: WeaponImpactKind
}

export type HitReport = {
  time: number
  bot: Bot
  anatomy?: AnatomyState
  role: SoldierRole
  label: string
  zone: HitZone
  lethal: boolean
  grace: boolean
  armorHit: boolean
  armorBroken: boolean
  armorPierced?: boolean
  barrierPierced?: boolean
  helmetDeflected: boolean
  helmetCrumbled?: boolean
  severed: boolean
  fractured?: boolean
  headDestroyed?: boolean
  chestRuptured?: boolean
  torsoStage?: TorsoStage
  frozen?: boolean
  frozenShattered?: boolean
  iceCracked?: boolean
}

export type SmokeCloud = {
  pos: Vec
  radius: number
  age: number
  duration: number
  emitAccum: number
}

type HitIndicator = {
  pos: Vec
  ttl: number
  max: number
  heavy: boolean
}

export type Grenade = {
  visual: GrenadeVisual
  pos: Vec
  previous: Vec
  vel: Vec
  rot: Vec
  fuse: number
  maxFuse: number
  beepTimer: number
  owner?: R.RigidBody
  team?: SoldierTeam
  kind?: GrenadeKind
  fromPlayer?: boolean
  blastRadius?: number
  predictedLanding?: Vec
  throwOrigin?: Vec
  predictedPath?: Vec[]
}

export type GrenadePrimeState = {
  kind: GrenadeKind
  cooking: boolean
  fuse: number
  maxFuse: number
  holdTime: number
  cookTime: number
  beepTimer: number
}

export type Rocket = {
  visual: RocketVisual
  pos: Vec
  previous: Vec
  dir: Vec
  speed: number
  maxSpeed: number
  accel: number
  life: number
  owner?: R.RigidBody
  team?: SoldierTeam
  sourcePos: Vec
  smokeAccum: number
  deflected: boolean
  damage: number
  blastRadius: number
}

export type PlayerBolter = {
  visual: BolterVisual
  pos: Vec
  previous: Vec
  dir: Vec
  speed: number
  maxSpeed: number
  accel: number
  life: number
  smokeAccum: number
}

export type TacticalDronePayload = 'nova' | 'he'

export type ActiveNovaDrone = {
  visual: NovaDroneVisual
  payload: TacticalDronePayload
  delivery: ResolvedNovaDelivery
  startPos: Vec
  targetPos: Vec
  pos: Vec
  previous: Vec
  elapsed: number
  releaseDelay: number
  flightDur: number
  loftHeight: number
  radius: number
  trailAccum: number
  launched: boolean
}

export type SingularityWell = {
  visual: SingularityVisual
  pos: Vec
  age: number
  duration: number
  pullRadius: number
  crushRadius: number
  pulseTimer: number
  vortexAccum: number
  lightAccum: number
  directBot?: Bot
  directCrushDelay: number
}

export type PlayerSawDisc = {
  visual: SawDiscVisual
  pos: Vec
  previous: Vec
  dir: Vec
  planeNormal: Vec
  speed: number
  life: number
  bouncesLeft: number
  spinAngle: number
  embedded: boolean
  embedTimer: number
  sparkAccum: number
  colorHex: number
  hitTargets: Set<AnatomicalTarget>
}

export type PlayerSlag = {
  visual: SlagVisual
  pos: Vec
  previous: Vec
  vel: Vec
  life: number
  bouncesLeft: number
  trailAccum: number
  hitBots: Set<AnatomicalTarget>
}

export type BisectDelayState = {
  elapsed: number
  duration: number
  released: boolean
  slideDir: Vec
  planeNormal: Vec
  hitPoint: Vec
  baseOriginA: Vec
  halfABones: Set<BoneId>
  halfASplit: Set<BoneId>
  halfBBones: Set<BoneId>
  halfBSplit: Set<BoneId>
  baseVel: Vec
  headgearOn: boolean
  floorY: number
}

export type ActiveDisintegration = {
  target: AnatomicalTarget
  age: number
  duration: number
  hitPoint: Vec
  basePos: Vec
  ashAccum: number
}

export type Corpse = {
  model: SoldierRig
  role: SoldierRole
  spec: RoleSpec
  anatomy: AnatomyState
  shade: T.Mesh
  corpsePos: Vec
  corpseGroundY: number
  corpseYaw: number
  thermalDeath: boolean
  ragdoll?: Ragdoll
  bisectRig?: SoldierRig
  bisectRagdoll?: Ragdoll
  bisectSeamMat?: T.MeshBasicMaterial
  bisectSeamGlowU?: { value: number }
  bisectDelay?: BisectDelayState
  charCoolTimer?: number
  frozenBody?: R.RigidBody
  frozenCollider?: R.Collider
  cryoMistTimer?: number
  age: number
}

export type Bot = {
  uid: number
  body: R.RigidBody
  collider: R.Collider
  model: SoldierRig
  role: SoldierRole
  team: SoldierTeam
  isReinforcement: boolean
  distressEventId?: string
  hunterTeam?: boolean
  hp: number
  maxHp: number
  spec: RoleSpec
  anatomy: AnatomyState
  ai: BotAI
  loc: SoldierLocomotion
  home: Vec
  shade: T.Mesh
  dead: number
  corpseAge: number
  corpseCleared: boolean
  slotIndex: number
  fire: number
  burstLeft: number
  burstTimer: number
  shootKick: number
  muzzleTimer: number
  velocity: Vec
  phase: number
  marker: HTMLDivElement
  previous: Vec
  corpsePos: Vec
  corpseGroundY: number
  corpseYaw: number
  thermalDeath: boolean
  thermalLegSever: boolean
  crawlBleedDrops: number
  ragdoll?: Ragdoll
  bisectRig?: SoldierRig
  bisectRagdoll?: Ragdoll
  bisectSeamMat?: T.MeshBasicMaterial
  bisectSeamGlowU?: { value: number }
  bisectDelay?: BisectDelayState
  charCoolTimer?: number
  burnPlumeTimer?: number
  frozenBody?: R.RigidBody
  frozenCollider?: R.Collider
  cryoMistTimer?: number
  meleeCooldown: number
  initialAlert: GuardAlertState
  poseDirty: boolean
  poseSyncedTick: number
  poseHostile: boolean
}

type AnatomicalTarget = Bot | Corpse

type Shot = {
  obj: T.Mesh
  vel: Vec
  owner?: R.RigidBody
  team?: SoldierTeam
  sourcePos?: Vec
  life: number
  electric?: boolean
  deflected?: boolean
  damage?: number
  whizzed?: boolean
  kind?: 'ballistic' | 'marksman' | 'thermal' | 'pellet'
}

export type SquadOrderMode = 'auto' | 'assault' | 'hold' | 'follow'

export class Sandbox {
  world = new R.World({ x: 0, y: -defaults.gravity, z: 0 })
  settings = { ...defaults }
  archetype: ArchetypeSpec = archetypes[defaults.archetype]
  controller = this.world.createCharacterController(0.018)
  player = this.world.createRigidBody(
    R.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z),
  )
  capsule = this.world.createCollider(
    R.ColliderDesc.capsule(STAND_HALF_H, CAPSULE_RADIUS)
      .setCollisionGroups(PLAYER_BOT_GROUPS)
      .setSolverGroups(PLAYER_BOT_GROUPS),
    this.player,
  )
  fx: Effects
  gore: GoreSystem
  airstrike: AirstrikeController
  reinforcements: ReinforcementController
  destruction: WorldDestructionSystem
  debugOverlay: DebugOverlay
  telemetry = new CombatTelemetry()
  private rng = new SeededRng()
  private physicsRng = new SeededRng()
  private lastRocketRejectReason: RocketRejectReason = 'range'
  private lastGrenadeRejectReason: GrenadeRejectReason = 'off_target'
  private _debugBots: DebugBotSnapshot[] = []
  private _debugGrenades: DebugGrenadeSnapshot[] = []
  mode: SectorId = 'sandbox'
  sector!: SectorInstance
  mission = new MissionController()
  territory = new TerritoryController()
  garrisonsRallied = false
  private pendingCraterBaseId: string | null = null
  nearbyTerminal: InteractiveTerminal | null = null
  destructibles!: DestructibleEnvironment
  nav!: TacticalNav
  squad = new SquadCoordinator()
  friendlySquad = new SquadCoordinator()
  squadOrderMode: SquadOrderMode = 'auto'
  squadOrderPoint = new V()
  squadOrderActive = false
  tacticalMapOpen = false
  selectedMapBaseId: string | null = null
  // Super Soldier Open-World Mobility (Overdrive Sprint, Exo-Thruster Glide, Air-Dash)
  overdriveCharge = 0
  overdriveBlend = 0
  thrusterFuel = 100
  gliding = false
  private airDashUsed = false
  // Orbital Drop-Pod Redeploy state
  redeployActive = false
  redeployTarget = new V()
  redeployYaw = 0
  redeployLabel = ''
  redeployAltitude = 0
  redeployElapsed = 0
  redeployDuration = 2.4
  cloneShellCount = 1
  speeder!: OmnimatterSpeeder
  playerDropPod!: PlayerDropPod
  private speederHopQueued = false
  private speederRamCooldown = new WeakMap<Bot, number>()
  // Open-World base garrison hydration tracking
  private hydratedBaseGarrisons = new Set<string>()
  private baseGarrisonSnapshots = new Map<string, { team: SoldierTeam; roles: SoldierRole[]; alerted: boolean }>()
  private pendingBaseGarrisonRoles = new Map<
    string,
    { team: SoldierTeam; roles: SoldierRole[]; nextSpawnIdx: number; alerted: boolean }
  >()
  private platformOverwatchCoverIds = new Set<number>()
  private _ignitedBarrelX: number[] = []
  private _ignitedBarrelZ: number[] = []
  private _ignitedBarrelCount = 0
  private _harvesterEvictPos = new V()
  private openWorldAutoSaveCooldown = 0
  private readonly _owExtraPts: Vec[] = []
  private readonly _owForceIds = new Set<string>()
  private readonly _owUrgentForceIds = new Set<string>()
  private readonly _owPrioritizedPts: { pt: Vec; distSq: number }[] = []
  private readonly _owSquadBuckets = new Map<string, { sx: number; sy: number; sz: number; roles: SoldierRole[] }>()
  private readonly _owSquadBucketPool: { sx: number; sy: number; sz: number; roles: SoldierRole[] }[] = []
  private readonly _owAvgVec = new V()
  private readonly _owDirOpts: OpenWorldSandboxOptions = { ...DEFAULT_OPEN_WORLD_OPTIONS }
  private readonly _owEmptyRoles: SoldierRole[] = []
  private readonly _owPodTmpPool: Vec[] = []
  private squadOrderRoot = new T.Group()
  private squadOrderRing!: T.Mesh
  private squadOrderRingMat!: T.MeshBasicMaterial
  private squadOrderShaft!: T.Mesh
  private squadOrderShaftMat!: T.MeshBasicMaterial
  private _turretCandidates: TurretTargetCandidate[] = []
  reinforcePrime: { holdTime: number } | null = null
  slingPrime: { holdTime: number; previewActive: boolean } | null = null
  stagedAssaultBaseId: string | null = null
  stagedAssaultPos = new V()
  crucibleOverchargeTimer = 0
  crucibleOverchargeKind: 'focus_overdrive' | 'exotic_refill' | 'veteran_drop' | null = null
  private updraftCooldown = 0
  private wingmanSlowTimer = 0
  private aegisRaidDefenseDispatchedFor: string | null = null
  private aegisRaidDefenseDelay = 0
  private nextBotUid = 1
  friendlyKills = 0
  friendlyCasualties = 0
  private sandboxQrfCooldown = 0
  private sandboxQrfCallerIdx = -1
  private sandboxQrfCallRemaining = 0
  private _friendlySquadViews: SquadMemberView[] = []
  private _friendlySquadViewPool: SquadMemberView[] = []
  private _mergedCover: CoverObstacle[] = []
  private _botTargetPos = new V()
  private _botTargetVel = new V()
  private _botRallyGoal = new V()
  private _botLosAim = new V()
  animateRange!: (time: number) => void
  private propModels: [T.Group, T.Group]
  private savedSandboxHostile = defaults.hostile
  private savedSandboxRespawn = defaults.respawn
  private _missionBotViews: MissionBotView[] = []
  private _patrolGoal = new V()
  private _visCheckDir = new V()
  private _vipGoalTmp = new V()
  private _vipLookahead = new V()
  private _vipFallbackTmp = new V()
  private _escortGoal = new V()
  private _vipScreenRes = {
    escortsAlive: 0,
    escortsNearby: 0,
    escortLeading: false,
    escortScreening: false,
    nearestEscortDist: Infinity,
    anchorX: 0,
    anchorZ: 0,
  }
  props: Prop[] = []
  barrelExplosions = 0
  bots: Bot[] = []
  corpses: Corpse[] = []
  shots: Shot[] = []
  grenades: Grenade[] = []
  rockets: Rocket[] = []
  bolters: PlayerBolter[] = []
  sawDiscs: PlayerSawDisc[] = []
  slags: PlayerSlag[] = []
  disintegrations: ActiveDisintegration[] = []
  novaDrones: ActiveNovaDrone[] = []
  singularities: SingularityWell[] = []
  sawBisections = 0
  sawRicochets = 0
  burnKills = 0
  breacherCarves = 0
  disintegrationKills = 0
  private frozenByColliderHandle = new Map<number, AnatomicalTarget>()
  smokeClouds: SmokeCloud[] = []
  private lastSmokeTime = -99
  hitIndicators: HitIndicator[] = []
  held?: Prop
  keys = new Set<string>()
  yaw = 0
  pitch = -0.012
  time = 0
  worldTime = 0
  stride = 0
  motion = 0
  velocity = new V()
  grounded = true
  rushing = new V()
  eye = new V()
  forward = new V()
  target = new V()
  private previous = spawn.clone()
  renderPosition = spawn.clone()

  // Super Soldier Player Vitals & Focus (Bullet Time)
  health = 100
  armor = archetypes[defaults.archetype].maxArmor
  focus = archetypes[defaults.archetype].btMaxFocus
  bulletTime = false
  bulletTimeBlend = 0
  worldScale = 1
  playerScale = 1
  kills = 0
  vitalKills = 0
  dismemberments = 0
  grenadesIntercepted = 0
  grenadesThrown = 0
  novaDronesLaunched = 0
  heDronesLaunched = 0
  novaVaporizations = 0
  heWallsBreached = 0
  rocketsIntercepted = 0
  rocketsDeflected = 0
  rocketsHeldForSafety = 0
  grenadesHeldForSafety = 0
  selectedGrenade: GrenadeKind = 'frag'
  grenadeInventory: Record<GrenadeKind, number> = buildGrenadeInventory(defaults.grenadeSupply)
  grenadePrime: GrenadePrimeState | null = null
  grenadeThrowAnim = 0
  grenadeThrowKind: GrenadeKind = 'frag'
  grenadeCooldown = 0
  grenadePreviewRange = 0
  grenadePreviewLanding = new V()
  damage = 0
  regen = 0
  clotTimer = 0
  hit = 0
  hitstop = 0
  shake = 0
  suppression = 0
  blastFlash = 0
  lensBlood = 0
  lensBloodSeed = 1
  lensBloodSlide = 0
  bladeBlood = 0
  lensDust = 0
  landingDip = 0
  landingVel = 0
  sprinting = false
  crouching = false
  crouchToggle = false
  crouch = 0
  capsuleHalfH = STAND_HALF_H
  recoilTorque = 0
  pumpTimer = 0
  private reloadStage = 0
  private prevAiming = false
  hitKind: 'flesh' | 'armor' | 'critical' = 'flesh'
  lethal = false
  hitCallout = ''
  hitCalloutTimer = 0
  hitGrace = false
  lastHit?: HitReport

  // Stacked Arsenal grouped by weapon type (1=Rifles, 2=Sidearms, 3=Shotguns, 4=Melee, 5=Exotic)
  kit = 0
  slotSelection = WEAPON_GROUPS.map(() => 0)
  ammoModes = new Array<number>(TOTAL_KITS).fill(0)
  modeMags = this.initModeMags()
  mags = this.initMags()
  ammoSwitchTime = 0
  lastShotBarrierPierces = 0
  mana = 100
  reload = 0
  attack = 0
  kick = 0
  switchTime = 0
  swing = 0
  saberCombo = 0
  saberDeflections = 0
  saberPerfectDeflects = 0
  saberDeploy = 0
  saberStep = 0
  saberStepTimer = 0
  saberSwingDur = 0.38
  saberRushSwing = false
  saberFlourishTime = 0
  saberFlare = 0
  saberParryKick = 0
  saberParrySide = 1
  saberGuardTime = 0
  saberAngularVel = 0
  saberPanBias = 0
  private prevSaberGuarding = false
  private prevAudioYaw = 0
  private prevAudioPitch = 0
  private audioLookInit = false
  ragdollImpactCount = 0
  lastRagdollImpact?: RagdollImpactEvent
  cooldown = 0
  dashTime = 0
  aiming = false
  guarding = false
  message = ''
  notice = 0
  private fireLatch = false
  private jumpBuffer = 0
  private grace = 0
  private geometry = new R.Ball(0.18)
  private standCheckBall = new R.Ball(CAPSULE_RADIUS - 0.03)
  private queryRay = new R.Ray(new V(), new V())
  private matrixSynced = new Set<AnatomicalTarget>()
  private _zeroVec = new V()
  private _idQuat = new T.Quaternion()
  private _invMat = new T.Matrix4()
  private _syncPos = new V()
  private _botPos = new V()
  private _botTo = new V()
  private _botDir = new V()
  private _botMove = new V()
  private _botMuzzle = new V()
  private _botAim = new V()
  private _botStrafe = new V()
  private _botDest = new V()
  private _projDir = new V()
  private _projTrail = new V()
  private _fireToBot = new V()
  private _fireEnd = new V()
  private _fireImpulse = new V()
  private _claimedCover = new Set<number>()
  private _losDir = new V()
  private _laserEnd = new V()
  private _casingPos = new V()
  private _casingVel = new V()
  private _squadViews: SquadMemberView[] = []
  private _squadViewPool: SquadMemberView[] = []
  private _targets: AnatomicalTarget[] = []
  private _stepGrenades: Grenade[] = []
  private _stepBolters: PlayerBolter[] = []
  private _stepNovaDrones: ActiveNovaDrone[] = []
  private _stepSingularities: SingularityWell[] = []
  private _rayDir = new V()
  private _coverCheckPos = new V()
  private _laserStart = new V()
  private _botPositions: Vec[] = []
  private _botAlives: boolean[] = []
  private _pendingEnemyReinforcementPrune = false
  private _turretShotTargets: (Bot | undefined)[] = []
  private _sepForce = new V()
  private _navDir = new V()
  private _lookTarget = new V()
  private _whiskerPos = new V()
  private _whiskerDir = new V()
  private _footPos = new V()
  private _suppToBot = new V()
  private _listenerRight = new V()
  private _ragdollImpacts: RagdollImpactEvent[] = []
  private _deathVel = new V()
  private _downVec = new V(0, -1, 0)
  private _slashTangent = new V()
  private _poolProbe = new V()
  private _navHazards: NavHazard[] = []
  private _navHazardCount = 0
  private _coverHazards: NavHazard[] = []
  private _coverHazardCount = 0
  private _threatMapTimer = 0
  private _lastThreatPos = new V(999, 999, 999)
  private _lastThreatYaw = 999
  private _lastHazardCount = -1
  private decalIndexCratered = false
  private _leadAim = new V()
  private _barrelAim = new V()
  private _peekCheckDir = new V()
  private _flankCand = new V()
  private _tickPlayerPos = new V()
  private _moveDest = new V()
  private _arcPoints = Array.from({ length: 48 }, () => new V())
  private _arcSimBuf = Array.from({ length: 170 }, () => new V())
  private _arcPos = new V()
  private _arcVel = new V()
  private _arcDir = new V()
  private _arcLanding = new V()
  private _throwAimDir = new V()
  private _throwConvPt = new V()
  private _rkOrigin = new V()
  private _rkAim = new V()
  private _rkDir = new V()
  private _rkImpact = new V()
  private _rkProbe = new V()
  private _rkRight = new V()
  private _rkChest = new V()
  private _rkEnvHitToi = Infinity
  private _grPlanOrigin = new V()
  private _grPlanVel = new V()
  private _grPlanLanding = new V()
  private _grSimPos = new V()
  private _grSimVel = new V()
  private _grPlanAim = new V()
  private _grPlanChest = new V()
  private _grBounceNorm = new V()
  private _grBounceTan = new V()
  private _ammoScratchA = new V()
  private _ammoScratchB = new V()
  private _ammoScratchC = new V()
  private _ammoVecObj = { x: 0, y: 0, z: 0 }
  private _lastPoolPersistence = -1
  private _tickCount = 0
  private _poseOpts = { hostile: false, shootKick: 0, time: 0, phase: 0, updateMatrices: false }
  private staticDecalMeshes: { mesh: T.Mesh; box: T.Box3 }[] = []
  private staticAnimatedMeshes: { mesh: T.Mesh; box: T.Box3 }[] = []
  private staticOverlayQuads: DecalOverlayQuad[] = []
  private decalGridMinX = 0
  private decalGridMinZ = 0
  private decalGridMaxX = 0
  private decalGridMaxZ = 0
  private decalGridCols = 0
  private decalGridRows = 0
  private decalGridInvCell = 0.5
  private decalTriVerts = new Float32Array(0)
  private decalTriNorms = new Float32Array(0)
  private decalTriMinY = new Float32Array(0)
  private decalTriMaxY = new Float32Array(0)
  private decalTriMeshIdx = new Uint16Array(0)
  private decalTriCount = 0
  private decalCellOffsets = new Int32Array(0)
  private decalCellTris = new Int32Array(0)
  private decalTriStamp = new Uint32Array(0)
  private decalTriGen = 0
  private decalMeshVis = new Uint8Array(0)
  private decalMeshVisStamp = new Uint32Array(0)
  private decalOvOffsets = new Int32Array(0)
  private decalOvIndices = new Int32Array(0)
  private decalOvStamp = new Uint32Array(0)
  private decalOvGen = 0
  private decalQueryOverlays: DecalOverlayQuad[] = []
  private barrierDecalCache: { shadowMeshes: T.Mesh[]; overlays: DecalOverlayQuad[] }[][] = []
  private glassDecalCache: { intactMeshes: T.Mesh[]; crackedMeshes: T.Mesh[] }[] = []
  private decalScratchRayDir = new V()
  private decalScratchHitNorm = new V()
  private decalScratchClosest = new V()
  private decalScratchPos = new V()
  private decalScratchQuat = new T.Quaternion()
  private decalScratchInvQuat = new T.Quaternion()
  private decalScratchLocalN = new V()
  private decalScratchLocalPt = new V()
  private decalScratchExpBox = new T.Box3()
  private decalStaticCands: T.Mesh[] = []
  private decalRaycaster = new T.Raycaster()
  private readonly queryStaticDecalTriangles: StaticDecalTriQuery = (worldBox, visit) => {
    const cols = this.decalGridCols
    const rows = this.decalGridRows
    if (cols <= 0 || rows <= 0 || this.decalTriCount <= 0) return
    const invCell = this.decalGridInvCell
    const minX = this.decalGridMinX
    const minZ = this.decalGridMinZ
    const bx0 = worldBox.min.x
    const bx1 = worldBox.max.x
    const by0 = worldBox.min.y
    const by1 = worldBox.max.y
    const bz0 = worldBox.min.z
    const bz1 = worldBox.max.z
    if (bx1 < minX || bx0 > this.decalGridMaxX || bz1 < minZ || bz0 > this.decalGridMaxZ) return
    const cx0 = Math.max(0, Math.min(cols - 1, Math.floor((bx0 - minX) * invCell)))
    const cx1 = Math.max(0, Math.min(cols - 1, Math.floor((bx1 - minX) * invCell)))
    const cz0 = Math.max(0, Math.min(rows - 1, Math.floor((bz0 - minZ) * invCell)))
    const cz1 = Math.max(0, Math.min(rows - 1, Math.floor((bz1 - minZ) * invCell)))
    const meshVis = this.decalMeshVis
    const meshVisStamp = this.decalMeshVisStamp
    const gen = this.nextDecalTriGen()
    const stamp = this.decalTriStamp
    const offsets = this.decalCellOffsets
    const cellTris = this.decalCellTris
    const verts = this.decalTriVerts
    const norms = this.decalTriNorms
    const minYs = this.decalTriMinY
    const maxYs = this.decalTriMaxY
    const meshIdxs = this.decalTriMeshIdx
    for (let cz = cz0; cz <= cz1; cz++) {
      const rowOff = cz * cols
      for (let cx = cx0; cx <= cx1; cx++) {
        const cellIdx = rowOff + cx
        const start = offsets[cellIdx]
        const end = offsets[cellIdx + 1]
        for (let k = start; k < end; k++) {
          const ti = cellTris[k]
          if (stamp[ti] === gen) continue
          stamp[ti] = gen
          const mi = meshIdxs[ti]
          if (meshVisStamp[mi] !== gen) {
            meshVisStamp[mi] = gen
            meshVis[mi] = this.isObjectVisible(this.staticDecalMeshes[mi].mesh) ? 1 : 0
          }
          if (!meshVis[mi]) continue
          if (maxYs[ti] < by0 || minYs[ti] > by1) continue
          const vOff = ti * 9
          const x0 = verts[vOff]
          const x1 = verts[vOff + 3]
          const x2 = verts[vOff + 6]
          if ((x0 < bx0 && x1 < bx0 && x2 < bx0) || (x0 > bx1 && x1 > bx1 && x2 > bx1)) continue
          const z0 = verts[vOff + 2]
          const z1 = verts[vOff + 5]
          const z2 = verts[vOff + 8]
          if ((z0 < bz0 && z1 < bz0 && z2 < bz0) || (z0 > bz1 && z1 > bz1 && z2 > bz1)) continue
          const nOff = ti * 3
          if (
            !visit(
              x0,
              verts[vOff + 1],
              z0,
              x1,
              verts[vOff + 4],
              z1,
              x2,
              verts[vOff + 7],
              z2,
              norms[nOff],
              norms[nOff + 1],
              norms[nOff + 2],
            )
          ) {
            return
          }
        }
      }
    }
  }
  private _losSkipHandleA = -1
  private _losSkipHandleB = -1
  private readonly skipSeeThroughGlassHandle = (h: number) => !this.destructibles.isSeeThroughGlassHandle(h)
  private readonly skipTurretSelfHandle = (h: number) =>
    h !== this._losSkipHandleA && h !== this._losSkipHandleB
  private readonly skipTurretAndGlassHandle = (h: number) =>
    h !== this._losSkipHandleA &&
    h !== this._losSkipHandleB &&
    !this.destructibles.isSeeThroughGlassHandle(h)
  private readonly skipDestructibleHandle = (h: number) => !this.destructibles.isDestructibleHandle(h)
  private readonly onlyTerrainHandle = (h: number) => !!this.sector?.openWorld?.terrain.isTerrainCollider(h)
  private lastStaticHitWasTerrain = false
  private readonly getDehydratedBaseEnemyCount = (baseId: string): number => {
    const tb = this.territory.getBase(baseId)
    if (!tb || tb.cratered || tb.status === 'destroyed') return 0
    if (this.hydratedBaseGarrisons.has(baseId)) {
      const pend = this.pendingBaseGarrisonRoles.get(baseId)
      return pend && pend.team === 'enemy' ? pend.roles.length : 0
    }
    const snap = this.baseGarrisonSnapshots.get(baseId)
    if (snap) return snap.team === 'enemy' ? snap.roles.length : 0
    if (tb.status === 'captured' || tb.status === 'contested') return 0
    return tb.spec.initialBots.length
  }
  private isActiveLastHitBot(b: Bot): boolean {
    return this.lastHit?.bot === b && this.time - this.lastHit.time <= 4.6
  }

  constructor(
    public scene: T.Scene,
    public camera: T.PerspectiveCamera,
    private onSectorChange?: (mode: SectorId) => void,
    private onCraterGround?: (active: boolean, cx?: number, cz?: number, radius?: number) => void,
    private onOpenLevelMenu?: () => void,
    private onCraterGroundHoles?: (holes: readonly { cx: number; cz: number; radius: number }[]) => void,
  ) {
    this.fx = new Effects(scene)
    this.gore = new GoreSystem(scene)
    prewarmCryoAssets()
    this.gore.setEnvironmentProbe({
      findFloor: (x, y, z, maxDist = 4.5) => this.probeStaticFloor(x, y, z, maxDist),
      rayStatic: (origin, dir, maxDist) => this.probeStaticRay(origin, dir, maxDist),
      surfaceAt: (pos, normal) => this.surfaceAt(pos, normal),
      rayVisual: (origin, dir, maxDist, includeDynamic = true) =>
        this.probeVisualRay(origin, dir, maxDist, includeDynamic),
      collectDecalReceivers: (worldBox, includeDynamic = true) =>
        this.collectDecalReceivers(worldBox, includeDynamic),
      isPointCarved: (x, y, z, pad = 0) =>
        this.destruction ? this.destruction.isPointCarved(x, y, z, pad) : false,
    })
    this.gore.setPoolPersistence(this.settings.corpseDuration)
    this._lastPoolPersistence = this.settings.corpseDuration
    this.airstrike = new AirstrikeController(scene)
    this.reinforcements = new ReinforcementController(scene, this.world, () => this.physicsRng.next())
    this.speeder = new OmnimatterSpeeder(scene)
    this.playerDropPod = new PlayerDropPod(scene)
    this.destruction = new WorldDestructionSystem(scene, this.world)
    this.debugOverlay = new DebugOverlay(scene)
    this.initSquadOrderBeacon()
    this.gore.setCarveUniforms(this.destruction.getCarveUniforms())
    this.fx.setCarveUniforms(this.destruction.getCarveUniforms())
    this.fx.setFloorHeightSampler(
      (x, z, baseY) => this.destruction.sampleGroundHeight(x, z, baseY),
      () => this.destruction.groundCraterVersion + (this.sector?.openWorld?.terrain.craterVersion ?? 0),
    )
    this.propModels = [propModel(false), propModel(true)]
    this.controller.enableAutostep(0.285, 0.17, false)
    this.controller.enableSnapToGround(0.24)
    this.controller.setMaxSlopeClimbAngle(Math.PI * 0.31)
    this.controller.setApplyImpulsesToDynamicBodies(true)
    this.controller.setCharacterMass(15)
    this.mountSector('sandbox', false)
    this.reset()
  }

  private rand(): number {
    return this.rng.next()
  }

  setSeed(seed: number | null) {
    this.rng.setSeed(seed)
    this.physicsRng.setSeed(
      seed === null || !Number.isFinite(seed) ? null : ((Math.trunc(seed) ^ 0x9e3779b9) >>> 0),
    )
  }

  getSeed(): number | null {
    return this.rng.getSeed()
  }

  setDebugOverlay(enabled: boolean) {
    this.settings.debugOverlay = enabled
    this.debugOverlay.setEnabled(enabled)
    if (enabled) this.updateDebugOverlay()
  }

  private updateDebugOverlay() {
    if (!this.settings.debugOverlay) return
    if (!this.debugOverlay.isEnabled()) this.debugOverlay.setEnabled(true)
    const botSnaps = this._debugBots
    botSnaps.length = this.bots.length
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      const bp = b.body.translation()
      let entry = botSnaps[i]
      if (!entry) {
        entry = {
          pos: new V(bp.x, bp.y, bp.z),
          alive: b.anatomy.alive,
          extracted: b.ai.extracted,
          state: b.ai.state,
          order: b.ai.squadOrder,
          coverId: b.ai.coverId,
          coverPos: b.ai.coverPos.clone(),
          rocketWindup: b.ai.rocketWindup,
          grenadeWindup: b.ai.grenadeWindup,
          isHvt: b.ai.isHvt,
        }
        botSnaps[i] = entry
      } else {
        entry.pos.set(bp.x, bp.y, bp.z)
        entry.alive = b.anatomy.alive
        entry.extracted = b.ai.extracted
        entry.state = b.ai.state
        entry.order = b.ai.squadOrder
        entry.coverId = b.ai.coverId
        entry.coverPos.copy(b.ai.coverPos)
        entry.rocketWindup = b.ai.rocketWindup
        entry.grenadeWindup = b.ai.grenadeWindup
        entry.isHvt = b.ai.isHvt
      }
    }
    const grSnaps = this._debugGrenades
    grSnaps.length = this.grenades.length
    for (let i = 0; i < this.grenades.length; i++) {
      const gr = this.grenades[i]
      let entry = grSnaps[i]
      if (!entry) {
        entry = {
          pos: gr.pos.clone(),
          predictedLanding: gr.predictedLanding,
          blastRadius: gr.blastRadius ?? 5.2,
          fromPlayer: !!gr.fromPlayer,
        }
        grSnaps[i] = entry
      } else {
        entry.pos.copy(gr.pos)
        entry.predictedLanding = gr.predictedLanding
        entry.blastRadius = gr.blastRadius ?? 5.2
        entry.fromPlayer = !!gr.fromPlayer
      }
    }
    this.debugOverlay.update(this.worldTime, botSnaps, grSnaps, this.telemetry)
  }

  /** Attach an exterior persistent world mesh (desert sand, boulders, pebbles, bushes, shadows) for lazy carve shader swapping. */
  attachWorldCarvableMesh(mesh: T.Mesh) {
    this.destruction.attachWorldCarvableMesh(mesh)
  }

  /**
   * Assemble lightweight temporary proxy objects & core procedural textures for startup / sector-switch
   * GPU shader & texture precompilation (`PostFX.prewarmAsync`). Never mutates `scene.children`!
   */
  buildGpuPrewarmObjects(full = true): {
    worldExtras: T.Group
    depthExtras: T.Group
    textures: T.Texture[]
    dispose: () => void
  } {
    const worldExtras = new T.Group()
    const depthExtras = new T.Group()
    const textures: T.Texture[] = []
    const disposers: Array<() => void> = []

    const dest = this.destruction.buildPrewarmObjects(full)
    worldExtras.add(dest.worldGroup)
    depthExtras.add(dest.depthGroup)
    disposers.push(dest.dispose)

    if (full) {
      const fxPre = this.fx.buildPrewarmObjects()
      worldExtras.add(fxPre.worldGroup)
      depthExtras.add(fxPre.depthGroup)
      textures.push(...fxPre.textures)
      disposers.push(fxPre.dispose)

      const gorePre = this.gore.buildPrewarmObjects()
      worldExtras.add(gorePre.worldGroup)
      depthExtras.add(gorePre.depthGroup)
      textures.push(...gorePre.textures)
      disposers.push(gorePre.dispose)

      const unitGeo = new T.BoxGeometry(0.1, 0.1, 0.1)
      disposers.push(() => unitGeo.dispose())

      for (const mat of getDestructiblePrewarmMaterials()) {
        const m = new T.Mesh(unitGeo, mat)
        m.castShadow = false
        m.receiveShadow = true
        worldExtras.add(m)
      }
      for (const mat of getCryoPrewarmMaterials()) {
        const m = new T.Mesh(unitGeo, mat)
        m.castShadow = false
        m.receiveShadow = true
        worldExtras.add(m)
      }
    }

    return {
      worldExtras,
      depthExtras,
      textures,
      dispose: () => {
        for (let i = 0; i < disposers.length; i++) disposers[i]()
      },
    }
  }

  /** Attach a shared terrain material (e.g. desert sand ground plane) so HE/Nova craters carve cleanly through it. */
  attachWorldGroundMaterial(mat: T.Material) {
    this.destruction.attachSharedWorldMaterial(mat)
  }

  /** Attach custom shadow-carving depth material to exterior shadow-casting world meshes (e.g. boulders). */
  attachCarveShadowCaster(mesh: T.Mesh) {
    this.destruction.attachCarveShadowCaster(mesh)
  }

  get isMissionMode(): boolean {
    return isMissionSector(this.mode)
  }

  private clearProps() {
    this.held = undefined
    for (const p of this.props.splice(0)) {
      this.world.removeRigidBody(p.body)
      this.scene.remove(p.model, p.shade)
      p.shade.geometry.dispose()
    }
  }

  private rebuildProps() {
    this.clearProps()
    for (const [x, z, lift = 0, barrel = 0] of this.sector.propsSpec) {
      const home = new V(x, lift + (barrel ? 0.53 : 0.61), z)
      const body = this.world.createRigidBody(
        R.RigidBodyDesc.dynamic()
          .setTranslation(home.x, home.y, home.z)
          .setAngularDamping(0.85)
          .setLinearDamping(0.26)
          .setCcdEnabled(true),
      )
      const shape = barrel ? R.ColliderDesc.cylinder(0.53, 0.38) : R.ColliderDesc.cuboid(0.61, 0.61, 0.61)
      this.world.createCollider(
        shape
          .setMass(barrel ? 7 : 14)
          .setFriction(0.63)
          .setRestitution(0.14),
        body,
      )
      const model = this.propModels[barrel].clone(true)
      const stageMeshes: T.Mesh[][] = []
      for (let s = 0; s < 3 && s < model.children.length; s++) {
        const meshes: T.Mesh[] = []
        model.children[s].traverse((o) => {
          if (o instanceof T.Mesh) meshes.push(o)
        })
        stageMeshes.push(meshes)
      }
      this.scene.add(model)
      this.props.push({
        model,
        body,
        home,
        previous: home.clone(),
        curPos: home.clone(),
        curQuat: new T.Quaternion(),
        sleepSynced: false,
        streamDisabled: false,
        stageMeshes,
        shade: shadow(this.scene, x, z, 2.46, 2.46),
        thrown: 0,
        isBarrel: !!barrel,
        hp: 100,
        maxHp: 100,
        stage: 0,
        destroyed: false,
        ignitedFuse: 0,
        leaks: [],
      })
    }
  }

  private mountSector(next: SectorId, disposePrev: boolean) {
    this._targets.length = 0
    if (disposePrev) {
      this.release()
      for (const s of this.shots) s.obj.visible = false
      this.shots.length = 0
      this.clearGrenades()
      this.clearNovaDrones()
      this.airstrike.clear()
      this.reinforcements.clear()
      this.reinforcePrime = null
      this.fx.clear()
      this.gore.clear()
      this.clearCorpses()
      this._squadViews.length = 0
      this._squadViewPool.length = 0
      this._friendlySquadViews.length = 0
      this._friendlySquadViewPool.length = 0
      this.friendlySquad.reset()
      this.sandboxQrfCooldown = 0
      this.sandboxQrfCallerIdx = -1
      this.sandboxQrfCallRemaining = 0
      for (const b of this.bots.splice(0)) this.removeBot(b)
      this.clearProps()
      this.destruction.clearBeforeSectorDispose()
      this.sector.dispose()
    }
    this.mode = next
    this.squadOrderMode = 'auto'
    this.squadOrderActive = false
    this.squadOrderRoot.visible = false
    this.slingPrime = null
    this.stagedAssaultBaseId = null
    this.crucibleOverchargeTimer = 0
    this.crucibleOverchargeKind = null
    this.updraftCooldown = 0
    this.wingmanSlowTimer = 0
    this.tacticalMapOpen = false
    this.selectedMapBaseId = null
    this.garrisonsRallied = false
    this.pendingCraterBaseId = null
    this.overdriveCharge = 0
    this.overdriveBlend = 0
    this.thrusterFuel = 100
    this.gliding = false
    this.airDashUsed = false
    this.redeployActive = false
    this.redeployAltitude = 0
    this.cloneShellCount = 1
    this.speeder?.clear()
    this.playerDropPod?.clear()
    this.speederHopQueued = false
    this.speederRamCooldown = new WeakMap()
    this.hydratedBaseGarrisons.clear()
    this.baseGarrisonSnapshots.clear()
    this.pendingBaseGarrisonRoles.clear()
    this._ignitedBarrelCount = 0
    this.openWorldAutoSaveCooldown = 0
    this._pendingEnemyReinforcementPrune = false
    this.fx.resetSectorAccentLights()
    const built =
      next === 'openworld'
        ? openworld(this.scene, this.world, this.fx.sectorAccentLights)
        : next === 'frontier'
          ? frontier(this.scene, this.world, this.onCraterGroundHoles, this.fx.sectorAccentLights)
          : next === 'stronghold'
            ? redrock(this.scene, this.world, this.onCraterGround, this.fx.sectorAccentLights)
            : next === 'airstrike'
              ? vault(this.scene, this.world, this.onCraterGround, this.fx.sectorAccentLights)
              : next === 'mission'
                ? compound(this.scene, this.world, this.fx.sectorAccentLights)
                : range(this.scene, this.world)
    this.sector = built
    this.platformOverwatchCoverIds.clear()
    for (let i = 0; i < built.cover.length; i++) {
      if (built.cover[i].platformOverwatch) this.platformOverwatchCoverIds.add(built.cover[i].id)
    }
    this.destructibles = built.destructibles
    this.destruction.bindSector(
      built.root,
      built.carvableBoxes ?? [],
      built.openWorld
        ? {
            externalBaseHeightFn: sampleTerrainHeight,
            externalCraterHeightFn: (x, z) => built.openWorld!.terrain.sampleHeightWithCraters(x, z),
            externalCraterSurfaceFn: (x, z) => built.openWorld!.terrain.sampleSurfaceWithCraters(x, z),
          }
        : undefined,
    )
    if (built.openWorld) {
      built.openWorld.streamer.onBaseStreamChanged = (base, showIntact, cratered) => {
        this.destruction.syncZoneColliderStreaming(base.intactColliderHandles, showIntact, cratered, base.id)
      }
      built.openWorld.streamer.onPoiStreamChanged = (poi, streamed) => {
        this.destruction.syncZoneColliderStreaming(
          poi.intactColliderHandles,
          streamed,
          false,
          poi.blueprint.id,
        )
      }
      built.openWorld.streamer.onLandmarkStreamChanged = (lm, streamed) => {
        this.destruction.syncZoneColliderStreaming(lm.intactColliderHandles, streamed, false, lm.id)
      }
      built.openWorld.streamer.resyncAllBaseStreamStates()
    }
    this.destruction.bindDestructibleGlassRoot(this.destructibles.getGlassRootObjects())
    this.destructibles.initStructuralSupports((x, y, z, pad, incVis) =>
      this.destruction.hasSolidSupportAt(x, y, z, pad, incVis, true),
    )
    this.nav = built.nav
    this.animateRange = built.animate
    this.nearbyTerminal = null
    this.rebuildDestructiblesDecalCache()
    this.rebuildDecalIndex()
    this.decalIndexCratered = false
    this.rebuildProps()
    if (this.sector.openWorld) {
      this.syncOpenWorldPropStreaming(this.sector.spawn)
    }
    if (!disposePrev) this.onSectorChange?.(next)
  }

  setMode(next: SectorId) {
    if (next === this.mode) return false
    if (this.mode === 'sandbox') {
      this.savedSandboxHostile = this.settings.hostile
      this.savedSandboxRespawn = this.settings.respawn
    }
    if (isMissionSector(next)) {
      this.settings.hostile = true
      this.settings.respawn = false
    } else {
      this.settings.hostile = this.savedSandboxHostile
      this.settings.respawn = this.savedSandboxRespawn
    }
    this.mountSector(next, true)
    this.reset()
    this.onSectorChange?.(next)
    this.fx.audio.uiCue('sectorSwap')
    this.say(
      next === 'openworld'
        ? 'SECTOR 06  /  REDROCK EXPANSE — 1.2 KM OPEN-WORLD SANDBOX · CAPTURE, REPAIR & REBUILD BASES · [TAB] WORLD MAP'
        : next === 'frontier'
          ? 'SECTOR 05  /  IRON MESA FRONTIER — CAPTURE BASES FOR LIVE PERKS OR LEVEL THEM · [TAB] COMMAND MAP'
          : next === 'stronghold'
            ? 'SECTOR 04  /  REDROCK BASIN — ASSAULT STRONGHOLD, CAPTURE CORE OR DISABLE AA & LEVEL BASE'
            : next === 'airstrike'
              ? 'SECTOR 03  /  IRONSPIRE VAULT — STEAL BLUEPRINT (+BONUS) & KILL VIP, OR PRESS [6] FOR AIR STRIKE'
              : next === 'mission'
                ? 'SECTOR 02  /  BLACKGLASS COMPOUND — UPLOAD VIRUS & ELIMINATE DIRECTOR'
                : 'SECTOR 01  /  DUSTFALL RANGE SANDBOX',
      3.2,
    )
    return true
  }

  toggleMode() {
    return this.setMode(this.mode === 'sandbox' ? 'mission' : 'sandbox')
  }

  get isOpenWorldSandbox(): boolean {
    return this.mode === 'openworld'
  }

  get isFrontierMode(): boolean {
    return this.mode === 'frontier' || this.mode === 'openworld'
  }

  get isOpenWorldMode(): boolean {
    return this.mode === 'stronghold' || this.mode === 'frontier' || this.mode === 'openworld'
  }

  get isSuperMobilityActive(): boolean {
    return this.settings.superMobility && this.isOpenWorldSandbox
  }

  dismissMissionDebrief() {
    this.mission.dismissedDebrief = true
    this.territory.dismissedDebrief = true
  }

  private spawnMissionQrf() {
    if (this.settings.enemyReinforcements === 'off') return
    const qrf = this.sector.qrfSpawns
    if (!qrf || !qrf.length) return
    this.callEnemyQrf({
      roles: qrf.map((s) => s.role),
      zones: qrf.map((s) => s.zone ?? 'lab'),
      reason: 'SECURITY QRF GUNSHIP INBOUND  /  FAST-ROPE INSERTION',
    })
  }

  friendlyMaxHpForRole(role: SoldierRole): number {
    const base = role === 'heavy' ? 145 : role === 'grenadier' ? 115 : 100
    if (this.settings.friendlyResilience === 'hardened') return base * 2
    return base
  }

  friendlyPlateForRole(role: SoldierRole): number {
    const raw = ROLES[role].plateMax
    if (raw <= 0) return 0
    return this.settings.friendlyResilience === 'standard' ? Math.round(raw * 0.75) : raw
  }

  setFriendlyResilience(mode: FriendlyResilience) {
    this.settings.friendlyResilience = mode
    for (const b of this.bots) {
      if (b.team !== 'friendly' || !b.anatomy.alive) continue
      const ratio = b.maxHp > 0 ? Math.max(0.25, b.hp / b.maxHp) : 1
      b.maxHp = this.friendlyMaxHpForRole(b.role)
      b.hp = Math.min(b.maxHp, Math.round(b.maxHp * ratio))
      const nextPlate = this.friendlyPlateForRole(b.role)
      b.anatomy.plateMax = nextPlate
      b.anatomy.plateHp = Math.min(nextPlate, Math.max(b.anatomy.plateHp, Math.round(nextPlate * ratio)))
    }
  }

  setReinforcementSize(count: number) {
    this.settings.reinforcementSize = Math.max(1, Math.min(8, Math.round(count)))
  }

  activeFriendlyCount(): number {
    let n = 0
    for (const b of this.bots) {
      if (b.team === 'friendly' && b.anatomy.alive && !b.ai.extracted) n++
    }
    return n
  }

  activeEnemyCount(): number {
    let n = 0
    for (const b of this.bots) {
      if (b.team === 'enemy' && b.anatomy.alive && !b.ai.extracted) n++
    }
    return n
  }

  friendlyCap(): number {
    if (this.settings.friendlyCapOverride > 0) {
      return Math.max(4, Math.min(48, Math.round(this.settings.friendlyCapOverride)))
    }
    if (this.sector.openWorld) {
      return 28 + this.sector.openWorld.director.getPerks(this.territory).friendlyCapBonus
    }
    return 24 + (this.territory.active ? this.territory.getActivePerks().friendlyCapBonus : 0)
  }

  /** Playtester Quick-Action: restore full health, armor, focus, exo fuel, magazines, grenades, and cooldowns. */
  healAndResupply() {
    this.health = 100
    this.armor = this.archetype.maxArmor
    this.focus = this.archetype.btMaxFocus
    this.thrusterFuel = 100
    this.mana = 100
    this.damage = 0
    this.suppression = 0
    this.regen = 0
    this.clotTimer = 0
    this.reload = 0
    this.cooldown = 0
    this.airstrike.cooldown = 0
    this.reinforcements.friendlyCooldown = 0
    this.modeMags = this.initModeMags()
    this.mags = this.initMags()
    this.grenadeInventory = buildGrenadeInventory(this.settings.grenadeSupply)
    this.fx.audio.uiCue('objectiveDone')
    this.say('OPERATOR RESUPPLIED  /  HEALTH · ARMOR · AMMO · COOLDOWNS', 1.8)
  }

  /** Playtester Quick-Action: clear active ragdoll corpses, dead bots awaiting expiry, and gore decals. */
  clearBattlefieldCorpses() {
    this.clearCorpses()
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (!b.anatomy.alive && !b.corpseCleared) this.expireDeadBotCorpse(b)
    }
    this.gore.clear()
    this.say('CORPSES & BLOOD DECALS CLEARED', 1.6)
  }

  /** Playtester Quick-Action: reset CSG wall/floor carves, destructible props, and loose terrain craters safely. */
  clearBattlefieldCraters() {
    this.destruction.reset()
    this.destructibles.reset()
    if (this.sector.openWorld) {
      this.sector.openWorld.terrain.importCraters([])
      this.sector.openWorld.scatter.reset()
      this.sector.openWorld.streamer.resyncAllBaseStreamStates()
    } else if (!this.territory.active && this.sector.isBaseCratered?.()) {
      this.destruction.clearBaseWallCarvings()
    } else if (this.territory.active && this.sector.airstrikeZones) {
      for (const zone of this.sector.airstrikeZones) {
        if (this.sector.isBaseCrateredAt?.(zone.id)) {
          this.destruction.clearZoneCarvings(zone.center, zone.radius + 4.0, false, true)
        }
      }
    }
    this.sector.resyncColliderStates?.()
    this.nav.resetDynamicState()
    this.sector.openWorld?.worldNav.invalidateSlidingWindow()
    this.syncNavBarriers()
    this.world.propagateModifiedBodyPositionsToColliders()
    this.say('CRATERS & STRUCTURAL CARVES CLEARED', 1.6)
  }

  /** Playtester Quick-Action: add War Supplies in Frontier / Open-World sectors. */
  grantWarSupplies(amount = 500): boolean {
    if (!this.territory.active) return false
    const delta = Math.round(amount)
    this.territory.warSupplies = Math.max(0, Math.min(99999, this.territory.warSupplies + delta))
    this.fx.audio.uiCue('objectiveDone')
    this.say(
      delta >= 0
        ? `OMNIMATTER +${delta} OM  /  TOTAL ${this.territory.warSupplies} OM`
        : `OMNIMATTER ${delta} OM  /  TOTAL ${this.territory.warSupplies} OM`,
      1.6,
    )
    return true
  }

  /** Playtester Quick-Action: warp to sector spawn, FOB, or any base (bypasses capture lock in dev mode). */
  devTeleportTo(targetId: string, forceInstant = true): boolean {
    let dest: Vec | null = null
    let yaw = this.sector.spawnYaw
    let label = this.sector.title.toUpperCase()
    if (targetId === 'spawn') {
      dest = this.sector.spawn.clone()
      label = `${this.sector.title.toUpperCase()} SPAWN`
    } else {
      const ft = this.sector.fastTravelPoints?.find((p) => p.id === targetId || p.baseId === targetId)
      if (ft) {
        dest = ft.pos.clone()
        yaw = ft.yaw
        label = ft.label
      } else if (this.territory.active) {
        const base = this.territory.getBase(targetId)
        if (base) {
          const zOff = base.spec.radius + 10
          const tx = base.spec.center.x
          const tz = T.MathUtils.clamp(base.spec.center.z + zOff, -560, 560)
          dest = new V(tx, this.nav.elevationAt(tx, tz) + 0.93, tz)
          yaw = 0
          label = base.spec.name
        }
      }
    }
    if (!dest) return false
    if (this.sector.openWorld) {
      return this.redeployToPoint(dest.x, dest.z, yaw, label, forceInstant, true)
    }
    this.cancelActiveInputs()
    this.held = undefined
    this.crouching = false
    this.crouch = 0
    this.capsuleHalfH = STAND_HALF_H
    this.capsule.setHalfHeight(STAND_HALF_H)
    this.player.setTranslation(dest, true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.velocity.setScalar(0)
    this.dashTime = 0
    this.gliding = false
    this.yaw = yaw
    this.pitch = 0
    this.renderPosition.copy(dest)
    this.previous.copy(dest)
    this.look(dest)
    this.tacticalMapOpen = false
    this.fx.audio.uiCue('sectorSwap')
    this.say(`TELEPORTED  /  ${label}`, 1.7)
    return true
  }

  /** Apply a partial settings patch cleanly (used by Playstyle Presets & JSON Config Import). */
  applySettingsPatch(patch: Partial<SandboxSettings>, onQualityResize?: () => void) {
    const s = this.settings
    const prevSquad = s.squad
    const prevQuality = s.quality
    const prevHostile = s.hostile
    const prevArch = s.archetype
    const prevThreat = s.threatTier
    const prevAi = s.aiLevel
    const prevGrenade = s.grenadeSupply
    const prevNova = s.novaDelivery
    const prevReinSize = s.reinforcementSize
    const prevFriendlyRes = s.friendlyResilience
    const prevDebug = s.debugOverlay
    const prevCrouchMode = s.crouchMode

    // Apply threat tier first if present so explicit enemy sliders in the same patch can override it
    if (patch.threatTier !== undefined && patch.threatTier !== prevThreat) {
      this.setThreatTier(patch.threatTier)
    }
    // Apply archetype before explicit tuning overrides so preset sliders win over archetype defaults
    if (patch.archetype !== undefined && patch.archetype !== prevArch) {
      this.setArchetype(patch.archetype, patch.tint === undefined)
    }

    const { threatTier: _t, archetype: _a, hostile: nextHostile, ...rest } = patch
    Object.assign(s, rest)

    if (nextHostile !== undefined && nextHostile !== prevHostile) {
      this.toggleHostile(nextHostile)
    }
    if (this.isMissionMode) s.respawn = false
    if (s.aiLevel !== prevAi) this.setAILevel(s.aiLevel)
    if (s.grenadeSupply !== prevGrenade) this.setGrenadeSupply(s.grenadeSupply)
    if (s.novaDelivery !== prevNova) this.setNovaDelivery(s.novaDelivery)
    if (s.reinforcementSize !== prevReinSize) this.setReinforcementSize(s.reinforcementSize)
    if (s.friendlyResilience !== prevFriendlyRes) this.setFriendlyResilience(s.friendlyResilience)
    if (s.debugOverlay !== prevDebug) this.setDebugOverlay(s.debugOverlay)
    if (s.crouchMode !== prevCrouchMode) this.setCrouchMode(s.crouchMode)
    if (!this.isMissionMode && s.squad !== prevSquad) this.rebuildSquad(s.squad)
    this.fx.audio.volume = s.volume
    if (s.quality !== prevQuality) onQualityResize?.()
  }

  activeGarrisonCount(): number {
    let n = 0
    for (const b of this.bots) {
      if (b.team === 'friendly' && b.anatomy.alive && !b.ai.extracted && b.ai.isGarrison) n++
    }
    return n
  }

  toggleRallyGarrisons(force?: boolean): boolean {
    this.garrisonsRallied = force !== undefined ? force : !this.garrisonsRallied
    this.fx.radioChirp(this.garrisonsRallied ? 'flank' : 'contact')
    this.say(
      this.garrisonsRallied
        ? 'ALL BASE GARRISONS RALLIED  /  JOINING MOBILE ASSAULT ARMY'
        : 'BASE GARRISONS STANDING DOWN  /  RETURNING TO DEFEND CAPTURED BASES',
      2.2,
    )
    return this.garrisonsRallied
  }

  orderArmyToBase(baseId: string, mode: 'assault' | 'defend' = 'assault'): boolean {
    const base = this.territory.getBase(baseId)
    if (!base) return false
    const pt = mode === 'defend' ? base.spec.corePos : base.spec.center
    const mapCfg = this.sector.mapConfig
    const cx = mapCfg ? T.MathUtils.clamp(pt.x, mapCfg.minX + 3, mapCfg.maxX - 3) : pt.x
    const cz = mapCfg ? T.MathUtils.clamp(pt.z, mapCfg.minZ + 3, mapCfg.maxZ - 3) : pt.z
    const cy = this.nav.elevationAt(cx, cz)
    this.squadOrderMode = mode === 'defend' ? 'hold' : 'assault'
    this.squadOrderActive = true
    this.squadOrderPoint.set(cx, cy, cz)
    this.squadOrderRoot.position.set(cx, cy, cz)
    this.squadOrderRoot.visible = true
    if (mode === 'assault' && this.sector.openWorld) {
      this.sector.openWorld.director.setManualFrontTarget(baseId)
    }
    this.fx.radioChirp(mode === 'defend' ? 'contact' : 'flank')
    this.say(
      mode === 'defend'
        ? `AEGIS ARMY ORDERED  /  DEFEND ${base.spec.name}`
        : `AEGIS ARMY ORDERED  /  ASSAULT ${base.spec.name}`,
      2.2,
    )
    return true
  }

  fastTravelTo(idOrBaseId: string, forceInstant = false): boolean {
    const pts = this.sector.fastTravelPoints
    if (!pts || !pts.length) return false
    const pt = pts.find((p) => p.id === idOrBaseId || p.baseId === idOrBaseId)
    if (!pt) return false
    if (!pt.alwaysUnlocked && !this.territory.isBaseFastTravelUnlocked(pt.baseId)) {
      this.fx.audio.uiCue('spotted')
      this.say(`FAST TRAVEL LOCKED  /  CAPTURE ${pt.label} INTACT FIRST`, 2.0)
      return false
    }
    if (this.sector.openWorld) {
      return this.redeployToPoint(pt.pos.x, pt.pos.z, pt.yaw, pt.label, forceInstant, true)
    }
    this.cancelActiveInputs()
    this.held = undefined
    this.crouching = false
    this.crouchToggle = false
    this.crouch = 0
    this.capsuleHalfH = STAND_HALF_H
    this.capsule.setHalfHeight(STAND_HALF_H)
    this.player.setTranslation(pt.pos, true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.previous.copy(pt.pos)
    this.velocity.setScalar(0)
    this.dashTime = 0
    this.yaw = pt.yaw
    this.pitch = 0
    this.renderPosition.copy(pt.pos)
    this.look(pt.pos)
    this.tacticalMapOpen = false
    this.fx.audio.uiCue('sectorSwap')
    this.say(`REDEPLOYED  /  ${pt.label}`, 1.8)
    return true
  }

  /** Explicit 3D Orbital Drop-Pod insertion to a base (free on friendly bases; tactical Hot-Drop on hostile bases when AA is offline!). */
  orbitalDropToBase(idOrBaseId: string): boolean {
    const pts = this.sector.fastTravelPoints
    if (!pts || !pts.length) return false
    const pt = pts.find((p) => p.id === idOrBaseId || p.baseId === idOrBaseId)
    if (!pt) return false
    if (!this.sector.openWorld) return this.fastTravelTo(idOrBaseId, false)
    const isFriendly = pt.alwaysUnlocked || this.territory.isBaseFastTravelUnlocked(pt.baseId)
    return this.redeployToPoint(pt.pos.x, pt.pos.z, pt.yaw, pt.label, false, isFriendly, {
      forcePod: true,
    })
  }

  /**
   * Orbital Drop-Pod Redeploy (Sector 06) into any captured base, Home FOB, or open-map LZ outside active AA!
   * Supports dramatic 3D Aegis Mk-IV Drop-Pod descent (skippable with Space) and Instant Teleport mode.
   */
  redeployToPoint(
    wx: number,
    wz: number,
    yaw = this.yaw,
    label = 'DROP ZONE',
    forceInstant = false,
    bypassTerritoryCheck = false,
    opts?: { forcePod?: boolean },
  ): boolean {
    const ow = this.sector.openWorld
    if (!ow) return false
    const cx = T.MathUtils.clamp(wx, -572, 572)
    const cz = T.MathUtils.clamp(wz, -572, 572)
    let hotDropCost = 0
    if (!bypassTerritoryCheck) {
      const jammer = this.sector.stronghold?.getAirspaceJammer(new V(cx, 0, cz))
      if (jammer && !this.settings.freeSandboxRepairs) {
        this.fx.audio.uiCue('spotted')
        this.say(`DROP POD JAMMED  /  DESTROY ${jammer.label} FIRST`, 2.4)
        return false
      }
      const inFriendly = ow.director.isPointInFriendlyTerritory(cx, cz, this.territory)
      const perks = ow.director.getPerks(this.territory, this.sector.stronghold?.getFriendlyHarvesterRate())
      if (!inFriendly && !perks.orbitalOverdrive && !this.settings.freeSandboxRepairs) {
        hotDropCost = 35
        if (this.territory.warSupplies < hotDropCost) {
          this.fx.audio.uiCue('spotted')
          this.say(
            `HOT-DROP REQUIRES ${hotDropCost} OM (HAVE ${this.territory.warSupplies} OM · CAPTURE SUNBREAK FOR FREE DROPS)`,
            2.6,
          )
          return false
        }
      }
    }

    // Stream target terrain chunks & base colliders synchronously BEFORE landing so touchdown is 100% solid!
    let landX = cx
    let landZ = cz
    const preY = this.nav.elevationAt(landX, landZ)
    const targetGround = new V(landX, preY, landZ)
    ow.updateStreaming(targetGround, undefined, undefined, true)
    // Nudge out of solid walls/boulders if clicked directly on one during open-map drop
    if (!bypassTerritoryCheck && !this.nav.isWalkable(landX, landZ)) {
      let found = false
      for (let rad = 2; rad <= 12 && !found; rad += 2) {
        for (let s = 0; s < 12; s++) {
          const ang = (s / 12) * Math.PI * 2
          const tx = T.MathUtils.clamp(cx + Math.cos(ang) * rad, -572, 572)
          const tz = T.MathUtils.clamp(cz + Math.sin(ang) * rad, -572, 572)
          if (this.nav.isWalkable(tx, tz)) {
            landX = tx
            landZ = tz
            found = true
            break
          }
        }
      }
    }
    if (hotDropCost > 0) {
      this.territory.warSupplies = Math.max(0, this.territory.warSupplies - hotDropCost)
    }
    const finalY = this.nav.elevationAt(landX, landZ) + 0.93
    const landPos = new V(landX, finalY, landZ)
    this.cancelActiveInputs()
    if (this.speeder.isActive) this.speeder.clear()
    this.speederHopQueued = false
    this.speederRamCooldown = new WeakMap()
    this.held = undefined
    this.crouching = false
    this.crouchToggle = false
    this.crouch = 0
    this.capsuleHalfH = STAND_HALF_H
    this.capsule.setHalfHeight(STAND_HALF_H)
    this.overdriveCharge = 0
    this.overdriveBlend = 0
    this.airDashUsed = false
    this.tacticalMapOpen = false

    const useInstant = !opts?.forcePod && (forceInstant || this.settings.redeployStyle === 'instant')
    if (useInstant) {
      this.redeployActive = false
      this.redeployAltitude = 0
      this.playerDropPod.clear()
      this.player.setTranslation(landPos, true)
      this.world.propagateModifiedBodyPositionsToColliders()
      this.velocity.setScalar(0)
      this.dashTime = 0
      this.gliding = false
      this.yaw = yaw
      this.pitch = 0
      this.renderPosition.copy(landPos)
      this.previous.copy(landPos)
      this.look(landPos)
      this.fx.audio.uiCue('sectorSwap')
      this.say(`WARPED  /  ${label}`, 1.9)
      return true
    }

    // Dramatic 3D Aegis Mk-IV Orbital Drop-Pod Descent!
    this.redeployActive = true
    this.redeployTarget.copy(landPos)
    this.redeployYaw = yaw
    this.redeployLabel = label
    this.redeployElapsed = 0
    this.redeployDuration = 2.35
    this.redeployAltitude = 128
    const startPos = new V(landX, finalY + this.redeployAltitude, landZ)
    this.playerDropPod.beginDescent(new V(landX, finalY - 0.93, landZ), yaw, this.redeployAltitude)
    this.player.setTranslation(startPos, true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.velocity.setScalar(0)
    this.dashTime = 0
    this.gliding = false
    this.yaw = yaw
    this.pitch = -0.58
    this.renderPosition.copy(startPos)
    this.previous.copy(startPos)
    this.look(startPos)
    this.fx.audio.dropPodEntry(startPos)
    this.say(
      hotDropCost > 0
        ? `ORBITAL HOT-DROP  /  ${label} (-${hotDropCost} OM · SPACE TO SKIP)`
        : `ORBITAL DROP POD  /  ${label} (SPACE TO SKIP)`,
      2.2,
    )
    return true
  }

  private finishOrbitalRedeploy() {
    if (!this.redeployActive) return
    const land = this.redeployTarget.clone()
    this.redeployActive = false
    this.redeployAltitude = 0
    // Place player cleanly right in front of the opened Aegis Mk-IV pod cabin (facing yaw)
    const fwdX = -Math.sin(this.redeployYaw)
    const fwdZ = -Math.cos(this.redeployYaw)
    const podGround = new V(land.x - fwdX * 1.15, land.y - 0.93, land.z - fwdZ * 1.15)
    this.playerDropPod.onTouchdown(podGround, this.fx)
    this.player.setTranslation(land, true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.velocity.setScalar(0)
    this.previous.copy(land)
    this.renderPosition.copy(land)
    this.yaw = this.redeployYaw
    this.pitch = 0
    this.look(land)
    this.landingVel = Math.max(this.landingVel, 5.5)
    this.triggerJuice(0.03, 0.72)
    this.fx.audio.land(this.groundSurfaceAt(land), 1.0, true)
    this.say(`TOUCHDOWN  /  ${this.redeployLabel}`, 1.8)
  }

  private stepOrbitalRedeploy(dt: number) {
    if (!this.redeployActive) return
    this.redeployElapsed += dt
    const t = Math.min(1, this.redeployElapsed / this.redeployDuration)
    // Fast terminal plunge followed by crisp retro-thruster deceleration in final 28%!
    const ease = t < 0.72 ? (t / 0.72) * 0.84 : 0.84 + (1 - Math.pow(1 - (t - 0.72) / 0.28, 3)) * 0.16
    const alt = Math.max(0, (1 - ease) * 128)
    this.redeployAltitude = alt
    const pos = new V(this.redeployTarget.x, this.redeployTarget.y + alt, this.redeployTarget.z)
    this.playerDropPod.updateDescent(t, alt, this.time, this.fx)
    this.player.setTranslation(pos, true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.pitch = T.MathUtils.lerp(-0.58, -0.05, Math.pow(t, 1.8))
    if (t > 0.72 && t < 0.94) {
      this.triggerJuice(0, 0.22)
    }
    if (t >= 1) {
      this.finishOrbitalRedeploy()
    }
  }

  /** Toggle the Aegis VX-Skiff Omnimatter Hover-Speeder (Sector 06 fast cross-map travel!). */
  toggleSpeeder(): boolean {
    if (!this.sector.openWorld || this.redeployActive) return false
    if (this.speeder.isRiding) {
      this.dismountSpeeder(false)
      return true
    }
    return this.summonSpeeder()
  }

  summonSpeeder(): boolean {
    if (!this.sector.openWorld || this.redeployActive || this.speeder.isRiding) return false
    const pPos = vec(this.player.translation())
    // Verify clear static overhead ceiling clearance so player never clips through low bunker roofs
    // (ignore kinematic/dynamic soldier capsules standing right beside us in FOLLOW mode!)
    const overhead = this.rayStaticWorld(new V(pPos.x, pPos.y + 0.35, pPos.z), up, 3.0)
    if (overhead && overhead.timeOfImpact < 2.4) {
      this.fx.audio.uiCue('spotted')
      this.say('VX-SKIFF BLOCKED  /  MOVE OUTDOORS FOR OMNIMATTER FABRICATION', 2.0)
      return false
    }
    this.cancelActiveInputs()
    this.held = undefined
    this.crouching = false
    this.crouchToggle = false
    this.crouch = 0
    this.capsuleHalfH = STAND_HALF_H
    this.capsule.setHalfHeight(STAND_HALF_H)
    this.gliding = false
    this.overdriveCharge = 0
    this.overdriveBlend = 0
    this.dashTime = 0
    this.speederHopQueued = false
    this.speederRamCooldown = new WeakMap()
    const groundY = this.sampleSpeederGroundY(pPos.x, pPos.z)
    this.speeder.summon(pPos, this.yaw, groundY, this.velocity, this.fx)
    this.player.setTranslation(this.speeder.pos, true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.previous.copy(this.speeder.pos)
    this.renderPosition.copy(this.speeder.pos)
    this.fx.audio.speederCue('summon')
    this.say('VX-SKIFF PRINTED  /  SHIFT BOOST · SPACE HOP · N/F/E BAIL', 2.4)
    return true
  }

  dismountSpeeder(triggerBulletTime = false) {
    if (!this.speeder.isRiding) return
    const { exitPos, exitVel } = this.speeder.dismount(this.fx)
    this.speederHopQueued = false
    this.player.setTranslation(exitPos, true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.previous.copy(exitPos)
    this.renderPosition.copy(exitPos)
    this.velocity.copy(exitVel)
    this.grounded = false
    this.airDashUsed = false
    if (triggerBulletTime && !this.bulletTime && this.focus > 8) {
      this.toggleBulletTime()
    }
    this.fx.audio.uiCue('sectorSwap')
  }

  private sampleSpeederGroundY(x: number, z: number): number {
    let gy = this.nav.elevationAt(x, z)
    const owTerrain = this.sector.openWorld?.terrain
    if (owTerrain?.hasPendingBroadphaseSync()) {
      const pendingY = owTerrain.samplePendingColliderY(x, z)
      if (pendingY !== null && pendingY > gy) gy = pendingY
    }
    return gy
  }

  private handleSpeederRam(pos: Vec, vel: Vec, speed: number, riding: boolean): boolean {
    let hitSomething = false
    // 1. Kinetic ramming against live hostile soldiers (respects Super Soldier blunt-trauma invariant!)
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (!b.anatomy.alive || b.ai.extracted || b.team === 'friendly') continue
      const lastCd = this.speederRamCooldown.get(b) ?? -10
      if (this.time - lastCd < 0.45) continue
      const bp = this._botPositions[i] ?? vec(b.body.translation())
      const dx = bp.x - pos.x
      const dz = bp.z - pos.z
      if (dx * dx + dz * dz > 2.25 * 2.25 || Math.abs(bp.y - pos.y) > 2.2) continue
      this.speederRamCooldown.set(b, this.time)
      hitSomething = true
      const dir =
        vel.lengthSq() > 1e-4
          ? vel.clone().normalize()
          : new V(-Math.sin(this.speeder.yaw), 0, -Math.cos(this.speeder.yaw))
      this.applyAnatomicalHit(
        b,
        speed >= 24 ? 'vitals' : 'torso',
        bp,
        dir,
        dir.clone().negate(),
        new V(0, 0.25, 0.16),
        {
          limbDamage: speed >= 24 ? 90 : 48,
          limbDismember: 'none',
          headTrauma: 'intact',
          chestRupture: false,
          armorPen: 1.6,
          stagger: 1.0,
          impulse: Math.min(26, speed * 0.62),
          gorePower: 0.75,
          gibScale: 0.1,
          exitSplatter: false,
          impactStyle: 'blunt',
          weaponKind: 'blunt_prop',
        },
      )
      this.fx.audio.propFoley('impact', bp)
      this.fx.burst(bp, 0x62f4ff, 10, 6.2)
      if (riding) this.triggerJuice(0.02, 0.35)
    }

    // 2. Explode red fuel barrels on contact!
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i]
      if (!p.isBarrel || p.destroyed || p.streamDisabled) continue
      const pp = p.curPos
      if (Math.hypot(pp.x - pos.x, pp.z - pos.z) < 2.35 && Math.abs(pp.y - pos.y) < 2.1) {
        this.explodeBarrel(p)
        hitSomething = true
      }
    }

    // 2b. Kinetic ram against Syndicate Hover-Convoys!
    const owEvents = this.sector.openWorld?.events
    if (owEvents && speed >= 16) {
      for (let i = 0; i < owEvents.convoys.length; i++) {
        const cv = owEvents.convoys[i]
        if (Math.hypot(cv.pos.x - pos.x, cv.pos.z - pos.z) < 4.2 && Math.abs(cv.pos.y - pos.y) < 2.8) {
          owEvents.damageConvoy(cv, Math.round(speed * 2.2), this.fx)
          this.fx.audio.propFoley('impact', cv.pos)
          if (riding) this.triggerJuice(0.03, 0.55)
          hitSomething = true
        }
      }
    }

    // 3. Uncrewed coasting skiff halts & reclaims on solid obstacle impact
    if (!riding && !hitSomething && !this.nav.isWalkable(pos.x, pos.z)) {
      this.fx.burst(pos, 0x56f4ff, 16, 7.5)
      hitSomething = true
    }
    return hitSomething
  }

  private stepSpeeder(dt: number) {
    if (!this.speeder.isActive) return
    const throttle = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0)
    const steer = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0)
    const boost = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
    const hop = this.speederHopQueued
    this.speederHopQueued = false

    const res = this.speeder.update(
      dt,
      this.time,
      {
        throttle,
        steer,
        boost,
        hop,
        aimYaw: this.yaw,
      },
      {
        sampleGroundY: (x, z) => this.sampleSpeederGroundY(x, z),
        moveCapsule: (delta) => {
          this.controller.computeColliderMovement(this.capsule, delta, undefined, QUERY_NO_RAGDOLL)
          return vec(this.controller.computedMovement())
        },
        onRamCheck: (pos, vel, spd, riding) => this.handleSpeederRam(pos, vel, spd, riding),
        onAudioReclaim: (pos) => this.fx.audio.dropPodReclaim(pos),
        onAudioHop: () => this.fx.audio.speederCue('hop'),
        onAudioBoost: () => this.fx.audio.speederCue('boost'),
      },
      this.fx,
    )

    if (res.riderPos) {
      this.player.setNextKinematicTranslation(res.riderPos)
      this.velocity.copy(this.speeder.vel)
      this.grounded = this.speeder.grounded
      this.motion = 0
      this.sprinting = false
    }
  }

  // ============================================================================
  // SECTOR 06 — OPEN-WORLD SANDBOX: STREAMING, A-LIFE, REPAIR, DIRECTOR & SAVE
  // ============================================================================

  private scheduleOpenWorldAutoSave() {
    if (!this.sector.openWorld) return
    this.openWorldAutoSaveCooldown = 1.5
  }

  getBaseRepairQuote(baseId: string): BaseRepairQuote | null {
    const ow = this.sector.openWorld
    const sh = this.sector.stronghold
    const base = this.territory.getBase(baseId)
    if (!ow || !sh || !base) return null
    const perks = ow.director.getPerks(this.territory)
    let enemyCountAtBase = 0
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (b.anatomy.alive && b.team === 'enemy' && b.ai.baseId === baseId) enemyCountAtBase++
    }
    enemyCountAtBase += this.getDehydratedBaseEnemyCount(baseId)
    return ow.repair.getRepairQuote(base, sh, {
      foundryPerk: perks.naniteFoundry,
      freeSandbox: this.settings.freeSandboxRepairs,
      enemyCountAtBase,
    })
  }

  /**
   * Initiate Aegis Nanite Base Repair or Full Ruin Reconstruction (via Terminal, [Tab] Map, Director, or Syndicate!).
   */
  startBaseRepair(
    baseId: string,
    opts: { instant?: boolean; targetOwner?: BaseOwnership; fromSyndicate?: boolean } = {},
  ): boolean {
    const ow = this.sector.openWorld
    const base = this.territory.getBase(baseId)
    if (!ow || !base) return false
    const targetOwner: BaseOwnership = opts.targetOwner ?? (opts.fromSyndicate ? 'hostile' : 'friendly')

    if (opts.instant) {
      ow.repair.cancelJob(baseId)
      this.completeOpenWorldRepair(baseId, targetOwner, base.cratered || base.coreDestroyed || base.status === 'destroyed')
      return true
    }

    if (opts.fromSyndicate) {
      ow.repair.startJob(baseId, base.spec.center, base.spec.radius, {
        targetOwner: 'hostile',
        isRebuild: true,
        duration: 24,
        cost: 0,
      })
      this.fx.audio.uiCue('alarm')
      return true
    }

    const quote = this.getBaseRepairQuote(baseId)
    if (!quote) return false
    if (quote.blockedReason) {
      this.fx.audio.uiCue('spotted')
      this.say(`${base.spec.shortName}  /  ${quote.blockedReason}`, 2.1)
      return false
    }
    if (this.territory.warSupplies < quote.cost) {
      this.fx.audio.uiCue('spotted')
      this.say(
        `NEED ${quote.cost} OM TO ${quote.isRebuild ? 'REBUILD' : 'REPAIR'} ${base.spec.shortName} (HAVE ${this.territory.warSupplies} OM)`,
        2.4,
      )
      return false
    }
    this.territory.warSupplies -= quote.cost
    ow.repair.startJob(baseId, base.spec.center, base.spec.radius, {
      targetOwner,
      isRebuild: quote.isRebuild,
      duration: quote.duration,
      cost: quote.cost,
    })
    this.fx.audio.uiCue('uplinkStart')
    this.say(
      `AEGIS FAB-POD DEPLOYED  /  ${quote.isRebuild ? 'REBUILDING' : 'REPAIRING'} ${base.spec.name} (${Math.round(quote.duration)}s)`,
      2.6,
    )
    return true
  }

  private completeOpenWorldRepair(baseId: string, targetOwner: BaseOwnership, isRebuild: boolean) {
    const ow = this.sector.openWorld
    const base = this.territory.getBase(baseId)
    if (!ow || !base) return

    const preserveActiveRaid = !isRebuild && targetOwner === 'friendly' && base.underRaid
    const prevRaidProgress = base.raidProgress

    // 1. Reclaim all CSG wall carves & collapses inside this base footprint (prevents ever saturating global 96-slot budget!)
    this.destruction.reclaimCarvesInZone(base.spec.center, base.spec.radius + 12, true)
    // 2. Restore intact base geometry, colliders, subsystems, turrets, barriers, glass & local nav
    ow.streamer.restoreBaseAt(baseId, targetOwner)
    this.rebuildDecalIndex()

    // Lift player cleanly onto the restored concrete apron if they watched a Nova crater rebuild from inside the pit
    if (isRebuild && !this.redeployActive) {
      const restoredCell = ow.streamer.getBase(baseId)
      if (restoredCell) {
        const pPos = this.speeder.isRiding ? this.speeder.pos : this.player.nextTranslation()
        const dx = pPos.x - restoredCell.center.x
        const dz = pPos.z - restoredCell.center.z
        const pHalfSpan = this.capsuleHalfH + CAPSULE_RADIUS
        const minPadY = restoredCell.padY + (this.speeder.isRiding ? 1.06 : pHalfSpan + 0.06)
        if (dx * dx + dz * dz <= (restoredCell.radius + 4) * (restoredCell.radius + 4) && pPos.y < minPadY - 0.15) {
          const lifted = new V(pPos.x, minPadY, pPos.z)
          this.player.setTranslation(lifted, true)
          this.player.setNextKinematicTranslation(lifted)
          this._tickPlayerPos.copy(lifted)
          this.previous.copy(lifted)
          this.renderPosition.copy(lifted)
          if (this.speeder.isRiding) {
            this.speeder.pos.copy(lifted)
            this.speeder.prevPos.copy(lifted)
          }
          this.world.propagateModifiedBodyPositionsToColliders()
        }
      }
    }

    // 3. Synchronize TerritoryBaseState cleanly
    base.cratered = false
    base.craterStyle = 'none'
    base.coreDestroyed = false
    base.baseLost = false
    base.alerted = false
    base.counterAttackTriggered = false
    base.qrfWavesSent = 0
    base.ownership = targetOwner
    if (preserveActiveRaid) {
      base.underRaid = true
      base.raidProgress = prevRaidProgress
      base.status = 'contested'
      base.captureState = 'captured'
      base.captureProgress = 1
      base.infiltrated = true
      base.reservesActivated = true
      ow.streamer.setBaseRaidVisualAt(baseId, true)
      ow.director.basesRepaired++
    } else {
      if (this.territory.activeRaidBaseId === baseId) {
        this.territory.activeRaidBaseId = null
        for (let i = this.bots.length - 1; i >= 0; i--) {
          if (this.bots[i].ai.raidTargetBaseId === baseId) this.removeBotAt(i)
        }
      }
      base.underRaid = false
      base.raidProgress = 0
      if (targetOwner === 'friendly') {
        base.status = 'captured'
        base.captureState = 'captured'
        base.captureProgress = 1
        base.infiltrated = true
        base.reservesActivated = true
        ow.director.basesRepaired++
      } else {
        base.status = 'hostile'
        base.captureState = 'idle'
        base.captureProgress = 0
        base.infiltrated = false
        base.reservesActivated = false
      }
    }
    this.territory.completed = false
    this.territory.dismissedDebrief = true

    // Clear stale hydrated garrison snapshot and re-populate if currently streamed in (keep live defenders during an active raid!)
    if (!preserveActiveRaid) {
      this.baseGarrisonSnapshots.delete(baseId)
      this.pendingBaseGarrisonRoles.delete(baseId)
      this.clearBaseBots(baseId)
      this.hydratedBaseGarrisons.delete(baseId)
      const cell = ow.streamer.getBase(baseId)
      if (cell?.streamed) {
        this.hydrateBaseGarrison(baseId)
      }
    }

    // Apply Blackridge turret hardening perk sync
    const perks = ow.director.getPerks(this.territory)
    this.sector.stronghold?.setTurretHardenedBonus(perks.defenseNetwork)

    this.fx.audio.uiCue('objectiveDone')
    this.say(
      targetOwner === 'friendly'
        ? `${base.spec.name} ${isRebuild ? 'REBUILT' : 'REPAIRED'}  /  100% AEGIS INTEGRITY (+${base.spec.perkLabel})`
        : `${base.spec.name} REBUILT BY SYNDICATE  /  HOSTILE GARRISON ONLINE`,
      2.8,
    )
    this.scheduleOpenWorldAutoSave()
  }

  /** Instant Sandbox Director Controls on the [Tab] World Map for rapid open-world testing & feel tuning! */
  runDirectorAction(
    baseId: string,
    action: 'repair' | 'flip_friendly' | 'flip_hostile' | 'crater_jdam' | 'crater_nova' | 'raid' | 'spawn_patrol',
  ): boolean {
    const ow = this.sector.openWorld
    const base = this.territory.getBase(baseId)
    if (!ow || !base) return false

    if (action === 'repair') {
      const targetOwner: BaseOwnership =
        base.status === 'hostile' || base.status === 'capturing' ? 'hostile' : 'friendly'
      return this.startBaseRepair(baseId, { instant: true, targetOwner })
    }
    if (action === 'flip_friendly') {
      return this.startBaseRepair(baseId, { instant: true, targetOwner: 'friendly' })
    }
    if (action === 'flip_hostile') {
      return this.startBaseRepair(baseId, { instant: true, targetOwner: 'hostile' })
    }
    if (action === 'crater_jdam' || action === 'crater_nova') {
      const style = action === 'crater_nova' ? 'nova' : 'jdam'
      ow.repair.cancelJob(baseId)
      this.destruction.reclaimCarvesInZone(base.spec.center, base.spec.radius + 12, false)
      ow.streamer.craterBaseAt(baseId, style)
      this.territory.onBaseCratered(baseId, style, this.sector, this.buildMissionBotViews(true))
      this.clearBaseBots(baseId)
      this.hydratedBaseGarrisons.delete(baseId)
      this.baseGarrisonSnapshots.delete(baseId)
      this.pendingBaseGarrisonRoles.delete(baseId)
      this.fx.audio.uiCue('objectiveDone')
      this.say(`DIRECTOR  /  ${base.spec.name} ${style === 'nova' ? 'NOVA CRATERED' : 'JDAM CRATERED'}`, 2.2)
      this.scheduleOpenWorldAutoSave()
      return true
    }
    if (action === 'raid') {
      if (base.status !== 'captured') {
        this.say(`DIRECTOR  /  CAPTURE ${base.spec.shortName} BEFORE TRIGGERING COUNTER-RAID`, 2.0)
        return false
      }
      return this.triggerTerritoryCounterRaid(baseId)
    }
    if (action === 'spawn_patrol') {
      const bp = OPEN_WORLD_BASE_MAP.get(baseId)
      if (!bp || !bp.neighbors.length) return false
      const dst = bp.neighbors[Math.floor(Math.random() * bp.neighbors.length)]
      const team = base.status === 'captured' || base.status === 'contested' ? 'friendly' : 'enemy'
      const sq = ow.director.spawnPatrolBetween(baseId, dst, team, 0.12)
      if (sq) {
        this.say(`DIRECTOR  /  DISPATCHED ${team === 'friendly' ? 'AEGIS' : 'SYNDICATE'} PATROL FROM ${base.spec.shortName}`, 2.0)
        return true
      }
      return false
    }
    return false
  }

  private syncOpenWorldPropStreaming(focusPos: Vec) {
    const ow = this.sector.openWorld
    if (!ow) return
    const terrain = ow.terrain
    const streamInSq = 185 * 185
    const streamOutSq = 220 * 220
    let dirty = false
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i]
      if (p.destroyed || this.held === p) continue
      let px: number
      let pz: number
      if (p.streamDisabled) {
        px = p.curPos.x
        pz = p.curPos.z
      } else {
        const pp = p.body.translation()
        px = pp.x
        pz = pp.z
        p.curPos.set(pp.x, pp.y, pp.z)
      }
      const dx = px - focusPos.x
      const dz = pz - focusPos.z
      const dSq = dx * dx + dz * dz
      const hasPhys = terrain.hasPhysicsAt(px, pz)
      if (p.streamDisabled) {
        if (dSq <= streamInSq && hasPhys) {
          p.streamDisabled = false
          p.body.setEnabled(true)
          p.model.visible = true
          p.sleepSynced = false
          dirty = true
        }
      } else if (dSq > streamOutSq || !hasPhys) {
        p.streamDisabled = true
        p.body.setEnabled(false)
        p.model.visible = false
        p.shade.visible = false
        p.sleepSynced = true
        dirty = true
      }
    }
    if (dirty) this.world.propagateModifiedBodyPositionsToColliders()
  }

  private clearBaseBots(baseId: string) {
    for (let i = this.bots.length - 1; i >= 0; i--) {
      if (this.bots[i].ai.baseId === baseId) {
        this.removeBotAt(i)
      }
    }
  }

  private hydrateBaseGarrison(baseId: string) {
    const base = this.territory.getBase(baseId)
    if (!base || base.status === 'destroyed' || base.cratered) return
    if (this.hydratedBaseGarrisons.has(baseId)) return
    this.hydratedBaseGarrisons.add(baseId)
    this.pendingBaseGarrisonRoles.delete(baseId)

    const snap = this.baseGarrisonSnapshots.get(baseId)
    const isFriendly = base.status === 'captured' || base.status === 'contested'
    const preLen = this.bots.length
    const fCap = isFriendly ? this.friendlyCap() : 0
    let activeCount = isFriendly ? this.activeFriendlyCount() : this.activeEnemyCount()
    const cap = isFriendly ? fCap : 48

    if (snap && (snap.team === 'friendly') === isFriendly) {
      const spawns = isFriendly ? base.spec.friendlyGarrison : base.spec.initialBots
      for (let i = 0; i < snap.roles.length; i++) {
        if (activeCount >= cap) {
          this.pendingBaseGarrisonRoles.set(baseId, {
            team: snap.team,
            roles: snap.roles.slice(i),
            nextSpawnIdx: i,
            alerted: isFriendly || snap.alerted,
          })
          break
        }
        const sp = spawns[i % Math.max(1, spawns.length)]
        if (!sp) continue
        this.addBot(sp.x, sp.z, snap.roles[i], preLen + i, {
          y: sp.y,
          postYaw: sp.postYaw,
          zone: sp.zone,
          baseId,
          team: snap.team,
          isGarrison: isFriendly,
          garrisonHome: isFriendly ? new V(sp.x, sp.y ?? base.spec.center.y, sp.z) : undefined,
          alertState: isFriendly || snap.alerted ? 'alert' : 'patrol',
          isReinforcement: true,
          skipRevive: false,
          deferBroadphaseSync: true,
        })
        activeCount++
      }
    } else if (isFriendly) {
      for (let i = 0; i < base.spec.friendlyGarrison.length; i++) {
        if (activeCount >= cap) {
          this.pendingBaseGarrisonRoles.set(baseId, {
            team: 'friendly',
            roles: base.spec.friendlyGarrison.slice(i).map((s) => s.role),
            nextSpawnIdx: i,
            alerted: true,
          })
          break
        }
        const sp = base.spec.friendlyGarrison[i]
        this.addBot(sp.x, sp.z, sp.role, preLen + i, {
          y: sp.y,
          postYaw: sp.postYaw,
          zone: sp.zone,
          baseId,
          team: 'friendly',
          isGarrison: true,
          garrisonHome: new V(sp.x, sp.y ?? base.spec.center.y, sp.z),
          alertState: 'alert',
          isReinforcement: true,
          skipRevive: false,
          deferBroadphaseSync: true,
        })
        activeCount++
      }
    } else {
      for (let i = 0; i < base.spec.initialBots.length; i++) {
        if (activeCount >= cap) {
          this.pendingBaseGarrisonRoles.set(baseId, {
            team: 'enemy',
            roles: base.spec.initialBots.slice(i).map((s) => s.role),
            nextSpawnIdx: i,
            alerted: base.alerted,
          })
          break
        }
        const sp = base.spec.initialBots[i]
        this.addBot(sp.x, sp.z, sp.role, preLen + i, {
          y: sp.y,
          patrol: sp.patrol,
          postYaw: sp.postYaw,
          zone: sp.zone,
          baseId,
          team: 'enemy',
          alertState: base.alerted ? 'alert' : 'patrol',
          isReinforcement: true,
          skipRevive: false,
          deferBroadphaseSync: true,
        })
        activeCount++
      }
    }
    if (this.bots.length > preLen) {
      this.world.propagateModifiedBodyPositionsToColliders()
      this.refreshBotPositions(preLen)
    }
  }

  private drainPendingBaseGarrisons() {
    if (this.pendingBaseGarrisonRoles.size === 0) return
    const preLen = this.bots.length
    let activeFriendly = -1
    let activeEnemy = -1
    const fCap = this.friendlyCap()
    for (const [baseId, pend] of this.pendingBaseGarrisonRoles) {
      if (!this.hydratedBaseGarrisons.has(baseId)) {
        this.pendingBaseGarrisonRoles.delete(baseId)
        continue
      }
      const base = this.territory.getBase(baseId)
      if (!base || base.status === 'destroyed' || base.cratered) {
        this.pendingBaseGarrisonRoles.delete(baseId)
        continue
      }
      const isFriendly = base.status === 'captured' || base.status === 'contested'
      if ((pend.team === 'friendly') !== isFriendly) {
        this.pendingBaseGarrisonRoles.delete(baseId)
        continue
      }
      const cap = isFriendly ? fCap : 48
      if (isFriendly) {
        if (activeFriendly < 0) activeFriendly = this.activeFriendlyCount()
      } else {
        if (activeEnemy < 0) activeEnemy = this.activeEnemyCount()
      }
      let activeCount = isFriendly ? activeFriendly : activeEnemy
      const spawns = isFriendly ? base.spec.friendlyGarrison : base.spec.initialBots
      let drained = 0
      while (drained < pend.roles.length && activeCount < cap) {
        const spawnIdx = pend.nextSpawnIdx++
        const sp = spawns[spawnIdx % Math.max(1, spawns.length)]
        const role = pend.roles[drained]
        drained++
        if (!sp) continue
        this.addBot(sp.x, sp.z, role, this.bots.length, {
          y: sp.y,
          patrol: !isFriendly && 'patrol' in sp ? sp.patrol : undefined,
          postYaw: sp.postYaw,
          zone: sp.zone,
          baseId,
          team: pend.team,
          isGarrison: isFriendly,
          garrisonHome: isFriendly ? new V(sp.x, sp.y ?? base.spec.center.y, sp.z) : undefined,
          alertState: isFriendly || pend.alerted || base.alerted ? 'alert' : 'patrol',
          isReinforcement: true,
          skipRevive: false,
          deferBroadphaseSync: true,
        })
        activeCount++
      }
      if (isFriendly) activeFriendly = activeCount
      else activeEnemy = activeCount
      if (drained >= pend.roles.length) {
        this.pendingBaseGarrisonRoles.delete(baseId)
      } else if (drained > 0) {
        pend.roles.splice(0, drained)
      }
    }
    if (this.bots.length > preLen) {
      this.world.propagateModifiedBodyPositionsToColliders()
      this.refreshBotPositions(preLen)
    }
  }

  private dehydrateBaseGarrison(baseId: string) {
    if (!this.hydratedBaseGarrisons.has(baseId)) return
    this.hydratedBaseGarrisons.delete(baseId)
    const base = this.territory.getBase(baseId)
    const survivingRoles: SoldierRole[] = []
    const expectedTeam: SoldierTeam =
      base && (base.status === 'captured' || base.status === 'contested') ? 'friendly' : 'enemy'
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const b = this.bots[i]
      if (b.ai.baseId !== baseId || b.ai.virtualSquadId) continue
      // Strictly snapshot defenders belonging to the base's live expectedTeam so leftover
      // opposite-team bots after a counter-raid flip can never corrupt `snap.team` or `roles`!
      if (b.anatomy.alive && !b.ai.extracted && b.team === expectedTeam) {
        survivingRoles.push(b.role)
      }
      this.removeBotAt(i)
    }
    const pend = this.pendingBaseGarrisonRoles.get(baseId)
    if (pend) {
      this.pendingBaseGarrisonRoles.delete(baseId)
      if (pend.team === expectedTeam) {
        for (let i = 0; i < pend.roles.length; i++) survivingRoles.push(pend.roles[i])
      }
    }
    if (base && base.status !== 'destroyed') {
      this.baseGarrisonSnapshots.set(baseId, {
        team: expectedTeam,
        roles: survivingRoles,
        alerted: base.alerted,
      })
    }
  }

  private hydrateVirtualSquad(sq: VirtualSquad, combatHot = false, skipRevive = false) {
    const preLen = this.bots.length
    const count = sq.members.length
    const isGarrison = sq.kind === 'garrison'
    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + sq.yaw
      const rad = count > 1 ? 2.4 : 0
      const bx = T.MathUtils.clamp(sq.pos.x + Math.cos(ang) * rad, -574, 574)
      const bz = T.MathUtils.clamp(sq.pos.z + Math.sin(ang) * rad, -574, 574)
      const by = this.nav.elevationAt(bx, bz)
      this.addBot(bx, bz, sq.members[i], preLen + i, {
        y: by,
        postYaw: sq.yaw,
        zone: 'exterior',
        team: sq.team,
        alertState: sq.team === 'friendly' || combatHot || !!sq.skirmishWithId ? 'alert' : 'patrol',
        isReinforcement: true,
        isGarrison,
        garrisonHome: isGarrison ? sq.pos.clone() : undefined,
        assaultTargetBaseId: sq.kind === 'assault' ? sq.targetBaseId : undefined,
        skipRevive,
        deferBroadphaseSync: true,
        virtualSquadId: sq.id,
        poiId: sq.poiId,
      })
    }
    if (!skipRevive && this.bots.length > preLen) {
      this.world.propagateModifiedBodyPositionsToColliders()
      this.refreshBotPositions(preLen)
    }
  }

  /**
   * Deploy a newly assigned Aegis Checkpoint Garrison via Orbital Drop Pods instead of popping
   * soldiers out of thin air right in front of the player when a roadblock or watchtower is cleared!
   */
  private deployCheckpointGarrisonViaPods(sq: VirtualSquad): boolean {
    if (sq.deploying || sq.hydrated || sq.members.length === 0) return false
    const cap = this.friendlyCap()
    const curAllies = this.activeFriendlyCount() + this.reinforcements.pendingFriendlyDeployCount
    const avail = cap - curAllies
    if (avail <= 0) return false

    const dropCount = Math.min(sq.members.length, avail)
    // Offset LZ slightly beside the checkpoint so pods always clear gantries/towers cleanly in open sky
    const offDist = 7.5
    const rawLz = new V(
      T.MathUtils.clamp(sq.pos.x + Math.sin(sq.yaw) * offDist, -565, 565),
      sq.pos.y,
      T.MathUtils.clamp(sq.pos.z + Math.cos(sq.yaw) * offDist, -565, 565),
    )
    const hasSky = (x: number, y: number, z: number) => this.hasOpenSky(x, y, z)
    const layout = this.reinforcements.resolveDropLayout(
      rawLz,
      dropCount,
      this.nav,
      this.sector.navBoundsLimit,
      hasSky,
    )
    if (!layout.valid || layout.slots.length === 0) return false
    const actualCount = Math.min(dropCount, layout.slots.length)
    const faceOut = new V(sq.pos.x - Math.sin(sq.yaw) * 24, sq.pos.y, sq.pos.z - Math.cos(sq.yaw) * 24)
    const dropRes = this.reinforcements.callFriendlyDrop(
      rawLz,
      sq.members.slice(0, actualCount),
      faceOut,
      this.nav,
      this.sector.navBoundsLimit,
      hasSky,
      false,
      this.fx,
      0,
      undefined,
      layout,
      {
        virtualSquadId: sq.id,
        poiId: sq.poiId,
        garrisonHome: sq.pos.clone(),
      },
    )
    if (!dropRes.ok) return false
    sq.deploying = true
    sq.pendingPodDeploy = false
    return true
  }

  private dehydrateVirtualSquad(squadId: string) {
    const ow = this.sector.openWorld
    if (!ow) return
    const roles: SoldierRole[] = []
    let sx = 0
    let sy = 0
    let sz = 0
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const b = this.bots[i]
      if (b.ai.virtualSquadId !== squadId) continue
      if (b.anatomy.alive && !b.ai.extracted) {
        const bp = b.body.translation()
        sx += bp.x
        sy += bp.y
        sz += bp.z
        roles.push(b.role)
      }
      this.removeBotAt(i)
    }
    const avg = roles.length > 0 ? new V(sx / roles.length, sy / roles.length - 0.99, sz / roles.length) : undefined
    ow.director.markDehydrated(squadId, avg, roles)
  }

  private tickOpenWorld(worldDt: number, playerPos: Vec) {
    const ow = this.sector.openWorld
    if (!ow) return

    // 1. Gather priority active points (drop pods, gunships, active repairs, active raid, hydrated bases & squads)
    //    using reusable scratch buffers (zero 60 Hz heap churn!) sorted nearest-to-player first.
    const extraPts = this._owExtraPts
    extraPts.length = 0
    const forceIds = this._owForceIds
    forceIds.clear()
    const urgentForceIds = this._owUrgentForceIds
    urgentForceIds.clear()

    let tmpIdx = 0
    const pushTmpPt = (x: number, z: number) => {
      let v = this._owPodTmpPool[tmpIdx]
      if (!v) {
        v = new V(x, 0, z)
        this._owPodTmpPool.push(v)
      } else {
        v.set(x, 0, z)
      }
      tmpIdx++
      extraPts.push(v)
    }
    for (const p of this.reinforcements.getActiveDropPodCoords()) pushTmpPt(p.x, p.z)
    for (const g of this.reinforcements.getActiveGunshipCoords()) pushTmpPt(g.x, g.z)
    for (const job of ow.repair.getAllJobs()) {
      extraPts.push(job.center)
      forceIds.add(job.baseId)
    }
    if (this.pendingCraterBaseId) forceIds.add(this.pendingCraterBaseId)
    if (this.territory.activeRaidBaseId) {
      urgentForceIds.add(this.territory.activeRaidBaseId)
      const raidCell = ow.streamer.getBase(this.territory.activeRaidBaseId)
      if (raidCell) {
        for (let i = 0; i < raidCell.physicsFootprintPts.length; i++) extraPts.push(raidCell.physicsFootprintPts[i])
      }
    }

    // Keep terrain heightfields mounted underneath nearby hydrated bases (precomputed chunk-seam corners!) & squads
    const prioritized = this._owPrioritizedPts
    prioritized.length = 0
    for (let i = 0; i < ow.bases.length; i++) {
      const cell = ow.bases[i]
      if (!cell.streamed) continue
      const dx = cell.center.x - playerPos.x
      const dz = cell.center.z - playerPos.z
      const dSq = dx * dx + dz * dz
      const fp = cell.physicsFootprintPts
      for (let j = 0; j < fp.length; j++) {
        prioritized.push({ pt: fp[j], distSq: dSq + j })
      }
    }
    for (let i = 0; i < ow.director.squads.length; i++) {
      const sq = ow.director.squads[i]
      if (!sq.hydrated) continue
      const dx = sq.pos.x - playerPos.x
      const dz = sq.pos.z - playerPos.z
      prioritized.push({ pt: sq.pos, distSq: dx * dx + dz * dz })
    }
    if (prioritized.length > 1) prioritized.sort((a, b) => a.distSq - b.distSq)
    for (let i = 0; i < prioritized.length; i++) extraPts.push(prioritized[i].pt)

    ow.updateStreaming(playerPos, extraPts, forceIds, false, urgentForceIds)
    this.syncOpenWorldPropStreaming(playerPos)

    // Freeze any ragdoll resting on a distant evicted terrain chunk so it never wakes or falls into the void,
    // and prune wiped virtual-squad corpses past DEHYDRATE_DIST (265m) so dead patrol/POI bots never leak!
    const evictSq = 265 * 265
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const b = this.bots[i]
      if (b.anatomy.alive) continue
      const vsid = b.ai.virtualSquadId
      if (vsid && !ow.director.getSquad(vsid)?.hydrated) {
        const dx = b.corpsePos.x - playerPos.x
        const dz = b.corpsePos.z - playerPos.z
        if (dx * dx + dz * dz > evictSq) {
          this.removeBotAt(i)
          continue
        }
      }
      if (b.ragdoll && !ow.terrain.hasPhysicsAt(b.corpsePos.x, b.corpsePos.z)) {
        b.ragdoll.forceSleep()
        b.ragdoll.sleepSynced = true
        if (b.bisectRagdoll) {
          b.bisectRagdoll.forceSleep()
          b.bisectRagdoll.sleepSynced = true
        }
      }
    }
    for (let i = 0; i < this.corpses.length; i++) {
      const c = this.corpses[i]
      if (!c.ragdoll) continue
      if (!ow.terrain.hasPhysicsAt(c.corpsePos.x, c.corpsePos.z)) {
        c.ragdoll.forceSleep()
        c.ragdoll.sleepSynced = true
        if (c.bisectRagdoll) {
          c.bisectRagdoll.forceSleep()
          c.bisectRagdoll.sleepSynced = true
        }
      }
    }

    // 2. Sync base garrison hydration / dehydration with PoiCellStreamer!
    for (let i = 0; i < ow.bases.length; i++) {
      const cell = ow.bases[i]
      if (cell.blueprint.tier === 0) continue
      if (cell.streamed && !this.hydratedBaseGarrisons.has(cell.id)) {
        this.hydrateBaseGarrison(cell.id)
      } else if (!cell.streamed && this.hydratedBaseGarrisons.has(cell.id)) {
        this.dehydrateBaseGarrison(cell.id)
      }
    }
    if (this.pendingBaseGarrisonRoles.size > 0) {
      this.drainPendingBaseGarrisons()
    }

    // 3. Sync Blackridge Watch turret hardening perk
    const perks = ow.director.getPerks(this.territory)
    this.sector.stronghold?.setTurretHardenedBonus(perks.defenseNetwork)

    // 4. Tick active Nanite Base Repair & Ruin Reconstruction jobs
    const doneRepairs = ow.repair.update(worldDt, this.worldTime, playerPos, this.fx)
    for (let i = 0; i < doneRepairs.length; i++) {
      const ev = doneRepairs[i]
      this.completeOpenWorldRepair(ev.baseId, ev.targetOwner, ev.isRebuild)
    }

    // 4b. Crucible Overcharge buff & Thermal Updraft Vents
    if (this.crucibleOverchargeTimer > 0) {
      this.crucibleOverchargeTimer = Math.max(0, this.crucibleOverchargeTimer - worldDt)
      if (this.crucibleOverchargeKind === 'focus_overdrive') {
        this.focus = this.archetype.btMaxFocus
        this.thrusterFuel = 100
      }
      if (this.crucibleOverchargeTimer <= 0) {
        this.crucibleOverchargeKind = null
      }
    }
    if (this.updraftCooldown > 0) this.updraftCooldown = Math.max(0, this.updraftCooldown - worldDt)

    for (let i = 0; i < ow.landmarks.length; i++) {
      const lm = ow.landmarks[i]
      if (!lm.streamed) continue
      // Thermal Updraft Vent launch under Canyon Arch & Ironspine Conduit Trench!
      if (lm.updraftPos && lm.updraftRadius && this.updraftCooldown <= 0 && !this.redeployActive) {
        const dx = playerPos.x - lm.updraftPos.x
        const dz = playerPos.z - lm.updraftPos.z
        const dy = playerPos.y - lm.updraftPos.y
        if (dx * dx + dz * dz <= lm.updraftRadius * lm.updraftRadius && dy >= -1.0 && dy <= 14.0) {
          this.updraftCooldown = 0.95
          if (this.speeder.isRiding) {
            this.speeder.vel.y = Math.max(this.speeder.vel.y, 17.8)
            this.speeder.grounded = false
            this.speeder.boostFuel = 100
            this.fx.audio.speederCue('hop')
          } else {
            this.velocity.y = Math.max(this.velocity.y, 20.5)
            this.grounded = false
            this.thrusterFuel = 100
            this.airDashUsed = false
            this.fx.audio.dash(this.archetype.id)
          }
          this.fx.burst(lm.updraftPos.clone().add(new V(0, 1.2, 0)), 0x4cf4ff, 22, 12.5)
          this.say('THERMAL UPDRAFT  /  HOLD SPACE TO EXO-GLIDE', 1.6)
        }
      }
    }

    // 4c. Step Dynamic Corridor Events (Syndicate QRF Columns, Crucible Drops, Distress Flares, Dust Devils)
    ow.events.update(worldDt, this.time, playerPos, ow.director.getActiveSkirmishes(), this.fx, {
      onSpawnConvoyEscort: (convoy) => {
        const roles: SoldierRole[] = ['heavy', 'rifleman', 'grenadier', 'recon', 'medic']
        const preLen = this.bots.length
        for (let k = 0; k < roles.length; k++) {
          if (this.activeEnemyCount() >= 48) break
          const ang = convoy.yaw + (k - 2) * 0.95
          const ex = T.MathUtils.clamp(convoy.pos.x + Math.cos(ang) * 5.2, -574, 574)
          const ez = T.MathUtils.clamp(convoy.pos.z + Math.sin(ang) * 5.2, -574, 574)
          this.addBot(ex, ez, roles[k], preLen + k, {
            y: this.nav.elevationAt(ex, ez),
            team: 'enemy',
            alertState: 'alert',
            isReinforcement: true,
            deferBroadphaseSync: true,
          })
        }
        if (this.bots.length > preLen) {
          this.world.propagateModifiedBodyPositionsToColliders()
          this.refreshBotPositions(preLen)
        }
      },
      onConvoyDestroyed: (convoy) => {
        const om = 145
        this.territory.warSupplies += om
        this.modeMags = this.initModeMags()
        this.mags = this.initMags()
        this.grenadeInventory = buildGrenadeInventory(this.settings.grenadeSupply)
        ow.director.markBaseStarved(convoy.targetBaseId, 120)
        const dstName = this.territory.getBase(convoy.targetBaseId)?.spec.shortName ?? convoy.targetBaseId.toUpperCase()
        this.fx.audio.uiCue('objectiveDone')
        this.say(
          `SYNDICATE QRF COLUMN DESTROYED  /  +${om} OM · ${dstName} REINFORCEMENTS STARVED (120s)`,
          3.2,
        )
        this.scheduleOpenWorldAutoSave()
      },
      onConvoyArrived: (convoy) => {
        const dstName = this.territory.getBase(convoy.targetBaseId)?.spec.shortName ?? convoy.targetBaseId.toUpperCase()
        this.say(`SYNDICATE QRF COLUMN REINFORCED ${dstName}`, 2.0)
      },
      onCrucibleLanded: (drop) => {
        this.fx.radioChirp('contact')
        this.say(`${drop.label} TOUCHDOWN  /  ELIMINATE INTERCEPTORS OR LINK [F] FOR OVERCHARGE`, 3.0)
      },
      onSpawnCrucibleInterceptors: (drop) => {
        const roles: SoldierRole[] = ['recon', 'heavy', 'rifleman', 'grenadier', 'medic']
        const preLen = this.bots.length
        for (let k = 0; k < roles.length; k++) {
          if (this.activeEnemyCount() >= 48) break
          const a = (k / roles.length) * Math.PI * 2
          const ex = T.MathUtils.clamp(drop.pos.x + Math.cos(a) * 14, -574, 574)
          const ez = T.MathUtils.clamp(drop.pos.z + Math.sin(a) * 14, -574, 574)
          this.addBot(ex, ez, roles[k], preLen + k, {
            y: this.nav.elevationAt(ex, ez),
            team: 'enemy',
            alertState: 'alert',
            isReinforcement: true,
            deferBroadphaseSync: true,
            poiId: drop.id,
          })
        }
        if (this.bots.length > preLen) {
          this.world.propagateModifiedBodyPositionsToColliders()
          this.refreshBotPositions(preLen)
        }
      },
      onHydrateDistress: (ev) => {
        const allyRoles: SoldierRole[] = ['rifleman', 'heavy', 'medic']
        const hunterRoles: SoldierRole[] = ['rifleman', 'recon', 'grenadier', 'marksman', 'heavy']
        const preLen = this.bots.length
        for (let k = 0; k < allyRoles.length; k++) {
          if (this.activeFriendlyCount() >= this.friendlyCap()) break
          const a = (k / allyRoles.length) * Math.PI * 2
          const ax = T.MathUtils.clamp(ev.pos.x + Math.cos(a) * 2.4, -574, 574)
          const az = T.MathUtils.clamp(ev.pos.z + Math.sin(a) * 2.4, -574, 574)
          this.addBot(ax, az, allyRoles[k], preLen + k, {
            y: this.nav.elevationAt(ax, az),
            team: 'friendly',
            alertState: 'alert',
            isReinforcement: true,
            deferBroadphaseSync: true,
            distressEventId: ev.id,
          })
        }
        for (let k = 0; k < hunterRoles.length; k++) {
          if (this.activeEnemyCount() >= 48) break
          const a = (k / hunterRoles.length) * Math.PI * 2 + 0.5
          const ex = T.MathUtils.clamp(ev.pos.x + Math.cos(a) * 22, -574, 574)
          const ez = T.MathUtils.clamp(ev.pos.z + Math.sin(a) * 22, -574, 574)
          this.addBot(ex, ez, hunterRoles[k], this.bots.length, {
            y: this.nav.elevationAt(ex, ez),
            team: 'enemy',
            alertState: 'alert',
            isReinforcement: true,
            deferBroadphaseSync: true,
            distressEventId: ev.id,
          })
        }
        if (this.bots.length > preLen) {
          this.world.propagateModifiedBodyPositionsToColliders()
          this.refreshBotPositions(preLen)
        }
      },
    })

    // Auto-claim landed Crucible Drops once nearby interceptors are cleared & operator is within 14m (combat-first telemetry upload!)
    for (let i = ow.events.crucibleDrops.length - 1; i >= 0; i--) {
      const drop = ow.events.crucibleDrops[i]
      if (!drop.landed || drop.claimed || !drop.interceptSpawned) continue
      if (Math.hypot(drop.pos.x - playerPos.x, drop.pos.z - playerPos.z) > 14.0) continue
      let interceptorsAlive = 0
      for (let k = 0; k < this.bots.length; k++) {
        const b = this.bots[k]
        if (b.team === 'enemy' && b.anatomy.alive && !b.ai.extracted && b.ai.poiId === drop.id) {
          interceptorsAlive++
          break
        }
      }
      if (interceptorsAlive === 0) {
        const claimed = ow.events.claimCrucibleDrop(drop.id, this.fx)
        if (claimed) {
          this.territory.warSupplies += 100
          this.fx.audio.uiCue('objectiveDone')
          this.applyCrucibleOvercharge(claimed.overcharge, claimed.pos)
          this.scheduleOpenWorldAutoSave()
        }
      }
    }

    // Check active Distress Flares for rescue completion (all hunters eliminated -> survivors join mobile army!)
    for (let i = ow.events.distressEvents.length - 1; i >= 0; i--) {
      const ev = ow.events.distressEvents[i]
      if (!ev.hydrated || ev.resolved) continue
      let huntersAlive = 0
      let alliesAlive = 0
      for (let k = 0; k < this.bots.length; k++) {
        const b = this.bots[k]
        if (b.distressEventId !== ev.id || !b.anatomy.alive || b.ai.extracted) continue
        if (b.team === 'enemy') huntersAlive++
        else alliesAlive++
      }
      if (huntersAlive === 0) {
        ev.resolved = true
        for (let k = 0; k < this.bots.length; k++) {
          const b = this.bots[k]
          if (b.distressEventId === ev.id) {
            b.distressEventId = undefined
            b.ai.isGarrison = false
            b.ai.virtualSquadId = undefined
          }
        }
        if (alliesAlive > 0) {
          this.territory.warSupplies += 50
          this.fx.audio.uiCue('objectiveDone')
          this.say(
            `AEGIS FIRETEAM RESCUED (${alliesAlive} VETERANS JOINED YOUR ARMY)  /  +50 OM`,
            3.0,
          )
        }
      }
    }

    // 4d. Staged Spearhead Assault automatic trigger (advance within 72m of target base -> charge in together!)
    if (this.stagedAssaultBaseId) {
      const tb = this.territory.getBase(this.stagedAssaultBaseId)
      if (!tb || tb.status === 'captured' || tb.status === 'destroyed') {
        this.stagedAssaultBaseId = null
      } else {
        const distToBase = Math.hypot(playerPos.x - tb.spec.center.x, playerPos.z - tb.spec.center.z)
        const firedNearBase = this.keys.has('Fire') && distToBase <= tb.spec.radius + 95
        if (distToBase <= tb.spec.radius + 44 || firedNearBase) {
          this.launchStagedAssault()
        }
      }
    }

    // 4e. Step Wingman Hover-Skiffs (up to 6 allies flanking you in V-wing chevron when in FOLLOW + fast travel!)
    this.stepWingmanSkiffs(worldDt, playerPos)

    // 5. Sync hydrated A-Life virtual squad headcounts/positions back into WorldDirector (reverse-iterated for safe splice!)
    const squadBuckets = this._owSquadBuckets
    for (const bk of squadBuckets.values()) {
      bk.roles.length = 0
      this._owSquadBucketPool.push(bk)
    }
    squadBuckets.clear()
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      const sid = b.ai.virtualSquadId
      if (!sid) continue
      let bk = squadBuckets.get(sid)
      if (!bk) {
        bk = this._owSquadBucketPool.pop() ?? { sx: 0, sy: 0, sz: 0, roles: [] }
        bk.sx = bk.sy = bk.sz = 0
        bk.roles.length = 0
        squadBuckets.set(sid, bk)
      }
      if (b.anatomy.alive && !b.ai.extracted) {
        const bp = this._botPositions[i] ?? vec(b.body.translation())
        bk.sx += bp.x
        bk.sy += bp.y
        bk.sz += bp.z
        bk.roles.push(b.role)
      }
    }
    for (let i = ow.director.squads.length - 1; i >= 0; i--) {
      const sq = ow.director.squads[i]
      if (!sq) continue
      // Safety reconciliation: if an orbital pod-deploying squad has no pending pods left
      // (e.g., pod slot recycled during heavy salvo spam), settle its hydrated state cleanly.
      if (sq.deploying && !this.reinforcements.hasPendingPodsForSquad(sq.id)) {
        const bk = squadBuckets.get(sq.id)
        sq.deploying = false
        sq.hydrated = !!(bk && bk.roles.length > 0)
      }
      if (!sq.hydrated) continue
      const bk = squadBuckets.get(sq.id)
      const roles = bk ? bk.roles : this._owEmptyRoles
      const avg =
        bk && roles.length > 0
          ? this._owAvgVec.set(bk.sx / roles.length, bk.sy / roles.length - 0.99, bk.sz / roles.length)
          : sq.pos
      const syncRes = ow.director.syncHydratedSquad(sq.id, avg, roles)
      if (syncRes.clearedPoi) {
        const p = syncRes.clearedPoi
        this.territory.warSupplies += p.spec.supplyReward
        ow.streamer.setPoiClearedVisual(p.spec.id, true)
        let garrisonInbound = false
        if (
          syncRes.spawnedGarrison &&
          Math.hypot(p.spec.x - playerPos.x, p.spec.z - playerPos.z) <= 210
        ) {
          garrisonInbound = this.deployCheckpointGarrisonViaPods(syncRes.spawnedGarrison)
        }
        this.fx.audio.uiCue('objectiveDone')
        this.say(
          p.owner === 'friendly'
            ? garrisonInbound
              ? `${p.spec.label} SECURED BY AEGIS  /  CHECKPOINT GARRISON INBOUND (+${p.spec.supplyReward} OM)`
              : `${p.spec.label} SECURED BY AEGIS  /  +${p.spec.supplyReward} OM`
            : `${p.spec.label} CLEARED  /  +${p.spec.supplyReward} OM`,
          2.6,
        )
        this.scheduleOpenWorldAutoSave()
      }
      if (syncRes.clearedLandmark) {
        const lm = syncRes.clearedLandmark
        const cell = ow.streamer.getLandmark(lm.spec.id)
        if (cell) cell.cleared = true
        this.fx.audio.uiCue('objectiveDone')
        // Hero setpieces auto-award combat control OM & nano-top-up on clear (zero crate looting!)
        if (lm.spec.kind !== 'relay_pylon' && lm.spec.kind !== 'clone_outpost') {
          this.territory.warSupplies += lm.spec.supplyReward
          this.armor = Math.min(this.archetype.maxArmor, this.armor + 35)
          this.say(`${lm.spec.label} SECURED  /  +${lm.spec.supplyReward} OM · CORRIDOR CLEAR`, 2.6)
        } else {
          this.say(`${lm.spec.label} GARRISON CLEARED  /  DESTROY CORE TO SABOTAGE LINKED BASE`, 2.4)
        }
        this.scheduleOpenWorldAutoSave()
      }
    }

    // 5b. Autonomous Aegis Raid Auto-Defense: scramble rapid-response drop pods to any raided base!
    const raidBid = this.territory.activeRaidBaseId
    if (!raidBid) {
      this.aegisRaidDefenseDispatchedFor = null
      this.aegisRaidDefenseDelay = 0
    } else if (this.aegisRaidDefenseDispatchedFor !== raidBid) {
      this.aegisRaidDefenseDelay += worldDt
      if (this.aegisRaidDefenseDelay >= 5.0) {
        this.aegisRaidDefenseDispatchedFor = raidBid
        this.dispatchAegisRaidAutoDefense(raidBid)
      }
    }

    // 6. Step A-Life Director (2 Hz virtual patrols, Autonomous Aegis Commander, frontline skirmishes, corridor events, hydration & raids!)
    const willStep = ow.director.willRunSimStep(worldDt)
    const dirOpts = this._owDirOpts
    dirOpts.patrolDensity = this.settings.patrolDensity
    dirOpts.syndicateAggression = this.settings.syndicateAggression
    dirOpts.corridorEvents = this.settings.corridorEvents
    dirOpts.freeSandboxRepairs = this.settings.freeSandboxRepairs
    dirOpts.redeployStyle = this.settings.redeployStyle
    dirOpts.superMobility = this.settings.superMobility
    dirOpts.overdriveMult = this.settings.overdriveMult
    const harvesterOmPerMin = this.sector.stronghold?.getFriendlyHarvesterRate()
    const dirRes = ow.director.update(
      worldDt,
      playerPos,
      this.settings.hostile,
      this.territory,
      dirOpts,
      willStep ? this.activeEnemyCount() : 0,
      willStep ? this.activeFriendlyCount() : 0,
      48,
      willStep ? this.friendlyCap() : 28,
      (bid) => !!ow.repair.getActiveJob(bid),
      harvesterOmPerMin,
      this.getDehydratedBaseEnemyCount,
    )

    if (dirRes.passiveSuppliesAdded > 0) {
      this.territory.warSupplies += dirRes.passiveSuppliesAdded
    }
    for (let i = 0; i < dirRes.hydrateSquads.length; i++) {
      this.hydrateVirtualSquad(dirRes.hydrateSquads[i])
    }
    for (let i = 0; i < dirRes.podDeploySquads.length; i++) {
      this.deployCheckpointGarrisonViaPods(dirRes.podDeploySquads[i])
    }
    for (let i = 0; i < dirRes.dehydrateSquadIds.length; i++) {
      this.dehydrateVirtualSquad(dirRes.dehydrateSquadIds[i])
    }
    if (dirRes.aegisLaunchAssault) {
      this.dispatchAegisAutonomousAssault(
        dirRes.aegisLaunchAssault.fromBaseId,
        dirRes.aegisLaunchAssault.targetBaseId,
        dirRes.aegisLaunchAssault.roles,
      )
    }
    if (dirRes.aegisSiegeWearBase) {
      this.applyOffscreenSiegeCasualties(dirRes.aegisSiegeWearBase.baseId, dirRes.aegisSiegeWearBase.casualties)
    }
    if (dirRes.aegisAutoCaptureBaseId) {
      const cap = this.territory.completeAutonomousCapture(dirRes.aegisAutoCaptureBaseId, this.sector)
      if (cap.ok) {
        this.baseGarrisonSnapshots.delete(dirRes.aegisAutoCaptureBaseId)
        this.pendingBaseGarrisonRoles.delete(dirRes.aegisAutoCaptureBaseId)
        if (this.hydratedBaseGarrisons.has(dirRes.aegisAutoCaptureBaseId)) {
          this.spawnTerritoryBaseGarrison(dirRes.aegisAutoCaptureBaseId)
        }
        this.fx.audio.uiCue('objectiveDone')
        this.say(cap.banner, 3.2)
        if (cap.theaterCompletedNow) {
          this.territory.dismissedDebrief = true
          this.say('REDROCK EXPANSE SECURED  /  100% AEGIS CONTROL · SANDBOX REMAINS LIVE!', 3.6)
        }
        this.scheduleOpenWorldAutoSave()
      }
    }
    if (dirRes.syndicateRebuildBaseId) {
      this.startBaseRepair(dirRes.syndicateRebuildBaseId, { fromSyndicate: true })
    }
    if (dirRes.syndicateRaidBaseId && this.settings.counterRaids && this.settings.enemyReinforcements !== 'off') {
      this.triggerTerritoryCounterRaid(dirRes.syndicateRaidBaseId)
    }
    if (dirRes.spawnConvoyRoute) {
      this.spawnCorridorConvoy(dirRes.spawnConvoyRoute.fromBaseId, dirRes.spawnConvoyRoute.targetBaseId)
    }
    if (dirRes.spawnCrucibleDrop) {
      this.spawnCrucibleDrop()
    }
    if (dirRes.spawnDistressFlare) {
      this.spawnDistressFlare()
    }
    if (dirRes.spawnApexHunters) {
      this.spawnApexHunterTeam()
    }
    if (dirRes.banners.length > 0) {
      this.say(dirRes.banners[0], 3.0)
    }

    // 7. Debounced auto-save to localStorage
    if (this.openWorldAutoSaveCooldown > 0) {
      this.openWorldAutoSaveCooldown -= worldDt
      if (this.openWorldAutoSaveCooldown <= 0) {
        this.saveOpenWorld()
      }
    }
  }

  /** Export complete versioned Sector 06 Open-World Sandbox state for localStorage or JSON download. */
  exportOpenWorldSave(): OpenWorldSaveData | null {
    const ow = this.sector.openWorld
    const sh = this.sector.stronghold
    if (!ow || !sh) return null
    const p = this.redeployActive ? this.redeployTarget : this.player.translation()
    const saveYaw = this.redeployActive ? this.redeployYaw : this.yaw
    return {
      schemaVersion: 1,
      savedAt: Date.now(),
      player: {
        x: Math.round(p.x * 100) / 100,
        y: Math.round(p.y * 100) / 100,
        z: Math.round(p.z * 100) / 100,
        yaw: Math.round(saveYaw * 1000) / 1000,
        archetype: this.settings.archetype,
      },
      warSupplies: this.territory.warSupplies,
      elapsedSec: Math.round(this.territory.elapsedSec),
      kills: this.kills,
      raidsRepelled: this.territory.raidsRepelled,
      basesRepaired: ow.director.basesRepaired,
      bases: this.territory.bases.map((b) => {
        const snap = sh.snapshotBaseHealth(b.spec.id)
        const job = ow.repair.getActiveJob(b.spec.id)
        return {
          id: b.spec.id,
          status: b.status,
          ownership: b.ownership,
          cratered: b.cratered,
          craterStyle: b.craterStyle,
          coreDestroyed: b.coreDestroyed,
          reservesActivated: b.reservesActivated,
          subHp: snap.subHp,
          turretHp: snap.turretHp,
          repairJob: job
            ? {
                targetOwner: job.targetOwner,
                isRebuild: job.isRebuild,
                elapsed: Math.round(job.elapsed * 10) / 10,
                duration: job.duration,
                cost: job.cost,
              }
            : null,
        }
      }),
      pois: ow.director.exportPoiStates(),
      landmarks: ow.director.exportLandmarkStates(),
      rallyBeacon: ow.events.rallyBeacon
        ? {
            x: Math.round(ow.events.rallyBeacon.pos.x * 10) / 10,
            z: Math.round(ow.events.rallyBeacon.pos.z * 10) / 10,
          }
        : null,
      patrols: ow.director.exportPatrols(),
      craters: ow.terrain.exportCraters(),
      options: {
        patrolDensity: this.settings.patrolDensity,
        syndicateAggression: this.settings.syndicateAggression,
        corridorEvents: this.settings.corridorEvents,
        freeSandboxRepairs: this.settings.freeSandboxRepairs,
        redeployStyle: this.settings.redeployStyle,
        superMobility: this.settings.superMobility,
        overdriveMult: this.settings.overdriveMult,
      },
    }
  }

  saveOpenWorld(): boolean {
    const data = this.exportOpenWorldSave()
    if (!data) return false
    return saveOpenWorldToStorage(data)
  }

  loadOpenWorld(explicitData?: OpenWorldSaveData): boolean {
    const data = explicitData !== undefined ? validateOpenWorldSave(explicitData) : loadOpenWorldFromStorage()
    if (!data) return false
    if (this.mode !== 'openworld') this.setMode('openworld')
    const ow = this.sector.openWorld
    const sh = this.sector.stronghold
    if (!ow || !sh) return false

    // Apply saved open-world sandbox options
    this.settings.patrolDensity = data.options.patrolDensity
    this.settings.syndicateAggression = data.options.syndicateAggression
    this.settings.corridorEvents = data.options.corridorEvents ?? 'standard'
    this.settings.freeSandboxRepairs = data.options.freeSandboxRepairs
    this.settings.redeployStyle = data.options.redeployStyle
    this.settings.superMobility = data.options.superMobility
    this.settings.overdriveMult = data.options.overdriveMult
    if (data.player.archetype && data.player.archetype !== this.settings.archetype) {
      this.setArchetype(data.player.archetype)
    }

    // Full transient world teardown (no leftover pre-load corpses, ordnance, drop pods, redeploys, or timers!)
    this.release()
    for (const s of this.shots) s.obj.visible = false
    this.shots.length = 0
    this.clearGrenades()
    this.clearRockets()
    this.clearBolters()
    this.clearSawDiscs()
    this.clearSlags()
    this.clearDisintegrations()
    this.clearNovaDrones()
    this.clearSingularities()
    this.airstrike.clear()
    this.reinforcements.clear()
    this.fx.clear()
    this.gore.clear()
    this.clearCorpses()
    this.pendingCraterBaseId = null
    this.crouching = false
    this.crouchToggle = false
    this.crouch = 0
    this.capsuleHalfH = STAND_HALF_H
    this.capsule.setHalfHeight(STAND_HALF_H)
    this.redeployActive = false
    this.redeployAltitude = 0
    this.speeder.clear()
    this.playerDropPod.clear()
    this.speederHopQueued = false
    this.speederRamCooldown = new WeakMap()
    this.overdriveCharge = 0
    this.overdriveBlend = 0
    this.gliding = false
    this.airDashUsed = false
    this.openWorldAutoSaveCooldown = 0
    this._pendingEnemyReinforcementPrune = false
    this.squadOrderMode = 'auto'
    this.squadOrderActive = false
    this.squadOrderRoot.visible = false
    this.stagedAssaultBaseId = null
    this.crucibleOverchargeTimer = 0
    this.crucibleOverchargeKind = null
    this.slingPrime = null
    this.selectedMapBaseId = null
    this.garrisonsRallied = false
    ow.events.clear()
    ow.wingmanSkiffs.clear()
    this.squad.reset()
    this.friendlySquad.reset()
    this._squadViews.length = 0
    this._squadViewPool.length = 0
    this._friendlySquadViews.length = 0
    this._friendlySquadViewPool.length = 0
    this._missionBotViews.length = 0

    // Clear bots, repairs, craters & restore baseline FIRST (`destruction.reset()` & `destructibles.reset()` BEFORE `restoreAllBases()`!)
    for (const b of this.bots.splice(0)) this.removeBot(b)
    this.lastHit = undefined
    this.hydratedBaseGarrisons.clear()
    this.baseGarrisonSnapshots.clear()
    this.pendingBaseGarrisonRoles.clear()
    ow.repair.clear()
    ow.director.reset()
    ow.scatter.reset()
    this.destruction.reset()
    this.destructibles.reset()
    sh.reset()
    ow.streamer.restoreAllBases()
    this.territory.reset(this.sector.territoryBases)

    // Restore stats & War Supplies
    this.territory.warSupplies = data.warSupplies
    this.territory.elapsedSec = data.elapsedSec
    this.territory.raidsRepelled = data.raidsRepelled
    this.kills = data.kills
    ow.director.basesRepaired = data.basesRepaired

    // Pre-apply Blackridge turret hardening perk BEFORE restoring saved turret HP so 140% turrets aren't clamped down!
    const blackridgeSaved = data.bases.find((sb) => sb.id === 'blackridge')
    const defenseNetworkActive =
      !!blackridgeSaved &&
      !blackridgeSaved.cratered &&
      (blackridgeSaved.status === 'captured' || blackridgeSaved.status === 'contested')
    sh.setTurretHardenedBonus(defenseNetworkActive)

    // Restore per-base states (ownership, craters, subsystem/turret HP, active repair jobs)
    for (const sb of data.bases) {
      const tb = this.territory.getBase(sb.id)
      if (!tb) continue
      tb.status =
        sb.status === 'contested' ? 'captured' : sb.status === 'capturing' ? 'hostile' : sb.status
      tb.ownership = sb.ownership
      tb.cratered = sb.cratered
      tb.craterStyle = sb.craterStyle
      tb.coreDestroyed = sb.coreDestroyed
      tb.reservesActivated = sb.reservesActivated
      tb.baseLost = tb.status === 'destroyed'
      tb.infiltrated = tb.status === 'captured'
      tb.captureState = tb.status === 'captured' ? 'captured' : tb.coreDestroyed ? 'destroyed' : 'idle'
      tb.captureProgress = tb.status === 'captured' ? 1 : 0
      if (sb.cratered) {
        ow.streamer.craterBaseAt(sb.id, sb.craterStyle === 'nova' ? 'nova' : 'jdam')
      } else {
        sh.restoreBaseHealth(sb.id, sb.ownership, { subHp: sb.subHp, turretHp: sb.turretHp })
        ow.streamer.setBaseOwnershipAt(sb.id, sb.ownership)
      }
      if (sb.repairJob) {
        ow.repair.startJob(sb.id, tb.spec.center, tb.spec.radius, sb.repairJob)
      }
    }

    // Restore terrain craters, scatter clearances, minor POIs, corridor landmarks, rally beacon & patrols
    ow.terrain.importCraters(data.craters)
    for (const c of data.craters) {
      ow.scatter.applyBlast(new V(c.x, sampleTerrainHeight(c.x, c.z), c.z), c.radius, c.mode)
    }
    ow.streamer.resyncAllBaseStreamStates()
    ow.director.importState(data.pois, data.patrols, data.landmarks)
    for (const p of ow.director.pois) {
      const pCell = ow.streamer.getPoi(p.spec.id)
      if (pCell?.targetCoreCollider) {
        ow.streamer.setPoiTargetDestroyed(p.spec.id, p.targetDestroyed)
      } else {
        ow.streamer.setPoiClearedVisual(p.spec.id, p.cleared)
      }
    }
    for (const lm of ow.director.landmarks) {
      const cell = ow.streamer.getLandmark(lm.spec.id)
      if (!cell) continue
      cell.cleared = lm.cleared
      if (cell.blueprint.kind === 'relay_pylon' || cell.blueprint.kind === 'clone_outpost') {
        ow.streamer.setLandmarkRelayDestroyed(lm.spec.id, lm.relayDestroyed)
      }
    }
    this.aegisRaidDefenseDispatchedFor = null
    this.aegisRaidDefenseDelay = 0
    if (data.rallyBeacon) {
      ow.events.deployRallyBeacon(data.rallyBeacon.x, data.rallyBeacon.z)
    }

    // Reset dynamic props in-place cleanly, stream target coordinates, then sync prop streaming & decals/nav!
    for (const p of this.props) {
      p.hp = p.maxHp
      p.stage = 0
      p.destroyed = false
      p.ignitedFuse = 0
      p.leaks = []
      p.lastWeapon = undefined
      p.streamDisabled = false
      p.body.setEnabled(true)
      const pCol = p.body.collider(0)
      pCol.setCollisionGroups(0xffffffff >>> 0)
      pCol.setSolverGroups(0xffffffff >>> 0)
      pCol.setEnabled(true)
      p.body.setTranslation(p.home, true)
      p.previous.copy(p.home)
      p.curPos.copy(p.home)
      p.curQuat.identity()
      p.sleepSynced = false
      p.body.setRotation(this._idQuat, true)
      p.body.setLinvel(this._zeroVec, true)
      p.body.setAngvel(this._zeroVec, true)
      p.thrown = 0
      this.syncPropStageVisuals(p)
    }

    // Position player & force synchronous stream mount at saved coordinates
    const landY = Math.max(ow.terrain.sampleHeightWithCraters(data.player.x, data.player.z) + 0.93, data.player.y)
    const dest = new V(data.player.x, landY, data.player.z)
    ow.updateStreaming(dest, undefined, undefined, true)
    this.syncOpenWorldPropStreaming(dest)
    this.rebuildDecalIndex()
    this.syncNavBarriers()
    this.player.setTranslation(dest, true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.velocity.setScalar(0)
    this.yaw = data.player.yaw
    this.pitch = 0
    this.previous.copy(dest)
    this.renderPosition.copy(dest)
    this.look(dest)
    this.fx.audio.uiCue('objectiveDone')
    this.say('REDROCK EXPANSE  /  OPEN-WORLD SAVE LOADED', 2.4)
    return true
  }

  resetOpenWorldSave() {
    this.openWorldAutoSaveCooldown = 0
    clearOpenWorldSave()
    if (this.mode === 'openworld') this.reset()
  }

  canCallFriendlyReinforcements(): boolean {
    return this.reinforcements.friendlyCooldown <= 0
  }

  private hasOpenSky(x: number, y: number, z: number): boolean {
    const start = this._ammoScratchA.set(x, y + 1.45, z)
    const up = this._ammoScratchB.set(0, 1, 0)
    const hit = this.rayEnvironmentHit(start, up, 45)
    return !hit
  }

  private hasDropClearSky(x: number, y: number, z: number): boolean {
    if (this.sector.isAirspaceJammed?.(this._ammoScratchC.set(x, y, z))) return false
    if (!this.hasOpenSky(x, y, z)) return false
    return true
  }

  private initSquadOrderBeacon() {
    this.squadOrderRingMat = new T.MeshBasicMaterial({
      color: new T.Color(0x4cf4ff).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.78,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.squadOrderRing = new T.Mesh(new T.RingGeometry(1.15, 1.48, 32), this.squadOrderRingMat)
    this.squadOrderRing.rotation.x = -Math.PI / 2
    this.squadOrderRing.position.y = 0.09
    this.squadOrderShaftMat = new T.MeshBasicMaterial({
      color: new T.Color(0x4cf4ff).multiplyScalar(2.0),
      transparent: true,
      opacity: 0.28,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.squadOrderShaft = new T.Mesh(
      new T.CylinderGeometry(0.08, 0.42, 16, 12, 1, true),
      this.squadOrderShaftMat,
    )
    this.squadOrderShaft.position.y = 8.0
    this.squadOrderRoot.add(this.squadOrderRing, this.squadOrderShaft)
    this.squadOrderRoot.visible = false
    this.scene.add(this.squadOrderRoot)
  }

  issueSquadPing(explicitPoint?: Vec): boolean {
    const pPos = this.player.translation()
    let target: Vec | null = explicitPoint ? explicitPoint.clone() : null
    if (!target) {
      const aimDir = this.aimDirection()
      const hit = this.rayEnvironmentHit(this.eye, aimDir, 180)
      if (hit) {
        target = this.eye.clone().addScaledVector(aimDir, hit.timeOfImpact)
      } else if (aimDir.y < -0.02) {
        const tG = -this.eye.y / aimDir.y
        if (tG > 1 && tG < 185) target = this.eye.clone().addScaledVector(aimDir, tG)
      }
    }
    if (!target || Math.hypot(target.x - pPos.x, target.z - pPos.z) < 4.5) {
      this.squadOrderMode = 'follow'
      this.squadOrderActive = true
      this.squadOrderPoint.set(pPos.x, this.nav.elevationAt(pPos.x, pPos.z), pPos.z)
      this.squadOrderRoot.visible = false
      this.fx.radioChirp('contact')
      this.say('AEGIS SQUAD ORDER  /  FOLLOW & ESCORT OPERATOR', 1.7)
      return true
    }
    const lim = this.sector.navBoundsLimit - 1.5
    const mapCfg = this.sector.mapConfig
    const cx = mapCfg
      ? T.MathUtils.clamp(target.x, mapCfg.minX + 2, mapCfg.maxX - 2)
      : T.MathUtils.clamp(target.x, -lim, lim)
    const cz = mapCfg
      ? T.MathUtils.clamp(target.z, mapCfg.minZ + 2, mapCfg.maxZ - 2)
      : T.MathUtils.clamp(target.z, -lim, lim)
    const cy = this.nav.elevationAt(cx, cz)
    this.squadOrderMode = 'assault'
    this.squadOrderActive = true
    this.squadOrderPoint.set(cx, cy, cz)
    this.squadOrderRoot.position.set(cx, cy, cz)
    this.squadOrderRoot.visible = true
    if (this.stagedAssaultBaseId) {
      this.stagedAssaultBaseId = null
    }
    const dist = Math.round(Math.hypot(cx - pPos.x, cz - pPos.z))
    this.fx.radioChirp('flank')
    this.say(`AEGIS SQUAD ORDER  /  ASSAULT PING (${dist}m)`, 1.9)
    return true
  }

  // ============================================================================
  // SECTOR 06 — SQUAD MOBILITY: ORBITAL ARMY SLING, WINGMAN SKIFFS, STAGING & EVENTS
  // ============================================================================

  startSlingOrPingPrime() {
    if (!this.sector.openWorld) {
      this.issueSquadPing()
      return
    }
    if (this.grenadePrime || this.reinforcePrime) return
    this.slingPrime = { holdTime: 0, previewActive: false }
  }

  cancelSlingPrime() {
    if (!this.slingPrime) return
    const wasPreview = this.slingPrime.previewActive
    this.slingPrime = null
    if (wasPreview) {
      this.reinforcements.hidePreview()
      this.say('ORBITAL ARMY SLING CANCELLED', 0.9)
    }
  }

  private updateSlingPrime(dt: number) {
    if (!this.slingPrime) return
    this.slingPrime.holdTime += dt
    const pPos = vec(this.player.translation())
    if (this.slingPrime.holdTime >= 0.34) {
      this.slingPrime.previewActive = true
      const rawTarget = this.resolveReinforceAimPoint()
      this.reinforcements.updatePreview(
        true,
        rawTarget,
        pPos,
        Math.max(2, Math.min(8, this.countSlingCandidates(rawTarget))),
        this.nav,
        this.sector.navBoundsLimit,
        (x, y, z) => this.hasDropClearSky(x, y, z),
        this.time,
        this.resolveDropFaceTarget(rawTarget),
      )
    }
    if (!this.keys.has('KeyZ')) {
      const wasPreview = this.slingPrime.previewActive
      const dropTarget =
        wasPreview && this.reinforcements.preview.valid
          ? this.reinforcements.preview.center.clone()
          : this.resolveReinforceAimPoint()
      this.slingPrime = null
      if (wasPreview) {
        this.reinforcements.hidePreview()
        this.orbitalSlingArmy(dropTarget)
      } else {
        this.issueSquadPing()
      }
    }
  }

  private countSlingCandidates(target: Vec, includeGarrisons = this.garrisonsRallied): number {
    let n = 0
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (b.team !== 'friendly' || !b.anatomy.alive || b.ai.extracted) continue
      if (b.ai.isGarrison && !includeGarrisons) continue
      const bp = this._botPositions[i] ?? vec(b.body.translation())
      if (Math.hypot(bp.x - target.x, bp.z - target.z) >= 24) n++
    }
    return n
  }

  /**
   * Orbital Army Sling (Sector 06):
   * Recalls your existing distant field allies (+ rallied garrisons when enabled) via cyan Omnimatter Recall Beams
   * and drops those EXACT surviving veterans (preserving roles & headcount!) via Mk-IV Orbital Drop Pods right onto
   * `targetPoint` (respecting active hostile AA Radar & auto-snapping cleanly to a ridge outside the AA bubble!).
   */
  orbitalSlingArmy(
    targetPoint?: Vec,
    opts?: { includeGarrisons?: boolean; maxCount?: number; stagedForBaseId?: string },
  ): number {
    const ow = this.sector.openWorld
    if (!ow) return 0
    const rawCenter = (targetPoint ?? this.resolveReinforceAimPoint()).clone()
    const includeGarrisons = opts?.includeGarrisons ?? this.garrisonsRallied
    const maxCount = Math.max(1, Math.min(8, opts?.maxCount ?? 8))

    // Gather living mobile allies (and rallied garrisons) sorted furthest-first so stranded soldiers deploy first!
    const candidates: { idx: number; bot: Bot; dist: number; pos: Vec }[] = []
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (b.team !== 'friendly' || !b.anatomy.alive || b.ai.extracted) continue
      if (b.ai.isGarrison && !includeGarrisons) continue
      const bp = vec(b.body.translation())
      const dist = Math.hypot(bp.x - rawCenter.x, bp.z - rawCenter.z)
      if (dist < 22 && !opts?.stagedForBaseId) continue
      candidates.push({ idx: i, bot: b, dist, pos: bp })
    }
    // Also draw from virtualized offscreen friendly patrols if no hydrated allies are distant enough!
    const virtualRecalledRoles: SoldierRole[] = []
    if (candidates.length === 0) {
      for (let i = ow.director.squads.length - 1; i >= 0 && virtualRecalledRoles.length < maxCount; i--) {
        const sq = ow.director.squads[i]
        if (sq.team !== 'friendly' || sq.hydrated || sq.members.length === 0) continue
        if (sq.kind === 'garrison' && !includeGarrisons) continue
        while (sq.members.length > 0 && virtualRecalledRoles.length < maxCount) {
          virtualRecalledRoles.push(sq.members.pop()!)
        }
      }
    }

    if (candidates.length === 0 && virtualRecalledRoles.length === 0) {
      this.say('NO DISTANT ALLIES TO SLING  /  PRESS [X] TO DROP FRESH FIRETEAM', 2.0)
      return 0
    }

    candidates.sort((a, b) => b.dist - a.dist)
    const chosen = candidates.slice(0, maxCount)
    const roles: SoldierRole[] = [...chosen.map((c) => c.bot.role), ...virtualRecalledRoles].slice(0, maxCount)

    const hasSky = (x: number, y: number, z: number) => this.hasDropClearSky(x, y, z)
    const layout = this.reinforcements.resolveDropLayout(
      rawCenter,
      roles.length,
      this.nav,
      this.sector.navBoundsLimit,
      hasSky,
    )
    if (!layout.valid || layout.slots.length === 0) {
      this.say('NO CLEAR SLING DROP ZONE  /  AIM AT OPEN SKY OUTSIDE AA', 1.8)
      return 0
    }

    const deployCount = Math.min(roles.length, layout.slots.length)
    const toRecall = chosen.slice(0, Math.min(chosen.length, deployCount))
    // Remove recalled hydrated bots in descending index order with cyan Omnimatter Recall Beams!
    toRecall.sort((a, b) => b.idx - a.idx)
    for (let i = 0; i < toRecall.length; i++) {
      const item = toRecall[i]
      ow.wingmanSkiffs.spawnRecallBeam(new V(item.pos.x, this.nav.elevationAt(item.pos.x, item.pos.z), item.pos.z), this.fx)
      this.removeBotAt(item.idx)
    }

    const faceTarget = opts?.stagedForBaseId
      ? (this.territory.getBase(opts.stagedForBaseId)?.spec.center ?? this.resolveDropFaceTarget(rawCenter))
      : this.resolveDropFaceTarget(rawCenter)

    const res = this.reinforcements.callFriendlyDrop(
      rawCenter,
      roles.slice(0, deployCount),
      faceTarget,
      this.nav,
      this.sector.navBoundsLimit,
      hasSky,
      true,
      this.fx,
      0,
      undefined,
      layout,
    )
    if (!res.ok) return 0

    const cy = this.nav.elevationAt(res.center.x, res.center.z)
    this.squadOrderActive = true
    this.squadOrderPoint.set(res.center.x, cy, res.center.z)
    this.squadOrderRoot.position.set(res.center.x, cy, res.center.z)
    this.squadOrderRoot.visible = true
    if (opts?.stagedForBaseId) {
      this.squadOrderMode = 'hold'
      this.stagedAssaultBaseId = opts.stagedForBaseId
      this.stagedAssaultPos.set(res.center.x, cy, res.center.z)
    } else {
      this.squadOrderMode = 'assault'
      this.stagedAssaultBaseId = null
    }
    this.fx.radioChirp('flank')
    const snappedAa = res.snapped && !!this.sector.isAirspaceJammed?.(rawCenter)
    if (opts?.stagedForBaseId) {
      const bName = this.territory.getBase(opts.stagedForBaseId)?.spec.shortName ?? opts.stagedForBaseId.toUpperCase()
      this.say(
        `SPEARHEAD STAGED (×${res.count}) OUTSIDE ${bName}  /  OPEN FIRE OR TAP [Z] TO ASSAULT!`,
        3.0,
      )
    } else {
      this.say(
        snappedAa
          ? `ORBITAL ARMY SLING (×${res.count} VETERANS)  /  SNAPPED OUTSIDE HOSTILE AA`
          : `ORBITAL ARMY SLING  /  REDEPLOYING ×${res.count} EXISTING ALLIES INBOUND!`,
        2.5,
      )
    }
    return res.count
  }

  /**
   * Staged Spearhead Assault ([Tab] Map): computes a clean overlook staging ridge ~92m outside a hostile base
   * (guaranteed clear of AA Radar), Orbital-Slings your gathered army into a hard-light firing line holding there,
   * and launches them into the base automatically when you open fire, push in, or tap [Z]!
   */
  stageAssaultOnBase(baseId: string): boolean {
    const ow = this.sector.openWorld
    const tb = this.territory.getBase(baseId)
    if (!ow || !tb) return false
    const pPos = this.player.translation()
    const dx = pPos.x - tb.spec.center.x
    const dz = pPos.z - tb.spec.center.z
    const dLen = Math.hypot(dx, dz)
    const dirX = dLen > 5 ? dx / dLen : 0
    const dirZ = dLen > 5 ? dz / dLen : 1
    // Stage 92m outside base center (outside 76m AA Radar umbrellas!)
    const stageDist = Math.max(88, tb.spec.radius + 54)
    const sx = T.MathUtils.clamp(tb.spec.center.x + dirX * stageDist, -560, 560)
    const sz = T.MathUtils.clamp(tb.spec.center.z + dirZ * stageDist, -560, 560)
    const stagePt = new V(sx, this.nav.elevationAt(sx, sz), sz)
    const count = this.orbitalSlingArmy(stagePt, {
      includeGarrisons: this.garrisonsRallied,
      stagedForBaseId: baseId,
      maxCount: 8,
    })
    if (count > 0) return true
    // No existing mobile allies yet -> drop a fresh 4-man vanguard squad onto the staging ridge!
    const fallbackOk = this.callFriendlyReinforcements(stagePt)
    if (fallbackOk) {
      this.squadOrderMode = 'hold'
      this.squadOrderActive = true
      this.squadOrderPoint.copy(stagePt)
      this.squadOrderRoot.position.copy(stagePt)
      this.squadOrderRoot.visible = true
      this.stagedAssaultBaseId = baseId
      this.stagedAssaultPos.copy(stagePt)
      this.say(`SPEARHEAD VANGUARD STAGED OUTSIDE ${tb.spec.shortName}  /  OPEN FIRE OR TAP [Z] TO ASSAULT!`, 2.8)
    }
    return fallbackOk
  }

  launchStagedAssault(): boolean {
    if (!this.stagedAssaultBaseId) return false
    const bid = this.stagedAssaultBaseId
    this.stagedAssaultBaseId = null
    return this.orderArmyToBase(bid, 'assault')
  }

  /** Deploy (or relocate) the player's Forward Rally Beacon on open desert terrain! */
  deployForwardRallyBeacon(wx: number, wz: number): boolean {
    const ow = this.sector.openWorld
    if (!ow) return false
    const cx = T.MathUtils.clamp(wx, -566, 566)
    const cz = T.MathUtils.clamp(wz, -566, 566)
    ow.events.deployRallyBeacon(cx, cz, this.fx)
    this.fx.audio.uiCue('objectiveDone')
    this.say('FORWARD RALLY BEACON DEPLOYED  /  FIELD RESUPPLY & ORBITAL SLING ANCHOR ACTIVE', 2.6)
    this.scheduleOpenWorldAutoSave()
    return true
  }

  /** Spawn a Syndicate Armored QRF Assault Column reinforcing between hostile bases (Director / Sandbox Map trigger). */
  spawnCorridorConvoy(fromBaseId?: string, targetBaseId?: string): boolean {
    const ow = this.sector.openWorld
    if (!ow) return false
    let src = fromBaseId
    let dst = targetBaseId
    if (!src || !dst) {
      const hostileIds = new Set(this.territory.bases.filter((b) => b.status === 'hostile').map((b) => b.spec.id))
      const pairs: [string, string][] = []
      for (const b of ow.bases) {
        if (b.blueprint.tier === 0 || !hostileIds.has(b.id)) continue
        for (const nid of b.blueprint.neighbors) {
          if (hostileIds.has(nid)) pairs.push([b.id, nid])
        }
      }
      if (pairs.length === 0) return false
      const pick = pairs[Math.floor(this.rand() * pairs.length)]
      src = pick[0]
      dst = pick[1]
    }
    const cv = ow.events.spawnConvoy(src, dst)
    if (!cv) return false
    const srcName = this.territory.getBase(src)?.spec.shortName ?? src.toUpperCase()
    const dstName = this.territory.getBase(dst)?.spec.shortName ?? dst.toUpperCase()
    this.fx.radioChirp('contact')
    this.say(`SYNDICATE QRF ASSAULT COLUMN SPOTTED  /  ${srcName} → ${dstName}`, 2.8)
    return true
  }

  /** Autonomous Aegis Commander: launch an assault wave via 3D Orbital Drop Pods (if near) or A-Life march (if offscreen)! */
  private dispatchAegisAutonomousAssault(fromBaseId: string, targetBaseId: string, roles: readonly SoldierRole[]) {
    const ow = this.sector.openWorld
    const tb = this.territory.getBase(targetBaseId)
    if (!ow || !tb || (tb.status !== 'hostile' && tb.status !== 'capturing')) return
    const pPos = this.player.translation()
    const distPlayer = Math.hypot(tb.spec.center.x - pPos.x, tb.spec.center.z - pPos.z)
    const targetCell = ow.streamer.getBase(targetBaseId)
    const nearAction = !!targetCell?.streamed || distPlayer <= 285
    if (nearAction) {
      const cap = this.friendlyCap()
      const curAllies = this.activeFriendlyCount() + this.reinforcements.pendingFriendlyDeployCount
      const avail = cap - curAllies
      if (avail >= 2) {
        const dropRoles = roles.slice(0, Math.min(roles.length, avail))
        const fromCell = ow.streamer.getBase(fromBaseId)
        const dirX = fromCell ? fromCell.center.x - tb.spec.center.x : 0
        const dirZ = fromCell ? fromCell.center.z - tb.spec.center.z : 1
        const dLen = Math.hypot(dirX, dirZ) || 1
        // Drop cleanly outside any active AA umbrella (~88m if AA online, ~46m if AA down!)
        const aaUp = !!this.sector.stronghold?.isAirspaceJammed(tb.spec.center)
        const dropDist = aaUp ? Math.max(88, tb.spec.radius + 54) : Math.max(46, tb.spec.radius + 16)
        const lx = T.MathUtils.clamp(tb.spec.center.x + (dirX / dLen) * dropDist, -562, 562)
        const lz = T.MathUtils.clamp(tb.spec.center.z + (dirZ / dLen) * dropDist, -562, 562)
        const rawLz = new V(lx, this.nav.elevationAt(lx, lz), lz)
        const hasSky = (x: number, y: number, z: number) => this.hasOpenSky(x, y, z)
        const layout = this.reinforcements.resolveDropLayout(
          rawLz,
          dropRoles.length,
          this.nav,
          this.sector.navBoundsLimit,
          hasSky,
        )
        if (layout.valid && layout.slots.length > 0) {
          const sq = ow.director.spawnAegisAssaultSquad(fromBaseId, targetBaseId, dropRoles.slice(0, layout.slots.length), 0.9)
          if (sq) {
            sq.pos.copy(rawLz)
            const res = this.reinforcements.callFriendlyDrop(
              rawLz,
              dropRoles.slice(0, layout.slots.length),
              tb.spec.corePos,
              this.nav,
              this.sector.navBoundsLimit,
              hasSky,
              false,
              this.fx,
              0,
              undefined,
              layout,
              { virtualSquadId: sq.id },
            )
            if (res.ok) {
              sq.deploying = true
              this.fx.radioChirp('flank')
              this.say(`AEGIS COMMAND: ASSAULT TASK FORCE DROPPING ON ${tb.spec.shortName}!`, 2.8)
              return
            }
          }
        }
      }
    }
    // Offscreen or near cap -> dispatch virtualized Aegis Assault Task Force along the desert corridor!
    const sq = ow.director.spawnAegisAssaultSquad(fromBaseId, targetBaseId, roles, 0.14)
    if (sq) {
      this.say(`AEGIS COMMAND: ASSAULT WAVE ADVANCING ON ${tb.spec.shortName}`, 2.4)
    }
  }

  /** Autonomous Aegis Rapid-Response: automatically drop reinforcements onto a captured base under Syndicate raid! */
  private dispatchAegisRaidAutoDefense(baseId: string) {
    const ow = this.sector.openWorld
    const rb = this.territory.getBase(baseId)
    if (!ow || !rb || !rb.underRaid || rb.status === 'destroyed' || rb.cratered) return
    const perks = ow.director.getPerks(this.territory)
    const roles: SoldierRole[] = perks.eliteGarrisons
      ? ['heavy', 'heavy', 'marksman', 'grenadier', 'medic']
      : ['heavy', 'rifleman', 'grenadier', 'medic']
    const cap = this.friendlyCap()
    const curAllies = this.activeFriendlyCount() + this.reinforcements.pendingFriendlyDeployCount
    const avail = Math.min(roles.length, Math.max(0, cap - curAllies))
    if (avail <= 0) return
    const lz = rb.spec.fastTravelPos.clone().setY(rb.spec.center.y)
    const hasSky = (x: number, y: number, z: number) => this.hasOpenSky(x, y, z)
    const layout = this.reinforcements.resolveDropLayout(lz, avail, this.nav, this.sector.navBoundsLimit, hasSky)
    if (!layout.valid || layout.slots.length === 0) return
    const actual = Math.min(avail, layout.slots.length)
    const res = this.reinforcements.callFriendlyDrop(
      lz,
      roles.slice(0, actual),
      rb.spec.corePos,
      this.nav,
      this.sector.navBoundsLimit,
      hasSky,
      false,
      this.fx,
      0,
      baseId,
      layout,
    )
    if (res.ok) {
      this.fx.radioChirp('contact')
      this.say(`AEGIS AUTO-DEFENSE: RAPID-RESPONSE PODS INBOUND TO ${rb.spec.shortName}!`, 2.8)
    }
  }

  /** Apply balanced offscreen tug-of-war attrition from an Aegis Assault Task Force onto a dehydrated hostile base. */
  private applyOffscreenSiegeCasualties(baseId: string, casualties: number) {
    if (casualties <= 0 || this.hydratedBaseGarrisons.has(baseId)) return
    const tb = this.territory.getBase(baseId)
    if (!tb || tb.status !== 'hostile') return
    const existing = this.baseGarrisonSnapshots.get(baseId)
    const roles = existing && existing.team === 'enemy' ? existing.roles.slice() : tb.spec.initialBots.map((s) => s.role)
    const keep = Math.max(1, roles.length - casualties)
    roles.length = keep
    this.baseGarrisonSnapshots.set(baseId, { team: 'enemy', roles, alerted: true })
  }

  /** One-click [Tab] action: Orbital Drop straight into the hottest active Aegis frontline battle or raid defense! */
  joinFrontlineBattle(): boolean {
    const ow = this.sector.openWorld
    if (!ow) return false
    // Priority 1: Active Syndicate Counter-Raid on a friendly base (free instant drop!)
    if (this.territory.activeRaidBaseId) {
      const rb = this.territory.getBase(this.territory.activeRaidBaseId)
      if (rb) {
        return this.redeployToPoint(
          rb.spec.fastTravelPos.x,
          rb.spec.fastTravelPos.z,
          rb.spec.fastTravelYaw,
          `DEFEND ${rb.spec.shortName}`,
          this.settings.redeployStyle === 'instant',
          true,
        )
      }
    }
    // Priority 2: Active Aegis Frontline Offensive target (drop just outside AA umbrella!)
    const front = ow.director.resolveAegisFront(this.territory)
    if (!front) return false
    const tb = this.territory.getBase(front.targetBaseId)
    const fromCell = ow.streamer.getBase(front.fromBaseId)
    if (!tb) return false
    const dirX = fromCell ? fromCell.center.x - tb.spec.center.x : 0
    const dirZ = fromCell ? fromCell.center.z - tb.spec.center.z : 1
    const dLen = Math.hypot(dirX, dirZ) || 1
    const aaUp = !!this.sector.stronghold?.isAirspaceJammed(tb.spec.center)
    const dropDist = aaUp ? Math.max(90, tb.spec.radius + 56) : Math.max(52, tb.spec.radius + 20)
    const tx = T.MathUtils.clamp(tb.spec.center.x + (dirX / dLen) * dropDist, -560, 560)
    const tz = T.MathUtils.clamp(tb.spec.center.z + (dirZ / dLen) * dropDist, -560, 560)
    const yaw = Math.atan2(tb.spec.center.x - tx, tb.spec.center.z - tz)
    return this.redeployToPoint(
      tx,
      tz,
      yaw,
      `FRONTLINE · ${tb.spec.shortName}`,
      this.settings.redeployStyle === 'instant',
      true,
    )
  }

  /** Drop a Contested Orbital Crucible Pod in no-man's-land (Director / Sandbox Map trigger). */
  spawnCrucibleDrop(pos?: { x: number; z: number }): boolean {
    const ow = this.sector.openWorld
    if (!ow) return false
    const spot = pos
      ? { x: T.MathUtils.clamp(pos.x, -560, 560), z: T.MathUtils.clamp(pos.z, -560, 560), region: 'CORRIDOR' }
      : ow.events.pickCorridorSpot(this._tickPlayerPos)
    const drop = ow.events.spawnCrucibleDrop(spot)
    if (!drop) return false
    this.fx.radioChirp('flank')
    this.say(`INBOUND ORBITAL CRUCIBLE DROP  /  FOLLOW THE AMBER SKY-BEAM!`, 2.8)
    return true
  }

  /** Trigger a Pinned Aegis Distress Flare event (Director / Sandbox Map trigger). */
  spawnDistressFlare(pos?: { x: number; z: number }): boolean {
    const ow = this.sector.openWorld
    if (!ow) return false
    const spot = pos
      ? { x: T.MathUtils.clamp(pos.x, -560, 560), z: T.MathUtils.clamp(pos.z, -560, 560), region: 'BADLANDS' }
      : ow.events.pickCorridorSpot(this._tickPlayerPos, 225)
    const ev = ow.events.spawnDistressEvent(spot)
    if (!ev) return false
    this.fx.radioChirp('contact')
    this.say(`${ev.label}  /  RESCUE PINNED AEGIS SQUAD TO RECRUIT THEM!`, 2.8)
    return true
  }

  /** Dispatch a 5-man Rogue Syndicate Apex Hunter Kill-Team in no-man's-land. */
  spawnApexHunterTeam(): boolean {
    const ow = this.sector.openWorld
    if (!ow || this.activeEnemyCount() >= 44) return false
    const pPos = this.player.translation()
    const ang = this.yaw + (this.rand() - 0.5) * 1.1
    const dist = 78
    const bx = T.MathUtils.clamp(pPos.x - Math.sin(ang) * dist, -560, 560)
    const bz = T.MathUtils.clamp(pPos.z - Math.cos(ang) * dist, -560, 560)
    const roles: SoldierRole[] = ['marksman', 'recon', 'heavy', 'grenadier', 'medic']
    const preLen = this.bots.length
    for (let k = 0; k < roles.length; k++) {
      const ox = bx + (k - 1) * 4.2
      const oz = bz + ((k % 2) - 0.5) * 3.5
      this.addBot(ox, oz, roles[k], preLen + k, {
        y: this.nav.elevationAt(ox, oz),
        team: 'enemy',
        alertState: 'alert',
        isReinforcement: true,
        deferBroadphaseSync: true,
        hunterTeam: true,
      })
    }
    if (this.bots.length > preLen) {
      this.world.propagateModifiedBodyPositionsToColliders()
      this.refreshBotPositions(preLen)
      this.fx.audio.uiCue('spotted')
      this.say('WARNING // SYNDICATE APEX KILL-TEAM TRACKING YOUR SIGNAL!', 3.0)
      return true
    }
    return false
  }

  /** Manage up to 6 Aegis Wingman Hover-Skiffs flanking the player in V-wing chevron during FOLLOW fast travel! */
  private stepWingmanSkiffs(dt: number, playerPos: Vec) {
    const ow = this.sector.openWorld
    if (!ow) return
    const skiffs = ow.wingmanSkiffs

    // Auto-dismount any slot whose bot died or disappeared
    for (let i = 0; i < skiffs.slots.length; i++) {
      const sl = skiffs.slots[i]
      if (sl.botId < 0) continue
      const owner = this.bots.find((b) => b.uid === sl.botId)
      if (!owner || !owner.anatomy.alive || owner.ai.extracted) {
        skiffs.dismountBot(sl.botId, this.fx)
      }
    }

    // Detect close hostile contact (auto-dismount wingmen straight into ground cover!)
    let hostileClose = false
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (b.team !== 'enemy' || !b.anatomy.alive || b.ai.extracted) continue
      const bp = this._botPositions[i] ?? vec(b.body.translation())
      const dx = bp.x - playerPos.x
      const dz = bp.z - playerPos.z
      if (dx * dx + dz * dz < 42 * 42) {
        hostileClose = true
        break
      }
    }

    const horizSpd = Math.hypot(this.velocity.x, this.velocity.z)
    const fastTravel =
      this.speeder.isRiding || this.gliding || this.overdriveBlend > 0.35 || horizSpd > 11.2
    const wantEscort = !this.redeployActive && this.squadOrderMode === 'follow' && !hostileClose

    if (wantEscort && fastTravel) {
      this.wingmanSlowTimer = 0
      if (skiffs.activeCount < 6) {
        // Pick closest living non-garrison friendly bots within 165m to mount Wingman Skiffs!
        const pool: { bot: Bot; pos: Vec; dSq: number }[] = []
        for (let i = 0; i < this.bots.length; i++) {
          const b = this.bots[i]
          if (b.team !== 'friendly' || !b.anatomy.alive || b.ai.extracted) continue
          if (b.ai.isGarrison && !this.garrisonsRallied) continue
          if (b.ai.fastRopeTimer > 0) continue
          if (skiffs.findSlotForBot(b.uid)) continue
          const bp = this._botPositions[i] ?? vec(b.body.translation())
          const dSq = (bp.x - playerPos.x) ** 2 + (bp.z - playerPos.z) ** 2
          if (dSq <= 165 * 165) pool.push({ bot: b, pos: bp, dSq })
        }
        pool.sort((a, b) => a.dSq - b.dSq)
        const leaderYaw = this.speeder.isRiding ? this.speeder.yaw : this.yaw
        for (let i = 0; i < pool.length && skiffs.activeCount < 6; i++) {
          const item = pool[i]
          const gy = this.sampleSpeederGroundY(item.pos.x, item.pos.z)
          skiffs.mountBot(item.bot.uid, new V(item.pos.x, gy + 0.96, item.pos.z), leaderYaw, this.fx)
        }
      }
    } else if (skiffs.activeCount > 0) {
      if (!wantEscort) {
        skiffs.dismountAll(this.fx)
      } else {
        this.wingmanSlowTimer += dt
        if (this.wingmanSlowTimer >= 0.7) {
          skiffs.dismountAll(this.fx)
        }
      }
    }

    const leaderYaw = this.speeder.isRiding ? this.speeder.yaw : this.yaw
    skiffs.update(
      dt,
      this.time,
      playerPos,
      leaderYaw,
      this.velocity,
      (x, z) => this.sampleSpeederGroundY(x, z),
      this.fx,
    )
  }

  /** Apply damage to a mid-corridor Sabotage Relay Pylon OR Field Clone-Fab Outpost core! */
  private damageRelayLandmark(landmarkId: string, dmg: number, hitPt?: Vec): boolean {
    const ow = this.sector.openWorld
    if (!ow) return false
    const lm = ow.streamer.getLandmark(landmarkId)
    if (!lm || (lm.blueprint.kind !== 'relay_pylon' && lm.blueprint.kind !== 'clone_outpost') || lm.relayDestroyed) {
      return false
    }
    lm.relayHp = Math.max(0, lm.relayHp - dmg)
    if (hitPt) this.fx.burst(hitPt, lm.blueprint.kind === 'clone_outpost' ? 0xff6e38 : 0x56f4ff, 10, 7.5)
    if (lm.relayHp > 0) {
      const pct = Math.ceil((lm.relayHp / lm.relayMaxHp) * 100)
      this.setHitFeedback(`${lm.blueprint.label} · ${pct}%`, false, false, 'armor')
      return false
    }
    ow.streamer.setLandmarkRelayDestroyed(lm.id, true)
    const dirState = ow.director.getLandmarkState(lm.id)
    if (dirState) dirState.relayDestroyed = true
    const blastPos = lm.relayCorePos ?? lm.center.clone().add(new V(0, 4.5, 0))
    const surf = ow.terrain.sampleSurfaceWithCraters(lm.center.x, lm.center.z)
    this.fx.barrelExplosionVfx(blastPos.clone(), surf.y, false, new V(surf.nx, surf.ny, surf.nz))
    this.fx.burst(blastPos.clone(), lm.blueprint.kind === 'clone_outpost' ? 0xff7838 : 0x4cf4ff, 44, 15.0)
    this.territory.warSupplies += lm.blueprint.supplyReward
    const linkedId = lm.blueprint.linkedBaseId
    const bName = linkedId
      ? (this.territory.getBase(linkedId)?.spec.shortName ?? linkedId.toUpperCase())
      : 'FRONTIER'
    this.fx.audio.uiCue('objectiveDone')
    if (lm.blueprint.kind === 'clone_outpost') {
      if (linkedId) {
        ow.director.markBaseStarved(linkedId, 120)
        this.sector.stronghold?.applyTemporaryDisruption(linkedId, 120)
      }
      // Drop a 3-man Aegis Vanguard squad via Orbital Drop Pods to exploit the destroyed Clone-Fab Outpost!
      const cap = this.friendlyCap()
      const curAllies = this.activeFriendlyCount() + this.reinforcements.pendingFriendlyDeployCount
      const dropCount = Math.min(3, Math.max(0, cap - curAllies))
      if (dropCount > 0) {
        const linkedTb = linkedId ? this.territory.getBase(linkedId) : undefined
        const dropLz = lm.center.clone().add(new V(0, 0, 12))
        const hasSky = (x: number, y: number, z: number) => this.hasOpenSky(x, y, z)
        const layout = this.reinforcements.resolveDropLayout(
          dropLz,
          dropCount,
          this.nav,
          this.sector.navBoundsLimit,
          hasSky,
        )
        if (layout.valid && layout.slots.length > 0) {
          const baseRoles: SoldierRole[] = ['heavy', 'rifleman', 'medic']
          const roles: SoldierRole[] = baseRoles.slice(0, Math.min(dropCount, layout.slots.length))
          const sq = linkedId
            ? ow.director.spawnAegisAssaultSquad('fob_home', linkedId, roles, 0.85)
            : null
          if (sq) sq.pos.copy(dropLz)
          const res = this.reinforcements.callFriendlyDrop(
            dropLz,
            roles,
            linkedTb?.spec.corePos ?? lm.center,
            this.nav,
            this.sector.navBoundsLimit,
            hasSky,
            false,
            this.fx,
            0,
            undefined,
            layout,
            sq ? { virtualSquadId: sq.id } : undefined,
          )
          if (res.ok && sq) sq.deploying = true
        }
      }
      this.say(
        `${lm.blueprint.label} DESTROYED  /  ${bName} CLONE-FAB STARVED 120s · AEGIS VANGUARD INBOUND (+${lm.blueprint.supplyReward} OM)`,
        3.5,
      )
    } else if (linkedId && this.sector.stronghold) {
      this.sector.stronghold.applyTemporaryDisruption(linkedId, 90)
      this.say(
        `${lm.blueprint.label} DESTROYED  /  ${bName} AA RADAR & CLONE-FAB OFFLINE 90s (+${lm.blueprint.supplyReward} OM)`,
        3.5,
      )
    }
    this.scheduleOpenWorldAutoSave()
    return true
  }

  /** Apply combat damage to a Minor POI Field Bore-Harvester or Forward Sensor Post core! */
  private damageMinorPoiCore(poiId: string, dmg: number, hitPt?: Vec): boolean {
    const ow = this.sector.openWorld
    if (!ow) return false
    const poi = ow.streamer.getPoi(poiId)
    if (!poi || !poi.targetCoreCollider || poi.targetDestroyed) return false
    poi.targetHp = Math.max(0, poi.targetHp - dmg)
    if (hitPt) this.fx.burst(hitPt, poi.blueprint.kind === 'field_harvester' ? 0xffa838 : 0xff5238, 10, 7.2)
    if (poi.targetHp > 0) {
      const pct = Math.ceil((poi.targetHp / poi.targetMaxHp) * 100)
      this.setHitFeedback(`${poi.blueprint.label} · ${pct}%`, false, false, 'armor')
      return false
    }
    ow.streamer.setPoiTargetDestroyed(poiId, true)
    const res = ow.director.markPoiTargetDestroyed(poiId)
    const blastPos = poi.targetCorePos ?? poi.center.clone().add(new V(0, 3.2, 0))
    const surf = ow.terrain.sampleSurfaceWithCraters(poi.center.x, poi.center.z)
    this.fx.barrelExplosionVfx(blastPos.clone(), surf.y, false, new V(surf.nx, surf.ny, surf.nz))
    this.fx.burst(blastPos.clone(), poi.blueprint.kind === 'field_harvester' ? 0xffb238 : 0x4cf4ff, 38, 13.5)
    if (res.ok) {
      this.territory.warSupplies += res.supplies
      this.fx.audio.uiCue('objectiveDone')
      this.say(
        res.grantRecon
          ? `${res.label} DESTROYED  /  +${res.supplies} OM · WIDEBAND RECON ACTIVE (90s)`
          : `${res.label} DESTROYED  /  +${res.supplies} OM KINETIC SURGE`,
        3.2,
      )
      this.scheduleOpenWorldAutoSave()
    }
    return true
  }

  /** Apply Crucible Overcharge reward after cracking an Orbital Crucible Drop Pod! */
  private applyCrucibleOvercharge(kind: 'focus_overdrive' | 'exotic_refill' | 'veteran_drop', pos: Vec) {
    if (kind === 'focus_overdrive') {
      this.crucibleOverchargeKind = 'focus_overdrive'
      this.crucibleOverchargeTimer = 45
      this.focus = this.archetype.btMaxFocus
      this.thrusterFuel = 100
      this.say('CRUCIBLE OVERCHARGE (45s)  /  UNLIMITED FOCUS & EXO-THRUSTERS (+100 OM)', 3.2)
    } else if (kind === 'exotic_refill') {
      this.modeMags = this.initModeMags()
      this.mags = this.initMags()
      this.grenadeInventory = buildGrenadeInventory(this.settings.grenadeSupply)
      this.armor = this.archetype.maxArmor
      this.focus = this.archetype.btMaxFocus
      this.say('CRUCIBLE CACHE CRACKED  /  FULL EXOTIC ALT-AMMO, ARMOR & ORDNANCE (+100 OM)', 3.2)
    } else {
      const roles: SoldierRole[] = ['heavy', 'heavy', 'medic', 'marksman']
      const dropPos = pos.clone().add(new V(4, 0, 4))
      dropPos.y = this.nav.elevationAt(dropPos.x, dropPos.z)
      this.reinforcements.callFriendlyDrop(
        dropPos,
        roles,
        this.resolveDropFaceTarget(dropPos),
        this.nav,
        this.sector.navBoundsLimit,
        (x, y, z) => this.hasDropClearSky(x, y, z),
        true,
        this.fx,
        0,
      )
      this.say('CRUCIBLE DROP LINKED  /  FREE VETERAN HEAVY SQUAD INBOUND (+100 OM)', 3.2)
    }
  }

  cycleSquadOrder(): SquadOrderMode {
    const pPos = this.player.translation()
    const next: SquadOrderMode =
      this.squadOrderMode === 'auto'
        ? 'hold'
        : this.squadOrderMode === 'assault'
          ? 'hold'
          : this.squadOrderMode === 'hold'
            ? 'follow'
            : 'auto'
    this.squadOrderMode = next
    if (next === 'auto') {
      this.squadOrderActive = false
      this.squadOrderRoot.visible = false
      this.say('AEGIS SQUAD ORDER  /  AUTONOMOUS ENGAGE', 1.6)
    } else if (next === 'follow') {
      this.squadOrderActive = true
      this.squadOrderPoint.set(pPos.x, this.nav.elevationAt(pPos.x, pPos.z), pPos.z)
      this.squadOrderRoot.visible = false
      this.fx.radioChirp('contact')
      this.say('AEGIS SQUAD ORDER  /  FOLLOW OPERATOR', 1.6)
    } else {
      // 'hold' pins at existing ping if active, otherwise right at player's ground position!
      if (!this.squadOrderActive || this.squadOrderPoint.lengthSq() < 0.01) {
        this.squadOrderPoint.set(pPos.x, this.nav.elevationAt(pPos.x, pPos.z), pPos.z)
      }
      this.squadOrderActive = true
      this.squadOrderRoot.position.copy(this.squadOrderPoint)
      this.squadOrderRoot.visible = true
      this.fx.radioChirp('contact')
      this.say('AEGIS SQUAD ORDER  /  HOLD POSITION & OVERWATCH', 1.7)
    }
    return next
  }

  toggleTacticalMap(force?: boolean): boolean {
    this.tacticalMapOpen = force !== undefined ? force : !this.tacticalMapOpen
    return this.tacticalMapOpen
  }

  private resolveReinforceAimPoint(): Vec {
    const aimDir = this.aimDirection()
    const maxAim = this.isOpenWorldMode ? 175 : 76
    const hit = this.rayEnvironmentHit(this.eye, aimDir, maxAim)
    if (hit) {
      const pt = this.eye.clone().addScaledVector(aimDir, hit.timeOfImpact)
      pt.y = this.nav.elevationAt(pt.x, pt.z)
      return pt
    }
    // Looking toward sky/horizon -> project 15m forward along player look vector onto terrain
    const fwdX = -Math.sin(this.yaw)
    const fwdZ = -Math.cos(this.yaw)
    const p = this.player.translation()
    const tx = T.MathUtils.clamp(
      p.x + fwdX * 15,
      -this.sector.navBoundsLimit + 1.5,
      this.sector.navBoundsLimit - 1.5,
    )
    const tz = T.MathUtils.clamp(
      p.z + fwdZ * 15,
      -this.sector.navBoundsLimit + 1.5,
      this.sector.navBoundsLimit - 1.5,
    )
    return new V(tx, this.nav.elevationAt(tx, tz), tz)
  }

  startReinforcePrime() {
    if (this.grenadePrime) return
    if (!this.canCallFriendlyReinforcements()) {
      if (this.reinforcements.friendlyCooldown > 0) {
        this.say(`ORBITAL PODS REARMING  /  ${Math.ceil(this.reinforcements.friendlyCooldown)}s`, 1.3)
      } else {
        this.say(
          `FIRETEAM AT FULL STRENGTH  /  ${this.activeFriendlyCount()} / ${this.friendlyCap()} ACTIVE`,
          1.4,
        )
      }
      return
    }
    this.reinforcePrime = { holdTime: 0 }
  }

  cancelReinforcePrime() {
    if (!this.reinforcePrime) return
    this.reinforcePrime = null
    this.reinforcements.updatePreview(
      false,
      null,
      vec(this.player.translation()),
      this.settings.reinforcementSize,
      this.nav,
      this.sector.navBoundsLimit,
      (x, y, z) => this.hasDropClearSky(x, y, z),
      this.time,
    )
    this.say('ORBITAL DROP CANCELLED', 0.9)
  }

  private resolveDropFaceTarget(center: Vec): Vec {
    let faceTarget = this.sector.airstrikeZone?.center ?? new V(0, 0, -8)
    let bestEnemyDist = Infinity
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (b.team === 'enemy' && b.anatomy.alive && !b.ai.extracted) {
        const bp = b.body.translation()
        const d = Math.hypot(bp.x - center.x, bp.z - center.z)
        if (d < bestEnemyDist) {
          bestEnemyDist = d
          faceTarget = new V(bp.x, bp.y, bp.z)
        }
      }
    }
    return faceTarget
  }

  private isDropCoverZoneOccupied(x: number, z: number, radius: number): boolean {
    const rSq = radius * radius
    const px = this._tickPlayerPos.x - x
    const pz = this._tickPlayerPos.z - z
    if (px * px + pz * pz <= rSq) return true
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (b.team !== 'friendly' || !b.anatomy.alive || b.ai.extracted) continue
      const bp = this._botPositions[i] ?? b.body.translation()
      const dx = bp.x - x
      const dz = bp.z - z
      if (dx * dx + dz * dz <= rSq) return true
    }
    return false
  }

  private updateReinforcePrime(dt: number) {
    if (!this.reinforcePrime) return
    this.reinforcePrime.holdTime += dt
    const rawTarget = this.resolveReinforceAimPoint()
    const pPos = vec(this.player.translation())
    this.reinforcements.updatePreview(
      true,
      rawTarget,
      pPos,
      this.settings.reinforcementSize,
      this.nav,
      this.sector.navBoundsLimit,
      (x, y, z) => this.hasDropClearSky(x, y, z),
      this.time,
      this.resolveDropFaceTarget(rawTarget),
    )
    if (!this.keys.has('KeyX')) {
      const dropTarget = this.reinforcements.preview.valid
        ? this.reinforcements.preview.center.clone()
        : rawTarget
      this.reinforcePrime = null
      this.reinforcements.updatePreview(
        false,
        null,
        pPos,
        this.settings.reinforcementSize,
        this.nav,
        this.sector.navBoundsLimit,
        (x, y, z) => this.hasDropClearSky(x, y, z),
        this.time,
      )
      this.callFriendlyReinforcements(dropTarget)
    }
  }

  callFriendlyReinforcements(targetPoint?: Vec): boolean {
    if (!this.canCallFriendlyReinforcements()) return false
    const desired = Math.max(1, Math.min(8, Math.round(this.settings.reinforcementSize)))
    const rawCenter = targetPoint ?? this.resolveReinforceAimPoint()
    const hasSky = (x: number, y: number, z: number) => this.hasDropClearSky(x, y, z)
    const layout = this.reinforcements.resolveDropLayout(
      rawCenter,
      desired,
      this.nav,
      this.sector.navBoundsLimit,
      hasSky,
    )
    if (!layout.valid || layout.slots.length === 0) {
      this.say('NO CLEAR DROP ZONE  /  AIM AT OPEN SKY OUTSIDE AA', 1.5)
      return false
    }

    const activeAllies = this.activeFriendlyCount()
    const pendingAllies = this.reinforcements.pendingFriendlyDeployCount
    const cap = this.friendlyCap()
    const dropCount = Math.min(desired, layout.slots.length)

    // Unlimited zero-cooldown drops across all sectors: trim oldest non-garrison friendly bots first if
    // live + in-flight drop pods would exceed the active cap (24 default, 36 with Ironworks Refinery perk!).
    // In Sector 06, recall distant stranded non-garrison allies with cyan Omnimatter Recall Beams first!
    let currentAllies = activeAllies + pendingAllies
    const owSkiffs = this.sector.openWorld?.wingmanSkiffs
    if (owSkiffs && currentAllies + dropCount > cap) {
      const distant: { idx: number; dist: number; pos: Vec }[] = []
      for (let i = 0; i < this.bots.length; i++) {
        const b = this.bots[i]
        if (b.team !== 'friendly' || b.ai.isGarrison) continue
        const bp = vec(b.body.translation())
        const d = Math.hypot(bp.x - rawCenter.x, bp.z - rawCenter.z)
        if (d > 140) distant.push({ idx: i, dist: d, pos: bp })
      }
      distant.sort((a, b) => b.dist - a.dist)
      const needed = Math.min(distant.length, currentAllies + dropCount - cap)
      const toBeam = distant.slice(0, needed).sort((a, b) => b.idx - a.idx)
      for (let i = 0; i < toBeam.length; i++) {
        const item = toBeam[i]
        const wasAlive = this.bots[item.idx]?.anatomy.alive
        owSkiffs.spawnRecallBeam(new V(item.pos.x, this.nav.elevationAt(item.pos.x, item.pos.z), item.pos.z), this.fx)
        this.removeBotAt(item.idx)
        if (wasAlive) currentAllies--
      }
    }
    for (let pass = 0; pass < 2 && currentAllies + dropCount > cap; pass++) {
      for (let i = 0; i < this.bots.length && currentAllies + dropCount > cap; i++) {
        const b = this.bots[i]
        if (b.team === 'friendly' && (pass === 1 || !b.ai.isGarrison)) {
          const wasAlive = b.anatomy.alive
          this.removeBotAt(i)
          i--
          if (wasAlive) currentAllies--
        }
      }
    }
    // Also clean up expired dead friendly reinforcements so bot array stays lean!
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const b = this.bots[i]
      if (b.isReinforcement && !b.anatomy.alive && b.corpseCleared) {
        if (this.isActiveLastHitBot(b)) {
          this._pendingEnemyReinforcementPrune = true
          continue
        }
        this.removeBotAt(i)
      }
    }
    if (!this.isMissionMode && !this.settings.hostile) {
      this.toggleHostile(true)
    }

    // Orient pod doors & hard-light barricades toward nearest living enemy or compound center
    const faceTarget = this.resolveDropFaceTarget(rawCenter)

    const heavyDrop = this.territory.active && this.territory.getActivePerks().heavyDropSquad
    const heavyRoles: readonly SoldierRole[] = [
      'heavy',
      'rifleman',
      'medic',
      'grenadier',
      'heavy',
      'marksman',
      'medic',
      'heavy',
    ]
    const roles: SoldierRole[] = []
    for (let i = 0; i < dropCount; i++) {
      roles.push(heavyDrop ? heavyRoles[i % heavyRoles.length] : friendlyRoleForSlot(i))
    }

    const res = this.reinforcements.callFriendlyDrop(
      rawCenter,
      roles,
      faceTarget,
      this.nav,
      this.sector.navBoundsLimit,
      hasSky,
      !this.isMissionMode,
      this.fx,
      Math.max(0, this.settings.podCooldownSec),
      undefined,
      layout,
    )
    if (!res.ok) {
      this.say('NO CLEAR DROP ZONE  /  AIM AT OPEN SKY OUTSIDE AA', 1.5)
      return false
    }
    this.fx.radioChirp('contact')
    const snappedByAa = res.snapped && !!this.sector.isAirspaceJammed?.(rawCenter)
    this.say(
      snappedByAa
        ? `AA RADAR ACTIVE  /  DROP PODS (×${res.count}) SNAPPED OUTSIDE AA UMBRELLA`
        : res.snapped
          ? `AEGIS DROP PODS (×${res.count})  /  SNAPPED TO NEAREST OUTDOOR LZ`
          : `AEGIS ORBITAL DROP PODS (×${res.count}) INBOUND`,
      2.3,
    )
    return true
  }

  callEnemyQrf(opts?: {
    roles?: readonly SoldierRole[]
    zones?: readonly (BotSpawnSpec['zone'] | undefined)[]
    lz?: Vec
    reason?: string
    baseId?: string
    raidTargetBaseId?: string
    lzPool?: readonly Vec[]
    focusPos?: Vec
  }): boolean {
    if (!this.reinforcements.hasAvailableGunshipSlot) return false
    const qrfCount =
      opts?.roles?.length ?? Math.max(2, Math.min(4, Math.round(this.settings.reinforcementSize)))
    const defaultRoles: SoldierRole[] = ['rifleman', 'recon', 'heavy', 'medic', 'grenadier', 'marksman']
    const roles: SoldierRole[] = opts?.roles
      ? [...opts.roles]
      : Array.from({ length: qrfCount }, (_, i) => defaultRoles[i % defaultRoles.length])

    // Prune expired dead enemy reinforcements so long multi-wave Stronghold/Frontier battles stay lean!
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const b = this.bots[i]
      if (b.team === 'enemy' && b.isReinforcement && !b.anatomy.alive && b.corpseCleared) {
        if (this.isActiveLastHitBot(b)) {
          this._pendingEnemyReinforcementPrune = true
          continue
        }
        this.removeBotAt(i)
      }
    }

    // Cap total excess Sandbox/Stronghold/Frontier/Open-World QRF bots cleanly so large battles stay silky smooth
    if (!this.isMissionMode || this.isOpenWorldMode) {
      const maxEnemies = this.isOpenWorldSandbox ? 48 : this.isFrontierMode ? 32 : this.mode === 'stronghold' ? 24 : 16
      let aliveEnemies = this.activeEnemyCount()
      for (let i = 0; i < this.bots.length && aliveEnemies + roles.length > maxEnemies; i++) {
        const b = this.bots[i]
        if (
          b.team === 'enemy' &&
          b.isReinforcement &&
          !b.ai.virtualSquadId &&
          b.ai.qrfCallTimer <= 0 &&
          !b.ai.raidTargetBaseId
        ) {
          const wasAlive = b.anatomy.alive
          this.removeBotAt(i)
          i--
          if (wasAlive) aliveEnemies--
        }
      }
      if (!this.isMissionMode && !this.settings.hostile) {
        this.toggleHostile(true)
      }
    }

    const baseCenter = opts?.focusPos ?? this.sector.airstrikeZone?.center ?? new V(0, 0, -6)
    const craterZone = this.sector.isBaseCratered?.() ? this.sector.airstrikeZone : undefined
    const pPos = vec(this.player.translation())
    const corePos =
      this.mode === 'stronghold' && this.mission.captureState === 'capturing'
        ? this.sector.terminals.find((t) => t.id === 'core')?.pos
        : undefined
    const focusPos =
      opts?.focusPos ??
      corePos ??
      (this.mode === 'stronghold' && this.mission.hasAssaultContact ? this.mission.assaultContactPos : pPos)
    const lz =
      opts?.lz?.clone() ??
      this.reinforcements.resolveEnemyQrfLz(
        opts?.lzPool ?? this.sector.qrfLzPoints,
        baseCenter,
        pPos,
        this.nav,
        this.sector.navBoundsLimit,
        (x, y, z) => this.hasOpenSky(x, y, z),
        craterZone,
        { focusPos, avoidLzs: this.reinforcements.getActiveGunshipLzs() },
      )

    const troopers = roles.map((role, i) => ({
      role,
      zone: (opts?.zones?.[i] ?? 'courtyard') as NonNullable<BotSpawnSpec['zone']>,
      baseId: opts?.baseId,
      raidTargetBaseId: opts?.raidTargetBaseId,
    }))
    const ok = this.reinforcements.dispatchEnemyQrf(lz, troopers, this.fx)
    if (ok) {
      this.fx.radioChirp('contact')
      this.say(opts?.reason ?? `HOSTILE QRF GUNSHIP INBOUND (×${roles.length})`, 2.4)
    }
    return ok
  }

  private handlePodImpact(ev: PodImpactEvent) {
    const playerDist = ev.pos.distanceTo(this.eye)
    if (playerDist < 24) {
      const closeness = 1 - playerDist / 24
      this.triggerJuice(closeness > 0.55 ? 0.02 : 0, Math.max(0.16, closeness * 0.62))
      this.lensDust = Math.min(1, Math.max(this.lensDust, closeness * 0.45))
    }
    this.emitMissionNoise(ev.pos, 46, true)

    // Kinetic orbital pod crush/knockback on enemies caught directly underneath!
    const podBotCount = this.bots.length
    for (let bi = 0; bi < podBotCount; bi++) {
      const b = this.bots[bi]
      if (b.team !== 'enemy' || !b.anatomy.alive || b.ai.extracted) continue
      const bPos = vec(b.body.translation())
      const dist = Math.hypot(bPos.x - ev.pos.x, bPos.z - ev.pos.z)
      if (dist > ev.radius || Math.abs(bPos.y - ev.pos.y) > 2.8) continue
      const push = bPos.clone().sub(ev.pos).setY(0.25)
      if (push.lengthSq() < 1e-4) push.set(0, 0.25, 1)
      push.normalize()
      if (dist < 1.35) {
        this.syncBotPose(b, bPos, true)
        this.applyAnatomicalHit(b, 'vitals', bPos, push, push.clone().negate(), new V(0, 0.2, 0.14), {
          limbDamage: 120,
          limbDismember: 'none',
          headTrauma: 'intact',
          chestRupture: false,
          armorPen: 2.5,
          stagger: 0.9,
          impulse: 14,
          gorePower: 1.2,
          gibScale: 0.35,
          exitSplatter: false,
          impactStyle: 'blunt',
          weaponKind: 'blunt_prop',
          fromPlayer: false,
          attackerTeam: 'friendly',
        })
      } else {
        b.anatomy.stagger = Math.max(b.anatomy.stagger, 0.68)
        b.anatomy.staggerDir.copy(push)
        b.velocity.addScaledVector(push, 5.5)
        b.ai.needsCover = true
        b.poseDirty = true
      }
    }
  }

  private handlePodDeploy(ev: PodDeployEvent) {
    const gBase = ev.garrisonBaseId ? this.territory.getBase(ev.garrisonBaseId) : undefined
    if (this.sector.openWorld && ev.garrisonBaseId) {
      if (
        !gBase ||
        gBase.cratered ||
        gBase.status === 'destroyed' ||
        (gBase.status !== 'captured' && gBase.status !== 'contested')
      ) {
        return
      }
      if (!this.hydratedBaseGarrisons.has(ev.garrisonBaseId)) {
        const maxCap = Math.max(8, gBase.spec.friendlyGarrison.length)
        const existing = this.baseGarrisonSnapshots.get(ev.garrisonBaseId)
        if (existing && existing.team === 'friendly') {
          if (existing.roles.length < maxCap) existing.roles.push(ev.role)
          existing.alerted = true
        } else {
          this.baseGarrisonSnapshots.set(ev.garrisonBaseId, {
            team: 'friendly',
            roles: [ev.role],
            alerted: true,
          })
        }
        return
      }
    }
    const vSq =
      this.sector.openWorld && ev.virtualSquadId
        ? this.sector.openWorld.director.getSquad(ev.virtualSquadId)
        : undefined
    if (ev.virtualSquadId && this.sector.openWorld) {
      if (!vSq) return
      const pPos = this.player.translation()
      if (Math.hypot(ev.spawnPos.x - pPos.x, ev.spawnPos.z - pPos.z) > 265) {
        if (!this.reinforcements.hasPendingPodsForSquad(ev.virtualSquadId)) {
          vSq.deploying = false
          vSq.hydrated = this.bots.some(
            (b) => b.ai.virtualSquadId === ev.virtualSquadId && b.anatomy.alive && !b.ai.extracted,
          )
        }
        return
      }
    }
    const idx = this.bots.length
    const isGarrison = !!ev.garrisonBaseId || (!!vSq && vSq.kind === 'garrison')
    const assaultTargetBaseId = vSq && vSq.kind === 'assault' ? vSq.targetBaseId : undefined
    this.addBot(ev.spawnPos.x, ev.spawnPos.z, ev.role, idx, {
      y: ev.groundY,
      postYaw: ev.yaw,
      zone: 'courtyard',
      alertState: 'alert',
      team: 'friendly',
      isReinforcement: true,
      baseId: ev.garrisonBaseId,
      isGarrison,
      garrisonHome: ev.garrisonHome
        ? ev.garrisonHome.clone()
        : gBase
          ? gBase.spec.corePos.clone()
          : undefined,
      assaultTargetBaseId,
      virtualSquadId: ev.virtualSquadId,
      poiId: ev.poiId,
    })
    if (vSq && ev.virtualSquadId && !this.reinforcements.hasPendingPodsForSquad(ev.virtualSquadId)) {
      vSq.deploying = false
      vSq.hydrated = true
    }
    const spawned = this.bots[this.bots.length - 1]
    if (spawned) {
      spawned.fire = 0.28 + ev.slotIndex * 0.14
      spawned.loc.aimYaw = ev.yaw
      spawned.loc.legYaw = ev.yaw
      spawned.loc.crouch = 0.65
      // Acquire initial LKP toward nearest living enemy or assault/base center
      const assaultBase = assaultTargetBaseId ? this.territory.getBase(assaultTargetBaseId) : undefined
      const fallbackGoal =
        assaultBase?.spec.corePos ?? gBase?.spec.corePos ?? this.sector.airstrikeZone?.center ?? new V(0, 1.4, -8)
      spawned.ai.lkp.set(fallbackGoal.x, 1.4, fallbackGoal.z)
      let bestD = Infinity
      for (const other of this.bots) {
        if (other.team === 'enemy' && other.anatomy.alive && !other.ai.extracted) {
          const op = other.body.translation()
          const d = Math.hypot(op.x - ev.spawnPos.x, op.z - ev.spawnPos.z)
          if (d < bestD) {
            bestD = d
            spawned.ai.lkp.set(op.x, op.y + 0.35, op.z)
          }
        }
      }
      this.refreshBotPositions(idx)
    }
  }

  private handleQrfDeploy(ev: QrfDeployEvent) {
    if (this.sector.openWorld) {
      if (ev.raidTargetBaseId) {
        const rBase = this.territory.getBase(ev.raidTargetBaseId)
        if (!rBase || rBase.cratered || rBase.status === 'destroyed' || !rBase.underRaid) return
      } else if (ev.baseId) {
        const tBase = this.territory.getBase(ev.baseId)
        if (!tBase || tBase.cratered || tBase.status === 'destroyed') return
        if (!this.hydratedBaseGarrisons.has(ev.baseId)) {
          if (tBase.status !== 'captured' && tBase.status !== 'contested') {
            const maxCap = Math.max(12, tBase.spec.initialBots.length + tBase.spec.reserveBots.length)
            const existing = this.baseGarrisonSnapshots.get(ev.baseId)
            if (existing && existing.team === 'enemy') {
              if (existing.roles.length < maxCap) existing.roles.push(ev.role)
              existing.alerted = true
            } else {
              const roles = tBase.spec.initialBots.map((s) => s.role)
              if (roles.length < maxCap) roles.push(ev.role)
              this.baseGarrisonSnapshots.set(ev.baseId, {
                team: 'enemy',
                roles,
                alerted: true,
              })
            }
          }
          return
        }
      }
    }
    const idx = this.bots.length
    const startFloorY = Math.max(ev.groundY, ev.ropeStartY - 0.99)
    this.addBot(ev.spawnPos.x, ev.spawnPos.z, ev.role, idx, {
      y: startFloorY,
      postYaw: ev.yaw,
      zone: ev.zone,
      alertState: 'alert',
      team: 'enemy',
      isReinforcement: true,
      baseId: ev.baseId,
      raidTargetBaseId: ev.raidTargetBaseId,
    })
    const spawned = this.bots[this.bots.length - 1]
    if (spawned) {
      const raidBase = ev.raidTargetBaseId ? this.territory.getBase(ev.raidTargetBaseId) : undefined
      const terrBase = ev.baseId ? this.territory.getBase(ev.baseId) : undefined
      const mfPos = this.sector.terminals.find((t) => t.id === 'mainframe')?.pos
      const corePos = this.sector.terminals.find((t) => t.id === 'core')?.pos
      const aimGoal = raidBase
        ? raidBase.spec.corePos
        : terrBase
          ? terrBase.captureState === 'capturing'
            ? terrBase.spec.corePos
            : terrBase.hasContact
              ? terrBase.contactPos
              : this.eye
          : this.isMissionMode && this.mission.kind === 'stronghold'
            ? this.mission.captureState === 'capturing' && corePos
              ? corePos
              : this.mission.hasAssaultContact
                ? this.mission.assaultContactPos
                : this.eye
            : this.isMissionMode && this.mission.uploadState === 'uploading' && mfPos
              ? mfPos
              : this.eye
      spawned.ai.lkp.set(aimGoal.x, 1.4, aimGoal.z)
      spawned.ai.lkpAge = 0
      spawned.fire = 0.72
      spawned.ai.fastRopeDuration = 0.68
      spawned.ai.fastRopeTimer = 0.68
      spawned.ai.fastRopeStartY = startFloorY + 0.99
      spawned.ai.fastRopeEndY = ev.groundY + 0.99
      spawned.home.set(ev.spawnPos.x, ev.groundY + 0.99, ev.spawnPos.z)
      this.refreshBotPositions(idx)
    }
  }

  private initModeMags(): number[][] {
    const out: number[][] = Array.from({ length: TOTAL_KITS }, () => [0])
    for (const f of firearms) {
      const count = firearmModeCount(f)
      out[f.kit] = Array.from({ length: count }, (_, idx) => resolveFirearmSpec(f, idx).magSize)
    }
    return out
  }

  private initMags(): number[] {
    const mags = new Array<number>(TOTAL_KITS).fill(0)
    for (const f of firearms) {
      const modeIdx = this.ammoModes?.[f.kit] ?? 0
      mags[f.kit] = this.modeMags?.[f.kit]?.[modeIdx] ?? resolveFirearmSpec(f, modeIdx).magSize
    }
    return mags
  }

  private syncActiveMag(kit = this.kit) {
    const modeIdx = this.ammoModes[kit] ?? 0
    if (this.modeMags[kit] && this.modeMags[kit][modeIdx] !== undefined) {
      this.modeMags[kit][modeIdx] = this.mags[kit]
    }
  }

  get weaponId(): WeaponId {
    return WEAPON_ORDER[this.kit]
  }

  get ammo() {
    return isFirearmKit(this.kit) ? this.mags[this.kit] : 0
  }

  get ammoModeIndex(): number {
    return this.ammoModes[this.kit] ?? 0
  }

  get ammoModeId(): AmmoModeId {
    const base = firearmForKit(this.kit)
    return base ? resolveFirearmSpec(base, this.ammoModes[this.kit] ?? 0).modeId : 'standard'
  }

  currentFirearm(): ResolvedFirearmSpec {
    const base = firearmForKit(this.kit) ?? firearms[0]
    return resolveFirearmSpec(base, this.ammoModes[base.kit] ?? 0)
  }

  currentFirearmOrNull(): ResolvedFirearmSpec | undefined {
    const base = firearmForKit(this.kit)
    return base ? resolveFirearmSpec(base, this.ammoModes[this.kit] ?? 0) : undefined
  }

  cycleAmmoMode(explicitMode?: AmmoModeId): boolean {
    if (this.weaponId === 'novastrike') {
      this.cycleNovaDelivery(true)
      return true
    }
    const base = firearmForKit(this.kit)
    if (!base) return false
    const count = firearmModeCount(base)
    if (count <= 1) {
      this.say(`${base.shortName}  /  STANDARD AMMO ONLY`, 1.1)
      return false
    }
    const cur = this.ammoModes[this.kit] ?? 0
    let next = (cur + 1) % count
    if (explicitMode !== undefined) {
      let found = -1
      for (let i = 0; i < count; i++) {
        if (resolveFirearmSpec(base, i).modeId === explicitMode) {
          found = i
          break
        }
      }
      if (found < 0 || found === cur) return false
      next = found
    }
    if (base.id === 'm77') {
      // M-77 Sawblade [B] rotates the magnetic launch rail angle — all 3 orientations share the exact same disc drum!
      const sharedMag = this.mags[this.kit]
      for (let i = 0; i < count; i++) this.modeMags[this.kit][i] = sharedMag
      this.ammoModes[this.kit] = next
      this.mags[this.kit] = sharedMag
    } else {
      this.modeMags[this.kit][cur] = this.mags[this.kit]
      this.ammoModes[this.kit] = next
      this.mags[this.kit] = this.modeMags[this.kit][next]
    }
    this.reload = 0
    this.reloadStage = 0
    this.fireLatch = false
    this.ammoSwitchTime = 0.32
    const spec = resolveFirearmSpec(base, next)
    this.fx.audio.ammoSwitch(spec.modeId)
    this.say(`${spec.code}  /  ${spec.modeName}`, 1.65)
    return true
  }

  effectiveVitalGrace(): number {
    const gun = this.currentFirearmOrNull()
    const base = gun ? gun.vitalGrace : 0.12
    return base * this.settings.vitalGrace * this.archetype.vitalGraceMult
  }

  effectiveHeadGrace(): number {
    const gun = this.currentFirearmOrNull()
    const base = gun ? gun.headGrace : 0.06
    return base * this.settings.vitalGrace * this.archetype.vitalGraceMult
  }

  effectiveJumpHeight(): number {
    return Math.max(0.2, this.settings.jumpHeight * this.archetype.jumpMult)
  }

  setAILevel(level: AILevel) {
    this.settings.aiLevel = level
    this._threatMapTimer = 0
    if (!AI_PROFILES[level].smart) this.nav.clearThreatMap()
  }

  setThreatTier(tier: ThreatTier) {
    const tp = THREAT_PROFILES[tier]
    this.settings.threatTier = tier
    this.settings.enemyDamage = tp.damageMult
    // Bullets are bullets: keep enemyShotSpeed unchanged at its calibrated velocity unless user explicitly moves the slider
    this.settings.enemyFireRate = tp.fireRateMult
    this.settings.enemyRockets = tp.rockets
    this.settings.enemyCombos = tp.combos
  }

  setArchetype(id: ArchetypeId, syncTint = true) {
    this.settings.archetype = id
    this.archetype = archetypes[id]
    if (syncTint) this.settings.tint = this.archetype.accentHex
    this.armor = this.archetype.maxArmor
    this.focus = Math.min(this.archetype.btMaxFocus, Math.max(this.focus, this.archetype.btMaxFocus * 0.75))
    this.reload = 0
    this.guarding = false
    this.fx.audio.uiCue('archetype')
    this.say(`${this.archetype.name.toUpperCase()}  /  ${this.archetype.tag}`, 2.1)
  }

  toggleBulletTime(force?: boolean) {
    const want = force ?? !this.bulletTime
    if (want === this.bulletTime) return
    if (want && this.focus < 8) {
      this.say('Focus recharging', 0.45)
      return
    }
    this.bulletTime = want
    this.fx.audio.bulletTimeShift(want)
  }

  toggleHostile(force?: boolean) {
    const next = force ?? !this.settings.hostile
    if (next === this.settings.hostile) return
    this.settings.hostile = next
    this.squad.reset()
    if (next) {
      const missionStealth = this.isMissionMode && this.mission.alertLevel !== 'alarm'
      for (let i = 0; i < this.bots.length; i++) {
        const b = this.bots[i]
        if (b.anatomy.alive && !b.ai.extracted) {
          b.fire = Math.min(b.fire, 0.45 + i * 0.22)
          if (missionStealth) {
            b.ai.alertState = 'patrol'
            b.ai.spotTimer = 0
          } else {
            b.ai.alertState = 'alert'
            b.ai.lkp.copy(this.eye)
            b.ai.lkp.y -= 0.22
            b.ai.lkpAge = 0
            b.ai.hadLos = true
            b.ai.acqTimer = 0
          }
        }
      }
      this.fx.audio.uiCue('combatLive')
      this.say(missionStealth ? 'GUARDS ACTIVE  /  STEALTH PATROL' : 'COMBAT LIVE  /  SOLDIERS ENGAGING', 2.0)
    } else {
      for (const b of this.bots) {
        const prevAlert = b.ai.alertState
        const prevExtracted = b.ai.extracted
        b.burstLeft = 0
        b.muzzleTimer = 0
        b.model.muzzleFlash.visible = false
        resetBotAI(b.ai, b.role, b.phase)
        if (this.isMissionMode) {
          b.ai.alertState = prevAlert
          b.ai.extracted = prevExtracted
        }
        b.loc.velX = b.loc.velZ = b.loc.speed = 0
        b.loc.crouch =
          b.loc.peekLean =
          b.loc.reloadBlend =
          b.loc.sprintBlend =
          b.loc.suppressDuck =
          b.loc.aimBlend =
            0
        b.loc.grenadePhase = -1
      }
      let write = 0
      for (let i = 0; i < this.shots.length; i++) {
        const s = this.shots[i]
        if (s.owner) s.obj.visible = false
        else this.shots[write++] = s
      }
      this.shots.length = write
      this.clearGrenades()
      this.clearRockets()
      this.nav.clearThreatMap()
      this.fx.resetLasers()
      this.fx.audio.uiCue('combatOff')
      this.say('COMBAT OFF  /  TARGETS PASSIVE', 1.8)
    }
  }

  private clearGrenades() {
    for (const gr of this.grenades) this.fx.releaseGrenade(gr.visual)
    this.grenades.length = 0
  }

  private clearRockets() {
    for (const rk of this.rockets) this.fx.releaseRocket(rk.visual)
    this.rockets.length = 0
  }

  private clearBolters() {
    for (const bl of this.bolters) this.fx.releaseBolter(bl.visual)
    this.bolters.length = 0
  }

  private clearSawDiscs() {
    for (const d of this.sawDiscs) this.fx.releaseSawDisc(d.visual)
    this.sawDiscs.length = 0
    this.fx.hideSawPreview()
  }

  private clearSlags() {
    for (const s of this.slags) this.fx.releaseSlag(s.visual)
    this.slags.length = 0
  }

  private clearDisintegrations() {
    for (const d of this.disintegrations) {
      clearDisintegrateRig(d.target.model)
      if (d.target.bisectRig) clearDisintegrateRig(d.target.bisectRig)
    }
    this.disintegrations.length = 0
  }

  private cleanupSpecialCorpseState(t: AnatomicalTarget) {
    for (let i = this.disintegrations.length - 1; i >= 0; i--) {
      if (this.disintegrations[i].target === t) this.disintegrations.splice(i, 1)
    }
    if (t.bisectRagdoll) {
      t.bisectRagdoll.destroy()
      t.bisectRagdoll = undefined
    }
    if (t.bisectRig) {
      this.gore.clearWoundsFor(t.bisectRig.root)
      this.scene.remove(t.bisectRig.root)
      disposeSoldier(t.bisectRig)
      t.bisectRig = undefined
    }
    if (t.bisectSeamMat) {
      t.bisectSeamMat.dispose()
      t.bisectSeamMat = undefined
    }
    t.bisectSeamGlowU = undefined
    t.bisectDelay = undefined
    t.charCoolTimer = 0
    clearCharredRig(t.model)
    clearDisintegrateRig(t.model)
    clearBisectionRig(t.model)
  }

  private clearNovaDrones() {
    for (const dr of this.novaDrones) this.fx.releaseNovaDrone(dr.visual)
    this.novaDrones.length = 0
    this._stepNovaDrones.length = 0
  }

  private clearSingularities() {
    for (const s of this.singularities) this.fx.releaseSingularity(s.visual)
    this.singularities.length = 0
  }

  private destroyFrozenCollider(t: AnatomicalTarget) {
    if (t.frozenCollider) {
      this.frozenByColliderHandle.delete(t.frozenCollider.handle)
      t.frozenCollider = undefined
    }
    if (t.frozenBody) {
      try {
        this.world.removeRigidBody(t.frozenBody)
      } catch {}
      t.frozenBody = undefined
    }
  }

  private triggerJuice(hitstopSec: number, shakeAmt: number) {
    if (hitstopSec > this.hitstop) this.hitstop = hitstopSec
    if (shakeAmt > this.shake) this.shake = Math.min(1, shakeAmt)
  }

  /** Splatter glistening refractive arterial droplets onto the player's visor when obliterating enemies at close range! */
  private triggerLensBlood(worldPoint: Vec, intensity: number) {
    if (this.settings.third) return
    const dist = worldPoint.distanceTo(this.eye)
    if (dist > 6.2) return
    const closeness = Math.max(0, 1 - dist / 6.2)
    const add = closeness * closeness * intensity * 0.85 * Math.min(1.5, this.settings.gore)
    if (add < 0.08) return
    if (this.lensBlood < 0.14) {
      this.lensBloodSeed = (this.lensBloodSeed + 1.37) % 100
      this.lensBloodSlide = 0
    }
    this.lensBlood = Math.min(1, this.lensBlood + add)
  }

  private roleForIndex(index: number): SoldierRole {
    return this.settings.squad === 'mixed' ? ROLE_ORDER[index % ROLE_ORDER.length] : this.settings.squad
  }

  private removeCorpse(c: Corpse) {
    this.destroyFrozenCollider(c)
    this.cleanupSpecialCorpseState(c)
    c.ragdoll?.destroy()
    c.ragdoll = undefined
    this.gore.clearWoundsFor(c.model.root)
    clearCryoFreezeRig(c.model)
    this.scene.remove(c.model.root, c.shade)
    disposeSoldier(c.model)
    c.shade.geometry.dispose()
  }

  private clearCorpses() {
    for (const c of this.corpses.splice(0)) this.removeCorpse(c)
  }

  private detachCorpse(b: Bot) {
    while (this.corpses.length >= MAX_CORPSES) {
      this.removeCorpse(this.corpses.shift()!)
    }
    const corpse: Corpse = {
      model: b.model,
      role: b.role,
      spec: b.spec,
      anatomy: b.anatomy,
      shade: b.shade,
      corpsePos: b.corpsePos.clone(),
      corpseGroundY: b.corpseGroundY,
      corpseYaw: b.corpseYaw,
      thermalDeath: b.thermalDeath,
      ragdoll: b.ragdoll,
      bisectRig: b.bisectRig,
      bisectRagdoll: b.bisectRagdoll,
      bisectSeamMat: b.bisectSeamMat,
      bisectSeamGlowU: b.bisectSeamGlowU,
      bisectDelay: b.bisectDelay,
      charCoolTimer: b.charCoolTimer,
      frozenBody: b.frozenBody,
      frozenCollider: b.frozenCollider,
      cryoMistTimer: b.cryoMistTimer,
      age: b.corpseAge,
    }
    for (let i = 0; i < this.disintegrations.length; i++) {
      if (this.disintegrations[i].target === b) this.disintegrations[i].target = corpse
    }
    if (corpse.frozenCollider) {
      this.frozenByColliderHandle.set(corpse.frozenCollider.handle, corpse)
    }
    corpse.model.vitalOverlay.head.visible = false
    corpse.model.vitalOverlay.heart.visible = false
    corpse.model.vitalOverlay.graceRing.visible = false
    this.corpses.push(corpse)
    if (this.lastHit?.bot === b && !this.lastHit.anatomy) {
      this.lastHit.anatomy = corpse.anatomy
    }

    const freshModel = createSoldierTarget(b.role, b.slotIndex, b.team)
    this.scene.add(freshModel.root)
    b.model = freshModel
    b.anatomy = createAnatomy(b.spec.plateMax, b.spec.helmetMax)
    b.shade = shadow(this.scene, b.home.x, b.home.z, 1.56, 1.04)
    b.ragdoll = undefined
    b.bisectRig = undefined
    b.bisectRagdoll = undefined
    b.bisectSeamMat = undefined
    b.bisectSeamGlowU = undefined
    b.bisectDelay = undefined
    b.charCoolTimer = 0
    b.burnPlumeTimer = 0
    b.frozenBody = undefined
    b.frozenCollider = undefined
    b.cryoMistTimer = 0
    b.corpseAge = 0
    b.corpseCleared = false
  }

  private expireDeadBotCorpse(b: Bot) {
    if (this.lastHit?.bot === b && !this.lastHit.anatomy) {
      this.lastHit.anatomy = {
        ...b.anatomy,
        limbs: { ...b.anatomy.limbs },
        severed: { ...b.anatomy.severed },
        clotFlash: 0,
      }
    }
    this.destroyFrozenCollider(b)
    this.cleanupSpecialCorpseState(b)
    b.ragdoll?.destroy()
    b.ragdoll = undefined
    this.gore.clearWoundsFor(b.model.root)
    clearCryoFreezeRig(b.model)
    b.model.root.visible = false
    b.shade.visible = false
    b.corpseCleared = true
    if (b.isReinforcement) this._pendingEnemyReinforcementPrune = true
  }

  private removeBot(b: Bot) {
    this.sector?.openWorld?.wingmanSkiffs.dismountBot(b.uid, this.fx)
    if (this.lastHit?.bot === b) this.lastHit = undefined
    this.matrixSynced.delete(b)
    for (let i = 0; i < this.singularities.length; i++) {
      if (this.singularities[i].directBot === b) this.singularities[i].directBot = undefined
    }
    this.destroyFrozenCollider(b)
    this.cleanupSpecialCorpseState(b)
    b.ragdoll?.destroy()
    b.ragdoll = undefined
    this.gore.clearWoundsFor(b.model.root)
    clearCryoFreezeRig(b.model)
    this.world.removeRigidBody(b.body)
    this.scene.remove(b.model.root, b.shade)
    b.marker.remove()
    disposeSoldier(b.model)
    b.shade.geometry.dispose()
  }

  /**
   * Atomically remove `this.bots[index]` while keeping all parallel index-keyed caches,
   * active QRF flare caller indices, bot target locks, and Stronghold turret lock keys in sync.
   */
  private removeBotAt(index: number) {
    const b = this.bots[index]
    if (!b) return
    this.removeBot(b)
    this.bots.splice(index, 1)
    if (index < this._botPositions.length) this._botPositions.splice(index, 1)
    if (index < this._botAlives.length) this._botAlives.splice(index, 1)
    if (index < this._squadViewPool.length) this._squadViewPool.splice(index, 1)
    if (index < this._friendlySquadViewPool.length) this._friendlySquadViewPool.splice(index, 1)
    if (index < this._missionBotViews.length) this._missionBotViews.splice(index, 1)

    if (this.mission.qrfCallerBotIdx === index) {
      this.mission.qrfCallerBotIdx = -1
      this.mission.qrfCallRemaining = 0
      this.reinforcements.clearQrfPrepBeacon()
    } else if (this.mission.qrfCallerBotIdx > index) {
      this.mission.qrfCallerBotIdx--
    }

    if (this.territory.qrfCallerBotIdx === index) {
      this.territory.qrfCallerBotIdx = -1
      this.territory.qrfCallerBaseId = null
      this.territory.qrfCallRemaining = 0
      this.reinforcements.clearQrfPrepBeacon()
    } else if (this.territory.qrfCallerBotIdx > index) {
      this.territory.qrfCallerBotIdx--
    }

    if (this.sandboxQrfCallerIdx === index) {
      this.sandboxQrfCallerIdx = -1
      this.sandboxQrfCallRemaining = 0
      this.reinforcements.clearQrfPrepBeacon()
    } else if (this.sandboxQrfCallerIdx > index) {
      this.sandboxQrfCallerIdx--
    }

    for (let i = 0; i < this.bots.length; i++) {
      const ai = this.bots[i].ai
      if (ai.targetBotIndex === index) {
        ai.targetBotIndex = -1
        ai.targetSwitchTimer = 0
      } else if (ai.targetBotIndex > index) {
        ai.targetBotIndex--
      }
    }

    const turrets = this.sector.stronghold?.turrets
    if (turrets) {
      for (let i = 0; i < turrets.length; i++) {
        const t = turrets[i]
        if (!t.targetKey.startsWith('bot:')) continue
        const k = Number(t.targetKey.slice(4))
        if (k === index) {
          t.targetKey = ''
          t.lockTimer = 0
        } else if (k > index) {
          t.targetKey = `bot:${k - 1}`
        }
      }
    }
  }

  rebuildSquad(preset: SquadPreset) {
    this.settings.squad = preset
    if (this.isMissionMode) return
    this.lastHit = undefined
    this.matrixSynced.clear()
    this._targets.length = 0
    this._squadViews.length = 0
    this._squadViewPool.length = 0
    this._friendlySquadViews.length = 0
    this._friendlySquadViewPool.length = 0
    this.squad.reset()
    this.friendlySquad.reset()
    this.reinforcements.clear()
    this.reinforcePrime = null
    // Clear in-flight shots, grenades, and debris before removing RigidBodies & disposing shared geometries.
    for (const s of this.shots) s.obj.visible = false
    this.shots.length = 0
    this.clearGrenades()
    this.clearRockets()
    this.clearBolters()
    this.clearSawDiscs()
    this.clearSlags()
    this.clearDisintegrations()
    this.clearNovaDrones()
    this.clearSingularities()
    this.fx.resetLasers()
    this.gore.clear()
    this.clearCorpses()
    const positions = this.bots
      .filter((b) => b.team === 'enemy' && !b.isReinforcement)
      .map((b) => [b.home.x, b.home.z] as [number, number])
    const count = Math.max(starts.length, positions.length)
    for (const b of this.bots.splice(0)) this.removeBot(b)
    for (let i = 0; i < count; i++) {
      const [x, z] = positions[i] ?? starts[i]
      this.addBot(x, z, this.roleForIndex(i), i, { deferBroadphaseSync: true })
    }
    this.world.propagateModifiedBodyPositionsToColliders()
    this.world.timestep = step
    this.world.step()
    this.destruction.markBroadphaseSynced()
    this.sector?.openWorld?.terrain.markBroadphaseSynced()
    this.look()
    this.sync()
  }

  addBot(
    x?: number,
    z?: number,
    role?: SoldierRole,
    slotIndex?: number,
    opts?: {
      y?: number
      patrol?: readonly [number, number][]
      postYaw?: number
      isHvt?: boolean
      zone?: BotSpawnSpec['zone']
      alertState?: GuardAlertState
      team?: SoldierTeam
      isReinforcement?: boolean
      skipRevive?: boolean
      deferBroadphaseSync?: boolean
      baseId?: string
      isGarrison?: boolean
      garrisonHome?: Vec
      raidTargetBaseId?: string
      assaultTargetBaseId?: string
      virtualSquadId?: string
      poiId?: string
      distressEventId?: string
      hunterTeam?: boolean
    },
  ) {
    if (x === undefined || z === undefined) {
      if (this.isMissionMode) return false
      const point = extra.find(
        ([i, j]) =>
          this.bots.every((b) => b.home.x !== i || b.home.z !== j) &&
          vec(this.player.translation()).distanceTo(new V(i, 1, j)) > 1.5,
      )
      if (!point) return false
      ;[x, z] = point
    }
    const index = slotIndex ?? this.bots.length
    const team: SoldierTeam = opts?.team ?? 'enemy'
    const isReinforcement = !!opts?.isReinforcement
    const chosenRole = role ?? (team === 'friendly' ? friendlyRoleForSlot(index) : this.roleForIndex(index))
    const spec = ROLES[chosenRole]
    const homeY = (opts?.y ?? 0) + 0.99
    const home = new V(x, homeY, z)
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, homeY, z),
    )
    const collider = this.world.createCollider(
      R.ColliderDesc.capsule(0.601, 0.375)
        .setCollisionGroups(PLAYER_BOT_GROUPS)
        .setSolverGroups(PLAYER_BOT_GROUPS),
      body,
    )
    const model = createSoldierTarget(chosenRole, index, team)
    this.scene.add(model.root)
    const marker = document.createElement('div')
    marker.className = team === 'friendly' ? 'marker friendly' : opts?.isHvt ? 'marker hvt' : 'marker'
    marker.hidden = true
    marker.innerHTML =
      '<em class="tag" hidden></em><div class="limbs"><span></span><span></span><span></span><span></span></div><i class="plateBar"></i><b></b>'
    document.getElementById('markers')!.append(marker)
    const ai = createBotAI(chosenRole, index * 4, team)
    const initialAlert: GuardAlertState =
      opts?.alertState ?? (team === 'friendly' ? 'alert' : this.isMissionMode ? 'patrol' : 'alert')
    ai.alertState = initialAlert
    ai.patrolPoints = opts?.patrol ?? []
    ai.postYaw = opts?.postYaw ?? 0
    ai.isHvt = team === 'enemy' && !!opts?.isHvt
    ai.zone = opts?.zone ?? 'courtyard'
    ai.baseId = opts?.baseId
    ai.isGarrison = !!opts?.isGarrison
    ai.garrisonHome = opts?.garrisonHome?.clone()
    ai.raidTargetBaseId = opts?.raidTargetBaseId
    ai.assaultTargetBaseId = opts?.assaultTargetBaseId
    ai.virtualSquadId = opts?.virtualSquadId
    ai.poiId = opts?.poiId
    const plateMax = team === 'friendly' ? this.friendlyPlateForRole(chosenRole) : spec.plateMax
    const maxHp = team === 'friendly' ? this.friendlyMaxHpForRole(chosenRole) : 100
    const bot: Bot = {
      uid: this.nextBotUid++,
      model,
      role: chosenRole,
      team,
      isReinforcement,
      distressEventId: opts?.distressEventId,
      hunterTeam: opts?.hunterTeam,
      hp: maxHp,
      maxHp,
      spec,
      anatomy: createAnatomy(plateMax, spec.helmetMax),
      ai,
      loc: createLocomotion(index * 4),
      body,
      collider,
      home,
      previous: home.clone(),
      shade: shadow(this.scene, x, z, 1.56, 1.04),
      marker,
      dead: 0,
      corpseAge: 0,
      corpseCleared: false,
      slotIndex: index,
      fire: 1 + index * 0.34,
      burstLeft: 0,
      burstTimer: 0,
      shootKick: 0,
      muzzleTimer: 0,
      velocity: new V(),
      phase: index * 4,
      corpsePos: home.clone(),
      corpseGroundY: Math.max(0.016, homeY - 0.974),
      corpseYaw: ai.postYaw,
      thermalDeath: false,
      thermalLegSever: false,
      crawlBleedDrops: 0,
      meleeCooldown: 0,
      initialAlert,
      poseDirty: true,
      poseSyncedTick: -1,
      poseHostile: false,
    }
    this.bots.push(bot)
    if (!opts?.skipRevive) this.revive(bot, !!opts?.deferBroadphaseSync)
    return true
  }

  private revive(b: Bot, deferBroadphaseSync = false) {
    for (let i = 0; i < this.singularities.length; i++) {
      if (this.singularities[i].directBot === b) this.singularities[i].directBot = undefined
    }
    this.destroyFrozenCollider(b)
    this.cleanupSpecialCorpseState(b)
    b.ragdoll?.destroy()
    b.ragdoll = undefined
    b.cryoMistTimer = 0
    b.burnPlumeTimer = 0
    b.body.setEnabled(true)
    b.collider.setEnabled(true)
    b.collider.setCollisionGroups(PLAYER_BOT_GROUPS)
    b.collider.setSolverGroups(PLAYER_BOT_GROUPS)
    b.body.setTranslation(b.home, true)
    if (!deferBroadphaseSync) this.world.propagateModifiedBodyPositionsToColliders()
    b.previous.copy(b.home)
    b.corpsePos.copy(b.home)
    b.corpseGroundY = Math.max(0.016, b.home.y - 0.974)
    b.velocity.setScalar(0)
    if (this.lastHit?.bot === b && !this.lastHit.anatomy) {
      this.lastHit.anatomy = {
        ...b.anatomy,
        limbs: { ...b.anatomy.limbs },
        severed: { ...b.anatomy.severed },
        clotFlash: 0,
      }
    }
    resetAnatomy(b.anatomy)
    b.maxHp = b.team === 'friendly' ? this.friendlyMaxHpForRole(b.role) : 100
    b.hp = b.maxHp
    resetBotAI(b.ai, b.role, b.phase)
    b.ai.alertState = b.team === 'friendly' ? 'alert' : this.isMissionMode ? b.initialAlert : 'alert'
    const ref = this.eye.lengthSq() > 1e-4 ? this.eye : this.sector.spawn
    const initYaw = this.isMissionMode ? b.ai.postYaw : Math.atan2(ref.x - b.home.x, ref.z - b.home.z)
    resetLocomotion(b.loc, b.phase, initYaw, b.home.x, b.home.z)
    b.dead = 0
    b.corpseAge = 0
    b.corpseCleared = false
    b.thermalDeath = false
    b.thermalLegSever = false
    b.crawlBleedDrops = 0
    b.fire = 1.25 + b.phase * 0.046
    b.burstLeft = 0
    b.burstTimer = 0
    b.shootKick = 0
    b.muzzleTimer = 0
    b.meleeCooldown = 0
    this.gore.clearWoundsFor(b.model.root)
    clearCryoFreezeRig(b.model)
    restoreStumpMaterials(b.model)
    b.model.root.visible = true
    setSoldierMatrixAutoUpdate(b.model, true)
    b.poseDirty = true
    b.poseSyncedTick = -1
    b.shade.visible = true
    resetSoldierPose(b.model)
    b.model.head.visible = true
    b.model.headgear.visible = true
    b.model.headgearDamaged.visible = false
    b.model.torsoIntact.visible = true
    b.model.torsoDamaged.visible = false
    b.model.torsoRuptured.visible = false
    b.model.weapon.visible = true
    b.model.muzzleFlash.visible = false
    b.model.plateIntact.visible = b.spec.plateMax > 0
    b.model.plateDamaged.visible = false
    b.model.plateBreached.visible = false
    b.model.arms[0].visible = true
    b.model.arms[1].visible = true
    b.model.legs[0].visible = true
    b.model.legs[1].visible = true
    b.model.stumps.head.visible = false
    b.model.stumps.armR.visible = false
    b.model.stumps.armL.visible = false
    b.model.stumps.legR.visible = false
    b.model.stumps.legL.visible = false
    b.model.limbWear.armR.visible = false
    b.model.limbWear.armL.visible = false
    b.model.limbWear.legR.visible = false
    b.model.limbWear.legL.visible = false
    b.model.openChest.visible = false
    b.model.leftBlaster.visible = false
    b.shade.scale.set(1, 1, 1)
    b.shade.rotation.z = 0
    this.syncBotPose(b, b.home, true)
  }

  reset() {
    this.release()
    this.effectsReset()
    this.squad.reset()
    this.friendlySquad.reset()
    this.reinforcements.clear()
    this.reinforcePrime = null
    this.friendlyKills = 0
    this.friendlyCasualties = 0
    this.sandboxQrfCooldown = 0
    this.sandboxQrfCallerIdx = -1
    this.sandboxQrfCallRemaining = 0
    this._pendingEnemyReinforcementPrune = false
    this.rng.reset()
    this.physicsRng.reset()
    this.telemetry.reset()
    this.debugOverlay.reset()
    this.matrixSynced.clear()
    this._targets.length = 0
    this.time =
      this.worldTime =
      this.stride =
      this.motion =
      this.kills =
      this.vitalKills =
      this.dismemberments =
      this.grenadesIntercepted =
      this.grenadesThrown =
      this.novaDronesLaunched =
      this.heDronesLaunched =
      this.novaVaporizations =
      this.sawBisections =
      this.sawRicochets =
      this.burnKills =
      this.breacherCarves =
      this.disintegrationKills =
      this.heWallsBreached =
      this.rocketsIntercepted =
      this.rocketsDeflected =
      this.rocketsHeldForSafety =
      this.grenadesHeldForSafety =
      this.saberDeflections =
      this.saberPerfectDeflects =
      this.barrelExplosions =
        0
    this.airstrike.clear()
    this.destruction.reset()
    const wasCratered = !!this.sector.isBaseCratered?.()
    if (wasCratered) this.sector.restoreBase?.()
    if (wasCratered || this.decalIndexCratered) {
      this.rebuildDecalIndex()
      this.decalIndexCratered = false
    }
    this.destructibles.reset()
    this.sector.stronghold?.reset()
    this.nav.resetDynamicState()
    this.squadOrderMode = 'auto'
    this.squadOrderActive = false
    this.squadOrderRoot.visible = false
    this.slingPrime = null
    this.stagedAssaultBaseId = null
    this.crucibleOverchargeTimer = 0
    this.crucibleOverchargeKind = null
    this.updraftCooldown = 0
    this.wingmanSlowTimer = 0
    this.tacticalMapOpen = false
    this.selectedMapBaseId = null
    this.garrisonsRallied = false
    this.pendingCraterBaseId = null
    this.overdriveCharge = 0
    this.overdriveBlend = 0
    this.thrusterFuel = 100
    this.gliding = false
    this.airDashUsed = false
    this.redeployActive = false
    this.redeployAltitude = 0
    this.cloneShellCount = 1
    this.speeder.clear()
    this.playerDropPod.clear()
    this.speederHopQueued = false
    this.speederRamCooldown = new WeakMap()
    this.hydratedBaseGarrisons.clear()
    this.baseGarrisonSnapshots.clear()
    this.pendingBaseGarrisonRoles.clear()
    this._ignitedBarrelCount = 0
    this.openWorldAutoSaveCooldown = 0
    if (this.sector.openWorld) {
      this.sector.openWorld.events.clear()
      this.sector.openWorld.wingmanSkiffs.clear()
      this.sector.openWorld.repair.clear()
      this.sector.openWorld.scatter.reset()
      this.sector.openWorld.director.reset()
      this.sector.openWorld.streamer.restoreAllBases()
      this.sector.openWorld.updateStreaming(this.sector.spawn, undefined, undefined, true)
      this.sector.openWorld.streamer.resyncAllBaseStreamStates()
      for (const poi of this.sector.openWorld.pois) {
        if (poi.targetCoreCollider) {
          this.sector.openWorld.streamer.setPoiTargetDestroyed(poi.blueprint.id, false)
        } else {
          this.sector.openWorld.streamer.setPoiClearedVisual(poi.blueprint.id, false)
        }
        poi.cleared = false
      }
      for (const lm of this.sector.openWorld.landmarks) {
        if (lm.blueprint.kind === 'relay_pylon' || lm.blueprint.kind === 'clone_outpost') {
          this.sector.openWorld.streamer.setLandmarkRelayDestroyed(lm.id, false)
        }
        lm.cleared = false
      }
      this.aegisRaidDefenseDispatchedFor = null
      this.aegisRaidDefenseDelay = 0
    }
    this.grenadeInventory = buildGrenadeInventory(this.settings.grenadeSupply)
    this.grenadePrime = null
    this.grenadeThrowAnim = 0
    this.grenadeCooldown = 0
    this.grenadePreviewRange = 0
    this.grenadePreviewLanding.setScalar(0)
    this.sector.setAlarmVisual?.(false)
    this.sector.setMainframeState?.('idle', 0)
    this.sector.setCaptureVisual?.('idle', 0)
    this.sector.setBaseOwnership?.('hostile')
    this.sector.setExfilActive?.(false)
    this.sector.setVipEvacVisual?.(false)
    this.mission.reset(this.isMissionMode && !this.isFrontierMode, this.sector.missionKind ?? 'sabotage')
    this.territory.reset(this.sector.territoryBases)
    this.nearbyTerminal = null
    this._tickCount = 0
    this._threatMapTimer = 0
    this._lastThreatPos.set(999, 999, 999)
    this._lastThreatYaw = 999
    this._lastHazardCount = -1
    this.lastSmokeTime = -99
    this.kit = 0
    this.slotSelection.fill(0)
    this.lastHit = undefined
    this.clearCorpses()
    this._squadViews.length = 0
    this._squadViewPool.length = 0
    this._friendlySquadViews.length = 0
    this._friendlySquadViewPool.length = 0
    if (this.isMissionMode && this.sector.botSpawns) {
      for (const b of this.bots.splice(0)) this.removeBot(b)
      this.sector.botSpawns.forEach((sp, i) =>
        this.addBot(sp.x, sp.z, sp.role, i, {
          y: sp.y,
          patrol: sp.patrol,
          postYaw: sp.postYaw,
          isHvt: sp.isHvt,
          zone: sp.zone,
          baseId: sp.baseId,
          alertState: 'patrol',
          skipRevive: true,
        }),
      )
      if (this.sector.openWorld) {
        const opening = this.sector.openWorld.director.collectImmediateHydrations(
          this.sector.spawn,
          48,
          this.friendlyCap(),
        )
        for (let i = 0; i < opening.length; i++) {
          this.hydrateVirtualSquad(opening[i].squad, opening[i].combatHot, true)
        }
      }
    } else {
      // Remove any friendly or reinforcement bots on Sandbox reset before resetting core target squad
      for (let i = this.bots.length - 1; i >= 0; i--) {
        if (this.bots[i].team !== 'enemy' || this.bots[i].isReinforcement) {
          this.removeBot(this.bots[i])
          this.bots.splice(i, 1)
        }
      }
      for (const b of this.bots.splice(starts.length)) this.removeBot(b)
      for (let i = 0; i < this.bots.length; i++) {
        const wantRole = this.roleForIndex(i)
        if (this.bots[i].role !== wantRole) {
          const home = this.bots[i].home.clone()
          this.removeBot(this.bots[i])
          this.bots.splice(i, 1)
          this.addBot(home.x, home.z, wantRole, i, { skipRevive: true })
          const added = this.bots.pop()!
          this.bots.splice(i, 0, added)
        }
      }
      for (let i = this.bots.length; i < starts.length; i++) {
        const [x, z] = starts[i]
        this.addBot(x, z, undefined, i, { skipRevive: true })
      }
    }
    for (const p of this.props) {
      p.hp = p.maxHp
      p.stage = 0
      p.destroyed = false
      p.ignitedFuse = 0
      p.leaks = []
      p.lastWeapon = undefined
      p.streamDisabled = false
      p.body.setEnabled(true)
      const pCol = p.body.collider(0)
      pCol.setCollisionGroups(0xffffffff >>> 0)
      pCol.setSolverGroups(0xffffffff >>> 0)
      pCol.setEnabled(true)
      p.body.setTranslation(p.home, true)
      p.previous.copy(p.home)
      p.curPos.copy(p.home)
      p.curQuat.identity()
      p.sleepSynced = false
      p.body.setRotation(new T.Quaternion(), true)
      p.body.setLinvel(new V(), true)
      p.body.setAngvel(new V(), true)
      p.thrown = 0
      this.syncPropStageVisuals(p)
    }
    if (this.sector.openWorld) {
      this.syncOpenWorldPropStreaming(this.sector.spawn)
    }
    this.look()
    for (const b of this.bots) this.revive(b, true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.world.timestep = step
    this.world.step()
    this.destruction.markBroadphaseSynced()
    this.sector?.openWorld?.terrain.markBroadphaseSynced()
    this.look()
    this.sync()
  }

  private effectsReset() {
    const startPos = this.sector?.spawn ?? spawn
    this.crouching = false
    this.crouchToggle = false
    this.crouch = 0
    this.capsuleHalfH = STAND_HALF_H
    this.capsule.setHalfHeight(STAND_HALF_H)
    this.player.setTranslation(startPos, true)
    this.world.propagateModifiedBodyPositionsToColliders()
    this.previous.copy(startPos)
    this.velocity.setScalar(0)
    this.rushing.setScalar(0)
    this.held = undefined
    this.grenadePrime = null
    this.grenadeThrowAnim = 0
    this.grenadeCooldown = 0
    this.grenadePreviewRange = 0
    this.grenadePreviewLanding.setScalar(0)
    this.fx.hideGrenadePreview()
    this.reinforcePrime = null
    this.slingPrime = null
    this.reinforcements.hidePreview()
    this.smokeClouds.length = 0
    this.lastSmokeTime = -99
    this.aiming = this.guarding = false
    this.yaw = this.sector?.spawnYaw ?? 0
    this.pitch = -0.012
    this.ammoModes.fill(0)
    this.modeMags = this.initModeMags()
    this.mags = this.initMags()
    this.ammoSwitchTime = 0
    this.lastShotBarrierPierces = 0
    this.health = this.mana = 100
    this.armor = this.archetype.maxArmor
    this.focus = this.archetype.btMaxFocus
    this.bulletTime = false
    this.bulletTimeBlend = 0
    this.worldScale = 1
    this.playerScale = 1
    this.fx.audio.pitchScale = 1
    this.reload =
      this.dashTime =
      this.cooldown =
      this.attack =
      this.regen =
      this.clotTimer =
      this.hit =
      this.hitstop =
      this.shake =
      this.suppression =
      this.blastFlash =
      this.lensBlood =
      this.lensBloodSlide =
      this.bladeBlood =
      this.lensDust =
      this.landingDip =
      this.landingVel =
      this.recoilTorque =
      this.pumpTimer =
      this.reloadStage =
      this.hitCalloutTimer =
      this.damage =
      this.kick =
      this.swing =
      this.saberCombo =
      this.saberDeploy =
      this.saberStep =
      this.saberStepTimer =
      this.saberFlourishTime =
      this.saberFlare =
      this.saberParryKick =
      this.saberGuardTime =
      this.saberAngularVel =
      this.saberPanBias =
      this.notice =
      this.switchTime =
        0
    this.saberSwingDur = 0.38
    this.saberRushSwing = false
    this.saberParrySide = 1
    this.prevSaberGuarding = false
    this.prevAiming = false
    this.audioLookInit = false
    this.sprinting = false
    this.hitCallout = ''
    this.hitGrace = false
    this.lethal = false
    this.lastHit = undefined
    this.ragdollImpactCount = 0
    this.lastRagdollImpact = undefined
    this.fireLatch = false
    this.jumpBuffer = this.grace = 0
    this.grounded = true
    this.shots = []
    this.grenades = []
    this.rockets = []
    this.clearBolters()
    this.clearSawDiscs()
    this.clearSlags()
    this.clearDisintegrations()
    this.clearNovaDrones()
    this.clearSingularities()
    this.hitIndicators = []
    this.fx.clear()
    this.gore.clear()
  }

  /** Clear held weapon/fire/aim/prime inputs without touching live world smoke clouds (safe on Tab map open / redeploy!). */
  cancelActiveInputs() {
    this.keys.delete('Fire')
    this.keys.delete('AltFire')
    this.grenadePrime = null
    this.fx.hideGrenadePreview()
    this.reinforcePrime = null
    this.slingPrime = null
    this.reinforcements.hidePreview()
    this.aiming = this.guarding = false
    this.fireLatch = false
  }

  release() {
    this.keys.clear()
    this.held = undefined
    this.cancelActiveInputs()
    this.smokeClouds.length = 0
    this.lastSmokeTime = -99
  }

  private prepareRay(pos: Vec, dir: Vec, len: number): boolean {
    if (!Number.isFinite(len) || len <= 0) return false
    if (!Number.isFinite(pos.x + pos.y + pos.z) || !Number.isFinite(dir.x + dir.y + dir.z)) return false
    const lenSq = dir.lengthSq()
    if (lenSq < 1e-12) return false
    this.queryRay.origin = pos
    if (Math.abs(lenSq - 1) > 1e-4) {
      this._rayDir.copy(dir).divideScalar(Math.sqrt(lenSq))
      this.queryRay.dir = this._rayDir
    } else {
      this.queryRay.dir = dir
    }
    return true
  }

  private castRayFast(
    maxToi: number,
    solid: boolean,
    filterFlags?: R.QueryFilterFlags,
    filterGroups?: number,
    excludeCollider?: R.Collider,
    excludeRigidBody?: R.RigidBody,
    filterPredicate?: (handle: number) => boolean,
  ): R.RayColliderHit | null {
    const hit = this.world.broadPhase.castRay(
      this.world.narrowPhase,
      this.world.bodies,
      this.world.colliders,
      this.queryRay,
      maxToi,
      solid,
      filterFlags,
      filterGroups,
      excludeCollider?.handle,
      excludeRigidBody?.handle,
      filterPredicate,
    )
    const terrain = this.sector?.openWorld?.terrain
    if (terrain && terrain.hasPendingBroadphaseSync()) {
      const limit = hit ? hit.timeOfImpact : maxToi
      const pHit = terrain.castRayPending(
        this.queryRay,
        limit,
        solid,
        filterFlags,
        filterGroups,
        excludeCollider?.handle,
        filterPredicate,
      )
      if (pHit && (!hit || pHit.timeOfImpact < hit.timeOfImpact)) return pHit
    }
    return hit
  }

  private castRayNormalFast(
    maxToi: number,
    solid: boolean,
    filterFlags?: R.QueryFilterFlags,
    filterGroups?: number,
    excludeCollider?: R.Collider,
    excludeRigidBody?: R.RigidBody,
    filterPredicate?: (handle: number) => boolean,
  ): R.RayColliderIntersection | null {
    const hit = this.world.broadPhase.castRayAndGetNormal(
      this.world.narrowPhase,
      this.world.bodies,
      this.world.colliders,
      this.queryRay,
      maxToi,
      solid,
      filterFlags,
      filterGroups,
      excludeCollider?.handle,
      excludeRigidBody?.handle,
      filterPredicate,
    )
    const terrain = this.sector?.openWorld?.terrain
    if (terrain && terrain.hasPendingBroadphaseSync()) {
      const limit = hit ? hit.timeOfImpact : maxToi
      const pHit = terrain.castRayAndGetNormalPending(
        this.queryRay,
        limit,
        solid,
        filterFlags,
        filterGroups,
        excludeCollider?.handle,
        filterPredicate,
      )
      if (pHit && (!hit || pHit.timeOfImpact < hit.timeOfImpact)) return pHit
    }
    return hit
  }

  ray(pos: Vec, dir: Vec, len: number, ignore = this.player) {
    if (!this.prepareRay(pos, dir, len)) return null
    return this.castRayFast(len, true, undefined, QUERY_NO_RAGDOLL, undefined, ignore)
  }

  private rayNormal(pos: Vec, dir: Vec, len: number, ignore = this.player) {
    if (!this.prepareRay(pos, dir, len)) return null
    return this.castRayNormalFast(len, true, undefined, QUERY_NO_RAGDOLL, undefined, ignore)
  }

  private rayEnvironment(pos: Vec, dir: Vec, len: number) {
    // Player and bots are the only kinematic bodies; exclude ragdoll bones so anatomical OBBs handle corpse hits.
    if (!this.prepareRay(pos, dir, len)) return null
    return this.castRayNormalFast(len, true, R.QueryFilterFlags.EXCLUDE_KINEMATIC, QUERY_NO_RAGDOLL)
  }

  private rayStaticWorld(pos: Vec, dir: Vec, len: number, filterPredicate?: (handle: number) => boolean) {
    if (!this.prepareRay(pos, dir, len)) return null
    return this.castRayNormalFast(
      len,
      true,
      R.QueryFilterFlags.EXCLUDE_KINEMATIC | R.QueryFilterFlags.EXCLUDE_DYNAMIC,
      QUERY_NO_RAGDOLL,
      undefined,
      undefined,
      filterPredicate,
    )
  }

  private isObjectVisible(obj: T.Object3D): boolean {
    let cur: T.Object3D | null = obj
    while (cur) {
      if (!cur.visible) return false
      cur = cur.parent
    }
    return true
  }

  private extractOverlayQuadsFromMesh(mesh: T.Mesh, out: DecalOverlayQuad[]) {
    const geo = mesh.geometry
    const pos = geo.attributes.position
    if (!pos || pos.count < 3) return
    const index = geo.index
    const triCount = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3)
    const matW = mesh.matrixWorld
    const flip = matW.determinant() < 0
    const a = new V(),
      b = new V(),
      c = new V(),
      e1 = new V(),
      e2 = new V(),
      n = new V()
    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3
      const i1 = index ? index.getX(t * 3 + (flip ? 2 : 1)) : t * 3 + (flip ? 2 : 1)
      const i2 = index ? index.getX(t * 3 + (flip ? 1 : 2)) : t * 3 + (flip ? 1 : 2)
      a.fromBufferAttribute(pos, i0).applyMatrix4(matW)
      b.fromBufferAttribute(pos, i1).applyMatrix4(matW)
      c.fromBufferAttribute(pos, i2).applyMatrix4(matW)
      e1.subVectors(b, a)
      e2.subVectors(c, a)
      n.crossVectors(e1, e2)
      const len = n.length()
      if (len < 1e-6) continue
      n.divideScalar(len)
      out.push({
        minX: Math.min(a.x, b.x, c.x),
        maxX: Math.max(a.x, b.x, c.x),
        minY: Math.min(a.y, b.y, c.y),
        maxY: Math.max(a.y, b.y, c.y),
        minZ: Math.min(a.z, b.z, c.z),
        maxZ: Math.max(a.z, b.z, c.z),
        nx: n.x,
        ny: n.y,
        nz: n.z,
        planeD: a.dot(n),
      })
    }
  }

  private nextDecalTriGen(): number {
    this.decalTriGen = (this.decalTriGen + 1) >>> 0
    if (this.decalTriGen === 0) {
      this.decalTriStamp.fill(0)
      this.decalMeshVisStamp.fill(0)
      this.decalTriGen = 1
    }
    return this.decalTriGen
  }

  private nextDecalOvGen(): number {
    this.decalOvGen = (this.decalOvGen + 1) >>> 0
    if (this.decalOvGen === 0) {
      this.decalOvStamp.fill(0)
      this.decalOvGen = 1
    }
    return this.decalOvGen
  }

  private rebuildDestructiblesDecalCache() {
    this.barrierDecalCache = []
    this.glassDecalCache = []
    if (!this.destructibles) return
    if (this.destructibles.root) this.destructibles.root.updateMatrixWorld(true)
    for (let i = 0; i < this.destructibles.barriers.length; i++) {
      const seg = this.destructibles.barriers[i]
      const stages: { shadowMeshes: T.Mesh[]; overlays: DecalOverlayQuad[] }[] = []
      for (let s = 0; s < seg.stages.length; s++) {
        const stageGrp = seg.stages[s]
        const shadowMeshes: T.Mesh[] = []
        const overlays: DecalOverlayQuad[] = []
        if (stageGrp) {
          stageGrp.traverse((o) => {
            if (!(o instanceof T.Mesh)) return
            const mat = Array.isArray(o.material) ? o.material[0] : o.material
            if (!mat || mat.transparent) return
            if (!o.castShadow) this.extractOverlayQuadsFromMesh(o, overlays)
            else shadowMeshes.push(o)
          })
        }
        stages.push({ shadowMeshes, overlays })
      }
      this.barrierDecalCache.push(stages)
    }
    for (let i = 0; i < this.destructibles.glassPanes.length; i++) {
      const pane = this.destructibles.glassPanes[i]
      const intactMeshes: T.Mesh[] = []
      const crackedMeshes: T.Mesh[] = []
      pane.intact.traverse((o) => {
        if (o instanceof T.Mesh) intactMeshes.push(o)
      })
      pane.cracked.traverse((o) => {
        if (o instanceof T.Mesh) crackedMeshes.push(o)
      })
      this.glassDecalCache.push({ intactMeshes, crackedMeshes })
    }
  }

  private rebuildDecalIndex() {
    this.staticDecalMeshes = []
    this.staticAnimatedMeshes = []
    this.staticOverlayQuads = []
    this.decalStaticCands.length = 0
    this.decalQueryOverlays.length = 0
    this.decalGridCols = 0
    this.decalGridRows = 0
    this.decalTriCount = 0
    if (this.destructibles?.root) this.destructibles.root.updateMatrixWorld(true)
    if (!this.sector?.root) return
    this.sector.root.updateMatrixWorld(true)
    // Sector 06: exclude the 100 streamed terrain chunks, temporary Fab-Pod repair roots & distant
    // HLOD proxies from the decal index — live Rapier heightfields (probeVisualRay terrain
    // occlusion + probeStaticRay fallback) handle ground hits far cheaper than brute-force JS
    // raycasts over thousands of stale-AABB LOD0 triangles & 4-6 MB of oversized grid cells!
    const ow = this.sector.openWorld
    const skipRoots: Set<T.Object3D> | undefined = ow
      ? new Set<T.Object3D>([
          ow.terrain.root,
          ow.repair.root,
          ...ow.bases.map((b) => b.hlodRoot),
          ...ow.pois.map((p) => p.hlodRoot),
        ])
      : undefined
    const walk = (o: T.Object3D) => {
      if (!o.visible || o.userData?.isTerrainChunk) return
      if (skipRoots && skipRoots.has(o)) return
      if (o instanceof T.Mesh && !(o instanceof T.InstancedMesh)) {
        const geo = o.geometry
        if (geo?.attributes?.position && geo.attributes.position.count >= 3) {
          const mat = Array.isArray(o.material) ? o.material[0] : o.material
          if (mat && !mat.transparent && !(mat instanceof T.MeshBasicMaterial) && mat.side !== T.DoubleSide) {
            const stdMat = mat as T.MeshStandardMaterial
            const alphaTest = stdMat.alphaTest ?? 0
            if (stdMat.polygonOffset || alphaTest > 0) {
              this.extractOverlayQuadsFromMesh(o, this.staticOverlayQuads)
            } else {
              if (!geo.boundingBox) geo.computeBoundingBox()
              if (geo.boundingBox) {
                const box = geo.boundingBox.clone().applyMatrix4(o.matrixWorld)
                if (o.matrixAutoUpdate) {
                  this.staticAnimatedMeshes.push({ mesh: o, box })
                } else {
                  this.staticDecalMeshes.push({ mesh: o, box })
                }
              }
            }
          }
        }
      }
      for (let i = 0; i < o.children.length; i++) walk(o.children[i])
    }
    walk(this.sector.root)

    // Build 2D XZ uniform spatial grid (2.0m CSR cells) over frozen static sector triangles + overlays!
    const nMeshes = this.staticDecalMeshes.length
    this.decalMeshVis = new Uint8Array(nMeshes)
    this.decalMeshVisStamp = new Uint32Array(nMeshes)
    let rawTriCap = 0
    let gMinX = Infinity
    let gMinZ = Infinity
    let gMaxX = -Infinity
    let gMaxZ = -Infinity
    for (let mi = 0; mi < nMeshes; mi++) {
      const entry = this.staticDecalMeshes[mi]
      const geo = entry.mesh.geometry
      const idx = geo.index
      rawTriCap += idx ? Math.floor(idx.count / 3) : Math.floor(geo.attributes.position.count / 3)
      if (entry.box.min.x < gMinX) gMinX = entry.box.min.x
      if (entry.box.min.z < gMinZ) gMinZ = entry.box.min.z
      if (entry.box.max.x > gMaxX) gMaxX = entry.box.max.x
      if (entry.box.max.z > gMaxZ) gMaxZ = entry.box.max.z
    }
    for (let oi = 0; oi < this.staticOverlayQuads.length; oi++) {
      const ov = this.staticOverlayQuads[oi]
      if (ov.minX < gMinX) gMinX = ov.minX
      if (ov.minZ < gMinZ) gMinZ = ov.minZ
      if (ov.maxX > gMaxX) gMaxX = ov.maxX
      if (ov.maxZ > gMaxZ) gMaxZ = ov.maxZ
    }
    if (rawTriCap <= 0 || !Number.isFinite(gMinX)) return

    const pad = 0.1
    const cellSize = 2.0
    const invCell = 1 / cellSize
    gMinX -= pad
    gMinZ -= pad
    gMaxX += pad
    gMaxZ += pad
    const cols = Math.max(1, Math.ceil((gMaxX - gMinX) * invCell))
    const rows = Math.max(1, Math.ceil((gMaxZ - gMinZ) * invCell))
    const numCells = cols * rows

    const verts = new Float32Array(rawTriCap * 9)
    const norms = new Float32Array(rawTriCap * 3)
    const minYs = new Float32Array(rawTriCap)
    const maxYs = new Float32Array(rawTriCap)
    const meshIdxs = new Uint16Array(rawTriCap)
    const triCellBounds = new Int32Array(rawTriCap * 4)
    const cellCounts = new Int32Array(numCells)

    const a = new V()
    const b = new V()
    const c = new V()
    const e1 = new V()
    const e2 = new V()
    const n = new V()
    let triCount = 0

    for (let mi = 0; mi < nMeshes; mi++) {
      const mesh = this.staticDecalMeshes[mi].mesh
      const geo = mesh.geometry
      const pos = geo.attributes.position
      const index = geo.index
      const tc = index ? Math.floor(index.count / 3) : Math.floor(pos.count / 3)
      const matW = mesh.matrixWorld
      const flip = matW.determinant() < 0
      for (let t = 0; t < tc; t++) {
        const i0 = index ? index.getX(t * 3) : t * 3
        const i1 = index ? index.getX(t * 3 + (flip ? 2 : 1)) : t * 3 + (flip ? 2 : 1)
        const i2 = index ? index.getX(t * 3 + (flip ? 1 : 2)) : t * 3 + (flip ? 1 : 2)
        a.fromBufferAttribute(pos, i0).applyMatrix4(matW)
        b.fromBufferAttribute(pos, i1).applyMatrix4(matW)
        c.fromBufferAttribute(pos, i2).applyMatrix4(matW)
        e1.subVectors(b, a)
        e2.subVectors(c, a)
        n.crossVectors(e1, e2)
        const nLen = n.length()
        if (nLen < 1e-6) continue
        n.divideScalar(nLen)

        const ti = triCount++
        const vOff = ti * 9
        verts[vOff] = a.x
        verts[vOff + 1] = a.y
        verts[vOff + 2] = a.z
        verts[vOff + 3] = b.x
        verts[vOff + 4] = b.y
        verts[vOff + 5] = b.z
        verts[vOff + 6] = c.x
        verts[vOff + 7] = c.y
        verts[vOff + 8] = c.z
        const nOff = ti * 3
        norms[nOff] = n.x
        norms[nOff + 1] = n.y
        norms[nOff + 2] = n.z
        minYs[ti] = Math.min(a.y, b.y, c.y)
        maxYs[ti] = Math.max(a.y, b.y, c.y)
        meshIdxs[ti] = mi

        const tMinX = Math.min(a.x, b.x, c.x)
        const tMaxX = Math.max(a.x, b.x, c.x)
        const tMinZ = Math.min(a.z, b.z, c.z)
        const tMaxZ = Math.max(a.z, b.z, c.z)
        const cx0 = Math.max(0, Math.min(cols - 1, Math.floor((tMinX - gMinX) * invCell)))
        const cx1 = Math.max(0, Math.min(cols - 1, Math.floor((tMaxX - gMinX) * invCell)))
        const cz0 = Math.max(0, Math.min(rows - 1, Math.floor((tMinZ - gMinZ) * invCell)))
        const cz1 = Math.max(0, Math.min(rows - 1, Math.floor((tMaxZ - gMinZ) * invCell)))
        const bOff = ti * 4
        triCellBounds[bOff] = cx0
        triCellBounds[bOff + 1] = cx1
        triCellBounds[bOff + 2] = cz0
        triCellBounds[bOff + 3] = cz1
        for (let cz = cz0; cz <= cz1; cz++) {
          const rowOff = cz * cols
          for (let cx = cx0; cx <= cx1; cx++) cellCounts[rowOff + cx]++
        }
      }
    }

    const offsets = new Int32Array(numCells + 1)
    let totalRefs = 0
    for (let i = 0; i < numCells; i++) {
      offsets[i] = totalRefs
      totalRefs += cellCounts[i]
    }
    offsets[numCells] = totalRefs
    const cellTris = new Int32Array(totalRefs)
    const cursor = offsets.slice(0, numCells)
    for (let ti = 0; ti < triCount; ti++) {
      const bOff = ti * 4
      const cx0 = triCellBounds[bOff]
      const cx1 = triCellBounds[bOff + 1]
      const cz0 = triCellBounds[bOff + 2]
      const cz1 = triCellBounds[bOff + 3]
      for (let cz = cz0; cz <= cz1; cz++) {
        const rowOff = cz * cols
        for (let cx = cx0; cx <= cx1; cx++) {
          cellTris[cursor[rowOff + cx]++] = ti
        }
      }
    }

    // Matching 2D XZ spatial index for staticOverlayQuads
    const ovCount = this.staticOverlayQuads.length
    const ovCellCounts = new Int32Array(numCells)
    const ovBounds = new Int32Array(ovCount * 4)
    for (let oi = 0; oi < ovCount; oi++) {
      const ov = this.staticOverlayQuads[oi]
      const cx0 = Math.max(0, Math.min(cols - 1, Math.floor((ov.minX - gMinX) * invCell)))
      const cx1 = Math.max(0, Math.min(cols - 1, Math.floor((ov.maxX - gMinX) * invCell)))
      const cz0 = Math.max(0, Math.min(rows - 1, Math.floor((ov.minZ - gMinZ) * invCell)))
      const cz1 = Math.max(0, Math.min(rows - 1, Math.floor((ov.maxZ - gMinZ) * invCell)))
      const bOff = oi * 4
      ovBounds[bOff] = cx0
      ovBounds[bOff + 1] = cx1
      ovBounds[bOff + 2] = cz0
      ovBounds[bOff + 3] = cz1
      for (let cz = cz0; cz <= cz1; cz++) {
        const rowOff = cz * cols
        for (let cx = cx0; cx <= cx1; cx++) ovCellCounts[rowOff + cx]++
      }
    }
    const ovOffsets = new Int32Array(numCells + 1)
    let ovTotal = 0
    for (let i = 0; i < numCells; i++) {
      ovOffsets[i] = ovTotal
      ovTotal += ovCellCounts[i]
    }
    ovOffsets[numCells] = ovTotal
    const ovIndices = new Int32Array(ovTotal)
    const ovCursor = ovOffsets.slice(0, numCells)
    for (let oi = 0; oi < ovCount; oi++) {
      const bOff = oi * 4
      const cx0 = ovBounds[bOff]
      const cx1 = ovBounds[bOff + 1]
      const cz0 = ovBounds[bOff + 2]
      const cz1 = ovBounds[bOff + 3]
      for (let cz = cz0; cz <= cz1; cz++) {
        const rowOff = cz * cols
        for (let cx = cx0; cx <= cx1; cx++) {
          ovIndices[ovCursor[rowOff + cx]++] = oi
        }
      }
    }

    this.decalGridMinX = gMinX
    this.decalGridMinZ = gMinZ
    this.decalGridMaxX = gMaxX
    this.decalGridMaxZ = gMaxZ
    this.decalGridCols = cols
    this.decalGridRows = rows
    this.decalGridInvCell = invCell
    this.decalTriVerts = verts
    this.decalTriNorms = norms
    this.decalTriMinY = minYs
    this.decalTriMaxY = maxYs
    this.decalTriMeshIdx = meshIdxs
    this.decalTriCount = triCount
    this.decalCellOffsets = offsets
    this.decalCellTris = cellTris
    this.decalTriStamp = new Uint32Array(triCount)
    this.decalTriGen = 0
    this.decalOvOffsets = ovOffsets
    this.decalOvIndices = ovIndices
    this.decalOvStamp = new Uint32Array(ovCount)
    this.decalOvGen = 0
  }

  private probeVisualRay(origin: Vec, dir: Vec, maxDist: number, includeDynamic = true): DecalRayHit | null {
    const rayDir = this.decalScratchRayDir.copy(dir)
    const dLen = rayDir.length()
    if (dLen < 1e-6) return null
    rayDir.divideScalar(dLen)

    const rc = this.decalRaycaster
    rc.ray.origin.copy(origin)
    rc.ray.direction.copy(rayDir)
    rc.near = 0.001
    rc.far = maxDist

    let bestDist = maxDist + 1
    let hasBest = false
    let bestPx = 0
    let bestPy = 0
    let bestPz = 0
    let bestNx = 0
    let bestNy = 1
    let bestNz = 0
    let bestSurf: SurfaceType = 'concrete'
    let bestParent: T.Object3D | undefined
    let bestIsStatic = false

    const hitNorm = this.decalScratchHitNorm
    const ox = origin.x
    const oy = origin.y
    const oz = origin.z
    const dx = rayDir.x
    const dy = rayDir.y
    const dz = rayDir.z

    // 1a. Spatially indexed frozen static sector architecture (2D Amanatides-Woo DDA + Möller-Trumbore!)
    const cols = this.decalGridCols
    const rows = this.decalGridRows
    if (cols > 0 && rows > 0 && this.decalTriCount > 0) {
      const gMinX = this.decalGridMinX
      const gMinZ = this.decalGridMinZ
      const gMaxX = this.decalGridMaxX
      const gMaxZ = this.decalGridMaxZ
      const invCell = this.decalGridInvCell
      const cellSize = 1 / invCell

      // Clip ray against grid XZ slab [0.001, maxDist]
      let tEnter = 0.001
      let tExit = maxDist
      let slabOk = true
      if (Math.abs(dx) < 1e-8) {
        if (ox < gMinX || ox > gMaxX) slabOk = false
      } else {
        const invDx = 1 / dx
        let tx0 = (gMinX - ox) * invDx
        let tx1 = (gMaxX - ox) * invDx
        if (tx0 > tx1) {
          const tmp = tx0
          tx0 = tx1
          tx1 = tmp
        }
        if (tx0 > tEnter) tEnter = tx0
        if (tx1 < tExit) tExit = tx1
        if (tEnter > tExit) slabOk = false
      }
      if (slabOk) {
        if (Math.abs(dz) < 1e-8) {
          if (oz < gMinZ || oz > gMaxZ) slabOk = false
        } else {
          const invDz = 1 / dz
          let tz0 = (gMinZ - oz) * invDz
          let tz1 = (gMaxZ - oz) * invDz
          if (tz0 > tz1) {
            const tmp = tz0
            tz0 = tz1
            tz1 = tmp
          }
          if (tz0 > tEnter) tEnter = tz0
          if (tz1 < tExit) tExit = tz1
          if (tEnter > tExit) slabOk = false
        }
      }

      if (slabOk) {
        const meshVis = this.decalMeshVis
        const meshVisStamp = this.decalMeshVisStamp
        const gen = this.nextDecalTriGen()
        const stamp = this.decalTriStamp
        const offsets = this.decalCellOffsets
        const cellTris = this.decalCellTris
        const verts = this.decalTriVerts
        const norms = this.decalTriNorms
        const minYs = this.decalTriMinY
        const maxYs = this.decalTriMaxY
        const meshIdxs = this.decalTriMeshIdx

        const yEnter = oy + dy * tEnter
        const yExit = oy + dy * tExit
        const rayMinY = Math.min(yEnter, yExit) - 0.01
        const rayMaxY = Math.max(yEnter, yExit) + 0.01

        const testCell = (cellIdx: number) => {
          const start = offsets[cellIdx]
          const end = offsets[cellIdx + 1]
          for (let k = start; k < end; k++) {
            const ti = cellTris[k]
            if (stamp[ti] === gen) continue
            stamp[ti] = gen
            const mi = meshIdxs[ti]
            if (meshVisStamp[mi] !== gen) {
              meshVisStamp[mi] = gen
              meshVis[mi] = this.isObjectVisible(this.staticDecalMeshes[mi].mesh) ? 1 : 0
            }
            if (!meshVis[mi]) continue
            if (maxYs[ti] < rayMinY || minYs[ti] > rayMaxY) continue
            const nOff = ti * 3
            const nx = norms[nOff]
            const ny = norms[nOff + 1]
            const nz = norms[nOff + 2]
            if (nx * dx + ny * dy + nz * dz >= -0.02) continue

            const vOff = ti * 9
            const v0x = verts[vOff]
            const v0y = verts[vOff + 1]
            const v0z = verts[vOff + 2]
            const e1x = verts[vOff + 3] - v0x
            const e1y = verts[vOff + 4] - v0y
            const e1z = verts[vOff + 5] - v0z
            const e2x = verts[vOff + 6] - v0x
            const e2y = verts[vOff + 7] - v0y
            const e2z = verts[vOff + 8] - v0z

            const px = dy * e2z - dz * e2y
            const py = dz * e2x - dx * e2z
            const pz = dx * e2y - dy * e2x
            const det = e1x * px + e1y * py + e1z * pz
            if (det <= 1e-10) continue
            const invDet = 1 / det

            const tx = ox - v0x
            const ty = oy - v0y
            const tz = oz - v0z
            const u = (tx * px + ty * py + tz * pz) * invDet
            if (u < -1e-6 || u > 1 + 1e-6) continue

            const qx = ty * e1z - tz * e1y
            const qy = tz * e1x - tx * e1z
            const qz = tx * e1y - ty * e1x
            const v = (dx * qx + dy * qy + dz * qz) * invDet
            if (v < -1e-6 || u + v > 1 + 1e-6) continue

            const t = (e2x * qx + e2y * qy + e2z * qz) * invDet
            if (t < 0.001 || t >= bestDist) continue
            const hx = ox + dx * t
            const hy = oy + dy * t
            const hz = oz + dz * t
            if (hy > -0.005 && this.destruction.isPointCarved(hx, hy, hz, 0.02)) continue
            bestDist = t
            hasBest = true
            bestPx = hx
            bestPy = hy
            bestPz = hz
            bestNx = nx
            bestNy = ny
            bestNz = nz
            bestParent = undefined
            bestIsStatic = true
          }
        }

        const startX = ox + dx * tEnter
        const startZ = oz + dz * tEnter
        let cx = Math.max(0, Math.min(cols - 1, Math.floor((startX - gMinX) * invCell)))
        let cz = Math.max(0, Math.min(rows - 1, Math.floor((startZ - gMinZ) * invCell)))

        if (Math.abs(dx) < 1e-8 && Math.abs(dz) < 1e-8) {
          testCell(cz * cols + cx)
        } else {
          const stepX = dx > 1e-8 ? 1 : dx < -1e-8 ? -1 : 0
          const stepZ = dz > 1e-8 ? 1 : dz < -1e-8 ? -1 : 0
          const tDeltaX = stepX !== 0 ? Math.abs(cellSize / dx) : Infinity
          const tDeltaZ = stepZ !== 0 ? Math.abs(cellSize / dz) : Infinity
          let tMaxX =
            stepX > 0
              ? tEnter + (gMinX + (cx + 1) * cellSize - startX) / dx
              : stepX < 0
                ? tEnter + (gMinX + cx * cellSize - startX) / dx
                : Infinity
          let tMaxZ =
            stepZ > 0
              ? tEnter + (gMinZ + (cz + 1) * cellSize - startZ) / dz
              : stepZ < 0
                ? tEnter + (gMinZ + cz * cellSize - startZ) / dz
                : Infinity

          let maxSteps = cols + rows + 2
          while (maxSteps-- > 0) {
            testCell(cz * cols + cx)
            const tNext = tMaxX < tMaxZ ? tMaxX : tMaxZ
            if (tNext > tExit || tNext >= bestDist) break
            if (tMaxX < tMaxZ) {
              cx += stepX
              if (cx < 0 || cx >= cols) break
              tMaxX += tDeltaX
            } else {
              cz += stepZ
              if (cz < 0 || cz >= rows) break
              tMaxZ += tDeltaZ
            }
          }
        }
      }
    }

    // 1b. Non-frozen animated static meshes (e.g., Vault rotating radar dishes — 0 to 2 meshes)
    if (this.staticAnimatedMeshes.length > 0) {
      const animCands = this.decalStaticCands
      animCands.length = 0
      for (let i = 0; i < this.staticAnimatedMeshes.length; i++) {
        const entry = this.staticAnimatedMeshes[i]
        if (!rc.ray.intersectsBox(entry.box)) continue
        if (!this.isObjectVisible(entry.mesh)) continue
        animCands.push(entry.mesh)
      }
      if (animCands.length > 0) {
        const hits = rc.intersectObjects(animCands, false)
        for (let i = 0; i < hits.length; i++) {
          const h = hits[i]
          if (h.distance >= bestDist || !h.face) continue
          if (h.point.y > -0.005 && this.destruction.isPointCarved(h.point.x, h.point.y, h.point.z, 0.02)) {
            continue
          }
          hitNorm.copy(h.face.normal).transformDirection(h.object.matrixWorld).normalize()
          if (hitNorm.dot(rayDir) >= -0.02) continue
          bestDist = h.distance
          hasBest = true
          bestPx = h.point.x
          bestPy = h.point.y
          bestPz = h.point.z
          bestNx = hitNorm.x
          bestNy = hitNorm.y
          bestNz = hitNorm.z
          bestParent = undefined
          bestIsStatic = true
          break
        }
      }
      animCands.length = 0
    }

    // 2. Pre-indexed stationary destructible Jersey barriers & intact/cracked observation glass panes
    if (this.destructibles && this.destructibles.root.visible) {
      const closestPt = this.decalScratchClosest
      for (let i = 0; i < this.destructibles.barriers.length; i++) {
        const seg = this.destructibles.barriers[i]
        const stageGrp = seg.stages[seg.stage]
        if (!seg.segGroup.visible || !stageGrp || !stageGrp.visible) continue
        rc.ray.closestPointToPoint(seg.worldCenter, closestPt)
        if (closestPt.distanceToSquared(seg.worldCenter) > 1.75 * 1.75) continue
        const cached = this.barrierDecalCache[i]?.[seg.stage]
        const bMeshes = cached?.shadowMeshes
        if (!bMeshes || bMeshes.length === 0) continue
        const hits = rc.intersectObjects(bMeshes, false)
        for (let k = 0; k < hits.length; k++) {
          const h = hits[k]
          if (h.distance >= bestDist || !h.face) continue
          hitNorm.copy(h.face.normal).transformDirection(h.object.matrixWorld).normalize()
          if (hitNorm.dot(rayDir) >= -0.02) continue
          bestDist = h.distance
          hasBest = true
          bestPx = h.point.x
          bestPy = h.point.y
          bestPz = h.point.z
          bestNx = hitNorm.x
          bestNy = hitNorm.y
          bestNz = hitNorm.z
          bestSurf = 'concrete'
          bestParent = stageGrp
          bestIsStatic = false
          break
        }
      }
      for (let i = 0; i < this.destructibles.glassPanes.length; i++) {
        const pane = this.destructibles.glassPanes[i]
        if (pane.stage >= 2 || !pane.paneGroup.visible) continue
        const grp = pane.stage === 0 ? pane.intact : pane.cracked
        if (!grp.visible) continue
        const r = Math.max(pane.width, pane.height) * 0.78 + 0.35
        rc.ray.closestPointToPoint(pane.worldCenter, closestPt)
        if (closestPt.distanceToSquared(pane.worldCenter) > r * r) continue
        const cached = this.glassDecalCache[i]
        const gMeshes = cached ? (pane.stage === 0 ? cached.intactMeshes : cached.crackedMeshes) : null
        if (!gMeshes || gMeshes.length === 0) continue
        const hits = rc.intersectObjects(gMeshes, false)
        for (let k = 0; k < hits.length; k++) {
          const h = hits[k]
          if (h.distance >= bestDist || !h.face) continue
          hitNorm.copy(h.face.normal).transformDirection(h.object.matrixWorld).normalize()
          if (hitNorm.dot(rayDir) >= -0.02) continue
          bestDist = h.distance
          hasBest = true
          bestPx = h.point.x
          bestPy = h.point.y
          bestPz = h.point.z
          bestNx = hitNorm.x
          bestNy = hitNorm.y
          bestNz = hitNorm.z
          bestSurf = 'metal'
          bestParent = grp
          bestIsStatic = false
          break
        }
      }
    }

    // 3. Dynamic supply crates & pressurized fuel barrels (using pre-cached stageMeshes!)
    if (includeDynamic && this.props.length > 0) {
      const closestPt = this.decalScratchClosest
      const pPos = this.decalScratchPos
      const pQuat = this.decalScratchQuat
      const invQuat = this.decalScratchInvQuat
      const localN = this.decalScratchLocalN
      const localPt = this.decalScratchLocalPt
      for (let i = 0; i < this.props.length; i++) {
        const p = this.props[i]
        if (p.destroyed || p.streamDisabled) continue
        if (p.sleepSynced && p.body.isSleeping()) {
          pPos.copy(p.curPos)
        } else {
          const tr = p.body.translation()
          pPos.set(tr.x, tr.y, tr.z)
        }
        rc.ray.closestPointToPoint(pPos, closestPt)
        if (closestPt.distanceToSquared(pPos) > 1.3 * 1.3) continue
        const stageObj = p.model.children[p.stage]
        const stageMeshes = p.stageMeshes[p.stage]
        if (!stageObj || !stageObj.visible || !stageMeshes || stageMeshes.length === 0) continue
        if (p.sleepSynced && p.body.isSleeping()) {
          pQuat.copy(p.curQuat)
        } else {
          const rot = p.body.rotation()
          pQuat.set(rot.x, rot.y, rot.z, rot.w)
          p.model.position.copy(pPos)
          p.model.quaternion.copy(pQuat)
          p.model.updateWorldMatrix(false, false)
          stageObj.updateWorldMatrix(false, true)
        }
        const hits = rc.intersectObjects(stageMeshes, false)
        for (let k = 0; k < hits.length; k++) {
          const h = hits[k]
          if (h.distance >= bestDist || !h.face) continue
          hitNorm.copy(h.face.normal).transformDirection(h.object.matrixWorld).normalize()
          if (hitNorm.dot(rayDir) >= -0.02) continue
          // Snap supply crate bevel/slat hits to dominant cube face normal so decals project squarely across ribs & corner posts!
          invQuat.copy(pQuat).invert()
          localN.copy(hitNorm).applyQuaternion(invQuat)
          if (!p.isBarrel) {
            const ax = Math.abs(localN.x),
              ay = Math.abs(localN.y),
              az = Math.abs(localN.z)
            if (ax >= ay && ax >= az) localN.set(Math.sign(localN.x) || 1, 0, 0)
            else if (ay >= ax && ay >= az) localN.set(0, Math.sign(localN.y) || 1, 0)
            else localN.set(0, 0, Math.sign(localN.z) || 1)
            hitNorm.copy(localN).applyQuaternion(pQuat).normalize()
          } else if (Math.abs(localN.y) < 0.7) {
            // Smooth radial normal for cylindrical fuel drums
            localPt.copy(h.point).sub(pPos).applyQuaternion(invQuat)
            const rad = Math.hypot(localPt.x, localPt.z)
            if (rad > 1e-4) {
              localN.set(localPt.x / rad, 0, localPt.z / rad)
              hitNorm.copy(localN).applyQuaternion(pQuat).normalize()
            }
          }
          bestDist = h.distance
          hasBest = true
          bestPx = h.point.x
          bestPy = h.point.y
          bestPz = h.point.z
          bestNx = hitNorm.x
          bestNy = hitNorm.y
          bestNz = hitNorm.z
          bestSurf = 'metal'
          bestParent = p.model
          bestIsStatic = false
          break
        }
      }
    }

    if (hasBest) {
      // 1c. Sector 06 live terrain occlusion: terrain chunks are excluded from the JS decal index,
      // so check whether live Rapier heightfields occlude a visual hit before returning.
      // (When `!hasBest`, execution falls straight through to `probeStaticRay` below — a single
      // Rapier cast covering terrain heightfields, pending chunks, AND InstancedMesh scatter boulders!)
      if (this.sector.openWorld && bestDist > 0.025) {
        const terrHit = this.rayStaticWorld(origin, rayDir, bestDist - 0.02, this.onlyTerrainHandle)
        if (terrHit) {
          const terrToi = terrHit.timeOfImpact
          if (
            terrToi >= 0.001 &&
            terrHit.normal.x * dx + terrHit.normal.y * dy + terrHit.normal.z * dz < -0.02
          ) {
            // Sector 06 terrain chunks carry `noCarve = true` and deform/cutout directly in Rapier,
            // so every `onlyTerrainHandle` hit is guaranteed solid live terrain (never CSG-carved!).
            const tPt = new V(ox + dx * terrToi, oy + dy * terrToi, oz + dz * terrToi)
            const tNorm = vec(terrHit.normal)
            return {
              point: tPt,
              normal: tNorm,
              surface: this.surfaceAt(tPt, tNorm),
              isVisual: false,
            }
          }
        }
      }
      const bestPt = new V(bestPx, bestPy, bestPz)
      const bestNormal = new V(bestNx, bestNy, bestNz)
      let overlayLift = 0
      // Stabilize curved trim/locking-rod/corrugation-bevel hits against macro Rapier wall normal while keeping the visual outer hit point!
      if (bestIsStatic) {
        bestSurf = this.surfaceAt(bestPt, bestNormal)
        const rapHit = this.rayStaticWorld(origin, rayDir, Math.min(maxDist, bestDist + 0.34))
        if (rapHit) {
          const rapNorm = hitNorm.set(rapHit.normal.x, rapHit.normal.y, rapHit.normal.z)
          if (
            Math.abs(rapHit.timeOfImpact - bestDist) <= 0.28 &&
            Math.abs(rapNorm.y) < 0.7 &&
            rapNorm.dot(bestNormal) > 0.35
          ) {
            bestNormal.copy(rapNorm)
          }
        }
        // Query ONLY the 1-4 2D overlay grid cells around bestPt (O(1) instead of scanning all sector overlays!)
        const pad = 0.03
        if (this.staticOverlayQuads.length > 0 && cols > 0 && rows > 0) {
          const invCell = this.decalGridInvCell
          const cx0 = Math.max(
            0,
            Math.min(cols - 1, Math.floor((bestPx - pad - this.decalGridMinX) * invCell)),
          )
          const cx1 = Math.max(
            0,
            Math.min(cols - 1, Math.floor((bestPx + pad - this.decalGridMinX) * invCell)),
          )
          const cz0 = Math.max(
            0,
            Math.min(rows - 1, Math.floor((bestPz - pad - this.decalGridMinZ) * invCell)),
          )
          const cz1 = Math.max(
            0,
            Math.min(rows - 1, Math.floor((bestPz + pad - this.decalGridMinZ) * invCell)),
          )
          const ovGen = this.nextDecalOvGen()
          const ovStamp = this.decalOvStamp
          const ovOffsets = this.decalOvOffsets
          const ovIndices = this.decalOvIndices
          for (let cz = cz0; cz <= cz1; cz++) {
            const rowOff = cz * cols
            for (let cx = cx0; cx <= cx1; cx++) {
              const cellIdx = rowOff + cx
              const start = ovOffsets[cellIdx]
              const end = ovOffsets[cellIdx + 1]
              for (let k = start; k < end; k++) {
                const oi = ovIndices[k]
                if (ovStamp[oi] === ovGen) continue
                ovStamp[oi] = ovGen
                const ov = this.staticOverlayQuads[oi]
                if (
                  bestPx < ov.minX - pad ||
                  bestPx > ov.maxX + pad ||
                  bestPy < ov.minY - pad ||
                  bestPy > ov.maxY + pad ||
                  bestPz < ov.minZ - pad ||
                  bestPz > ov.maxZ + pad
                ) {
                  continue
                }
                if (bestNormal.x * ov.nx + bestNormal.y * ov.ny + bestNormal.z * ov.nz < 0.9) continue
                const gap = ov.planeD - (bestPx * ov.nx + bestPy * ov.ny + bestPz * ov.nz)
                if (gap > -0.002 && gap <= 0.03 && gap > overlayLift) overlayLift = gap
              }
            }
          }
        }
      }
      return {
        point: bestPt,
        normal: bestNormal,
        surface: bestSurf,
        dynamicParent: bestParent,
        isVisual: true,
        overlayLift,
      }
    }

    // Fallback to Rapier static collider (e.g., desert ground plane outside sector.root or blast crater heightfield)
    const fallback = this.probeStaticRay(origin, rayDir, maxDist)
    if (
      fallback &&
      !(this.sector.openWorld && this.lastStaticHitWasTerrain) &&
      fallback.point.y > -0.005 &&
      this.destruction.isPointCarved(fallback.point.x, fallback.point.y, fallback.point.z, 0.02)
    ) {
      return null
    }
    return fallback ? { ...fallback, isVisual: false } : null
  }

  private collectDecalReceivers(worldBox: T.Box3, includeDynamic = true): DecalReceiver[] {
    const out: DecalReceiver[] = []

    // 1. Spatially indexed static sector architecture + any overlapping animated static meshes
    const animMeshes: T.Mesh[] = []
    for (let i = 0; i < this.staticAnimatedMeshes.length; i++) {
      const entry = this.staticAnimatedMeshes[i]
      if (!entry.box.intersectsBox(worldBox)) continue
      if (!this.isObjectVisible(entry.mesh)) continue
      animMeshes.push(entry.mesh)
    }
    const hasFrozenOverlap =
      this.decalTriCount > 0 &&
      worldBox.max.x >= this.decalGridMinX &&
      worldBox.min.x <= this.decalGridMaxX &&
      worldBox.max.z >= this.decalGridMinZ &&
      worldBox.min.z <= this.decalGridMaxZ
    if (hasFrozenOverlap || animMeshes.length > 0) {
      const qOverlays = this.decalQueryOverlays
      qOverlays.length = 0
      const cols = this.decalGridCols
      const rows = this.decalGridRows
      if (this.staticOverlayQuads.length > 0 && cols > 0 && rows > 0) {
        const pad = 0.035
        const invCell = this.decalGridInvCell
        const cx0 = Math.max(
          0,
          Math.min(cols - 1, Math.floor((worldBox.min.x - pad - this.decalGridMinX) * invCell)),
        )
        const cx1 = Math.max(
          0,
          Math.min(cols - 1, Math.floor((worldBox.max.x + pad - this.decalGridMinX) * invCell)),
        )
        const cz0 = Math.max(
          0,
          Math.min(rows - 1, Math.floor((worldBox.min.z - pad - this.decalGridMinZ) * invCell)),
        )
        const cz1 = Math.max(
          0,
          Math.min(rows - 1, Math.floor((worldBox.max.z + pad - this.decalGridMinZ) * invCell)),
        )
        const ovGen = this.nextDecalOvGen()
        const ovStamp = this.decalOvStamp
        const ovOffsets = this.decalOvOffsets
        const ovIndices = this.decalOvIndices
        for (let cz = cz0; cz <= cz1; cz++) {
          const rowOff = cz * cols
          for (let cx = cx0; cx <= cx1; cx++) {
            const cellIdx = rowOff + cx
            const start = ovOffsets[cellIdx]
            const end = ovOffsets[cellIdx + 1]
            for (let k = start; k < end; k++) {
              const oi = ovIndices[k]
              if (ovStamp[oi] === ovGen) continue
              ovStamp[oi] = ovGen
              qOverlays.push(this.staticOverlayQuads[oi])
            }
          }
        }
      }
      out.push({
        meshes: animMeshes,
        staticTriangles: hasFrozenOverlap ? this.queryStaticDecalTriangles : undefined,
        overlays: qOverlays.length > 0 ? qOverlays : undefined,
      })
    }

    // 2. Pre-indexed stationary destructible Jersey barriers & intact glass panes overlapping the decal box
    if (this.destructibles && this.destructibles.root.visible) {
      const exp = this.decalScratchExpBox
      for (let i = 0; i < this.destructibles.barriers.length; i++) {
        const seg = this.destructibles.barriers[i]
        const stageGrp = seg.stages[seg.stage]
        if (!seg.segGroup.visible || !stageGrp || !stageGrp.visible) continue
        exp.copy(worldBox).expandByScalar(1.45)
        if (!exp.containsPoint(seg.worldCenter)) continue
        const cached = this.barrierDecalCache[i]?.[seg.stage]
        if (cached && cached.shadowMeshes.length > 0) {
          out.push({
            meshes: cached.shadowMeshes,
            overlays: cached.overlays.length > 0 ? cached.overlays : undefined,
            parent: stageGrp,
            surface: 'concrete',
          })
        }
      }
      for (let i = 0; i < this.destructibles.glassPanes.length; i++) {
        const pane = this.destructibles.glassPanes[i]
        if (pane.stage >= 2 || !pane.paneGroup.visible) continue
        const grp = pane.stage === 0 ? pane.intact : pane.cracked
        if (!grp.visible) continue
        exp.copy(worldBox).expandByScalar(Math.max(pane.width, pane.height) * 0.7 + 0.35)
        if (!exp.containsPoint(pane.worldCenter)) continue
        const cached = this.glassDecalCache[i]
        const gMeshes = cached ? (pane.stage === 0 ? cached.intactMeshes : cached.crackedMeshes) : null
        if (gMeshes && gMeshes.length > 0) {
          out.push({ meshes: gMeshes, parent: grp, surface: 'metal' })
        }
      }
    }

    // 3. Dynamic supply crates & pressurized fuel barrels overlapping the decal box (multi-crate stacks share seamless splatters!)
    if (includeDynamic && this.props.length > 0) {
      const exp = this.decalScratchExpBox.copy(worldBox).expandByScalar(0.95)
      const pPos = this.decalScratchPos
      for (let i = 0; i < this.props.length; i++) {
        const p = this.props[i]
        if (p.destroyed || p.streamDisabled) continue
        const sleeping = p.sleepSynced && p.body.isSleeping()
        if (sleeping) {
          pPos.copy(p.curPos)
        } else {
          const tr = p.body.translation()
          pPos.set(tr.x, tr.y, tr.z)
        }
        if (!exp.containsPoint(pPos)) continue
        const stageObj = p.model.children[p.stage]
        const stageMeshes = p.stageMeshes[p.stage]
        if (!stageObj || !stageObj.visible || !stageMeshes || stageMeshes.length === 0) continue
        if (!sleeping) {
          const rot = p.body.rotation()
          p.model.position.copy(pPos)
          p.model.quaternion.set(rot.x, rot.y, rot.z, rot.w)
          p.model.updateWorldMatrix(false, false)
          stageObj.updateWorldMatrix(false, true)
        }
        out.push({ meshes: stageMeshes, parent: p.model, surface: 'metal' })
      }
    }

    return out
  }

  private probeStaticRay(origin: Vec, dir: Vec, maxDist: number): BloodSurfaceInfo | null {
    this.lastStaticHitWasTerrain = false
    let hit = this.rayStaticWorld(origin, dir, maxDist)
    // Skip destructible barrier/glass/fixture proxy cuboids; probeVisualRay Step 2 handles their exact visual meshes.
    if (hit && this.destructibles?.isDestructibleHandle(hit.collider.handle)) {
      hit = this.rayStaticWorld(origin, dir, maxDist, this.skipDestructibleHandle)
    }
    if (!hit) return null
    this.lastStaticHitWasTerrain = !!this.sector?.openWorld?.terrain.isTerrainCollider(hit.collider.handle)
    const lenSq = dir.lengthSq()
    const scale = lenSq > 1e-12 ? hit.timeOfImpact / Math.sqrt(lenSq) : hit.timeOfImpact
    const pt = origin.clone().addScaledVector(dir, scale)
    const n = vec(hit.normal)
    return { point: pt, normal: n, surface: this.surfaceAt(pt, n) }
  }

  private probeStaticFloor(x: number, y: number, z: number, maxDist = 4.5): BloodSurfaceInfo | null {
    this._poolProbe.set(x, y, z)
    let hit = this.rayStaticWorld(this._poolProbe, this._downVec, maxDist)
    // Skip destructible barrier/glass/fixture proxy cuboids so flat floor pools & micro-spatters never float on broken rebar tips.
    if (hit && this.destructibles?.isDestructibleHandle(hit.collider.handle)) {
      hit = this.rayStaticWorld(this._poolProbe, this._downVec, maxDist, this.skipDestructibleHandle)
    }
    if (this.destruction.hasPendingFloorSync()) {
      const pending = this.destruction.probePendingFloor(x, y, z, maxDist)
      if (pending && (!hit || pending.toi < hit.timeOfImpact - 1e-3)) {
        const pt = new V(x, pending.y, z)
        const n = new V(pending.nx, pending.ny, pending.nz)
        return { point: pt, normal: n, surface: this.surfaceAt(pt, n) }
      }
    }
    if (!hit || hit.normal.y < 0.35) return null
    const pt = new V(x, y - hit.timeOfImpact, z)
    const n = vec(hit.normal)
    return { point: pt, normal: n, surface: this.surfaceAt(pt, n) }
  }

  private rayEnvironmentFiltered(pos: Vec, dir: Vec, len: number, skipHandles: Set<number>) {
    if (!this.prepareRay(pos, dir, len)) return null
    return this.castRayNormalFast(
      len,
      true,
      R.QueryFilterFlags.EXCLUDE_KINEMATIC,
      QUERY_NO_RAGDOLL,
      undefined,
      undefined,
      skipHandles.size > 0 ? (h) => !skipHandles.has(h) : undefined,
    )
  }

  private rayEnvironmentHit(pos: Vec, dir: Vec, len: number) {
    if (!this.prepareRay(pos, dir, len)) return null
    return this.castRayFast(len, true, R.QueryFilterFlags.EXCLUDE_KINEMATIC, QUERY_NO_RAGDOLL)
  }

  private collectTargets(): AnatomicalTarget[] {
    const out = this._targets
    out.length = 0
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (b.team === 'friendly' && b.anatomy.alive && !this.settings.friendlyFire) continue
      if (b.anatomy.disintegrating || b.anatomy.disintegrated) continue
      if ((b.anatomy.alive && !b.ai.extracted) || (!b.anatomy.alive && !b.corpseCleared)) out.push(b)
    }
    for (let i = 0; i < this.corpses.length; i++) {
      const c = this.corpses[i]
      if (!c.anatomy.disintegrating && !c.anatomy.disintegrated) out.push(c)
    }
    return out
  }

  private isTargetActive(t: AnatomicalTarget): boolean {
    if (!t.model.root.parent) return false
    if (t.anatomy.disintegrating || t.anatomy.disintegrated) return false
    if ('body' in t) {
      return (
        (t.anatomy.alive && !t.ai.extracted) ||
        (!t.anatomy.alive && !t.corpseCleared && !t.anatomy.frozenShattered)
      )
    }
    return !t.anatomy.frozenShattered
  }

  private syncTargetForRaycast(t: AnatomicalTarget) {
    if (this.matrixSynced.has(t)) return
    if (t.anatomy.alive && 'body' in t) {
      this.syncBotPose(t, this._syncPos.copy(t.body.translation()), true)
    } else if (t.ragdoll) {
      if (!t.ragdoll.sleepSynced) {
        t.ragdoll.syncToRig(t.model, 1, false, true)
        updateRigBoneMatrices(t.model)
        t.ragdoll.getCenter(t.corpsePos, true)
      }
    } else if (!t.anatomy.frozen) {
      updateRigBoneMatrices(t.model)
    }
    this.matrixSynced.add(t)
  }

  private aimDirection() {
    const dir = this.target.clone().sub(this.eye)
    return dir.lengthSq() > 1e-8 ? dir.normalize() : this.forward.clone()
  }

  look(p = vec(this.player.translation())) {
    const camera = this.camera
    if (this.redeployActive) {
      // Dramatic exterior Orbital Drop-Pod chase camera framing the 3D Aegis Mk-IV capsule & desert LZ below!
      const t = Math.min(1, this.redeployElapsed / Math.max(0.1, this.redeployDuration))
      const podCenter = new V(p.x, p.y + 0.55, p.z)
      const camBack = T.MathUtils.lerp(6.4, 4.6, t)
      const camUp = T.MathUtils.lerp(4.4, 2.6, t)
      const camSide = T.MathUtils.lerp(2.2, 1.1, t)
      const sinY = Math.sin(this.redeployYaw)
      const cosY = Math.cos(this.redeployYaw)
      camera.position.set(
        podCenter.x + sinY * camBack + cosY * camSide,
        podCenter.y + camUp,
        podCenter.z + cosY * camBack - sinY * camSide,
      )
      this.eye.copy(podCenter)
      camera.lookAt(podCenter.x, podCenter.y - T.MathUtils.lerp(4.5, 1.2, t), podCenter.z)
      camera.getWorldDirection(this.forward)
      if (this.shake > 0.004) {
        camera.rotation.z += Math.sin(this.time * 68) * this.shake * 0.022
        camera.rotation.x += Math.cos(this.time * 54) * this.shake * 0.011
      }
      camera.updateMatrixWorld()
      this.target.copy(this.redeployTarget)
      return
    }
    if (this.speeder.isRiding) {
      // Seated Aegis VX-Skiff camera (1P cockpit looking over sculpted fork + diegetic HUD, or 3P chase cam!)
      const spPos = this.speeder.root.position
      this.eye.set(spPos.x, spPos.y + 0.86, spPos.z)
      camera.rotation.set(this.pitch, this.yaw, -this.speeder.bank * 0.44, 'YXZ')
      camera.getWorldDirection(this.forward)
      camera.position.copy(this.eye)
      if (this.settings.third) {
        const arm = new V(0, 1.38, 5.1 + this.speeder.boostBlend * 0.85).applyQuaternion(camera.quaternion)
        const distance = arm.length()
        arm.normalize()
        const wall = this.world.castShape(
          this.eye,
          new T.Quaternion(),
          arm,
          this.geometry,
          0,
          distance,
          true,
          undefined,
          QUERY_NO_RAGDOLL,
          undefined,
          this.player,
        )
        camera.position.addScaledVector(arm, wall ? Math.max(0.8, wall.time_of_impact - 0.12) : distance)
      }
      if (this.shake > 0.004) {
        camera.rotation.z += Math.sin(this.time * 68) * this.shake * 0.018
        camera.rotation.x += Math.cos(this.time * 54) * this.shake * 0.009
      }
      camera.updateMatrixWorld()
      const hit = this.ray(camera.position, this.forward, 145)
      this.target.copy(camera.position).addScaledVector(this.forward, hit?.timeOfImpact ?? 145)
      return
    }
    const bob = this.motion * Math.sin(this.stride * 2) * 0.026 * (1 - this.crouch * 0.45)
    this.eye.copy(p)
    this.eye.y += T.MathUtils.lerp(STAND_EYE_OFFSET, CROUCH_EYE_OFFSET, this.crouch) + bob
    camera.rotation.set(
      this.pitch + this.kick * 0.012 * this.settings.recoil * this.archetype.recoilMult,
      this.yaw,
      0,
      'YXZ',
    )
    camera.getWorldDirection(this.forward)
    camera.position.copy(this.eye)
    if (this.settings.third) {
      const arm = new V(0.76, 0.48 - this.crouch * 0.14, this.aiming ? 1.44 : 3.32).applyQuaternion(
        camera.quaternion,
      )
      const distance = arm.length()
      arm.normalize()
      const wall = this.world.castShape(
        this.eye,
        new T.Quaternion(),
        arm,
        this.geometry,
        0,
        distance,
        true,
        undefined,
        QUERY_NO_RAGDOLL,
        undefined,
        this.player,
      )
      camera.position.addScaledVector(arm, wall ? Math.max(0, wall.time_of_impact - 0.04) : distance)
    }
    camera.updateMatrixWorld()
    const hit = this.ray(camera.position, this.forward, 145)
    this.target.copy(camera.position).addScaledVector(this.forward, hit?.timeOfImpact ?? 145)
    // Visual-only landing compression, subtle strafe banking, and micro impact shake AFTER aim target is computed!
    let camDirty = false
    if (this.landingDip > 0.001) {
      camera.position.y -= this.landingDip * 0.085
      camera.rotation.x -= this.landingDip * 0.022
      camDirty = true
    }
    if (!this.settings.third && this.motion > 0.05) {
      const sideVel = this.velocity.x * Math.cos(this.yaw) - this.velocity.z * Math.sin(this.yaw)
      camera.rotation.z = -T.MathUtils.clamp(sideVel * 0.0016, -0.014, 0.014) * (this.aiming ? 0.25 : 1)
      camDirty = true
    }
    if (this.shake > 0.004) {
      const s = this.shake
      camera.rotation.z += Math.sin(this.time * 68) * s * 0.022
      camera.rotation.x += Math.cos(this.time * 54) * s * 0.011
      camDirty = true
    }
    if (camDirty) camera.updateMatrixWorld()
  }

  private surfaceAt(pos: Vec, normal?: Vec, dynamicBody = false): SurfaceType {
    return this.sector.surfaceAt(pos, normal, dynamicBody)
  }

  private groundSurfaceAt(pos: Vec): SurfaceType {
    return this.sector.groundSurfaceAt(pos)
  }

  /** Visual line-of-sight check that sees through intact clear lab/office glass panes while respecting walls & barriers. */
  hasVisualLos(
    from: Vec,
    to: Vec,
    ignore = this.player,
    skipHandleA = -1,
    skipHandleB = -1,
  ): boolean {
    this._visCheckDir.copy(to).sub(from)
    const dist = this._visCheckDir.length()
    if (dist <= 1e-4) return true
    this._visCheckDir.divideScalar(dist)
    if (!this.prepareRay(from, this._visCheckDir, dist)) return false
    const useSkip = skipHandleA >= 0 || skipHandleB >= 0
    if (useSkip) {
      this._losSkipHandleA = skipHandleA
      this._losSkipHandleB = skipHandleB
    }
    const hit = this.castRayFast(
      dist,
      true,
      R.QueryFilterFlags.EXCLUDE_KINEMATIC,
      QUERY_NO_RAGDOLL,
      undefined,
      ignore,
      useSkip ? this.skipTurretSelfHandle : undefined,
    )
    if (!hit) return true
    if (
      !this.destructibles.hasActiveSeeThroughGlass() ||
      !this.destructibles.isSeeThroughGlassHandle(hit.collider.handle)
    ) {
      return false
    }
    const filtered = this.castRayFast(
      dist,
      true,
      R.QueryFilterFlags.EXCLUDE_KINEMATIC,
      QUERY_NO_RAGDOLL,
      undefined,
      ignore,
      useSkip ? this.skipTurretAndGlassHandle : this.skipSeeThroughGlassHandle,
    )
    return !filtered
  }

  /** Check if a target bot is visually visible from camera (sees through clear lab/office glass). */
  canSeeBotMarker(from: Vec, targetPos: Vec, botCollider: R.Collider): boolean {
    if (this.isObscuredBySmoke(from, targetPos)) return false
    this._visCheckDir.copy(targetPos).sub(from)
    const dist = this._visCheckDir.length()
    if (dist <= 1e-4) return true
    this._visCheckDir.divideScalar(dist)
    if (!this.prepareRay(from, this._visCheckDir, dist)) return false
    const hit = this.castRayFast(dist, true, undefined, QUERY_NO_RAGDOLL, undefined, this.player)
    if (!hit) return false
    if (hit.collider === botCollider) return true
    if (
      !this.destructibles.hasActiveSeeThroughGlass() ||
      !this.destructibles.isSeeThroughGlassHandle(hit.collider.handle)
    ) {
      return false
    }
    const filtered = this.castRayFast(
      dist,
      true,
      undefined,
      QUERY_NO_RAGDOLL,
      undefined,
      this.player,
      this.skipSeeThroughGlassHandle,
    )
    return filtered?.collider === botCollider
  }

  private refreshBotPositions(startIdx = 0) {
    const from = Math.max(0, Math.min(startIdx, this._botPositions.length, this._botAlives.length))
    this._botPositions.length = this.bots.length
    this._botAlives.length = this.bots.length
    for (let i = from; i < this.bots.length; i++) {
      const b = this.bots[i]
      let pos = this._botPositions[i]
      if (!pos) {
        pos = new V()
        this._botPositions[i] = pos
      }
      pos.copy(b.body.translation())
      this._botAlives[i] = b.anatomy.alive && !b.ai.extracted
    }
  }

  private buildMissionBotViews(useCachedPos = false): MissionBotView[] {
    this._missionBotViews.length = this.bots.length
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      const bp = useCachedPos && this._botPositions[i] ? this._botPositions[i] : b.body.translation()
      let view = this._missionBotViews[i]
      if (!view) {
        view = {
          index: i,
          team: b.team,
          pos: new V(bp.x, bp.y, bp.z),
          eye: new V(bp.x, bp.y + 0.52, bp.z),
          aimYaw: b.loc.aimYaw,
          alive: b.anatomy.alive && !b.ai.extracted,
          role: b.role,
          ai: b.ai,
          corpsePos: b.corpsePos,
        }
        this._missionBotViews[i] = view
      } else {
        view.index = i
        view.team = b.team
        view.pos.set(bp.x, bp.y, bp.z)
        view.eye.set(bp.x, bp.y + 0.52 - currentEyeDrop(b.loc, b.anatomy), bp.z)
        view.aimYaw = b.loc.aimYaw
        view.alive = b.anatomy.alive && !b.ai.extracted
        view.role = b.role
        view.ai = b.ai
        view.corpsePos = b.corpsePos
      }
    }
    return this._missionBotViews
  }

  private findNearbyTerminal(playerPos?: Vec): InteractiveTerminal | null {
    const terminals = this.sector?.terminals
    if (!terminals || !terminals.length) return null
    const p = playerPos ?? this.player.translation()
    const fwdX = -Math.sin(this.yaw)
    const fwdZ = -Math.cos(this.yaw)
    let best: InteractiveTerminal | null = null
    let bestDist = Infinity
    for (let i = 0; i < terminals.length; i++) {
      const t = terminals[i]
      // Reject out-of-range/out-of-cone terminals FIRST before any state or repair-quote queries (saves ~480 allocs/sec!)
      const dx = t.pos.x - p.x
      const dy = t.pos.y + 1.0 - p.y
      const dz = t.pos.z - p.z
      const maxDy = t.id === 'repair' ? 6.5 : 2.2
      if (Math.abs(dy) > maxDy) continue
      const dSq = dx * dx + dz * dz
      if (dSq > t.radius * t.radius) continue
      const dist = Math.sqrt(dSq)
      if (dist >= bestDist) continue
      if (dist > 1.85) {
        const dot = (dx * fwdX + dz * fwdZ) / dist
        if (dot < 0.25) continue
      }

      if (
        t.id === 'mainframe' &&
        (this.mission.uploadState === 'uploading' ||
          this.mission.uploadState === 'complete' ||
          this.mission.blueprintDestroyed ||
          this.sector.isBaseCratered?.())
      ) {
        continue
      }
      if (t.id === 'core') {
        if (this.territory.active && t.baseId) {
          const tb = this.territory.getBase(t.baseId)
          if (
            !tb ||
            tb.captureState === 'capturing' ||
            tb.status === 'captured' ||
            tb.status === 'contested' ||
            tb.coreDestroyed ||
            tb.cratered
          ) {
            continue
          }
        } else if (
          this.mission.captureState === 'capturing' ||
          this.mission.captureState === 'captured' ||
          this.mission.coreDestroyed ||
          this.sector.isBaseCratered?.()
        ) {
          continue
        }
      }
      if (t.id === 'resupply' && t.baseId && this.territory.active) {
        if (!this.territory.isBaseResupplyUnlocked(t.baseId)) continue
      }
      if (t.id === 'repair' && t.baseId && this.sector.openWorld) {
        const q = this.getBaseRepairQuote(t.baseId)
        if (!q || !q.needsRepair || q.blockedReason) continue
      }
      bestDist = dist
      best = t
    }
    // Also check dynamic Sector 06 Orbital Crucible Drops & Forward Rally Beacon!
    const owEvents = this.sector.openWorld?.events
    if (owEvents) {
      for (let i = 0; i < owEvents.crucibleDrops.length; i++) {
        const d = owEvents.crucibleDrops[i]
        if (!d.landed || d.claimed) continue
        const dist = Math.hypot(d.pos.x - p.x, d.pos.z - p.z)
        if (dist <= 4.4 && dist < bestDist && Math.abs(d.pos.y + 1.0 - p.y) <= 2.6) {
          bestDist = dist
          best = {
            id: 'crucible',
            poiId: d.id,
            pos: d.pos,
            radius: 4.4,
            label: `LINK ${d.label} TELEMETRY (+100 OM · OVERCHARGE)`,
          }
        }
      }
      if (owEvents.rallyBeacon) {
        const bp = owEvents.rallyBeacon.pos
        const dist = Math.hypot(bp.x - p.x, bp.z - p.z)
        if (dist <= 4.0 && dist < bestDist && Math.abs(bp.y + 1.0 - p.y) <= 2.6) {
          bestDist = dist
          best = {
            id: 'beacon',
            pos: bp,
            radius: 4.0,
            label: 'AEGIS RALLY BEACON · FIELD RESUPPLY',
          }
        }
      }
    }
    return best
  }

  interactTerminal(term?: InteractiveTerminal | null): boolean {
    const target = term ?? this.findNearbyTerminal()
    if (!target) return false
    if (target.id === 'dispatch') {
      if (this.onOpenLevelMenu) this.onOpenLevelMenu()
      else this.setMode('mission')
      return true
    }
    if (target.id === 'return') {
      if ((this.mode === 'airstrike' || this.isOpenWorldMode) && this.onOpenLevelMenu)
        this.onOpenLevelMenu()
      else this.setMode('sandbox')
      return true
    }
    if (target.id === 'crucible' && target.poiId && this.sector.openWorld) {
      const drop = this.sector.openWorld.events.claimCrucibleDrop(target.poiId, this.fx)
      if (!drop) return false
      this.territory.warSupplies += 100
      this.fx.audio.uiCue('objectiveDone')
      this.applyCrucibleOvercharge(drop.overcharge, drop.pos)
      this.scheduleOpenWorldAutoSave()
      return true
    }
    if (target.id === 'beacon' && this.sector.openWorld?.events.rallyBeacon) {
      this.health = 100
      this.armor = this.archetype.maxArmor
      this.focus = this.archetype.btMaxFocus
      this.modeMags = this.initModeMags()
      this.mags = this.initMags()
      this.grenadeInventory = buildGrenadeInventory(this.settings.grenadeSupply)
      this.reload = 0
      this.fx.audio.uiCue('objectiveDone')
      this.say('RALLY BEACON FIELD CACHE  /  AMMO, ARMOR & ORDNANCE RESUPPLIED', 2.2)
      return true
    }
    if (target.id === 'repair' && target.baseId && this.sector.openWorld) {
      return this.startBaseRepair(target.baseId)
    }
    if (target.id === 'resupply') {
      if (target.baseId && this.territory.active && !this.territory.isBaseResupplyUnlocked(target.baseId)) {
        return false
      }
      this.health = 100
      this.armor = this.archetype.maxArmor
      this.focus = this.archetype.btMaxFocus
      this.modeMags = this.initModeMags()
      this.mags = this.initMags()
      this.grenadeInventory = buildGrenadeInventory(this.settings.grenadeSupply)
      this.reload = 0
      this.fx.audio.uiCue('objectiveDone')
      if (target.baseId && this.sector.openWorld) {
        const q = this.getBaseRepairQuote(target.baseId)
        if (q && q.needsRepair && !q.blockedReason && this.territory.warSupplies >= q.cost) {
          this.startBaseRepair(target.baseId)
          return true
        }
      }
      this.say('AEGIS ARMORY  /  AMMO, ARMOR & ORDNANCE RESUPPLIED', 2.2)
      return true
    }
    if (target.id === 'core') {
      const views = this.buildMissionBotViews()
      if (this.territory.active && target.baseId) {
        const res = this.territory.startCapture(target.baseId, views, this.sector)
        if (res.blockedByDamage) {
          this.fx.audio.uiCue('spotted')
          this.say(`${res.base?.spec.name ?? 'BASE'} CORE DESTROYED  /  UNABLE TO CAPTURE`, 2.4)
          return true
        }
        if (res.started && res.base) {
          if (res.activateReserves) this.spawnTerritoryBaseReserves(res.base.spec.id)
          this.fx.audio.uiCue('uplinkStart')
          this.fx.audio.uiCue('alarm')
          this.say(
            `CAPTURING ${res.base.spec.name}  /  HOLD CORE (${Math.round(res.base.spec.captureDuration)}s) FOR +${res.base.spec.perkLabel}`,
            3.0,
          )
          return true
        }
        return false
      }
      const res = this.mission.startCapture(views, this.sector)
      if (res.blockedByDamage) {
        this.fx.audio.uiCue('spotted')
        this.say('COMMAND CORE DESTROYED  /  UNABLE TO CAPTURE PROTOTYPE', 2.4)
        return true
      }
      if (res.started) {
        if (res.activateReserves) this.spawnStrongholdReserves()
        this.fx.audio.uiCue('uplinkStart')
        this.fx.audio.uiCue('alarm')
        this.say('CORE OVERRIDE STARTED  /  HOLD COMMAND CITADEL (18s) AGAINST COUNTER-ATTACK', 3.0)
        return true
      }
    }
    if (target.id === 'mainframe') {
      const views = this.buildMissionBotViews()
      const res = this.mission.startUpload(views, this.sector)
      if (res.started) {
        this.fx.audio.uiCue('uplinkStart')
        this.fx.audio.uiCue('alarm')
        this.say(
          this.mission.kind === 'blueprint'
            ? 'BLUEPRINT DOWNLOAD STARTED  /  HOLD VAULT TETHER (12s)'
            : 'VIRUS UPLINK CONNECTED  /  HOLD CONTAINMENT LAB (12s)',
          2.8,
        )
        return true
      }
    }
    return false
  }

  private emitMissionNoise(origin: Vec, radius: number, escalateAlarm = true, useCachedPos = false) {
    if (!this.isMissionMode || !this.settings.hostile) return
    if (this.territory.active) {
      const tRes = this.territory.emitNoise(
        origin,
        radius,
        this.buildMissionBotViews(useCachedPos),
        this.sector,
        escalateAlarm,
      )
      for (const bid of tRes.spawnReservesBaseIds) this.spawnTerritoryBaseReserves(bid)
      if (tRes.alertedBaseIds.length > 0) {
        this.fx.audio.uiCue('alarm')
        const b = this.territory.getBase(tRes.alertedBaseIds[0])
        this.say(`${b?.spec.name ?? 'BASE'} UNDER ASSAULT  /  GARRISON MOBILIZING`, 2.4)
      }
      return
    }
    const alarmed = this.mission.emitNoise(
      origin,
      radius,
      this.buildMissionBotViews(useCachedPos),
      this.sector,
      escalateAlarm,
    )
    if (alarmed) {
      this.fx.audio.uiCue('alarm')
      this.say(
        this.mission.kind === 'stronghold'
          ? 'BASE UNDER ASSAULT  /  GARRISON MOBILIZING TO REPEL INVADERS'
          : 'GUNFIRE DETECTED  /  COMPOUND ALERTED',
        2.4,
      )
    }
  }

  say(msg: string, t = 1) {
    this.message = msg
    this.notice = t
  }

  private setHitFeedback(
    label: string,
    lethal: boolean,
    grace = false,
    kind: 'flesh' | 'armor' | 'critical' = lethal ? 'critical' : 'flesh',
  ) {
    this.hit = lethal ? 0.26 : 0.18
    this.lethal = lethal
    this.hitKind = kind
    this.hitGrace = grace
    this.hitCallout = label
    this.hitCalloutTimer = lethal ? 1.25 : 0.95
  }

  private syncHelmetVisuals(b: AnatomicalTarget) {
    if (!b.anatomy.headgearOn) {
      b.model.headgear.visible = false
      b.model.headgearDamaged.visible = false
      return
    }
    const cracked = b.spec.helmetMax > 0 && b.anatomy.helmetHp <= b.spec.helmetMax * 0.5
    b.model.headgear.visible = !cracked
    b.model.headgearDamaged.visible = cracked
  }

  private crumbleHelmet(b: AnatomicalTarget, point: Vec, dir: Vec, normal: Vec, thermal = false) {
    if (!b.anatomy.headgearOn) return
    const hasBallisticHelmet = b.spec.helmetMax > 0
    b.anatomy.headgearOn = false
    b.anatomy.helmetHp = 0
    b.model.headgear.visible = false
    b.model.headgearDamaged.visible = false
    if (!hasBallisticHelmet) return

    this.gore.crumbleHelmet(point, dir, normal, b.role, { full: true, thermal })
    if (thermal) {
      this.fx.burst(point, 0xff8c24, 24, 6.2)
      this.fx.phaserMelt(point)
    } else {
      this.fx.armorSpall(point, normal, 24, true)
      this.fx.smoke(
        point.clone().addScaledVector(normal, 0.05),
        normal
          .clone()
          .multiplyScalar(0.8)
          .add(new V(0, 0.55, 0)),
        { color: 0xa6a49d, size: 0.24, grow: 0.65, life: 0.65, opacity: 0.34, rise: 0.4 },
      )
      this.fx.audio.impact('armorBreak', point, 1.25)
    }
  }

  private applyHelmetDeflection(
    b: AnatomicalTarget,
    point: Vec,
    dir: Vec,
    normal: Vec,
    dmg: number,
    weaponKind: WeaponImpactKind,
    opts: { melt?: boolean; cqbShotgun?: boolean },
  ): { crumbled: boolean; cracked: boolean } {
    const melt = !!opts.melt
    const prevHp = b.anatomy.helmetHp
    b.anatomy.helmetHp = Math.max(0, b.anatomy.helmetHp - Math.max(1, dmg))
    const crumbled = b.anatomy.helmetHp === 0
    const cracked = !crumbled && b.anatomy.helmetHp <= b.anatomy.helmetMax * 0.5
    const newlyCracked = cracked && prevHp > b.anatomy.helmetMax * 0.5

    if (crumbled) {
      this.crumbleHelmet(b, point, dir, normal, melt)
    } else {
      this.syncHelmetVisuals(b)
      const activeHelm = cracked ? b.model.headgearDamaged : b.model.headgear
      this.attachPartWound(b, activeHelm, 'head', point, normal, dir, weaponKind, {
        scaleMul: 0.78,
        cqbShotgun: opts.cqbShotgun,
        armorSurface: true,
        allowExit: false,
      })
      if (newlyCracked || dmg >= 28) {
        this.gore.crumbleHelmet(point, dir, normal, b.role, { full: false, thermal: melt })
      }
      if (melt) {
        this.fx.burst(point, 0xff8c24, 18, 5.2)
        this.fx.phaserMelt(point)
      } else {
        this.fx.armorSpall(point, normal, cracked ? 20 : 14, cracked)
        this.fx.audio.impact(cracked ? 'armorBreak' : 'armor', point, cracked ? 1.08 : 0.92)
      }
    }
    return { crumbled, cracked }
  }

  private syncTorsoVisuals(target: AnatomicalTarget) {
    const stage = target.anatomy.torsoStage
    target.model.torsoIntact.visible = stage === 0
    target.model.torsoDamaged.visible = stage === 1
    target.model.torsoRuptured.visible = stage === 2
    target.model.openChest.visible = stage === 2
    target.anatomy.chestRuptured = stage === 2
    if (target.spec.plateMax > 0) {
      const plateAlive = target.anatomy.plateHp > 0 && stage < 2
      target.model.plateIntact.visible = plateAlive
      target.model.plateDamaged.visible = !plateAlive && stage < 2
      target.model.plateBreached.visible = stage === 2
    }
  }

  private degradeTorso(
    target: AnatomicalTarget,
    point: Vec,
    normal: Vec,
    dir: Vec,
    weaponKind: WeaponImpactKind,
    opts: {
      torsoDamage: number
      allowRupture: boolean
      immediateRupture?: boolean
      thermal?: boolean
    },
  ): { stage: TorsoStage; enteredRupture: boolean; degraded: boolean } {
    const prevStage = target.anatomy.torsoStage
    const isBluntOrArc = weaponKind === 'breacher' || weaponKind === 'blunt_prop' || weaponKind === 'arc'
    if (isBluntOrArc || opts.torsoDamage <= 0) {
      return { stage: prevStage, enteredRupture: false, degraded: false }
    }

    if (opts.immediateRupture && opts.allowRupture) {
      target.anatomy.torsoIntegrity = 0
    } else if (opts.allowRupture) {
      target.anatomy.torsoIntegrity = Math.max(0, target.anatomy.torsoIntegrity - opts.torsoDamage)
    } else {
      // Rifles, blades & distant buckshot can tear/degrade the torso into Stage 1 without carving a .50-cal hollow crater
      const floor = Math.min(target.anatomy.torsoIntegrity, 25)
      target.anatomy.torsoIntegrity = Math.max(floor, target.anatomy.torsoIntegrity - opts.torsoDamage)
    }

    const nextStage: TorsoStage =
      opts.allowRupture && target.anatomy.torsoIntegrity <= 0
        ? 2
        : target.anatomy.torsoIntegrity <= 55
          ? (Math.max(prevStage, 1) as TorsoStage)
          : prevStage

    target.anatomy.torsoStage = nextStage
    this.syncTorsoVisuals(target)

    const enteredRupture = prevStage < 2 && nextStage === 2
    if (enteredRupture) {
      if (target.anatomy.plateHp > 0) {
        target.anatomy.plateHp = 0
        this.syncTorsoVisuals(target)
        this.fx.armorSpall(point, normal, 22, true)
      }
      const isRail = weaponKind === 'm90'
      const isThermal = !!opts.thermal && !isRail
      if (isRail) this.gore.applyThermalStump(target.model.openChest, 'railgun')
      else if (isThermal) this.gore.applyThermalStump(target.model.openChest, 'thermal')

      // Stamp hollow-center wet blood/char perimeter rim flush around the recessed 3D cavity opening + blown-out rear exit!
      const hs = target.role === 'heavy' ? 1.09 : target.role === 'recon' ? 0.96 : 1
      const rimKind = isRail
        ? 'chest_cavity_rim_railgun'
        : isThermal
          ? 'chest_cavity_rim_thermal'
          : 'chest_cavity_rim'
      const packBackZ =
        target.role === 'heavy'
          ? -0.362
          : target.role === 'medic'
            ? -0.335
            : target.role === 'recon'
              ? -0.272
              : target.role === 'marksman'
                ? -0.288
                : -0.305
      const exitKind = isRail ? 'railgun' : isThermal ? undefined : 'bullet_exit'
      this.gore.attachDetailedWound(target.model.body, {
        kind: rimKind,
        localPos: new V(0, 0.295, 0.153 * hs),
        localNormal: new V(0, 0, 1),
        scale: 1.04 * hs,
        exitKind,
        exitPos: exitKind ? new V(0, 0.3, packBackZ) : null,
        exitNormal: exitKind ? new V(0, 0, -1) : null,
        exitScale: isRail ? 1.72 : 1.85,
      })
    }

    return { stage: nextStage, enteredRupture, degraded: nextStage > prevStage }
  }

  private dropWeapon(b: Bot, dir: Vec, impulse = 2.4) {
    if (!b.anatomy.weaponHeld) return
    b.anatomy.weaponHeld = false
    b.poseDirty = true
    b.model.muzzleFlash.visible = false
    const heavy = T.MathUtils.clamp((impulse - 2.0) / 10, 0, 1)
    const kick = 0.65 + heavy * 2.4 + this.rand() * (0.45 + heavy * 0.9)
    const lift = 0.55 + heavy * 1.9 + this.rand() * (0.35 + heavy * 0.7)
    const vel = dir
      .clone()
      .normalize()
      .multiplyScalar(kick)
      .add(
        new V(
          b.loc.velX * 0.85 + (this.rand() - 0.5) * (0.7 + heavy),
          lift,
          b.loc.velZ * 0.85 + (this.rand() - 0.5) * (0.7 + heavy),
        ),
      )
    const spin = 2.2 + heavy * 5.2
    const rot = new V((this.rand() - 0.5) * spin, (this.rand() - 0.5) * spin, 2.0 + this.rand() * spin)
    this.gore.spawnEquipmentDebris(b.model.weapon, vel, rot, 0.06, 7.5)
    b.model.weapon.visible = false
    this.fx.audio.equipmentDrop('weapon', vec(b.body.translation()))
  }

  private recordHitReport(
    b: Bot,
    zone: HitZone,
    opts: {
      lethal?: boolean
      grace?: boolean
      armorHit?: boolean
      armorBroken?: boolean
      armorPierced?: boolean
      barrierPierced?: boolean
      helmetDeflected?: boolean
      helmetCrumbled?: boolean
      severed?: boolean
      fractured?: boolean
      headDestroyed?: boolean
      chestRuptured?: boolean
      frozen?: boolean
      frozenShattered?: boolean
      iceCracked?: boolean
    } = {},
  ) {
    this.lastHit = {
      time: this.time,
      bot: b,
      role: b.role,
      label: b.spec.label,
      zone,
      lethal: !!opts.lethal,
      grace: !!opts.grace,
      armorHit: !!opts.armorHit,
      armorBroken: !!opts.armorBroken,
      armorPierced: !!opts.armorPierced,
      barrierPierced: !!opts.barrierPierced,
      helmetDeflected: !!opts.helmetDeflected,
      helmetCrumbled: !!opts.helmetCrumbled,
      severed: !!opts.severed,
      fractured: !!opts.fractured,
      headDestroyed: !!opts.headDestroyed,
      chestRuptured: !!opts.chestRuptured,
      torsoStage: b.anatomy.torsoStage,
      frozen: !!opts.frozen,
      frozenShattered: !!opts.frozenShattered,
      iceCracked: !!opts.iceCracked,
    }
    if (this.isMissionMode && this.settings.hostile && b.anatomy.alive && !opts.lethal) {
      const views = this.buildMissionBotViews()
      const idx = this.bots.indexOf(b)
      if (idx >= 0 && views[idx]) {
        if (this.territory.active) {
          if (b.ai.baseId) {
            const aRes = this.territory.alertBase(b.ai.baseId, this.eye, views, this.sector)
            if (aRes.spawnReserves) this.spawnTerritoryBaseReserves(b.ai.baseId)
            if (aRes.newlyAlerted) {
              this.fx.audio.uiCue('alarm')
              const tb = this.territory.getBase(b.ai.baseId)
              this.say(`${tb?.spec.name ?? 'BASE'} ALERTED  /  GARRISON RESPONDING`, 2.2)
            }
          }
        } else {
          const dmgRes = this.mission.onBotDamaged(views[idx], this.eye, views, this.sector)
          const hvtUpper = (this.sector.hvtName ?? 'Dr. Kestrel').toUpperCase()
          if (dmgRes.vipBreakout) {
            this.deployBreakoutSmoke()
            this.fx.audio.uiCue('vipBreakout')
            this.fx.radioChirp('flank')
            this.say(`HVT UNDER FIRE  /  ${hvtUpper} BREAKING FOR ${this.mission.vipEvacLabel}`, 2.8)
          } else if (dmgRes.alarmed) {
            this.fx.audio.uiCue('alarm')
            this.say('HOSTILE CONTACT  /  VIP LOCKDOWN INITIATED', 2.2)
          }
        }
      }
    }
  }

  selectWeapon(id: WeaponId) {
    this.select(kitForWeapon(id))
  }

  selectSlot(slotIndex: number) {
    const group = WEAPON_GROUPS[slotIndex]
    if (!group) return
    const cur = weaponForKit(this.kit)
    const nextStack =
      cur.slot === slotIndex ? (cur.stackIndex + 1) % group.weapons.length : this.slotSelection[slotIndex]
    this.slotSelection[slotIndex] = nextStack
    this.selectWeapon(group.weapons[nextStack])
  }

  select(i: number) {
    if (this.grenadePrime && !this.grenadePrime.cooking) {
      this.cancelGrenadePrime(true)
    }
    const next = ((i % TOTAL_KITS) + TOTAL_KITS) % TOTAL_KITS
    const nextMeta = weaponForKit(next)
    this.slotSelection[nextMeta.slot] = nextMeta.stackIndex
    if (this.kit === next) return
    const prevId = this.weaponId
    const nextId = nextMeta.id
    this.kit = next
    this.switchTime = 0.22
    this.ammoSwitchTime = 0
    this.attack = Math.min(this.attack, 0.12)
    this.reload = this.swing = this.saberFlourishTime = this.saberGuardTime = 0
    this.aiming = this.guarding = false
    this.prevAiming = false
    this.prevSaberGuarding = false
    this.fireLatch = false
    if (prevId === 'saber' && !this.held) {
      this.saberDeploy = 0
      this.fx.saberRetract()
    }
    if (nextId === 'saber') {
      this.saberDeploy = this.held ? 0 : 0.01
      this.saberStep = 0
      this.saberStepTimer = 0
      this.saberFlare = this.held ? 0 : 1
      if (!this.held) {
        this.fx.saberIgnite(this.eye.clone().addScaledVector(this.forward, 0.72))
      }
    } else {
      this.fx.audio.weaponDraw(nextId)
    }
  }

  key(code: string) {
    if (this.redeployActive) {
      if (
        code === 'ControlLeft' ||
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        code === 'KeyW' ||
        code === 'KeyA' ||
        code === 'KeyS' ||
        code === 'KeyD'
      ) {
        this.keys.add(code)
      }
      if (code === 'Space') {
        this.finishOrbitalRedeploy()
      } else if (code === 'KeyV') {
        this.settings.third = !this.settings.third
      } else if (code === 'KeyH') {
        this.toggleHostile()
      } else if (code === 'KeyO') {
        this.cycleObjectiveHud()
      } else if (code === 'F2') {
        if (this.onOpenLevelMenu) this.onOpenLevelMenu()
        else this.toggleMode()
      } else if (code === 'KeyE' || code === 'BulletTime') {
        this.toggleBulletTime()
      } else if (code === 'Tab') {
        this.toggleTacticalMap()
      }
      return
    }
    if (this.speeder.isRiding) {
      if (code !== 'Fire' && code !== 'AltFire') this.keys.add(code)
      if (code === 'KeyN' || code === 'KeyF') {
        this.dismountSpeeder(false)
      } else if (code === 'KeyE' || code === 'BulletTime') {
        this.dismountSpeeder(true)
      } else if (code === 'Space') {
        this.speederHopQueued = true
      } else if (code === 'KeyV') {
        this.settings.third = !this.settings.third
      } else if (code === 'KeyH') {
        this.toggleHostile()
      } else if (code === 'KeyO') {
        this.cycleObjectiveHud()
      } else if (code === 'F2') {
        if (this.onOpenLevelMenu) this.onOpenLevelMenu()
        else this.toggleMode()
      } else if (code === 'KeyZ') {
        this.startSlingOrPingPrime()
      } else if (code === 'KeyC') {
        this.cycleSquadOrder()
      } else if (code === 'Tab') {
        this.toggleTacticalMap()
      }
      return
    }
    this.keys.add(code)
    if (code === 'Fire' && this.grenadePrime) {
      if (isDroneGrenade(this.grenadePrime.kind)) {
        this.confirmDroneDesignation()
      } else {
        this.startGrenadeCook()
      }
      this.keys.delete('Fire')
      this.fireLatch = true
      return
    }
    if (code === 'AltFire' && this.grenadePrime) {
      if (!this.grenadePrime.cooking) this.cancelGrenadePrime()
      this.keys.delete('AltFire')
      return
    }
    if (code === 'KeyR' && this.grenadePrime) {
      if (this.grenadePrime.kind === 'nova') {
        this.cycleNovaDelivery(false)
      } else if (isDroneGrenade(this.grenadePrime.kind)) {
        this.toggleHeDroneMode()
      } else {
        this.startGrenadeCook()
      }
      return
    }
    if (code === 'KeyB' && this.grenadePrime && isDroneGrenade(this.grenadePrime.kind)) {
      if (this.grenadePrime.kind === 'nova') {
        this.cycleNovaDelivery(false)
      } else {
        this.toggleHeDroneMode()
      }
      return
    }
    if (code === 'KeyF' && this.grenadePrime) return
    if (code === 'AltFire' && this.reinforcePrime) {
      this.cancelReinforcePrime()
      this.keys.delete('AltFire')
      return
    }
    if (code === 'AltFire' && this.slingPrime?.previewActive) {
      this.cancelSlingPrime()
      this.keys.delete('AltFire')
      return
    }
    if (code === 'Fire' && this.slingPrime?.previewActive) {
      const target = this.reinforcements.preview.valid
        ? this.reinforcements.preview.center.clone()
        : this.resolveReinforceAimPoint()
      this.slingPrime = null
      this.reinforcements.hidePreview()
      this.orbitalSlingArmy(target)
      this.keys.delete('Fire')
      this.fireLatch = true
      return
    }
    if (code === 'Fire' && this.reinforcePrime) {
      const target = this.reinforcements.preview.valid
        ? this.reinforcements.preview.center.clone()
        : this.resolveReinforceAimPoint()
      this.reinforcePrime = null
      this.reinforcements.updatePreview(
        false,
        null,
        vec(this.player.translation()),
        this.settings.reinforcementSize,
        this.nav,
        this.sector.navBoundsLimit,
        (x, y, z) => this.hasDropClearSky(x, y, z),
        this.time,
      )
      this.callFriendlyReinforcements(target)
      this.keys.delete('Fire')
      this.fireLatch = true
      return
    }
    if (code === 'Fire') this.fireLatch = false
    if (code === 'ControlLeft' && this.settings.crouchMode === 'toggle') {
      this.crouchToggle = !this.crouchToggle
    }
    if (
      (code === 'ShiftLeft' || code === 'ShiftRight') &&
      this.settings.crouchMode === 'toggle' &&
      this.crouchToggle &&
      this.canStandUp()
    ) {
      this.crouchToggle = false
    }
    if (code === 'Space') {
      if (this.redeployActive) {
        this.finishOrbitalRedeploy()
        return
      }
      this.jumpBuffer = 0.15
    }
    if (code === 'KeyV') this.settings.third = !this.settings.third
    if (code === 'KeyN') this.toggleSpeeder()
    if (code === 'KeyH') this.toggleHostile()
    if (code === 'KeyO') this.cycleObjectiveHud()
    if (code === 'F2') {
      if (this.onOpenLevelMenu) this.onOpenLevelMenu()
      else this.toggleMode()
    }
    if (code === 'KeyE' || code === 'BulletTime') this.toggleBulletTime()
    if (code === 'KeyB') this.cycleAmmoMode()
    if (code === 'KeyT') this.cycleGrenade()
    if (code === 'KeyG') this.startGrenadePrime()
    if (code === 'KeyX') this.startReinforcePrime()
    if (code === 'KeyZ') this.startSlingOrPingPrime()
    if (code === 'KeyC') this.cycleSquadOrder()
    if (code === 'Tab') this.toggleTacticalMap()
    if (/^Digit[1-9]$/.test(code)) this.selectSlot(+code[5] - 1)
    if (code === 'KeyR') {
      if (
        this.isMissionMode &&
        (this.mission.completed || this.mission.failed) &&
        !this.mission.dismissedDebrief
      ) {
        this.reset()
        this.say(`CONTRACT RESTARTED  /  ${this.sector.title.toUpperCase()}`, 2.0)
        return
      }
      if (
        this.weaponId === 'saber' &&
        !this.held &&
        this.swing <= 0 &&
        !this.guarding &&
        this.saberFlourishTime <= 0 &&
        this.saberDeploy > 0.65
      ) {
        this.saberFlourishTime = 0.62
        this.saberFlare = Math.max(this.saberFlare, 0.68)
        this.fx.saberFlourish()
      } else {
        this.startReload()
      }
    }
    if (code === 'KeyQ' && this.cooldown <= 0) {
      if (!this.grounded && this.isSuperMobilityActive && this.airDashUsed) {
        // One air-dash per jump arc; resets cleanly on landing
      } else {
        const dir = this.walkDirection()
        const isMeleeSlot = isMeleeWeapon(this.weaponId)
        if (!dir.lengthSq() || isMeleeSlot) dir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
        const dashDist =
          this.settings.dash * this.archetype.dashMult * (this.isSuperMobilityActive && !this.grounded ? 1.25 : 1)
        this.rushing.copy(dir).multiplyScalar(dashDist / 0.2)
        this.dashTime = 0.2
        if (!this.grounded && this.isSuperMobilityActive) {
          this.airDashUsed = true
          this.velocity.y = Math.max(this.velocity.y, 1.8)
        }
        this.cooldown =
          (this.archetype.id === 'reaper' ? 1.2 : 1.6) * Math.max(0.1, this.settings.dashCooldownMult)
        if (this.weaponId === 'saber') {
          this.saberFlourishTime = 0
          this.saberFlare = Math.max(this.saberFlare, 0.72)
        }
        if (this.archetype.id === 'reaper' && this.bulletTime) {
          this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 12)
        }
        this.fx.audio.dash(this.archetype.id)
      }
    }
    if (code === 'KeyF') {
      if (this.held) {
        this.fx.audio.propFoley('drop', vec(this.held.body.translation()))
        this.held = undefined
        if (this.weaponId === 'saber') {
          this.saberDeploy = 0.01
          this.saberFlare = 0.9
          this.fx.saberIgnite(this.eye.clone().addScaledVector(this.forward, 0.72))
        }
        return
      }
      const term = this.findNearbyTerminal()
      if (term && this.interactTerminal(term)) return
      const hit = this.ray(this.eye, this.aimDirection(), 4.7)
      this.held = this.props.find((p) => !p.destroyed && p.body === hit?.collider.parent())
      if (this.held) {
        this.held.thrown = 0
        this.held.sleepSynced = false
        this.fx.audio.propFoley('grab', vec(this.held.body.translation()))
        if (this.weaponId === 'saber' && this.saberDeploy > 0.1) {
          this.saberDeploy = 0
          this.saberFlourishTime = 0
          this.fx.saberRetract()
        }
      } else this.say('Aim at a nearby crate, barrel, or terminal')
    }
    if (code === 'Fire' && this.held) {
      this.held.sleepSynced = false
      this.held.body.setLinvel(this.forward.clone().multiplyScalar(this.archetype.throwForce), true)
      this.held.thrown = 1.15
      this.held = undefined
      this.keys.delete('Fire')
      this.fx.audio.propFoley('throw')
      if (this.weaponId === 'saber') {
        this.saberDeploy = 0.01
        this.saberFlare = 0.9
        this.fx.saberIgnite(this.eye.clone().addScaledVector(this.forward, 0.72))
      }
    }
  }

  private startReload() {
    const gun = this.currentFirearmOrNull()
    if (!gun || this.reload > 0) return
    if (this.settings.infiniteAmmo || this.mags[this.kit] >= gun.magSize) return
    this.reload = gun.reloadTime
    this.reloadStage = 1
    this.fx.audio.reloadStage('magOut', undefined, gun.id, gun.modeId)
  }

  private walkDirection() {
    return new V(
      +this.keys.has('KeyD') - +this.keys.has('KeyA'),
      0,
      +this.keys.has('KeyS') - +this.keys.has('KeyW'),
    )
      .normalize()
      .applyAxisAngle(up, this.yaw)
  }

  /** Verify vertical overhead clearance before standing up from a crouch underneath a low ledge/overhang. */
  canStandUp(pos = vec(this.player.translation())): boolean {
    if (this.capsuleHalfH >= STAND_HALF_H - 0.002) return true
    const needed = (STAND_HALF_H - this.capsuleHalfH) * 2 + 0.04
    const origin = new V(pos.x, pos.y + this.capsuleHalfH, pos.z)
    const hit = this.world.castShape(
      origin,
      this._idQuat,
      up,
      this.standCheckBall,
      0,
      needed,
      true,
      undefined,
      QUERY_NO_RAGDOLL,
      undefined,
      this.player,
    )
    return !hit
  }

  setCrouchMode(mode: CrouchMode) {
    this.settings.crouchMode = mode
    if (mode !== 'toggle') this.crouchToggle = false
  }

  resolveObjectiveHudState(): ResolvedObjectiveHudState {
    const mode = this.settings.objectiveHud
    if (mode === 'auto') return this.mode === 'openworld' ? 'compact' : 'expanded'
    return mode
  }

  setObjectiveHud(mode: ObjectiveHudMode, announce = false): ResolvedObjectiveHudState {
    this.settings.objectiveHud = mode
    const resolved = this.resolveObjectiveHudState()
    if (announce && this.isMissionMode) {
      if (resolved === 'hidden') {
        this.say('OBJECTIVE HUD  /  HIDDEN  ·  PRESS [O] TO SHOW', 2.0)
      } else if (resolved === 'compact') {
        this.say('OBJECTIVE HUD  /  COMPACT  ·  [O] TO HIDE', 1.6)
      } else {
        this.say('OBJECTIVE HUD  /  EXPANDED  ·  [O] TO MINIMIZE', 1.6)
      }
    }
    return resolved
  }

  cycleObjectiveHud(): ResolvedObjectiveHudState | null {
    if (!this.isMissionMode) return null
    const cur = this.resolveObjectiveHudState()
    const next: ResolvedObjectiveHudState =
      cur === 'expanded' ? 'compact' : cur === 'compact' ? 'hidden' : 'expanded'
    return this.setObjectiveHud(next, true)
  }

  /** Smooth Left-Ctrl tactical crouch with ground-anchored capsule scaling, crouch-jump tuck, and ceiling clearance! */
  private updateCrouch(dt: number, playerPos: Vec) {
    if (
      this.settings.crouchMode === 'toggle' &&
      this.crouchToggle &&
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
      this.canStandUp(playerPos)
    ) {
      this.crouchToggle = false
    }
    const wantCrouch =
      this.settings.crouchMode === 'toggle' ? this.crouchToggle : this.keys.has('ControlLeft')
    const blockedOverhead =
      !wantCrouch && (this.crouching || this.crouch > 0.04) && !this.canStandUp(playerPos)
    const target = wantCrouch || blockedOverhead ? 1 : 0
    this.crouching = target > 0.5
    const rate = target > this.crouch ? 15 : 12
    this.crouch = T.MathUtils.damp(this.crouch, target, rate, dt)
    if (Math.abs(this.crouch - target) < 0.002) this.crouch = target

    const nextHalfH = T.MathUtils.lerp(STAND_HALF_H, CROUCH_HALF_H, this.crouch)
    const deltaH = nextHalfH - this.capsuleHalfH
    if (Math.abs(deltaH) > 1e-4) {
      if (this.grounded || this.grace > 0) {
        // Keep feet planted cleanly on the floor as capsule height changes
        playerPos.y += deltaH
        this.previous.y += deltaH
      } else if (deltaH < 0) {
        // Airborne crouch-jump: tuck legs up while keeping head elevation steady
        playerPos.y -= deltaH
        this.previous.y -= deltaH
      } else {
        // Standing back up in mid-air: extend legs downward when clear below, else upward (already verified clear)
        const footOrigin = new V(playerPos.x, playerPos.y - this.capsuleHalfH, playerPos.z)
        const floorHit = this.world.castShape(
          footOrigin,
          this._idQuat,
          this._downVec,
          this.standCheckBall,
          0,
          deltaH * 2 + 0.04,
          true,
          undefined,
          QUERY_NO_RAGDOLL,
          undefined,
          this.player,
        )
        const shift = floorHit ? deltaH : -deltaH
        playerPos.y += shift
        this.previous.y += shift
      }
      this.capsule.setHalfHeight(nextHalfH)
      this.player.setTranslation(playerPos, true)
      this.world.propagateModifiedBodyPositionsToColliders()
      this.capsuleHalfH = nextHalfH
    }
  }

  private voidFloorY(): number {
    const baseMin = this.sector.minFloorY ?? -4
    if (this.sector.getCraterStyle?.() === 'nova') return Math.min(baseMin, -11.5)
    const records = this.destruction.records
    for (let i = 0; i < records.length; i++) {
      const r = records[i]
      if (r.mode === 'nova' && r.groundRadius >= 10) return Math.min(baseMin, -6.5)
    }
    return baseMin
  }

  private move(dt: number, playerPos?: Vec) {
    const cfg = this.settings
    const arch = this.archetype
    const walkDir = this.walkDirection()
    const moving = walkDir.lengthSq() > 0.01
    const sprintKey = !this.crouching && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'))
    const crouchSpeedMul = T.MathUtils.lerp(1, 0.54, this.crouch)
    const superMob = this.isSuperMobilityActive

    const canOverdrive =
      superMob && sprintKey && moving && !this.aiming && !this.guarding && !this.crouching && (this.grounded || this.gliding)
    if (canOverdrive) {
      this.overdriveCharge = Math.min(2.0, this.overdriveCharge + dt)
      const targetBlend = this.overdriveCharge > 0.75 ? Math.min(1, (this.overdriveCharge - 0.75) / 0.75) : 0
      this.overdriveBlend = T.MathUtils.damp(this.overdriveBlend, targetBlend, 6.5, dt)
    } else {
      this.overdriveCharge = 0
      this.overdriveBlend = T.MathUtils.damp(this.overdriveBlend, 0, 10, dt)
      if (this.overdriveBlend < 0.005) this.overdriveBlend = 0
    }
    const overdriveScale = 1 + this.overdriveBlend * Math.max(0.1, cfg.overdriveMult - 1) * 1.45

    const desired = walkDir.multiplyScalar(
      cfg.speed *
        arch.speedMult *
        (this.aiming || this.guarding ? 0.53 : sprintKey ? 1.62 * cfg.sprintMult * overdriveScale : 1) *
        crouchSpeedMul,
    )
    const v = this.velocity
    const accel = 1 - (this.grounded ? 0.68 : this.gliding ? 0.86 : 0.918) ** (dt / step)
    v.x += (desired.x - v.x) * accel
    v.z += (desired.z - v.z) * accel
    const gEff = Math.max(1, cfg.gravity * arch.gravityMult)
    this.grace = this.grounded ? 0.095 : this.grace - dt
    if (this.jumpBuffer > 0 && this.grace > 0) {
      this.jumpBuffer = this.grace = 0
      const pNow = playerPos ?? vec(this.player.translation())
      let targetHeight = this.effectiveJumpHeight()
      if (pNow.y < 0.72) targetHeight = Math.max(targetHeight, 2.85)
      if (superMob && this.overdriveBlend > 0.35) targetHeight *= 1 + this.overdriveBlend * 0.28
      v.y = Math.sqrt(2 * gEff * targetHeight) + 0.5 * gEff * dt
      this.fx.audio.jump(this.groundSurfaceAt(pNow), arch.id === 'juggernaut')
    }
    this.jumpBuffer -= dt

    const thrusterMult = this.sector.openWorld
      ? this.sector.openWorld.director.getPerks(this.territory).thrusterRechargeMult
      : 1.0
    const wantGlide =
      superMob &&
      !this.grounded &&
      this.grace <= 0 &&
      this.keys.has('Space') &&
      v.y < 0.9 &&
      this.thrusterFuel > 2 &&
      this.dashTime <= 0
    if (wantGlide) {
      this.gliding = true
      this.thrusterFuel = Math.max(0, this.thrusterFuel - dt * 27 * Math.max(0, cfg.exoFuelMult))
      v.y = Math.max(v.y - gEff * dt * 0.16, -2.35)
    } else {
      this.gliding = false
      v.y -= gEff * dt
      if (this.grounded) {
        const refillBoost = cfg.exoFuelMult <= 0.05 ? 3 : 1
        this.thrusterFuel = Math.min(100, this.thrusterFuel + dt * 36 * thrusterMult * refillBoost)
      }
    }

    const delta = v.clone().multiplyScalar(dt)
    if (this.dashTime > 0) {
      delta.copy(this.rushing).multiplyScalar(Math.min(dt, this.dashTime))
      delta.y = superMob && !this.grounded ? Math.max(0, v.y * dt * 0.25) : -0.002
      this.dashTime = this.dashTime <= dt + 1e-6 ? 0 : this.dashTime - dt
      if (this.grounded) v.y = 0
    }
    const c = this.controller
    c.computeColliderMovement(this.capsule, delta, undefined, QUERY_NO_RAGDOLL)
    const actual = vec(c.computedMovement())
    const wasGrounded = this.grounded
    this.grounded = c.computedGrounded()
    if (this.grounded) {
      this.airDashUsed = false
      this.gliding = false
    }
    const dest = this._moveDest.copy(playerPos ?? this.player.translation()).add(actual)
    // If a terrain chunk collider was mounted/cratered earlier this tick, Rapier's broadPhase has not
    // indexed it yet until end-of-tick `world.step()`. Clamp against the exact pending heightfield/trimesh
    // collider surface so the player capsule can never sink or tunnel through zero-thickness terrain!
    const owTerrain = this.sector.openWorld?.terrain
    if (owTerrain?.hasPendingBroadphaseSync()) {
      const pendingSurfY = owTerrain.samplePendingColliderY(dest.x, dest.z)
      if (pendingSurfY !== null) {
        const minCenterY = pendingSurfY + this.capsuleHalfH + CAPSULE_RADIUS + 0.018
        if (dest.y < minCenterY) {
          dest.y = minCenterY
        }
        if (dest.y <= minCenterY + 0.025 && v.y <= 0) {
          this.grounded = true
          this.airDashUsed = false
          this.gliding = false
        }
      }
    }
    this.sprinting =
      sprintKey &&
      moving &&
      !this.aiming &&
      !this.guarding &&
      !this.crouching &&
      (this.grounded || this.grace > 0)
    const groundSurf = this.groundSurfaceAt(dest)
    if (this.grounded && v.y < 0) {
      if (!wasGrounded && v.y < -3.2) {
        const impactStrength = Math.min(1, (-v.y - 3) / 9)
        this.landingVel = Math.max(this.landingVel, impactStrength * 6.5)
        this.fx.audio.land(groundSurf, impactStrength, arch.id === 'juggernaut')
      }
      v.y = 0
    }
    if (v.y > 0 && actual.y < delta.y * 0.5) v.y = 0
    if (
      !Number.isFinite(dest.x + dest.y + dest.z) ||
      dest.y < this.voidFloorY() ||
      Math.max(Math.abs(dest.x), Math.abs(dest.z)) > this.sector.boundsRadius
    ) {
      this.effectsReset()
      return true
    }
    this.player.setNextKinematicTranslation(dest)
    const last = Math.floor(this.stride / Math.PI)
    const speed = Math.hypot(actual.x, actual.z) / Math.max(1e-4, dt)
    this.motion += ((this.grounded ? Math.min(1, speed * 0.17) : 0) - this.motion) * 0.23
    this.stride += Math.min(9, speed) * dt * 1.76
    if (this.grounded && Math.floor(this.stride / Math.PI) !== last)
      this.fx.audio.footstep(
        groundSurf,
        this.sprinting,
        arch.id === 'juggernaut',
        undefined,
        this.crouch > 0.45,
      )
    return false
  }

  private syncBotPose(b: Bot, pos: Vec, updateMatrices = false) {
    const a = b.anatomy
    if (a.alive) {
      if (!b.poseDirty && b.poseSyncedTick === this._tickCount && b.poseHostile === this.settings.hostile) {
        b.model.root.position.set(pos.x, pos.y - 0.99, pos.z)
        if (updateMatrices) updateRigBoneMatrices(b.model)
        return
      }
      const opts = this._poseOpts
      opts.hostile = this.settings.hostile
      opts.shootKick = b.shootKick
      opts.time = this.time
      opts.phase = b.phase
      opts.updateMatrices = false
      applySoldierPose(b.model, b.loc, a, pos, opts)
      b.poseDirty = false
      b.poseSyncedTick = this._tickCount
      b.poseHostile = this.settings.hostile
      if (updateMatrices) updateRigBoneMatrices(b.model)
      return
    } else if (b.ragdoll) {
      b.ragdoll.syncToRig(b.model, 1, false)
      if (updateMatrices) updateRigBoneMatrices(b.model)
      b.ragdoll.getCenter(b.corpsePos)
      return
    } else {
      // Fallback pose if no ragdoll exists
      const t = Math.min(1, a.corpseFall)
      const ease = 1 - (1 - t) ** 3
      const drop = stanceDrop(a)
      b.model.root.position.set(
        b.corpsePos.x,
        (1 - ease) * (b.corpsePos.y - 0.99 - drop) + ease * 0.24,
        b.corpsePos.z,
      )
      b.model.root.rotation.set(ease * (-Math.PI * 0.48) * a.corpseDir, b.corpseYaw, ease * a.corpseRoll)
      b.model.body.rotation.set(0, 0, 0)
      b.model.head.rotation.set(a.headSnap.x * 0.5, a.headSnap.y * 0.5, 0)
    }
    if (updateMatrices) updateRigBoneMatrices(b.model)
  }

  private impactSurfaceAt(pos: Vec, normal?: Vec, dynamicBody = false, collider?: R.Collider): ImpactSurface {
    if (dynamicBody) return 'metal'
    if (collider && this.destructibles.isGlassCollider(collider)) return 'glass'
    if (collider && this.sector.openWorld?.scatter.isScatterCollider(collider.handle)) return 'concrete'
    return this.surfaceAt(pos, normal, false)
  }

  private syncPropStageVisuals(p: Prop) {
    // Streamed-out Sector 06 props (>220m) stay physically disabled & visually hidden — never
    // re-show them with dead colliders from any 60 Hz visual sync path!
    p.sleepSynced = p.streamDisabled
    p.model.visible = !p.destroyed && !p.streamDisabled
    for (let i = 0; i < 3 && i < p.model.children.length; i++) {
      p.model.children[i].visible = !p.destroyed && p.stage === i
    }
    if (p.destroyed) {
      p.shade.visible = false
      if (this.held === p) this.held = undefined
      const pPos = vec(p.body.translation())
      this.gore.removePoolsForParent(p.model)
      this.gore.clearMicroSpattersInSphere(
        pPos,
        p.isBarrel ? 0.74 : 1.08,
        Math.max(0.06, pPos.y - (p.isBarrel ? 0.47 : 0.55)),
      )
      // Zero interaction groups before disabling to avoid Rapier 0.19 character-controller ghost cache.
      const col = p.body.collider(0)
      col.setCollisionGroups(0)
      col.setSolverGroups(0)
      col.setEnabled(false)
      p.body.setEnabled(false)
    }
  }

  /**
   * Apply weapon-specific progressive structural damage to dynamic supply crates & pressurized fuel drums:
   * - Crates dent -> split -> wreck frame -> shatter into slabs (or glowing molten cleave for Phaser/Saber!)
   * - Barrels puncture & spray pressurized fuel jets + oil spills -> ignite & chain-detonate on thermal/Railgun/heavy/grenade!
   * - Cold steel (Katana/Monoblade) & Breacher Shock Fist split/crush barrels cleanly without Hollywood fireballs!
   */
  private damageProp(
    prop: Prop,
    hitPt: Vec,
    localPt: Vec,
    localNorm: Vec,
    rayDir: Vec,
    weapon: WeaponImpactKind,
    dist: number,
  ) {
    if (prop.destroyed) return
    prop.lastWeapon = weapon
    const mat = prop.isBarrel ? 'barrel' : 'crate'
    const spec = resolveStructureDamage(weapon, mat, dist)
    const prevStage = prop.stage
    prop.hp = Math.max(0, prop.hp - Math.max(1, spec.damage))

    if (prop.isBarrel) {
      const nextStage: 0 | 1 | 2 | 3 = prop.hp <= 0 ? 3 : prop.hp <= 28 ? 2 : prop.hp <= 65 ? 1 : 0
      const stageChanged = nextStage > prevStage
      prop.stage = nextStage

      // Pressurized liquid/fuel puncture jet (spills an expanding dark oil slick on the floor as fuel drains!)
      if (spec.punctureLeak && prop.hp > 0 && prop.leaks.length < 3) {
        prop.leaks.push({
          localPos: localPt.clone(),
          localNormal: localNorm.clone(),
          ttl: 5.5,
          timer: 0,
          flaming: false,
          spillTimer: 0.22,
        })
        this.fx.audio.fuelHiss(false, hitPt)
      }

      // Thermal / Railgun / Arc / Grenade ignition!
      // (Note: K-50 .50 BMG breaches through on shot 1 with intact decals, then explosively ruptures at 0 HP on shot 2!)
      const igniteImmediate = spec.ignite && weapon !== 'k50'
      if (igniteImmediate) {
        if (spec.instantExplode || prop.hp <= 0 || prop.ignitedFuse > 0) {
          this.explodeBarrel(prop)
          return
        }
        prop.ignitedFuse = 0.34
        if (prop.leaks.length < 3) {
          prop.leaks.push({
            localPos: localPt.clone(),
            localNormal: localNorm.clone(),
            ttl: 0.5,
            timer: 0,
            flaming: true,
            spillTimer: -1,
          })
        } else {
          prop.leaks[0].flaming = true
        }
        this.fx.audio.fuelHiss(true, hitPt)
      }

      if (prop.hp <= 0) {
        // High-energy kinetic/incendiary tracers & heavy rounds detonate fuel drums at 0 HP; cold steel & blunt split/crush!
        if (spec.ignite || weapon === 'vx07' || weapon === 'sg12' || weapon === 'enemy_marksman') {
          this.explodeBarrel(prop)
        } else {
          prop.destroyed = true
          prop.leaks = []
          this.syncPropStageVisuals(prop)
          this.fx.barrelRuptureVfx(vec(prop.body.translation()), rayDir, spec.crush)
        }
        return
      }

      if (stageChanged) {
        this.syncPropStageVisuals(prop)
        this.fx.spawnSlabs(hitPt, rayDir, [0xd95b1e, 0x7c868d, 0x2f3c46], 4, 4.4, 0.58)
        this.fx.audio.metalTear(hitPt)
      }
      return
    }

    // Supply Crate progressive structural degradation & destruction
    const nextStage: 0 | 1 | 2 | 3 = prop.hp <= 0 ? 3 : prop.hp <= 28 ? 2 : prop.hp <= 64 ? 1 : 0
    const stageChanged = nextStage > prevStage
    prop.stage = nextStage

    if (prop.hp <= 0) {
      prop.destroyed = true
      this.syncPropStageVisuals(prop)
      const mode: 'kinetic' | 'thermal' | 'blade' =
        spec.heat > 0 ? 'thermal' : spec.cleave ? 'blade' : 'kinetic'
      this.fx.crateDestroyVfx(vec(prop.body.translation()), rayDir, mode)
      this.triggerJuice(0, 0.22)
      return
    }

    if (stageChanged) {
      this.syncPropStageVisuals(prop)
      this.fx.spawnSlabs(hitPt, rayDir, [0x4d5963, 0x52606b, 0xeb9f18], 5, 4.6, 0.65)
      this.fx.audio.metalTear(hitPt)
    }
  }

  /** Catastrophic secondary fuel barrel explosion: fireball, small structural breach, chain-igniting nearby barrels, blasting soldiers & cover! */
  private explodeBarrel(prop: Prop, opts?: { skipCarve?: boolean }) {
    if (prop.destroyed) return
    prop.destroyed = true
    prop.hp = 0
    prop.stage = 3
    prop.ignitedFuse = 0
    prop.leaks = []
    const blastPos = vec(prop.body.translation())
    this.syncPropStageVisuals(prop)
    this.barrelExplosions++

    // Pressurized fuel barrel detonation carves a localized 1.95m breach & knocks out adjacent window frames
    // (skipped when already swallowed inside a larger HE/JDAM/Nova blast cavity so carve slots aren't wasted!)
    const barrelCarveR = 1.95
    let barrelGroundCratered = false
    if (!opts?.skipCarve && !this.destruction.isSwallowedByExistingCarve(blastPos, barrelCarveR)) {
      barrelGroundCratered = this.applyStructuralDestruction(blastPos, barrelCarveR, 'he', {
        playCrumbleAudio: false,
      }).groundCratered
    }
    const barrelSurf = this.sector.openWorld
      ? this.sector.openWorld.terrain.sampleSurfaceWithCraters(blastPos.x, blastPos.z)
      : null
    const barrelFloorY = barrelSurf ? barrelSurf.y : this.destruction.resolveTerrainFloorY(blastPos.x, blastPos.z, blastPos.y)
    const barrelNorm = barrelSurf ? new V(barrelSurf.nx, barrelSurf.ny, barrelSurf.nz) : undefined
    this.fx.barrelExplosionVfx(blastPos, barrelFloorY, barrelGroundCratered, barrelNorm)
    this.emitMissionNoise(blastPos, 36, true)

    const playerDist = blastPos.distanceTo(this.eye)
    if (playerDist < 16) {
      const closeness = 1 - playerDist / 16
      this.blastFlash = Math.max(this.blastFlash, closeness * 0.96)
      this.triggerJuice(0.032, Math.max(0.32, closeness * 1.05))
    }
    if (playerDist < 5.6 && !this.settings.god) {
      const falloff = 1 - playerDist / 5.6
      this.hurtPlayer(Math.round(16 + falloff * 38), blastPos, true)
    }

    // Blast destructible concrete barriers, observation glass & light fixtures
    const dHits = this.destructibles.applyBlast(blastPos, 6.2, 'grenade')
    this.handleBlastDestructibles(dHits, blastPos, true)
    this.damageStrongholdBlast(blastPos, 6.5, 'grenade')

    // Knock & damage nearby crates, and chain-ignite adjacent pressurized fuel barrels!
    for (const other of this.props) {
      if (other === prop || other.destroyed || other.streamDisabled) continue
      const oPos = vec(other.body.translation())
      const d = oPos.clone().sub(blastPos)
      const dist = d.length()
      if (dist > 6.8 || dist < 1e-4) continue
      const falloff = 1 - dist / 6.8
      const dirTo = d.clone().divideScalar(dist)
      if (other.isBarrel && dist < 4.6) {
        // Staggered sympathetic chain detonation!
        if (other.ignitedFuse <= 0) {
          other.ignitedFuse = 0.2 + dist * 0.045
          other.hp = Math.min(other.hp, 35)
          other.stage = Math.max(other.stage, 1) as 0 | 1 | 2 | 3
          this.syncPropStageVisuals(other)
          this.fx.audio.fuelHiss(true, oPos)
        }
      } else if (!other.isBarrel && dist < 3.4) {
        other.hp = Math.max(0, other.hp - Math.round(90 * falloff))
        if (other.hp <= 0) {
          other.destroyed = true
          other.stage = 3
          this.syncPropStageVisuals(other)
          this.fx.crateDestroyVfx(oPos, dirTo, 'thermal')
          continue
        } else {
          other.stage = (other.hp <= 28 ? 2 : other.hp <= 64 ? 1 : other.stage) as 0 | 1 | 2 | 3
          this.syncPropStageVisuals(other)
        }
      }
      d.divideScalar(dist)
      d.y += 0.5
      other.body.applyImpulse(d.normalize().multiplyScalar(17 * falloff * other.body.mass()), true)
    }

    // Blast corpses & living soldiers with visceral shrapnel & thermal trauma!
    this.blastFrozenStatues(blastPos, 5.4, 'grenade')
    for (const c of this.corpses) {
      c.ragdoll?.applyBlastImpulse(blastPos, 7.2, 15)
      c.bisectRagdoll?.applyBlastImpulse(blastPos, 7.2, 15)
    }
    const barrelBotCount = this.bots.length
    for (let bi = 0; bi < barrelBotCount; bi++) {
      const b = this.bots[bi]
      if (b.ai.extracted) continue
      if (!b.anatomy.alive) {
        b.ragdoll?.applyBlastImpulse(blastPos, 7.2, 15)
        b.bisectRagdoll?.applyBlastImpulse(blastPos, 7.2, 15)
        continue
      }
      const bPos = vec(b.body.translation())
      const d = bPos.clone().sub(blastPos)
      const dist = d.length()
      if (dist > 5.8) continue
      const unit = dist > 1e-4 ? d.divideScalar(dist) : new V(0, 1, 0)
      this.syncBotPose(b, bPos, true)
      const epicenter = dist < 2.6
      const lethal = dist < 3.8
      const intactLimbs: LimbZone[] = (['armR', 'armL', 'legR', 'legL'] as LimbZone[]).filter(
        (z) => !b.anatomy.severed[z],
      )
      const zone: HitZone = lethal
        ? 'vitals'
        : intactLimbs.length
          ? intactLimbs[Math.floor(this.rand() * intactLimbs.length)]
          : 'torso'
      this.applyAnatomicalHit(b, zone, bPos, unit, unit.clone().negate(), new V(0, 0.2, 0.14), {
        limbDamage: epicenter ? 150 : lethal ? 115 : 55,
        limbDismember: epicenter ? 'instant' : lethal ? 'sustained' : 'none',
        headTrauma: epicenter ? 'pop' : 'intact',
        chestRupture: epicenter,
        armorPen: epicenter ? 1.8 : 1.4,
        helmetDamage: epicenter ? 130 : 75,
        torsoDamage: epicenter ? 100 : 65,
        stagger: 0.85,
        impulse: (1 - dist / 6.2) * 13.5,
        gorePower: epicenter ? 1.9 : 1.3,
        gibScale: epicenter ? 1.25 : 0.65,
        exitSplatter: epicenter,
        impactStyle: 'blast',
        blastOrigin: blastPos,
        weaponKind: 'grenade',
      })
    }
  }

  /** Step active barrel ignition fuses & pressurized fuel/flame leak jets moving live with tumbling barrels! */
  private updatePropsAndLeaks(worldDt: number) {
    if (worldDt <= 0) return
    const q = new T.Quaternion()
    const worldPt = new V()
    const worldDir = new V()
    for (const p of this.props) {
      if (p.destroyed || p.streamDisabled) continue
      if (p.ignitedFuse > 0) {
        p.ignitedFuse -= worldDt
        const bp = p.body.translation()
        if (this.rand() < 0.75) {
          this.fx.burst(new V(bp.x, bp.y + 0.35, bp.z), 0xff8a20, 4, 5.2)
          this.fx.smoke(
            new V(bp.x, bp.y + 0.45, bp.z),
            new V((this.rand() - 0.5) * 1.4, 2.2 + this.rand() * 1.4, (this.rand() - 0.5) * 1.4),
            { color: 0x201916, size: 0.28, grow: 0.95, life: 0.65, opacity: 0.56, rise: 1.1 },
          )
        }
        if (p.ignitedFuse <= 0) {
          this.explodeBarrel(p)
          continue
        }
      }

      if (p.leaks.length > 0) {
        const pt = p.body.translation()
        const pr = p.body.rotation()
        q.set(pr.x, pr.y, pr.z, pr.w)
        for (let i = p.leaks.length - 1; i >= 0; i--) {
          const lk = p.leaks[i]
          lk.ttl -= worldDt
          if (lk.ttl <= 0) {
            p.leaks.splice(i, 1)
            continue
          }
          if (!lk.flaming && lk.spillTimer > 0) {
            lk.spillTimer -= worldDt
            if (lk.spillTimer <= 0) {
              lk.spillTimer = -1
              this.fx.addSurfaceDecal(new V(pt.x, 0.02, pt.z), up, {
                tile: 'oil_spill',
                scaleX: 1.05 + this.rand() * 0.45,
                scaleY: 1.05 + this.rand() * 0.45,
                tint: 0xffffff,
              })
            }
          }
          lk.timer -= worldDt
          if (lk.timer <= 0) {
            lk.timer = lk.flaming ? 0.032 : 0.048
            worldPt
              .copy(lk.localPos)
              .applyQuaternion(q)
              .add(new V(pt.x, pt.y, pt.z))
            worldDir.copy(lk.localNormal).applyQuaternion(q).normalize()
            if (lk.flaming) {
              this.fx.line(
                worldPt,
                worldPt.clone().addScaledVector(worldDir, 0.55 + this.rand() * 0.35),
                0xff9c28,
                0.042,
                0.06,
              )
              this.fx.burst(worldPt, 0xff8c1c, 3, 4.8)
            } else {
              // Pressurized dark fuel/oil stream spraying out of bullet puncture!
              this.fx.line(
                worldPt,
                worldPt.clone().addScaledVector(worldDir, 0.32 + this.rand() * 0.2),
                0x282c32,
                0.015,
                0.055,
              )
              this.fx.smoke(
                worldPt,
                worldDir
                  .clone()
                  .multiplyScalar(1.6)
                  .add(new V(0, 0.25, 0)),
                { color: 0x2a2d30, size: 0.1, grow: 0.32, life: 0.38, opacity: 0.32, rise: 0.1 },
              )
            }
          }
        }
      }
    }
  }

  private purgeGoreForDestructible(handle: number, minY?: number) {
    const entry = this.destructibles?.lookupColliderHandle(handle)
    if (!entry) return
    if (entry.kind === 'barrier') {
      for (const st of entry.stages) {
        if (!st.visible) this.gore.removePoolsForParent(st)
      }
      this.gore.clearInOrientedBox(
        entry.worldCenter.x,
        entry.worldCenter.z,
        0.62,
        0.52,
        entry.yaw,
        Math.max(0.05, minY ?? 0.05),
        1.45,
      )
    } else if (entry.kind === 'glass' && entry.stage >= 2) {
      if (!entry.intact.visible) this.gore.removePoolsForParent(entry.intact)
      if (!entry.cracked.visible) this.gore.removePoolsForParent(entry.cracked)
      this.gore.clearInOrientedBox(
        entry.worldCenter.x,
        entry.worldCenter.z,
        entry.width * 0.5 + 0.04,
        0.18,
        entry.yaw,
        entry.worldCenter.y - entry.height * 0.5 - 0.04,
        entry.worldCenter.y + entry.height * 0.5 + 0.04,
      )
    }
  }

  private handleBlastDestructibles(dHits: readonly DestructibleHitResult[], blastPos: Vec, thermal: boolean) {
    let barrierChanged = false
    for (const dh of dHits) {
      if (dh.kind === 'barrier' && dh.stageChanged) {
        barrierChanged = true
        const clearY = this.destructibles.clearHeightForBarrierStage(dh.stage as BarrierStage)
        this.fx.clearDecalsForOwner(dh.colliderHandle, clearY)
        this.purgeGoreForDestructible(dh.colliderHandle, clearY)
        this.fx.barrierCrumbleVfx(
          dh.worldCenter,
          dh.worldCenter.clone().sub(blastPos).normalize(),
          dh.stage,
          thermal,
        )
      } else if (dh.kind === 'glass' && dh.stageChanged) {
        if (dh.isGlassShatter) {
          this.fx.clearDecalsForOwner(dh.colliderHandle)
          this.purgeGoreForDestructible(dh.colliderHandle)
        }
        this.fx.glassShatterVfx(
          dh.worldCenter,
          dh.worldCenter.clone().sub(blastPos).normalize(),
          !!dh.isGlassShatter,
        )
      } else if (dh.kind === 'fixture' && dh.isFixturePop) {
        this.fx.fixturePopVfx(dh.worldCenter)
      }
    }
    if (barrierChanged) this.syncNavBarriers()
  }

  private surfaceDustTint(pos: Vec, normal: Vec, surf: ImpactSurface): number {
    if (surf === 'metal') return OBJECT_IMPACT_CONFIG.surfaceTints.metal
    if (surf === 'glass') return OBJECT_IMPACT_CONFIG.surfaceTints.glass
    if (surf === 'sand') return OBJECT_IMPACT_CONFIG.surfaceTints.sand
    // Dark asphalt road / tarmac slabs vs lighter concrete masonry
    if (Math.abs(normal.y) > 0.72 && pos.y < 0.16) return OBJECT_IMPACT_CONFIG.surfaceTints.asphalt
    if (this.mode === 'airstrike' && pos.y > 0.4 && pos.z < -2.2 && pos.z > -28.5 && pos.x < -4.2) {
      return OBJECT_IMPACT_CONFIG.surfaceTints.darkConcrete
    }
    return OBJECT_IMPACT_CONFIG.surfaceTints.concrete
  }

  /**
   * Probe slightly past a cuboid face edge to detect flush coplanar adjacent walls (e.g. tiled perimeter panels)
   * without allowing decals to overhang past doorways, pillar corners, or exposed top edges!
   */
  private extendCoplanarMargin(
    hitPt: Vec,
    normal: Vec,
    edgeDir: Vec,
    edgeDist: number,
    maxHalfExtent: number,
  ): { margin: number; exposedCorner: boolean } {
    if (edgeDist >= maxHalfExtent) return { margin: edgeDist, exposedCorner: false }
    const probeOrigin = hitPt
      .clone()
      .addScaledVector(edgeDir, edgeDist + 0.024)
      .addScaledVector(normal, 0.045)
    const probeDir = normal.clone().negate()
    const probe = this.rayEnvironment(probeOrigin, probeDir, 0.095)
    if (!probe || !probe.collider.isEnabled()) return { margin: edgeDist, exposedCorner: true }
    const pBody = probe.collider.parent()
    if (pBody?.isDynamic()) return { margin: edgeDist, exposedCorner: true }
    if (
      this.destructibles.isGlassCollider(probe.collider) ||
      this.destructibles.isFixtureCollider(probe.collider)
    ) {
      return { margin: edgeDist, exposedCorner: true }
    }
    const n2 = vec(probe.normal)
    if (n2.dot(normal) < 0.94) return { margin: edgeDist, exposedCorner: true }
    const hit2 = probeOrigin.clone().addScaledVector(probeDir, probe.timeOfImpact)
    if (Math.abs(hit2.sub(hitPt).dot(normal)) > 0.038) return { margin: edgeDist, exposedCorner: true }

    // Coplanar neighbor exists! Verify whether surface continues all the way to maxHalfExtent (otherwise stop halfway).
    const farOrigin = hitPt.clone().addScaledVector(edgeDir, maxHalfExtent).addScaledVector(normal, 0.045)
    const farProbe = this.rayEnvironment(farOrigin, probeDir, 0.095)
    if (farProbe && vec(farProbe.normal).dot(normal) >= 0.94) {
      const farHit = farOrigin.clone().addScaledVector(probeDir, farProbe.timeOfImpact)
      if (Math.abs(farHit.sub(hitPt).dot(normal)) <= 0.042) {
        return { margin: maxHalfExtent, exposedCorner: false }
      }
    }
    const midDist = Math.min(maxHalfExtent, (edgeDist + maxHalfExtent) * 0.5)
    const midOrigin = hitPt.clone().addScaledVector(edgeDir, midDist).addScaledVector(normal, 0.045)
    const midProbe = this.rayEnvironment(midOrigin, probeDir, 0.095)
    if (midProbe && vec(midProbe.normal).dot(normal) >= 0.94) {
      return { margin: midDist, exposedCorner: false }
    }
    return { margin: Math.min(maxHalfExtent, edgeDist + 0.02), exposedCorner: false }
  }

  /**
   * Compute exact surface support clip-bounds `[left, right, down, up]` in face-aligned `(faceU, faceV)` coordinates
   * for ANY static collider, plus optional 90-degree exposed corner-wrap chip data for pillars/walls/doorways!
   */
  private computeStaticDecalSupport(
    hitCollider: R.Collider,
    hitPt: Vec,
    envNormal: Vec,
    maxHalfExtent: number,
  ): {
    clip: DecalClipSupport
    canPlaceDecal?: boolean
    cornerWrap?: { pos: Vec; normal: Vec; clip: DecalClipSupport; cornerDir: Vec }
  } {
    const worldN = envNormal.clone()
    if (worldN.lengthSq() < 1e-6) worldN.set(0, 1, 0)
    else worldN.normalize()

    if (hitCollider.shapeType() === R.ShapeType.Cuboid) {
      const he = hitCollider.halfExtents()
      const tr = hitCollider.translation()
      const rot = hitCollider.rotation()
      const qCol = new T.Quaternion(rot.x, rot.y, rot.z, rot.w)
      const qInv = qCol.clone().invert()
      const localPt = new V(hitPt.x - tr.x, hitPt.y - tr.y, hitPt.z - tr.z).applyQuaternion(qInv)
      const localN = worldN.clone().applyQuaternion(qInv)

      const ax = Math.abs(localN.x)
      const ay = Math.abs(localN.y)
      const az = Math.abs(localN.z)
      let lu: Vec
      let lv: Vec
      let ln: Vec
      let u = 0
      let v = 0
      let uHalf = 0
      let vHalf = 0
      let depthHalf = 0

      if (ax >= ay && ax >= az) {
        const s = localN.x >= 0 ? 1 : -1
        ln = new V(s, 0, 0)
        lu = new V(0, 0, -s)
        lv = new V(0, 1, 0)
        u = -s * localPt.z
        v = localPt.y
        uHalf = he.z
        vHalf = he.y
        depthHalf = he.x
      } else if (ay >= ax && ay >= az) {
        const s = localN.y >= 0 ? 1 : -1
        ln = new V(0, s, 0)
        lu = new V(1, 0, 0)
        lv = new V(0, 0, -s)
        u = localPt.x
        v = -s * localPt.z
        uHalf = he.x
        vHalf = he.z
        depthHalf = he.y
      } else {
        const s = localN.z >= 0 ? 1 : -1
        ln = new V(0, 0, s)
        lu = new V(s, 0, 0)
        lv = new V(0, 1, 0)
        u = s * localPt.x
        v = localPt.y
        uHalf = he.x
        vHalf = he.y
        depthHalf = he.z
      }

      const faceU = lu.clone().applyQuaternion(qCol).normalize()
      const faceV = lv.clone().applyQuaternion(qCol).normalize()
      const faceN = ln.clone().applyQuaternion(qCol).normalize()
      const BEVEL = 0.006

      const rawL = Math.max(0, u + uHalf - BEVEL)
      const rawR = Math.max(0, uHalf - u - BEVEL)
      const rawD = Math.max(0, v + vHalf - BEVEL)
      const rawU = Math.max(0, vHalf - v - BEVEL)

      const resL = this.extendCoplanarMargin(hitPt, faceN, faceU.clone().negate(), rawL, maxHalfExtent)
      const resR = this.extendCoplanarMargin(hitPt, faceN, faceU, rawR, maxHalfExtent)
      const resD = this.extendCoplanarMargin(hitPt, faceN, faceV.clone().negate(), rawD, maxHalfExtent)
      const resU = this.extendCoplanarMargin(hitPt, faceN, faceV, rawU, maxHalfExtent)

      const clip: DecalClipSupport = {
        faceU,
        faceV,
        left: resL.margin,
        right: resR.margin,
        down: resD.margin,
        up: resU.margin,
      }

      // Detect closest exposed 90° corner to wrap a chipped bite cleanly onto the adjacent perpendicular face!
      let cornerWrap: { pos: Vec; normal: Vec; clip: DecalClipSupport; cornerDir: Vec } | undefined
      const cwCfg = OBJECT_IMPACT_CONFIG.cornerWrap
      if (depthHalf * 2 >= cwCfg.minThickness) {
        type Cand = {
          dist: number
          exposed: boolean
          sideN: Vec
          sideU: Vec
          sideV: Vec
          edgeAlong: number
          sDown: number
          sUp: number
        }
        const cands: Cand[] = [
          {
            dist: resL.margin,
            exposed: resL.exposedCorner,
            sideN: faceU.clone().negate(),
            sideU: faceN.clone(),
            sideV: faceV.clone(),
            edgeAlong: resL.margin,
            sDown: resD.margin,
            sUp: resU.margin,
          },
          {
            dist: resR.margin,
            exposed: resR.exposedCorner,
            sideN: faceU.clone(),
            sideU: faceN.clone().negate(),
            sideV: faceV.clone(),
            edgeAlong: resR.margin,
            sDown: resD.margin,
            sUp: resU.margin,
          },
          {
            dist: resU.margin,
            exposed: resU.exposedCorner,
            sideN: faceV.clone(),
            sideU: faceU.clone(),
            sideV: faceN.clone().negate(),
            edgeAlong: resU.margin,
            sDown: resL.margin,
            sUp: resR.margin,
          },
        ]
        let best: Cand | undefined
        for (const c of cands) {
          if (c.exposed && c.dist < maxHalfExtent * cwCfg.edgeRatio && (!best || c.dist < best.dist)) {
            best = c
          }
        }
        if (best) {
          const insetDepth = Math.min(0.022, depthHalf * 0.5)
          const sidePos = hitPt
            .clone()
            .addScaledVector(best.sideN, best.edgeAlong + BEVEL)
            .addScaledVector(faceN, -insetDepth)
          // Right-handed (sideU × sideV = sideN) verified for left (-faceU), right (+faceU), and top (+faceV) corners!
          const sideU = best.sideU.clone().normalize()
          const sideV = new V().crossVectors(best.sideN, sideU).normalize()
          const uDot = best.sideN.dot(faceU)
          const isHorizEdge = Math.abs(uDot) > 0.5
          const sideLeft = isHorizEdge
            ? uDot > 0
              ? insetDepth
              : depthHalf * 2 - insetDepth - BEVEL
            : best.sDown
          const sideRight = isHorizEdge
            ? uDot > 0
              ? depthHalf * 2 - insetDepth - BEVEL
              : insetDepth
            : best.sUp
          const sideDown = isHorizEdge ? best.sDown : insetDepth
          const sideUp = isHorizEdge ? best.sUp : depthHalf * 2 - insetDepth - BEVEL
          cornerWrap = {
            pos: sidePos,
            normal: best.sideN,
            clip: {
              faceU: sideU,
              faceV: sideV,
              left: Math.max(0.01, sideLeft),
              right: Math.max(0.01, sideRight),
              down: Math.max(0.01, sideDown),
              up: Math.max(0.01, sideUp),
            },
            cornerDir: best.sideN.clone().add(faceN).normalize(),
          }
        }
      }
      return { clip, cornerWrap }
    }

    // Fallback for non-cuboid surfaces (rock/spire trimeshes, crater trimeshes, heightfields):
    // tightly probe coplanar support in 4 directions so decals NEVER overhang curved rock edges into mid-air!
    const refUp = Math.abs(worldN.y) > 0.9 ? new V(0, 0, 1) : new V(0, 1, 0)
    const faceU = new V().crossVectors(refUp, worldN).normalize()
    const faceV = new V().crossVectors(worldN, faceU).normalize()
    const negN = worldN.clone().negate()
    const probeDist = 0.06
    const maxPlaneDrop = 0.032
    const hasCoplanarSupport = (dir: Vec, span: number) => {
      const origin = hitPt.clone().addScaledVector(dir, span).addScaledVector(worldN, probeDist)
      const hit = this.rayEnvironment(origin, negN, probeDist + maxPlaneDrop + 0.02)
      if (!hit) return false
      if (Math.abs(hit.timeOfImpact - probeDist) > maxPlaneDrop) return false
      const hnDot = hit.normal.x * worldN.x + hit.normal.y * worldN.y + hit.normal.z * worldN.z
      return hnDot >= 0.45
    }
    const probeSpan = (dir: Vec) => {
      if (hasCoplanarSupport(dir, maxHalfExtent)) return maxHalfExtent
      if (hasCoplanarSupport(dir, maxHalfExtent * 0.6)) return maxHalfExtent * 0.6
      if (hasCoplanarSupport(dir, maxHalfExtent * 0.3)) return maxHalfExtent * 0.3
      return 0.008
    }
    const left = probeSpan(faceU.clone().negate())
    const right = probeSpan(faceU)
    const down = probeSpan(faceV.clone().negate())
    const up = probeSpan(faceV)
    const minSupportedSpan = Math.min(0.038, maxHalfExtent * 0.45)
    return {
      clip: {
        faceU,
        faceV,
        left,
        right,
        down,
        up,
      },
      canPlaceDecal: left + right >= minSupportedSpan && down + up >= minSupportedSpan,
    }
  }

  /**
   * Apply weapon- and surface-specific environmental impact visuals & progressive structural destruction:
   * - Static geometry (concrete walls, pillars, containers, sand) receives surface-clipped 3D-parallax PBR decals,
   *   90° corner-wrap edge chipping, oblique grazing keyholes/ricochets, and cumulative surface chewing.
   * - Destructible Concrete Barriers snap impacts onto their TRUE visual surface, purge stale decals when chunks break,
   *   spark off exposed rebar, and degrade across 4 visual+physical stages.
   * - Destructible Bunker Glass Panes clip crack decals inside mullions and purge them cleanly on full shatter.
   * - Dynamic props (fuel barrels & supply crates) receive curved barrel / clipped crate decals that ride with physics!
   */
  private applyEnvironmentImpact(
    hitPt: Vec,
    envNormal: Vec,
    rayDir: Vec,
    hitCollider: R.Collider,
    weapon: WeaponImpactKind,
    opts: {
      power?: number
      tangent?: Vec | null
      playAudio?: boolean
      electric?: boolean
      reducedParticles?: boolean
      skipStructureDamage?: boolean
      attackerTeam?: SoldierTeam
    } = {},
  ) {
    if (!hitCollider.isValid() || !hitCollider.isEnabled()) return
    const body = hitCollider.parent()
    const prop = body?.isDynamic() ? this.props.find((p) => !p.destroyed && p.body === body) : undefined
    if (body?.isDynamic() && !prop) return
    const power = opts.power ?? 1
    const hitDist = hitPt.distanceTo(this.eye)
    const floorY = this.nav.elevationAt(hitPt.x, hitPt.z)

    // Compute physically grounded grazing incidence angle, surface projection & reflection vector!
    const normUnit = envNormal.lengthSq() > 1e-6 ? envNormal.clone().normalize() : new V(0, 1, 0)
    const dirUnit = rayDir.lengthSq() > 1e-6 ? rayDir.clone().normalize() : normUnit.clone().negate()
    const cosTheta = T.MathUtils.clamp(-dirUnit.dot(normUnit), 0, 1)
    const projDir = dirUnit.clone().addScaledVector(normUnit, -dirUnit.dot(normUnit))
    const grazeTangent = projDir.lengthSq() > 1e-5 ? projDir.normalize() : null
    const reflectDir = dirUnit
      .clone()
      .addScaledVector(normUnit, -2 * dirUnit.dot(normUnit))
      .normalize()

    if (prop) {
      prop.sleepSynced = false
      const pt = prop.body.translation()
      const pr = prop.body.rotation()
      prop.model.position.set(pt.x, pt.y, pt.z)
      prop.model.quaternion.set(pr.x, pr.y, pr.z, pr.w)
      prop.model.updateMatrixWorld(true)
      this._invMat.copy(prop.model.matrixWorld).invert()
      const localPt = hitPt.clone().applyMatrix4(this._invMat)
      const localNorm = normUnit.clone().transformDirection(this._invMat)
      if (localNorm.lengthSq() < 1e-6) localNorm.set(0, 0, 1)
      else localNorm.normalize()
      const localDir = dirUnit.clone().transformDirection(this._invMat).normalize()
      const localTan =
        opts.tangent && opts.tangent.lengthSq() > 1e-6
          ? opts.tangent.clone().transformDirection(this._invMat).normalize()
          : null

      const resolved = resolveSurfaceImpact(weapon, 'metal', power)
      const grazing = resolveGrazingProfile(cosTheta, weapon, 'metal')

      if (prop.isBarrel) {
        const R_BARREL = 0.384
        const isSide = Math.abs(localNorm.y) < 0.7
        const sx = Math.min(0.38, resolved.scaleX)
        const sy = Math.min(0.38, resolved.scaleY)
        const maxLocalY = Math.max(0.08, 0.47 - sy * 0.5)
        if (isSide) {
          const rad = Math.hypot(localPt.x, localPt.z)
          if (rad > 1e-4) {
            localNorm.set(localPt.x / rad, 0, localPt.z / rad)
          } else {
            localNorm.set(localNorm.x, 0, localNorm.z)
            if (localNorm.lengthSq() < 1e-4) localNorm.set(0, 0, 1)
            else localNorm.normalize()
          }
          localPt.set(
            localNorm.x * R_BARREL,
            T.MathUtils.clamp(localPt.y, -maxLocalY, maxLocalY),
            localNorm.z * R_BARREL,
          )
        } else {
          const s = localNorm.y >= 0 ? 1 : -1
          localNorm.set(0, s, 0)
          const maxLidR = Math.max(0.06, 0.34 - Math.max(sx, sy) * 0.5)
          const r = Math.hypot(localPt.x, localPt.z)
          if (r > maxLidR) {
            localPt.x *= maxLidR / r
            localPt.z *= maxLidR / r
          }
          localPt.y = s * 0.525
        }

        this.fx.attachPropDecal(prop.model, localPt, localNorm, resolved.tile, {
          scaleX: sx,
          scaleY: sy,
          localTangent: resolved.alignToTangent ? localTan : null,
          glow: resolved.glow,
          curvedBarrel: isSide && !resolved.alignToTangent,
        })

        // High-caliber .50 BMG and M-90 Railgun punch CLEAN THROUGH steel barrels with a curved opposite-side exit breach!
        if (resolved.passThroughBarrel && isSide && resolved.exitTile) {
          const a = localDir.x * localDir.x + localDir.z * localDir.z
          if (a > 0.04) {
            const b = 2 * (localPt.x * localDir.x + localPt.z * localDir.z)
            const tExit = -b / a
            if (tExit > 0.16 && tExit < 0.85) {
              const ex = localPt.x + localDir.x * tExit
              const ey = localPt.y + localDir.y * tExit
              const ez = localPt.z + localDir.z * tExit
              if (Math.abs(ey) <= 0.44) {
                const eRad = Math.hypot(ex, ez)
                if (eRad > 1e-4) {
                  const exitNorm = new V(ex / eRad, 0, ez / eRad)
                  const es = Math.min(0.38, resolved.exitScale ?? sx * 1.18)
                  const exitMaxY = Math.max(0.08, 0.47 - es * 0.5)
                  const exitPt = new V(
                    exitNorm.x * R_BARREL,
                    T.MathUtils.clamp(ey, -exitMaxY, exitMaxY),
                    exitNorm.z * R_BARREL,
                  )
                  this.fx.attachPropDecal(prop.model, exitPt, exitNorm, resolved.exitTile, {
                    scaleX: es,
                    scaleY: es,
                    glow: resolved.glow,
                    curvedBarrel: true,
                  })
                  const worldExit = exitPt.clone().applyMatrix4(prop.model.matrixWorld)
                  this.fx.burst(worldExit, weapon === 'm90' ? 0x62f8ff : 0xffb848, 10, 6.5)
                }
              }
            }
          }
        }
      } else {
        // Heavy supply crate: snap cleanly onto outer face & strictly clamp inside steel corner posts (±0.56)!
        const sx = Math.min(0.58, resolved.scaleX)
        const sy = Math.min(0.58, resolved.scaleY)
        const halfSpan = Math.max(sx, sy) * 0.5
        const lim = Math.max(0.12, 0.55 - halfSpan)
        const ax = Math.abs(localNorm.x)
        const ay = Math.abs(localNorm.y)
        const az = Math.abs(localNorm.z)
        if (ax >= ay && ax >= az) {
          const s = localNorm.x >= 0 ? 1 : -1
          localNorm.set(s, 0, 0)
          localPt.set(
            s * 0.618,
            T.MathUtils.clamp(localPt.y, -lim, lim),
            T.MathUtils.clamp(localPt.z, -lim, lim),
          )
        } else if (ay >= ax && ay >= az) {
          const s = localNorm.y >= 0 ? 1 : -1
          localNorm.set(0, s, 0)
          localPt.set(
            T.MathUtils.clamp(localPt.x, -lim, lim),
            s * 0.608,
            T.MathUtils.clamp(localPt.z, -lim, lim),
          )
        } else {
          const s = localNorm.z >= 0 ? 1 : -1
          localNorm.set(0, 0, s)
          localPt.set(
            T.MathUtils.clamp(localPt.x, -lim, lim),
            T.MathUtils.clamp(localPt.y, -lim, lim),
            s * 0.618,
          )
        }
        this.fx.attachPropDecal(prop.model, localPt, localNorm, resolved.tile, {
          scaleX: sx,
          scaleY: sy,
          localTangent: resolved.alignToTangent ? localTan : null,
          glow: resolved.glow,
        })
      }

      // Emit surface sparks/smoke/debris/flash/audio without placing a floating world-space decal!
      this.fx.weaponSurfaceImpact(hitPt, normUnit, 'metal', weapon, {
        power,
        tangent: opts.tangent ?? grazeTangent,
        placeDecal: false,
        playAudio: opts.playAudio,
        electric: opts.electric,
        reducedParticles: opts.reducedParticles,
        grazing,
        reflectDir,
        floorY,
      })

      // Apply weapon-differentiated structural prop damage (dents, leaks, shatter, cleave, or barrel ignition!)
      if (!opts.skipStructureDamage) {
        this.damageProp(prop, hitPt, localPt, localNorm, dirUnit, weapon, hitDist)
      }
      return
    }

    // Check Aegis Mk-IV Orbital Drop Pod / Hard-Light Tactical Cover Plinth colliders!
    const podHit = this.reinforcements.registerPodColliderImpact(
      hitCollider,
      hitPt,
      this.fx,
      opts.playAudio !== false,
    )
    if (podHit) {
      if (podHit === 'capsule') {
        const capGrazing = resolveGrazingProfile(cosTheta, weapon, 'metal')
        this.fx.weaponSurfaceImpact(hitPt, normUnit, 'metal', weapon, {
          power,
          tangent: opts.tangent ?? grazeTangent,
          placeDecal: false,
          playAudio: opts.playAudio,
          electric: opts.electric || weapon === 'arc',
          reducedParticles: opts.reducedParticles,
          grazing: capGrazing,
          reflectDir,
          floorY,
        })
      }
      return
    }

    // Check Open-World Stronghold destructible subsystems & automated sentry turrets!
    const shHit = this.sector.stronghold?.lookupCollider(hitCollider)
    if (shHit) {
      const shGrazing = resolveGrazingProfile(cosTheta, weapon, 'metal')
      this.fx.weaponSurfaceImpact(hitPt, normUnit, 'metal', weapon, {
        power,
        tangent: opts.tangent ?? grazeTangent,
        placeDecal: false,
        playAudio: opts.playAudio,
        electric: opts.electric || weapon === 'arc',
        reducedParticles: opts.reducedParticles,
        grazing: shGrazing,
        reflectDir,
        floorY,
      })
      if (!opts.skipStructureDamage && this.sector.stronghold) {
        const attackerTeam: SoldierTeam = opts.attackerTeam ?? 'friendly'
        const dmg = resolveHardwareDamage(weapon, hitDist, false)
        if (shHit.kind === 'subsystem') {
          const nodeHostile = shHit.node.state !== 'captured'
          const allowHit =
            (attackerTeam === 'friendly' && nodeHostile) ||
            (attackerTeam === 'enemy' && !nodeHostile && shHit.node.kind !== 'core')
          if (allowHit) {
            const res = this.sector.stronghold.damageSubsystem(shHit.node, dmg, this.fx)
            if (res) this.handleSubsystemHit(res)
          }
        } else {
          const res = this.sector.stronghold.damageTurret(
            shHit.turret,
            dmg,
            { isEye: shHit.isEye, emp: weapon === 'arc', attackerTeam },
            this.fx,
          )
          if (res) this.handleTurretHit(res)
        }
      }
      return
    }

    // Check Sector 06 Mid-Corridor Relay/Clone-Fab Outposts, Minor POI Harvester/Sensor Cores & Syndicate QRF Columns!
    const owLive = this.sector.openWorld
    if (owLive) {
      const relayLm = owLive.streamer.lookupRelayColliderHandle(hitCollider.handle)
      if (relayLm && !relayLm.relayDestroyed) {
        this.fx.weaponSurfaceImpact(hitPt, normUnit, 'metal', weapon, {
          power,
          tangent: opts.tangent ?? grazeTangent,
          placeDecal: false,
          playAudio: opts.playAudio,
          electric: true,
          reducedParticles: opts.reducedParticles,
          reflectDir,
          floorY,
        })
        if (!opts.skipStructureDamage && (opts.attackerTeam ?? 'friendly') === 'friendly') {
          const dmg = resolveHardwareDamage(weapon, hitDist, false)
          this.damageRelayLandmark(relayLm.id, dmg, hitPt)
        }
        return
      }
      const poiTarget = owLive.streamer.lookupPoiTargetColliderHandle(hitCollider.handle)
      if (poiTarget && !poiTarget.targetDestroyed) {
        this.fx.weaponSurfaceImpact(hitPt, normUnit, 'metal', weapon, {
          power,
          tangent: opts.tangent ?? grazeTangent,
          placeDecal: false,
          playAudio: opts.playAudio,
          electric: true,
          reducedParticles: opts.reducedParticles,
          reflectDir,
          floorY,
        })
        if (!opts.skipStructureDamage && (opts.attackerTeam ?? 'friendly') === 'friendly') {
          const dmg = resolveHardwareDamage(weapon, hitDist, false)
          this.damageMinorPoiCore(poiTarget.blueprint.id, dmg, hitPt)
        }
        return
      }
      const convoyHit = owLive.events.lookupConvoyCollider(hitCollider.handle)
      if (convoyHit) {
        this.fx.weaponSurfaceImpact(hitPt, normUnit, 'metal', weapon, {
          power,
          tangent: opts.tangent ?? grazeTangent,
          placeDecal: false,
          playAudio: opts.playAudio,
          electric: opts.electric || weapon === 'arc',
          reducedParticles: opts.reducedParticles,
          reflectDir,
          floorY,
        })
        if (!opts.skipStructureDamage && (opts.attackerTeam ?? 'friendly') === 'friendly') {
          const dmg = resolveHardwareDamage(weapon, hitDist, false)
          owLive.events.damageConvoy(convoyHit, dmg, this.fx)
          const pct = Math.ceil((convoyHit.hp / convoyHit.maxHp) * 100)
          this.setHitFeedback(`SYNDICATE QRF COLUMN · ${pct}%`, false, false, 'armor')
        }
        return
      }
    }

    // Check first-class destructible range structures (concrete barriers, bunker glass panes, floodlights/beacons!)
    const dEntry = this.destructibles.lookupCollider(hitCollider)
    if (dEntry) {
      if (opts.skipStructureDamage) {
        if (dEntry.kind === 'barrier' && dEntry.stage < 3) {
          const bSup = this.destructibles.resolveBarrierSurfaceHit(dEntry, hitPt, normUnit)
          if (bSup.accept) {
            const grazing = resolveGrazingProfile(cosTheta, weapon, 'concrete')
            this.fx.weaponSurfaceImpact(bSup.snappedPos, bSup.snappedNormal, 'concrete', weapon, {
              power,
              tangent: opts.tangent ?? grazeTangent,
              placeDecal: true,
              playAudio: false,
              electric: opts.electric,
              reducedParticles: opts.reducedParticles,
              clip: bSup,
              ownerId: dEntry.collider.handle,
              surfaceTint: OBJECT_IMPACT_CONFIG.surfaceTints.concrete,
              grazing,
              reflectDir,
              floorY,
              extraChipColor: bSup.isHazardBand ? 0xeb9218 : undefined,
            })
          } else if (bSup.hitRebar) {
            this.fx.rebarSparkVfx(hitPt, normUnit, reflectDir, false)
          }
        }
        return
      }
      const dHit = this.destructibles.applyHit(hitCollider, weapon, hitDist)
      if (!dHit) return
      if (dHit.kind === 'fixture') {
        this.fx.fixturePopVfx(dHit.worldCenter)
        return
      }
      if (dEntry.kind === 'glass') {
        if (dHit.isGlassShatter) {
          // Purge any cracked decals & blood previously stamped on this glass pane so ZERO decals float in the open window!
          this.fx.clearDecalsForOwner(dEntry.collider.handle)
          this.purgeGoreForDestructible(dEntry.collider.handle)
          this.fx.lastDecalTile = 'glass_shatter'
          this.fx.lastImpactWeapon = weapon
          this.fx.glassShatterVfx(hitPt, normUnit, true)
          this.emitMissionNoise(hitPt, 14, true)
          return
        }
        // Cracked pane (Stage 1): stamp surface-clipped glass_shatter decal inside window mullions!
        const gSup = this.destructibles.resolveGlassSurfaceHit(dEntry, hitPt, normUnit)
        this.fx.weaponSurfaceImpact(gSup.snappedPos, gSup.snappedNormal, 'glass', weapon, {
          power,
          tangent: opts.tangent,
          placeDecal: gSup.accept,
          playAudio: false,
          electric: opts.electric,
          reducedParticles: opts.reducedParticles,
          clip: gSup,
          ownerId: dEntry.collider.handle,
          floorY,
        })
        this.fx.glassShatterVfx(hitPt, normUnit, false)
        return
      }
      if (dEntry.kind === 'barrier') {
        // Immediately purge stale decals & blood above the newly fractured concrete height so ZERO decals ever float over broken barriers!
        if (dHit.stageChanged) {
          const clearY = this.destructibles.clearHeightForBarrierStage(dEntry.stage)
          this.fx.clearDecalsForOwner(dEntry.collider.handle, clearY)
          this.purgeGoreForDestructible(dEntry.collider.handle, clearY)
        }
        const bSup = this.destructibles.resolveBarrierSurfaceHit(dEntry, hitPt, normUnit)
        const grazing = resolveGrazingProfile(cosTheta, weapon, 'concrete')
        if (bSup.hitRebar && !dHit.stageChanged) {
          this.fx.rebarSparkVfx(hitPt, normUnit, reflectDir, opts.playAudio ?? true)
        } else {
          this.fx.weaponSurfaceImpact(
            bSup.accept ? bSup.snappedPos : hitPt,
            bSup.accept ? bSup.snappedNormal : normUnit,
            'concrete',
            weapon,
            {
              power,
              tangent: opts.tangent ?? grazeTangent,
              placeDecal: !dHit.destroyed && bSup.accept,
              playAudio: !dHit.stageChanged && (opts.playAudio ?? true),
              electric: opts.electric,
              reducedParticles: opts.reducedParticles,
              clip: bSup.accept ? bSup : undefined,
              ownerId: dEntry.collider.handle,
              surfaceTint: OBJECT_IMPACT_CONFIG.surfaceTints.concrete,
              grazing,
              reflectDir,
              floorY,
              extraChipColor: bSup.isHazardBand ? 0xeb9218 : undefined,
            },
          )
        }
        if (dHit.stageChanged) {
          this.syncNavBarriers()
          this.fx.barrierCrumbleVfx(dHit.worldCenter, normUnit, dHit.stage, dHit.thermal)
        } else if (dHit.chipScale >= 1.2 && !opts.reducedParticles) {
          this.fx.spawnSlabs(
            hitPt,
            normUnit,
            bSup.isHazardBand ? [0xe65c19, 0xefa218, 0xcec3b0] : [0xcec3b0, 0x9c9488],
            3,
            4.4,
            0.58,
            0.95,
            floorY,
          )
        }
      }
      return
    }

    // Static world architecture (concrete walls, pillars, doorways, containers, rocks, asphalt, desert sand)
    const isScatterRock = !!owLive?.scatter.isScatterCollider(hitCollider.handle)
    const surf = this.impactSurfaceAt(hitPt, normUnit, false, hitCollider)
    const grazing = resolveGrazingProfile(cosTheta, weapon, surf)
    const resolved = resolveSurfaceImpact(weapon, surf, power)
    const maxHalf = Math.max(resolved.scaleX * grazing.stretchX, resolved.scaleY) * 0.65
    const support = this.computeStaticDecalSupport(hitCollider, hitPt, normUnit, maxHalf)
    const ownerId = isScatterRock
      ? hitCollider.handle
      : this.sector.isBaseCollider?.(hitCollider)
        ? BASE_DECAL_OWNER
        : 0
    const surfTint = isScatterRock ? 0xa66a44 : this.surfaceDustTint(hitPt, normUnit, surf)

    this.fx.weaponSurfaceImpact(hitPt, normUnit, surf, weapon, {
      power,
      tangent: opts.tangent ?? (grazing.isGrazing ? grazeTangent : null),
      placeDecal: support.canPlaceDecal !== false,
      playAudio: opts.playAudio,
      electric: opts.electric,
      reducedParticles: opts.reducedParticles,
      clip: support.clip,
      ownerId,
      surfaceTint: surfTint,
      grazing,
      reflectDir,
      floorY,
    })

    // Exposed 90-degree corner-wrap chipping (pillars, doorways, wall corners!): chips cleanly around the edge!
    if (
      support.cornerWrap &&
      (surf === 'concrete' || surf === 'metal') &&
      cosTheta >= OBJECT_IMPACT_CONFIG.cornerWrap.minCos &&
      !opts.reducedParticles
    ) {
      const cw = support.cornerWrap
      const sideScale = OBJECT_IMPACT_CONFIG.cornerWrap.sideScaleMul
      this.fx.addSurfaceDecal(cw.pos, cw.normal, {
        tile: resolved.tile,
        scaleX: resolved.scaleX * sideScale,
        scaleY: resolved.scaleY * sideScale,
        tint: surfTint,
        glow: resolved.glow,
        clip: cw.clip,
        ownerId,
      })
      this.fx.spawnDebris(
        cw.pos,
        cw.cornerDir,
        surf === 'metal' ? 0x9aa6b2 : surfTint,
        weapon === 'k50' || weapon === 'm90' ? 6 : 3,
        5.0,
        0.72,
        floorY,
      )
    }
  }

  private attachPartWound(
    b: AnatomicalTarget,
    partObj: T.Object3D,
    subPart: HitSubPart,
    worldPoint: Vec,
    worldNormal: Vec,
    worldDir: Vec,
    weapon: WeaponImpactKind,
    opts: {
      scaleMul?: number
      cqbShotgun?: boolean
      armorSurface?: boolean
      slashTangent?: Vec | null
      allowExit?: boolean
      extraPoints?: { point: Vec; normal: Vec }[]
    } = {},
  ) {
    partObj.updateWorldMatrix(true, false)
    this._invMat.copy(partObj.matrixWorld).invert()
    const localPt = worldPoint.clone().applyMatrix4(this._invMat)
    const localNormal = worldNormal.clone().transformDirection(this._invMat)
    if (localNormal.lengthSq() < 1e-6) localNormal.set(0, 0, 1)
    else localNormal.normalize()
    const localDir = worldDir.clone().transformDirection(this._invMat)
    if (localDir.lengthSq() < 1e-6) localDir.set(0, 0, -1)
    else localDir.normalize()
    const localTan =
      opts.slashTangent && opts.slashTangent.lengthSq() > 1e-6
        ? opts.slashTangent.clone().transformDirection(this._invMat).normalize()
        : null

    const heavyScale = b.role === 'heavy' ? 1.09 : b.role === 'recon' ? 0.96 : 1
    const bounds = renderedPartBounds(
      subPart,
      heavyScale,
      subPart === 'body' && b.spec.plateMax > 0 && b.model.plateIntact.visible,
    )
    const snapped = snapWoundAndComputeExit(localPt, localNormal, localDir, bounds)

    // Clear front lower mag pouches on recon/unplated torsos & project back exit wounds onto rear backpack!
    if (subPart === 'body') {
      if (snapped.entryNormal.z > 0.5 && snapped.entryPt.y < 0.16 && Math.abs(snapped.entryPt.x) < 0.16) {
        snapped.entryPt.z = Math.max(snapped.entryPt.z, 0.194 * heavyScale)
      }
      if (snapped.exitPt && snapped.exitNormal && snapped.exitNormal.z < -0.5) {
        const packHalfW =
          b.role === 'director'
            ? 0.215
            : b.role === 'heavy'
              ? 0.2
              : b.role === 'medic'
                ? 0.175
                : b.role === 'recon'
                  ? 0.132
                  : 0.16
        const inPackY = snapped.exitPt.y >= 0.08 && snapped.exitPt.y <= 0.44
        if (inPackY && Math.abs(snapped.exitPt.x) <= packHalfW - 0.03) {
          const packBackZ =
            b.role === 'director'
              ? -0.215
              : b.role === 'heavy'
                ? -0.362
                : b.role === 'medic'
                  ? -0.335
                  : b.role === 'recon'
                    ? -0.272
                    : b.role === 'marksman'
                      ? -0.288
                      : -0.305
          snapped.exitPt.z = packBackZ
        } else if (inPackY && Math.abs(snapped.exitPt.x) < packHalfW + 0.035) {
          // Avoid straddling the backpack side seam: seat cleanly onto the shirt back beside the pack!
          snapped.exitPt.x = Math.sign(snapped.exitPt.x || 1) * (packHalfW + 0.04)
        }
      }
    }
    if (opts.armorSurface && subPart === 'head') {
      // Seat ballistic helmet marks cleanly on the upper helmet shell rather than down over the face
      snapped.entryPt.multiplyScalar(1.14)
      snapped.entryPt.y = T.MathUtils.clamp(snapped.entryPt.y, 0.195, 0.305)
    }

    const resolved = resolveBodyWound(weapon, {
      cqbShotgun: opts.cqbShotgun,
      armorSurface: opts.armorSurface,
    })
    // Fit elongated slash wounds proportionally to limb/head widths so slashes never overhang into thin air!
    const partFitMul =
      resolved.alignToTangent && subPart !== 'body'
        ? subPart === 'head'
          ? 0.52
          : subPart === 'pelvis'
            ? 0.82
            : 0.44
        : subPart === 'armR' || subPart === 'armL' || subPart === 'forearmR' || subPart === 'forearmL'
          ? 0.72
          : subPart === 'legR' || subPart === 'legL' || subPart === 'shinR' || subPart === 'shinL'
            ? 0.8
            : 1
    const scale = resolved.scale * (opts.scaleMul ?? 1) * partFitMul
    const allowExit =
      (opts.allowExit ?? true) &&
      !opts.armorSurface &&
      !!resolved.exitKind &&
      !!snapped.exitPt &&
      !!snapped.exitNormal

    let extraPellets: { localPos: Vec; localNormal: Vec }[] | undefined
    if (opts.extraPoints && opts.extraPoints.length > 0) {
      extraPellets = []
      for (const ep of opts.extraPoints) {
        const lp = ep.point.clone().applyMatrix4(this._invMat)
        const ln = ep.normal.clone().transformDirection(this._invMat)
        if (ln.lengthSq() < 1e-6) ln.copy(localNormal)
        else ln.normalize()
        const epSnap = snapWoundAndComputeExit(lp, ln, localDir, bounds)
        if (epSnap.entryPt.distanceTo(snapped.entryPt) > 0.025) {
          extraPellets.push({ localPos: epSnap.entryPt, localNormal: epSnap.entryNormal })
        }
      }
    }

    return this.gore.attachDetailedWound(partObj, {
      kind: resolved.kind,
      localPos: snapped.entryPt,
      localNormal: snapped.entryNormal,
      scale,
      localTangent: resolved.alignToTangent ? localTan : null,
      exitKind: allowExit ? resolved.exitKind : undefined,
      exitPos: allowExit ? snapped.exitPt : null,
      exitNormal: allowExit ? snapped.exitNormal : null,
      exitScale: allowExit ? (resolved.exitScale ?? scale * 1.3) * (opts.scaleMul ?? 1) : undefined,
      extraPellets,
    })
  }

  private sprayExitSplatter(
    point: Vec,
    dir: Vec,
    scale: number,
    thermal = false,
    electric = false,
    bladeTangent?: Vec | null,
    weapon: WeaponImpactKind = 'vx07',
    lethal = true,
  ) {
    const prof = WEAPON_BLOOD_PROFILES[weapon] ?? WEAPON_BLOOD_PROFILES.vx07
    if (!thermal && !electric && prof.corpsePoolMode === 'blunt') return

    const wallRange = lethal ? prof.lethalWallRange : prof.nonVitalWallRange
    const isRailgun = weapon === 'm90' && !thermal
    const wallElectric = electric && !isRailgun

    if (wallRange > 0.1 && scale > 0.1) {
      // Start slightly behind the impact point so targets pressed right up against crates, container doors, or walls still project cleanly!
      const origin = point.clone().addScaledVector(dir, -0.06)
      const rayMax = wallRange + 0.06
      let behind = this.probeVisualRay(origin, dir, rayMax, true)
      // On high-energy lethal hits that sail over waist-high crates or Jersey barriers, fan slightly downward to coat low cover behind the target!
      if (!behind && lethal && wallRange >= 3.2) {
        const lowDir = dir.clone()
        lowDir.y -= 0.24
        lowDir.normalize()
        behind = this.probeVisualRay(origin, lowDir, rayMax * 0.74, true)
      }
      if (behind) {
        const distFalloff = T.MathUtils.clamp(
          1.12 - origin.distanceTo(behind.point) / (rayMax * 1.45),
          0.58,
          1.08,
        )
        const wallScale = scale * distFalloff
        const isDyn = !!behind.dynamicParent
        if (isRailgun) {
          // Railgun hypersonic blowout: charred ionized core rim + blown-out arterial wall splatter!
          this.gore.addPool(behind.point, wallScale * 0.55, behind.normal, false, true, {
            surface: behind.surface,
            priority: 1,
            skipSecondary: true,
            forceProject: isDyn,
            preferParent: behind.dynamicParent,
          })
          this.gore.addPool(behind.point, wallScale, behind.normal, false, false, {
            surface: behind.surface,
            priority: lethal ? 2 : 1,
            forceProject: isDyn,
            preferParent: behind.dynamicParent,
          })
        } else {
          this.gore.addPool(behind.point, wallScale, behind.normal, thermal, wallElectric, {
            bladeTangent,
            surface: behind.surface,
            priority: lethal ? 2 : 1,
            forceProject: isDyn,
            preferParent: behind.dynamicParent,
          })
        }
        // Wide-cone buckshot & blast impacts pepper flanking micro-spatters across static visual surfaces too!
        if (!thermal && !wallElectric && prof.wideCone) {
          for (let i = 0; i < 4; i++) {
            const jitter = dir
              .clone()
              .add(new V((this.rand() - 0.5) * 0.34, (this.rand() - 0.5) * 0.28, (this.rand() - 0.5) * 0.34))
              .normalize()
            const sideHit = this.probeVisualRay(origin, jitter, rayMax, false)
            if (sideHit) {
              const spPt = sideHit.overlayLift
                ? sideHit.point.clone().addScaledVector(sideHit.normal, sideHit.overlayLift)
                : sideHit.point
              this.gore.addMicroSpatter(
                spPt,
                sideHit.normal,
                jitter.multiplyScalar(4.5),
                0.11 + this.rand() * 0.11,
                Math.abs(sideHit.normal.y) < 0.7,
                sideHit.surface,
              )
            }
          }
        }
      }
    }

    // Cast directional forensic arterial micro-spatters & impact splash onto the true floor along the exit cone!
    if (!thermal && !wallElectric) {
      const baseMicros = prof.groundMicros
      const count = Math.max(
        2,
        Math.round(baseMicros * (lethal ? 1.0 : 0.62) * Math.min(1.4, 0.75 + scale * 0.35)),
      )
      const coneSpread = prof.wideCone ? 1.15 : weapon === 'p42' ? 0.26 : 0.68
      for (let i = 0; i < count; i++) {
        const dist = (lethal ? 0.32 : 0.18) + i * (prof.wideCone ? 0.34 : 0.42) + this.rand() * 0.35
        const spread = (this.rand() - 0.5) * coneSpread * (0.65 + dist * 0.32)
        const px = point.x + dir.x * dist - dir.z * spread
        const pz = point.z + dir.z * dist + dir.x * spread
        const fl = this.probeStaticFloor(px, point.y + 0.45, pz, 4.2)
        if (fl) {
          this.gore.addMicroSpatter(
            fl.point,
            fl.normal,
            dir.clone().multiplyScalar(4.4),
            (lethal ? 0.1 : 0.075) + this.rand() * (prof.wideCone ? 0.14 : 0.1),
            false,
            fl.surface,
          )
        }
      }

      // Drop a surface-aware immediate arterial splash beneath & slightly behind the impact so even non-lethal
      // firefight exchanges and close kills leave unmistakable blood trails on sand, concrete, and elevated decks!
      const floorScale = lethal
        ? Math.max(0.45, scale * (weapon === 'p42' ? 0.56 : 0.72))
        : prof.nonVitalFloorScale * Math.min(1.25, 0.7 + scale * 0.4)
      if (floorScale >= 0.38) {
        const offset = lethal ? 0.42 + this.rand() * 0.38 : 0.22 + this.rand() * 0.28
        const fl = this.probeStaticFloor(
          point.x + dir.x * offset,
          point.y + 0.45,
          point.z + dir.z * offset,
          4.2,
        )
        if (fl) {
          const isBlade = weapon === 'katana' || weapon === 'blade'
          this.gore.addPool(fl.point, floorScale, fl.normal, false, false, {
            bladeTangent: isBlade ? bladeTangent : null,
            style: isBlade && bladeTangent ? 'blade' : 'pool',
            surface: fl.surface,
            priority: lethal ? 1 : 0,
            skipSecondary: !lethal,
          })
        }
      }
    }
  }

  private defaultSubPart(b: AnatomicalTarget, zone: HitZone): { partObj: T.Object3D; subPart: HitSubPart } {
    switch (zone) {
      case 'head':
        return { partObj: b.model.head, subPart: 'head' }
      case 'vitals':
      case 'torso':
        return { partObj: b.model.body, subPart: 'body' }
      case 'armR':
        return { partObj: b.model.arms[0], subPart: 'armR' }
      case 'armL':
        return { partObj: b.model.arms[1], subPart: 'armL' }
      case 'legR':
        return { partObj: b.model.legs[0], subPart: 'legR' }
      case 'legL':
        return { partObj: b.model.legs[1], subPart: 'legL' }
    }
  }

  private sprayStyleForWeapon(weapon: WeaponImpactKind): SprayStyle {
    switch (weapon) {
      case 'p42':
        return 'pinhole'
      case 'k50':
        return 'heavy'
      case 'sg12':
        return 'shotgun'
      case 'm90':
      case 'singularity':
        return 'railgun'
      case 'katana':
      case 'blade':
        return 'blade'
      case 'breacher':
      case 'blunt_prop':
        return 'blunt'
      case 'arc':
        return 'arc'
      case 'grenade':
      case 'he_grenade':
      case 'frag_shrapnel':
      case 'bolter':
        return 'shrapnel'
      default:
        return 'ballistic'
    }
  }

  private severLimb(
    b: AnatomicalTarget,
    zone: LimbZone,
    dir: Vec,
    power: number,
    goreIntensity: number,
    thermal = false,
    weapon: WeaponImpactKind = 'k50',
  ) {
    if (b.anatomy.severed[zone]) return
    b.anatomy.severed[zone] = true
    b.anatomy.limbs[zone] = 0
    if ('poseDirty' in b) b.poseDirty = true
    this.dismemberments++

    const partObj =
      zone === 'armR'
        ? b.model.arms[0]
        : zone === 'armL'
          ? b.model.arms[1]
          : zone === 'legR'
            ? b.model.legs[0]
            : b.model.legs[1]
    const worldPos = new V()
    partObj.getWorldPosition(worldPos)

    partObj.visible = false
    b.model.limbWear[zone].visible = false
    b.model.stumps[zone].visible = true
    if (thermal) this.gore.applyThermalStump(b.model.stumps[zone], 'thermal')
    else if (weapon === 'm90') this.gore.applyThermalStump(b.model.stumps[zone], 'railgun')
    b.ragdoll?.detachPart(zone)

    // If weapon arm (armR) was blown off, drop primary rifle and (if alive) draw left backup sidearm!
    if (zone === 'armR' && 'body' in b) {
      b.burstLeft = 0
      this.dropWeapon(b, dir)
      if (b.anatomy.alive && !b.anatomy.severed.armL) {
        b.model.leftBlaster.visible = true
      }
    }
    if (zone === 'armL' && 'body' in b) {
      b.ai.grenadeWindup = 0
      b.model.leftBlaster.visible = false
    }
    // Severing a leg knocks a living bipedal super soldier off their feet onto the floor!
    if ((zone === 'legR' || zone === 'legL') && 'body' in b && b.anatomy.alive) {
      b.thermalLegSever = thermal
      const legsLostNow = severedLegCount(b.anatomy)
      const armsLostNow = severedArmCount(b.anatomy)
      if (b.loc.downedBlend === 0) {
        // Front hit with 1 leg lost knocks them backward onto their hip/butt (seated tripod brace);
        // rear/flank hit, 2 legs lost, or armless pitches them forward belly-down into prone crawl!
        const facingDot = dir.x * Math.sin(b.loc.legYaw) + dir.z * Math.cos(b.loc.legYaw)
        const landSeated = legsLostNow === 1 && armsLostNow < 2 && facingDot < -0.15
        b.loc.fallToProne = !landSeated
        b.loc.proneBlend = landSeated ? 0 : 1
      } else if (legsLostNow >= 2) {
        b.loc.fallToProne = true
      }
      b.burstLeft = 0
      b.ai.laserTime = 0
      b.ai.coverId = -1
      b.ai.state = 'engage'
      b.ai.stateTimer = 0.5
      b.anatomy.stagger = Math.max(b.anatomy.stagger, 0.36)
    }

    const spurtDir =
      zone === 'armR' ? new V(-1, 0.25, 0.15) : zone === 'armL' ? new V(1, 0.25, 0.15) : new V(0, -0.7, 0.2)
    this.gore.addArterialSpurt(
      b.model.stumps[zone],
      spurtDir,
      thermal || weapon === 'm90' ? 0.95 : 0.72,
      goreIntensity,
      !thermal && (this.archetype.electricGore || weapon === 'm90'),
      thermal,
      weapon === 'm90',
    )
    this.gore.spawnSeveredLimb(zone, worldPos, dir, power, b.role, thermal)
    const severFloor = this.probeStaticFloor(worldPos.x, worldPos.y + 0.35, worldPos.z, 4.2)
    const severPt = severFloor ? severFloor.point : new V(worldPos.x, 0.02, worldPos.z)
    const severN = severFloor ? severFloor.normal : up
    if (thermal) {
      this.gore.thermalSpray(worldPos, dir, goreIntensity * 1.45, false)
      this.gore.addPool(severPt, 0.62, severN, true, false, { surface: severFloor?.surface, priority: 1 })
      if (weapon === 'saber') this.fx.saberCleave(worldPos, dir.clone().negate(), 'sever')
      else this.fx.phaserMelt(worldPos)
    } else {
      b.anatomy.bleedTrauma += 1.15
      this.gore.spray(
        worldPos,
        dir,
        goreIntensity * 1.6,
        false,
        this.archetype.electricGore || weapon === 'm90',
        1,
        this.sprayStyleForWeapon(weapon),
      )
      this.gore.addPool(severPt, 1.05, severN, false, false, {
        surface: severFloor?.surface,
        slowBleed: true,
        priority: 2,
      })
      this.sprayExitSplatter(worldPos, dir, 1.15, false, weapon === 'arc', null, weapon, true)
      this.triggerLensBlood(worldPos, goreIntensity * 1.25)
      this.fx.audio.dismember(worldPos)
    }
    if (b.anatomy.alive) this.triggerJuice(0.028, 0.42)
    else this.triggerJuice(0, 0.22)
  }

  /**
   * Core Super Soldier Locational Damage Resolution:
   * - Head or Heart/Vitals Core (expanded by caliber hydrostatic shock grace) = INSTANT VITAL KILL!
   * - Weapon-specific destruction profile controls whether hits leave intact entry wounds or cause
   *   cranial obliteration/decapitation, thoracic rupture, or limb dismemberment.
   * - Any non-vital zone (Arm, Leg, Outer Torso) = ZERO bleedout, instant clotting/cauterization, and stagger.
   */
  private applyAnatomicalHit(
    target: AnatomicalTarget,
    zone: HitZone,
    point: Vec,
    dir: Vec,
    normal: Vec,
    localPoint: Vec,
    opts: {
      limbDamage: number
      limbDismember: LimbDismember
      headTrauma: HeadTrauma
      chestRupture: boolean
      armorPen: number
      helmetDamage?: number
      torsoDamage?: number
      stagger: number
      impulse: number
      gorePower: number
      gibScale?: number
      exitSplatter?: boolean
      graceKill?: boolean
      thermal?: boolean
      electric?: boolean
      armorMelt?: number
      plateDamage?: number
      cleanArmorPierce?: boolean
      barrierPierced?: boolean
      saber?: boolean
      source?: string
      impactStyle?: ImpactStyle
      slashTangent?: Vec
      blastOrigin?: Vec
      weaponKind?: WeaponImpactKind
      fromAirstrike?: boolean
      hitSubPart?: HitSubPart
      hitPartObj?: T.Object3D
      cqbShotgun?: boolean
      extraPoints?: { point: Vec; normal: Vec }[]
      skipCorpseImpulse?: boolean
      fromPlayer?: boolean
      attackerTeam?: SoldierTeam
      aiDamage?: number
    },
  ) {
    const fromPlayer = opts.fromPlayer !== false
    if ('body' in target && target.anatomy.alive) {
      if (target.team === 'friendly' && fromPlayer && !this.settings.friendlyFire) return
      if (opts.attackerTeam && target.team === opts.attackerTeam) return
      if (
        this.isMissionMode &&
        this.settings.hostile &&
        !fromPlayer &&
        opts.attackerTeam === 'friendly' &&
        target.team === 'enemy'
      ) {
        const estAttacker = point.clone().addScaledVector(dir, -10)
        if (this.territory.active) {
          if (target.ai.baseId) {
            const views = this.buildMissionBotViews()
            const aRes = this.territory.alertBase(target.ai.baseId, estAttacker, views, this.sector)
            if (aRes.spawnReserves) this.spawnTerritoryBaseReserves(target.ai.baseId)
            if (aRes.newlyAlerted) {
              this.fx.audio.uiCue('alarm')
              const tb = this.territory.getBase(target.ai.baseId)
              this.say(`${tb?.spec.name ?? 'BASE'} UNDER ASSAULT  /  GARRISON MOBILIZING`, 2.4)
            }
          }
        } else if (this.mission.alertLevel !== 'alarm' || target.ai.alertState !== 'alert' || target.ai.isHvt) {
          const views = this.buildMissionBotViews()
          const tIdx = this.bots.indexOf(target)
          if (tIdx >= 0 && views[tIdx]) {
            const dmgRes = this.mission.onBotDamaged(views[tIdx], estAttacker, views, this.sector)
            if (dmgRes.alarmed) {
              this.fx.audio.uiCue('alarm')
              this.say(
                this.mission.kind === 'stronghold'
                  ? 'BASE UNDER ASSAULT  /  GARRISON MOBILIZING TO REPEL INVADERS'
                  : 'HOSTILE CONTACT  /  COMPOUND ALERTED',
                2.4,
              )
            }
          }
        } else if (this.mission.kind === 'stronghold') {
          this.mission.reportStrongholdContact(estAttacker)
        }
      }
    }
    const goreIntensity = opts.gorePower * this.archetype.goreScale * this.settings.gore
    if ('poseDirty' in target) target.poseDirty = true
    const thermal = !!opts.thermal
    const electric = opts.electric ?? (!thermal && this.archetype.electricGore)
    const gibScale = opts.gibScale ?? 1
    const canSever = opts.limbDismember !== 'none'
    const exitSplatter = opts.exitSplatter ?? true
    const impactStyle: ImpactStyle =
      opts.impactStyle ?? (opts.saber ? 'blade' : thermal ? 'thermal' : electric ? 'electric' : 'ballistic')
    const weaponKind: WeaponImpactKind =
      opts.weaponKind ??
      (opts.saber
        ? 'saber'
        : impactStyle === 'railgun'
          ? 'm90'
          : thermal
            ? 'x4'
            : opts.source === 'arc'
              ? 'arc'
              : impactStyle === 'blunt'
                ? 'breacher'
                : impactStyle === 'blast'
                  ? 'grenade'
                  : impactStyle === 'blade'
                    ? 'blade'
                    : 'vx07')
    const sprayStyle = this.sprayStyleForWeapon(weaponKind)
    if (!thermal && fromPlayer && (weaponKind === 'katana' || weaponKind === 'blade')) {
      this.bladeBlood = Math.min(1, this.bladeBlood + 0.72)
    }
    const fallbackPart = this.defaultSubPart(target, zone)
    const woundPartObj = opts.hitPartObj ?? fallbackPart.partObj
    const woundSubPart = opts.hitSubPart ?? fallbackPart.subPart
    const defaultTorsoDmg =
      weaponKind === 'breacher' || weaponKind === 'blunt_prop' || weaponKind === 'arc'
        ? 0
        : opts.chestRupture
          ? 70
          : thermal
            ? 30
            : 24
    const torsoDmg = opts.torsoDamage ?? defaultTorsoDmg
    const helmetDmg = opts.armorMelt ?? opts.helmetDamage ?? (opts.armorPen >= 1.2 ? 90 : 34)
    const canRuptureTorso = opts.chestRupture || (weaponKind === 'x4' && thermal)

    // Post-mortem gore & live ragdoll physics interaction when shooting or cleaving a fallen corpse!
    if (!target.anatomy.alive) {
      if (target.anatomy.frozen) {
        if (!target.anatomy.frozenShattered) {
          this.damageFrozenTarget(target, zone, point, dir, weaponKind, {
            cqbShotgun: opts.cqbShotgun,
            fromPlayer: weaponKind !== 'enemy_rifle' && weaponKind !== 'enemy_marksman',
          })
        }
        return
      }
      if (!opts.skipCorpseImpulse) {
        target.ragdoll?.applyHitImpulse(zone, point, dir, opts.impulse, impactStyle, opts.hitSubPart)
      }

      // Post-mortem ballistic helmet still deflects/absorbs sub-threshold rounds until it wears out and crumbles!
      if (
        zone === 'head' &&
        target.anatomy.headIntact &&
        target.anatomy.helmetHp > 0 &&
        opts.headTrauma !== 'decapitate' &&
        (opts.armorPen < target.spec.helmetPenThreshold || !!opts.armorMelt)
      ) {
        this.applyHelmetDeflection(target, point, dir, normal, helmetDmg, weaponKind, {
          melt: !!opts.armorMelt,
          cqbShotgun: opts.cqbShotgun,
        })
        return
      }
      const pmProf = WEAPON_BLOOD_PROFILES[weaponKind] ?? WEAPON_BLOOD_PROFILES.vx07
      if (thermal)
        this.gore.thermalSpray(point, dir, goreIntensity * 0.85, false, gibScale, opts.slashTangent)
      else
        this.gore.spray(
          point,
          dir,
          goreIntensity * 0.95,
          false,
          electric,
          gibScale,
          sprayStyle,
          opts.slashTangent,
        )
      if (
        exitSplatter &&
        (pmProf.postMortemPoolScale > 0 || opts.chestRupture || opts.headTrauma !== 'intact' || canSever)
      ) {
        this.sprayExitSplatter(
          point,
          dir,
          Math.max(0.55, pmProf.nonVitalWallScale * 1.08),
          thermal,
          weaponKind === 'arc',
          !thermal && (weaponKind === 'katana' || weaponKind === 'blade') ? opts.slashTangent : null,
          weaponKind,
          false,
        )
        if (!thermal && weaponKind !== 'arc' && pmProf.postMortemPoolScale > 0) {
          const pmFloor = this.probeStaticFloor(point.x, point.y + 0.35, point.z, 2.4)
          if (pmFloor) {
            this.gore.addPool(
              pmFloor.point,
              pmProf.postMortemPoolScale * Math.min(1.3, 0.75 + goreIntensity * 0.25),
              pmFloor.normal,
              false,
              false,
              {
                surface: pmFloor.surface,
                priority: 1,
                skipSecondary: true,
              },
            )
          }
        }
      }
      if (
        (zone === 'armR' || zone === 'armL' || zone === 'legR' || zone === 'legL') &&
        !target.anatomy.severed[zone]
      ) {
        const limbDmg = opts.limbDamage * this.archetype.limbDamageMult
        if (canSever) {
          target.anatomy.limbs[zone] = Math.max(0, target.anatomy.limbs[zone] - limbDmg)
        } else {
          const floor = Math.min(target.anatomy.limbs[zone], 10)
          target.anatomy.limbs[zone] = Math.max(floor, target.anatomy.limbs[zone] - limbDmg)
        }
        if (canSever && target.anatomy.limbs[zone] <= 0) {
          this.severLimb(target, zone, dir, opts.impulse, goreIntensity, thermal, weaponKind)
        } else {
          if (target.anatomy.limbs[zone] <= 55) target.model.limbWear[zone].visible = true
          this.attachPartWound(target, woundPartObj, woundSubPart, point, normal, dir, weaponKind, {
            scaleMul: 0.9,
            cqbShotgun: opts.cqbShotgun,
            slashTangent: opts.slashTangent,
            extraPoints: opts.extraPoints,
          })
        }
      } else if (zone === 'head' && target.anatomy.headIntact) {
        if (opts.headTrauma !== 'intact') {
          const decap = opts.headTrauma === 'decapitate'
          const hadHeadgear = target.anatomy.headgearOn
          if (!decap) {
            this.crumbleHelmet(target, point, dir, normal, thermal)
          } else {
            target.anatomy.helmetHp = 0
          }
          target.anatomy.headIntact = false
          target.model.head.visible = false
          target.model.stumps.head.visible = true
          if (thermal) this.gore.applyThermalStump(target.model.stumps.head, 'thermal')
          else if (weaponKind === 'm90') this.gore.applyThermalStump(target.model.stumps.head, 'railgun')
          target.ragdoll?.detachPart('head')
          this.gore.headPop(point, dir, goreIntensity, electric, thermal, sprayStyle)
          this.gore.addArterialSpurt(
            target.model.stumps.head,
            new V(0, 1, 0),
            thermal || weaponKind === 'm90' ? 0.9 : 0.55,
            goreIntensity,
            electric || weaponKind === 'm90',
            thermal,
            weaponKind === 'm90',
          )
          if (decap) {
            this.gore.spawnSeveredLimb('head', point, dir, opts.impulse, target.role, thermal, hadHeadgear)
          }
        } else {
          // Penetrating intact headshot on corpse: helmet stays strapped on (cracking if worn) + entry/exit wound!
          if (target.anatomy.helmetHp > 0) {
            target.anatomy.helmetHp = Math.max(0, target.anatomy.helmetHp - helmetDmg)
            if (target.anatomy.helmetHp === 0) {
              this.crumbleHelmet(target, point, dir, normal, thermal)
            } else {
              this.syncHelmetVisuals(target)
            }
          }
          this.attachPartWound(target, target.model.head, 'head', point, normal, dir, weaponKind, {
            scaleMul: 0.82,
            cqbShotgun: opts.cqbShotgun,
            slashTangent: opts.slashTangent,
            extraPoints: opts.extraPoints,
          })
        }
      } else if (zone === 'torso' || zone === 'vitals') {
        const torsoPart = woundSubPart === 'pelvis' ? target.model.pelvis : target.model.body
        const torsoSub: HitSubPart = woundSubPart === 'pelvis' ? 'pelvis' : 'body'
        const deg =
          torsoSub === 'body'
            ? this.degradeTorso(target, point, normal, dir, weaponKind, {
                torsoDamage: torsoDmg,
                allowRupture: canRuptureTorso,
                immediateRupture: zone === 'vitals' && opts.chestRupture,
                thermal,
              })
            : { stage: target.anatomy.torsoStage, enteredRupture: false, degraded: false }
        if (deg.enteredRupture) {
          if (thermal)
            this.gore.thermalSpray(point, dir, goreIntensity * 1.25, true, gibScale, opts.slashTangent)
          else
            this.gore.spray(
              point,
              dir,
              goreIntensity * 1.25,
              true,
              electric,
              gibScale,
              sprayStyle,
              opts.slashTangent,
            )
        } else if (!(torsoSub === 'body' && zone === 'vitals' && target.anatomy.torsoStage === 2)) {
          this.attachPartWound(target, torsoPart, torsoSub, point, normal, dir, weaponKind, {
            scaleMul: 0.95,
            cqbShotgun: opts.cqbShotgun,
            slashTangent: opts.slashTangent,
            extraPoints: opts.extraPoints,
          })
        }
      }
      if (opts.saber) {
        this.fx.saberCleave(
          point,
          normal,
          zone === 'head' && opts.headTrauma !== 'intact' ? 'decap' : 'flesh',
        )
      } else if (thermal) this.fx.phaserMelt(point)
      else this.fx.audio.impact('flesh', point, 0.7)
      return
    }

    if (!('body' in target)) return
    const b: Bot = target
    const isFriendlyMortal = b.team === 'friendly' && this.settings.friendlyResilience !== 'supersoldier'
    const aiHitDmg = opts.aiDamage ?? Math.max(18, Math.round(opts.limbDamage * 0.48))

    if (electric) b.anatomy.electrified = Math.max(b.anatomy.electrified, opts.source === 'arc' ? 0.85 : 0.55)

    // --- BALLISTIC HELMET & HEAVY ARMOR PLATE INTERCEPTION ---
    if (
      zone === 'head' &&
      b.anatomy.helmetHp > 0 &&
      opts.headTrauma !== 'decapitate' &&
      (opts.armorPen < b.spec.helmetPenThreshold || !!opts.armorMelt)
    ) {
      // Ballistic helmet deflects sub-threshold weapons or absorbs thermal plasma, wearing down, cracking, and crumbling at 0 HP!
      const melt = !!opts.armorMelt
      b.burstLeft = 0
      const { crumbled, cracked } = this.applyHelmetDeflection(b, point, dir, normal, helmetDmg, weaponKind, {
        melt,
        cqbShotgun: opts.cqbShotgun,
      })
      if (isFriendlyMortal) b.hp = Math.max(1, b.hp - Math.round(aiHitDmg * 0.35))
      b.anatomy.stagger = Math.max(b.anatomy.stagger, crumbled ? 0.62 : 0.44)
      b.anatomy.staggerDir.copy(dir).setY(0).normalize()
      b.anatomy.headSnap.set(crumbled ? -0.82 : -0.58, (this.rand() - 0.5) * 0.45, (this.rand() - 0.5) * 0.3)
      b.velocity.addScaledVector(dir, Math.min(2.4, opts.impulse * (crumbled ? 0.45 : 0.34)))
      b.fire = Math.max(b.fire, crumbled ? 0.62 : 0.44)
      if (fromPlayer) this.triggerJuice(crumbled ? 0.026 : 0.012, crumbled ? 0.36 : 0.18)
      b.ai.laserTime = 0
      b.ai.rocketWindup = 0
      b.ai.needsCover = true
      b.ai.lastHurtTime = this.worldTime
      if (fromPlayer) {
        this.setHitFeedback(
          melt
            ? crumbled
              ? 'HELMET MELTED · CRUMBLED'
              : 'HELMET MELTING'
            : crumbled
              ? 'HELMET CRUMBLED · EXPOSED'
              : cracked
                ? 'HELMET CRACKED · DEFLECTED'
                : 'HELMET DEFLECTED',
          false,
          false,
          'armor',
        )
        this.recordHitReport(b, 'head', {
          armorHit: true,
          armorBroken: crumbled,
          helmetDeflected: !melt,
          helmetCrumbled: crumbled,
        })
      }
      return
    }

    if (
      zone === 'vitals' &&
      b.anatomy.plateHp > 0 &&
      (opts.armorPen < b.spec.platePenThreshold || !!opts.armorMelt)
    ) {
      // Level IV ballistic plate stops light/distant rounds until shattered, or rapidly melts under X-4 Phaser plasma!
      const melt = !!opts.armorMelt
      b.anatomy.plateHp = Math.max(0, b.anatomy.plateHp - (opts.armorMelt ?? opts.plateDamage ?? 48))
      if (isFriendlyMortal) b.hp = Math.max(1, b.hp - Math.round(aiHitDmg * 0.42))
      b.burstLeft = 0
      const broken = b.anatomy.plateHp === 0
      if (broken) {
        b.model.plateIntact.visible = false
        b.model.plateDamaged.visible = true
        // Stamp cracked/melted ceramic trauma mark onto exposed damaged Kevlar plate!
        this.attachPartWound(b, b.model.plateDamaged, 'body', point, normal, dir, weaponKind, {
          scaleMul: 1.0,
          cqbShotgun: opts.cqbShotgun,
          armorSurface: true,
          allowExit: false,
          extraPoints: opts.extraPoints,
        })
      } else {
        // Stamp visible ceramic spiderweb bullet crater or bubbling molten slag onto intact ballistic chest plate!
        this.attachPartWound(b, b.model.plateIntact, 'body', point, normal, dir, weaponKind, {
          scaleMul: 0.92,
          cqbShotgun: opts.cqbShotgun,
          armorSurface: true,
          allowExit: false,
          extraPoints: opts.extraPoints,
        })
      }
      b.anatomy.stagger = Math.max(b.anatomy.stagger, 0.48)
      b.anatomy.staggerDir.copy(dir).setY(0).normalize()
      b.anatomy.headSnap.set(0.35, 0, 0)
      b.velocity.addScaledVector(dir, Math.min(2.6, opts.impulse * 0.45))
      b.fire = Math.max(b.fire, 0.45)
      b.ai.laserTime = 0
      b.ai.rocketWindup = 0
      b.ai.needsCover = true
      b.ai.lastHurtTime = this.worldTime
      if (melt) {
        this.fx.burst(point, 0xff8c24, broken ? 28 : 16, broken ? 7 : 5)
        this.gore.thermalSpray(point, normal, broken ? 1.1 : 0.65, false, gibScale)
        this.fx.phaserMelt(point)
      } else {
        this.fx.armorSpall(point, normal, broken ? 24 : 14, broken)
        this.fx.audio.impact(broken ? 'armorBreak' : 'armor', point, broken ? 1.25 : 0.9)
      }
      if (fromPlayer) {
        if (broken) this.triggerJuice(0.026, 0.38)
        else this.triggerJuice(0, 0.16)
        this.setHitFeedback(
          melt
            ? broken
              ? 'PLATE MELTED · VITALS EXPOSED'
              : 'ARMOR MELTING'
            : broken
              ? 'PLATE SHATTERED · VITALS EXPOSED'
              : 'ARMOR PLATE STOPPED ROUND',
          false,
          false,
          'armor',
        )
        this.recordHitReport(b, 'vitals', { armorHit: true, armorBroken: broken })
      }
      return
    }

    // Friendly Mortal Fireteam HP attrition (Standard / Hardened):
    // Even non-vital hits whittle down HP until a mortal ally collapses into a realistic ragdoll!
    let mortalLethal = false
    if (isFriendlyMortal) {
      const zoneMult = zone === 'head' ? 2.6 : zone === 'vitals' ? 1.55 : zone === 'torso' ? 1.0 : 0.72
      b.hp = Math.max(0, b.hp - Math.round(aiHitDmg * zoneMult))
      if (b.hp <= 0) mortalLethal = true
    }

    // --- LETHAL VITAL HIT (HEAD OR HEART/STERNUM CORE, OR MORTAL ALLY HP DEPLETED) ---
    // Note: Standard/Hardened friendly soldiers survive a single stray torso/vitals hit if HP > 0 (unless headshot!).
    const vitalKillNow =
      zone === 'head' || mortalLethal || (zone === 'vitals' && (!isFriendlyMortal || b.hp <= 0))
    if (vitalKillNow) {
      const killZone: HitZone = zone === 'head' ? 'head' : 'vitals'
      const killProf = WEAPON_BLOOD_PROFILES[weaponKind] ?? WEAPON_BLOOD_PROFILES.vx07
      b.anatomy.alive = false
      b.hp = 0
      b.thermalDeath = thermal
      b.anatomy.deathWeapon = weaponKind
      b.anatomy.deathZone = killZone
      b.anatomy.deathPoolMode = thermal ? 'thermal' : killProf.corpsePoolMode
      b.anatomy.bleedTrauma += killProf.lethalBleed * (killZone === 'head' ? 1.15 : 1.0)
      b.corpseAge = 0
      b.corpseCleared = false
      b.dead = b.team === 'friendly' || b.isReinforcement ? Infinity : Math.max(0, this.settings.respawnTime)
      b.burstLeft = 0
      b.muzzleTimer = 0
      b.ai.laserTime = 0
      b.ai.qrfCallTimer = 0
      b.ai.fastRopeTimer = 0
      b.ai.coverId = -1
      b.ai.coverCrouch = 0
      b.model.muzzleFlash.visible = false
      // Disable collider & zero its groups BEFORE disabling body (works around Rapier 0.19 character-controller ghost cache)
      b.collider.setEnabled(false)
      b.collider.setCollisionGroups(0)
      b.collider.setSolverGroups(0)
      b.body.setEnabled(false)
      b.corpsePos.copy(b.body.translation())
      b.corpseYaw = b.model.root.rotation.y
      b.anatomy.corpseVel
        .copy(dir)
        .setY(0)
        .normalize()
        .multiplyScalar(Math.min(7.5, 2.2 + opts.impulse * 0.65))
      b.anatomy.corpseFall = 0
      b.ai.laserTime = 0
      b.ai.rocketWindup = 0
      b.ai.grenadeWindup = 0
      const facing = new V(Math.sin(b.corpseYaw), 0, Math.cos(b.corpseYaw))
      b.anatomy.corpseDir = dir.dot(facing) > 0 ? -1 : 1
      b.anatomy.corpseRoll = (this.rand() - 0.5) * 0.55

      // Ensure visual pose & world matrices reflect the exact instant of death before spawning the ragdoll!
      b.model.root.updateMatrixWorld(true)
      this.dropWeapon(b, dir, opts.impulse)
      if (b.team === 'friendly') {
        this.friendlyCasualties++
        this.say(`ALLY DOWN  /  ${b.spec.label}`, 1.6)
      } else {
        if (fromPlayer) {
          this.kills++
          this.vitalKills++
          // Vital kills refund Bullet Time Focus!
          this.focus = Math.min(this.archetype.btMaxFocus, this.focus + this.archetype.btKillRefund)
        } else if (opts.attackerTeam === 'friendly') {
          this.friendlyKills++
        }
        this.telemetry.recordKill(this.worldTime, opts.weaponKind ?? 'weapon', killZone, b.corpsePos)
        if (this.isMissionMode) {
          const views = this.buildMissionBotViews()
          const loudKill =
            opts.weaponKind === 'k50' ||
            opts.weaponKind === 'm90' ||
            opts.weaponKind === 'vx07' ||
            opts.weaponKind === 'sg12' ||
            opts.weaponKind === 'grenade'
          if (this.territory.active) {
            const tk = this.territory.onBotKilled(
              b.ai.baseId,
              fromPlayer ? this.eye : point,
              b.corpsePos,
              loudKill,
              opts.attackerTeam === 'friendly',
              views,
              this.sector,
            )
            if (tk.spawnReservesBaseId) this.spawnTerritoryBaseReserves(tk.spawnReservesBaseId)
          } else {
            const mKill = this.mission.onBotKilled(
              { isHvt: b.ai.isHvt, zone: b.ai.zone, role: b.role },
              true,
              views,
              this.sector,
              fromPlayer ? this.eye : point,
              !!opts.fromAirstrike,
              { victimPos: b.corpsePos, loudKill, fromFriendly: opts.attackerTeam === 'friendly' },
            )
            const hvtUpper = (this.sector.hvtName ?? 'Dr. Kestrel').toUpperCase()
            const hvtRoleUpper = (this.sector.hvtTitle ?? 'DIRECTOR').toUpperCase()
            if (mKill.hvtDone) {
              this.fx.audio.uiCue('objectiveDone')
              this.say(
                mKill.exfilUnlocked
                  ? `${hvtRoleUpper} ELIMINATED  /  PROCEED TO EXTRACTION PAD`
                  : `HVT ELIMINATED  /  ${hvtUpper} NEUTRALIZED`,
                2.8,
              )
            } else if (mKill.vipBreakout) {
              this.deployBreakoutSmoke()
              this.fx.audio.uiCue('vipBreakout')
              this.fx.radioChirp('flank')
              this.say(`VIP BODYGUARD DOWN  /  ${hvtUpper} BREAKING FOR ${this.mission.vipEvacLabel}`, 2.8)
            } else if (mKill.sniperAlarm) {
              this.fx.audio.uiCue('alarm')
              this.fx.radioChirp('contact')
              this.say('SNIPER CONTACT  /  GARRISON DEPLOYING COUNTER-BATTERY & ASSAULT', 2.6)
            } else if (mKill.exfilUnlocked) {
              this.fx.audio.uiCue('objectiveDone')
              this.say('OBJECTIVES COMPLETE  /  PROCEED TO EXTRACTION PAD', 2.8)
            }
          }
        }
      }

      let plateBrokenOnKill = false
      let platePiercedOnKill = false
      let helmetPiercedOnKill = false
      let headDestroyed = false
      let helmetCrumbledOnKill = false
      if (killZone === 'head') {
        const destroyHead = opts.headTrauma !== 'intact'
        const decap = opts.headTrauma === 'decapitate'
        const hadHeadgear = b.anatomy.headgearOn
        headDestroyed = destroyHead
        helmetPiercedOnKill = !!opts.cleanArmorPierce && b.anatomy.helmetHp > 0
        if (helmetPiercedOnKill) {
          this.fx.armorSpall(point, normal, 8, false)
        }
        b.anatomy.headSnap.set(-0.85, (this.rand() - 0.5) * 0.4, 0)
        if (destroyHead) {
          if (!decap) {
            if (b.anatomy.headgearOn && b.spec.helmetMax > 0) helmetCrumbledOnKill = true
            this.crumbleHelmet(b, point, dir, normal, thermal)
          } else {
            b.anatomy.helmetHp = 0
          }
          b.anatomy.headIntact = false
          b.model.head.visible = false
          b.model.stumps.head.visible = true
          if (thermal) this.gore.applyThermalStump(b.model.stumps.head, 'thermal')
          else if (weaponKind === 'm90') this.gore.applyThermalStump(b.model.stumps.head, 'railgun')
          const neckPos = new V()
          b.model.stumps.head.getWorldPosition(neckPos)
          this.gore.headPop(neckPos, dir, goreIntensity, electric, thermal, sprayStyle)
          if (!thermal) this.triggerLensBlood(neckPos, goreIntensity * 1.45)
          this.gore.addArterialSpurt(
            b.model.stumps.head,
            new V(0, 1, 0),
            thermal || weaponKind === 'm90' ? 0.95 : 0.65,
            goreIntensity * 1.1,
            electric || weaponKind === 'm90',
            thermal,
            weaponKind === 'm90',
          )
          if (decap) {
            this.gore.spawnSeveredLimb('head', neckPos, dir, opts.impulse, b.role, thermal, hadHeadgear)
          }
        } else {
          // Intact lethal headshot: helmet stays securely strapped on (no cartoon ping-off!), cracking visibly if punctured!
          if (b.anatomy.helmetHp > 0) {
            b.anatomy.helmetHp = Math.max(0, b.anatomy.helmetHp - Math.round(helmetDmg * 0.75))
            this.syncHelmetVisuals(b)
            const activeHelm = b.model.headgearDamaged.visible ? b.model.headgearDamaged : b.model.headgear
            this.attachPartWound(b, activeHelm, 'head', point, normal, dir, weaponKind, {
              scaleMul: 0.76,
              cqbShotgun: opts.cqbShotgun,
              armorSurface: true,
              allowExit: false,
            })
          }
          // Head remains on the 11-bone ragdoll with weapon-specific entry (+ exit!) wound!
          this.attachPartWound(b, b.model.head, 'head', point, normal, dir, weaponKind, {
            scaleMul: 0.82,
            cqbShotgun: opts.cqbShotgun,
            slashTangent: opts.slashTangent,
            extraPoints: opts.extraPoints,
          })
          if (thermal)
            this.gore.thermalSpray(point, dir, goreIntensity * 1.15, true, gibScale, opts.slashTangent)
          else
            this.gore.spray(
              point,
              dir,
              goreIntensity * 1.15,
              true,
              electric,
              gibScale,
              sprayStyle,
              opts.slashTangent,
            )
        }
        if (exitSplatter)
          this.sprayExitSplatter(
            point,
            dir,
            destroyHead
              ? Math.max(1.25, killProf.lethalWallScale * 1.12)
              : Math.max(0.48, killProf.lethalWallScale * (opts.cleanArmorPierce ? 0.78 : 0.96)),
            thermal,
            weaponKind === 'arc',
            !thermal && (weaponKind === 'katana' || weaponKind === 'blade') ? opts.slashTangent : null,
            weaponKind,
            true,
          )
        if (opts.saber) this.fx.saberCleave(point, normal, decap ? 'decap' : 'flesh')
        else if (thermal) this.fx.phaserMelt(point)
        else this.fx.audio.headshot(point, destroyHead)
        if (fromPlayer) {
          this.setHitFeedback(
            opts.saber
              ? 'SABER CLEAVE · DECAPITATION'
              : decap
                ? 'VITAL KILL · DECAPITATION'
                : thermal
                  ? 'VITAL KILL · THERMAL HEAD'
                  : opts.source === 'arc'
                    ? 'VITAL KILL · BIO-ARC HEAD'
                    : opts.barrierPierced
                      ? 'BARRIER PIERCED · HEADSHOT'
                      : helmetPiercedOnKill
                        ? 'ARMOR PIERCED · HEADSHOT'
                        : opts.graceKill
                          ? 'VITAL KILL · CRANIAL SHOCK'
                          : 'VITAL KILL · HEADSHOT',
            true,
            !!opts.graceKill,
            'critical',
          )
        }
      } else {
        // Center-mass heart/spine vital kill — either shatter chest plate or punch a clean AP pinhole straight through!
        if (b.anatomy.plateHp > 0) {
          if (opts.cleanArmorPierce) {
            platePiercedOnKill = true
            b.anatomy.plateHp = Math.max(1, b.anatomy.plateHp - 12)
            this.syncTorsoVisuals(b)
            this.fx.armorSpall(point, normal, 8, false)
          } else {
            b.anatomy.plateHp = 0
            plateBrokenOnKill = true
            this.syncTorsoVisuals(b)
            this.fx.armorSpall(point, normal, 22, true)
          }
        }
        const deg = this.degradeTorso(b, point, normal, dir, weaponKind, {
          torsoDamage: torsoDmg,
          allowRupture: canRuptureTorso,
          immediateRupture: opts.chestRupture,
          thermal,
        })
        if (deg.stage === 2) {
          if (thermal)
            this.gore.thermalSpray(point, dir, goreIntensity * 1.5, true, gibScale, opts.slashTangent)
          else {
            this.gore.spray(
              point,
              dir,
              goreIntensity * 1.5,
              true,
              electric,
              gibScale,
              sprayStyle,
              opts.slashTangent,
            )
            this.triggerLensBlood(point, goreIntensity * 1.35)
          }
          if (exitSplatter)
            this.sprayExitSplatter(
              point,
              dir,
              Math.max(1.42, killProf.lethalWallScale * 1.12),
              thermal,
              weaponKind === 'arc',
              !thermal && (weaponKind === 'katana' || weaponKind === 'blade') ? opts.slashTangent : null,
              weaponKind,
              true,
            )
        } else {
          // Intact or torn-cloth lethal vitals kill: weapon-specific chest entry (+ exit!) wound, no hollow rupture!
          this.attachPartWound(b, b.model.body, 'body', point, normal, dir, weaponKind, {
            scaleMul: 1.0,
            cqbShotgun: opts.cqbShotgun,
            slashTangent: opts.slashTangent,
            extraPoints: opts.extraPoints,
          })
          if (thermal)
            this.gore.thermalSpray(point, dir, goreIntensity * 1.15, true, gibScale, opts.slashTangent)
          else {
            this.gore.spray(
              point,
              dir,
              goreIntensity * 1.2,
              true,
              electric,
              gibScale,
              sprayStyle,
              opts.slashTangent,
            )
            if (sprayStyle !== 'blunt' && sprayStyle !== 'arc' && sprayStyle !== 'pinhole') {
              this.triggerLensBlood(point, goreIntensity * 0.85)
            }
          }
          if (exitSplatter)
            this.sprayExitSplatter(
              point,
              dir,
              opts.cleanArmorPierce ? killProf.lethalWallScale : Math.max(0.88, killProf.lethalWallScale),
              thermal,
              weaponKind === 'arc',
              !thermal && (weaponKind === 'katana' || weaponKind === 'blade') ? opts.slashTangent : null,
              weaponKind,
              true,
            )
        }
        if (opts.saber) this.fx.saberCleave(point, normal, plateBrokenOnKill ? 'armor' : 'flesh')
        else if (thermal) this.fx.phaserMelt(point)
        else this.fx.audio.vitalKill(point, b.anatomy.chestRuptured)
        if (fromPlayer) {
          this.setHitFeedback(
            opts.saber
              ? 'SABER CLEAVE · HEART CORE'
              : thermal
                ? opts.graceKill
                  ? 'VITAL KILL · THERMAL SHOCK'
                  : 'VITAL KILL · THERMAL SEAR'
                : opts.source === 'arc'
                  ? 'VITAL KILL · BIO-ARC FRY'
                  : opts.barrierPierced
                    ? 'BARRIER PIERCED · HEART CORE'
                    : platePiercedOnKill
                      ? 'ARMOR PIERCED · HEART CORE'
                      : opts.graceKill
                        ? 'VITAL KILL · CALIBER GRACE'
                        : 'VITAL KILL · HEART CORE',
            true,
            !!opts.graceKill,
            'critical',
          )
        }
      }

      // Spawn articulated Rapier3D physics ragdoll from the soldier's exact intact anatomy, live pose, and true momentum!
      // Carry 100% of true locomotion velocity (so sprinting soldiers tumble forward naturally), while capping
      // residual non-vital stagger knockback so pre-kill hits don't stack artificial blow-back on top of death momentum!
      const stagVx = b.velocity.x * 0.22
      const stagVz = b.velocity.z * 0.22
      const stagLen = Math.hypot(stagVx, stagVz)
      const stagScale = stagLen > 0.75 ? 0.75 / stagLen : 1
      this._deathVel.set(
        b.loc.velX + stagVx * stagScale,
        Math.min(0, b.velocity.y),
        b.loc.velZ + stagVz * stagScale,
      )
      b.ragdoll?.destroy()
      b.ragdoll = new Ragdoll(this.world, b.model, b.anatomy, {
        zone: killZone,
        hitPoint: point,
        dir,
        impulse: opts.impulse,
        baseVelocity: this._deathVel,
        role: b.role,
        impactStyle,
        slashTangent: opts.slashTangent,
        blastOrigin: opts.blastOrigin,
        decapitate: opts.headTrauma === 'decapitate',
        stridePhase: b.loc.stridePhase,
        moveSpeed: b.loc.speed,
        headgearOn: b.anatomy.headgearOn,
        floorY: b.body.translation().y - 0.99,
        boundsLimit: this.sector.boundsRadius - 0.5,
        rand: () => this.physicsRng.next(),
      })
      b.ragdoll.getCenter(b.corpsePos)
      const heavyKill = headDestroyed || b.anatomy.chestRuptured || plateBrokenOnKill || opts.impulse >= 7
      if (fromPlayer) {
        this.triggerJuice(heavyKill ? 0.032 : 0.016, heavyKill ? 0.52 : 0.24)
        this.recordHitReport(b, killZone, {
          lethal: true,
          grace: !!opts.graceKill,
          armorHit: plateBrokenOnKill || platePiercedOnKill || helmetPiercedOnKill || helmetCrumbledOnKill,
          armorBroken: plateBrokenOnKill || helmetCrumbledOnKill,
          armorPierced: platePiercedOnKill || helmetPiercedOnKill,
          barrierPierced: !!opts.barrierPierced,
          helmetCrumbled: helmetCrumbledOnKill,
          headDestroyed,
          chestRuptured: b.anatomy.chestRuptured,
        })
      }

      // Alert nearby squadmates that a teammate just dropped (head glance, cover shift, radio chirp)
      if (this.settings.hostile) {
        const sq = b.team === 'friendly' ? this.friendlySquad : this.squad
        const members = this.buildSquadViews(false, false, b.team)
        if (sq.recordCasualty(b.corpsePos, this.worldTime, members) && sq.canRadio(this.worldTime, 1.8)) {
          this.fx.radioChirp('manDown')
        }
      }

      // Arc-Soldier vital kill discharges a stun arc to nearby enemies!
      if (electric && fromPlayer) {
        this.fx.burst(point, 0x52f6ff, 26, 8)
        for (const other of this.bots) {
          if (other === b || !other.anatomy.alive || other.ai.extracted) continue
          if (other.team === 'friendly' && !this.settings.friendlyFire) continue
          const op = vec(other.body.translation())
          if (op.distanceTo(point) < 4.5) {
            other.anatomy.stagger = Math.max(other.anatomy.stagger, 0.55)
            other.anatomy.electrified = 0.75
            other.poseDirty = true
            this.fx.line(point, op.clone().add(new V(0, 0.3, 0)), 0x62f8ff, 0.025, 0.14)
          }
        }
      }
      return
    }

    // --- NON-VITAL HIT: SUPER SOLDIER RESILIENCE (NO BLEEDOUT, INSTANT CLOT / CAUTERIZE, STAGGER, WEAPON-GATED DISMEMBERMENT) ---
    b.burstLeft = 0
    b.ai.laserTime = 0
    b.ai.rocketWindup = 0
    b.ai.needsCover = true
    b.ai.lastHurtTime = this.worldTime
    b.anatomy.stagger = Math.max(b.anatomy.stagger, opts.stagger * this.archetype.staggerMult)
    b.anatomy.staggerDir.copy(dir).setY(0).normalize()
    b.anatomy.clotFlash = 0.65
    b.anatomy.clotCount++
    b.velocity.addScaledVector(dir, Math.min(2.4, opts.impulse * 0.42))

    // Brief stagger interrupts enemy aim timer slightly
    b.fire = Math.max(b.fire, 0.32 * opts.stagger * this.archetype.staggerMult)

    if (zone === 'torso' || zone === 'vitals') {
      // Non-vital outer chest/flank wound — chips/melts chest armor plate if worn, instant clot/cauterize, zero bleedout!
      let armorHit = false
      let armorBroken = false
      if (b.anatomy.plateHp > 0 && localPoint.y > 0.12) {
        armorHit = true
        const dmg = opts.cleanArmorPierce ? 8 : (opts.armorMelt ?? opts.plateDamage ?? 30)
        b.anatomy.plateHp = Math.max(0, b.anatomy.plateHp - dmg)
        armorBroken = b.anatomy.plateHp === 0
        if (armorBroken) {
          b.model.plateIntact.visible = false
          b.model.plateDamaged.visible = true
        }
        if (opts.armorMelt) this.fx.burst(point, 0xff8c24, armorBroken ? 24 : 14, 6)
        else this.fx.armorSpall(point, normal, armorBroken ? 22 : opts.cleanArmorPierce ? 6 : 12, armorBroken)
      }
      b.anatomy.torsoTwist = T.MathUtils.clamp(
        b.anatomy.torsoTwist + (localPoint.x >= 0 ? -0.55 : 0.55),
        -0.9,
        0.9,
      )
      const hitFrontPlate =
        !opts.cleanArmorPierce && armorHit && Math.abs(localPoint.x) <= 0.185 && localPoint.z > 0
      // Non-vital outer torso hits progressively degrade torso cloth/tissue up to Stage 1 (torn) while alive!
      if (!hitFrontPlate) {
        this.degradeTorso(b, point, normal, dir, weaponKind, {
          torsoDamage: torsoDmg,
          allowRupture: false,
          thermal,
        })
      }
      this.attachPartWound(b, b.model.body, 'body', point, normal, dir, weaponKind, {
        scaleMul: 0.96,
        cqbShotgun: opts.cqbShotgun,
        armorSurface: hitFrontPlate,
        slashTangent: opts.slashTangent,
        allowExit: !armorHit || !!opts.cleanArmorPierce,
        extraPoints: opts.extraPoints,
      })
      if (opts.saber) {
        this.gore.thermalSpray(
          point,
          dir,
          goreIntensity * (armorHit ? 0.75 : 1),
          false,
          gibScale,
          opts.slashTangent,
        )
        this.fx.saberCleave(point, normal, armorHit ? 'armor' : 'flesh')
      } else if (thermal) {
        this.gore.thermalSpray(
          point,
          dir,
          goreIntensity * (armorHit ? 0.75 : 1),
          false,
          gibScale,
          opts.slashTangent,
        )
        this.fx.phaserMelt(point)
      } else {
        const nvProf = WEAPON_BLOOD_PROFILES[weaponKind] ?? WEAPON_BLOOD_PROFILES.vx07
        if (!hitFrontPlate) b.anatomy.bleedTrauma += nvProf.bleedPerHit
        this.gore.spray(
          point,
          dir,
          goreIntensity * (armorHit ? 0.75 : 1.12),
          false,
          electric,
          gibScale,
          sprayStyle,
          opts.slashTangent,
        )
        // Super Soldiers clot fast so they don't bleed out, but live flesh hits still spray blood across nearby walls & floors!
        if (exitSplatter && !hitFrontPlate && nvProf.nonVitalWallScale > 0) {
          this.sprayExitSplatter(
            point,
            dir,
            nvProf.nonVitalWallScale * Math.min(1.25, 0.75 + goreIntensity * 0.25),
            false,
            weaponKind === 'arc',
            weaponKind === 'katana' || weaponKind === 'blade' ? opts.slashTangent : null,
            weaponKind,
            false,
          )
        }
        this.fx.audio.impact(armorHit ? (armorBroken ? 'armorBreak' : 'armor') : 'flesh', point, 0.9)
      }
      if (fromPlayer) {
        this.setHitFeedback(
          opts.barrierPierced
            ? 'BARRIER PIERCED · CLOTTED'
            : armorBroken
              ? opts.armorMelt
                ? 'PLATE MELTED · CAUTERIZED'
                : 'PLATE SHATTERED · CLOTTED'
              : armorHit
                ? opts.armorMelt
                  ? 'ARMOR MELTING · CAUTERIZED'
                  : opts.cleanArmorPierce
                    ? 'ARMOR PIERCED · CLOTTED'
                    : 'ARMOR CHIPPED · CLOTTED'
                : thermal
                  ? 'TORSO WOUND · CAUTERIZED'
                  : opts.source === 'arc'
                    ? 'TORSO SHOCK · CONVULSED'
                    : 'TORSO WOUND · CLOTTED',
          false,
          false,
          armorHit ? 'armor' : 'flesh',
        )
        this.recordHitReport(b, 'torso', {
          armorHit,
          armorBroken,
          armorPierced: armorHit && !!opts.cleanArmorPierce,
          barrierPierced: !!opts.barrierPierced,
        })
      }
      return
    }

    // Limb zone: armR, armL, legR, legL
    const limbDmg = opts.limbDamage * this.archetype.limbDamageMult
    if (canSever) {
      b.anatomy.limbs[zone] = Math.max(0, b.anatomy.limbs[zone] - limbDmg)
    } else {
      const floor = Math.min(b.anatomy.limbs[zone], 10)
      b.anatomy.limbs[zone] = Math.max(floor, b.anatomy.limbs[zone] - limbDmg)
    }
    const isArm = zone === 'armR' || zone === 'armL'
    if (zone === 'armR') {
      b.anatomy.armKick[0] = 1
      b.anatomy.torsoTwist = T.MathUtils.clamp(b.anatomy.torsoTwist + 0.65, -0.9, 0.9)
    } else if (zone === 'armL') {
      b.anatomy.armKick[1] = 1
      b.anatomy.torsoTwist = T.MathUtils.clamp(b.anatomy.torsoTwist - 0.65, -0.9, 0.9)
    } else if (zone === 'legR') {
      b.anatomy.legBuckle[0] = 1
    } else {
      b.anatomy.legBuckle[1] = 1
    }

    if (canSever && b.anatomy.limbs[zone] <= 0) {
      this.severLimb(b, zone, dir, opts.impulse, goreIntensity, thermal, weaponKind)
      if (fromPlayer) {
        this.setHitFeedback(
          opts.saber
            ? isArm
              ? 'SABER CLEAVE · ARM SEVERED'
              : 'SABER CLEAVE · LEG SEVERED'
            : thermal
              ? isArm
                ? 'ARM SEVERED · SEARED'
                : 'LEG SEVERED · SEARED'
              : isArm
                ? 'ARM SEVERED · CLOTTED'
                : 'LEG SEVERED · CLOTTED',
          false,
          false,
          'flesh',
        )
        this.recordHitReport(b, zone, { severed: true })
      }
    } else {
      if (b.anatomy.limbs[zone] <= 55) b.model.limbWear[zone].visible = true
      this.attachPartWound(b, woundPartObj, woundSubPart, point, normal, dir, weaponKind, {
        scaleMul: 0.88,
        cqbShotgun: opts.cqbShotgun,
        slashTangent: opts.slashTangent,
        extraPoints: opts.extraPoints,
      })
      if (opts.saber) {
        this.gore.thermalSpray(point, dir, goreIntensity * 0.9, false, gibScale, opts.slashTangent)
        this.fx.saberCleave(point, normal, 'flesh')
      } else if (thermal) {
        this.gore.thermalSpray(point, dir, goreIntensity * 0.9, false, gibScale, opts.slashTangent)
        this.fx.phaserMelt(point)
      } else {
        const nvProf = WEAPON_BLOOD_PROFILES[weaponKind] ?? WEAPON_BLOOD_PROFILES.vx07
        b.anatomy.bleedTrauma += nvProf.bleedPerHit * 0.9
        this.gore.spray(
          point,
          dir,
          goreIntensity * 1.05,
          false,
          electric,
          gibScale,
          sprayStyle,
          opts.slashTangent,
        )
        if (exitSplatter && nvProf.nonVitalWallScale > 0) {
          this.sprayExitSplatter(
            point,
            dir,
            nvProf.nonVitalWallScale * 0.88 * Math.min(1.25, 0.75 + goreIntensity * 0.25),
            false,
            weaponKind === 'arc',
            weaponKind === 'katana' || weaponKind === 'blade' ? opts.slashTangent : null,
            weaponKind,
            false,
          )
        }
        this.fx.audio.impact('flesh', point, 0.85)
      }
      const fractured = !canSever && b.anatomy.limbs[zone] <= 15
      const bothLegsCrippled = fractured && !isArm && fracturedLegCount(b.anatomy) >= 2
      if (bothLegsCrippled && b.loc.downedBlend === 0) {
        b.loc.fallToProne = true
        b.loc.proneBlend = 1
        b.burstLeft = 0
        b.ai.laserTime = 0
        b.ai.coverId = -1
        b.ai.state = 'engage'
        b.anatomy.stagger = Math.max(b.anatomy.stagger, 0.36)
      }
      if (fromPlayer) {
        this.setHitFeedback(
          opts.barrierPierced
            ? 'BARRIER PIERCED · CLOTTED'
            : thermal
              ? isArm
                ? 'ARM WOUND · CAUTERIZED'
                : 'LEG WOUND · CAUTERIZED'
              : opts.source === 'arc'
                ? isArm
                  ? 'ARM SHOCK · CONVULSED'
                  : 'LEG SHOCK · CONVULSED'
                : bothLegsCrippled
                  ? 'LEGS CRIPPLED · DOWNED'
                  : fractured
                    ? isArm
                      ? 'ARM FRACTURED · CLOTTED'
                      : 'LEG FRACTURED · CLOTTED'
                    : isArm
                      ? 'ARM WOUND · CLOTTED'
                      : 'LEG WOUND · CLOTTED',
          false,
          false,
          'flesh',
        )
        this.recordHitReport(b, zone, { fractured, barrierPierced: !!opts.barrierPierced })
      }
    }
  }

  private applyNearMissSuppression(
    origin: Vec,
    dir: Vec,
    maxDist: number,
    power: number,
    directHitBot?: Bot,
    attackerTeam: SoldierTeam = 'friendly',
  ) {
    if (!this.settings.hostile) return
    const radius = 1.65
    const radiusSq = radius * radius
    for (const b of this.bots) {
      if (!b.anatomy.alive || b.ai.extracted || b === directHitBot) continue
      if (b.team === attackerTeam) continue
      const bp = b.body.translation()
      this._suppToBot.set(
        bp.x - origin.x,
        bp.y + 0.35 - stanceDrop(b.anatomy) * b.loc.downedBlend - origin.y,
        bp.z - origin.z,
      )
      const proj = this._suppToBot.dot(dir)
      if (proj < 0.4 || proj > maxDist + 0.5) continue
      const perpSq = this._suppToBot.lengthSq() - proj * proj
      if (perpSq >= radiusSq) continue

      const closeness = 1 - Math.sqrt(Math.max(0, perpSq)) / radius
      const resist = b.spec.suppressResist
      const add = (0.18 + closeness * 0.28) * Math.min(1.6, power) * resist
      b.ai.suppression = Math.min(1, b.ai.suppression + add)
      b.ai.flinchDuck = Math.min(1, b.ai.flinchDuck + (0.42 + closeness * 0.48) * resist)
      // Heavy suppression rattles aim, breaks sniper lock, and makes exposed soldiers duck back into cover!
      if (b.ai.suppression > 0.58) {
        if (b.ai.state === 'telegraph') {
          b.ai.laserTime = 0
          b.ai.state = 'engage'
          b.ai.needsCover = true
        } else if (b.ai.state === 'peek') {
          b.ai.state = 'inCover'
          b.ai.stateTimer = 0.72 + this.rand() * 0.45
        } else if (b.role !== 'heavy') {
          b.ai.needsCover = true
        }
      }
    }
  }

  /**
   * Freeze a living Super Soldier solid right where they stand (K-50 Cryo-Stasis):
   * instant kill anywhere on the body, zero blood, pose-locked crystalline ice statue with solid static collider!
   */
  private freezeBotSolid(b: Bot, zone: HitZone, point: Vec, dir: Vec) {
    if (!b.anatomy.alive) return
    if (b.team === 'friendly' && !this.settings.friendlyFire) return
    b.anatomy.alive = false
    b.anatomy.frozen = true
    b.anatomy.frozenShattered = false
    b.anatomy.iceMaxHp = 100
    b.anatomy.iceHp = 100
    b.anatomy.deathWeapon = 'cryo'
    b.anatomy.deathZone = zone
    b.anatomy.deathPoolMode = 'cryo'
    b.anatomy.corpsePoolSpawned = true
    b.thermalDeath = false
    b.corpseAge = 0
    b.corpseCleared = false
    b.cryoMistTimer = 0.25
    b.hp = 0
    b.dead = b.team === 'friendly' || b.isReinforcement ? Infinity : Math.max(0, this.settings.respawnTime)
    b.burstLeft = 0
    b.muzzleTimer = 0
    b.ai.laserTime = 0
    b.ai.rocketWindup = 0
    b.ai.grenadeWindup = 0
    b.ai.qrfCallTimer = 0
    b.ai.fastRopeTimer = 0
    b.ai.coverId = -1
    b.ai.coverCrouch = 0
    b.model.muzzleFlash.visible = false
    b.model.vitalOverlay.head.visible = false
    b.model.vitalOverlay.heart.visible = false
    b.model.vitalOverlay.graceRing.visible = false

    const pos = vec(b.body.translation())
    b.corpsePos.copy(pos)
    b.corpseYaw = b.model.root.rotation.y
    b.corpseGroundY = Math.max(0.016, pos.y - 0.974)
    this.syncBotPose(b, pos, true)

    // Disable active bot collider so the bot can cleanly respawn later, and spawn a dedicated solid frozen-statue collider!
    b.collider.setEnabled(false)
    b.collider.setCollisionGroups(0)
    b.collider.setSolverGroups(0)
    b.body.setEnabled(false)

    this.destroyFrozenCollider(b)
    const downed = isDowned(b.anatomy)
    const halfH = downed ? 0.32 : Math.max(0.36, 0.58 - b.loc.crouch * 0.18)
    const colY = b.corpseGroundY + halfH + 0.375
    const fBody = this.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, colY, pos.z),
    )
    const fCol = this.world.createCollider(
      R.ColliderDesc.capsule(halfH, 0.38)
        .setCollisionGroups(0xffffffff >>> 0)
        .setSolverGroups(0xffffffff >>> 0),
      fBody,
    )
    this.world.propagateModifiedBodyPositionsToColliders()
    b.frozenBody = fBody
    b.frozenCollider = fCol
    this.frozenByColliderHandle.set(fCol.handle, b)

    applyCryoFreezeRig(b.model)
    setSoldierMatrixAutoUpdate(b.model, false)

    if (b.team === 'friendly') {
      this.friendlyCasualties++
      this.say(`ALLY DOWN  /  ${b.spec.label}`, 1.6)
    } else {
      this.kills++
      this.vitalKills++
      if (this.isMissionMode) {
        const views = this.buildMissionBotViews()
        if (this.territory.active) {
          const tk = this.territory.onBotKilled(b.ai.baseId, this.eye, b.corpsePos, false, false, views, this.sector)
          if (tk.spawnReservesBaseId) this.spawnTerritoryBaseReserves(tk.spawnReservesBaseId)
        } else {
          const mKill = this.mission.onBotKilled(
            { isHvt: b.ai.isHvt, zone: b.ai.zone, role: b.role },
            true,
            views,
            this.sector,
            this.eye,
            false,
            { victimPos: b.corpsePos, loudKill: false },
          )
          const hvtUpper = (this.sector.hvtName ?? 'Dr. Kestrel').toUpperCase()
          const hvtRoleUpper = (this.sector.hvtTitle ?? 'DIRECTOR').toUpperCase()
          if (mKill.hvtDone) {
            this.fx.audio.uiCue('objectiveDone')
            this.say(
              mKill.exfilUnlocked
                ? `${hvtRoleUpper} FROZEN SOLID  /  PROCEED TO EXTRACTION PAD`
                : `HVT FROZEN SOLID  /  ${hvtUpper} NEUTRALIZED`,
              2.8,
            )
          } else if (mKill.vipBreakout) {
            this.deployBreakoutSmoke()
            this.fx.audio.uiCue('vipBreakout')
            this.fx.radioChirp('flank')
            this.say(`VIP BODYGUARD FROZEN  /  ${hvtUpper} BREAKING FOR ${this.mission.vipEvacLabel}`, 2.8)
          } else if (mKill.exfilUnlocked) {
            this.fx.audio.uiCue('objectiveDone')
            this.say('OBJECTIVES COMPLETE  /  PROCEED TO EXTRACTION PAD', 2.8)
          }
        }
      }
      this.focus = Math.min(this.archetype.btMaxFocus, this.focus + this.archetype.btKillRefund)
    }

    const chestWorld = new V(pos.x, b.corpseGroundY + (downed ? 0.55 : 1.15), pos.z)
    this.fx.cryoFreezeBurst(chestWorld, b.corpseGroundY)
    this.fx.burst(point, 0xdcfcff, 16, 5.2)
    this.triggerJuice(0.024, 0.32)
    this.setHitFeedback('CRYO-STASIS · FROZEN SOLID', true, false, 'armor')
    this.recordHitReport(b, zone, { lethal: true, frozen: true })

    if (this.settings.hostile) {
      const sq = b.team === 'friendly' ? this.friendlySquad : this.squad
      const members = this.buildSquadViews(false, false, b.team)
      if (sq.recordCasualty(b.corpsePos, this.worldTime, members) && sq.canRadio(this.worldTime, 1.8)) {
        this.fx.radioChirp('manDown')
      }
    }
    void dir
  }

  /** Catastrophically shatter a standing frozen ice statue into glittering 3D crystal chunks (zero blood!). */
  private shatterFrozenTarget(target: AnatomicalTarget, point: Vec, dir: Vec, fromPlayer = true) {
    if (!target.anatomy.frozen || target.anatomy.frozenShattered) return
    target.anatomy.iceHp = 0
    target.anatomy.frozenShattered = true
    this.destroyFrozenCollider(target)

    const floorY = target.corpseGroundY
    const center = new V(target.corpsePos.x, floorY + 1.05, target.corpsePos.z)
    this.fx.cryoShatterBurst(center, dir, false, floorY)

    if ('body' in target) {
      this.gore.clearWoundsFor(target.model.root)
      clearCryoFreezeRig(target.model)
      target.model.root.visible = false
      target.shade.visible = false
      target.corpseCleared = true
      // Reinforcement garrison/QRF bots must be pruned from `this.bots` — but defer while they
      // remain the active HUD Ballistics `lastHit` target inside its 4.6s display window!
      if (target.isReinforcement) this._pendingEnemyReinforcementPrune = true
      if (fromPlayer) {
        this.recordHitReport(target, target.anatomy.deathZone ?? 'vitals', {
          lethal: true,
          frozen: true,
          frozenShattered: true,
        })
      }
    } else {
      const idx = this.corpses.indexOf(target)
      if (idx >= 0) this.corpses.splice(idx, 1)
      this.removeCorpse(target)
    }

    if (fromPlayer) {
      this.triggerJuice(0.026, 0.36)
      this.setHitFeedback('ICE STATUE SHATTERED', true, false, 'armor')
    }
    void point
  }

  /**
   * Smart weapon-matched damage against a standing frozen ice statue:
   * - Cryo hits ping harmlessly with frosty sparks
   * - Heavy / explosive / melee / anti-materiel / CQB shotgun hits shatter the entire statue immediately
   * - Light gunfire chips & visibly fractures the ice (taking 2-3 hits to shatter; headshots pop the frozen head!)
   */
  private damageFrozenTarget(
    target: AnatomicalTarget,
    zone: HitZone,
    point: Vec,
    dir: Vec,
    weaponKind: WeaponImpactKind,
    opts: { cqbShotgun?: boolean; fromPlayer?: boolean } = {},
  ) {
    if (!target.anatomy.frozen || target.anatomy.frozenShattered) return
    const fromPlayer = opts.fromPlayer ?? true
    const floorY = target.corpseGroundY

    // Firing another Cryo round at an already-frozen statue rings the ice harmlessly instead of breaking your trophy!
    if (weaponKind === 'cryo') {
      this.fx.burst(point, 0xc8fcff, 12, 4.5)
      this.fx.audio.cryoShatter(point, false)
      if (fromPlayer) this.setHitFeedback('CRYO · ALREADY FROZEN', false, false, 'armor')
      return
    }

    const instantShatter =
      weaponKind === 'k50' ||
      weaponKind === 'bolter' ||
      weaponKind === 'm90' ||
      weaponKind === 'singularity' ||
      weaponKind === 'grenade' ||
      weaponKind === 'saber' ||
      weaponKind === 'katana' ||
      weaponKind === 'blade' ||
      weaponKind === 'breacher' ||
      weaponKind === 'blunt_prop' ||
      (weaponKind === 'sg12' && !!opts.cqbShotgun)

    if (instantShatter) {
      this.shatterFrozenTarget(target, point, dir, fromPlayer)
      return
    }

    const dmg =
      weaponKind === 'x4'
        ? 52
        : weaponKind === 'arc'
          ? 56
          : weaponKind === 'enemy_marksman'
            ? 46
            : weaponKind === 'vx07'
              ? zone === 'head'
                ? 55
                : 38
              : weaponKind === 'sg12'
                ? 34
                : weaponKind === 'p42'
                  ? zone === 'head'
                    ? 42
                    : 26
                  : 20

    const prevHp = target.anatomy.iceHp
    target.anatomy.iceHp = Math.max(0, target.anatomy.iceHp - dmg)

    if (target.anatomy.iceHp <= 0) {
      this.shatterFrozenTarget(target, point, dir, fromPlayer)
      return
    }

    // Precision headshot on a frozen statue shatters the frozen head right off!
    if (zone === 'head' && target.anatomy.headIntact && target.anatomy.iceHp <= 65) {
      target.anatomy.headIntact = false
      target.model.head.visible = false
      setCryoCrackedRig(target.model)
      this.fx.cryoShatterBurst(point, dir, true, floorY)
      if (fromPlayer) {
        this.triggerJuice(0.016, 0.22)
        this.setHitFeedback('FROZEN HEAD SHATTERED', false, false, 'armor')
        if ('body' in target) {
          this.recordHitReport(target, 'head', { frozen: true, iceCracked: true, headDestroyed: true })
        }
      }
      return
    }

    // Chip & visibly crack the ice surface!
    if (prevHp > 65 && target.anatomy.iceHp <= 65) {
      setCryoCrackedRig(target.model)
    }
    this.fx.cryoChipBurst(point, dir, floorY)
    if (weaponKind === 'x4') {
      // Thermal plasma steams off the frozen surface
      this.fx.smoke(point.clone(), new V(0, 0.9, 0), {
        color: 0xe6fbff,
        size: 0.3,
        grow: 0.9,
        life: 0.75,
        opacity: 0.45,
        rise: 0.6,
      })
    }
    if (fromPlayer) {
      this.setHitFeedback(
        target.anatomy.iceHp <= 65 ? 'ICE STATUE CRACKED' : 'ICE CHIPPED',
        false,
        false,
        'armor',
      )
      if ('body' in target) {
        this.recordHitReport(target, zone, { frozen: true, iceCracked: target.anatomy.iceHp <= 65 })
      }
    }
  }

  /** Shatter any standing frozen ice statues caught inside an explosion, rocket, barrel, airstrike, or singularity! */
  private blastFrozenStatues(blastPos: Vec, radius: number, weaponKind: WeaponImpactKind, fromPlayer = true) {
    if (this.frozenByColliderHandle.size === 0) return
    const radiusSq = radius * radius
    const bx = blastPos.x
    const by = blastPos.y
    const bz = blastPos.z
    for (const b of this.bots) {
      if (b.ai.extracted || b.anatomy.alive || b.corpseCleared || !b.anatomy.frozen || b.anatomy.frozenShattered) continue
      const dx = b.corpsePos.x - bx
      const dy = b.corpsePos.y - by
      const dz = b.corpsePos.z - bz
      const distSq = dx * dx + dy * dy + dz * dz
      if (distSq > radiusSq) continue
      if (distSq > 1e-8) {
        const inv = 1 / Math.sqrt(distSq)
        this._ammoScratchA.set(dx * inv, dy * inv, dz * inv)
      } else {
        this._ammoScratchA.set(0, 1, 0)
      }
      this.damageFrozenTarget(b, 'vitals', b.corpsePos, this._ammoScratchA, weaponKind, {
        cqbShotgun: true,
        fromPlayer,
      })
    }
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i]
      if (!c.anatomy.frozen || c.anatomy.frozenShattered) continue
      const dx = c.corpsePos.x - bx
      const dy = c.corpsePos.y - by
      const dz = c.corpsePos.z - bz
      const distSq = dx * dx + dy * dy + dz * dz
      if (distSq > radiusSq) continue
      if (distSq > 1e-8) {
        const inv = 1 / Math.sqrt(distSq)
        this._ammoScratchA.set(dx * inv, dy * inv, dz * inv)
      } else {
        this._ammoScratchA.set(0, 1, 0)
      }
      this.damageFrozenTarget(c, 'vitals', c.corpsePos, this._ammoScratchA, weaponKind, {
        cqbShotgun: true,
        fromPlayer,
      })
    }
  }

  private fireWeapon(gun: ResolvedFirearmSpec) {
    if (!this.settings.infiniteAmmo) {
      this.mags[this.kit]--
      this.syncActiveMag(this.kit)
    }
    this.attack = gun.fireInterval
    this.kick = Math.min(1.8, this.kick * 0.35 + gun.kick)
    this.fireLatch = !gun.auto
    if (this.settings.hostile) this.squad.notifyPlayerGunshot(this.eye, this.worldTime)
    if (this.isMissionMode) {
      const noiseRadius =
        gun.modeId === 'bolter'
          ? 56
          : gun.modeId === 'ap'
            ? 38
            : gun.modeId === 'cryo'
              ? 24
              : gun.modeId === 'singularity'
                ? 68
                : gun.modeId === 'dragons_breath'
                  ? 48
                  : gun.modeId === 'breacher'
                    ? 58
                    : gun.modeId === 'disintegrator'
                      ? 16
                      : gun.id === 'm77'
                        ? 26
                        : gun.id === 'p42'
                          ? 13
                          : gun.id === 'x4'
                            ? 14
                            : gun.id === 'vx07'
                              ? 34
                              : gun.id === 'sg12'
                                ? 42
                                : gun.id === 'k50'
                                  ? 72
                                  : 76
      this.emitMissionNoise(this.eye, noiseRadius, true)
    }

    const muzzle = this.eye.clone().add(new V(0.14, -0.13, -0.73).applyQuaternion(this.camera.quaternion))
    const baseDir = this.aimDirection()
    const right = new V(1, 0, 0).applyQuaternion(this.camera.quaternion)
    const camUp = new V(0, 1, 0).applyQuaternion(this.camera.quaternion)

    // Bot poses & world matrices sync lazily per broadphase match in syncTargetForRaycast()
    this.matrixSynced.clear()

    this.lastShotBarrierPierces = 0
    this.fx.audio.gunshot(gun.id, {
      ammoLeft: this.settings.infiniteAmmo ? gun.magSize : this.mags[this.kit],
      magSize: gun.magSize,
      mode: gun.modeId,
    })
    this.recoilTorque = (this.rand() - 0.5) * 2
    if (gun.id === 'sg12') this.pumpTimer = 0.42
    if (gun.id === 'm90') this.blastFlash = Math.max(this.blastFlash, 0.42)
    this.fx.flashLight(
      muzzle,
      gun.flashColor,
      gun.modeId === 'bolter'
        ? 7.2
        : gun.modeId === 'ap'
          ? 4.4
          : gun.modeId === 'cryo'
            ? 5.8
            : gun.modeId === 'singularity'
              ? 8.4
              : gun.id === 'p42'
                ? 2.6
                : gun.id === 'vx07'
                  ? 3.8
                  : gun.id === 'x4'
                    ? 2.8
                    : 6.4,
      gun.id === 'k50' || gun.id === 'm90' || gun.modeId === 'bolter' ? 11 : gun.id === 'p42' ? 6 : 7.5,
      gun.id === 'p42'
        ? 0.048
        : gun.id === 'vx07' && (gun.modeId === 'standard' || gun.modeId === 'ap')
          ? 0.055
          : 0.085,
    )
    if (
      gun.id !== 'x4' &&
      gun.id !== 'm77' &&
      gun.modeId !== 'cryo' &&
      gun.modeId !== 'singularity' &&
      gun.modeId !== 'dragons_breath'
    ) {
      this.fx.muzzleSmoke(
        muzzle,
        baseDir,
        gun.id === 'k50' || gun.id === 'sg12' || gun.modeId === 'bolter' || gun.modeId === 'breacher',
      )
    } else if (gun.modeId === 'dragons_breath') {
      this.fx.dragonFireMuzzle(muzzle, baseDir)
    } else if (gun.modeId === 'cryo') {
      // Cold frosty sublimation plume from muzzle!
      this.fx.smoke(muzzle.clone().addScaledVector(baseDir, 0.14), baseDir.clone().multiplyScalar(2.4), {
        color: 0xd8faff,
        size: 0.24,
        grow: 0.8,
        life: 0.65,
        opacity: 0.44,
        drag: 2.8,
        rise: -0.1,
      })
    }

    // Eject spinning brass casing or shotgun shell (skipped for caseless EM Railgun, Cryo, Singularity & X-4 Phaser)
    if (gun.casing !== 'none') {
      const casingKind: CasingKind = gun.casing
      this._casingPos
        .copy(this.eye)
        .addScaledVector(right, this.aiming ? 0.14 : 0.28)
        .addScaledVector(camUp, -0.13)
        .addScaledVector(this.forward, 0.42)
      this._casingVel
        .copy(right)
        .multiplyScalar(2.4 + this.rand() * 1.1)
        .addScaledVector(camUp, 1.55 + this.rand() * 0.75)
        .addScaledVector(this.forward, -0.45 + (this.rand() - 0.5) * 0.6)
        .add(this.velocity)
      this.fx.spawnCasing(
        this._casingPos,
        this._casingVel,
        casingKind,
        this.nav.elevationAt(this._casingPos.x, this._casingPos.z),
      )
    }

    const vitalGrace = this.effectiveVitalGrace()
    const headGrace = this.effectiveHeadGrace()
    const crouchSpreadMul = T.MathUtils.lerp(1, 0.65, this.crouch)
    const crouchRecoilMul = T.MathUtils.lerp(1, 0.78, this.crouch)

    // --- NEW WEAPON: M-77 SAWBLADE (EXACT-PLANE BISECTION + 3x RICOCHET DISC LAUNCHER) ---
    if (gun.id === 'm77') {
      this.spawnSawDisc(muzzle, baseDir, right, camUp, gun)
      this.pitch = Math.min(
        1.45,
        this.pitch + gun.recoilPitch * this.settings.recoil * this.archetype.recoilMult * crouchRecoilMul,
      )
      this.matrixSynced.clear()
      return
    }

    // --- ALT AMMO MODE: SG-12 DRAGON'S BREATH (BOUNCING MOLTEN MAGNESIUM SLAG) ---
    if (gun.modeId === 'dragons_breath') {
      this.fireDragonsBreath(gun, muzzle, baseDir, right, camUp, crouchSpreadMul)
      this.pitch = Math.min(
        1.45,
        this.pitch + gun.recoilPitch * this.settings.recoil * this.archetype.recoilMult * crouchRecoilMul,
      )
      this.matrixSynced.clear()
      return
    }

    // --- ALT AMMO MODE: SG-12 BREACHER SLUG (CSG WALL/COVER CARVING SABOT) ---
    if (gun.modeId === 'breacher') {
      this.fireBreacherSlug(gun, muzzle, baseDir, right, camUp, vitalGrace, headGrace, crouchSpreadMul)
      this.pitch = Math.min(
        1.45,
        this.pitch + gun.recoilPitch * this.settings.recoil * this.archetype.recoilMult * crouchRecoilMul,
      )
      this.matrixSynced.clear()
      return
    }

    // --- ALT AMMO MODE: X-4 MAX-SETTING PHASE DISINTEGRATOR (SKELETAL FLASH + ZERO-CORPSE DISSOLVE) ---
    if (gun.modeId === 'disintegrator') {
      this.fireDisintegrator(gun, muzzle, baseDir, vitalGrace, headGrace)
      this.pitch = Math.min(
        1.45,
        this.pitch + gun.recoilPitch * this.settings.recoil * this.archetype.recoilMult * crouchRecoilMul,
      )
      this.matrixSynced.clear()
      return
    }

    // --- ALT AMMO MODE 1: VX-07 18mm MASS-REACTIVE BOLTER MICRO-RPG ---
    if (gun.modeId === 'bolter') {
      const dir = baseDir.clone()
      const bloom = Math.max(0, this.kick - gun.kick - 0.04)
      if (bloom > 0) {
        const sp = (this.aiming ? gun.adsSpread : gun.spread) * Math.min(1.5, bloom) * crouchSpreadMul
        dir.addScaledVector(right, (this.rand() - 0.5) * sp)
        dir.addScaledVector(camUp, (this.rand() - 0.5) * sp)
        dir.normalize()
      }
      this.spawnBolter(muzzle, dir)
      this.pitch = Math.min(
        1.45,
        this.pitch + gun.recoilPitch * this.settings.recoil * this.archetype.recoilMult * crouchRecoilMul,
      )
      this.matrixSynced.clear()
      return
    }

    // --- ALT AMMO MODE 2: K-50 ZERO-KELVIN CRYO-STASIS LANCE ---
    if (gun.modeId === 'cryo') {
      const dir = baseDir.clone()
      const envHit = this.rayEnvironment(this.eye, dir, 220)
      let bestDist = envHit ? envHit.timeOfImpact : 220
      let bestTarget: AnatomicalTarget | undefined
      let bestZoneHit: ReturnType<typeof raycastAnatomy> = null
      const targets = this.collectTargets()
      for (const t of targets) {
        const alive = t.anatomy.alive && 'body' in t
        if (alive) this._fireToBot.copy(t.body.translation())
        else this._fireToBot.copy(t.corpsePos)
        this._fireToBot.sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        const wideEnv = !alive || isDowned(t.anatomy)
        const pad = wideEnv ? 2.2 : 1.2
        if (proj < -pad || proj > bestDist + pad) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq > (wideEnv ? 4.4 : 1.85)) continue
        this.syncTargetForRaycast(t)
        const hit = raycastAnatomy(
          this.eye,
          dir,
          bestDist,
          t.model,
          t.anatomy,
          vitalGrace,
          headGrace,
          false,
          true,
        )
        if (hit && hit.distance < bestDist) {
          bestDist = hit.distance
          bestTarget = t
          bestZoneHit = hit
        }
      }
      this._targets.length = 0
      this._fireEnd.copy(this.eye).addScaledVector(dir, bestDist)
      this.fx.cryoBeam(muzzle, this._fireEnd)
      if (bestTarget && bestZoneHit) {
        if (bestTarget.anatomy.alive && 'body' in bestTarget) {
          this.freezeBotSolid(bestTarget, bestZoneHit.zone, bestZoneHit.point, dir)
        } else if (bestTarget.anatomy.frozen) {
          this.damageFrozenTarget(bestTarget, bestZoneHit.zone, bestZoneHit.point, dir, 'cryo', {
            fromPlayer: true,
          })
        } else {
          // Frosting an existing dead ragdoll coats it with ice sparks & frosty mist
          this.fx.cryoChipBurst(bestZoneHit.point, dir, bestTarget.corpseGroundY)
        }
      } else if (envHit) {
        const body = envHit.collider.parent()
        if (body?.isDynamic()) {
          body.applyImpulseAtPoint(
            this._fireImpulse.copy(dir).multiplyScalar(gun.propImpulse),
            this._fireEnd,
            true,
          )
        }
        this.applyEnvironmentImpact(this._fireEnd, vec(envHit.normal), dir, envHit.collider, 'cryo', {
          power: 1.15,
        })
      }
      this.pitch = Math.min(
        1.45,
        this.pitch + gun.recoilPitch * this.settings.recoil * this.archetype.recoilMult * crouchRecoilMul,
      )
      this.matrixSynced.clear()
      return
    }

    // --- ALT AMMO MODE 3: M-90 SINGULARITY GENERATOR SLUG ---
    if (gun.modeId === 'singularity') {
      const dir = baseDir.clone()
      const envHit = this.rayEnvironment(this.eye, dir, 220)
      let bestDist = envHit ? envHit.timeOfImpact : 220
      let bestTarget: AnatomicalTarget | undefined
      let bestZoneHit: ReturnType<typeof raycastAnatomy> = null
      const targets = this.collectTargets()
      for (const t of targets) {
        const alive = t.anatomy.alive && 'body' in t
        if (alive) this._fireToBot.copy(t.body.translation())
        else this._fireToBot.copy(t.corpsePos)
        this._fireToBot.sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        const wideEnv = !alive || isDowned(t.anatomy)
        const pad = wideEnv ? 2.2 : 1.2
        if (proj < -pad || proj > bestDist + pad) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq > (wideEnv ? 4.4 : 1.85)) continue
        this.syncTargetForRaycast(t)
        const hit = raycastAnatomy(
          this.eye,
          dir,
          bestDist,
          t.model,
          t.anatomy,
          vitalGrace,
          headGrace,
          false,
          true,
        )
        if (hit && hit.distance < bestDist) {
          bestDist = hit.distance
          bestTarget = t
          bestZoneHit = hit
        }
      }
      this._targets.length = 0
      this._fireEnd.copy(this.eye).addScaledVector(dir, bestDist)
      this.fx.singularityBeam(muzzle, this._fireEnd)
      let directBot: Bot | undefined
      if (bestTarget && bestZoneHit) {
        if (bestTarget.anatomy.frozen) {
          this.shatterFrozenTarget(bestTarget, bestZoneHit.point, dir, true)
        } else if (bestTarget.anatomy.alive && 'body' in bestTarget) {
          directBot = bestTarget
          directBot.anatomy.stagger = Math.max(directBot.anatomy.stagger, 1.4)
          directBot.poseDirty = true
          directBot.burstLeft = 0
          directBot.ai.laserTime = 0
          directBot.ai.rocketWindup = 0
          this.setHitFeedback('SINGULARITY LOCKED · IMPLODING', false, false, 'critical')
        }
      } else if (envHit) {
        this.applyEnvironmentImpact(this._fireEnd, vec(envHit.normal), dir, envHit.collider, 'singularity', {
          power: 1.5,
          playAudio: false,
        })
      }
      const spawnPt = this._fireEnd.clone()
      if (envHit && !bestTarget) {
        spawnPt.addScaledVector(vec(envHit.normal), 0.72)
      }
      this.spawnSingularity(spawnPt, directBot)
      this.pitch = Math.min(
        1.45,
        this.pitch + gun.recoilPitch * this.settings.recoil * this.archetype.recoilMult * crouchRecoilMul,
      )
      this.matrixSynced.clear()
      return
    }

    // --- MULTI-TARGET & BARRIER OVER-PENETRATION (M-90 RAILGUN & P-42 LANCET HV-AP PISTOL) ---
    if (gun.pierceTargets || gun.pierceBarriers) {
      const dir = baseDir.clone()
      if (gun.pierceBarriers) {
        const bloom = Math.max(0, this.kick - gun.kick - 0.05)
        if (bloom > 0) {
          const sp = (this.aiming ? gun.adsSpread : gun.spread) * Math.min(1.5, bloom) * crouchSpreadMul
          dir.addScaledVector(right, (this.rand() - 0.5) * sp)
          dir.addScaledVector(camUp, (this.rand() - 0.5) * sp)
          dir.normalize()
        }
      }

      type BarrierHitEvent = {
        collider: R.Collider
        entryPt: Vec
        entryNormal: Vec
        entryDist: number
        exitPt: Vec
        exitNormal: Vec
        exitDist: number
        penetrated: boolean
        buriedEntry: boolean
        buriedExit: boolean
      }
      const barrierEvents: BarrierHitEvent[] = []
      let maxDist = 100
      let singleEnvHit: ReturnType<Sandbox['rayEnvironment']> = null

      if (gun.pierceBarriers) {
        let totalDist = 0
        let remainingSolid = gun.pierceBarriers
        const maxPierces = gun.maxBarrierPierces ?? 6
        let pierces = 0
        const skipped = new Set<number>()
        const segOrigin = this.eye.clone()
        const insideRay = new R.Ray(new V(), dir)

        for (let iter = 0; iter < maxPierces + 6 && totalDist < 220; iter++) {
          const hit = this.rayEnvironmentFiltered(segOrigin, dir, 220 - totalDist, skipped)
          if (!hit) {
            maxDist = 220
            break
          }
          const tEntry = hit.timeOfImpact
          const entryDist = totalDist + tEntry
          const entryPt = this.eye.clone().addScaledVector(dir, entryDist)
          const entryNormal = vec(hit.normal)
          const col = hit.collider
          const body = col.parent()
          const isGround = !body?.isDynamic() && entryPt.y <= 0.06 && entryNormal.y > 0.72 && dir.y < -0.02

          if (isGround || pierces >= maxPierces || remainingSolid <= 0.02) {
            barrierEvents.push({
              collider: col,
              entryPt,
              entryNormal,
              entryDist,
              exitPt: entryPt,
              exitNormal: entryNormal,
              exitDist: entryDist,
              penetrated: false,
              buriedEntry: tEntry < 0.012 && barrierEvents.length > 0,
              buriedExit: true,
            })
            maxDist = entryDist
            break
          }

          skipped.add(col.handle)
          const probeStep = 0.005
          const insidePt = entryPt.clone().addScaledVector(dir, probeStep)
          let thickness = probeStep
          let exitNormal = dir.clone()
          let grazing = false

          const isTriMesh = col.shapeType() === R.ShapeType.TriMesh
          if (isTriMesh) {
            // Closed TriMesh colliders (boulders, spires, crater meshes) are shells so `containsPoint` is false inside;
            // trace forward from `insidePt` with `solid = false` to find the actual exit face & true chord thickness!
            insideRay.origin = insidePt
            insideRay.dir = dir
            const exitHit = col.castRayAndGetNormal(insideRay, remainingSolid + 0.02, false)
            if (exitHit) {
              thickness = probeStep + exitHit.timeOfImpact
              if (thickness > remainingSolid) {
                barrierEvents.push({
                  collider: col,
                  entryPt,
                  entryNormal,
                  entryDist,
                  exitPt: entryPt,
                  exitNormal: entryNormal,
                  exitDist: entryDist,
                  penetrated: false,
                  buriedEntry: tEntry < 0.012 && barrierEvents.length > 0,
                  buriedExit: true,
                })
                maxDist = entryDist
                break
              }
              exitNormal = vec(exitHit.normal)
              if (exitNormal.dot(dir) < 0) exitNormal.negate()
              if (exitNormal.lengthSq() < 1e-6) exitNormal.copy(dir)
              else exitNormal.normalize()
            } else {
              const deepExit = col.castRay(insideRay, 32.0, false)
              const openTerrainFloor = entryNormal.y > 0.65 && dir.y < -0.02
              if (deepExit !== null || openTerrainFloor) {
                // Thick solid rock/spire or open ground trimesh exceeds penetration budget — embeds here!
                barrierEvents.push({
                  collider: col,
                  entryPt,
                  entryNormal,
                  entryDist,
                  exitPt: entryPt,
                  exitNormal: entryNormal,
                  exitDist: entryDist,
                  penetrated: false,
                  buriedEntry: tEntry < 0.012 && barrierEvents.length > 0,
                  buriedExit: true,
                })
                maxDist = entryDist
                break
              }
              // Grazed a razor-thin silhouette corner/edge (< 5mm chord)
              grazing = true
            }
          } else if (!col.containsPoint(insidePt)) {
            // Grazed a thin corner/edge (< 5mm chord)
            grazing = true
          } else {
            insideRay.origin = insidePt
            insideRay.dir = dir
            const exitHit = col.castRayAndGetNormal(insideRay, remainingSolid + 0.02, false)
            if (!exitHit) {
              // Solid obstacle exceeds remaining penetration budget — round embeds here!
              barrierEvents.push({
                collider: col,
                entryPt,
                entryNormal,
                entryDist,
                exitPt: entryPt,
                exitNormal: entryNormal,
                exitDist: entryDist,
                penetrated: false,
                buriedEntry: tEntry < 0.012 && barrierEvents.length > 0,
                buriedExit: true,
              })
              maxDist = entryDist
              break
            }
            thickness = probeStep + exitHit.timeOfImpact
            if (thickness > remainingSolid) {
              barrierEvents.push({
                collider: col,
                entryPt,
                entryNormal,
                entryDist,
                exitPt: entryPt,
                exitNormal: entryNormal,
                exitDist: entryDist,
                penetrated: false,
                buriedEntry: tEntry < 0.012 && barrierEvents.length > 0,
                buriedExit: true,
              })
              maxDist = entryDist
              break
            }
            exitNormal = vec(exitHit.normal)
            if (exitNormal.dot(dir) < 0) exitNormal.negate()
            if (exitNormal.lengthSq() < 1e-6) exitNormal.copy(dir)
            else exitNormal.normalize()
          }

          remainingSolid -= thickness
          pierces++
          const exitDist = entryDist + thickness
          const exitPt = this.eye.clone().addScaledVector(dir, exitDist)
          barrierEvents.push({
            collider: col,
            entryPt,
            entryNormal,
            entryDist,
            exitPt,
            exitNormal,
            exitDist,
            penetrated: true,
            buriedEntry: tEntry < 0.012 && barrierEvents.length > 0,
            buriedExit: grazing,
          })

          if (body?.isDynamic()) {
            body.applyImpulseAtPoint(
              this._fireImpulse.copy(dir).multiplyScalar(gun.propImpulse),
              entryPt,
              true,
            )
          }

          totalDist = exitDist + 0.008
          segOrigin.copy(this.eye).addScaledVector(dir, totalDist)
          maxDist = 220
        }

        // Suppress decals on buried internal seams between touching/overlapping colliders
        for (let i = 0; i < barrierEvents.length - 1; i++) {
          const cur = barrierEvents[i]
          const next = barrierEvents[i + 1]
          if (cur.penetrated && next.entryDist - cur.exitDist < 0.025) {
            cur.buriedExit = true
            next.buriedEntry = true
          }
        }
        this.lastShotBarrierPierces = pierces
      } else {
        singleEnvHit = this.rayEnvironment(this.eye, dir, 220)
        maxDist = singleEnvHit ? singleEnvHit.timeOfImpact : 220
      }

      this._fireEnd.copy(this.eye).addScaledVector(dir, maxDist)
      if (gun.id === 'm90') this.fx.railBeam(muzzle, this._fireEnd)
      else this.fx.apTracer(muzzle, this._fireEnd)

      // Detonate any frag grenades along the high-velocity trajectory!
      const piercedGrenades: Grenade[] = []
      for (const gr of this.grenades) {
        this._fireToBot.copy(gr.pos).sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        if (proj < 0.2 || proj > maxDist) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        const r = gun.id === 'm90' ? 0.34 : 0.28
        if (perpSq <= r * r) piercedGrenades.push(gr)
      }
      for (const gr of piercedGrenades) {
        if (!this.grenades.includes(gr)) continue
        this.grenadesIntercepted++
        this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 20)
        this.detonateGrenade(gr, true)
      }
      // Intercept any incoming rockets along the piercing trajectory!
      const piercedRockets: Rocket[] = []
      for (const rk of this.rockets) {
        if (rk.deflected) continue
        this._fireToBot.copy(rk.pos).sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        if (proj < 0.2 || proj > maxDist) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        const r = gun.id === 'm90' ? 0.44 : 0.36
        if (perpSq <= r * r) piercedRockets.push(rk)
      }
      for (const rk of piercedRockets) {
        this.rocketsIntercepted++
        this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 24)
        this.detonateRocket(rk, true)
        this.setHitFeedback('ROCKET INTERCEPTED', true, true, 'critical')
        this.triggerJuice(0.04, 0.72)
      }

      // Collect EVERY soldier (living or ragdoll) pierced along the trajectory up to final backstop!
      const pierced: { target: AnatomicalTarget; hit: NonNullable<ReturnType<typeof raycastAnatomy>> }[] = []
      const targets = this.collectTargets()
      for (const t of targets) {
        const alive = t.anatomy.alive && 'body' in t
        if (alive) this._fireToBot.copy(t.body.translation())
        else this._fireToBot.copy(t.corpsePos)
        this._fireToBot.sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        const wideEnv = !alive || isDowned(t.anatomy)
        const pad = wideEnv ? 2.2 : 1.2
        if (proj < -pad || proj > maxDist + pad) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq > (wideEnv ? 4.4 : 1.85)) continue

        this.syncTargetForRaycast(t)
        const hit = raycastAnatomy(
          this.eye,
          dir,
          maxDist,
          t.model,
          t.anatomy,
          vitalGrace,
          headGrace,
          gun.penetratesLimb,
          true,
        )
        if (hit) pierced.push({ target: t, hit })
      }
      this._targets.length = 0
      pierced.sort((a, b) => a.hit.distance - b.hit.distance)

      let pierceKills = 0
      let anyBarrierKill = false
      for (const { target, hit } of pierced) {
        const wasAlive = target.anatomy.alive
        const barriersBefore = barrierEvents.reduce(
          (acc, ev) => acc + (ev.penetrated && ev.exitDist < hit.distance ? 1 : 0),
          0,
        )
        this.applyAnatomicalHit(target, hit.zone, hit.point, dir, hit.normal, hit.localPoint, {
          limbDamage: gun.limbDamage,
          limbDismember: gun.limbDismember,
          headTrauma: gun.headTrauma,
          chestRupture: gun.chestRupture,
          armorPen: gun.armorPen,
          helmetDamage: gun.helmetDamage,
          torsoDamage: gun.torsoDamage,
          stagger: gun.stagger,
          impulse: gun.impulse,
          gorePower: gun.gorePower,
          gibScale: gun.gibScale,
          graceKill: hit.graceKill,
          cleanArmorPierce: gun.cleanArmorPierce,
          barrierPierced: barriersBefore > 0,
          impactStyle: gun.id === 'm90' ? 'railgun' : 'ballistic',
          weaponKind: gun.id,
          hitSubPart: hit.subPart,
          hitPartObj: hit.partObj,
        })
        if (gun.id === 'm90') this.fx.burst(hit.point, 0x56f4ff, 14, 7)
        if (wasAlive && !target.anatomy.alive) {
          pierceKills++
          if (barriersBefore > 0) anyBarrierKill = true
        }
      }
      this.applyNearMissSuppression(this.eye, dir, maxDist, gun.gorePower)

      if (gun.pierceBarriers) {
        let playedAudio = false
        for (let i = 0; i < barrierEvents.length; i++) {
          const ev = barrierEvents[i]
          if (!ev.collider.isValid() || !ev.collider.isEnabled()) continue
          const body = ev.collider.parent()
          const isDyn = !!body?.isDynamic()
          if (!ev.buriedEntry) {
            this.applyEnvironmentImpact(ev.entryPt, ev.entryNormal, dir, ev.collider, gun.id, {
              power: gun.gorePower,
              playAudio: !playedAudio,
              electric: this.archetype.electricGore,
              reducedParticles: i > 0,
            })
            playedAudio = true
          }
          if (ev.penetrated && !ev.buriedExit) {
            if (!ev.collider.isValid() || !ev.collider.isEnabled()) continue
            if (isDyn && !this.props.some((p) => !p.destroyed && p.body === body)) continue
            const dEntry = this.destructibles.lookupCollider(ev.collider)
            if (dEntry?.kind === 'glass' || dEntry?.kind === 'fixture') continue
            if (dEntry?.kind === 'barrier' && (dEntry.stage >= 3 || ev.exitPt.y > dEntry.worldCenter.y * 2)) {
              continue
            }
            this.applyEnvironmentImpact(ev.exitPt, ev.exitNormal, dir, ev.collider, gun.id, {
              power: gun.gorePower * 0.85,
              playAudio: false,
              electric: this.archetype.electricGore,
              reducedParticles: true,
              skipStructureDamage: true,
            })
            const exitSurf = this.impactSurfaceAt(ev.exitPt, ev.exitNormal, isDyn, ev.collider)
            this.fx.barrierExitBurst(ev.exitPt, dir, exitSurf)
          }
        }
      } else if (singleEnvHit && singleEnvHit.collider.isValid() && singleEnvHit.collider.isEnabled()) {
        const body = singleEnvHit.collider.parent()
        if (body?.isDynamic() && body.isEnabled()) {
          body.applyImpulseAtPoint(
            this._fireImpulse.copy(dir).multiplyScalar(gun.propImpulse),
            this._fireEnd,
            true,
          )
        }
        this.applyEnvironmentImpact(
          this._fireEnd,
          vec(singleEnvHit.normal),
          dir,
          singleEnvHit.collider,
          gun.id,
          {
            power: gun.gorePower,
            electric: gun.id === 'm90' || this.archetype.electricGore,
          },
        )
      }

      if (pierceKills >= 2) {
        this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 15 * (pierceKills - 1))
        this.setHitFeedback(
          gun.id === 'm90'
            ? `RAILGUN MULTI-KILL · x${pierceKills}`
            : anyBarrierKill
              ? `BARRIER MULTI-KILL · x${pierceKills}`
              : `AP OVER-PENETRATION · x${pierceKills}`,
          true,
          false,
          'critical',
        )
        this.triggerJuice(gun.id === 'm90' ? 0.042 : 0.03, gun.id === 'm90' ? 0.72 : 0.42)
      } else if (piercedGrenades.length > 0 && pierceKills === 0) {
        this.setHitFeedback(
          gun.id === 'm90' ? 'RAILGUN INTERCEPTED GRENADE' : 'AP ROUND INTERCEPTED GRENADE',
          true,
          true,
          'critical',
        )
        this.triggerJuice(0.036, 0.62)
      }

      this.pitch = Math.min(
        1.45,
        this.pitch + gun.recoilPitch * this.settings.recoil * this.archetype.recoilMult * crouchRecoilMul,
      )
      this.matrixSynced.clear()
      return
    }

    // Aggregate multi-pellet shotgun hits per bot & zone so close-range blasts shred/rupture while stray/far pellets only wound or kill cleanly!
    type ShotgunZoneAccum = {
      count: number
      minDist: number
      point: Vec
      normal: Vec
      localPoint: Vec
      dir: Vec
      graceKill: boolean
      subPart: HitSubPart
      partObj: T.Object3D
      extraPoints: { point: Vec; normal: Vec }[]
    }
    const shotgunHits = new Map<AnatomicalTarget, Map<HitZone, ShotgunZoneAccum>>()
    const targets = this.collectTargets()

    for (let p = 0; p < gun.pellets; p++) {
      const dir = baseDir.clone()
      if (gun.pellets > 1) {
        if (p > 0) {
          const sp = (this.aiming ? gun.adsSpread : gun.spread) * crouchSpreadMul
          const angle = ((p - 1) / (gun.pellets - 1)) * Math.PI * 2 + 0.35
          const ring = (p % 2 === 0 ? 1 : 0.62) * sp
          dir.addScaledVector(right, Math.cos(angle) * ring)
          dir.addScaledVector(camUp, Math.sin(angle) * ring)
          dir.normalize()
        }
      } else {
        // First shot is razor-accurate; rapid fire blooms slightly based on recoil kick.
        const bloom = Math.max(0, this.kick - gun.kick - 0.05)
        if (bloom > 0) {
          const sp = (this.aiming ? gun.adsSpread : gun.spread) * Math.min(1.5, bloom) * crouchSpreadMul
          dir.addScaledVector(right, (this.rand() - 0.5) * sp)
          dir.addScaledVector(camUp, (this.rand() - 0.5) * sp)
          dir.normalize()
        }
      }

      const envHit = this.rayEnvironment(this.eye, dir, 220)
      let bestDist = envHit ? envHit.timeOfImpact : 220
      let bestTarget: AnatomicalTarget | undefined
      let bestZoneHit: ReturnType<typeof raycastAnatomy> = null
      let hitGrenade: Grenade | undefined
      let hitRocket: Rocket | undefined

      // Check mid-air shootable grenades & rockets first (generous hit radius for heroic Bullet Time intercepts!)
      for (const gr of this.grenades) {
        this._fireToBot.copy(gr.pos).sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        if (proj < 0.2 || proj > bestDist) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq <= 0.28 * 0.28) {
          bestDist = Math.max(0.2, proj - Math.sqrt(Math.max(0, 0.28 * 0.28 - perpSq)))
          hitGrenade = gr
          hitRocket = undefined
        }
      }
      for (const rk of this.rockets) {
        if (rk.deflected) continue
        this._fireToBot.copy(rk.pos).sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        if (proj < 0.2 || proj > bestDist) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq <= 0.38 * 0.38) {
          bestDist = Math.max(0.2, proj - Math.sqrt(Math.max(0, 0.38 * 0.38 - perpSq)))
          hitRocket = rk
          hitGrenade = undefined
        }
      }

      for (const t of targets) {
        if (!this.isTargetActive(t)) continue
        const alive = t.anatomy.alive && 'body' in t
        if (alive) this._fireToBot.copy(t.body.translation())
        else this._fireToBot.copy(t.corpsePos)
        // Fast broadphase sphere reject (wider envelope for prone corpses & downed crawling soldiers)
        this._fireToBot.sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        const wideEnv = !alive || isDowned(t.anatomy)
        const pad = wideEnv ? 2.2 : 1.2
        if (proj < -pad || proj > bestDist + pad) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq > (wideEnv ? 4.4 : 1.85)) continue

        this.syncTargetForRaycast(t)

        const hit = raycastAnatomy(
          this.eye,
          dir,
          bestDist,
          t.model,
          t.anatomy,
          vitalGrace,
          headGrace,
          gun.penetratesLimb,
          true,
        )
        if (hit && hit.distance < bestDist) {
          bestDist = hit.distance
          bestTarget = t
          bestZoneHit = hit
          hitGrenade = undefined
          hitRocket = undefined
        }
      }

      if (p === 0) {
        this.applyNearMissSuppression(
          this.eye,
          dir,
          bestDist,
          gun.gorePower,
          bestTarget && 'body' in bestTarget ? bestTarget : undefined,
        )
      }

      this._fireEnd.copy(this.eye).addScaledVector(dir, bestDist)
      if (gun.thermal) this.fx.phaserBeam(muzzle, this._fireEnd)
      else if (gun.modeId === 'ap') this.fx.apTracer(muzzle, this._fireEnd, gun.tracerColor ?? 0x68ccff)
      else
        this.fx.line(
          muzzle,
          this._fireEnd,
          gun.tracerColor ?? this.archetype.tracerColor,
          gun.tracerWidth,
          gun.tracerLife,
        )

      if (hitRocket) {
        const killsBefore = this.kills
        this.rocketsIntercepted++
        this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 24)
        this.detonateRocket(hitRocket, true)
        this.matrixSynced.clear()
        this.setHitFeedback(
          this.kills > killsBefore ? 'ROCKET INTERCEPTED · BLAST KILL' : 'ROCKET INTERCEPTED',
          true,
          true,
          'critical',
        )
        this.triggerJuice(0.04, 0.72)
      } else if (hitGrenade) {
        const killsBefore = this.kills
        this.grenadesIntercepted++
        this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 20)
        this.detonateGrenade(hitGrenade, true)
        this.matrixSynced.clear()
        this.setHitFeedback(
          this.kills > killsBefore ? 'GRENADE INTERCEPTED · BLAST KILL' : 'GRENADE INTERCEPTED',
          true,
          true,
          'critical',
        )
        this.triggerJuice(0.036, 0.62)
      } else if (bestTarget && bestZoneHit) {
        if (gun.pellets > 1) {
          let byZone = shotgunHits.get(bestTarget)
          if (!byZone) {
            byZone = new Map()
            shotgunHits.set(bestTarget, byZone)
          }
          const rec = byZone.get(bestZoneHit.zone)
          if (rec) {
            rec.count++
            if (bestZoneHit.distance < rec.minDist) rec.minDist = bestZoneHit.distance
            rec.graceKill = rec.graceKill && bestZoneHit.graceKill
            if (rec.extraPoints.length < 5) {
              rec.extraPoints.push({ point: bestZoneHit.point, normal: bestZoneHit.normal })
            }
          } else {
            byZone.set(bestZoneHit.zone, {
              count: 1,
              minDist: bestZoneHit.distance,
              point: bestZoneHit.point,
              normal: bestZoneHit.normal,
              localPoint: bestZoneHit.localPoint,
              dir,
              graceKill: bestZoneHit.graceKill,
              subPart: bestZoneHit.subPart,
              partObj: bestZoneHit.partObj,
              extraPoints: [],
            })
          }
        } else {
          this.applyAnatomicalHit(
            bestTarget,
            bestZoneHit.zone,
            bestZoneHit.point,
            dir,
            bestZoneHit.normal,
            bestZoneHit.localPoint,
            {
              limbDamage: gun.limbDamage,
              limbDismember: gun.limbDismember,
              headTrauma: gun.headTrauma,
              chestRupture: gun.chestRupture,
              armorPen: gun.armorPen,
              helmetDamage: gun.helmetDamage,
              torsoDamage: gun.torsoDamage,
              stagger: gun.stagger,
              impulse: gun.impulse,
              gorePower: gun.gorePower,
              gibScale: gun.gibScale,
              graceKill: bestZoneHit.graceKill,
              cleanArmorPierce: gun.cleanArmorPierce,
              thermal: gun.thermal,
              armorMelt: gun.armorMelt,
              weaponKind: gun.id,
              hitSubPart: bestZoneHit.subPart,
              hitPartObj: bestZoneHit.partObj,
            },
          )
        }
      } else if (envHit) {
        const body = envHit.collider.parent()
        if (body?.isDynamic()) {
          body.applyImpulseAtPoint(
            this._fireImpulse.copy(dir).multiplyScalar(gun.propImpulse),
            this._fireEnd,
            true,
          )
        }
        const envNormal = vec(envHit.normal)
        const secondaryPellet = gun.pellets > 1 && p >= 2
        this.applyEnvironmentImpact(this._fireEnd, envNormal, dir, envHit.collider, gun.id, {
          power: gun.pellets > 1 ? 0.72 : gun.gorePower,
          playAudio: !secondaryPellet,
          electric: this.archetype.electricGore,
          reducedParticles: secondaryPellet,
        })
      }
    }
    this._targets.length = 0

    // Resolve aggregated shotgun blasts per bot with realistic distance & pellet-concentration falloff!
    const dismemberRange = gun.dismemberRange ?? 8.5
    const limbOrder: readonly LimbZone[] = ['armR', 'armL', 'legR', 'legL']
    for (const [bot, zones] of shotgunHits) {
      if (!this.isTargetActive(bot)) continue
      const wasAliveAtShot = bot.anatomy.alive
      let botMinDist = Infinity
      for (const rec of zones.values()) if (rec.minDist < botMinDist) botMinDist = rec.minDist
      const rangeMul =
        botMinDist <= 6.5 ? 1 : botMinDist <= 12.5 ? T.MathUtils.lerp(1, 0.45, (botMinDist - 6.5) / 6) : 0.35

      // 1. Limbs first so a simultaneous CQB limb-shred + vital kill detaches the limb before spawning the ragdoll.
      for (const lz of limbOrder) {
        const rec = zones.get(lz)
        if (!rec) continue
        const limbClose = rec.minDist <= dismemberRange
        const limbCanSever = limbClose || (rec.minDist <= dismemberRange + 2 && rec.count >= 3)
        this.applyAnatomicalHit(bot, lz, rec.point, rec.dir, rec.normal, rec.localPoint, {
          limbDamage: gun.limbDamage * rec.count * rangeMul,
          limbDismember: limbCanSever ? gun.limbDismember : 'none',
          headTrauma: 'intact',
          chestRupture: false,
          armorPen: gun.armorPen,
          stagger: gun.stagger,
          impulse: gun.impulse * Math.min(1.05, 0.32 + rec.count * 0.2) * rangeMul,
          gorePower: gun.gorePower * Math.min(1.35, 0.48 + rec.count * 0.22) * rangeMul,
          gibScale: limbCanSever ? gun.gibScale * Math.min(1.2, 0.55 + rec.count * 0.25) : 0.2,
          exitSplatter: limbClose && rec.count >= 2,
          weaponKind: 'sg12',
          hitSubPart: rec.subPart,
          hitPartObj: rec.partObj,
          cqbShotgun: limbClose && rec.count >= 2,
          extraPoints: rec.extraPoints,
        })
      }

      // 2. Torso & Vitals (3+ close-range pellets converge to rupture vitals; distant/stray pellets stay intact!).
      const vitalsRec = zones.get('vitals')
      const torsoRec = zones.get('torso')
      const chestCount = (vitalsRec?.count ?? 0) + (torsoRec?.count ?? 0)
      if (vitalsRec || torsoRec) {
        const promoted = !vitalsRec && !!torsoRec && torsoRec.count >= 3 && torsoRec.minDist <= dismemberRange
        const primary = vitalsRec ?? torsoRec!
        const zone: HitZone = vitalsRec || promoted ? 'vitals' : 'torso'
        const closeChest = primary.minDist <= dismemberRange
        const rupture = zone === 'vitals' && chestCount >= 3 && closeChest
        const armorPen = rupture
          ? 1.35
          : zone === 'vitals' && chestCount >= 2 && closeChest
            ? 1.15
            : gun.armorPen
        const combinedExtra = [...primary.extraPoints]
        const secondary = vitalsRec && torsoRec ? torsoRec : undefined
        if (secondary) {
          combinedExtra.push({ point: secondary.point, normal: secondary.normal }, ...secondary.extraPoints)
        }
        this.applyAnatomicalHit(bot, zone, primary.point, primary.dir, primary.normal, primary.localPoint, {
          limbDamage: gun.limbDamage * chestCount * rangeMul,
          limbDismember: 'none',
          headTrauma: 'intact',
          chestRupture: rupture,
          armorPen,
          plateDamage: Math.max(8, Math.min(72, Math.round(24 * chestCount * rangeMul))),
          torsoDamage: Math.max(12, Math.min(80, Math.round(gun.torsoDamage * chestCount * rangeMul))),
          stagger: gun.stagger,
          impulse: gun.impulse * Math.min(1.08, 0.36 + chestCount * 0.16) * rangeMul,
          gorePower: gun.gorePower * (rupture ? 1.2 : 0.72),
          gibScale: rupture ? gun.gibScale : 0.22,
          exitSplatter: rupture || (zone === 'vitals' && primary.minDist <= 10),
          graceKill: promoted || (vitalsRec?.graceKill ?? false),
          weaponKind: 'sg12',
          hitSubPart: primary.subPart,
          hitPartObj: primary.partObj,
          cqbShotgun: closeChest && chestCount >= 2,
          extraPoints: combinedExtra.slice(0, 5),
        })
      }

      // 3. Head (concentrated CQB blast pops skull; single stray pellet or distant shot is deflected by ballistic helmets!)
      const headRec = zones.get('head')
      if (headRec) {
        const headPop =
          (headRec.count >= 2 && headRec.minDist <= dismemberRange + 0.5) ||
          (headRec.count >= 3 && headRec.minDist <= 11.5)
        const alreadyKilledThisBlast = wasAliveAtShot && !bot.anatomy.alive
        this.applyAnatomicalHit(bot, 'head', headRec.point, headRec.dir, headRec.normal, headRec.localPoint, {
          limbDamage: gun.limbDamage * headRec.count * rangeMul,
          limbDismember: 'none',
          headTrauma: headPop ? 'pop' : 'intact',
          chestRupture: false,
          armorPen: headPop ? 1.35 : headRec.minDist <= dismemberRange ? 1.05 : gun.armorPen,
          helmetDamage: Math.max(
            12,
            Math.min(64, Math.round(gun.helmetDamage * headRec.count * Math.max(0.7, rangeMul))),
          ),
          stagger: gun.stagger,
          impulse: gun.impulse * Math.min(1.05, 0.35 + headRec.count * 0.2) * rangeMul,
          gorePower: gun.gorePower * (headPop ? 1.15 : 0.65),
          gibScale: headPop ? gun.gibScale : 0.2,
          exitSplatter: headPop || headRec.minDist <= 10,
          graceKill: headRec.graceKill,
          weaponKind: 'sg12',
          hitSubPart: headRec.subPart,
          hitPartObj: headRec.partObj,
          cqbShotgun: headRec.minDist <= dismemberRange && headRec.count >= 2,
          extraPoints: headRec.extraPoints,
          skipCorpseImpulse: alreadyKilledThisBlast,
        })
      }
    }

    this.pitch = Math.min(
      1.45,
      this.pitch + gun.recoilPitch * this.settings.recoil * this.archetype.recoilMult * crouchRecoilMul,
    )
    this.matrixSynced.clear()
  }

  private strikeArea(
    pos: Vec,
    radius: number,
    power: number,
    opts: {
      cone?: boolean
      lethalClose?: boolean
      headTrauma?: HeadTrauma
      limbDismember?: LimbDismember
      chestRupture?: boolean
      armorPen?: number
      gibScale?: number
      electric?: boolean
      source?: string
      color?: number
      stagger?: number
      impactStyle?: ImpactStyle
      slashTangent?: Vec
      weaponKind?: WeaponImpactKind
    } = {},
  ) {
    for (const b of this.bots) {
      if (b.ai.extracted) continue
      if (b.anatomy.alive) this.syncBotPose(b, this._syncPos.copy(b.body.translation()), false)
      else if (b.ragdoll) {
        b.ragdoll.syncToRig(b.model, 1, false)
        b.ragdoll.getCenter(b.corpsePos)
      }
    }
    for (const c of this.corpses) {
      if (c.ragdoll) {
        c.ragdoll.syncToRig(c.model, 1, false)
        c.ragdoll.getCenter(c.corpsePos)
      }
    }
    const limbDismember = opts.limbDismember ?? 'none'
    const headTrauma = opts.headTrauma ?? 'intact'
    const chestRupture = !!opts.chestRupture
    const armorPen = opts.armorPen ?? 1.4
    const gibScale = opts.gibScale ?? 0.25
    const weaponKind: WeaponImpactKind =
      opts.weaponKind ??
      (opts.source === 'arc'
        ? 'arc'
        : opts.impactStyle === 'blunt' || opts.impactStyle === 'blast'
          ? 'breacher'
          : 'katana')

    for (const item of [...this.bots, ...this.corpses, ...this.props]) {
      if ('ai' in item && item.ai.extracted) continue
      if ('anatomy' in item && !item.anatomy.alive) {
        if (item.ragdoll) {
          const center = item.ragdoll.getCenter(new V())
          const dSq = center.distanceToSquared(pos)
          if (dSq <= radius * radius) {
            const unit = dSq > 1e-10 ? center.clone().sub(pos).divideScalar(Math.sqrt(dSq)) : this.forward
            if (!opts.cone || unit.dot(this.forward) >= 0.44) {
              item.ragdoll.applyBlastImpulse(pos, radius, power * 0.72)
              item.bisectRagdoll?.applyBlastImpulse(pos, radius, power * 0.72)
              this.fx.burst(center, opts.color ?? 0xffd461, 8, 4)
            }
          }
        }
        continue
      }
      if (!('body' in item) || !item.body.isEnabled()) continue
      const center = vec(item.body.translation())
      const d = center.clone().sub(pos)
      const distance = d.length()
      if (distance > radius) continue
      const unit = distance > 1e-5 ? d.clone().divideScalar(distance) : this.forward.clone()
      if (opts.cone && unit.dot(this.forward) < 0.44) continue
      const start = pos.clone().addScaledVector(unit, 0.04)
      const hit = distance > 1e-5 ? this.rayNormal(start, unit, distance) : null
      if (hit && hit.collider.parent() !== item.body) continue

      const push = unit.clone()
      push.y += 0.38
      push.normalize().multiplyScalar(power)

      if ('anatomy' in item) {
        if (!item.anatomy.alive) continue
        // Determine whether strike hits head/vitals or limbs based on vertical aim, distance, and weapon destruction profile!
        const hitPt = center.clone().add(new V(0, 0.25, 0))
        if (opts.lethalClose && (opts.cone || distance < radius * 0.52)) {
          const isHead = headTrauma === 'decapitate' && this.pitch > -0.18
          this.applyAnatomicalHit(
            item,
            isHead ? 'head' : 'vitals',
            hitPt,
            unit,
            unit.clone().negate(),
            new V(0, 0.28, 0.15),
            {
              limbDamage: limbDismember === 'none' ? 40 : 150,
              limbDismember,
              headTrauma: isHead ? headTrauma : 'intact',
              chestRupture,
              armorPen,
              stagger: opts.stagger ?? 0.65,
              impulse: power * 0.85,
              gorePower: isHead || chestRupture ? 1.65 : 1.05,
              gibScale,
              exitSplatter: weaponKind === 'katana' || weaponKind === 'blade',
              electric: opts.electric,
              source: opts.source,
              impactStyle: opts.impactStyle,
              slashTangent: opts.slashTangent,
              blastOrigin: opts.impactStyle === 'blast' ? pos : undefined,
              weaponKind,
            },
          )
        } else {
          // Non-lethal shockwave / low blade cleave: blades sever limbs, blunt/electric waves stagger & wound without severing!
          const intactLimbs: LimbZone[] = (['armR', 'armL', 'legR', 'legL'] as LimbZone[]).filter(
            (z) => !item.anatomy.severed[z],
          )
          const targetZone: HitZone =
            limbDismember !== 'none' && intactLimbs.length
              ? intactLimbs[Math.floor(this.rand() * intactLimbs.length)]
              : 'torso'
          this.applyAnatomicalHit(
            item,
            targetZone,
            hitPt,
            unit,
            unit.clone().negate(),
            new V(0, 0.05, 0.16),
            {
              limbDamage: limbDismember !== 'none' ? 140 : 38,
              limbDismember,
              headTrauma: 'intact',
              chestRupture: false,
              armorPen,
              stagger: opts.stagger ?? 0.6,
              impulse: power * 0.7,
              gorePower: limbDismember !== 'none' ? 1.25 : 0.85,
              gibScale,
              exitSplatter: false,
              electric: opts.electric,
              source: opts.source,
              impactStyle: opts.impactStyle,
              slashTangent: opts.slashTangent,
              blastOrigin: opts.impactStyle === 'blast' ? pos : undefined,
              weaponKind,
            },
          )
        }
      } else {
        if ('destroyed' in item && item.destroyed) continue
        item.body.applyImpulse(push.multiplyScalar(item.body.mass()), true)
        if (hit) {
          const hitPt = start.clone().addScaledVector(unit, hit.timeOfImpact)
          this.applyEnvironmentImpact(hitPt, vec(hit.normal), unit, hit.collider, weaponKind, {
            power: 1.1,
            tangent: opts.slashTangent,
            playAudio: false,
          })
        }
      }
      this.fx.burst(center, opts.color ?? (opts.cone ? 0xffd461 : 0x49edff))
    }
  }

  private saberSlash(rush: boolean) {
    this.guarding = false
    this.saberFlourishTime = 0
    this.saberCombo++
    const beat = this.saberStep
    this.saberStep = (beat + 1) % 3
    this.saberStepTimer = 1.35
    this.saberRushSwing = rush
    this.saberSwingDur = rush ? 0.44 : beat === 2 ? 0.44 : 0.36
    this.attack = rush ? 0.36 : beat === 2 ? 0.36 : 0.32
    this.swing = this.saberSwingDur
    this.saberFlare = rush ? 1.0 : beat === 2 ? 0.92 : 0.74
    const panDir = beat === 1 ? -1 : 1
    this.saberPanBias = panDir * (rush || beat === 2 ? 0.95 : 0.75)

    const swingKind = rush ? 'rush' : beat === 1 ? 'backhand' : beat === 2 ? 'heavy' : 'forehand'
    this.fx.saberSwing(swingKind, { panDir })
    this.emitMissionNoise(this.eye, 5.5, false)

    // Luminous HDR cyan-white plasma slash arc matched to exact 3-beat / rush blade plane!
    const right = new V(1, 0, 0).applyQuaternion(this.camera.quaternion)
    const camUp = new V(0, 1, 0).applyQuaternion(this.camera.quaternion)
    const comboSign = beat === 1 ? -1 : 1
    const arcPrev = new V()
    const arcCurr = new V()
    const steps = rush || beat === 2 ? 7 : 6
    const widthScale = rush ? 1.32 : beat === 2 ? 1.24 : 1.0
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * 2 - 1
      const yCurve =
        beat === 2 ? -t * 0.46 + (1 - t * t) * 0.08 - 0.06 : beat === 1 ? t * 0.34 - 0.08 : -t * 0.28 - 0.08
      const fwdReach = (rush ? 1.56 : 1.36) - Math.abs(t) * 0.26
      arcCurr
        .copy(this.eye)
        .addScaledVector(this.forward, fwdReach)
        .addScaledVector(right, t * 0.78 * comboSign * widthScale)
        .addScaledVector(camUp, yCurve)
      if (i > 0) {
        this.fx.line(arcPrev, arcCurr, 0x3cecff, 0.036 * widthScale, rush || beat === 2 ? 0.22 : 0.17)
        this.fx.line(arcPrev, arcCurr, 0xf4ffff, 0.015 * widthScale, rush || beat === 2 ? 0.15 : 0.11)
      }
      arcPrev.copy(arcCurr)
    }

    this.matrixSynced.clear()

    const reach = rush ? 4.4 : beat === 2 ? 3.9 : 3.7
    const hitTargets = new Set<AnatomicalTarget>()
    const hitProps = new Set<Prop>()
    const targets = this.collectTargets()
    const envHits: { pt: Vec; n: Vec }[] = []
    let envSurface: SurfaceType = 'concrete'
    let envPropHit = false
    const offsets = [0, -0.16, 0.16, -0.32, 0.32]
    const cy = Math.cos(this.pitch)
    const sy = Math.sin(this.pitch)

    for (const off of offsets) {
      const dir = new V(-Math.sin(this.yaw + off) * cy, sy, -Math.cos(this.yaw + off) * cy).normalize()
      const envHit = this.rayEnvironment(this.eye, dir, reach)
      const maxDist = envHit ? envHit.timeOfImpact : reach

      // Slice incoming frag grenades out of mid-air!
      for (const gr of [...this.grenades]) {
        if (!this.grenades.includes(gr)) continue
        this._fireToBot.copy(gr.pos).sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        if (proj < 0.2 || proj > maxDist) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq <= 0.42 * 0.42) {
          this.grenadesIntercepted++
          this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 20)
          this.saberFlare = 1.0
          this.fx.saberClash(gr.pos)
          this.detonateGrenade(gr, true)
          this.matrixSynced.clear()
          this.setHitFeedback('SABER INTERCEPTED GRENADE', true, true, 'critical')
          this.triggerJuice(0.036, 0.62)
        }
      }

      // Jedi Solaris Lightsaber slash redirects incoming rockets RIGHT BACK along your crosshair!
      for (const rk of this.rockets) {
        if (rk.deflected) continue
        this._fireToBot.copy(rk.pos).sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        if (proj < 0.2 || proj > maxDist + 0.8) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq <= 0.68 * 0.68) {
          const reflectDir = this.aimDirection()
          rk.owner = undefined
          rk.deflected = true
          rk.dir.copy(reflectDir)
          rk.speed = Math.max(54, rk.speed * 1.45)
          rk.maxSpeed = 66
          rk.life = 4.5
          this.rocketsDeflected++
          this.saberDeflections++
          this.saberPerfectDeflects++
          this.saberFlare = 1.0
          this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 24)
          this.fx.saberDeflect(rk.pos, reflectDir, true, true)
          this.setHitFeedback('JEDI ROCKET REDIRECT', true, true, 'critical')
          this.say('JEDI ROCKET REDIRECT!', 1.0)
          this.triggerJuice(0.038, 0.56)
          if (AI_PROFILES[this.settings.aiLevel].guardAdapt) {
            const rad = this.squad.recordPlayerDeflect(this.worldTime)
            if (rad) this.fx.radioChirp(rad)
          }
        }
      }

      // Directional anatomical raycast: cuts whichever exact limb, head, or heart core the crosshair sweeps!
      for (const t of targets) {
        if (hitTargets.has(t) || !this.isTargetActive(t)) continue
        const alive = t.anatomy.alive && 'body' in t
        if (alive) this._fireToBot.copy(t.body.translation())
        else this._fireToBot.copy(t.corpsePos)
        this._fireToBot.sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        const wideEnv = !alive || isDowned(t.anatomy)
        const pad = wideEnv ? 2.2 : 1.2
        if (proj < -pad || proj > maxDist + pad) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq > (wideEnv ? 4.4 : 1.85)) continue

        this.syncTargetForRaycast(t)

        const hit = raycastAnatomy(
          this.eye,
          dir,
          maxDist,
          t.model,
          t.anatomy,
          rush ? 0.2 : 0.04,
          rush ? 0.1 : 0.03,
          false,
          true,
        )
        if (!hit) continue
        hitTargets.add(t)
        this.saberFlare = 1.0
        const zone: HitZone = rush && hit.zone === 'torso' ? 'vitals' : hit.zone
        const saberTan = this._slashTangent
          .copy(right)
          .multiplyScalar(comboSign)
          .addScaledVector(camUp, 0.34 * comboSign)
          .normalize()
        this.applyAnatomicalHit(t, zone, hit.point, dir, hit.normal, hit.localPoint, {
          limbDamage: 180,
          limbDismember: 'instant',
          headTrauma: zone === 'head' ? 'decapitate' : 'intact',
          chestRupture: false,
          armorPen: 2.5,
          stagger: 0.65,
          impulse: rush ? 11.5 : beat === 2 ? 9.2 : 7.8,
          gorePower: 1.85,
          gibScale: 0.65,
          exitSplatter: false,
          thermal: true,
          saber: true,
          impactStyle: 'blade',
          slashTangent: saberTan,
          weaponKind: 'saber',
          hitSubPart: hit.subPart,
          hitPartObj: hit.partObj,
        })
      }

      if (envHit && envHit.collider.isValid() && envHit.collider.isEnabled()) {
        const hitPt = this.eye.clone().addScaledVector(dir, maxDist)
        const envNormal = vec(envHit.normal)
        const body = envHit.collider.parent()
        const prop = body?.isDynamic() ? this.props.find((p) => !p.destroyed && p.body === body) : undefined
        const saberTan = this._slashTangent
          .copy(right)
          .multiplyScalar(comboSign)
          .addScaledVector(camUp, 0.34 * comboSign)
          .normalize()
        if (prop && !hitProps.has(prop)) {
          hitProps.add(prop)
          body!.applyImpulseAtPoint(dir.clone().multiplyScalar(52), hitPt, true)
          this.applyEnvironmentImpact(hitPt, envNormal, dir, envHit.collider, 'saber', {
            power: 1.25,
            tangent: saberTan,
          })
          this.saberFlare = Math.max(this.saberFlare, 0.85)
        } else if (!prop) {
          if (off === 0) {
            this.applyEnvironmentImpact(hitPt, envNormal, dir, envHit.collider, 'saber', {
              power: 1.25,
              tangent: saberTan,
            })
          }
          if (envHits.length < 4) {
            envHits.push({ pt: hitPt, n: envNormal })
            if (envHits.length === 1) envSurface = this.surfaceAt(hitPt, envNormal)
          }
        }
      }
    }
    this._targets.length = 0
    this.matrixSynced.clear()

    if (envHits.length > 0) {
      // Sort paired static-world hit points & normals left-to-right so molten scar line traces smoothly across walls/containers!
      envHits.sort((a, b) => a.pt.clone().sub(this.eye).dot(right) - b.pt.clone().sub(this.eye).dot(right))
      this.fx.saberEnvSlash(
        envHits.map((h) => h.pt),
        envHits.map((h) => h.n),
        envSurface,
        envPropHit,
        false,
      )
      this.saberFlare = Math.max(this.saberFlare, 0.85)
    }
  }

  private slash(rush: boolean) {
    const weapon = this.weaponId
    if (weapon === 'saber') {
      this.saberSlash(rush)
      return
    }
    this.guarding = false
    const right = new V(1, 0, 0).applyQuaternion(this.camera.quaternion)
    const camUp = new V(0, 1, 0).applyQuaternion(this.camera.quaternion)
    if (weapon === 'breacher') {
      this.emitMissionNoise(this.eye, 9.5, false)
      this.attack = 0.52
      this.swing = 0.38
      const reach = rush ? 4.3 : 3.5
      this.strikeArea(this.eye, reach, rush ? 16 : 12, {
        cone: true,
        lethalClose: true,
        headTrauma: 'intact',
        limbDismember: 'none',
        chestRupture: false,
        armorPen: 1.6,
        gibScale: 0.15,
        color: 0xffaa2c,
        stagger: 0.75,
        impactStyle: 'blunt',
        weaponKind: 'breacher',
      })
      // Punching static concrete/metal/sand leaves a crushed impact fracture & shockwave dust!
      const dir = this.aimDirection()
      const envHit = this.rayEnvironment(this.eye, dir, reach * 0.85)
      if (envHit && !envHit.collider.parent()?.isDynamic()) {
        const hitPt = this.eye.clone().addScaledVector(dir, envHit.timeOfImpact)
        this.applyEnvironmentImpact(hitPt, vec(envHit.normal), dir, envHit.collider, 'breacher', {
          power: rush ? 1.5 : 1.15,
        })
      }
      this.fx.audio.breacherPunch(rush)
      return
    }
    this.attack = 0.34
    this.swing = 0.38
    const reach = 3.9
    const bladeTan = this._slashTangent.copy(right).addScaledVector(camUp, -0.32).normalize()
    // High aim / rush cleanly decapitates or cuts heart vitals; low aim severs limbs!
    const aimLow = !rush && this.pitch < -0.35
    this.strikeArea(this.eye, reach, rush ? 11 : 7.5, {
      cone: true,
      lethalClose: !aimLow,
      headTrauma: rush || this.pitch > -0.15 ? 'decapitate' : 'intact',
      limbDismember: 'instant',
      chestRupture: false,
      armorPen: 1.6,
      gibScale: 0.55,
      color: 0xff4662,
      stagger: 0.5,
      impactStyle: 'blade',
      slashTangent: bladeTan,
      weaponKind: 'katana',
    })
    // Slashing static walls/containers leaves gleaming steel scrapes or angled stone score marks!
    const dir = this.aimDirection()
    const envHit = this.rayEnvironment(this.eye, dir, reach * 0.9)
    if (envHit && !envHit.collider.parent()?.isDynamic()) {
      const hitPt = this.eye.clone().addScaledVector(dir, envHit.timeOfImpact)
      this.applyEnvironmentImpact(hitPt, vec(envHit.normal), dir, envHit.collider, 'katana', {
        power: 1.1,
        tangent: bladeTan,
      })
    }
    this.fx.audio.bladeSlash(true, rush)
  }

  private combat(playerDt: number) {
    const fx = this.fx
    if (this.reload > 0) {
      this.reload -= playerDt
      const gun = this.currentFirearmOrNull()
      if (gun) {
        const prog = 1 - this.reload / gun.reloadTime
        if (this.reloadStage === 1 && prog >= 0.5) {
          this.reloadStage = 2
          this.fx.audio.reloadStage('magIn', undefined, gun.id, gun.modeId)
        } else if (this.reloadStage === 2 && prog >= 0.8) {
          this.reloadStage = 3
          this.fx.audio.reloadStage('boltRack', undefined, gun.id, gun.modeId)
        }
      }
      if (this.reload <= 0 && gun) {
        this.mags[this.kit] = gun.magSize
        this.syncActiveMag(this.kit)
        this.reloadStage = 0
      }
    }
    this.mana = Math.min(100, this.mana + playerDt * 18)

    if (this.held) {
      const body = this.held.body
      const goal = this.eye.clone().addScaledVector(this.forward, 2.46)
      const offset = goal.sub(vec(body.translation()))
      if (offset.length() > 4) this.held = undefined
      else {
        body.setLinvel(offset.multiplyScalar(13).clampLength(0, 19), true)
        body.setAngvel(vec(body.angvel()).multiplyScalar(0.7), true)
      }
      return
    }

    if (this.attack > 0 || this.reload > 0 || this.switchTime > 0.11 || this.ammoSwitchTime > 0.12) return
    if (this.grenadePrime) return

    const weapon = this.weaponId

    // Energy Alt-Fire (Arc Conduit Nova / Titan Shock Fist Seismic Slam)
    if ((weapon === 'arc' || weapon === 'breacher') && this.keys.has('AltFire')) {
      if (this.mana < 40) {
        this.say('Recharging', 0.18)
        return
      }
      this.attack = 0.82
      this.mana -= 40
      this.kick = 1.2
      const isBreacher = weapon === 'breacher'
      this.strikeArea(this.eye, isBreacher ? 6.8 : 6, isBreacher ? 18 : 14, {
        cone: false,
        lethalClose: isBreacher,
        headTrauma: 'intact',
        limbDismember: 'none',
        chestRupture: false,
        armorPen: isBreacher ? 1.5 : 1.3,
        gibScale: isBreacher ? 0.15 : 0,
        electric: !isBreacher,
        source: isBreacher ? undefined : 'arc',
        color: isBreacher ? 0xffa629 : 0x22ddff,
        stagger: 0.8,
        impactStyle: isBreacher ? 'blast' : 'electric',
        weaponKind: isBreacher ? 'breacher' : 'arc',
      })
      // Stamp ground crater/electric scorch directly beneath Seismic Slam / Arc Nova!
      const groundHit = this.rayEnvironment(this.eye, this._downVec, 3.2)
      if (groundHit) {
        const gPt = this.eye.clone().addScaledVector(this._downVec, groundHit.timeOfImpact)
        this.applyEnvironmentImpact(
          gPt,
          vec(groundHit.normal),
          this._downVec,
          groundHit.collider,
          isBreacher ? 'breacher' : 'arc',
          { power: 1.5, playAudio: false },
        )
      }
      fx.burst(this.eye.clone().addScaledVector(this.forward, 0.75), isBreacher ? 0xffaa2c : 0x22ddff, 48, 16)
      this.damageStrongholdBlast(
        this.eye,
        isBreacher ? 8.5 : 10.5,
        isBreacher ? 'breacher' : 'arc',
        isBreacher ? 95 : 65,
      )
      if (isBreacher) fx.audio.seismicSlam()
      else fx.audio.arcNova()
      return
    }

    if (!this.keys.has('Fire')) return

    // Ballistic & Exotic Firearms
    const gun = this.currentFirearmOrNull()
    if (gun) {
      if (!gun.auto && this.fireLatch) return
      if (!this.settings.infiniteAmmo && this.mags[this.kit] <= 0) {
        this.fx.audio.dryFire(gun.id)
        this.startReload()
        return
      }
      this.fireWeapon(gun)
      return
    }

    // LD-9 Valkyrie Tactical Air Strike / LD-9 Nova Bomb Designator
    if (weapon === 'airstrike' || weapon === 'novastrike') {
      if (this.fireLatch) return
      this.fireLatch = true
      this.callAirstrike(undefined, weapon === 'novastrike' ? 'nova' : 'jdam')
      return
    }

    // Arc Conduit Bio-Electric Bolt
    if (weapon === 'arc') {
      if (this.mana < 18) {
        this.say('Recharging', 0.16)
        return
      }
      this.mana -= 18
      this.attack = 0.33
      this.kick = 1
      const dir = this.aimDirection()
      const obj = fx.bolt(this.eye, false)
      this.shots.push({ obj, vel: dir.multiplyScalar(32), life: 2.6, electric: true })
      fx.audio.arcCast()
    } else if (!this.dashTime) {
      // Melee Weapons (Solaris Lightsaber, Phantom Katana, Titan Shock Fist)
      this.slash(false)
    }
  }

  private fireSoldierShot(
    b: Bot,
    playerTarget: Vec,
    oneHanded: boolean,
    suppressive = false,
    weaponMode?: 'standard' | 'sidearm',
    targetVel?: Vec,
    targetIsPlayer = true,
  ) {
    const profile = AI_PROFILES[this.settings.aiLevel]
    const threat = THREAT_PROFILES[this.settings.threatTier]
    const combosOn = this.settings.enemyCombos
    const dmgScale = b.team === 'friendly' ? 1.0 : this.settings.enemyDamage
    const speedScale = this.settings.enemyShotSpeed
    const teamSquad = b.team === 'friendly' ? this.friendlySquad : this.squad

    const eyeDrop = currentEyeDrop(b.loc, b.anatomy)
    const muzzle = new V()
    if (!oneHanded && b.anatomy.weaponHeld) {
      b.model.muzzle.getWorldPosition(muzzle)
    } else if (oneHanded && b.model.leftBlaster.visible) {
      b.model.forearms[1].updateWorldMatrix(true, false)
      muzzle.set(-0.12, -0.06, 0.54).applyMatrix4(b.model.forearms[1].matrixWorld)
    } else {
      muzzle.copy(b.body.translation())
      muzzle.y += 0.36 - eyeDrop
    }
    const fallbackDir = this._botDir.lengthSq() > 1e-8 ? this._botDir.clone() : new V(0, 0, 1)

    // Determine Super Soldier hybrid weapon combo mode for this shot!
    const rawTargetDist = muzzle.distanceTo(playerTarget)
    const isCqbShotgun = combosOn && b.role === 'recon' && !oneHanded && !suppressive && rawTargetDist < 11.5
    const isThermal = combosOn && b.role === 'medic' && !oneHanded
    const isSidearm = combosOn && b.role === 'marksman' && weaponMode === 'sidearm' && !oneHanded
    const isMarksmanAmr = b.role === 'marksman' && !isSidearm && !oneHanded

    const baseShotSpeed = isCqbShotgun ? 72 : isSidearm ? 76 : b.spec.shotSpeed
    const effShotSpeed = Math.max(24, baseShotSpeed * speedScale)

    // Advanced/Apex AI: opportunistic barrel trap (shoot an intact red fuel barrel next to the player!)
    let aimTarget = playerTarget
    let barrelTrap = false
    if (
      profile.barrelOpportunism &&
      !suppressive &&
      !oneHanded &&
      !isCqbShotgun &&
      b.ai.suppression < 0.45 &&
      this.worldTime - teamSquad.lastBarrelShotTime > 2.6
    ) {
      const barrelPt = this.findOpportunisticBarrel(b, muzzle, playerTarget)
      if (barrelPt) {
        aimTarget = barrelPt
        barrelTrap = true
        b.ai.barrelShotTimer = 0.95
        teamSquad.lastBarrelShotTime = this.worldTime
        if (teamSquad.canRadio(this.worldTime, 1.8)) this.fx.radioChirp('contact')
      }
    }

    // Advanced/Apex AI: ballistic velocity lead prediction (tracks strafes & high-jump arcs naturally!)
    if (!barrelTrap && profile.smart && profile.leadFactor > 0 && !suppressive && !oneHanded) {
      const estVel = targetIsPlayer ? this.squad.estPlayerVel : (targetVel ?? this._zeroVec)
      const velSq = estVel.x * estVel.x + estVel.y * estVel.y + estVel.z * estVel.z
      if (velSq > 0.35) {
        const rawDist = muzzle.distanceTo(playerTarget)
        const flightTime = Math.min(0.65, rawDist / Math.max(20, effShotSpeed))
        const effLead = profile.leadFactor * (1 - b.ai.suppression * 0.65)
        const leadT = flightTime * effLead
        const gEff = this.settings.gravity * this.archetype.gravityMult
        const predY =
          targetIsPlayer && !this.grounded
            ? playerTarget.y + estVel.y * leadT - 0.5 * gEff * leadT * leadT
            : playerTarget.y + estVel.y * leadT * 0.4
        this._leadAim.set(
          playerTarget.x + estVel.x * leadT,
          Math.max(0.42, predY),
          playerTarget.z + estVel.z * leadT,
        )
        const lDir = this._peekCheckDir.copy(this._leadAim).sub(muzzle)
        const lDist = lDir.length()
        if (lDist > 0.25 && !this.rayEnvironmentHit(muzzle, lDir.divideScalar(lDist), lDist - 0.2)) {
          aimTarget = this._leadAim
        }
      }
    }

    const toTarget = aimTarget.clone().sub(muzzle)
    const dist = toTarget.length()
    const baseDir = dist > 1e-6 ? toTarget.divideScalar(dist) : fallbackDir.clone()
    // If muzzle itself is tucked behind a corner/barrel (ignoring the player capsule), step origin to torso center line
    const obs = this.ray(muzzle, baseDir, Math.min(1.1, dist), b.body)
    if (obs && obs.collider !== this.capsule && !barrelTrap) {
      muzzle.copy(b.body.translation())
      muzzle.y += Math.max(-0.52, 0.4 - eyeDrop)
      baseDir.copy(aimTarget).sub(muzzle)
      if (baseDir.lengthSq() > 1e-8) baseDir.normalize()
      else baseDir.copy(fallbackDir)
    }

    // Realistic soldier firing dispersion:
    // - Planted / kneeling / prone-braced shots are crisp; moving, suppressed, one-handed, or burst-climb shots spread wider!
    // - Threat tier scales marksmanship accuracy (bullets stay real fast bullets across every tier!).
    const speedFactor = Math.min(1, b.loc.speed / 3.2)
    const proneBraced =
      b.loc.downedBlend > 0.7 &&
      b.loc.proneBlend > 0.5 &&
      b.loc.crawlMoveBlend < 0.25 &&
      !oneHanded &&
      !b.anatomy.severed.armL
    const kneelBonus = proneBraced ? 0.72 : b.loc.crouch > 0.45 && b.loc.speed < 0.4 ? 0.55 : 1
    const suppSpreadMul = b.ai.ralliedByMedic > 0.1 ? 0.014 : 0.026
    const rallyAccBonus = b.ai.ralliedByMedic > 0.1 ? 0.85 : 1
    let spread =
      (isMarksmanAmr && !b.anatomy.severed.armL) || barrelTrap
        ? 0.003 * threat.accuracyMult
        : (b.spec.accuracySpread * (0.45 + speedFactor * 0.92) +
            b.ai.burstIndex * 0.006 +
            b.ai.suppression * suppSpreadMul +
            (suppressive ? 0.025 : 0)) *
          kneelBonus *
          threat.accuracyMult *
          rallyAccBonus
    if (isCqbShotgun) spread = 0.068 * Math.min(1.25, threat.accuracyMult)
    if (isSidearm) spread *= 1.1
    if (oneHanded) spread += 0.055
    else if (b.anatomy.severed.armL) spread += 0.032
    if (b.loc.downedBlend > 0.5 && b.loc.proneBlend < 0.35) spread += 0.012

    const pellets = isCqbShotgun ? 5 : 1
    const baseDmg = isCqbShotgun ? 5.5 : isSidearm ? 13 : b.spec.shotDamage
    const shotDmg = Math.max(2, Math.round(baseDmg * dmgScale))
    const shotKind: Shot['kind'] = isCqbShotgun
      ? 'pellet'
      : isMarksmanAmr
        ? 'marksman'
        : isThermal
          ? 'thermal'
          : 'ballistic'
    const shotLife = Math.max(2.0, 130 / Math.max(24, effShotSpeed))

    for (let k = 0; k < pellets; k++) {
      const shotDir = baseDir.clone()
      if (spread > 0.001) {
        shotDir.x += (this.rand() - 0.5) * spread
        shotDir.y +=
          (this.rand() - 0.5) * spread * (isCqbShotgun ? 0.85 : 0.72) +
          (isCqbShotgun ? 0 : b.ai.burstIndex * 0.0035)
        shotDir.z += (this.rand() - 0.5) * spread
        shotDir.normalize()
      }
      const obj = this.fx.bolt(muzzle, b.team === 'enemy', b.team === 'friendly')
      obj.scale.setScalar(isCqbShotgun ? 0.65 : isMarksmanAmr ? 1.35 : 1)
      obj.lookAt(this._projTrail.copy(muzzle).add(shotDir))
      this.shots.push({
        obj,
        vel: shotDir.multiplyScalar(effShotSpeed),
        owner: b.body,
        team: b.team,
        sourcePos: muzzle.clone(),
        life: shotLife,
        damage: shotDmg,
        kind: shotKind,
      })
    }

    // Eject brass shell / shotgun hull from enemy weapon
    const sideRight = new V(baseDir.z, 0, -baseDir.x).normalize()
    this._casingPos.copy(muzzle).addScaledVector(baseDir, -0.35).addScaledVector(sideRight, -0.14)
    this._casingVel
      .copy(sideRight)
      .multiplyScalar(-(1.8 + this.rand() * 0.8))
      .add(new V(0, 1.4 + this.rand() * 0.6, 0))
    if (!isThermal) {
      this.fx.spawnCasing(
        this._casingPos,
        this._casingVel,
        isCqbShotgun ? 'shotgun' : isMarksmanAmr ? 'heavy' : isSidearm ? 'pistol' : 'rifle',
      )
    }

    b.shootKick = isCqbShotgun ? 1.35 : 1
    b.ai.volleysFired++
    b.ai.burstIndex++
    if (!oneHanded) b.ai.ammo = Math.max(0, b.ai.ammo - (isCqbShotgun ? 2 : 1))
    if (!oneHanded && b.anatomy.weaponHeld) {
      b.muzzleTimer = 0.055
      b.model.muzzleFlash.visible = true
    }
    const audioVar = isCqbShotgun ? 'shotgun' : isThermal ? 'thermal' : isSidearm ? 'sidearm' : 'standard'
    this.fx.soldierShot(b.role, muzzle, audioVar)
    this.fx.muzzleSmoke(muzzle, baseDir, isMarksmanAmr || b.role === 'heavy' || isCqbShotgun)
    if (b.team === 'friendly' && this.isMissionMode && this.settings.hostile) {
      if (this.mission.alertLevel !== 'alarm') {
        this.emitMissionNoise(muzzle, 38, true, true)
      } else if (this.mission.kind === 'stronghold') {
        this.mission.reportStrongholdContact(muzzle)
      }
    }
  }

  private isLivingEnemyBotCollider(handle: number): boolean {
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (b.anatomy.alive && !b.ai.extracted && b.collider.handle === handle) return true
    }
    return false
  }

  private rayRocket(pos: Vec, dir: Vec, len: number, rk: Rocket) {
    if (rk.deflected) return this.rayNormal(pos, dir, len, rk.owner)
    if (!this.prepareRay(pos, dir, len)) return null
    return this.castRayNormalFast(
      len,
      true,
      undefined,
      QUERY_NO_RAGDOLL,
      undefined,
      rk.owner,
      (handle) => !this.isLivingEnemyBotCollider(handle),
    )
  }

  private computeRocketLaunch(
    b: Bot,
    targetPos: Vec,
    outOrigin: Vec,
    outAim: Vec,
    outDir: Vec,
    assumeStanding = false,
  ): number {
    const bp = b.body.translation()
    const downed = isDowned(b.anatomy)
    const limping = !downed && fracturedLegCount(b.anatomy) === 1
    if (b.model.rocketMuzzle) {
      b.model.rocketMuzzle.getWorldPosition(outOrigin)
      if (assumeStanding && !downed && !limping) {
        outOrigin.y = Math.max(outOrigin.y, bp.y + 0.54)
      }
    } else {
      const drop = assumeStanding && !downed && !limping ? 0 : currentEyeDrop(b.loc, b.anatomy)
      outOrigin.set(bp.x, bp.y + 0.56 - drop, bp.z)
    }

    // Subtle velocity lead so moving players must dash, break LOS, shoot it down, or Saber-deflect!
    const profile = AI_PROFILES[this.settings.aiLevel]
    outAim.copy(targetPos)
    outAim.y = Math.max(0.35, targetPos.y - 0.16)
    if (profile.smart) {
      const dist0 = outOrigin.distanceTo(outAim)
      const estT = Math.min(0.85, dist0 / 34) * profile.leadFactor * 0.42
      const lx = this.squad.estPlayerVel.x * estT
      const lz = this.squad.estPlayerVel.z * estT
      const leadLen = Math.hypot(lx, lz)
      if (leadLen > 0.15) {
        this._rkProbe.set(lx / leadLen, 0, lz / leadLen)
        const leadBlock = this.rayEnvironmentHit(outAim, this._rkProbe, leadLen + 0.25)
        const scale = leadBlock ? Math.max(0, (leadBlock.timeOfImpact - 0.25) / leadLen) : 1
        outAim.x += lx * scale
        outAim.z += lz * scale
      }
    }

    outDir.copy(outAim).sub(outOrigin)
    let dist = outDir.length()
    if (dist > 1e-4) outDir.divideScalar(dist)
    else outDir.copy(this._botDir)

    // Ensure rocket spawns clear of cover lip right next to shoulder pod
    const clearCheck = this.rayEnvironmentHit(outOrigin, outDir, 1.05)
    if (clearCheck) {
      outOrigin.y += 0.25
      outDir.copy(outAim).sub(outOrigin)
      dist = outDir.length()
      if (dist > 1e-4) outDir.divideScalar(dist)
      else outDir.copy(this._botDir)
    }
    return dist
  }

  /**
   * Tactical rocket fire-discipline check:
   * Prevents trained soldiers from firing rockets into nearby walls/cover, clipping doorway frames,
   * shooting through teammates' firing corridors, firing danger-close to allies/HVT, or triggering
   * secondary fuel barrel explosions next to their own squadmates.
   */
  private isRocketShotSafe(b: Bot, origin: Vec, aimAt: Vec, dir: Vec, targetDist: number): boolean {
    this._rkEnvHitToi = Infinity
    if (!Number.isFinite(targetDist) || targetDist < 7.2) {
      this.lastRocketRejectReason = 'range'
      return false
    }
    const bp = b.body.translation()

    // 1. Verify shoulder rocket tube itself isn't tucked behind a wall/corner relative to chest center
    this._rkChest.set(bp.x, origin.y, bp.z)
    this._rkProbe.copy(origin).sub(this._rkChest)
    const shoulderDist = this._rkProbe.length()
    if (shoulderDist > 0.08) {
      this._rkProbe.divideScalar(shoulderDist)
      if (this.rayEnvironmentHit(this._rkChest, this._rkProbe, shoulderDist + 0.14)) {
        this.lastRocketRejectReason = 'shoulder_clip'
        return false
      }
    }

    // 2. Centerline environment impact & self-standoff check
    const envHit = this.rayEnvironmentHit(origin, dir, Math.min(100, targetDist + 2.5))
    this._rkEnvHitToi = envHit ? envHit.timeOfImpact : Infinity
    const impactDist = envHit ? envHit.timeOfImpact : targetDist
    if (impactDist < 7.2) {
      this.lastRocketRejectReason = 'close_wall'
      return false
    }
    this._rkImpact.copy(origin).addScaledVector(dir, impactDist)
    if (envHit && envHit.timeOfImpact < targetDist - 2.4 && this._rkImpact.distanceTo(aimAt) > 4.4) {
      this.lastRocketRejectReason = 'blocked_short'
      return false
    }

    // 3. Tube-width lateral clearance probes so rocket warhead won't graze doorway/pillar corners
    const horizLen = Math.hypot(dir.x, dir.z)
    if (horizLen > 1e-4) {
      this._rkRight.set(-dir.z / horizLen, 0, dir.x / horizLen)
      const sideProbeLen = Math.min(6.0, targetDist - 0.5)
      if (sideProbeLen > 1.2) {
        for (const side of [-0.14, 0.14]) {
          this._rkProbe.copy(origin).addScaledVector(this._rkRight, side)
          const sideHit = this.rayEnvironmentHit(this._rkProbe, dir, sideProbeLen)
          if (sideHit && sideHit.timeOfImpact < 5.8) {
            this.lastRocketRejectReason = 'tube_margin'
            return false
          }
        }
      }
    }

    // 4. Ally flight corridor & danger-close blast zone clearance (including velocity prediction!)
    // Friendly rocket shooters ALSO protect the Player Operator!
    if (b.team === 'friendly') {
      const pPos = this.player.translation()
      const pRadSq = 7.2 * 7.2
      const dImpSq =
        (this._rkImpact.x - pPos.x) ** 2 + (this._rkImpact.y - pPos.y) ** 2 + (this._rkImpact.z - pPos.z) ** 2
      const dAimSq = (aimAt.x - pPos.x) ** 2 + (aimAt.y - pPos.y) ** 2 + (aimAt.z - pPos.z) ** 2
      if (dImpSq < pRadSq || dAimSq < pRadSq) {
        this.lastRocketRejectReason = 'ally_blast'
        return false
      }
    }
    for (let j = 0; j < this.bots.length; j++) {
      const other = this.bots[j]
      if (!other.anatomy.alive || other.ai.extracted) continue
      if (other !== b && other.team !== b.team) continue
      const op = this._botPositions[j] ?? other.body.translation()
      const safeRad = other.ai.isHvt ? 9.5 : 6.8
      const safeRadSq = safeRad * safeRad

      // Check shooter self-distance to aimAt as well
      if (other === b) {
        const dAimSq = (aimAt.x - op.x) ** 2 + (aimAt.y - op.y) ** 2 + (aimAt.z - op.z) ** 2
        if (dAimSq < safeRadSq) {
          this.lastRocketRejectReason = 'range'
          return false
        }
        continue
      }

      // Predict teammate motion along their current velocity during rocket flight
      const dFromOrigin = Math.hypot(op.x - origin.x, op.y - origin.y, op.z - origin.z)
      const predT = Math.min(0.45, dFromOrigin / 26)
      const px = op.x + other.loc.velX * predT
      const pz = op.z + other.loc.velZ * predT

      // 4a. Blast zone clearance around predicted impact point AND target point
      const dImpCurSq =
        (this._rkImpact.x - op.x) ** 2 + (this._rkImpact.y - op.y) ** 2 + (this._rkImpact.z - op.z) ** 2
      const dImpPredSq =
        (this._rkImpact.x - px) ** 2 + (this._rkImpact.y - op.y) ** 2 + (this._rkImpact.z - pz) ** 2
      const dAimCurSq = (aimAt.x - op.x) ** 2 + (aimAt.y - op.y) ** 2 + (aimAt.z - op.z) ** 2
      const dAimPredSq = (aimAt.x - px) ** 2 + (aimAt.y - op.y) ** 2 + (aimAt.z - pz) ** 2
      if (
        dImpCurSq < safeRadSq ||
        dImpPredSq < safeRadSq ||
        dAimCurSq < safeRadSq ||
        dAimPredSq < safeRadSq
      ) {
        this.lastRocketRejectReason = 'ally_blast'
        return false
      }

      // 4b. Forward flight corridor clearance along rocket trajectory (current & predicted ally positions)
      // Allows shoulder-to-shoulder formation fire beside a buddy while blocking shots into anyone ahead in the lane!
      for (let sample = 0; sample < 2; sample++) {
        const sx = sample === 0 ? op.x : px
        const sy = op.y
        const sz = sample === 0 ? op.z : pz
        const dx = sx - origin.x
        const dy = sy - origin.y
        const dz = sz - origin.z
        const proj = dx * dir.x + dy * dir.y + dz * dir.z
        if (proj <= 0.15 || proj >= impactDist + 0.5) continue
        const clamped = Math.max(0, Math.min(impactDist, proj))
        const rx = origin.x + dir.x * clamped
        const ry = origin.y + dir.y * clamped
        const rz = origin.z + dir.z * clamped
        const laneHalfWidth = proj <= 0.75 ? 0.85 : 1.25
        if (ry >= sy - 1.15 && ry <= sy + 1.05 && Math.hypot(rx - sx, rz - sz) < laneHalfWidth) {
          this.lastRocketRejectReason = 'ally_corridor'
          return false
        }
      }
    }

    // 5. Secondary fuel barrel chain-explosion check (don't blow up red drums right beside allies!)
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i]
      if (!p.isBarrel || p.destroyed || p.streamDisabled) continue
      const pp = p.body.translation()
      const nearImpact =
        Math.hypot(pp.x - this._rkImpact.x, pp.y - this._rkImpact.y, pp.z - this._rkImpact.z) < 5.6 ||
        Math.hypot(pp.x - aimAt.x, pp.y - aimAt.y, pp.z - aimAt.z) < 5.6
      if (!nearImpact) continue
      for (let j = 0; j < this.bots.length; j++) {
        const other = this.bots[j]
        if (!other.anatomy.alive || other.ai.extracted || other.team !== b.team) continue
        const op = this._botPositions[j] ?? other.body.translation()
        if (Math.hypot(pp.x - op.x, pp.z - op.z) < 6.5) {
          this.lastRocketRejectReason = 'barrel_ally'
          return false
        }
      }
    }

    return true
  }

  private spawnRocket(b: Bot, targetPos: Vec, preOrigin?: Vec, preAim?: Vec, preDir?: Vec) {
    const visual = this.fx.acquireRocket()
    if (!visual) return
    const origin = new V()
    const aimAt = new V()
    const dir = new V()
    if (preOrigin && preAim && preDir) {
      origin.copy(preOrigin)
      aimAt.copy(preAim)
      dir.copy(preDir)
    } else {
      this.computeRocketLaunch(b, targetPos, origin, aimAt, dir, false)
    }

    visual.root.position.copy(origin)
    visual.root.lookAt(this._projTrail.copy(origin).add(dir))
    const speedScale = Math.max(0.65, Math.min(1.4, this.settings.enemyShotSpeed))
    this.rockets.push({
      visual,
      pos: origin.clone(),
      previous: origin.clone(),
      dir: dir.clone(),
      speed: 24 * speedScale,
      maxSpeed: 44 * speedScale,
      accel: 34 * speedScale,
      life: 4.8,
      owner: b.body,
      team: b.team,
      sourcePos: origin.clone(),
      smokeAccum: 0,
      deflected: false,
      damage: Math.round(
        (b.role === 'grenadier' ? 82 : 74) * (b.team === 'friendly' ? 1.0 : this.settings.enemyDamage),
      ),
      blastRadius: 6.0,
    })
    b.shootKick = 1.25
    const teamSquad = b.team === 'friendly' ? this.friendlySquad : this.squad
    teamSquad.lastRocketTime = this.worldTime
    this.telemetry.recordRocketFire(this.worldTime, b.role, origin, aimAt)
    this.fx.rocketLaunchVfx(origin, dir)
    if (teamSquad.canRadio(this.worldTime, 1.5)) this.fx.radioChirp('frag')
  }

  private detonateRocket(rk: Rocket, intercepted = false) {
    const idx = this.rockets.indexOf(rk)
    if (idx === -1) return
    this.rockets.splice(idx, 1)
    this.fx.releaseRocket(rk.visual)

    const blastPos = rk.pos.clone()
    // Rockets carve real 2.45m jagged wall breaches, knock out window frames, crater ground, & reshape tactical cover!
    const rocketCarve = this.applyStructuralDestruction(blastPos, 2.45, 'he')
    const rkSurf = this.sector.openWorld
      ? this.sector.openWorld.terrain.sampleSurfaceWithCraters(blastPos.x, blastPos.z)
      : null
    const rkFloorY = rkSurf ? rkSurf.y : this.destruction.resolveTerrainFloorY(blastPos.x, blastPos.z, blastPos.y)
    const rkNorm = rkSurf ? new V(rkSurf.nx, rkSurf.ny, rkSurf.nz) : undefined
    this.fx.rocketExplode(blastPos, rkFloorY, rocketCarve.groundCratered, rkNorm)
    this.emitMissionNoise(blastPos, 46, true)

    const playerDist = blastPos.distanceTo(this.eye)
    if (playerDist < 22) {
      const closeness = 1 - playerDist / 22
      this.blastFlash = Math.max(this.blastFlash, closeness * 1.0)
      this.lensDust = Math.min(1, Math.max(this.lensDust, closeness * 0.68))
      this.triggerJuice(intercepted ? 0.04 : 0.024, Math.max(0.35, closeness * 1.0))
    }
    const rkTeam: SoldierTeam = rk.deflected ? 'friendly' : (rk.team ?? 'enemy')
    if (playerDist < rk.blastRadius && !this.settings.god && rkTeam === 'enemy') {
      const falloff = 1 - playerDist / rk.blastRadius
      const interceptMercy = intercepted && playerDist < 2.2 ? 0.42 : 1
      const raw = Math.round((rk.damage * 0.28 + falloff * rk.damage * 0.72) * interceptMercy)
      this.hurtPlayer(raw, rk.sourcePos ?? blastPos, true, { rocket: true })
    }

    const dBlastHits = this.destructibles.applyBlast(blastPos, rk.blastRadius + 0.8, 'grenade')
    this.handleBlastDestructibles(dBlastHits, blastPos, false)
    this.damageStrongholdBlast(blastPos, rk.blastRadius + 1.2, 'grenade', undefined, rkTeam)

    // Chain-detonate barrels & hurl crates / corpses!
    for (const p of this.props) {
      if (p.destroyed || p.streamDisabled) continue
      const pPos = vec(p.body.translation())
      const d = pPos.clone().sub(blastPos)
      const dist = d.length()
      if (dist > 7.8 || dist < 1e-4) continue
      const falloff = 1 - dist / 7.8
      const dirToProp = d.clone().divideScalar(dist)
      if (dist < 5.2) {
        const hitPt = pPos.clone().addScaledVector(dirToProp, -(p.isBarrel ? 0.37 : 0.6))
        this.applyEnvironmentImpact(
          hitPt,
          dirToProp.clone().negate(),
          dirToProp,
          p.body.collider(0),
          'grenade',
          { power: Math.max(0.55, falloff * 1.4), playAudio: false, reducedParticles: true },
        )
        if (p.destroyed) continue
      }
      d.divideScalar(dist)
      d.y += 0.52
      p.body.applyImpulse(d.normalize().multiplyScalar(19 * falloff * p.body.mass()), true)
    }
    for (const c of this.corpses) {
      c.ragdoll?.applyBlastImpulse(blastPos, 8.2, 18)
      c.bisectRagdoll?.applyBlastImpulse(blastPos, 8.2, 18)
    }
    this.blastFrozenStatues(blastPos, 5.8, 'grenade', intercepted || rk.deflected)
    const friendlyHostile = intercepted || rk.deflected
    const rocketBotCount = this.bots.length
    for (let bi = 0; bi < rocketBotCount; bi++) {
      const b = this.bots[bi]
      if (b.ai.extracted) continue
      if (!b.anatomy.alive) {
        b.ragdoll?.applyBlastImpulse(blastPos, 8.2, 18)
        b.bisectRagdoll?.applyBlastImpulse(blastPos, 8.2, 18)
        continue
      }
      const hurtsTarget = friendlyHostile
        ? b.team === 'enemy' || this.settings.friendlyFire
        : b.team !== rkTeam
      const bPos = vec(b.body.translation())
      const d = bPos.clone().sub(blastPos)
      const dist = d.length()
      if (dist > (hurtsTarget ? 6.4 : 5.2)) continue
      const unit = dist > 1e-4 ? d.divideScalar(dist) : new V(0, 1, 0)
      if (hurtsTarget) {
        this.syncBotPose(b, bPos, true)
        const epicenter = dist < 3.2
        const lethal = dist < 4.6
        const innerBlast = dist < 5.2
        const intactLimbs: LimbZone[] = (['armR', 'armL', 'legR', 'legL'] as LimbZone[]).filter(
          (z) => !b.anatomy.severed[z],
        )
        const zone: HitZone = lethal
          ? 'vitals'
          : intactLimbs.length
            ? intactLimbs[Math.floor(this.rand() * intactLimbs.length)]
            : 'torso'
        this.applyAnatomicalHit(b, zone, bPos, unit, unit.clone().negate(), new V(0, 0.2, 0.14), {
          limbDamage: epicenter ? 185 : innerBlast ? 125 : 48,
          limbDismember: epicenter ? 'instant' : innerBlast ? 'instant' : 'sustained',
          headTrauma: epicenter ? 'pop' : 'intact',
          chestRupture: epicenter,
          armorPen: epicenter ? 2.4 : lethal ? 1.7 : 1.0,
          helmetDamage: epicenter ? 160 : lethal ? 95 : 36,
          torsoDamage: epicenter ? 120 : lethal ? 75 : 35,
          stagger: 0.9,
          impulse: (1 - dist / 6.8) * 15,
          gorePower: epicenter ? 2.0 : lethal ? 1.45 : 1.0,
          gibScale: epicenter ? 1.35 : innerBlast ? 0.7 : 0.3,
          exitSplatter: epicenter,
          impactStyle: 'blast',
          blastOrigin: blastPos,
          weaponKind: 'grenade',
          fromPlayer: friendlyHostile,
          attackerTeam: rkTeam,
          aiDamage: Math.round(rk.damage * Math.max(0.45, 1 - dist / 6.4)),
        })
      } else if (b.body !== rk.owner) {
        // Trained squadmates caught at the edge of an undeflected friendly rocket brace/flinch instead of self-wiping
        const closeness = 1 - dist / 5.2
        b.anatomy.stagger = Math.max(b.anatomy.stagger, 0.28 + closeness * 0.32)
        b.anatomy.staggerDir.copy(unit)
        b.ai.flinchDuck = Math.max(b.ai.flinchDuck, 0.55 + closeness * 0.45)
        b.ai.suppression = Math.min(1, b.ai.suppression + 0.35 * closeness)
        b.ai.needsCover = true
        b.poseDirty = true
        this.telemetry.recordEnemyFfBlock(this.worldTime, 'rocket', bPos)
      }
    }
    if (this.isMissionMode && !this.mission.hvtEliminated && !this.mission.failed) {
      const hvt = this.getHvtBot()
      if (hvt && vec(hvt.body.translation()).distanceTo(blastPos) < 12.0) {
        const views = this.buildMissionBotViews()
        if (this.mission.triggerVipBreakout('grenade', views, this.sector, blastPos)) {
          this.deployBreakoutSmoke()
          this.fx.audio.uiCue('vipBreakout')
          this.fx.radioChirp('flank')
          const hvtUpper = (this.sector.hvtName ?? 'Dr. Kestrel').toUpperCase()
          this.say(`ROCKET BLAST NEAR SUITE  /  ${hvtUpper} BREAKING FOR ${this.mission.vipEvacLabel}`, 2.8)
        }
      }
    }
  }

  private updateRockets(worldDt: number) {
    if (!this.rockets.length || worldDt <= 0) return
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const rk = this.rockets[i]
      rk.previous.copy(rk.pos)
      rk.life -= worldDt
      if (rk.life <= 0) {
        this.detonateRocket(rk, false)
        continue
      }

      rk.speed = Math.min(rk.maxSpeed, rk.speed + rk.accel * worldDt)
      const stepLen = rk.speed * worldDt
      const hit = this.rayRocket(rk.pos, rk.dir, stepLen + 0.14, rk)
      if (hit) {
        if (!rk.deflected && hit.collider === this.capsule) {
          const block = this.guarding && rk.dir.dot(this.forward) < -0.15
          if (block && this.weaponId === 'saber') {
            // Jedi Solaris Lightsaber Guard: REDIRECT the rocket straight back along your crosshair!
            const reflectDir = this.aimDirection()
            rk.pos.addScaledVector(rk.dir, Math.max(0, hit.timeOfImpact - 0.12))
            rk.owner = undefined
            rk.deflected = true
            rk.dir.copy(reflectDir)
            rk.speed = Math.max(54, rk.speed * 1.45)
            rk.maxSpeed = 66
            rk.life = 4.5
            rk.visual.root.position.copy(rk.pos)
            rk.visual.root.lookAt(this._projTrail.copy(rk.pos).add(reflectDir))
            this.fx.saberDeflect(rk.pos, reflectDir, true, true)
            this.saberDeflections++
            this.saberPerfectDeflects++
            this.rocketsDeflected++
            this.saberParryKick = 1.2
            this.saberParrySide = -this.saberParrySide
            this.saberFlare = 1.0
            this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 24)
            this.triggerJuice(0.036, 0.54)
            this.say('JEDI ROCKET DEFLECT!', 1.0)
            if (AI_PROFILES[this.settings.aiLevel].guardAdapt) {
              const rad = this.squad.recordPlayerDeflect(this.worldTime)
              if (rad) this.fx.radioChirp(rad)
            }
            continue
          }
          if (block && this.weaponId === 'katana') {
            // Phantom Katana guard deflects the rocket back downrange!
            const reflectDir = this.aimDirection()
            rk.pos.addScaledVector(rk.dir, Math.max(0, hit.timeOfImpact - 0.12))
            rk.owner = undefined
            rk.deflected = true
            rk.dir.copy(reflectDir)
            rk.speed = Math.max(44, rk.speed * 1.2)
            rk.maxSpeed = 54
            rk.life = 4.0
            rk.visual.root.position.copy(rk.pos)
            rk.visual.root.lookAt(this._projTrail.copy(rk.pos).add(reflectDir))
            this.fx.audio.bladeDeflect(rk.pos, true)
            this.rocketsDeflected++
            this.triggerJuice(0.028, 0.42)
            this.say('ROCKET DEFLECTED!', 0.85)
            if (AI_PROFILES[this.settings.aiLevel].guardAdapt) {
              const rad = this.squad.recordPlayerDeflect(this.worldTime)
              if (rad) this.fx.radioChirp(rad)
            }
            continue
          }
        }
        rk.pos.addScaledVector(rk.dir, Math.max(0, hit.timeOfImpact - 0.06))
        this.detonateRocket(rk, rk.deflected)
        continue
      }

      rk.pos.addScaledVector(rk.dir, stepLen)
      rk.visual.root.position.copy(rk.pos)
      rk.visual.root.lookAt(this._projTrail.copy(rk.pos).add(rk.dir))

      // Flickering exhaust flame & continuous smoke trail!
      const flick = 0.85 + Math.sin(this.worldTime * 48 + i * 2.1) * 0.25
      rk.visual.plume.scale.set(flick, flick, 0.85 + flick * 0.45)
      rk.visual.halo.scale.setScalar(1.1 + flick * 0.45)
      this.fx.line(
        rk.previous,
        rk.pos,
        rk.deflected ? 0x56f4ff : 0xff8a2b,
        rk.deflected ? 0.044 : 0.036,
        0.18,
      )
      rk.smokeAccum += worldDt
      if (rk.smokeAccum >= 0.024) {
        rk.smokeAccum = 0
        this.fx.smoke(
          rk.pos.clone().addScaledVector(rk.dir, -0.32),
          rk.dir
            .clone()
            .multiplyScalar(-2.4)
            .add(new V((this.rand() - 0.5) * 0.7, 0.45 + this.rand() * 0.4, (this.rand() - 0.5) * 0.7)),
          {
            color: rk.deflected ? 0xaef6ff : 0xcbc2b6,
            size: 0.26 + this.rand() * 0.14,
            grow: 1.15,
            life: 0.65 + this.rand() * 0.3,
            opacity: 0.48,
            drag: 2.2,
            rise: 0.45,
          },
        )
      }
    }
  }

  setGrenadeSupply(mode: GrenadeSupplyMode) {
    this.settings.grenadeSupply = mode
    this.grenadeInventory = buildGrenadeInventory(mode)
  }

  setNovaDelivery(mode: NovaDeliveryMode) {
    this.settings.novaDelivery = mode
  }

  resolvedNovaDelivery(forDesignator = false): ResolvedNovaDelivery {
    if (this.settings.novaDelivery !== 'auto') return this.settings.novaDelivery
    const meta = getSectorMeta(this.mode)
    return forDesignator ? meta.novaStrikeDelivery : meta.novaDelivery
  }

  resolvedDroneDelivery(kind: GrenadeKind): ResolvedNovaDelivery {
    return fixedDroneDelivery(kind) ?? this.resolvedNovaDelivery(false)
  }

  cycleNovaDelivery(forDesignator = false): ResolvedNovaDelivery {
    const cur = this.resolvedNovaDelivery(forDesignator)
    const next: ResolvedNovaDelivery = cur === 'player' ? 'orbit' : 'player'
    this.settings.novaDelivery = next
    this.fx.audio.novaDeliveryToggle(next)
    this.say(
      next === 'orbit' ? 'NOVA DELIVERY  /  ORBITAL DRONE (ABOVE)' : 'NOVA DELIVERY  /  PLAYER ROCKET-DRONE',
      1.5,
    )
    return next
  }

  /** Toggle live between player-launched HE Rocket-Drone and orbital HE Strike Drone without altering Nova delivery. */
  toggleHeDroneMode(): GrenadeKind {
    const cur = this.grenadePrime ? this.grenadePrime.kind : this.selectedGrenade
    const next: GrenadeKind = cur === 'he_strike' ? 'he_rocket' : 'he_strike'
    if (this.grenadePrime && this.remainingGrenades(next) <= 0) return cur
    this.selectedGrenade = next
    if (this.grenadePrime) {
      const spec = grenadeSpec(next)
      this.grenadePrime.kind = next
      this.grenadePrime.fuse = spec.fuse
      this.grenadePrime.maxFuse = spec.fuse
    }
    const delivery: ResolvedNovaDelivery = next === 'he_strike' ? 'orbit' : 'player'
    this.fx.audio.novaDeliveryToggle(delivery)
    this.say(
      next === 'he_strike' ? 'HE DRONE  /  ORBITAL STRIKE DRONE (ABOVE)' : 'HE DRONE  /  PLAYER ROCKET-DRONE',
      1.5,
    )
    return next
  }

  remainingGrenades(kind: GrenadeKind = this.selectedGrenade): number {
    return this.grenadeInventory[kind] ?? 0
  }

  effectiveGrenadeRadius(kind: GrenadeKind): number {
    if (isHeGrenade(kind)) return Math.max(2.0, this.settings.heBlastRadius)
    if (kind === 'nova') return Math.max(1.5, this.settings.novaBlastRadius)
    return 5.2
  }

  selectGrenade(kind: GrenadeKind) {
    if (this.grenadePrime?.cooking) return
    if (this.selectedGrenade === kind) return
    if (this.grenadePrime) {
      if (this.remainingGrenades(kind) <= 0) return
      this.selectedGrenade = kind
      const spec = grenadeSpec(kind)
      this.grenadePrime.kind = kind
      this.grenadePrime.fuse = spec.fuse
      this.grenadePrime.maxFuse = spec.fuse
      this.fx.audio.grenadeSelect(kind)
      return
    }
    this.selectedGrenade = kind
    const spec = grenadeSpec(kind)
    this.fx.audio.grenadeSelect(kind)
    const radHint =
      kind === 'he'
        ? ` · ${this.effectiveGrenadeRadius('he').toFixed(1)}m BLAST`
        : kind === 'he_rocket'
          ? ` · ${this.effectiveGrenadeRadius('he_rocket').toFixed(1)}m PLAYER ROCKET-DRONE`
          : kind === 'he_strike'
            ? ` · ${this.effectiveGrenadeRadius('he_strike').toFixed(1)}m ORBITAL DRONE`
            : kind === 'nova'
              ? ` · ${this.effectiveGrenadeRadius('nova').toFixed(1)}m ${this.resolvedNovaDelivery(false) === 'orbit' ? 'ORBITAL DRONE' : 'ROCKET DRONE'}`
              : ' · SHRAPNEL'
    this.say(`ORDNANCE  /  ${spec.code}${radHint} (${formatGrenadeCount(this.remainingGrenades(kind))})`, 1.6)
  }

  cycleGrenade() {
    if (this.grenadePrime?.cooking) return
    if (this.grenadePrime) {
      let candidate = nextGrenadeKind(this.selectedGrenade)
      for (let i = 0; i < GRENADE_ORDER.length - 1; i++) {
        if (this.remainingGrenades(candidate) > 0) {
          this.selectGrenade(candidate)
          return
        }
        candidate = nextGrenadeKind(candidate)
      }
      return
    }
    this.selectGrenade(nextGrenadeKind(this.selectedGrenade))
  }

  startGrenadePrime(): boolean {
    if (this.grenadePrime || this.grenadeCooldown > 0) return false
    const kind = this.selectedGrenade
    if (this.held) {
      this.say(
        kind === 'nova'
          ? 'Drop prop [F] before designating Nova'
          : isDroneGrenade(kind)
            ? 'Drop prop [F] before designating HE drone'
            : 'Drop prop [F] before throwing grenade',
        1.2,
      )
      return false
    }
    const count = this.remainingGrenades(kind)
    if (count <= 0) {
      const spec = grenadeSpec(kind)
      this.fx.audio.dryFire('p42')
      this.say(
        kind === 'nova'
          ? 'NO NOVA DRONES REMAINING'
          : isDroneGrenade(kind)
            ? `NO ${spec.shortName} DRONES REMAINING`
            : `NO ${spec.shortName} GRENADES REMAINING`,
        1.2,
      )
      return false
    }
    const spec = grenadeSpec(kind)
    this.grenadePrime = {
      kind,
      cooking: false,
      fuse: spec.fuse,
      maxFuse: spec.fuse,
      holdTime: 0,
      cookTime: 0,
      beepTimer: 0.36,
    }
    this.aiming = false
    this.guarding = false
    this.notice = 0
    this.keys.delete('Fire')
    this.keys.delete('AltFire')
    this.fx.audio.grenadeReady(this.eye, kind)
    return true
  }

  /** Pull the pin / release the safety spoon on a readied grenade to start cooking the live fuse. */
  startGrenadeCook(): boolean {
    const prime = this.grenadePrime
    if (!prime || prime.cooking || isDroneGrenade(prime.kind)) return false
    prime.cooking = true
    prime.cookTime = 0
    prime.beepTimer = 0.36
    this.fx.audio.grenadePin(this.eye, prime.kind)
    return true
  }

  /** Safely stow a readied (uncooked) grenade or cancel drone spot designation without consuming ordnance. */
  cancelGrenadePrime(silent = false): boolean {
    const prime = this.grenadePrime
    if (!prime || prime.cooking) return false
    const kind = prime.kind
    this.grenadePrime = null
    this.fx.hideGrenadePreview()
    this.keys.delete('AltFire')
    this.keys.delete('Fire')
    if (!silent) {
      this.fx.audio.grenadeStow(this.eye)
      this.say(
        kind === 'nova'
          ? 'NOVA DESIGNATION CANCELLED'
          : isDroneGrenade(kind)
            ? 'HE DRONE DESIGNATION CANCELLED'
            : 'GRENADE STOWED',
        0.9,
      )
    }
    return true
  }

  /** Confirm an active [G] drone spot designation (Nova or HE Drone) and launch the fast strike drone. */
  private confirmDroneDesignation(): boolean {
    const prime = this.grenadePrime
    if (!prime || !isDroneGrenade(prime.kind)) return false
    const kind = prime.kind
    this.grenadePrime = null
    this.fx.hideGrenadePreview()
    if (kind === 'nova') return this.launchNovaDrone()
    return this.launchHeDrone(undefined, kind === 'he_strike' ? 'orbit' : 'player')
  }

  /** Shoulder-mounted Nova rocket-drone launch origin (slightly right & above eye, wall-clamped). */
  private computeNovaShoulderOrigin(out: Vec): Vec {
    const rightX = Math.cos(this.yaw)
    const rightZ = -Math.sin(this.yaw)
    const dir = this.aimDirection()
    out
      .copy(this.eye)
      .addScaledVector(dir, 0.58)
      .add(new V(rightX * 0.34, 0.16, rightZ * 0.34))
    const toOrigin = out.clone().sub(this.eye)
    const dist = toOrigin.length()
    if (dist > 1e-4) {
      toOrigin.divideScalar(dist)
      const hit = this.rayEnvironment(this.eye, toOrigin, dist + 0.18)
      if (hit) {
        out.copy(this.eye).addScaledVector(toOrigin, Math.max(0.16, hit.timeOfImpact - 0.16))
      }
    }
    return out
  }

  /** Raycast along player crosshair to designate a Nova Strike Drone target spot (environment, bots, props, or ground). */
  private resolveNovaTargetPoint(): Vec {
    const dir = this.aimDirection()
    const maxDist = 155
    const envHit = this.rayEnvironment(this.eye, dir, maxDist)
    let bestT = envHit ? envHit.timeOfImpact : maxDist

    // Allow painting directly onto living enemies too!
    for (const b of this.bots) {
      if (!b.anatomy.alive || b.ai.extracted) continue
      const bp = b.body.translation()
      const dx = bp.x - this.eye.x
      const dy = bp.y - this.eye.y
      const dz = bp.z - this.eye.z
      const proj = dx * dir.x + dy * dir.y + dz * dir.z
      if (proj < 1.2 || proj >= bestT) continue
      const perpSq = dx * dx + dy * dy + dz * dz - proj * proj
      if (perpSq <= 0.72 * 0.72) {
        bestT = proj
      }
    }

    if (envHit || bestT < maxDist) {
      return this.eye.clone().addScaledVector(dir, Math.max(1.2, bestT))
    }
    if (dir.y < -0.02) {
      const tGround = -this.eye.y / dir.y
      if (tGround > 1 && tGround < maxDist) {
        return this.eye.clone().addScaledVector(dir, tGround)
      }
    }
    return this.eye.clone().addScaledVector(dir, 36)
  }

  /**
   * Launch a fast rocket-propelled Nova Strike Drone to the designated spot
   * (either fired directly from player OR diving from orbit/above depending on delivery mode).
   * Nova is NEVER thrown as a hand grenade.
   */
  launchNovaDrone(
    explicitTarget?: Vec,
    explicitDelivery?: ResolvedNovaDelivery,
    explicitRadius?: number,
  ): boolean {
    return this.launchTacticalDrone('nova', explicitTarget, explicitDelivery, explicitRadius)
  }

  /**
   * Launch a fast rocket-propelled HE Strike Drone to the designated spot
   * (either fired directly from player as M-99R HE Rocket-Drone OR diving from orbit/above as M-99S HE Strike Drone).
   */
  launchHeDrone(
    explicitTarget?: Vec,
    explicitDelivery?: ResolvedNovaDelivery,
    explicitRadius?: number,
  ): boolean {
    const delivery: ResolvedNovaDelivery =
      explicitDelivery ?? (this.selectedGrenade === 'he_strike' ? 'orbit' : 'player')
    const kind: 'he_rocket' | 'he_strike' = delivery === 'orbit' ? 'he_strike' : 'he_rocket'
    return this.launchTacticalDrone(kind, explicitTarget, delivery, explicitRadius)
  }

  private launchTacticalDrone(
    kind: 'nova' | 'he_rocket' | 'he_strike',
    explicitTarget?: Vec,
    explicitDelivery?: ResolvedNovaDelivery,
    explicitRadius?: number,
  ): boolean {
    const count = this.remainingGrenades(kind)
    if (count <= 0) return false
    const payload: TacticalDronePayload = kind === 'nova' ? 'nova' : 'he'
    const visual = this.fx.acquireNovaDrone(payload)
    if (!visual) return false

    if (Number.isFinite(count)) {
      this.grenadeInventory[kind] = Math.max(0, count - 1)
    }

    const delivery: ResolvedNovaDelivery = explicitDelivery ?? this.resolvedDroneDelivery(kind)
    const targetPos = explicitTarget ? explicitTarget.clone() : this.resolveNovaTargetPoint()
    const radius = explicitRadius ?? this.effectiveGrenadeRadius(kind)
    const startPos = new V()
    let releaseDelay = 0
    let flightDur = 0.45
    let loftHeight = 0

    if (delivery === 'player') {
      this.computeNovaShoulderOrigin(startPos)
      const dist = Math.max(1.0, startPos.distanceTo(targetPos))
      // Fast rocket-drone speed (~58-82 m/s): crisp, snappy, rocket-like!
      flightDur = Math.max(0.18, Math.min(0.88, dist / 60))
      releaseDelay = 0
      // Check overhead clearance so indoor corridors/ceilings never block our slight launch loft!
      const ceilHit = this.rayEnvironment(startPos, up, 4.0)
      const maxLoft = ceilHit ? Math.max(0, Math.min(0.65, ceilHit.timeOfImpact - 0.55)) : 1.75
      loftHeight = Math.min(maxLoft, dist * 0.055)
    } else {
      // High-altitude orbital / remote-base strike drone plunging steeply from above onto the designated spot!
      const crossYaw = this.yaw + Math.PI * 0.36
      const offX = -Math.sin(crossYaw) * 18
      const offZ = -Math.cos(crossYaw) * 18
      startPos.set(targetPos.x + offX, targetPos.y + 112, targetPos.z + offZ)
      releaseDelay = 0.14
      flightDur = 0.68
      loftHeight = 0
    }

    visual.beaconGroup.position.set(targetPos.x, Math.max(0.03, targetPos.y), targetPos.z)
    visual.beaconRing.scale.setScalar(Math.max(1.2, Math.min(radius, 5.5)))
    visual.beaconGroup.visible = true
    visual.root.position.copy(startPos)
    visual.root.lookAt(targetPos)
    visual.root.visible = releaseDelay <= 0

    const drone: ActiveNovaDrone = {
      visual,
      payload,
      delivery,
      startPos,
      targetPos,
      pos: startPos.clone(),
      previous: startPos.clone(),
      elapsed: 0,
      releaseDelay,
      flightDur,
      loftHeight,
      radius,
      trailAccum: 0,
      launched: releaseDelay <= 0,
    }
    this.novaDrones.push(drone)
    this.grenadesThrown++
    if (payload === 'nova') this.novaDronesLaunched++
    else this.heDronesLaunched++
    this.grenadeThrowKind = kind
    this.grenadeThrowAnim = 0.36
    this.grenadeCooldown = 0.34

    if (delivery === 'player') {
      const flashHex = payload === 'he' ? 0xff9628 : 0x8efaff
      const sparkHex = payload === 'he' ? 0xffb84c : 0x9cf8ff
      this.fx.flashLight(startPos, flashHex, 10, 10, 0.1)
      this.fx.burst(startPos, sparkHex, 10, 6.5)
      this.fx.audio.novaDroneLaunch(startPos, 'player', false)
    } else if (payload === 'he') {
      this.fx.audio.heDroneLock()
    } else {
      this.fx.audio.airstrikeLock(true, false)
    }
    return true
  }

  /** Step active tactical Strike Drones (fast player rocket-drone OR orbital plunge -> Nova vaporization OR HE demolition!) */
  private updateNovaDrones(worldDt: number) {
    if (!this.novaDrones.length || worldDt <= 0) return
    // Snapshot array because triggerNovaVaporization() may vaporize & splice sibling drones mid-tick
    const snap = this._stepNovaDrones
    snap.length = this.novaDrones.length
    for (let k = 0; k < this.novaDrones.length; k++) snap[k] = this.novaDrones[k]
    try {
      for (let i = snap.length - 1; i >= 0; i--) {
        const dr = snap[i]
        if (!this.novaDrones.includes(dr)) continue
        dr.elapsed += worldDt

        // Pulse target designation lock beacon until impact
        const pulse = 0.65 + 0.35 * Math.sin(this.worldTime * 22)
        dr.visual.beaconMat.opacity = 0.48 * pulse
        dr.visual.beaconRing.scale.setScalar(
          Math.max(1.2, Math.min(dr.radius, 5.5)) * (0.94 + 0.08 * Math.sin(this.worldTime * 14)),
        )

        if (!dr.launched) {
          if (dr.elapsed < dr.releaseDelay) continue
          dr.launched = true
          dr.visual.root.visible = true
          this.fx.audio.novaDroneLaunch(dr.targetPos, dr.delivery, false)
        }

        const flightT = dr.elapsed - dr.releaseDelay
        const u = Math.min(1, flightT / Math.max(0.08, dr.flightDur))
        dr.previous.copy(dr.pos)

        // Accelerating rocket flight curve
        const ease = dr.delivery === 'orbit' ? 0.2 * u + 0.8 * u * u : 0.36 * u + 0.64 * u * u
        const loft = dr.loftHeight > 0 ? Math.sin(u * Math.PI) * dr.loftHeight * (1 - 0.45 * u) : 0
        dr.pos.set(
          T.MathUtils.lerp(dr.startPos.x, dr.targetPos.x, ease),
          T.MathUtils.lerp(dr.startPos.y, dr.targetPos.y, ease) + loft,
          T.MathUtils.lerp(dr.startPos.z, dr.targetPos.z, ease),
        )

        // Check solid obstacle interception along the fast flight step (e.g. indoor ceiling for forced orbit, or wall in path)
        let impactPoint: Vec | null = null
        const stepVec = this._projDir.copy(dr.pos).sub(dr.previous)
        const stepLen = stepVec.length()
        if (stepLen > 1e-4 && u < 0.96 && (dr.delivery === 'orbit' || flightT > 0.045)) {
          stepVec.divideScalar(stepLen)
          const hit = this.rayEnvironment(dr.previous, stepVec, stepLen)
          if (hit && hit.timeOfImpact <= stepLen) {
            impactPoint = dr.previous.clone().addScaledVector(stepVec, hit.timeOfImpact)
          }
        }

        if (!impactPoint && u >= 1) {
          impactPoint = dr.targetPos.clone()
        }

        if (impactPoint) {
          this.fx.releaseNovaDrone(dr.visual)
          const curIdx = this.novaDrones.indexOf(dr)
          if (curIdx !== -1) this.novaDrones.splice(curIdx, 1)
          if (dr.payload === 'he') {
            this.detonateHeGrenade(impactPoint, dr.radius, false)
          } else {
            this.triggerNovaVaporization(impactPoint, dr.radius, {
              mega: false,
              fromPlayer: true,
              fromAirstrike: false,
              craterBase: false,
            })
          }
          this.notifyMissionVipOfBlast(impactPoint, Math.max(10.5, dr.radius + 4.5))
          continue
        }

        // Align drone nose along flight velocity & animate rocket thruster plume + contrail
        dr.visual.root.position.copy(dr.pos)
        if (stepLen > 1e-5) {
          dr.visual.root.lookAt(this._projTrail.copy(dr.pos).add(stepVec))
        }
        dr.visual.plume.scale.set(1, 1, 0.8 + 0.42 * Math.sin(this.worldTime * 84 + i * 1.9))
        dr.trailAccum += worldDt
        if (dr.trailAccum >= 0.014) {
          dr.trailAccum = 0
          const isHe = dr.payload === 'he'
          this.fx.line(
            dr.previous,
            dr.pos,
            isHe ? 0xff9a34 : 0x8efaff,
            dr.delivery === 'orbit' ? 0.055 : 0.036,
            0.22,
          )
          this.fx.smoke(dr.pos.clone(), new V(0, 0.45, 0), {
            color: isHe
              ? dr.delivery === 'orbit'
                ? 0xffbe74
                : 0xdccfc4
              : dr.delivery === 'orbit'
                ? 0xc2f6ff
                : 0xdbe9f2,
            size: dr.delivery === 'orbit' ? 0.42 : 0.28,
            grow: 1.05,
            life: 0.45,
            opacity: 0.46,
            drag: 1.8,
            rise: 0.25,
          })
        }
      }
    } finally {
      snap.length = 0
    }
  }

  /**
   * Single-source-of-truth grenade ballistic & bounce step shared identically by:
   * - Live thrown grenades (`updateGrenades`)
   * - Player super-soldier trajectory preview (`updateGrenadePreview`) -> exact centimeter landing parity!
   * - Enemy AI throw safety simulation (`planSafeGrenadeThrow`)
   * Uses clean normal/tangential bounce decomposition: crisp wall bank-shots vs controlled floor settle.
   */
  private stepGrenadePhysics(
    pos: Vec,
    vel: Vec,
    spec: GrenadeSpec,
    dt: number,
    onBounce?: (normal: Vec, impactSpeed: number) => void,
  ): boolean {
    if (dt <= 0) return false
    vel.y -= this.settings.gravity * dt
    const speed = vel.length()
    const stepLen = speed * dt
    let bounced = false
    if (stepLen > 1e-5) {
      const stepDir = this._arcDir.copy(vel).divideScalar(speed)
      const hit = this.rayEnvironment(pos, stepDir, stepLen + 0.08)
      if (hit) {
        const n = this._grBounceNorm.set(hit.normal.x, hit.normal.y, hit.normal.z)
        pos.addScaledVector(stepDir, Math.max(0, hit.timeOfImpact - 0.08))
        const vn = vel.dot(n)
        if (vn < 0) {
          const isFloor = n.y >= 0.55
          const rest = isFloor ? (spec.floorRestitution ?? spec.restitution) : spec.restitution
          const fric = isFloor ? (spec.floorFriction ?? spec.friction) : spec.friction
          const impactSpeed = -vn
          const vnOut = impactSpeed > 0.85 ? impactSpeed * rest : 0
          // Tangential component = vel - n * vn
          this._grBounceTan.copy(vel).addScaledVector(n, impactSpeed).multiplyScalar(fric)
          vel.copy(this._grBounceTan).addScaledVector(n, vnOut)
          if (isFloor && vnOut === 0 && vel.lengthSq() < 0.09) {
            vel.setScalar(0)
          }
          onBounce?.(n, impactSpeed)
          bounced = true
        }
      } else {
        pos.addScaledVector(vel, dt)
      }
    }
    if (pos.y < -9.5) {
      pos.y = -9.5
      const rest = spec.floorRestitution ?? spec.restitution
      const fric = spec.floorFriction ?? spec.friction
      const impactSpeed = vel.y < 0 ? -vel.y : 0
      if (impactSpeed > 0.85) {
        vel.y = impactSpeed * rest
      } else {
        vel.y = 0
      }
      vel.x *= fric
      vel.z *= fric
      if (vel.y === 0 && vel.lengthSq() < 0.09) vel.setScalar(0)
      if (impactSpeed > 0) onBounce?.(up, impactSpeed)
      bounced = true
    }
    return bounced
  }

  private computePlayerThrowState(kind: GrenadeKind, outOrigin: Vec, outVel: Vec) {
    const spec = grenadeSpec(kind)
    const rightX = Math.cos(this.yaw)
    const rightZ = -Math.sin(this.yaw)
    const aimDir = this._throwAimDir.copy(this.aimDirection())

    // Compute hand release origin & wall-clamp identically for BOTH preview and live throw!
    outOrigin
      .copy(this.eye)
      .addScaledVector(aimDir, 0.56)
      .add(new V(-rightX * 0.12, -0.08, -rightZ * 0.12))
    const toHand = this._arcDir.copy(outOrigin).sub(this.eye)
    const handDist = toHand.length()
    if (handDist > 1e-4) {
      toHand.divideScalar(handDist)
      const wallHit = this.rayEnvironment(this.eye, toHand, handDist + 0.14)
      if (wallHit) {
        outOrigin.copy(this.eye).addScaledVector(toHand, Math.max(0.18, wallHit.timeOfImpact - 0.14))
      }
    }

    // Super-soldier crosshair convergence: eliminate left-hand lateral/vertical parallax drift so throws
    // thread straight through windows, doorways, and distant sightlines dead-center on crosshair!
    const aimHit = this.rayEnvironment(this.eye, aimDir, 120)
    const convDist = aimHit ? Math.max(3.5, aimHit.timeOfImpact) : 45
    this._throwConvPt.copy(this.eye).addScaledVector(aimDir, convDist)
    const launchDir = this._arcDir.copy(this._throwConvPt).sub(outOrigin)
    const launchLen = launchDir.length()
    if (launchLen > 1e-4) launchDir.divideScalar(launchLen)
    else launchDir.copy(aimDir)

    // Super-soldier throw power scaled cleanly by archetype strength (Vanguard 1.00x, Juggernaut 1.12x)
    const archThrowMult = 1 + (this.archetype.throwForce - 28) * 0.01
    outVel.copy(launchDir).multiplyScalar(spec.throwSpeed * archThrowMult)

    // Pitch-responsive loft: full natural arc when throwing level/high; tapers smoothly when throwing steep downward or straight up
    const downTaper = Math.max(0, Math.min(1, (launchDir.y + 0.55) / 0.65))
    const upTaper = Math.max(0, 1 - Math.max(0, launchDir.y - 0.75) * 3)
    outVel.y += spec.throwLoft * downTaper * upTaper

    // Super-soldier strafe stabilization: inherit forward sprint/dash boost while cancelling sideways strafe drift!
    const hLen = Math.hypot(launchDir.x, launchDir.z)
    if (hLen > 1e-4) {
      const fx = launchDir.x / hLen
      const fz = launchDir.z / hLen
      const fwdSpeed = Math.max(0, this.velocity.x * fx + this.velocity.z * fz)
      outVel.x += fx * fwdSpeed * 0.25
      outVel.z += fz * fwdSpeed * 0.25
    }
    if (this.velocity.y > 0) {
      outVel.y += this.velocity.y * 0.15
    }
  }

  /** Throw the active (or specified) player grenade with remaining fuse (Nova & HE drones route to fast drone launch!). */
  throwPlayerGrenade(explicitKind?: GrenadeKind, explicitFuse?: number): boolean {
    const kind = explicitKind ?? this.selectedGrenade
    if (kind === 'nova') {
      return this.launchNovaDrone()
    }
    if (kind === 'he_rocket') {
      return this.launchHeDrone(undefined, 'player')
    }
    if (kind === 'he_strike') {
      return this.launchHeDrone(undefined, 'orbit')
    }
    const count = this.remainingGrenades(kind)
    if (count <= 0) return false
    const spec = grenadeSpec(kind)
    const visual = this.fx.acquireGrenade(kind)
    if (!visual) return false

    if (Number.isFinite(count)) {
      this.grenadeInventory[kind] = Math.max(0, count - 1)
    }

    const origin = new V()
    const vel = new V()
    this.computePlayerThrowState(kind, origin, vel)

    const fuse = Math.max(0.05, explicitFuse ?? spec.fuse)
    // Snapshot exact predicted landing & arc path for telemetry & [F3] ballistics debug overlay
    const simPos = this._arcPos.copy(origin)
    const simVel = this._arcVel.copy(vel)
    const predictedPath: Vec[] = [simPos.clone()]
    let simTime = 0
    let simTicks = 0
    while (simTime < fuse && simTicks < 170) {
      const dtStep = Math.min(step, fuse - simTime)
      simTime += dtStep
      simTicks++
      this.stepGrenadePhysics(simPos, simVel, spec, dtStep)
      if (simTicks % 3 === 0 || simTime >= fuse || simVel.lengthSq() < 1e-6) {
        predictedPath.push(simPos.clone())
      }
      if (simVel.lengthSq() < 1e-6) break
    }
    const predictedLanding = simPos.clone()

    visual.root.position.copy(origin)
    this.grenades.push({
      visual,
      pos: origin.clone(),
      previous: origin.clone(),
      vel,
      rot: new V(10 + this.rand() * 5, (this.rand() - 0.5) * 8, 7 + this.rand() * 4),
      fuse,
      maxFuse: spec.fuse,
      beepTimer: fuse < 0.8 ? 0.14 : 0.32,
      owner: this.player,
      kind,
      fromPlayer: true,
      blastRadius: this.effectiveGrenadeRadius(kind),
      predictedLanding,
      throwOrigin: this.eye.clone(),
      predictedPath,
    })

    this.grenadesThrown++
    this.grenadeThrowKind = kind
    this.grenadeThrowAnim = 0.36
    this.grenadeCooldown = 0.34
    this.fx.audio.grenadeRelease(origin)
    this.fx.grenadeBeep(fuse < 0.72, origin)
    return true
  }

  private updateGrenadePrime(worldDt: number) {
    const prime = this.grenadePrime
    if (!prime) {
      this.fx.hideGrenadePreview()
      return
    }

    // Released G -> throw grenade (Frag/HE) OR launch fast Strike Drone (Nova / HE Rocket / HE Strike) at designated spot!
    if (!this.keys.has('KeyG')) {
      const pKind = prime.kind
      const pFuse = prime.fuse
      this.grenadePrime = null
      this.fx.hideGrenadePreview()
      if (pKind === 'nova') {
        this.launchNovaDrone()
      } else if (pKind === 'he_rocket') {
        this.launchHeDrone(undefined, 'player')
      } else if (pKind === 'he_strike') {
        this.launchHeDrone(undefined, 'orbit')
      } else {
        this.throwPlayerGrenade(pKind, pFuse)
      }
      return
    }

    // Step aim hold timer cleanly
    prime.holdTime += step

    // Drone-delivered ordnance (M-1000 Nova, M-99R HE Rocket-Drone, M-99S HE Strike Drone):
    // Spot Designation + Drone Flight Preview (NEVER hand-thrown or cooked in hand!)
    if (isDroneGrenade(prime.kind)) {
      prime.cooking = false
      prime.fuse = prime.maxFuse
      const targetPt = this.resolveNovaTargetPoint()
      const delivery = this.resolvedDroneDelivery(prime.kind)
      const rad = this.effectiveGrenadeRadius(prime.kind)
      const playerDist = targetPt.distanceTo(this.eye)
      const dangerClose = prime.kind === 'nova' ? playerDist <= rad + 0.5 : playerDist <= rad * 1.15
      this.grenadePreviewLanding.copy(targetPt)
      this.grenadePreviewRange = Math.hypot(targetPt.x - this.eye.x, targetPt.z - this.eye.z)

      const pathStart = new V()
      let loft = 0
      if (delivery === 'player') {
        this.computeNovaShoulderOrigin(pathStart)
        const dist = pathStart.distanceTo(targetPt)
        const ceilHit = this.rayEnvironment(pathStart, up, 4.0)
        const maxLoft = ceilHit ? Math.max(0, Math.min(0.65, ceilHit.timeOfImpact - 0.55)) : 1.75
        loft = Math.min(maxLoft, dist * 0.055)
      } else {
        const crossYaw = this.yaw + Math.PI * 0.36
        pathStart.set(
          targetPt.x - Math.sin(crossYaw) * 5.2,
          targetPt.y + 32,
          targetPt.z - Math.cos(crossYaw) * 5.2,
        )
      }

      const steps = 18
      for (let s = 0; s < steps; s++) {
        const u = s / (steps - 1)
        const p = this._arcPoints[s]
        p.set(
          T.MathUtils.lerp(pathStart.x, targetPt.x, u),
          T.MathUtils.lerp(pathStart.y, targetPt.y, u) +
            (loft > 0 ? Math.sin(u * Math.PI) * loft * (1 - 0.45 * u) : 0),
          T.MathUtils.lerp(pathStart.z, targetPt.z, u),
        )
      }

      // Laser origin from left-hand handheld tactical designator aperture
      const laserOrigin = new V(-0.21, -0.15, -0.58).applyQuaternion(this.camera.quaternion).add(this.eye)
      this.fx.updateGrenadePreview(
        this._arcPoints.slice(0, steps),
        targetPt,
        rad,
        prime.kind,
        dangerClose,
        1,
        this.time,
        false,
        laserOrigin,
      )
      return
    }

    // Frag / HE: only burn fuse & emit warning beeps while actively cooking!
    if (prime.cooking) {
      prime.cookTime += worldDt
      prime.fuse -= worldDt
      const urgent = prime.fuse < 0.78
      prime.beepTimer -= worldDt
      if (prime.beepTimer <= 0) {
        prime.beepTimer = urgent ? 0.15 : 0.42
        this.fx.grenadeBeep(urgent, this.eye)
      }

      // Overcooked in hand -> detonates right at the player's left hand!
      if (prime.fuse <= 0) {
        const kind = prime.kind
        const count = this.remainingGrenades(kind)
        if (Number.isFinite(count)) {
          this.grenadeInventory[kind] = Math.max(0, count - 1)
        }
        this.grenadePrime = null
        this.fx.hideGrenadePreview()
        this.grenadesThrown++
        this.grenadeCooldown = 0.4
        const handOrigin = new V()
        const dummyVel = new V()
        this.computePlayerThrowState(kind, handOrigin, dummyVel)
        this.detonateAtPoint(handOrigin, kind, true, this.effectiveGrenadeRadius(kind), false)
        return
      }
    } else {
      prime.fuse = prime.maxFuse
    }

    // Simulate EXACT 1/60s ballistic preview arc & landing blast ring across the full remaining fuse!
    this.computePlayerThrowState(prime.kind, this._arcPos, this._arcVel)
    const spec = grenadeSpec(prime.kind)
    let simTime = 0
    let simCount = 0
    const maxSim = this._arcSimBuf.length
    this._arcSimBuf[simCount++].copy(this._arcPos)
    while (simTime < prime.fuse && simCount < maxSim) {
      const dtStep = Math.min(step, prime.fuse - simTime)
      simTime += dtStep
      this.stepGrenadePhysics(this._arcPos, this._arcVel, spec, dtStep)
      this._arcSimBuf[simCount++].copy(this._arcPos)
      // Once completely settled at rest on a floor, detonation point stays exact for the remainder of the fuse
      if (this._arcVel.lengthSq() < 1e-6) break
    }
    this._arcLanding.copy(this._arcPos)
    this.grenadePreviewLanding.copy(this._arcLanding)
    this.grenadePreviewRange = Math.hypot(this._arcLanding.x - this.eye.x, this._arcLanding.z - this.eye.z)

    // Resample full simulated path smoothly into up to 48 visual arc beads spanning hand -> exact landing ring
    const maxBeads = this._arcPoints.length
    const beadCount = Math.min(maxBeads, simCount)
    for (let i = 0; i < beadCount; i++) {
      const srcIdx = beadCount > 1 ? Math.round((i * (simCount - 1)) / (beadCount - 1)) : 0
      this._arcPoints[i].copy(this._arcSimBuf[srcIdx])
    }

    const rad = this.effectiveGrenadeRadius(prime.kind)
    const playerDist = this._arcLanding.distanceTo(this.eye)
    const dangerClose = prime.kind === 'he' ? playerDist <= rad * 1.15 : playerDist <= 4.5
    this.fx.updateGrenadePreview(
      this._arcPoints.slice(0, beadCount),
      this._arcLanding,
      rad,
      prime.kind,
      dangerClose,
      Math.max(0, prime.fuse / prime.maxFuse),
      this.time,
      prime.cooking,
    )
  }

  private spawnBolter(muzzle: Vec, dir: Vec) {
    const visual = this.fx.acquireBolter()
    if (!visual) {
      // Fallback immediate trace if 16 micro-rockets are already airborne
      const envHit = this.rayEnvironment(this.eye, dir, 110)
      const pt = this.eye.clone().addScaledVector(dir, envHit ? envHit.timeOfImpact : 110)
      this.detonateBolter(
        null,
        pt,
        envHit ? vec(envHit.normal) : dir.clone().negate(),
        dir,
        undefined,
        null,
        envHit?.collider,
      )
      return
    }
    // Start aligned along camera eye ray slightly forward so hip/ADS shots hit dead-on crosshair!
    const start = this.eye.clone().addScaledVector(dir, 0.55)
    visual.root.position.copy(start)
    visual.root.lookAt(this._projTrail.copy(start).add(dir))
    this.fx.line(muzzle, start, 0xffaa38, 0.022, 0.08)
    this.bolters.push({
      visual,
      pos: start.clone(),
      previous: start.clone(),
      dir: dir.clone(),
      speed: 88,
      maxSpeed: 124,
      accel: 165,
      life: 2.2,
      smokeAccum: 0,
    })
  }

  private detonateBolter(
    bl: PlayerBolter | null,
    impactPt: Vec,
    impactNormal: Vec,
    dir: Vec,
    directTarget: AnatomicalTarget | undefined,
    directHit: ReturnType<typeof raycastAnatomy>,
    envCollider?: R.Collider,
  ) {
    if (bl) {
      const idx = this.bolters.indexOf(bl)
      if (idx === -1) return
      this.bolters.splice(idx, 1)
      this.fx.releaseBolter(bl.visual)
    }

    this.fx.bolterExplode(impactPt, impactNormal)
    this.emitMissionNoise(impactPt, 48, true)

    const playerDist = impactPt.distanceTo(this.eye)
    if (playerDist < 16) {
      const closeness = 1 - playerDist / 16
      this.blastFlash = Math.max(this.blastFlash, closeness * 0.68)
      this.lensDust = Math.min(1, Math.max(this.lensDust, closeness * 0.48))
      this.triggerJuice(0.022, Math.max(0.24, closeness * 0.72))
    }
    if (playerDist < 2.1 && !this.settings.god) {
      const falloff = 1 - playerDist / 2.1
      this.hurtPlayer(Math.round(10 + falloff * 24), impactPt, true)
    }

    const goreIntensity = 2.05 * this.archetype.goreScale * this.settings.gore

    // Direct target localized mass-reactive detonation: blows apart whatever section it struck!
    // Even limb hits blow off the limb AND tear fatally into the adjacent torso/vitals!
    if (directTarget && directHit) {
      if (directTarget.anatomy.frozen) {
        this.shatterFrozenTarget(directTarget, impactPt, dir, true)
      } else if (directTarget.anatomy.alive && 'body' in directTarget) {
        const z = directHit.zone
        const isLimb = z === 'armR' || z === 'armL' || z === 'legR' || z === 'legL'
        if (isLimb) {
          if (!directTarget.anatomy.severed[z]) {
            this.severLimb(directTarget, z, dir, 13.0, goreIntensity, false, 'bolter')
          }
          // Localized explosive shockwave tears directly from the blown limb into vitals -> FATAL!
          const torsoPt = new V(
            directTarget.body.translation().x,
            directTarget.body.translation().y + 0.16,
            directTarget.body.translation().z,
          )
          this.applyAnatomicalHit(directTarget, 'vitals', torsoPt, dir, impactNormal, new V(0, 0.24, 0.14), {
            limbDamage: 195,
            limbDismember: 'instant',
            headTrauma: 'intact',
            chestRupture: true,
            armorPen: 2.6,
            helmetDamage: 150,
            torsoDamage: 120,
            stagger: 0.9,
            impulse: 13.0,
            gorePower: 2.15,
            gibScale: 1.4,
            exitSplatter: true,
            impactStyle: 'blast',
            blastOrigin: impactPt,
            weaponKind: 'bolter',
          })
          this.setHitFeedback('BOLTER · LIMB BLAST FATAL', true, false, 'critical')
        } else {
          // Head, vitals, or outer torso direct hit: obliterates section fatally!
          const lethalZone: HitZone = z === 'head' ? 'head' : 'vitals'
          this.applyAnatomicalHit(
            directTarget,
            lethalZone,
            impactPt,
            dir,
            impactNormal,
            directHit.localPoint,
            {
              limbDamage: 195,
              limbDismember: 'instant',
              headTrauma: 'pop',
              chestRupture: true,
              armorPen: 2.6,
              helmetDamage: 165,
              torsoDamage: 125,
              stagger: 0.9,
              impulse: 13.5,
              gorePower: 2.2,
              gibScale: 1.45,
              exitSplatter: true,
              impactStyle: 'blast',
              blastOrigin: impactPt,
              weaponKind: 'bolter',
              hitSubPart: directHit.subPart,
              hitPartObj: directHit.partObj,
            },
          )
          this.setHitFeedback(
            lethalZone === 'head' ? 'BOLTER · HEAD OBLITERATED' : 'BOLTER · SECTION OBLITERATED',
            true,
            false,
            'critical',
          )
        }
      } else {
        // Regular dead ragdoll: obliterate struck section & fling violently
        this.applyAnatomicalHit(
          directTarget,
          directHit.zone,
          impactPt,
          dir,
          impactNormal,
          directHit.localPoint,
          {
            limbDamage: 195,
            limbDismember: 'instant',
            headTrauma: 'pop',
            chestRupture: true,
            armorPen: 2.6,
            torsoDamage: 120,
            stagger: 0.8,
            impulse: 14.0,
            gorePower: 2.0,
            gibScale: 1.35,
            impactStyle: 'blast',
            blastOrigin: impactPt,
            weaponKind: 'bolter',
            hitSubPart: directHit.subPart,
            hitPartObj: directHit.partObj,
          },
        )
      }
    } else if (envCollider && envCollider.isValid() && envCollider.isEnabled()) {
      const body = envCollider.parent()
      if (body?.isDynamic() && body.isEnabled()) {
        body.applyImpulseAtPoint(dir.clone().multiplyScalar(88), impactPt, true)
      }
      this.applyEnvironmentImpact(impactPt, impactNormal, dir, envCollider, 'bolter', {
        power: 1.85,
        playAudio: false,
      })
    }

    // Tight localized splash blast: demolish barriers/glass, blast crates & fuel barrels, shatter nearby ice statues!
    this.blastFrozenStatues(impactPt, 2.35, 'bolter', true)
    const dHits = this.destructibles.applyBlast(impactPt, 2.4, 'bolter')
    this.handleBlastDestructibles(dHits, impactPt, false)
    this.damageStrongholdBlast(impactPt, 2.8, 'bolter')

    for (const p of this.props) {
      if (p.destroyed || p.streamDisabled) continue
      const pPos = vec(p.body.translation())
      const d = pPos.clone().sub(impactPt)
      const dist = d.length()
      if (dist > 3.6 || dist < 1e-4) continue
      const falloff = 1 - dist / 3.6
      const dirToProp = d.clone().divideScalar(dist)
      if (dist < 2.45) {
        const hitPt = pPos.clone().addScaledVector(dirToProp, -(p.isBarrel ? 0.37 : 0.6))
        this.applyEnvironmentImpact(
          hitPt,
          dirToProp.clone().negate(),
          dirToProp,
          p.body.collider(0),
          'bolter',
          {
            power: Math.max(0.7, falloff * 1.45),
            playAudio: false,
            reducedParticles: true,
          },
        )
        if (p.destroyed) continue
      }
      d.divideScalar(dist)
      d.y += 0.45
      p.body.applyImpulse(d.normalize().multiplyScalar(14 * falloff * p.body.mass()), true)
    }

    for (const c of this.corpses) {
      c.ragdoll?.applyBlastImpulse(impactPt, 4.2, 13)
      c.bisectRagdoll?.applyBlastImpulse(impactPt, 4.2, 13)
    }

    // Secondary splash on adjacent living soldiers (tight 2.35m radius!)
    const bolterBotCount = this.bots.length
    for (let bi = 0; bi < bolterBotCount; bi++) {
      const b = this.bots[bi]
      if (b === directTarget || b.ai.extracted) continue
      if (!b.anatomy.alive) {
        b.ragdoll?.applyBlastImpulse(impactPt, 4.2, 13)
        b.bisectRagdoll?.applyBlastImpulse(impactPt, 4.2, 13)
        continue
      }
      const bPos = vec(b.body.translation())
      const d = bPos.clone().sub(impactPt)
      const dist = d.length()
      if (dist > 2.35) continue
      const unit = dist > 1e-4 ? d.divideScalar(dist) : new V(0, 1, 0)
      this.syncBotPose(b, bPos, true)
      const inner = dist < 1.2
      const intactLimbs: LimbZone[] = (['armR', 'armL', 'legR', 'legL'] as LimbZone[]).filter(
        (lz) => !b.anatomy.severed[lz],
      )
      const zone: HitZone = inner
        ? 'vitals'
        : intactLimbs.length
          ? intactLimbs[Math.floor(this.rand() * intactLimbs.length)]
          : 'torso'
      this.applyAnatomicalHit(b, zone, bPos, unit, unit.clone().negate(), new V(0, 0.2, 0.14), {
        limbDamage: inner ? 155 : 62,
        limbDismember: inner ? 'instant' : 'sustained',
        headTrauma: inner ? 'pop' : 'intact',
        chestRupture: inner,
        armorPen: inner ? 2.1 : 1.0,
        helmetDamage: inner ? 130 : 42,
        torsoDamage: inner ? 95 : 42,
        stagger: 0.78,
        impulse: (1 - dist / 2.6) * 12,
        gorePower: inner ? 1.8 : 1.05,
        gibScale: inner ? 1.1 : 0.4,
        exitSplatter: inner,
        impactStyle: 'blast',
        blastOrigin: impactPt,
        weaponKind: 'bolter',
      })
    }
  }

  private updateBolters(worldDt: number) {
    if (!this.bolters.length || worldDt <= 0) return
    const targets = this.collectTargets()
    const snap = this._stepBolters
    snap.length = 0
    for (let i = 0; i < this.bolters.length; i++) snap.push(this.bolters[i])
    this.matrixSynced.clear()

    for (let i = snap.length - 1; i >= 0; i--) {
      const bl = snap[i]
      if (!this.bolters.includes(bl)) continue
      bl.previous.copy(bl.pos)
      bl.life -= worldDt
      if (bl.life <= 0) {
        this.detonateBolter(bl, bl.pos.clone(), bl.dir.clone().negate(), bl.dir, undefined, null)
        this.matrixSynced.clear()
        continue
      }

      bl.speed = Math.min(bl.maxSpeed, bl.speed + bl.accel * worldDt)
      const stepLen = bl.speed * worldDt
      const envHit = this.rayEnvironment(bl.pos, bl.dir, stepLen + 0.08)
      let bestDist = envHit ? envHit.timeOfImpact : stepLen + 0.08
      let hitTarget: AnatomicalTarget | undefined
      let hitZone: ReturnType<typeof raycastAnatomy> = null

      // Intercept mid-air enemy grenades & rockets!
      let hitGrenade: Grenade | undefined
      let hitRocket: Rocket | undefined
      for (const gr of this.grenades) {
        this._fireToBot.copy(gr.pos).sub(bl.pos)
        const proj = this._fireToBot.dot(bl.dir)
        if (proj < -0.1 || proj > bestDist) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq <= 0.34 * 0.34) {
          bestDist = Math.max(0.02, proj)
          hitGrenade = gr
          hitRocket = undefined
        }
      }
      for (const rk of this.rockets) {
        if (rk.deflected) continue
        this._fireToBot.copy(rk.pos).sub(bl.pos)
        const proj = this._fireToBot.dot(bl.dir)
        if (proj < -0.1 || proj > bestDist) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq <= 0.42 * 0.42) {
          bestDist = Math.max(0.02, proj)
          hitRocket = rk
          hitGrenade = undefined
        }
      }

      for (const t of targets) {
        if (!this.isTargetActive(t)) continue
        const alive = t.anatomy.alive && 'body' in t
        if (alive) this._fireToBot.copy(t.body.translation())
        else this._fireToBot.copy(t.corpsePos)
        this._fireToBot.sub(bl.pos)
        const proj = this._fireToBot.dot(bl.dir)
        const wideEnv = !alive || isDowned(t.anatomy)
        const pad = wideEnv ? 2.1 : 1.15
        if (proj < -pad || proj > bestDist + pad) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq > (wideEnv ? 4.2 : 1.75)) continue
        this.syncTargetForRaycast(t)
        const hit = raycastAnatomy(bl.pos, bl.dir, bestDist, t.model, t.anatomy, 0.05, 0.03, false, true)
        if (hit && hit.distance <= bestDist) {
          bestDist = hit.distance
          hitTarget = t
          hitZone = hit
          hitGrenade = undefined
          hitRocket = undefined
        }
      }

      if (hitRocket) {
        const pt = hitRocket.pos.clone()
        this.rocketsIntercepted++
        this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 24)
        this.detonateRocket(hitRocket, true)
        this.detonateBolter(bl, pt, bl.dir.clone().negate(), bl.dir, undefined, null)
        this.matrixSynced.clear()
        continue
      }
      if (hitGrenade) {
        const pt = hitGrenade.pos.clone()
        this.grenadesIntercepted++
        this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 20)
        this.detonateGrenade(hitGrenade, true)
        this.detonateBolter(bl, pt, bl.dir.clone().negate(), bl.dir, undefined, null)
        this.matrixSynced.clear()
        continue
      }
      if (hitTarget && hitZone) {
        this.detonateBolter(bl, hitZone.point.clone(), hitZone.normal.clone(), bl.dir, hitTarget, hitZone)
        this.matrixSynced.clear()
        continue
      }
      if (envHit) {
        const pt = bl.pos.clone().addScaledVector(bl.dir, Math.max(0, envHit.timeOfImpact - 0.03))
        this.detonateBolter(bl, pt, vec(envHit.normal), bl.dir, undefined, null, envHit.collider)
        this.matrixSynced.clear()
        continue
      }

      bl.pos.addScaledVector(bl.dir, stepLen)
      bl.visual.root.position.copy(bl.pos)
      bl.visual.root.lookAt(this._projTrail.copy(bl.pos).add(bl.dir))
      const flick = 0.85 + Math.sin(this.worldTime * 68 + i * 2.7) * 0.25
      bl.visual.plume.scale.set(flick, flick, 0.85 + flick * 0.45)
      bl.visual.halo.scale.setScalar(0.36 + flick * 0.16)
      this.fx.line(bl.previous, bl.pos, 0xff8a24, 0.026, 0.16)

      bl.smokeAccum += worldDt
      if (bl.smokeAccum >= 0.022) {
        bl.smokeAccum = 0
        this._ammoScratchA.copy(bl.pos).addScaledVector(bl.dir, -0.18)
        this._ammoScratchB.set(
          -bl.dir.x * 1.8 + (this.rand() - 0.5) * 0.5,
          -bl.dir.y * 1.8 + 0.25 + this.rand() * 0.35,
          -bl.dir.z * 1.8 + (this.rand() - 0.5) * 0.5,
        )
        this.fx.smoke(this._ammoScratchA, this._ammoScratchB, {
          color: 0xd6c8b6,
          size: 0.18 + this.rand() * 0.08,
          grow: 0.85,
          life: 0.48 + this.rand() * 0.22,
          opacity: 0.42,
          drag: 2.5,
          rise: 0.35,
        })
      }
    }
    snap.length = 0
    this._targets.length = 0
    this.matrixSynced.clear()
  }

  // ============================================================================
  // M-77 SAWBLADE: SPINNING DISC LAUNCH, 3x RICOCHET, LASER PREVIEW & EXACT-PLANE BISECTION
  // ============================================================================

  private computeSawPlaneNormal(dir: Vec, right: Vec, camUp: Vec, modeId: AmmoModeId): Vec {
    const n = new V()
    if (modeId === 'saw_vert') {
      n.copy(right)
    } else if (modeId === 'saw_diag') {
      n.copy(camUp).multiplyScalar(Math.SQRT1_2).addScaledVector(right, Math.SQRT1_2)
    } else {
      n.copy(camUp)
    }
    // Orthonormalize against flight direction
    n.addScaledVector(dir, -n.dot(dir))
    if (n.lengthSq() < 1e-6) n.set(0, 1, 0)
    else n.normalize()
    return n
  }

  private orientSawDiscVisual(d: PlayerSawDisc) {
    // Disc mesh lies flat in its local XZ plane (normal = local +Y)
    const up = d.planeNormal
    const fwd = d.dir
    const side = new V().crossVectors(up, fwd)
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
    else side.normalize()
    const orthoFwd = new V().crossVectors(side, up).normalize()
    const m = new T.Matrix4().makeBasis(side, up, orthoFwd)
    d.visual.root.quaternion.setFromRotationMatrix(m)
    d.visual.disc.rotation.y = d.spinAngle
  }

  private spawnSawDisc(muzzle: Vec, baseDir: Vec, right: Vec, camUp: Vec, gun: ResolvedFirearmSpec) {
    let visual = this.fx.acquireSawDisc()
    if (!visual && this.sawDiscs.length > 0) {
      const oldest = this.sawDiscs.shift()!
      this.fx.releaseSawDisc(oldest.visual)
      visual = this.fx.acquireSawDisc()
    }
    if (!visual) return
    const dir = baseDir.clone().normalize()
    const planeNormal = this.computeSawPlaneNormal(dir, right, camUp, gun.modeId)
    const start = this.eye.clone().addScaledVector(dir, 0.52)
    const disc: PlayerSawDisc = {
      visual,
      pos: start.clone(),
      previous: start.clone(),
      dir,
      planeNormal,
      speed: 48,
      life: 2.6,
      bouncesLeft: 3,
      spinAngle: 0,
      embedded: false,
      embedTimer: 0,
      sparkAccum: 0,
      colorHex: gun.opticColor,
      hitTargets: new Set<AnatomicalTarget>(),
    }
    visual.root.position.copy(start)
    this.orientSawDiscVisual(disc)
    this.fx.line(muzzle, start, gun.opticColor, 0.02, 0.09)
    this.sawDiscs.push(disc)
  }

  private copyRigPoseForBisection(src: SoldierRig, dst: SoldierRig, anatomy: AnatomyState) {
    dst.root.position.copy(src.root.position)
    dst.root.quaternion.copy(src.root.quaternion)
    dst.pelvis.position.copy(src.pelvis.position)
    dst.pelvis.quaternion.copy(src.pelvis.quaternion)
    dst.body.position.copy(src.body.position)
    dst.body.quaternion.copy(src.body.quaternion)
    dst.head.position.copy(src.head.position)
    dst.head.quaternion.copy(src.head.quaternion)
    for (let i = 0; i < 2; i++) {
      dst.arms[i].position.copy(src.arms[i].position)
      dst.arms[i].quaternion.copy(src.arms[i].quaternion)
      dst.forearms[i].position.copy(src.forearms[i].position)
      dst.forearms[i].quaternion.copy(src.forearms[i].quaternion)
      dst.legs[i].position.copy(src.legs[i].position)
      dst.legs[i].quaternion.copy(src.legs[i].quaternion)
      dst.shins[i].position.copy(src.shins[i].position)
      dst.shins[i].quaternion.copy(src.shins[i].quaternion)
    }
    dst.head.visible = anatomy.headIntact
    dst.headgear.visible = src.headgear.visible
    dst.headgearDamaged.visible = src.headgearDamaged.visible
    dst.plateIntact.visible = src.plateIntact.visible
    dst.plateDamaged.visible = src.plateDamaged.visible
    dst.plateBreached.visible = src.plateBreached.visible
    dst.torsoIntact.visible = src.torsoIntact.visible
    dst.torsoDamaged.visible = src.torsoDamaged.visible
    dst.torsoRuptured.visible = src.torsoRuptured.visible
    dst.arms[0].visible = !anatomy.severed.armR
    dst.arms[1].visible = !anatomy.severed.armL
    dst.legs[0].visible = !anatomy.severed.legR
    dst.legs[1].visible = !anatomy.severed.legL
    dst.weaponMount.visible = false
    dst.muzzleFlash.visible = false
    dst.vitalOverlay.head.visible = false
    dst.vitalOverlay.heart.visible = false
    dst.vitalOverlay.graceRing.visible = false
    dst.root.updateMatrixWorld(true)
  }

  /**
   * M-77 Sawblade Signature Kill: cleanly cuts a Super Soldier in half right along the disc's exact 3D impact plane!
   * Holds a dramatic 0.21s Bullet-Time slide beat where the severed half glides sideways along the glowing cut plane
   * while arterial mist erupts, before releasing BOTH severed halves as independent Rapier3D physics ragdolls!
   */
  private bisectBot(b: Bot, hitPoint: Vec, discDir: Vec, planeNormal: Vec, cutColorHex: number) {
    if (!b.anatomy.alive) return
    if (b.team === 'friendly' && !this.settings.friendlyFire) return
    const pos = vec(b.body.translation())
    this.syncBotPose(b, pos, true)
    b.model.root.updateMatrixWorld(true)

    b.anatomy.alive = false
    b.anatomy.bisected = true
    b.anatomy.deathWeapon = 'm77'
    b.anatomy.deathZone = 'vitals'
    b.anatomy.deathPoolMode = 'bleed'
    b.anatomy.bleedTrauma += 1.9
    b.thermalDeath = false
    b.corpseAge = 0
    b.corpseCleared = false
    b.hp = 0
    b.dead = b.team === 'friendly' || b.isReinforcement ? Infinity : Math.max(0, this.settings.respawnTime)
    b.burstLeft = 0
    b.muzzleTimer = 0
    b.ai.laserTime = 0
    b.ai.rocketWindup = 0
    b.ai.grenadeWindup = 0
    b.ai.qrfCallTimer = 0
    b.ai.fastRopeTimer = 0
    b.ai.coverId = -1
    b.ai.coverCrouch = 0
    b.model.muzzleFlash.visible = false
    b.model.vitalOverlay.head.visible = false
    b.model.vitalOverlay.heart.visible = false
    b.model.vitalOverlay.graceRing.visible = false

    b.collider.setEnabled(false)
    b.collider.setCollisionGroups(0)
    b.collider.setSolverGroups(0)
    b.body.setEnabled(false)
    b.corpsePos.copy(pos)
    b.corpseYaw = b.model.root.rotation.y
    b.corpseGroundY = Math.max(0.016, pos.y - 0.974)
    this.dropWeapon(b, discDir, 6.5)

    // Ensure consistent cut normal orientation (prefer +Y for horizontal/diagonal so Half A = upper sliding half!)
    const cutNorm = planeNormal.clone().normalize()
    if (cutNorm.y < -0.15) cutNorm.negate()
    const slideDir = discDir.clone().addScaledVector(cutNorm, -discDir.dot(cutNorm))
    if (slideDir.lengthSq() < 1e-4) slideDir.set(1, 0, 0)
    else slideDir.normalize()

    // Spawn twin rig in exact mid-action pose for the second severed half!
    const bisectRig = createSoldierTarget(b.role, b.slotIndex, b.team)
    this.copyRigPoseForBisection(b.model, bisectRig, b.anatomy)
    this.scene.add(bisectRig.root)

    const seamGlowU = { value: 1.0 }
    const seamRingMat = new T.MeshBasicMaterial({
      color: new T.Color(cutColorHex).multiplyScalar(3.4),
      transparent: true,
      opacity: 0.95,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })

    const halfA = applyBisectionHalf(b.model, hitPoint, cutNorm, 1, seamGlowU, seamRingMat)
    const halfB = applyBisectionHalf(bisectRig, hitPoint, cutNorm, -1, seamGlowU, seamRingMat)

    b.bisectRig = bisectRig
    b.bisectSeamMat = seamRingMat
    b.bisectSeamGlowU = seamGlowU
    b.bisectDelay = {
      elapsed: 0,
      duration: 0.21,
      released: false,
      slideDir,
      planeNormal: cutNorm,
      hitPoint: hitPoint.clone(),
      baseOriginA: b.model.root.position.clone(),
      halfABones: halfA.keptBones,
      halfASplit: halfA.splitBones,
      halfBBones: halfB.keptBones,
      halfBSplit: halfB.splitBones,
      baseVel: b.velocity.clone(),
      headgearOn: b.anatomy.headgearOn,
      floorY: b.corpseGroundY,
    }

    // Incandescent razor cut seam flash + massive arterial exit mist & gore spray!
    this.fx.sawBisectFlash(hitPoint, slideDir, cutColorHex)
    const goreMul = 2.05 * this.archetype.goreScale * this.settings.gore
    const bisectFloor = this.probeStaticFloor(hitPoint.x, hitPoint.y + 0.3, hitPoint.z, 3.6) ?? undefined
    this.gore.spray(hitPoint, slideDir, goreMul, true, false, 0.95, 'blade', undefined, bisectFloor)
    this.gore.spray(hitPoint, cutNorm, goreMul * 0.72, false, false, 0.6, 'blade', undefined, bisectFloor)
    this.triggerLensBlood(hitPoint, 1.35)
    this.triggerJuice(0.032, 0.44)

    if (b.team === 'friendly') {
      this.friendlyCasualties++
      this.say(`ALLY DOWN  /  ${b.spec.label}`, 1.6)
    } else {
      this.kills++
      this.vitalKills++
      this.dismemberments++
      this.sawBisections++
      this.focus = Math.min(this.archetype.btMaxFocus, this.focus + this.archetype.btKillRefund)
      this.telemetry.recordKill(this.worldTime, 'm77', 'vitals', b.corpsePos)
      if (this.isMissionMode) {
        const views = this.buildMissionBotViews()
        if (this.territory.active) {
          const tk = this.territory.onBotKilled(b.ai.baseId, this.eye, b.corpsePos, false, false, views, this.sector)
          if (tk.spawnReservesBaseId) this.spawnTerritoryBaseReserves(tk.spawnReservesBaseId)
        } else {
          const mKill = this.mission.onBotKilled(
            { isHvt: b.ai.isHvt, zone: b.ai.zone, role: b.role },
            true,
            views,
            this.sector,
            this.eye,
            false,
            { victimPos: b.corpsePos, loudKill: false },
          )
          const hvtUpper = (this.sector.hvtName ?? 'Dr. Kestrel').toUpperCase()
          const hvtRoleUpper = (this.sector.hvtTitle ?? 'DIRECTOR').toUpperCase()
          if (mKill.hvtDone) {
            this.fx.audio.uiCue('objectiveDone')
            this.say(
              mKill.exfilUnlocked
                ? `${hvtRoleUpper} BISECTED  /  PROCEED TO EXTRACTION PAD`
                : `HVT BISECTED  /  ${hvtUpper} NEUTRALIZED`,
              2.8,
            )
          } else if (mKill.vipBreakout) {
            this.deployBreakoutSmoke()
            this.fx.audio.uiCue('vipBreakout')
            this.fx.radioChirp('flank')
            this.say(`VIP BODYGUARD BISECTED  /  ${hvtUpper} BREAKING FOR ${this.mission.vipEvacLabel}`, 2.8)
          } else if (mKill.exfilUnlocked) {
            this.fx.audio.uiCue('objectiveDone')
            this.say('OBJECTIVES COMPLETE  /  PROCEED TO EXTRACTION PAD', 2.8)
          }
        }
      }
      if (this.settings.hostile) {
        const members = this.buildSquadViews(false, false, 'enemy')
        if (this.squad.recordCasualty(b.corpsePos, this.worldTime, members) && this.squad.canRadio(this.worldTime, 1.8)) {
          this.fx.radioChirp('manDown')
        }
      }
    }

    this.setHitFeedback('SAWBLADE · CLEAN BISECTION', true, false, 'critical')
    this.recordHitReport(b, 'vitals', { lethal: true, severed: true })
  }

  /** Release both severed halves into live independent Rapier3D physics ragdolls right after the Bullet-Time slide beat! */
  private releaseBisectRagdolls(t: AnatomicalTarget) {
    const bd = t.bisectDelay
    if (!bd || bd.released) return
    bd.released = true
    t.model.root.updateMatrixWorld(true)
    if (t.bisectRig) t.bisectRig.root.updateMatrixWorld(true)

    const boundsLimit = Math.max(22.5, this.sector.boundsRadius - 2)
    t.ragdoll?.destroy()
    t.ragdoll = new Ragdoll(this.world, t.model, t.anatomy, {
      zone: 'vitals',
      hitPoint: bd.hitPoint,
      dir: bd.slideDir,
      impulse: 5.2,
      baseVelocity: bd.baseVel,
      role: t.role,
      impactStyle: 'blade',
      slashTangent: bd.slideDir,
      headgearOn: bd.headgearOn,
      floorY: bd.floorY,
      boundsLimit,
      rand: () => this.physicsRng.next(),
      includeBones: bd.halfABones,
      bisectHalf: { normal: bd.planeNormal, side: 1, splitBones: bd.halfASplit },
    })
    const partVelA = bd.slideDir.clone().multiplyScalar(2.9).addScaledVector(bd.planeNormal, 1.25)
    t.ragdoll.applyUniformVelocityImpulse(partVelA, new V((this.rand() - 0.5) * 3.4, (this.rand() - 0.5) * 2.8, (this.rand() - 0.5) * 3.4))

    if (t.bisectRig) {
      t.bisectRagdoll?.destroy()
      t.bisectRagdoll = new Ragdoll(this.world, t.bisectRig, t.anatomy, {
        zone: 'vitals',
        hitPoint: bd.hitPoint,
        dir: bd.slideDir.clone().negate(),
        impulse: 2.2,
        baseVelocity: bd.baseVel.clone().multiplyScalar(0.5),
        role: t.role,
        impactStyle: 'blade',
        slashTangent: bd.slideDir.clone().negate(),
        headgearOn: bd.headgearOn,
        floorY: bd.floorY,
        boundsLimit,
        rand: () => this.physicsRng.next(),
        includeBones: bd.halfBBones,
        bisectHalf: { normal: bd.planeNormal, side: -1, splitBones: bd.halfBSplit },
      })
      const partVelB = bd.slideDir.clone().multiplyScalar(-0.65).addScaledVector(bd.planeNormal, -0.45)
      t.bisectRagdoll.applyUniformVelocityImpulse(partVelB)
    }
    const bisectFloor = this.probeStaticFloor(bd.hitPoint.x, bd.hitPoint.y + 0.3, bd.hitPoint.z, 3.6) ?? undefined
    this.gore.spray(bd.hitPoint, bd.slideDir, 1.5 * this.settings.gore, true, false, 0.7, 'blade', undefined, bisectFloor)
  }

  private updateSawDiscs(worldDt: number) {
    if (!this.sawDiscs.length || worldDt <= 0) return
    const targets = this.collectTargets()
    this.matrixSynced.clear()

    for (let i = this.sawDiscs.length - 1; i >= 0; i--) {
      const d = this.sawDiscs[i]
      d.previous.copy(d.pos)

      if (d.embedded) {
        d.embedTimer -= worldDt
        const rpm = Math.max(0, d.embedTimer / 2.2)
        d.spinAngle += worldDt * (38 * rpm * rpm)
        d.visual.disc.rotation.y = d.spinAngle
        d.sparkAccum += worldDt
        if (rpm > 0.15 && d.sparkAccum >= 0.08) {
          d.sparkAccum = 0
          this.fx.burst(d.pos, 0xffaa44, 4, 4.8 * rpm)
        }
        if (d.embedTimer <= 0) {
          this.fx.releaseSawDisc(d.visual)
          this.sawDiscs.splice(i, 1)
        }
        continue
      }

      d.life -= worldDt
      if (d.life <= 0) {
        this.fx.releaseSawDisc(d.visual)
        this.sawDiscs.splice(i, 1)
        continue
      }

      d.spinAngle += worldDt * 64
      const stepLen = d.speed * worldDt
      const envHit = this.rayEnvironment(d.pos, d.dir, stepLen + 0.08)
      const maxStepDist = envHit ? envHit.timeOfImpact : stepLen

      // Intercept mid-air enemy grenades & rockets!
      for (let gi = this.grenades.length - 1; gi >= 0; gi--) {
        const gr = this.grenades[gi]
        this._fireToBot.copy(gr.pos).sub(d.pos)
        const proj = this._fireToBot.dot(d.dir)
        if (proj >= -0.1 && proj <= maxStepDist + 0.1) {
          const perpSq = this._fireToBot.lengthSq() - proj * proj
          if (perpSq <= 0.36 * 0.36) {
            this.detonateGrenade(gr, true)
            this.grenadesIntercepted++
          }
        }
      }

      // Slice cleanly through EVERY anatomical target along this step (multi-target penetration!)
      for (let ti = 0; ti < targets.length; ti++) {
        const t = targets[ti]
        if (d.hitTargets.has(t) || !this.isTargetActive(t)) continue
        const alive = t.anatomy.alive && 'body' in t
        if (alive) this._fireToBot.copy(t.body.translation())
        else this._fireToBot.copy(t.corpsePos)
        this._fireToBot.sub(d.pos)
        const proj = this._fireToBot.dot(d.dir)
        const wideEnv = !alive || isDowned(t.anatomy)
        const pad = wideEnv ? 2.1 : 1.15
        if (proj < -pad || proj > maxStepDist + pad) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq > (wideEnv ? 4.2 : 1.75)) continue

        this.syncTargetForRaycast(t)
        const hit = raycastAnatomy(d.pos, d.dir, maxStepDist + 0.15, t.model, t.anatomy, 0.12, 0.06, true, true)
        if (!hit) continue
        d.hitTargets.add(t)

        if (t.anatomy.frozen) {
          this.shatterFrozenTarget(t, hit.point, d.dir, true)
          continue
        }

        if (alive && 'body' in t) {
          const z = hit.zone
          const isLimb = z === 'armR' || z === 'armL' || z === 'legR' || z === 'legL'
          // Check if the saw path also passes through head/vitals/torso behind a struck limb!
          let hitsCore = !isLimb
          if (isLimb) {
            const coreCheck = raycastAnatomy(
              d.pos,
              d.dir,
              maxStepDist + 0.85,
              t.model,
              t.anatomy,
              0.12,
              0.06,
              false,
              true,
            )
            if (coreCheck && (coreCheck.zone === 'head' || coreCheck.zone === 'vitals' || coreCheck.zone === 'torso')) {
              hitsCore = true
              hit.point.copy(coreCheck.point)
            }
          }
          if (hitsCore) {
            this.bisectBot(t, hit.point, d.dir, d.planeNormal, d.colorHex)
          } else {
            // Pure limb-only graze: slice the struck limb cleanly right off while Super Soldier survives & clots!
            const limbZone = z as LimbZone
            if (!t.anatomy.severed[limbZone]) {
              this.severLimb(t, limbZone, d.dir, 9.5, 1.8 * this.settings.gore, false, 'm77')
              this.fx.audio.sawBisect(hit.point)
              this.setHitFeedback('SAWBLADE · LIMB SEVERED', false, false, 'critical')
            }
          }
        } else {
          // Post-mortem cleave on an existing dead ragdoll!
          this.applyAnatomicalHit(t, hit.zone, hit.point, d.dir, hit.normal, hit.localPoint, {
            limbDamage: 220,
            limbDismember: 'instant',
            headTrauma: 'decapitate',
            chestRupture: false,
            armorPen: 2.8,
            torsoDamage: 120,
            stagger: 0.4,
            impulse: 8.5,
            gorePower: 1.7,
            gibScale: 0.75,
            impactStyle: 'blade',
            weaponKind: 'm77',
            hitSubPart: hit.subPart,
            hitPartObj: hit.partObj,
          })
          this.fx.audio.sawBisect(hit.point)
        }
      }

      if (envHit) {
        const impactPt = d.pos.clone().addScaledVector(d.dir, Math.max(0, envHit.timeOfImpact - 0.03))
        const impactNorm = vec(envHit.normal).normalize()
        const body = envHit.collider.parent()
        if (body?.isDynamic() && body.isEnabled()) {
          body.applyImpulseAtPoint(d.dir.clone().multiplyScalar(48), impactPt, true)
        }
        const isGlass = this.destructibles.isGlassCollider(envHit.collider)
        const surf = this.surfaceAt(impactPt, impactNorm)
        this.applyEnvironmentImpact(impactPt, impactNorm, d.dir, envHit.collider, 'm77', {
          power: 1.45,
          playAudio: false,
        })
        // Shattering glass lets the sawblade slice straight through without burning a bounce!
        if (isGlass) {
          d.pos.copy(impactPt).addScaledVector(d.dir, 0.14)
          this.orientSawDiscVisual(d)
          continue
        }
        // Check if we can ricochet (up to 3 bounces off solid concrete/metal/stone!)
        const steepness = Math.abs(d.dir.dot(impactNorm))
        if (d.bouncesLeft > 0 && (surf !== 'sand' || steepness < 0.78)) {
          d.bouncesLeft--
          this.sawRicochets++
          d.hitTargets.clear() // Allow a bank-shot ricochet to catch enemies on the return path!
          const newDir = d.dir.clone().addScaledVector(impactNorm, -2 * d.dir.dot(impactNorm)).normalize()
          // Keep the cutting plane smoothly aligned through the bounce
          d.planeNormal.addScaledVector(newDir, -d.planeNormal.dot(newDir))
          if (d.planeNormal.lengthSq() < 1e-4) d.planeNormal.set(0, 1, 0)
          else d.planeNormal.normalize()
          d.dir.copy(newDir)
          d.pos.copy(impactPt).addScaledVector(impactNorm, 0.06)
          d.speed = Math.max(34, d.speed * 0.92)
          this.fx.sawRicochetBurst(impactPt, impactNorm)
          this.fx.line(d.previous, impactPt, d.colorHex, 0.022, 0.18)
          this.orientSawDiscVisual(d)
        } else {
          // Embed spinning & sparking into the final surface!
          d.pos.copy(impactPt).addScaledVector(impactNorm, 0.02)
          d.embedded = true
          d.embedTimer = 2.2
          this.fx.sawRicochetBurst(impactPt, impactNorm)
          this.orientSawDiscVisual(d)
        }
      } else {
        d.pos.addScaledVector(d.dir, stepLen)
        d.visual.root.position.copy(d.pos)
        this.orientSawDiscVisual(d)
        this.fx.line(d.previous, d.pos, d.colorHex, 0.018, 0.11)
      }
    }
    this._targets.length = 0
    this.matrixSynced.clear()
  }

  /** Project live 3-bounce holographic ricochet laser preview while holding RMB ADS on M-77 Sawblade! */
  private updateSawLaserPreview() {
    if (this.weaponId !== 'm77' || !this.aiming || this.reload > 0 || this.held || this.speeder.isRiding) {
      this.fx.hideSawPreview()
      return
    }
    const gun = this.currentFirearm()
    const baseDir = this.aimDirection()
    const right = new V(1, 0, 0).applyQuaternion(this.camera.quaternion)
    const camUp = new V(0, 1, 0).applyQuaternion(this.camera.quaternion)
    const planeNormal = this.computeSawPlaneNormal(baseDir, right, camUp, gun.modeId)
    const muzzle = this.eye.clone().add(new V(0.11, -0.11, -0.68).applyQuaternion(this.camera.quaternion))
    const points: Vec[] = [muzzle]
    const bounceNormals: Vec[] = []
    let curOrigin = this.eye.clone()
    let curDir = baseDir.clone()
    let remaining = 85

    for (let bounce = 0; bounce < 4 && remaining > 0.5; bounce++) {
      const hit = this.rayEnvironment(curOrigin, curDir, remaining)
      if (!hit) {
        points.push(curOrigin.clone().addScaledVector(curDir, remaining))
        break
      }
      const pt = curOrigin.clone().addScaledVector(curDir, hit.timeOfImpact)
      const n = vec(hit.normal).normalize()
      points.push(pt)
      remaining -= hit.timeOfImpact
      if (bounce < 3) {
        bounceNormals.push(n)
        curDir = curDir.clone().addScaledVector(n, -2 * curDir.dot(n)).normalize()
        curOrigin = pt.clone().addScaledVector(n, 0.05)
      }
    }
    this.fx.updateSawPreview(points, bounceNormals, planeNormal, gun.opticColor)
  }

  // ============================================================================
  // SG-12 DRAGON'S BREATH: BOUNCING MOLTEN MAGNESIUM SLAG & ANTI-CLOT BURNING
  // ============================================================================

  private fireDragonsBreath(
    gun: ResolvedFirearmSpec,
    muzzle: Vec,
    baseDir: Vec,
    right: Vec,
    camUp: Vec,
    crouchSpreadMul: number,
  ) {
    const spread = (this.aiming ? gun.adsSpread : gun.spread) * crouchSpreadMul
    const count = gun.pellets
    for (let p = 0; p < count; p++) {
      let visual = this.fx.acquireSlag()
      if (!visual && this.slags.length > 0) {
        const oldest = this.slags.shift()!
        this.fx.releaseSlag(oldest.visual)
        visual = this.fx.acquireSlag()
      }
      if (!visual) break
      const ang = this.rand() * Math.PI * 2
      const rad = Math.sqrt(this.rand()) * spread
      const dir = baseDir
        .clone()
        .addScaledVector(right, Math.cos(ang) * rad)
        .addScaledVector(camUp, Math.sin(ang) * rad)
        .normalize()
      const start = this.eye.clone().addScaledVector(dir, 0.45)
      const speed = 44 + this.rand() * 14
      visual.root.position.copy(start)
      this.fx.line(muzzle, start, 0xffd268, 0.016, 0.07)
      this.slags.push({
        visual,
        pos: start,
        previous: start.clone(),
        vel: dir.multiplyScalar(speed),
        life: 0.78 + this.rand() * 0.28,
        bouncesLeft: 2,
        trailAccum: 0,
        hitBots: new Set<AnatomicalTarget>(),
      })
    }
  }

  private igniteBot(b: Bot, heatAdd: number, hitPt: Vec, dir: Vec) {
    if (!b.anatomy.alive) return
    if (b.team === 'friendly' && !this.settings.friendlyFire) return
    const a = b.anatomy
    // Rapidly melt ballistic armor plates & helmet!
    if (a.plateHp > 0) {
      a.plateHp = Math.max(0, a.plateHp - heatAdd * 0.95)
      const broken = a.plateHp <= 0
      b.model.plateIntact.visible = a.plateHp > a.plateMax * 0.48
      b.model.plateDamaged.visible = a.plateHp > 0 && a.plateHp <= a.plateMax * 0.48
      b.model.plateBreached.visible = broken
      this.fx.phaserMelt(hitPt)
      if (broken) this.setHitFeedback("DRAGON'S BREATH · ARMOR MELTED", false, false, 'armor')
    }
    if (a.helmetHp > 0 && a.headgearOn) {
      a.helmetHp = Math.max(0, a.helmetHp - heatAdd * 0.65)
      if (a.helmetHp <= 0) {
        a.headgearOn = false
        b.model.headgear.visible = false
        b.model.headgearDamaged.visible = false
      }
    }

    a.burnLevel = Math.min(100, a.burnLevel + heatAdd)
    a.stagger = Math.max(a.stagger, 0.55)
    a.staggerDir.copy(dir).setY(0)
    b.poseDirty = true
    b.burstLeft = 0
    b.ai.laserTime = 0
    b.ai.rocketWindup = 0
    this.gore.thermalSpray(hitPt, dir.clone().negate(), 1.15 * this.settings.gore, false, 0.35)

    if (!a.burning && a.burnLevel >= 42) {
      a.burning = true
      a.burnTimer = 1.95
      b.burnPlumeTimer = 0
      this.fx.burningPlume(hitPt)
      this.setHitFeedback("DRAGON'S BREATH · IGNITED", false, false, 'critical')
      this.recordHitReport(b, 'torso', { lethal: false, armorHit: a.plateHp > 0 })
    } else if (a.burning) {
      // Additional molten slag accelerates incineration!
      a.burnTimer = Math.max(0.08, a.burnTimer - 0.38)
    }
  }

  private incinerateBot(b: Bot) {
    if (!b.anatomy.alive) return
    const pos = vec(b.body.translation())
    const chestPt = new V(pos.x, pos.y + 0.16, pos.z)
    const fallDir = b.anatomy.staggerDir.lengthSq() > 1e-4 ? b.anatomy.staggerDir.clone().normalize() : new V(0, 0, -1)
    b.anatomy.burning = false
    b.anatomy.burnTimer = 0
    b.anatomy.charred = 1.0
    b.charCoolTimer = 6.5
    this.applyAnatomicalHit(b, 'vitals', chestPt, fallDir, fallDir.clone().negate(), new V(0, 0.25, 0.12), {
      limbDamage: 0,
      limbDismember: 'none',
      headTrauma: 'intact',
      chestRupture: false,
      armorPen: 3.0,
      helmetDamage: 0,
      torsoDamage: 40,
      thermal: true,
      armorMelt: 100,
      stagger: 0.4,
      impulse: 2.6,
      gorePower: 1.2,
      gibScale: 0.1,
      exitSplatter: false,
      impactStyle: 'thermal',
      weaponKind: 'dragons_breath',
    })
    applyCharredRig(b.model, 1.0)
    this.fx.burningPlume(chestPt)
    if (b.team === 'enemy') {
      this.burnKills++
      this.setHitFeedback("DRAGON'S BREATH · INCINERATED", true, false, 'critical')
    }
  }

  private updateSlags(worldDt: number) {
    if (!this.slags.length || worldDt <= 0) return
    const targets = this.collectTargets()
    this.matrixSynced.clear()
    const grav = this.settings.gravity * 0.72

    for (let i = this.slags.length - 1; i >= 0; i--) {
      const s = this.slags[i]
      s.previous.copy(s.pos)
      s.life -= worldDt
      if (s.life <= 0) {
        this.fx.releaseSlag(s.visual)
        this.slags.splice(i, 1)
        continue
      }

      s.vel.y -= grav * worldDt
      const spd = s.vel.length()
      if (spd < 1.2) {
        this.fx.releaseSlag(s.visual)
        this.slags.splice(i, 1)
        continue
      }
      const dir = s.vel.clone().divideScalar(spd)
      const stepLen = spd * worldDt
      const envHit = this.rayEnvironment(s.pos, dir, stepLen + 0.06)
      let bestDist = envHit ? envHit.timeOfImpact : stepLen
      let hitTarget: AnatomicalTarget | undefined
      let hitZone: ReturnType<typeof raycastAnatomy> = null

      for (let ti = 0; ti < targets.length; ti++) {
        const t = targets[ti]
        if (s.hitBots.has(t) || !this.isTargetActive(t)) continue
        const alive = t.anatomy.alive && 'body' in t
        if (alive) this._fireToBot.copy(t.body.translation())
        else this._fireToBot.copy(t.corpsePos)
        this._fireToBot.sub(s.pos)
        const proj = this._fireToBot.dot(dir)
        if (proj < -0.8 || proj > bestDist + 0.8) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq > 2.2) continue
        this.syncTargetForRaycast(t)
        const hit = raycastAnatomy(s.pos, dir, bestDist, t.model, t.anatomy, 0.08, 0.04, false, true)
        if (hit && hit.distance < bestDist) {
          bestDist = hit.distance
          hitTarget = t
          hitZone = hit
        }
      }

      if (hitTarget && hitZone) {
        s.hitBots.add(hitTarget)
        if (hitTarget.anatomy.frozen) {
          // Molten magnesium melts frozen Cryo statues in a flash steam burst!
          this.shatterFrozenTarget(hitTarget, hitZone.point, dir, true)
          this.fx.smoke(hitZone.point, new V(0, 2.2, 0), {
            color: 0xe6f8ff,
            size: 0.72,
            grow: 1.8,
            life: 0.9,
            opacity: 0.62,
          })
        } else if (hitTarget.anatomy.alive && 'body' in hitTarget) {
          this.igniteBot(hitTarget, 24, hitZone.point, dir)
          // Point-blank headshot/heart hit on unarmored target can still drop immediately into charred ragdoll
          if ((hitZone.zone === 'head' || hitZone.zone === 'vitals') && hitTarget.anatomy.plateHp <= 0 && hitTarget.anatomy.burnLevel >= 78) {
            this.incinerateBot(hitTarget)
          }
        } else {
          // Scorches & chars already-downed corpses!
          applyCharredRig(hitTarget.model, 0.9)
          hitTarget.charCoolTimer = Math.max(hitTarget.charCoolTimer ?? 0, 5.0)
          this.gore.thermalSpray(hitZone.point, hitZone.normal, 0.9, false, 0.25)
        }
        this.fx.line(s.previous, hitZone.point, 0xffaa28, 0.016, 0.1)
        this.fx.releaseSlag(s.visual)
        this.slags.splice(i, 1)
        continue
      }

      if (envHit) {
        const impactPt = s.pos.clone().addScaledVector(dir, Math.max(0, envHit.timeOfImpact - 0.02))
        const impactNorm = vec(envHit.normal).normalize()
        this.applyEnvironmentImpact(impactPt, impactNorm, dir, envHit.collider, 'dragons_breath', {
          power: 0.85,
          playAudio: false,
          reducedParticles: true,
        })
        this.fx.line(s.previous, impactPt, 0xffae2c, 0.015, 0.11)
        this.fx.burst(impactPt, 0xffbe38, 6, 6.2)
        if (s.bouncesLeft > 0) {
          s.bouncesLeft--
          const dot = s.vel.dot(impactNorm)
          s.vel.addScaledVector(impactNorm, -1.62 * dot).multiplyScalar(0.68)
          s.pos.copy(impactPt).addScaledVector(impactNorm, 0.04)
          s.visual.root.position.copy(s.pos)
        } else {
          this.fx.releaseSlag(s.visual)
          this.slags.splice(i, 1)
        }
      } else {
        s.pos.addScaledVector(s.vel, worldDt)
        s.visual.root.position.copy(s.pos)
        this.fx.line(s.previous, s.pos, 0xffb22e, 0.014, 0.085)
        s.trailAccum += worldDt
        if (s.trailAccum >= 0.055) {
          s.trailAccum = 0
          this.fx.smoke(s.pos, new V((this.rand() - 0.5) * 0.4, 0.65, (this.rand() - 0.5) * 0.4), {
            color: 0xff8a20,
            size: 0.14,
            grow: 0.45,
            life: 0.24,
            opacity: 0.55,
            drag: 2.5,
            rise: 0.8,
          })
        }
      }
    }
    this._targets.length = 0
    this.matrixSynced.clear()
  }

  // ============================================================================
  // SG-12 BREACHER SLUG: TACTICAL CSG WALL/COVER CARVING SABOT
  // ============================================================================

  private fireBreacherSlug(
    gun: ResolvedFirearmSpec,
    muzzle: Vec,
    baseDir: Vec,
    right: Vec,
    camUp: Vec,
    vitalGrace: number,
    headGrace: number,
    crouchSpreadMul: number,
  ) {
    const dir = baseDir.clone()
    const sp = (this.aiming ? gun.adsSpread : gun.spread) * crouchSpreadMul
    if (sp > 1e-4) {
      dir.addScaledVector(right, (this.rand() - 0.5) * sp)
      dir.addScaledVector(camUp, (this.rand() - 0.5) * sp)
      dir.normalize()
    }

    const envHit = this.rayEnvironment(this.eye, dir, 140)
    let bestDist = envHit ? envHit.timeOfImpact : 140
    let bestTarget: AnatomicalTarget | undefined
    let bestZoneHit: ReturnType<typeof raycastAnatomy> = null
    const targets = this.collectTargets()

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i]
      const alive = t.anatomy.alive && 'body' in t
      if (alive) this._fireToBot.copy(t.body.translation())
      else this._fireToBot.copy(t.corpsePos)
      this._fireToBot.sub(this.eye)
      const proj = this._fireToBot.dot(dir)
      const wideEnv = !alive || isDowned(t.anatomy)
      const pad = wideEnv ? 2.2 : 1.2
      if (proj < -pad || proj > bestDist + pad) continue
      const perpSq = this._fireToBot.lengthSq() - proj * proj
      if (perpSq > (wideEnv ? 4.4 : 1.85)) continue
      this.syncTargetForRaycast(t)
      const hit = raycastAnatomy(this.eye, dir, bestDist, t.model, t.anatomy, vitalGrace, headGrace, true, true)
      if (hit && hit.distance < bestDist) {
        bestDist = hit.distance
        bestTarget = t
        bestZoneHit = hit
      }
    }

    this._fireEnd.copy(this.eye).addScaledVector(dir, bestDist)
    this.fx.line(muzzle, this._fireEnd, gun.tracerColor ?? 0xff8c44, gun.tracerWidth, gun.tracerLife)

    if (bestTarget && bestZoneHit) {
      if (bestTarget.anatomy.frozen) {
        this.shatterFrozenTarget(bestTarget, bestZoneHit.point, dir, true)
      } else {
        this.applyAnatomicalHit(
          bestTarget,
          bestZoneHit.zone,
          bestZoneHit.point,
          dir,
          bestZoneHit.normal,
          bestZoneHit.localPoint,
          {
            limbDamage: gun.limbDamage,
            limbDismember: gun.limbDismember,
            headTrauma: gun.headTrauma,
            chestRupture: gun.chestRupture,
            armorPen: gun.armorPen,
            helmetDamage: gun.helmetDamage,
            torsoDamage: gun.torsoDamage,
            stagger: gun.stagger,
            impulse: gun.impulse,
            gorePower: gun.gorePower,
            gibScale: gun.gibScale,
            exitSplatter: true,
            impactStyle: 'blunt',
            weaponKind: 'breacher_slug',
            hitSubPart: bestZoneHit.subPart,
            hitPartObj: bestZoneHit.partObj,
          },
        )
      }
      this.triggerJuice(0.026, 0.42)
      this._targets.length = 0
      return
    }

    if (envHit) {
      const impactPt = this._fireEnd.clone()
      const impactNorm = vec(envHit.normal).normalize()
      const body = envHit.collider.parent()
      if (body?.isDynamic() && body.isEnabled()) {
        body.applyImpulseAtPoint(dir.clone().multiplyScalar(gun.propImpulse), impactPt, true)
      }

      // Demolish Jersey barriers, crates, glass panes, fixtures, and strongholds!
      const dHits = this.destructibles.applyBlast(impactPt, 1.85, 'breacher_slug')
      this.handleBlastDestructibles(dHits, impactPt, false)
      this.damageStrongholdBlast(impactPt, 2.0, 'breacher_slug')
      this.applyEnvironmentImpact(impactPt, impactNorm, dir, envHit.collider, 'breacher_slug', {
        power: 1.9,
        playAudio: false,
      })

      // Punch a crisp ~0.94m CSG tactical breach hole right through walls, bunkers & shipping containers!
      // Guarded so open desert dirt and duplicate shots into an already-carved hole never waste MAX_CARVES slots!
      const carveCenter = impactPt.clone().addScaledVector(dir, 0.24)
      let carvedWall = false
      if (
        this.destruction.hasCarvableStructureNear(carveCenter, 0.94) &&
        !this.destruction.hasNearbyCarve(carveCenter, 0.42)
      ) {
        const res = this.applyStructuralDestruction(carveCenter, 0.94, 'he', {
          skipGround: true,
          playCrumbleAudio: false,
        })
        if (res.wallsBreached > 0 || res.collapsedCount > 0) {
          carvedWall = true
          this.breacherCarves++
        }
      }

      this.fx.breacherBlast(impactPt, impactNorm, carvedWall)
      this.blastFrozenStatues(impactPt, 2.0, 'breacher_slug', true)
      this.triggerJuice(carvedWall ? 0.024 : 0.012, carvedWall ? 0.42 : 0.26)

      // Post-breach spall/concussion follow-through cone right behind breached walls or barriers!
      if (carvedWall || dHits.length > 0) {
        const spallOrigin = impactPt.clone().addScaledVector(dir, 0.55)
        for (let bi = 0; bi < this.bots.length; bi++) {
          const b = this.bots[bi]
          if (b.ai.extracted || !b.anatomy.alive) continue
          if (b.team === 'friendly' && !this.settings.friendlyFire) continue
          const bPos = vec(b.body.translation())
          const toB = bPos.clone().sub(spallOrigin)
          const dist = toB.length()
          if (dist > 3.6) continue
          const fwdDot = dist > 1e-4 ? toB.dot(dir) / dist : 1
          if (fwdDot < 0.25) continue
          this.syncBotPose(b, bPos, true)
          const unit = dist > 1e-4 ? toB.divideScalar(dist) : dir
          this.applyAnatomicalHit(b, 'torso', bPos, unit, unit.clone().negate(), new V(0, 0.22, 0.14), {
            limbDamage: 48,
            limbDismember: 'none',
            headTrauma: 'intact',
            chestRupture: false,
            armorPen: 1.4,
            helmetDamage: 40,
            torsoDamage: 42,
            stagger: 0.92,
            impulse: 12.5,
            gorePower: 0.95,
            gibScale: 0.25,
            impactStyle: 'blunt',
            weaponKind: 'breacher_slug',
          })
        }
      }
    }
    this._targets.length = 0
  }

  // ============================================================================
  // X-4 PHASE DISINTEGRATOR: SKELETAL-FLASH MOLECULAR VAPORIZATION (ZERO CORPSE)
  // ============================================================================

  private fireDisintegrator(
    gun: ResolvedFirearmSpec,
    muzzle: Vec,
    baseDir: Vec,
    vitalGrace: number,
    headGrace: number,
  ) {
    const dir = baseDir.clone()
    const envHit = this.rayEnvironment(this.eye, dir, 200)
    let bestDist = envHit ? envHit.timeOfImpact : 200
    let bestTarget: AnatomicalTarget | undefined
    let bestZoneHit: ReturnType<typeof raycastAnatomy> = null
    const targets = this.collectTargets()

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i]
      const alive = t.anatomy.alive && 'body' in t
      if (alive) this._fireToBot.copy(t.body.translation())
      else this._fireToBot.copy(t.corpsePos)
      this._fireToBot.sub(this.eye)
      const proj = this._fireToBot.dot(dir)
      const wideEnv = !alive || isDowned(t.anatomy)
      const pad = wideEnv ? 2.2 : 1.2
      if (proj < -pad || proj > bestDist + pad) continue
      const perpSq = this._fireToBot.lengthSq() - proj * proj
      if (perpSq > (wideEnv ? 4.4 : 1.85)) continue
      this.syncTargetForRaycast(t)
      const hit = raycastAnatomy(this.eye, dir, bestDist, t.model, t.anatomy, vitalGrace, headGrace, false, true)
      if (hit && hit.distance < bestDist) {
        bestDist = hit.distance
        bestTarget = t
        bestZoneHit = hit
      }
    }

    this._targets.length = 0
    this._fireEnd.copy(this.eye).addScaledVector(dir, bestDist)
    this.fx.disintegratorBeam(muzzle, this._fireEnd)

    if (bestTarget && bestZoneHit) {
      this.disintegrateTarget(bestTarget, bestZoneHit.zone, bestZoneHit.point)
    } else if (envHit) {
      const body = envHit.collider.parent()
      if (body?.isDynamic() && body.isEnabled()) {
        body.applyImpulseAtPoint(dir.clone().multiplyScalar(gun.propImpulse), this._fireEnd, true)
      }
      this.applyEnvironmentImpact(this._fireEnd, vec(envHit.normal), dir, envHit.collider, 'disintegrator', {
        power: 1.5,
      })
    }
  }

  /**
   * Vaporize a living soldier, downed ragdoll, bisected half, or Cryo statue cleanly via X-4 Phase Disintegrator:
   * 1) Immediate X-ray glowing internal skeleton flash inside a translucent magenta-violet Fresnel shell.
   * 2) Radial GPU dissolve wave crawling outward from the exact hit point into rising ionization ash.
   * 3) Zero corpse / zero blood pool remaining (clean stealth evidence erasure!).
   */
  private disintegrateTarget(target: AnatomicalTarget, zone: HitZone, hitPoint: Vec) {
    if (target.anatomy.disintegrating || target.anatomy.disintegrated) return
    const wasAlive = target.anatomy.alive && 'body' in target
    if (wasAlive && target.team === 'friendly' && !this.settings.friendlyFire) return

    target.anatomy.disintegrating = true
    target.anatomy.disintegrated = false
    target.anatomy.deathWeapon = 'disintegrator'
    target.anatomy.deathZone = zone
    target.anatomy.deathPoolMode = 'disintegrated'
    target.anatomy.corpsePoolSpawned = true
    this.destroyFrozenCollider(target)
    clearCryoFreezeRig(target.model)
    clearCharredRig(target.model)

    if (wasAlive && 'body' in target) {
      const b = target
      b.anatomy.alive = false
      b.anatomy.burning = false
      b.hp = 0
      b.corpseAge = 0
      b.corpseCleared = false
      b.dead = b.team === 'friendly' || b.isReinforcement ? Infinity : Math.max(0, this.settings.respawnTime)
      b.burstLeft = 0
      b.muzzleTimer = 0
      b.ai.laserTime = 0
      b.ai.rocketWindup = 0
      b.ai.grenadeWindup = 0
      b.ai.qrfCallTimer = 0
      b.ai.fastRopeTimer = 0
      b.ai.coverId = -1
      b.ai.coverCrouch = 0
      b.model.muzzleFlash.visible = false
      b.model.vitalOverlay.head.visible = false
      b.model.vitalOverlay.heart.visible = false
      b.model.vitalOverlay.graceRing.visible = false

      const pos = vec(b.body.translation())
      b.corpsePos.copy(pos)
      b.corpseYaw = b.model.root.rotation.y
      b.corpseGroundY = Math.max(0.016, pos.y - 0.974)
      this.syncBotPose(b, pos, true)

      b.collider.setEnabled(false)
      b.collider.setCollisionGroups(0)
      b.collider.setSolverGroups(0)
      b.body.setEnabled(false)

      if (b.team === 'friendly') {
        this.friendlyCasualties++
        this.say(`ALLY DOWN  /  ${b.spec.label}`, 1.6)
      } else {
        this.kills++
        this.vitalKills++
        this.disintegrationKills++
        this.focus = Math.min(this.archetype.btMaxFocus, this.focus + this.archetype.btKillRefund)
        this.telemetry.recordKill(this.worldTime, 'disintegrator', zone, b.corpsePos)
        if (this.isMissionMode) {
          const views = this.buildMissionBotViews()
          if (this.territory.active) {
            const tk = this.territory.onBotKilled(b.ai.baseId, this.eye, b.corpsePos, false, false, views, this.sector)
            if (tk.spawnReservesBaseId) this.spawnTerritoryBaseReserves(tk.spawnReservesBaseId)
          } else {
            const mKill = this.mission.onBotKilled(
              { isHvt: b.ai.isHvt, zone: b.ai.zone, role: b.role },
              true,
              views,
              this.sector,
              this.eye,
              false,
              { victimPos: b.corpsePos, loudKill: false },
            )
            const hvtUpper = (this.sector.hvtName ?? 'Dr. Kestrel').toUpperCase()
            const hvtRoleUpper = (this.sector.hvtTitle ?? 'DIRECTOR').toUpperCase()
            if (mKill.hvtDone) {
              this.fx.audio.uiCue('objectiveDone')
              this.say(
                mKill.exfilUnlocked
                  ? `${hvtRoleUpper} DISINTEGRATED  /  PROCEED TO EXTRACTION PAD`
                  : `HVT DISINTEGRATED  /  ${hvtUpper} VAPORIZED`,
                2.8,
              )
            } else if (mKill.vipBreakout) {
              this.deployBreakoutSmoke()
              this.fx.audio.uiCue('vipBreakout')
              this.fx.radioChirp('flank')
              this.say(`VIP BODYGUARD VAPORIZED  /  ${hvtUpper} BREAKING FOR ${this.mission.vipEvacLabel}`, 2.8)
            } else if (mKill.exfilUnlocked) {
              this.fx.audio.uiCue('objectiveDone')
              this.say('OBJECTIVES COMPLETE  /  PROCEED TO EXTRACTION PAD', 2.8)
            }
          }
        }
      }
      this.setHitFeedback('DISINTEGRATOR · VAPORIZED', true, false, 'critical')
      this.recordHitReport(b, zone, { lethal: true })
    } else {
      // Evidence-scrubbing an already dead ragdoll or bisected corpse!
      target.ragdoll?.forceSleep()
      target.bisectRagdoll?.forceSleep()
      this.setHitFeedback('CORPSE VAPORIZED', false, false, 'critical')
    }

    target.model.root.updateMatrixWorld(true)
    applyDisintegrateRig(target.model, hitPoint)
    if (target.bisectRig) {
      target.bisectRig.root.updateMatrixWorld(true)
      applyDisintegrateRig(target.bisectRig, hitPoint)
    }

    this.fx.audio.disintegrateDissolve(hitPoint)
    this.fx.flashLight(hitPoint, 0xff54c4, 15, 14, 0.28)
    this.fx.disintegrateAshBurst(hitPoint, 18)
    this.triggerJuice(0.024, 0.32)

    this.disintegrations.push({
      target,
      age: 0,
      duration: 1.12,
      hitPoint: hitPoint.clone(),
      basePos: target.model.root.position.clone(),
      ashAccum: 0,
    })
  }

  private updateDisintegrations(worldDt: number) {
    if (!this.disintegrations.length || worldDt <= 0) return
    for (let i = this.disintegrations.length - 1; i >= 0; i--) {
      const d = this.disintegrations[i]
      d.age += worldDt
      const progress = Math.min(1, d.age / d.duration)
      updateDisintegrateRig(d.target.model, progress, this.worldTime)
      if (d.target.bisectRig) updateDisintegrateRig(d.target.bisectRig, progress, this.worldTime)

      // Subtle ionized tremor during early skeletal-flash lock (only if not a ragdoll)
      if (!d.target.ragdoll && progress < 0.65) {
        const j = 0.015 * (1 - progress)
        d.target.model.root.position.set(
          d.basePos.x + (this.rand() - 0.5) * j * 2,
          d.basePos.y,
          d.basePos.z + (this.rand() - 0.5) * j * 2,
        )
      }

      d.ashAccum += worldDt
      if (d.ashAccum >= 0.075) {
        d.ashAccum = 0
        this.fx.disintegrateAshBurst(d.target.corpsePos, 7)
      }

      if (progress >= 1) {
        this.disintegrations.splice(i, 1)
        const t = d.target
        t.anatomy.disintegrating = false
        t.anatomy.disintegrated = true
        // Leave a subtle smoldering dark ionization ash smudge on the floor beneath where they stood
        const floorPt = new V(t.corpsePos.x, t.corpseGroundY + 0.01, t.corpsePos.z)
        this.gore.addPool(floorPt, 0.72, new V(0, 1, 0), true, false, { priority: 1, skipSecondary: true })
        if ('body' in t) {
          this.expireDeadBotCorpse(t)
        } else {
          const ci = this.corpses.indexOf(t)
          if (ci >= 0) this.corpses.splice(ci, 1)
          this.removeCorpse(t)
        }
      }
    }
  }

  private spawnSingularity(pos: Vec, directBot?: Bot) {
    const visual = this.fx.acquireSingularity()
    if (!visual) {
      // Collapse oldest singularity immediately if 4 are already active
      if (this.singularities.length > 0) this.collapseSingularity(this.singularities[0])
      const retry = this.fx.acquireSingularity()
      if (!retry) return
      return this.mountSingularity(retry, pos, directBot)
    }
    this.mountSingularity(visual, pos, directBot)
  }

  private mountSingularity(visual: SingularityVisual, pos: Vec, directBot?: Bot) {
    const floorY = this.nav.elevationAt(pos.x, pos.z)
    const center = pos.clone()
    center.y = Math.max(floorY + 1.22, center.y)
    visual.root.position.copy(center)
    visual.root.scale.setScalar(0.15)
    this.fx.audio.singularityPulse(center)
    this.emitMissionNoise(center, 52, true)
    this.singularities.push({
      visual,
      pos: center,
      age: 0,
      duration: 1.85,
      pullRadius: 6.4,
      crushRadius: 1.85,
      pulseTimer: 0.42,
      vortexAccum: 0,
      lightAccum: 0,
      directBot,
      directCrushDelay: 0.22,
    })
  }

  private collapseSingularity(well: SingularityWell) {
    const idx = this.singularities.indexOf(well)
    if (idx === -1) return
    this.singularities.splice(idx, 1)
    this.fx.releaseSingularity(well.visual)

    const blastPos = well.pos.clone()
    const singSurf = this.sector.openWorld
      ? this.sector.openWorld.terrain.sampleSurfaceWithCraters(blastPos.x, blastPos.z)
      : null
    const floorY = singSurf ? singSurf.y : this.nav.elevationAt(blastPos.x, blastPos.z)
    const singNorm = singSurf ? new V(singSurf.nx, singSurf.ny, singSurf.nz) : undefined
    this.fx.singularityCollapse(blastPos, floorY, singNorm)
    this.emitMissionNoise(blastPos, 64, true)

    const playerDist = blastPos.distanceTo(this.eye)
    if (playerDist < 26) {
      const closeness = 1 - playerDist / 26
      this.blastFlash = Math.max(this.blastFlash, closeness * 0.95)
      this.lensDust = Math.min(1, Math.max(this.lensDust, closeness * 0.62))
      this.triggerJuice(0.036, Math.max(0.32, closeness * 0.95))
    }

    // Shatter frozen statues & demolish cover/glass inside the Hawking shockwave!
    this.blastFrozenStatues(blastPos, 5.6, 'singularity', true)
    const dHits = this.destructibles.applyBlast(blastPos, 5.2, 'singularity')
    this.handleBlastDestructibles(dHits, blastPos, false)
    this.damageStrongholdBlast(blastPos, 5.8, 'singularity')

    // Fling captured crates & barrels explosively outward (detonating barrels trapped in the core!)
    for (const p of this.props) {
      if (p.destroyed || p.streamDisabled) continue
      const pPos = vec(p.body.translation())
      const d = pPos.clone().sub(blastPos)
      const dist = d.length()
      if (dist > 7.6 || dist < 1e-4) continue
      const falloff = 1 - dist / 7.6
      if (p.isBarrel && dist < 3.8) {
        this.explodeBarrel(p)
        continue
      }
      if (!p.isBarrel && dist < 2.8) {
        p.destroyed = true
        p.hp = 0
        p.stage = 3
        this.syncPropStageVisuals(p)
        this.fx.crateDestroyVfx(pPos, d.divideScalar(dist), 'kinetic')
        continue
      }
      d.divideScalar(dist)
      d.y += 0.55
      p.body.applyImpulse(d.normalize().multiplyScalar(22 * falloff * p.body.mass()), true)
    }

    // Fling all captured ragdolls explosively outward!
    for (const c of this.corpses) {
      c.ragdoll?.applyBlastImpulse(blastPos, 7.8, 22)
      c.bisectRagdoll?.applyBlastImpulse(blastPos, 7.8, 22)
    }
    const singBotCount = this.bots.length
    for (let bi = 0; bi < singBotCount; bi++) {
      const b = this.bots[bi]
      if (b.ai.extracted) continue
      if (!b.anatomy.alive) {
        b.ragdoll?.applyBlastImpulse(blastPos, 7.8, 22)
        b.bisectRagdoll?.applyBlastImpulse(blastPos, 7.8, 22)
        continue
      }
      const bPos = vec(b.body.translation())
      const d = bPos.clone().sub(blastPos)
      const dist = d.length()
      if (dist > 5.0) continue
      const unit = dist > 1e-4 ? d.divideScalar(dist) : new V(0, 1, 0)
      this.syncBotPose(b, bPos, true)
      const lethal = dist < 2.8
      this.applyAnatomicalHit(
        b,
        lethal ? 'vitals' : 'torso',
        bPos,
        unit,
        unit.clone().negate(),
        new V(0, 0.2, 0.14),
        {
          limbDamage: lethal ? 190 : 55,
          limbDismember: lethal ? 'instant' : 'none',
          headTrauma: dist < 1.8 ? 'pop' : 'intact',
          chestRupture: lethal,
          armorPen: lethal ? 2.6 : 1.3,
          helmetDamage: lethal ? 160 : 55,
          torsoDamage: lethal ? 115 : 48,
          stagger: 0.95,
          impulse: (1 - dist / 5.4) * 16,
          gorePower: lethal ? 2.1 : 1.15,
          gibScale: lethal ? 1.3 : 0.35,
          exitSplatter: lethal,
          impactStyle: 'blast',
          blastOrigin: blastPos,
          weaponKind: 'singularity',
        },
      )
    }
  }

  private updateSingularities(worldDt: number) {
    if (!this.singularities.length || worldDt <= 0) return
    const pullStep = Math.min(0.05, worldDt)
    const impVec = this._ammoVecObj
    const wellSnap = this._stepSingularities
    wellSnap.length = 0
    for (let i = 0; i < this.singularities.length; i++) wellSnap.push(this.singularities[i])

    for (let k = wellSnap.length - 1; k >= 0; k--) {
      const well = wellSnap[k]
      if (!this.singularities.includes(well)) continue
      well.age += worldDt
      if (well.age >= well.duration) {
        this.collapseSingularity(well)
        continue
      }

      const wx = well.pos.x
      const wy = well.pos.y
      const wz = well.pos.z
      const pullRadius = well.pullRadius
      const pullRadiusSq = pullRadius * pullRadius
      const invPullRadius = 1 / pullRadius
      const crushRadiusSq = well.crushRadius * well.crushRadius

      const progress = well.age / well.duration
      // Smooth rapid bloom-in -> steady ominous pulse -> dramatic vacuum pinch right before collapse!
      const growIn = Math.min(1, well.age / 0.18)
      const pinch = progress > 0.88 ? Math.max(0.18, 1 - ((progress - 0.88) / 0.12) * 0.82) : 1
      const pulse = 1 + Math.sin(well.age * 19) * 0.08
      well.visual.root.scale.setScalar(growIn * pinch * pulse)
      well.visual.ringA.rotation.z += worldDt * 7.8
      well.visual.ringA.rotation.y += worldDt * 3.4
      well.visual.ringB.rotation.x -= worldDt * 9.5
      well.visual.ringB.rotation.z += worldDt * 4.2

      // Drive pulsing purple world lighting via existing permanent flashLights pool (zero shader recompiles!)
      well.lightAccum -= worldDt
      if (well.lightAccum <= 0) {
        well.lightAccum = 0.085
        const lightInt = (9.5 + Math.sin(well.age * 24) * 2.5) * growIn * (progress > 0.88 ? 1.5 : 1)
        this.fx.flashLight(well.pos, 0xa848ff, lightInt, 14, 0.15)
      }

      well.pulseTimer -= worldDt
      if (well.pulseTimer <= 0) {
        well.pulseTimer = 0.46
        this.fx.audio.singularityPulse(well.pos)
      }
      well.vortexAccum += worldDt
      if (well.vortexAccum >= 0.05) {
        well.vortexAccum = 0
        this.fx.singularityVortexStep(well.pos, pullRadius)
      }

      // Shatter frozen statues caught in tidal stress (O(1) no-op when none exist)!
      if (this.frozenByColliderHandle.size > 0) {
        this.blastFrozenStatues(well.pos, 3.8, 'singularity', true)
      }

      // Pull & swirl dynamic props (crates & barrels) into the orbiting event horizon (zero allocations)!
      for (let pi = 0; pi < this.props.length; pi++) {
        const p = this.props[pi]
        if (p.destroyed || p.streamDisabled || this.held === p) continue
        const pt = p.body.translation()
        const dx = wx - pt.x
        const dy = wy - pt.y
        const dz = wz - pt.z
        const distSq = dx * dx + dy * dy + dz * dz
        if (distSq > pullRadiusSq || distSq < 1e-8) continue
        const dist = Math.sqrt(distSq)
        const inv = 1 / dist
        const radial = Math.max(0.25, 1 - dist * invPullRadius * 0.6)
        const hDistSq = dx * dx + dz * dz
        const invH = hDistSq > 0.0144 ? 1 / Math.sqrt(hDistSq) : 0
        const swirl = dist < 2.2 ? 0.58 : 0.28
        const damp = dist < 0.85 ? dist / 0.85 : 1
        const mag = 32 * radial * p.body.mass() * pullStep
        impVec.x = (dx * inv * damp - dz * invH * swirl) * mag
        impVec.y = (dy * inv * damp + 0.42) * mag
        impVec.z = (dz * inv * damp + dx * invH * swirl) * mag
        p.body.applyImpulse(impVec, true)
        if (distSq < 2.25) {
          const lv = p.body.linvel()
          const spdSq = lv.x * lv.x + lv.y * lv.y + lv.z * lv.z
          if (spdSq > 110.25) {
            const s = 10.5 / Math.sqrt(spdSq)
            impVec.x = lv.x * s
            impVec.y = lv.y * s
            impVec.z = lv.z * s
            p.body.setLinvel(impVec, true)
          }
        }
      }

      // Capture & pull enemy grenades and rockets straight into the black hole!
      let wellVaporized = false
      const grSnap = this._stepGrenades
      grSnap.length = 0
      for (let gIdx = 0; gIdx < this.grenades.length; gIdx++) grSnap.push(this.grenades[gIdx])
      for (let gIdx = grSnap.length - 1; gIdx >= 0; gIdx--) {
        const gr = grSnap[gIdx]
        if (!this.grenades.includes(gr)) continue
        const dx = wx - gr.pos.x
        const dy = wy - gr.pos.y
        const dz = wz - gr.pos.z
        const distSq = dx * dx + dy * dy + dz * dz
        if (distSq > pullRadiusSq) continue
        if (distSq < 0.7225) {
          this.grenadesIntercepted++
          this.detonateGrenade(gr, true)
          if (!this.singularities.includes(well)) {
            wellVaporized = true
            break
          }
          continue
        }
        const inv = 1 / Math.sqrt(distSq)
        const scale = 38 * pullStep * inv
        gr.vel.x += dx * scale
        gr.vel.y += dy * scale
        gr.vel.z += dz * scale
      }
      grSnap.length = 0
      if (wellVaporized) continue

      for (let rIdx = this.rockets.length - 1; rIdx >= 0; rIdx--) {
        const rk = this.rockets[rIdx]
        const dx = wx - rk.pos.x
        const dy = wy - rk.pos.y
        const dz = wz - rk.pos.z
        const distSq = dx * dx + dy * dy + dz * dz
        if (distSq > pullRadiusSq) continue
        if (distSq < 1.0) {
          this.rocketsIntercepted++
          this.detonateRocket(rk, true)
          continue
        }
        const inv = 1 / Math.sqrt(distSq)
        this._ammoScratchA.set(dx * inv, dy * inv, dz * inv)
        rk.dir.lerp(this._ammoScratchA, Math.min(1, pullStep * 8.5)).normalize()
      }

      // Pull & orbit ragdolls (both detached corpses and dead bots)
      for (let ci = 0; ci < this.corpses.length; ci++) {
        this.corpses[ci].ragdoll?.applyGravityPull(well.pos, pullRadius, 28, worldDt)
        this.corpses[ci].bisectRagdoll?.applyGravityPull(well.pos, pullRadius, 28, worldDt)
      }
      const singPullBotCount = this.bots.length
      for (let bi = 0; bi < singPullBotCount; bi++) {
        const b = this.bots[bi]
        if (b.ai.extracted) {
          if (well.directBot === b) well.directBot = undefined
          continue
        }
        if (!b.anatomy.alive) {
          if (well.directBot === b) well.directBot = undefined
          b.ragdoll?.applyGravityPull(well.pos, pullRadius, 28, worldDt)
          b.bisectRagdoll?.applyGravityPull(well.pos, pullRadius, 28, worldDt)
          continue
        }
        const bt = b.body.translation()
        const dx = wx - bt.x
        const dy = wy - bt.y
        const dz = wz - bt.z
        const distSq = dx * dx + dy * dy + dz * dz
        const isDirect = well.directBot === b && well.age >= well.directCrushDelay
        if (!isDirect && distSq > pullRadiusSq) continue

        // Drag living soldiers inexorably off cover toward the event horizon!
        const hLenSq = dx * dx + dz * dz
        const dist = Math.sqrt(distSq)
        if (hLenSq > 0.0025) {
          const invH = 1 / Math.sqrt(hLenSq)
          const pullStrength = 34 + (1 - Math.min(1, dist * invPullRadius)) * 28
          const stepMag = pullStrength * pullStep * invH
          b.velocity.x += dx * stepMag
          b.velocity.z += dz * stepMag
        }
        b.anatomy.stagger = Math.max(b.anatomy.stagger, 0.32)
        b.poseDirty = true
        b.burstLeft = 0
        b.ai.laserTime = 0
        b.ai.rocketWindup = 0
        b.ai.grenadeWindup = 0

        // Inner tidal crush core -> instant cataclysmic gravitational implosion!
        if (isDirect || distSq <= crushRadiusSq) {
          const bPos = this._ammoScratchA.set(bt.x, bt.y, bt.z)
          const crushDir =
            dist > 1e-4
              ? this._ammoScratchB.set(dx / dist, dy / dist, dz / dist)
              : this._ammoScratchB.set(0, 1, 0)
          const crushNorm = this._ammoScratchC.copy(crushDir).negate()
          this.syncBotPose(b, bPos, true)
          const intactLimbs: LimbZone[] = (['armR', 'armL', 'legR', 'legL'] as LimbZone[]).filter(
            (lz) => !b.anatomy.severed[lz],
          )
          if (intactLimbs.length > 0) {
            const severZone = intactLimbs[Math.floor(this.rand() * intactLimbs.length)]
            this.severLimb(
              b,
              severZone,
              crushDir,
              4.0,
              1.9 * this.archetype.goreScale * this.settings.gore,
              false,
              'singularity',
            )
          }
          this.applyAnatomicalHit(b, 'vitals', bPos, crushDir, crushNorm, new V(0, 0.24, 0.12), {
            limbDamage: 200,
            limbDismember: 'instant',
            headTrauma: 'pop',
            chestRupture: true,
            armorPen: 3.0,
            helmetDamage: 180,
            torsoDamage: 130,
            stagger: 1.0,
            impulse: 1.6,
            gorePower: 2.15,
            gibScale: 1.35,
            exitSplatter: true,
            impactStyle: 'railgun',
            weaponKind: 'singularity',
          })
          this.setHitFeedback('SINGULARITY · TIDAL IMPLOSION', true, false, 'critical')
          if (well.directBot === b) well.directBot = undefined
        }
      }
    }
    wellSnap.length = 0
  }

  /**
   * Simulate candidate grenade arcs (standard, flat indoor/doorway, high over-cover) before throwing.
   * Ensures trained enemy soldiers NEVER bounce grenades off walls/ceilings back onto themselves,
   * never throw through teammates, never drop frags danger-close to allies/HVT or open shrapnel lanes,
   * and never detonate fuel barrels beside their own squad.
   */
  private planSafeGrenadeThrow(
    b: Bot,
    targetPos: Vec,
    outOrigin: Vec,
    outVel: Vec,
    outLanding: Vec,
  ): boolean {
    const bp = b.body.translation()
    const eyeDrop = currentEyeDrop(b.loc, b.anatomy)
    this._grPlanChest.set(bp.x, bp.y + 0.44 - eyeDrop, bp.z)
    if (!b.anatomy.severed.armL) {
      b.model.forearms[1].getWorldPosition(outOrigin)
      outOrigin.y += 0.14
    } else {
      outOrigin.set(bp.x, bp.y + 0.52 - stanceDrop(b.anatomy), bp.z)
    }

    // Wall-clamp release hand from chest so grenades never spawn inside cover/walls behind a corner!
    this._grSimVel.copy(outOrigin).sub(this._grPlanChest)
    const handDist = this._grSimVel.length()
    if (handDist > 0.05) {
      this._grSimVel.divideScalar(handDist)
      const handWall = this.rayEnvironmentHit(this._grPlanChest, this._grSimVel, handDist + 0.16)
      if (handWall) {
        outOrigin
          .copy(this._grPlanChest)
          .addScaledVector(this._grSimVel, Math.max(0.12, handWall.timeOfImpact - 0.16))
      }
    }

    // Lead moving player (clamped against intervening walls so we never aim through solid rock/concrete)
    const profile = AI_PROFILES[this.settings.aiLevel]
    const leadVel = profile.smart ? this.squad.estPlayerVel : this.velocity
    const leadSec = this.settings.aiLevel === 'apex' ? 0.48 : 0.35
    this._grPlanAim.copy(targetPos)
    const lx = leadVel.x * leadSec
    const lz = leadVel.z * leadSec
    const leadLen = Math.hypot(lx, lz)
    if (leadLen > 0.15) {
      this._grSimVel.set(lx / leadLen, 0, lz / leadLen)
      const leadBlock = this.rayEnvironmentHit(targetPos, this._grSimVel, leadLen + 0.25)
      const scale = leadBlock ? Math.max(0, (leadBlock.timeOfImpact - 0.25) / leadLen) : 1
      this._grPlanAim.x += lx * scale
      this._grPlanAim.z += lz * scale
    }
    this._grPlanAim.y = Math.max(0.15, targetPos.y - 1.35)

    // Fast reject if target itself is already danger-close to an ally, HVT, or Player (for friendly throwers!)
    if (b.team === 'friendly') {
      const pPos = this.player.translation()
      if (
        Math.hypot(
          this._grPlanAim.x - pPos.x,
          this._grPlanAim.y - (pPos.y - 0.8),
          this._grPlanAim.z - pPos.z,
        ) < 6.4
      ) {
        this.lastGrenadeRejectReason = 'target_ally'
        return false
      }
    }
    for (let j = 0; j < this.bots.length; j++) {
      const other = this.bots[j]
      if (other === b || !other.anatomy.alive || other.ai.extracted || other.team !== b.team) continue
      const op = this._botPositions[j] ?? other.body.translation()
      const minD = other.ai.isHvt ? 8.8 : 5.4
      if (
        Math.hypot(this._grPlanAim.x - op.x, this._grPlanAim.y - (op.y - 0.8), this._grPlanAim.z - op.z) <
        minD
      ) {
        this.lastGrenadeRejectReason = 'target_ally'
        return false
      }
    }

    const fragSpec = GRENADE_SPECS.frag
    const fuse = 2.15
    const simDt = 1 / 30
    const toTargetX = this._grPlanAim.x - outOrigin.x
    const toTargetZ = this._grPlanAim.z - outOrigin.z
    let failReason: GrenadeRejectReason = 'off_target'

    for (const flightScale of [1.0, 0.76, 1.24]) {
      const candVel = computeGrenadeArc(outOrigin, this._grPlanAim, this.settings.gravity, flightScale)
      this._grSimPos.copy(outOrigin)
      this._grSimVel.copy(candVel)
      let t = 0
      let badFlight = false

      while (t < fuse) {
        const dtStep = Math.min(simDt, fuse - t)
        t += dtStep
        const bounced = this.stepGrenadePhysics(this._grSimPos, this._grSimVel, fragSpec, dtStep)

        // Reject immediate close-range ricochet off a ceiling, doorframe, or barrier back toward thrower!
        if (bounced && t < 0.34) {
          const dFromThrower = this._grSimPos.distanceTo(outOrigin)
          const headingBack = this._grSimVel.x * toTargetX + this._grSimVel.z * toTargetZ < 0
          if (dFromThrower < 2.8 && headingBack) {
            failReason = 'wall_bounce'
            badFlight = true
            break
          }
        }

        // Reject throwing directly into a teammate standing in front of the thrower
        if (t < 1.1) {
          for (let j = 0; j < this.bots.length; j++) {
            const other = this.bots[j]
            if (other === b || !other.anatomy.alive || other.ai.extracted || other.team !== b.team) continue
            const op = this._botPositions[j] ?? other.body.translation()
            if (
              this._grSimPos.y >= op.y - 0.95 &&
              this._grSimPos.y <= op.y + 0.95 &&
              Math.hypot(this._grSimPos.x - op.x, this._grSimPos.z - op.z) < 0.65
            ) {
              failReason = 'ally_flight'
              badFlight = true
              break
            }
          }
          if (badFlight) break
        }

        if (this._grSimVel.lengthSq() < 1e-6) break
      }

      if (badFlight) continue

      // Must actually land near the player target (didn't bounce off a wall/ceiling into nowhere)
      if (this._grSimPos.distanceTo(this._grPlanAim) > 6.2) {
        failReason = 'off_target'
        continue
      }

      // Self-safety: never bounce back near the thrower!
      if (
        Math.hypot(this._grSimPos.x - bp.x, this._grSimPos.y - (bp.y - 0.6), this._grSimPos.z - bp.z) < 5.0
      ) {
        failReason = 'self_close'
        continue
      }

      // Ally blast, shrapnel LOS & HVT safety check (current + predicted ally positions!)
      let allyEndangered = false
      if (b.team === 'friendly') {
        const pPos = this.player.translation()
        if (
          Math.hypot(this._grSimPos.x - pPos.x, this._grSimPos.y - pPos.y, this._grSimPos.z - pPos.z) < 6.6
        ) {
          failReason = 'ally_blast'
          allyEndangered = true
        }
      }
      for (let j = 0; j < this.bots.length && !allyEndangered; j++) {
        const other = this.bots[j]
        if (other === b || !other.anatomy.alive || other.ai.extracted || other.team !== b.team) continue
        const op = this._botPositions[j] ?? other.body.translation()
        const px = op.x + other.loc.velX * 0.55
        const pz = op.z + other.loc.velZ * 0.55
        const hardMin = other.ai.isHvt ? 9.5 : 6.2
        const dCur = Math.hypot(this._grSimPos.x - op.x, this._grSimPos.y - op.y, this._grSimPos.z - op.z)
        const dPred = Math.hypot(this._grSimPos.x - px, this._grSimPos.y - op.y, this._grSimPos.z - pz)
        if (dCur < hardMin || dPred < hardMin) {
          failReason = 'ally_blast'
          allyEndangered = true
          break
        }
        // Within open shrapnel corridor (6.2m..8.6m), only throw if hard cover shields our teammate!
        if (dCur < 8.6) {
          this._rkProbe.set(this._grSimPos.x, this._grSimPos.y + 0.25, this._grSimPos.z)
          this._rkChest.set(op.x, op.y + 0.25, op.z)
          if (this.hasEnvLos(this._rkProbe, this._rkChest)) {
            failReason = 'ally_shrapnel'
            allyEndangered = true
            break
          }
        }
      }
      if (allyEndangered) continue

      // Secondary fuel barrel safety check
      let barrelHazard = false
      for (let i = 0; i < this.props.length; i++) {
        const p = this.props[i]
        if (!p.isBarrel || p.destroyed || p.streamDisabled) continue
        const pp = p.body.translation()
        if (Math.hypot(pp.x - this._grSimPos.x, pp.y - this._grSimPos.y, pp.z - this._grSimPos.z) >= 4.0) {
          continue
        }
        for (let j = 0; j < this.bots.length; j++) {
          const other = this.bots[j]
          if (!other.anatomy.alive || other.ai.extracted || other.team !== b.team) continue
          const op = this._botPositions[j] ?? other.body.translation()
          if (Math.hypot(pp.x - op.x, pp.z - op.z) < 6.2) {
            failReason = 'barrel_ally'
            barrelHazard = true
            break
          }
        }
        if (barrelHazard) break
      }
      if (barrelHazard) continue

      outVel.copy(candVel)
      outLanding.copy(this._grSimPos)
      return true
    }

    this.lastGrenadeRejectReason = failReason
    return false
  }

  private spawnGrenade(b: Bot, targetPos: Vec, preOrigin?: Vec, preVel?: Vec, preLanding?: Vec) {
    const visual = this.fx.acquireGrenade('frag')
    if (!visual) return
    let origin: Vec
    let vel: Vec
    let predictedLanding: Vec | undefined
    if (preOrigin && preVel) {
      origin = preOrigin.clone()
      vel = preVel.clone()
      predictedLanding = preLanding?.clone()
    } else {
      origin = new V()
      if (!b.anatomy.severed.armL) {
        b.model.forearms[1].getWorldPosition(origin)
        origin.y += 0.14
      } else {
        origin.copy(b.body.translation())
        origin.y += 0.52 - stanceDrop(b.anatomy)
      }
      // Lead moving player (using observed squad velocity in Advanced/Apex) and preserve elevated rooftop landing heights!
      const profile = AI_PROFILES[this.settings.aiLevel]
      const leadVel = profile.smart ? this.squad.estPlayerVel : this.velocity
      const leadSec = this.settings.aiLevel === 'apex' ? 0.48 : 0.35
      const aimAt = targetPos.clone()
      aimAt.x += leadVel.x * leadSec
      aimAt.z += leadVel.z * leadSec
      aimAt.y = Math.max(0.15, targetPos.y - 1.35)
      vel = computeGrenadeArc(origin, aimAt, this.settings.gravity)
    }
    visual.root.position.copy(origin)
    this.grenades.push({
      visual,
      pos: origin.clone(),
      previous: origin.clone(),
      vel,
      rot: new V(9 + this.rand() * 5, (this.rand() - 0.5) * 8, 6 + this.rand() * 5),
      fuse: 2.15,
      maxFuse: 2.15,
      beepTimer: 0.25,
      owner: b.body,
      team: b.team,
      kind: 'frag',
      fromPlayer: false,
      blastRadius: 5.2,
      predictedLanding,
    })
    b.shootKick = 0.8
    const teamSquad = b.team === 'friendly' ? this.friendlySquad : this.squad
    teamSquad.lastGrenadeTime = this.worldTime
    this.telemetry.recordGrenadeFire(this.worldTime, b.role, origin, predictedLanding ?? targetPos)
    this.fx.audio.grenadeRelease(origin)
    this.fx.grenadeBeep(false, origin)
  }

  private detonateGrenade(gr: Grenade, intercepted = false) {
    const idx = this.grenades.indexOf(gr)
    if (idx === -1) return
    this.grenades.splice(idx, 1)
    this.fx.releaseGrenade(gr.visual)

    const blastPos = gr.pos.clone()
    const kind: GrenadeKind = gr.kind ?? 'frag'
    if (gr.fromPlayer && !intercepted && gr.throwOrigin && gr.predictedLanding) {
      this.telemetry.recordPlayerThrow(
        this.worldTime,
        kind,
        gr.throwOrigin,
        gr.predictedLanding,
        blastPos,
        gr.predictedPath ?? [],
      )
    }
    const radius = gr.blastRadius ?? this.effectiveGrenadeRadius(kind)
    this.detonateAtPoint(blastPos, kind, !!gr.fromPlayer, radius, intercepted, gr.owner, gr.team)
  }

  private detonateAtPoint(
    blastPos: Vec,
    kind: GrenadeKind,
    fromPlayer: boolean,
    radius: number,
    intercepted: boolean,
    owner?: R.RigidBody,
    team?: SoldierTeam,
  ) {
    if (kind === 'nova') {
      this.triggerNovaVaporization(blastPos, radius, {
        mega: false,
        fromPlayer,
        fromAirstrike: false,
        craterBase: false,
      })
    } else if (isHeGrenade(kind)) {
      this.detonateHeGrenade(blastPos, radius, intercepted)
    } else {
      this.detonateFragGrenade(blastPos, fromPlayer, intercepted, owner, team)
    }
    this.notifyMissionVipOfBlast(blastPos, Math.max(10.5, radius + 4.5))
  }

  private notifyMissionVipOfBlast(blastPos: Vec, triggerRadius: number) {
    if (!this.isMissionMode || this.mission.hvtEliminated || this.mission.failed) return
    const hvt = this.getHvtBot()
    if (hvt && vec(hvt.body.translation()).distanceTo(blastPos) < triggerRadius) {
      const views = this.buildMissionBotViews()
      if (this.mission.triggerVipBreakout('grenade', views, this.sector, blastPos)) {
        this.deployBreakoutSmoke()
        this.fx.audio.uiCue('vipBreakout')
        this.fx.radioChirp('flank')
        const hvtUpper = (this.sector.hvtName ?? 'Dr. Kestrel').toUpperCase()
        this.say(`BLAST NEAR SUITE  /  ${hvtUpper} BREAKING FOR ${this.mission.vipEvacLabel}`, 2.8)
      }
    }
  }

  /**
   * M-67 Fragment Grenade:
   * Fires 44 real 3D ballistic shrapnel rays blocked by walls/cover and evaluated against soldiers'
   * true anatomical hitboxes — does NOT auto-kill enemies unless a fragment actually connects with
   * their head or heart core (armored plates/helmets & cover can deflect or block shrapnel!).
   */
  private detonateFragGrenade(
    blastPos: Vec,
    fromPlayer: boolean,
    intercepted: boolean,
    owner?: R.RigidBody,
    team?: SoldierTeam,
  ) {
    const fragTeam: SoldierTeam = fromPlayer ? 'friendly' : (team ?? 'enemy')
    this.fx.burst(blastPos, 0xff7a22, 42, 12.5)
    this.fx.burst(blastPos, 0xffe488, 20, 8)
    const fragSurf = this.sector.openWorld
      ? this.sector.openWorld.terrain.sampleSurfaceWithCraters(blastPos.x, blastPos.z)
      : null
    const fragFloorY = fragSurf
      ? fragSurf.y
      : this.destruction.resolveTerrainFloorY(blastPos.x, blastPos.z, blastPos.y)
    const fragNorm = fragSurf ? new V(fragSurf.nx, fragSurf.ny, fragSurf.nz) : undefined
    this.fx.grenadeExplode(blastPos, fragFloorY, fragNorm)
    this.emitMissionNoise(blastPos, 34, true)

    const playerDist = blastPos.distanceTo(this.eye)
    if (playerDist < 12) {
      const closeness = 1 - playerDist / 12
      this.blastFlash = Math.max(this.blastFlash, closeness * 0.72)
      this.triggerJuice(intercepted ? 0.036 : 0, Math.max(0.18, closeness * 0.78))
    }

    // Enemy-thrown frag preserves close-range overpressure splash on player (friendly frags never hurt player!)
    if (!fromPlayer && fragTeam === 'enemy' && playerDist < 5.5 && !this.settings.god) {
      const falloff = 1 - playerDist / 5.5
      this.hurtPlayer(Math.round((20 + falloff * 48) * this.settings.enemyDamage), blastPos, true)
    }

    // Light environment wear: shatter nearby glass, lightly chip barriers, nudge close props
    const dBlastHits = this.destructibles.applyBlast(
      blastPos,
      fromPlayer ? 3.8 : 5.4,
      fromPlayer ? 'frag_shrapnel' : 'grenade',
    )
    this.handleBlastDestructibles(dBlastHits, blastPos, false)
    this.damageStrongholdBlast(blastPos, fromPlayer ? 5.2 : 5.8, 'grenade', undefined, fragTeam)

    for (const p of this.props) {
      if (p.destroyed || p.streamDisabled) continue
      const pPos = vec(p.body.translation())
      const d = pPos.clone().sub(blastPos)
      const dist = d.length()
      if (dist > 4.8 || dist < 1e-4) continue
      const falloff = 1 - dist / 4.8
      const dirToProp = d.clone().divideScalar(dist)
      if (dist < (fromPlayer ? 2.4 : 4.0)) {
        const hitPt = pPos.clone().addScaledVector(dirToProp, -(p.isBarrel ? 0.37 : 0.6))
        this.applyEnvironmentImpact(
          hitPt,
          dirToProp.clone().negate(),
          dirToProp,
          p.body.collider(0),
          fromPlayer ? 'frag_shrapnel' : 'grenade',
          { power: falloff, playAudio: false, reducedParticles: true },
        )
        if (p.destroyed) continue
      }
      d.divideScalar(dist)
      d.y += 0.35
      p.body.applyImpulse(d.normalize().multiplyScalar((fromPlayer ? 8 : 13) * falloff * p.body.mass()), true)
    }

    for (const c of this.corpses) {
      c.ragdoll?.applyBlastImpulse(blastPos, 5.2, 8)
      c.bisectRagdoll?.applyBlastImpulse(blastPos, 5.2, 8)
    }
    this.blastFrozenStatues(blastPos, 4.6, 'grenade', intercepted)

    // Sync poses of all nearby alive bots before running 3D ballistic fragment raycasts!
    const spec = GRENADE_SPECS.frag
    const fragCount = spec.fragmentCount ?? 44
    const fragRange = spec.fragmentRange ?? 12.0
    const fragOrigin = new V(blastPos.x, Math.max(0.22, blastPos.y + 0.14), blastPos.z)
    const candidateBots: Bot[] = []
    for (const b of this.bots) {
      if (b.ai.extracted) continue
      if (!b.anatomy.alive) {
        b.ragdoll?.applyBlastImpulse(blastPos, 5.4, 9)
        b.bisectRagdoll?.applyBlastImpulse(blastPos, 5.4, 9)
        continue
      }
      const bPos = vec(b.body.translation())
      const dist = bPos.distanceTo(fragOrigin)
      if (dist <= fragRange + 1.0) {
        this.syncBotPose(b, bPos, true)
        candidateBots.push(b)
      }
      // Close-range concussive stagger/flinch (<3.5m for friendly frag edge, <2.2m for player/intercepted frag)
      const staggerRad = fromPlayer || intercepted ? 2.2 : 3.5
      if (dist < staggerRad && (fromPlayer || intercepted || b.body !== owner)) {
        const pushDir = bPos.clone().sub(blastPos)
        if (pushDir.lengthSq() > 1e-4) pushDir.normalize()
        else pushDir.set(0, 0, 1)
        const closeness = 1 - dist / staggerRad
        b.anatomy.stagger = Math.max(b.anatomy.stagger, (fromPlayer || intercepted ? 0.45 : 0.36) * closeness)
        b.anatomy.staggerDir.copy(pushDir)
        if (!fromPlayer && !intercepted) {
          b.ai.flinchDuck = Math.max(b.ai.flinchDuck, 0.5 + closeness * 0.45)
          b.ai.suppression = Math.min(1, b.ai.suppression + 0.3 * closeness)
          this.telemetry.recordEnemyFfBlock(this.worldTime, 'frag', bPos)
        }
        b.poseDirty = true
      }
    }

    // Fire 44 physical Fibonacci-sphere ballistic shrapnel rays with deterministic-seeded angular twist!
    const goldenAngle = Math.PI * (3 - Math.sqrt(5))
    const yawTwist = (blastPos.x * 13.7 + blastPos.z * 7.3 + this.worldTime * 5.1) % (Math.PI * 2)
    let playerFragDamage = 0
    let envSparks = 0

    for (let i = 0; i < fragCount; i++) {
      // Bias slightly upward (-0.22 .. +0.86) so fragments fan out across chest/head heights instead of burying in floor
      const u = (i + 0.5) / fragCount
      const sy = -0.22 + u * 1.08
      const rHoriz = Math.sqrt(Math.max(0.01, 1 - sy * sy))
      const theta = i * goldenAngle + yawTwist
      const dir = new V(Math.cos(theta) * rHoriz, sy, Math.sin(theta) * rHoriz).normalize()

      const envHit = this.rayEnvironment(fragOrigin, dir, fragRange)
      const envDist = envHit ? envHit.timeOfImpact : fragRange

      // Check player self-shrapnel hit (blocked by cover!)
      if (fromPlayer && !this.settings.god && playerDist < envDist && playerDist > 0.2) {
        const toPlayer = this.eye.clone().sub(fragOrigin)
        const proj = toPlayer.dot(dir)
        if (proj > 0 && proj < envDist) {
          const perpSq = toPlayer.lengthSq() - proj * proj
          if (perpSq < 0.42 * 0.42) playerFragDamage += 14
        }
      }

      // Check closest anatomical hit on any living soldier BEFORE wall/cover distance!
      // (Un-intercepted AI frags hurt opposing-team bots while sparing teammates; player frags & intercepts follow friendlyFire!)
      let bestBot: Bot | undefined
      let bestHit: ReturnType<typeof raycastAnatomy> | undefined
      let bestDist = envDist
      for (const b of candidateBots) {
        if (!b.anatomy.alive) continue
        if (!fromPlayer && !intercepted && b.team === fragTeam) continue
        if (fromPlayer && b.team === 'friendly' && !this.settings.friendlyFire) continue
        // Fast bounding-sphere reject around bot torso
        const bPos = vec(b.body.translation())
        const toB = bPos.clone().sub(fragOrigin)
        const proj = toB.dot(dir)
        if (proj < -0.5 || proj > bestDist + 0.6) continue
        const perpSq = toB.lengthSq() - proj * proj
        if (perpSq > 1.25 * 1.25) continue
        const hit = raycastAnatomy(fragOrigin, dir, bestDist, b.model, b.anatomy, 0, 0, false, true)
        if (hit && hit.distance < bestDist) {
          bestDist = hit.distance
          bestBot = b
          bestHit = hit
        }
      }

      if (bestBot && bestHit) {
        const endPt = bestHit.point
        this.fx.line(fragOrigin, endPt, 0xffaa42, 0.009, 0.14)
        this.applyAnatomicalHit(bestBot, bestHit.zone, endPt, dir, bestHit.normal, bestHit.localPoint, {
          limbDamage: 30,
          limbDismember: 'none',
          headTrauma: 'intact',
          chestRupture: false,
          armorPen: 0.65,
          helmetDamage: 24,
          torsoDamage: 18,
          stagger: 0.34,
          impulse: Math.max(1.2, (1 - bestDist / fragRange) * 4.5),
          gorePower: 0.85,
          gibScale: 0.12,
          exitSplatter: false,
          impactStyle: 'ballistic',
          hitPartObj: bestHit.partObj,
          hitSubPart: bestHit.subPart,
          blastOrigin: blastPos,
          weaponKind: 'frag_shrapnel',
          fromPlayer: fromPlayer || intercepted,
          attackerTeam: fromPlayer || intercepted ? 'friendly' : fragTeam,
          aiDamage: 26,
        })
      } else if (envHit) {
        const endPt = fragOrigin.clone().addScaledVector(dir, envDist)
        if (i % 2 === 0) this.fx.line(fragOrigin, endPt, 0xff8c36, 0.008, 0.11)
        if (envSparks < 12) {
          envSparks++
          const n = vec(envHit.normal)
          this.applyEnvironmentImpact(endPt, n, dir, envHit.collider, 'frag_shrapnel', {
            power: Math.max(0.25, 1 - envDist / fragRange),
            playAudio: false,
            reducedParticles: true,
            attackerTeam: fromPlayer || intercepted ? 'friendly' : fragTeam,
          })
        }
      } else if (i % 3 === 0) {
        this.fx.line(
          fragOrigin,
          fragOrigin.clone().addScaledVector(dir, fragRange * 0.72),
          0xff8c36,
          0.007,
          0.09,
        )
      }
    }

    if (playerFragDamage > 0 && !this.settings.god) {
      this.hurtPlayer(Math.min(72, playerFragDamage), blastPos, true)
    }

    // Legacy mid-air intercept heroism: shooting an enemy grenade right beside its thrower rewards with close blast kill!
    if (intercepted && !fromPlayer) {
      for (const b of candidateBots) {
        if (!b.anatomy.alive) continue
        const bPos = vec(b.body.translation())
        const dist = bPos.distanceTo(blastPos)
        if (dist > 3.2) continue
        const unit = bPos.clone().sub(blastPos).normalize()
        this.applyAnatomicalHit(b, 'vitals', bPos, unit, unit.clone().negate(), new V(0, 0.2, 0.14), {
          limbDamage: 120,
          limbDismember: 'instant',
          headTrauma: 'pop',
          chestRupture: dist < 2.2,
          armorPen: 1.5,
          helmetDamage: 100,
          torsoDamage: 80,
          stagger: 0.75,
          impulse: 11,
          gorePower: 1.6,
          gibScale: 0.9,
          exitSplatter: true,
          impactStyle: 'blast',
          blastOrigin: blastPos,
          weaponKind: 'grenade',
        })
      }
    }
  }

  /** Wake sleeping dynamic crates/barrels & resting ragdolls when ground or upper decks are carved/collapsed beneath them! */
  private wakeDynamicBodiesNear(center: Vec, radius: number) {
    const rSq = radius * radius
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i]
      if (p.destroyed || p.streamDisabled) continue
      const pos = p.body.translation()
      const dx = pos.x - center.x
      const dy = pos.y - center.y
      const dz = pos.z - center.z
      if (dx * dx + dy * dy + dz * dz <= rSq) {
        p.body.wakeUp()
        p.sleepSynced = false
      }
    }
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (b.anatomy.alive || !b.ragdoll) continue
      const dx = b.corpsePos.x - center.x
      const dy = b.corpsePos.y - center.y
      const dz = b.corpsePos.z - center.z
      if (dx * dx + dy * dy + dz * dz <= rSq) {
        b.ragdoll.wakeUp()
        b.bisectRagdoll?.wakeUp()
      }
    }
    for (let i = 0; i < this.corpses.length; i++) {
      const c = this.corpses[i]
      if (!c.ragdoll) continue
      const dx = c.corpsePos.x - center.x
      const dy = c.corpsePos.y - center.y
      const dz = c.corpsePos.z - center.z
      if (dx * dx + dy * dy + dz * dz <= rSq) {
        c.ragdoll.wakeUp()
        c.bisectRagdoll?.wakeUp()
      }
    }
  }

  /**
   * Unified structural carving, connectivity collapse, window-frame/fixture/barrier support synchronization,
   * nav carving, decal/gore pruning, collapse VFX, and dynamic prop wakeup!
   */
  private applyStructuralDestruction(
    center: Vec,
    radius: number,
    mode: 'he' | 'nova',
    opts?: {
      heavyRubble?: boolean
      mega?: boolean
      skipCarve?: boolean
      skipGround?: boolean
      playCrumbleAudio?: boolean
    },
  ): { wallsBreached: number; groundCratered: boolean; groundRadius: number; collapsedCount: number } {
    let wallsBreached = 0
    let groundCratered = false
    let groundRadius = 0
    let collapsedCount = 0

    if (!opts?.skipCarve) {
      let externalGround: { floorY: number; groundRadius: number } | undefined
      let scatterDestroyedBoulders = 0
      if (this.sector.openWorld) {
        const baseTerrY = sampleTerrainHeight(center.x, center.z)
        const terrY = this.sector.openWorld.terrain.sampleHeightWithCraters(center.x, center.z)
        if (!opts?.skipGround && center.y - radius <= terrY + 0.85) {
          const dyTerr = Math.max(0, center.y - baseTerrY)
          const rHoriz =
            dyTerr < radius ? Math.sqrt(Math.max(0, radius * radius - dyTerr * dyTerr)) : radius * 0.55
          const craterR = mode === 'nova' ? Math.max(2.2, rHoriz) : Math.max(2.2, rHoriz * 1.12)
          const depth =
            mode === 'nova' ? Math.min(4.8, craterR * 0.56) : Math.min(2.8, craterR * 0.36)
          this.sector.openWorld.stampTerrainCrater(center.x, center.z, craterR, depth, mode)
          // Use uncratered base elevation for `externalGround.floorY` so overlapping blasts inside an
          // existing base crater still match the base apron `slabGroup` (`padY + 0.02`) shader plane!
          externalGround = { floorY: baseTerrY, groundRadius: craterR }
        }
        const scRes = this.sector.openWorld.scatter.applyBlast(center, radius, mode)
        scatterDestroyedBoulders = scRes.bouldersDestroyed
        for (let i = 0; i < scRes.destroyedColliderHandles.length; i++) {
          this.fx.clearDecalsForOwner(scRes.destroyedColliderHandles[i])
        }
        for (let i = 0; i < scRes.destroyedPositions.length; i++) {
          const sp = scRes.destroyedPositions[i]
          if (mode === 'nova') {
            this.fx.vaporizeMotes(sp, 8)
          } else {
            this.fx.spawnDebris(sp, new V(0, 1, 0), 0x8a5b3c, 6, 8.5, 1.1, sp.y - 0.5)
          }
        }
      }

      const carveRes = this.destruction.applyCarve(center, radius, mode, {
        heavyRubble: opts?.heavyRubble,
        mega: opts?.mega,
        skipGround: opts?.skipGround,
        externalGround,
      })
      wallsBreached = carveRes.wallsBreached
      groundCratered = carveRes.groundCratered || !!externalGround
      groundRadius = Math.max(carveRes.groundRadius, externalGround ? externalGround.groundRadius : 0)
      collapsedCount = carveRes.collapsed.length

      if (this.sector.openWorld && (scatterDestroyedBoulders > 0 || wallsBreached > 0 || collapsedCount > 0)) {
        this.sector.openWorld.worldNav.invalidateSlidingWindow()
      }

      if (mode === 'he') {
        this.heWallsBreached += wallsBreached
      }
      if (wallsBreached > 0) {
        this.nav.carveBlastOpening(center, mode === 'nova' ? radius : radius * 0.95)
      }
      const clearR = mode === 'nova' ? radius + 0.15 : radius * 0.92
      this.fx.clearDecalsInSphere(center, clearR)
      this.gore.clearInSphere(center, clearR)

      let collapseVfxBudget = 5
      for (let i = 0; i < carveRes.collapsed.length; i++) {
        const piece = carveRes.collapsed[i]
        const span = Math.max(piece.size.x, piece.size.y, piece.size.z)
        this.nav.carveBlastOpening(piece.center, Math.max(1.2, Math.max(piece.size.x, piece.size.z) * 0.55))
        this.fx.clearDecalsInSphere(piece.center, span * 0.65)
        this.gore.clearInSphere(piece.center, span * 0.65)
        this.wakeDynamicBodiesNear(piece.center, span * 0.8 + 2.2)
        if (piece.wasVaporized) {
          this.fx.vaporizeMotes(piece.center, 14)
        } else if (collapseVfxBudget > 0) {
          collapseVfxBudget--
          this.fx.structureCollapseVfx(piece.center, piece.size, piece.material)
        }
      }

      if (mode === 'he' && (wallsBreached > 0 || collapsedCount > 0) && opts?.playCrumbleAudio !== false) {
        this.fx.audio.concreteCrumble(true, center)
      }
    }

    // Sync window frames (whole-frame collapse on HE/lost support, razor edge-shear on supported Nova graze),
    // mounted lamps/beacons, and crater-conforming Jersey barriers!
    const dSync = this.destructibles.syncAfterStructuralBlast(
      center,
      radius,
      mode,
      (x, y, z, pad, incVis) => this.destruction.hasSolidSupportAt(x, y, z, pad, incVis),
      (x, z) => this.destruction.sampleGroundSurface(x, z),
    )

    for (let i = 0; i < dSync.collapsedGlassFrames.length; i++) {
      const gf = dSync.collapsedGlassFrames[i]
      this.fx.clearDecalsForOwner(gf.colliderHandle)
      this.purgeGoreForDestructible(gf.colliderHandle)
      if (gf.vaporized) {
        this.fx.vaporizeMotes(gf.center, 10)
      } else {
        const blastDir = gf.center.clone().sub(center)
        if (blastDir.lengthSq() > 1e-4) blastDir.normalize()
        this.fx.windowFrameCollapseVfx(gf.center, gf.normal, gf.width, gf.height, gf.hadGlass, blastDir)
      }
    }
    for (let i = 0; i < dSync.shearedGlassPanes.length; i++) {
      const sp = dSync.shearedGlassPanes[i]
      this.fx.clearDecalsForOwner(sp.colliderHandle)
      this.purgeGoreForDestructible(sp.colliderHandle)
      this.fx.vaporizeMotes(sp.center, 6)
    }
    for (let i = 0; i < dSync.collapsedFixtures.length; i++) {
      const fxItem = dSync.collapsedFixtures[i]
      this.fx.clearDecalsForOwner(fxItem.colliderHandle)
      if (fxItem.vaporized) {
        this.fx.vaporizeMotes(fxItem.center, 6)
      } else {
        this.fx.fixturePopVfx(fxItem.center)
      }
    }
    if (dSync.barriersChanged) {
      this.syncNavBarriers()
    }

    if (groundCratered || wallsBreached > 0 || collapsedCount > 0) {
      this.wakeDynamicBodiesNear(center, radius + 4.5)
    }

    return { wallsBreached, groundCratered, groundRadius, collapsedCount }
  }

  /**
   * M-99 High Explosive Grenade (configurable blast radius):
   * Catastrophic concussive shockwave that physically breaches static walls & shipping containers,
   * collapses unsupported superstructures & window frames, craters the ground, demolishes barriers/crates,
   * chain-detonates fuel barrels, and violently obliterates soldiers & ragdolls inside the blast wave!
   */
  private detonateHeGrenade(blastPos: Vec, radius: number, intercepted: boolean) {
    const heFloorY = this.sector.openWorld
      ? this.sector.openWorld.terrain.sampleHeightWithCraters(blastPos.x, blastPos.z)
      : this.destruction.resolveTerrainFloorY(blastPos.x, blastPos.z, blastPos.y)
    this.fx.heGrenadeExplode(blastPos, radius, heFloorY)
    this.emitMissionNoise(blastPos, Math.max(44, radius * 7), true)

    // 1. Real 3D Environment Demolition + Structural Collapse + Window Frame / Barrier / Fixture Support Sync!
    this.applyStructuralDestruction(blastPos, radius, 'he')

    // 2. Demolish destructible Jersey barriers, shatter wide glass, and pop light fixtures!
    const dBlastHits = this.destructibles.applyBlast(blastPos, radius * 1.15, 'he_grenade')
    this.handleBlastDestructibles(dBlastHits, blastPos, true)
    this.damageStrongholdBlast(blastPos, radius * 1.25, 'he_grenade')

    // 3. Obliterate crates & instantaneously chain-detonate pressurized fuel barrels!
    for (const p of this.props) {
      if (p.destroyed || p.streamDisabled) continue
      const pPos = vec(p.body.translation())
      const d = pPos.clone().sub(blastPos)
      const dist = d.length()
      if (dist > radius * 1.45) continue
      const dirToProp = dist > 1e-4 ? d.clone().divideScalar(dist) : new V(0, 1, 0)
      if (dist <= radius * 1.05) {
        if (p.isBarrel) {
          this.explodeBarrel(p, { skipCarve: true })
        } else {
          p.destroyed = true
          p.hp = 0
          p.stage = 3
          this.syncPropStageVisuals(p)
          this.fx.crateDestroyVfx(pPos, dirToProp, 'thermal')
        }
      } else {
        const falloff = 1 - (dist - radius) / Math.max(0.5, radius * 0.45)
        dirToProp.y += 0.55
        p.body.applyImpulse(dirToProp.normalize().multiplyScalar(22 * falloff * p.body.mass()), true)
      }
    }

    // 4. Camera concussion shake, visor dust, flash & danger-close player blast damage
    const playerDist = blastPos.distanceTo(this.eye)
    const feelDist = Math.max(20, radius * 3.6)
    if (playerDist < feelDist) {
      const closeness = 1 - playerDist / feelDist
      this.blastFlash = Math.max(this.blastFlash, closeness * 1.0)
      this.lensDust = Math.min(1, Math.max(this.lensDust, closeness * 0.85))
      this.triggerJuice(intercepted ? 0.042 : 0.024, Math.min(1.0, Math.max(0.35, closeness * 1.15)))
    }
    if (playerDist <= radius * 1.12 && !this.settings.god) {
      const falloff = 1 - playerDist / (radius * 1.12)
      this.hurtPlayer(Math.round(35 + falloff * 115), blastPos, true)
    }

    // 5. Violently launch corpses, shatter cryo statues & devastate every living soldier caught in the concussive wave!
    this.blastFrozenStatues(blastPos, radius * 1.2, 'he_grenade', true)
    for (const c of this.corpses) {
      c.ragdoll?.applyBlastImpulse(blastPos, radius * 1.45, 24)
      c.bisectRagdoll?.applyBlastImpulse(blastPos, radius * 1.45, 24)
    }
    const heBotCount = this.bots.length
    for (let bi = 0; bi < heBotCount; bi++) {
      const b = this.bots[bi]
      if (b.ai.extracted) continue
      if (!b.anatomy.alive) {
        b.ragdoll?.applyBlastImpulse(blastPos, radius * 1.45, 24)
        b.bisectRagdoll?.applyBlastImpulse(blastPos, radius * 1.45, 24)
        continue
      }
      const bPos = vec(b.body.translation())
      const d = bPos.clone().sub(blastPos)
      const dist = d.length()
      if (dist > radius * 1.2) continue
      const unit = dist > 1e-4 ? d.divideScalar(dist) : new V(0, 1, 0)
      this.syncBotPose(b, bPos, true)
      const coreHit = dist <= radius * 0.88
      const falloff = Math.max(0.2, 1 - dist / (radius * 1.2))
      this.applyAnatomicalHit(b, 'vitals', bPos, unit, unit.clone().negate(), new V(0, 0.2, 0.14), {
        limbDamage: coreHit ? 220 : 120,
        limbDismember: coreHit ? 'instant' : 'sustained',
        headTrauma: coreHit ? 'pop' : 'intact',
        chestRupture: coreHit,
        armorPen: coreHit ? 2.8 : 1.75,
        helmetDamage: coreHit ? 220 : 110,
        torsoDamage: coreHit ? 140 : 75,
        stagger: 1.0,
        impulse: Math.max(9, falloff * 24),
        gorePower: coreHit ? 2.1 : 1.5,
        gibScale: coreHit ? 1.45 : 0.8,
        exitSplatter: coreHit,
        impactStyle: 'blast',
        blastOrigin: blastPos,
        weaponKind: 'he_grenade',
      })
    }
  }

  /**
   * Forever War Nova Vaporization Engine (shared by BOTH M-1000 Nova Grenade AND LD-9 Nova Bomb Airstrike!):
   * Burns an exact sphere of radius `radius`: literally NOTHING inside `dist <= radius` exists afterward
   * (walls, floors, barriers, glass, props, corpses, gore, living soldiers, rockets — completely vaporized!).
   * Entities strictly outside `dist > radius` suffer ZERO vaporization damage!
   */
  triggerNovaVaporization(
    center: Vec,
    radius: number,
    opts: { mega: boolean; fromPlayer: boolean; fromAirstrike: boolean; craterBase?: boolean },
  ) {
    const R = Math.max(1.5, radius)
    this.fx.novaExplode(center, R, opts.mega)
    this.emitMissionNoise(center, opts.mega ? 68 : Math.max(40, R * 7), true)

    // 1. Completely erase barrier segments & center-engulfed destructibles inside `R`
    const dv = this.destructibles.vaporizeSphere(center, R)
    if (dv.barriersVaporized > 0) this.syncNavBarriers()
    for (const h of dv.vaporizedHandles) {
      this.fx.clearDecalsForOwner(h)
      this.purgeGoreForDestructible(h)
    }

    // 2. Exact mathematical spherical carving, structural collapse, Nova edge-shearing on supported windows,
    //    unsupported frame/fixture cleanup & crater-conforming barrier grounding!
    //    (carve skipped when craterBase replaces the entire compound with its colossal sculpted obsidian crater!)
    if (!opts.craterBase) {
      this.applyStructuralDestruction(center, R, 'nova')
    } else {
      this.fx.clearDecalsInSphere(center, R + 0.15)
      this.gore.clearInSphere(center, R + 0.15)
    }
    if (this.sector.stronghold) {
      const subDestroyed = this.sector.stronghold.destroyInZone(center, R + 0.8, this.fx)
      for (const sh of subDestroyed) this.handleSubsystemHit(sh)
    }

    // 3. Completely vaporize dynamic props inside the exact sphere (NO messy secondary barrel explosions!)
    for (const prop of this.props) {
      if (prop.destroyed) continue
      const pPos = vec(prop.body.translation())
      const pad = prop.isBarrel ? 0.36 : 0.56
      if (pPos.distanceTo(center) > R + pad) continue
      if (this.held === prop) this.held = undefined
      prop.destroyed = true
      prop.hp = 0
      prop.stage = 3
      prop.ignitedFuse = 0
      prop.leaks.length = 0
      this.syncPropStageVisuals(prop)
      this.fx.vaporizeMotes(pPos, 8)
    }

    // 4. Vaporize any other in-flight grenades, rockets, bolter rounds, or singularities inside the sphere!
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const other = this.grenades[i]
      if (other.pos.distanceTo(center) <= R) {
        this.fx.releaseGrenade(other.visual)
        this.grenades.splice(i, 1)
      }
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const rk = this.rockets[i]
      if (rk.pos.distanceTo(center) <= R) {
        this.fx.releaseRocket(rk.visual)
        this.rockets.splice(i, 1)
      }
    }
    for (let i = this.bolters.length - 1; i >= 0; i--) {
      const bl = this.bolters[i]
      if (bl.pos.distanceTo(center) <= R) {
        this.fx.releaseBolter(bl.visual)
        this.bolters.splice(i, 1)
      }
    }
    for (let i = this.novaDrones.length - 1; i >= 0; i--) {
      const dr = this.novaDrones[i]
      if (dr.launched && dr.pos.distanceTo(center) <= R) {
        this.fx.releaseNovaDrone(dr.visual)
        this.novaDrones.splice(i, 1)
      }
    }
    for (let i = this.singularities.length - 1; i >= 0; i--) {
      const well = this.singularities[i]
      if (well.pos.distanceTo(center) <= R) {
        this.fx.releaseSingularity(well.visual)
        this.singularities.splice(i, 1)
      }
    }

    // 5. Vaporize detached corpses & frozen statues completely out of existence inside `dist <= R`!
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i]
      if (c.corpsePos.distanceTo(center) <= R + 0.35) {
        this.fx.vaporizeMotes(c.corpsePos, 10)
        this.destroyFrozenCollider(c)
        c.ragdoll?.destroy()
        c.ragdoll = undefined
        this.gore.clearWoundsFor(c.model.root)
        this.scene.remove(c.model.root, c.shade)
        disposeSoldier(c.model)
        c.shade.geometry.dispose()
        this.corpses.splice(i, 1)
      }
    }

    // 6. Vaporize living soldiers AND dead bot ragdolls strictly inside the exact sphere
    //    (run BEFORE executeBaseCratering so Nova Bomb vaporizes garrison + HVT cleanly with zero corpses!)
    let vaporizedLivingCount = 0
    const novaBotCount = this.bots.length
    for (let bi = 0; bi < novaBotCount; bi++) {
      const b = this.bots[bi]
      if (b.ai.extracted) continue
      if (!b.anatomy.alive) {
        if (!b.corpseCleared && b.corpsePos.distanceTo(center) <= R + 0.35) {
          this.fx.vaporizeMotes(b.corpsePos, 10)
          this.expireDeadBotCorpse(b)
        }
        continue
      }
      const bPos = vec(b.body.translation())
      // Exact shortest distance from Nova center to the soldier's vertical body segment (feet..head)
      const feetY = bPos.y - 0.92
      const headY = bPos.y + 0.72
      const clampedY = Math.max(feetY, Math.min(headY, center.y))
      const bodyDist = Math.hypot(bPos.x - center.x, clampedY - center.y, bPos.z - center.z)
      if (bodyDist <= R) {
        if (b.team === 'friendly' && opts.fromPlayer && !this.settings.friendlyFire) continue
        this.vaporizeBot(b, bPos, opts.fromAirstrike)
        vaporizedLivingCount++
      }
    }

    // 7. Optional base cratering swap (after garrison vaporization so no bloody ragdolls are left!)
    const alreadyCratered = this.territory.active
      ? !!this.pendingCraterBaseId && !!this.sector.isBaseCrateredAt?.(this.pendingCraterBaseId)
      : !!this.sector.isBaseCratered?.()
    if (opts.craterBase && !alreadyCratered) {
      this.executeBaseCratering('nova')
    }

    if (vaporizedLivingCount > 0) {
      this.hit = 0.28
      this.hitKind = 'critical'
      this.lethal = true
      this.hitCallout = vaporizedLivingCount > 1 ? `VAPORIZED ×${vaporizedLivingCount}` : 'VAPORIZED'
      this.hitCalloutTimer = 1.25
    }

    // 8. Retina glare flash + exact-boundary player vaporization check!
    const playerPos = vec(this.player.translation())
    const pFeetY = playerPos.y - this.capsuleHalfH - CAPSULE_RADIUS
    const pHeadY = Math.max(pFeetY, this.eye.y + 0.14)
    const pClampedY = Math.max(pFeetY, Math.min(pHeadY, center.y))
    const playerCapsuleDist = Math.hypot(playerPos.x - center.x, pClampedY - center.y, playerPos.z - center.z)

    const glareDist = opts.mega ? Math.max(75, R * 4.5) : Math.max(18, R * 3.8)
    if (playerCapsuleDist < glareDist) {
      const closeness = 1 - playerCapsuleDist / glareDist
      this.blastFlash = Math.max(this.blastFlash, Math.min(1.0, (opts.mega ? 1.0 : 0.82) * closeness + 0.15))
      this.triggerJuice(opts.mega ? 0.036 : 0.02, Math.min(0.85, closeness * (opts.mega ? 0.85 : 0.55)))
    }
    if (playerCapsuleDist <= R && !this.settings.god) {
      // Standing inside the Nova sphere vaporizes the player too; standing outside R takes ZERO damage!
      this.hurtPlayer(250, center, true)
    }
  }

  /** Completely erase a living soldier from existence inside a Nova sphere (zero corpse, zero ragdoll, zero blood!). */
  private vaporizeBot(b: Bot, pos: Vec, fromAirstrike: boolean) {
    b.anatomy.alive = false
    b.anatomy.headIntact = false
    b.anatomy.clotFlash = 0
    b.hp = 0
    b.burstLeft = 0
    b.muzzleTimer = 0
    b.ai.coverId = -1
    b.ai.coverCrouch = 0
    b.ai.laserTime = 0
    b.ai.rocketWindup = 0
    b.ai.grenadeWindup = 0
    b.ai.qrfCallTimer = 0
    b.ai.fastRopeTimer = 0
    b.model.muzzleFlash.visible = false
    b.collider.setEnabled(false)
    b.collider.setCollisionGroups(0)
    b.collider.setSolverGroups(0)
    b.body.setEnabled(false)
    b.ragdoll?.destroy()
    b.ragdoll = undefined
    this.gore.clearWoundsFor(b.model.root)
    b.model.root.visible = false
    b.shade.visible = false
    b.marker.hidden = true
    b.corpsePos.copy(pos)
    b.corpseAge = 0
    b.corpseCleared = true
    // Nova-vaporized reinforcement bots must be pruned from `this.bots` — the top-of-tick
    // barrier defers removal only while the bot is the active HUD `lastHit` target (<= 4.6s)!
    if (b.isReinforcement) this._pendingEnemyReinforcementPrune = true
    b.dead = b.team === 'friendly' || b.isReinforcement ? Infinity : Math.max(0, this.settings.respawnTime)

    this.fx.vaporizeMotes(pos, 16)
    if (b.team === 'friendly') {
      this.friendlyCasualties++
      this.say(`ALLY DOWN  /  ${b.spec.label}`, 1.6)
      return
    }
    this.kills++
    this.vitalKills++
    this.novaVaporizations++
    this.focus = Math.min(this.archetype.btMaxFocus, this.focus + this.archetype.btKillRefund)

    if (this.isMissionMode) {
      const views = this.buildMissionBotViews()
      if (this.territory.active) {
        const tk = this.territory.onBotKilled(b.ai.baseId, this.eye, pos, true, false, views, this.sector)
        if (tk.spawnReservesBaseId) this.spawnTerritoryBaseReserves(tk.spawnReservesBaseId)
      } else {
        const mKill = this.mission.onBotKilled(
          { isHvt: b.ai.isHvt, zone: b.ai.zone, role: b.role },
          true,
          views,
          this.sector,
          this.eye,
          fromAirstrike,
          { victimPos: pos, loudKill: true },
        )
        const hvtUpper = (this.sector.hvtName ?? 'Dr. Kestrel').toUpperCase()
        const hvtRoleUpper = (this.sector.hvtTitle ?? 'DIRECTOR').toUpperCase()
        if (mKill.hvtDone) {
          this.fx.audio.uiCue('objectiveDone')
          this.say(
            mKill.exfilUnlocked
              ? `${hvtRoleUpper} VAPORIZED  /  PROCEED TO EXTRACTION PAD`
              : `HVT VAPORIZED  /  ${hvtUpper} ERASED`,
            2.8,
          )
        } else if (mKill.vipBreakout) {
          this.deployBreakoutSmoke()
          this.fx.audio.uiCue('vipBreakout')
          this.fx.radioChirp('flank')
          this.say(`VIP BODYGUARD VAPORIZED  /  ${hvtUpper} BREAKING FOR ${this.mission.vipEvacLabel}`, 2.8)
        } else if (mKill.exfilUnlocked) {
          this.fx.audio.uiCue('objectiveDone')
          this.say('OBJECTIVES COMPLETE  /  PROCEED TO EXTRACTION PAD', 2.8)
        }
      }
    }
  }

  /** Raycast forward up to 320m for LD-9 Valkyrie laser target painting (falls back to y=0 ground plane!) */
  private resolveDesignatorPoint(): Vec | null {
    const dir = this.aimDirection()
    const maxDist =
      this.mode === 'openworld' ? 420 : this.mode === 'frontier' ? 320 : this.mode === 'stronghold' ? 240 : 160
    const hit = this.rayEnvironment(this.eye, dir, maxDist)
    if (hit) {
      return this.eye.clone().addScaledVector(dir, hit.timeOfImpact)
    }
    if (dir.y < -0.02) {
      const tGround = -this.eye.y / dir.y
      if (tGround > 1 && tGround < maxDist + 5) {
        return this.eye.clone().addScaledVector(dir, tGround)
      }
    }
    return null
  }

  private resolveAirstrikeBaseZone(
    aimPoint?: Vec | null,
  ): { zone?: BaseAirstrikeZone | { center: Vec; radius: number }; baseId: string | null; cratered: boolean } {
    if (this.sector.airstrikeZones && this.sector.airstrikeZones.length > 0) {
      if (!aimPoint) return { zone: undefined, baseId: null, cratered: false }
      let best: BaseAirstrikeZone | undefined
      let bestDist = Infinity
      for (const z of this.sector.airstrikeZones) {
        const d = Math.hypot(aimPoint.x - z.center.x, aimPoint.z - z.center.z)
        if (d <= z.radius + 7.5 && d < bestDist) {
          bestDist = d
          best = z
        }
      }
      if (!best) return { zone: undefined, baseId: null, cratered: false }
      return { zone: best, baseId: best.id, cratered: !!this.sector.isBaseCrateredAt?.(best.id) }
    }
    return {
      zone: this.sector.airstrikeZone,
      baseId: null,
      cratered: !!this.sector.isBaseCratered?.(),
    }
  }

  private handleSubsystemHit(res: SubsystemHitResult) {
    const pct = Math.max(0, Math.round((res.hp / res.maxHp) * 100))
    if (this.territory.active) {
      let views = this.buildMissionBotViews()
      if (res.justDestroyed) {
        this.setHitFeedback(
          `${res.label} DESTROYED`,
          res.kind !== 'core',
          false,
          res.kind === 'core' ? 'armor' : 'critical',
        )
        this.emitMissionNoise(res.worldCenter, 54, true)
        views = this.buildMissionBotViews()
        const dmgAlert = this.territory.onSubsystemDamaged(res.baseId, res.worldCenter, views, this.sector)
        if (dmgAlert.spawnReserves && res.baseId) this.spawnTerritoryBaseReserves(res.baseId)
        views = this.buildMissionBotViews()
        const dehydratedEnemies =
          this.sector.openWorld && res.baseId ? this.getDehydratedBaseEnemyCount(res.baseId) : 0
        const tSub = this.territory.onSubsystemDestroyed(
          res.baseId,
          res.kind,
          this.sector,
          views,
          dehydratedEnemies,
        )
        if (res.prevState !== 'captured') {
          if (res.kind === 'aa_radar') {
            this.fx.audio.uiCue('objectiveDone')
            this.say(`${res.label} DESTROYED  /  REGIONAL AIRSPACE CLEARED FOR [6] STRIKES & PODS`, 3.2)
          } else if (res.kind === 'comms') {
            if (tSub.qrfCallCancelled) this.reinforcements.clearQrfPrepBeacon()
            this.fx.audio.uiCue('objectiveDone')
            this.say(`${res.label} DESTROYED  /  BASE QRF LINK SEVERED`, 3.0)
          } else if (res.kind === 'power') {
            this.fx.audio.uiCue('objectiveDone')
            this.say(
              this.sector.openWorld
                ? `${res.label} DESTROYED  /  CLONE-FAB OFFLINE — RESERVES & QRF CRIPPLED`
                : `${res.label} DESTROYED  /  LINKED SENTRY TURRETS OFFLINE`,
              3.0,
            )
          } else if (res.kind === 'harvester') {
            const node = this.sector.stronghold?.getSubsystemById(res.id)
            const salvage = node?.salvageOm ?? 75
            if (salvage > 0) this.territory.warSupplies += salvage
            this.fx.audio.uiCue('objectiveDone')
            this.say(
              `${res.label} BREACHED  /  +${salvage} OM SALVAGED · SEED CORE RECONSTITUTING`,
              3.2,
            )
          }
        } else if (res.kind === 'harvester') {
          this.fx.audio.uiCue('spotted')
          this.say(
            `! ${res.label} DESTROYED  /  OM GENERATION HALTED (SELF-REPAIRING · OR REPAIR BASE)`,
            3.2,
          )
        }
        if (res.kind === 'core' && tSub.coreLostNow) {
          this.fx.audio.uiCue(tSub.theaterCompletedNow ? 'missionComplete' : 'missionFailed')
          this.say(
            tSub.baseDestroyedNow
              ? `${tSub.base?.spec.name ?? 'BASE'} NEUTRALIZED  /  CORE DESTROYED (NO PERK · SALVAGE ONLY)`
              : `CONSEQUENCE: ${tSub.base?.spec.name ?? 'BASE'} CORE DESTROYED  /  PERK LOST (CLEAR DEFENDERS OR LEVEL BASE)`,
            3.6,
          )
        }
      } else {
        const dmgAlert = this.territory.onSubsystemDamaged(res.baseId, res.worldCenter, views, this.sector)
        if (dmgAlert.spawnReserves && res.baseId) this.spawnTerritoryBaseReserves(res.baseId)
        if (dmgAlert.alerted) this.fx.audio.uiCue('alarm')
        this.setHitFeedback(
          res.kind === 'core' ? `! ${res.label} (${pct}%)` : `${res.label} · ${pct}%`,
          false,
          false,
          'armor',
        )
        if (res.kind === 'core' && res.justDamaged) {
          this.fx.audio.uiCue('spotted')
          this.say(`! WARNING: ${res.label} TAKING DAMAGE — AVOID EXPLOSIVES TO CAPTURE INTACT`, 2.8)
        }
      }
      return
    }
    if (res.justDestroyed) {
      this.setHitFeedback(
        `${res.label} DESTROYED`,
        res.kind !== 'core',
        false,
        res.kind === 'core' ? 'armor' : 'critical',
      )
      this.emitMissionNoise(res.worldCenter, 54, true)
      const views = this.buildMissionBotViews()
      const subAlarmed = this.mission.onSubsystemDamaged(res.worldCenter, views, this.sector)
      if (subAlarmed) this.fx.audio.uiCue('alarm')
      const mSub = this.mission.onSubsystemDestroyed(res.kind, this.sector, views)
      if (res.kind === 'aa_radar') {
        this.fx.audio.uiCue('objectiveDone')
        this.say('AA RADAR DESTROYED  /  AIRSPACE CLEARED FOR [6] AIR STRIKES & INNER DROP PODS', 3.2)
      } else if (res.kind === 'comms') {
        this.reinforcements.clearQrfPrepBeacon()
        this.fx.audio.uiCue('objectiveDone')
        this.say('COMMS TOWER DESTROYED  /  ENEMY QRF GUNSHIP WAVES CUT OFF', 3.0)
      } else if (res.kind === 'power') {
        this.fx.audio.uiCue('objectiveDone')
        this.say('POWER GENERATOR DESTROYED  /  ALL HOSTILE SENTRY TURRETS OFFLINE', 3.0)
      } else if (res.kind === 'core' && mSub.coreLostNow) {
        this.fx.audio.uiCue('missionFailed')
        this.say(
          mSub.operationResolved
            ? 'STRONGHOLD CLEARED  /  CONSEQUENCE: PROTOTYPE CORE DESTROYED'
            : 'CONSEQUENCE: COMMAND CORE DESTROYED  /  PROTOTYPE REWARD LOST (CLEAR GARRISON OR LEVEL BASE)',
          3.8,
        )
      }
    } else {
      if (this.mission.alertLevel !== 'alarm') {
        const views = this.buildMissionBotViews()
        const subAlarmed = this.mission.onSubsystemDamaged(res.worldCenter, views, this.sector)
        if (subAlarmed) {
          this.fx.audio.uiCue('alarm')
          this.say('SUBSYSTEM UNDER ATTACK  /  STRONGHOLD GARRISON MOBILIZING!', 2.6)
        }
      } else {
        this.mission.reportStrongholdContact(res.worldCenter)
      }
      this.setHitFeedback(
        res.kind === 'core' ? `! COMMAND CORE (${pct}%)` : `${res.label} · ${pct}%`,
        false,
        false,
        'armor',
      )
      if (res.kind === 'core' && res.justDamaged) {
        this.fx.audio.uiCue('spotted')
        this.say('! WARNING: COMMAND CORE TAKING DAMAGE — AVOID EXPLOSIVES TO CAPTURE INTACT', 2.8)
      }
    }
  }

  private handleTurretHit(res: TurretHitResult) {
    if (this.territory.active && res.baseId) {
      const aRes = this.territory.alertBase(res.baseId, res.worldCenter, this.buildMissionBotViews(), this.sector)
      if (aRes.spawnReserves) this.spawnTerritoryBaseReserves(res.baseId)
      if (aRes.newlyAlerted) this.fx.audio.uiCue('alarm')
    }
    if (res.justDestroyed) {
      this.mission.turretsDestroyed++
      this.setHitFeedback(`${res.label} DESTROYED`, true, false, 'critical')
      this.emitMissionNoise(res.worldCenter, 42, true)
    } else if (res.empStunned) {
      this.setHitFeedback('TURRET EMP STUNNED', false, false, 'critical')
    } else if (res.critical) {
      const pct = Math.max(0, Math.round((res.hp / res.maxHp) * 100))
      this.setHitFeedback(`TURRET OPTIC CRIT · ${pct}%`, false, false, 'critical')
    } else {
      const pct = Math.max(0, Math.round((res.hp / res.maxHp) * 100))
      this.setHitFeedback(`${res.label} · ${pct}%`, false, false, 'armor')
    }
  }

  private damageStrongholdBlast(
    center: Vec,
    radius: number,
    weapon: WeaponImpactKind,
    damageOverride?: number,
    attackerTeam: SoldierTeam = 'friendly',
  ) {
    const sh = this.sector.stronghold
    if (!sh) return
    const res = sh.applyBlast(center, radius, weapon, this.fx, {
      damageOverride,
      attackerTeam,
    })
    for (const s of res.subsystems) this.handleSubsystemHit(s)
    for (const t of res.turrets) this.handleTurretHit(t)

    // Also damage Sector 06 Mid-Corridor Relay/Clone-Fab Outposts, Minor POI Bore/Sensor Cores & Syndicate QRF Columns inside blast radius!
    const ow = this.sector.openWorld
    if (ow && attackerTeam === 'friendly') {
      const blastDmg = damageOverride ?? (weapon === 'he_grenade' ? 140 : weapon === 'singularity' ? 220 : 85)
      for (let i = 0; i < ow.landmarks.length; i++) {
        const lm = ow.landmarks[i]
        if (
          (lm.blueprint.kind !== 'relay_pylon' && lm.blueprint.kind !== 'clone_outpost') ||
          lm.relayDestroyed ||
          !lm.relayCorePos
        ) {
          continue
        }
        if (lm.relayCorePos.distanceTo(center) <= radius + 4.5) {
          this.damageRelayLandmark(lm.id, blastDmg, lm.relayCorePos)
        }
      }
      for (let i = 0; i < ow.pois.length; i++) {
        const poi = ow.pois[i]
        if (!poi.targetCoreCollider || poi.targetDestroyed || !poi.targetCorePos) continue
        if (poi.targetCorePos.distanceTo(center) <= radius + 4.5) {
          this.damageMinorPoiCore(poi.blueprint.id, blastDmg, poi.targetCorePos)
        }
      }
      for (let i = 0; i < ow.events.convoys.length; i++) {
        const cv = ow.events.convoys[i]
        if (cv.pos.distanceTo(center) <= radius + 4.2) {
          ow.events.damageConvoy(cv, blastDmg, this.fx)
        }
      }
    }
  }

  private spawnStrongholdReserves() {
    const reserves = this.sector.reserveSpawns
    if (!reserves || !reserves.length) return
    const preLen = this.bots.length
    const contactGoal = this.mission.hasAssaultContact ? this.mission.assaultContactPos : this.eye
    for (let i = 0; i < reserves.length; i++) {
      const sp = reserves[i]
      this.addBot(sp.x, sp.z, sp.role, preLen + i, {
        y: sp.y,
        postYaw: sp.postYaw,
        zone: sp.zone ?? 'citadel',
        alertState: 'alert',
        isReinforcement: true,
        skipRevive: false,
      })
      const spawned = this.bots[this.bots.length - 1]
      if (spawned) {
        spawned.ai.lkp.set(contactGoal.x, 1.4, contactGoal.z)
        spawned.ai.lkpAge = 0
      }
    }
    this.refreshBotPositions(preLen)
    this.fx.radioChirp('contact')
    this.say('CITADEL ELITE GARRISON DEPLOYING  /  HEAVY RESISTANCE INSIDE STRONGHOLD', 2.8)
  }

  private spawnTerritoryBaseReserves(baseId: string) {
    const base = this.territory.getBase(baseId)
    if (!base || !base.spec.reserveBots.length) return
    // Defer expired dead enemy reinforcement pruning to the top-of-tick barrier so re-entrant
    // calls inside combat/AoE/turret loops never splice `this.bots` mid-iteration.
    this._pendingEnemyReinforcementPrune = true
    const maxEnemies = this.isOpenWorldSandbox ? 48 : 34
    const cloneFabCrippled =
      this.isOpenWorldSandbox &&
      (!(this.sector.stronghold?.isBaseCloneFabOnline(baseId) ?? true) ||
        (this.sector.openWorld?.director.getBaseStarvedRemaining(baseId) ?? 0) > 0)
    const reserveLimit = cloneFabCrippled
      ? Math.max(2, Math.ceil(base.spec.reserveBots.length * 0.5))
      : base.spec.reserveBots.length
    const preLen = this.bots.length
    const contactGoal = base.hasContact ? base.contactPos : this.eye
    for (let i = 0; i < reserveLimit; i++) {
      if (this.activeEnemyCount() >= maxEnemies) break
      const sp = base.spec.reserveBots[i]
      this.addBot(sp.x, sp.z, sp.role, preLen + i, {
        y: sp.y,
        postYaw: sp.postYaw,
        zone: sp.zone ?? 'courtyard',
        baseId,
        alertState: 'alert',
        isReinforcement: true,
        skipRevive: false,
      })
      const spawned = this.bots[this.bots.length - 1]
      if (spawned) {
        spawned.ai.lkp.set(contactGoal.x, Math.max(1.4, contactGoal.y), contactGoal.z)
        spawned.ai.lkpAge = 0
      }
    }
    this.refreshBotPositions(preLen)
    this.fx.radioChirp('contact')
    this.say(
      cloneFabCrippled
        ? `${base.spec.shortName} CLONE-FAB CRIPPLED  /  REDUCED RESERVES DEPLOYING`
        : `${base.spec.name} RESERVES DEPLOYING  /  HEAVY RESISTANCE`,
      2.6,
    )
  }

  private spawnTerritoryBaseGarrison(baseId: string) {
    const base = this.territory.getBase(baseId)
    if (!base || !base.spec.friendlyGarrison.length) return
    const elitePerks = !!this.sector.openWorld?.director.getPerks(this.territory).eliteGarrisons
    const roles: SoldierRole[] = base.spec.friendlyGarrison.map((s) =>
      elitePerks && s.role === 'rifleman' ? 'heavy' : s.role,
    )
    if (elitePerks && roles.length < 8) roles.push('marksman')
    const lz = base.spec.fastTravelPos.clone().setY(base.spec.center.y)
    const hasSky = (x: number, y: number, z: number) => this.hasOpenSky(x, y, z)
    const layout = this.reinforcements.resolveDropLayout(lz, roles.length, this.nav, this.sector.navBoundsLimit, hasSky)
    if (!layout.valid || layout.slots.length === 0) return
    const dropCount = Math.min(roles.length, layout.slots.length)
    const cap = this.friendlyCap()
    let curAllies = this.activeFriendlyCount() + this.reinforcements.pendingFriendlyDeployCount
    // Make room cleanly if near cap, prioritizing oldest non-garrison mobile troops first
    for (let pass = 0; pass < 2 && curAllies + dropCount > cap; pass++) {
      for (let i = 0; i < this.bots.length && curAllies + dropCount > cap; i++) {
        const b = this.bots[i]
        if (b.team === 'friendly' && (pass === 1 || !b.ai.isGarrison)) {
          const wasAlive = b.anatomy.alive
          this.removeBotAt(i)
          i--
          if (wasAlive) curAllies--
        }
      }
    }
    const faceOut = base.spec.center.clone().add(new V(0, 0, -24))
    this.reinforcements.callFriendlyDrop(
      lz,
      roles.slice(0, dropCount),
      faceOut,
      this.nav,
      this.sector.navBoundsLimit,
      hasSky,
      false,
      this.fx,
      0,
      baseId,
      layout,
    )
  }

  private dispatchTerritoryQrf(baseId: string, count: number, dualWave: boolean) {
    const base = this.territory.getBase(baseId)
    if (!base) return
    const wavePool: SoldierRole[] = ['rifleman', 'heavy', 'grenadier', 'medic', 'recon', 'marksman', 'heavy']
    const focus = base.captureState === 'capturing' ? base.spec.corePos : base.contactPos
    const maxSingle = this.isOpenWorldSandbox ? 7 : 6
    const maxDual = this.isOpenWorldSandbox ? 5 : 4
    if (dualWave) {
      const perShip = Math.max(2, Math.min(maxDual, count))
      this.callEnemyQrf({
        roles: wavePool.slice(0, perShip),
        baseId,
        lzPool: base.spec.qrfLzPoints,
        focusPos: focus,
        reason: `HEAVY SYNDICATE QRF  /  TWIN GUNSHIPS INBOUND TO ${base.spec.shortName}`,
      })
      this.callEnemyQrf({
        roles: ['recon', 'heavy', 'rifleman', 'medic', 'grenadier'].slice(0, perShip) as SoldierRole[],
        baseId,
        lzPool: base.spec.qrfLzPoints,
        focusPos: focus,
        reason: `HEAVY SYNDICATE QRF  /  TWIN GUNSHIPS INBOUND TO ${base.spec.shortName}`,
      })
    } else {
      this.callEnemyQrf({
        roles: wavePool.slice(0, Math.max(2, Math.min(maxSingle, count))),
        baseId,
        lzPool: base.spec.qrfLzPoints,
        focusPos: focus,
        reason: `HOSTILE QRF GUNSHIP INBOUND  /  ${base.spec.name}`,
      })
    }
  }

  /** Launch a Syndicate Counter-Raid QRF gunship against a captured base in Sector 05/06! */
  triggerTerritoryCounterRaid(preferredBaseId?: string): boolean {
    if (!this.territory.active || !this.reinforcements.hasAvailableGunshipSlot) return false
    const raided = this.territory.triggerCounterRaid(this.sector, preferredBaseId)
    if (!raided) return false
    this.dispatchTerritoryRaid(raided.spec.id)
    return true
  }

  private dispatchTerritoryRaid(baseId: string) {
    const base = this.territory.getBase(baseId)
    if (!base) return
    const roles: SoldierRole[] = this.isOpenWorldSandbox
      ? base.spec.tier >= 2
        ? ['heavy', 'heavy', 'grenadier', 'marksman', 'recon', 'medic', 'rifleman']
        : ['heavy', 'rifleman', 'grenadier', 'recon', 'medic', 'rifleman']
      : base.spec.tier >= 2
        ? ['heavy', 'rifleman', 'grenadier', 'recon', 'medic']
        : ['rifleman', 'heavy', 'recon', 'grenadier']
    this.callEnemyQrf({
      roles,
      raidTargetBaseId: baseId,
      lzPool: base.spec.qrfLzPoints,
      focusPos: base.spec.corePos,
      reason: `SYNDICATE COUNTER-RAID INBOUND  /  DEFEND ${base.spec.name} ([TAB] TO DROP IN)`,
    })
    this.fx.audio.uiCue('alarm')
  }

  private spawnFriendlyCaptureGarrison() {
    const gar = this.sector.friendlyGarrisonSpawns
    if (!gar || !gar.length) return
    // Drop fresh Aegis capture garrison via Orbital Drop Pods right into the newly claimed Stronghold Courtyard!
    const roles = gar.map((s) => s.role)
    const center = this.sector.airstrikeZone?.center ?? new V(0, 0, -44)
    const lz = new V(center.x, 0, center.z + 12)
    this.reinforcements.callFriendlyDrop(
      lz,
      roles,
      new V(center.x, 0, center.z + 40),
      this.nav,
      this.sector.navBoundsLimit,
      (x, y, z) => this.hasOpenSky(x, y, z),
      false,
      this.fx,
      0,
    )
  }

  private evictEntitiesFromReconstitutedHarvester(hPos: Vec): boolean {
    const evictR = 3.1
    const overlapR = 2.98
    const overlapRSq = overlapR * overlapR
    const minHarvY = hPos.y - 0.1
    const maxHarvY = hPos.y + 6.75
    let movedAny = false

    const findRimPos = (ex: number, ez: number, out: Vec): void => {
      const dx = ex - hPos.x
      const dz = ez - hPos.z
      const baseAng = dx * dx + dz * dz > 1e-4 ? Math.atan2(dz, dx) : Math.PI * 0.5
      let tx = hPos.x + Math.cos(baseAng) * evictR
      let tz = hPos.z + Math.sin(baseAng) * evictR
      const offsets = [0, 0.5, -0.5, 1.0, -1.0, 1.57, -1.57, 2.35, -2.35, Math.PI]
      for (let oi = 0; oi < offsets.length; oi++) {
        const ang = baseAng + offsets[oi]
        const cx = T.MathUtils.clamp(hPos.x + Math.cos(ang) * evictR, -578, 578)
        const cz = T.MathUtils.clamp(hPos.z + Math.sin(ang) * evictR, -578, 578)
        if (this.nav.isWalkable(cx, cz)) {
          tx = cx
          tz = cz
          break
        }
      }
      out.set(tx, 0, tz)
    }

    if (this.health > 0 && !this.redeployActive) {
      const pHalfSpan = this.capsuleHalfH + CAPSULE_RADIUS
      const nextP = this.speeder.isRiding ? this.speeder.pos : this.player.nextTranslation()
      const dx = nextP.x - hPos.x
      const dz = nextP.z - hPos.z
      if (dx * dx + dz * dz < overlapRSq && nextP.y + pHalfSpan > minHarvY && nextP.y - pHalfSpan < maxHarvY) {
        const safePos = this._harvesterEvictPos
        findRimPos(nextP.x, nextP.z, safePos)
        const groundY = this.speeder.isRiding
          ? this.sampleSpeederGroundY(safePos.x, safePos.z)
          : this.nav.elevationAt(safePos.x, safePos.z)
        const minSafeY = groundY + (this.speeder.isRiding ? 1.04 : pHalfSpan + 0.02)
        safePos.y = Math.max(nextP.y, minSafeY)
        this.player.setTranslation(safePos, true)
        this.player.setNextKinematicTranslation(safePos)
        this._tickPlayerPos.copy(safePos)
        this.previous.copy(safePos)
        this.renderPosition.copy(safePos)
        if (this.speeder.isRiding) {
          this.speeder.pos.copy(safePos)
          this.speeder.prevPos.copy(safePos)
        }
        movedAny = true
      }
    }

    for (let bi = 0; bi < this.bots.length; bi++) {
      const b = this.bots[bi]
      if (!b.anatomy.alive || b.ai.extracted) continue
      const bp = this._botPositions[bi] ?? vec(b.body.translation())
      const dx = bp.x - hPos.x
      const dz = bp.z - hPos.z
      if (dx * dx + dz * dz >= overlapRSq) continue
      if (bp.y + 0.99 <= minHarvY || bp.y - 0.99 >= maxHarvY) continue
      const safePos = this._harvesterEvictPos
      findRimPos(bp.x, bp.z, safePos)
      const groundY = this.nav.elevationAt(safePos.x, safePos.z)
      safePos.y = Math.max(bp.y, groundY + 0.99)
      b.body.setTranslation(safePos, true)
      b.previous.copy(safePos)
      this._botPositions[bi]?.copy(safePos)
      movedAny = true
    }

    return movedAny
  }

  private updateStrongholdTurrets(worldDt: number) {
    const sh = this.sector.stronghold
    if (!sh) return
    const cands = this._turretCandidates
    cands.length = 0
    if (this.health > 0) {
      const aimPos = this.eye.clone()
      aimPos.y -= T.MathUtils.lerp(0.22, 0.14, this.crouch)
      cands.push({
        isPlayer: true,
        botIndex: -1,
        team: 'friendly',
        pos: this._tickPlayerPos,
        aimPos,
      })
    }
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (!b.anatomy.alive || b.ai.extracted) continue
      const bp = this._botPositions[i] ?? vec(b.body.translation())
      cands.push({
        isPlayer: false,
        botIndex: i,
        team: b.team,
        pos: bp,
        aimPos: new V(bp.x, bp.y + 0.35 - currentEyeDrop(b.loc, b.anatomy), bp.z),
      })
    }

    const shots = sh.update(
      worldDt,
      this.worldTime,
      this.settings.hostile,
      cands,
      (a, b, turret) =>
        this.hasVisualLos(
          a,
          b,
          this.player,
          turret ? turret.bodyCollider.handle : -1,
          turret ? turret.eyeCollider.handle : -1,
        ),
      this.fx,
    )
    const reconHarvesters = sh.popReconstitutedHarvesters()
    let harvesterEvictedAny = false
    for (let i = 0; i < reconHarvesters.length; i++) {
      const h = reconHarvesters[i]
      if (h.streamedActive && this.evictEntitiesFromReconstitutedHarvester(h.pos)) {
        harvesterEvictedAny = true
      }
      if (h.state === 'captured') {
        this.fx.audio.uiCue('objectiveDone')
        this.say(`${h.label} RECONSTITUTED  /  +${h.omRate} OM/m BACK ONLINE`, 2.6)
      }
    }
    if (harvesterEvictedAny) {
      this.world.propagateModifiedBodyPositionsToColliders()
    }
    // Snapshot direct Bot references before noise/damage callbacks can mutate `this.bots`
    const shotTargets = this._turretShotTargets
    shotTargets.length = shots.length
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i]
      shotTargets[i] =
        !s.targetIsPlayer && s.targetBotIndex >= 0 && s.targetBotIndex < this.bots.length
          ? this.bots[s.targetBotIndex]
          : undefined
    }
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i]
      const colHex = s.team === 'friendly' ? 0x52f4ff : 0xff462e
      this.fx.line(s.origin, s.targetPos, colHex, 0.048, 0.09)
      this.fx.flashLight(s.origin, colHex, 6.5, 8, 0.05)
      this.fx.soldierShot('heavy', s.origin, 'standard')
      if (s.team === 'enemy' && this.isMissionMode && this.settings.hostile) {
        if (this.mission.alertLevel !== 'alarm') {
          this.emitMissionNoise(s.targetPos, 58, true, true)
        } else if (this.mission.kind === 'stronghold') {
          this.mission.reportStrongholdContact(s.targetPos)
        }
      }
      if (s.targetIsPlayer) {
        if (!this.settings.god && this.rand() < 0.72) {
          this.hurtPlayer(Math.round(s.damage * this.settings.enemyDamage), s.origin, false)
        }
      } else {
        const tgtBot = shotTargets[i]
        if (tgtBot && tgtBot.anatomy.alive && tgtBot.team !== s.team) {
          const bPos = vec(tgtBot.body.translation())
          const hitZone = this.rand() < 0.34 ? 'vitals' : 'torso'
          this.syncBotPose(tgtBot, bPos, true)
          this.applyAnatomicalHit(
            tgtBot,
            hitZone,
            s.targetPos,
            s.dir,
            s.dir.clone().negate(),
            new V(0, 0.2, 0.14),
            {
              limbDamage: 24,
              limbDismember: 'none',
              headTrauma: 'intact',
              chestRupture: false,
              armorPen: 0.75,
              torsoDamage: 16,
              stagger: 0.32,
              impulse: 4.5,
              gorePower: 0.65,
              gibScale: 0,
              exitSplatter: false,
              impactStyle: 'ballistic',
              weaponKind: 'vx07',
              fromPlayer: false,
              attackerTeam: s.team,
              aiDamage: s.team === 'friendly' ? 28 : 18,
            },
          )
        }
      }
    }
    shotTargets.length = 0
  }

  /** Designate & call in a Twin-Valkyrie JDAM Air Strike OR Fast Drone-Delivered Nova Bomb on `target`. */
  callAirstrike(
    explicitTarget?: Vec,
    ordnance: AirstrikeOrdnance = 'jdam',
    explicitDelivery?: ResolvedNovaDelivery,
  ): boolean {
    if (!this.airstrike.canCall) {
      this.say(
        this.airstrike.active
          ? this.airstrike.activeOrdnance === 'nova'
            ? 'NOVA STRIKE DRONE ALREADY INBOUND'
            : 'VALKYRIE FLIGHT ALREADY INBOUND'
          : `AIR STRIKE REARMING (${Math.ceil(this.airstrike.cooldown)}s)`,
        1.2,
      )
      return false
    }
    const target = explicitTarget ? explicitTarget.clone() : this.resolveDesignatorPoint()
    if (!target) {
      this.say('AIM AT GROUND OR BASE STRUCTURE TO DESIGNATE STRIKE', 1.4)
      return false
    }
    if (this.sector.isAirspaceJammed?.(target)) {
      this.fx.audio.uiCue('spotted')
      this.say('AIRSPACE JAMMED BY AA RADAR  /  DESTROY WEST RIDGE AA DISH FIRST', 2.6)
      return false
    }
    const zoneMatch = this.resolveAirstrikeBaseZone(target)
    const novaDelivery = explicitDelivery ?? this.resolvedNovaDelivery(true)
    const launchOrigin =
      ordnance === 'nova' && novaDelivery === 'player' ? this.computeNovaShoulderOrigin(new V()) : undefined
    const sampleStrikeSurfaceY = (x: number, z: number): number => {
      if (this.sector.openWorld) {
        return this.nav.elevationAt(x, z) + 0.25
      }
      const hit = this.rayEnvironment(new V(x, 24, z), new V(0, -1, 0), 28)
      if (!hit) return 0.25
      const hitY = 24 - hit.timeOfImpact
      // On elevated canyon terrain (Sector 03 Overlook / Sector 04 West Ridge / Sector 05 Valkyrie Plateau), detonate on terrain surface;
      // on building roofs/walls, delayed bunker-buster fuze penetrates cleanly into the structure
      // so every HE bomb breaches walls/ceilings AND carves a real ground crater below!
      if (this.mode === 'airstrike' && z >= 31 && hitY > 1.5) return Math.max(0.25, hitY)
      if (this.mode === 'stronghold' && x <= -40 && hitY > 1.5) return Math.max(0.25, hitY)
      if (this.mode === 'frontier' && x <= -44 && z >= -36 && z <= 28 && hitY > 2.5)
        return Math.max(3.25, Math.min(3.8, hitY))
      if (hitY > 1.8) return 1.15
      return Math.max(0.25, hitY)
    }
    const baseStrikeCooldown = this.sector.openWorld
      ? this.sector.openWorld.director.getPerks(this.territory).airstrikeCooldownSec
      : this.territory.active
        ? this.territory.getActivePerks().airstrikeCooldownSec
        : AIRSTRIKE_COOLDOWN_SEC
    const strikeCooldown = Math.max(0, baseStrikeCooldown * Math.max(0, this.settings.airstrikeCooldownMult))
    const ok = this.airstrike.callStrike(
      target,
      this.yaw,
      zoneMatch.zone,
      zoneMatch.cratered,
      this.fx,
      ordnance,
      novaDelivery,
      launchOrigin,
      sampleStrikeSurfaceY,
      strikeCooldown,
    )
    if (!ok) return false
    this.pendingCraterBaseId = this.airstrike.willCraterBase ? zoneMatch.baseId : null

    this.kick = 0.55
    this.attack = 0.45
    // Incoming strike immediately puts base security on full alert!
    this.emitMissionNoise(target, 64, true)
    const isNova = ordnance === 'nova'
    const droneTag = novaDelivery === 'player' ? 'ROCKET DRONE LAUNCHED' : 'ORBITAL DRONE INBOUND'
    this.say(
      this.airstrike.willCraterBase
        ? isNova
          ? `NOVA BOMB DESIGNATED  /  ${droneTag} — VAPORIZING ENTIRE BASE`
          : 'AIR STRIKE DESIGNATED  /  VALKYRIE FLIGHT INBOUND — CRATERING BASE'
        : isNova
          ? `NOVA BOMB DESIGNATED  /  ${droneTag} — CLEAR VAPORIZATION SPHERE`
          : 'AIR STRIKE DESIGNATED  /  VALKYRIE FLIGHT INBOUND — STAND CLEAR',
      3.0,
    )
    return true
  }

  /** Apply physical shockwave, real 3D HE demolition, rubble, barrel chains, ragdoll blast & seismic shake for an airstrike bomb impact! */
  private applyAirstrikeImpact(ev: AirstrikeImpactEvent): { groundCratered?: boolean } | void {
    if (ev.ordnance === 'nova') {
      this.triggerNovaVaporization(ev.pos, ev.radius, {
        mega: true,
        fromPlayer: true,
        fromAirstrike: true,
        craterBase: this.airstrike.willCraterBase,
      })
      return
    }
    const { pos, radius, mega } = ev
    const carveR = ev.carveRadius > 0 ? ev.carveRadius : mega ? 7.2 : 5.4
    const carvePos = new V(pos.x, Math.max(0.2, pos.y), pos.z)

    // 1. Real 3D HE Environment Demolition: carve jagged breaches into walls/containers, collapse unsupported
    //    structures & window frames, sculpt unified CSG-merged walkable PBR ground craters, and scatter rubble!
    const carveRes = this.applyStructuralDestruction(carvePos, carveR, 'he', { heavyRubble: true, mega })
    this.emitMissionNoise(pos, mega ? 68 : 54, true)

    const playerDist = pos.distanceTo(this.eye)

    // Feel the seismic blast shockwave even from the safe 62m Overlook Ridge!
    const distScale = Math.max(mega ? 0.55 : 0.25, 1 - playerDist / (mega ? 120 : 85))
    this.blastFlash = Math.max(this.blastFlash, (mega ? 1.0 : 0.62) * distScale)
    this.lensDust = Math.min(1, Math.max(this.lensDust, (mega ? 0.92 : 0.55) * distScale))
    this.triggerJuice(mega ? 0.042 : 0.018, Math.min(1.0, (mega ? 1.0 : 0.62) * distScale))

    // Danger-close player blast damage if standing inside the strike zone
    const playerHurtR = mega ? radius * 0.85 : radius * 0.68
    if (playerDist < playerHurtR && !this.settings.god) {
      const falloff = 1 - playerDist / playerHurtR
      this.hurtPlayer(Math.round((mega ? 45 : 22) + falloff * (mega ? 95 : 52)), pos, true)
    }

    // 2. Demolish destructible barriers, observation glass, fixtures & stronghold hardware with full HE concussive power
    const dHits = this.destructibles.applyBlast(pos, radius * 1.05, 'he_grenade')
    this.handleBlastDestructibles(dHits, pos, true)
    this.damageStrongholdBlast(pos, radius * 1.15, 'he_grenade', mega ? 380 : 240)

    // 3. Chain-detonate barrels & shatter crates in the blast radius
    for (const prop of this.props) {
      if (prop.destroyed || prop.streamDisabled) continue
      const pPos = vec(prop.body.translation())
      const dist = pPos.distanceTo(pos)
      if (dist > radius * 1.1) continue
      if (prop.isBarrel) {
        this.explodeBarrel(prop, { skipCarve: true })
      } else {
        prop.destroyed = true
        prop.hp = 0
        prop.stage = 3
        this.syncPropStageVisuals(prop)
        const outDir = pPos.clone().sub(pos)
        if (outDir.lengthSq() < 1e-4) outDir.set(0, 1, 0)
        else outDir.normalize()
        this.fx.crateDestroyVfx(pPos, outDir, 'thermal')
      }
    }

    // 4. Violently launch corpses, shatter cryo statues & obliterate living soldiers caught in the bomb blast!
    this.blastFrozenStatues(pos, radius * 1.1, 'he_grenade', true)
    for (const c of this.corpses) {
      c.ragdoll?.applyBlastImpulse(pos, radius * 1.15, mega ? 26 : 18)
      c.bisectRagdoll?.applyBlastImpulse(pos, radius * 1.15, mega ? 26 : 18)
    }
    const strikeBotCount = this.bots.length
    for (let bi = 0; bi < strikeBotCount; bi++) {
      const b = this.bots[bi]
      if (b.ai.extracted) continue
      if (!b.anatomy.alive) {
        b.ragdoll?.applyBlastImpulse(pos, radius * 1.15, mega ? 26 : 18)
        b.bisectRagdoll?.applyBlastImpulse(pos, radius * 1.15, mega ? 26 : 18)
        continue
      }
      const bPos = vec(b.body.translation())
      const d = bPos.clone().sub(pos)
      const dist = d.length()
      if (dist > radius) continue
      const unit = dist > 1e-4 ? d.divideScalar(dist) : new V(0, 1, 0)
      this.syncBotPose(b, bPos, true)
      const coreHit = mega || dist < radius * 0.72
      this.applyAnatomicalHit(b, 'vitals', bPos, unit, unit.clone().negate(), new V(0, 0.2, 0.14), {
        limbDamage: coreHit ? 220 : 120,
        limbDismember: coreHit ? 'instant' : 'sustained',
        headTrauma: coreHit ? 'pop' : 'intact',
        chestRupture: coreHit,
        armorPen: 3.0,
        helmetDamage: 240,
        torsoDamage: 150,
        stagger: 1.0,
        impulse: Math.max(8, (1 - dist / (radius + 2)) * (mega ? 22 : 15)),
        gorePower: coreHit ? 2.1 : 1.5,
        gibScale: coreHit ? 1.4 : 0.85,
        exitSplatter: true,
        impactStyle: 'blast',
        blastOrigin: pos,
        weaponKind: 'he_grenade',
        fromAirstrike: true,
      })
    }
    return { groundCratered: carveRes.groundCratered }
  }

  /** Transform the entire target base into dynamic HE multi-crater rubble ruins (JDAM) or a colossal glassed Nova Crater! */
  private executeBaseCratering(style: 'jdam' | 'nova' = 'jdam') {
    if (this.territory.active && this.pendingCraterBaseId) {
      const baseId = this.pendingCraterBaseId
      this.pendingCraterBaseId = null
      const zone = this.sector.airstrikeZones?.find((z) => z.id === baseId)
      if (!zone || this.sector.isBaseCrateredAt?.(baseId)) return

      // Sector 06 terrain craters live on TerrainChunkManager (`externalGround`), and JDAM hides the
      // intact pad + slab group — reclaim the base's CSG CarveRecord slots exactly like Nova does,
      // mirroring `runDirectorAction('crater_jdam')`, so the global MAX_CARVES budget never leaks!
      this.destruction.clearZoneCarvings(
        zone.center,
        zone.radius + (this.sector.openWorld ? 12.0 : 4.0),
        style === 'nova' || !!this.sector.openWorld,
      )
      this.baseGarrisonSnapshots.delete(baseId)
      this.pendingBaseGarrisonRoles.delete(baseId)
      const decalClearR = Math.max(0, Math.min(zone.radius - 1.0, 27.0))
      this.fx.clearDecalsInRadius(zone.center.x, zone.center.z, decalClearR)
      this.sector.craterBaseAt?.(baseId, style)
      this.syncNavBarriers()

      if (style === 'jdam') {
        const fallbackPts: Vec[] = []
        if (this.sector.openWorld) {
          if (this.airstrike.lastJdamImpactPoints.length === 0) {
            const defaultSalvo: readonly [number, number, number][] = [
              [-9.5, 6.5, 6.2],
              [-6.5, -7.2, 6.2],
              [8.5, 4.5, 6.2],
              [0, 0, 8.6],
            ]
            for (const [dx, dz, rad] of defaultSalvo) {
              const px = zone.center.x + dx
              const pz = zone.center.z + dz
              this.sector.openWorld.stampTerrainCrater(px, pz, rad * 1.15, Math.min(2.6, rad * 0.34), 'he')
              fallbackPts.push(new V(px, Math.max(0.25, zone.center.y + 0.25), pz))
            }
          }
        } else if (!this.destruction.hasGroundCraterInZone(zone.center, zone.radius)) {
          const defaultSalvo: readonly [number, number, number, boolean][] = [
            [-9.5, 6.5, 6.2, false],
            [-6.5, -7.2, 6.2, false],
            [8.5, 4.5, 6.2, false],
            [0, 0, 8.6, true],
          ]
          for (const [dx, dz, rad, mega] of defaultSalvo) {
            const pt = new V(zone.center.x + dx, Math.max(0.25, zone.center.y + 0.25), zone.center.z + dz)
            fallbackPts.push(pt)
            this.destruction.applyCarve(pt, rad, 'he', { heavyRubble: true, mega })
          }
        }
        const impactPts =
          this.airstrike.lastJdamImpactPoints.length > 0 ? this.airstrike.lastJdamImpactPoints : fallbackPts
        this.destruction.spawnBaseCollapseRubble(zone.center, impactPts, true)
      }

      this.gore.removePoolsInRadius(zone.center.x, zone.center.z, zone.radius + 7.0)
      this.rebuildDecalIndex()
      this.decalIndexCratered = true

      const sweepR = zone.radius + 6.5
      for (const prop of this.props) {
        if (prop.destroyed) continue
        const pp = vec(prop.body.translation())
        if (Math.hypot(pp.x - zone.center.x, pp.z - zone.center.z) <= sweepR) {
          prop.destroyed = true
          prop.hp = 0
          prop.stage = 3
          this.syncPropStageVisuals(prop)
        }
      }
      const craterBotCount = this.bots.length
      for (let bi = 0; bi < craterBotCount; bi++) {
        const b = this.bots[bi]
        if (!b.anatomy.alive || b.ai.extracted) continue
        const bp = vec(b.body.translation())
        if (Math.hypot(bp.x - zone.center.x, bp.z - zone.center.z) <= sweepR + 2.0) {
          if (style === 'nova') {
            this.vaporizeBot(b, bp, true)
          } else {
            const outDir = bp.clone().sub(zone.center)
            if (outDir.lengthSq() < 1e-4) outDir.set(0, 1, 0)
            else outDir.normalize()
            this.syncBotPose(b, bp, true)
            this.applyAnatomicalHit(b, 'vitals', bp, outDir, outDir.clone().negate(), new V(0, 0.2, 0.14), {
              limbDamage: 240,
              limbDismember: 'instant',
              headTrauma: 'pop',
              chestRupture: true,
              armorPen: 3.0,
              helmetDamage: 240,
              torsoDamage: 160,
              stagger: 1.0,
              impulse: 20,
              gorePower: 2.2,
              gibScale: 1.4,
              exitSplatter: true,
              impactStyle: 'blast',
              blastOrigin: zone.center,
              weaponKind: 'grenade',
              fromAirstrike: true,
            })
          }
        }
      }

      const tRes = this.territory.onBaseCratered(baseId, style, this.sector, this.buildMissionBotViews())
      if (tRes.qrfCallCancelled) this.reinforcements.clearQrfPrepBeacon()
      if (tRes.theaterCompletedNow) {
        this.fx.audio.uiCue('missionComplete')
      } else {
        this.fx.audio.uiCue('objectiveDone')
      }
      const bName = tRes.base?.spec.name ?? baseId.toUpperCase()
      this.say(
        `${bName} ${style === 'nova' ? 'VAPORIZED' : 'CRATERED'}  /  NEUTRALIZED (NO PERK · SALVAGE ONLY)`,
        3.6,
      )
      return
    }

    const zone = this.sector.airstrikeZone
    if (!zone || this.sector.isBaseCratered?.()) return

    // 1. Collapse intact fortress structures & colliders while keeping real HE ground craters (JDAM)
    //    or purging everything for the colossal glassed obsidian hemisphere (Nova)!
    if (style === 'nova') {
      this.destruction.clearBaseCarvings()
    } else {
      this.destruction.clearBaseWallCarvings()
    }
    this.fx.clearDecalsForOwner(BASE_DECAL_OWNER)
    for (const seg of this.destructibles.barriers) this.fx.clearDecalsForOwner(seg.collider.handle)
    for (const pane of this.destructibles.glassPanes) this.fx.clearDecalsForOwner(pane.collider.handle)
    const decalClearR = Math.max(0, Math.min(zone.radius - 1.0, 27.0))
    this.fx.clearDecalsInRadius(zone.center.x, zone.center.z, decalClearR)
    this.sector.craterBase?.(style)

    if (style === 'jdam') {
      // Ensure a direct executeBaseCratering('jdam') call (without a preceding salvo) still carves
      // the full 6-bomb CSG-merged HE crater field across the compound floor!
      const fallbackPts: Vec[] = []
      if (!this.destruction.hasGroundCraterInZone(zone.center, zone.radius)) {
        const defaultSalvo: readonly [number, number, number, boolean][] = [
          [-11.0, 7.6, 6.6, false],
          [-7.0, -8.2, 6.6, false],
          [1.6, 10.6, 6.6, false],
          [9.6, 4.0, 6.6, false],
          [6.4, -8.8, 6.8, false],
          [0, 0, 9.4, true],
        ]
        for (const [dx, dz, rad, mega] of defaultSalvo) {
          const pt = new V(zone.center.x + dx, 0.25, zone.center.z + dz)
          fallbackPts.push(pt)
          this.destruction.applyCarve(pt, rad, 'he', { heavyRubble: true, mega })
        }
      }
      const impactPts =
        this.airstrike.lastJdamImpactPoints.length > 0 ? this.airstrike.lastJdamImpactPoints : fallbackPts
      this.destruction.spawnBaseCollapseRubble(zone.center, impactPts)
    }

    this.gore.removePoolsInRadius(zone.center.x, zone.center.z, zone.radius + 7.0)
    this.rebuildDecalIndex()
    this.decalIndexCratered = true

    // 2. Sweep any remaining props inside the base footprint so nothing floats intact in the crater
    const sweepR = zone.radius + 6.5
    for (const prop of this.props) {
      if (prop.destroyed) continue
      const pp = vec(prop.body.translation())
      if (Math.hypot(pp.x - zone.center.x, pp.z - zone.center.z) <= sweepR) {
        prop.destroyed = true
        prop.hp = 0
        prop.stage = 3
        this.syncPropStageVisuals(prop)
      }
    }

    // 3. Ensure every soldier & VIP inside the compound perimeter is obliterated by the leveling blast!
    let hvtEliminatedInStrike = this.mission.hvtEliminated
    const baseCraterBotCount = this.bots.length
    for (let bi = 0; bi < baseCraterBotCount; bi++) {
      const b = this.bots[bi]
      if (!b.anatomy.alive || b.ai.extracted) continue
      const bp = vec(b.body.translation())
      if (Math.hypot(bp.x - zone.center.x, bp.z - zone.center.z) <= sweepR + 2.0) {
        if (style === 'nova') {
          this.vaporizeBot(b, bp, true)
        } else {
          const outDir = bp.clone().sub(zone.center)
          if (outDir.lengthSq() < 1e-4) outDir.set(0, 1, 0)
          else outDir.normalize()
          this.syncBotPose(b, bp, true)
          this.applyAnatomicalHit(b, 'vitals', bp, outDir, outDir.clone().negate(), new V(0, 0.2, 0.14), {
            limbDamage: 240,
            limbDismember: 'instant',
            headTrauma: 'pop',
            chestRupture: true,
            armorPen: 3.0,
            helmetDamage: 240,
            torsoDamage: 160,
            stagger: 1.0,
            impulse: 20,
            gorePower: 2.2,
            gibScale: 1.4,
            exitSplatter: true,
            impactStyle: 'blast',
            blastOrigin: zone.center,
            weaponKind: 'grenade',
            fromAirstrike: true,
          })
        }
        if (b.ai.isHvt) hvtEliminatedInStrike = true
      }
    }

    // 4. Update mission controller (destroys un-downloaded blueprint/core, unlocks exfil or resolves Scorched Earth!)
    if (this.isMissionMode) {
      const mRes = this.mission.onBaseCratered(this.sector, hvtEliminatedInStrike, this.buildMissionBotViews())
      if (mRes.qrfCallCancelled) this.reinforcements.clearQrfPrepBeacon()
      if (mRes.strongholdLeveled) {
        this.fx.audio.uiCue('missionComplete')
        this.say(
          style === 'nova'
            ? 'REDROCK STRONGHOLD VAPORIZED  /  SCORCHED EARTH (PROTOTYPE DESTROYED)'
            : 'REDROCK STRONGHOLD ANNIHILATED  /  SCORCHED EARTH (PROTOTYPE DESTROYED)',
          3.8,
        )
      } else {
        if (mRes.exfilUnlocked) this.fx.audio.uiCue('objectiveDone')
        const verb = style === 'nova' ? 'IRONSPIRE VAPORIZED' : 'IRONSPIRE CRATERED'
        this.say(
          this.mission.blueprintStolen
            ? `${verb}  /  BLUEPRINT BONUS SECURED — PROCEED TO EXTRACTION`
            : mRes.exfilUnlocked
              ? `${verb}  /  VIP ${style === 'nova' ? 'ERASED' : 'KILLED'} · BLUEPRINT DESTROYED (NO BONUS) — EXTRACT AT HELIPAD`
              : `${verb}  /  BLUEPRINT DESTROYED — INTERCEPT SURVIVING VIP`,
          3.6,
        )
      }
    }
  }

  private updateGrenades(worldDt: number) {
    if (!this.grenades.length || worldDt <= 0) return
    const snap = this._stepGrenades
    snap.length = 0
    for (let i = 0; i < this.grenades.length; i++) snap.push(this.grenades[i])
    for (let k = snap.length - 1; k >= 0; k--) {
      const gr = snap[k]
      if (!this.grenades.includes(gr)) continue
      gr.previous.copy(gr.pos)
      gr.fuse -= worldDt
      if (gr.fuse <= 0) {
        this.detonateGrenade(gr, false)
        continue
      }

      // Gravity + swept bounce using exact single-source-of-truth physics step (100% parity with player preview!)
      const kind: GrenadeKind = gr.kind ?? 'frag'
      const spec = grenadeSpec(kind)
      this.stepGrenadePhysics(gr.pos, gr.vel, spec, worldDt, (normal, impactSpeed) => {
        if (impactSpeed > 1.4) {
          const gSurf = this.surfaceAt(gr.pos, normal, false)
          this.fx.grenadeBounce(impactSpeed, gr.pos, gSurf)
        }
        gr.rot.multiplyScalar(normal.y >= 0.55 ? 0.45 : 0.62)
      })
      const speed = gr.vel.length()

      // Fuse trail & urgent pulsing beacon
      if (speed > 1.2) {
        this.fx.line(gr.previous, gr.pos, spec.trailHex, kind === 'nova' ? 0.022 : 0.016, 0.16)
      }
      gr.visual.root.rotation.x += gr.rot.x * worldDt
      gr.visual.root.rotation.y += gr.rot.y * worldDt
      gr.visual.root.rotation.z += gr.rot.z * worldDt
      const urgent = gr.fuse < 0.72
      const blink = Math.sin(this.worldTime * (urgent ? 32 : 12)) > 0
      const dimHex = kind === 'nova' ? 0x104458 : isHeGrenade(kind) ? 0x5c2408 : 0x5c0c08
      gr.visual.ledMat.color.setHex(blink ? spec.ledHex : dimHex).multiplyScalar(blink ? 2.2 : 0.8)
      gr.visual.halo.scale.setScalar(blink ? (urgent ? 0.96 : 0.64) : 0.26)

      gr.beepTimer -= worldDt
      if (gr.beepTimer <= 0) {
        gr.beepTimer = urgent ? 0.14 : 0.42
        this.fx.grenadeBeep(urgent, gr.pos)
      }
    }
    snap.length = 0
  }

  private syncNavBarriers() {
    for (let id = 0; id < this.sector.barrierCount; id++) {
      const integrity = this.destructibles.barrierCoverIntegrity(id)
      this.nav.setBarrierCoverHeight(id, integrity >= 0.5 ? 1.12 : 0.28)
    }
  }

  private isCoverIntact(coverId: number): boolean {
    if (coverId >= POD_COVER_ID_BASE) {
      return this.reinforcements.isPodCoverIntact(coverId)
    }
    if (coverId >= 0 && coverId < this.sector.barrierCount) {
      return this.destructibles.barrierCoverIntegrity(coverId) >= 0.5
    }
    if (this.sector.crateCoverIds.includes(coverId)) {
      const cov = this.sector.cover[coverId]
      if (!cov) return false
      for (let i = 0; i < this.props.length; i++) {
        const p = this.props[i]
        if (p.destroyed || p.streamDisabled || p.isBarrel) continue
        const pp = p.body.translation()
        if (Math.hypot(pp.x - cov.x, pp.z - cov.z) < 2.2) return true
      }
      return false
    }
    return true
  }

  private pushNavHazard(list: NavHazard[], count: number, x: number, z: number, radius: number): number {
    let entry = list[count]
    if (!entry) {
      entry = { x, z, radius }
      list[count] = entry
    } else {
      entry.x = x
      entry.z = z
      entry.radius = radius
    }
    return count + 1
  }

  private refreshTacticalGrid(worldDt: number) {
    const profile = AI_PROFILES[this.settings.aiLevel]
    let navCount = 0
    let covCount = 0
    for (let i = 0; i < this.grenades.length; i++) {
      const gr = this.grenades[i]
      const hr = Math.max(5.4, (gr.blastRadius ?? 5.2) + 1.0)
      navCount = this.pushNavHazard(this._navHazards, navCount, gr.pos.x, gr.pos.z, hr)
      covCount = this.pushNavHazard(this._coverHazards, covCount, gr.pos.x, gr.pos.z, hr)
    }
    for (let i = 0; i < this.rockets.length; i++) {
      const rk = this.rockets[i]
      navCount = this.pushNavHazard(this._navHazards, navCount, rk.pos.x, rk.pos.z, 5.8)
      covCount = this.pushNavHazard(this._coverHazards, covCount, rk.pos.x, rk.pos.z, 5.8)
    }
    let ignitedCount = 0
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i]
      if (!p.isBarrel || p.destroyed || p.streamDisabled) continue
      const pp = p.body.translation()
      let flaming = p.ignitedFuse > 0
      if (!flaming) {
        for (let li = 0; li < p.leaks.length; li++) {
          if (p.leaks[li].flaming) {
            flaming = true
            break
          }
        }
      }
      if (flaming) {
        navCount = this.pushNavHazard(this._navHazards, navCount, pp.x, pp.z, 5.8)
        covCount = this.pushNavHazard(this._coverHazards, covCount, pp.x, pp.z, 5.8)
        this._ignitedBarrelX[ignitedCount] = pp.x
        this._ignitedBarrelZ[ignitedCount] = pp.z
        ignitedCount++
      } else if (profile.smart) {
        // Mildly discourage taking cover right against an unexploded red fuel drum
        covCount = this.pushNavHazard(this._coverHazards, covCount, pp.x, pp.z, 2.4)
      }
    }
    this._ignitedBarrelCount = ignitedCount
    this._navHazardCount = navCount
    this._coverHazardCount = covCount

    if (!profile.smart) return
    this._threatMapTimer -= worldDt
    const movedSq = this.eye.distanceToSquared(this._lastThreatPos)
    const turned = Math.abs(this.yaw - this._lastThreatYaw)
    if (this._threatMapTimer <= 0 || movedSq > 1.96 || turned > 0.42 || navCount !== this._lastHazardCount) {
      this._threatMapTimer = 0.24
      this._lastThreatPos.copy(this.eye)
      this._lastThreatYaw = this.yaw
      this._lastHazardCount = navCount
      this.nav.updateThreatMap(
        this.eye.x,
        this.eye.y,
        this.eye.z,
        this.forward.x,
        this.forward.z,
        this._navHazards,
        navCount,
      )
    }
  }

  private findOpportunisticBarrel(b: Bot, muzzle: Vec, playerTarget: Vec): Vec | null {
    let bestDist = 3.7
    let chosen: Prop | null = null
    for (let i = 0; i < this.props.length; i++) {
      const p = this.props[i]
      if (!p.isBarrel || p.destroyed || p.streamDisabled || p.ignitedFuse > 0) continue
      const pp = p.body.translation()
      const dPlayer = Math.hypot(pp.x - playerTarget.x, pp.y - playerTarget.y, pp.z - playerTarget.z)
      if (dPlayer >= bestDist) continue
      let allyNear = false
      for (let j = 0; j < this.bots.length; j++) {
        const other = this.bots[j]
        if (!other.anatomy.alive || other.ai.extracted || other.team !== b.team) continue
        const op = this._botPositions[j] ?? other.body.translation()
        const safeRad = other.ai.isHvt ? 9.0 : 6.4
        if (Math.hypot(pp.x - op.x, pp.z - op.z) < safeRad) {
          allyNear = true
          break
        }
      }
      if (allyNear) continue
      this._barrelAim.set(pp.x, pp.y + 0.08, pp.z)
      this._peekCheckDir.copy(this._barrelAim).sub(muzzle)
      const dBot = this._peekCheckDir.length()
      if (dBot < 2.8 || dBot > 24) continue
      this._peekCheckDir.divideScalar(dBot)
      const hit = this.ray(muzzle, this._peekCheckDir, dBot + 0.4, b.body)
      if (hit && hit.collider.parent() === p.body) {
        bestDist = dPlayer
        chosen = p
      }
    }
    if (!chosen) return null
    const cp = chosen.body.translation()
    this._barrelAim.set(cp.x, cp.y + 0.08, cp.z)
    return this._barrelAim
  }

  private isPlayerWatchingPoint(pt: Vec): boolean {
    this._peekCheckDir.set(pt.x - this.eye.x, pt.y + 0.45 - this.eye.y, pt.z - this.eye.z)
    const dist = this._peekCheckDir.length()
    if (dist < 1.5 || dist > 88) return false
    this._peekCheckDir.divideScalar(dist)
    if (this._peekCheckDir.dot(this.forward) < 0.965) return false
    return !this.rayEnvironmentHit(this.eye, this._peekCheckDir, dist - 0.35)
  }

  private hasEnvLos(from: Vec, to: Vec) {
    this._losDir.copy(to).sub(from)
    const dist = this._losDir.length()
    if (dist < 1e-4) return true
    this._losDir.divideScalar(dist)
    return !this.rayEnvironmentHit(from, this._losDir, dist)
  }

  private buildSquadViews(
    computeLos: boolean,
    useCachedPos = false,
    team: SoldierTeam = 'enemy',
  ): SquadMemberView[] {
    const out = team === 'friendly' ? this._friendlySquadViews : this._squadViews
    const pool = team === 'friendly' ? this._friendlySquadViewPool : this._squadViewPool
    out.length = 0
    this._botPositions.length = this.bots.length
    this._botAlives.length = this.bots.length
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      let bp = this._botPositions[i]
      if (!bp) {
        bp = new V()
        this._botPositions[i] = bp
        bp.copy(b.body.translation())
      } else if (!useCachedPos) {
        bp.copy(b.body.translation())
      }
      this._botAlives[i] = b.anatomy.alive && !b.ai.extracted
      if (b.team !== team) continue
      const combatActive =
        b.anatomy.alive &&
        !b.ai.extracted &&
        (team === 'friendly' || !this.isMissionMode || b.ai.alertState === 'alert')
      let hasLos = b.ai.hadLos
      const maxCombatLos = THREAT_PROFILES[this.settings.threatTier].combatLosRange
      if (computeLos && combatActive && team === 'enemy') {
        this._botMuzzle.set(bp.x, bp.y + 0.42 - currentEyeDrop(b.loc, b.anatomy), bp.z)
        this._botAim.copy(this.eye)
        this._botAim.y -= T.MathUtils.lerp(0.22, 0.14, this.crouch)
        this._losDir.copy(this._botAim).sub(this._botMuzzle)
        const d = this._losDir.length()
        if (d > maxCombatLos) {
          hasLos = false
        } else if (d > 1e-4) {
          this._losDir.divideScalar(d)
          if (this.isObscuredBySmoke(this._botMuzzle, this._botAim)) {
            hasLos = false
          } else {
            const hit = this.ray(this._botMuzzle, this._losDir, d, b.body)
            // Treat unobstructed rays to playerCenter as visible too, avoiding parry3d's axial ray-capsule f32 miss.
            hasLos = !hit || hit.collider.parent() === this.player
          }
        } else {
          hasLos = true
        }
      }
      const injured =
        b.anatomy.clotCount > 0 ||
        b.anatomy.severed.armR ||
        b.anatomy.severed.armL ||
        b.anatomy.severed.legR ||
        b.anatomy.severed.legL ||
        (b.team === 'friendly' && b.hp < b.maxHp * 0.65)
      let entry = pool[i]
      if (!entry) {
        entry = {
          index: i,
          role: b.role,
          alive: combatActive,
          pos: this._botPositions[i],
          hasLos,
          injured,
          suppressed: b.ai.suppression,
          ai: b.ai,
        }
        pool[i] = entry
      } else {
        entry.index = i
        entry.role = b.role
        entry.alive = combatActive
        entry.pos = this._botPositions[i]
        entry.hasLos = hasLos
        entry.injured = injured
        entry.suppressed = b.ai.suppression
        entry.ai = b.ai
      }
      out.push(entry)
    }
    return out
  }

  /**
   * Faction-aware target selection for both Friendly and Enemy soldiers:
   * - Enemy bots evaluate [Player, ...alive friendly bots] with visibility bonus & hysteresis so firefights stay decisive.
   * - Friendly bots autonomously target the best live enemy bot across the base/sector!
   */
  private selectBotTarget(
    b: Bot,
    pos: Vec,
    muzzle: Vec,
    maxRange: number,
    prePlayerLos?: boolean,
  ): {
    hasTarget: boolean
    isPlayer: boolean
    targetBot: Bot | null
    targetPos: Vec
    targetVel: Vec
    dist: number
    visible: boolean
  } {
    const canSeePoint = (aim: Vec, targetBody: R.RigidBody): boolean => {
      this._losDir.copy(aim).sub(muzzle)
      const d = this._losDir.length()
      if (d > maxRange) return false
      if (d <= 1e-4) return true
      this._losDir.divideScalar(d)
      if (this.isObscuredBySmoke(muzzle, aim)) return false
      const hit = this.ray(muzzle, this._losDir, d, b.body)
      return !hit || hit.collider.parent() === targetBody
    }

    let bestScore = Infinity
    let bestIsPlayer = false
    let bestBot: Bot | null = null
    let bestBotIdx = -1
    let bestVisible = false
    let bestDist = Infinity

    // 1. Enemy bots consider the Player Operator as a high-priority hostile
    if (b.team === 'enemy') {
      this._botLosAim.copy(this.eye)
      this._botLosAim.y -= T.MathUtils.lerp(0.22, 0.14, this.crouch)
      const d = pos.distanceTo(this._botLosAim)
      const vis = prePlayerLos !== undefined ? prePlayerLos : canSeePoint(this._botLosAim, this.player)
      const sticky = b.ai.targetBotIndex === -1 && b.ai.targetSwitchTimer > 0 ? -4.2 : 0
      const score = d - (vis ? 18 : 0) - 3.2 + sticky
      bestScore = score
      bestIsPlayer = true
      bestVisible = vis
      bestDist = d
    }

    // 2. Evaluate all living opposing-team bots (seed active sticky target first via step -1 to prune
    //    earlier without closure allocation, while preserving exact lower-index tie-breaking via canTieBreakWin).
    const stickyIdx = b.ai.targetSwitchTimer > 0 ? b.ai.targetBotIndex : -1
    const hasSticky = stickyIdx >= 0 && stickyIdx < this.bots.length
    for (let step = hasSticky ? -1 : 0; step < this.bots.length; step++) {
      const j = step < 0 ? stickyIdx : step
      if (step >= 0 && j === stickyIdx) continue
      const other = this.bots[j]
      if (!other.anatomy.alive || other.ai.extracted || other.team === b.team) continue
      const op = this._botPositions[j] ?? other.body.translation()
      // Captured-base friendly garrisons stay focused on threats within 44m of their assigned base unless rallied!
      if (b.team === 'friendly' && b.ai.isGarrison && b.ai.garrisonHome && !this.garrisonsRallied) {
        if (Math.hypot(op.x - b.ai.garrisonHome.x, op.z - b.ai.garrisonHome.z) > 44) continue
      }
      this._botLosAim.set(op.x, op.y + 0.34 - currentEyeDrop(other.loc, other.anatomy), op.z)
      const d = pos.distanceTo(this._botLosAim)
      const sticky = j === stickyIdx ? -4.2 : 0
      const canTieBreakWin = bestBot !== null && j < bestBotIdx
      const optimistic = d - 18 + sticky
      if (canTieBreakWin ? optimistic > bestScore : optimistic >= bestScore) continue
      const vis = canSeePoint(this._botLosAim, other.body)
      const score = d - (vis ? 18 : 0) + sticky
      if (score < bestScore || (score === bestScore && canTieBreakWin)) {
        bestScore = score
        bestIsPlayer = false
        bestBot = other
        bestBotIdx = j
        bestVisible = vis
        bestDist = d
      }
    }

    if (bestIsPlayer) {
      if (b.ai.targetBotIndex !== -1) {
        b.ai.targetBotIndex = -1
        b.ai.targetSwitchTimer = 1.6
      }
      this._botTargetPos.copy(this.eye)
      this._botTargetPos.y -= T.MathUtils.lerp(0.22, 0.14, this.crouch)
      this._botTargetVel.copy(this.squad.estPlayerVel)
      return {
        hasTarget: true,
        isPlayer: true,
        targetBot: null,
        targetPos: this._botTargetPos,
        targetVel: this._botTargetVel,
        dist: bestDist,
        visible: bestVisible,
      }
    }

    if (bestBot) {
      if (b.ai.targetBotIndex !== bestBotIdx) {
        b.ai.targetBotIndex = bestBotIdx
        b.ai.targetSwitchTimer = 1.6
      }
      const op = this._botPositions[bestBotIdx] ?? bestBot.body.translation()
      this._botTargetPos.set(op.x, op.y + 0.34 - currentEyeDrop(bestBot.loc, bestBot.anatomy), op.z)
      this._botTargetVel.set(bestBot.loc.velX, 0, bestBot.loc.velZ)
      return {
        hasTarget: true,
        isPlayer: false,
        targetBot: bestBot,
        targetPos: this._botTargetPos,
        targetVel: this._botTargetVel,
        dist: bestDist,
        visible: bestVisible,
      }
    }

    b.ai.targetBotIndex = -1
    return {
      hasTarget: false,
      isPlayer: false,
      targetBot: null,
      targetPos: this._botTargetPos.copy(this.eye),
      targetVel: this._botTargetVel.setScalar(0),
      dist: pos.distanceTo(this.eye),
      visible: false,
    }
  }

  private steerAlongNav(
    b: Bot,
    botIndex: number,
    pos: Vec,
    goal: Vec,
    speed: number,
    avoidThreat: Vec | undefined,
    outMove: Vec,
  ) {
    const ai = b.ai
    const profile = AI_PROFILES[this.settings.aiLevel]
    const stealthWeight = profile.smart && avoidThreat ? profile.stealthWeight : 0
    const goalChanged =
      ai.path.length === 0 ||
      !Number.isFinite(ai.pathGoalX) ||
      !Number.isFinite(ai.pathGoalZ) ||
      Math.hypot(ai.pathGoalX - goal.x, ai.pathGoalZ - goal.z) > 1.35
    if (ai.pathTimer <= 0 || ai.pathIndex >= ai.path.length || goalChanged) {
      this.nav.findPath(pos, goal, avoidThreat, ai.path, stealthWeight)
      ai.pathGoalX = goal.x
      ai.pathGoalZ = goal.z
      ai.pathIndex = 0
      const base = profile.smart ? 0.34 : 0.42
      ai.pathTimer = base + ((botIndex * 0.023) % 0.14)
    }

    while (ai.pathIndex < ai.path.length - 1) {
      const wp = ai.path[ai.pathIndex]
      if (Math.hypot(wp.x - pos.x, wp.z - pos.z) < 0.72) ai.pathIndex++
      else break
    }

    const activeWp = ai.path[ai.pathIndex] ?? goal
    const dx = activeWp.x - pos.x
    const dz = activeWp.z - pos.z
    const dist = Math.hypot(dx, dz)
    if (dist < 0.08) return

    this._navDir.set(dx / dist, 0, dz / dist)

    // Dynamic-prop obstacle whisker feeler: steer cleanly around crates/barrels pushed into path!
    this._whiskerPos.set(pos.x, pos.y - 0.25, pos.z)
    const aheadHit = this.rayEnvironmentHit(this._whiskerPos, this._navDir, Math.min(1.15, dist))
    if (aheadHit) {
      const cos55 = 0.5736
      const sin55 = 0.8192
      this._whiskerDir.set(
        this._navDir.x * cos55 - this._navDir.z * sin55,
        0,
        this._navDir.x * sin55 + this._navDir.z * cos55,
      )
      const leftClear = !this.rayEnvironmentHit(this._whiskerPos, this._whiskerDir, 1.25)
      if (leftClear) {
        this._navDir.copy(this._whiskerDir)
      } else {
        this._whiskerDir.set(
          this._navDir.x * cos55 + this._navDir.z * sin55,
          0,
          -this._navDir.x * sin55 + this._navDir.z * cos55,
        )
        if (!this.rayEnvironmentHit(this._whiskerPos, this._whiskerDir, 1.25)) {
          this._navDir.copy(this._whiskerDir)
        }
      }
    }

    outMove.copy(this._navDir).multiplyScalar(speed)
    computeSquadSeparation(
      botIndex,
      pos,
      this._botPositions,
      this._botAlives,
      this._sepForce,
      profile.smart ? this.eye : undefined,
    )
    outMove.add(this._sepForce)
  }

  private pickFlankTarget(
    pos: Vec,
    playerPos: Vec,
    flankDir: number,
    idealDist: number,
    out: Vec,
    desiredAngle?: number,
  ): boolean {
    const profile = AI_PROFILES[this.settings.aiLevel]
    const dx = pos.x - playerPos.x
    const dz = pos.z - playerPos.z
    const baseAngle = Math.atan2(dx, dz)

    if (profile.smart) {
      let bestScore = Infinity
      let found = false
      const anchor = desiredAngle ?? baseAngle + 0.78 * flankDir
      const offsets =
        desiredAngle !== undefined ? [0, 0.28, -0.28, 0.58, -0.58] : [0.58, 0.96, 1.32, 0.3, -0.58]
      for (let i = 0; i < offsets.length; i++) {
        const ang = desiredAngle !== undefined ? anchor + offsets[i] : baseAngle + offsets[i] * flankDir
        for (const rScale of [1, 1.22, 0.82]) {
          const rad = Math.max(5.2, Math.min(16.5, idealDist * rScale))
          const flankLim = this.sector.flankBoundsLimit
          const tx = T.MathUtils.clamp(playerPos.x + Math.sin(ang) * rad, -flankLim, flankLim)
          const tz = T.MathUtils.clamp(playerPos.z + Math.cos(ang) * rad, -flankLim, flankLim)
          if (!this.nav.isWalkable(tx, tz)) continue
          const hz = this.nav.hazardAt(tx, tz)
          if (hz > 0.25) continue
          const exp = this.nav.exposureAt(tx, tz)
          const travel = Math.hypot(tx - pos.x, tz - pos.z)
          if (travel < 2.2) continue
          const score = travel * 0.35 + exp * 4.5 + hz * 10 + Math.abs(rad - idealDist) * 0.4
          if (score < bestScore) {
            bestScore = score
            this._flankCand.set(tx, this.nav.elevationAt(tx, tz) + 0.99, tz)
            found = true
          }
        }
      }
      if (found) {
        out.copy(this._flankCand)
        return true
      }
    }

    const flankLim = this.sector.flankBoundsLimit
    for (const deltaAng of [0.58, 0.92, 0.32, -0.58]) {
      const ang = baseAngle + deltaAng * flankDir
      const tx = T.MathUtils.clamp(playerPos.x + Math.sin(ang) * idealDist, -flankLim, flankLim)
      const tz = T.MathUtils.clamp(playerPos.z + Math.cos(ang) * idealDist, -flankLim, flankLim)
      if (this.nav.isWalkable(tx, tz)) {
        out.set(tx, this.nav.elevationAt(tx, tz) + 0.99, tz)
        return true
      }
    }
    return false
  }

  private spawnCorpsePools(t: AnatomicalTarget) {
    const a = t.anatomy
    if (a.frozen || a.deathPoolMode === 'cryo') return
    const goreMul = T.MathUtils.clamp(this.settings.gore, 0.25, 2.0)
    const weaponKey = (a.deathWeapon as WeaponImpactKind | undefined) ?? (t.thermalDeath ? 'x4' : 'vx07')
    const prof = WEAPON_BLOOD_PROFILES[weaponKey] ?? WEAPON_BLOOD_PROFILES.vx07
    const mode: DeathPoolMode = a.deathPoolMode ?? (t.thermalDeath ? 'thermal' : prof.corpsePoolMode)

    if (t.ragdoll) t.ragdoll.syncToRig(t.model, 1, false, true)
    t.model.root.updateMatrixWorld(true)

    const chestPt = new V(0, 0.24, 0)
    t.model.body.localToWorld(chestPt)
    const chestFloor = this.probeStaticFloor(chestPt.x, chestPt.y + 0.35, chestPt.z, 3.6)
    const fallbackPt = new V(t.corpsePos.x, Math.max(0.015, t.corpseGroundY), t.corpsePos.z)
    const basePt = chestFloor ? chestFloor.point : fallbackPt
    const baseNorm = chestFloor ? chestFloor.normal : up
    const baseSurf = chestFloor ? chestFloor.surface : this.surfaceAt(basePt, baseNorm)

    const hasPriorOpenBleed = a.bleedTrauma >= 0.45

    // 1. Pure thermal (Solaris Lightsaber / X-4 Phaser): seared char scorch; only bleeds if prior open wounds exist!
    if (mode === 'thermal') {
      this.gore.addPool(basePt, 0.96, baseNorm, true, false, { surface: baseSurf, priority: 2 })
      if (hasPriorOpenBleed) {
        const bleedScale = T.MathUtils.clamp(0.82 + a.bleedTrauma * 0.28, 0.85, 1.55) * goreMul
        this.gore.addPool(basePt, bleedScale, baseNorm, false, false, {
          surface: baseSurf,
          slowBleed: true,
          priority: 2,
        })
      }
      if (!a.headIntact) {
        const neckPt = new V()
        t.model.stumps.head.getWorldPosition(neckPt)
        const neckFl = this.probeStaticFloor(neckPt.x, neckPt.y + 0.3, neckPt.z, 3.4)
        this.gore.addPool(neckFl ? neckFl.point : neckPt, 0.68, neckFl?.normal ?? baseNorm, true, false, {
          surface: neckFl?.surface ?? baseSurf,
          priority: 1,
        })
      }
      return
    }

    // 2. Pure electric (Arc Conduit): ionized electric char; only bleeds if prior open wounds exist!
    if (mode === 'electric') {
      this.gore.addPool(basePt, 0.92, baseNorm, false, true, { surface: baseSurf, priority: 2 })
      if (hasPriorOpenBleed) {
        const bleedScale = T.MathUtils.clamp(0.82 + a.bleedTrauma * 0.28, 0.85, 1.5) * goreMul
        this.gore.addPool(basePt, bleedScale, baseNorm, false, false, {
          surface: baseSurf,
          slowBleed: true,
          priority: 2,
        })
      }
      return
    }

    // 3. Blunt trauma (Titan Shock Fist / Thrown Crate): NO large open arterial hemorrhage pool!
    //    Only leaves a subtle compact cranial bleed stain on head-crush kills or blood from prior open wounds.
    if (mode === 'blunt') {
      if (hasPriorOpenBleed) {
        const bleedScale = T.MathUtils.clamp(0.75 + a.bleedTrauma * 0.3, 0.8, 1.55) * goreMul
        this.gore.addPool(basePt, bleedScale, baseNorm, false, false, {
          surface: baseSurf,
          slowBleed: true,
          priority: 2,
        })
      } else if (a.deathZone === 'head' && a.headIntact && prof.cranialPoolScale > 0) {
        const headPt = new V(0, 0.16, 0)
        t.model.head.localToWorld(headPt)
        const headFl = this.probeStaticFloor(headPt.x, headPt.y + 0.3, headPt.z, 3.4)
        if (headFl) {
          this.gore.addPool(headFl.point, prof.cranialPoolScale * goreMul, headFl.normal, false, false, {
            surface: headFl.surface,
            slowBleed: true,
            priority: 1,
            skipSecondary: true,
          })
        }
      }
      return
    }

    // 4. Bleeding ballistic / blade / shrapnel / railgun corpses — weapon-matched creeping arterial hemorrhage pools!
    const traumaBoost =
      1.0 +
      Math.min(0.38, Math.max(0, a.bleedTrauma - 0.8) * 0.12) +
      (a.chestRuptured ? 0.22 : 0) +
      (a.torsoStage === 1 ? 0.08 : 0)
    const isIntactHeadshot = a.deathZone === 'head' && a.headIntact

    if (isIntactHeadshot) {
      // Anchor primary cranial arterial pool directly beneath the resting head!
      const headPt = new V(0, 0.16, 0)
      t.model.head.localToWorld(headPt)
      const headFl = this.probeStaticFloor(headPt.x, headPt.y + 0.3, headPt.z, 3.4)
      const hPt = headFl ? headFl.point : basePt
      const hNorm = headFl ? headFl.normal : baseNorm
      const hSurf = headFl ? headFl.surface : baseSurf
      const headScale = T.MathUtils.clamp(prof.cranialPoolScale * traumaBoost * goreMul, 0.72, 2.15)
      this.gore.addPool(hPt, headScale, hNorm, false, false, {
        surface: hSurf,
        slowBleed: true,
        priority: 2,
      })
      // If the soldier also took torso/limb rounds before the headshot, bleed under the chest too!
      if (a.bleedTrauma >= 1.15) {
        const torsoScale = T.MathUtils.clamp(prof.corpsePoolScale * 0.74 * goreMul, 0.85, 1.85)
        this.gore.addPool(basePt, torsoScale, baseNorm, false, false, {
          surface: baseSurf,
          slowBleed: true,
          priority: 2,
        })
      }
    } else {
      const mainScale = T.MathUtils.clamp(prof.corpsePoolScale * traumaBoost * goreMul, 0.88, 2.65)
      if (mode === 'railgun') {
        // Subtle seared/ionized rim beneath the railgun exit hemorrhage pool
        this.gore.addPool(basePt, mainScale * 0.42, baseNorm, false, true, {
          surface: baseSurf,
          priority: 1,
          skipSecondary: true,
        })
      }
      this.gore.addPool(basePt, mainScale, baseNorm, false, false, {
        surface: baseSurf,
        slowBleed: true,
        priority: 2,
      })
    }

    // Decapitated / head-popped corpses bleed heavily right from the severed neck stump!
    if (!a.headIntact) {
      const neckPt = new V()
      t.model.stumps.head.getWorldPosition(neckPt)
      const neckFl = this.probeStaticFloor(neckPt.x, neckPt.y + 0.3, neckPt.z, 3.4)
      const nPt = neckFl ? neckFl.point : basePt
      const nNorm = neckFl ? neckFl.normal : baseNorm
      const nSurf = neckFl ? neckFl.surface : baseSurf
      this.gore.addPool(nPt, T.MathUtils.clamp(1.28 * goreMul, 0.85, 1.68), nNorm, false, false, {
        surface: nSurf,
        slowBleed: true,
        priority: 2,
      })
    }

    // Severed limb stumps on resting corpses form secondary arterial stump pools where the stump meets the floor!
    const limbKeys: readonly LimbZone[] = ['armR', 'armL', 'legR', 'legL']
    let stumpPools = 0
    for (const lz of limbKeys) {
      if (!a.severed[lz] || stumpPools >= 2) continue
      const stumpPt = new V()
      t.model.stumps[lz].getWorldPosition(stumpPt)
      if (stumpPt.distanceToSquared(basePt) < 0.12) continue
      const sFl = this.probeStaticFloor(stumpPt.x, stumpPt.y + 0.3, stumpPt.z, 3.2)
      if (sFl) {
        this.gore.addPool(
          sFl.point,
          T.MathUtils.clamp(0.84 * goreMul, 0.58, 1.12),
          sFl.normal,
          false,
          false,
          {
            surface: sFl.surface,
            slowBleed: true,
            priority: 1,
            skipSecondary: true,
          },
        )
        stumpPools++
      }
    }
  }

  private updateCorpsePhysics(t: AnatomicalTarget, dt: number) {
    const a = t.anatomy
    if (a.disintegrating || a.disintegrated) return
    // Smoothly cool Dragon's Breath charred ember cracks down to blackened carbon over 6.5s
    if (t.charCoolTimer && t.charCoolTimer > 0 && dt > 0) {
      t.charCoolTimer = Math.max(0, t.charCoolTimer - dt)
      updateCharredRigHeat(t.model, t.charCoolTimer / 6.5)
      if (t.charCoolTimer > 1.5 && this.rand() < dt * 2.4) {
        this.fx.smoke(t.corpsePos, new V((this.rand() - 0.5) * 0.3, 0.9, (this.rand() - 0.5) * 0.3), {
          color: 0x201a17,
          size: 0.34,
          grow: 1.0,
          life: 0.85,
          opacity: 0.34,
          drag: 1.8,
          rise: 1.2,
        })
      }
    }
    // M-77 Sawblade Bullet-Time razor slide beat + glowing cut-seam cooling + dual-half ragdoll update!
    if (t.bisectSeamGlowU && t.bisectSeamGlowU.value > 0 && dt > 0) {
      if (!t.bisectDelay || t.bisectDelay.released) {
        t.bisectSeamGlowU.value = Math.max(0, t.bisectSeamGlowU.value - dt * 0.72)
        if (t.bisectSeamMat) t.bisectSeamMat.opacity = t.bisectSeamGlowU.value * 0.95
      }
    }
    if (t.bisectDelay && !t.bisectDelay.released) {
      t.bisectDelay.elapsed += dt
      const u = Math.min(1, t.bisectDelay.elapsed / t.bisectDelay.duration)
      const slide = u * u * 0.24
      t.model.root.position
        .copy(t.bisectDelay.baseOriginA)
        .addScaledVector(t.bisectDelay.slideDir, slide)
        .addScaledVector(t.bisectDelay.planeNormal, u * 0.036)
      if (t.bisectDelay.elapsed >= t.bisectDelay.duration) {
        this.releaseBisectRagdolls(t)
      }
      return
    }
    if (a.frozen) {
      // Frozen ice statues stay locked solidly in their exact pose and shed gentle sub-zero mist wisps!
      if (!a.frozenShattered && dt > 0) {
        t.cryoMistTimer = (t.cryoMistTimer ?? 0.4) - dt
        if (t.cryoMistTimer <= 0) {
          t.cryoMistTimer = 0.72 + this.rand() * 0.55
          this._ammoScratchA.set(t.corpsePos.x, t.corpseGroundY, t.corpsePos.z)
          this.fx.cryoMistWisp(this._ammoScratchA)
        }
      }
      return
    }
    const owTerrain = this.sector.openWorld?.terrain
    if (t.bisectRagdoll && t.bisectRig) {
      if (owTerrain && !owTerrain.hasPhysicsAt(t.corpsePos.x, t.corpsePos.z)) {
        t.bisectRagdoll.forceSleep()
        t.bisectRagdoll.sleepSynced = true
      } else {
        t.bisectRagdoll.update(
          dt,
          true,
          this.voidFloorY() + 0.5,
          owTerrain ? (x, z) => owTerrain.sampleHeightWithCraters(x, z) : undefined,
        )
      }
    }
    if (t.ragdoll) {
      if (owTerrain && !owTerrain.hasPhysicsAt(t.corpsePos.x, t.corpsePos.z)) {
        t.ragdoll.forceSleep()
        t.ragdoll.sleepSynced = true
        return
      }
      t.ragdoll.update(
        dt,
        true,
        this.voidFloorY() + 0.5,
        owTerrain ? (x, z) => owTerrain.sampleHeightWithCraters(x, z) : undefined,
      )
      if (t.ragdoll.sleepSynced && t.ragdoll.poolSpawned) return
      t.ragdoll.getCenter(t.corpsePos, true)
      this._poolProbe.set(t.corpsePos.x, t.corpsePos.y + 0.18, t.corpsePos.z)
      if (!t.ragdoll.poolSpawned) {
        const shadowHit = this.rayEnvironment(this._poolProbe, this._downVec, 3.2)
        t.corpseGroundY = shadowHit ? this._poolProbe.y - shadowHit.timeOfImpact + 0.016 : 0.016
        if (t.ragdoll.settled || t.ragdoll.age > 1.2) {
          t.ragdoll.poolSpawned = true
          a.corpsePoolSpawned = true
          this.spawnCorpsePools(t)
        }
      } else {
        const shadowHit = this.rayEnvironmentHit(this._poolProbe, this._downVec, 3.2)
        t.corpseGroundY = shadowHit ? this._poolProbe.y - shadowHit.timeOfImpact + 0.016 : 0.016
      }
    } else if ('body' in t) {
      // Fallback corpse collapse if no ragdoll exists
      if (a.corpseFall < 1) {
        a.corpseFall = Math.min(1, a.corpseFall + dt * 2.6)
        if (a.corpseFall >= 0.75 && !a.corpsePoolSpawned) {
          a.corpsePoolSpawned = true
          this.spawnCorpsePools(t)
        }
      }
      this.syncBotPose(t, t.corpsePos)
    }
  }

  private corpseTick(dt: number) {
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const c = this.corpses[i]
      this.updateCorpsePhysics(c, dt)
      c.age += dt
      if (Number.isFinite(this.settings.corpseDuration) && c.age >= this.settings.corpseDuration) {
        this.corpses.splice(i, 1)
        this.removeCorpse(c)
      }
    }
  }

  private processRagdollImpacts(t: AnatomicalTarget, worldDt: number) {
    if (!t.ragdoll) return
    if (t.ragdoll.sleepSynced && t.ragdoll.isIslandAsleep()) return
    const asleep = t.ragdoll.isAsleep()
    if (t.ragdoll.sleepSynced && asleep) return
    if (!asleep) {
      t.ragdoll.sleepSynced = false
      if (!t.model.root.matrixAutoUpdate) setSoldierMatrixAutoUpdate(t.model, true)
    }
    this._ragdollImpacts.length = 0
    t.ragdoll.detectImpacts(worldDt, -this.settings.gravity, this._ragdollImpacts)
    let tickBest: RagdollImpactEvent | undefined
    for (const ev of this._ragdollImpacts) {
      const surf = this.surfaceAt(ev.pos, ev.normal)
      this.fx.bodyImpact(ev.pos, ev.normal, ev.speed, ev.kind, surf, t.role === 'heavy', ev.horizontal)
      this.ragdollImpactCount++
      if (
        !tickBest ||
        (ev.kind === 'heavy' && tickBest.kind !== 'heavy') ||
        (ev.kind === tickBest.kind && ev.speed > tickBest.speed)
      ) {
        tickBest = ev
      }
      // Hard high-speed torso slams into walls, containers, barriers, or floors leave a directional blood/scorch smear!
      const slamMode = t.anatomy.deathPoolMode ?? (t.thermalDeath ? 'thermal' : 'bleed')
      const slamBleeds = slamMode === 'bleed' || slamMode === 'railgun' || t.anatomy.bleedTrauma >= 0.45
      if (
        ev.kind === 'heavy' &&
        ev.speed >= 4.2 &&
        (slamBleeds || slamMode === 'thermal' || slamMode === 'electric')
      ) {
        const probeDir = ev.normal.clone().negate()
        const surfHit = this.probeVisualRay(ev.pos, probeDir, 0.72, false)
        if (surfHit) {
          this.gore.addPool(
            surfHit.point,
            Math.min(1.18, 0.52 + ev.speed * 0.065),
            surfHit.normal,
            !slamBleeds && slamMode === 'thermal',
            !slamBleeds && slamMode === 'electric',
            {
              style: 'smear',
              dir: ev.horizontal ? new V(0, -1, 0) : null,
              surface: surfHit.surface,
              priority: 1,
              forceProject: !!surfHit.dynamicParent,
              preferParent: surfHit.dynamicParent,
            },
          )
        }
      }
    }
    if (tickBest) this.lastRagdollImpact = tickBest
    t.ragdoll.syncToRig(t.model, 1, false, true)
    t.ragdoll.getCenter(t.corpsePos, true)
    if (asleep && t.ragdoll.poolSpawned) {
      t.ragdoll.capturePrevious(true)
      t.shade.position.set(t.corpsePos.x, t.corpseGroundY, t.corpsePos.z)
      t.shade.visible = t.corpsePos.y - t.corpseGroundY < 1.6
      setSoldierMatrixAutoUpdate(t.model, false)
      t.ragdoll.sleepSynced = true
    }
  }

  private getHvtBot(): Bot | undefined {
    for (let i = 0; i < this.bots.length; i++) {
      const b = this.bots[i]
      if (b.ai.isHvt && b.anatomy.alive && !b.ai.extracted) return b
    }
    return undefined
  }

  /** Deploy a dense volumetric tactical smoke screen that blocks sightlines & bot markers. */
  private deployTacticalSmoke(origin: Vec, duration = 7.5, force = false): boolean {
    if (!force && this.worldTime - this.lastSmokeTime < 5.5) return false
    if (this.smokeClouds.length >= 2) this.smokeClouds.shift()
    this.lastSmokeTime = this.worldTime
    const p = origin.clone()
    this.smokeClouds.push({
      pos: p,
      radius: 3.9,
      age: 0,
      duration,
      emitAccum: 0,
    })
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2 + this.rand() * 0.4
      const rad = 0.25 + this.rand() * 1.45
      this.fx.smoke(
        new V(p.x + Math.cos(ang) * rad, p.y + 0.35 + this.rand() * 0.9, p.z + Math.sin(ang) * rad),
        new V(
          Math.cos(ang) * (1.2 + this.rand() * 1.4),
          0.7 + this.rand() * 0.9,
          Math.sin(ang) * (1.2 + this.rand() * 1.4),
        ),
        {
          color: i % 3 === 0 ? 0xd4dde4 : 0xb2bec8,
          size: 1.05 + this.rand() * 0.5,
          grow: 1.85,
          life: 2.0 + this.rand() * 0.7,
          opacity: 0.88,
          rise: 0.28,
        },
      )
    }
    this.fx.audio.uiCue('smokePop')
    return true
  }

  /** Pop an immediate break-contact smoke screen across the breach side when the HVT begins breakout! */
  private deployBreakoutSmoke() {
    const hvt = this.getHvtBot()
    if (!hvt) return
    const hp = vec(hvt.body.translation())
    const layout = this.sector.vipLayout
    if (layout && hp.y > layout.deckMinY - 0.2) {
      const east = layout.chokePoints.find((c) => c.side === 'east')
      const west = layout.chokePoints.find((c) => c.side === 'west')
      const center = layout.chokePoints.find((c) => c.side === 'center')
      // Pop smoke across whichever Suite doorway / flank the player is pushing
      if (this.eye.x > 2.5 && east) {
        this.deployTacticalSmoke(new V(east.x + 1.4, east.y, east.z), 7.5, true)
      } else if (this.eye.x < -5.5 && west) {
        this.deployTacticalSmoke(new V(west.x - 1.4, west.y, west.z), 7.5, true)
      } else if (center) {
        this.deployTacticalSmoke(new V(hp.x, center.y, center.z + 1.4), 7.5, true)
      } else {
        const mid = hp.clone().lerp(this.eye, 0.38)
        mid.y = this.nav.elevationAt(mid.x, mid.z)
        this.deployTacticalSmoke(mid, 7.5, true)
      }
    } else {
      const mid = hp.clone().lerp(this.eye, 0.38)
      mid.y = this.nav.elevationAt(mid.x, mid.z)
      this.deployTacticalSmoke(mid, 7.5, true)
    }
  }

  private updateSmokeClouds(worldDt: number) {
    if (worldDt <= 0 || this.smokeClouds.length === 0) return
    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      const sc = this.smokeClouds[i]
      sc.age += worldDt
      if (sc.age >= sc.duration) {
        this.smokeClouds.splice(i, 1)
        continue
      }
      if (sc.age < sc.duration - 1.6) {
        sc.emitAccum += worldDt
        while (sc.emitAccum >= 0.14) {
          sc.emitAccum -= 0.14
          const ang = this.rand() * Math.PI * 2
          const r = this.rand() * 1.95
          this.fx.smoke(
            new V(
              sc.pos.x + Math.cos(ang) * r,
              sc.pos.y + 0.3 + this.rand() * 1.15,
              sc.pos.z + Math.sin(ang) * r,
            ),
            new V((this.rand() - 0.5) * 0.75, 0.45 + this.rand() * 0.45, (this.rand() - 0.5) * 0.75),
            {
              color: 0xc2ccd4,
              size: 1.1 + this.rand() * 0.55,
              grow: 1.65,
              life: 1.7 + this.rand() * 0.55,
              opacity: 0.84,
              rise: 0.24,
            },
          )
        }
      }
    }
  }

  /** True if the line segment `from -> to` intersects an active opaque tactical smoke cloud. */
  private isObscuredBySmoke(from: Vec, to: Vec): boolean {
    if (this.smokeClouds.length === 0) return false
    const dx = to.x - from.x
    const dy = to.y - from.y
    const dz = to.z - from.z
    const lenSq = dx * dx + dy * dy + dz * dz
    if (lenSq < 1e-4) return false
    for (let i = 0; i < this.smokeClouds.length; i++) {
      const sc = this.smokeClouds[i]
      if (sc.age < 0.2 || sc.age > sc.duration - 1.1) continue
      const cx = sc.pos.x
      const cy = sc.pos.y + 1.35
      const cz = sc.pos.z
      const t = Math.max(
        0,
        Math.min(1, ((cx - from.x) * dx + (cy - from.y) * dy + (cz - from.z) * dz) / lenSq),
      )
      const px = from.x + dx * t - cx
      const py = from.y + dy * t - cy
      const pz = from.z + dz * t - cz
      const effR = sc.radius * 0.72
      if (px * px + py * py + pz * pz <= effR * effR) return true
    }
    return false
  }

  private extractHvtBot() {
    const hvt = this.getHvtBot()
    if (!hvt) return
    hvt.ai.extracted = true
    hvt.ai.coverId = -1
    hvt.burstLeft = 0
    hvt.muzzleTimer = 0
    hvt.ai.laserTime = 0
    hvt.ai.grenadeWindup = 0
    hvt.ai.callTag = ''
    hvt.model.root.visible = false
    hvt.model.muzzleFlash.visible = false
    hvt.model.vitalOverlay.head.visible = false
    hvt.model.vitalOverlay.heart.visible = false
    hvt.model.vitalOverlay.graceRing.visible = false
    hvt.shade.visible = false
    hvt.marker.hidden = true
    // Zero interaction groups before disabling collider/body to prevent Rapier 0.19 ghost-collider hits.
    hvt.collider.setCollisionGroups(0)
    hvt.collider.setSolverGroups(0)
    hvt.collider.setEnabled(false)
    hvt.body.setEnabled(false)
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  /** Clamp a desired tactical point to the nearest walkable TacticalNav cell. */
  private pickWalkableNear(tx: number, tz: number, fallback: Vec, out: Vec): Vec {
    const lim = this.sector.navBoundsLimit
    const cx = T.MathUtils.clamp(tx, -lim, lim)
    const cz = T.MathUtils.clamp(tz, -lim, lim)
    if (this.nav.isWalkable(cx, cz)) {
      return out.set(cx, this.nav.elevationAt(cx, cz) + 0.99, cz)
    }
    for (const r of [1.2, 2.4, 3.6]) {
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4
        const nx = T.MathUtils.clamp(cx + Math.cos(a) * r, -lim, lim)
        const nz = T.MathUtils.clamp(cz + Math.sin(a) * r, -lim, lim)
        if (this.nav.isWalkable(nx, nz)) {
          return out.set(nx, this.nav.elevationAt(nx, nz) + 0.99, nz)
        }
      }
    }
    return out.copy(fallback)
  }

  /**
   * Sample a point `lookahead` meters AHEAD of the VIP along his active route polyline
   * (stairways, doorways, cargo lanes, evac pad approach) so the Point-Man sweeps real
   * corners & corridors ahead of the VIP instead of overshooting straight into walls!
   */
  private sampleVipRouteAhead(hvt: Bot, hvtPos: Vec, lookahead: number, out: Vec): Vec {
    const layout = this.sector.vipLayout
    const activePad = this.mission.getActiveVipEvacPos(this.sector) ?? this.sector.exfilPos
    if (!layout || !activePad) {
      return this.pickWalkableNear(hvtPos.x, hvtPos.z, hvtPos, out)
    }

    const ai = hvt.ai
    const onUpperDeck = hvtPos.y > 2.2
    let rem = Math.max(1.0, lookahead)
    let curX = hvtPos.x
    let curY = hvtPos.y - 0.99
    let curZ = hvtPos.z

    const walkWaypoints = (
      wps: readonly (readonly [number, number, number])[],
      startIdx: number,
    ): boolean => {
      for (let i = Math.max(0, startIdx); i < wps.length; i++) {
        const wx = wps[i][0]
        const wy = wps[i][1]
        const wz = wps[i][2]
        const dx = wx - curX
        const dz = wz - curZ
        const seg = Math.hypot(dx, dz)
        if (seg < 0.05) {
          curX = wx
          curY = wy
          curZ = wz
          continue
        }
        if (rem <= seg) {
          const t = rem / seg
          const tx = curX + dx * t
          const tz = curZ + dz * t
          this.pickWalkableNear(tx, tz, out.set(wx, wy + 0.99, wz), out)
          return true
        }
        rem -= seg
        curX = wx
        curY = wy
        curZ = wz
      }
      return false
    }

    if (onUpperDeck && layout.upperRoutes.length > 0) {
      const upperIdx = ai.vipRouteId >= 0 ? ai.vipRouteId : 0
      const upper = layout.upperRoutes[upperIdx] ?? layout.upperRoutes[0]
      if (walkWaypoints(upper.waypoints, ai.vipWaypointIdx)) return out
      // Continue smoothly from stair landing toward matching lower route / evac pad
      const padDx = activePad.x - curX
      const padDz = activePad.z - curZ
      const padLen = Math.hypot(padDx, padDz)
      if (padLen > 0.2) {
        const t = Math.min(1, rem / padLen)
        return this.pickWalkableNear(curX + padDx * t, curZ + padDz * t, activePad, out)
      }
      return this.pickWalkableNear(curX, curZ, out.set(curX, curY + 0.99, curZ), out)
    }

    if (layout.lowerRoutes.length > 0 && ai.vipLowerRouteId >= 0) {
      const lower = layout.lowerRoutes[ai.vipLowerRouteId] ?? layout.lowerRoutes[0]
      if (walkWaypoints(lower.waypoints, ai.vipWaypointIdx)) return out
    }

    const padDx = activePad.x - curX
    const padDz = activePad.z - curZ
    const padLen = Math.hypot(padDx, padDz)
    if (padLen > 0.2) {
      const t = Math.min(1, rem / padLen)
      return this.pickWalkableNear(curX + padDx * t, curZ + padDz * t, activePad, out)
    }
    return this.pickWalkableNear(activePad.x, activePad.z, activePad, out)
  }

  /**
   * Measure the live close-protection detail's screening & vanguard geometry relative to the VIP,
   * his escape route direction, and the player's threat vector (zero per-tick allocations).
   */
  private analyzeVipEscortScreen(
    hvt: Bot,
    hvtPos: Vec,
    routeDirX: number,
    routeDirZ: number,
    toPlX: number,
    toPlZ: number,
    toPlDist: number,
  ) {
    const res = this._vipScreenRes
    res.escortsAlive = 0
    res.escortsNearby = 0
    res.escortLeading = false
    res.escortScreening = false
    res.nearestEscortDist = Infinity
    res.anchorX = hvtPos.x
    res.anchorZ = hvtPos.z

    const plUx = toPlDist > 0.1 ? toPlX / toPlDist : 0
    const plUz = toPlDist > 0.1 ? toPlZ / toPlDist : 1
    let sumX = 0
    let sumZ = 0
    let wSum = 0

    for (let i = 0; i < this.bots.length; i++) {
      const m = this.bots[i]
      if (m === hvt || m.team !== 'enemy' || !m.anatomy.alive || m.ai.extracted) continue
      if (m.ai.squadOrder !== 'escort') continue
      if (isDowned(m.anatomy)) continue
      const mp = this._botPositions[i] ?? vec(m.body.translation())
      const dx = mp.x - hvtPos.x
      const dz = mp.z - hvtPos.z
      const dHvt = Math.hypot(dx, dz)
      if (dHvt > 32) continue

      res.escortsAlive++
      if (dHvt < 15.0) res.escortsNearby++
      if (dHvt < res.nearestEscortDist) res.nearestEscortDist = dHvt

      const w = 1 / (1 + dHvt * 0.22)
      sumX += mp.x * w
      sumZ += mp.z * w
      wSum += w

      // Vanguard check: escort is genuinely ahead of VIP along escape lane (and not far off-axis)
      const projRoute = dx * routeDirX + dz * routeDirZ
      const latRoute = Math.abs(dx * -routeDirZ + dz * routeDirX)
      if (projRoute > 0.85 && latRoute < 7.5 && Math.abs(mp.y - hvtPos.y) < 3.0) {
        res.escortLeading = true
      }

      // Threat screen check: escort is closer to player than VIP & positioned inside the forward threat arc!
      if (toPlDist > 0.5 && dHvt < 13.5) {
        const escortPlDist = Math.hypot(this.eye.x - mp.x, this.eye.z - mp.z)
        const projThreat = dx * plUx + dz * plUz
        const latThreat = Math.abs(dx * -plUz + dz * plUx)
        const angularAlign = dHvt > 0.2 ? projThreat / dHvt : 0
        if (
          (projThreat > 0.7 && escortPlDist < toPlDist - 0.35 && latThreat < 5.5) ||
          (dHvt < 6.5 && angularAlign > 0.48 && escortPlDist <= toPlDist + 0.5)
        ) {
          res.escortScreening = true
        }
      }
    }

    if (wSum > 1e-4) {
      res.anchorX = sumX / wSum
      res.anchorZ = sumZ / wSum
    }
    return res
  }

  /**
   * Compute HVT's active breakout waypoint across BOTH opposite Command Deck exits
   * (West Emergency Stairs vs. East Exterior/Interior Stairs) and BOTH Evacuation Pads
   * (SW Helipad vs. SE Armored Evac Pad), dynamically pivoting away from the player's intercept vector
   * and signaling `doorwayBlocked` when the player physically seals his exit lane!
   */
  private updateVipBreakoutRoute(b: Bot, pos: Vec, outGoal: Vec): { goal: Vec; doorwayBlocked: boolean } {
    const ai = b.ai
    const layout = this.sector.vipLayout
    const activePad = this.mission.getActiveVipEvacPos(this.sector) ?? this.sector.exfilPos
    if (!layout || !activePad) {
      return { goal: outGoal.copy(activePad ?? pos), doorwayBlocked: false }
    }

    const onUpperDeck = pos.y > 2.2
    if (onUpperDeck) {
      // Dynamically pick the OPPOSITE Command Deck exit from where the player is breaching!
      // Route 0 = West Escape Stairs, Route 1 = East Exterior Maintenance Stairs, Route 2 = East Interior Stairs
      const curUpper = ai.vipRouteId >= 0 ? layout.upperRoutes[ai.vipRouteId] : undefined
      const curDoorWp = curUpper?.waypoints[Math.min(ai.vipWaypointIdx, curUpper.waypoints.length - 1)]
      const curDoorContested =
        !!curDoorWp &&
        this.eye.y > 1.7 &&
        Math.hypot(this.eye.x - curDoorWp[0], this.eye.z - curDoorWp[2]) < 7.5
      const canSwitchUpper =
        ai.vipRouteId < 0 || (pos.x > -13.5 && pos.x < 11.5 && (ai.vipRelocateTimer <= 0 || curDoorContested))
      if (canSwitchUpper) {
        let bestId = 0
        let bestScore = Infinity
        for (let r = 0; r < layout.upperRoutes.length; r++) {
          const route = layout.upperRoutes[r]
          const doorWp = route.waypoints[0]
          let score = Math.hypot(doorWp[0] - pos.x, doorWp[2] - pos.z) * 0.22
          // Strongly penalize exiting toward the side the player is currently pushing!
          if (this.eye.x > 2.0 && route.side === 'east') score += 22
          if (this.eye.x < -4.0 && route.side === 'west') score += 22
          // Extra heavy penalty if player is right on that doorway or stairwell
          for (let w = 0; w < route.waypoints.length; w++) {
            const wp = route.waypoints[w]
            const dPlayer = Math.hypot(this.eye.x - wp[0], this.eye.z - wp[2])
            if (dPlayer < 13) score += (13 - dPlayer) * 1.9
          }
          // Prefer exterior stairs slightly over interior wing
          if (r === 2) score += 2.5
          // Align gently with preferred evac pad when player isn't forcing the opposite side
          if (route.side === 'west' && this.mission.vipEvacZoneIdx === 0) score -= 2.2
          if (route.side === 'east' && this.mission.vipEvacZoneIdx === 1) score -= 2.2
          if (score < bestScore) {
            bestScore = score
            bestId = r
          }
        }
        if (bestId !== ai.vipRouteId) {
          ai.vipRouteId = bestId
          ai.vipWaypointIdx = 0
          ai.pathTimer = 0
          const chosenSide = layout.upperRoutes[bestId]?.side
          if (chosenSide === 'west') this.mission.setVipEvacZone(0, this.sector)
          else if (chosenSide === 'east') this.mission.setVipEvacZone(1, this.sector)
        }
        ai.vipRelocateTimer = 0.85
      }

      const upperRoute = layout.upperRoutes[ai.vipRouteId] ?? layout.upperRoutes[0]
      const wps = upperRoute.waypoints
      while (ai.vipWaypointIdx < wps.length - 1) {
        const wp = wps[ai.vipWaypointIdx]
        if (Math.hypot(wp[0] - pos.x, wp[2] - pos.z) < 1.95) ai.vipWaypointIdx++
        else break
      }
      const wp = wps[Math.min(ai.vipWaypointIdx, wps.length - 1)]

      // Detect if the player is physically sealing our chosen upper doorway / stairwell right ahead of us!
      const toWpX = wp[0] - pos.x
      const toWpZ = wp[2] - pos.z
      const toWpLen = Math.hypot(toWpX, toWpZ) || 1
      const toPlX = this.eye.x - pos.x
      const toPlZ = this.eye.z - pos.z
      const toPlDist = Math.hypot(toPlX, toPlZ)
      const plOnUpper = this.eye.y > 1.7
      const plAheadDot = toPlDist > 0.1 ? (toWpX * toPlX + toWpZ * toPlZ) / (toWpLen * toPlDist) : 0
      const doorwaySealed =
        plOnUpper &&
        ((toPlDist < 8.5 && plAheadDot > 0.45) ||
          (Math.hypot(this.eye.x - wp[0], this.eye.z - wp[2]) < 5.0 && toPlDist < 11.5))
      if (doorwaySealed) {
        const safe = findSafeVipCover(
          pos,
          this.eye,
          layout.bunkerSpots,
          (f, t) => this.hasEnvLos(f, t),
          this.nav,
          this._coverHazards,
          this._coverHazardCount,
        )
        if (safe) {
          return { goal: outGoal.copy(safe.pos), doorwayBlocked: true }
        }
      }

      return { goal: outGoal.set(wp[0], wp[1] + 0.99, wp[2]), doorwayBlocked: false }
    }

    // Ground-floor leg: score all 4 lower routes across BOTH SW Helipad & SE Evac Pad!
    const pickBestLowerRoute = (excludeRouteId = -1): number => {
      let bestId = 0
      let bestScore = Infinity
      for (let r = 0; r < layout.lowerRoutes.length; r++) {
        if (r === excludeRouteId) continue
        const route = layout.lowerRoutes[r]
        const firstWp = route.waypoints[0]
        const destPad = layout.evacZones[route.evacIdx]?.pos ?? activePad
        let score =
          Math.hypot(firstWp[0] - pos.x, firstWp[2] - pos.z) * 0.34 +
          Math.hypot(destPad.x - pos.x, destPad.z - pos.z) * 0.16
        // Heavily avoid routes or evac pads the player is actively camping!
        const dPadPlayer = Math.hypot(this.eye.x - destPad.x, this.eye.z - destPad.z)
        if (dPadPlayer < 17) score += (17 - dPadPlayer) * 2.0
        for (let w = 0; w < route.waypoints.length - 1; w++) {
          const wp = route.waypoints[w]
          const dPlayer = Math.hypot(this.eye.x - wp[0], this.eye.z - wp[2])
          if (dPlayer < 14) score += (14 - dPlayer) * 1.7
        }
        if (score < bestScore) {
          bestScore = score
          bestId = r
        }
      }
      return bestId
    }

    if (ai.vipLowerRouteId < 0) {
      const chosen = pickBestLowerRoute()
      ai.vipLowerRouteId = chosen
      ai.vipWaypointIdx = 0
      ai.pathTimer = 0
      const targetEvac = layout.lowerRoutes[chosen]?.evacIdx ?? 0
      this.mission.setVipEvacZone(targetEvac, this.sector)
    } else if (ai.vipRelocateTimer <= 0 && pos.z < 18.0 && layout.lowerRoutes.length > 1) {
      // Mid-route dynamic pivot: if player blocks our lane or camps our target pad, reroute (even to the OTHER pad)!
      const curRoute = layout.lowerRoutes[ai.vipLowerRouteId]
      const nextWp = curRoute.waypoints[Math.min(ai.vipWaypointIdx, curRoute.waypoints.length - 1)]
      const toWpX = nextWp[0] - pos.x
      const toWpZ = nextWp[2] - pos.z
      const toWpLen = Math.hypot(toWpX, toWpZ) || 1
      const toPlX = this.eye.x - pos.x
      const toPlZ = this.eye.z - pos.z
      const toPlDist = Math.hypot(toPlX, toPlZ)
      const curPad = layout.evacZones[curRoute.evacIdx]?.pos ?? activePad
      const playerCampingPad = Math.hypot(this.eye.x - curPad.x, this.eye.z - curPad.z) < 13.0
      const playerBlockingLane =
        toPlDist < 12.0 && (toWpX * toPlX + toWpZ * toPlZ) / (toWpLen * (toPlDist || 1)) > 0.5
      if (playerBlockingLane || playerCampingPad) {
        const altId = pickBestLowerRoute(ai.vipLowerRouteId)
        if (altId !== ai.vipLowerRouteId) {
          const prevEvac = this.mission.vipEvacZoneIdx
          ai.vipLowerRouteId = altId
          ai.vipWaypointIdx = 0
          ai.pathTimer = 0
          ai.vipRelocateTimer = 2.4
          const newEvac = layout.lowerRoutes[altId]?.evacIdx ?? 0
          this.mission.setVipEvacZone(newEvac, this.sector)
          if (newEvac !== prevEvac) {
            this.say(`HVT REROUTING  /  HEADING FOR ${this.mission.vipEvacLabel}`, 2.4)
          }
        }
      }
    }

    const lowerRoute = layout.lowerRoutes[ai.vipLowerRouteId] ?? layout.lowerRoutes[0]
    const wps = lowerRoute.waypoints
    while (ai.vipWaypointIdx < wps.length - 1) {
      const wp = wps[ai.vipWaypointIdx]
      if (Math.hypot(wp[0] - pos.x, wp[2] - pos.z) < 2.15) ai.vipWaypointIdx++
      else break
    }
    const wp = wps[Math.min(ai.vipWaypointIdx, wps.length - 1)]
    return { goal: outGoal.set(wp[0], wp[1] + 0.99, wp[2]), doorwayBlocked: false }
  }

  /**
   * Compute tactical Close-Protection Detail goal for an escort bodyguard:
   * - bunker: 4 spread defensive posts (East Door, West Door, East Landing Grenadier, Suite Medic)
   * - breakout: route-polyline Point-Man (slot 1) sweeping ahead of the VIP, Threat Shield / Rear-Guard
   *             (slot 0) physically interposing between the player and VIP, Flank Denial (slot 2) opening
   *             off-axis crossfire + frags, Close Medic Shield (slot 3) on VIP's threat flank, plus
   *             optional 5th Interdictor (slot 4) pushing out to fix an intercepting player!
   * - evac_hold: tight forward-weighted defensive arc ALWAYS between the player and the VIP on the pad!
   */
  private computeEscortGoal(b: Bot, hvt: Bot, hvtPos: Vec, pos: Vec, out: Vec): { goal: Vec; tag: string } {
    const slot = Math.max(0, b.ai.escortSlot)
    const phase = this.mission.vipPhase
    const layout = this.sector.vipLayout
    const activePad = this.mission.getActiveVipEvacPos(this.sector) ?? this.sector.exfilPos

    if (phase === 'bunker' && layout) {
      const playerOnDeck = this.eye.y >= layout.deckMinY - 0.3 && this.eye.z <= layout.deckMaxZ + 1.5
      if (playerOnDeck && this.eye.x > -11.5 && this.eye.x < 10.2) {
        // Player breached inside the Command Suite -> spread crossfire interposition strictly between player & VIP!
        const frac = slot === 0 ? 0.52 : slot === 1 ? 0.44 : slot === 2 ? 0.58 : 0.32
        const lat = slot === 0 ? 1.8 : slot === 1 ? -1.8 : slot === 2 ? 3.2 : -0.7
        const tx = T.MathUtils.lerp(hvtPos.x, this.eye.x, frac) + lat
        const tz = T.MathUtils.lerp(hvtPos.z, this.eye.z, frac)
        return { goal: this.pickWalkableNear(tx, tz, hvtPos, out), tag: 'SCREEN' }
      }
      const chokeLanding = layout.chokePoints.find((c) => c.side === 'landing') ?? layout.chokePoints[0]
      const chokeEast = layout.chokePoints.find((c) => c.side === 'east') ?? layout.chokePoints[0]
      const chokeWest = layout.chokePoints.find((c) => c.side === 'west') ?? layout.chokePoints[0]
      const chokeCenter = layout.chokePoints.find((c) => c.side === 'center') ?? layout.chokePoints[0]

      if (slot === 0) {
        // East Heavy Lead Bodyguard: holds East Suite Doorway / East Landing choke
        const c = this.eye.x > 4 ? chokeLanding : chokeEast
        return { goal: out.set(c.x, c.y + 0.99, c.z), tag: 'BODYGUARD' }
      }
      if (slot === 1) {
        // West Heavy Bodyguard: holds West Suite Doorway / West Escape Stairs head
        return { goal: out.set(chokeWest.x, chokeWest.y + 0.99, chokeWest.z), tag: 'WEST GUARD' }
      }
      if (slot === 2) {
        // Stair-Denial Grenadier: holds East Landing parapet dominating both East staircases!
        return { goal: out.set(chokeLanding.x, chokeLanding.y + 0.99, chokeLanding.z), tag: 'STAIR DENIAL' }
      }
      // Slot 3: Personal Combat Medic anchoring near VIP inside the Suite
      return { goal: out.set(chokeCenter.x, chokeCenter.y + 0.99, chokeCenter.z), tag: 'VIP MEDIC' }
    }

    if (phase === 'evac_hold' && activePad) {
      const hvtThreatDx = this.eye.x - hvtPos.x
      const hvtThreatDz = this.eye.z - hvtPos.z
      const hvtThreatDist = Math.hypot(hvtThreatDx, hvtThreatDz) || 1
      // When player pushes close to the pad, Slots 0 & 1 collapse straight between player & VIP to body-block!
      if (hvtThreatDist < 13.5 && (slot === 0 || slot === 1)) {
        const tx = hvtThreatDx / hvtThreatDist
        const tz = hvtThreatDz / hvtThreatDist
        const side = slot === 0 ? 1.35 : -1.35
        const fwd = Math.min(5.2, Math.max(2.6, hvtThreatDist * 0.45))
        return {
          goal: this.pickWalkableNear(
            hvtPos.x + tx * fwd - tz * side,
            hvtPos.z + tz * fwd + tx * side,
            activePad,
            out,
          ),
          tag: 'SHIELD',
        }
      }
      // Forward-weighted defensive cordon centered on the player's approach angle (NEVER behind VIP!)
      const baseAng = Math.atan2(this.eye.x - activePad.x, this.eye.z - activePad.z)
      const spread = slot === 0 ? 0 : slot === 1 ? 0.56 : slot === 2 ? -0.56 : slot === 3 ? 1.1 : -1.1
      const ang = baseAng + spread
      const rad = slot === 3 ? 4.4 : slot === 0 ? 5.6 : 6.8
      return {
        goal: this.pickWalkableNear(
          activePad.x + Math.sin(ang) * rad,
          activePad.z + Math.cos(ang) * rad,
          activePad,
          out,
        ),
        tag: 'DEFEND PAD',
      }
    }

    // Active Spec-Ops Breakout Convoy: if this escort is still on the upper Command Deck while the VIP
    // has already descended to ground level, guide them cleanly down the VIP's chosen upper stairwell first
    // so they never snag on the upper-deck railing ledge trying to cut diagonally across the 3.6m drop!
    if (pos.y > 2.2 && hvtPos.y <= 2.2 && layout && layout.upperRoutes.length > 0) {
      const upperRoute =
        layout.upperRoutes[hvt.ai.vipRouteId >= 0 ? hvt.ai.vipRouteId : 0] ?? layout.upperRoutes[0]
      const wps = upperRoute.waypoints
      // Find the furthest waypoint along the upper exit route that is still ahead of this escort
      let chosenWp = wps[wps.length - 1]
      for (let i = 0; i < wps.length; i++) {
        const wp = wps[i]
        if (Math.hypot(wp[0] - pos.x, wp[2] - pos.z) > 2.4) {
          chosenWp = wp
          break
        }
      }
      return { goal: out.set(chosenWp[0], chosenWp[1] + 0.99, chosenWp[2]), tag: 'ESCORT' }
    }

    // Active Spec-Ops Breakout Convoy: forward-weighted protective wedge + route-polyline vanguard!
    const threatDx = this.eye.x - hvtPos.x
    const threatDz = this.eye.z - hvtPos.z
    const threatLen = Math.hypot(threatDx, threatDz) || 1
    const txDir = threatDx / threatLen
    const tzDir = threatDz / threatLen

    const lookPt = this.sampleVipRouteAhead(hvt, hvtPos, 5.8, this._vipLookahead)
    const evacDx = lookPt.x - hvtPos.x
    const evacDz = lookPt.z - hvtPos.z
    const evacLen = Math.hypot(evacDx, evacDz) || 1
    const exDir = evacDx / evacLen
    const ezDir = evacDz / evacLen

    // > -0.15 means player is ahead or flanking the convoy (intercept scenario — form forward wedge!)
    const threatAhead = txDir * exDir + tzDir * ezDir
    const interceptMode = threatAhead > -0.15 && threatLen < 28

    if (slot === 1) {
      // Point-Man / Vanguard: leads 5.5-6.2m AHEAD along the ACTUAL route polyline clearing doorways, stairs & corners!
      if (interceptMode && threatLen < 20) {
        // Angle slightly toward the player's intercept vector so Vanguard meets the player FIRST!
        const blendX = lookPt.x + txDir * 1.15
        const blendZ = lookPt.z + tzDir * 1.15
        return { goal: this.pickWalkableNear(blendX, blendZ, lookPt, out), tag: 'VANGUARD' }
      }
      return { goal: out.copy(lookPt), tag: 'POINTMAN' }
    }
    if (slot === 0) {
      // Primary Threat Shield / Rear-Guard: physically interposes DIRECTLY between player and VIP!
      const distOut = interceptMode
        ? Math.min(6.4, Math.max(2.9, threatLen * 0.48))
        : Math.min(6.6, Math.max(3.4, threatLen * 0.5))
      const gx = hvtPos.x + txDir * distOut
      const gz = hvtPos.z + tzDir * distOut
      return {
        goal: this.pickWalkableNear(gx, gz, hvtPos, out),
        tag: interceptMode ? 'SHIELD' : 'REARGUARD',
      }
    }
    if (slot === 2) {
      // Flank / Pursuit Denial (Grenadier): off-axis crossfire screen tossing frags along pursuit/intercept vector!
      const fwdDist = Math.min(5.8, Math.max(3.4, threatLen * 0.44))
      const gxA = hvtPos.x + txDir * fwdDist - tzDir * 3.0
      const gzA = hvtPos.z + tzDir * fwdDist + txDir * 3.0
      const gxB = hvtPos.x + txDir * fwdDist + tzDir * 3.0
      const gzB = hvtPos.z + tzDir * fwdDist - txDir * 3.0
      const aWalk = this.nav.isWalkable(gxA, gzA)
      const bWalk = this.nav.isWalkable(gxB, gzB)
      const useA =
        aWalk && (!bWalk || Math.hypot(gxA - pos.x, gzA - pos.z) <= Math.hypot(gxB - pos.x, gzB - pos.z))
      return {
        goal: this.pickWalkableNear(useA ? gxA : gxB, useA ? gzA : gzB, pos, out),
        tag: interceptMode ? 'SCREEN' : 'DENIAL',
      }
    }
    if (slot === 3) {
      // Close Medic Shield: NEVER trails behind VIP into the rear when player is in front!
      // On intercept, steps onto the VIP's threat-facing diagonal to rally & smoke-screen!
      if (interceptMode && threatLen < 22) {
        const gx = hvtPos.x + txDir * 1.9 + tzDir * 1.7
        const gz = hvtPos.z + tzDir * 1.9 - txDir * 1.7
        return { goal: this.pickWalkableNear(gx, gz, hvtPos, out), tag: 'VIP MEDIC' }
      }
      // On pursuit or clear transit, shadows tightly on VIP's shoulder toward route/threat flank
      const gx = hvtPos.x + exDir * 1.0 - ezDir * 2.1
      const gz = hvtPos.z + ezDir * 1.0 + exDir * 2.1
      return { goal: this.pickWalkableNear(gx, gz, hvtPos, out), tag: 'ESCORT' }
    }
    // Slot 4 (optional 5th reinforcing escort): aggressive forward interdictor fixing the player on the flank!
    const intDist = Math.min(7.8, Math.max(4.0, threatLen * 0.56))
    const gx = hvtPos.x + txDir * intDist + tzDir * 2.6
    const gz = hvtPos.z + tzDir * intDist - txDir * 2.6
    return { goal: this.pickWalkableNear(gx, gz, pos, out), tag: 'INTERCEPT' }
  }

  private botTick(b: Bot, botIndex: number, dt: number, prePos: Vec, preLos?: boolean): boolean {
    const a = b.anatomy
    const ai = b.ai
    if (ai.extracted) return false
    const flinchDamp = 0.84 ** (dt / step)
    a.headSnap.multiplyScalar(flinchDamp)
    a.torsoTwist *= flinchDamp
    a.armKick[0] *= flinchDamp
    a.armKick[1] *= flinchDamp
    a.legBuckle[0] *= flinchDamp
    a.legBuckle[1] *= flinchDamp
    b.shootKick *= 0.78 ** (dt / step)
    if (b.muzzleTimer > 0) {
      b.muzzleTimer -= dt
      if (b.muzzleTimer <= 0) b.model.muzzleFlash.visible = false
    }

    if (!a.alive) {
      ai.callTag = ''
      b.corpseAge += dt
      const corpseExpired =
        Number.isFinite(this.settings.corpseDuration) && b.corpseAge >= this.settings.corpseDuration
      if (!b.corpseCleared) {
        if (corpseExpired) {
          this.expireDeadBotCorpse(b)
        } else {
          this.updateCorpsePhysics(b, dt)
        }
      }
      const respawnTarget = Math.max(0, this.settings.respawnTime)
      b.dead =
        b.team === 'friendly' || b.isReinforcement ? Infinity : Math.max(0, respawnTarget - b.corpseAge)
      if (
        b.dead <= 0 &&
        this.settings.respawn &&
        b.team === 'enemy' &&
        !b.isReinforcement &&
        b.home.distanceTo(this.eye) > 2
      ) {
        const keepCorpse =
          !b.corpseCleared &&
          (!Number.isFinite(this.settings.corpseDuration) ||
            b.corpseAge + 0.05 < this.settings.corpseDuration)
        if (keepCorpse) this.detachCorpse(b)
        this.revive(b)
        this._botPositions[botIndex]?.copy(b.home)
        return true
      }
      return false
    }

    // Fast-rope vertical descent from hovering Armored QRF Gunship before full ground combat AI engages!
    if (ai.fastRopeTimer > 0) {
      ai.fastRopeTimer = Math.max(0, ai.fastRopeTimer - dt)
      const u = 1 - ai.fastRopeTimer / Math.max(0.05, ai.fastRopeDuration)
      const curY = T.MathUtils.lerp(ai.fastRopeStartY, ai.fastRopeEndY, u * u * 0.4 + u * 0.6)
      const nextPos = this._botDest.set(prePos.x, curY, prePos.z)
      b.body.setNextKinematicTranslation(nextPos)
      b.velocity.setScalar(0)
      ai.callTag = 'FAST-ROPE'
      this._lookTarget.set(
        prePos.x + Math.sin(ai.postYaw) * 8,
        curY + 0.25,
        prePos.z + Math.cos(ai.postYaw) * 8,
      )
      updateLocomotion(b.loc, {
        dt,
        worldTime: this.worldTime,
        pos: nextPos,
        desiredVelX: 0,
        desiredVelZ: 0,
        lookTarget: this._lookTarget,
        hostile: true,
        sprinting: false,
        wantCrouch: u > 0.72 ? 0.65 : 0.22,
        wantPeekLean: 0,
        reloading: false,
        reloadProgress: 0,
        grenadeWindup: -1,
        grenadeFollow: -1,
        suppressed: 0,
        flinchDuck: 0,
        shootKick: 0,
        role: b.role,
        phase: b.phase,
        anatomy: a,
      })
      if (ai.fastRopeTimer <= 0) {
        const landFloor = Math.max(0.02, ai.fastRopeEndY - 0.97)
        this._footPos.set(prePos.x, landFloor, prePos.z)
        this.fx.audio.footstep('sand', false, b.role === 'heavy', this._footPos, false)
        this.fx.smoke(this._footPos, new V((this.rand() - 0.5) * 2.2, 0.75, (this.rand() - 0.5) * 2.2), {
          color: 0xd9b384,
          size: 0.75,
          grow: 1.5,
          life: 0.65,
          opacity: 0.42,
        })
      }
      return false
    }

    // Wingman Hover-Skiff V-wing escort rider (Sector 06 FOLLOW mode fast cross-map travel!)
    const wingSlot =
      b.team === 'friendly' ? this.sector.openWorld?.wingmanSkiffs.findSlotForBot(b.uid) : undefined
    if (wingSlot) {
      const ridePos = this._botDest.set(wingSlot.pos.x, wingSlot.pos.y + 0.56, wingSlot.pos.z)
      b.body.setNextKinematicTranslation(ridePos)
      b.velocity.setScalar(0)
      ai.callTag = 'SKIFF'
      this._lookTarget.set(
        ridePos.x - Math.sin(wingSlot.yaw) * 14,
        ridePos.y + 0.12,
        ridePos.z - Math.cos(wingSlot.yaw) * 14,
      )
      updateLocomotion(b.loc, {
        dt,
        worldTime: this.worldTime,
        pos: ridePos,
        desiredVelX: 0,
        desiredVelZ: 0,
        lookTarget: this._lookTarget,
        hostile: true,
        sprinting: false,
        wantCrouch: 0.48,
        wantPeekLean: 0,
        reloading: false,
        reloadProgress: 0,
        grenadeWindup: -1,
        grenadeFollow: -1,
        suppressed: 0,
        flinchDuck: 0,
        shootKick: 0,
        role: b.role,
        phase: b.phase,
        anatomy: a,
      })
      return false
    }

    const profile = AI_PROFILES[this.settings.aiLevel]
    const threat = THREAT_PROFILES[this.settings.threatTier]
    const teamSquad = b.team === 'friendly' ? this.friendlySquad : this.squad
    const staggerRecovery = ai.ralliedByMedic > 0.1 ? 1.45 : 1
    a.stagger = Math.max(0, a.stagger - dt * staggerRecovery)
    a.clotFlash = Math.max(0, a.clotFlash - dt)
    a.electrified = Math.max(0, a.electrified - dt)
    // Dragon's Breath anti-clot thermal burn tick: overrides instant-clotting, melts armor, forces frantic flail & incinerates!
    if (a.burning) {
      a.burnTimer -= dt
      a.stagger = Math.max(a.stagger, 0.28)
      a.charred = Math.min(1, a.charred + dt * 0.55)
      if (a.plateHp > 0) {
        a.plateHp = Math.max(0, a.plateHp - dt * 42)
        b.model.plateIntact.visible = a.plateHp > a.plateMax * 0.48
        b.model.plateDamaged.visible = a.plateHp > 0 && a.plateHp <= a.plateMax * 0.48
        b.model.plateBreached.visible = a.plateHp <= 0
      }
      if (a.charred >= 0.32 && !b.model.charredMat) {
        applyCharredRig(b.model, 1.0)
      }
      b.burnPlumeTimer = (b.burnPlumeTimer ?? 0) - dt
      if (b.burnPlumeTimer <= 0) {
        b.burnPlumeTimer = 0.14 + this.rand() * 0.08
        this._ammoScratchA.set(prePos.x, prePos.y + 0.16, prePos.z)
        this.fx.burningPlume(this._ammoScratchA)
      }
      b.burstLeft = 0
      ai.laserTime = 0
      ai.rocketWindup = 0
      ai.qrfCallTimer = 0
      if (a.burnTimer <= 0) {
        this.incinerateBot(b)
        return false
      }
    } else if (a.burnLevel > 0) {
      a.burnLevel = Math.max(0, a.burnLevel - dt * 10)
    }
    b.meleeCooldown = Math.max(0, b.meleeCooldown - dt)
    ai.targetSwitchTimer = Math.max(0, ai.targetSwitchTimer - dt)
    ai.suppression = Math.max(0, ai.suppression - dt * 0.24)
    ai.flinchDuck = Math.max(0, ai.flinchDuck - dt * (ai.ralliedByMedic > 0.1 ? 3.8 : 2.8))
    ai.casualtyGlanceTimer = Math.max(0, ai.casualtyGlanceTimer - dt)
    ai.grenadeFollow = Math.max(0, ai.grenadeFollow - dt)
    ai.pathTimer = Math.max(0, ai.pathTimer - dt)
    ai.barrelShotTimer = Math.max(0, ai.barrelShotTimer - dt)
    ai.peelBackTimer = Math.max(0, ai.peelBackTimer - dt)
    ai.pressTimer = Math.max(0, ai.pressTimer - dt)
    ai.dashTimer = Math.max(0, ai.dashTimer - dt)
    ai.dashCooldown = Math.max(0, ai.dashCooldown - dt)
    ai.smokeCooldown = Math.max(0, ai.smokeCooldown - dt)
    ai.sniperContactTimer = Math.max(0, ai.sniperContactTimer - dt)
    ai.vipRelocateTimer = Math.max(0, ai.vipRelocateTimer - dt)
    ai.vipDashTimer = Math.max(0, ai.vipDashTimer - dt)
    ai.vipDashCooldown = Math.max(0, ai.vipDashCooldown - dt)

    const pos = this._botPos.copy(prePos)
    const botFloorY = pos.y - 0.99
    const eyeDrop = currentEyeDrop(b.loc, a)
    const muzzle = this._botMuzzle.copy(pos)
    muzzle.y += 0.42 - eyeDrop
    const tgt = this.selectBotTarget(
      b,
      pos,
      muzzle,
      threat.combatLosRange,
      b.team === 'enemy' ? preLos : undefined,
    )
    const threatEye = tgt.targetPos
    const threatIsPlayer = tgt.isPlayer
    const to = this._botTo.copy(threatEye).sub(pos)
    const distance = to.length()
    const dir = this._botDir.copy(to).setY(0)
    if (dir.lengthSq() > 1e-8) dir.normalize()
    else dir.set(0, 0, 1)
    const move = this._botMove.setScalar(0)

    const legsLost = severedLegCount(a)
    const fracLegs = fracturedLegCount(a)
    const armsLost = severedArmCount(a)
    const downed = isDowned(a)
    const limping = !downed && fracLegs === 1
    let mobilityMult = 1
    if (limping) {
      mobilityMult = 0.58
    } else if (legsLost === 1) {
      mobilityMult = armsLost === 0 ? 0.38 : armsLost === 1 ? 0.28 : 0.32
    } else if (legsLost >= 2 || fracLegs >= 2) {
      mobilityMult = armsLost === 0 ? 0.26 : armsLost === 1 ? 0.19 : 0.13
    }
    const legSpeedMult = mobilityMult * b.spec.speedMul
    const staggered = a.stagger > 0.04
    let wantCrouch = 0 // 0..1 locomotion crouch
    let wantPeekLean = 0 // -1..+1
    let sprinting = false
    let combatPosture = this.settings.hostile
    ai.callTag = ''
    this._lookTarget.copy(threatEye)
    if (threatIsPlayer) this._lookTarget.y -= 0.2

    const missionUnalerted = b.team === 'enemy' && this.isMissionMode && ai.alertState !== 'alert'

    if (this.settings.hostile && b.team === 'enemy' && ai.qrfCallTimer > 0 && !staggered) {
      // Enemy defender broadcasting QRF signal flare (3.2s interceptable telegraph window!)
      b.burstLeft = 0
      ai.laserTime = 0
      ai.grenadeWindup = 0
      ai.rocketWindup = 0
      wantCrouch = downed || limping ? 0 : 0.72
      ai.callTag = '! CALLING QRF'
      this._lookTarget.copy(threatEye)
    } else if (this.settings.hostile && b.team === 'friendly' && !tgt.hasTarget && !staggered) {
      // No active enemies -> captured-base garrisons guard their home base (unless rallied);
      // mobile squads obey [Z]/[C], OR on AUTO in Sector 06 autonomously push active raids, assigned targets, or nearby hostile cores!
      b.burstLeft = 0
      ai.laserTime = 0
      ai.grenadeWindup = 0
      ai.rocketWindup = 0
      const holdGarrison = !!ai.isGarrison && !!ai.garrisonHome && !this.garrisonsRallied
      const useOrderPin =
        !holdGarrison &&
        this.squadOrderActive &&
        (this.squadOrderMode === 'hold' || this.squadOrderMode === 'assault')

      let autoGoalPos: Vec | null = null
      let autoTag = 'CLEAR'
      if (!holdGarrison && !useOrderPin && this.squadOrderMode === 'auto' && this.sector.openWorld) {
        // 1. Defend an active raided base within 220m
        if (this.territory.activeRaidBaseId) {
          const rb = this.territory.getBase(this.territory.activeRaidBaseId)
          if (rb && Math.hypot(rb.spec.corePos.x - pos.x, rb.spec.corePos.z - pos.z) <= 220) {
            autoGoalPos = rb.spec.corePos
            autoTag = 'DEFENDING'
          }
        }
        // 2. Push assigned Aegis Autonomous Assault target base Core
        if (!autoGoalPos && ai.assaultTargetBaseId) {
          const ab = this.territory.getBase(ai.assaultTargetBaseId)
          if (ab && (ab.status === 'hostile' || ab.status === 'capturing') && !ab.coreDestroyed) {
            autoGoalPos = ab.spec.corePos
            autoTag = ab.status === 'capturing' ? 'SECURING' : 'ASSAULT'
          } else {
            ai.assaultTargetBaseId = undefined
          }
        }
        // 3. Push any nearby hostile/capturing base near player or Aegis frontline target
        if (!autoGoalPos) {
          const pPos = this.player.translation()
          let bestBase: (typeof this.territory.bases)[number] | null = null
          let bestD = 145
          for (let bi = 0; bi < this.territory.bases.length; bi++) {
            const tb = this.territory.bases[bi]
            if ((tb.status !== 'hostile' && tb.status !== 'capturing') || tb.coreDestroyed) continue
            const dp = Math.hypot(tb.spec.center.x - pPos.x, tb.spec.center.z - pPos.z)
            if (dp < bestD) {
              bestD = dp
              bestBase = tb
            }
          }
          if (!bestBase && this.sector.openWorld.director.aegisFrontTargetBaseId) {
            const fb = this.territory.getBase(this.sector.openWorld.director.aegisFrontTargetBaseId)
            if (
              fb &&
              (fb.status === 'hostile' || fb.status === 'capturing') &&
              !fb.coreDestroyed &&
              Math.hypot(fb.spec.center.x - pos.x, fb.spec.center.z - pos.z) <= 240
            ) {
              bestBase = fb
            }
          }
          if (bestBase) {
            autoGoalPos = bestBase.spec.corePos
            autoTag = bestBase.status === 'capturing' ? 'SECURING' : 'ADVANCING'
          }
        }
      }

      ai.callTag = holdGarrison
        ? 'GARRISON'
        : useOrderPin
          ? this.squadOrderMode === 'hold'
            ? 'HOLDING'
            : 'ASSAULT'
          : autoTag
      const anchor = holdGarrison
        ? ai.garrisonHome!
        : useOrderPin
          ? this.squadOrderPoint
          : autoGoalPos ?? this.player.translation()
      const rallyAng = b.slotIndex * 1.57 + 0.4
      const rallyRad = holdGarrison ? 6.2 : useOrderPin ? 3.4 : autoGoalPos ? 4.2 : 5.2
      const mapCfg = this.sector.mapConfig
      const rx = mapCfg
        ? T.MathUtils.clamp(anchor.x + Math.cos(rallyAng) * rallyRad, mapCfg.minX + 2, mapCfg.maxX - 2)
        : T.MathUtils.clamp(
            anchor.x + Math.cos(rallyAng) * rallyRad,
            -this.sector.navBoundsLimit + 1.5,
            this.sector.navBoundsLimit - 1.5,
          )
      const rz = mapCfg
        ? T.MathUtils.clamp(anchor.z + Math.sin(rallyAng) * rallyRad, mapCfg.minZ + 2, mapCfg.maxZ - 2)
        : T.MathUtils.clamp(
            anchor.z + Math.sin(rallyAng) * rallyRad,
            -this.sector.navBoundsLimit + 1.5,
            this.sector.navBoundsLimit - 1.5,
          )
      this._botRallyGoal.set(rx, this.nav.elevationAt(rx, rz) + 0.99, rz)
      const dRally = Math.hypot(rx - pos.x, rz - pos.z)
      if (dRally > 2.2) {
        sprinting = dRally > 8.5 && !limping && !downed
        this.steerAlongNav(
          b,
          botIndex,
          pos,
          this._botRallyGoal,
          (sprinting ? 3.4 : 2.3) * legSpeedMult,
          undefined,
          move,
        )
        this._lookTarget.set(rx, pos.y + 0.35, rz)
      } else {
        wantCrouch = downed || limping ? 0 : useOrderPin ? 0.45 : 0.25
        this._lookTarget.set(pos.x + Math.cos(rallyAng) * 10, pos.y + 0.35, pos.z + Math.sin(rallyAng) * 10)
      }
    } else if (this.settings.hostile && !staggered && missionUnalerted) {
      b.burstLeft = 0
      ai.laserTime = 0
      ai.grenadeWindup = 0
      if (ai.alertState === 'suspicious') {
        // Reflex Spot Window: guard turns alertly toward player and calls out before triggering compound alarm!
        combatPosture = true
        ai.callTag = '! SPOTTED'
        this._lookTarget.copy(ai.lkp)
        wantCrouch = 0.25
      } else {
        // Calm stealth patrol or stationary sentry lookout
        combatPosture = false
        ai.callTag = ai.isHvt ? 'DIRECTOR' : ''
        if (ai.patrolPoints.length >= 2) {
          if (ai.patrolPause > 0) {
            ai.patrolPause = Math.max(0, ai.patrolPause - dt)
            const scanYaw = b.loc.aimYaw + Math.sin(this.worldTime * 0.9 + b.phase) * 0.22
            this._lookTarget.set(pos.x + Math.sin(scanYaw) * 6, pos.y + 0.35, pos.z + Math.cos(scanYaw) * 6)
          } else {
            const wp = ai.patrolPoints[ai.patrolIdx % ai.patrolPoints.length]
            const wpY = this.nav.elevationAt(wp[0], wp[1]) + 0.99
            this._patrolGoal.set(wp[0], wpY, wp[1])
            const wpDist = Math.hypot(wp[0] - pos.x, wp[1] - pos.z)
            if (wpDist < 0.75) {
              ai.patrolIdx = (ai.patrolIdx + 1) % ai.patrolPoints.length
              ai.patrolPause = 1.5 + (b.phase % 3) * 0.35
            } else {
              this.steerAlongNav(b, botIndex, pos, this._patrolGoal, 1.55 * legSpeedMult, undefined, move)
              this._lookTarget.set(wp[0], pos.y + 0.35, wp[1])
            }
          }
        } else {
          const scanYaw = ai.postYaw + Math.sin(this.worldTime * 0.55 + b.phase) * 0.28
          this._lookTarget.set(pos.x + Math.sin(scanYaw) * 7, pos.y + 0.35, pos.z + Math.cos(scanYaw) * 7)
        }
      }
    } else if (this.settings.hostile && !staggered && tgt.hasTarget) {
      if (armsLost === 2) {
        b.burstLeft = 0
        ai.state = 'berserk'
        ai.laserTime = 0
        ai.grenadeWindup = 0
        ai.coverId = -1
        ai.callTag = 'BERSERK'
        // Both arms blown off -> Super Soldier STILL refuses to die:
        // upright charges full tilt, 1-leg crippled scoots/lunges furiously, quad-amputated inchworms toward target!
        if (!downed || b.loc.downedBlend >= 0.72) {
          sprinting = !downed && !limping
          this.steerAlongNav(
            b,
            botIndex,
            pos,
            threatEye,
            (downed ? 3.8 : 3.6) * legSpeedMult,
            undefined,
            move,
          )
        }
        const meleeReach = legsLost >= 2 || fracLegs >= 2 ? 1.45 : downed ? 1.75 : 1.9
        if (distance < meleeReach && b.meleeCooldown <= 0) {
          b.meleeCooldown = downed ? 1.25 : 1.15
          b.loc.lungePhase = 1
          if (threatIsPlayer && !this.settings.god) {
            this.hurtPlayer(downed ? 9 : 12, pos, false)
          } else if (tgt.targetBot && tgt.targetBot.anatomy.alive) {
            const bashDir = threatEye.clone().sub(pos).normalize()
            this.applyAnatomicalHit(
              tgt.targetBot,
              'torso',
              threatEye,
              bashDir,
              bashDir.clone().negate(),
              new V(0, 0.2, 0.14),
              {
                limbDamage: 24,
                limbDismember: 'none',
                headTrauma: 'intact',
                chestRupture: false,
                armorPen: 0.4,
                stagger: 0.45,
                impulse: 4.5,
                gorePower: 0.4,
                gibScale: 0,
                exitSplatter: false,
                impactStyle: 'blunt',
                weaponKind: 'blunt_prop',
                fromPlayer: false,
                attackerTeam: b.team,
                aiDamage: 16,
              },
            )
          }
        }
      } else {
        const playerCenter = this._botAim.copy(threatEye)
        const visible = tgt.visible
        const oneHanded = a.severed.armR
        this._botStrafe.set(dir.z, 0, -dir.x)
        ai.stateTimer -= dt

        // --- PERCEPTION & LAST KNOWN POSITION (NO WALL-HACK STARING!) ---
        const strongholdAlarmed =
          b.team === 'enemy' &&
          this.isMissionMode &&
          this.mission.kind === 'stronghold' &&
          this.mission.alertLevel === 'alarm'
        if (visible) {
          if (!ai.hadLos) {
            ai.hadLos = true
            ai.acqTimer = (b.role === 'marksman' ? 0.16 : 0.14) * profile.acqMult
          }
          ai.lkp.copy(playerCenter)
          ai.lkpAge = 0
          ai.acqTimer = Math.max(0, ai.acqTimer - dt)
          this._lookTarget.copy(playerCenter)
          if (b.team === 'enemy') {
            this.squad.sharedLkp.copy(playerCenter)
            this.squad.lastSeenTime = this.worldTime
            if (strongholdAlarmed) this.mission.reportStrongholdContact(playerCenter)
          }
        } else {
          ai.hadLos = false
          ai.lkpAge += dt
          if (b.team === 'friendly') {
            // Friendly assault troopers track active base targets so they relentlessly push & breach the compound!
            ai.lkp.lerp(playerCenter, Math.min(1, dt * 4.5))
          } else if (strongholdAlarmed) {
            // Alarmed Stronghold garrison shares active base-wide contact over radio so ALL zones converge!
            const coreTerm =
              this.mission.captureState === 'capturing'
                ? this.sector.terminals.find((t) => t.id === 'core')?.pos
                : undefined
            const radioTarget =
              coreTerm && distance > 14
                ? coreTerm
                : this.worldTime - teamSquad.lastSeenTime < 14.0
                  ? teamSquad.sharedLkp
                  : this.mission.hasAssaultContact
                    ? this.mission.assaultContactPos
                    : playerCenter
            ai.lkp.lerp(radioTarget, Math.min(1, dt * 4.2))
          } else if (this.worldTime - teamSquad.lastSeenTime < 2.2) {
            ai.lkp.lerp(teamSquad.sharedLkp, Math.min(1, dt * (profile.smart ? 5.0 : 3.5)))
          }
          this._lookTarget.copy(ai.lkp)
        }

        // Brief involuntary glance toward a nearby teammate who just dropped
        if (ai.casualtyGlanceTimer > 0 && ai.state !== 'telegraph' && b.burstLeft === 0) {
          this._lookTarget.copy(ai.casualtyGlancePos)
        }

        // --- GRENADE WIND-UP COMPLETION (re-verify clear trajectory & ally safety at release!) ---
        if (ai.grenadeWindup > 0) {
          ai.grenadeWindup -= dt
          ai.callTag = profile.smart && this.squad.flushRequested ? 'FLUSH' : 'FRAG'
          if (ai.grenadeWindup <= 0) {
            ai.grenadeWindup = 0
            if (visible) ai.grenadeTarget.copy(playerCenter)
            if (
              this.planSafeGrenadeThrow(
                b,
                ai.grenadeTarget,
                this._grPlanOrigin,
                this._grPlanVel,
                this._grPlanLanding,
              )
            ) {
              this.spawnGrenade(b, ai.grenadeTarget, this._grPlanOrigin, this._grPlanVel, this._grPlanLanding)
              ai.grenadeFollow = GRENADE_FOLLOW_SEC
              b.fire = Math.max(b.fire, 0.72)
            } else {
              // Ally crossed target zone or cover blocked release -> hold frag safely!
              this.grenadesHeldForSafety++
              this.telemetry.recordGrenadeHold(
                this.worldTime,
                b.role,
                this.lastGrenadeRejectReason,
                true,
                this._grPlanOrigin,
                this._grPlanAim,
              )
              ai.grenadeCooldown = 0.95
              ai.callTag = 'HOLD'
            }
          }
        }

        // --- ROCKET LAUNCH TELEGRAPH WIND-UP COMPLETION (continuous & release fire-safety abort!) ---
        if (ai.rocketWindup > 0) {
          const prevProg = 1 - ai.rocketWindup / Math.max(0.1, ai.rocketWindupDuration)
          ai.rocketWindup -= dt
          const prog = Math.min(1, 1 - ai.rocketWindup / Math.max(0.1, ai.rocketWindupDuration))
          ai.callTag = 'ROCKET!'
          if (visible) ai.rocketTarget.lerp(playerCenter, Math.min(1, dt * 6.5))
          this._lookTarget.copy(ai.rocketTarget)
          const rDistCheck = this.computeRocketLaunch(
            b,
            ai.rocketTarget,
            this._rkOrigin,
            this._rkAim,
            this._rkDir,
            ai.rocketWindup > 0.22,
          )
          const rSafeNow = this.isRocketShotSafe(b, this._rkOrigin, this._rkAim, this._rkDir, rDistCheck)
          if (!rSafeNow) {
            // Teammate entered corridor/blast zone or cover obstructed launch tube -> abort cleanly!
            ai.rocketWindup = 0
            ai.rocketCooldown = 0.95
            this.rocketsHeldForSafety++
            this.telemetry.recordRocketHold(
              this.worldTime,
              b.role,
              this.lastRocketRejectReason,
              true,
              this._rkOrigin,
              this._rkAim,
            )
            ai.callTag = 'HOLD'
          } else {
            const rStart = this._laserStart.copy(this._rkOrigin)
            const laserDist =
              rDistCheck <= 100
                ? Math.min(this._rkEnvHitToi, rDistCheck)
                : (this.rayEnvironmentHit(rStart, this._rkDir, rDistCheck)?.timeOfImpact ?? rDistCheck)
            this._laserEnd.copy(rStart).addScaledVector(this._rkDir, laserDist)
            this.fx.showLaser(rStart, this._laserEnd, prog)
            if ((prevProg < 0.18 && prog >= 0.18) || (prevProg < 0.66 && prog >= 0.66)) {
              this.fx.rocketLock(prog, rStart)
            }
            if (ai.rocketWindup <= 0) {
              ai.rocketWindup = 0
              if (visible) ai.rocketTarget.copy(playerCenter)
              const finalDist = this.computeRocketLaunch(
                b,
                ai.rocketTarget,
                this._rkOrigin,
                this._rkAim,
                this._rkDir,
                false,
              )
              if (this.isRocketShotSafe(b, this._rkOrigin, this._rkAim, this._rkDir, finalDist)) {
                this.spawnRocket(b, ai.rocketTarget, this._rkOrigin, this._rkAim, this._rkDir)
                b.fire = Math.max(b.fire, 0.85)
              } else {
                ai.rocketCooldown = 1.0
                this.rocketsHeldForSafety++
                this.telemetry.recordRocketHold(
                  this.worldTime,
                  b.role,
                  this.lastRocketRejectReason,
                  true,
                  this._rkOrigin,
                  this._rkAim,
                )
                ai.callTag = 'HOLD'
              }
            }
          }
        }

        // --- LIVE GRENADE & IGNITED-BARREL EVASION REFLEX (even downed soldiers desperately crawl away!) ---
        if (ai.state !== 'evade' && (!downed || b.loc.downedBlend >= 0.72)) {
          const baseEvadeRadius = downed ? 4.2 : 4.6
          let hazardX = 0
          let hazardZ = 0
          let hasHazard = false
          for (const gr of this.grenades) {
            const evadeRadius = Math.max(baseEvadeRadius, (gr.blastRadius ?? 4.6) + 0.8)
            const velSq = gr.vel.lengthSq()
            // For fast airborne enemy grenades, check predicted landing spot so teammates near the target
            // clear out early while teammates beside the thrower don't panic as it flies away from them!
            if (velSq >= 16 && gr.predictedLanding) {
              const landRelY = gr.predictedLanding.y - botFloorY
              const landDist = Math.hypot(gr.predictedLanding.x - pos.x, gr.predictedLanding.z - pos.z)
              if (landRelY > -1.4 && landRelY < 2.8 && landDist < evadeRadius) {
                hazardX = gr.predictedLanding.x
                hazardZ = gr.predictedLanding.z
                hasHazard = true
                break
              }
            }
            const recedingFast =
              velSq >= 16 &&
              gr.fuse > 0.85 &&
              (gr.pos.x - pos.x) * gr.vel.x + (gr.pos.z - pos.z) * gr.vel.z > 0
            if (recedingFast) continue
            const horizDist = Math.hypot(gr.pos.x - pos.x, gr.pos.z - pos.z)
            const grRelY = gr.pos.y - botFloorY
            if (
              (gr.owner !== b.body || gr.fuse < 1.75) &&
              grRelY > -1.2 &&
              grRelY < 2.6 &&
              horizDist < evadeRadius
            ) {
              hazardX = gr.pos.x
              hazardZ = gr.pos.z
              hasHazard = true
              break
            }
          }
          if (!hasHazard && profile.smart && this._ignitedBarrelCount > 0) {
            for (let i = 0; i < this._ignitedBarrelCount; i++) {
              const bx = this._ignitedBarrelX[i]
              const bz = this._ignitedBarrelZ[i]
              if (Math.hypot(bx - pos.x, bz - pos.z) < 5.2) {
                hazardX = bx
                hazardZ = bz
                hasHazard = true
                break
              }
            }
          }
          if (hasHazard) {
            const awayX = pos.x - hazardX
            const awayZ = pos.z - hazardZ
            const awayAng = Math.atan2(awayZ, awayX)
            const evadeLim = this.sector.flankBoundsLimit + 0.3
            const stepDist = downed ? 3.8 : 6.2
            let bestEx = T.MathUtils.clamp(pos.x + Math.cos(awayAng) * stepDist, -evadeLim, evadeLim)
            let bestEz = T.MathUtils.clamp(pos.z + Math.sin(awayAng) * stepDist, -evadeLim, evadeLim)
            let bestDistSq = -1
            // Probe walkable escape directions so evading soldiers never sprint face-first into a wall!
            for (const angOff of [0, 0.78, -0.78, 1.57, -1.57, 2.35, -2.35]) {
              const aTry = awayAng + angOff
              for (const distTry of [stepDist, stepDist * 0.65]) {
                const cx = T.MathUtils.clamp(pos.x + Math.cos(aTry) * distTry, -evadeLim, evadeLim)
                const cz = T.MathUtils.clamp(pos.z + Math.sin(aTry) * distTry, -evadeLim, evadeLim)
                if (!this.nav.isWalkable(cx, cz)) continue
                const dSq = (cx - hazardX) ** 2 + (cz - hazardZ) ** 2
                if (dSq > bestDistSq) {
                  bestDistSq = dSq
                  bestEx = cx
                  bestEz = cz
                }
                break
              }
            }
            ai.evadePos.set(bestEx, this.nav.elevationAt(bestEx, bestEz) + 0.99, bestEz)
            ai.state = 'evade'
            ai.stateTimer = downed ? 1.5 : 1.15
            ai.coverId = -1
            ai.hasAltCorner = false
            ai.displacing = false
            ai.shiftingCorner = false
            ai.laserTime = 0
            b.burstLeft = 0
          }
        }

        // --- DYNAMIC COVER BREACH DETECTION (Advanced/Apex: immediately displace when barrier/crate is chewed down!) ---
        if (
          profile.smart &&
          ai.coverId >= 0 &&
          (ai.state === 'seekCover' || ai.state === 'inCover' || ai.state === 'peek')
        ) {
          const barrierChewed =
            ai.coverId < this.sector.barrierCount &&
            this.destructibles.barrierStageAt(ai.coverId, ai.coverPos) >= 2
          if (barrierChewed || !this.isCoverIntact(ai.coverId)) {
            ai.excludeCoverId = ai.coverId
            ai.coverId = -1
            ai.hasAltCorner = false
            ai.shiftingCorner = false
            ai.needsCover = true
            ai.displacing = true
            ai.state = 'engage'
            ai.volleysFired = 0
            if (this.squad.canRadio(this.worldTime, 2.2)) this.fx.radioChirp('flank')
          }
        }

        // --- TACTICAL RELOAD TRIGGER WHEN MAGAZINE RUNS DRY ---
        if (
          ai.ammo <= 0 &&
          ai.reloadTimer <= 0 &&
          ai.state !== 'evade' &&
          ai.grenadeWindup <= 0 &&
          !oneHanded
        ) {
          ai.state = 'reload'
          const reloadDur = b.spec.reloadTime * (a.severed.armL ? 1.45 : 1)
          ai.reloadTimer = reloadDur
          ai.reloadDuration = reloadDur
          ai.reloadClickPlayed = false
          ai.laserTime = 0
          b.burstLeft = 0
          this.fx.soldierReload(distance, 'out', pos, b.role === 'marksman' ? 'k50' : 'vx07')
          if (this.squad.canRadio(this.worldTime, 2.4)) this.fx.radioChirp('reload')
        }

        // --- ROLE & FIRETEAM TACTICAL STATE MACHINE ---
        const coverRole =
          b.role === 'rifleman' ||
          b.role === 'medic' ||
          b.role === 'marksman' ||
          b.role === 'grenadier' ||
          b.role === 'director'

        if (ai.state === 'evade') {
          ai.callTag = 'EVADE'
          sprinting = !downed && !limping
          this.steerAlongNav(b, botIndex, pos, ai.evadePos, 3.65 * legSpeedMult, undefined, move)
          let stillNear = false
          for (let gi = 0; gi < this.grenades.length; gi++) {
            if (this.grenades[gi].pos.distanceTo(pos) < 5.0) {
              stillNear = true
              break
            }
          }
          if (!stillNear && profile.smart && this._ignitedBarrelCount > 0) {
            for (let bi = 0; bi < this._ignitedBarrelCount; bi++) {
              if (Math.hypot(this._ignitedBarrelX[bi] - pos.x, this._ignitedBarrelZ[bi] - pos.z) < 5.2) {
                stillNear = true
                break
              }
            }
          }
          if (ai.stateTimer <= 0 || (!stillNear && pos.distanceTo(ai.evadePos) < 1.1)) {
            ai.state = 'engage'
            ai.needsCover = true
          }
        } else if (ai.state === 'reload') {
          ai.callTag = 'RELOAD'
          ai.reloadTimer -= dt
          const prog = 1 - Math.max(0, ai.reloadTimer) / Math.max(0.1, ai.reloadDuration)
          if (prog >= 0.62 && !ai.reloadClickPlayed) {
            ai.reloadClickPlayed = true
            this.fx.soldierReload(distance, 'in', pos, b.role === 'marksman' ? 'k50' : 'vx07')
          }
          if (ai.coverId >= 0) {
            const cDist = Math.hypot(ai.coverPos.x - pos.x, ai.coverPos.z - pos.z)
            if (cDist > 0.55) {
              this.steerAlongNav(b, botIndex, pos, ai.coverPos, 2.75 * legSpeedMult, this.eye, move)
            }
            wantCrouch = downed ? 0 : ai.coverLow ? 0.96 : 0.72
          } else if (!downed && !limping) {
            // Drop to a tactical kneel in the open while cycling magazine
            wantCrouch = 0.86
          }
          if (ai.reloadTimer <= 0) {
            ai.reloadTimer = 0
            ai.ammo = b.spec.magSize
            ai.burstIndex = 0
            ai.state = ai.coverId >= 0 ? 'inCover' : 'engage'
            ai.stateTimer = 0.55 + this.rand() * 0.35
          }
        } else if (ai.state === 'telegraph') {
          ai.callTag = 'SNIPER'
          if (oneHanded || !visible) {
            ai.laserTime = 0
            ai.state = 'engage'
          } else {
            // Marksman drops to a braced tactical knee in the open, or braces cleanly OVER a low barrier / balcony parapet!
            if (!downed && !limping && (ai.coverId < 0 || ai.coverLow)) {
              wantCrouch = (ai.coverId >= 0 && ai.coverLow) || ai.squadOrder === 'highOverwatch' ? 0.1 : 0.9
            } else if (!downed && ai.coverId >= 0 && !ai.coverLow) {
              wantPeekLean = ai.peekLean
            }
            const prevProg = 1 - ai.laserTime / ai.laserDuration
            ai.laserTime -= dt
            const prog = Math.min(1, 1 - ai.laserTime / ai.laserDuration)
            // Smoothly track player so dashing (Q) or Bullet Time sidestep can break lock
            const trackRate = this.settings.aiLevel === 'apex' ? 8.2 : profile.smart ? 7.2 : 6.5
            ai.laserTarget.lerp(playerCenter, Math.min(1, dt * trackRate))
            this._lookTarget.copy(ai.laserTarget)
            const laserStart = this._laserStart
            if (b.anatomy.weaponHeld) b.model.muzzle.getWorldPosition(laserStart)
            else laserStart.copy(muzzle)
            const lDir = this._losDir.copy(ai.laserTarget).sub(laserStart)
            const rawLen = lDir.length()
            if (rawLen > 1e-4) {
              lDir.divideScalar(rawLen)
              const envBlock = this.rayEnvironmentHit(laserStart, lDir, rawLen)
              this._laserEnd.copy(laserStart).addScaledVector(lDir, envBlock ? envBlock.timeOfImpact : rawLen)
            } else {
              this._laserEnd.copy(ai.laserTarget)
            }
            this.fx.showLaser(laserStart, this._laserEnd, prog)
            if ((prevProg < 0.25 && prog >= 0.25) || (prevProg < 0.72 && prog >= 0.72)) {
              this.fx.laserWarning(prog, laserStart)
            }
            if (ai.laserTime <= 0) {
              const [minCd, randCd] = b.spec.fireCooldown
              b.fire = (minCd + this.rand() * randCd) * profile.fireCadenceMult
              ai.burstIndex = 0
              this.fireSoldierShot(b, ai.laserTarget, false, false, 'standard', tgt.targetVel, threatIsPlayer)
              ai.shotsFromCover++
              if (profile.smart && ai.coverId >= 0 && ai.shotsFromCover >= profile.shootAndScootShots) {
                // Shoot-and-scoot sniper discipline: relocate to a fresh vantage after firing!
                ai.excludeCoverId = ai.coverId
                ai.coverId = -1
                ai.hasAltCorner = false
                ai.needsCover = true
                ai.displacing = true
                ai.shotsFromCover = 0
                ai.state = 'engage'
                ai.stateTimer = 0.5
              } else {
                ai.state = ai.coverId >= 0 ? 'inCover' : 'engage'
                ai.stateTimer = 0.85 + this.rand() * 0.45
              }
            }
          }
        } else {
          if (downed) {
            // --- GROUNDED FLOOR-COMBAT TACTICS (armed crippled soldier doing everything they can from the floor!) ---
            // Grenadiers can still lob frag grenades from the floor if their throwing arm (armL) is intact & arc is clear!
            if (b.role === 'grenadier' && !oneHanded && !a.severed.armL && ai.grenadeWindup <= 0) {
              ai.grenadeCooldown -= dt
              const targetForFrag = visible ? playerCenter : ai.lkp
              const fragDist = pos.distanceTo(targetForFrag)
              if (
                ai.grenadeCooldown <= 0 &&
                fragDist > 5.2 &&
                fragDist < 16.5 &&
                this.grenades.length < 3 &&
                (visible || ai.lkpAge < 4.0)
              ) {
                if (
                  this.planSafeGrenadeThrow(
                    b,
                    targetForFrag,
                    this._grPlanOrigin,
                    this._grPlanVel,
                    this._grPlanLanding,
                  )
                ) {
                  ai.grenadeCooldown = 6.0 + this.rand() * 2.5
                  ai.grenadeWindup = GRENADE_WINDUP_SEC
                  ai.grenadeTarget.copy(targetForFrag)
                  b.burstLeft = 0
                  this.fx.grenadeThrow(distance, pos)
                  if (this.squad.canRadio(this.worldTime, 1.5)) this.fx.radioChirp('frag')
                } else {
                  this.grenadesHeldForSafety++
                  this.telemetry.recordGrenadeHold(
                    this.worldTime,
                    b.role,
                    this.lastGrenadeRejectReason,
                    false,
                    this._grPlanOrigin,
                    this._grPlanAim,
                  )
                  ai.grenadeCooldown = 0.85
                }
              }
            }

            if (b.loc.downedBlend >= 0.72) {
              // Try claiming nearby tall corner cover (within 6.2m) when hurt/suppressed or after firing volleys
              if (
                coverRole &&
                ai.state === 'engage' &&
                (ai.needsCover || ai.suppression > 0.55 || ai.volleysFired >= 2) &&
                distance > 4.8
              ) {
                ai.needsCover = false
                const choice = findBestCover(
                  pos,
                  this.eye,
                  this._claimedCover,
                  (f, t) => this.hasEnvLos(f, t),
                  {
                    preferFar: b.role === 'marksman' || b.role === 'medic' || b.role === 'director',
                    preferFlank: ai.squadOrder === 'flank',
                    flankSign: ai.flankDir,
                    maxBotDist: 6.2,
                    nav: this.nav,
                    coverList: this.sector.cover,
                    boundsLimit: this.sector.navBoundsLimit,
                    isCoverIntact: profile.smart ? (id) => this.isCoverIntact(id) : undefined,
                  },
                )
                // Prefer ground-level cover corners a prone soldier can actually crawl around (avoid elevated platform)
                if (choice && choice.hidePos.y < 1.3 && !choice.low) {
                  ai.coverId = choice.id
                  ai.coverPos.copy(choice.hidePos)
                  ai.peekPos.copy(choice.peekPos)
                  ai.coverLow = false
                  ai.peekLean = 0
                  ai.state = 'seekCover'
                  ai.stateTimer = 5.5
                  ai.pathTimer = 0
                  this._claimedCover.add(choice.id)
                } else {
                  ai.volleysFired = 0
                }
              }

              if (ai.state === 'seekCover') {
                const cDist = Math.hypot(ai.coverPos.x - pos.x, ai.coverPos.z - pos.z)
                if (cDist < 0.75) {
                  ai.state = 'inCover'
                  ai.stateTimer = 0.95 + this.rand() * 0.6
                } else if (ai.stateTimer <= 0 || distance < 3.8) {
                  ai.state = 'engage'
                  ai.coverId = -1
                } else {
                  this.steerAlongNav(b, botIndex, pos, ai.coverPos, 3.1 * legSpeedMult, this.eye, move)
                }
              } else if (ai.state === 'inCover') {
                const exposed = this.hasEnvLos(
                  this._coverCheckPos.set(pos.x, botFloorY + 0.52, pos.z),
                  this.eye,
                )
                if (exposed || distance < 3.8) {
                  ai.state = 'engage'
                  ai.coverId = -1
                  ai.volleysFired = 0
                } else if (ai.stateTimer <= 0) {
                  if (ai.suppression > 0.62) ai.stateTimer = 0.5
                  else {
                    ai.state = 'peek'
                    ai.stateTimer = 2.4
                  }
                }
              } else if (ai.state === 'peek') {
                const pDist = Math.hypot(ai.peekPos.x - pos.x, ai.peekPos.z - pos.z)
                if (pDist > 0.45 && !visible) {
                  this.steerAlongNav(b, botIndex, pos, ai.peekPos, 2.9 * legSpeedMult, undefined, move)
                }
                if (ai.stateTimer <= 0 || distance < 3.8) {
                  ai.state = distance < 3.8 ? 'engage' : 'inCover'
                  ai.stateTimer = 0.85 + this.rand() * 0.5
                  if (distance < 3.8) ai.coverId = -1
                }
              } else if (ai.state === 'bound') {
                const bDist = Math.hypot(ai.boundTarget.x - pos.x, ai.boundTarget.z - pos.z)
                if (bDist < 0.85 || ai.stateTimer <= 0) {
                  ai.state = 'engage'
                  ai.stateTimer = 1.6 + this.rand() * 1.0
                } else {
                  this.steerAlongNav(b, botIndex, pos, ai.boundTarget, 3.15 * legSpeedMult, undefined, move)
                }
              } else if (
                this.isMissionMode &&
                ai.isHvt &&
                (this.mission.vipPhase === 'breakout' || this.mission.vipPhase === 'evac_hold')
              ) {
                // Crippled VIP refuses to surrender — crawls relentlessly toward evac while firing floor bursts!
                const activePad = this.mission.getActiveVipEvacPos(this.sector) ?? this.sector.exfilPos
                const crawlTarget =
                  this.mission.vipPhase === 'evac_hold' && activePad
                    ? activePad
                    : this.updateVipBreakoutRoute(b, pos, this._vipGoalTmp).goal
                if (Math.hypot(crawlTarget.x - pos.x, crawlTarget.z - pos.z) > 1.2) {
                  this.steerAlongNav(b, botIndex, pos, crawlTarget, 3.2 * legSpeedMult, this.eye, move)
                }
                ai.callTag = 'HVT · EVAC'
              } else if (this.isMissionMode && ai.isHvt && this.mission.vipPhase === 'bunker') {
                // Crippled Dr. Kestrel stays on upper deck behind hard cover instead of crawling into player
                const layout = this.sector.vipLayout
                const safe = layout
                  ? findSafeVipCover(
                      pos,
                      this.eye,
                      layout.bunkerSpots,
                      (f, t) => this.hasEnvLos(f, t),
                      this.nav,
                      this._coverHazards,
                      this._coverHazardCount,
                    )
                  : null
                if (safe && Math.hypot(safe.pos.x - pos.x, safe.pos.z - pos.z) > 0.9) {
                  this.steerAlongNav(b, botIndex, pos, safe.pos, 3.0 * legSpeedMult, this.eye, move)
                }
                ai.callTag = 'HVT · COVER'
              } else {
                // Engage from the floor: crawl around obstacles when LOS is blocked, crawl closer when out of ideal range,
                // or alternate aggressive crawl-surges with braced floor firing!
                const idealFar = b.role === 'marksman' ? 15.5 : b.role === 'heavy' ? 6.5 : 11.5
                const idealNear = b.role === 'heavy' ? 3.0 : 3.8
                if (!visible) {
                  // Blocked by a low concrete barrier, crate, or corner -> actively crawl to clear firing angle!
                  this.steerAlongNav(b, botIndex, pos, ai.lkp, 3.15 * legSpeedMult, undefined, move)
                } else if (distance > idealFar) {
                  // Crawl forward toward firing range
                  this.steerAlongNav(b, botIndex, pos, this.eye, 3.0 * legSpeedMult, undefined, move)
                } else if (
                  ai.stateTimer <= 0 &&
                  (b.role === 'recon' || b.role === 'heavy' || ai.volleysFired >= 2)
                ) {
                  // Reposition / crawl to a fresh firing angle instead of staying completely static forever!
                  ai.volleysFired = 0
                  if (
                    this.pickFlankTarget(
                      pos,
                      this.eye,
                      ai.flankDir,
                      Math.min(idealFar, Math.max(idealNear + 1.2, distance - 1.2)),
                      ai.boundTarget,
                    )
                  ) {
                    ai.flankDir = -ai.flankDir
                    ai.state = 'bound'
                    ai.stateTimer = 2.4
                    ai.pathTimer = 0
                  } else {
                    ai.stateTimer = 1.8
                  }
                } else if (distance < idealNear && b.loc.proneBlend > 0.5) {
                  // Slightly too close while prone -> stay braced on floor or nudge clear of squadmates
                  computeSquadSeparation(botIndex, pos, this._botPositions, this._botAlives, this._sepForce)
                  move.copy(this._sepForce).multiplyScalar(0.5)
                } else {
                  computeSquadSeparation(botIndex, pos, this._botPositions, this._botAlives, this._sepForce)
                  move.copy(this._sepForce).multiplyScalar(0.5)
                }
              }

              // Crawl-and-brace rhythm: when ready to fire with clear LOS, pause hauling to prop up on elbows/hip and shoot!
              const readyToBraceFire =
                visible &&
                ai.state !== 'inCover' &&
                ai.state !== 'seekCover' &&
                ai.grenadeWindup <= 0 &&
                (oneHanded || ai.ammo > 0) &&
                (b.burstLeft > 0 || b.fire <= 0.22)
              if (readyToBraceFire) {
                move.multiplyScalar(0.06)
              }
            }

            if (!ai.callTag) {
              ai.callTag = b.loc.crawlMoveBlend > 0.35 ? 'CRAWL' : 'DOWNED'
            }
          } else {
            // --- UPRIGHT / LIMPING TACTICAL MOVEMENT ---
            const airstrikePanic =
              this.airstrike.active &&
              this.airstrike.willCraterBase &&
              !!this.sector.airstrikeZone &&
              Math.hypot(
                pos.x - this.sector.airstrikeZone.center.x,
                pos.z - this.sector.airstrikeZone.center.z,
              ) <=
                this.sector.airstrikeZone.radius + 8

            // Grenadier (and Rifleman micro-frag combo) readable wind-up frag grenade throw (with arc & ally safety!)
            if (
              !airstrikePanic &&
              (b.role === 'grenadier' || (b.role === 'rifleman' && this.settings.enemyCombos)) &&
              !oneHanded &&
              !a.severed.armL &&
              ai.grenadeWindup <= 0 &&
              ai.rocketWindup <= 0
            ) {
              const escortDenial = b.team === 'enemy' && ai.squadOrder === 'escort'
              const flushBoost = escortDenial ? 1.65 : profile.smart && teamSquad.flushRequested ? 1.45 : 1
              ai.grenadeCooldown -=
                dt * flushBoost * Math.max(0.6, b.team === 'friendly' ? 1.0 : this.settings.enemyFireRate)
              const targetForFrag = visible ? playerCenter : ai.lkp
              const fragDist = pos.distanceTo(targetForFrag)
              const minFragRange = escortDenial ? 4.8 : 5.2
              const maxFragRange = escortDenial || (profile.smart && teamSquad.playerElevated) ? 22 : 19.5
              const riflemanFlushReady =
                b.role !== 'rifleman' ||
                ((teamSquad.flushRequested || teamSquad.guardThreat > 0.35 || b.team === 'friendly') &&
                  this.worldTime - teamSquad.lastGrenadeTime > 4.2)
              if (
                ai.grenadeCooldown <= 0 &&
                riflemanFlushReady &&
                fragDist > minFragRange &&
                fragDist < maxFragRange &&
                this.grenades.length < 3 &&
                (visible || ai.lkpAge < 4.5)
              ) {
                if (
                  this.planSafeGrenadeThrow(
                    b,
                    targetForFrag,
                    this._grPlanOrigin,
                    this._grPlanVel,
                    this._grPlanLanding,
                  )
                ) {
                  ai.grenadeCooldown =
                    (b.role === 'rifleman'
                      ? 9.0
                      : escortDenial
                        ? 3.8
                        : this.settings.aiLevel === 'apex'
                          ? 4.2
                          : 5.0) +
                    this.rand() * 2.0
                  ai.grenadeWindup = GRENADE_WINDUP_SEC
                  ai.grenadeTarget.copy(targetForFrag)
                  b.burstLeft = 0
                  this.fx.grenadeThrow(distance, pos)
                  if (this.squad.canRadio(this.worldTime, 1.5)) this.fx.radioChirp('frag')
                } else {
                  this.grenadesHeldForSafety++
                  this.telemetry.recordGrenadeHold(
                    this.worldTime,
                    b.role,
                    this.lastGrenadeRejectReason,
                    false,
                    this._grPlanOrigin,
                    this._grPlanAim,
                  )
                  ai.grenadeCooldown = 0.75
                }
              }
            }

            // Heavy Breacher shoulder rocket pod & Assault Grenadier long-range HE rocket attacks (with FF safety!)
            const canUseRockets =
              this.settings.enemyRockets &&
              !airstrikePanic &&
              !oneHanded &&
              ai.grenadeWindup <= 0 &&
              ai.rocketWindup <= 0 &&
              (b.role === 'grenadier' ||
                (b.role === 'heavy' &&
                  (threat.heavyRockets ||
                    this.settings.threatTier === 'garrison' ||
                    this.settings.squad === 'heavy')))
            if (canUseRockets) {
              const targetForRocket = visible ? playerCenter : ai.lkp
              const rkDist = pos.distanceTo(targetForRocket)
              const longRangeUrgency = rkDist > 22 || teamSquad.playerElevated || teamSquad.guardThreat > 0.35
              const rkRate =
                Math.max(0.55, b.team === 'friendly' ? 1.0 : this.settings.enemyFireRate) *
                (longRangeUrgency ? 1.35 : 1.0)
              ai.rocketCooldown -= dt * rkRate
              const minRkRange = b.role === 'heavy' ? 10.5 : 14.5
              const maxRkRange = b.role === 'grenadier' ? 96 : 90
              const squadGap = threat.id === 'citadel' ? 1.8 : 2.8
              const hasClearLaunch = visible || (ai.lkpAge < 3.5 && this.hasEnvLos(muzzle, targetForRocket))
              if (
                ai.rocketCooldown <= 0 &&
                rkDist >= minRkRange &&
                rkDist <= maxRkRange &&
                this.rockets.length < 3 &&
                this.worldTime - teamSquad.lastRocketTime >= squadGap &&
                hasClearLaunch
              ) {
                const planDist = this.computeRocketLaunch(
                  b,
                  targetForRocket,
                  this._rkOrigin,
                  this._rkAim,
                  this._rkDir,
                  true,
                )
                if (this.isRocketShotSafe(b, this._rkOrigin, this._rkAim, this._rkDir, planDist)) {
                  const baseCd = b.role === 'grenadier' ? 6.4 : 7.4
                  ai.rocketCooldown = (baseCd + this.rand() * 2.2) * threat.rocketCooldownMult
                  ai.rocketWindupDuration = ROCKET_WINDUP_SEC
                  ai.rocketWindup = ROCKET_WINDUP_SEC
                  ai.rocketTarget.copy(targetForRocket)
                  b.burstLeft = 0
                  this.fx.rocketLock(0, pos)
                } else {
                  this.rocketsHeldForSafety++
                  this.telemetry.recordRocketHold(
                    this.worldTime,
                    b.role,
                    this.lastRocketRejectReason,
                    false,
                    this._rkOrigin,
                    this._rkAim,
                  )
                  ai.rocketCooldown = 0.65
                }
              }
            }

            // Recon & Field Medic tactical smoke screens (cover Overlook pushes against distant snipers & screen hurt allies!)
            if (
              !airstrikePanic &&
              this.settings.enemyCombos &&
              (b.role === 'recon' || b.role === 'medic') &&
              ai.smokeCooldown <= 0 &&
              this.worldTime - this.lastSmokeTime >= 6.8
            ) {
              const sniperScreen = (teamSquad.longRangeThreat || ai.sniperContactTimer > 0) && distance > 22
              const triageScreen =
                b.role === 'medic' &&
                visible &&
                this.bots.some(
                  (o) =>
                    o !== b &&
                    o.team === b.team &&
                    o.anatomy.alive &&
                    !o.ai.extracted &&
                    (o.anatomy.clotCount > 0 || o.ai.suppression > 0.55) &&
                    o.body.translation().y < pos.y + 1.5,
                )
              if (sniperScreen || triageScreen) {
                const smokePt = pos.clone().addScaledVector(dir, Math.min(8.5, distance * 0.35))
                smokePt.y = this.nav.elevationAt(smokePt.x, smokePt.z)
                if (this.deployTacticalSmoke(smokePt, 7.5)) {
                  ai.smokeCooldown = 12.0 + this.rand() * 3.0
                  ai.callTag = 'SMOKE!'
                }
              }
            }

            // Super Soldier lateral exo-boost combat dash (Recon, Rifleman, and non-evac Director evade hard-scopes!)
            // During active VIP mission evacuation, the VIP uses protective evade-behind-escorts logic instead of forward dashes.
            const isActiveMissionVip =
              this.isMissionMode &&
              ai.isHvt &&
              (this.mission.vipPhase === 'bunker' ||
                this.mission.vipPhase === 'breakout' ||
                this.mission.vipPhase === 'evac_hold')
            if (
              !airstrikePanic &&
              !limping &&
              !isActiveMissionVip &&
              this.settings.enemyCombos &&
              threat.dashEnabled &&
              (b.role === 'recon' || b.role === 'rifleman' || b.role === 'director') &&
              ai.dashTimer <= 0 &&
              ai.dashCooldown <= 0 &&
              ai.grenadeWindup <= 0 &&
              ai.rocketWindup <= 0 &&
              visible &&
              distance > 5.0 &&
              distance < 78 &&
              ((threatIsPlayer && this.isPlayerWatchingPoint(pos)) ||
                ai.flinchDuck > 0.45 ||
                this.worldTime - ai.lastHurtTime < 0.35)
            ) {
              const sideSign = ai.flankDir || (this.rand() < 0.5 ? 1 : -1)
              const dashX = this._botStrafe.x * sideSign + dir.x * (distance > 26 ? 0.48 : 0.12)
              const dashZ = this._botStrafe.z * sideSign + dir.z * (distance > 26 ? 0.48 : 0.12)
              const dLen = Math.hypot(dashX, dashZ) || 1
              const checkX = pos.x + (dashX / dLen) * 2.2
              const checkZ = pos.z + (dashZ / dLen) * 2.2
              if (this.nav.isWalkable(checkX, checkZ)) {
                ai.dashDirX = dashX / dLen
                ai.dashDirZ = dashZ / dLen
                ai.dashTimer = 0.34
                ai.dashCooldown = (b.role === 'recon' ? 4.2 : 5.6) + this.rand() * 1.8
                ai.flankDir = -sideSign
                this.fx.audio.enemyDash(pos)
              }
            }

            // Normalize leftover VIP/escort/overwatch state cleanly when order shifts (e.g. after HVT eliminated)
            if (
              (ai.state === 'escort' && ai.squadOrder !== 'escort') ||
              (ai.state === 'highOverwatch' && ai.squadOrder !== 'highOverwatch') ||
              ((ai.state === 'vipBunker' || ai.state === 'vipBreakout' || ai.state === 'vipHoldout') &&
                (!ai.isHvt || !this.isMissionMode))
            ) {
              ai.state = 'engage'
              ai.coverId = -1
            }

            // Detect CQB pressure (player rushing close with melee/shotgun) for tactical peel-back in Advanced/Apex
            const playerCloseThreat =
              profile.peelBackDist > 0 &&
              b.role !== 'heavy' &&
              !limping &&
              visible &&
              distance < profile.peelBackDist &&
              (distance < 4.1 || this.weaponId === 'sg12' || isMeleeWeapon(this.weaponId))
            const boundLim = this.sector.flankBoundsLimit - 0.7

            const vipPhase = this.isMissionMode ? this.mission.vipPhase : 'patrol'
            const hvtActive =
              this.isMissionMode &&
              (vipPhase === 'bunker' || vipPhase === 'breakout' || vipPhase === 'evac_hold')
            const hvtBot = hvtActive ? this.getHvtBot() : undefined

            // Decide tactical movement by VIP doctrine, Syndicate raider assault, friendly squad orders, escort detail, overwatch, role & cover state
            const raidBase =
              b.team === 'enemy' && ai.raidTargetBaseId
                ? this.territory.getBase(ai.raidTargetBaseId)
                : undefined
            const garrisonLeash =
              b.team === 'friendly' && !!ai.isGarrison && !!ai.garrisonHome && !this.garrisonsRallied
            if (
              raidBase &&
              Math.hypot(raidBase.spec.corePos.x - pos.x, raidBase.spec.corePos.z - pos.z) > 10.0 &&
              (!visible || distance > 18.0)
            ) {
              const rc = raidBase.spec.corePos
              this._botRallyGoal.set(rc.x, this.nav.elevationAt(rc.x, rc.z) + 0.99, rc.z)
              sprinting = !limping && (!visible || distance > 22.0)
              this.steerAlongNav(
                b,
                botIndex,
                pos,
                this._botRallyGoal,
                (sprinting ? 3.45 : 2.55) * legSpeedMult,
                undefined,
                move,
              )
              ai.callTag = 'RAIDER'
            } else if (
              b.team === 'friendly' &&
              !garrisonLeash &&
              this.squadOrderActive &&
              (this.squadOrderMode === 'follow' ||
                this.squadOrderMode === 'hold' ||
                (this.squadOrderMode === 'assault' &&
                  Math.hypot(this.squadOrderPoint.x - pos.x, this.squadOrderPoint.z - pos.z) > 10.5 &&
                  (!visible || distance > 22.0)))
            ) {
              const pPos = this.player.translation()
              const anchor = this.squadOrderMode === 'follow' ? pPos : this.squadOrderPoint
              const slotAng = b.slotIndex * 1.48 + 0.45
              const slotRad = this.squadOrderMode === 'follow' ? 4.4 : 3.2
              const ox = T.MathUtils.clamp(anchor.x + Math.cos(slotAng) * slotRad, -boundLim, boundLim)
              const oz = T.MathUtils.clamp(anchor.z + Math.sin(slotAng) * slotRad, -boundLim, boundLim)
              this._botRallyGoal.set(ox, this.nav.elevationAt(ox, oz) + 0.99, oz)
              const oDist = Math.hypot(ox - pos.x, oz - pos.z)
              const stopRad = this.squadOrderMode === 'follow' ? 4.8 : 2.8
              if (oDist > stopRad) {
                sprinting = !limping && oDist > 7.5 && (!visible || distance > 26)
                this.steerAlongNav(
                  b,
                  botIndex,
                  pos,
                  this._botRallyGoal,
                  (sprinting ? 3.55 : 2.55) * legSpeedMult,
                  undefined,
                  move,
                )
              } else {
                wantCrouch = limping ? 0 : this.squadOrderMode === 'hold' ? 0.55 : 0.25
                computeSquadSeparation(botIndex, pos, this._botPositions, this._botAlives, this._sepForce)
                move.copy(this._sepForce).multiplyScalar(0.65)
              }
              ai.callTag =
                this.squadOrderMode === 'follow'
                  ? 'FOLLOW'
                  : this.squadOrderMode === 'hold'
                    ? 'HOLDING'
                    : 'ASSAULT'
            } else if (hvtActive && ai.isHvt) {
              const layout = this.sector.vipLayout
              if (vipPhase === 'bunker') {
                ai.state = 'vipBunker'
                const goalUnset = ai.vipGoal.lengthSq() < 0.5
                const goalDist = Math.hypot(ai.vipGoal.x - pos.x, ai.vipGoal.z - pos.z)
                const goalHazard =
                  this._coverHazardCount > 0 &&
                  this._coverHazards
                    .slice(0, this._coverHazardCount)
                    .some((hz) => Math.hypot(ai.vipGoal.x - hz.x, ai.vipGoal.z - hz.z) < hz.radius + 1.2)
                if (
                  layout &&
                  (goalUnset || goalHazard || ai.vipRelocateTimer <= 0 || (visible && b.burstLeft === 0))
                ) {
                  const safe = findSafeVipCover(
                    pos,
                    this.eye,
                    layout.bunkerSpots,
                    (f, t) => this.hasEnvLos(f, t),
                    this.nav,
                    this._coverHazards,
                    this._coverHazardCount,
                  )
                  if (safe) {
                    const shifted = Math.hypot(safe.pos.x - ai.vipGoal.x, safe.pos.z - ai.vipGoal.z) > 1.2
                    ai.vipGoal.copy(safe.pos)
                    ai.vipGoalLow = safe.low
                    ai.coverId = safe.coverId
                    if (shifted) ai.pathTimer = 0
                  }
                  ai.vipRelocateTimer = 0.85
                }
                if (goalDist > 0.65 && ai.vipGoal.lengthSq() > 0.5) {
                  // Bound quickly between hard cover spots on Command Deck; drop out of sprint if caught in sightline
                  sprinting = !limping && goalDist > 1.5 && (!visible || b.fire > 0.25)
                  const spd = (sprinting ? 3.45 : 2.45) * legSpeedMult
                  this.steerAlongNav(b, botIndex, pos, ai.vipGoal, spd, this.eye, move)
                  ai.callTag = visible ? 'HVT · DEFEND' : 'HVT · SHIFT'
                } else {
                  // Hunkered behind hard Command Suite cover; fires crisp defensive bursts ONLY if exposed!
                  if (visible) {
                    wantCrouch = limping ? 0 : ai.vipGoalLow ? 0.14 : 0.2
                    ai.callTag = 'HVT · DEFEND'
                    // After laying a defensive burst while exposed, immediately shift to blind-side cover
                    if (b.burstLeft === 0 && b.fire > 0.35) ai.vipRelocateTimer = 0
                  } else {
                    wantCrouch = limping ? 0 : ai.vipGoalLow ? 0.96 : 0.35
                    ai.callTag = 'HVT · BUNKER'
                  }
                }
              } else if (vipPhase === 'breakout') {
                ai.state = 'vipBreakout'
                const routeStep = this.updateVipBreakoutRoute(b, pos, this._vipGoalTmp)
                ai.vipGoal.copy(routeStep.goal)
                const wpDx = routeStep.goal.x - pos.x
                const wpDz = routeStep.goal.z - pos.z
                const wpDist = Math.hypot(wpDx, wpDz)
                const routeDirX = wpDist > 0.1 ? wpDx / wpDist : 0
                const routeDirZ = wpDist > 0.1 ? wpDz / wpDist : 1
                const toPlX = this.eye.x - pos.x
                const toPlZ = this.eye.z - pos.z
                const toPlDist = Math.hypot(toPlX, toPlZ)
                const screen = this.analyzeVipEscortScreen(
                  b,
                  pos,
                  routeDirX,
                  routeDirZ,
                  toPlX,
                  toPlZ,
                  toPlDist,
                )
                const playerAheadDot = toPlDist > 0.1 ? (routeDirX * toPlX + routeDirZ * toPlZ) / toPlDist : 0
                const playerBlockingFront =
                  toPlDist < 22 && (visible || ai.lkpAge < 2.2) && (playerAheadDot > 0.22 || toPlDist < 12.0)
                // Caught unscreened out front with nearby bodyguards ready to interpose -> tuck behind escorts / cover instead of leading the charge!
                const unscreenedInFront =
                  !routeStep.doorwayBlocked &&
                  playerBlockingFront &&
                  screen.escortsNearby > 0 &&
                  !screen.escortScreening

                if (routeStep.doorwayBlocked) {
                  // Player is physically blocking the Suite doorway: fall back to cover & defend while escorts clear them!
                  if (wpDist > 0.75) {
                    sprinting = !limping && (!visible || b.fire > 0.22)
                    this.steerAlongNav(
                      b,
                      botIndex,
                      pos,
                      routeStep.goal,
                      (sprinting ? 3.25 : 2.35) * legSpeedMult,
                      this.eye,
                      move,
                    )
                    ai.callTag = 'HVT · FALLBACK'
                  } else {
                    wantCrouch = limping ? 0 : visible ? 0.16 : 0.9
                    ai.callTag = visible ? 'HVT · DEFEND' : 'HVT · HOLD'
                  }
                } else if (unscreenedInFront) {
                  // Tactical VIP Fallback: step back behind converging bodyguards or hard cover while firing defensive bursts!
                  const awayX = toPlDist > 0.1 ? -toPlX / toPlDist : -routeDirX
                  const awayZ = toPlDist > 0.1 ? -toPlZ / toPlDist : -routeDirZ
                  // Blend away from player + toward escort anchor so VIP tucks directly behind his detail!
                  const toAncX = screen.anchorX - pos.x
                  const toAncZ = screen.anchorZ - pos.z
                  const ancLen = Math.hypot(toAncX, toAncZ)
                  let pullX = awayX * 4.2
                  let pullZ = awayZ * 4.2
                  if (ancLen > 0.5 && toAncX * awayX + toAncZ * awayZ > -0.25) {
                    pullX = awayX * 2.4 + (toAncX / ancLen) * 2.8
                    pullZ = awayZ * 2.4 + (toAncZ / ancLen) * 2.8
                  }
                  const fallbackTarget = this.pickWalkableNear(
                    pos.x + pullX,
                    pos.z + pullZ,
                    pos,
                    this._vipFallbackTmp,
                  )
                  // Also check if an intact nearby cover spot shields us away from the player
                  const cov = findBestCover(
                    pos,
                    this.eye,
                    this._claimedCover,
                    (f, t) => this.hasEnvLos(f, t),
                    {
                      preferFar: true,
                      maxBotDist: 8.5,
                      nav: this.nav,
                      isCoverIntact: (cid) => this.isCoverIntact(cid),
                      coverList: this.sector.cover,
                      boundsLimit: this.sector.navBoundsLimit,
                      hazards: this._coverHazards,
                      hazardCount: this._coverHazardCount,
                    },
                  )
                  if (cov && Math.abs(cov.hidePos.y - pos.y) < 1.5) {
                    const covPlDist = Math.hypot(cov.hidePos.x - this.eye.x, cov.hidePos.z - this.eye.z)
                    if (covPlDist >= toPlDist - 0.5) fallbackTarget.copy(cov.hidePos)
                  }

                  // Trigger defensive evade-back dash ONLY away from player / into cover when hit or cornered!
                  if (
                    !limping &&
                    ai.vipDashCooldown <= 0 &&
                    (this.worldTime - ai.lastHurtTime < 0.45 || ai.suppression > 0.4 || toPlDist < 8.5)
                  ) {
                    ai.vipDashTimer = 0.42
                    ai.vipDashCooldown = 4.5
                  }
                  const evadingNow = ai.vipDashTimer > 0 && !limping
                  const fbDist = Math.hypot(fallbackTarget.x - pos.x, fallbackTarget.z - pos.z)
                  if (fbDist > 0.75) {
                    const defendWhileBacking =
                      !evadingNow && visible && toPlDist < 16 && (b.burstLeft > 0 || b.fire <= 0.16)
                    sprinting = !limping && (evadingNow || !defendWhileBacking)
                    const spd = (evadingNow ? 4.4 : sprinting ? 3.2 : 2.3) * legSpeedMult
                    this.steerAlongNav(b, botIndex, pos, fallbackTarget, spd, this.eye, move)
                    ai.callTag = evadingNow
                      ? 'HVT · EVADE'
                      : defendWhileBacking
                        ? 'HVT · DEFEND'
                        : 'HVT · FALLBACK'
                  } else {
                    wantCrouch = limping ? 0 : visible ? 0.18 : 0.88
                    ai.callTag = visible ? 'HVT · DEFEND' : 'HVT · TAKE COVER'
                  }
                } else {
                  // Convoy-paced breakout: match pace with close-protection detail so Point-Man leads and VIP stays inside the shell!
                  const soloDesperate = screen.escortsAlive === 0
                  const waitForVanguard =
                    !soloDesperate && !screen.escortLeading && screen.nearestEscortDist < 14.5
                  // Only trigger evasive surge when actually solo OR under active hit/suppression while already screened
                  if (
                    !limping &&
                    ai.vipDashCooldown <= 0 &&
                    !waitForVanguard &&
                    (soloDesperate
                      ? ai.suppression > 0.35 ||
                        this.worldTime - ai.lastHurtTime < 0.45 ||
                        (visible && distance < 10.5)
                      : this.worldTime - ai.lastHurtTime < 0.35 && screen.escortLeading)
                  ) {
                    ai.vipDashTimer = 0.42
                    ai.vipDashCooldown = 4.6
                  }
                  const dashingNow = ai.vipDashTimer > 0 && !limping && !waitForVanguard
                  // Fire crisp defensive bursts from behind his screen or when caught in close sightlines
                  const engageWhileMoving =
                    !dashingNow &&
                    visible &&
                    distance < (screen.escortScreening ? 18.0 : 14.5) &&
                    (distance < 7.0 || b.burstLeft > 0 || b.fire <= 0.14)
                  sprinting = !limping && !waitForVanguard && (dashingNow || !engageWhileMoving)
                  // Cap convoy cruising speed (~3.28 * 1.18 = 3.87 m/s) below escort overtake sprint (~4.37 m/s) so he never outruns his detail!
                  const cruiseBase = soloDesperate
                    ? 3.55
                    : waitForVanguard
                      ? playerBlockingFront
                        ? 1.85
                        : 2.45
                      : 3.28
                  const spd =
                    (dashingNow ? (soloDesperate ? 4.85 : 3.95) : engageWhileMoving ? 2.25 : cruiseBase) *
                    legSpeedMult
                  this.steerAlongNav(b, botIndex, pos, routeStep.goal, spd, this.eye, move)
                  ai.callTag = dashingNow
                    ? 'HVT · DASH'
                    : engageWhileMoving
                      ? 'HVT · DEFEND'
                      : waitForVanguard
                        ? 'HVT · FORM UP'
                        : 'HVT · EVAC'
                }
              } else {
                // vipPhase === 'evac_hold': defend inside the active Extraction Pad until liftoff!
                ai.state = 'vipHoldout'
                const activePad = this.mission.getActiveVipEvacPos(this.sector) ?? this.sector.exfilPos
                if (activePad) {
                  // Shift to the far side of the pad opposite the player while staying inside evac circle
                  const awayX = activePad.x - dir.x * 2.4
                  const awayZ = activePad.z - dir.z * 2.4
                  this.pickWalkableNear(awayX, awayZ, activePad, ai.vipGoal)
                  const padGoalDist = Math.hypot(ai.vipGoal.x - pos.x, ai.vipGoal.z - pos.z)
                  if (padGoalDist > 0.75) {
                    const spd = (visible && distance < 12 ? 2.35 : 3.15) * legSpeedMult
                    this.steerAlongNav(b, botIndex, pos, ai.vipGoal, spd, this.eye, move)
                  } else {
                    wantCrouch = limping ? 0 : 0.84
                  }
                }
                ai.callTag = 'HVT · EVACUATING'
              }
            } else if (hvtActive && ai.squadOrder === 'escort' && hvtBot) {
              ai.state = 'escort'
              const hvtIdx = this.bots.indexOf(hvtBot)
              const hvtPos = this._botPositions[hvtIdx] ?? vec(hvtBot.body.translation())
              const hvtUrgent = this.squad.hvtExposed || this.squad.hvtUnderFire
              // Escort Shield / Denial / Medic pops tactical smoke directly on the player->VIP sightline!
              // Shorter emergency cooldown (5.5s) when the VIP himself is spotted or taking fire!
              const smokeGap = hvtUrgent ? 5.5 : 8.0
              if (
                (vipPhase === 'breakout' || vipPhase === 'evac_hold') &&
                (ai.escortSlot === 0 || ai.escortSlot === 2 || ai.escortSlot === 3) &&
                (visible || hvtUrgent) &&
                distance < 21.0 &&
                pos.distanceTo(hvtPos) < 16.0 &&
                this.worldTime - this.lastSmokeTime >= smokeGap
              ) {
                const smokePt = hvtPos.clone().lerp(this.eye, 0.38)
                smokePt.y = this.nav.elevationAt(smokePt.x, smokePt.z)
                if (this.deployTacticalSmoke(smokePt, 7.5)) {
                  ai.callTag = 'SMOKE!'
                }
              }
              const escort = this.computeEscortGoal(b, hvtBot, hvtPos, pos, this._escortGoal)
              if (!ai.callTag) ai.callTag = hvtUrgent && ai.escortSlot <= 1 ? 'PROTECT!' : escort.tag
              const eDist = Math.hypot(escort.goal.x - pos.x, escort.goal.z - pos.z)
              if (eDist > 1.0) {
                // Determine if this escort is STILL behind the VIP when they should be out front taking point/shield!
                let mustOvertakeVip = false
                if (vipPhase === 'breakout' || vipPhase === 'evac_hold') {
                  const hvtPlDist = Math.hypot(this.eye.x - hvtPos.x, this.eye.z - hvtPos.z)
                  const myPlDist = Math.hypot(this.eye.x - pos.x, this.eye.z - pos.z)
                  if (ai.escortSlot === 1) {
                    const routeDx = escort.goal.x - hvtPos.x
                    const routeDz = escort.goal.z - hvtPos.z
                    const rLen = Math.hypot(routeDx, routeDz) || 1
                    const aheadProj = ((pos.x - hvtPos.x) * routeDx + (pos.z - hvtPos.z) * routeDz) / rLen
                    if (aheadProj < 2.2) mustOvertakeVip = true
                  } else if (ai.escortSlot === 0 && hvtPlDist < 24 && myPlDist > hvtPlDist - 0.5) {
                    mustOvertakeVip = true
                  } else if (eDist > 3.2) {
                    mustOvertakeVip = true
                  }
                }
                const urgentCatchup =
                  (vipPhase === 'breakout' || vipPhase === 'evac_hold') &&
                  (mustOvertakeVip || eDist > 3.0 || (hvtUrgent && eDist > 1.8))
                // Stay sprinting to physically get IN FRONT of the VIP instead of slowing down behind him!
                sprinting =
                  !limping &&
                  (urgentCatchup ||
                    (((!visible && eDist > 2.0) || (eDist > 2.6 && b.fire > 0.2)) && b.burstLeft === 0))
                if (urgentCatchup && eDist > 4.2) b.burstLeft = 0
                // Armored exo-assisted PSD convoy speed floor so Heavies keep up with AND overtake the VIP!
                const convoySpeedMul =
                  (vipPhase === 'breakout' || vipPhase === 'evac_hold') && sprinting
                    ? mobilityMult * Math.max(b.spec.speedMul, 1.08)
                    : legSpeedMult
                const spd =
                  (sprinting ? (mustOvertakeVip ? 4.05 : 3.8) : b.role === 'heavy' ? 2.45 : 2.65) *
                  convoySpeedMul
                this.steerAlongNav(
                  b,
                  botIndex,
                  pos,
                  escort.goal,
                  spd,
                  vipPhase === 'breakout' ? undefined : this.eye,
                  move,
                )
              } else {
                // Planted on choke point / protective screen / helipad perimeter!
                computeSquadSeparation(
                  botIndex,
                  pos,
                  this._botPositions,
                  this._botAlives,
                  this._sepForce,
                  profile.smart ? this.eye : undefined,
                )
                move.copy(this._sepForce)
                if (!limping && b.role !== 'heavy' && (visible || distance > 7)) {
                  // On elevated Command Deck balconies/landings (y > 3.5), stay tall over the 1.12m parapet unless suppressed!
                  wantCrouch = pos.y > 3.5 ? (ai.suppression > 0.45 ? 0.9 : 0.1) : 0.76
                }
              }
            } else if (hvtActive && ai.squadOrder === 'highOverwatch') {
              ai.state = 'highOverwatch'
              ai.callTag = 'OVERWATCH'
              const layout = this.sector.vipLayout
              if (layout && layout.overwatchSpots.length > 0) {
                // If player climbs onto West Balcony right next to Marksman, peel back east toward Suite doorway!
                if (this.eye.y >= layout.deckMinY - 0.3 && distance < 7.8) {
                  const westChoke = layout.chokePoints.find((c) => c.side === 'west')
                  const retreatPt = westChoke
                    ? this._whiskerPos.set(westChoke.x, westChoke.y + 0.99, westChoke.z)
                    : this._whiskerPos.set(-9.2, 4.59, -17.8)
                  sprinting = !limping && b.fire > 0.2
                  this.steerAlongNav(
                    b,
                    botIndex,
                    pos,
                    retreatPt,
                    (sprinting ? 3.2 : 2.3) * legSpeedMult,
                    this.eye,
                    move,
                  )
                  ai.callTag = 'FALL BACK'
                } else {
                  const spotIdx = ai.shotsFromCover % layout.overwatchSpots.length
                  const sp = layout.overwatchSpots[spotIdx]
                  const oGoal = this._whiskerPos.set(sp[0], sp[1] + 0.99, sp[2])
                  const oDist = Math.hypot(oGoal.x - pos.x, oGoal.z - pos.z)
                  if (oDist > 0.65) {
                    sprinting = !limping && oDist > 2.0 && !visible
                    this.steerAlongNav(
                      b,
                      botIndex,
                      pos,
                      oGoal,
                      (sprinting ? 3.2 : 2.35) * legSpeedMult,
                      this.eye,
                      move,
                    )
                  } else if (!limping) {
                    // Duck behind the 1.12m balcony parapet when suppressed; stand braced over it to counter-snipe!
                    wantCrouch = ai.suppression > 0.45 ? 0.94 : 0.1
                  }
                }
              }
            } else if (b.role === 'recon') {
              ai.state = 'flank'
              ai.callTag = profile.smart && ai.hasDesiredAngle ? 'PINCER' : 'FLANK'
              const boundDist = Math.hypot(ai.boundTarget.x - pos.x, ai.boundTarget.z - pos.z)
              if (playerCloseThreat) {
                // Agile kiting peel-back while maintaining firing angle
                ai.peelBackTimer = 0.55
                ai.callTag = 'FALL BACK'
                const retreatGoal = this._whiskerPos.set(
                  T.MathUtils.clamp(
                    pos.x - dir.x * 4.5 + this._botStrafe.x * ai.flankDir * 2.5,
                    -boundLim,
                    boundLim,
                  ),
                  pos.y,
                  T.MathUtils.clamp(
                    pos.z - dir.z * 4.5 + this._botStrafe.z * ai.flankDir * 2.5,
                    -boundLim,
                    boundLim,
                  ),
                )
                this.steerAlongNav(b, botIndex, pos, retreatGoal, 2.85 * legSpeedMult, threatEye, move)
              } else {
                if (
                  ai.stateTimer <= 0 ||
                  boundDist < 1.2 ||
                  (ai.boundTarget.x === 0 && ai.boundTarget.z === 0) ||
                  Math.abs(pos.x) > boundLim ||
                  Math.abs(pos.z) > boundLim
                ) {
                  if (ai.stateTimer <= 0 || Math.abs(pos.x) > boundLim || Math.abs(pos.z) > boundLim) {
                    ai.flankDir = -ai.flankDir
                  }
                  ai.stateTimer = (this.settings.aiLevel === 'apex' ? 1.7 : 2.1) + this.rand() * 1.3
                  if (
                    !this.pickFlankTarget(
                      pos,
                      threatEye,
                      ai.flankDir,
                      teamSquad.guardThreat > 0.35 ? 7.8 : 8.8,
                      ai.boundTarget,
                      profile.smart && ai.hasDesiredAngle ? ai.desiredAngle : undefined,
                    )
                  ) {
                    ai.boundTarget.set(
                      T.MathUtils.clamp(pos.x + this._botStrafe.x * ai.flankDir * 5, -boundLim, boundLim),
                      0.99,
                      T.MathUtils.clamp(pos.z + this._botStrafe.z * ai.flankDir * 5, -boundLim, boundLim),
                    )
                  }
                  ai.pathTimer = 0
                }
                const wantSprintFlank = !visible || boundDist > 4.2 || b.fire > 0.45
                sprinting = wantSprintFlank && b.burstLeft === 0 && !limping
                const flankSpeed = (sprinting ? 3.55 : 2.35) * legSpeedMult
                this.steerAlongNav(b, botIndex, pos, ai.boundTarget, flankSpeed, threatEye, move)
              }
            } else if (b.role === 'heavy') {
              ai.state = 'advance'
              const pressingReload =
                threatIsPlayer &&
                profile.reloadPunish &&
                teamSquad.playerReloadingSeen &&
                visible &&
                distance < 16
              if (pressingReload) ai.pressTimer = 0.6
              ai.callTag =
                ai.pressTimer > 0
                  ? 'PRESS!'
                  : ai.squadOrder === 'coverAlly'
                    ? 'COVERING'
                    : b.burstLeft > 0 || !visible
                      ? 'SUPPRESS'
                      : 'ADVANCE'
              const goalDist = pressingReload ? 4.4 : distance > 5.8 ? 5.2 : distance < 3.4 ? 6.2 : distance
              const strongholdHeavyRally = strongholdAlarmed && !visible && distance > 18
              if (strongholdHeavyRally) {
                ai.callTag = this.mission.baseLost
                  ? 'LAST STAND'
                  : this.mission.captureState === 'capturing'
                    ? 'DEFEND CORE'
                    : 'RALLY'
              }
              const advanceGoal = this._losDir
                .copy(visible ? threatEye : ai.lkp)
                .sub(pos)
                .setY(0)
              const aLen = advanceGoal.length()
              if (aLen > 0.5 && (distance > 5.5 || distance < 3.5 || !visible || pressingReload)) {
                const targetPt = this._whiskerPos
                  .copy(visible ? threatEye : ai.lkp)
                  .addScaledVector(advanceGoal.divideScalar(aLen), -goalDist * 0.45)
                sprinting = strongholdHeavyRally && !limping
                const spd =
                  (sprinting ? 2.95 : b.burstLeft > 0 ? 1.15 : pressingReload ? 2.25 : 1.95) * legSpeedMult
                this.steerAlongNav(b, botIndex, pos, targetPt, spd, undefined, move)
              } else {
                computeSquadSeparation(
                  botIndex,
                  pos,
                  this._botPositions,
                  this._botAlives,
                  this._sepForce,
                  profile.smart ? threatEye : undefined,
                )
                move.copy(this._sepForce)
              }
            } else if (
              coverRole &&
              !(strongholdAlarmed && !visible && distance > 24) &&
              (ai.state === 'engage' || ai.state === 'bound' || ai.state === 'suppress') &&
              (ai.needsCover ||
                ai.suppression > 0.55 ||
                ai.volleysFired >=
                  (b.role === 'marksman' ? 1 : profile.smart && teamSquad.aliveCount === 1 ? 1 : 2) ||
                (profile.smart && ai.squadOrder === 'bound' && distance > 9.5) ||
                (profile.smart && b.spec.plateMax > 0 && a.plateHp === 0 && ai.volleysFired >= 1)) &&
              distance > 5.0
            ) {
              ai.needsCover = false
              const urgentCover = ai.suppression > 0.35 || ai.displacing || a.clotCount > 0
              const useCrossfire = profile.smart && !urgentCover && ai.squadOrder === 'flank'
              const choice = findBestCover(
                pos,
                threatEye,
                this._claimedCover,
                (f, t) => this.hasEnvLos(f, t),
                {
                  preferFar: b.role === 'marksman' || b.role === 'medic' || b.role === 'director',
                  preferFlank: ai.squadOrder === 'flank' && !urgentCover,
                  flankSign: ai.flankDir,
                  preferHighGround:
                    b.role === 'marksman' ||
                    b.role === 'director' ||
                    (profile.smart && b.role === 'rifleman' && distance > 12),
                  preferTall: (profile.smart && teamSquad.playerElevated) || b.role === 'director',
                  nav: this.nav,
                  coverList:
                    b.team === 'friendly'
                      ? this.reinforcements.fillActiveCoverObstacles(this.sector.cover, this._mergedCover)
                      : this.sector.cover,
                  boundsLimit: this.sector.navBoundsLimit,
                  excludeCoverId: profile.smart ? ai.excludeCoverId : -1,
                  isCoverIntact: profile.smart ? (id) => this.isCoverIntact(id) : undefined,
                  desiredAngle: useCrossfire && ai.hasDesiredAngle ? ai.desiredAngle : undefined,
                  allyAngles: useCrossfire ? teamSquad.allyAngles : undefined,
                  crossfireWeight: useCrossfire ? profile.crossfireWeight : 0,
                  hazards: profile.smart ? this._coverHazards : undefined,
                  hazardCount: profile.smart ? this._coverHazardCount : 0,
                  playerFwdX: useCrossfire && threatIsPlayer ? this.forward.x : undefined,
                  playerFwdZ: useCrossfire && threatIsPlayer ? this.forward.z : undefined,
                  wantAltCorner: profile.smart,
                },
              )
              ai.excludeCoverId = -1
              if (choice) {
                ai.coverId = choice.id
                ai.coverPos.copy(choice.hidePos)
                ai.peekPos.copy(choice.peekPos)
                ai.coverLow = choice.low
                ai.peekLean = choice.peekLean
                if (choice.altHidePos && choice.altPeekPos && choice.altPeekLean !== undefined) {
                  ai.altCoverPos.copy(choice.altHidePos)
                  ai.altPeekPos.copy(choice.altPeekPos)
                  ai.altPeekLean = choice.altPeekLean
                  ai.hasAltCorner = true
                } else {
                  ai.hasAltCorner = false
                }
                ai.cornerSwaps = 0
                ai.peekFeints = 0
                ai.shotsFromCover = 0
                ai.shiftingCorner = false
                ai.state = 'seekCover'
                ai.stateTimer = 3.8
                ai.pathTimer = 0
                this._claimedCover.add(choice.id)
                if (ai.squadOrder === 'flank' && this.squad.canRadio(this.worldTime, 2.5)) {
                  this.fx.radioChirp('flank')
                }
              } else {
                ai.volleysFired = 0
                ai.displacing = false
              }
            }

            if (ai.state === 'seekCover') {
              ai.callTag = ai.shiftingCorner
                ? 'SHIFTING'
                : ai.displacing
                  ? 'DISPLACE'
                  : profile.smart && ai.squadOrder === 'bound'
                    ? 'BOUNDING'
                    : 'COVER'
              const cDist = Math.hypot(ai.coverPos.x - pos.x, ai.coverPos.z - pos.z)
              if (cDist < 0.65) {
                ai.state = 'inCover'
                ai.displacing = false
                ai.shiftingCorner = false
                ai.stateTimer =
                  (this.settings.aiLevel === 'apex' ? 0.5 : 0.72) +
                  this.rand() * (profile.smart ? 0.45 : 0.55)
              } else if (ai.stateTimer <= 0 || distance < 4.2) {
                ai.state = 'engage'
                ai.coverId = -1
                ai.hasAltCorner = false
                ai.displacing = false
                ai.shiftingCorner = false
              } else {
                sprinting =
                  !limping &&
                  cDist > 1.8 &&
                  (!visible || b.fire > 0.22 || ai.suppression > 0.35 || b.role !== 'marksman')
                const spd = (sprinting ? 3.55 : 2.55) * legSpeedMult
                this.steerAlongNav(b, botIndex, pos, ai.coverPos, spd, threatEye, move)
              }
            } else if (ai.state === 'inCover') {
              ai.callTag = 'COVER'
              if (ai.coverLow) wantCrouch = limping ? 0 : 0.96
              else wantCrouch = limping ? 0 : 0.24
              const isPlatformOverwatch =
                ai.coverId >= 0 &&
                this.platformOverwatchCoverIds.size > 0 &&
                this.platformOverwatchCoverIds.has(ai.coverId)
              const exposed =
                !isPlatformOverwatch &&
                this.hasEnvLos(
                  this._coverCheckPos.set(pos.x, botFloorY + (ai.coverLow ? 0.85 : 1.35), pos.z),
                  threatEye,
                )
              if (exposed || distance < 4.2) {
                ai.state = 'engage'
                ai.coverId = -1
                ai.hasAltCorner = false
                ai.volleysFired = 0
              } else if (ai.stateTimer <= 0) {
                if (ai.suppression > 0.62) {
                  ai.stateTimer = 0.45
                } else if (
                  profile.smart &&
                  threatIsPlayer &&
                  ai.peekFeints < 1 &&
                  this.isPlayerWatchingPoint(ai.peekPos) &&
                  this.rand() < profile.peekFeintChance
                ) {
                  // Aim-gaze awareness! Player is hard-scoping our exact peek corner:
                  // swap to opposite corner of tall cover, or feint/displace instead of popping straight into scope!
                  if (!ai.coverLow && ai.hasAltCorner && ai.cornerSwaps < 2) {
                    const tmpX = ai.coverPos.x,
                      tmpY = ai.coverPos.y,
                      tmpZ = ai.coverPos.z
                    ai.coverPos.copy(ai.altCoverPos)
                    ai.altCoverPos.set(tmpX, tmpY, tmpZ)
                    const ptx = ai.peekPos.x,
                      pty = ai.peekPos.y,
                      ptz = ai.peekPos.z
                    ai.peekPos.copy(ai.altPeekPos)
                    ai.altPeekPos.set(ptx, pty, ptz)
                    const tl = ai.peekLean
                    ai.peekLean = ai.altPeekLean
                    ai.altPeekLean = tl
                    ai.cornerSwaps++
                    ai.shiftingCorner = true
                    ai.state = 'seekCover'
                    ai.stateTimer = 2.6
                    ai.pathTimer = 0
                  } else if (this.squad.aliveCount === 1) {
                    ai.excludeCoverId = ai.coverId
                    ai.coverId = -1
                    ai.hasAltCorner = false
                    ai.needsCover = true
                    ai.displacing = true
                    ai.state = 'engage'
                  } else {
                    ai.peekFeints++
                    ai.stateTimer = 0.42 + this.rand() * 0.35
                  }
                } else {
                  ai.peekFeints = 0
                  ai.state = 'peek'
                  ai.stateTimer = this.settings.aiLevel === 'apex' ? 1.35 : 1.65
                }
              }
            } else if (ai.state === 'peek') {
              ai.callTag = ai.squadOrder === 'coverAlly' ? 'COVERING' : 'PEEK'
              const pDist = Math.hypot(ai.peekPos.x - pos.x, ai.peekPos.z - pos.z)
              if (pDist > 0.35) {
                this.steerAlongNav(b, botIndex, pos, ai.peekPos, 2.45 * legSpeedMult, undefined, move)
              }
              if (!ai.coverLow) wantPeekLean = ai.peekLean
              else wantCrouch = limping ? 0 : 0.08
              const lostSightFromCover = !visible && ai.stateTimer < 0.95 && distance > 12
              if (ai.stateTimer <= 0 || distance < 4.2 || lostSightFromCover) {
                if (lostSightFromCover) {
                  ai.excludeCoverId = ai.coverId
                  ai.coverId = -1
                  ai.hasAltCorner = false
                  ai.state = 'engage'
                  ai.stateTimer = 0.35
                } else if (profile.smart && teamSquad.aliveCount === 1 && distance >= 4.2) {
                  // Last-survivor shoot-and-scoot: relocate cover after peeking!
                  ai.excludeCoverId = ai.coverId
                  ai.coverId = -1
                  ai.hasAltCorner = false
                  ai.needsCover = true
                  ai.displacing = true
                  ai.state = 'engage'
                } else {
                  ai.state = distance < 4.2 ? 'engage' : 'inCover'
                  ai.stateTimer = 0.75 + this.rand() * 0.5
                  if (distance < 4.2) {
                    ai.coverId = -1
                    ai.hasAltCorner = false
                  }
                }
              }
            } else if (
              ai.state === 'support' ||
              (b.role === 'medic' && ai.squadOrder === 'support' && ai.state === 'engage')
            ) {
              ai.state = 'support'
              ai.callTag = profile.smart ? 'TRIAGE' : 'SUPPORT'
              let allyPos: Vec | null = null
              let bestAllyD = Infinity
              for (let j = 0; j < this.bots.length; j++) {
                const other = this.bots[j]
                if (other === b || other.team !== b.team || !other.anatomy.alive || other.ai.extracted)
                  continue
                const hurt =
                  other.anatomy.clotCount > 0 ||
                  other.anatomy.severed.armR ||
                  other.anatomy.severed.legR ||
                  other.anatomy.severed.legL ||
                  other.ai.suppression > 0.38 ||
                  (other.team === 'friendly' && other.hp < other.maxHp * 0.75)
                if (!hurt) continue
                const op = this._botPositions[j] ?? other.body.translation()
                const d = pos.distanceTo(op)
                if (d < bestAllyD) {
                  bestAllyD = d
                  allyPos = this._whiskerPos.copy(op)
                }
              }
              if (!allyPos || bestAllyD < 3.6) {
                ai.state = 'engage'
              } else {
                sprinting = bestAllyD > 5.5 && !limping
                this.steerAlongNav(
                  b,
                  botIndex,
                  pos,
                  allyPos,
                  (sprinting ? 3.2 : 2.3) * legSpeedMult,
                  threatEye,
                  move,
                )
              }
            } else if (ai.state === 'suppress') {
              ai.callTag = ai.squadOrder === 'coverAlly' ? 'COVERING' : 'SUPPRESS'
              wantCrouch = !limping && distance > 7 ? 0.85 : 0
              if (visible || ai.lkpAge > 2.6 || ai.stateTimer <= 0) {
                ai.state = 'engage'
              }
            } else if (ai.state === 'bound') {
              ai.callTag = profile.smart && ai.hasDesiredAngle ? 'PINCER' : 'FLANK'
              const bDist = Math.hypot(ai.boundTarget.x - pos.x, ai.boundTarget.z - pos.z)
              if (bDist < 0.9 || ai.stateTimer <= 0) {
                ai.state = 'engage'
                ai.stateTimer = 1.4 + this.rand() * 0.9
              } else {
                sprinting = bDist > 2.2 && !limping
                this.steerAlongNav(
                  b,
                  botIndex,
                  pos,
                  ai.boundTarget,
                  (sprinting ? 3.45 : 2.35) * legSpeedMult,
                  threatEye,
                  move,
                )
              }
            } else if (ai.state === 'engage') {
              const idealFar = b.role === 'marksman' ? 14.5 : 10.5
              const idealNear = b.role === 'marksman' ? 8.0 : 4.4
              const pressingReload =
                threatIsPlayer &&
                profile.reloadPunish &&
                teamSquad.playerReloadingSeen &&
                visible &&
                distance < 16 &&
                b.role === 'rifleman'
              if (pressingReload) ai.pressTimer = 0.65

              if (ai.squadOrder === 'coverAlly') {
                ai.callTag = 'COVERING'
              } else if (ai.pressTimer > 0) {
                ai.callTag = 'PRESS!'
              } else if (profile.smart && ai.squadOrder === 'overwatch' && visible && distance > 9) {
                ai.callTag = 'BASE FIRE'
              }

              // If assigned fireteam overwatch/coverAlly and player broke LOS behind cover -> suppress last known corner!
              if (
                !visible &&
                (ai.squadOrder === 'overwatch' || ai.squadOrder === 'coverAlly') &&
                ai.lkpAge > 0.25 &&
                ai.lkpAge < 2.2 &&
                b.role !== 'marksman'
              ) {
                ai.state = 'suppress'
                ai.stateTimer = 1.4
                if (this.squad.canRadio(this.worldTime, 2.5)) this.fx.radioChirp('suppress')
              } else if (playerCloseThreat) {
                // Tactical CQB peel-back instead of letting a shotgun/saber player walk straight into melee!
                ai.peelBackTimer = 0.55
                ai.callTag = 'FALL BACK'
                const retreatGoal = this._whiskerPos.set(
                  T.MathUtils.clamp(
                    pos.x - dir.x * 4.8 + this._botStrafe.x * ai.flankDir * 2.2,
                    -boundLim,
                    boundLim,
                  ),
                  pos.y,
                  T.MathUtils.clamp(
                    pos.z - dir.z * 4.8 + this._botStrafe.z * ai.flankDir * 2.2,
                    -boundLim,
                    boundLim,
                  ),
                )
                this.steerAlongNav(b, botIndex, pos, retreatGoal, 2.45 * legSpeedMult, this.eye, move)
              } else if (pressingReload && distance > 5.8) {
                // Press forward aggressively while target is caught mid-reload!
                this.steerAlongNav(b, botIndex, pos, threatEye, 2.55 * legSpeedMult, undefined, move)
              } else if (!visible) {
                // Advance tactically via nav toward Last Known Position / crossfire flanking angle to reacquire sight!
                const rallySprint = strongholdAlarmed && distance > 10
                sprinting =
                  (ai.lkpAge > 1.2 || b.team === 'friendly' || rallySprint) && !limping && distance > 6
                const pursueThreat = profile.smart && ai.squadOrder === 'flank' ? threatEye : undefined
                this.steerAlongNav(
                  b,
                  botIndex,
                  pos,
                  ai.lkp,
                  (sprinting ? (rallySprint ? 3.55 : 3.2) : 2.25) * legSpeedMult,
                  pursueThreat,
                  move,
                )
                if (rallySprint) {
                  ai.callTag = this.mission.baseLost
                    ? 'LAST STAND'
                    : this.mission.captureState === 'capturing'
                      ? 'DEFEND CORE'
                      : 'RALLY'
                }
              } else if (ai.stateTimer <= 0 && !limping && distance > 5.5) {
                // Purposeful tactical bound to a new crossfire firing lane!
                if (
                  this.pickFlankTarget(
                    pos,
                    threatEye,
                    ai.flankDir,
                    Math.min(idealFar, Math.max(idealNear + 1.5, distance)),
                    ai.boundTarget,
                    profile.smart && ai.hasDesiredAngle ? ai.desiredAngle : undefined,
                  )
                ) {
                  ai.flankDir = -ai.flankDir
                  ai.state = 'bound'
                  ai.stateTimer = 2.4
                  ai.pathTimer = 0
                } else {
                  ai.stateTimer = 1.5
                }
              } else if (distance > idealFar) {
                const longRangePush =
                  distance > 26 &&
                  (b.role === 'rifleman' ||
                    b.role === 'grenadier' ||
                    b.team === 'friendly' ||
                    teamSquad.longRangeThreat)
                sprinting = longRangePush && !limping && (!visible || b.fire > 0.25) && b.burstLeft === 0
                this.steerAlongNav(
                  b,
                  botIndex,
                  pos,
                  threatEye,
                  (sprinting ? 3.65 : longRangePush ? 2.65 : 2.15) * legSpeedMult,
                  profile.smart && ai.squadOrder === 'flank' ? threatEye : undefined,
                  move,
                )
                if (longRangePush && !ai.callTag) ai.callTag = 'ASSAULT'
              } else if (distance < idealNear) {
                // Controlled tactical backpedal to maintain spacing
                move.copy(dir).multiplyScalar(-1.45 * legSpeedMult)
                computeSquadSeparation(
                  botIndex,
                  pos,
                  this._botPositions,
                  this._botAlives,
                  this._sepForce,
                  profile.smart ? threatEye : undefined,
                )
                move.add(this._sepForce)
              } else {
                // Planted firing lane! Apply personal-space + anti-collinear spread so squadmates don't line up!
                computeSquadSeparation(
                  botIndex,
                  pos,
                  this._botPositions,
                  this._botAlives,
                  this._sepForce,
                  profile.smart ? threatEye : undefined,
                )
                move.copy(this._sepForce)
                if ((b.role === 'marksman' || ai.squadOrder === 'overwatch') && !limping && distance > 8) {
                  wantCrouch = 0.85
                }
              }
            }
          }

          if (ai.rocketWindup > 0 && !downed && !limping) {
            // Stand tall & plant boots while aiming shoulder rocket pod so we don't drift behind cover or allies mid-lock!
            wantCrouch = Math.min(wantCrouch, 0.08)
            move.multiplyScalar(0.12)
          }
          if (ai.dashTimer > 0 && !downed && !limping) {
            move.set(ai.dashDirX * 5.8 * b.spec.speedMul, 0, ai.dashDirZ * 5.8 * b.spec.speedMul)
            sprinting = false
            ai.callTag = 'DASH!'
          }
          if (ai.barrelShotTimer > 0) ai.callTag = 'BARREL!'
          if (strongholdAlarmed && this.mission.baseLost && !ai.callTag) ai.callTag = 'LAST STAND'
          const airstrikeHold =
            this.airstrike.active &&
            this.airstrike.willCraterBase &&
            !!this.sector.airstrikeZone &&
            Math.hypot(
              pos.x - this.sector.airstrikeZone.center.x,
              pos.z - this.sector.airstrikeZone.center.z,
            ) <=
              this.sector.airstrikeZone.radius + 8
          if (airstrikeHold) ai.callTag = 'INCOMING!'

          // --- WEAPON FIRING DISCIPLINE ---
          // Reactive Blade Guard discipline: once the squad has SEEN the player deflect rounds,
          // frontal shooters stagger/bait bursts instead of blindly feeding bullets into Saber Guard,
          // while flankers outside the player's guard cone fire freely into their exposed flank!
          const frontalGuardBlocked =
            threatIsPlayer &&
            profile.guardAdapt &&
            teamSquad.guardThreat > 0.35 &&
            this.guarding &&
            visible &&
            dir.dot(this.forward) < -0.25
          const suppressFire = ai.state === 'suppress' && !visible && ai.lkpAge < 2.4 && !oneHanded
          const downedFiringReady = !downed || (b.loc.downedBlend >= 0.72 && b.loc.crawlMoveBlend < 0.55)
          const marksmanSidearm =
            this.settings.enemyCombos && b.role === 'marksman' && !oneHanded && visible && distance < 8.5
          const canShoot =
            !airstrikeHold &&
            (visible || suppressFire) &&
            ai.state !== 'inCover' &&
            ai.grenadeWindup <= 0 &&
            ai.rocketWindup <= 0 &&
            !sprinting &&
            !frontalGuardBlocked &&
            downedFiringReady &&
            (oneHanded || ai.ammo > 0) &&
            (suppressFire || ai.acqTimer <= 0)

          const medicCadenceBoost = ai.ralliedByMedic > 0.1 && this.settings.enemyCombos ? 1.18 : 1
          const escortProtectBoost =
            ai.squadOrder === 'escort' && (this.squad.hvtExposed || this.squad.hvtUnderFire)
          const fireRateBoost =
            (ai.squadOrder === 'coverAlly' || ai.pressTimer > 0 || escortProtectBoost ? 1.28 : 1) *
            medicCadenceBoost *
            Math.max(0.4, b.team === 'friendly' ? 1.0 : this.settings.enemyFireRate)
          b.fire -= dt * fireRateBoost
          if (frontalGuardBlocked && b.fire <= 0) {
            // Brief bait hold so Grenadier / Heavy rockets / flankers punish blade guard
            b.fire = 0.38
            if (!ai.callTag) ai.callTag = 'HOLD'
          }
          if (!canShoot || oneHanded) {
            b.burstLeft = 0
          }
          if (b.burstLeft > 0) {
            if (b.role !== 'recon' || downed) move.multiplyScalar(downed ? 0.08 : 0.55)
            b.burstTimer -= dt
            if (b.burstTimer <= 0) {
              this.fireSoldierShot(
                b,
                suppressFire ? ai.lkp : playerCenter,
                oneHanded,
                suppressFire,
                marksmanSidearm ? 'sidearm' : 'standard',
                tgt.targetVel,
                threatIsPlayer,
              )
              b.burstLeft--
              b.burstTimer = b.role === 'recon' ? 0.085 : b.role === 'heavy' ? 0.125 : 0.105
            }
          } else if (b.fire <= 0 && canShoot) {
            if (b.role === 'marksman' && !oneHanded && visible && !marksmanSidearm) {
              ai.state = 'telegraph'
              ai.laserTime = ai.laserDuration * (threat.id === 'citadel' ? 0.82 : 1)
              ai.laserTarget.copy(playerCenter)
              if (threatIsPlayer) this.fx.laserWarning(0, pos)
            } else {
              const [minCd, randCd] = b.spec.fireCooldown
              b.fire = ((oneHanded ? minCd + 0.4 : minCd) + this.rand() * randCd) * profile.fireCadenceMult
              ai.burstIndex = 0
              const useShotgunBurst =
                this.settings.enemyCombos &&
                b.role === 'recon' &&
                !oneHanded &&
                !suppressFire &&
                distance < 11.5
              this.fireSoldierShot(
                b,
                suppressFire ? ai.lkp : playerCenter,
                oneHanded,
                suppressFire,
                marksmanSidearm ? 'sidearm' : 'standard',
                tgt.targetVel,
                threatIsPlayer,
              )
              const baseBurst = marksmanSidearm
                ? 3
                : useShotgunBurst
                  ? 2
                  : Math.max(1, b.spec.burst + threat.burstBonus)
              if (!oneHanded && baseBurst > 1 && ai.ammo > 0) {
                b.burstLeft = Math.min(baseBurst - 1, ai.ammo)
                b.burstTimer = useShotgunBurst
                  ? 0.28
                  : b.role === 'recon'
                    ? 0.085
                    : b.role === 'heavy'
                      ? 0.125
                      : 0.105
              }
            }
          }
        }
      }
    } else {
      b.burstLeft = 0
      ai.laserTime = 0
      ai.grenadeWindup = 0
      ai.rocketWindup = 0
    }

    // Update biomechanical locomotion (velocity inertia, decoupled lower/upper yaw, grounded 2-bone leg IK, floor combat & crawl)
    updateLocomotion(b.loc, {
      dt,
      worldTime: this.worldTime,
      pos,
      desiredVelX: move.x,
      desiredVelZ: move.z,
      lookTarget: this._lookTarget,
      hostile: combatPosture,
      sprinting,
      wantCrouch,
      wantPeekLean,
      reloading: ai.reloadTimer > 0,
      reloadProgress: ai.reloadTimer > 0 ? 1 - ai.reloadTimer / Math.max(0.1, ai.reloadDuration) : 0,
      grenadeWindup: ai.grenadeWindup > 0 ? 1 - ai.grenadeWindup / GRENADE_WINDUP_SEC : -1,
      grenadeFollow: ai.grenadeFollow > 0 ? 1 - ai.grenadeFollow / GRENADE_FOLLOW_SEC : -1,
      suppressed: ai.suppression,
      flinchDuck: ai.flinchDuck,
      shootKick: b.shootKick,
      role: b.role,
      phase: b.phase,
      anatomy: a,
    })

    // Sync coverCrouch scalar (meters) to actual grounded IK crouch depth
    ai.coverCrouch = b.loc.crouch * 0.42

    // Drive Rapier character controller with smoothed inertial locomotion velocity + gravity/knockback
    // (For distant open-world bots outside mounted terrain chunks, follow analytical terrain elevation so they never fall through void!)
    const owTerrain = this.sector.openWorld?.terrain
    const dampXZ = 0.84 ** (dt / step)
    let dest: Vec
    if (owTerrain && !owTerrain.hasPhysicsAt(pos.x, pos.z)) {
      b.velocity.y = 0
      const nx = pos.x + (b.loc.velX + b.velocity.x) * dt
      const nz = pos.z + (b.loc.velZ + b.velocity.z) * dt
      b.velocity.x *= dampXZ
      b.velocity.z *= dampXZ
      const ny = this.nav.elevationAt(nx, nz) + 0.99
      dest = this._botDest.set(nx, ny, nz)
    } else {
      b.velocity.y -= this.settings.gravity * dt
      const stepMove = this._botMove.set(b.loc.velX + b.velocity.x, b.velocity.y, b.loc.velZ + b.velocity.z)
      b.velocity.x *= dampXZ
      b.velocity.z *= dampXZ
      this.controller.computeColliderMovement(
        b.collider,
        stepMove.multiplyScalar(dt),
        undefined,
        QUERY_NO_RAGDOLL,
      )
      if (this.controller.computedGrounded()) b.velocity.y = 0
      const mv = this.controller.computedMovement()
      dest = this._botDest.set(pos.x + mv.x, pos.y + mv.y, pos.z + mv.z)
      if (owTerrain && !owTerrain.hasPhysicsAt(dest.x, dest.z)) {
        b.velocity.y = 0
        dest.y = this.nav.elevationAt(dest.x, dest.z) + 0.99
      } else if (owTerrain?.hasPendingBroadphaseSync()) {
        const pendingSurfY = owTerrain.samplePendingColliderY(dest.x, dest.z)
        if (pendingSurfY !== null) {
          const minBotY = pendingSurfY + 0.994
          if (dest.y < minBotY) {
            dest.y = minBotY
            if (b.velocity.y < 0) b.velocity.y = 0
          }
        }
      }
    }
    if (
      !Number.isFinite(dest.x + dest.y + dest.z) ||
      dest.y < this.voidFloorY() ||
      Math.max(Math.abs(dest.x), Math.abs(dest.z)) > this.sector.boundsRadius
    ) {
      b.body.setTranslation(b.home, true)
      this.world.propagateModifiedBodyPositionsToColliders()
      b.previous.copy(b.home)
      this._botPositions[botIndex]?.copy(b.home)
      b.velocity.setScalar(0)
      dest.copy(b.home)
    } else {
      b.body.setNextKinematicTranslation(dest)
    }

    // Visceral knockdown slam thud + dust + landing blood splash the instant a crippled soldier hits the dirt!
    if (b.loc.downedImpact) {
      const botSurf = this.groundSurfaceAt(dest)
      const floorY = Math.max(0.02, dest.y - 0.97)
      this._footPos.set(dest.x, floorY, dest.z)
      this.fx.bodyImpact(this._footPos, new V(0, 1, 0), 4.6, 'heavy', botSurf, b.role === 'heavy', false)
      if (legsLost >= 1 && !b.thermalLegSever) {
        const kFl = this.probeStaticFloor(dest.x, dest.y, dest.z, 2.4)
        this.gore.addPool(kFl ? kFl.point : new V(dest.x, floorY, dest.z), 0.78, kFl?.normal, false, false, {
          surface: kFl?.surface ?? botSurf,
          priority: 1,
        })
      }
    }

    // Synced floor-crawl drag scrape audio, sand dust puffs, and dragged stump blood trail smears!
    if (b.loc.crawlStep) {
      const botSurf = this.groundSurfaceAt(dest)
      const floorY = Math.max(0.02, dest.y - 0.97)
      this._footPos.set(dest.x, floorY, dest.z)
      this.fx.crawlDrag(distance, this._footPos, botSurf, b.role === 'heavy')
      if (legsLost >= 1 && !b.thermalLegSever && b.crawlBleedDrops < 16 && b.loc.speed > 0.08) {
        b.crawlBleedDrops++
        const fwdX = Math.sin(b.loc.legYaw)
        const fwdZ = Math.cos(b.loc.legYaw)
        const backX = dest.x - fwdX * 0.28 + (this.rand() - 0.5) * 0.14
        const backZ = dest.z - fwdZ * 0.28 + (this.rand() - 0.5) * 0.14
        const cFl = this.probeStaticFloor(backX, dest.y, backZ, 2.4)
        this.gore.addPool(
          cFl ? cFl.point : new V(backX, floorY, backZ),
          0.38 + this.rand() * 0.22,
          cFl?.normal,
          false,
          false,
          {
            style: 'smear',
            dir: new V(fwdX, 0, fwdZ),
            surface: cFl?.surface ?? botSurf,
            priority: 0,
            skipSecondary: true,
          },
        )
      }
    }

    // Synced footstep audio & desert sand dust puffs when boots actually plant!
    if (b.loc.footstep && b.loc.speed > 0.45) {
      const botSurf = this.groundSurfaceAt(dest)
      this.fx.soldierFootstep(distance, sprinting, b.role === 'heavy', dest, botSurf)
      if (botSurf === 'sand' && (sprinting || b.role === 'heavy' || b.loc.speed > 2.2)) {
        this._footPos.set(dest.x, Math.max(0, dest.y - 0.99), dest.z)
        this.fx.footDust(this._footPos, sprinting)
      }
    }

    b.poseDirty = true
    this.syncBotPose(b, dest, false)
    return false
  }

  private recordHitIndicator(sourcePos?: Vec, heavy = false) {
    if (!sourcePos) return
    if (this.hitIndicators.length >= 6) this.hitIndicators.shift()
    const max = heavy ? 1.35 : 0.95
    this.hitIndicators.push({ pos: sourcePos.clone(), ttl: max, max, heavy })
  }

  private hurtPlayer(
    rawDmg: number,
    sourcePos?: Vec,
    heavy = false,
    opts?: { thermal?: boolean; rocket?: boolean },
  ) {
    if (this.settings.god || this.redeployActive) return
    const threat = THREAT_PROFILES[this.settings.threatTier]
    const dmg = Math.max(
      1,
      Math.round(rawDmg * this.archetype.damageTakenMult * Math.max(0.1, this.settings.playerDamageMult)),
    )
    // Thermal plasma rounds melt player ballistic armor 45% faster!
    const armorMult = opts?.thermal ? 1.45 : 1
    const armorDmg = Math.min(this.armor, Math.round(dmg * armorMult))
    const absorbedEffective = Math.min(dmg, Math.floor(armorDmg / armorMult))
    this.armor = Math.max(0, this.armor - armorDmg)
    this.health = Math.max(0, this.health - (dmg - absorbedEffective))
    this.damage = opts?.rocket ? 0.62 : heavy ? 0.48 : 0.36
    const delayScale = threat.clotDelayMult
    this.regen = Math.max(this.regen, (heavy || opts?.rocket || opts?.thermal ? 5.0 : 4.2) * delayScale)
    this.clotTimer = Math.max(this.clotTimer, (heavy || opts?.rocket ? 4.3 : 3.5) * delayScale)
    this.triggerJuice(0, opts?.rocket ? 0.78 : heavy ? 0.58 : 0.24)
    this.recordHitIndicator(sourcePos, heavy || !!opts?.rocket)
    this.fx.audio.playerHurt(armorDmg > 0, heavy || !!opts?.rocket, sourcePos)
  }

  private projectiles(worldDt: number) {
    if (!this.shots.length) return
    let write = 0
    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i]
      s.life -= worldDt
      const speed = s.vel.length()
      const dir = speed > 1e-8 ? this._projDir.copy(s.vel).divideScalar(speed) : this._projDir.set(0, 0, -1)
      const len = speed * worldDt
      const pos = s.obj.position
      const hit = this.rayNormal(pos, dir, len, s.owner)
      if (!hit && s.life > 0) {
        const shotTeam: SoldierTeam = s.team ?? 'enemy'
        // Continuous segment-to-eye supersonic near-miss bullet crack & player suppression (hostile enemy fire only!)
        if (s.owner && shotTeam === 'enemy' && !s.whizzed) {
          const ex = this.eye.x - pos.x
          const ey = this.eye.y - pos.y
          const ez = this.eye.z - pos.z
          const tSeg = Math.max(0, Math.min(len, ex * dir.x + ey * dir.y + ez * dir.z))
          const cx = ex - dir.x * tSeg
          const cy = ey - dir.y * tSeg
          const cz = ez - dir.z * tSeg
          const dHead = Math.hypot(cx, cy, cz)
          if (dHead < 2.65) {
            s.whizzed = true
            const closeness = 1 - dHead / 2.65
            this.fx.audio.bulletWhiz(pos, closeness)
            this.suppression = Math.min(1, this.suppression + 0.34 + closeness * 0.42)
            this.shake = Math.max(this.shake, 0.08 + closeness * 0.16)
          }
        }
        pos.addScaledVector(dir, len)
        if (s.obj.userData.hostile) s.obj.lookAt(this._projTrail.copy(pos).add(dir))
        const trailLen = s.owner ? Math.min(3.2, Math.max(0.65, speed * 0.028)) : 0.58
        this._projTrail.copy(pos).addScaledVector(dir, -trailLen)
        const tracerColor = s.deflected
          ? 0x56f4ff
          : !s.owner
            ? 0x51faff
            : shotTeam === 'friendly'
              ? s.kind === 'marksman'
                ? 0x8efaff
                : s.kind === 'thermal'
                  ? 0x3ef0ff
                  : s.kind === 'pellet'
                    ? 0x6ae8ff
                    : 0x48f2ff
              : s.kind === 'marksman'
                ? 0x76f8ff
                : s.kind === 'thermal'
                  ? 0xff761c
                  : s.kind === 'pellet'
                    ? 0xff9a44
                    : 0xffc456
        const tracerWidth = s.deflected
          ? 0.028
          : !s.owner
            ? 0.03
            : s.kind === 'marksman'
              ? 0.026
              : s.kind === 'thermal'
                ? 0.022
                : s.kind === 'pellet'
                  ? 0.013
                  : 0.017
        this.fx.line(pos, this._projTrail, tracerColor, tracerWidth, s.kind === 'marksman' ? 0.14 : 0.075)
        this.shots[write++] = s
        continue
      }
      if (hit) {
        const impactPt = pos.clone().addScaledVector(dir, Math.max(0, hit.timeOfImpact))
        pos.addScaledVector(dir, Math.max(0, hit.timeOfImpact - 0.08))
        if (!s.owner) {
          const directBot = this.bots.find((b) => b.body === hit.collider.parent())
          const frozenHit = this.frozenByColliderHandle.get(hit.collider.handle)
          if (frozenHit) {
            const relY = impactPt.y - frozenHit.corpseGroundY
            const zone: HitZone = relY > 1.48 ? 'head' : relY > 0.9 ? 'vitals' : 'legR'
            const wKind: WeaponImpactKind = s.electric
              ? 'arc'
              : (s.damage ?? 14) >= 20
                ? 'enemy_marksman'
                : 'enemy_rifle'
            this.damageFrozenTarget(frozenHit, zone, impactPt, dir, wKind, { fromPlayer: true })
            if (s.electric) this.fx.audio.arcImpact(pos)
            s.obj.visible = false
            continue
          }
          if (s.electric) {
            this.fx.burst(pos, 0x26dcff, 20, 6)
            // Player Arc Bolt: direct impact fries vitals cleanly; splash convulses & staggers (zero dismemberment!)
            if (directBot && directBot.anatomy.alive && !directBot.ai.extracted) {
              const relY =
                pos.y -
                (directBot.body.translation().y - 0.99 - currentEyeDrop(directBot.loc, directBot.anatomy))
              const zone: HitZone = relY > 1.52 ? 'head' : relY > 1.05 ? 'vitals' : 'legR'
              this.applyAnatomicalHit(directBot, zone, pos, dir, dir.clone().negate(), new V(0, 0.25, 0.16), {
                limbDamage: 42,
                limbDismember: 'none',
                headTrauma: 'intact',
                chestRupture: false,
                armorPen: 1.3,
                stagger: 0.72,
                impulse: 6.5,
                gorePower: 1.1,
                gibScale: 0,
                exitSplatter: false,
                electric: true,
                source: 'arc',
                weaponKind: 'arc',
              })
            } else if (!directBot) {
              this.applyEnvironmentImpact(impactPt, vec(hit.normal), dir, hit.collider, 'arc', {
                power: 1.2,
                playAudio: false,
              })
            }
            this.strikeArea(pos, 3.2, 8.5, {
              cone: false,
              lethalClose: false,
              headTrauma: 'intact',
              limbDismember: 'none',
              chestRupture: false,
              armorPen: 1.2,
              gibScale: 0,
              electric: true,
              source: 'arc',
              color: 0x3cf4ff,
              stagger: 0.65,
              weaponKind: 'arc',
            })
            this.fx.audio.arcImpact(pos)
          } else if (directBot && directBot.anatomy.alive && !directBot.ai.extracted) {
            // Deflected enemy rifle/marksman bullet: crisp single-target ballistic impact, no AOE dismemberment!
            const relY =
              pos.y -
              (directBot.body.translation().y - 0.99 - currentEyeDrop(directBot.loc, directBot.anatomy))
            const zone: HitZone = relY > 1.52 ? 'head' : relY > 1.05 ? 'vitals' : 'legR'
            const isSniper = (s.damage ?? 14) >= 20
            this.applyAnatomicalHit(directBot, zone, pos, dir, dir.clone().negate(), new V(0, 0.25, 0.16), {
              limbDamage: isSniper ? 48 : 34,
              limbDismember: 'none',
              headTrauma: 'intact',
              chestRupture: false,
              armorPen: isSniper ? 1.4 : 0.9,
              stagger: isSniper ? 0.45 : 0.26,
              impulse: isSniper ? 5.2 : 2.4,
              gorePower: isSniper ? 1.1 : 0.85,
              gibScale: isSniper ? 0.32 : 0.18,
              exitSplatter: isSniper,
              weaponKind: isSniper ? 'enemy_marksman' : 'enemy_rifle',
            })
          } else if (!directBot) {
            const isSniper = (s.damage ?? 14) >= 20
            this.applyEnvironmentImpact(
              impactPt,
              vec(hit.normal),
              dir,
              hit.collider,
              isSniper ? 'enemy_marksman' : 'enemy_rifle',
              { power: isSniper ? 1.1 : 0.8 },
            )
          }
          s.obj.visible = false
          continue
        } else if (hit.collider === this.capsule) {
          const shotTeam: SoldierTeam = s.team ?? 'enemy'
          if (shotTeam === 'friendly') {
            // Friendly AI fire passes safely past the Operator without causing damage!
            pos.addScaledVector(dir, Math.max(0.85, len))
            if (s.life > 0) this.shots[write++] = s
            else s.obj.visible = false
            continue
          }
          this.fx.burst(pos, 0xff4416, 18, 5)
          const block = this.guarding && dir.dot(this.forward) < -0.18
          if (block) {
            // Solaris Lightsaber reflects ALL incoming rounds (including hyper-velocity sniper bolts!) right back along your crosshair!
            if (this.weaponId === 'saber') {
              const reflectDir = this.aimDirection()
              const heavyBolt = s.kind === 'marksman' || (s.damage ?? 14) >= 22
              const perfect = this.saberGuardTime <= 0.24 || this.bulletTime
              s.owner = undefined
              s.team = 'friendly'
              s.deflected = true
              s.vel.copy(reflectDir).multiplyScalar(perfect ? 84 : 68)
              s.life = 2.6
              s.obj.lookAt(this._projTrail.copy(pos).add(reflectDir))
              this.fx.saberDeflect(pos, reflectDir, heavyBolt, perfect)
              this.saberDeflections++
              if (perfect) this.saberPerfectDeflects++
              this.saberParryKick = 1
              this.saberParrySide = -this.saberParrySide
              this.saberFlare = 1
              this.focus = Math.min(this.archetype.btMaxFocus, this.focus + (perfect ? 16 : 10))
              this.triggerJuice(perfect ? 0.028 : 0.018, perfect ? 0.42 : 0.28)
              this.say(perfect ? 'SABER PERFECT DEFLECT' : 'SABER DEFLECTED', 0.6)
              if (AI_PROFILES[this.settings.aiLevel].guardAdapt) {
                const rad = this.squad.recordPlayerDeflect(this.worldTime)
                if (rad) this.fx.radioChirp(rad)
              }
              this.shots[write++] = s
              continue
            }
            // Phantom Katana reflects deflected bolts right back!
            this.fx.audio.bladeDeflect(pos, true)
            s.owner = undefined
            s.team = 'friendly'
            s.vel.copy(this.forward).multiplyScalar(56)
            s.life = 2.2
            s.obj.lookAt(this._projTrail.copy(pos).add(this.forward))
            this.say('DEFLECTED', 0.45)
            if (AI_PROFILES[this.settings.aiLevel].guardAdapt) {
              const rad = this.squad.recordPlayerDeflect(this.worldTime)
              if (rad) this.fx.radioChirp(rad)
            }
            this.shots[write++] = s
            continue
          }
          const isHeavyHit = s.kind === 'marksman' || (s.damage ?? 14) >= 24
          this.hurtPlayer(s.damage ?? 14, s.sourcePos ?? pos, isHeavyHit, {
            thermal: s.kind === 'thermal',
          })
          s.obj.visible = false
          continue
        } else {
          // Check if AI round struck a frozen ice statue (frozen allies act as solid destructible cover!)
          const frozenHit = this.frozenByColliderHandle.get(hit.collider.handle)
          if (frozenHit) {
            const isSniper = (s.damage ?? 14) >= 20
            const relY = impactPt.y - frozenHit.corpseGroundY
            const zone: HitZone = relY > 1.48 ? 'head' : relY > 0.9 ? 'vitals' : 'legR'
            this.damageFrozenTarget(
              frozenHit,
              zone,
              impactPt,
              dir,
              isSniper ? 'enemy_marksman' : 'enemy_rifle',
              { fromPlayer: false },
            )
            s.obj.visible = false
            continue
          }
          // AI-vs-AI faction ballistics: opposing teams deal real anatomical damage, armor wear & vital kills!
          const shotTeam: SoldierTeam = s.team ?? 'enemy'
          const hitBot = this.bots.find((b) => b.body === hit.collider.parent())
          if (hitBot && hitBot.team !== shotTeam && hitBot.anatomy.alive && !hitBot.ai.extracted) {
            const hitPos = vec(hitBot.body.translation())
            this.syncBotPose(hitBot, hitPos, true)
            const relY = impactPt.y - (hitPos.y - 0.99 - currentEyeDrop(hitBot.loc, hitBot.anatomy))
            const isSniper = s.kind === 'marksman' || (s.damage ?? 14) >= 24
            const isThermal = s.kind === 'thermal'
            const isPellet = s.kind === 'pellet'
            // Calibrated AI-vs-AI vital placement: marksmen & accurate upper-chest bursts genuinely drop Super Soldiers
            // while still showing armor plate cracks, staggers, and intense back-and-forth firefights!
            let zone: HitZone
            if (relY > 1.54) zone = 'head'
            else if (relY > 1.12) {
              const vitalChance = isSniper ? 0.72 : isPellet ? 0.22 : shotTeam === 'friendly' ? 0.34 : 0.28
              zone = this.rand() < vitalChance ? 'vitals' : 'torso'
            } else if (relY > 0.88) {
              zone = this.rand() < 0.5 ? 'torso' : this.rand() < 0.5 ? 'armR' : 'armL'
            } else {
              zone = this.rand() < 0.5 ? 'legR' : 'legL'
            }
            this.applyAnatomicalHit(hitBot, zone, impactPt, dir, dir.clone().negate(), new V(0, 0.24, 0.14), {
              limbDamage: isSniper ? 52 : isPellet ? 16 : 26,
              limbDismember: 'none',
              headTrauma: 'intact',
              chestRupture: false,
              armorPen: isSniper ? 1.35 : isThermal ? 0.9 : 0.88,
              helmetDamage: isSniper ? 65 : 26,
              torsoDamage: isSniper ? 42 : 20,
              plateDamage: isSniper ? 65 : isPellet ? 14 : 32,
              armorMelt: isThermal ? 28 : undefined,
              thermal: isThermal,
              stagger: isSniper ? 0.42 : isPellet ? 0.16 : 0.24,
              impulse: isSniper ? 4.8 : isPellet ? 1.2 : 2.1,
              gorePower: isSniper ? 1.05 : isPellet ? 0.5 : 0.78,
              gibScale: isSniper ? 0.25 : 0.1,
              exitSplatter: isSniper,
              weaponKind: isSniper ? 'enemy_marksman' : isThermal ? 'x4' : 'enemy_rifle',
              fromPlayer: false,
              attackerTeam: shotTeam,
              aiDamage: s.damage ?? 14,
            })
            this.applyNearMissSuppression(pos, dir, len + 2.5, isSniper ? 1.1 : 0.6, hitBot, shotTeam)
            s.obj.visible = false
            continue
          } else if (!hitBot) {
            const isSniper = (s.damage ?? 14) >= 20
            const body = hit.collider.parent()
            if (body?.isDynamic()) {
              body.applyImpulseAtPoint(dir.clone().multiplyScalar(isSniper ? 28 : 14), impactPt, true)
            }
            this.applyEnvironmentImpact(
              impactPt,
              vec(hit.normal),
              dir,
              hit.collider,
              isSniper ? 'enemy_marksman' : 'enemy_rifle',
              { power: isSniper ? 1.05 : 0.75, attackerTeam: shotTeam },
            )
            this.applyNearMissSuppression(
              pos,
              dir,
              hit.timeOfImpact + 1.2,
              isSniper ? 0.95 : 0.45,
              undefined,
              shotTeam,
            )
          }
        }
      }
      s.obj.visible = false
    }
    this.shots.length = write
  }

  tick() {
    this.time += step

    // Update Bullet Time focus pool and dual time-scales
    const arch = this.archetype
    if (this.bulletTime) {
      this.focus = Math.max(0, this.focus - arch.btDrainRate * Math.max(0, this.settings.btDrainMult) * step)
      if (this.focus <= 0) this.toggleBulletTime(false)
    } else {
      this.focus = Math.min(
        arch.btMaxFocus,
        this.focus + arch.btRechargeRate * Math.max(0.1, this.settings.btRechargeMult) * step,
      )
    }

    const blendTarget = this.bulletTime ? 1 : 0
    const blendRate = this.bulletTime ? 9.5 : 7.5
    this.bulletTimeBlend += (blendTarget - this.bulletTimeBlend) * Math.min(1, step * blendRate)
    if (Math.abs(this.bulletTimeBlend - blendTarget) < 0.004) this.bulletTimeBlend = blendTarget

    const targetWorld = T.MathUtils.clamp(
      this.settings.bulletTimeScale * (arch.btWorldScale / 0.22),
      0.08,
      0.75,
    )
    this.worldScale = T.MathUtils.lerp(1, targetWorld, this.bulletTimeBlend)
    this.playerScale = T.MathUtils.lerp(1, arch.btPlayerScale, this.bulletTimeBlend)

    this.hitstop = Math.max(0, this.hitstop - step)
    this.shake *= 0.78
    if (this.shake < 0.004) this.shake = 0
    this.suppression = Math.max(0, this.suppression - step * 1.15)
    this.blastFlash = Math.max(0, this.blastFlash - step * 3.8)
    if (this.lensBlood > 0) {
      this.lensBlood = Math.max(0, this.lensBlood - step * 0.26)
      this.lensBloodSlide = Math.min(1.5, this.lensBloodSlide + step * 0.32)
      if (this.lensBlood === 0) this.lensBloodSlide = 0
    }
    if (this.bladeBlood > 0) {
      const shedRate = this.swing > 0.25 ? 0.52 : 0.075
      this.bladeBlood = Math.max(0, this.bladeBlood - step * shedRate)
    }
    this.lensDust = Math.max(0, this.lensDust - step * 0.34)
    // Critically damped landing compression spring (dip down -> crisp settle back to 0)
    if (this.landingDip > 0.0005 || Math.abs(this.landingVel) > 0.0005) {
      const springAccel = -140 * this.landingDip - 20 * this.landingVel
      this.landingVel += springAccel * step
      this.landingDip = Math.max(0, this.landingDip + this.landingVel * step)
      if (this.landingDip < 0.0005 && Math.abs(this.landingVel) < 0.01) {
        this.landingDip = this.landingVel = 0
      }
    }
    for (let i = this.hitIndicators.length - 1; i >= 0; i--) {
      this.hitIndicators[i].ttl -= step
      if (this.hitIndicators[i].ttl <= 0) this.hitIndicators.splice(i, 1)
    }

    const hitstopScale = this.hitstop > 0 ? 0.08 : 1
    const worldDt = step * this.worldScale * hitstopScale
    const playerDt = step * this.playerScale
    this.worldTime += worldDt

    this.world.timestep = worldDt
    this.world.gravity.y = -this.settings.gravity
    this.fx.audio.volume = this.settings.volume
    this.fx.audio.pitchScale = T.MathUtils.lerp(1, 0.56, this.bulletTimeBlend)

    this._tickCount++
    this.previous.copy(this.player.translation())
    this._tickPlayerPos.copy(this.previous)
    for (const p of this.props) {
      if (p.destroyed || p.streamDisabled) continue
      if (p.sleepSynced && p.body.isSleeping()) continue
      p.sleepSynced = false
      p.previous.copy(p.body.translation())
    }

    // Keyboard look stays crisp in real time even during Bullet Time
    this.yaw += (+this.keys.has('ArrowLeft') - +this.keys.has('ArrowRight')) * step * 1.92
    this.pitch = T.MathUtils.clamp(
      this.pitch + (+this.keys.has('ArrowUp') - +this.keys.has('ArrowDown')) * step * 1.25,
      -1.47,
      1.47,
    )

    this.attack -= playerDt
    this.pumpTimer = Math.max(0, this.pumpTimer - playerDt)
    this.switchTime -= step
    this.ammoSwitchTime = Math.max(0, this.ammoSwitchTime - step)
    this.cooldown -= playerDt
    this.notice -= step
    this.kick *= 0.75 ** (playerDt / step)
    this.hit -= step
    this.hitCalloutTimer -= step
    this.swing -= playerDt
    this.grenadeThrowAnim = Math.max(0, this.grenadeThrowAnim - playerDt)
    this.grenadeCooldown = Math.max(0, this.grenadeCooldown - playerDt)
    this.damage -= step
    this.regen -= step
    this.clotTimer -= step

    // Super Soldier player regen: shield recharges + non-lethal flesh wounds clot & stabilize!
    if (this.regen <= 0) this.armor = Math.min(arch.maxArmor, this.armor + step * 12)
    if (this.clotTimer <= 0 && this.health > 0 && this.health < 100) {
      this.health = Math.min(100, this.health + step * arch.clotRate)
    }

    const curWeapon = this.weaponId
    const weaponSuppressed = this.speeder.isRiding || this.redeployActive
    this.aiming =
      !weaponSuppressed &&
      (isFirearmKit(this.kit) || curWeapon === 'airstrike' || curWeapon === 'novastrike') &&
      this.keys.has('AltFire') &&
      this.reload <= 0 &&
      !this.held &&
      !this.grenadePrime
    if (this.aiming !== this.prevAiming) {
      if (!weaponSuppressed && this.switchTime <= 0 && this.reload <= 0) this.fx.audio.adsToggle(this.aiming)
      this.prevAiming = this.aiming
    }
    this.guarding =
      !weaponSuppressed &&
      (curWeapon === 'saber' || curWeapon === 'katana') &&
      this.keys.has('AltFire') &&
      this.swing <= 0 &&
      !this.grenadePrime

    // Solaris Lightsaber SmoothSwing kinematics, blade deploy/retract, guard tension & combo decay
    const saberLive = !weaponSuppressed && curWeapon === 'saber' && !this.held
    if (saberLive) {
      this.saberDeploy = Math.min(1, this.saberDeploy + step * 5.6)
    } else {
      this.saberDeploy = Math.max(0, this.saberDeploy - step * 8.5)
    }
    if (this.saberStepTimer > 0) {
      this.saberStepTimer = Math.max(0, this.saberStepTimer - playerDt)
      if (this.saberStepTimer <= 0) this.saberStep = 0
    }
    if (this.saberFlourishTime > 0) {
      if (!saberLive || this.guarding || this.swing > 0) this.saberFlourishTime = 0
      else this.saberFlourishTime = Math.max(0, this.saberFlourishTime - playerDt)
    }
    this.saberFlare = Math.max(0, this.saberFlare - step * 2.4)
    this.saberParryKick = Math.max(0, this.saberParryKick - step * 6.8)

    const saberGuarding = saberLive && this.guarding
    if (saberGuarding) {
      this.saberGuardTime += step
    } else {
      this.saberGuardTime = 0
    }
    if (saberGuarding !== this.prevSaberGuarding) {
      if (saberLive && this.switchTime <= 0.05) {
        this.fx.saberGuard(saberGuarding)
        if (saberGuarding) this.saberFlare = Math.max(this.saberFlare, 0.52)
      }
      this.prevSaberGuarding = saberGuarding
    }

    if (!this.audioLookInit) {
      this.prevAudioYaw = this.yaw
      this.prevAudioPitch = this.pitch
      this.audioLookInit = true
    }
    const rawYawAudio = this.yaw - this.prevAudioYaw
    const TAU = Math.PI * 2
    const dYawAudio = !Number.isFinite(rawYawAudio)
      ? 0
      : rawYawAudio > Math.PI || rawYawAudio < -Math.PI
        ? ((((rawYawAudio + Math.PI) % TAU) + TAU) % TAU) - Math.PI
        : rawYawAudio
    const rawPitchAudio = this.pitch - this.prevAudioPitch
    const dPitchAudio = Number.isFinite(rawPitchAudio) ? rawPitchAudio : 0
    this.prevAudioYaw = this.yaw
    this.prevAudioPitch = this.pitch
    const lookRate = Math.hypot(dYawAudio / step, dPitchAudio / step)
    const signedTurn = T.MathUtils.clamp(-dYawAudio / (step * 2.4), -1, 1)
    const flourishVel = this.saberFlourishTime > 0 ? 4.4 : 0
    const targetAngVel = (saberLive ? Math.max(lookRate, flourishVel) : 0) * (signedTurn < 0 ? -1 : 1)
    this.saberAngularVel += (targetAngVel - this.saberAngularVel) * Math.min(1, step * 14)
    const targetPan =
      this.swing > 0
        ? this.saberPanBias * 0.92
        : this.saberFlourishTime > 0
          ? Math.sin(this.saberFlourishTime * 16) * 0.72
          : signedTurn * 0.65
    this.saberPanBias += (targetPan - this.saberPanBias) * Math.min(1, step * 10)

    if (!this.redeployActive && !this.speeder.isRiding) {
      this.updateCrouch(playerDt, this._tickPlayerPos)
    }
    this.look(this._tickPlayerPos)
    const isMeleeKit = isMeleeWeapon(curWeapon)
    const finishingRush =
      !this.redeployActive &&
      !this.speeder.isRiding &&
      isMeleeKit &&
      !this.held &&
      this.dashTime > 0 &&
      this.dashTime <= playerDt + 1e-6

    let respawned = false
    if (this.redeployActive) {
      this.stepOrbitalRedeploy(step)
      this._tickPlayerPos.copy(this.player.translation())
      this.look(this._tickPlayerPos)
    } else if (this.speeder.isRiding) {
      this.stepSpeeder(playerDt)
      this._tickPlayerPos.copy(this.player.translation())
      this.look(this._tickPlayerPos)
      this.updateSlingPrime(playerDt)
    } else {
      if (this.speeder.isActive) {
        this.stepSpeeder(worldDt)
      }
      respawned = this.move(playerDt, this._tickPlayerPos)
      if (respawned) {
        this._tickPlayerPos.copy(this.player.translation())
        this.look(this._tickPlayerPos)
      } else if (!finishingRush) {
        this.combat(playerDt)
      }
      // Update live player grenade cooking & 3D trajectory arc preview + [X] Drop & [Hold Z] Orbital Sling previews
      this.updateGrenadePrime(worldDt)
      this.updateReinforcePrime(playerDt)
      this.updateSlingPrime(playerDt)
    }
    if (this.playerDropPod.phase === 'post_land') {
      this.playerDropPod.updatePostLand(worldDt, this.time, this.fx)
    }

    // Animate active [Z] Tactical Squad Order 3D beacon
    if (this.squadOrderRoot.visible) {
      this.squadOrderRing.rotation.z = this.time * 1.4
      const pulse = 0.65 + 0.35 * Math.sin(this.time * 5.2)
      const ordCol = this.squadOrderMode === 'hold' ? 0xffe066 : 0x4cf4ff
      this.squadOrderRingMat.color.setHex(ordCol).multiplyScalar(2.2)
      this.squadOrderRingMat.opacity = 0.55 + 0.32 * pulse
      this.squadOrderShaftMat.color.setHex(ordCol).multiplyScalar(1.9)
      this.squadOrderShaftMat.opacity = 0.16 + 0.14 * pulse
    }

    // Update nearby interactive terminal prompt & active Mission state machine
    this.nearbyTerminal = this.findNearbyTerminal(this._tickPlayerPos)
    const isNovaDesignator = curWeapon === 'novastrike'
    const designatorEquipped =
      !this.speeder.isRiding &&
      !this.redeployActive &&
      (curWeapon === 'airstrike' || isNovaDesignator) &&
      !this.held &&
      !this.grenadePrime
    const designatorAim = designatorEquipped && this.airstrike.canCall ? this.resolveDesignatorPoint() : null
    const designatorJammed = !!designatorAim && !!this.sector.isAirspaceJammed?.(designatorAim)
    const previewZoneMatch = this.resolveAirstrikeBaseZone(designatorAim)
    this.airstrike.updatePreview(
      designatorEquipped,
      this.eye,
      this.camera.quaternion,
      designatorAim,
      this._tickPlayerPos,
      previewZoneMatch.zone,
      previewZoneMatch.cratered,
      this.time,
      this.aiming,
      isNovaDesignator ? 'nova' : 'jdam',
      this.resolvedNovaDelivery(true),
      designatorJammed,
    )
    const activeSmokePts = this.sector.getRuinSmokePoints
      ? this.sector.getRuinSmokePoints()
      : this.sector.isBaseCratered?.()
        ? this.sector.ruinSmokePoints
        : undefined
    this.airstrike.update(
      worldDt,
      step,
      this.fx,
      (ev) => this.applyAirstrikeImpact(ev),
      () => this.executeBaseCratering(this.airstrike.activeOrdnance),
      activeSmokePts && activeSmokePts.length > 0 ? activeSmokePts : undefined,
      this.sector.getCraterStyle?.() ?? 'none',
    )
    this.reinforcements.update(worldDt, step, this.fx, this.nav, {
      onPodImpact: (ev) => this.handlePodImpact(ev),
      onPodDeploy: (ev) => this.handlePodDeploy(ev),
      onQrfDeploy: (ev) => this.handleQrfDeploy(ev),
      isCoverZoneOccupied: (x, z, r) => this.isDropCoverZoneOccupied(x, z, r),
    })
    this.destruction.update(worldDt)
    this.sector.openWorld?.terrain.updateHeat(worldDt)

    if (this._pendingEnemyReinforcementPrune) {
      this._pendingEnemyReinforcementPrune = false
      for (let i = this.bots.length - 1; i >= 0; i--) {
        const b = this.bots[i]
        if (b.isReinforcement && !b.anatomy.alive && b.corpseCleared) {
          // Preserve the player's 4.6s HUD Ballistics readout: never remove the active
          // `lastHit` bot while its report is still on screen (`removeBot` would wipe it)!
          if (this.isActiveLastHitBot(b)) {
            this._pendingEnemyReinforcementPrune = true
            continue
          }
          this.removeBotAt(i)
        }
      }
    }

    this.refreshBotPositions(0)
    if (this.sector.openWorld) {
      this.tickOpenWorld(worldDt, this._tickPlayerPos)
    }
    if (this.sector.stronghold) {
      this.updateStrongholdTurrets(worldDt)
    }
    if (this.territory.active) {
      const tRes = this.territory.update(
        step,
        worldDt,
        this._tickPlayerPos,
        this.eye,
        this.settings.hostile,
        this.buildMissionBotViews(true),
        this.sector,
        (f, t) => this.hasVisualLos(f, t),
        {
          qrfEnabled: this.settings.enemyReinforcements !== 'off',
          counterRaidsEnabled: this.isOpenWorldSandbox ? false : this.settings.counterRaids,
          threatTier: this.settings.threatTier,
          activeGunshipCount: this.reinforcements.activeGunshipCount,
          inboundGunshipCount: this.reinforcements.inboundGunshipCount,
          getDehydratedEnemyCount: this.sector.openWorld ? this.getDehydratedBaseEnemyCount : undefined,
          allowFriendlyAutoCapture: this.isOpenWorldSandbox,
          isBaseStarved: this.sector.openWorld
            ? (bid) => this.sector.openWorld!.director.getBaseStarvedRemaining(bid) > 0
            : undefined,
          stealthDetectMult: this.settings.stealthDetectMult,
        },
      )
      if (this.isOpenWorldSandbox && tRes.theaterCompletedNow) {
        this.territory.dismissedDebrief = true
        this.say('REDROCK EXPANSE SECURED  /  100% AEGIS CONTROL · SANDBOX REMAINS LIVE!', 3.6)
      }
      if (this.isOpenWorldSandbox && (tRes.capturedBaseId || tRes.destroyedBaseId || tRes.raidLostBaseId)) {
        this.scheduleOpenWorldAutoSave()
      }
      if (tRes.spottedNew) this.fx.audio.uiCue('spotted')
      if (tRes.alarmTriggered) this.fx.audio.uiCue('alarm')
      if (tRes.uplinkTick) this.fx.audio.uiCue('uplinkTick')
      for (const bid of tRes.spawnReservesBaseIds) this.spawnTerritoryBaseReserves(bid)
      if (tRes.spawnCounterAttackBaseId) {
        const caCount =
          this.isOpenWorldSandbox &&
          (this.sector.stronghold?.isBaseCloneFabOnline(tRes.spawnCounterAttackBaseId) ?? true)
            ? 5
            : this.isOpenWorldSandbox
              ? 3
              : 4
        this.dispatchTerritoryQrf(tRes.spawnCounterAttackBaseId, caCount, false)
      }
      if (tRes.capturedBaseId) {
        this.pendingBaseGarrisonRoles.delete(tRes.capturedBaseId)
        this.spawnTerritoryBaseGarrison(tRes.capturedBaseId)
        this.fx.audio.uiCue('objectiveDone')
      }
      if (tRes.destroyedBaseId) {
        this.pendingBaseGarrisonRoles.delete(tRes.destroyedBaseId)
        this.fx.audio.uiCue('objectiveDone')
      }
      if (tRes.raidDispatchBaseId) {
        this.dispatchTerritoryRaid(tRes.raidDispatchBaseId)
      }
      if (tRes.raidRepelledBaseId) {
        this.fx.audio.uiCue('objectiveDone')
        this.fx.radioChirp('contact')
      }
      if (tRes.raidLostBaseId) {
        this.pendingBaseGarrisonRoles.delete(tRes.raidLostBaseId)
        this.fx.audio.uiCue('missionFailed')
        this.fx.radioChirp('manDown')
      }
      if (tRes.qrfCallIntercepted) {
        this.reinforcements.clearQrfPrepBeacon()
        this.fx.audio.uiCue('qrfIntercepted')
      } else if (tRes.qrfCallAborted) {
        this.reinforcements.clearQrfPrepBeacon()
      }
      if (tRes.qrfCallStartedBotIdx >= 0) {
        const callerBot = this.bots[this.territory.qrfCallerBotIdx]
        if (callerBot) {
          this.reinforcements.updateQrfPrepBeacon(vec(callerBot.body.translation()), 0)
          this.fx.radioChirp('contact')
        }
      } else if (this.territory.qrfCallerBotIdx >= 0) {
        const callerBot = this.bots[this.territory.qrfCallerBotIdx]
        if (callerBot && callerBot.anatomy.alive) {
          const progress = 1 - this.territory.qrfCallRemaining / QRF_CALL_DURATION_SEC
          this.reinforcements.updateQrfPrepBeacon(vec(callerBot.body.translation()), progress)
        }
      }
      if (tRes.spawnDynamicQrfBaseId) {
        this.reinforcements.clearQrfPrepBeacon()
        if (tRes.qrfFlareOrigin) {
          this.reinforcements.launchQrfFlare(tRes.qrfFlareOrigin, this.fx)
        }
        this.dispatchTerritoryQrf(tRes.spawnDynamicQrfBaseId, tRes.qrfCount, tRes.qrfDualWave)
      }
      if (tRes.theaterCompletedNow) {
        this.fx.audio.uiCue('missionComplete')
      }
      if (tRes.banner) this.say(tRes.banner, 3.0)
    } else if (this.isMissionMode) {
      const mRes = this.mission.update(
        step,
        worldDt,
        this._tickPlayerPos,
        this.eye,
        this.settings.hostile,
        this.buildMissionBotViews(true),
        this.sector,
        (f, t) => this.hasVisualLos(f, t),
        {
          enabled: this.settings.enemyReinforcements !== 'off',
          threatTier: this.settings.threatTier,
          gunshipActive: this.reinforcements.hasActiveGunship,
          activeGunshipCount: this.reinforcements.activeGunshipCount,
          inboundGunshipCount: this.reinforcements.inboundGunshipCount,
          qrfBlocked: !!this.sector.isQrfBlocked?.(),
          stealthDetectMult: this.settings.stealthDetectMult,
        },
      )
      if (mRes.spottedNew) this.fx.audio.uiCue('spotted')
      if (mRes.alarmTriggered) this.fx.audio.uiCue('alarm')
      if (mRes.uplinkTick) this.fx.audio.uiCue('uplinkTick')
      if (mRes.spawnReserves) {
        this.spawnStrongholdReserves()
      }
      if (mRes.spawnQrf || mRes.spawnCounterAttackQrf) {
        const preQrfLen = this.bots.length
        this.spawnMissionQrf()
        this.refreshBotPositions(preQrfLen)
      }
      if (mRes.baseCaptured) {
        this.spawnFriendlyCaptureGarrison()
      }
      if (mRes.baseLostNow) {
        this.reinforcements.clearQrfPrepBeacon()
        this.fx.audio.uiCue('objectiveDone')
        this.fx.radioChirp('manDown')
      }
      if (mRes.qrfCallIntercepted) {
        this.reinforcements.clearQrfPrepBeacon()
        this.fx.audio.uiCue('qrfIntercepted')
      } else if (mRes.qrfCallAborted) {
        this.reinforcements.clearQrfPrepBeacon()
      }
      if (mRes.qrfCallStartedBotIdx >= 0) {
        const callerIdx = this.mission.qrfCallerBotIdx
        const callerBot = callerIdx >= 0 ? this.bots[callerIdx] : undefined
        if (callerBot) {
          this.reinforcements.updateQrfPrepBeacon(vec(callerBot.body.translation()), 0)
          this.fx.radioChirp('contact')
        }
      } else if (this.mission.qrfCallerBotIdx >= 0) {
        const callerBot = this.bots[this.mission.qrfCallerBotIdx]
        if (callerBot && callerBot.anatomy.alive) {
          const progress = 1 - this.mission.qrfCallRemaining / QRF_CALL_DURATION_SEC
          this.reinforcements.updateQrfPrepBeacon(vec(callerBot.body.translation()), progress)
        }
      }
      if (mRes.spawnDynamicQrf) {
        this.reinforcements.clearQrfPrepBeacon()
        if (mRes.qrfFlareOrigin) {
          this.reinforcements.launchQrfFlare(mRes.qrfFlareOrigin, this.fx)
        }
        const wavePool: SoldierRole[] = ['rifleman', 'heavy', 'grenadier', 'medic', 'recon', 'rifleman']
        if (mRes.qrfDualWave) {
          const perShip = mRes.qrfCount ?? 4
          const rolesA = wavePool.slice(0, perShip)
          const rolesB = ['recon', 'heavy', 'rifleman', 'medic', 'grenadier', 'rifleman'].slice(
            0,
            perShip,
          ) as SoldierRole[]
          this.callEnemyQrf({
            roles: rolesA,
            reason: 'HEAVY SYNDICATE QRF  /  TWIN GUNSHIPS INBOUND TO REPEL ASSAULT',
          })
          this.callEnemyQrf({
            roles: rolesB,
            reason: 'HEAVY SYNDICATE QRF  /  TWIN GUNSHIPS INBOUND TO REPEL ASSAULT',
          })
        } else if (mRes.qrfCount) {
          this.callEnemyQrf({
            roles: wavePool.slice(0, Math.max(2, Math.min(6, mRes.qrfCount))),
            reason: 'HOSTILE QRF GUNSHIP INBOUND  /  STRONGHOLD REINFORCEMENTS',
          })
        } else {
          this.callEnemyQrf({
            reason: 'HOSTILE QRF GUNSHIP INBOUND  /  BASE REINFORCEMENTS',
          })
        }
      }
      if (mRes.vipBreakout) {
        this.deployBreakoutSmoke()
        this.fx.audio.uiCue('vipBreakout')
        this.fx.radioChirp('flank')
      }
      if (mRes.vipEvacStarted) {
        this.fx.audio.uiCue('vipBreakout')
        this.fx.radioChirp('contact')
      }
      if (mRes.vipEvacTick) this.fx.audio.uiCue('vipEvacTick')
      if (mRes.vipEscaped) {
        this.extractHvtBot()
        this.fx.audio.uiCue('missionFailed')
      }
      if (mRes.uploadCompleted || mRes.exfilUnlocked) this.fx.audio.uiCue('objectiveDone')
      if (mRes.missionCompleted) this.fx.audio.uiCue('missionComplete')
      if (mRes.banner) this.say(mRes.banner, 2.8)
    } else if (this.settings.hostile && this.settings.enemyReinforcements === 'all' && worldDt > 0) {
      // Optional Sandbox automatic Enemy QRF waves (pre-launch intercept window -> sky flare commits QRF!)
      if (this.sandboxQrfCooldown > 0)
        this.sandboxQrfCooldown = Math.max(0, this.sandboxQrfCooldown - worldDt)
      if (this.sandboxQrfCallerIdx >= 0) {
        const caller = this.bots[this.sandboxQrfCallerIdx]
        if (!caller || !caller.anatomy.alive || caller.team !== 'enemy') {
          this.sandboxQrfCallerIdx = -1
          this.sandboxQrfCallRemaining = 0
          this.sandboxQrfCooldown = 14
          this.reinforcements.clearQrfPrepBeacon()
          this.fx.audio.uiCue('qrfIntercepted')
          this.say('QRF CALL INTERCEPTED  /  GUNSHIP ABORTED', 2.0)
        } else {
          this.sandboxQrfCallRemaining = Math.max(0, this.sandboxQrfCallRemaining - worldDt)
          caller.ai.qrfCallTimer = this.sandboxQrfCallRemaining
          if (this.sandboxQrfCallRemaining <= 0) {
            const flareOrigin = vec(caller.body.translation())
            caller.ai.qrfCallTimer = 0
            this.sandboxQrfCallerIdx = -1
            this.sandboxQrfCooldown = 24
            this.reinforcements.launchQrfFlare(flareOrigin, this.fx)
            this.callEnemyQrf({ reason: 'QRF FLARE UP  /  HOSTILE GUNSHIP INBOUND' })
          } else {
            const progress = 1 - this.sandboxQrfCallRemaining / QRF_CALL_DURATION_SEC
            this.reinforcements.updateQrfPrepBeacon(vec(caller.body.translation()), progress)
          }
        }
      } else if (this.sandboxQrfCooldown <= 0 && !this.reinforcements.hasActiveGunship) {
        const aliveEnemies = this.activeEnemyCount()
        if (aliveEnemies >= 1 && aliveEnemies <= 3) {
          const idx = this.bots.findIndex((b) => b.team === 'enemy' && b.anatomy.alive && !b.ai.extracted)
          if (idx >= 0) {
            const caller = this.bots[idx]
            this.sandboxQrfCallerIdx = idx
            this.sandboxQrfCallRemaining = QRF_CALL_DURATION_SEC
            caller.ai.qrfCallTimer = QRF_CALL_DURATION_SEC
            caller.ai.qrfCallDuration = QRF_CALL_DURATION_SEC
            this.reinforcements.updateQrfPrepBeacon(vec(caller.body.translation()), 0)
            this.fx.radioChirp('contact')
            this.say('ENEMY CALLING QRF  /  ELIMINATE CALLER BEFORE FLARE LAUNCH', 2.4)
          }
        }
      }
    } else if (this.sandboxQrfCallerIdx >= 0) {
      const caller = this.bots[this.sandboxQrfCallerIdx]
      if (caller) caller.ai.qrfCallTimer = 0
      this.sandboxQrfCallerIdx = -1
      this.sandboxQrfCallRemaining = 0
      this.reinforcements.clearQrfPrepBeacon()
    }

    this._claimedCover.clear()
    for (const b of this.bots) {
      if (b.anatomy.alive && !b.ai.extracted && b.ai.coverId >= 0) this._claimedCover.add(b.ai.coverId)
    }
    const squadViews = this.buildSquadViews(this.settings.hostile, true, 'enemy')
    const friendlyViews = this.buildSquadViews(false, true, 'friendly')
    for (let i = 0; i < this.bots.length; i++) this.bots[i].previous.copy(this._botPositions[i])
    if (this.settings.hostile || friendlyViews.length > 0) {
      this.refreshTacticalGrid(worldDt)
      let hvtCtx: SquadHvtContext | undefined
      if (this.isMissionMode && !this.mission.hvtEliminated && !this.mission.failed) {
        for (let i = 0; i < this.bots.length; i++) {
          const b = this.bots[i]
          if (b.team === 'enemy' && b.ai.isHvt && b.anatomy.alive && !b.ai.extracted) {
            const hvtPos = this._botPositions[i]
            const hvtHasLos = !!this._squadViewPool[i]?.hasLos
            const hvtUnderFire = this.worldTime - b.ai.lastHurtTime < 2.2 || b.ai.suppression > 0.35
            hvtCtx = {
              index: i,
              pos: hvtPos,
              phase: this.mission.vipPhase,
              evacPos: this.mission.getActiveVipEvacPos(this.sector) ?? this.sector.exfilPos,
              routeGoal: b.ai.vipGoal.lengthSq() > 0.5 ? b.ai.vipGoal : undefined,
              exposed: hvtHasLos,
              underFire: hvtUnderFire,
            }
            break
          }
        }
      }
      if (this.settings.hostile) {
        const radio = this.squad.update(this.worldTime, worldDt, this.eye, squadViews, {
          aiLevel: this.settings.aiLevel,
          playerReloading: this.reload > 0.25,
          playerGrounded: this.grounded,
          playerFwd: this.forward,
          hvt: hvtCtx,
        })
        if (radio) this.fx.radioChirp(radio)
      }
      if (friendlyViews.length > 0) {
        // Anchor Friendly SquadCoordinator around nearest active enemy centroid (or base center)
        const fAnchor = this._ammoScratchC.set(0, 1.4, -8)
        let eCount = 0
        for (let i = 0; i < this.bots.length; i++) {
          const eb = this.bots[i]
          if (eb.team === 'enemy' && eb.anatomy.alive && !eb.ai.extracted) {
            const ep = this._botPositions[i]
            if (eCount === 0) fAnchor.copy(ep)
            else fAnchor.add(ep)
            eCount++
          }
        }
        if (eCount > 0) fAnchor.multiplyScalar(1 / eCount)
        this.friendlySquad.update(this.worldTime, worldDt, fAnchor, friendlyViews, {
          aiLevel: this.settings.aiLevel,
        })
      }
    }
    this.fx.resetLasers()
    this.corpseTick(worldDt)
    let anyRevived = false
    const tickBotCount = this.bots.length
    for (let i = 0; i < tickBotCount; i++) {
      const b = this.bots[i]
      const preLos =
        this.settings.hostile && !anyRevived && b.team === 'enemy'
          ? this._squadViewPool[i]?.hasLos
          : undefined
      if (this.botTick(b, i, worldDt, this._botPositions[i], preLos)) anyRevived = true
    }
    this.projectiles(worldDt)
    this.updateGrenades(worldDt)
    this.updateNovaDrones(worldDt)
    this.updateRockets(worldDt)
    this.updateBolters(worldDt)
    this.updateSawDiscs(worldDt)
    this.updateSlags(worldDt)
    this.updateDisintegrations(worldDt)
    this.updateSawLaserPreview()
    this.updateSingularities(worldDt)
    this.updateSmokeClouds(worldDt)
    this.updatePropsAndLeaks(worldDt)
    for (const b of this.bots) {
      b.ragdoll?.capturePrevious(true)
      b.bisectRagdoll?.capturePrevious(true)
    }
    for (const c of this.corpses) {
      c.ragdoll?.capturePrevious(true)
      c.bisectRagdoll?.capturePrevious(true)
    }
    this.world.step()
    this.destruction.markBroadphaseSynced()
    this.sector?.openWorld?.terrain.markBroadphaseSynced()
    for (const b of this.bots) {
      this.processRagdollImpacts(b, worldDt)
      if (b.bisectRagdoll && b.bisectRig && !b.bisectRagdoll.sleepSynced) {
        b.bisectRagdoll.syncToRig(b.bisectRig, 1, false, true)
      }
    }
    for (const c of this.corpses) {
      this.processRagdollImpacts(c, worldDt)
      if (c.bisectRagdoll && c.bisectRig && !c.bisectRagdoll.sleepSynced) {
        c.bisectRagdoll.syncToRig(c.bisectRig, 1, false, true)
      }
    }

    // Resolve melee rush at the actual collision-limited endpoint
    if (finishingRush && !respawned) {
      this.look()
      this.slash(true)
    }

    // Thrown heavy props slam into bots with massive kinetic trauma; recover props fallen off the floor or outside arena walls
    for (const p of this.props) {
      if (p.destroyed || p.streamDisabled || !p.body.isEnabled()) continue
      const sleeping = p.body.isSleeping()
      if (p.sleepSynced && sleeping && p.thrown <= 0 && this.held !== p) continue
      const pp = p.body.translation()
      if (
        !Number.isFinite(pp.x + pp.y + pp.z) ||
        pp.y < this.voidFloorY() ||
        Math.max(Math.abs(pp.x), Math.abs(pp.z)) > this.sector.boundsRadius
      ) {
        if (this.held === p) this.held = undefined
        p.body.setTranslation(p.home, true)
        p.body.setRotation(this._idQuat, true)
        this.world.propagateModifiedBodyPositionsToColliders()
        p.previous.copy(p.home)
        p.curPos.copy(p.home)
        p.curQuat.identity()
        p.sleepSynced = false
        p.body.setLinvel(this._zeroVec, true)
        p.body.setAngvel(this._zeroVec, true)
        p.thrown = 0
        continue
      }
      p.curPos.set(pp.x, pp.y, pp.z)
      const pr = p.body.rotation()
      p.curQuat.set(pr.x, pr.y, pr.z, pr.w)
      if (sleeping && p.thrown <= 0 && this.held !== p && p.curPos.distanceToSquared(p.previous) < 1e-10) {
        p.previous.copy(p.curPos)
        p.model.position.copy(p.curPos)
        p.model.quaternion.copy(p.curQuat)
        p.shade.position.set(p.curPos.x, 0.014, p.curPos.z)
        p.shade.visible = p.curPos.y < 1.12
        p.model.updateMatrixWorld(true)
        p.sleepSynced = true
        continue
      }
      p.sleepSynced = false
      if (p.thrown <= 0 || this.held === p) continue
      p.thrown -= worldDt
      const hit = this.bots.find(
        (b) => b.anatomy.alive && !b.ai.extracted && p.body.collider(0).contactCollider(b.collider, 0.06),
      )
      if (!hit && this.frozenByColliderHandle.size > 0) {
        const pCol = p.body.collider(0)
        for (const frozenT of this.frozenByColliderHandle.values()) {
          if (frozenT.frozenCollider && pCol.contactCollider(frozenT.frozenCollider, 0.08)) {
            const vel = vec(p.body.linvel())
            const dir = vel.lengthSq() > 1e-4 ? vel.clone().normalize() : new V(0, 0, -1)
            this.shatterFrozenTarget(frozenT, frozenT.corpsePos, dir, true)
            p.body.setLinvel(vel.multiplyScalar(0.55), true)
            p.thrown = 0
            break
          }
        }
      }
      if (hit) {
        const vel = vec(p.body.linvel())
        const pos = vec(hit.body.translation())
        this.applyAnatomicalHit(
          hit,
          'vitals',
          pos,
          vel.clone().normalize(),
          vel.clone().negate().normalize(),
          new V(0, 0.25, 0.16),
          {
            limbDamage: 45,
            limbDismember: 'none',
            headTrauma: 'intact',
            chestRupture: false,
            armorPen: 1.5,
            stagger: 0.8,
            impulse: vel.length() * 0.35,
            gorePower: 0.7,
            gibScale: 0.1,
            exitSplatter: false,
            impactStyle: 'blunt',
            weaponKind: 'blunt_prop',
          },
        )
        this.fx.audio.propFoley('impact', pos)
        // Dampen prop slightly after blunt transfer so it follows through naturally without frame-0 overlap pop
        p.body.setLinvel(vel.multiplyScalar(0.35), true)
        p.thrown = 0
      }
    }

    if (this.health <= 0) {
      if (this.isOpenWorldSandbox) {
        let bestId = 'fob_home'
        let bestLabel = 'AEGIS HOME FOB'
        let bestDist = Infinity
        const pts = this.sector.fastTravelPoints ?? []
        for (const pt of pts) {
          if (!pt.alwaysUnlocked && !this.territory.isBaseFastTravelUnlocked(pt.baseId)) continue
          const d = Math.hypot(pt.pos.x - this._tickPlayerPos.x, pt.pos.z - this._tickPlayerPos.z)
          if (d < bestDist) {
            bestDist = d
            bestId = pt.id
            bestLabel = pt.label
          }
        }
        this.release()
        this.speeder.clear()
        this.health = 100
        this.armor = this.archetype.maxArmor
        this.focus = this.archetype.btMaxFocus
        this.thrusterFuel = 100
        this.cloneShellCount++
        const shellTag = `#${String(this.cloneShellCount).padStart(3, '0')}`
        this.fastTravelTo(bestId, this.settings.redeployStyle === 'instant')
        this.say(
          `CLONE SHELL ${shellTag} PRINTED  /  ${this.settings.redeployStyle === 'instant' ? 'DEPLOYED' : 'ORBITAL DROP'} → ${bestLabel}`,
          2.8,
        )
      } else if (this.isMissionMode) {
        this.reset()
        this.say('OPERATOR DOWN  /  MISSION RESTARTED', 2.4)
      } else {
        this.release()
        this.effectsReset()
        this.look()
        this.say('Super Soldier down  /  Respawned', 2.2)
      }
    }

    if (this._lastPoolPersistence !== this.settings.corpseDuration) {
      this._lastPoolPersistence = this.settings.corpseDuration
      this.gore.setPoolPersistence(this.settings.corpseDuration)
    }
    this._listenerRight.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
    this.fx.audio.setListener(this.eye, this._listenerRight)
    this.fx.update(worldDt, this.camera.quaternion)
    this.gore.update(worldDt, this.camera.quaternion)
  }

  // Interpolate positions on high refresh displays, but sample mouse look every frame.
  sync(alpha = 1) {
    this.renderPosition.copy(this.player.translation()).lerp(this.previous, 1 - alpha)
    if (this.speeder.isActive) {
      this.speeder.syncTransform(alpha)
    }
    for (const p of this.props) {
      if (p.destroyed || p.streamDisabled || !p.body.isEnabled()) {
        p.shade.visible = false
        continue
      }
      if (p.sleepSynced && p.body.isSleeping()) continue
      p.sleepSynced = false
      const pos = p.model.position.copy(p.body.translation()).lerp(p.previous, 1 - alpha)
      p.model.quaternion.copy(p.body.rotation())
      const pGroundY = this.sector.openWorld ? this.nav.elevationAt(pos.x, pos.z) : 0
      p.shade.position.set(pos.x, pGroundY + 0.014, pos.z)
      p.shade.visible = pos.y - pGroundY < 1.12
    }
    for (const gr of this.grenades) {
      gr.visual.root.position.copy(gr.pos).lerp(gr.previous, 1 - alpha)
    }
    for (const rk of this.rockets) {
      rk.visual.root.position.copy(rk.pos).lerp(rk.previous, 1 - alpha)
    }
    for (const bl of this.bolters) {
      bl.visual.root.position.copy(bl.pos).lerp(bl.previous, 1 - alpha)
    }
    for (const sd of this.sawDiscs) {
      if (!sd.embedded) sd.visual.root.position.copy(sd.pos).lerp(sd.previous, 1 - alpha)
    }
    for (const sl of this.slags) {
      sl.visual.root.position.copy(sl.pos).lerp(sl.previous, 1 - alpha)
    }
    for (const dr of this.novaDrones) {
      if (dr.launched) dr.visual.root.position.copy(dr.pos).lerp(dr.previous, 1 - alpha)
    }

    const showVitals =
      this.settings.vitalOverlay === 'always' ||
      (this.settings.vitalOverlay === 'bt' && this.bulletTimeBlend > 0.08)
    const graceRadius = 0.115 + this.effectiveVitalGrace()
    const pulse = 0.88 + Math.sin(this.time * 7) * 0.12
    const vitalOpacity =
      this.settings.vitalOverlay === 'always'
        ? 0.52
        : Math.min(0.85, this.bulletTimeBlend * 0.72 * this.archetype.btVitalBoost)

    for (const b of this.bots) {
      if (b.ai.extracted) {
        b.shade.visible = false
        b.model.vitalOverlay.head.visible = false
        b.model.vitalOverlay.heart.visible = false
        b.model.vitalOverlay.graceRing.visible = false
        continue
      }
      if (b.anatomy.alive) {
        const pos = this._syncPos.copy(b.body.translation()).lerp(b.previous, 1 - alpha)
        this.syncBotPose(b, pos, false)
        const floorY = Math.max(0.016, pos.y - 0.974)
        b.shade.position.set(pos.x, floorY, pos.z)
        b.shade.scale.set(
          1 + b.loc.downedBlend * b.loc.proneBlend * 0.15,
          1 + b.loc.downedBlend * b.loc.proneBlend * 0.45,
          1,
        )
        b.shade.rotation.z = b.loc.downedBlend > 0.1 ? b.loc.legYaw : 0
        b.shade.visible = pos.y - floorY < 1.45
      } else if (b.ragdoll) {
        if (!b.ragdoll.sleepSynced) {
          b.ragdoll.syncToRig(b.model, alpha, false, true)
          b.ragdoll.getCenter(b.corpsePos, true)
          b.shade.position.set(b.corpsePos.x, b.corpseGroundY, b.corpsePos.z)
          b.shade.scale.set(1, 1, 1)
          b.shade.rotation.z = 0
          b.shade.visible = b.corpsePos.y - b.corpseGroundY < 1.6
        }
        if (b.bisectRagdoll && b.bisectRig && !b.bisectRagdoll.sleepSynced) {
          b.bisectRagdoll.syncToRig(b.bisectRig, alpha, false, true)
        }
      } else if (b.corpseCleared) {
        b.shade.visible = false
      } else if (b.anatomy.bisected || b.anatomy.disintegrating) {
        b.shade.position.set(b.corpsePos.x, b.corpseGroundY, b.corpsePos.z)
        b.shade.scale.set(1, 1, 1)
        b.shade.rotation.z = 0
        b.shade.visible = !b.anatomy.disintegrated
      } else if (b.anatomy.frozen) {
        b.shade.position.set(b.corpsePos.x, b.corpseGroundY, b.corpsePos.z)
        b.shade.scale.set(1, 1, 1)
        b.shade.rotation.z = 0
        b.shade.visible = !b.anatomy.frozenShattered
      } else {
        this.syncBotPose(b, b.corpsePos, false)
        b.shade.position.set(b.corpsePos.x, 0.016, b.corpsePos.z)
        b.shade.scale.set(1, 1, 1)
        b.shade.rotation.z = 0
        b.shade.visible = true
      }

      // Tactical vital-zone highlight overlays (ENEMY ONLY — head + heart core + caliber grace ring!)
      const ov = b.model.vitalOverlay
      const active = showVitals && b.anatomy.alive && b.team === 'enemy'
      ov.head.visible = active && b.anatomy.headIntact
      ov.heart.visible = active
      ov.graceRing.visible = active
      if (active) {
        ;(ov.head.material as T.MeshBasicMaterial).opacity = vitalOpacity
        ;(ov.heart.material as T.MeshBasicMaterial).opacity = vitalOpacity * 0.85
        ;(ov.graceRing.material as T.MeshBasicMaterial).opacity = vitalOpacity * 0.9
        ov.heart.rotation.y = this.time * 2.2
        ov.graceRing.scale.setScalar(graceRadius * pulse)
      }
    }

    for (const c of this.corpses) {
      if (c.ragdoll) {
        if (!c.ragdoll.sleepSynced) {
          c.ragdoll.syncToRig(c.model, alpha, false, true)
          c.ragdoll.getCenter(c.corpsePos, true)
          c.shade.position.set(c.corpsePos.x, c.corpseGroundY, c.corpsePos.z)
          c.shade.visible = c.corpsePos.y - c.corpseGroundY < 1.6
        }
        if (c.bisectRagdoll && c.bisectRig && !c.bisectRagdoll.sleepSynced) {
          c.bisectRagdoll.syncToRig(c.bisectRig, alpha, false, true)
        }
      } else if (c.anatomy.frozen) {
        c.shade.position.set(c.corpsePos.x, c.corpseGroundY, c.corpsePos.z)
        c.shade.visible = !c.anatomy.frozenShattered
      } else {
        c.shade.position.set(c.corpsePos.x, 0.016, c.corpsePos.z)
        c.shade.visible = true
      }
    }

    this.updateDebugOverlay()
  }
}
