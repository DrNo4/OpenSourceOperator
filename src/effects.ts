import * as T from 'three'
import { V, type Vec, mesh, lit, texture } from './art'
import { glow } from './models'
import { AudioFX, type SaberCleaveKind, type SaberSwingKind, type SurfaceType } from './audio'
import type { RadioEvent } from './ai'
import type { FirearmId } from './weapons'

export { AudioFX, type SurfaceType } from './audio'

const MAX_PARTICLES = 1024
const MAX_CASINGS = 64
const MAX_SMOKE = 128
const MAX_DECALS = 64

const _dummy = new T.Object3D()
const _color = new T.Color()
const _target = new V()
const _up = new V(0, 1, 0)
const _qRot = new T.Quaternion()
const _zAxis = new V(0, 0, 1)

export type CasingKind = 'rifle' | 'heavy' | 'shotgun'

type Particle = {
  pos: Vec
  vel: Vec
  scale: Vec
  quat: T.Quaternion
  ttl: number
  moving: boolean
}

type Casing = {
  pos: Vec
  vel: Vec
  rot: Vec
  euler: T.Euler
  scale: Vec
  ttl: number
  bounces: number
  kind: CasingKind
}

type SmokePuff = {
  pos: Vec
  vel: Vec
  size: number
  grow: number
  age: number
  maxAge: number
  rot: number
  rotSpd: number
  opacity: number
  drag: number
  rise: number
}

type FlashLightSlot = {
  light: T.PointLight
  ttl: number
  maxTtl: number
  peak: number
}

export type LaserBeam = {
  beam: T.Mesh
  glint: T.Sprite
  mat: T.MeshBasicMaterial
}

export type GrenadeVisual = {
  root: T.Group
  halo: T.Sprite
  led: T.Mesh
  ledMat: T.MeshBasicMaterial
  inUse: boolean
}

// Soft organic multi-lobe cloud puff texture for muzzle smoke, dust plumes, and blast columns
const smokeTexture = texture(128, 128, (c) => {
  c.clearRect(0, 0, 128, 128)
  const blobs: readonly [number, number, number, number][] = [
    [64, 64, 54, 0.7],
    [48, 56, 36, 0.45],
    [80, 58, 34, 0.45],
    [58, 76, 38, 0.42],
    [72, 46, 32, 0.38],
  ]
  for (const [bx, by, r, a] of blobs) {
    const g = c.createRadialGradient(bx, by, r * 0.1, bx, by, r)
    g.addColorStop(0, `rgba(255,255,255,${a})`)
    g.addColorStop(0.55, `rgba(235,232,226,${a * 0.45})`)
    g.addColorStop(1, 'rgba(215,210,202,0)')
    c.fillStyle = g
    c.beginPath()
    c.arc(bx, by, r, 0, Math.PI * 2)
    c.fill()
  }
})

// Crisp bullet impact crater / scorch hole decal texture
const impactDecalTex = texture(128, 128, (c) => {
  c.clearRect(0, 0, 128, 128)
  const outer = c.createRadialGradient(64, 64, 10, 64, 64, 60)
  outer.addColorStop(0, 'rgba(18,16,14,0.96)')
  outer.addColorStop(0.28, 'rgba(34,30,26,0.88)')
  outer.addColorStop(0.55, 'rgba(92,84,74,0.45)')
  outer.addColorStop(0.82, 'rgba(128,118,104,0.16)')
  outer.addColorStop(1, 'rgba(128,118,104,0)')
  c.fillStyle = outer
  c.fillRect(0, 0, 128, 128)
  // Subtle radial impact fracture lines
  c.strokeStyle = 'rgba(22,19,16,0.68)'
  c.lineWidth = 2
  for (let i = 0; i < 8; i++) {
    const a = i * 0.785 + (i % 3) * 0.14
    const len = 28 + (i % 4) * 8
    c.beginPath()
    c.moveTo(64 + Math.cos(a) * 10, 64 + Math.sin(a) * 10)
    c.lineTo(64 + Math.cos(a) * len, 64 + Math.sin(a) * len)
    c.stroke()
  }
})

function createSmokeMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      uMap: { value: smokeTexture },
    },
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vUv = uv;
        vColor = instanceColor;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        float a = tex.a * vAlpha;
        if (a < 0.01) discard;
        // Soft sunlit top-to-bottom shading across each puff
        float shade = mix(0.76, 1.12, vUv.y);
        gl_FragColor = vec4(vColor * tex.rgb * shade, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
}

export class Effects {
  audio = new AudioFX()
  private particles: Particle[] = []
  private particleCount = 0
  private casings: Casing[] = []
  private casingCount = 0
  private smokes: SmokePuff[] = []
  private smokeCount = 0
  private smokeAlphas = new Float32Array(MAX_SMOKE)
  private smokeAlphaAttr: T.InstancedBufferAttribute
  private decalCursor = 0
  private decalCount = 0
  private cube = new T.BoxGeometry(1, 1, 1)
  private casingGeo = new T.CylinderGeometry(0.011, 0.011, 0.048, 8)
  private smokeGeo = new T.PlaneGeometry(1, 1)
  private decalGeo = new T.PlaneGeometry(1, 1)
  private particleMesh: T.InstancedMesh
  private casingMesh: T.InstancedMesh
  private smokeMesh: T.InstancedMesh
  private decalMesh: T.InstancedMesh
  private flashLights: FlashLightSlot[] = []
  private saberWorldLight: T.PointLight
  private ball = new T.IcosahedronGeometry(0.112, 1)
  private tracerGeo = new T.BoxGeometry(0.036, 0.036, 0.56)
  private laserGeo = new T.BoxGeometry(1, 1, 1)
  private colors = new Map<number, T.MeshBasicMaterial>()
  private bolts: T.Mesh[] = []
  private lasers: LaserBeam[] = []
  private laserUsed = 0
  private grenadePool: GrenadeVisual[] = []

  constructor(private scene: T.Scene) {
    // HDR-capable instanced spark & tracer streaks
    this.particleMesh = new T.InstancedMesh(
      this.cube,
      new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      MAX_PARTICLES,
    )
    this.particleMesh.castShadow = this.particleMesh.receiveShadow = false
    this.particleMesh.frustumCulled = false
    this.particleMesh.count = 0
    this.particleMesh.visible = false
    this.particleMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3)

