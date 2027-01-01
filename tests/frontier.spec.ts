import { expect, test } from '@playwright/test'

test('Sector 05 Iron Mesa Frontier simulation: 4-base open-world nav, localized alerts, capture perks (32-cap & 5s airstrike), garrisons vs rally, fast-travel, counter-raids, independent cratering & zero leaks', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const frontierUrl = '/src/frontier.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const {
      FRONTIER_BASES,
      FRONTIER_CITADEL_AA,
      FRONTIER_CITADEL_CENTER,
      FRONTIER_DEPOT_CENTER,
      FRONTIER_DEPOT_CORE,
      FRONTIER_OUTPOST_CENTER,
      FRONTIER_OUTPOST_CORE,
      FRONTIER_OUTPOST_RESUPPLY,
      FRONTIER_RELAY_CENTER,
      FRONTIER_RELAY_CORE,
    }: typeof import('../src/frontier') = await import(frontierUrl)

    const g = await createSandbox()
    g.setSeed(9505)
    g.settings.god = true

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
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

    // 1. Mount Sector 05 (Iron Mesa Frontier) & validate 280m x 360m open-world nav & all base spawns
    g.setMode('frontier')
    g.settings.god = true
    // Keep counter-raids paused during isolated base-capture checks, then explicitly test counter-raids in step 6!
    g.settings.counterRaids = false
    run(4)

    const baseCount = g.territory.bases.length
    const initialEnemyCount = g.activeEnemyCount()
    const blockedSpawns: string[] = []
    if (!g.nav.isWalkable(g.sector.spawn.x, g.sector.spawn.z)) {
      blockedSpawns.push(`player(${g.sector.spawn.x},${g.sector.spawn.z})`)
    }
    for (const b of FRONTIER_BASES) {
      if (!g.nav.isWalkable(b.fastTravelPos.x, b.fastTravelPos.z)) {
        blockedSpawns.push(`ft:${b.id}(${b.fastTravelPos.x},${b.fastTravelPos.z})`)
      }
      for (const s of b.initialBots) {
        if (!g.nav.isWalkable(s.x, s.z)) blockedSpawns.push(`init:${b.id}(${s.x},${s.z})`)
      }
      for (const s of b.reserveBots) {
        if (!g.nav.isWalkable(s.x, s.z)) blockedSpawns.push(`res:${b.id}(${s.x},${s.z})`)
      }
      for (const s of b.friendlyGarrison) {
        if (!g.nav.isWalkable(s.x, s.z)) blockedSpawns.push(`gar:${b.id}(${s.x},${s.z})`)
      }
    }
    const allSpawnsWalkable = blockedSpawns.length === 0

    // Verify multi-elevation A* pathfinding across the 280m x 360m valley
    const pathFobToOutpost = g.nav.findPath(new V(0, 0.99, 148), new V(0, 0.99, 80))
    const pathValleyToValkyrie = g.nav.findPath(new V(-22, 0.99, 14), new V(-60, 4.19, 12))
    const pathCourtyardToCitadelDeck = g.nav.findPath(new V(-20, 0.99, -112), new V(-10, 4.59, -136))
    const navPathsValid =
      pathFobToOutpost.length > 0 &&
      pathValleyToValkyrie.length > 0 &&
      pathValleyToValkyrie[pathValleyToValkyrie.length - 1].y > 3.5 &&
      pathCourtyardToCitadelDeck.length > 0 &&
      pathCourtyardToCitadelDeck[pathCourtyardToCitadelDeck.length - 1].y > 4.0

    // 2. Localized per-base awareness: engaging Dustgate Outpost alerts Outpost + deploys reserves,
    //    WITHOUT alerting distant Ironworks Depot or Overlord Citadel!
    const enemiesBeforeBreach = g.bots.length
    teleport(0, 0.93, 76, 0)
    run(4)
    const outpostBreached =
      !!g.territory.getBase('outpost')?.infiltrated &&
      !!g.territory.getBase('outpost')?.reservesActivated &&
      g.bots.length > enemiesBeforeBreach
    const distantBasesCalm =
      !g.territory.getBase('depot')?.alerted &&
      !g.territory.getBase('citadel')?.alerted &&
      g.bots
        .filter((b) => b.team === 'enemy' && b.ai.baseId === 'citadel')
        .every((b) => b.ai.alertState === 'patrol')

    // Fast-travel to hostile bases is locked before capture; Home FOB is always unlocked
    const ftHostileBlocked = !g.fastTravelTo('outpost') && !g.fastTravelTo('depot')

    // 3. Capture Base 1 (Dustgate Outpost) Intact -> Staging Perk, Flipped Cyan Turrets, Garrison, Resupply & Fast-Travel!
    teleport(FRONTIER_OUTPOST_CORE.x, 0.93, FRONTIER_OUTPOST_CORE.z + 2.4, 0)
    run(2)
    const outpostCorePrompt = g.nearbyTerminal?.id === 'core' && g.nearbyTerminal?.baseId === 'outpost'
    g.key('KeyF')
    g.keys.delete('KeyF')
    run(2)
    const outpostCapStarted = g.territory.getBase('outpost')?.status === 'capturing'
    run(780) // Hold 12s capture (13s @ 60Hz)
    const outpostCaptured = g.territory.getBase('outpost')?.status === 'captured'
    const sh = g.sector.stronghold!
    const outpostTurretsFriendly = sh.turrets
      .filter((t) => t.baseId === 'outpost')
      .every((t) => t.destroyed || t.team === 'friendly')
    const depotTurretsStillHostile = sh.turrets
      .filter((t) => t.baseId === 'depot')
      .every((t) => t.team === 'enemy')

    // Wait for Outpost friendly capture garrison drop pods to deploy
    run(220)
    const garrisonDeployed = g.activeGarrisonCount() >= 3

    // Forward Armory Resupply at captured Outpost unlocks & refills health/armor!
    g.health = 40
    g.armor = 5
    teleport(FRONTIER_OUTPOST_RESUPPLY.x, 0.93, FRONTIER_OUTPOST_RESUPPLY.z + 1.8, 0)
    run(2)
    const outpostResupplyUnlocked =
      g.nearbyTerminal?.id === 'resupply' && g.nearbyTerminal?.baseId === 'outpost'
    g.key('KeyF')
    g.keys.delete('KeyF')
    run(2)
    const outpostResuppliedOk = g.health === 100 && g.armor === g.archetype.maxArmor

    // Fast-Travel to captured Outpost & back to Home FOB works!
    const ftHomeOk = g.fastTravelTo('fob_home') && Math.abs(g.player.translation().z - 152) < 2
    const ftOutpostOk = g.fastTravelTo('outpost') && Math.abs(g.player.translation().z - 94) < 2

    // Garrison separation vs. Rally All Garrisons
    g.orderArmyToBase('depot', 'assault')
    const orderAssignedOk = g.squadOrderMode === 'assault' && g.squadOrderActive
    const rallyOn = g.toggleRallyGarrisons(true)
    const rallyOff = !g.toggleRallyGarrisons(false)

    // 4. Capture Base 2 (Valkyrie Relay) -> Air Superiority & EW Perk (5s airstrike cooldown, West AA cleared, Citadel AA still active!)
    const westAaInitiallyJammed = !!g.sector.isAirspaceJammed?.(FRONTIER_RELAY_CENTER)
    const citadelAaInitiallyJammed = !!g.sector.isAirspaceJammed?.(FRONTIER_CITADEL_CENTER)
    teleport(FRONTIER_RELAY_CORE.x + 2.4, 3.2 + 0.93, FRONTIER_RELAY_CORE.z, Math.PI * 0.5)
    run(2)
    g.key('KeyF')
    g.keys.delete('KeyF')
    run(960) // 15s capture
    const relayCaptured = g.territory.getBase('relay')?.status === 'captured'
    const perksAfterRelay = g.territory.getActivePerks()
    const westAaClearedCitadelStillJammed =
      !g.sector.isAirspaceJammed?.(FRONTIER_RELAY_CENTER) &&
      !!g.sector.isAirspaceJammed?.(FRONTIER_CITADEL_CENTER) &&
      perksAfterRelay.airEw &&
      perksAfterRelay.airstrikeCooldownSec === 5.0 &&
      perksAfterRelay.qrfCooldownMult > 1.5

    // 5. Capture Base 3 (Ironworks Depot) -> Army Logistics Perk (Friendly Cap 24 -> 32 & Heavy Drop Squad!)
    const capBeforeDepot = g.friendlyCap()
    teleport(FRONTIER_DEPOT_CORE.x - 2.4, 0.93, FRONTIER_DEPOT_CORE.z, -Math.PI * 0.5)
    run(2)
    g.key('KeyF')
    g.keys.delete('KeyF')
    run(960) // 15s capture
    const depotCaptured = g.territory.getBase('depot')?.status === 'captured'
    const capAfterDepot = g.friendlyCap()
    const logisticsPerkOk =
      capBeforeDepot === 24 &&
      capAfterDepot === 32 &&
      g.territory.getActivePerks().logistics &&
      g.territory.getActivePerks().heavyDropSquad

    // 6. Syndicate Counter-Raid on Captured Base -> Gunship deploys raiders, wiping raiders repels raid (+75 Supplies)!
    g.settings.counterRaids = true
    const suppliesBeforeRaid = g.territory.warSupplies
    const raidTriggered = g.triggerTerritoryCounterRaid('outpost')
    const outpostContested =
      g.territory.getBase('outpost')?.underRaid === true &&
      g.territory.getBase('outpost')?.status === 'contested'
    // Advance until gunship deploys raiders
    run(260)
    const raidersSpawned = g.bots.some((b) => b.team === 'enemy' && b.ai.raidTargetBaseId === 'outpost')
    // Clear all raiders cleanly & finish gunship egress so raid repels!
    for (const b of g.bots) {
      if (b.team === 'enemy' && b.ai.raidTargetBaseId === 'outpost' && b.anatomy.alive) {
        b.anatomy.alive = false
        b.hp = 0
      }
    }
    const ob = g.territory.getBase('outpost')!
    ob.raidGraceTimer = 0
    run(380)
    const raidRepelledOk =
      !ob.underRaid &&
      ob.status === 'captured' &&
      g.territory.raidsRepelled === 1 &&
      g.territory.warSupplies === suppliesBeforeRaid + 75

    // 7. Independent Per-Base Air Strike Cratering on Overlord Citadel -> Completes Theater (3 Captured + 1 Destroyed)!
    const citAa = sh.getSubsystemById('citadel_aa')!
    sh.damageSubsystem(citAa, 600, g.fx)
    const citadelAaDown = !g.sector.isAirspaceJammed?.(FRONTIER_CITADEL_CENTER)
    teleport(0, 0.93, -38, 0)
    run(2)
    const citadelStrikeCalled = g.callAirstrike(FRONTIER_CITADEL_CENTER, 'jdam')
    run(360)
    const citadelCrateredIndependently =
      !!g.sector.isBaseCrateredAt?.('citadel') &&
      !g.sector.isBaseCrateredAt?.('outpost') &&
      !g.sector.isBaseCrateredAt?.('relay') &&
      !g.sector.isBaseCrateredAt?.('depot') &&
      g.territory.getBase('citadel')?.status === 'destroyed' &&
      g.territory.getBase('outpost')?.status === 'captured' &&
      g.territory.completed &&
      g.territory.controlPct === 100 &&
      g.territory.capturedCount === 3 &&
      g.territory.destroyedCount === 1 &&
      g.airstrike.cooldownDuration === 5.0

    // 8. Reset -> Verify Independent Multi-Base Nova Cratering (Outpost + Depot both cratered, Relay/Citadel intact!)
    g.reset()
    g.settings.god = true
    run(2)
    const resetClean =
      g.territory.controlPct === 0 &&
      g.territory.warSupplies === 0 &&
      g.friendlyCap() === 24 &&
      !g.sector.isBaseCratered?.() &&
      g.territory.bases.every((b) => b.status === 'hostile')

    teleport(0, 0.93, 128, 0)
    const novaOutpostCalled = g.callAirstrike(FRONTIER_OUTPOST_CENTER, 'nova', 'orbit')
    run(210)
    g.airstrike.cooldown = 0
    teleport(18, 0.93, 28, -Math.PI * 0.35)
    const novaDepotCalled = g.callAirstrike(FRONTIER_DEPOT_CENTER, 'nova', 'orbit')
    run(210)
    const multiNovaOk =
      novaOutpostCalled &&
      novaDepotCalled &&
      !!g.sector.isBaseCrateredAt?.('outpost') &&
      !!g.sector.isBaseCrateredAt?.('depot') &&
      !g.sector.isBaseCrateredAt?.('relay') &&
      !g.sector.isBaseCrateredAt?.('citadel') &&
      g.territory.destroyedCount === 2

    // 9. Clean 2-Cycle Sector Round-Trip -> ZERO scene / body / collider leaks!
    // (Compare cycle1 vs cycle2 for scene children since lazy pooled VFX/rubble/decal rings allocate once on first strike!)
    g.setMode('sandbox')
    g.reset()
    run(4)
    const afterCycle1 = {
      scene: g.scene.children.length,
      bodies: g.world.bodies.len(),
      colliders: g.world.colliders.len(),
    }
    g.setMode('frontier')
    g.settings.god = true
    run(8)
    g.sector.craterBaseAt?.('outpost', 'jdam')
    g.sector.craterBaseAt?.('depot', 'nova')
    run(8)
    g.setMode('sandbox')
    g.reset()
    run(4)
    const afterCycle2 = {
      scene: g.scene.children.length,
      bodies: g.world.bodies.len(),
      colliders: g.world.colliders.len(),
    }

    return {
      baseCount,
      initialEnemyCount,
      blockedSpawns,
      allSpawnsWalkable,
      navPathsValid,
      outpostBreached,
      distantBasesCalm,
      ftHostileBlocked,
      outpostCorePrompt,
      outpostCapStarted,
      outpostCaptured,
      outpostTurretsFriendly,
      depotTurretsStillHostile,
      garrisonDeployed,
      outpostResupplyUnlocked,
      outpostResuppliedOk,
      ftHomeOk,
      ftOutpostOk,
      orderAssignedOk,
      rallyOn,
      rallyOff,
      westAaInitiallyJammed,
      citadelAaInitiallyJammed,
      relayCaptured,
      westAaClearedCitadelStillJammed,
      depotCaptured,
      logisticsPerkOk,
      raidTriggered,
      outpostContested,
      raidersSpawned,
      raidRepelledOk,
      citadelAaDown,
      citadelStrikeCalled,
      citadelCrateredIndependently,
      resetClean,
      multiNovaOk,
      baseSceneChildren,
      baseBodies,
      baseColliders,
      afterCycle1,
      afterCycle2,
      citadelAaPosOk: FRONTIER_CITADEL_AA.y === 0,
    }
  })

  expect(res.baseCount).toBe(4)
  expect(res.initialEnemyCount).toBe(20)
  expect(res.blockedSpawns).toEqual([])
  expect(res.allSpawnsWalkable).toBe(true)
  expect(res.navPathsValid).toBe(true)
  expect(res.outpostBreached).toBe(true)
  expect(res.distantBasesCalm).toBe(true)
  expect(res.ftHostileBlocked).toBe(true)
  expect(res.outpostCorePrompt).toBe(true)
  expect(res.outpostCapStarted).toBe(true)
  expect(res.outpostCaptured).toBe(true)
  expect(res.outpostTurretsFriendly).toBe(true)
  expect(res.depotTurretsStillHostile).toBe(true)
  expect(res.garrisonDeployed).toBe(true)
  expect(res.outpostResupplyUnlocked).toBe(true)
  expect(res.outpostResuppliedOk).toBe(true)
  expect(res.ftHomeOk).toBe(true)
  expect(res.ftOutpostOk).toBe(true)
  expect(res.orderAssignedOk).toBe(true)
  expect(res.rallyOn).toBe(true)
  expect(res.rallyOff).toBe(true)
  expect(res.westAaInitiallyJammed).toBe(true)
  expect(res.citadelAaInitiallyJammed).toBe(true)
  expect(res.relayCaptured).toBe(true)
  expect(res.westAaClearedCitadelStillJammed).toBe(true)
  expect(res.depotCaptured).toBe(true)
  expect(res.logisticsPerkOk).toBe(true)
  expect(res.raidTriggered).toBe(true)
  expect(res.outpostContested).toBe(true)
  expect(res.raidersSpawned).toBe(true)
  expect(res.raidRepelledOk).toBe(true)
  expect(res.citadelAaDown).toBe(true)
  expect(res.citadelStrikeCalled).toBe(true)
  expect(res.citadelCrateredIndependently).toBe(true)
  expect(res.resetClean).toBe(true)
  expect(res.multiNovaOk).toBe(true)
  expect(res.citadelAaPosOk).toBe(true)

  // Zero scene / physics leaks across sector mount-crater-dispose cycles!
  expect(res.afterCycle2.scene).toBe(res.afterCycle1.scene)
  expect(res.afterCycle1.bodies).toBe(res.baseBodies)
  expect(res.afterCycle2.bodies).toBe(res.baseBodies)
  expect(res.afterCycle1.colliders).toBe(res.baseColliders)
  expect(res.afterCycle2.colliders).toBe(res.baseColliders)
})

