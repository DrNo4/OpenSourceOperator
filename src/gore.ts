import * as T from 'three'
import { V, type Vec, bake, box, cylinder, mesh, texture } from './art'

const BLOOD_FRESH = 0xd6141a
const BLOOD_DARK = 0x5c080c
const BLOOD_CLOT = 0x2f0508
const BONE = 0xe8e0cf
const ARMOR_WHITE = 0xddd9cd
const ARMOR_RED = 0xcb3922
const ARC_CYAN = 0x4df4ff

type Drop = {
  obj: T.Mesh
  vel: Vec
  ttl: number
  max: number
  gravity: number
  clot: boolean
  electric: boolean
}

type Gib = {
  obj: T.Mesh
  vel: Vec
  rot: Vec
  ttl: number
  bounces: number
  color: number
  isMeat: boolean
}

type SeveredPiece = {
  root: T.Group
  vel: Vec
  rot: Vec
  ttl: number
  trailTimer: number
  bounces: number
  radius: number
}

type BloodPool = {
  mesh: T.Mesh
  age: number
  targetScale: number
  maxAge: number
  mat: T.MeshBasicMaterial
}

type BodyWound = {
  mesh: T.Mesh
  age: number
  mat: T.MeshBasicMaterial
}

const poolTexture = texture(128, 128, (c) => {
  const grad = c.createRadialGradient(64, 64, 6, 64, 64, 62)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.58, '#f0f0f0e8')
  grad.addColorStop(0.84, '#d8d8d888')
  grad.addColorStop(1, '#ffffff00')
  c.fillStyle = grad
  c.fillRect(0, 0, 128, 128)
  // Organic irregular droplets around the pool edge
  c.fillStyle = '#ffffffcc'
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.19
    const r = 34 + (i % 5) * 4.5
    c.beginPath()
    c.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 3 + (i % 4) * 1.8, 0, Math.PI * 2)
    c.fill()
  }
})

const woundTexture = texture(64, 64, (c) => {
  const grad = c.createRadialGradient(32, 32, 2, 32, 32, 30)
  grad.addColorStop(0, '#120102ff')
  grad.addColorStop(0.42, '#9c090dff')
  grad.addColorStop(0.75, '#680508b8')
  grad.addColorStop(1, '#40020400')
  c.fillStyle = grad
  c.fillRect(0, 0, 64, 64)
})

const freshCol = new T.Color(BLOOD_FRESH)
const clotCol = new T.Color(BLOOD_CLOT)

/**
 * Soldier-of-Fortune style gore, dismemberment debris, arterial blood trails, and instant-clot seals.
 * Everything updates with `worldDt` so Bullet Time turns sprays, gibs, and flying limbs into slow-motion spectacle.
 */
export class GoreSystem {
  private drops: Drop[] = []
  private gibs: Gib[] = []
  private pieces: SeveredPiece[] = []
  private pools: BloodPool[] = []
  private wounds: BodyWound[] = []
  private cubeGeo = new T.BoxGeometry(1, 1, 1)
  private chunkGeo = new T.DodecahedronGeometry(0.055, 0)
  private poolGeo = new T.PlaneGeometry(1, 1)
  private woundGeo = new T.PlaneGeometry(0.16, 0.16)
  private mats = new Map<number, T.MeshLambertMaterial>()
  private basicMats = new Map<number, T.MeshBasicMaterial>()

  constructor(private scene: T.Scene) {}

  private lambert(color: number) {
    let m = this.mats.get(color)
    if (!m) {
      m = new T.MeshLambertMaterial({ color })
      this.mats.set(color, m)
    }
    return m
  }

  private basic(color: number) {
    let m = this.basicMats.get(color)
    if (!m) {
      m = new T.MeshBasicMaterial({ color })
      this.basicMats.set(color, m)
    }
    return m
  }

