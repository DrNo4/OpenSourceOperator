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
  texture,
  type Paint,
  type Vec,
} from './art'
import type { SurfaceType } from './effects'
import type { DestructibleEnvironment } from './destructibles'
import type { CarvableBoxSpec } from './destruction'
import type { TacticalNav } from './nav'
import type { CoverObstacle } from './ai'
import type { SoldierRole } from './soldier'
import type { ResolvedNovaDelivery } from './grenades'
import type { BaseOwnership, StrongholdSystem } from './stronghold'
import type { TerritoryBaseSpec } from './territory'
import type { OpenWorldRuntime } from './openworld'

export type SectorId = 'sandbox' | 'mission' | 'airstrike' | 'stronghold' | 'frontier' | 'openworld'
export type MissionKind = 'sabotage' | 'blueprint' | 'stronghold' | 'frontier' | 'openworld'
export type TerminalId =
  | 'dispatch'
  | 'return'
  | 'mainframe'
  | 'core'
  | 'resupply'
  | 'repair'
  | 'salvage'
  | 'mortar'
  | 'crucible'
  | 'beacon'
export type MainframeVisualState = 'idle' | 'uploading' | 'paused' | 'complete'
export type CaptureVisualState = 'idle' | 'capturing' | 'paused' | 'captured' | 'destroyed'
export type BaseCraterStyle = 'none' | 'jdam' | 'nova'

export type TacticalMapRect = {
  x: number
  z: number
  w: number
  d: number
  kind: 'road' | 'ridge' | 'building' | 'wall' | 'fob' | 'pad' | 'breach'
  label?: string
  baseId?: string
}

export type TacticalMapPoi = {
  x: number
  z: number
  label: string
  kind: 'fob' | 'checkpoint' | 'stronghold' | 'depot' | 'ridge'
  baseId?: string
  radius?: number
}

export type TacticalMapLink = readonly [x1: number, z1: number, x2: number, z2: number]

export type TacticalMapMeta = {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  rects: readonly TacticalMapRect[]
  pois: readonly TacticalMapPoi[]
  links?: readonly TacticalMapLink[]
}

export type SectorMeta = {
  id: SectorId
  key: number
  code: string
  name: string
  kind: 'sandbox' | 'mission'
  missionKind?: MissionKind
  /** Default tactical Nova drone launch source for this level ('player' rocket-drone vs 'orbit' high-altitude drone). */
  novaDelivery: ResolvedNovaDelivery
  /** Default LD-9 Nova Bomb [6] delivery source for this level ('orbit' on open-sky sectors, 'player' indoors). */
  novaStrikeDelivery: ResolvedNovaDelivery
  subtitle: string
  description: string
  tags: readonly string[]
  accent: string
}

/**
 * Registry of all playable sectors / test levels selectable from the [F2] Sector Select tab
 * and the [Esc] Tactical Command Center. Adding a new test level is as simple as adding an entry here
 * and wiring its builder in Sandbox.mountSector().
 */
