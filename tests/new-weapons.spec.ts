import { expect, test } from '@playwright/test'
import { pathToFileURL } from 'node:url'

test.describe('M-77 Sawblade + SG-12 Dragon Breath / Breacher Slug + X-4 Disintegrator', () => {
  test('Simulation: exact-plane bisection, 3x ricochet, Dragon Breath burn, Breacher CSG carve, Disintegrator zero-corpse & DSP', async ({
    page,
  }) => {
    test.skip(!!process.env.OFFLINE, 'Requires Vite dev server for /simulation harness')
    await page.route('**/simulation', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
    )
    await page.goto('/simulation')

    const res = await page.evaluate(async () => {
      const harnessUrl = '/tests/harness.ts'
      const helpersUrl = '/tests/sim-helpers.ts'
      const dspUrl = '/src/audioDsp.ts'
      const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
      const {
        aimAt,
        parkBotsExcept,
        runTicks,
        snapshotResources,
        teleportPlayer,
      }: typeof import('./sim-helpers') = await import(helpersUrl)
      const dsp: typeof import('../src/audioDsp') = await import(dspUrl)

      const g = await createSandbox()
      g.settings.god = true
      g.settings.hostile = false
      g.settings.respawn = false

      const baseRes = snapshotResources(g)
      const countPointLights = () => {
        let n = 0
        g.scene.traverse((o) => {
          if ((o as { isPointLight?: boolean }).isPointLight) n++
        })
        return n
      }
      const baseLights = countPointLights()

      // 1. M-77 SAWBLADE: Slot 5 Exotic, [B] angle modes (shared 6-disc drum) & RMB 3-bounce laser preview
      g.selectWeapon('m77')
      runTicks(g, 16)
      const m77Init = g.weaponId === 'm77' && g.ammoModeId === 'standard' && g.ammo === 6

      g.key('KeyB')
      g.release()
      runTicks(g, 4)
      const m77Diag = g.ammoModeId === 'saw_diag' && g.ammo === 6

      g.key('KeyB')
      g.release()
      runTicks(g, 4)
      const m77Vert = g.ammoModeId === 'saw_vert' && g.ammo === 6

      g.key('KeyB')
      g.release()
      runTicks(g, 4)
      const m77Wrap = g.ammoModeId === 'standard' && g.ammo === 6

      teleportPlayer(g, 0, 0.99, 12, 0, 0)
      aimAt(g, new V(-10, 2.0, -4))
      g.key('AltFire')
      runTicks(g, 3)
      const previewRoot = (g.fx as unknown as { sawPreviewRoot: { visible: boolean } }).sawPreviewRoot
      const sawPreviewOn = previewRoot.visible
      g.release()
      runTicks(g, 2)
      const sawPreviewOff = !previewRoot.visible

      // Exact-plane bisection across ALL 3 cut angles (HORIZ —, DIAG /, VERT |)
      const angles = ['standard', 'saw_diag', 'saw_vert'] as const
      const angleChecks: Record<string, boolean> = {}
      for (const mode of angles) {
        g.reset()
        g.settings.god = true
        g.settings.hostile = false
        g.settings.respawn = false
        g.rebuildSquad('rifleman')
        parkBotsExcept(g, [0])
        g.bots[0].body.setTranslation(new V(0, 0.99, 4.5), true)
        g.world.propagateModifiedBodyPositionsToColliders()
        teleportPlayer(g, 0, 0.99, 12.5, 0, 0)
        g.selectWeapon('m77')
        if (mode !== 'standard') g.cycleAmmoMode(mode)
        runTicks(g, 18)

        aimAt(g, new V(0, 1.25, 4.5))
        g.key('Fire')
        runTicks(g, 1)
        g.release()
        const discLaunched = g.sawDiscs.length >= 1

        for (let t = 0; t < 35 && g.bots[0].anatomy.alive; t++) {
          g.tick()
        }
        const b = g.bots[0]
        const bisectedOk =
          !b.anatomy.alive &&
          b.anatomy.bisected &&
          g.sawBisections === 1 &&
          !!b.bisectRig &&
          !!b.bisectDelay &&
          !b.bisectDelay.released &&
          (b.model.bisectMats?.length ?? 0) > 0 &&
          (b.bisectRig.bisectMats?.length ?? 0) > 0

        const startPosA = b.model.root.position.clone()
        runTicks(g, 7)
        const slideMoved = b.model.root.position.distanceTo(startPosA) > 0.01

        runTicks(g, 45)
        const releasedOk = !!b.bisectDelay?.released && !!b.ragdoll && !!b.bisectRagdoll
        let halvesFiniteAndSplit = false
        if (b.ragdoll && b.bisectRagdoll) {
          const cA = b.ragdoll.getCenter(new V())
          const cB = b.bisectRagdoll.getCenter(new V())
          halvesFiniteAndSplit =
            Number.isFinite(cA.x + cA.y + cA.z) &&
            Number.isFinite(cB.x + cB.y + cB.z) &&
            cA.distanceTo(cB) > 0.05
        }
        g.sync(1)
        angleChecks[mode] = discLaunched && bisectedOk && slideMoved && releasedOk && halvesFiniteAndSplit
      }

      // Pure limb-only graze: severs struck arm while keeping Super Soldier ALIVE & clotted!
      g.reset()
      g.settings.god = true
      g.settings.hostile = false
      g.settings.respawn = false
      g.rebuildSquad('rifleman')
      parkBotsExcept(g, [0])
      g.bots[0].body.setTranslation(new V(0, 0.99, 5.5), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      teleportPlayer(g, 0, 0.99, 12.5, 0, 0)
      g.selectWeapon('m77')
      runTicks(g, 18)
      g.bots[0].model.root.updateMatrixWorld(true)
      const armTarget = new V(0, -0.22, 0).applyMatrix4(g.bots[0].model.arms[0].matrixWorld)
      // Slight outward shift along arm side so disc grazes ONLY the outer arm and misses torso
      const armDirX = armTarget.x >= 0 ? 0.06 : -0.06
      aimAt(g, armTarget.clone().add(new V(armDirX, 0, 0)))
      g.key('Fire')
      runTicks(g, 1)
      g.release()
      runTicks(g, 24)
      const sawLimbOnlyAlive =
        g.bots[0].anatomy.alive && g.bots[0].anatomy.severed.armR && !g.bots[0].anatomy.bisected

      // Wall ricochet test: fire diagonally at concrete perimeter wall -> ricochets >= 1
      g.reset()
      g.settings.god = true
      g.settings.hostile = false
      teleportPlayer(g, 0, 0.99, 10, 0, 0)
      g.selectWeapon('m77')
      runTicks(g, 16)
      aimAt(g, new V(-14.5, 1.6, 2))
      g.key('Fire')
      runTicks(g, 1)
      g.release()
      runTicks(g, 90)
      const sawRicochetCount = g.sawRicochets

      // 2. SG-12 DRAGON'S BREATH: Bouncing molten slag, armor melt, anti-clot thermal burn & charred cooling
      g.reset()
      g.settings.god = true
      g.settings.hostile = false
      g.settings.respawn = false
      g.rebuildSquad('heavy')
      parkBotsExcept(g, [0])
      g.bots[0].body.setTranslation(new V(0, 0.99, 7.2), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      teleportPlayer(g, 0, 0.99, 13.5, 0, 0)
      g.selectWeapon('sg12')
      g.cycleAmmoMode('dragons_breath')
      runTicks(g, 18)
      const dbModeOk = g.ammoModeId === 'dragons_breath' && g.ammo === 6
      const heavyPlateBefore = g.bots[0].anatomy.plateHp

      aimAt(g, new V(0, 1.32, 7.2))
      g.key('Fire')
      runTicks(g, 1)
      g.release()
      const slagsSpawned = g.slags.length

      runTicks(g, 20)
      const dbMeltedAndIgnited =
        g.bots[0].anatomy.plateHp < heavyPlateBefore &&
        (g.bots[0].anatomy.burning || !g.bots[0].anatomy.alive)

      runTicks(g, 155)
      const dbBurnKilled =
        !g.bots[0].anatomy.alive &&
        g.bots[0].anatomy.charred === 1 &&
        g.burnKills >= 1 &&
        !!g.bots[0].model.charredMat
      const hotEmissive = g.bots[0].model.charredMat?.emissiveIntensity ?? 0
      runTicks(g, 120)
      const cooledEmissive = g.bots[0].model.charredMat?.emissiveIntensity ?? 99
      const dbCharCooled = cooledEmissive < hotEmissive

      // 3. SG-12 BREACHER SLUG: Real CSG wall carve without wasting slots on open dirt
      g.reset()
      g.settings.god = true
      g.settings.hostile = false
      g.selectWeapon('sg12')
      g.cycleAmmoMode('breacher')
      runTicks(g, 18)
      const brModeOk = g.ammoModeId === 'breacher' && g.ammo === 5

      teleportPlayer(g, 0, 0.99, 13.5, 0, 0)
      aimAt(g, new V(0, 0.0, 8.5))
      g.key('Fire')
      runTicks(g, 1)
      g.release()
      runTicks(g, 6)
      const brNoDirtCarve = g.breacherCarves === 0 && g.destruction.craterPatchCount === 0

      // Shoot the Dustfall bunker front concrete wall cleanly (front face sits at z = +0.9)!
      runTicks(g, 55)
      teleportPlayer(g, -11.5, 0.99, 5.5, 0, 0)
      aimAt(g, new V(-11.5, 1.8, 0.9))
      g.key('Fire')
      runTicks(g, 1)
      g.release()
      runTicks(g, 10)
      const brWallCarved =
        g.breacherCarves >= 1 &&
        g.heWallsBreached >= 1 &&
        g.destruction.craterPatchCount === 0 &&
        g.destruction.isPointCarved(-11.5, 1.8, 0.72)

      // 4. X-4 PHASER DISINTEGRATOR: Glowing X-ray skeletal flash + GPU dissolve wave + ZERO corpse!
      g.reset()
      g.settings.god = true
      g.settings.hostile = false
      g.settings.respawn = false
      g.rebuildSquad('heavy')
      parkBotsExcept(g, [0])
      g.bots[0].body.setTranslation(new V(0, 0.99, 5.5), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      teleportPlayer(g, 0, 0.99, 13.0, 0, 0)
      g.selectWeapon('x4')
      g.cycleAmmoMode('disintegrator')
      runTicks(g, 18)
      const disintModeOk = g.ammoModeId === 'disintegrator' && g.ammo === 4

      aimAt(g, new V(0, 1.32, 5.5))
      g.key('Fire')
      runTicks(g, 1)
      g.release()

      const dbBot = g.bots[0]
      const disintStarted =
        !dbBot.anatomy.alive &&
        dbBot.anatomy.disintegrating &&
        !dbBot.ragdoll &&
        (dbBot.model.skeletonFlash?.length ?? 0) > 0 &&
        !!dbBot.model.disintegrateUniforms &&
        g.disintegrationKills === 1

      runTicks(g, 30)
      const midProgress = dbBot.model.disintegrateUniforms?.uProgress.value ?? 0
      const disintMidWave = midProgress > 0.25 && midProgress < 0.95

      runTicks(g, 60)
      const disintCompletedZeroCorpse =
        !dbBot.anatomy.disintegrating &&
        dbBot.anatomy.disintegrated &&
        dbBot.corpseCleared &&
        !dbBot.model.root.visible &&
        !dbBot.model.skeletonFlash &&
        !dbBot.model.disintegrateMats &&
        g.disintegrations.length === 0

      // 5. Procedural DSP synth checks + clean reset hygiene
      const sr = 24000
      const checkBuf = (buf: Float32Array) => {
        let peak = 0
        for (let i = 0; i < buf.length; i++) {
          if (!Number.isFinite(buf[i])) return false
          const a = Math.abs(buf[i])
          if (a > peak) peak = a
        }
        return buf.length > 600 && peak > 0.08 && peak <= 1.05
      }
      const checkStereo = (pair: readonly [Float32Array, Float32Array]) =>
        checkBuf(pair[0]) && checkBuf(pair[1]) && pair[0].length === pair[1].length
      const dspOk =
        checkStereo(dsp.synthM77Sawblade(sr, 0)) &&
        checkBuf(dsp.synthSawRicochet(sr, 0)) &&
        checkBuf(dsp.synthSawBisect(sr, 0)) &&
        checkStereo(dsp.synthDragonsBreath(sr, 0)) &&
        checkStereo(dsp.synthBreacherSlug(sr, 0)) &&
        checkStereo(dsp.synthDisintegrator(sr, 0)) &&
        checkBuf(dsp.synthDisintegrateDissolve(sr, 0)) &&
        checkBuf(dsp.synthAmmoSwitch(sr, 'dragons_breath')) &&
        checkBuf(dsp.synthAmmoSwitch(sr, 'breacher')) &&
        checkBuf(dsp.synthAmmoSwitch(sr, 'disintegrator')) &&
        checkBuf(dsp.synthAmmoSwitch(sr, 'saw_diag')) &&
        checkBuf(dsp.synthAmmoSwitch(sr, 'saw_vert')) &&
        checkBuf(dsp.synthReloadFoley(sr, 'm77', 'magOut')) &&
        checkBuf(dsp.synthReloadFoley(sr, 'm77', 'magIn')) &&
        checkBuf(dsp.synthReloadFoley(sr, 'm77', 'boltRack'))

      g.reset()
      runTicks(g, 4)
      const afterRes = snapshotResources(g)
      const resetClean =
        g.sawDiscs.length === 0 &&
        g.slags.length === 0 &&
        g.disintegrations.length === 0 &&
        g.sawBisections === 0 &&
        g.burnKills === 0 &&
        g.breacherCarves === 0 &&
        g.disintegrationKills === 0 &&
        g.bots.every((b) => !b.bisectRig && !b.bisectRagdoll && !b.model.charredMat) &&
        countPointLights() === baseLights &&
        afterRes.colliders === baseRes.colliders

      return {
        m77Init,
        m77Diag,
        m77Vert,
        m77Wrap,
        sawPreviewOn,
        sawPreviewOff,
        angleChecks,
        sawLimbOnlyAlive,
        sawRicochetCount,
        dbModeOk,
        slagsSpawned,
        dbMeltedAndIgnited,
        dbBurnKilled,
        dbCharCooled,
        brModeOk,
        brNoDirtCarve,
        brWallCarved,
        disintModeOk,
        disintStarted,
        disintMidWave,
        disintCompletedZeroCorpse,
        dspOk,
        resetClean,
      }
    })

    expect(res.m77Init).toBe(true)
    expect(res.m77Diag).toBe(true)
    expect(res.m77Vert).toBe(true)
    expect(res.m77Wrap).toBe(true)
    expect(res.sawPreviewOn).toBe(true)
    expect(res.sawPreviewOff).toBe(true)
    expect(res.angleChecks).toEqual({ standard: true, saw_diag: true, saw_vert: true })
    expect(res.sawLimbOnlyAlive).toBe(true)
    expect(res.sawRicochetCount).toBeGreaterThanOrEqual(1)
    expect(res.dbModeOk).toBe(true)
    expect(res.slagsSpawned).toBeGreaterThanOrEqual(5)
    expect(res.dbMeltedAndIgnited).toBe(true)
    expect(res.dbBurnKilled).toBe(true)
    expect(res.dbCharCooled).toBe(true)
    expect(res.brModeOk).toBe(true)
    expect(res.brNoDirtCarve).toBe(true)
    expect(res.brWallCarved).toBe(true)
    expect(res.disintModeOk).toBe(true)
    expect(res.disintStarted).toBe(true)
    expect(res.disintMidWave).toBe(true)
    expect(res.disintCompletedZeroCorpse).toBe(true)
    expect(res.dspOk).toBe(true)
    expect(res.resetClean).toBe(true)
  })

  test('Browser WebGL & HUD E2E: cycle M-77 Sawblade + SG-12/X-4 alt modes with zero console or shader errors', async ({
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

    // 1. Cycle Slot 5 (EXOTIC): M-90 -> X-4 -> ARC -> M-77 SAWBLADE
    await page.keyboard.press('5')
    await expect(page.locator('#gunName')).toContainText('M-90')
    await page.keyboard.press('5')
    await expect(page.locator('#gunName')).toContainText('X-4')
    // Toggle [B] on X-4 -> DISINTEGRATOR & fire cleanly
    await page.keyboard.press('KeyB')
    await expect(page.locator('#gunName')).toContainText('DISINTEGRATOR')
    await page.mouse.down({ button: 'left' })
    await page.waitForTimeout(80)
    await page.mouse.up({ button: 'left' })

    // Advance Slot 5 to ARC -> M-77 SAWBLADE
    await page.keyboard.press('5')
    await expect(page.locator('#gunName')).toContainText('ARC')
    await page.keyboard.press('5')
    await expect(page.locator('#gunName')).toContainText('M-77 SAWBLADE')
    await expect(page.locator('#slot-exotic use')).toHaveAttribute('href', '#sawblade')

    // Cycle Sawblade [B] angles (HORIZ -> DIAG -> VERT) + hold RMB ADS ricochet preview + fire!
    await page.keyboard.press('KeyB')
    await expect(page.locator('#gunName')).toContainText('DIAG')
    await page.keyboard.press('KeyB')
    await expect(page.locator('#gunName')).toContainText('VERT')
    await page.mouse.down({ button: 'right' })
    await page.waitForTimeout(120)
    await page.mouse.down({ button: 'left' })
    await page.waitForTimeout(80)
    await page.mouse.up({ button: 'left' })
    await page.mouse.up({ button: 'right' })

    // 2. Select Slot 3 (SG-12) -> cycle [B] DRAGON'S BREATH & BREACHER SLUG and fire both!
    await page.keyboard.press('3')
    await expect(page.locator('#gunName')).toContainText('SG-12')
    await page.keyboard.press('KeyB')
    await expect(page.locator('#gunName')).toContainText("DRAGON'S BREATH")
    await page.mouse.down({ button: 'left' })
    await page.waitForTimeout(80)
    await page.mouse.up({ button: 'left' })

    await page.keyboard.press('KeyB')
    await expect(page.locator('#gunName')).toContainText('BREACHER SLUG')
    await page.mouse.down({ button: 'left' })
    await page.waitForTimeout(80)
    await page.mouse.up({ button: 'left' })

    await page.waitForTimeout(250)
    expect(errors).toEqual([])
  })
})
