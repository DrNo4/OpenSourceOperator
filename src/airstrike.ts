import * as T from 'three'
import { V, type Vec } from './art'
import { glow, jdamBomb, novaDrone, valkyrieJet } from './models'
import type { Effects } from './effects'
import type { ResolvedNovaDelivery } from './grenades'

export type AirstrikeTargetMode = 'none' | 'tactical' | 'base' | 'danger'
export type AirstrikeOrdnance = 'jdam' | 'nova'

export type AirstrikeImpactEvent = {
  pos: Vec
  radius: number
  mega: boolean
  ordnance: AirstrikeOrdnance
}

export type AirstrikeDesignatorPreview = {
  valid: boolean
  point: Vec
  distance: number
  mode: AirstrikeTargetMode
}

type ActiveBomb = {
  mesh: T.Group
  active: boolean
  detonated: boolean
  whistled: boolean
  releaseTime: number
  impactTime: number
  startPos: Vec
  targetPos: Vec
  mega: boolean
  smokeAccum: number
}

type ShockwaveSlot = {
  dome: T.Mesh
  domeMat: T.MeshBasicMaterial
  ring: T.Mesh
  ringMat: T.MeshBasicMaterial
  active: boolean
  age: number
  maxAge: number
  maxRadius: number
}

type FireballSlot = {
  mesh: T.Mesh
  mat: T.MeshBasicMaterial
  active: boolean
  age: number
  maxAge: number
  startPos: Vec
  vel: Vec
  startScale: number
  endScale: number
  isCore: boolean
}

export const AIRSTRIKE_COOLDOWN_SEC = 10.5
export const AIRSTRIKE_DANGER_CLOSE_M = 18.0

const _dir = new V()
const _up = new V(0, 1, 0)
const _jetFwd = new V()
const _jetRight = new V()
const _jetPos = new V()

/**
 * Self-contained Tactical Air Strike Controller & Pooled VFX System:
 * - Live LD-9 Valkyrie laser designator beam + animated ground target reticle
 * - Twin low-altitude stealth strike fighters with afterburners & contrails
 * - 6 ballistic JDAM / GBU bunker-buster bombs with whistles & tracers
 * - Expanding 3D Mach shockwave domes, ground pressure rings, & towering mushroom fireballs
 * - Persistent post-strike smoldering ruins smoke & ember emitter
 * All geometries & materials are pre-allocated inside a single root Group (zero scene.children leaks!).
 */
export class AirstrikeController {
  root = new T.Group()
  active = false
  cooldown = 0
  elapsed = 0
  strikesCalled = 0
  craterTriggered = false
  willCraterBase = false
  activeOrdnance: AirstrikeOrdnance = 'jdam'
  previewOrdnance: AirstrikeOrdnance = 'jdam'
  activeNovaDelivery: ResolvedNovaDelivery = 'orbit'
  previewNovaDelivery: ResolvedNovaDelivery = 'orbit'
  strikeCenter = new V()
  preview: AirstrikeDesignatorPreview = {
    valid: false,
    point: new V(),
    distance: 0,
    mode: 'none',
  }

  private radioInboundPlayed = false
  private jetAudioPlayed = false
  private radioSplashPlayed = false
  private flightDir = new V(1, 0, -0.22).normalize()
  private flightOrigin = new V()
  private markerSmokeAccum = 0
  private ruinSmokeAccum = 0
  private craterTriggerTime = 3.24

  // Live targeting preview visuals
  private previewGroup = new T.Group()
  private laserBeam: T.Mesh
  private laserMat: T.MeshBasicMaterial
  private outerRing: T.Mesh
  private outerRingMat: T.MeshBasicMaterial
  private innerRing: T.Mesh
  private innerRingMat: T.MeshBasicMaterial
  private bracketGroup = new T.Group()
  private bracketMat: T.MeshBasicMaterial
  private previewShaft: T.Mesh
  private previewShaftMat: T.MeshBasicMaterial
  private previewNovaSphere: T.Mesh
  private previewNovaSphereMat: T.ShaderMaterial

  // Locked strike beacon visuals
  private beaconGroup = new T.Group()
  private beaconShaft: T.Mesh
  private beaconShaftMat: T.MeshBasicMaterial
  private beaconRing: T.Mesh
  private beaconRingMat: T.MeshBasicMaterial
  private beaconFlare: T.Sprite

  // Twin Valkyrie jets
  private jets: { root: T.Group; afterburnerGroup: T.Group; trailAccum: number }[] = []

  // 6 pooled JDAM bombs
  private bombs: ActiveBomb[] = []

  // Dedicated Heavy Nova Strike Drone for LD-9 Nova mode (Orbital OR Player-launched!)
  private novaDrop: {
    mesh: T.Group
    plume: T.Mesh
    delivery: ResolvedNovaDelivery
    active: boolean
    detonated: boolean
    soundPlayed: boolean
    releaseTime: number
    impactTime: number
    startPos: Vec
    targetPos: Vec
    loftHeight: number
    radius: number
    trailAccum: number
  }

  // 8 pooled expanding shockwave domes + ground blast rings
  private shockwaves: ShockwaveSlot[] = []

  // 18 pooled towering fireball / mushroom cloud spheres
  private fireballs: FireballSlot[] = []

