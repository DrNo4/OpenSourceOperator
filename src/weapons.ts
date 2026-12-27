import type { SignatureKit } from './archetypes'

export type FirearmId = 'vx07' | 'k50' | 'sg12' | 'm90' | 'x4' | 'p42'
export type HeadTrauma = 'intact' | 'pop' | 'decapitate'
export type LimbDismember = 'none' | 'sustained' | 'instant'

export const TOTAL_KITS = 8
export const SABER_KIT = 6

export type FirearmSpec = {
  id: FirearmId
  kit: number
  code: string
  role: string
  caliber: string
  tagline: string
  barColor: string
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
  // Ballistic armor penetration rating (compared against soldier platePenThreshold and helmetPenThreshold).
  armorPen: number
  // Structural damage dealt to a deflecting ballistic helmet before it cracks and crumbles.
  helmetDamage: number
  // Structural torso degradation damage per chest/torso hit (0..100).
  torsoDamage: number
  // Structural damage dealt to limbs (100 = sever threshold when limbDismember permits severing).
  limbDamage: number
  // Limb dismemberment capability: wound/fracture only ('none'), sustained burn/shred ('sustained'), or 1-shot sever ('instant').
  limbDismember: LimbDismember
  // Cranial trauma on lethal / post-mortem headshots: intact entry wound ('intact'), explosive pop ('pop'), or clean sever ('decapitate').
  headTrauma: HeadTrauma
  // Whether lethal heart/vitals shots catastrophically blow open the chest cavity (openChest).
  chestRupture: boolean
  // Max effective range (meters) for multi-pellet catastrophic dismemberment / cranial & thoracic rupture (SG-12).
  dismemberRange?: number
  // Can over-penetrate a severed/struck arm to hit vitals behind it.
  penetratesLimb: boolean
  // Multi-target skewering penetration along full ray path (M-90 Railgun, P-42 Lancet).
  pierceTargets?: boolean
  // Max solid thickness (meters) the round can punch through walls, barriers, crates, barrels & containers.
  pierceBarriers?: number
  // Max number of solid environment/prop obstacles pierced in a single shot.
  maxBarrierPierces?: number
  // Ultra-clean micro-caliber AP: punches a tiny pinhole straight through intact plates/helmets without shattering them.
  cleanArmorPierce?: boolean
  // Directed thermal plasma beam: melts ballistic armor rapidly and cauterizes wounds (X-4 Phaser).
  thermal?: boolean
  // Extra armor-plate melt damage per hit (for thermal weapons).
  armorMelt?: number
  // Ejected casing type ('none' for caseless EM / energy weapons).
  casing: 'rifle' | 'heavy' | 'shotgun' | 'pistol' | 'none'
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
  // Visual blood/ember spray intensity multiplier (does not override weapon dismemberment capability).
  gorePower: number
  // Meat/bone gib chunk scalar (0 = mist & wounds only, 1+ = heavy bone/flesh chunks).
  gibScale: number
  // Whether the gun fires automatically while held.
  auto: boolean
  // Tracer thickness, lifetime & optional override color.
  tracerWidth: number
  tracerLife: number
  tracerColor?: number
  // Audio signature: [bodyStart, bodyEnd, bodyDur, bodyGain, crackStart, crackEnd, crackDur, crackGain]
  sfx: readonly [number, number, number, number, number, number, number, number]
}

