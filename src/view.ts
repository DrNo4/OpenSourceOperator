import * as T from 'three'
import { V, group } from './art'
import {
  rifle,
  heavyRifle,
  shotgun,
  railgun,
  phaser,
  lightsaber,
  glow,
  spell,
  sword,
  breacherFist,
  humanoid,
  disposeHumanoid,
  gauntlet,
} from './models'
import { isFirearmKit, SABER_KIT } from './weapons'
import type { Sandbox } from './sandbox'
import type { ArchetypeId } from './archetypes'

const damp = T.MathUtils.damp

export class View {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(62, 1, 0.014, 5)
  root = group(this.scene)
  rifle = rifle()
  heavy = heavyRifle()
  shotgun = shotgun()
  railgun = railgun()
  phaser = phaser()
  saber = lightsaber()
  magic = spell()
  blade = sword(false)
  katana = sword(true)
  breacher = breacherFist()
  flashCarbine: T.Sprite
  flashHeavy: T.Sprite
  flashShotgun: T.Sprite
  flashRail: T.Sprite
  flashPhaser: T.Sprite
  operator: ReturnType<typeof humanoid>
  accent: number
  archetypeId: ArchetypeId
  aim = 0
  guard = 0
  roll = 0
  weaponLight = new T.PointLight(0xff9a47, 0, 2.2)
  thirdWeapons: T.Group[]

  constructor(private game: Sandbox) {
    this.scene.add(new T.HemisphereLight(0xe5f5ff, 0xffc193, 1.58))
    const light = new T.DirectionalLight(0xffefd5, 3.15)
    light.position.set(-4, 6, -3)
    const rim = new T.DirectionalLight(0xbddeff, 1.26)
    rim.position.set(2, 3, 2)
    this.scene.add(light, rim)

    // Clone third-person weapon meshes BEFORE attaching first-person muzzle flashes and support hands.
    this.thirdWeapons = [
      this.rifle.p.clone(true),
      this.heavy.p.clone(true),
      this.shotgun.p.clone(true),
      this.blade.clone(true),
      this.breacher.clone(true),
      this.magic.p.clone(true),
      this.katana.clone(true),
      this.railgun.p.clone(true),
      this.phaser.p.clone(true),
      this.saber.p.clone(true),
    ]

    this.flashCarbine = glow(this.rifle.p, 0xffb029, 0, -0.11, -0.85, 0.5)
    this.flashHeavy = glow(this.heavy.p, 0xff9a1a, 0, -0.15, -1.25, 0.85)
    this.flashShotgun = glow(this.shotgun.p, 0xff7020, 0, -0.12, -0.88, 0.78)
    this.flashRail = glow(this.railgun.p, 0x4ef6ff, 0, -0.18, -1.28, 1.05)
    this.flashPhaser = glow(this.phaser.p, 0xff8c24, 0, -0.15, -0.85, 0.76)

    this.root.add(
      this.rifle.p,
      this.heavy.p,
      this.shotgun.p,
      this.railgun.p,
      this.phaser.p,
      this.saber.p,
      this.magic.p,
      this.blade,
      this.katana,
      this.breacher,
    )
    this.root.add(this.weaponLight)
    this.weaponLight.position.set(0.15, -0.1, -0.8)

    // Left support hand on firearms
    for (const gun of [this.rifle.p, this.heavy.p, this.shotgun.p, this.railgun.p, this.phaser.p]) {
      const hand = gauntlet(gun, false)
      hand.position.set(-0.044, -0.226, -0.34)
      hand.rotation.set(0.31, -0.57, -0.66)
    }
    for (const bl of [this.blade, this.katana, this.saber.p]) {
      const grip = gauntlet(bl, false, bl === this.saber.p ? 0x38e2ff : undefined)
      grip.position.set(-0.003, -0.155, 0.042)
      grip.rotation.set(0.99, 0.22, -1.26)
    }

    // Position third-person weapons on operator body/arm
    this.thirdWeapons[0].rotation.y = Math.PI
    this.thirdWeapons[0].position.set(-0.14, 0.23, 0.65)
    this.thirdWeapons[1].rotation.y = Math.PI
    this.thirdWeapons[1].position.set(-0.14, 0.24, 0.72)
    this.thirdWeapons[2].rotation.y = Math.PI
    this.thirdWeapons[2].position.set(-0.14, 0.22, 0.62)
    this.thirdWeapons[3].position.set(0, -0.33, 0.42)
    this.thirdWeapons[4].position.set(0, -0.45, 0.44)
    this.thirdWeapons[5].position.set(0.37, 0.14, 0.6)
    this.thirdWeapons[6].position.set(0, -0.33, 0.42)
    this.thirdWeapons[7].rotation.y = Math.PI
    this.thirdWeapons[7].position.set(-0.14, 0.24, 0.74)
    this.thirdWeapons[8].rotation.y = Math.PI
    this.thirdWeapons[8].position.set(-0.14, 0.22, 0.6)
    this.thirdWeapons[9].position.set(0, -0.33, 0.42)

    this.accent = parseInt(game.settings.tint.slice(1), 16)
    this.archetypeId = game.archetype.id
    this.operator = humanoid(false, this.accent, game.archetype)
    this.attachThirdWeapons()
    this.operator.root.visible = false
    game.scene.add(this.operator.root)
  }

