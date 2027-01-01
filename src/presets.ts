import {
  CORPSE_DURATION_STEPS,
  defaults,
  RESPAWN_TIME_STEPS,
  type CrouchMode,
  type EnemyReinforcementMode,
  type ObjectiveHudMode,
  type SandboxSettings,
  type UnitMarkerMode,
  type VitalOverlayMode,
} from './sandbox'
import type { ArchetypeId } from './archetypes'
import type { AILevel, ThreatTier } from './ai'
import type { FriendlyResilience, SquadPreset } from './soldier'
import type { GrenadeSupplyMode, NovaDeliveryMode } from './grenades'
import type {
  OpenWorldAggression,
  OpenWorldPatrolDensity,
  OpenWorldRedeployStyle,
} from './world/worldSave'

export const CUSTOM_PROFILES_STORAGE_KEY = 'oso_playstyle_profiles_v1'
export const MAX_CUSTOM_PROFILES = 16

export type PlaystylePreset = {
  id: string
  name: string
  badge: string
  accent: string
  summary: string
  tags: readonly string[]
  patch: Partial<SandboxSettings>
}

export type CustomPlaystyleProfile = {
  id: string
  name: string
  savedAt: number
  settings: Partial<SandboxSettings>
}

export const BUILTIN_PRESETS: readonly PlaystylePreset[] = [
  {
    id: 'default',
    name: 'Baseline Super Soldier',
    badge: 'DEFAULT',
    accent: '#ff862b',
    summary: 'Factory balanced Super Soldier physiology, Vanguard class, Tier 3 threat, and standard pacing.',
    tags: ['VANGUARD', 'T3 THREAT', 'BALANCED'],
    patch: { ...defaults },
  },
  {
    id: 'john_wick',
    name: 'Reflex Assassin',
    badge: 'HIGH LETHALITY',
    accent: '#ff384c',
    summary:
      'Glass-cannon gun-fu: razor-fast Reaper reflexes, deep Bullet Time with quick focus recharge, snappy recoil, and lethal enemy return fire.',
    tags: ['REAPER', '0.16× BT', '1.45× DMG BOTH WAYS'],
    patch: {
      archetype: 'reaper',
      threatTier: 'supersoldier',
      aiLevel: 'apex',
      bulletTimeScale: 0.16,
      btDrainMult: 0.7,
      btRechargeMult: 1.8,
      vitalGrace: 1.15,
      playerDamageMult: 1.45,
      enemyDamage: 1.45,
      enemyFireRate: 1.25,
      speed: 6.2,
      sprintMult: 1.15,
      dash: 9,
      dashCooldownMult: 0.65,
      recoil: 0.65,
      gore: 1.65,
    },
  },
  {
    id: 'titan',
    name: 'Apex Titan Sandbox',
    badge: 'POWER FANTASY',
    accent: '#ffb020',
    summary:
      'Unstoppable juggernaut sandbox: infinite focus & ammo, massive jumps, Overdrive surge, huge demolition blasts, and instant air strikes.',
    tags: ['JUGGERNAUT', 'INF AMMO', '0× BT DRAIN', 'MASSIVE BLASTS'],
    patch: {
      archetype: 'juggernaut',
      infiniteAmmo: true,
      btDrainMult: 0,
      btRechargeMult: 2.0,
      playerDamageMult: 0.35,
      speed: 6.8,
      sprintMult: 1.35,
      jumpHeight: 6.5,
      gravity: 17,
      dash: 11,
      dashCooldownMult: 0.45,
      superMobility: true,
      overdriveMult: 1.8,
      exoFuelMult: 0,
      heBlastRadius: 9.5,
      novaBlastRadius: 7.5,
      airstrikeCooldownMult: 0,
      podCooldownSec: 0,
      grenadeSupply: 'unlimited',
      freeSandboxRepairs: true,
    },
  },
  {
    id: 'milsim',
    name: 'Grounded Tactical Ops',
    badge: 'HARDCORE',
    accent: '#34e8b4',
    summary:
      'Heavier gravity, realistic jump height, tight vital grace, tactical ordnance limits, Apex squad AI, and disciplined cooldown pacing.',
    tags: ['GROUNDED 1.5M JUMP', 'TACTICAL ORDNANCE', 'APEX AI'],
    patch: {
      archetype: 'vanguard',
      threatTier: 'citadel',
      aiLevel: 'apex',
      speed: 4.8,
      sprintMult: 0.95,
      jumpHeight: 1.5,
      gravity: 26,
      dash: 4.5,
      dashCooldownMult: 1.4,
      superMobility: false,
      bulletTimeScale: 0.34,
      btDrainMult: 1.4,
      btRechargeMult: 0.75,
      vitalGrace: 0.7,
      vitalOverlay: 'off',
      recoil: 1.35,
      playerDamageMult: 1.4,
      enemyDamage: 1.35,
      enemyFireRate: 1.2,
      grenadeSupply: 'tactical',
      infiniteAmmo: false,
      airstrikeCooldownMult: 1.5,
      podCooldownSec: 12,
      stealthDetectMult: 1.35,
      friendlyFire: true,
    },
  },
  {
    id: 'cinematic',
    name: 'Cinematic Slow-Mo Lab',
    badge: 'SHOWCASE',
    accent: '#42f4ff',
    summary:
      'Ultra-deep 0.12× Bullet Time with zero focus drain, max gore intensity, permanent corpses, and always-on vital optics for physics & ballistics testing.',
    tags: ['0.12× SLOW-MO', 'ALWAYS CORPSES', '2.0× GORE'],
    patch: {
      archetype: 'arc',
      bulletTimeScale: 0.12,
      btDrainMult: 0,
      btRechargeMult: 2.5,
      vitalOverlay: 'always',
      gore: 2.0,
      corpseDuration: Infinity,
      infiniteAmmo: true,
      grenadeSupply: 'unlimited',
      airstrikeCooldownMult: 0.1,
    },
  },
  {
    id: 'siege_chaos',
    name: 'Full-Scale Warfront',
    badge: 'OPEN WORLD',
    accent: '#f4c842',
    summary:
      'Built for Sector 06 Redrock Expanse: high A-Life patrol density, relentless Syndicate raids, 40-soldier Aegis army cap, 8-man drop pods, and free repairs.',
    tags: ['40 ARMY CAP', 'HIGH PATROLS', 'RELENTLESS RAIDS'],
    patch: {
      threatTier: 'supersoldier',
      aiLevel: 'advanced',
      reinforcementSize: 8,
      friendlyCapOverride: 40,
      friendlyResilience: 'hardened',
      enemyReinforcements: 'all',
      counterRaids: true,
      patrolDensity: 'high',
      syndicateAggression: 'relentless',
      freeSandboxRepairs: true,
      superMobility: true,
      overdriveMult: 1.6,
      airstrikeCooldownMult: 0.25,
      podCooldownSec: 0,
    },
  },
]

