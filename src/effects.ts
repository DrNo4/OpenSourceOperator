import * as T from 'three'
import { V, type Vec, mesh, lit, texture } from './art'
import { buildSawDiscMesh, glow, novaDrone } from './models'
import { AudioFX, type SaberCleaveKind, type SaberSwingKind, type SurfaceType } from './audio'
import type { RadioEvent } from './ai'
import type { FirearmId } from './weapons'
import { isDroneGrenade, isHeGrenade, type GrenadeKind } from './grenades'
import { injectCarveDiscardOnly, type CarveUniforms } from './destruction'
import { isSoftwareRenderMode } from './shaders'
import {
  OBJECT_IMPACT_CONFIG,
  createInstancedDecalAtlasMaterial,
  getWorldDecalAtlas,
  pickBarrelDecalBucket,
  resolveStructureDamage,
  resolveSurfaceImpact,
  tileUvRect,
  type DecalGlowConfig,
  type GrazingProfile,
  type ImpactSurface,
  type WeaponImpactKind,
  type WorldDecalAtlas,
  type WorldDecalTile,
} from './impacts'

export { AudioFX, type SurfaceType } from './audio'

const MAX_PARTICLES = 1024
const MAX_CASINGS = 64
const MAX_SMOKE = 176
const MAX_DECALS = 256
const MAX_DEBRIS = 128
const MAX_SLABS = 96
const MAX_GLASS_SHARDS = 160
const MAX_PROP_DECALS = 96
const MAX_CHEW_ZONES = 48

export type DecalClipSupport = {
  faceU: Vec
  faceV: Vec
  left: number
  right: number
  down: number
  up: number
}

const _dummy = new T.Object3D()
const _color = new T.Color()
const _colorA = new T.Color()
const _colorB = new T.Color()
const _target = new V()
const _up = new V(0, 1, 0)
const _qRot = new T.Quaternion()
const _zAxis = new V(0, 0, 1)
const _bX = new V()
const _bY = new V()
const _bZ = new V()
const _bUp = new V()
const _bMat = new T.Matrix4()
const _fxScratchA = new V()
const _fxScratchB = new V()
const _fxScratchC = new V()
const _fxScratchD = new V()
const _fxRandDir = new V()

export type CasingKind = 'rifle' | 'heavy' | 'shotgun' | 'pistol'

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
  floorY: number
}

type DebrisChunk = {
  pos: Vec
  vel: Vec
  rot: Vec
  euler: T.Euler
  scale: Vec
  ttl: number
  bounces: number
  floorY: number
  groundVer: number
}

type SurfaceChewZone = {
  pos: Vec
  surface: ImpactSurface
  ownerId: number
  chew: number
  heat: number
  hits: number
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

type WorldDecalState = {
  active: boolean
  hidden: boolean
  clipped: boolean
  ownerId: number
  worldY: number
  worldPos: Vec
  tile: WorldDecalTile
  age: number
  duration: number
  startColor: number
  midColor?: number
  intensity: number
  flicker: boolean
}

type PropDecalEntry = {
  mesh: T.Mesh
  ownedMat?: T.MeshStandardMaterial
  glow?: DecalGlowConfig
  age: number
  seed: number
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
  fragGroup: T.Group
  heGroup: T.Group
  novaGroup: T.Group
  inUse: boolean
}

type HeShockwaveSlot = {
  dome: T.Mesh
  domeMat: T.ShaderMaterial
  ring: T.Mesh
  ringMat: T.MeshBasicMaterial
  active: boolean
  age: number
  maxAge: number
  maxRadius: number
}

type NovaSphereSlot = {
  core: T.Mesh
  coreMat: T.ShaderMaterial
  corona: T.Mesh
  coronaMat: T.ShaderMaterial
  ring: T.Mesh
  ringMat: T.MeshBasicMaterial
  active: boolean
  age: number
  holdEnd: number
  maxAge: number
  radius: number
}

export type RocketVisual = {
  root: T.Group
  plume: T.Mesh
  plumeMat: T.MeshBasicMaterial
  halo: T.Sprite
  inUse: boolean
}

export type BolterVisual = {
  root: T.Group
  plume: T.Mesh
  halo: T.Sprite
  inUse: boolean
}

export type SawDiscVisual = {
  root: T.Group
  disc: T.Group
  halo: T.Sprite
  inUse: boolean
}

export type SlagVisual = {
  root: T.Group
  core: T.Mesh
  halo: T.Sprite
  inUse: boolean
}

export type NovaDroneVisual = {
  root: T.Group
  coreMat: T.MeshBasicMaterial
  plume: T.Mesh
  plumeMat: T.MeshBasicMaterial
  halo: T.Sprite
  noseGlow: T.Sprite
  beaconGroup: T.Group
  beaconShaft: T.Mesh
  beaconRing: T.Mesh
  beaconMat: T.MeshBasicMaterial
  inUse: boolean
}

export type SingularityVisual = {
  root: T.Group
  core: T.Mesh
  corona: T.Mesh
  ringA: T.Mesh
  ringB: T.Mesh
  halo: T.Sprite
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
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vColor = instanceColor;
        vAlpha = aAlpha;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vAlpha;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        // Organic billowing FBM silhouette erosion so smoke plumes NEVER look like soft circles!
        vec2 seed = vWorldPos.xz * 0.37;
        float n = vnoise(vUv * 4.2 + seed) * 0.62 + vnoise(vUv * 9.0 - seed * 1.4) * 0.38;
        float billow = smoothstep(0.18, 0.84, tex.a * (0.68 + n * 0.72));
        float a = billow * vAlpha;
        if (a < 0.01) discard;
        // Directional desert sunlight top-rim scatter + cool shadowed underside!
        float sunLit = clamp(vUv.y * 0.78 + (1.0 - vUv.x) * 0.25 + (n - 0.5) * 0.38, 0.0, 1.0);
        vec3 shadowTone = vec3(0.54, 0.58, 0.66);
        vec3 sunTone = vec3(1.24, 1.15, 1.04);
        vec3 shade = mix(shadowTone, sunTone, smoothstep(0.15, 0.92, sunLit));
        gl_FragColor = vec4(vColor * tex.rgb * shade, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
  })
}

function orientSurfaceQuat(normal: Vec, outQuat: T.Quaternion, tangent?: Vec | null, randomSpin = true) {
  _bZ.copy(normal)
  if (_bZ.lengthSq() < 1e-6) _bZ.set(0, 1, 0)
  else _bZ.normalize()

  if (tangent && tangent.lengthSq() > 1e-6) {
    _bX.copy(tangent).addScaledVector(_bZ, -tangent.dot(_bZ))
    if (_bX.lengthSq() < 1e-5) {
      _bUp.set(0, Math.abs(_bZ.y) > 0.9 ? 0 : 1, Math.abs(_bZ.y) > 0.9 ? 1 : 0)
      _bX.crossVectors(_bUp, _bZ)
    }
    _bX.normalize()
    _bY.crossVectors(_bZ, _bX).normalize()
  } else {
    _bUp.set(0, Math.abs(_bZ.y) > 0.9 ? 0 : 1, Math.abs(_bZ.y) > 0.9 ? 1 : 0)
    _bX.crossVectors(_bUp, _bZ).normalize()
    _bY.crossVectors(_bZ, _bX).normalize()
    if (randomSpin) {
      const a = Math.random() * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const rx = _bX.x * ca + _bY.x * sa
      const ry = _bX.y * ca + _bY.y * sa
      const rz = _bX.z * ca + _bY.z * sa
      _bY.set(-_bX.x * sa + _bY.x * ca, -_bX.y * sa + _bY.y * ca, -_bX.z * sa + _bY.z * ca)
      _bX.set(rx, ry, rz)
    }
  }
  _bMat.makeBasis(_bX, _bY, _bZ)
  outQuat.setFromRotationMatrix(_bMat)
}

function markPrefixDirty(attr: T.BufferAttribute | T.InstancedBufferAttribute | null, count: number) {
  if (!attr || count <= 0) return
  attr.clearUpdateRanges()
  attr.addUpdateRange(0, count * attr.itemSize)
  attr.needsUpdate = true
}

function markRangeDirty(
  attr: T.BufferAttribute | T.InstancedBufferAttribute | null,
  minIdx: number,
  maxIdx: number,
  activeCount: number,
  maxRanges = 32,
) {
  if (!attr || activeCount <= 0 || maxIdx < minIdx) return
  const endIdx = Math.min(maxIdx, activeCount - 1)
  if (endIdx < minIdx) return
  if (attr.updateRanges.length >= maxRanges) {
    attr.clearUpdateRanges()
    attr.addUpdateRange(0, activeCount * attr.itemSize)
  } else {
    attr.addUpdateRange(minIdx * attr.itemSize, (endIdx - minIdx + 1) * attr.itemSize)
  }
  attr.needsUpdate = true
}

export class Effects {
  audio = new AudioFX()
  lastDecalTile: WorldDecalTile | null = null
  lastImpactWeapon: WeaponImpactKind | null = null
  private atlas: WorldDecalAtlas
  private particles: Particle[] = []
  private particleCount = 0
  private casings: Casing[] = []
  private casingCount = 0
  private debris: DebrisChunk[] = []
  private debrisCount = 0
  private slabs: DebrisChunk[] = []
  private slabCount = 0
  private glassShards: DebrisChunk[] = []
  private glassShardCount = 0
  private chewZones: SurfaceChewZone[] = []
  private chewCursor = 0
  private smokes: SmokePuff[] = []
  private smokeCount = 0
  private smokeAlphas = new Float32Array(MAX_SMOKE)
  private smokeAlphaAttr: T.InstancedBufferAttribute
  private decalCursor = 0
  private decalCount = 0
  private decalTiles = new Float32Array(MAX_DECALS * 4)
  private decalGlows = new Float32Array(MAX_DECALS * 4)
  private decalClips = new Float32Array(MAX_DECALS * 4)
  private decalUvXforms = new Float32Array(MAX_DECALS * 4)
  private decalTileAttr: T.InstancedBufferAttribute
  private decalGlowAttr: T.InstancedBufferAttribute
  private decalClipAttr: T.InstancedBufferAttribute
  private decalUvXformAttr: T.InstancedBufferAttribute
  private decalStates: WorldDecalState[] = []
  private activeGlowDecalCount = 0
  private propDecals: PropDecalEntry[] = []
  private activePropGlowCount = 0
  private propCooledMat: T.MeshStandardMaterial | null = null
  private cube = new T.BoxGeometry(1, 1, 1)
  private casingGeo = new T.CylinderGeometry(0.011, 0.011, 0.048, 8)
  private debrisGeo = new T.DodecahedronGeometry(0.036, 0)
  private slabGeo = new T.BoxGeometry(0.24, 0.036, 0.2)
  private shardGeo = new T.ConeGeometry(0.055, 0.14, 3)
  private smokeGeo = new T.PlaneGeometry(1, 1)
  private decalGeo = new T.PlaneGeometry(1, 1)
  private particleMesh: T.InstancedMesh
  private casingMesh: T.InstancedMesh
  private debrisMesh: T.InstancedMesh
  private slabMesh: T.InstancedMesh
  private glassShardMesh: T.InstancedMesh
  private smokeMesh: T.InstancedMesh
  private decalMesh: T.InstancedMesh
  private flashLights: FlashLightSlot[] = []
  private saberWorldLight: T.PointLight
  readonly sectorAccentLights: T.PointLight[] = []
  private ball = new T.IcosahedronGeometry(0.112, 1)
  private tracerGeo = new T.BoxGeometry(0.036, 0.036, 0.56)
  private laserGeo = new T.BoxGeometry(1, 1, 1)
  private colors = new Map<number, T.MeshBasicMaterial>()
  private bolts: T.Mesh[] = []
  private lasers: LaserBeam[] = []
  private laserUsed = 0
  private grenadePool: GrenadeVisual[] = []
  private rocketPool: RocketVisual[] = []
  private bolterPool: BolterVisual[] = []
  private sawDiscPool: SawDiscVisual[] = []
  private slagPool: SlagVisual[] = []
  private sawPreviewRoot = new T.Group()
  private sawPreviewSegs: T.Mesh[] = []
  private sawPreviewNodes: T.Mesh[] = []
  private sawPreviewCutBar!: T.Mesh
  private sawPreviewMat!: T.MeshBasicMaterial
  private novaDronePool: NovaDroneVisual[] = []
  private singularityPool: SingularityVisual[] = []
  private heShockwaves: HeShockwaveSlot[] = []
  private novaSpheres: NovaSphereSlot[] = []
  private grenadePreviewRoot = new T.Group()
  private previewBeads!: T.InstancedMesh
  private previewBeadMat!: T.MeshBasicMaterial
  private previewRing!: T.Mesh
  private previewRingMat!: T.MeshBasicMaterial
  private previewCoreDot!: T.Mesh
  private previewCoreDotMat!: T.MeshBasicMaterial
  private previewNovaSphere!: T.Mesh
  private previewNovaSphereMat!: T.ShaderMaterial
  private previewLaserBeam!: T.Mesh
  private previewLaserMat!: T.MeshBasicMaterial
  private floorHeightAt: ((x: number, z: number, baseY?: number) => number) | null = null
  private floorHeightVersion: (() => number) | null = null
  private floorSamplerEpoch = 0
  // Pinned prototype materials keep compiled dynamic VFX WebGLPrograms alive (`usedTimes >= 1`)!
  private pinnedPrewarmMats: T.Material[] | null = null

  /** Reset pooled sector architectural accent PointLights to off (intensity = 0) without removing them from scene. */
  resetSectorAccentLights() {
    for (let i = 0; i < this.sectorAccentLights.length; i++) {
      this.sectorAccentLights[i].intensity = 0
    }
  }

  /** Optional dynamic crater floor sampler so explosion slabs/debris fall inside carved craters instead of hovering at y = 0! */
  setFloorHeightSampler(fn: ((x: number, z: number, baseY?: number) => number) | null, getVersion?: () => number) {
    this.floorHeightAt = fn
    this.floorHeightVersion = getVersion ?? null
    this.floorSamplerEpoch++
  }

