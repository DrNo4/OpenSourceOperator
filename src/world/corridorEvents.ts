import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { V, box, cylinder, group, lit, metal, polymer, type Vec } from '../art'
import type { Effects } from '../effects'
import {
  OPEN_WORLD_BASE_BLUEPRINTS,
  OPEN_WORLD_BASE_MAP,
  sampleTerrainHeight,
} from './terrainField'

export type CrucibleOverchargeKind = 'focus_overdrive' | 'exotic_refill' | 'veteran_drop'

export type ActiveConvoy = {
  id: string
  fromBaseId: string
  targetBaseId: string
  startPos: Vec
  endPos: Vec
  progress: number
  distance: number
  speed: number
  pos: Vec
  yaw: number
  hp: number
  maxHp: number
  escortSpawned: boolean
  root: T.Group
  collider: R.Collider
  colliderHandle: number
  plumeL: T.Mesh
  plumeR: T.Mesh
  strobeMat: T.MeshBasicMaterial
  dustAccum: number
  smokeAccum: number
}

export type ActiveCrucibleDrop = {
  id: string
  label: string
  pos: Vec
  overcharge: CrucibleOverchargeKind
  descentT: number // 0..1 while plunging from orbit
  landed: boolean
  claimed: boolean
  interceptSpawned: boolean
  lifeRemaining: number
  root: T.Group
  podGroup: T.Group
  beamMesh: T.Mesh
  beamMat: T.MeshBasicMaterial
  ringMesh: T.Mesh
  ringMat: T.MeshBasicMaterial
}

export type ActiveDistressEvent = {
  id: string
  label: string
  pos: Vec
  hydrated: boolean
  resolved: boolean
  lifeRemaining: number
  alliesSquadId: string
  huntersSquadId: string
  root: T.Group
  shieldMesh: T.Mesh
  shieldMat: T.MeshBasicMaterial
  smokeAccum: number
}

export type ActiveMortarShell = {
  team: 'friendly' | 'enemy'
  startPos: Vec
  targetPos: Vec
  elapsed: number
  duration: number
  apexHeight: number
  blastRadius: number
  damage: number
  mesh: T.Mesh
  ring: T.Mesh
  ringMat: T.MeshBasicMaterial
}

export type ActiveRallyBeacon = {
  pos: Vec
  root: T.Group
  ringMesh: T.Mesh
  ringMat: T.MeshBasicMaterial
  beamMat: T.MeshBasicMaterial
}

export type CorridorEventCallbacks = {
  onSpawnConvoyEscort: (convoy: ActiveConvoy) => void
  onConvoyDestroyed: (convoy: ActiveConvoy) => void
  onConvoyArrived: (convoy: ActiveConvoy) => void
  onSpawnCrucibleInterceptors: (drop: ActiveCrucibleDrop) => void
  onCrucibleLanded: (drop: ActiveCrucibleDrop) => void
  onHydrateDistress: (ev: ActiveDistressEvent) => void
  onMortarImpact: (shell: ActiveMortarShell) => void
}

type DustDevil = {
  pos: Vec
  velX: number
  velZ: number
  anchorX: number
  anchorZ: number
  wanderR: number
  mesh: T.Mesh
  phase: number
}

const DEFAULT_GROUPS = 0xffffffff >>> 0

const CONVOY_CHASSIS_MAT = polymer(0x23272c, 0.56, 0.24)
const CONVOY_ARMOR_MAT = polymer(0x3b4036, 0.52, 0.18)
const CONVOY_STEEL_MAT = metal(0x525d66, 0.36, 0.8)
const CONVOY_CARGO_MAT = lit(0xffa428, 2.2)
const POD_CERAMIC_MAT = polymer(0x262a31, 0.42, 0.26)
const POD_GOLD_MAT = metal(0xd69a28, 0.28, 0.82)
const BEACON_CERAMIC_MAT = polymer(0xe0e8ee, 0.35, 0.18)
const BEACON_CARBON_MAT = polymer(0x1b232c, 0.48, 0.32)

// Curated scenic open-corridor drop spots for Crucible Drops & Distress Flares (clear of bases & POIs)
const CORRIDOR_EVENT_SPOTS: readonly { x: number; z: number; region: string }[] = [
  { x: -75, z: 275, region: 'SUNSTONE BASIN' },
  { x: 145, z: 180, region: 'EAST HIGHWAY' },
  { x: -115, z: 190, region: 'WEST APPROACH' },
  { x: 255, z: 5, region: 'ALKALI FLATS' },
  { x: -245, z: 175, region: 'REDROCK FOOTHILLS' },
  { x: 75, z: 25, region: 'CENTRAL VALLEY' },
  { x: -175, z: -85, region: 'REDROCK CANYON' },
  { x: 120, z: -65, region: 'REFINERY CORRIDOR' },
  { x: -115, z: -215, region: 'IRONSPINE PASS' },
  { x: 225, z: -240, region: 'NORTH ALKALI' },
]