    // Metallic brass / shotgun-hull PBR casings
    this.casingMesh = new T.InstancedMesh(
      this.casingGeo,
      new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.24,
        metalness: 0.86,
        envMapIntensity: 1.4,
      }),
      MAX_CASINGS,
    )
    this.casingMesh.castShadow = false
    this.casingMesh.receiveShadow = false
    this.casingMesh.frustumCulled = false
    this.casingMesh.count = 0
    this.casingMesh.visible = false
    this.casingMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_CASINGS * 3), 3)

    // Pooled volumetric alpha-faded smoke & desert dust clouds (1 draw call, 0 scene.children growth!)
    this.smokeAlphaAttr = new T.InstancedBufferAttribute(this.smokeAlphas, 1)
    this.smokeGeo.setAttribute('aAlpha', this.smokeAlphaAttr)
    this.smokeMesh = new T.InstancedMesh(this.smokeGeo, createSmokeMaterial(), MAX_SMOKE)
    this.smokeMesh.castShadow = this.smokeMesh.receiveShadow = false
    this.smokeMesh.frustumCulled = false
    this.smokeMesh.count = 0
    this.smokeMesh.visible = false
    this.smokeMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_SMOKE * 3), 3)
    this.smokeMesh.renderOrder = 4

    // Pooled persistent bullet-hole & scorch impact decals (1 draw call, 0 scene.children growth!)
    this.decalMesh = new T.InstancedMesh(
      this.decalGeo,
      new T.MeshStandardMaterial({
        map: impactDecalTex,
        transparent: true,
        opacity: 0.92,
        roughness: 0.9,
        metalness: 0.04,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      MAX_DECALS,
    )
    this.decalMesh.castShadow = false
    this.decalMesh.receiveShadow = true
    this.decalMesh.frustumCulled = false
    this.decalMesh.count = 0
    this.decalMesh.visible = false
    this.decalMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_DECALS * 3), 3)

    scene.add(this.particleMesh, this.casingMesh, this.smokeMesh, this.decalMesh)

    // Pre-allocate 2 pooled dynamic world PointLights for gun muzzle flashes & grenade blasts
    for (let i = 0; i < 2; i++) {
      const light = new T.PointLight(0xffaa44, 0, 12, 1.8)
      light.castShadow = false
      scene.add(light)
      this.flashLights.push({ light, ttl: 0, maxTtl: 0.08, peak: 0 })
    }

    // Dedicated pooled world-space Solaris Lightsaber plasma PointLight (casts live cyan illumination on walls & enemies!)
    this.saberWorldLight = new T.PointLight(0x3ce8ff, 0, 6.4, 1.65)
    this.saberWorldLight.castShadow = false
    scene.add(this.saberWorldLight)

    // Pre-allocate pooled sniper telegraph lasers & frag grenade visuals so scene.children stays strictly bounded
    for (let i = 0; i < 4; i++) {
      const mat = new T.MeshBasicMaterial({
        color: new T.Color(0xff2620).multiplyScalar(1.8),
        transparent: true,
        opacity: 0.72,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      const beam = new T.Mesh(this.laserGeo, mat)
      beam.castShadow = beam.receiveShadow = false
      beam.visible = false
      scene.add(beam)
      const glint = glow(scene, 0xff2b20, 0, 0, 0, 0.42)
      glint.visible = false
      this.lasers.push({ beam, glint, mat })
    }

    const bodyGeo = new T.CylinderGeometry(0.068, 0.062, 0.145, 10)
    const capGeo = new T.CylinderGeometry(0.036, 0.044, 0.045, 8)
    const ringGeo = new T.TorusGeometry(0.066, 0.014, 6, 12)
    const bodyMat = new T.MeshStandardMaterial({ color: 0x3b4834, roughness: 0.56, metalness: 0.25 })
    const capMat = new T.MeshStandardMaterial({ color: 0x5c646b, roughness: 0.36, metalness: 0.72 })
    for (let i = 0; i < 6; i++) {
      const root = new T.Group()
      const body = new T.Mesh(bodyGeo, bodyMat)
      const cap = new T.Mesh(capGeo, capMat)
      cap.position.y = 0.09
      const ledMat = lit(0xff3b22, 2.2)
      const led = new T.Mesh(ringGeo, ledMat)
      led.rotation.x = Math.PI / 2
      led.position.y = 0.035
      root.add(body, cap, led)
      const halo = glow(root, 0xff3b1c, 0, 0.03, 0, 0.65)
      root.visible = false
      scene.add(root)
      this.grenadePool.push({ root, halo, led, ledMat, inUse: false })
    }
  }

  private paint(color: number) {
    if (!this.colors.has(color)) this.colors.set(color, lit(color, 2.1))
    return this.colors.get(color)!
  }

  bolt(pos: Vec, hostile: boolean) {
    const obj = this.bolts.find((b) => !b.visible && b.userData.hostile === hostile) ?? this.newBolt(hostile)
    obj.position.copy(pos)
    obj.visible = true
    return obj
  }

  private newBolt(hostile: boolean) {
    const b = mesh(
      this.scene,
      hostile ? this.tracerGeo : this.ball,
      this.paint(hostile ? 0xffe49c : 0xb1ffff),
    )
    b.castShadow = false
    b.userData.hostile = hostile
    if (hostile) {
      glow(b, 0xff8c28, 0, 0, 0, 0.56)
    } else {
      glow(b, 0x00bfff, 0, 0, 0, 1.52)
      glow(b, 0x20faff, 0, 0, 0, 0.87)
    }
    this.bolts.push(b)
    return b
  }

  /** Trigger a short dynamic world PointLight flash (muzzle blast, rail discharge, or grenade detonation) */
  flashLight(pos: Vec, color: number, intensity: number, distance = 9, duration = 0.075) {
    let slot = this.flashLights[0]
    for (const s of this.flashLights) {
      if (s.ttl <= 0 || s.ttl < slot.ttl) slot = s
    }
    slot.light.position.copy(pos)
    slot.light.color.setHex(color)
    slot.light.distance = distance
    slot.light.intensity = intensity
    slot.peak = intensity
    slot.ttl = slot.maxTtl = duration
  }

  /** Spawn a soft volumetric smoke or desert dust puff */
  smoke(
    pos: Vec,
    vel: Vec,
    opts: {
      color?: number
      size?: number
      grow?: number
      life?: number
      opacity?: number
      drag?: number
      rise?: number
    } = {},
  ) {
    let idx: number
    if (this.smokeCount < MAX_SMOKE) {
      idx = this.smokeCount++
      if (idx === this.smokes.length) {
        this.smokes.push({
          pos: new V(),
          vel: new V(),
          size: 0.2,
          grow: 0.6,
          age: 0,
          maxAge: 0.8,
          rot: 0,
          rotSpd: 0,
          opacity: 0.4,
          drag: 2.2,
          rise: 0.5,
        })
      }
    } else {
      idx = 0
      let oldestRatio = -1
      for (let i = 0; i < MAX_SMOKE; i++) {
        const r = this.smokes[i].age / this.smokes[i].maxAge
        if (r > oldestRatio) {
          oldestRatio = r
          idx = i
        }
      }
    }
    const s = this.smokes[idx]
    s.pos.copy(pos)
    s.vel.copy(vel)
    s.size = opts.size ?? 0.24
    s.grow = opts.grow ?? 0.72
    s.age = 0
    s.maxAge = opts.life ?? 0.85
    s.rot = Math.random() * Math.PI * 2
    s.rotSpd = (Math.random() - 0.5) * 1.8
    s.opacity = opts.opacity ?? 0.44
    s.drag = opts.drag ?? 2.4
    s.rise = opts.rise ?? 0.45

    _color.setHex(opts.color ?? 0xd8c8b4)
    this.smokeMesh.setColorAt(idx, _color)
    this.smokeAlphas[idx] = s.opacity
    _dummy.position.copy(s.pos)
    _dummy.rotation.set(0, 0, s.rot)
    _dummy.scale.setScalar(s.size)
    _dummy.updateMatrix()
    this.smokeMesh.setMatrixAt(idx, _dummy.matrix)
    this.smokeMesh.instanceColor!.needsUpdate = true
    this.smokeAlphaAttr.needsUpdate = true
    this.smokeMesh.instanceMatrix.needsUpdate = true
    this.smokeMesh.count = this.smokeCount
    this.smokeMesh.visible = true
  }

  /** Place a persistent bullet-hole or thermal scorch decal flush on world geometry */
  addBulletDecal(pos: Vec, normal: Vec, scale = 0.2, thermal = false) {
    const idx = this.decalCursor
    this.decalCursor = (this.decalCursor + 1) % MAX_DECALS
    if (this.decalCount < MAX_DECALS) this.decalCount++

    _dummy.position.copy(pos).addScaledVector(normal, 0.015)
    _target.copy(_dummy.position).add(normal)
    _dummy.up.set(
      Math.abs(normal.y) > 0.9 ? 0 : 0,
      Math.abs(normal.y) > 0.9 ? 0 : 1,
      Math.abs(normal.y) > 0.9 ? 1 : 0,
    )
    _dummy.lookAt(_target)
    _dummy.rotateZ(Math.random() * Math.PI * 2)
    _dummy.scale.setScalar(scale * (0.85 + Math.random() * 0.35))
    _dummy.updateMatrix()
    this.decalMesh.setMatrixAt(idx, _dummy.matrix)
    _color.setHex(thermal ? 0x1a120d : 0xd8d0c4)
    this.decalMesh.setColorAt(idx, _color)
    this.decalMesh.instanceMatrix.needsUpdate = true
    this.decalMesh.instanceColor!.needsUpdate = true
    this.decalMesh.count = this.decalCount
    this.decalMesh.visible = true
  }

  /** Gun-barrel translucent muzzle smoke wisp */
  muzzleSmoke(pos: Vec, dir: Vec, heavy = false) {
    const n = heavy ? 3 : 1
    for (let i = 0; i < n; i++) {
      const v = dir
        .clone()
        .multiplyScalar(1.2 + Math.random() * 1.4)
        .add(new V((Math.random() - 0.5) * 0.6, 0.35 + Math.random() * 0.45, (Math.random() - 0.5) * 0.6))
      this.smoke(pos, v, {
        color: 0xd8d4ce,
        size: heavy ? 0.16 : 0.11,
        grow: heavy ? 0.65 : 0.42,
        life: heavy ? 0.95 : 0.55,
        opacity: heavy ? 0.3 : 0.18,
        drag: 3.6,
        rise: 0.4,
      })
    }
  }

  /** Surface-aware realistic environment impact VFX + decal + spatial sound */
  envImpact(pos: Vec, normal: Vec, surface: SurfaceType, power = 1, thermal = false, electric = false) {
    if (thermal) {
      this.burst(pos, 0xff8c24, 12, 5)
      this.addBulletDecal(pos, normal, 0.24 + power * 0.08, true)
      this.smoke(
        pos.clone().addScaledVector(normal, 0.06),
        normal
          .clone()
          .multiplyScalar(0.8)
          .add(new V(0, 0.7, 0)),
        { color: 0x2d2622, size: 0.18, grow: 0.55, life: 0.8, opacity: 0.42 },
      )
      this.audio.impact('thermal', pos, power)
      return
    }

    if (surface === 'metal') {
      // Bright incandescent metal-on-metal spark cone + dark scorch dent
      this.armorSpall(pos, normal, Math.min(20, Math.round(10 + power * 6)), power > 1.3)
      this.addBulletDecal(pos, normal, 0.14 + power * 0.05, true)
      this.flashLight(pos, 0xffb854, 2.2 * Math.min(1.5, power), 4.5, 0.055)
      this.audio.impact('metal', pos, power)
    } else if (surface === 'concrete') {
      this.burst(pos, electric ? 0x62f6ff : 0xd9cbb8, Math.min(12, Math.round(6 + power * 4)), 4.2)
      this.addBulletDecal(pos, normal, 0.18 + power * 0.07, false)
      const puffs = power > 1.2 ? 3 : 2
      for (let i = 0; i < puffs; i++) {
        const v = normal
          .clone()
          .multiplyScalar(1.1 + Math.random() * 1.4)
          .add(new V((Math.random() - 0.5) * 1.1, 0.4 + Math.random() * 0.8, (Math.random() - 0.5) * 1.1))
        this.smoke(pos.clone().addScaledVector(normal, 0.05), v, {
          color: 0xd0c6b6,
          size: 0.18 + power * 0.06,
          grow: 0.68,
          life: 0.65 + Math.random() * 0.35,
          opacity: 0.42,
        })
      }
      this.audio.impact('concrete', pos, power)
    } else {
      // Desert sand puff + flying sand/pebble spray
      this.burst(pos, electric ? 0x62f6ff : 0xdbb07c, Math.min(12, Math.round(6 + power * 4)), 4.6)
      const puffs = power > 1.2 ? 3 : 2
      for (let i = 0; i < puffs; i++) {
        const v = normal
          .clone()
          .multiplyScalar(1.3 + Math.random() * 1.6)
          .add(new V((Math.random() - 0.5) * 1.2, 0.6 + Math.random() * 1.1, (Math.random() - 0.5) * 1.2))
        this.smoke(pos.clone().addScaledVector(normal, 0.05), v, {
          color: 0xd8b182,
          size: 0.22 + power * 0.08,
          grow: 0.85,
          life: 0.78 + Math.random() * 0.35,
          opacity: 0.46,
          rise: 0.3,
        })
      }
      this.audio.impact('sand', pos, power)
    }
  }

  private allocParticle(color: number, ttl: number, hdrBoost = 1.65) {
    let idx: number
    if (this.particleCount < MAX_PARTICLES) {
      idx = this.particleCount++
      if (idx === this.particles.length) {
        this.particles.push({
          pos: new V(),
          vel: new V(),
          scale: new V(1, 1, 1),
          quat: new T.Quaternion(),
          ttl: 0,
          moving: false,
        })
      }
    } else {
      idx = 0
      let minTtl = this.particles[0].ttl
      for (let i = 1; i < MAX_PARTICLES; i++) {
        if (this.particles[i].ttl < minTtl) {
          minTtl = this.particles[i].ttl
          idx = i
        }
      }
    }
    this.particles[idx].ttl = ttl
    _color.setHex(color).multiplyScalar(hdrBoost)
    this.particleMesh.setColorAt(idx, _color)
    this.particleMesh.instanceColor!.needsUpdate = true
    this.particleMesh.count = this.particleCount
    this.particleMesh.visible = true
    return idx
  }

  line(a: Vec, b: Vec, color: number, width = 0.012, time = 0.06) {
    const idx = this.allocParticle(color, time, 2.2)
    const p = this.particles[idx]
    p.pos.copy(a).lerp(b, 0.5)
    p.vel.setScalar(0)
    p.moving = false
    p.scale.set(width, width, Math.max(0.01, a.distanceTo(b)))
    _dummy.position.copy(p.pos)
    _dummy.scale.copy(p.scale)
    _dummy.up.copy(_up)
    _dummy.lookAt(b)
    _dummy.updateMatrix()
    p.quat.copy(_dummy.quaternion)
    this.particleMesh.setMatrixAt(idx, _dummy.matrix)
    this.particleMesh.instanceMatrix.needsUpdate = true
  }

  burst(pos: Vec, color: number, n = 12, speed = 4) {
    for (let i = 0; i < n; i++) {
      const bright = i % 3 === 0
      const idx = this.allocParticle(
        bright ? 0xfff5dd : color,
        0.15 + Math.random() * 0.32,
        bright ? 2.4 : 1.55,
      )
      const p = this.particles[idx]
      p.pos.copy(pos)
      p.vel.randomDirection().multiplyScalar(speed * (0.35 + Math.random()))
      p.vel.y += speed * 0.33
      p.moving = true
      p.scale.set(0.024, 0.024, 0.14)
      _target.copy(pos).add(p.vel)
      _dummy.position.copy(p.pos)
      _dummy.scale.copy(p.scale)
      _dummy.up.copy(_up)
      _dummy.lookAt(_target)
      _dummy.updateMatrix()
      p.quat.copy(_dummy.quaternion)
      this.particleMesh.setMatrixAt(idx, _dummy.matrix)
    }
    if (n > 0) this.particleMesh.instanceMatrix.needsUpdate = true
  }

  armorSpall(pos: Vec, normal: Vec, count = 16, shatter = false) {
    for (let i = 0; i < count; i++) {
      const spark = i % 3 !== 0
      const color = spark ? (i % 2 ? 0xffe8a8 : 0xff9b38) : shatter ? 0x454d54 : 0x9aa2a6
      const idx = this.allocParticle(color, (shatter ? 0.34 : 0.18) + Math.random() * 0.24, spark ? 2.5 : 1.0)
      const p = this.particles[idx]
      p.pos.copy(pos)
      p.vel
        .copy(normal)
        .addScaledVector(new V().randomDirection(), shatter ? 0.95 : 0.65)
        .normalize()
        .multiplyScalar((shatter ? 5.6 : 4.5) * (0.4 + Math.random() * 0.85))
      p.vel.y += 1.2
      p.moving = true
      if (spark) p.scale.set(0.016, 0.016, 0.16)
      else p.scale.set(0.055, 0.045, 0.024)
      _target.copy(pos).add(p.vel)
      _dummy.position.copy(p.pos)
      _dummy.scale.copy(p.scale)
      _dummy.up.copy(_up)
      _dummy.lookAt(_target)
      _dummy.updateMatrix()
      p.quat.copy(_dummy.quaternion)
      this.particleMesh.setMatrixAt(idx, _dummy.matrix)
    }
    if (count > 0) this.particleMesh.instanceMatrix.needsUpdate = true
  }

  soldierShot(role: string, pos?: Vec) {
    this.audio.soldierShot(role, pos)
    if (pos) {
      this.flashLight(pos, 0xffae42, role === 'recon' ? 1.8 : 4.2, 7.5, 0.055)
    }
  }

  soldierFootstep(dist: number, sprint: boolean, heavy: boolean, pos?: Vec, surface: SurfaceType = 'sand') {
    if (dist > 24) return
    this.audio.footstep(surface, sprint, heavy, pos)
  }

  footDust(pos: Vec, sprint: boolean) {
    const n = sprint ? 2 : 1
    for (let i = 0; i < n; i++) {
      this.smoke(
        new V(
          pos.x + (Math.random() - 0.5) * 0.18,
          Math.max(0.06, pos.y + 0.06),
          pos.z + (Math.random() - 0.5) * 0.18,
        ),
        new V(
          (Math.random() - 0.5) * (sprint ? 1.0 : 0.45),
          0.35 + Math.random() * (sprint ? 0.55 : 0.3),
          (Math.random() - 0.5) * (sprint ? 1.0 : 0.45),
        ),
        {
          color: i % 2 ? 0xd8b284 : 0xc29668,
          size: sprint ? 0.24 : 0.16,
          grow: sprint ? 0.65 : 0.42,
          life: sprint ? 0.56 : 0.38,
          opacity: sprint ? 0.38 : 0.24,
          rise: 0.22,
        },
      )
    }
  }

  soldierReload(dist: number, stage: 'out' | 'in', pos?: Vec, weaponId: FirearmId = 'vx07') {
    if (dist > 26) return
    this.audio.reloadStage(stage === 'out' ? 'magOut' : 'magIn', pos, weaponId)
  }

  grenadeThrow(dist: number, pos?: Vec) {
    if (dist > 28) return
    this.audio.grenadePin(pos)
  }

  radioChirp(kind: RadioEvent) {
    this.audio.radioChirp(kind)
  }

  bodyImpact(
    pos: Vec,
    normal: Vec,
    speed: number,
    kind: 'heavy' | 'head' | 'limb',
    surface: SurfaceType,
    heavy = false,
    horizontal = false,
  ) {
    const intensity = Math.min(1.25, Math.max(0.22, (speed - 1.6) / 6.2))
    this.audio.bodyImpact(surface, kind, intensity, heavy, pos)

    // Emit surface-matched desert sand / concrete grit dust puffs on visceral body & wall slams!
    if (kind === 'heavy' && speed >= 2.4 && (surface === 'sand' || surface === 'concrete')) {
      const count = speed >= 5.5 ? 6 : speed >= 3.6 ? 4 : 2
      const sandCol = surface === 'sand' ? 0xd4aa78 : 0xc4bcb0
      const altCol = surface === 'sand' ? 0xbd8e5e : 0xa9a296
      for (let i = 0; i < count; i++) {
        const spread = horizontal ? 1.5 : 1.9
        const vel = new V(
          normal.x * (0.65 + Math.random() * 0.9) + (Math.random() - 0.5) * spread,
          Math.max(0.3, normal.y * (0.6 + Math.random() * 0.85) + 0.35 + Math.random() * 0.55),
          normal.z * (0.65 + Math.random() * 0.9) + (Math.random() - 0.5) * spread,
        ).multiplyScalar(0.6 + intensity * 0.75)
        this.smoke(
          new V(
            pos.x + (Math.random() - 0.5) * 0.34,
            Math.max(0.05, pos.y + (horizontal ? (Math.random() - 0.5) * 0.28 : 0.04)),
            pos.z + (Math.random() - 0.5) * 0.34,
          ),
          vel,
          {
            color: i % 2 === 0 ? sandCol : altCol,
            size: (0.24 + intensity * 0.22) * (heavy ? 1.15 : 1),
            grow: 0.75 + intensity * 0.55,
            life: 0.45 + Math.random() * 0.32,
            opacity: Math.min(0.46, 0.22 + intensity * 0.2),
            drag: 2.8,
            rise: 0.22,
          },
        )
      }
    } else if (kind !== 'heavy' && speed >= 3.4 && surface === 'sand') {
      this.smoke(
        new V(pos.x, Math.max(0.04, pos.y), pos.z),
        new V((Math.random() - 0.5) * 0.9, 0.45 + Math.random() * 0.35, (Math.random() - 0.5) * 0.9),
        {
          color: 0xd0a676,
          size: 0.18,
          grow: 0.45,
          life: 0.34,
          opacity: 0.24,
          drag: 3.0,
          rise: 0.18,
        },
      )
    }
  }

  bodyThud(speed: number, pos?: Vec, surface: SurfaceType = 'sand') {
    this.bodyImpact(pos ?? new V(), new V(0, 1, 0), speed, 'heavy', surface, false, false)
  }

  laserWarning(progress: number, pos?: Vec) {
    this.audio.laserWarning(progress, pos)
  }

  grenadeBounce(speed: number, pos?: Vec, surface: SurfaceType = 'concrete') {
    this.audio.grenadeBounce(speed, pos, surface)
  }

  grenadeBeep(urgent: boolean, pos?: Vec) {
    this.audio.grenadeBeep(urgent, pos)
  }

  grenadeExplode(pos?: Vec) {
    this.audio.explosion(pos)
    if (pos) {
      // Blinding flash + incandescent fire core + rising billowing dark smoke & desert dirt column
      this.flashLight(pos, 0xff9428, 16, 18, 0.26)
      for (let i = 0; i < 6; i++) {
        this.smoke(
          pos
            .clone()
            .add(new V((Math.random() - 0.5) * 0.6, 0.25 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6)),
          new V((Math.random() - 0.5) * 4.5, 2.2 + Math.random() * 3.2, (Math.random() - 0.5) * 4.5),
          {
            color: i % 2 === 0 ? 0xff9e32 : 0xffdf78,
            size: 0.72,
            grow: 2.2,
            life: 0.34 + Math.random() * 0.18,
            opacity: 0.78,
            drag: 3.4,
            rise: 1.5,
          },
        )
      }
      for (let i = 0; i < 12; i++) {
        this.smoke(
          pos
            .clone()
            .add(new V((Math.random() - 0.5) * 1.1, 0.2 + Math.random() * 0.6, (Math.random() - 0.5) * 1.1)),
          new V((Math.random() - 0.5) * 3.6, 1.4 + Math.random() * 2.8, (Math.random() - 0.5) * 3.6),
          {
            color: i % 3 === 0 ? 0xc29e74 : 0x3b3531,
            size: 0.62 + Math.random() * 0.35,
            grow: 1.65,
            life: 1.4 + Math.random() * 0.9,
            opacity: 0.62,
            drag: 1.9,
            rise: 0.85,
          },
        )
      }
      this.addBulletDecal(new V(pos.x, 0.02, pos.z), _up, 1.65, true)
    }
  }

  casingClink(kind: CasingKind, pos?: Vec, surface: SurfaceType = 'concrete') {
    this.audio.casingClink(kind, pos, surface)
  }

  updateSaberLight(active: boolean, pos: Vec, intensity: number, flare = 0) {
    if (!active || intensity <= 0.01) {
      this.saberWorldLight.intensity = 0
      return
    }
    this.saberWorldLight.position.copy(pos)
    this.saberWorldLight.intensity = intensity
    this.saberWorldLight.distance = 5.6 + flare * 3.8
    this.saberWorldLight.color.setHex(flare > 0.55 ? 0x8efaff : 0x36e4ff)
  }

  saberIgnite(pos?: Vec) {
    this.audio.saberIgnite()
    if (pos) this.flashLight(pos, 0x62f8ff, 7.2, 8.5, 0.16)
  }

  saberRetract() {
    this.audio.saberRetract()
  }

  saberSwing(comboOrKind: number | SaberSwingKind, opts?: { rush?: boolean; panDir?: number }) {
    this.audio.saberSwing(comboOrKind, opts)
  }

  saberFlourish() {
    this.audio.saberFlourish()
  }

  saberGuard(enter: boolean) {
    this.audio.saberGuard(enter)
  }

  saberDeflect(pos: Vec, reflectDir: Vec, heavy = false, perfect = false) {
    this.audio.saberDeflect(pos, heavy, perfect)
    this.flashLight(
      pos,
      perfect ? 0xb4ffff : 0x56f4ff,
      perfect ? 11.5 : heavy ? 9.5 : 7.2,
      10,
      perfect ? 0.14 : 0.1,
    )
    this.burst(pos, perfect ? 0xb8ffff : 0x56f4ff, perfect ? 34 : heavy ? 28 : 22, perfect ? 11 : 8.5)
    // Bright plasma-charged bolt streak screaming away from the blade!
    const end = pos.clone().addScaledVector(reflectDir, perfect ? 2.4 : 1.65)
    this.line(pos, end, 0xf2ffff, perfect ? 0.026 : 0.018, 0.11)
    this.line(pos, end, 0x3ef4ff, perfect ? 0.054 : 0.036, 0.15)
  }

  saberCleave(pos: Vec, normal: Vec, kind: SaberCleaveKind) {
    this.audio.saberCleave(pos, kind)
    const isHeavy = kind === 'decap' || kind === 'armor' || kind === 'sever'
    this.flashLight(
      pos,
      kind === 'armor' ? 0x9cf8ff : 0x56f4ff,
      isHeavy ? 8.2 : 5.8,
      8.5,
      isHeavy ? 0.12 : 0.085,
    )
    this.burst(pos, 0x56f4ff, isHeavy ? 20 : 13, isHeavy ? 8.5 : 6.2)
    if (kind === 'armor') {
      this.armorSpall(pos, normal, 22, true)
    }
    // Rising seared thermal plasma vapor wisps
    const puffs = isHeavy ? 3 : 2
    for (let i = 0; i < puffs; i++) {
      const v = normal
        .clone()
        .multiplyScalar(0.6 + Math.random() * 0.9)
        .add(new V((Math.random() - 0.5) * 0.8, 0.65 + Math.random() * 0.7, (Math.random() - 0.5) * 0.8))
      this.smoke(pos.clone().addScaledVector(normal, 0.06), v, {
        color: i === 0 ? 0x3a3430 : 0x24201e,
        size: 0.16 + (isHeavy ? 0.06 : 0),
        grow: 0.58,
        life: 0.72 + Math.random() * 0.35,
        opacity: 0.38,
        rise: 0.75,
      })
    }
  }

  saberEnvSlash(points: readonly Vec[], normals: readonly Vec[], surface: SurfaceType, propHit = false) {
    if (!points.length) return
    const mid = points[Math.floor(points.length / 2)]
    const midN = normals[Math.floor(normals.length / 2)]
    this.audio.saberEnvBurn(mid, surface)
    this.flashLight(
      mid,
      surface === 'metal' ? 0xffc66b : 0x58f4ff,
      surface === 'metal' ? 6.8 : 4.8,
      7.5,
      0.12,
    )

    // Glowing molten plasma gash cooling smoothly from incandescent white-orange -> ember-orange -> charred scorch!
    for (let i = 0; i < points.length; i++) {
      const pt = points[i]
      const n = normals[i]
      const surfPt = pt.clone().addScaledVector(n, 0.018)
      this.addBulletDecal(pt, n, surface === 'metal' ? 0.28 : 0.24, true)
      this.burst(
        pt,
        surface === 'metal' ? 0xffb24c : 0x56f4ff,
        propHit ? 14 : 9,
        surface === 'metal' ? 6.8 : 5.2,
      )
      if (i > 0) {
        const prev = points[i - 1].clone().addScaledVector(normals[i - 1], 0.018)
        if (prev.distanceTo(surfPt) < 1.9) {
          this.line(prev, surfPt, 0xfff0be, 0.016, 0.32)
          this.line(prev, surfPt, 0xff6b1c, 0.036, 1.15)
        }
      }
      // Rising thermal smoke wisp along the scorched cut
      this.smoke(
        surfPt,
        n
          .clone()
          .multiplyScalar(0.55)
          .add(new V((Math.random() - 0.5) * 0.5, 0.75 + Math.random() * 0.5, (Math.random() - 0.5) * 0.5)),
        {
          color: surface === 'sand' ? 0xc29e78 : 0x2c2724,
          size: 0.16,
          grow: 0.55,
          life: 0.8 + Math.random() * 0.4,
          opacity: 0.4,
          rise: 0.65,
        },
      )
    }
  }

  saberClash(pos?: Vec) {
    this.audio.saberClash(pos)
    if (pos) this.flashLight(pos, 0x56f4ff, 7.2, 8.5, 0.1)
  }

  phaserMelt(pos?: Vec) {
    this.audio.impact('thermal', pos, 1.15)
    if (pos) this.flashLight(pos, 0xff8420, 3.8, 6, 0.07)
  }

  railBeam(a: Vec, b: Vec) {
    // Incandescent hypersonic inner core + cyan plasma envelope + ionized corkscrew helix segments!
    this.line(a, b, 0xffffff, 0.022, 0.34)
    this.line(a, b, 0x3ef4ff, 0.056, 0.44)
    this.flashLight(a, 0x4ef6ff, 7.5, 11, 0.11)
    const dir = b.clone().sub(a)
    const len = dir.length()
    if (len < 0.8) return
    dir.divideScalar(len)
    const ref = Math.abs(dir.y) < 0.9 ? new V(0, 1, 0) : new V(1, 0, 0)
    const u = new V().crossVectors(dir, ref).normalize()
    const v = new V().crossVectors(dir, u).normalize()
    const steps = Math.min(28, Math.max(6, Math.floor(len * 1.4)))
    const pPrev = new V()
    const pCurr = new V()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const dist = t * Math.min(len, 42)
      const ang = dist * 2.6
      const rad = 0.08 + Math.sin(t * Math.PI) * 0.06
      pCurr
        .copy(a)
        .addScaledVector(dir, dist)
        .addScaledVector(u, Math.cos(ang) * rad)
        .addScaledVector(v, Math.sin(ang) * rad)
      if (i > 0) this.line(pPrev, pCurr, i % 2 ? 0x62f8ff : 0xc2ffff, 0.015, 0.42)
      pPrev.copy(pCurr)
    }
  }

  phaserBeam(a: Vec, b: Vec) {
    this.line(a, b, 0xfff3ba, 0.014, 0.1)
    this.line(a, b, 0xff7a1c, 0.036, 0.13)
    this.flashLight(a, 0xff8420, 3.2, 6, 0.05)
  }

  spawnCasing(pos: Vec, vel: Vec, kind: CasingKind = 'rifle') {
    let idx: number
    if (this.casingCount < MAX_CASINGS) {
      idx = this.casingCount++
      if (idx === this.casings.length) {
        this.casings.push({
          pos: new V(),
          vel: new V(),
          rot: new V(),
          euler: new T.Euler(),
          scale: new V(1, 1, 1),
          ttl: 0,
          bounces: 0,
          kind: 'rifle',
        })
      }
    } else {
      idx = 0
      let minTtl = this.casings[0].ttl
      for (let i = 1; i < MAX_CASINGS; i++) {
        if (this.casings[i].ttl < minTtl) {
          minTtl = this.casings[i].ttl
          idx = i
        }
      }
    }
    const c = this.casings[idx]
    c.pos.copy(pos)
    c.vel.copy(vel)
    c.rot.set((Math.random() - 0.5) * 24, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 28)
    c.euler.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
    c.ttl = 4.6 + Math.random() * 1.4
    c.bounces = 0
    c.kind = kind
    if (kind === 'heavy') c.scale.set(1.55, 2.05, 1.55)
    else if (kind === 'shotgun') c.scale.set(1.75, 1.45, 1.75)
    else c.scale.set(0.95, 1.0, 0.95)
    _dummy.position.copy(c.pos)
    _dummy.rotation.copy(c.euler)
    _dummy.scale.copy(c.scale)
    _dummy.updateMatrix()
    this.casingMesh.setMatrixAt(idx, _dummy.matrix)
    _color.setHex(kind === 'shotgun' ? 0xc82420 : kind === 'heavy' ? 0xf2c858 : 0xe6be50)
    this.casingMesh.setColorAt(idx, _color)
    this.casingMesh.instanceMatrix.needsUpdate = true
    this.casingMesh.instanceColor!.needsUpdate = true
    this.casingMesh.count = this.casingCount
    this.casingMesh.visible = true
  }

  resetLasers() {
    for (let i = 0; i < this.lasers.length; i++) {
      this.lasers[i].beam.visible = false
      this.lasers[i].glint.visible = false
    }
    this.laserUsed = 0
  }

  showLaser(from: Vec, to: Vec, progress: number) {
    if (this.laserUsed >= this.lasers.length) return
    const l = this.lasers[this.laserUsed++]
    const len = Math.max(0.05, from.distanceTo(to))
    const width = 0.014 - progress * 0.006
    l.beam.position.copy(from).lerp(to, 0.5)
    l.beam.scale.set(width, width, len)
    l.beam.lookAt(to)
    l.mat.color.setHex(progress > 0.72 ? 0xff9a6a : 0xff241c).multiplyScalar(1.9)
    l.mat.opacity = 0.48 + progress * 0.48
    l.beam.visible = true
    l.glint.position.copy(from)
    l.glint.scale.setScalar(0.32 + progress * 0.56)
    l.glint.visible = true
  }

  acquireGrenade(): GrenadeVisual | null {
    const slot = this.grenadePool.find((g) => !g.inUse)
    if (!slot) return null
    slot.inUse = true
    slot.root.visible = true
    return slot
  }

  releaseGrenade(g: GrenadeVisual) {
    g.inUse = false
    g.root.visible = false
  }

  update(dt: number, camQuat?: T.Quaternion) {
    // Decay dynamic flash lights smoothly
    if (dt > 0) {
      for (const fl of this.flashLights) {
        if (fl.ttl > 0) {
          fl.ttl = Math.max(0, fl.ttl - dt)
          const t = fl.ttl / fl.maxTtl
          fl.light.intensity = fl.peak * t * t
        }
      }
    }

    // Update volumetric billowing smoke & dust plumes
    if (this.smokeCount && dt > 0) {
      let colDirty = false
      const colArr = this.smokeMesh.instanceColor!.array as Float32Array
      let i = 0
      while (i < this.smokeCount) {
        const s = this.smokes[i]
        s.age += dt
        if (s.age >= s.maxAge) {
          const last = --this.smokeCount
          if (i !== last) {
            this.smokes[i] = this.smokes[last]
            this.smokes[last] = s
            colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
            this.smokeAlphas[i] = this.smokeAlphas[last]
            colDirty = true
          }
          continue
        }
        const damp = Math.exp(-s.drag * dt)
        s.vel.multiplyScalar(damp)
        s.vel.y += s.rise * dt
        s.pos.addScaledVector(s.vel, dt)
        s.rot += s.rotSpd * dt
        const t = s.age / s.maxAge
        const curSize = s.size + s.grow * (1 - (1 - t) * (1 - t))
        // Smooth fade-in then long organic fade-out
        const fade = (t < 0.1 ? t / 0.1 : 1) * (1 - t) * (1 - t)
        this.smokeAlphas[i] = s.opacity * fade
        _dummy.position.copy(s.pos)
        if (camQuat) {
          _qRot.setFromAxisAngle(_zAxis, s.rot)
          _dummy.quaternion.copy(camQuat).multiply(_qRot)
        } else {
          _dummy.rotation.set(0, 0, s.rot)
        }
        _dummy.scale.setScalar(curSize)
        _dummy.updateMatrix()
        this.smokeMesh.setMatrixAt(i, _dummy.matrix)
        i++
      }
      this.smokeMesh.count = this.smokeCount
      this.smokeMesh.visible = this.smokeCount > 0
      this.smokeMesh.instanceMatrix.needsUpdate = true
      this.smokeAlphaAttr.needsUpdate = true
      if (colDirty) this.smokeMesh.instanceColor!.needsUpdate = true
    }

    if (this.casingCount && dt > 0) {
      let matDirty = false
      let colDirty = false
      const matArr = this.casingMesh.instanceMatrix.array as Float32Array
      const colArr = this.casingMesh.instanceColor!.array as Float32Array
      let i = 0
      while (i < this.casingCount) {
        const c = this.casings[i]
        c.ttl -= dt
        if (c.ttl <= 0) {
          const last = --this.casingCount
          if (i !== last) {
            this.casings[i] = this.casings[last]
            this.casings[last] = c
            matArr.copyWithin(i * 16, last * 16, last * 16 + 16)
            colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
            matDirty = colDirty = true
          }
          continue
        }
        let moved = false
        if (c.bounces < 4) {
          c.pos.addScaledVector(c.vel, dt)
          c.vel.y -= 17 * dt
          c.euler.x += c.rot.x * dt
          c.euler.y += c.rot.y * dt
          c.euler.z += c.rot.z * dt
          if (c.pos.y <= 0.018) {
            c.pos.y = 0.018
            c.vel.y = Math.abs(c.vel.y) * 0.42
            c.vel.x *= 0.58
            c.vel.z *= 0.58
            c.rot.multiplyScalar(0.55)
            c.bounces++
            if (c.bounces === 1 || c.bounces === 2) {
              const surf: SurfaceType =
                Math.abs(c.pos.x) <= 5.58 && c.pos.z >= 0.9 && c.pos.z <= 19.1 ? 'concrete' : 'sand'
              this.casingClink(c.kind, c.pos, surf)
            }
            if (c.bounces >= 4) {
              c.euler.x = Math.PI / 2
              c.euler.z = 0
            }
          }
          moved = true
        }
        if (c.ttl < 0.5) {
          c.scale.multiplyScalar(Math.max(0.01, 1 - dt * 2.1))
          moved = true
        }
        if (moved) {
          _dummy.position.copy(c.pos)
          _dummy.rotation.copy(c.euler)
          _dummy.scale.copy(c.scale)
          _dummy.updateMatrix()
          this.casingMesh.setMatrixAt(i, _dummy.matrix)
          matDirty = true
        }
        i++
      }
      this.casingMesh.count = this.casingCount
      this.casingMesh.visible = this.casingCount > 0
      if (matDirty) this.casingMesh.instanceMatrix.needsUpdate = true
      if (colDirty) this.casingMesh.instanceColor!.needsUpdate = true
    }

    if (!this.particleCount) return
    let matDirty = false
    let colDirty = false
    const matArr = this.particleMesh.instanceMatrix.array as Float32Array
    const colArr = this.particleMesh.instanceColor!.array as Float32Array
    let i = 0
    while (i < this.particleCount) {
      const p = this.particles[i]
      p.ttl -= dt
      if (p.ttl <= 0) {
        const last = --this.particleCount
        if (i !== last) {
          this.particles[i] = this.particles[last]
          this.particles[last] = p
          matArr.copyWithin(i * 16, last * 16, last * 16 + 16)
          colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
          matDirty = colDirty = true
        }
        continue
      }
      if (p.moving) {
        p.pos.addScaledVector(p.vel, dt)
        p.vel.y -= 12 * dt
        p.scale.multiplyScalar(p.ttl / (p.ttl + dt))
        _dummy.position.copy(p.pos)
        _dummy.quaternion.copy(p.quat)
        _dummy.scale.copy(p.scale)
        _dummy.updateMatrix()
        this.particleMesh.setMatrixAt(i, _dummy.matrix)
        matDirty = true
      }
      i++
    }
    this.particleMesh.count = this.particleCount
    this.particleMesh.visible = this.particleCount > 0
    if (matDirty) this.particleMesh.instanceMatrix.needsUpdate = true
    if (colDirty) this.particleMesh.instanceColor!.needsUpdate = true
  }

  clear() {
    this.particleCount = 0
    this.particleMesh.count = 0
    this.particleMesh.visible = false
    this.casingCount = 0
    this.casingMesh.count = 0
    this.casingMesh.visible = false
    this.smokeCount = 0
    this.smokeMesh.count = 0
    this.smokeMesh.visible = false
    this.decalCount = 0
    this.decalCursor = 0
    this.decalMesh.count = 0
    this.decalMesh.visible = false
    for (const fl of this.flashLights) {
      fl.ttl = 0
      fl.light.intensity = 0
    }
    this.saberWorldLight.intensity = 0
    this.bolts.forEach((b) => (b.visible = false))
    this.resetLasers()
    for (const g of this.grenadePool) {
      g.inUse = false
      g.root.visible = false
    }
  }
}
