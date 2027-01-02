import { expect, test } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

test('loads Super Soldier sandbox, tests weapons, Bullet Time, archetypes, and tuning menu', async ({
  page,
}, info) => {
  test.setTimeout(150_000)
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
  await expect(page.locator('.marker')).toHaveCount(5)
  await expect(page.locator('.marker:visible')).toHaveCount(0)
  await expect(page.locator('#archName')).toHaveText('VANGUARD')
  await snapshot('range')

  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  // Slot 1: VX-07 Carbine ADS + fire + reload
  await page.mouse.down({ button: 'right' })
  await expect(page.locator('#reticle')).toBeHidden()
  await snapshot('aim-vx07')
  await page.mouse.up({ button: 'right' })
  await page.mouse.down()
  await expect(page.locator('#ammo strong')).not.toHaveText('40')
  await page.mouse.up()
  await page.keyboard.press('r')
  await expect(page.locator('#ammo strong')).toHaveText('40', { timeout: 15000 })

  // Live combat toggle hotkey (H) updates top-right pill & Esc checkbox without pausing
  await expect(page.locator('#combatToggle')).toHaveClass(/passive/)
  await expect(page.locator('#combatLabel')).toHaveText('PASSIVE')
  await page.keyboard.press('h')
  await expect(page.locator('#combatToggle')).toHaveClass(/live/)
  await expect(page.locator('#combatLabel')).toHaveText('ENGAGING')
  await expect(page.locator('#message')).toContainText('ENGAGING')
  await snapshot('combat-live')
  await page.keyboard.press('h')
  await expect(page.locator('#combatToggle')).toHaveClass(/passive/)
  await expect(page.locator('#combatLabel')).toHaveText('PASSIVE')

  // Slot 1 stack (Rifles): VX-07 -> tap 1 -> K-50 Kodiak; walk forward & drop Rifleman in Bullet Time!
  await expect(page.locator('#stackBar')).toBeVisible()
  await expect(page.locator('#stackBar .active')).toHaveText('VX-07')
  await page.keyboard.press('1')
  await expect(page.locator('#gunName')).toContainText('K-50')
  await expect(page.locator('#stackBar .active')).toHaveText('K-50')
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(850)
  await page.keyboard.up('KeyW')
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(195)
  await page.keyboard.up('ArrowLeft')
  await page.keyboard.press('e')
  await expect(page.locator('#btSlot')).toHaveClass(/active/)
  await expect(page.locator('#message')).toContainText('BULLET TIME')
  await page.waitForTimeout(250)
  await snapshot('bullettime-k50')

  await page.mouse.down()
  await page.waitForTimeout(160)
  await page.mouse.up()
  await snapshot('bullettime-action')
  await page.keyboard.press('e')
  await expect(page.locator('#btSlot')).not.toHaveClass(/active/)
  await page.waitForTimeout(750)
  await snapshot('ragdoll-settled')
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(195)
  await page.keyboard.up('ArrowRight')

  // Slot 2 (Sidearms): P-42 Lancet 60-round HV-AP Pistol (single-weapon group hides #stackBar)
  await page.keyboard.press('2')
  await expect(page.locator('#gunName')).toContainText('P-42 LANCET')
  await expect(page.locator('#ammo strong')).toHaveText('60')
  await expect(page.locator('#stackBar')).toBeHidden()
  await snapshot('pistol')
  await page.mouse.down({ button: 'right' })
  await expect(page.locator('#reticle')).toBeHidden()
  await page.waitForTimeout(160)
  await snapshot('aim-pistol')
  await page.mouse.up({ button: 'right' })
  await page.mouse.down()
  await expect(page.locator('#ammo strong')).toHaveText('59')
  await page.mouse.up()
  await page.keyboard.press('r')
  await expect(page.locator('#ammo strong')).toHaveText('60', { timeout: 15000 })

  // Slot 3 (Shotguns): SG-12 Shredder 12-Gauge Shotgun
  await page.keyboard.press('3')
  await expect(page.locator('#gunName')).toContainText('SG-12')
  await expect(page.locator('#stackBar')).toBeHidden()
  await snapshot('shotgun')

  // Slot 4 stack (Melee): Solaris Lightsaber -> Phantom Katana -> Titan Shock Fist
  await page.keyboard.press('4')
  await expect(page.locator('#gunName')).toContainText('SOLARIS')
  await expect(page.locator('#ammo strong')).toHaveText('∞')
  await expect(page.locator('#stackBar')).toBeVisible()
  await expect(page.locator('#stackBar .active')).toHaveText('SOLARIS')
  await page.mouse.down({ button: 'right' })
  await expect(page.locator('#message')).toContainText('Saber Guard')
  await snapshot('saber-guard')
  await page.mouse.up({ button: 'right' })
  await page.mouse.click(683, 384)
  await page.waitForTimeout(80)
  await snapshot('saber-slash')

  await page.keyboard.press('4')
  await expect(page.locator('#gunName')).toContainText('KATANA')
  await expect(page.locator('#stackBar .active')).toHaveText('KATANA')
  await page.keyboard.press('q')
  await expect(page.locator('#rush i')).not.toHaveAttribute('style', /scaleX\(1(?:\.0+)?\)/)

  await page.keyboard.press('4')
  await expect(page.locator('#gunName')).toContainText('SHOCK FIST')
  await expect(page.locator('#stackBar .active')).toHaveText('TITAN FIST')
  await page.keyboard.press('v')
  await snapshot('third-melee')

  // Slot 5 stack (Exotic): M-90 Railgun -> X-4 Phaser -> Arc Conduit
  await page.keyboard.press('5')
  await expect(page.locator('#gunName')).toContainText('M-90 RAILGUN')
  await expect(page.locator('#ammo strong')).toHaveText('4')
  await expect(page.locator('#stackBar .active')).toHaveText('M-90 RAIL')
  await page.mouse.down()
  await expect(page.locator('#ammo strong')).toHaveText('3')
  await page.mouse.up()
  await snapshot('railgun')

  await page.keyboard.press('5')
  await expect(page.locator('#gunName')).toContainText('X-4 PHASER')
  await expect(page.locator('#ammo strong')).toHaveText('40')
  await expect(page.locator('#stackBar .active')).toHaveText('X-4 PHASER')
  await page.mouse.down()
  await expect(page.locator('#ammo strong')).not.toHaveText('40')
  await page.mouse.up()
  await snapshot('phaser')

  await page.keyboard.press('5')
  await expect(page.locator('#gunName')).toContainText('CONDUIT')
  await expect(page.locator('#stackBar .active')).toHaveText('ARC CONDUIT')
  await snapshot('third-arc-conduit')

  // C key is freed up and does NOT switch Super Soldier class or active weapon
  await page.keyboard.press('c')
  await expect(page.locator('#archName')).toHaveText('VANGUARD')
  await expect(page.locator('#gunName')).toContainText('CONDUIT')

  // Esc Command Center: verify tabbed tuning controls, Corpse duration steps, Respawn time steps, class select, add bot, reset
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="operator"]').click()
  await expect(page.locator('#bulletTimeScale')).toBeVisible()
  await expect(page.locator('#vitalGrace')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="arsenal"]').click()
  await expect(page.locator('#gore')).toBeVisible()
  await expect(page.locator('#corpseDuration')).toBeVisible()
  await expect(page.locator('#corpseDurationOut')).toHaveText('5 min')
  for (const [stepIdx, label] of [
    ['1', '7.5s'],
    ['4', '1 min'],
    ['5', '3 min'],
    ['6', '5 min'],
    ['7', '15 min'],
    ['8', 'Always'],
  ] as const) {
    await page.locator('#corpseDuration').fill(stepIdx)
    await page.locator('#corpseDuration').dispatchEvent('input')
    await expect(page.locator('#corpseDurationOut')).toHaveText(label)
  }
  await page.locator('#ccNav .ccNavBtn[data-tab="ai"]').click()
  await expect(page.locator('#respawnTime')).toBeVisible()
  await expect(page.locator('#respawnTimeOut')).toHaveText('7.5s')
  for (const [stepIdx, label] of [
    ['0', '0.5s'],
    ['2', '2s'],
    ['5', '7.5s'],
    ['7', '15s'],
    ['10', '1 min'],
  ] as const) {
    await page.locator('#respawnTime').fill(stepIdx)
    await page.locator('#respawnTime').dispatchEvent('input')
    await expect(page.locator('#respawnTimeOut')).toHaveText(label)
  }
  await page.locator('#respawn').uncheck()
  await expect(page.locator('#respawnTimeRow')).toHaveClass(/muted/)
  await page.locator('#defaults').click()
  await expect(page.locator('#respawnTimeOut')).toHaveText('7.5s')
  await expect(page.locator('#respawnTimeRow')).not.toHaveClass(/muted/)
  await page.locator('#ccNav .ccNavBtn[data-tab="arsenal"]').click()
  await expect(page.locator('#corpseDurationOut')).toHaveText('5 min')
  // Configurable Jump height slider (0.5m..12.0m) & Soldier AI selector (standard/advanced/apex)
  await page.locator('#ccNav .ccNavBtn[data-tab="operator"]').click()
  await expect(page.locator('#jumpHeight')).toBeVisible()
  await expect(page.locator('#jumpHeightOut')).toHaveText('3.0m')
  await page.locator('#jumpHeight').fill('6.5')
  await page.locator('#jumpHeight').dispatchEvent('input')
  await expect(page.locator('#jumpHeightOut')).toHaveText('6.5m')
  await page.locator('#ccNav .ccNavBtn[data-tab="ai"]').click()
  await expect(page.locator('#aiLevel')).toHaveValue('advanced')
  await expect(page.locator('#aiSummary')).toContainText('Stealth')
  await page.locator('#aiLevel').selectOption('apex')
  await expect(page.locator('#aiSummary')).toContainText('Spec-Ops')
  await page.locator('#aiLevel').selectOption('standard')
  await expect(page.locator('#aiSummary')).toContainText('Classic')
  await page.locator('#defaults').click()
  await expect(page.locator('#aiLevel')).toHaveValue('advanced')
  await page.locator('#ccNav .ccNavBtn[data-tab="operator"]').click()
  await expect(page.locator('#jumpHeightOut')).toHaveText('3.0m')
  await page.locator('#archetype').selectOption('reaper')
  await page.locator('#archetype').selectOption('vanguard')
  await page.locator('#ccNav .ccNavBtn[data-tab="ai"]').click()
  await page.locator('#squad').selectOption('heavy')
  await page.locator('#squad').selectOption('mixed')
  await page.locator('#hostile').check()
  await page.locator('#add').click()
  await expect(page.locator('.marker')).toHaveCount(6)
  await page.locator('#reset').click()
  await expect(page.locator('.marker')).toHaveCount(5)
  await snapshot('menu')

  await page.locator('#resume').click()
  await expect(page.locator('#gunName')).toContainText('VX-07')
  expect(errors).toEqual([])
})