export const SECTOR_CATALOG: readonly SectorMeta[] = [
  {
    id: 'sandbox',
    key: 1,
    code: 'SECTOR 01',
    name: 'Dustfall Range',
    kind: 'sandbox',
    novaDelivery: 'player',
    novaStrikeDelivery: 'orbit',
    subtitle: 'Combat Mechanics & Arsenal Lab',
    description:
      'Open-air Super Soldier proving ground for testing weapons, Bullet Time, locational ballistics, gore/ragdolls, destructibles, and Fireteam AI.',
    tags: ['FREE SANDBOX', 'ALL WEAPONS', 'AI TUNING'],
    accent: '#66e2ff',
  },
  {
    id: 'mission',
    key: 2,
    code: 'SECTOR 02',
    name: 'Blackglass Compound',
    kind: 'mission',
    missionKind: 'sabotage',
    novaDelivery: 'player',
    novaStrikeDelivery: 'player',
    subtitle: 'Sabotage & HVT Contract',
    description:
      'Infiltrate the fortified bio-research compound, deploy the mainframe wipe virus, and eliminate Lead Director Dr. Kestrel before he evacuates.',
    tags: ['STEALTH / ASSAULT', 'VIRUS UPLOAD', 'VIP EVAC'],
    accent: '#ff9330',
  },
  {
    id: 'airstrike',
    key: 3,
    code: 'SECTOR 03',
    name: 'Ironspire Vault',
    kind: 'mission',
    missionKind: 'blueprint',
    novaDelivery: 'orbit',
    novaStrikeDelivery: 'orbit',
    subtitle: 'Secret Blueprint Heist · Air Strike Test',
    description:
      'Deploy on a safe canyon overlook facing a fortified vault base. Assault inside to steal the secret blueprint (+Bonus) & kill Dr. Vance — or equip [6] LD-9 Valkyrie to call an Air Strike and crater the entire base into ruins.',
    tags: ['BLUEPRINT BONUS', 'AIR STRIKE [6]', 'BASE CRATERING'],
    accent: '#ff5236',
  },
  {
    id: 'stronghold',
    key: 4,
    code: 'SECTOR 04',
    name: 'Redrock Basin',
    kind: 'mission',
    missionKind: 'stronghold',
    novaDelivery: 'orbit',
    novaStrikeDelivery: 'orbit',
    subtitle: 'Open-World Staging · Large-Scale Base Assault',
    description:
      'Expansive 180m × 200m open-world canyon basin with a forward staging FOB, outer roadblock, flanking sabotage ridges, destructible AA/Comms/Power subsystems, automated turrets, and a fortified Citadel. Capture the fragile Command Core intact to flip the base to Aegis control — or disable AA and level it.',
    tags: ['OPEN WORLD STAGE', 'CAPTURE / DESTROY', 'COMBINED ARMS'],
    accent: '#34e8b4',
  },
  {
    id: 'frontier',
    key: 5,
    code: 'SECTOR 05',
    name: 'Iron Mesa Frontier',
    kind: 'mission',
    missionKind: 'frontier',
    novaDelivery: 'orbit',
    novaStrikeDelivery: 'orbit',
    subtitle: 'Open-World Territory Theater · 4-Base Multi-Tier Campaign',
    description:
      '280m × 360m open-world canyon theater with your Aegis Home FOB and 4 escalating bases: Dustgate Outpost, Valkyrie Ridge Relay, Ironworks Fuel Depot, and Overlord Citadel. Capture bases intact for live tactical perks (flipped turrets, fast-travel, faster air strikes, 32-man army cap, defensive garrisons) — or level them with ordnance while fighting off Syndicate counter-raids.',
    tags: ['4-BASE OPEN WORLD', 'LIVE PERKS & RAIDS', 'INTERACTIVE MAP'],
    accent: '#f4c842',
  },
  {
    id: 'openworld',
    key: 6,
    code: 'SECTOR 06',
    name: 'Redrock Expanse',
    kind: 'sandbox',
    missionKind: 'openworld',
    novaDelivery: 'orbit',
    novaStrikeDelivery: 'orbit',
    subtitle: 'Full Open-World Sandbox · 1.2 km × 1.2 km Living Frontier',
    description:
      'Seamless 1.2 km × 1.2 km sculpted desert badlands with 4 distinct regions, 8 escalating bases, 16 roadside POIs, A-Life roving patrols & border skirmishes, Nanite base repair & ruin rebuilding, Super Soldier Overdrive & Exo-Glide, Orbital Drop-Pod Redeploy, pan/zoom Director Map, and Save/Load.',
    tags: ['1.2 KM OPEN WORLD', 'BASE REPAIR & REBUILD', 'ENDLESS SANDBOX'],
    accent: '#42f4ff',
  },
] as const

export function isMissionSector(id: SectorId): boolean {
  return id !== 'sandbox'
}

export function getSectorMeta(id: SectorId): SectorMeta {
  return SECTOR_CATALOG.find((s) => s.id === id) ?? SECTOR_CATALOG[0]
}

export type InteractiveTerminal = {
  id: TerminalId
  pos: Vec
  radius: number
  label: string
  baseId?: string
  poiId?: string
  landmarkId?: string
}

export type FastTravelPoint = {
  id: string
  baseId?: string
  label: string
  pos: Vec
  yaw: number
  alwaysUnlocked?: boolean
}

export type BaseAirstrikeZone = {
  id: string
  center: Vec
  radius: number
}

export type PropSpawnSpec = readonly [x: number, z: number, lift?: number, barrel?: 0 | 1]

export type BotSpawnSpec = {
  x: number
  y?: number
  z: number
  role: SoldierRole
  patrol?: readonly [number, number][]
  postYaw?: number
  isHvt?: boolean
  baseId?: string
  zone?:
    | 'exterior'
    | 'courtyard'
    | 'lab'
    | 'command'
    | 'checkpoint'
    | 'west_ridge'
    | 'east_depot'
    | 'citadel'
    | 'outpost'
    | 'relay'
    | 'depot'
}

