import * as T from 'three'
import { V, group } from './art'
import {
  rifle,
  heavyRifle,
  shotgun,
  railgun,
  phaser,
  pistol,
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
const TAU = Math.PI * 2
const wrapAngleDelta = (d: number) =>
  !Number.isFinite(d) ? 0 : d > Math.PI || d < -Math.PI ? ((((d + Math.PI) % TAU) + TAU) % TAU) - Math.PI : d
const TRAIL_SEGMENTS = 18

/** Pre-allocated volumetric additive plasma motion-blur ribbon for the Solaris Lightsaber (0 GC per frame!) */
class SaberTrail {
  mesh: T.Mesh
  private geo: T.BufferGeometry
  private positions = new Float32Array(TRAIL_SEGMENTS * 2 * 3)
  private alphas = new Float32Array(TRAIL_SEGMENTS * 2)
  private bases = Array.from({ length: TRAIL_SEGMENTS }, () => new V())
  private tips = Array.from({ length: TRAIL_SEGMENTS }, () => new V())
  private weights = new Float32Array(TRAIL_SEGMENTS)
  private active = false
  private prevTip = new V()
  private curBase = new V()
  private curTip = new V()
  private mat: T.ShaderMaterial

  constructor() {
    this.geo = new T.BufferGeometry()
    const uvs = new Float32Array(TRAIL_SEGMENTS * 2 * 2)
    const indices: number[] = []
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const u = i / (TRAIL_SEGMENTS - 1)
      uvs[i * 2 * 2] = u
      uvs[i * 2 * 2 + 1] = 0
      uvs[(i * 2 + 1) * 2] = u
      uvs[(i * 2 + 1) * 2 + 1] = 1
      if (i < TRAIL_SEGMENTS - 1) {
        const a = i * 2
        const b = a + 1
        const c = a + 2
        const d = a + 3
        indices.push(a, b, c, b, d, c)
      }
    }
    this.geo.setAttribute('position', new T.BufferAttribute(this.positions, 3))
    this.geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
    this.geo.setAttribute('aAlpha', new T.BufferAttribute(this.alphas, 1))
    this.geo.setIndex(indices)

    this.mat = new T.ShaderMaterial({
      uniforms: {
        uFlare: { value: 0 },
      },
      vertexShader: /* glsl */ `
        attribute float aAlpha;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          vUv = uv;
          vAlpha = aAlpha;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uFlare;
        varying vec2 vUv;
        varying float vAlpha;
        void main() {
          float trailFade = pow(max(0.0, 1.0 - vUv.x), 1.85);
          float edgeFeather = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
          float a = trailFade * edgeFeather * vAlpha;
          if (a < 0.008) discard;
          vec3 lead = vec3(0.92, 0.99, 1.0) * (2.3 + uFlare * 0.9);
          vec3 mid = vec3(0.14, 0.88, 1.0) * (1.75 + uFlare * 0.7);
          vec3 tail = vec3(0.02, 0.42, 0.98) * 1.1;
          vec3 col = mix(lead, mid, smoothstep(0.0, 0.32, vUv.x));
          col = mix(col, tail, smoothstep(0.32, 1.0, vUv.x));
          gl_FragColor = vec4(col * a, a * 0.82);
        }
      `,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      toneMapped: false,
    })

    this.mesh = new T.Mesh(this.geo, this.mat)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.renderOrder = 5
  }

  clear() {
    this.active = false
    this.weights.fill(0)
    this.mesh.visible = false
  }

  update(
    saberObj: T.Object3D,
    deploy: number,
    dt: number,
    dYaw: number,
    dPitch: number,
    boost: number,
    flare: number,
  ) {
    if (deploy < 0.22) {
      this.clear()
      return
    }
    this.curBase.set(0, 0.058, 0).applyMatrix4(saberObj.matrixWorld)
    this.curTip.set(0, 0.058 + 1.28 * deploy, 0).applyMatrix4(saberObj.matrixWorld)

    if (!this.active) {
      this.active = true
      this.prevTip.copy(this.curTip)
      for (let i = 0; i < TRAIL_SEGMENTS; i++) {
        this.bases[i].copy(this.curBase)
        this.tips[i].copy(this.curTip)
        this.weights[i] = 0
      }
      this.mesh.visible = false
      return
    }

    const safeDt = Math.max(1e-4, dt)
    const tipSpeed = this.curTip.distanceTo(this.prevTip) / safeDt
    this.prevTip.copy(this.curTip)

    const turnShiftX = T.MathUtils.clamp(-dYaw * 0.42, -0.18, 0.18)
    const turnShiftY = T.MathUtils.clamp(dPitch * 0.3, -0.14, 0.14)
    const decay = Math.exp(-safeDt * 13.5)

    for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
      this.bases[i].copy(this.bases[i - 1])
      this.tips[i].copy(this.tips[i - 1])
      this.bases[i].x += turnShiftX * 0.55
      this.bases[i].y += turnShiftY * 0.55
      this.tips[i].x += turnShiftX
      this.tips[i].y += turnShiftY
      this.weights[i] = this.weights[i - 1] * decay
    }
    this.bases[0].copy(this.curBase)
    this.tips[0].copy(this.curTip)
    const speedWeight = T.MathUtils.clamp((tipSpeed - 0.72) / 5.4, 0, 1)
    this.weights[0] = Math.min(1, Math.max(speedWeight, boost))

    let maxW = 0
    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const w = this.weights[i]
      if (w > maxW) maxW = w
      const pIdx = i * 6
      this.positions[pIdx] = this.bases[i].x
      this.positions[pIdx + 1] = this.bases[i].y
      this.positions[pIdx + 2] = this.bases[i].z
      this.positions[pIdx + 3] = this.tips[i].x
      this.positions[pIdx + 4] = this.tips[i].y
      this.positions[pIdx + 5] = this.tips[i].z
      this.alphas[i * 2] = w
      this.alphas[i * 2 + 1] = w
    }

    this.mesh.visible = maxW > 0.025
    if (this.mesh.visible) {
      this.mat.uniforms.uFlare.value = flare
      ;(this.geo.attributes.position as T.BufferAttribute).needsUpdate = true
      ;(this.geo.attributes.aAlpha as T.BufferAttribute).needsUpdate = true
    }
  }
}