const VALID_ARCHETYPES = new Set<ArchetypeId>(['vanguard', 'juggernaut', 'arc', 'reaper'])
const VALID_SQUADS = new Set<SquadPreset>([
  'mixed',
  'rifleman',
  'recon',
  'heavy',
  'medic',
  'marksman',
  'grenadier',
])
const VALID_AI_LEVELS = new Set<AILevel>(['standard', 'advanced', 'apex'])
const VALID_THREAT_TIERS = new Set<ThreatTier>(['garrison', 'hardened', 'supersoldier', 'citadel'])
const VALID_VITAL_OVERLAYS = new Set<VitalOverlayMode>(['bt', 'always', 'off'])
const VALID_GRENADE_SUPPLIES = new Set<GrenadeSupplyMode>([
  'unlimited',
  'tactical',
  '0',
  '1',
  '2',
  '3',
  '4',
  '6',
  '8',
  '12',
])
const VALID_NOVA_DELIVERIES = new Set<NovaDeliveryMode>(['auto', 'player', 'orbit'])
const VALID_FRIENDLY_RES = new Set<FriendlyResilience>(['standard', 'hardened', 'supersoldier'])
const VALID_ENEMY_REINF = new Set<EnemyReinforcementMode>(['missions', 'all', 'off'])
const VALID_PATROLS = new Set<OpenWorldPatrolDensity>(['off', 'low', 'standard', 'high'])
const VALID_AGGRESSIONS = new Set<OpenWorldAggression>(['off', 'low', 'standard', 'relentless'])
const VALID_REDEPLOY = new Set<OpenWorldRedeployStyle>(['pod', 'instant'])
const VALID_CROUCH_MODES = new Set<CrouchMode>(['hold', 'toggle'])
const VALID_OBJECTIVE_HUD_MODES = new Set<ObjectiveHudMode>(['auto', 'compact', 'expanded', 'hidden'])
const VALID_UNIT_MARKER_MODES = new Set<UnitMarkerMode>(['off', 'minimal', 'full'])