  private attachThirdWeapons() {
    this.operator.body.add(
      this.thirdWeapons[0],
      this.thirdWeapons[1],
      this.thirdWeapons[2],
      this.thirdWeapons[5],
      this.thirdWeapons[7],
      this.thirdWeapons[8],
    )
    this.operator.arms[0].add(
      this.thirdWeapons[3],
      this.thirdWeapons[4],
      this.thirdWeapons[6],
      this.thirdWeapons[9],
    )
  }

  resize() {
    const cfg = this.game.settings
    const w = Math.max(1, innerWidth)
    const h = Math.max(1, innerHeight)
    this.camera.aspect = this.game.camera.aspect = w / h
    this.camera.fov = Math.max(71, (2 * Math.atan(0.87 / this.camera.aspect) * 180) / Math.PI)
    this.camera.updateProjectionMatrix()
    this.game.camera.fov = cfg.fov
    this.game.camera.updateProjectionMatrix()
  }

  private rebuildOperator(tint: number) {
    const old = this.operator
    this.thirdWeapons.forEach((w) => w.removeFromParent())
    old.root.removeFromParent()
    disposeHumanoid(old)
    this.operator = humanoid(false, tint, this.game.archetype)
    this.attachThirdWeapons()
    this.game.scene.add(this.operator.root)
  }

