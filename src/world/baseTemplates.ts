import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import {
  V,
  bake,
  box,
  cylinder,
  decal,
  freezeStatic,
  glass,
  group,
  label,
  lit,
  metal,
  polymer,
  random,
  surface,
  texture,
  type Paint,
  type Vec,
} from '../art'
import type { CoverObstacle } from '../ai'
import type { GlassPaneSpec } from '../destructibles'
import { createNovaMegaCraterMaterial, type CarvableBoxSpec } from '../destruction'
import { TacticalNav, type StaticBox } from '../nav'
import {
  buildFieldConsole,
  type BaseCraterStyle,
  type BotSpawnSpec,
  type PropSpawnSpec,
} from '../sector'
import type { BaseOwnership, SubsystemSpec, TurretSpec } from '../stronghold'
import type { TerritoryBaseSpec, TerritoryPerkId } from '../territory'
import {
  sampleTerrainHeight,
  type MinorPoiBlueprint,
  type OpenWorldBaseBlueprint,
  type OpenWorldPerkId,
} from './terrainField'

const DEFAULT_GROUPS = 0xffffffff >>> 0

const steel = metal(0x28323c, 0.36, 0.8)
const trim = metal(0x4c5864, 0.4, 0.68)
const galv = metal(0x7c868d, 0.34, 0.82)
const rebarMat = metal(0x5a3524, 0.68, 0.72)
const darkWall = polymer(0x181f27, 0.56, 0.14)
const charredMat = polymer(0x161413, 0.92, 0.08)
const crimson = polymer(0xc83824, 0.44, 0.14)
const cyanArmor = polymer(0x1e8ca6, 0.4, 0.2)
const yellow = polymer(0xeb9f18, 0.46, 0.12)
const vaultGlass = glass(0x52c8ff, 0.3, 0.06, 1.9)
const lampGlow = lit(0xfff0cc, 2.0)
const cyanGlow = lit(0x4cf4ff, 2.2)

type BaseMats = {
  concrete: T.MeshStandardMaterial
  darkConcrete: T.MeshStandardMaterial
  cement: T.MeshStandardMaterial
  rust: T.MeshStandardMaterial
  grey: T.MeshStandardMaterial
  olive: T.MeshStandardMaterial
  floorSlab: T.MeshStandardMaterial
  rubbleDark: T.MeshStandardMaterial
  stripes: T.MeshStandardMaterial
}

let _baseMats: BaseMats | null = null

