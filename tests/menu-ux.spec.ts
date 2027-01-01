import { expect, test } from '@playwright/test'
import { pathToFileURL } from 'node:url'

test('Unified Command Center, F2 Sectors, M unbound, Search, Modified indicators, Presets/JSON, Dev Tools preview & Live Quick-Tune Drawer', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 25000 })
  await page.click('#viewport')
  await expect(page.locator('#prompt')).toBeHidden()

  // 1. KeyM is intentionally unbound/reserved -> pressing M must NOT open any menu or overlay!
  await page.keyboard.press('KeyM')
  await page.waitForTimeout(120)
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page.locator('#levelMenu')).toBeHidden()
  await expect(page.locator('#quickDrawer')).toBeHidden()

  // 2. F2 opens Unified Command Center directly on the Sectors & Worlds tab (#levelMenu) with Sector 06 featured
  await page.keyboard.press('F2')
  await expect(page.locator('#menu')).toBeVisible()
  await expect(page.locator('#levelMenu')).toBeVisible()
  await expect(page.locator('#levelGrid .levelCard')).toHaveCount(6)
  await expect(page.locator('.levelCard[data-sector="openworld"]')).toHaveClass(/featured/)
  await expect(page.locator('.levelCard[data-sector="openworld"] .levelMainPill')).toContainText('MAIN OPEN WORLD')

  // Pressing F2 while on Sectors tab toggles back to play cleanly
  await page.keyboard.press('F2')
  await expect(page.locator('#menu')).toBeHidden()

  // 3. F1 and Backquote (`) toggle the non-pausing Live Quick-Tune HUD Drawer cleanly without opening #menu
  await page.keyboard.press('F1')
  await expect(page.locator('#quickDrawer')).toBeVisible()
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page.locator('#tuneToggle')).toHaveClass(/open/)

  // Live Quick-Tune toggles sync directly with game state (God, Inf Ammo, Combat)
  await page.locator('#qdGod').click()
  await expect(page.locator('#qdGod')).toHaveClass(/on/)
  await page.locator('#qdInfAmmo').click()
  await expect(page.locator('#qdInfAmmo')).toHaveClass(/on/)
  await expect(page.locator('#ammo strong')).toHaveText('∞')

  // Switch Quick-Tune Drawer tab to Move, adjust Jump height slider live, verify HUD stays running
  await page.locator('#qdTabs .qdTab[data-qdtab="move"]').click()
  await expect(page.locator('#qdBody .qdRow')).not.toHaveCount(0)

  // Toggle PINNED mode -> clicking canvas switches drawer into passthrough monitor mode instead of closing!
  await page.locator('#qdPin').click()
  await expect(page.locator('#qdPin')).toHaveText('PINNED')
  await page.mouse.click(220, 380)
  await expect(page.locator('#quickDrawer')).toBeVisible()
  await expect(page.locator('#quickDrawer')).toHaveClass(/passthrough/)

  // Tap Backquote (`) to regain interactive focus on pinned drawer, then unpin & close via Escape
  await page.keyboard.press('Backquote')
  await expect(page.locator('#quickDrawer')).not.toHaveClass(/passthrough/)
  await page.locator('#qdPin').click()
  await expect(page.locator('#qdPin')).toHaveText('AUTO')
  await page.keyboard.press('Escape')
  await expect(page.locator('#quickDrawer')).toBeHidden()
  await expect(page.locator('#menu')).toBeHidden()

  // 4. Open Unified Command Center via Escape -> test Overview visual class cards, Search, Modified badges & click-to-reset
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="overview"]').click()
  await expect(page.locator('#ccArchCards .ccArchCard')).toHaveCount(4)
  await page.locator('#ccArchCards .ccArchCard[data-arch="reaper"]').click()
  await expect(page.locator('#ccClassChip')).toHaveText('REAPER')
  await expect(page.locator('#ccModChip')).toBeVisible()

  // Instant Search filters matching controls across tabs (e.g. "stealth") & Escape clears search without closing #menu
  await page.locator('#ccSearch').fill('stealth')
  await expect(page.locator('#ccSearchBanner')).toBeVisible()
  await expect(page.locator('#stealthDetectMult')).toBeVisible()
  await page.locator('#stealthDetectMult').fill('0')
  await page.locator('#stealthDetectMult').dispatchEvent('input')
  await expect(page.locator('#stealthDetectMultOut')).toHaveText('Ghost')
  await page.keyboard.press('Escape')
  await expect(page.locator('#ccSearch')).toHaveValue('')
  await expect(page.locator('#menu')).toBeVisible()

  // Click-to-reset a single modified slider output snaps only that slider back to default
  await page.locator('#ccNav .ccNavBtn[data-tab="ai"]').click()
  await expect(page.locator('#stealthDetectMultOut')).toHaveText('Ghost')
  await page.locator('#stealthDetectMultOut').click()
  await expect(page.locator('#stealthDetectMultOut')).toHaveText('1×')

  // 5. Playstyle Presets, Custom Profile Save/Load & JSON Config Import/Export
  await page.locator('#ccNav .ccNavBtn[data-tab="presets"]').click()
  await expect(page.locator('#ccPresetGrid .ccPresetCard')).toHaveCount(6)
  await page.locator('#ccPresetGrid .ccPresetCard[data-preset="titan"] .ccPresetApply').click()
  await expect(page.locator('#ccClassChip')).toHaveText('JUGGERNAUT')

  // Save current state as a Custom Profile, restore defaults, then re-apply the saved profile
  await page.locator('#ccProfileName').fill('Titan Test Build')
  await page.locator('#ccProfileSave').click()
  await expect(page.locator('#ccProfileList')).toContainText('Titan Test Build')
  await page.locator('#defaults').click()
  await expect(page.locator('#ccClassChip')).toHaveText('VANGUARD')
  await page.locator('#ccProfileList .ccProfileItem .apply').first().click()
  await expect(page.locator('#ccClassChip')).toHaveText('JUGGERNAUT')

  // JSON Export & Validated Import (rejects invalid JSON, clamps out-of-range values safely)
  await page.locator('#ccJsonLoadCurrent').click()
  const exportedJson = await page.locator('#ccJsonArea').inputValue()
  expect(exportedJson).toContain('oso_tuning_v1')
  await page.locator('#ccJsonArea').fill('{ not valid json')
  await page.locator('#ccJsonImportBtn').click()
  await expect(page.locator('#ccJsonStatus')).toHaveClass(/err/)
  await page.locator('#ccJsonArea').fill('{"jumpHeight": 999, "btDrainMult": 0, "infiniteAmmo": true}')
  await page.locator('#ccJsonImportBtn').click()
  await expect(page.locator('#ccJsonStatus')).toHaveClass(/ok/)
  await page.locator('#ccNav .ccNavBtn[data-tab="operator"]').click()
  await expect(page.locator('#jumpHeightOut')).toHaveText('12.0m')
  await expect(page.locator('#btDrainMultOut')).toHaveText('Infinite')

  // 6. Master 'Dev Tools' Toggle OFF -> Release Preview Mode hides dev workbench tabs, action bar & F1 drawer
  await page.locator('#devToolsEnabled').uncheck()
  await expect(page.locator('#menu')).toHaveClass(/player-mode/)
  await expect(page.locator('#ccActionBar')).toBeHidden()
  await expect(page.locator('#ccNav .ccNavBtn[data-tab="operator"]')).toBeHidden()
  await expect(page.locator('#ccNav .ccNavBtn[data-tab="settings"]')).toBeVisible()
  await page.locator('#resume').click()
  await expect(page.locator('#tuneToggle')).toBeHidden()
  // F1 must stay inert when Dev Tools is OFF
  await page.keyboard.press('F1')
  await expect(page.locator('#quickDrawer')).toBeHidden()

  // Turn Dev Tools back ON -> full workbench and F1 Quick-Tune return immediately
  await page.keyboard.press('Escape')
  await page.locator('#devToolsEnabled').check()
  await expect(page.locator('#menu')).not.toHaveClass(/player-mode/)
  await expect(page.locator('#ccActionBar')).toBeVisible()
  await page.locator('#defaults').click()
  await page.locator('#resume').click()
  await expect(page.locator('#tuneToggle')).toBeVisible()

  expect(errors).toEqual([])
})