/** Asymmetric kinetic slash curve: crisp anticipation -> explosive whip strike -> graceful settle */
function kineticSlashCurve(u: number): number {
  const c = T.MathUtils.clamp(u, 0, 1)
  if (c < 0.12) {
    // Rapid wind-up pullback (-0.18)
    return -0.18 * Math.sin((c / 0.12) * Math.PI * 0.5)
  }
  if (c < 0.44) {
    // Explosive whip acceleration from -0.18 -> +1.08
    const t = (c - 0.12) / 0.32
    const ease = 1 - Math.pow(1 - t, 3)
    return -0.18 + 1.26 * ease
  }
  if (c < 0.72) {
    // Follow-through momentum carry settling from 1.08 -> 0.88
    const t = (c - 0.44) / 0.28
    return 1.08 - 0.2 * t * t
  }
  // Smooth fluid recovery back to ready stance (0.88 -> 0)
  const t = (c - 0.72) / 0.28
  return 0.88 * (1 - t * t * (3 - 2 * t))
}

export class View {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(62, 1, 0.014, 5)
  root = group(this.scene)
  rifle = rifle()
  heavy = heavyRifle()
  shotgun = shotgun()
  railgun = railgun()
  phaser = phaser()
  pistol = pistol()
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
  flashPistol: T.Sprite
  operator: ReturnType<typeof humanoid>
  accent: number
  archetypeId: ArchetypeId
  aim = 0
  guard = 0
  roll = 0
  sprintPose = 0
  weaponLight = new T.PointLight(0xff9a47, 0, 2.8)
  thirdWeapons: T.Group[]
  private thirdSaberBlade?: T.Object3D
  private saberTrail = new SaberTrail()
  private _saberWorldPos = new V()
  private _saberRight = new V()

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
      this.pistol.p.clone(true),
    ]

    this.flashCarbine = muzzleFlashSprite(this.rifle.p, 0xffbe42, 0, -0.11, -0.85, 0.52)
    this.flashHeavy = muzzleFlashSprite(this.heavy.p, 0xffa832, 0, -0.15, -1.25, 0.9)
    this.flashShotgun = muzzleFlashSprite(this.shotgun.p, 0xff8228, 0, -0.12, -0.88, 0.82)
    this.flashRail = muzzleFlashSprite(this.railgun.p, 0x52f6ff, 0, -0.18, -1.28, 1.08)
    this.flashPhaser = muzzleFlashSprite(this.phaser.p, 0xff9228, 0, -0.15, -0.85, 0.78)
    this.flashPistol = muzzleFlashSprite(this.pistol.p, 0xb8ffe8, 0, -0.094, -0.59, 0.34)

    this.root.add(
      this.rifle.p,
      this.heavy.p,
      this.shotgun.p,
      this.railgun.p,
      this.phaser.p,
      this.pistol.p,
      this.saber.p,
      this.magic.p,
      this.blade,
      this.katana,
      this.breacher,
    )
    this.root.add(this.weaponLight)
    this.weaponLight.position.set(0.15, -0.08, -0.78)
    this.scene.add(this.saberTrail.mesh)
    this.thirdSaberBlade = this.thirdWeapons[9].getObjectByName('saberBlade') ?? undefined

    // Left support hand on firearms
    for (const gun of [this.rifle.p, this.heavy.p, this.shotgun.p, this.railgun.p, this.phaser.p]) {
      const hand = gauntlet(gun, false)
      hand.position.set(-0.044, -0.226, -0.34)
      hand.rotation.set(0.31, -0.57, -0.66)
    }
    {
      // Compact two-handed tactical pistol grip support hand
      const pistolHand = gauntlet(this.pistol.p, false, 0x52d89c)
      pistolHand.position.set(-0.048, -0.275, 0.04)
      pistolHand.rotation.set(0.34, -0.52, -0.58)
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
    this.thirdWeapons[10].rotation.y = Math.PI
    this.thirdWeapons[10].position.set(-0.14, 0.23, 0.56)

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
      this.thirdWeapons[10],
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
    const dYaw = wrapAngleDelta(g.yaw - this.prevYaw)
    const dPitch = Number.isFinite(g.pitch - this.prevPitch) ? g.pitch - this.prevPitch : 0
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
    const adsZoom = kit === 4 ? 32 : kit === 1 ? 29 : kit === 2 ? 14 : kit === 5 ? 18 : kit === 7 ? 15 : 21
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
                : kit === 7
                  ? 10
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
        const thirdSlash =
          kit === SABER_KIT && g.swing > 0
            ? kineticSlashCurve(1 - g.swing / Math.max(0.08, g.saberSwingDur))
            : swing
        o.arms[0].rotation.set(-0.3 - thirdSlash * 0.44, 0.07 + thirdSlash * 0.68, -0.26)
        w.rotation.set(0.66 + thirdSlash * 1.42, 0, 0.26 - this.guard * 1.65)
        if (kit === SABER_KIT && this.thirdSaberBlade) {
          const d = Math.max(0.001, g.saberDeploy)
          this.thirdSaberBlade.visible = g.saberDeploy > 0.015
          this.thirdSaberBlade.scale.set(1, d, 1)
        }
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
    this.pistol.p.visible = kit === 7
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
                : kit === 5
                  ? this.phaser.p
                  : this.pistol.p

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
      const isPistol = kit === 7
      const zBase = kit === 4 ? -0.52 : kit === 1 ? -0.5 : kit === 5 ? -0.51 : isPistol ? -0.49 : -0.534
      const kickZ =
        kit === 4
          ? 0.115
          : kit === 1
            ? 0.095
            : kit === 2
              ? 0.082
              : kit === 5
                ? 0.026
                : isPistol
                  ? 0.042
                  : 0.054
      const kickPitch =
        kit === 4
          ? 0.105
          : kit === 1
            ? 0.088
            : kit === 2
              ? 0.105
              : kit === 5
                ? 0.02
                : isPistol
                  ? 0.072
                  : 0.048
      const torque = g.recoilTorque * kick * 0.032 * (1 - ads * 0.65)

      gun.position.set(
        (isPistol ? 0.21 : 0.241) * (1 - ads) - sp * 0.08,
        (isPistol ? -0.132 : -0.153) * (1 - ads) - (isPistol ? 0.008 : 0.01) * ads - sp * 0.065 + reloadY,
        zBase + ads * (isPistol ? 0.145 : 0.188) + sp * 0.04 + kick * kickZ + reloadZ,
      )
      gun.rotation.set(
        0.065 * (1 - ads) - sp * 0.26 + kick * kickPitch * recoilScale + cantPitch,
        (isPistol ? 0.12 : 0.144) * (1 - ads) + sp * 0.46 + cantYaw,
        -0.071 * (1 - ads) + sp * 0.28 + torque + cantRoll,
      )

      // Reciprocating bolts, pistol slide, sliding magazines, and shotgun pump-action forend animation!
      this.rifle.bolt.position.z = -0.03 + (kit === 0 ? Math.min(1, kick * 1.15) * 0.11 : 0)
      this.rifle.mag.position.y = -0.33 - (kit === 0 ? magDrop : 0)
      this.heavy.bolt.position.z = 0.12 + (kit === 1 ? Math.min(1, kick * 0.9) * 0.14 : 0)
      this.heavy.mag.position.y = -0.375 - (kit === 1 ? magDrop : 0)
      this.railgun.mag.position.y = -0.34 - (kit === 4 ? magDrop : 0)
      this.phaser.mag.position.y = -0.305 - (kit === 5 ? magDrop : 0)
      const pistolRack =
        isPistol && g.reload > 0 && reloadProg > 0.78 && reloadProg < 0.94
          ? Math.sin(((reloadProg - 0.78) / 0.16) * Math.PI) * 0.095
          : 0
      this.pistol.slide.position.z = isPistol ? Math.max(Math.min(1, kick * 1.45) * 0.095, pistolRack) : 0
      this.pistol.mag.position.y = -0.348 - (isPistol ? magDrop * 0.92 : 0)
      this.pistol.mag.position.z = 0.045 + (isPistol ? magDrop * 0.22 : 0)

      // SG-12 pump-action slide cycle (slides back smoothly after each blast!)
      let pumpSlide = 0
      if (kit === 2 && g.pumpTimer > 0 && g.pumpTimer < 0.24) {
        pumpSlide = Math.sin((g.pumpTimer / 0.24) * Math.PI) * 0.12
      }
      this.shotgun.pump.position.z = -0.39 + pumpSlide
    }

    const firingFlash = kick > (kit === 5 ? 0.28 : kit === 7 ? 0.42 : 0.62) && firearm
    if (firingFlash && !this.lastFlashOn) {
      this.flashSpin = Math.random() * Math.PI * 2
    }
    this.lastFlashOn = firingFlash
    this.flashCarbine.visible = firingFlash && kit === 0
    this.flashHeavy.visible = firingFlash && kit === 1
    this.flashShotgun.visible = firingFlash && kit === 2
    this.flashRail.visible = firingFlash && kit === 4
    this.flashPhaser.visible = firingFlash && kit === 5
    this.flashPistol.visible = firingFlash && kit === 7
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
                : kit === 5
                  ? this.flashPhaser
                  : this.flashPistol
      f.material.rotation = this.flashSpin
    }

    this.weaponLight.intensity = firingFlash
      ? kit === 4
        ? 2.4
        : kit === 7
          ? 0.95
          : kit === 0
            ? 1.05
            : 1.95
      : 0
    this.weaponLight.color.setHex(
      kit === 4
        ? 0x4ef6ff
        : kit === 5
          ? 0xff8420
          : kit === 7
            ? 0xb8ffe8
            : g.archetype.electricGore
              ? 0x6ef6ff
              : 0xffa648,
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

    // Solaris Plasma Lightsaber: physical ignition extension, Fresnel GLSL shimmer, 3-hit asymmetric combo,
    // driving Q rush lunge, R figure-8 flourish, reactive guard parry recoil, volumetric ribbon trail & world light!
    const saberEquipped = kit === SABER_KIT && !g.held
    const deploy = g.saberDeploy
    const bladeActive = saberEquipped && deploy > 0.015
    const plasmaFlutter = 0.92 + 0.08 * Math.sin(g.time * 66) * Math.cos(g.time * 29 + 0.7)
    const dynamicFlare = Math.min(
      1,
      g.saberFlare +
        this.guard * 0.28 +
        (g.swing > 0 ? 0.35 : 0) +
        (g.saberFlourishTime > 0 ? 0.22 : 0) +
        Math.min(0.35, Math.abs(g.saberAngularVel) * 0.08),
    )

    this.saber.bladeGroup.visible = bladeActive
    this.saber.bladeGroup.scale.set(1, Math.max(0.001, deploy), 1)
    this.saber.coreMat.uniforms.uTime.value = g.time
    this.saber.coreMat.uniforms.uFlare.value = dynamicFlare
    this.saber.auraMat.uniforms.uTime.value = g.time
    this.saber.auraMat.uniforms.uFlare.value = dynamicFlare
    const auraPulse = 1 + (0.045 + dynamicFlare * 0.14) * Math.sin(g.time * 74)
    this.saber.aura.scale.set(auraPulse, 1, auraPulse)
    this.saber.throatGlow.visible = bladeActive
    this.saber.throatGlow.scale.setScalar((0.3 + dynamicFlare * 0.28) * Math.min(1, deploy * 2.2))
    this.saber.bladeLight.intensity = bladeActive ? (1.4 + dynamicFlare * 2.4) * deploy * plasmaFlutter : 0
    this.saber.chargeLedMat.color
      .setHex(g.saberParryKick > 0.15 ? 0xfff5c4 : this.guard > 0.35 ? 0x8efaff : 0x4ceeff)
      .multiplyScalar(1.6 + dynamicFlare * 1.4)

    // Asymmetric 3-hit combo, rush lunge, flourish spin & reactive guard parry choreography
    const activeBeat = (g.saberStep + 2) % 3
    const slashU = g.swing > 0 ? 1 - g.swing / Math.max(0.08, g.saberSwingDur) : 0
    const slashK = g.swing > 0 ? kineticSlashCurve(slashU) : 0
    const sp = this.sprintPose * (1 - this.guard) * (g.swing > 0 ? 0 : 1)
    const parrySnap = g.saberParryKick * g.saberParrySide

    let px = 0.39
    let py = -0.31
    let pz = -0.68
    let rx = -0.76
    let ry = 0.22
    let rz = -0.48

    if (g.saberFlourishTime > 0) {
      // Silky 0.62s Jedi figure-8 infinity wrist-twirl showcase!
      const fu = 1 - g.saberFlourishTime / 0.62
      const env = Math.sin(fu * Math.PI)
      const angle = fu * Math.PI * 2
      px = 0.22 + Math.sin(angle) * 0.24 * env
      py = -0.26 + Math.sin(angle * 2) * 0.14 * env
      pz = -0.72 - Math.cos(angle) * 0.1 * env
      rx = -0.58 + angle * 1.0 * env
      ry = 0.18 + Math.cos(angle) * 0.55 * env
      rz = -0.32 + Math.sin(angle) * 1.15 * env
    } else if (g.swing > 0) {
      if (g.saberRushSwing) {
        // Explosive driving forward Plasma Rush lunge cleave!
        px = 0.36 - slashK * 0.72
        py = -0.28 + slashK * 0.14
        pz = -0.66 - slashK * 0.38
        rx = -0.62 - slashK * 0.88
        ry = 0.16 - slashK * 0.68
        rz = -0.36 + slashK * 1.56
      } else if (activeBeat === 1) {
        // Beat 2: Rising left-to-right diagonal backhand riposte!
        px = -0.32 + slashK * 0.82
        py = -0.44 + slashK * 0.42
        pz = -0.68 - Math.sin(Math.max(0, slashU) * Math.PI) * 0.22
        rx = -1.16 + slashK * 0.62
        ry = -0.52 + slashK * 0.84
        rz = 1.08 - slashK * 1.66
      } else if (activeBeat === 2) {
        // Beat 3: Heavy wide overhead-to-low diagonal power cleaver!
        px = 0.44 - slashK * 0.96
        py = -0.14 - slashK * 0.22 + Math.sin(slashU * Math.PI) * 0.28
        pz = -0.64 - Math.sin(slashU * Math.PI) * 0.26
        rx = -0.38 - slashK * 1.05
        ry = 0.34 - slashK * 1.02
        rz = -0.82 + slashK * 2.25
      } else {
        // Beat 1: Crisp descending right-to-left diagonal forehand cleave!
        px = 0.42 - slashK * 0.86
        py = -0.26 + Math.sin(slashU * Math.PI) * 0.12 - slashK * 0.1
        pz = -0.68 - Math.sin(slashU * Math.PI) * 0.2
        rx = -0.72 - slashK * 0.56
        ry = 0.26 - slashK * 0.92
        rz = -0.52 + slashK * 1.92
      }
    } else {
      // Tactical sprint carry lean + gentle idle breathing poise
      px = 0.39 + sp * 0.05
      py = -0.31 - sp * 0.06
      pz = -0.68 + sp * 0.04
      rx = -0.76 - sp * 0.26
      ry = 0.22 + sp * 0.18
      rz = -0.48 - sp * 0.24
    }

    // Blend smoothly into Jedi Soresu cross-body Guard + reactive bolt-deflection parry kick!
    const grd = this.guard
    const guardX = -0.04 + parrySnap * 0.14
    const guardY = -0.18 + g.saberParryKick * 0.07
    const guardZ = -0.66 + g.saberParryKick * 0.08
    const guardRx = -0.08 - g.saberParryKick * 0.28
    const guardRy = 0.16 + parrySnap * 0.34
    const guardRz = 1.14 + parrySnap * 0.38

    this.saber.p.position.set(
      T.MathUtils.lerp(px, guardX, grd),
      T.MathUtils.lerp(py, guardY, grd),
      T.MathUtils.lerp(pz, guardZ, grd),
    )
    this.saber.p.rotation.set(
      T.MathUtils.lerp(rx, guardRx, grd),
      T.MathUtils.lerp(ry, guardRy, grd),
      T.MathUtils.lerp(rz, guardRz, grd),
    )

    // Update volumetric plasma motion-blur ribbon trail in first-person viewmodel space!
    if (this.root.visible && bladeActive) {
      this.root.updateMatrixWorld(true)
      const trailBoost =
        g.swing > 0
          ? 0.55 + Math.max(0, slashK) * 0.42
          : g.saberFlourishTime > 0
            ? 0.78
            : g.saberParryKick > 0.15
              ? 0.65
              : 0
      this.saberTrail.update(this.saber.p, deploy, safeDt, dYaw, dPitch, trailBoost, dynamicFlare)
    } else {
      this.saberTrail.clear()
    }

    // Drive live world-space Solaris plasma PointLight so the blade lights nearby walls, containers, sand & soldiers!
    if (bladeActive) {
      this._saberRight.set(1, 0, 0).applyQuaternion(g.camera.quaternion)
      this._saberWorldPos
        .copy(g.eye)
        .addScaledVector(g.forward, 0.78)
        .addScaledVector(this._saberRight, this.guard > 0.4 ? 0 : 0.24)
      this._saberWorldPos.y -= 0.08
      g.fx.updateSaberLight(
        true,
        this._saberWorldPos,
        (2.6 + dynamicFlare * 3.8) * deploy * plasmaFlutter,
        dynamicFlare,
      )
    } else {
      g.fx.updateSaberLight(false, this._saberWorldPos, 0, 0)
    }

    // Titan Shock Fist (Juggernaut)
    this.breacher.position.set(0.36 - swing * 0.22, -0.34 + swing * 0.14 + kick * 0.08, -0.58 - swing * 0.36)
    this.breacher.rotation.set(-0.18 + swing * 0.42, 0.15 - swing * 0.3, -0.15 + this.guard * 0.75)
  }
}