test('Sector 05 Iron Mesa Frontier live HUD, Sector Select card, and interactive [Tab] Strategic Battle Map controls', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto('/')
  await page.waitForSelector('#loading', { state: 'hidden', timeout: 30000 })

  // Enter running state, open [M] Sector Select Menu, and deploy straight into Sector 05 (Iron Mesa Frontier)
  await page.click('#viewport')
  await page.keyboard.press('KeyM')
  await expect(page.locator('#levelMenu')).toBeVisible()
  const frontierCard = page.locator('#levelGrid .levelCard').filter({ hasText: 'Iron Mesa Frontier' })
  await expect(frontierCard).toBeVisible()
  await frontierCard.locator('button.primary').click()

  // Verify live Frontier HUD tracker, 4 bases, radar, and zero console/page errors
  await expect(page.locator('#frontierTracker')).toBeVisible()
  await expect(page.locator('#ftControlPct')).toContainText('TERRITORY 0%')
  await expect(page.locator('#ftBasesList li')).toHaveCount(4)
  await expect(page.locator('#miniRadarWrap')).toBeVisible()
  await expect(page.locator('#miniRadarTitle')).toContainText('FRONTIER RADAR')

  // Verify #miniRadarCanvas sits cleanly INSIDE #miniRadarWrap at top-right (never pinned to (0,0) over .brand!)
  const wrapBox = await page.locator('#miniRadarWrap').boundingBox()
  const radarCanvasBox = await page.locator('#miniRadarCanvas').boundingBox()
  const brandBox = await page.locator('#hud > .brand').boundingBox()
  const helpBox = await page.locator('#help').boundingBox()
  expect(wrapBox).not.toBeNull()
  expect(radarCanvasBox).not.toBeNull()
  expect(brandBox).not.toBeNull()
  expect(helpBox).not.toBeNull()
  expect(radarCanvasBox!.x).toBeGreaterThanOrEqual(wrapBox!.x - 2)
  expect(radarCanvasBox!.y).toBeGreaterThanOrEqual(wrapBox!.y - 2)
  expect(radarCanvasBox!.x + radarCanvasBox!.width).toBeLessThanOrEqual(wrapBox!.x + wrapBox!.width + 2)
  expect(radarCanvasBox!.x).toBeGreaterThan(brandBox!.x + brandBox!.width + 50)
  expect(helpBox!.y).toBeGreaterThanOrEqual(wrapBox!.y + wrapBox!.height - 4)

  // Open [Tab] Interactive Strategic Battle Map & test Rally Garrisons button + canvas click Assault Order + Escape close
  await page.keyboard.press('Tab')
  await expect(page.locator('#tacticalMapOverlay')).toBeVisible()
  await expect(page.locator('#tmapFrontierBar')).toBeVisible()
  await expect(page.locator('#tmapHint')).toBeVisible()

  // H6 & H10 invariants: gameplay keys while Tactical Map is open NEVER engage pointer lock or leak #prompt,
  // stationary mousemove events over unchanged hover state do NOT storm-redraw the 520x520 canvas,
  // and #ftBasesList li nodes stay pooled in place without innerHTML teardown!
  const mapHardening = await page.evaluate(async () => {
    let lockRequests = 0
    const origReq = HTMLCanvasElement.prototype.requestPointerLock
    HTMLCanvasElement.prototype.requestPointerLock = function (...args: unknown[]) {
      lockRequests++
      return origReq.apply(this, args as [])
    }
    try {
      for (const code of ['KeyZ', 'KeyC', 'KeyW', 'ControlLeft']) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true }))
        window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true, cancelable: true }))
      }
    } finally {
      HTMLCanvasElement.prototype.requestPointerLock = origReq
    }
    const promptEl = document.getElementById('prompt')
    const promptHidden = !promptEl || promptEl.hidden || !promptEl.classList.contains('show')

    const tmapCanvas = document.getElementById('tacticalMapCanvas') as HTMLCanvasElement
    const ctx = tmapCanvas.getContext('2d')!
    const rect = tmapCanvas.getBoundingClientRect()
    // Reset hover cleanly via mouseleave first
    tmapCanvas.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }))
    let fillCalls = 0
    const origFillRect = ctx.fillRect.bind(ctx)
    ctx.fillRect = ((...args: [number, number, number, number]) => {
      fillCalls++
      return origFillRect(...args)
    }) as typeof ctx.fillRect
    try {
      // 8 mousemove events across empty corner space (hover stays null -> 0 synchronous redraws!)
      for (let i = 0; i < 8; i++) {
        tmapCanvas.dispatchEvent(
          new MouseEvent('mousemove', {
            clientX: rect.left + 12 + i * 2,
            clientY: rect.top + 12 + i * 2,
            bubbles: true,
          }),
        )
      }
    } finally {
      ctx.fillRect = origFillRect
    }

    const rowNodesBefore = Array.from(document.querySelectorAll('#ftBasesList li'))
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const rowNodesAfter = Array.from(document.querySelectorAll('#ftBasesList li'))
    const rowNodesPreserved =
      rowNodesBefore.length === 4 &&
      rowNodesAfter.length === 4 &&
      rowNodesBefore.every((node, i) => node === rowNodesAfter[i])
    return {
      lockRequests,
      promptHidden,
      idleMousemoveFillCalls: fillCalls,
      rowCount: rowNodesBefore.length,
      rowNodesPreserved,
    }
  })
  expect(mapHardening).toEqual({
    lockRequests: 0,
    promptHidden: true,
    idleMousemoveFillCalls: 0,
    rowCount: 4,
    rowNodesPreserved: true,
  })

  // Verify #tacticalMapCanvas sits cleanly INSIDE .tmapCard (not pinned at (0,0))
  const cardBox = await page.locator('.tmapCard').boundingBox()
  const tmapCanvasBox = await page.locator('#tacticalMapCanvas').boundingBox()
  expect(cardBox).not.toBeNull()
  expect(tmapCanvasBox).not.toBeNull()
  expect(tmapCanvasBox!.x).toBeGreaterThanOrEqual(cardBox!.x - 2)
  expect(tmapCanvasBox!.y).toBeGreaterThanOrEqual(cardBox!.y - 2)
  expect(tmapCanvasBox!.x + tmapCanvasBox!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 2)

  await page.click('#tmapRallyBtn')
  await expect(page.locator('#tmapRallyBtn')).toContainText('Hold Garrisons')
  await page.click('#tmapRallyBtn')
  await expect(page.locator('#tmapRallyBtn')).toContainText('Rally Garrisons')

  // Click near Dustgate Outpost on the Strategic Battle Map canvas -> issues Assault Order!
  const canvasBox = tmapCanvasBox
  expect(canvasBox).not.toBeNull()
  await page.mouse.click(canvasBox!.x + canvasBox!.width * 0.5, canvasBox!.y + canvasBox!.height * 0.68)
  await expect(page.locator('#squadOrderTag')).toContainText('ASSAULT')

  // Pressing Escape closes the Tactical Map cleanly WITHOUT opening the Esc pause menu
  await page.keyboard.press('Escape')
  await expect(page.locator('#tacticalMapOverlay')).toBeHidden()
  await expect(page.locator('#menu')).toBeHidden()

  expect(errors).toEqual([])
})