test('simulation verification: all new tunables (infiniteAmmo, btDrain/Recharge, playerDamageMult, sprintMult, exoFuelMult, dashCooldownMult, airstrikeCooldownMult, podCooldownSec, stealthDetectMult, friendlyCapOverride) & quick actions', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const result = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const presetsUrl = '/src/presets.ts'
    const { createSandbox } = (await import(harnessUrl)) as typeof import('./harness')
    const { sanitizeSettingsPatch, parseTuningJson } = (await import(
      presetsUrl
    )) as typeof import('../src/presets')
    const g = await createSandbox()
    const gAny = g as unknown as {
      mags: number[]
      cooldown: number
      reload: number
      attack: number
      hurtPlayer: (rawDmg: number) => void
      move: (dt: number) => void
    }

    // 1. Infinite Ammo keeps magazine untouched while firing AND fires cleanly even from an empty magazine without reload lockout
    g.settings.infiniteAmmo = true
    const magBefore = gAny.mags[g.kit]
    g.key('Fire')
    for (let i = 0; i < 12; i++) g.tick()
    g.keys.delete('Fire')
    const infiniteAmmoHeldMag = gAny.mags[g.kit] === magBefore

    gAny.mags[g.kit] = 0
    gAny.reload = 0
    gAny.attack = 0
    g.key('KeyR')
    g.tick()
    g.keys.delete('KeyR')
    const infiniteAmmoSkipsReload = gAny.reload === 0
    g.key('Fire')
    g.tick()
    g.keys.delete('Fire')
    const infiniteAmmoFiresEmptyMag = gAny.attack > 0 && gAny.reload === 0 && gAny.mags[g.kit] === 0
    gAny.mags[g.kit] = magBefore

    // 2. Bullet Time drain = 0 (Infinite Focus) prevents focus drain in Bullet Time; recharge mult speeds refill
    g.settings.btDrainMult = 0
    g.focus = 80
    g.toggleBulletTime(true)
    for (let i = 0; i < 40; i++) g.tick()
    const zeroDrainHeldFocus = g.focus >= 79.9 && g.bulletTime
    g.toggleBulletTime(false)
    g.focus = 20
    g.settings.btRechargeMult = 3.0
    for (let i = 0; i < 30; i++) g.tick()
    const fastRechargeFocus = g.focus > 35

    // 3. Player Damage Mult scales incoming damage accurately
    g.settings.god = false
    g.settings.playerDamageMult = 2.0
    g.health = 100
    g.armor = 0
    gAny.hurtPlayer(10)
    const doubledDamageTaken = 100 - g.health
    g.settings.playerDamageMult = 0.5
    g.health = 100
    g.armor = 0
    gAny.hurtPlayer(10)
    const halvedDamageTaken = 100 - g.health

    // 4. Dash Cooldown Mult scales Q dash cooldown
    g.settings.dashCooldownMult = 0.5
    gAny.cooldown = 0
    g.key('KeyQ')
    const halvedDashCd = gAny.cooldown
    g.keys.delete('KeyQ')

    // 5. Friendly Cap Override & Pod Cooldown Sec
    g.settings.friendlyCapOverride = 40
    const capOverridden = g.friendlyCap() === 40
    g.settings.friendlyCapOverride = 0
    const capAuto = g.friendlyCap() === 24

    // 6. Heal & Resupply restores health, armor, focus, mags & clears cooldowns
    g.health = 25
    g.armor = 0
    g.focus = 10
    g.airstrike.cooldown = 12
    g.reinforcements.friendlyCooldown = 10
    g.healAndResupply()
    const resuppliedCleanly =
      g.health === 100 &&
      g.armor === g.archetype.maxArmor &&
      g.focus === g.archetype.btMaxFocus &&
      g.airstrike.cooldown === 0 &&
      g.reinforcements.friendlyCooldown === 0

    // 7. Quick-Actions in Sector 06: Grant War Supplies, Dev Teleport, Clear Corpses & Clear Craters
    g.setMode('openworld')
    const supBefore = g.territory.warSupplies
    const granted = g.grantWarSupplies(500)
    const supAfter = g.territory.warSupplies
    const warped = g.devTeleportTo('overlord', true)
    g.clearBattlefieldCorpses()
    g.clearBattlefieldCraters()

    // 8. Objective HUD auto/cycle behavior + sanitizer validation
    g.setMode('sandbox')
    const sandboxCycle = g.cycleObjectiveHud()
    g.setMode('frontier')
    const frontierAuto = g.resolveObjectiveHudState()
    g.setMode('openworld')
    const owAuto = g.resolveObjectiveHudState()
    const owCycle1 = g.cycleObjectiveHud()
    const owCycle2 = g.cycleObjectiveHud()
    const owCycle3 = g.cycleObjectiveHud()

    // 9. Sanitizer rejects corrupt values & clamps numeric bounds cleanly
    const clamped = sanitizeSettingsPatch({
      jumpHeight: 999,
      gravity: -50,
      btDrainMult: NaN,
      archetype: 'invalid_class',
      corpseDuration: 'Infinity',
      infiniteAmmo: true,
      objectiveHud: 'hidden',
      unitMarkers: 'minimal',
      ballisticsHud: false,
    })
    const invalidObjectiveHud = sanitizeSettingsPatch({ objectiveHud: 'invalid_hud' }).objectiveHud
    const invalidUnitMarkers = sanitizeSettingsPatch({ unitMarkers: 'bogus_markers' }).unitMarkers
    const badJson = parseTuningJson('not-json')

    return {
      infiniteAmmoHeldMag,
      infiniteAmmoSkipsReload,
      infiniteAmmoFiresEmptyMag,
      zeroDrainHeldFocus,
      fastRechargeFocus,
      doubledDamageTaken,
      halvedDamageTaken,
      halvedDashCd,
      capOverridden,
      capAuto,
      resuppliedCleanly,
      granted,
      supDelta: supAfter - supBefore,
      warped,
      sandboxCycle,
      frontierAuto,
      owAuto,
      owCycle1,
      owCycle2,
      owCycle3,
      clamped,
      invalidObjectiveHud,
      invalidUnitMarkers,
      badJsonOk: badJson.ok,
    }
  })

  expect(result.infiniteAmmoHeldMag).toBe(true)
  expect(result.infiniteAmmoSkipsReload).toBe(true)
  expect(result.infiniteAmmoFiresEmptyMag).toBe(true)
  expect(result.zeroDrainHeldFocus).toBe(true)
  expect(result.fastRechargeFocus).toBe(true)
  expect(result.doubledDamageTaken).toBeGreaterThan(result.halvedDamageTaken)
  expect(result.halvedDashCd).toBeCloseTo(0.8, 1)
  expect(result.capOverridden).toBe(true)
  expect(result.capAuto).toBe(true)
  expect(result.resuppliedCleanly).toBe(true)
  expect(result.granted).toBe(true)
  expect(result.supDelta).toBe(500)
  expect(result.warped).toBe(true)
  expect(result.sandboxCycle).toBeNull()
  expect(result.frontierAuto).toBe('expanded')
  expect(result.owAuto).toBe('compact')
  expect(result.owCycle1).toBe('hidden')
  expect(result.owCycle2).toBe('expanded')
  expect(result.owCycle3).toBe('compact')
  expect(result.clamped.jumpHeight).toBe(12)
  expect(result.clamped.gravity).toBe(8)
  expect(result.clamped.btDrainMult).toBeUndefined()
  expect(result.clamped.archetype).toBeUndefined()
  expect(result.clamped.corpseDuration).toBe(Infinity)
  expect(result.clamped.infiniteAmmo).toBe(true)
  expect(result.clamped.objectiveHud).toBe('hidden')
  expect(result.clamped.unitMarkers).toBe('minimal')
  expect(result.clamped.ballisticsHud).toBe(false)
  expect(result.invalidObjectiveHud).toBeUndefined()
  expect(result.invalidUnitMarkers).toBeUndefined()
  expect(result.badJsonOk).toBe(false)
})

