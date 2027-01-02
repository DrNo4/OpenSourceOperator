import * as T from 'three'
import { V, box, cylinder, group, lit, mesh, metal, polymer, type Vec } from '../art'
import type { Effects } from '../effects'
import { glow } from '../models'
import {
  applyNaniteDissolveShader,
  applyOmnimatterPrintShader,
  createDropPodPlasmaMaterial,
  createDropPodSonarMaterial,
  createDropPodThrusterMaterial,
  createFabBeamMaterial,
  createNaniteBlueprintMaterial,
  createNaniteDomeMaterial,
  createNaniteGroundGridMaterial,
  createNaniteScanPlaneMaterial,
  createOmnimatterEmissivePrintMaterial,
  type NaniteBlueprintUniforms,
  type NaniteDissolveUniforms,
  type OmnimatterPrintUniforms,
} from '../shaders'
import type { BaseOwnership, StrongholdSystem } from '../stronghold'
import type { TerritoryBaseState } from '../territory'
import type { BuiltBaseCell } from './baseTemplates'
import type { PoiCellStreamer } from './cellStreamer'

export type BaseRepairJob = {
  baseId: string
  targetOwner: BaseOwnership
  isRebuild: boolean
  elapsed: number
  duration: number
  cost: number
  center: Vec
  radius: number
}

export type BaseRepairQuote = {
  baseId: string
  integrityPct: number
  needsRepair: boolean
  isRebuild: boolean
  cost: number
  duration: number
  blockedReason?: string
}

export type BaseRepairCompletion = {
  baseId: string
  targetOwner: BaseOwnership
  isRebuild: boolean
}

type BuildAnchorPoint = {
  x: number
  z: number
  minY: number
  maxY: number
}

type FabDroneSlot = {
  root: T.Group
  beamMesh: T.Mesh
  beamMat: T.ShaderMaterial
  flareSprite: T.Sprite
  orbitPhase: number
  orbitRadiusFrac: number
  orbitSpeed: number
  anchorOffset: number
  pos: Vec
  targetPos: Vec
}

type NaniteParticleSeed = {
  role: 0 | 1 | 2 // 0 = spire helix feeder, 1 = active build-rim swarm, 2 = rising ionized vapor
  angle: number
  speed: number
  radFrac: number
  yOff: number
  phase: number
  size: number
  anchorIdx: number
}

type HiddenRuinRef = {
  group: T.Object3D
  isBaseRuin?: boolean
  shouldRestore: () => boolean
}

type RepairVisualSlot = {
  baseId: string
  isHostile: boolean
  isRebuild: boolean
  cell?: BuiltBaseCell
  center: Vec
  padY: number
  radius: number
  domeMaxRad: number
  maxH: number
  spireHoverY: number
  root: T.Group
  detailGroup: T.Group
  // Hero multi-part orbital Fab-Pod + Anchor Plinth + Ascending Spire
  plinthGroup: T.Group
  plinthDissolveUniforms: NaniteDissolveUniforms
  craterPillar?: T.Mesh
  podGroup: T.Group
  petalPivots: T.Group[]
  reentryMesh: T.Mesh
  reentryMat: T.ShaderMaterial
  thrusterGroup: T.Group
  thrusterMat: T.ShaderMaterial
  spireGroup: T.Group
  spireCore: T.Mesh
  gimbalRings: T.Mesh[]
  tetherBeam: T.Mesh
  tetherMat: T.ShaderMaterial
  orbitalBeam: T.Mesh
  orbitalMat: T.ShaderMaterial
  // Containment Dome, Ground Calibration Grid, Horizontal SLA Scan Plane, Sonar Ring
  domeMesh: T.Mesh
  domeMat: T.ShaderMaterial
  groundGrid: T.Mesh
  groundGridMat: T.ShaderMaterial
  scanPlane: T.Mesh
  scanPlaneMat: T.ShaderMaterial
  sonarRing: T.Mesh
  sonarMat: T.ShaderMaterial
  sonarAge: number
  // Real base geometry Blueprint + Omnimatter Print mirrors + Rubble Dissolve
  blueprintGroup: T.Group
  blueprintMat: T.ShaderMaterial
  blueprintUniforms: NaniteBlueprintUniforms
  printGroup: T.Group
  printUniforms: OmnimatterPrintUniforms
  slabPrintUniforms: OmnimatterPrintUniforms
  ruinDissolveGroup?: T.Group
  ruinDissolveUniforms?: NaniteDissolveUniforms
  hiddenRuins: HiddenRuinRef[]
  // Orbiting laser-sintering Fab-Drones & GPU-instanced Nanite Swarm
  anchors: BuildAnchorPoint[]
  drones: FabDroneSlot[]
  naniteMesh: T.InstancedMesh
  naniteSeeds: NaniteParticleSeed[]
  // Audio & VFX beat state
  didEntryAudio: boolean
  didSlamAudio: boolean
  didUnfoldAudio: boolean
  weaveAudioAccum: number
  sparkAccum: number
  // Post-completion Act 5 Boost-Back & IP-Denial Reclamation state
  finishing: boolean
  finishElapsed: number
  didBoostAudio: boolean
  // Owned disposable GPU assets (NEVER includes borrowed cell/stronghold geometries!)
  ownedMats: T.Material[]
  ownedGeos: T.BufferGeometry[]
}

// Reusable faction aerospace chassis materials
const aegisCeramic = metal(0xdce5ec, 0.34, 0.16)
const aegisCarbon = polymer(0x182029, 0.46, 0.28)
const aegisTitanium = metal(0x6e8090, 0.28, 0.84)
const syndicateHull = polymer(0x282d26, 0.56, 0.18)
const syndicateCarbon = polymer(0x191818, 0.52, 0.22)
const syndicateSteel = metal(0x4c4844, 0.38, 0.78)

const NANITE_COUNT = 340
const FINISH_DURATION = 2.25
const DETAIL_VIS_DIST = 375
const AUDIO_NEAR_DIST = 290

// Preallocated hot-loop scratch math (zero per-frame GC!)
const _tmpObj = new T.Object3D()
const _tmpPos = new V()
const _tmpDir = new V()
const _tmpMid = new V()
const _tmpUp = new V(0, 1, 0)
const _tmpQuat = new T.Quaternion()
const _tmpColor = new T.Color()
const _tmpBox = new T.Box3()

function clamp01(v: number) {
  return v <= 0 ? 0 : v >= 1 ? 1 : v
}

function smoothstep(edge0: number, edge1: number, x: number) {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0))
  return t * t * (3 - 2 * t)
}

function seededRand(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0
    return s / 4294967296
  }
}

/**
 * Aegis / Syndicate Omnimatter Base Reconstruction & Field Repair Visual Engine:
 * Choreographs a 5-act lore-authentic futuristic reconstruction sequence:
 *  Act 1 — Orbital Fab-Pod atmospheric re-entry plunge with molten bow-shock plasma & Mach-diamond retro-touchdown
 *  Act 2 — Ceramic-petal bloom, levitating Omnimatter Projector Spire ascension, GLSL hex-lattice containment dome,
 *          ground CAD calibration matrix, JDAM rubble reclamation dissolve & volumetric base CAD blueprint reveal
 *  Act 3 — Real-geometry bottom-up Omnimatter 3D-printing (hex-tile laser sintering + radial crater-bridging slab),
 *          horizontal SLA laser scan sheet, 340 GPU-instanced swarming nanite motes & orbiting laser-sintering Fab-Drones
 *  Act 4 — Bottom-to-top structural integrity verification wave, hex-dome dissipation & Fab-Drone docking
 *  Act 5 — Seamless 100% solid handoff (zero snap!), completion sonar wave, upward nanite afterglow curtain,
 *          reusable Fab-Pod orbital boost-back ignition & IP-Denial Nanite Reclamation of the ground anchor plinth!
 */
export class BaseRepairSystem {
  readonly root = new T.Group()
  private jobs = new Map<string, BaseRepairJob>()
  private visuals = new Map<string, RepairVisualSlot>()
  private finishingVisuals = new Map<string, RepairVisualSlot>()

  // Shared immutable geometries (disposed once in dispose())
  private sharedDomeGeo: T.SphereGeometry
  private sharedQuadGeo: T.PlaneGeometry
  private sharedBeamGeo: T.CylinderGeometry
  private sharedNaniteGeo: T.OctahedronGeometry
  private sharedBowGeo: T.LatheGeometry
  private sharedPlumeGeo: T.LatheGeometry
  private sharedGimbalGeo: T.TorusGeometry
  private sharedCoreGeo: T.OctahedronGeometry
  private sharedGlowRingGeo: T.TorusGeometry
  private sharedDroneRingGeo: T.TorusGeometry
  private sharedPodHullGeo: T.LatheGeometry
  private sharedPetalGeo: T.BoxGeometry
  private sharedClawGeo: T.BoxGeometry