test('lifecycle & HUD hardening: composited markers across resize, paused quality redraw, and weapon ammo sync', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })

  // Unit markers default OFF for a clean player view; [F3] debug overlay reveals them using GPU-composited translate3d transforms across resize
  await expect(page.locator('.marker:visible')).toHaveCount(0)
  await page.keyboard.press('F3')
  const marker = page.locator('.marker:visible').first()
  await expect(marker).toBeVisible()
  const initialTransform = await marker.evaluate((n) => (n as HTMLElement).style.transform)
  expect(initialTransform).toMatch(
    /^translate3d\([\d.]+px,\s*[\d.]+px,\s*0(?:px)?\)\s+translate\(-50%,\s*-100%\)$/,
  )

  await page.setViewportSize({ width: 960, height: 540 })
  await page.waitForTimeout(100)
  const resizedTransform = await marker.evaluate((n) => (n as HTMLElement).style.transform)
  expect(resizedTransform).toMatch(
    /^translate3d\([\d.]+px,\s*[\d.]+px,\s*0(?:px)?\)\s+translate\(-50%,\s*-100%\)$/,
  )
  expect(resizedTransform).not.toBe(initialTransform)
  await page.keyboard.press('F3')
  await expect(page.locator('.marker:visible')).toHaveCount(0)

  // Enter gameplay, switch stacked weapon groups (Slots 1-6 + wheel wrap), and verify cached #ammo strong stays bound
  await page.mouse.click(480, 270)
  await page.keyboard.press('1') // VX-07 -> K-50
  await expect(page.locator('#ammo strong')).toHaveText('8')
  await page.mouse.down()
  await expect(page.locator('#ammo strong')).toHaveText('7')
  await page.mouse.up()
  await page.keyboard.press('1') // K-50 -> SR-01 Oracle Smart Rifle
  await expect(page.locator('#gunName')).toContainText('SR-01 ORACLE')
  await expect(page.locator('#ammo strong')).toHaveText('28')
  await expect(page.locator('#oracleHud')).toBeVisible()
  await page.keyboard.press('2') // P-42 Lancet
  await expect(page.locator('#gunName')).toContainText('P-42 LANCET')
  await expect(page.locator('#ammo strong')).toHaveText('60')
  await expect(page.locator('#oracleHud')).toBeHidden()
  await page.keyboard.press('4') // Solaris Lightsaber
  await expect(page.locator('#ammo strong')).toHaveText('∞')
  await page.keyboard.press('4') // Phantom Katana
  await expect(page.locator('#gunName')).toContainText('KATANA')
  await page.keyboard.press('5') // M-90 Railgun
  await expect(page.locator('#ammo strong')).toHaveText('4')
  await page.keyboard.press('5') // X-4 Phaser
  await expect(page.locator('#ammo strong')).toHaveText('40')
  await page.keyboard.press('5') // Arc Conduit
  await expect(page.locator('#gunName')).toContainText('CONDUIT')
  await page.keyboard.press('6') // LD-9 Valkyrie Air Strike Designator
  await expect(page.locator('#gunName')).toContainText('VALKYRIE')
  await expect(page.locator('#ammo strong')).toHaveText('RDY')
  await page.keyboard.press('6') // LD-9 Nova Bomb Designator (last weapon in WEAPON_ORDER)
  await expect(page.locator('#gunName')).toContainText('LD-9 NOVA')
  await expect(page.locator('#ammo strong')).toHaveText('RDY')
  await page.mouse.wheel(0, 120) // Wraps cleanly back to VX-07
  await expect(page.locator('#gunName')).toContainText('VX-07')
  await expect(page.locator('#ammo strong')).toHaveText('40')

  // Pause, change render scale & restore defaults while paused, then verify canvas dimensions & clean resume
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="settings"]').click()
  await page.locator('#quality').selectOption('0.7')
  await page.locator('#defaults').click()
  const canvasDims = await page.locator('#viewport').evaluate((c) => {
    const el = c as HTMLCanvasElement
    return { w: el.width, h: el.height }
  })
  expect(canvasDims.w).toBeGreaterThan(0)
  expect(canvasDims.h).toBeGreaterThan(0)

  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()
  expect(errors).toEqual([])
})

