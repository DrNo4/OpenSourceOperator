import { expect, test } from '@playwright/test'
import type { Vec } from '../src/art'

test('Sector 06 Redrock Expanse simulation: 1.2km heightfield parity, LOD/HLOD streaming, hierarchical nav, A-Life patrols & salvage, Nanite base repair/rebuild, Super Soldier mobility, Orbital Redeploy, Save/Load & zero leaks', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const tfUrl = '/src/world/terrainField.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { OPEN_WORLD_BASE_BLUEPRINTS, OPEN_WORLD_MINOR_POIS, sampleTerrainHeight }: typeof import('../src/world/terrainField') =
      await import(tfUrl)

    const g = await createSandbox()
    g.setSeed(9606)
    g.settings.god = true

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    const teleport = (x: number, z: number, yaw = 0) => {
      const ow = g.sector.openWorld!
      ow.updateStreaming(new V(x, sampleTerrainHeight(x, z), z), undefined, undefined, true)
      const y = g.nav.elevationAt(x, z) + 0.93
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

    // 1. Mount Sector 06 (Redrock Expanse) & verify Frame-0 opening vanguard + highway blockade staging
    g.setMode('openworld')
    const spawnPos = g.player.translation()
    const openingAllies = g.bots.filter((b) => b.team === 'friendly' && b.anatomy.alive && !!b.ai.virtualSquadId)
    const openingBlockade = g.bots.filter((b) => b.team === 'enemy' && b.anatomy.alive && b.ai.poiId === 'poi_rb_south')
    const allyAvgDistFromSpawn =
      openingAllies.length > 0
        ? openingAllies.reduce((sum, b) => sum + Math.hypot(b.home.x - spawnPos.x, b.home.z - spawnPos.z), 0) /
          openingAllies.length
        : 999
    const blockadeAvgDistFromSpawn =
      openingBlockade.length > 0
        ? openingBlockade.reduce((sum, b) => sum + Math.hypot(b.home.x - spawnPos.x, b.home.z - spawnPos.z), 0) /
          openingBlockade.length
        : 999
    const blockadeCombatHot =
      openingBlockade.length === 5 && openingBlockade.every((b) => b.ai.alertState === 'alert')
    g.settings.god = true
    g.settings.syndicateAggression = 'off' // deterministic isolated checks first
    run(4)

    const ow = g.sector.openWorld!
    const baseCount = g.territory.bases.length
    const poiCount = ow.director.pois.length
    const telInit = ow.getTelemetry()

    // 2. Heightfield Physics Parity across all 4 sub-regions (Sunstone, Redrock +11.5m, Alkali 0m, Ironspine +12.5m)
    const parityProbes: [string, number, number][] = [
      ['sunstone_fob', 0, 412],
      ['sunstone_dune', -55, 290],
      ['redrock_valkyrie', -310, 85],
      ['redrock_slope', -215, 110],
      ['alkali_ironworks', 340, -55],
      ['ironspine_blackridge', -165, -365],
      ['ironspine_overlord', 55, -445],
    ]
    const parityErrors: { name: string; diff: number; expected: number; rayY: number | null }[] = []
    for (const [name, px, pz] of parityProbes) {
      ow.updateStreaming(new V(px, sampleTerrainHeight(px, pz), pz), undefined, undefined, true)
      const isBaseCenter =
        name.includes('valkyrie') ||
        name.includes('ironworks') ||
        name.includes('blackridge') ||
        name.includes('overlord')
      const probeX = isBaseCenter ? px + 34 : px
      const probeZ = isBaseCenter ? pz + 34 : pz
      const expOpen = sampleTerrainHeight(probeX, probeZ)
      const hitOpen = g.ray(new V(probeX, expOpen + 60, probeZ), new V(0, -1, 0), 120)
      const openRayY = hitOpen ? expOpen + 60 - hitOpen.timeOfImpact : null
      const diff = openRayY === null ? 999 : Math.abs(openRayY - expOpen)
      if (diff > 0.35) parityErrors.push({ name, diff, expected: expOpen, rayY: openRayY })
    }

    // Check streaming bounds: activeHeightfields <= 16, LOD rings populated
    const telAfterProbes = ow.getTelemetry()

    // 3. Open-Terrain Blast Crater Deformation (real walkable heightfield depression without CSG wall saturation!)
    teleport(85, 290)
    run(2)
    const craterX = 85
    const craterZ = 278
    const preCraterY = ow.terrain.sampleHeightWithCraters(craterX, craterZ)
    const preCsgCarves = g.destruction.getUsageCounts().carves
    ow.stampTerrainCrater(craterX, craterZ, 6.5, 2.2, 'he')
    const postCraterY = ow.terrain.sampleHeightWithCraters(craterX, craterZ)
    const postCraterHit = g.ray(new V(craterX, preCraterY + 25, craterZ), new V(0, -1, 0), 60)
    const postCraterRayY = postCraterHit ? preCraterY + 25 - postCraterHit.timeOfImpact : 999
    const postCsgCarves = g.destruction.getUsageCounts().carves

    // 4. POI Cell Streaming & HLOD Hysteresis
    teleport(0, 416)
    run(4)
    const fobHydratedAtStart = !!ow.streamer.getBase('fob_home')?.streamed
    const overlordDehydratedAtStart = !ow.streamer.getBase('overlord')?.streamed
    teleport(55, -415)
    run(6)
    const overlordHydratedAtNorth = !!ow.streamer.getBase('overlord')?.streamed
    const fobDehydratedAtNorth = !ow.streamer.getBase('fob_home')?.streamed

    // 5. Hierarchical Open-World Navigation (860m cross-map macro route + Citadel upper deck local A* + wilderness sliding grid)
    const macroPath = g.nav.findPath(new V(0, 2, 415), new V(55, 9, -420))
    const citadelUpperPath = g.nav.findPath(new V(55 - 20, 8.99, -445 - 2), new V(55 - 8, 12.59, -445 - 24))
    const citadelUpperOk =
      citadelUpperPath.length > 0 && citadelUpperPath[citadelUpperPath.length - 1].y > 11.2
    teleport(120, 240)
    run(3)
    const wildPath = g.nav.findPath(new V(120, g.nav.elevationAt(120, 240) + 0.99, 240), new V(165, g.nav.elevationAt(165, 210) + 0.99, 210))

    // 6. A-Life Patrol Virtualization, Hydration/Dehydration & Minor POI Salvage
    const testPatrol = ow.director.spawnPatrolBetween('dustgate', 'saltwind', 'enemy', 0.45)!
    const patStartX = testPatrol.pos.x
    const patStartZ = testPatrol.pos.z
    // Move far away so patrol ticks virtually offscreen!
    teleport(-350, -350)
    run(70) // > 1.1s so 2 Hz A-Life director advances virtual patrol
    const patMovedOffscreen = Math.hypot(testPatrol.pos.x - patStartX, testPatrol.pos.z - patStartZ) > 1.0
    // Jump near patrol -> hydrates cleanly into 3D bots!
    teleport(testPatrol.pos.x + 12, testPatrol.pos.z + 12)
    run(40)
    const patHydrated = testPatrol.hydrated && g.bots.some((b) => b.ai.virtualSquadId === testPatrol.id)
    // Jump far away -> dehydrates cleanly back into virtual data!
    teleport(-400, 380)
    run(40)
    const patDehydrated = !testPatrol.hydrated && !g.bots.some((b) => b.ai.virtualSquadId === testPatrol.id)

    // Destroy Syndicate Field Bore-Harvester core in combat (pure combat objective, zero crate looting!)
    const harvPoi = OPEN_WORLD_MINOR_POIS.find((p) => p.kind === 'field_harvester')!
    const harvCell = ow.streamer.getPoi(harvPoi.id)!
    const suppliesBeforeHarv = g.territory.warSupplies
    teleport(harvPoi.x, harvPoi.z + 8.0, 0)
    run(6)
    ;(g as unknown as { damageStrongholdBlast: (c: Vec, r: number, w: string, d?: number) => void }).damageStrongholdBlast(
      harvCell.targetCorePos!,
      7,
      'he_grenade',
      240,
    )
    run(3)
    const salvageOk = harvCell.targetDestroyed && !!ow.director.getPoiState(harvPoi.id)?.targetDestroyed
    const suppliesAfterSalvage = g.territory.warSupplies

    // 7. Base Perks, Nova Cratering, Timed Aegis Nanite Rebuild & Sandbox Director Controls
    g.runDirectorAction('valkyrie', 'flip_friendly')
    g.runDirectorAction('ironworks', 'flip_friendly')
    g.runDirectorAction('redstone', 'flip_friendly')
    g.runDirectorAction('blackridge', 'flip_friendly')
    const perks = ow.director.getPerks(g.territory)
    const capWithIronworks = g.friendlyCap()
    const foundryQuote = g.getBaseRepairQuote('dustgate') // hostile initially -> blockedReason expected
    // Crater Dustgate with Nova via Director, verify cratered, then trigger timed Nanite Rebuild!
    g.runDirectorAction('dustgate', 'crater_nova')
    const dustgateCratered = !!g.sector.isBaseCrateredAt?.('dustgate')
    const quoteCratered = g.getBaseRepairQuote('dustgate')!
    g.territory.warSupplies += 500
    const rebuildStarted = g.startBaseRepair('dustgate')
    // Advance past rebuild duration (14s * 0.5 Redstone Foundry perk = 7s => ~460 ticks)
    teleport(0, 185)
    run(470)
    const dustgateRebuilt =
      !g.sector.isBaseCrateredAt?.('dustgate') &&
      g.territory.getBase('dustgate')?.status === 'captured' &&
      (g.sector.stronghold?.getBaseIntegrityStats('dustgate').hpRatio ?? 0) >= 0.99

    // 8. Super Soldier Overdrive Sprint, Exo-Thruster Glide, Mid-Air Dash & Orbital Drop-Pod Redeploy
    teleport(260, 160, 0)
    run(6)
    g.keys.add('KeyW')
    g.keys.add('ShiftLeft')
    const sprintStartZ = g.player.translation().z
    run(110) // ~1.83s continuous sprint -> Overdrive engages!
    const overdrivePeak = g.overdriveBlend
    const sprintDist = Math.abs(g.player.translation().z - sprintStartZ)
    g.keys.delete('ShiftLeft')
    // Jump -> wait past apex -> hold Space to Exo-Thruster Glide + Q air-dash!
    g.key('Space')
    run(26)
    g.keys.add('Space')
    const fuelBeforeGlide = g.thrusterFuel
    run(32)
    const glided = g.gliding || g.thrusterFuel < fuelBeforeGlide - 4
    g.key('KeyQ')
    const airDashed = g.dashTime > 0
    g.keys.delete('Space')
    g.keys.delete('KeyW')
    run(10)

    // Orbital Drop-Pod Redeploy (pod mode) -> starts at high altitude, descends & lands!
    g.settings.redeployStyle = 'pod'
    const redeployStarted = g.fastTravelTo('dustgate', false)
    const redeployInitAlt = g.redeployAltitude
    run(160) // ~2.66s > 2.35s descent
    const redeployLanded = !g.redeployActive && Math.hypot(g.player.translation().x - 0, g.player.translation().z - 174) < 30

    // Endless Sandbox Player Death Recovery (never wipes captured bases!)
    g.settings.god = false
    g.health = 0
    run(2)
    const survivedDeathWithoutWipe = g.health === 100 && g.territory.capturedCount >= 5
    g.settings.god = true

    // 9. Save / Load Round-Trip Persistence!
    g.runDirectorAction('saltwind', 'crater_jdam')
    const savedOk = g.saveOpenWorld()
    const savedSupplies = g.territory.warSupplies
    const savedCaptured = g.territory.capturedCount
    g.reset()
    const resetClearedCaptured = g.territory.capturedCount === 0
    const loadedOk = g.loadOpenWorld()
    const restoredMatches =
      g.territory.warSupplies === savedSupplies &&
      g.territory.capturedCount === savedCaptured &&
      !!g.sector.isBaseCrateredAt?.('saltwind') &&
      !!ow.director.getPoiState(harvPoi.id)?.targetDestroyed

    // 10. Zero-Leak Teardown across 2 full mount -> crater -> rebuild -> dispose cycles!
    g.setMode('sandbox')
    run(4)
    const afterCycle1 = {
      scene: g.scene.children.length,
      bodies: g.world.bodies.len(),
      colliders: g.world.colliders.len(),
    }
    g.setMode('openworld')
    run(4)
    g.runDirectorAction('dustgate', 'crater_nova')
    g.runDirectorAction('dustgate', 'repair')
    g.setMode('sandbox')
    run(4)
    const afterCycle2 = {
      scene: g.scene.children.length,
      bodies: g.world.bodies.len(),
      colliders: g.world.colliders.len(),
    }

    return {
      baseCount,
      poiCount,
      openingAllyCount: openingAllies.length,
      allyAvgDistFromSpawn,
      blockadeAvgDistFromSpawn,
      blockadeCombatHot,
      telInit,
      telAfterProbes,
      parityErrors,
      preCraterY,
      postCraterY,
      postCraterRayY,
      csgCarvesUnchanged: preCsgCarves === postCsgCarves,
      fobHydratedAtStart,
      overlordDehydratedAtStart,
      overlordHydratedAtNorth,
      fobDehydratedAtNorth,
      macroPathLen: macroPath.length,
      citadelUpperOk,
      wildPathLen: wildPath.length,
      patMovedOffscreen,
      patHydrated,
      patDehydrated,
      salvageOk,
      suppliesGained: suppliesAfterSalvage - suppliesBeforeHarv,
      airstrikeCd: perks.airstrikeCooldownSec,
      foundryPerk: perks.naniteFoundry,
      capWithIronworks,
      foundryBlockedHostile: !!foundryQuote?.blockedReason,
      dustgateCratered,
      quoteCrateredCost: quoteCratered.cost,
      rebuildStarted,
      dustgateRebuilt,
      overdrivePeak,
      sprintDist,
      glided,
      airDashed,
      redeployStarted,
      redeployInitAlt,
      redeployLanded,
      survivedDeathWithoutWipe,
      savedOk,
      resetClearedCaptured,
      loadedOk,
      restoredMatches,
      leaks: {
        sceneDeltaCycle2: afterCycle2.scene - afterCycle1.scene,
        bodiesDelta1: afterCycle1.bodies - baseBodies,
        bodiesDelta2: afterCycle2.bodies - baseBodies,
        collidersDelta1: afterCycle1.colliders - baseColliders,
        collidersDelta2: afterCycle2.colliders - baseColliders,
      },
      allBlueprintsCount: OPEN_WORLD_BASE_BLUEPRINTS.length,
    }
  })

  expect(res.allBlueprintsCount).toBe(9)
  expect(res.baseCount).toBe(8)
  expect(res.poiCount).toBe(16)
  expect(res.openingAllyCount).toBeGreaterThanOrEqual(3)
  expect(res.allyAvgDistFromSpawn).toBeGreaterThan(10)
  expect(res.allyAvgDistFromSpawn).toBeLessThan(26)
  expect(res.blockadeAvgDistFromSpawn).toBeGreaterThan(48)
  expect(res.blockadeAvgDistFromSpawn).toBeLessThan(72)
  expect(res.blockadeCombatHot).toBe(true)
  expect(res.parityErrors).toEqual([])
  expect(res.telInit.terrain.totalChunks).toBe(100)
  expect(res.telInit.terrain.activeHeightfields).toBeLessThanOrEqual(16)
  expect(res.telAfterProbes.terrain.activeHeightfields).toBeLessThanOrEqual(16)
  expect(res.telInit.terrain.lod0).toBeGreaterThan(0)
  expect(res.telInit.terrain.lod2).toBeGreaterThan(0)

  // Open-terrain cratering
  expect(res.postCraterY).toBeLessThan(res.preCraterY - 1.2)
  expect(Math.abs(res.postCraterRayY - res.postCraterY)).toBeLessThan(0.55)
  expect(res.csgCarvesUnchanged).toBe(true)

  // HLOD Cell Streaming
  expect(res.fobHydratedAtStart).toBe(true)
  expect(res.overlordDehydratedAtStart).toBe(true)
  expect(res.overlordHydratedAtNorth).toBe(true)
  expect(res.fobDehydratedAtNorth).toBe(true)

  // Hierarchical Nav
  expect(res.macroPathLen).toBeGreaterThanOrEqual(4)
  expect(res.citadelUpperOk).toBe(true)
  expect(res.wildPathLen).toBeGreaterThanOrEqual(1)

  // A-Life Patrols & Salvage
  expect(res.patMovedOffscreen).toBe(true)
  expect(res.patHydrated).toBe(true)
  expect(res.patDehydrated).toBe(true)
  expect(res.salvageOk).toBe(true)
  expect(res.suppliesGained).toBeGreaterThanOrEqual(60)

  // Perks, Cratering & Timed Aegis Nanite Rebuild
  expect(res.airstrikeCd).toBe(5.0)
  expect(res.foundryPerk).toBe(true)
  expect(res.capWithIronworks).toBe(40)
  expect(res.foundryBlockedHostile).toBe(true)
  expect(res.dustgateCratered).toBe(true)
  expect(res.quoteCrateredCost).toBe(125) // 250 * 0.5 Redstone Nanite Foundry perk!
  expect(res.rebuildStarted).toBe(true)
  expect(res.dustgateRebuilt).toBe(true)

  // Super Soldier Traversal & Orbital Drop-Pod Redeploy
  expect(res.overdrivePeak).toBeGreaterThan(0.5)
  expect(res.sprintDist).toBeGreaterThan(15)
  expect(res.glided).toBe(true)
  expect(res.airDashed).toBe(true)
  expect(res.redeployStarted).toBe(true)
  expect(res.redeployInitAlt).toBeGreaterThan(100)
  expect(res.redeployLanded).toBe(true)
  expect(res.survivedDeathWithoutWipe).toBe(true)

  // Save/Load Round-Trip
  expect(res.savedOk).toBe(true)
  expect(res.resetClearedCaptured).toBe(true)
  expect(res.loadedOk).toBe(true)
  expect(res.restoredMatches).toBe(true)

  // Zero Resource Leaks across mount-crater-rebuild-dispose cycles!
  expect(res.leaks.sceneDeltaCycle2).toBe(0)
  expect(res.leaks.bodiesDelta1).toBe(0)
  expect(res.leaks.bodiesDelta2).toBe(0)
  expect(res.leaks.collidersDelta1).toBe(0)
  expect(res.leaks.collidersDelta2).toBe(0)
})

