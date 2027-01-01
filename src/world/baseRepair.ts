import * as T from 'three'
import { V, cylinder, group, lit, metal, polymer, type Vec } from '../art'
import type { Effects } from '../effects'
import type { BaseOwnership, StrongholdSystem } from '../stronghold'
import type { TerritoryBaseState } from '../territory'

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

type RepairVisualSlot = {
  baseId: string
  root: T.Group
  podGroup: T.Group
  domeMesh: T.Mesh
  domeMat: T.MeshBasicMaterial
  ringMesh: T.Mesh
  ringMat: T.MeshBasicMaterial
  scanRing: T.Mesh
  sparkAccum: number
  targetY: number
  radius: number
  isHostile: boolean
}

const podHull = metal(0x2d3a46, 0.34, 0.8)
const podTrim = polymer(0x18222c, 0.52, 0.16)

/**
 * Aegis Nanite Base Repair & Ruin Reconstruction System:
 * - Supports both partial field repairs (turrets, subsystems, barriers, glass, carved walls) and full
 *   cratered-ruin reconstruction (reclaiming a bombed-out JDAM or Nova pit back into an intact base!)
 * - Drops a visible orbital Fab-Pod with an expanding cyan (or crimson for Syndicate rebuilds) Nanite
 *   Reconstruction Dome, spinning telemetry rings, and rising nanite sparks!
 * - Continues progressing accurately even if the player travels across the 1.2 km map.
 */
export class BaseRepairSystem {
  readonly root = new T.Group()
  private jobs = new Map<string, BaseRepairJob>()
  private visuals = new Map<string, RepairVisualSlot>()
  private sharedDomeGeo: T.SphereGeometry
  private sharedRingGeo: T.RingGeometry

  constructor(parent: T.Object3D) {
    this.root.name = 'openWorldRepairs'
    parent.add(this.root)
    this.sharedDomeGeo = new T.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.52)
    this.sharedRingGeo = new T.RingGeometry(0.92, 1.0, 40)
    this.sharedRingGeo.rotateX(-Math.PI / 2)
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

