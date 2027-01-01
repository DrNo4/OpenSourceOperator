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
    const westStairPath = g.nav.findPath(new V(-21.8, 0.99, -4.5), new V(-15.5, 4.59, -16.0))
    const pathReachesUpperDeck =
      upperPath.length > 0 &&
      upperPath[upperPath.length - 1].y > 4.2 &&
      westStairPath.length > 0 &&
      westStairPath[westStairPath.length - 1].y > 4.2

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
      g.bots.length === 13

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
    run(180) // 3.0s -> crosses 18% QRF dispatch threshold (Armored QRF Gunship inbound!)
    const qrfGunshipDispatched = g.mission.qrfSpawned && g.reinforcements.enemyQrfDispatched >= 1
    run(190) // 3.16s -> QRF Gunship arrives & fast-ropes all 3 QRF security troopers onto the deck!
    const qrfSpawned = qrfGunshipDispatched && g.bots.length === 16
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
    teleportPlayer(hp.x, hp.y, hp.z + 2.4, 0)
    run(10)
    const hpNow = hvt.body.translation()
    const headPos = new V()
    hvt.model.head.getWorldPosition(headPos)
    aim(new V(headPos.x, headPos.y, headPos.z))
    g.key('Fire')
    run(2)
    g.release()
    if (hvt.anatomy.alive) {
      run(6)
      hvt.model.head.getWorldPosition(headPos)
      aim(new V(headPos.x, headPos.y, headPos.z))
      g.key('Fire')
      run(2)
      g.release()
    }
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
  expect(res.missionBotCount).toBe(13)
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

test('VIP 2-stage protection protocol: 4-man detail, opposite-exit West escape stairs, tactical smoke, proactive mainframe breakout to SE pad & interruptible evac', async ({
  page,
}) => {
  test.setTimeout(90_000)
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

    g.setMode('mission')
    g.settings.god = true

    // 1. Distant gate alarm -> VIP bunkers upstairs with 4-man Close-Protection Detail + Balcony Marksman!
    teleportPlayer(0, 0.93, 12.2, 0)
    run(4)
    g.mission.triggerFullAlarm(
      g.eye,
      g.bots.map((b, index) => ({
        index,
        team: b.team,
        pos: b.body.translation() as unknown as InstanceType<typeof V>,
        eye: b.body.translation() as unknown as InstanceType<typeof V>,
        aimYaw: b.loc.aimYaw,
        alive: b.anatomy.alive,
        role: b.role,
        ai: b.ai,
        corpsePos: b.corpsePos,
      })),
      g.sector,
    )
    run(180) // 3.0s of bunker discipline while player stays downstairs

    const hvt = g.bots.find((b) => b.ai.isHvt)!
    const cmdMarksman = g.bots.find((b) => b.ai.zone === 'command' && b.role === 'marksman')!
    const hvtPosBunker = hvt.body.translation()
    const marksmanPosBunker = cmdMarksman.body.translation()
    const bunkerPhase = g.mission.vipPhase
    const hvtStayedUpstairs = hvtPosBunker.y > 4.0 && hvtPosBunker.z < -13.5
    const escortsInBunker = g.bots.filter((b) => b.anatomy.alive && b.ai.squadOrder === 'escort').length
    const marksmanHeldHighGround = marksmanPosBunker.y > 3.5 && cmdMarksman.ai.squadOrder === 'highOverwatch'

    // 2. Player climbs East Interior Stairs (y=2.2 > stairAlertMinY) -> triggers immediate breach breakout,
    //    tactical smoke screen, AND Kestrel escapes out the OPPOSITE West Escape Stairs -> SW Helipad!
    teleportPlayer(15.5, 2.2, -7.5, 0)
    run(24)
    const phaseAfterEastStairs = g.mission.vipPhase
    const reasonAfterEastStairs = g.mission.vipBreakoutReason
    const smokeDeployed = g.smokeClouds.length >= 1
    const tookWestEscapeStairs = hvt.ai.vipRouteId === 0
    const choseSwHelipad = g.mission.vipEvacZoneIdx === 0
    const escortsOnBreakout = g.bots.filter((b) => b.anatomy.alive && b.ai.squadOrder === 'escort').length

    // 3. Step back to East Ridge and let Kestrel + 4-man escort navigate West Escape Stairs -> West Cargo Breach -> SW Helipad!
    teleportPlayer(18.0, 0.93, 25.0, 0)
    let reachedGround = false
    for (let stepBlock = 0; stepBlock < 45; stepBlock++) {
      run(60)
      if (hvt.body.translation().y < 1.6) reachedGround = true
      if (g.mission.vipPhase === 'evac_hold' || g.mission.vipPhase === 'escaped') break
    }
    const phaseAtSwPad = g.mission.vipPhase
    const swPad = g.sector.vipLayout!.evacZones[0].pos
    const hvtSwPadPos = hvt.body.translation()
    const hvtDistToSwPad = Math.hypot(hvtSwPadPos.x - swPad.x, hvtSwPadPos.z - swPad.z)
    const escortNearSwPad = g.bots.some(
      (b) =>
        b.anatomy.alive &&
        !b.ai.isHvt &&
        b.ai.squadOrder === 'escort' &&
        Math.hypot(b.body.translation().x - swPad.x, b.body.translation().z - swPad.z) < 16.0,
    )

    // Verify Bullet Time slows evac countdown, then let countdown finish -> Contract Failed!
    const evacBeforeBt = g.mission.vipEvacProgress
    g.toggleBulletTime(true)
    run(60)
    const evacDeltaBt = g.mission.vipEvacProgress - evacBeforeBt
    g.toggleBulletTime(false)

    for (let stepBlock = 0; stepBlock < 22; stepBlock++) {
      run(60)
      if (g.mission.failed) break
    }
    const missionFailed = g.mission.failed
    const failReason = g.mission.failReason
    const phaseAfterEscape = g.mission.vipPhase
    const hvtExtractedClean = hvt.ai.extracted && !hvt.model.root.visible

    // 4. KeyR restarts cleanly from Failed Debrief!
    g.key('KeyR')
    g.release()
    run(4)
    const restartedClean =
      !g.mission.failed &&
      g.mission.vipPhase === 'patrol' &&
      g.smokeClouds.length === 0 &&
      g.bots.some((b) => b.ai.isHvt && b.anatomy.alive && !b.ai.extracted)

    // 5. Proactive Mainframe Upload Breakout (from West Bio-Lab) -> Kestrel bolts EAST to the SE Armored Evac Pad!
    g.settings.god = true
    teleportPlayer(-11.5, 0.93, -3.1, 0)
    run(2)
    g.key('KeyF')
    g.release()
    run(300) // 5.0s into 12s upload -> crosses 35% proactive breakout trigger!
    const hvt2 = g.bots.find((b) => b.ai.isHvt)!
    const mainframeTriggeredBreakout =
      g.mission.vipPhase === 'breakout' && g.mission.vipBreakoutReason === 'mainframe'
    const choseSeEvacPad = g.mission.vipEvacZoneIdx === 1 && g.mission.vipEvacLabel === 'SE EVAC PAD'

    // Let Kestrel reach SE Armored Evac Pad (18.5, 0, 24.5), tick into countdown, then INTERCEPT & kill him!
    teleportPlayer(-17.0, 0.93, 24.5, 0)
    for (let stepBlock = 0; stepBlock < 45; stepBlock++) {
      run(60)
      if (g.mission.vipPhase === 'evac_hold') break
    }
    run(240)
    const sePad = g.sector.vipLayout!.evacZones[1].pos
    const hvtSePos = hvt2.body.translation()
    const reachedSePad =
      g.mission.vipPhase === 'evac_hold' && Math.hypot(hvtSePos.x - sePad.x, hvtSePos.z - sePad.z) < 5.5
    const progressBeforeIntercept = g.mission.vipEvacProgress

    g.selectWeapon('vx07')
    teleportPlayer(hvtSePos.x - 2.6, 0.93, hvtSePos.z, -Math.PI * 0.5)
    run(10)
    const p2Now = hvt2.body.translation()
    aim(new V(p2Now.x, p2Now.y + 0.42, p2Now.z))
    g.key('Fire')
    run(2)
    g.release()
    if (hvt2.anatomy.alive) {
      const p2b = hvt2.body.translation()
      aim(new V(p2b.x, p2b.y + 0.72, p2b.z))
      g.key('Fire')
      run(2)
      g.release()
    }
    const interceptedAliveFalse = !hvt2.anatomy.alive
    const interceptedHvtElim = g.mission.hvtEliminated
    const interceptedPhase = g.mission.vipPhase
    const interceptedNotFailed = !g.mission.failed

    // Regression check: killing a soldier outside +/-22.5m (SE Evac Pad at z=24.5) must NOT snap their ragdoll inward to z=21!
    const killSpotZ = p2Now.z
    run(60)
    const corpseStayDist = Math.hypot(hvt2.corpsePos.x - p2Now.x, hvt2.corpsePos.z - p2Now.z)
    const corpseStayedOutside22 = killSpotZ > 22.0 && hvt2.corpsePos.z > 22.0 && corpseStayDist < 3.0

    return {
      bunkerPhase,
      hvtStayedUpstairs,
      escortsInBunker,
      marksmanHeldHighGround,
      phaseAfterEastStairs,
      reasonAfterEastStairs,
      smokeDeployed,
      tookWestEscapeStairs,
      choseSwHelipad,
      escortsOnBreakout,
      reachedGround,
      phaseAtSwPad,
      hvtDistToSwPad,
      escortNearSwPad,
      evacDeltaBt,
      missionFailed,
      failReason,
      phaseAfterEscape,
      hvtExtractedClean,
      restartedClean,
      mainframeTriggeredBreakout,
      choseSeEvacPad,
      reachedSePad,
      progressBeforeIntercept,
      interceptedAliveFalse,
      interceptedHvtElim,
      interceptedPhase,
      interceptedNotFailed,
      corpseStayedOutside22,
    }
  })

  expect(res.bunkerPhase).toBe('bunker')
  expect(res.hvtStayedUpstairs).toBe(true)
  expect(res.escortsInBunker).toBeGreaterThanOrEqual(4)
  expect(res.marksmanHeldHighGround).toBe(true)
  expect(res.phaseAfterEastStairs).toBe('breakout')
  expect(res.reasonAfterEastStairs).toBe('breach')
  expect(res.smokeDeployed).toBe(true)
  expect(res.tookWestEscapeStairs).toBe(true)
  expect(res.choseSwHelipad).toBe(true)
  expect(res.escortsOnBreakout).toBeGreaterThanOrEqual(3)
  expect(res.reachedGround).toBe(true)
  expect(res.phaseAtSwPad).toBe('evac_hold')
  expect(res.hvtDistToSwPad).toBeLessThan(5.0)
  expect(res.escortNearSwPad).toBe(true)
  expect(res.evacDeltaBt).toBeLessThan(0.03)
  expect(res.missionFailed).toBe(true)
  expect(res.failReason).toBe('hvt_escaped')
  expect(res.phaseAfterEscape).toBe('escaped')
  expect(res.hvtExtractedClean).toBe(true)
  expect(res.restartedClean).toBe(true)
  expect(res.mainframeTriggeredBreakout).toBe(true)
  expect(res.choseSeEvacPad).toBe(true)
  expect(res.reachedSePad).toBe(true)
  expect(res.progressBeforeIntercept).toBeGreaterThan(0.15)
  expect(res.interceptedAliveFalse).toBe(true)
  expect(res.interceptedHvtElim).toBe(true)
  expect(res.interceptedPhase).toBe('eliminated')
  expect(res.interceptedNotFailed).toBe(true)
  expect(res.corpseStayedOutside22).toBe(true)
})

