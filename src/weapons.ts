export type FirearmId = 'vx07' | 'k50' | 'sr01' | 'sg12' | 'm90' | 'x4' | 'p42' | 'm77'
export type SpecialWeaponId = 'saber' | 'katana' | 'breacher' | 'arc' | 'airstrike' | 'novastrike'
export type WeaponId = FirearmId | SpecialWeaponId
export type WeaponCategoryId = 'rifles' | 'sidearms' | 'shotguns' | 'melee' | 'exotic' | 'ordnance'
export type WeaponIconId =
  | '#rifle'
  | '#heavy'
  | '#smartrifle'
  | '#pistol'
  | '#shotgun'
  | '#saber'
  | '#blade'
  | '#fist'
  | '#railgun'
  | '#phaser'
  | '#sawblade'
  | '#fire'
  | '#airstrike'
  | '#novastrike'

export type HeadTrauma = 'intact' | 'pop' | 'decapitate'
export type LimbDismember = 'none' | 'sustained' | 'instant'
export type AmmoModeId =
  | 'standard'
  | 'ap'
  | 'bolter'
  | 'cryo'
  | 'singularity'
  | 'dragons_breath'
  | 'breacher'
  | 'disintegrator'
  | 'saw_diag'
  | 'saw_vert'

export type AmmoModeOverride = {
  id: AmmoModeId
  shortLabel: string
  name: string
  caliber: string
  tagline: string
  barColor: string
  accentColor: string
  opticColor: number
  opticTint: number
  flashColor: number
  flashScale?: number
  magSize: number
  fireInterval: number
  reloadTime: number
  pellets?: number
  spread: number
  adsSpread: number
  vitalGrace: number
  headGrace: number
  armorPen: number
  helmetDamage: number
  torsoDamage: number
  limbDamage: number
  limbDismember: LimbDismember
  headTrauma: HeadTrauma
  chestRupture: boolean
  penetratesLimb: boolean
  pierceTargets?: boolean
  pierceBarriers?: number
  maxBarrierPierces?: number
  cleanArmorPierce?: boolean
  thermal?: boolean
  armorMelt?: number
  casing: 'rifle' | 'heavy' | 'shotgun' | 'pistol' | 'none'
  stagger: number
  impulse: number
  propImpulse: number
  recoilPitch: number
  kick: number
  gorePower: number
  gibScale: number
  auto: boolean
  tracerWidth: number
  tracerLife: number
  tracerColor?: number
}

export type WeaponGroupSpec = {
  id: WeaponCategoryId
  key: number
  label: string
  weapons: readonly WeaponId[]
}

/**
 * Stacked weapon-type hotbar groups (number keys 1..N).
 * Pressing a group's key selects that group; pressing it again cycles through its stacked weapons.
 * Adding new weapons is just adding a spec and placing its ID into a group (or adding a new group).
 */
export const WEAPON_GROUPS: readonly WeaponGroupSpec[] = [
  { id: 'rifles', key: 1, label: 'RIFLES', weapons: ['vx07', 'k50', 'sr01'] },
  { id: 'sidearms', key: 2, label: 'SIDEARMS', weapons: ['p42'] },
  { id: 'shotguns', key: 3, label: 'SHOTGUNS', weapons: ['sg12'] },
  { id: 'melee', key: 4, label: 'MELEE', weapons: ['saber', 'katana', 'breacher'] },
  { id: 'exotic', key: 5, label: 'EXOTIC', weapons: ['m90', 'x4', 'arc', 'm77'] },
  { id: 'ordnance', key: 6, label: 'ORDNANCE', weapons: ['airstrike', 'novastrike'] },
] as const

export const WEAPON_ORDER: readonly WeaponId[] = WEAPON_GROUPS.flatMap((g) => g.weapons)
export const TOTAL_KITS = WEAPON_ORDER.length
export const TOTAL_SLOTS = WEAPON_GROUPS.length

const kitByWeaponId = new Map<WeaponId, number>(WEAPON_ORDER.map((id, idx) => [id, idx]))

export function kitForWeapon(id: WeaponId): number {
  return kitByWeaponId.get(id) ?? 0
}

export const SABER_KIT = kitForWeapon('saber')

