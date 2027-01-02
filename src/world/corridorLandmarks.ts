import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import {
  V,
  bake,
  box,
  cylinder,
  decal,
  freezeStatic,
  group,
  lit,
  metal,
  polymer,
  surface,
  texture,
  type Paint,
  type Vec,
} from '../art'
import type { CoverObstacle } from '../ai'
import type { CarvableBoxSpec } from '../destruction'
import type { StaticBox } from '../nav'
import { buildFieldConsole, type PropSpawnSpec } from '../sector'
import {
  sampleTerrainHeight,
  type CorridorLandmarkBlueprint,
} from './terrainField'

const steel = metal(0x2d3741, 0.38, 0.8)
const darkMetal = metal(0x1f252c, 0.44, 0.72)
const galv = metal(0x7c868d, 0.34, 0.82)
const rebar = metal(0x633a25, 0.68, 0.72)
const darkWall = polymer(0x1b222a, 0.56, 0.14)
const yellow = polymer(0xe89c1c, 0.46, 0.12)
const freighterHull = polymer(0x4a5560, 0.5, 0.28)
const freighterAccent = polymer(0x256d82, 0.44, 0.24)
const charredMat = polymer(0x181513, 0.9, 0.08)

type LandmarkMats = {
  concrete: T.MeshStandardMaterial
  darkConcrete: T.MeshStandardMaterial
  sandstone: T.MeshStandardMaterial
  rust: T.MeshStandardMaterial
  stripes: T.MeshStandardMaterial
}

