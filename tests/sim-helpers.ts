import type { Sandbox } from '../src/sandbox'
import type { GrenadeKind } from '../src/grenades'
import type { SectorId } from '../src/sector'
import type { ThreatTier } from '../src/ai'
import type { SquadPreset } from '../src/soldier'
import { V } from './harness'

export type ResourceSnapshot = {
  bodies: number
  colliders: number
  sceneChildren: number
}

export function runTicks(g: Sandbox, ticks: number) {
  for (let i = 0; i < ticks; i++) g.tick()
  g.look()
}

export function aimAt(g: Sandbox, target: InstanceType<typeof V>) {
  g.look()
  const v = target.clone().sub(g.eye)
  const len = v.length() || 1
  v.divideScalar(len)
  g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, v.y)))
  g.yaw = Math.atan2(-v.x, -v.z)
  g.look()
}

export function teleportPlayer(g: Sandbox, x: number, y: number, z: number, yaw = 0, pitch = 0) {
  g.player.setTranslation(new V(x, y, z), true)
  g.world.propagateModifiedBodyPositionsToColliders()
  g.velocity.setScalar(0)
  g.yaw = yaw
  g.pitch = pitch
  g.look()
}

export function parkBotsExcept(g: Sandbox, keepIndices: readonly number[]) {
  const keep = new Set(keepIndices)
  g.bots.forEach((b, i) => {
    if (keep.has(i)) return
    b.body.setTranslation(new V(-17 + i * 2.1, 0.99, -18), true)
    b.fire = 99
    b.ai.rocketCooldown = 99
    b.ai.grenadeCooldown = 99
  })
  g.world.propagateModifiedBodyPositionsToColliders()
}

export function snapshotResources(g: Sandbox): ResourceSnapshot {
  return {
    bodies: g.world.bodies.len(),
    colliders: g.world.colliders.len(),
    sceneChildren: g.scene.children.length,
  }
}

export type ThrowMeasurement = {
  spawned: boolean
  horizRange: number
  previewRange: number
  previewError: number
  driftX: number
  postBounceRoll: number
}

export function measurePlayerThrow(
  g: Sandbox,
  kind: GrenadeKind,
  pos: InstanceType<typeof V>,
  yaw: number,
  pitch: number,
  strafeVelX = 0,
): ThrowMeasurement {
  g.settings.god = true
  g.settings.hostile = false
  g.setGrenadeSupply('unlimited')
  g.selectGrenade(kind)
  teleportPlayer(g, pos.x, pos.y, pos.z, yaw, pitch)
  g.velocity.set(strafeVelX, 0, 0)

  g.key('KeyG')
  g.velocity.set(strafeVelX, 0, 0)
  g.tick()
  const predicted = g.grenadePreviewLanding.clone()
  const previewRange = g.grenadePreviewRange
  const eyeStart = g.eye.clone()

  teleportPlayer(g, pos.x, pos.y, pos.z, yaw, pitch)
  const eyeAtThrow = g.eye.clone()
  g.keys.delete('KeyG')
  g.velocity.set(strafeVelX, 0, 0)
  g.tick()
  const gr = g.grenades[g.grenades.length - 1]
  const spawned = !!gr
  const lastPos = gr ? gr.pos.clone() : new V()
  let firstGroundPos: InstanceType<typeof V> | null = null
  let prevVy = gr ? gr.vel.y : 0
  for (let t = 0; t < 240 && gr && g.grenades.includes(gr); t++) {
    lastPos.copy(gr.pos)
    g.tick()
    if (!firstGroundPos && prevVy < -1.5 && gr.vel.y >= -0.5) {
      firstGroundPos = gr.pos.clone()
    }
    prevVy = gr.vel.y
  }

  return {
    spawned,
    horizRange: Math.hypot(lastPos.x - eyeStart.x, lastPos.z - eyeStart.z),
    previewRange,
    previewError: lastPos.distanceTo(predicted),
    driftX: Math.abs(lastPos.x - eyeAtThrow.x),
    postBounceRoll: firstGroundPos
      ? Math.hypot(lastPos.x - firstGroundPos.x, lastPos.z - firstGroundPos.z)
      : 0,
  }
}

export type CombatSoakOptions = {
  sector: SectorId
  threatTier: ThreatTier
  squad?: SquadPreset
  seed: number
  ticks: number
  movePath: (tick: number) => [number, number, number]
  alertBySkyShot?: boolean
  enableDebugOverlay?: boolean
}

export type CombatSoakReport = {
  sector: SectorId
  startAlive: number
  endAlive: number
  ffDeaths: number
  anyNaN: boolean
  anyOob: boolean
  rocketsFired: number
  rocketsHeld: number
  grenadesFired: number
  grenadesHeld: number
  ffBlocks: number
  rocketHoldReasons: Record<string, number>
  grenadeHoldReasons: Record<string, number>
}

export function runCombatSoak(g: Sandbox, opts: CombatSoakOptions): CombatSoakReport {
  g.setSeed(opts.seed)
  if (g.mode !== opts.sector) g.setMode(opts.sector)
  else g.reset()
  g.setThreatTier(opts.threatTier)
  if (opts.sector === 'sandbox' && opts.squad) {
    g.rebuildSquad(opts.squad)
    g.settings.respawn = false
  }
  g.settings.god = true
  g.setDebugOverlay(!!opts.enableDebugOverlay)

  const [sx, sy, sz] = opts.movePath(0)
  teleportPlayer(g, sx, sy, sz, 0, 0)

  if (opts.alertBySkyShot) {
    g.pitch = 1.2
    g.look()
    g.key('Fire')
    runTicks(g, 2)
    g.release()
    g.pitch = 0
    g.look()
  } else {
    g.settings.hostile = true
  }

  const startAlive = g.bots.filter((b) => b.anatomy.alive && !b.ai.extracted).length
  const bounds = g.sector.boundsRadius + 2
  let anyNaN = false
  let anyOob = false

  for (let i = 0; i < opts.ticks; i++) {
    const [px, py, pz] = opts.movePath(i)
    g.player.setTranslation(new V(px, py, pz), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.tick()
    if (opts.enableDebugOverlay && i % 10 === 0) g.sync(1)

    for (const b of g.bots) {
      if (!b.anatomy.alive || b.ai.extracted) continue
      const bp = b.body.translation()
      if (!Number.isFinite(bp.x + bp.y + bp.z)) anyNaN = true
      if (Math.abs(bp.x) > bounds || Math.abs(bp.z) > bounds || bp.y < -12) anyOob = true
    }
  }

  const endAlive = g.bots.filter((b) => b.anatomy.alive && !b.ai.extracted).length
  const t = g.telemetry
  return {
    sector: opts.sector,
    startAlive,
    endAlive,
    ffDeaths: Math.max(0, startAlive - endAlive),
    anyNaN,
    anyOob,
    rocketsFired: t.rocketsFired,
    rocketsHeld: t.rocketsHeld + t.rocketsAborted,
    grenadesFired: t.grenadesFired,
    grenadesHeld: t.grenadesHeld + t.grenadesAborted,
    ffBlocks: t.enemyFfBlocks,
    rocketHoldReasons: { ...t.rocketHoldReasons },
    grenadeHoldReasons: { ...t.grenadeHoldReasons },
  }
}