type FirearmDef = {
  id: FirearmId
  code: string
  shortName: string
  role: string
  caliber: string
  tagline: string
  barColor: string
  accentColor: string
  icon: WeaponIconId
  wideIcon?: boolean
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
  // Sub-millisecond Omnimatter adaptive synthesis: overrides instant-clotting for instant surgical kill on ANY hit.
  smartLethal?: boolean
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
  // Default mode UI badge & optic/muzzle styling
  standardLabel: string
  opticColor: number
  opticTint: number
  flashColor: number
  // Optional alternate futuristic ammo modes cycled with [B]
  altModes?: readonly AmmoModeOverride[]
}

export type FirearmSpec = FirearmDef & { kit: number }

export type ResolvedFirearmSpec = FirearmSpec & {
  modeId: AmmoModeId
  modeIndex: number
  modeCount: number
  modeShortLabel: string
  modeName: string
  flashScale: number
}

const firearmDefs: readonly FirearmDef[] = [
  {
    id: 'vx07',
    code: 'VX-07',
    shortName: 'VX-07',
    role: '5.56 CARBINE',
    caliber: '5.56mm NATO',
    tagline: '5.56mm NATO · PRECISION VITALS',
    barColor: 'var(--orange)',
    accentColor: '#ff862b',
    icon: '#rifle',
    wideIcon: true,
    // Nanobot-assembled on-the-fly magazine feed: 40x 5.56 STD, 30x dense 5.56 AP, or 12x 18mm Bolter M-RPG.
    magSize: 40,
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
    standardLabel: '5.56 STD',
    opticColor: 0xff4218,
    opticTint: 0x3cb4c8,
    flashColor: 0xffbe42,
    altModes: [
      {
        id: 'ap',
        shortLabel: '5.56 AP',
        name: '5.56mm ARMOR PIERCING',
        caliber: '5.56mm Tungsten AP',
        tagline: '5.56mm AP · DEFEATS LEVEL IV ARMOR & HELMETS',
        barColor: '#4cb8ff',
        accentColor: '#58c4ff',
        opticColor: 0x58d0ff,
        opticTint: 0x3298e8,
        flashColor: 0xb8e6ff,
        flashScale: 1.08,
        magSize: 30,
        fireInterval: 0.105,
        reloadTime: 1.25,
        pellets: 1,
        spread: 0.0065,
        adsSpread: 0.0008,
        vitalGrace: 0.015,
        headGrace: 0.01,
        armorPen: 2.4,
        helmetDamage: 20,
        torsoDamage: 22,
        limbDamage: 30,
        limbDismember: 'none',
        headTrauma: 'intact',
        chestRupture: false,
        penetratesLimb: true,
        cleanArmorPierce: true,
        casing: 'rifle',
        stagger: 0.26,
        impulse: 2.45,
        propImpulse: 34,
        recoilPitch: 0.0062,
        kick: 0.94,
        gorePower: 0.82,
        gibScale: 0.15,
        auto: true,
        tracerWidth: 0.011,
        tracerLife: 0.095,
        tracerColor: 0x68ccff,
      },
      {
        id: 'bolter',
        shortLabel: 'M-RPG',
        name: '18mm BOLTER M-RPG',
        caliber: '18mm Gyrojet M-RPG',
        tagline: '18mm BOLTER M-RPG · EXPLOSIVE SECTION OBLITERATION',
        barColor: '#ff3d24',
        accentColor: '#ff4824',
        opticColor: 0xff2810,
        opticTint: 0xff7c24,
        flashColor: 0xff6218,
        flashScale: 1.38,
        magSize: 12,
        fireInterval: 0.24,
        reloadTime: 1.45,
        pellets: 1,
        spread: 0.011,
        adsSpread: 0.0022,
        vitalGrace: 0.08,
        headGrace: 0.04,
        armorPen: 2.3,
        helmetDamage: 150,
        torsoDamage: 105,
        limbDamage: 190,
        limbDismember: 'instant',
        headTrauma: 'pop',
        chestRupture: true,
        penetratesLimb: false,
        casing: 'heavy',
        stagger: 0.72,
        impulse: 11.5,
        propImpulse: 88,
        recoilPitch: 0.016,
        kick: 1.38,
        gorePower: 2.05,
        gibScale: 1.35,
        auto: true,
        tracerWidth: 0.028,
        tracerLife: 0.14,
        tracerColor: 0xff7c24,
      },
    ],
  },
  {
    id: 'k50',
    code: 'K-50 KODIAK',
    shortName: 'K-50',
    role: '.50 CAL DMR',
    caliber: '.50 BMG',
    tagline: '.50 BMG · DISMEMBER & SHOCK GRACE',
    barColor: '#ffc044',
    accentColor: '#ffc044',
    icon: '#heavy',
    wideIcon: true,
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
    standardLabel: '.50 BMG',
    opticColor: 0xffae26,
    opticTint: 0xffb84d,
    flashColor: 0xffa832,
    altModes: [
      {
        id: 'cryo',
        shortLabel: 'CRYO',
        name: 'ZERO-KELVIN CRYO-STASIS',
        caliber: 'Cryo-Stasis Lance',
        tagline: 'CRYO-STASIS · INSTA-KILL FLASH FREEZE SOLID',
        barColor: '#6af4ff',
        accentColor: '#72f6ff',
        opticColor: 0x76f8ff,
        opticTint: 0x2ec8ff,
        flashColor: 0x86faff,
        flashScale: 1.05,
        magSize: 4,
        fireInterval: 0.78,
        reloadTime: 1.85,
        pellets: 1,
        spread: 0.0025,
        adsSpread: 0.00015,
        vitalGrace: 0.22,
        headGrace: 0.1,
        armorPen: 3.0,
        helmetDamage: 0,
        torsoDamage: 0,
        limbDamage: 0,
        limbDismember: 'none',
        headTrauma: 'intact',
        chestRupture: false,
        penetratesLimb: false,
        casing: 'none',
        stagger: 0,
        impulse: 0,
        propImpulse: 22,
        recoilPitch: 0.016,
        kick: 1.25,
        gorePower: 0,
        gibScale: 0,
        auto: false,
        tracerWidth: 0.024,
        tracerLife: 0.22,
        tracerColor: 0x9cfaff,
      },
    ],
  },
  {
    id: 'sr01',
    code: 'SR-01 ORACLE',
    shortName: 'SR-01',
    role: 'SMART RIFLE',
    caliber: 'OM-Adaptive Dart',
    tagline: 'OMNIMATTER SYNTH · X-RAY OPTIC · UNIVERSAL LETHAL',
    barColor: '#88f4ff',
    accentColor: '#b584ff',
    icon: '#smartrifle',
    wideIcon: true,
    // Solid-state Omnimatter Feed Core: flash-prints bespoke caseless lethal darts right before ignition (~450 RPM).
    magSize: 28,
    fireInterval: 0.133,
    reloadTime: 1.12,
    pellets: 1,
    spread: 0.0032,
    adsSpread: 0.00025,
    vitalGrace: 0.02,
    headGrace: 0.015,
    armorPen: 4.0,
    helmetDamage: 18,
    torsoDamage: 12,
    limbDamage: 18,
    limbDismember: 'none',
    headTrauma: 'intact',
    chestRupture: false,
    penetratesLimb: true,
    pierceTargets: true,
    pierceBarriers: 14.0,
    maxBarrierPierces: 8,
    cleanArmorPierce: true,
    smartLethal: true,
    casing: 'none',
    stagger: 0.18,
    impulse: 2.35,
    propImpulse: 44,
    recoilPitch: 0.0038,
    kick: 0.56,
    gorePower: 1.35,
    gibScale: 0,
    auto: true,
    tracerWidth: 0.0085,
    tracerLife: 0.13,
    tracerColor: 0x9cf8ff,
    sfx: [520, 96, 0.16, 0.32, 7400, 320, 0.18, 0.42],
    standardLabel: 'OM-SYNTH',
    opticColor: 0x76f6ff,
    opticTint: 0x52c8ff,
    flashColor: 0xb4f4ff,
  },
  {
    id: 'sg12',
    code: 'SG-12 SHREDDER',
    shortName: 'SG-12',
    role: '12-GA SHOTGUN',
    caliber: '12-Gauge Buck',
    tagline: '12-Gauge Buck · CQB LIMB SHREDDER',
    barColor: '#ff5844',
    accentColor: '#ff5844',
    icon: '#shotgun',
    wideIcon: true,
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
    standardLabel: '12-GA BUCK',
    opticColor: 0xff3e1a,
    opticTint: 0xff7048,
    flashColor: 0xff8228,
    altModes: [
      {
        id: 'dragons_breath',
        shortLabel: "DRAGON'S BREATH",
        name: "DRAGON'S BREATH MOLTEN SLAG",
        caliber: '12-Ga Magnesium Slag',
        tagline: 'MOLTEN MAGNESIUM SLAG · DEFEATS CLOTTING · MELTS ARMOR & CHARS',
        barColor: '#ff9a1c',
        accentColor: '#ffaa28',
        opticColor: 0xffa820,
        opticTint: 0xff6e18,
        flashColor: 0xffbc38,
        flashScale: 1.48,
        magSize: 6,
        fireInterval: 0.72,
        reloadTime: 1.65,
        pellets: 9,
        spread: 0.088,
        adsSpread: 0.056,
        vitalGrace: 0.05,
        headGrace: 0.025,
        armorPen: 0.85,
        helmetDamage: 48,
        torsoDamage: 34,
        limbDamage: 22,
        limbDismember: 'none',
        headTrauma: 'intact',
        chestRupture: false,
        penetratesLimb: false,
        thermal: true,
        armorMelt: 42,
        casing: 'shotgun',
        stagger: 0.56,
        impulse: 3.4,
        propImpulse: 22,
        recoilPitch: 0.024,
        kick: 1.58,
        gorePower: 1.15,
        gibScale: 0.25,
        auto: false,
        tracerWidth: 0.018,
        tracerLife: 0.14,
        tracerColor: 0xffb832,
      },
      {
        id: 'breacher',
        shortLabel: 'BREACHER SLUG',
        name: '12-GA CSG BREACHER SABOT',
        caliber: '12-Ga Demolition Sabot',
        tagline: 'CSG BREACHER SABOT · CARVES COVER & WALLS · HEAVY KNOCKBACK',
        barColor: '#ff4228',
        accentColor: '#ff5238',
        opticColor: 0xff3b18,
        opticTint: 0xff5a2c,
        flashColor: 0xff9234,
        flashScale: 1.38,
        magSize: 5,
        fireInterval: 0.78,
        reloadTime: 1.72,
        pellets: 1,
        spread: 0.008,
        adsSpread: 0.0014,
        vitalGrace: 0.14,
        headGrace: 0.06,
        armorPen: 2.2,
        helmetDamage: 145,
        torsoDamage: 92,
        limbDamage: 125,
        limbDismember: 'sustained',
        headTrauma: 'pop',
        chestRupture: true,
        penetratesLimb: true,
        casing: 'shotgun',
        stagger: 0.85,
        impulse: 15.2,
        propImpulse: 128,
        recoilPitch: 0.031,
        kick: 1.82,
        gorePower: 1.8,
        gibScale: 1.05,
        auto: false,
        tracerWidth: 0.032,
        tracerLife: 0.16,
        tracerColor: 0xff8c44,
      },
    ],
  },
  {
    id: 'm90',
    code: 'M-90 RAILGUN',
    shortName: 'M-90 RAIL',
    role: 'EM LANCE',
    caliber: '14mm Tungsten Sabot',
    tagline: 'HYPERSONIC SLUG · PIERCES ARMOR & SQUADS',
    barColor: '#4cf4ff',
    accentColor: '#48e6ff',
    icon: '#railgun',
    wideIcon: true,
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
    standardLabel: 'SABOT',
    opticColor: 0x48f6ff,
    opticTint: 0x3cf4ff,
    flashColor: 0x52f6ff,
    altModes: [
      {
        id: 'singularity',
        shortLabel: 'SINGULARITY',
        name: 'GRAV-WELL SINGULARITY',
        caliber: 'Singularity Generator',
        tagline: 'SINGULARITY SLUG · MICRO-BLACK-HOLE IMPLOSION',
        barColor: '#c068ff',
        accentColor: '#c068ff',
        opticColor: 0xc864ff,
        opticTint: 0x7a2eff,
        flashColor: 0xb854ff,
        flashScale: 1.25,
        magSize: 2,
        fireInterval: 1.15,
        reloadTime: 2.1,
        pellets: 1,
        spread: 0.0012,
        adsSpread: 0.0001,
        vitalGrace: 0.16,
        headGrace: 0.08,
        armorPen: 3.0,
        helmetDamage: 180,
        torsoDamage: 120,
        limbDamage: 200,
        limbDismember: 'instant',
        headTrauma: 'pop',
        chestRupture: true,
        penetratesLimb: false,
        pierceTargets: false,
        casing: 'none',
        stagger: 0.85,
        impulse: 4.5,
        propImpulse: 18,
        recoilPitch: 0.036,
        kick: 1.85,
        gorePower: 2.2,
        gibScale: 1.25,
        auto: false,
        tracerWidth: 0.048,
        tracerLife: 0.44,
        tracerColor: 0xc678ff,
      },
    ],
  },
  {
    id: 'x4',
    code: 'X-4 PHASER',
    shortName: 'X-4 PHASER',
    role: 'THERMAL BEAM',
    caliber: 'Directed Plasma',
    tagline: 'THERMAL PLASMA · MELTS ARMOR & CAUTERIZES',
    barColor: '#ff7b24',
    accentColor: '#ff7b24',
    icon: '#phaser',
    wideIcon: true,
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
    standardLabel: 'PLASMA',
    opticColor: 0xff8c24,
    opticTint: 0xff9a44,
    flashColor: 0xff9228,
    altModes: [
      {
        id: 'disintegrator',
        shortLabel: 'DISINTEGRATOR',
        name: 'MAX-SETTING PHASE DISINTEGRATOR',
        caliber: 'Molecular Disruptor',
        tagline: 'MOLECULAR VAPORIZER · SKELETAL FLASH · ZERO CORPSE STEALTH',
        barColor: '#ff48a8',
        accentColor: '#ff56b8',
        opticColor: 0xff4cb8,
        opticTint: 0xb834ff,
        flashColor: 0xff70d0,
        flashScale: 1.45,
        magSize: 4,
        fireInterval: 0.96,
        reloadTime: 1.85,
        pellets: 1,
        spread: 0.0015,
        adsSpread: 0.00015,
        vitalGrace: 0.22,
        headGrace: 0.1,
        armorPen: 3.0,
        helmetDamage: 0,
        torsoDamage: 0,
        limbDamage: 0,
        limbDismember: 'none',
        headTrauma: 'intact',
        chestRupture: false,
        penetratesLimb: false,
        thermal: true,
        armorMelt: 150,
        casing: 'none',
        stagger: 0,
        impulse: 0,
        propImpulse: 28,
        recoilPitch: 0.018,
        kick: 1.32,
        gorePower: 0,
        gibScale: 0,
        auto: false,
        tracerWidth: 0.052,
        tracerLife: 0.34,
        tracerColor: 0xff62c8,
      },
    ],
  },
  {
    id: 'm77',
    code: 'M-77 SAWBLADE',
    shortName: 'SAWBLADE',
    role: 'DISC LAUNCHER',
    caliber: '180mm Monomolecular Disc',
    tagline: 'EXACT-PLANE BISECTION · 3× RICOCHET · RMB LASER BOUNCE · B ANGLE',
    barColor: '#ff5a36',
    accentColor: '#ff6c3c',
    icon: '#sawblade',
    wideIcon: true,
    magSize: 6,
    fireInterval: 0.56,
    reloadTime: 1.55,
    pellets: 1,
    spread: 0.0018,
    adsSpread: 0.0001,
    vitalGrace: 0.14,
    headGrace: 0.07,
    armorPen: 2.8,
    helmetDamage: 180,
    torsoDamage: 140,
    limbDamage: 220,
    limbDismember: 'instant',
    headTrauma: 'decapitate',
    chestRupture: false,
    penetratesLimb: true,
    casing: 'none',
    stagger: 0.55,
    impulse: 7.5,
    propImpulse: 48,
    recoilPitch: 0.018,
    kick: 1.28,
    gorePower: 1.95,
    gibScale: 0.9,
    auto: false,
    tracerWidth: 0.036,
    tracerLife: 0.18,
    tracerColor: 0xff8040,
    sfx: [540, 140, 0.34, 0.44, 5200, 320, 0.32, 0.42],
    standardLabel: 'HORIZ —',
    opticColor: 0xff6c38,
    opticTint: 0xff9448,
    flashColor: 0xff9a44,
    altModes: [
      {
        id: 'saw_diag',
        shortLabel: 'DIAG /',
        name: '45° DIAGONAL CLEAVE PLANE',
        caliber: '180mm Disc · 45° Cleave',
        tagline: '45° DIAGONAL BISECTION · SHOULDER-TO-HIP SLICE · 3× RICOCHET',
        barColor: '#ff962e',
        accentColor: '#ffa83c',
        opticColor: 0xffaa38,
        opticTint: 0xffb850,
        flashColor: 0xffb24c,
        flashScale: 1.05,
        magSize: 6,
        fireInterval: 0.56,
        reloadTime: 1.55,
        pellets: 1,
        spread: 0.0018,
        adsSpread: 0.0001,
        vitalGrace: 0.14,
        headGrace: 0.07,
        armorPen: 2.8,
        helmetDamage: 180,
        torsoDamage: 140,
        limbDamage: 220,
        limbDismember: 'instant',
        headTrauma: 'decapitate',
        chestRupture: false,
        penetratesLimb: true,
        casing: 'none',
        stagger: 0.55,
        impulse: 7.5,
        propImpulse: 48,
        recoilPitch: 0.018,
        kick: 1.28,
        gorePower: 1.95,
        gibScale: 0.9,
        auto: false,
        tracerWidth: 0.036,
        tracerLife: 0.18,
        tracerColor: 0xffa238,
      },
      {
        id: 'saw_vert',
        shortLabel: 'VERT |',
        name: 'VERTICAL SPLIT PLANE',
        caliber: '180mm Disc · Vertical Split',
        tagline: 'VERTICAL BISECTION · CENTER-LINE SPLIT · 3× RICOCHET',
        barColor: '#ff3858',
        accentColor: '#ff4666',
        opticColor: 0xff4262,
        opticTint: 0xff6680,
        flashColor: 0xff6882,
        flashScale: 1.08,
        magSize: 6,
        fireInterval: 0.56,
        reloadTime: 1.55,
        pellets: 1,
        spread: 0.0018,
        adsSpread: 0.0001,
        vitalGrace: 0.14,
        headGrace: 0.07,
        armorPen: 2.8,
        helmetDamage: 180,
        torsoDamage: 140,
        limbDamage: 220,
        limbDismember: 'instant',
        headTrauma: 'decapitate',
        chestRupture: false,
        penetratesLimb: true,
        casing: 'none',
        stagger: 0.55,
        impulse: 7.5,
        propImpulse: 48,
        recoilPitch: 0.018,
        kick: 1.28,
        gorePower: 1.95,
        gibScale: 0.9,
        auto: false,
        tracerWidth: 0.036,
        tracerLife: 0.18,
        tracerColor: 0xff4868,
      },
    ],
  },
  {
    id: 'p42',
    code: 'P-42 LANCET',
    shortName: 'P-42',
    role: 'HV-AP PISTOL',
    caliber: '4.2mm Tungsten AP',
    tagline: '4.2mm HV-AP · PIERCES ARMOR & BARRIERS',
    barColor: '#6df5b8',
    accentColor: '#6df5b8',
    icon: '#pistol',
    wideIcon: true,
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
    standardLabel: '4.2mm AP',
    opticColor: 0x6df5b8,
    opticTint: 0x4ae0a0,
    flashColor: 0xb8ffe8,
  },
] as const