test('pointer lock recovers cleanly after using menu and allows full 360+ degree turning', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  // Allow tests to simulate transient browser pointer-lock rejections (e.g. Escape resume / cooldown)
  await page.addInitScript(() => {
    const orig = Element.prototype.requestPointerLock
    ;(window as unknown as { __rejectLockCalls: number }).__rejectLockCalls = 0
    Element.prototype.requestPointerLock = function (...args: Parameters<typeof orig>) {
      const w = window as unknown as { __rejectLockCalls: number }
      if (w.__rejectLockCalls > 0) {
        w.__rejectLockCalls--
        const err = new DOMException('User gesture required or cooldown active', 'SecurityError')
        document.dispatchEvent(new Event('pointerlockerror'))
        return Promise.reject(err)
      }
      return orig.apply(this, args)
    }
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })

  // 1. Initial click engages pointer lock
  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')

  // 2. Open menu with Escape, interact with menu controls, and simulate Escape resume lock rejection
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="operator"]').click()
  await page.locator('#vitalOverlay').selectOption('always')
  await page.evaluate(() => {
    ;(window as unknown as { __rejectLockCalls: number }).__rejectLockCalls = 1
  })
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeHidden()

  // Should clearly prompt to recapture mouse with visible cursor instead of silently trapping at ~90 deg
  await expect(page.locator('#prompt')).toBeVisible()
  await expect(page.locator('#promptText')).toHaveText('Click to lock mouse')
  await expect
    .poll(() => page.evaluate(() => document.getElementById('viewport')!.style.cursor))
    .toBe('default')

  // Clicking canvas recaptures pointer lock without wasting ammo, hides prompt, and restores hidden cursor
  await page.mouse.click(683, 384)
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')
  await expect(page.locator('#prompt')).toBeHidden()
  await expect(page.locator('#ammo strong')).toHaveText('40')
  await expect.poll(() => page.evaluate(() => document.getElementById('viewport')!.style.cursor)).toBe('none')

  // Verify full >360 degree continuous turning works after menu recovery (compass passes through all cardinals)
  const seenCardinals = new Set<string>()
  for (let i = 0; i < 9; i++) {
    await page.evaluate(() => {
      window.dispatchEvent(new MouseEvent('mousemove', { movementX: 400, movementY: 0 }))
    })
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(undefined))))
    const visible = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#ticks b.cardinal:not([hidden])')).map(
        (n) => n.textContent ?? '',
      ),
    )
    for (const c of visible) seenCardinals.add(c)
  }
  expect(seenCardinals.has('N')).toBe(true)
  expect(seenCardinals.has('E')).toBe(true)
  expect(seenCardinals.has('S')).toBe(true)
  expect(seenCardinals.has('W')).toBe(true)

  // 3. Open menu again, simulate quick #resume click failing during Chromium's Escape cooldown,
  //    then verify pressing a gameplay key (KeyW) recaptures pointer lock cleanly.
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.evaluate(() => {
    ;(window as unknown as { __rejectLockCalls: number }).__rejectLockCalls = 1
  })
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page.locator('#prompt')).toBeVisible()

  await page.keyboard.down('KeyW')
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')
  await page.keyboard.up('KeyW')
  await expect(page.locator('#prompt')).toBeHidden()

  // Subsequent firing works normally once pointer lock is re-acquired
  await page.mouse.down()
  await expect(page.locator('#ammo strong')).not.toHaveText('40')
  await page.mouse.up()
  expect(errors).toEqual([])
})

