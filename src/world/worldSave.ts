import type { ArchetypeId } from '../archetypes'
import type { BaseCraterStyle } from '../sector'
import type { BaseOwnership } from '../stronghold'
import type { TerritoryBaseStatus } from '../territory'
import type { SoldierRole } from '../soldier'
import type { TerrainCraterStamp } from './terrainChunks'

export const OPEN_WORLD_SAVE_KEY = 'oso_sector06_save_v1'
export const OPEN_WORLD_SAVE_VERSION = 1

export type OpenWorldPatrolDensity = 'off' | 'low' | 'standard' | 'high'
export type OpenWorldAggression = 'off' | 'low' | 'standard' | 'relentless'
export type OpenWorldRedeployStyle = 'pod' | 'instant'
export type OpenWorldCorridorEvents = 'off' | 'standard' | 'high'

export type OpenWorldSandboxOptions = {
  patrolDensity: OpenWorldPatrolDensity
  syndicateAggression: OpenWorldAggression
  corridorEvents: OpenWorldCorridorEvents
  freeSandboxRepairs: boolean
  redeployStyle: OpenWorldRedeployStyle
  superMobility: boolean
  overdriveMult: number
}

export const DEFAULT_OPEN_WORLD_OPTIONS: OpenWorldSandboxOptions = {
  patrolDensity: 'standard',
  syndicateAggression: 'standard',
  corridorEvents: 'standard',
  freeSandboxRepairs: false,
  redeployStyle: 'pod',
  superMobility: true,
  overdriveMult: 1.35,
}

export type SavedBaseState = {
  id: string
  status: TerritoryBaseStatus
  ownership: BaseOwnership
  cratered: boolean
  craterStyle: BaseCraterStyle
  coreDestroyed: boolean
  reservesActivated: boolean
  subHp: Record<string, number>
  turretHp: Record<string, number>
  repairJob?: {
    targetOwner: BaseOwnership
    isRebuild: boolean
    elapsed: number
    duration: number
    cost: number
  } | null
}

export type SavedMinorPoiState = {
  id: string
  cleared: boolean
  salvaged: boolean
  respawnTimer: number
  owner?: 'friendly' | 'hostile'
}

export type SavedLandmarkState = {
  id: string
  cleared: boolean
  salvaged: boolean
  relayDestroyed: boolean
  mortarHijacked: boolean
}

export type SavedVirtualPatrol = {
  id: string
  team: 'enemy' | 'friendly'
  homeBaseId?: string
  targetBaseId?: string
  x: number
  z: number
  members: SoldierRole[]
}

export type OpenWorldSaveData = {
  schemaVersion: number
  savedAt: number
  player: {
    x: number
    y: number
    z: number
    yaw: number
    archetype: ArchetypeId
  }
  warSupplies: number
  elapsedSec: number
  kills: number
  raidsRepelled: number
  basesRepaired: number
  bases: SavedBaseState[]
  pois: SavedMinorPoiState[]
  landmarks?: SavedLandmarkState[]
  rallyBeacon?: { x: number; z: number } | null
  patrols: SavedVirtualPatrol[]
  craters: TerrainCraterStamp[]
  options: OpenWorldSandboxOptions
}

const VALID_ARCHETYPES = new Set<ArchetypeId>(['vanguard', 'juggernaut', 'arc', 'reaper'])
const VALID_ROLES = new Set<SoldierRole>(['rifleman', 'recon', 'heavy', 'medic', 'marksman', 'grenadier', 'director'])
const VALID_PATROL_DENSITIES = new Set<OpenWorldPatrolDensity>(['off', 'low', 'standard', 'high'])
const VALID_AGGRESSIONS = new Set<OpenWorldAggression>(['off', 'low', 'standard', 'relentless'])
const VALID_CORRIDOR_EVENTS = new Set<OpenWorldCorridorEvents>(['off', 'standard', 'high'])
const VALID_REDEPLOY_STYLES = new Set<OpenWorldRedeployStyle>(['pod', 'instant'])
const VALID_BASE_STATUSES = new Set<TerritoryBaseStatus>([
  'hostile',
  'capturing',
  'captured',
  'contested',
  'core_destroyed',
  'destroyed',
])

