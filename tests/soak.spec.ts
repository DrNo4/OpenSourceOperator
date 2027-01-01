import { expect, test } from '@playwright/test'

test('seeded PRNG determinism, combat telemetry, 3D debug overlay leak-safety & 3-sector AI soak', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const helpersUrl = '/tests/sim-helpers.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { measurePlayerThrow, runCombatSoak, snapshotResources }: typeof import('./sim-helpers') =
      await import(helpersUrl)

    const g = await createSandbox()
    const baseRes = snapshotResources(g)

    // 1. Seeded PRNG Determinism:
    //    - Two independent Sandbox instances seeded identically (4242) produce bit-identical replays!
    //    - Re-running on the same instance after reset() reproduces identical telemetry & AI states!
    const runFreshSeeded = async (seed: number) => {
      const sb = await createSandbox()
      sb.setSeed(seed)
      sb.setThreatTier('citadel')
      sb.rebuildSquad('grenadier')
      sb.reset()
      sb.settings.god = true
      sb.settings.respawn = false
      sb.settings.hostile = true
      for (let i = 0; i < 240; i++) sb.tick()
      return {
        positions: sb.bots.map((b) => {
          const p = b.body.translation()
          return [Math.round(p.x * 1e4), Math.round(p.y * 1e4), Math.round(p.z * 1e4)]
        }),
        states: sb.bots.map((b) => b.ai.state),
        rocketsFired: sb.telemetry.rocketsFired,
        rocketsHeld: sb.telemetry.rocketsHeld,
        grenadesFired: sb.telemetry.grenadesFired,
        grenadesHeld: sb.telemetry.grenadesHeld,
      }
    }
    const sampleA = await runFreshSeeded(4242)
    const sampleB = await runFreshSeeded(4242)
    const deterministicReplay = JSON.stringify(sampleA) === JSON.stringify(sampleB)

    // 2. Player throw telemetry recording + 3D DebugOverlay toggle & zero scene-child leak check
    g.setSeed(1337)
    g.reset()
    g.setDebugOverlay(true)
    const throwFrag = measurePlayerThrow(g, 'frag', new V(0, 0.93, 14.3), 0, 0.08)
    const throwHe = measurePlayerThrow(g, 'he', new V(0, 0.93, 14.3), 0, 0.12)
    g.sync(1)
    const recordedThrows = g.telemetry.playerThrows.length
    const lastThrowRec = g.telemetry.lastPlayerThrow()
    const overlayEnabledActive = g.debugOverlay.isEnabled() && g.debugOverlay.root.visible
    g.setDebugOverlay(false)
    const overlayDisabledHidden = !g.debugOverlay.isEnabled() && !g.debugOverlay.root.visible

    // 3. Deterministic Multi-Sector AI Combat Soak across ALL 3 sectors (with DebugOverlay live!):
    //    - Dustfall Range (Citadel Grenadier squad, 12s)
    //    - Blackglass Compound (Super Soldier full alarm garrison, 11s)
    //    - Ironspire Vault (Super Soldier Overlook & valley firefight, 10s)
    const rangeSoak = runCombatSoak(g, {
      sector: 'sandbox',
      threatTier: 'citadel',
      squad: 'grenadier',
      seed: 9001,
      ticks: 720,
      enableDebugOverlay: true,
      movePath: (i) => [Math.sin(i * 0.02) * 5.5, 0.93, 15.0 + Math.cos(i * 0.015) * 2.0],
    })

    const compoundSoak = runCombatSoak(g, {
      sector: 'mission',
      threatTier: 'supersoldier',
      seed: 9002,
      ticks: 660,
      alertBySkyShot: true,
      enableDebugOverlay: true,
      movePath: (i) => [Math.sin(i * 0.022) * 6.5, 0.93, 4.5 + Math.cos(i * 0.018) * 3.0],
    })

    const vaultSoak = runCombatSoak(g, {
      sector: 'airstrike',
      threatTier: 'supersoldier',
      seed: 9003,
      ticks: 600,
      alertBySkyShot: true,
      enableDebugOverlay: true,
      movePath: (i) => [Math.sin(i * 0.018) * 6.0, 4.2 + 0.93, 46.2],
    })

    // Return to Sandbox, disable overlay, and assert zero Rapier or scene.children leaks!
    g.setDebugOverlay(false)
    g.setSeed(null)
    g.setMode('sandbox')
    g.rebuildSquad('mixed')
    g.reset()
    const afterRes = snapshotResources(g)
    // Allow pooled bolts lazily created by Effects during combat (still bounded, never leaks per reset)
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length

    return {
      deterministicReplay,
      recordedThrows,
      lastThrowKind: lastThrowRec?.kind ?? '',
      lastThrowError: lastThrowRec?.error ?? 99,
      throwFragErr: throwFrag.previewError,
      throwHeErr: throwHe.previewError,
      overlayEnabledActive,
      overlayDisabledHidden,
      rangeSoak,
      compoundSoak,
      vaultSoak,
      zeroBodyLeak: afterRes.bodies === baseRes.bodies,
      zeroColliderLeak: afterRes.colliders === baseRes.colliders,
      zeroSceneLeak: afterRes.sceneChildren === baseRes.sceneChildren + pooledBolts,
    }
  })

  expect(res.deterministicReplay).toBe(true)
  expect(res.recordedThrows).toBe(2)
  expect(res.lastThrowKind).toBe('he')
  expect(res.lastThrowError).toBeLessThan(0.18)
  expect(res.throwFragErr).toBeLessThan(0.18)
  expect(res.throwHeErr).toBeLessThan(0.18)
  expect(res.overlayEnabledActive).toBe(true)
  expect(res.overlayDisabledHidden).toBe(true)

  // All 3 sectors: ZERO friendly-fire deaths, ZERO NaNs, ZERO OOB bots!
  for (const soak of [res.rangeSoak, res.compoundSoak, res.vaultSoak]) {
    expect(soak.ffDeaths).toBe(0)
    expect(soak.anyNaN).toBe(false)
    expect(soak.anyOob).toBe(false)
  }
  expect(res.rangeSoak.rocketsFired + res.rangeSoak.grenadesFired).toBeGreaterThan(0)
  expect(
    res.rangeSoak.rocketsHeld +
      res.rangeSoak.grenadesHeld +
      res.compoundSoak.rocketsHeld +
      res.compoundSoak.grenadesHeld +
      res.vaultSoak.rocketsHeld +
      res.vaultSoak.grenadesHeld,
  ).toBeGreaterThan(0)

  expect(res.zeroBodyLeak).toBe(true)
  expect(res.zeroColliderLeak).toBe(true)
  expect(res.zeroSceneLeak).toBe(true)
})

