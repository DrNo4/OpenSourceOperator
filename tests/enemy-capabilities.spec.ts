import { expect, test } from '@playwright/test'
import { pathToFileURL } from 'node:url'

test('enemy capability overhaul: real bullet velocity across threat tiers, rockets, Jedi Lightsaber rocket deflect, weapon combos & Sector 03 anti-sniper response', async ({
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
    const gAny = g as unknown as {
      shots: {
        vel: InstanceType<typeof V>
        owner?: unknown
        damage?: number
        kind?: string
        deflected?: boolean
      }[]
      spawnRocket: (b: (typeof g.bots)[number], target: InstanceType<typeof V>) => void
    }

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

    // ------------------------------------------------------------------------
    // 1. THREAT TIERS & "BULLETS ARE BULLETS" HIGH-VELOCITY BALLISTICS
    // ------------------------------------------------------------------------
    const defaultTier = g.settings.threatTier
    g.setThreatTier('garrison')
    const garrisonCfg = {
      damage: g.settings.enemyDamage,
      shotSpeed: g.settings.enemyShotSpeed,
      fireRate: g.settings.enemyFireRate,
      rockets: g.settings.enemyRockets,
      combos: g.settings.enemyCombos,
    }
    // Even on Tier 1 (Garrison / Easy), rifle bullets fly at true real-bullet velocity (>70 m/s)!
    g.rebuildSquad('rifleman')
    g.bots[0].body.setTranslation(new V(0, 0.99, 1.0), true)
    g.bots[0].fire = 0.02
    g.settings.hostile = true
    g.settings.god = true
    let tier1RifleSpeed = 0
    for (let i = 0; i < 45; i++) {
      g.tick()
      const s = gAny.shots.find((sh) => sh.owner === g.bots[0].body)
      if (s) {
        tier1RifleSpeed = s.vel.length()
        break
      }
    }

    // Tier 3 (Super Soldier) Marksman AMR fires hyper-velocity >130 m/s sniper rounds
    g.setThreatTier('supersoldier')
    g.rebuildSquad('marksman')
    g.bots[0].body.setTranslation(new V(0, 0.99, -4.0), true)
    g.bots[0].fire = 0.02
    g.settings.hostile = true
    let marksmanAmrSpeed = 0
    let marksmanKind = ''
    for (let i = 0; i < 95; i++) {
      g.tick()
      const s = gAny.shots.find((sh) => sh.owner === g.bots[0].body)
      if (s) {
        marksmanAmrSpeed = s.vel.length()
        marksmanKind = s.kind ?? ''
        break
      }
    }

    // Compare exposed lethality: Tier 4 Citadel hits significantly harder than Tier 1 Garrison
    const measureDamageTaken = (tier: 'garrison' | 'citadel') => {
      g.reset()
      g.setThreatTier(tier)
      g.rebuildSquad('rifleman')
      g.bots[0].body.setTranslation(new V(0, 0.99, 5.5), true)
      g.bots[0].fire = 0.02
      for (let i = 1; i < g.bots.length; i++) g.bots[i].fire = 99
      g.settings.god = false
      g.settings.hostile = true
      let minPool = 160
      for (let i = 0; i < 110; i++) {
        g.tick()
        minPool = Math.min(minPool, g.health + g.armor)
      }
      return 160 - minPool
    }
    const garrisonDmgSample = measureDamageTaken('garrison')
    const citadelDmgSample = measureDamageTaken('citadel')

    // ------------------------------------------------------------------------
    // 2. ROCKETS: WINDUP TELEGRAPH, LAUNCH, STAGGER CANCEL, INTERCEPT & JEDI SABER DEFLECT
    // ------------------------------------------------------------------------
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('heavy')
    g.settings.god = true
    g.bots[0].body.setTranslation(new V(0, 0.99, -2.5), true)
    g.bots[0].ai.rocketCooldown = 0.02
    g.bots[0].fire = 5.0
    for (let i = 1; i < g.bots.length; i++) {
      g.bots[i].fire = 99
      g.bots[i].ai.rocketCooldown = 99
    }
    g.settings.hostile = true
    let sawRocketWindup = false
    let heavyLaunchedRocket = false
    for (let i = 0; i < 85; i++) {
      g.tick()
      if (g.bots[0].ai.rocketWindup > 0) sawRocketWindup = true
      if (g.rockets.length > 0) {
        heavyLaunchedRocket = true
        break
      }
    }

    // Mid-air firearm interception of incoming rocket
    const rkToShoot = g.rockets[0]
    g.selectWeapon('vx07')
    run(1)
    let rocketShotDown = false
    if (rkToShoot) {
      aim(rkToShoot.pos)
      g.key('Fire')
      run(1)
      g.release()
      rocketShotDown = g.rocketsIntercepted >= 1 && g.rockets.length === 0
    }

    // Staggering a rocket launcher bot mid-windup cleanly cancels the launch
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('heavy')
    g.settings.god = true
    g.bots[0].body.setTranslation(new V(0, 0.99, 2.0), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.bots[0].ai.rocketCooldown = 0.01
    g.bots[0].fire = 5.0
    for (let i = 1; i < g.bots.length; i++) {
      g.bots[i].fire = 99
      g.bots[i].ai.rocketCooldown = 99
    }
    g.settings.hostile = true
    let windupCancelledByStagger = false
    for (let i = 0; i < 40; i++) {
      g.tick()
      if (g.bots[0].ai.rocketWindup > 0) {
        const bp = g.bots[0].body.translation()
        aim(new V(bp.x, bp.y + 0.36, bp.z)) // Heavy armored chest plate hit staggers & cancels launch!
        g.key('Fire')
        run(1)
        g.release()
        windupCancelledByStagger = g.bots[0].ai.rocketWindup === 0
        break
      }
    }

    // Jedi Solaris Lightsaber Guard REDIRECTS incoming rocket right back at the shooter!
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('grenadier')
    g.selectWeapon('saber')
    g.settings.god = true
    g.settings.hostile = true
    g.bots[0].body.setTranslation(new V(0, 0.99, 2.0), true)
    for (const b of g.bots) {
      b.fire = 99
      b.ai.grenadeCooldown = 99
      b.ai.rocketCooldown = 99
    }
    run(12)
    aim(new V(0, 1.35, 2.0))
    gAny.spawnRocket(g.bots[0], g.eye.clone())
    g.key('AltFire')
    let saberDeflectedRocket = false
    let redirectedRocketKilledBot = false
    for (let i = 0; i < 75; i++) {
      g.tick()
      if (g.rocketsDeflected > 0) saberDeflectedRocket = true
      if (saberDeflectedRocket && !g.bots[0].anatomy.alive) {
        redirectedRocketKilledBot = true
        break
      }
    }
    g.release()

    // Jedi Solaris Lightsaber SLASH redirects an incoming rocket in mid-air!
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('grenadier')
    g.selectWeapon('saber')
    g.settings.god = true
    g.settings.hostile = true
    g.bots[0].body.setTranslation(new V(0, 0.99, 10.5), true)
    for (const b of g.bots) {
      b.fire = 99
      b.ai.grenadeCooldown = 99
      b.ai.rocketCooldown = 99
    }
    run(10)
    aim(new V(0, 1.45, 10.5))
    gAny.spawnRocket(g.bots[0], g.eye.clone())
    let slashRedirectedRocket = false
    for (let i = 0; i < 30; i++) {
      g.tick()
      if (g.rockets[0] && g.rockets[0].pos.distanceTo(g.eye) < 2.6) {
        aim(g.rockets[0].pos)
        g.key('Fire')
        run(1)
        g.release()
        if (g.rocketsDeflected > 0) {
          slashRedirectedRocket = true
          break
        }
      }
    }

    // ------------------------------------------------------------------------
    // 3. SUPER SOLDIER WEAPON COMBOS: RECON SHOTGUN, MEDIC THERMAL, MARKSMAN SIDEARM, COMBAT DASH
    // ------------------------------------------------------------------------
    // A) Recon CQB Auto-Shotgun (5 pellets inside <11.5m)
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('recon')
    g.settings.god = true
    g.bots[0].body.setTranslation(new V(0, 0.99, 7.2), true)
    g.bots[0].fire = 0.02
    for (let i = 1; i < g.bots.length; i++) g.bots[i].fire = 99
    g.settings.hostile = true
    let reconShotgunPellets = 0
    for (let i = 0; i < 40; i++) {
      g.tick()
      const pellets = gAny.shots.filter((s) => s.owner === g.bots[0].body && s.kind === 'pellet')
      if (pellets.length >= 5) {
        reconShotgunPellets = pellets.length
        break
      }
    }

    // B) Field Medic Thermal Plasma Carbine (melts armor 1.45x faster!)
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('medic')
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.5), true)
    g.bots[0].fire = 0.02
    for (let i = 1; i < g.bots.length; i++) g.bots[i].fire = 99
    g.settings.god = false
    g.settings.hostile = true
    let medicFiredThermal = false
    for (let i = 0; i < 45; i++) {
      g.tick()
      if (gAny.shots.some((s) => s.owner === g.bots[0].body && s.kind === 'thermal')) {
        medicFiredThermal = true
        break
      }
    }

    // C) Marksman CQB Sidearm combo inside <8.5m (fires rapid ballistic sidearm instead of slow sniper lock!)
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('marksman')
    g.settings.god = true
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.6), true) // 5.7m from player at z=14.3
    g.bots[0].fire = 0.02
    for (let i = 1; i < g.bots.length; i++) g.bots[i].fire = 99
    g.settings.hostile = true
    let marksmanUsedSidearm = false
    for (let i = 0; i < 40; i++) {
      g.tick()
      if (gAny.shots.some((s) => s.owner === g.bots[0].body && s.kind === 'ballistic')) {
        marksmanUsedSidearm = true
        break
      }
    }

    // D) Super Soldier Combat Dash when hard-scoped!
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('recon')
    g.settings.god = true
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.0), true)
    g.bots[0].ai.dashCooldown = 0
    g.settings.hostile = true
    let sawEnemyCombatDash = false
    for (let i = 0; i < 40; i++) {
      const bp = g.bots[0].body.translation()
      aim(new V(bp.x, bp.y + 0.45, bp.z))
      g.tick()
      if (g.bots[0].ai.dashTimer > 0) {
        sawEnemyCombatDash = true
        break
      }
    }

    // ------------------------------------------------------------------------
    // 4. SECTOR 03 (IRONSPIRE VAULT) ANTI-SNIPER & OVERLOOK COUNTER-ASSAULT
    // ------------------------------------------------------------------------
    const baseColliders = g.world.colliders.len()
    const baseBodies = g.world.bodies.len()
    g.setMode('airstrike')
    g.setThreatTier('supersoldier')
    g.settings.god = true
    run(8)

    // Verify Ironspire TacticalNav connects the base gate all the way up the ramp to the South Overlook Ridge!
    const overlookPath = g.nav.findPath(new V(0, 0.99, 5.0), new V(0, 5.19, 51.0))
    const navReachesOverlook =
      overlookPath.length > 0 &&
      overlookPath[overlookPath.length - 1].z > 46 &&
      overlookPath[overlookPath.length - 1].y > 4.6

    // Snipe a visible courtyard guard from the South Overlook Ridge edge (z = 46.5, ~46–55m away!) with K-50 .50 Cal ADS
    teleportPlayer(0, 4.2 + 0.93, 46.5, 0)
    g.selectWeapon('k50')
    run(22)
    const snipeTarget =
      g.bots.find((b) => {
        if (!b.anatomy.alive || b.role === 'marksman' || b.ai.isHvt) return false
        const bp = b.body.translation()
        return g.hasVisualLos(g.eye, new V(bp.x, bp.y + 0.52, bp.z))
      }) ?? g.bots.find((b) => b.anatomy.alive && b.role === 'grenadier' && b.ai.zone === 'courtyard')!
    const ggPos = snipeTarget.body.translation()
    aim(new V(ggPos.x, ggPos.y + 0.36, ggPos.z))
    g.key('AltFire')
    run(2)
    g.key('Fire')
    run(2)
    g.release()
    const snipedGateGuard = !snipeTarget.anatomy.alive
    const sniperTriggeredAlarm = g.mission.alertLevel === 'alarm'

    // Stand on Overlook Ridge & verify base garrison responds at 46–73m range:
    // - Command Tower Marksman acquires LOS & locks laser (>65m!)
    // - Grenadier/Heavy launches counter-battery rocket toward Overlook!
    // - Assault units advance south up the valley road toward the Overlook!
    const towerMarksman = g.bots.find((b) => b.anatomy.alive && b.role === 'marksman')!
    const assaultRecon = g.bots.find((b) => b.anatomy.alive && b.role === 'recon' && b.home.x > 0)!
    const reconStartZ = assaultRecon.body.translation().z
    let marksmanCounterSnipedOverlook = false
    let baseLaunchedCounterRocket = false
    let maxReconZ = reconStartZ
    for (let i = 0; i < 420; i++) {
      g.tick()
      if (towerMarksman.ai.state === 'telegraph' || towerMarksman.ai.volleysFired > 0) {
        marksmanCounterSnipedOverlook = true
      }
      if (g.rockets.length > 0) baseLaunchedCounterRocket = true
      maxReconZ = Math.max(maxReconZ, assaultRecon.body.translation().z)
      if (marksmanCounterSnipedOverlook && baseLaunchedCounterRocket && maxReconZ > reconStartZ + 8) break
    }
    const reconPushedTowardOverlook = maxReconZ > reconStartZ + 8

    // Return cleanly to Sandbox & verify zero Rapier leaks
    g.setMode('sandbox')
    const afterColliders = g.world.colliders.len()
    const afterBodies = g.world.bodies.len()

    return {
      defaultTier,
      garrisonCfg,
      tier1RifleSpeed,
      marksmanAmrSpeed,
      marksmanKind,
      garrisonDmgSample,
      citadelDmgSample,
      sawRocketWindup,
      heavyLaunchedRocket,
      rocketShotDown,
      windupCancelledByStagger,
      saberDeflectedRocket,
      redirectedRocketKilledBot,
      slashRedirectedRocket,
      reconShotgunPellets,
      medicFiredThermal,
      marksmanUsedSidearm,
      sawEnemyCombatDash,
      navReachesOverlook,
      snipedGateGuard,
      sniperTriggeredAlarm,
      marksmanCounterSnipedOverlook,
      baseLaunchedCounterRocket,
      reconPushedTowardOverlook,
      baseColliders,
      afterColliders,
      baseBodies,
      afterBodies,
    }
  })

  expect(res.defaultTier).toBe('supersoldier')
  expect(res.garrisonCfg).toEqual({
    damage: 0.6,
    shotSpeed: 1,
    fireRate: 0.65,
    rockets: false,
    combos: false,
  })
  expect(res.tier1RifleSpeed).toBeGreaterThan(70)
  expect(res.marksmanAmrSpeed).toBeGreaterThan(130)
  expect(res.marksmanKind).toBe('marksman')
  expect(res.citadelDmgSample).toBeGreaterThan(res.garrisonDmgSample)

  expect(res.sawRocketWindup).toBe(true)
  expect(res.heavyLaunchedRocket).toBe(true)
  expect(res.rocketShotDown).toBe(true)
  expect(res.windupCancelledByStagger).toBe(true)
  expect(res.saberDeflectedRocket).toBe(true)
  expect(res.redirectedRocketKilledBot).toBe(true)
  expect(res.slashRedirectedRocket).toBe(true)

  expect(res.reconShotgunPellets).toBe(5)
  expect(res.medicFiredThermal).toBe(true)
  expect(res.marksmanUsedSidearm).toBe(true)
  expect(res.sawEnemyCombatDash).toBe(true)

  expect(res.navReachesOverlook).toBe(true)
  expect(res.snipedGateGuard).toBe(true)
  expect(res.sniperTriggeredAlarm).toBe(true)
  expect(res.marksmanCounterSnipedOverlook).toBe(true)
  expect(res.baseLaunchedCounterRocket).toBe(true)
  expect(res.reconPushedTowardOverlook).toBe(true)
  expect(res.afterColliders).toBe(res.baseColliders)
  expect(res.afterBodies).toBe(res.baseBodies)
})