  constructor(
    parent: T.Object3D,
    private streamer?: PoiCellStreamer,
    private stronghold?: StrongholdSystem,
  ) {
    this.root.name = 'openWorldRepairs'
    parent.add(this.root)

    this.sharedDomeGeo = new T.SphereGeometry(1, 44, 22, 0, Math.PI * 2, 0, Math.PI * 0.52)
    this.sharedQuadGeo = new T.PlaneGeometry(2, 2)
    this.sharedQuadGeo.rotateX(-Math.PI / 2)
    this.sharedBeamGeo = new T.CylinderGeometry(0.5, 0.5, 1, 10, 1, true)
    this.sharedNaniteGeo = new T.OctahedronGeometry(0.115, 0)
    this.sharedGimbalGeo = new T.TorusGeometry(1.0, 0.042, 8, 36)
    this.sharedCoreGeo = new T.OctahedronGeometry(0.58, 1)
    this.sharedGlowRingGeo = new T.TorusGeometry(1.48, 0.048, 8, 32)
    this.sharedGlowRingGeo.rotateX(Math.PI / 2)
    this.sharedDroneRingGeo = new T.TorusGeometry(0.62, 0.032, 6, 20)
    this.sharedDroneRingGeo.rotateX(Math.PI / 2)

    // Parabolic atmospheric re-entry bow-shock envelope wrapping the Fab-Pod nose & lower hull
    this.sharedBowGeo = new T.LatheGeometry(
      [
        new T.Vector2(0.06, -0.32),
        new T.Vector2(0.95, -0.18),
        new T.Vector2(1.62, 0.25),
        new T.Vector2(1.92, 1.1),
        new T.Vector2(1.88, 2.35),
        new T.Vector2(1.52, 3.6),
      ],
      22,
    )
    this.sharedBowGeo.computeVertexNormals()

    // Tapered Mach-diamond vectored thruster plume (origin pinned at nozzle throat y = 0, tip at y = -2.5)
    this.sharedPlumeGeo = new T.LatheGeometry(
      [
        new T.Vector2(0.015, -2.5),
        new T.Vector2(0.19, -1.7),
        new T.Vector2(0.32, -0.75),
        new T.Vector2(0.24, -0.12),
        new T.Vector2(0.18, 0.0),
      ],
      14,
    )
    this.sharedPlumeGeo.computeVertexNormals()

    // Sculpted aerospace Fab-Pod central core fuselage
    this.sharedPodHullGeo = new T.LatheGeometry(
      [
        new T.Vector2(0.05, 0.0),
        new T.Vector2(1.08, 0.14),
        new T.Vector2(1.22, 0.55),
        new T.Vector2(1.06, 1.85),
        new T.Vector2(0.82, 2.65),
        new T.Vector2(0.42, 3.15),
        new T.Vector2(0.02, 3.28),
      ],
      8,
    )
    this.sharedPodHullGeo.computeVertexNormals()

    this.sharedPetalGeo = new T.BoxGeometry(0.92, 2.18, 0.16)
    this.sharedClawGeo = new T.BoxGeometry(0.56, 0.18, 0.26)
  }

  getActiveJob(baseId: string): BaseRepairJob | undefined {
    return this.jobs.get(baseId)
  }

  getAllJobs(): BaseRepairJob[] {
    return Array.from(this.jobs.values())
  }

  /** Compute live integrity % and Nanite Repair / Rebuild quote for a base. */
  getRepairQuote(
    base: TerritoryBaseState,
    stronghold: StrongholdSystem,
    opts: { foundryPerk: boolean; freeSandbox: boolean; enemyCountAtBase?: number },
  ): BaseRepairQuote {
    const hw = stronghold.getBaseIntegrityStats(base.spec.id)
    const isRebuild =
      base.cratered || base.coreDestroyed || base.status === 'destroyed' || base.status === 'core_destroyed'
    const integrityPct = isRebuild ? 0 : Math.round(hw.hpRatio * 100)
    const needsRepair = isRebuild || integrityPct < 100 || base.ownership === 'destroyed'
    const mult = opts.foundryPerk ? 0.5 : 1.0
    const rawCost = isRebuild ? 250 : Math.max(40, Math.round((100 - integrityPct) * 1.6))
    const cost = opts.freeSandbox ? 0 : Math.round(rawCost * mult)
    const duration = Math.max(3, (isRebuild ? 14 : 8) * mult)

    let blockedReason: string | undefined
    if (this.jobs.has(base.spec.id)) {
      blockedReason = 'RECONSTRUCTION IN PROGRESS'
    } else if (!needsRepair) {
      blockedReason = 'BASE AT 100% INTEGRITY'
    } else if (base.status === 'hostile' || base.status === 'capturing') {
      blockedReason = 'CAPTURE OR CLEAR BASE FIRST'
    } else if (isRebuild && (opts.enemyCountAtBase ?? 0) > 0) {
      blockedReason = 'CLEAR HOSTILES AT RUIN FIRST'
    }

    return {
      baseId: base.spec.id,
      integrityPct,
      needsRepair,
      isRebuild,
      cost,
      duration,
      blockedReason,
    }
  }

  /** Start a timed Omnimatter Repair / Rebuild job with full 5-act visual spectacle! */
  startJob(
    baseId: string,
    center: Vec,
    radius: number,
    opts: {
      targetOwner: BaseOwnership
      isRebuild: boolean
      duration: number
      cost: number
      elapsed?: number
    },
  ): BaseRepairJob {
    this.cancelJob(baseId)
    const duration = Number.isFinite(opts.duration) ? Math.max(0.5, opts.duration) : 6.0
    const elapsed = Number.isFinite(opts.elapsed) ? Math.max(0, Math.min(duration, opts.elapsed!)) : 0
    const job: BaseRepairJob = {
      baseId,
      targetOwner: opts.targetOwner,
      isRebuild: opts.isRebuild,
      elapsed,
      duration,
      cost: Number.isFinite(opts.cost) ? Math.max(0, Math.round(opts.cost)) : 0,
      center: center.clone(),
      radius: Number.isFinite(radius) ? Math.max(4, radius) : 24,
    }
    this.jobs.set(baseId, job)
    this.spawnVisual(job)
    return job
  }

  cancelJob(baseId: string) {
    this.jobs.delete(baseId)
    const vis = this.visuals.get(baseId)
    if (vis) {
      this.restoreHiddenRuins(vis)
      this.disposeVisual(vis)
      this.visuals.delete(baseId)
    }
    const fin = this.finishingVisuals.get(baseId)
    if (fin) {
      this.disposeVisual(fin)
      this.finishingVisuals.delete(baseId)
    }
  }

  private restoreHiddenRuins(vis: RepairVisualSlot) {
    for (let i = 0; i < vis.hiddenRuins.length; i++) {
      const ref = vis.hiddenRuins[i]
      if (ref.isBaseRuin && vis.cell) {
        ref.group.visible = vis.cell.streamed && vis.cell.cratered && vis.cell.craterStyle === 'jdam'
      } else {
        ref.group.visible = ref.shouldRestore()
      }
    }
  }

