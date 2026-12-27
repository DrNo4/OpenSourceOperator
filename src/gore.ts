import * as T from 'three'
import { V, type Vec, bake, box, cylinder, mesh, random, texture } from './art'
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

const MAX_DROPS = 420
const MAX_SPARK_DROPS = 180
const MAX_MIST = 96
const MAX_GIBS = 84
const MAX_WOUNDS = 96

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
const _mistQ = new T.Quaternion()
const _zAxis = new V(0, 0, 1)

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

type MistPuff = {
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

type BloodPool = {
  mesh: T.Mesh
  age: number
  targetScaleX: number
  targetScaleY: number
  maxAge: number
  mat: T.MeshStandardMaterial
  thermal?: boolean
  electric?: boolean
  isWall?: boolean
  slowBleed?: boolean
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

const poolTexture = texture(256, 256, (c) => {
  const r = random(8813)
  const mid = 128
  // Organic multi-lobed arterial pool with dark viscous center & glistening rim
  const grad = c.createRadialGradient(mid, mid, 12, mid, mid, 114)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.52, 'rgba(244,244,244,0.96)')
  grad.addColorStop(0.76, 'rgba(222,222,222,0.82)')
  grad.addColorStop(0.92, 'rgba(204,204,204,0.34)')
  grad.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = grad
  c.fillRect(0, 0, 256, 256)

  // Creeping organic fluid lobes around the perimeter
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + (r() - 0.5) * 0.35
    const dist = 42 + r() * 44
    const rx = 20 + r() * 24
    const ry = 14 + r() * 18
    c.fillStyle = `rgba(255,255,255,${0.66 + r() * 0.28})`
    c.beginPath()
    c.ellipse(mid + Math.cos(a) * dist, mid + Math.sin(a) * dist, rx, ry, a, 0, Math.PI * 2)
    c.fill()
  }
  // Fine peripheral satellite splatter drops
  for (let i = 0; i < 30; i++) {
    const a = r() * Math.PI * 2
    const dist = 64 + r() * 54
    const rad = 2.5 + r() * 6.5
    c.fillStyle = `rgba(248,248,248,${0.55 + r() * 0.35})`
    c.beginPath()
    c.ellipse(mid + Math.cos(a) * dist, mid + Math.sin(a) * dist, rad * 1.45, rad * 0.85, a, 0, Math.PI * 2)
    c.fill()
  }
})

// High-velocity directional wall exit splatter with streaking impact fan & gravity-driven downward drips!
const wallSplatterTexture = texture(256, 256, (c) => {
  const r = random(5527)
  const cx = 128
  const cy = 96
  const core = c.createRadialGradient(cx, cy, 8, cx, cy, 76)
  core.addColorStop(0, 'rgba(255,255,255,0.98)')
  core.addColorStop(0.45, 'rgba(240,240,240,0.88)')
  core.addColorStop(0.8, 'rgba(210,210,210,0.34)')
  core.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = core
  c.fillRect(0, 0, 256, 256)

  // Radiating high-velocity arterial streaks fanning away from impact center
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + (r() - 0.5) * 0.26
    const len = 36 + r() * 78
    const w = 2.4 + r() * 6.2
    c.fillStyle = `rgba(252,252,252,${0.65 + r() * 0.32})`
    c.beginPath()
    c.moveTo(cx + Math.cos(a - 0.12) * 14, cy + Math.sin(a - 0.12) * 14)
    c.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len)
    c.lineTo(cx + Math.cos(a + 0.12) * 14, cy + Math.sin(a + 0.12) * 14)
    c.closePath()
    c.fill()
    // Teardrop bead at end of high-velocity streak
    c.beginPath()
    c.ellipse(
      cx + Math.cos(a) * (len + 4 + r() * 14),
      cy + Math.sin(a) * (len + 4 + r() * 14),
      w * 0.85,
      w * 0.45,
      a,
      0,
      Math.PI * 2,
    )
    c.fill()
  }

  // Gravity-driven downward vertical wall blood drips running down from the splatter!
  for (let i = 0; i < 9; i++) {
    const dx = (r() - 0.5) * 96
    const startY = cy + 8 + r() * 24
    const len = 46 + r() * 94
    const w = 2.0 + r() * 3.8
    c.fillStyle = `rgba(248,248,248,${0.76 + r() * 0.22})`
    c.beginPath()
    c.moveTo(cx + dx - w, startY)
    c.quadraticCurveTo(cx + dx - w * 0.4, startY + len * 0.55, cx + dx - w * 0.32, startY + len)
    c.arc(cx + dx, startY + len, w * 0.72, Math.PI, 0, true)
    c.quadraticCurveTo(cx + dx + w * 0.4, startY + len * 0.55, cx + dx + w, startY)
    c.closePath()
    c.fill()
  }
})

