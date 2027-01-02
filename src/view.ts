import * as T from 'three'
import { V, group } from './art'
import { SUN_DIRECTION } from './shaders'
import {
  rifle,
  heavyRifle,
  smartRifle,
  shotgun,
  railgun,
  phaser,
  sawblade,
  pistol,
  lightsaber,
  airstrikeDesignator,
  handGrenadeRig,
  muzzleFlashSprite,
  spell,
  sword,
  breacherFist,
  humanoid,
  disposeHumanoid,
  gauntlet,
} from './models'
import { isFirearmKit, WEAPON_ORDER, type WeaponId } from './weapons'
import { isDroneGrenade } from './grenades'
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
          float trailFade = pow(max(0.0, 1.0 - vUv.x), 3.1) * (1.0 - smoothstep(0.28, 0.96, vUv.x));
          float edgeFeather = smoothstep(0.0, 0.24, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y));
          float a = trailFade * edgeFeather * vAlpha;
          if (a < 0.014) discard;
          vec3 lead = vec3(0.92, 0.99, 1.0) * (1.75 + uFlare * 0.55);
          vec3 mid = vec3(0.12, 0.86, 1.0) * (1.25 + uFlare * 0.45);
          vec3 tail = vec3(0.02, 0.42, 0.98) * 0.65;
          vec3 col = mix(lead, mid, smoothstep(0.0, 0.28, vUv.x));
          col = mix(col, tail, smoothstep(0.28, 0.95, vUv.x));
          gl_FragColor = vec4(col * a * 0.54, a * 0.54);
        }
      `,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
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
  smart = smartRifle()
  shotgun = shotgun()
  railgun = railgun()
  phaser = phaser()
  sawblade = sawblade()
  pistol = pistol()
  saber = lightsaber()
  designator = airstrikeDesignator()
  handGrenade = handGrenadeRig()
  magic = spell()
  katana = sword(true)
  breacher = breacherFist()
  flashCarbine: T.Sprite
  flashHeavy: T.Sprite
  flashSmart: T.Sprite
  flashShotgun: T.Sprite
  flashRail: T.Sprite
  flashPhaser: T.Sprite
  flashSawblade: T.Sprite
  flashPistol: T.Sprite
  private operator?: ReturnType<typeof humanoid>
  accent: number
  archetypeId: ArchetypeId
  aim = 0
  guard = 0
  roll = 0
  sprintPose = 0
  weaponLight = new T.PointLight(0xff9a47, 0, 2.8)
  thirdWeapons: Record<WeaponId, T.Group>
  private thirdSaberBlade?: T.Object3D
  private katanaBlood?: T.Object3D
  private katanaBloodMat?: T.MeshPhysicalMaterial
  private saberTrail = new SaberTrail()
  private _saberWorldPos = new V()
  private _saberRight = new V()
  private _lightLocal = new V()
  private _invCamQ = new T.Quaternion()
  private _sunLocal = new V()
  private _rimLocal = new V()
  private sunKeyLight!: T.DirectionalLight
  private skyRimLight!: T.DirectionalLight

  // Critically-damped AAA mouse-look sway, jump/landing inertia & spring recoil state
  private prevYaw = 0
  private prevPitch = 0
  private yawInitialized = false
  private swayX = 0
  private swayY = 0
  private airLag = 0
  private flashSpin = 0
  private lastFlashOn = false
  private lastOpticKey = ''
  private sawRailAngle = 0
  private sawDiscSpin = 0
  private baseFlashScale: Record<'vx07' | 'k50' | 'sr01' | 'sg12' | 'm90' | 'x4' | 'p42' | 'm77', number> = {
    vx07: 0.52,
    k50: 0.9,
    sr01: 0.44,
    sg12: 0.82,
    m90: 1.08,
    x4: 0.78,
    p42: 0.34,
    m77: 0.68,
  }
  private oracleTintColor = new T.Color(0x76f6ff)
  private oracleTargetColor = new T.Color(0x76f6ff)
  private readonly _whiteColor = new T.Color(0xffffff)

  constructor(private game: Sandbox) {
    // Balanced PBR three-point + sky-IBL viewmodel rig dynamically synced to the world desert sun direction!
    this.scene.environmentIntensity = 0.94
    this.scene.add(new T.HemisphereLight(0xaad6ff, 0xd0925c, 0.86))
    this.sunKeyLight = new T.DirectionalLight(0xffe4be, 3.35)
    this.sunKeyLight.position.set(-4, 5.5, -2.5)
    this.skyRimLight = new T.DirectionalLight(0x9ccdff, 1.25)
    this.skyRimLight.position.set(3, 3.2, 2.2)
    const fill = new T.DirectionalLight(0xffcda0, 0.48)
    fill.position.set(1.2, -2.2, 2.8)
    this.scene.add(this.sunKeyLight, this.skyRimLight, fill)

    // Clone third-person weapon meshes BEFORE attaching first-person muzzle flashes and support hands.
    this.thirdWeapons = {
      vx07: this.rifle.p.clone(true),
      k50: this.heavy.p.clone(true),
      sr01: this.smart.p.clone(true),
      sg12: this.shotgun.p.clone(true),
      p42: this.pistol.p.clone(true),
      m90: this.railgun.p.clone(true),
      x4: this.phaser.p.clone(true),
      m77: this.sawblade.p.clone(true),
      arc: this.magic.p.clone(true),
      saber: this.saber.p.clone(true),
      katana: this.katana.clone(true),
      breacher: this.breacher.clone(true),
      airstrike: this.designator.p.clone(true),
      novastrike: this.designator.p.clone(true),
    }

    this.flashCarbine = muzzleFlashSprite(this.rifle.p, 0xffbe42, 0, -0.11, -0.85, 0.52)
    this.flashHeavy = muzzleFlashSprite(this.heavy.p, 0xffa832, 0, -0.15, -1.25, 0.9)
    this.flashSmart = muzzleFlashSprite(this.smart.p, 0xb4f4ff, 0, -0.142, -0.89, 0.44)
    this.flashShotgun = muzzleFlashSprite(this.shotgun.p, 0xff8228, 0, -0.12, -0.88, 0.82)
    this.flashRail = muzzleFlashSprite(this.railgun.p, 0x52f6ff, 0, -0.18, -1.28, 1.08)
    this.flashPhaser = muzzleFlashSprite(this.phaser.p, 0xff9228, 0, -0.15, -0.85, 0.78)
    this.flashSawblade = muzzleFlashSprite(this.sawblade.p, 0xff9a44, 0, -0.17, -0.96, 0.68)
    this.flashPistol = muzzleFlashSprite(this.pistol.p, 0xb8ffe8, 0, -0.094, -0.59, 0.34)

    this.root.add(
      this.rifle.p,
      this.heavy.p,
      this.smart.p,
      this.shotgun.p,
      this.railgun.p,
      this.phaser.p,
      this.sawblade.p,
      this.pistol.p,
      this.saber.p,
      this.designator.p,
      this.handGrenade.root,
      this.magic.p,
      this.katana,
      this.breacher,
    )
    this.root.add(this.weaponLight)
    this.weaponLight.position.set(0.15, -0.08, -0.78)
    this.scene.add(this.saberTrail.mesh)
    this.thirdSaberBlade = this.thirdWeapons.saber.getObjectByName('saberBlade') ?? undefined
    this.katanaBlood = this.katana.getObjectByName('bladeBlood') ?? undefined
    this.katanaBloodMat = this.katanaBlood?.userData.bloodMat as T.MeshPhysicalMaterial | undefined

    // Left support hand on firearms
    for (const gun of [
      this.rifle.p,
      this.heavy.p,
      this.shotgun.p,
      this.railgun.p,
      this.phaser.p,
      this.sawblade.p,
    ]) {
      const hand = gauntlet(gun, false)
      hand.position.set(-0.044, -0.226, -0.34)
      hand.rotation.set(0.31, -0.57, -0.66)
    }
    {
      // Lightweight ceramic-cyan support hand tucked along the SR-01 Oracle's slim carbon shroud
      const smartHand = gauntlet(this.smart.p, false, 0x76f6ff)
      smartHand.position.set(-0.04, -0.214, -0.36)
      smartHand.rotation.set(0.31, -0.56, -0.64)
    }
    {
      // Compact two-handed tactical pistol grip support hand
      const pistolHand = gauntlet(this.pistol.p, false, 0x52d89c)
      pistolHand.position.set(-0.048, -0.275, 0.04)
      pistolHand.rotation.set(0.34, -0.52, -0.58)
    }
    for (const bl of [this.katana, this.saber.p]) {
      const grip = gauntlet(bl, false, bl === this.saber.p ? 0x38e2ff : undefined)
      grip.position.set(-0.003, -0.155, 0.042)
      grip.rotation.set(0.99, 0.22, -1.26)
    }

    // Position third-person weapons on operator body/arm
    this.thirdWeapons.vx07.rotation.y = Math.PI
    this.thirdWeapons.vx07.position.set(-0.14, 0.23, 0.65)
    this.thirdWeapons.k50.rotation.y = Math.PI
    this.thirdWeapons.k50.position.set(-0.14, 0.24, 0.72)
    this.thirdWeapons.sr01.rotation.y = Math.PI
    this.thirdWeapons.sr01.position.set(-0.14, 0.23, 0.66)
    this.thirdWeapons.sg12.rotation.y = Math.PI
    this.thirdWeapons.sg12.position.set(-0.14, 0.22, 0.62)
    this.thirdWeapons.breacher.position.set(0, -0.45, 0.44)
    this.thirdWeapons.arc.position.set(0.37, 0.14, 0.6)
    this.thirdWeapons.katana.position.set(0, -0.33, 0.42)
    this.thirdWeapons.m90.rotation.y = Math.PI
    this.thirdWeapons.m90.position.set(-0.14, 0.24, 0.74)
    this.thirdWeapons.x4.rotation.y = Math.PI
    this.thirdWeapons.x4.position.set(-0.14, 0.22, 0.6)
    this.thirdWeapons.m77.rotation.y = Math.PI
    this.thirdWeapons.m77.position.set(-0.14, 0.23, 0.66)
    this.thirdWeapons.saber.position.set(0, -0.33, 0.42)
    this.thirdWeapons.p42.rotation.y = Math.PI
    this.thirdWeapons.p42.position.set(-0.14, 0.23, 0.56)
    this.thirdWeapons.airstrike.rotation.y = Math.PI
    this.thirdWeapons.airstrike.position.set(-0.08, 0.34, 0.48)
    this.thirdWeapons.novastrike.rotation.y = Math.PI
    this.thirdWeapons.novastrike.position.set(-0.08, 0.34, 0.48)

    this.accent = parseInt(game.settings.tint.slice(1), 16)
    this.archetypeId = game.archetype.id
  }

  private ensureOperator(tint: number) {
    if (!this.operator) {
      this.accent = tint
      this.archetypeId = this.game.archetype.id
      this.operator = humanoid(false, tint, this.game.archetype)
      this.attachThirdWeapons(this.operator)
      this.game.scene.add(this.operator.root)
    }
    return this.operator
  }

  private attachThirdWeapons(op: ReturnType<typeof humanoid>) {
    op.body.add(
      this.thirdWeapons.vx07,
      this.thirdWeapons.k50,
      this.thirdWeapons.sr01,
      this.thirdWeapons.sg12,
      this.thirdWeapons.arc,
      this.thirdWeapons.m90,
      this.thirdWeapons.x4,
      this.thirdWeapons.m77,
      this.thirdWeapons.p42,
      this.thirdWeapons.airstrike,
      this.thirdWeapons.novastrike,
    )
    op.arms[0].add(this.thirdWeapons.breacher, this.thirdWeapons.katana, this.thirdWeapons.saber)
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
    if (!old) return
    for (const id of WEAPON_ORDER) this.thirdWeapons[id].removeFromParent()
    old.root.removeFromParent()
    disposeHumanoid(old)
    this.operator = humanoid(false, tint, this.game.archetype)
    this.attachThirdWeapons(this.operator)
    this.game.scene.add(this.operator.root)
  }

  update(dt: number) {
    const g = this.game
    const { settings: s, kit, kick, motion, stride } = g
    const wId = g.weaponId
    const safeDt = Math.max(1e-4, dt)

    // Sync viewmodel key sun & sky counter-rim lights to the real world desert sun as player rotates 360 deg!
    this._invCamQ.copy(g.camera.quaternion).invert()
    this._sunLocal.copy(SUN_DIRECTION).applyQuaternion(this._invCamQ).multiplyScalar(6.0)
    // Keep a gentle forward lift so weapons never turn pitch-black when staring dead into the sun
    this._sunLocal.z = Math.min(this._sunLocal.z, 2.4)
    this.sunKeyLight.position.copy(this._sunLocal)
    this._rimLocal.set(0.65, 0.45, -0.58).applyQuaternion(this._invCamQ).multiplyScalar(5.0)
    this.skyRimLight.position.copy(this._rimLocal)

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

    this.aim = damp(this.aim, +g.aiming, wId === 'sr01' ? 28 : 22, dt)
    this.guard = damp(this.guard, +g.guarding, 22, dt)
    const cosY = Math.cos(g.yaw)
    const sinY = Math.sin(g.yaw)
    const lateralVel = g.velocity.x * cosY - g.velocity.z * sinY
    this.roll = damp(this.roll, lateralVel * 0.0055, 11, dt)

    // Smooth tactical sprint posture (blends out immediately when firing, ADSing, reloading, or holding a prop)
    const wantSprintPose =
      g.sprinting && !g.aiming && !g.guarding && g.reload <= 0 && g.kick < 0.15 && !g.held
    this.sprintPose = damp(this.sprintPose, +wantSprintPose, 11, dt)

    // Airborne vertical weapon inertia + landing compression
    const airTarget = g.grounded ? 0 : T.MathUtils.clamp(-g.velocity.y * 0.0055, -0.045, 0.045)
    this.airLag = damp(this.airLag, airTarget, 12, dt)

    const ads = this.aim
    const moveBob = motion * (1 - ads * 0.88)

    // Dynamic FOV: ADS zoom (deeper on K-50, M-90 & LD-9 Valkyrie/Nova optics), subtle sprint surge, dash warp & Bullet Time focus cinch
    const adsZoom =
      wId === 'airstrike' || wId === 'novastrike'
        ? 34
        : wId === 'm90'
          ? 32
          : wId === 'k50'
            ? 29
            : wId === 'sr01'
              ? 26
              : wId === 'sg12'
                ? 14
                : wId === 'x4'
                  ? 18
                  : wId === 'm77'
                    ? 19
                    : wId === 'p42'
                      ? 15
                      : 21
    const sprintFov = this.sprintPose * 3.8
    const speederFov = g.speeder.isRiding
      ? Math.min(14, Math.abs(g.speeder.speed) * 0.28) + g.speeder.boostBlend * 9.5
      : 0
    const overdriveFov =
      g.overdriveBlend * 7.5 + (g.gliding ? 5.0 : 0) + (g.redeployActive ? 13 : 0) + speederFov
    const targetFov =
      s.fov - ads * adsZoom + sprintFov + overdriveFov + (g.dashTime > 0 ? 12 : 0) - g.bulletTimeBlend * 5.5
    g.camera.fov = damp(g.camera.fov, targetFov, 15, dt)
    g.camera.updateProjectionMatrix()

    const showOperator = !g.redeployActive && s.third && g.camera.position.distanceTo(g.eye) > 0.73
    let o = this.operator
    if (showOperator) {
      const tint = parseInt(s.tint.slice(1), 16)
      if (!o) {
        o = this.ensureOperator(tint)
      } else if (tint !== this.accent || g.archetype.id !== this.archetypeId) {
        this.accent = tint
        this.archetypeId = g.archetype.id
        this.rebuildOperator(tint)
        o = this.operator!
      }
    }

    if (o) o.root.visible = showOperator
    const swing = g.swing > 0 ? Math.sin((1 - g.swing / 0.38) * Math.PI) : 0
    const changeRaw = Math.max(0, g.switchTime / 0.22)
    // Weighted equip draw curve (ease-out back settle)
    const change = changeRaw * changeRaw
    const ammoDip = g.ammoSwitchTime > 0 ? Math.sin(Math.min(1, g.ammoSwitchTime / 0.32) * Math.PI) : 0
    const firearm = isFirearmKit(kit)
    const curGun = firearm ? g.currentFirearm() : undefined
    const reloadDur = curGun ? curGun.reloadTime : 1.25
    const reloadProg = g.reload > 0 ? 1 - g.reload / reloadDur : 0

    if (o && o.root.visible) {
      if (g.speeder.isRiding) {
        const sp = g.speeder.root.position
        o.root.position.set(sp.x, sp.y - 0.56, sp.z)
        o.root.rotation.y = g.speeder.yaw + Math.PI
        o.body.position.y = 0.88
        o.body.position.z = -0.18
        o.body.rotation.set(0.32, 0, g.speeder.bank * 0.65)
        o.legs.forEach((l, i) => {
          l.position.y = 0.68
          l.position.z = -0.05
          l.scale.y = 0.76
          l.rotation.x = i ? 0.58 : 0.58
        })
        o.arms[0].rotation.set(-1.12, 0.22, -0.12)
        o.arms[1].rotation.set(-1.12, -0.22, 0.12)
        for (const id of WEAPON_ORDER) this.thirdWeapons[id].visible = false
      } else {
        const p = g.renderPosition
        const cr = g.crouch
        const footOffset = g.capsuleHalfH + 0.345 + 0.02
        o.root.position.set(p.x, p.y - footOffset, p.z)
        o.root.rotation.y = g.yaw + Math.PI
        o.body.position.y = 1.09 - cr * 0.54
        o.body.position.z = cr * 0.12
        o.body.rotation.set(-g.pitch * 0.54 + cr * 0.34, -swing * 1.44, 0)
        o.legs.forEach((l, i) => {
          l.position.y = 0.922 - cr * 0.42
          l.position.z = (i ? -0.12 : 0.14) * cr
          l.scale.y = 1 - cr * 0.42
          l.rotation.x = (i ? 1 : -1) * Math.sin(stride) * motion * (0.57 - cr * 0.2) + (i ? 0.42 : -0.52) * cr
        })
        o.arms[0].rotation.set(-0.59 - swing, 0.32, -0.16 - swing)
        const gThrow3p =
          g.grenadeThrowAnim > 0
            ? Math.sin((1 - g.grenadeThrowAnim / 0.36) * Math.PI) *
              (isDroneGrenade(g.grenadeThrowKind) ? 0.28 : 1.0)
            : 0
        const gCook3p = g.grenadePrime ? (g.grenadePrime.cooking ? 0.92 : 0.68) : 0
        o.arms[1].rotation.set(-0.72 - gCook3p - gThrow3p * 1.15, -0.36 + gThrow3p * 0.42, 0.18)

        for (const id of WEAPON_ORDER) this.thirdWeapons[id].visible = !g.held && id === wId
        if (wId === 'saber' || wId === 'katana') {
          const w = this.thirdWeapons[wId]
          const thirdSlash =
            wId === 'saber' && g.swing > 0
              ? kineticSlashCurve(1 - g.swing / Math.max(0.08, g.saberSwingDur))
              : swing
          o.arms[0].rotation.set(-0.3 - thirdSlash * 0.44, 0.07 + thirdSlash * 0.68, -0.26)
          w.rotation.set(0.66 + thirdSlash * 1.42, 0, 0.26 - this.guard * 1.65)
          if (wId === 'saber' && this.thirdSaberBlade) {
            const d = Math.max(0.001, g.saberDeploy)
            this.thirdSaberBlade.visible = g.saberDeploy > 0.015
            this.thirdSaberBlade.scale.set(1, d, 1)
          }
        } else if (wId === 'breacher') {
          o.arms[0].rotation.set(-0.45 - swing * 1.2, 0.18, -0.1)
        }
        this.thirdWeapons.arc.children[1].rotation.y = g.time * 2
      }
    }

    // First-person viewmodels
    this.root.visible = !showOperator && !g.redeployActive && !g.speeder.isRiding
    this.rifle.p.visible = wId === 'vx07'
    this.heavy.p.visible = wId === 'k50'
    this.smart.p.visible = wId === 'sr01'
    this.shotgun.p.visible = wId === 'sg12'
    this.railgun.p.visible = wId === 'm90'
    this.phaser.p.visible = wId === 'x4'
    this.sawblade.p.visible = wId === 'm77'
    this.pistol.p.visible = wId === 'p42'
    this.saber.p.visible = wId === 'saber'
    // Hide handheld SOFLAM housing once raised all the way into full binocular optical HUD!
    const isDesignator = wId === 'airstrike' || wId === 'novastrike'
    this.designator.p.visible = isDesignator && ads < 0.72
    this.breacher.visible = wId === 'breacher'
    this.magic.p.visible = wId === 'arc'
    this.katana.visible = wId === 'katana'

    // Organic idle breathing sway + figure-8 walking/sprinting bob + mouse-look lag + landing dip!
    const adsDamp = 1 - ads * 0.82
    const breathX = Math.sin(g.time * 1.45) * 0.0028 * adsDamp
    const breathY = Math.sin(g.time * 2.9) * 0.0022 * adsDamp
    const bobScale = (1 + this.sprintPose * 0.72) * (1 - g.crouch * 0.42)
    const bobX = Math.sin(stride) * 0.015 * moveBob * bobScale
    const bobY = Math.abs(Math.cos(stride)) * -0.016 * moveBob * bobScale
    const landDrop = g.landingDip * 0.052 * (1 - ads * 0.55)
    const crouchPose = g.crouch * (1 - ads * 0.85)

    this.root.position.set(
      bobX + breathX - this.swayX * 0.55 * adsDamp - crouchPose * 0.014,
      bobY +
        breathY -
        this.swayY * 0.45 * adsDamp +
        this.airLag -
        landDrop -
        crouchPose * 0.016 -
        0.39 * change -
        (g.held ? 0.36 : 0),
      Math.sin(stride * 2) * 0.006 * this.sprintPose + crouchPose * 0.012,
    )
    this.root.rotation.set(
      -change * 0.54 + this.swayY * 1.35 * adsDamp - g.landingDip * 0.06,
      this.swayX * 1.55 * adsDamp,
      this.roll * (1 - ads * 0.8) -
        this.swayX * 1.15 * adsDamp +
        Math.sin(stride) * 0.018 * this.sprintPose +
        crouchPose * 0.055,
    )

    // Firearm & exotic energy gun hip / ADS / tactical sprint / 3-beat reload / mechanical animations!
    const recoilScale = s.recoil * g.archetype.recoilMult
    if (firearm && curGun) {
      const opticKey = `${curGun.id}:${curGun.modeId}`
      if (opticKey !== this.lastOpticKey) {
        this.lastOpticKey = opticKey
        const dotMesh =
          wId === 'vx07'
            ? this.rifle.dot
            : wId === 'k50'
              ? this.heavy.dot
              : wId === 'sr01'
                ? this.smart.dot
                : wId === 'sg12'
                  ? this.shotgun.dot
                  : wId === 'm90'
                    ? this.railgun.dot
                    : wId === 'x4'
                      ? this.phaser.dot
                      : wId === 'm77'
                        ? this.sawblade.dot
                        : this.pistol.dot
        const mat = dotMesh.material as T.ShaderMaterial
        if (mat?.uniforms?.uReticleColor && mat?.uniforms?.uTintColor) {
          mat.uniforms.uReticleColor.value.setHex(curGun.opticColor)
          mat.uniforms.uTintColor.value.setHex(curGun.opticTint)
        }
        const fSprite =
          wId === 'vx07'
            ? this.flashCarbine
            : wId === 'k50'
              ? this.flashHeavy
              : wId === 'sr01'
                ? this.flashSmart
                : wId === 'sg12'
                  ? this.flashShotgun
                  : wId === 'm90'
                    ? this.flashRail
                    : wId === 'x4'
                      ? this.flashPhaser
                      : wId === 'm77'
                        ? this.flashSawblade
                        : this.flashPistol
        fSprite.material.color.setHex(curGun.flashColor).multiplyScalar(1.75)
        fSprite.scale.setScalar(this.baseFlashScale[curGun.id] * curGun.flashScale)
      }

      const gun =
        wId === 'vx07'
          ? this.rifle.p
          : wId === 'k50'
            ? this.heavy.p
            : wId === 'sr01'
              ? this.smart.p
              : wId === 'sg12'
                ? this.shotgun.p
                : wId === 'm90'
                  ? this.railgun.p
                  : wId === 'x4'
                    ? this.phaser.p
                    : wId === 'm77'
                      ? this.sawblade.p
                      : this.pistol.p

      // 3-beat tactical reload choreography + crisp ammo-mode selector cant!
      let cantRoll = -0.34 * ammoDip
      let cantPitch = 0.14 * ammoDip
      let cantYaw = 0.16 * ammoDip
      let reloadY = -0.055 * ammoDip
      let reloadZ = 0.032 * ammoDip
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
      const isPistol = wId === 'p42'
      const isSmart = wId === 'sr01'
      const zBase =
        wId === 'm90'
          ? -0.52
          : wId === 'k50'
            ? -0.5
            : isSmart
              ? -0.518
              : wId === 'x4'
                ? -0.51
                : wId === 'm77'
                  ? -0.52
                  : isPistol
                    ? -0.49
                    : -0.534
      const kickZ =
        wId === 'm90'
          ? 0.115
          : wId === 'k50'
            ? 0.095
            : wId === 'sg12'
              ? 0.082
              : wId === 'm77'
                ? 0.076
                : isSmart
                  ? 0.036
                  : wId === 'x4'
                    ? 0.026
                  : isPistol
                    ? 0.042
                    : 0.054
      const kickPitch =
        wId === 'm90'
          ? 0.105
          : wId === 'k50'
            ? 0.088
            : wId === 'sg12'
              ? 0.105
              : wId === 'm77'
                ? 0.072
                : isSmart
                  ? 0.034
                  : wId === 'x4'
                    ? 0.02
                    : isPistol
                      ? 0.072
                      : 0.048
      const torque = g.recoilTorque * kick * (isSmart ? 0.018 : 0.032) * (1 - ads * 0.65)

      gun.position.set(
        (isPistol ? 0.21 : isSmart ? 0.228 : 0.241) * (1 - ads) - sp * 0.08,
        (isPistol ? -0.132 : isSmart ? -0.146 : -0.153) * (1 - ads) -
          (isPistol ? 0.008 : 0.01) * ads -
          sp * 0.065 +
          reloadY,
        zBase + ads * (isPistol ? 0.145 : isSmart ? 0.195 : 0.188) + sp * 0.04 + kick * kickZ + reloadZ,
      )
      gun.rotation.set(
        0.065 * (1 - ads) - sp * 0.26 + kick * kickPitch * recoilScale + cantPitch,
        (isPistol ? 0.12 : 0.144) * (1 - ads) + sp * 0.46 + cantYaw,
        -0.071 * (1 - ads) + sp * 0.28 + torque + cantRoll,
      )

      // Reciprocating bolts, pistol slide, sliding magazines, SR-01 Micro-Forge core, and shotgun pump-action!
      this.rifle.bolt.position.z = -0.03 + (wId === 'vx07' ? Math.min(1, kick * 1.15) * 0.11 : 0)
      this.rifle.mag.position.y = -0.33 - (wId === 'vx07' ? magDrop : 0)
      this.heavy.bolt.position.z = 0.12 + (wId === 'k50' ? Math.min(1, kick * 0.9) * 0.14 : 0)
      this.heavy.mag.position.y = -0.375 - (wId === 'k50' ? magDrop : 0)
      this.smart.mag.position.y = -0.295 - (isSmart ? magDrop * 0.85 : 0)
      if (isSmart) {
        const scan = g.oracleScan
        this.oracleTargetColor.setHex(scan.accentHex)
        this.oracleTintColor.lerp(this.oracleTargetColor, Math.min(1, dt * 16))
        const forgePulse = 1 + Math.sin(g.time * (scan.locked ? 16 : 6)) * (scan.locked ? 0.14 : 0.06)
        const shotFlare = Math.min(1, kick * 1.8)
        this.smart.forgeCore.rotation.y += safeDt * (2.6 + (scan.locked ? 3.4 : 0) + shotFlare * 18)
        this.smart.forgeCore.rotation.x = Math.sin(g.time * 3.1) * 0.34
        this.smart.forgeCore.scale.setScalar(forgePulse + shotFlare * 0.28)
        this.smart.forgeCoreMat.emissive.copy(this.oracleTintColor)
        this.smart.forgeCoreMat.emissiveIntensity = 2.2 + (scan.locked ? 1.1 : 0) + shotFlare * 2.4
        this.smart.statusMat.color.copy(this.oracleTintColor).multiplyScalar(1.85 + shotFlare * 1.2)
        const smartOpticMat = this.smart.dot.material as T.ShaderMaterial
        if (smartOpticMat?.uniforms?.uReticleColor) {
          smartOpticMat.uniforms.uReticleColor.value.copy(this.oracleTintColor)
          smartOpticMat.uniforms.uBrightness.value = 2.75 + (scan.locked ? 0.65 : 0) + ads * 0.45
        }
        this.flashSmart.material.color.copy(this.oracleTintColor).lerp(this._whiteColor, 0.45).multiplyScalar(1.85)
      }
      this.railgun.mag.position.y = -0.34 - (wId === 'm90' ? magDrop : 0)
      this.phaser.mag.position.y = -0.305 - (wId === 'x4' ? magDrop : 0)
      this.sawblade.mag.position.y = -0.335 - (wId === 'm77' ? magDrop : 0)
      if (wId === 'm77') {
        const targetAngle =
          curGun.modeId === 'saw_vert' ? Math.PI * 0.5 : curGun.modeId === 'saw_diag' ? Math.PI * 0.25 : 0
        this.sawRailAngle = damp(this.sawRailAngle, targetAngle, 16, dt)
        this.sawblade.rail.rotation.z = this.sawRailAngle
        const sawMat = this.sawblade.dot.material as T.ShaderMaterial
        if (sawMat?.uniforms?.uReticleAngle) sawMat.uniforms.uReticleAngle.value = this.sawRailAngle
        const hasDisc = (g.settings.infiniteAmmo || g.ammo > 0) && g.reload <= 0
        const chamberFeed = g.attack > 0 ? Math.max(0, 1 - g.attack / curGun.fireInterval) : 1
        this.sawblade.disc.visible = hasDisc && chamberFeed > 0.22
        this.sawblade.disc.position.z = -0.14 - Math.min(1, chamberFeed * 1.35) * 0.2
        this.sawDiscSpin += safeDt * (g.aiming ? 26 : 16)
        this.sawblade.disc.rotation.y = this.sawDiscSpin
      }
      const pistolRack =
        isPistol && g.reload > 0 && reloadProg > 0.78 && reloadProg < 0.94
          ? Math.sin(((reloadProg - 0.78) / 0.16) * Math.PI) * 0.095
          : 0
      this.pistol.slide.position.z = isPistol ? Math.max(Math.min(1, kick * 1.45) * 0.095, pistolRack) : 0
      this.pistol.mag.position.y = -0.348 - (isPistol ? magDrop * 0.92 : 0)
      this.pistol.mag.position.z = 0.045 + (isPistol ? magDrop * 0.22 : 0)

      // SG-12 pump-action slide cycle (slides back smoothly after each blast!)
      let pumpSlide = 0
      if (wId === 'sg12' && g.pumpTimer > 0 && g.pumpTimer < 0.24) {
        pumpSlide = Math.sin((g.pumpTimer / 0.24) * Math.PI) * 0.12
      }
      this.shotgun.pump.position.z = -0.39 + pumpSlide
    }

    const firingFlash = kick > (wId === 'x4' ? 0.28 : wId === 'sr01' ? 0.36 : wId === 'p42' ? 0.42 : 0.62) && firearm
    if (firingFlash && !this.lastFlashOn) {
      this.flashSpin = Math.random() * Math.PI * 2
    }
    this.lastFlashOn = firingFlash
    this.flashCarbine.visible = firingFlash && wId === 'vx07'
    this.flashHeavy.visible = firingFlash && wId === 'k50'
    this.flashSmart.visible = firingFlash && wId === 'sr01'
    this.flashShotgun.visible = firingFlash && wId === 'sg12'
    this.flashRail.visible = firingFlash && wId === 'm90'
    this.flashPhaser.visible = firingFlash && wId === 'x4'
    this.flashSawblade.visible = firingFlash && wId === 'm77'
    this.flashPistol.visible = firingFlash && wId === 'p42'
    if (firingFlash) {
      const f =
        wId === 'vx07'
          ? this.flashCarbine
          : wId === 'k50'
            ? this.flashHeavy
            : wId === 'sr01'
              ? this.flashSmart
              : wId === 'sg12'
                ? this.flashShotgun
                : wId === 'm90'
                  ? this.flashRail
                  : wId === 'x4'
                    ? this.flashPhaser
                    : wId === 'm77'
                      ? this.flashSawblade
                      : this.flashPistol
      f.material.rotation = this.flashSpin
    }

    // Arc Conduit
    this.magic.p.position.set(-0.354, -0.457 + kick * 0.07, -0.64 - kick * 0.19)
    this.magic.orb.rotation.set(g.time * 0.46, g.time * 2.4, 0.26)
    this.magic.orb.position.y = 0.238 + Math.sin(g.time * 2.6) * 0.018
    this.magic.orb.scale.setScalar(0.76 + g.mana * 0.0024)

    // Phantom Katana
    this.katana.position.set(
      0.406 - swing * 0.77 + this.guard * 0.01,
      -0.297 + swing * 0.18 + this.guard * 0.13,
      -0.701 - swing * 0.12,
    )
    this.katana.rotation.set(
      -0.82 - 0.41 * swing + 0.69 * this.guard,
      0.23 - swing * 0.74,
      -0.54 + swing * 1.71 + this.guard * 1.61,
    )
    if (this.katanaBlood && this.katanaBloodMat) {
      const bb = g.bladeBlood
      this.katanaBlood.visible = bb > 0.015
      if (this.katanaBlood.visible) {
        this.katanaBloodMat.opacity = Math.min(0.95, bb * 1.15)
        this.katanaBloodMat.roughness = 0.05 + (1 - bb) * 0.45
        this.katanaBloodMat.clearcoat = 0.35 + bb * 0.65
      }
    }

    // Solaris Plasma Lightsaber: physical ignition extension, Fresnel GLSL shimmer, 3-hit asymmetric combo,
    // driving Q rush lunge, R figure-8 flourish, reactive guard parry recoil, volumetric ribbon trail & world light!
    const saberEquipped = wId === 'saber' && !g.held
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

    // Drive single permanent FP viewmodel PointLight across firearms, Solaris Lightsaber & Arc Conduit (NUM_POINT_LIGHTS === 1)
    if (firearm && curGun) {
      this.weaponLight.position.set(0.15, -0.08, -0.78)
      this.weaponLight.distance = 2.8
      this.weaponLight.intensity = firingFlash
        ? wId === 'm90' || curGun.modeId === 'bolter'
          ? 2.4
          : wId === 'sr01'
            ? 1.55
            : wId === 'p42'
              ? 0.95
              : wId === 'vx07'
                ? curGun.modeId === 'ap'
                  ? 1.22
                  : 1.05
                : 1.95
        : wId === 'sr01'
          ? 0.26
          : 0
      this.weaponLight.color.setHex(
        wId === 'sr01'
          ? g.oracleScan.accentHex
          : curGun.modeIndex > 0
            ? curGun.flashColor
            : wId === 'm90'
              ? 0x4ef6ff
              : wId === 'x4'
                ? 0xff8420
                : wId === 'm77'
                  ? 0xff8040
                  : wId === 'p42'
                    ? 0xb8ffe8
                    : g.archetype.electricGore
                      ? 0x6ef6ff
                      : 0xffa648,
      )
    } else if (wId === 'saber') {
      this.saber.p.updateMatrix()
      this._lightLocal.set(0, 0.62, 0.1).applyMatrix4(this.saber.p.matrix)
      this.weaponLight.position.copy(this._lightLocal)
      this.weaponLight.color.setHex(0x38e4ff)
      this.weaponLight.distance = 3.0
      this.weaponLight.intensity = bladeActive ? (1.4 + dynamicFlare * 2.4) * deploy * plasmaFlutter : 0
    } else if (wId === 'arc') {
      this.weaponLight.position.copy(this.magic.p.position).add(this.magic.orb.position)
      this.weaponLight.color.setHex(0x00ffff)
      this.weaponLight.distance = 0.85
      this.weaponLight.intensity = 0.55
    } else {
      this.weaponLight.position.set(0.15, -0.08, -0.78)
      this.weaponLight.distance = 2.8
      this.weaponLight.intensity = 0
    }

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

    // Drive live world-space Solaris plasma / 3P Arc Conduit PointLight so NUM_POINT_LIGHTS stays strictly constant!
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
        dynamicFlare > 0.55 ? 0x8efaff : 0x36e4ff,
        5.6 + dynamicFlare * 3.8,
      )
    } else if (wId === 'arc' && !g.held && showOperator && o) {
      o.root.updateMatrixWorld(true)
      this.thirdWeapons.arc.children[1].getWorldPosition(this._saberWorldPos)
      g.fx.updateSaberLight(true, this._saberWorldPos, 0.55, 0x00ffff, 0.85)
    } else {
      g.fx.updateSaberLight(false)
    }

    // LD-9 Valkyrie / LD-9 Nova Laser Target Designator (raises smoothly to eye for optical rangefinder binocular zoom!)
    if (isDesignator) {
      const isNovaDes = wId === 'novastrike'
      const sp = this.sprintPose * (1 - ads)
      this.designator.p.position.set(
        T.MathUtils.lerp(0.24 - sp * 0.06, 0.0, ads),
        T.MathUtils.lerp(-0.22 - sp * 0.05, -0.02, ads),
        T.MathUtils.lerp(-0.56 + kick * 0.04, -0.22, ads),
      )
      this.designator.p.rotation.set(
        T.MathUtils.lerp(0.08 - sp * 0.22, 0.0, ads),
        T.MathUtils.lerp(-0.18 + sp * 0.3, 0.0, ads),
        T.MathUtils.lerp(-0.06 + sp * 0.16, 0.0, ads),
      )
      const locked = g.airstrike.preview.mode === 'base'
      const danger = g.airstrike.preview.mode === 'danger'
      const ledHex = g.airstrike.active
        ? isNovaDes
          ? 0x5cf4ff
          : 0xff3422
        : g.airstrike.cooldown > 0
          ? 0xffa824
          : danger
            ? 0xff2618
            : isNovaDes
              ? 0x5cf4ff
              : locked
                ? 0x4effa6
                : 0xff7830
      const pulse = 1.4 + 0.9 * Math.sin(g.time * (g.airstrike.active || danger ? 14 : 5))
      this.designator.statusLedMat.color.setHex(ledHex).multiplyScalar(pulse)
      ;(this.designator.laserEmitGlow.material as T.SpriteMaterial).color.setHex(
        isNovaDes ? 0x5cf4ff : 0xff2818,
      )
      this.designator.laserEmitGlow.visible = g.airstrike.canCall && !g.held && !g.grenadePrime
    }

    // Left-hand Ordnance Rig:
    // - M-67 Frag / M-99 HE: grenade cooking & overhand whip throw
    // - M-99R HE Rocket / M-99S HE Strike / M-1000 Nova: steady handheld laser designator & drone uplink (never hand-thrown!)
    const priming = g.grenadePrime
    const throwing = g.grenadeThrowAnim > 0
    this.handGrenade.root.visible = !g.held && (!!priming || throwing)
    if (this.handGrenade.root.visible) {
      const gKind = priming ? priming.kind : g.grenadeThrowKind
      const isDroneDes = isDroneGrenade(gKind)
      const desColor = gKind === 'he_strike' ? 0xff5828 : gKind === 'he_rocket' ? 0xff9c2a : 0x66f4ff
      const desFlashColor = gKind === 'he_strike' ? 0xff8a48 : gKind === 'he_rocket' ? 0xffc864 : 0x9cfaff
      const desGlowColor = gKind === 'he_strike' ? 0xff5422 : gKind === 'he_rocket' ? 0xff9624 : 0x62f4ff
      this.handGrenade.frag.visible = gKind === 'frag'
      this.handGrenade.he.visible = gKind === 'he'
      this.handGrenade.nova.visible = isDroneDes
      if (isDroneDes) {
        ;(this.handGrenade.novaGlow.material as T.SpriteMaterial).color.setHex(desGlowColor)
      }
      if (priming) {
        const lift = Math.min(1, priming.holdTime * 7.5)
        if (isDroneDes) {
          // Steady handheld laser designator aiming pose (zero grenade pin-pull or overhand whip!)
          this.handGrenade.root.position.set(
            T.MathUtils.lerp(-0.42, -0.21, lift),
            T.MathUtils.lerp(-0.42, -0.16, lift) + Math.sin(g.time * 2.6) * 0.0025,
            T.MathUtils.lerp(-0.26, -0.46, lift),
          )
          this.handGrenade.root.rotation.set(0.04 + (1 - lift) * 0.25, 0.14, -0.05)
          const pulse = 1.85 + 0.75 * Math.sin(g.time * 10)
          this.handGrenade.novaCoreMat.color.setHex(desColor).multiplyScalar(pulse)
          this.handGrenade.novaGlow.scale.setScalar(0.2 + 0.05 * Math.sin(g.time * 10))
        } else {
          const cooking = priming.cooking
          const urgent = cooking && priming.fuse < 0.8
          const pinSnap = cooking ? Math.exp(-priming.cookTime * 18) * 0.032 : 0
          const tremor = urgent ? Math.sin(g.time * 52) * 0.008 : 0
          this.handGrenade.root.position.set(
            T.MathUtils.lerp(-0.42, -0.22, lift) + tremor - pinSnap * 0.45,
            T.MathUtils.lerp(-0.46, -0.15, lift) +
              Math.sin(g.time * (cooking ? 4.5 : 2.8)) * (cooking ? 0.005 : 0.0035) +
              pinSnap,
            T.MathUtils.lerp(-0.28, -0.44, lift) + pinSnap * 0.65,
          )
          this.handGrenade.root.rotation.set(
            0.18 + (1 - lift) * 0.4 - pinSnap * 3.8,
            0.25,
            -0.18 + (cooking ? -0.06 : 0),
          )
          if (cooking) {
            const blink = Math.sin(g.time * (urgent ? 32 : 12)) > 0
            this.handGrenade.fragLedMat.color
              .setHex(blink ? 0xff4622 : 0x52100a)
              .multiplyScalar(blink ? 2.4 : 0.8)
            this.handGrenade.heLedMat.color
              .setHex(blink ? 0xff921c : 0x522208)
              .multiplyScalar(blink ? 2.8 : 0.8)
          } else {
            // Steady safe standby glow while aiming with safety spoon held
            this.handGrenade.fragLedMat.color.setHex(0x82e854).multiplyScalar(1.15)
            this.handGrenade.heLedMat.color.setHex(0xd88830).multiplyScalar(1.2)
          }
        }
        this.handGrenade.mount.visible = true
      } else if (isDroneDes) {
        // Crisp uplink launch-confirm kick & stow for Nova / HE drone designator (NOT a grenade throw!)
        const u = 1 - g.grenadeThrowAnim / 0.36
        const kickBack = Math.exp(-u * 9) * 0.045
        const drop = Math.max(0, (u - 0.25) / 0.75)
        this.handGrenade.root.position.set(-0.21 - drop * 0.14, -0.16 - drop * 0.28, -0.46 + kickBack)
        this.handGrenade.root.rotation.set(0.04 + kickBack * 3.2 - drop * 0.3, 0.14, -0.05)
        this.handGrenade.novaCoreMat.color.setHex(desFlashColor).multiplyScalar(2.8 * (1 - drop))
        this.handGrenade.novaGlow.scale.setScalar(0.28 * (1 - drop))
        this.handGrenade.mount.visible = true
      } else {
        // Crisp overhand whip-release animation for Frag / HE grenades!
        const u = 1 - g.grenadeThrowAnim / 0.36
        const whip = Math.sin(Math.min(1, u * 1.45) * Math.PI)
        this.handGrenade.root.position.set(
          -0.22 + whip * 0.18,
          -0.15 + whip * 0.14 - u * 0.28,
          -0.44 - whip * 0.38,
        )
        this.handGrenade.root.rotation.set(0.18 - whip * 1.25, 0.25 - whip * 0.35, -0.18 + whip * 0.4)
        // Hide the grenade mesh once released past peak of throw!
        this.handGrenade.mount.visible = u < 0.35
      }
    }

    // Titan Shock Fist (Juggernaut)
    this.breacher.position.set(0.36 - swing * 0.22, -0.34 + swing * 0.14 + kick * 0.08, -0.58 - swing * 0.36)
    this.breacher.rotation.set(-0.18 + swing * 0.42, 0.15 - swing * 0.3, -0.15 + this.guard * 0.75)
  }
}