test('Ironspire Vault (Sector 03): Blueprint download + bonus, Air Strike base cratering, walkable crater pit, DSP audio & zero leaks', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const dspUrl = '/src/audioDsp.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const dsp: typeof import('../src/audioDsp') = await import(dspUrl)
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

    const baseColliders = g.world.colliders.len()
    const baseBodies = g.world.bodies.len()

    // 1. Deploy to Sector 03: Ironspire Vault -> starts at safe elevated Overlook Ridge (~62m from base!)
    g.setMode('airstrike')
    run(12)
    const spawnPos = g.player.translation()
    const baseCenter = g.sector.airstrikeZone!.center
    const spawnDistFromBase = Math.hypot(spawnPos.x - baseCenter.x, spawnPos.z - baseCenter.z)
    const startedOnOverlook = spawnPos.y > 4.8 && spawnDistFromBase > 55
    const startedStealth = g.mission.alertLevel === 'stealth' && g.mission.kind === 'blueprint'
    const allVaultSpawnsWalkable =
      (g.sector.botSpawns ?? []).every((s) => g.nav.isWalkable(s.x, s.z)) &&
      (g.sector.qrfSpawns ?? []).every((s) => g.nav.isWalkable(s.x, s.z))

    // 2. Path A — Equip [6] LD-9 Valkyrie from safe Overlook Ridge, paint base, call Air Strike & crater entire base!
    g.key('Digit6')
    g.release()
    run(4)
    const equippedDesignator = g.weaponId === 'airstrike'
    aim(new V(0, 1.5, -10))
    run(2)
    const previewLockedBase = g.airstrike.preview.valid && g.airstrike.preview.mode === 'base'
    g.key('Fire')
    run(2)
    g.release()
    const strikeCalled = g.airstrike.active && g.airstrike.willCraterBase

    // Advance 3.6s (216 ticks) through twin-jet flyover, 6 bomb drops, and centerpiece bunker-buster cratering!
    run(225)
    const baseCratered = !!g.sector.isBaseCratered?.()
    const blueprintDestroyedNoBonus =
      g.mission.blueprintDestroyed && !g.mission.blueprintStolen && !g.mission.bonusEarned
    const hvtKilledByStrike = g.mission.hvtEliminated && g.mission.hvtKilledByAirstrike
    const allBaseGuardsDead = g.bots.every((b) => !b.anatomy.alive)
    const allPropsDestroyed = g.props.every((p) => p.destroyed)
    const exfilUnlockedByStrike = g.mission.exfilUnlocked
    const playerSurvivedOnOverlook = g.health === 100

    // Walk down into the sculpted 3D blast crater pit at (0, -10) -> verifies walkable recessed crater trimesh!
    teleportPlayer(0, 1.5, -10, 0)
    run(90) // Settle cleanly onto crater floor (~y = -2.35m -> player center ~ -1.4m!)
    const craterPlayerY = g.player.translation().y
    const walkedInsideCraterPit = g.grounded && craterPlayerY < -0.8 && craterPlayerY > -3.0

    // Extract at SW Helipad -> Contract Complete with SCORCHED EARTH rating!
    const ex = g.sector.exfilPos!
    teleportPlayer(ex.x, 0.93, ex.z, 0)
    run(6)
    const strikeMissionComplete = g.mission.completed && g.mission.rating === 'SCORCHED EARTH'

    // 3. Reset restores pristine intact base & Path B — Assault on foot to steal Secret Blueprint (+Bonus) & kill VIP!
    g.reset()
    g.settings.god = true
    run(4)
    const baseRestoredIntact =
      !g.sector.isBaseCratered?.() &&
      g.bots.length === 13 &&
      g.bots.every((b) => b.anatomy.alive) &&
      g.props.every((p) => !p.destroyed)

    const bpPos = g.sector.terminals.find((t) => t.id === 'mainframe')!.pos
    teleportPlayer(bpPos.x, 0.93, bpPos.z + 1.7, 0)
    run(2)
    g.key('KeyF')
    g.release()
    const downloadStarted = g.mission.uploadState === 'uploading'
    run(750) // Complete 12s Secret Blueprint download!
    const blueprintStolenWithBonus =
      g.mission.uploadState === 'complete' && g.mission.blueprintStolen && g.mission.bonusEarned

    // Hybrid play: after stealing the blueprint, step back to the ridge and Air Strike the base to finish the VIP!
    teleportPlayer(0, 5.13, 52.5, 0)
    g.selectWeapon('airstrike')
    run(4)
    g.callAirstrike(new V(0, 0, -10))
    run(225)
    const hybridCraterKeptBonus =
      !!g.sector.isBaseCratered?.() &&
      g.mission.blueprintStolen &&
      g.mission.bonusEarned &&
      !g.mission.blueprintDestroyed &&
      g.mission.hvtEliminated &&
      g.mission.exfilUnlocked

    // 4. Verify Air Strike DSP audio buffers synthesize cleanly with strong energy & zero NaNs
    const sr = 44100
    const lockBuf = dsp.synthDesignatorLock(sr)
    const radBuf = dsp.synthAirstrikeRadio(sr, 'inbound')
    const jetBuf = dsp.synthJetFlyover(sr)
    const whisBuf = dsp.synthBombWhistle(sr, 0)
    const megaBuf = dsp.synthAirstrikeBlast(sr, true, 0)
    const checkFinitePeak = (arr: Float32Array) => {
      let peak = 0
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i]
        if (!Number.isFinite(v)) return -1
        if (Math.abs(v) > peak) peak = Math.abs(v)
      }
      return peak
    }
    const audioPeaksValid =
      checkFinitePeak(lockBuf) > 0.3 &&
      checkFinitePeak(radBuf) > 0.3 &&
      checkFinitePeak(jetBuf[0]) > 0.3 &&
      checkFinitePeak(jetBuf[1]) > 0.3 &&
      checkFinitePeak(whisBuf) > 0.3 &&
      checkFinitePeak(megaBuf[0]) > 0.5 &&
      checkFinitePeak(megaBuf[1]) > 0.5

    // 5. Round-trip leak check across all 3 sectors (sandbox -> mission -> airstrike -> sandbox)
    g.setMode('sandbox')
    g.setMode('mission')
    g.setMode('airstrike')
    g.setMode('sandbox')
    const afterColliders = g.world.colliders.len()
    const afterBodies = g.world.bodies.len()

    return {
      startedOnOverlook,
      startedStealth,
      allVaultSpawnsWalkable,
      equippedDesignator,
      previewLockedBase,
      strikeCalled,
      baseCratered,
      blueprintDestroyedNoBonus,
      hvtKilledByStrike,
      allBaseGuardsDead,
      allPropsDestroyed,
      exfilUnlockedByStrike,
      playerSurvivedOnOverlook,
      craterPlayerY,
      walkedInsideCraterPit,
      strikeMissionComplete,
      baseRestoredIntact,
      downloadStarted,
      blueprintStolenWithBonus,
      hybridCraterKeptBonus,
      audioPeaksValid,
      baseColliders,
      afterColliders,
      baseBodies,
      afterBodies,
    }
  })

  expect(res.startedOnOverlook).toBe(true)
  expect(res.startedStealth).toBe(true)
  expect(res.allVaultSpawnsWalkable).toBe(true)
  expect(res.equippedDesignator).toBe(true)
  expect(res.previewLockedBase).toBe(true)
  expect(res.strikeCalled).toBe(true)
  expect(res.baseCratered).toBe(true)
  expect(res.blueprintDestroyedNoBonus).toBe(true)
  expect(res.hvtKilledByStrike).toBe(true)
  expect(res.allBaseGuardsDead).toBe(true)
  expect(res.allPropsDestroyed).toBe(true)
  expect(res.exfilUnlockedByStrike).toBe(true)
  expect(res.playerSurvivedOnOverlook).toBe(true)
  expect(res.walkedInsideCraterPit).toBe(true)
  expect(res.strikeMissionComplete).toBe(true)
  expect(res.baseRestoredIntact).toBe(true)
  expect(res.downloadStarted).toBe(true)
  expect(res.blueprintStolenWithBonus).toBe(true)
  expect(res.hybridCraterKeptBonus).toBe(true)
  expect(res.audioPeaksValid).toBe(true)
  expect(res.afterColliders).toBe(res.baseColliders)
  expect(res.afterBodies).toBe(res.baseBodies)
})

