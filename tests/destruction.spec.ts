import { expect, test } from '@playwright/test'

test.describe('Open-World Structural Destruction, Window Frame Collapse & Anti-Floating', () => {
  test('HE corner blast collapses hit & unsupported window frames, anchors rebar, and restores cleanly on reset', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await page.route('**/simulation', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
    )
    await page.goto('/simulation')

    const res = await page.evaluate(async () => {
      const url = '/tests/harness.ts'
      const { createSandbox, V }: typeof import('./harness') = await import(url)
      const g = await createSandbox()
      const gAny = g as unknown as {
        detonateAtPoint: (
          pos: InstanceType<typeof V>,
          kind: 'frag' | 'he' | 'he_rocket' | 'he_strike' | 'nova',
          fromPlayer: boolean,
          radius: number,
          intercepted: boolean,
        ) => void
        destruction: {
          maxCarves: number
          records: { id: number; mode: string }[]
          collapses: { cx: number; cy: number; cz: number }[]
          collapseCount: number
          heRubbleGroup: {
            children: {
              userData: { hasWallAnchors?: boolean }
              children: { userData: { wallAnchor?: InstanceType<typeof V> } }[]
            }[]
          }
          hasSolidSupportAt: (x: number, y: number, z: number, pad?: number, incVis?: boolean) => boolean
          isPointCollapsed: (x: number, y: number, z: number, pad?: number) => boolean
          sampleGroundSurface: (x: number, z: number) => { y: number; inside: boolean }
        }
      }

      const run = (ticks: number) => {
        for (let i = 0; i < ticks; i++) g.tick()
        g.look()
      }

      // 1. Ironspire Vault: exact corner of VAULT // BLUEPRINT (z=-3.0 & x=-4.5) hit by HE Rocket!
      g.setMode('airstrike')
      g.settings.god = true
      g.settings.hostile = false
      run(4)
      const baseColliders = g.world.colliders.len()
      const baseBodies = g.world.bodies.len()

      // Verify objective consoles (Blueprint terminal + Overlook return console) are protected with noCarve
      let objectiveUnprotectedMeshes = 0
      g.sector.root.traverse((obj) => {
        const meshObj = obj as {
          isMesh?: boolean
          userData?: { noCarve?: boolean }
          getWorldPosition?: (t: InstanceType<typeof V>) => InstanceType<typeof V>
        }
        if (!meshObj.isMesh || !meshObj.getWorldPosition) return
        const wp = meshObj.getWorldPosition(new V())
        // Blueprint terminal sits tightly around (-11.5, 0..2.5, -9.8)
        if (Math.abs(wp.x - -11.5) < 1.15 && Math.abs(wp.z - -9.8) < 0.72 && wp.y > 0.1 && wp.y < 2.3) {
          if (!meshObj.userData?.noCarve) objectiveUnprotectedMeshes++
        }
      })

      // Fire an HE Rocket blast right in front of the VAULT // BLUEPRINT corner (exact repro of user screenshots!)
      gAny.detonateAtPoint(new V(-5.8, 0.35, -1.8), 'he_rocket', true, 5.2, false)
      run(6)

      const frontCornerPane = g.destructibles.glassPanes.find(
        (p) => Math.abs(p.worldCenter.x - -7.0) < 0.2 && Math.abs(p.worldCenter.z - -3.0) < 0.2,
      )!
      const sideCornerPane = g.destructibles.glassPanes.find(
        (p) => Math.abs(p.worldCenter.x - -4.5) < 0.2 && Math.abs(p.worldCenter.z - -4.45) < 0.2,
      )!
      const farSupportedPane = g.destructibles.glassPanes.find(
        (p) => Math.abs(p.worldCenter.x - -15.4) < 0.2 && Math.abs(p.worldCenter.z - -3.0) < 0.2,
      )!

      const cornerFramesCollapsed =
        !!frontCornerPane.frameDestroyed &&
        !frontCornerPane.frame.visible &&
        !frontCornerPane.shattered.visible &&
        !frontCornerPane.collider.isEnabled() &&
        !!sideCornerPane.frameDestroyed &&
        !sideCornerPane.frame.visible &&
        !sideCornerPane.shattered.visible &&
        !sideCornerPane.collider.isEnabled()

      const farSupportedFrameStillStanding =
        !farSupportedPane.frameDestroyed && farSupportedPane.frame.visible

      // Verify every wall-anchored rebar rod sits on genuine surviving concrete (zero floating rebar over crater!)
      let floatingRebarCount = 0
      for (const ch of gAny.destruction.heRubbleGroup.children) {
        if (!ch.userData.hasWallAnchors) continue
        for (const piece of ch.children) {
          const anchor = piece.userData.wallAnchor
          if (anchor && !gAny.destruction.hasSolidSupportAt(anchor.x, anchor.y, anchor.z, 0.08, false)) {
            floatingRebarCount++
          }
        }
      }

      // 2. Indirect support loss: blast the sill BELOW farSupportedPane (-15.4, 0.4, -3.0) with a small blast
      //    (radius 1.45m does NOT directly overlap the pane at y=1.09..2.91, or barely grazes sill, removing bottom sill!)
      gAny.detonateAtPoint(new V(-15.4, 0.3, -3.0), 'he', true, 1.5, false)
      run(3)
      const unsupportedPaneCollapsedFromLostSill =
        !!farSupportedPane.frameDestroyed && !farSupportedPane.frame.visible

      // 3. Reset restores EVERY frame, collider & body cleanly with zero leaks!
      g.reset()
      run(2)
      const resetRestoredCleanly =
        !frontCornerPane.frameDestroyed &&
        frontCornerPane.frame.visible &&
        frontCornerPane.intact.visible &&
        frontCornerPane.collider.isEnabled() &&
        !farSupportedPane.frameDestroyed &&
        farSupportedPane.frame.visible &&
        gAny.destruction.records.length === 0 &&
        gAny.destruction.collapseCount === 0 &&
        g.world.colliders.len() === baseColliders &&
        g.world.bodies.len() === baseBodies

      return {
        objectiveUnprotectedMeshes,
        cornerFramesCollapsed,
        farSupportedFrameStillStanding,
        floatingRebarCount,
        unsupportedPaneCollapsedFromLostSill,
        resetRestoredCleanly,
      }
    })

    expect(res).toEqual({
      objectiveUnprotectedMeshes: 0,
      cornerFramesCollapsed: true,
      farSupportedFrameStillStanding: true,
      floatingRebarCount: 0,
      unsupportedPaneCollapsedFromLostSill: true,
      resetRestoredCleanly: true,
    })
  })

  test('Nova cleanly edge-shears supported wide window panes and removes unsupported frames on collapse', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await page.route('**/simulation', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
    )
    await page.goto('/simulation')

    const res = await page.evaluate(async () => {
      const url = '/tests/harness.ts'
      const { createSandbox, V }: typeof import('./harness') = await import(url)
      const g = await createSandbox()
      const run = (ticks: number) => {
        for (let i = 0; i < ticks; i++) g.tick()
        g.look()
      }

      // Redrock Basin Citadel has wide 3.35m panes at z=-56.0, y=2.05 (pane at x=-10.0 spans x=-11.675..-8.325)
      g.setMode('stronghold')
      g.settings.god = true
      g.settings.hostile = false
      run(4)
      const baseColliders = g.world.colliders.len()

      const widePane = g.destructibles.glassPanes.find(
        (p) => Math.abs(p.worldCenter.x - -10.0) < 0.2 && Math.abs(p.worldCenter.z - -56.0) < 0.2,
      )!

      // Graze ONLY the far left corner of widePane (x=-11.675, y=2.05, z=-56.0) with a small 1.6m Nova sphere at x=-12.8:
      // center (-10.0) is 2.8m away (> R+0.25), only left edge is inside R, and middle+right sill/lintel anchors stay intact!
      g.triggerNovaVaporization(new V(-12.8, 2.05, -56.0), 1.6, {
        mega: false,
        fromPlayer: true,
        fromAirstrike: false,
      })
      run(2)

      const grazedCleanlySheared =
        !!widePane.novaGrazed &&
        !widePane.frameDestroyed &&
        !widePane.vaporized &&
        widePane.frame.visible &&
        widePane.stage === 2 &&
        !widePane.collider.isEnabled()

      // Now vaporize the rest of the sill underneath widePane -> loses wall support -> frame disappears completely!
      g.triggerNovaVaporization(new V(-9.6, 0.5, -56.0), 2.2, {
        mega: false,
        fromPlayer: true,
        fromAirstrike: false,
      })
      run(2)

      const unsupportedAfterNovaRemoved = !!widePane.frameDestroyed && !widePane.frame.visible

      g.reset()
      run(2)
      const resetClean =
        !widePane.novaGrazed &&
        !widePane.frameDestroyed &&
        !widePane.vaporized &&
        widePane.frame.visible &&
        widePane.collider.isEnabled() &&
        g.world.colliders.len() === baseColliders

      return { grazedCleanlySheared, unsupportedAfterNovaRemoved, resetClean }
    })

    expect(res).toEqual({
      grazedCleanlySheared: true,
      unsupportedAfterNovaRemoved: true,
      resetClean: true,
    })
  })

  test('structural connectivity collapses stacked container, watchtower+lamps, gate gantry, conforms barriers & wakes props', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await page.route('**/simulation', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
    )
    await page.goto('/simulation')

    const res = await page.evaluate(async () => {
      const url = '/tests/harness.ts'
      const { createSandbox, V }: typeof import('./harness') = await import(url)
      const g = await createSandbox()
      const gAny = g as unknown as {
        detonateAtPoint: (
          pos: InstanceType<typeof V>,
          kind: 'frag' | 'he' | 'he_rocket' | 'he_strike' | 'nova',
          fromPlayer: boolean,
          radius: number,
          intercepted: boolean,
        ) => void
        destruction: {
          collapseCount: number
          records: { id: number }[]
          isPointCollapsed: (x: number, y: number, z: number, pad?: number) => boolean
          sampleGroundSurface: (x: number, z: number) => { y: number; inside: boolean }
        }
        rayEnvironment: (
          o: InstanceType<typeof V>,
          d: InstanceType<typeof V>,
          len: number,
        ) => { timeOfImpact: number } | null
      }
      const run = (ticks: number) => {
        for (let i = 0; i < ticks; i++) g.tick()
        g.look()
      }

      // 1. Dustfall Range: blast out bottom stacked container at (11.4, 1.45, 0.95) -> upper container at (11.72, 4.35, 1.0) collapses!
      g.setMode('sandbox')
      g.settings.god = true
      g.settings.hostile = false
      run(4)
      const rangeBaseColliders = g.world.colliders.len()
      const rangeBaseBodies = g.world.bodies.len()

      const upperBeforeHit = gAny.rayEnvironment(new V(11.72, 4.35, 6.0), new V(0, 0, -1), 8.0)
      gAny.detonateAtPoint(new V(9.2, 1.1, 0.95), 'he', true, 3.2, false)
      gAny.detonateAtPoint(new V(13.6, 1.1, 0.95), 'he', true, 3.2, false)
      run(4)
      const upperAfterHit = gAny.rayEnvironment(new V(11.72, 4.35, 6.0), new V(0, 0, -1), 8.0)
      const stackedContainerCollapsed =
        !!upperBeforeHit &&
        !upperAfterHit &&
        gAny.destruction.collapseCount >= 1 &&
        gAny.destruction.isPointCollapsed(11.72, 4.35, 1.0)

      // 2. Crater-conforming Jersey barrier: HE blast right on Barrier 1 -> Stage 3 slumped into crater (NOT vaporized, NOT hovering at y=0!)
      const bSeg = g.destructibles.barriers.find((b) => b.barrierId === 1 && b.segmentIndex === 1)!
      gAny.detonateAtPoint(new V(bSeg.baseWorldX, 0.25, bSeg.baseWorldZ), 'he', true, 4.5, false)
      run(4)
      const barrierConformedToCrater =
        bSeg.stage === 3 &&
        !bSeg.vaporized &&
        !!bSeg.craterConformed &&
        bSeg.segGroup.position.y < -0.15 &&
        bSeg.barrierShadow?.visible === false

      // 3. Sleeping dynamic supply crate perched atop the stacked upper container wakes up and plummets when the lower container is blown out!
      g.reset()
      run(4)
      const testCrate = g.props.find((p) => !p.isBarrel && !p.destroyed)!
      testCrate.body.setTranslation(new V(11.72, 6.42, 1.0), true)
      testCrate.body.setLinvel(new V(0, 0, 0), true)
      testCrate.body.setAngvel(new V(0, 0, 0), true)
      testCrate.body.sleep()
      testCrate.sleepSynced = true
      const wasSleepingBefore = testCrate.body.isSleeping()
      // Blast the LOWER container far below the crate (dist > 5m > 3.2 * 1.45 so blast never touches crate directly!)
      gAny.detonateAtPoint(new V(9.2, 1.1, 0.95), 'he', true, 3.2, false)
      gAny.detonateAtPoint(new V(13.6, 1.1, 0.95), 'he', true, 3.2, false)
      run(60)
      const crateYAfter = testCrate.body.translation().y
      const sleepingPropWokeAndDropped = wasSleepingBefore && !testCrate.destroyed && crateYAfter < 3.5

      g.reset()
      run(2)
      const rangeResetClean =
        gAny.destruction.collapseCount === 0 &&
        gAny.destruction.records.length === 0 &&
        !bSeg.craterConformed &&
        bSeg.segGroup.position.y === 0 &&
        g.world.colliders.len() === rangeBaseColliders &&
        g.world.bodies.len() === rangeBaseBodies

      // 4. Ironspire Vault: Watchtower base blast collapses upper cab + 3 rooftop floodlight lamps;
      //    Gate twin pillar blast collapses overhead "IRONSPIRE 03" gantry beam!
      g.setMode('airstrike')
      g.settings.god = true
      g.settings.hostile = false
      run(4)
      const vaultBaseColliders = g.world.colliders.len()

      const westTowerLamps = g.destructibles.fixtures.filter(
        (f) => f.fixtureType === 'lamp' && f.worldCenter.x < 0,
      )
      // Blast through the base of the West Watchtower (-22.4, 1.5, 6.8)
      gAny.detonateAtPoint(new V(-22.4, 1.6, 6.8), 'he', true, 4.0, false)
      run(4)
      const watchtowerAndLampsCollapsed =
        gAny.destruction.isPointCollapsed(-22.4, 8.2, 6.8) &&
        westTowerLamps.length === 3 &&
        westTowerLamps.every((l) => !l.intactMesh.visible && !l.brokenMesh.visible && !l.collider.isEnabled())

      // Blast both steel columns of the Main Gate Gantry (x = +-4.85, z = 8.0) -> overhead gantry beam collapses!
      gAny.detonateAtPoint(new V(-4.85, 1.6, 8.0), 'he', true, 3.0, false)
      gAny.detonateAtPoint(new V(4.85, 1.6, 8.0), 'he', true, 3.0, false)
      run(4)
      const gateGantryCollapsed = gAny.destruction.isPointCollapsed(0, 4.35, 8.0)

      g.reset()
      run(2)
      const vaultResetClean =
        gAny.destruction.collapseCount === 0 &&
        westTowerLamps.every(
          (l) => l.intactMesh.visible && !l.brokenMesh.visible && l.collider.isEnabled(),
        ) &&
        g.world.colliders.len() === vaultBaseColliders

      return {
        stackedContainerCollapsed,
        barrierConformedToCrater,
        sleepingPropWokeAndDropped,
        rangeResetClean,
        watchtowerAndLampsCollapsed,
        gateGantryCollapsed,
        vaultResetClean,
      }
    })

    expect(res).toEqual({
      stackedContainerCollapsed: true,
      barrierConformedToCrater: true,
      sleepingPropWokeAndDropped: true,
      rangeResetClean: true,
      watchtowerAndLampsCollapsed: true,
      gateGantryCollapsed: true,
      vaultResetClean: true,
    })
  })

  test('explosive weapon consistency (RPG rockets & barrels carve, frags do not) and open-world 96-carve persistence', async ({
    page,
  }) => {
    test.setTimeout(60_000)
    await page.route('**/simulation', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
    )
    await page.goto('/simulation')

    const res = await page.evaluate(async () => {
      const url = '/tests/harness.ts'
      const { createSandbox, V }: typeof import('./harness') = await import(url)
      const g = await createSandbox()
      const gAny = g as unknown as {
        detonateRocket: (rk: unknown, intercepted?: boolean) => void
        explodeBarrel: (prop: unknown) => void
        detonateAtPoint: (
          pos: InstanceType<typeof V>,
          kind: 'frag' | 'he' | 'he_rocket' | 'he_strike' | 'nova',
          fromPlayer: boolean,
          radius: number,
          intercepted: boolean,
        ) => void
        destruction: {
          maxCarves: number
          records: { id: number; mode: string; radius: number }[]
          applyCarve: (pos: InstanceType<typeof V>, r: number, mode: 'he' | 'nova') => unknown
        }
        rayEnvironment: (
          o: InstanceType<typeof V>,
          d: InstanceType<typeof V>,
          len: number,
        ) => { timeOfImpact: number } | null
      }
      const run = (ticks: number) => {
        for (let i = 0; i < ticks; i++) g.tick()
        g.look()
      }

      g.setMode('airstrike')
      g.settings.god = true
      g.settings.hostile = false
      run(4)
      const baseColliders = g.world.colliders.len()

      // 1. Frag grenade near Vault glass: shatters glass, does NOT carve walls or destroy window frame!
      const paneA = g.destructibles.glassPanes.find(
        (p) => Math.abs(p.worldCenter.x - -9.8) < 0.2 && Math.abs(p.worldCenter.z - -3.0) < 0.2,
      )!
      gAny.detonateAtPoint(new V(-9.8, 1.5, -2.1), 'frag', true, 5.2, false)
      run(3)
      const fragKeptFrameAndNoCarve =
        gAny.destruction.records.length === 0 && !paneA.frameDestroyed && paneA.frame.visible

      // 2. RPG Rocket hitting perimeter wall + window: carves 2.45m breach & destroys hit window frame!
      const paneB = g.destructibles.glassPanes.find(
        (p) => Math.abs(p.worldCenter.x - -7.0) < 0.2 && Math.abs(p.worldCenter.z - -3.0) < 0.2,
      )!
      const rkVis = g.fx.acquireRocket()!
      const fakeRocket = {
        visual: rkVis,
        pos: new V(-7.0, 1.8, -2.7),
        previous: new V(-7.0, 1.8, -1.0),
        vel: new V(0, 0, -28),
        life: 2.0,
        damage: 85,
        blastRadius: 5.0,
        team: 'enemy',
        deflected: false,
      }
      ;(g as unknown as { rockets: unknown[] }).rockets.push(fakeRocket)
      gAny.detonateRocket(fakeRocket, false)
      run(3)
      const rocketCarvedAndCollapsedFrame =
        gAny.destruction.records.length === 1 &&
        gAny.destruction.records[0].mode === 'he' &&
        !!paneB.frameDestroyed &&
        !paneB.frame.visible

      // 3. Fuel barrel detonated right next to an intact Vault window: carves localized 1.95m breach & knocks out adjacent frame!
      const paneC = g.destructibles.glassPanes.find(
        (p) => Math.abs(p.worldCenter.x - -15.4) < 0.2 && Math.abs(p.worldCenter.z - -3.0) < 0.2,
      )!
      const testBarrel = g.props.find((p) => p.isBarrel && !p.destroyed)!
      testBarrel.body.setTranslation(new V(-15.4, 0.7, -2.4), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      gAny.explodeBarrel(testBarrel)
      run(3)
      const barrelCarvedAndCollapsedFrame =
        gAny.destruction.records.length === 2 && !!paneC.frameDestroyed && !paneC.frame.visible

      // 4. Open-world capacity: 42 simultaneous craters/breaches ALL persist without evicting #1!
      g.reset()
      run(2)
      for (let i = 0; i < 42; i++) {
        const a = (i / 42) * Math.PI * 2
        const r = 14 + (i % 3) * 4.5
        gAny.destruction.applyCarve(
          new V(Math.cos(a) * r, 0.25, -10 + Math.sin(a) * r),
          1.5,
          i % 3 === 0 ? 'nova' : 'he',
        )
      }
      const openWorld42Persisted = gAny.destruction.maxCarves >= 96 && gAny.destruction.records.length === 42

      g.reset()
      run(2)
      const finalResetClean =
        gAny.destruction.records.length === 0 && g.world.colliders.len() === baseColliders

      return {
        fragKeptFrameAndNoCarve,
        rocketCarvedAndCollapsedFrame,
        barrelCarvedAndCollapsedFrame,
        openWorld42Persisted,
        finalResetClean,
      }
    })

    expect(res).toEqual({
      fragKeptFrameAndNoCarve: true,
      rocketCarvedAndCollapsedFrame: true,
      barrelCarvedAndCollapsedFrame: true,
      openWorld42Persisted: true,
      finalResetClean: true,
    })
  })

  test('live WebGL2 visual E2E: Ironspire Vault corner HE blast, Nova window edge-shear & stacked container collapse with zero WebGL errors', async ({
    page,
  }, info) => {
    test.setTimeout(120_000)
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    const snapshot = async (name: string) => {
      if (process.env.CAPTURE) {
        const outDir = process.env.CAPTURE_DIR
        const outPath = outDir ? `${outDir}/${name}.png` : info.outputPath(`${name}.png`)
        await page.screenshot({ path: outPath })
      }
    }

    await page.goto('/?dev=1')
    await expect(page.locator('#loading'), errors.join('\n')).toBeHidden({ timeout: 20_000 })
    await page.mouse.click(683, 384)

    // 1. Ironspire Vault VAULT // BLUEPRINT corner HE Rocket blast (exact repro of user screenshots!)
    const vaultCheck = await page.evaluate(() => {
      const bridge = (
        window as unknown as {
          __OSO__: {
            g: unknown
            pauseSim: (p: boolean) => void
            setMode: (m: string) => void
            setGod: (v: boolean) => void
            setHostile: (v: boolean) => void
            teleport: (x: number, y: number, z: number) => void
            lookAt: (x: number, y: number, z: number) => void
            step: (n: number) => void
          }
        }
      ).__OSO__
      const g = bridge.g as {
        detonateAtPoint: (p: unknown, k: string, fp: boolean, r: number, ic: boolean) => void
        destructibles: {
          glassPanes: {
            worldCenter: { x: number; y: number; z: number }
            frameDestroyed?: boolean
            frame: { visible: boolean }
          }[]
        }
        eye: { clone: () => { set: (x: number, y: number, z: number) => unknown } }
      }
      bridge.pauseSim(true)
      bridge.setMode('airstrike')
      bridge.setGod(true)
      bridge.setHostile(false)
      bridge.step(4)

      const blastPt = g.eye.clone().set(-5.8, 0.35, -1.8)
      g.detonateAtPoint(blastPt, 'he_rocket', true, 5.2, false)
      // Position player facing the VAULT // BLUEPRINT blasted corner from courtyard (matching user screenshot angle)
      bridge.teleport(-3.0, 0.93, 4.6)
      bridge.lookAt(-7.5, 1.8, -3.5)
      bridge.step(160) // Let blast smoke clear so the carved concrete, crater & clean open corner read crisply!

      const collapsedCount = g.destructibles.glassPanes.filter(
        (p) => p.frameDestroyed && !p.frame.visible,
      ).length
      const standingCount = g.destructibles.glassPanes.filter(
        (p) => !p.frameDestroyed && p.frame.visible,
      ).length
      return { collapsedCount, standingCount }
    })
    await snapshot('vault-corner-he-after')

    // 2. Dustfall Range stacked shipping container collapse
    const stackCheck = await page.evaluate(() => {
      const bridge = (
        window as unknown as {
          __OSO__: {
            g: unknown
            setMode: (m: string) => void
            setGod: (v: boolean) => void
            setHostile: (v: boolean) => void
            teleport: (x: number, y: number, z: number) => void
            lookAt: (x: number, y: number, z: number) => void
            step: (n: number) => void
          }
        }
      ).__OSO__
      const g = bridge.g as {
        detonateAtPoint: (p: unknown, k: string, fp: boolean, r: number, ic: boolean) => void
        destruction: { collapseCount: number; isPointCollapsed: (x: number, y: number, z: number) => boolean }
        eye: { clone: () => { set: (x: number, y: number, z: number) => unknown } }
      }
      bridge.setMode('sandbox')
      bridge.setGod(true)
      bridge.setHostile(false)
      bridge.step(4)

      g.detonateAtPoint(g.eye.clone().set(9.2, 1.1, 0.95), 'he', true, 3.2, false)
      g.detonateAtPoint(g.eye.clone().set(13.6, 1.1, 0.95), 'he', true, 3.2, false)
      bridge.teleport(3.0, 0.93, 10.5)
      bridge.lookAt(11.6, 2.4, 1.0)
      bridge.step(160)
      return {
        collapseCount: g.destruction.collapseCount,
        upperCollapsed: g.destruction.isPointCollapsed(11.72, 4.35, 1.0),
      }
    })
    await snapshot('range-stacked-container-collapse')

    // 3. Redrock Citadel wide window Nova razor edge-shear!
    const novaShearCheck = await page.evaluate(() => {
      const bridge = (
        window as unknown as {
          __OSO__: {
            g: unknown
            setMode: (m: string) => void
            setGod: (v: boolean) => void
            setHostile: (v: boolean) => void
            teleport: (x: number, y: number, z: number) => void
            lookAt: (x: number, y: number, z: number) => void
            step: (n: number) => void
          }
        }
      ).__OSO__
      const g = bridge.g as {
        triggerNovaVaporization: (p: unknown, r: number, opts: object) => void
        destructibles: { glassPanes: { novaGrazed?: boolean; frame: { visible: boolean } }[] }
        eye: { clone: () => { set: (x: number, y: number, z: number) => unknown } }
      }
      bridge.setMode('stronghold')
      bridge.setGod(true)
      bridge.setHostile(false)
      bridge.step(4)

      g.triggerNovaVaporization(g.eye.clone().set(-12.8, 2.05, -56.0), 1.6, {
        mega: false,
        fromPlayer: true,
        fromAirstrike: false,
      })
      bridge.teleport(-10.5, 0.93, -49.5)
      bridge.lookAt(-11.2, 2.0, -56.0)
      bridge.step(100)
      return {
        shearedCount: g.destructibles.glassPanes.filter((p) => p.novaGrazed && p.frame.visible).length,
      }
    })
    await snapshot('redrock-nova-edge-shear')

    expect(errors).toEqual([])
    expect(vaultCheck.collapsedCount).toBeGreaterThanOrEqual(2)
    expect(vaultCheck.standingCount).toBeGreaterThanOrEqual(10)
    expect(stackCheck.collapseCount).toBeGreaterThanOrEqual(1)
    expect(stackCheck.upperCollapsed).toBe(true)
    expect(novaShearCheck.shearedCount).toBeGreaterThanOrEqual(1)
  })
})
