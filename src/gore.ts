import * as T from 'three'
import { V, type Vec, bake, box, cylinder, mesh, texture } from './art'
import { soldierPalette, type SoldierRole } from './soldier'

const BLOOD_FRESH = 0xd6141a
const BLOOD_DARK = 0x5c080c
const BLOOD_CLOT = 0x2f0508
const EMBER_HOT = 0xff8a24
const EMBER_BRIGHT = 0xffe06e
const CHAR_DARK = 0x1a1513
const BONE = 0xe8e0cf
const ARMOR_OLIVE = 0x525849
const ARMOR_TAN = 0x8f7c5e
const ARC_CYAN = 0x4df4ff

const MAX_DROPS = 260
const MAX_GIBS = 48
const _dummy = new T.Object3D()
const _color = new T.Color()
const _target = new V()
const _poolPos = new V()
const _spurtPos = new V()
const _spurtDir = new V()
const _spurtQuat = new T.Quaternion()

type LimbTemplateKey = 'head' | 'armR' | 'armL' | 'leg'

type ArterialSpurt = {
  target: T.Object3D
  localDir: Vec
  ttl: number
  maxTtl: number
  timer: number
  intensity: number
  electric: boolean
  thermal: boolean
}

type Drop = {
  pos: Vec
  vel: Vec
  scale: Vec
  quat: T.Quaternion
  ttl: number
  max: number
  gravity: number
  clot: boolean
  electric: boolean
  grounded: boolean
}

type Gib = {
  pos: Vec
  vel: Vec
  rot: Vec
  euler: T.Euler
  scale: Vec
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
  bleeds: boolean
  thermal?: boolean
}

type BloodPool = {
  mesh: T.Mesh
  age: number
  targetScale: number
  maxAge: number
  mat: T.MeshStandardMaterial
  thermal?: boolean
}