test('exposes valid favicon, touch icon, and web app manifest assets', async ({ page }) => {
  const offline = Boolean(process.env.OFFLINE)
  await page.goto(offline ? pathToFileURL('dist/index.html').href : '/')

  const links = await page.evaluate(() =>
    Array.from(
      document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]'),
    ).map((el) => ({
      rel: el.getAttribute('rel') ?? '',
      href: el.getAttribute('href') ?? '',
      type: el.getAttribute('type') ?? '',
      sizes: el.getAttribute('sizes') ?? '',
    })),
  )

  expect(links.some((l) => l.rel === 'icon' && l.href.endsWith('favicon.ico'))).toBe(true)
  expect(
    links.some((l) => l.rel === 'icon' && l.type === 'image/svg+xml' && l.href.endsWith('favicon.svg')),
  ).toBe(true)
  expect(links.some((l) => l.rel === 'apple-touch-icon' && l.href.endsWith('apple-touch-icon.png'))).toBe(
    true,
  )
  const manifestLink = links.find((l) => l.rel === 'manifest')
  expect(manifestLink).toBeTruthy()

  const checkAsset = async (href: string) => {
    if (offline) {
      const target = resolve('dist', href)
      expect(existsSync(target), `Missing offline asset: ${target}`).toBe(true)
      return readFileSync(target)
    }
    const res = await page.request.get(new URL(href, page.url()).href)
    expect(res.status(), `Failed to fetch ${href}`).toBe(200)
    const body = await res.body()
    expect(body.byteLength).toBeGreaterThan(0)
    return body
  }

  for (const link of links) {
    const body = await checkAsset(link.href)
    if (link.rel === 'manifest') {
      const manifest = JSON.parse(body.toString('utf8')) as {
        name: string
        short_name: string
        icons: Array<{ src: string; sizes: string; type: string }>
      }
      expect(manifest.name).toContain('Super Soldier')
      expect(manifest.icons.length).toBeGreaterThanOrEqual(3)
      for (const icon of manifest.icons) {
        await checkAsset(icon.src)
      }
    }
  }
})

test('UI & input hardening: Defaults clears live combat, wheel deltaY=0 ignored, damage opacity & non-MSAA backbuffer', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })

  // Enter play
  await page.mouse.click(683, 384)
  await expect(page.locator('#hud')).toBeVisible()

  // 1. Default backbuffer has antialias=false (PostFX.sceneTarget handles MSAA) and #damage uses static gradient + opacity
  const renderChecks = await page.evaluate(() => {
    const canvas = document.getElementById('viewport') as HTMLCanvasElement
    const gl = canvas.getContext('webgl2')
    const damageStyle = getComputedStyle(document.getElementById('damage')!)
    return {
      backbufferAntialias: gl?.getContextAttributes()?.antialias ?? null,
      damageHasGradient: damageStyle.backgroundImage.includes('radial-gradient'),
      damageIdleOpacity: damageStyle.opacity,
    }
  })
  expect(renderChecks).toEqual({
    backbufferAntialias: false,
    damageHasGradient: true,
    damageIdleOpacity: '0',
  })

  // 2. Horizontal trackpad swipe (deltaY=0) and pinch-zoom (ctrlKey=true) must NOT swap weapons
  const beforeWeapon = await page.locator('#gunName').textContent()
  await page.evaluate(() => {
    const canvas = document.getElementById('viewport')!
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaX: 120, deltaY: 0, bubbles: true }))
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, ctrlKey: true, bubbles: true }))
  })
  await expect(page.locator('#gunName')).toHaveText(beforeWeapon!)

  // 3. Clicking #defaults while live combat is ENGAGING cleanly tears down hostile mode to PASSIVE
  await page.keyboard.press('KeyH')
  await expect(page.locator('#combatLabel')).toHaveText('ENGAGING')
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#defaults').click()
  await page.locator('#resume').click()
  await expect(page.locator('#combatLabel')).toHaveText('PASSIVE')

  // 4. Programmatic pause (blur) + quick resume before async pointerlockchange must NOT spuriously re-pause
  await page.mouse.click(683, 384)
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')
  await page.evaluate(() => {
    const origExit = document.exitPointerLock.bind(document)
    document.exitPointerLock = () => {
      // Simulate async pointerlockchange arriving right after a quick resume while lock is null
      Object.defineProperty(document, 'pointerLockElement', { value: null, configurable: true })
      origExit()
    }
    window.dispatchEvent(new Event('blur'))
    ;(document.getElementById('resume') as HTMLButtonElement).click()
    document.dispatchEvent(new Event('pointerlockchange'))
    delete (document as unknown as { pointerLockElement?: unknown }).pointerLockElement
    document.exitPointerLock = origExit
  })
  await expect(page.locator('#menu')).toBeHidden()
  await page.waitForTimeout(80)
  await expect(page.locator('#menu')).toBeHidden()
  expect(errors).toEqual([])
})