export const firearms: readonly FirearmSpec[] = [
  {
    id: 'vx07',
    kit: 0,
    code: 'VX-07',
    role: '5.56 CARBINE',
    caliber: '5.56mm NATO',
    tagline: '5.56mm NATO · PRECISION VITALS',
    barColor: 'var(--orange)',
    magSize: 30,
    fireInterval: 0.1,
    reloadTime: 1.25,
    pellets: 1,
    spread: 0.008,
    adsSpread: 0.0012,
    vitalGrace: 0.015,
    headGrace: 0.01,
    armorPen: 0.9,
    helmetDamage: 34,
    torsoDamage: 24,
    limbDamage: 34,
    limbDismember: 'none',
    headTrauma: 'intact',
    chestRupture: false,
    penetratesLimb: false,
    casing: 'rifle',
    stagger: 0.24,
    impulse: 2.1,
    propImpulse: 30,
    recoilPitch: 0.0055,
    kick: 0.85,
    gorePower: 0.85,
    gibScale: 0.18,
    auto: true,
    tracerWidth: 0.012,
    tracerLife: 0.065,
    sfx: [195, 38, 0.2, 0.32, 5700, 140, 0.24, 0.38],
  },
  {
    id: 'k50',
    kit: 1,
    code: 'K-50 KODIAK',
    role: '.50 CAL DMR',
    caliber: '.50 BMG',
    tagline: '.50 BMG · DISMEMBER & SHOCK GRACE',
    barColor: '#ffc044',
    magSize: 8,
    fireInterval: 0.54,
    reloadTime: 1.65,
    pellets: 1,
    spread: 0.004,
    adsSpread: 0.0004,
    vitalGrace: 0.175,
    headGrace: 0.075,
    armorPen: 1.9,
    helmetDamage: 120,
    torsoDamage: 65,
    limbDamage: 145,
    limbDismember: 'instant',
    headTrauma: 'pop',
    chestRupture: true,
    penetratesLimb: true,
    casing: 'heavy',
    stagger: 0.52,
    impulse: 7.4,
    propImpulse: 78,
    recoilPitch: 0.024,
    kick: 1.65,
    gorePower: 1.85,
    gibScale: 1.15,
    auto: false,
    tracerWidth: 0.026,
    tracerLife: 0.13,
    sfx: [115, 22, 0.44, 0.55, 3600, 68, 0.46, 0.54],
  },
  {
    id: 'sg12',
    kit: 2,
    code: 'SG-12 SHREDDER',
    role: '12-GA SHOTGUN',
    caliber: '12-Gauge Buck',
    tagline: '12-Gauge Buck · CQB LIMB SHREDDER',
    barColor: '#ff5844',
    magSize: 8,
    fireInterval: 0.62,
    reloadTime: 1.55,
    pellets: 8,
    spread: 0.056,
    adsSpread: 0.036,
    vitalGrace: 0.06,
    headGrace: 0.03,
    armorPen: 0.72,
    helmetDamage: 18,
    torsoDamage: 28,
    limbDamage: 38,
    limbDismember: 'sustained',
    headTrauma: 'pop',
    chestRupture: true,
    dismemberRange: 8.5,
    penetratesLimb: false,
    casing: 'shotgun',
    stagger: 0.44,
    impulse: 4.8,
    propImpulse: 18,
    recoilPitch: 0.02,
    kick: 1.45,
    gorePower: 1.45,
    gibScale: 0.95,
    auto: false,
    tracerWidth: 0.011,
    tracerLife: 0.075,
    sfx: [135, 26, 0.34, 0.48, 4800, 82, 0.38, 0.52],
  },
  {
    id: 'm90',
    kit: 4,
    code: 'M-90 RAILGUN',
    role: 'EM LANCE',
    caliber: '14mm Tungsten Sabot',
    tagline: 'HYPERSONIC SLUG · PIERCES ARMOR & SQUADS',
    barColor: '#4cf4ff',
    magSize: 4,
    fireInterval: 0.88,
    reloadTime: 1.9,
    pellets: 1,
    spread: 0.001,
    adsSpread: 0.0001,
    vitalGrace: 0.21,
    headGrace: 0.095,
    armorPen: 2.6,
    helmetDamage: 180,
    torsoDamage: 85,
    limbDamage: 240,
    limbDismember: 'instant',
    headTrauma: 'pop',
    chestRupture: true,
    penetratesLimb: true,
    pierceTargets: true,
    casing: 'none',
    stagger: 0.72,
    impulse: 14.2,
    propImpulse: 135,
    recoilPitch: 0.032,
    kick: 1.8,
    gorePower: 2.35,
    gibScale: 1.35,
    auto: false,
    tracerWidth: 0.044,
    tracerLife: 0.36,
    tracerColor: 0x62f8ff,
    sfx: [860, 42, 0.54, 0.56, 6200, 95, 0.52, 0.48],
  },
  {
    id: 'x4',
    kit: 5,
    code: 'X-4 PHASER',
    role: 'THERMAL BEAM',
    caliber: 'Directed Plasma',
    tagline: 'THERMAL PLASMA · MELTS ARMOR & CAUTERIZES',
    barColor: '#ff7b24',
    magSize: 40,
    fireInterval: 0.085,
    reloadTime: 1.45,
    pellets: 1,
    spread: 0.003,
    adsSpread: 0.0005,
    vitalGrace: 0.085,
    headGrace: 0.045,
    armorPen: 0.8,
    helmetDamage: 64,
    torsoDamage: 30,
    limbDamage: 26,
    limbDismember: 'sustained',
    headTrauma: 'intact',
    chestRupture: false,
    penetratesLimb: false,
    thermal: true,
    armorMelt: 64,
    casing: 'none',
    stagger: 0.32,
    impulse: 2.6,
    propImpulse: 16,
    recoilPitch: 0.003,
    kick: 0.48,
    gorePower: 1.15,
    gibScale: 0.35,
    auto: true,
    tracerWidth: 0.03,
    tracerLife: 0.11,
    tracerColor: 0xff8424,
    sfx: [640, 920, 0.11, 0.24, 3400, 1400, 0.1, 0.18],
  },
  {
    id: 'p42',
    kit: 7,
    code: 'P-42 LANCET',
    role: 'HV-AP PISTOL',
    caliber: '4.2mm Tungsten AP',
    tagline: '4.2mm HV-AP · PIERCES ARMOR & BARRIERS',
    barColor: '#6df5b8',
    magSize: 60,
    fireInterval: 0.125,
    reloadTime: 1.05,
    pellets: 1,
    spread: 0.0022,
    adsSpread: 0.0002,
    vitalGrace: 0.003,
    headGrace: 0.002,
    armorPen: 3.0,
    helmetDamage: 14,
    torsoDamage: 10,
    limbDamage: 16,
    limbDismember: 'none',
    headTrauma: 'intact',
    chestRupture: false,
    penetratesLimb: true,
    pierceTargets: true,
    pierceBarriers: 8.5,
    maxBarrierPierces: 6,
    cleanArmorPierce: true,
    casing: 'pistol',
    stagger: 0.14,
    impulse: 1.15,
    propImpulse: 12,
    recoilPitch: 0.0042,
    kick: 0.58,
    gorePower: 0.42,
    gibScale: 0,
    auto: false,
    tracerWidth: 0.0065,
    tracerLife: 0.095,
    tracerColor: 0xd8fff0,
    sfx: [420, 72, 0.14, 0.28, 7800, 260, 0.16, 0.42],
  },
] as const

export const firearmByKit = new Map<number, FirearmSpec>(firearms.map((f) => [f.kit, f]))

export function firearmForKit(kit: number): FirearmSpec | undefined {
  return firearmByKit.get(kit)
}

export function isFirearmKit(kit: number): boolean {
  return firearmByKit.has(kit)
}

export const saberMeta = {
  code: 'SOLARIS',
  role: 'LIGHTSABER',
  tagline: 'PLASMA CLEAVE · RMB DEFLECT · R FLOURISH',
  barColor: '#48e6ff',
} as const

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