export const firearms: readonly FirearmSpec[] = firearmDefs.map((f) => ({
  ...f,
  kit: kitForWeapon(f.id),
}))

export const firearmByKit = new Map<number, FirearmSpec>(firearms.map((f) => [f.kit, f]))
export const firearmById = new Map<WeaponId, FirearmSpec>(firearms.map((f) => [f.id, f]))

export function firearmForKit(kit: number): FirearmSpec | undefined {
  return firearmByKit.get(kit)
}

export function firearmForWeapon(id: WeaponId): FirearmSpec | undefined {
  return firearmById.get(id)
}

export function isFirearmKit(kit: number): boolean {
  return firearmByKit.has(kit)
}

export function firearmModeCount(gun: FirearmSpec): number {
  return 1 + (gun.altModes?.length ?? 0)
}

function buildResolvedFirearmSpec(gun: FirearmSpec, modeIndex: number): ResolvedFirearmSpec {
  const count = firearmModeCount(gun)
  const idx = ((modeIndex % count) + count) % count
  if (idx === 0 || !gun.altModes?.length) {
    return Object.freeze({
      ...gun,
      modeId: 'standard' as const,
      modeIndex: 0,
      modeCount: count,
      modeShortLabel: gun.standardLabel,
      modeName: gun.caliber,
      flashScale: 1,
    })
  }
  const alt = gun.altModes[idx - 1]
  return Object.freeze({
    ...gun,
    caliber: alt.caliber,
    tagline: alt.tagline,
    barColor: alt.barColor,
    accentColor: alt.accentColor,
    opticColor: alt.opticColor,
    opticTint: alt.opticTint,
    flashColor: alt.flashColor,
    magSize: alt.magSize,
    fireInterval: alt.fireInterval,
    reloadTime: alt.reloadTime,
    pellets: alt.pellets ?? gun.pellets,
    spread: alt.spread,
    adsSpread: alt.adsSpread,
    vitalGrace: alt.vitalGrace,
    headGrace: alt.headGrace,
    armorPen: alt.armorPen,
    helmetDamage: alt.helmetDamage,
    torsoDamage: alt.torsoDamage,
    limbDamage: alt.limbDamage,
    limbDismember: alt.limbDismember,
    headTrauma: alt.headTrauma,
    chestRupture: alt.chestRupture,
    penetratesLimb: alt.penetratesLimb,
    pierceTargets: alt.pierceTargets,
    pierceBarriers: alt.pierceBarriers,
    maxBarrierPierces: alt.maxBarrierPierces,
    cleanArmorPierce: alt.cleanArmorPierce,
    thermal: alt.thermal,
    armorMelt: alt.armorMelt,
    casing: alt.casing,
    stagger: alt.stagger,
    impulse: alt.impulse,
    propImpulse: alt.propImpulse,
    recoilPitch: alt.recoilPitch,
    kick: alt.kick,
    gorePower: alt.gorePower,
    gibScale: alt.gibScale,
    auto: alt.auto,
    tracerWidth: alt.tracerWidth,
    tracerLife: alt.tracerLife,
    tracerColor: alt.tracerColor,
    modeId: alt.id,
    modeIndex: idx,
    modeCount: count,
    modeShortLabel: alt.shortLabel,
    modeName: alt.name,
    flashScale: alt.flashScale ?? 1,
  })
}