test('browser E2E: Outpost Threat Tier menu controls, live sliders/toggles, Level Select Threat Bar & restore defaults', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })

  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  // Open Esc Command Center -> AI, Squads & Threat tab & verify default Tier 3 Super Soldier settings
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="ai"]').click()
  await expect(page.locator('#threatTier')).toHaveValue('supersoldier')
  await expect(page.locator('#enemyDamage')).toHaveValue('1')
  await expect(page.locator('#enemyShotSpeed')).toHaveValue('1')
  await expect(page.locator('#enemyFireRate')).toHaveValue('1')
  await expect(page.locator('#enemyRockets')).toBeChecked()
  await expect(page.locator('#enemyCombos')).toBeChecked()

  // Switch to Tier 1 Garrison (Easy) -> bullets stay 1x real velocity, rockets & combos toggle off
  await page.locator('#threatTier').selectOption('garrison')
  await expect(page.locator('#enemyDamage')).toHaveValue('0.6')
  await expect(page.locator('#enemyShotSpeed')).toHaveValue('1')
  await expect(page.locator('#enemyFireRate')).toHaveValue('0.65')
  await expect(page.locator('#enemyRockets')).not.toBeChecked()
  await expect(page.locator('#enemyCombos')).not.toBeChecked()
  await expect(page.locator('#threatSummary')).toContainText('Early-game outpost')

  // Switch to Tier 4 Apex Citadel -> high lethality, rockets & combos enabled
  await page.locator('#threatTier').selectOption('citadel')
  await expect(page.locator('#enemyDamage')).toHaveValue('1.35')
  await expect(page.locator('#enemyFireRate')).toHaveValue('1.25')
  await expect(page.locator('#enemyRockets')).toBeChecked()
  await expect(page.locator('#enemyCombos')).toBeChecked()

  // Open [F2] Sector Select tab -> verify Outpost Threat Tier bar syncs cleanly
  await page.locator('#resume').click()
  await page.keyboard.press('F2')
  await expect(page.locator('#levelMenu')).toBeVisible()
  await expect(page.locator('#levelThreatBar .levelThreatBtn')).toHaveCount(4)
  await expect(page.locator('#levelThreatBar .levelThreatBtn[data-tier="citadel"]')).toHaveClass(/active/)
  await page.locator('#levelThreatBar .levelThreatBtn[data-tier="hardened"]').click()
  await expect(page.locator('#levelThreatBar .levelThreatBtn[data-tier="hardened"]')).toHaveClass(/active/)

  // Verify Esc menu reflects Tier 2 Hardened & Restore Defaults snaps back to Tier 3 Super Soldier
  await page.locator('#levelClose').click()
  await page.keyboard.press('Escape')
  await page.locator('#ccNav .ccNavBtn[data-tab="ai"]').click()
  await expect(page.locator('#threatTier')).toHaveValue('hardened')
  await page.locator('#defaults').click()
  await expect(page.locator('#threatTier')).toHaveValue('supersoldier')
  await expect(page.locator('#enemyDamage')).toHaveValue('1')
  await expect(page.locator('#enemyShotSpeed')).toHaveValue('1')
  await expect(page.locator('#enemyFireRate')).toHaveValue('1')
  await expect(page.locator('#enemyRockets')).toBeChecked()
  await expect(page.locator('#enemyCombos')).toBeChecked()

  expect(errors).toEqual([])
})