test('Desert cliff clearance & raised-plateau HE/Nova terrain cratering across Sectors 03, 04 & 05', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const desertUrl = '/src/desert.ts'
    const { createSandbox, Mesh, R, Scene, V }: typeof import('./harness') = await import(harnessUrl)
    const { desert }: typeof import('../src/desert') = await import(desertUrl)

    // 1. Verify desert cliff meshes have ZERO vertices intruding inside Sectors 03, 04, or 05 playable bounds!
    const envScene = new Scene()
    const env = desert(envScene)
    const cliffsObj = envScene.getObjectByName('desertCliffs')!
    const countCliffIntrusions = (
      mode: 'airstrike' | 'stronghold' | 'frontier',
      minX: number,
      maxX: number,
      minZ: number,
      maxZ: number,
    ) => {
      env.setArenaProfile(mode)
      cliffsObj.updateMatrixWorld(true)
      const pt = new V()
      let hits = 0
      let minR = Infinity
      cliffsObj.traverse((o) => {
        if (!(o instanceof Mesh)) return
        const pos = o.geometry.attributes.position
        for (let i = 0; i < pos.count; i++) {
          pt.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld)
          const r = Math.hypot(pt.x, pt.z)
          if (r < minR) minR = r
          if (pt.x >= minX && pt.x <= maxX && pt.z >= minZ && pt.z <= maxZ) hits++
        }
      })
      return { hits, minR }
    }
    const vaultCliffs = countCliffIntrusions('airstrike', -42, 42, -40, 61)
    const redrockCliffs = countCliffIntrusions('stronghold', -88, 88, -110, 86)
    const frontierCliffs = countCliffIntrusions('frontier', -138, 138, -172, 172)

    // 2. Verify raised-plateau HE & Nova cratering on Sector 05 Valkyrie Ridge (y = 3.2m)
    const g = await createSandbox()
    g.setMode('frontier')
    g.settings.god = true
    g.settings.counterRaids = false

    const rayDown = (x: number, yStart: number, z: number) => {
      g.world.step()
      const hit = g.world.castRay(
        new R.Ray({ x, y: yStart, z }, { x: 0, y: -1, z: 0 }),
        12,
        true,
        undefined,
        undefined,
        undefined,
        undefined,
        (c) => !c.parent() && c.isEnabled(),
      )
      return hit ? yStart - hit.timeOfImpact : -999
    }

    const beforeHitY = rayDown(-62, 6.0, 6)
    // HE blast on Valkyrie Ridge open courtyard (y = 3.2m)
    const heCarve = g.destruction.applyCarve(new V(-62, 3.25, 6), 4.6, 'he', { heavyRubble: true })
    const heSamplePlateau = g.destruction.sampleGroundHeight(-62, 6, 3.2)
    const heSampleValley = g.destruction.sampleGroundHeight(-62, 6, 0)
    const heRayHitY = rayDown(-62, 6.0, 6)

    // HE blast right on the Valkyrie cliff rim (0.5m from east cliff edge x = -44) -> must NOT carve overhanging cliff hole!
    const rimCarve = g.destruction.applyCarve(new V(-44.5, 3.25, -4), 4.2, 'he')

    // Nova blast on Valkyrie Ridge (offset from HE crater) -> vitrified obsidian crater right at y = 3.2m!
    const novaCarve = g.destruction.applyCarve(new V(-62, 3.25, -18), 3.6, 'nova')
    const novaSamplePlateau = g.destruction.sampleGroundHeight(-62, -18, 3.2)
    const novaRayHitY = rayDown(-62, 6.0, -18)

    // Full Orbital Nova Bomb on Valkyrie Relay -> opens y = 3.2m elevated mega-crater bowl down to y ~ 0.45m!
    g.destruction.clearZoneCarvings(new V(-76, 3.2, -4), 38, true)
    g.sector.craterBaseAt?.('relay', 'nova')
    const megaRayHitY = rayDown(-76, 6.0, -4)
    g.sector.restoreBase?.()
    const restoredRayHitY = rayDown(-62, 6.0, 6)

    // 3. Verify Sector 04 West Sabotage Ridge (y = 3.2m) & Sector 03 Overlook Ridge (y = 4.2m) elevated cratering!
    g.setMode('stronghold')
    const rrCarve = g.destruction.applyCarve(new V(-56, 3.25, -36), 4.0, 'he')
    const rrRayHitY = rayDown(-56, 6.0, -36)

    g.setMode('airstrike')
    const vtCarve = g.destruction.applyCarve(new V(0, 4.25, 52.8), 3.8, 'he')
    const vtRayHitY = rayDown(0, 7.0, 52.8)

    return {
      vaultCliffs,
      redrockCliffs,
      frontierCliffs,
      beforeHitY,
      heCarve: { groundCratered: heCarve.groundCratered, groundRadius: heCarve.groundRadius, floorY: heCarve.floorY },
      heSamplePlateau,
      heSampleValley,
      heRayHitY,
      rimCarve: { groundCratered: rimCarve.groundCratered, groundRadius: rimCarve.groundRadius },
      novaCarve: { groundCratered: novaCarve.groundCratered, groundRadius: novaCarve.groundRadius, floorY: novaCarve.floorY },
      novaSamplePlateau,
      novaRayHitY,
      megaRayHitY,
      restoredRayHitY,
      rrCarve: { groundCratered: rrCarve.groundCratered, floorY: rrCarve.floorY },
      rrRayHitY,
      vtCarve: { groundCratered: vtCarve.groundCratered, floorY: vtCarve.floorY },
      vtRayHitY,
    }
  })

  // Zero desert cliff vertices inside any sector's playable footprint!
  expect(res.vaultCliffs.hits).toBe(0)
  expect(res.redrockCliffs.hits).toBe(0)
  expect(res.frontierCliffs.hits).toBe(0)
  expect(res.frontierCliffs.minR).toBeGreaterThan(225)

  // Valkyrie Ridge HE crater sits cleanly inside the 3.2m plateau (above y=0, matching raycast!)
  expect(res.beforeHitY).toBeCloseTo(3.2, 1)
  expect(res.heCarve.groundCratered).toBe(true)
  expect(res.heCarve.floorY).toBeCloseTo(3.2, 2)
  expect(res.heCarve.groundRadius).toBeGreaterThan(2.8)
  expect(res.heSamplePlateau).toBeGreaterThan(0.5)
  expect(res.heSamplePlateau).toBeLessThan(2.4)
  expect(res.heSampleValley).toBe(0)
  expect(Math.abs(res.heRayHitY - res.heSamplePlateau)).toBeLessThan(0.25)

  // Cliff-rim blast does NOT carve an overhanging hole!
  expect(res.rimCarve.groundCratered).toBe(false)
  expect(res.rimCarve.groundRadius).toBe(0)

  // Valkyrie Ridge Nova crater sits cleanly inside the 3.2m plateau!
  expect(res.novaCarve.groundCratered).toBe(true)
  expect(res.novaCarve.floorY).toBeCloseTo(3.2, 2)
  expect(res.novaSamplePlateau).toBeGreaterThan(0.8)
  expect(res.novaSamplePlateau).toBeLessThan(2.5)
  expect(Math.abs(res.novaRayHitY - res.novaSamplePlateau)).toBeLessThan(0.25)

  // Full Orbital Nova Bomb on Valkyrie Ridge opens the elevated obsidian mega-crater & restores cleanly!
  expect(res.megaRayHitY).toBeGreaterThan(0.2)
  expect(res.megaRayHitY).toBeLessThan(0.8)
  expect(res.restoredRayHitY).toBeCloseTo(3.2, 1)

  // Sector 04 West Ridge & Sector 03 Overlook Ridge elevated cratering work seamlessly too!
  expect(res.rrCarve.groundCratered).toBe(true)
  expect(res.rrCarve.floorY).toBeCloseTo(3.2, 2)
  expect(res.rrRayHitY).toBeGreaterThan(0.8)
  expect(res.rrRayHitY).toBeLessThan(2.5)

  expect(res.vtCarve.groundCratered).toBe(true)
  expect(res.vtCarve.floorY).toBeCloseTo(4.2, 2)
  expect(res.vtRayHitY).toBeGreaterThan(1.5)
  expect(res.vtRayHitY).toBeLessThan(3.5)
})
