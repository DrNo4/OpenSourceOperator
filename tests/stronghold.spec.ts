import { expect, test } from '@playwright/test'

test('Sector 04 Redrock Basin simulation: open-world nav, AA jamming, Comms/Power/Turrets/EMP, Capture Flip, Core Consequence, Air Strike Scorched Earth, Squad Orders & zero leaks', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const redrockUrl = '/src/redrock.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const {
      REDROCK_AA_POS,
      REDROCK_BASE_CENTER,
      REDROCK_COMMS_POS,
      REDROCK_CORE_POS,
      REDROCK_POWER_POS,
      REDROCK_RESUPPLY_POS,
    }: typeof import('../src/redrock') = await import(redrockUrl)

    const g = await createSandbox()
    g.setSeed(7404)
    g.settings.god = true

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    const aimAt = (target: InstanceType<typeof V>) => {
      g.look()
      const d = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, d.y)))
      g.yaw = Math.atan2(-d.x, -d.z)
      g.look()
    }
    const teleport = (x: number, y: number, z: number, yaw = 0) => {
      g.player.setTranslation(new V(x, y, z), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.velocity.setScalar(0)
      g.yaw = yaw
      g.pitch = 0
      g.look()
    }

    // 0. Baseline leak counters on Dustfall Sandbox
    const baseSceneChildren = g.scene.children.length
    const baseBodies = g.world.bodies.len()
    const baseColliders = g.world.colliders.len()

    // 1. Mount Sector 04 (Redrock Basin) & validate 180m x 200m open-world nav, spawns & ramps
    g.setMode('stronghold')
    g.settings.god = true
    run(4)
    const initialBots = g.bots.length
    const allSpawnsWalkable =
      (g.sector.botSpawns ?? []).every((s) => g.nav.isWalkable(s.x, s.z)) &&
      (g.sector.reserveSpawns ?? []).every((s) => g.nav.isWalkable(s.x, s.z)) &&
      (g.sector.friendlyGarrisonSpawns ?? []).every((s) => g.nav.isWalkable(s.x, s.z))

    // Verify ground-level player spawn & multi-elevation A* routing (Ground FOB -> Valley -> West Ridge 3.2m & Citadel Deck 3.6m)
    const groundLevelSpawn = g.sector.spawn.y < 1.5 && g.nav.elevationAt(0, 74.5) === 0
    const fobToHighway = g.nav.findPath(new V(0, 0.99, 72), new V(0, 0.99, 26))
    const highwayToWestRidge = g.nav.findPath(new V(-52, 0.99, 12), new V(-54, 4.19, -24))
    const courtyardToCitadelDeck = g.nav.findPath(new V(-18, 0.99, -56), new V(-10, 4.59, -78))
    const navPathsValid =
      groundLevelSpawn &&
      fobToHighway.length > 0 &&
      fobToHighway[fobToHighway.length - 1].y < 1.5 &&
      highwayToWestRidge.length > 0 &&
      highwayToWestRidge[highwayToWestRidge.length - 1].y > 3.5 &&
      courtyardToCitadelDeck.length > 0 &&
      courtyardToCitadelDeck[courtyardToCitadelDeck.length - 1].y > 4.0

    // 2. FOB Armory Resupply Terminal ([F]) refills health, armor & mags cleanly
    g.health = 42
    g.armor = 10
    teleport(REDROCK_RESUPPLY_POS.x + 1.4, REDROCK_RESUPPLY_POS.y + 0.93, REDROCK_RESUPPLY_POS.z + 1.0, Math.PI * 0.25)
    run(2)
    const resupplyTermFound = g.nearbyTerminal?.id === 'resupply'
    g.key('KeyF')
    g.keys.delete('KeyF')
    run(2)
    const resuppliedOk = g.health === 100 && g.armor === g.archetype.maxArmor

    // 3. AA Radar Jamming blocks [6] Air Strikes & a single direct HE Rocket destroys AA cleanly with zero floating carved pieces!
    const sh = g.sector.stronghold!
    let allHardwareNoCarve = true
    sh.root.traverse((o) => {
      if (!o.userData.noCarve) allHardwareNoCarve = false
    })
    const aaInitiallyJammed = !!g.sector.isAirspaceJammed?.(REDROCK_BASE_CENTER)
    const blockedAirstrike = !g.callAirstrike(REDROCK_BASE_CENTER, 'jdam')

    // Launch a single Player HE Rocket-Drone directly onto the AA Radar dish -> instant collapse & airspace cleared!
    teleport(REDROCK_AA_POS.x + 14, REDROCK_AA_POS.y + 0.93, REDROCK_AA_POS.z + 12)
    aimAt(new V(REDROCK_AA_POS.x, REDROCK_AA_POS.y + 4.4, REDROCK_AA_POS.z))
    g.launchHeDrone(new V(REDROCK_AA_POS.x, REDROCK_AA_POS.y + 4.4, REDROCK_AA_POS.z), 'player')
    run(90)
    const aaDestroyedClearedAirspace =
      allHardwareNoCarve &&
      sh.getSubsystem('aa_radar')?.state === 'destroyed' &&
      !sh.getSubsystem('aa_radar')?.intactGroup.visible &&
      !!sh.getSubsystem('aa_radar')?.ruinGroup.visible &&
      g.mission.subsystemsDestroyed.aa &&
      !g.sector.isAirspaceJammed?.(REDROCK_BASE_CENTER)

    // 4. Comms Tower destruction cuts off hostile QRF waves!
    g.selectWeapon('m90')
    run(24)
    const qrfInitiallyOpen = !g.sector.isQrfBlocked?.()
    teleport(REDROCK_COMMS_POS.x + 8, REDROCK_COMMS_POS.y + 0.93, REDROCK_COMMS_POS.z + 6)
    for (let k = 0; k < 4 && sh.getSubsystem('comms')?.state !== 'destroyed'; k++) {
      aimAt(new V(REDROCK_COMMS_POS.x, REDROCK_COMMS_POS.y + 1.6, REDROCK_COMMS_POS.z))
      g.key('Fire')
      run(2)
      g.keys.delete('Fire')
      run(70)
    }
    const commsCutQrf =
      sh.getSubsystem('comms')?.state === 'destroyed' &&
      g.mission.subsystemsDestroyed.comms &&
      !!g.sector.isQrfBlocked?.()

    // 5. Automated Sentry Turret Live LOS Acquisition + Burst Firing + Arc Conduit EMP Stun + Power Generator Shutdown
    const cpTurret = sh.turrets.find((t) => t.id === 'turret_checkpoint')!
    teleport(cpTurret.pos.x + 5.5, cpTurret.pos.y + 0.93, cpTurret.pos.z + 4.5)
    let turretAcquiredLos = false
    let turretFiredBurst = false
    for (let k = 0; k < 95; k++) {
      g.tick()
      if (cpTurret.laserBeam.visible && cpTurret.targetKey === 'player') turretAcquiredLos = true
      if (cpTurret.recoil > 0.2) turretFiredBurst = true
    }
    g.selectWeapon('arc')
    run(24) // Wait for draw animation to finish before casting Arc Nova
    aimAt(cpTurret.worldCenter)
    g.key('AltFire') // Arc Nova EMP pulse!
    run(4)
    g.keys.delete('AltFire')
    run(4)
    const turretEmpStunned = cpTurret.empTimer > 1.0 && !cpTurret.destroyed

    // Destroy Power Generator -> kills power to all hostile turrets!
    g.selectWeapon('m90')
    teleport(REDROCK_POWER_POS.x - 8, REDROCK_POWER_POS.y + 0.93, REDROCK_POWER_POS.z + 6)
    for (let k = 0; k < 4 && sh.getSubsystem('power')?.state !== 'destroyed'; k++) {
      aimAt(new V(REDROCK_POWER_POS.x, REDROCK_POWER_POS.y + 1.5, REDROCK_POWER_POS.z))
      g.key('Fire')
      run(2)
      g.keys.delete('Fire')
      run(70)
    }
    const powerKilledTurrets =
      sh.getSubsystem('power')?.state === 'destroyed' &&
      g.mission.subsystemsDestroyed.power &&
      sh.turrets.filter((t) => !t.destroyed).every((t) => !t.powered)

    // 6. Outcome 1 — Reset -> Breach -> Capture Command Core Intact -> Base Flips Cyan (Friendly)!
    g.reset()
    g.settings.god = true
    run(2)
    const resetRestoredHardware =
      sh.ownership === 'hostile' &&
      sh.subsystems.every((s) => s.state === 'intact' && s.hp === s.maxHp) &&
      sh.turrets.every((t) => !t.destroyed && t.powered && t.team === 'enemy')

    const botsBeforeBreach = g.bots.length
    teleport(0, 0.93, -38, 0) // Breach inside Stronghold Courtyard
    run(4)
    const reservesDeployed = g.mission.reservesActivated && g.bots.length > botsBeforeBreach

    // Walk up to Command Core & press [F] to start Base Capture
    teleport(REDROCK_CORE_POS.x, 0.93, REDROCK_CORE_POS.z + 2.4, 0)
    run(2)
    const coreTermFound = g.nearbyTerminal?.id === 'core'
    g.key('KeyF')
    g.keys.delete('KeyF')
    run(2)
    const captureStarted = g.mission.captureState === 'capturing'
    // Hold Citadel for full 18s (1150 ticks @ 60Hz)
    run(1150)
    const capturedBaseOk =
      g.mission.strongholdState === 'captured' &&
      g.mission.prototypeSecured &&
      g.mission.rating === 'COMMANDER' &&
      g.mission.completed &&
      sh.ownership === 'friendly' &&
      sh.turrets.every((t) => t.destroyed || t.team === 'friendly') &&
      g.reinforcements.friendlyDropsCalled >= 1

    // 7. Outcome 2 — Consequence: Destroying the Fragile Command Core locks out capture permanently!
    g.reset()
    g.settings.god = true
    run(2)
    g.selectWeapon('m90')
    teleport(REDROCK_CORE_POS.x, 0.93, REDROCK_CORE_POS.z + 5.5, 0)
    let sawDamagedWarning = false
    for (let k = 0; k < 5 && !g.mission.coreDestroyed; k++) {
      aimAt(new V(REDROCK_CORE_POS.x, 1.4, REDROCK_CORE_POS.z))
      g.key('Fire')
      run(2)
      g.keys.delete('Fire')
      if (sh.getSubsystem('core')?.state === 'damaged') sawDamagedWarning = true
      run(70)
    }
    teleport(REDROCK_CORE_POS.x, 0.93, REDROCK_CORE_POS.z + 2.2, 0)
    run(2)
    const coreConsequenceLocked =
      sawDamagedWarning &&
      g.mission.coreDestroyed &&
      g.mission.strongholdState === 'core_destroyed' &&
      g.nearbyTerminal?.id !== 'core'

    // 8. Outcome 3 — Disable AA Radar -> [6] Valkyrie Air Strike craters Stronghold (Scorched Earth!)
    g.reset()
    g.settings.god = true
    run(2)
    // Blow up AA Radar directly via stronghold system or Railgun
    const aaNode = sh.getSubsystem('aa_radar')!
    sh.damageSubsystem(aaNode, 500, g.fx)
    g.mission.onSubsystemDestroyed('aa_radar', g.sector)
    teleport(0, 0.93, 72, 0) // Safe on ground-level FOB staging camp
    run(2)
    const strikeLaunchedAfterAa = g.callAirstrike(REDROCK_BASE_CENTER, 'jdam')
    run(320)
    const scorchedEarthOk =
      !!g.sector.isBaseCratered?.() &&
      g.mission.strongholdOutcome === 'scorched_earth' &&
      g.mission.rating === 'SCORCHED EARTH' &&
      g.mission.completed

    // 9. [Z] / [C] Tactical Friendly Squad Orders + Expanded Friendly Cap + [Tab] Map Toggle
    g.reset()
    g.settings.god = true
    run(2)
    const expandedFriendlyCap = g.friendlyCap() >= 8
    g.callFriendlyReinforcements(new V(0, 0, 32))
    run(210) // Let 4 Aegis pods deploy cleanly
    const alliesDeployed = g.activeFriendlyCount() === 4
    g.issueSquadPing(new V(14, 0, 12))
    const pingAssaultOk = g.squadOrderMode === 'assault' && g.squadOrderActive
    run(40)
    const modeHold = g.cycleSquadOrder()
    const modeFollow = g.cycleSquadOrder()
    const modeAuto = g.cycleSquadOrder()
    const orderCycleOk = modeHold === 'hold' && modeFollow === 'follow' && modeAuto === 'auto'
    g.key('Tab')
    g.keys.delete('Tab')
    const mapOpened = g.tacticalMapOpen
    g.key('Tab')
    g.keys.delete('Tab')
    const mapClosed = !g.tacticalMapOpen

    // 10. Clean 2-Cycle Sector Round-Trip -> ZERO scene / body / collider leaks!
    g.setMode('sandbox')
    g.reset()
    run(4)
    const cycle1SceneChildren = g.scene.children.length
    g.setMode('stronghold')
    g.settings.god = true
    run(10)
    g.sector.craterBase?.('jdam')
    run(10)
    g.setMode('sandbox')
    g.reset()
    run(4)
    const leakCheck = {
      sceneDelta: g.scene.children.length - cycle1SceneChildren,
      bodyDelta: g.world.bodies.len() - baseBodies,
      colliderDelta: g.world.colliders.len() - baseColliders,
    }

    return {
      initialBots,
      allSpawnsWalkable,
      navPathsValid,
      resupplyTermFound,
      resuppliedOk,
      aaInitiallyJammed,
      blockedAirstrike,
      aaDestroyedClearedAirspace,
      qrfInitiallyOpen,
      commsCutQrf,
      turretAcquiredLos,
      turretFiredBurst,
      turretEmpStunned,
      powerKilledTurrets,
      resetRestoredHardware,
      reservesDeployed,
      coreTermFound,
      captureStarted,
      capturedBaseOk,
      coreConsequenceLocked,
      strikeLaunchedAfterAa,
      scorchedEarthOk,
      expandedFriendlyCap,
      alliesDeployed,
      pingAssaultOk,
      orderCycleOk,
      mapOpened,
      mapClosed,
      leakCheck,
    }
  })

  expect(res).toEqual({
    initialBots: 16,
    allSpawnsWalkable: true,
    navPathsValid: true,
    resupplyTermFound: true,
    resuppliedOk: true,
    aaInitiallyJammed: true,
    blockedAirstrike: true,
    aaDestroyedClearedAirspace: true,
    qrfInitiallyOpen: true,
    commsCutQrf: true,
    turretAcquiredLos: true,
    turretFiredBurst: true,
    turretEmpStunned: true,
    powerKilledTurrets: true,
    resetRestoredHardware: true,
    reservesDeployed: true,
    coreTermFound: true,
    captureStarted: true,
    capturedBaseOk: true,
    coreConsequenceLocked: true,
    strikeLaunchedAfterAa: true,
    scorchedEarthOk: true,
    expandedFriendlyCap: true,
    alliesDeployed: true,
    pingAssaultOk: true,
    orderCycleOk: true,
    mapOpened: true,
    mapClosed: true,
    leakCheck: { sceneDelta: 0, bodyDelta: 0, colliderDelta: 0 },
  })
})