// Precomputed O(1) zero-allocation lookup tables for every firearm × ammo mode
const resolvedModesByKit: (readonly ResolvedFirearmSpec[] | undefined)[] = new Array(TOTAL_KITS)
const modeLabelsByKit: (readonly string[] | undefined)[] = new Array(TOTAL_KITS)
for (const gun of firearms) {
  const count = firearmModeCount(gun)
  resolvedModesByKit[gun.kit] = Array.from({ length: count }, (_, idx) => buildResolvedFirearmSpec(gun, idx))
  modeLabelsByKit[gun.kit] = Object.freeze([
    gun.standardLabel,
    ...(gun.altModes?.map((m) => m.shortLabel) ?? []),
  ])
}

export function firearmModeLabels(gun: FirearmSpec): readonly string[] {
  return modeLabelsByKit[gun.kit] ?? [gun.standardLabel]
}

export function resolveFirearmSpec(gun: FirearmSpec, modeIndex = 0): ResolvedFirearmSpec {
  const list = resolvedModesByKit[gun.kit]
  if (!list) return buildResolvedFirearmSpec(gun, modeIndex)
  const count = list.length
  return list[((modeIndex % count) + count) % count]
}

export type WeaponMeta = {
  id: WeaponId
  kit: number
  slot: number
  stackIndex: number
  code: string
  shortName: string
  role: string
  tagline: string
  barColor: string
  accentColor: string
  icon: WeaponIconId
  wideIcon?: boolean
  kind: 'firearm' | 'melee' | 'conduit' | 'designator'
  usesEnergy?: boolean
  canGuard?: boolean
}