export type VipBunkerSpot = {
  x: number
  y: number
  z: number
  low: boolean
  coverId?: number
  side: 'west' | 'center' | 'east'
}

export type VipChokePoint = {
  x: number
  y: number
  z: number
  side: 'east' | 'west' | 'center' | 'landing'
}

export type VipEvacZone = {
  id: string
  label: string
  pos: Vec
}

export type VipUpperRoute = {
  side: 'west' | 'east'
  waypoints: readonly [x: number, y: number, z: number][]
}

export type VipLowerRoute = {
  evacIdx: number
  waypoints: readonly [x: number, y: number, z: number][]
}

export type VipTacticalLayout = {
  deckMinY: number
  deckMaxZ: number
  stairAlertMinY: number
  stairAlertMaxZ: number
  suiteGlassMinY: number
  suiteGlassMaxZ: number
  bunkerSpots: readonly VipBunkerSpot[]
  chokePoints: readonly VipChokePoint[]
  overwatchSpots: readonly [x: number, y: number, z: number][]
  evacZones: readonly VipEvacZone[]
  upperRoutes: readonly VipUpperRoute[]
  lowerRoutes: readonly VipLowerRoute[]
}

export type SectorInstance = {
  id: SectorId
  title: string
  locationHtml: string
  missionKind?: MissionKind
  contractTitle?: string
  hvtName?: string
  hvtTitle?: string
  root: T.Group
  spawn: Vec
  spawnYaw: number
  boundsRadius: number
  minFloorY?: number
  navBoundsLimit: number
  flankBoundsLimit: number
  destructibles: DestructibleEnvironment
  carvableBoxes?: readonly CarvableBoxSpec[]
  nav: TacticalNav
  cover: readonly CoverObstacle[]
  crateCoverIds: readonly number[]
  barrierCount: number
  propsSpec: readonly PropSpawnSpec[]
  botSpawns?: readonly BotSpawnSpec[]
  reserveSpawns?: readonly BotSpawnSpec[]
  friendlyGarrisonSpawns?: readonly BotSpawnSpec[]
  qrfSpawns?: readonly BotSpawnSpec[]
  qrfLzPoints?: readonly Vec[]
  terminals: readonly InteractiveTerminal[]
  exfilPos?: Vec
  fobPos?: Vec
  vipLayout?: VipTacticalLayout
  stronghold?: StrongholdSystem
  territoryBases?: readonly TerritoryBaseSpec[]
  fastTravelPoints?: readonly FastTravelPoint[]
  mapConfig?: TacticalMapMeta
  openWorld?: OpenWorldRuntime
  infiltrateBounds?: { minX: number; maxX: number; minZ: number; maxZ: number }
  airstrikeZone?: { center: Vec; radius: number }
  airstrikeZones?: readonly BaseAirstrikeZone[]
  ruinSmokePoints?: readonly Vec[]
  getRuinSmokePoints?: () => readonly Vec[]
  surfaceAt: (pos: Vec, normal?: Vec, dynamicBody?: boolean) => SurfaceType
  groundSurfaceAt: (pos: Vec) => SurfaceType
  animate: (time: number) => void
  setAlarmVisual?: (active: boolean) => void
  setMainframeState?: (state: MainframeVisualState, progress: number) => void
  setCaptureVisual?: (state: CaptureVisualState, progress: number) => void
  setBaseOwnership?: (owner: BaseOwnership) => void
  setBaseAlarmAt?: (baseId: string, active: boolean) => void
  setBaseOwnershipAt?: (baseId: string, owner: BaseOwnership) => void
  setBaseCaptureVisualAt?: (baseId: string, state: CaptureVisualState, progress: number) => void
  setBaseRaidVisualAt?: (baseId: string, active: boolean) => void
  isAirspaceJammed?: (point: Vec) => boolean
  isQrfBlocked?: () => boolean
  setExfilActive?: (active: boolean) => void
  setVipEvacVisual?: (active: boolean, evacIdx?: number) => void
  craterBase?: (style?: 'jdam' | 'nova') => void
  craterBaseAt?: (baseId: string, style?: 'jdam' | 'nova') => void
  restoreBase?: () => void
  restoreBaseAt?: (baseId: string, owner?: BaseOwnership) => void
  resyncColliderStates?: () => void
  isBaseCratered?: () => boolean
  isBaseCrateredAt?: (baseId: string) => boolean
  getCraterStyle?: () => BaseCraterStyle
  isBaseCollider?: (collider: { handle: number }) => boolean
  isTerrainCollider?: (collider: { handle: number }) => boolean
  dispose: () => void
}