  constructor(private scene: T.Scene) {
    scene.add(this.root)

    // 1. Live Designator Laser Beam & Ground Target Reticle
    this.laserMat = new T.MeshBasicMaterial({
      color: new T.Color(0xff3422).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.72,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.laserBeam = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 1, 6, 1, true), this.laserMat)
    this.laserBeam.castShadow = this.laserBeam.receiveShadow = false
    this.laserBeam.visible = false
    this.root.add(this.laserBeam)

    this.outerRingMat = new T.MeshBasicMaterial({
      color: new T.Color(0xff4a2a).multiplyScalar(1.8),
      transparent: true,
      opacity: 0.52,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.outerRing = new T.Mesh(new T.RingGeometry(0.955, 1.0, 48), this.outerRingMat)
    this.outerRing.rotation.x = -Math.PI / 2
    this.outerRing.position.y = 0.09
    this.previewGroup.add(this.outerRing)

    this.innerRingMat = new T.MeshBasicMaterial({
      color: new T.Color(0xff6834).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.76,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.innerRing = new T.Mesh(new T.RingGeometry(2.1, 2.45, 36), this.innerRingMat)
    this.innerRing.rotation.x = -Math.PI / 2
    this.innerRing.position.y = 0.11
    this.previewGroup.add(this.innerRing)

    this.bracketMat = new T.MeshBasicMaterial({
      color: new T.Color(0xffd25a).multiplyScalar(2.2),
      transparent: true,
      opacity: 0.85,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const armGeo = new T.PlaneGeometry(1.4, 0.24)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const arm = new T.Mesh(armGeo, this.bracketMat)
      arm.rotation.x = -Math.PI / 2
      arm.rotation.z = -a
      arm.position.set(Math.cos(a) * 3.8, 0.13, Math.sin(a) * 3.8)
      this.bracketGroup.add(arm)
    }
    this.previewGroup.add(this.bracketGroup)

    this.previewShaftMat = new T.MeshBasicMaterial({
      color: new T.Color(0xff4a2a).multiplyScalar(1.9),
      transparent: true,
      opacity: 0.26,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewShaft = new T.Mesh(new T.CylinderGeometry(0.14, 0.85, 22, 16, 1, true), this.previewShaftMat)
    this.previewShaft.position.y = 11
    this.previewGroup.add(this.previewShaft)

    this.previewNovaSphereMat = new T.ShaderMaterial({
      uniforms: {
        uColor: { value: new T.Color(0x5cf4ff).multiplyScalar(1.8) },
        uOpacity: { value: 0.36 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalV;
        varying vec3 vViewDir;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalV = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying vec3 vNormalV;
        varying vec3 vViewDir;
        void main() {
          float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
          float rim = pow(1.0 - ndv, 2.2);
          float a = (rim * 0.88 + 0.06) * uOpacity;
          if (a < 0.008) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewNovaSphere = new T.Mesh(new T.SphereGeometry(1, 24, 16), this.previewNovaSphereMat)
    this.previewNovaSphere.castShadow = this.previewNovaSphere.receiveShadow = false
    this.previewNovaSphere.visible = false
    this.previewGroup.add(this.previewNovaSphere)

    this.previewGroup.visible = false
    this.root.add(this.previewGroup)

    // 2. Locked Strike Beacon & Crimson Guide Beam
    this.beaconShaftMat = new T.MeshBasicMaterial({
      color: new T.Color(0xff2c1a).multiplyScalar(2.8),
      transparent: true,
      opacity: 0.44,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.beaconShaft = new T.Mesh(new T.CylinderGeometry(0.24, 1.4, 48, 18, 1, true), this.beaconShaftMat)
    this.beaconShaft.position.y = 24
    this.beaconRingMat = new T.MeshBasicMaterial({
      color: new T.Color(0xff341c).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.78,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.beaconRing = new T.Mesh(new T.RingGeometry(3.2, 3.85, 36), this.beaconRingMat)
    this.beaconRing.rotation.x = -Math.PI / 2
    this.beaconRing.position.y = 0.14
    this.beaconFlare = glow(this.beaconGroup, 0xff2818, 0, 0.45, 0, 3.8, true)
    this.beaconGroup.add(this.beaconShaft, this.beaconRing)
    this.beaconGroup.visible = false
    this.root.add(this.beaconGroup)

    // 3. Twin Valkyrie Stealth Strike Fighters (build once, clone wingman to share baked geometries & materials)
    const leadJet = valkyrieJet()
    leadJet.root.visible = false
    this.root.add(leadJet.root)
    this.jets.push({ ...leadJet, trailAccum: 0 })
    const wingJetRoot = leadJet.root.clone(true)
    wingJetRoot.visible = false
    this.root.add(wingJetRoot)
    const wingAfterburner = wingJetRoot.getObjectByName('afterburnerGroup') as T.Group
    this.jets.push({ root: wingJetRoot, afterburnerGroup: wingAfterburner, trailAccum: 0 })

    // 4. 6 Guided JDAM / Bunker-Buster Bombs (build template once, clone instances)
    const baseBomb = jdamBomb()
    for (let i = 0; i < 6; i++) {
      const mesh = i === 0 ? baseBomb : baseBomb.clone(true)
      mesh.visible = false
      this.root.add(mesh)
      this.bombs.push({
        mesh,
        active: false,
        detonated: false,
        whistled: false,
        releaseTime: 0,
        impactTime: 0,
        startPos: new V(),
        targetPos: new V(),
        mega: i === 5,
        smokeAccum: 0,
      })
    }

    // 4b. Dedicated Forever War Heavy Nova Strike Drone (fast orbital plunge OR player rocket launch!)
    const heavyDrone = novaDrone(true)
    heavyDrone.root.visible = false
    this.root.add(heavyDrone.root)
    this.novaDrop = {
      mesh: heavyDrone.root,
      plume: heavyDrone.plume,
      delivery: 'orbit',
      active: false,
      detonated: false,
      soundPlayed: false,
      releaseTime: 0.16,
      impactTime: 1.42,
      startPos: new V(),
      targetPos: new V(),
      loftHeight: 0,
      radius: 14,
      trailAccum: 0,
    }

    // 5. 8 Pooled Expanding 3D Mach Shockwave Domes (Fresnel rim shader!) & Ground Blast Waves
    const domeGeo = new T.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.54)
    const ringGeo = new T.RingGeometry(0.76, 1.0, 48)
    for (let i = 0; i < 8; i++) {
      const domeMat = new T.ShaderMaterial({
        uniforms: {
          uColor: { value: new T.Color(0xffe8c2).multiplyScalar(2.1) },
          uOpacity: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalV;
          varying vec3 vViewDir;
          varying float vHeight;
          void main() {
            vHeight = clamp(position.y, 0.0, 1.0);
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vNormalV = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec3 vNormalV;
          varying vec3 vViewDir;
          varying float vHeight;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
            float rim = pow(1.0 - ndv, 2.35);
            float groundFade = smoothstep(0.0, 0.12, vHeight);
            float a = (rim * 0.92 + 0.08) * groundFade * uOpacity;
            if (a < 0.008) discard;
            gl_FragColor = vec4(uColor, a);
          }
        `,
        transparent: true,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      const dome = new T.Mesh(domeGeo, domeMat)
      dome.visible = false
      dome.castShadow = dome.receiveShadow = false

      const ringMat = new T.MeshBasicMaterial({
        color: new T.Color(0xffe6b8).multiplyScalar(2.1),
        transparent: true,
        opacity: 0,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      const ring = new T.Mesh(ringGeo, ringMat)
      ring.rotation.x = -Math.PI / 2
      ring.visible = false
      ring.castShadow = ring.receiveShadow = false

      this.root.add(dome, ring)
      this.shockwaves.push({
        dome,
        domeMat: domeMat as unknown as T.MeshBasicMaterial,
        ring,
        ringMat,
        active: false,
        age: 0,
        maxAge: 0.9,
        maxRadius: 20,
      })
    }

    // 6. 18 Pooled Volumetric Turbulent GLSL Fireball & Mushroom Cloud Spheres (zero geometric sphere edges!)
    const fbGeo = new T.IcosahedronGeometry(1, 3)
    for (let i = 0; i < 18; i++) {
      const mat = new T.ShaderMaterial({
        uniforms: {
          uAge: { value: 0 },
          uSeed: { value: i * 1.73 + 0.5 },
          uOpacity: { value: 0 },
          uCore: { value: 1.0 },
        },
        vertexShader: /* glsl */ `
          uniform float uAge;
          uniform float uSeed;
          varying vec3 vNormalV;
          varying vec3 vViewDir;
          varying vec3 vLocalPos;
          float hash3(vec3 p) {
            p = fract(p * 0.3183099 + 0.1);
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }
          float vnoise(vec3 x) {
            vec3 i = floor(x);
            vec3 f = fract(x);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x),
                  mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
                  mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
              f.z
            );
          }
          void main() {
            // Organic billowing displacement so every fireball boils like real pyrotechnics!
            vec3 sampleP = position * 2.4 + vec3(uSeed, -uAge * 2.2, uSeed * 0.7);
            float disp = (vnoise(sampleP) - 0.45) * 0.34 + (vnoise(sampleP * 2.1) - 0.5) * 0.16;
            vec3 displaced = position + normal * disp;
            vLocalPos = displaced;
            vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
            vNormalV = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uAge;
          uniform float uSeed;
          uniform float uOpacity;
          uniform float uCore;
          varying vec3 vNormalV;
          varying vec3 vViewDir;
          varying vec3 vLocalPos;
          float hash3(vec3 p) {
            p = fract(p * 0.3183099 + 0.1);
            p *= 17.0;
            return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
          }
          float vnoise(vec3 x) {
            vec3 i = floor(x);
            vec3 f = fract(x);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x),
                  mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
              mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
                  mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
              f.z
            );
          }
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
            vec3 p = vLocalPos * 2.8 + vec3(uSeed, -uAge * 3.1, uSeed * 1.3);
            float turb = vnoise(p) * 0.62 + vnoise(p * 2.3 + 4.1) * 0.38;
            // Dissolve silhouette organically using Fresnel * turbulence (zero sharp circle rim!)
            float edge = smoothstep(0.14, 0.78, ndv * (0.68 + turb * 0.65));
            float alpha = edge * uOpacity;
            if (alpha < 0.015) discard;
            // Heat cools from outer billowing smoke crust inward to boiling incandescent core!
            float heat = clamp((1.0 - uAge * 1.05) * (0.45 + 0.55 * uCore) + turb * 0.52 * (1.0 - uAge * 0.7) + ndv * 0.35 - 0.3, 0.0, 1.0);
            vec3 smoke = vec3(0.09, 0.075, 0.07);
            vec3 ember = vec3(1.15, 0.24, 0.04);
            vec3 fire = vec3(2.2, 0.85, 0.16);
            vec3 whiteHot = vec3(3.1, 2.75, 1.85);
            vec3 col = mix(smoke, ember, smoothstep(0.15, 0.48, heat));
            col = mix(col, fire, smoothstep(0.45, 0.76, heat));
            col = mix(col, whiteHot, smoothstep(0.75, 0.98, heat));
            gl_FragColor = vec4(col, alpha);
          }
        `,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      })
      const mesh = new T.Mesh(fbGeo, mat)
      mesh.visible = false
      mesh.castShadow = mesh.receiveShadow = false
      this.root.add(mesh)
      this.fireballs.push({
        mesh,
        mat: mat as unknown as T.MeshBasicMaterial,
        active: false,
        age: 0,
        maxAge: 1.8,
        startPos: new V(),
        vel: new V(),
        startScale: 1,
        endScale: 8,
        isCore: true,
      })
    }
  }

  get canCall(): boolean {
    return !this.active && this.cooldown <= 0
  }

  get statusText(): string {
    const isNova = (this.active ? this.activeOrdnance : this.previewOrdnance) === 'nova'
    if (this.active) {
      if (isNova) {
        if (this.elapsed < this.novaDrop.impactTime) {
          return this.activeNovaDelivery === 'player'
            ? 'NOVA DRONE LAUNCHED · CLEAR SPHERE'
            : 'ORBITAL NOVA DRONE INBOUND · CLEAR SPHERE'
        }
        return 'BDA · ZONE VAPORIZED'
      }
      if (this.elapsed < 1.35) return 'STRIKE LOCKED · VALKYRIE INBOUND'
      if (this.elapsed < 3.45) return 'ORDNANCE IMPACTING TARGET'
      return 'BDA · TARGET SATURATED'
    }
    if (this.cooldown > 0) return `REARMING · ${Math.ceil(this.cooldown)}s`
    if (this.preview.mode === 'base') {
      return isNova ? 'BASE LOCKED · NOVA VAPORIZATION' : 'BASE LOCKED · FULL CRATER STRIKE'
    }
    if (this.preview.mode === 'danger') return 'DANGER CLOSE · MOVE BACK'
    if (isNova) {
      return this.previewNovaDelivery === 'player'
        ? 'NOVA DRONE (PLAYER) · READY'
        : 'NOVA DRONE (ORBIT) · READY'
    }
    return 'VALKYRIE-1 · READY'
  }

  /** Update live laser beam & ground target reticle while player equips the LD-9 Valkyrie / LD-9 Nova */
  updatePreview(
    equipped: boolean,
    eye: Vec,
    camQuat: T.Quaternion,
    aimPoint: Vec | null,
    playerPos: Vec,
    baseZone: { center: Vec; radius: number } | undefined,
    baseCratered: boolean,
    time: number,
    aiming = false,
    ordnance: AirstrikeOrdnance = 'jdam',
    novaDelivery: ResolvedNovaDelivery = 'orbit',
  ) {
    this.previewOrdnance = ordnance
    this.previewNovaDelivery = novaDelivery
    if (!equipped || !aimPoint || !this.canCall) {
      this.preview.valid = false
      this.preview.mode = 'none'
      this.laserBeam.visible = false
      this.previewGroup.visible = false
      this.previewNovaSphere.visible = false
      return
    }

    const isNova = ordnance === 'nova'
    const dist = eye.distanceTo(aimPoint)
    const playerGroundDist = Math.hypot(aimPoint.x - playerPos.x, aimPoint.z - playerPos.z)
    const locksBase =
      !!baseZone &&
      !baseCratered &&
      Math.hypot(aimPoint.x - baseZone.center.x, aimPoint.z - baseZone.center.z) <= baseZone.radius + 7.5

    // Snap target preview cleanly onto the Ironspire Base center when painting anywhere on the compound!
    const displayPt = locksBase ? baseZone!.center : aimPoint
    const dangerR = isNova ? (locksBase ? 27.5 : 15.5) : AIRSTRIKE_DANGER_CLOSE_M
    const mode: AirstrikeTargetMode = playerGroundDist < dangerR ? 'danger' : locksBase ? 'base' : 'tactical'

    this.preview.valid = true
    this.preview.point.copy(displayPt)
    this.preview.distance = dist
    this.preview.mode = mode

    // Laser beam from designator aperture (slim centered precision beam when zoomed in optical binoculars!)
    const emitterOffset = aiming ? new V(0.0, -0.06, -2.1) : new V(0.18, -0.14, -0.58)
    const emitter = emitterOffset.applyQuaternion(camQuat).add(eye)
    const beamLen = Math.max(0.2, emitter.distanceTo(aimPoint))
    const beamThickness = aiming ? 0.42 : 0.72
    this.laserBeam.position.copy(emitter).lerp(aimPoint, 0.5)
    this.laserBeam.scale.set(beamThickness, beamLen, beamThickness)
    _dir.copy(aimPoint).sub(emitter).divideScalar(beamLen)
    this.laserBeam.quaternion.setFromUnitVectors(_up, _dir)
    this.laserBeam.visible = !aiming || beamLen > 3.0

    const colHex = mode === 'danger' ? 0xff2618 : isNova ? 0x5cf4ff : mode === 'base' ? 0x4ef2a4 : 0xff5a28
    const pulse = 0.8 + 0.25 * Math.sin(time * (mode === 'danger' ? 14 : 6))
    this.laserMat.color.setHex(colHex).multiplyScalar(2.4 * pulse)
    this.outerRingMat.color.setHex(colHex).multiplyScalar(1.8)
    this.outerRingMat.opacity = (mode === 'base' ? 0.62 : 0.46) * pulse
    this.innerRingMat.color.setHex(colHex).multiplyScalar(2.2)
    this.bracketMat.color.setHex(isNova ? 0xc2fbff : mode === 'base' ? 0xffe478 : colHex).multiplyScalar(2.2)
    this.previewShaftMat.color.setHex(colHex).multiplyScalar(1.9)
    this.previewShaftMat.opacity = (mode === 'base' ? 0.34 : 0.2) * pulse

    this.previewGroup.position.set(displayPt.x, Math.max(0.02, locksBase ? 0.04 : displayPt.y), displayPt.z)
    const blastPreviewR = isNova ? (locksBase ? 26.0 : 14.0) : locksBase ? 26.5 : 15.0
    this.outerRing.scale.setScalar(blastPreviewR)
    this.innerRing.scale.setScalar(1 + 0.09 * Math.sin(time * 5.2))
    this.bracketGroup.rotation.y = time * (mode === 'base' ? 1.4 : 0.75)
    this.bracketGroup.scale.setScalar(locksBase ? 1.65 : 1.0)
    this.previewNovaSphere.visible = isNova
    if (isNova) {
      this.previewNovaSphere.scale.setScalar(blastPreviewR)
      this.previewNovaSphereMat.uniforms.uColor.value.setHex(colHex).multiplyScalar(1.7 * pulse)
      this.previewNovaSphereMat.uniforms.uOpacity.value = mode === 'danger' ? 0.48 : 0.3
    }
    this.previewGroup.visible = true
  }

  /** Initiate a twin-jet JDAM air strike OR fast drone-delivered Nova Bomb strike onto `target`! */
  callStrike(
    target: Vec,
    playerYaw: number,
    baseZone: { center: Vec; radius: number } | undefined,
    baseCratered: boolean,
    fx: Effects,
    ordnance: AirstrikeOrdnance = 'jdam',
    novaDelivery: ResolvedNovaDelivery = 'orbit',
    launchOrigin?: Vec,
  ): boolean {
    if (!this.canCall) return false

    const locksBase =
      !!baseZone &&
      !baseCratered &&
      Math.hypot(target.x - baseZone.center.x, target.z - baseZone.center.z) <= baseZone.radius + 7.5

    this.activeOrdnance = ordnance
    this.activeNovaDelivery = novaDelivery
    this.willCraterBase = locksBase
    this.craterTriggered = false
    this.strikeCenter.copy(locksBase ? baseZone!.center : target)
    this.strikeCenter.y = locksBase ? 0 : Math.max(0, target.y)
    this.active = true
    this.elapsed = 0
    this.strikesCalled++
    this.radioInboundPlayed = false
    this.jetAudioPlayed = false
    this.radioSplashPlayed = false
    this.markerSmokeAccum = 0

    // Flight vector crosses dramatically left-to-right perpendicular to the player's viewing direction!
    const crossYaw = playerYaw + Math.PI * 0.52
    this.flightDir.set(-Math.sin(crossYaw), 0, -Math.cos(crossYaw)).normalize()
    this.flightOrigin.copy(this.strikeCenter).addScaledVector(this.flightDir, -245)
    this.flightOrigin.y = 35

    // Drop glowing target marker beacon (crimson for JDAM, blazing solar-cyan for Nova Bomb!)
    const beaconCol = ordnance === 'nova' ? 0x5cf4ff : 0xff2c1a
    this.beaconShaftMat.color.setHex(beaconCol).multiplyScalar(2.8)
    this.beaconRingMat.color.setHex(beaconCol).multiplyScalar(2.4)
    ;(this.beaconFlare.material as T.SpriteMaterial).color.setHex(beaconCol)
    this.beaconGroup.position.set(this.strikeCenter.x, this.strikeCenter.y, this.strikeCenter.z)
    this.beaconGroup.visible = true
    this.laserBeam.visible = false
    this.previewGroup.visible = false
    this.previewNovaSphere.visible = false

    // Reset all bombs first
    for (const b of this.bombs) {
      b.active = false
      b.detonated = ordnance === 'nova'
      b.whistled = false
      b.mesh.visible = false
    }
    this.novaDrop.active = false
    this.novaDrop.detonated = ordnance !== 'nova'
    this.novaDrop.soundPlayed = false
    this.novaDrop.trailAccum = 0
    this.novaDrop.mesh.visible = false

    if (ordnance === 'nova') {
      // Fast drone-delivered Nova Bomb: either supersonic orbital plunge OR player-launched rocket-drone!
      this.novaDrop.delivery = novaDelivery
      this.novaDrop.targetPos.copy(this.strikeCenter)
      this.novaDrop.radius = locksBase ? 26.0 : 14.0
      if (novaDelivery === 'player') {
        if (launchOrigin) {
          this.novaDrop.startPos.copy(launchOrigin)
        } else {
          this.novaDrop.startPos
            .copy(this.strikeCenter)
            .add(new V(Math.sin(playerYaw) * 18, 2.2, Math.cos(playerYaw) * 18))
        }
        const dist = this.novaDrop.startPos.distanceTo(this.strikeCenter)
        const travelDur = Math.max(0.32, Math.min(1.12, dist / 66))
        this.novaDrop.releaseTime = 0.04
        this.novaDrop.impactTime = 0.04 + travelDur
        this.novaDrop.loftHeight = Math.min(4.2, dist * 0.08)
        this.craterTriggerTime = this.novaDrop.impactTime + 0.03
      } else {
        // Steep high-altitude orbital / remote-base rocket dive directly onto the designated spot!
        _jetRight.crossVectors(this.flightDir, _up).normalize()
        this.novaDrop.startPos
          .copy(this.strikeCenter)
          .addScaledVector(this.flightDir, -24)
          .addScaledVector(_jetRight, 10)
        this.novaDrop.startPos.y = this.strikeCenter.y + 158
        this.novaDrop.releaseTime = 0.16
        this.novaDrop.impactTime = 1.42
        this.novaDrop.loftHeight = 0
        this.craterTriggerTime = 1.45
      }
    } else {
      // Schedule 6 staggered JDAM bombs (5 perimeter/wing carpet strikes + 1 massive centerpiece bunker-buster!)
      const spread = locksBase ? 14.5 : 8.2
      const offsets: readonly [number, number, number, number][] = [
        // [alongFlight, lateral, releaseT, impactT]
        [-spread * 0.95, -spread * 0.35, 1.38, 2.08],
        [-spread * 0.42, spread * 0.65, 1.54, 2.26],
        [spread * 0.18, -spread * 0.72, 1.72, 2.46],
        [spread * 0.78, spread * 0.48, 1.9, 2.66],
        [-spread * 0.15, -spread * 0.18, 2.08, 2.86],
        // Centerpiece GBU-43 Massive Bunker-Buster hits dead-center!
        [0, 0, 2.32, 3.18],
      ]
      _jetRight.crossVectors(this.flightDir, _up).normalize()
      for (let i = 0; i < this.bombs.length; i++) {
        const b = this.bombs[i]
        const [along, lat, relT, impT] = offsets[i]
        b.active = false
        b.detonated = false
        b.whistled = false
        b.releaseTime = relT
        b.impactTime = impT
        b.mega = i === 5
        b.smokeAccum = 0
        b.targetPos
          .copy(this.strikeCenter)
          .addScaledVector(this.flightDir, along)
          .addScaledVector(_jetRight, lat)
        b.targetPos.y = this.strikeCenter.y
        b.mesh.visible = false
      }
      this.craterTriggerTime = 3.24
    }

    // Immediate tactile laser-lock audio!
    fx.audio.airstrikeLock(ordnance === 'nova')
    return true
  }

  private spawnShockwave(pos: Vec, maxRadius: number, maxAge: number, mega: boolean) {
    let slot = this.shockwaves[0]
    for (const s of this.shockwaves) {
      if (!s.active) {
        slot = s
        break
      }
      if (s.age / s.maxAge > slot.age / slot.maxAge) slot = s
    }
    slot.active = true
    slot.age = 0
    slot.maxAge = maxAge
    slot.maxRadius = maxRadius
    slot.dome.position.set(pos.x, pos.y + 0.1, pos.z)
    slot.ring.position.set(pos.x, pos.y + 0.24, pos.z)
    slot.dome.scale.setScalar(0.8)
    slot.ring.scale.setScalar(1.0)
    const dm = slot.domeMat as unknown as T.ShaderMaterial
    dm.uniforms.uColor.value.setHex(mega ? 0xfff0cc : 0xffbe74).multiplyScalar(mega ? 2.4 : 1.7)
    dm.uniforms.uOpacity.value = mega ? 0.72 : 0.48
    slot.ringMat.color.setHex(mega ? 0xffe49c : 0xffaa4c).multiplyScalar(mega ? 2.6 : 1.9)
    slot.ringMat.opacity = mega ? 0.78 : 0.6
    slot.dome.visible = true
    slot.ring.visible = true
  }

  private spawnFireball(
    pos: Vec,
    vel: Vec,
    startScale: number,
    endScale: number,
    maxAge: number,
    isCore: boolean,
  ) {
    let slot = this.fireballs[0]
    for (const s of this.fireballs) {
      if (!s.active) {
        slot = s
        break
      }
      if (s.age / s.maxAge > slot.age / slot.maxAge) slot = s
    }
    slot.active = true
    slot.age = 0
    slot.maxAge = maxAge
    slot.startPos.copy(pos)
    slot.vel.copy(vel)
    slot.startScale = startScale
    slot.endScale = endScale
    slot.isCore = isCore
    slot.mesh.position.copy(pos)
    slot.mesh.scale.setScalar(startScale)
    slot.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
    const fm = slot.mat as unknown as T.ShaderMaterial
    fm.uniforms.uAge.value = 0
    fm.uniforms.uOpacity.value = 0.96
    fm.uniforms.uCore.value = isCore ? 1.0 : 0.45
    slot.mesh.visible = true
  }

  /** Rich multi-layered explosion visuals for each bomb impact (and colossal mushroom cloud on centerpiece!) */
  private triggerDetonationVfx(pos: Vec, mega: boolean, fx: Effects) {
    // 1. Dynamic world flash light illuminating the entire canyon!
    fx.flashLight(
      pos.clone().add(new V(0, 4.5, 0)),
      mega ? 0xffd284 : 0xff9228,
      mega ? 58 : 34,
      mega ? 85 : 46,
      mega ? 0.62 : 0.36,
    )

    // 2. Expanding 3D Mach shockwave dome + ground blast ring!
    this.spawnShockwave(pos, mega ? 39 : 19, mega ? 1.18 : 0.72, mega)
    if (mega) {
      // Secondary high-altitude thermal ring!
      this.spawnShockwave(new V(pos.x, pos.y + 4.5, pos.z), 28, 0.92, true)
    }

    // 3. Incandescent rising fireballs forming a towering mushroom column!
    if (mega) {
      this.spawnFireball(new V(pos.x, pos.y + 1.5, pos.z), new V(0, 12.5, 0), 2.8, 12.8, 2.6, true)
      this.spawnFireball(new V(pos.x, pos.y + 2.8, pos.z), new V(0, 18.0, 0), 2.2, 11.2, 2.9, true)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4
        const r = 3.2 + Math.random() * 3.8
        this.spawnFireball(
          new V(pos.x + Math.cos(a) * r, pos.y + 1.2, pos.z + Math.sin(a) * r),
          new V(Math.cos(a) * 5.2, 7.5 + Math.random() * 5.5, Math.sin(a) * 5.2),
          1.8,
          7.4 + Math.random() * 2.4,
          1.9 + Math.random() * 0.7,
          i % 2 === 0,
        )
      }
    } else {
      this.spawnFireball(new V(pos.x, pos.y + 1.0, pos.z), new V(0, 9.5, 0), 1.6, 7.2, 1.55, true)
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * Math.PI * 2
        this.spawnFireball(
          new V(pos.x + Math.cos(a) * 1.8, pos.y + 0.8, pos.z + Math.sin(a) * 1.8),
          new V(Math.cos(a) * 3.2, 5.5 + Math.random() * 3.2, Math.sin(a) * 3.2),
          1.2,
          5.0,
          1.35,
          false,
        )
      }
    }

    // 4. Incandescent sparks, flying concrete slabs, torn steel wreckage & massive smoke columns!
    fx.burst(pos.clone().add(new V(0, 1.2, 0)), 0xffaa2c, mega ? 110 : 52, mega ? 26 : 17)
    fx.burst(pos.clone().add(new V(0, 1.8, 0)), 0xfff0a4, mega ? 54 : 24, mega ? 18 : 11)
    fx.spawnSlabs(
      pos.clone().add(new V(0, 1.0, 0)),
      _up,
      [0x241d1a, 0x8e867c, 0x4d5963, 0xff7818, 0xc8c0b2],
      mega ? 28 : 14,
      mega ? 16.5 : 11.5,
      mega ? 1.85 : 1.35,
      1.35,
    )
    fx.spawnDebris(
      pos.clone().add(new V(0, 0.8, 0)),
      _up,
      0x3b3530,
      mega ? 34 : 18,
      mega ? 15 : 10,
      mega ? 1.7 : 1.25,
    )

    // Billowing black/amber mushroom stem + desert dust skirt!
    const smokeCount = mega ? 28 : 12
    for (let i = 0; i < smokeCount; i++) {
      const a = Math.random() * Math.PI * 2
      const isAnvil = mega && i < 12
      const isSkirt = i >= smokeCount - (mega ? 8 : 4)
      const rad = isSkirt ? 4.5 + Math.random() * 8.5 : Math.random() * (mega ? 5.5 : 3.2)
      const p = new V(
        pos.x + Math.cos(a) * rad,
        pos.y + (isAnvil ? 4.5 + Math.random() * 4 : 0.8 + Math.random() * 2),
        pos.z + Math.sin(a) * rad,
      )
      const v = isSkirt
        ? new V(Math.cos(a) * (mega ? 14 : 8.5), 1.4 + Math.random() * 2.2, Math.sin(a) * (mega ? 14 : 8.5))
        : new V(
            Math.cos(a) * (isAnvil ? 5.5 : 2.8),
            (isAnvil ? 11.5 : 6.2) + Math.random() * (mega ? 6.5 : 3.5),
            Math.sin(a) * (isAnvil ? 5.5 : 2.8),
          )
      fx.smoke(p, v, {
        color: isSkirt ? 0xcfa576 : i % 4 === 0 ? 0xff7b20 : i % 3 === 0 ? 0x3a2e26 : 0x1a1715,
        size: mega ? (isAnvil ? 3.2 : 2.4) : 1.45,
        grow: mega ? (isAnvil ? 7.8 : 5.4) : 3.6,
        life: mega ? 3.8 + Math.random() * 2.2 : 2.2 + Math.random() * 1.1,
        opacity: isSkirt ? 0.62 : 0.78,
        drag: isSkirt ? 1.5 : 0.95,
        rise: isSkirt ? 0.55 : isAnvil ? 2.8 : 1.6,
      })
    }

    // Scorched persistent ground blast crater decal
    fx.addSurfaceDecal(new V(pos.x, 0.03, pos.z), _up, {
      tile: 'blast_crater',
      scaleX: mega ? 12.5 : 5.4,
      scaleY: mega ? 12.5 : 5.4,
      tint: 0xffffff,
      glow: {
        startColor: 0xff881c,
        midColor: 0xb02206,
        intensity: mega ? 2.6 : 2.0,
        duration: mega ? 6.5 : 3.4,
      },
    })

    // Colossal spatialized bunker-buster audio!
    fx.audio.airstrikeBlast(pos, mega)
  }

  /** Step active strike sequence, falling bombs, jets, shockwaves, fireballs & persistent ruin smoke */
  update(
    worldDt: number,
    realDt: number,
    fx: Effects,
    onImpact: (ev: AirstrikeImpactEvent) => void,
    onCraterBase: () => void,
    ruinSmokePoints?: readonly Vec[],
    craterStyle: 'none' | 'jdam' | 'nova' = 'jdam',
  ) {
    if (this.cooldown > 0 && !this.active) {
      this.cooldown = Math.max(0, this.cooldown - realDt)
    }

    // 1. Update expanding 3D shockwave domes & rings
    if (worldDt > 0) {
      for (const sw of this.shockwaves) {
        if (!sw.active) continue
        sw.age += worldDt
        const u = Math.min(1, sw.age / sw.maxAge)
        if (u >= 1) {
          sw.active = false
          sw.dome.visible = false
          sw.ring.visible = false
          continue
        }
        const ease = 1 - Math.pow(1 - u, 3)
        const curR = 1 + (sw.maxRadius - 1) * ease
        sw.dome.scale.set(curR, curR * 0.72, curR)
        sw.ring.scale.setScalar(curR * 1.12)
        const fade = Math.pow(1 - u, 1.75)
        const dm = sw.domeMat as unknown as T.ShaderMaterial
        dm.uniforms.uOpacity.value = 0.68 * fade
        sw.ringMat.opacity = 0.76 * fade
      }

      // 2. Update rising multi-layer volumetric turbulent fireballs!
      for (const fb of this.fireballs) {
        if (!fb.active) continue
        fb.age += worldDt
        const u = Math.min(1, fb.age / fb.maxAge)
        if (u >= 1) {
          fb.active = false
          fb.mesh.visible = false
          continue
        }
        const drag = Math.exp(-worldDt * 0.85)
        fb.vel.multiplyScalar(drag)
        fb.mesh.position.addScaledVector(fb.vel, worldDt)
        fb.mesh.rotation.y += worldDt * 0.45
        fb.mesh.rotation.x += worldDt * 0.25
        const sc = fb.startScale + (fb.endScale - fb.startScale) * (1 - Math.pow(1 - u, 2.2))
        fb.mesh.scale.setScalar(sc)
        const fm = fb.mat as unknown as T.ShaderMaterial
        fm.uniforms.uAge.value = u
        fm.uniforms.uOpacity.value = u < 0.08 ? u / 0.08 : Math.pow(1 - u, 1.45)
      }
    }

    // 3. Persistent aftermath: black oil smoke & embers for JDAM ruins, OR eerie ionized heat-haze vapor for Nova!
    if (ruinSmokePoints && ruinSmokePoints.length > 0 && worldDt > 0 && craterStyle !== 'none') {
      this.ruinSmokeAccum += worldDt
      if (craterStyle === 'nova') {
        if (this.ruinSmokeAccum >= 0.55) {
          this.ruinSmokeAccum = 0
          const ang = Math.random() * Math.PI * 2
          const rad = Math.random() * 14.5
          const center = ruinSmokePoints[0]
          fx.smoke(
            new V(center.x + Math.cos(ang) * rad, -4.6 + (rad / 14.5) * 2.8, center.z + Math.sin(ang) * rad),
            new V((Math.random() - 0.5) * 0.45, 1.35 + Math.random() * 0.9, (Math.random() - 0.5) * 0.45),
            {
              color: 0xaef4ff,
              size: 1.6 + Math.random() * 1.1,
              grow: 3.4,
              life: 2.8 + Math.random() * 1.4,
              opacity: 0.14,
              drag: 0.75,
              rise: 0.65,
            },
          )
        }
      } else if (this.ruinSmokeAccum >= 0.24) {
        this.ruinSmokeAccum = 0
        const pt = ruinSmokePoints[Math.floor(Math.random() * ruinSmokePoints.length)]
        fx.smoke(
          new V(pt.x + (Math.random() - 0.5) * 1.4, pt.y + 0.35, pt.z + (Math.random() - 0.5) * 1.4),
          new V((Math.random() - 0.5) * 1.1 + 0.7, 2.2 + Math.random() * 1.8, (Math.random() - 0.5) * 1.1),
          {
            color: Math.random() < 0.22 ? 0x3b261c : 0x1b1918,
            size: 1.05 + Math.random() * 0.65,
            grow: 3.1,
            life: 2.8 + Math.random() * 1.4,
            opacity: 0.5,
            drag: 0.65,
            rise: 1.05,
          },
        )
        if (Math.random() < 0.45) {
          fx.burst(new V(pt.x, pt.y + 0.3, pt.z), 0xff8224, 3, 3.6)
        }
      }
    }

    if (!this.active || worldDt <= 0) return

    this.elapsed += worldDt
    const t = this.elapsed
    const isNovaStrike = this.activeOrdnance === 'nova'

    // Radio confirmation & twin supersonic jet flyover ONLY for JDAM Valkyrie strikes!
    if (!isNovaStrike) {
      if (!this.radioInboundPlayed && t >= 0.38) {
        this.radioInboundPlayed = true
        fx.audio.airstrikeRadio('inbound')
      }
      if (!this.jetAudioPlayed && t >= 0.55) {
        this.jetAudioPlayed = true
        fx.audio.airstrikeJetPass()
      }
    }

    // Target beacon pulse + marking smoke flare until centerpiece impact!
    const beaconEnd = isNovaStrike ? this.novaDrop.impactTime : 3.18
    if (t < beaconEnd) {
      const pulse = 0.65 + 0.45 * Math.sin(t * 16)
      this.beaconShaftMat.opacity = 0.34 * pulse
      this.beaconRingMat.opacity = 0.72 * pulse
      this.beaconRing.scale.setScalar(1 + 0.14 * Math.sin(t * 10))
      this.markerSmokeAccum += worldDt
      if (this.markerSmokeAccum >= 0.11) {
        this.markerSmokeAccum = 0
        fx.smoke(
          new V(this.strikeCenter.x, this.strikeCenter.y + 0.4, this.strikeCenter.z),
          new V((Math.random() - 0.5) * 1.2 + 0.6, 3.8 + Math.random() * 1.8, (Math.random() - 0.5) * 1.2),
          {
            color: isNovaStrike ? 0x5cf4ff : 0xd83226,
            size: 0.45,
            grow: 1.9,
            life: 1.6,
            opacity: 0.54,
            drag: 1.1,
            rise: 1.4,
          },
        )
      }
    } else if (this.beaconGroup.visible) {
      this.beaconGroup.visible = false
    }

    // Animate Twin Valkyrie Stealth Strike Fighters across the desert sky (JDAM strikes only!)
    if (!isNovaStrike) {
      const jetSpeed = 148
      _jetRight.crossVectors(this.flightDir, _up).normalize()
      const jetYaw = Math.atan2(-this.flightDir.x, -this.flightDir.z)
      for (let i = 0; i < this.jets.length; i++) {
        const jet = this.jets[i]
        const jetTime = t - 0.75 - i * 0.18
        if (jetTime < 0 || jetTime > 3.65) {
          jet.root.visible = false
          continue
        }
        jet.root.visible = true
        const distAlong = jetTime * jetSpeed
        // Smooth slight dive toward target then crisp afterburner climb-out after weapon release!
        const passU = distAlong - 245
        const climb = passU > 24 ? Math.pow((passU - 24) * 0.015, 1.7) * 18 : 0
        const pitch = passU > 24 ? Math.min(0.32, (passU - 24) * 0.0022) : -0.04
        const bank =
          passU > 10
            ? Math.min(0.42, (passU - 10) * 0.0035) * (i === 0 ? 1 : -0.85)
            : 0.06 * (i === 0 ? 1 : -1)

        _jetPos
          .copy(this.flightOrigin)
          .addScaledVector(this.flightDir, distAlong)
          .addScaledVector(_jetRight, i === 0 ? -5.5 : 10.5)
        _jetPos.y = 33 + i * 3.2 + climb
        jet.root.position.copy(_jetPos)
        jet.root.rotation.set(pitch, jetYaw, bank, 'YXZ')

        // Flickering HDR afterburner thrust cones!
        const thrustScale = 0.85 + 0.3 * Math.sin(t * 72 + i * 2.1) + (passU > 20 ? 0.35 : 0)
        jet.afterburnerGroup.scale.set(1, 1, thrustScale)

        // High-altitude jet contrail & exhaust ribbons
        jet.trailAccum += worldDt
        if (jet.trailAccum >= 0.045) {
          jet.trailAccum = 0
          _jetFwd.copy(this.flightDir)
          for (const ws of [-6.0, 6.0]) {
            fx.smoke(
              _jetPos.clone().addScaledVector(_jetRight, ws).addScaledVector(_jetFwd, -2.5),
              _jetFwd
                .clone()
                .multiplyScalar(-4)
                .add(new V(0, 0.3, 0)),
              { color: 0xeaf0f6, size: 0.72, grow: 2.8, life: 1.85, opacity: 0.32, drag: 1.2, rise: 0.15 },
            )
          }
        }
      }
    } else {
      for (const jet of this.jets) jet.root.visible = false
    }

    // Update falling JDAM / Bunker-Buster Bombs & trigger detonations!
    for (let i = 0; i < this.bombs.length; i++) {
      const b = this.bombs[i]
      if (b.detonated) continue
      if (!b.active && t >= b.releaseTime) {
        b.active = true
        // Launch from lead or wingman pylon position directly overhead
        const srcJet = this.jets[i % 2]
        if (srcJet.root.visible) {
          b.startPos.copy(srcJet.root.position)
          b.startPos.y -= 1.2
        } else {
          b.startPos.copy(b.targetPos).addScaledVector(this.flightDir, -38)
          b.startPos.y = 34
        }
        b.mesh.position.copy(b.startPos)
        b.mesh.scale.setScalar(b.mega ? 1.55 : 1.05)
        b.mesh.visible = true
      }
      if (!b.active) continue

      const dur = Math.max(0.2, b.impactTime - b.releaseTime)
      const u = Math.min(1, (t - b.releaseTime) / dur)

      if (!b.whistled && b.impactTime - t <= 0.78) {
        b.whistled = true
        fx.audio.airstrikeBombWhistle(b.targetPos)
      }

      // Parabolic forward momentum + accelerating gravity drop onto target!
      const horizEase = 1 - Math.pow(1 - u, 1.45)
      const vertDrop = u * u
      const bx = T.MathUtils.lerp(b.startPos.x, b.targetPos.x, horizEase)
      const bz = T.MathUtils.lerp(b.startPos.z, b.targetPos.z, horizEase)
      const by = T.MathUtils.lerp(b.startPos.y, b.targetPos.y + 0.3, vertDrop)
      const prevPos = b.mesh.position.clone()
      b.mesh.position.set(bx, by, bz)
      _dir.copy(b.mesh.position).sub(prevPos)
      if (_dir.lengthSq() > 1e-6) {
        _dir.normalize()
        // Bomb model nose points down (-Y), so align -Y with velocity vector!
        b.mesh.quaternion.setFromUnitVectors(new V(0, -1, 0), _dir)
      }

      b.smokeAccum += worldDt
      if (b.smokeAccum >= 0.03) {
        b.smokeAccum = 0
        fx.smoke(b.mesh.position.clone(), new V(0, 0.8, 0), {
          color: b.mega ? 0xffb868 : 0xd8d0c4,
          size: b.mega ? 0.55 : 0.34,
          grow: 1.2,
          life: 0.75,
          opacity: 0.48,
          drag: 1.5,
          rise: 0.4,
        })
      }

      if (u >= 1) {
        b.detonated = true
        b.active = false
        b.mesh.visible = false
        this.triggerDetonationVfx(b.targetPos, b.mega, fx)
        onImpact({
          pos: b.targetPos.clone(),
          radius: b.mega ? 33.0 : 16.5,
          mega: b.mega,
          ordnance: 'jdam',
        })
      }
    }

    // Update fast rocket-propelled Heavy Nova Strike Drone (Orbital dive OR Player-launched!)
    if (isNovaStrike && !this.novaDrop.detonated) {
      const nb = this.novaDrop
      if (!nb.active && t >= nb.releaseTime) {
        nb.active = true
        nb.mesh.position.copy(nb.startPos)
        nb.mesh.lookAt(nb.targetPos)
        nb.mesh.visible = true
        if (!nb.soundPlayed) {
          nb.soundPlayed = true
          fx.audio.novaDroneLaunch(nb.delivery === 'player' ? nb.startPos : nb.targetPos, nb.delivery, true)
        }
        if (nb.delivery === 'player') {
          fx.flashLight(nb.startPos, 0x8efaff, 14, 14, 0.14)
          fx.burst(nb.startPos, 0x9cf8ff, 14, 8)
        }
      }
      if (nb.active) {
        const dur = Math.max(0.2, nb.impactTime - nb.releaseTime)
        const u = Math.min(1, (t - nb.releaseTime) / dur)
        const prevPos = nb.mesh.position.clone()
        // Fast accelerating rocket profile (supersonic dive from orbit or guided rocket arc from player!)
        const ease = nb.delivery === 'orbit' ? 0.22 * u + 0.78 * u * u : 0.34 * u + 0.66 * u * u
        const loft = nb.loftHeight > 0 ? Math.sin(u * Math.PI) * nb.loftHeight * (1 - 0.45 * u) : 0
        nb.mesh.position.set(
          T.MathUtils.lerp(nb.startPos.x, nb.targetPos.x, ease),
          T.MathUtils.lerp(nb.startPos.y, nb.targetPos.y + 0.35, ease) + loft,
          T.MathUtils.lerp(nb.startPos.z, nb.targetPos.z, ease),
        )
        _dir.copy(nb.mesh.position).sub(prevPos)
        if (_dir.lengthSq() > 1e-6) {
          nb.mesh.lookAt(_jetPos.copy(nb.mesh.position).add(_dir))
        }
        // Flickering high-thrust rocket exhaust plume
        nb.plume.scale.set(1, 1, 0.85 + 0.4 * Math.sin(t * 78))

        // Luminous rocket-drone contrail & plasma sparks
        nb.trailAccum += worldDt
        if (nb.trailAccum >= 0.018) {
          nb.trailAccum = 0
          fx.line(prevPos, nb.mesh.position, 0x9cf8ff, 0.12, 0.26)
          fx.smoke(nb.mesh.position.clone(), new V(0, 0.6, 0), {
            color: nb.delivery === 'orbit' ? 0xc8f8ff : 0xdbe9f2,
            size: 0.72,
            grow: 1.85,
            life: 0.75,
            opacity: 0.56,
            drag: 1.6,
            rise: 0.35,
          })
        }
        if (u >= 1) {
          nb.detonated = true
          nb.active = false
          nb.mesh.visible = false
          onImpact({
            pos: nb.targetPos.clone(),
            radius: nb.radius,
            mega: true,
            ordnance: 'nova',
          })
        }
      }
    }

    // Trigger full base cratering transformation right behind the blinding centerpiece flash!
    if (this.willCraterBase && !this.craterTriggered && t >= this.craterTriggerTime) {
      this.craterTriggered = true
      onCraterBase()
    }

    // Radio battle-damage confirmation
    const splashTime = isNovaStrike ? this.novaDrop.impactTime + 1.05 : 4.45
    if (!this.radioSplashPlayed && t >= splashTime) {
      this.radioSplashPlayed = true
      fx.audio.airstrikeRadio('splash')
    }

    // Complete strike sequence cleanly & begin rearm cooldown
    const endTime = isNovaStrike ? this.novaDrop.impactTime + 1.65 : 5.6
    if (t >= endTime) {
      this.active = false
      this.cooldown = AIRSTRIKE_COOLDOWN_SEC
      this.beaconGroup.visible = false
      for (const jet of this.jets) jet.root.visible = false
      for (const b of this.bombs) b.mesh.visible = false
      this.novaDrop.mesh.visible = false
    }
  }

  clear() {
    this.active = false
    this.cooldown = 0
    this.elapsed = 0
    this.craterTriggered = false
    this.willCraterBase = false
    this.preview.valid = false
    this.preview.mode = 'none'
    this.laserBeam.visible = false
    this.previewGroup.visible = false
    this.previewNovaSphere.visible = false
    this.beaconGroup.visible = false
    for (const jet of this.jets) jet.root.visible = false
    for (const b of this.bombs) {
      b.active = false
      b.detonated = false
      b.mesh.visible = false
    }
    this.novaDrop.active = false
    this.novaDrop.detonated = false
    this.novaDrop.mesh.visible = false
    for (const sw of this.shockwaves) {
      sw.active = false
      sw.age = 0
      sw.dome.visible = false
      sw.ring.visible = false
    }
    for (const fb of this.fireballs) {
      fb.active = false
      fb.age = 0
      fb.mesh.visible = false
    }
  }
}
