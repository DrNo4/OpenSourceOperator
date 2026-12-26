import * as T from 'three'
import { V, type Vec, mesh, lit } from './art'
import { glow } from './models'
import type { RadioEvent } from './ai'

export class AudioFX {
  volume = 0.65
  // Scales pitch and tail length during Bullet Time for deep cinematic gunshots & impacts.
  pitchScale = 1
  private ctx?: AudioContext
  private noise?: AudioBuffer
  private unavailable = false
  start() {
    if (this.unavailable) return
    if (!this.ctx) {
      if (typeof AudioContext === 'undefined') {
        this.unavailable = true
        return
      }
      try {
        const c = new AudioContext()
        const b = c.createBuffer(1, c.sampleRate, c.sampleRate)
        const data = b.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
        this.ctx = c
        this.noise = b
      } catch {
        this.unavailable = true
        return
      }
    }
    this.ctx.resume().catch(() => {})
  }
  play(start: number, end: number, seconds: number, gain: number, noise = false, delay = 0, raw = false) {
    const c = this.ctx
    if (!c || !this.volume || c.state !== 'running') return
    if (noise && !this.noise) return
    const p = raw ? 1 : this.pitchScale
    const dur = raw ? seconds : seconds / Math.max(0.45, Math.sqrt(p))
    const fStart = Math.max(20, start * p)
    const fEnd = Math.max(20, end * p)
    const t = c.currentTime + delay,
      volume = c.createGain()
    volume.gain.setValueAtTime(gain * this.volume, t)
    volume.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    volume.connect(c.destination)
    const source = noise ? c.createBufferSource() : c.createOscillator()
    let filter: BiquadFilterNode | undefined
    let param: AudioParam
    if (source instanceof AudioBufferSourceNode) {
      source.buffer = this.noise!
      filter = c.createBiquadFilter()
      filter.type = 'lowpass'
      param = filter.frequency
      source.connect(filter).connect(volume)
    } else {
      param = source.frequency
      source.connect(volume)
    }
    source.onended = () => {
      source.onended = null
      source.disconnect()
      filter?.disconnect()
      volume.disconnect()
    }
    param.setValueAtTime(fStart, t)
    param.exponentialRampToValueAtTime(fEnd, t + dur)
    source.start(t)
    source.stop(t + dur)
  }
}

const MAX_PARTICLES = 1024
const MAX_CASINGS = 64
const _dummy = new T.Object3D()
const _color = new T.Color()
const _target = new V()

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
  heavy: boolean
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

export class Effects {
  audio = new AudioFX()
  private particles: Particle[] = []
  private particleCount = 0
  private casings: Casing[] = []
  private casingCount = 0
  private cube = new T.BoxGeometry(1, 1, 1)
  private casingGeo = new T.CylinderGeometry(0.011, 0.011, 0.048, 6)
  private particleMesh: T.InstancedMesh
  private casingMesh: T.InstancedMesh
  private ball = new T.IcosahedronGeometry(0.112, 1)
  private tracerGeo = new T.BoxGeometry(0.04, 0.04, 0.44)
  private laserGeo = new T.BoxGeometry(1, 1, 1)
  private colors = new Map<number, T.MeshBasicMaterial>()
  private bolts: T.Mesh[] = []
  private lasers: LaserBeam[] = []
  private laserUsed = 0
  private grenadePool: GrenadeVisual[] = []

