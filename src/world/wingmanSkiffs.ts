import * as T from 'three'
import { V, box, cylinder, group, lit, type Vec } from '../art'
import type { Effects } from '../effects'
import { applyNaniteDissolveShader, type NaniteDissolveUniforms } from '../shaders'

export const MAX_WINGMAN_SKIFFS = 6

// Crisp 2-row V-wing chevron formation behind & flanking the operator (zero forward camera clutter!)
// Coordinates in player frame: +rightX = right, +backZ = behind player!
const CHEVRON_OFFSETS: readonly { right: number; back: number }[] = [
  { right: -5.2, back: 3.8 },
  { right: 5.2, back: 3.8 },
  { right: -9.6, back: 8.6 },
  { right: 9.6, back: 8.6 },
  { right: -4.8, back: 12.8 },
  { right: 4.8, back: 12.8 },
]

export type WingmanMountSlot = {
  slotIndex: number
  botId: number // unique stable bot identifier (-1 when unused)
  state: 'inactive' | 'printing' | 'riding' | 'reclaiming'
  pos: Vec
  vel: Vec
  yaw: number
  bank: number
  pitch: number
  timer: number
  dustAccum: number
  root: T.Group
  bodyPivot: T.Group
  plume: T.Mesh
  naniteUniforms: NaniteDissolveUniforms
}

type RecallBeamFx = {
  pos: Vec
  elapsed: number
  duration: number
  mesh: T.Mesh
  mat: T.MeshBasicMaterial
}

const _fwd = new V()
const _right = new V()
const _target = new V()

function wrapAngle(a: number): number {
  let r = (a + Math.PI) % (Math.PI * 2)
  if (r < 0) r += Math.PI * 2
  return r - Math.PI
}

function dampAngle(cur: number, target: number, lambda: number, dt: number): number {
  return cur + wrapAngle(target - cur) * (1 - Math.exp(-lambda * dt))
}

/**
 * Pooled Aegis Wingman Hover-Skiffs (up to 6 escort wingmen in V-wing chevron formation)
 * + Cyan Omnimatter Orbital Recall Beam VFX for Sector 06 Orbital Army Sling!
 * - Zero Rapier rigidbody bloat (terrain-sampled kinematic hover; bot capsules follow smoothly).
 * - Zero runtime allocation after construction; cleanly disposes all GPU resources on sector unload.
 */
export class WingmanSkiffSystem {
  readonly root = new T.Group()
  readonly slots: WingmanMountSlot[] = []
  private recallBeams: RecallBeamFx[] = []
  private sharedBeamGeo: T.CylinderGeometry
  private ownedGeos: T.BufferGeometry[] = []
  private ownedMats: T.Material[] = []