test('browser E2E: M opens multi-level Sector Select Menu, switches between Blackglass, Ironspire Air Strike Crater & Sandbox', async ({
  page,
}, info) => {
  test.setTimeout(120_000)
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
  await expect(page.locator('#modeLabel')).toHaveText('SECTORS')

  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  // Press F2 -> opens the Unified Sector Select tab showing all 6 sectors with Dustfall active!
  await page.keyboard.press('F2')
  await expect(page.locator('#levelMenu')).toBeVisible()
  await expect(page.locator('#levelMenu .levelCard')).toHaveCount(6)
  await expect(page.locator('#levelMenu .levelCard[data-sector="sandbox"]')).toHaveClass(/current/)
  await snapshot('level-select-menu')

  // Select Sector 02: Blackglass Compound from the Level Select Menu
  await page.locator('#levelMenu .levelCard[data-sector="mission"] .levelDeploy').click()
  await expect(page.locator('#levelMenu')).toBeHidden()
  await expect(page.locator('#location')).toContainText('BLACKGLASS COMPOUND')
  await expect(page.locator('#missionTracker')).toBeVisible()
  await expect(page.locator('#alertBadge')).toHaveText('STEALTH')
  await expect(page.locator('#wpMainframe')).toBeVisible()
  await expect(page.locator('#wpHvt')).toBeVisible()
  await expect(page.locator('#wpExfil')).toBeHidden()
  await expect(page.locator('#combatLabel')).toHaveText('ENGAGING')
  await page.waitForTimeout(250)
  await snapshot('mission-ridge')

  // Sprint forward and Super Soldier jump cleanly over the 2.1m checkpoint blast wall into Blackglass Compound!
  await page.keyboard.down('ShiftLeft')
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1600)
  await page.keyboard.press('Space')
  await expect(page.locator('#objInfiltrate')).toHaveClass(/done/, { timeout: 15000 })
  await page.keyboard.up('KeyW')
  await page.keyboard.up('ShiftLeft')
  await snapshot('mission-courtyard')

  // Press F2 again -> switch to Sector 03: Ironspire Vault (Blueprint Heist & Air Strike Test!)
  await page.keyboard.press('F2')
  await expect(page.locator('#levelMenu')).toBeVisible()
  await expect(page.locator('#levelMenu .levelCard[data-sector="mission"]')).toHaveClass(/current/)
  await page.locator('#levelMenu .levelCard[data-sector="airstrike"] .levelDeploy').click()
  await expect(page.locator('#levelMenu')).toBeHidden()
  await expect(page.locator('#location')).toContainText('IRONSPIRE VAULT')
  await expect(page.locator('#mTitle')).toContainText('IRONSPIRE')
  await expect(page.locator('#objUploadText')).toContainText('Blueprint')
  await expect(page.locator('#objAirstrikeHint')).toBeVisible()
  await page.waitForTimeout(250)
  await snapshot('ironspire-overlook')

  // Equip [6] LD-9 Valkyrie Air Strike Designator, raise optical rangefinder (RMB), paint base & call Air Strike!
  await page.keyboard.press('6')
  await expect(page.locator('#gunName')).toContainText('LD-9 VALKYRIE')
  await page.mouse.down({ button: 'right' })
  await expect(page.locator('#designatorHud')).toBeVisible()
  await expect(page.locator('#desStatus')).toContainText('BASE LOCKED')
  await page.waitForTimeout(200)
  await snapshot('airstrike-optics')
  await page.mouse.down({ button: 'left' })
  await page.waitForTimeout(100)
  await page.mouse.up({ button: 'left' })
  await page.mouse.up({ button: 'right' })
  await expect(page.locator('#message')).toContainText('VALKYRIE FLIGHT INBOUND')
  await page.waitForTimeout(2400)
  await snapshot('airstrike-impact')

  // Wait for base cratering transformation & verify objectives update cleanly
  await expect(page.locator('#alertBadge')).toHaveText('CRATERED', { timeout: 15000 })
  await expect(page.locator('#objUploadText')).toContainText('Destroyed')
  await expect(page.locator('#objHvt')).toHaveClass(/done/)
  await expect(page.locator('#objExfil')).toBeVisible()
  await page.waitForTimeout(600)
  await snapshot('ironspire-cratered')

  // Esc Command Center reflects Ironspire Vault selector & live tuning sliders
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="sectors"]').click()
  await expect(page.locator('#sectorMode')).toHaveValue('airstrike')
  await expect(page.locator('#reset')).toHaveText('Restart mission')
  await page.locator('#ccNav .ccNavBtn[data-tab="ai"]').click()
  await expect(page.locator('#squadRow')).toBeHidden()
  await page.locator('#ccNav .ccNavBtn[data-tab="operator"]').click()
  await expect(page.locator('#jumpHeight')).toBeVisible()
  await snapshot('mission-menu')

  // Switch back to Dustfall Sandbox via Sectors tab quick selector
  await page.locator('#ccNav .ccNavBtn[data-tab="sectors"]').click()
  await page.locator('#sectorMode').selectOption('sandbox')
  await expect(page.locator('#reset')).toHaveText('Reset range')
  await page.locator('#ccNav .ccNavBtn[data-tab="ai"]').click()
  await expect(page.locator('#squadRow')).toBeVisible()
  await page.locator('#resume').click()
  await expect(page.locator('#location')).toContainText('DUSTFALL RANGE')
  await expect(page.locator('#missionTracker')).toBeHidden()
  await expect(page.locator('#wpMainframe')).toBeHidden()
  await expect(page.locator('#modeLabel')).toHaveText('SECTORS')
  await expect(page.locator('.marker')).toHaveCount(5)

  expect(errors).toEqual([])
})

