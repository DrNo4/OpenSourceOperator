export type ArchetypeId = 'vanguard' | 'juggernaut' | 'arc' | 'reaper'
export type SignatureKit = 'blade' | 'breacher' | 'arc' | 'katana'

export type ArchetypeSpec = {
  id: ArchetypeId
  name: string
  tag: string
  summary: string
  accentHex: string
  accent: number
  suitColor: number
  visorColor: number
  silhouette: 'tactical' | 'heavy' | 'conduit' | 'stealth'
  // Mobility & resilience
  speedMult: number
  jumpMult: number
  dashMult: number
  gravityMult: number
  maxArmor: number
  damageTakenMult: number
  clotRate: number
  throwForce: number
  // Bullet Time (Focus)
  btWorldScale: number
  btPlayerScale: number
  btMaxFocus: number
  btDrainRate: number
  btRechargeRate: number
  btKillRefund: number
  btTint: string
  btVitalBoost: number
  // Ballistics & gore adaptation
  vitalGraceMult: number
  recoilMult: number
  limbDamageMult: number
  goreScale: number
  staggerMult: number
  tracerColor: number
  electricGore: boolean
  // Slot 4 signature kit
  signature: SignatureKit
}

export const archetypeOrder: ArchetypeId[] = ['vanguard', 'juggernaut', 'arc', 'reaper']

export const archetypes: Record<ArchetypeId, ArchetypeSpec> = {
  vanguard: {
    id: 'vanguard',
    name: 'Vanguard',
    tag: 'TACTICAL SOLDIER',
    summary: 'Balanced super-soldier reflexes, crisp optics, and monoblade backup.',
    accentHex: '#ff7824',
    accent: 0xff7824,
    suitColor: 0x48545c,
    visorColor: 0x73faff,
    silhouette: 'tactical',
    speedMult: 1,
    jumpMult: 1,
    dashMult: 1,
    gravityMult: 1,
    maxArmor: 60,
    damageTakenMult: 0.9,
    clotRate: 14,
    throwForce: 28,
    btWorldScale: 0.22,
    btPlayerScale: 0.62,
    btMaxFocus: 100,
    btDrainRate: 21,
    btRechargeRate: 14,
    btKillRefund: 26,
    btTint: 'rgba(56, 178, 224, 0.24)',
    btVitalBoost: 1,
    vitalGraceMult: 1,
    recoilMult: 1,
    limbDamageMult: 1,
    goreScale: 1,
    staggerMult: 1,
    tracerColor: 0xffdc86,
    electricGore: false,
    signature: 'blade',
  },
  juggernaut: {
    id: 'juggernaut',
    name: 'Juggernaut',
    tag: 'HEAVY BREACHER',
    summary: 'Massive caliber shock grace, instant limb-shattering force, and seismic slams.',
    accentHex: '#ffb020',
    accent: 0xffb020,
    suitColor: 0x3b4248,
    visorColor: 0xffb838,
    silhouette: 'heavy',
    speedMult: 0.88,
    jumpMult: 0.94,
    dashMult: 0.92,
    gravityMult: 1.08,
    maxArmor: 100,
    damageTakenMult: 0.55,
    clotRate: 22,
    throwForce: 40,
    btWorldScale: 0.28,
    btPlayerScale: 0.72,
    btMaxFocus: 90,
    btDrainRate: 22,
    btRechargeRate: 13,
    btKillRefund: 22,
    btTint: 'rgba(230, 140, 32, 0.24)',
    btVitalBoost: 0.85,
    vitalGraceMult: 1.35,
    recoilMult: 0.58,
    limbDamageMult: 1.5,
    goreScale: 1.35,
    staggerMult: 1.45,
    tracerColor: 0xffb44c,
    electricGore: false,
    signature: 'breacher',
  },
  arc: {
    id: 'arc',
    name: 'Arc-Soldier',
    tag: 'BIO-ELECTRIC OPS',
    summary: 'Superheated arc rounds sear clots, convulse limbs, and unleash bio-arc blasts.',
    accentHex: '#28d8ff',
    accent: 0x28d8ff,
    suitColor: 0xd0d8de,
    visorColor: 0x45f4ff,
    silhouette: 'conduit',
    speedMult: 1.05,
    jumpMult: 1.14,
    dashMult: 1.06,
    gravityMult: 0.9,
    maxArmor: 70,
    damageTakenMult: 0.85,
    clotRate: 16,
    throwForce: 30,
    btWorldScale: 0.2,
    btPlayerScale: 0.64,
    btMaxFocus: 110,
    btDrainRate: 20,
    btRechargeRate: 17,
    btKillRefund: 28,
    btTint: 'rgba(26, 212, 255, 0.28)',
    btVitalBoost: 1.15,
    vitalGraceMult: 1.12,
    recoilMult: 0.9,
    limbDamageMult: 1.15,
    goreScale: 1.1,
    staggerMult: 1.55,
    tracerColor: 0x72f6ff,
    electricGore: true,
    signature: 'arc',
  },
  reaper: {
    id: 'reaper',
    name: 'Reaper',
    tag: 'REFLEX ASSASSIN',
    summary: 'Deepest bullet time, surgical vital optics, blistering speed, and Phantom Katana.',
    accentHex: '#ff384c',
    accent: 0xff384c,
    suitColor: 0x242830,
    visorColor: 0xff3c52,
    silhouette: 'stealth',
    speedMult: 1.2,
    jumpMult: 1.1,
    dashMult: 1.32,
    gravityMult: 0.96,
    maxArmor: 45,
    damageTakenMult: 1,
    clotRate: 18,
    throwForce: 26,
    btWorldScale: 0.15,
    btPlayerScale: 0.74,
    btMaxFocus: 130,
    btDrainRate: 17,
    btRechargeRate: 16,
    btKillRefund: 35,
    btTint: 'rgba(220, 32, 68, 0.22)',
    btVitalBoost: 1.35,
    vitalGraceMult: 1.08,
    recoilMult: 0.82,
    limbDamageMult: 1.3,
    goreScale: 1.2,
    staggerMult: 1.1,
    tracerColor: 0xff7a86,
    electricGore: false,
    signature: 'katana',
  },
}
