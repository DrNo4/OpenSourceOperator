import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Vec, shadow } from './art'
import { range, propModel } from './range'
import {
  ROLES,
  ROLE_ORDER,
  createSoldierTarget,
  disposeSoldier,
  resetSoldierPose,
  type RoleSpec,
  type SoldierRig,
  type SoldierRole,
  type SquadPreset,
} from './soldier'
import { Effects } from './effects'
import { GoreSystem } from './gore'
import { PLAYER_BOT_GROUPS, QUERY_NO_RAGDOLL, Ragdoll } from './ragdoll'
import { archetypeOrder, archetypes, type ArchetypeId, type ArchetypeSpec } from './archetypes'
import { firearms, signatureMeta, type FirearmSpec } from './weapons'
import {
  createAnatomy,
  raycastAnatomy,
  resetAnatomy,
  severedArmCount,
  severedLegCount,
  stanceDrop,
  type AnatomyState,
  type HitZone,
  type LimbZone,
} from './anatomy'

export type VitalOverlayMode = 'bt' | 'always' | 'off'

export const defaults = {
  archetype: 'vanguard' as ArchetypeId,
  squad: 'mixed' as SquadPreset,
  bulletTimeScale: 0.22,
  vitalGrace: 1,
  gore: 1.3,
  vitalOverlay: 'bt' as VitalOverlayMode,
  speed: 5.4,
  sensitivity: 1,
  fov: 68,
  gravity: 21,
  jump: 7.8,
  dash: 7,
  recoil: 1,
  volume: 0.65,
  third: false,
  hostile: false,
  respawn: true,
  god: false,
  hints: true,
  tint: '#ff7824',
  quality: 1,
}

export const step = 1 / 60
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
const supplies = [
  [-5.75, 7.39],
  [-4.42, 7.32],
  [-5.75, 7.39, 1.22],
  [-3.34, 6.88, 0, 1],
  [6.64, 4.55],
  [6.64, 4.55, 1.22],
  [7.9, 4.5],
  [3.86, 5.7, 0, 1],
  [-4, -1.14],
  [-3.04, -1.38, 0, 1],
  [3.65, -6],
  [4.89, -6],
  [3.65, -6, 1.22],
  [-8.3, 13, 0, 1],
  [-8.7, 14],
  [10, 13],
  [11.25, 13],
  [-3.55, -13, 0, 1],
  [11, -4, 0, 1],
]

type Prop = { body: R.RigidBody; model: T.Group; shade: T.Mesh; home: Vec; previous: Vec; thrown: number }

export type HitReport = {
  time: number
  bot: Bot
  role: SoldierRole
  label: string
  zone: HitZone
  lethal: boolean
  grace: boolean
  armorHit: boolean
  armorBroken: boolean
  helmetDeflected: boolean
  severed: boolean
}

export type Bot = {
  body: R.RigidBody
  collider: R.Collider
  model: SoldierRig
  role: SoldierRole
  spec: RoleSpec
  anatomy: AnatomyState
  home: Vec
  shade: T.Mesh
  dead: number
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
  corpseYaw: number
  ragdoll?: Ragdoll
  meleeCooldown: number
}

type Shot = { obj: T.Mesh; vel: Vec; owner?: R.RigidBody; life: number; electric?: boolean; damage?: number }