let _lmMats: LandmarkMats | null = null
function getLandmarkMats(): LandmarkMats {
  if (!_lmMats) {
    _lmMats = {
      concrete: surface(0xb8ae9a, 'stone', 4, 2),
      darkConcrete: surface(0x5e666e, 'stone', 3, 2),
      sandstone: surface(0xb85c34, 'strata', 3, 2),
      rust: surface(0xaa4a24, 'paint', 1, 1),
      stripes: new T.MeshStandardMaterial({
        map: texture(256, 64, (c) => {
          c.fillStyle = '#1b1d20'
          c.fillRect(0, 0, 256, 64)
          c.transform(1, 0, -0.65, 1, 0, 0)
          c.fillStyle = '#e89c1c'
          for (let i = 0; i <= 4; i++) c.fillRect(i * 64, 0, 32, 64)
        }),
        roughness: 0.62,
        metalness: 0.12,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    }
  }
  return _lmMats
}

function localToWorld(bx: number, by: number, bz: number, yaw: number, lx: number, ly: number, lz: number): Vec {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return new V(bx + lx * c + lz * s, by + ly, bz - lx * s + lz * c)
}

export type BuiltCorridorLandmarkCell = {
  id: string
  blueprint: CorridorLandmarkBlueprint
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
  // Optional setpiece / satellite gameplay hooks
  salvagePos?: Vec
  updraftPos?: Vec
  updraftRadius?: number
  updraftRing?: T.Mesh
  updraftRingMat?: T.MeshBasicMaterial
  // Base-linked Sabotage Relay Pylon target
  relayCoreCollider?: R.Collider
  relayCoreHandle: number
  relayCorePos?: Vec
  relaySpinRing?: T.Mesh
  relayHp: number
  relayMaxHp: number
  relayDestroyed: boolean
  relayRespawnTimer: number
  // Hijackable Overwatch Mortar Battery
  mortarTerminalPos?: Vec
  mortarConsole?: ReturnType<typeof buildFieldConsole>
  mortarTurretPivot?: T.Group
  mortarHijacked: boolean
  mortarCooldown: number
  mortarHostileFireTimer: number
  streamed: boolean
  cleared: boolean
  salvaged: boolean
  ownedGeos: T.BufferGeometry[]
  ownedMats: T.Material[]
}

/**
 * Build one of Sector 06's 9 mid-corridor Hero Setpieces & Base-Linked Tactical Satellites:
 * - `overpass`: Shattered concrete highway viaduct with jump-ramps & under-bridge ambush arena
 * - `freighter`: Crashed multi-level tilted orbital drop-freighter hull on Alkali Salt Flats
 * - `arch`: Monumental Redrock sandstone arch + active Geothermal Updraft Vent for Exo-Glide / VX-Skiff launches
 * - `conduit`: Ironspine elevated Omnimatter pipeline trench + pressurized thermal updraft vent
 * - `relay_pylon`: Destructible base-linked EW/Power relay spire (disrupts linked base AA & turrets for 90s!)
 * - `mortar_battery`: Guarded plasma-mortar nest (clear guards + [F] to hijack & shell nearest hostile base!)
 */
export function buildCorridorLandmarkCell(
  parent: T.Object3D,
  world: R.World,
  bp: CorridorLandmarkBlueprint,
  coverIdRef: { next: number },
): BuiltCorridorLandmarkCell {
  const mats = getLandmarkMats()
  const { concrete, darkConcrete, sandstone, rust, stripes } = mats
  const cx = bp.x
  const cz = bp.z
  const cy = sampleTerrainHeight(cx, cz)
  const yaw = bp.yaw

  const cellRoot = group(parent)
  cellRoot.name = `landmark_${bp.id}`
  const hlodRoot = group(cellRoot, cx, cy, cz)
  hlodRoot.rotation.y = yaw
  const intactRoot = group(cellRoot, cx, cy, cz)
  intactRoot.rotation.y = yaw

  const beaconHex =
    bp.kind === 'relay_pylon'
      ? 0xff4228
      : bp.kind === 'mortar_battery'
        ? 0xff8c24
        : bp.kind === 'arch' || bp.kind === 'conduit'
          ? 0x4cf4ff
          : 0xf4c842
  const beaconMat = lit(beaconHex, 2.3)
  const hlodBeaconMat = lit(beaconHex, 2.5)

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
    opts?: {
      lowCover?: boolean
      noNav?: boolean
      rotX?: number
      rotZ?: number
      carvable?: boolean
      material?: 'concrete' | 'metal'
      collapsePad?: number
      conformTerrain?: boolean
    },
  ) => {
    const wp0 = toW(lx, ly, lz)
    const groundDelta = opts?.conformTerrain ? sampleTerrainHeight(wp0.x, wp0.z) - cy : 0
    const footSink = opts?.conformTerrain ? 0.35 : 0
    const effH = h + footSink
    const effLy = ly + groundDelta - footSink * 0.5
    const m = box(g, mat, lx, effLy, lz, w, effH, d)
    if (opts?.rotX) m.rotation.x = opts.rotX
    if (opts?.rotZ) m.rotation.z = opts.rotZ
    const wp = toW(lx, effLy, lz)
    const eul = new T.Euler(opts?.rotX ?? 0, yaw, opts?.rotZ ?? 0, 'YXZ')
    const q = new T.Quaternion().setFromEuler(eul)
    const col = world.createCollider(
      R.ColliderDesc.cuboid(w * 0.5, effH * 0.5, d * 0.5)
        .setTranslation(wp.x, wp.y, wp.z)
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }),
    )
    colliders.push(col)
    intactColliderHandles.add(col.handle)
    const upright = !opts?.rotX && !opts?.rotZ
    if (upright && opts?.carvable !== false) {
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
    if (!opts?.noNav) {
      navObstacles.push({
        x: wp.x,
        z: wp.z,
        halfW: w * 0.5 + 0.16,
        halfD: d * 0.5 + 0.16,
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
        low: !!opts?.lowCover,
        y: cy + groundDelta,
      })
    }
    return m
  }

  const st = group(intactRoot)
  const noCarveSt = group(intactRoot)
  let ruinRoot: T.Group | undefined
  let salvagePos: Vec | undefined
  let updraftPos: Vec | undefined
  let updraftRadius: number | undefined
  let updraftRing: T.Mesh | undefined
  let updraftRingMat: T.MeshBasicMaterial | undefined
  let relayCoreCollider: R.Collider | undefined
  let relayCoreHandle = -1
  let relayCorePos: Vec | undefined
  let relaySpinRing: T.Mesh | undefined
  let mortarTerminalPos: Vec | undefined
  let mortarConsole: ReturnType<typeof buildFieldConsole> | undefined
  let mortarTurretPivot: T.Group | undefined

  if (bp.kind === 'overpass') {
    // Shattered concrete highway viaduct: carvable piers, collapsible cantilevered decks, container & barrier!
    addBox(st, darkConcrete, -9.5, 2.7, 0, 2.6, 5.4, 7.6)
    addBox(st, darkConcrete, 9.5, 2.7, 0, 2.6, 5.4, 7.6)
    // Two cantilevered broken upper deck slabs with dramatic mid-span gap for VX-Skiff vaulting!
    addBox(st, concrete, -11.8, 5.65, 0, 12.2, 0.72, 8.8, { noNav: true })
    addBox(st, concrete, 11.8, 5.65, 0, 12.2, 0.72, 8.8, { noNav: true })
    // Jersey parapet rails on top decks (collapse cleanly with their supporting deck!)
    for (const sideX of [-11.8, 11.8]) {
      for (const sideZ of [-4.05, 4.05]) {
        box(st, darkConcrete, sideX, 6.42, sideZ, 11.8, 0.86, 0.5)
        const railW = toW(sideX, 6.4, sideZ)
        carvableBoxes.push({
          x: railW.x,
          y: railW.y,
          z: railW.z,
          w: 11.9,
          h: 0.92,
          d: 0.56,
          yaw,
          visualOnly: true,
          structureMaterial: 'concrete',
          streamZoneId: bp.id,
        })
      }
    }
    // Exposed snapped rebar & tilted collapsed middle deck ramp (climbable & jumpable!)
    for (let i = -3; i <= 3; i += 2) {
      box(st, rebar, -5.2, 5.62, i * 0.9, 1.8, 0.08, 0.08)
      box(st, rebar, 5.2, 5.62, i * 0.9, 1.8, 0.08, 0.08)
    }
    for (const rx of [-5.2, 5.2]) {
      const rbW = toW(rx, 5.62, 0)
      carvableBoxes.push({
        x: rbW.x,
        y: rbW.y,
        z: rbW.z,
        w: 1.9,
        h: 0.24,
        d: 5.8,
        yaw,
        visualOnly: true,
        structureMaterial: 'metal',
        streamZoneId: bp.id,
      })
    }
    // Sloped approach debris ramps onto the overpass decks (tilted rotZ -> kept in noCarveSt!)
    addBox(noCarveSt, concrete, -21.0, 2.8, 0, 11.4, 0.6, 7.4, { noNav: true, rotZ: 0.44, carvable: false })
    addBox(noCarveSt, concrete, 21.0, 2.8, 0, 11.4, 0.6, 7.4, { noNav: true, rotZ: -0.44, carvable: false })
    // Under-bridge shipping container & cover barriers
    addBox(st, rust, -1.8, 1.4, -2.4, 5.6, 2.8, 2.5, { material: 'metal', collapsePad: 0.12 })
    addBox(st, concrete, 2.8, 0.65, 2.4, 4.0, 1.3, 0.85, { lowCover: true })
    decal(st, stripes, 2.8, 0.9, 2.85, 3.6, 0.24)
    // Salvage crate tucked under the north pier (protected in noCarveSt)
    box(noCarveSt, yellow, 2.2, 0.55, -2.4, 1.4, 1.1, 1.1)
    box(noCarveSt, beaconMat, 2.2, 1.55, -2.4, 0.36, 0.36, 0.36).castShadow = false
    salvagePos = toW(2.2, 0, -2.4)
    const p1 = toW(-4.5, 0, 3.2)
    const p2 = toW(5.2, 0, -1.8)
    props.push([p1.x, p1.z, cy, 1], [p2.x, p2.z, cy, 0])
    // HLOD silhouette
    box(hlodRoot, concrete, -11, 5.2, 0, 12, 1.8, 8).castShadow = false
    box(hlodRoot, concrete, 11, 5.2, 0, 12, 1.8, 8).castShadow = false
    box(hlodRoot, darkConcrete, -9.5, 2.6, 0, 2.8, 5.2, 7.2).castShadow = false
    box(hlodRoot, darkConcrete, 9.5, 2.6, 0, 2.8, 5.2, 7.2).castShadow = false
    box(hlodRoot, hlodBeaconMat, 0, 8.2, 0, 0.85, 0.85, 0.85).castShadow = false
  } else if (bp.kind === 'freighter') {
    // Crashed Orbital Drop-Freighter Hulk: tilted flanks in noCarveSt + carvable bulkhead, container & cover!
    addBox(noCarveSt, freighterHull, -4.8, 2.4, 0, 1.4, 4.8, 22.0, { rotZ: -0.18, carvable: false })
    addBox(noCarveSt, freighterHull, 4.8, 2.8, 0, 1.4, 5.6, 22.0, { rotZ: 0.22, carvable: false })
    // Overhead broken dorsal armor ribs framing the open salt-flat sky
    for (let z = -8; z <= 8; z += 4) {
      box(noCarveSt, steel, 0, 5.5, z, 8.6, 0.55, 1.0)
      box(noCarveSt, freighterAccent, -4.2, 3.8, z, 0.4, 2.2, 1.4)
      box(noCarveSt, freighterAccent, 4.2, 3.8, z, 0.4, 2.2, 1.4)
    }
    // Snapped rear thruster nacelle & carvable bulkhead
    addBox(st, darkMetal, 0, 2.6, -11.5, 7.8, 5.2, 2.2, { material: 'metal' })
    const nacL = cylinder(noCarveSt, steel, -3.2, 2.6, -13.5, 1.45, 3.6, 12)
    nacL.rotation.x = Math.PI / 2
    const nacR = cylinder(noCarveSt, steel, 3.2, 2.6, -13.5, 1.45, 3.6, 12)
    nacR.rotation.x = Math.PI / 2
    // Interior carvable cargo containers & cover plates
    addBox(st, rust, -1.6, 1.1, 3.4, 2.4, 2.2, 4.2, { material: 'metal', collapsePad: 0.12 })
    addBox(st, concrete, 1.8, 0.65, -2.8, 3.2, 1.3, 0.85, { lowCover: true })
    // Cracked glowing salvage vault inside cargo bay (protected in noCarveSt)
    box(noCarveSt, yellow, 0, 0.6, -5.5, 1.7, 1.2, 1.3)
    box(noCarveSt, beaconMat, 0, 1.65, -5.5, 0.42, 0.42, 0.42).castShadow = false
    salvagePos = toW(0, 0, -5.5)
    const p1 = toW(2.4, 0, 6.2)
    const p2 = toW(-2.2, 0, -0.5)
    props.push([p1.x, p1.z, cy, 1], [p2.x, p2.z, cy, 1])
    // HLOD
    box(hlodRoot, freighterHull, 0, 2.8, 0, 10.5, 5.6, 23).castShadow = false
    box(hlodRoot, hlodBeaconMat, 0, 8.2, -5.5, 0.9, 0.9, 0.9).castShadow = false
  } else if (bp.kind === 'arch') {
    // Monumental Redrock Sandstone Arch (carvable & collapsible pillars/corbels/bridge!) + protected Geothermal Updraft Vent
    addBox(st, sandstone, -10.5, 5.5, 0, 6.2, 11.2, 7.2)
    addBox(st, sandstone, 10.5, 5.5, 0, 6.2, 11.2, 7.2)
    // Stepped sandstone talus buttresses
    addBox(st, sandstone, -13.2, 2.2, 1.2, 4.2, 4.4, 5.8)
    addBox(st, sandstone, 13.2, 2.2, -1.2, 4.2, 4.4, 5.8)
    // Dramatic flat-topped natural sandstone bridge overhead + stepped sandstone corbels (all upright & collapsible!)
    addBox(st, sandstone, 0, 11.4, 0, 24.5, 3.0, 5.6, { noNav: true })
    addBox(st, sandstone, -6.2, 9.5, 0, 4.8, 1.8, 5.0, { noNav: true })
    addBox(st, sandstone, 6.2, 9.5, 0, 4.8, 1.8, 5.0, { noNav: true })
    // Geothermal / Repulsor Updraft Vent right underneath the arch (protected in noCarveSt)
    cylinder(noCarveSt, darkConcrete, 0, 0.28, 0, 3.6, 0.56, 12)
    cylinder(noCarveSt, darkWall, 0, 0.45, 0, 2.7, 0.32, 12)
    const ringGeo = new T.TorusGeometry(2.6, 0.14, 10, 28)
    ownedGeos.push(ringGeo)
    updraftRingMat = new T.MeshBasicMaterial({
      color: new T.Color(0x4cf4ff).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.82,
      toneMapped: false,
    })
    ownedMats.push(updraftRingMat)
    updraftRing = new T.Mesh(ringGeo, updraftRingMat)
    updraftRing.rotation.x = Math.PI / 2
    updraftRing.position.set(0, 1.2, 0)
    updraftRing.castShadow = false
    updraftRing.userData.noCarve = true
    intactRoot.add(updraftRing)
    updraftPos = toW(0, 0, 0)
    updraftRadius = 5.4
    // Field salvage chest beside west pillar (protected in noCarveSt)
    box(noCarveSt, yellow, -5.6, 0.52, 3.4, 1.3, 1.0, 1.0)
    box(noCarveSt, beaconMat, -5.6, 1.45, 3.4, 0.36, 0.36, 0.36).castShadow = false
    salvagePos = toW(-5.6, 0, 3.4)
    // HLOD
    box(hlodRoot, sandstone, -10.5, 5.5, 0, 6.4, 11, 7).castShadow = false
    box(hlodRoot, sandstone, 10.5, 5.5, 0, 6.4, 11, 7).castShadow = false
    box(hlodRoot, sandstone, 0, 11.4, 0, 24, 3.0, 5.6).castShadow = false
    box(hlodRoot, hlodBeaconMat, 0, 14.5, 0, 0.9, 0.9, 0.9).castShadow = false
  } else if (bp.kind === 'conduit') {
    // Ironspine Industrial Pipeline Conduit Trench (carvable piers, collapsible pipeline span & barriers!)
    addBox(st, darkConcrete, -9.0, 2.8, 0, 2.8, 5.6, 5.8)
    addBox(st, darkConcrete, 9.0, 2.8, 0, 2.8, 5.6, 5.8)
    // Twin overhead industrial pipeline tubes spanning the canyon wash (collapse if piers/deck are destroyed!)
    const pipeA = cylinder(st, steel, 0, 5.9, -1.35, 0.95, 22, 12)
    pipeA.rotation.z = Math.PI / 2
    const pipeB = cylinder(st, rust, 0, 5.9, 1.35, 0.95, 22, 12)
    pipeB.rotation.z = Math.PI / 2
    addBox(st, darkMetal, 0, 4.9, 0, 19.5, 0.45, 4.8, { noNav: true, material: 'metal' })
    const pipesW = toW(0, 5.95, 0)
    carvableBoxes.push({
      x: pipesW.x,
      y: pipesW.y,
      z: pipesW.z,
      w: 22.4,
      h: 2.0,
      d: 4.8,
      yaw,
      visualOnly: true,
      structureMaterial: 'metal',
      streamZoneId: bp.id,
    })
    // Pressurized mineral thermal vent beneath pipeline (protected in noCarveSt)
    cylinder(noCarveSt, darkMetal, 0, 0.3, 0, 3.2, 0.6, 10)
    const ringGeo = new T.TorusGeometry(2.3, 0.14, 10, 24)
    ownedGeos.push(ringGeo)
    updraftRingMat = new T.MeshBasicMaterial({
      color: new T.Color(0x4cf4ff).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.82,
      toneMapped: false,
    })
    ownedMats.push(updraftRingMat)
    updraftRing = new T.Mesh(ringGeo, updraftRingMat)
    updraftRing.rotation.x = Math.PI / 2
    updraftRing.position.set(0, 1.1, 0)
    updraftRing.castShadow = false
    updraftRing.userData.noCarve = true
    intactRoot.add(updraftRing)
    updraftPos = toW(0, 0, 0)
    updraftRadius = 5.0
    addBox(st, concrete, -4.4, 0.65, 4.2, 3.8, 1.3, 0.85, { lowCover: true, conformTerrain: true })
    addBox(st, concrete, 4.4, 0.65, -4.2, 3.8, 1.3, 0.85, { lowCover: true, conformTerrain: true })
    box(noCarveSt, yellow, 5.6, 0.55, 2.2, 1.4, 1.1, 1.1)
    box(noCarveSt, beaconMat, 5.6, 1.55, 2.2, 0.36, 0.36, 0.36).castShadow = false
    salvagePos = toW(5.6, 0, 2.2)
    const p1 = toW(-4.2, 0, -2.5)
    props.push([p1.x, p1.z, cy, 1])
    // HLOD
    box(hlodRoot, darkMetal, 0, 5.6, 0, 21, 2.4, 4.8).castShadow = false
    box(hlodRoot, darkConcrete, -9, 2.8, 0, 3, 5.6, 5.8).castShadow = false
    box(hlodRoot, darkConcrete, 9, 2.8, 0, 3, 5.6, 5.8).castShadow = false
    box(hlodRoot, hlodBeaconMat, 0, 9.0, 0, 0.9, 0.9, 0.9).castShadow = false
  } else if (bp.kind === 'relay_pylon') {
    // Base-Linked Sabotage EW / Power Relay Pylon (carvable perimeter bunkers + dedicated destructible spire/core!)
    addBox(noCarveSt, darkConcrete, 0, 1.4, 0, 4.2, 2.8, 4.2, { carvable: false })
    // Perimeter tactical cover bunkers (carvable!)
    addBox(st, concrete, -6.2, 0.65, 4.4, 3.8, 1.3, 0.85, { lowCover: true, conformTerrain: true })
    addBox(st, concrete, 6.2, 0.65, 4.4, 3.8, 1.3, 0.85, { lowCover: true, conformTerrain: true })
    addBox(st, concrete, 0, 0.65, -6.6, 4.6, 1.3, 0.85, { lowCover: true, conformTerrain: true })
    decal(noCarveSt, stripes, 0, 1.4, 2.13, 3.6, 0.36)
    // Tall steel lattice spire (`y = 2.8..14.8m`)
    cylinder(noCarveSt, steel, 0, 8.6, 0, 0.55, 11.6, 8)
    for (let h = 4.6; h <= 12.2; h += 2.5) {
      box(noCarveSt, darkMetal, 0, h, 0, 2.6, 0.28, 2.6)
    }
    // Glowing destructible Relay Core Ring (hit anywhere on spire/core to destroy!)
    const spinGeo = new T.TorusGeometry(2.15, 0.22, 10, 24)
    ownedGeos.push(spinGeo)
    relaySpinRing = new T.Mesh(spinGeo, beaconMat)
    relaySpinRing.position.set(0, 6.4, 0)
    relaySpinRing.rotation.x = Math.PI / 2
    relaySpinRing.castShadow = false
    relaySpinRing.userData.noCarve = true
    intactRoot.add(relaySpinRing)
    const coreGlow = cylinder(noCarveSt, beaconMat, 0, 6.4, 0, 0.95, 2.4, 10)
    coreGlow.castShadow = false
    box(noCarveSt, beaconMat, 0, 14.9, 0, 0.68, 0.68, 0.68).castShadow = false

    // Dedicated hittable Rapier collider for the Relay Core (tracked by Sandbox bullet/blast hit checks!)
    relayCorePos = toW(0, 6.4, 0)
    relayCoreCollider = world.createCollider(
      R.ColliderDesc.cuboid(1.65, 4.2, 1.65)
        .setTranslation(relayCorePos.x, relayCorePos.y, relayCorePos.z)
        .setRotation(qYaw),
    )
    relayCoreHandle = relayCoreCollider.handle

    // Ruin state mesh shown once sabotaged
    ruinRoot = group(cellRoot, cx, cy, cz)
    ruinRoot.rotation.y = yaw
    ruinRoot.visible = false
    box(ruinRoot, charredMat, 0, 1.2, 0, 4.2, 2.4, 4.2)
    const snapped = cylinder(ruinRoot, rebar, 0.4, 3.2, -0.3, 0.42, 3.2, 8)
    snapped.rotation.z = 0.42
    ruinRoot.traverse((o) => {
      if (o instanceof T.Mesh) o.userData.noCarve = true
    })

    const p1 = toW(-3.2, 0, 2.6)
    const p2 = toW(3.2, 0, 2.6)
    props.push([p1.x, p1.z, cy, 1], [p2.x, p2.z, cy, 1])

    // HLOD
    box(hlodRoot, darkConcrete, 0, 7.2, 0, 3.4, 14.4, 3.4).castShadow = false
    box(hlodRoot, hlodBeaconMat, 0, 15.2, 0, 1.15, 1.15, 1.15).castShadow = false
  } else {
    // Hijackable Overwatch Mortar Battery (carvable concrete blast walls + protected mortar turret & console!)
    addBox(noCarveSt, darkConcrete, 0, 0.3, 0, 8.6, 0.6, 8.6, { noNav: true, carvable: false })
    addBox(st, concrete, -4.4, 0.85, 0, 0.9, 1.7, 7.2, { lowCover: true })
    addBox(st, concrete, 4.4, 0.85, 0, 0.9, 1.7, 7.2, { lowCover: true })
    addBox(st, concrete, 0, 0.85, -4.4, 7.2, 1.7, 0.9, { lowCover: true })
    addBox(st, concrete, -2.8, 0.7, 4.4, 2.6, 1.4, 0.9, { lowCover: true })
    addBox(st, concrete, 2.8, 0.7, 4.4, 2.6, 1.4, 0.9, { lowCover: true })
    decal(st, stripes, 0, 1.1, -3.92, 6.2, 0.28)
    // Heavy twin-barrel plasma mortar turret on central pedestal (protected in noCarveSt)
    cylinder(noCarveSt, steel, 0, 1.1, 0, 1.45, 1.2, 12)
    mortarTurretPivot = group(intactRoot, 0, 1.8, 0)
    box(mortarTurretPivot, darkMetal, 0, 0.4, 0, 1.9, 1.0, 2.1)
    for (const sx of [-0.46, 0.46]) {
      const barrel = cylinder(mortarTurretPivot, steel, sx, 1.55, -0.75, 0.24, 3.2, 10)
      barrel.rotation.x = 0.68
      const collar = cylinder(mortarTurretPivot, galv, sx, 0.9, -0.25, 0.32, 0.7, 10)
      collar.rotation.x = 0.68
    }
    mortarTurretPivot.traverse((o) => {
      if (o instanceof T.Mesh) o.userData.noCarve = true
    })
    box(noCarveSt, beaconMat, 0, 4.6, 0, 0.46, 0.46, 0.46).castShadow = false

    // Interactive Fire-Control Console (`[F]` Hijack & Fire Support Salvo!)
    mortarTerminalPos = toW(0, 0.6, 2.8)
    mortarConsole = buildFieldConsole(
      intactRoot,
      0,
      0.6,
      2.8,
      0,
      'MORTAR BATTERY',
      'HIJACK · FIRE SALVO',
      '#ff9830',
      0xff9830,
    )
    const p1 = toW(-3.1, 0.6, -2.5)
    const p2 = toW(3.1, 0.6, -2.5)
    props.push([p1.x, p1.z, cy + 0.6, 1], [p2.x, p2.z, cy + 0.6, 0])

    // HLOD
    box(hlodRoot, darkConcrete, 0, 1.4, 0, 8.8, 2.8, 8.8).castShadow = false
    box(hlodRoot, steel, 0, 3.2, 0, 2.2, 2.8, 2.2).castShadow = false
    box(hlodRoot, hlodBeaconMat, 0, 6.2, 0, 0.95, 0.95, 0.95).castShadow = false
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

  // Start dehydrated (HLOD visible, detailed geometry & colliders disabled until within streaming distance)
  intactRoot.visible = false
  hlodRoot.visible = true
  for (const c of colliders) {
    c.setCollisionGroups(0)
    c.setSolverGroups(0)
    c.setEnabled(false)
  }
  if (relayCoreCollider) {
    relayCoreCollider.setCollisionGroups(0)
    relayCoreCollider.setSolverGroups(0)
    relayCoreCollider.setEnabled(false)
  }

  return {
    id: bp.id,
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
    salvagePos,
    updraftPos,
    updraftRadius,
    updraftRing,
    updraftRingMat,
    relayCoreCollider,
    relayCoreHandle,
    relayCorePos,
    relaySpinRing,
    relayHp: bp.kind === 'relay_pylon' ? 160 : 0,
    relayMaxHp: bp.kind === 'relay_pylon' ? 160 : 0,
    relayDestroyed: false,
    relayRespawnTimer: 0,
    mortarTerminalPos,
    mortarConsole,
    mortarTurretPivot,
    mortarHijacked: false,
    mortarCooldown: 0,
    mortarHostileFireTimer: 16,
    streamed: false,
    cleared: false,
    salvaged: false,
    ownedGeos,
    ownedMats,
  }
}