test('HUD hardening pass 3: stacked hotbar resets cleanly from kit 0 & Dash bar clamps on Reaper switch', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })

  // Enter play on kit 0 (VX-07)
  await page.mouse.click(683, 384)
  await expect(page.locator('#hud')).toBeVisible()

  // 1. Cycle stacked groups 4 (Solaris -> Katana) and 5 (M-90 -> X-4), then return to kit 0 (VX-07)
  await page.keyboard.press('4')
  await page.keyboard.press('4')
  await expect(page.locator('#gunName')).toContainText('KATANA')
  await page.keyboard.press('5')
  await page.keyboard.press('5')
  await expect(page.locator('#gunName')).toContainText('X-4')
  await page.keyboard.press('1')
  await expect(page.locator('#gunName')).toContainText('VX-07')

  // Verify slots 4 & 5 show cycled icons (#blade, #phaser) before reset
  await expect(page.locator('#slot-melee use')).toHaveAttribute('href', '#blade')
  await expect(page.locator('#slot-exotic use')).toHaveAttribute('href', '#phaser')

  // Open menu and click Reset range while still equipped on kit 0 -> slots 4 & 5 MUST revert visually!
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#reset').click()
  await page.locator('#resume').click()
  await expect(page.locator('#hud')).toBeVisible()
  await expect(page.locator('#slot-melee use')).toHaveAttribute('href', '#saber')
  await expect(page.locator('#slot-exotic use')).toHaveAttribute('href', '#railgun')

  // 2. Dash as Vanguard (cooldown = 1.6s), immediately pause, switch to Reaper (dashMax = 1.2s), resume ->
  // #rush i width MUST clamp to 0% (never negative CSS width falling back to 100%!)
  await page.keyboard.press('KeyQ')
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="operator"]').click()
  await page.locator('#archetype').selectOption('reaper')
  await page.locator('#resume').click()
  await expect(page.locator('#hud')).toBeVisible()
  const rushCheck = await page.evaluate(() => {
    const bar = document.querySelector('#rush i') as HTMLElement
    const style = bar.getAttribute('style') ?? ''
    const widthPx = bar.getBoundingClientRect().width
    const parentPx = bar.parentElement!.getBoundingClientRect().width
    return { style, ratio: parentPx > 0 ? widthPx / parentPx : 0 }
  })
  expect(rushCheck.style).not.toContain('-')
  expect(rushCheck.ratio).toBeLessThan(0.5)
  expect(errors).toEqual([])
})

test('touchscreen taps activate HUD buttons reliably under active pointer lock without firing weapon or double-toggling', async ({
  page,
  context,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })

  // Enter gameplay and confirm pointer lock is held on the viewport canvas
  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')

  const cdp = await context.newCDPSession(page)
  const centerOf = async (selector: string) =>
    page.locator(selector).evaluate((node) => {
      const r = node.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, bottom: r.bottom }
    })
  const touchTap = async (x: number, y: number, driftX = 0, driftY = 0, id = 1) => {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x, y, id }],
    })
    if (driftX !== 0 || driftY !== 0) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + driftX, y: y + driftY, id }],
      })
    }
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
  }

  // 1. Clean touchscreen tap on #combatToggle while pointer-locked toggles ONCE and never fires weapon
  const combatPt = await centerOf('#combatToggle')
  await touchTap(combatPt.x, combatPt.y, 0, 0, 1)
  await expect(page.locator('#combatLabel')).toHaveText('ENGAGING')
  await expect(page.locator('#ammo strong')).toHaveText('40')
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')

  // 2. Tap with 20px finger drift (which previously triggered pointercancel and dropped click) still activates
  await touchTap(combatPt.x, combatPt.y, 20, 6, 2)
  await expect(page.locator('#combatLabel')).toHaveText('PASSIVE')
  await expect(page.locator('#ammo strong')).toHaveText('40')

  // 3. Touch started on button and dragged far off cancels cleanly without toggling
  await touchTap(combatPt.x, combatPt.y, -220, 120, 3)
  await page.waitForTimeout(60)
  await expect(page.locator('#combatLabel')).toHaveText('PASSIVE')
  await expect(page.locator('#ammo strong')).toHaveText('40')

  // 4. Touch event whose target is retargeted to canvas under pointer lock still resolves button via real touch coords
  await page.evaluate(({ x, y }) => {
    const canvas = document.getElementById('viewport')!
    const touch = new Touch({ identifier: 42, target: canvas, clientX: x, clientY: y })
    canvas.dispatchEvent(
      new TouchEvent('touchstart', {
        touches: [touch],
        targetTouches: [touch],
        changedTouches: [touch],
        bubbles: true,
        cancelable: true,
      }),
    )
    canvas.dispatchEvent(
      new TouchEvent('touchend', {
        touches: [],
        targetTouches: [],
        changedTouches: [touch],
        bubbles: true,
        cancelable: true,
      }),
    )
  }, combatPt)
  await expect(page.locator('#combatLabel')).toHaveText('ENGAGING')
  await expect(page.locator('#ammo strong')).toHaveText('40')

  // 5. If a browser drops pointer lock mid-tap on an in-game HUD button, it must NOT hijack into Esc #menu
  await page.evaluate(({ x, y }) => {
    const btn = document.getElementById('combatToggle')!
    const touch = new Touch({ identifier: 43, target: btn, clientX: x, clientY: y })
    btn.dispatchEvent(
      new TouchEvent('touchstart', {
        touches: [touch],
        targetTouches: [touch],
        changedTouches: [touch],
        bubbles: true,
        cancelable: true,
      }),
    )
    document.exitPointerLock()
    btn.dispatchEvent(
      new TouchEvent('touchend', {
        touches: [],
        targetTouches: [],
        changedTouches: [touch],
        bubbles: true,
        cancelable: true,
      }),
    )
  }, combatPt)
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page.locator('#combatLabel')).toHaveText('PASSIVE')
  // Re-lock mouse cleanly
  await page.mouse.click(683, 384)
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')

  // 6. Pen/stylus PointerEvent-only tap (no TouchEvent) on #combatToggle while locked activates cleanly once
  await page.evaluate(() => {
    const btn = document.getElementById('combatToggle')!
    btn.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: 9,
        pointerType: 'pen',
        isPrimary: true,
        bubbles: true,
        cancelable: true,
      }),
    )
    btn.dispatchEvent(
      new PointerEvent('pointerup', {
        pointerId: 9,
        pointerType: 'pen',
        isPrimary: true,
        bubbles: true,
        cancelable: true,
      }),
    )
  })
  await expect(page.locator('#combatLabel')).toHaveText('ENGAGING')

  // 7. Tap #modeToggle (SECTORS) while pointer-locked opens Sector Select menu cleanly
  const modePt = await centerOf('#modeToggle')
  await touchTap(modePt.x, modePt.y, 0, 0, 4)
  await expect(page.locator('#levelMenu')).toBeVisible()
  await page.locator('#levelClose').click()
  await expect(page.locator('#levelMenu')).toBeHidden()
  await expect.poll(() => page.evaluate(() => document.pointerLockElement?.id ?? '')).toBe('viewport')

  // 8. Tap #pause (ESC MENU) even slightly below its compact 22px edge (within touch slop) opens #menu cleanly
  const pausePt = await centerOf('#pause')
  await touchTap(pausePt.x, pausePt.bottom + 5, 0, 0, 5)
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()

  expect(errors).toEqual([])
})