function getBaseMats(): BaseMats {
  if (!_baseMats) {
    const floorSlab = surface(0x848b92, 'slab', 6, 6)
    floorSlab.roughness = 0.9
    floorSlab.metalness = 0.04
    _baseMats = {
      concrete: surface(0xc4bba8, 'stone', 4, 2),
      darkConcrete: surface(0x687078, 'stone', 3, 2),
      cement: surface(0xbeb29d, 'stone', 2, 1),
      rust: surface(0xc64e1c, 'paint', 1, 1),
      grey: surface(0x3f4a54, 'paint', 1, 1),
      olive: surface(0x4a5744, 'paint', 1, 1),
      rubbleDark: surface(0x4a4540, 'stone', 2, 2),
      floorSlab,
      stripes: new T.MeshStandardMaterial({
        map: texture(512, 64, (c) => {
          c.fillStyle = '#1d1f22'
          c.fillRect(0, 0, 512, 64)
          c.transform(1, 0, -0.65, 1, 0, 0)
          c.fillStyle = '#e89c1c'
          for (let i = 0; i <= 8; i++) c.fillRect(i * 64, 0, 32, 64)
        }),
        roughness: 0.62,
        metalness: 0.12,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    }
  }
  return _baseMats
}

/** Local-to-world 2D rotation around base pad `(bx, by, bz, yaw)`. */
function localToWorld(bx: number, by: number, bz: number, yaw: number, lx: number, ly: number, lz: number): Vec {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return new V(bx + lx * c + lz * s, by + ly, bz - lx * s + lz * c)
}

function mapToLegacyPerkId(perkId: OpenWorldPerkId): TerritoryPerkId {
  if (perkId === 'air_ew') return 'air_ew'
  if (perkId === 'army_logistics') return 'logistics'
  if (perkId === 'frontier_supremacy') return 'domination'
  return 'staging'
}

export type BuiltBaseCell = {
  id: string
  blueprint: OpenWorldBaseBlueprint
  center: Vec
  padY: number
  radius: number
  spec?: TerritoryBaseSpec
  cellRoot: T.Group
  hlodRoot: T.Group
  slabGroup: T.Group
  intactRoot: T.Group
  ruinsRoot: T.Group
  novaRuinsRoot: T.Group
  intactColliders: R.Collider[]
  ruinsColliders: R.Collider[]
  novaRuinsColliders: R.Collider[]
  intactColliderHandles: Set<number>
  carvableBoxes: CarvableBoxSpec[]
  subsystems: SubsystemSpec[]
  turrets: TurretSpec[]
  barriers: [x: number, z: number, rot: number, y: number][]
  glassPanes: GlassPaneSpec[]
  lamps: [x: number, y: number, z: number, rotX?: number][]
  beacons: [x: number, y: number, z: number][]
  props: PropSpawnSpec[]
  cover: CoverObstacle[]
  navObstacles: StaticBox[]
  localNav: TacticalNav
  elevationOverride?: (wx: number, wz: number) => number | null
  physicsFootprintPts: Vec[]
  resupplyConsole?: ReturnType<typeof buildFieldConsole>
  resupplyCollider?: R.Collider
  returnConsole?: ReturnType<typeof buildFieldConsole>
  returnCollider?: R.Collider
  resupplyPos: Vec
  returnPos?: Vec
  fastTravelPos: Vec
  fastTravelYaw: number
  novaHoleRadius: number
  novaDepth: number
  novaHeatUniform: { value: number }
  novaHeat: number
  bannerMat: T.MeshBasicMaterial
  beaconMat: T.MeshBasicMaterial
  floodMat: T.MeshBasicMaterial
  hlodBeaconMat: T.MeshBasicMaterial
  hlodHullMat: T.MeshStandardMaterial
  flagBanner?: T.Mesh
  smokePoints: Vec[]
  streamed: boolean
  cratered: boolean
  craterStyle: BaseCraterStyle
  ownership: BaseOwnership
  alarmActive: boolean
  raidActive: boolean
  ownedGeos: T.BufferGeometry[]
  ownedMats: T.Material[]
}

export type BuiltMinorPoiCell = {
  blueprint: MinorPoiBlueprint
  center: Vec
  groundY: number
  cellRoot: T.Group
  hlodRoot: T.Group
  intactRoot: T.Group
  ruinRoot?: T.Group
  colliders: R.Collider[]
  intactColliderHandles: Set<number>
  carvableBoxes: CarvableBoxSpec[]
  cover: CoverObstacle[]
  navObstacles: StaticBox[]
  props: PropSpawnSpec[]
  beaconMat: T.MeshBasicMaterial
  hlodBeaconMat: T.MeshBasicMaterial
  // Destructible field bore-harvester / forward sensor core (combat objective, zero crate looting)
  targetCoreCollider?: R.Collider
  targetCoreHandle: number
  targetCorePos?: Vec
  targetSpinRing?: T.Mesh
  targetHp: number
  targetMaxHp: number
  targetDestroyed: boolean
  streamed: boolean
  cleared: boolean
  ownedGeos: T.BufferGeometry[]
  ownedMats: T.Material[]
}

/**
 * Modular data-driven builder for every Major Base in Sector 06 (Redrock Expanse):
 * Builds HLOD silhouette proxy, intact PBR fortress + Rapier colliders, JDAM shattered ruins,
 * sculpted Nova obsidian crater bowl, subsystems, turrets, cover, barriers, and local TacticalNav!
 */
export function buildOpenWorldBaseCell(
  parent: T.Object3D,
  world: R.World,
  bp: OpenWorldBaseBlueprint,
  coverIdRef: { next: number },
): BuiltBaseCell {
  const mats = getBaseMats()
  const { concrete, darkConcrete, cement, rust, grey, olive, floorSlab, rubbleDark, stripes } = mats
  const cx = bp.x
  const cy = bp.padY
  const cz = bp.z
  const yaw = bp.yaw
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)

  const toW = (lx: number, ly: number, lz: number) => localToWorld(cx, cy, cz, yaw, lx, ly, lz)
  const quatFromYaw = (localYaw = 0) => {
    const a = yaw + localYaw
    return { x: 0, y: Math.sin(a * 0.5), z: 0, w: Math.cos(a * 0.5) }
  }

  const cellRoot = group(parent)
  cellRoot.name = `base_${bp.id}`

  // HLOD proxy (always light, visible when cell is dehydrated past 345m!)
  const hlodRoot = group(cellRoot, cx, cy, cz)
  hlodRoot.rotation.y = yaw
  const hlodHullMat = new T.MeshStandardMaterial({
    color: bp.tier === 0 ? 0x3b5864 : bp.tier === 3 ? 0x5c5856 : 0x766e66,
    roughness: 0.88,
    metalness: 0.12,
  })
  const hlodBeaconMat = lit(bp.tier === 0 ? 0x3cf4ff : 0xff3b28, 2.8)
  const ownedGeos: T.BufferGeometry[] = []
  const ownedMats: T.Material[] = [hlodHullMat, hlodBeaconMat]

  const bannerMat = lit(bp.tier === 0 ? 0x3cf4ff : 0xe63b28, 1.9)
  const beaconMat = lit(bp.tier === 0 ? 0x3cf296 : 0xff3824, 2.5)
  const floodMat = lit(bp.tier === 0 ? 0x98f8ff : 0xffe2b0, 1.9)
  ownedMats.push(bannerMat, beaconMat, floodMat)

  const slabGroup = group(cellRoot, cx, cy, cz)
  slabGroup.rotation.y = yaw
  const intactRoot = group(cellRoot, cx, cy, cz)
  intactRoot.rotation.y = yaw
  const ruinsRoot = group(cellRoot, cx, cy, cz)
  ruinsRoot.rotation.y = yaw
  ruinsRoot.visible = false
  const novaRuinsRoot = group(cellRoot, cx, cy, cz)
  novaRuinsRoot.rotation.y = yaw
  novaRuinsRoot.visible = false

  const intactColliders: R.Collider[] = []
  const ruinsColliders: R.Collider[] = []
  const novaRuinsColliders: R.Collider[] = []
  const intactColliderHandles = new Set<number>()
  const carvableBoxes: CarvableBoxSpec[] = []
  const subsystems: SubsystemSpec[] = []
  const turrets: TurretSpec[] = []
  const barriers: [number, number, number, number][] = []
  const glassPanes: GlassPaneSpec[] = []
  const lamps: [number, number, number, number?][] = []
  const beacons: [number, number, number][] = []
  const props: PropSpawnSpec[] = []
  const cover: CoverObstacle[] = []
  const navObstacles: StaticBox[] = []
  const smokePoints: Vec[] = []

  const isHome = bp.template === 'fob_hq'
  const isCitadel = bp.template === 'citadel_fortress'
  const isDepot = bp.template === 'industrial_depot'
  const isRelay = bp.template === 'mesa_relay'

  const addLocalCollider = (
    targetArr: R.Collider[],
    lx: number,
    ly: number,
    lz: number,
    w: number,
    h: number,
    d: number,
    localYaw = 0,
    carvable = false,
    isIntact = false,
  ) => {
    const wp = toW(lx, ly, lz)
    const q = quatFromYaw(localYaw)
    const desc = R.ColliderDesc.cuboid(w * 0.5, h * 0.5, d * 0.5)
      .setTranslation(wp.x, wp.y, wp.z)
      .setRotation(q)
    const col = world.createCollider(desc)
    targetArr.push(col)
    if (isIntact) intactColliderHandles.add(col.handle)
    if (carvable) {
      carvableBoxes.push({
        collider: col,
        x: wp.x,
        y: wp.y,
        z: wp.z,
        w,
        h,
        d,
        yaw: yaw + localYaw,
        isBase: !isHome,
        streamZoneId: bp.id,
      })
    }
    return col
  }

  const addWall = (
    st: T.Group,
    mat: Paint,
    lx: number,
    ly: number,
    lz: number,
    w: number,
    h: number,
    d: number,
    navBlock = true,
    localYaw = 0,
    navMinY = 0,
  ) => {
    const b = box(st, mat, lx, ly, lz, w, h, d)
    if (localYaw) b.rotation.y = localYaw
    addLocalCollider(intactColliders, lx, ly, lz, w, h, d, localYaw, true, true)
    if (navBlock) {
      const wp = toW(lx, 0, lz)
      navObstacles.push({
        x: wp.x,
        z: wp.z,
        halfW: w * 0.5 + 0.12,
        halfD: d * 0.5 + 0.12,
        yaw: yaw + localYaw,
        height: h,
        minY: cy + navMinY,
      })
    }
  }

  const addContainer = (
    st: T.Group,
    lx: number,
    ly: number,
    lz: number,
    rot90: boolean,
    mat: Paint,
    addCover = true,
  ) => {
    const w = rot90 ? 2.8 : 6.4
    const d = rot90 ? 6.4 : 2.8
    box(st, mat, lx, ly + 1.4, lz, w, 2.8, d)
    box(st, steel, lx, ly + 2.84, lz, w + 0.08, 0.08, d + 0.08)
    addLocalCollider(intactColliders, lx, ly + 1.4, lz, w, 2.8, d, 0, true, true)
    const cBox = carvableBoxes[carvableBoxes.length - 1]
    cBox.structureMaterial = 'metal'
    cBox.collapsePad = 0.12
    const wp = toW(lx, ly, lz)
    navObstacles.push({ x: wp.x, z: wp.z, halfW: w * 0.5 + 0.15, halfD: d * 0.5 + 0.15, yaw, height: 2.85, minY: cy + ly })
    if (addCover) {
      cover.push({ id: coverIdRef.next++, x: wp.x, z: wp.z, halfW: w * 0.5, halfD: d * 0.5, yaw, low: false, y: cy + ly })
    }
  }

  const addBarrierAt = (lx: number, lz: number, localYaw = 0) => {
    const wp = toW(lx, 0, lz)
    const wy = yaw + localYaw
    barriers.push([wp.x, wp.z, wy, cy])
    cover.push({ id: coverIdRef.next++, x: wp.x, z: wp.z, halfW: 1.78, halfD: 0.36, yaw: wy, low: true, y: cy })
    navObstacles.push({ x: wp.x, z: wp.z, halfW: 1.82, halfD: 0.42, yaw: wy, height: 1.12, minY: cy })
  }

  const addPropAt = (lx: number, lz: number, barrel: 0 | 1 = 0, ly = 0) => {
    const wp = toW(lx, ly, lz)
    props.push([wp.x, wp.z, cy + ly, barrel])
  }

  const addFlagMast = (st: T.Group, lx: number, lz: number, height: number): T.Mesh => {
    box(st, darkConcrete, lx, 0.5, lz, 2.2, 1.0, 2.2)
    cylinder(st, galv, lx, height * 0.5 + 0.5, lz, 0.14, height, 8)
    addLocalCollider(intactColliders, lx, 1.0, lz, 2.2, 2.0, 2.2, 0, true, true)
    const wp = toW(lx, 0, lz)
    navObstacles.push({ x: wp.x, z: wp.z, halfW: 1.2, halfD: 1.2, yaw, height: 2.2, minY: cy })
    const flag = box(intactRoot, bannerMat, lx + 1.55, height - 0.6, lz, 2.9, 1.45, 0.08)
    flag.castShadow = false
    const beacon = box(intactRoot, beaconMat, lx, height + 0.75, lz, 0.48, 0.48, 0.48)
    beacon.castShadow = false
    const mastW = toW(lx, height * 0.5 + 0.8, lz)
    carvableBoxes.push({
      x: mastW.x,
      y: mastW.y,
      z: mastW.z,
      w: 1.2,
      h: height,
      d: 1.2,
      yaw,
      isBase: !isHome,
      visualOnly: true,
      structureMaterial: 'metal',
      attachedObjects: [flag, beacon],
      streamZoneId: bp.id,
    })
    return flag
  }

  // Shared helper to construct the HLOD silhouette matching template scale
  const buildHlodSilhouette = (fw: number, fd: number, wallH: number, towerH: number) => {
    const hGroup = group(hlodRoot)
    box(hGroup, hlodHullMat, 0, wallH * 0.5, -fd * 0.5, fw, wallH, 1.8)
    box(hGroup, hlodHullMat, 0, wallH * 0.5, fd * 0.5, fw * 0.65, wallH, 1.8)
    box(hGroup, hlodHullMat, -fw * 0.5, wallH * 0.5, 0, 1.8, wallH, fd)
    box(hGroup, hlodHullMat, fw * 0.5, wallH * 0.5, 0, 1.8, wallH, fd)
    box(hGroup, hlodHullMat, 0, towerH * 0.45, -fd * 0.15, fw * 0.34, towerH * 0.9, fd * 0.3)
    if (isCitadel) {
      box(hGroup, hlodHullMat, -fw * 0.45, towerH * 0.55, fd * 0.42, 4.4, towerH * 1.1, 4.4)
      box(hGroup, hlodHullMat, fw * 0.45, towerH * 0.55, fd * 0.42, 4.4, towerH * 1.1, 4.4)
    }
    cylinder(hGroup, galv, 0, towerH + 7, 0, 0.24, 14, 6)
    bake(hGroup)
    hGroup.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = false
        o.receiveShadow = false
        o.userData.noCarve = true
      }
    })
    freezeStatic(hGroup)
    const spireBeacon = box(hlodRoot, hlodBeaconMat, 0, towerH + 14.4, 0, 1.3, 1.3, 1.3)
    spireBeacon.castShadow = false
    spireBeacon.userData.noCarve = true
  }

  // Build generic JDAM shattered ruins & Nova sculpted obsidian crater bowl for any non-FOB base
  const buildRuinsAndNova = (fw: number, fd: number, novaRadius: number, novaDepth: number) => {
    const rand = random(bp.id.split('').reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7919))
    const rVis = group(ruinsRoot)
    // Shattered perimeter rubble slabs
    const wallStumps: [number, number, number, number, number, number][] = [
      [-fw * 0.32, 0.95, fd * 0.48, fw * 0.3, 1.9, 1.0],
      [fw * 0.32, 0.85, fd * 0.48, fw * 0.28, 1.7, 1.0],
      [-fw * 0.48, 1.05, 0, 1.0, 2.1, fd * 0.54],
      [fw * 0.48, 1.0, 0, 1.0, 2.0, fd * 0.52],
      [0, 1.15, -fd * 0.48, fw * 0.55, 2.3, 1.05],
    ]
    for (const [rx, ry, rz, rw, rh, rd] of wallStumps) {
      box(rVis, rubbleDark, rx, ry, rz, rw, rh, rd)
      addLocalCollider(ruinsColliders, rx, ry, rz, rw, rh, rd, 0, false, false)
    }
    for (let i = 0; i < 18; i++) {
      const rx = (rand() - 0.5) * fw * 0.72
      const rz = (rand() - 0.5) * fd * 0.72
      const rw = 1.4 + rand() * 2.2
      const rh = 0.55 + rand() * 1.1
      const rd = 1.2 + rand() * 1.8
      const b = box(rVis, i % 3 === 0 ? charredMat : rubbleDark, rx, rh * 0.42, rz, rw, rh, rd)
      b.rotation.set((rand() - 0.5) * 0.3, rand() * 3.14, (rand() - 0.5) * 0.3)
      if (i % 2 === 0) {
        cylinder(rVis, rebarMat, rx, rh + 0.35, rz, 0.04, 1.3, 6).rotation.set(0.3, rand() * 3, 0.4)
      }
    }
    bake(rVis)
    rVis.traverse((o) => {
      if (o instanceof T.Mesh) o.userData.noCarve = true
    })
    freezeStatic(rVis)

    // Nova obsidian sculpted bowl below padY
    const { mat: novaMat, heatUniform: novaHeatUniform } = createNovaMegaCraterMaterial(
      cx,
      cz,
      novaRadius,
      novaDepth,
      cy,
    )
    novaHeatUniform.value = 0
    ownedMats.push(novaMat)
    const rings = 20
    const segs = 64
    const verts: number[] = []
    const uvs: number[] = []
    const idx: number[] = []
    verts.push(0, -novaDepth, 0)
    uvs.push(0.5, 0.5)
    const lipExt = 3.2
    for (let r = 1; r <= rings; r++) {
      // Exact world-meter rim collar so ALL base tiers (17.5m..38m) arch cleanly over the 1.33m terrain cutout grid!
      const rad =
        r <= rings - 5
          ? (r / (rings - 5)) * novaRadius
          : novaRadius + ((r - (rings - 5)) / 5) * lipExt
      const bowlY =
        rad <= novaRadius
          ? -novaDepth * Math.cos((rad / novaRadius) * Math.PI * 0.5) + (rad / novaRadius) * 0.06
          : 0.06 - Math.pow((rad - novaRadius) / lipExt, 2.2) * 0.14
      for (let s = 0; s < segs; s++) {
        const a = (s / segs) * Math.PI * 2
        const px = Math.cos(a) * rad
        const pz = Math.sin(a) * rad
        verts.push(px, bowlY, pz)
        uvs.push(0.5 + (px / (novaRadius * 2.4)), 0.5 + (pz / (novaRadius * 2.4)))
      }
    }
    for (let s = 0; s < segs; s++) {
      const next = (s + 1) % segs
      idx.push(0, 1 + next, 1 + s)
    }
    for (let r = 1; r < rings; r++) {
      const rowA = 1 + (r - 1) * segs
      const rowB = 1 + r * segs
      for (let s = 0; s < segs; s++) {
        const next = (s + 1) % segs
        idx.push(rowA + s, rowA + next, rowB + s, rowA + next, rowB + next, rowB + s)
      }
    }
    const nGeo = new T.BufferGeometry()
    nGeo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    nGeo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    nGeo.setIndex(idx)
    nGeo.computeVertexNormals()
    ownedGeos.push(nGeo)
    const nMesh = new T.Mesh(nGeo, novaMat)
    nMesh.receiveShadow = true
    nMesh.castShadow = false
    nMesh.userData.noCarve = true
    novaRuinsRoot.add(nMesh)

    // World-space vertices for the Nova trimesh collider
    const wVerts = new Float32Array(verts.length)
    for (let i = 0; i < verts.length; i += 3) {
      const wp = toW(verts[i], verts[i + 1], verts[i + 2])
      wVerts[i] = wp.x
      wVerts[i + 1] = wp.y
      wVerts[i + 2] = wp.z
    }
    const nCol = world.createCollider(R.ColliderDesc.trimesh(wVerts, new Uint32Array(idx)))
    novaRuinsColliders.push(nCol)

    for (const c of ruinsColliders) {
      c.setCollisionGroups(0)
      c.setSolverGroups(0)
      c.setEnabled(false)
    }
    for (const c of novaRuinsColliders) {
      c.setCollisionGroups(0)
      c.setSolverGroups(0)
      c.setEnabled(false)
    }

    // Smoke plumes for cratered/ruined bases
    smokePoints.push(toW(0, 0.4, 0), toW(-fw * 0.22, 0.5, fd * 0.18), toW(fw * 0.22, 0.5, -fd * 0.16))
    return novaHeatUniform
  }

  // --------------------------------------------------------------------------
  // BUILD BY TEMPLATE
  // --------------------------------------------------------------------------
  const st = group(intactRoot)
  let flagBanner: T.Mesh | undefined
  let novaHoleRadius = 0
  let novaDepth = 0
  let novaHeatUniform = { value: 0 }
  let resupplyLocal = new V(-12, 0, 12)
  let returnLocal: Vec | undefined
  let fastTravelLocal = new V(0, 0.93, 24)
  let coreLocal = new V(0, 0, -2)
  let elevationOverride: ((wx: number, wz: number) => number | null) | undefined
  const initialBots: BotSpawnSpec[] = []
  const reserveBots: BotSpawnSpec[] = []
  const friendlyGarrison: BotSpawnSpec[] = []
  const qrfLzPoints: Vec[] = []
  const subsystemIds: { aa?: string; comms?: string; power?: string; core: string } = { core: `${bp.id}_core` }

  const pushBot = (arr: BotSpawnSpec[], lx: number, lz: number, role: BotSpawnSpec['role'], ly = 0, localYaw = 0) => {
    const wp = toW(lx, ly, lz)
    arr.push({
      x: wp.x,
      y: wp.y,
      z: wp.z,
      role,
      postYaw: yaw + localYaw,
      baseId: bp.id,
      zone: isCitadel ? 'citadel' : isDepot ? 'depot' : isRelay ? 'relay' : 'outpost',
    })
  }

  if (isHome) {
    // AEGIS HOME FOB HQ
    buildHlodSilhouette(52, 28, 3.6, 8)
    box(slabGroup, floorSlab, 0, 0.02, 0, 56, 0.06, 30).castShadow = false
    bake(slabGroup)
    freezeStatic(slabGroup)

    // North defensive parapet with wide central road exit + forward highway staging barricades
    addWall(st, concrete, -18, 0.85, -14.5, 18, 1.7, 0.8)
    addWall(st, concrete, 18, 0.85, -14.5, 18, 1.7, 0.8)
    addBarrierAt(-5.8, -27.5, 0.16)
    addBarrierAt(5.8, -27.5, -0.16)
    addWall(st, darkConcrete, -27.5, 1.9, 0, 1.0, 3.8, 30)
    addWall(st, darkConcrete, 27.5, 1.9, 0, 1.0, 3.8, 30)
    addWall(st, darkConcrete, 0, 1.9, 14.5, 56, 3.8, 1.0)
    // Aegis Ops Command Shelter (rear center)
    addWall(st, darkConcrete, 0, 2.2, 8.5, 18, 4.4, 7.5)
    box(st, cyanArmor, 0, 4.55, 8.5, 18.8, 0.35, 8.2)
    box(st, cyanGlow, 0, 4.2, 4.7, 14.0, 0.22, 0.14)
    label(st, 'AEGIS  HOME  FOB', '#7ef4ff', 0, 3.4, 4.68, 11.4, 0.92)
    // Helipad ring on West apron
    cylinder(st, darkConcrete, -17, 0.05, 0, 6.2, 0.06, 20)
    box(st, yellow, -17, 0.09, 0, 0.55, 0.03, 4.6)
    box(st, yellow, -14.8, 0.09, 0, 0.55, 0.03, 4.6)
    box(st, yellow, -19.2, 0.09, 0, 0.55, 0.03, 4.6)
    addContainer(st, 17, 0, -5, false, grey)
    addContainer(st, -17, 0, -9, false, cyanArmor)
    flagBanner = addFlagMast(st, 22, -10, 10.5)
    subsystems.push({
      id: `${bp.id}_harvester`,
      baseId: bp.id,
      kind: 'harvester',
      label: `${bp.shortName} OMNI HARVESTER`,
      shortLabel: 'OMNI',
      pos: toW(19, 0, 7),
      yaw,
      maxHp: 210,
      initialOwner: 'friendly',
      omRate: 4,
      selfRepairSec: 40,
      salvageOm: 0,
    })
    resupplyLocal = new V(-11, 0, 1.5)
    returnLocal = new V(11, 0, 1.5)
    fastTravelLocal = new V(0, 0.93, -3.5)
  } else if (bp.template === 'outpost') {
    // TIER 1 — OUTPOST (44m × 38m)
    buildHlodSilhouette(44, 38, 3.6, 8)
    box(slabGroup, floorSlab, 0, 0.02, 0, 44, 0.06, 38).castShadow = false
    bake(slabGroup)
    freezeStatic(slabGroup)

    // Perimeter walls with 12m South Main Gate + 10m North Exit
    addWall(st, concrete, -14, 1.8, 18.5, 16, 3.6, 0.85)
    addWall(st, concrete, 14, 1.8, 18.5, 16, 3.6, 0.85)
    addWall(st, darkConcrete, 0, 4.4, 18.5, 14.5, 1.2, 1.2, false)
    label(st, bp.name, '#ffe6b8', 0, 4.45, 19.15, 10.6, 0.82)
    addWall(st, concrete, -21.5, 1.8, 0, 0.85, 3.6, 37)
    addWall(st, concrete, 21.5, 1.8, 0, 0.85, 3.6, 37)
    addWall(st, concrete, -13.5, 1.8, -18.5, 17, 3.6, 0.85)
    addWall(st, concrete, 13.5, 1.8, -18.5, 17, 3.6, 0.85)
    // Core Command Guardhouse (center-north)
    addWall(st, darkConcrete, -6.5, 1.75, -5.5, 0.55, 3.5, 10)
    addWall(st, darkConcrete, 6.5, 1.75, -5.5, 0.55, 3.5, 10)
    addWall(st, darkConcrete, 0, 1.75, -10.5, 13.5, 3.5, 0.55)
    addWall(st, steel, 0, 3.65, -5.5, 14.2, 0.3, 10.8, false)
    const banner = box(intactRoot, bannerMat, 0, 3.45, -0.05, 8.8, 0.42, 0.1)
    banner.castShadow = false
    carvableBoxes[carvableBoxes.length - 1].structureMaterial = 'metal'
    carvableBoxes[carvableBoxes.length - 1].attachedObjects = [banner]
    addContainer(st, -13.5, 0, 8, true, grey)
    addContainer(st, 13.5, 0, 8, true, rust)
    addBarrierAt(-5.5, 12.5, 0.14)
    addBarrierAt(5.5, 12.5, -0.14)
    addPropAt(-8.5, 7, 1)
    addPropAt(8.5, 7, 1)
    addPropAt(12, -8, 0)
    flagBanner = addFlagMast(st, 15.5, -12, 10.5)

    coreLocal = new V(0, 0, -5.5)
    resupplyLocal = new V(-11, 0, 13)
    fastTravelLocal = new V(0, 0.93, 24)
    novaHoleRadius = 17.5
    novaDepth = 3.2
    novaHeatUniform = buildRuinsAndNova(44, 38, novaHoleRadius, novaDepth)

    const commsW = toW(-14, 0, -10)
    const coreW = toW(coreLocal.x, 0, coreLocal.z)
    subsystemIds.comms = `${bp.id}_comms`
    subsystems.push(
      { id: `${bp.id}_comms`, baseId: bp.id, kind: 'comms', label: `${bp.shortName} COMMS RELAY`, shortLabel: 'COMMS', pos: commsW, yaw, maxHp: 155 },
      {
        id: `${bp.id}_harvester`,
        baseId: bp.id,
        kind: 'harvester',
        label: `${bp.shortName} OMNI HARVESTER`,
        shortLabel: 'OMNI',
        pos: toW(14, 0, -1.5),
        yaw,
        maxHp: 185,
        omRate: 8,
        selfRepairSec: 48,
        salvageOm: 65,
      },
      { id: `${bp.id}_core`, baseId: bp.id, kind: 'core', label: `${bp.name} CORE`, shortLabel: bp.shortName, pos: coreW, yaw, maxHp: 230 },
    )
    qrfLzPoints.push(toW(-18, 0, -24), toW(18, 0, -24), toW(0, 0, 26))
    pushBot(initialBots, -5.5, 10.5, 'rifleman')
    pushBot(initialBots, 5.5, 10.5, 'rifleman')
    pushBot(initialBots, -9.5, 13.5, 'recon')
    pushBot(initialBots, 9.5, 13.5, 'marksman')
    pushBot(initialBots, -9.5, 1.5, 'heavy')
    pushBot(initialBots, 8.5, 1.5, 'grenadier')
    pushBot(initialBots, 0, 3.5, 'medic')
    pushBot(reserveBots, -5.5, -14.0, 'heavy')
    pushBot(reserveBots, 5.5, -14.0, 'heavy')
    pushBot(reserveBots, 0, -14.8, 'medic')
    pushBot(reserveBots, -11.5, -14.2, 'rifleman')
    pushBot(reserveBots, 11.5, -14.2, 'grenadier')
    pushBot(friendlyGarrison, -6, 11, 'rifleman', 0, Math.PI)
    pushBot(friendlyGarrison, 6, 11, 'heavy', 0, Math.PI)
    pushBot(friendlyGarrison, 0, 4, 'medic', 0, Math.PI)
    pushBot(friendlyGarrison, -9, 2, 'marksman', 0, Math.PI)
    pushBot(friendlyGarrison, 9, 2, 'grenadier', 0, Math.PI)
  } else if (bp.template === 'mesa_relay') {
    // TIER 2A — MESA RELAY / AIRFIELD (56m × 52m) with AA + Comms + 3 Turrets
    buildHlodSilhouette(56, 52, 4.0, 11)
    box(slabGroup, floorSlab, 0, 0.02, 0, 56, 0.06, 52).castShadow = false
    bake(slabGroup)
    freezeStatic(slabGroup)

    addWall(st, concrete, -18, 2.0, 25.5, 20, 4.0, 0.9)
    addWall(st, concrete, 18, 2.0, 25.5, 20, 4.0, 0.9)
    addWall(st, darkConcrete, 0, 5.0, 25.5, 18, 1.4, 1.3, false)
    label(st, bp.name, '#ffe6b8', 0, 5.05, 26.2, 12.2, 0.88)
    addWall(st, concrete, -27.5, 2.0, -12, 0.9, 4.0, 27)
    addWall(st, concrete, -27.5, 2.0, 16, 0.9, 4.0, 19)
    addWall(st, concrete, 27.5, 2.0, 0, 0.9, 4.0, 51)
    addWall(st, concrete, 0, 2.0, -25.5, 56, 4.0, 0.9)
    // Central Relay Command Bunker
    addWall(st, darkConcrete, -9, 1.9, -4, 0.6, 3.8, 14)
    addWall(st, darkConcrete, 9, 1.9, -4, 0.6, 3.8, 14)
    addWall(st, darkConcrete, 0, 1.9, -11, 18.6, 3.8, 0.6)
    addWall(st, steel, 0, 3.95, -4, 19.4, 0.32, 15, false)
    const banner = box(intactRoot, bannerMat, 0, 3.7, 3.55, 11.5, 0.44, 0.1)
    banner.castShadow = false
    carvableBoxes[carvableBoxes.length - 1].structureMaterial = 'metal'
    carvableBoxes[carvableBoxes.length - 1].attachedObjects = [banner]
    addContainer(st, -17, 0, 10, true, olive)
    addContainer(st, 17, 0, 10, true, grey)
    addContainer(st, 16, 0, -12, false, rust)
    addBarrierAt(-7, 17, 0.16)
    addBarrierAt(7, 17, -0.16)
    addBarrierAt(0, 9, 0)
    addPropAt(-12, 13, 1)
    addPropAt(12, 13, 1)
    addPropAt(-14, -14, 1)
    flagBanner = addFlagMast(st, 20, -18, 12.5)

    coreLocal = new V(0, 0, -4)
    resupplyLocal = new V(-14, 0, 18)
    fastTravelLocal = new V(0, 0.93, 30)
    novaHoleRadius = 21.5
    novaDepth = 3.6
    novaHeatUniform = buildRuinsAndNova(56, 52, novaHoleRadius, novaDepth)

    subsystemIds.aa = `${bp.id}_aa`
    subsystemIds.comms = `${bp.id}_comms`
    subsystems.push(
      {
        id: `${bp.id}_aa`,
        baseId: bp.id,
        kind: 'aa_radar',
        label: `${bp.shortName} AA RADAR`,
        shortLabel: 'AA',
        pos: toW(-18, 0, -16),
        yaw: yaw + 0.4,
        maxHp: 195,
        aaRadius: 74,
        aaCenter: new V(cx, cy, cz),
      },
      { id: `${bp.id}_comms`, baseId: bp.id, kind: 'comms', label: `${bp.shortName} COMMS ARRAY`, shortLabel: 'COMMS', pos: toW(18, 0, -16), yaw: yaw - 0.4, maxHp: 180 },
      {
        id: `${bp.id}_harvester`,
        baseId: bp.id,
        kind: 'harvester',
        label: `${bp.shortName} OMNI HARVESTER`,
        shortLabel: 'OMNI',
        pos: toW(-18, 0, -2),
        yaw: yaw + Math.PI * 0.5,
        maxHp: 215,
        omRate: 12,
        selfRepairSec: 52,
        salvageOm: 95,
      },
      { id: `${bp.id}_core`, baseId: bp.id, kind: 'core', label: `${bp.name} CORE`, shortLabel: bp.shortName, pos: toW(coreLocal.x, 0, coreLocal.z), yaw, maxHp: 260 },
    )
    qrfLzPoints.push(toW(-20, 0, -30), toW(20, 0, -30), toW(0, 0, 32))
    pushBot(initialBots, -7, 14.5, 'rifleman')
    pushBot(initialBots, 7, 14.5, 'marksman')
    pushBot(initialBots, -13, 19, 'heavy')
    pushBot(initialBots, 13, 19, 'rifleman')
    pushBot(initialBots, -13, 4, 'recon')
    pushBot(initialBots, 13, 4, 'grenadier')
    pushBot(initialBots, -14, -8, 'heavy')
    pushBot(initialBots, 14, -8, 'marksman')
    pushBot(initialBots, 0, 6.2, 'medic')
    pushBot(reserveBots, -10, -19, 'heavy')
    pushBot(reserveBots, 10, -19, 'heavy')
    pushBot(reserveBots, -5, -17, 'grenadier')
    pushBot(reserveBots, 5, -17, 'marksman')
    pushBot(reserveBots, 0, -20, 'medic')
    pushBot(reserveBots, 0, -15, 'rifleman')
    pushBot(friendlyGarrison, -9, 16, 'rifleman', 0, Math.PI)
    pushBot(friendlyGarrison, 9, 16, 'marksman', 0, Math.PI)
    pushBot(friendlyGarrison, -7, 5, 'heavy', 0, Math.PI)
    pushBot(friendlyGarrison, 7, 5, 'medic', 0, Math.PI)
    pushBot(friendlyGarrison, -13, 19, 'heavy', 0, Math.PI)
    pushBot(friendlyGarrison, 13, 19, 'grenadier', 0, Math.PI)
  } else if (bp.template === 'industrial_depot') {
    // TIER 2B — INDUSTRIAL REFINERY / QUARRY (60m × 56m) with Fuel Silos, Weak Breach Wall & Power
    buildHlodSilhouette(60, 56, 4.0, 10.5)
    box(slabGroup, floorSlab, 0, 0.02, 0, 60, 0.06, 56).castShadow = false
    bake(slabGroup)
    freezeStatic(slabGroup)

    addWall(st, concrete, -19.5, 2.0, 27.5, 21, 4.0, 0.9)
    addWall(st, concrete, 19.5, 2.0, 27.5, 21, 4.0, 0.9)
    addWall(st, darkConcrete, 0, 5.0, 27.5, 20, 1.4, 1.3, false)
    label(st, bp.name, '#ffe6b8', 0, 5.05, 28.2, 12.6, 0.9)
    addWall(st, concrete, -29.5, 2.0, 0, 0.9, 4.0, 55)
    // East Wall with Marked Weak Breach Wall!
    addWall(st, concrete, 29.5, 2.0, 15, 0.9, 4.0, 25)
    addWall(st, concrete, 29.5, 2.0, -17, 0.9, 4.0, 22)
    addWall(st, cement, 29.5, 1.85, -2, 0.52, 3.7, 9.5)
    decal(st, stripes, 29.82, 0.65, -2, 8.8, 0.28).rotation.y = Math.PI / 2
    const bLbl = label(st, 'BREACH  WALL', '#ffae54', 29.85, 2.15, -2, 5.2, 0.56)
    bLbl.rotation.y = Math.PI / 2
    addWall(st, concrete, 0, 2.0, -27.5, 60, 4.0, 0.9)

    // Giant Industrial Fuel Silos on West Yard
    for (const sz of [-12, -2, 8]) {
      cylinder(st, galv, -18, 3.2, sz, 3.2, 6.4, 14)
      cylinder(st, crimson, -18, 5.5, sz, 3.26, 0.55, 14)
      addLocalCollider(intactColliders, -18, 3.2, sz, 6.2, 6.4, 6.2, 0, true, true)
      const wp = toW(-18, 0, sz)
      navObstacles.push({ x: wp.x, z: wp.z, halfW: 3.3, halfD: 3.3, yaw, height: 6.4, minY: cy })
      cover.push({ id: coverIdRef.next++, x: wp.x, z: wp.z, halfW: 3.2, halfD: 3.2, yaw, low: false, y: cy })
    }
    // Central Logistics Command Hall
    addWall(st, darkConcrete, -8, 1.9, -4, 0.6, 3.8, 14)
    addWall(st, darkConcrete, 8, 1.9, -4, 0.6, 3.8, 14)
    addWall(st, darkConcrete, 0, 1.9, -11, 16.6, 3.8, 0.6)
    addWall(st, steel, 0, 3.95, -4, 17.4, 0.32, 15, false)
    const banner = box(intactRoot, bannerMat, 0, 3.7, 3.55, 10.6, 0.44, 0.1)
    banner.castShadow = false
    carvableBoxes[carvableBoxes.length - 1].structureMaterial = 'metal'
    carvableBoxes[carvableBoxes.length - 1].attachedObjects = [banner]

    addContainer(st, 16, 0, 12, false, rust)
    addContainer(st, 17, 0, -14, true, grey)
    addBarrierAt(-7.5, 18, 0.14)
    addBarrierAt(7.5, 18, -0.14)
    addPropAt(-12, 10, 1)
    addPropAt(-12, -8, 1)
    addPropAt(12, 6, 1)
    addPropAt(12, -6, 1)
    addPropAt(20, -2, 1)
    flagBanner = addFlagMast(st, 22, -20, 12.5)

    coreLocal = new V(0, 0, -4)
    resupplyLocal = new V(-14, 0, 20)
    fastTravelLocal = new V(0, 0.93, 32)
    novaHoleRadius = 22.5
    novaDepth = 3.8
    novaHeatUniform = buildRuinsAndNova(60, 56, novaHoleRadius, novaDepth)

    subsystemIds.power = `${bp.id}_power`
    subsystemIds.comms = `${bp.id}_comms`
    subsystems.push(
      { id: `${bp.id}_power`, baseId: bp.id, kind: 'power', label: `${bp.shortName} CLONE-FAB`, shortLabel: 'CLONE-FAB', pos: toW(18, 0, -20), yaw: yaw - Math.PI * 0.5, maxHp: 205, powerGroup: bp.id },
      { id: `${bp.id}_comms`, baseId: bp.id, kind: 'comms', label: `${bp.shortName} COMMS`, shortLabel: 'COMMS', pos: toW(-18, 0, -20), yaw: yaw + 0.5, maxHp: 180 },
      {
        id: `${bp.id}_harvester`,
        baseId: bp.id,
        kind: 'harvester',
        label: `${bp.shortName} OMNI HARVESTER`,
        shortLabel: 'OMNI',
        pos: toW(16.5, 0, 3.5),
        yaw: yaw - Math.PI * 0.5,
        maxHp: 230,
        omRate: bp.perkId === 'nanite_foundry' ? 16 : 12,
        selfRepairSec: bp.perkId === 'nanite_foundry' ? 38 : 52,
        salvageOm: 105,
      },
      { id: `${bp.id}_core`, baseId: bp.id, kind: 'core', label: `${bp.name} CORE`, shortLabel: bp.shortName, pos: toW(coreLocal.x, 0, coreLocal.z), yaw, maxHp: 265 },
    )
    qrfLzPoints.push(toW(-22, 0, -32), toW(22, 0, -32), toW(0, 0, 34))
    pushBot(initialBots, -8.5, 15.5, 'rifleman')
    pushBot(initialBots, 8.5, 15.5, 'heavy')
    pushBot(initialBots, -13, 21, 'heavy')
    pushBot(initialBots, 13, 21, 'marksman')
    pushBot(initialBots, 13, -3, 'grenadier')
    pushBot(initialBots, 22, -2, 'rifleman')
    pushBot(initialBots, -10, -10, 'recon')
    pushBot(initialBots, 11, -10, 'heavy')
    pushBot(initialBots, 0, 5, 'medic')
    pushBot(reserveBots, -11, -18, 'heavy')
    pushBot(reserveBots, 11, -18, 'heavy')
    pushBot(reserveBots, 0, -19, 'grenadier')
    pushBot(reserveBots, 8, -14, 'rifleman')
    pushBot(reserveBots, -8, -14, 'marksman')
    pushBot(reserveBots, 0, -15, 'medic')
    pushBot(reserveBots, 14, -8, 'recon')
    pushBot(friendlyGarrison, -9, 16, 'heavy', 0, Math.PI)
    pushBot(friendlyGarrison, 9, 16, 'rifleman', 0, Math.PI)
    pushBot(friendlyGarrison, -7, 5, 'grenadier', 0, Math.PI)
    pushBot(friendlyGarrison, 7, 5, 'medic', 0, Math.PI)
    pushBot(friendlyGarrison, -13, 21, 'marksman', 0, Math.PI)
    pushBot(friendlyGarrison, 13, 21, 'heavy', 0, Math.PI)
  } else {
    // TIER 3 — CITADEL FORTRESS (84m × 72m) with Twin Watchtowers, 2-Level Command Citadel, Breach Wall, AA+Comms+Power & 5 Heavy Turrets!
    buildHlodSilhouette(84, 72, 4.4, 14)
    box(slabGroup, floorSlab, 0, 0.02, 0, 84, 0.06, 72).castShadow = false
    box(slabGroup, darkConcrete, 0, 0.05, -14, 36, 0.05, 30).castShadow = false
    bake(slabGroup)
    freezeStatic(slabGroup)

    // South Fortress Wall + 14m Main Gate + Twin Corner Watchtowers
    addWall(st, concrete, -24.5, 2.1, 35.5, 35, 4.2, 0.95)
    addWall(st, concrete, 24.5, 2.1, 35.5, 35, 4.2, 0.95)
    addWall(st, darkConcrete, 0, 5.5, 35.5, 17.6, 2.0, 1.5, false)
    label(st, bp.name, '#ffe6b8', 0, 5.6, 36.3, 13.6, 1.05)
    decal(st, stripes, 0, 4.6, 36.3, 15.6, 0.3)

    for (const s of [-1, 1]) {
      addWall(st, steel, s * 7.6, 3.1, 35.5, 1.2, 6.2, 1.5)
      // Elevated Gatehouse Turret Bunkers (y = 2.2m)
      addWall(st, darkConcrete, s * 25.5, 1.1, 34.5, 4.4, 2.2, 4.2)
      box(st, steel, s * 25.5, 2.22, 34.5, 4.6, 0.08, 4.4)
      // Twin Towering Perimeter Watchtowers
      const tx = s * 39.5
      const tz = 33.5
      addWall(st, darkConcrete, tx, 4.0, tz, 4.0, 8.0, 4.0, false)
      box(st, steel, tx, 8.15, tz, 4.6, 0.28, 4.6)
      box(st, darkWall, tx, 9.45, tz, 4.0, 2.4, 4.0)
      box(st, vaultGlass, tx, 9.55, tz + 2.02, 3.0, 1.1, 0.06)
      box(st, steel, tx, 10.75, tz, 4.7, 0.26, 4.7)
      cylinder(st, galv, tx, 12.2, tz, 0.09, 2.8, 8)
      const twBeacon = box(intactRoot, beaconMat, tx, 13.7, tz, 0.48, 0.42, 0.48)
      twBeacon.castShadow = false
      const twBanner = box(intactRoot, bannerMat, tx, 8.4, tz + 2.04, 3.8, 0.48, 0.08)
      twBanner.castShadow = false
      const twFlood = box(intactRoot, floodMat, tx, 10.3, tz + 2.12, 2.4, 0.26, 0.14)
      twFlood.castShadow = false
      const twCabW = toW(tx, 10.75, tz)
      carvableBoxes.push({
        x: twCabW.x,
        y: twCabW.y,
        z: twCabW.z,
        w: 4.8,
        h: 5.7,
        d: 4.8,
        yaw,
        isBase: true,
        visualOnly: true,
        structureMaterial: 'metal',
        attachedObjects: [twBeacon, twBanner, twFlood],
        streamZoneId: bp.id,
      })
      const bW = toW(tx, 13.7, tz)
      beacons.push([bW.x, bW.y, bW.z])
      const lW = toW(s * 7.6, 5.9, 36.2)
      lamps.push([lW.x, lW.y, lW.z, 0.25])
    }

    // West Wall (Service Gate) + East Wall (Marked Breach Wall!) + North Rear Wall
    addWall(st, concrete, -41.5, 2.1, 20, 0.95, 4.2, 31)
    addWall(st, concrete, -41.5, 2.1, -18, 0.95, 4.2, 35)
    addWall(st, concrete, 41.5, 2.1, 21, 0.95, 4.2, 29)
    addWall(st, concrete, 41.5, 2.1, -17, 0.95, 4.2, 37)
    addWall(st, cement, 41.5, 1.85, 4, 0.54, 3.7, 10.0)
    decal(st, stripes, 41.82, 0.65, 4, 9.2, 0.26).rotation.y = Math.PI / 2
    const cLbl = label(st, 'BREACH  WALL', '#ffae54', 41.85, 2.15, 4, 5.4, 0.58)
    cLbl.rotation.y = Math.PI / 2
    addWall(st, concrete, 0, 2.8, -35.5, 84, 5.6, 0.95)

    // Inner Command Citadel (z in [-29, -1], x in [-18, 18]) with See-Through Glass + Upper Deck!
    addWall(st, darkConcrete, -11.5, 0.55, -1, 13, 1.1, 0.55)
    addWall(st, darkConcrete, -11.5, 3.35, -1, 13, 0.72, 0.58, false)
    addWall(st, darkConcrete, 11.5, 0.55, -1, 13, 1.1, 0.55)
    addWall(st, darkConcrete, 11.5, 3.35, -1, 13, 0.72, 0.58, false)
    addWall(st, darkConcrete, 0, 3.35, -1, 10.2, 0.76, 0.64, false)
    label(st, 'COMMAND  CITADEL', '#7ef4ff', 0, 3.36, -0.65, 6.8, 0.52)
    for (const gx of [-15.5, -11.0, -7.0, 7.0, 11.0, 15.5]) {
      const gp = toW(gx, 2.05, -1)
      glassPanes.push([gp.x, gp.y, gp.z, 3.7, 1.9, yaw, sin, 0, cos, true])
    }
    addWall(st, concrete, -18, 1.8, -4.5, 0.58, 3.6, 7)
    addWall(st, concrete, -18, 1.8, -22, 0.58, 3.6, 15)
    addWall(st, concrete, 18, 1.8, -4.5, 0.58, 3.6, 7)
    addWall(st, concrete, 18, 1.8, -22, 0.58, 3.6, 15)
    addWall(st, concrete, 0, 3.7, -29.5, 36.6, 7.4, 0.68)
    // Upper Overlook Deck (y = 3.6m, z in [-29.5, -19.5]) + Twin Exterior Ramps
    addWall(st, darkConcrete, 0, 3.42, -24.5, 36, 0.36, 10, false)
    addWall(st, darkConcrete, -10.5, 4.15, -19.7, 14, 1.1, 0.42, true, 0, 3.6)
    addWall(st, darkConcrete, 10.5, 4.15, -19.7, 14, 1.1, 0.42, true, 0, 3.6)
    addWall(st, steel, 0, 7.25, -24.5, 37, 0.35, 10.8, false)
    const citBanner = box(intactRoot, bannerMat, 0, 7.05, -19.05, 18, 0.46, 0.12)
    citBanner.castShadow = false
    carvableBoxes[carvableBoxes.length - 1].structureMaterial = 'metal'
    carvableBoxes[carvableBoxes.length - 1].attachedObjects = [citBanner]
    // Twin smooth ramps (x = +-20, rising from y=0 at z=-4 to y=3.6 at z=-20) — kept in separate noCarve group!
    const slopeAngle = Math.atan2(3.6, 16)
    const rampLen = Math.hypot(16, 3.6)
    const rampGroup = group(intactRoot)
    for (const s of [-1, 1]) {
      const rx = s * 20
      const rampVis = box(rampGroup, steel, rx, 1.8 - 0.14, -12, 4.0, 0.28, rampLen)
      rampVis.rotation.x = slopeAngle
      const wp = toW(rx, 1.8 - 0.14, -12)
      const q = new T.Quaternion().setFromEuler(new T.Euler(slopeAngle, yaw, 0, 'YXZ'))
      const col = world.createCollider(
        R.ColliderDesc.cuboid(2.0, 0.14, rampLen * 0.5).setTranslation(wp.x, wp.y, wp.z).setRotation(q),
      )
      intactColliders.push(col)
      intactColliderHandles.add(col.handle)
      addWall(st, steel, rx, 3.44, -22.5, 4.0, 0.32, 5.2, false)
    }
    bake(rampGroup)
    rampGroup.traverse((o) => {
      if (o instanceof T.Mesh) o.userData.noCarve = true
    })
    freezeStatic(rampGroup)

    // Exact upper-deck + twin-ramp elevation override in base-local coordinates!
    elevationOverride = (wx: number, wz: number) => {
      const dx = wx - cx
      const dz = wz - cz
      const lx = dx * cos - dz * sin
      const lz = dx * sin + dz * cos
      if (lx >= -18 && lx <= 18 && lz >= -29.5 && lz <= -19.5) return cy + 3.6
      if (Math.abs(lx) >= 18 && Math.abs(lx) <= 22 && lz >= -25 && lz <= -19.5) return cy + 3.6
      if (Math.abs(lx) >= 18 && Math.abs(lx) <= 22 && lz > -19.5 && lz <= -4) {
        return cy + Math.max(0, Math.min(1, (-4 - lz) / 15.5)) * 3.6
      }
      return null
    }

    addContainer(st, -24, 0, 18, true, grey)
    addContainer(st, 24, 0, 18, true, rust)
    addContainer(st, -15, 0, 9, false, olive)
    addContainer(st, 15, 0, 9, false, grey)
    addBarrierAt(-10.5, 25, 0.16)
    addBarrierAt(10.5, 25, -0.16)
    addBarrierAt(-8, 12, 0.08)
    addBarrierAt(8, 12, -0.08)
    addPropAt(-20, 24, 1)
    addPropAt(20, 24, 1)
    addPropAt(-26, 4, 1)
    addPropAt(26, 4, 1)
    addPropAt(-9, -8, 0)
    addPropAt(9, -8, 0)
    flagBanner = addFlagMast(st, 0, 18, 14.2)

    coreLocal = new V(0, 0, -14)
    resupplyLocal = new V(-14, 0, 16)
    fastTravelLocal = new V(0, 0.93, 28)
    novaHoleRadius = 27.5
    novaDepth = 4.4
    novaHeatUniform = buildRuinsAndNova(84, 72, novaHoleRadius, novaDepth)

    subsystemIds.aa = `${bp.id}_aa`
    subsystemIds.comms = `${bp.id}_comms`
    subsystemIds.power = `${bp.id}_power`
    subsystems.push(
      {
        id: `${bp.id}_aa`,
        baseId: bp.id,
        kind: 'aa_radar',
        label: `${bp.shortName} AA BATTERY`,
        shortLabel: 'AA',
        pos: toW(-31, 0, -12),
        yaw: yaw + 0.35,
        maxHp: 225,
        aaRadius: 82,
        aaCenter: new V(cx, cy, cz),
      },
      { id: `${bp.id}_comms`, baseId: bp.id, kind: 'comms', label: `${bp.shortName} COMMAND COMMS`, shortLabel: 'COMMS', pos: toW(31, 0, -12), yaw: yaw - 0.35, maxHp: 215 },
      { id: `${bp.id}_power`, baseId: bp.id, kind: 'power', label: `${bp.shortName} CLONE-FAB`, shortLabel: 'CLONE-FAB', pos: toW(31, 0, 16), yaw: yaw - Math.PI * 0.5, maxHp: 235, powerGroup: bp.id },
      {
        id: `${bp.id}_harvester`,
        baseId: bp.id,
        kind: 'harvester',
        label: `${bp.shortName} OMNI HARVESTER`,
        shortLabel: 'OMNI',
        pos: toW(-33, 0, 17),
        yaw: yaw + Math.PI * 0.5,
        maxHp: 260,
        omRate: 18,
        selfRepairSec: 56,
        salvageOm: 135,
      },
      { id: `${bp.id}_core`, baseId: bp.id, kind: 'core', label: `${bp.name} CORE`, shortLabel: bp.shortName, pos: toW(coreLocal.x, 0, coreLocal.z), yaw, maxHp: 320 },
    )
    qrfLzPoints.push(toW(-26, 0, 44), toW(26, 0, 44), toW(-28, 0, 6), toW(28, 0, 6), toW(0, 0, 22))
    pushBot(initialBots, -10.5, 28, 'rifleman')
    pushBot(initialBots, 10.5, 28, 'rifleman')
    pushBot(initialBots, -20, 29, 'heavy')
    pushBot(initialBots, 20, 29, 'heavy')
    pushBot(initialBots, -14, 15, 'heavy')
    pushBot(initialBots, 14, 15, 'grenadier')
    pushBot(initialBots, -29, 5, 'recon')
    pushBot(initialBots, 29, 5, 'grenadier')
    pushBot(initialBots, 0, 7, 'medic')
    pushBot(initialBots, -8, -23, 'marksman', 3.6)
    pushBot(initialBots, 0, -23, 'marksman', 3.6)
    pushBot(initialBots, 8, -23, 'rifleman', 3.6)
    pushBot(reserveBots, -10, -10, 'heavy')
    pushBot(reserveBots, 10, -10, 'heavy')
    pushBot(reserveBots, -10, -16, 'medic')
    pushBot(reserveBots, 10, -16, 'grenadier')
    pushBot(reserveBots, -12, -24, 'marksman', 3.6)
    pushBot(reserveBots, 12, -24, 'rifleman', 3.6)
    pushBot(reserveBots, 0, -25, 'heavy', 3.6)
    pushBot(reserveBots, -24, -18, 'recon')
    pushBot(reserveBots, 24, -18, 'grenadier')
    pushBot(reserveBots, 0, -6, 'heavy')
    pushBot(friendlyGarrison, -10, 22, 'heavy', 0, Math.PI)
    pushBot(friendlyGarrison, 10, 22, 'heavy', 0, Math.PI)
    pushBot(friendlyGarrison, -8, 10, 'rifleman', 0, Math.PI)
    pushBot(friendlyGarrison, 8, 10, 'grenadier', 0, Math.PI)
    pushBot(friendlyGarrison, 0, 4, 'medic', 0, Math.PI)
    pushBot(friendlyGarrison, -8, -23, 'marksman', 3.6, Math.PI)
    pushBot(friendlyGarrison, 8, -23, 'marksman', 3.6, Math.PI)
    pushBot(friendlyGarrison, 0, 16, 'rifleman', 0, Math.PI)
  }

  bake(st)
  freezeStatic(st)
  // Mark base concrete apron slabs floor-carvable so open-world terrain craters cut cleanly through them!
  slabGroup.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.carveFloorOnly = true
  })

  // Resupply & Dispatch Field Consoles
  const resupplyPos = toW(resupplyLocal.x, 0, resupplyLocal.z)
  const resupplyConsole = buildFieldConsole(
    cellRoot,
    resupplyPos.x,
    resupplyPos.y,
    resupplyPos.z,
    yaw + (isHome ? 0 : Math.PI),
    isHome ? 'AEGIS ARMORY' : `${bp.shortName} FOB`,
    'RESUPPLY · REPAIR',
    '#4cf4ff',
    0x4cf4ff,
  )
  const resupplyCollider = world.createCollider(
    R.ColliderDesc.cuboid(0.5, 0.85, 0.4).setTranslation(resupplyPos.x, resupplyPos.y + 0.85, resupplyPos.z),
  )
  if (!isHome) {
    resupplyConsole.root.visible = false
    resupplyCollider.setCollisionGroups(0)
    resupplyCollider.setSolverGroups(0)
    resupplyCollider.setEnabled(false)
  }

  let returnConsole: ReturnType<typeof buildFieldConsole> | undefined
  let returnCollider: R.Collider | undefined
  let returnPos: Vec | undefined
  if (returnLocal) {
    returnPos = toW(returnLocal.x, 0, returnLocal.z)
    returnConsole = buildFieldConsole(
      cellRoot,
      returnPos.x,
      returnPos.y,
      returnPos.z,
      yaw,
      'SECTOR DISPATCH',
      'CHANGE LEVEL',
      '#f4c842',
      0xf4c842,
    )
    returnCollider = world.createCollider(
      R.ColliderDesc.cuboid(0.5, 0.85, 0.4).setTranslation(returnPos.x, returnPos.y + 0.85, returnPos.z),
    )
  }

  // Add subsystem footprints to local nav obstacles
  for (const s of subsystems) {
    navObstacles.push({
      x: s.pos.x,
      z: s.pos.z,
      halfW: s.kind === 'core' ? 1.6 : 2.3,
      halfD: s.kind === 'core' ? 1.2 : 2.0,
      yaw: s.yaw ?? 0,
      height: 3.0,
      minY: s.pos.y,
    })
  }

  // Build compact high-resolution local TacticalNav grid strictly for this base (`~112m × 112m`)!
  const navHalf = Math.max(46, bp.radius + 18)
  const localNav = new TacticalNav({
    minX: cx - navHalf,
    maxX: cx + navHalf,
    minZ: cz - navHalf,
    maxZ: cz + navHalf,
    cellSize: 1.75,
    obstacles: navObstacles,
    elevationFn: (wx, wz) => {
      if (elevationOverride) {
        const ov = elevationOverride(wx, wz)
        if (ov !== null) return ov
      }
      return sampleTerrainHeight(wx, wz)
    },
    maxRayDist: 88,
    maxExpansions: 950,
  })

  const fastTravelPos = toW(fastTravelLocal.x, fastTravelLocal.y, fastTravelLocal.z)
  const fastTravelYaw = yaw + Math.PI

  let spec: TerritoryBaseSpec | undefined
  if (!isHome) {
    const halfSpan = bp.radius + 2
    spec = {
      id: bp.id,
      name: bp.name,
      shortName: bp.shortName,
      tier: bp.tier as 1 | 2 | 3,
      perkId: mapToLegacyPerkId(bp.perkId),
      perkLabel: bp.perkLabel,
      perkSummary: bp.perkSummary,
      center: new V(cx, cy, cz),
      radius: bp.radius,
      activationRadius: bp.radius + 32,
      infiltrateBounds: {
        minX: cx - halfSpan,
        maxX: cx + halfSpan,
        minZ: cz - halfSpan,
        maxZ: cz + halfSpan,
      },
      corePos: toW(coreLocal.x, 0, coreLocal.z),
      coreId: `${bp.id}_core`,
      resupplyPos: resupplyPos.clone(),
      fastTravelPos: fastTravelPos.clone(),
      fastTravelYaw,
      captureDuration: bp.captureDuration,
      supplyValue: bp.supplyValue,
      weightPct: bp.weightPct,
      subsystemIds,
      turretIds: turrets.map((t) => t.id),
      qrfLzPoints,
      initialBots,
      reserveBots,
      friendlyGarrison,
    }
  }

  // Start dehydrated (HLOD visible, detailed cell hidden & colliders disabled) — PoiCellStreamer mounts near cells!
  slabGroup.visible = false
  intactRoot.visible = false
  hlodRoot.visible = true
  for (const c of intactColliders) {
    c.setCollisionGroups(0)
    c.setSolverGroups(0)
    c.setEnabled(false)
  }
  if (returnConsole) returnConsole.root.visible = false
  if (returnCollider) {
    returnCollider.setCollisionGroups(0)
    returnCollider.setSolverGroups(0)
    returnCollider.setEnabled(false)
  }
  if (isHome) {
    resupplyConsole.root.visible = false
    resupplyCollider.setCollisionGroups(0)
    resupplyCollider.setSolverGroups(0)
    resupplyCollider.setEnabled(false)
  }

  const footSpan = Math.max(16, bp.radius * 0.72)
  const physicsFootprintPts: Vec[] = [
    new V(cx, cy, cz),
    new V(cx - footSpan, cy, cz - footSpan),
    new V(cx + footSpan, cy, cz - footSpan),
    new V(cx - footSpan, cy, cz + footSpan),
    new V(cx + footSpan, cy, cz + footSpan),
  ]

  return {
    id: bp.id,
    blueprint: bp,
    center: new V(cx, cy, cz),
    padY: cy,
    radius: bp.radius,
    spec,
    cellRoot,
    hlodRoot,
    slabGroup,
    intactRoot,
    ruinsRoot,
    novaRuinsRoot,
    intactColliders,
    ruinsColliders,
    novaRuinsColliders,
    intactColliderHandles,
    carvableBoxes,
    subsystems,
    turrets,
    barriers,
    glassPanes,
    lamps,
    beacons,
    props,
    cover,
    navObstacles,
    localNav,
    elevationOverride,
    physicsFootprintPts,
    resupplyConsole,
    resupplyCollider,
    returnConsole,
    returnCollider,
    resupplyPos,
    returnPos,
    fastTravelPos,
    fastTravelYaw,
    novaHoleRadius,
    novaDepth,
    novaHeatUniform,
    novaHeat: 0,
    bannerMat,
    beaconMat,
    floodMat,
    hlodBeaconMat,
    hlodHullMat,
    flagBanner,
    smokePoints,
    streamed: false,
    cratered: false,
    craterStyle: 'none',
    ownership: isHome ? 'friendly' : 'hostile',
    alarmActive: false,
    raidActive: false,
    ownedGeos,
    ownedMats,
  }
}