export function disposeSectorObject(scene: T.Scene, obj: T.Object3D) {
  scene.remove(obj)
  obj.traverse((o) => {
    if (o instanceof T.Mesh && o.geometry && !o.geometry.userData?.shared) {
      o.geometry.dispose()
    }
  })
}

const consoleSteel = metal(0x28333d, 0.36, 0.78)
const consoleTrim = metal(0x4c5a66, 0.4, 0.68)
const consoleBody = polymer(0x161d25, 0.52, 0.14)

/**
 * Reusable diegetic field console (used for the Sandbox Sector 02 Dispatch Terminal
 * and the Compound Return-to-Sandbox Terminal).
 */
export function buildFieldConsole(
  parent: T.Object3D,
  x: number,
  y: number,
  z: number,
  yaw: number,
  header: string,
  subline: string,
  accentHex: string,
  accentColor: number,
) {
  const root = group(parent, x, y, z)
  root.rotation.y = yaw

  const chassis = group(root)
  // Rugged tactical base pedestal + angled console hood
  box(chassis, consoleSteel, 0, 0.08, 0, 0.92, 0.16, 0.72, 0.02)
  box(chassis, consoleBody, 0, 0.56, -0.04, 0.74, 0.84, 0.48, 0.03)
  box(chassis, consoleTrim, 0, 0.99, 0.06, 0.82, 0.08, 0.62, 0.02)

  // Tilted rugged screen enclosure
  const hood = group(chassis, 0, 1.32, -0.06)
  hood.rotation.x = -0.22
  box(hood, consoleBody, 0, 0, 0, 0.88, 0.58, 0.12, 0.02)
  box(hood, consoleTrim, 0, 0.31, 0.06, 0.92, 0.045, 0.18)

  const screenTex = texture(512, 320, (c) => {
    c.fillStyle = '#09131c'
    c.fillRect(0, 0, 512, 320)
    c.strokeStyle = accentHex
    c.lineWidth = 6
    c.strokeRect(10, 10, 492, 300)
    c.fillStyle = accentHex
    c.fillRect(10, 10, 492, 54)
    c.fillStyle = '#09131c'
    c.font = '900 32px "Barlow Condensed", sans-serif'
    c.textAlign = 'left'
    c.fillText(header, 26, 48)
    c.fillStyle = '#e8f4ff'
    c.font = '800 44px "Barlow Condensed", sans-serif'
    c.fillText(subline, 26, 134)
    c.fillStyle = '#9bb6c9'
    c.font = '700 22px Barlow, sans-serif'
    c.fillText('PRESS [F] TO DEPLOY  ·  OR [F2] ANYTIME', 26, 188)
    // Tactical telemetry bars
    c.fillStyle = accentHex
    for (let i = 0; i < 12; i++) {
      const h = 18 + ((i * 29) % 44)
      c.fillRect(26 + i * 38, 286 - h, 24, h)
    }
  })
  const screenMat = new T.MeshBasicMaterial({ map: screenTex, toneMapped: false })
  decal(hood, screenMat, 0, 0, 0.066, 0.78, 0.48)

  // Overhead status beacon mast so players spot the terminal instantly
  cylinder(chassis, consoleTrim, 0.34, 1.56, -0.18, 0.022, 0.66, 8)
  bake(chassis)
  freezeStatic(chassis)
  // Field dispatch consoles are mission-critical indestructible terminals — match visual noCarve to indestructible collider!
  chassis.traverse((o) => {
    o.userData.noCarve = true
  })

  const beaconMat = lit(accentColor, 2.2)
  const beacon = cylinder(root, beaconMat, 0.34, 1.92, -0.18, 0.052, 0.11, 10)
  beacon.castShadow = false
  beacon.userData.noCarve = true

  // Glowing floor footprint ring
  const ringMat = new T.MeshBasicMaterial({
    color: accentColor,
    transparent: true,
    opacity: 0.48,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    toneMapped: false,
  })
  const ring = new T.Mesh(new T.RingGeometry(0.68, 0.78, 28), ringMat)
  ring.rotation.x = -Math.PI / 2
  ring.position.set(0, 0.022, 0.12)
  ring.castShadow = false
  ring.userData.noCarve = true
  root.add(ring)

  return {
    root,
    animate(time: number) {
      const pulse = 0.75 + 0.55 * Math.sin(time * 3.4)
      beaconMat.color.setHex(accentColor).multiplyScalar(1.4 + pulse)
      ringMat.opacity = 0.32 + 0.22 * Math.sin(time * 2.8)
    },
    dispose() {
      screenTex.dispose()
      screenMat.dispose()
      beaconMat.dispose()
      ringMat.dispose()
    },
  }
}