  constructor(private scene: T.Scene) {
    this.particleMesh = new T.InstancedMesh(
      this.cube,
      new T.MeshBasicMaterial({ color: 0xffffff }),
      MAX_PARTICLES,
    )
    this.particleMesh.castShadow = this.particleMesh.receiveShadow = false
    this.particleMesh.frustumCulled = false
    this.particleMesh.count = 0
    this.particleMesh.visible = false
    this.particleMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_PARTICLES * 3), 3)

    this.casingMesh = new T.InstancedMesh(
      this.casingGeo,
      new T.MeshLambertMaterial({ color: 0xffffff }),
      MAX_CASINGS,
    )
    this.casingMesh.castShadow = false
    this.casingMesh.receiveShadow = false
    this.casingMesh.frustumCulled = false
    this.casingMesh.count = 0
    this.casingMesh.visible = false
    this.casingMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_CASINGS * 3), 3)

    scene.add(this.particleMesh, this.casingMesh)

    // Pre-allocate pooled sniper telegraph lasers & frag grenade visuals so scene.children stays strictly bounded
    for (let i = 0; i < 4; i++) {
      const mat = new T.MeshBasicMaterial({
        color: 0xff2620,
        transparent: true,
        opacity: 0.72,
        blending: T.AdditiveBlending,
        depthWrite: false,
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
    const bodyMat = new T.MeshLambertMaterial({ color: 0x3b4834 })
    const capMat = new T.MeshLambertMaterial({ color: 0x5c646b })
    for (let i = 0; i < 6; i++) {
      const root = new T.Group()
      const body = new T.Mesh(bodyGeo, bodyMat)
      const cap = new T.Mesh(capGeo, capMat)
      cap.position.y = 0.09
      const ledMat = new T.MeshBasicMaterial({ color: 0xff3b22 })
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
    if (!this.colors.has(color)) this.colors.set(color, lit(color))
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
      glow(b, 0xff8c28, 0, 0, 0, 0.52)
    } else {
      glow(b, 0x00bfff, 0, 0, 0, 1.52)
      glow(b, 0x20faff, 0, 0, 0, 0.87)
    }
    this.bolts.push(b)
    return b
  }
  private allocParticle(color: number, ttl: number) {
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
    _color.setHex(color)
    this.particleMesh.setColorAt(idx, _color)
    this.particleMesh.instanceColor!.needsUpdate = true
    this.particleMesh.count = this.particleCount
    this.particleMesh.visible = true
    return idx
  }
  line(a: Vec, b: Vec, color: number, width = 0.012, time = 0.06) {
    const idx = this.allocParticle(color, time)
    const p = this.particles[idx]
    p.pos.copy(a).lerp(b, 0.5)
    p.vel.setScalar(0)
    p.moving = false
    p.scale.set(width, width, Math.max(0.01, a.distanceTo(b)))
    _dummy.position.copy(p.pos)
    _dummy.scale.copy(p.scale)
    _dummy.lookAt(b)
    _dummy.updateMatrix()
    p.quat.copy(_dummy.quaternion)
    this.particleMesh.setMatrixAt(idx, _dummy.matrix)
    this.particleMesh.instanceMatrix.needsUpdate = true
  }
  burst(pos: Vec, color: number, n = 12, speed = 4) {
    for (let i = 0; i < n; i++) {
      const idx = this.allocParticle(i % 3 ? color : 0xfff5dd, 0.15 + Math.random() * 0.32)
      const p = this.particles[idx]
      p.pos.copy(pos)
      p.vel.randomDirection().multiplyScalar(speed * (0.35 + Math.random()))
      p.vel.y += speed * 0.33
      p.moving = true
      p.scale.set(0.026, 0.026, 0.12)
      _target.copy(pos).add(p.vel)
      _dummy.position.copy(p.pos)
      _dummy.scale.copy(p.scale)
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
      const color = spark ? (i % 2 ? 0xffe4a0 : 0xff9b38) : shatter ? 0x454d54 : 0x9aa2a6
      const idx = this.allocParticle(color, (shatter ? 0.34 : 0.18) + Math.random() * 0.24)
      const p = this.particles[idx]
      p.pos.copy(pos)
      p.vel
        .copy(normal)
        .addScaledVector(new V().randomDirection(), shatter ? 0.95 : 0.65)
        .normalize()
        .multiplyScalar((shatter ? 5.6 : 4.5) * (0.4 + Math.random() * 0.85))
      p.vel.y += 1.2
      p.moving = true
      if (spark) p.scale.set(0.018, 0.018, 0.14)
      else p.scale.set(0.055, 0.045, 0.024)
      _target.copy(pos).add(p.vel)
      _dummy.position.copy(p.pos)
      _dummy.scale.copy(p.scale)
      _dummy.lookAt(_target)
      _dummy.updateMatrix()
      p.quat.copy(_dummy.quaternion)
      this.particleMesh.setMatrixAt(idx, _dummy.matrix)
    }
    if (count > 0) this.particleMesh.instanceMatrix.needsUpdate = true
  }
  soldierShot(role: string) {
    if (role === 'recon') {
      this.audio.play(2200, 340, 0.11, 0.11, true)
      this.audio.play(320, 95, 0.09, 0.08)
    } else if (role === 'marksman' || role === 'heavy') {
      this.audio.play(150, 30, 0.24, 0.22)
      this.audio.play(3800, 110, 0.24, 0.24, true)
    } else {
      this.audio.play(195, 42, 0.18, 0.18)
      this.audio.play(4600, 140, 0.18, 0.2, true)
    }
  }
  soldierFootstep(dist: number, sprint: boolean, heavy: boolean) {
    if (dist > 22) return
    const atten = Math.max(0.06, 1 - dist / 22)
    const gain = (sprint ? 0.11 : 0.055) * (heavy ? 1.35 : 1) * atten
    this.audio.play(heavy ? 240 : 390, heavy ? 36 : 48, sprint ? 0.11 : 0.085, gain, true)
  }
  footDust(pos: Vec, sprint: boolean) {
    const n = sprint ? 5 : 2
    for (let i = 0; i < n; i++) {
      const idx = this.allocParticle(
        i % 2 ? 0xdcb484 : 0xc19363,
        (sprint ? 0.34 : 0.22) + Math.random() * 0.18,
      )
      const p = this.particles[idx]
      p.pos.set(
        pos.x + (Math.random() - 0.5) * 0.18,
        Math.max(0.03, pos.y + 0.03),
        pos.z + (Math.random() - 0.5) * 0.18,
      )
      p.vel.set(
        (Math.random() - 0.5) * (sprint ? 1.4 : 0.7),
        0.75 + Math.random() * (sprint ? 1.1 : 0.5),
        (Math.random() - 0.5) * (sprint ? 1.4 : 0.7),
      )
      p.moving = true
      const s = sprint ? 0.075 : 0.05
      p.scale.set(s, s * 0.85, s)
      p.quat.identity()
      _dummy.position.copy(p.pos)
      _dummy.scale.copy(p.scale)
      _dummy.quaternion.copy(p.quat)
      _dummy.updateMatrix()
      this.particleMesh.setMatrixAt(idx, _dummy.matrix)
    }
    this.particleMesh.instanceMatrix.needsUpdate = true
  }
  soldierReload(dist: number, stage: 'out' | 'in') {
    if (dist > 26) return
    const atten = Math.max(0.12, 1 - dist / 26)
    if (stage === 'out') {
      this.audio.play(2600, 420, 0.08, 0.08 * atten, true)
    } else {
      this.audio.play(1850, 620, 0.07, 0.11 * atten)
      this.audio.play(3400, 520, 0.06, 0.09 * atten, true, 0.04)
    }
  }
  grenadeThrow(dist: number) {
    if (dist > 28) return
    const atten = Math.max(0.15, 1 - dist / 28)
    this.audio.play(2900, 1400, 0.05, 0.09 * atten)
    this.audio.play(680, 180, 0.15, 0.12 * atten, true, 0.05)
  }
  radioChirp(kind: RadioEvent) {
    // Crisp, tasteful UHF military radio squelch + tonal confirmation
    this.audio.play(2400, 920, 0.055, 0.045, true, 0, true)
    if (kind === 'frag' || kind === 'manDown') {
      this.audio.play(1180, 840, 0.08, 0.05, false, 0.03, true)
      this.audio.play(920, 1260, 0.07, 0.045, false, 0.1, true)
    } else if (kind === 'flank' || kind === 'suppress') {
      this.audio.play(960, 1220, 0.065, 0.04, false, 0.03, true)
    } else {
      this.audio.play(1040, 880, 0.06, 0.04, false, 0.03, true)
    }
    this.audio.play(1900, 740, 0.045, 0.035, true, 0.15, true)
  }
  bodyThud(speed: number) {
    const intensity = Math.min(1, Math.max(0.2, (speed - 1.8) / 6.5))
    this.audio.play(115, 28, 0.22, 0.22 * intensity)
    this.audio.play(420, 75, 0.18, 0.2 * intensity, true)
  }
  laserWarning(progress: number) {
    const f = 760 + progress * 920
    this.audio.play(f, f * 1.14, 0.09, 0.065 + progress * 0.05)
  }
  grenadeBounce(speed: number) {
    const g = Math.min(0.16, Math.max(0.04, speed * 0.018))
    this.audio.play(1420, 960, 0.065, g)
    this.audio.play(3200, 1200, 0.04, g * 0.6, true)
  }
  grenadeBeep(urgent: boolean) {
    const f = urgent ? 1860 : 1280
    this.audio.play(f, f * 0.96, 0.065, urgent ? 0.14 : 0.09)
  }
  grenadeExplode() {
    this.audio.play(110, 22, 0.62, 0.56)
    this.audio.play(1800, 58, 0.72, 0.52, true)
    this.audio.play(540, 34, 0.42, 0.34, true, 0.04)
  }
  casingClink(heavy: boolean) {
    this.audio.play(heavy ? 2400 : 3800, heavy ? 1600 : 2700, heavy ? 0.048 : 0.032, heavy ? 0.045 : 0.025)
  }
  saberIgnite() {
    this.audio.play(110, 420, 0.28, 0.2, false, 0, true)
    this.audio.play(4200, 760, 0.34, 0.22, true, 0, true)
  }
  saberSwing(combo: number) {
    const base = combo % 2 === 0 ? 195 : 235
    this.audio.play(base, base * 0.62, 0.24, 0.22)
    this.audio.play(2600, 420, 0.22, 0.16, true)
  }
  saberClash() {
    this.audio.play(1850, 520, 0.19, 0.24)
    this.audio.play(5200, 880, 0.22, 0.26, true)
  }
  phaserMelt() {
    this.audio.play(820, 340, 0.15, 0.16)
    this.audio.play(3800, 920, 0.18, 0.2, true)
  }
  railBeam(a: Vec, b: Vec) {
    // Incandescent hypersonic inner core + cyan plasma envelope + ionized corkscrew helix segments!
    this.line(a, b, 0xffffff, 0.022, 0.34)
    this.line(a, b, 0x3ef4ff, 0.056, 0.44)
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
          heavy: false,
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
    c.heavy = kind !== 'rifle'
    if (kind === 'heavy') c.scale.set(1.55, 2.05, 1.55)
    else if (kind === 'shotgun') c.scale.set(1.75, 1.45, 1.75)
    else c.scale.set(0.95, 1.0, 0.95)
    _dummy.position.copy(c.pos)
    _dummy.rotation.copy(c.euler)
    _dummy.scale.copy(c.scale)
    _dummy.updateMatrix()
    this.casingMesh.setMatrixAt(idx, _dummy.matrix)
    _color.setHex(kind === 'shotgun' ? 0xd22824 : kind === 'heavy' ? 0xf2c652 : 0xe5bb4c)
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
    l.mat.color.setHex(progress > 0.72 ? 0xff9a6a : 0xff241c)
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
  update(dt: number) {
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
            if (c.bounces === 1) this.casingClink(c.heavy)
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
    this.bolts.forEach((b) => (b.visible = false))
    this.resetLasers()
    for (const g of this.grenadePool) {
      g.inUse = false
      g.root.visible = false
    }
  }
}