export class Sandbox {
  world = new R.World({ x: 0, y: -defaults.gravity, z: 0 })
  settings = { ...defaults }
  archetype: ArchetypeSpec = archetypes[defaults.archetype]
  controller = this.world.createCharacterController(0.018)
  player = this.world.createRigidBody(
    R.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z),
  )
  capsule = this.world.createCollider(
    R.ColliderDesc.capsule(0.555, 0.345)
      .setCollisionGroups(PLAYER_BOT_GROUPS)
      .setSolverGroups(PLAYER_BOT_GROUPS),
    this.player,
  )
  fx: Effects
  gore: GoreSystem
  animateRange: (time: number) => void
  props: Prop[] = []
  bots: Bot[] = []
  shots: Shot[] = []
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
  damage = 0
  regen = 0
  clotTimer = 0
  hit = 0
  hitKind: 'flesh' | 'armor' | 'critical' = 'flesh'
  lethal = false
  hitCallout = ''
  hitCalloutTimer = 0
  hitGrace = false
  lastHit?: HitReport

  // 4-slot Arsenal: 0=VX-07 (5.56mm), 1=K-50 (.50 Cal), 2=SG-12 (12ga), 3=Archetype Signature Kit
  kit = 0
  mags = [firearms[0].magSize, firearms[1].magSize, firearms[2].magSize]
  mana = 100
  reload = 0
  attack = 0
  kick = 0
  switchTime = 0
  swing = 0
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
  private queryRay = new R.Ray(new V(), new V())
  private matrixSynced = new Set<Bot>()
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

  constructor(
    public scene: T.Scene,
    public camera: T.PerspectiveCamera,
  ) {
    this.fx = new Effects(scene)
    this.gore = new GoreSystem(scene)
    this.animateRange = range(scene, this.world)
    this.controller.enableAutostep(0.285, 0.17, false)
    this.controller.enableSnapToGround(0.24)
    this.controller.setApplyImpulsesToDynamicBodies(true)
    this.controller.setCharacterMass(15)
    const models = [propModel(false), propModel(true)]
    for (const [x, z, lift = 0, barrel = 0] of supplies) {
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
      const model = models[barrel].clone()
      scene.add(model)
      this.props.push({
        model,
        body,
        home,
        previous: home.clone(),
        shade: shadow(scene, x, z, 2.46, 2.46),
        thrown: 0,
      })
    }
    starts.forEach(([x, z]) => this.addBot(x, z))
    this.reset()
  }

  get ammo() {
    return this.kit < 3 ? this.mags[this.kit] : 0
  }

  currentFirearm(): FirearmSpec {
    return firearms[Math.min(2, Math.max(0, this.kit))]
  }

  effectiveVitalGrace(): number {
    const base = this.kit < 3 ? this.currentFirearm().vitalGrace : 0.12
    return base * this.settings.vitalGrace * this.archetype.vitalGraceMult
  }

  effectiveHeadGrace(): number {
    const base = this.kit < 3 ? this.currentFirearm().headGrace : 0.06
    return base * this.settings.vitalGrace * this.archetype.vitalGraceMult
  }

  setArchetype(id: ArchetypeId, syncTint = true) {
    this.settings.archetype = id
    this.archetype = archetypes[id]
    if (syncTint) this.settings.tint = this.archetype.accentHex
    this.armor = this.archetype.maxArmor
    this.focus = Math.min(this.archetype.btMaxFocus, Math.max(this.focus, this.archetype.btMaxFocus * 0.75))
    this.reload = 0
    this.guarding = false
    this.fx.audio.play(520, 980, 0.18, 0.14, false, 0, true)
    this.say(`${this.archetype.name.toUpperCase()}  /  ${this.archetype.tag}`, 2.1)
  }

  cycleArchetype() {
    const idx = archetypeOrder.indexOf(this.archetype.id)
    const next = archetypeOrder[(idx + 1) % archetypeOrder.length]
    this.setArchetype(next, true)
  }

  toggleBulletTime(force?: boolean) {
    const want = force ?? !this.bulletTime
    if (want === this.bulletTime) return
    if (want && this.focus < 8) {
      this.say('Focus recharging', 0.45)
      return
    }
    this.bulletTime = want
    if (want) {
      this.fx.audio.play(230, 48, 0.42, 0.36, false, 0, true)
      this.fx.audio.play(1100, 140, 0.32, 0.18, true, 0, true)
    } else {
      this.fx.audio.play(72, 310, 0.28, 0.24, false, 0, true)
    }
  }

  toggleHostile(force?: boolean) {
    const next = force ?? !this.settings.hostile
    if (next === this.settings.hostile) return
    this.settings.hostile = next
    if (next) {
      for (let i = 0; i < this.bots.length; i++) {
        const b = this.bots[i]
        if (b.anatomy.alive) b.fire = Math.min(b.fire, 0.45 + i * 0.22)
      }
      this.fx.audio.play(340, 680, 0.14, 0.15, false, 0, true)
      this.fx.audio.play(680, 920, 0.12, 0.12, false, 0.08, true)
      this.say('COMBAT LIVE  /  SOLDIERS ENGAGING', 2.0)
    } else {
      for (const b of this.bots) {
        b.burstLeft = 0
        b.muzzleTimer = 0
        b.model.muzzleFlash.visible = false
      }
      let write = 0
      for (let i = 0; i < this.shots.length; i++) {
        const s = this.shots[i]
        if (s.owner) s.obj.visible = false
        else this.shots[write++] = s
      }
      this.shots.length = write
      this.fx.audio.play(540, 260, 0.16, 0.13, false, 0, true)
      this.say('COMBAT OFF  /  TARGETS PASSIVE', 1.8)
    }
  }

  private roleForIndex(index: number): SoldierRole {
    return this.settings.squad === 'mixed' ? ROLE_ORDER[index % ROLE_ORDER.length] : this.settings.squad
  }

  private removeBot(b: Bot) {
    b.ragdoll?.destroy()
    b.ragdoll = undefined
    this.gore.clearWoundsFor(b.model.root)
    this.world.removeRigidBody(b.body)
    this.scene.remove(b.model.root, b.shade)
    b.marker.remove()
    disposeSoldier(b.model)
    b.shade.geometry.dispose()
  }

  rebuildSquad(preset: SquadPreset) {
    this.settings.squad = preset
    this.lastHit = undefined
    this.matrixSynced.clear()
    // Clear in-flight shots and debris before removing RigidBodies & disposing shared geometries.
    for (const s of this.shots) s.obj.visible = false
    this.shots.length = 0
    this.gore.clear()
    const positions = this.bots.map((b) => [b.home.x, b.home.z] as [number, number])
    const count = Math.max(starts.length, positions.length)
    for (const b of this.bots.splice(0)) this.removeBot(b)
    for (let i = 0; i < count; i++) {
      const [x, z] = positions[i] ?? starts[i]
      this.addBot(x, z, this.roleForIndex(i), i)
    }
    this.world.timestep = step
    this.world.step()
    this.look()
    this.sync()
  }

  addBot(x?: number, z?: number, role?: SoldierRole, slotIndex?: number) {
    if (x === undefined || z === undefined) {
      const point = extra.find(
        ([i, j]) =>
          this.bots.every((b) => b.home.x !== i || b.home.z !== j) &&
          vec(this.player.translation()).distanceTo(new V(i, 1, j)) > 1.5,
      )
      if (!point) return false
      ;[x, z] = point
    }
    const index = slotIndex ?? this.bots.length
    const chosenRole = role ?? this.roleForIndex(index)
    const spec = ROLES[chosenRole]
    const home = new V(x, 0.99, z)
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0.99, z),
    )
    const collider = this.world.createCollider(
      R.ColliderDesc.capsule(0.601, 0.375)
        .setCollisionGroups(PLAYER_BOT_GROUPS)
        .setSolverGroups(PLAYER_BOT_GROUPS),
      body,
    )
    const model = createSoldierTarget(chosenRole, index)
    this.scene.add(model.root)
    const marker = document.createElement('div')
    marker.className = 'marker'
    marker.innerHTML =
      '<div class="limbs"><span></span><span></span><span></span><span></span></div><i class="plateBar"></i><b></b>'
    document.getElementById('markers')!.append(marker)
    const bot: Bot = {
      model,
      role: chosenRole,
      spec,
      anatomy: createAnatomy(spec.plateMax, spec.helmetMax),
      body,
      collider,
      home,
      previous: home.clone(),
      shade: shadow(this.scene, x, z, 1.56, 1.04),
      marker,
      dead: 0,
      fire: 1 + index * 0.34,
      burstLeft: 0,
      burstTimer: 0,
      shootKick: 0,
      muzzleTimer: 0,
      velocity: new V(),
      phase: index * 4,
      corpsePos: home.clone(),
      corpseYaw: 0,
      meleeCooldown: 0,
    }
    this.bots.push(bot)
    this.revive(bot)
    return true
  }

  private revive(b: Bot) {
    b.ragdoll?.destroy()
    b.ragdoll = undefined
    b.body.setEnabled(true)
    b.collider.setEnabled(true)
    b.collider.setCollisionGroups(PLAYER_BOT_GROUPS)
    b.collider.setSolverGroups(PLAYER_BOT_GROUPS)
    b.body.setTranslation(b.home, true)
    b.previous.copy(b.home)
    b.corpsePos.copy(b.home)
    b.velocity.setScalar(0)
    resetAnatomy(b.anatomy)
    b.dead = 0
    b.fire = 1.25 + b.phase * 0.046
    b.burstLeft = 0
    b.burstTimer = 0
    b.shootKick = 0
    b.muzzleTimer = 0
    b.meleeCooldown = 0
    this.gore.clearWoundsFor(b.model.root)
    b.model.root.visible = true
    resetSoldierPose(b.model)
    b.model.head.visible = true
    b.model.headgear.visible = true
    b.model.weapon.visible = true
    b.model.muzzleFlash.visible = false
    b.model.plateIntact.visible = b.spec.plateMax > 0
    b.model.plateDamaged.visible = false
    b.model.arms[0].visible = true
    b.model.arms[1].visible = true
    b.model.legs[0].visible = true
    b.model.legs[1].visible = true
    b.model.stumps.head.visible = false
    b.model.stumps.armR.visible = false
    b.model.stumps.armL.visible = false
    b.model.stumps.legR.visible = false
    b.model.stumps.legL.visible = false
    b.model.openChest.visible = false
    b.model.leftBlaster.visible = false
    this.syncBotPose(b, b.home, true)
  }

  reset() {
    this.release()
    this.effectsReset()
    this.matrixSynced.clear()
    this.time =
      this.worldTime =
      this.stride =
      this.motion =
      this.kills =
      this.vitalKills =
      this.dismemberments =
        0
    this.kit = 0
    this.lastHit = undefined
    for (const b of this.bots.splice(starts.length)) this.removeBot(b)
    for (let i = 0; i < this.bots.length; i++) {
      const wantRole = this.roleForIndex(i)
      if (this.bots[i].role !== wantRole) {
        const home = this.bots[i].home.clone()
        this.removeBot(this.bots[i])
        this.bots.splice(i, 1)
        this.addBot(home.x, home.z, wantRole, i)
        const added = this.bots.pop()!
        this.bots.splice(i, 0, added)
      }
    }
    for (const p of this.props) {
      p.body.setTranslation(p.home, true)
      p.previous.copy(p.home)
      p.body.setRotation(new T.Quaternion(), true)
      p.body.setLinvel(new V(), true)
      p.body.setAngvel(new V(), true)
      p.thrown = 0
    }
    for (const b of this.bots) this.revive(b)
    this.world.timestep = step
    this.world.step()
    this.look()
    this.sync()
  }

  private effectsReset() {
    this.player.setTranslation(spawn, true)
    this.previous.copy(spawn)
    this.velocity.setScalar(0)
    this.rushing.setScalar(0)
    this.held = undefined
    this.aiming = this.guarding = false
    this.yaw = 0
    this.pitch = -0.012
    this.mags = [firearms[0].magSize, firearms[1].magSize, firearms[2].magSize]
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
      this.hitCalloutTimer =
      this.damage =
      this.kick =
      this.swing =
      this.notice =
      this.switchTime =
        0
    this.hitCallout = ''
    this.hitGrace = false
    this.lethal = false
    this.lastHit = undefined
    this.fireLatch = false
    this.jumpBuffer = this.grace = 0
    this.grounded = true
    this.shots = []
    this.fx.clear()
    this.gore.clear()
  }

  release() {
    this.keys.clear()
    this.held = undefined
    this.aiming = this.guarding = false
    this.fireLatch = false
  }

  ray(pos: Vec, dir: Vec, len: number, ignore = this.player) {
    this.queryRay.origin = pos
    this.queryRay.dir = dir
    return this.world.castRay(this.queryRay, len, true, undefined, QUERY_NO_RAGDOLL, undefined, ignore)
  }

  private rayEnvironment(pos: Vec, dir: Vec, len: number) {
    // Player and bots are the only kinematic bodies; exclude ragdoll bones so anatomical OBBs handle corpse hits.
    this.queryRay.origin = pos
    this.queryRay.dir = dir
    return this.world.castRayAndGetNormal(
      this.queryRay,
      len,
      true,
      R.QueryFilterFlags.EXCLUDE_KINEMATIC,
      QUERY_NO_RAGDOLL,
    )
  }

  private aimDirection() {
    const dir = this.target.clone().sub(this.eye)
    return dir.lengthSq() > 1e-8 ? dir.normalize() : this.forward.clone()
  }

  look(p = vec(this.player.translation())) {
    const camera = this.camera
    const bob = this.motion * Math.sin(this.stride * 2) * 0.026
    this.eye.copy(p)
    this.eye.y += 0.753 + bob
    camera.rotation.set(
      this.pitch + this.kick * 0.012 * this.settings.recoil * this.archetype.recoilMult,
      this.yaw,
      0,
      'YXZ',
    )
    camera.getWorldDirection(this.forward)
    camera.position.copy(this.eye)
    if (this.settings.third) {
      const arm = new V(0.76, 0.48, this.aiming ? 1.44 : 3.32).applyQuaternion(camera.quaternion)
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
    const hit = this.ray(camera.position, this.forward, 95)
    this.target.copy(camera.position).addScaledVector(this.forward, hit?.timeOfImpact ?? 95)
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

  private popHeadgear(b: Bot, dir: Vec) {
    if (!b.anatomy.headgearOn) return
    b.anatomy.headgearOn = false
    const vel = dir
      .clone()
      .normalize()
      .multiplyScalar(3.4 + Math.random() * 1.6)
      .add(new V((Math.random() - 0.5) * 1.6, 3.6 + Math.random() * 1.4, (Math.random() - 0.5) * 1.6))
    const rot = new V(7 + Math.random() * 6, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 9)
    this.gore.spawnEquipmentDebris(b.model.headgear, vel, rot, 0.12, 7.5)
    b.model.headgear.visible = false
  }

  private dropWeapon(b: Bot, dir: Vec) {
    if (!b.anatomy.weaponHeld) return
    b.anatomy.weaponHeld = false
    b.model.muzzleFlash.visible = false
    const vel = dir
      .clone()
      .normalize()
      .multiplyScalar(2.1 + Math.random() * 1.4)
      .add(new V((Math.random() - 0.5) * 1.4, 2 + Math.random() * 1, (Math.random() - 0.5) * 1.4))
    const rot = new V((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 8, 4 + Math.random() * 5)
    this.gore.spawnEquipmentDebris(b.model.weapon, vel, rot, 0.06, 7.5)
    b.model.weapon.visible = false
  }

  private recordHitReport(
    b: Bot,
    zone: HitZone,
    opts: {
      lethal?: boolean
      grace?: boolean
      armorHit?: boolean
      armorBroken?: boolean
      helmetDeflected?: boolean
      severed?: boolean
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
      helmetDeflected: !!opts.helmetDeflected,
      severed: !!opts.severed,
    }
  }

  select(i: number) {
    const next = ((i % 4) + 4) % 4
    if (this.kit === next) return
    this.kit = next
    this.switchTime = 0.22
    this.reload = this.swing = 0
    this.aiming = this.guarding = false
    this.fireLatch = false
    this.fx.audio.play(1900, 220, 0.19, 0.115, true)
  }

  key(code: string) {
    this.keys.add(code)
    if (code === 'Fire') this.fireLatch = false
    if (code === 'Space') this.jumpBuffer = 0.15
    if (code === 'KeyV') this.settings.third = !this.settings.third
    if (code === 'KeyH') this.toggleHostile()
    if (code === 'KeyE' || code === 'BulletTime') this.toggleBulletTime()
    if (code === 'KeyC') this.cycleArchetype()
    if (/^Digit[1234]$/.test(code)) this.select(+code[5] - 1)
    if (code === 'KeyR') this.startReload()
    if (code === 'KeyQ' && this.cooldown <= 0) {
      const dir = this.walkDirection()
      const isMeleeSlot = this.kit === 3 && signatureMeta[this.archetype.signature].melee
      if (!dir.lengthSq() || isMeleeSlot) dir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
      const dashDist = this.settings.dash * this.archetype.dashMult
      this.rushing.copy(dir).multiplyScalar(dashDist / 0.2)
      this.dashTime = 0.2
      this.cooldown = this.archetype.id === 'reaper' ? 1.2 : 1.6
      if (this.archetype.id === 'reaper' && this.bulletTime) {
        this.focus = Math.min(this.archetype.btMaxFocus, this.focus + 12)
      }
      this.fx.audio.play(900, 90, 0.38, 0.48, true)
    }
    if (code === 'KeyF') {
      if (this.held) {
        this.held = undefined
        return
      }
      const hit = this.ray(this.eye, this.aimDirection(), 4.7)
      this.held = this.props.find((p) => p.body === hit?.collider.parent())
      if (!this.held) this.say('Aim at a nearby crate or barrel')
    }
    if (code === 'Fire' && this.held) {
      this.held.body.setLinvel(this.forward.clone().multiplyScalar(this.archetype.throwForce), true)
      this.held.thrown = 1.15
      this.held = undefined
      this.keys.delete('Fire')
      this.fx.audio.play(360, 30, 0.24, 0.42, true)
    }
  }

  private startReload() {
    if (this.kit >= 3 || this.reload > 0) return
    const gun = this.currentFirearm()
    if (this.mags[this.kit] >= gun.magSize) return
    this.reload = gun.reloadTime
    this.fx.audio.play(3600, 180, 0.23, 0.18, true)
    this.fx.audio.play(1550, 180, 0.13, 0.29, true, 0.8)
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

  private move(dt: number) {
    const cfg = this.settings
    const arch = this.archetype
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
    const desired = this.walkDirection().multiplyScalar(
      cfg.speed * arch.speedMult * (this.aiming || this.guarding ? 0.53 : sprint ? 1.62 : 1),
    )
    const v = this.velocity
    const accel = 1 - (this.grounded ? 0.68 : 0.918) ** (dt / step)
    v.x += (desired.x - v.x) * accel
    v.z += (desired.z - v.z) * accel
    this.grace = this.grounded ? 0.095 : this.grace - dt
    if (this.jumpBuffer > 0 && this.grace > 0) {
      this.jumpBuffer = this.grace = 0
      v.y = cfg.jump * arch.jumpMult
      this.fx.audio.play(380, 55, 0.25, 0.16, true)
    }
    this.jumpBuffer -= dt
    v.y -= cfg.gravity * arch.gravityMult * dt
    const delta = v.clone().multiplyScalar(dt)
    if (this.dashTime > 0) {
      delta.copy(this.rushing).multiplyScalar(Math.min(dt, this.dashTime))
      delta.y = -0.002
      this.dashTime = this.dashTime <= dt + 1e-6 ? 0 : this.dashTime - dt
      v.y = 0
    }
    const c = this.controller
    c.computeColliderMovement(this.capsule, delta, undefined, QUERY_NO_RAGDOLL)
    const actual = vec(c.computedMovement())
    this.grounded = c.computedGrounded()
    if (this.grounded && v.y < 0) {
      if (v.y < -5) this.fx.audio.play(arch.id === 'juggernaut' ? 140 : 230, 35, 0.26, 0.44, true)
      v.y = 0
    }
    if (v.y > 0 && actual.y < delta.y * 0.5) v.y = 0
    const dest = vec(this.player.translation()).add(actual)
    if (dest.y < -4 || Math.max(Math.abs(dest.x), Math.abs(dest.z)) > 23) {
      this.effectsReset()
      return true
    }
    this.player.setNextKinematicTranslation(dest)
    const last = Math.floor(this.stride / Math.PI)
    const speed = Math.hypot(actual.x, actual.z) / Math.max(1e-4, dt)
    this.motion += ((this.grounded ? Math.min(1, speed * 0.17) : 0) - this.motion) * 0.23
    this.stride += Math.min(9, speed) * dt * 1.76
    if (this.grounded && Math.floor(this.stride / Math.PI) !== last)
      this.fx.audio.play(arch.id === 'juggernaut' ? 280 : 450, 34, 0.17, 0.19, true)
    return false
  }

  private syncBotPose(b: Bot, pos: Vec, updateMatrices = false) {
    const a = b.anatomy
    if (a.alive) {
      const drop = stanceDrop(a)
      b.model.root.position.set(pos.x, pos.y - 0.99 - drop, pos.z)
      // Subtle asymmetric tilt when missing one leg + directional recoil when staggered
      const legTilt = a.severed.legR && !a.severed.legL ? -0.18 : a.severed.legL && !a.severed.legR ? 0.18 : 0
      const stag = Math.min(1, a.stagger * 3.2)
      const jitter = a.electrified > 0 ? Math.sin(this.time * 75 + b.phase) * 0.12 : 0
      b.model.root.rotation.x = 0
      b.model.root.rotation.z = legTilt
      b.model.body.rotation.x = -stag * 0.42 + (drop > 0.6 ? 0.22 : 0) + jitter
      b.model.body.rotation.y = a.torsoTwist * 0.55
      b.model.body.rotation.z = stag * a.staggerDir.x * 0.35 + jitter * 0.8
      b.model.head.rotation.set(a.headSnap.x, a.headSnap.y, a.headSnap.z)
      const aimUp = this.settings.hostile && a.weaponHeld ? 1 : 0
      const kick = b.shootKick * 0.2
      b.model.weaponMount.position.set(
        -0.06 - aimUp * 0.12,
        0.13 + aimUp * 0.14,
        0.29 + aimUp * 0.08 - kick * 0.05,
      )
      b.model.weaponMount.rotation.set(
        0.22 * (1 - aimUp) - kick * 0.22,
        0.52 * (1 - aimUp) - aimUp * 0.08,
        -0.14 * (1 - aimUp),
      )
    } else if (b.ragdoll) {
      b.ragdoll.syncToRig(b.model, 1, updateMatrices)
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
    if (updateMatrices) b.model.root.updateMatrixWorld(true)
  }

  private sprayExitSplatter(point: Vec, dir: Vec, scale: number) {
    const behind = this.rayEnvironment(point.clone().addScaledVector(dir, 0.22), dir, 4.8)
    if (behind) {
      const wallPt = point.clone().addScaledVector(dir, 0.22 + behind.timeOfImpact)
      this.gore.addPool(wallPt, scale, vec(behind.normal))
    }
  }

  private severLimb(b: Bot, zone: LimbZone, dir: Vec, power: number, goreIntensity: number) {
    if (b.anatomy.severed[zone]) return
    b.anatomy.severed[zone] = true
    b.anatomy.limbs[zone] = 0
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
    b.model.stumps[zone].visible = true
    b.ragdoll?.detachPart(zone)

    // If weapon arm (armR) was blown off, drop primary rifle and (if alive) draw left backup sidearm!
    if (zone === 'armR') {
      b.burstLeft = 0
      this.dropWeapon(b, dir)
      if (b.anatomy.alive && !b.anatomy.severed.armL) {
        b.model.leftBlaster.visible = true
      }
    }

    const spurtDir =
      zone === 'armR' ? new V(-1, 0.25, 0.15) : zone === 'armL' ? new V(1, 0.25, 0.15) : new V(0, -0.7, 0.2)
    this.gore.addArterialSpurt(
      b.model.stumps[zone],
      spurtDir,
      0.52,
      goreIntensity,
      this.archetype.electricGore,
    )
    this.gore.spawnSeveredLimb(zone, worldPos, dir, power, b.role)
    this.gore.spray(worldPos, dir, goreIntensity * 1.45, false, this.archetype.electricGore)
    this.gore.addPool(new V(worldPos.x, 0.02, worldPos.z), 0.72)
    this.fx.audio.play(260, 48, 0.34, 0.34, true)
    this.fx.audio.play(740, 180, 0.14, 0.14)
  }

  /**
   * Core Super Soldier Locational Damage Resolution:
   * - Head or Heart/Vitals Core (expanded by caliber hydrostatic shock grace) = INSTANT VITAL KILL + SoF gore!
   * - Any non-vital zone (Arm, Leg, Outer Torso) = ZERO bleedout, instant clotting, stagger, and limb dismemberment!
   */
  private applyAnatomicalHit(
    b: Bot,
    zone: HitZone,
    point: Vec,
    dir: Vec,
    normal: Vec,
    localPoint: Vec,
    opts: {
      limbDamage: number
      stagger: number
      impulse: number
      gorePower: number
      graceKill?: boolean
      decapitate?: boolean
      source?: string
    },
  ) {
    const goreIntensity = opts.gorePower * this.archetype.goreScale * this.settings.gore
    const electric = this.archetype.electricGore

    // Post-mortem gore & live ragdoll physics interaction when shooting a fallen corpse!
    if (!b.anatomy.alive) {
      b.ragdoll?.applyHitImpulse(zone, point, dir, opts.impulse)
      this.gore.spray(point, dir, goreIntensity * 0.9, false, electric)
      if (goreIntensity >= 1.1) this.sprayExitSplatter(point, dir, 0.85)
      if (
        (zone === 'armR' || zone === 'armL' || zone === 'legR' || zone === 'legL') &&
        !b.anatomy.severed[zone]
      ) {
        b.anatomy.limbs[zone] -= opts.limbDamage * this.archetype.limbDamageMult
        if (b.anatomy.limbs[zone] <= 0) {
          this.severLimb(b, zone, dir, opts.impulse, goreIntensity)
        } else {
          const partObj =
            zone === 'armR'
              ? b.model.arms[0]
              : zone === 'armL'
                ? b.model.arms[1]
                : zone === 'legR'
                  ? b.model.legs[0]
                  : b.model.legs[1]
          partObj.updateWorldMatrix(true, false)
          this._invMat.copy(partObj.matrixWorld).invert()
          const localPt = point.clone().applyMatrix4(this._invMat)
          const localNormal = normal.clone().transformDirection(this._invMat).normalize()
          this.gore.attachWound(partObj, localPt, localNormal, 0.85)
        }
      } else if (zone === 'head' && b.anatomy.headIntact && goreIntensity >= 1.1) {
        this.popHeadgear(b, dir)
        b.anatomy.helmetHp = 0
        b.anatomy.headIntact = false
        b.model.head.visible = false
        b.model.stumps.head.visible = true
        b.ragdoll?.detachPart('head')
        this.gore.headPop(point, dir, goreIntensity, electric)
        this.gore.addArterialSpurt(b.model.stumps.head, new V(0, 1, 0), 0.55, goreIntensity, electric)
      } else if (zone === 'vitals' && !b.anatomy.chestRuptured && goreIntensity >= 1.25) {
        b.anatomy.chestRuptured = true
        b.model.openChest.visible = true
        this.gore.spray(point, dir, goreIntensity * 1.25, true, electric)
      } else if (zone === 'torso' || zone === 'vitals') {
        b.model.body.updateWorldMatrix(true, false)
        this._invMat.copy(b.model.body.matrixWorld).invert()
        const localPt = point.clone().applyMatrix4(this._invMat)
        const localNormal = normal.clone().transformDirection(this._invMat).normalize()
        this.gore.attachWound(b.model.body, localPt, localNormal, 0.9)
      }
      this.fx.audio.play(480, 170, 0.1, 0.08)
      return
    }

    if (electric) b.anatomy.electrified = Math.max(b.anatomy.electrified, 0.55)

    // --- BALLISTIC HELMET & HEAVY ARMOR PLATE INTERCEPTION ---
    if (zone === 'head' && b.anatomy.helmetHp > 0 && opts.gorePower < 1.2 && !opts.decapitate) {
      // Armored ballistic helmet deflects light 5.56mm headshot, flies off spinning & exposes bare head!
      b.anatomy.helmetHp = 0
      b.burstLeft = 0
      b.anatomy.stagger = Math.max(b.anatomy.stagger, 0.58)
      b.anatomy.staggerDir.copy(dir).setY(0).normalize()
      b.anatomy.headSnap.set(-0.75, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.35)
      b.velocity.addScaledVector(dir, opts.impulse * 0.8)
      b.fire = Math.max(b.fire, 0.6)
      this.popHeadgear(b, dir)
      this.fx.armorSpall(point, normal, 20, true)
      this.fx.audio.play(1650, 920, 0.17, 0.2)
      this.fx.audio.play(3200, 420, 0.14, 0.2, true)
      this.setHitFeedback('HELMET DEFLECTED · EXPOSED', false, false, 'armor')
      this.recordHitReport(b, 'head', { armorHit: true, armorBroken: true, helmetDeflected: true })
      return
    }

    if (zone === 'vitals' && b.anatomy.plateHp > 0 && opts.gorePower < b.spec.platePenThreshold) {
      // Level IV ballistic plate stops light rifle heart-core round until shattered!
      b.anatomy.plateHp = Math.max(0, b.anatomy.plateHp - 48)
      b.burstLeft = 0
      const broken = b.anatomy.plateHp === 0
      if (broken) {
        b.model.plateIntact.visible = false
        b.model.plateDamaged.visible = true
      }
      b.anatomy.stagger = Math.max(b.anatomy.stagger, 0.48)
      b.anatomy.staggerDir.copy(dir).setY(0).normalize()
      b.anatomy.headSnap.set(0.35, 0, 0)
      b.velocity.addScaledVector(dir, opts.impulse * 0.9)
      b.fire = Math.max(b.fire, 0.45)
      this.fx.armorSpall(point, normal, broken ? 24 : 14, broken)
      this.fx.audio.play(broken ? 980 : 1220, broken ? 190 : 340, broken ? 0.22 : 0.12, broken ? 0.24 : 0.15)
      this.fx.audio.play(broken ? 2600 : 1900, 240, broken ? 0.24 : 0.1, broken ? 0.28 : 0.14, true)
      this.setHitFeedback(
        broken ? 'PLATE SHATTERED · VITALS EXPOSED' : 'ARMOR PLATE STOPPED ROUND',
        false,
        false,
        'armor',
      )
      this.recordHitReport(b, 'vitals', { armorHit: true, armorBroken: broken })
      return
    }

    // --- LETHAL VITAL HIT (HEAD OR HEART/STERNUM CORE) ---
    if (zone === 'head' || zone === 'vitals') {
      b.anatomy.alive = false
      b.dead = 7.5
      b.burstLeft = 0
      b.muzzleTimer = 0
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
      const facing = new V(Math.sin(b.corpseYaw), 0, Math.cos(b.corpseYaw))
      b.anatomy.corpseDir = dir.dot(facing) > 0 ? -1 : 1
      b.anatomy.corpseRoll = (Math.random() - 0.5) * 0.55

      // Ensure visual pose & world matrices reflect the exact instant of death before spawning the ragdoll!
      b.model.root.updateMatrixWorld(true)
      this.dropWeapon(b, dir)
      this.kills++
      this.vitalKills++
      // Vital kills refund Bullet Time Focus!
      this.focus = Math.min(this.archetype.btMaxFocus, this.focus + this.archetype.btKillRefund)

      let plateBrokenOnKill = false
      if (zone === 'head') {
        this.popHeadgear(b, dir)
        b.anatomy.helmetHp = 0
        b.anatomy.headSnap.set(-0.85, (Math.random() - 0.5) * 0.4, 0)
        const popHead = opts.decapitate || goreIntensity >= 1.15
        if (popHead) {
          b.anatomy.headIntact = false
          b.model.head.visible = false
          b.model.stumps.head.visible = true
          const neckPos = new V()
          b.model.stumps.head.getWorldPosition(neckPos)
          this.gore.headPop(neckPos, dir, goreIntensity, electric)
          this.gore.addArterialSpurt(b.model.stumps.head, new V(0, 1, 0), 0.65, goreIntensity * 1.1, electric)
          if (opts.decapitate) this.gore.spawnSeveredLimb('head', neckPos, dir, opts.impulse, b.role)
        } else {
          this.gore.spray(point, dir, goreIntensity * 1.45, true, electric)
        }
        this.sprayExitSplatter(point, dir, 1.05)
        this.fx.audio.play(1380, 320, 0.16, 0.16)
        this.fx.audio.play(260, 42, 0.42, 0.4, true)
        this.setHitFeedback(
          opts.decapitate
            ? 'VITAL KILL · DECAPITATION'
            : opts.graceKill
              ? 'VITAL KILL · CRANIAL SHOCK'
              : 'VITAL KILL · HEADSHOT',
          true,
          !!opts.graceKill,
          'critical',
        )
      } else {
        // Center-mass heart/spine vital rupture — shatter any remaining chest plate!
        if (b.anatomy.plateHp > 0) {
          b.anatomy.plateHp = 0
          plateBrokenOnKill = true
          b.model.plateIntact.visible = false
          b.model.plateDamaged.visible = true
          this.fx.armorSpall(point, normal, 22, true)
        }
        b.anatomy.chestRuptured = true
        b.model.openChest.visible = true
        this.gore.spray(point, dir, goreIntensity * 1.5, true, electric)
        this.sprayExitSplatter(point, dir, 1.35)
        this.fx.audio.play(1120, 260, 0.18, 0.15)
        this.fx.audio.play(220, 36, 0.45, 0.44, true)
        this.setHitFeedback(
          opts.graceKill ? 'VITAL KILL · CALIBER GRACE' : 'VITAL KILL · HEART CORE',
          true,
          !!opts.graceKill,
          'critical',
        )
      }

      // Spawn articulated Rapier3D physics ragdoll from the soldier's exact intact anatomy & live pose!
      b.ragdoll?.destroy()
      b.ragdoll = new Ragdoll(this.world, b.model, b.anatomy, {
        zone,
        hitPoint: point,
        dir,
        impulse: opts.impulse,
        baseVelocity: b.velocity,
        decapitate: opts.decapitate,
      })
      b.ragdoll.getCenter(b.corpsePos)

      this.recordHitReport(b, zone, {
        lethal: true,
        grace: !!opts.graceKill,
        armorHit: plateBrokenOnKill,
        armorBroken: plateBrokenOnKill,
      })

      // Arc-Soldier vital kill discharges a stun arc to nearby enemies!
      if (electric) {
        this.fx.burst(point, 0x52f6ff, 26, 8)
        for (const other of this.bots) {
          if (other === b || !other.anatomy.alive) continue
          const op = vec(other.body.translation())
          if (op.distanceTo(point) < 4.5) {
            other.anatomy.stagger = Math.max(other.anatomy.stagger, 0.55)
            other.anatomy.electrified = 0.75
            this.fx.line(point, op.clone().add(new V(0, 0.3, 0)), 0x62f8ff, 0.025, 0.14)
          }
        }
      }
      return
    }

    // --- NON-VITAL HIT: SUPER SOLDIER RESILIENCE (NO BLEEDOUT, INSTANT CLOT, STAGGER, DISMEMBERMENT!) ---
    b.burstLeft = 0
    b.anatomy.stagger = Math.max(b.anatomy.stagger, opts.stagger * this.archetype.staggerMult)
    b.anatomy.staggerDir.copy(dir).setY(0).normalize()
    b.anatomy.clotFlash = 0.65
    b.anatomy.clotCount++
    b.velocity.addScaledVector(dir, opts.impulse * 0.75)

    // Brief stagger interrupts enemy aim timer slightly
    b.fire = Math.max(b.fire, 0.32 * opts.stagger * this.archetype.staggerMult)

    if (zone === 'torso') {
      // Non-vital outer chest/flank wound — chips chest armor plate if worn, instant clot, zero bleedout!
      let armorHit = false
      let armorBroken = false
      if (b.anatomy.plateHp > 0 && localPoint.y > 0.12) {
        armorHit = true
        b.anatomy.plateHp = Math.max(0, b.anatomy.plateHp - 30)
        armorBroken = b.anatomy.plateHp === 0
        if (armorBroken) {
          b.model.plateIntact.visible = false
          b.model.plateDamaged.visible = true
        }
        this.fx.armorSpall(point, normal, armorBroken ? 22 : 12, armorBroken)
      }
      b.anatomy.torsoTwist = T.MathUtils.clamp(
        b.anatomy.torsoTwist + (localPoint.x >= 0 ? -0.55 : 0.55),
        -0.9,
        0.9,
      )
      b.model.body.updateWorldMatrix(true, false)
      const localNormal = normal
        .clone()
        .transformDirection(this._invMat.copy(b.model.body.matrixWorld).invert())
        .normalize()
      this.gore.attachWound(b.model.body, localPoint, localNormal, 0.95 + Math.min(0.6, opts.gorePower * 0.3))
      this.gore.spray(point, dir, goreIntensity * (armorHit ? 0.65 : 1), false, electric)
      this.fx.audio.play(armorHit ? 1050 : 540, armorHit ? 260 : 210, 0.12, armorHit ? 0.13 : 0.08)
      this.setHitFeedback(
        armorBroken
          ? 'PLATE SHATTERED · CLOTTED'
          : armorHit
            ? 'ARMOR CHIPPED · CLOTTED'
            : 'TORSO WOUND · CLOTTED',
        false,
        false,
        armorHit ? 'armor' : 'flesh',
      )
      this.recordHitReport(b, 'torso', { armorHit, armorBroken })
      return
    }

    // Limb zone: armR, armL, legR, legL
    const limbDmg = opts.limbDamage * this.archetype.limbDamageMult
    b.anatomy.limbs[zone] = Math.max(0, b.anatomy.limbs[zone] - limbDmg)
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

    if (b.anatomy.limbs[zone] <= 0) {
      this.severLimb(b, zone, dir, opts.impulse, goreIntensity)
      this.setHitFeedback(isArm ? 'ARM SEVERED · CLOTTED' : 'LEG SEVERED · CLOTTED', false, false, 'flesh')
      this.recordHitReport(b, zone, { severed: true })
    } else {
      const partObj =
        zone === 'armR'
          ? b.model.arms[0]
          : zone === 'armL'
            ? b.model.arms[1]
            : zone === 'legR'
              ? b.model.legs[0]
              : b.model.legs[1]
      partObj.updateWorldMatrix(true, false)
      const localNormal = normal
        .clone()
        .transformDirection(this._invMat.copy(partObj.matrixWorld).invert())
        .normalize()
      this.gore.attachWound(partObj, localPoint, localNormal, 0.85)
      this.gore.spray(point, dir, goreIntensity * 0.9, false, electric)
      this.fx.audio.play(600, 230, 0.1, 0.07)
      this.setHitFeedback(isArm ? 'ARM WOUND · CLOTTED' : 'LEG WOUND · CLOTTED', false, false, 'flesh')
      this.recordHitReport(b, zone)
    }
  }

  private fireWeapon(gun: FirearmSpec) {
    this.mags[this.kit]--
    this.attack = gun.fireInterval
    this.kick = Math.min(1.8, this.kick * 0.35 + gun.kick)
    this.fireLatch = !gun.auto

    const muzzle = this.eye.clone().add(new V(0.14, -0.13, -0.73).applyQuaternion(this.camera.quaternion))
    const baseDir = this.aimDirection()
    const right = new V(1, 0, 0).applyQuaternion(this.camera.quaternion)
    const camUp = new V(0, 1, 0).applyQuaternion(this.camera.quaternion)

    // Snap local bot poses to exact physics positions (world matrices update lazily per broadphase match)
    for (const b of this.bots) {
      this.syncBotPose(b, this._syncPos.copy(b.body.translation()), false)
    }
    this.matrixSynced.clear()

    const [b0, b1, b2, b3, c0, c1, c2, c3] = gun.sfx
    this.fx.audio.play(b0, b1, b2, b3)
    this.fx.audio.play(c0, c1, c2, c3, true)

    const vitalGrace = this.effectiveVitalGrace()
    const headGrace = this.effectiveHeadGrace()

    // Track multi-pellet shotgun hits per bot so close-range torso bursts trigger combined shock grace!
    const pelletTorsoHits = new Map<
      Bot,
      { count: number; point: Vec; normal: Vec; localPoint: Vec; dir: Vec }
    >()

    for (let p = 0; p < gun.pellets; p++) {
      const dir = baseDir.clone()
      if (gun.pellets > 1) {
        if (p > 0) {
          const sp = this.aiming ? gun.adsSpread : gun.spread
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
          const sp = (this.aiming ? gun.adsSpread : gun.spread) * Math.min(1.5, bloom)
          dir.addScaledVector(right, (Math.random() - 0.5) * sp)
          dir.addScaledVector(camUp, (Math.random() - 0.5) * sp)
          dir.normalize()
        }
      }

      const envHit = this.rayEnvironment(this.eye, dir, 100)
      let bestDist = envHit ? envHit.timeOfImpact : 100
      let bestBot: Bot | undefined
      let bestZoneHit: ReturnType<typeof raycastAnatomy> = null

      for (const b of this.bots) {
        if (b.anatomy.alive) this._fireToBot.copy(b.body.translation())
        else this._fireToBot.copy(b.corpsePos)
        // Fast broadphase sphere reject (wider envelope for prone corpses whose head lies ~1.8m from root)
        this._fireToBot.sub(this.eye)
        const proj = this._fireToBot.dot(dir)
        const pad = b.anatomy.alive ? 1.2 : 2.2
        if (proj < -pad || proj > bestDist + pad) continue
        const perpSq = this._fireToBot.lengthSq() - proj * proj
        if (perpSq > (b.anatomy.alive ? 1.85 : 4.4)) continue

        if (!this.matrixSynced.has(b)) {
          b.model.root.updateMatrixWorld(true)
          this.matrixSynced.add(b)
        }

        const hit = raycastAnatomy(
          this.eye,
          dir,
          bestDist,
          b.model,
          b.anatomy,
          vitalGrace,
          headGrace,
          gun.penetratesLimb,
          true,
        )
        if (hit && hit.distance < bestDist) {
          bestDist = hit.distance
          bestBot = b
          bestZoneHit = hit
        }
      }

      this._fireEnd.copy(this.eye).addScaledVector(dir, bestDist)
      this.fx.line(muzzle, this._fireEnd, this.archetype.tracerColor, gun.tracerWidth, gun.tracerLife)

      if (bestBot && bestZoneHit) {
        if (gun.pellets > 1 && bestZoneHit.zone === 'torso' && bestBot.anatomy.alive) {
          const rec = pelletTorsoHits.get(bestBot)
          if (rec) rec.count++
          else
            pelletTorsoHits.set(bestBot, {
              count: 1,
              point: bestZoneHit.point,
              normal: bestZoneHit.normal,
              localPoint: bestZoneHit.localPoint,
              dir,
            })
        } else {
          this.applyAnatomicalHit(
            bestBot,
            bestZoneHit.zone,
            bestZoneHit.point,
            dir,
            bestZoneHit.normal,
            bestZoneHit.localPoint,
            {
              limbDamage: gun.limbDamage,
              stagger: gun.stagger,
              impulse: gun.impulse,
              gorePower: gun.gorePower,
              graceKill: bestZoneHit.graceKill,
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
        this.fx.burst(
          this._fireEnd,
          this.archetype.electricGore ? 0x62f6ff : 0xffc36a,
          gun.pellets > 1 ? 5 : 10,
          4,
        )
      }
    }

    // Resolve shotgun multi-pellet torso convergence (3+ close pellets rupture vitals via combined hydrostatic shock!)
    for (const [bot, rec] of pelletTorsoHits) {
      if (!bot.anatomy.alive) continue
      const ruptured = rec.count >= 3
      this.applyAnatomicalHit(
        bot,
        ruptured ? 'vitals' : 'torso',
        rec.point,
        rec.dir,
        rec.normal,
        rec.localPoint,
        {
          limbDamage: gun.limbDamage * rec.count,
          stagger: gun.stagger,
          impulse: gun.impulse * Math.min(1.6, 0.5 + rec.count * 0.3),
          gorePower: gun.gorePower * (ruptured ? 1.25 : 0.9),
          graceKill: ruptured,
        },
      )
    }

    this.pitch = Math.min(
      1.45,
      this.pitch + gun.recoilPitch * this.settings.recoil * this.archetype.recoilMult,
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
      decapitate?: boolean
      severLimb?: boolean
      color?: number
      stagger?: number
    } = {},
  ) {
    for (const b of this.bots) {
      if (b.anatomy.alive) this.syncBotPose(b, this._syncPos.copy(b.body.translation()), false)
      else if (b.ragdoll) {
        b.ragdoll.syncToRig(b.model, 1, false)
        b.ragdoll.getCenter(b.corpsePos)
      }
    }
    for (const item of [...this.bots, ...this.props]) {
      if ('anatomy' in item && !item.anatomy.alive) {
        if (item.ragdoll) {
          const center = item.ragdoll.getCenter(new V())
          if (center.distanceTo(pos) <= radius) {
            const unit = center.clone().sub(pos).normalize()
            if (!opts.cone || unit.dot(this.forward) >= 0.44) {
              item.ragdoll.applyBlastImpulse(pos, radius, power * 0.72)
              this.fx.burst(center, opts.color ?? 0xffd461, 8, 4)
            }
          }
        }
        continue
      }
      if (!item.body.isEnabled()) continue
      const center = vec(item.body.translation())
      const d = center.clone().sub(pos)
      const distance = d.length()
      if (distance > radius) continue
      const unit = d.clone().normalize()
      if (opts.cone && unit.dot(this.forward) < 0.44) continue
      const start = pos.clone().addScaledVector(unit, 0.04)
      const hit = this.ray(start, unit, distance)
      if (hit && hit.collider.parent() !== item.body) continue

      const push = unit.clone()
      push.y += 0.38
      push.normalize().multiplyScalar(power)

      if ('anatomy' in item) {
        if (!item.anatomy.alive) continue
        // Determine whether strike hits head/vitals or severs a limb based on vertical aim or close blast!
        const hitPt = center.clone().add(new V(0, 0.25, 0))
        if (opts.lethalClose && (opts.cone || distance < radius * 0.52)) {
          const isHead = opts.decapitate && this.pitch > -0.18
          this.applyAnatomicalHit(
            item,
            isHead ? 'head' : 'vitals',
            hitPt,
            unit,
            unit.clone().negate(),
            new V(0, 0.28, 0.15),
            {
              limbDamage: 160,
              stagger: opts.stagger ?? 0.65,
              impulse: power * 0.85,
              gorePower: 1.75,
              decapitate: opts.decapitate,
            },
          )
        } else {
          // Non-lethal shockwave / glancing cleave: stagger & rip a compromised limb!
          const intactLimbs: LimbZone[] = (['armR', 'armL', 'legR', 'legL'] as LimbZone[]).filter(
            (z) => !item.anatomy.severed[z],
          )
          const targetZone: HitZone =
            opts.severLimb && intactLimbs.length
              ? intactLimbs[Math.floor(Math.random() * intactLimbs.length)]
              : 'torso'
          this.applyAnatomicalHit(
            item,
            targetZone,
            hitPt,
            unit,
            unit.clone().negate(),
            new V(0, 0.05, 0.16),
            {
              limbDamage: opts.severLimb ? 120 : 60,
              stagger: opts.stagger ?? 0.6,
              impulse: power * 0.7,
              gorePower: 1.25,
            },
          )
        }
      } else {
        item.body.applyImpulse(push.multiplyScalar(item.body.mass()), true)
      }
      this.fx.burst(center, opts.color ?? (opts.cone ? 0xffd461 : 0x49edff))
    }
  }

  private slash(rush: boolean) {
    const sig = this.archetype.signature
    this.guarding = false
    if (sig === 'breacher') {
      this.attack = 0.52
      this.swing = 0.38
      this.strikeArea(this.eye, rush ? 4.3 : 3.5, rush ? 16 : 12, {
        cone: true,
        lethalClose: true,
        severLimb: true,
        color: 0xffaa2c,
        stagger: 0.75,
      })
      this.fx.audio.play(160, 28, 0.4, 0.45, true)
      return
    }
    const isKatana = sig === 'katana'
    this.attack = isKatana ? 0.34 : 0.44
    this.swing = 0.38
    const reach = isKatana ? 3.9 : 3.46
    // High aim / rush cleaves head or heart vitals; low aim cleaves limbs!
    const aimLow = !rush && this.pitch < -0.35
    this.strikeArea(this.eye, reach, rush ? 11 : 7.5, {
      cone: true,
      lethalClose: !aimLow,
      decapitate: rush || this.pitch > -0.15,
      severLimb: true,
      color: isKatana ? 0xff4662 : 0x73faff,
      stagger: 0.5,
    })
    this.fx.audio.play(isKatana ? 4200 : 3400, 120, 0.3, 0.28, true)
  }

  private combat(playerDt: number) {
    const fx = this.fx
    if (this.reload > 0) {
      this.reload -= playerDt
      if (this.reload <= 0 && this.kit < 3) {
        this.mags[this.kit] = this.currentFirearm().magSize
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

    if (this.attack > 0 || this.reload > 0 || this.switchTime > 0.11) return

    // Slot 4 Signature Alt-Fire (Arc Nova / Juggernaut Seismic Slam)
    if (this.kit === 3 && this.keys.has('AltFire')) {
      const sig = this.archetype.signature
      if (sig === 'arc' || sig === 'breacher') {
        if (this.mana < 40) {
          this.say('Recharging', 0.18)
          return
        }
        this.attack = 0.82
        this.mana -= 40
        this.kick = 1.2
        this.strikeArea(this.eye, sig === 'breacher' ? 6.8 : 6, sig === 'breacher' ? 18 : 14, {
          cone: false,
          lethalClose: sig === 'breacher',
          severLimb: true,
          color: sig === 'breacher' ? 0xffa629 : 0x22ddff,
          stagger: 0.8,
        })
        fx.burst(
          this.eye.clone().addScaledVector(this.forward, 0.75),
          sig === 'breacher' ? 0xffaa2c : 0x22ddff,
          48,
          16,
        )
        fx.audio.play(sig === 'breacher' ? 130 : 700, 26, 0.76, 0.44, true)
        return
      }
    }

    if (!this.keys.has('Fire')) return

    // Slots 1-3: Firearms (VX-07, K-50 Kodiak, SG-12 Shredder)
    if (this.kit < 3) {
      const gun = this.currentFirearm()
      if (!gun.auto && this.fireLatch) return
      if (this.mags[this.kit] <= 0) {
        this.startReload()
        return
      }
      this.fireWeapon(gun)
      return
    }

    // Slot 4: Signature Kit Primary Attack
    const sig = this.archetype.signature
    if (sig === 'arc') {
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
      fx.audio.play(230, 1140, 0.34, 0.12)
      fx.audio.play(3600, 720, 0.4, 0.15, true)
    } else if (!this.dashTime) {
      this.slash(false)
    }
  }

  private fireSoldierShot(b: Bot, playerTarget: Vec, oneHanded: boolean) {
    b.model.root.updateMatrixWorld(true)
    const muzzle = new V()
    if (!oneHanded && b.anatomy.weaponHeld) {
      b.model.muzzle.getWorldPosition(muzzle)
    } else {
      muzzle.copy(b.body.translation())
      muzzle.y += 0.36 - stanceDrop(b.anatomy)
    }
    const fallbackDir = this._botDir.lengthSq() > 1e-8 ? this._botDir.clone() : new V(0, 0, 1)
    const toTarget = playerTarget.clone().sub(muzzle)
    const dist = toTarget.length()
    const shotDir = dist > 1e-6 ? toTarget.divideScalar(dist) : fallbackDir.clone()
    // If muzzle itself is tucked behind a corner/barrel (ignoring the player capsule), step origin to torso center line
    const obs = this.ray(muzzle, shotDir, Math.min(1.1, dist), b.body)
    if (obs && obs.collider !== this.capsule) {
      muzzle.copy(b.body.translation())
      muzzle.y += 0.4 - stanceDrop(b.anatomy)
      shotDir.copy(playerTarget).sub(muzzle)
      if (shotDir.lengthSq() > 1e-8) shotDir.normalize()
      else shotDir.copy(fallbackDir)
    }
    if (oneHanded) {
      shotDir.x += (Math.random() - 0.5) * 0.08
      shotDir.y += (Math.random() - 0.5) * 0.06
      shotDir.normalize()
    }
    const obj = this.fx.bolt(muzzle, true)
    obj.lookAt(this._projTrail.copy(muzzle).add(shotDir))
    this.shots.push({
      obj,
      vel: shotDir.multiplyScalar(b.spec.shotSpeed),
      owner: b.body,
      life: 3,
      damage: b.spec.shotDamage,
    })
    b.shootKick = 1
    if (!oneHanded && b.anatomy.weaponHeld) {
      b.muzzleTimer = 0.055
      b.model.muzzleFlash.visible = true
    }
    this.fx.soldierShot(b.role)
  }

  private botTick(b: Bot, dt: number) {
    const a = b.anatomy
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
      if (b.ragdoll) {
        const thud = b.ragdoll.update(dt)
        if (thud > 0) this.fx.bodyThud(thud)
        b.ragdoll.getCenter(b.corpsePos)
        if ((b.ragdoll.settled || b.ragdoll.age > 1.2) && !b.ragdoll.poolSpawned) {
          b.ragdoll.poolSpawned = true
          a.corpsePoolSpawned = true
          this.gore.addPool(new V(b.corpsePos.x, 0.02, b.corpsePos.z), 1.38)
          if (!a.headIntact) {
            const neckPt = new V()
            b.model.stumps.head.updateWorldMatrix(true, false)
            b.model.stumps.head.getWorldPosition(neckPt)
            this.gore.addPool(new V(neckPt.x, 0.02, neckPt.z), 0.92)
          }
        }
        b.ragdoll.syncToRig(b.model, 1, false)
      } else {
        // Fallback corpse collapse if no ragdoll exists
        if (a.corpseFall < 1) {
          a.corpseFall = Math.min(1, a.corpseFall + dt * 2.6)
          if (a.corpseFall >= 0.75 && !a.corpsePoolSpawned) {
            a.corpsePoolSpawned = true
            this.gore.addPool(new V(b.corpsePos.x, 0.02, b.corpsePos.z), 1.35)
          }
        }
        this.syncBotPose(b, b.corpsePos)
      }
      b.dead -= dt
      if (b.dead <= 0 && this.settings.respawn && b.home.distanceTo(this.eye) > 2) this.revive(b)
      return
    }

    a.stagger = Math.max(0, a.stagger - dt)
    a.clotFlash = Math.max(0, a.clotFlash - dt)
    a.electrified = Math.max(0, a.electrified - dt)
    b.meleeCooldown = Math.max(0, b.meleeCooldown - dt)

    const pos = this._botPos.copy(b.body.translation())
    const drop = stanceDrop(a)
    const to = this._botTo.copy(this.eye).sub(pos)
    const distance = to.length()
    const dir = this._botDir.copy(to).setY(0).normalize()
    const move = this._botMove.setScalar(0)

    const legsLost = severedLegCount(a)
    const armsLost = severedArmCount(a)
    const legSpeedMult = (legsLost === 0 ? 1 : legsLost === 1 ? 0.42 : 0.08) * b.spec.speedMul
    const staggered = a.stagger > 0.04

    if (this.settings.hostile && !staggered) {
      if (armsLost === 2) {
        b.burstLeft = 0
        // Both arms blown off -> Super Soldier STILL refuses to die and berserk-charges you!
        if (legsLost < 2) {
          move.copy(dir).multiplyScalar(3.4 * legSpeedMult)
        }
        if (distance < 1.9 && b.meleeCooldown <= 0 && !this.settings.god) {
          b.meleeCooldown = 1.15
          this.hurtPlayer(12)
        }
      } else {
        const muzzle = this._botMuzzle.copy(pos)
        muzzle.y += 0.42 - drop
        const playerCenter = this._botAim.copy(this.eye)
        playerCenter.y -= 0.22
        const checkDir = playerCenter.clone().sub(muzzle).normalize()
        const visible = this.ray(muzzle, checkDir, 35, b.body)?.collider.parent() === this.player
        const side = Math.sin(this.worldTime * 1.42 + b.phase)
        move.copy(dir).multiplyScalar((distance > 10 ? 1.84 : distance < 4 ? -1.35 : 0) * legSpeedMult)
        this._botStrafe.set(dir.z, 0, -dir.x)
        move.addScaledVector(this._botStrafe, side * (visible ? 1.63 : 3.1) * legSpeedMult)
        b.fire -= dt
        const oneHanded = a.severed.armR
        if (!visible || oneHanded) {
          b.burstLeft = 0
        }
        if (b.burstLeft > 0) {
          b.burstTimer -= dt
          if (b.burstTimer <= 0) {
            this.fireSoldierShot(b, playerCenter, oneHanded)
            b.burstLeft--
            b.burstTimer = 0.14
          }
        } else if (b.fire <= 0 && visible) {
          const [minCd, randCd] = b.spec.fireCooldown
          b.fire = (oneHanded ? minCd + 0.4 : minCd) + Math.random() * randCd
          this.fireSoldierShot(b, playerCenter, oneHanded)
          if (!oneHanded && b.spec.burst > 1) {
            b.burstLeft = b.spec.burst - 1
            b.burstTimer = 0.14
          }
        }
      }
    } else {
      b.burstLeft = 0
    }

    b.velocity.y -= this.settings.gravity * dt
    move.add(b.velocity)
    const dampXZ = 0.84 ** (dt / step)
    b.velocity.x *= dampXZ
    b.velocity.z *= dampXZ
    this.controller.computeColliderMovement(b.collider, move.multiplyScalar(dt), undefined, QUERY_NO_RAGDOLL)
    if (this.controller.computedGrounded()) b.velocity.y = 0
    const mv = this.controller.computedMovement()
    const dest = this._botDest.set(pos.x + mv.x, pos.y + mv.y, pos.z + mv.z)
    if (dest.y < -4) {
      b.body.setTranslation(b.home, true)
      b.previous.copy(b.home)
      b.velocity.setScalar(0)
      dest.copy(b.home)
    } else {
      b.body.setNextKinematicTranslation(dest)
    }

    b.model.root.rotation.y = Math.atan2(dir.x, dir.z)
    const strideAmp = legsLost === 1 ? 0.35 : legsLost === 2 ? 0 : Math.min(0.59, move.length() * 13)
    const swingR = -Math.sin(this.worldTime * 7 + b.phase) * strideAmp
    const swingL = Math.sin(this.worldTime * 7 + b.phase) * strideAmp
    b.model.legs[0].rotation.x = swingR - a.legBuckle[0] * 0.45
    b.model.legs[1].rotation.x = swingL - a.legBuckle[1] * 0.45
    b.model.shins[0].rotation.x = Math.max(0, -swingR * 0.85) + a.legBuckle[0] * 0.55
    b.model.shins[1].rotation.x = Math.max(0, -swingL * 0.85) + a.legBuckle[1] * 0.55
    b.model.arms[0].rotation.x =
      (this.settings.hostile ? -0.78 : -0.26) + a.armKick[0] * 0.65 - b.shootKick * 0.18
    b.model.arms[1].rotation.x =
      (a.severed.armR && this.settings.hostile ? -0.88 : this.settings.hostile ? -0.68 : -0.22) +
      a.armKick[1] * 0.65 -
      b.shootKick * 0.12
    this.syncBotPose(b, dest, false)
  }

  private hurtPlayer(rawDmg: number) {
    if (this.settings.god) return
    const dmg = Math.max(1, Math.round(rawDmg * this.archetype.damageTakenMult))
    const taken = Math.min(dmg, this.armor)
    this.armor -= taken
    this.health = Math.max(0, this.health - (dmg - taken))
    this.damage = 0.36
    this.regen = 3.5
    this.clotTimer = 2.4
    this.fx.audio.play(260, 65, 0.36, 0.33, true)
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
      const hit = this.ray(pos, dir, len, s.owner)
      if (!hit && s.life > 0) {
        pos.addScaledVector(dir, len)
        if (s.obj.userData.hostile) s.obj.lookAt(this._projTrail.copy(pos).add(dir))
        this._projTrail.copy(pos).addScaledVector(dir, s.owner ? -0.58 : -0.48)
        this.fx.line(pos, this._projTrail, s.owner ? 0xffae42 : 0x51faff, s.owner ? 0.018 : 0.03, 0.075)
        this.shots[write++] = s
        continue
      }
      if (hit) {
        pos.addScaledVector(dir, Math.max(0, hit.timeOfImpact - 0.08))
        this.fx.burst(pos, s.owner ? 0xff4416 : 0x26dcff, 24, 6)
        if (!s.owner) {
          // Player Arc Bolt: direct head/chest impact fries vitals; splash severs limbs & staggers!
          const directBot = this.bots.find((b) => b.body === hit.collider.parent())
          if (directBot && directBot.anatomy.alive) {
            const relY = pos.y - (directBot.body.translation().y - 0.99 - stanceDrop(directBot.anatomy))
            const zone: HitZone = relY > 1.52 ? 'head' : relY > 1.05 ? 'vitals' : 'legR'
            this.applyAnatomicalHit(directBot, zone, pos, dir, dir.clone().negate(), new V(0, 0.25, 0.16), {
              limbDamage: 120,
              stagger: 0.65,
              impulse: 8.5,
              gorePower: 1.5,
            })
          }
          this.strikeArea(pos, 3.2, 10, {
            cone: false,
            lethalClose: false,
            severLimb: true,
            color: 0x3cf4ff,
            stagger: 0.55,
          })
          this.fx.audio.play(150, 22, 0.46, 0.25)
          s.obj.visible = false
          continue
        } else if (hit.collider === this.capsule) {
          const block = this.guarding && dir.dot(this.forward) < -0.18
          if (block) {
            this.fx.audio.play(2000, 780, 0.23, 0.14)
            // Reaper Phantom Katana reflects deflected bolts right back!
            if (this.archetype.signature === 'katana') {
              s.owner = undefined
              s.vel.copy(this.forward).multiplyScalar(28)
              s.life = 2.2
              s.obj.lookAt(this._projTrail.copy(pos).add(this.forward))
              this.say('DEFLECTED', 0.45)
              this.shots[write++] = s
              continue
            }
            s.obj.visible = false
            continue
          }
          this.hurtPlayer(s.damage ?? 14)
          s.obj.visible = false
          continue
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
      this.focus = Math.max(0, this.focus - arch.btDrainRate * step)
      if (this.focus <= 0) this.toggleBulletTime(false)
    } else {
      this.focus = Math.min(arch.btMaxFocus, this.focus + arch.btRechargeRate * step)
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

    const worldDt = step * this.worldScale
    const playerDt = step * this.playerScale
    this.worldTime += worldDt

    this.world.timestep = worldDt
    this.world.gravity.y = -this.settings.gravity
    this.fx.audio.volume = this.settings.volume
    this.fx.audio.pitchScale = T.MathUtils.lerp(1, 0.56, this.bulletTimeBlend)

    this.previous.copy(this.player.translation())
    for (const p of this.props) p.previous.copy(p.body.translation())
    for (const b of this.bots) b.previous.copy(b.body.translation())

    // Keyboard look stays crisp in real time even during Bullet Time
    this.yaw += (+this.keys.has('ArrowLeft') - +this.keys.has('ArrowRight')) * step * 1.92
    this.pitch = T.MathUtils.clamp(
      this.pitch + (+this.keys.has('ArrowUp') - +this.keys.has('ArrowDown')) * step * 1.25,
      -1.47,
      1.47,
    )

    this.attack -= playerDt
    this.switchTime -= step
    this.cooldown -= playerDt
    this.notice -= step
    this.kick *= 0.75 ** (playerDt / step)
    this.hit -= step
    this.hitCalloutTimer -= step
    this.swing -= playerDt
    this.damage -= step
    this.regen -= step
    this.clotTimer -= step

    // Super Soldier player regen: shield recharges + non-lethal flesh wounds clot & stabilize!
    if (this.regen <= 0) this.armor = Math.min(arch.maxArmor, this.armor + step * 12)
    if (this.clotTimer <= 0 && this.health > 0 && this.health < 100) {
      this.health = Math.min(100, this.health + step * arch.clotRate)
    }

    const sig = arch.signature
    this.aiming = this.kit < 3 && this.keys.has('AltFire') && this.reload <= 0 && !this.held
    this.guarding =
      this.kit === 3 && (sig === 'blade' || sig === 'katana') && this.keys.has('AltFire') && this.swing <= 0

    this.look()
    const isMeleeKit = this.kit === 3 && signatureMeta[sig].melee
    const finishingRush = isMeleeKit && !this.held && this.dashTime > 0 && this.dashTime <= playerDt + 1e-6

    const respawned = this.move(playerDt)
    if (respawned) this.look()
    else if (!finishingRush) this.combat(playerDt)
    this.bots.forEach((b) => this.botTick(b, worldDt))
    this.projectiles(worldDt)
    for (const b of this.bots) b.ragdoll?.capturePrevious()
    this.world.step()
    for (const b of this.bots) {
      if (b.ragdoll) {
        b.ragdoll.syncToRig(b.model, 1, false)
        b.ragdoll.getCenter(b.corpsePos)
      }
    }

    // Resolve melee rush at the actual collision-limited endpoint
    if (finishingRush && !respawned) {
      this.look()
      this.slash(true)
    }

    // Thrown heavy props slam into bots with massive kinetic trauma; recover props fallen off the floor
    for (const p of this.props) {
      if (p.body.translation().y < -4) {
        if (this.held === p) this.held = undefined
        p.body.setTranslation(p.home, true)
        p.previous.copy(p.home)
        p.body.setRotation(this._idQuat, true)
        p.body.setLinvel(this._zeroVec, true)
        p.body.setAngvel(this._zeroVec, true)
        p.thrown = 0
        continue
      }
      if (p.thrown <= 0) continue
      p.thrown -= worldDt
      const hit = this.bots.find(
        (b) => b.anatomy.alive && p.body.collider(0).contactCollider(b.collider, 0.06),
      )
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
            limbDamage: 140,
            stagger: 0.8,
            impulse: vel.length() * 0.35,
            gorePower: 1.65,
          },
        )
        p.thrown = 0
      }
    }

    if (this.health <= 0) {
      this.release()
      this.effectsReset()
      this.say('Super Soldier down  /  Respawned', 2.2)
    }

    this.fx.update(worldDt)
    this.gore.update(worldDt)
  }

  // Interpolate positions on high refresh displays, but sample mouse look every frame.
  sync(alpha = 1) {
    this.renderPosition.copy(this.player.translation()).lerp(this.previous, 1 - alpha)
    for (const p of this.props) {
      const pos = p.model.position.copy(p.body.translation()).lerp(p.previous, 1 - alpha)
      p.model.quaternion.copy(p.body.rotation())
      p.shade.position.set(pos.x, 0.014, pos.z)
      p.shade.visible = pos.y < 1.12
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
      if (b.anatomy.alive) {
        const pos = this._syncPos.copy(b.body.translation()).lerp(b.previous, 1 - alpha)
        this.syncBotPose(b, pos, false)
        b.shade.position.set(pos.x, 0.016, pos.z)
        b.shade.visible = pos.y < 1.42
      } else if (b.ragdoll) {
        b.ragdoll.syncToRig(b.model, alpha, false)
        b.ragdoll.getCenter(b.corpsePos)
        b.shade.position.set(b.corpsePos.x, 0.016, b.corpsePos.z)
        b.shade.visible = b.corpsePos.y < 1.6
      } else {
        this.syncBotPose(b, b.corpsePos, false)
        b.shade.position.set(b.corpsePos.x, 0.016, b.corpsePos.z)
        b.shade.visible = true
      }

      // Tactical vital-zone highlight overlays (head + heart core + caliber grace ring!)
      const ov = b.model.vitalOverlay
      const active = showVitals && b.anatomy.alive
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
  }
}
