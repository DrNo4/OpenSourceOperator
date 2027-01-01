import * as T from 'three'
import { V, box, cylinder, glass, group, lit, texture, type Vec } from './art'
import type { Effects } from './effects'
import { applyNaniteDissolveShader, type NaniteDissolveUniforms } from './shaders'

let _speederGlowTex: T.CanvasTexture | null = null
function getSpeederGlowTex(): T.CanvasTexture {
  if (!_speederGlowTex) {
    _speederGlowTex = texture(64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 2, 32, 32, 30)
      g.addColorStop(0, 'rgba(255,255,255,1)')
      g.addColorStop(0.35, 'rgba(140,248,255,0.65)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g
      c.fillRect(0, 0, 64, 64)
    })
  }
  return _speederGlowTex
}

export type SpeederState = 'inactive' | 'printing' | 'riding' | 'coasting' | 'reclaiming'

export type SpeederInput = {
  throttle: number // -1..+1 (W/S)
  steer: number // -1..+1 (A/D: +1 = right, -1 = left)
  boost: boolean // Shift
  hop: boolean // Space edge press
  aimYaw: number // player mouse yaw (radians, 0 = -Z forward)
}

export type SpeederCallbacks = {
  sampleGroundY: (x: number, z: number) => number
  moveCapsule: (delta: Vec) => Vec
  onRamCheck: (pos: Vec, vel: Vec, speed: number, riding: boolean) => boolean
  onAudioReclaim?: (pos: Vec) => void
  onAudioHop?: (pos: Vec) => void
  onAudioBoost?: (pos: Vec) => void
}

export const SPEEDER_CRUISE_SPEED = 35.0
export const SPEEDER_BOOST_SPEED = 50.0
export const SPEEDER_REVERSE_SPEED = 13.0
export const SPEEDER_HOVER_HEIGHT = 1.04
const PRINT_DURATION = 0.65
const COAST_MAX_DURATION = 5.2
const RECLAIM_DURATION = 1.35

const _fwd = new V()
const _right = new V()
const _delta = new V()
const _dustPos = new V()
const _dustVel = new V()
const _euler = new T.Euler(0, 0, 0, 'YXZ')

function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2)
  if (r < 0) r += Math.PI * 2
  return r - Math.PI
}

function dampAngle(cur: number, target: number, lambda: number, dt: number): number {
  const diff = wrapAngle(target - cur)
  return cur + diff * (1 - Math.exp(-lambda * dt))
}

/**
 * Aegis VX-Skiff — On-Demand Omnimatter Hover-Speeder (Sector 06 Fast Cross-Map Travel).
 * - 3D-prints directly beneath the operator in 0.65s using the unified cyan hex-grid Omnimatter shader.
 * - Rides smoothly across chunked desert heightfields, base slabs, and blast craters via 3-point hover suspension.
 * - Supports plasma afterburner boost (`Shift`), repulsor-hop vaults (`Space`), high-speed kinetic ramming,
 *   first-person cockpit console & third-person chase view, and mid-speed bailout into Exo-Glide / Bullet Time
 *   followed by automated Aegis IP-Denial Omnimatter Reclamation (zero stranded-vehicle clutter!).
 */
export class OmnimatterSpeeder {
  readonly root = new T.Group()
  private bodyPivot = new T.Group()
  private naniteUniforms: NaniteDissolveUniforms = {
    uDissolve: { value: 1 },
    uTime: { value: 0 },
    uBaseY: { value: 0 },
  }
  private ownedGeos: T.BufferGeometry[] = []
  private ownedMats: T.Material[] = []
  private plumeL!: T.Mesh
  private plumeR!: T.Mesh
  private plumeMat!: T.MeshBasicMaterial
  private glowL!: T.Sprite
  private glowR!: T.Sprite
  private underGlow!: T.Sprite
  private stripMat!: T.MeshBasicMaterial
  private dashCanvas!: HTMLCanvasElement
  private dashCtx!: CanvasRenderingContext2D | null
  private dashTex!: T.CanvasTexture
  private lastDashSpeed = -1
  private lastDashBoost = -1
  private lastDashState = ''

