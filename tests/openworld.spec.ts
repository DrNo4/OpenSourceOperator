import { expect, test } from '@playwright/test'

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

    // 1. Mount Sector 06 (Redrock Expanse)
    g.setMode('openworld')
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

    // Salvage Crashed Aegis Drop Pod
    const podPoi = OPEN_WORLD_MINOR_POIS.find((p) => p.kind === 'crashed_pod')!
    const podCell = ow.streamer.getPoi(podPoi.id)!
    const suppliesBeforeSalvage = g.territory.warSupplies
    teleport(podCell.salvagePos!.x, podCell.salvagePos!.z + 1.4, 0)
    run(3)
    const salvageOk = g.interactTerminal({
      id: 'salvage',
      poiId: podPoi.id,
      pos: podCell.salvagePos!,
      radius: 4,
      label: 'SALVAGE',
    })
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
      !!ow.director.getPoiState(podPoi.id)?.salvaged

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
      suppliesGained: suppliesAfterSalvage - suppliesBeforeSalvage,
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
  expect(res.capWithIronworks).toBe(36)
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

  // Click viewport to enter play, open Sector Menu via [M], deploy Sector 06 via [6]
  await page.click('#viewport')
  await page.keyboard.press('KeyM')
  await expect(page.locator('#levelMenu')).toBeVisible()
  await expect(page.locator('.levelCard[data-sector="openworld"]')).toBeVisible()
  await page.keyboard.press('Digit6')
  await expect(page.locator('#location')).toContainText('REDROCK EXPANSE')
  await expect(page.locator('#miniRadarWrap')).toBeVisible()
  await expect(page.locator('#thrusterRow')).toBeVisible()

  // Open [Tab] Strategic World Map and verify Base Inspector + Director controls work!
  await page.keyboard.press('Tab')
  await expect(page.locator('#tacticalMapOverlay')).toBeVisible()
  await expect(page.locator('#tmapInspector')).toBeVisible()
  await expect(page.locator('#tiDirFlipAegis')).toBeVisible()

  // Click Director Flip -> Aegis and verify Territory Control % rises!
  await page.click('#tiDirFlipAegis')
  await expect(page.locator('#tmapTerritoryStats')).not.toContainText('CONTROL 0%')

  // Save World from Map bar & close map cleanly
  await page.click('#tmapSaveBtn')
  await page.click('#tmapClose')
  await expect(page.locator('#tacticalMapOverlay')).toBeHidden()

  expect(errors).toEqual([])
})