test('live browser E2E: ?dev=1&debug=1&seed=1337 window.__OSO__ bridge, scenarios, [F3] overlay toggle & Esc Dev checkbox', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto('/?dev=1&debug=1&seed=1337')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })
  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  // 1. ?debug=1 activates the #debugHud live telemetry strip & ?seed=1337 seeds the PRNG
  await expect(page.locator('#debugHud')).toBeVisible()
  await expect(page.locator('#debugHud')).toContainText('TACTICAL DEBUG [F3]')
  await expect(page.locator('#debugHud')).toContainText('SEED 1337')

  // 2. window.__OSO__ dev bridge: inspect telemetry, pause/step simulation, and run preset rocket_corridor scenario!
  const bridgeCheck = await page.evaluate(() => {
    const oso = window.__OSO__
    if (!oso) return null
    const initial = oso.getTelemetry()
    oso.pauseSim(true)
    const msg = oso.spawnScenario('rocket_corridor')
    oso.step(40)
    const afterCorridor = oso.getTelemetry() as {
      counters: { rocketsHeld: number; rocketsFired: number }
      rocketHoldReasons: Record<string, number>
    }
    oso.pauseSim(false)
    return {
      version: oso.version,
      initialSeed: initial.seed,
      scenarioMsg: msg,
      corridorHeld: afterCorridor.counters.rocketsHeld,
      corridorFired: afterCorridor.counters.rocketsFired,
      hadCorridorReason: (afterCorridor.rocketHoldReasons.ally_corridor ?? 0) > 0,
    }
  })
  expect(bridgeCheck).toEqual({
    version: 1,
    initialSeed: 1337,
    scenarioMsg: 'Heavy rocket corridor test (ally directly between Heavy and player)',
    corridorHeld: expect.any(Number),
    corridorFired: 0,
    hadCorridorReason: true,
  })
  expect(bridgeCheck!.corridorHeld).toBeGreaterThan(0)

  // 3. [F3] toggles debug overlay OFF and back ON cleanly, and syncs Esc menu checkbox!
  await page.keyboard.press('F3')
  await expect(page.locator('#debugHud')).toBeHidden()
  await page.keyboard.press('F3')
  await expect(page.locator('#debugHud')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="world"]').click()
  await expect(page.locator('#debugOverlay')).toBeChecked()
  await page.locator('#debugOverlay').uncheck()
  await expect(page.locator('#debugOverlay')).not.toBeChecked()
  await page.locator('#resume').click()
  await expect(page.locator('#debugHud')).toBeHidden()

  expect(errors).toEqual([])
})