type SpecialWeaponMetaDef = {
  code: string
  shortName: string
  role: string
  tagline: string
  barColor: string
  accentColor: string
  icon: WeaponIconId
  kind: 'melee' | 'conduit' | 'designator'
  usesEnergy?: boolean
  canGuard?: boolean
}

const specialWeaponMeta: Record<SpecialWeaponId, SpecialWeaponMetaDef> = {
  saber: {
    code: 'SOLARIS',
    shortName: 'SOLARIS',
    role: 'LIGHTSABER',
    tagline: 'PLASMA CLEAVE · RMB DEFLECT · R FLOURISH',
    barColor: '#48e6ff',
    accentColor: '#48e6ff',
    icon: '#saber',
    kind: 'melee',
    canGuard: true,
  },
  katana: {
    code: 'PHANTOM',
    shortName: 'KATANA',
    role: 'KATANA',
    tagline: 'RAZOR CLEAVE · RMB REFLECTS ROUNDS',
    barColor: '#ff384c',
    accentColor: '#ff384c',
    icon: '#blade',
    kind: 'melee',
    canGuard: true,
  },
  breacher: {
    code: 'TITAN',
    shortName: 'TITAN FIST',
    role: 'SHOCK FIST',
    tagline: 'KINETIC RAM · RMB SEISMIC SLAM',
    barColor: '#ffb020',
    accentColor: '#ffb020',
    icon: '#fist',
    kind: 'melee',
    usesEnergy: true,
  },
  arc: {
    code: 'ARC',
    shortName: 'ARC CONDUIT',
    role: 'CONDUIT',
    tagline: 'BIO-ARC BOLT · RMB NOVA BLAST',
    barColor: 'var(--ice)',
    accentColor: '#28d8ff',
    icon: '#fire',
    kind: 'conduit',
    usesEnergy: true,
  },
  airstrike: {
    code: 'LD-9 VALKYRIE',
    shortName: 'AIR STRIKE',
    role: 'DESIGNATOR',
    tagline: 'LASER DESIGNATOR · LMB CALL AIR STRIKE · RMB OPTICS',
    barColor: '#ff4c2e',
    accentColor: '#ff4c2e',
    icon: '#airstrike',
    kind: 'designator',
  },
  novastrike: {
    code: 'LD-9 NOVA',
    shortName: 'NOVA BOMB',
    role: 'NOVA DRONE',
    tagline: 'NOVA DRONE DESIGNATOR · LMB LAUNCH · B MODE · RMB OPTICS',
    barColor: '#5cf4ff',
    accentColor: '#5cf4ff',
    icon: '#novastrike',
    kind: 'designator',
  },
}