export type RaisedPlateauOptions = {
  parent: T.Group
  world: R.World
  material: Paint
  cx: number
  cz: number
  w: number
  d: number
  h: number
  skirtThickness?: number
  skirtUnderground?: number
  cliffRimMargin?: number
  centerCutout?: { halfX: number; halfZ: number; holeRadius: number }
  permanentColliders: R.Collider[]
  carvableBoxes: CarvableBoxSpec[]
  ownedGeos: T.BufferGeometry[]
}

export type RaisedPlateauResult = {
  centerFloorCollider?: R.Collider
  setNovaCutout: (active: boolean) => void
}

/**
 * Reusable solid raised terrain plateau / mesa builder:
 * - 4 solid `noCarve` perimeter cliff skirt walls (extending underground below y = 0 so adjacent ground craters never expose floating bottoms!)
 * - Seamless horizontal `carveFloorOnly` top terrain deck (`y = h - 0.018`, matching desert floor crater-rim offset 1:1!)
 * - Carvable `isFloor: true` top-deck Rapier colliders with `floorThickness` & `cliffRimMargin` so HE & Nova explosions
 *   carve real walkable 3D PBR craters into the hill top without EVER punching hollow holes through cliffs or exposing y = 0 sand!
 */
export function buildRaisedPlateau(opts: RaisedPlateauOptions): RaisedPlateauResult {
  const {
    parent,
    world,
    material,
    cx,
    cz,
    w,
    d,
    h,
    permanentColliders,
    carvableBoxes,
    ownedGeos,
  } = opts
  const t = Math.min(opts.skirtThickness ?? 1.2, w * 0.22, d * 0.22)
  const underground = opts.skirtUnderground ?? 2.6
  const cliffRimMargin = opts.cliffRimMargin ?? 1.45
  const topY = h - 0.018
  const floorBounds = {
    minX: cx - w * 0.5,
    maxX: cx + w * 0.5,
    minZ: cz - d * 0.5,
    maxZ: cz + d * 0.5,
  }

  // 1. Solid noCarve 4-wall vertical cliff skirt (tucked 6mm below topY, extending underground below y = 0!)
  const skirtGroup = group(parent)
  const visTop = topY - 0.006
  const visH = visTop + underground
  const visY = (visTop - underground) * 0.5
  const innerD = Math.max(0.2, d - 2 * t)
  box(skirtGroup, material, cx, visY, cz - d * 0.5 + t * 0.5, w, visH, t)
  box(skirtGroup, material, cx, visY, cz + d * 0.5 - t * 0.5, w, visH, t)
  box(skirtGroup, material, cx - w * 0.5 + t * 0.5, visY, cz, t, visH, innerD)
  box(skirtGroup, material, cx + w * 0.5 - t * 0.5, visY, cz, t, visH, innerD)
  bake(skirtGroup)
  skirtGroup.traverse((o) => {
    if (o instanceof T.Mesh) o.userData.noCarve = true
  })
  freezeStatic(skirtGroup)

  // Indestructible vertical cliff wall colliders (y in [0, h - 0.5]) sealing all 4 sides cleanly below the top floor deck
  const floorColH = Math.min(0.5, h * 0.35)
  const skirtColH = Math.max(0.2, h - floorColH)
  const skirtColY = skirtColH * 0.5
  const addSkirtCol = (sx: number, sz: number, sw: number, sd: number) => {
    const col = world.createCollider(
      R.ColliderDesc.cuboid(sw * 0.5, skirtColH * 0.5, sd * 0.5).setTranslation(sx, skirtColY, sz),
    )
    permanentColliders.push(col)
  }
  addSkirtCol(cx, cz - d * 0.5 + t * 0.5, w, t)
  addSkirtCol(cx, cz + d * 0.5 - t * 0.5, w, t)
  addSkirtCol(cx - w * 0.5 + t * 0.5, cz, t, innerD)
  addSkirtCol(cx + w * 0.5 - t * 0.5, cz, t, innerD)

  // 2. Seamless horizontal carveFloorOnly sandstone top deck at y = h - 0.018
  const topGeo = new T.PlaneGeometry(w, d)
  ownedGeos.push(topGeo)
  const topMat = material instanceof T.Material ? material : polymer(material, 0.88, 0.04)
  const topDeckMesh = new T.Mesh(topGeo, topMat)
  topDeckMesh.rotation.x = -Math.PI / 2
  topDeckMesh.position.set(cx, topY, cz)
  topDeckMesh.castShadow = false
  topDeckMesh.receiveShadow = true
  topDeckMesh.userData.carveFloorOnly = true
  parent.add(topDeckMesh)
  freezeStatic(topDeckMesh)

  let perforatedTopMesh: T.Mesh | null = null
  let centerFloorCollider: R.Collider | undefined
  const floorColY = h - floorColH * 0.5

  const addTopFloorCol = (
    fx: number,
    fz: number,
    fw: number,
    fd: number,
    isBase: boolean,
    pushPermanent: boolean,
  ) => {
    const col = world.createCollider(
      R.ColliderDesc.cuboid(fw * 0.5, floorColH * 0.5, fd * 0.5).setTranslation(fx, floorColY, fz),
    )
    if (pushPermanent) permanentColliders.push(col)
    carvableBoxes.push({
      collider: col,
      x: fx,
      y: floorColY,
      z: fz,
      w: fw,
      h: floorColH,
      d: fd,
      yaw: 0,
      isFloor: true,
      isBase,
      floorThickness: h,
      cliffRimMargin,
      floorBounds,
    })
    return col
  }

  if (opts.centerCutout) {
    const { halfX, halfZ, holeRadius } = opts.centerCutout
    // Perforated top deck for Nova orbital mega-crater cutout on this plateau
    const hw = w * 0.5
    const hd = d * 0.5
    const shape = new T.Shape()
    shape.moveTo(-hw, -hd)
    shape.lineTo(hw, -hd)
    shape.lineTo(hw, hd)
    shape.lineTo(-hw, hd)
    shape.closePath()
    const hole = new T.Path()
    hole.absarc(0, 0, holeRadius, 0, Math.PI * 2, true)
    shape.holes.push(hole)
    const perfGeo = new T.ShapeGeometry(shape, 56)
    const pos = perfGeo.attributes.position
    const uv = perfGeo.attributes.uv
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getX(i) + hw) / w, (pos.getY(i) + hd) / d)
    }
    uv.needsUpdate = true
    ownedGeos.push(perfGeo)
    perforatedTopMesh = new T.Mesh(perfGeo, topMat)
    perforatedTopMesh.rotation.x = -Math.PI / 2
    perforatedTopMesh.position.set(cx, topY, cz)
    perforatedTopMesh.castShadow = false
    perforatedTopMesh.receiveShadow = true
    perforatedTopMesh.visible = false
    perforatedTopMesh.userData.carveFloorOnly = true
    parent.add(perforatedTopMesh)
    freezeStatic(perforatedTopMesh)

    // Removable center top floor slab + 4 permanent perimeter apron floor slabs
    centerFloorCollider = addTopFloorCol(cx, cz, halfX * 2, halfZ * 2, true, false)
    const southD = hd - halfZ
    const northD = hd - halfZ
    const westW = hw - halfX
    const eastW = hw - halfX
    if (southD > 0.1) addTopFloorCol(cx, cz + halfZ + southD * 0.5, w, southD, false, true)
    if (northD > 0.1) addTopFloorCol(cx, cz - halfZ - northD * 0.5, w, northD, false, true)
    if (westW > 0.1) addTopFloorCol(cx - halfX - westW * 0.5, cz, westW, halfZ * 2, false, true)
    if (eastW > 0.1) addTopFloorCol(cx + halfX + eastW * 0.5, cz, eastW, halfZ * 2, false, true)
  } else {
    addTopFloorCol(cx, cz, w, d, false, true)
  }

  return {
    centerFloorCollider,
    setNovaCutout(active: boolean) {
      if (!perforatedTopMesh) return
      topDeckMesh.visible = !active
      perforatedTopMesh.visible = active
    },
  }
}
