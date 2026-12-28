import { test, expect } from '@playwright/test'

test('player grenades simulation: Frag shrapnel cover/anatomy, HE environment demolition, Forever War Nova exact vaporization, supply limits & Nova Bomb airstrike', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const dspUrl = '/src/audioDsp.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { synthHeGrenadeBlast, synthNovaDetonation }: typeof import('../src/audioDsp') = await import(
      dspUrl
    )
    const g = await createSandbox()
    g.settings.god = true

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }

    // ------------------------------------------------------------------
    // 1. Supply defaults & cycling (Sandbox = Unlimited, Mission = Tactical 4/2/1, configurable limits)
    // ------------------------------------------------------------------
    const sandboxDefaultUnlimited =
      g.settings.grenadeSupply === 'unlimited' &&
      !Number.isFinite(g.remainingGrenades('frag')) &&
      !Number.isFinite(g.remainingGrenades('he')) &&
      !Number.isFinite(g.remainingGrenades('nova'))

    // Cycle Frag -> HE -> Nova -> Frag via KeyT
    const cycleSeq: string[] = [g.selectedGrenade]
    g.key('KeyT')
    cycleSeq.push(g.selectedGrenade)
    g.key('KeyT')
    cycleSeq.push(g.selectedGrenade)
    g.key('KeyT')
    cycleSeq.push(g.selectedGrenade)

    // Test finite limit in sandbox
    g.setGrenadeSupply('2')
    const limitedStart = g.remainingGrenades('frag') === 2 && g.remainingGrenades('nova') === 2
    // Tap G -> release G -> throws 1 frag and decrements count to 1
    g.key('KeyG')
    run(2)
    g.keys.delete('KeyG')
    run(1)
    const afterOneThrow = g.remainingGrenades('frag') === 1 && g.grenades.length === 1
    // Pause/release while cooking cancels safely WITHOUT consuming ammo or throwing!
    run(25)
    g.key('KeyG')
    run(12)
    const cookingActive = g.grenadePrime !== null
    g.release()
    run(1)
    const cancelSafe = g.grenadePrime === null && g.remainingGrenades('frag') === 1

    // Test cooking reduces thrown fuse compared to tap throw
    g.setGrenadeSupply('unlimited')
    g.reset()
    g.settings.god = true
    g.selectGrenade('frag')
    g.key('KeyG')
    run(50) // ~0.83s cook
    const cookedHoldFuse = g.grenadePrime ? g.grenadePrime.fuse : 99
    g.keys.delete('KeyG')
    run(1)
    const cookedThrownFuse = g.grenades[0] ? g.grenades[0].fuse : 99
    const cookWorked = cookedHoldFuse < 1.8 && cookedThrownFuse < 1.8 && g.grenades[0]?.fromPlayer === true

    // Test Mission default tactical supply (4 Frag / 2 HE / 1 Nova) and Sandbox restore
    g.setMode('mission')
    const missionTacticalSupply =
      g.settings.grenadeSupply === 'tactical' &&
      g.remainingGrenades('frag') === 4 &&
      g.remainingGrenades('he') === 2 &&
      g.remainingGrenades('nova') === 1
    g.setMode('sandbox')
    const sandboxRestoredUnlimited =
      g.settings.grenadeSupply === 'unlimited' && !Number.isFinite(g.remainingGrenades('nova'))

    // ------------------------------------------------------------------
    // 2. Fragment Grenade: cover blocks fragments; exposed distant target is NOT guaranteed-killed!
    // ------------------------------------------------------------------
    g.reset()
    g.settings.god = true
    g.settings.hostile = false
    // Place bot 0 directly behind intact concrete Jersey barrier #2 at (-9, 7.2) -> bot at (-9, 0.99, 5.9), blast on +Z side (-9, 0.4, 8.4)
    g.bots[0].body.setTranslation(new V(-9.0, 0.99, 5.9), true)
    // Place bot 1 in the open at 6.5m away from frag detonation -> realistic sparse fragment chance (not auto-nuked!)
    g.bots[1].body.setTranslation(new V(-2.5, 0.99, 8.4), true)
    run(4)
    const fragVis = g.fx.acquireGrenade('frag')!
    g.grenades.push({
      visual: fragVis,
      pos: new V(-9.0, 0.35, 8.35),
      previous: new V(-9.0, 0.35, 8.35),
      vel: new V(),
      rot: new V(),
      fuse: 0.01,
      maxFuse: 2.35,
      beepTimer: 1,
      owner: g.player,
      kind: 'frag',
      fromPlayer: true,
      blastRadius: 5.2,
    })
    run(3)
    const fragBlockedByCover = g.bots[0].anatomy.alive && g.bots[0].anatomy.clotCount === 0
    const fragDidNotCarveWalls = g.destruction.records.length === 0

    // ------------------------------------------------------------------
    // 3. High Explosive Grenade: configurable blast radius, breaches static bunker wall,
    //    demolishes barriers/crates/barrels, craters floor, kills enemies inside concussive wave!
    // ------------------------------------------------------------------
    g.reset()
    g.settings.god = true
    g.settings.hostile = false
    g.settings.heBlastRadius = 5.5
    // Verify solid Bunker 01 front wall blocks raycast BEFORE HE blast!
    // Bunker 01 sits at (-10.5, 2.1, -2.7) with size (10.6, 4.2, 7.2) => front face at z = +0.9, back face at z = -6.3
    // Perimeter concrete wall at z = -22 (4 x 2.88 x 0.42) — clean thin 0.42m wall to punch right through!
    const wallRayStart = new V(0, 1.4, -20.0)
    const wallRayDir = new V(0, 0, -1)
    const beforeHeWallHit = (
      g as unknown as {
        rayEnvironment: (o: InstanceType<typeof V>, d: InstanceType<typeof V>, l: number) => unknown
      }
    ).rayEnvironment(wallRayStart, wallRayDir, 4.0)
    const wallSolidBeforeHe = !!beforeHeWallHit

    // Place a soldier right near the perimeter wall at (0, 0.99, -19.5) and detonate HE at (0, 1.2, -21.6)
    g.bots[0].body.setTranslation(new V(0, 0.99, -19.5), true)
    // Also place a soldier safely outside HE radius at (12, 0.99, -19.5)
    g.bots[1].body.setTranslation(new V(12, 0.99, -19.5), true)
    run(3)
    const heVis = g.fx.acquireGrenade('he')!
    g.grenades.push({
      visual: heVis,
      pos: new V(0, 1.2, -21.55),
      previous: new V(0, 1.2, -21.55),
      vel: new V(),
      rot: new V(),
      fuse: 0.01,
      maxFuse: 2.55,
      beepTimer: 1,
      owner: g.player,
      kind: 'he',
      fromPlayer: true,
      blastRadius: g.settings.heBlastRadius,
    })
    run(4)
    const afterHeWallHit = (
      g as unknown as {
        rayEnvironment: (o: InstanceType<typeof V>, d: InstanceType<typeof V>, l: number) => unknown
      }
    ).rayEnvironment(wallRayStart, wallRayDir, 4.0)
    const heBreachedStaticWall = wallSolidBeforeHe && !afterHeWallHit && g.heWallsBreached > 0
    const heKilledInside = !g.bots[0].anatomy.alive
    const heSparedOutside = g.bots[1].anatomy.alive

    // Also verify HE demolishes Jersey barrier straight to stage 3 & explodes barrel nearby
    const barrier0 = g.destructibles.barriers.find((b) => b.barrierId === 0 && b.segmentIndex === 1)!
    const heVis2 = g.fx.acquireGrenade('he')!
    g.grenades.push({
      visual: heVis2,
      pos: barrier0.worldCenter.clone().add(new V(0, 0.3, 0.5)),
      previous: barrier0.worldCenter.clone(),
      vel: new V(),
      rot: new V(),
      fuse: 0.01,
      maxFuse: 2.55,
      beepTimer: 1,
      owner: g.player,
      kind: 'he',
      fromPlayer: true,
      blastRadius: 5.5,
    })
    run(4)
    const heDemolishedBarrier = barrier0.stage === 3

    // ------------------------------------------------------------------
    // 4. Forever War Nova Grenade: exact spherical vaporization!
    //    - Inside R (4.5m): soldier completely vaporized (NO corpse, NO ragdoll, hidden mesh!),
    //      barrier completely erased (NO rubble stub!), fuel barrel erased with ZERO secondary fireball,
    //      static wall cleanly bored through!
    //    - Outside R (5.4m): soldier 100% untouched!
    // ------------------------------------------------------------------
    g.reset()
    g.settings.god = true
    g.settings.hostile = false
    g.settings.novaBlastRadius = 4.5
    const novaCenter = new V(-3.34, 0.65, 6.88) // right on top of fuel barrel at (-3.34, 6.88)!
    // Place bot 0 strictly INSIDE sphere (dist = 2.8m)
    g.bots[0].body.setTranslation(new V(-0.54, 0.99, 6.88), true)
    // Place bot 1 strictly OUTSIDE sphere (dist = 5.4m > 4.5m)
    g.bots[1].body.setTranslation(new V(2.06, 0.99, 6.88), true)
    run(3)
    const barrelBefore = g.barrelExplosions
    const nearBarrel = g.props.find((p) => p.isBarrel && p.home.distanceTo(novaCenter) < 1.2)!
    const novaVis = g.fx.acquireGrenade('nova')!
    g.grenades.push({
      visual: novaVis,
      pos: novaCenter.clone(),
      previous: novaCenter.clone(),
      vel: new V(),
      rot: new V(),
      fuse: 0.01,
      maxFuse: 2.75,
      beepTimer: 1,
      owner: g.player,
      kind: 'nova',
      fromPlayer: true,
      blastRadius: g.settings.novaBlastRadius,
    })
    run(4)
    const novaVaporizedInsideBot =
      !g.bots[0].anatomy.alive &&
      g.bots[0].corpseCleared &&
      !g.bots[0].model.root.visible &&
      !g.bots[0].shade.visible &&
      g.bots[0].ragdoll === undefined &&
      g.novaVaporizations >= 1
    const novaSparedOutsideBot =
      g.bots[1].anatomy.alive &&
      g.bots[1].anatomy.plateHp === g.bots[1].anatomy.plateMax &&
      g.bots[1].anatomy.clotCount === 0
    const novaVaporizedBarrelSilently = nearBarrel.destroyed && g.barrelExplosions === barrelBefore

    // Verify Nova completely erases a Jersey barrier (ALL 4 stages hidden — ZERO rubble stub!) & carves static wall!
    const barrier2 = g.destructibles.barriers.find((b) => b.barrierId === 2 && b.segmentIndex === 1)!
    g.triggerNovaVaporization(barrier2.worldCenter.clone().add(new V(0, 0.4, 0)), 4.5, {
      mega: false,
      fromPlayer: true,
      fromAirstrike: false,
    })
    const novaErasedBarrierCompletely =
      barrier2.vaporized === true &&
      barrier2.stages.every((st) => !st.visible) &&
      !barrier2.collider.isEnabled()

    // Verify Nova carves exact clean hole straight through perimeter wall at x=4, z=-22!
    const nRayStart = new V(4, 1.4, -20.0)
    const beforeNovaWall = (
      g as unknown as {
        rayEnvironment: (o: InstanceType<typeof V>, d: InstanceType<typeof V>, l: number) => unknown
      }
    ).rayEnvironment(nRayStart, wallRayDir, 4.0)
    g.triggerNovaVaporization(new V(4, 1.4, -22.0), 3.0, {
      mega: false,
      fromPlayer: true,
      fromAirstrike: false,
    })
    const afterNovaWall = (
      g as unknown as {
        rayEnvironment: (o: InstanceType<typeof V>, d: InstanceType<typeof V>, l: number) => unknown
      }
    ).rayEnvironment(nRayStart, wallRayDir, 4.0)
    const novaCarvedCleanWallHole = !!beforeNovaWall && !afterNovaWall

    // Verify full reset restores all walls, barriers, and zero scene leaks!
    const sceneCountBeforeReset = g.scene.children.length
    g.reset()
    const restoredWallAfterReset = !!(
      g as unknown as {
        rayEnvironment: (o: InstanceType<typeof V>, d: InstanceType<typeof V>, l: number) => unknown
      }
    ).rayEnvironment(nRayStart, wallRayDir, 4.0)
    const restoredBarrierAfterReset =
      !barrier2.vaporized && barrier2.stages[0].visible && barrier2.collider.isEnabled()
    const zeroCarvesAfterReset = g.destruction.records.length === 0
    const sceneLeakFree = g.scene.children.length <= sceneCountBeforeReset

    // ------------------------------------------------------------------
    // 5. LD-9 Nova Bomb Airstrike on Slot [6] (Ironspire Vault)
    // ------------------------------------------------------------------
    g.setMode('airstrike')
    g.settings.god = true
    g.key('Digit6') // LD-9 Valkyrie
    const firstSlot6IsJdam = g.weaponId === 'airstrike'
    g.key('Digit6') // LD-9 Nova Bomb!
    const secondSlot6IsNova = g.weaponId === 'novastrike'
    const baseCenter = g.sector.airstrikeZone!.center.clone()
    const novaStrikeCalled = g.callAirstrike(baseCenter, 'nova')
    run(220) // ~3.66s: jet flies over, drops Nova Bomb at t=1.65s, impacts at t=2.62s & vaporizes Ironspire!
    const novaBombCrateredBase =
      !!g.sector.isBaseCratered?.() && g.mission.hvtEliminated && g.novaVaporizations > 0

    // ------------------------------------------------------------------
    // 6. Audio DSP synthesis hygiene (zero NaN/Inf, finite peak amplitude)
    // ------------------------------------------------------------------
    const heAudio = synthHeGrenadeBlast(22050, 0)
    const novaSmallAudio = synthNovaDetonation(22050, false, 0)
    const novaMegaAudio = synthNovaDetonation(22050, true, 0)
    const audioFinite = (s: readonly [Float32Array, Float32Array]) => {
      let peak = 0
      for (const ch of s) {
        for (let i = 0; i < ch.length; i++) {
          const v = Math.abs(ch[i])
          if (!Number.isFinite(v)) return false
          if (v > peak) peak = v
        }
      }
      return peak > 0.05 && peak <= 1.05
    }
    const dspClean = audioFinite(heAudio) && audioFinite(novaSmallAudio) && audioFinite(novaMegaAudio)

    return {
      sandboxDefaultUnlimited,
      cycleSeq,
      limitedStart,
      afterOneThrow,
      cookingActive,
      cancelSafe,
      cookWorked,
      missionTacticalSupply,
      sandboxRestoredUnlimited,
      fragBlockedByCover,
      fragDidNotCarveWalls,
      heBreachedStaticWall,
      heKilledInside,
      heSparedOutside,
      heDemolishedBarrier,
      novaVaporizedInsideBot,
      novaSparedOutsideBot,
      novaVaporizedBarrelSilently,
      novaErasedBarrierCompletely,
      novaCarvedCleanWallHole,
      restoredWallAfterReset,
      restoredBarrierAfterReset,
      zeroCarvesAfterReset,
      sceneLeakFree,
      firstSlot6IsJdam,
      secondSlot6IsNova,
      novaStrikeCalled,
      novaBombCrateredBase,
      dspClean,
    }
  })

  expect(results).toEqual({
    sandboxDefaultUnlimited: true,
    cycleSeq: ['frag', 'he', 'nova', 'frag'],
    limitedStart: true,
    afterOneThrow: true,
    cookingActive: true,
    cancelSafe: true,
    cookWorked: true,
    missionTacticalSupply: true,
    sandboxRestoredUnlimited: true,
    fragBlockedByCover: true,
    fragDidNotCarveWalls: true,
    heBreachedStaticWall: true,
    heKilledInside: true,
    heSparedOutside: true,
    heDemolishedBarrier: true,
    novaVaporizedInsideBot: true,
    novaSparedOutsideBot: true,
    novaVaporizedBarrelSilently: true,
    novaErasedBarrierCompletely: true,
    novaCarvedCleanWallHole: true,
    restoredWallAfterReset: true,
    restoredBarrierAfterReset: true,
    zeroCarvesAfterReset: true,
    sceneLeakFree: true,
    firstSlot6IsJdam: true,
    secondSlot6IsNova: true,
    novaStrikeCalled: true,
    novaBombCrateredBase: true,
    dspClean: true,
  })
})