  constructor(parent: T.Object3D) {
    this.root.name = 'aegisWingmanSkiffs'
    parent.add(this.root)

    this.sharedBeamGeo = new T.CylinderGeometry(0.28, 0.72, 48, 10, 1, true)
    this.sharedBeamGeo.translate(0, 24, 0)

    const plumeGeo = new T.ConeGeometry(0.14, 1.05, 8, 1, true)
    plumeGeo.rotateX(Math.PI / 2)
    plumeGeo.translate(0, 0, 0.52)
    this.ownedGeos.push(plumeGeo)

    const stripMat = lit(0x4cf4ff, 2.8)
    const plumeMat = new T.MeshBasicMaterial({
      color: new T.Color(0x4cf4ff).multiplyScalar(2.6),
      transparent: true,
      opacity: 0.76,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
    this.ownedMats.push(stripMat, plumeMat)

    for (let i = 0; i < MAX_WINGMAN_SKIFFS; i++) {
      const naniteUniforms: NaniteDissolveUniforms = {
        uDissolve: { value: 1 },
        uTime: { value: 0 },
        uBaseY: { value: 0 },
      }
      const ceramic = new T.MeshStandardMaterial({
        color: 0xdce6ee,
        roughness: 0.34,
        metalness: 0.16,
        envMapIntensity: 1.15,
      })
      const carbon = new T.MeshStandardMaterial({
        color: 0x1a232d,
        roughness: 0.48,
        metalness: 0.36,
        envMapIntensity: 1.0,
      })
      applyNaniteDissolveShader(ceramic, naniteUniforms)
      applyNaniteDissolveShader(carbon, naniteUniforms)
      this.ownedMats.push(ceramic, carbon)

      const slotRoot = new T.Group()
      slotRoot.visible = false
      const bodyPivot = new T.Group()
      slotRoot.add(bodyPivot)
      this.root.add(slotRoot)

      // Sleek compact escort skiff (-Z forward)
      box(bodyPivot, carbon, 0, -0.14, 0, 0.56, 0.22, 2.15, 0.03)
      for (const s of [-1, 1]) {
        const prong = box(bodyPivot, ceramic, s * 0.34, -0.04, -0.98, 0.22, 0.16, 1.18, 0.03)
        prong.rotation.y = s * -0.07
        box(bodyPivot, stripMat, s * 0.34, 0.05, -1.0, 0.04, 0.025, 0.94).castShadow = false
        const pod = cylinder(bodyPivot, carbon, s * 0.3, 0.02, 0.92, 0.15, 0.68, 8)
        pod.rotation.x = Math.PI / 2
      }
      box(bodyPivot, ceramic, 0, 0.14, -0.58, 0.48, 0.16, 0.68, 0.03)
      box(bodyPivot, ceramic, 0, 0.16, 0.78, 0.44, 0.14, 0.56, 0.03)
      box(bodyPivot, stripMat, 0, 0.22, 1.04, 0.34, 0.04, 0.04).castShadow = false

      const plume = new T.Mesh(plumeGeo, plumeMat)
      plume.position.set(0, 0.02, 1.24)
      plume.castShadow = false
      bodyPivot.add(plume)

      slotRoot.traverse((o) => {
        o.userData.noCarve = true
      })

      this.slots.push({
        slotIndex: i,
        botId: -1,
        state: 'inactive',
        pos: new V(),
        vel: new V(),
        yaw: 0,
        bank: 0,
        pitch: 0,
        timer: 0,
        dustAccum: 0,
        root: slotRoot,
        bodyPivot,
        plume,
        naniteUniforms,
      })
    }
  }

  get activeCount(): number {
    let n = 0
    for (let i = 0; i < this.slots.length; i++) {
      const st = this.slots[i].state
      if (st === 'printing' || st === 'riding') n++
    }
    return n
  }

  findSlotForBot(botId: number): WingmanMountSlot | undefined {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      if (s.botId === botId && (s.state === 'printing' || s.state === 'riding')) return s
    }
    return undefined
  }

  /** Assign a friendly bot onto the next free wingman skiff slot (with cyan 3D print effect!). */
  mountBot(botId: number, startPos: Vec, yaw: number, fx?: Effects): WingmanMountSlot | null {
    const existing = this.findSlotForBot(botId)
    if (existing) return existing
    const free = this.slots.find((s) => s.state === 'inactive')
    if (!free) return null
    free.botId = botId
    free.state = 'printing'
    free.timer = 0
    free.pos.set(startPos.x, startPos.y, startPos.z)
    free.vel.setScalar(0)
    free.yaw = yaw
    free.bank = 0
    free.pitch = 0
    free.dustAccum = 0
    free.naniteUniforms.uDissolve.value = 1.0
    free.naniteUniforms.uBaseY.value = startPos.y
    free.root.position.copy(free.pos)
    free.root.rotation.set(0, yaw, 0, 'YXZ')
    free.root.visible = true
    if (fx) fx.burst(new V(startPos.x, startPos.y + 0.5, startPos.z), 0x4cf4ff, 14, 7.2)
    return free
  }

  /** Release a wingman bot back to foot combat and run cyan IP-Denial dissolve on their skiff. */
  dismountBot(botId: number, fx?: Effects) {
    const s = this.findSlotForBot(botId)
    if (!s) return
    s.botId = -1
    s.state = 'reclaiming'
    s.timer = 0
    if (fx) fx.burst(new V(s.pos.x, s.pos.y + 0.5, s.pos.z), 0x4cf4ff, 12, 6.5)
  }

  dismountAll(fx?: Effects) {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      if (s.state === 'printing' || s.state === 'riding') {
        s.botId = -1
        s.state = 'reclaiming'
        s.timer = 0
        if (fx) fx.burst(new V(s.pos.x, s.pos.y + 0.4, s.pos.z), 0x4cf4ff, 10, 6.0)
      }
    }
  }

