import { expect, test } from '@playwright/test'
import { pathToFileURL } from 'node:url'

test('mission level test simulation: sector switching, stealth/reflex/alarm, mainframe tether & QRF, Director HVT, exfil & zero leaks', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, v.y)))
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function teleportPlayer(x: number, y: number, z: number, yaw = 0) {
      g.player.setTranslation(new V(x, y, z), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.velocity.setScalar(0)
      g.yaw = yaw
      g.pitch = 0
      g.look()
    }

    // 1. Default Sandbox state + Rapier leak baseline
    const initialMode = g.mode
    const initialSandboxBots = g.bots.length
    const initialSandboxProps = g.props.length
    const baseColliders = g.world.colliders.len()
    const baseBodies = g.world.bodies.len()

    // 2. Walk beside the in-world Dispatch Console in Dustfall Range & press F to launch Level Test
    teleportPlayer(-3.6, 0.93, 18.4, Math.PI * 0.5)
    run(2)
    const dispatchTerminalId = g.nearbyTerminal?.id ?? null
    g.key('KeyF')
    g.release()
    const modeAfterDispatch = g.mode
    const missionBotCount = g.bots.length
    const missionHostile = g.settings.hostile
    const missionRespawn = g.settings.respawn
    run(12) // Staging ridge stays safely in STEALTH!
    const initialAlert = g.mission.alertLevel

    // Verify all initial & QRF spawn points are walkable on the 64x64 multi-level TacticalNav
    const allSpawnsWalkable =
      (g.sector.botSpawns ?? []).every((s) => g.nav.isWalkable(s.x, s.z)) &&
      (g.sector.qrfSpawns ?? []).every((s) => g.nav.isWalkable(s.x, s.z))
    const upperPath = g.nav.findPath(new V(2, 0.99, 6), new V(-1.5, 4.59, -16.2))
    const pathReachesUpperDeck = upperPath.length > 0 && upperPath[upperPath.length - 1].y > 4.2

    // Verify Director HVT spawned cleanly on upper suite with concealed vest & exposed head
    const hvtInit = g.bots.find((b) => b.ai.isHvt)
    const hvtValid =
      !!hvtInit &&
      hvtInit.role === 'director' &&
      hvtInit.home.y > 4.0 &&
      hvtInit.spec.plateMax === 45 &&
      hvtInit.spec.helmetMax === 0 &&
      hvtInit.ai.alertState === 'patrol'

    // 3. Infiltration + Stealth Reflex Window (slowed in Bullet Time!) -> Alarm Escalation
    teleportPlayer(-1.8, 0.93, 12.6, 0)
    g.settings.god = true
    run(12)
    const breachedPerimeter = g.mission.infiltrated
    const gateGuard = g.bots[0]
    const enteredSuspicious = gateGuard.ai.alertState === 'suspicious' && gateGuard.ai.spotTimer > 0
    const spotBeforeBt = gateGuard.ai.spotTimer
    g.toggleBulletTime(true)
    run(20)
    const spotDeltaBt = gateGuard.ai.spotTimer - spotBeforeBt
    g.toggleBulletTime(false)
    run(140)
    const alarmTriggeredAfterReflex =
      g.mission.alertLevel === 'alarm' && gateGuard.ai.alertState === 'alert' && g.destructibles.alarmMode

    // 4. Clean Reset + Silent Melee Takedown keeps distant Lab/Command guards in stealth patrol!
    g.reset()
    g.settings.god = true
    const resetClean =
      g.mission.alertLevel === 'stealth' &&
      !g.mission.infiltrated &&
      g.mission.uploadState === 'idle' &&
      !g.mission.hvtEliminated &&
      g.bots.length === 10

    const isolatedSentry = g.bots.find((b) => b.home.x < -20)!
    g.selectWeapon('katana')
    teleportPlayer(isolatedSentry.home.x - 1.15, 0.93, isolatedSentry.home.z - 0.65, -Math.PI * 0.65)
    run(18)
    aim(new V(isolatedSentry.home.x, 1.55, isolatedSentry.home.z))
    g.key('Fire')
    run(2)
    g.release()
    const sentryKilledQuietly = !isolatedSentry.anatomy.alive
    const labGuardsStillPatrol = g.bots
      .filter((b) => b.anatomy.alive && b.ai.zone === 'command')
      .every((b) => b.ai.alertState === 'patrol')

    // 5. See-through glass visual LOS & destructible glass shattering
    const labGlassPane = g.destructibles.glassPanes[2]
    const seesThroughLabGlass = g.hasVisualLos(new V(-12.6, 1.8, 4.2), new V(-12.6, 1.8, -1.5))
    g.selectWeapon('k50')
    teleportPlayer(-12.6, 0.93, 5.2, 0)
    run(18)
    aim(new V(labGlassPane.worldCenter.x, labGlassPane.worldCenter.y, labGlassPane.worldCenter.z))
    g.key('Fire')
    run(2)
    g.release()
    const glassShattered = labGlassPane.stage === 2

    // 6. Mainframe Uplink Connection (KeyF), QRF Reinforcement Spawn, Tether Pause/Resume, and 100% Completion
    teleportPlayer(-11.5, 0.93, -3.1, 0)
    run(2)
    const mainframeTerminalId = g.nearbyTerminal?.id ?? null
    g.key('KeyF')
    g.release()
    const uploadStarted = g.mission.uploadState === 'uploading' && g.mission.lockdownActive
    run(180) // 3.0s -> crosses 18% QRF spawn threshold
    const qrfSpawned = g.mission.qrfSpawned && g.bots.length === 13
    const progressBeforePause = g.mission.uploadProgress

    // Step outside 10.5m lab tether -> pauses cleanly without losing progress
    teleportPlayer(10.0, 0.93, 10.0, 0)
    run(5)
    const uploadPaused =
      g.mission.uploadState === 'paused' && Math.abs(g.mission.uploadProgress - progressBeforePause) < 0.03

    // Return inside Bio-Lab -> resumes & completes 100%
    teleportPlayer(-11.5, 0.93, -3.1, 0)
    run(660)
    const uploadComplete = g.mission.uploadState === 'complete' && g.mission.uploadProgress >= 1
    const exfilStillLockedBeforeHvt = !g.mission.exfilUnlocked

    // 7. Eliminate Director HVT (Dr. Kestrel) -> unlocks Exfil & does NOT respawn
    const hvt = g.bots.find((b) => b.ai.isHvt)!
    const hp = hvt.body.translation()
    g.selectWeapon('vx07')
    teleportPlayer(hp.x, hp.y, hp.z + 3.2, 0)
    run(18)
    const hpNow = hvt.body.translation()
    aim(new V(hpNow.x, hpNow.y + 0.72, hpNow.z))
    g.key('Fire')
    run(2)
    g.release()
    const hvtDead = !hvt.anatomy.alive && g.mission.hvtEliminated
    const exfilUnlockedAfterHvt = g.mission.exfilUnlocked
    run(600) // 10s wait -> HVT must NOT respawn in mission mode
    const hvtStaysDead = !hvt.anatomy.alive

    // 8. Reach Extraction Helipad -> Mission Complete!
    const ex = g.sector.exfilPos!
    teleportPlayer(ex.x, 0.93, ex.z, 0)
    run(5)
    const missionCompleted = g.mission.completed
    const missionRating = g.mission.rating

    // 9. Return to Sandbox via Return Console (KeyF) & verify 3 round-trip swaps leak ZERO Rapier colliders/bodies!
    const ret = g.sector.terminals.find((t) => t.id === 'return')!
    teleportPlayer(ret.pos.x - 1.2, 0.93, ret.pos.z, -Math.PI * 0.5)
    run(2)
    const returnTerminalId = g.nearbyTerminal?.id ?? null
    g.key('KeyF')
    g.release()
    const returnedToSandbox = g.mode === 'sandbox'
    g.setMode('mission')
    g.setMode('sandbox')
    g.setMode('mission')
    g.setMode('sandbox')
    const afterColliders = g.world.colliders.len()
    const afterBodies = g.world.bodies.len()
    const restoredSandboxBots = g.bots.length
    const restoredSandboxProps = g.props.length

    return {
      initialMode,
      initialSandboxBots,
      initialSandboxProps,
      dispatchTerminalId,
      modeAfterDispatch,
      missionBotCount,
      missionHostile,
      missionRespawn,
      initialAlert,
      allSpawnsWalkable,
      pathReachesUpperDeck,
      hvtValid,
      breachedPerimeter,
      enteredSuspicious,
      spotDeltaBt,
      alarmTriggeredAfterReflex,
      resetClean,
      sentryKilledQuietly,
      labGuardsStillPatrol,
      seesThroughLabGlass,
      glassShattered,
      mainframeTerminalId,
      uploadStarted,
      qrfSpawned,
      uploadPaused,
      uploadComplete,
      exfilStillLockedBeforeHvt,
      hvtDead,
      exfilUnlockedAfterHvt,
      hvtStaysDead,
      missionCompleted,
      missionRating,
      returnTerminalId,
      returnedToSandbox,
      baseColliders,
      afterColliders,
      baseBodies,
      afterBodies,
      restoredSandboxBots,
      restoredSandboxProps,
    }
  })

  expect(res.initialMode).toBe('sandbox')
  expect(res.initialSandboxBots).toBe(5)
  expect(res.initialSandboxProps).toBe(19)
  expect(res.dispatchTerminalId).toBe('dispatch')
  expect(res.modeAfterDispatch).toBe('mission')
  expect(res.missionBotCount).toBe(10)
  expect(res.missionHostile).toBe(true)
  expect(res.missionRespawn).toBe(false)
  expect(res.initialAlert).toBe('stealth')
  expect(res.allSpawnsWalkable).toBe(true)
  expect(res.pathReachesUpperDeck).toBe(true)
  expect(res.hvtValid).toBe(true)
  expect(res.breachedPerimeter).toBe(true)
  expect(res.enteredSuspicious).toBe(true)
  expect(res.spotDeltaBt).toBeLessThan(0.25)
  expect(res.alarmTriggeredAfterReflex).toBe(true)
  expect(res.resetClean).toBe(true)
  expect(res.sentryKilledQuietly).toBe(true)
  expect(res.labGuardsStillPatrol).toBe(true)
  expect(res.seesThroughLabGlass).toBe(true)
  expect(res.glassShattered).toBe(true)
  expect(res.mainframeTerminalId).toBe('mainframe')
  expect(res.uploadStarted).toBe(true)
  expect(res.qrfSpawned).toBe(true)
  expect(res.uploadPaused).toBe(true)
  expect(res.uploadComplete).toBe(true)
  expect(res.exfilStillLockedBeforeHvt).toBe(true)
  expect(res.hvtDead).toBe(true)
  expect(res.exfilUnlockedAfterHvt).toBe(true)
  expect(res.hvtStaysDead).toBe(true)
  expect(res.missionCompleted).toBe(true)
  expect(['GHOST', 'SURGICAL', 'ASSAULT']).toContain(res.missionRating)
  expect(res.returnTerminalId).toBe('return')
  expect(res.returnedToSandbox).toBe(true)
  expect(res.afterColliders).toBe(res.baseColliders)
  expect(res.afterBodies).toBe(res.baseBodies)
  expect(res.restoredSandboxBots).toBe(5)
  expect(res.restoredSandboxProps).toBe(19)
})