const weaponMetaById = new Map<WeaponId, WeaponMeta>()
for (let slot = 0; slot < WEAPON_GROUPS.length; slot++) {
  const group = WEAPON_GROUPS[slot]
  for (let stackIndex = 0; stackIndex < group.weapons.length; stackIndex++) {
    const id = group.weapons[stackIndex]
    const kit = kitForWeapon(id)
    const gun = firearmById.get(id)
    if (gun) {
      weaponMetaById.set(id, {
        id,
        kit,
        slot,
        stackIndex,
        code: gun.code,
        shortName: gun.shortName,
        role: gun.role,
        tagline: gun.tagline,
        barColor: gun.barColor,
        accentColor: gun.accentColor,
        icon: gun.icon,
        wideIcon: gun.wideIcon,
        kind: 'firearm',
      })
    } else {
      const sp = specialWeaponMeta[id as SpecialWeaponId]
      weaponMetaById.set(id, {
        id,
        kit,
        slot,
        stackIndex,
        ...sp,
      })
    }
  }
}

export const weaponMetas: readonly WeaponMeta[] = WEAPON_ORDER.map((id) => weaponMetaById.get(id)!)

export function weaponById(id: WeaponId): WeaponMeta {
  return weaponMetaById.get(id)!
}

export function weaponForKit(kit: number): WeaponMeta {
  return weaponMetas[((kit % TOTAL_KITS) + TOTAL_KITS) % TOTAL_KITS]
}

export function isMeleeWeapon(id: WeaponId): boolean {
  return weaponById(id).kind === 'melee'
}

export const saberMeta = specialWeaponMeta.saber
