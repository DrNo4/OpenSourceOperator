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

export type OpenWorldSandboxOptions = {
  patrolDensity: OpenWorldPatrolDensity
  syndicateAggression: OpenWorldAggression
  freeSandboxRepairs: boolean
  redeployStyle: OpenWorldRedeployStyle
  superMobility: boolean
  overdriveMult: number
}

export const DEFAULT_OPEN_WORLD_OPTIONS: OpenWorldSandboxOptions = {
  patrolDensity: 'standard',
  syndicateAggression: 'standard',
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
  patrols: SavedVirtualPatrol[]
  craters: TerrainCraterStamp[]
  options: OpenWorldSandboxOptions
}

export function validateOpenWorldSave(raw: unknown): OpenWorldSaveData | null {
  if (!raw || typeof raw !== 'object') return null
  const d = raw as Partial<OpenWorldSaveData>
  if (d.schemaVersion !== OPEN_WORLD_SAVE_VERSION) return null
  if (!d.player || !Number.isFinite(d.player.x) || !Number.isFinite(d.player.z)) return null
  if (!Array.isArray(d.bases) || d.bases.length === 0) return null
  return {
    schemaVersion: OPEN_WORLD_SAVE_VERSION,
    savedAt: Number.isFinite(d.savedAt) ? (d.savedAt as number) : Date.now(),
    player: {
      x: Math.max(-580, Math.min(580, d.player.x)),
      y: Number.isFinite(d.player.y) ? d.player.y : 1.93,
      z: Math.max(-580, Math.min(580, d.player.z)),
      yaw: Number.isFinite(d.player.yaw) ? d.player.yaw : 0,
      archetype: (d.player.archetype as ArchetypeId) || 'vanguard',
    },
    warSupplies: Math.max(0, Math.round(Number(d.warSupplies) || 0)),
    elapsedSec: Math.max(0, Number(d.elapsedSec) || 0),
    kills: Math.max(0, Math.round(Number(d.kills) || 0)),
    raidsRepelled: Math.max(0, Math.round(Number(d.raidsRepelled) || 0)),
    basesRepaired: Math.max(0, Math.round(Number(d.basesRepaired) || 0)),
    bases: d.bases,
    pois: Array.isArray(d.pois) ? d.pois : [],
    patrols: Array.isArray(d.patrols) ? d.patrols : [],
    craters: Array.isArray(d.craters) ? d.craters.slice(0, 180) : [],
    options: {
      ...DEFAULT_OPEN_WORLD_OPTIONS,
      ...(d.options ?? {}),
    },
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