test('browser E2E: toggle Blackglass Level Test via M, HUD tracker, 3D waypoints, Esc menu & return to Sandbox', async ({
  page,
}, info) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  const snapshot = async (name: string) => {
    if (process.env.CAPTURE) await page.screenshot({ path: info.outputPath(name + '.png') })
  }

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#location')).toContainText('DUSTFALL RANGE')
  await expect(page.locator('#missionTracker')).toBeHidden()
  await expect(page.locator('#modeLabel')).toHaveText('LEVEL TEST')

  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  // Press M to launch Blackglass Compound Level Test
  await page.keyboard.press('m')
  await expect(page.locator('#location')).toContainText('BLACKGLASS COMPOUND')
  await expect(page.locator('#modeLabel')).toHaveText('SANDBOX')
  await expect(page.locator('#missionTracker')).toBeVisible()
  await expect(page.locator('#alertBadge')).toHaveText('STEALTH')
  await expect(page.locator('#wpMainframe')).toBeVisible()
  await expect(page.locator('#wpHvt')).toBeVisible()
  await expect(page.locator('#wpExfil')).toBeHidden()
  await expect(page.locator('#combatLabel')).toHaveText('ENGAGING')
  await page.waitForTimeout(250)
  await snapshot('mission-ridge')

  // Sprint straight forward and Super Soldier jump cleanly over the 2.1m checkpoint blast wall into the Compound!
  await page.keyboard.down('ShiftLeft')
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1600)
  await page.keyboard.press('Space')
  await expect(page.locator('#objInfiltrate')).toHaveClass(/done/, { timeout: 15000 })
  await page.keyboard.up('KeyW')
  await page.keyboard.up('ShiftLeft')
  await snapshot('mission-courtyard')

  // Esc menu reflects Mission sector controls while preserving live Super Soldier tuning sliders
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await expect(page.locator('#sectorMode')).toHaveValue('mission')
  await expect(page.locator('#reset')).toHaveText('Restart mission')
  await expect(page.locator('#squadRow')).toBeHidden()
  await expect(page.locator('#jumpHeight')).toBeVisible()
  await snapshot('mission-menu')

  // Switch back to Dustfall Sandbox via Esc menu selector
  await page.locator('#sectorMode').selectOption('sandbox')
  await expect(page.locator('#reset')).toHaveText('Reset range')
  await expect(page.locator('#squadRow')).toBeVisible()
  await page.locator('#resume').click()
  await expect(page.locator('#location')).toContainText('DUSTFALL RANGE')
  await expect(page.locator('#missionTracker')).toBeHidden()
  await expect(page.locator('#wpMainframe')).toBeHidden()
  await expect(page.locator('#modeLabel')).toHaveText('LEVEL TEST')
  await expect(page.locator('.marker')).toHaveCount(5)

  expect(errors).toEqual([])
})