  private spawnVisual(job: BaseRepairJob) {
    const isHostile = job.targetOwner === 'hostile'
    const cell = this.streamer?.getBase(job.baseId)
    const primaryHex = isHostile ? 0xff4c1e : 0x10c8ff
    const hotHex = isHostile ? 0xffe8b4 : 0xe4fdff
    const secondaryHex = isHostile ? 0xff7c30 : 0x3ae8ff
    const hullMat = isHostile ? syndicateHull : aegisCeramic
    const carbonMat = isHostile ? syndicateCarbon : aegisCarbon
    const trimMat = isHostile ? syndicateSteel : aegisTitanium

    const padY = cell ? cell.padY : job.center.y
    const center = new V(job.center.x, padY, job.center.z)
    const ownedMats: T.Material[] = []
    const ownedGeos: T.BufferGeometry[] = []

    const root = new T.Group()
    root.name = `repair_${job.baseId}`
    root.userData.noCarve = true
    this.root.add(root)

    // Local space centered at base pad (for Fab-Pod, dome, scan plane, ground grid, sonar)
    const localAnchor = group(root, center.x, padY, center.z)
    localAnchor.userData.noCarve = true
    const detailGroup = new T.Group()
    detailGroup.userData.noCarve = true
    root.add(detailGroup)

    // =========================================================================
    // 1. REAL BASE ARCHITECTURE MIRRORS (Blueprint Hologram + Solidifying PBR Print + JDAM Rubble Dissolve!)
    // =========================================================================
    let maxH = 10.5
    let maxCornerR = job.radius
    const anchors: BuildAnchorPoint[] = []
    const hiddenRuins: HiddenRuinRef[] = []

    const printUniforms: OmnimatterPrintUniforms = {
      uBuildY: { value: padY - 1.5 },
      uPadY: { value: padY },
      uMaxH: { value: maxH },
      uCenter: { value: center.clone() },
      uRadialRadius: { value: job.radius * 2 },
      uRadialMode: { value: 0 },
      uTime: { value: 0 },
      uColorA: { value: new T.Color(primaryHex) },
      uColorB: { value: new T.Color(hotHex) },
      uVerifyWave: { value: -1 },
    }
    const slabPrintUniforms: OmnimatterPrintUniforms = {
      uBuildY: { value: padY + 4 },
      uPadY: { value: padY },
      uMaxH: { value: 2 },
      uCenter: { value: center.clone() },
      uRadialRadius: { value: 0 },
      uRadialMode: { value: 1 },
      uTime: { value: 0 },
      uColorA: { value: new T.Color(primaryHex) },
      uColorB: { value: new T.Color(hotHex) },
      uVerifyWave: { value: -1 },
    }
    const blueprintUniforms: NaniteBlueprintUniforms = {
      uTime: { value: 0 },
      uRevealRadius: { value: 0 },
      uBuildY: { value: padY - 1.5 },
      uPadY: { value: padY },
      uCenter: { value: center.clone() },
      uOpacity: { value: 0 },
      uColorA: { value: new T.Color(primaryHex) },
      uColorB: { value: new T.Color(hotHex) },
      uIsPartial: { value: job.isRebuild ? 0 : 1 },
    }

    const blueprintMat = createNaniteBlueprintMaterial(blueprintUniforms)
    ownedMats.push(blueprintMat)

    const blueprintGroup = new T.Group()
    blueprintGroup.userData.noCarve = true
    detailGroup.add(blueprintGroup)

    const printGroup = new T.Group()
    printGroup.userData.noCarve = true
    detailGroup.add(printGroup)

    const stdCloneCache = new Map<string, T.Material>()
    const mirrorSourceGroup = (
      srcRoot: T.Object3D,
      opts: {
        isSlab?: boolean
        isPartialStanding?: boolean
        skipTransparent?: boolean
      } = {},
    ) => {
      srcRoot.updateMatrixWorld(true)
      const targetUniforms = opts.isSlab ? slabPrintUniforms : printUniforms
      srcRoot.traverse((o) => {
        if (!(o instanceof T.Mesh)) return
        const geo = o.geometry
        if (!geo?.attributes?.position || geo.attributes.position.count < 3) return
        const srcMat = Array.isArray(o.material) ? o.material[0] : o.material
        if (!srcMat) return

        // Skip tiny transparent floor rings / canvas text labels from duplicating clutter
        if (opts.skipTransparent && srcMat.transparent) return
        if (srcMat instanceof T.MeshBasicMaterial && srcMat.map) return

        // Measure architectural height & diagonal footprint corner distance to calibrate dome & Fab-Spire!
        if (!geo.boundingBox) geo.computeBoundingBox()
        if (geo.boundingBox) {
          _tmpBox.copy(geo.boundingBox).applyMatrix4(o.matrixWorld)
          const h = _tmpBox.max.y - padY
          if (Number.isFinite(h) && h > maxH && h < 28) maxH = h
          const dxMax = Math.max(Math.abs(_tmpBox.min.x - center.x), Math.abs(_tmpBox.max.x - center.x))
          const dzMax = Math.max(Math.abs(_tmpBox.min.z - center.z), Math.abs(_tmpBox.max.z - center.z))
          const cornerR = Math.hypot(dxMax, dzMax)
          if (Number.isFinite(cornerR) && cornerR > maxCornerR && cornerR < job.radius * 1.65) {
            maxCornerR = cornerR
          }
        }

        // A. Volumetric Holographic CAD Blueprint pass
        const bpMesh = new T.Mesh(geo, blueprintMat)
        bpMesh.matrixAutoUpdate = false
        bpMesh.matrix.copy(o.matrixWorld)
        bpMesh.matrixWorld.copy(o.matrixWorld)
        bpMesh.castShadow = false
        bpMesh.receiveShadow = false
        bpMesh.renderOrder = 4
        bpMesh.userData.noCarve = true
        blueprintGroup.add(bpMesh)

        // B. Solidifying Omnimatter PBR / Emissive Print pass
        let printMat: T.Material | null = null
        if (srcMat instanceof T.MeshStandardMaterial) {
          const isGlass = srcMat.transparent && srcMat.opacity < 0.85
          const cacheKey = `${srcMat.uuid}:${opts.isSlab ? 'slab' : opts.isPartialStanding ? 'part' : 'full'}`
          let cached = stdCloneCache.get(cacheKey)
          if (!cached) {
            if (isGlass) {
              cached = createOmnimatterEmissivePrintMaterial(
                isHostile ? 0xff9a62 : 0x52d4ff,
                targetUniforms,
                1.35,
                0.38,
              )
            } else {
              const cloned = new T.MeshStandardMaterial({
                color: srcMat.color.clone(),
                map: srcMat.map,
                normalMap: srcMat.normalMap,
                normalScale: srcMat.normalScale.clone(),
                roughnessMap: srcMat.roughnessMap,
                roughness: srcMat.roughness,
                metalness: srcMat.metalness,
                envMapIntensity: srcMat.envMapIntensity,
                vertexColors: srcMat.vertexColors,
                side: opts.isSlab ? T.DoubleSide : srcMat.side,
                polygonOffset: opts.isPartialStanding ? true : srcMat.polygonOffset,
                polygonOffsetFactor: opts.isPartialStanding ? 2 : srcMat.polygonOffsetFactor,
                polygonOffsetUnits: opts.isPartialStanding ? 2 : srcMat.polygonOffsetUnits,
              })
              applyOmnimatterPrintShader(cloned, targetUniforms)
              cached = cloned
            }
            stdCloneCache.set(cacheKey, cached)
            ownedMats.push(cached)
          }
          printMat = cached
        } else if (srcMat instanceof T.MeshBasicMaterial && !opts.isPartialStanding) {
          const cacheKey = `basic:${srcMat.uuid}`
          let cached = stdCloneCache.get(cacheKey)
          if (!cached) {
            let tintHex = primaryHex
            let inten = 1.95
            if (cell && srcMat === cell.bannerMat) {
              tintHex = isHostile ? 0xe63b28 : 0x3cf4ff
              inten = 1.95
            } else if (cell && srcMat === cell.beaconMat) {
              tintHex = isHostile ? 0xff3824 : 0x3cf296
              inten = 2.4
            } else if (cell && srcMat === cell.floodMat) {
              tintHex = isHostile ? 0xffe2b0 : 0x98f8ff
              inten = 1.85
            } else {
              tintHex = srcMat.color.getHex()
              inten = 1.5
            }
            cached = createOmnimatterEmissivePrintMaterial(tintHex, targetUniforms, inten, 1.0)
            stdCloneCache.set(cacheKey, cached)
            ownedMats.push(cached)
          }
          printMat = cached
        }

        if (printMat) {
          const pMesh = new T.Mesh(geo, printMat)
          pMesh.matrixAutoUpdate = false
          pMesh.matrix.copy(o.matrixWorld)
          pMesh.matrixWorld.copy(o.matrixWorld)
          pMesh.castShadow = false
          pMesh.receiveShadow = !opts.isPartialStanding
          pMesh.renderOrder = opts.isPartialStanding ? 2 : 1
          pMesh.userData.noCarve = true
          printGroup.add(pMesh)
        }
      })
    }

    let ruinDissolveGroup: T.Group | undefined
    let ruinDissolveUniforms: NaniteDissolveUniforms | undefined

    if (cell) {
      if (job.isRebuild) {
        mirrorSourceGroup(cell.slabGroup, { isSlab: true })
        mirrorSourceGroup(cell.intactRoot, { isPartialStanding: false })

        // On JDAM rubble ruins: visually reclaim & dissolve the jagged concrete debris into raw Omnimatter!
        if (cell.cratered && cell.craterStyle === 'jdam') {
          ruinDissolveUniforms = {
            uDissolve: { value: 0 },
            uTime: { value: 0 },
            uBaseY: { value: padY },
            uHeightSpan: { value: 2.65 },
            uColor: { value: new T.Color(primaryHex) },
          }
          ruinDissolveGroup = new T.Group()
          ruinDissolveGroup.userData.noCarve = true
          detailGroup.add(ruinDissolveGroup)
          cell.ruinsRoot.updateMatrixWorld(true)
          const rCache = new Map<T.Material, T.MeshStandardMaterial>()
          cell.ruinsRoot.traverse((o) => {
            if (!(o instanceof T.Mesh)) return
            const srcMat = Array.isArray(o.material) ? o.material[0] : o.material
            if (!(srcMat instanceof T.MeshStandardMaterial)) return
            let mat = rCache.get(srcMat)
            if (!mat) {
              mat = new T.MeshStandardMaterial({
                color: srcMat.color.clone(),
                map: srcMat.map,
                normalMap: srcMat.normalMap,
                roughnessMap: srcMat.roughnessMap,
                roughness: srcMat.roughness,
                metalness: srcMat.metalness,
                vertexColors: srcMat.vertexColors,
              })
              applyNaniteDissolveShader(mat, ruinDissolveUniforms!)
              rCache.set(srcMat, mat)
              ownedMats.push(mat)
            }
            const rm = new T.Mesh(o.geometry, mat)
            rm.matrixAutoUpdate = false
            rm.matrix.copy(o.matrixWorld)
            rm.matrixWorld.copy(o.matrixWorld)
            rm.castShadow = false
            rm.receiveShadow = true
            rm.userData.noCarve = true
            ruinDissolveGroup!.add(rm)
          })
          hiddenRuins.push({
            group: cell.ruinsRoot,
            isBaseRuin: true,
            shouldRestore: () => cell.streamed && cell.cratered && cell.craterStyle === 'jdam',
          })
        }
      } else {
        // Partial field repair: overlay diagnostic blueprint + depth-offset print mirror that seamlessly fills wall breaches!
        mirrorSourceGroup(cell.intactRoot, { isPartialStanding: true })
      }

      // Harvest real building structure anchors so Fab-Drones target real walls, watchtowers, silos & bunkers!
      for (let i = 0; i < cell.carvableBoxes.length; i++) {
        const b = cell.carvableBoxes[i]
        anchors.push({
          x: b.x,
          z: b.z,
          minY: Math.max(padY + 0.15, b.y - b.h * 0.5),
          maxY: b.y + b.h * 0.5,
        })
      }
    }

    // Mirror destroyed Stronghold subsystems (AA, Comms, Power, Harvester, Core) & Sentry Turrets!
    const rebuildTargets = this.stronghold?.getBaseRebuildTargets(job.baseId) ?? []
    for (let i = 0; i < rebuildTargets.length; i++) {
      const t = rebuildTargets[i]
      anchors.push({
        x: t.pos.x,
        z: t.pos.z,
        minY: t.pos.y + 0.2,
        maxY: t.pos.y + t.height,
      })
      if (job.isRebuild || t.isDestroyed()) {
        mirrorSourceGroup(t.intactGroup, { isPartialStanding: false, skipTransparent: true })
        hiddenRuins.push({
          group: t.ruinGroup,
          shouldRestore: () => t.isDestroyed(),
        })
      }
    }

    // Fallback ring anchors if somehow no boxes exist
    if (anchors.length === 0) {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        anchors.push({
          x: center.x + Math.cos(a) * job.radius * 0.65,
          z: center.z + Math.sin(a) * job.radius * 0.65,
          minY: padY + 0.2,
          maxY: padY + 4.5,
        })
      }
    }

    maxH = Math.max(8.5, Math.min(18.0, maxH))
    const domeMaxRad = Math.max(job.radius * 1.14, maxCornerR + 4.5)
    printUniforms.uMaxH.value = maxH
    const spireHoverY = maxH + 3.6

