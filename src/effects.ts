import * as T from 'three'
import { V, type Vec, mesh, lit } from './art'
import { glow } from './models'

export class AudioFX {
  volume = 0.65
  // Scales pitch and tail length during Bullet Time for deep cinematic gunshots & impacts.
  pitchScale = 1
  private ctx?: AudioContext
  private noise?: AudioBuffer
  start() {
    if (!this.ctx) {
      const c = (this.ctx = new AudioContext())
      const b = (this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate))
      const data = b.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    this.ctx.resume()
  }
  play(start: number, end: number, seconds: number, gain: number, noise = false, delay = 0, raw = false) {
    const c = this.ctx
    if (!c || !this.volume) return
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
    let param: AudioParam
    if (source instanceof AudioBufferSourceNode) {
      source.buffer = this.noise!
      const filter = c.createBiquadFilter()
      filter.type = 'lowpass'
      param = filter.frequency
      source.connect(filter).connect(volume)
    } else {
      param = source.frequency
      source.connect(volume)
    }
    param.setValueAtTime(fStart, t)
    param.exponentialRampToValueAtTime(fEnd, t + dur)
    source.start(t)
    source.stop(t + dur)
  }
}

type Particle = { obj: T.Mesh; vel: Vec; ttl: number; max: number }

export class Effects {
  audio = new AudioFX()
  private particles: Particle[] = []
  private cube = new T.BoxGeometry(1, 1, 1)
  private ball = new T.IcosahedronGeometry(0.112, 1)
  private colors = new Map<number, T.MeshBasicMaterial>()
  private bolts: T.Mesh[] = []
  constructor(private scene: T.Scene) {}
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
    const b = mesh(this.scene, this.ball, this.paint(hostile ? 0xffc38c : 0xb1ffff))
    b.castShadow = false
    b.userData.hostile = hostile
    glow(b, hostile ? 0xff3306 : 0x00bfff, 0, 0, 0, 1.52)
    glow(b, hostile ? 0xff4517 : 0x20faff, 0, 0, 0, 0.87)
    this.bolts.push(b)
    return b
  }
  private piece(pos: Vec, color: number, ttl: number) {
    let p = this.particles.find((p) => p.ttl <= 0)
    if (!p) {
      const obj = mesh(this.scene, this.cube, this.paint(color))
      obj.castShadow = obj.receiveShadow = false
      p = { obj, ttl, max: ttl, vel: new V() }
      this.particles.push(p)
    }
    p.ttl = p.max = ttl
    p.vel.setScalar(0)
    p.obj.visible = true
    p.obj.position.copy(pos)
    p.obj.material = this.paint(color)
    return p
  }
  line(a: Vec, b: Vec, color: number, width = 0.012, time = 0.06) {
    const p = this.piece(a.clone().lerp(b, 0.5), color, time)
    p.obj.scale.set(width, width, Math.max(0.01, a.distanceTo(b)))
    p.obj.lookAt(b)
  }
  burst(pos: Vec, color: number, n = 12, speed = 4) {
    for (let i = 0; i < n; i++) {
      const p = this.piece(pos, i % 3 ? color : 0xfff5dd, 0.15 + Math.random() * 0.32)
      p.vel.randomDirection().multiplyScalar(speed * (0.35 + Math.random()))
      p.vel.y += speed * 0.33
      p.obj.scale.set(0.026, 0.026, 0.12)
      p.obj.lookAt(pos.clone().add(p.vel))
    }
  }
  update(dt: number) {
    for (const p of this.particles) {
      if (p.ttl <= 0) continue
      p.ttl -= dt
      if (p.ttl <= 0) {
        p.obj.visible = false
        continue
      }
      if (p.vel.lengthSq()) {
        p.obj.position.addScaledVector(p.vel, dt)
        p.vel.y -= 12 * dt
        p.obj.scale.multiplyScalar(p.ttl / (p.ttl + dt))
      }
    }
  }
  clear() {
    for (const p of this.particles) {
      p.obj.visible = false
      p.ttl = 0
    }
    this.bolts.forEach((b) => (b.visible = false))
  }
}