// Sleek whip-like directional blade cast-off splatter line (aligned to Katana / Monoblade cut plane!)
const bladeSplatterTexture = texture(256, 256, (c) => {
  const r = random(3109)
  const cy = 128
  for (let i = 0; i < 34; i++) {
    const u = i / 33
    const x = 18 + u * 220
    const y = cy + (r() - 0.5) * (16 + Math.sin(u * Math.PI) * 28)
    const rx = 5 + Math.sin(u * Math.PI) * (10 + r() * 14)
    const ry = 2.5 + r() * 5.2
    c.fillStyle = `rgba(252,252,252,${0.62 + r() * 0.34})`
    c.beginPath()
    c.ellipse(x, y, rx, ry, (r() - 0.5) * 0.3, 0, Math.PI * 2)
    c.fill()
  }
})

// Volumetric aerosol blood mist / charred vapor puff texture
const mistTexture = texture(128, 128, (c) => {
  c.clearRect(0, 0, 128, 128)
  const blobs: readonly [number, number, number, number][] = [
    [64, 64, 52, 0.72],
    [46, 58, 34, 0.48],
    [82, 60, 34, 0.48],
    [60, 78, 36, 0.42],
    [70, 46, 30, 0.4],
  ]
  for (const [bx, by, rad, a] of blobs) {
    const g = c.createRadialGradient(bx, by, rad * 0.08, bx, by, rad)
    g.addColorStop(0, `rgba(255,255,255,${a})`)
    g.addColorStop(0.55, `rgba(230,220,220,${a * 0.42})`)
    g.addColorStop(1, 'rgba(200,190,190,0)')
    c.fillStyle = g
    c.beginPath()
    c.arc(bx, by, rad, 0, Math.PI * 2)
    c.fill()
  }
})

