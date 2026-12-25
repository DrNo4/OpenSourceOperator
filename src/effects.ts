import * as T from 'three'
import { V, type Vec, mesh, lit } from './art'
import { glow } from './models'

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
const _dummy = new T.Object3D()
const _color = new T.Color()
const _target = new V()

type Particle = {
  pos: Vec
  vel: Vec
  scale: Vec
  quat: T.Quaternion
  ttl: number
  moving: boolean
}

export class Effects {
  audio = new AudioFX()
  private particles: Particle[] = []
  private particleCount = 0
  private cube = new T.BoxGeometry(1, 1, 1)
  private particleMesh: T.InstancedMesh
  private ball = new T.IcosahedronGeometry(0.112, 1)
  private tracerGeo = new T.BoxGeometry(0.04, 0.04, 0.44)
  private colors = new Map<number, T.MeshBasicMaterial>()
  private bolts: T.Mesh[] = []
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
    scene.add(this.particleMesh)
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
  bodyThud(speed: number) {
    const intensity = Math.min(1, Math.max(0.2, (speed - 1.8) / 6.5))
    this.audio.play(115, 28, 0.22, 0.22 * intensity)
    this.audio.play(420, 75, 0.18, 0.2 * intensity, true)
  }
  update(dt: number) {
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
    this.bolts.forEach((b) => (b.visible = false))
  }
}