const OVERCHARGE_ROTATION: readonly CrucibleOverchargeKind[] = [
  'focus_overdrive',
  'exotic_refill',
  'veteran_drop',
]

/**
 * Dynamic Corridor Event & Living Frontier Manager for Sector 06 (Redrock Expanse):
 * - Syndicate Armored Omnimatter Convoys traversing hostile highway links (hittable hover-hauler + escorts)
 * - Contested Orbital Crucible Drops plunging from orbit with tall amber sky-beams & temporary overcharges
 * - Pinned Aegis Distress Flares whose rescued veterans join your active assault army
 * - Telegraphed plasma-mortar shells (both hostile ridge fire & hijacked friendly support salvos)
 * - Deployable Forward Rally Beacon (field [F] resupply + staging anchor)
 * - Ambient drifting desert dust devils & distant frontline skirmish flare cues
 */
export class CorridorEventSystem {
  readonly root = new T.Group()
  convoys: ActiveConvoy[] = []
  crucibleDrops: ActiveCrucibleDrop[] = []
  distressEvents: ActiveDistressEvent[] = []
  mortarShells: ActiveMortarShell[] = []
  rallyBeacon: ActiveRallyBeacon | null = null

  private convoyByHandle = new Map<number, ActiveConvoy>()
  private dustDevils: DustDevil[] = []
  private dustDevilGeo: T.ConeGeometry
  private dustDevilMat: T.MeshBasicMaterial
  private sharedPlumeGeo: T.ConeGeometry
  private sharedShellGeo: T.SphereGeometry
  private sharedRingGeo: T.RingGeometry
  private ownedMats: T.Material[] = []
  private nextSeq = 1
  private overchargeIdx = 0
  private skirmishFlareTimer = 2.5

  constructor(
    parent: T.Object3D,
    private world: R.World,
  ) {
    this.root.name = 'openWorldCorridorEvents'
    parent.add(this.root)

    this.sharedPlumeGeo = new T.ConeGeometry(0.28, 1.8, 8, 1, true)
    this.sharedPlumeGeo.rotateX(Math.PI / 2)
    this.sharedPlumeGeo.translate(0, 0, 0.9)

    this.sharedShellGeo = new T.SphereGeometry(0.36, 10, 8)
    this.sharedRingGeo = new T.RingGeometry(0.75, 1.0, 24)
    this.sharedRingGeo.rotateX(-Math.PI / 2)

    // 4 ambient drifting desert dust devils across the 4 biomes
    this.dustDevilGeo = new T.ConeGeometry(3.4, 24, 12, 1, true)
    this.dustDevilGeo.rotateX(Math.PI) // narrow tip at ground, wide flaring funnel top
    this.dustDevilGeo.translate(0, 12, 0)
    this.dustDevilMat = new T.MeshBasicMaterial({
      color: 0xd49c68,
      transparent: true,
      opacity: 0.14,
      side: T.DoubleSide,
      depthWrite: false,
    })
    const anchors: readonly [number, number][] = [
      [-95, 290],
      [255, 115],
      [-235, -75],
      [115, -210],
    ]
    for (let i = 0; i < anchors.length; i++) {
      const [ax, az] = anchors[i]
      const m = new T.Mesh(this.dustDevilGeo, this.dustDevilMat)
      m.position.set(ax, sampleTerrainHeight(ax, az), az)
      m.castShadow = false
      m.receiveShadow = false
      m.userData.noCarve = true
      this.root.add(m)
      this.dustDevils.push({
        pos: m.position.clone(),
        velX: (i % 2 === 0 ? 1 : -1) * 2.4,
        velZ: (i < 2 ? -1 : 1) * 1.9,
        anchorX: ax,
        anchorZ: az,
        wanderR: 75,
        mesh: m,
        phase: i * 1.7,
      })
    }
  }

  lookupConvoyCollider(handle: number): ActiveConvoy | undefined {
    return this.convoyByHandle.get(handle)
  }

  isConvoyCollider(handle: number): boolean {
    return this.convoyByHandle.has(handle)
  }