function createMistMaterial() {
  return new T.ShaderMaterial({
    uniforms: { uMap: { value: mistTexture } },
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
        float shade = mix(0.72, 1.15, vUv.y);
        gl_FragColor = vec4(vColor * tex.rgb * shade, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
}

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
  private sparkDrops: Drop[] = []
  private sparkDropCount = 0
  private mists: MistPuff[] = []
  private mistCount = 0
  private mistAlphas = new Float32Array(MAX_MIST)
  private mistAlphaAttr: T.InstancedBufferAttribute
  private gibs: Gib[] = []
  private gibCount = 0
  private pieces: SeveredPiece[] = []
  private pools: BloodPool[] = []
  private wounds: BodyWound[] = []
  private spurts: ArterialSpurt[] = []
  private thermalStumps: ThermalStumpTrack[] = []
  private dropGeo = new T.OctahedronGeometry(0.65, 1)
  private sparkGeo = new T.BoxGeometry(1, 1, 1)
  private mistGeo = new T.PlaneGeometry(1, 1)
  private chunkGeo = new T.DodecahedronGeometry(0.055, 0)
  private poolGeo = new T.PlaneGeometry(1, 1)
  private woundGeo = new T.PlaneGeometry(0.175, 0.175)
  private dropMesh: T.InstancedMesh
  private sparkDropMesh: T.InstancedMesh
  private mistMesh: T.InstancedMesh
  private gibMesh: T.InstancedMesh
  private mats = new Map<number, T.MeshStandardMaterial>()
  private limbTemplates = new Map<string, T.Group>()
  private cooledWoundMats = new Map<WoundKind, T.MeshStandardMaterial>()
  private cooledStumpMats: Partial<Record<'thermal' | 'railgun', T.MeshStandardMaterial>> = {}
  private cooledStumpMeshes = new Set<T.Mesh>()

  constructor(private scene: T.Scene) {
    this.woundGeo.userData.shared = true

    // Glossy wet PBR blood droplets catching sunlight & sky IBL reflections!
    this.dropMesh = new T.InstancedMesh(
      this.dropGeo,
      new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.1,
        metalness: 0.05,
        envMapIntensity: 1.6,
      }),
      MAX_DROPS,
    )
    this.dropMesh.castShadow = this.dropMesh.receiveShadow = false
    this.dropMesh.frustumCulled = false
    this.dropMesh.count = 0
    this.dropMesh.visible = false
    this.dropMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_DROPS * 3), 3)

    // HDR emissive sparks, molten embers, ionized cyan plasma & blunt dust droplets
    this.sparkDropMesh = new T.InstancedMesh(
      this.sparkGeo,
      new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
      MAX_SPARK_DROPS,
    )
    this.sparkDropMesh.castShadow = this.sparkDropMesh.receiveShadow = false
    this.sparkDropMesh.frustumCulled = false
    this.sparkDropMesh.count = 0
    this.sparkDropMesh.visible = false
    this.sparkDropMesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(MAX_SPARK_DROPS * 3),
      3,
    )

    // Pooled volumetric arterial blood aerosol mist & thermal char vapor clouds (1 draw call!)
    this.mistAlphaAttr = new T.InstancedBufferAttribute(this.mistAlphas, 1)
    this.mistGeo.setAttribute('aAlpha', this.mistAlphaAttr)
    this.mistMesh = new T.InstancedMesh(this.mistGeo, createMistMaterial(), MAX_MIST)
    this.mistMesh.castShadow = this.mistMesh.receiveShadow = false
    this.mistMesh.frustumCulled = false
    this.mistMesh.count = 0
    this.mistMesh.visible = false
    this.mistMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_MIST * 3), 3)
    this.mistMesh.renderOrder = 5

    this.gibMesh = new T.InstancedMesh(
      this.chunkGeo,
      new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.28, metalness: 0.06, envMapIntensity: 1.2 }),
      MAX_GIBS,
    )
    this.gibMesh.castShadow = true
    this.gibMesh.receiveShadow = false
    this.gibMesh.frustumCulled = false
    this.gibMesh.count = 0
    this.gibMesh.visible = false
    this.gibMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_GIBS * 3), 3)

    scene.add(this.dropMesh, this.sparkDropMesh, this.mistMesh, this.gibMesh)
  }

  private lambert(color: number) {
    let m = this.mats.get(color)
    if (!m) {
      const wet = color === BLOOD_DARK || color === BLOOD_FRESH
      m = new T.MeshStandardMaterial({
        color,
        roughness: wet ? 0.16 : 0.78,
        metalness: 0.04,
        envMapIntensity: wet ? 1.45 : 0.8,
      })
      this.mats.set(color, m)
    }
    return m
  }

  /** Spawn a translucent hanging crimson blood aerosol mist or acrid thermal char cloud! */
  spawnMist(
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
    if (this.mistCount < MAX_MIST) {
      idx = this.mistCount++
      if (idx === this.mists.length) {
        this.mists.push({
          pos: new V(),
          vel: new V(),
          size: 0.22,
          grow: 0.65,
          age: 0,
          maxAge: 0.7,
          rot: 0,
          rotSpd: 0,
          opacity: 0.45,
          drag: 3.4,
          rise: 0.1,
        })
      }
    } else {
      idx = 0
      let oldest = -1
      for (let i = 0; i < MAX_MIST; i++) {
        const r = this.mists[i].age / this.mists[i].maxAge
        if (r > oldest) {
          oldest = r
          idx = i
        }
      }
    }
    const m = this.mists[idx]
    m.pos.copy(pos)
    m.vel.copy(vel)
    m.size = opts.size ?? 0.26
    m.grow = opts.grow ?? 0.75
    m.age = 0
    m.maxAge = opts.life ?? 0.62
    m.rot = Math.random() * Math.PI * 2
    m.rotSpd = (Math.random() - 0.5) * 1.4
    m.opacity = opts.opacity ?? 0.48
    m.drag = opts.drag ?? 3.6
    m.rise = opts.rise ?? 0.08
    _color.setHex(opts.color ?? 0x8a0c12)
    this.mistMesh.setColorAt(idx, _color)
    this.mistAlphas[idx] = m.opacity
    _dummy.position.copy(m.pos)
    _dummy.rotation.set(0, 0, m.rot)
    _dummy.scale.setScalar(m.size)
    _dummy.updateMatrix()
    this.mistMesh.setMatrixAt(idx, _dummy.matrix)
    this.mistMesh.instanceColor!.needsUpdate = true
    this.mistAlphaAttr.needsUpdate = true
    this.mistMesh.instanceMatrix.needsUpdate = true
    this.mistMesh.count = this.mistCount
    this.mistMesh.visible = true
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
    if (electric) {
      let idx: number
      if (this.sparkDropCount < MAX_SPARK_DROPS) {
        idx = this.sparkDropCount++
        if (idx === this.sparkDrops.length) {
          this.sparkDrops.push({
            pos: new V(),
            vel: new V(),
            scale: new V(1, 1, 1),
            quat: new T.Quaternion(),
            ttl: 0,
            max: 0,
            gravity: 6.5,
            clot: false,
            electric: true,
            grounded: false,
          })
        }
      } else {
        idx = 0
        let minTtl = this.sparkDrops[0].ttl
        for (let i = 1; i < MAX_SPARK_DROPS; i++) {
          if (this.sparkDrops[i].ttl < minTtl) {
            minTtl = this.sparkDrops[i].ttl
            idx = i
          }
        }
      }
      const d = this.sparkDrops[idx]
      d.ttl = d.max = ttl
      d.pos.copy(pos)
      d.vel.copy(vel)
      d.gravity = color === CHAR_DARK ? 2.5 : 7.5
      d.clot = false
      d.electric = true
      d.grounded = false
      d.scale.set(size, size, size * 2.6)
      _target.copy(pos).add(vel)
      _dummy.position.copy(pos)
      _dummy.scale.copy(d.scale)
      _dummy.lookAt(_target)
      _dummy.updateMatrix()
      d.quat.copy(_dummy.quaternion)
      this.sparkDropMesh.setMatrixAt(idx, _dummy.matrix)
      const hdr = color === CHAR_DARK || color === BLOOD_CLOT || color === 0x9c8e7c ? 1.0 : 1.75
      _color.setHex(color).multiplyScalar(hdr)
      this.sparkDropMesh.setColorAt(idx, _color)
      this.sparkDropMesh.instanceMatrix.needsUpdate = true
      this.sparkDropMesh.instanceColor!.needsUpdate = true
      this.sparkDropMesh.count = this.sparkDropCount
      this.sparkDropMesh.visible = true
      return
    }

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
    d.gravity = 15.5
    d.clot = clot
    d.electric = false
    d.grounded = false
    // Elongated aerodynamic glossy crimson droplet streak
    d.scale.set(size * 1.15, size * 1.05, size * 3.85)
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

    // Hanging volumetric crimson arterial aerosol mist (looks extraordinary in real time & Bullet Time!)
    const mistPuffs =
      style === 'heavy' || style === 'railgun'
        ? lethal
          ? 5
          : 3
        : style === 'shotgun'
          ? lethal
            ? 4
            : 2
          : style === 'pinhole'
            ? 1
            : style === 'blade'
              ? lethal
                ? 3
                : 2
              : lethal
                ? 2
                : 1
    for (let i = 0; i < mistPuffs; i++) {
      const mv = baseDir
        .clone()
        .multiplyScalar((style === 'railgun' ? 2.4 : style === 'heavy' ? 1.85 : 1.25) + Math.random() * 1.1)
        .add(new V((Math.random() - 0.5) * 0.9, 0.25 + Math.random() * 0.55, (Math.random() - 0.5) * 0.9))
      const mistCol =
        style === 'railgun' && i === 0
          ? 0x72d8e8
          : style === 'shrapnel' && i % 2 === 0
            ? 0x2c2420
            : i % 2 === 0
              ? 0x8f0d14
              : 0x5c080c
      this.spawnMist(pos.clone().addScaledVector(baseDir, 0.08), mv, {
        color: mistCol,
        size:
          (style === 'heavy' || style === 'railgun' ? 0.34 : style === 'pinhole' ? 0.14 : 0.24) *
          Math.min(1.3, 0.75 + intensity * 0.25),
        grow: style === 'heavy' || style === 'railgun' ? 1.05 : style === 'pinhole' ? 0.34 : 0.68,
        life: (lethal ? 0.85 : 0.55) + Math.random() * 0.35,
        opacity: style === 'pinhole' ? 0.26 : style === 'heavy' || style === 'railgun' ? 0.54 : 0.4,
        drag: 3.2,
        rise: 0.06,
      })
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

    // Acrid rising dark seared-tissue char vapor clouds
    const vaporPuffs = lethal ? 4 : 2
    for (let i = 0; i < vaporPuffs; i++) {
      const mv = baseDir
        .clone()
        .multiplyScalar(0.85 + Math.random() * 0.8)
        .add(new V((Math.random() - 0.5) * 0.7, 0.75 + Math.random() * 0.65, (Math.random() - 0.5) * 0.7))
      this.spawnMist(pos, mv, {
        color: i === 0 ? 0x3b2a22 : 0x1e1917,
        size: 0.22,
        grow: 0.78,
        life: 0.9 + Math.random() * 0.35,
        opacity: 0.44,
        drag: 2.6,
        rise: 0.52,
      })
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
    // Dramatic crimson aerosol halo hanging at cranial detonation point!
    for (let i = 0; i < 4; i++) {
      const mv = dir
        .clone()
        .normalize()
        .multiplyScalar(1.2 + Math.random() * 1.4)
        .add(new V((Math.random() - 0.5) * 1.5, 0.5 + Math.random() * 1.1, (Math.random() - 0.5) * 1.5))
      this.spawnMist(neckPos, mv, {
        color: i % 2 === 0 ? 0x9c1018 : 0x62080d,
        size: 0.38,
        grow: 1.25,
        life: 0.95 + Math.random() * 0.35,
        opacity: 0.58,
        drag: 2.9,
        rise: 0.14,
      })
    }
    // Vertical arterial fountain that quickly clots
    const fCount = Math.min(28, Math.round(16 * intensity))
    for (let i = 0; i < fCount; i++) {
      const vel = new V((Math.random() - 0.5) * 1.8, 3.8 + Math.random() * 4.4, (Math.random() - 0.5) * 1.8)
      this.spawnDrop(
        neckPos,
        vel,
        style === 'railgun' && i % 4 === 0 ? ARC_CYAN : i % 3 ? BLOOD_FRESH : BLOOD_DARK,
        0.5 + Math.random() * 0.35,
        0.026,
        !(style === 'railgun' && i % 4 === 0),
        style === 'railgun' && i % 4 === 0,
      )
    }
    // Flat curved skull-plate bone shards + wet cranial tissue chunks + helmet fragments
    for (let i = 0; i < Math.min(14, Math.round(8 * intensity)); i++) {
      const vel = dir
        .clone()
        .normalize()
        .multiplyScalar(3.4 + Math.random() * 4.4)
        .add(new V((Math.random() - 0.5) * 4.2, 2.4 + Math.random() * 3.6, (Math.random() - 0.5) * 4.2))
      const isBoneShard = i % 3 === 0
      const isMeatChunk = i % 3 === 1
      const col = isBoneShard
        ? BONE
        : isMeatChunk
          ? i % 2
            ? BLOOD_DARK
            : BLOOD_FRESH
          : i % 2
            ? ARMOR_OLIVE
            : ARMOR_TAN
      this.spawnGib(neckPos, vel, col, isBoneShard ? 1.15 : 1.28, isMeatChunk, isBoneShard)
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
    const meatBrightMat = this.lambert(thermal ? CHAR_DARK : BLOOD_FRESH)
    const marrowMat = this.lambert(thermal ? CHAR_DARK : BLOOD_CLOT)
    const boneMat = this.lambert(thermal ? EMBER_HOT : BONE)
    const shirtMat = this.lambert(thermal ? CHAR_DARK : pal.shirt)
    const pantsMat = this.lambert(thermal ? CHAR_DARK : pal.pants)
    const soakedShirtMat = this.lambert(
      thermal ? CHAR_DARK : new T.Color(pal.shirt).lerp(new T.Color(BLOOD_DARK), 0.55).getHex(),
    )
    const soakedPantsMat = this.lambert(
      thermal ? CHAR_DARK : new T.Color(pal.pants).lerp(new T.Color(BLOOD_DARK), 0.55).getHex(),
    )
    const helmetMat = this.lambert(pal.helmet)
    const skinMat = this.lambert(thermal ? CHAR_DARK : role === 'heavy' ? 0x23282e : pal.skin)
    const bootMat = this.lambert(0x23201d)
    const gloveMat = this.lambert(0x26282a)

    if (key === 'head') {
      box(tpl, skinMat, 0, 0.04, 0, 0.23, 0.22, 0.24, 0.045)
      if (headgearOn) {
        box(tpl, helmetMat, 0, 0.12, -0.01, 0.27, 0.14, 0.28, 0.045)
      }
      // Layered severed neck musculature + trachea + exposed cervical spine
      cylinder(tpl, meatBrightMat, 0, -0.095, 0, 0.088, 0.044, 10)
      cylinder(tpl, meatMat, 0, -0.116, 0, 0.074, 0.028, 10)
      cylinder(tpl, boneMat, 0, -0.138, -0.018, 0.026, 0.064, 7)
      cylinder(tpl, marrowMat, 0, -0.144, -0.018, 0.012, 0.068, 6)
      cylinder(tpl, meatMat, 0, -0.132, 0.024, 0.018, 0.036, 7)
    } else if (key === 'armR' || key === 'armL') {
      // Shredded blood-soaked sleeve cuff + irregular torn deltoid flesh + jagged protruding humerus
      box(tpl, soakedShirtMat, 0, 0.125, 0, 0.156, 0.075, 0.16, 0.02)
      cylinder(tpl, meatBrightMat, 0, 0.162, 0, 0.074, 0.052, 10)
      cylinder(tpl, meatMat, 0.012, 0.184, -0.008, 0.058, 0.032, 8)
      cylinder(tpl, boneMat, 0, 0.214, 0, 0.025, 0.078, 7)
      cylinder(tpl, marrowMat, 0, 0.222, 0, 0.011, 0.078, 6)
      box(tpl, shirtMat, 0, 0.02, 0, 0.15, 0.24, 0.155, 0.03)
      box(tpl, role === 'recon' ? skinMat : shirtMat, 0, -0.16, 0.09, 0.125, 0.14, 0.26, 0.028)
      box(tpl, gloveMat, 0, -0.2, 0.24, 0.11, 0.11, 0.12, 0.024)
    } else {
      // Shredded blood-soaked trouser cuff + layered quadriceps muscle + splintered protruding femur
      box(tpl, soakedPantsMat, 0, 0.285, 0, 0.184, 0.09, 0.194, 0.024)
      cylinder(tpl, meatBrightMat, 0, 0.335, 0, 0.094, 0.056, 10)
      cylinder(tpl, meatMat, -0.014, 0.36, 0.01, 0.074, 0.032, 8)
      cylinder(tpl, boneMat, 0, 0.396, 0, 0.034, 0.088, 7)
      cylinder(tpl, marrowMat, 0, 0.404, 0, 0.016, 0.088, 6)
      box(tpl, pantsMat, 0, 0.05, 0, 0.175, 0.49, 0.185, 0.036)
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
   * Ground expanding arterial pool, gravity-aligned directional wall exit splatter, or diagonal blade cast-off arc
   * (or blackened thermal scorch / electric char when specified!).
   */
  addPool(
    pos: Vec,
    targetScale = 1.15,
    normal?: Vec,
    thermal = false,
    electric = false,
    opts?: { bladeTangent?: Vec | null; slowBleed?: boolean },
  ) {
    if (this.pools.length >= 72) {
      const old = this.pools.shift()!
      this.scene.remove(old.mesh)
      old.mat.dispose()
    }
    const isWall = !!normal && Math.abs(normal.y) < 0.7
    const isBlade = !thermal && !electric && !!opts?.bladeTangent && opts.bladeTangent.lengthSq() > 1e-6
    const tex = isBlade
      ? bladeSplatterTexture
      : isWall && !thermal && !electric
        ? wallSplatterTexture
        : poolTexture
    const mat = new T.MeshStandardMaterial({
      map: tex,
      color: thermal ? EMBER_HOT : electric ? ARC_CYAN : BLOOD_FRESH,
      emissive: thermal ? EMBER_HOT : electric ? ARC_CYAN : 0x000000,
      emissiveIntensity: thermal ? 1.6 : electric ? 1.4 : 0,
      roughness: thermal || electric ? 0.85 : 0.1,
      metalness: 0.05,
      envMapIntensity: thermal || electric ? 0.5 : 1.55,
      transparent: true,
      opacity: thermal ? 0.88 : 0.94,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
    const m = mesh(this.scene, this.poolGeo, mat, pos.x, pos.y, pos.z)
    m.castShadow = m.receiveShadow = false
    const scaleX = isBlade ? targetScale * 1.85 : targetScale
    const scaleY = isBlade ? targetScale * 0.62 : isWall ? targetScale * 1.25 : targetScale
    if (isWall && normal) {
      m.position.addScaledVector(normal, 0.022 + (this.pools.length % 12) * 0.0003)
      // Orient with world +Y upward so vertical wall blood drips ALWAYS run straight downward!
      buildWoundQuaternion(normal, m.quaternion, isBlade ? opts?.bladeTangent : null, thermal || electric)
      m.scale.set(scaleX, scaleY, 1)
    } else {
      m.position.y = Math.max(0.019, pos.y) + this.pools.length * 0.0002
      if (isBlade && opts?.bladeTangent) {
        buildWoundQuaternion(_upRef.set(0, 1, 0), m.quaternion, opts.bladeTangent, false)
      } else {
        m.rotation.x = -Math.PI / 2
        m.rotation.z = Math.random() * Math.PI * 2
      }
      m.scale.set(0.18, 0.18, 1)
    }
    this.pools.push({
      mesh: m,
      age: 0,
      targetScaleX: scaleX,
      targetScaleY: scaleY,
      maxAge: opts?.slowBleed ? 28 : 22,
      mat,
      thermal,
      electric,
      isWall,
      slowBleed: !!opts?.slowBleed,
    })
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

  update(dt: number, camQuat?: T.Quaternion) {
    if (dt <= 0) return

    const stepDropPool = (list: Drop[], count: number, meshInst: T.InstancedMesh): number => {
      if (!count) return 0
      let matDirty = false
      let colDirty = false
      const matArr = meshInst.instanceMatrix.array as Float32Array
      const colArr = meshInst.instanceColor!.array as Float32Array
      let i = 0
      while (i < count) {
        const d = list[i]
        d.ttl -= dt
        if (d.ttl <= 0) {
          const last = --count
          if (i !== last) {
            list[i] = list[last]
            list[last] = d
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
          meshInst.setMatrixAt(i, _dummy.matrix)
          matDirty = true
        }
        i++
      }
      meshInst.count = count
      meshInst.visible = count > 0
      if (matDirty) meshInst.instanceMatrix.needsUpdate = true
      if (colDirty) meshInst.instanceColor!.needsUpdate = true
      return count
    }

    this.dropCount = stepDropPool(this.drops, this.dropCount, this.dropMesh)
    this.sparkDropCount = stepDropPool(this.sparkDrops, this.sparkDropCount, this.sparkDropMesh)

    // Update hanging volumetric blood aerosol mist & thermal char clouds
    if (this.mistCount) {
      let colDirty = false
      const colArr = this.mistMesh.instanceColor!.array as Float32Array
      let i = 0
      while (i < this.mistCount) {
        const m = this.mists[i]
        m.age += dt
        if (m.age >= m.maxAge) {
          const last = --this.mistCount
          if (i !== last) {
            this.mists[i] = this.mists[last]
            this.mists[last] = m
            colArr.copyWithin(i * 3, last * 3, last * 3 + 3)
            this.mistAlphas[i] = this.mistAlphas[last]
            colDirty = true
          }
          continue
        }
        const damp = Math.exp(-m.drag * dt)
        m.vel.multiplyScalar(damp)
        m.vel.y += m.rise * dt
        m.pos.addScaledVector(m.vel, dt)
        m.rot += m.rotSpd * dt
        const t = m.age / m.maxAge
        const curSize = m.size + m.grow * (1 - (1 - t) * (1 - t))
        const fade = (t < 0.08 ? t / 0.08 : 1) * (1 - t) * (1 - t)
        this.mistAlphas[i] = m.opacity * fade
        _dummy.position.copy(m.pos)
        if (camQuat) {
          _mistQ.setFromAxisAngle(_zAxis, m.rot)
          _dummy.quaternion.copy(camQuat).multiply(_mistQ)
        } else {
          _dummy.rotation.set(0, 0, m.rot)
        }
        _dummy.scale.setScalar(curSize)
        _dummy.updateMatrix()
        this.mistMesh.setMatrixAt(i, _dummy.matrix)
        i++
      }
      this.mistMesh.count = this.mistCount
      this.mistMesh.visible = this.mistCount > 0
      this.mistMesh.instanceMatrix.needsUpdate = true
      this.mistAlphaAttr.needsUpdate = true
      if (colDirty) this.mistMesh.instanceColor!.needsUpdate = true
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
          if (p.bleeds && (p.bounces === 1 || p.bounces === 2)) {
            this.addPool(new V(p.root.position.x, 0.02, p.root.position.z), p.bounces === 1 ? 0.78 : 0.44)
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
      // Wall splatters stamp at full size immediately; floor pools creep organically outward (slower on fresh bleeding corpses!)
      if (!p.isWall) {
        const rate = p.slowBleed ? 0.42 : 2.1
        const grow = Math.min(1, p.age * rate)
        const ease = 1 - (1 - grow) ** 3
        p.mesh.scale.set(0.18 + (p.targetScaleX - 0.18) * ease, 0.18 + (p.targetScaleY - 0.18) * ease, 1)
      }
      const clotT = Math.min(1, p.age / (p.thermal ? 0.95 : p.electric ? 0.85 : p.slowBleed ? 3.2 : 1.7))
      if (p.thermal) {
        p.mat.color.copy(emberCol).lerp(charCol, clotT)
        p.mat.emissiveIntensity = Math.max(0, 1.6 * (1 - clotT) * (1 - clotT))
      } else if (p.electric) {
        p.mat.color.copy(arcCol).lerp(charCol, clotT)
        p.mat.emissiveIntensity = Math.max(0, 1.4 * (1 - clotT) * (0.6 + 0.4 * Math.sin(p.age * 42)))
      } else {
        p.mat.color.copy(freshCol).lerp(clotCol, clotT)
        p.mat.roughness = 0.1 + clotT * 0.62
      }
      if (p.age > p.maxAge - 2) p.mat.opacity = 0.94 * ((p.maxAge - p.age) / 2)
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
        s.timer = s.thermal || s.railgun ? 0.065 : s.electric ? 0.08 : 0.038
        const basePressure = Math.max(0.25, s.ttl / s.maxTtl)
        // Rhythmic cardiac systolic pulse modulation on live arterial bleeding!
        const age = s.maxTtl - s.ttl
        const systolic =
          s.thermal || s.railgun || s.electric
            ? 1
            : 0.48 + 0.52 * Math.pow(Math.max(0, Math.sin(age * 16)), 2)
        const pressure = basePressure * systolic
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
                (Math.random() - 0.5) * 0.42,
                (s.thermal || s.railgun ? 0.75 : 0.34) + Math.random() * 0.42,
                (Math.random() - 0.5) * 0.42,
              ),
            )
            .normalize()
            .multiplyScalar((s.thermal || s.railgun ? 1.45 : 2.6 + Math.random() * 3.1) * pressure)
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
                : basePressure < 0.4
                  ? BLOOD_CLOT
                  : k % 2
                    ? BLOOD_DARK
                    : BLOOD_FRESH
          this.spawnDrop(
            _spurtPos,
            vel,
            col,
            (s.thermal || s.railgun ? 0.42 : 0.3) + Math.random() * 0.22,
            0.017 + pressure * 0.012,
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
    this.sparkDropCount = 0
    this.sparkDropMesh.count = 0
    this.sparkDropMesh.visible = false
    this.mistCount = 0
    this.mistMesh.count = 0
    this.mistMesh.visible = false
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