test('Sector 04 browser HUD: Sector Select menu 4th card, subsystem chips, corner radar, [Tab] Strategic Battle Map & Squad Order UI', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (err) => errors.push(err.message))
  await page.goto('/?dev=1')
  await page.waitForSelector('#loading', { state: 'hidden', timeout: 25_000 })

  // Start session & open [F2] Sector Select tab
  await page.click('#viewport')
  await page.waitForTimeout(120)
  await page.keyboard.press('F2')
  await expect(page.locator('#levelMenu')).toBeVisible()

  const cards = page.locator('#levelGrid .levelCard')
  await expect(cards).toHaveCount(6)
  const sector4Card = page.locator('#levelGrid .levelCard[data-sector="stronghold"]')
  await expect(sector4Card).toContainText('Redrock Basin')

  // Deploy straight into Sector 04 — Redrock Basin!
  await sector4Card.click()
  await expect(page.locator('#levelMenu')).toBeHidden()
  await page.waitForTimeout(180)

  await expect(page.locator('#mTitle')).toHaveText('OPERATION // REDROCK BASIN')
  await expect(page.locator('#subsystemsRow')).toBeVisible()
  await expect(page.locator('#subAa')).toHaveClass(/active/)
  await expect(page.locator('#subComms')).toHaveClass(/active/)
  await expect(page.locator('#subPower')).toHaveClass(/active/)
  await expect(page.locator('#subCore')).toHaveClass(/core/)
  await expect(page.locator('#miniRadarWrap')).toBeVisible()
  await expect(page.locator('#squadOrderSlot')).toBeVisible()
  await expect(page.locator('#squadOrderTag')).toHaveText('AUTO')

  // Cycle Squad Order via [C]
  await page.keyboard.press('KeyC')
  await page.waitForTimeout(120)
  await expect(page.locator('#squadOrderTag')).toHaveText('HOLD')

  // Toggle [Tab] Strategic Battle Map Overlay
  await page.keyboard.press('Tab')
  await page.waitForSelector('#tacticalMapOverlay:not([hidden])')
  await expect(page.locator('#tmapTitle')).toContainText('REDROCK')
  await expect(page.locator('#miniRadarWrap')).toBeHidden()

  // Close [Tab] map cleanly
  await page.keyboard.press('Tab')
  await page.waitForSelector('#tacticalMapOverlay', { state: 'hidden' })
  await expect(page.locator('#miniRadarWrap')).toBeVisible()

  expect(errors).toEqual([])
})

