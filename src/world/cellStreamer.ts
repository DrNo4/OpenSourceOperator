import type R from '@dimforge/rapier3d-compat'
import type { Vec } from '../art'
import type { DestructibleEnvironment } from '../destructibles'
import type { BaseCraterStyle, CaptureVisualState } from '../sector'
import type { BaseOwnership, StrongholdSystem } from '../stronghold'
import type { BuiltBaseCell, BuiltMinorPoiCell } from './baseTemplates'
import type { BuiltCorridorLandmarkCell } from './corridorLandmarks'
import type { TerrainChunkManager, TerrainCutoutCircle } from './terrainChunks'

const DEFAULT_GROUPS = 0xffffffff >>> 0

const BASE_STREAM_IN = 285
const BASE_STREAM_OUT = 350
const POI_STREAM_IN = 215
const POI_STREAM_OUT = 265
const LANDMARK_STREAM_IN = 245
const LANDMARK_STREAM_OUT = 305

export type CellStreamerStats = {
  basesHydrated: number
  basesTotal: number
  poisHydrated: number
  poisTotal: number
  landmarksHydrated: number
  landmarksTotal: number
}

/**
 * Industry-Standard POI / Base Cell Streamer with HLOD Proxies & Hysteresis:
 * - Distant bases (`> 350m`) render as 1-draw-call HLOD silhouettes + glowing faction beacons with ZERO Rapier colliders!
 * - Approaching within `<= 285m` smoothly hydrates full geometry, colliders, turrets, subsystems, barriers, and glass!
 * - Budgeted to max 1 base + 2 minor POIs per frame to guarantee zero traversal hitches.
 * - Owns per-base cratering (`craterBaseAt`) and full Nanite base restoration (`restoreBaseAt`) seamlessly across both
 *   hydrated and dehydrated cells!
 */
export class PoiCellStreamer {
  private baseById = new Map<string, BuiltBaseCell>()
  private poiById = new Map<string, BuiltMinorPoiCell>()
  private poiTargetByHandle = new Map<number, BuiltMinorPoiCell>()
  private landmarkById = new Map<string, BuiltCorridorLandmarkCell>()
  private relayByHandle = new Map<number, BuiltCorridorLandmarkCell>()
  private allBaseIntactHandles = new Set<number>()
  private lastAnimTime = 0
  private readonly _smokePointsOut: Vec[] = []
  onBaseStreamChanged?: (base: BuiltBaseCell, showIntact: boolean, cratered: boolean) => void
  onPoiStreamChanged?: (poi: BuiltMinorPoiCell, streamed: boolean) => void
  onLandmarkStreamChanged?: (landmark: BuiltCorridorLandmarkCell, streamed: boolean) => void
  onBaseGeometryChanged?: (base: BuiltBaseCell) => void

  constructor(
    private world: R.World,
    readonly bases: BuiltBaseCell[],
    readonly pois: BuiltMinorPoiCell[],
    private terrain: TerrainChunkManager,
    private stronghold: StrongholdSystem,
    private destructibles: DestructibleEnvironment,
    readonly landmarks: BuiltCorridorLandmarkCell[] = [],
  ) {
    for (const b of bases) {
      this.baseById.set(b.id, b)
      for (const h of b.intactColliderHandles) this.allBaseIntactHandles.add(h)
      // Initially disable subsystems/turrets/destructibles until streamed in
      this.stronghold.setBaseStreamedEnabled(b.id, false)
      if (b.blueprint.tier > 0) {
        this.destructibles.setZoneStreamedEnabled(b.center, b.radius + 14, false)
      }
    }
    for (const p of pois) {
      this.poiById.set(p.blueprint.id, p)
      if (p.targetCoreHandle >= 0) this.poiTargetByHandle.set(p.targetCoreHandle, p)
    }
    for (const l of landmarks) {
      this.landmarkById.set(l.id, l)
      if (l.relayCoreHandle >= 0) this.relayByHandle.set(l.relayCoreHandle, l)
    }
  }

  getBase(id: string): BuiltBaseCell | undefined {
    return this.baseById.get(id)
  }