test('hardening pass 4 mission invariants: crater->reset barrier solidity, extracted HVT hygiene, airstrike VFX pool concurrency & elevated/Sector-03 AI + worldTime lastHurtTime', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const g = await createSandbox()
    const gAny = g as unknown as {
      sector: {
        craterBase?: () => void
        vipLayout?: {
          deckMinY: number
          chokePoints: readonly { x: number; y: number; z: number; side: string }[]
        }
      }
      destructibles: {
        barriers: {
          collider: { isEnabled: () => boolean; collisionGroups: () => number; solverGroups: () => number }
          worldCenter: InstanceType<typeof V>
          stage: number
        }[]
        glassPanes: { collider: { isEnabled: () => boolean }; stage: number }[]
        applyBlast: (origin: InstanceType<typeof V>, radius: number) => unknown[]
        applyHit: (collider: unknown, weapon: string) => unknown
      }
      airstrike: {
        shockwaves: { active: boolean; age: number; maxAge: number }[]
        fireballs: { active: boolean; age: number; maxAge: number }[]
        spawnShockwave: (pos: InstanceType<typeof V>, r: number, maxAge: number, mega: boolean) => void
        spawnFireball: (
          pos: InstanceType<typeof V>,
          vel: InstanceType<typeof V>,
          s0: number,
          s1: number,
          maxAge: number,
          core: boolean,
        ) => void
        clear: () => void
      }
      smokeClouds: { pos: InstanceType<typeof V> }[]
      grenades: {
        visual: unknown
        pos: InstanceType<typeof V>
        previous: InstanceType<typeof V>
        vel: InstanceType<typeof V>
        rot: InstanceType<typeof V>
        fuse: number
        maxFuse: number
        beepTimer: number
        owner: unknown
      }[]
      extractHvtBot: () => void
      collectTargets: () => unknown[]
      deployBreakoutSmoke: () => void
      ray: (
        origin: InstanceType<typeof V>,
        dir: InstanceType<typeof V>,
        len: number,
      ) => { collider: unknown } | null
    }

    // 1. H3: Sector 03 craterBase() disables destructibles cleanly (no phantom crater blast hits), and reset() restores solid enabled barrier colliders!
    g.setMode('airstrike')
    const barrierCountBefore = gAny.destructibles.barriers.length
    gAny.sector.craterBase?.()
    const craterBlastHits = gAny.destructibles.applyBlast(new V(0, 0.5, -10), 40).length
    const craterDirectHit = gAny.destructibles.applyHit(gAny.destructibles.barriers[0].collider, 'k50')
    const glassStayedDisabledAfterBlast = gAny.destructibles.glassPanes.every((p) => !p.collider.isEnabled())

    g.reset()
    const allBarriersReenabled =
      gAny.destructibles.barriers.length === barrierCountBefore &&
      gAny.destructibles.barriers.every(
        (seg) =>
          seg.collider.isEnabled() &&
          seg.collider.collisionGroups() !== 0 &&
          seg.collider.solverGroups() !== 0,
      )
    const b0 = gAny.destructibles.barriers[0]
    const barrierRayHit = gAny.ray(
      new V(b0.worldCenter.x, b0.worldCenter.y, b0.worldCenter.z + 3),
      new V(0, 0, -1),
      6,
    )
    const restoredBarrierSolidToRay = barrierRayHit?.collider === b0.collider

    // 2. H5: Airstrike shockwave & fireball pools allocate free slots before evicting active slots, and clear() zeroes ages
    gAny.airstrike.clear()
    for (let i = 0; i < 4; i++) {
      for (const sw of gAny.airstrike.shockwaves) if (sw.active) sw.age += 0.15
      gAny.airstrike.spawnShockwave(new V(i * 2, 0.2, -10), 12, 0.8, false)
    }
    for (let i = 0; i < 6; i++) {
      for (const fb of gAny.airstrike.fireballs) if (fb.active) fb.age += 0.15
      gAny.airstrike.spawnFireball(new V(i * 2, 1, -10), new V(0, 4, 0), 1, 5, 1.2, i === 0)
    }
    const activeShockwaves = gAny.airstrike.shockwaves.filter((s) => s.active).length
    const activeFireballs = gAny.airstrike.fireballs.filter((f) => f.active).length
    gAny.airstrike.clear()
    const poolAgesReset =
      gAny.airstrike.shockwaves.every((s) => !s.active && s.age === 0) &&
      gAny.airstrike.fireballs.every((f) => !f.active && f.age === 0)

    // 3. H9 (Sector 03): deployBreakoutSmoke uses Sector 03 north-shifted Command Tower chokePoints (z < -18.5)
    g.reset()
    const s3Hvt = g.bots.find((b) => b.ai.isHvt)!
    s3Hvt.body.setTranslation(new V(-1.5, 4.59, -23.5), true)
    g.player.setTranslation(new V(6, 4.53, -22.5), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.look()
    gAny.smokeClouds.length = 0
    gAny.deployBreakoutSmoke()
    const s3SmokeEastZ = gAny.smokeClouds[0]?.pos.z ?? 0
    const s3SmokeAlignedWithTower = s3SmokeEastZ < -21.5

    // 4. H4: Extracted HVT disables & zero-groups Rapier collider, keeps shadow hidden in sync(), cannot be killed in Free Roam, and stays extracted across toggleHostile()
    g.setMode('mission')
    g.settings.vitalOverlay = 'always'
    const hvt = g.bots.find((b) => b.ai.isHvt)!
    const hvtPos = new V(-20, 0.99, 20)
    hvt.body.setTranslation(hvtPos, true)
    g.world.propagateModifiedBodyPositionsToColliders()
    gAny.extractHvtBot()
    const colliderDisabledAndZeroed =
      !hvt.collider.isEnabled() &&
      hvt.collider.collisionGroups() === 0 &&
      hvt.collider.solverGroups() === 0 &&
      !hvt.body.isEnabled()
    g.sync(1)
    const shadowAndVitalsHiddenAfterSync =
      !hvt.shade.visible &&
      !hvt.model.vitalOverlay.head.visible &&
      !hvt.model.vitalOverlay.heart.visible &&
      !hvt.model.vitalOverlay.graceRing.visible
    const excludedFromTargets = !gAny.collectTargets().includes(hvt)

    // Fire directly at the extracted HVT's former position in Free Roam -> must NOT kill or increment kills
    const killsBefore = g.kills
    g.player.setTranslation(new V(-20, 0.93, 24), true)
    g.look()
    g.select(1) // K-50
    const toHvt = new V(-20, 1.55, 20).sub(g.eye).normalize()
    g.yaw = Math.atan2(-toHvt.x, -toHvt.z)
    g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, toHvt.y)))
    g.look()
    g.key('Fire')
    g.tick()
    g.keys.delete('Fire')
    const immuneInFreeRoam = hvt.anatomy.alive && !hvt.ragdoll && g.kills === killsBefore

    // Toggle Combat OFF then ON -> must keep HVT extracted
    g.toggleHostile(false)
    g.toggleHostile(true)
    const stayedExtractedAcrossToggle = hvt.ai.extracted

    // 5. H9 (Elevated grenade evasion + platformOverwatch + worldTime lastHurtTime)
    g.reset()
    const deckGuard = g.bots.find((b) => b.home.y > 3.5 && !b.ai.isHvt)!
    deckGuard.ai.alertState = 'alert'
    deckGuard.ai.state = 'engage'
    deckGuard.ai.stateTimer = 2
    const dPos = deckGuard.body.translation()
    const grVisual = g.fx.acquireGrenade()!
    // Ground-floor grenade directly below the 3.6m Command Deck must NOT trigger evasion upstairs
    gAny.grenades.push({
      visual: grVisual,
      pos: new V(dPos.x, 0.25, dPos.z),
      previous: new V(dPos.x, 0.25, dPos.z),
      vel: new V(),
      rot: new V(),
      fuse: 1.5,
      maxFuse: 2.15,
      beepTimer: 1,
      owner: g.player,
    })
    g.tick()
    const groundGrenadeIgnoredUpstairs = (deckGuard.ai.state as string) !== 'evade'
    // Command Deck grenade at y = 3.7m right beside the guard MUST trigger evasion!
    gAny.grenades[0].pos.set(dPos.x + 1.0, 3.72, dPos.z)
    gAny.grenades[0].previous.set(dPos.x + 1.0, 3.72, dPos.z)
    g.tick()
    const deckGrenadeTriggersEvade = (deckGuard.ai.state as string) === 'evade'
    gAny.grenades.length = 0
    g.fx.releaseGrenade(grVisual)

    // Accumulate Bullet Time drift (time > worldTime) and verify non-lethal hit stamps lastHurtTime = worldTime
    g.setMode('sandbox')
    g.toggleHostile(false)
    g.key('BulletTime')
    for (let i = 0; i < 60; i++) g.tick()
    g.key('BulletTime')
    const targetBot = g.bots[0]
    targetBot.body.setTranslation(new V(0, 0.99, 10), true)
    g.player.setTranslation(new V(0, 0.93, 14), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.tick()
    g.select(0) // VX-07 (non-lethal leg hit)
    g.look()
    const aimLeg = new V(0.14, 0.52, 10).sub(g.eye).normalize()
    g.yaw = Math.atan2(-aimLeg.x, -aimLeg.z)
    g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, aimLeg.y)))
    g.look()
    g.key('Fire')
    for (let i = 0; i < 4 && targetBot.ai.lastHurtTime < 0; i++) g.tick()
    g.keys.delete('Fire')
    const lastHurtUsesWorldTime =
      g.time - g.worldTime > 0.3 &&
      targetBot.ai.lastHurtTime > 0 &&
      Math.abs(targetBot.ai.lastHurtTime - g.worldTime) < 0.05

    // Dustfall Range platformOverwatch (cover id 17, y=2.0) stays inCover without oscillating
    g.reset()
    g.toggleHostile(true)
    const mBot = g.bots.find((b) => b.role === 'marksman') ?? g.bots[0]
    mBot.body.setTranslation(new V(16.8, 2.99, -2.8), true)
    mBot.ai.state = 'inCover'
    mBot.ai.coverId = 17
    mBot.ai.coverLow = true
    mBot.ai.stateTimer = 2.0
    mBot.ai.coverPos.set(16.8, 2.99, -2.8)
    mBot.ai.peekPos.set(15.2, 2.99, -2.8)
    g.player.setTranslation(new V(0, 0.93, 14), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.look()
    g.tick()
    const platformOverwatchHeld = mBot.ai.state === 'inCover'

    return {
      craterDestructiblesInert:
        craterBlastHits === 0 && craterDirectHit === null && glassStayedDisabledAfterBlast,
      restoredBarriersSolid: allBarriersReenabled && restoredBarrierSolidToRay,
      airstrikePoolConcurrency: activeShockwaves === 4 && activeFireballs === 6 && poolAgesReset,
      s3SmokeAlignedWithTower,
      extractedHvtHygiene:
        colliderDisabledAndZeroed &&
        shadowAndVitalsHiddenAfterSync &&
        excludedFromTargets &&
        immuneInFreeRoam &&
        stayedExtractedAcrossToggle,
      elevatedGrenadeFixed: groundGrenadeIgnoredUpstairs && deckGrenadeTriggersEvade,
      lastHurtUsesWorldTime,
      platformOverwatchHeld,
    }
  })

  expect(res).toEqual({
    craterDestructiblesInert: true,
    restoredBarriersSolid: true,
    airstrikePoolConcurrency: true,
    s3SmokeAlignedWithTower: true,
    extractedHvtHygiene: true,
    elevatedGrenadeFixed: true,
    lastHurtUsesWorldTime: true,
    platformOverwatchHeld: true,
  })
})