    // =========================================================================
    // 2. HERO ORBITAL FAB-POD, GROUND ANCHOR PLINTH & LEVITATING PROJECTOR SPIRE
    // =========================================================================
    const plinthGroup = group(localAnchor, 0, 0, 0)
    const plinthDissolveUniforms: NaniteDissolveUniforms = {
      uDissolve: { value: 0 },
      uTime: { value: 0 },
      uBaseY: { value: padY },
      uHeightSpan: { value: 0.95 },
      uColor: { value: new T.Color(primaryHex) },
    }
    const mkPlinthMat = (hex: number, rough: number, met: number) => {
      const m = new T.MeshStandardMaterial({ color: hex, roughness: rough, metalness: met, envMapIntensity: 1.15 })
      applyNaniteDissolveShader(m, plinthDissolveUniforms)
      ownedMats.push(m)
      return m
    }
    const pCarbonMat = mkPlinthMat(isHostile ? 0x1b1919 : 0x18212b, 0.48, 0.34)
    const pTitanMat = mkPlinthMat(isHostile ? 0x524b46 : 0x6e8090, 0.28, 0.84)
    const pEmitterMat = lit(primaryHex, 2.6)
    ownedMats.push(pEmitterMat)

    const pBaseGeo = new T.CylinderGeometry(1.62, 1.88, 0.32, 8)
    const pDockGeo = new T.CylinderGeometry(1.18, 1.38, 0.24, 8)
    ownedGeos.push(pBaseGeo, pDockGeo)
    mesh(plinthGroup, pBaseGeo, pCarbonMat, 0, 0.16, 0)
    mesh(plinthGroup, pDockGeo, pTitanMat, 0, 0.38, 0)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4
      const claw = mesh(plinthGroup, this.sharedClawGeo, pTitanMat, Math.cos(a) * 1.75, 0.12, Math.sin(a) * 1.75)
      claw.rotation.y = -a
      claw.rotation.z = -0.3
    }
    const pRing = new T.Mesh(this.sharedGlowRingGeo, pEmitterMat)
    pRing.position.y = 0.26
    pRing.castShadow = false
    plinthGroup.add(pRing)

    // Nova Crater hard-light gravity stabilizer pillar bracing the anchor into the obsidian pit!
    let craterPillar: T.Mesh | undefined
    if (cell && cell.cratered && cell.craterStyle === 'nova' && cell.novaDepth > 0.3) {
      const cBeamMat = createFabBeamMaterial(isHostile)
      cBeamMat.uniforms.uSpeed.value = -16.0
      ownedMats.push(cBeamMat)
      craterPillar = new T.Mesh(this.sharedBeamGeo, cBeamMat)
      craterPillar.position.y = -cell.novaDepth * 0.5
      craterPillar.scale.set(0.95, cell.novaDepth + 0.3, 0.95)
      craterPillar.castShadow = false
      plinthGroup.add(craterPillar)
    }

    // Upper Reusable Aerospace Fab-Pod Flight Module (monumental 1.32× industrial scale!)
    const podGroup = group(localAnchor, 0, job.elapsed < 1.0 ? 115 : 0.34, 0)
    podGroup.scale.setScalar(1.32)
    const hullMesh = mesh(podGroup, this.sharedPodHullGeo, hullMat, 0, 0, 0)
    hullMesh.castShadow = false
    const podCollarGeo = new T.CylinderGeometry(1.16, 1.26, 0.32, 8)
    ownedGeos.push(podCollarGeo)
    mesh(podGroup, podCollarGeo, carbonMat, 0, 0.35, 0).castShadow = false
    const podCoreGlowMat = lit(secondaryHex, 3.1)
    ownedMats.push(podCoreGlowMat)
    const podChamber = cylinder(podGroup, podCoreGlowMat, 0, 1.45, 0, 0.44, 1.55, 10)
    podChamber.castShadow = false
    ownedGeos.push(podChamber.geometry)

    // 4 Articulated Ceramic/Carbon Armored Shroud Petals (bloom open on touchdown, fold shut for boost-back!)
    const petalPivots: T.Group[] = []
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const mount = group(podGroup, 0, 0.52, 0)
      mount.rotation.y = a
      const pivot = group(mount, 0, 0, 1.06)
      const panel = mesh(pivot, this.sharedPetalGeo, hullMat, 0, 1.05, 0)
      panel.castShadow = false
      const rib = box(pivot, carbonMat, 0, 1.05, -0.07, 0.56, 1.9, 0.08)
      rib.castShadow = false
      const strip = box(pivot, podCoreGlowMat, 0, 1.08, -0.11, 0.14, 1.72, 0.04)
      strip.castShadow = false
      petalPivots.push(pivot)
    }

    // Molten-Amber Atmospheric Re-Entry Bow-Shock Plasma Sheath
    const reentryMat = createDropPodPlasmaMaterial()
    if (isHostile) reentryMat.uniforms.uCyanShift.value = 0.0
    ownedMats.push(reentryMat)
    const reentryMesh = new T.Mesh(this.sharedBowGeo, reentryMat)
    reentryMesh.castShadow = false
    reentryMesh.visible = false
    podGroup.add(reentryMesh)

    // 4 Vectored Mach-Diamond Retro / Boost-Back Thruster Plumes
    const thrusterGroup = group(podGroup, 0, 1.38, 0)
    const thrusterMat = createDropPodThrusterMaterial()
    ownedMats.push(thrusterMat)
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const nozzle = box(podGroup, trimMat, ca * 1.12, 1.48, sa * 1.12, 0.28, 0.36, 0.28)
      nozzle.rotation.y = -a
      nozzle.castShadow = false
      const plume = new T.Mesh(this.sharedPlumeGeo, thrusterMat)
      plume.position.set(ca * 1.18, 0, sa * 1.18)
      plume.rotation.z = ca * 0.24
      plume.rotation.x = -sa * 0.24
      plume.castShadow = false
      thrusterGroup.add(plume)
      glow(thrusterGroup, isHostile ? 0xffa858 : 0x7ef8ff, ca * 1.2, -0.08, sa * 1.2, 0.95)
    }
    glow(thrusterGroup, secondaryHex, 0, -1.45, 0, 2.8)
    thrusterGroup.visible = false

    // Levitating Omnimatter Projector Spire + 3 Counter-Rotating Holographic Gimbal Rings
    const spireGroup = group(localAnchor, 0, 1.8, 0)
    spireGroup.visible = false
    const spireCoreMat = lit(hotHex, 3.6)
    const gimbalMatA = lit(primaryHex, 2.8)
    const gimbalMatB = lit(secondaryHex, 2.4)
    ownedMats.push(spireCoreMat, gimbalMatA, gimbalMatB)

    const spireCore = new T.Mesh(this.sharedCoreGeo, spireCoreMat)
    spireCore.castShadow = false
    spireGroup.add(spireCore)
    glow(spireGroup, primaryHex, 0, 0, 0, 5.4)
    glow(spireGroup, hotHex, 0, 0, 0, 2.4)

    // Sleek upper emitter crown & lower projector shroud around the levitating core
    const crownTopGeo = new T.CylinderGeometry(0.18, 0.72, 0.9, 8)
    const crownBotGeo = new T.CylinderGeometry(0.74, 0.26, 0.72, 8)
    ownedGeos.push(crownTopGeo, crownBotGeo)
    mesh(spireGroup, crownTopGeo, hullMat, 0, 1.25, 0).castShadow = false
    mesh(spireGroup, crownBotGeo, carbonMat, 0, -1.12, 0).castShadow = false

    const gimbalRings: T.Mesh[] = []
    const gScales = [1.45, 1.95, 2.55]
    for (let i = 0; i < 3; i++) {
      const gm = new T.Mesh(this.sharedGimbalGeo, i === 1 ? gimbalMatB : gimbalMatA)
      gm.scale.setScalar(gScales[i])
      gm.castShadow = false
      spireGroup.add(gm)
      gimbalRings.push(gm)
    }

    // Vertical Energy Tether connecting Fab-Pod -> Levitating Spire
    const tetherMat = createFabBeamMaterial(isHostile)
    tetherMat.uniforms.uSpeed.value = 18.0
    ownedMats.push(tetherMat)
    const tetherBeam = new T.Mesh(this.sharedBeamGeo, tetherMat)
    tetherBeam.castShadow = false
    tetherBeam.visible = false
    localAnchor.add(tetherBeam)

    // Tall Orbital Guidance & Telemetry Link Sky Beam (visible across Redrock Expanse!)
    const orbitalMat = createFabBeamMaterial(isHostile)
    orbitalMat.uniforms.uSpeed.value = -14.0
    ownedMats.push(orbitalMat)
    const orbitalBeam = new T.Mesh(this.sharedBeamGeo, orbitalMat)
    orbitalBeam.castShadow = false
    orbitalBeam.position.y = 65
    orbitalBeam.scale.set(0.52, 130, 0.52)
    localAnchor.add(orbitalBeam)

    // =========================================================================
    // 3. HEX-LATTICE CONTAINMENT DOME, GROUND CAD MATRIX, HORIZONTAL SLA SCAN SHEET & SONAR RING
    // =========================================================================
    const domeMat = createNaniteDomeMaterial(isHostile)
    ownedMats.push(domeMat)
    const domeMesh = new T.Mesh(this.sharedDomeGeo, domeMat)
    domeMesh.castShadow = false
    domeMesh.renderOrder = 5
    localAnchor.add(domeMesh)

    const groundGridMat = createNaniteGroundGridMaterial(isHostile)
    ownedMats.push(groundGridMat)
    const groundGrid = new T.Mesh(this.sharedQuadGeo, groundGridMat)
    groundGrid.position.y = 0.09
    groundGrid.scale.setScalar(domeMaxRad * 1.1)
    groundGrid.castShadow = false
    groundGrid.renderOrder = 3
    localAnchor.add(groundGrid)

    const scanPlaneMat = createNaniteScanPlaneMaterial(isHostile)
    ownedMats.push(scanPlaneMat)
    const scanPlane = new T.Mesh(this.sharedQuadGeo, scanPlaneMat)
    scanPlane.position.y = 0.5
    scanPlane.castShadow = false
    scanPlane.visible = false
    scanPlane.renderOrder = 4
    detailGroup.add(scanPlane)

    const sonarMat = createDropPodSonarMaterial(primaryHex)
    ownedMats.push(sonarMat)
    const sonarRing = new T.Mesh(this.sharedQuadGeo, sonarMat)
    sonarRing.position.y = 0.14
    sonarRing.scale.setScalar(domeMaxRad * 1.36)
    sonarRing.castShadow = false
    sonarRing.visible = false
    sonarRing.renderOrder = 4
    localAnchor.add(sonarRing)

    // =========================================================================
    // 4. ORBITING LASER-SINTERING FAB-DRONES (4..6 Drones Targeting Real Base Architecture!)
    // =========================================================================
    const droneCount = job.radius >= 38 ? 6 : job.radius >= 28 ? 5 : 4
    const drones: FabDroneSlot[] = []
    const droneLensMat = lit(hotHex, 3.2)
    const droneRingMat = lit(primaryHex, 2.4)
    ownedMats.push(droneLensMat, droneRingMat)

    for (let i = 0; i < droneCount; i++) {
      const dRoot = new T.Group()
      dRoot.scale.setScalar(1.45)
      dRoot.visible = false
      // Sleek diamond aerospace micro-drone body + twin swept wing shrouds + ventral laser turret
      box(dRoot, hullMat, 0, 0, 0, 0.72, 0.24, 1.12).castShadow = false
      const wL = box(dRoot, carbonMat, -0.56, -0.02, -0.08, 0.58, 0.08, 0.42)
      wL.rotation.z = -0.18
      wL.rotation.y = 0.24
      wL.castShadow = false
      const wR = box(dRoot, carbonMat, 0.56, -0.02, -0.08, 0.58, 0.08, 0.42)
      wR.rotation.z = 0.18
      wR.rotation.y = -0.24
      wR.castShadow = false
      const coreLens = box(dRoot, droneLensMat, 0, -0.14, 0.16, 0.22, 0.16, 0.28)
      coreLens.castShadow = false
      const dHalo = new T.Mesh(this.sharedDroneRingGeo, droneRingMat)
      dHalo.position.y = -0.08
      dHalo.castShadow = false
      dRoot.add(dHalo)
      glow(dRoot, primaryHex, 0, 0, 0, 1.6)
      detailGroup.add(dRoot)

      const dBeamMat = createFabBeamMaterial(isHostile)
      dBeamMat.uniforms.uSpeed.value = 34.0 + i * 3.5
      ownedMats.push(dBeamMat)
      const beamMesh = new T.Mesh(this.sharedBeamGeo, dBeamMat)
      beamMesh.castShadow = false
      beamMesh.visible = false
      beamMesh.renderOrder = 4
      detailGroup.add(beamMesh)

      const flareSprite = glow(detailGroup, hotHex, center.x, padY + 1, center.z, 2.2)
      flareSprite.visible = false

      drones.push({
        root: dRoot,
        beamMesh,
        beamMat: dBeamMat,
        flareSprite,
        orbitPhase: (i / droneCount) * Math.PI * 2,
        orbitRadiusFrac: 0.48 + (i % 2) * 0.34,
        orbitSpeed: (i % 2 === 0 ? 1 : -1) * (0.42 + (i % 3) * 0.09),
        anchorOffset: Math.floor((i / droneCount) * anchors.length),
        pos: center.clone().add(new V(0, spireHoverY, 0)),
        targetPos: center.clone(),
      })
    }

    // =========================================================================
    // 5. GPU-INSTANCED VOLUMETRIC NANITE SWARM (340 Luminous Faceted Motes — 1 Draw Call!)
    // =========================================================================
    const naniteMat = new T.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    ownedMats.push(naniteMat)
    const naniteMesh = new T.InstancedMesh(this.sharedNaniteGeo, naniteMat, NANITE_COUNT)
    naniteMesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    naniteMesh.frustumCulled = false
    naniteMesh.castShadow = false
    naniteMesh.receiveShadow = false
    naniteMesh.renderOrder = 5
    detailGroup.add(naniteMesh)

    const seedNum = job.baseId.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 4201)
    const rng = seededRand(seedNum)
    const naniteSeeds: NaniteParticleSeed[] = []
    const colPrimary = new T.Color(primaryHex).multiplyScalar(2.4)
    const colHot = new T.Color(hotHex).multiplyScalar(3.0)
    const colDeep = new T.Color(isHostile ? 0xff2c12 : 0x1888ff).multiplyScalar(2.1)

    for (let i = 0; i < NANITE_COUNT; i++) {
      const rPick = rng()
      const role: 0 | 1 | 2 = rPick < 0.28 ? 0 : rPick < 0.84 ? 1 : 2
      naniteSeeds.push({
        role,
        angle: rng() * Math.PI * 2,
        speed: (0.45 + rng() * 1.15) * (rng() < 0.5 ? 1 : -1),
        radFrac: 0.22 + rng() * 0.82,
        yOff: (rng() - 0.5) * 1.5,
        phase: rng() * Math.PI * 2,
        size: 0.55 + rng() * 1.15,
        anchorIdx: Math.floor(rng() * anchors.length),
      })
      const cMix = rng()
      _tmpColor.copy(cMix < 0.22 ? colHot : cMix < 0.78 ? colPrimary : colDeep)
      naniteMesh.setColorAt(i, _tmpColor)
      _tmpObj.position.set(center.x, padY - 20, center.z)
      _tmpObj.scale.setScalar(0.001)
      _tmpObj.updateMatrix()
      naniteMesh.setMatrixAt(i, _tmpObj.matrix)
    }
    if (naniteMesh.instanceColor) naniteMesh.instanceColor.needsUpdate = true
    naniteMesh.instanceMatrix.needsUpdate = true

    root.traverse((o) => {
      o.userData.noCarve = true
    })

    const dropDur = Math.min(1.05, job.duration * 0.2)
    this.visuals.set(job.baseId, {
      baseId: job.baseId,
      isHostile,
      isRebuild: job.isRebuild,
      cell,
      center,
      padY,
      radius: job.radius,
      domeMaxRad,
      maxH,
      spireHoverY,
      root,
      detailGroup,
      plinthGroup,
      plinthDissolveUniforms,
      craterPillar,
      podGroup,
      petalPivots,
      reentryMesh,
      reentryMat,
      thrusterGroup,
      thrusterMat,
      spireGroup,
      spireCore,
      gimbalRings,
      tetherBeam,
      tetherMat,
      orbitalBeam,
      orbitalMat,
      domeMesh,
      domeMat,
      groundGrid,
      groundGridMat,
      scanPlane,
      scanPlaneMat,
      sonarRing,
      sonarMat,
      sonarAge: job.elapsed >= dropDur ? 99 : -1,
      blueprintGroup,
      blueprintMat,
      blueprintUniforms,
      printGroup,
      printUniforms,
      slabPrintUniforms,
      ruinDissolveGroup,
      ruinDissolveUniforms,
      hiddenRuins,
      anchors,
      drones,
      naniteMesh,
      naniteSeeds,
      didEntryAudio: job.elapsed > 0.2,
      didSlamAudio: job.elapsed >= dropDur,
      didUnfoldAudio: job.elapsed >= dropDur + 0.3,
      weaveAudioAccum: 0,
      sparkAccum: 0,
      finishing: false,
      finishElapsed: 0,
      didBoostAudio: false,
      ownedMats,
      ownedGeos,
    })
  }

  /** Transition an active visual seamlessly into Act 5 post-completion Orbital Boost-Back & Plinth Reclamation! */
  private transitionToFinishing(vis: RepairVisualSlot, time: number, nearPlayer: boolean, fx?: Effects) {
    vis.finishing = true
    vis.finishElapsed = 0
    vis.didBoostAudio = false

    // Hide the mirror architecture, dome, scan plane & drones immediately (real solid base is now live — ZERO snap!)
    vis.blueprintGroup.visible = false
    vis.printGroup.visible = false
    if (vis.ruinDissolveGroup) vis.ruinDissolveGroup.visible = false
    vis.domeMesh.visible = false
    vis.scanPlane.visible = false
    vis.spireGroup.visible = false
    vis.tetherBeam.visible = false
    vis.orbitalBeam.visible = false
    for (let i = 0; i < vis.drones.length; i++) {
      vis.drones[i].root.visible = false
      vis.drones[i].beamMesh.visible = false
      vis.drones[i].flareSprite.visible = false
    }

    // Launch celebratory completion sonar sweep!
    vis.sonarAge = 0
    vis.sonarRing.visible = true
    vis.sonarRing.scale.setScalar(vis.domeMaxRad * 1.38)
    vis.sonarMat.uniforms.uProgress.value = 0.02
    vis.sonarMat.uniforms.uTime.value = time

    if (fx && nearPlayer) {
      const colHex = vis.isHostile ? 0xff6228 : 0x3cf4ff
      fx.audio.fabComplete(vis.center)
      fx.flashLight(_tmpPos.set(vis.center.x, vis.padY + 5.5, vis.center.z), colHex, 28, 56, 0.45)
      fx.burst(_tmpPos.set(vis.center.x, vis.padY + 2.8, vis.center.z), colHex, 32, 11.5)
    }

    this.finishingVisuals.set(vis.baseId, vis)
  }

  private disposeVisual(vis: RepairVisualSlot) {
    this.root.remove(vis.root)
    vis.naniteMesh.dispose()
    for (let i = 0; i < vis.ownedGeos.length; i++) vis.ownedGeos[i].dispose()
    for (let i = 0; i < vis.ownedMats.length; i++) vis.ownedMats[i].dispose()
    vis.ownedGeos.length = 0
    vis.ownedMats.length = 0
  }

  private orientBeam(beamMesh: T.Mesh, a: Vec, b: Vec, radius: number) {
    _tmpDir.subVectors(b, a)
    const len = _tmpDir.length()
    if (len < 0.05) {
      beamMesh.visible = false
      return
    }
    _tmpDir.multiplyScalar(1 / len)
    _tmpMid.addVectors(a, b).multiplyScalar(0.5)
    beamMesh.position.copy(_tmpMid)
    _tmpQuat.setFromUnitVectors(_tmpUp, _tmpDir)
    beamMesh.quaternion.copy(_tmpQuat)
    beamMesh.scale.set(radius, len, radius)
    beamMesh.visible = true
  }

  private updateActiveVisual(
    job: BaseRepairJob,
    vis: RepairVisualSlot,
    dt: number,
    time: number,
    playerPos: Vec,
    fx?: Effects,
  ) {
    const progress = clamp01(job.elapsed / job.duration)
    const distToPlayer = Math.hypot(playerPos.x - vis.center.x, playerPos.z - vis.center.z)
    const showDetail = distToPlayer <= DETAIL_VIS_DIST && (!vis.cell || vis.cell.streamed)
    const audioNear = distToPlayer <= AUDIO_NEAR_DIST
    vis.detailGroup.visible = showDetail

    const dropDur = Math.min(1.05, job.duration * 0.2)
    const dropT = clamp01(job.elapsed / dropDur)
    const colHex = vis.isHostile ? 0xff6228 : 0x3cf4ff

    // =========================================================================
    // ACT 1: ORBITAL FAB-POD PLUNGE & SUPERSONIC RETRO-TOUCHDOWN
    // =========================================================================
    if (fx && audioNear && !vis.didEntryAudio && job.elapsed >= 0.04) {
      vis.didEntryAudio = true
      fx.audio.dropPodEntry(vis.center)
    }

    const easeDrop = 1 - Math.pow(1 - dropT, 2.55)
    vis.podGroup.position.y = 0.32 + (1 - easeDrop) * 115
    vis.podGroup.rotation.y = (1 - dropT) * 1.4

    // Molten re-entry bow-shock plasma during plunge (fiery white-gold -> molten amber envelope!)
    const showPlasma = dropT < 0.94
    vis.reentryMesh.visible = showPlasma
    if (showPlasma) {
      vis.reentryMat.uniforms.uTime.value = time
      vis.reentryMat.uniforms.uIntensity.value =
        smoothstep(0.0, 0.12, dropT) * (1 - smoothstep(0.76, 0.95, dropT)) * 1.65
    }

    // Electric-cyan Mach-diamond retro-braking thrusters!
    const retroOn = dropT >= 0.44 && dropT < 1.0
    vis.thrusterGroup.visible = retroOn
    if (retroOn) {
      const rEnv = smoothstep(0.44, 0.62, dropT) * (1 - smoothstep(0.92, 1.0, dropT))
      vis.thrusterMat.uniforms.uTime.value = time
      vis.thrusterMat.uniforms.uThrottle.value = 0.45 + rEnv * 1.25
    }

    // Touchdown Impact Trigger
    if (dropT >= 0.96 && !vis.didSlamAudio) {
      vis.didSlamAudio = true
      vis.sonarAge = 0
      vis.sonarRing.visible = true
      if (fx && audioNear) {
        fx.audio.dropPodSlam(vis.center)
        fx.flashLight(_tmpPos.set(vis.center.x, vis.padY + 2.4, vis.center.z), colHex, 26, 48, 0.36)
        fx.burst(_tmpPos.set(vis.center.x, vis.padY + 1.0, vis.center.z), colHex, 24, 10.5)
        // Radial desert dust & ionized steam touchdown shock ring
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + time * 0.3
          fx.smoke(
            new V(vis.center.x + Math.cos(a) * 2.2, vis.padY + 0.4, vis.center.z + Math.sin(a) * 2.2),
            new V(Math.cos(a) * 9.5, 1.6 + (i % 3) * 0.5, Math.sin(a) * 9.5),
            {
              color: i % 3 === 0 ? colHex : 0xc8a982,
              size: 1.5,
              grow: 3.4,
              life: 0.95,
              opacity: 0.58,
              drag: 2.8,
              rise: 0.85,
            },
          )
        }
      }
    }

    // Anchor Plinth snaps visible right on touchdown
    vis.plinthGroup.visible = dropT >= 0.92
    if (vis.craterPillar) {
      const cMat = vis.craterPillar.material as T.ShaderMaterial
      cMat.uniforms.uTime.value = time
      cMat.uniforms.uOpacity.value = smoothstep(0.92, 1.0, dropT) * (1 - smoothstep(0.32, 0.46, progress))
      vis.craterPillar.visible = cMat.uniforms.uOpacity.value > 0.01
    }

    // Touchdown Sonar Sweep
    if (vis.sonarAge >= 0 && vis.sonarAge < 1.35) {
      vis.sonarAge += dt
      const su = clamp01(vis.sonarAge / 1.35)
      vis.sonarMat.uniforms.uProgress.value = su
      vis.sonarMat.uniforms.uTime.value = time
      vis.sonarRing.visible = su < 0.99
    } else if (vis.sonarRing.visible) {
      vis.sonarRing.visible = false
    }

    // =========================================================================
    // ACT 2: PETAL BLOOM, SPIRE ASCENSION, CONTAINMENT DOME & BLUEPRINT LOCK
    // =========================================================================
    const unfoldEnd = dropDur + Math.min(1.05, job.duration * 0.14)
    const unfoldT = smoothstep(dropDur * 0.95, unfoldEnd, job.elapsed)
    const foldBackT = smoothstep(0.90, 0.995, progress)
    const petalOpen = unfoldT * (1 - foldBackT)

    if (fx && audioNear && !vis.didUnfoldAudio && unfoldT > 0.15) {
      vis.didUnfoldAudio = true
      fx.audio.fabSpireDeploy(vis.center)
    }

    for (let i = 0; i < vis.petalPivots.length; i++) {
      vis.petalPivots[i].rotation.x = petalOpen * 1.12
    }

    // Levitating Omnimatter Projector Spire + 3 Gyroscopic Gimbal Rings
    const spireRise = smoothstep(0.08, 0.24, progress) * (1 - smoothstep(0.89, 0.985, progress))
    const spireY = 1.85 + spireRise * (vis.spireHoverY - 1.85) + Math.sin(time * 2.8) * 0.22 * spireRise
    vis.spireGroup.visible = unfoldT > 0.04 && progress < 0.995
    vis.spireGroup.position.y = spireY
    if (vis.spireGroup.visible) {
      vis.spireCore.rotation.y = time * 2.4
      vis.spireCore.rotation.x = time * 1.35
      vis.gimbalRings[0].rotation.set(time * 1.9, time * 0.85, 0.35)
      vis.gimbalRings[1].rotation.set(-time * 1.15, time * 2.35, 1.1)
      vis.gimbalRings[2].rotation.set(0.65, -time * 1.55, time * 1.2)

      // Glowing Vertical Energy Tether from Fab-Pod up to Spire
      const tLen = Math.max(0.1, spireY - 1.1)
      vis.tetherBeam.visible = spireRise > 0.03
      vis.tetherBeam.position.y = 1.1 + tLen * 0.5
      vis.tetherBeam.scale.set(0.32 + 0.08 * Math.sin(time * 9.0), tLen, 0.32 + 0.08 * Math.sin(time * 9.0))
      vis.tetherMat.uniforms.uTime.value = time
      vis.tetherMat.uniforms.uOpacity.value = spireRise * 0.95
    } else {
      vis.tetherBeam.visible = false
    }

    // Orbital Sky Guide / Link Laser (bright during plunge, pulses steadily from Spire into the desert sky!)
    vis.orbitalMat.uniforms.uTime.value = time
    const skyOp =
      dropT < 0.95
        ? 0.88 * (1 - dropT * 0.35)
        : (0.48 + 0.14 * Math.sin(time * 4.5)) * (1 - smoothstep(0.91, 1.0, progress))
    vis.orbitalMat.uniforms.uOpacity.value = skyOp
    vis.orbitalBeam.visible = skyOp > 0.01
    const beamBot = dropT < 0.95 ? 0 : spireY + 1.1
    vis.orbitalBeam.position.y = beamBot + 62
    vis.orbitalBeam.scale.set(dropT < 0.95 ? 0.42 : 0.62, 124, dropT < 0.95 ? 0.42 : 0.62)

    // Hex-Lattice Containment Dome (sized cleanly to enclose 100% of rectangular corner watchtowers!)
    const domeExpand = smoothstep(0.08, 0.24, progress)
    const domeDissolve = smoothstep(0.88, 0.99, progress)
    const domeRad = Math.max(3.0, vis.domeMaxRad * (0.14 + 0.86 * domeExpand))
    const domeH = Math.max(7.5, (vis.maxH + 8.5) * (0.28 + 0.72 * domeExpand))
    vis.domeMesh.visible = domeExpand > 0.01 && domeDissolve < 0.995
    vis.domeMesh.scale.set(domeRad, domeH, domeRad)
    vis.domeMesh.rotation.y = time * 0.085
    vis.domeMat.uniforms.uTime.value = time
    vis.domeMat.uniforms.uOpacity.value = domeExpand * (1 - domeDissolve * 0.35) * (vis.isHostile ? 0.84 : 0.68)
    vis.domeMat.uniforms.uDissolve.value = domeDissolve

    // Ground Holographic CAD Calibration Matrix (acts as orbital lock reticle during Act 1 plunge, then expands!)
    const gridExpand = dropT < 0.96 ? 0.34 - dropT * 0.22 : smoothstep(0.07, 0.22, progress)
    const gridFade = 1 - smoothstep(0.88, 0.99, progress)
    vis.groundGrid.visible = gridExpand > 0.01 && gridFade > 0.01
    vis.groundGridMat.uniforms.uTime.value = time
    vis.groundGridMat.uniforms.uExpand.value = gridExpand
    vis.groundGridMat.uniforms.uOpacity.value = (dropT < 0.96 ? 0.75 : gridExpand * gridFade * 0.64)

    // =========================================================================
    // ACT 3 & 4: RUBBLE RECLAMATION, CAD BLUEPRINT, REAL-GEOMETRY 3D PRINTING & VERIFICATION
    // =========================================================================
    // 3a. JDAM Rubble & Destroyed Subsystem Wreckage Reclamation Dissolve
    const rubbleHideNow = showDetail && progress >= 0.14
    if (vis.ruinDissolveGroup && vis.ruinDissolveUniforms) {
      const rDis = smoothstep(0.14, 0.38, progress)
      vis.ruinDissolveUniforms.uDissolve.value = rDis
      vis.ruinDissolveUniforms.uTime.value = time
      vis.ruinDissolveGroup.visible = rDis < 0.99
    }
    for (let i = 0; i < vis.hiddenRuins.length; i++) {
      const ref = vis.hiddenRuins[i]
      if (ref.isBaseRuin) {
        if (rubbleHideNow && ref.group.visible) ref.group.visible = false
      } else if (progress >= 0.32 && ref.group.visible) {
        ref.group.visible = false
      }
    }

    // 3b. Foundation Slab Radial Outward Print across Crater (for Rebuilds)
    const slabT = smoothstep(0.17, 0.40, progress)
    vis.slabPrintUniforms.uRadialRadius.value = slabT * (vis.domeMaxRad * 1.18)
    vis.slabPrintUniforms.uTime.value = time
    vis.slabPrintUniforms.uVerifyWave.value = progress >= 0.86 ? smoothstep(0.86, 0.97, progress) : -1

    // 3c. Bottom-Up Architectural Omnimatter Print Plane (walls, watchtowers, silos, turrets, Harvester!)
    const printRaw = clamp01((progress - 0.23) / 0.64)
    // Gentle ease-in/out so lower foundation locks cleanly and tall watchtowers climax dramatically
    const printT = printRaw * printRaw * (3 - 2 * printRaw) * 0.45 + printRaw * 0.55
    const extraSpan = vis.domeMaxRad * 0.032 + 2.6
    const buildY = vis.padY - 0.35 + printT * (vis.maxH + extraSpan)
    const verifyWave = progress >= 0.86 ? smoothstep(0.86, 0.975, progress) : -1

    vis.printUniforms.uBuildY.value = buildY
    vis.printUniforms.uTime.value = time
    vis.printUniforms.uVerifyWave.value = verifyWave

    // 3d. Volumetric Holographic CAD Blueprint Projection (radiates outward in Act 2, guides above buildY in Act 3!)
    const bpReveal = smoothstep(0.10, 0.29, progress)
    const bpFadeOut = 1 - smoothstep(0.84, 0.94, progress)
    vis.blueprintUniforms.uTime.value = time
    vis.blueprintUniforms.uRevealRadius.value = bpReveal * (vis.domeMaxRad * 1.24)
    vis.blueprintUniforms.uBuildY.value = buildY
    vis.blueprintUniforms.uOpacity.value = smoothstep(0.09, 0.17, progress) * bpFadeOut * (vis.isRebuild ? 0.85 : 0.68)
    vis.blueprintGroup.visible = vis.blueprintUniforms.uOpacity.value > 0.01

    // 3e. Horizontal Volumetric 3D-Printer Laser Scan Sheet + Synced Dome Belt
    const scanY = Math.max(vis.padY + 0.18, Math.min(vis.padY + vis.maxH + 0.4, buildY - 0.15))
    const scanNorm = clamp01((scanY - vis.padY) / Math.max(2.0, domeH))
    vis.domeMat.uniforms.uBuildNorm.value = scanNorm
    const scanOp = smoothstep(0.22, 0.30, progress) * (1 - smoothstep(0.84, 0.92, progress))
    vis.scanPlane.visible = showDetail && scanOp > 0.01
    if (vis.scanPlane.visible) {
      const domeSliceRad = domeRad * Math.sqrt(Math.max(0.08, 1 - scanNorm * scanNorm * 0.94))
      vis.scanPlane.position.set(vis.center.x, scanY, vis.center.z)
      vis.scanPlane.scale.setScalar(domeSliceRad)
      vis.scanPlaneMat.uniforms.uTime.value = time
      vis.scanPlaneMat.uniforms.uOpacity.value = scanOp * 0.46
    }

    // 3f. Autonomous Orbiting Laser-Sintering Fab-Drones Targeting Real Base Structures!
    const droneDeploy = smoothstep(0.14, 0.27, progress) * (1 - smoothstep(0.85, 0.95, progress))
    const laserActive = smoothstep(0.23, 0.30, progress) * (1 - smoothstep(0.84, 0.90, progress))
    const spireWorldY = vis.padY + spireY
    if (showDetail && droneDeploy > 0.01) {
      const anchorCount = vis.anchors.length
      for (let i = 0; i < vis.drones.length; i++) {
        const d = vis.drones[i]
        d.root.visible = true
        const ang = d.orbitPhase + time * d.orbitSpeed
        const oRad = vis.radius * d.orbitRadiusFrac * droneDeploy
        const hoverY =
          spireWorldY * (1 - droneDeploy) +
          (Math.min(vis.padY + vis.maxH + 3.2, scanY + 3.8 + (i % 2) * 1.4) + Math.sin(time * 2.6 + i * 1.7) * 0.55) *
            droneDeploy
        d.pos.set(vis.center.x + Math.cos(ang) * oRad, hoverY, vis.center.z + Math.sin(ang) * oRad)
        d.root.position.copy(d.pos)

        // Pick a real structural box / watchtower / silo / turret anchor that is actively printing!
        const cycleIdx = (d.anchorOffset + Math.floor(time * 0.55 + i * 0.7)) % anchorCount
        let chosen = vis.anchors[cycleIdx]
        // Prefer an anchor whose height actually reaches current scanY so drones climb onto watchtowers & silos!
        if (chosen.maxY < scanY - 0.6) {
          for (let k = 1; k <= Math.min(8, anchorCount); k++) {
            const cand = vis.anchors[(cycleIdx + k) % anchorCount]
            if (cand.maxY >= scanY - 0.6) {
              chosen = cand
              break
            }
          }
        }
        const jitterX = Math.cos(time * 2.9 + i * 2.1) * 1.6
        const jitterZ = Math.sin(time * 2.4 + i * 1.9) * 1.6
        const targetY = Math.max(chosen.minY, Math.min(chosen.maxY, scanY))
        d.targetPos.set(chosen.x + jitterX, targetY, chosen.z + jitterZ)

        // Bank drone smoothly toward target
        const lookYaw = Math.atan2(d.targetPos.x - d.pos.x, d.targetPos.z - d.pos.z)
        d.root.rotation.set(0.14 * droneDeploy, lookYaw, Math.sin(time * 2.2 + i) * 0.16)

        if (laserActive > 0.02) {
          d.beamMat.uniforms.uTime.value = time
          d.beamMat.uniforms.uOpacity.value = laserActive * 0.92
          _tmpPos.set(d.pos.x, d.pos.y - 0.16, d.pos.z)
          this.orientBeam(d.beamMesh, _tmpPos, d.targetPos, 0.13)
          d.flareSprite.visible = true
          d.flareSprite.position.copy(d.targetPos)
          const fScale = (1.6 + 0.7 * Math.sin(time * 26 + i * 3.1)) * laserActive
          d.flareSprite.scale.set(fScale, fScale, 1)
        } else {
          d.beamMesh.visible = false
          d.flareSprite.visible = false
        }
      }
    } else {
      for (let i = 0; i < vis.drones.length; i++) {
        vis.drones[i].root.visible = false
        vis.drones[i].beamMesh.visible = false
        vis.drones[i].flareSprite.visible = false
      }
    }

    // 3g. GPU-Instanced Volumetric Nanite Swarm (340 Luminous Motes!)
    if (showDetail) {
      const swarmVis = smoothstep(0.06, 0.16, progress)
      const anchorCount = vis.anchors.length
      for (let i = 0; i < NANITE_COUNT; i++) {
        const s = vis.naniteSeeds[i]
        if (swarmVis <= 0.01) {
          _tmpObj.scale.setScalar(0.001)
          _tmpObj.updateMatrix()
          vis.naniteMesh.setMatrixAt(i, _tmpObj.matrix)
          continue
        }
        const a = s.angle + time * s.speed
        let px = vis.center.x
        let py = vis.padY + 1.0
        let pz = vis.center.z
        let sc = s.size * swarmVis

        if (s.role === 0) {
          // Double-helix streams spiraling out from the Fab-Spire down to the active build plane!
          const flow = ((time * 0.42 + s.phase) % 1 + 1) % 1
          const rHelix = (0.7 + flow * vis.radius * 0.58 * s.radFrac) * domeExpand
          const hAng = a + flow * 5.2
          px = vis.center.x + Math.cos(hAng) * rHelix
          pz = vis.center.z + Math.sin(hAng) * rHelix
          py = spireWorldY * (1 - flow) + scanY * flow + Math.sin(time * 5 + s.phase) * 0.35
          sc *= Math.sin(flow * Math.PI) * 1.15
        } else if (s.role === 1) {
          // Dense active laser-sintering rim flocking around real walls, towers & silos at y ≈ scanY!
          const anc = vis.anchors[s.anchorIdx % anchorCount]
          const swirlR = 1.4 + s.radFrac * 4.8
          const targetH = Math.max(anc.minY, Math.min(anc.maxY + 0.5, scanY + s.yOff * 0.65))
          const blend = smoothstep(0.14, 0.28, progress)
          const ringR = vis.radius * s.radFrac * domeExpand
          const rx = vis.center.x + Math.cos(a) * ringR
          const rz = vis.center.z + Math.sin(a) * ringR
          px = rx * (1 - blend) + (anc.x + Math.cos(a * 1.8) * swirlR) * blend
          pz = rz * (1 - blend) + (anc.z + Math.sin(a * 1.8) * swirlR) * blend
          py = (vis.padY + 0.6 + s.radFrac * 2.5) * (1 - blend) + targetH * blend
          sc *= 0.72 + 0.45 * Math.sin(time * 9.5 + s.phase)
        } else {
          // Rising ionized nanite mist drifting gracefully toward dome apex!
          const lift = ((time * 0.26 + s.phase) % 1 + 1) % 1
          const rSpread = vis.radius * (0.25 + s.radFrac * 0.72) * (1 - lift * 0.28) * domeExpand
          px = vis.center.x + Math.cos(a * 0.6) * rSpread
          pz = vis.center.z + Math.sin(a * 0.6) * rSpread
          py = scanY * 0.65 + vis.padY * 0.35 + lift * (domeH * 0.88)
          sc *= Math.sin(lift * Math.PI) * 0.9
        }

        _tmpObj.position.set(px, py, pz)
        _tmpObj.rotation.set(time * 2.6 + s.phase, time * 3.1 - s.phase, 0)
        _tmpObj.scale.setScalar(Math.max(0.001, sc))
        _tmpObj.updateMatrix()
        vis.naniteMesh.setMatrixAt(i, _tmpObj.matrix)
      }
      vis.naniteMesh.instanceMatrix.needsUpdate = true
    }

    // 3h. Spatial Laser-Sintering Sparks & Escalating Weave Audio Pulses!
    if (fx && audioNear && laserActive > 0.25) {
      vis.sparkAccum += dt
      if (vis.sparkAccum >= 0.14) {
        vis.sparkAccum = 0
        const dIdx = Math.floor(time * 7.3) % vis.drones.length
        const d = vis.drones[dIdx]
        fx.burst(d.targetPos, vis.isHostile ? 0xff8a3c : 0x6cfaff, 5, 5.4)
      }
      vis.weaveAudioAccum += dt
      if (vis.weaveAudioAccum >= 1.65) {
        vis.weaveAudioAccum = 0
        fx.audio.naniteWeavePulse(vis.center, progress)
      }
    }
  }

  /** Animate Act 5 post-completion Orbital Boost-Back, Ground Plinth IP-Denial Dissolve & Skyward Nanite Curtain! */
  private updateFinishingVisual(
    vis: RepairVisualSlot,
    dt: number,
    time: number,
    playerPos: Vec,
    fx?: Effects,
  ): boolean {
    vis.finishElapsed += dt
    const t = vis.finishElapsed
    const u = clamp01(t / FINISH_DURATION)
    const distToPlayer = Math.hypot(playerPos.x - vis.center.x, playerPos.z - vis.center.z)
    const nearPlayer = distToPlayer <= AUDIO_NEAR_DIST

    // 1. Fold ceramic hull petals shut cleanly (0..0.28s)
    const foldT = 1 - smoothstep(0.0, 0.28, t)
    for (let i = 0; i < vis.petalPivots.length; i++) {
      vis.petalPivots[i].rotation.x = foldT * 0.45
    }

    // 2. Reusable Fab-Pod Orbital Boost-Back Ignition (0.24..2.25s)!
    if (t >= 0.24) {
      if (!vis.didBoostAudio) {
        vis.didBoostAudio = true
        if (fx && nearPlayer) {
          fx.audio.dropPodBoostBack(vis.center)
          fx.audio.dropPodReclaim(vis.center)
        }
      }
      const bTime = t - 0.24
      vis.podGroup.position.y = 0.32 + Math.pow(bTime, 2.35) * 44
      vis.podGroup.rotation.y = bTime * 0.75
      vis.thrusterGroup.visible = true
      vis.thrusterMat.uniforms.uTime.value = time
      vis.thrusterMat.uniforms.uThrottle.value = 1.38 * (1 - smoothstep(1.55, 2.0, bTime))
      if (fx && nearPlayer && bTime < 0.9) {
        vis.sparkAccum += dt
        if (vis.sparkAccum >= 0.09) {
          vis.sparkAccum = 0
          fx.smoke(
            new V(vis.center.x, vis.padY + Math.max(0.5, vis.podGroup.position.y - 1.5), vis.center.z),
            new V((Math.random() - 0.5) * 2.4, -2.5, (Math.random() - 0.5) * 2.4),
            {
              color: vis.isHostile ? 0xffa858 : 0x7ef8ff,
              size: 1.1,
              grow: 2.6,
              life: 0.65,
              opacity: 0.52,
              drag: 2.2,
              rise: 0.4,
            },
          )
        }
      }
    }

    // 3. Ground Anchor Plinth IP-Denial Nanite Reclamation Dissolve (0.32..1.72s)
    const pDis = smoothstep(0.32, 1.72, t)
    vis.plinthDissolveUniforms.uDissolve.value = pDis
    vis.plinthDissolveUniforms.uTime.value = time
    vis.plinthGroup.visible = pDis < 0.99

    // 4. Completion Sonar Ring & Ground Grid Fade
    if (vis.sonarAge < 1.25) {
      vis.sonarAge += dt
      const su = clamp01(vis.sonarAge / 1.25)
      vis.sonarMat.uniforms.uProgress.value = su
      vis.sonarMat.uniforms.uTime.value = time
      vis.sonarRing.visible = su < 0.99
    } else {
      vis.sonarRing.visible = false
    }
    vis.groundGridMat.uniforms.uOpacity.value = Math.max(0, (1 - smoothstep(0.0, 0.75, t)) * 0.65)
    vis.groundGrid.visible = vis.groundGridMat.uniforms.uOpacity.value > 0.01

    // 5. Shimmering Skyward Afterglow Curtain of Rising Nanite Motes!
    const showDetail = distToPlayer <= DETAIL_VIS_DIST
    vis.detailGroup.visible = showDetail
    if (showDetail) {
      const fade = 1 - smoothstep(0.35, 0.98, u)
      for (let i = 0; i < NANITE_COUNT; i++) {
        const s = vis.naniteSeeds[i]
        const a = s.angle + time * s.speed * 0.4
        const r = vis.radius * s.radFrac * (0.35 + u * 0.45)
        const py = vis.padY + 1.5 + (s.phase * 1.4) + t * (6.5 + s.size * 3.8)
        _tmpObj.position.set(vis.center.x + Math.cos(a) * r, py, vis.center.z + Math.sin(a) * r)
        _tmpObj.rotation.set(time * 2.2 + s.phase, time * 2.8, 0)
        _tmpObj.scale.setScalar(Math.max(0.001, s.size * fade * 1.1))
        _tmpObj.updateMatrix()
        vis.naniteMesh.setMatrixAt(i, _tmpObj.matrix)
      }
      vis.naniteMesh.instanceMatrix.needsUpdate = true
    }

    return t >= FINISH_DURATION
  }

  update(dt: number, time: number, playerPos: Vec, fx?: Effects): BaseRepairCompletion[] {
    const completed: BaseRepairCompletion[] = []

    // 1. Tick active timed repair/rebuild jobs
    if (this.jobs.size > 0) {
      for (const job of Array.from(this.jobs.values())) {
        job.elapsed += dt
        const vis = this.visuals.get(job.baseId)
        if (vis) {
          this.updateActiveVisual(job, vis, dt, time, playerPos, fx)
        }

        if (job.elapsed >= job.duration) {
          completed.push({
            baseId: job.baseId,
            targetOwner: job.targetOwner,
            isRebuild: job.isRebuild,
          })
          this.jobs.delete(job.baseId)
          if (vis) {
            this.visuals.delete(job.baseId)
            const dist = Math.hypot(playerPos.x - vis.center.x, playerPos.z - vis.center.z)
            if (dist <= DETAIL_VIS_DIST) {
              this.transitionToFinishing(vis, time, dist <= AUDIO_NEAR_DIST, fx)
            } else {
              this.disposeVisual(vis)
            }
          }
        }
      }
    }

    // 2. Tick post-completion Act 5 Orbital Boost-Back & Plinth Reclamation visuals
    if (this.finishingVisuals.size > 0) {
      for (const [id, vis] of Array.from(this.finishingVisuals.entries())) {
        const done = this.updateFinishingVisual(vis, dt, time, playerPos, fx)
        if (done) {
          this.disposeVisual(vis)
          this.finishingVisuals.delete(id)
        }
      }
    }

    return completed
  }

  clear() {
    for (const id of Array.from(this.jobs.keys())) this.cancelJob(id)
    for (const [id, vis] of Array.from(this.finishingVisuals.entries())) {
      this.disposeVisual(vis)
      this.finishingVisuals.delete(id)
    }
  }

  dispose() {
    this.clear()
    this.sharedDomeGeo.dispose()
    this.sharedQuadGeo.dispose()
    this.sharedBeamGeo.dispose()
    this.sharedNaniteGeo.dispose()
    this.sharedBowGeo.dispose()
    this.sharedPlumeGeo.dispose()
    this.sharedGimbalGeo.dispose()
    this.sharedCoreGeo.dispose()
    this.sharedGlowRingGeo.dispose()
    this.sharedDroneRingGeo.dispose()
    this.sharedPodHullGeo.dispose()
    this.sharedPetalGeo.dispose()
    this.sharedClawGeo.dispose()
    this.root.parent?.remove(this.root)
  }
}