function sanitizeHpRecord(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      out[k] = v
    }
  }
  return out
}

export function validateOpenWorldSave(raw: unknown): OpenWorldSaveData | null {
  if (!raw || typeof raw !== 'object') return null
  const d = raw as Partial<OpenWorldSaveData>
  if (d.schemaVersion !== OPEN_WORLD_SAVE_VERSION) return null
  if (!d.player || typeof d.player !== 'object' || !Number.isFinite(d.player.x) || !Number.isFinite(d.player.z)) {
    return null
  }
  if (!Array.isArray(d.bases) || d.bases.length === 0) return null

  const archetype: ArchetypeId = VALID_ARCHETYPES.has(d.player.archetype as ArchetypeId)
    ? (d.player.archetype as ArchetypeId)
    : 'vanguard'

  const bases: SavedBaseState[] = []
  const seenBaseIds = new Set<string>()
  for (const item of d.bases) {
    if (!item || typeof item !== 'object') continue
    const b = item as Partial<SavedBaseState>
    if (typeof b.id !== 'string' || b.id.length === 0 || seenBaseIds.has(b.id)) continue
    seenBaseIds.add(b.id)
    const rawStatus: TerritoryBaseStatus = VALID_BASE_STATUSES.has(b.status as TerritoryBaseStatus)
      ? (b.status as TerritoryBaseStatus)
      : 'hostile'
    const cratered = !!b.cratered
    const status: TerritoryBaseStatus = cratered ? 'destroyed' : rawStatus
    const ownership: BaseOwnership = cratered
      ? 'destroyed'
      : status === 'captured' || status === 'contested'
        ? 'friendly'
        : status === 'destroyed'
          ? 'destroyed'
          : 'hostile'
    const craterStyle: BaseCraterStyle = cratered
      ? b.craterStyle === 'nova'
        ? 'nova'
        : 'jdam'
      : 'none'
    const coreDestroyed = cratered || status === 'destroyed' || status === 'core_destroyed'
    let repairJob: SavedBaseState['repairJob'] = null
    if (b.repairJob && typeof b.repairJob === 'object') {
      const rj = b.repairJob
      if (
        (rj.targetOwner === 'friendly' || rj.targetOwner === 'hostile') &&
        Number.isFinite(rj.duration) &&
        rj.duration >= 0.5 &&
        Number.isFinite(rj.elapsed) &&
        rj.elapsed >= 0
      ) {
        const dur = Math.min(120, Math.max(0.5, rj.duration))
        repairJob = {
          targetOwner: rj.targetOwner,
          isRebuild: !!rj.isRebuild,
          elapsed: Math.min(dur, Math.max(0, rj.elapsed)),
          duration: dur,
          cost: Number.isFinite(rj.cost) && rj.cost >= 0 ? Math.round(rj.cost) : 0,
        }
      }
    }
    bases.push({
      id: b.id,
      status,
      ownership,
      cratered,
      craterStyle,
      coreDestroyed,
      reservesActivated: !!b.reservesActivated,
      subHp: sanitizeHpRecord(b.subHp),
      turretHp: sanitizeHpRecord(b.turretHp),
      repairJob,
    })
  }
  if (bases.length === 0) return null

  const pois: SavedMinorPoiState[] = []
  const seenPoiIds = new Set<string>()
  if (Array.isArray(d.pois)) {
    for (const item of d.pois) {
      if (!item || typeof item !== 'object') continue
      const p = item as Partial<SavedMinorPoiState>
      if (typeof p.id !== 'string' || p.id.length === 0 || seenPoiIds.has(p.id)) continue
      seenPoiIds.add(p.id)
      pois.push({
        id: p.id,
        cleared: !!p.cleared,
        salvaged: !!p.salvaged,
        respawnTimer: Number.isFinite(p.respawnTimer) && (p.respawnTimer as number) >= 0 ? (p.respawnTimer as number) : 0,
        owner: p.owner === 'friendly' ? 'friendly' : 'hostile',
      })
    }
  }

  const landmarks: SavedLandmarkState[] = []
  const seenLmIds = new Set<string>()
  if (Array.isArray(d.landmarks)) {
    for (const item of d.landmarks) {
      if (!item || typeof item !== 'object') continue
      const lm = item as Partial<SavedLandmarkState>
      if (typeof lm.id !== 'string' || lm.id.length === 0 || seenLmIds.has(lm.id)) continue
      seenLmIds.add(lm.id)
      landmarks.push({
        id: lm.id,
        cleared: !!lm.cleared,
        salvaged: !!lm.salvaged,
        relayDestroyed: !!lm.relayDestroyed,
        mortarHijacked: !!lm.mortarHijacked,
      })
    }
  }

  let rallyBeacon: { x: number; z: number } | null = null
  if (
    d.rallyBeacon &&
    typeof d.rallyBeacon === 'object' &&
    Number.isFinite(d.rallyBeacon.x) &&
    Number.isFinite(d.rallyBeacon.z)
  ) {
    rallyBeacon = {
      x: Math.max(-570, Math.min(570, d.rallyBeacon.x)),
      z: Math.max(-570, Math.min(570, d.rallyBeacon.z)),
    }
  }

  const MAX_SAVED_PATROLS = 32
  const patrols: SavedVirtualPatrol[] = []
  if (Array.isArray(d.patrols)) {
    for (const item of d.patrols) {
      if (patrols.length >= MAX_SAVED_PATROLS) break
      if (!item || typeof item !== 'object') continue
      const p = item as Partial<SavedVirtualPatrol>
      if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || !Array.isArray(p.members)) continue
      const members = p.members.filter((m): m is SoldierRole => VALID_ROLES.has(m as SoldierRole))
      if (members.length === 0) continue
      patrols.push({
        id: typeof p.id === 'string' && p.id.length > 0 ? p.id : `pat_loaded_${patrols.length}`,
        team: p.team === 'friendly' ? 'friendly' : 'enemy',
        homeBaseId: typeof p.homeBaseId === 'string' ? p.homeBaseId : undefined,
        targetBaseId: typeof p.targetBaseId === 'string' ? p.targetBaseId : undefined,
        x: Math.max(-580, Math.min(580, p.x as number)),
        z: Math.max(-580, Math.min(580, p.z as number)),
        members: members.slice(0, 6),
      })
    }
  }

  const craters: TerrainCraterStamp[] = []
  if (Array.isArray(d.craters)) {
    for (const item of d.craters) {
      if (craters.length >= 180) break
      if (!item || typeof item !== 'object') continue
      const c = item as Partial<TerrainCraterStamp>
      if (
        !Number.isFinite(c.x) ||
        !Number.isFinite(c.z) ||
        !Number.isFinite(c.radius) ||
        !Number.isFinite(c.depth) ||
        (c.radius as number) <= 0 ||
        (c.depth as number) <= 0
      ) {
        continue
      }
      craters.push({
        x: Math.max(-620, Math.min(620, c.x as number)),
        z: Math.max(-620, Math.min(620, c.z as number)),
        radius: Math.max(2.2, Math.min(26, c.radius as number)),
        depth: Math.max(0.45, Math.min(5.2, c.depth as number)),
        mode: c.mode === 'nova' ? 'nova' : 'he',
      })
    }
  }

  const rawOpts = d.options && typeof d.options === 'object' ? (d.options as Partial<OpenWorldSandboxOptions>) : {}
  const options: OpenWorldSandboxOptions = {
    patrolDensity: VALID_PATROL_DENSITIES.has(rawOpts.patrolDensity as OpenWorldPatrolDensity)
      ? (rawOpts.patrolDensity as OpenWorldPatrolDensity)
      : DEFAULT_OPEN_WORLD_OPTIONS.patrolDensity,
    syndicateAggression: VALID_AGGRESSIONS.has(rawOpts.syndicateAggression as OpenWorldAggression)
      ? (rawOpts.syndicateAggression as OpenWorldAggression)
      : DEFAULT_OPEN_WORLD_OPTIONS.syndicateAggression,
    corridorEvents: VALID_CORRIDOR_EVENTS.has(rawOpts.corridorEvents as OpenWorldCorridorEvents)
      ? (rawOpts.corridorEvents as OpenWorldCorridorEvents)
      : DEFAULT_OPEN_WORLD_OPTIONS.corridorEvents,
    freeSandboxRepairs:
      typeof rawOpts.freeSandboxRepairs === 'boolean'
        ? rawOpts.freeSandboxRepairs
        : DEFAULT_OPEN_WORLD_OPTIONS.freeSandboxRepairs,
    redeployStyle: VALID_REDEPLOY_STYLES.has(rawOpts.redeployStyle as OpenWorldRedeployStyle)
      ? (rawOpts.redeployStyle as OpenWorldRedeployStyle)
      : DEFAULT_OPEN_WORLD_OPTIONS.redeployStyle,
    superMobility:
      typeof rawOpts.superMobility === 'boolean' ? rawOpts.superMobility : DEFAULT_OPEN_WORLD_OPTIONS.superMobility,
    overdriveMult: Number.isFinite(rawOpts.overdriveMult)
      ? Math.max(1.0, Math.min(2.0, rawOpts.overdriveMult as number))
      : DEFAULT_OPEN_WORLD_OPTIONS.overdriveMult,
  }

  return {
    schemaVersion: OPEN_WORLD_SAVE_VERSION,
    savedAt: Number.isFinite(d.savedAt) ? (d.savedAt as number) : Date.now(),
    player: {
      x: Math.max(-580, Math.min(580, d.player.x)),
      y: Number.isFinite(d.player.y) ? Math.max(-12, Math.min(180, d.player.y)) : 1.93,
      z: Math.max(-580, Math.min(580, d.player.z)),
      yaw: Number.isFinite(d.player.yaw) ? d.player.yaw : 0,
      archetype,
    },
    warSupplies: Math.max(
      0,
      Math.round(
        Number.isFinite(d.warSupplies)
          ? (d.warSupplies as number)
          : Number.isFinite((d as Record<string, unknown>).omnimatter)
            ? ((d as Record<string, unknown>).omnimatter as number)
            : 0,
      ),
    ),
    elapsedSec: Math.max(0, Number.isFinite(d.elapsedSec) ? (d.elapsedSec as number) : 0),
    kills: Math.max(0, Math.round(Number.isFinite(d.kills) ? (d.kills as number) : 0)),
    raidsRepelled: Math.max(0, Math.round(Number.isFinite(d.raidsRepelled) ? (d.raidsRepelled as number) : 0)),
    basesRepaired: Math.max(0, Math.round(Number.isFinite(d.basesRepaired) ? (d.basesRepaired as number) : 0)),
    bases,
    pois,
    landmarks,
    rallyBeacon,
    patrols,
    craters,
    options,
  }
}

export function saveOpenWorldToStorage(data: OpenWorldSaveData): boolean {
  try {
    if (typeof localStorage === 'undefined') return false
    localStorage.setItem(OPEN_WORLD_SAVE_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

export function loadOpenWorldFromStorage(): OpenWorldSaveData | null {
  try {
    if (typeof localStorage === 'undefined') return null
    const txt = localStorage.getItem(OPEN_WORLD_SAVE_KEY)
    if (!txt) return null
    return validateOpenWorldSave(JSON.parse(txt))
  } catch {
    return null
  }
}

export function hasOpenWorldSave(): boolean {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(OPEN_WORLD_SAVE_KEY)
  } catch {
    return false
  }
}

export function clearOpenWorldSave() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(OPEN_WORLD_SAVE_KEY)
  } catch {}
}

export function parseOpenWorldSaveJson(jsonText: string): OpenWorldSaveData | null {
  try {
    return validateOpenWorldSave(JSON.parse(jsonText))
  } catch {
    return null
  }
}