  getPoi(id: string): BuiltMinorPoiCell | undefined {
    return this.poiById.get(id)
  }

  lookupPoiTargetColliderHandle(handle: number): BuiltMinorPoiCell | undefined {
    return this.poiTargetByHandle.get(handle)
  }

  getLandmark(id: string): BuiltCorridorLandmarkCell | undefined {
    return this.landmarkById.get(id)
  }

  lookupRelayColliderHandle(handle: number): BuiltCorridorLandmarkCell | undefined {
    return this.relayByHandle.get(handle)
  }

  isBaseColliderHandle(handle: number): boolean {
    return this.allBaseIntactHandles.has(handle)
  }

  private setColliders(cols: readonly R.Collider[], enabled: boolean) {
    const grp = enabled ? DEFAULT_GROUPS : 0
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i]
      c.setCollisionGroups(grp)
      c.setSolverGroups(grp)
      c.setEnabled(enabled)
    }
  }

  private applyBaseStreamVisuals(b: BuiltBaseCell, streamed: boolean) {
    b.streamed = streamed
    b.hlodRoot.visible = !streamed
    const isHome = b.blueprint.tier === 0

    if (!streamed) {
      b.slabGroup.visible = false
      b.intactRoot.visible = false
      b.ruinsRoot.visible = false
      b.novaRuinsRoot.visible = false
      this.setColliders(b.intactColliders, false)
      this.setColliders(b.ruinsColliders, false)
      this.setColliders(b.novaRuinsColliders, false)
      if (b.resupplyConsole) b.resupplyConsole.root.visible = false
      if (b.resupplyCollider) this.setColliders([b.resupplyCollider], false)
      if (b.returnConsole) b.returnConsole.root.visible = false
      if (b.returnCollider) this.setColliders([b.returnCollider], false)
      this.stronghold.setBaseStreamedEnabled(b.id, false, true)
      if (!isHome) {
        this.destructibles.setZoneStreamedEnabled(b.center, b.radius + 14, false)
      }
      this.onBaseStreamChanged?.(b, false, b.cratered)
      return
    }

    // Hydrated! Show intact vs JDAM ruins vs Nova obsidian crater matching live state
    const showIntact = !b.cratered
    const showJdam = b.cratered && b.craterStyle === 'jdam'
    const showNova = b.cratered && b.craterStyle === 'nova'

    b.slabGroup.visible = showIntact
    b.intactRoot.visible = showIntact
    b.ruinsRoot.visible = showJdam
    b.novaRuinsRoot.visible = showNova

    this.setColliders(b.intactColliders, showIntact)
    this.setColliders(b.ruinsColliders, showJdam)
    this.setColliders(b.novaRuinsColliders, showNova)

    const showResupply = (isHome || b.ownership === 'friendly') && !b.cratered
    if (b.resupplyConsole) b.resupplyConsole.root.visible = showResupply
    if (b.resupplyCollider) this.setColliders([b.resupplyCollider], showResupply)
    if (b.returnConsole) b.returnConsole.root.visible = isHome
    if (b.returnCollider) this.setColliders([b.returnCollider], isHome)

    this.stronghold.setBaseStreamedEnabled(b.id, true, true)
    if (!isHome) {
      this.destructibles.setZoneStreamedEnabled(b.center, b.radius + 14, !b.cratered)
    }
    this.onBaseStreamChanged?.(b, showIntact, b.cratered)
  }

  private applyPoiStream(p: BuiltMinorPoiCell, streamed: boolean) {
    p.streamed = streamed
    p.hlodRoot.visible = !streamed
    const showRuins = streamed && p.targetDestroyed && !!p.ruinRoot
    p.intactRoot.visible = streamed && !showRuins
    if (p.ruinRoot) p.ruinRoot.visible = showRuins
    this.setColliders(p.colliders, streamed)
    if (p.targetCoreCollider) {
      this.setColliders([p.targetCoreCollider], streamed && !p.targetDestroyed)
    }
    this.onPoiStreamChanged?.(p, streamed && !showRuins)
  }

  setPoiTargetDestroyed(poiId: string, destroyed: boolean) {
    const p = this.poiById.get(poiId)
    if (!p || !p.targetCoreCollider) return
    p.targetDestroyed = destroyed
    if (!destroyed) p.targetHp = p.targetMaxHp
    if (destroyed) p.cleared = true
    const hex = destroyed
      ? 0x3cf296
      : p.blueprint.kind === 'field_harvester'
        ? 0xff9830
        : 0xff4632
    p.beaconMat.color.setHex(hex).multiplyScalar(destroyed ? 1.1 : 2.3)
    p.hlodBeaconMat.color.setHex(hex).multiplyScalar(destroyed ? 1.0 : 2.4)
    this.applyPoiStream(p, p.streamed)
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  private applyLandmarkStream(l: BuiltCorridorLandmarkCell, streamed: boolean) {
    l.streamed = streamed
    l.hlodRoot.visible = !streamed
    const showRuins = streamed && l.relayDestroyed && !!l.ruinRoot
    l.intactRoot.visible = streamed && !showRuins
    if (l.ruinRoot) l.ruinRoot.visible = showRuins
    this.setColliders(l.colliders, streamed)
    if (l.relayCoreCollider) {
      this.setColliders([l.relayCoreCollider], streamed && !l.relayDestroyed)
    }
    this.onLandmarkStreamChanged?.(l, streamed && !showRuins)
  }

  setLandmarkRelayDestroyed(landmarkId: string, destroyed: boolean) {
    const l = this.landmarkById.get(landmarkId)
    if (!l || (l.blueprint.kind !== 'relay_pylon' && l.blueprint.kind !== 'clone_outpost')) return
    l.relayDestroyed = destroyed
    if (!destroyed) l.relayHp = l.relayMaxHp
    const hex = destroyed ? 0x3cf296 : l.blueprint.kind === 'clone_outpost' ? 0xff5a28 : 0xff4228
    l.beaconMat.color.setHex(hex).multiplyScalar(destroyed ? 1.1 : 2.3)
    l.hlodBeaconMat.color.setHex(hex).multiplyScalar(destroyed ? 1.0 : 2.5)
    this.applyLandmarkStream(l, l.streamed)
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  /** Update streaming state for all bases, minor POIs & corridor landmarks around `focusPos`. */
  update(
    focusPos: Vec,
    forceIds?: ReadonlySet<string>,
    forceFull = false,
    urgentForceIds?: ReadonlySet<string>,
  ) {
    let baseBudget = forceFull ? 999 : 1
    let poiBudget = forceFull ? 999 : 2
    let landmarkBudget = forceFull ? 999 : 2
    let physicsDirty = false

    for (const b of this.bases) {
      const d = Math.hypot(b.center.x - focusPos.x, b.center.z - focusPos.z)
      const urgent = !!urgentForceIds?.has(b.id)
      const forced = urgent || !!forceIds?.has(b.id)
      if (!b.streamed && (d <= BASE_STREAM_IN || urgent || (forced && d <= 420))) {
        if (baseBudget > 0 || d < 160 || urgent) {
          this.applyBaseStreamVisuals(b, true)
          baseBudget--
          physicsDirty = true
        }
      } else if (b.streamed && d > BASE_STREAM_OUT && !forced) {
        this.applyBaseStreamVisuals(b, false)
        physicsDirty = true
      }
    }

    for (const p of this.pois) {
      const d = Math.hypot(p.center.x - focusPos.x, p.center.z - focusPos.z)
      if (!p.streamed && d <= POI_STREAM_IN && poiBudget > 0) {
        this.applyPoiStream(p, true)
        poiBudget--
        physicsDirty = true
      } else if (p.streamed && d > POI_STREAM_OUT) {
        this.applyPoiStream(p, false)
        physicsDirty = true
      }
    }

    for (const l of this.landmarks) {
      const d = Math.hypot(l.center.x - focusPos.x, l.center.z - focusPos.z)
      if (!l.streamed && d <= LANDMARK_STREAM_IN && (landmarkBudget > 0 || d < 120)) {
        this.applyLandmarkStream(l, true)
        landmarkBudget--
        physicsDirty = true
      } else if (l.streamed && d > LANDMARK_STREAM_OUT) {
        this.applyLandmarkStream(l, false)
        physicsDirty = true
      }
    }

    if (physicsDirty) {
      this.world.propagateModifiedBodyPositionsToColliders()
    }
  }

  syncTerrainCutouts() {
    const cutouts: TerrainCutoutCircle[] = []
    for (const b of this.bases) {
      if (b.cratered && b.craterStyle === 'nova' && b.novaHoleRadius > 0) {
        cutouts.push({ cx: b.center.x, cz: b.center.z, radius: b.novaHoleRadius, heat: b.novaHeat })
      }
    }
    this.terrain.setBaseCutouts(cutouts)
  }

  setBaseOwnershipAt(baseId: string, owner: BaseOwnership) {
    const b = this.baseById.get(baseId)
    if (!b || b.blueprint.tier === 0) return
    b.ownership = owner
    this.stronghold.setBaseOwnership(baseId, owner)
    const showResupply = b.streamed && owner === 'friendly' && !b.cratered
    if (b.resupplyConsole) b.resupplyConsole.root.visible = showResupply
    if (b.resupplyCollider) this.setColliders([b.resupplyCollider], showResupply)

    if (owner === 'friendly') {
      b.bannerMat.color.setHex(0x3cf4ff).multiplyScalar(2.1)
      b.beaconMat.color.setHex(0x3cf296).multiplyScalar(2.6)
      b.hlodBeaconMat.color.setHex(0x3cf4ff).multiplyScalar(2.8)
      b.hlodHullMat.color.setHex(0x3c5d6b)
      b.floodMat.color.setHex(0x98f8ff).multiplyScalar(2.0)
    } else if (owner === 'destroyed') {
      b.bannerMat.color.setHex(0x2a2422)
      b.beaconMat.color.setHex(0x3a241e)
      b.hlodBeaconMat.color.setHex(0x52362d)
      b.hlodHullMat.color.setHex(0x3c3430)
      b.floodMat.color.setHex(0x282420)
    } else {
      b.bannerMat.color.setHex(0xe63b28).multiplyScalar(1.8)
      b.beaconMat.color.setHex(0xff3824).multiplyScalar(2.5)
      b.hlodBeaconMat.color.setHex(0xff3824).multiplyScalar(2.8)
      b.hlodHullMat.color.setHex(b.blueprint.tier === 3 ? 0x5c5856 : 0x766e66)
      b.floodMat.color.setHex(0xffe2b0).multiplyScalar(1.9)
    }
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  setBaseAlarmAt(baseId: string, active: boolean) {
    const b = this.baseById.get(baseId)
    if (b) b.alarmActive = active
    const anyAlarm = this.bases.some((x) => x.alarmActive && !x.cratered)
    this.destructibles.setAlarmMode(anyAlarm)
  }

  setBaseRaidVisualAt(baseId: string, active: boolean) {
    const b = this.baseById.get(baseId)
    if (b) b.raidActive = active
  }

  setBaseCaptureVisualAt(baseId: string, state: CaptureVisualState, progress: number) {
    this.stronghold.setCaptureVisual(state, progress, baseId)
  }

  craterBaseAt(baseId: string, style: 'jdam' | 'nova' = 'jdam') {
    const b = this.baseById.get(baseId)
    if (!b || b.blueprint.tier === 0 || b.cratered) return
    b.cratered = true
    b.craterStyle = style
    b.raidActive = false
    b.alarmActive = false
    if (style === 'nova') {
      b.novaHeat = 1.0
      b.novaHeatUniform.value = 1.0
    }
    this.stronghold.destroyInZone(b.center, b.radius + 8, undefined, baseId)
    this.stronghold.setBaseSelfRepairBlocked(baseId, true)
    this.destructibles.setZoneStreamedEnabled(b.center, b.radius + 14, false)
    this.setBaseOwnershipAt(baseId, 'destroyed')
    this.applyBaseStreamVisuals(b, b.streamed)
    this.syncTerrainCutouts()
    this.onBaseGeometryChanged?.(b)
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  /**
   * Restore a single damaged or completely cratered base back to 100% intact state aligned with `owner`!
   * Used by Aegis Nanite Reconstruction, Sandbox Director Controls, and Syndicate Rebuilding.
   */
  restoreBaseAt(baseId: string, owner: BaseOwnership) {
    const b = this.baseById.get(baseId)
    if (!b || b.blueprint.tier === 0) return
    b.cratered = false
    b.craterStyle = 'none'
    b.novaHeat = 0
    b.novaHeatUniform.value = 0
    b.alarmActive = false
    b.raidActive = false
    this.terrain.clearCratersInZone(b.center.x, b.center.z, b.radius + 12)
    this.syncTerrainCutouts()
    this.stronghold.repairBase(baseId, owner)
    this.destructibles.repairZone(b.center, b.radius + 14, b.streamed)
    b.localNav.resetDynamicState()
    this.setBaseOwnershipAt(baseId, owner)
    this.applyBaseStreamVisuals(b, b.streamed)
    this.onBaseGeometryChanged?.(b)
    this.world.propagateModifiedBodyPositionsToColliders()
  }

  restoreAllBases() {
    for (const b of this.bases) {
      if (b.blueprint.tier === 0) {
        // Re-apply Home FOB stream collider state cleanly after destruction.reset()
        this.applyBaseStreamVisuals(b, b.streamed)
        continue
      }
      this.restoreBaseAt(b.id, 'hostile')
    }
    this.terrain.clearAllCraters()
  }

  /** Re-sync intact/dehydrated base, minor POI & landmark stream colliders and destructibles after bindSector() or destruction.reset(). */
  resyncAllBaseStreamStates() {
    for (const b of this.bases) {
      this.applyBaseStreamVisuals(b, b.streamed)
    }
    for (const p of this.pois) {
      this.applyPoiStream(p, p.streamed)
    }
    for (const l of this.landmarks) {
      this.applyLandmarkStream(l, l.streamed)
    }
    this.syncTerrainCutouts()
  }

  setPoiClearedVisual(poiId: string, cleared: boolean) {
    const p = this.poiById.get(poiId)
    if (!p) return
    p.cleared = cleared
    const hex = cleared
      ? 0x3cf296
      : p.blueprint.kind === 'field_harvester'
        ? 0xff9830
        : p.blueprint.kind === 'sensor_post'
          ? 0xff4632
          : 0xff5a32
    p.beaconMat.color.setHex(hex).multiplyScalar(cleared ? 1.2 : 2.3)
    p.hlodBeaconMat.color.setHex(hex).multiplyScalar(cleared ? 1.0 : 2.4)
  }

  getRuinSmokePoints(): Vec[] {
    const pts = this._smokePointsOut
    pts.length = 0
    for (let i = 0; i < this.bases.length; i++) {
      const b = this.bases[i]
      if (!b.streamed || !b.cratered) continue
      for (let j = 0; j < b.smokePoints.length; j++) pts.push(b.smokePoints[j])
    }
    return pts
  }

  animate(time: number) {
    const dt = this.lastAnimTime > 0 ? Math.max(0, Math.min(0.1, time - this.lastAnimTime)) : 0
    this.lastAnimTime = time
    this.destructibles.animateBeacons(time)
    for (const b of this.bases) {
      if (b.streamed) {
        if (b.resupplyConsole?.root.visible) b.resupplyConsole.animate(time)
        if (b.returnConsole?.root.visible) b.returnConsole.animate(time)
        if (!b.cratered) {
          const isFriendly = b.ownership === 'friendly'
          const beaconHex = b.raidActive ? 0xffae24 : isFriendly ? 0x3cf296 : 0xff3824
          const freq = b.raidActive ? 11.0 : b.alarmActive && !isFriendly ? 8.0 : 3.2
          const pulse = 1.6 + 1.1 * Math.sin(time * freq)
          b.beaconMat.color.setHex(beaconHex).multiplyScalar(pulse)
          if (b.flagBanner) b.flagBanner.rotation.y = Math.sin(time * 3.1 + b.center.x * 0.02) * 0.14
        } else if (b.craterStyle === 'nova' && b.novaHeat > 0) {
          b.novaHeat = Math.max(0, b.novaHeat - dt * 0.14)
          b.novaHeatUniform.value = b.novaHeat
        }
      } else {
        // Distant HLOD beacon pulse so player can spot raids/ownership across the desert!
        const hex = b.raidActive
          ? 0xffb228
          : b.cratered
            ? 0x5c382c
            : b.ownership === 'friendly'
              ? 0x3cf4ff
              : 0xff3a26
        const pulse = b.cratered ? 0.9 : 1.7 + 1.1 * Math.sin(time * (b.raidActive ? 10 : 2.8) + b.center.x * 0.01)
        b.hlodBeaconMat.color.setHex(hex).multiplyScalar(pulse)
      }
    }
    for (const p of this.pois) {
      if (p.streamed && p.targetSpinRing && !p.targetDestroyed) {
        p.targetSpinRing.rotation.z = time * 1.65
      }
    }
    for (const l of this.landmarks) {
      if (l.streamed) {
        if (l.updraftRing && l.updraftRingMat) {
          const cycle = (time * 1.45 + l.center.x * 0.01) % 1
          l.updraftRing.position.y = 0.8 + cycle * 4.4
          const sc = 0.88 + cycle * 0.32
          l.updraftRing.scale.set(sc, sc, 1)
          l.updraftRingMat.opacity = Math.sin(cycle * Math.PI) * 0.82
        }
        if (l.relaySpinRing && !l.relayDestroyed) {
          l.relaySpinRing.rotation.z = time * 1.4
          const baseY = l.blueprint.kind === 'clone_outpost' ? 3.4 : 6.4
          l.relaySpinRing.position.y = baseY + Math.sin(time * 3.0) * 0.28
        }
      } else {
        const pulse = 1.6 + 0.9 * Math.sin(time * 2.6 + l.center.z * 0.02)
        const hex =
          l.blueprint.kind === 'relay_pylon' || l.blueprint.kind === 'clone_outpost'
            ? l.relayDestroyed
              ? 0x3cf296
              : l.blueprint.kind === 'clone_outpost'
                ? 0xff5a28
                : 0xff4228
            : l.blueprint.hasUpdraft
              ? 0x4cf4ff
              : 0xf4c842
        l.hlodBeaconMat.color.setHex(hex).multiplyScalar(pulse)
      }
    }
  }

  getStats(): CellStreamerStats {
    let basesHydrated = 0
    for (const b of this.bases) if (b.streamed) basesHydrated++
    let poisHydrated = 0
    for (const p of this.pois) if (p.streamed) poisHydrated++
    let landmarksHydrated = 0
    for (const l of this.landmarks) if (l.streamed) landmarksHydrated++
    return {
      basesHydrated,
      basesTotal: this.bases.length,
      poisHydrated,
      poisTotal: this.pois.length,
      landmarksHydrated,
      landmarksTotal: this.landmarks.length,
    }
  }

  dispose() {
    for (const b of this.bases) {
      for (const c of b.intactColliders) this.world.removeCollider(c, true)
      for (const c of b.ruinsColliders) this.world.removeCollider(c, true)
      for (const c of b.novaRuinsColliders) this.world.removeCollider(c, true)
      if (b.resupplyCollider) this.world.removeCollider(b.resupplyCollider, true)
      if (b.returnCollider) this.world.removeCollider(b.returnCollider, true)
      b.resupplyConsole?.dispose()
      b.returnConsole?.dispose()
      for (const g of b.ownedGeos) g.dispose()
      for (const m of b.ownedMats) m.dispose()
    }
    for (const p of this.pois) {
      for (const c of p.colliders) this.world.removeCollider(c, true)
      if (p.targetCoreCollider) this.world.removeCollider(p.targetCoreCollider, true)
      for (const g of p.ownedGeos) g.dispose()
      for (const m of p.ownedMats) m.dispose()
    }
    for (const l of this.landmarks) {
      for (const c of l.colliders) this.world.removeCollider(c, true)
      if (l.relayCoreCollider) this.world.removeCollider(l.relayCoreCollider, true)
      for (const g of l.ownedGeos) g.dispose()
      for (const m of l.ownedMats) m.dispose()
    }
  }
}