const NUMERIC_BOUNDS: Partial<Record<keyof SandboxSettings, readonly [number, number]>> = {
  enemyDamage: [0.5, 2.5],
  enemyShotSpeed: [0.4, 2.0],
  enemyFireRate: [0.5, 2.0],
  bulletTimeScale: [0.1, 0.6],
  vitalGrace: [0.5, 2.0],
  gore: [0.25, 2.0],
  speed: [2, 11],
  sensitivity: [0.2, 3.0],
  fov: [50, 100],
  gravity: [8, 34],
  jumpHeight: [0.5, 12],
  dash: [3, 13],
  recoil: [0, 2.0],
  volume: [0, 1.0],
  quality: [0.7, 1.5],
  heBlastRadius: [2.5, 12],
  novaBlastRadius: [2.0, 10],
  reinforcementSize: [1, 8],
  overdriveMult: [1.0, 2.0],
  btDrainMult: [0, 2.0],
  btRechargeMult: [0.5, 3.0],
  playerDamageMult: [0.25, 2.5],
  sprintMult: [0.75, 2.25],
  exoFuelMult: [0, 2.5],
  dashCooldownMult: [0.2, 2.0],
  airstrikeCooldownMult: [0, 2.0],
  podCooldownSec: [0, 24],
  adsSensMult: [0.25, 1.25],
  stealthDetectMult: [0, 2.0],
  friendlyCapOverride: [0, 48],
}

const BOOLEAN_KEYS: readonly (keyof SandboxSettings)[] = [
  'enemyRockets',
  'enemyCombos',
  'third',
  'hostile',
  'respawn',
  'god',
  'hints',
  'ballisticsHud',
  'debugOverlay',
  'friendlyFire',
  'counterRaids',
  'freeSandboxRepairs',
  'superMobility',
  'devToolsEnabled',
  'infiniteAmmo',
  'invertY',
]

function snapToStep(value: number, steps: readonly number[]): number {
  if (!Number.isFinite(value)) return steps[steps.length - 1]
  let best = steps[0]
  let bestDiff = Infinity
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]
    if (!Number.isFinite(s)) continue
    const d = Math.abs(s - value)
    if (d < bestDiff) {
      bestDiff = d
      best = s
    }
  }
  return best
}