test('Left Ctrl crouch updates HUD stance badge and supports crouched weapon/reload controls cleanly', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#help')).toContainText('Crouch')
  await expect(page.locator('#help')).toContainText('CTRL')
  await expect(page.locator('#stanceBadge')).toBeHidden()

  // Enter gameplay
  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  // Hold Left Control -> CROUCH badge appears cleanly
  await page.keyboard.down('ControlLeft')
  await expect(page.locator('#stanceBadge')).toBeVisible()
  await expect(page.locator('#stanceBadge')).toHaveText('CROUCH')

  // Switching weapon slot while holding Left Ctrl works without browser shortcut hijacking
  await page.keyboard.press('Digit2')
  await expect(page.locator('#gunName')).toContainText('P-42')

  // Releasing Left Control stands back up and hides CROUCH badge
  await page.keyboard.up('ControlLeft')
  await expect(page.locator('#stanceBadge')).toBeHidden()

  expect(errors).toEqual([])
})

test('B key and HUD ammo pill toggle VX-07 5.56 AP & Bolter, K-50 Cryo, and M-90 Singularity cleanly', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#help')).toContainText('Switch ammo mode')
  await expect(page.locator('#ammoModeBtn')).toBeVisible()
  await expect(page.locator('#ammoModeList .active')).toHaveText('5.56 STD')
  await expect(page.locator('#ammo strong')).toHaveText('40')

  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  // VX-07 -> [B] -> 5.56mm Armor Piercing (30 rds)
  await page.keyboard.press('KeyB')
  await expect(page.locator('#ammoModeList .active')).toHaveText('5.56 AP')
  await expect(page.locator('#gunName')).toContainText('5.56 AP')
  await expect(page.locator('#caliberTag')).toContainText('5.56mm AP')
  await expect(page.locator('#ammo strong')).toHaveText('30')

  // Fire an AP round after mode-switch settle
  await page.waitForTimeout(360)
  await page.mouse.down()
  await expect(page.locator('#ammo strong')).not.toHaveText('30')
  await page.mouse.up()
  const apAmmoAfterFire = await page.locator('#ammo strong').textContent()

  // VX-07 -> [B] -> 18mm Bolter M-RPG (12 rds)
  await page.keyboard.press('KeyB')
  await expect(page.locator('#ammoModeList .active')).toHaveText('M-RPG')
  await expect(page.locator('#gunName')).toContainText('M-RPG')
  await expect(page.locator('#caliberTag')).toContainText('BOLTER')
  await expect(page.locator('#ammo strong')).toHaveText('12')

  // Fire a Bolter round after mode-switch settle, then wrap back to 5.56 STD -> 40 rds preserved!
  await page.waitForTimeout(360)
  await page.mouse.down()
  await expect(page.locator('#ammo strong')).toHaveText('11')
  await page.mouse.up()
  await page.keyboard.press('KeyB')
  await expect(page.locator('#ammoModeList .active')).toHaveText('5.56 STD')
  await expect(page.locator('#ammo strong')).toHaveText('40')

  // Cycle back into 5.56 AP -> partial AP mag count preserved, and reload refills back to 30
  await page.keyboard.press('KeyB')
  await expect(page.locator('#ammoModeList .active')).toHaveText('5.56 AP')
  await expect(page.locator('#ammo strong')).toHaveText(apAmmoAfterFire!)
  await page.keyboard.press('r')
  await expect(page.locator('#ammo strong')).toHaveText('30', { timeout: 15000 })

  // K-50 Kodiak -> [B] -> Cryo-Stasis (4 rds)
  await page.keyboard.press('Digit1')
  await expect(page.locator('#gunName')).toContainText('K-50')
  await expect(page.locator('#ammoModeBtn')).toBeVisible()
  await expect(page.locator('#ammoModeList .active')).toHaveText('.50 BMG')
  await page.keyboard.press('KeyB')
  await expect(page.locator('#ammoModeList .active')).toHaveText('CRYO')
  await expect(page.locator('#caliberTag')).toContainText('CRYO-STASIS')
  await expect(page.locator('#ammo strong')).toHaveText('4')

  // P-42 Lancet has standard ammo only -> ammo mode pill hides cleanly
  await page.keyboard.press('Digit2')
  await expect(page.locator('#gunName')).toContainText('P-42')
  await expect(page.locator('#ammoModeBtn')).toBeHidden()

  // M-90 Railgun -> crouched [B] -> Singularity Generator (2 rds)
  await page.keyboard.press('Digit5')
  await expect(page.locator('#gunName')).toContainText('M-90')
  await expect(page.locator('#ammoModeBtn')).toBeVisible()
  await page.keyboard.down('ControlLeft')
  await page.keyboard.press('KeyB')
  await page.keyboard.up('ControlLeft')
  await expect(page.locator('#ammoModeList .active')).toHaveText('SINGULARITY')
  await expect(page.locator('#caliberTag')).toContainText('SINGULARITY')
  await expect(page.locator('#ammo strong')).toHaveText('2')

  expect(errors).toEqual([])
})