  state: SpeederState = 'inactive'
  pos = new V()
  prevPos = new V()
  vel = new V()
  yaw = 0
  pitch = 0
  bank = 0
  speed = 0
  boostFuel = 100
  boosting = false
  boostBlend = 0
  hopCooldown = 0
  grounded = true
  private stateTimer = 0
  private dustAccum = 0
  private sparkAccum = 0
  private boostCueArmed = true
  private hoverHeightOffset = 0

  constructor(parent: T.Object3D) {
    this.root.name = 'aegisOmnimatterSpeeder'
    this.root.visible = false
    this.root.add(this.bodyPivot)
    parent.add(this.root)
    this.buildModel()
  }

  get isActive(): boolean {
    return this.state !== 'inactive'
  }

  get isRiding(): boolean {
    return this.state === 'printing' || this.state === 'riding'
  }

  private trackGeo<G extends T.BufferGeometry>(g: G): G {
    this.ownedGeos.push(g)
    return g
  }

  private trackMat<M extends T.Material>(m: M): M {
    this.ownedMats.push(m)
    return m
  }

  private buildModel() {
    // Aegis aerospace ceramic-white, stealth dark carbon & brushed titanium with live Omnimatter assembly/dissolve shader!
    const ceramic = this.trackMat(
      new T.MeshStandardMaterial({
        color: 0xe2e9ef,
        roughness: 0.32,
        metalness: 0.16,
        envMapIntensity: 1.2,
      }),
    )
    const carbon = this.trackMat(
      new T.MeshStandardMaterial({
        color: 0x1a222b,
        roughness: 0.48,
        metalness: 0.36,
        envMapIntensity: 1.05,
      }),
    )
    const titanium = this.trackMat(
      new T.MeshStandardMaterial({
        color: 0x6e8090,
        roughness: 0.28,
        metalness: 0.86,
        envMapIntensity: 1.35,
      }),
    )
    const slate = this.trackMat(
      new T.MeshStandardMaterial({
        color: 0x2d3b48,
        roughness: 0.42,
        metalness: 0.44,
        envMapIntensity: 1.1,
      }),
    )
    const saddleMat = this.trackMat(
      new T.MeshStandardMaterial({
        color: 0x161b21,
        roughness: 0.72,
        metalness: 0.08,
        envMapIntensity: 0.85,
      }),
    )
    const windshieldMat = this.trackMat(glass(0x52e8ff, 0.26, 0.05, 1.85))
    this.stripMat = this.trackMat(lit(0x4cf4ff, 2.8))

    applyNaniteDissolveShader(ceramic, this.naniteUniforms)
    applyNaniteDissolveShader(carbon, this.naniteUniforms)
    applyNaniteDissolveShader(titanium, this.naniteUniforms)
    applyNaniteDissolveShader(slate, this.naniteUniforms)
    applyNaniteDissolveShader(saddleMat, this.naniteUniforms)

    const b = this.bodyPivot
    // Model faces -Z forward (yaw = 0 -> -Z), centered at y = 0 (hover plane sits ~0.48m below center)

    // Central armored keel spine & lower repulsor belly
    box(b, carbon, 0, -0.18, 0.05, 0.62, 0.24, 2.55, 0.04)
    box(b, slate, 0, -0.02, -0.15, 0.76, 0.22, 1.65, 0.04)
    // Lower grav-emitter plates
    cylinder(b, titanium, 0, -0.32, -0.82, 0.34, 0.06, 12)
    cylinder(b, titanium, 0, -0.32, 0.78, 0.32, 0.06, 12)
    box(b, this.stripMat, 0, -0.34, -0.82, 0.44, 0.03, 0.44).castShadow = false
    box(b, this.stripMat, 0, -0.34, 0.78, 0.4, 0.03, 0.4).castShadow = false

    // Twin forward split aerospace repulsor prongs (-Z)
    for (const s of [-1, 1]) {
      // Main sculpted ceramic forward fork blade
      const prong = box(b, ceramic, s * 0.42, -0.06, -1.28, 0.26, 0.2, 1.56, 0.04)
      prong.rotation.y = s * -0.08
      prong.rotation.z = s * -0.14
      // Inner titanium stabilizer spar
      const spar = box(b, titanium, s * 0.3, -0.12, -1.35, 0.1, 0.14, 1.38)
      spar.rotation.y = s * -0.08
      // Nose air-intake accent winglet
      const fin = box(b, carbon, s * 0.56, -0.04, -1.52, 0.18, 0.05, 0.72)
      fin.rotation.z = s * 0.24
      // Glowing cyan forward grav-rail strips (clearly visible in 1P cockpit view!)
      const rail = box(b, this.stripMat, s * 0.42, 0.05, -1.36, 0.045, 0.028, 1.24)
      rail.rotation.y = s * -0.08
      rail.castShadow = false

      // Side armor cowls & foot pegs
      const cowl = box(b, ceramic, s * 0.46, 0.02, 0.12, 0.2, 0.28, 1.12, 0.03)
      cowl.rotation.z = s * 0.18
      box(b, titanium, s * 0.48, -0.22, 0.24, 0.24, 0.05, 0.28)

      // Rear twin thruster nacelles (+Z)
      const pod = cylinder(b, carbon, s * 0.36, 0.02, 1.18, 0.19, 0.88, 12)
      pod.rotation.x = Math.PI / 2
      const ring = cylinder(b, titanium, s * 0.36, 0.02, 1.62, 0.21, 0.12, 12)
      ring.rotation.x = Math.PI / 2
      const finRear = box(b, ceramic, s * 0.55, 0.14, 1.14, 0.08, 0.32, 0.68)
      finRear.rotation.z = s * -0.35
      // Rear cyan accent strip
      box(b, this.stripMat, s * 0.56, 0.2, 1.18, 0.03, 0.05, 0.52).castShadow = false
    }

    // Forward aerodynamic cowl + tinted holographic HUD windscreen
    const noseCap = box(b, ceramic, 0, 0.18, -0.82, 0.58, 0.18, 0.82, 0.04)
    noseCap.rotation.x = 0.24
    const screen = box(b, windshieldMat, 0, 0.34, -0.78, 0.52, 0.24, 0.04)
    screen.rotation.x = -0.62
    screen.castShadow = false

    // Articulated handlebars + steering yoke (visible cleanly at bottom of 1P view!)
    box(b, titanium, 0, 0.26, -0.44, 0.16, 0.14, 0.16)
    for (const s of [-1, 1]) {
      const bar = cylinder(b, titanium, s * 0.32, 0.28, -0.38, 0.028, 0.52, 8)
      bar.rotation.z = Math.PI / 2
      bar.rotation.y = s * -0.26
      const grip = cylinder(b, saddleMat, s * 0.5, 0.28, -0.33, 0.036, 0.22, 8)
      grip.rotation.z = Math.PI / 2
      grip.rotation.y = s * -0.26
    }

    // Live Diegetic Cockpit Telemetry Display (Speed + Boost Gauge right in front of the pilot!)
    this.dashCanvas = document.createElement('canvas')
    this.dashCanvas.width = 256
    this.dashCanvas.height = 96
    this.dashCtx = this.dashCanvas.getContext('2d')
    this.dashTex = new T.CanvasTexture(this.dashCanvas)
    this.dashTex.colorSpace = T.SRGBColorSpace
    const dashMat = this.trackMat(new T.MeshBasicMaterial({ map: this.dashTex, toneMapped: false }))
    const dashPlane = new T.Mesh(this.trackGeo(new T.PlaneGeometry(0.42, 0.16)), dashMat)
    dashPlane.position.set(0, 0.3, -0.58)
    dashPlane.rotation.x = -0.55
    dashPlane.castShadow = false
    b.add(dashPlane)
    this.redrawDash()

    // Sculpted operator saddle & rear tail fairing
    box(b, saddleMat, 0, 0.14, 0.34, 0.44, 0.16, 0.92, 0.04)
    const tail = box(b, ceramic, 0, 0.22, 0.98, 0.5, 0.18, 0.72, 0.04)
    tail.rotation.x = -0.14
    box(b, this.stripMat, 0, 0.26, 1.32, 0.38, 0.045, 0.05).castShadow = false

    // Twin Rear Plasma Thruster Plumes (+Z tail)
    const plumeGeo = this.trackGeo(new T.ConeGeometry(0.14, 1.25, 10, 1, true))
    plumeGeo.rotateX(Math.PI / 2)
    plumeGeo.translate(0, 0, 0.62)
    this.plumeMat = this.trackMat(
      new T.MeshBasicMaterial({
        color: new T.Color(0x4cf4ff).multiplyScalar(2.6),
        transparent: true,
        opacity: 0.75,
        blending: T.AdditiveBlending,
        side: T.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      }),
    )
    this.plumeL = new T.Mesh(plumeGeo, this.plumeMat)
    this.plumeL.position.set(-0.36, 0.02, 1.66)
    this.plumeL.castShadow = false
    this.plumeR = new T.Mesh(plumeGeo, this.plumeMat)
    this.plumeR.position.set(0.36, 0.02, 1.66)
    this.plumeR.castShadow = false
    b.add(this.plumeL, this.plumeR)

    const makeGlow = (colHex: number, x: number, y: number, z: number, size: number) => {
      const m = this.trackMat(
        new T.SpriteMaterial({
          map: getSpeederGlowTex(),
          color: colHex,
          transparent: true,
          opacity: 0.85,
          blending: T.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      )
      const sp = new T.Sprite(m)
      sp.position.set(x, y, z)
      sp.scale.setScalar(size)
      b.add(sp)
      return sp
    }
    this.glowL = makeGlow(0x4cf4ff, -0.36, 0.02, 1.72, 0.95)
    this.glowR = makeGlow(0x4cf4ff, 0.36, 0.02, 1.72, 0.95)
    this.underGlow = makeGlow(0x3ce8ff, 0, -0.45, -0.1, 2.2)

    this.root.traverse((o) => {
      o.userData.noCarve = true
    })
  }

  private redrawDash() {
    const ctx = this.dashCtx
    if (!ctx) return
    const spd = Math.round(Math.abs(this.speed))
    const fuel = Math.round(this.boostFuel)
    const stKey = this.boosting ? 'BOOST' : this.state === 'printing' ? 'PRINT' : 'CRUISE'
    if (spd === this.lastDashSpeed && Math.abs(fuel - this.lastDashBoost) < 3 && stKey === this.lastDashState) {
      return
    }
    this.lastDashSpeed = spd
    this.lastDashBoost = fuel
    this.lastDashState = stKey

    ctx.fillStyle = '#07141f'
    ctx.fillRect(0, 0, 256, 96)
    ctx.strokeStyle = this.boosting ? '#ffb444' : '#4cf4ff'
    ctx.lineWidth = 4
    ctx.strokeRect(3, 3, 250, 90)
    ctx.fillStyle = '#7ef8ff'
    ctx.font = '800 17px "Barlow Condensed", sans-serif'
    ctx.fillText(`VX-SKIFF // ${stKey}`, 14, 24)
    ctx.fillStyle = '#ffffff'
    ctx.font = '900 38px "Barlow Condensed", sans-serif'
    ctx.fillText(`${spd}`, 14, 62)
    ctx.fillStyle = '#92b6c9'
    ctx.font = '700 15px "Barlow Condensed", sans-serif'
    ctx.fillText('M/S', 74, 58)
    // Boost bar
    ctx.fillStyle = '#122838'
    ctx.fillRect(14, 72, 228, 12)
    ctx.fillStyle = this.boosting ? '#ffae38' : '#44f2ff'
    ctx.fillRect(14, 72, Math.round((228 * Math.max(0, Math.min(100, fuel))) / 100), 12)
    this.dashTex.needsUpdate = true
  }

  /** 3D-print and mount the Omnimatter Hover-Speeder right beneath `playerPos`! */
  summon(playerPos: Vec, playerYaw: number, groundY: number, initialVel?: Vec, fx?: Effects) {
    this.state = 'printing'
    this.stateTimer = 0
    this.yaw = playerYaw
    this.pitch = 0
    this.bank = 0
    this.boostFuel = Math.max(this.boostFuel, 75)
    this.boosting = false
    this.boostBlend = 0
    this.hopCooldown = 0
    this.grounded = true
    this.dustAccum = 0
    this.sparkAccum = 0
    this.boostCueArmed = true

    const hoverY = Math.max(playerPos.y - 0.15, groundY + SPEEDER_HOVER_HEIGHT)
    this.pos.set(playerPos.x, hoverY, playerPos.z)
    this.prevPos.copy(this.pos)
    if (initialVel) {
      this.vel.set(initialVel.x * 0.7, Math.max(0, initialVel.y * 0.25), initialVel.z * 0.7)
    } else {
      this.vel.set(0, 0, 0)
    }
    this.speed = Math.hypot(this.vel.x, this.vel.z)
    this.naniteUniforms.uDissolve.value = 1.0
    this.naniteUniforms.uBaseY.value = this.pos.y - 0.45
    this.root.visible = true
    this.syncTransform(1)
    this.redrawDash()

    if (fx) {
      fx.burst(new V(this.pos.x, this.pos.y - 0.15, this.pos.z), 0x4cf4ff, 22, 6.8)
    }
  }

  /** Dismount smoothly: returns launch velocity for the player while the uncrewed skiff coasts & auto-reclaims! */
  dismount(fx?: Effects): { exitPos: Vec; exitVel: Vec } {
    const exitPos = new V(this.pos.x, this.pos.y + 0.55, this.pos.z)
    const exitVel = new V(this.vel.x * 0.52, Math.max(4.6, this.vel.y * 0.4 + 4.8), this.vel.z * 0.52)
    this.boosting = false
    if (this.state === 'printing' || this.state === 'riding') {
      const horizSpeed = Math.hypot(this.vel.x, this.vel.z)
      if (horizSpeed > 8.5) {
        this.state = 'coasting'
        this.stateTimer = 0
      } else {
        this.state = 'reclaiming'
        this.stateTimer = 0
      }
      if (fx) fx.burst(new V(this.pos.x, this.pos.y, this.pos.z), 0x58f4ff, 10, 4.5)
    }
    return { exitPos, exitVel }
  }

  /** Instant clean teardown (used on sector switch, reset, save load, or player death). */
  clear() {
    this.state = 'inactive'
    this.stateTimer = 0
    this.speed = 0
    this.vel.set(0, 0, 0)
    this.pitch = 0
    this.bank = 0
    this.boosting = false
    this.boostBlend = 0
    this.root.visible = false
  }

  /** Advance speeder simulation at fixed 60 Hz step (riding, printing, coasting, or IP-Denial reclaiming). */
  update(
    dt: number,
    time: number,
    input: SpeederInput,
    cb: SpeederCallbacks,
    fx?: Effects,
  ): { riderPos: Vec | null; rammedImpact: boolean } {
    if (this.state === 'inactive') return { riderPos: null, rammedImpact: false }
    this.prevPos.copy(this.pos)
    this.naniteUniforms.uTime.value = time
    this.hopCooldown = Math.max(0, this.hopCooldown - dt)
    let rammedImpact = false

    // 1. Materialization phase (0.65s hex-grid Omnimatter assembly right underneath the pilot — still drivable!)
    if (this.state === 'printing') {
      this.stateTimer += dt
      const p = Math.min(1, this.stateTimer / PRINT_DURATION)
      // Sweep uDissolve 1.0 -> 0.0 smoothly so the hover-speeder prints cleanly from raw Omnimatter!
      this.naniteUniforms.uDissolve.value = Math.max(0, 1 - p * p * (3 - 2 * p))
      this.sparkAccum += dt
      if (fx && this.sparkAccum >= 0.09) {
        this.sparkAccum = 0
        fx.burst(new V(this.pos.x, this.pos.y + 0.05, this.pos.z), 0x56f6ff, 5, 4.2)
      }
      if (p >= 1) {
        this.state = 'riding'
        this.stateTimer = 0
        this.naniteUniforms.uDissolve.value = 0
      }
    }

    // 2. Active Riding (printing + riding both allow immediate throttle/steer so summoning feels snappy!)
    if (this.state === 'printing' || this.state === 'riding') {
      // Smooth steering: blend mouse aim heading + A/D crisp turn/carve
      const steerRate = 2.65
      if (Math.abs(input.steer) > 0.01) {
        this.yaw -= input.steer * steerRate * dt
      }
      // Align gently toward mouse heading while accelerating or cruising
      const alignRate = Math.abs(input.throttle) > 0.05 || this.speed > 5 ? 5.8 : 3.2
      this.yaw = dampAngle(this.yaw, input.aimYaw, alignRate, dt)

      const sinY = Math.sin(this.yaw)
      const cosY = Math.cos(this.yaw)
      _fwd.set(-sinY, 0, -cosY)
      _right.set(cosY, 0, -sinY)

      // Boost energy management
      const wantBoost = input.boost && input.throttle > 0.1 && this.boostFuel > 4
      if (wantBoost) {
        if (this.boostCueArmed) {
          this.boostCueArmed = false
          cb.onAudioBoost?.(this.pos)
        }
        this.boosting = true
        this.boostFuel = Math.max(0, this.boostFuel - dt * 26)
      } else {
        this.boosting = false
        if (!input.boost) this.boostCueArmed = true
        this.boostFuel = Math.min(100, this.boostFuel + dt * 22)
      }
      this.boostBlend = T.MathUtils.damp(this.boostBlend, this.boosting ? 1 : 0, 8.5, dt)

      // Target horizontal velocity with smooth grip + carved drift on turns
      const maxSpd = this.boosting ? SPEEDER_BOOST_SPEED : SPEEDER_CRUISE_SPEED
      const targetFwdSpeed =
        input.throttle > 0
          ? input.throttle * maxSpd
          : input.throttle < 0
            ? input.throttle * SPEEDER_REVERSE_SPEED
            : 0
      const targetStrafe = input.steer * (this.speed > 10 ? 7.5 : 10.5)
      const desiredVx = _fwd.x * targetFwdSpeed + _right.x * targetStrafe
      const desiredVz = _fwd.z * targetFwdSpeed + _right.z * targetStrafe
      const accelLambda = input.throttle !== 0 ? (this.boosting ? 5.2 : 3.8) : 2.1
      const blend = 1 - Math.exp(-accelLambda * dt)
      this.vel.x += (desiredVx - this.vel.x) * blend
      this.vel.z += (desiredVz - this.vel.z) * blend

      // 3-point terrain heightfield sampling for smooth dune/crater hovering & pitch attitude!
      const gCenter = cb.sampleGroundY(this.pos.x, this.pos.z)
      const gFront = cb.sampleGroundY(this.pos.x + _fwd.x * 1.45, this.pos.z + _fwd.z * 1.45)
      const gRear = cb.sampleGroundY(this.pos.x - _fwd.x * 1.35, this.pos.z - _fwd.z * 1.35)
      const gRef = Math.max(gCenter, (gFront + gRear) * 0.5)
      const targetY = gRef + SPEEDER_HOVER_HEIGHT + Math.sin(time * 3.8) * 0.045
      const heightErr = targetY - this.pos.y

      // Repulsor Hop (Space) — vault barriers, boulders, and crater lips!
      if (input.hop && this.hopCooldown <= 0 && this.pos.y < gRef + SPEEDER_HOVER_HEIGHT + 1.35) {
        this.vel.y = 10.2
        this.hopCooldown = 1.45
        this.grounded = false
        cb.onAudioHop?.(this.pos)
        if (fx) fx.burst(new V(this.pos.x, gCenter + 0.15, this.pos.z), 0x56f4ff, 14, 6.2)
      }

      if (heightErr > -0.65 && this.vel.y <= 2.2) {
        // Inside anti-grav cushion envelope: critically damped spring suspension!
        const springAcc = heightErr * 46 - this.vel.y * 9.5
        this.vel.y += springAcc * dt
        this.grounded = true
      } else {
        // Airborne off a dune crest or Repulsor Hop!
        this.vel.y -= 18.5 * dt
        this.grounded = false
      }

      // Move via Rapier player character controller for rock-solid wall/gate/rock sliding!
      _delta.copy(this.vel).multiplyScalar(dt)
      const actual = cb.moveCapsule(_delta)
      this.pos.add(actual)

      // Clamp safely above terrain surface so standing rider capsule (halfHeight 0.555 + radius 0.345 = 0.90m)
      // NEVER embeds into freshly streamed/cratered pending-broadphase terrain heightfields
      const postGround = cb.sampleGroundY(this.pos.x, this.pos.z)
      const minY = postGround + 0.92
      if (this.pos.y < minY) {
        this.pos.y = minY
        if (this.vel.y < 0) this.vel.y = 0
        this.grounded = true
      }
      // Keep inside Sector 06 playable expanse
      this.pos.x = T.MathUtils.clamp(this.pos.x, -582, 582)
      this.pos.z = T.MathUtils.clamp(this.pos.z, -582, 582)

      // Reflect actual horizontal collision damping back into velocity
      if (dt > 1e-4) {
        const actVx = actual.x / dt
        const actVz = actual.z / dt
        this.vel.x = T.MathUtils.lerp(this.vel.x, actVx, 0.55)
        this.vel.z = T.MathUtils.lerp(this.vel.z, actVz, 0.55)
      }
      this.speed = this.vel.x * _fwd.x + this.vel.z * _fwd.z

      // Dynamic banking roll & terrain-following pitch attitude!
      const yawTurnErr = wrapAngle(input.aimYaw - this.yaw)
      const targetBank = T.MathUtils.clamp(
        -input.steer * 0.28 + yawTurnErr * 0.45,
        -0.36,
        0.36,
      ) * Math.min(1, Math.hypot(this.vel.x, this.vel.z) / 14 + 0.2)
      this.bank = T.MathUtils.damp(this.bank, targetBank, 9.5, dt)

      const slopePitch = Math.atan2(gFront - gRear, 2.8)
      const airPitch = this.grounded ? 0 : T.MathUtils.clamp(this.vel.y * 0.032, -0.24, 0.24)
      const accelPitch = this.boostBlend * 0.055
      const targetPitch = T.MathUtils.clamp(slopePitch * 0.65 + airPitch + accelPitch, -0.35, 0.35)
      this.pitch = T.MathUtils.damp(this.pitch, targetPitch, 10, dt)

      // Kinetic ramming check against hostile squads & explosive barrels
      const absSpd = Math.hypot(this.vel.x, this.vel.z)
      if (absSpd > 11.5) {
        rammedImpact = cb.onRamCheck(this.pos, this.vel, absSpd, true)
      }

      // Desert dust wake & repulsor glow
      if (fx && this.grounded && absSpd > 7) {
        this.dustAccum += dt * (absSpd / 18) * (this.boosting ? 1.55 : 1)
        if (this.dustAccum >= 0.08) {
          this.dustAccum = 0
          _dustPos.set(
            this.pos.x - _fwd.x * 1.45 + (Math.random() - 0.5) * 0.7,
            postGround + 0.14,
            this.pos.z - _fwd.z * 1.45 + (Math.random() - 0.5) * 0.7,
          )
          _dustVel.set(-_fwd.x * 2.2 + (Math.random() - 0.5) * 1.6, 1.3 + Math.random() * 0.9, -_fwd.z * 2.2)
          fx.smoke(_dustPos.clone(), _dustVel.clone(), {
            color: 0xc9a980,
            size: this.boosting ? 0.95 : 0.68,
            grow: 2.1,
            life: 0.72,
            opacity: 0.34,
          })
        }
      }

      this.updateVisuals(time, absSpd)
      this.redrawDash()
      return { riderPos: this.pos, rammedImpact }
    }

    // 3. Uncrewed Coasting (after mid-speed bailout -> cruises forward like a hover-missile before reclaiming!)
    if (this.state === 'coasting') {
      this.stateTimer += dt
      const drag = Math.exp(-0.55 * dt)
      this.vel.x *= drag
      this.vel.z *= drag
      const gY = cb.sampleGroundY(this.pos.x, this.pos.z)
      const targetY = gY + SPEEDER_HOVER_HEIGHT * 0.85
      this.vel.y += ((targetY - this.pos.y) * 32 - this.vel.y * 8) * dt
      this.pos.addScaledVector(this.vel, dt)
      if (this.pos.y < gY + 0.5) {
        this.pos.y = gY + 0.5
        this.vel.y = 0
      }
      this.bank = T.MathUtils.damp(this.bank, 0, 5, dt)
      this.pitch = T.MathUtils.damp(this.pitch, 0, 5, dt)
      const absSpd = Math.hypot(this.vel.x, this.vel.z)
      this.speed = absSpd

      const hitSomething = absSpd > 8 && cb.onRamCheck(this.pos, this.vel, absSpd, false)
      if (hitSomething) {
        this.vel.multiplyScalar(0.18)
        rammedImpact = true
      }
      if (hitSomething || absSpd < 4.5 || this.stateTimer >= COAST_MAX_DURATION) {
        this.state = 'reclaiming'
        this.stateTimer = 0
        cb.onAudioReclaim?.(this.pos)
      }
      this.updateVisuals(time, absSpd)
      return { riderPos: null, rammedImpact }
    }

    // 4. Aegis IP-Denial Omnimatter Reclamation (clean hex-grid dissolve back into raw Omnimatter!)
    if (this.state === 'reclaiming') {
      this.stateTimer += dt
      const t = Math.min(1, this.stateTimer / RECLAIM_DURATION)
      this.vel.multiplyScalar(Math.exp(-4.5 * dt))
      this.pos.addScaledVector(this.vel, dt)
      this.naniteUniforms.uDissolve.value = t
      this.sparkAccum += dt
      if (fx && this.sparkAccum >= 0.12) {
        this.sparkAccum = 0
        fx.burst(new V(this.pos.x, this.pos.y + 0.15, this.pos.z), 0x4cf4ff, 6, 4.8)
      }
      this.updateVisuals(time, 0)
      if (t >= 1) {
        this.clear()
      }
    }

    return { riderPos: null, rammedImpact }
  }

  private updateVisuals(time: number, absSpd: number) {
    this.hoverHeightOffset = Math.sin(time * 4.2) * 0.035
    this.naniteUniforms.uBaseY.value = this.pos.y - 0.45

    const throttleNorm = Math.min(1, absSpd / SPEEDER_CRUISE_SPEED)
    const plumeScaleZ = 0.25 + throttleNorm * 0.85 + this.boostBlend * 1.15 + Math.sin(time * 46) * 0.08
    const plumeScaleXY = 0.72 + this.boostBlend * 0.45
    const reclaimingFade = this.state === 'reclaiming' ? Math.max(0, 1 - this.naniteUniforms.uDissolve.value * 1.6) : 1

    this.plumeL.scale.set(plumeScaleXY, plumeScaleXY, plumeScaleZ * reclaimingFade)
    this.plumeR.scale.set(plumeScaleXY, plumeScaleXY, plumeScaleZ * reclaimingFade)
    const colHex = this.boostBlend > 0.35 ? 0xffb648 : 0x4cf4ff
    this.plumeMat.color.setHex(colHex).multiplyScalar(2.2 + this.boostBlend * 1.3)
    this.plumeMat.opacity = (0.35 + throttleNorm * 0.45 + this.boostBlend * 0.2) * reclaimingFade
    this.stripMat.color.setHex(this.boostBlend > 0.45 ? 0x9ef8ff : 0x4cf4ff).multiplyScalar(2.4 + this.boostBlend * 1.1)

    const glowSize = (0.65 + throttleNorm * 0.45 + this.boostBlend * 0.7) * reclaimingFade
    this.glowL.scale.setScalar(glowSize)
    this.glowR.scale.setScalar(glowSize)
    this.underGlow.scale.setScalar((1.65 + this.boostBlend * 0.75) * reclaimingFade)
    this.glowL.visible = this.glowR.visible = this.underGlow.visible = reclaimingFade > 0.05
  }

  /** Interpolated render sync matching 60 Hz sim to high-refresh displays. */
  syncTransform(alpha = 1) {
    if (!this.root.visible) return
    this.root.position.copy(this.pos).lerp(this.prevPos, 1 - alpha)
    this.root.position.y += this.hoverHeightOffset
    _euler.set(this.pitch, this.yaw, this.bank, 'YXZ')
    this.root.quaternion.setFromEuler(_euler)
  }

  dispose() {
    this.clear()
    this.dashTex.dispose()
    for (const g of this.ownedGeos) g.dispose()
    for (const m of this.ownedMats) m.dispose()
    this.root.parent?.remove(this.root)
  }
}
