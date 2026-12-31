export type GrenadeKind = 'frag' | 'he' | 'he_rocket' | 'he_strike' | 'nova'

export type NovaDeliveryMode = 'auto' | 'player' | 'orbit'
export type ResolvedNovaDelivery = 'player' | 'orbit'

export const NOVA_DELIVERY_MODES: readonly { value: NovaDeliveryMode; label: string }[] = [
  { value: 'auto', label: 'Auto (By level)' },
  { value: 'player', label: 'Player rocket-drone' },
  { value: 'orbit', label: 'Orbital drone (Above)' },
] as const

export const GRENADE_ORDER: readonly GrenadeKind[] = ['frag', 'he', 'he_rocket', 'he_strike', 'nova'] as const

export function isDroneGrenade(kind: GrenadeKind): boolean {
  return kind === 'nova' || kind === 'he_rocket' || kind === 'he_strike'
}

export function isHeGrenade(kind: GrenadeKind): boolean {
  return kind === 'he' || kind === 'he_rocket' || kind === 'he_strike'
}

export function fixedDroneDelivery(kind: GrenadeKind): ResolvedNovaDelivery | null {
  if (kind === 'he_rocket') return 'player'
  if (kind === 'he_strike') return 'orbit'
  return null
}

export type GrenadeSupplyMode = 'unlimited' | 'tactical' | '0' | '1' | '2' | '3' | '4' | '6' | '8' | '12'

export const GRENADE_SUPPLY_MODES: readonly { value: GrenadeSupplyMode; label: string }[] = [
  { value: 'unlimited', label: 'Unlimited (∞)' },
  { value: 'tactical', label: 'Tactical (4 Frag · 2 HE ea · 1 Nova)' },
  { value: '1', label: '1 per type' },
  { value: '2', label: '2 per type' },
  { value: '3', label: '3 per type' },
  { value: '4', label: '4 per type' },
  { value: '6', label: '6 per type' },
  { value: '8', label: '8 per type' },
  { value: '12', label: '12 per type' },
  { value: '0', label: '0 (Disabled)' },
] as const

export const TACTICAL_GRENADE_COUNTS: Record<GrenadeKind, number> = {
  frag: 4,
  he: 2,
  he_rocket: 2,
  he_strike: 2,
  nova: 1,
}

export type GrenadeSpec = {
  id: GrenadeKind
  code: string
  shortName: string
  hudTag: string
  tagline: string
  accentColor: string
  accentHex: number
  ledHex: number
  trailHex: number
  icon: '#grenade-frag' | '#grenade-he' | '#grenade-he-rocket' | '#grenade-he-strike' | '#grenade-nova'
  fuse: number
  throwSpeed: number
  throwLoft: number
  /** Wall/obstacle bank-shot bounce retention */
  restitution: number
  /** Wall/obstacle bank-shot tangential velocity retention */
  friction: number
  /** Floor/ground impact bounce retention (controlled settle on target) */
  floorRestitution?: number
  /** Floor/ground impact tangential velocity retention (prevents wild overshoot skips) */
  floorFriction?: number
  warnPad: number
  /** Number of 3D ballistic shrapnel rays for Fragment Grenades */
  fragmentCount?: number
  fragmentRange?: number
}