test('browser E2E: Mission Debrief buttons (Replay, Free Roam, Sectors, Sandbox) are tappable via touchscreen while pointer-locked', async ({
  page,
  context,
}) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })
  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  const cdp = await context.newCDPSession(page)
  const touchTapButton = async (selector: string, driftX = 0, driftY = 0, id = 1) => {
    const pt = await page.locator(selector).evaluate((node) => {
      const r = node.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: pt.x, y: pt.y, id }],
    })
    if (driftX !== 0 || driftY !== 0) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: pt.x + driftX, y: pt.y + driftY, id }],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
  }

  const completeIronspireByAirstrike = async () => {
    await expect(page.locator('#alertBadge')).toHaveText('STEALTH', { timeout: 15000 })
    await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')

    // Equip LD-9 Valkyrie Designator [6], lock onto base, and call Air Strike from Overlook Ridge
    await page.keyboard.press('6')
    await expect(page.locator('#gunName')).toContainText('LD-9 VALKYRIE')
    await page.mouse.down({ button: 'right' })
    await expect(page.locator('#designatorHud')).toBeVisible()
    await expect(page.locator('#desStatus')).toContainText('BASE LOCKED')
    await page.waitForTimeout(150)
    await page.mouse.down({ button: 'left' })
    await page.waitForTimeout(120)
    await page.mouse.up({ button: 'left' })
    await page.mouse.up({ button: 'right' })
    await expect(page.locator('#alertBadge')).toHaveText('CRATERED', { timeout: 30000 })
    await expect(page.locator('#wpExfil')).toBeVisible()

    // Sprint down the Overlook central ramp (north) to the valley floor, aim directly at the Extraction waypoint, and sprint onto the pad
    await page.keyboard.down('ShiftLeft')
    await page.keyboard.down('KeyW')
    await expect
      .poll(
        async () => {
          const txt = (await page.locator('#wpExfilDist').textContent()) ?? '999m'
          return parseInt(txt, 10)
        },
        { timeout: 25000 },
      )
      .toBeLessThanOrEqual(24)
    await page.keyboard.up('KeyW')

    // Center the projected Extraction waypoint on the crosshair, then sprint straight onto the helipad
    for (let step = 0; step < 12; step++) {
      const dx = await page.evaluate(() => {
        const r = document.getElementById('wpExfil')!.getBoundingClientRect()
        return r.left + r.width / 2 - window.innerWidth / 2
      })
      if (Math.abs(dx) < 48) break
      const moveX = Math.max(-260, Math.min(260, dx * 0.85))
      await page.evaluate((mx) => {
        window.dispatchEvent(new MouseEvent('mousemove', { movementX: mx, movementY: 0 }))
      }, moveX)
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(undefined))))
    }

    await page.keyboard.down('KeyW')
    await expect(page.locator('#missionDebrief')).toBeVisible({ timeout: 25000 })
    await page.keyboard.up('KeyW')
    await page.keyboard.up('ShiftLeft')
    await expect(page.locator('#debriefTitle')).toHaveText('IRONSPIRE CRATERED')
    await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')
  }

  // Lower render scale to 70% so software WebGL completes 3 full airstrike+exfil loops briskly
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="settings"]').click()
  await page.locator('#quality').selectOption('0.7')
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()

  // Deploy to Sector 03: Ironspire Vault
  await page.keyboard.press('F2')
  await expect(page.locator('#levelMenu')).toBeVisible()
  await page.locator('#levelMenu .levelCard[data-sector="airstrike"] .levelDeploy').click()
  await expect(page.locator('#levelMenu')).toBeHidden()

  // Complete Sector 03 and verify Sectors + Free Roam debrief buttons via touchscreen while pointer-locked
  await completeIronspireByAirstrike()

  // 1. Tap SECTORS [M] -> opens #levelMenu; close to return to debrief card
  await touchTapButton('#debriefSectors', 0, 0, 10)
  await expect(page.locator('#levelMenu')).toBeVisible()
  await page.locator('#levelClose').click()
  await expect(page.locator('#levelMenu')).toBeHidden()
  await expect(page.locator('#missionDebrief')).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')

  // 2. Tap FREE ROAM (with 16px finger drift) -> dismisses debrief while staying in Ironspire Vault
  await touchTapButton('#debriefRoam', 16, 5, 11)
  await expect(page.locator('#missionDebrief')).toBeHidden()
  await expect(page.locator('#location')).toContainText('IRONSPIRE VAULT')
  await expect(page.locator('#menu')).toBeHidden()
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')

  // 3. Restart Sector 03 via HUD [M] SECTORS button touch tap, complete again, and tap REPLAY [R] -> restarts mission cleanly
  await touchTapButton('#modeToggle', 0, 0, 12)
  await expect(page.locator('#levelMenu')).toBeVisible()
  await page.locator('#levelMenu .levelCard[data-sector="airstrike"] .levelRestart').click()
  await expect(page.locator('#levelMenu')).toBeHidden()
  await completeIronspireByAirstrike()
  await touchTapButton('#debriefReplay', 10, -4, 13)
  await expect(page.locator('#missionDebrief')).toBeHidden()
  await expect(page.locator('#alertBadge')).toHaveText('STEALTH', { timeout: 15000 })
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')

  // 4. Complete once more and tap SANDBOX -> returns to Dustfall Sandbox cleanly
  await completeIronspireByAirstrike()
  await touchTapButton('#debriefSandbox', 0, 0, 14)
  await expect(page.locator('#missionDebrief')).toBeHidden()
  await expect(page.locator('#missionTracker')).toBeHidden()
  await expect(page.locator('#location')).toContainText('DUSTFALL RANGE')
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')

  expect(errors).toEqual([])
})

