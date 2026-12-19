import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, type Vec, shadow } from './art'
import { range, propModel } from './range'
import { humanoid } from './models'
import { Effects } from './effects'

export const defaults = {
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
type Bot = {
  body: R.RigidBody
  collider: R.Collider
  model: ReturnType<typeof humanoid>
  home: Vec
  shade: T.Mesh
  hp: number
  dead: number
  fire: number
  velocity: Vec
  phase: number
  marker: HTMLDivElement
  previous: Vec
}
type Shot = { obj: T.Mesh; vel: Vec; owner?: R.RigidBody; life: number }

export class Sandbox {
  world = new R.World({ x: 0, y: -defaults.gravity, z: 0 })
  settings = { ...defaults }
  controller = this.world.createCharacterController(0.018)
  player = this.world.createRigidBody(
    R.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z),
  )
  capsule = this.world.createCollider(R.ColliderDesc.capsule(0.555, 0.345), this.player)
  fx: Effects
  animateRange: (time: number) => void
  props: Prop[] = []
  bots: Bot[] = []
  shots: Shot[] = []
  held?: Prop
  keys = new Set<string>()
  yaw = 0
  pitch = -0.012
  time = 0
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
  health = 100
  armor = 50
  kills = 0
  damage = 0
  regen = 0
  hit = 0
  lethal = false
  kit = 0
  ammo = 30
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
  private jumpBuffer = 0
  private grace = 0
  private geometry = new R.Ball(0.18)
  constructor(
    public scene: T.Scene,
    public camera: T.PerspectiveCamera,
  ) {
    this.fx = new Effects(scene)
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
  addBot(x?: number, z?: number) {
    if (x === undefined || z === undefined) {
      const point = extra.find(
        ([i, j]) =>
          this.bots.every((b) => b.home.x !== i || b.home.z !== j) &&
          vec(this.player.translation()).distanceTo(new V(i, 1, j)) > 1.5,
      )
      if (!point) return false
      ;[x, z] = point
    }
    const home = new V(x, 0.99, z)
    const body = this.world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(x, 0.99, z),
    )
    const collider = this.world.createCollider(R.ColliderDesc.capsule(0.601, 0.375), body)
    const model = humanoid(true)
    this.scene.add(model.root)
    const marker = document.createElement('div')
    marker.className = 'marker'
    marker.innerHTML = '<i></i>'
    document.getElementById('markers')!.append(marker)
    this.bots.push({
      model,
      body,
      collider,
      home,
      previous: home.clone(),
      shade: shadow(this.scene, x, z, 1.78, 1.14),
      marker,
      hp: 100,
      dead: 0,
      fire: 1 + this.bots.length * 0.34,
      velocity: new V(),
      phase: this.bots.length * 4,
    })
    return true
  }
  private revive(b: Bot) {
    b.body.setEnabled(true)
    b.body.setTranslation(b.home, true)
    b.previous.copy(b.home)
    b.velocity.setScalar(0)
    b.hp = 100
    b.dead = 0
    b.fire = 1.25 + b.phase * 0.046
  }
  reset() {
    this.release()
    this.effectsReset()
    this.time = this.stride = this.motion = this.kills = 0
    this.kit = 0
    for (const b of this.bots.splice(starts.length)) {
      this.world.removeRigidBody(b.body)
      this.scene.remove(b.model.root, b.shade)
      b.marker.remove()
      b.model.root.traverse((m) => {
        if (m instanceof T.Mesh) m.geometry.dispose()
      })
      b.shade.geometry.dispose()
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
    this.world.step()
    this.look()
    this.sync()
  }
  private effectsReset() {
    this.player.setTranslation(spawn, true)
    this.previous.copy(spawn)
    this.velocity.setScalar(0)
    this.yaw = 0
    this.pitch = -0.012
    this.ammo = 30
    this.health = this.mana = 100
    this.armor = 50
    this.reload =
      this.dashTime =
      this.cooldown =
      this.attack =
      this.regen =
      this.hit =
      this.damage =
      this.kick =
      this.swing =
      this.notice =
      this.switchTime =
        0
    this.jumpBuffer = this.grace = 0
    this.grounded = true
    this.shots = []
    this.fx.clear()
  }
  release() {
    this.keys.clear()
    this.held = undefined
    this.aiming = this.guarding = false
  }
  ray(pos: Vec, dir: Vec, len: number, ignore = this.player) {
    return this.world.castRay(new R.Ray(pos, dir), len, true, undefined, undefined, undefined, ignore)
  }
  look(p = vec(this.player.translation())) {
    const camera = this.camera
    const bob = this.motion * Math.sin(this.stride * 2) * 0.026
    this.eye.copy(p)
    this.eye.y += 0.753 + bob
    camera.rotation.set(this.pitch + this.kick * 0.012 * this.settings.recoil, this.yaw, 0, 'YXZ')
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
        undefined,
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
  select(i: number) {
    if (this.kit === i) return
    this.kit = i
    this.switchTime = 0.22
    this.reload = this.swing = 0
    this.aiming = this.guarding = false
    this.fx.audio.play(1900, 220, 0.19, 0.115, true)
  }
  key(code: string) {
    this.keys.add(code)
    if (code === 'Space') this.jumpBuffer = 0.15
    if (code === 'KeyV') this.settings.third = !this.settings.third
    if (/^Digit[123]$/.test(code)) this.select(+code[5] - 1)
    if (code === 'KeyR') this.startReload()
    if (code === 'KeyQ' && this.cooldown <= 0) {
      const dir = this.walkDirection()
      if (!dir.lengthSq() || this.kit === 2) dir.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
      this.rushing.copy(dir).multiplyScalar(this.settings.dash / 0.2)
      this.dashTime = 0.2
      this.cooldown = 1.6
      this.fx.audio.play(900, 90, 0.38, 0.48, true)
    }
    if (code === 'KeyF') {
      if (this.held) {
        this.held = undefined
        return
      }
      const hit = this.ray(this.eye, this.target.clone().sub(this.eye).normalize(), 4.7)
      this.held = this.props.find((p) => p.body === hit?.collider.parent())
      if (!this.held) this.say('Aim at a nearby crate or barrel')
    }
    if (code === 'Fire' && this.held) {
      this.held.body.setLinvel(this.forward.clone().multiplyScalar(26), true)
      this.held.thrown = 1
      this.held = undefined
      this.keys.delete('Fire')
      this.fx.audio.play(360, 30, 0.24, 0.42, true)
    }
  }
  private startReload() {
    if (this.kit !== 0 || this.ammo === 30 || this.reload > 0) return
    this.reload = 1.25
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
  private move() {
    const cfg = this.settings
    const sprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
    const desired = this.walkDirection().multiplyScalar(
      cfg.speed * (this.aiming || this.guarding ? 0.53 : sprint ? 1.62 : 1),
    )
    const v = this.velocity
    const accel = this.grounded ? 0.32 : 0.082
    v.x += (desired.x - v.x) * accel
    v.z += (desired.z - v.z) * accel
    this.grace = this.grounded ? 0.095 : this.grace - step
    if (this.jumpBuffer > 0 && this.grace > 0) {
      this.jumpBuffer = this.grace = 0
      v.y = cfg.jump
      this.fx.audio.play(380, 55, 0.25, 0.16, true)
    }
    this.jumpBuffer -= step
    v.y -= cfg.gravity * step
    const delta = v.clone().multiplyScalar(step)
    if (this.dashTime > 0) {
      delta.copy(this.rushing).multiplyScalar(Math.min(step, this.dashTime))
      delta.y = -0.002
      this.dashTime = this.dashTime <= step + 1e-6 ? 0 : this.dashTime - step
      v.y = 0
    }
    const c = this.controller
    c.computeColliderMovement(this.capsule, delta)
    const actual = vec(c.computedMovement())
    this.grounded = c.computedGrounded()
    if (this.grounded && v.y < 0) {
      if (v.y < -5) this.fx.audio.play(230, 40, 0.23, 0.41, true)
      v.y = 0
    }
    if (v.y > 0 && actual.y < delta.y * 0.5) v.y = 0
    const dest = vec(this.player.translation()).add(actual)
    if (dest.y < -4 || Math.max(Math.abs(dest.x), Math.abs(dest.z)) > 23) this.effectsReset()
    else this.player.setNextKinematicTranslation(dest)
    const last = Math.floor(this.stride / Math.PI)
    const speed = Math.hypot(actual.x, actual.z) / step
    this.motion += ((this.grounded ? Math.min(1, speed * 0.17) : 0) - this.motion) * 0.23
    this.stride += Math.min(9, speed) * step * 1.76
    if (this.grounded && Math.floor(this.stride / Math.PI) !== last)
      this.fx.audio.play(450, 38, 0.17, 0.19, true)
  }
  private hurt(b: Bot, amount: number, force: Vec) {
    if (b.hp <= 0) return
    b.hp = Math.max(0, b.hp - amount)
    b.velocity.add(force)
    this.hit = 0.17
    this.lethal = !b.hp
    this.fx.audio.play(this.lethal ? 1200 : 620, this.lethal ? 360 : 250, 0.125, 0.062)
    if (b.hp === 0) {
      b.dead = 4.5
      this.kills++
      b.body.setEnabled(false)
      this.fx.burst(vec(b.body.translation()), 0xff5e16, 38, 6)
      this.fx.audio.play(330, 44, 0.43, 0.44, true)
    }
  }
  private strike(pos: Vec, range: number, damage: number, power: number, cone = false) {
    for (const item of [...this.bots, ...this.props]) {
      if (!item.body.isEnabled()) continue
      const center = vec(item.body.translation())
      const d = center.clone().sub(pos),
        distance = d.length()
      if (distance > range) continue
      if (cone && d.clone().normalize().dot(this.forward) < 0.46) continue
      const start = pos.clone().addScaledVector(d, 0.025)
      const hit = this.ray(start, d.normalize(), distance)
      if (hit && hit.collider.parent() !== item.body) continue
      d.y += 0.46
      d.normalize().multiplyScalar(power)
      if ('hp' in item) this.hurt(item, damage, d)
      else item.body.applyImpulse(d.multiplyScalar(item.body.mass()), true)
      this.fx.burst(center, cone ? 0xffd461 : 0x49edff)
    }
  }
  private combat() {
    const fx = this.fx
    if (this.reload > 0) {
      this.reload -= step
      if (this.reload <= 0) this.ammo = 30
    }
    this.mana = Math.min(100, this.mana + step * 16)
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
    if (this.kit === 1 && this.keys.has('AltFire')) {
      if (this.mana < 40) {
        this.say('Recharging', 0.18)
        return
      }
      this.attack = 0.82
      this.mana -= 40
      this.kick = 1
      this.strike(this.eye, 6, 70, 14)
      fx.burst(this.eye.clone().addScaledVector(this.forward, 0.75), 0x22ddff, 48, 16)
      fx.audio.play(700, 28, 0.76, 0.4, true)
      return
    }
    if (!this.keys.has('Fire')) return
    const dir = this.target.clone().sub(this.eye).normalize()
    if (this.kit === 0) {
      if (!this.ammo) {
        this.startReload()
        return
      }
      this.ammo--
      this.attack = 0.1
      this.kick = 1
      const hit = this.ray(this.eye, dir, 100)
      const end = this.eye.clone().addScaledVector(dir, hit?.timeOfImpact ?? 100)
      const muzzle = this.eye.clone().add(new V(0.14, -0.13, -0.73).applyQuaternion(this.camera.quaternion))
      fx.line(muzzle, end, 0xffdc86)
      fx.audio.play(181, 33, 0.22, 0.34)
      fx.audio.play(5700, 125, 0.3, 0.44, true)
      if (hit) {
        const body = hit.collider.parent()
        const bot = this.bots.find((b) => b.body === body)
        if (bot)
          this.hurt(bot, end.y - bot.body.translation().y > 0.58 ? 100 : 34, dir.clone().multiplyScalar(1.6))
        else if (body?.isDynamic()) body.applyImpulseAtPoint(dir.clone().multiplyScalar(33), end, true)
        fx.burst(end, bot ? 0xff5a21 : 0xffc36a)
      }
      this.pitch = Math.min(1.45, this.pitch + 0.006 * this.settings.recoil)
    } else if (this.kit === 1) {
      if (this.mana < 18) {
        this.say('Recharging', 0.16)
        return
      }
      this.mana -= 18
      this.attack = 0.33
      this.kick = 1
      const obj = fx.bolt(this.eye, false)
      this.shots.push({ obj, vel: dir.multiplyScalar(31), life: 2.6 })
      fx.audio.play(230, 1140, 0.34, 0.12)
      fx.audio.play(3600, 720, 0.4, 0.15, true)
    } else if (!this.dashTime) this.slash(false)
  }
  private slash(rush: boolean) {
    this.guarding = false
    this.attack = 0.44
    this.swing = 0.38
    this.strike(this.eye, 3.46, rush ? 115 : 67, 8, true)
    this.fx.audio.play(3400, 120, 0.34, 0.28, true)
  }
  private botTick(b: Bot) {
    if (!b.hp) {
      b.dead -= step
      if (b.dead <= 0 && this.settings.respawn && b.home.distanceTo(this.eye) > 2) this.revive(b)
      return
    }
    const pos = vec(b.body.translation())
    const to = this.eye.clone().sub(pos)
    const distance = to.length()
    const dir = to.clone().setY(0).normalize()
    const move = new V()
    if (this.settings.hostile) {
      const muzzle = pos.clone()
      muzzle.y += 0.42
      const aim = this.eye.clone().sub(muzzle).normalize()
      const visible = this.ray(muzzle, aim, 35, b.body)?.collider.parent() === this.player
      const side = Math.sin(this.time * 1.42 + b.phase)
      move.copy(dir).multiplyScalar(distance > 10 ? 1.84 : distance < 4 ? -1.35 : 0)
      move.addScaledVector(new V(dir.z, 0, -dir.x), side * (visible ? 1.63 : 3.1))
      b.fire -= step
      if (b.fire <= 0 && visible) {
        b.fire = 1.7 + Math.random() * 1.5
        const obj = this.fx.bolt(muzzle, true)
        this.shots.push({ obj, vel: aim.multiplyScalar(13), owner: b.body, life: 3 })
        this.fx.audio.play(510, 120, 0.3, 0.061)
      }
    }
    b.velocity.y -= this.settings.gravity * step
    move.add(b.velocity)
    b.velocity.x *= 0.84
    b.velocity.z *= 0.84
    this.controller.computeColliderMovement(b.collider, move.multiplyScalar(step))
    if (this.controller.computedGrounded()) b.velocity.y = 0
    const dest = pos.add(vec(this.controller.computedMovement()))
    b.body.setNextKinematicTranslation(dest)
    b.model.root.rotation.y = Math.atan2(dir.x, dir.z)
    b.model.legs.forEach(
      (l, i) =>
        (l.rotation.x =
          (i ? 1 : -1) * Math.sin(this.time * 7 + b.phase) * Math.min(0.59, move.length() * 13)),
    )
    b.model.arms[0].rotation.x = this.settings.hostile ? -0.84 : -0.22
  }
  private projectiles() {
    this.shots = this.shots.filter((s) => {
      s.life -= step
      const dir = s.vel.clone().normalize(),
        len = s.vel.length() * step
      const pos = s.obj.position
      const hit = this.ray(pos, dir, len, s.owner)
      if (!hit && s.life > 0) {
        pos.addScaledVector(dir, len)
        this.fx.line(pos, pos.clone().addScaledVector(dir, -0.48), s.owner ? 0xff4112 : 0x51faff, 0.03, 0.075)
        return true
      }
      s.obj.visible = false
      if (hit) {
        pos.addScaledVector(dir, Math.max(0, hit.timeOfImpact - 0.08))
        this.fx.burst(pos, s.owner ? 0xff4416 : 0x26dcff, 24, 6)
        if (!s.owner) {
          this.strike(pos, 3.35, 70, 10)
          this.fx.audio.play(150, 22, 0.46, 0.25)
        } else if (hit.collider === this.capsule && !this.settings.god) {
          const block = this.guarding && dir.dot(this.forward) < -0.18
          if (block) {
            this.fx.audio.play(2000, 780, 0.23, 0.11)
            return false
          }
          const taken = Math.min(14, this.armor)
          this.armor -= taken
          this.health = Math.max(0, this.health - 14 + taken)
          this.damage = 0.36
          this.regen = 4
          this.fx.audio.play(260, 65, 0.36, 0.33, true)
        }
      }
      return false
    })
  }
  tick() {
    this.time += step
    this.world.gravity.y = -this.settings.gravity
    this.fx.audio.volume = this.settings.volume
    this.previous.copy(this.player.translation())
    for (const p of this.props) p.previous.copy(p.body.translation())
    for (const b of this.bots) b.previous.copy(b.body.translation())
    this.yaw += (+this.keys.has('ArrowLeft') - +this.keys.has('ArrowRight')) * step * 1.92
    this.pitch = T.MathUtils.clamp(
      this.pitch + (+this.keys.has('ArrowUp') - +this.keys.has('ArrowDown')) * step * 1.25,
      -1.47,
      1.47,
    )
    this.attack -= step
    this.switchTime -= step
    this.cooldown -= step
    this.notice -= step
    this.kick *= 0.75
    this.hit -= step
    this.swing -= step
    this.damage -= step
    this.regen -= step
    if (this.regen <= 0) this.armor = Math.min(50, this.armor + step * 11)
    this.aiming = this.kit === 0 && this.keys.has('AltFire') && this.reload <= 0 && !this.held
    this.guarding = this.kit === 2 && this.keys.has('AltFire') && this.swing <= 0
    this.look()
    const finishingRush = this.kit === 2 && !this.held && this.dashTime > 0 && this.dashTime <= step + 1e-6
    this.move()
    if (!finishingRush) this.combat()
    this.bots.forEach((b) => this.botTick(b))
    this.projectiles()
    this.world.step()
    // Resolve the blade at the actual collision-limited endpoint, not partway through the dash.
    if (finishingRush) {
      this.look()
      this.slash(true)
    }
    for (const p of this.props) {
      if (p.thrown <= 0) continue
      p.thrown -= step
      const hit = this.bots.find((b) => b.hp && p.body.collider(0).contactCollider(b.collider, 0.05))
      if (hit) {
        this.hurt(hit, 100, vec(p.body.linvel()).multiplyScalar(0.5))
        p.thrown = 0
      }
    }
    if (!this.health) {
      this.release()
      this.effectsReset()
      this.say('Operator down  /  Respawned', 2.2)
    }
    this.fx.update(step)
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
    for (const b of this.bots) {
      const pos = vec(b.body.translation()).lerp(b.previous, 1 - alpha)
      b.model.root.visible = !!b.hp
      b.model.root.position.set(pos.x, pos.y - 0.99, pos.z)
      b.shade.position.set(pos.x, 0.016, pos.z)
      b.shade.visible = !!b.hp && pos.y < 1.42
    }
  }
}
