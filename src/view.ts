import * as T from 'three'
import { V, group } from './art'
import {
  rifle,
  heavyRifle,
  shotgun,
  railgun,
  phaser,
  lightsaber,
  muzzleFlashSprite,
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
  sprintPose = 0
  weaponLight = new T.PointLight(0xff9a47, 0, 2.8)
  thirdWeapons: T.Group[]

  // Critically-damped AAA mouse-look sway, jump/landing inertia & spring recoil state
  private prevYaw = 0
  private prevPitch = 0
  private yawInitialized = false
  private swayX = 0
  private swayY = 0
  private airLag = 0
  private flashSpin = 0
  private lastFlashOn = false

  constructor(private game: Sandbox) {
    // Balanced PBR three-point + sky-IBL viewmodel rig so gunmetal, brass, polymer & optics shine realistically
    this.scene.environmentIntensity = 0.85
    this.scene.add(new T.HemisphereLight(0xb8dcff, 0xd49d6e, 0.92))
    const key = new T.DirectionalLight(0xffe6c6, 2.95)
    key.position.set(-4, 5.5, -2.5)
    const rim = new T.DirectionalLight(0xa8d4ff, 1.35)
    rim.position.set(3, 3.2, 2.2)
    const fill = new T.DirectionalLight(0xffcda0, 0.55)
    fill.position.set(1.5, -2, 3)
    this.scene.add(key, rim, fill)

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

    this.flashCarbine = muzzleFlashSprite(this.rifle.p, 0xffbe42, 0, -0.11, -0.85, 0.52)
    this.flashHeavy = muzzleFlashSprite(this.heavy.p, 0xffa832, 0, -0.15, -1.25, 0.9)
    this.flashShotgun = muzzleFlashSprite(this.shotgun.p, 0xff8228, 0, -0.12, -0.88, 0.82)
    this.flashRail = muzzleFlashSprite(this.railgun.p, 0x52f6ff, 0, -0.18, -1.28, 1.08)
    this.flashPhaser = muzzleFlashSprite(this.phaser.p, 0xff9228, 0, -0.15, -0.85, 0.78)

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
    this.weaponLight.position.set(0.15, -0.08, -0.78)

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
    const safeDt = Math.max(1e-4, dt)

    if (!this.yawInitialized) {
      this.prevYaw = g.yaw
      this.prevPitch = g.pitch
      this.yawInitialized = true
    }
    // Shortest-arc yaw & pitch angular velocity -> critically damped mouse-look weapon inertia
    let dYaw = g.yaw - this.prevYaw
    while (dYaw > Math.PI) dYaw -= Math.PI * 2
    while (dYaw < -Math.PI) dYaw += Math.PI * 2
    const dPitch = g.pitch - this.prevPitch
    this.prevYaw = g.yaw
    this.prevPitch = g.pitch

    const targetSwayX = T.MathUtils.clamp((dYaw / safeDt) * 0.011, -0.048, 0.048)
    const targetSwayY = T.MathUtils.clamp((dPitch / safeDt) * 0.011, -0.042, 0.042)
    this.swayX = damp(this.swayX, targetSwayX, 13, dt)
    this.swayY = damp(this.swayY, targetSwayY, 13, dt)

    this.aim = damp(this.aim, +g.aiming, 22, dt)
    this.guard = damp(this.guard, +g.guarding, 22, dt)
    const sway = g.velocity.clone().applyAxisAngle(new V(0, 1, 0), -g.yaw)
    this.roll = damp(this.roll, sway.x * 0.0055, 11, dt)

    // Smooth tactical sprint posture (blends out immediately when firing, ADSing, reloading, or holding a prop)
    const wantSprintPose =
      g.sprinting && !g.aiming && !g.guarding && g.reload <= 0 && g.kick < 0.15 && !g.held
    this.sprintPose = damp(this.sprintPose, +wantSprintPose, 11, dt)

    // Airborne vertical weapon inertia + landing compression
    const airTarget = g.grounded ? 0 : T.MathUtils.clamp(-g.velocity.y * 0.0055, -0.045, 0.045)
    this.airLag = damp(this.airLag, airTarget, 12, dt)

    const ads = this.aim
    const moveBob = motion * (1 - ads * 0.88)

    // Dynamic FOV: ADS zoom (deeper on K-50 & M-90), subtle sprint surge, dash warp & Bullet Time focus cinch
    const adsZoom = kit === 4 ? 32 : kit === 1 ? 29 : kit === 2 ? 14 : kit === 5 ? 18 : 21
    const sprintFov = this.sprintPose * 3.8
    const targetFov = s.fov - ads * adsZoom + sprintFov + (g.dashTime > 0 ? 12 : 0) - g.bulletTimeBlend * 5.5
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
    const changeRaw = Math.max(0, g.switchTime / 0.22)
    // Weighted equip draw curve (ease-out back settle)
    const change = changeRaw * changeRaw
    const firearm = isFirearmKit(kit)
    const reloadDur = firearm ? g.currentFirearm().reloadTime : 1.25
    const reloadProg = g.reload > 0 ? 1 - g.reload / reloadDur : 0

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

    // Organic idle breathing sway + figure-8 walking/sprinting bob + mouse-look lag + landing dip!
    const adsDamp = 1 - ads * 0.82
    const breathX = Math.sin(g.time * 1.45) * 0.0028 * adsDamp
    const breathY = Math.sin(g.time * 2.9) * 0.0022 * adsDamp
    const bobScale = 1 + this.sprintPose * 0.72
    const bobX = Math.sin(stride) * 0.015 * moveBob * bobScale
    const bobY = Math.abs(Math.cos(stride)) * -0.016 * moveBob * bobScale
    const landDrop = g.landingDip * 0.052 * (1 - ads * 0.55)

    this.root.position.set(
      bobX + breathX - this.swayX * 0.55 * adsDamp,
      bobY +
        breathY -
        this.swayY * 0.45 * adsDamp +
        this.airLag -
        landDrop -
        0.39 * change -
        (g.held ? 0.36 : 0),
      Math.sin(stride * 2) * 0.006 * this.sprintPose,
    )
    this.root.rotation.set(
      -change * 0.54 + this.swayY * 1.35 * adsDamp - g.landingDip * 0.06,
      this.swayX * 1.55 * adsDamp,
      this.roll * (1 - ads * 0.8) - this.swayX * 1.15 * adsDamp + Math.sin(stride) * 0.018 * this.sprintPose,
    )

    // Firearm & exotic energy gun hip / ADS / tactical sprint / 3-beat reload / mechanical animations!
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

      // 3-beat tactical reload choreography: cant -> mag drop -> crisp seat bump -> bolt rack settle
      let cantRoll = 0
      let cantPitch = 0
      let cantYaw = 0
      let reloadY = 0
      let reloadZ = 0
      let magDrop = 0
      if (g.reload > 0) {
        const env = Math.sin(Math.min(1, reloadProg) * Math.PI)
        cantRoll = -0.64 * env
        cantYaw = 0.28 * env
        cantPitch = 0.26 * env
        reloadY = -0.065 * env
        reloadZ = 0.055 * env
        // Seat thump when fresh magazine snaps home (~52%..65%)
        if (reloadProg > 0.48 && reloadProg < 0.68) {
          const bump = Math.sin(((reloadProg - 0.48) / 0.2) * Math.PI)
          reloadY += bump * 0.026
          cantPitch += bump * 0.08
        }
        // Crisp bolt-catch slap / rack kick (~78%..94%)
        if (reloadProg > 0.78 && reloadProg < 0.94) {
          const slap = Math.sin(((reloadProg - 0.78) / 0.16) * Math.PI)
          reloadZ += slap * 0.032
          cantRoll -= slap * 0.14
        }
        // Animated detachable magazine sliding out & snapping back in
        if (reloadProg > 0.12 && reloadProg < 0.56) {
          magDrop = Math.sin(((reloadProg - 0.12) / 0.44) * Math.PI) * 0.28
        }
      }

      // Tactical sprint carry tilt (barrels dip slightly across chest in high-speed sprint)
      const sp = this.sprintPose * (1 - ads)
      const zBase = kit === 4 ? -0.52 : kit === 1 ? -0.5 : kit === 5 ? -0.51 : -0.534
      const kickZ = kit === 4 ? 0.115 : kit === 1 ? 0.095 : kit === 2 ? 0.082 : kit === 5 ? 0.026 : 0.054
      const kickPitch = kit === 4 ? 0.105 : kit === 1 ? 0.088 : kit === 2 ? 0.105 : kit === 5 ? 0.02 : 0.048
      const torque = g.recoilTorque * kick * 0.032 * (1 - ads * 0.65)

      gun.position.set(
        0.241 * (1 - ads) - sp * 0.08,
        -0.153 * (1 - ads) - 0.01 * ads - sp * 0.065 + reloadY,
        zBase + ads * 0.188 + sp * 0.04 + kick * kickZ + reloadZ,
      )
      gun.rotation.set(
        0.065 * (1 - ads) - sp * 0.26 + kick * kickPitch * recoilScale + cantPitch,
        0.144 * (1 - ads) + sp * 0.46 + cantYaw,
        -0.071 * (1 - ads) + sp * 0.28 + torque + cantRoll,
      )

      // Reciprocating bolts, sliding magazines, and shotgun pump-action forend animation!
      this.rifle.bolt.position.z = -0.03 + (kit === 0 ? Math.min(1, kick * 1.15) * 0.11 : 0)
      this.rifle.mag.position.y = -0.33 - (kit === 0 ? magDrop : 0)
      this.heavy.bolt.position.z = 0.12 + (kit === 1 ? Math.min(1, kick * 0.9) * 0.14 : 0)
      this.heavy.mag.position.y = -0.375 - (kit === 1 ? magDrop : 0)
      this.railgun.mag.position.y = -0.34 - (kit === 4 ? magDrop : 0)
      this.phaser.mag.position.y = -0.305 - (kit === 5 ? magDrop : 0)

      // SG-12 pump-action slide cycle (slides back smoothly after each blast!)
      let pumpSlide = 0
      if (kit === 2 && g.pumpTimer > 0 && g.pumpTimer < 0.24) {
        pumpSlide = Math.sin((g.pumpTimer / 0.24) * Math.PI) * 0.12
      }
      this.shotgun.pump.position.z = -0.39 + pumpSlide
    }

    const firingFlash = kick > (kit === 5 ? 0.28 : 0.62) && firearm
    if (firingFlash && !this.lastFlashOn) {
      this.flashSpin = Math.random() * Math.PI * 2
    }
    this.lastFlashOn = firingFlash
    this.flashCarbine.visible = firingFlash && kit === 0
    this.flashHeavy.visible = firingFlash && kit === 1
    this.flashShotgun.visible = firingFlash && kit === 2
    this.flashRail.visible = firingFlash && kit === 4
    this.flashPhaser.visible = firingFlash && kit === 5
    if (firingFlash) {
      const f =
        kit === 0
          ? this.flashCarbine
          : kit === 1
            ? this.flashHeavy
            : kit === 2
              ? this.flashShotgun
              : kit === 4
                ? this.flashRail
                : this.flashPhaser
      f.material.rotation = this.flashSpin
    }

    this.weaponLight.intensity = firingFlash ? (kit === 4 ? 2.4 : kit === 0 ? 1.05 : 1.95) : 0
    this.weaponLight.color.setHex(
      kit === 4 ? 0x4ef6ff : kit === 5 ? 0xff8420 : g.archetype.electricGore ? 0x6ef6ff : 0xffa648,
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
