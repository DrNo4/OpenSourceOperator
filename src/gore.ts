import * as T from 'three'
import { V, type Vec, bake, box, cylinder, mesh, texture } from './art'
import { soldierPalette, type SoldierRole } from './soldier'
import { getWoundTextureSet, type WoundCoolingSpec, type WoundKind } from './impacts'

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
const ARC_WHITE = 0xdcfbff

const MAX_DROPS = 320
const MAX_GIBS = 56
const MAX_WOUNDS = 72

const _dummy = new T.Object3D()
const _color = new T.Color()
const _colorA = new T.Color()
const _colorB = new T.Color()
const _target = new V()
const _poolPos = new V()
const _spurtPos = new V()
const _spurtDir = new V()
const _spurtQuat = new T.Quaternion()
const _upRef = new V()
const _basisX = new V()
const _basisY = new V()
const _basisZ = new V()
const _rotMat = new T.Matrix4()
const _invGroup = new T.Matrix4()
const _localPos = new V()
const _localNorm = new V()
const _localTan = new V()

type LimbTemplateKey = 'head' | 'armR' | 'armL' | 'leg'

export type SprayStyle =
  'ballistic' | 'pinhole' | 'heavy' | 'shotgun' | 'railgun' | 'blade' | 'blunt' | 'arc' | 'shrapnel'

export type DetailedWoundSpec = {
  kind: WoundKind
  localPos: Vec
  localNormal: Vec
  scale?: number
  localTangent?: Vec | null
  exitKind?: WoundKind
  exitPos?: Vec | null
  exitNormal?: Vec | null
  exitScale?: number
  extraPellets?: { localPos: Vec; localNormal: Vec }[]
}

type ArterialSpurt = {
  target: T.Object3D
  localDir: Vec
  ttl: number
  maxTtl: number
  timer: number
  intensity: number
  electric: boolean
  thermal: boolean
  railgun?: boolean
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
  ownedMats?: T.Material[]
  ownedGeos?: T.BufferGeometry[]
}

type BloodPool = {
  mesh: T.Mesh
  age: number
  targetScale: number
  maxAge: number
  mat: T.MeshStandardMaterial
  thermal?: boolean
  electric?: boolean
}

type WoundMatTrack = {
  kind: WoundKind
  mat: T.MeshStandardMaterial
  cooling: WoundCoolingSpec
  meshes: T.Mesh[]
  owned: boolean
  done: boolean
}

type BodyWound = {
  group: T.Group
  age: number
  seed: number
  tracks: WoundMatTrack[]
}