  /** Spawn an Armored Syndicate Omnimatter Hover-Convoy along a road corridor between two bases. */
  spawnConvoy(fromBaseId: string, targetBaseId: string): ActiveConvoy | null {
    if (this.convoys.length >= 2) return null
    const a = OPEN_WORLD_BASE_MAP.get(fromBaseId)
    const b = OPEN_WORLD_BASE_MAP.get(targetBaseId)
    if (!a || !b) return null

    const id = `convoy_${this.nextSeq++}`
    const dx = b.x - a.x
    const dz = b.z - a.z
    const dist = Math.max(20, Math.hypot(dx, dz))
    const ux = dx / dist
    const uz = dz / dist
    // Start cleanly outside the source base perimeter (`+42m`) and stop outside target perimeter (`-42m`)
    const sx = a.x + ux * Math.min(44, dist * 0.22)
    const sz = a.z + uz * Math.min(44, dist * 0.22)
    const ex = b.x - ux * Math.min(44, dist * 0.22)
    const ez = b.z - uz * Math.min(44, dist * 0.22)
    const sy = sampleTerrainHeight(sx, sz) + 1.15
    const yaw = Math.atan2(ex - sx, ez - sz)

    const root = new T.Group()
    root.name = id
    root.position.set(sx, sy, sz)
    root.rotation.y = yaw
    this.root.add(root)

    // Sculpted Syndicate Armored Hover-Hauler (+Z forward)
    box(root, CONVOY_CHASSIS_MAT, 0, -0.15, 0, 2.5, 0.65, 5.8)
    box(root, CONVOY_ARMOR_MAT, 0, 0.55, 1.55, 2.2, 1.1, 2.1) // armored cab
    box(root, CONVOY_STEEL_MAT, 0, 0.25, -1.25, 2.35, 0.42, 3.0) // flatbed
    // Side hover-repulsor skirts
    for (const s of [-1, 1]) {
      box(root, CONVOY_STEEL_MAT, s * 1.4, -0.25, 0.2, 0.45, 0.52, 4.6)
      cylinder(root, CONVOY_CHASSIS_MAT, s * 0.95, 0.15, -2.95, 0.34, 0.95, 10).rotation.x = Math.PI / 2
    }
    // Glowing amber Omnimatter cargo canisters on flatbed
    for (const zOff of [-0.5, -1.45, -2.35]) {
      const tank = cylinder(root, CONVOY_CARGO_MAT, 0, 0.92, zOff, 0.42, 1.7, 10)
      tank.rotation.z = Math.PI / 2
      tank.castShadow = false
    }
    const strobeMat = lit(0xff3824, 2.8)
    this.ownedMats.push(strobeMat)
    box(root, strobeMat, 0, 1.32, 1.6, 0.9, 0.24, 0.32).castShadow = false

    const plumeMat = new T.MeshBasicMaterial({
      color: new T.Color(0xff6b24).multiplyScalar(2.4),
      transparent: true,
      opacity: 0.72,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
    this.ownedMats.push(plumeMat)
    const plumeL = new T.Mesh(this.sharedPlumeGeo, plumeMat)
    plumeL.position.set(-0.95, 0.15, -3.45)
    plumeL.rotation.y = Math.PI
    const plumeR = new T.Mesh(this.sharedPlumeGeo, plumeMat)
    plumeR.position.set(0.95, 0.15, -3.45)
    plumeR.rotation.y = Math.PI
    root.add(plumeL, plumeR)

    root.traverse((o) => {
      o.userData.noCarve = true
    })

    const q = { x: 0, y: Math.sin(yaw * 0.5), z: 0, w: Math.cos(yaw * 0.5) }
    const collider = this.world.createCollider(
      R.ColliderDesc.cuboid(1.55, 1.05, 3.0)
        .setTranslation(sx, sy + 0.2, sz)
        .setRotation(q),
    )
    collider.setCollisionGroups(DEFAULT_GROUPS)
    collider.setSolverGroups(DEFAULT_GROUPS)
    this.world.propagateModifiedBodyPositionsToColliders()

    const convoy: ActiveConvoy = {
      id,
      fromBaseId,
      targetBaseId,
      startPos: new V(sx, sy, sz),
      endPos: new V(ex, sampleTerrainHeight(ex, ez) + 1.15, ez),
      progress: 0,
      distance: Math.max(20, Math.hypot(ex - sx, ez - sz)),
      speed: 11.2,
      pos: new V(sx, sy, sz),
      yaw,
      hp: 260,
      maxHp: 260,
      escortSpawned: false,
      root,
      collider,
      colliderHandle: collider.handle,
      plumeL,
      plumeR,
      strobeMat,
      dustAccum: 0,
      smokeAccum: 0,
    }
    this.convoys.push(convoy)
    this.convoyByHandle.set(collider.handle, convoy)
    return convoy
  }

  /** Apply damage to an active Syndicate Convoy; returns true if destroyed by this hit! */
  damageConvoy(convoy: ActiveConvoy, dmg: number, fx?: Effects): boolean {
    if (convoy.hp <= 0) return false
    convoy.hp = Math.max(0, convoy.hp - dmg)
    if (fx) {
      fx.burst(convoy.pos.clone().add(new V(0, 0.7, 0)), 0xffaa38, 8, 7.5)
    }
    return convoy.hp <= 0
  }

  removeConvoy(convoy: ActiveConvoy) {
    const idx = this.convoys.indexOf(convoy)
    if (idx >= 0) this.convoys.splice(idx, 1)
    this.convoyByHandle.delete(convoy.colliderHandle)
    this.world.removeCollider(convoy.collider, false)
    this.root.remove(convoy.root)
  }

  /** Pick a scenic open-corridor spot reasonably close to the player (or random if none near). */
  pickCorridorSpot(preferNear?: Vec, minDist = 0): { x: number; z: number; region: string } {
    if (preferNear) {
      const candidates =
        minDist > 0
          ? CORRIDOR_EVENT_SPOTS.filter(
              (s) => Math.hypot(s.x - preferNear.x, s.z - preferNear.z) >= minDist,
            )
          : CORRIDOR_EVENT_SPOTS
      const pool = candidates.length > 0 ? candidates : CORRIDOR_EVENT_SPOTS
      const targetDist = Math.max(205, minDist + 35)
      const scored = pool
        .map((s) => {
          const d = Math.hypot(s.x - preferNear.x, s.z - preferNear.z)
          // Prefer horizon distance so player spots the sky-beam/flare and rides in cleanly without pop-in!
          const score = Math.abs(d - targetDist) + Math.random() * 65
          return { s, score }
        })
        .sort((a, b) => a.score - b.score)
      return scored[0].s
    }
    return CORRIDOR_EVENT_SPOTS[Math.floor(Math.random() * CORRIDOR_EVENT_SPOTS.length)]
  }

  /** Launch a Contested Orbital Crucible Drop Pod into no-man's-land with tall amber sky-beam! */
  spawnCrucibleDrop(targetSpot?: { x: number; z: number; region?: string }): ActiveCrucibleDrop | null {
    if (this.crucibleDrops.length >= 1) return null
    const spot = targetSpot ?? this.pickCorridorSpot()
    const gy = sampleTerrainHeight(spot.x, spot.z)
    const id = `crucible_${this.nextSeq++}`
    const overcharge = OVERCHARGE_ROTATION[this.overchargeIdx++ % OVERCHARGE_ROTATION.length]

    const root = new T.Group()
    root.name = id
    root.position.set(spot.x, gy, spot.z)
    this.root.add(root)

    const podGroup = new T.Group()
    podGroup.position.set(0, 145, 0)
    root.add(podGroup)
    cylinder(podGroup, POD_CERAMIC_MAT, 0, 1.35, 0, 1.05, 2.7, 8)
    cylinder(podGroup, POD_GOLD_MAT, 0, 2.75, 0, 0.72, 0.55, 8)
    const coreBand = cylinder(podGroup, CONVOY_CARGO_MAT, 0, 1.4, 0, 1.12, 0.42, 8)
    coreBand.castShadow = false

    // Tall pulsing amber sky-column visible from 500m+ across the desert!
    const beamMat = new T.MeshBasicMaterial({
      color: 0xffb838,
      transparent: true,
      opacity: 0.24,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
    this.ownedMats.push(beamMat)
    const beamGeo = new T.CylinderGeometry(0.45, 1.35, 125, 12, 1, true)
    const beamMesh = new T.Mesh(beamGeo, beamMat)
    beamMesh.position.y = 62.5
    beamMesh.castShadow = false
    root.add(beamMesh)

    const ringMat = new T.MeshBasicMaterial({
      color: 0xffc848,
      transparent: true,
      opacity: 0.78,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
    this.ownedMats.push(ringMat)
    const ringMesh = new T.Mesh(this.sharedRingGeo, ringMat)
    ringMesh.position.y = 0.12
    ringMesh.scale.setScalar(3.8)
    root.add(ringMesh)

    root.traverse((o) => {
      o.userData.noCarve = true
    })

    const drop: ActiveCrucibleDrop = {
      id,
      label: `ORBITAL CRUCIBLE DROP · ${spot.region ?? 'CORRIDOR'}`,
      pos: new V(spot.x, gy, spot.z),
      overcharge,
      descentT: 0,
      landed: false,
      claimed: false,
      interceptSpawned: false,
      lifeRemaining: 210,
      root,
      podGroup,
      beamMesh,
      beamMat,
      ringMesh,
      ringMat,
    }
    this.crucibleDrops.push(drop)
    return drop
  }

  claimCrucibleDrop(dropId: string, fx?: Effects): ActiveCrucibleDrop | null {
    const idx = this.crucibleDrops.findIndex((d) => d.id === dropId && d.landed && !d.claimed)
    if (idx < 0) return null
    const drop = this.crucibleDrops[idx]
    drop.claimed = true
    if (fx) {
      fx.burst(drop.pos.clone().add(new V(0, 1.5, 0)), 0xffc848, 32, 10.5)
    }
    this.removeCrucibleDrop(drop)
    return drop
  }

  removeCrucibleDrop(drop: ActiveCrucibleDrop) {
    const idx = this.crucibleDrops.indexOf(drop)
    if (idx >= 0) this.crucibleDrops.splice(idx, 1)
    drop.beamMesh.geometry.dispose()
    this.root.remove(drop.root)
  }

  /** Spawn a Pinned Aegis Distress Flare event in a desert corridor. */
  spawnDistressEvent(targetSpot?: { x: number; z: number; region?: string }): ActiveDistressEvent | null {
    if (this.distressEvents.length >= 1) return null
    const spot = targetSpot ?? this.pickCorridorSpot()
    const gy = sampleTerrainHeight(spot.x, spot.z)
    const seq = this.nextSeq++
    const id = `distress_${seq}`

    const root = new T.Group()
    root.name = id
    root.position.set(spot.x, gy, spot.z)
    this.root.add(root)

    // Flickering cyan hard-light tactical shelter dome protecting the pinned Aegis squad
    const shieldMat = new T.MeshBasicMaterial({
      color: 0x4cf4ff,
      transparent: true,
      opacity: 0.18,
      wireframe: false,
      side: T.DoubleSide,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
    this.ownedMats.push(shieldMat)
    const shieldGeo = new T.SphereGeometry(4.2, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)
    const shieldMesh = new T.Mesh(shieldGeo, shieldMat)
    shieldMesh.castShadow = false
    root.add(shieldMesh)

    const flareBeacon = lit(0x4cf4ff, 2.8)
    this.ownedMats.push(flareBeacon)
    box(root, flareBeacon, 0, 0.35, 0, 0.42, 0.7, 0.42).castShadow = false
    root.traverse((o) => {
      o.userData.noCarve = true
    })

    const ev: ActiveDistressEvent = {
      id,
      label: `AEGIS DISTRESS FLARE · ${spot.region ?? 'BADLANDS'}`,
      pos: new V(spot.x, gy, spot.z),
      hydrated: false,
      resolved: false,
      lifeRemaining: 240,
      alliesSquadId: `${id}_allies`,
      huntersSquadId: `${id}_hunters`,
      root,
      shieldMesh,
      shieldMat,
      smokeAccum: 0,
    }
    this.distressEvents.push(ev)
    return ev
  }

  removeDistressEvent(ev: ActiveDistressEvent) {
    const idx = this.distressEvents.indexOf(ev)
    if (idx >= 0) this.distressEvents.splice(idx, 1)
    ev.shieldMesh.geometry.dispose()
    this.root.remove(ev.root)
  }

  /** Launch a telegraphed arcing plasma-mortar shell (hostile warning fire or hijacked friendly support!). */
  launchMortarShell(
    team: 'friendly' | 'enemy',
    startPos: Vec,
    targetPos: Vec,
    duration = 2.35,
    blastRadius = 7.5,
    damage = 95,
  ) {
    const colHex = team === 'friendly' ? 0x4cf4ff : 0xff4628
    const shellMat = new T.MeshBasicMaterial({
      color: new T.Color(colHex).multiplyScalar(3.0),
      toneMapped: false,
    })
    const ringMat = new T.MeshBasicMaterial({
      color: colHex,
      transparent: true,
      opacity: 0.72,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
    this.ownedMats.push(shellMat, ringMat)

    const mesh = new T.Mesh(this.sharedShellGeo, shellMat)
    mesh.position.copy(startPos)
    mesh.castShadow = false
    mesh.userData.noCarve = true
    this.root.add(mesh)

    const ring = new T.Mesh(this.sharedRingGeo, ringMat)
    ring.position.set(targetPos.x, targetPos.y + 0.14, targetPos.z)
    ring.scale.setScalar(blastRadius * 0.65)
    ring.castShadow = false
    ring.userData.noCarve = true
    this.root.add(ring)

    this.mortarShells.push({
      team,
      startPos: startPos.clone(),
      targetPos: targetPos.clone(),
      elapsed: 0,
      duration,
      apexHeight: Math.max(26, startPos.distanceTo(targetPos) * 0.34),
      blastRadius,
      damage,
      mesh,
      ring,
      ringMat,
    })
  }

  /** Deploy (or relocate) the player's Forward Rally Beacon on open desert terrain! */
  deployRallyBeacon(wx: number, wz: number, fx?: Effects): ActiveRallyBeacon {
    if (this.rallyBeacon) {
      if (fx) fx.burst(this.rallyBeacon.pos.clone().add(new V(0, 1.2, 0)), 0x4cf4ff, 18, 7.0)
      this.clearRallyBeacon()
    }
    const gy = sampleTerrainHeight(wx, wz)
    const root = new T.Group()
    root.name = 'aegisRallyBeacon'
    root.position.set(wx, gy, wz)
    this.root.add(root)

    // Ceramic tripod plinth + field ammo crate + pulsing cyan staging ring + sky relay mast
    cylinder(root, BEACON_CARBON_MAT, 0, 0.22, 0, 1.35, 0.44, 8)
    cylinder(root, BEACON_CERAMIC_MAT, 0, 1.85, 0, 0.22, 3.2, 8)
    box(root, BEACON_CERAMIC_MAT, 1.35, 0.48, 0.3, 1.1, 0.85, 0.72) // field resupply crate!
    const beamMat = new T.MeshBasicMaterial({
      color: 0x4cf4ff,
      transparent: true,
      opacity: 0.26,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
    const ringMat = new T.MeshBasicMaterial({
      color: 0x4cf4ff,
      transparent: true,
      opacity: 0.72,
      side: T.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    })
    this.ownedMats.push(beamMat, ringMat)
    const beam = new T.Mesh(new T.CylinderGeometry(0.16, 0.45, 58, 8, 1, true), beamMat)
    beam.position.y = 31
    beam.castShadow = false
    root.add(beam)
    const ringMesh = new T.Mesh(this.sharedRingGeo, ringMat)
    ringMesh.position.y = 0.12
    ringMesh.scale.setScalar(4.4)
    root.add(ringMesh)

    root.traverse((o) => {
      o.userData.noCarve = true
    })

    this.rallyBeacon = {
      pos: new V(wx, gy, wz),
      root,
      ringMesh,
      ringMat,
      beamMat,
    }
    if (fx) fx.burst(new V(wx, gy + 1.2, wz), 0x4cf4ff, 26, 9.0)
    return this.rallyBeacon
  }

  clearRallyBeacon() {
    if (!this.rallyBeacon) return
    this.rallyBeacon.root.traverse((o) => {
      if (o instanceof T.Mesh && o.geometry !== this.sharedRingGeo) o.geometry.dispose()
    })
    this.root.remove(this.rallyBeacon.root)
    this.rallyBeacon = null
  }

  /** Step all active corridor events, mortar shells, dust devils & horizon skirmish flare cues. */
  update(
    dt: number,
    time: number,
    playerPos: Vec,
    skirmishes: readonly { x: number; z: number }[],
    fx: Effects,
    cb: CorridorEventCallbacks,
  ) {
    if (dt <= 0) return

    // 1. Update ambient desert dust devils
    for (let i = 0; i < this.dustDevils.length; i++) {
      const dd = this.dustDevils[i]
      dd.pos.x += dd.velX * dt
      dd.pos.z += dd.velZ * dt
      const ox = dd.pos.x - dd.anchorX
      const oz = dd.pos.z - dd.anchorZ
      if (ox * ox + oz * oz > dd.wanderR * dd.wanderR) {
        dd.velX = -ox * 0.04 + Math.sin(time + dd.phase) * 1.4
        dd.velZ = -oz * 0.04 + Math.cos(time + dd.phase) * 1.4
      }
      dd.pos.y = sampleTerrainHeight(dd.pos.x, dd.pos.z)
      dd.mesh.position.copy(dd.pos)
      dd.mesh.rotation.y = time * 2.4 + dd.phase
      const sway = Math.sin(time * 0.9 + dd.phase) * 0.07
      dd.mesh.rotation.z = sway
    }

    // 2. Distant frontline skirmish flare/tracer pops so action between bases is visible across the horizon!
    if (skirmishes.length > 0) {
      this.skirmishFlareTimer -= dt
      if (this.skirmishFlareTimer <= 0) {
        this.skirmishFlareTimer = 2.6 + Math.random() * 2.2
        const sk = skirmishes[Math.floor(Math.random() * skirmishes.length)]
        const d = Math.hypot(sk.x - playerPos.x, sk.z - playerPos.z)
        if (d > 110 && d < 580) {
          const sy = sampleTerrainHeight(sk.x, sk.z) + 2.5
          fx.burst(new V(sk.x, sy, sk.z), Math.random() > 0.5 ? 0xff7a28 : 0x4cf4ff, 10, 14)
          fx.smoke(new V(sk.x, sy + 1.5, sk.z), new V(0, 3.2, 0), {
            color: 0x383430,
            size: 2.2,
            grow: 2.6,
            life: 3.2,
            opacity: 0.34,
          })
        }
      }
    }

    // 3. Step Syndicate Hover-Convoys
    let convoyMoved = false
    for (let i = this.convoys.length - 1; i >= 0; i--) {
      const c = this.convoys[i]
      if (c.hp <= 0) {
        fx.barrelExplosionVfx(c.pos.clone())
        fx.burst(c.pos.clone().add(new V(0, 1.0, 0)), 0xffaa38, 42, 13.5)
        this.removeConvoy(c)
        cb.onConvoyDestroyed(c)
        continue
      }
      c.progress += (c.speed * dt) / c.distance
      if (c.progress >= 1.0) {
        this.removeConvoy(c)
        cb.onConvoyArrived(c)
        continue
      }
      const nx = c.startPos.x + (c.endPos.x - c.startPos.x) * c.progress
      const nz = c.startPos.z + (c.endPos.z - c.startPos.z) * c.progress
      const gy = sampleTerrainHeight(nx, nz)
      const ny = gy + 1.15 + Math.sin(time * 4.5 + i) * 0.08
      c.pos.set(nx, ny, nz)
      c.root.position.copy(c.pos)
      c.collider.setTranslation({ x: nx, y: ny + 0.2, z: nz })
      convoyMoved = true

      const pulse = 1.6 + 1.2 * Math.sin(time * 9.0)
      c.strobeMat.color.setHex(0xff3824).multiplyScalar(pulse)
      const pSc = 0.9 + 0.25 * Math.sin(time * 24.0)
      c.plumeL.scale.set(1, 1, pSc)
      c.plumeR.scale.set(1, 1, pSc)

      // Visible trailing desert dust plume & damage smoke
      const distPlayer = Math.hypot(nx - playerPos.x, nz - playerPos.z)
      if (distPlayer < 360) {
        c.dustAccum += dt
        if (c.dustAccum >= 0.22) {
          c.dustAccum = 0
          fx.smoke(new V(nx - Math.sin(c.yaw) * 3.2, gy + 0.5, nz - Math.cos(c.yaw) * 3.2), new V(0, 1.35, 0), {
            color: 0xc89a68,
            size: 1.5,
            grow: 1.9,
            life: 1.6,
            opacity: 0.34,
          })
        }
        if (c.hp < c.maxHp * 0.6) {
          c.smokeAccum += dt
          if (c.smokeAccum >= 0.26) {
            c.smokeAccum = 0
            fx.smoke(c.pos.clone().add(new V(0, 0.9, 0)), new V(0, 2.2, 0), {
              color: 0x262220,
              size: 1.15,
              grow: 1.5,
              life: 1.4,
              opacity: 0.48,
            })
          }
        }
      }

      if (!c.escortSpawned && (distPlayer <= 195 || c.hp < c.maxHp)) {
        c.escortSpawned = true
        cb.onSpawnConvoyEscort(c)
      }
    }
    if (convoyMoved) {
      this.world.propagateModifiedBodyPositionsToColliders()
    }

    // 4. Step Orbital Crucible Drops
    for (let i = this.crucibleDrops.length - 1; i >= 0; i--) {
      const d = this.crucibleDrops[i]
      if (!d.landed) {
        d.descentT = Math.min(1, d.descentT + dt / 2.4)
        const ease = 1 - Math.pow(1 - d.descentT, 3)
        d.podGroup.position.y = (1 - ease) * 145
        d.beamMat.opacity = 0.22 + (1 - d.descentT) * 0.28
        if (d.descentT >= 1) {
          d.landed = true
          d.podGroup.position.y = 0
          fx.barrelExplosionVfx(d.pos.clone().add(new V(0, 0.4, 0)))
          fx.burst(d.pos.clone().add(new V(0, 1.0, 0)), 0xffc848, 34, 12.0)
          cb.onCrucibleLanded(d)
        }
      } else {
        d.lifeRemaining -= dt
        d.beamMat.opacity = 0.16 + 0.1 * Math.sin(time * 3.8)
        d.ringMat.opacity = 0.52 + 0.28 * Math.sin(time * 5.2)
        const rSc = 3.6 + 0.35 * Math.sin(time * 3.2)
        d.ringMesh.scale.setScalar(rSc)
        if (!d.interceptSpawned && Math.hypot(d.pos.x - playerPos.x, d.pos.z - playerPos.z) <= 235) {
          d.interceptSpawned = true
          cb.onSpawnCrucibleInterceptors(d)
        }
        if (d.lifeRemaining <= 0) {
          this.removeCrucibleDrop(d)
        }
      }
    }

    // 5. Step Distress Flares
    for (let i = this.distressEvents.length - 1; i >= 0; i--) {
      const ev = this.distressEvents[i]
      ev.lifeRemaining -= dt
      ev.shieldMat.opacity = 0.12 + 0.08 * Math.sin(time * 6.5)
      ev.smokeAccum += dt
      if (ev.smokeAccum >= 0.42 && Math.hypot(ev.pos.x - playerPos.x, ev.pos.z - playerPos.z) < 420) {
        ev.smokeAccum = 0
        fx.smoke(ev.pos.clone().add(new V(0, 0.8, 0)), new V(0.35, 3.6, 0), {
          color: 0x48d8ee,
          size: 1.4,
          grow: 2.2,
          life: 2.8,
          opacity: 0.36,
        })
      }
      if (!ev.hydrated && Math.hypot(ev.pos.x - playerPos.x, ev.pos.z - playerPos.z) <= 215) {
        ev.hydrated = true
        cb.onHydrateDistress(ev)
      }
      if (ev.lifeRemaining <= 0 || ev.resolved) {
        this.removeDistressEvent(ev)
      }
    }

    // 6. Step Telegraphed Mortar Shells
    for (let i = this.mortarShells.length - 1; i >= 0; i--) {
      const s = this.mortarShells[i]
      s.elapsed += dt
      const u = Math.min(1, s.elapsed / s.duration)
      const x = s.startPos.x + (s.targetPos.x - s.startPos.x) * u
      const z = s.startPos.z + (s.targetPos.z - s.startPos.z) * u
      const baseY = s.startPos.y + (s.targetPos.y - s.startPos.y) * u
      const arcY = 4 * s.apexHeight * u * (1 - u)
      s.mesh.position.set(x, baseY + arcY, z)
      // Shrink warning ring tightly onto impact zone as shell approaches!
      const ringScale = s.blastRadius * (0.35 + (1 - u) * 0.65)
      s.ring.scale.setScalar(ringScale)
      s.ringMat.opacity = 0.42 + u * 0.52

      if (u >= 1) {
        this.root.remove(s.mesh)
        this.root.remove(s.ring)
        this.mortarShells.splice(i, 1)
        cb.onMortarImpact(s)
      }
    }

    // 7. Animate Forward Rally Beacon
    if (this.rallyBeacon) {
      this.rallyBeacon.ringMat.opacity = 0.48 + 0.28 * Math.sin(time * 4.2)
      this.rallyBeacon.beamMat.opacity = 0.16 + 0.1 * Math.sin(time * 3.0)
    }
  }

  clear() {
    while (this.convoys.length > 0) this.removeConvoy(this.convoys[0])
    while (this.crucibleDrops.length > 0) this.removeCrucibleDrop(this.crucibleDrops[0])
    while (this.distressEvents.length > 0) this.removeDistressEvent(this.distressEvents[0])
    for (const s of this.mortarShells) {
      this.root.remove(s.mesh)
      this.root.remove(s.ring)
    }
    this.mortarShells.length = 0
    this.clearRallyBeacon()
  }

  dispose() {
    this.clear()
    for (const dd of this.dustDevils) this.root.remove(dd.mesh)
    this.dustDevils.length = 0
    this.dustDevilGeo.dispose()
    this.dustDevilMat.dispose()
    this.sharedPlumeGeo.dispose()
    this.sharedShellGeo.dispose()
    this.sharedRingGeo.dispose()
    for (const m of this.ownedMats) m.dispose()
    this.ownedMats.length = 0
    this.root.parent?.remove(this.root)
  }
}