test('enemy friendly-fire discipline: rocket corridor/blast/windup abort, grenade bounce/ally safety & multi-sector combat soak', async ({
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
    function parkOtherBots(keepIndices: number[]) {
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

    // ------------------------------------------------------------------------
    // 1. ROCKET CORRIDOR DISCIPLINE: Heavy holds rocket when an ally is in the firing lane,
    //    then launches cleanly once the ally clears out!
    // ------------------------------------------------------------------------
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('heavy')
    g.settings.god = true
    g.settings.hostile = false
    parkOtherBots([0, 1])
    g.bots[0].body.setTranslation(new V(0, 0.99, -4.0), true)
    g.bots[1].body.setTranslation(new V(0, 0.99, 2.5), true) // squarely between Heavy and player at (0, 14.3)!
    g.world.propagateModifiedBodyPositionsToColliders()
    g.bots[0].ai.rocketCooldown = 0.02
    g.bots[0].fire = 10
    g.bots[1].ai.rocketCooldown = 99
    g.bots[1].fire = 10
    run(2)
    g.settings.hostile = true
    for (let i = 0; i < 45; i++) {
      // Pin ally in lane while Heavy evaluates rocket shot
      g.bots[1].body.setTranslation(new V(0, 0.99, 2.5), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.tick()
    }
    const heldForCorridorAlly =
      g.rockets.length === 0 && g.rocketsHeldForSafety > 0 && g.bots[1].anatomy.alive

    // Clear ally far off-axis -> Heavy now launches cleanly!
    g.bots[1].body.setTranslation(new V(12.0, 0.99, -6.0), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.bots[0].ai.rocketCooldown = 0.02
    let firedAfterLaneClear = false
    for (let i = 0; i < 75; i++) {
      g.tick()
      if (g.rockets.length > 0) {
        firedAfterLaneClear = true
        break
      }
    }

    // ------------------------------------------------------------------------
    // 2. ROCKET DANGER-CLOSE BLAST SAFETY: Heavy holds rocket when an ally is brawling next to player!
    // ------------------------------------------------------------------------
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('heavy')
    g.settings.god = true
    g.settings.hostile = false
    parkOtherBots([0, 1])
    g.bots[0].body.setTranslation(new V(0, 0.99, -4.0), true)
    g.bots[1].body.setTranslation(new V(2.4, 0.99, 13.4), true) // <6.8m from player at (0, 14.3)!
    g.world.propagateModifiedBodyPositionsToColliders()
    g.bots[0].ai.rocketCooldown = 0.02
    g.bots[0].fire = 10
    g.bots[1].ai.rocketCooldown = 99
    g.bots[1].fire = 10
    run(2)
    g.settings.hostile = true
    for (let i = 0; i < 45; i++) {
      g.bots[1].body.setTranslation(new V(2.4, 0.99, 13.4), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.tick()
    }
    const heldForDangerCloseAlly =
      g.rockets.length === 0 && g.rocketsHeldForSafety > 0 && g.bots[1].anatomy.alive

    // ------------------------------------------------------------------------
    // 3. MID-WINDUP ROCKET ABORT: Ally steps directly into lane mid-windup -> Heavy aborts cleanly!
    // ------------------------------------------------------------------------
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('heavy')
    g.settings.god = true
    g.settings.hostile = false
    parkOtherBots([0, 1])
    g.bots[0].body.setTranslation(new V(0, 0.99, -4.0), true)
    g.bots[1].body.setTranslation(new V(11.0, 0.99, 2.0), true) // initially clear
    g.world.propagateModifiedBodyPositionsToColliders()
    g.bots[0].ai.rocketCooldown = 0.02
    g.bots[0].fire = 10
    g.bots[1].ai.rocketCooldown = 99
    g.bots[1].fire = 10
    run(2)
    g.settings.hostile = true
    let startedWindup = false
    let abortedMidWindup = false
    const heldBeforeAbort = g.rocketsHeldForSafety
    for (let i = 0; i < 55; i++) {
      g.tick()
      if (!startedWindup && g.bots[0].ai.rocketWindup > 0) {
        startedWindup = true
        // Step ally straight into the rocket corridor right in front of Heavy!
        g.bots[1].body.setTranslation(new V(0, 0.99, 1.8), true)
        g.world.propagateModifiedBodyPositionsToColliders()
        g.tick()
        abortedMidWindup =
          g.bots[0].ai.rocketWindup === 0 &&
          g.rockets.length === 0 &&
          g.rocketsHeldForSafety > heldBeforeAbort
        break
      }
    }

    // ------------------------------------------------------------------------
    // 4. GRENADE ALLY-BLAST & BOUNCE-BACK SAFETY:
    //    - Grenadier holds frag when an ally is standing beside the player
    //    - Grenadier holds frag when facing straight into a solid wall 1.6m away (would bounce back!)
    //    - Grenadier throws cleanly & populates predictedLanding once lane & target are clear!
    // ------------------------------------------------------------------------
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('grenadier')
    g.settings.god = true
    g.settings.hostile = false
    parkOtherBots([0, 1])
    g.bots[0].body.setTranslation(new V(0, 0.99, 4.5), true)
    g.bots[1].body.setTranslation(new V(1.8, 0.99, 13.8), true) // right next to player!
    g.world.propagateModifiedBodyPositionsToColliders()
    g.bots[0].ai.grenadeCooldown = 0.02
    g.bots[0].ai.rocketCooldown = 99
    g.bots[0].fire = 10
    g.bots[1].ai.grenadeCooldown = 99
    g.bots[1].ai.rocketCooldown = 99
    g.bots[1].fire = 10
    run(2)
    g.settings.hostile = true
    for (let i = 0; i < 40; i++) {
      g.bots[1].body.setTranslation(new V(1.8, 0.99, 13.8), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.tick()
    }
    const heldGrenadeForAlly =
      g.grenades.length === 0 && g.grenadesHeldForSafety > 0 && g.bots[1].anatomy.alive

    // Bounce-back check: Grenadier tucked right behind tall Container #10 (x=11.4, z=0.95, halfW=3.5, halfD=1.5)
    // trying to throw through it at player on the other side!
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('grenadier')
    g.settings.god = true
    g.settings.hostile = false
    parkOtherBots([0])
    g.bots[0].body.setTranslation(new V(11.4, 0.99, -1.3), true) // 0.75m behind tall container south wall
    g.bots[0].ai.lkp.set(11.4, 1.4, 8.5)
    g.bots[0].ai.lkpAge = 0.2
    g.bots[0].ai.grenadeCooldown = 0.02
    g.bots[0].ai.rocketCooldown = 99
    g.bots[0].fire = 10
    g.player.setTranslation(new V(11.4, 0.93, 8.5), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.look()
    run(2)
    g.settings.hostile = true
    for (let i = 0; i < 35; i++) {
      g.bots[0].body.setTranslation(new V(11.4, 0.99, -1.3), true)
      g.bots[0].ai.lkp.set(11.4, 1.4, 8.5)
      g.bots[0].ai.lkpAge = 0.2
      g.world.propagateModifiedBodyPositionsToColliders()
      g.tick()
    }
    const heldGrenadeForBounceBack = g.grenades.length === 0 && g.grenadesHeldForSafety > 0

    // Clear lane throw -> succeeds and populates predictedLanding near player!
    g.reset()
    g.setThreatTier('supersoldier')
    g.rebuildSquad('grenadier')
    g.settings.god = true
    g.settings.hostile = false
    parkOtherBots([0])
    g.bots[0].body.setTranslation(new V(0, 0.99, 4.5), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.bots[0].ai.grenadeCooldown = 0.02
    g.bots[0].ai.rocketCooldown = 99
    g.bots[0].fire = 10
    run(2)
    g.settings.hostile = true
    let clearGrenadeThrew = false
    let clearGrenadeHasPrediction = false
    for (let i = 0; i < 45; i++) {
      g.tick()
      if (g.grenades.length > 0) {
        clearGrenadeThrew = true
        clearGrenadeHasPrediction =
          !!g.grenades[0].predictedLanding && g.grenades[0].predictedLanding.distanceTo(g.eye) < 5.5
        break
      }
    }

    // ------------------------------------------------------------------------
    // 5. MULTI-SECTOR COMBAT SOAK (Citadel Grenadier Squad in Dustfall Range + Blackglass Compound):
    //    Player stands/moves in god mode without firing a single shot while full squads
    //    unleash rockets, frags & maneuvers for 12s per sector -> ZERO friendly-fire deaths,
    //    while ordnance STILL fires actively whenever lanes are clear!
    // ------------------------------------------------------------------------
    g.reset()
    g.setThreatTier('citadel')
    g.rebuildSquad('grenadier')
    g.settings.god = true
    g.settings.respawn = false
    g.settings.hostile = true
    const rangeStartAlive = g.bots.filter((b) => b.anatomy.alive).length
    let rangeEnemyOrdnanceSeen = 0
    for (let i = 0; i < 720; i++) {
      // Strafe periodically along the south line so Grenadiers have both clear & contested angles
      g.player.setTranslation(new V(Math.sin(i * 0.02) * 5.5, 0.93, 15.0 + Math.cos(i * 0.015) * 2.0), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.tick()
      if (g.rockets.length > 0 || g.grenades.length > 0) rangeEnemyOrdnanceSeen++
    }
    const rangeAliveAfterSoak = g.bots.filter((b) => b.anatomy.alive).length
    const rangeZeroFfDeaths = rangeAliveAfterSoak === rangeStartAlive

    // Blackglass Compound tight indoor/courtyard soak!
    g.setMode('mission')
    g.setThreatTier('supersoldier')
    g.settings.god = true
    g.player.setTranslation(new V(0, 0.93, 6.0), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.pitch = 1.2 // fire one loud warning round straight into the sky to put the entire compound on alarm!
    g.look()
    g.key('Fire')
    run(2)
    g.release()
    g.pitch = 0
    g.look()
    const compoundStartAlive = g.bots.filter((b) => b.anatomy.alive).length
    for (let i = 0; i < 660; i++) {
      g.player.setTranslation(new V(Math.sin(i * 0.022) * 6.5, 0.93, 4.5 + Math.cos(i * 0.018) * 3.0), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.tick()
    }
    const compoundAliveAfterSoak = g.bots.filter((b) => b.anatomy.alive).length
    const compoundZeroFfDeaths = compoundAliveAfterSoak === compoundStartAlive
    const compoundSafetyEngaged = g.rocketsHeldForSafety + g.grenadesHeldForSafety > 0

    g.setMode('sandbox')

    return {
      heldForCorridorAlly,
      firedAfterLaneClear,
      heldForDangerCloseAlly,
      startedWindup,
      abortedMidWindup,
      heldGrenadeForAlly,
      heldGrenadeForBounceBack,
      clearGrenadeThrew,
      clearGrenadeHasPrediction,
      rangeZeroFfDeaths,
      rangeEnemyOrdnanceSeen: rangeEnemyOrdnanceSeen > 0,
      compoundZeroFfDeaths,
      compoundSafetyEngaged,
    }
  })

  expect(res).toEqual({
    heldForCorridorAlly: true,
    firedAfterLaneClear: true,
    heldForDangerCloseAlly: true,
    startedWindup: true,
    abortedMidWindup: true,
    heldGrenadeForAlly: true,
    heldGrenadeForBounceBack: true,
    clearGrenadeThrew: true,
    clearGrenadeHasPrediction: true,
    rangeZeroFfDeaths: true,
    rangeEnemyOrdnanceSeen: true,
    compoundZeroFfDeaths: true,
    compoundSafetyEngaged: true,
  })
})