type BodyWound = {
  mesh: T.Mesh
  age: number
  mat: T.MeshStandardMaterial
  thermal?: boolean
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
const emberCol = new T.Color(EMBER_HOT)
const charCol = new T.Color(CHAR_DARK)

/**
 * Soldier-of-Fortune style gore, dismemberment debris, arterial blood trails, and instant-clot seals.
 * Everything updates with `worldDt` so Bullet Time turns sprays, gibs, and flying limbs into slow-motion spectacle.
 */
export class GoreSystem {
  private drops: Drop[] = []
  private dropCount = 0
  private gibs: Gib[] = []
  private gibCount = 0
  private pieces: SeveredPiece[] = []
  private pools: BloodPool[] = []
  private wounds: BodyWound[] = []
  private spurts: ArterialSpurt[] = []
  private cubeGeo = new T.BoxGeometry(1, 1, 1)
  private chunkGeo = new T.DodecahedronGeometry(0.055, 0)
  private poolGeo = new T.PlaneGeometry(1, 1)
  private woundGeo = new T.PlaneGeometry(0.16, 0.16)
  private dropMesh: T.InstancedMesh
  private gibMesh: T.InstancedMesh
  private mats = new Map<number, T.MeshStandardMaterial>()
  private limbTemplates = new Map<string, T.Group>()

  constructor(private scene: T.Scene) {
    this.dropMesh = new T.InstancedMesh(this.cubeGeo, new T.MeshBasicMaterial({ color: 0xffffff }), MAX_DROPS)
    this.dropMesh.castShadow = this.dropMesh.receiveShadow = false
    this.dropMesh.frustumCulled = false
    this.dropMesh.count = 0
    this.dropMesh.visible = false
    this.dropMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_DROPS * 3), 3)

    this.gibMesh = new T.InstancedMesh(
      this.chunkGeo,
      new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.06, envMapIntensity: 1.0 }),
      MAX_GIBS,
    )
    this.gibMesh.castShadow = true
    this.gibMesh.receiveShadow = false
    this.gibMesh.frustumCulled = false
    this.gibMesh.count = 0
    this.gibMesh.visible = false
    this.gibMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_GIBS * 3), 3)

    scene.add(this.dropMesh, this.gibMesh)
  }

  private lambert(color: number) {
    let m = this.mats.get(color)
    if (!m) {
      const wet = color === BLOOD_DARK || color === BLOOD_FRESH
      m = new T.MeshStandardMaterial({
        color,
        roughness: wet ? 0.22 : 0.78,
        metalness: 0.04,
        envMapIntensity: wet ? 1.2 : 0.8,
      })
      this.mats.set(color, m)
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
    let idx: number
    if (this.dropCount < MAX_DROPS) {
      idx = this.dropCount++
      if (idx === this.drops.length) {
        this.drops.push({
          pos: new V(),
          vel: new V(),
          scale: new V(1, 1, 1),
          quat: new T.Quaternion(),
          ttl: 0,
          max: 0,
          gravity: 15,
          clot: true,
          electric: false,
          grounded: false,
        })
      }
    } else {
      idx = 0
      let minTtl = this.drops[0].ttl
      for (let i = 1; i < MAX_DROPS; i++) {
        if (this.drops[i].ttl < minTtl) {
          minTtl = this.drops[i].ttl
          idx = i
        }
      }
    }
    const d = this.drops[idx]
    d.ttl = d.max = ttl
    d.pos.copy(pos)
    d.vel.copy(vel)
    d.gravity = electric ? 6 : 15
    d.clot = clot
    d.electric = electric
    d.grounded = false
    d.scale.set(size, size, size * 3.4)
    _target.copy(pos).add(vel)
    _dummy.position.copy(pos)
    _dummy.scale.copy(d.scale)
    _dummy.lookAt(_target)
    _dummy.updateMatrix()
    d.quat.copy(_dummy.quaternion)
    this.dropMesh.setMatrixAt(idx, _dummy.matrix)
    _color.setHex(color)
    this.dropMesh.setColorAt(idx, _color)
    this.dropMesh.instanceMatrix.needsUpdate = true
    this.dropMesh.instanceColor!.needsUpdate = true
    this.dropMesh.count = this.dropCount
    this.dropMesh.visible = true
  }

  private spawnGib(pos: Vec, vel: Vec, color: number, scale: number, isMeat: boolean) {
    let idx: number
    if (this.gibCount < MAX_GIBS) {
      idx = this.gibCount++
      if (idx === this.gibs.length) {
        this.gibs.push({
          pos: new V(),
          vel: new V(),
          rot: new V(),
          euler: new T.Euler(),
          scale: new V(1, 1, 1),
          ttl: 0,
          bounces: 0,
          color: 0,
          isMeat: false,
        })
      }
    } else {
      idx = 0
      let minTtl = this.gibs[0].ttl
      for (let i = 1; i < MAX_GIBS; i++) {
        if (this.gibs[i].ttl < minTtl) {
          minTtl = this.gibs[i].ttl
          idx = i
        }
      }
    }
    const g = this.gibs[idx]
    g.ttl = 7.5 + Math.random() * 4
    g.bounces = 0
    g.color = color
    g.isMeat = isMeat
    g.pos.copy(pos)
    g.vel.copy(vel)
    g.rot.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14)
    g.euler.set(0, 0, 0)
    g.scale.set(scale * (0.7 + Math.random() * 0.7), scale * (0.6 + Math.random() * 0.7), scale)
    _dummy.position.copy(g.pos)
    _dummy.rotation.copy(g.euler)
    _dummy.scale.copy(g.scale)
    _dummy.updateMatrix()
    this.gibMesh.setMatrixAt(idx, _dummy.matrix)
    _color.setHex(color)
    this.gibMesh.setColorAt(idx, _color)
    this.gibMesh.instanceMatrix.needsUpdate = true
    this.gibMesh.instanceColor!.needsUpdate = true
    this.gibMesh.count = this.gibCount
    this.gibMesh.visible = true
  }

  /**
   * High-velocity directional blood spray + optional flesh/bone/armor chunks (`gibScale` controls chunkiness).
   */
  spray(pos: Vec, dir: Vec, intensity: number, lethal: boolean, electric = false, gibScale = 1) {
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

    // Fleshy chunks, bone splinters & shattered armor plates (suppressed/restrained for light non-dismembering rounds)
    const gibCount = gibScale <= 0 ? 0 : Math.min(14, Math.round((lethal ? 8 : 3) * intensity * gibScale))
    for (let i = 0; i < gibCount; i++) {
      const vel = baseDir
        .clone()
        .add(new V((Math.random() - 0.5) * 1.1, 0.2 + Math.random() * 0.8, (Math.random() - 0.5) * 1.1))
        .normalize()
        .multiplyScalar(2.6 + Math.random() * 5.8)
      vel.y += 2.2
      const pick = i % 4
      const color = pick === 0 ? ARMOR_OLIVE : pick === 1 ? BONE : pick === 2 ? BLOOD_DARK : BLOOD_FRESH
      this.spawnGib(
        pos,
        vel,
        color,
        (lethal ? 1.05 : 0.72) * (0.65 + Math.random() * 0.55) * Math.min(1.15, 0.6 + gibScale * 0.45),
        pick >= 2,
      )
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
   * High-energy thermal plasma/lightsaber cauterized burst — molten orange embers & dark vapor instead of blood!
   */
  thermalSpray(pos: Vec, dir: Vec, intensity: number, lethal: boolean, slagScale = 1) {
    const n = Math.min(44, Math.max(8, Math.round((lethal ? 24 : 12) * intensity)))
    const baseDir = dir.clone().normalize()
    for (let i = 0; i < n; i++) {
      const spread = lethal ? 0.95 : 0.7
      const vel = baseDir
        .clone()
        .add(
          new V(
            (Math.random() - 0.5) * spread,
            (Math.random() - 0.15) * spread,
            (Math.random() - 0.5) * spread,
          ),
        )
        .normalize()
        .multiplyScalar((lethal ? 4.8 : 3.2) + Math.random() * 5.2)
      vel.y += 1.6 + Math.random() * 2.1
      const isSmoke = i % 4 === 0
      const col = isSmoke ? CHAR_DARK : i % 3 === 0 ? EMBER_BRIGHT : EMBER_HOT
      const size = isSmoke ? 0.032 : 0.017 + Math.random() * 0.016
      this.spawnDrop(pos, vel, col, (lethal ? 0.45 : 0.28) + Math.random() * 0.3, size, false, true)
    }

    const slagCount = slagScale <= 0 ? 0 : Math.min(10, Math.round((lethal ? 6 : 2) * intensity * slagScale))
    for (let i = 0; i < slagCount; i++) {
      const vel = baseDir
        .clone()
        .add(new V((Math.random() - 0.5) * 1.1, 0.3 + Math.random() * 0.7, (Math.random() - 0.5) * 1.1))
        .normalize()
        .multiplyScalar(2.4 + Math.random() * 4.5)
      vel.y += 2.0
      const color = i % 3 === 0 ? EMBER_HOT : CHAR_DARK
      this.spawnGib(pos, vel, color, (lethal ? 0.95 : 0.68) * (0.7 + Math.random() * 0.5), false)
    }
  }

  /**
   * Head-pop / decapitation fountain & skull/helmet burst.
   */
  headPop(neckPos: Vec, dir: Vec, intensity: number, electric = false, thermal = false) {
    if (thermal) {
      this.thermalSpray(neckPos, dir, intensity * 1.6, true)
      for (let i = 0; i < Math.min(10, Math.round(6 * intensity)); i++) {
        const vel = dir
          .clone()
          .normalize()
          .multiplyScalar(3.2 + Math.random() * 3.8)
          .add(new V((Math.random() - 0.5) * 3.5, 2.2 + Math.random() * 3, (Math.random() - 0.5) * 3.5))
        this.spawnGib(neckPos, vel, i % 2 === 0 ? EMBER_HOT : CHAR_DARK, 1.2, false)
      }
      return
    }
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
      const col = i % 3 === 0 ? ARMOR_OLIVE : i % 2 === 0 ? ARMOR_TAN : BONE
      this.spawnGib(neckPos, vel, col, 1.35, false)
    }
  }

  private getLimbTemplate(
    kind: 'armR' | 'armL' | 'legR' | 'legL' | 'head',
    role: SoldierRole = 'rifleman',
    thermal = false,
  ) {
    const key: LimbTemplateKey = kind === 'legR' || kind === 'legL' ? 'leg' : kind
    const cacheKey = thermal ? `${role}:${key}:char` : `${role}:${key}`
    let tpl = this.limbTemplates.get(cacheKey)
    if (tpl) return tpl

    tpl = new T.Group()
    const pal = soldierPalette(role, 0)
    const meatMat = this.lambert(thermal ? CHAR_DARK : BLOOD_DARK)
    const boneMat = this.lambert(thermal ? EMBER_HOT : BONE)
    const shirtMat = this.lambert(thermal ? CHAR_DARK : pal.shirt)
    const pantsMat = this.lambert(thermal ? CHAR_DARK : pal.pants)
    const helmetMat = this.lambert(pal.helmet)
    const skinMat = this.lambert(thermal ? CHAR_DARK : role === 'heavy' ? 0x23282e : pal.skin)
    const bootMat = this.lambert(0x23201d)
    const gloveMat = this.lambert(0x26282a)

    if (key === 'head') {
      box(tpl, skinMat, 0, 0.04, 0, 0.23, 0.22, 0.24, 0.045)
      box(tpl, helmetMat, 0, 0.12, -0.01, 0.27, 0.14, 0.28, 0.045)
      cylinder(tpl, meatMat, 0, -0.1, 0, 0.085, 0.05, 8)
      cylinder(tpl, boneMat, 0, -0.13, 0, 0.032, 0.06, 6)
    } else if (key === 'armR' || key === 'armL') {
      // Exposed severed shoulder flesh + humerus bone + class-matched tactical sleeve & glove
      cylinder(tpl, meatMat, 0, 0.14, 0, 0.075, 0.06, 8)
      cylinder(tpl, boneMat, 0, 0.19, 0, 0.028, 0.07, 6)
      box(tpl, shirtMat, 0, 0.04, 0, 0.15, 0.26, 0.155, 0.03)
      box(tpl, role === 'recon' ? skinMat : shirtMat, 0, -0.16, 0.09, 0.125, 0.14, 0.26, 0.028)
      box(tpl, gloveMat, 0, -0.2, 0.24, 0.11, 0.11, 0.12, 0.024)
    } else {
      cylinder(tpl, meatMat, 0, 0.32, 0, 0.095, 0.06, 8)
      cylinder(tpl, boneMat, 0, 0.37, 0, 0.036, 0.08, 6)
      box(tpl, pantsMat, 0, 0.06, 0, 0.175, 0.52, 0.185, 0.036)
      box(tpl, this.lambert(pal.pad), 0, -0.16, 0.075, 0.13, 0.12, 0.055, 0.02)
      box(tpl, bootMat, 0, -0.34, 0.06, 0.16, 0.14, 0.29, 0.025)
    }

    bake(tpl)
    this.limbTemplates.set(cacheKey, tpl)
    return tpl
  }

  /**
   * Spawn a physics-driven severed limb or decapitated head that spins and sprays blood (or glowing cauterized embers!) as it tumbles.
   */
  spawnSeveredLimb(
    kind: 'armR' | 'armL' | 'legR' | 'legL' | 'head',
    worldPos: Vec,
    impulseDir: Vec,
    power: number,
    role: SoldierRole = 'rifleman',
    thermal = false,
  ) {
    const radius = kind === 'head' ? 0.18 : kind === 'armR' || kind === 'armL' ? 0.13 : 0.15
    const root = this.getLimbTemplate(kind, role, thermal).clone(true)
    root.position.copy(worldPos)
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
    this.pieces.push({
      root,
      vel,
      rot,
      ttl: 11,
      trailTimer: 0,
      bounces: 0,
      radius,
      bleeds: !thermal,
      thermal,
    })
  }

  /**
   * Spawn detached tactical equipment (popped helmet/cap/boonie or dropped rifle) with world-time physics.
   * Shares immutable baked geometries and cleans up on `clear()`, keeping scene.children strictly bounded.
   */
  spawnEquipmentDebris(source: T.Object3D, vel: Vec, rot: Vec, radius = 0.09, ttl = 7.5) {
    source.updateWorldMatrix(true, false)
    const root = new T.Group()
    const clone = source.clone(true)
    clone.visible = true
    const pos = new V()
    const quat = new T.Quaternion()
    const scale = new V()
    source.matrixWorld.decompose(pos, quat, scale)
    root.position.copy(pos)
    root.quaternion.copy(quat)
    root.scale.copy(scale)
    clone.position.set(0, 0, 0)
    clone.quaternion.identity()
    clone.scale.set(1, 1, 1)
    root.add(clone)
    this.scene.add(root)

    if (this.pieces.length >= 18) {
      const oldest = this.pieces.shift()!
      this.disposePiece(oldest)
    }
    this.pieces.push({
      root,
      vel: vel.clone(),
      rot: rot.clone(),
      ttl,
      trailTimer: 0,
      bounces: 0,
      radius,
      bleeds: false,
    })
  }

  /**
   * Ground or wall blood splatter / expanding pool (or blackened thermal scorch mark when `thermal` is true!).
   */
  addPool(pos: Vec, targetScale = 1.15, normal?: Vec, thermal = false) {
    if (this.pools.length >= 44) {
      const old = this.pools.shift()!
      this.scene.remove(old.mesh)
      old.mat.dispose()
    }
    const mat = new T.MeshStandardMaterial({
      map: poolTexture,
      color: thermal ? EMBER_HOT : BLOOD_FRESH,
      emissive: thermal ? EMBER_HOT : 0x000000,
      emissiveIntensity: thermal ? 1.4 : 0,
      roughness: thermal ? 0.85 : 0.14,
      metalness: 0.05,
      envMapIntensity: thermal ? 0.5 : 1.35,
      transparent: true,
      opacity: thermal ? 0.88 : 0.92,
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
      m.position.y = Math.max(0.019, pos.y) + this.pools.length * 0.0002
      m.rotation.x = -Math.PI / 2
      m.rotation.z = Math.random() * Math.PI * 2
    }
    m.scale.setScalar(0.18)
    this.pools.push({ mesh: m, age: 0, targetScale, maxAge: 18, mat, thermal })
  }

  /**
   * Attach a visible entry wound / instant-clot patch (or glowing cauterized scorch wound when `thermal` is true!) onto a body mesh.
   */
  attachWound(parent: T.Object3D, localPos: Vec, localNormal: Vec, scale = 1, thermal = false) {
    const mat = new T.MeshStandardMaterial({
      map: woundTexture,
      color: thermal ? EMBER_HOT : 0xff2228,
      emissive: thermal ? EMBER_HOT : 0x000000,
      emissiveIntensity: thermal ? 1.6 : 0,
      roughness: thermal ? 0.82 : 0.2,
      metalness: 0.04,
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
    this.wounds.push({ mesh: m, age: 0, mat, thermal })
    if (this.wounds.length > 48) {
      const old = this.wounds.shift()!
      old.mesh.removeFromParent()
      old.mat.dispose()
    }
    return m
  }

  /**
   * Attach a short pulsing arterial spurt (or seared thermal ember wisp!) directly to a live stump.
   */
  addArterialSpurt(
    target: T.Object3D,
    localDir: Vec,
    duration = 0.55,
    intensity = 1,
    electric = false,
    thermal = false,
  ) {
    if (this.spurts.length >= 12) this.spurts.shift()
    this.spurts.push({
      target,
      localDir: localDir.clone().normalize(),
      ttl: duration,
      maxTtl: duration,
      timer: 0,
      intensity,
      electric,
      thermal,
    })
  }

  clearWoundsFor(root: T.Object3D) {
    const belongsToRoot = (obj: T.Object3D | null) => {
      let cur = obj
      while (cur) {
        if (cur === root) return true
        cur = cur.parent
      }
      return false
    }
    this.wounds = this.wounds.filter((w) => {
      if (belongsToRoot(w.mesh.parent)) {
        w.mesh.removeFromParent()
        w.mat.dispose()
        return false
      }
      return true
    })
    this.spurts = this.spurts.filter((s) => !belongsToRoot(s.target))
  }

  private disposePiece(p: SeveredPiece) {
    // Limb meshes share immutable cached template geometries, so only detach from the scene.
    this.scene.remove(p.root)
  }

  update(dt: number) {
    if (dt <= 0) return

    if (this.dropCount) {
      let matDirty = false
      let colDirty = false
      const matArr = this.dropMesh.instanceMatrix.array as Float32Array
      const colArr = this.dropMesh.instanceColor!.array as Float32Array
      let i = 0
      while (i < this.dropCount) {
        const d = this.drops[i]
        d.ttl -= dt
        if (d.ttl <= 0) {
          const last = --this.dropCount
          if (i !== last) {
            this.drops[i] = this.drops[last]
            this.drops[last] = d
            matArr.copyWithin(i * 16, last * 16, last * 16 + 16)
            colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
            matDirty = colDirty = true
          }
          continue
        }
        if (!d.grounded) {
          d.pos.addScaledVector(d.vel, dt)
          d.vel.y -= d.gravity * dt
          if (d.pos.y <= 0.025) {
            d.pos.y = 0.025
            d.vel.setScalar(0)
            d.ttl = Math.min(d.ttl, 0.1)
            d.grounded = true
          } else if (d.vel.lengthSq() > 0.01) {
            _target.copy(d.pos).add(d.vel)
            _dummy.position.copy(d.pos)
            _dummy.scale.copy(d.scale)
            _dummy.lookAt(_target)
            d.quat.copy(_dummy.quaternion)
          }
          _dummy.position.copy(d.pos)
          _dummy.quaternion.copy(d.quat)
          _dummy.scale.copy(d.scale)
          _dummy.updateMatrix()
          this.dropMesh.setMatrixAt(i, _dummy.matrix)
          matDirty = true
        }
        i++
      }
      this.dropMesh.count = this.dropCount
      this.dropMesh.visible = this.dropCount > 0
      if (matDirty) this.dropMesh.instanceMatrix.needsUpdate = true
      if (colDirty) this.dropMesh.instanceColor!.needsUpdate = true
    }

    if (this.gibCount) {
      let matDirty = false
      let colDirty = false
      const matArr = this.gibMesh.instanceMatrix.array as Float32Array
      const colArr = this.gibMesh.instanceColor!.array as Float32Array
      let i = 0
      while (i < this.gibCount) {
        const g = this.gibs[i]
        g.ttl -= dt
        if (g.ttl <= 0) {
          const last = --this.gibCount
          if (i !== last) {
            this.gibs[i] = this.gibs[last]
            this.gibs[last] = g
            matArr.copyWithin(i * 16, last * 16, last * 16 + 16)
            colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
            matDirty = colDirty = true
          }
          continue
        }
        let moved = false
        if (g.bounces < 4) {
          g.pos.addScaledVector(g.vel, dt)
          g.vel.y -= 17 * dt
          g.euler.x += g.rot.x * dt
          g.euler.y += g.rot.y * dt
          g.euler.z += g.rot.z * dt
          if (g.pos.y <= 0.04) {
            g.pos.y = 0.04
            g.vel.y = Math.abs(g.vel.y) * 0.34
            g.vel.x *= 0.56
            g.vel.z *= 0.56
            g.rot.multiplyScalar(0.5)
            g.bounces++
            if (g.bounces === 1 && g.isMeat) {
              this.addPool(_poolPos.set(g.pos.x, 0.02, g.pos.z), 0.32 + Math.random() * 0.24)
            }
          }
          moved = true
        }
        if (g.ttl < 0.7) {
          g.scale.multiplyScalar(Math.max(0.01, 1 - dt * 1.4))
          moved = true
        }
        if (moved) {
          _dummy.position.copy(g.pos)
          _dummy.rotation.copy(g.euler)
          _dummy.scale.copy(g.scale)
          _dummy.updateMatrix()
          this.gibMesh.setMatrixAt(i, _dummy.matrix)
          matDirty = true
        }
        i++
      }
      this.gibMesh.count = this.gibCount
      this.gibMesh.visible = this.gibCount > 0
      if (matDirty) this.gibMesh.instanceMatrix.needsUpdate = true
      if (colDirty) this.gibMesh.instanceColor!.needsUpdate = true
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
        if (p.bleeds || p.thermal) {
          p.trailTimer -= dt
          if (p.trailTimer <= 0 && p.bounces < 2) {
            p.trailTimer = p.thermal ? 0.045 : 0.032
            const drip = p.vel
              .clone()
              .multiplyScalar(0.25)
              .add(new V((Math.random() - 0.5) * 1.4, p.thermal ? 0.9 : 0.5, (Math.random() - 0.5) * 1.4))
            this.spawnDrop(
              p.root.position,
              drip,
              p.thermal ? EMBER_HOT : BLOOD_FRESH,
              0.38,
              0.022,
              !p.thermal,
              !!p.thermal,
            )
          }
        }
        if (p.root.position.y <= p.radius) {
          p.root.position.y = p.radius
          p.vel.y = Math.abs(p.vel.y) * 0.32
          p.vel.x *= 0.52
          p.vel.z *= 0.52
          p.rot.multiplyScalar(0.45)
          p.bounces++
          if (p.bleeds && p.bounces === 1) {
            this.addPool(new V(p.root.position.x, 0.02, p.root.position.z), 0.75)
          } else if (p.thermal && p.bounces === 1) {
            this.addPool(new V(p.root.position.x, 0.02, p.root.position.z), 0.52, undefined, true)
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
      // Expand rapidly on impact, then darken & dry from glossy wet crimson into matte clotted blood (or cool ember to char!)
      const grow = Math.min(1, p.age * 2.4)
      p.mesh.scale.setScalar(0.18 + (p.targetScale - 0.18) * (1 - (1 - grow) ** 3))
      const clotT = Math.min(1, p.age / (p.thermal ? 0.9 : 1.4))
      p.mat.color.copy(p.thermal ? emberCol : freshCol).lerp(p.thermal ? charCol : clotCol, clotT)
      if (p.thermal) p.mat.emissiveIntensity = Math.max(0, 1.4 * (1 - clotT))
      else p.mat.roughness = 0.14 + clotT * 0.64
      if (p.age > p.maxAge - 2) p.mat.opacity = 0.92 * ((p.maxAge - p.age) / 2)
    }

    // On-body wounds shift from wet fresh blood to matte clot (or glowing molten ember to charred black carbon!)
    for (const w of this.wounds) {
      w.age += dt
      const t = Math.min(1, w.age / (w.thermal ? 1.35 : 0.55))
      w.mat.color.copy(w.thermal ? emberCol : freshCol).lerp(w.thermal ? charCol : clotCol, t)
      if (w.thermal) w.mat.emissiveIntensity = Math.max(0, 1.6 * (1 - t))
      else w.mat.roughness = 0.2 + t * 0.62
    }

    // Pulsing arterial stump jets (or rising thermal ember wisps on seared phaser/saber cuts)
    for (let i = this.spurts.length - 1; i >= 0; i--) {
      const s = this.spurts[i]
      s.ttl -= dt
      if (s.ttl <= 0 || !s.target.visible) {
        this.spurts.splice(i, 1)
        continue
      }
      s.timer -= dt
      if (s.timer <= 0) {
        s.timer = s.thermal ? 0.055 : 0.042
        const pressure = Math.max(0.25, s.ttl / s.maxTtl)
        s.target.updateWorldMatrix(true, false)
        s.target.getWorldPosition(_spurtPos)
        s.target.getWorldQuaternion(_spurtQuat)
        _spurtDir.copy(s.localDir).applyQuaternion(_spurtQuat).normalize()
        const count = Math.max(1, Math.round((s.thermal ? 2.2 : 3) * s.intensity * pressure))
        for (let k = 0; k < count; k++) {
          const vel = _spurtDir
            .clone()
            .add(
              new V(
                (Math.random() - 0.5) * 0.42,
                (s.thermal ? 0.65 : 0.28) + Math.random() * 0.35,
                (Math.random() - 0.5) * 0.42,
              ),
            )
            .normalize()
            .multiplyScalar((s.thermal ? 1.6 : 2.4 + Math.random() * 2.8) * pressure)
          const isSpark = s.thermal || (s.electric && k === 0 && Math.random() < 0.45)
          const col = s.thermal
            ? k % 2 === 0
              ? EMBER_HOT
              : CHAR_DARK
            : isSpark
              ? ARC_CYAN
              : pressure < 0.4
                ? BLOOD_CLOT
                : k % 2
                  ? BLOOD_DARK
                  : BLOOD_FRESH
          this.spawnDrop(
            _spurtPos,
            vel,
            col,
            (s.thermal ? 0.42 : 0.28) + Math.random() * 0.2,
            0.018 + pressure * 0.012,
            !isSpark,
            isSpark,
          )
        }
      }
    }
  }

  clear() {
    this.dropCount = 0
    this.dropMesh.count = 0
    this.dropMesh.visible = false
    this.gibCount = 0
    this.gibMesh.count = 0
    this.gibMesh.visible = false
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
    this.spurts = []
  }
}