  /** Spawn a rising cyan Omnimatter Orbital Recall Beam where an ally dematerializes during Orbital Army Sling! */
  spawnRecallBeam(pos: Vec, fx?: Effects) {
    const mat = new T.MeshBasicMaterial({
      color: 0x4cf4ff,
      transparent: true,
      opacity: 0.72,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
    const mesh = new T.Mesh(this.sharedBeamGeo, mat)
    mesh.position.set(pos.x, pos.y, pos.z)
    mesh.castShadow = false
    mesh.userData.noCarve = true
    this.root.add(mesh)
    this.recallBeams.push({ pos: pos.clone(), elapsed: 0, duration: 1.15, mesh, mat })
    if (fx) fx.burst(new V(pos.x, pos.y + 1.1, pos.z), 0x4cf4ff, 20, 9.5)
  }

  /** Step all active Wingman Skiffs into smooth V-wing chevron formation beside the operator + recall beams. */
  update(
    dt: number,
    time: number,
    leaderPos: Vec,
    leaderYaw: number,
    leaderVel: Vec,
    sampleGroundY: (x: number, z: number) => number,
    fx?: Effects,
  ) {
    if (dt <= 0) return

    // Player forward (-Z rotated by leaderYaw) and right (+X rotated by leaderYaw)
    _fwd.set(-Math.sin(leaderYaw), 0, -Math.cos(leaderYaw))
    _right.set(Math.cos(leaderYaw), 0, -Math.sin(leaderYaw))

    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      if (s.state === 'inactive') continue
      s.naniteUniforms.uTime.value = time

      if (s.state === 'reclaiming') {
        s.timer += dt
        const u = Math.min(1, s.timer / 0.65)
        s.naniteUniforms.uDissolve.value = u
        s.naniteUniforms.uBaseY.value = s.pos.y
        s.pos.x += s.vel.x * dt * (1 - u) * 0.45
        s.pos.z += s.vel.z * dt * (1 - u) * 0.45
        s.pos.y = sampleGroundY(s.pos.x, s.pos.z) + 0.85 * (1 - u * 0.3)
        s.root.position.copy(s.pos)
        s.plume.visible = false
        if (u >= 1) {
          s.state = 'inactive'
          s.botId = -1
          s.root.visible = false
        }
        continue
      }

      if (s.state === 'printing') {
        s.timer += dt
        const u = Math.min(1, s.timer / 0.45)
        s.naniteUniforms.uDissolve.value = 1 - u
        if (u >= 1) {
          s.state = 'riding'
          s.naniteUniforms.uDissolve.value = 0
        }
      }

      // Compute exact chevron formation target relative to leader
      const off = CHEVRON_OFFSETS[i]
      _target.set(
        leaderPos.x + _right.x * off.right - _fwd.x * off.back,
        leaderPos.y,
        leaderPos.z + _right.z * off.right - _fwd.z * off.back,
      )
      const dx = _target.x - s.pos.x
      const dz = _target.z - s.pos.z
      const dist = Math.hypot(dx, dz)

      // Smooth spring-damped catch-up up to 58 m/s so wingmen never lag behind VX-Skiff boost!
      const desiredVx = leaderVel.x + dx * (dist > 14 ? 3.8 : 4.8)
      const desiredVz = leaderVel.z + dz * (dist > 14 ? 3.8 : 4.8)
      const spd = Math.hypot(desiredVx, desiredVz)
      const maxSpd = 60.0
      const cl = spd > maxSpd ? maxSpd / spd : 1.0
      const blend = 1 - Math.exp(-7.2 * dt)
      s.vel.x += (desiredVx * cl - s.vel.x) * blend
      s.vel.z += (desiredVz * cl - s.vel.z) * blend

      s.pos.x = Math.max(-582, Math.min(582, s.pos.x + s.vel.x * dt))
      s.pos.z = Math.max(-582, Math.min(582, s.pos.z + s.vel.z * dt))
      const gy = sampleGroundY(s.pos.x, s.pos.z)
      const targetY = gy + 0.96 + Math.sin(time * 4.2 + i * 1.1) * 0.06
      s.pos.y += (targetY - s.pos.y) * Math.min(1, dt * 14)
      s.naniteUniforms.uBaseY.value = s.pos.y

      const curSpd = Math.hypot(s.vel.x, s.vel.z)
      const targetYaw = curSpd > 2.5 ? Math.atan2(-s.vel.x, -s.vel.z) : leaderYaw
      const yawDelta = wrapAngle(targetYaw - s.yaw)
      s.yaw = dampAngle(s.yaw, targetYaw, 9.5, dt)
      const targetBank = Math.max(-0.42, Math.min(0.42, -yawDelta * 1.35))
      s.bank += (targetBank - s.bank) * Math.min(1, dt * 9)

      s.root.position.copy(s.pos)
      s.root.rotation.set(0, s.yaw, s.bank, 'YXZ')
      s.plume.visible = true
      const pSc = 0.7 + Math.min(1.4, curSpd * 0.028) + Math.sin(time * 28 + i) * 0.14
      s.plume.scale.set(1, 1, pSc)

      if (fx && curSpd > 10) {
        s.dustAccum += dt
        if (s.dustAccum >= 0.24) {
          s.dustAccum = 0
          fx.smoke(new V(s.pos.x, gy + 0.28, s.pos.z), new V(-s.vel.x * 0.08, 0.75, -s.vel.z * 0.08), {
            color: 0xc89a68,
            size: 0.72,
            grow: 1.25,
            life: 0.75,
            opacity: 0.26,
          })
        }
      }
    }

    // Update rising Orbital Recall Beams
    for (let i = this.recallBeams.length - 1; i >= 0; i--) {
      const b = this.recallBeams[i]
      b.elapsed += dt
      const u = Math.min(1, b.elapsed / b.duration)
      b.mat.opacity = (1 - u) * 0.76
      const rad = 1.0 - u * 0.65
      b.mesh.scale.set(rad, 1 + u * 0.4, rad)
      if (u >= 1) {
        this.root.remove(b.mesh)
        b.mat.dispose()
        this.recallBeams.splice(i, 1)
      }
    }
  }

  clear() {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]
      s.state = 'inactive'
      s.botId = -1
      s.root.visible = false
    }
    for (const b of this.recallBeams) {
      this.root.remove(b.mesh)
      b.mat.dispose()
    }
    this.recallBeams.length = 0
  }

  dispose() {
    this.clear()
    this.sharedBeamGeo.dispose()
    for (const g of this.ownedGeos) g.dispose()
    for (const m of this.ownedMats) m.dispose()
    this.ownedGeos.length = 0
    this.ownedMats.length = 0
    this.root.parent?.remove(this.root)
  }
}