  constructor(private scene: T.Scene) {
    this.atlas = getWorldDecalAtlas()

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
    this.particleMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.particleMesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(MAX_PARTICLES * 3),
      3,
    ).setUsage(T.DynamicDrawUsage)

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
    this.casingMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.casingMesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(MAX_CASINGS * 3),
      3,
    ).setUsage(T.DynamicDrawUsage)

    // Pooled physical impact rubble / steel chips / glass shards / sand clods (1 draw call, 0 scene.children growth!)
    this.debrisMesh = new T.InstancedMesh(
      this.debrisGeo,
      new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.58,
        metalness: 0.22,
        envMapIntensity: 1.0,
      }),
      MAX_DEBRIS,
    )
    this.debrisMesh.castShadow = false
    this.debrisMesh.receiveShadow = false
    this.debrisMesh.frustumCulled = false
    this.debrisMesh.count = 0
    this.debrisMesh.visible = false
    this.debrisMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.debrisMesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(MAX_DEBRIS * 3),
      3,
    ).setUsage(T.DynamicDrawUsage)

    // Pooled heavy wreckage slabs (torn crate panels, curved drum steel, broken concrete blocks)
    this.slabMesh = new T.InstancedMesh(
      this.slabGeo,
      new T.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.56,
        metalness: 0.34,
        envMapIntensity: 1.05,
      }),
      MAX_SLABS,
    )
    this.slabMesh.castShadow = true
    this.slabMesh.receiveShadow = false
    this.slabMesh.frustumCulled = false
    this.slabMesh.count = 0
    this.slabMesh.visible = false
    this.slabMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.slabMesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAX_SLABS * 3), 3).setUsage(
      T.DynamicDrawUsage,
    )

    // Pooled sparkling translucent glass shards for shattered observation panes & lamps
    this.glassShardMesh = new T.InstancedMesh(
      this.shardGeo,
      new T.MeshPhysicalMaterial({
        color: 0xdaf4ff,
        roughness: 0.08,
        metalness: 0.14,
        transparent: true,
        opacity: 0.78,
        reflectivity: 0.95,
        clearcoat: 1,
        envMapIntensity: 2.1,
      }),
      MAX_GLASS_SHARDS,
    )
    this.glassShardMesh.castShadow = false
    this.glassShardMesh.receiveShadow = false
    this.glassShardMesh.frustumCulled = false
    this.glassShardMesh.count = 0
    this.glassShardMesh.visible = false
    this.glassShardMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.glassShardMesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(MAX_GLASS_SHARDS * 3),
      3,
    ).setUsage(T.DynamicDrawUsage)

    // Pooled volumetric alpha-faded smoke & desert dust clouds (1 draw call, 0 scene.children growth!)
    this.smokeAlphaAttr = new T.InstancedBufferAttribute(this.smokeAlphas, 1).setUsage(T.DynamicDrawUsage)
    this.smokeGeo.setAttribute('aAlpha', this.smokeAlphaAttr)
    this.smokeMesh = new T.InstancedMesh(this.smokeGeo, createSmokeMaterial(), MAX_SMOKE)
    this.smokeMesh.castShadow = this.smokeMesh.receiveShadow = false
    this.smokeMesh.frustumCulled = false
    this.smokeMesh.count = 0
    this.smokeMesh.visible = false
    this.smokeMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.smokeMesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(MAX_SMOKE * 3),
      3,
    ).setUsage(T.DynamicDrawUsage)
    this.smokeMesh.renderOrder = 4

    // Pooled 20-tile PBR + surface-clipped + 3D-parallax + cooling HDR glow persistent world decals (1 draw call!)
    this.decalTileAttr = new T.InstancedBufferAttribute(this.decalTiles, 4).setUsage(T.DynamicDrawUsage)
    this.decalGlowAttr = new T.InstancedBufferAttribute(this.decalGlows, 4).setUsage(T.DynamicDrawUsage)
    this.decalClipAttr = new T.InstancedBufferAttribute(this.decalClips, 4).setUsage(T.DynamicDrawUsage)
    this.decalUvXformAttr = new T.InstancedBufferAttribute(this.decalUvXforms, 4).setUsage(T.DynamicDrawUsage)
    this.decalGeo.setAttribute('aTile', this.decalTileAttr)
    this.decalGeo.setAttribute('aGlow', this.decalGlowAttr)
    this.decalGeo.setAttribute('aClip', this.decalClipAttr)
    this.decalGeo.setAttribute('aUvXform', this.decalUvXformAttr)
    for (let i = 0; i < MAX_DECALS; i++) {
      const off = i * 4
      this.decalClips[off] = 0
      this.decalClips[off + 1] = 1
      this.decalClips[off + 2] = 0
      this.decalClips[off + 3] = 1
      this.decalUvXforms[off] = 1
      this.decalUvXforms[off + 1] = 0
      this.decalUvXforms[off + 2] = 0
      this.decalUvXforms[off + 3] = 1
      this.decalStates.push({
        active: false,
        hidden: true,
        clipped: false,
        ownerId: 0,
        worldY: 0,
        worldPos: new V(),
        tile: 'concrete_small',
        age: 0,
        duration: 1,
        startColor: 0,
        intensity: 0,
        flicker: false,
      })
    }
    this.decalMesh = new T.InstancedMesh(
      this.decalGeo,
      createInstancedDecalAtlasMaterial(this.atlas),
      MAX_DECALS,
    )
    this.decalMesh.castShadow = false
    this.decalMesh.receiveShadow = true
    this.decalMesh.frustumCulled = false
    this.decalMesh.count = 0
    this.decalMesh.visible = false
    this.decalMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.decalMesh.instanceColor = new T.InstancedBufferAttribute(
      new Float32Array(MAX_DECALS * 3),
      3,
    ).setUsage(T.DynamicDrawUsage)

    scene.add(
      this.particleMesh,
      this.casingMesh,
      this.debrisMesh,
      this.slabMesh,
      this.glassShardMesh,
      this.smokeMesh,
      this.decalMesh,
    )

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

    // Pre-allocate 2 permanent pooled sector architectural accent PointLights on the world scene
    // so switching between Sandbox, Compound & Ironspire Vault NEVER changes NUM_POINT_LIGHTS!
    if (!isSoftwareRenderMode()) {
      for (let i = 0; i < 2; i++) {
        const light = new T.PointLight(0xffffff, 0, 18, 1.55)
        light.castShadow = false
        scene.add(light)
        this.sectorAccentLights.push(light)
      }
    }

    // Pre-allocate pooled sniper telegraph lasers & frag grenade visuals so scene.children stays strictly bounded
    for (let i = 0; i < 8; i++) {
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
    const heBodyGeo = new T.CylinderGeometry(0.076, 0.076, 0.175, 8)
    const heBandGeo = new T.CylinderGeometry(0.081, 0.081, 0.038, 8)
    const novaOrbGeo = new T.IcosahedronGeometry(0.078, 2)
    const novaRingGeo = new T.TorusGeometry(0.084, 0.013, 6, 16)
    const bodyMat = new T.MeshStandardMaterial({ color: 0x3b4834, roughness: 0.56, metalness: 0.25 })
    const capMat = new T.MeshStandardMaterial({ color: 0x5c646b, roughness: 0.36, metalness: 0.72 })
    const heMat = new T.MeshStandardMaterial({ color: 0x222830, roughness: 0.46, metalness: 0.42 })
    const heBandMat = new T.MeshStandardMaterial({ color: 0xee6418, roughness: 0.38, metalness: 0.18 })
    const novaMat = new T.MeshStandardMaterial({ color: 0x1e2c3a, roughness: 0.24, metalness: 0.85 })
    for (let i = 0; i < 14; i++) {
      const root = new T.Group()
      const ledMat = lit(0xff3b22, 2.2)

      // 1. M-67 Frag visual
      const fragGroup = new T.Group()
      const body = new T.Mesh(bodyGeo, bodyMat)
      const cap = new T.Mesh(capGeo, capMat)
      cap.position.y = 0.09
      const led = new T.Mesh(ringGeo, ledMat)
      led.rotation.x = Math.PI / 2
      led.position.y = 0.035
      fragGroup.add(body, cap, led)

      // 2. M-99 High Explosive canister visual
      const heGroup = new T.Group()
      const heBody = new T.Mesh(heBodyGeo, heMat)
      const heBandTop = new T.Mesh(heBandGeo, heBandMat)
      heBandTop.position.y = 0.036
      const heBandBot = new T.Mesh(heBandGeo, heBandMat)
      heBandBot.position.y = -0.042
      const heCap = new T.Mesh(capGeo, capMat)
      heCap.position.y = 0.105
      const heLed = new T.Mesh(ringGeo, ledMat)
      heLed.rotation.x = Math.PI / 2
      heLed.position.y = 0.068
      heLed.scale.setScalar(1.16)
      heGroup.add(heBody, heBandTop, heBandBot, heCap, heLed)
      heGroup.visible = false

      // 3. M-1000 Forever War Nova orb visual
      const novaGroup = new T.Group()
      const novaOrb = new T.Mesh(novaOrbGeo, novaMat)
      const nRingA = new T.Mesh(novaRingGeo, ledMat)
      nRingA.rotation.x = Math.PI / 2
      const nRingB = new T.Mesh(novaRingGeo, ledMat)
      nRingB.rotation.y = Math.PI / 2
      novaGroup.add(novaOrb, nRingA, nRingB)
      novaGroup.visible = false

      root.add(fragGroup, heGroup, novaGroup)
      const halo = glow(root, 0xff3b1c, 0, 0.03, 0, 0.65, true)
      root.visible = false
      scene.add(root)
      this.grenadePool.push({ root, halo, led, ledMat, fragGroup, heGroup, novaGroup, inUse: false })
    }

    // Pre-allocate pooled HE Concussive Shockwave Domes & Ground Blast Rings (6 slots)
    const heDomeGeo = new T.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56)
    const heRingGeo = new T.RingGeometry(0.74, 1.0, 44)
    for (let i = 0; i < 6; i++) {
      const domeMat = new T.ShaderMaterial({
        uniforms: {
          uColor: { value: new T.Color(0xffcc88).multiplyScalar(2.2) },
          uOpacity: { value: 0 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalV;
          varying vec3 vViewDir;
          varying float vHeight;
          void main() {
            vHeight = clamp(position.y, 0.0, 1.0);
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
          varying float vHeight;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
            float rim = pow(1.0 - ndv, 2.2);
            float a = (rim * 0.9 + 0.1) * smoothstep(0.0, 0.12, vHeight) * uOpacity;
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
      const dome = new T.Mesh(heDomeGeo, domeMat)
      dome.visible = false
      dome.castShadow = dome.receiveShadow = false
      const ringMat = new T.MeshBasicMaterial({
        color: new T.Color(0xffb454).multiplyScalar(2.4),
        transparent: true,
        opacity: 0,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      const ring = new T.Mesh(heRingGeo, ringMat)
      ring.rotation.x = -Math.PI / 2
      ring.visible = false
      ring.castShadow = ring.receiveShadow = false
      scene.add(dome, ring)
      this.heShockwaves.push({
        dome,
        domeMat,
        ring,
        ringMat,
        active: false,
        age: 0,
        maxAge: 0.7,
        maxRadius: 8,
      })
    }

    // Pre-allocate pooled Forever War Nova Incandescent Vaporization Spheres (6 slots)
    const novaSphereGeo = new T.IcosahedronGeometry(1, 4)
    const novaRingWaveGeo = new T.RingGeometry(0.86, 1.0, 48)
    for (let i = 0; i < 6; i++) {
      const coreMat = new T.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uEnergy: { value: 1 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vNormalV;
          varying vec3 vViewDir;
          varying vec3 vPos;
          void main() {
            vPos = position;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vNormalV = normalize(normalMatrix * normal);
            vViewDir = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uEnergy;
          varying vec3 vNormalV;
          varying vec3 vViewDir;
          varying vec3 vPos;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
            float turb = sin(vPos.x * 9.0 + uTime * 14.0) * cos(vPos.y * 11.0 - uTime * 12.0) * sin(vPos.z * 10.0 + uTime * 9.0);
            float rim = pow(1.0 - ndv, 2.0);
            // Blinding white-hot fusion core with razor-crisp electric-cyan plasma boundary!
            vec3 whiteStar = vec3(3.8, 3.9, 4.2);
            vec3 cyanEdge = vec3(0.45, 2.45, 3.6);
            vec3 col = mix(whiteStar, cyanEdge, rim * 0.85 + 0.12 * turb);
            float alpha = clamp((0.78 + 0.22 * ndv + rim * 0.45) * uEnergy, 0.0, 1.0);
            if (alpha < 0.01) discard;
            gl_FragColor = vec4(col * uEnergy, alpha);
          }
        `,
        transparent: true,
        side: T.DoubleSide,
        depthWrite: false,
        toneMapped: false,
      })
      const core = new T.Mesh(novaSphereGeo, coreMat)
      core.visible = false
      core.castShadow = core.receiveShadow = false

      const coronaMat = new T.ShaderMaterial({
        uniforms: {
          uEnergy: { value: 1 },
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
          uniform float uEnergy;
          varying vec3 vNormalV;
          varying vec3 vViewDir;
          void main() {
            float ndv = clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0);
            float rim = pow(1.0 - ndv, 3.2);
            float a = rim * 0.92 * uEnergy;
            if (a < 0.01) discard;
            gl_FragColor = vec4(vec3(0.55, 2.6, 3.8) * uEnergy, a);
          }
        `,
        transparent: true,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      const corona = new T.Mesh(novaSphereGeo, coronaMat)
      corona.visible = false
      corona.castShadow = corona.receiveShadow = false

      const ringMat = new T.MeshBasicMaterial({
        color: new T.Color(0x6cf6ff).multiplyScalar(2.6),
        transparent: true,
        opacity: 0,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      const ring = new T.Mesh(novaRingWaveGeo, ringMat)
      ring.rotation.x = -Math.PI / 2
      ring.visible = false
      ring.castShadow = ring.receiveShadow = false

      scene.add(core, corona, ring)
      this.novaSpheres.push({
        core,
        coreMat,
        corona,
        coronaMat,
        ring,
        ringMat,
        active: false,
        age: 0,
        holdEnd: 0.72,
        maxAge: 1.35,
        radius: 4.5,
      })
    }

    // Pre-allocate pooled 3D Grenade Throw Trajectory Arc + Landing Blast Preview Ring/Sphere
    this.previewBeadMat = new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewBeads = new T.InstancedMesh(new T.SphereGeometry(0.036, 8, 6), this.previewBeadMat, 48)
    this.previewBeads.castShadow = this.previewBeads.receiveShadow = false
    this.previewBeads.frustumCulled = false
    this.previewBeads.count = 0

    this.previewRingMat = new T.MeshBasicMaterial({
      color: 0xff7b24,
      transparent: true,
      opacity: 0.72,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewRing = new T.Mesh(new T.RingGeometry(0.92, 1.0, 44), this.previewRingMat)
    this.previewRing.rotation.x = -Math.PI / 2
    this.previewRing.castShadow = this.previewRing.receiveShadow = false

    this.previewCoreDotMat = new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.88,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewCoreDot = new T.Mesh(new T.RingGeometry(0.08, 0.24, 24), this.previewCoreDotMat)
    this.previewCoreDot.rotation.x = -Math.PI / 2
    this.previewCoreDot.castShadow = this.previewCoreDot.receiveShadow = false

    this.previewNovaSphereMat = new T.ShaderMaterial({
      uniforms: {
        uColor: { value: new T.Color(0x5cf4ff).multiplyScalar(1.8) },
        uOpacity: { value: 0.42 },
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
          float rim = pow(1.0 - ndv, 3.1);
          float a = (rim * 0.92 + 0.025) * uOpacity;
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

    this.previewLaserMat = new T.MeshBasicMaterial({
      color: new T.Color(0x5cf4ff).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.72,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    this.previewLaserBeam = new T.Mesh(
      new T.CylinderGeometry(0.012, 0.012, 1, 6, 1, true),
      this.previewLaserMat,
    )
    this.previewLaserBeam.castShadow = this.previewLaserBeam.receiveShadow = false
    this.previewLaserBeam.visible = false

    this.grenadePreviewRoot.add(
      this.previewBeads,
      this.previewRing,
      this.previewCoreDot,
      this.previewNovaSphere,
      this.previewLaserBeam,
    )
    this.grenadePreviewRoot.visible = false
    scene.add(this.grenadePreviewRoot)

    // Pre-allocate pooled Fast Tactical Strike Drones (Nova & HE) + target lock beacons (12 slots, zero scene.children leaks!)
    const beaconShaftGeo = new T.CylinderGeometry(0.08, 0.42, 26, 12, 1, true)
    beaconShaftGeo.userData.shared = true
    const beaconRingGeo = new T.RingGeometry(0.84, 1.0, 36)
    beaconRingGeo.userData.shared = true
    for (let i = 0; i < 12; i++) {
      const built = novaDrone(false)
      built.root.visible = false
      const beaconGroup = new T.Group()
      const beaconMat = new T.MeshBasicMaterial({
        color: new T.Color(0x5cf4ff).multiplyScalar(2.4),
        transparent: true,
        opacity: 0.45,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      })
      const beaconShaft = new T.Mesh(beaconShaftGeo, beaconMat)
      beaconShaft.position.y = 13
      beaconShaft.castShadow = beaconShaft.receiveShadow = false
      const beaconRing = new T.Mesh(beaconRingGeo, beaconMat)
      beaconRing.rotation.x = -Math.PI / 2
      beaconRing.position.y = 0.08
      beaconRing.castShadow = beaconRing.receiveShadow = false
      beaconGroup.add(beaconShaft, beaconRing)
      beaconGroup.visible = false
      scene.add(built.root, beaconGroup)
      this.novaDronePool.push({
        root: built.root,
        coreMat: built.coreMat,
        plume: built.plume,
        plumeMat: built.plumeMat,
        halo: built.halo,
        noseGlow: built.noseGlow,
        beaconGroup,
        beaconShaft,
        beaconRing,
        beaconMat,
        inUse: false,
      })
    }

    // Pre-allocate pooled high-velocity HE rockets (shared geometries, zero scene leaks!)
    const rkBodyGeo = new T.CylinderGeometry(0.044, 0.046, 0.42, 8)
    rkBodyGeo.rotateX(Math.PI / 2)
    const rkNoseGeo = new T.ConeGeometry(0.044, 0.14, 8)
    rkNoseGeo.rotateX(Math.PI / 2)
    const rkFinGeo = new T.BoxGeometry(0.16, 0.012, 0.09)
    const rkPlumeGeo = new T.ConeGeometry(0.068, 0.44, 8)
    rkPlumeGeo.rotateX(-Math.PI / 2)
    const rkBodyMat = new T.MeshStandardMaterial({ color: 0x3b4436, roughness: 0.48, metalness: 0.38 })
    const rkNoseMat = new T.MeshStandardMaterial({ color: 0xc8341c, roughness: 0.42, metalness: 0.25 })
    const rkFinMat = new T.MeshStandardMaterial({ color: 0x22272c, roughness: 0.5, metalness: 0.65 })
    for (let i = 0; i < 10; i++) {
      const root = new T.Group()
      const body = new T.Mesh(rkBodyGeo, rkBodyMat)
      const nose = new T.Mesh(rkNoseGeo, rkNoseMat)
      nose.position.z = 0.28
      const finH = new T.Mesh(rkFinGeo, rkFinMat)
      finH.position.z = -0.17
      const finV = new T.Mesh(rkFinGeo, rkFinMat)
      finV.rotation.z = Math.PI / 2
      finV.position.z = -0.17
      const plumeMat = lit(0xffaa38, 2.8)
      const plume = new T.Mesh(rkPlumeGeo, plumeMat)
      plume.position.z = -0.4
      plume.castShadow = false
      root.add(body, nose, finH, finV, plume)
      const halo = glow(root, 0xff7422, 0, 0, -0.24, 1.35)
      root.visible = false
      scene.add(root)
      this.rocketPool.push({ root, plume, plumeMat, halo, inUse: false })
    }

    // Pre-allocate pooled 18mm Gyrojet Bolter micro-RPG slugs (sleek brass-and-steel shell + incandescent motor plume)
    const blBodyGeo = new T.CylinderGeometry(0.022, 0.024, 0.16, 8)
    blBodyGeo.rotateX(Math.PI / 2)
    const blTipGeo = new T.ConeGeometry(0.022, 0.065, 8)
    blTipGeo.rotateX(Math.PI / 2)
    const blPlumeGeo = new T.ConeGeometry(0.036, 0.24, 7)
    blPlumeGeo.rotateX(-Math.PI / 2)
    const blBodyMat = new T.MeshStandardMaterial({ color: 0xc89a42, roughness: 0.28, metalness: 0.85 })
    const blTipMat = new T.MeshStandardMaterial({ color: 0xd4381c, roughness: 0.36, metalness: 0.45 })
    const blPlumeMat = new T.MeshBasicMaterial({
      color: new T.Color(0xffb848).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.92,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    for (let i = 0; i < 10; i++) {
      const root = new T.Group()
      const body = new T.Mesh(blBodyGeo, blBodyMat)
      const tip = new T.Mesh(blTipGeo, blTipMat)
      tip.position.z = 0.11
      const plume = new T.Mesh(blPlumeGeo, blPlumeMat)
      plume.position.z = -0.18
      root.add(body, tip, plume)
      const halo = glow(root, 0xff8424, 0, 0, -0.1, 0.42)
      root.visible = false
      scene.add(root)
      this.bolterPool.push({ root, plume, halo, inUse: false })
    }

    // Pre-allocate pooled M-77 Sawblade spinning monomolecular disc projectiles (visible in Bullet Time!)
    for (let i = 0; i < 10; i++) {
      const root = new T.Group()
      const disc = buildSawDiscMesh(0.165, true)
      root.add(disc)
      const halo = glow(root, 0xff7830, 0, 0, 0, 0.52)
      root.visible = false
      scene.add(root)
      this.sawDiscPool.push({ root, disc, halo, inUse: false })
    }

    // Pre-allocate pooled SG-12 Dragon's Breath incandescent molten magnesium slag bolts
    const slagGeo = new T.OctahedronGeometry(0.036, 0)
    const slagMat = new T.MeshBasicMaterial({
      color: new T.Color(0xfff0aa).multiplyScalar(3.4),
      toneMapped: false,
    })
    for (let i = 0; i < 28; i++) {
      const root = new T.Group()
      const core = new T.Mesh(slagGeo, slagMat)
      root.add(core)
      const halo = glow(root, 0xff9a24, 0, 0, 0, 0.34)
      root.visible = false
      scene.add(root)
      this.slagPool.push({ root, core, halo, inUse: false })
    }

    // Pre-allocate M-77 Sawblade RMB ADS 3-bounce holographic ricochet laser preview
    this.sawPreviewMat = new T.MeshBasicMaterial({
      color: new T.Color(0xff6c38).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.72,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const sawSegGeo = new T.BoxGeometry(0.011, 0.011, 1)
    const sawNodeGeo = new T.TorusGeometry(0.11, 0.016, 6, 18)
    for (let i = 0; i < 4; i++) {
      const seg = new T.Mesh(sawSegGeo, this.sawPreviewMat)
      seg.visible = false
      seg.frustumCulled = false
      this.sawPreviewRoot.add(seg)
      this.sawPreviewSegs.push(seg)
    }
    for (let i = 0; i < 3; i++) {
      const node = new T.Mesh(sawNodeGeo, this.sawPreviewMat)
      node.visible = false
      node.frustumCulled = false
      this.sawPreviewRoot.add(node)
      this.sawPreviewNodes.push(node)
    }
    // Glowing cutting-plane bar projected onto the first aim hit showing HORIZ / DIAG / VERT cut line!
    this.sawPreviewCutBar = new T.Mesh(new T.BoxGeometry(0.46, 0.016, 0.016), this.sawPreviewMat)
    this.sawPreviewCutBar.visible = false
    this.sawPreviewCutBar.frustumCulled = false
    this.sawPreviewRoot.add(this.sawPreviewCutBar)
    this.sawPreviewRoot.visible = false
    scene.add(this.sawPreviewRoot)

    // Pre-allocate pooled M-90 Singularity Micro-Black-Hole visuals (dark event horizon + dual spinning accretion rings;
    // world lighting reuses permanent flashLights pool so NUM_POINT_LIGHTS stays strictly constant with zero shader recompiles!)
    const sCoreGeo = new T.SphereGeometry(0.42, 16, 12)
    const sCoronaGeo = new T.SphereGeometry(0.62, 16, 12)
    const sRingAGeo = new T.TorusGeometry(1.12, 0.052, 8, 28)
    const sRingBGeo = new T.TorusGeometry(0.86, 0.036, 8, 24)
    const sCoreMat = new T.MeshBasicMaterial({ color: 0x04010a })
    const sCoronaMat = new T.MeshBasicMaterial({
      color: new T.Color(0x9a3cff).multiplyScalar(1.8),
      transparent: true,
      opacity: 0.55,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.BackSide,
      toneMapped: false,
    })
    const sRingAMat = new T.MeshBasicMaterial({
      color: new T.Color(0xd26eff).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.85,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const sRingBMat = new T.MeshBasicMaterial({
      color: new T.Color(0x6af0ff).multiplyScalar(2.0),
      transparent: true,
      opacity: 0.72,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    for (let i = 0; i < 4; i++) {
      const root = new T.Group()
      const core = new T.Mesh(sCoreGeo, sCoreMat)
      const corona = new T.Mesh(sCoronaGeo, sCoronaMat)
      const ringA = new T.Mesh(sRingAGeo, sRingAMat)
      const ringB = new T.Mesh(sRingBGeo, sRingBMat)
      ringA.rotation.x = Math.PI * 0.36
      ringB.rotation.set(Math.PI * 0.68, 0.5, 0.4)
      const halo = glow(root, 0xa848ff, 0, 0, 0, 2.8)
      root.add(core, corona, ringA, ringB)
      root.visible = false
      scene.add(root)
      this.singularityPool.push({ root, core, corona, ringA, ringB, halo, inUse: false })
    }
  }

  private paint(color: number) {
    if (!this.colors.has(color)) this.colors.set(color, lit(color, 2.1))
    return this.colors.get(color)!
  }

  bolt(pos: Vec, hostile: boolean, friendly = false) {
    const kindKey = friendly ? 'friendly' : hostile ? 'hostile' : 'arc'
    const obj =
      this.bolts.find((b) => !b.visible && b.userData.boltKind === kindKey) ?? this.newBolt(hostile, friendly)
    obj.position.copy(pos)
    obj.visible = true
    return obj
  }

  private newBolt(hostile: boolean, friendly = false) {
    const isTracer = hostile || friendly
    const b = mesh(
      this.scene,
      isTracer ? this.tracerGeo : this.ball,
      this.paint(friendly ? 0x8ef8ff : hostile ? 0xffe49c : 0xb1ffff),
    )
    b.castShadow = false
    b.userData.hostile = isTracer
    b.userData.boltKind = friendly ? 'friendly' : hostile ? 'hostile' : 'arc'
    if (friendly) {
      glow(b, 0x3ef2ff, 0, 0, 0, 0.54)
    } else if (hostile) {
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

  /** Spawn tumbling 3D surface debris (concrete rubble, metal paint flakes, glass shards, sand pebbles) */
  spawnDebris(pos: Vec, normal: Vec, color: number, count: number, speed = 4.5, scale = 1, floorY = 0.03) {
    let minIdx = MAX_DEBRIS
    let maxIdx = -1
    const baseFloor = Math.min(pos.y, floorY + 0.03)
    for (let i = 0; i < count; i++) {
      let idx: number
      if (this.debrisCount < MAX_DEBRIS) {
        idx = this.debrisCount++
        if (idx === this.debris.length) {
          this.debris.push({
            pos: new V(),
            vel: new V(),
            rot: new V(),
            euler: new T.Euler(),
            scale: new V(1, 1, 1),
            ttl: 0,
            bounces: 0,
            floorY: 0.03,
            groundVer: -1,
          })
        }
      } else {
        idx = 0
        let minTtl = this.debris[0].ttl
        for (let k = 1; k < MAX_DEBRIS; k++) {
          if (this.debris[k].ttl < minTtl) {
            minTtl = this.debris[k].ttl
            idx = k
          }
        }
      }
      const d = this.debris[idx]
      d.pos.copy(pos).addScaledVector(normal, 0.03)
      d.vel
        .copy(normal)
        .addScaledVector(_fxRandDir.randomDirection(), 0.85)
        .normalize()
        .multiplyScalar(speed * (0.4 + Math.random() * 0.85))
      d.vel.y += 1.4 + Math.random() * 1.8
      d.rot.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18)
      d.euler.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
      d.ttl = 2.6 + Math.random() * 2.2
      d.bounces = 0
      d.floorY = baseFloor
      d.groundVer = -1
      const sc = scale * (0.55 + Math.random() * 0.85)
      d.scale.set(sc * (0.7 + Math.random() * 0.6), sc * (0.45 + Math.random() * 0.6), sc)
      _dummy.position.copy(d.pos)
      _dummy.rotation.copy(d.euler)
      _dummy.scale.copy(d.scale)
      _dummy.updateMatrix()
      this.debrisMesh.setMatrixAt(idx, _dummy.matrix)
      _color.setHex(color).multiplyScalar(0.85 + Math.random() * 0.3)
      this.debrisMesh.setColorAt(idx, _color)
      if (idx < minIdx) minIdx = idx
      if (idx > maxIdx) maxIdx = idx
    }
    if (count > 0) {
      markRangeDirty(this.debrisMesh.instanceMatrix, minIdx, maxIdx, this.debrisCount)
      markRangeDirty(this.debrisMesh.instanceColor, minIdx, maxIdx, this.debrisCount)
      this.debrisMesh.count = this.debrisCount
      this.debrisMesh.visible = true
    }
  }

  /** Spawn tumbling flat wreckage slabs (crate panels, curved drum steel, concrete barrier blocks, molten cleaved halves) */
  spawnSlabs(
    pos: Vec,
    dir: Vec,
    colors: readonly number[],
    count: number,
    speed = 5.4,
    scale = 1,
    spread = 0.95,
    floorY = 0.045,
  ) {
    let minIdx = MAX_SLABS
    let maxIdx = -1
    const baseFloor = Math.min(pos.y, floorY + 0.045)
    for (let i = 0; i < count; i++) {
      let idx: number
      if (this.slabCount < MAX_SLABS) {
        idx = this.slabCount++
        if (idx === this.slabs.length) {
          this.slabs.push({
            pos: new V(),
            vel: new V(),
            rot: new V(),
            euler: new T.Euler(),
            scale: new V(1, 1, 1),
            ttl: 0,
            bounces: 0,
            floorY: 0.045,
            groundVer: -1,
          })
        }
      } else {
        idx = 0
        let minTtl = this.slabs[0].ttl
        for (let k = 1; k < MAX_SLABS; k++) {
          if (this.slabs[k].ttl < minTtl) {
            minTtl = this.slabs[k].ttl
            idx = k
          }
        }
      }
      const d = this.slabs[idx]
      d.pos.set(
        pos.x + (Math.random() - 0.5) * 0.36,
        pos.y + (Math.random() - 0.3) * 0.32,
        pos.z + (Math.random() - 0.5) * 0.36,
      )
      d.vel
        .copy(dir)
        .addScaledVector(_fxRandDir.randomDirection(), spread)
        .normalize()
        .multiplyScalar(speed * (0.45 + Math.random() * 0.9))
      d.vel.y += 1.6 + Math.random() * 2.6
      d.rot.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14)
      d.euler.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
      d.ttl = 5.5 + Math.random() * 3.5
      d.bounces = 0
      d.floorY = baseFloor
      d.groundVer = -1
      const sc = scale * (0.65 + Math.random() * 0.75)
      d.scale.set(
        sc * (0.8 + Math.random() * 0.75),
        sc * (0.7 + Math.random() * 0.65),
        sc * (0.75 + Math.random() * 0.7),
      )
      _dummy.position.copy(d.pos)
      _dummy.rotation.copy(d.euler)
      _dummy.scale.copy(d.scale)
      _dummy.updateMatrix()
      this.slabMesh.setMatrixAt(idx, _dummy.matrix)
      const colHex = colors[i % colors.length]
      _color.setHex(colHex).multiplyScalar(0.88 + Math.random() * 0.24)
      this.slabMesh.setColorAt(idx, _color)
      if (idx < minIdx) minIdx = idx
      if (idx > maxIdx) maxIdx = idx
    }
    if (count > 0) {
      markRangeDirty(this.slabMesh.instanceMatrix, minIdx, maxIdx, this.slabCount)
      markRangeDirty(this.slabMesh.instanceColor, minIdx, maxIdx, this.slabCount)
      this.slabMesh.count = this.slabCount
      this.slabMesh.visible = true
    }
  }

  /** Spawn glittering tumbling translucent glass shards (shattered bunker observation windows & popped lamps) */
  spawnGlassShards(pos: Vec, dir: Vec, count: number, speed = 4.6, scale = 1, floorY = 0.025) {
    let minIdx = MAX_GLASS_SHARDS
    let maxIdx = -1
    const baseFloor = Math.min(pos.y, floorY + 0.025)
    for (let i = 0; i < count; i++) {
      let idx: number
      if (this.glassShardCount < MAX_GLASS_SHARDS) {
        idx = this.glassShardCount++
        if (idx === this.glassShards.length) {
          this.glassShards.push({
            pos: new V(),
            vel: new V(),
            rot: new V(),
            euler: new T.Euler(),
            scale: new V(1, 1, 1),
            ttl: 0,
            bounces: 0,
            floorY: 0.025,
            groundVer: -1,
          })
        }
      } else {
        idx = 0
        let minTtl = this.glassShards[0].ttl
        for (let k = 1; k < MAX_GLASS_SHARDS; k++) {
          if (this.glassShards[k].ttl < minTtl) {
            minTtl = this.glassShards[k].ttl
            idx = k
          }
        }
      }
      const d = this.glassShards[idx]
      d.pos.set(
        pos.x + (Math.random() - 0.5) * 0.52,
        pos.y + (Math.random() - 0.5) * 0.52,
        pos.z + (Math.random() - 0.5) * 0.22,
      )
      d.vel
        .copy(dir)
        .addScaledVector(_fxRandDir.randomDirection(), 0.9)
        .normalize()
        .multiplyScalar(speed * (0.35 + Math.random() * 0.9))
      d.vel.y += 0.6 + Math.random() * 1.9
      d.rot.set((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22)
      d.euler.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
      d.ttl = 4.2 + Math.random() * 2.5
      d.bounces = 0
      d.floorY = baseFloor
      d.groundVer = -1
      const sc = scale * (0.65 + Math.random() * 0.95)
      d.scale.set(sc * 0.9, sc * (0.8 + Math.random() * 0.6), sc * 0.28)
      _dummy.position.copy(d.pos)
      _dummy.rotation.copy(d.euler)
      _dummy.scale.copy(d.scale)
      _dummy.updateMatrix()
      this.glassShardMesh.setMatrixAt(idx, _dummy.matrix)
      _color.setHex(i % 3 === 0 ? 0xeefaff : 0xaad8ec)
      this.glassShardMesh.setColorAt(idx, _color)
      if (idx < minIdx) minIdx = idx
      if (idx > maxIdx) maxIdx = idx
    }
    if (count > 0) {
      markRangeDirty(this.glassShardMesh.instanceMatrix, minIdx, maxIdx, this.glassShardCount)
      markRangeDirty(this.glassShardMesh.instanceColor, minIdx, maxIdx, this.glassShardCount)
      this.glassShardMesh.count = this.glassShardCount
      this.glassShardMesh.visible = true
    }
  }

  /** Spawn sparkling crystalline ice chunks & shards (Cryo-Stasis statue chip or full shatter!) */
  spawnIceShards(
    pos: Vec,
    dir: Vec,
    count: number,
    speed = 6.2,
    scale = 1.25,
    spreadBox: readonly [number, number, number] = [0.46, 0.92, 0.42],
    floorY = 0.025,
  ) {
    let minIdx = MAX_GLASS_SHARDS
    let maxIdx = -1
    const baseFloor = Math.min(pos.y, floorY + 0.025)
    for (let i = 0; i < count; i++) {
      let idx: number
      if (this.glassShardCount < MAX_GLASS_SHARDS) {
        idx = this.glassShardCount++
        if (idx === this.glassShards.length) {
          this.glassShards.push({
            pos: new V(),
            vel: new V(),
            rot: new V(),
            euler: new T.Euler(),
            scale: new V(1, 1, 1),
            ttl: 0,
            bounces: 0,
            floorY: 0.025,
            groundVer: -1,
          })
        }
      } else {
        idx = 0
        let minTtl = this.glassShards[0].ttl
        for (let k = 1; k < MAX_GLASS_SHARDS; k++) {
          if (this.glassShards[k].ttl < minTtl) {
            minTtl = this.glassShards[k].ttl
            idx = k
          }
        }
      }
      const d = this.glassShards[idx]
      d.pos.set(
        pos.x + (Math.random() - 0.5) * spreadBox[0],
        pos.y + (Math.random() - 0.5) * spreadBox[1],
        pos.z + (Math.random() - 0.5) * spreadBox[2],
      )
      _fxRandDir.randomDirection()
      d.vel
        .copy(dir)
        .addScaledVector(_fxRandDir, 1.15)
        .normalize()
        .multiplyScalar(speed * (0.38 + Math.random() * 0.95))
      d.vel.y += 1.2 + Math.random() * 2.6
      d.rot.set((Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24, (Math.random() - 0.5) * 24)
      d.euler.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
      d.ttl = 5.0 + Math.random() * 3.0
      d.bounces = 0
      d.floorY = baseFloor
      d.groundVer = -1
      const sc = scale * (0.65 + Math.random() * 1.1)
      d.scale.set(sc * (0.75 + Math.random() * 0.5), sc * (0.85 + Math.random() * 0.75), sc * 0.58)
      _dummy.position.copy(d.pos)
      _dummy.rotation.copy(d.euler)
      _dummy.scale.copy(d.scale)
      _dummy.updateMatrix()
      this.glassShardMesh.setMatrixAt(idx, _dummy.matrix)
      _color.setHex(i % 3 === 0 ? 0xf2feff : i % 3 === 1 ? 0x90f2ff : 0x52d4ff)
      this.glassShardMesh.setColorAt(idx, _color)
      if (idx < minIdx) minIdx = idx
      if (idx > maxIdx) maxIdx = idx
    }
    if (count > 0) {
      markRangeDirty(this.glassShardMesh.instanceMatrix, minIdx, maxIdx, this.glassShardCount)
      markRangeDirty(this.glassShardMesh.instanceColor, minIdx, maxIdx, this.glassShardCount)
      this.glassShardMesh.count = this.glassShardCount
      this.glassShardMesh.visible = true
    }
  }

  /** Heavy rubble cascade & dust cloud when a concrete Jersey barrier degrades or collapses */
  barrierCrumbleVfx(pos: Vec, normal: Vec, stage: number, thermal: boolean) {
    const heavy = stage >= 2
    const slabCols = thermal
      ? [0x26201c, 0x8d867b, 0xff7c18]
      : stage === 1
        ? [0xcec3b0, 0xa8a093, 0xe65c19]
        : [0xa8a093, 0x7b746b, 0xcec3b0, 0x5c3624]
    this.spawnSlabs(pos, normal, slabCols, heavy ? 12 : 6, heavy ? 5.8 : 4.2, heavy ? 1.15 : 0.78, 1.15)
    this.spawnDebris(pos, normal, 0xbab2a5, heavy ? 16 : 8, heavy ? 6.2 : 4.4, heavy ? 1.25 : 0.85)
    if (heavy) {
      this.burst(pos, thermal ? 0xff8c24 : 0xffd28a, thermal ? 18 : 10, 5.6)
    }
    const puffs = heavy ? 7 : 3
    for (let i = 0; i < puffs; i++) {
      this.smoke(
        pos
          .clone()
          .add(new V((Math.random() - 0.5) * 0.7, 0.1 + Math.random() * 0.45, (Math.random() - 0.5) * 0.5)),
        normal
          .clone()
          .multiplyScalar(0.8 + Math.random() * 1.4)
          .add(new V((Math.random() - 0.5) * 1.8, 0.65 + Math.random() * 1.1, (Math.random() - 0.5) * 1.8)),
        {
          color: thermal && i < 2 ? 0x2a221d : i % 2 === 0 ? 0xd4ccbe : 0xb6aea0,
          size: heavy ? 0.44 : 0.28,
          grow: heavy ? 1.45 : 0.85,
          life: heavy ? 1.35 + Math.random() * 0.45 : 0.85 + Math.random() * 0.3,
          opacity: heavy ? 0.58 : 0.42,
          rise: 0.35,
        },
      )
    }
    this.audio.concreteCrumble(heavy, pos)
  }

  /** Crystalline shard rain & sound when bunker observation glass cracks or shatters completely open */
  glassShatterVfx(pos: Vec, normal: Vec, fullShatter: boolean) {
    this.spawnGlassShards(
      pos,
      normal,
      fullShatter ? 22 : 7,
      fullShatter ? 4.8 : 3.2,
      fullShatter ? 1.1 : 0.68,
    )
    this.burst(pos, 0xe8faff, fullShatter ? 14 : 6, 4.4)
    this.audio.glassBreak(fullShatter, pos)
  }

  /** Whole-frame structural blowout: flying dark metal mullion bars, glass rain & sparks when a window frame loses support or takes HE blast! */
  windowFrameCollapseVfx(
    pos: Vec,
    normal: Vec,
    width: number,
    height: number,
    hadGlass: boolean,
    blastDir?: Vec,
  ) {
    const outDir = blastDir && blastDir.lengthSq() > 1e-4 ? blastDir : normal
    const frameCount = Math.min(10, Math.max(6, Math.round((width + height) * 2.1)))
    this.spawnSlabs(pos, outDir, [0x161d25, 0x26303a, 0x45525e], frameCount, 5.4, 0.86, 1.05)
    this.spawnDebris(pos, outDir, 0x2a3138, 10, 4.8, 0.78)
    this.burst(pos, 0xffd28a, 10, 4.6)
    if (hadGlass) {
      this.spawnGlassShards(pos, outDir, 22, 5.6, 1.15)
      this.audio.glassBreak(true, pos)
    }
    this.audio.metalTear(pos)
  }

  /** Structural collapse cascade: tumbling masonry/steel slabs, dust plume & rumble when unsupported roofs, walls, beams or towers give way! */
  structureCollapseVfx(center: Vec, size: Vec, material: 'concrete' | 'metal') {
    const vol = size.x * size.y * size.z
    const scale = Math.min(1.65, Math.max(0.75, Math.cbrt(Math.max(0.5, vol)) * 0.45))
    const slabCount = Math.min(14, Math.max(5, Math.round(scale * 9)))
    const cols =
      material === 'metal'
        ? [0x3a4046, 0x52606b, 0x1b1f24, 0xc64e1c]
        : [0x7c756c, 0x58524b, 0x2a2420, 0x5c3624]
    const downOut = new V((Math.random() - 0.5) * 0.6, -0.35, (Math.random() - 0.5) * 0.6).normalize()
    this.spawnSlabs(center, downOut, cols, slabCount, 5.2, scale, 1.25)
    this.spawnDebris(
      center,
      downOut,
      material === 'metal' ? 0x3a4046 : 0xb2aaa0,
      Math.round(slabCount * 1.1),
      5.6,
      scale,
    )
    const puffs = Math.min(7, Math.max(3, Math.round(scale * 4)))
    for (let i = 0; i < puffs; i++) {
      this.smoke(
        center
          .clone()
          .add(
            new V(
              (Math.random() - 0.5) * Math.min(4.0, size.x * 0.65),
              (Math.random() - 0.5) * Math.min(2.0, size.y * 0.45),
              (Math.random() - 0.5) * Math.min(4.0, size.z * 0.65),
            ),
          ),
        new V((Math.random() - 0.5) * 2.2, 0.7 + Math.random() * 1.3, (Math.random() - 0.5) * 2.2),
        {
          color: material === 'metal' && i === 0 ? 0x2d3136 : i % 2 === 0 ? 0xc8bfb2 : 0x9c9386,
          size: 0.42 * scale,
          grow: 1.55 * scale,
          life: 1.3 + Math.random() * 0.55,
          opacity: 0.56,
          rise: 0.42,
        },
      )
    }
    if (material === 'metal') this.audio.metalTear(center)
    this.audio.concreteCrumble(true, center)
  }

  /** Electrical ballast spark waterfall & shattered bulb spray when a floodlight or aviation beacon is shot out */
  fixturePopVfx(pos: Vec) {
    this.flashLight(pos, 0x9cf4ff, 7.5, 10, 0.14)
    this.burst(pos, 0x86f4ff, 22, 6.8)
    this.burst(pos, 0xffe494, 16, 5.4)
    this.spawnGlassShards(pos, new V(0, -0.5, 0.6).normalize(), 12, 3.8, 0.72)
    for (let i = 0; i < 3; i++) {
      this.smoke(
        pos.clone().add(new V((Math.random() - 0.5) * 0.25, 0, (Math.random() - 0.5) * 0.25)),
        new V((Math.random() - 0.5) * 0.9, 0.75 + Math.random() * 0.6, (Math.random() - 0.5) * 0.9),
        { color: 0x26282c, size: 0.24, grow: 0.78, life: 1.05, opacity: 0.48, rise: 0.65 },
      )
    }
    this.audio.lampPop(pos)
  }

  /** Dramatic weapon-differentiated supply crate destruction (shattered metal panels vs glowing molten cleave!) */
  crateDestroyVfx(pos: Vec, dir: Vec, mode: 'kinetic' | 'thermal' | 'blade') {
    const isTherm = mode === 'thermal'
    const cols = isTherm
      ? [0x241d1a, 0xff881e, 0x4d5963, 0x2f3c46]
      : [0x4d5963, 0x2f3c46, 0x7c868d, 0xeb9f18, 0x4b533e]
    this.spawnSlabs(pos, dir, cols, isTherm ? 12 : 16, isTherm ? 5.2 : 6.8, isTherm ? 1.2 : 1.12, 1.1)
    this.spawnDebris(pos, dir, isTherm ? 0xff7c18 : 0x52606b, 14, 5.8, 1.05)
    this.burst(pos, isTherm ? 0xff8c24 : 0xffd272, isTherm ? 28 : 20, 6.8)
    if (isTherm) this.flashLight(pos, 0xff8a20, 7.2, 10, 0.16)
    for (let i = 0; i < 6; i++) {
      this.smoke(
        pos
          .clone()
          .add(new V((Math.random() - 0.5) * 0.6, (Math.random() - 0.3) * 0.5, (Math.random() - 0.5) * 0.6)),
        dir
          .clone()
          .multiplyScalar(1.2 + Math.random() * 1.6)
          .add(new V((Math.random() - 0.5) * 2.2, 0.8 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2)),
        {
          color: isTherm ? (i < 3 ? 0x221b18 : 0x3b2c24) : i % 2 === 0 ? 0xc2b8a8 : 0x626668,
          size: 0.38,
          grow: 1.25,
          life: 1.15 + Math.random() * 0.4,
          opacity: 0.52,
          rise: isTherm ? 0.72 : 0.4,
        },
      )
    }
    this.audio.metalTear(pos)
  }

  /** Catastrophic secondary pressurized fuel drum fireball explosion! */
  barrelExplosionVfx(pos: Vec, floorY = 0, skipGroundDecal = false, floorNormal?: Vec) {
    this.flashLight(pos, 0xff8c1c, 22, 22, 0.34)
    this.burst(pos, 0xff7a18, 56, 15)
    this.burst(pos, 0xffe484, 28, 9.5)
    this.spawnSlabs(pos, _up, [0x261d19, 0xd95b1e, 0x2f3c46, 0xff7e1a], 16, 9.2, 1.18, 1.25, floorY)
    this.spawnDebris(pos, _up, 0x28221e, 18, 8.8, 1.2, floorY)
    // Bright rising fire core puffs
    for (let i = 0; i < 9; i++) {
      this.smoke(
        pos
          .clone()
          .add(new V((Math.random() - 0.5) * 0.7, 0.25 + Math.random() * 0.5, (Math.random() - 0.5) * 0.7)),
        new V((Math.random() - 0.5) * 4.8, 2.8 + Math.random() * 4.2, (Math.random() - 0.5) * 4.8),
        {
          color: i % 2 === 0 ? 0xff8a20 : 0xffdf68,
          size: 0.82,
          grow: 2.5,
          life: 0.42 + Math.random() * 0.22,
          opacity: 0.84,
          drag: 3.1,
          rise: 2.2,
        },
      )
    }
    // Towering thick black diesel smoke plume
    for (let i = 0; i < 16; i++) {
      this.smoke(
        pos
          .clone()
          .add(new V((Math.random() - 0.5) * 1.1, 0.25 + Math.random() * 0.7, (Math.random() - 0.5) * 1.1)),
        new V((Math.random() - 0.5) * 3.4, 2.0 + Math.random() * 3.6, (Math.random() - 0.5) * 3.4),
        {
          color: i % 4 === 0 ? 0x4a382c : 0x1c1917,
          size: 0.72 + Math.random() * 0.35,
          grow: 1.95,
          life: 1.8 + Math.random() * 1.1,
          opacity: 0.72,
          drag: 1.7,
          rise: 1.35,
        },
      )
    }
    if (!skipGroundDecal) {
      this.addSurfaceDecal(new V(pos.x, floorY + 0.03, pos.z), floorNormal ?? _up, {
        tile: 'blast_crater',
        scaleX: 2.35,
        scaleY: 2.35,
        tint: 0xffffff,
        glow: { startColor: 0xff7818, midColor: 0xb82406, intensity: 1.9, duration: 2.8 },
      })
    }
    this.audio.explosion(pos)
  }

  /** Cold-steel or blunt kinetic barrel split / crush with glossy oil spill (no Hollywood fireball!) */
  barrelRuptureVfx(pos: Vec, dir: Vec, crushed: boolean) {
    this.spawnSlabs(pos, dir, [0xd95b1e, 0x2f3c46, 0x9aa6b0, 0x1a1e22], crushed ? 10 : 12, 5.4, 1.0, 1.1)
    this.burst(pos, crushed ? 0xffe4a8 : 0x22262a, 14, 5.2)
    this.addSurfaceDecal(new V(pos.x, 0.02, pos.z), _up, {
      tile: 'oil_spill',
      scaleX: 1.55,
      scaleY: 1.55,
      tint: 0xffffff,
    })
    this.audio.metalTear(pos)
  }

  /** Track clustered impacts on static walls/containers/sand to realistically chew surfaces open over repeated fire! */
  private recordSurfaceChew(
    pos: Vec,
    surface: ImpactSurface,
    weapon: WeaponImpactKind,
    ownerId = 0,
  ): { escalatedTile?: WorldDecalTile; scaleMul: number; escalatedGlow?: DecalGlowConfig } {
    if (surface === 'glass') return { scaleMul: 1 }
    const cfg = OBJECT_IMPACT_CONFIG.chew
    const mat = surface === 'concrete' ? 'concrete' : 'crate'
    const spec = resolveStructureDamage(weapon, mat, 8)
    let zone: SurfaceChewZone | undefined
    const radSq = cfg.mergeRadius * cfg.mergeRadius
    for (let i = 0; i < this.chewZones.length; i++) {
      const z = this.chewZones[i]
      if (z.surface === surface && z.ownerId === ownerId && z.pos.distanceToSquared(pos) <= radSq) {
        zone = z
        break
      }
    }
    if (!zone) {
      if (this.chewZones.length < MAX_CHEW_ZONES) {
        zone = { pos: pos.clone(), surface, ownerId, chew: 0, heat: 0, hits: 0 }
        this.chewZones.push(zone)
      } else {
        zone = this.chewZones[this.chewCursor]
        this.chewCursor = (this.chewCursor + 1) % MAX_CHEW_ZONES
        zone.pos.copy(pos)
        zone.surface = surface
        zone.ownerId = ownerId
        zone.chew = 0
        zone.heat = 0
        zone.hits = 0
      }
    }
    zone.hits++
    zone.chew += spec.chew
    zone.heat += spec.heat

    if (
      zone.hits >= 2 &&
      zone.heat >= cfg.thermalSlagThreshold &&
      (surface === 'concrete' || surface === 'metal')
    ) {
      return {
        escalatedTile: 'thermal_slag',
        scaleMul: cfg.slagScaleMul,
        escalatedGlow: { startColor: 0xff8a18, midColor: 0xd42c06, intensity: 3.1, duration: 4.2 },
      }
    }
    if (zone.hits >= 2 && surface === 'concrete' && zone.chew >= cfg.concreteRebarThreshold) {
      return { escalatedTile: 'concrete_rebar', scaleMul: cfg.rebarScaleMul }
    }
    if (zone.hits >= 2 && surface === 'metal' && zone.chew >= cfg.metalBreachThreshold) {
      return { escalatedTile: 'metal_breach', scaleMul: cfg.breachScaleMul }
    }
    if (zone.hits >= 2 && surface === 'sand' && zone.chew >= cfg.sandCraterThreshold) {
      return { scaleMul: cfg.sandScaleMul }
    }
    return { scaleMul: 1 }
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
    markRangeDirty(this.smokeMesh.instanceColor, idx, idx, this.smokeCount)
    markRangeDirty(this.smokeAlphaAttr, idx, idx, this.smokeCount)
    markRangeDirty(this.smokeMesh.instanceMatrix, idx, idx, this.smokeCount)
    this.smokeMesh.count = this.smokeCount
    this.smokeMesh.visible = true
  }

  /**
   * Place a weapon- & surface-specific PBR decal from the 20-tile atlas onto static/destructible geometry,
   * supporting exact surface-face edge clipping (`clip`), directional slash/keyhole alignment (`tangent`),
   * owner-tracked lifecycle invalidation (`ownerId`), and per-instance cooling HDR emissive glow!
   */
  addSurfaceDecal(
    pos: Vec,
    normal: Vec,
    opts: {
      tile: WorldDecalTile
      scaleX?: number
      scaleY?: number
      tint?: number
      tangent?: Vec | null
      glow?: DecalGlowConfig
      clip?: DecalClipSupport
      ownerId?: number
    },
  ): boolean {
    const jitter = opts.tangent ? 1 : 0.9 + Math.random() * 0.22
    const sx = Math.max(0.02, (opts.scaleX ?? 0.16) * jitter)
    const sy = Math.max(0.02, (opts.scaleY ?? opts.scaleX ?? 0.16) * jitter)

    const flipX = opts.tangent ? 1 : Math.random() < 0.5 ? 1 : -1
    const flipY = opts.tangent ? 1 : Math.random() < 0.5 ? 1 : -1

    let quadW = sx
    let quadH = sy
    let uMin = 0
    let uMax = 1
    let vMin = 0
    let vMax = 1
    let m00 = flipX
    let m01 = 0
    let m10 = 0
    let m11 = flipY

    if (opts.clip) {
      const cl = opts.clip
      let spin = Math.random() * Math.PI * 2
      if (opts.tangent && opts.tangent.lengthSq() > 1e-6) {
        const tU = opts.tangent.dot(cl.faceU)
        const tV = opts.tangent.dot(cl.faceV)
        if (tU * tU + tV * tV > 1e-6) spin = Math.atan2(tV, tU)
      }
      const c = Math.cos(spin)
      const s = Math.sin(spin)
      quadW = Math.max(0.02, Math.abs(c) * sx + Math.abs(s) * sy)
      quadH = Math.max(0.02, Math.abs(s) * sx + Math.abs(c) * sy)
      uMin = T.MathUtils.clamp(0.5 - cl.left / quadW, 0, 1)
      uMax = T.MathUtils.clamp(0.5 + cl.right / quadW, 0, 1)
      vMin = T.MathUtils.clamp(0.5 - cl.down / quadH, 0, 1)
      vMax = T.MathUtils.clamp(0.5 + cl.up / quadH, 0, 1)
      if (uMax - uMin < 0.045 || vMax - vMin < 0.045) return false

      m00 = (quadW / sx) * c * flipX
      m01 = (quadH / sx) * s * flipX
      m10 = -(quadW / sy) * s * flipY
      m11 = (quadH / sy) * c * flipY

      _bX.copy(cl.faceU).normalize()
      _bY.copy(cl.faceV).normalize()
      _bZ.copy(normal)
      if (_bZ.lengthSq() < 1e-6) _bZ.set(0, 1, 0)
      else _bZ.normalize()
      _bMat.makeBasis(_bX, _bY, _bZ)
      _dummy.quaternion.setFromRotationMatrix(_bMat)
    } else {
      orientSurfaceQuat(normal, _dummy.quaternion, opts.tangent, !opts.tangent)
    }

    const idx = this.decalCursor
    this.decalCursor = (this.decalCursor + 1) % MAX_DECALS
    if (this.decalCount < MAX_DECALS) this.decalCount++

    // Tight flush offset clears coplanar surfaces & corrugated steel ribs without visible air gap
    _dummy.position.copy(pos).addScaledVector(normal, 0.011 + (idx % 16) * 0.00025)
    _dummy.scale.set(quadW, quadH, 1)
    _dummy.updateMatrix()
    this.decalMesh.setMatrixAt(idx, _dummy.matrix)

    _color.setHex(opts.tint ?? 0xffffff)
    this.decalMesh.setColorAt(idx, _color)

    const [ox, oy, tw, th] = tileUvRect(opts.tile)
    const tOff = idx * 4
    this.decalTiles[tOff] = ox
    this.decalTiles[tOff + 1] = oy
    this.decalTiles[tOff + 2] = tw
    this.decalTiles[tOff + 3] = th

    this.decalClips[tOff] = uMin
    this.decalClips[tOff + 1] = uMax
    this.decalClips[tOff + 2] = vMin
    this.decalClips[tOff + 3] = vMax

    this.decalUvXforms[tOff] = m00
    this.decalUvXforms[tOff + 1] = m01
    this.decalUvXforms[tOff + 2] = m10
    this.decalUvXforms[tOff + 3] = m11

    const st = this.decalStates[idx]
    const wasActive = st.active
    st.hidden = false
    st.clipped = uMin > 0.001 || uMax < 0.999 || vMin > 0.001 || vMax < 0.999
    st.ownerId = opts.ownerId ?? 0
    st.worldY = pos.y
    st.worldPos.copy(pos)
    st.tile = opts.tile

    if (opts.glow) {
      st.active = true
      if (!wasActive) this.activeGlowDecalCount++
      st.age = 0
      st.duration = opts.glow.duration
      st.startColor = opts.glow.startColor
      st.midColor = opts.glow.midColor
      st.intensity = opts.glow.intensity
      st.flicker = !!opts.glow.flicker
      _colorA.setHex(st.startColor)
      this.decalGlows[tOff] = _colorA.r
      this.decalGlows[tOff + 1] = _colorA.g
      this.decalGlows[tOff + 2] = _colorA.b
      this.decalGlows[tOff + 3] = st.intensity
    } else {
      st.active = false
      if (wasActive) this.activeGlowDecalCount--
      this.decalGlows[tOff] = 0
      this.decalGlows[tOff + 1] = 0
      this.decalGlows[tOff + 2] = 0
      this.decalGlows[tOff + 3] = 0
    }

    markRangeDirty(this.decalMesh.instanceMatrix, idx, idx, this.decalCount, 64)
    markRangeDirty(this.decalMesh.instanceColor, idx, idx, this.decalCount, 64)
    markRangeDirty(this.decalTileAttr, idx, idx, this.decalCount, 64)
    markRangeDirty(this.decalGlowAttr, idx, idx, this.decalCount, 64)
    markRangeDirty(this.decalClipAttr, idx, idx, this.decalCount, 64)
    markRangeDirty(this.decalUvXformAttr, idx, idx, this.decalCount, 64)
    this.decalMesh.count = this.decalCount
    this.decalMesh.visible = true
    this.lastDecalTile = opts.tile
    return true
  }

  /** Bind shared WorldDestructionSystem carve uniforms so world decals clip cleanly at HE/Nova breach rims. */
  setCarveUniforms(uniforms: CarveUniforms | null) {
    if (uniforms) {
      injectCarveDiscardOnly(this.decalMesh.material as T.Material, uniforms, -0.005)
    }
  }

  /**
   * Immediately purge world decals attached to a destroyed/degraded structure (barrier segment, shattered
   * glass pane, or cratered fortress base) so bullet holes NEVER float in mid-air after geometry breaks!
   */
  clearDecalsForOwner(ownerId: number, minY = -Infinity): number {
    if (!ownerId || !this.decalCount) return 0
    let removed = 0
    let minIdx = this.decalCount
    let maxIdx = -1
    for (let i = 0; i < this.decalCount; i++) {
      const st = this.decalStates[i]
      if (st.hidden || st.ownerId !== ownerId || st.worldY < minY) continue
      if (st.active) this.activeGlowDecalCount--
      st.hidden = true
      st.active = false
      st.ownerId = 0
      _dummy.position.set(0, -999, 0)
      _dummy.quaternion.identity()
      _dummy.scale.set(0, 0, 0)
      _dummy.updateMatrix()
      this.decalMesh.setMatrixAt(i, _dummy.matrix)
      const off = i * 4
      this.decalGlows[off + 3] = 0
      if (i < minIdx) minIdx = i
      if (i > maxIdx) maxIdx = i
      removed++
    }
    if (removed > 0) {
      markRangeDirty(this.decalMesh.instanceMatrix, minIdx, maxIdx, this.decalCount, 64)
      markRangeDirty(this.decalGlowAttr, minIdx, maxIdx, this.decalCount, 64)
    }
    for (let i = this.chewZones.length - 1; i >= 0; i--) {
      const z = this.chewZones[i]
      if (z.ownerId === ownerId && z.pos.y >= minY) this.chewZones.splice(i, 1)
    }
    return removed
  }

  /** Purge any world surface decals inside a spherical cavity (HE breach or Nova vaporization sphere). */
  clearDecalsInSphere(center: Vec, radius: number): number {
    if (!this.decalCount) return 0
    const rSq = radius * radius
    let removed = 0
    let minIdx = this.decalCount
    let maxIdx = -1
    for (let i = 0; i < this.decalCount; i++) {
      const st = this.decalStates[i]
      if (st.hidden || st.worldPos.distanceToSquared(center) > rSq) continue
      if (st.active) this.activeGlowDecalCount--
      st.hidden = true
      st.active = false
      st.ownerId = 0
      _dummy.position.set(0, -999, 0)
      _dummy.quaternion.identity()
      _dummy.scale.set(0, 0, 0)
      _dummy.updateMatrix()
      this.decalMesh.setMatrixAt(i, _dummy.matrix)
      this.decalGlows[i * 4 + 3] = 0
      if (i < minIdx) minIdx = i
      if (i > maxIdx) maxIdx = i
      removed++
    }
    if (removed > 0) {
      markRangeDirty(this.decalMesh.instanceMatrix, minIdx, maxIdx, this.decalCount, 64)
      markRangeDirty(this.decalGlowAttr, minIdx, maxIdx, this.decalCount, 64)
    }
    for (let i = this.chewZones.length - 1; i >= 0; i--) {
      if (this.chewZones[i].pos.distanceToSquared(center) <= rSq) this.chewZones.splice(i, 1)
    }
    // Also vanish any loose debris chunks, concrete slabs, glass shards & casings inside the carved sphere!
    for (let i = 0; i < this.debrisCount; i++) {
      if (this.debris[i].pos.distanceToSquared(center) <= rSq) this.debris[i].ttl = 0
    }
    for (let i = 0; i < this.slabCount; i++) {
      if (this.slabs[i].pos.distanceToSquared(center) <= rSq) this.slabs[i].ttl = 0
    }
    for (let i = 0; i < this.glassShardCount; i++) {
      if (this.glassShards[i].pos.distanceToSquared(center) <= rSq) this.glassShards[i].ttl = 0
    }
    for (let i = 0; i < this.casingCount; i++) {
      if (this.casings[i].pos.distanceToSquared(center) <= rSq) this.casings[i].ttl = 0
    }
    return removed
  }

  /**
   * Purge world surface decals & chew zones inside a horizontal XZ radius (e.g., when a base craters),
   * without touching airborne debris, slabs, glass shards, or shell casings.
   */
  clearDecalsInRadius(cx: number, cz: number, radius: number): number {
    if (!this.decalCount && !this.chewZones.length) return 0
    const rSq = radius * radius
    let removed = 0
    let minIdx = this.decalCount
    let maxIdx = -1
    for (let i = 0; i < this.decalCount; i++) {
      const st = this.decalStates[i]
      if (st.hidden) continue
      const dx = st.worldPos.x - cx
      const dz = st.worldPos.z - cz
      if (dx * dx + dz * dz > rSq) continue
      if (st.active) this.activeGlowDecalCount--
      st.hidden = true
      st.active = false
      st.ownerId = 0
      _dummy.position.set(0, -999, 0)
      _dummy.quaternion.identity()
      _dummy.scale.set(0, 0, 0)
      _dummy.updateMatrix()
      this.decalMesh.setMatrixAt(i, _dummy.matrix)
      this.decalGlows[i * 4 + 3] = 0
      if (i < minIdx) minIdx = i
      if (i > maxIdx) maxIdx = i
      removed++
    }
    if (removed > 0) {
      markRangeDirty(this.decalMesh.instanceMatrix, minIdx, maxIdx, this.decalCount, 64)
      markRangeDirty(this.decalGlowAttr, minIdx, maxIdx, this.decalCount, 64)
    }
    for (let i = this.chewZones.length - 1; i >= 0; i--) {
      const p = this.chewZones[i].pos
      const dx = p.x - cx
      const dz = p.z - cz
      if (dx * dx + dz * dz <= rSq) this.chewZones.splice(i, 1)
    }
    return removed
  }

  /** Count visible non-purged decals currently attached to a given structure owner ID. */
  activeDecalCountForOwner(ownerId: number, minY = -Infinity): number {
    let count = 0
    for (let i = 0; i < this.decalCount; i++) {
      const st = this.decalStates[i]
      if (!st.hidden && st.ownerId === ownerId && st.worldY >= minY) count++
    }
    return count
  }

  /** Inspect whether the most recently stamped surface decal was clipped against a surface edge. */
  lastDecalClipped(): boolean {
    if (this.decalCount === 0) return false
    const idx = (this.decalCursor + MAX_DECALS - 1) % MAX_DECALS
    return !!this.decalStates[idx]?.clipped
  }

  /** Remove and dispose any prop-attached decals belonging to a destroyed crate or barrel. */
  removePropDecals(propModel: T.Object3D) {
    for (let i = this.propDecals.length - 1; i >= 0; i--) {
      const pd = this.propDecals[i]
      if (pd.mesh.parent === propModel) {
        if (pd.glow && pd.ownedMat) this.activePropGlowCount--
        pd.mesh.removeFromParent()
        pd.ownedMat?.dispose()
        this.propDecals.splice(i, 1)
      }
    }
  }

  /** Backward-compatible bullet-hole / scorch decal helper */
  addBulletDecal(pos: Vec, normal: Vec, scale = 0.2, thermal = false) {
    this.addSurfaceDecal(pos, normal, {
      tile: thermal ? 'phaser_melt' : 'concrete_small',
      scaleX: scale,
      scaleY: scale,
      tint: 0xffffff,
      glow: thermal ? { startColor: 0xff9a24, midColor: 0xd83408, intensity: 2.2, duration: 2.4 } : undefined,
    })
  }

  private getPropCooledMat(): T.MeshStandardMaterial {
    if (!this.propCooledMat) {
      this.propCooledMat = new T.MeshStandardMaterial({
        map: this.atlas.map,
        normalMap: this.atlas.normalMap,
        normalScale: new T.Vector2(1.15, 1.15),
        roughnessMap: this.atlas.roughnessMap,
        roughness: 1,
        metalness: 0.25,
        emissive: 0x000000,
        emissiveIntensity: 0,
        envMapIntensity: 1.1,
        transparent: true,
        opacity: 0.97,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      })
    }
    return this.propCooledMat
  }

  /**
   * Stamp a weapon-specific PBR impact decal directly onto a moving dynamic prop (`barrel` or `crate`)
   * so bullet holes, .50 BMG breaches, Railgun glowing bores, Phaser slag melts, and Lightsaber slashes
   * ride & tumble physically with the prop (and add ZERO children to `scene.children`)!
   * When `curvedBarrel` is true, uses a shared cylindrical patch that wraps seamlessly around the round drum!
   */
  attachPropDecal(
    propModel: T.Object3D,
    localPos: Vec,
    localNormal: Vec,
    tile: WorldDecalTile,
    opts: {
      scaleX: number
      scaleY: number
      localTangent?: Vec | null
      glow?: DecalGlowConfig
      curvedBarrel?: boolean
    },
  ) {
    let mat: T.MeshStandardMaterial
    let ownedMat: T.MeshStandardMaterial | undefined
    if (opts.glow) {
      mat = new T.MeshStandardMaterial({
        map: this.atlas.map,
        normalMap: this.atlas.normalMap,
        normalScale: new T.Vector2(1.25, 1.25),
        roughnessMap: this.atlas.roughnessMap,
        roughness: 1,
        metalness: 0.25,
        emissive: opts.glow.startColor,
        emissiveMap: this.atlas.emissiveMap,
        emissiveIntensity: opts.glow.intensity,
        envMapIntensity: 1.15,
        transparent: true,
        opacity: 0.97,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      })
      ownedMat = mat
    } else {
      mat = this.atlas.propStaticMat
    }

    const useCurved = !!opts.curvedBarrel && Math.abs(localNormal.y) < 0.5
    let decalMesh: T.Mesh
    if (useCurved) {
      const bucket = pickBarrelDecalBucket(opts.scaleX)
      decalMesh = new T.Mesh(this.atlas.barrelTileGeos[tile][bucket], mat)
      decalMesh.position.copy(localPos).addScaledVector(localNormal, 0.005)
      // Align cylinder patch normal (+Z) directly with radial barrel normal around local +Y axis
      const yaw = Math.atan2(localNormal.x, localNormal.z)
      decalMesh.quaternion.setFromAxisAngle(_up, yaw)
      decalMesh.scale.set(1, opts.scaleY, 1)
    } else {
      decalMesh = new T.Mesh(this.atlas.tileGeos[tile], mat)
      decalMesh.position.copy(localPos).addScaledVector(localNormal, 0.009)
      orientSurfaceQuat(localNormal, decalMesh.quaternion, opts.localTangent, !opts.localTangent)
      decalMesh.scale.set(opts.scaleX, opts.scaleY, 1)
    }
    decalMesh.castShadow = false
    decalMesh.receiveShadow = true
    decalMesh.userData.propDecalTile = tile
    decalMesh.userData.curvedBarrel = useCurved
    propModel.add(decalMesh)

    this.propDecals.push({ mesh: decalMesh, ownedMat, glow: opts.glow, age: 0, seed: Math.random() * 100 })
    if (opts.glow && ownedMat) this.activePropGlowCount++
    if (this.propDecals.length > MAX_PROP_DECALS) {
      const old = this.propDecals.shift()!
      if (old.glow && old.ownedMat) this.activePropGlowCount--
      old.mesh.removeFromParent()
      old.ownedMat?.dispose()
    }
    this.lastDecalTile = tile
    return decalMesh
  }

  /** Sparks & metallic ping when bullets strike exposed twisted steel rebar inside chewed concrete barriers! */
  rebarSparkVfx(pos: Vec, normal: Vec, reflectDir?: Vec, playAudio = true) {
    const dir = reflectDir && reflectDir.lengthSq() > 1e-4 ? reflectDir : normal
    this.armorSpall(pos, dir, OBJECT_IMPACT_CONFIG.rebarSpark.sparkCount, false)
    this.flashLight(pos, 0xffd278, 3.0, 5.2, 0.055)
    this.spawnDebris(pos, normal, 0xa8a093, 3, 4.2, 0.55)
    if (playAudio) this.audio.ricochet(true, pos, 1.0)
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

  /**
   * Full weapon- and surface-differentiated world/object impact VFX:
   * surface-clipped 3D-parallax decals, oblique grazing keyholes/ricochets, cooling glows, sparks,
   * surface-tinted smoke plumes, dynamic flashes, elevated 3D rubble/metal/glass debris, and spatial audio!
   */
  weaponSurfaceImpact(
    pos: Vec,
    normal: Vec,
    surface: ImpactSurface,
    weapon: WeaponImpactKind,
    opts: {
      power?: number
      tangent?: Vec | null
      placeDecal?: boolean
      playAudio?: boolean
      electric?: boolean
      reducedParticles?: boolean
      clip?: DecalClipSupport
      ownerId?: number
      surfaceTint?: number
      grazing?: GrazingProfile
      reflectDir?: Vec
      floorY?: number
      extraChipColor?: number
    } = {},
  ) {
    const power = opts.power ?? 1
    const placeDecal = opts.placeDecal ?? true
    const playAudio = opts.playAudio ?? true
    const reduced = !!opts.reducedParticles
    const grazing = opts.grazing
    const floorY = opts.floorY ?? 0
    const sparkDir = grazing?.isRicochet && opts.reflectDir ? opts.reflectDir : normal
    const resolved = resolveSurfaceImpact(weapon, surface, power)
    this.lastImpactWeapon = weapon

    if (placeDecal) {
      const chew = this.recordSurfaceChew(pos, surface, weapon, opts.ownerId ?? 0)
      const tile = chew.escalatedTile ?? resolved.tile
      const stretchX = !chew.escalatedTile && grazing?.isGrazing ? grazing.stretchX : 1
      const squeezeY = !chew.escalatedTile && grazing?.isGrazing ? grazing.squeezeY : 1
      const useTangent = chew.escalatedTile
        ? null
        : resolved.alignToTangent || grazing?.isGrazing
          ? opts.tangent
          : null
      const tint = opts.surfaceTint ?? resolved.tint
      this.addSurfaceDecal(pos, normal, {
        tile,
        scaleX: resolved.scaleX * chew.scaleMul * stretchX,
        scaleY: resolved.scaleY * chew.scaleMul * squeezeY,
        tint,
        tangent: useTangent,
        glow: chew.escalatedGlow ?? resolved.glow,
        clip: opts.clip,
        ownerId: opts.ownerId,
      })
      if (chew.escalatedTile === 'concrete_rebar') {
        this.spawnSlabs(pos, normal, [0xc8c0b2, 0x8e867c, 0x5c3624], 4, 4.8, 0.72, 0.95, floorY)
        if (playAudio) this.audio.concreteCrumble(false, pos)
      } else if (chew.escalatedTile === 'metal_breach') {
        this.spawnSlabs(pos, normal, [0x4d5963, 0xa8b4be, 0x2f3c46], 4, 5.2, 0.72, 0.95, floorY)
        if (playAudio) this.audio.metalTear(pos)
      } else if (chew.escalatedTile === 'thermal_slag') {
        this.smoke(
          pos.clone().addScaledVector(normal, 0.06),
          normal
            .clone()
            .multiplyScalar(0.8)
            .add(new V(0, 1.0, 0)),
          { color: 0x221b18, size: 0.3, grow: 0.95, life: 1.25, opacity: 0.56, rise: 0.85 },
        )
      }
    }

    // Chipped paint flakes when hitting hazard stripes / painted steel trims!
    if (opts.extraChipColor !== undefined && !reduced) {
      this.spawnDebris(pos, sparkDir, opts.extraChipColor, weapon === 'k50' ? 5 : 3, 4.6, 0.62, floorY)
    }

    // Grazing ricochet directional spark jet + realistic tumbling lead whine!
    if (grazing?.isRicochet && !reduced) {
      this.armorSpall(pos, sparkDir, surface === 'metal' ? 18 : 10, weapon === 'k50')
      if (playAudio) this.audio.ricochet(surface === 'metal', pos, power)
    }

    // --- EXOTIC & ENERGY WEAPON IMPACTS ---
    if (weapon === 'cryo') {
      // Cryo-Stasis Lance surface hit: sparkling ice frost burst + swirling cold sublimation mist!
      this.flashLight(pos, 0x86faff, 6.2, 8.5, 0.14)
      this.burst(pos, 0xc2fcff, reduced ? 8 : 20, 6.5)
      this.spawnIceShards(pos, normal, reduced ? 3 : 8, 4.2, 0.65, [0.18, 0.18, 0.18], floorY)
      for (let i = 0; i < (reduced ? 1 : 3); i++) {
        this.smoke(
          pos.clone().addScaledVector(normal, 0.08),
          normal
            .clone()
            .multiplyScalar(0.8 + Math.random() * 0.9)
            .add(new V((Math.random() - 0.5) * 1.1, 0.25 + Math.random() * 0.4, (Math.random() - 0.5) * 1.1)),
          {
            color: 0xd8faff,
            size: 0.32,
            grow: 1.05,
            life: 1.2 + Math.random() * 0.5,
            opacity: 0.46,
            drag: 2.2,
            rise: 0.12,
          },
        )
      }
      if (playAudio) this.audio.cryoShatter(pos, false)
      return
    }

    if (weapon === 'bolter') {
      this.flashLight(pos, 0xff8220, 9.5, 11, 0.14)
      this.burst(pos, 0xff8a24, reduced ? 10 : 24, 9.2)
      this.spawnDebris(
        pos,
        sparkDir,
        surface === 'sand' ? 0xd2a470 : surface === 'metal' ? 0x56606a : 0xbcb4a6,
        reduced ? 4 : 9,
        6.8,
        1.15,
        floorY,
      )
      if (playAudio) this.audio.impact(surface, pos, 1.35)
      return
    }

    if (weapon === 'singularity') {
      this.flashLight(pos, 0xb652ff, 11, 14, 0.18)
      this.burst(pos, 0xd078ff, reduced ? 10 : 26, 8.8)
      if (playAudio) this.audio.impact(surface, pos, 1.4)
      return
    }

    if (weapon === 'm90') {
      // M-90 Railgun: blinding cyan-white flash + ionized spark storm + vitrified debris + rising superheated vapor!
      this.flashLight(pos, 0x5ef8ff, 8.5, 11, 0.14)
      this.burst(pos, 0x62f8ff, 26, 9.5)
      this.burst(pos, 0xffb44c, 12, 6.2)
      const chunkCol =
        surface === 'metal'
          ? 0x6c7882
          : surface === 'sand'
            ? 0xd6a672
            : surface === 'glass'
              ? 0xbce8ff
              : 0xc8c0b2
      this.spawnDebris(pos, sparkDir, chunkCol, 12, 7.2, 1.25, floorY)
      for (let i = 0; i < 4; i++) {
        const v = normal
          .clone()
          .multiplyScalar(1.4 + Math.random() * 2.2)
          .add(new V((Math.random() - 0.5) * 1.4, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 1.4))
        this.smoke(pos.clone().addScaledVector(normal, 0.06), v, {
          color: i < 2 ? 0xc2f6ff : surface === 'sand' ? 0xdcb484 : 0xc8c0b4,
          size: 0.34,
          grow: 1.2,
          life: 1.05 + Math.random() * 0.4,
          opacity: 0.52,
          rise: 0.65,
        })
      }
      if (playAudio) this.audio.impact(surface, pos, 1.55)
      return
    }

    if (weapon === 'x4') {
      // X-4 Phaser: molten orange slag splatter + sputtering fiery embers + dark charring smoke column!
      this.flashLight(pos, 0xff8a20, 4.2, 6.5, 0.085)
      this.burst(pos, 0xff8c24, 16, 5.4)
      this.spawnDebris(pos, normal, 0xff7c18, 4, 3.2, 0.65)
      for (let i = 0; i < 2; i++) {
        const v = normal
          .clone()
          .multiplyScalar(0.75 + Math.random() * 0.6)
          .add(new V((Math.random() - 0.5) * 0.6, 0.8 + Math.random() * 0.6, (Math.random() - 0.5) * 0.6))
        this.smoke(pos.clone().addScaledVector(normal, 0.05), v, {
          color: i === 0 ? 0x26201d : 0x3b302a,
          size: 0.2,
          grow: 0.68,
          life: 0.95,
          opacity: 0.46,
          rise: 0.72,
        })
      }
      if (playAudio) this.audio.impact('thermal', pos, power)
      return
    }

    if (weapon === 'saber') {
      // Solaris Lightsaber: sizzling molten spark shower sprayed along the cut line + cyan clash glint + thin smoke!
      this.flashLight(pos, 0xff9a34, 5.4, 7.5, 0.1)
      this.burst(pos, 0xff9a28, 18, 6.2)
      this.burst(pos, 0x62f8ff, 8, 5.2)
      for (let i = 0; i < 2; i++) {
        const off = opts.tangent ? opts.tangent.clone().multiplyScalar((i - 0.5) * 0.35) : new V()
        this.smoke(
          pos.clone().add(off).addScaledVector(normal, 0.05),
          normal
            .clone()
            .multiplyScalar(0.7)
            .add(new V(0, 0.85, 0)),
          { color: 0x2a221e, size: 0.19, grow: 0.62, life: 1.0, opacity: 0.42, rise: 0.75 },
        )
      }
      if (playAudio) this.audio.saberEnvBurn(pos, surface === 'glass' ? 'metal' : surface)
      return
    }

    if (weapon === 'arc') {
      // Arc Conduit: electric cyan lightning spark burst + ozone vapor!
      this.flashLight(pos, 0x48f2ff, 6.5, 9, 0.11)
      this.burst(pos, 0x52f6ff, 22, 7.2)
      this.smoke(
        pos.clone().addScaledVector(normal, 0.06),
        normal
          .clone()
          .multiplyScalar(0.9)
          .add(new V(0, 0.7, 0)),
        { color: 0xa2eeff, size: 0.28, grow: 0.85, life: 0.78, opacity: 0.38, rise: 0.6 },
      )
      if (playAudio) this.audio.arcImpact(pos)
      return
    }

    if (weapon === 'katana' || weapon === 'blade') {
      // Cold steel melee slash on walls/barrels/crates: bright metallic spark sweep or stone flint chips!
      if (surface === 'metal') {
        this.armorSpall(pos, normal, 16, false)
        this.flashLight(pos, 0xfff0cc, 2.6, 5, 0.05)
      } else if (surface === 'glass') {
        this.spawnDebris(pos, normal, 0xc8eeff, 9, 4.4, 0.85)
      } else {
        this.burst(pos, 0xffe4a8, 7, 4.2)
        this.spawnDebris(pos, normal, 0xc6beb0, 4, 3.4, 0.7)
        this.smoke(
          pos.clone().addScaledVector(normal, 0.04),
          normal
            .clone()
            .multiplyScalar(0.8)
            .add(new V(0, 0.4, 0)),
          { color: 0xd0c6b6, size: 0.18, grow: 0.5, life: 0.55, opacity: 0.36 },
        )
      }
      if (playAudio) this.audio.impact(surface, pos, 0.9)
      return
    }

    if (weapon === 'breacher' || weapon === 'blunt_prop') {
      // Heavy blunt kinetic slam: dust shockwave ring + heavy rubble chunks!
      const chunkCol = surface === 'sand' ? 0xd2a470 : surface === 'metal' ? 0x6a7680 : 0xc4bcb0
      this.spawnDebris(pos, normal, chunkCol, 8, 4.2, 1.1)
      for (let i = 0; i < 4; i++) {
        const v = normal
          .clone()
          .multiplyScalar(1.0 + Math.random() * 1.4)
          .add(new V((Math.random() - 0.5) * 2.2, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 2.2))
        this.smoke(pos.clone().addScaledVector(normal, 0.06), v, {
          color: surface === 'sand' ? 0xd8b080 : 0xc8c0b2,
          size: 0.34,
          grow: 1.15,
          life: 0.85,
          opacity: 0.48,
        })
      }
      if (playAudio) this.audio.impact(surface, pos, 1.25)
      return
    }

    // --- SR-01 ORACLE ADAPTIVE OMNIMATTER DART ---
    if (weapon === 'sr01') {
      if (surface === 'glass') {
        this.spawnDebris(pos, normal, 0xd8f8ff, reduced ? 3 : 6, 5.2, 0.52)
        this.burst(pos, 0xa8f4ff, reduced ? 3 : 7, 6.0)
        if (playAudio) this.audio.impact('glass', pos, 0.72)
      } else if (surface === 'metal') {
        this.burst(pos, 0x9cf4ff, reduced ? 4 : 9, 7.2)
        this.burst(pos, 0xd28cff, reduced ? 2 : 5, 5.6)
        if (!reduced) this.flashLight(pos, 0x9cf6ff, 2.8, 5.2, 0.055)
        if (playAudio) this.audio.impact('metal', pos, 0.82)
      } else if (surface === 'concrete') {
        this.burst(pos, 0xa6f2ff, reduced ? 3 : 7, 5.8)
        this.burst(pos, 0xd092ff, reduced ? 2 : 4, 4.4)
        this.spawnDebris(pos, normal, 0xc8c0b2, reduced ? 1 : 3, 4.6, 0.42)
        this.smoke(
          pos.clone().addScaledVector(normal, 0.04),
          normal
            .clone()
            .multiplyScalar(1.3)
            .add(
              new V((Math.random() - 0.5) * 0.5, 0.32 + Math.random() * 0.32, (Math.random() - 0.5) * 0.5),
            ),
          {
            color: 0xd0e2ea,
            size: reduced ? 0.11 : 0.15,
            grow: 0.45,
            life: 0.5,
            opacity: 0.34,
          },
        )
        if (!reduced) this.flashLight(pos, 0x90ecff, 2.2, 4.4, 0.048)
        if (playAudio) this.audio.impact('concrete', pos, 0.76)
      } else {
        this.burst(pos, 0xa4f0ff, reduced ? 3 : 6, 5.2)
        this.smoke(
          pos.clone().addScaledVector(normal, 0.04),
          normal
            .clone()
            .multiplyScalar(1.1)
            .add(
              new V((Math.random() - 0.5) * 0.45, 0.3 + Math.random() * 0.3, (Math.random() - 0.5) * 0.45),
            ),
          {
            color: 0xd4c8b8,
            size: reduced ? 0.11 : 0.15,
            grow: 0.44,
            life: 0.48,
            opacity: 0.32,
          },
        )
        if (playAudio) this.audio.impact('sand', pos, 0.7)
      }
      return
    }

    // --- EXPERIMENTAL HV-AP NEEDLE (P-42 LANCET) ---
    if (weapon === 'p42') {
      if (surface === 'glass') {
        this.spawnDebris(pos, normal, 0xd4f4ff, reduced ? 2 : 4, 4.6, 0.48)
        this.burst(pos, 0xe8fff8, reduced ? 2 : 5, 5.2)
        if (playAudio) this.audio.impact('glass', pos, 0.65)
      } else if (surface === 'metal') {
        this.burst(pos, 0xd8fff0, reduced ? 4 : 9, 6.8)
        if (!reduced) {
          this.burst(pos, 0xffe49c, 6, 5.6)
          this.flashLight(pos, 0xc8fff0, 2.0, 4.2, 0.045)
        }
        if (playAudio) this.audio.impact('metal', pos, 0.78)
      } else if (surface === 'concrete') {
        this.burst(pos, opts.electric ? 0x62f6ff : 0xd9d2c4, reduced ? 3 : 6, 5.2)
        this.spawnDebris(pos, normal, 0xc8c0b2, reduced ? 1 : 2, 4.4, 0.36)
        this.smoke(
          pos.clone().addScaledVector(normal, 0.04),
          normal
            .clone()
            .multiplyScalar(1.25)
            .add(
              new V((Math.random() - 0.5) * 0.55, 0.3 + Math.random() * 0.35, (Math.random() - 0.5) * 0.55),
            ),
          {
            color: 0xd4ccc0,
            size: reduced ? 0.1 : 0.13,
            grow: 0.42,
            life: 0.48,
            opacity: 0.34,
          },
        )
        if (playAudio) this.audio.impact('concrete', pos, 0.72)
      } else {
        this.burst(pos, opts.electric ? 0x62f6ff : 0xdcb484, reduced ? 3 : 6, 4.8)
        this.smoke(
          pos.clone().addScaledVector(normal, 0.04),
          normal
            .clone()
            .multiplyScalar(1.1)
            .add(new V((Math.random() - 0.5) * 0.6, 0.45 + Math.random() * 0.4, (Math.random() - 0.5) * 0.6)),
          {
            color: 0xd8b080,
            size: 0.14,
            grow: 0.52,
            life: 0.52,
            opacity: 0.36,
            rise: 0.22,
          },
        )
        if (playAudio) this.audio.impact('sand', pos, 0.7)
      }
      return
    }

    // --- BALLISTIC FIREARMS (VX-07, K-50, SG-12, ENEMY RIFLE / MARKSMAN) ---
    const isHeavy = weapon === 'k50'
    const isPellet = weapon === 'sg12'
    const electric = !!opts.electric

    if (surface === 'glass') {
      this.spawnGlassShards(
        pos,
        sparkDir,
        reduced ? 2 : isHeavy ? 14 : 6,
        isHeavy ? 5.5 : 3.8,
        isHeavy ? 0.95 : 0.65,
        floorY,
      )
      this.burst(pos, 0xe8f8ff, reduced ? 2 : isHeavy ? 14 : 7, 4.5)
      if (playAudio) this.audio.impact('glass', pos, isHeavy ? 1.25 : 0.8)
    } else if (surface === 'metal') {
      if (reduced) {
        this.burst(pos, 0xffd272, 4, 4.2)
      } else {
        const sparkCount = isHeavy ? 28 : isPellet ? 10 : 14
        this.armorSpall(pos, sparkDir, sparkCount, isHeavy)
        this.spawnDebris(
          pos,
          sparkDir,
          0x8d98a2,
          isHeavy ? 9 : 3,
          isHeavy ? 6.2 : 3.8,
          isHeavy ? 0.95 : 0.58,
          floorY,
        )
        this.flashLight(
          pos,
          isHeavy ? 0xffc864 : 0xffb24c,
          isHeavy ? 4.8 : 2.2,
          isHeavy ? 7 : 4.5,
          isHeavy ? 0.08 : 0.05,
        )
      }
      if (playAudio && !grazing?.isRicochet)
        this.audio.impact('metal', pos, isHeavy ? 1.45 : isPellet ? 0.8 : power)
    } else if (surface === 'concrete') {
      const dustCol = opts.surfaceTint ?? 0xd2c8b8
      if (reduced) {
        this.burst(pos, electric ? 0x62f6ff : dustCol, 3, 3.6)
        this.spawnDebris(pos, sparkDir, dustCol, 1, 3.2, 0.5, floorY)
      } else {
        this.burst(pos, electric ? 0x62f6ff : dustCol, isHeavy ? 18 : isPellet ? 6 : 9, isHeavy ? 6.5 : 4.2)
        this.spawnDebris(
          pos,
          sparkDir,
          dustCol,
          isHeavy ? 14 : isPellet ? 3 : 5,
          isHeavy ? 6.4 : 3.8,
          isHeavy ? 1.2 : 0.62,
          floorY,
        )
        if (isHeavy) this.flashLight(pos, 0xffcc88, 3.2, 6, 0.065)
        const puffs = isHeavy ? 5 : isPellet ? 1 : 2
        for (let i = 0; i < puffs; i++) {
          const v = normal
            .clone()
            .multiplyScalar((isHeavy ? 1.8 : 1.0) + Math.random() * 1.6)
            .add(
              new V(
                (Math.random() - 0.5) * (isHeavy ? 1.8 : 1.0),
                0.4 + Math.random() * (isHeavy ? 1.2 : 0.7),
                (Math.random() - 0.5) * (isHeavy ? 1.8 : 1.0),
              ),
            )
          this.smoke(pos.clone().addScaledVector(normal, 0.05), v, {
            color: i % 2 === 0 ? dustCol : 0xb2aaa0,
            size: isHeavy ? 0.3 : isPellet ? 0.13 : 0.18,
            grow: isHeavy ? 1.15 : 0.6,
            life: (isHeavy ? 1.1 : 0.62) + Math.random() * 0.35,
            opacity: isHeavy ? 0.5 : 0.36,
          })
        }
      }
      if (playAudio && !grazing?.isRicochet)
        this.audio.impact('concrete', pos, isHeavy ? 1.45 : isPellet ? 0.75 : power)
    } else {
      // Desert sand: compact sand puff for 5.56mm vs tall volcanic desert sand geyser for .50 BMG!
      if (reduced) {
        this.burst(pos, 0xdbb07c, 3, 3.8)
      } else {
        this.burst(pos, electric ? 0x62f6ff : 0xdbb07c, isHeavy ? 20 : isPellet ? 6 : 10, isHeavy ? 7.2 : 4.5)
        this.spawnDebris(
          pos,
          sparkDir,
          0xc99662,
          isHeavy ? 12 : isPellet ? 3 : 4,
          isHeavy ? 6.6 : 3.8,
          isHeavy ? 1.2 : 0.58,
          floorY,
        )
        const puffs = isHeavy ? 5 : isPellet ? 1 : 2
        for (let i = 0; i < puffs; i++) {
          const v = normal
            .clone()
            .multiplyScalar((isHeavy ? 2.2 : 1.2) + Math.random() * 1.8)
            .add(
              new V(
                (Math.random() - 0.5) * (isHeavy ? 1.6 : 1.1),
                (isHeavy ? 1.4 : 0.55) + Math.random() * (isHeavy ? 1.5 : 0.9),
                (Math.random() - 0.5) * (isHeavy ? 1.6 : 1.1),
              ),
            )
          this.smoke(pos.clone().addScaledVector(normal, 0.05), v, {
            color: i % 2 === 0 ? 0xdcb484 : 0xc49460,
            size: isHeavy ? 0.38 : isPellet ? 0.16 : 0.22,
            grow: isHeavy ? 1.38 : 0.82,
            life: (isHeavy ? 1.2 : 0.75) + Math.random() * 0.35,
            opacity: isHeavy ? 0.58 : 0.44,
            rise: isHeavy ? 0.45 : 0.28,
          })
        }
      }
      if (playAudio) this.audio.impact('sand', pos, isHeavy ? 1.45 : isPellet ? 0.75 : power)
    }
  }

  /** Backward-compatible surface-aware realistic environment impact VFX + decal + spatial sound */
  envImpact(pos: Vec, normal: Vec, surface: SurfaceType, power = 1, thermal = false, electric = false) {
    const weapon: WeaponImpactKind = thermal
      ? 'x4'
      : electric && power >= 2
        ? 'm90'
        : power >= 1.6
          ? 'k50'
          : 'vx07'
    this.weaponSurfaceImpact(pos, normal, surface, weapon, { power, electric })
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
    markRangeDirty(this.particleMesh.instanceColor, idx, idx, this.particleCount)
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
    markRangeDirty(this.particleMesh.instanceMatrix, idx, idx, this.particleCount)
  }

  burst(pos: Vec, color: number, n = 12, speed = 4) {
    let minIdx = MAX_PARTICLES
    let maxIdx = -1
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
      if (idx < minIdx) minIdx = idx
      if (idx > maxIdx) maxIdx = idx
    }
    if (n > 0) markRangeDirty(this.particleMesh.instanceMatrix, minIdx, maxIdx, this.particleCount)
  }

  armorSpall(pos: Vec, normal: Vec, count = 16, shatter = false) {
    let minIdx = MAX_PARTICLES
    let maxIdx = -1
    for (let i = 0; i < count; i++) {
      const spark = i % 3 !== 0
      const color = spark ? (i % 2 ? 0xffe8a8 : 0xff9b38) : shatter ? 0x454d54 : 0x9aa2a6
      const idx = this.allocParticle(color, (shatter ? 0.34 : 0.18) + Math.random() * 0.24, spark ? 2.5 : 1.0)
      const p = this.particles[idx]
      p.pos.copy(pos)
      p.vel
        .copy(normal)
        .addScaledVector(_fxRandDir.randomDirection(), shatter ? 0.95 : 0.65)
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
      if (idx < minIdx) minIdx = idx
      if (idx > maxIdx) maxIdx = idx
    }
    if (count > 0) markRangeDirty(this.particleMesh.instanceMatrix, minIdx, maxIdx, this.particleCount)
  }

  soldierShot(role: string, pos?: Vec, variant?: 'standard' | 'shotgun' | 'thermal' | 'sidearm') {
    this.audio.soldierShot(role, pos, variant)
    if (pos) {
      const col =
        variant === 'thermal' ? 0xff741c : role === 'marksman' && variant !== 'sidearm' ? 0x68f4ff : 0xffae42
      const intensity =
        variant === 'shotgun'
          ? 5.6
          : role === 'marksman' && variant !== 'sidearm'
            ? 5.2
            : role === 'recon'
              ? 2.2
              : 4.2
      this.flashLight(pos, col, intensity, 8.5, 0.06)
    }
  }

  rocketLock(progress: number, pos?: Vec) {
    this.audio.rocketLock(progress, pos)
  }

  rocketLaunchVfx(pos: Vec, dir: Vec) {
    this.audio.rocketLaunch(pos)
    this.flashLight(pos, 0xff9228, 10, 12, 0.14)
    this.burst(pos, 0xffb848, 16, 7.5)
    // Backblast smoke plume + forward ignition flare
    const backPos = pos.clone().addScaledVector(dir, -0.45)
    for (let i = 0; i < 5; i++) {
      this.smoke(
        backPos
          .clone()
          .add(
            new V((Math.random() - 0.5) * 0.22, (Math.random() - 0.5) * 0.22, (Math.random() - 0.5) * 0.22),
          ),
        dir
          .clone()
          .multiplyScalar(-(3.2 + Math.random() * 2.8))
          .add(new V((Math.random() - 0.5) * 1.4, 0.6 + Math.random() * 1.0, (Math.random() - 0.5) * 1.4)),
        {
          color: i < 2 ? 0xffa642 : 0x625a52,
          size: 0.42 + Math.random() * 0.2,
          grow: 1.45,
          life: 0.55 + Math.random() * 0.35,
          opacity: 0.66,
          drag: 2.6,
          rise: 0.7,
        },
      )
    }
  }

  rocketExplode(pos: Vec, floorY = 0, skipGroundDecal = false, floorNormal?: Vec) {
    this.audio.rocketExplode(pos)
    this.flashLight(pos, 0xff8824, 22, 24, 0.34)
    this.burst(pos, 0xff6e1c, 64, 16.5)
    this.burst(pos, 0xffe896, 30, 11)
    this.spawnDebris(pos, _up, 0x3b3531, 20, 10.5, 1.55, floorY)
    for (let i = 0; i < 9; i++) {
      this.smoke(
        pos
          .clone()
          .add(new V((Math.random() - 0.5) * 0.9, 0.3 + Math.random() * 0.6, (Math.random() - 0.5) * 0.9)),
        new V((Math.random() - 0.5) * 5.8, 2.8 + Math.random() * 4.2, (Math.random() - 0.5) * 5.8),
        {
          color: i % 2 === 0 ? 0xff8424 : 0xffe482,
          size: 0.95,
          grow: 2.75,
          life: 0.44 + Math.random() * 0.22,
          opacity: 0.84,
          drag: 3.1,
          rise: 1.9,
        },
      )
    }
    for (let i = 0; i < 16; i++) {
      this.smoke(
        pos
          .clone()
          .add(new V((Math.random() - 0.5) * 1.5, 0.25 + Math.random() * 0.8, (Math.random() - 0.5) * 1.5)),
        new V((Math.random() - 0.5) * 4.6, 1.8 + Math.random() * 3.4, (Math.random() - 0.5) * 4.6),
        {
          color: i % 3 === 0 ? 0xb8946a : 0x2c2825,
          size: 0.85 + Math.random() * 0.45,
          grow: 2.0,
          life: 1.8 + Math.random() * 1.1,
          opacity: 0.68,
          drag: 1.7,
          rise: 1.05,
        },
      )
    }
    if (!skipGroundDecal) {
      this.addSurfaceDecal(new V(pos.x, floorY + 0.03, pos.z), floorNormal ?? _up, {
        tile: 'blast_crater',
        scaleX: 2.6,
        scaleY: 2.6,
        tint: 0xffffff,
      })
    }
  }

  soldierFootstep(dist: number, sprint: boolean, heavy: boolean, pos?: Vec, surface: SurfaceType = 'sand') {
    if (dist > 24) return
    this.audio.footstep(surface, sprint, heavy, pos)
  }

  crawlDrag(dist: number, pos: Vec, surface: SurfaceType = 'sand', heavy = false) {
    if (dist <= 22) this.audio.crawlDrag(surface, heavy, pos)
    if (surface === 'sand' || surface === 'concrete') {
      const col = surface === 'sand' ? 0xcfa474 : 0xbdb4a6
      this.smoke(
        new V(
          pos.x + (Math.random() - 0.5) * 0.34,
          Math.max(0.04, pos.y + 0.04),
          pos.z + (Math.random() - 0.5) * 0.34,
        ),
        new V((Math.random() - 0.5) * 0.42, 0.22 + Math.random() * 0.2, (Math.random() - 0.5) * 0.42),
        {
          color: col,
          size: 0.17,
          grow: 0.38,
          life: 0.38,
          opacity: 0.24,
          drag: 2.6,
          rise: 0.16,
        },
      )
    }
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

  grenadeExplode(pos?: Vec, floorY = 0, floorNormal?: Vec) {
    this.audio.explosion(pos)
    if (pos) {
      // Blinding flash + incandescent fire core + rising billowing dark smoke & desert dirt column + wide blast crater!
      this.flashLight(pos, 0xff9428, 16, 18, 0.26)
      this.spawnDebris(pos, _up, 0x3b3531, 14, 8.2, 1.35, floorY)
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
      this.addSurfaceDecal(new V(pos.x, floorY + 0.03, pos.z), floorNormal ?? _up, {
        tile: 'blast_crater',
        scaleX: 1.85,
        scaleY: 1.85,
        tint: 0xffffff,
      })
    }
  }

  /** Heavy M-99 High Explosive concussive demolition VFX + expanding Mach shockwave dome & slab shower! */
  heGrenadeExplode(pos: Vec, radius: number, floorY = 0) {
    this.audio.heGrenadeExplode(pos, radius)
    const rScale = Math.max(0.65, radius / 5.5)
    this.flashLight(
      pos.clone().add(new V(0, 1.8, 0)),
      0xffa638,
      32 * rScale,
      Math.max(26, radius * 5.2),
      0.42,
    )

    // Expanding 3D Mach shockwave dome + ground blast pressure ring scaled to configured HE blast radius!
    let slot = this.heShockwaves[0]
    for (const s of this.heShockwaves) {
      if (!s.active) {
        slot = s
        break
      }
      if (s.age / s.maxAge > slot.age / slot.maxAge) slot = s
    }
    slot.active = true
    slot.age = 0
    slot.maxAge = Math.min(1.05, 0.56 + rScale * 0.22)
    slot.maxRadius = radius * 1.65
    slot.dome.position.set(pos.x, Math.max(0.05, pos.y), pos.z)
    slot.ring.position.set(pos.x, Math.max(0.14, pos.y + 0.12), pos.z)
    slot.dome.scale.setScalar(0.5)
    slot.ring.scale.setScalar(0.6)
    slot.domeMat.uniforms.uColor.value.setHex(0xffd28c).multiplyScalar(2.4)
    slot.domeMat.uniforms.uOpacity.value = 0.72
    slot.ringMat.opacity = 0.82
    slot.dome.visible = true
    slot.ring.visible = true

    // Heavy bursts, concrete slabs, rubble & towering dust/smoke plume
    this.burst(
      pos.clone().add(new V(0, 0.6, 0)),
      0xff9224,
      Math.min(96, Math.round(58 * rScale)),
      18 * rScale,
    )
    this.burst(
      pos.clone().add(new V(0, 0.9, 0)),
      0xfff0a4,
      Math.min(48, Math.round(28 * rScale)),
      12 * rScale,
    )
    this.spawnSlabs(
      pos.clone().add(new V(0, 0.5, 0)),
      _up,
      [0x2a2420, 0x8a8278, 0x525d66, 0xff7c20, 0xcac0b0],
      Math.min(26, Math.round(16 * rScale)),
      12.5 * Math.min(1.4, rScale),
      1.35 * Math.min(1.3, rScale),
      1.25,
      floorY,
    )
    this.spawnDebris(
      pos.clone().add(new V(0, 0.4, 0)),
      _up,
      0x3b3530,
      Math.min(32, Math.round(20 * rScale)),
      12 * rScale,
      1.5,
      floorY,
    )
    const firePuffs = Math.min(14, Math.round(9 * rScale))
    for (let i = 0; i < firePuffs; i++) {
      const a = (i / firePuffs) * Math.PI * 2 + Math.random() * 0.4
      this.smoke(
        pos
          .clone()
          .add(new V(Math.cos(a) * 0.6 * rScale, 0.3 + Math.random() * 0.7, Math.sin(a) * 0.6 * rScale)),
        new V(Math.cos(a) * 5.2 * rScale, 3.2 + Math.random() * 4.4 * rScale, Math.sin(a) * 5.2 * rScale),
        {
          color: i % 2 === 0 ? 0xff9428 : 0xffe484,
          size: 1.05 * rScale,
          grow: 3.1 * rScale,
          life: 0.48 + Math.random() * 0.25,
          opacity: 0.85,
          drag: 2.6,
          rise: 2.2,
        },
      )
    }
    const smokePuffs = Math.min(22, Math.round(15 * rScale))
    for (let i = 0; i < smokePuffs; i++) {
      const a = Math.random() * Math.PI * 2
      const skirt = i >= smokePuffs - 6
      const rad = (skirt ? 1.8 : 0.7) * rScale * (0.6 + Math.random() * 0.9)
      this.smoke(
        pos.clone().add(new V(Math.cos(a) * rad, 0.25 + Math.random() * 0.9, Math.sin(a) * rad)),
        skirt
          ? new V(Math.cos(a) * 9.5 * rScale, 1.0 + Math.random() * 1.4, Math.sin(a) * 9.5 * rScale)
          : new V(Math.cos(a) * 3.8 * rScale, 3.2 + Math.random() * 4.2 * rScale, Math.sin(a) * 3.8 * rScale),
        {
          color: skirt ? 0xcda478 : i % 3 === 0 ? 0x42362d : 0x1c1816,
          size: (skirt ? 1.1 : 1.0) * rScale,
          grow: (skirt ? 3.2 : 2.9) * rScale,
          life: 2.0 + Math.random() * 1.3,
          opacity: skirt ? 0.62 : 0.76,
          drag: skirt ? 1.7 : 1.3,
          rise: skirt ? 0.4 : 1.65,
        },
      )
    }
  }

  /** Forever War Nova Sphere / Nova Bomb blazing exact-radius plasma annihilation VFX! */
  novaExplode(pos: Vec, radius: number, mega = false) {
    this.audio.novaExplode(pos, radius, mega)
    this.flashLight(
      pos.clone().add(new V(0, Math.min(6, radius * 0.45), 0)),
      0x9af8ff,
      mega ? 75 : 42,
      Math.max(36, radius * 5.5),
      mega ? 1.15 : 0.85,
    )

    let slot = this.novaSpheres[0]
    for (const s of this.novaSpheres) {
      if (!s.active) {
        slot = s
        break
      }
      if (s.age / s.maxAge > slot.age / slot.maxAge) slot = s
    }
    slot.active = true
    slot.age = 0
    slot.holdEnd = mega ? 1.05 : 0.72
    slot.maxAge = mega ? 1.75 : 1.32
    slot.radius = radius
    slot.core.position.copy(pos)
    slot.corona.position.copy(pos)
    slot.ring.position.set(pos.x, Math.max(0.16, pos.y + 0.08), pos.z)
    slot.core.scale.setScalar(radius * 0.2)
    slot.corona.scale.setScalar(radius * 0.25)
    slot.ring.scale.setScalar(radius * 0.3)
    slot.coreMat.uniforms.uTime.value = 0
    slot.coreMat.uniforms.uEnergy.value = 1
    slot.coronaMat.uniforms.uEnergy.value = 1
    slot.ringMat.opacity = 0.88
    slot.core.visible = true
    slot.corona.visible = true
    slot.ring.visible = true

    // Clean luminous cyan-white vapor plasma sparks right along the exact spherical shell (zero muddy rubble!)
    this.burst(pos, 0x8efaff, mega ? 64 : 34, Math.min(22, radius * 2.1))
    this.burst(pos, 0xffffff, mega ? 36 : 18, Math.min(16, radius * 1.4))
  }

  /** Brief rising white-cyan vapor shimmer when a soldier or prop is completely vaporized by Nova. */
  vaporizeMotes(pos: Vec, count = 14) {
    this.burst(pos, 0x9cf8ff, count, 3.8)
    for (let i = 0; i < 4; i++) {
      this.smoke(
        pos
          .clone()
          .add(new V((Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 0.9, (Math.random() - 0.5) * 0.5)),
        new V((Math.random() - 0.5) * 0.8, 1.8 + Math.random() * 1.6, (Math.random() - 0.5) * 0.8),
        {
          color: i % 2 === 0 ? 0xb8fbff : 0xffffff,
          size: 0.38,
          grow: 0.95,
          life: 0.55 + Math.random() * 0.25,
          opacity: 0.62,
          drag: 2.2,
          rise: 1.4,
        },
      )
    }
  }

  /** Render live 3D ballistic throw arc OR Strike Drone designation beam + exact blast radius preview. */
  updateGrenadePreview(
    points: readonly Vec[],
    landingPos: Vec,
    blastRadius: number,
    kind: GrenadeKind,
    dangerClose: boolean,
    fuseFrac: number,
    time: number,
    cooking = true,
    laserOrigin?: Vec | null,
  ) {
    const isDrone = isDroneGrenade(kind)
    const baseHex = dangerClose
      ? 0xff2818
      : kind === 'nova'
        ? 0x5cf4ff
        : kind === 'he_strike'
          ? 0xff5228
          : kind === 'he_rocket'
            ? 0xff9c2a
            : kind === 'he'
              ? 0xff8224
              : 0xa6e85c
    const urgent = cooking && fuseFrac < 0.35
    const pulse = cooking
      ? 0.78 + 0.24 * Math.sin(time * (urgent ? 24 : 11))
      : 0.9 + 0.1 * Math.sin(time * 4.2)
    const glowScale = cooking ? 1.75 : 1.42
    this.previewBeadMat.color.setHex(baseHex).multiplyScalar(glowScale * pulse)
    this.previewRingMat.color.setHex(baseHex).multiplyScalar((cooking ? 1.85 : 1.52) * pulse)
    this.previewRingMat.opacity = (dangerClose ? 0.84 : cooking ? 0.68 : 0.56) * pulse
    this.previewCoreDotMat.color
      .setHex(dangerClose ? 0xff4228 : 0xffffff)
      .multiplyScalar(cooking ? 1.9 : 1.55)

    const startIdx = isDrone ? 0 : points.length > 3 ? 2 : 0
    const count = Math.min(48, Math.max(0, points.length - startIdx))
    const totalSpan = points.length > 1 ? points[0].distanceTo(landingPos) : 0
    const farBoost = Math.min(1.65, 1 + Math.max(0, totalSpan - 18) * 0.015)
    for (let i = 0; i < count; i++) {
      const p = points[i + startIdx]
      const t = count > 1 ? i / (count - 1) : 0
      const sc = (0.72 + 0.42 * (1 - t)) * (1 + t * (farBoost - 1)) * (urgent ? 1.15 : 1.0)
      _dummy.position.copy(p)
      _dummy.quaternion.identity()
      _dummy.scale.setScalar(sc)
      _dummy.updateMatrix()
      this.previewBeads.setMatrixAt(i, _dummy.matrix)
    }
    this.previewBeads.count = count
    if (count > 0) this.previewBeads.instanceMatrix.needsUpdate = true

    const ringY = Math.max(-9.45, landingPos.y + 0.05)
    this.previewRing.position.set(landingPos.x, ringY, landingPos.z)
    this.previewRing.scale.setScalar(Math.max(0.6, blastRadius))
    this.previewCoreDot.position.set(landingPos.x, ringY + 0.01, landingPos.z)
    this.previewCoreDot.scale.setScalar(1 + (cooking ? 0.14 : 0.06) * Math.sin(time * (cooking ? 9 : 4.2)))

    // Show 3D blast sphere volume + laser designation beam for drone-delivered ordnance (Nova & HE Drones)!
    this.previewNovaSphere.visible = isDrone
    if (isDrone) {
      this.previewNovaSphere.position.copy(landingPos)
      this.previewNovaSphere.scale.setScalar(Math.max(0.6, blastRadius))
      this.previewNovaSphereMat.uniforms.uColor.value.setHex(baseHex).multiplyScalar(glowScale * pulse)
      this.previewNovaSphereMat.uniforms.uOpacity.value = dangerClose ? 0.44 : kind === 'nova' ? 0.28 : 0.24
    }

    if (isDrone && laserOrigin) {
      const len = laserOrigin.distanceTo(landingPos)
      if (len > 0.35) {
        this.previewLaserBeam.position.copy(laserOrigin).lerp(landingPos, 0.5)
        this.previewLaserBeam.scale.set(0.65, len, 0.65)
        _bZ.copy(landingPos).sub(laserOrigin).divideScalar(len)
        this.previewLaserBeam.quaternion.setFromUnitVectors(_bUp.set(0, 1, 0), _bZ)
        this.previewLaserMat.color.setHex(baseHex).multiplyScalar(2.2 * pulse)
        this.previewLaserMat.opacity = dangerClose ? 0.85 : 0.64
        this.previewLaserBeam.visible = true
      } else {
        this.previewLaserBeam.visible = false
      }
    } else {
      this.previewLaserBeam.visible = false
    }

    this.grenadePreviewRoot.visible = true
  }

  hideGrenadePreview() {
    this.grenadePreviewRoot.visible = false
    this.previewNovaSphere.visible = false
    this.previewLaserBeam.visible = false
  }

  casingClink(kind: CasingKind, pos?: Vec, surface: SurfaceType = 'concrete') {
    this.audio.casingClink(kind, pos, surface)
  }

  updateSaberLight(active: boolean, pos?: Vec, intensity = 1.6, color = 0x38e4ff, distance = 4.6) {
    if (!active || !pos || intensity <= 0.01) {
      this.saberWorldLight.intensity = 0
      return
    }
    this.saberWorldLight.position.copy(pos)
    this.saberWorldLight.intensity = intensity
    this.saberWorldLight.distance = distance
    this.saberWorldLight.color.setHex(color)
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

  saberEnvSlash(
    points: readonly Vec[],
    normals: readonly Vec[],
    surface: SurfaceType,
    propHit = false,
    placeDecals = true,
  ) {
    if (!points.length) return
    const mid = points[Math.floor(points.length / 2)]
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
      if (placeDecals) this.addBulletDecal(pt, n, surface === 'metal' ? 0.28 : 0.24, true)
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

  /** X-4 Max-Setting Phase Disintegrator beam: incandescent white-magenta core + violet outer sheath + helical ion rings! */
  disintegratorBeam(a: Vec, b: Vec) {
    this.line(a, b, 0xffffff, 0.022, 0.28)
    this.line(a, b, 0xff52c4, 0.062, 0.36)
    this.line(a, b, 0xa82eff, 0.095, 0.42)
    this.flashLight(a, 0xff5cc8, 8.8, 12, 0.16)
    const dir = b.clone().sub(a)
    const len = dir.length()
    if (len < 0.6) return
    dir.divideScalar(len)
    const u = new V(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0).cross(dir).normalize()
    const v = new V().crossVectors(dir, u).normalize()
    const steps = Math.min(28, Math.max(8, Math.floor(len * 1.4)))
    const pPrev = new V()
    const pCurr = new V()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const dist = t * Math.min(len, 48)
      const ang = t * Math.PI * 10
      const rad = 0.075 + 0.035 * Math.sin(t * Math.PI)
      pCurr
        .copy(a)
        .addScaledVector(dir, dist)
        .addScaledVector(u, Math.cos(ang) * rad)
        .addScaledVector(v, Math.sin(ang) * rad)
      if (i > 0) this.line(pPrev, pCurr, i % 2 === 0 ? 0xff70d8 : 0xc052ff, 0.016, 0.34)
      pPrev.copy(pCurr)
    }
  }

  /** Rising glowing magenta/orange/white ionization ash & ember motes from a disintegrating target! */
  disintegrateAshBurst(center: Vec, count = 14) {
    let minIdx = MAX_PARTICLES
    let maxIdx = -1
    for (let i = 0; i < count; i++) {
      const col = i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0xff66cc : 0xff9a44
      const idx = this.allocParticle(col, 0.55 + Math.random() * 0.75, 2.8)
      const p = this.particles[idx]
      p.pos.set(
        center.x + (Math.random() - 0.5) * 0.58,
        center.y + (Math.random() - 0.45) * 1.45,
        center.z + (Math.random() - 0.5) * 0.58,
      )
      p.vel.set((Math.random() - 0.5) * 1.25, 1.85 + Math.random() * 2.6, (Math.random() - 0.5) * 1.25)
      p.moving = true
      const s = 0.02 + Math.random() * 0.024
      p.scale.set(s, s * 1.6, s)
      _dummy.position.copy(p.pos)
      _dummy.rotation.set(0, 0, 0)
      _dummy.scale.copy(p.scale)
      _dummy.updateMatrix()
      p.quat.copy(_dummy.quaternion)
      this.particleMesh.setMatrixAt(idx, _dummy.matrix)
      if (idx < minIdx) minIdx = idx
      if (idx > maxIdx) maxIdx = idx
    }
    markRangeDirty(this.particleMesh.instanceMatrix, minIdx, maxIdx, this.particleCount)
    this.smoke(
      center,
      new V((Math.random() - 0.5) * 0.5, 1.1 + Math.random() * 0.7, (Math.random() - 0.5) * 0.5),
      {
        color: 0xc862d8,
        size: 0.44,
        grow: 1.35,
        life: 0.72,
        opacity: 0.34,
        drag: 2.0,
        rise: 1.3,
      },
    )
  }

  /** SG-12 Dragon's Breath roaring magnesium muzzle fireball + spark cone! */
  dragonFireMuzzle(muzzle: Vec, dir: Vec) {
    this.flashLight(muzzle, 0xffaa28, 12.5, 13, 0.14)
    this.burst(muzzle.clone().addScaledVector(dir, 0.25), 0xffe484, 24, 14)
    for (let i = 0; i < 4; i++) {
      _fxScratchA.copy(muzzle).addScaledVector(dir, 0.2 + i * 0.26)
      _fxScratchB
        .copy(dir)
        .multiplyScalar(7.5 + i * 2.4)
        .add(_fxScratchC.set((Math.random() - 0.5) * 2.8, (Math.random() - 0.3) * 2.2, (Math.random() - 0.5) * 2.8))
      this.smoke(_fxScratchA, _fxScratchB, {
        color: i < 2 ? 0xffe074 : 0xff6e14,
        size: 0.36 + i * 0.12,
        grow: 1.45,
        life: 0.28 + Math.random() * 0.14,
        opacity: 0.85,
        drag: 4.5,
        rise: 1.4,
      })
    }
  }

  /** Volumetric flame & ember plume emitted continuously by a burning Dragon's Breath victim! */
  burningPlume(pos: Vec) {
    this.flashLight(pos, 0xff7a18, 6.5, 8.5, 0.12)
    this.burst(pos, 0xffb838, 6, 4.4)
    _fxScratchA.set(
      pos.x + (Math.random() - 0.5) * 0.36,
      pos.y + (Math.random() - 0.25) * 0.65,
      pos.z + (Math.random() - 0.5) * 0.36,
    )
    _fxScratchB.set((Math.random() - 0.5) * 0.9, 1.9 + Math.random() * 1.4, (Math.random() - 0.5) * 0.9)
    this.smoke(_fxScratchA, _fxScratchB, {
      color: Math.random() < 0.6 ? 0xff7e18 : 0xffe068,
      size: 0.34 + Math.random() * 0.16,
      grow: 0.95,
      life: 0.36 + Math.random() * 0.18,
      opacity: 0.82,
      drag: 2.2,
      rise: 2.1,
    })
    if (Math.random() < 0.55) {
      this.smoke(_fxScratchA, _fxScratchB.clone().multiplyScalar(0.65), {
        color: 0x1e1815,
        size: 0.42,
        grow: 1.35,
        life: 0.95,
        opacity: 0.42,
        drag: 1.8,
        rise: 1.6,
      })
    }
  }

  /** SG-12 Breacher Slug concussive CSG breach dust burst & concrete spall! */
  breacherBlast(pos: Vec, normal: Vec, carvedWall: boolean) {
    if (carvedWall) this.audio.breacherCarve(pos)
    this.flashLight(pos, 0xff8a30, carvedWall ? 16 : 11, carvedWall ? 15 : 11, 0.18)
    this.burst(pos, 0xffbe68, carvedWall ? 26 : 16, 11.5)
    this.spawnDebris(pos, normal, 0x8e8474, carvedWall ? 14 : 8, carvedWall ? 10.5 : 7.5, carvedWall ? 1.4 : 1.0)
    for (let i = 0; i < (carvedWall ? 5 : 3); i++) {
      _fxScratchA.copy(pos).addScaledVector(normal, 0.12 + i * 0.08)
      _fxScratchB
        .copy(normal)
        .multiplyScalar(2.4 + Math.random() * 3.2)
        .add(_fxScratchC.set((Math.random() - 0.5) * 3.2, 0.6 + Math.random() * 1.8, (Math.random() - 0.5) * 3.2))
      this.smoke(_fxScratchA, _fxScratchB, {
        color: i === 0 ? 0xffa652 : 0xb8aa96,
        size: i === 0 ? 0.58 : 0.72 + Math.random() * 0.25,
        grow: 2.1,
        life: i === 0 ? 0.28 : 1.15 + Math.random() * 0.45,
        opacity: i === 0 ? 0.8 : 0.58,
        drag: 2.6,
        rise: 0.65,
      })
    }
  }

  /** M-77 Sawblade high-energy metallic wall ricochet spark burst & zing! */
  sawRicochetBurst(pos: Vec, normal: Vec) {
    this.audio.sawRicochet(pos)
    this.flashLight(pos, 0xff9a38, 10.5, 10, 0.12)
    this.burst(pos, 0xffe49c, 22, 13.5)
    this.burst(pos, 0xff6e20, 14, 9.5)
    this.smoke(pos, normal.clone().multiplyScalar(2.2), {
      color: 0xffaa48,
      size: 0.28,
      grow: 0.9,
      life: 0.24,
      opacity: 0.65,
      drag: 4.0,
      rise: 0.5,
    })
  }

  /** M-77 Sawblade razor-thin incandescent cut seam flash when bisecting a soldier! */
  sawBisectFlash(pos: Vec, cutTangent: Vec, colorHex = 0xff5a28) {
    this.audio.sawBisect(pos)
    this.flashLight(pos, colorHex, 14, 12, 0.22)
    const a = pos.clone().addScaledVector(cutTangent, -0.58)
    const b = pos.clone().addScaledVector(cutTangent, 0.58)
    this.line(a, b, 0xfff8e8, 0.024, 0.24)
    this.line(a, b, colorHex, 0.068, 0.32)
    this.burst(pos, 0xff9844, 18, 8.8)
  }

  /** K-50 Cryo-Stasis Lance beam: white-hot zero-kelvin core + cyan frost ribbon + sublimation vapor trail */
  cryoBeam(a: Vec, b: Vec) {
    this.line(a, b, 0xf6ffff, 0.018, 0.24)
    this.line(a, b, 0x56eeff, 0.046, 0.34)
    this.flashLight(a, 0x86faff, 6.2, 9.5, 0.11)
    const dir = b.clone().sub(a)
    const len = dir.length()
    if (len < 0.8) return
    dir.divideScalar(len)
    const count = Math.min(8, Math.max(2, Math.floor(len / 3.8)))
    for (let i = 1; i <= count; i++) {
      const dist = (i / (count + 1)) * Math.min(len, 36)
      const pt = a.clone().addScaledVector(dir, dist)
      this.smoke(
        pt,
        new V((Math.random() - 0.5) * 0.45, -0.12 - Math.random() * 0.22, (Math.random() - 0.5) * 0.45),
        {
          color: 0xd8faff,
          size: 0.18,
          grow: 0.62,
          life: 0.9 + Math.random() * 0.35,
          opacity: 0.34,
          drag: 2.0,
          rise: -0.08,
        },
      )
    }
  }

  /** Flash-freeze instant crystallization burst wrapping a newly frozen soldier */
  cryoFreezeBurst(pos: Vec, floorY = 0.02) {
    this.audio.cryoFreeze(pos)
    this.flashLight(pos, 0x86faff, 12.5, 13, 0.24)
    this.burst(pos, 0xe8ffff, 24, 7.6)
    this.burst(pos, 0x52e4ff, 18, 5.4)
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.4
      const spd = 1.6 + Math.random() * 2.1
      _fxScratchA.set(
        pos.x + Math.cos(ang) * 0.22,
        pos.y + (Math.random() - 0.3) * 0.8,
        pos.z + Math.sin(ang) * 0.22,
      )
      _fxScratchB.set(Math.cos(ang) * spd, -0.25 + Math.random() * 0.85, Math.sin(ang) * spd)
      this.smoke(_fxScratchA, _fxScratchB, {
        color: i % 2 === 0 ? 0xe4fcff : 0x9ef2ff,
        size: 0.42 + Math.random() * 0.2,
        grow: 1.2,
        life: 1.25 + Math.random() * 0.55,
        opacity: 0.5,
        drag: 2.1,
        rise: -0.12,
      })
    }
    _fxScratchA.set(pos.x, floorY + 0.02, pos.z)
    this.addSurfaceDecal(_fxScratchA, _up, {
      tile: 'arc_web',
      scaleX: 1.35,
      scaleY: 1.35,
      tint: 0xdafaff,
      glow: { startColor: 0x96faff, midColor: 0x2ec8ff, intensity: 2.2, duration: 5.5 },
    })
  }

  /** Subtle cold vapor drifting off a standing frozen ice statue */
  cryoMistWisp(pos: Vec) {
    _fxScratchA.set(
      pos.x + (Math.random() - 0.5) * 0.45,
      pos.y + 0.35 + Math.random() * 0.95,
      pos.z + (Math.random() - 0.5) * 0.45,
    )
    _fxScratchB.set((Math.random() - 0.5) * 0.35, -0.18 - Math.random() * 0.16, (Math.random() - 0.5) * 0.35)
    this.smoke(_fxScratchA, _fxScratchB, {
      color: 0xd8faff,
      size: 0.22 + Math.random() * 0.12,
      grow: 0.58,
      life: 0.95 + Math.random() * 0.45,
      opacity: 0.24,
      drag: 1.8,
      rise: -0.1,
    })
  }

  /** Crystalline ice chipping burst when light gunfire cracks a frozen statue */
  cryoChipBurst(pos: Vec, dir: Vec, floorY = 0.025) {
    this.audio.cryoShatter(pos, false)
    this.flashLight(pos, 0xa8fcff, 4.5, 6.5, 0.08)
    this.burst(pos, 0xdcfcff, 12, 6.2)
    this.spawnIceShards(pos, dir, 8, 5.2, 0.78, [0.22, 0.24, 0.22], floorY)
    _fxScratchB
      .copy(dir)
      .multiplyScalar(-0.8)
      .add(_fxScratchC.set((Math.random() - 0.5) * 0.9, 0.2, (Math.random() - 0.5) * 0.9))
    this.smoke(pos, _fxScratchB, {
      color: 0xe0fcff,
      size: 0.28,
      grow: 0.85,
      life: 0.85,
      opacity: 0.44,
      drag: 2.3,
      rise: -0.08,
    })
  }

  /** Catastrophic ice-statue shatter explosion into sparkling 3D ice chunks & cold mist! */
  cryoShatterBurst(pos: Vec, dir: Vec, headOnly = false, floorY = 0.025) {
    this.audio.cryoShatter(pos, !headOnly)
    this.flashLight(pos, 0x9cfaff, headOnly ? 7.5 : 14, headOnly ? 9 : 14, headOnly ? 0.14 : 0.24)
    this.burst(pos, 0xf2ffff, headOnly ? 16 : 32, headOnly ? 7.5 : 10.5)
    this.burst(pos, 0x56e8ff, headOnly ? 10 : 22, headOnly ? 5.8 : 8.2)
    this.spawnIceShards(
      pos,
      dir,
      headOnly ? 14 : 34,
      headOnly ? 5.8 : 7.4,
      headOnly ? 0.92 : 1.38,
      headOnly ? [0.24, 0.26, 0.24] : [0.56, 1.35, 0.52],
      floorY,
    )
    const puffs = headOnly ? 3 : 6
    for (let i = 0; i < puffs; i++) {
      _fxScratchA.set(
        pos.x + (Math.random() - 0.5) * (headOnly ? 0.3 : 0.65),
        pos.y + (Math.random() - 0.4) * (headOnly ? 0.25 : 1.1),
        pos.z + (Math.random() - 0.5) * (headOnly ? 0.3 : 0.65),
      )
      _fxScratchB.set((Math.random() - 0.5) * 3.2, 0.3 + Math.random() * 1.4, (Math.random() - 0.5) * 3.2)
      this.smoke(_fxScratchA, _fxScratchB, {
        color: i % 2 === 0 ? 0xe8feff : 0xa0f2ff,
        size: headOnly ? 0.34 : 0.58,
        grow: headOnly ? 0.9 : 1.55,
        life: 1.15 + Math.random() * 0.55,
        opacity: 0.5,
        drag: 2.0,
        rise: -0.1,
      })
    }
  }

  /** VX-07 Mass-Reactive Bolter micro-RPG detonation VFX (tuned for crisp full-auto performance) */
  bolterExplode(pos: Vec, normal?: Vec) {
    this.audio.bolterExplode(pos)
    this.flashLight(pos, 0xff7a1c, 16.5, 16, 0.2)
    this.burst(pos, 0xff6e18, 26, 13.5)
    this.burst(pos, 0xffe48c, 14, 9.2)
    const n = normal && normal.lengthSq() > 0.1 ? normal : _up
    this.spawnDebris(pos, n, 0x3a322d, 8, 8.6, 1.2)
    for (let i = 0; i < 3; i++) {
      _fxScratchA.set(
        pos.x + (Math.random() - 0.5) * 0.42,
        pos.y + (Math.random() - 0.2) * 0.42,
        pos.z + (Math.random() - 0.5) * 0.42,
      )
      _fxScratchB.set((Math.random() - 0.5) * 4.2, 1.8 + Math.random() * 2.8, (Math.random() - 0.5) * 4.2)
      this.smoke(_fxScratchA, _fxScratchB, {
        color: i % 2 === 0 ? 0xff8224 : 0xffe078,
        size: 0.64,
        grow: 1.9,
        life: 0.3 + Math.random() * 0.14,
        opacity: 0.84,
        drag: 3.4,
        rise: 1.5,
      })
    }
    for (let i = 0; i < 4; i++) {
      _fxScratchA.set(
        pos.x + (Math.random() - 0.5) * 0.72,
        pos.y + 0.1 + Math.random() * 0.4,
        pos.z + (Math.random() - 0.5) * 0.72,
      )
      _fxScratchB.set((Math.random() - 0.5) * 3.0, 1.1 + Math.random() * 2.2, (Math.random() - 0.5) * 3.0)
      this.smoke(_fxScratchA, _fxScratchB, {
        color: i % 3 === 0 ? 0xb4926c : 0x2e2824,
        size: 0.56 + Math.random() * 0.22,
        grow: 1.45,
        life: 0.95 + Math.random() * 0.55,
        opacity: 0.6,
        drag: 1.9,
        rise: 0.9,
      })
    }
  }

  /** M-90 Singularity Generator grav-lance beam: incandescent violet core + spiraling warp helix */
  singularityBeam(a: Vec, b: Vec) {
    this.line(a, b, 0xf6e6ff, 0.024, 0.38)
    this.line(a, b, 0xb048ff, 0.064, 0.48)
    this.flashLight(a, 0xb854ff, 8.2, 12, 0.14)
    _fxScratchA.copy(b).sub(a)
    const len = _fxScratchA.length()
    if (len < 0.8) return
    _fxScratchA.divideScalar(len)
    if (Math.abs(_fxScratchA.y) < 0.9) _fxScratchB.set(0, 1, 0)
    else _fxScratchB.set(1, 0, 0)
    _fxScratchC.crossVectors(_fxScratchA, _fxScratchB).normalize()
    _fxScratchD.crossVectors(_fxScratchA, _fxScratchC).normalize()
    const steps = Math.min(20, Math.max(6, Math.floor(len * 1.15)))
    const maxLen = Math.min(len, 42)
    let prevX = a.x
    let prevY = a.y
    let prevZ = a.z
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const dist = t * maxLen
      const ang = dist * 2.9
      const rad = 0.1 + Math.sin(t * Math.PI) * 0.09
      const ca = Math.cos(ang) * rad
      const sa = Math.sin(ang) * rad
      const cx = a.x + _fxScratchA.x * dist + _fxScratchC.x * ca + _fxScratchD.x * sa
      const cy = a.y + _fxScratchA.y * dist + _fxScratchC.y * ca + _fxScratchD.y * sa
      const cz = a.z + _fxScratchA.z * dist + _fxScratchC.z * ca + _fxScratchD.z * sa
      if (i > 0) {
        _fxScratchB.set(prevX, prevY, prevZ)
        _fxRandDir.set(cx, cy, cz)
        this.line(_fxScratchB, _fxRandDir, i % 2 ? 0xd27eff : 0x6ef2ff, 0.018, 0.46)
      }
      prevX = cx
      prevY = cy
      prevZ = cz
    }
  }

  /** Emit inward-rushing matter & plasma streaks pulled straight into an active Singularity core (zero allocations)! */
  singularityVortexStep(center: Vec, radius: number) {
    let minIdx = MAX_PARTICLES
    let maxIdx = -1
    const span = Math.max(1.5, radius - 1.6)
    for (let i = 0; i < 3; i++) {
      _fxRandDir.randomDirection()
      const r = 1.6 + Math.random() * span
      _fxScratchA.copy(center).addScaledVector(_fxRandDir, r)
      const idx = this.allocParticle(
        i === 0 ? 0xf2d8ff : i === 1 ? 0xb452ff : 0x6af2ff,
        0.22 + Math.random() * 0.14,
        2.3,
      )
      const p = this.particles[idx]
      p.pos.copy(_fxScratchA)
      _fxScratchB.copy(center).sub(_fxScratchA).normalize()
      _fxScratchC.set(-_fxScratchB.z, 0.15, _fxScratchB.x).normalize()
      p.vel
        .copy(_fxScratchB)
        .multiplyScalar(r * 3.4)
        .addScaledVector(_fxScratchC, 2.2)
      p.moving = true
      p.scale.set(0.022, 0.022, 0.28 + Math.random() * 0.2)
      _target.copy(_fxScratchA).add(p.vel)
      _dummy.position.copy(p.pos)
      _dummy.scale.copy(p.scale)
      _dummy.up.copy(_up)
      _dummy.lookAt(_target)
      _dummy.updateMatrix()
      p.quat.copy(_dummy.quaternion)
      this.particleMesh.setMatrixAt(idx, _dummy.matrix)
      if (idx < minIdx) minIdx = idx
      if (idx > maxIdx) maxIdx = idx
    }
    markRangeDirty(this.particleMesh.instanceMatrix, minIdx, maxIdx, this.particleCount)
  }

  /** Electric-violet Hawking collapse detonation when a Singularity pinches shut! */
  singularityCollapse(pos: Vec, floorY = 0.02, floorNormal?: Vec) {
    this.audio.singularityCollapse(pos)
    this.flashLight(pos, 0xc864ff, 26, 26, 0.36)
    this.burst(pos, 0xd888ff, 44, 17.5)
    this.burst(pos, 0x6af4ff, 22, 13.5)
    this.spawnDebris(pos, _up, 0x2c2236, 14, 11.2, 1.45, floorY)
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2
      _fxScratchA.set(
        pos.x + Math.cos(ang) * 0.45,
        pos.y + (Math.random() - 0.3) * 0.5,
        pos.z + Math.sin(ang) * 0.45,
      )
      _fxScratchB.set(Math.cos(ang) * 6.5, 1.4 + Math.random() * 2.8, Math.sin(ang) * 6.5)
      this.smoke(_fxScratchA, _fxScratchB, {
        color: i % 2 === 0 ? 0xb452ff : 0x5c26a8,
        size: 0.92,
        grow: 2.9,
        life: 0.52 + Math.random() * 0.22,
        opacity: 0.76,
        drag: 2.6,
        rise: 1.2,
      })
    }
    for (let i = 0; i < 8; i++) {
      _fxScratchA.set(
        pos.x + (Math.random() - 0.5) * 1.2,
        pos.y + (Math.random() - 0.2) * 0.8,
        pos.z + (Math.random() - 0.5) * 1.2,
      )
      _fxScratchB.set((Math.random() - 0.5) * 4.4, 1.6 + Math.random() * 3.0, (Math.random() - 0.5) * 4.4)
      this.smoke(_fxScratchA, _fxScratchB, {
        color: i % 3 === 0 ? 0xb896d6 : 0x221b2c,
        size: 0.86 + Math.random() * 0.32,
        grow: 2.1,
        life: 1.45 + Math.random() * 0.75,
        opacity: 0.6,
        drag: 1.7,
        rise: 0.9,
      })
    }
    _fxScratchA.set(pos.x, floorY + 0.03, pos.z)
    this.addSurfaceDecal(_fxScratchA, floorNormal ?? _up, {
      tile: 'blast_crater',
      scaleX: 2.75,
      scaleY: 2.75,
      tint: 0xd8c4ff,
      glow: { startColor: 0xc864ff, midColor: 0x4e18b8, intensity: 3.1, duration: 4.8, flicker: true },
    })
  }

  /** Ultra-thin hyper-velocity AP tungsten needle tracer (razor-sharp white core + tungsten shock wake) */
  apTracer(a: Vec, b: Vec, wakeColor = 0x86ffd0) {
    this.line(a, b, 0xffffff, 0.0045, 0.085)
    this.line(a, b, wakeColor, 0.011, 0.115)
  }

  /** SR-01 Oracle adaptive Omnimatter dart tracer: incandescent white-prism core + live synthesized payload wake! */
  smartTracer(a: Vec, b: Vec, accentHex = 0x88f4ff, secondaryHex = 0xc878ff) {
    this.line(a, b, 0xffffff, 0.0044, 0.095)
    this.line(a, b, accentHex, 0.0115, 0.145)
    this.line(a, b, secondaryHex, 0.018, 0.085)
  }

  /** Subtle prism shimmer vapor vented from the SR-01 Oracle's fluted caseless micro-forge shroud */
  smartMuzzleVent(pos: Vec, dir: Vec, accentHex = 0x88f4ff) {
    this.smoke(
      pos.clone().addScaledVector(dir, 0.12),
      dir
        .clone()
        .multiplyScalar(1.9)
        .add(new V((Math.random() - 0.5) * 0.45, 0.22 + Math.random() * 0.2, (Math.random() - 0.5) * 0.45)),
      {
        color: accentHex,
        size: 0.11,
        grow: 0.34,
        life: 0.28,
        opacity: 0.28,
        drag: 4.2,
        rise: 0.25,
      },
    )
    this.burst(pos.clone().addScaledVector(dir, 0.08), accentHex, 4, 3.8)
  }

  /**
   * SR-01 Oracle Surgical Bio-Disruptor / Nerve-Collapse Pulse:
   * Clean glowing micro-impact flash + luminous iridescent neural-cascade arc racing from impact -> heart core -> skull!
   */
  smartDisruptorPulse(impactPt: Vec, corePt: Vec, headPt: Vec, accentHex = 0xc878ff) {
    this.flashLight(impactPt, accentHex, 4.4, 5.2, 0.095)
    // Clean iridescent prism bursts at surgical entry point & heart/neural shutdown
    this.burst(impactPt, 0xffffff, 5, 4.8)
    this.burst(impactPt, 0x8cf4ff, 8, 5.4)
    this.burst(impactPt, accentHex, 8, 4.2)
    // Luminous neural-cascade filaments visibly tracing from struck limb/body up through the heart core & brain!
    if (impactPt.distanceToSquared(corePt) > 0.015) {
      this.line(impactPt, corePt, 0x98f6ff, 0.014, 0.19)
      this.line(impactPt, corePt, accentHex, 0.024, 0.14)
    }
    if (corePt.distanceToSquared(headPt) > 0.01) {
      this.line(corePt, headPt, accentHex, 0.014, 0.21)
      this.line(corePt, headPt, 0xffffff, 0.006, 0.16)
    }
    this.burst(headPt, accentHex, 6, 3.2)
    this.smoke(
      impactPt.clone(),
      new V((Math.random() - 0.5) * 0.35, 0.65, (Math.random() - 0.5) * 0.35),
      {
        color: accentHex,
        size: 0.14,
        grow: 0.42,
        life: 0.46,
        opacity: 0.36,
        drag: 3.0,
        rise: 0.55,
      },
    )
  }

  /** Focused supersonic exit spray jet shooting out the far side of a penetrated barrier, crate, barrel, or container */
  barrierExitBurst(pos: Vec, dir: Vec, surface: ImpactSurface) {
    const isMetal = surface === 'metal'
    const isGlass = surface === 'glass'
    const col = isMetal ? 0xd8fff0 : isGlass ? 0xe0f8ff : surface === 'sand' ? 0xdcb484 : 0xd6cfc2
    const n = isMetal ? 8 : 5
    let minIdx = MAX_PARTICLES
    let maxIdx = -1
    for (let i = 0; i < n; i++) {
      const idx = this.allocParticle(
        i % 2 === 0 ? 0xffffff : col,
        0.12 + Math.random() * 0.16,
        isMetal ? 2.2 : 1.35,
      )
      const p = this.particles[idx]
      p.pos.copy(pos)
      p.vel
        .copy(dir)
        .add(new V((Math.random() - 0.5) * 0.32, (Math.random() - 0.5) * 0.32, (Math.random() - 0.5) * 0.32))
        .normalize()
        .multiplyScalar(6.5 + Math.random() * 4.5)
      p.moving = true
      p.scale.set(0.011, 0.011, 0.14)
      _target.copy(pos).add(p.vel)
      _dummy.position.copy(p.pos)
      _dummy.scale.copy(p.scale)
      _dummy.up.copy(_up)
      _dummy.lookAt(_target)
      _dummy.updateMatrix()
      p.quat.copy(_dummy.quaternion)
      this.particleMesh.setMatrixAt(idx, _dummy.matrix)
      if (idx < minIdx) minIdx = idx
      if (idx > maxIdx) maxIdx = idx
    }
    markRangeDirty(this.particleMesh.instanceMatrix, minIdx, maxIdx, this.particleCount)
    this.smoke(
      pos.clone().addScaledVector(dir, 0.05),
      dir
        .clone()
        .multiplyScalar(1.8)
        .add(new V((Math.random() - 0.5) * 0.4, 0.25 + Math.random() * 0.3, (Math.random() - 0.5) * 0.4)),
      {
        color: isMetal ? 0xc8d8d4 : 0xd2cabd,
        size: 0.11,
        grow: 0.38,
        life: 0.45,
        opacity: 0.34,
        drag: 3.4,
      },
    )
  }

  spawnCasing(pos: Vec, vel: Vec, kind: CasingKind = 'rifle', floorY = 0) {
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
          floorY: 0.018,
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
    c.floorY = Math.min(pos.y, floorY + 0.018)
    if (kind === 'heavy') c.scale.set(1.55, 2.05, 1.55)
    else if (kind === 'shotgun') c.scale.set(1.75, 1.45, 1.75)
    else if (kind === 'pistol') c.scale.set(0.68, 0.72, 0.68)
    else c.scale.set(0.95, 1.0, 0.95)
    _dummy.position.copy(c.pos)
    _dummy.rotation.copy(c.euler)
    _dummy.scale.copy(c.scale)
    _dummy.updateMatrix()
    this.casingMesh.setMatrixAt(idx, _dummy.matrix)
    _color.setHex(
      kind === 'shotgun' ? 0xc82420 : kind === 'heavy' ? 0xf2c858 : kind === 'pistol' ? 0xf0e0a8 : 0xe6be50,
    )
    this.casingMesh.setColorAt(idx, _color)
    markRangeDirty(this.casingMesh.instanceMatrix, idx, idx, this.casingCount)
    markRangeDirty(this.casingMesh.instanceColor, idx, idx, this.casingCount)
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

  acquireGrenade(kind: GrenadeKind = 'frag'): GrenadeVisual | null {
    const slot = this.grenadePool.find((g) => !g.inUse)
    if (!slot) return null
    slot.inUse = true
    const heLike = isHeGrenade(kind)
    slot.fragGroup.visible = kind === 'frag'
    slot.heGroup.visible = heLike
    slot.novaGroup.visible = kind === 'nova'
    const haloHex = kind === 'nova' ? 0x5cf4ff : heLike ? 0xff8a1c : 0xff3b1c
    ;(slot.halo.material as T.SpriteMaterial).color.setHex(haloHex)
    slot.ledMat.color.setHex(haloHex).multiplyScalar(2.2)
    slot.root.visible = true
    return slot
  }

  releaseGrenade(g: GrenadeVisual) {
    g.inUse = false
    g.root.visible = false
  }

  acquireRocket(): RocketVisual | null {
    const slot = this.rocketPool.find((r) => !r.inUse)
    if (!slot) return null
    slot.inUse = true
    slot.root.visible = true
    return slot
  }

  releaseRocket(r: RocketVisual) {
    r.inUse = false
    r.root.visible = false
  }

  acquireBolter(): BolterVisual | null {
    const slot = this.bolterPool.find((b) => !b.inUse)
    if (!slot) return null
    slot.inUse = true
    slot.root.visible = true
    return slot
  }

  releaseBolter(b: BolterVisual) {
    b.inUse = false
    b.root.visible = false
  }

  acquireSawDisc(): SawDiscVisual | null {
    const slot = this.sawDiscPool.find((d) => !d.inUse)
    if (!slot) return null
    slot.inUse = true
    slot.root.visible = true
    return slot
  }

  releaseSawDisc(d: SawDiscVisual) {
    d.inUse = false
    d.root.visible = false
  }

  acquireSlag(): SlagVisual | null {
    const slot = this.slagPool.find((s) => !s.inUse)
    if (!slot) return null
    slot.inUse = true
    slot.root.visible = true
    return slot
  }

  releaseSlag(s: SlagVisual) {
    s.inUse = false
    s.root.visible = false
  }

  /** Render live 3-bounce holographic ricochet laser preview + projected cut-plane bar while ADSing M-77 Sawblade! */
  updateSawPreview(points: readonly Vec[], bounceNormals: readonly Vec[], planeNormal: Vec, colorHex: number) {
    const segCount = Math.min(this.sawPreviewSegs.length, Math.max(0, points.length - 1))
    if (segCount <= 0) {
      this.hideSawPreview()
      return
    }
    this.sawPreviewRoot.visible = true
    this.sawPreviewMat.color.setHex(colorHex).multiplyScalar(2.4)
    for (let i = 0; i < this.sawPreviewSegs.length; i++) {
      const seg = this.sawPreviewSegs[i]
      if (i < segCount) {
        const a = points[i]
        const b = points[i + 1]
        const len = a.distanceTo(b)
        if (len > 0.02) {
          seg.visible = true
          seg.position.copy(a).add(b).multiplyScalar(0.5)
          seg.scale.set(1, 1, len)
          seg.lookAt(b)
        } else {
          seg.visible = false
        }
      } else {
        seg.visible = false
      }
    }
    for (let i = 0; i < this.sawPreviewNodes.length; i++) {
      const node = this.sawPreviewNodes[i]
      if (i < bounceNormals.length && i + 1 < points.length) {
        node.visible = true
        node.position.copy(points[i + 1]).addScaledVector(bounceNormals[i], 0.03)
        _fxScratchA.copy(node.position).add(bounceNormals[i])
        node.lookAt(_fxScratchA)
      } else {
        node.visible = false
      }
    }
    if (points.length >= 2) {
      const hitPt = points[1]
      const segDir = _fxScratchA.copy(hitPt).sub(points[0])
      if (segDir.lengthSq() > 1e-4) {
        segDir.normalize()
        const cutAxis = _fxScratchB.crossVectors(planeNormal, segDir)
        if (cutAxis.lengthSq() > 1e-4) {
          cutAxis.normalize()
          const orthoFwd = _fxScratchC.crossVectors(cutAxis, planeNormal).normalize()
          const m = new T.Matrix4().makeBasis(cutAxis, planeNormal, orthoFwd)
          this.sawPreviewCutBar.visible = true
          this.sawPreviewCutBar.position.copy(hitPt).addScaledVector(segDir, -0.04)
          this.sawPreviewCutBar.quaternion.setFromRotationMatrix(m)
        } else {
          this.sawPreviewCutBar.visible = false
        }
      } else {
        this.sawPreviewCutBar.visible = false
      }
    } else {
      this.sawPreviewCutBar.visible = false
    }
  }

  hideSawPreview() {
    this.sawPreviewRoot.visible = false
  }

  acquireNovaDrone(payload: 'nova' | 'he' = 'nova'): NovaDroneVisual | null {
    const slot = this.novaDronePool.find((d) => !d.inUse)
    if (!slot) return null
    slot.inUse = true
    const isHe = payload === 'he'
    slot.coreMat.color.setHex(isHe ? 0xff8620 : 0x66f4ff).multiplyScalar(3.0)
    slot.plumeMat.color.setHex(isHe ? 0xffa638 : 0x9cf8ff).multiplyScalar(2.6)
    ;(slot.halo.material as T.SpriteMaterial).color.setHex(isHe ? 0xff7818 : 0x62f4ff)
    ;(slot.noseGlow.material as T.SpriteMaterial).color.setHex(isHe ? 0xffe09a : 0xd8ffff)
    slot.beaconMat.color.setHex(isHe ? 0xff7b24 : 0x5cf4ff).multiplyScalar(2.4)
    slot.root.visible = true
    slot.beaconGroup.visible = true
    return slot
  }

  releaseNovaDrone(d: NovaDroneVisual) {
    d.inUse = false
    d.root.visible = false
    d.beaconGroup.visible = false
  }

  acquireSingularity(): SingularityVisual | null {
    const slot = this.singularityPool.find((s) => !s.inUse)
    if (!slot) return null
    slot.inUse = true
    slot.root.visible = true
    return slot
  }

  releaseSingularity(s: SingularityVisual) {
    s.inUse = false
    s.root.visible = false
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

      // Step expanding HE concussive shockwave domes & ground blast rings
      for (const sw of this.heShockwaves) {
        if (!sw.active) continue
        sw.age += dt
        const t = sw.age / sw.maxAge
        if (t >= 1) {
          sw.active = false
          sw.dome.visible = false
          sw.ring.visible = false
        } else {
          const ease = 1 - Math.pow(1 - t, 3)
          const r = 0.5 + ease * sw.maxRadius
          sw.dome.scale.set(r, r * (0.82 - t * 0.22), r)
          sw.ring.scale.setScalar(r * 1.15)
          const fade = Math.pow(1 - t, 1.65)
          sw.domeMat.uniforms.uOpacity.value = 0.72 * fade
          sw.ringMat.opacity = 0.82 * fade
        }
      }

      // Step Forever War Nova incandescent spheres (rapid flash-out to EXACT radius -> sustained miniature sun -> vacuum implosion!)
      for (const nv of this.novaSpheres) {
        if (!nv.active) continue
        nv.age += dt
        if (nv.age >= nv.maxAge) {
          nv.active = false
          nv.core.visible = false
          nv.corona.visible = false
          nv.ring.visible = false
        } else {
          const expandDur = 0.12
          let sc: number
          let energy: number
          if (nv.age < expandDur) {
            const u = nv.age / expandDur
            sc = nv.radius * (0.18 + 0.82 * (1 - Math.pow(1 - u, 3)))
            energy = 1.15
          } else if (nv.age < nv.holdEnd) {
            const u = (nv.age - expandDur) / Math.max(0.01, nv.holdEnd - expandDur)
            sc = nv.radius * (1.0 + 0.008 * Math.sin(nv.age * 46))
            energy = 1.05 - u * 0.14
          } else {
            // Dramatic inward vacuum collapse!
            const u = (nv.age - nv.holdEnd) / Math.max(0.01, nv.maxAge - nv.holdEnd)
            sc = nv.radius * Math.max(0.02, Math.pow(1 - u, 2.2))
            energy = Math.max(0, 0.92 * (1 - u))
          }
          nv.core.scale.setScalar(sc)
          nv.corona.scale.setScalar(sc * 1.08)
          nv.coreMat.uniforms.uTime.value = nv.age
          nv.coreMat.uniforms.uEnergy.value = energy
          nv.coronaMat.uniforms.uEnergy.value = energy
          const ringT = nv.age / nv.maxAge
          nv.ring.scale.setScalar(
            nv.age < nv.holdEnd
              ? nv.radius * (1.02 + 0.14 * (nv.age / nv.holdEnd))
              : nv.radius * Math.max(0.1, 1.16 * (1 - (nv.age - nv.holdEnd) / (nv.maxAge - nv.holdEnd))),
          )
          nv.ringMat.opacity = Math.max(0, 0.85 * (1 - ringT * 0.85))
        }
      }

      // Cool glowing world impact decals (Railgun bores, Phaser melt pits, Lightsaber slashes, Arc webs!)
      if (this.decalCount && this.activeGlowDecalCount > 0) {
        let minGlowIdx = this.decalCount
        let maxGlowIdx = -1
        for (let i = 0; i < this.decalCount; i++) {
          const st = this.decalStates[i]
          if (!st.active) continue
          st.age += dt
          const t = Math.min(1, st.age / st.duration)
          const cool = (1 - t) * (1 - t)
          const off = i * 4
          if (t >= 1) {
            st.active = false
            this.activeGlowDecalCount--
            this.decalGlows[off + 3] = 0
          } else {
            _colorA.setHex(st.startColor)
            if (st.midColor !== undefined) {
              _colorB.setHex(st.midColor)
              _colorA.lerp(_colorB, Math.min(1, t * 1.85))
            }
            const flick = st.flicker
              ? 0.5 + 0.5 * Math.abs(Math.sin(st.age * 48 + i) * Math.cos(st.age * 83))
              : 1
            this.decalGlows[off] = _colorA.r
            this.decalGlows[off + 1] = _colorA.g
            this.decalGlows[off + 2] = _colorA.b
            this.decalGlows[off + 3] = st.intensity * cool * flick
          }
          if (i < minGlowIdx) minGlowIdx = i
          if (i > maxGlowIdx) maxGlowIdx = i
        }
        if (maxGlowIdx >= minGlowIdx) {
          markRangeDirty(this.decalGlowAttr, minGlowIdx, maxGlowIdx, this.decalCount, 64)
        }
      }

      // Cool glowing decals attached directly to moving barrels & crates!
      if (this.activePropGlowCount > 0) {
        for (const pd of this.propDecals) {
          if (!pd.glow || !pd.ownedMat) continue
          pd.age = Math.min(pd.glow.duration, pd.age + dt)
          if (pd.age >= pd.glow.duration) {
            pd.mesh.material = this.getPropCooledMat()
            pd.ownedMat.dispose()
            pd.ownedMat = undefined
            pd.glow = undefined
            this.activePropGlowCount--
            continue
          }
          const t = pd.age / pd.glow.duration
          const cool = (1 - t) * (1 - t)
          _colorA.setHex(pd.glow.startColor)
          if (pd.glow.midColor !== undefined) {
            _colorB.setHex(pd.glow.midColor)
            _colorA.lerp(_colorB, Math.min(1, t * 1.85))
          }
          const flick = pd.glow.flicker
            ? 0.5 + 0.5 * Math.abs(Math.sin(pd.age * 48 + pd.seed) * Math.cos(pd.age * 81))
            : 1
          pd.ownedMat.emissive.copy(_colorA)
          pd.ownedMat.emissiveIntensity = Math.max(0, pd.glow.intensity * cool * flick)
        }
      }
    }

    // Update tumbling 3D surface debris chunks, wreckage slabs & glittering glass shards
    if (dt > 0) {
      const hasGroundVer = this.floorHeightVersion !== null
      const curGroundVer = hasGroundVer ? this.floorSamplerEpoch * 1048576 + this.floorHeightVersion!() : -1
      const stepDebrisPool = (
        list: DebrisChunk[],
        count: number,
        meshInst: T.InstancedMesh,
        floorY: number,
        gravity: number,
        restitution: number,
      ): number => {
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
          let moved = false
          let groundH = d.floorY
          let sampled = false
          // Wake settled debris if a subsequent explosion carves a deeper crater directly beneath it!
          if (d.bounces >= 4) {
            if (this.floorHeightAt && (!hasGroundVer || d.groundVer !== curGroundVer)) {
              const baseY = d.floorY <= 0.14 ? 0 : Math.max(0, d.floorY - floorY)
              groundH = Math.min(d.floorY, this.floorHeightAt(d.pos.x, d.pos.z, baseY) + floorY)
              sampled = true
              if (d.pos.y > groundH + 0.06) {
                d.bounces = 2
                d.vel.y = Math.min(d.vel.y, -0.5)
                d.groundVer = -1
              } else if (hasGroundVer) {
                d.groundVer = curGroundVer
              }
            }
          }
          if (d.bounces < 4) {
            if (!sampled && this.floorHeightAt) {
              const baseY = d.floorY <= 0.14 ? 0 : Math.max(0, d.floorY - floorY)
              groundH = Math.min(d.floorY, this.floorHeightAt(d.pos.x, d.pos.z, baseY) + floorY)
            }
            d.pos.addScaledVector(d.vel, dt)
            d.vel.y -= gravity * dt
            d.euler.x += d.rot.x * dt
            d.euler.y += d.rot.y * dt
            d.euler.z += d.rot.z * dt
            if (d.pos.y <= groundH) {
              d.pos.y = groundH
              d.vel.y = Math.abs(d.vel.y) * restitution
              d.vel.x *= 0.56
              d.vel.z *= 0.56
              d.rot.multiplyScalar(0.52)
              d.bounces++
              if (d.bounces >= 4 && hasGroundVer) d.groundVer = curGroundVer
            }
            moved = true
          }
          if (d.ttl < 0.65) {
            d.scale.multiplyScalar(Math.max(0.01, 1 - dt * 1.65))
            moved = true
          }
          if (moved) {
            _dummy.position.copy(d.pos)
            _dummy.rotation.copy(d.euler)
            _dummy.scale.copy(d.scale)
            _dummy.updateMatrix()
            meshInst.setMatrixAt(i, _dummy.matrix)
            matDirty = true
          }
          i++
        }
        meshInst.count = count
        meshInst.visible = count > 0
        if (matDirty) markPrefixDirty(meshInst.instanceMatrix, count)
        if (colDirty) markPrefixDirty(meshInst.instanceColor, count)
        return count
      }
      this.debrisCount = stepDebrisPool(this.debris, this.debrisCount, this.debrisMesh, 0.03, 17.5, 0.32)
      this.slabCount = stepDebrisPool(this.slabs, this.slabCount, this.slabMesh, 0.045, 18.5, 0.28)
      this.glassShardCount = stepDebrisPool(
        this.glassShards,
        this.glassShardCount,
        this.glassShardMesh,
        0.025,
        16.0,
        0.38,
      )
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
      markPrefixDirty(this.smokeMesh.instanceMatrix, this.smokeCount)
      markPrefixDirty(this.smokeAlphaAttr, this.smokeCount)
      if (colDirty) markPrefixDirty(this.smokeMesh.instanceColor, this.smokeCount)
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
          if (c.pos.y <= c.floorY) {
            c.pos.y = c.floorY
            c.vel.y = Math.abs(c.vel.y) * 0.42
            c.vel.x *= 0.58
            c.vel.z *= 0.58
            c.rot.multiplyScalar(0.55)
            c.bounces++
            if (c.bounces === 1 || c.bounces === 2) {
              const surf: SurfaceType =
                c.floorY > 0.25 || (Math.abs(c.pos.x) <= 5.58 && c.pos.z >= 0.9 && c.pos.z <= 19.1)
                  ? 'concrete'
                  : 'sand'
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
      if (matDirty) markPrefixDirty(this.casingMesh.instanceMatrix, this.casingCount)
      if (colDirty) markPrefixDirty(this.casingMesh.instanceColor, this.casingCount)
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
    if (matDirty) markPrefixDirty(this.particleMesh.instanceMatrix, this.particleCount)
    if (colDirty) markPrefixDirty(this.particleMesh.instanceColor, this.particleCount)
  }

  clear() {
    this.particleCount = 0
    this.particleMesh.count = 0
    this.particleMesh.visible = false
    this.particleMesh.instanceMatrix.clearUpdateRanges()
    this.particleMesh.instanceColor!.clearUpdateRanges()
    this.casingCount = 0
    this.casingMesh.count = 0
    this.casingMesh.visible = false
    this.casingMesh.instanceMatrix.clearUpdateRanges()
    this.casingMesh.instanceColor!.clearUpdateRanges()
    this.debrisCount = 0
    this.debrisMesh.count = 0
    this.debrisMesh.visible = false
    this.debrisMesh.instanceMatrix.clearUpdateRanges()
    this.debrisMesh.instanceColor!.clearUpdateRanges()
    this.slabCount = 0
    this.slabMesh.count = 0
    this.slabMesh.visible = false
    this.slabMesh.instanceMatrix.clearUpdateRanges()
    this.slabMesh.instanceColor!.clearUpdateRanges()
    this.glassShardCount = 0
    this.glassShardMesh.count = 0
    this.glassShardMesh.visible = false
    this.glassShardMesh.instanceMatrix.clearUpdateRanges()
    this.glassShardMesh.instanceColor!.clearUpdateRanges()
    this.chewZones = []
    this.chewCursor = 0
    this.smokeCount = 0
    this.smokeMesh.count = 0
    this.smokeMesh.visible = false
    this.smokeMesh.instanceMatrix.clearUpdateRanges()
    this.smokeMesh.instanceColor!.clearUpdateRanges()
    this.smokeAlphaAttr.clearUpdateRanges()
    this.decalCount = 0
    this.decalCursor = 0
    this.activeGlowDecalCount = 0
    this.decalMesh.count = 0
    this.decalMesh.visible = false
    this.decalGlows.fill(0)
    for (let i = 0; i < MAX_DECALS; i++) {
      const off = i * 4
      this.decalClips[off] = 0
      this.decalClips[off + 1] = 1
      this.decalClips[off + 2] = 0
      this.decalClips[off + 3] = 1
      this.decalUvXforms[off] = 1
      this.decalUvXforms[off + 1] = 0
      this.decalUvXforms[off + 2] = 0
      this.decalUvXforms[off + 3] = 1
      const st = this.decalStates[i]
      st.active = false
      st.hidden = true
      st.clipped = false
      st.ownerId = 0
    }
    this.decalMesh.instanceMatrix.clearUpdateRanges()
    this.decalMesh.instanceColor!.clearUpdateRanges()
    this.decalTileAttr.clearUpdateRanges()
    this.decalGlowAttr.clearUpdateRanges()
    this.decalClipAttr.clearUpdateRanges()
    this.decalUvXformAttr.clearUpdateRanges()
    for (const pd of this.propDecals) {
      pd.mesh.removeFromParent()
      pd.ownedMat?.dispose()
    }
    this.propDecals = []
    this.activePropGlowCount = 0
    this.lastDecalTile = null
    this.lastImpactWeapon = null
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
    for (const r of this.rocketPool) {
      r.inUse = false
      r.root.visible = false
    }
    for (const b of this.bolterPool) {
      b.inUse = false
      b.root.visible = false
    }
    for (const d of this.sawDiscPool) {
      d.inUse = false
      d.root.visible = false
    }
    for (const sl of this.slagPool) {
      sl.inUse = false
      sl.root.visible = false
    }
    this.hideSawPreview()
    for (const d of this.novaDronePool) {
      d.inUse = false
      d.root.visible = false
      d.beaconGroup.visible = false
    }
    for (const s of this.singularityPool) {
      s.inUse = false
      s.root.visible = false
    }
    for (const sw of this.heShockwaves) {
      sw.active = false
      sw.age = 0
      sw.dome.visible = false
      sw.ring.visible = false
    }
    for (const nv of this.novaSpheres) {
      nv.active = false
      nv.age = 0
      nv.core.visible = false
      nv.corona.visible = false
      nv.ring.visible = false
    }
    this.hideGrenadePreview()
  }

  /**
   * Return lightweight temporary proxy meshes & core VFX textures for startup GPU shader precompilation
   * (bolts, dynamic glowing/static/cooled prop decals, instanced slab shadow depth, decal atlas & smoke).
   */
  buildPrewarmObjects(): {
    worldGroup: T.Group
    depthGroup: T.Group
    textures: T.Texture[]
    dispose: () => void
  } {
    const worldGroup = new T.Group()
    const depthGroup = new T.Group()

    if (!this.pinnedPrewarmMats) {
      const boltMat = new T.MeshBasicMaterial({ color: 0xffcc44, toneMapped: false })
      const propGlowMat = new T.MeshStandardMaterial({
        map: this.atlas.map,
        normalMap: this.atlas.normalMap,
        normalScale: new T.Vector2(1.25, 1.25),
        roughnessMap: this.atlas.roughnessMap,
        roughness: 1,
        metalness: 0.25,
        emissive: 0xff9a24,
        emissiveMap: this.atlas.emissiveMap,
        emissiveIntensity: 2.2,
        envMapIntensity: 1.15,
        transparent: true,
        opacity: 0.97,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      })
      const instDepthMat = new T.MeshDepthMaterial({
        depthPacking: T.RGBADepthPacking,
        side: T.BackSide,
      })
      const instDepthDoubleMat = new T.MeshDepthMaterial({
        depthPacking: T.RGBADepthPacking,
        side: T.DoubleSide,
      })
      const instDepthMapMat = new T.MeshDepthMaterial({
        depthPacking: T.RGBADepthPacking,
        side: T.BackSide,
        map: this.atlas.map,
      })
      this.pinnedPrewarmMats = [boltMat, propGlowMat, instDepthMat, instDepthDoubleMat, instDepthMapMat]
    }

    const [boltMat, propGlowMat, instDepthMat, instDepthDoubleMat, instDepthMapMat] = this.pinnedPrewarmMats

    const boltProxy = new T.Mesh(this.ball, boltMat)
    boltProxy.castShadow = boltProxy.receiveShadow = false
    worldGroup.add(boltProxy)

    const tileGeo = this.atlas.tileGeos.concrete_small
    const mGlow = new T.Mesh(tileGeo, propGlowMat)
    const mCool = new T.Mesh(tileGeo, this.getPropCooledMat())
    const mStatic = new T.Mesh(tileGeo, this.atlas.propStaticMat)
    mGlow.castShadow = mCool.castShadow = mStatic.castShadow = false
    mGlow.receiveShadow = mCool.receiveShadow = mStatic.receiveShadow = false
    worldGroup.add(mGlow, mCool, mStatic)

    for (const dm of [instDepthMat, instDepthDoubleMat, instDepthMapMat]) {
      const p = new T.InstancedMesh(this.slabGeo, dm, 1)
      p.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3), 3)
      depthGroup.add(p)
    }
    depthGroup.add(new T.Mesh(this.slabGeo, instDepthMat), new T.Mesh(this.slabGeo, instDepthMapMat))

    const textures: T.Texture[] = [
      smokeTexture,
      this.atlas.map,
      this.atlas.normalMap,
      this.atlas.roughnessMap,
      this.atlas.emissiveMap,
    ]

    return {
      worldGroup,
      depthGroup,
      textures,
      dispose: () => {},
    }
  }
}