/** Validate and clamp an untrusted partial settings object (from localStorage or pasted JSON). */
export function sanitizeSettingsPatch(raw: unknown): Partial<SandboxSettings> {
  if (!raw || typeof raw !== 'object') return {}
  const src = raw as Record<string, unknown>
  const out: Partial<SandboxSettings> = {}

  if (VALID_ARCHETYPES.has(src.archetype as ArchetypeId)) out.archetype = src.archetype as ArchetypeId
  if (VALID_SQUADS.has(src.squad as SquadPreset)) out.squad = src.squad as SquadPreset
  if (VALID_AI_LEVELS.has(src.aiLevel as AILevel)) out.aiLevel = src.aiLevel as AILevel
  if (VALID_THREAT_TIERS.has(src.threatTier as ThreatTier)) out.threatTier = src.threatTier as ThreatTier
  if (VALID_VITAL_OVERLAYS.has(src.vitalOverlay as VitalOverlayMode))
    out.vitalOverlay = src.vitalOverlay as VitalOverlayMode
  if (VALID_GRENADE_SUPPLIES.has(src.grenadeSupply as GrenadeSupplyMode))
    out.grenadeSupply = src.grenadeSupply as GrenadeSupplyMode
  if (VALID_NOVA_DELIVERIES.has(src.novaDelivery as NovaDeliveryMode))
    out.novaDelivery = src.novaDelivery as NovaDeliveryMode
  if (VALID_FRIENDLY_RES.has(src.friendlyResilience as FriendlyResilience))
    out.friendlyResilience = src.friendlyResilience as FriendlyResilience
  if (VALID_ENEMY_REINF.has(src.enemyReinforcements as EnemyReinforcementMode))
    out.enemyReinforcements = src.enemyReinforcements as EnemyReinforcementMode
  if (VALID_PATROLS.has(src.patrolDensity as OpenWorldPatrolDensity))
    out.patrolDensity = src.patrolDensity as OpenWorldPatrolDensity
  if (VALID_AGGRESSIONS.has(src.syndicateAggression as OpenWorldAggression))
    out.syndicateAggression = src.syndicateAggression as OpenWorldAggression
  if (VALID_REDEPLOY.has(src.redeployStyle as OpenWorldRedeployStyle))
    out.redeployStyle = src.redeployStyle as OpenWorldRedeployStyle
  if (VALID_CROUCH_MODES.has(src.crouchMode as CrouchMode))
    out.crouchMode = src.crouchMode as CrouchMode
  if (VALID_OBJECTIVE_HUD_MODES.has(src.objectiveHud as ObjectiveHudMode))
    out.objectiveHud = src.objectiveHud as ObjectiveHudMode
  if (VALID_UNIT_MARKER_MODES.has(src.unitMarkers as UnitMarkerMode))
    out.unitMarkers = src.unitMarkers as UnitMarkerMode

  if (typeof src.tint === 'string' && /^#[0-9a-fA-F]{6}$/.test(src.tint)) {
    out.tint = src.tint
  }

  if (src.corpseDuration === 'Infinity' || src.corpseDuration === null) {
    out.corpseDuration = Infinity
  } else if (typeof src.corpseDuration === 'number') {
    out.corpseDuration = snapToStep(src.corpseDuration, CORPSE_DURATION_STEPS)
  }

  if (typeof src.respawnTime === 'number' && Number.isFinite(src.respawnTime)) {
    out.respawnTime = snapToStep(src.respawnTime, RESPAWN_TIME_STEPS)
  }

  for (const [k, bounds] of Object.entries(NUMERIC_BOUNDS) as [
    keyof SandboxSettings,
    readonly [number, number],
  ][]) {
    const val = src[k]
    if (typeof val === 'number' && Number.isFinite(val)) {
      let clamped = Math.max(bounds[0], Math.min(bounds[1], val))
      if (k === 'reinforcementSize' || k === 'fov' || k === 'podCooldownSec') {
        clamped = Math.round(clamped)
      } else if (k === 'friendlyCapOverride') {
        clamped = clamped < 8 ? 0 : Math.round(clamped / 4) * 4
      } else if (k === 'quality') {
        clamped = clamped < 0.85 ? 0.7 : clamped > 1.25 ? 1.5 : 1
      }
      ;(out as Record<string, unknown>)[k] = clamped
    }
  }

  for (const key of BOOLEAN_KEYS) {
    if (typeof src[key] === 'boolean') {
      ;(out as Record<string, unknown>)[key] = src[key]
    }
  }

  return out
}

