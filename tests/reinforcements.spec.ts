import { test, expect } from '@playwright/test'

test('reinforcements simulation: orbital drop pods, autonomous friendly AI vs enemies, resilience & FF, armored QRF gunship, flare intercept & zero leaks', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const dspUrl = '/src/audioDsp.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const {
      synthDropPodBoostBack,
      synthDropPodEntry,
      synthDropPodHatch,
      synthDropPodReclaim,
      synthDropPodShieldDeploy,
      synthDropPodShieldHit,
      synthDropPodSlam,
      synthQrfFlare,
      synthQrfGunshipPass,
    }: typeof import('../src/audioDsp') = await import(dspUrl)

    const g = await createSandbox()
    g.setSeed(4242)
    g.settings.god = true

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    const aimAt = (target: InstanceType<typeof V>) => {
      g.look()
      const d = target.clone().sub(g.eye)
      const len = d.length() || 1
      d.divideScalar(len)
      g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, d.y)))
      g.yaw = Math.atan2(-d.x, -d.z)
      g.look()
    }

    // ------------------------------------------------------------------
    // 1. Defaults & [X] Hold-to-Designate Preview + RMB Cancel
    // ------------------------------------------------------------------
    const defaultsOk =
      g.settings.reinforcementSize === 4 &&
      g.settings.friendlyResilience === 'standard' &&
      g.settings.friendlyFire === false &&
      g.settings.enemyReinforcements === 'missions'

    const baselineSceneChildren = g.scene.children.length
    const baselineBodies = g.world.bodies.len()
    const baselineColliders = g.world.colliders.len()

    // Hold X -> live orbital drop zone preview
    g.key('KeyX')
    run(4)
    const previewActive =
      g.reinforcePrime !== null &&
      g.reinforcements.preview.active &&
      g.reinforcements.preview.valid &&
      g.reinforcements.preview.podCount === 4

    // RMB cancels cleanly without dropping pods
    g.key('AltFire')
    g.keys.delete('AltFire')
    g.keys.delete('KeyX')
    run(2)
    const rmbCancelled = g.reinforcePrime === null && g.reinforcements.friendlyDropsCalled === 0

    // ------------------------------------------------------------------
    // 2. Tap [X] -> Orbital Drop Pods deploy 4 autonomous friendlies with cyan IFF & no BT vital overlay
    // ------------------------------------------------------------------
    g.key('KeyX')
    run(2)
    g.keys.delete('KeyX')
    run(2)
    const dropCalled =
      g.reinforcements.friendlyDropsCalled === 1 &&
      g.reinforcements.hasActiveDropPods &&
      g.settings.hostile === true

    // Step ~3.2s so all 4 pods complete re-entry, retro-burn, touchdown slam & split-door deploy!
    run(200)
    const fourFriendliesDeployed = g.activeFriendlyCount() === 4
    const friendlyBots = g.bots.filter((b) => b.team === 'friendly' && b.anatomy.alive)
    const allFriendlyMarkersCyan = friendlyBots.every((b) => b.marker.classList.contains('friendly'))
    const podCoverCollidersActive = g.reinforcements.activePodCount === 4

    // Step another ~2.5s so all 4 upper stealth capsules finish orbital boost-back & lower hard-light cover plinths deploy!
    run(150)
    const phasesAfterBoost = g.reinforcements.getPodPhases().slice(0, 4)
    const boostedToPlinthCover =
      phasesAfterBoost.every((p) => p === 'plinth_hold') && g.reinforcements.activeCoverPlinthCount === 4

    // Fire into an active Aegis Hard-Light Cover Plinth -> reactive hex-shield impact flash & zero concrete decals!
    const coverBuf: import('../src/ai').CoverObstacle[] = []
    const mergedCover = g.reinforcements.fillActiveCoverObstacles([], coverBuf)
    const plinth0 = mergedCover[0]
    let shieldImpactReactive = false
    if (plinth0) {
      const decalsBefore = g.fx.lastDecalTile
      const cosY = Math.cos(plinth0.yaw)
      const sinY = Math.sin(plinth0.yaw)
      // Stand 2.4m in front of the hard-light shield & fire directly into its waist-high center
      g.selectWeapon('vx07')
      run(16)
      const py = plinth0.y ?? 0
      g.player.setTranslation(new V(plinth0.x + sinY * 2.4, py + 0.93, plinth0.z + cosY * 2.4), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      aimAt(new V(plinth0.x, py + 0.62, plinth0.z))
      g.key('Fire')
      run(2)
      g.keys.delete('Fire')
      // Verify collider belongs to hard-light shield & no stale concrete decal tile was stamped by shield hit
      const shieldCoverStillIntact = g.reinforcements.isPodCoverIntact(plinth0.id)
      shieldImpactReactive = shieldCoverStillIntact && g.fx.lastDecalTile === decalsBefore
      void cosY
    }

    // Move player & friendlies away from LZ -> adaptive early IP-Denial Nanite Reclamation dissolves plinths cleanly!
    g.player.setTranslation(new V(-18.5, 0.93, -10.5), true)
    for (const fb of friendlyBots) {
      fb.body.setTranslation(new V(-16.5, 0.99, -10.5), true)
    }
    g.world.propagateModifiedBodyPositionsToColliders()
    // Advance past min cover hold (6.5s) + vacate (2.0s) + nanite dissolve (1.35s) (~10.5s total)
    let sawReclaimPhase = false
    for (let t = 0; t < 660; t++) {
      g.tick()
      if (!sawReclaimPhase && g.reinforcements.getPodPhases().some((p) => p === 'reclaim')) {
        sawReclaimPhase = true
      }
    }
    const naniteReclaimedCleanly =
      sawReclaimPhase &&
      g.reinforcements.activePodCount === 0 &&
      g.reinforcements.activeCoverPlinthCount === 0

    // Restore ally positions near center for FF & Bullet Time checks below
    const savedPlayerPos = new V(0, 0.93, 6)
    g.player.setTranslation(savedPlayerPos, true)
    for (let i = 0; i < friendlyBots.length; i++) {
      friendlyBots[i].body.setTranslation(new V(-2 + i * 1.4, 0.99, 2), true)
    }
    g.world.propagateModifiedBodyPositionsToColliders()
    g.sync(1)

    // Bullet Time vital overlays MUST show on enemies, NEVER on friendlies!
    g.toggleBulletTime(true)
    run(20)
    g.sync(1)
    const enemiesHaveVitalOverlay = g.bots.some(
      (b) => b.team === 'enemy' && b.anatomy.alive && b.model.vitalOverlay.head.visible,
    )
    const friendliesNoVitalOverlay = friendlyBots.every(
      (b) => !b.model.vitalOverlay.head.visible && !b.model.vitalOverlay.heart.visible,
    )
    g.toggleBulletTime(false)
    run(12)

    // ------------------------------------------------------------------
    // 3. Friendly Fire OFF protection vs ON, plus Resilience Modes
    // ------------------------------------------------------------------
    const ally0 = friendlyBots[0]
    const ally0Pos = ally0.body.translation()
    const ally0StartHp = ally0.hp
    g.selectWeapon('vx07')
    g.player.setTranslation(new V(ally0Pos.x, ally0Pos.y, ally0Pos.z + 3.0), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    aimAt(new V(ally0Pos.x, ally0Pos.y + 0.65, ally0Pos.z))
    g.key('Fire')
    run(4)
    g.keys.delete('Fire')
    const ffOffProtected = ally0.anatomy.alive && ally0.hp === ally0StartHp

    // Hardened doubles HP pool cleanly
    g.setFriendlyResilience('hardened')
    const hardenedDoubled = ally0.maxHp >= 200
    g.setFriendlyResilience('standard')

    // Enable Friendly Fire -> player .50 Cal headshot drops ally cleanly & dead ally NEVER auto-respawns
    g.settings.friendlyFire = true
    g.selectWeapon('k50')
    run(18) // allow weapon draw animation to finish before firing!
    const ally0Pos2 = ally0.body.translation()
    g.player.setTranslation(new V(ally0Pos2.x, ally0Pos2.y, ally0Pos2.z + 2.2), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.sync(1)
    const headPt = new V()
    ally0.model.head.getWorldPosition(headPt)
    headPt.y += 0.16
    aimAt(headPt)
    g.key('Fire')
    run(4)
    g.keys.delete('Fire')
    const ffOnKilled = !ally0.anatomy.alive && !Number.isFinite(ally0.dead) && g.friendlyCasualties >= 1
    g.settings.friendlyFire = false

    // ------------------------------------------------------------------
    // 4. Sandbox Zero-Cooldown Unlimited Drops + Configurable Squad Size (6) + Autonomous AI-vs-AI Firefight
    // ------------------------------------------------------------------
    g.reset()
    g.settings.god = true
    g.settings.respawn = false
    // Tuck player out of LOS behind Bunker 01 so enemies & friendlies fight each other cleanly!
    g.player.setTranslation(new V(-18.5, 0.93, -10.5), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.setReinforcementSize(6)
    g.callFriendlyReinforcements(new V(0, 0, 8))
    // Zero cooldown: can immediately call another drop on the very next tick without overwriting in-flight pods!
    const zeroCooldownSandbox =
      g.reinforcements.friendlyCooldown === 0 && g.canCallFriendlyReinforcements()
    let sawFriendlyShot = false
    const startEnemyAlive = g.activeEnemyCount()
    for (let t = 0; t < 220; t++) {
      g.tick()
      if (!sawFriendlyShot && g.shots.some((s) => s.team === 'friendly')) sawFriendlyShot = true
    }
    const sixFriendliesDeployed =
      g.activeFriendlyCount() >= 4 && g.bots.filter((b) => b.team === 'friendly').length === 6

    // Unlimited back-to-back drops cleanly deploy a second squad!
    const secondDropAllowed =
      g.canCallFriendlyReinforcements() && g.callFriendlyReinforcements(new V(-5, 0, 8))
    for (let t = 0; t < 420; t++) {
      g.tick()
      if (!sawFriendlyShot && g.shots.some((s) => s.team === 'friendly')) sawFriendlyShot = true
    }
    const unlimitedWithinCap =
      g.activeFriendlyCount() <= g.friendlyCap() && g.bots.filter((b) => b.team === 'friendly').length >= 8
    const endEnemyAlive = g.activeEnemyCount()
    const sawEnemyVsFriendlyHit =
      g.friendlyCasualties > 0 ||
      g.bots.some(
        (b) =>
          b.team === 'friendly' &&
          (b.hp < b.maxHp || b.anatomy.plateHp < b.anatomy.plateMax || b.anatomy.clotCount > 0),
      )
    const friendliesEngagedAndDamaged =
      sawFriendlyShot &&
      (g.friendlyKills > 0 ||
        endEnemyAlive < startEnemyAlive ||
        g.bots.some(
          (b) => b.team === 'enemy' && (b.anatomy.clotCount > 0 || b.anatomy.plateHp < b.anatomy.plateMax),
        ))

    // ------------------------------------------------------------------
    // 5. Mission Mode (Blackglass): Zero-Cooldown Multi-Drop, Stealth Zero-QRF, Flare Call + Intercept, QRF Gunship!
    // ------------------------------------------------------------------
    g.setReinforcementSize(4)
    g.setMode('mission')
    g.settings.god = true

    // Stay in stealth for 3s -> ZERO QRF gunships or flare calls!
    run(180)
    const stealthZeroQrf =
      g.mission.alertLevel === 'stealth' &&
      g.mission.qrfCallerBotIdx === -1 &&
      g.reinforcements.enemyQrfDispatched === 0

    // Mission friendly drops also have ZERO cooldown and allow calling multiple squads back-to-back!
    const missionDrop1Ok = g.callFriendlyReinforcements(new V(0, 0, 22))
    const missionZeroCooldown =
      missionDrop1Ok && g.reinforcements.friendlyCooldown === 0 && g.canCallFriendlyReinforcements()
    const missionDrop2Ok = g.callFriendlyReinforcements(new V(-5, 0, 22))
    run(220)
    const missionMultiDropAllies = missionDrop2Ok && g.bots.filter((b) => b.team === 'friendly').length === 8

    // Clear friendly allies so we can cleanly test deterministic Enemy QRF Flare Call + Intercept Counterplay!
    g.reset()
    g.settings.god = true
    // Trigger compound alarm & drop 7 exterior/courtyard/lab enemies so alive <= threshold & guardsEliminated >= 4
    g.mission.triggerFullAlarm(
      g.eye,
      g.bots.map((b, index) => ({
        index,
        team: b.team,
        pos: b.body.translation() as unknown as InstanceType<typeof V>,
        eye: b.body.translation() as unknown as InstanceType<typeof V>,
        aimYaw: b.loc.aimYaw,
        alive: b.anatomy.alive,
        role: b.role,
        ai: b.ai,
        corpsePos: b.corpsePos,
      })),
      g.sector,
    )

    // Eliminate 7 non-HVT guards cleanly with K-50 headshots so dynamic QRF triggers!
    g.selectWeapon('k50')
    let dropped = 0
    for (const b of g.bots) {
      if (dropped >= 7) break
      if (b.team !== 'enemy' || b.ai.isHvt || !b.anatomy.alive) continue
      const bp = b.body.translation()
      g.player.setTranslation(new V(bp.x, bp.y, bp.z + 2.1), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      aimAt(new V(bp.x, bp.y + 0.65, bp.z))
      g.key('Fire')
      run(3)
      g.keys.delete('Fire')
      run(30)
      if (!b.anatomy.alive) dropped++
    }
    run(10)
    const reinfPriv = g.reinforcements as unknown as {
      flare: { active: boolean }
      prepBeacon: { active: boolean }
    }
    const callerIdx = g.mission.qrfCallerBotIdx
    // During pre-launch windup: on-caller prep beacon is lit while sky flare has NOT launched yet!
    const qrfFlareStarted =
      callerIdx >= 0 &&
      g.bots[callerIdx]?.ai.qrfCallTimer > 0 &&
      reinfPriv.prepBeacon.active &&
      !reinfPriv.flare.active

    // Kill the caller BEFORE the 3.2s pre-launch window expires -> QRF CALL INTERCEPTED (zero sky flare)!
    let qrfIntercepted = false
    if (callerIdx >= 0) {
      const caller = g.bots[callerIdx]
      const cp = caller.body.translation()
      g.player.setTranslation(new V(cp.x, cp.y, cp.z + 2.0), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      aimAt(new V(cp.x, cp.y + 0.65, cp.z))
      g.key('Fire')
      run(4)
      g.keys.delete('Fire')
      run(8)
      qrfIntercepted =
        !caller.anatomy.alive &&
        g.mission.qrfIntercepts >= 1 &&
        g.mission.qrfCallerBotIdx === -1 &&
        !reinfPriv.prepBeacon.active &&
        !reinfPriv.flare.active
    }

    // Now allow a second surviving defender to FINISH priming and LAUNCH the crimson sky flare,
    // then immediately kill them right after the flare is in the air -> flare STAYS active & QRF STILL arrives!
    g.mission.dynamicQrfCooldown = 0
    run(10)
    const caller2Idx = g.mission.qrfCallerBotIdx
    const qrfBeforeFlareCommit = g.reinforcements.enemyQrfDispatched
    const interceptsBeforeCommit = g.mission.qrfIntercepts
    const enemiesBeforeFlareCommit = g.bots.filter((b) => b.team === 'enemy').length
    // Step until the caller completes priming and launches the rising sky flare (~3.2s)
    for (let t = 0; t < 240 && !reinfPriv.flare.active; t++) g.tick()
    const flareLaunchedOnCommit =
      reinfPriv.flare.active &&
      !reinfPriv.prepBeacon.active &&
      g.reinforcements.enemyQrfDispatched === qrfBeforeFlareCommit + 1 &&
      g.reinforcements.activeGunshipCount >= 1
    // Immediately eliminate the caller while the flare is soaring in the sky!
    let callerKilledPostFlare = false
    if (caller2Idx >= 0 && g.bots[caller2Idx]?.anatomy.alive) {
      const c2 = g.bots[caller2Idx]
      const cp2 = c2.body.translation()
      g.player.setTranslation(new V(cp2.x, cp2.y, cp2.z + 2.0), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.selectWeapon('k50')
      g.mags[g.kit] = 5
      g.reload = 0
      g.cooldown = 0
      g.sync(1)
      const headPt2 = new V()
      c2.model.head.getWorldPosition(headPt2)
      headPt2.y += 0.14
      aimAt(headPt2)
      g.key('Fire')
      run(4)
      g.keys.delete('Fire')
      run(6)
      callerKilledPostFlare = !c2.anatomy.alive
    }
    // Killing the caller after flare launch must NOT cancel the mid-air flare or abort the QRF gunship!
    const flareKeptAfterPostKill =
      reinfPriv.flare.active && g.mission.qrfIntercepts === interceptsBeforeCommit
    run(220) // Gunship approaches, hovers & fast-ropes reinforcements even though caller is dead!
    const qrfArrivedAfterPostFlareKill =
      g.bots.filter((b) => b.team === 'enemy').length > enemiesBeforeFlareCommit
    run(240) // Let committed gunship exit cleanly before direct gunship dispatch test below!

    // Dispatch Armored QRF Gunship directly -> approaches, hovers, fast-ropes troopers, and exits cleanly!
    const enemiesBeforeQrf = g.bots.filter((b) => b.team === 'enemy').length
    const gunshipDispatched = g.callEnemyQrf({
      roles: ['rifleman', 'recon', 'heavy', 'medic'],
    })
    run(10)
    const gunshipActiveDuringApproach = g.reinforcements.activeGunshipCount === 1
    run(220) // ~3.7s -> gunship hovers & fast-ropes all 4 QRF troopers!
    const qrfTroopersLanded = g.bots.filter((b) => b.team === 'enemy').length === enemiesBeforeQrf + 4
    run(240) // ~4.0s -> gunship completes egress & cleanly hides!
    const gunshipExitedCleanly = g.reinforcements.activeGunshipCount === 0

    // ------------------------------------------------------------------
    // 6. Ironspire Cratered Base -> Enemy QRF picks safe perimeter LZ outside blast crater!
    // ------------------------------------------------------------------
    g.setMode('airstrike')
    g.settings.god = true
    g.sector.craterBase?.('jdam')
    const ironBeforeQrf = g.bots.filter((b) => b.team === 'enemy').length
    const craterQrfOk = g.callEnemyQrf({ roles: ['rifleman', 'heavy'] })
    run(220)
    const craterQrfBots = g.bots.slice(ironBeforeQrf).filter((b) => b.team === 'enemy')
    const craterCenter = g.sector.airstrikeZone!.center
    const craterQrfSafeOutside =
      craterQrfOk &&
      craterQrfBots.length === 2 &&
      craterQrfBots.every((b) => {
        const bp = b.body.translation()
        return Math.hypot(bp.x - craterCenter.x, bp.z - craterCenter.z) >= 14
      })

    // ------------------------------------------------------------------
    // 7. DSP Procedural Audio Verification (finite, non-silent, bounded!)
    // ------------------------------------------------------------------
    const sr = 44100
    const checkPcm = (buf: Float32Array) => {
      let peak = 0
      for (let i = 0; i < buf.length; i++) {
        if (!Number.isFinite(buf[i])) return false
        const a = Math.abs(buf[i])
        if (a > peak) peak = a
      }
      return buf.length > 1000 && peak > 0.08 && peak <= 1.05
    }
    const podEntry = synthDropPodEntry(sr, 0)
    const podSlam = synthDropPodSlam(sr, 0)
    const podHatch = synthDropPodHatch(sr)
    const podBoost = synthDropPodBoostBack(sr, 0)
    const podShield = synthDropPodShieldDeploy(sr)
    const podShieldHit = synthDropPodShieldHit(sr)
    const podReclaim = synthDropPodReclaim(sr)
    const heloApp = synthQrfGunshipPass(sr, 'approach')
    const heloHov = synthQrfGunshipPass(sr, 'hover')
    const heloEgr = synthQrfGunshipPass(sr, 'egress')
    const flarePcm = synthQrfFlare(sr)
    const audioAllValid =
      checkPcm(podEntry[0]) &&
      checkPcm(podEntry[1]) &&
      checkPcm(podSlam[0]) &&
      checkPcm(podSlam[1]) &&
      checkPcm(podHatch) &&
      checkPcm(podBoost[0]) &&
      checkPcm(podBoost[1]) &&
      checkPcm(podShield) &&
      checkPcm(podShieldHit) &&
      checkPcm(podReclaim) &&
      checkPcm(heloApp[0]) &&
      checkPcm(heloApp[1]) &&
      checkPcm(heloHov[0]) &&
      checkPcm(heloHov[1]) &&
      checkPcm(heloEgr[0]) &&
      checkPcm(heloEgr[1]) &&
      checkPcm(flarePcm)

    // ------------------------------------------------------------------
    // 8. Return to Sandbox & Run a Full 2nd Cycle -> Strict Zero Scene / Physics / Marker Leaks!
    // ------------------------------------------------------------------
    g.setMode('sandbox')
    g.reset()
    run(2)
    const cycle1SceneChildren = g.scene.children.length
    const cycle1Bodies = g.world.bodies.len()
    const cycle1Colliders = g.world.colliders.len()

    // Full 2nd cycle: friendly orbital pods + enemy QRF gunship + sector round-trip + reset!
    g.callFriendlyReinforcements(new V(2, 0, 8))
    g.callEnemyQrf({ roles: ['rifleman', 'recon'] })
    run(210)
    g.setMode('mission')
    g.setMode('sandbox')
    g.reset()
    run(2)
    const leakFreeScene = g.scene.children.length === cycle1SceneChildren
    const leakFreeBodies = g.world.bodies.len() === baselineBodies && g.world.bodies.len() === cycle1Bodies
    const leakFreeColliders =
      g.world.colliders.len() === baselineColliders && g.world.colliders.len() === cycle1Colliders
    const leakFreeMarkers = document.getElementById('markers')!.children.length === g.bots.length

    return {
      defaultsOk,
      previewActive,
      rmbCancelled,
      dropCalled,
      fourFriendliesDeployed,
      allFriendlyMarkersCyan,
      podCoverCollidersActive,
      boostedToPlinthCover,
      shieldImpactReactive,
      naniteReclaimedCleanly,
      enemiesHaveVitalOverlay,
      friendliesNoVitalOverlay,
      ffOffProtected,
      hardenedDoubled,
      ffOnKilled,
      sixFriendliesDeployed,
      zeroCooldownSandbox,
      secondDropAllowed,
      unlimitedWithinCap,
      sawFriendlyShot,
      sawEnemyVsFriendlyHit,
      friendliesEngagedAndDamaged,
      stealthZeroQrf,
      missionZeroCooldown,
      missionMultiDropAllies,
      qrfFlareStarted,
      qrfIntercepted,
      flareLaunchedOnCommit,
      callerKilledPostFlare,
      flareKeptAfterPostKill,
      qrfArrivedAfterPostFlareKill,
      gunshipDispatched,
      gunshipActiveDuringApproach,
      qrfTroopersLanded,
      gunshipExitedCleanly,
      craterQrfSafeOutside,
      audioAllValid,
      leakFreeScene,
      leakFreeBodies,
      leakFreeColliders,
      leakFreeMarkers,
    }
  })

  expect(res.defaultsOk).toBe(true)
  expect(res.previewActive).toBe(true)
  expect(res.rmbCancelled).toBe(true)
  expect(res.dropCalled).toBe(true)
  expect(res.fourFriendliesDeployed).toBe(true)
  expect(res.allFriendlyMarkersCyan).toBe(true)
  expect(res.podCoverCollidersActive).toBe(true)
  expect(res.boostedToPlinthCover).toBe(true)
  expect(res.shieldImpactReactive).toBe(true)
  expect(res.naniteReclaimedCleanly).toBe(true)
  expect(res.enemiesHaveVitalOverlay).toBe(true)
  expect(res.friendliesNoVitalOverlay).toBe(true)
  expect(res.ffOffProtected).toBe(true)
  expect(res.hardenedDoubled).toBe(true)
  expect(res.ffOnKilled).toBe(true)
  expect(res.sixFriendliesDeployed).toBe(true)
  expect(res.zeroCooldownSandbox).toBe(true)
  expect(res.secondDropAllowed).toBe(true)
  expect(res.unlimitedWithinCap).toBe(true)
  expect(res.sawFriendlyShot).toBe(true)
  expect(res.sawEnemyVsFriendlyHit).toBe(true)
  expect(res.friendliesEngagedAndDamaged).toBe(true)
  expect(res.stealthZeroQrf).toBe(true)
  expect(res.missionZeroCooldown).toBe(true)
  expect(res.missionMultiDropAllies).toBe(true)
  expect(res.qrfFlareStarted).toBe(true)
  expect(res.qrfIntercepted).toBe(true)
  expect(res.flareLaunchedOnCommit).toBe(true)
  expect(res.callerKilledPostFlare).toBe(true)
  expect(res.flareKeptAfterPostKill).toBe(true)
  expect(res.qrfArrivedAfterPostFlareKill).toBe(true)
  expect(res.gunshipDispatched).toBe(true)
  expect(res.gunshipActiveDuringApproach).toBe(true)
  expect(res.qrfTroopersLanded).toBe(true)
  expect(res.gunshipExitedCleanly).toBe(true)
  expect(res.craterQrfSafeOutside).toBe(true)
  expect(res.audioAllValid).toBe(true)
  expect(res.leakFreeScene).toBe(true)
  expect(res.leakFreeBodies).toBe(true)
  expect(res.leakFreeColliders).toBe(true)
  expect(res.leakFreeMarkers).toBe(true)
})

test('reinforcements browser HUD slot, Esc menu controls, and dev bridge integration', async ({ page }) => {
  await page.goto('/?dev=1&seed=1337')
  await page.waitForSelector('#loading', { state: 'hidden' })

  // Start running & verify [X] Reinforcements HUD slot defaults to ×4
  await page.click('#viewport')
  await expect(page.locator('#reinforceSlot')).toBeVisible()
  await expect(page.locator('#reinforceCount')).toHaveText('×4')

  // Open Esc Command Center -> AI, Squads & Threat tab, adjust squad size slider to 6, change resilience & enemy QRF mode, and click Call Enemy QRF
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="ai"]').click()

  await page.locator('#reinforcementSize').fill('6')
  await page.locator('#reinforcementSize').dispatchEvent('input')
  await expect(page.locator('#reinforcementSizeOut')).toHaveText('6')

  await page.selectOption('#friendlyResilience', 'hardened')
  await page.selectOption('#enemyReinforcements', 'all')
  await page.click('#callQrf')
  await expect(page.locator('#callQrf')).toHaveText('QRF Inbound ✓')

  // Close menu and verify HUD updated to ×6 and dev bridge sees gunship & reinforcements!
  await page.click('#resume')
  await expect(page.locator('#reinforceCount')).toHaveText('×6')

  const telemetry = await page.evaluate(() => {
    const oso = window.__OSO__!
    oso.callFriendlyReinforcements(0, 8)
    oso.step(210)
    return oso.getTelemetry() as {
      aliveFriendlies: number
      aliveEnemies: number
      counters: { friendlyDropsCalled: number; enemyQrfDispatched: number }
    }
  })

  expect(telemetry.counters.friendlyDropsCalled).toBe(1)
  expect(telemetry.counters.enemyQrfDispatched).toBe(1)
  expect(telemetry.aliveFriendlies).toBe(6)
  expect(telemetry.aliveEnemies).toBeGreaterThanOrEqual(6)
})