type ThermalStumpTrack = {
  mesh: T.Mesh
  mat: T.MeshStandardMaterial
  age: number
  duration: number
  mode: 'thermal' | 'railgun'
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

const freshCol = new T.Color(BLOOD_FRESH)
const clotCol = new T.Color(BLOOD_CLOT)
const emberCol = new T.Color(EMBER_HOT)
const charCol = new T.Color(CHAR_DARK)
const arcCol = new T.Color(ARC_CYAN)

/**
 * Orient a planar wound quad with Z = normal and X aligned either to an explicit slash tangent
 * (for directional blades/lightsabers) or with Y pointing upward along local gravity (for downward blood drips).
 */
function buildWoundQuaternion(normal: Vec, outQuat: T.Quaternion, tangent?: Vec | null, randomSpin = false) {
  _basisZ.copy(normal)
  if (_basisZ.lengthSq() < 1e-6) _basisZ.set(0, 0, 1)
  else _basisZ.normalize()

  if (tangent && tangent.lengthSq() > 1e-6) {
    // Project slash tangent onto the surface plane
    _basisX.copy(tangent).addScaledVector(_basisZ, -tangent.dot(_basisZ))
    if (_basisX.lengthSq() < 1e-5) {
      _upRef.set(0, Math.abs(_basisZ.y) > 0.9 ? 0 : 1, Math.abs(_basisZ.y) > 0.9 ? 1 : 0)
      _basisX.crossVectors(_upRef, _basisZ)
    }
    _basisX.normalize()
    _basisY.crossVectors(_basisZ, _basisX).normalize()
  } else {
    // Align local +Y with body/world up projected onto the surface so blood drips run downward!
    _upRef.set(0, 1, 0)
    if (Math.abs(_basisZ.y) > 0.92) _upRef.set(0, 0, -1)
    _basisX.crossVectors(_upRef, _basisZ).normalize()
    _basisY.crossVectors(_basisZ, _basisX).normalize()
    if (randomSpin) {
      const a = Math.random() * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const rx = _basisX.x * ca + _basisY.x * sa
      const ry = _basisX.y * ca + _basisY.y * sa
      const rz = _basisX.z * ca + _basisY.z * sa
      _basisY.set(
        -_basisX.x * sa + _basisY.x * ca,
        -_basisX.y * sa + _basisY.y * ca,
        -_basisX.z * sa + _basisY.z * ca,
      )
      _basisX.set(rx, ry, rz)
    }
  }
  _rotMat.makeBasis(_basisX, _basisY, _basisZ)
  outQuat.setFromRotationMatrix(_rotMat)
}

function makeWoundMaterial(kind: WoundKind): { mat: T.MeshStandardMaterial; cooling: WoundCoolingSpec } {
  const set = getWoundTextureSet(kind)
  const c = set.cooling
  const mat = new T.MeshStandardMaterial({
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new T.Vector2(1.25, 1.25),
    roughnessMap: set.roughnessMap,
    roughness: c.roughStart,
    metalness: c.metalness,
    color: c.startColor,
    emissive: c.emissivePeak > 0 ? c.emissiveStart : 0x000000,
    emissiveMap: set.emissiveMap,
    emissiveIntensity: c.emissivePeak,
    envMapIntensity: c.mode === 'blood' ? 1.3 : 1.05,
    transparent: true,
    opacity: 0.97,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  })
  return { mat, cooling: c }
}

/**
 * Soldier-of-Fortune style gore, weapon-specific PBR wounds (entry + exit + drips + scorch/arc cooling),
 * dismemberment debris, cauterized thermal stumps, and instant-clot seals.
 * Everything updates with `worldDt` so Bullet Time turns sprays, gibs, cooling embers, and flying limbs into slow-motion spectacle.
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
  private thermalStumps: ThermalStumpTrack[] = []
  private cubeGeo = new T.BoxGeometry(1, 1, 1)
  private chunkGeo = new T.DodecahedronGeometry(0.055, 0)
  private poolGeo = new T.PlaneGeometry(1, 1)
  private woundGeo = new T.PlaneGeometry(0.175, 0.175)
  private dropMesh: T.InstancedMesh
  private gibMesh: T.InstancedMesh
  private mats = new Map<number, T.MeshStandardMaterial>()
  private limbTemplates = new Map<string, T.Group>()
  private cooledWoundMats = new Map<WoundKind, T.MeshStandardMaterial>()
  private cooledStumpMats: Partial<Record<'thermal' | 'railgun', T.MeshStandardMaterial>> = {}
  private cooledStumpMeshes = new Set<T.Mesh>()

  constructor(private scene: T.Scene) {
    this.woundGeo.userData.shared = true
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
    d.gravity = electric ? 5.5 : 15
    d.clot = clot
    d.electric = electric
    d.grounded = false
    d.scale.set(size, size, size * (electric ? 2.4 : 3.4))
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

  private spawnGib(pos: Vec, vel: Vec, color: number, scale: number, isMeat: boolean, flatShard = false) {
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
    if (flatShard) {
      g.scale.set(
        scale * (1.05 + Math.random() * 0.65),
        scale * (0.28 + Math.random() * 0.24),
        scale * (0.85 + Math.random() * 0.55),
      )
    } else {
      g.scale.set(scale * (0.7 + Math.random() * 0.7), scale * (0.6 + Math.random() * 0.7), scale)
    }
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
   * Weapon-differentiated directional blood / ionized mist / blade ribbon / blunt puff spray + flesh/bone chunks.
   */
  spray(
    pos: Vec,
    dir: Vec,
    intensity: number,
    lethal: boolean,
    electric = false,
    gibScale = 1,
    style: SprayStyle = 'ballistic',
    slashTangent?: Vec,
  ) {
    const baseDir = dir.clone().normalize()

    if (style === 'blunt') {
      // Blunt kinetic slam: compact bruised mist & cloth dust puff, almost zero blood splatter!
      const n = Math.min(12, Math.max(4, Math.round(6 * intensity)))
      for (let i = 0; i < n; i++) {
        const vel = baseDir
          .clone()
          .add(new V((Math.random() - 0.5) * 1.4, 0.25 + Math.random() * 0.7, (Math.random() - 0.5) * 1.4))
          .normalize()
          .multiplyScalar(1.8 + Math.random() * 2.4)
        const col = i % 3 === 0 ? BLOOD_DARK : 0x9c8e7c
        this.spawnDrop(pos, vel, col, 0.24 + Math.random() * 0.2, 0.022, false, true)
      }
      return
    }

    if (style === 'arc') {
      // Bio-Arc electrical discharge: crackling cyan/white plasma arcs + ozone char sparks!
      const n = Math.min(34, Math.max(10, Math.round((lethal ? 22 : 12) * intensity)))
      for (let i = 0; i < n; i++) {
        const vel = baseDir
          .clone()
          .add(new V((Math.random() - 0.5) * 1.5, (Math.random() - 0.2) * 1.3, (Math.random() - 0.5) * 1.5))
          .normalize()
          .multiplyScalar(3.2 + Math.random() * 5.8)
        const col = i % 4 === 0 ? ARC_WHITE : i % 5 === 0 ? CHAR_DARK : ARC_CYAN
        this.spawnDrop(pos, vel, col, 0.26 + Math.random() * 0.3, 0.02 + Math.random() * 0.016, false, true)
      }
      return
    }

    const mult =
      style === 'heavy' || style === 'railgun'
        ? 1.35
        : style === 'shotgun'
          ? 1.18
          : style === 'pinhole'
            ? 0.62
            : 1
    const n = Math.min(
      54,
      Math.max(style === 'pinhole' ? 4 : 6, Math.round((lethal ? 26 : 13) * intensity * mult)),
    )
    const tan = slashTangent && slashTangent.lengthSq() > 1e-6 ? slashTangent.clone().normalize() : null

    for (let i = 0; i < n; i++) {
      let vel: Vec
      if (style === 'blade' && tan) {
        // Directional arterial ribbon fanning along the Katana / Monoblade cut plane!
        const arc = (i / Math.max(1, n - 1) - 0.5) * 2
        vel = tan
          .clone()
          .multiplyScalar(arc * 4.8)
          .addScaledVector(baseDir, 2.2 + Math.random() * 2.4)
          .add(new V((Math.random() - 0.5) * 0.5, 1.2 + Math.random() * 1.8, (Math.random() - 0.5) * 0.5))
      } else {
        const spread =
          style === 'shotgun'
            ? 1.15
            : style === 'heavy' || style === 'railgun'
              ? 0.96
              : style === 'pinhole'
                ? 0.24
                : style === 'ballistic'
                  ? 0.46
                  : lethal
                    ? 0.85
                    : 0.62
        const speedBase =
          style === 'railgun' ? 6.8 : style === 'pinhole' ? 5.2 : style === 'heavy' ? 5.6 : lethal ? 4.4 : 2.9
        const speedSpan =
          style === 'railgun' ? 7.8 : style === 'pinhole' ? 4.6 : style === 'heavy' ? 6.8 : lethal ? 5.6 : 3.8
        vel = baseDir
          .clone()
          .add(
            new V(
              (Math.random() - 0.5) * spread,
              (Math.random() - 0.25) * spread,
              (Math.random() - 0.5) * spread,
            ),
          )
          .normalize()
          .multiplyScalar(speedBase + Math.random() * speedSpan)
        vel.y += style === 'pinhole' ? 0.5 + Math.random() * 0.9 : 1.3 + Math.random() * 2.1
      }

      const isRailSpark = style === 'railgun' && (i % 3 === 0 || i % 7 === 0)
      const isRailEmber = style === 'railgun' && i % 5 === 0
      const isShrapSmoke = style === 'shrapnel' && i % 3 === 0
      const isSpark = isRailSpark || isRailEmber || (electric && i % 4 === 0)
      const col = isRailSpark
        ? i % 6 === 0
          ? ARC_WHITE
          : ARC_CYAN
        : isRailEmber
          ? EMBER_HOT
          : isShrapSmoke
            ? CHAR_DARK
            : isSpark
              ? ARC_CYAN
              : i % 3 === 0
                ? BLOOD_DARK
                : BLOOD_FRESH
      const size = isSpark
        ? 0.022
        : style === 'pinhole'
          ? 0.009 + Math.random() * (lethal ? 0.01 : 0.007)
          : (style === 'heavy' || style === 'railgun' ? 0.022 : 0.015) +
            Math.random() * (lethal ? 0.024 : 0.014)
      this.spawnDrop(pos, vel, col, (lethal ? 0.42 : 0.26) + Math.random() * 0.34, size, !isSpark, isSpark)
    }

    // Fleshy chunks, bone splinters & shattered armor plates (suppressed/restrained for light non-dismembering rounds)
    const gibCount = gibScale <= 0 ? 0 : Math.min(16, Math.round((lethal ? 8 : 3) * intensity * gibScale))
    for (let i = 0; i < gibCount; i++) {
      const vel = baseDir
        .clone()
        .add(new V((Math.random() - 0.5) * 1.1, 0.2 + Math.random() * 0.8, (Math.random() - 0.5) * 1.1))
        .normalize()
        .multiplyScalar((style === 'railgun' ? 4.2 : 2.6) + Math.random() * 5.8)
      vel.y += 2.2
      const pick = i % 4
      const color =
        style === 'railgun' && pick === 0
          ? CHAR_DARK
          : pick === 0
            ? ARMOR_OLIVE
            : pick === 1
              ? BONE
              : pick === 2
                ? BLOOD_DARK
                : BLOOD_FRESH
      this.spawnGib(
        pos,
        vel,
        color,
        (lethal ? 1.05 : 0.72) * (0.65 + Math.random() * 0.55) * Math.min(1.2, 0.6 + gibScale * 0.45),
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
          electric || style === 'railgun' ? ARC_CYAN : BLOOD_CLOT,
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
  thermalSpray(pos: Vec, dir: Vec, intensity: number, lethal: boolean, slagScale = 1, slashTangent?: Vec) {
    const n = Math.min(48, Math.max(8, Math.round((lethal ? 26 : 13) * intensity)))
    const baseDir = dir.clone().normalize()
    const tan = slashTangent && slashTangent.lengthSq() > 1e-6 ? slashTangent.clone().normalize() : null

    for (let i = 0; i < n; i++) {
      let vel: Vec
      if (tan && i % 2 === 0) {
        const arc = (i / Math.max(1, n - 1) - 0.5) * 2
        vel = tan
          .clone()
          .multiplyScalar(arc * 5.2)
          .addScaledVector(baseDir, 2.5 + Math.random() * 2.5)
          .add(new V((Math.random() - 0.5) * 0.7, 1.4 + Math.random() * 2.0, (Math.random() - 0.5) * 0.7))
      } else {
        const spread = lethal ? 0.95 : 0.7
        vel = baseDir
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
      }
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
  headPop(
    neckPos: Vec,
    dir: Vec,
    intensity: number,
    electric = false,
    thermal = false,
    style: SprayStyle = 'heavy',
  ) {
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
    this.spray(neckPos, dir, intensity * 1.55, true, electric, 1, style)
    // Vertical arterial fountain that quickly clots
    const fCount = Math.min(24, Math.round(14 * intensity))
    for (let i = 0; i < fCount; i++) {
      const vel = new V((Math.random() - 0.5) * 1.6, 3.8 + Math.random() * 4.2, (Math.random() - 0.5) * 1.6)
      this.spawnDrop(
        neckPos,
        vel,
        style === 'railgun' && i % 4 === 0 ? ARC_CYAN : i % 3 ? BLOOD_FRESH : BLOOD_DARK,
        0.48 + Math.random() * 0.35,
        0.028,
        !(style === 'railgun' && i % 4 === 0),
        style === 'railgun' && i % 4 === 0,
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

  private getCooledWoundMat(kind: WoundKind): T.MeshStandardMaterial {
    let m = this.cooledWoundMats.get(kind)
    if (!m) {
      const set = getWoundTextureSet(kind)
      const c = set.cooling
      const isStatic = c.mode === 'static'
      m = new T.MeshStandardMaterial({
        map: set.map,
        normalMap: set.normalMap,
        normalScale: new T.Vector2(1.25, 1.25),
        roughnessMap: set.roughnessMap,
        roughness: isStatic ? c.roughStart : c.roughEnd,
        metalness: c.metalness,
        color: isStatic ? c.startColor : c.endColor,
        emissive: 0x000000,
        emissiveIntensity: 0,
        envMapIntensity: c.mode === 'blood' ? 1.3 : 1.05,
        transparent: true,
        opacity: 0.97,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      })
      this.cooledWoundMats.set(kind, m)
    }
    return m
  }

  private getCooledStumpMat(mode: 'thermal' | 'railgun'): T.MeshStandardMaterial {
    let m = this.cooledStumpMats[mode]
    if (!m) {
      m = new T.MeshStandardMaterial({
        color: mode === 'railgun' ? 0x222024 : 0x201815,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.96,
        metalness: 0.08,
        envMapIntensity: 0.65,
      })
      this.cooledStumpMats[mode] = m
    }
    return m
  }

  /**
   * Apply a glowing molten cauterized or ionized material to a severed stump or blown-open chest cavity,
   * cooling smoothly over `worldDt` down to charred carbon tissue!
   */
  applyThermalStump(stumpGroup: T.Object3D, mode: 'thermal' | 'railgun' = 'thermal') {
    stumpGroup.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      this.cooledStumpMeshes.delete(o)
      for (let i = this.thermalStumps.length - 1; i >= 0; i--) {
        if (this.thermalStumps[i].mesh === o) {
          this.thermalStumps[i].mat.dispose()
          this.thermalStumps.splice(i, 1)
        }
      }
      const mat = new T.MeshStandardMaterial({
        color: mode === 'railgun' ? 0x222024 : 0x201815,
        emissive: mode === 'railgun' ? 0x7ef8ff : 0xff8c1c,
        emissiveIntensity: mode === 'railgun' ? 2.6 : 2.8,
        roughness: 0.72,
        metalness: 0.08,
        envMapIntensity: 0.65,
      })
      o.material = mat
      this.thermalStumps.push({
        mesh: o,
        mat,
        age: 0,
        duration: mode === 'railgun' ? 2.6 : 2.9,
        mode,
      })
    })
  }

  /**
   * Shatter or chip a ballistic helmet into tumbling composite/ceramic shell shards, Kevlar liner bits,
   * and dust/slag — realistic armor wear and crumbling instead of popping an intact helmet into the sky!
   */
  crumbleHelmet(
    pos: Vec,
    dir: Vec,
    normal: Vec,
    role: SoldierRole,
    opts: { full?: boolean; thermal?: boolean } = {},
  ) {
    const full = opts.full ?? true
    const thermal = !!opts.thermal
    const pal = soldierPalette(role, 0)
    const kevlarHex = 0x222528
    const lensHex = role === 'grenadier' ? 0x88561e : role === 'heavy' ? 0x224a5e : 0x1b2630
    const count = full ? 13 : 4
    const baseDir = dir.clone().normalize()
    const baseNorm = normal.clone().normalize()

    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.45
      const ring = full ? 0.08 + Math.random() * 0.06 : 0.03
      const spawnPos = pos
        .clone()
        .add(new V(Math.cos(a) * ring, (full ? 0.02 : 0) + (Math.random() - 0.4) * 0.06, Math.sin(a) * ring))
      const outDir = new V(Math.cos(a), 0.12 + Math.random() * 0.55, Math.sin(a))
        .addScaledVector(baseDir, full ? 0.45 : 0.2)
        .addScaledVector(baseNorm, full ? 0.35 : 0.75)
        .normalize()
      const speed = full ? 1.8 + Math.random() * 3.1 : 2.2 + Math.random() * 2.2
      const vel = outDir.multiplyScalar(speed)
      vel.y += full ? 0.45 + Math.random() * 1.1 : 0.8 + Math.random() * 0.8

      const color = thermal
        ? i % 3 === 0
          ? EMBER_HOT
          : CHAR_DARK
        : i % 5 === 0
          ? kevlarHex
          : i % 5 === 1
            ? pal.trim
            : i % 7 === 0
              ? lensHex
              : pal.helmet
      const scale = full ? 0.54 + Math.random() * 0.36 : 0.34 + Math.random() * 0.22
      this.spawnGib(spawnPos, vel, color, scale, false, true)
    }

    // Pulverized ceramic/Kevlar dust or molten slag sparks radiating from the crumbling shell
    const dustCount = full ? 14 : 6
    for (let i = 0; i < dustCount; i++) {
      const vel = baseNorm
        .clone()
        .add(new V((Math.random() - 0.5) * 1.6, 0.2 + Math.random() * 0.9, (Math.random() - 0.5) * 1.6))
        .normalize()
        .multiplyScalar(1.6 + Math.random() * 3.4)
      const col = thermal
        ? i % 2 === 0
          ? EMBER_HOT
          : CHAR_DARK
        : i % 3 === 0
          ? 0x9aa09c
          : i % 2 === 0
            ? kevlarHex
            : pal.helmet
      this.spawnDrop(
        pos,
        vel,
        col,
        0.22 + Math.random() * 0.24,
        0.018 + Math.random() * 0.012,
        false,
        thermal,
      )
    }
  }

  private getLimbTemplate(
    kind: 'armR' | 'armL' | 'legR' | 'legL' | 'head',
    role: SoldierRole = 'rifleman',
    thermal = false,
    headgearOn = true,
  ) {
    const key: LimbTemplateKey = kind === 'legR' || kind === 'legL' ? 'leg' : kind
    const hgTag = key === 'head' && !headgearOn ? ':bare' : ''
    const cacheKey = thermal ? `${role}:${key}${hgTag}:char` : `${role}:${key}${hgTag}`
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
      if (headgearOn) {
        box(tpl, helmetMat, 0, 0.12, -0.01, 0.27, 0.14, 0.28, 0.045)
      }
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
    headgearOn = true,
  ) {
    const radius = kind === 'head' ? 0.18 : kind === 'armR' || kind === 'armL' ? 0.13 : 0.15
    const root = this.getLimbTemplate(kind, role, thermal, headgearOn).clone(true)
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
   * Preserves any impact dents/scorch wounds stamped onto the helmet with independently owned cloned materials!
   */
  spawnEquipmentDebris(source: T.Object3D, vel: Vec, rot: Vec, radius = 0.09, ttl = 7.5) {
    source.updateWorldMatrix(true, false)
    const root = new T.Group()
    const clone = source.clone(true)
    clone.visible = true
    const ownedMats: T.Material[] = []
    const ownedGeos: T.BufferGeometry[] = []
    clone.traverse((o) => {
      if (!(o instanceof T.Mesh)) return
      if (o.userData.isWoundSubmesh) {
        if (!o.userData.sharedWoundMat && o.material instanceof T.Material) {
          const cloned = o.material.clone()
          o.material = cloned
          ownedMats.push(cloned)
        }
      } else if (!o.geometry.userData?.shared) {
        const g = o.geometry.clone()
        o.geometry = g
        ownedGeos.push(g)
      }
    })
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
      ownedMats: ownedMats.length ? ownedMats : undefined,
      ownedGeos: ownedGeos.length ? ownedGeos : undefined,
    })
  }

  /**
   * Ground or wall blood splatter / expanding pool (or blackened thermal scorch mark / electric char when specified!).
   */
  addPool(pos: Vec, targetScale = 1.15, normal?: Vec, thermal = false, electric = false) {
    if (this.pools.length >= 52) {
      const old = this.pools.shift()!
      this.scene.remove(old.mesh)
      old.mat.dispose()
    }
    const mat = new T.MeshStandardMaterial({
      map: poolTexture,
      color: thermal ? EMBER_HOT : electric ? ARC_CYAN : BLOOD_FRESH,
      emissive: thermal ? EMBER_HOT : electric ? ARC_CYAN : 0x000000,
      emissiveIntensity: thermal ? 1.6 : electric ? 1.4 : 0,
      roughness: thermal || electric ? 0.85 : 0.14,
      metalness: 0.05,
      envMapIntensity: thermal || electric ? 0.5 : 1.35,
      transparent: true,
      opacity: thermal ? 0.88 : 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
    const m = mesh(this.scene, this.poolGeo, mat, pos.x, pos.y, pos.z)
    m.castShadow = m.receiveShadow = false
    if (normal && Math.abs(normal.y) < 0.7) {
      m.position.addScaledVector(normal, 0.022)
      m.lookAt(m.position.clone().add(normal))
      m.rotateZ(Math.random() * Math.PI * 2)
    } else {
      m.position.y = Math.max(0.019, pos.y) + this.pools.length * 0.0002
      m.rotation.x = -Math.PI / 2
      m.rotation.z = Math.random() * Math.PI * 2
    }
    m.scale.setScalar(0.18)
    this.pools.push({ mesh: m, age: 0, targetScale, maxAge: 18, mat, thermal, electric })
  }

  /**
   * Attach a weapon-specific PBR composite wound (entry wound + optional through-and-through exit wound +
   * optional multi-pellet shotgun spread punctures) as a single clean child Group on the struck body part!
   */
  attachDetailedWound(parent: T.Object3D, spec: DetailedWoundSpec) {
    const scale = spec.scale ?? 1
    const set = getWoundTextureSet(spec.kind)
    const randomSpin =
      !spec.localTangent &&
      spec.kind !== 'bullet_pinhole' &&
      spec.kind !== 'bullet_small' &&
      spec.kind !== 'bullet_exit' &&
      spec.kind !== 'bullet_heavy' &&
      spec.kind !== 'buckshot_cqb' &&
      spec.kind !== 'chest_cavity_rim' &&
      spec.kind !== 'chest_cavity_rim_thermal' &&
      spec.kind !== 'chest_cavity_rim_railgun'

    const woundGroup = new T.Group()
    woundGroup.position.copy(spec.localPos).addScaledVector(spec.localNormal, 0.009)
    buildWoundQuaternion(spec.localNormal, woundGroup.quaternion, spec.localTangent, randomSpin)

    const tracks: WoundMatTrack[] = []

    // 1. Primary entry wound mesh
    let primaryTrack: WoundMatTrack | undefined
    let entryMat: T.MeshStandardMaterial
    if (set.cooling.mode === 'static') {
      entryMat = this.getCooledWoundMat(spec.kind)
    } else {
      const primary = makeWoundMaterial(spec.kind)
      entryMat = primary.mat
      primaryTrack = {
        kind: spec.kind,
        mat: primary.mat,
        cooling: primary.cooling,
        meshes: [],
        owned: true,
        done: false,
      }
      tracks.push(primaryTrack)
    }
    const entryMesh = new T.Mesh(this.woundGeo, entryMat)
    entryMesh.scale.set(scale * set.aspect[0], scale * set.aspect[1], 1)
    entryMesh.userData.isWoundSubmesh = true
    if (set.cooling.mode === 'static') {
      entryMesh.userData.sharedWoundMat = true
    } else {
      primaryTrack!.meshes.push(entryMesh)
    }
    woundGroup.add(entryMesh)

    // Precompute inverse transform of woundGroup (in parent-local space) for exit / extra pellet sub-meshes
    const needsInv = !!(spec.exitKind && spec.exitPos && spec.exitNormal) || !!spec.extraPellets?.length
    if (needsInv) {
      woundGroup.updateMatrix()
      _invGroup.copy(woundGroup.matrix).invert()
    }

    // 2. Optional through-and-through exit wound on opposite face of body part!
    let hasExit = false
    if (spec.exitKind && spec.exitPos && spec.exitNormal) {
      const exitSet = getWoundTextureSet(spec.exitKind)
      let exitMat: T.MeshStandardMaterial
      let exitTrack: WoundMatTrack | undefined
      if (exitSet.cooling.mode === 'static') {
        exitMat = this.getCooledWoundMat(spec.exitKind)
      } else if (primaryTrack && primaryTrack.kind === spec.exitKind) {
        exitTrack = primaryTrack
        exitMat = primaryTrack.mat
      } else {
        const made = makeWoundMaterial(spec.exitKind)
        exitMat = made.mat
        exitTrack = {
          kind: spec.exitKind,
          mat: made.mat,
          cooling: made.cooling,
          meshes: [],
          owned: true,
          done: false,
        }
        tracks.push(exitTrack)
      }
      const exitMesh = new T.Mesh(this.woundGeo, exitMat)
      _localPos.copy(spec.exitPos).addScaledVector(spec.exitNormal, 0.01).applyMatrix4(_invGroup)
      _localNorm.copy(spec.exitNormal).transformDirection(_invGroup).normalize()
      // Transform parent's up vector into woundGroup space so exit drips run downward too!
      const exitSpin = spec.exitKind === 'railgun'
      exitMesh.position.copy(_localPos)
      if (exitSpin) {
        buildWoundQuaternion(_localNorm, exitMesh.quaternion, null, true)
      } else {
        _localTan.set(0, 1, 0).transformDirection(_invGroup)
        // Compute basis with Y along parent's local +Y
        _basisZ.copy(_localNorm)
        _basisX.crossVectors(_localTan, _basisZ)
        if (_basisX.lengthSq() < 1e-5) {
          _upRef.set(0, 0, 1).transformDirection(_invGroup)
          _basisX.crossVectors(_upRef, _basisZ)
        }
        _basisX.normalize()
        _basisY.crossVectors(_basisZ, _basisX).normalize()
        _rotMat.makeBasis(_basisX, _basisY, _basisZ)
        exitMesh.quaternion.setFromRotationMatrix(_rotMat)
      }
      const es = spec.exitScale ?? scale * 1.35
      exitMesh.scale.set(es * exitSet.aspect[0], es * exitSet.aspect[1], 1)
      exitMesh.userData.isWoundSubmesh = true
      if (exitSet.cooling.mode === 'static') {
        exitMesh.userData.sharedWoundMat = true
      } else {
        exitTrack!.meshes.push(exitMesh)
      }
      woundGroup.add(exitMesh)
      hasExit = true
    }

    // 3. Optional extra shotgun spread pellet punctures inside the same wound group!
    let pelletCount = 1
    if (spec.extraPellets && spec.extraPellets.length > 0) {
      const pKind: WoundKind = spec.kind === 'armor_ballistic' ? 'armor_ballistic' : 'buckshot_pellet'
      const pSet = getWoundTextureSet(pKind)
      const pScale = spec.kind === 'armor_ballistic' ? 0.56 : 0.58
      let pelletMat: T.MeshStandardMaterial
      let pelletTrack: WoundMatTrack | undefined
      if (pSet.cooling.mode === 'static') {
        pelletMat = this.getCooledWoundMat(pKind)
      } else if (primaryTrack && primaryTrack.kind === pKind) {
        pelletTrack = primaryTrack
        pelletMat = primaryTrack.mat
      } else {
        const made = makeWoundMaterial(pKind)
        pelletMat = made.mat
        pelletTrack = {
          kind: pKind,
          mat: made.mat,
          cooling: made.cooling,
          meshes: [],
          owned: true,
          done: false,
        }
        tracks.push(pelletTrack)
      }
      for (const extra of spec.extraPellets) {
        const pm = new T.Mesh(this.woundGeo, pelletMat)
        _localPos.copy(extra.localPos).addScaledVector(extra.localNormal, 0.009).applyMatrix4(_invGroup)
        _localNorm.copy(extra.localNormal).transformDirection(_invGroup).normalize()
        pm.position.copy(_localPos)
        buildWoundQuaternion(_localNorm, pm.quaternion, null, true)
        pm.scale.set(pScale * pSet.aspect[0], pScale * pSet.aspect[1], 1)
        pm.userData.isWoundSubmesh = true
        if (pSet.cooling.mode === 'static') {
          pm.userData.sharedWoundMat = true
        } else {
          pelletTrack!.meshes.push(pm)
        }
        woundGroup.add(pm)
        pelletCount++
      }
    }

    woundGroup.userData.woundKind = spec.kind
    woundGroup.userData.hasExit = hasExit
    woundGroup.userData.exitKind = hasExit ? spec.exitKind : undefined
    woundGroup.userData.pelletCount = pelletCount
    woundGroup.userData.alignedToTangent = !!spec.localTangent

    parent.add(woundGroup)
    this.wounds.push({ group: woundGroup, age: 0, seed: Math.random() * 100, tracks })

    // Rising smoke / ember / crackling arc wisp directly off superheated or electrified wounds!
    if (
      spec.kind === 'phaser' ||
      spec.kind === 'saber_slash' ||
      spec.kind === 'armor_melt' ||
      spec.kind === 'railgun' ||
      spec.kind === 'arc_burn' ||
      spec.kind === 'chest_cavity_rim_thermal' ||
      spec.kind === 'chest_cavity_rim_railgun'
    ) {
      const isRail = spec.kind === 'railgun' || spec.kind === 'chest_cavity_rim_railgun'
      const isTherm =
        spec.kind === 'phaser' ||
        spec.kind === 'saber_slash' ||
        spec.kind === 'armor_melt' ||
        spec.kind === 'chest_cavity_rim_thermal'
      this.addArterialSpurt(
        woundGroup,
        new V(0, 0.45, 0.85),
        spec.kind === 'arc_burn' ? 1.15 : 1.35,
        0.55,
        spec.kind === 'arc_burn' || isRail,
        isTherm,
        isRail,
      )
    }

    if (this.wounds.length > MAX_WOUNDS) {
      const old = this.wounds.shift()!
      this.disposeWound(old)
    }
    return woundGroup
  }

  /**
   * Backward-compatible shorthand for simple wounds.
   */
  attachWound(parent: T.Object3D, localPos: Vec, localNormal: Vec, scale = 1, thermal = false) {
    return this.attachDetailedWound(parent, {
      kind: thermal ? 'phaser' : 'bullet_small',
      localPos,
      localNormal,
      scale,
    })
  }

  /**
   * Attach a short pulsing arterial spurt (or seared thermal ember / ionized railgun wisp!) directly to a live stump or wound.
   */
  addArterialSpurt(
    target: T.Object3D,
    localDir: Vec,
    duration = 0.55,
    intensity = 1,
    electric = false,
    thermal = false,
    railgun = false,
  ) {
    if (this.spurts.length >= 18) this.spurts.shift()
    this.spurts.push({
      target,
      localDir: localDir.clone().normalize(),
      ttl: duration,
      maxTtl: duration,
      timer: 0,
      intensity,
      electric,
      thermal,
      railgun,
    })
  }

  private disposeWound(w: BodyWound) {
    w.group.removeFromParent()
    for (const tr of w.tracks) {
      if (tr.owned) {
        tr.mat.dispose()
        tr.owned = false
      }
    }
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
    this.spurts = this.spurts.filter((s) => !belongsToRoot(s.target))
    this.wounds = this.wounds.filter((w) => {
      if (belongsToRoot(w.group.parent)) {
        this.disposeWound(w)
        return false
      }
      return true
    })
    this.thermalStumps = this.thermalStumps.filter((ts) => {
      if (belongsToRoot(ts.mesh)) {
        if (ts.mesh.userData.defaultMat) ts.mesh.material = ts.mesh.userData.defaultMat
        ts.mat.dispose()
        return false
      }
      return true
    })
    for (const m of this.cooledStumpMeshes) {
      if (belongsToRoot(m)) {
        if (m.userData.defaultMat) m.material = m.userData.defaultMat
        this.cooledStumpMeshes.delete(m)
      }
    }
  }

  private isSpurtTargetLive(obj: T.Object3D): boolean {
    let cur: T.Object3D | null = obj
    while (cur) {
      if (!cur.visible) return false
      if (cur === this.scene) return true
      cur = cur.parent
    }
    return false
  }

  private disposePiece(p: SeveredPiece) {
    this.scene.remove(p.root)
    if (p.ownedMats) {
      for (const m of p.ownedMats) m.dispose()
    }
    if (p.ownedGeos) {
      for (const g of p.ownedGeos) g.dispose()
    }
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
      // Expand rapidly on impact, then darken & dry from glossy wet crimson into matte clotted blood (or cool ember/arc to char!)
      const grow = Math.min(1, p.age * 2.4)
      p.mesh.scale.setScalar(0.18 + (p.targetScale - 0.18) * (1 - (1 - grow) ** 3))
      const clotT = Math.min(1, p.age / (p.thermal ? 0.95 : p.electric ? 0.85 : 1.4))
      if (p.thermal) {
        p.mat.color.copy(emberCol).lerp(charCol, clotT)
        p.mat.emissiveIntensity = Math.max(0, 1.6 * (1 - clotT) * (1 - clotT))
      } else if (p.electric) {
        p.mat.color.copy(arcCol).lerp(charCol, clotT)
        p.mat.emissiveIntensity = Math.max(0, 1.4 * (1 - clotT) * (0.6 + 0.4 * Math.sin(p.age * 42)))
      } else {
        p.mat.color.copy(freshCol).lerp(clotCol, clotT)
        p.mat.roughness = 0.14 + clotT * 0.64
      }
      if (p.age > p.maxAge - 2) p.mat.opacity = 0.92 * ((p.maxAge - p.age) / 2)
    }

    // Update weapon-specific on-body wound cooling: glossy blood clotting, molten thermal/railgun cooling, or flickering Lichtenberg arcs!
    for (const w of this.wounds) {
      w.age += dt
      for (const tr of w.tracks) {
        if (tr.done) continue
        const c = tr.cooling
        if (c.mode === 'static') {
          tr.done = true
          continue
        }
        if (w.age >= c.duration) {
          const cooled = this.getCooledWoundMat(tr.kind)
          for (const m of tr.meshes) {
            m.material = cooled
            m.userData.sharedWoundMat = true
          }
          if (tr.owned) {
            tr.mat.dispose()
            tr.owned = false
          }
          tr.mat = cooled
          tr.done = true
          continue
        }
        const t = w.age / c.duration
        if (c.mode === 'blood') {
          _colorA.setHex(c.startColor)
          _colorB.setHex(c.endColor)
          tr.mat.color.copy(_colorA).lerp(_colorB, t)
          tr.mat.roughness = c.roughStart + (c.roughEnd - c.roughStart) * t
        } else {
          // Thermal / Railgun / Arc cooling curve
          _colorA.setHex(c.startColor)
          _colorB.setHex(c.endColor)
          tr.mat.color.copy(_colorA).lerp(_colorB, Math.min(1, t * 1.15))
          tr.mat.roughness = c.roughStart + (c.roughEnd - c.roughStart) * t
          if (c.emissivePeak > 0) {
            const coolCurve = (1 - t) * (1 - t)
            if (c.emissiveMid !== undefined) {
              _colorA.setHex(c.emissiveStart)
              _colorB.setHex(c.emissiveMid)
              const shift = c.mode === 'railgun' ? Math.min(1, t * 2.1) : Math.min(1, t * 1.4)
              tr.mat.emissive.copy(_colorA).lerp(_colorB, shift)
            }
            const flick = c.flicker
              ? 0.52 + 0.48 * Math.abs(Math.sin(w.age * 46 + w.seed) * Math.cos(w.age * 79))
              : 1
            tr.mat.emissiveIntensity = Math.max(0, c.emissivePeak * coolCurve * flick)
          }
        }
      }
    }

    // Cool molten cauterized stumps & railgun blown-open chest interiors smoothly into blackened char!
    for (let i = this.thermalStumps.length - 1; i >= 0; i--) {
      const ts = this.thermalStumps[i]
      ts.age = Math.min(ts.duration, ts.age + dt)
      if (ts.age >= ts.duration) {
        ts.mesh.material = this.getCooledStumpMat(ts.mode)
        ts.mat.dispose()
        this.cooledStumpMeshes.add(ts.mesh)
        this.thermalStumps.splice(i, 1)
        continue
      }
      const t = ts.age / ts.duration
      const cool = (1 - t) * (1 - t)
      if (ts.mode === 'railgun') {
        _colorA.setHex(0x0cf2ff)
        _colorB.setHex(0xff6c12)
        ts.mat.emissive.copy(_colorA).lerp(_colorB, Math.min(1, t * 2.2))
        ts.mat.emissiveIntensity = 2.6 * cool
      } else {
        _colorA.setHex(0xff9a24)
        _colorB.setHex(0xc82a08)
        ts.mat.emissive.copy(_colorA).lerp(_colorB, Math.min(1, t * 1.5))
        ts.mat.emissiveIntensity = 2.8 * cool
      }
      ts.mat.roughness = 0.72 + t * 0.24
    }

    // Pulsing arterial stump jets (or rising thermal ember / ionized railgun / static arc wisps!)
    for (let i = this.spurts.length - 1; i >= 0; i--) {
      const s = this.spurts[i]
      s.ttl -= dt
      if (s.ttl <= 0 || !this.isSpurtTargetLive(s.target)) {
        this.spurts.splice(i, 1)
        continue
      }
      s.timer -= dt
      if (s.timer <= 0) {
        s.timer = s.thermal || s.railgun ? 0.065 : s.electric ? 0.08 : 0.042
        const pressure = Math.max(0.25, s.ttl / s.maxTtl)
        s.target.updateWorldMatrix(true, false)
        s.target.getWorldPosition(_spurtPos)
        s.target.getWorldQuaternion(_spurtQuat)
        _spurtDir.copy(s.localDir).applyQuaternion(_spurtQuat).normalize()
        const count = Math.max(1, Math.round((s.thermal || s.railgun ? 2 : 3) * s.intensity * pressure))
        for (let k = 0; k < count; k++) {
          const vel = _spurtDir
            .clone()
            .add(
              new V(
                (Math.random() - 0.5) * 0.45,
                (s.thermal || s.railgun ? 0.75 : 0.28) + Math.random() * 0.4,
                (Math.random() - 0.5) * 0.45,
              ),
            )
            .normalize()
            .multiplyScalar((s.thermal || s.railgun ? 1.45 : 2.4 + Math.random() * 2.8) * pressure)
          const isSpark = s.thermal || s.railgun || (s.electric && Math.random() < 0.75)
          const col = s.railgun
            ? k % 2 === 0
              ? ARC_CYAN
              : EMBER_HOT
            : s.thermal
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
            (s.thermal || s.railgun ? 0.42 : 0.28) + Math.random() * 0.2,
            0.017 + pressure * 0.011,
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
    for (const w of this.wounds) this.disposeWound(w)
    this.wounds = []
    for (const ts of this.thermalStumps) {
      if (ts.mesh.userData.defaultMat) ts.mesh.material = ts.mesh.userData.defaultMat
      ts.mat.dispose()
    }
    this.thermalStumps = []
    for (const m of this.cooledStumpMeshes) {
      if (m.userData.defaultMat) m.material = m.userData.defaultMat
    }
    this.cooledStumpMeshes.clear()
    this.spurts = []
  }
}