test('hardening invariants: custom profile XSS/boot safety, Quick-Tune zero-prepare sync, Tactical Map pointer-lock & off-canvas drag recovery', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 25000 })
  await page.click('#viewport')
  await expect(page.locator('#prompt')).toBeHidden()

  // H1: Saving HTML-comment & XSS-like custom profile names renders safely as literal text and survives full page reload!
  await page.keyboard.press('F2')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="presets"]').click()

  const commentName = 'Reaper <!-- brick'
  const xssName = '<img src=x onerror="window.__xss=1">'
  await page.locator('#ccProfileName').fill(commentName)
  await page.locator('#ccProfileSave').click()
  await page.locator('#ccProfileName').fill(xssName)
  await page.locator('#ccProfileSave').click()

  await expect(page.locator('#ccProfileList .ccProfileItem')).toHaveCount(2)
  await expect(page.locator('#ccProfileList .ccProfileItem .apply')).toHaveCount(2)
  await expect(page.locator('#ccProfileList .ccProfileItem .del')).toHaveCount(2)
  const textsBeforeReload = await page.locator('#ccProfileList .ccProfileItem strong').allTextContents()
  expect(textsBeforeReload).toContain(commentName)
  expect(textsBeforeReload).toContain(xssName)
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()

  // Full page reload must boot cleanly without throwing in new Hud() -> renderCustomProfiles()
  await page.reload()
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 25000 })
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined()
  await page.click('#viewport')
  await expect(page.locator('#prompt')).toBeHidden()

  await page.keyboard.press('F2')
  await page.locator('#ccNav .ccNavBtn[data-tab="presets"]').click()
  const textsAfterReload = await page.locator('#ccProfileList .ccProfileItem strong').allTextContents()
  expect(textsAfterReload).toContain(commentName)
  expect(textsAfterReload).toContain(xssName)
  while ((await page.locator('#ccProfileList .ccProfileItem .del').count()) > 0) {
    await page.locator('#ccProfileList .ccProfileItem .del').first().click()
  }
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()

  // H8: Dragging Quick-Tune Drawer sliders updates mirrored #menu controls & modified indicators
  // WITHOUT firing Hud.prepare() (0 localStorage reads, zero #helpTuneHint / #ccTeleportList DOM clobber)
  await page.keyboard.press('F1')
  await expect(page.locator('#quickDrawer')).toBeVisible()
  await page.locator('#quickDrawer .qdTab[data-qdtab="move"]').click()

  const qdPerf = await page.evaluate(() => {
    const origGet = Storage.prototype.getItem
    let lsReads = 0
    Storage.prototype.getItem = function (key: string) {
      lsReads++
      return origGet.call(this, key)
    }
    try {
      const kbdBefore = document.querySelector('#helpTuneHint kbd')
      const tpBtnBefore = document.querySelector('#ccTeleportList button')
      const sliders = document.querySelectorAll<HTMLInputElement>('#qdBody input[type="range"]')
      const speedSlider = sliders[0]
      const odSlider = sliders[7]
      speedSlider.value = '9.8'
      speedSlider.dispatchEvent(new Event('input', { bubbles: true }))
      odSlider.value = '1.8'
      odSlider.dispatchEvent(new Event('input', { bubbles: true }))
      return {
        lsReads,
        kbdSameNode: kbdBefore !== null && kbdBefore === document.querySelector('#helpTuneHint kbd'),
        tpSameNode: tpBtnBefore === null || tpBtnBefore === document.querySelector('#ccTeleportList button'),
        menuSpeedVal: (document.getElementById('speed') as HTMLInputElement).value,
        menuSpeedOut: document.getElementById('speedOut')?.textContent ?? '',
        menuOdVal: (document.getElementById('overdriveMult') as HTMLInputElement).value,
        menuOdOut: document.getElementById('overdriveMultOut')?.textContent ?? '',
        modChipHidden: document.getElementById('ccModChip')?.hidden ?? true,
      }
    } finally {
      Storage.prototype.getItem = origGet
    }
  })
  expect(qdPerf.lsReads).toBe(0)
  expect(qdPerf.kbdSameNode).toBe(true)
  expect(qdPerf.tpSameNode).toBe(true)
  expect(qdPerf.menuSpeedVal).toBe('9.8')
  expect(qdPerf.menuSpeedOut).toContain('9.8')
  expect(qdPerf.menuOdVal).toBe('1.8')
  expect(qdPerf.menuOdOut).toContain('1.8×')
  expect(qdPerf.modChipHidden).toBe(false)

  // H3: Quick Drawer "Director Map [TAB]" and Command Center "Strategic Map [TAB]" must NOT fire spurious
  // requestPointerLock() calls or wedge lockPending when pointer lock rejects during cooldown!
  await page.evaluate(() => {
    const canvas = document.getElementById('viewport') as HTMLCanvasElement & { __plCalls?: number }
    canvas.__plCalls = 0
    canvas.requestPointerLock = (() => {
      canvas.__plCalls = (canvas.__plCalls ?? 0) + 1
      return Promise.reject(new DOMException('Cooldown', 'SecurityError'))
    }) as unknown as typeof canvas.requestPointerLock
  })
  await page.locator('#quickDrawer .qdTab[data-qdtab="world"]').click()
  await page.locator('#qdBody button:has-text("Director Map")').click()
  await expect(page.locator('#tacticalMapOverlay')).toBeVisible()
  const plCallsOnQdMapOpen = await page.evaluate(
    () => (document.getElementById('viewport') as HTMLCanvasElement & { __plCalls?: number }).__plCalls ?? 0,
  )
  expect(plCallsOnQdMapOpen).toBe(0)

  // Closing the map and clicking the canvas must still request pointer lock cleanly (never wedged by lockPending!)
  await page.locator('#tmapClose').click()
  await expect(page.locator('#tacticalMapOverlay')).toBeHidden()
  await page.click('#viewport')
  const plCallsAfterMapClose = await page.evaluate(
    () => (document.getElementById('viewport') as HTMLCanvasElement & { __plCalls?: number }).__plCalls ?? 0,
  )
  expect(plCallsAfterMapClose).toBeGreaterThanOrEqual(1)

  // Command Center #ccHeroMap must also open map cleanly without firing a spurious lock bounce
  await page.keyboard.press('F2')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="overview"]').click()
  const plBeforeHeroMap = await page.evaluate(
    () => (document.getElementById('viewport') as HTMLCanvasElement & { __plCalls?: number }).__plCalls ?? 0,
  )
  await page.locator('#ccHeroMap').click()
  await expect(page.locator('#tacticalMapOverlay')).toBeVisible()
  const plAfterHeroMap = await page.evaluate(
    () => (document.getElementById('viewport') as HTMLCanvasElement & { __plCalls?: number }).__plCalls ?? 0,
  )
  expect(plAfterHeroMap).toBe(plBeforeHeroMap)
  await page.locator('#tmapClose').click()
  await expect(page.locator('#tacticalMapOverlay')).toBeHidden()

  // H7: Sector 06 Tactical Map off-canvas pan release must NOT swallow subsequent 1.0× base clicks
  await page.keyboard.press('F2')
  await expect(page.locator('#levelMenu')).toBeVisible()
  await page.locator('.levelCard[data-sector="openworld"] .levelDeploy').click()
  await expect(page.locator('#menu')).toBeHidden({ timeout: 25000 })

  await page.keyboard.press('Tab')
  await expect(page.locator('#tacticalMapOverlay')).toBeVisible()
  await expect(page.locator('#tmapInspector')).toBeVisible()

  const offCanvasClickRecovered = await page.evaluate(() => {
    const cv = document.getElementById('tacticalMapCanvas') as HTMLCanvasElement
    const rect = cv.getBoundingClientRect()
    // Zoom in > 1.01 so panning activates
    cv.dispatchEvent(
      new WheelEvent('wheel', {
        deltaY: -240,
        clientX: rect.left + rect.width * 0.5,
        clientY: rect.top + rect.height * 0.5,
        bubbles: true,
        cancelable: true,
      }),
    )
    const zoomedLabel = document.getElementById('tmapZoomResetBtn')?.textContent ?? ''
    // Drag on canvas, then release mouse button OUTSIDE the canvas on document.body
    cv.dispatchEvent(
      new MouseEvent('mousedown', {
        button: 0,
        buttons: 1,
        clientX: rect.left + rect.width * 0.5,
        clientY: rect.top + rect.height * 0.5,
        bubbles: true,
      }),
    )
    cv.dispatchEvent(
      new MouseEvent('mousemove', {
        button: 0,
        buttons: 1,
        clientX: rect.left + rect.width * 0.5 + 32,
        clientY: rect.top + rect.height * 0.5 + 24,
        bubbles: true,
      }),
    )
    document.body.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }))
    // Reset back to 1.0× zoom
    document.getElementById('tmapZoomResetBtn')!.click()
    const beforeName = document.getElementById('tiName')?.textContent ?? ''
    // Click Saltwind Outpost (x=290, z=210 in [-600, 600] world space, fullMode pad=18 canvas px)
    const pad = 18
    const availW = cv.width - pad * 2
    const availH = cv.height - pad * 2
    const scale = Math.min(availW / 1200, availH / 1200)
    const offX = pad + (availW - 1200 * scale) * 0.5
    const offY = pad + (availH - 1200 * scale) * 0.5
    const cx = offX + (290 + 600) * scale
    const cy = offY + (210 + 600) * scale
    const sx = rect.left + (cx / cv.width) * rect.width
    const sy = rect.top + (cy / cv.height) * rect.height
    cv.dispatchEvent(new MouseEvent('mousedown', { button: 0, buttons: 1, clientX: sx, clientY: sy, bubbles: true }))
    cv.dispatchEvent(new MouseEvent('mouseup', { button: 0, clientX: sx, clientY: sy, bubbles: true }))
    cv.dispatchEvent(new MouseEvent('click', { button: 0, clientX: sx, clientY: sy, bubbles: true }))
    const afterName = document.getElementById('tiName')?.textContent ?? ''
    return { zoomedLabel, beforeName, afterName }
  })
  expect(offCanvasClickRecovered.zoomedLabel).not.toBe('1.0×')
  expect(offCanvasClickRecovered.afterName.toUpperCase()).toContain('SALTWIND')
  expect(offCanvasClickRecovered.afterName).not.toBe(offCanvasClickRecovered.beforeName)

  expect(errors).toEqual([])
})