test('VIP close-protection convoy tactics: dynamic route-aware point-man, forward shield interposition, anti-cavalier fallback, upper-deck cohesion & Ironspire parity', async ({
  page,
}) => {
  test.setTimeout(90_000)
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
    function teleportPlayer(x: number, y: number, z: number, yaw = 0) {
      g.player.setTranslation(new V(x, y, z), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.velocity.setScalar(0)
      g.yaw = yaw
      g.pitch = 0
      g.look()
    }

    // --- SCENARIO 1: Blackglass Compound East Breakout -> Player intercepts AHEAD of convoy! ---
    g.setMode('mission')
    g.settings.god = true

    // Start upload in Bio-Lab (West) so VIP breaks EAST toward SE Evac Pad
    teleportPlayer(-11.5, 0.93, -3.1, 0)
    run(2)
    g.key('KeyF')
    g.release()
    run(270) // 4.5s -> passes 35% mainframe threshold -> triggers East breakout!

    const hvt = g.bots.find((b) => b.ai.isHvt)!
    const breakoutEast = g.mission.vipPhase === 'breakout' && g.mission.vipEvacZoneIdx === 1

    // Check dynamic route-aware Point-Man assignment: on East breakout, slot 1 must be EAST of HVT!
    const hvtInitPos = hvt.body.translation()
    const pointManEast = g.bots.find(
      (b) => b.anatomy.alive && b.ai.squadOrder === 'escort' && b.ai.escortSlot === 1,
    )
    const pointManWasAheadOnEast = !!pointManEast && pointManEast.body.translation().x > hvtInitPos.x

    // Let convoy descend to the ground floor (player stays back at West Bio-Lab until they reach ground)
    for (let i = 0; i < 18; i++) {
      run(60)
      if (hvt.body.translation().y < 1.6) break
    }
    const hvtGroundY = hvt.body.translation().y
    const reachedGroundEast = hvtGroundY < 1.6

    // Check upper-deck cohesion: give trailing escorts 4s to finish descending — ZERO escorts should stay stuck upstairs!
    run(240)
    const allCommandEscortsDescended = g.bots
      .filter((b) => b.anatomy.alive && b.ai.squadOrder === 'escort' && b.ai.zone === 'command')
      .every((b) => b.body.translation().y < 2.2)

    // --- SCENARIO 2: Direct Forward Intercept Crowd Fight (exact user bug!) ---
    // Reset to fresh mission, raise alarm & breach East stairs -> triggers West breakout to SW Helipad,
    // wait until convoy reaches ground west lane, then stand directly AHEAD of the convoy and verify
    // escorts screen/engage IN FRONT OF the VIP!
    g.reset()
    g.settings.god = true
    g.mission.triggerFullAlarm(
      new V(15.5, 2.2, -7.5),
      g.bots.map((b, index) => ({
        index,
        team: b.team,
        pos: b.body.translation() as unknown as InstanceType<typeof V>,
        eye: b.body.translation() as unknown as InstanceType<typeof V>,
        aimYaw: b.loc.aimYaw,
        alive: b.anatomy.alive,
        role: b.role,
        ai: b.ai,
        corpsePos: b.corpsePos,
      })),
      g.sector,
    )
    teleportPlayer(15.5, 2.2, -7.5, 0) // Climb East stairs -> triggers West breakout to SW Helipad!
    run(24)
    const hvt2 = g.bots.find((b) => b.ai.isHvt)!
    const pointManWest = g.bots.find(
      (b) => b.anatomy.alive && b.ai.squadOrder === 'escort' && b.ai.escortSlot === 1,
    )
    const pointManWasAheadOnWest =
      !!pointManWest && pointManWest.body.translation().x < hvt2.body.translation().x

    // Let convoy descend West Escape Stairs onto ground level while player waits far East
    teleportPlayer(18.0, 0.93, 18.0, 0)
    for (let i = 0; i < 20; i++) {
      run(60)
      if (hvt2.body.translation().y < 1.6 && hvt2.body.translation().z > -2.0) break
    }

    // Now place player directly AHEAD of the evacuating VIP on the SW approach lane (~11m in front!)
    const hp2 = hvt2.body.translation()
    const swPad = g.sector.vipLayout!.evacZones[0].pos
    const toPadX = swPad.x - hp2.x
    const toPadZ = swPad.z - hp2.z
    const toPadLen = Math.hypot(toPadX, toPadZ) || 1
    const interceptX = Math.max(-28, Math.min(28, hp2.x + (toPadX / toPadLen) * 11.5))
    const interceptZ = Math.max(-20, Math.min(26, hp2.z + (toPadZ / toPadLen) * 11.5))
    teleportPlayer(interceptX, 0.93, interceptZ, Math.atan2(-(hp2.x - interceptX), -(hp2.z - interceptZ)))

    let samplesTotal = 0
    let samplesEscortCloserThanVip = 0
    let vipEverChargedPointBlankAlone = false
    let vipFiredDefensiveShots = false
    let escortEngagedOrScreened = false
    const startVipAmmo = hvt2.ai.ammo
    const startVipVolleys = hvt2.ai.volleysFired

    for (let s = 0; s < 36; s++) {
      run(10) // 6.0 seconds of active forward intercept firefight!
      if (!hvt2.anatomy.alive || hvt2.ai.extracted) break
      const vp = hvt2.body.translation()
      const vipPlDist = Math.hypot(g.eye.x - vp.x, g.eye.z - vp.z)
      const aliveEscorts = g.bots.filter(
        (b) => b.anatomy.alive && !b.ai.extracted && b.ai.squadOrder === 'escort',
      )
      if (aliveEscorts.length === 0) break

      const minEscortPlDist = Math.min(
        ...aliveEscorts.map((e) => {
          const ep = e.body.translation()
          return Math.hypot(g.eye.x - ep.x, g.eye.z - ep.z)
        }),
      )
      // Give escorts 1.0s (first 6 samples) to collapse forward wedge, then assert sustained forward screening!
      if (s >= 6) {
        samplesTotal++
        if (minEscortPlDist < vipPlDist - 0.25) samplesEscortCloserThanVip++
        if (vipPlDist < 4.0 && minEscortPlDist > vipPlDist + 1.5) {
          vipEverChargedPointBlankAlone = true
        }
      }
      if (hvt2.ai.ammo < startVipAmmo || hvt2.ai.volleysFired > startVipVolleys) {
        vipFiredDefensiveShots = true
      }
      if (
        aliveEscorts.some(
          (e) =>
            e.ai.callTag === 'PROTECT!' ||
            e.ai.callTag === 'SHIELD' ||
            e.ai.callTag === 'VANGUARD' ||
            e.ai.callTag === 'SCREEN' ||
            e.ai.callTag === 'SMOKE!' ||
            e.ai.ammo < e.spec.magSize,
        )
      ) {
        escortEngagedOrScreened = true
      }
    }

    // --- SCENARIO 3: Ironspire Vault (Sector 03) VIP Breakout Convoy Parity ---
    g.setMode('airstrike')
    g.settings.god = true
    g.mission.triggerFullAlarm(
      new V(15.5, 2.2, -12.5),
      g.bots.map((b, index) => ({
        index,
        team: b.team,
        pos: b.body.translation() as unknown as InstanceType<typeof V>,
        eye: b.body.translation() as unknown as InstanceType<typeof V>,
        aimYaw: b.loc.aimYaw,
        alive: b.anatomy.alive,
        role: b.role,
        ai: b.ai,
        corpsePos: b.corpsePos,
      })),
      g.sector,
    )
    // Climb East Interior Stairs on Ironspire Vault to trigger Dr. Vance West breakout!
    teleportPlayer(15.5, 2.2, -12.5, 0)
    run(24)
    const vance = g.bots.find((b) => b.ai.isHvt)!
    const vanceBreakout = g.mission.vipPhase === 'breakout'
    const vanceEscorts = g.bots.filter((b) => b.anatomy.alive && b.ai.squadOrder === 'escort').length
    const vancePointMan = g.bots.find(
      (b) => b.anatomy.alive && b.ai.squadOrder === 'escort' && b.ai.escortSlot === 1,
    )
    const vancePointAhead = !!vancePointMan && vancePointMan.body.translation().x < vance.body.translation().x

    // Let Dr. Vance + escorts reach SW Helipad while player stays back on Overlook Ridge -> verify convoy arrives TOGETHER!
    teleportPlayer(0, 5.13, 50.0, 0)
    for (let i = 0; i < 45; i++) {
      run(60)
      if (g.mission.vipPhase === 'evac_hold' || g.mission.vipPhase === 'escaped') break
    }
    const vanceReachedPad = g.mission.vipPhase === 'evac_hold'
    const vaultPad = g.sector.vipLayout!.evacZones[0].pos
    const escortsAtVaultPad = g.bots.filter(
      (b) =>
        b.anatomy.alive &&
        !b.ai.isHvt &&
        b.ai.squadOrder === 'escort' &&
        Math.hypot(b.body.translation().x - vaultPad.x, b.body.translation().z - vaultPad.z) < 13.5,
    ).length

    return {
      breakoutEast,
      pointManWasAheadOnEast,
      reachedGroundEast,
      allCommandEscortsDescended,
      pointManWasAheadOnWest,
      samplesTotal,
      samplesEscortCloserThanVip,
      escortScreenRatio: samplesTotal > 0 ? samplesEscortCloserThanVip / samplesTotal : 0,
      vipEverChargedPointBlankAlone,
      vipFiredDefensiveShots,
      escortEngagedOrScreened,
      vanceBreakout,
      vanceEscorts,
      vancePointAhead,
      vanceReachedPad,
      escortsAtVaultPad,
    }
  })

  expect(res.breakoutEast).toBe(true)
  expect(res.pointManWasAheadOnEast).toBe(true)
  expect(res.reachedGroundEast).toBe(true)
  expect(res.allCommandEscortsDescended).toBe(true)
  expect(res.pointManWasAheadOnWest).toBe(true)
  expect(res.samplesTotal).toBeGreaterThanOrEqual(15)
  // Escorts must stay closer to the player than the VIP for the clear majority of the forward-intercept firefight!
  expect(res.escortScreenRatio).toBeGreaterThanOrEqual(0.75)
  expect(res.vipEverChargedPointBlankAlone).toBe(false)
  expect(res.escortEngagedOrScreened).toBe(true)
  // VIP still fights back defensively instead of becoming passive!
  expect(res.vipFiredDefensiveShots).toBe(true)
  // Ironspire Vault parity: cohesive multi-escort convoy arrives together at evac pad
  expect(res.vanceBreakout).toBe(true)
  expect(res.vanceEscorts).toBeGreaterThanOrEqual(4)
  expect(res.vancePointAhead).toBe(true)
  expect(res.vanceReachedPad).toBe(true)
  expect(res.escortsAtVaultPad).toBeGreaterThanOrEqual(2)
})