test('Sector 06 Redrock Expanse browser E2E: Sector menu [6], pan/zoom [Tab] Map, Base Inspector & Sandbox Director UI with zero console errors', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console.error: ${m.text()}`)
  })

  await page.goto('/')
  await page.waitForSelector('#viewport')
  await page.waitForFunction(() => document.getElementById('loading')?.hidden === true, { timeout: 25000 })

  // Click viewport to enter play, open Sector Menu via [F2], deploy Sector 06 via [6]
  await page.click('#viewport')
  await page.keyboard.press('F2')
  await expect(page.locator('#levelMenu')).toBeVisible()
  await expect(page.locator('.levelCard[data-sector="openworld"]')).toBeVisible()
  await page.keyboard.press('Digit6')
  await expect(page.locator('#location')).toContainText('REDROCK EXPANSE')
  await expect(page.locator('#miniRadarWrap')).toBeVisible()
  await expect(page.locator('#thrusterRow')).toBeVisible()

  // Sector 06 defaults to sleek Compact objective bar + clean player HUD (no overhead unit nameplates or distant core pill clutter!)
  const tracker = page.locator('#missionTracker')
  await expect(tracker).toBeVisible()
  await expect(tracker).toHaveClass(/compact/)
  await expect(page.locator('#mCompactSummary')).toBeVisible()
  await expect(page.locator('#mCompactSummary')).toContainText('FRONT: AEGIS → DUSTGATE')
  await expect(page.locator('#mCompactSummary')).toContainText('0/8')
  await expect(page.locator('#frontierTracker')).toBeHidden()
  await expect(page.locator('.marker:visible')).toHaveCount(0)
  await expect(page.locator('#wpMainframe')).toBeHidden()
  const compactBox = await tracker.boundingBox()
  expect(compactBox).not.toBeNull()
  expect(compactBox!.height).toBeLessThan(60)

  // [F3] Tactical Debug Overlay reveals full overhead unit AI tags & waypoints on demand, then restores clean player view when toggled off
  await page.keyboard.press('F3')
  await expect(page.locator('.marker:visible').first()).toBeVisible()
  await expect(page.locator('#wpMainframe')).toBeVisible()
  await page.keyboard.press('F3')
  await expect(page.locator('.marker:visible')).toHaveCount(0)
  await expect(page.locator('#wpMainframe')).toBeHidden()

  // Press [O] to cycle Compact -> Hidden -> Expanded -> Compact
  await page.keyboard.press('KeyO')
  await expect(tracker).toBeHidden()
  await page.keyboard.press('KeyO')
  await expect(tracker).toBeVisible()
  await expect(tracker).not.toHaveClass(/compact/)
  await expect(page.locator('#frontierTracker')).toBeVisible()
  await expect(page.locator('#ftBasesList li')).toHaveCount(8)
  const expandedBox = await tracker.boundingBox()
  expect(expandedBox).not.toBeNull()
  expect(expandedBox!.height).toBeGreaterThan(180)
  await page.keyboard.press('KeyO')
  await expect(tracker).toHaveClass(/compact/)

  // Verify Esc Display & Audio Objective tracker HUD + Unit markers modes (Off / Minimal / Full) sync cleanly
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="settings"]').click()
  await expect(page.locator('#objectiveHud')).toHaveValue('compact')
  await expect(page.locator('#unitMarkers')).toHaveValue('off')
  await page.locator('#unitMarkers').selectOption('minimal')
  await page.locator('#resume').click()
  await expect(page.locator('.marker.minimal:visible').first()).toBeVisible()
  await expect(page.locator('.marker.minimal:visible .tag').first()).toBeHidden()
  await page.keyboard.press('Escape')
  await page.locator('#ccNav .ccNavBtn[data-tab="settings"]').click()
  await page.locator('#unitMarkers').selectOption('full')
  await page.locator('#resume').click()
  await expect(page.locator('.marker:not(.minimal):visible').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('#ccNav .ccNavBtn[data-tab="settings"]').click()
  await page.locator('#unitMarkers').selectOption('off')
  await page.locator('#objectiveHud').selectOption('hidden')
  await page.locator('#resume').click()
  await expect(tracker).toBeHidden()
  await expect(page.locator('.marker:visible')).toHaveCount(0)
  // Restore back to Auto (Compact in Open World) via Esc
  await page.keyboard.press('Escape')
  await page.locator('#ccNav .ccNavBtn[data-tab="settings"]').click()
  await page.locator('#objectiveHud').selectOption('auto')
  await page.locator('#resume').click()
  await expect(tracker).toBeVisible()
  await expect(tracker).toHaveClass(/compact/)

  // Open [Tab] Strategic World Map and verify Base Inspector, GARRISON stat, Join Front button & Director controls work!
  await page.keyboard.press('Tab')
  await expect(page.locator('#tacticalMapOverlay')).toBeVisible()
  await expect(page.locator('#tmapJoinFrontBtn')).toBeVisible()
  await expect(page.locator('#tmapInspector')).toBeVisible()
  await expect(page.locator('#tiTurretsLabel')).toHaveText('GARRISON')
  await expect(page.locator('#tiDirFlipAegis')).toBeVisible()

  // Click Director Flip -> Aegis and verify Territory Control % rises!
  await page.click('#tiDirFlipAegis')
  await expect(page.locator('#tmapTerritoryStats')).not.toContainText('CONTROL 0%')

  // Center & Reset Zoom buttons synchronize the zoom readout cleanly
  await page.click('#tmapCenterBtn')
  await expect(page.locator('#tmapZoomResetBtn')).toHaveText('2.0×')
  await page.click('#tmapZoomResetBtn')
  await expect(page.locator('#tmapZoomResetBtn')).toHaveText('1.0×')

  // Save World from Map bar & close map cleanly
  await page.click('#tmapSaveBtn')
  await page.click('#tmapClose')
  await expect(page.locator('#tacticalMapOverlay')).toBeHidden()
  await expect(page.locator('#mCompactSummary')).toContainText('FRONT: AEGIS → SALTWIND')
  await expect(page.locator('#mCompactSummary')).toContainText('1/8')

  // Click header Hide button (✕) and Collapse/Expand button while unlocked (e.g. with F1 drawer open), then restore with [O]
  await page.keyboard.press('F1')
  await expect(page.locator('#quickDrawer')).toBeVisible()
  await page.click('#mHideBtn')
  await expect(tracker).toBeHidden()
  await page.keyboard.press('F1')
  await expect(page.locator('#quickDrawer')).toBeHidden()
  await page.keyboard.press('KeyO')
  await expect(tracker).toBeVisible()
  await expect(tracker).not.toHaveClass(/compact/)
  await page.keyboard.press('F1')
  await page.click('#mToggleCompact')
  await expect(tracker).toHaveClass(/compact/)
  await page.keyboard.press('F1')
  await expect(page.locator('#quickDrawer')).toBeHidden()

  expect(errors).toEqual([])
})

test('Sector 06 hardening invariants: distant explosions never launch resting corpses, carved collider streaming/repair parity, Nova rebuild reachability, corrupt save sanitization, raid/blast parity & leak-free streaming', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const tfUrl = '/src/world/terrainField.ts'
    const wsUrl = '/src/world/worldSave.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { sampleTerrainHeight }: typeof import('../src/world/terrainField') = await import(tfUrl)
    const { validateOpenWorldSave }: typeof import('../src/world/worldSave') = await import(wsUrl)

    const g = await createSandbox()
    g.setSeed(7706)
    g.settings.god = true
    g.setMode('openworld')
    g.settings.god = true
    g.settings.syndicateAggression = 'off'

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    const teleport = (x: number, z: number) => {
      const ow = g.sector.openWorld!
      ow.updateStreaming(new V(x, sampleTerrainHeight(x, z), z), undefined, undefined, true)
      const y = g.nav.elevationAt(x, z) + 0.93
      g.player.setTranslation(new V(x, y, z), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.velocity.setScalar(0)
      g.look()
    }

    const ow = g.sector.openWorld!

    // H2: After mount/reset at Home FOB, Citadel see-through glass counter must NOT be leaked at +12,
    // and distant props must remain disabled!
    g.reset()
    run(2)
    const glassLeakedAtFob = g.destructibles.hasActiveSeeThroughGlass()
    const farPropsEnabledAfterReset = g.props.filter(
      (p) => !p.destroyed && p.body.isEnabled() && Math.hypot(p.home.x, p.home.z - 416.5) > 250,
    ).length

    // 1. Flying Corpses Regression Test: kill garrison bots at Dustgate (padY=1) & trigger explosions 35-95m away!
    teleport(0, 225)
    run(15)
    const gPriv = g as unknown as {
      applyAnatomicalHit: (...args: unknown[]) => void
      detonateHeGrenade: (p: Vec, r: number, i: boolean) => void
      hurtPlayer: (d: number) => void
    }
    const killedBots: typeof g.bots = []
    for (const b of g.bots) {
      if (!b.anatomy.alive || b.team !== 'enemy') continue
      const bp = b.body.translation()
      gPriv.applyAnatomicalHit(
        b,
        'head',
        new V(bp.x, bp.y + 0.4, bp.z),
        new V(0, 0, -1),
        new V(0, 0, 1),
        new V(0, 0.2, 0),
        {
          limbDamage: 10,
          helmetDamage: 200,
          torsoDamage: 200,
          impulse: 2.2,
          impactStyle: 'ballistic',
          weaponKind: 'ballistic',
        },
      )
      killedBots.push(b)
      if (killedBots.length >= 4) break
    }
    // Let half settle asleep while keeping freshly settled/awake ragdolls too
    run(180)
    const startYs = killedBots.map((b) => (b.ragdoll ? b.ragdoll.getCenter(new V()).y : b.corpsePos.y))
    let maxCorpseRise = 0
    let maxCorpseVy = 0
    const checkCorpses = (ticks: number) => {
      for (let t = 0; t < ticks; t++) {
        g.tick()
        for (let i = 0; i < killedBots.length; i++) {
          const r = killedBots[i].ragdoll
          if (!r) continue
          const c = r.getCenter(new V())
          const rise = c.y - startYs[i]
          if (rise > maxCorpseRise) maxCorpseRise = rise
          const ch = r.bones.get('chest')
          if (ch) {
            const vy = ch.body.linvel().y
            if (vy > maxCorpseVy) maxCorpseVy = vy
          }
        }
      }
    }
    // Same-chunk HE explosion (35m away), opposite-side HE explosion (-55m away), Nova (45m away), direct stamp (60m away)
    gPriv.detonateHeGrenade(new V(35, sampleTerrainHeight(35, 210) + 0.3, 210), 6.0, false)
    checkCorpses(45)
    gPriv.detonateHeGrenade(new V(-55, sampleTerrainHeight(-55, 215) + 0.3, 215), 7.0, false)
    checkCorpses(45)
    g.triggerNovaVaporization(new V(45, sampleTerrainHeight(45, 225) + 0.3, 225), 9.0, {
      mega: false,
      fromPlayer: true,
      fromAirstrike: false,
    })
    checkCorpses(45)
    ow.stampTerrainCrater(60, 200, 6.5, 2.2, 'he')
    checkCorpses(30)

    // Audit fix verification #1: Dehydrated distant Citadel lamps (Overlord/Blackridge) must NOT be destroyed by explosions 600m+ away!
    const destrFixtures = (g.destructibles as unknown as {
      fixtures: Array<{ worldCenter: Vec; removedByStructure: boolean; broken: boolean }>
    }).fixtures
    const distantDestroyedFixtures = destrFixtures.filter(
      (f) => f.worldCenter.z < -200 && (f.removedByStructure || f.broken),
    ).length

    // Audit fix verification #3: Player & living bots standing on a freshly cratered (pending-broadphase) chunk never sink below terrain!
    const pxBeforePending = g.player.translation()
    const groundBeforePending = ow.terrain.sampleHeightWithCraters(pxBeforePending.x, pxBeforePending.z)
    const livePendingBot = g.bots.find(
      (b) =>
        b.anatomy.alive &&
        Math.hypot(b.body.translation().x - pxBeforePending.x, b.body.translation().z - pxBeforePending.z) < 90,
    )
    const botBeforePos = livePendingBot ? livePendingBot.body.translation() : null
    const botGroundBefore = botBeforePos
      ? ow.terrain.sampleHeightWithCraters(botBeforePos.x, botBeforePos.z)
      : 0
    ow.stampTerrainCrater(pxBeforePending.x + 18, pxBeforePending.z, 5.0, 1.8, 'he')
    if (botBeforePos) ow.stampTerrainCrater(botBeforePos.x + 18, botBeforePos.z, 5.0, 1.8, 'he')
    const wasPendingBeforeTick = ow.terrain.isPendingBroadphaseAt(pxBeforePending.x, pxBeforePending.z)
    // Simulate downward falling velocity into the pending chunk on this tick
    g.velocity.y = -12
    if (livePendingBot) livePendingBot.velocity.y = -12
    g.tick()
    const pyAfterPending = g.player.translation().y
    const playerStayedAbovePendingTerrain = pyAfterPending >= groundBeforePending + 0.85
    const botStayedAbovePendingTerrain =
      !livePendingBot || livePendingBot.body.translation().y >= botGroundBefore + 0.90

    // Teleport far away (>500m) so Dustgate chunk evicts, tick, and confirm corpses never fall into void!
    teleport(55, -410)
    run(40)
    const minCorpseYAfterEvict = Math.min(
      ...killedBots.map((b) => (b.ragdoll ? b.ragdoll.getCenter(new V()).y : b.corpsePos.y)),
    )

    // 2. H1: Carved wall collider streaming dehydration/rehydration + Nanite repair re-carvability + zero duplicate CSG ground patches!
    teleport(0, 175)
    run(5)
    const dustCell = ow.streamer.getBase('dustgate')!
    // Dustgate (0, 150, padY=1) South-West perimeter wall is at local (-14, 1.8, 18.5) -> world (-14, 2.8, 168.5)
    // Also carve Dustgate's upper command bunker roof (0, 4.65, 144.5) to verify dehydrated carved upper structures
    // NEVER falsely collapse when an unrelated HE explosion detonates 600m away!
    const wallPt = new V(-14, 2.8, 168.5)
    const carve1 = g.destruction.applyCarve(wallPt, 4.5, 'he')
    g.destruction.applyCarve(new V(0, dustCell.padY + 3.65, 144.5), 3.0, 'he')
    const collapsesBeforeDehydrate = g.destruction.collapseCount
    run(2)
    // Audit fix verification #4: Overlapping base-pad blasts pass uncratered `padY` as `externalGround.floorY`!
    gPriv.detonateHeGrenade(new V(8, dustCell.padY + 0.3, 154), 5.0, false)
    gPriv.detonateHeGrenade(new V(9, ow.terrain.sampleHeightWithCraters(9, 154) + 0.3, 154), 5.5, false)
    const destrRecords = (g.destruction as unknown as {
      records: Array<{ center: Vec; floorY: number; externalGround?: boolean }>
    }).records
    const overlapRec = destrRecords[destrRecords.length - 1]
    const overlapFloorMatchesPadY =
      !!overlapRec?.externalGround && Math.abs(overlapRec.floorY - dustCell.padY) < 0.05
    // Stream away (>470m) so Dustgate dehydrates, detonate an unrelated HE blast at z=-320, and verify:
    // (a) carved sub-colliders are disabled, and (b) dehydrated carved upper roof does NOT falsely collapse!
    teleport(0, -320)
    run(5)
    gPriv.detonateHeGrenade(new V(20, sampleTerrainHeight(20, -320) + 0.3, -320), 5.5, false)
    run(2)
    const dehydratedRoofFalseCollapse = g.destruction.collapseCount > collapsesBeforeDehydrate
    const rayWhileDehydrated = g.ray(new V(-14, 2.8, 173), new V(0, 0, -1), 9)
    teleport(0, 175)
    run(5)
    const rayThroughBreachAfterReturn = g.ray(new V(-14, 2.8, 173), new V(0, 0, -1), 9)
    // Repair Dustgate -> wall becomes solid again AND re-carvable (`craterRemoved === false`) AND zero duplicate CSG patches!
    g.runDirectorAction('dustgate', 'repair')
    run(2)
    const craterPatchesAfterRepair = g.destruction.craterPatchCount
    const rayAfterRepair = g.ray(new V(-14, 2.8, 173), new V(0, 0, -1), 9)
    const carveAfterRepair = g.destruction.applyCarve(wallPt, 4.5, 'he')

    // Verify Minor POI carvable/noCarve invariants (HLOD proxies & target cores stay noCarve while all 16 structural POIs register carvableBoxes!) & slabGroup carveFloorOnly + JDAM hides slabGroup!
    let poiProtectedNoCarve = true
    for (const p of ow.pois) {
      p.hlodRoot.traverse((o) => {
        if ('isMesh' in o && o.isMesh && !o.userData.noCarve) poiProtectedNoCarve = false
      })
      if (p.ruinRoot) {
        p.ruinRoot.traverse((o) => {
          if ('isMesh' in o && o.isMesh && !o.userData.noCarve) poiProtectedNoCarve = false
        })
      }
    }
    const structuralPoisCarvable = ow.pois.every((p) => p.carvableBoxes.length > 0)
    let slabFloorOnly = true
    dustCell.slabGroup.traverse((o) => {
      if ('isMesh' in o && o.isMesh && !o.userData.carveFloorOnly) slabFloorOnly = false
    })
    g.runDirectorAction('dustgate', 'crater_jdam')
    const slabHiddenOnJdam = !dustCell.slabGroup.visible

    // 3. H4 + H5 + H6: Nova bowl elevation, reachable [F] NANITE REBUILD inside Nova pit, crater cancels active repair!
    g.runDirectorAction('dustgate', 'repair')
    g.runDirectorAction('dustgate', 'crater_nova')
    const novaCenterElev = g.nav.elevationAt(dustCell.center.x, dustCell.center.z)
    teleport(dustCell.center.x, dustCell.center.z)
    run(4)
    const nearRepairInsideNovaPit = g.nearbyTerminal?.id === 'repair' && g.nearbyTerminal?.baseId === 'dustgate'

    // Start Nanite rebuild, then crater again via sector.craterBaseAt -> active repair MUST be cancelled!
    g.runDirectorAction('dustgate', 'flip_friendly')
    g.sector.stronghold!.damageSubsystem(
      g.sector.stronghold!.getBaseSubsystem('dustgate', 'comms')!,
      200,
    )
    g.territory.warSupplies += 500
    g.startBaseRepair('dustgate')
    const hadRepairJob = !!ow.repair.getActiveJob('dustgate')
    g.sector.craterBaseAt?.('dustgate', 'nova')
    const jobCancelledOnCrater = !ow.repair.getActiveJob('dustgate')

    // H4: Overlord captured still allows Sector 06 Counter-Raids while hostile bases remain; enemy blast hurts friendly Harvester while Core stays protected (and Sector 06 has 0 turrets)!
    g.runDirectorAction('overlord', 'flip_friendly')
    g.runDirectorAction('dustgate', 'flip_friendly')
    const raidAllowedWithOverlord = g.triggerTerritoryCounterRaid('dustgate')
    teleport(0, 155)
    run(4)
    const sh = g.sector.stronghold!
    const dustHarv = sh.getBaseSubsystem('dustgate', 'harvester')!
    const dustCore = sh.getBaseSubsystem('dustgate', 'core')!
    const hHpBefore = dustHarv.hp
    const cHpBefore = dustCore.hp
    sh.applyBlast(dustHarv.pos, 6.0, 'he_grenade', undefined, { attackerTeam: 'enemy' })
    sh.applyBlast(dustCore.pos, 6.0, 'he_grenade', undefined, { attackerTeam: 'enemy' })
    const enemyBlastHurtFriendlyTurret = sh.turrets.length === 0 && dustHarv.hp < hHpBefore
    const enemyBlastProtectedFriendlyCore = dustCore.hp === cHpBefore

    // 4. H6: Orbital Drop-Pod Redeploy immunity + mid-air exportOpenWorldSave saves grounded target!
    g.settings.redeployStyle = 'pod'
    g.settings.god = false
    g.health = 100
    g.armor = g.archetype.maxArmor
    g.fastTravelTo('fob_home', false)
    const midDropHp0 = g.health
    gPriv.hurtPlayer(50)
    const immuneDuringDrop = g.health === midDropHp0
    const midDropSave = g.exportOpenWorldSave()!
    const savedGroundedYDuringDrop = midDropSave.player.y < 15
    g.settings.god = true

    // 5. H3: Corrupt save JSON sanitization + full loadOpenWorld teardown (clears redeployActive & dehydrated colliders)!
    const dirtySave = validateOpenWorldSave({
      schemaVersion: 1,
      player: { x: 0, y: 2, z: 416, yaw: 0, archetype: 'INVALID_CLASS' },
      warSupplies: 120,
      bases: [
        null,
        {
          id: 'dustgate',
          status: 'capturing',
          ownership: 'hostile',
          cratered: false,
          craterStyle: 'none',
          coreDestroyed: false,
          reservesActivated: false,
          subHp: { dustgate_comms: NaN },
          turretHp: {},
          repairJob: { targetOwner: 'destroyed', isRebuild: false, elapsed: 5, duration: 15, cost: 50 },
        },
        {
          id: 'valkyrie',
          status: 'captured',
          ownership: 'friendly',
          cratered: false,
          craterStyle: 'none',
          coreDestroyed: false,
          reservesActivated: false,
          subHp: {},
          turretHp: {},
          repairJob: { targetOwner: 'friendly', isRebuild: false, elapsed: 400, duration: 500, cost: 60 },
        },
      ],
      pois: [null, { id: 'poi_rb_south', cleared: false, salvaged: false, respawnTimer: -5 }],
      patrols: [null, { id: 'p1', team: 'enemy', x: 10, z: 10, members: ['BAD_ROLE', 'rifleman'] }],
      craters: [null, { x: 0, z: 0, radius: 0, depth: 2, mode: 'he' }, { x: 20, z: 20, radius: 5, depth: 1.5, mode: 'he' }],
      options: { patrolDensity: 'BOGUS', syndicateAggression: 'BOGUS', overdriveMult: NaN, redeployStyle: 'BOGUS' },
    })
    const dirtyDestroyedRepairRejected = dirtySave?.bases.find((b) => b.id === 'dustgate')?.repairJob === null
    const valkJob = dirtySave?.bases.find((b) => b.id === 'valkyrie')?.repairJob
    const dirtyRepairClampedOrder = !!valkJob && valkJob.duration === 120 && valkJob.elapsed <= valkJob.duration
    const loadCorruptOk = dirtySave ? g.loadOpenWorld(dirtySave) : false
    run(5)
    const redeployClearedOnLoad = !g.redeployActive
    const overlordCellAfterLoad = ow.streamer.getBase('overlord')!
    const overlordCollidersDisabledAfterLoad =
      !overlordCellAfterLoad.streamed && overlordCellAfterLoad.intactColliders.every((c) => !c.isEnabled())

    return {
      glassLeakedAtFob,
      farPropsEnabledAfterReset,
      maxCorpseRise,
      maxCorpseVy,
      minCorpseYAfterEvict,
      distantDestroyedFixtures,
      wasPendingBeforeTick,
      playerStayedAbovePendingTerrain,
      botStayedAbovePendingTerrain,
      overlapFloorMatchesPadY,
      dehydratedRoofFalseCollapse,
      craterPatchesAfterRepair,
      carve1Walls: carve1.wallsBreached,
      rayWhileDehydratedHit: !!rayWhileDehydrated,
      rayThroughBreachAfterReturnHit: !!rayThroughBreachAfterReturn,
      rayAfterRepairHit: !!rayAfterRepair,
      carveAfterRepairWalls: carveAfterRepair.wallsBreached,
      poiProtectedNoCarve,
      structuralPoisCarvable,
      slabFloorOnly,
      slabHiddenOnJdam,
      novaCenterElev,
      dustPadY: dustCell.padY,
      nearRepairInsideNovaPit,
      hadRepairJob,
      jobCancelledOnCrater,
      raidAllowedWithOverlord,
      enemyBlastHurtFriendlyTurret,
      enemyBlastProtectedFriendlyCore,
      immuneDuringDrop,
      savedGroundedYDuringDrop,
      dirtySanitizedArch: dirtySave?.player.archetype,
      dirtySanitizedDensity: dirtySave?.options.patrolDensity,
      dirtySanitizedOverdrive: dirtySave?.options.overdriveMult,
      dirtySanitizedCraters: dirtySave?.craters.length,
      dirtyDestroyedRepairRejected,
      dirtyRepairClampedOrder,
      loadCorruptOk,
      redeployClearedOnLoad,
      overlordCollidersDisabledAfterLoad,
    }
  })

  expect(res.glassLeakedAtFob).toBe(false)
  expect(res.farPropsEnabledAfterReset).toBe(0)

  // Flying corpses bug strictly eliminated + pending-broadphase capsule grounding!
  expect(res.maxCorpseRise).toBeLessThan(0.25)
  expect(res.maxCorpseVy).toBeLessThan(1.0)
  expect(res.minCorpseYAfterEvict).toBeGreaterThan(-1.0)
  expect(res.distantDestroyedFixtures).toBe(0)
  expect(res.wasPendingBeforeTick).toBe(true)
  expect(res.playerStayedAbovePendingTerrain).toBe(true)
  expect(res.botStayedAbovePendingTerrain).toBe(true)

  // H1: Carved collider streaming + repair re-carvability + visual parity + zero duplicate CSG ground patches
  expect(res.carve1Walls).toBeGreaterThan(0)
  expect(res.overlapFloorMatchesPadY).toBe(true)
  expect(res.dehydratedRoofFalseCollapse).toBe(false)
  expect(res.craterPatchesAfterRepair).toBe(0)
  expect(res.rayWhileDehydratedHit).toBe(false)
  expect(res.rayThroughBreachAfterReturnHit).toBe(false)
  expect(res.rayAfterRepairHit).toBe(true)
  expect(res.carveAfterRepairWalls).toBeGreaterThan(0)
  expect(res.poiProtectedNoCarve).toBe(true)
  expect(res.structuralPoisCarvable).toBe(true)
  expect(res.slabFloorOnly).toBe(true)
  expect(res.slabHiddenOnJdam).toBe(true)

  // H4 + H5 + H6: Nova bowl nav elevation, reachable rebuild terminal, crater cancels repair, raids & turret blast parity
  expect(res.novaCenterElev).toBeLessThan(res.dustPadY - 2.5)
  expect(res.nearRepairInsideNovaPit).toBe(true)
  expect(res.hadRepairJob).toBe(true)
  expect(res.jobCancelledOnCrater).toBe(true)
  expect(res.raidAllowedWithOverlord).toBe(true)
  expect(res.enemyBlastHurtFriendlyTurret).toBe(true)
  expect(res.enemyBlastProtectedFriendlyCore).toBe(true)
  expect(res.immuneDuringDrop).toBe(true)
  expect(res.savedGroundedYDuringDrop).toBe(true)

  // H3: Corrupt save sanitization & clean loadOpenWorld teardown
  expect(res.dirtySanitizedArch).toBe('vanguard')
  expect(res.dirtySanitizedDensity).toBe('standard')
  expect(res.dirtySanitizedOverdrive).toBe(1.35)
  expect(res.dirtySanitizedCraters).toBe(1)
  expect(res.dirtyDestroyedRepairRejected).toBe(true)
  expect(res.dirtyRepairClampedOrder).toBe(true)
  expect(res.loadCorruptOk).toBe(true)
  expect(res.redeployClearedOnLoad).toBe(true)
  expect(res.overlordCollidersDisabledAfterLoad).toBe(true)
})

test('Sector 06 hardening pass H1–H8: dehydrated garrison neutralization gates, skirmish link hygiene, chunk-seam crater clearing, reinforcement pruning & lastHit barrier, JDAM carve slot reclaim, turret streaming reset, prop stream guards, decal index terrain/HLOD exclusion & Rapier ground occlusion', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const tfUrl = '/src/world/terrainField.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { sampleTerrainHeight }: typeof import('../src/world/terrainField') = await import(tfUrl)

    const g = await createSandbox()
    g.setSeed(4806)
    g.settings.god = true
    g.setMode('openworld')
    g.settings.god = true
    g.settings.syndicateAggression = 'off'

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    const teleport = (x: number, z: number) => {
      const ow = g.sector.openWorld!
      ow.updateStreaming(new V(x, sampleTerrainHeight(x, z), z), undefined, undefined, true)
      const y = g.nav.elevationAt(x, z) + 0.93
      g.player.setTranslation(new V(x, y, z), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.velocity.setScalar(0)
      g.yaw = 0
      g.pitch = 0
      g.look()
    }

    const ow = g.sector.openWorld!
    const gPriv = g as unknown as {
      vaporizeBot: (b: unknown, pos: { x: number; y: number; z: number }, fromAirstrike: boolean) => void
      freezeBotSolid: (b: unknown, zone: string, point: { x: number; y: number; z: number }, dir: Vec) => void
      shatterFrozenTarget: (target: unknown, point: { x: number; y: number; z: number }, dir: Vec, fromPlayer?: boolean) => void
      pendingCraterBaseId: string | null
      executeBaseCratering: (style: string) => void
      probeVisualRay: (
        origin: Vec,
        dir: Vec,
        maxDist: number,
        includeDynamic?: boolean,
      ) => { point: Vec; dynamicParent?: unknown; isVisual?: boolean } | null
      syncPropStageVisuals: (p: unknown) => void
      updatePropsAndLeaks: (dt: number) => void
      applyStructuralDestruction: (center: Vec, radius: number, mode: 'he' | 'nova') => unknown
      detonateHeGrenade: (blastPos: Vec, radius: number, intercepted: boolean) => void
      baseGarrisonSnapshots: Map<string, { team: string; roles: string[]; alerted: boolean }>
      staticDecalMeshes: Array<{ mesh: { userData: Record<string, unknown> } }>
      staticAnimatedMeshes: Array<{ mesh: { userData: Record<string, unknown> } }>
    }

    // ---- H1a (e2e wiring + mixed-team dehydration safety): a DEHYDRATED garrison must never let
    // its core-destroyed base finalize, and a leftover opposite-team bot at a lower index must never
    // corrupt the snapshot's `team` or inflate `roles`!
    teleport(0, 225)
    run(15)
    const dustB = g.territory.getBase('dustgate')!
    const dustBots = g.bots.filter((b) => b.ai.baseId === 'dustgate' && !b.ai.virtualSquadId && b.anatomy.alive)
    const dustExpectedEnemies = Math.max(0, dustBots.length - 1)
    if (dustBots.length >= 2) {
      // Simulate a leftover friendly garrison bot sitting at a lower index than hostile raiders
      dustBots[0].team = 'friendly'
    }
    dustB.status = 'core_destroyed'
    dustB.reservesActivated = true
    teleport(55, -445) // >350m from Dustgate -> garrison dehydrates
    run(10)
    const h1E2eNotResolved = dustB.status === 'core_destroyed'
    const dustSnap = gPriv.baseGarrisonSnapshots.get('dustgate')
    const h1DehydrateMixedTeamSafe =
      dustBots.length >= 2 &&
      !!dustSnap &&
      dustSnap.team === 'enemy' &&
      dustSnap.roles.length === dustExpectedEnemies

    // ---- H1b (unit): territory.update 1c neutralization gate + onSubsystemDestroyed honor dehydrated count
    const valkB = g.territory.getBase('valkyrie')!
    valkB.status = 'core_destroyed'
    valkB.reservesActivated = true
    const farPos = new V(600, 0, 600)
    const farEye = new V(600, 1.6, 600)
    const tOpts = (cb: (baseId: string) => number) => ({
      qrfEnabled: true,
      counterRaidsEnabled: false,
      threatTier: 'garrison' as const,
      activeGunshipCount: 0,
      inboundGunshipCount: 0,
      getDehydratedEnemyCount: cb,
    })
    const h1Res1 = g.territory.update(0, 0.016, farPos, farEye, true, [], g.sector, () => true, tOpts(() => 3))
    const h1GateHolds = h1Res1.destroyedBaseId === null && valkB.status === 'core_destroyed'
    const h1Res2 = g.territory.update(0, 0.016, farPos, farEye, true, [], g.sector, () => true, tOpts(() => 0))
    const h1GateReleases = h1Res2.destroyedBaseId === 'valkyrie'

    const ironB = g.territory.getBase('ironworks')!
    const h1Sub1 = g.territory.onSubsystemDestroyed('ironworks', 'core', g.sector, [], 3)
    const h1SubDestroyedHolds = !h1Sub1.baseDestroyedNow && ironB.status === 'core_destroyed'
    ironB.coreDestroyed = false
    ironB.status = 'hostile'
    const h1Sub2 = g.territory.onSubsystemDestroyed('ironworks', 'core', g.sector, [], 0)
    const h1SubDestroyedReleases =
      h1Sub2.baseDestroyedNow && (ironB.status as string) === 'destroyed'

    // ---- H1c (unit): QRF `baseLost` lockout never fires while dehydrated enemies survive
    const saltB = g.territory.getBase('saltwind')!
    saltB.alerted = true
    saltB.reservesActivated = true
    saltB.guardsEliminated = 4
    saltB.qrfCooldown = 0
    saltB.qrfWavesSent = 0
    g.territory.update(0, 0.016, farPos, farEye, true, [], g.sector, () => true, tOpts((id) => (id === 'saltwind' ? 3 : 0)))
    const h1BaseLostHolds = saltB.baseLost === false
    g.territory.update(0, 0.016, farPos, farEye, true, [], g.sector, () => true, tOpts(() => 0))
    const h1BaseLostReleases = saltB.baseLost === true

    // ---- H2: skirmish links are reciprocal-only, never ghost-marker hydrated squads, dehydrate clears both
    const sqE = ow.director.spawnPatrolBetween('dustgate', 'saltwind', 'enemy', 0.5)!
    const sqF = ow.director.spawnPatrolBetween('dustgate', 'saltwind', 'friendly', 0.5)!
    const baseSk = ow.director.getActiveSkirmishes().length
    sqE.skirmishWithId = sqF.id
    sqF.skirmishWithId = sqE.id
    const h2Reciprocal = ow.director.getActiveSkirmishes().length === baseSk + 1
    sqF.skirmishWithId = null
    const h2OneWay = ow.director.getActiveSkirmishes().length === baseSk
    sqE.skirmishWithId = sqF.id
    sqF.skirmishWithId = sqE.id
    ow.director.markDehydrated(sqE.id)
    const h2MarkDehyd =
      sqE.skirmishWithId === null && sqF.skirmishWithId === null && ow.director.getActiveSkirmishes().length === baseSk
    sqE.skirmishWithId = sqF.id
    sqF.skirmishWithId = sqE.id
    sqE.hydrated = true
    const h2Hydrated = ow.director.getActiveSkirmishes().length === baseSk
    sqE.hydrated = false
    const h2Unhydrated = ow.director.getActiveSkirmishes().length === baseSk + 1

    // Exercise syncHydratedSquad wipeout -> opponent skirmish link must be cleared reciprocally
    sqE.hydrated = true
    ow.director.syncHydratedSquad(sqE.id, sqE.pos, [])
    const h2SyncWipeoutClearsOpp =
      ow.director.getSquad(sqE.id) === undefined &&
      sqF.skirmishWithId === null &&
      sqF.skirmishTimer === 0

    // Exercise WorldDirector.update() loop 2a: hydrated squad drops skirmish link reciprocally, and
    // splicing a lower-indexed opponent (`oppIdx < i`) never double-steps the surviving squad!
    const dirTestOpts = {
      patrolDensity: 'off' as const,
      syndicateAggression: 'off' as const,
      corridorEvents: 'off' as const,
      freeSandboxRepairs: false,
      redeployStyle: 'instant' as const,
      superMobility: true,
      overdriveMult: 1,
    }
    const sqHydA = ow.director.spawnPatrolBetween('dustgate', 'saltwind', 'enemy', 0.4)!
    const sqHydB = ow.director.spawnPatrolBetween('dustgate', 'saltwind', 'friendly', 0.4)!
    sqHydA.skirmishWithId = sqHydB.id
    sqHydB.skirmishWithId = sqHydA.id
    sqHydA.hydrated = true
    sqHydB.hydrated = false
    ow.director.update(0.5, farPos, true, g.territory, dirTestOpts, 0, 0, 32, 24, () => false)
    const h2UpdateHydratedClearsOpp = sqHydA.skirmishWithId === null && sqHydB.skirmishWithId === null

    const sqLow = ow.director.spawnPatrolBetween('dustgate', 'valkyrie', 'enemy', 0.25, ['rifleman'])!
    const sqHigh = ow.director.spawnPatrolBetween('dustgate', 'valkyrie', 'friendly', 0.25, [
      'rifleman',
      'heavy',
      'medic',
    ])!
    // Place both at an isolated coordinate away from seeded patrols & waypoints so step 2b cannot
    // re-link sqHigh AND a double-step would immediately move sqHigh along its route!
    sqLow.pos.set(-540, 0, -540)
    sqHigh.pos.set(-540, 0, -540)
    sqLow.skirmishWithId = sqHigh.id
    sqHigh.skirmishWithId = sqLow.id
    sqLow.skirmishTimer = 0
    sqHigh.skirmishTimer = 6.1
    const preHighX = sqHigh.pos.x
    const preHighZ = sqHigh.pos.z
    const origRandom = Math.random
    let h2UpdateOppSpliceNoDoubleStep = false
    try {
      Math.random = () => 0.1 // < 0.52 -> sqHigh eliminates sqLow's last member (`oppIdx < i`)
      ow.director.update(0.5, farPos, true, g.territory, dirTestOpts, 0, 0, 32, 24, () => false)
      h2UpdateOppSpliceNoDoubleStep =
        ow.director.getSquad(sqLow.id) === undefined &&
        sqHigh.skirmishWithId === null &&
        Math.hypot(sqHigh.pos.x - preHighX, sqHigh.pos.z - preHighZ) < 1e-6
    } finally {
      Math.random = origRandom
    }

    // ---- H3: a max-radius crater stamped across a chunk seam is fully cleared by its base zone
    ow.terrain.stampCrater(-310, 27, 26, 2.2, 'he')
    const h3Stamped = ow.terrain.exportCraters().some((c) => c.x === -310 && c.z === 27 && c.radius === 26)
    ow.terrain.clearCratersInZone(-310, 85, 46)
    const h3Cleared = !ow.terrain.exportCraters().some((c) => c.x === -310 && c.z === 27)

    // ---- H4: vaporized/shattered reinforcement bots are pruned; the HUD lastHit target is deferred 4.6s
    const enemyBots = g.bots.filter((b) => b.team === 'enemy' && b.anatomy.alive)
    const h4TargetCount = enemyBots.length
    const t1 = enemyBots[0]
    t1.isReinforcement = true
    const t1Pos = t1.body.translation()
    gPriv.vaporizeBot(t1, new V(t1Pos.x, t1Pos.y, t1Pos.z), false)
    g.tick()
    const h4VaporPruned = g.bots.indexOf(t1) === -1
    const t2 = enemyBots[1] ?? null
    let h4Deferred = false
    let h4QrfPreservesLastHit = false
    let h4ShatterPruned = false
    if (t2) {
      t2.isReinforcement = true
      const t2Pos = t2.body.translation()
      const t2V = new V(t2Pos.x, t2Pos.y, t2Pos.z)
      gPriv.freezeBotSolid(t2, 'vitals', t2V, new V(0, 0, -1))
      gPriv.shatterFrozenTarget(t2, t2V, new V(0, 0, -1), true)
      g.tick()
      // shatterFrozenTarget(fromPlayer) records a hit report -> lastHit holds t2 -> prune deferred
      h4Deferred = g.bots.indexOf(t2) !== -1
      // Calling QRF inside the 4.6s HUD window must also honor the lastHit barrier (not wipe it!)
      g.callEnemyQrf({ lz: new V(55, 7.5, -430) })
      h4QrfPreservesLastHit = g.bots.indexOf(t2) !== -1 && g.lastHit?.bot === t2
      g.reinforcements.clear()
      g.time += 5
      g.tick()
      h4ShatterPruned = g.bots.indexOf(t2) === -1
    }

    // ---- H5: JDAM base cratering reclaims Sector 06 `externalGround` CSG CarveRecord slots while
    // preserving real TerrainChunkManager craters & spawning zero duplicate CSG ground patches!
    teleport(0, 225)
    run(5)
    const carvesBefore = g.destruction.getUsageCounts().carves
    gPriv.applyStructuralDestruction(new V(0, 1.3, 150), 4.5, 'he')
    const h5CarvesCreated = g.destruction.getUsageCounts().carves
    const h5TerrainCraterBefore = ow.terrain
      .exportCraters()
      .some((c) => Math.hypot(c.x - 0, c.z - 150) < 1.0)
    gPriv.pendingCraterBaseId = 'dustgate'
    gPriv.executeBaseCratering('jdam')
    const h5CarvesAfter = g.destruction.getUsageCounts().carves
    const h5CarvesReclaimed = h5CarvesAfter <= carvesBefore
    const h5TerrainCraterSurvives = ow.terrain
      .exportCraters()
      .some((c) => Math.hypot(c.x - 0, c.z - 150) < 1.0)
    const h5NoUnifiedGroundPatch =
      (g.destruction as unknown as { craterPatches: unknown[] }).craterPatches.length === 0
    teleport(55, -445)
    run(5)

    // ---- H6: dehydrated base subsystems disable colliders; reset() honors streaming; Sector 06 has 0 turrets; bonus flag resets
    const sh = g.sector.stronghold!
    const s0 = sh.subsystems.find((s) => s.baseId && s.baseId !== 'fob_home' && s.colliders.length > 0)
    let h6LockCleared = sh.turrets.length === 0
    let h6CollidersOff = false
    let h6ResetKeepsStreamed = false
    if (s0) {
      sh.setBaseStreamedEnabled(s0.baseId!, true, true)
      sh.setBaseStreamedEnabled(s0.baseId!, false, true)
      h6CollidersOff = !s0.streamedActive && s0.colliders.every((c) => !c.isEnabled())
      sh.reset()
      // reset() must NOT force-enable colliders of a dehydrated base (pre-fix leak!)
      h6ResetKeepsStreamed = s0.colliders.every((c) => !c.isEnabled())
    }
    sh.turretHardenedBonus = true
    sh.reset()
    const h6BonusReset = (sh.turretHardenedBonus as boolean) === false

    // ---- H7: streamed-out props stay hidden & sleep-synced, even through visual sync & leak ticks
    const farProps = g.props.filter((p) => !p.destroyed && p.streamDisabled)
    const h7FarHidden =
      farProps.length > 0 && farProps.every((p) => !p.model.visible && p.sleepSynced && !p.body.isEnabled())
    gPriv.syncPropStageVisuals(farProps[0])
    const h7StageSync = !farProps[0].model.visible && farProps[0].sleepSynced === true
    const farBarrel = farProps.find((p) => p.isBarrel)
    let h7IgnitedHeld = false
    let h7BlastSkipsStreamDisabled = false
    if (farBarrel) {
      farBarrel.ignitedFuse = 0.05
      gPriv.updatePropsAndLeaks(0.2)
      h7IgnitedHeld = !farBarrel.destroyed && Math.abs(farBarrel.ignitedFuse - 0.05) < 1e-6
      farBarrel.ignitedFuse = 0
      // Tactical blasts occurring near streamed-out props (220m–350m gap) must not detonate/ignite them!
      const fbTr = farBarrel.body.translation()
      gPriv.detonateHeGrenade(new V(fbTr.x, fbTr.y, fbTr.z), 4.5, false)
      h7BlastSkipsStreamDisabled =
        !farBarrel.destroyed && farBarrel.ignitedFuse === 0 && !farBarrel.body.isEnabled()
    }

    // ---- H8: decal index excludes terrain chunks & HLOD proxies; probeVisualRay occludes behind terrain
    // without punching through Sector 06 scatter boulders!
    const hlodSet = new Set<object>()
    for (const b of ow.bases) b.hlodRoot.traverse((o) => hlodSet.add(o))
    for (const p of ow.pois) p.hlodRoot.traverse((o) => hlodSet.add(o))
    const decalArr = gPriv.staticDecalMeshes.concat(gPriv.staticAnimatedMeshes)
    const h8NoTerrainEntries = decalArr.filter((e) => e.mesh.userData.isTerrainChunk === true).length === 0
    const h8NoHlodEntries = decalArr.filter((e) => hlodSet.has(e.mesh)).length === 0
    const h8IndexNonEmpty = decalArr.length > 0
    teleport(-55, 290)
    run(3)
    const duneY = sampleTerrainHeight(-55, 290)
    const prHit = gPriv.probeVisualRay(new V(-55, duneY + 25, 290), new V(0, -1, 0), 60, false)
    const h8TerrainHit = !!prHit && Math.abs(prHit.point.y - duneY) < 0.35

    // Discriminating Step 1c check: place an active prop directly underneath the dune, confirm it IS
    // hittable from below the dune, then confirm a ray from above hits live terrain instead of tunneling —
    // BOTH on uncratered dunes AND on a solid HE crater rim whose coords overlap an `externalGround` CarveRecord!
    let h8PropHittableUnder = false
    let h8TerrainOccludesProp = false
    let h8CraterRimOccludesProp = false
    let h8CraterRimFallbackHits = false
    const testProp = g.props.find((p) => !p.destroyed)
    if (testProp) {
      const savedTr = testProp.body.translation()
      const savedPos = new V(savedTr.x, savedTr.y, savedTr.z)
      const savedStreamDisabled = testProp.streamDisabled
      const savedVisible = testProp.model.visible
      const savedSleep = testProp.sleepSynced
      const savedEnabled = testProp.body.isEnabled()
      testProp.streamDisabled = false
      testProp.sleepSynced = false
      testProp.body.setEnabled(true)
      testProp.body.setTranslation(new V(-55, duneY - 2.6, 290), true)
      testProp.model.position.set(-55, duneY - 2.6, 290)
      testProp.model.visible = true
      testProp.model.updateWorldMatrix(true, true)
      const subHit = gPriv.probeVisualRay(new V(-55, duneY - 0.6, 290), new V(0, -1, 0), 10, true)
      h8PropHittableUnder = !!subHit && subHit.dynamicParent === testProp.model
      const occHit = gPriv.probeVisualRay(new V(-55, duneY + 12, 290), new V(0, -1, 0), 30, true)
      h8TerrainOccludesProp =
        !!occHit &&
        Math.abs(occHit.point.y - duneY) < 0.35 &&
        occHit.dynamicParent === undefined &&
        occHit.isVisual === false

      // Stamp an HE crater + `externalGround` CarveRecord at (-55, 290); verify solid crater rim/edge
      // is never rejected by `isPointCarved` in Step 1c OR the `probeStaticRay` fallback!
      gPriv.applyStructuralDestruction(new V(-55, duneY + 0.3, 290), 4.5, 'he')
      const rimX = -55 + 4.4
      const rimZ = 290
      const rimY = ow.terrain.sampleHeightWithCraters(rimX, rimZ)
      testProp.body.setTranslation(new V(rimX, rimY - 2.6, rimZ), true)
      testProp.model.position.set(rimX, rimY - 2.6, rimZ)
      testProp.model.updateWorldMatrix(true, true)
      const occRimHit = gPriv.probeVisualRay(new V(rimX, rimY + 12, rimZ), new V(0, -1, 0), 30, true)
      h8CraterRimOccludesProp =
        !!occRimHit &&
        Math.abs(occRimHit.point.y - rimY) < 0.45 &&
        occRimHit.dynamicParent === undefined &&
        occRimHit.isVisual === false
      const fbRimHit = gPriv.probeVisualRay(new V(rimX, rimY + 12, rimZ), new V(0, -1, 0), 30, false)
      h8CraterRimFallbackHits = !!fbRimHit && Math.abs(fbRimHit.point.y - rimY) < 0.45

      testProp.body.setTranslation(savedPos, false)
      testProp.model.position.copy(savedPos)
      testProp.model.visible = savedVisible
      testProp.streamDisabled = savedStreamDisabled
      testProp.sleepSynced = savedSleep
      testProp.body.setEnabled(savedEnabled)
      testProp.model.updateWorldMatrix(true, true)
    }

    // Scatter boulder non-punch-through check: rays hitting an InstancedMesh cover boulder must land on
    // the boulder collider above terrain rather than punching through to the heightfield behind it!
    let h8BoulderNotPunchedThrough = false
    const scatterPriv = ow.scatter as unknown as {
      chunks: Array<{
        mountedPhysics: boolean
        boulders: Array<{ x: number; y: number; z: number; ry: number }>
      }>
    }
    const mountedBoulder = scatterPriv.chunks
      .filter((ch) => ch.mountedPhysics)
      .flatMap((ch) => ch.boulders)
      .find((b) => b.ry >= 0.8)
    if (mountedBoulder) {
      const bGroundY = sampleTerrainHeight(mountedBoulder.x, mountedBoulder.z)
      const bHit = gPriv.probeVisualRay(
        new V(mountedBoulder.x, bGroundY + 14, mountedBoulder.z),
        new V(0, -1, 0),
        30,
        false,
      )
      h8BoulderNotPunchedThrough = !!bHit && bHit.point.y > bGroundY + 0.35
    }

    // H6 dispose check runs LAST: dispose() removes every stronghold collider from the Rapier
    // world, so no further tick may touch those (now dangling) handles.
    const shPriv = sh as unknown as { _inRangeCands: unknown[] }
    shPriv._inRangeCands.push({ c: null, d: 0, idx: 0 })
    sh.dispose()
    const h6DisposeCleared = shPriv._inRangeCands.length === 0

    return {
      h1E2eNotResolved,
      h1DehydrateMixedTeamSafe,
      h1GateHolds,
      h1GateReleases,
      h1SubDestroyedHolds,
      h1SubDestroyedReleases,
      h1BaseLostHolds,
      h1BaseLostReleases,
      h2Reciprocal,
      h2OneWay,
      h2MarkDehyd,
      h2Hydrated,
      h2Unhydrated,
      h2SyncWipeoutClearsOpp,
      h2UpdateHydratedClearsOpp,
      h2UpdateOppSpliceNoDoubleStep,
      h3Stamped,
      h3Cleared,
      h4TargetCount,
      h4VaporPruned,
      h4Deferred,
      h4QrfPreservesLastHit,
      h4ShatterPruned,
      h5CarvesCreated,
      h5CarvesAfter,
      h5CarvesReclaimed,
      h5TerrainCraterBefore,
      h5TerrainCraterSurvives,
      h5NoUnifiedGroundPatch,
      h6LockCleared,
      h6CollidersOff,
      h6ResetKeepsStreamed,
      h6BonusReset,
      h6DisposeCleared,
      h7FarHidden,
      h7StageSync,
      h7IgnitedHeld,
      h7BlastSkipsStreamDisabled,
      h8NoTerrainEntries,
      h8NoHlodEntries,
      h8IndexNonEmpty,
      h8TerrainHit,
      h8PropHittableUnder,
      h8TerrainOccludesProp,
      h8CraterRimOccludesProp,
      h8CraterRimFallbackHits,
      h8BoulderNotPunchedThrough,
    }
  })

  // H1: dehydrated Sector 06 garrisons block neutralization, subsystem finalize & QRF lockout; mixed teams stay pure
  expect(res.h1E2eNotResolved).toBe(true)
  expect(res.h1DehydrateMixedTeamSafe).toBe(true)
  expect(res.h1GateHolds).toBe(true)
  expect(res.h1GateReleases).toBe(true)
  expect(res.h1SubDestroyedHolds).toBe(true)
  expect(res.h1SubDestroyedReleases).toBe(true)
  expect(res.h1BaseLostHolds).toBe(true)
  expect(res.h1BaseLostReleases).toBe(true)

  // H2: skirmish markers & WorldDirector.update/syncHydratedSquad preserve reciprocal links without double-stepping
  expect(res.h2Reciprocal).toBe(true)
  expect(res.h2OneWay).toBe(true)
  expect(res.h2MarkDehyd).toBe(true)
  expect(res.h2Hydrated).toBe(true)
  expect(res.h2Unhydrated).toBe(true)
  expect(res.h2SyncWipeoutClearsOpp).toBe(true)
  expect(res.h2UpdateHydratedClearsOpp).toBe(true)
  expect(res.h2UpdateOppSpliceNoDoubleStep).toBe(true)

  // H3: chunk-seam half-crater copies are never sheared or resurrected
  expect(res.h3Stamped).toBe(true)
  expect(res.h3Cleared).toBe(true)

  // H4: reinforcement bots are pruned promptly; the active HUD lastHit target is deferred across tick & QRF
  expect(res.h4TargetCount).toBeGreaterThan(1)
  expect(res.h4VaporPruned).toBe(true)
  expect(res.h4Deferred).toBe(true)
  expect(res.h4QrfPreservesLastHit).toBe(true)
  expect(res.h4ShatterPruned).toBe(true)

  // H5: JDAM cratering reclaims Sector 06 externalGround CarveRecords while preserving terrain craters
  expect(res.h5CarvesCreated).toBeGreaterThan(0)
  expect(res.h5CarvesAfter).toBeLessThan(res.h5CarvesCreated)
  expect(res.h5CarvesReclaimed).toBe(true)
  expect(res.h5TerrainCraterBefore).toBe(true)
  expect(res.h5TerrainCraterSurvives).toBe(true)
  expect(res.h5NoUnifiedGroundPatch).toBe(true)

  // H6: dehydrated turret locks reset, reset() honors streaming, dispose clears scratch state
  expect(res.h6LockCleared).toBe(true)
  expect(res.h6CollidersOff).toBe(true)
  expect(res.h6ResetKeepsStreamed).toBe(true)
  expect(res.h6BonusReset).toBe(true)
  expect(res.h6DisposeCleared).toBe(true)

  // H7: streamed-out props never reappear through visual sync, detonate on leak ticks, or react to distant blasts
  expect(res.h7FarHidden).toBe(true)
  expect(res.h7StageSync).toBe(true)
  expect(res.h7IgnitedHeld).toBe(true)
  expect(res.h7BlastSkipsStreamDisabled).toBe(true)

  // H8: decal index drops terrain/HLOD weight, terrain & crater rims occlude behind-dune props, boulders stay solid
  expect(res.h8NoTerrainEntries).toBe(true)
  expect(res.h8NoHlodEntries).toBe(true)
  expect(res.h8IndexNonEmpty).toBe(true)
  expect(res.h8TerrainHit).toBe(true)
  expect(res.h8PropHittableUnder).toBe(true)
  expect(res.h8TerrainOccludesProp).toBe(true)
  expect(res.h8CraterRimOccludesProp).toBe(true)
  expect(res.h8CraterRimFallbackHits).toBe(true)
  expect(res.h8BoulderNotPunchedThrough).toBe(true)
})

test('recent hardening invariants: clearBattlefieldCraters collider/nav resync across Sectors 03-06, save reconciliation, scatter wakeUp=false & terrainField parity + topo cache', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const tfUrl = '/src/world/terrainField.ts'
    const saveUrl = '/src/world/worldSave.ts'
    const { createSandbox, V, R }: typeof import('./harness') = await import(harnessUrl)
    const {
      OPEN_WORLD_BASE_BLUEPRINTS,
      OPEN_WORLD_ROADS,
      bakeOpenWorldTopoCanvas,
      sampleRoadProximity,
      sampleTerrainHeight,
      sampleTerrainMaterialWeights,
      sampleTerrainSurface,
    }: typeof import('../src/world/terrainField') = await import(tfUrl)
    const { OPEN_WORLD_SAVE_VERSION, validateOpenWorldSave }: typeof import('../src/world/worldSave') =
      await import(saveUrl)

    const g = await createSandbox()
    g.setSeed(7106)
    g.settings.god = true
    const gPriv = g as unknown as {
      destruction: { boxes: Array<{ isBase?: boolean; isFloor?: boolean; craterRemoved?: boolean; streamDisabled?: boolean; collider?: { handle: number; isEnabled(): boolean } }> }
      destructibles: {
        root: { visible: boolean }
        barriers: Array<{ baseWorldX: number; baseWorldZ: number; vaporized: boolean; collider: { isEnabled(): boolean } }>
        glassPanes: Array<{ collider: { isEnabled(): boolean } }>
        fixtures: Array<{ intactMesh: { visible: boolean }; collider: { isEnabled(): boolean } }>
        hasActiveSeeThroughGlass(): boolean
      }
      lastHit: unknown
    }

    // ---- H2a: Sector 05 (Frontier) uncratered clearBattlefieldCraters keeps hostile resupplyColliders disabled
    g.setMode('frontier')
    const s05DisabledBefore = gPriv.destruction.boxes.filter((b) => b.collider && !b.collider.isEnabled()).length
    g.clearBattlefieldCraters()
    const s05DisabledAfter = gPriv.destruction.boxes.filter((b) => b.collider && !b.collider.isEnabled()).length
    const h2FrontierResupplyStayDisabled = s05DisabledBefore >= 4 && s05DisabledAfter === s05DisabledBefore

    // ---- H2b: Sector 05 cratered (Citadel Nova + Outpost JDAM) clearBattlefieldCraters keeps walls, Nova floor,
    // Citadel glass/fixtures & cratered interior barriers disabled while preserving Outpost JDAM floor
    g.sector.craterBaseAt?.('citadel', 'nova')
    g.sector.craterBaseAt?.('outpost', 'jdam')
    const h2FrontierBothCratered =
      g.sector.isBaseCrateredAt?.('citadel') === true && g.sector.isBaseCrateredAt?.('outpost') === true
    const s05CrateredDisabledBefore = gPriv.destruction.boxes.filter((b) => b.collider && !b.collider.isEnabled()).length
    g.clearBattlefieldCraters()
    const s05CrateredDisabledAfter = gPriv.destruction.boxes.filter((b) => b.collider && !b.collider.isEnabled()).length
    const h2FrontierCrateredCollidersPreserved =
      h2FrontierBothCratered &&
      s05CrateredDisabledBefore > s05DisabledBefore &&
      s05CrateredDisabledAfter === s05CrateredDisabledBefore
    const outpostFloorBox = gPriv.destruction.boxes.find(
      (b) =>
        b.isBase &&
        b.isFloor &&
        Math.abs((b as unknown as { x: number }).x - 0) < 0.5 &&
        Math.abs((b as unknown as { z: number }).z - 72) < 0.5,
    )
    const citadelFloorBox = gPriv.destruction.boxes.find(
      (b) =>
        b.isBase &&
        b.isFloor &&
        Math.abs((b as unknown as { x: number }).x - 0) < 0.5 &&
        Math.abs((b as unknown as { z: number }).z - -112) < 0.5,
    )
    const h2FrontierFloorParity =
      !!outpostFloorBox?.collider?.isEnabled() && !!citadelFloorBox?.collider && !citadelFloorBox.collider.isEnabled()
    const h2FrontierCitadelGlassOff = !gPriv.destructibles.hasActiveSeeThroughGlass()
    const h2FrontierCitadelFixturesOff = gPriv.destructibles.fixtures.every(
      (f) => !f.intactMesh.visible && !f.collider.isEnabled(),
    )
    const citadelZone = g.sector.airstrikeZones!.find((z) => z.id === 'citadel')!
    const outpostZone = g.sector.airstrikeZones!.find((z) => z.id === 'outpost')!
    const outpostBarriers = gPriv.destructibles.barriers.filter(
      (seg) => Math.hypot(seg.baseWorldX - outpostZone.center.x, seg.baseWorldZ - outpostZone.center.z) <= outpostZone.radius,
    )
    const citadelBarriers = gPriv.destructibles.barriers.filter(
      (seg) => Math.hypot(seg.baseWorldX - citadelZone.center.x, seg.baseWorldZ - citadelZone.center.z) <= 29,
    )
    const h2FrontierInteriorBarriersOff =
      outpostBarriers.length > 0 &&
      citadelBarriers.length > 0 &&
      outpostBarriers.every((seg) => seg.vaporized && !seg.collider.isEnabled()) &&
      citadelBarriers.every((seg) => seg.vaporized && !seg.collider.isEnabled())
    const h2FrontierCitadelCraterRemoved =
      gPriv.destruction.boxes.some(
        (b) =>
          b.isBase &&
          !b.isFloor &&
          Math.hypot(
            (b as unknown as { x: number }).x - citadelZone.center.x,
            (b as unknown as { z: number }).z - citadelZone.center.z,
          ) <= citadelZone.radius &&
          b.craterRemoved === true,
      ) &&
      gPriv.destruction.boxes.some(
        (b) =>
          b.isBase &&
          !b.isFloor &&
          Math.hypot(
            (b as unknown as { x: number }).x - outpostZone.center.x,
            (b as unknown as { z: number }).z - outpostZone.center.z,
          ) <= outpostZone.radius &&
          b.craterRemoved === true,
      )

    // ---- H2c: Sector 03 (Air Strike Nova) & Sector 04 (Stronghold JDAM) clearBattlefieldCraters
    g.setMode('airstrike')
    g.sector.craterBase?.('nova')
    const s03DisabledBefore = gPriv.destruction.boxes.filter((b) => b.collider && !b.collider.isEnabled()).length
    g.clearBattlefieldCraters()
    const s03DisabledAfter = gPriv.destruction.boxes.filter((b) => b.collider && !b.collider.isEnabled()).length
    const h2VaultNovaPreserved =
      s03DisabledBefore > 0 &&
      s03DisabledAfter === s03DisabledBefore &&
      !gPriv.destructibles.root.visible &&
      gPriv.destructibles.barriers.every((b) => !b.collider.isEnabled()) &&
      gPriv.destructibles.glassPanes.every((p) => !p.collider.isEnabled()) &&
      gPriv.destructibles.fixtures.every((f) => !f.collider.isEnabled()) &&
      gPriv.destruction.boxes.filter((b) => b.isBase && !b.isFloor).every((b) => b.craterRemoved === true)

    g.setMode('stronghold')
    g.sector.craterBase?.('jdam')
    const s04DisabledBefore = gPriv.destruction.boxes.filter((b) => b.collider && !b.collider.isEnabled()).length
    g.clearBattlefieldCraters()
    const s04DisabledAfter = gPriv.destruction.boxes.filter((b) => b.collider && !b.collider.isEnabled()).length
    const h2StrongholdJdamPreserved =
      s04DisabledBefore > 0 &&
      s04DisabledAfter === s04DisabledBefore &&
      !gPriv.destructibles.root.visible &&
      gPriv.destructibles.barriers.every((b) => !b.collider.isEnabled()) &&
      gPriv.destruction.boxes.filter((b) => b.isBase && !b.isFloor).every((b) => b.craterRemoved === true)

    // ---- H2d: Sector 06 craterRemoved synced across clearBattlefieldCraters & restoreBaseAt
    g.setMode('openworld')
    const ow = g.sector.openWorld!
    const dustCell = ow.streamer.getBase('dustgate')!
    const overlordCell = ow.streamer.getBase('overlord')!
    ow.updateStreaming(dustCell.center, undefined, undefined, true)
    ow.streamer.craterBaseAt('dustgate', 'nova')
    g.clearBattlefieldCraters()
    const dustBoxes = gPriv.destruction.boxes.filter(
      (b) => b.collider && dustCell.intactColliderHandles.has(b.collider.handle),
    )
    const overlordBoxes = gPriv.destruction.boxes.filter(
      (b) => b.collider && overlordCell.intactColliderHandles.has(b.collider.handle),
    )
    const h2OwCraterRemovedSynced =
      dustBoxes.length > 0 &&
      dustBoxes.every((b) => b.craterRemoved === true && b.streamDisabled === true && !b.collider!.isEnabled()) &&
      overlordBoxes.length > 0 &&
      overlordBoxes.every((b) => b.craterRemoved === false && b.streamDisabled === true)
    ow.streamer.restoreBaseAt('dustgate', 'friendly')
    const h2OwRestoreClearsCraterRemoved = dustBoxes.every(
      (b) => b.craterRemoved === false && b.streamDisabled === false && b.collider!.isEnabled(),
    )

    // ---- H4: validateOpenWorldSave cross-field reconciliation, dedup, patrol cap & loadOpenWorld(explicitData)
    const badRaw = {
      schemaVersion: OPEN_WORLD_SAVE_VERSION,
      savedAt: Date.now(),
      player: { x: 0, y: 2, z: 420, yaw: 0, archetype: 'vanguard' },
      warSupplies: 300,
      elapsedSec: 50,
      kills: 5,
      raidsRepelled: 1,
      basesRepaired: 0,
      bases: [
        // Contradictory: cratered=true with status='captured', ownership='friendly', craterStyle='none'
        {
          id: 'dustgate',
          status: 'captured',
          ownership: 'friendly',
          cratered: true,
          craterStyle: 'none',
          coreDestroyed: false,
          reservesActivated: false,
          subHp: {},
          turretHp: {},
        },
        // Duplicate base ID that must be dropped (first wins)
        {
          id: 'dustgate',
          status: 'captured',
          ownership: 'friendly',
          cratered: false,
          craterStyle: 'none',
          coreDestroyed: false,
          reservesActivated: false,
          subHp: {},
          turretHp: {},
        },
        // Legitimate non-cratered core-destroyed base (must NOT be coerced to cratered!)
        {
          id: 'saltwind',
          status: 'destroyed',
          ownership: 'hostile',
          cratered: false,
          craterStyle: 'jdam',
          coreDestroyed: false,
          reservesActivated: false,
          subHp: {},
          turretHp: {},
        },
        // Contradictory core_destroyed with ownership='friendly'
        {
          id: 'ironworks',
          status: 'core_destroyed',
          ownership: 'friendly',
          cratered: false,
          craterStyle: 'none',
          coreDestroyed: false,
          reservesActivated: false,
          subHp: {},
          turretHp: {},
        },
      ],
      pois: [
        { id: 'poi_rb_south', cleared: true, salvaged: true, respawnTimer: 20 },
        { id: 'poi_rb_south', cleared: false, salvaged: false, respawnTimer: 0 },
      ],
      patrols: Array.from({ length: 60 }, (_, i) => ({
        id: `p_${i}`,
        team: 'enemy',
        x: 0,
        z: 100,
        members: ['rifleman'],
      })),
      craters: [],
      options: {},
    }
    const validated = validateOpenWorldSave(badRaw)!
    const vDust = validated.bases.find((b) => b.id === 'dustgate')!
    const vSalt = validated.bases.find((b) => b.id === 'saltwind')!
    const vIron = validated.bases.find((b) => b.id === 'ironworks')!
    const h4ValidatedCleanly =
      validated.bases.length === 3 &&
      vDust.cratered === true &&
      vDust.status === 'destroyed' &&
      vDust.ownership === 'destroyed' &&
      vDust.coreDestroyed === true &&
      vDust.craterStyle === 'jdam' &&
      vSalt.cratered === false &&
      vSalt.status === 'destroyed' &&
      vSalt.ownership === 'destroyed' &&
      vSalt.coreDestroyed === true &&
      vSalt.craterStyle === 'none' &&
      vIron.cratered === false &&
      vIron.status === 'core_destroyed' &&
      vIron.ownership === 'hostile' &&
      vIron.coreDestroyed === true &&
      validated.pois.length === 1 &&
      validated.pois[0].cleared === true &&
      validated.patrols.length === 32

    const h4RejectsInvalidExplicit = !g.loadOpenWorld({
      ...badRaw,
      schemaVersion: 999,
    } as unknown as Parameters<typeof g.loadOpenWorld>[0])
    gPriv.lastHit = { bot: {} }
    const h4LoadsValidatedExplicit = g.loadOpenWorld(
      badRaw as unknown as Parameters<typeof g.loadOpenWorld>[0],
    )
    const tbDust = g.territory.getBase('dustgate')!
    const tbSalt = g.territory.getBase('saltwind')!
    const h4ExplicitReconciled =
      h4LoadsValidatedExplicit &&
      gPriv.lastHit === undefined &&
      tbDust.cratered === true &&
      tbDust.status === 'destroyed' &&
      tbDust.ownership === 'destroyed' &&
      ow.streamer.getBase('dustgate')!.cratered === true &&
      tbSalt.cratered === false &&
      tbSalt.status === 'destroyed' &&
      ow.streamer.getBase('saltwind')!.cratered === false

    // ---- H6: ScatterChunkManager.unmountPhysics() passes wakeUp=false (sleeping bodies stay asleep)
    const scatterPriv = ow.scatter as unknown as {
      chunks: Array<{
        cx: number
        cz: number
        mountedPhysics: boolean
        boulders: Array<{ x: number; y: number; z: number; rx: number; ry: number; rz: number }>
      }>
    }
    ow.updateStreaming(new V(0, sampleTerrainHeight(0, 260), 260), undefined, undefined, true)
    const targetChunk = scatterPriv.chunks.find((ch) => ch.mountedPhysics && ch.boulders.length > 0)!
    const boulder = targetChunk.boulders[0]
    const sleeperBody = g.world.createRigidBody(
      R.RigidBodyDesc.dynamic().setTranslation(boulder.x, boulder.y + boulder.ry * 0.68 + 0.35, boulder.z),
    )
    const sleeperCol = g.world.createCollider(R.ColliderDesc.cuboid(0.35, 0.35, 0.35), sleeperBody)
    for (let i = 0; i < 4; i++) g.world.step()
    sleeperBody.sleep()
    const wasSleepingBefore = sleeperBody.isSleeping()
    // Move far enough (>235m) to evict targetChunk's physics while keeping sleeperBody intact
    const farX = targetChunk.cx > 0 ? -420 : 420
    const farZ = targetChunk.cz > 0 ? -420 : 420
    ow.scatter.update(new V(farX, 0, farZ), true)
    const h6Unmounted = !targetChunk.mountedPhysics
    const h6StayedAsleep = wasSleepingBefore && sleeperBody.isSleeping()
    g.world.removeCollider(sleeperCol, false)
    g.world.removeRigidBody(sleeperBody)

    // ---- H9: terrainField spatial buckets & topoCanvas cache invariants
    const topoA = bakeOpenWorldTopoCanvas(512)
    const topoB = bakeOpenWorldTopoCanvas(512)
    const h9TopoCached = topoA === topoB && topoA.width === 512 && topoA.height === 512
    const uncacheableA = bakeOpenWorldTopoCanvas(1)
    const uncacheableB = bakeOpenWorldTopoCanvas(1)
    const h9TopoGuardUncacheable = uncacheableA !== uncacheableB
    const h9EdgeSafe =
      Number.isFinite(sampleTerrainHeight(-640, -640)) &&
      Number.isFinite(sampleTerrainHeight(641, 641)) &&
      Number.isNaN(sampleTerrainHeight(NaN, 0)) &&
      sampleRoadProximity(641, 641).dist === 1e9 &&
      sampleRoadProximity(NaN, 0).dist === 1e9 &&
      OPEN_WORLD_BASE_BLUEPRINTS.every(
        (b) =>
          sampleTerrainHeight(b.x, b.z) === b.padY &&
          sampleTerrainSurface(b.x, b.z) === 'concrete' &&
          Number.isFinite(sampleTerrainMaterialWeights(b.x, b.z).a),
      ) &&
      OPEN_WORLD_ROADS.every((r) => sampleRoadProximity((r.ax + r.bx) * 0.5, (r.az + r.bz) * 0.5).roadMask > 0.9)

    return {
      h2FrontierResupplyStayDisabled,
      h2FrontierCrateredCollidersPreserved,
      h2FrontierFloorParity,
      h2FrontierCitadelGlassOff,
      h2FrontierCitadelFixturesOff,
      h2FrontierInteriorBarriersOff,
      h2FrontierCitadelCraterRemoved,
      h2VaultNovaPreserved,
      h2StrongholdJdamPreserved,
      h2OwCraterRemovedSynced,
      h2OwRestoreClearsCraterRemoved,
      h4ValidatedCleanly,
      h4RejectsInvalidExplicit,
      h4ExplicitReconciled,
      h6Unmounted,
      h6StayedAsleep,
      h9TopoCached,
      h9TopoGuardUncacheable,
      h9EdgeSafe,
    }
  })

  expect(res.h2FrontierResupplyStayDisabled).toBe(true)
  expect(res.h2FrontierCrateredCollidersPreserved).toBe(true)
  expect(res.h2FrontierFloorParity).toBe(true)
  expect(res.h2FrontierCitadelGlassOff).toBe(true)
  expect(res.h2FrontierCitadelFixturesOff).toBe(true)
  expect(res.h2FrontierInteriorBarriersOff).toBe(true)
  expect(res.h2FrontierCitadelCraterRemoved).toBe(true)
  expect(res.h2VaultNovaPreserved).toBe(true)
  expect(res.h2StrongholdJdamPreserved).toBe(true)
  expect(res.h2OwCraterRemovedSynced).toBe(true)
  expect(res.h2OwRestoreClearsCraterRemoved).toBe(true)
  expect(res.h4ValidatedCleanly).toBe(true)
  expect(res.h4RejectsInvalidExplicit).toBe(true)
  expect(res.h4ExplicitReconciled).toBe(true)
  expect(res.h6Unmounted).toBe(true)
  expect(res.h6StayedAsleep).toBe(true)
  expect(res.h9TopoCached).toBe(true)
  expect(res.h9TopoGuardUncacheable).toBe(true)
  expect(res.h9EdgeSafe).toBe(true)
})

test('Omnimatter Harvesters, VX-Skiff Hover-Speeder, 3D Orbital Drop-Pod Hot-Drop & Clone Respawn', async ({ page }) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const tfUrl = '/src/world/terrainField.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { OPEN_WORLD_BASE_BLUEPRINTS }: typeof import('../src/world/terrainField') = await import(tfUrl)

    const g = await createSandbox()
    g.setSeed(9607)
    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }

    // 1. Sectors 01-05 invariance: VX-Skiff summon is strictly gated to Sector 06!
    const speederBlockedInSandbox = !g.toggleSpeeder() && !g.speeder.isActive

    // 2. Mount Sector 06 & verify Omnimatter Harvesters across all 9 installations!
    g.setMode('openworld')
    g.settings.god = true
    g.settings.hostile = false
    run(4)
    const ow = g.sector.openWorld!
    const sh = g.sector.stronghold!

    const allHarvesters = sh.subsystems.filter((s) => s.kind === 'harvester')
    const homeHarv = sh.getBaseSubsystem('fob_home', 'harvester')
    const dustHarv = sh.getBaseSubsystem('dustgate', 'harvester')
    const initFriendlyOmRate = sh.getFriendlyHarvesterRate() // Home FOB (+4/m)

    // Destroy hostile Dustgate Harvester -> awards OM salvage & starts subterranean Seed-Core self-reconstitution!
    g.player.setTranslation(new V(0, 2, 150), true)
    ow.updateStreaming(new V(0, 2, 150), undefined, undefined, true)
    run(2)
    const omBeforeBreach = g.territory.warSupplies
    const breachHit = sh.damageSubsystem(dustHarv!, 999, g.fx)
    if (breachHit) (g as unknown as { handleSubsystemHit: (r: typeof breachHit) => void }).handleSubsystemHit(breachHit)
    const omAfterBreach = g.territory.warSupplies
    const dustHarvDestroyed = dustHarv!.state === 'destroyed' && !dustHarv!.selfRepairBlocked

    // Capture Dustgate intact while its Harvester Seed Core is still reconstituting -> completes back as friendly cyan!
    g.sector.setBaseOwnershipAt!('dustgate', 'friendly')
    const rateWhileDustOffline = sh.getFriendlyHarvesterRate()
    // Fast-forward Harvester Seed-Core self-reconstitution (~50s)
    sh.update(50, g.worldTime + 50, false, [], () => false, g.fx)
    const reconList = sh.popReconstitutedHarvesters()
    const dustHarvReconstitutedFriendly =
      rateWhileDustOffline === 4 &&
      dustHarv!.state === 'captured' &&
      reconList.some((h) => h.id === dustHarv!.id) &&
      sh.getFriendlyHarvesterRate() === 12
    g.runDirectorAction('dustgate', 'flip_friendly')

    // Cratering a base MUST block subterranean Seed-Core self-reconstitution until rebuilt!
    g.runDirectorAction('dustgate', 'crater_jdam')
    const craterBlockedSelfRepair = dustHarv!.state === 'destroyed' && dustHarv!.selfRepairBlocked
    sh.update(65, g.worldTime + 115, false, [], () => false, g.fx)
    const stayedDeadWhenCratered = dustHarv!.state === 'destroyed'
    g.runDirectorAction('dustgate', 'repair')
    const restoredAfterRebuild = dustHarv!.state === 'captured' && !dustHarv!.selfRepairBlocked

    // 3. Aegis VX-Skiff Omnimatter Hover-Speeder: print -> ride -> boost -> hop -> Bullet-Time bail -> coast -> reclaim!
    g.player.setTranslation(new V(240, 2, 220), true)
    g.yaw = 0
    ow.updateStreaming(new V(240, 2, 220), undefined, undefined, true)
    run(4)
    const summonedOk = g.toggleSpeeder() && g.speeder.isRiding && g.speeder.state === 'printing'
    g.keys.add('KeyW')
    g.keys.add('ShiftLeft')
    const startZ = g.player.translation().z
    run(130) // ~2.16s printing + afterburner sprint
    const reachedRidingState = g.speeder.state === 'riding'
    const peakSpeed = Math.abs(g.speeder.speed)
    const travelDist = Math.abs(g.player.translation().z - startZ)
    const groundAtRider = g.nav.elevationAt(g.player.translation().x, g.player.translation().z)
    const aboveTerrain = g.player.translation().y > groundAtRider + 0.3

    // Repulsor Hop
    const yBeforeHop = g.speeder.pos.y
    g.key('Space')
    run(14)
    const hoppedUp = g.speeder.pos.y > yBeforeHop + 0.55

    // Bullet-Time Bailout (E) -> dismounts into BT while uncrewed skiff coasts & auto-reclaims via IP-Denial!
    g.keys.delete('ShiftLeft')
    g.keys.delete('KeyW')
    g.key('KeyE')
    const bailedIntoBt =
      !g.speeder.isRiding && g.bulletTime && (g.speeder.state === 'coasting' || g.speeder.state === 'reclaiming')
    if (g.bulletTime) g.toggleBulletTime()
    run(440) // allow full coast + IP-Denial reclaim dissolve
    const reclaimedCleanly = g.speeder.state === 'inactive' && !g.speeder.root.visible

    // 4. 3D Orbital Drop-Pod Hot-Drop + AA Radar Jamming + Sunbreak Free Hot-Drop + Clone Shell Respawn!
    g.settings.freeSandboxRepairs = false
    g.settings.redeployStyle = 'pod'
    g.territory.warSupplies = 100
    // Valkyrie has an active hostile AA Radar -> Hot-Drop into Valkyrie must be jammed!
    const valkyrieBp = OPEN_WORLD_BASE_BLUEPRINTS.find((b) => b.id === 'valkyrie')!
    const jammedByAa = !g.redeployToPoint(valkyrieBp.x, valkyrieBp.z, 0, 'VALKYRIE', false, false, { forcePod: true })
    // Destroy Valkyrie AA Radar -> Hot-Drop into Valkyrie succeeds & deducts 35 OM!
    const valkAa = sh.getBaseSubsystem('valkyrie', 'aa_radar')!
    sh.damageSubsystem(valkAa, 999)
    const omBeforeHotDrop = g.territory.warSupplies
    const hotDropOk = g.orbitalDropToBase('valkyrie')
    const omSpent = omBeforeHotDrop - g.territory.warSupplies
    const podDescendingVisible = g.redeployActive && g.playerDropPod.phase === 'descending' && g.playerDropPod.visible
    run(160) // complete 2.35s 3D pod plunge -> transitions to post_land boost-back & hard-light plinth!
    const podLandedPostPhase = !g.redeployActive && g.playerDropPod.phase === 'post_land'

    // Sunbreak Airfield makes open-map Hot-Drops FREE (0 OM)!
    g.runDirectorAction('sunbreak', 'flip_friendly')
    const omBeforeSunbreakDrop = g.territory.warSupplies
    const freeDropOk = g.redeployToPoint(-120, -180, 0, 'OPEN DESERT', false, false, { forcePod: true })
    const sunbreakDropWasFree = g.territory.warSupplies === omBeforeSunbreakDrop
    g.key('Space') // skip descent cleanly

    // Clone Shell Respawn via Orbital Drop Pod on death in Sector 06!
    const shellBeforeDeath = g.cloneShellCount
    g.settings.god = false
    g.health = 0
    run(2)
    const cloneRespawnedInPod =
      g.health === 100 &&
      g.cloneShellCount === shellBeforeDeath + 1 &&
      g.redeployActive &&
      g.playerDropPod.phase === 'descending'
    g.settings.god = true

    // Clean teardown back to sandbox with zero Rapier leak
    g.setMode('sandbox')
    run(4)
    const cleanAfterSwitch = !g.speeder.isActive && g.playerDropPod.phase === 'inactive'

    return {
      speederBlockedInSandbox,
      harvesterCount: allHarvesters.length,
      homeHarvFriendly: homeHarv?.state === 'captured',
      initFriendlyOmRate,
      salvageGained: omAfterBreach - omBeforeBreach,
      dustHarvDestroyed,
      dustHarvReconstitutedFriendly,
      craterBlockedSelfRepair,
      stayedDeadWhenCratered,
      restoredAfterRebuild,
      summonedOk,
      reachedRidingState,
      peakSpeed,
      travelDist,
      aboveTerrain,
      hoppedUp,
      bailedIntoBt,
      reclaimedCleanly,
      jammedByAa,
      hotDropOk,
      omSpent,
      podDescendingVisible,
      podLandedPostPhase,
      freeDropOk,
      sunbreakDropWasFree,
      cloneRespawnedInPod,
      cleanAfterSwitch,
    }
  })

  expect(res.speederBlockedInSandbox).toBe(true)
  expect(res.harvesterCount).toBe(9)
  expect(res.homeHarvFriendly).toBe(true)
  expect(res.initFriendlyOmRate).toBe(4)
  expect(res.salvageGained).toBe(65)
  expect(res.dustHarvDestroyed).toBe(true)
  expect(res.dustHarvReconstitutedFriendly).toBe(true)
  expect(res.craterBlockedSelfRepair).toBe(true)
  expect(res.stayedDeadWhenCratered).toBe(true)
  expect(res.restoredAfterRebuild).toBe(true)
  expect(res.summonedOk).toBe(true)
  expect(res.reachedRidingState).toBe(true)
  expect(res.peakSpeed).toBeGreaterThan(32)
  expect(res.travelDist).toBeGreaterThan(45)
  expect(res.aboveTerrain).toBe(true)
  expect(res.hoppedUp).toBe(true)
  expect(res.bailedIntoBt).toBe(true)
  expect(res.reclaimedCleanly).toBe(true)
  expect(res.jammedByAa).toBe(true)
  expect(res.hotDropOk).toBe(true)
  expect(res.omSpent).toBe(35)
  expect(res.podDescendingVisible).toBe(true)
  expect(res.podLandedPostPhase).toBe(true)
  expect(res.freeDropOk).toBe(true)
  expect(res.sunbreakDropWasFree).toBe(true)
  expect(res.cloneRespawnedInPod).toBe(true)
  expect(res.cleanAfterSwitch).toBe(true)
})

test('Sector 06 desert revitalization, mid-corridor landmarks & sabotage, dynamic corridor events, Orbital Army Sling, 6-man Wingman Hover-Skiffs, Staged Spearhead Assault, Forward Rally Beacon & Save/Load round-trip', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const tfUrl = '/src/world/terrainField.ts'
    const desertUrl = '/src/desert.ts'
    const { createSandbox, V, Mesh }: typeof import('./harness') = await import(harnessUrl)
    const {
      OPEN_WORLD_CORRIDOR_LANDMARKS,
      bakeOpenWorldTerrainSplatBytes,
      sampleTerrainHeight,
    }: typeof import('../src/world/terrainField') = await import(tfUrl)
    const { desert }: typeof import('../src/desert') = await import(desertUrl)

    const g = await createSandbox()
    // Mount real desert atmosphere & horizon mesas so we strictly verify Sector 06 cliff clearance & fog!
    const env = desert(g.scene)
    g.setSeed(9612)
    g.settings.god = true

    // Verify desertCliffs never intrude inside the ±600m playable expanse or any base when Sector 06 mounts!
    env.setArenaProfile('openworld')
    const cliffsObj = g.scene.getObjectByName('desertCliffs')!
    const owCliffsScale = cliffsObj.scale.x
    const owFogDensity = (g.scene.fog as { density?: number } | null)?.density ?? 1
    let minCliffRadius = Infinity
    const vTmp = new V()
    cliffsObj.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const posAttr = o.geometry.attributes.position
      if (!posAttr) return
      for (let i = 0; i < posAttr.count; i++) {
        vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(o.matrixWorld)
        const r = Math.hypot(vTmp.x, vTmp.z)
        if (r < minCliffRadius) minCliffRadius = r
      }
    })
    env.setArenaProfile('sandbox')
    const sandboxCliffsScale = cliffsObj.scale.x
    const sandboxFogDensity = (g.scene.fog as { density?: number } | null)?.density ?? 0
    env.setArenaProfile('openworld')

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    const teleport = (x: number, z: number, yaw = 0) => {
      const ow = g.sector.openWorld!
      ow.updateStreaming(new V(x, sampleTerrainHeight(x, z), z), undefined, undefined, true)
      const y = g.nav.elevationAt(x, z) + 0.93
      g.player.setTranslation(new V(x, y, z), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.velocity.setScalar(0)
      g.yaw = yaw
      g.pitch = 0
      g.look()
    }

    const baseSceneChildren = g.scene.children.length
    const baseBodies = g.world.bodies.len()
    const baseColliders = g.world.colliders.len()

    g.setMode('openworld')
    g.settings.god = true
    g.settings.syndicateAggression = 'off'
    g.settings.corridorEvents = 'off'
    run(4)

    const ow = g.sector.openWorld!
    const sh = g.sector.stronghold!

    // 1. Baked 512x512 Terrain Splat Map & Zero CSG Carve Bloat
    const splatBytes = bakeOpenWorldTerrainSplatBytes(512)
    let roadPx = 0
    let arroyoPx = 0
    let alkaliPx = 0
    let aoLowPx = 0
    for (let i = 0; i < splatBytes.length; i += 4) {
      if (splatBytes[i] > 140) roadPx++
      if (splatBytes[i + 1] > 80) arroyoPx++
      if (splatBytes[i + 2] < 150) aoLowPx++
      if (splatBytes[i + 3] > 150) alkaliPx++
    }
    const splatTexOk =
      ow.terrain.splatTexture.image.width === 512 &&
      roadPx > 500 &&
      arroyoPx > 500 &&
      alkaliPx > 500 &&
      aoLowPx > 500
    const zeroCsgBloat = g.destruction.getUsageCounts().carves === 0

    // 2. All 9 Mid-Corridor Hero Landmarks stream & Redstone Canyon Arch Updraft launches player skyward!
    const landmarkCount = ow.landmarks.length
    const archLm = OPEN_WORLD_CORRIDOR_LANDMARKS.find((l) => l.id === 'lm_arch')!
    teleport(archLm.x, archLm.z)
    run(6)
    const archHydrated = !!ow.streamer.getLandmark('lm_arch')?.streamed
    const updraftLaunched = g.velocity.y > 12 || g.player.translation().y > sampleTerrainHeight(archLm.x, archLm.z) + 2.5

    // 3. Capturable Fortified Roadblock flips to Aegis friendly & stations a friendly checkpoint garrison!
    const rbPoi = ow.director.getPoiState('poi_rb_south')!
    teleport(rbPoi.spec.x, rbPoi.spec.z + 18)
    run(6)
    const omPreRb = g.territory.warSupplies
    for (let i = 0; i < g.bots.length; i++) {
      const b = g.bots[i]
      if (b.team === 'enemy' && b.ai.poiId === 'poi_rb_south' && b.anatomy.alive) {
        b.anatomy.alive = false
        b.hp = 0
      }
    }
    run(35)
    const rbFlippedFriendly = rbPoi.cleared && rbPoi.owner === 'friendly'
    const rbRewardedOm = g.territory.warSupplies >= omPreRb + rbPoi.spec.supplyReward
    const rbGarrisonSpawned = ow.director.squads.some(
      (s) => s.team === 'friendly' && s.kind === 'garrison' && s.poiId === 'poi_rb_south',
    )

    // 4. Base-Linked Sabotage EW Relay Pylon knocks out Valkyrie AA Radar & turrets for 90s!
    const valkRelay = OPEN_WORLD_CORRIDOR_LANDMARKS.find((l) => l.id === 'lm_relay_valkyrie')!
    const valkBase = g.territory.getBase('valkyrie')!
    const aaJammedBeforeSabotage = sh.isAirspaceJammed(valkBase.spec.center)
    teleport(valkRelay.x, valkRelay.z + 12)
    run(6)
    const relayCell = ow.streamer.getLandmark('lm_relay_valkyrie')!
    const omBeforeRelay = g.territory.warSupplies
    // Blast the relay core via explosion path
    ;(g as unknown as { damageStrongholdBlast: (c: Vec, r: number, w: string, d?: number) => void }).damageStrongholdBlast(
      relayCell.relayCorePos!,
      8,
      'he_grenade',
      260,
    )
    run(4)
    const relayDestroyed = relayCell.relayDestroyed
    const valkDisruptedSec = sh.getBaseDisruptionRemaining('valkyrie')
    const aaClearedAfterSabotage = !sh.isAirspaceJammed(valkBase.spec.center)
    const relayOmAwarded = g.territory.warSupplies >= omBeforeRelay + valkRelay.supplyReward

    // 5. Destroy Syndicate Field Clone-Fab Outpost (replaces old mortar battery!) -> starves & disrupts Redstone + drops Aegis Vanguard!
    const cloneLm = OPEN_WORLD_CORRIDOR_LANDMARKS.find((l) => l.id === 'lm_clone_west')!
    teleport(cloneLm.x, cloneLm.z + 10)
    run(6)
    const cloneCell = ow.streamer.getLandmark('lm_clone_west')!
    const omBeforeClone = g.territory.warSupplies
    ;(g as unknown as { damageStrongholdBlast: (c: Vec, r: number, w: string, d?: number) => void }).damageStrongholdBlast(
      cloneCell.relayCorePos!,
      8,
      'he_grenade',
      280,
    )
    run(6)
    const hijackOk = cloneCell.relayDestroyed && g.territory.warSupplies >= omBeforeClone + cloneLm.supplyReward
    const mortarShellsFired =
      ow.director.getBaseStarvedRemaining('redstone') > 90 && sh.getBaseDisruptionRemaining('redstone') > 90
    const mortarShellsLanded =
      g.reinforcements.pendingFriendlyDeployCount > 0 ||
      ow.director.squads.some((s) => s.kind === 'assault' && s.targetBaseId === 'redstone')

    // 6. Dynamic Corridor Events: Syndicate Convoy intercept, Orbital Crucible Drop & Distress Flare rescue!
    const convoyOk = g.spawnCorridorConvoy('dustgate', 'saltwind')
    const activeConvoy = ow.events.convoys[0]
    const omBeforeConvoy = g.territory.warSupplies
    ow.events.damageConvoy(activeConvoy, 999, g.fx)
    run(4)
    const convoyDestroyedAndStarved =
      convoyOk &&
      ow.events.convoys.length === 0 &&
      g.territory.warSupplies >= omBeforeConvoy + 145 &&
      ow.director.getBaseStarvedRemaining('saltwind') > 90

    const crucibleOk = g.spawnCrucibleDrop({ x: 40, z: 260 })
    const cDrop = ow.events.crucibleDrops[0]
    run(165) // complete 2.4s orbital plunge
    const crucibleLanded = crucibleOk && cDrop.landed
    const omBeforeCrucible = g.territory.warSupplies
    teleport(cDrop.pos.x, cDrop.pos.z + 1.8)
    run(2)
    const crucibleClaimed = g.interactTerminal({
      id: 'crucible',
      poiId: cDrop.id,
      pos: cDrop.pos,
      radius: 4.4,
      label: 'CRACK CRUCIBLE',
    })
    const crucibleRewarded =
      crucibleClaimed &&
      g.territory.warSupplies >= omBeforeCrucible + 100 &&
      (g.crucibleOverchargeTimer > 30 || g.reinforcements.pendingFriendlyDeployCount > 0)

    const distressOk = g.spawnDistressFlare({ x: -85, z: 255 })
    const dEv = ow.events.distressEvents[0]
    teleport(dEv.pos.x, dEv.pos.z + 20)
    run(6)
    const distressHydrated = distressOk && dEv.hydrated
    const omBeforeDistress = g.territory.warSupplies
    for (let i = 0; i < g.bots.length; i++) {
      const b = g.bots[i]
      if (b.distressEventId === dEv.id && b.team === 'enemy' && b.anatomy.alive) {
        b.anatomy.alive = false
        b.hp = 0
      }
    }
    run(6)
    const distressRescued = distressHydrated && ow.events.distressEvents.length === 0 && g.territory.warSupplies >= omBeforeDistress + 50

    const huntersOk = g.spawnApexHunterTeam()
    const hunterCount = g.bots.filter((b) => b.hunterTeam && b.anatomy.alive).length

    // 7. Orbital Army Sling recalls existing distant veterans (preserving roles!) + 6-Man Wingman Hover-Skiffs!
    // Clear existing bots so we get an exact clean count of our 6 veterans
    for (let i = g.bots.length - 1; i >= 0; i--) {
      if (g.bots[i].team === 'enemy') {
        g.bots[i].anatomy.alive = false
        g.bots[i].hp = 0
      }
    }
    run(4)
    const slingOriginRoles: ('heavy' | 'marksman' | 'medic' | 'rifleman' | 'grenadier' | 'recon')[] = [
      'heavy',
      'marksman',
      'medic',
      'rifleman',
      'grenadier',
      'recon',
    ]
    for (let k = 0; k < slingOriginRoles.length; k++) {
      g.addBot(-220 + k * 3, 280, slingOriginRoles[k], g.bots.length, {
        y: sampleTerrainHeight(-220 + k * 3, 280),
        team: 'friendly',
        alertState: 'alert',
        isReinforcement: true,
      })
    }
    teleport(10, 315)
    run(4)
    const slingTarget = new V(10, sampleTerrainHeight(10, 295), 295)
    const slungCount = g.orbitalSlingArmy(slingTarget, { maxCount: 6 })
    run(260) // let all slung Mk-IV pods deploy veterans cleanly
    const landedNearTarget = g.bots.filter((b) => {
      if (b.team !== 'friendly' || !b.anatomy.alive) return false
      const p = b.body.translation()
      return Math.hypot(p.x - slingTarget.x, p.z - slingTarget.z) < 40
    }).length

    // Switch to FOLLOW & mount VX-Skiff -> verify Wingman Hover-Skiffs print & cruise beside us (up to 6!)
    g.squadOrderMode = 'follow'
    g.squadOrderActive = true
    g.settings.hostile = false
    // Ensure zero live enemies within 42m so wingmen stay mounted during fast cruise
    teleport(10, 290, 0)
    run(4)
    g.toggleSpeeder()
    g.keys.add('KeyW')
    g.keys.add('ShiftLeft')
    run(90)
    const peakWingmanSkiffs = ow.wingmanSkiffs.activeCount
    g.keys.delete('ShiftLeft')
    g.keys.delete('KeyW')
    g.dismountSpeeder(false)
    run(120)
    const wingmanSkiffsReclaimed = ow.wingmanSkiffs.activeCount === 0

    // 8. Staged Spearhead Assault + Forward Rally Beacon + Save/Load Round-Trip!
    const stagedOk = g.stageAssaultOnBase('dustgate')
    const stagedModeHold = g.stagedAssaultBaseId === 'dustgate' && String(g.squadOrderMode) === 'hold'
    // Advance close to Dustgate -> auto-triggers synchronized assault!
    const dg = g.territory.getBase('dustgate')!
    teleport(dg.spec.center.x, dg.spec.center.z + dg.spec.radius + 20)
    run(6)
    const stagedAutoLaunched = g.stagedAssaultBaseId === null && String(g.squadOrderMode) === 'assault'

    const beaconOk = g.deployForwardRallyBeacon(45, 240)
    g.settings.corridorEvents = 'high'
    const savedData = g.exportOpenWorldSave()!
    const savedOk =
      savedData.options.corridorEvents === 'high' &&
      !!savedData.rallyBeacon &&
      Math.abs(savedData.rallyBeacon.x - 45) < 1 &&
      !!savedData.landmarks?.some((l) => l.id === 'lm_relay_valkyrie' && l.relayDestroyed) &&
      !!savedData.landmarks?.some((l) => l.id === 'lm_clone_west' && l.relayDestroyed)

    // Reload from exported save & verify state restored!
    const loadedOk = g.loadOpenWorld(savedData)
    const loadedRestored =
      loadedOk &&
      g.settings.corridorEvents === 'high' &&
      !!g.sector.openWorld!.events.rallyBeacon &&
      !!g.sector.openWorld!.streamer.getLandmark('lm_relay_valkyrie')?.relayDestroyed &&
      !!g.sector.openWorld!.streamer.getLandmark('lm_clone_west')?.relayDestroyed

    // 9. Two-cycle teardown back to Sector 01 Sandbox verifying zero scene / Rapier leaks!
    g.setMode('sandbox')
    run(4)
    const afterCycle1 = {
      scene: g.scene.children.length,
      bodies: g.world.bodies.len(),
      colliders: g.world.colliders.len(),
    }
    g.setMode('openworld')
    run(4)
    g.setMode('sandbox')
    run(4)
    const sceneDelta = Math.abs(g.scene.children.length - afterCycle1.scene)
    const bodyDelta = Math.abs(g.world.bodies.len() - baseBodies)
    const colliderDelta = Math.abs(g.world.colliders.len() - baseColliders)

    return {
      owCliffsScale,
      owFogDensity,
      minCliffRadius,
      sandboxCliffsScale,
      sandboxFogDensity,
      splatTexOk,
      zeroCsgBloat,
      landmarkCount,
      archHydrated,
      updraftLaunched,
      rbFlippedFriendly,
      rbRewardedOm,
      rbGarrisonSpawned,
      aaJammedBeforeSabotage,
      relayDestroyed,
      valkDisruptedSec,
      aaClearedAfterSabotage,
      relayOmAwarded,
      hijackOk,
      mortarShellsFired,
      mortarShellsLanded,
      convoyDestroyedAndStarved,
      crucibleLanded,
      crucibleRewarded,
      distressRescued,
      huntersOk,
      hunterCount,
      slungCount,
      landedNearTarget,
      peakWingmanSkiffs,
      wingmanSkiffsReclaimed,
      stagedOk,
      stagedModeHold,
      stagedAutoLaunched,
      beaconOk,
      savedOk,
      loadedRestored,
      sceneDelta,
      bodyDelta,
      colliderDelta,
    }
  })

  expect(res.owCliffsScale).toBeGreaterThanOrEqual(14)
  expect(res.owFogDensity).toBeLessThan(0.001)
  expect(res.minCliffRadius).toBeGreaterThan(600)
  expect(res.sandboxCliffsScale).toBe(1)
  expect(res.sandboxFogDensity).toBeGreaterThan(0.005)
  expect(res.splatTexOk).toBe(true)
  expect(res.zeroCsgBloat).toBe(true)
  expect(res.landmarkCount).toBe(9)
  expect(res.archHydrated).toBe(true)
  expect(res.updraftLaunched).toBe(true)
  expect(res.rbFlippedFriendly).toBe(true)
  expect(res.rbRewardedOm).toBe(true)
  expect(res.rbGarrisonSpawned).toBe(true)
  expect(res.aaJammedBeforeSabotage).toBe(true)
  expect(res.relayDestroyed).toBe(true)
  expect(res.valkDisruptedSec).toBeGreaterThan(60)
  expect(res.aaClearedAfterSabotage).toBe(true)
  expect(res.relayOmAwarded).toBe(true)
  expect(res.hijackOk).toBe(true)
  expect(res.mortarShellsFired).toBe(true)
  expect(res.mortarShellsLanded).toBe(true)
  expect(res.convoyDestroyedAndStarved).toBe(true)
  expect(res.crucibleLanded).toBe(true)
  expect(res.crucibleRewarded).toBe(true)
  expect(res.distressRescued).toBe(true)
  expect(res.huntersOk).toBe(true)
  expect(res.hunterCount).toBe(5)
  expect(res.slungCount).toBe(6)
  expect(res.landedNearTarget).toBeGreaterThanOrEqual(5)
  expect(res.peakWingmanSkiffs).toBeGreaterThanOrEqual(4)
  expect(res.wingmanSkiffsReclaimed).toBe(true)
  expect(res.stagedOk).toBe(true)
  expect(res.stagedModeHold).toBe(true)
  expect(res.stagedAutoLaunched).toBe(true)
  expect(res.beaconOk).toBe(true)
  expect(res.savedOk).toBe(true)
  expect(res.loadedRestored).toBe(true)
  expect(res.sceneDelta).toBe(0)
  expect(res.bodyDelta).toBeLessThanOrEqual(2)
  expect(res.colliderDelta).toBeLessThanOrEqual(2)
})

test('Hardening H1–H10: VX-Skiff/Drop-Pod weapon isolation, Harvester eviction, garrison/QRF hydration, Home FOB Clear Craters, perks cache & decal/barrel invariants', async ({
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
    g.setSeed(9701)
    g.setMode('openworld')
    g.settings.god = true
    g.settings.hostile = true
    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }
    run(4)
    const ow = g.sector.openWorld!
    const sh = g.sector.stronghold!
    const gAny = g as unknown as {
      crouching: boolean
      capsuleHalfH: number
      capsule: { setHalfHeight: (h: number) => void }
      speederRamCooldown: WeakMap<object, number>
      hydratedBaseGarrisons: Set<string>
      baseGarrisonSnapshots: Map<string, { team: string; roles: string[]; alerted: boolean }>
      pendingBaseGarrisonRoles: Map<
        string,
        { team: string; roles: string[]; nextSpawnIdx: number; alerted: boolean }
      >
      getDehydratedBaseEnemyCount: (id: string) => number
      hydrateBaseGarrison: (id: string) => void
      dehydrateBaseGarrison: (id: string) => void
      handlePodDeploy: (ev: {
        slotIndex: number
        role: string
        spawnPos: InstanceType<typeof V>
        groundY: number
        yaw: number
        garrisonBaseId?: string
      }) => void
      handleQrfDeploy: (ev: {
        role: string
        spawnPos: InstanceType<typeof V>
        groundY: number
        ropeStartY: number
        yaw: number
        zone: string
        baseId?: string
        raidTargetBaseId?: string
      }) => void
      removeBotAt: (idx: number) => void
      platformOverwatchCoverIds: Set<number>
      _ignitedBarrelCount: number
      refreshTacticalGrid: (dt: number) => void
      decalMeshVisStamp: Uint32Array
      staticDecalMeshes: { mesh: { visible: boolean } }[]
      decalTriGen: number
      nextDecalTriGen: () => number
      probeVisualRay: (
        o: InstanceType<typeof V>,
        d: InstanceType<typeof V>,
        maxDist: number,
      ) => { dist: number } | null
      addBot: (x: number, z: number, role: string, idx: number, opts?: Record<string, unknown>) => void
    }

    // 1. H9: WorldDirector.getPerks() dual-slot cache returns stable references across alternating 1-arg / 2-arg calls
    const pDef1 = ow.director.getPerks(g.territory)
    const pLive1 = ow.director.getPerks(g.territory, sh.getFriendlyHarvesterRate())
    const pDef2 = ow.director.getPerks(g.territory)
    const pLive2 = ow.director.getPerks(g.territory, sh.getFriendlyHarvesterRate())
    const h9PerksDualCached =
      pDef1 === pDef2 &&
      pLive1 === pLive2 &&
      pDef1 !== pLive1 &&
      pDef1.passiveSupplyPerMin === 0 &&
      pLive1.passiveSupplyPerMin === 4

    // 2. H2 + H3: Stowed weapon isolation (ADS/Saber Guard/Designator) + crouched summon sync + coasting redeploy clear + WeakMap ram cooldown
    g.player.setTranslation(new V(0, g.nav.elevationAt(0, 370) + 0.95, 370), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.pitch = -0.25
    run(2)

    // Equip Slot 6 (airstrike) -> preview valid on foot
    g.key('Digit6')
    run(2)
    const onFootDesignatorValid = g.weaponId === 'airstrike' && g.airstrike.preview.valid

    // Crouch first, then summon VX-Skiff -> player capsule immediately synced to speeder.pos (no underground embedding)
    gAny.crouching = true
    gAny.capsuleHalfH = 0.205
    gAny.capsule.setHalfHeight(0.205)
    const groundAtSummon = g.nav.elevationAt(0, 370)
    g.player.setTranslation(new V(0, groundAtSummon + 0.56, 370), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    const summonedFromCrouch = g.summonSpeeder()
    const postSummonY = g.player.translation().y
    const h3CrouchedSummonSynced =
      summonedFromCrouch &&
      Math.abs(postSummonY - g.speeder.pos.y) < 1e-4 &&
      postSummonY >= groundAtSummon + 1.0

    // Hold AltFire while riding VX-Skiff with Slot 6 -> NO aiming, NO AltFire latched, NO designator preview!
    g.key('AltFire')
    run(4)
    const h2SpeederNoAimOrDesignator =
      g.speeder.isRiding &&
      !g.aiming &&
      !g.keys.has('AltFire') &&
      !g.airstrike.preview.valid

    // Dismount while moving -> speeder coasts; redeploying clears coasting skiff AND suppresses designator during drop-pod plunge!
    g.key('KeyW')
    run(45)
    g.keys.delete('KeyW')
    g.dismountSpeeder(false)
    const wasCoasting = g.speeder.state === 'coasting' && g.speeder.isActive
    const podRedeployed = g.redeployToPoint(0, 355, 0, 'TEST DROP', false, true, { forcePod: true })
    const h3RedeployClearedCoasting = wasCoasting && podRedeployed && !g.speeder.isActive
    g.key('AltFire')
    run(4)
    const h2DropPodNoDesignator = g.redeployActive && !g.aiming && !g.airstrike.preview.valid
    g.key('Space') // skip drop-pod finish
    run(2)

    // Saber guard isolation while riding VX-Skiff
    g.key('Digit4')
    run(6)
    const saberDeployedOnFoot = g.weaponId === 'saber' && g.saberDeploy > 0.2
    g.summonSpeeder()
    g.key('AltFire')
    run(6)
    const h2SpeederNoSaberGuard =
      saberDeployedOnFoot && g.speeder.isRiding && !g.guarding && !g.keys.has('AltFire')
    g.dismountSpeeder(false)
    g.speeder.clear()
    run(2)

    // WeakMap ram cooldown survives removeBotAt(0) index shift without aliasing
    const h3RamCooldownIsWeakMap = gAny.speederRamCooldown instanceof WeakMap
    const b0Start = g.bots.length
    gAny.addBot(20, 360, 'rifleman', b0Start, { team: 'enemy', isReinforcement: true })
    gAny.addBot(23, 360, 'rifleman', b0Start + 1, { team: 'enemy', isReinforcement: true })
    const trackedBot = g.bots[b0Start + 1]
    gAny.speederRamCooldown.set(trackedBot, g.time)
    gAny.removeBotAt(b0Start)
    const h3RamCooldownNoShiftAlias = gAny.speederRamCooldown.get(trackedBot) === g.time
    gAny.removeBotAt(g.bots.indexOf(trackedBot))

    // 3. H4: Clear Craters while > 350m north of Home FOB preserves Home FOB barriers, and destructibles.reset() restores segGroup/fixtureGroup visibility
    const farNorth = new V(0, g.nav.elevationAt(0, -100) + 1.0, -100)
    g.player.setTranslation(farNorth, true)
    g.world.propagateModifiedBodyPositionsToColliders()
    ow.updateStreaming(farNorth, undefined, undefined, true)
    run(2)
    g.clearBattlefieldCraters()
    const fobCell = ow.streamer.getBase('fob_home')!
    const fobBarriers = g.destructibles.barriers.filter(
      (seg) => Math.hypot(seg.baseWorldX - fobCell.center.x, seg.baseWorldZ - fobCell.center.z) <= fobCell.radius + 14,
    )
    const h4HomeBarriersPreservedAfterClearCraters =
      fobBarriers.length > 0 &&
      fobBarriers.every((seg) => seg.segGroup.visible && seg.collider.isEnabled())

    // Directly test DestructibleEnvironment.reset() restoring segGroup.visible & fixtureGroup.visible
    g.destructibles.setZoneStreamedEnabled(fobCell.center, fobCell.radius + 14, false)
    const hiddenBeforeReset = fobBarriers.every((seg) => !seg.segGroup.visible)
    g.destructibles.reset()
    const h4ResetRestoresGroupVisibility =
      hiddenBeforeReset &&
      fobBarriers.every((seg) => seg.segGroup.visible && seg.collider.isEnabled()) &&
      g.destructibles.fixtures.every((fix) => fix.fixtureGroup.visible)
    ow.streamer.resyncAllBaseStreamStates()

    // 4. H5: Harvester Seed-Core reconstitution radially evicts overlapping player AND bot out of newly re-enabled cuboid
    const homeHarv = sh.getBaseSubsystem('fob_home', 'harvester')!
    const fobPos = new V(fobCell.center.x, g.nav.elevationAt(fobCell.center.x, fobCell.center.z) + 1.0, fobCell.center.z)
    g.player.setTranslation(fobPos, true)
    g.world.propagateModifiedBodyPositionsToColliders()
    ow.updateStreaming(fobPos, undefined, undefined, true)
    run(2)
    sh.damageSubsystem(homeHarv, 9999, g.fx)
    const onPadPlayerPos = new V(homeHarv.pos.x + 0.2, homeHarv.pos.y + 0.95, homeHarv.pos.z + 0.1)
    g.player.setTranslation(onPadPlayerPos, true)
    g.player.setNextKinematicTranslation(onPadPlayerPos)
    g.world.propagateModifiedBodyPositionsToColliders()
    gAny.addBot(homeHarv.pos.x - 0.25, homeHarv.pos.z - 0.15, 'rifleman', g.bots.length, {
      y: homeHarv.pos.y,
      team: 'friendly',
      isReinforcement: true,
    })
    const padBot = g.bots[g.bots.length - 1]
    homeHarv.selfRepairElapsed = homeHarv.selfRepairDuration - 0.005
    run(2)
    const pAfterRecon = g.player.translation()
    const bAfterRecon = padBot.body.translation()
    const pHorizAfter = Math.hypot(pAfterRecon.x - homeHarv.pos.x, pAfterRecon.z - homeHarv.pos.z)
    const bHorizAfter = Math.hypot(bAfterRecon.x - homeHarv.pos.x, bAfterRecon.z - homeHarv.pos.z)
    const h5HarvesterEvictedPlayerAndBot =
      homeHarv.state !== 'destroyed' && pHorizAfter >= 2.95 && bHorizAfter >= 2.95
    const padBotIdx = g.bots.indexOf(padBot)
    if (padBotIdx >= 0) gAny.removeBotAt(padBotIdx)

    // 5. H6: Cap-saturated base garrison preservation + top-up draining + dehydrated core_destroyed repair quote blocking
    g.settings.hostile = false
    const dustBase = g.territory.getBase('dustgate')!
    const expectedDustCount = dustBase.spec.initialBots.length
    // Move far from Dustgate so it dehydrates cleanly first
    g.player.setTranslation(farNorth, true)
    ow.updateStreaming(farNorth, undefined, undefined, true)
    run(2)
    gAny.dehydrateBaseGarrison('dustgate')
    gAny.baseGarrisonSnapshots.delete('dustgate')
    // Saturate global enemy count to 48
    const fillerBots: typeof g.bots = []
    while (g.activeEnemyCount() < 48) {
      gAny.addBot(-200 - fillerBots.length * 1.5, -200, 'rifleman', g.bots.length, {
        team: 'enemy',
        isReinforcement: true,
      })
      fillerBots.push(g.bots[g.bots.length - 1])
    }
    // Hydrate Dustgate under full enemy cap -> all roles deferred cleanly into pendingBaseGarrisonRoles
    gAny.hydrateBaseGarrison('dustgate')
    const h6PendingRecorded =
      gAny.pendingBaseGarrisonRoles.get('dustgate')?.roles.length === expectedDustCount &&
      gAny.getDehydratedBaseEnemyCount('dustgate') === expectedDustCount
    // Free 2 enemy slots while Dustgate is hydrated & streamed -> drainPendingBaseGarrisons tops up 2 defenders!
    const dustCell = ow.streamer.getBase('dustgate')!
    const prevDustStreamed = dustCell.streamed
    dustCell.streamed = true
    for (let k = 0; k < 2 && fillerBots.length > 0; k++) {
      const fb = fillerBots.pop()!
      const idx = g.bots.indexOf(fb)
      if (idx >= 0) gAny.removeBotAt(idx)
    }
    ;(g as unknown as { drainPendingBaseGarrisons: () => void }).drainPendingBaseGarrisons()
    const liveDustAfterDrain = g.bots.filter(
      (b) => b.anatomy.alive && b.team === 'enemy' && b.ai.baseId === 'dustgate',
    ).length
    const h6PendingDrainedTopUp =
      liveDustAfterDrain === 2 &&
      gAny.pendingBaseGarrisonRoles.get('dustgate')?.roles.length === Math.max(0, expectedDustCount - 2) &&
      gAny.getDehydratedBaseEnemyCount('dustgate') === Math.max(0, expectedDustCount - 2)
    dustCell.streamed = prevDustStreamed
    // Dehydrate Dustgate -> remaining deferred roles + live defenders merge into baseGarrisonSnapshots (NOT wiped!)
    gAny.dehydrateBaseGarrison('dustgate')
    const h6SnapshotPreserved =
      gAny.baseGarrisonSnapshots.get('dustgate')?.roles.length === expectedDustCount &&
      !gAny.pendingBaseGarrisonRoles.has('dustgate')
    // Also verify getBaseRepairQuote blocks rebuilding a dehydrated core_destroyed base with surviving defenders!
    const origStatus = dustBase.status
    const origCore = dustBase.coreDestroyed
    dustBase.status = 'core_destroyed'
    dustBase.coreDestroyed = true
    const quoteWhileHostilesDehydrated = g.getBaseRepairQuote('dustgate')
    const h6RepairQuoteBlocksDehydratedHostiles =
      quoteWhileHostilesDehydrated?.blockedReason === 'CLEAR HOSTILES AT RUIN FIRST'
    dustBase.status = origStatus
    dustBase.coreDestroyed = origCore
    // Clean up filler enemies
    for (let fi = fillerBots.length - 1; fi >= 0; fi--) {
      const idx = g.bots.indexOf(fillerBots[fi])
      if (idx >= 0) gAny.removeBotAt(idx)
    }

    // 6. H7: Pod / QRF deploy onto already-dehydrated or cratered Sector 06 base folds into snapshot without spawning orphaned live bots
    const botsBeforeOffstreamPod = g.bots.length
    dustBase.status = 'captured'
    dustBase.ownership = 'friendly'
    gAny.baseGarrisonSnapshots.set('dustgate', { team: 'friendly', roles: [], alerted: true })
    gAny.handlePodDeploy({
      slotIndex: 0,
      role: 'rifleman',
      spawnPos: dustBase.spec.center.clone(),
      groundY: dustBase.spec.center.y,
      yaw: 0,
      garrisonBaseId: 'dustgate',
    })
    const h7PodFoldedNotOrphaned =
      g.bots.length === botsBeforeOffstreamPod &&
      gAny.baseGarrisonSnapshots.get('dustgate')?.roles.length === 1

    const redBase = g.territory.getBase('redstone')!
    gAny.dehydrateBaseGarrison('redstone')
    gAny.baseGarrisonSnapshots.set('redstone', { team: 'enemy', roles: ['rifleman'], alerted: true })
    const botsBeforeOffstreamQrf = g.bots.length
    gAny.handleQrfDeploy({
      role: 'heavy',
      spawnPos: redBase.spec.center.clone(),
      groundY: redBase.spec.center.y,
      ropeStartY: redBase.spec.center.y + 8,
      yaw: 0,
      zone: 'courtyard',
      baseId: 'redstone',
    })
    const h7QrfFoldedNotOrphaned =
      g.bots.length === botsBeforeOffstreamQrf &&
      gAny.baseGarrisonSnapshots.get('redstone')?.roles.length === 2

    // Cratered base drops stale QRF arrivals cleanly
    redBase.cratered = true
    gAny.handleQrfDeploy({
      role: 'marksman',
      spawnPos: redBase.spec.center.clone(),
      groundY: redBase.spec.center.y,
      ropeStartY: redBase.spec.center.y + 8,
      yaw: 0,
      zone: 'courtyard',
      baseId: 'redstone',
    })
    const h7CrateredQrfDropped =
      g.bots.length === botsBeforeOffstreamQrf &&
      gAny.baseGarrisonSnapshots.get('redstone')?.roles.length === 2

    // 7. H8: Ignited barrel cache & platformOverwatchCoverIds Set parity
    gAny.refreshTacticalGrid(1 / 60)
    const zeroBurningInitially = gAny._ignitedBarrelCount === 0
    const barrel = g.props.find((p) => p.isBarrel && !p.destroyed && !p.streamDisabled)
    let burningTracked = true
    if (barrel) {
      barrel.ignitedFuse = 1.5
      gAny.refreshTacticalGrid(1 / 60)
      burningTracked = gAny._ignitedBarrelCount >= 1
      barrel.ignitedFuse = 0
    }
    const expectedOverwatchCount = g.sector.cover.filter((c) => c.platformOverwatch).length
    const h8BarrelAndCoverParity =
      zeroBurningInitially &&
      burningTracked &&
      gAny.platformOverwatchCoverIds.size === expectedOverwatchCount

    // 8. H10: Lazy decalMeshVisStamp parity & Uint32 wraparound reset
    const h10StampSized = gAny.decalMeshVisStamp.length === gAny.staticDecalMeshes.length
    gAny.decalTriGen = 0xffffffff
    const wrappedGen = gAny.nextDecalTriGen()
    let allStampZeroed = true
    for (let i = 0; i < gAny.decalMeshVisStamp.length; i++) {
      if (gAny.decalMeshVisStamp[i] !== 0) {
        allStampZeroed = false
        break
      }
    }
    const h10WraparoundClean = h10StampSized && wrappedGen === 1 && allStampZeroed

    return {
      h9PerksDualCached,
      onFootDesignatorValid,
      h3CrouchedSummonSynced,
      h2SpeederNoAimOrDesignator,
      h3RedeployClearedCoasting,
      h2DropPodNoDesignator,
      h2SpeederNoSaberGuard,
      h3RamCooldownIsWeakMap,
      h3RamCooldownNoShiftAlias,
      h4HomeBarriersPreservedAfterClearCraters,
      h4ResetRestoresGroupVisibility,
      h5HarvesterEvictedPlayerAndBot,
      h6PendingRecorded,
      h6PendingDrainedTopUp,
      h6SnapshotPreserved,
      h6RepairQuoteBlocksDehydratedHostiles,
      h7PodFoldedNotOrphaned,
      h7QrfFoldedNotOrphaned,
      h7CrateredQrfDropped,
      h8BarrelAndCoverParity,
      h10WraparoundClean,
    }
  })

  expect(res.h9PerksDualCached).toBe(true)
  expect(res.onFootDesignatorValid).toBe(true)
  expect(res.h3CrouchedSummonSynced).toBe(true)
  expect(res.h2SpeederNoAimOrDesignator).toBe(true)
  expect(res.h3RedeployClearedCoasting).toBe(true)
  expect(res.h2DropPodNoDesignator).toBe(true)
  expect(res.h2SpeederNoSaberGuard).toBe(true)
  expect(res.h3RamCooldownIsWeakMap).toBe(true)
  expect(res.h3RamCooldownNoShiftAlias).toBe(true)
  expect(res.h4HomeBarriersPreservedAfterClearCraters).toBe(true)
  expect(res.h4ResetRestoresGroupVisibility).toBe(true)
  expect(res.h5HarvesterEvictedPlayerAndBot).toBe(true)
  expect(res.h6PendingRecorded).toBe(true)
  expect(res.h6PendingDrainedTopUp).toBe(true)
  expect(res.h6SnapshotPreserved).toBe(true)
  expect(res.h6RepairQuoteBlocksDehydratedHostiles).toBe(true)
  expect(res.h7PodFoldedNotOrphaned).toBe(true)
  expect(res.h7QrfFoldedNotOrphaned).toBe(true)
  expect(res.h7CrateredQrfDropped).toBe(true)
  expect(res.h8BarrelAndCoverParity).toBe(true)
  expect(res.h10WraparoundClean).toBe(true)
})

test('Sector 06 crater visual & structural destruction pass: GPU terrain crater heat/cooling, 64x64 small-blast cratering, watchtower/citadel/roadblock/landmark collapse, scatter blast clearance & reset, mortar base cratering & cutout skirt exclusion', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const tfUrl = '/src/world/terrainField.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { sampleTerrainHeight }: typeof import('../src/world/terrainField') = await import(tfUrl)

    const g = await createSandbox()
    g.setSeed(9606)
    g.settings.god = true
    g.settings.hostile = false
    g.setMode('openworld')
    g.settings.god = true
    g.settings.hostile = false
    g.settings.syndicateAggression = 'off'

    const ow = g.sector.openWorld!
    const gPriv = g as unknown as {
      detonateHeGrenade: (pt: typeof V.prototype, r?: number, fromPlayer?: boolean) => void
      triggerNovaVaporization: (
        pt: typeof V.prototype,
        r: number,
        opts: { mega: boolean; fromPlayer: boolean; fromAirstrike: boolean },
      ) => void
      applyStructuralDestruction: (
        pt: typeof V.prototype,
        r: number,
        mode: 'he' | 'nova',
        opts?: { playCrumbleAudio?: boolean },
      ) => { groundCratered: boolean; wallsBreached: number; collapsed: number }
    }

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
    }
    const teleport = (x: number, z: number) => {
      const y = ow.terrain.sampleHeightWithCraters(x, z)
      g.player.setTranslation(new V(x, y + 0.93, z), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      ow.updateStreaming(new V(x, y, z), undefined, undefined, true)
    }

    // 1. GPU Terrain Crater Registry + Heat Cooling + Small M-RPG/Barrel 64x64 Cratering + Sloped Surface Normals!
    const openX = 24
    const openZ = 284
    teleport(openX, openZ + 18)
    run(2)
    const ver0 = ow.terrain.craterVersion
    const novaY = sampleTerrainHeight(openX, openZ)
    gPriv.triggerNovaVaporization(new V(openX, novaY + 0.2, openZ), 9.5, {
      mega: true,
      fromPlayer: true,
      fromAirstrike: true,
    })
    const mrpgX = openX + 20
    const mrpgZ = openZ
    const mrpgBaseY = sampleTerrainHeight(mrpgX, mrpgZ)
    const mrpgRes = gPriv.applyStructuralDestruction(new V(mrpgX, mrpgBaseY + 0.25, mrpgZ), 2.45, 'he', {
      playCrumbleAudio: false,
    })
    const barrelX = openX + 30
    const barrelZ = openZ
    const barrelBaseY = sampleTerrainHeight(barrelX, barrelZ)
    const barrelRes = gPriv.applyStructuralDestruction(new V(barrelX, barrelBaseY + 0.25, barrelZ), 1.95, 'he', {
      playCrumbleAudio: false,
    })
    const heX = openX + 13
    const heZ = openZ - 14
    gPriv.detonateHeGrenade(new V(heX, sampleTerrainHeight(heX, heZ) + 0.3, heZ), 5.2, false)
    const gpuCountFresh = ow.terrain.activeGpuCraterCount
    const heatFresh = ow.terrain.maxActiveCraterHeat
    const verAfterStamp = ow.terrain.craterVersion
    const mrpgDepth = mrpgBaseY - ow.terrain.sampleHeightWithCraters(mrpgX, mrpgZ)
    const barrelDepth = barrelBaseY - ow.terrain.sampleHeightWithCraters(barrelX, barrelZ)
    const novaSlopeSurf = ow.terrain.sampleSurfaceWithCraters(openX + 4.5, openZ)
    const novaSlopeNonVertical = novaSlopeSurf.inside && Math.hypot(novaSlopeSurf.nx, novaSlopeSurf.nz) > 0.12
    const rubbleCountAfterHe = g.destruction.rubbleClusterCount
    run(90) // ~1.5s cooling
    const heatAfterCool = ow.terrain.maxActiveCraterHeat

    // 2. Minor POI Watchtower blast underneath -> collapses shaft + upper guardhouse cab, hides beacon, does NOT false-collapse dehydrated POIs!
    const wt = ow.pois.find((p) => p.blueprint.kind === 'watchtower')!
    const otherWt = ow.pois.find((p) => p.blueprint.kind === 'watchtower' && p !== wt)!
    teleport(wt.center.x + 16, wt.center.z + 16)
    run(4)
    const wtStreamed = wt.streamed
    const otherWtDehydrated = !otherWt.streamed
    const collapsesBeforeWt = g.destruction.collapseCount
    gPriv.detonateHeGrenade(new V(wt.center.x, wt.groundY + 0.4, wt.center.z + 1.0), 5.5, false)
    run(6)
    const wtCollapsesAdded = g.destruction.collapseCount - collapsesBeforeWt
    const wtBeaconHidden = wt.carvableBoxes.some(
      (b) => b.visualOnly && (b.attachedObjects?.length ?? 0) > 0 && b.attachedObjects!.every((o) => !o.visible),
    )

    // 3. Roadblock Gantry + Corridor Overpass structural collapse!
    const rb = ow.pois.find((p) => p.blueprint.kind === 'roadblock')!
    teleport(rb.center.x, rb.center.z + 18)
    run(4)
    const collapsesBeforeRb = g.destruction.collapseCount
    gPriv.triggerNovaVaporization(new V(rb.center.x - 8.5, rb.groundY + 1.0, rb.center.z - 2.2), 6.5, {
      mega: false,
      fromPlayer: true,
      fromAirstrike: false,
    })
    run(4)
    const rbCollapsesAdded = g.destruction.collapseCount - collapsesBeforeRb

    const overpass = ow.landmarks.find((l) => l.blueprint.kind === 'overpass')!
    teleport(overpass.center.x, overpass.center.z + 22)
    run(4)
    const collapsesBeforeOv = g.destruction.collapseCount
    gPriv.triggerNovaVaporization(new V(overpass.center.x, overpass.groundY + 1.5, overpass.center.z), 12.0, {
      mega: true,
      fromPlayer: true,
      fromAirstrike: true,
    })
    run(4)
    const ovCollapsesAdded = g.destruction.collapseCount - collapsesBeforeOv

    // 4. Citadel Twin Watchtower (Overlord) blast at base -> collapses upper cab & hides beacon/banner/floodlight!
    const ovBase = ow.streamer.getBase('overlord')!
    const twCab = ovBase.carvableBoxes.find((b) => b.visualOnly && (b.attachedObjects?.length ?? 0) >= 3)!
    teleport(twCab.x, twCab.z + 18)
    run(5)
    const collapsesBeforeCitadelTw = g.destruction.collapseCount
    gPriv.detonateHeGrenade(new V(twCab.x, ovBase.padY + 1.0, twCab.z), 6.0, false)
    run(4)
    const citadelTwCollapsed =
      g.destruction.collapseCount > collapsesBeforeCitadelTw &&
      twCab.attachedObjects!.every((o) => !o.visible)

    // 5. Desert Scatter Blast Clearance + Restore on clearBattlefieldCraters!
    const scatterAny = ow.scatter as unknown as {
      chunks: Array<{
        cx: number
        cz: number
        boulders: Array<{ x: number; y: number; z: number }>
        boulderDestroyed: Uint8Array | null
        colliders: Array<unknown | null>
      }>
    }
    const sampleChunk = scatterAny.chunks.find((c) => c.boulders.length > 0)!
    const sampleBoulder = sampleChunk.boulders[0]
    teleport(sampleBoulder.x + 12, sampleBoulder.z + 12)
    run(4)
    const scatterHit = ow.scatter.applyBlast(new V(sampleBoulder.x, sampleBoulder.y, sampleBoulder.z), 8.0, 'nova')
    const boulderColliderCleared = sampleChunk.colliders[0] === null && sampleChunk.boulderDestroyed?.[0] === 1

    // 6. Direct HE demolition blast inside a hostile base craters & breaches inside the base (zero hostile mortars!)
    const dust = ow.streamer.getBase('dustgate')!
    teleport(dust.center.x, dust.center.z + 24)
    run(4)
    const dustImpactPt = new V(dust.center.x - 13.5, dust.padY + 0.25, dust.center.z + 8)
    const gpuBeforeMortar = ow.terrain.activeGpuCraterCount
    const dustYBeforeMortar = ow.terrain.sampleHeightWithCraters(dustImpactPt.x, dustImpactPt.z)
    gPriv.applyStructuralDestruction(dustImpactPt, 3.6, 'he', { playCrumbleAudio: false })
    run(4)
    const mortarCrateredBase =
      ow.terrain.activeGpuCraterCount > gpuBeforeMortar &&
      ow.terrain.sampleHeightWithCraters(dustImpactPt.x, dustImpactPt.z) < dustYBeforeMortar - 0.3

    // 7. Chunk-boundary Dustgate Nova cutout excludes interior drop-skirt quads (no vertical wall slicing crater!)
    g.runDirectorAction('dustgate', 'crater_nova')
    run(3)
    const terrainAny = ow.terrain as unknown as {
      chunks: Array<{
        minX: number
        minZ: number
        cutouts: Array<{ cx: number; cz: number; radius: number }>
        mesh: { geometry: { attributes: { position: { array: Float32Array } }; index: { array: Uint16Array | Uint32Array } } }
      }>
    }
    const dustChunks = terrainAny.chunks.filter((c) => c.cutouts.length > 0 && c.minZ === 128)
    let interiorSkirtTrisFound = 0
    for (const ch of dustChunks) {
      const pos = ch.mesh.geometry.attributes.position.array
      const idx = ch.mesh.geometry.index.array
      for (let i = 0; i < idx.length; i += 3) {
        const i0 = idx[i] * 3
        const i1 = idx[i + 1] * 3
        const i2 = idx[i + 2] * 3
        const minY = Math.min(pos[i0 + 1], pos[i1 + 1], pos[i2 + 1])
        const maxY = Math.max(pos[i0 + 1], pos[i1 + 1], pos[i2 + 1])
        // Vertical drop-skirt triangle drops by ~2.6m straight down along x=0
        if (maxY - minY > 1.8) {
          const mx = (pos[i0] + pos[i1] + pos[i2]) / 3
          const mz = (pos[i0 + 2] + pos[i1 + 2] + pos[i2 + 2]) / 3
          if (Math.hypot(mx - dust.center.x, mz - dust.center.z) < dust.novaHoleRadius - 0.5) {
            interiorSkirtTrisFound++
          }
        }
      }
    }

    // 8. Save/Load restores GPU craters cleanly, and clearBattlefieldCraters resets GPU craters + scatter!
    const saved = g.exportOpenWorldSave()!
    const savedCraterCount = saved.craters.length
    g.clearBattlefieldCraters()
    const gpuAfterClear = ow.terrain.activeGpuCraterCount
    const scatterRestoredAfterClear = sampleChunk.boulderDestroyed === null
    const reloadOk = g.loadOpenWorld(saved)
    run(4)
    const gpuAfterReload = ow.terrain.activeGpuCraterCount

    return {
      verIncremented: verAfterStamp > ver0,
      gpuCountFresh,
      heatFresh,
      heatAfterCool,
      mrpgCratered: mrpgRes.groundCratered,
      barrelCratered: barrelRes.groundCratered,
      mrpgDepth,
      barrelDepth,
      novaSlopeNonVertical,
      rubbleCountAfterHe,
      wtStreamed,
      otherWtDehydrated,
      wtCollapsesAdded,
      wtBeaconHidden,
      rbCollapsesAdded,
      ovCollapsesAdded,
      citadelTwCollapsed,
      scatterBouldersDestroyed: scatterHit.bouldersDestroyed,
      boulderColliderCleared,
      mortarCrateredBase,
      dustChunksChecked: dustChunks.length,
      interiorSkirtTrisFound,
      savedCraterCount,
      gpuAfterClear,
      scatterRestoredAfterClear,
      reloadOk,
      gpuAfterReload,
    }
  })

  expect(res.verIncremented).toBe(true)
  expect(res.gpuCountFresh).toBeGreaterThanOrEqual(3)
  expect(res.heatFresh).toBeGreaterThan(0.9)
  expect(res.heatAfterCool).toBeLessThan(res.heatFresh - 0.1)
  expect(res.mrpgCratered).toBe(true)
  expect(res.barrelCratered).toBe(true)
  expect(res.mrpgDepth).toBeGreaterThan(0.4)
  expect(res.barrelDepth).toBeGreaterThan(0.35)
  expect(res.novaSlopeNonVertical).toBe(true)
  expect(res.rubbleCountAfterHe).toBeGreaterThan(0)
  expect(res.wtStreamed).toBe(true)
  expect(res.otherWtDehydrated).toBe(true)
  expect(res.wtCollapsesAdded).toBeGreaterThanOrEqual(2)
  expect(res.wtBeaconHidden).toBe(true)
  expect(res.rbCollapsesAdded).toBeGreaterThanOrEqual(1)
  expect(res.ovCollapsesAdded).toBeGreaterThanOrEqual(1)
  expect(res.citadelTwCollapsed).toBe(true)
  expect(res.scatterBouldersDestroyed).toBeGreaterThanOrEqual(1)
  expect(res.boulderColliderCleared).toBe(true)
  expect(res.mortarCrateredBase).toBe(true)
  expect(res.dustChunksChecked).toBe(2)
  expect(res.interiorSkirtTrisFound).toBe(0)
  expect(res.savedCraterCount).toBeGreaterThan(0)
  expect(res.gpuAfterClear).toBe(0)
  expect(res.scatterRestoredAfterClear).toBe(true)
  expect(res.reloadOk).toBe(true)
  expect(res.gpuAfterReload).toBeGreaterThan(0)
})

test('playtest fixes: zero friendly pop-in (offscreen patrol spawns + drop-pod checkpoint garrisons), post-flare QRF commitment & exact rock/spire trimesh colliders', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const tfUrl = '/src/world/terrainField.ts'
    const { createSandbox, V, R, T }: typeof import('./harness') = await import(harnessUrl)
    const { sampleTerrainHeight }: typeof import('../src/world/terrainField') = await import(tfUrl)

    const g = await createSandbox()
    g.setSeed(8181)
    g.setMode('openworld')
    g.settings.god = true
    g.settings.patrolDensity = 'standard'
    g.settings.syndicateAggression = 'off'
    g.settings.corridorEvents = 'off'

    const ow = g.sector.openWorld!
    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }
    const teleport = (x: number, z: number) => {
      const y = g.nav.elevationAt(x, z) + 0.93
      g.player.setTranslation(new V(x, y, z), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.velocity.setScalar(0)
      g.look()
    }

    // ------------------------------------------------------------------
    // 1. Zero Friendly Patrol Pop-In Near Home FOB at Start of Game
    // ------------------------------------------------------------------
    const initialFriendlyPatrolIds = new Set(
      ow.director.squads.filter((s) => s.team === 'friendly' && s.kind === 'patrol').map((s) => s.id),
    )
    // Advance >18s while walking forward from Home FOB toward South Highway Blockade
    teleport(0, 392)
    run(260) // ~4.3s (past initial 3.0s patrolSpawnTimer)
    teleport(0, 372)
    run(260) // another ~4.3s
    const extraFriendlyPatrolsNearStart = ow.director.squads.filter(
      (s) => s.team === 'friendly' && s.kind === 'patrol' && !initialFriendlyPatrolIds.has(s.id),
    ).length

    // Once player moves >230m away from Home FOB, offscreen friendly patrols CAN spawn cleanly at Home FOB!
    teleport(0, 120)
    // Force next patrol spawn tick to fire promptly
    ;(ow.director as unknown as { patrolSpawnTimer: number }).patrolSpawnTimer = 0.05
    run(40)
    const offscreenFriendlyPatrols = ow.director.squads.filter(
      (s) => s.team === 'friendly' && s.kind === 'patrol' && !initialFriendlyPatrolIds.has(s.id),
    )
    const offscreenPatrolSpawnedFar =
      offscreenFriendlyPatrols.length >= 1 &&
      offscreenFriendlyPatrols.every((s) => !s.hydrated && Math.hypot(s.pos.x - 0, s.pos.z - 120) > 210)

    // Auto-picked Distress Flare respects horizon distance >= 225m so pinned allies never pop in front of player
    teleport(0, 390)
    run(4)
    g.spawnDistressFlare()
    const distressEv = ow.events.distressEvents[0]
    const distressDistFromPlayer = distressEv
      ? Math.hypot(distressEv.pos.x - 0, distressEv.pos.z - 390)
      : 0
    ow.events.clear()

    // ------------------------------------------------------------------
    // 2. Clearing Roadblock Deploys Checkpoint Garrison via Orbital Drop Pods (Zero Thin-Air Pop-In!)
    // ------------------------------------------------------------------
    const rbPoi = ow.director.getPoiState('poi_rb_south')!
    teleport(rbPoi.spec.x, rbPoi.spec.z + 18)
    run(8)
    for (const b of g.bots) {
      if (b.team === 'enemy' && b.ai.poiId === 'poi_rb_south' && b.anatomy.alive) {
        b.anatomy.alive = false
        b.hp = 0
      }
    }
    run(4) // 1–4 ticks right after clearing: MUST NOT have popped garrison bots into thin air!
    const rbGarrSq = ow.director.squads.find(
      (s) => s.team === 'friendly' && s.kind === 'garrison' && s.poiId === 'poi_rb_south',
    )
    const instantPopBots = g.bots.filter(
      (b) => b.team === 'friendly' && b.anatomy.alive && b.ai.poiId === 'poi_rb_south',
    ).length
    const rbDeployingViaPods =
      !!rbGarrSq &&
      rbGarrSq.deploying === true &&
      rbGarrSq.hydrated === false &&
      instantPopBots === 0 &&
      g.reinforcements.hasPendingPodsForSquad(rbGarrSq.id)

    // Step ~3.6s so Orbital Drop Pods streak down, slam & deploy the 2 checkpoint garrison soldiers!
    run(220)
    const deployedGarrBots = g.bots.filter(
      (b) => b.team === 'friendly' && b.anatomy.alive && b.ai.poiId === 'poi_rb_south',
    )
    const rbDeployedFromPods =
      !!rbGarrSq &&
      rbGarrSq.deploying === false &&
      rbGarrSq.hydrated === true &&
      deployedGarrBots.length === 2 &&
      deployedGarrBots.every((b) => b.ai.isGarrison === true)

    // Dehydrate (>265m) and return (<210m): garrison preserves isGarrison cleanly!
    teleport(0, 40)
    run(40)
    const rbDehydratedClean = !!rbGarrSq && !rbGarrSq.hydrated && g.bots.filter((b) => b.ai.poiId === 'poi_rb_south' && b.team === 'friendly').length === 0
    teleport(rbPoi.spec.x, rbPoi.spec.z + 18)
    run(40)
    const rehydratedGarrBots = g.bots.filter(
      (b) => b.team === 'friendly' && b.anatomy.alive && b.ai.poiId === 'poi_rb_south',
    )
    const rbRehydratedAsGarrison =
      !!rbGarrSq && rbGarrSq.hydrated && rehydratedGarrBots.length === 2 && rehydratedGarrBots.every((b) => b.ai.isGarrison)

    // ------------------------------------------------------------------
    // 3. Exact Rock & Spire TriMesh Colliders (Zero Invisible Cuboid Air Gaps + Decal Cleanup!)
    // ------------------------------------------------------------------
    const scatterPriv = ow.scatter as unknown as {
      chunks: Array<{
        mountedVisual: boolean
        mountedPhysics: boolean
        boulderMesh: import('three').InstancedMesh | null
        spireMesh: import('three').InstancedMesh | null
        boulders: Array<{
          id: number
          kind: 'boulder' | 'spire'
          instanceIndex: number
          x: number
          y: number
          z: number
          rx: number
          ry: number
          rz: number
          yaw: number
        }>
        colliders: (import('@dimforge/rapier3d-compat').Collider | null)[]
        boulderDestroyed: Uint8Array | null
      }>
    }

    // Find a mounted chunk with BOTH a tactical cover boulder and a sandstone spire
    let testBoulder: { ch: (typeof scatterPriv.chunks)[number]; idx: number } | null = null
    let testSpire: { ch: (typeof scatterPriv.chunks)[number]; idx: number } | null = null
    for (const ch of scatterPriv.chunks) {
      if (!ch.mountedPhysics || !ch.mountedVisual) continue
      for (let i = 0; i < ch.boulders.length; i++) {
        if (ch.boulderDestroyed?.[i] || !ch.colliders[i]) continue
        const b = ch.boulders[i]
        if (!testBoulder && b.kind === 'boulder' && b.rx >= 1.5 && b.ry >= 1.1) {
          testBoulder = { ch, idx: i }
        }
        if (!testSpire && b.kind === 'spire') {
          testSpire = { ch, idx: i }
        }
      }
    }

    let boulderIsTrimesh = false
    let spireIsTrimesh = false
    let boulderCornerNoPhantomHit = false
    let boulderVisualPhysicsExact = false
    let spireVisualPhysicsExact = false
    let apBlockedByThickBoulder = false
    let boulderDecalClearedOnBlast = false

    const gPriv = g as unknown as {
      rayEnvironment: (
        pos: InstanceType<typeof V>,
        dir: InstanceType<typeof V>,
        len: number,
      ) => { timeOfImpact: number; normal: { x: number; y: number; z: number }; collider: import('@dimforge/rapier3d-compat').Collider } | null
      applyStructuralDestruction: (center: InstanceType<typeof V>, radius: number, mode: 'he' | 'nova') => unknown
    }

    if (testBoulder && testBoulder.ch.boulderMesh) {
      const b = testBoulder.ch.boulders[testBoulder.idx]
      const col = testBoulder.ch.colliders[testBoulder.idx]!
      boulderIsTrimesh = col.shapeType() === R.ShapeType.TriMesh && ow.scatter.isScatterCollider(col.handle)

      // Make sure world matrices are up to date for Three.js Raycaster comparison
      testBoulder.ch.boulderMesh.updateMatrixWorld(true)
      const rc = new T.Raycaster()

      // A) Sweep a 5×5 grid of rays across the old cuboid's entire cross-section (center, shoulders & sharp
      //    upper corners up to y + 1.16*ry): visual Three.js InstancedMesh and Rapier TriMesh MUST agree on
      //    100% of rays (zero phantom invisible-box hits & sub-2cm hit parity), with empty-air corner rays passing cleanly!
      const cosY = Math.cos(b.yaw)
      const sinY = Math.sin(b.yaw)
      const rayDirOver = new V(cosY, 0, -sinY).normalize()
      let silhouetteMismatches = 0
      let emptyAirCornerMisses = 0
      let maxSurfaceErr = 0
      const lateralFracs = [-0.68, -0.34, 0, 0.34, 0.68]
      const heightFracs = [0.28, 0.55, 0.82, 1.02, 1.15]
      for (const lf of lateralFracs) {
        for (const hf of heightFracs) {
          const lat = lf * b.rz
          const ryPt = b.y + hf * b.ry
          const origin = new V(
            b.x + sinY * lat - cosY * 8,
            ryPt,
            b.z + cosY * lat + sinY * 8,
          )
          rc.set(origin, rayDirOver)
          rc.far = 16
          const vHit = rc
            .intersectObject(testBoulder.ch.boulderMesh, false)
            .find((h) => h.instanceId === b.instanceIndex)
          const pHit = col.castRayAndGetNormal(new R.Ray(origin, rayDirOver), 16, true)
          if (Boolean(vHit) !== Boolean(pHit)) {
            silhouetteMismatches++
          } else if (!vHit && !pHit) {
            emptyAirCornerMisses++
          } else if (vHit && pHit) {
            const pPt = origin.clone().addScaledVector(rayDirOver, pHit.timeOfImpact)
            const err = vHit.point.distanceTo(pPt)
            if (err > maxSurfaceErr) maxSurfaceErr = err
          }
        }
      }
      boulderCornerNoPhantomHit =
        silhouetteMismatches === 0 && emptyAirCornerMisses >= 4 && maxSurfaceErr < 0.02

      // B) Direct ray into visible boulder center: visual Three.js InstancedMesh hit & Rapier TriMesh hit
      //    must match to sub-centimeter precision (< 0.02m) with identical surface normal!
      const centerTarget = new V(b.x, b.y + b.ry * 0.45, b.z)
      const rayStartDirect = new V(b.x + 10, centerTarget.y, b.z)
      const rayDirDirect = new V(-1, 0, 0)
      rc.set(rayStartDirect, rayDirDirect)
      rc.far = 20
      const visHitDirect = rc
        .intersectObject(testBoulder.ch.boulderMesh, false)
        .find((h) => h.instanceId === b.instanceIndex)
      const physHitDirect = col.castRayAndGetNormal(new R.Ray(rayStartDirect, rayDirDirect), 20, true)
      if (visHitDirect && physHitDirect) {
        const physPt = rayStartDirect.clone().addScaledVector(rayDirDirect, physHitDirect.timeOfImpact)
        const distErr = visHitDirect.point.distanceTo(physPt)
        const physNorm = new V(physHitDirect.normal.x, physHitDirect.normal.y, physHitDirect.normal.z).normalize()
        const visNorm = visHitDirect.face
          ? visHitDirect.face.normal
              .clone()
              .transformDirection(
                new T.Matrix4().fromArray(
                  (testBoulder.ch.boulderMesh.instanceMatrix.array as Float32Array),
                  b.instanceIndex * 16,
                ),
              )
              .normalize()
          : physNorm
        boulderVisualPhysicsExact = distErr < 0.02 && Math.abs(physNorm.dot(visNorm)) > 0.98
      }

      // C) TriMesh chord-thickness check for barrier-piercing weapons:
      //    entering the boulder's front face and casting forward inside must hit the true far rock face
      //    (multi-meter chord > 0.8*rx, NOT <5mm grazing paper!), while P-42 (8.5m AP budget) punches through cleanly!
      if (physHitDirect) {
        const entryPt = rayStartDirect.clone().addScaledVector(rayDirDirect, physHitDirect.timeOfImpact)
        const insidePt = entryPt.clone().addScaledVector(rayDirDirect, 0.005)
        const shortExit = col.castRayAndGetNormal(new R.Ray(insidePt, rayDirDirect), 0.5, false)
        const fullExit = col.castRayAndGetNormal(new R.Ray(insidePt, rayDirDirect), 12.0, false)
        apBlockedByThickBoulder =
          shortExit === null && fullExit !== null && fullExit.timeOfImpact > b.rx * 0.8
      }

      // D) Firing VX-07 stamps a decal owned by the boulder handle; blasting the boulder purges it cleanly!
      teleport(b.x + b.rx + 4.5, b.z)
      run(2)
      g.selectWeapon('vx07')
      run(16)
      const aimVec = centerTarget.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, aimVec.y)))
      g.yaw = Math.atan2(-aimVec.x, -aimVec.z)
      g.look()
      g.key('Fire')
      run(2)
      g.keys.delete('Fire')
      const fxPriv = g.fx as unknown as {
        decalCount: number
        decalStates: { hidden: boolean; ownerId: number }[]
      }
      const countOwned = (id: number) => {
        let n = 0
        for (let i = 0; i < fxPriv.decalCount; i++) {
          const st = fxPriv.decalStates[i]
          if (!st.hidden && st.ownerId === id) n++
        }
        return n
      }
      const bHandle = col.handle
      const ownedBeforeBlast = countOwned(bHandle)
      gPriv.applyStructuralDestruction(new V(b.x, sampleTerrainHeight(b.x, b.z) + 0.3, b.z), 6.0, 'nova')
      const ownedAfterBlast = countOwned(bHandle)
      boulderDecalClearedOnBlast =
        ownedBeforeBlast >= 1 && ownedAfterBlast === 0 && !ow.scatter.isScatterCollider(bHandle)
    }

    if (testSpire && testSpire.ch.spireMesh) {
      const s = testSpire.ch.boulders[testSpire.idx]
      const col = testSpire.ch.colliders[testSpire.idx]!
      spireIsTrimesh = col.shapeType() === R.ShapeType.TriMesh && ow.scatter.isScatterCollider(col.handle)
      testSpire.ch.spireMesh.updateMatrixWorld(true)
      const rc = new T.Raycaster()
      const rayStartSpire = new V(s.x + 14, s.y + 1.8, s.z)
      const rayDirSpire = new V(-1, 0, 0)
      rc.set(rayStartSpire, rayDirSpire)
      rc.far = 28
      const visSpire = rc
        .intersectObject(testSpire.ch.spireMesh, false)
        .find((h) => h.instanceId === s.instanceIndex)
      const physSpire = col.castRayAndGetNormal(new R.Ray(rayStartSpire, rayDirSpire), 28, true)
      if (visSpire && physSpire) {
        const physPt = rayStartSpire.clone().addScaledVector(rayDirSpire, physSpire.timeOfImpact)
        spireVisualPhysicsExact = visSpire.point.distanceTo(physPt) < 0.02
      }
    }

    // ------------------------------------------------------------------
    // 4. Sector 06 Territory QRF: Post-Flare Caller Kill Still Dispatches Gunship!
    // ------------------------------------------------------------------
    g.setMode('openworld')
    g.settings.god = true
    g.settings.hostile = true
    g.settings.enemyReinforcements = 'missions'
    const dustBase = g.territory.getBase('dustgate')!
    teleport(dustBase.spec.center.x, dustBase.spec.center.z + 20)
    run(10)
    dustBase.alerted = true
    dustBase.qrfCooldown = 0
    dustBase.baseLost = false
    // Thin Dustgate defenders down to 2 so QRF triggers immediately
    const dustEnemies = g.bots.filter((b) => b.team === 'enemy' && b.anatomy.alive && b.ai.baseId === 'dustgate')
    for (let i = 2; i < dustEnemies.length; i++) {
      dustEnemies[i].anatomy.alive = false
      dustEnemies[i].hp = 0
    }
    const reinfPriv = g.reinforcements as unknown as {
      flare: { active: boolean }
      prepBeacon: { active: boolean }
    }
    run(10)
    const terrCallerIdx = g.territory.qrfCallerBotIdx
    const terrPrepBeforeFlare = terrCallerIdx >= 0 && reinfPriv.prepBeacon.active && !reinfPriv.flare.active
    const qrfDispatchedBefore = g.reinforcements.enemyQrfDispatched
    for (let t = 0; t < 240 && !reinfPriv.flare.active; t++) g.tick()
    const terrFlareLaunched =
      reinfPriv.flare.active &&
      !reinfPriv.prepBeacon.active &&
      g.reinforcements.enemyQrfDispatched === qrfDispatchedBefore + 1
    // Immediately kill the caller right after the flare launches -> flare stays lit & gunship still arrives!
    if (terrCallerIdx >= 0 && g.bots[terrCallerIdx]) {
      g.bots[terrCallerIdx].anatomy.alive = false
      g.bots[terrCallerIdx].hp = 0
    }
    run(6)
    const terrFlareSurvivesKill = reinfPriv.flare.active && g.reinforcements.activeGunshipCount >= 1
    const enemiesBeforeDrop = g.bots.filter((b) => b.team === 'enemy' && b.anatomy.alive).length
    run(220)
    const terrQrfLandedAfterKill =
      g.bots.filter((b) => b.team === 'enemy' && b.anatomy.alive).length > enemiesBeforeDrop

    return {
      extraFriendlyPatrolsNearStart,
      offscreenPatrolSpawnedFar,
      distressDistFromPlayer,
      rbDeployingViaPods,
      rbDeployedFromPods,
      rbDehydratedClean,
      rbRehydratedAsGarrison,
      boulderIsTrimesh,
      spireIsTrimesh,
      boulderCornerNoPhantomHit,
      boulderVisualPhysicsExact,
      spireVisualPhysicsExact,
      apBlockedByThickBoulder,
      boulderDecalClearedOnBlast,
      terrPrepBeforeFlare,
      terrFlareLaunched,
      terrFlareSurvivesKill,
      terrQrfLandedAfterKill,
    }
  })

  expect(res.extraFriendlyPatrolsNearStart).toBe(0)
  expect(res.offscreenPatrolSpawnedFar).toBe(true)
  expect(res.distressDistFromPlayer).toBeGreaterThanOrEqual(220)
  expect(res.rbDeployingViaPods).toBe(true)
  expect(res.rbDeployedFromPods).toBe(true)
  expect(res.rbDehydratedClean).toBe(true)
  expect(res.rbRehydratedAsGarrison).toBe(true)
  expect(res.boulderIsTrimesh).toBe(true)
  expect(res.spireIsTrimesh).toBe(true)
  expect(res.boulderCornerNoPhantomHit).toBe(true)
  expect(res.boulderVisualPhysicsExact).toBe(true)
  expect(res.spireVisualPhysicsExact).toBe(true)
  expect(res.apBlockedByThickBoulder).toBe(true)
  expect(res.boulderDecalClearedOnBlast).toBe(true)
  expect(res.terrPrepBeforeFlare).toBe(true)
  expect(res.terrFlareLaunched).toBe(true)
  expect(res.terrFlareSurvivesKill).toBe(true)
  expect(res.terrQrfLandedAfterKill).toBe(true)
})

test('Sector 06 Omnimatter 5-act base reconstruction VFX: real-geometry mirroring, rubble dissolve & cancel restore, Nova pit player safety lift, Act 5 boost-back cleanup & audio DSP', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const audioDspUrl = '/src/audioDsp.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { synthFabComplete, synthFabSpireDeploy, synthNaniteWeavePulse }: typeof import('../src/audioDsp') =
      await import(audioDspUrl)

    const g = await createSandbox()
    g.setSeed(9660)
    g.setMode('openworld')
    g.settings.god = true
    g.settings.freeSandboxRepairs = true
    g.settings.syndicateAggression = 'off'
    g.settings.patrolDensity = 'off'
    g.settings.corridorEvents = 'off'
    g.toggleHostile(false)

    const ow = g.sector.openWorld!
    const runSec = (sec: number) => {
      const n = Math.max(1, Math.round(sec * 60))
      for (let i = 0; i < n; i++) g.tick()
    }

    // 1. JDAM Ruin Rebuild: rubble hides during reclamation dissolve AND restores cleanly if aborted mid-rebuild!
    const dustCell = ow.streamer.getBase('dustgate')!
    ow.updateStreaming(new V(dustCell.center.x, dustCell.padY, dustCell.center.z + 32), undefined, new Set(['dustgate']), true)
    g.player.setTranslation(new V(dustCell.center.x, dustCell.padY + 1.0, dustCell.center.z + 32), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.runDirectorAction('dustgate', 'crater_jdam')
    runSec(0.1)
    const ruinsVisibleBefore = dustCell.ruinsRoot.visible
    const startedJdam = g.startBaseRepair('dustgate')
    runSec(3.0) // Act 2 (~21% of 14s): rubble dissolve active, repair root mounted with mirrored geometry!
    const repairChildrenActive = ow.repair.root.children.length
    const ruinsHiddenMidRebuild = !dustCell.ruinsRoot.visible
    // Abort mid-rebuild -> JDAM ruins must immediately become visible again & repair root empties!
    ow.repair.cancelJob('dustgate')
    const ruinsRestoredOnCancel = dustCell.ruinsRoot.visible
    const repairChildrenAfterCancel = ow.repair.root.children.length

    // 2. Nova Crater Rebuild with player standing INSIDE the obsidian crater pit watching -> safe lift onto pad on completion!
    g.runDirectorAction('dustgate', 'crater_nova')
    runSec(0.1)
    const pitPos = new V(dustCell.center.x, dustCell.padY - dustCell.novaDepth + 1.0, dustCell.center.z)
    g.player.setTranslation(pitPos, true)
    g.world.propagateModifiedBodyPositionsToColliders()
    const startedNova = g.startBaseRepair('dustgate')
    const job = ow.repair.getActiveJob('dustgate')!
    // Fast-forward cleanly through Acts 1 -> 4 -> Completion Lock-In
    runSec(job.duration + 0.15)
    const activeJobRightAfterDone = ow.repair.getActiveJob('dustgate')
    const playerYAfterNovaRebuild = g.player.translation().y
    const finishingActiveRightAfterDone = ow.repair.root.children.length > 0

    // 3. Let Act 5 Orbital Boost-Back & Plinth IP-Denial Reclamation finish -> ZERO leaked children under ow.repair.root!
    runSec(2.6)
    const repairChildrenAfterBoostBack = ow.repair.root.children.length
    const baseIntactAfterRebuild = !dustCell.cratered && dustCell.intactRoot.visible && dustCell.ownership === 'friendly'

    // 4. Spatial Repair Audio DSP synthesis sanity check (finite, non-silent buffers)
    const checkBuf = (buf: Float32Array) => {
      let peak = 0
      for (let i = 0; i < buf.length; i++) {
        if (!Number.isFinite(buf[i])) return -1
        const a = Math.abs(buf[i])
        if (a > peak) peak = a
      }
      return peak
    }
    const deployPeak = checkBuf(synthFabSpireDeploy(44100))
    const weavePeak = checkBuf(synthNaniteWeavePulse(44100, 0))
    const completePeak = checkBuf(synthFabComplete(44100))

    return {
      ruinsVisibleBefore,
      startedJdam,
      repairChildrenActive,
      ruinsHiddenMidRebuild,
      ruinsRestoredOnCancel,
      repairChildrenAfterCancel,
      startedNova,
      activeJobClearedImmediately: !activeJobRightAfterDone,
      playerLiftedOntoPad: playerYAfterNovaRebuild >= dustCell.padY + 0.75,
      finishingActiveRightAfterDone,
      repairChildrenAfterBoostBack,
      baseIntactAfterRebuild,
      deployPeak,
      weavePeak,
      completePeak,
    }
  })

  expect(res.ruinsVisibleBefore).toBe(true)
  expect(res.startedJdam).toBe(true)
  expect(res.repairChildrenActive).toBe(1)
  expect(res.ruinsHiddenMidRebuild).toBe(true)
  expect(res.ruinsRestoredOnCancel).toBe(true)
  expect(res.repairChildrenAfterCancel).toBe(0)
  expect(res.startedNova).toBe(true)
  expect(res.activeJobClearedImmediately).toBe(true)
  expect(res.playerLiftedOntoPad).toBe(true)
  expect(res.finishingActiveRightAfterDone).toBe(true)
  expect(res.repairChildrenAfterBoostBack).toBe(0)
  expect(res.baseIntactAfterRebuild).toBe(true)
  expect(res.deployPeak).toBeGreaterThan(0.1)
  expect(res.weavePeak).toBeGreaterThan(0.1)
  expect(res.completePeak).toBeGreaterThan(0.1)
})

test('Sector 06 Combat & Autonomous Aegis Commander overhaul: 0 turrets/mortars, larger garrisons, Clone-Fab Reactor reserve/QRF cripple, lore-true POIs & Autonomous Aegis assault/raid-defense/auto-capture', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const tfUrl = '/src/world/terrainField.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { OPEN_WORLD_MINOR_POIS, OPEN_WORLD_CORRIDOR_LANDMARKS }: typeof import('../src/world/terrainField') =
      await import(tfUrl)

    const g = await createSandbox()
    g.setSeed(2027)
    g.setMode('openworld')
    g.settings.god = true
    g.settings.hostile = true
    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
    }
    const teleport = (x: number, z: number, yaw = 0) => {
      const y = g.nav.elevationAt(x, z) + 0.93
      g.player.setTranslation({ x, y, z }, true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.velocity.setScalar(0)
      g.yaw = yaw
      g.pitch = 0
      g.tick()
    }

    const ow = g.sector.openWorld!
    const sh = g.sector.stronghold!

    // 1. Zero turrets in Sector 06, zero loot/salvage/mortar terminals, and scaled-up garrisons across all 3 tiers!
    const turretCount = sh.turrets.length
    const noLootOrMortarTerminals = g.sector.terminals!.every((t) => t.id !== 'salvage' && t.id !== 'mortar')
    const noMortarLandmarks = OPEN_WORLD_CORRIDOR_LANDMARKS.every((l) => l.kind !== ('mortar_battery' as string))
    const dustSpec = g.territory.getBase('dustgate')!.spec
    const valkSpec = g.territory.getBase('valkyrie')!.spec
    const ironSpec = g.territory.getBase('ironworks')!.spec
    const overSpec = g.territory.getBase('overlord')!.spec
    const garrisonCounts = {
      t1Init: dustSpec.initialBots.length,
      t1Res: dustSpec.reserveBots.length,
      t2RelayInit: valkSpec.initialBots.length,
      t2DepotInit: ironSpec.initialBots.length,
      t3Init: overSpec.initialBots.length,
      t3Res: overSpec.reserveBots.length,
    }

    // 2. Sensor Post destruction grants 90s Wideband Recon + OM (zero crate looting)
    const sensorPoi = OPEN_WORLD_MINOR_POIS.find((p) => p.kind === 'sensor_post')!
    teleport(sensorPoi.x, sensorPoi.z + 9)
    run(6)
    const sensorCell = ow.streamer.getPoi(sensorPoi.id)!
    const reconBefore = ow.director.hasWidebandRecon(g.territory)
    ;(g as unknown as { damageStrongholdBlast: (c: Vec, r: number, w: string, d?: number) => void }).damageStrongholdBlast(
      sensorCell.targetCorePos!,
      7,
      'he_grenade',
      240,
    )
    run(3)
    const sensorDestroyedGrantsRecon =
      sensorCell.targetDestroyed && !reconBefore && ow.director.hasWidebandRecon(g.territory) && ow.director.tempReconTimer > 60

    // 3. Clone-Fab Reactor (`power`) destruction halves base reserves!
    const ironBase = g.territory.getBase('ironworks')!
    teleport(ironBase.spec.center.x, ironBase.spec.center.z + 20)
    run(6)
    const ironCloneFab = sh.getBaseSubsystem('ironworks', 'power')!
    const cloneFabLabelOk = ironCloneFab.shortLabel === 'CLONE-FAB'
    sh.damageSubsystem(ironCloneFab, 500)
    const cloneFabOffline = !sh.isBaseCloneFabOnline('ironworks')
    const enemiesBeforeReserves = g.activeEnemyCount()
    ;(g as unknown as { spawnTerritoryBaseReserves: (id: string) => void }).spawnTerritoryBaseReserves('ironworks')
    const reservesSpawnedWhenCrippled = g.activeEnemyCount() - enemiesBeforeReserves

    // 4. Blackridge ELITE GARRISONS perk
    g.runDirectorAction('blackridge', 'flip_friendly')
    const elitePerkActive = ow.director.getPerks(g.territory).eliteGarrisons

    // 5. Autonomous Aegis Commander: frontline resolution + offscreen tug-of-war capture of weakened base!
    const front = ow.director.resolveAegisFront(g.territory)
    const frontResolved = !!front && front.targetBaseId === 'dustgate'
    // Weaken dehydrated Dustgate down to 2 defenders offscreen & let an Aegis Assault squad arrive -> autonomous capture!
    teleport(-400, -350) // far from Dustgate so Dustgate is cleanly dehydrated
    run(10)
    ;(
      g as unknown as {
        baseGarrisonSnapshots: Map<string, { team: string; roles: string[]; alerted: boolean }>
      }
    ).baseGarrisonSnapshots.set('dustgate', { team: 'enemy', roles: ['rifleman', 'heavy'], alerted: true })
    const assaultSq = ow.director.spawnAegisAssaultSquad('fob_home', 'dustgate', ['heavy', 'heavy', 'marksman', 'grenadier', 'medic'], 0.96)!
    assaultSq.routeIdx = assaultSq.route.length - 1
    assaultSq.pos.set(dustSpec.center.x, dustSpec.center.y, dustSpec.center.z + 3)
    run(45) // > 0.45s director tick -> squad arrives & captures weakened Dustgate autonomously!
    const offscreenAutoCaptured = g.territory.getBase('dustgate')?.status === 'captured'

    // 6. Autonomous Aegis Raid Auto-Defense: raid on captured Dustgate automatically scrambles friendly drop pods after 5s!
    const raidStarted = g.triggerTerritoryCounterRaid('dustgate')
    const pendingBefore = g.reinforcements.pendingFriendlyDeployCount
    run(340) // ~5.6s > 5.0s raid auto-defense delay
    const autoDefensePodsDispatched =
      raidStarted &&
      (g.reinforcements.pendingFriendlyDeployCount > pendingBefore ||
        (g as unknown as { aegisRaidDefenseDispatchedFor: string | null }).aegisRaidDefenseDispatchedFor === 'dustgate')

    // 7. Hydrated Autonomous Friendly Core Capture (Aegis troops holding a cleared hostile Core auto-capture without player!)
    const saltBase = g.territory.getBase('saltwind')!
    teleport(saltBase.spec.center.x, saltBase.spec.center.z + 45) // stay 45m outside Core tether!
    run(6)
    // Clear all enemies at Saltwind and place 3 friendly Aegis troopers directly on Saltwind Core
    for (let i = 0; i < g.bots.length; i++) {
      if (g.bots[i].team === 'enemy' && g.bots[i].anatomy.alive) {
        g.bots[i].anatomy.alive = false
        g.bots[i].hp = 0
      }
    }
    for (let k = 0; k < 3; k++) {
      g.addBot(saltBase.spec.corePos.x + (k - 1) * 1.5, saltBase.spec.corePos.z + 1.2, 'heavy', g.bots.length, {
        y: saltBase.spec.corePos.y,
        team: 'friendly',
        alertState: 'alert',
        isReinforcement: true,
      })
    }
    run(12)
    const friendlyAutoCaptureStarted = saltBase.status === 'capturing' && saltBase.captureProgress > 0

    // 8. One-click Join Frontline Battle hot-drop works cleanly
    const joinFrontOk = g.joinFrontlineBattle()

    return {
      turretCount,
      noLootOrMortarTerminals,
      noMortarLandmarks,
      garrisonCounts,
      sensorDestroyedGrantsRecon,
      cloneFabLabelOk,
      cloneFabOffline,
      reservesSpawnedWhenCrippled,
      fullIronReserves: ironSpec.reserveBots.length,
      elitePerkActive,
      frontResolved,
      offscreenAutoCaptured,
      autoDefensePodsDispatched,
      friendlyAutoCaptureStarted,
      joinFrontOk,
    }
  })

  expect(res.turretCount).toBe(0)
  expect(res.noLootOrMortarTerminals).toBe(true)
  expect(res.noMortarLandmarks).toBe(true)
  expect(res.garrisonCounts.t1Init).toBe(7)
  expect(res.garrisonCounts.t1Res).toBe(5)
  expect(res.garrisonCounts.t2RelayInit).toBe(9)
  expect(res.garrisonCounts.t2DepotInit).toBe(9)
  expect(res.garrisonCounts.t3Init).toBe(12)
  expect(res.garrisonCounts.t3Res).toBe(10)
  expect(res.sensorDestroyedGrantsRecon).toBe(true)
  expect(res.cloneFabLabelOk).toBe(true)
  expect(res.cloneFabOffline).toBe(true)
  expect(res.reservesSpawnedWhenCrippled).toBeLessThan(res.fullIronReserves)
  expect(res.elitePerkActive).toBe(true)
  expect(res.frontResolved).toBe(true)
  expect(res.offscreenAutoCaptured).toBe(true)
  expect(res.autoDefensePodsDispatched).toBe(true)
  expect(res.friendlyAutoCaptureStarted).toBe(true)
  expect(res.joinFrontOk).toBe(true)
})