test('hardening H1 & H2: LMB confirm of [X] orbital drop zone never discharges VX-07, and Escape pause cancels primed drop without phantom salvo', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })
  await expect(page.locator('#ammo strong')).toHaveText('40')

  // Focus canvas into active gameplay
  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  // H1 live E2E: hold [X] to prime drop zone, press Escape to pause, release [X], resume -> NO phantom drop or hostile flip!
  await page.keyboard.down('KeyX')
  await expect(page.locator('#message')).toContainText('DESIGNATING ORBITAL DROP ZONE', { timeout: 5000 })
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.keyboard.up('KeyX')
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()
  await page.waitForTimeout(250)
  await expect(page.locator('#combatToggle')).toHaveClass(/passive/)
  await expect(page.locator('#ammo strong')).toHaveText('40')

  // H2 live E2E: hold [X] to prime drop zone, click LMB to confirm -> drop launches with ZERO rounds discharged from VX-07!
  await page.keyboard.down('KeyX')
  await expect(page.locator('#message')).toContainText('DESIGNATING ORBITAL DROP ZONE', { timeout: 5000 })
  await page.mouse.down({ button: 'left' })
  await page.mouse.up({ button: 'left' })
  await page.keyboard.up('KeyX')
  await page.waitForTimeout(250)
  await expect(page.locator('#ammo strong')).toHaveText('40')
  await expect(page.locator('#combatToggle')).toHaveClass(/live/)

  expect(errors).toEqual([])
})