  /** Start a timed Nanite Repair / Rebuild job (with Fab-Pod plunge & expanding Nanite Dome!). */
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
      this.disposeVisual(vis)
      this.visuals.delete(baseId)
    }
  }

  private spawnVisual(job: BaseRepairJob) {
    const isHostile = job.targetOwner === 'hostile'
    const colHex = isHostile ? 0xff6228 : 0x42f4ff
    const root = group(this.root, job.center.x, job.center.y, job.center.z)
    root.userData.noCarve = true

    // Compact orbital Aegis Fab-Pod (drops rapidly from sky on job start!)
    const podGroup = group(root, 0, job.elapsed < 1.1 ? 85 : 0, 0)
    cylinder(podGroup, podHull, 0, 1.35, 0, 0.92, 2.5, 10)
    cylinder(podGroup, podTrim, 0, 0.22, 0, 1.18, 0.44, 10)
    const emitterMat = lit(colHex, 3.0)
    cylinder(podGroup, emitterMat, 0, 2.75, 0, 0.42, 0.36, 10)
    podGroup.traverse((o) => {
      o.userData.noCarve = true
    })

    const domeMat = new T.MeshBasicMaterial({
      color: colHex,
      transparent: true,
      opacity: 0.16,
      wireframe: true,
      depthWrite: false,
      toneMapped: false,
    })
    const domeMesh = new T.Mesh(this.sharedDomeGeo, domeMat)
    domeMesh.scale.setScalar(0.5)
    domeMesh.userData.noCarve = true
    root.add(domeMesh)

    const ringMat = new T.MeshBasicMaterial({
      color: colHex,
      transparent: true,
      opacity: 0.72,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    })
    const ringMesh = new T.Mesh(this.sharedRingGeo, ringMat)
    ringMesh.position.y = 0.18
    ringMesh.scale.setScalar(2.0)
    ringMesh.userData.noCarve = true
    root.add(ringMesh)

    const scanRing = new T.Mesh(this.sharedRingGeo, ringMat)
    scanRing.position.y = 1.0
    scanRing.scale.setScalar(job.radius)
    scanRing.userData.noCarve = true
    root.add(scanRing)

    this.visuals.set(job.baseId, {
      baseId: job.baseId,
      root,
      podGroup,
      domeMesh,
      domeMat,
      ringMesh,
      ringMat,
      scanRing,
      sparkAccum: 0,
      targetY: job.center.y,
      radius: job.radius,
      isHostile,
    })
  }

  private disposeVisual(vis: RepairVisualSlot) {
    this.root.remove(vis.root)
    vis.domeMat.dispose()
    vis.ringMat.dispose()
    vis.root.traverse((o) => {
      if (o instanceof T.Mesh) {
        if (o.geometry !== this.sharedDomeGeo && o.geometry !== this.sharedRingGeo && !o.geometry.userData?.shared) {
          o.geometry.dispose()
        }
        if (
          o.material instanceof T.Material &&
          o.material !== vis.domeMat &&
          o.material !== vis.ringMat &&
          o.material !== podHull &&
          o.material !== podTrim
        ) {
          o.material.dispose()
        }
      }
    })
  }

  update(dt: number, time: number, playerPos: Vec, fx?: Effects): BaseRepairCompletion[] {
    const completed: BaseRepairCompletion[] = []
    if (this.jobs.size === 0) return completed

    for (const job of Array.from(this.jobs.values())) {
      job.elapsed += dt
      const progress = Math.min(1, job.elapsed / job.duration)
      const vis = this.visuals.get(job.baseId)
      if (vis) {
        // Phase 1 (0..1.1s): Fab-Pod plunges from orbit -> Phase 2: Nanite Dome expands & sweeps upward!
        const dropT = Math.min(1, job.elapsed / 1.1)
        const easeDrop = 1 - Math.pow(1 - dropT, 3)
        vis.podGroup.position.y = (1 - easeDrop) * 85
        vis.podGroup.rotation.y = time * 1.4

        const domeT = Math.max(0.05, Math.min(1, (job.elapsed - 0.6) / Math.max(1, job.duration - 0.6)))
        const rad = Math.max(2, vis.radius * (0.18 + 0.85 * domeT))
        vis.domeMesh.scale.set(rad, rad * 0.62, rad)
        vis.domeMesh.rotation.y = time * 0.42
        vis.domeMat.opacity = 0.1 + 0.14 * Math.sin(time * 6.5) + (1 - progress) * 0.06

        vis.ringMesh.scale.setScalar(rad)
        vis.scanRing.position.y = 0.4 + ((time * 4.5) % 14.0)
        const scanScale = Math.max(2, vis.radius * (1 - vis.scanRing.position.y / 22))
        vis.scanRing.scale.setScalar(scanScale)

        // Emit nanite sparks only when near player
        if (fx && Math.hypot(playerPos.x - job.center.x, playerPos.z - job.center.z) < 260) {
          vis.sparkAccum += dt
          if (vis.sparkAccum >= 0.22) {
            vis.sparkAccum = 0
            const ang = time * 7.3
            const sr = Math.min(vis.radius * 0.7, rad * 0.75)
            const sp = new V(
              job.center.x + Math.cos(ang) * sr,
              job.center.y + 1.2 + (progress * 4.5),
              job.center.z + Math.sin(ang) * sr,
            )
            fx.burst(sp, vis.isHostile ? 0xff7838 : 0x58f8ff, 6, 4.8)
          }
        }
      }

      if (job.elapsed >= job.duration) {
        completed.push({
          baseId: job.baseId,
          targetOwner: job.targetOwner,
          isRebuild: job.isRebuild,
        })
        if (fx && Math.hypot(playerPos.x - job.center.x, playerPos.z - job.center.z) < 320) {
          fx.burst(job.center.clone().add(new V(0, 2.5, 0)), job.targetOwner === 'hostile' ? 0xff7838 : 0x4cf4ff, 34, 11.5)
        }
        this.cancelJob(job.baseId)
      }
    }

    return completed
  }

  clear() {
    for (const id of Array.from(this.jobs.keys())) this.cancelJob(id)
  }

  dispose() {
    this.clear()
    this.sharedDomeGeo.dispose()
    this.sharedRingGeo.dispose()
    this.root.parent?.remove(this.root)
  }
}
