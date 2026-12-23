import type { SignatureKit } from './archetypes'

export type FirearmId = 'vx07' | 'k50' | 'sg12'

export type FirearmSpec = {
  id: FirearmId
  code: string
  role: string
  caliber: string
  magSize: number
  fireInterval: number
  reloadTime: number
  pellets: number
  spread: number
  adsSpread: number
  // Hydrostatic shock / cavity expansion around the vital heart/spine core (meters).
  vitalGrace: number
  // Extra radius around the head for high-caliber skull-shock grace (meters).
  headGrace: number
  // Structural damage dealt to limbs (100 = instant sever).
  limbDamage: number
  // Can over-penetrate a severed/struck arm to hit vitals behind it.
  penetratesLimb: boolean
  // Stagger duration (seconds) on non-vital hit.
  stagger: number
  // Knockback impulse scalar.
  impulse: number
  // Prop impulse on hit.
  propImpulse: number
  // Visual pitch recoil kick.
  recoilPitch: number
  // Viewmodel kick intensity.
  kick: number
  // Gore intensity multiplier (head-pop threshold at >= 1.25).
  gorePower: number
  // Whether the gun fires automatically while held.
  auto: boolean
  // Tracer thickness & lifetime.
  tracerWidth: number
  tracerLife: number
  // Audio signature: [bodyStart, bodyEnd, bodyDur, bodyGain, crackStart, crackEnd, crackDur, crackGain]
  sfx: readonly [number, number, number, number, number, number, number, number]
}

export const firearms: readonly FirearmSpec[] = [
  {
    id: 'vx07',
    code: 'VX-07',
    role: '5.56 CARBINE',
    caliber: '5.56mm NATO',
    magSize: 30,
    fireInterval: 0.1,
    reloadTime: 1.25,
    pellets: 1,
    spread: 0.008,
    adsSpread: 0.0012,
    vitalGrace: 0.015,
    headGrace: 0.01,
    limbDamage: 56,
    penetratesLimb: false,
    stagger: 0.24,
    impulse: 2.1,
    propImpulse: 30,
    recoilPitch: 0.0055,
    kick: 0.85,
    gorePower: 0.9,
    auto: true,
    tracerWidth: 0.012,
    tracerLife: 0.065,
    sfx: [195, 38, 0.2, 0.32, 5700, 140, 0.24, 0.38],
  },
  {
    id: 'k50',
    code: 'K-50 KODIAK',
    role: '.50 CAL DMR',
    caliber: '.50 BMG',
    magSize: 8,
    fireInterval: 0.54,
    reloadTime: 1.65,
    pellets: 1,
    spread: 0.004,
    adsSpread: 0.0004,
    vitalGrace: 0.175,
    headGrace: 0.075,
    limbDamage: 145,
    penetratesLimb: true,
    stagger: 0.52,
    impulse: 7.4,
    propImpulse: 78,
    recoilPitch: 0.024,
    kick: 1.65,
    gorePower: 1.85,
    auto: false,
    tracerWidth: 0.026,
    tracerLife: 0.13,
    sfx: [115, 22, 0.44, 0.55, 3600, 68, 0.46, 0.54],
  },
  {
    id: 'sg12',
    code: 'SG-12 SHREDDER',
    role: '12-GA SHOTGUN',
    caliber: '12-Gauge Buck',
    magSize: 8,
    fireInterval: 0.62,
    reloadTime: 1.55,
    pellets: 8,
    spread: 0.056,
    adsSpread: 0.036,
    vitalGrace: 0.06,
    headGrace: 0.03,
    limbDamage: 42,
    penetratesLimb: false,
    stagger: 0.44,
    impulse: 4.8,
    propImpulse: 18,
    recoilPitch: 0.02,
    kick: 1.45,
    gorePower: 1.45,
    auto: false,
    tracerWidth: 0.011,
    tracerLife: 0.075,
    sfx: [135, 26, 0.34, 0.48, 4800, 82, 0.38, 0.52],
  },
] as const

export type SignatureMeta = {
  code: string
  role: string
  usesEnergy: boolean
  melee: boolean
}

export const signatureMeta: Record<SignatureKit, SignatureMeta> = {
  blade: { code: 'RIFT', role: 'MONOBLADE', usesEnergy: false, melee: true },
  breacher: { code: 'TITAN', role: 'SHOCK FIST', usesEnergy: true, melee: true },
  arc: { code: 'ARC', role: 'CONDUIT', usesEnergy: true, melee: false },
  katana: { code: 'PHANTOM', role: 'KATANA', usesEnergy: false, melee: true },
}