/**
 * Build a lightweight modular Minor Roadside POI (roadblock, watchtower, field bore-harvester, or forward sensor post)
 * for the open wilderness corridors between major bases — pure combat & tactical control, zero crate looting!
 */
export function buildMinorPoiCell(
  parent: T.Object3D,
  world: R.World,
  bp: MinorPoiBlueprint,
  coverIdRef: { next: number },
): BuiltMinorPoiCell {
  const mats = getBaseMats()
  const { concrete, darkConcrete, rust, grey, stripes } = mats
  const cx = bp.x
  const cz = bp.z
  const cy = sampleTerrainHeight(cx, cz)
  const yaw = bp.yaw

  const cellRoot = group(parent)
  cellRoot.name = `poi_${bp.id}`
  const hlodRoot = group(cellRoot, cx, cy, cz)
  hlodRoot.rotation.y = yaw
  const intactRoot = group(cellRoot, cx, cy, cz)
  intactRoot.rotation.y = yaw

  const beaconHex =
    bp.kind === 'field_harvester'
      ? 0xff9830
      : bp.kind === 'sensor_post'
        ? 0xff4632
        : 0xff5a32
  const beaconMat = lit(beaconHex, 2.3)
  const hlodBeaconMat = lit(beaconHex, 2.4)
  const ownedGeos: T.BufferGeometry[] = []
  const ownedMats: T.Material[] = [beaconMat, hlodBeaconMat]
  const colliders: R.Collider[] = []
  const intactColliderHandles = new Set<number>()
  const carvableBoxes: CarvableBoxSpec[] = []
  const cover: CoverObstacle[] = []
  const navObstacles: StaticBox[] = []
  const props: PropSpawnSpec[] = []

  const toW = (lx: number, ly: number, lz: number) => localToWorld(cx, cy, cz, yaw, lx, ly, lz)
  const qYaw = { x: 0, y: Math.sin(yaw * 0.5), z: 0, w: Math.cos(yaw * 0.5) }
  const addBox = (
    g: T.Group,
    mat: Paint,
    lx: number,
    ly: number,
    lz: number,
    w: number,
    h: number,
    d: number,
    lowCover = false,
    opts?: { carvable?: boolean; material?: 'concrete' | 'metal'; collapsePad?: number; conformTerrain?: boolean },
  ) => {
    const wp0 = toW(lx, ly, lz)
    const groundDelta = opts?.conformTerrain ? sampleTerrainHeight(wp0.x, wp0.z) - cy : 0
    const footSink = opts?.conformTerrain ? 0.35 : 0
    const effH = h + footSink
    const effLy = ly + groundDelta - footSink * 0.5
    box(g, mat, lx, effLy, lz, w, effH, d)
    const wp = toW(lx, effLy, lz)
    const col = world.createCollider(
      R.ColliderDesc.cuboid(w * 0.5, effH * 0.5, d * 0.5).setTranslation(wp.x, wp.y, wp.z).setRotation(qYaw),
    )
    colliders.push(col)
    intactColliderHandles.add(col.handle)
    if (opts?.carvable !== false) {
      carvableBoxes.push({
        collider: col,
        x: wp.x,
        y: wp.y,
        z: wp.z,
        w,
        h: effH,
        d,
        yaw,
        isBase: false,
        structureMaterial: opts?.material ?? 'concrete',
        collapsePad: opts?.collapsePad,
        streamZoneId: bp.id,
      })
    }
    navObstacles.push({
      x: wp.x,
      z: wp.z,
      halfW: w * 0.5 + 0.14,
      halfD: d * 0.5 + 0.14,
      yaw,
      height: h,
      minY: cy + groundDelta,
    })
    cover.push({
      id: coverIdRef.next++,
      x: wp.x,
      z: wp.z,
      halfW: w * 0.5,
      halfD: d * 0.5,
      yaw,
      low: lowCover,
      y: cy + groundDelta,
    })
  }

  const st = group(intactRoot)
  const noCarveSt = group(intactRoot)
  let ruinRoot: T.Group | undefined
  let targetCoreCollider: R.Collider | undefined
  let targetCoreHandle = -1
  let targetCorePos: Vec | undefined
  let targetSpinRing: T.Mesh | undefined
  let targetMaxHp = 0

  if (bp.kind === 'roadblock') {
    // Upgraded Fortified Highway Toll-Gantry (carvable booths & barriers + collapsible overhead steel gantry!)
    addBox(st, concrete, -4.6, 0.65, 0, 3.6, 1.3, 0.85, true)
    addBox(st, concrete, 4.6, 0.65, 0, 3.6, 1.3, 0.85, true)
    addBox(st, darkConcrete, -8.5, 1.5, -2.2, 3.4, 3.0, 3.4, false)
    addBox(st, darkConcrete, 8.5, 1.5, -2.2, 3.2, 3.0, 3.2, false)
    // Overhead steel highway gantry spanning the full road width (clear 5.2m headroom for VX-Skiff & convoys!)
    box(st, steel, -8.5, 4.2, -2.2, 0.55, 2.8, 0.55)
    box(st, steel, 8.5, 4.2, -2.2, 0.55, 2.8, 0.55)
    box(st, steel, 0, 5.55, -2.2, 17.8, 0.62, 0.95)
    box(st, darkWall, 0, 5.6, -1.7, 9.6, 0.72, 0.14)
    decal(st, stripes, -4.6, 0.9, 0.45, 3.2, 0.25)
    decal(st, stripes, 4.6, 0.9, 0.45, 3.2, 0.25)
    decal(st, stripes, 0, 5.55, -1.6, 9.2, 0.26)
    cylinder(st, galv, -8.5, 7.2, -2.2, 0.08, 3.4, 8)
    const mastBeacon = box(intactRoot, beaconMat, -8.5, 9.0, -2.2, 0.42, 0.42, 0.42)
    mastBeacon.castShadow = false
    const gantryBeacon = box(intactRoot, beaconMat, 0, 6.2, -2.2, 2.4, 0.18, 0.24)
    gantryBeacon.castShadow = false
    for (const sx of [-8.5, 8.5]) {
      const colW = toW(sx, 4.2, -2.2)
      carvableBoxes.push({
        x: colW.x,
        y: colW.y,
        z: colW.z,
        w: 0.72,
        h: 2.85,
        d: 0.72,
        yaw,
        visualOnly: true,
        structureMaterial: 'metal',
        streamZoneId: bp.id,
      })
    }
    const trussW = toW(0, 5.58, -2.1)
    carvableBoxes.push({
      x: trussW.x,
      y: trussW.y,
      z: trussW.z,
      w: 18.0,
      h: 0.92,
      d: 1.4,
      yaw,
      visualOnly: true,
      structureMaterial: 'metal',
      attachedObjects: [gantryBeacon],
      streamZoneId: bp.id,
    })
    const mastW = toW(-8.5, 7.2, -2.2)
    carvableBoxes.push({
      x: mastW.x,
      y: mastW.y,
      z: mastW.z,
      w: 0.55,
      h: 3.55,
      d: 0.55,
      yaw,
      visualOnly: true,
      structureMaterial: 'metal',
      attachedObjects: [mastBeacon],
      streamZoneId: bp.id,
    })
    const p1 = toW(-2.2, 0, -1.5)
    const p2 = toW(2.2, 0, -1.5)
    props.push([p1.x, p1.z, cy, 1], [p2.x, p2.z, cy, 1])
    // HLOD gantry silhouette
    box(hlodRoot, darkConcrete, -8.5, 2.2, -2.2, 3.6, 4.4, 3.6).castShadow = false
    box(hlodRoot, darkConcrete, 8.5, 2.2, -2.2, 3.4, 4.4, 3.4).castShadow = false
    box(hlodRoot, steel, 0, 5.5, -2.2, 17.8, 1.0, 1.2).castShadow = false
    box(hlodRoot, hlodBeaconMat, 0, 8.4, -2.2, 0.85, 0.85, 0.85).castShadow = false
  } else if (bp.kind === 'watchtower') {
    // Upgraded Overwatch Sniper Tower: blast or undermine the concrete shaft -> entire guardhouse cab + radar mast collapse!
    addBox(st, darkConcrete, 0, 2.95, 0, 3.8, 6.9, 3.8, false)
    box(st, steel, 0, 6.55, 0, 5.2, 0.32, 5.2)
    box(st, darkWall, 0, 7.65, 0, 4.0, 2.0, 4.0)
    box(st, steel, 0, 8.75, 0, 5.4, 0.26, 5.4)
    cylinder(st, galv, 0, 10.6, 0, 0.1, 3.6, 8)
    box(st, steel, 0.7, 10.9, 0, 1.4, 0.85, 0.18)
    const towerBeacon = box(intactRoot, beaconMat, 0, 12.6, 0, 0.46, 0.46, 0.46)
    towerBeacon.castShadow = false
    const cabW = toW(0, 9.4, 0)
    carvableBoxes.push({
      x: cabW.x,
      y: cabW.y,
      z: cabW.z,
      w: 5.5,
      h: 6.2,
      d: 5.5,
      yaw,
      visualOnly: true,
      structureMaterial: 'metal',
      attachedObjects: [towerBeacon],
      streamZoneId: bp.id,
    })
    addBox(st, concrete, -4.8, 0.6, 3.6, 3.2, 1.2, 0.85, true, { conformTerrain: true })
    addBox(st, concrete, 4.8, 0.6, 3.6, 3.2, 1.2, 0.85, true, { conformTerrain: true })
    addBox(st, concrete, 0, 0.6, -4.8, 4.2, 1.2, 0.85, true, { conformTerrain: true })
    const p1 = toW(4.2, 0, -1.2)
    props.push([p1.x, p1.z, sampleTerrainHeight(p1.x, p1.z), 1])
    box(hlodRoot, darkConcrete, 0, 4.4, 0, 4.4, 8.8, 4.4).castShadow = false
    box(hlodRoot, hlodBeaconMat, 0, 12.2, 0, 0.88, 0.88, 0.88).castShadow = false
  } else if (bp.kind === 'field_harvester') {
    // Syndicate Mobile Omnimatter Field Bore-Harvester: carvable perimeter barriers + destructible plasma-bore core!
    addBox(noCarveSt, darkConcrete, 0, 0.35, 0, 4.4, 0.7, 4.4, false, { carvable: false })
    addBox(st, concrete, -5.2, 0.65, 3.6, 3.6, 1.3, 0.85, true, { conformTerrain: true })
    addBox(st, concrete, 5.2, 0.65, 3.6, 3.6, 1.3, 0.85, true, { conformTerrain: true })
    addBox(st, concrete, 0, 0.65, -5.6, 4.4, 1.3, 0.85, true, { conformTerrain: true })
    // Industrial tripod bore-derrick + pulsing amber Omnimatter plasma column (protected in noCarveSt)
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3 + 0.3
      const leg = cylinder(noCarveSt, steel, Math.cos(a) * 1.4, 3.2, Math.sin(a) * 1.4, 0.22, 6.4, 8)
      leg.rotation.z = Math.cos(a) * 0.18
      leg.rotation.x = -Math.sin(a) * 0.18
    }
    cylinder(noCarveSt, darkWall, 0, 6.2, 0, 1.2, 0.9, 10)
    const coreBeam = cylinder(noCarveSt, beaconMat, 0, 3.1, 0, 0.68, 5.2, 10)
    coreBeam.castShadow = false
    const ringGeo = new T.TorusGeometry(1.55, 0.16, 10, 22)
    ownedGeos.push(ringGeo)
    targetSpinRing = new T.Mesh(ringGeo, beaconMat)
    targetSpinRing.position.set(0, 3.4, 0)
    targetSpinRing.rotation.x = Math.PI / 2
    targetSpinRing.castShadow = false
    targetSpinRing.userData.noCarve = true
    intactRoot.add(targetSpinRing)
    const topCap = box(noCarveSt, beaconMat, 0, 7.2, 0, 0.56, 0.56, 0.56)
    topCap.castShadow = false
    targetMaxHp = 150
    targetCorePos = toW(0, 3.3, 0)
    targetCoreCollider = world.createCollider(
      R.ColliderDesc.cuboid(1.45, 3.0, 1.45)
        .setTranslation(targetCorePos.x, targetCorePos.y, targetCorePos.z)
        .setRotation(qYaw),
    )
    targetCoreHandle = targetCoreCollider.handle
    // Charred bore-rig wreck shown when blown up
    ruinRoot = group(cellRoot, cx, cy, cz)
    ruinRoot.rotation.y = yaw
    ruinRoot.visible = false
    box(ruinRoot, charredMat, 0, 0.4, 0, 4.4, 0.8, 4.4)
    const brokenShaft = cylinder(ruinRoot, rebarMat, 0.35, 1.9, -0.2, 0.34, 2.8, 8)
    brokenShaft.rotation.z = 0.52
    ruinRoot.traverse((o) => {
      if (o instanceof T.Mesh) o.userData.noCarve = true
    })
    const p1 = toW(-2.6, 0, 2.2)
    const p2 = toW(2.8, 0, -2.0)
    props.push([p1.x, p1.z, cy, 1], [p2.x, p2.z, cy, 1])
    box(hlodRoot, darkConcrete, 0, 3.2, 0, 3.6, 6.4, 3.6).castShadow = false
    box(hlodRoot, hlodBeaconMat, 0, 7.2, 0, 0.85, 0.85, 0.85).castShadow = false
  } else {
    // Syndicate Forward Sensor Post: carvable containers & bunker walls + destructible crimson radar array core!
    addBox(st, rust, -4.0, 1.4, 0, 5.6, 2.8, 2.6, false, {
      material: 'metal',
      collapsePad: 0.12,
      conformTerrain: true,
    })
    addBox(st, grey, 4.0, 1.4, -1.6, 2.6, 2.8, 5.2, false, {
      material: 'metal',
      collapsePad: 0.12,
      conformTerrain: true,
    })
    addBox(st, concrete, 0, 0.65, 4.8, 4.6, 1.3, 0.85, true, { conformTerrain: true })
    addBox(noCarveSt, darkConcrete, 0, 0.9, -1.0, 3.2, 1.8, 3.2, false, { carvable: false })
    cylinder(noCarveSt, steel, 0, 4.4, -1.0, 0.36, 5.4, 8)
    const dishHub = box(noCarveSt, beaconMat, 0, 5.8, -1.0, 1.4, 1.1, 1.4)
    dishHub.castShadow = false
    const ringGeo = new T.TorusGeometry(1.75, 0.15, 10, 22)
    ownedGeos.push(ringGeo)
    targetSpinRing = new T.Mesh(ringGeo, beaconMat)
    targetSpinRing.position.set(0, 5.8, -1.0)
    targetSpinRing.rotation.x = Math.PI / 2
    targetSpinRing.castShadow = false
    targetSpinRing.userData.noCarve = true
    intactRoot.add(targetSpinRing)
    targetMaxHp = 140
    targetCorePos = toW(0, 4.6, -1.0)
    targetCoreCollider = world.createCollider(
      R.ColliderDesc.cuboid(1.4, 2.9, 1.4)
        .setTranslation(targetCorePos.x, targetCorePos.y, targetCorePos.z)
        .setRotation(qYaw),
    )
    targetCoreHandle = targetCoreCollider.handle
    ruinRoot = group(cellRoot, cx, cy, cz)
    ruinRoot.rotation.y = yaw
    ruinRoot.visible = false
    box(ruinRoot, charredMat, 0, 0.8, -1.0, 3.2, 1.6, 3.2)
    const snappedDish = cylinder(ruinRoot, rebarMat, -0.3, 2.3, -1.0, 0.28, 2.4, 8)
    snappedDish.rotation.z = -0.48
    ruinRoot.traverse((o) => {
      if (o instanceof T.Mesh) o.userData.noCarve = true
    })
    const p1 = toW(-2.0, 0, 3.2)
    const p2 = toW(3.2, 0, 3.2)
    props.push([p1.x, p1.z, cy, 1], [p2.x, p2.z, cy, 1])
    box(hlodRoot, darkConcrete, 0, 3.4, -0.8, 7.6, 6.8, 5.8).castShadow = false
    box(hlodRoot, hlodBeaconMat, 0, 7.4, -1.0, 0.88, 0.88, 0.88).castShadow = false
  }

  bake(st)
  freezeStatic(st)
  bake(noCarveSt)
  noCarveSt.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.noCarve = true
  })
  freezeStatic(noCarveSt)
  hlodRoot.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.noCarve = true
  })

  // Start dehydrated (HLOD on, detailed cell & colliders off)
  intactRoot.visible = false
  hlodRoot.visible = true
  for (const c of colliders) {
    c.setCollisionGroups(0)
    c.setSolverGroups(0)
    c.setEnabled(false)
  }
  if (targetCoreCollider) {
    targetCoreCollider.setCollisionGroups(0)
    targetCoreCollider.setSolverGroups(0)
    targetCoreCollider.setEnabled(false)
  }

  return {
    blueprint: bp,
    center: new V(cx, cy, cz),
    groundY: cy,
    cellRoot,
    hlodRoot,
    intactRoot,
    ruinRoot,
    colliders,
    intactColliderHandles,
    carvableBoxes,
    cover,
    navObstacles,
    props,
    beaconMat,
    hlodBeaconMat,
    targetCoreCollider,
    targetCoreHandle,
    targetCorePos,
    targetSpinRing,
    targetHp: targetMaxHp,
    targetMaxHp,
    targetDestroyed: false,
    streamed: false,
    cleared: false,
    ownedGeos,
    ownedMats,
  }
}