test('dynamic HE Air Strike upgrade: real wall breaches & craters on tactical targets, progressive Ironspire HE demolition, preserved multi-crater ruins, grounded rubble & zero leaks', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const g = await createSandbox()
    const gAny = g as unknown as {
      destruction: {
        boxes: { isBase?: boolean; isFloor?: boolean; carved: boolean; subColliders: unknown[] }[]
        caps: { active: boolean }[]
        records: { mode: string; groundRadius: number }[]
        craterPatchCount: number
        rubbleClusterCount: number
        rubbleColliders: unknown[]
        sampleGroundSurface: (x: number, z: number) => { y: number; inside: boolean }
      }
      airstrike: {
        lastJdamImpactPoints: InstanceType<typeof V>[]
      }
    }

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }

    // 1. Tactical JDAM Air Strike on Blackglass Compound: real HE wall breaches + unified ground craters + rubble!
    g.setMode('mission')
    g.settings.god = true
    g.settings.hostile = false
    run(4)
    const compoundBaseColliders = g.world.colliders.len()
    const compoundBaseBodies = g.world.bodies.len()
    const tacticalCalled = g.callAirstrike(new V(-6.0, 0.2, -2.0), 'jdam')
    run(240) // ~4.0s: all 6 bombs impact Bio-Lab / Containment / courtyard

    const tacticalWallsBreached = g.heWallsBreached > 0
    const tacticalCarvesCreated =
      gAny.destruction.records.length === 6 && gAny.destruction.records.every((r) => r.mode === 'he')
    const tacticalGroundCratered = gAny.destruction.craterPatchCount >= 1
    const tacticalRubbleSpawned = gAny.destruction.rubbleClusterCount > 0
    const tacticalCenterDipped = gAny.destruction.sampleGroundSurface(-6.0, -2.0).y < -1.0

    // Reset Blackglass Compound -> zero collider/body/crater/rubble leaks!
    g.reset()
    const tacticalResetClean =
      gAny.destruction.records.length === 0 &&
      gAny.destruction.craterPatchCount === 0 &&
      gAny.destruction.rubbleClusterCount === 0 &&
      g.world.colliders.len() === compoundBaseColliders &&
      g.world.bodies.len() === compoundBaseBodies

    // 2. Ironspire Vault JDAM Air Strike: progressive live HE carving BEFORE collapse, then preserved multi-crater ruins + grounded rubble!
    g.setMode('airstrike')
    g.settings.god = true
    run(6)
    const vaultBaseColliders = g.world.colliders.len()
    const vaultBaseBodies = g.world.bodies.len()

    const baseCenter = g.sector.airstrikeZone!.center.clone()
    const baseStrikeCalled = g.callAirstrike(baseCenter, 'jdam')

    // Mid-barrage check (~2.60s = 156 ticks): Bombs 0..3 have hit, base NOT collapsed yet, real HE breaches already live!
    run(156)
    const midBarrageNotCollapsedYet = !g.sector.isBaseCratered?.()
    const midBarrageProgressiveCarves =
      g.heWallsBreached > 0 && gAny.destruction.records.length >= 4 && gAny.destruction.craterPatchCount >= 1

    // Finish barrage + centerpiece bunker-buster & base collapse (~3.85s total)
    run(75)
    const postCollapseCratered = !!g.sector.isBaseCratered?.() && g.sector.getCraterStyle?.() === 'jdam'
    const postCollapseSixHeCraters =
      gAny.destruction.records.length === 6 &&
      gAny.destruction.records.every((r) => r.mode === 'he' && r.groundRadius >= 0.45) &&
      gAny.destruction.craterPatchCount >= 1 &&
      gAny.airstrike.lastJdamImpactPoints.length === 6
    const postCollapseWallSubCollidersCleared = gAny.destruction.boxes
      .filter((b) => b.isBase && !b.isFloor)
      .every((b) => !b.carved && b.subColliders.length === 0)
    const postCollapseNoFloatingWallCaps = gAny.destruction.caps.every((c) => !c.active)
    const postCollapseRubbleGrounded =
      gAny.destruction.rubbleClusterCount > 0 && gAny.destruction.rubbleColliders.length >= 5
    const epicenterPitDepth = gAny.destruction.sampleGroundSurface(baseCenter.x, baseCenter.z).y
    const epicenterPitDeepEnough = epicenterPitDepth < -2.0 && epicenterPitDepth > -2.7

    // Follow-up Nova strike right inside the smoking JDAM ruins carves cleanly into live terrain & vaporizes rubble!
    const rubbleBeforeNova = gAny.destruction.rubbleColliders.length
    g.triggerNovaVaporization(new V(baseCenter.x - 6.8, 0.2, baseCenter.z - 3.8), 6.0, {
      mega: false,
      fromPlayer: true,
      fromAirstrike: false,
      craterBase: false,
    })
    const followUpNovaCarvedRuins =
      gAny.destruction.records.length === 7 &&
      gAny.destruction.records[6].mode === 'nova' &&
      gAny.destruction.records[6].groundRadius >= 4.0 &&
      gAny.destruction.rubbleColliders.length < rubbleBeforeNova

    // Reset Ironspire Vault -> restores pristine base with ZERO collider/body/rubble/crater leaks!
    g.reset()
    const vaultResetClean =
      !g.sector.isBaseCratered?.() &&
      gAny.destruction.records.length === 0 &&
      gAny.destruction.craterPatchCount === 0 &&
      gAny.destruction.rubbleClusterCount === 0 &&
      gAny.destruction.rubbleColliders.length === 0 &&
      g.world.colliders.len() === vaultBaseColliders &&
      g.world.bodies.len() === vaultBaseBodies

    return {
      tacticalCalled,
      tacticalWallsBreached,
      tacticalCarvesCreated,
      tacticalGroundCratered,
      tacticalRubbleSpawned,
      tacticalCenterDipped,
      tacticalResetClean,
      baseStrikeCalled,
      midBarrageNotCollapsedYet,
      midBarrageProgressiveCarves,
      postCollapseCratered,
      postCollapseSixHeCraters,
      postCollapseWallSubCollidersCleared,
      postCollapseNoFloatingWallCaps,
      postCollapseRubbleGrounded,
      epicenterPitDepth,
      epicenterPitDeepEnough,
      followUpNovaCarvedRuins,
      vaultResetClean,
    }
  })

  expect(res.tacticalCalled).toBe(true)
  expect(res.tacticalWallsBreached).toBe(true)
  expect(res.tacticalCarvesCreated).toBe(true)
  expect(res.tacticalGroundCratered).toBe(true)
  expect(res.tacticalRubbleSpawned).toBe(true)
  expect(res.tacticalCenterDipped).toBe(true)
  expect(res.tacticalResetClean).toBe(true)
  expect(res.baseStrikeCalled).toBe(true)
  expect(res.midBarrageNotCollapsedYet).toBe(true)
  expect(res.midBarrageProgressiveCarves).toBe(true)
  expect(res.postCollapseCratered).toBe(true)
  expect(res.postCollapseSixHeCraters).toBe(true)
  expect(res.postCollapseWallSubCollidersCleared).toBe(true)
  expect(res.postCollapseNoFloatingWallCaps).toBe(true)
  expect(res.postCollapseRubbleGrounded).toBe(true)
  expect(res.epicenterPitDeepEnough).toBe(true)
  expect(res.followUpNovaCarvedRuins).toBe(true)
  expect(res.vaultResetClean).toBe(true)
})