export const GRENADE_SPECS: Record<GrenadeKind, GrenadeSpec> = {
  frag: {
    id: 'frag',
    code: 'M-67 FRAG',
    shortName: 'FRAG',
    hudTag: 'FRAG',
    tagline: 'SHRAPNEL SPRAY · COVER BLOCKS FRAGMENTS',
    accentColor: '#a6e85c',
    accentHex: 0xa6e85c,
    ledHex: 0xff4622,
    trailHex: 0xff6b2e,
    icon: '#grenade-frag',
    fuse: 2.35,
    throwSpeed: 36.0,
    throwLoft: 2.6,
    restitution: 0.4,
    friction: 0.78,
    floorRestitution: 0.22,
    floorFriction: 0.36,
    warnPad: 6.5,
    fragmentCount: 44,
    fragmentRange: 12.0,
  },
  he: {
    id: 'he',
    code: 'M-99 HE',
    shortName: 'HE',
    hudTag: 'HE',
    tagline: 'HIGH EXPLOSIVE · CONCUSSIVE DEMOLITION',
    accentColor: '#ff7b24',
    accentHex: 0xff7b24,
    ledHex: 0xff921c,
    trailHex: 0xff9c34,
    icon: '#grenade-he',
    fuse: 2.55,
    throwSpeed: 33.5,
    throwLoft: 2.5,
    restitution: 0.34,
    friction: 0.74,
    floorRestitution: 0.16,
    floorFriction: 0.3,
    warnPad: 2.6,
  },
  he_rocket: {
    id: 'he_rocket',
    code: 'M-99R HE ROCKET',
    shortName: 'HE ROCKET',
    hudTag: 'HE ROCKET',
    tagline: 'PLAYER ROCKET-DRONE · CONCUSSIVE HE DEMOLITION',
    accentColor: '#ff9c2a',
    accentHex: 0xff9c2a,
    ledHex: 0xffa634,
    trailHex: 0xffa238,
    icon: '#grenade-he-rocket',
    fuse: 2.55,
    throwSpeed: 33.5,
    throwLoft: 2.5,
    restitution: 0.34,
    friction: 0.74,
    warnPad: 2.8,
  },
  he_strike: {
    id: 'he_strike',
    code: 'M-99S HE STRIKE',
    shortName: 'HE STRIKE',
    hudTag: 'HE STRIKE',
    tagline: 'ORBITAL STRIKE DRONE · CONCUSSIVE HE DEMOLITION',
    accentColor: '#ff5228',
    accentHex: 0xff5228,
    ledHex: 0xff6230,
    trailHex: 0xff6c2c,
    icon: '#grenade-he-strike',
    fuse: 2.55,
    throwSpeed: 33.5,
    throwLoft: 2.5,
    restitution: 0.34,
    friction: 0.74,
    warnPad: 2.8,
  },
  nova: {
    id: 'nova',
    code: 'M-1000 NOVA',
    shortName: 'NOVA',
    hudTag: 'NOVA',
    tagline: 'DRONE-DELIVERED · EXACT SPHERE VAPORIZATION',
    accentColor: '#5cf4ff',
    accentHex: 0x5cf4ff,
    ledHex: 0x72f8ff,
    trailHex: 0x5cf4ff,
    icon: '#grenade-nova',
    fuse: 2.75,
    throwSpeed: 17.6,
    throwLoft: 3.0,
    restitution: 0.4,
    friction: 0.74,
    warnPad: 2.0,
  },
}

export function grenadeSpec(kind: GrenadeKind): GrenadeSpec {
  return GRENADE_SPECS[kind]
}

export function nextGrenadeKind(cur: GrenadeKind): GrenadeKind {
  const idx = GRENADE_ORDER.indexOf(cur)
  return GRENADE_ORDER[(idx + 1) % GRENADE_ORDER.length]
}

export function buildGrenadeInventory(mode: GrenadeSupplyMode): Record<GrenadeKind, number> {
  if (mode === 'unlimited') {
    return {
      frag: Infinity,
      he: Infinity,
      he_rocket: Infinity,
      he_strike: Infinity,
      nova: Infinity,
    }
  }
  if (mode === 'tactical') {
    return { ...TACTICAL_GRENADE_COUNTS }
  }
  const n = Math.max(0, Math.floor(Number(mode) || 0))
  return { frag: n, he: n, he_rocket: n, he_strike: n, nova: n }
}

export function formatGrenadeCount(count: number): string {
  if (!Number.isFinite(count)) return '∞'
  return String(Math.max(0, Math.floor(count)))
}