test('Ctrl+W close protection: fullscreen keyboard lock, beforeunload guard, repeat prevention, HUD clearance, and Toggle Crouch mode', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })

  await page.addInitScript(() => {
    const win = window as unknown as {
      __kbLog: Array<{ op: 'lock' | 'unlock'; keys?: string[]; rejected?: boolean }>
      __kbRejectNext: number
      __kbDelayMs: number
    }
    win.__kbLog = []
    win.__kbRejectNext = 0
    win.__kbDelayMs = 0
    const nav = navigator as Navigator & {
      keyboard?: { lock?: (keys?: string[]) => Promise<void>; unlock?: () => void }
    }
    if (nav.keyboard && typeof nav.keyboard.lock === 'function') {
      const origLock = nav.keyboard.lock.bind(nav.keyboard)
      nav.keyboard.lock = async (keys?: string[]) => {
        if (win.__kbDelayMs > 0) {
          await new Promise((r) => setTimeout(r, win.__kbDelayMs))
        }
        if (win.__kbRejectNext > 0) {
          win.__kbRejectNext--
          win.__kbLog.push({ op: 'lock', keys: keys ? [...keys] : undefined, rejected: true })
          throw new DOMException('Keyboard lock denied', 'SecurityError')
        }
        win.__kbLog.push({ op: 'lock', keys: keys ? [...keys] : undefined, rejected: false })
        await origLock(keys)
      }
      const origUnlock = nav.keyboard.unlock?.bind(nav.keyboard)
      nav.keyboard.unlock = () => {
        win.__kbLog.push({ op: 'unlock' })
        origUnlock?.()
      }
    }
  })

  await page.goto(process.env.OFFLINE ? pathToFileURL('dist/index.html').href : '/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })

  // 0. Verify #stats never collides with #compass across desktop and compact viewports
  for (const vp of [
    { width: 1920, height: 1080 },
    { width: 1366, height: 768 },
    { width: 1280, height: 720 },
    { width: 1024, height: 768 },
    { width: 800, height: 600 },
  ]) {
    await page.setViewportSize(vp)
    const clearance = await page.evaluate(() => {
      const compass = document.getElementById('compass')!.getBoundingClientRect()
      const stats = document.getElementById('stats')!.getBoundingClientRect()
      return { compassRight: compass.right, statsLeft: stats.left, gap: stats.left - compass.right }
    })
    expect(
      clearance.gap,
      `#stats overlapped #compass at ${vp.width}x${vp.height}: ${JSON.stringify(clearance)}`,
    ).toBeGreaterThanOrEqual(0)
  }
  await page.setViewportSize({ width: 1366, height: 768 })

  const checkBeforeUnloadPrevented = () =>
    page.evaluate(() => {
      const ev = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(ev)
      return ev.defaultPrevented
    })

  // 1. Before entering active play (ready state), beforeunload does NOT block closing the tab
  expect(await checkBeforeUnloadPrevented()).toBe(false)

  // Enter gameplay
  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  // 2. While actively running, beforeunload DOES guard against accidental Ctrl+W tab closure
  expect(await checkBeforeUnloadPrevented()).toBe(true)

  // 3. Repeat keydown & Ctrl+Shift gameplay combos while crouched are prevented; DevTools shortcuts stay unblocked
  await page.keyboard.down('ControlLeft')
  await expect(page.locator('#stanceBadge')).toBeVisible()
  const keyChecks = await page.evaluate(() => {
    const dispatch = (init: KeyboardEventInit) => {
      const ev = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
      window.dispatchEvent(ev)
      return ev.defaultPrevented
    }
    return {
      ctrlWRepeat: dispatch({ code: 'KeyW', key: 'w', ctrlKey: true, repeat: true }),
      ctrlShiftW: dispatch({ code: 'KeyW', key: 'W', ctrlKey: true, shiftKey: true }),
      ctrlShiftR: dispatch({ code: 'KeyR', key: 'R', ctrlKey: true, shiftKey: true }),
      ctrlShiftQ: dispatch({ code: 'KeyQ', key: 'Q', ctrlKey: true, shiftKey: true }),
      ctrlShiftT: dispatch({ code: 'KeyT', key: 'T', ctrlKey: true, shiftKey: true }),
      ctrlShiftI: dispatch({ code: 'KeyI', key: 'I', ctrlKey: true, shiftKey: true }),
      ctrlShiftC: dispatch({ code: 'KeyC', key: 'C', ctrlKey: true, shiftKey: true }),
    }
  })
  expect(keyChecks).toEqual({
    ctrlWRepeat: true,
    ctrlShiftW: true,
    ctrlShiftR: true,
    ctrlShiftQ: true,
    ctrlShiftT: true,
    ctrlShiftI: false,
    ctrlShiftC: false,
  })

  // 4. Cancelling beforeunload clears held keys so ControlLeft/KeyW never stick down, AND blur/pointerlock while crouching still guards unload
  await page.keyboard.down('KeyW')
  expect(await checkBeforeUnloadPrevented()).toBe(true)
  // After beforeunload prevented unload, held keys were cleared so releasing isn't needed to stand up
  await expect(page.locator('#stanceBadge')).toBeHidden()
  await page.keyboard.up('KeyW')
  await page.keyboard.up('ControlLeft')

  // Re-crouch, then verify pointerlockchange drop while crouched still guards immediate beforeunload
  await page.keyboard.down('ControlLeft')
  await expect(page.locator('#stanceBadge')).toBeVisible()
  const unlockCrouchUnloadGuarded = await page.evaluate(() => {
    document.exitPointerLock()
    const ev = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(ev)
    return ev.defaultPrevented
  })
  expect(unlockCrouchUnloadGuarded).toBe(true)
  await page.keyboard.up('ControlLeft')
  await expect(page.locator('#menu')).toBeVisible()

  // Resume, then explicitly pause via Escape -> beforeunload does NOT block intentional close while paused
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  expect(await checkBeforeUnloadPrevented()).toBe(false)

  // 5. Rejected keyboard.lock() in fullscreen must NOT display the false "CTRL+W CAPTURE ACTIVE" toast
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()
  await page.evaluate(() => {
    ;(window as unknown as { __kbRejectNext: number }).__kbRejectNext = 4
  })
  await page.keyboard.press('F11')
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
  await expect(page.locator('#message')).toHaveText('FULLSCREEN ACTIVE')
  await page.keyboard.press('F11')
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false)

  // 6. Fullscreen (F11) engages Keyboard Lock with KeyW (and WITHOUT Tab so Alt+Tab isn't trapped),
  //    narrows to ['Escape'] on pause, defers Esc resume on hold vs tap, and unlocks on exit
  await page.evaluate(() => {
    ;(window as unknown as { __kbRejectNext: number }).__kbRejectNext = 0
  })
  await page.keyboard.press('F11')
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true)
  await expect(page.locator('#fullscreenToggle')).toHaveClass(/active/)
  await expect(page.locator('#message')).toContainText('CTRL+W CAPTURE ACTIVE')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const log = (window as unknown as { __kbLog: Array<{ op: string; keys?: string[]; rejected?: boolean }> })
          .__kbLog
        const last = log[log.length - 1]
        return (
          last?.op === 'lock' &&
          !last.rejected &&
          Boolean(last.keys?.includes('KeyW')) &&
          !last.keys?.includes('Tab')
        )
      }),
    )
    .toBe(true)

  // Pausing while in fullscreen narrows keyboard lock to Escape only (so Ctrl+W works while paused)
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await expect(page.locator('#menuFullscreen')).toHaveClass(/active/)
  await expect(page.locator('#menuFullscreen')).toHaveAttribute('aria-pressed', 'true')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const log = (window as unknown as { __kbLog: Array<{ op: string; keys?: string[]; rejected?: boolean }> })
          .__kbLog
        const last = log[log.length - 1]
        return last?.op === 'lock' && !last.rejected && last.keys?.length === 1 && last.keys[0] === 'Escape'
      }),
    )
    .toBe(true)

  // Holding Esc while paused in fullscreen does NOT immediately unpause into combat; short tap DOES resume
  await page.keyboard.down('Escape')
  await page.waitForTimeout(420)
  await expect(page.locator('#menu')).toBeVisible()
  await page.keyboard.up('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeHidden()

  // Rapid pause -> resume under delayed keyboard.lock() converges cleanly to PLAY lock (no out-of-order stale lock)
  await page.evaluate(() => {
    ;(window as unknown as { __kbDelayMs: number }).__kbDelayMs = 80
  })
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="settings"]').click()
  await page.locator('#crouchMode').selectOption('toggle')
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()
  await expect
    .poll(() =>
      page.evaluate(() => {
        const log = (window as unknown as { __kbLog: Array<{ op: string; keys?: string[]; rejected?: boolean }> })
          .__kbLog
        const last = log[log.length - 1]
        return last?.op === 'lock' && !last.rejected && Boolean(last.keys?.includes('KeyW'))
      }),
    )
    .toBe(true)
  await page.evaluate(() => {
    ;(window as unknown as { __kbDelayMs: number }).__kbDelayMs = 0
  })

  // Exit fullscreen via #menuFullscreen button -> unlocks Keyboard Lock cleanly
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#menuFullscreen').click()
  await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(false)
  await expect(page.locator('#menuFullscreen')).toHaveAttribute('aria-pressed', 'false')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const log = (window as unknown as { __kbLog: Array<{ op: string; keys?: string[] }> }).__kbLog
        return log[log.length - 1]?.op === 'unlock'
      }),
    )
    .toBe(true)
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()

  // 7. Toggle Crouch mode allows crouched WASD movement without holding Ctrl+W
  await page.keyboard.press('ControlLeft')
  await expect(page.locator('#stanceBadge')).toBeVisible()
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(160)
  await page.keyboard.up('KeyW')
  await expect(page.locator('#stanceBadge')).toBeVisible()

  // Tapping Left Ctrl again stands back up
  await page.keyboard.press('ControlLeft')
  await expect(page.locator('#stanceBadge')).toBeHidden()

  // Tapping Left Ctrl then Shift stands back up into sprint
  await page.keyboard.press('ControlLeft')
  await expect(page.locator('#stanceBadge')).toBeVisible()
  await page.keyboard.press('ShiftLeft')
  await expect(page.locator('#stanceBadge')).toBeHidden()

  // Restore defaults resets crouchMode back to Hold (Left Ctrl)
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="settings"]').click()
  await page.locator('#defaults').click()
  await expect(page.locator('#crouchMode')).toHaveValue('hold')

  expect(errors).toEqual([])
})