  private spawnDrop(
    pos: Vec,
    vel: Vec,
    color: number,
    ttl: number,
    size: number,
    clot = true,
    electric = false,
  ) {
    let d = this.drops.find((x) => x.ttl <= 0)
    if (!d) {
      if (this.drops.length >= 260) {
        d = this.drops.reduce((a, b) => (a.ttl < b.ttl ? a : b))
      } else {
        const obj = new T.Mesh(this.cubeGeo, this.basic(color))
        obj.castShadow = obj.receiveShadow = false
        this.scene.add(obj)
        d = { obj, vel: new V(), ttl: 0, max: 0, gravity: 15, clot, electric }
        this.drops.push(d)
      }
    }
    d.ttl = d.max = ttl
    d.vel.copy(vel)
    d.gravity = electric ? 6 : 15
    d.clot = clot
    d.electric = electric
    d.obj.visible = true
    d.obj.position.copy(pos)
    d.obj.material = this.basic(color)
    d.obj.scale.set(size, size, size * 3.4)
    d.obj.lookAt(pos.clone().add(vel))
  }

  private spawnGib(pos: Vec, vel: Vec, color: number, scale: number, isMeat: boolean) {
    let g = this.gibs.find((x) => x.ttl <= 0)
    if (!g) {
      if (this.gibs.length >= 48) {
        g = this.gibs.reduce((a, b) => (a.ttl < b.ttl ? a : b))
      } else {
        const obj = new T.Mesh(this.chunkGeo, this.lambert(color))
        obj.castShadow = true
        obj.receiveShadow = false
        this.scene.add(obj)
        g = { obj, vel: new V(), rot: new V(), ttl: 0, bounces: 0, color, isMeat }
        this.gibs.push(g)
      }
    }
    g.ttl = 7.5 + Math.random() * 4
    g.bounces = 0
    g.color = color
    g.isMeat = isMeat
    g.vel.copy(vel)
    g.rot.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14)
    g.obj.visible = true
    g.obj.position.copy(pos)
    g.obj.scale.set(scale * (0.7 + Math.random() * 0.7), scale * (0.6 + Math.random() * 0.7), scale)
    g.obj.material = this.lambert(color)
  }

  /**
   * High-velocity directional blood spray + flesh/bone/armor chunks.
   */
  spray(pos: Vec, dir: Vec, intensity: number, lethal: boolean, electric = false) {
    const n = Math.min(48, Math.max(6, Math.round((lethal ? 26 : 13) * intensity)))
    const baseDir = dir.clone().normalize()
    for (let i = 0; i < n; i++) {
      const spread = lethal ? 0.85 : 0.62
      const vel = baseDir
        .clone()
        .add(
          new V(
            (Math.random() - 0.5) * spread,
            (Math.random() - 0.25) * spread,
            (Math.random() - 0.5) * spread,
          ),
        )
        .normalize()
        .multiplyScalar((lethal ? 4.5 : 3) + Math.random() * (lethal ? 6.5 : 4.2))
      vel.y += 1.4 + Math.random() * 2.2
      const isSpark = electric && i % 4 === 0
      const col = isSpark ? ARC_CYAN : i % 3 === 0 ? BLOOD_DARK : BLOOD_FRESH
      const size = isSpark ? 0.022 : 0.018 + Math.random() * (lethal ? 0.024 : 0.015)
      this.spawnDrop(pos, vel, col, (lethal ? 0.42 : 0.26) + Math.random() * 0.34, size, !isSpark, isSpark)
    }

    // Fleshy chunks, bone splinters & shattered armor plates
    const gibCount = Math.min(14, Math.round((lethal ? 8 : 3) * intensity))
    for (let i = 0; i < gibCount; i++) {
      const vel = baseDir
        .clone()
        .add(new V((Math.random() - 0.5) * 1.1, 0.2 + Math.random() * 0.8, (Math.random() - 0.5) * 1.1))
        .normalize()
        .multiplyScalar(2.6 + Math.random() * 5.8)
      vel.y += 2.2
      const pick = i % 4
      const color = pick === 0 ? ARMOR_WHITE : pick === 1 ? BONE : pick === 2 ? BLOOD_DARK : BLOOD_FRESH
      this.spawnGib(pos, vel, color, (lethal ? 1.1 : 0.72) * (0.7 + Math.random() * 0.6), pick >= 2)
    }

    // Brief clot-steam hiss particles on non-lethal wounds (visual cue for instant super-soldier clotting!)
    if (!lethal) {
      for (let i = 0; i < 4; i++) {
        const vel = new V((Math.random() - 0.5) * 1.2, 0.9 + Math.random() * 1.1, (Math.random() - 0.5) * 1.2)
        this.spawnDrop(
          pos,
          vel,
          electric ? ARC_CYAN : BLOOD_CLOT,
          0.35 + Math.random() * 0.2,
          0.024,
          false,
          true,
        )
      }
    }
  }

  /**
   * Head-pop / decapitation fountain & skull/helmet burst.
   */
  headPop(neckPos: Vec, dir: Vec, intensity: number, electric = false) {
    this.spray(neckPos, dir, intensity * 1.55, true, electric)
    // Vertical arterial fountain that quickly clots
    const fCount = Math.min(24, Math.round(14 * intensity))
    for (let i = 0; i < fCount; i++) {
      const vel = new V((Math.random() - 0.5) * 1.6, 3.8 + Math.random() * 4.2, (Math.random() - 0.5) * 1.6)
      this.spawnDrop(
        neckPos,
        vel,
        i % 3 ? BLOOD_FRESH : BLOOD_DARK,
        0.48 + Math.random() * 0.35,
        0.028,
        true,
        false,
      )
    }
    // Helmet & skull fragments
    for (let i = 0; i < Math.min(10, Math.round(6 * intensity)); i++) {
      const vel = dir
        .clone()
        .normalize()
        .multiplyScalar(3.5 + Math.random() * 4)
        .add(new V((Math.random() - 0.5) * 4, 2.5 + Math.random() * 3.5, (Math.random() - 0.5) * 4))
      const col = i % 3 === 0 ? ARMOR_RED : i % 2 === 0 ? ARMOR_WHITE : BONE
      this.spawnGib(neckPos, vel, col, 1.35, false)
    }
  }

  /**
   * Spawn a physics-driven severed limb or decapitated head that spins and sprays blood as it tumbles!
   */
  spawnSeveredLimb(
    kind: 'armR' | 'armL' | 'legR' | 'legL' | 'head',
    worldPos: Vec,
    impulseDir: Vec,
    power: number,
  ) {
    const root = new T.Group()
    root.position.copy(worldPos)

    const meatMat = this.lambert(BLOOD_DARK)
    const boneMat = this.lambert(BONE)
    const suitMat = this.lambert(ARMOR_WHITE)
    const darkMat = this.lambert(0x131923)
    const redMat = this.lambert(ARMOR_RED)

    let radius = 0.14
    if (kind === 'head') {
      radius = 0.18
      box(root, suitMat, 0, 0.04, 0, 0.32, 0.3, 0.32, 0.05)
      box(root, darkMat, 0, 0.02, 0.11, 0.33, 0.17, 0.18, 0.03)
      box(root, redMat, 0, 0.18, 0, 0.12, 0.045, 0.2, 0.01)
      cylinder(root, meatMat, 0, -0.11, 0, 0.1, 0.05, 8)
      cylinder(root, boneMat, 0, -0.14, 0, 0.038, 0.06, 6)
    } else if (kind === 'armR' || kind === 'armL') {
      radius = 0.13
      // Exposed severed shoulder flesh + humerus bone
      cylinder(root, meatMat, 0, 0.14, 0, 0.085, 0.06, 8)
      cylinder(root, boneMat, 0, 0.19, 0, 0.032, 0.07, 6)
      box(root, redMat, 0, 0.06, 0, 0.22, 0.2, 0.24, 0.04)
      box(root, suitMat, 0, -0.18, 0.08, 0.18, 0.2, 0.34, 0.03)
      box(root, darkMat, 0, -0.24, 0.28, 0.17, 0.16, 0.16, 0.03)
      if (kind === 'armR') {
        // Detached blaster still gripped in the severed weapon arm!
        box(root, darkMat, 0, -0.14, 0.38, 0.15, 0.15, 0.42, 0.02)
      }
    } else {
      radius = 0.15
      cylinder(root, meatMat, 0, 0.32, 0, 0.1, 0.06, 8)
      cylinder(root, boneMat, 0, 0.37, 0, 0.04, 0.08, 6)
      box(root, darkMat, 0, 0.05, 0, 0.19, 0.56, 0.2, 0.04)
      box(root, suitMat, 0, -0.16, 0.01, 0.21, 0.3, 0.24, 0.03)
      box(root, darkMat, 0, -0.36, 0.04, 0.23, 0.16, 0.36, 0.03)
    }

    bake(root)
    this.scene.add(root)

    if (this.pieces.length >= 16) {
      const oldest = this.pieces.shift()!
      this.disposePiece(oldest)
    }

    const vel = impulseDir
      .clone()
      .normalize()
      .multiplyScalar(3.2 + power * 1.15)
      .add(new V((Math.random() - 0.5) * 2.4, 2.8 + Math.random() * 2.2, (Math.random() - 0.5) * 2.4))
    const rot = new V((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12)
    this.pieces.push({ root, vel, rot, ttl: 11, trailTimer: 0, bounces: 0, radius })
  }

  /**
   * Ground or wall blood splatter / expanding pool that darkens as it clots!
   */
  addPool(pos: Vec, targetScale = 1.15, normal?: Vec) {
    if (this.pools.length >= 44) {
      const old = this.pools.shift()!
      this.scene.remove(old.mesh)
      old.mat.dispose()
    }
    const mat = new T.MeshBasicMaterial({
      map: poolTexture,
      color: BLOOD_FRESH,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
    const m = mesh(this.scene, this.poolGeo, mat, pos.x, pos.y, pos.z)
    m.castShadow = m.receiveShadow = false
    if (normal && Math.abs(normal.y) < 0.7) {
      m.position.addScaledVector(normal, 0.025)
      m.lookAt(m.position.clone().add(normal))
      m.rotateZ(Math.random() * Math.PI * 2)
    } else {
      m.position.y = 0.019 + this.pools.length * 0.0002
      m.rotation.x = -Math.PI / 2
      m.rotation.z = Math.random() * Math.PI * 2
    }
    m.scale.setScalar(0.18)
    this.pools.push({ mesh: m, age: 0, targetScale, maxAge: 18, mat })
  }

  /**
   * Attach a visible entry wound / instant-clot patch directly onto a bot's body mesh!
   */
  attachWound(parent: T.Object3D, localPos: Vec, localNormal: Vec, scale = 1) {
    const mat = new T.MeshBasicMaterial({
      map: woundTexture,
      color: 0xff2228,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
    const m = new T.Mesh(this.woundGeo, mat)
    m.position.copy(localPos).addScaledVector(localNormal, 0.016)
    m.lookAt(m.position.clone().add(localNormal))
    m.rotateZ(Math.random() * Math.PI * 2)
    m.scale.setScalar(scale)
    parent.add(m)
    this.wounds.push({ mesh: m, age: 0, mat })
    if (this.wounds.length > 48) {
      const old = this.wounds.shift()!
      old.mesh.removeFromParent()
      old.mat.dispose()
    }
    return m
  }

  clearWoundsFor(root: T.Object3D) {
    this.wounds = this.wounds.filter((w) => {
      let cur: T.Object3D | null = w.mesh.parent
      while (cur) {
        if (cur === root) {
          w.mesh.removeFromParent()
          w.mat.dispose()
          return false
        }
        cur = cur.parent
      }
      return true
    })
  }

  private disposePiece(p: SeveredPiece) {
    this.scene.remove(p.root)
    p.root.traverse((o) => {
      if (o instanceof T.Mesh && o.geometry !== this.cubeGeo && o.geometry !== this.chunkGeo) {
        o.geometry.dispose()
      }
    })
  }

  update(dt: number) {
    if (dt <= 0) return

    for (const d of this.drops) {
      if (d.ttl <= 0) continue
      d.ttl -= dt
      if (d.ttl <= 0) {
        d.obj.visible = false
        continue
      }
      d.obj.position.addScaledVector(d.vel, dt)
      d.vel.y -= d.gravity * dt
      if (d.obj.position.y <= 0.025) {
        d.obj.position.y = 0.025
        d.vel.setScalar(0)
        d.ttl = Math.min(d.ttl, 0.1)
      } else if (d.vel.lengthSq() > 0.01) {
        d.obj.lookAt(d.obj.position.clone().add(d.vel))
      }
    }

    for (const g of this.gibs) {
      if (g.ttl <= 0) continue
      g.ttl -= dt
      if (g.ttl <= 0) {
        g.obj.visible = false
        continue
      }
      if (g.bounces < 4) {
        g.obj.position.addScaledVector(g.vel, dt)
        g.vel.y -= 17 * dt
        g.obj.rotation.x += g.rot.x * dt
        g.obj.rotation.y += g.rot.y * dt
        g.obj.rotation.z += g.rot.z * dt
        if (g.obj.position.y <= 0.04) {
          g.obj.position.y = 0.04
          g.vel.y = Math.abs(g.vel.y) * 0.34
          g.vel.x *= 0.56
          g.vel.z *= 0.56
          g.rot.multiplyScalar(0.5)
          g.bounces++
          if (g.bounces === 1 && g.isMeat) {
            this.addPool(new V(g.obj.position.x, 0.02, g.obj.position.z), 0.32 + Math.random() * 0.24)
          }
        }
      }
      if (g.ttl < 0.7) g.obj.scale.multiplyScalar(Math.max(0.01, 1 - dt * 1.4))
    }

    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const p = this.pieces[i]
      p.ttl -= dt
      if (p.ttl <= 0) {
        this.disposePiece(p)
        this.pieces.splice(i, 1)
        continue
      }
      if (p.bounces < 5) {
        p.root.position.addScaledVector(p.vel, dt)
        p.vel.y -= 18 * dt
        p.root.rotation.x += p.rot.x * dt
        p.root.rotation.y += p.rot.y * dt
        p.root.rotation.z += p.rot.z * dt
        p.trailTimer -= dt
        if (p.trailTimer <= 0 && p.bounces < 2) {
          p.trailTimer = 0.032
          const drip = p.vel
            .clone()
            .multiplyScalar(0.25)
            .add(new V((Math.random() - 0.5) * 1.4, 0.5, (Math.random() - 0.5) * 1.4))
          this.spawnDrop(p.root.position, drip, BLOOD_FRESH, 0.38, 0.022)
        }
        if (p.root.position.y <= p.radius) {
          p.root.position.y = p.radius
          p.vel.y = Math.abs(p.vel.y) * 0.32
          p.vel.x *= 0.52
          p.vel.z *= 0.52
          p.rot.multiplyScalar(0.45)
          p.bounces++
          if (p.bounces === 1) {
            this.addPool(new V(p.root.position.x, 0.02, p.root.position.z), 0.75)
          }
        }
      }
    }

    for (let i = this.pools.length - 1; i >= 0; i--) {
      const p = this.pools[i]
      p.age += dt
      if (p.age >= p.maxAge) {
        this.scene.remove(p.mesh)
        p.mat.dispose()
        this.pools.splice(i, 1)
        continue
      }
      // Expand rapidly on impact, then darken into clotted crimson!
      const grow = Math.min(1, p.age * 2.4)
      p.mesh.scale.setScalar(0.18 + (p.targetScale - 0.18) * (1 - (1 - grow) ** 3))
      const clotT = Math.min(1, p.age / 1.4)
      p.mat.color.copy(freshCol).lerp(clotCol, clotT)
      if (p.age > p.maxAge - 2) p.mat.opacity = 0.9 * ((p.maxAge - p.age) / 2)
    }

    // On-body wounds rapidly shift from bright crimson to dark clotted scab (instant clotting!)
    for (const w of this.wounds) {
      w.age += dt
      const clotT = Math.min(1, w.age / 0.55)
      w.mat.color.copy(freshCol).lerp(clotCol, clotT)
    }
  }

  clear() {
    for (const d of this.drops) {
      d.ttl = 0
      d.obj.visible = false
    }
    for (const g of this.gibs) {
      g.ttl = 0
      g.obj.visible = false
    }
    for (const p of this.pieces) this.disposePiece(p)
    this.pieces = []
    for (const p of this.pools) {
      this.scene.remove(p.mesh)
      p.mat.dispose()
    }
    this.pools = []
    for (const w of this.wounds) {
      w.mesh.removeFromParent()
      w.mat.dispose()
    }
    this.wounds = []
  }
}