test('Sector 04 Base Assault dynamics: zero-cooldown multi-drop, base-wide alarm & coordinated rally, escalating enemy QRF & base-lost collapse', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const redrockUrl = '/src/redrock.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { REDROCK_CORE_POS }: typeof import('../src/redrock') = await import(redrockUrl)

    const g = await createSandbox()
    g.setSeed(9404)
    g.setMode('stronghold')
    g.settings.god = true

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    const aimAt = (target: InstanceType<typeof V>) => {
      g.look()
      const d = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, d.y)))
      g.yaw = Math.atan2(-d.x, -d.z)
      g.look()
    }

    const killBotReliably = (b: (typeof g.bots)[number]) => {
      g.selectWeapon('m90')
      for (let attempt = 0; attempt < 3 && b.anatomy.alive; attempt++) {
        const bp = b.body.translation()
        g.player.setTranslation(new V(bp.x, bp.y, bp.z + 2.4), true)
        g.world.propagateModifiedBodyPositionsToColliders()
        g.sync(1)
        const headPt = new V()
        b.model.head.getWorldPosition(headPt)
        aimAt(headPt)
        g.key('Fire')
        run(2)
        g.keys.delete('Fire')
        run(62)
      }
    }

    // 1. Zero-cooldown multi-wave friendly drop pods in Base Assault (3 back-to-back drops -> 12 pods in flight cleanly!)
    g.setReinforcementSize(4)
    const drop1 = g.callFriendlyReinforcements(new V(-8, 0, 44))
    const cdAfter1 = g.reinforcements.friendlyCooldown
    const drop2 = g.canCallFriendlyReinforcements() && g.callFriendlyReinforcements(new V(0, 0, 44))
    const cdAfter2 = g.reinforcements.friendlyCooldown
    const drop3 = g.canCallFriendlyReinforcements() && g.callFriendlyReinforcements(new V(8, 0, 44))
    const multiDropZeroCooldown = drop1 && drop2 && drop3 && cdAfter1 === 0 && cdAfter2 === 0
    const twelvePodsInFlight = g.reinforcements.pendingFriendlyDeployCount === 12
    run(220) // ~3.7s -> all 12 friendlies land intact!
    const twelveFriendliesLanded = g.bots.filter((b) => b.team === 'friendly').length === 12

    // 2. Hostile explosives NEVER self-destruct their own Command Core / subsystems while base is hostile!
    const sh = g.sector.stronghold!
    const coreHpBeforeEnemyBlast = sh.getSubsystem('core')!.hp
    sh.applyBlast(REDROCK_CORE_POS, 6.0, 'grenade', g.fx, { attackerTeam: 'enemy' })
    const enemyBlastProtectedOwnCore = sh.getSubsystem('core')!.hp === coreHpBeforeEnemyBlast

    // 3. Assaulting Outer Checkpoint alarms the ENTIRE Redrock Stronghold (all zones alert + reserves deploy + distant defenders converge!)
    g.reset()
    g.settings.god = true
    g.setReinforcementSize(4)
    run(4)
    const citadelDefender = g.bots.find((b) => b.team === 'enemy' && b.ai.zone === 'courtyard')!
    const eastDepotDefender = g.bots.find((b) => b.team === 'enemy' && b.ai.zone === 'east_depot')!
    const eastStartPos = new V(
      eastDepotDefender.body.translation().x,
      eastDepotDefender.body.translation().y,
      eastDepotDefender.body.translation().z,
    )
    const startedStealth =
      g.mission.alertLevel === 'stealth' &&
      citadelDefender.ai.alertState === 'patrol' &&
      eastDepotDefender.ai.alertState === 'patrol'

    // Drop 2 friendly squads near Checkpoint Alpha -> battle erupts & whole base mobilizes!
    g.callFriendlyReinforcements(new V(-4, 0, 30))
    g.callFriendlyReinforcements(new V(4, 0, 30))
    run(380) // ~6.3s -> pods land, checkpoint fire starts, whole stronghold alarms & reserves deploy!
    const aliveEnemiesAfterAlarm = g.bots.filter((b) => b.team === 'enemy' && b.anatomy.alive)
    const allZonesAlarmed =
      g.mission.alertLevel === 'alarm' &&
      aliveEnemiesAfterAlarm.length > 0 &&
      aliveEnemiesAfterAlarm.every((b) => b.ai.alertState === 'alert')
    const reservesMobilizedByAssault = g.mission.reservesActivated
    const eastMovedToSupport =
      !eastDepotDefender.anatomy.alive ||
      Math.hypot(
        eastDepotDefender.body.translation().x - eastStartPos.x,
        eastDepotDefender.body.translation().z - eastStartPos.z,
      ) > 4.0

    // 4. Relentless Stronghold QRF Escalation: when defenders are thinned while Comms is online, enemies call QRF gunships!
    let eliminated = 0
    for (const b of g.bots) {
      if (eliminated >= 8 || g.mission.dynamicQrfWavesSent >= 1) break
      if (b.team !== 'enemy' || !b.anatomy.alive || b.ai.qrfCallTimer > 0) continue
      killBotReliably(b)
      if (!b.anatomy.alive) eliminated++
    }
    // Step up to 10s so surviving defender completes 3.2s flare call and QRF gunship(s) fly in and deploy troopers!
    let sawQrfFlare = g.mission.qrfCallerBotIdx >= 0
    for (let t = 0; t < 600 && g.mission.dynamicQrfWavesSent < 1; t++) {
      g.tick()
      if (!sawQrfFlare && g.mission.qrfCallerBotIdx >= 0) sawQrfFlare = true
    }
    run(220)
    const strongholdQrfCalled =
      (sawQrfFlare || g.mission.dynamicQrfWavesSent >= 1) &&
      g.mission.dynamicQrfWavesSent >= 1 &&
      g.reinforcements.enemyQrfDispatched >= 1 &&
      !g.mission.baseLost

    // 5. Base Lost Collapse: shatter the Command Core & wipe garrison down to <= 3 stragglers -> Syndicate Command aborts QRF!
    // First wait for any active gunships to finish dropping troops
    for (let t = 0; t < 360 && g.reinforcements.inboundGunshipCount > 0; t++) g.tick()
    // Destroy fragile Core (with friendly damage) and thin defenders down to 2 survivors
    sh.damageSubsystem(sh.getSubsystem('core')!, 500, g.fx)
    g.mission.onSubsystemDestroyed('core', g.sector)
    for (let pass = 0; pass < 3; pass++) {
      const liveEnemiesNow = g.bots.filter((b) => b.team === 'enemy' && b.anatomy.alive)
      if (liveEnemiesNow.length <= 2) break
      for (const b of liveEnemiesNow.slice(0, liveEnemiesNow.length - 2)) {
        killBotReliably(b)
      }
      for (let t = 0; t < 180 && g.reinforcements.inboundGunshipCount > 0; t++) g.tick()
    }
    run(12)
    const qrfBeforeWait = g.reinforcements.enemyQrfDispatched
    const baseDeclaredLost = g.mission.baseLost && g.mission.baseLostReason !== 'none'
    // Advance 6s -> ZERO additional QRF calls or gunships once Syndicate Command declares the base lost!
    run(360)
    const qrfStoppedAfterBaseLost =
      g.mission.qrfCallerBotIdx === -1 && g.reinforcements.enemyQrfDispatched === qrfBeforeWait

    // 6. Clean 2-cycle reset -> strict zero scene / body / collider leaks!
    g.reset()
    run(4)
    const c1Scene = g.scene.children.length
    const c1Bodies = g.world.bodies.len()
    const c1Colliders = g.world.colliders.len()
    g.callFriendlyReinforcements(new V(0, 0, 44))
    g.callFriendlyReinforcements(new V(6, 0, 44))
    g.callEnemyQrf({ roles: ['rifleman', 'heavy', 'medic', 'grenadier'] })
    run(220)
    g.reset()
    run(4)
    const leakDelta = {
      scene: g.scene.children.length - c1Scene,
      bodies: g.world.bodies.len() - c1Bodies,
      colliders: g.world.colliders.len() - c1Colliders,
    }

    return {
      multiDropZeroCooldown,
      twelvePodsInFlight,
      twelveFriendliesLanded,
      enemyBlastProtectedOwnCore,
      startedStealth,
      allZonesAlarmed,
      reservesMobilizedByAssault,
      eastMovedToSupport,
      strongholdQrfCalled,
      baseDeclaredLost,
      qrfStoppedAfterBaseLost,
      leakDelta,
    }
  })

  expect(res).toEqual({
    multiDropZeroCooldown: true,
    twelvePodsInFlight: true,
    twelveFriendliesLanded: true,
    enemyBlastProtectedOwnCore: true,
    startedStealth: true,
    allZonesAlarmed: true,
    reservesMobilizedByAssault: true,
    eastMovedToSupport: true,
    strongholdQrfCalled: true,
    baseDeclaredLost: true,
    qrfStoppedAfterBaseLost: true,
    leakDelta: { scene: 0, bodies: 0, colliders: 0 },
  })
})
