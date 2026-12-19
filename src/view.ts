import * as T from 'three'
import { V, group } from './art'
import { rifle, glow, spell, sword, humanoid, gauntlet } from './models'
import type { Sandbox } from './sandbox'

const damp = T.MathUtils.damp
export class View {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(62, 1, 0.014, 5)
  root = group(this.scene)
  rifle = rifle()
  magic = spell()
  blade = sword()
  flash = glow(this.rifle.p, 0xffb029, 0, -0.11, -0.85, 0.5)
  operator = humanoid(false)
  accent = 0
  aim = 0
  guard = 0
  roll = 0
  weaponLight = new T.PointLight(0xff9a47, 0, 1.7)
  thirdWeapons = [rifle().p, spell().p, sword()]
  constructor(private game: Sandbox) {
    this.scene.add(new T.HemisphereLight(0xe5f5ff, 0xffc193, 1.58))
    const light = new T.DirectionalLight(0xffefd5, 3.15)
    light.position.set(-4, 6, -3)
    const rim = new T.DirectionalLight(0xbddeff, 1.26)
    rim.position.set(2, 3, 2)
    this.scene.add(light, rim)
    this.root.add(this.rifle.p, this.magic.p, this.blade)
    this.rifle.p.add(this.weaponLight)
    this.weaponLight.position.set(0, 0, -0.56)
    const hand = gauntlet(this.rifle.p, false)
    hand.position.set(-0.044, -0.226, -0.322)
    hand.rotation.set(0.31, -0.57, -0.66)
    const grip = gauntlet(this.blade, false)
    grip.position.set(-0.003, -0.155, 0.042)
    grip.rotation.set(0.99, 0.22, -1.26)
    game.scene.add(this.operator.root)
    this.thirdWeapons[0].rotation.y = Math.PI
    this.thirdWeapons[0].position.set(-0.14, 0.23, 0.65)
    this.thirdWeapons[1].position.set(0.37, 0.14, 0.6)
    this.thirdWeapons[2].position.set(0, -0.33, 0.42)
  }
  resize() {
    const cfg = this.game.settings
    this.camera.aspect = this.game.camera.aspect = innerWidth / innerHeight
    this.camera.fov = Math.max(71, (2 * Math.atan(0.87 / this.camera.aspect) * 180) / Math.PI)
    this.camera.updateProjectionMatrix()
    this.game.camera.fov = cfg.fov
    this.game.camera.updateProjectionMatrix()
  }
  update(dt: number) {
    const g = this.game
    const { settings: s, kit, kick, motion, stride } = g
    this.aim = damp(this.aim, +g.aiming, 22, dt)
    this.guard = damp(this.guard, +g.guarding, 22, dt)
    const sway = g.velocity.clone().applyAxisAngle(new V(0, 1, 0), -g.yaw)
    this.roll = damp(this.roll, sway.x * 0.004, 10, dt)
    const ads = this.aim
    const sprint = motion * (1 - ads)
    g.camera.fov = damp(g.camera.fov, s.fov - ads * 21 + (g.dashTime > 0 ? 12 : 0), 15, dt)
    g.camera.updateProjectionMatrix()
    const tint = parseInt(s.tint.slice(1), 16)
    if (tint !== this.accent) {
      this.accent = tint
      // The operator's paint is baked into the static pieces; update only on a color change.
      const old = this.operator
      this.thirdWeapons.forEach((w) => w.removeFromParent())
      old.root.removeFromParent()
      old.root.traverse((m) => {
        if (m instanceof T.Mesh) m.geometry.dispose()
      })
      this.operator = humanoid(false, tint)
      this.operator.body.add(...this.thirdWeapons)
      this.operator.arms[0].add(this.thirdWeapons[2])
      g.scene.add(this.operator.root)
    }
    const o = this.operator
    o.root.visible = s.third && g.camera.position.distanceTo(g.eye) > 0.73
    const swing = g.swing > 0 ? Math.sin((1 - g.swing / 0.38) * Math.PI) : 0
    const change = Math.max(0, g.switchTime / 0.22)
    const load = g.reload > 0 ? Math.sin((g.reload / 1.25) * Math.PI) : 0
    if (o.root.visible) {
      const p = g.renderPosition
      o.root.position.set(p.x, p.y - 0.92, p.z)
      o.root.rotation.y = g.yaw + Math.PI
      o.body.rotation.set(-g.pitch * 0.54, -swing * 1.44, 0)
      o.legs.forEach((l, i) => (l.rotation.x = (i ? 1 : -1) * Math.sin(stride) * motion * 0.57))
      o.arms[0].rotation.set(-0.59 - swing, 0.32, -0.16 - swing)
      o.arms[1].rotation.set(-0.72, -0.36, 0.18)
      this.thirdWeapons.forEach((w, i) => (w.visible = kit === i && !g.held))
      if (kit === 2) {
        o.arms[0].rotation.set(-0.3 - swing * 0.4, 0.07 + swing * 0.64, -0.26)
        this.thirdWeapons[2].rotation.set(0.66 + swing * 1.38, 0, 0.26 - this.guard * 1.65)
      }
      this.thirdWeapons[1].children[1].rotation.y = g.time * 2
    }
    this.root.visible = !o.root.visible
    this.rifle.p.visible = kit === 0
    this.magic.p.visible = kit === 1
    this.blade.visible = kit === 2
    this.root.position.set(
      Math.sin(stride) * 0.014 * sprint,
      Math.sin(stride * 2) * 0.009 * sprint - 0.39 * change - (g.held ? 0.36 : 0),
      0,
    )
    this.root.rotation.set(-change * 0.51, 0, this.roll * (1 - ads))
    const gun = this.rifle.p
    gun.position.set(
      0.241 * (1 - ads),
      -0.153 * (1 - ads) - 0.01 * ads - load * 0.091,
      -0.534 + ads * 0.188 + kick * 0.051 + load * 0.086,
    )
    gun.rotation.set(
      0.065 * (1 - ads) + kick * 0.044 * s.recoil + 0.34 * load,
      0.144 * (1 - ads) + 0.31 * load,
      -0.071 * (1 - ads) - 0.76 * load,
    )
    this.flash.visible = kick > 0.62
    this.weaponLight.intensity = this.flash.visible ? 0.63 : 0
    this.magic.p.position.set(-0.354, -0.457 + kick * 0.07, -0.64 - kick * 0.19)
    this.magic.orb.rotation.set(g.time * 0.46, g.time * 2.4, 0.26)
    this.magic.orb.position.y = 0.238 + Math.sin(g.time * 2.6) * 0.018
    this.magic.orb.scale.setScalar(0.76 + g.mana * 0.0024)
    this.blade.position.set(
      0.406 - swing * 0.77 + this.guard * 0.01,
      -0.297 + swing * 0.18 + this.guard * 0.13,
      -0.701 - swing * 0.12,
    )
    this.blade.rotation.set(
      -0.82 - 0.41 * swing + 0.69 * this.guard,
      0.23 - swing * 0.74,
      -0.54 + swing * 1.71 + this.guard * 1.61,
    )
  }
}