test('live browser E2E: grenade HUD slot, T cycling, G cook/throw, crouch throw, Esc settings & LD-9 Nova optics', async ({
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

  await page.goto('/')
  await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 15000 })
  await page.mouse.click(683, 384)
  await expect(page.locator('#prompt')).toBeHidden()

  // 1. Grenade HUD slot starts on FRAG with ∞ in Sandbox
  await expect(page.locator('#grenadeSlot')).toBeVisible()
  await expect(page.locator('#grenadeTag')).toHaveText('FRAG')
  await expect(page.locator('#grenadeCount')).toHaveText('∞')

  // 2. Press T to cycle FRAG -> HE -> NOVA -> FRAG
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('HE')
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('NOVA')
  await snapshot('hud-nova-selected')

  // 3. Hold G to cook Nova grenade (verify cooking class & banner), release G to throw & capture detonation + obsidian crater!
  await page.keyboard.down('KeyG')
  await expect(page.locator('#grenadeSlot')).toHaveClass(/cooking/)
  await expect(page.locator('#message')).toContainText('COOKING M-1000 NOVA')
  await page.waitForTimeout(350)
  await snapshot('cooking-nova-arc')
  await page.keyboard.up('KeyG')
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/cooking/)
  await page.waitForTimeout(2900)
  await snapshot('nova-crater-aftermath')

  // 4. Crouch (Left Ctrl) + T cycle & G throw works seamlessly without browser shortcut hijack
  await page.keyboard.down('ControlLeft')
  await page.keyboard.press('KeyT')
  await expect(page.locator('#grenadeTag')).toHaveText('FRAG')
  await page.keyboard.up('ControlLeft')

  // 5. Esc Settings Menu: tune Grenade supply to finite limit ('2'), tune HE & Nova blast radii!
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await expect(page.locator('#grenadeSupply')).toHaveValue('unlimited')
  await page.locator('#grenadeSupply').selectOption('2')
  await page.locator('#heBlastRadius').fill('8')
  await page.locator('#heBlastRadius').dispatchEvent('input')
  await expect(page.locator('#heBlastRadiusOut')).toHaveText('8.0m')
  await page.locator('#novaBlastRadius').fill('6')
  await page.locator('#novaBlastRadius').dispatchEvent('input')
  await expect(page.locator('#novaBlastRadiusOut')).toHaveText('6.0m')
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page.locator('#grenadeCount')).toHaveText('2')

  // Throw one frag -> count decrements cleanly from 2 to 1!
  await page.keyboard.down('KeyG')
  await page.waitForTimeout(80)
  await page.keyboard.up('KeyG')
  await expect(page.locator('#grenadeCount')).toHaveText('1')

  // 6. Switch to Mission sector (Blackglass Compound) -> defaults to Tactical (4 Frag / 2 HE / 1 Nova)!
  await page.keyboard.press('m')
  await expect(page.locator('#levelMenu')).toBeVisible()
  await page.locator('#levelMenu .levelCard[data-sector="mission"] .levelDeploy').click()
  await expect(page.locator('#grenadeTag')).toHaveText('FRAG')
  await expect(page.locator('#grenadeCount')).toHaveText('4')
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('HE')
  await expect(page.locator('#grenadeCount')).toHaveText('2')
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('NOVA')
  await expect(page.locator('#grenadeCount')).toHaveText('1')

  // 7. Slot [6] Ordnance stack: press 6 -> LD-9 Valkyrie, press 6 again -> LD-9 Nova + cyan optical HUD!
  await page.keyboard.press('6')
  await expect(page.locator('#gunName')).toContainText('LD-9 VALKYRIE')
  await expect(page.locator('#stackBar')).toBeVisible()
  await expect(page.locator('#stackBar .active')).toHaveText('AIR STRIKE')
  await page.keyboard.press('6')
  await expect(page.locator('#gunName')).toContainText('LD-9 NOVA')
  await expect(page.locator('#stackBar .active')).toHaveText('NOVA BOMB')
  await page.mouse.down({ button: 'right' })
  await expect(page.locator('#designatorHud')).toBeVisible()
  await expect(page.locator('#designatorHud')).toHaveClass(/nova/)
  await expect(page.locator('#desHeader')).toContainText('LD-9 NOVA')
  await page.waitForTimeout(160)
  await snapshot('nova-designator-optics')
  await page.mouse.up({ button: 'right' })

  expect(errors).toEqual([])
})