  update(dt: number) {
    const g = this.game
    const { settings: s, kit, kick, motion, stride } = g
    const sig = g.archetype.signature
    this.aim = damp(this.aim, +g.aiming, 22, dt)
    this.guard = damp(this.guard, +g.guarding, 22, dt)
    const sway = g.velocity.clone().applyAxisAngle(new V(0, 1, 0), -g.yaw)
    this.roll = damp(this.roll, sway.x * 0.004, 10, dt)
    const ads = this.aim
    const sprint = motion * (1 - ads)

    // Dynamic FOV: ADS zoom (deeper on K-50 & M-90 Railgun!), dash warp, and Bullet Time focus cinch!
    const adsZoom = kit === 4 ? 32 : kit === 1 ? 29 : kit === 2 ? 14 : kit === 5 ? 18 : 21
    const targetFov = s.fov - ads * adsZoom + (g.dashTime > 0 ? 12 : 0) - g.bulletTimeBlend * 5.5
    g.camera.fov = damp(g.camera.fov, targetFov, 15, dt)
    g.camera.updateProjectionMatrix()

    const showOperator = s.third && g.camera.position.distanceTo(g.eye) > 0.73
    if (showOperator) {
      const tint = parseInt(s.tint.slice(1), 16)
      if (tint !== this.accent || g.archetype.id !== this.archetypeId) {
        this.accent = tint
        this.archetypeId = g.archetype.id
        this.rebuildOperator(tint)
      }
    }

    const o = this.operator
    o.root.visible = showOperator
    const swing = g.swing > 0 ? Math.sin((1 - g.swing / 0.38) * Math.PI) : 0
    const change = Math.max(0, g.switchTime / 0.22)
    const firearm = isFirearmKit(kit)
    const reloadDur = firearm ? g.currentFirearm().reloadTime : 1.25
    const load = g.reload > 0 ? Math.sin((g.reload / reloadDur) * Math.PI) : 0

    if (o.root.visible) {
      const p = g.renderPosition
      o.root.position.set(p.x, p.y - 0.92, p.z)
      o.root.rotation.y = g.yaw + Math.PI
      o.body.rotation.set(-g.pitch * 0.54, -swing * 1.44, 0)
      o.legs.forEach((l, i) => (l.rotation.x = (i ? 1 : -1) * Math.sin(stride) * motion * 0.57))
      o.arms[0].rotation.set(-0.59 - swing, 0.32, -0.16 - swing)
      o.arms[1].rotation.set(-0.72, -0.36, 0.18)

      const activeThird = g.held
        ? -1
        : kit < 3
          ? kit
          : kit === 4
            ? 7
            : kit === 5
              ? 8
              : kit === SABER_KIT
                ? 9
                : sig === 'blade'
                  ? 3
                  : sig === 'breacher'
                    ? 4
                    : sig === 'arc'
                      ? 5
                      : 6
      this.thirdWeapons.forEach((w, i) => (w.visible = i === activeThird))
      if (kit === SABER_KIT || (kit === 3 && (sig === 'blade' || sig === 'katana'))) {
        const w = this.thirdWeapons[kit === SABER_KIT ? 9 : sig === 'katana' ? 6 : 3]
        o.arms[0].rotation.set(-0.3 - swing * 0.4, 0.07 + swing * 0.64, -0.26)
        w.rotation.set(0.66 + swing * 1.38, 0, 0.26 - this.guard * 1.65)
      } else if (kit === 3 && sig === 'breacher') {
        o.arms[0].rotation.set(-0.45 - swing * 1.2, 0.18, -0.1)
      }
      this.thirdWeapons[5].children[1].rotation.y = g.time * 2
    }

    // First-person viewmodels
    this.root.visible = !o.root.visible
    this.rifle.p.visible = kit === 0
    this.heavy.p.visible = kit === 1
    this.shotgun.p.visible = kit === 2
    this.railgun.p.visible = kit === 4
    this.phaser.p.visible = kit === 5
    this.saber.p.visible = kit === SABER_KIT
    this.blade.visible = kit === 3 && sig === 'blade'
    this.breacher.visible = kit === 3 && sig === 'breacher'
    this.magic.p.visible = kit === 3 && sig === 'arc'
    this.katana.visible = kit === 3 && sig === 'katana'

    this.root.position.set(
      Math.sin(stride) * 0.014 * sprint,
      Math.sin(stride * 2) * 0.009 * sprint - 0.39 * change - (g.held ? 0.36 : 0),
      0,
    )
    this.root.rotation.set(-change * 0.51, 0, this.roll * (1 - ads))

    // Firearm & exotic energy gun hip/ADS/kick poses
    const recoilScale = s.recoil * g.archetype.recoilMult
    if (firearm) {
      const gun =
        kit === 0
          ? this.rifle.p
          : kit === 1
            ? this.heavy.p
            : kit === 2
              ? this.shotgun.p
              : kit === 4
                ? this.railgun.p
                : this.phaser.p
      const zBase = kit === 4 ? -0.52 : kit === 1 ? -0.5 : kit === 5 ? -0.51 : -0.534
      const kickZ = kit === 4 ? 0.105 : kit === 1 ? 0.085 : kit === 2 ? 0.072 : kit === 5 ? 0.026 : 0.051
      const kickPitch = kit === 4 ? 0.095 : kit === 1 ? 0.078 : kit === 2 ? 0.095 : kit === 5 ? 0.02 : 0.044
      gun.position.set(
        0.241 * (1 - ads),
        -0.153 * (1 - ads) - 0.01 * ads - load * 0.091,
        zBase + ads * 0.188 + kick * kickZ + load * 0.086,
      )
      gun.rotation.set(
        0.065 * (1 - ads) + kick * kickPitch * recoilScale + 0.34 * load,
        0.144 * (1 - ads) + 0.31 * load,
        -0.071 * (1 - ads) - 0.76 * load,
      )
    }

    const firingFlash = kick > (kit === 5 ? 0.28 : 0.62) && firearm
    this.flashCarbine.visible = firingFlash && kit === 0
    this.flashHeavy.visible = firingFlash && kit === 1
    this.flashShotgun.visible = firingFlash && kit === 2
    this.flashRail.visible = firingFlash && kit === 4
    this.flashPhaser.visible = firingFlash && kit === 5
    this.weaponLight.intensity = firingFlash ? (kit === 4 ? 1.8 : kit === 0 ? 0.65 : 1.35) : 0
    this.weaponLight.color.setHex(
      kit === 4 ? 0x4ef6ff : kit === 5 ? 0xff8420 : g.archetype.electricGore ? 0x6ef6ff : 0xff9a47,
    )

    // Arc Conduit
    this.magic.p.position.set(-0.354, -0.457 + kick * 0.07, -0.64 - kick * 0.19)
    this.magic.orb.rotation.set(g.time * 0.46, g.time * 2.4, 0.26)
    this.magic.orb.position.y = 0.238 + Math.sin(g.time * 2.6) * 0.018
    this.magic.orb.scale.setScalar(0.76 + g.mana * 0.0024)

    // Rift Blade / Phantom Katana
    const activeBlade = sig === 'katana' ? this.katana : this.blade
    activeBlade.position.set(
      0.406 - swing * 0.77 + this.guard * 0.01,
      -0.297 + swing * 0.18 + this.guard * 0.13,
      -0.701 - swing * 0.12,
    )
    activeBlade.rotation.set(
      -0.82 - 0.41 * swing + 0.69 * this.guard,
      0.23 - swing * 0.74,
      -0.54 + swing * 1.71 + this.guard * 1.61,
    )

    // Solaris Plasma Lightsaber: right-hand idle stance + alternating forehand/rising combo sweeps + cross-body guard!
    const altSwing = g.saberCombo % 2 === 1
    const shimmer = 1 + Math.sin(g.time * 52) * 0.06
    this.saber.aura.scale.set(shimmer, 1, shimmer)
    this.saber.p.position.set(
      (0.39 - swing * (altSwing ? 0.68 : 0.82)) * (1 - this.guard) - this.guard * 0.02,
      -0.31 + swing * (altSwing ? 0.34 : 0.16) + this.guard * 0.12,
      -0.68 - swing * 0.16,
    )
    this.saber.p.rotation.set(
      -0.76 - (altSwing ? 0.64 : 0.42) * swing + 0.72 * this.guard,
      0.22 - swing * (altSwing ? 0.55 : 0.85),
      (-0.48 + swing * (altSwing ? 1.35 : 1.85)) * (1 - this.guard) + this.guard * 1.18,
    )

    // Titan Shock Fist (Juggernaut)
    this.breacher.position.set(0.36 - swing * 0.22, -0.34 + swing * 0.14 + kick * 0.08, -0.58 - swing * 0.36)
    this.breacher.rotation.set(-0.18 + swing * 0.42, 0.15 - swing * 0.3, -0.15 + this.guard * 0.75)
  }
}