/** Return only the settings that currently differ from `defaults`. */
export function diffSettingsFromDefaults(current: SandboxSettings): Partial<SandboxSettings> {
  const diff: Partial<SandboxSettings> = {}
  for (const key of Object.keys(defaults) as (keyof SandboxSettings)[]) {
    const cur = current[key]
    const def = defaults[key]
    if (typeof cur === 'number' && typeof def === 'number') {
      if (cur === def) continue
      if (Number.isFinite(cur) && Number.isFinite(def) && Math.abs(cur - def) < 1e-4) continue
      ;(diff as Record<string, unknown>)[key] = cur
    } else if (cur !== def) {
      ;(diff as Record<string, unknown>)[key] = cur
    }
  }
  return diff
}

export function serializeSettingsJson(settings: SandboxSettings, overridesOnly = false): string {
  const source = overridesOnly ? diffSettingsFromDefaults(settings) : { ...settings }
  const wire: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(source)) {
    wire[k] = v === Infinity ? 'Infinity' : v
  }
  return JSON.stringify(
    {
      schema: 'oso_tuning_v1',
      mode: overridesOnly ? 'overrides' : 'full',
      settings: wire,
    },
    null,
    2,
  )
}

export function parseTuningJson(jsonText: string): { ok: true; patch: Partial<SandboxSettings>; count: number } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(jsonText)
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'JSON root must be an object' }
    }
    const payload =
      'settings' in parsed && parsed.settings && typeof parsed.settings === 'object'
        ? parsed.settings
        : parsed
    const patch = sanitizeSettingsPatch(payload)
    const count = Object.keys(patch).length
    if (count === 0) {
      return { ok: false, error: 'No recognized tuning keys found in JSON' }
    }
    return { ok: true, patch, count }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON syntax' }
  }
}

export function loadCustomProfiles(): CustomPlaystyleProfile[] {
  try {
    if (typeof localStorage === 'undefined') return []
    const raw = localStorage.getItem(CUSTOM_PROFILES_STORAGE_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    if (!Array.isArray(arr)) return []
    const out: CustomPlaystyleProfile[] = []
    for (const item of arr) {
      if (!item || typeof item !== 'object') continue
      const p = item as Partial<CustomPlaystyleProfile>
      if (typeof p.id !== 'string' || !p.id || typeof p.name !== 'string' || !p.name.trim()) continue
      const settings = sanitizeSettingsPatch(p.settings)
      out.push({
        id: p.id,
        name: p.name.trim().slice(0, 42),
        savedAt: typeof p.savedAt === 'number' && Number.isFinite(p.savedAt) ? p.savedAt : Date.now(),
        settings,
      })
      if (out.length >= MAX_CUSTOM_PROFILES) break
    }
    return out
  } catch {
    return []
  }
}

function writeCustomProfiles(profiles: readonly CustomPlaystyleProfile[]): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    const wire = profiles.slice(0, MAX_CUSTOM_PROFILES).map((p) => {
      const s: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(p.settings)) {
        s[k] = v === Infinity ? 'Infinity' : v
      }
      return { id: p.id, name: p.name, savedAt: p.savedAt, settings: s }
    })
    localStorage.setItem(CUSTOM_PROFILES_STORAGE_KEY, JSON.stringify(wire))
    return true
  } catch {
    return false
  }
}

export function saveCustomProfile(name: string, current: SandboxSettings): CustomPlaystyleProfile | null {
  const cleanName = name.trim().slice(0, 42)
  if (!cleanName) return null
  const existing = loadCustomProfiles()
  const snapshot = { ...current }
  const idx = existing.findIndex((p) => p.name.toLowerCase() === cleanName.toLowerCase())
  const entry: CustomPlaystyleProfile = {
    id: idx >= 0 ? existing[idx].id : `prof_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    savedAt: Date.now(),
    settings: snapshot,
  }
  if (idx >= 0) existing[idx] = entry
  else existing.unshift(entry)
  return writeCustomProfiles(existing.slice(0, MAX_CUSTOM_PROFILES)) ? entry : null
}

export function deleteCustomProfile(id: string): CustomPlaystyleProfile[] {
  const next = loadCustomProfiles().filter((p) => p.id !== id)
  writeCustomProfiles(next)
  return next
}
