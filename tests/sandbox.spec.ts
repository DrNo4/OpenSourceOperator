import { test, expect } from '@playwright/test'

// Drive the real simulation at fixed steps without depending on the host GPU frame rate.
test('super soldier anatomy, instant-clot resilience, caliber grace, bullet time, gore, and archetypes', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const { createSandbox, V, R }: typeof import('./harness') = await import(url)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function setup(distance: number) {
      g.reset()
      g.bots[0].body.setTranslation(new V(0, 0.99, 14.3 - distance), true)
      run(5)
    }

    // 1. Movement & jumping
    g.key('KeyW')
    run(60)
    const walked = 14.3 - g.player.translation().z
    g.release()
    g.key('Space')
    run(21)
    const jumped = g.player.translation().y
    run(50)
    const landed = g.grounded

    // 2. Non-vital ARM shots: 5.56mm VX-07 wounds, clots, staggers & fractures WITHOUT severing;
    //    K-50 .50 BMG severs armR cleanly, drawing backup left sidearm — ZERO bleedout, stays ALIVE!
    setup(9)
    // Bot faces player (+Z), so bot's right arm (armR, s=-1) sits at x = -0.36, y ~= 1.25
    aim(new V(-0.36, 1.26, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    const armWoundAlive = g.bots[0].anatomy.alive
    const armWoundClots = g.bots[0].anatomy.clotCount
    const armWoundHp = g.bots[0].anatomy.limbs.armR
    const armWoundStagger = g.bots[0].anatomy.stagger > 0
    // Fire 3 more 5.56mm rounds into the same arm — wounds & fractures to floor without blowing the arm off!
    for (let s = 0; s < 3; s++) {
      run(10)
      aim(new V(-0.36, 1.26, 5.3))
      g.key('Fire')
      run(1)
      g.release()
    }
    const carbineDidNotSeverArm = !g.bots[0].anatomy.severed.armR && g.bots[0].model.arms[0].visible
    // Switch to .50 BMG K-50 Kodiak to blow armR cleanly off!
    g.selectWeapon('k50')
    run(16)
    aim(new V(-0.36, 1.26, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    const armSevered = g.bots[0].anatomy.severed.armR
    const armMeshHidden = !g.bots[0].model.arms[0].visible
    const armStumpShown = g.bots[0].model.stumps.armR.visible
    const backupBlasterDrawn = g.bots[0].model.leftBlaster.visible
    // Wait 120 ticks (2 full seconds) — super soldier MUST NOT bleed out!
    run(120)
    const noBleedOutAfterArmSever = g.bots[0].anatomy.alive

    // 3. Non-vital LEG sever with .50 Cal K-50 Kodiak: 1-shot dismemberment + ballistic floor collapse, STILL ALIVE!
    setup(9)
    g.selectWeapon('k50') // K-50 .50 Cal
    run(16)
    aim(new V(0.16, 0.45, 5.3)) // Left leg
    g.key('Fire')
    run(1)
    g.release()
    const legSeveredOneShot = g.bots[0].anatomy.severed.legL
    const legSeverStillAlive = g.bots[0].anatomy.alive
    run(32)
    const legDropY = g.bots[0].model.pelvis.position.y - 0.965

    // 4. Caliber Aim Grace comparison: exact same off-center upper-chest shot!
    // Vital core half-width is 0.11m at y = 1.37; aiming at x = 0.21 is 0.10m outside the core!
    setup(10)
    g.selectWeapon('vx07') // 5.56mm VX-07 (tight vitalGrace = 0.015m -> misses vital core -> non-vital torso wound!)
    run(16)
    aim(new V(0.21, 1.37, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    const carbineOffCenterAlive = g.bots[0].anatomy.alive
    const carbineOffCenterCallout = g.hitCallout

    setup(10)
    g.selectWeapon('k50') // .50 Cal K-50 Kodiak (wide vitalGrace = 0.175m -> hydrostatic shock ruptures vitals!)
    run(16)
    aim(new V(0.21, 1.37, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    const heavyOffCenterDead = !g.bots[0].anatomy.alive
    const heavyOffCenterGrace = g.hitGrace
    const heavyChestRuptured = g.bots[0].anatomy.chestRuptured && g.bots[0].model.openChest.visible

    // 5. Instant Headshot Vital Kill: VX-07 leaves head intact (11-bone ragdoll), K-50 pops head + Auto-Respawn restoration
    setup(10)
    aim(new V(0, 1.78, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    const headshotKills = g.kills
    const carbineHeadIntact = g.bots[0].anatomy.headIntact && g.bots[0].ragdoll?.bones.size === 11
    run(470) // Wait for corpse duration & respawn
    const respawnedAlive =
      g.bots[0].anatomy.alive && g.bots[0].anatomy.headIntact && !g.bots[0].anatomy.severed.armR

    setup(10)
    g.selectWeapon('k50') // K-50 .50 BMG pops head!
    run(16)
    aim(new V(0, 1.78, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    const headPopped = !g.bots[0].anatomy.headIntact && g.bots[0].ragdoll?.bones.size === 10

    // 6. SG-12 12-Gauge Shotgun close-range center-mass kill
    setup(4.5)
    g.selectWeapon('sg12')
    run(16)
    aim(new V(0, 1.36, 9.8))
    g.key('Fire')
    run(1)
    g.release()
    const shotgunKill = !g.bots[0].anatomy.alive

    // 7. Bullet Time slows world/projectiles while keeping player reflexes fast + vital kill Focus refund
    setup(10)
    g.setArchetype('vanguard', true)
    g.key('KeyE')
    run(35)
    const btActive = g.bulletTime
    const btWorldScale = g.worldScale
    const btPlayerScale = g.playerScale
    const focusBeforeKill = g.focus
    aim(new V(0, 1.78, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    const focusAfterKill = g.focus

    // 8. Archetype adaptation: Juggernaut vital grace & Titan Shock Fist slam, Arc-Soldier electric rounds & Arc Conduit, Reaper deepest BT & Phantom Katana rush
    setup(10)
    g.setArchetype('vanguard', true)
    const vanguardGrace = g.effectiveVitalGrace()
    g.setArchetype('juggernaut', true)
    const juggernautGrace = g.effectiveVitalGrace()
    g.selectWeapon('breacher') // Titan Shock Fist
    run(16)
    g.bots[0].body.setTranslation(new V(0, 0.99, 10.2), true)
    run(3)
    g.key('AltFire') // Seismic slam
    run(2)
    g.release()
    const juggernautSlamEffect = !g.bots[0].anatomy.alive || g.bots[0].anatomy.stagger > 0

    setup(10)
    g.setArchetype('arc', true)
    run(16)
    aim(new V(-0.36, 1.26, 4.3)) // Arm hit with Arc-Soldier electrifies enemy
    g.key('Fire')
    run(1)
    g.release()
    const arcElectrified = g.bots[0].anatomy.electrified > 0
    g.selectWeapon('arc') // Arc Conduit
    run(16)
    aim(new V(0, 1.37, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    run(25)
    const arcBoltKill = !g.bots[0].anatomy.alive

    setup(8.5)
    g.setArchetype('reaper', true)
    g.key('KeyE')
    run(35)
    const reaperBtScale = g.worldScale
    g.toggleBulletTime(false)
    run(25)
    g.selectWeapon('katana') // Phantom Katana
    run(16)
    g.key('KeyQ') // Blade rush into bot at 8.5m (stops at capsule contact ~7.76m and decapitates!)
    run(18)
    const reaperRushKill = !g.bots[0].anatomy.alive
    const reaperDecap = !g.bots[0].anatomy.headIntact
    const dash = 14.3 - g.player.translation().z

    // Verify unobstructed Reaper dash exceeds Vanguard dash (~9.2m vs ~7m)
    g.reset()
    g.setArchetype('reaper', true)
    g.key('KeyQ')
    run(18)
    const reaperOpenDash = 14.3 - g.player.translation().z

    // 9. Wall stops blade rush
    setup(7)
    g.setArchetype('vanguard', true)
    g.selectWeapon('katana')
    run(16)
    const wall = g.world.createCollider(R.ColliderDesc.cuboid(2, 2, 0.25).setTranslation(0, 2, 9))
    run(2)
    g.key('KeyQ')
    run(15)
    const stopped = g.player.translation().z > 9 && g.bots[0].anatomy.alive
    g.world.removeCollider(wall, true)

    // 10. Grab & throw prop kill + Reset + Hostile bot fires on player
    setup(7)
    const box = g.props[1]
    box.body.setTranslation(new V(0, 0.62, 10.8), true)
    run(3)
    aim(new V(0, 0.65, 10.8))
    g.key('KeyF')
    const grab = g.held === box
    aim(new V(0, 1.1, 7.3))
    run(35)
    g.key('Fire')
    run(28)
    const thrown = g.kills
    g.reset()
    const restored = new V().copy(box.body.translation()).distanceTo(box.home)
    g.settings.hostile = true
    let armorAfterHostile = g.armor
    for (let i = 0; i < 190; i++) {
      g.tick()
      if (g.armor < armorAfterHostile) armorAfterHostile = g.armor
    }
    g.look()

    return {
      walked,
      jumped,
      landed,
      armWoundAlive,
      armWoundClots,
      armWoundHp,
      armWoundStagger,
      carbineDidNotSeverArm,
      armSevered,
      armMeshHidden,
      armStumpShown,
      backupBlasterDrawn,
      noBleedOutAfterArmSever,
      legSeveredOneShot,
      legSeverStillAlive,
      legDropY,
      carbineOffCenterAlive,
      carbineOffCenterCallout,
      heavyOffCenterDead,
      heavyOffCenterGrace,
      heavyChestRuptured,
      headshotKills,
      carbineHeadIntact,
      headPopped,
      respawnedAlive,
      shotgunKill,
      btActive,
      btWorldScale,
      btPlayerScale,
      focusBeforeKill,
      focusAfterKill,
      vanguardGrace,
      juggernautGrace,
      juggernautSlamEffect,
      arcElectrified,
      arcBoltKill,
      reaperBtScale,
      reaperRushKill,
      reaperDecap,
      dash,
      reaperOpenDash,
      stopped,
      grab,
      thrown,
      restored,
      armorAfterHostile,
      maxArmor: g.archetype.maxArmor,
    }
  })

  expect(results).toMatchObject({
    landed: true,
    armWoundAlive: true,
    armWoundClots: 1,
    armWoundStagger: true,
    carbineDidNotSeverArm: true,
    armSevered: true,
    armMeshHidden: true,
    armStumpShown: true,
    backupBlasterDrawn: true,
    noBleedOutAfterArmSever: true,
    legSeveredOneShot: true,
    legSeverStillAlive: true,
    carbineOffCenterAlive: true,
    heavyOffCenterDead: true,
    heavyOffCenterGrace: true,
    heavyChestRuptured: true,
    headshotKills: 1,
    carbineHeadIntact: true,
    headPopped: true,
    respawnedAlive: true,
    shotgunKill: true,
    btActive: true,
    juggernautSlamEffect: true,
    arcElectrified: true,
    arcBoltKill: true,
    reaperRushKill: true,
    reaperDecap: true,
    stopped: true,
    grab: true,
    thrown: 1,
  })
  expect(results.armWoundHp).toBeLessThan(100)
  expect(results.armWoundHp).toBeGreaterThan(0)
  expect(results.legDropY).toBeLessThan(-0.35)
  expect(results.carbineOffCenterCallout).toContain('CLOTTED')
  expect(results.btWorldScale).toBeLessThan(0.32)
  expect(results.btPlayerScale).toBeGreaterThan(results.btWorldScale * 1.8)
  expect(results.focusAfterKill).toBeGreaterThan(results.focusBeforeKill)
  expect(results.juggernautGrace).toBeGreaterThan(results.vanguardGrace * 1.25)
  expect(results.reaperBtScale).toBeLessThan(results.btWorldScale)
  expect(results.walked).toBeGreaterThan(5)
  expect(results.jumped).toBeGreaterThan(2)
  expect(results.dash).toBeGreaterThan(7.4)
  expect(results.reaperOpenDash).toBeGreaterThan(8.8)
  expect(results.restored).toBeLessThan(0.05)
  expect(results.armorAfterHostile).toBeLessThan(results.maxArmor)
})

test('hardening invariants: aim fallback, OOB/void recovery, instanced pools, and EXCLUDE_KINEMATIC', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const artUrl = '/src/art.ts'
    const { createSandbox, V, R }: typeof import('./harness') = await import(harnessUrl)
    const { surface }: typeof import('../src/art') = await import(artUrl)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }

    // 1. Zero-length aim fallback when camera.position overlaps a point-blank bot capsule (target === eye)
    g.reset()
    g.select(1) // K-50 .50 Cal
    run(16)
    g.bots[0].body.setTranslation(new V(0, 0.99, 14.0), true)
    g.world.step()
    g.pitch = 0
    g.yaw = 0
    g.look()
    const targetCollapsed = g.target.distanceTo(g.eye) < 1e-4
    g.key('Fire')
    run(1)
    g.release()
    const pointBlankOverlapKill = !g.bots[0].anatomy.alive && g.kills === 1

    // 2. OOB player respawn cleans up held prop, rushing velocity, and skips same-tick finishingRush slash
    g.reset()
    g.setArchetype('vanguard', true)
    g.selectWeapon('katana')
    run(16)
    g.held = g.props[0]
    g.key('KeyQ')
    g.player.setTranslation(new V(24, 1, 0), true)
    g.tick()
    const oobRespawnedZ = g.player.translation().z
    const oobClearedHeld = g.held === undefined
    const oobClearedRush = g.rushing.lengthSq() === 0

    // Trigger OOB on the exact final tick of an unheld melee rush (finishingRush === true)
    g.reset()
    g.setArchetype('vanguard', true)
    g.selectWeapon('katana')
    run(16)
    g.key('KeyQ')
    g.dashTime = 0.01
    g.player.setTranslation(new V(24, 1, 0), true)
    g.tick()
    const oobNoPhantomSwing = g.swing === 0 && g.player.translation().z > 13

    // 3. Void recovery (y < -4) for dynamic props (including held prop) and alive bots
    g.reset()
    const fallenProp = g.props[0]
    const fallenBot = g.bots[0]
    g.held = fallenProp
    fallenProp.body.setTranslation(new V(0, -6, 0), true)
    fallenBot.body.setTranslation(new V(0, -6, 0), true)
    run(2)
    const propRecoveredDist = new V().copy(fallenProp.body.translation()).distanceTo(fallenProp.home)
    const propHeldCleared = g.held === undefined
    const botRecoveredDist = new V().copy(fallenBot.body.translation()).distanceTo(fallenBot.home)
    const botStillAlive = fallenBot.anatomy.alive

    // 4. Instanced Effects & Gore pools keep scene.children bounded & share cached severed-limb geometries
    g.reset()
    const baseSceneChildren = g.scene.children.length
    for (let i = 0; i < 110; i++) g.fx.burst(new V(0, 1, 0), 0xffaa00, 12, 4)
    for (let i = 0; i < 15; i++) g.gore.spray(new V(0, 1, 0), new V(0, 0, -1), 1.5, true)
    g.gore.spawnSeveredLimb('legR', new V(0, 1, 0), new V(0, 0, -1), 3)
    g.gore.spawnSeveredLimb('legL', new V(0.5, 1, 0), new V(0, 0, -1), 3)
    const lastTwoChildren = g.scene.children.slice(-2)
    const legGeo0 = (lastTwoChildren[0].children[0] as { geometry?: unknown } | undefined)?.geometry
    const legGeo1 = (lastTwoChildren[1].children[0] as { geometry?: unknown } | undefined)?.geometry
    const limbGeometriesShared = !!legGeo0 && legGeo0 === legGeo1
    const peakDeltaChildren = g.scene.children.length - baseSceneChildren
    g.fx.clear()
    g.gore.clear()
    const sceneChildrenRestored = g.scene.children.length === baseSceneChildren

    // 5. EXCLUDE_KINEMATIC still hits dynamic props and standalone static colliders, and non-vital headless wounds have finite transforms
    g.reset()
    g.select(1) // K-50 .50 Cal
    run(16)
    const crate = g.props[0]
    crate.body.setTranslation(new V(0, 1.55, 10), true)
    crate.body.setLinvel(new V(), true)
    g.world.step()
    aim(new V(0, 1.55, 10))
    g.key('Fire')
    run(1)
    g.release()
    const dynamicPropHitSpeed = new V().copy(crate.body.linvel()).length()

    g.reset()
    g.select(1)
    run(16)
    g.bots[0].body.setTranslation(new V(0, 0.99, 4.3), true)
    const staticWall = g.world.createCollider(R.ColliderDesc.cuboid(2, 2, 0.25).setTranslation(0, 1.5, 9))
    run(2)
    aim(new V(0, 1.78, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    const staticWallBlockedBullet = g.bots[0].anatomy.alive
    g.world.removeCollider(staticWall, true)

    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    const bodyChildrenBefore = g.bots[0].model.body.children.length
    aim(new V(0.21, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    const bodyChildrenAfter = g.bots[0].model.body.children.length
    const woundObj = g.bots[0].model.body.children[bodyChildrenAfter - 1]
    const woundFinite =
      bodyChildrenAfter === bodyChildrenBefore + 1 &&
      Number.isFinite(woundObj.position.x) &&
      Number.isFinite(woundObj.position.y) &&
      Number.isFinite(woundObj.position.z) &&
      Number.isFinite(woundObj.quaternion.w)

    // 6. Repeated addBot + reset leaves zero leaked scene children
    g.reset()
    const resetBaseline = g.scene.children.length
    while (g.addBot()) {}
    const maxBots = g.bots.length
    g.reset()
    const resetMatchesBaseline = g.scene.children.length === resetBaseline && g.bots.length === 5

    // 7. AudioFX safe when AudioContext is not running (no throw)
    g.fx.audio.play(440, 220, 0.1, 0.2, true)

    // 8. Optimized surface() generates a valid 512x512 opaque texture with non-uniform pixels
    const mat = surface(0xffffff, 'sand', 1, 1)
    const canvas = mat.map!.image as HTMLCanvasElement
    const px = canvas.getContext('2d')!.getImageData(0, 0, 512, 512).data
    let minR = 255,
      maxR = 0,
      allOpaque = true
    for (let i = 0; i < px.length; i += 4) {
      if (px[i] < minR) minR = px[i]
      if (px[i] > maxR) maxR = px[i]
      if (px[i + 3] !== 255) allOpaque = false
    }
    mat.map!.dispose()
    mat.dispose()

    return {
      targetCollapsed,
      pointBlankOverlapKill,
      oobRespawnedZ,
      oobClearedHeld,
      oobClearedRush,
      oobNoPhantomSwing,
      propRecoveredDist,
      propHeldCleared,
      botRecoveredDist,
      botStillAlive,
      limbGeometriesShared,
      peakDeltaChildren,
      sceneChildrenRestored,
      dynamicPropHitSpeed,
      staticWallBlockedBullet,
      woundFinite,
      maxBots,
      resetMatchesBaseline,
      surfaceDims: [canvas.width, canvas.height],
      surfaceAllOpaque: allOpaque,
      surfaceSpread: maxR - minR,
    }
  })

  expect(results).toMatchObject({
    targetCollapsed: true,
    pointBlankOverlapKill: true,
    oobClearedHeld: true,
    oobClearedRush: true,
    oobNoPhantomSwing: true,
    propHeldCleared: true,
    botStillAlive: true,
    limbGeometriesShared: true,
    sceneChildrenRestored: true,
    staticWallBlockedBullet: true,
    woundFinite: true,
    resetMatchesBaseline: true,
    surfaceDims: [512, 512],
    surfaceAllOpaque: true,
  })
  expect(results.oobRespawnedZ).toBeGreaterThan(13)
  expect(results.propRecoveredDist).toBeLessThan(0.2)
  expect(results.botRecoveredDist).toBeLessThan(0.2)
  expect(results.peakDeltaChildren).toBeLessThan(20)
  expect(results.dynamicPropHitSpeed).toBeGreaterThan(0.5)
  expect(results.maxBots).toBeGreaterThan(5)
  expect(results.surfaceSpread).toBeGreaterThan(20)
})

test('soldier archetypes, ballistic armor plates, helmet deflection, and equipment debris lifecycle', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const anatomyUrl = '/src/anatomy.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const { raycastAnatomy }: typeof import('../src/anatomy') = await import(anatomyUrl)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function shoot(target: InstanceType<typeof V>) {
      aim(target)
      g.key('Fire')
      run(1)
      g.release()
      run(10)
    }
    function moveToSeeZone(bot: (typeof g.bots)[0], targetPt: InstanceType<typeof V>, wantZone: string) {
      bot.model.root.updateMatrixWorld(true)
      for (const dist of [1.5, 2.2, 0.95]) {
        for (let k = 0; k < 16; k++) {
          const ang = (k / 16) * Math.PI * 2
          g.player.setTranslation(
            new V(targetPt.x + Math.cos(ang) * dist, 0.93, targetPt.z + Math.sin(ang) * dist),
            true,
          )
          g.look()
          aim(targetPt)
          const d = targetPt.clone().sub(g.eye).normalize()
          const h = raycastAnatomy(
            g.eye,
            d,
            20,
            bot.model,
            bot.anatomy,
            g.effectiveVitalGrace(),
            g.effectiveHeadGrace(),
            g.currentFirearm().penetratesLimb,
            true,
          )
          if (h?.zone === wantZone && !g.ray(g.eye, d, h.distance)) return true
        }
      }
      return false
    }

    // 1. Default 5 soldiers + addBot yields all 6 distinct soldier archetypes
    g.reset()
    g.addBot()
    const roles = g.bots.map((b) => b.role)

    // 2. Heavy Breacher ballistic helmet (85 HP) deflects 5.56mm across hits: dents -> cracks -> crumbles (NO ping-off!), then 4th shot kills!
    g.rebuildSquad('heavy')
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.select(0) // VX-07 5.56mm
    run(16)
    const piecesBeforeHelm = (g.gore as unknown as { pieces: unknown[] }).pieces.length
    shoot(new V(0, 1.78, 5.3)) // Shot 1: 85 -> 51 HP (intact helmet deflected & dented)
    const heavyHelmetDeflected = {
      alive: g.bots[0].anatomy.alive,
      helmetHp: g.bots[0].anatomy.helmetHp,
      headgearStillOn: g.bots[0].anatomy.headgearOn && g.bots[0].model.headgear.visible,
      noIntactPingOff: (g.gore as unknown as { pieces: unknown[] }).pieces.length === piecesBeforeHelm,
      reportDeflect: g.lastHit?.helmetDeflected ?? false,
    }
    shoot(new V(0, 1.78, 5.3)) // Shot 2: 51 -> 17 HP (visibly cracked headgearDamaged)
    const heavyHelmetCracked =
      g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.helmetHp === 17 &&
      g.bots[0].anatomy.headgearOn &&
      !g.bots[0].model.headgear.visible &&
      g.bots[0].model.headgearDamaged.visible
    shoot(new V(0, 1.78, 5.3)) // Shot 3: 17 -> 0 HP (crumbles into shards without pinging off intact!)
    const heavyHelmetCrumbled =
      g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.helmetHp === 0 &&
      !g.bots[0].anatomy.headgearOn &&
      !g.bots[0].model.headgear.visible &&
      !g.bots[0].model.headgearDamaged.visible &&
      (g.lastHit?.helmetCrumbled ?? false) &&
      (g.gore as unknown as { pieces: unknown[] }).pieces.length === piecesBeforeHelm
    shoot(new V(0, 1.78, 5.3)) // Shot 4: kills bare exposed head!
    const heavyExposedHeadKill = !g.bots[0].anatomy.alive && !g.bots[0].anatomy.weaponHeld

    // 3. Heavy Breacher Level IV chest plate stops 5.56mm center-mass until shattered, then exposes heart core
    g.rebuildSquad('heavy')
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.select(0)
    run(16)
    shoot(new V(0, 1.37, 5.3))
    const heavyPlateShot1 = {
      alive: g.bots[0].anatomy.alive,
      plateHp: g.bots[0].anatomy.plateHp,
      armorKind: g.hitKind,
    }
    shoot(new V(0, 1.37, 5.3))
    const heavyPlateShot2 = {
      alive: g.bots[0].anatomy.alive,
      plateHp: g.bots[0].anatomy.plateHp,
      damagedVisual: !g.bots[0].model.plateIntact.visible && g.bots[0].model.plateDamaged.visible,
    }
    shoot(new V(0, 1.37, 5.3))
    const heavyPlateShot3Kill =
      !g.bots[0].anatomy.alive && !g.bots[0].anatomy.chestRuptured && !g.bots[0].model.openChest.visible

    // 4. .50 BMG K-50 Kodiak punches straight through Heavy Breacher's intact helmet & chest plate in 1 shot!
    g.rebuildSquad('heavy')
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.select(1) // K-50 .50 Cal
    run(16)
    shoot(new V(0, 1.37, 5.3))
    const k50PiercedPlateKill =
      !g.bots[0].anatomy.alive && g.bots[0].anatomy.plateHp === 0 && g.bots[0].anatomy.chestRuptured

    g.rebuildSquad('heavy')
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(26)
    g.select(1)
    run(16)
    shoot(new V(0, 1.78, 5.3))
    const k50PiercedHelmetKill = !g.bots[0].anatomy.alive && !g.bots[0].anatomy.headgearOn

    // 5. Unarmored Recon Scout has zero plateMax
    g.rebuildSquad('recon')
    const reconUnarmored = g.bots[0].anatomy.plateMax === 0 && g.bots[0].anatomy.plateHp === 0

    // 6. rebuildSquad + reset cleanly frees all equipment debris and in-flight shots with zero leaks
    g.rebuildSquad('mixed')
    g.reset()
    const baselineChildren = g.scene.children.length
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    shoot(new V(0, 1.78, 5.3)) // Pops helmet + drops weapon
    const afterDebrisChildren = g.scene.children.length
    g.rebuildSquad('heavy')
    g.rebuildSquad('mixed')
    g.reset()
    const restoredChildren = g.scene.children.length

    // 7. rebuildSquad() while hostile tracers are mid-flight clears shots safely with zero Rapier errors
    g.reset()
    g.settings.hostile = true
    let shotsBeforeRebuild = 0
    for (let i = 0; i < 140; i++) {
      g.tick()
      if (g.shots.length > 0) {
        shotsBeforeRebuild = g.shots.length
        break
      }
    }
    g.rebuildSquad('heavy')
    const shotsClearedOnRebuild = g.shots.length === 0
    run(12)

    // 8. Setting settings.squad directly and calling reset() preserves distinct per-slot phase values
    g.settings.hostile = false
    g.settings.squad = 'recon'
    g.reset()
    const resetPhases = g.bots.map((b) => b.phase)

    // 9. Post-mortem armR sever does NOT equip leftBlaster on corpse; post-mortem head-pop pops headgear
    g.rebuildSquad('mixed')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.select(1) // K-50 .50 Cal
    run(26)
    shoot(new V(0, 1.37, 5.3)) // Lethal heart shot -> headgear still on, body collapsing
    const corpseHeadgearBeforePop = g.bots[0].anatomy.headgearOn
    // Let ragdoll settle, then step around the fallen corpse to an unobstructed vantage on armR and head
    run(95)
    g.bots[0].model.root.updateMatrixWorld(true)
    const armTarget = new V(0, -0.22, 0).applyMatrix4(g.bots[0].model.arms[0].matrixWorld)
    moveToSeeZone(g.bots[0], armTarget, 'armR')
    shoot(armTarget)
    const corpseArmSevered = g.bots[0].anatomy.severed.armR
    const corpseNoBackupPistol = !g.bots[0].model.leftBlaster.visible
    run(34)
    g.bots[0].model.root.updateMatrixWorld(true)
    const headTarget = new V(0, 0.19, 0.03).applyMatrix4(g.bots[0].model.head.matrixWorld)
    moveToSeeZone(g.bots[0], headTarget, 'head')
    shoot(headTarget)
    const corpseHeadgearPopped = !g.bots[0].anatomy.headgearOn && !g.bots[0].anatomy.headIntact

    // 10. Phantom Katana deflecting hostile tracer re-orients tracer mesh along deflected forward dir
    g.reset()
    g.setArchetype('reaper', true)
    g.selectWeapon('katana')
    run(16)
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.3), true)
    g.settings.hostile = true
    g.yaw = 0.08
    g.pitch = 0
    g.key('AltFire')
    let deflectedAligned = false
    for (let i = 0; i < 160; i++) {
      g.tick()
      const reflected = g.shots.find((s) => !s.owner && s.obj.userData.hostile)
      if (reflected) {
        const meshFwd = new V(0, 0, 1).applyQuaternion(reflected.obj.quaternion).normalize()
        const velDir = reflected.vel.clone().normalize()
        deflectedAligned = meshFwd.dot(velDir) > 0.98
        break
      }
    }
    g.release()

    return {
      roles,
      heavyHelmetDeflected,
      heavyHelmetCracked,
      heavyHelmetCrumbled,
      heavyExposedHeadKill,
      heavyPlateShot1,
      heavyPlateShot2,
      heavyPlateShot3Kill,
      k50PiercedPlateKill,
      k50PiercedHelmetKill,
      reconUnarmored,
      debrisSpawned: afterDebrisChildren > baselineChildren,
      zeroLeaksAfterRebuild: restoredChildren === baselineChildren,
      shotsBeforeRebuild,
      shotsClearedOnRebuild,
      resetPhases,
      corpseHeadgearBeforePop,
      corpseArmSevered,
      corpseNoBackupPistol,
      corpseHeadgearPopped,
      deflectedAligned,
    }
  })

  expect(results).toMatchObject({
    roles: ['rifleman', 'recon', 'heavy', 'medic', 'marksman', 'grenadier'],
    heavyHelmetDeflected: {
      alive: true,
      helmetHp: 51,
      headgearStillOn: true,
      noIntactPingOff: true,
      reportDeflect: true,
    },
    heavyHelmetCracked: true,
    heavyHelmetCrumbled: true,
    heavyExposedHeadKill: true,
    heavyPlateShot1: { alive: true, armorKind: 'armor' },
    heavyPlateShot2: { alive: true, plateHp: 0, damagedVisual: true },
    heavyPlateShot3Kill: true,
    k50PiercedPlateKill: true,
    k50PiercedHelmetKill: true,
    reconUnarmored: true,
    debrisSpawned: true,
    zeroLeaksAfterRebuild: true,
    shotsClearedOnRebuild: true,
    resetPhases: [0, 4, 8, 12, 16],
    corpseHeadgearBeforePop: true,
    corpseArmSevered: true,
    corpseNoBackupPistol: true,
    corpseHeadgearPopped: true,
    deflectedAligned: true,
  })
  expect(results.shotsBeforeRebuild).toBeGreaterThan(0)
  expect(results.heavyPlateShot1.plateHp).toBeGreaterThan(0)
  expect(results.heavyPlateShot1.plateHp).toBeLessThan(95)
})

test('articulated Rapier ragdoll physics, Bullet Time slow-mo, post-mortem impulse/dismemberment, zero Rapier leaks, and H combat toggle', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const anatomyUrl = '/src/anatomy.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const { raycastAnatomy }: typeof import('../src/anatomy') = await import(anatomyUrl)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function shoot(target: InstanceType<typeof V>) {
      aim(target)
      g.key('Fire')
      run(1)
      g.release()
      run(10)
    }
    function moveToSeeZone(bot: (typeof g.bots)[0], targetPt: InstanceType<typeof V>, wantZone: string) {
      bot.model.root.updateMatrixWorld(true)
      for (const dist of [1.5, 2.2, 0.95]) {
        for (let k = 0; k < 16; k++) {
          const ang = (k / 16) * Math.PI * 2
          g.player.setTranslation(
            new V(targetPt.x + Math.cos(ang) * dist, 0.93, targetPt.z + Math.sin(ang) * dist),
            true,
          )
          g.look()
          aim(targetPt)
          const d = targetPt.clone().sub(g.eye).normalize()
          const h = raycastAnatomy(
            g.eye,
            d,
            20,
            bot.model,
            bot.anatomy,
            g.effectiveVitalGrace(),
            g.effectiveHeadGrace(),
            g.currentFirearm().penetratesLimb,
            true,
          )
          if (h?.zone === wantZone && !g.ray(g.eye, d, h.distance)) return true
        }
      }
      return false
    }
    function countBodies() {
      let n = 0
      g.world.forEachRigidBody(() => n++)
      return n
    }

    // 1. Heart-core kill spawns full 11-bone articulated ragdoll; bones stay joined, settle on ground, and knees bend anatomically
    g.reset()
    const baseBodies = countBodies()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(1) // K-50 .50 Cal
    run(16)
    aim(new V(0, 1.37, 6.3))
    g.key('Fire')
    run(1)
    g.release()
    const rag = g.bots[0].ragdoll!
    const fullBoneCount = rag ? rag.bones.size : 0
    const chestStartY = rag ? rag.bones.get('chest')!.body.translation().y : 0
    const chestStartZ = rag ? rag.bones.get('chest')!.body.translation().z : 0
    run(105) // Let ragdoll tumble & settle
    const chestEndPos = rag.bones.get('chest')!.body.translation()
    const pelvisEndPos = rag.bones.get('pelvis')!.body.translation()
    const headEndPos = rag.bones.get('head')!.body.translation()
    const chestDropped = chestStartY - chestEndPos.y
    const chestKnockedBack = chestStartZ - chestEndPos.z
    const spineDist = Math.hypot(
      chestEndPos.x - pelvisEndPos.x,
      chestEndPos.y - pelvisEndPos.y,
      chestEndPos.z - pelvisEndPos.z,
    )
    const ragdollSettled = rag.settled
    const ragdollPoolSpawned = rag.poolSpawned
    const allBonesFinite = Array.from(rag.bones.values()).every((b) => {
      const p = b.body.translation()
      return Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z) && p.y > -0.2
    })
    // Knee angle check: shins should never hyperextend forward (< -0.25 rad)
    g.sync(1)
    const kneeRx0 = g.bots[0].model.shins[0].rotation.x
    const kneeRx1 = g.bots[0].model.shins[1].rotation.x

    // 2. Post-mortem bullet impact physically kicks ragdoll bones; detaching arm & head removes Rapier bodies cleanly
    const chestBeforeKick = rag.bones.get('chest')!.body.linvel()
    const speedBeforeKick = Math.hypot(chestBeforeKick.x, chestBeforeKick.y, chestBeforeKick.z)
    g.bots[0].model.root.updateMatrixWorld(true)
    const armWorld = new V(0, -0.22, 0).applyMatrix4(g.bots[0].model.arms[0].matrixWorld)
    moveToSeeZone(g.bots[0], armWorld, 'armR')
    aim(armWorld)
    g.key('Fire')
    run(1)
    g.release()
    const bonesAfterArmDetach = rag.bones.size
    const chestAfterKick = rag.bones.get('chest')!.body.linvel()
    const speedAfterKick = Math.hypot(chestAfterKick.x, chestAfterKick.y, chestAfterKick.z)
    run(34)
    g.bots[0].model.root.updateMatrixWorld(true)
    const headWorld = new V(0, 0.19, 0.03).applyMatrix4(g.bots[0].model.head.matrixWorld)
    moveToSeeZone(g.bots[0], headWorld, 'head')
    shoot(headWorld)
    const bonesAfterHeadDetach = rag.bones.size
    run(26)
    const chestBeforeTorsoShot = rag.bones.get('chest')!.body.linvel()
    const speedBeforeTorsoShot = Math.hypot(
      chestBeforeTorsoShot.x,
      chestBeforeTorsoShot.y,
      chestBeforeTorsoShot.z,
    )
    const torsoWorld = rag.getCenter(new V())
    aim(torsoWorld)
    g.key('Fire')
    run(1)
    g.release()
    const chestAfterTorsoShot = rag.bones.get('chest')!.body.linvel()
    const speedAfterTorsoShot = Math.hypot(
      chestAfterTorsoShot.x,
      chestAfterTorsoShot.y,
      chestAfterTorsoShot.z,
    )

    // 3. Player walks freely across a fallen ragdoll on the open runway without snagging on dead limbs
    const walkCorpse = rag.getCenter(new V())
    g.player.setTranslation(new V(walkCorpse.x, 0.93, walkCorpse.z + 1.8), true)
    run(2)
    const walkStartZ = g.player.translation().z
    g.yaw = 0
    g.pitch = 0
    g.key('KeyW')
    run(40)
    g.release()
    const walkedOverCorpse = walkStartZ - g.player.translation().z

    // 4. AOE blast (Titan Shock Fist Seismic Slam) launches settled ragdoll upward/outward
    g.setArchetype('juggernaut', true)
    g.selectWeapon('breacher')
    run(25)
    const centerBeforeBlast = rag.getCenter(new V())
    g.player.setTranslation(new V(centerBeforeBlast.x, 0.93, centerBeforeBlast.z + 1.8), true)
    run(2)
    g.key('AltFire')
    run(3)
    g.release()
    const chestBlastVel = rag.bones.get('chest')!.body.linvel()
    const blastSpeed = Math.hypot(chestBlastVel.x, chestBlastVel.y, chestBlastVel.z)

    // 5. Head-pop kill spawns 10-bone ragdoll (no head bone); pre-severed leg spawns 8-bone ragdoll (no legL, shinL, head)
    g.reset()
    g.setArchetype('vanguard', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(1)
    run(16)
    shoot(new V(0.16, 0.45, 6.3)) // Sever left leg first while alive
    run(38) // Wait for stagger + K-50 fire interval to finish
    g.bots[0].model.root.updateMatrixWorld(true)
    const kneelingHead = new V(0, 0.19, 0.03).applyMatrix4(g.bots[0].model.head.matrixWorld)
    shoot(kneelingHead) // Head-pop kill while kneeling on one leg
    const dismemberedRagBones = g.bots[0].ragdoll ? g.bots[0].ragdoll.bones.size : 0
    const dismemberedHasHead = g.bots[0].ragdoll ? g.bots[0].ragdoll.bones.has('head') : true
    const dismemberedHasLegL = g.bots[0].ragdoll ? g.bots[0].ragdoll.bones.has('legL') : true

    // 6. Bullet Time slows ragdoll collapse dramatically vs real-time
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(0)
    run(16)
    shoot(new V(0, 1.78, 6.3))
    const realStartY = g.bots[0].ragdoll!.bones.get('chest')!.body.translation().y
    run(22)
    const realDrop22 = realStartY - g.bots[0].ragdoll!.bones.get('chest')!.body.translation().y

    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(0)
    g.key('KeyE')
    run(30)
    shoot(new V(0, 1.78, 6.3))
    const btStartY = g.bots[0].ragdoll!.bones.get('chest')!.body.translation().y
    run(22)
    const btDrop22 = btStartY - g.bots[0].ragdoll!.bones.get('chest')!.body.translation().y

    // 7. Zero Rapier rigid-body leaks across kill -> respawn, rebuildSquad, and reset
    g.reset()
    const bodiesAfterReset = countBodies()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(1)
    run(16)
    shoot(new V(0, 1.37, 6.3))
    const bodiesWithRagdoll = countBodies()
    g.rebuildSquad('heavy')
    g.rebuildSquad('mixed')
    g.reset()
    const bodiesAfterRebuildReset = countBodies()

    // 8. Live H key toggles hostile combat ON/OFF, starts engagement, and clears hostile tracers immediately on OFF
    g.reset()
    const hostileInitial = g.settings.hostile
    g.key('KeyH')
    g.release()
    const hostileAfterFirstH = g.settings.hostile
    const msgEngage = g.message
    run(90)
    const shotsWhileLive = g.shots.filter((s) => !!s.owner).length
    g.key('KeyH')
    g.release()
    const hostileAfterSecondH = g.settings.hostile
    const msgStandDown = g.message
    const hostileShotsCleared = g.shots.filter((s) => !!s.owner).length === 0

    return {
      fullBoneCount,
      chestDropped,
      chestKnockedBack,
      spineDist,
      ragdollSettled,
      ragdollPoolSpawned,
      allBonesFinite,
      headEndY: headEndPos.y,
      kneeRx0,
      kneeRx1,
      bonesAfterArmDetach,
      bonesAfterHeadDetach,
      speedBeforeKick,
      speedAfterKick,
      speedBeforeTorsoShot,
      speedAfterTorsoShot,
      blastSpeed,
      walkedOverCorpse,
      dismemberedRagBones,
      dismemberedHasHead,
      dismemberedHasLegL,
      realDrop22,
      btDrop22,
      baseBodies,
      bodiesAfterReset,
      bodiesWithRagdoll,
      bodiesAfterRebuildReset,
      hostileInitial,
      hostileAfterFirstH,
      msgEngage,
      shotsWhileLive,
      hostileAfterSecondH,
      msgStandDown,
      hostileShotsCleared,
    }
  })

  expect(results).toMatchObject({
    fullBoneCount: 11,
    ragdollSettled: true,
    ragdollPoolSpawned: true,
    allBonesFinite: true,
    bonesAfterArmDetach: 9,
    bonesAfterHeadDetach: 8,
    dismemberedRagBones: 8,
    dismemberedHasHead: false,
    dismemberedHasLegL: false,
    hostileInitial: false,
    hostileAfterFirstH: true,
    hostileAfterSecondH: false,
    hostileShotsCleared: true,
  })
  expect(results.chestDropped).toBeGreaterThan(0.55)
  expect(results.chestKnockedBack).toBeGreaterThan(0.4)
  expect(results.spineDist).toBeLessThan(0.32)
  expect(results.headEndY).toBeLessThan(0.55)
  expect(results.kneeRx0).toBeGreaterThan(-0.35)
  expect(results.kneeRx1).toBeGreaterThan(-0.35)
  expect(results.speedAfterKick).toBeGreaterThan(results.speedBeforeKick + 0.18)
  expect(results.speedAfterTorsoShot).toBeGreaterThan(results.speedBeforeTorsoShot + 0.5)
  expect(results.blastSpeed).toBeGreaterThan(2.5)
  expect(results.walkedOverCorpse).toBeGreaterThan(2.5)
  expect(results.realDrop22).toBeGreaterThan(results.btDrop22 * 2)
  expect(results.bodiesWithRagdoll).toBe(results.baseBodies + 11)
  expect(results.bodiesAfterReset).toBe(results.baseBodies)
  expect(results.bodiesAfterRebuildReset).toBe(results.baseBodies)
  expect(results.shotsWhileLive).toBeGreaterThan(0)
  expect(results.msgEngage).toContain('ENGAGING')
  expect(results.msgStandDown).toContain('PASSIVE')
})

test('tactical super-soldier AI (cover/peek, marksman laser telegraph, shootable grenades, flank/advance) and firefight juice', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }

    // 1. Marksman red laser telegraph before high-velocity sniper shot, and stagger cancels lock
    g.rebuildSquad('marksman')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 2.3), true)
    run(5)
    g.toggleHostile(true)
    let sawTelegraph = false
    let sniperSpeed = 0
    for (let i = 0; i < 180; i++) {
      g.tick()
      if (g.bots[0].ai.state === 'telegraph' && g.bots[0].ai.laserTime > 0) sawTelegraph = true
      const fastShot = g.shots.find((s) => s.owner === g.bots[0].body)
      if (fastShot) {
        sniperSpeed = fastShot.vel.length()
        break
      }
    }
    // Re-trigger telegraph and interrupt it with a non-vital arm hit
    g.bots[0].fire = 0.05
    g.bots[0].ai.state = 'engage'
    let laserInterrupted = false
    for (let i = 0; i < 40; i++) {
      g.tick()
      const state = g.bots[0].ai.state as string
      if (state === 'telegraph' && g.bots[0].ai.laserTime > 0.2) {
        g.bots[0].model.root.updateMatrixWorld(true)
        const armWorld = new V(0, -0.22, 0.14).applyMatrix4(g.bots[0].model.arms[0].matrixWorld)
        aim(armWorld)
        g.key('Fire')
        run(1)
        g.release()
        laserInterrupted = g.bots[0].ai.laserTime === 0
        break
      }
    }

    // 2. Grenadier lobs arcing frag grenade; shooting it mid-air intercepts & refunds Focus + hitstop/shake
    g.rebuildSquad('grenadier')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.5), true)
    g.bots[0].ai.grenadeCooldown = 0.15
    g.bots[0].fire = 4
    g.focus = 50
    run(4)
    g.toggleHostile(true)
    let grenadeSpawned = false
    let interceptedCallout = ''
    let focusAfterIntercept = 0
    let hitstopAfterIntercept = 0
    let shakeAfterIntercept = 0
    for (let i = 0; i < 60; i++) {
      g.tick()
      if (g.grenades.length > 0) {
        grenadeSpawned = true
        const gr = g.grenades[0]
        g.look()
        aim(gr.pos)
        g.key('Fire')
        g.tick()
        g.release()
        interceptedCallout = g.hitCallout
        focusAfterIntercept = g.focus
        hitstopAfterIntercept = g.hitstop
        shakeAfterIntercept = g.shake
        break
      }
    }
    const grenadesIntercepted = g.grenadesIntercepted

    // Let a fresh grenadier's un-intercepted grenade detonate near the player to verify blast damage + heavy directional hit indicator
    g.rebuildSquad('grenadier')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.5), true)
    g.bots[0].ai.grenadeCooldown = 0.1
    g.bots[0].fire = 10
    for (let i = 1; i < g.bots.length; i++) g.bots[i].fire = 10
    g.hitIndicators.length = 0
    run(4)
    g.toggleHostile(true)
    g.bots[0].fire = 10
    for (let i = 1; i < g.bots.length; i++) g.bots[i].fire = 10
    let blastHitRecorded = false
    let blastHeavy = false
    for (let i = 0; i < 240; i++) {
      g.tick()
      if (g.hitIndicators.some((h) => h.heavy)) {
        blastHitRecorded = true
        blastHeavy = true
        break
      }
    }

    // Turning combat OFF clears all active grenades immediately
    g.bots[0].ai.grenadeCooldown = 0.05
    for (let i = 0; i < 25 && g.grenades.length === 0; i++) g.tick()
    const hadGrenadeBeforeOff = g.grenades.length > 0
    g.key('KeyH')
    g.release()
    const grenadesClearedOnOff = g.grenades.length === 0

    // 3. Cover-seeking, crouching behind low concrete barrier, and peeking out
    g.destructibles.reset()
    g.rebuildSquad('rifleman')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(5.2, 0.99, 4.3), true)
    g.bots[0].ai.needsCover = true
    g.bots[0].fire = 3
    run(4)
    g.toggleHostile(true)
    let sawSeekCover = false
    let sawInCover = false
    let maxCoverCrouch = 0
    let sawPeek = false
    for (let i = 0; i < 320; i++) {
      g.tick()
      const st = g.bots[0].ai.state as string
      if (st === 'seekCover') sawSeekCover = true
      if (st === 'inCover') sawInCover = true
      if (st === 'peek') sawPeek = true
      if (g.bots[0].ai.coverCrouch > maxCoverCrouch) maxCoverCrouch = g.bots[0].ai.coverCrouch
    }

    // 4. Recon flanks laterally and Heavy advances with 3-round suppressive bursts
    g.rebuildSquad('recon')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.5), true)
    run(4)
    g.toggleHostile(true)
    run(35)
    const reconState = g.bots[0].ai.state

    g.rebuildSquad('heavy')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 3.5), true)
    run(4)
    const heavyStartZ = g.bots[0].body.translation().z
    g.toggleHostile(true)
    run(45)
    const heavyState = g.bots[0].ai.state
    const heavyAdvanced = g.bots[0].body.translation().z > heavyStartZ + 0.4

    // 5. Corpse Duration Always mode (Infinity) retains ragdoll indefinitely AND still respawns living soldiers;
    //    multi-minute durations (1 min, 3 min, 5 min, 15 min) expire cleanly at their configured time, and
    //    detached corpses stay interactive and clean up cleanly when lowering corpseDuration (zero Rapier leaks)
    g.toggleHostile(false)
    g.rebuildSquad('mixed')
    g.reset()
    let baseBodies = 0
    g.world.forEachRigidBody(() => baseBodies++)
    g.settings.corpseDuration = Infinity
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.select(1) // K-50
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(550) // > 9 seconds (past normal 7.5s respawn)
    const respawnedInKeepMode = g.bots[0].anatomy.alive && !g.bots[0].ragdoll
    const keptAsRagdoll = g.corpses.length === 1 && !!g.corpses[0].ragdoll && !g.corpses[0].anatomy.alive
    // Kill the respawned soldier a second time in Always mode at an unobstructed lane offset
    // so corpses[1] doesn't pile directly over corpses[0] before testing corpses[0] interactivity
    g.bots[0].body.setTranslation(new V(2.0, 0.99, 5.3), true)
    run(5)
    aim(new V(2.0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(550)
    const respawnedTwiceInKeep = g.bots[0].anatomy.alive && g.corpses.length === 2
    // Detached corpse in Always mode remains shootable & physically interactive (live ragdoll hit impulse!)
    const detachedChest = g.corpses[0].ragdoll!.bones.get('chest')!.body
    const detachedPos = detachedChest.translation()
    g.player.setTranslation(new V(detachedPos.x, 1.35, detachedPos.z + 2.5), true)
    g.look()
    run(2)
    aim(new V(detachedPos.x, detachedPos.y, detachedPos.z))
    g.key('Fire')
    run(1)
    g.release()
    const detachedVel = detachedChest.linvel()
    const detachedCorpseInteractive = Math.hypot(detachedVel.x, detachedVel.y, detachedVel.z) > 0.3
    // Lowering corpseDuration cleans up expired kept corpses with zero Rapier rigid-body leaks
    g.settings.corpseDuration = 4
    run(10)
    let bodiesAfterCorpseCleanup = 0
    g.world.forEachRigidBody(() => bodiesAfterCorpseCleanup++)
    const cleanedUpAfterLowering =
      g.bots[0].anatomy.alive && g.corpses.length === 0 && bodiesAfterCorpseCleanup === baseBodies
    // Multi-minute finite corpseDuration (60s = 1 min): soldier respawns at 7.5s, corpse persists at 59s and expires at 60s
    g.reset()
    g.settings.corpseDuration = 60
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.select(1)
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(470) // ~7.8s: respawned while detached corpse remains for multi-minute duration
    const finiteRespawnedWithCorpse = g.bots[0].anatomy.alive && g.corpses.length === 1
    // Fast-forward corpse age to verify finite multi-minute boundary (59.5s still present -> 60s expired)
    g.corpses[0].age = 59.5
    run(10)
    const keptBeforeMinute = g.corpses.length === 1
    run(35) // crosses 60s
    const finiteCorpseExpired = keptBeforeMinute && g.corpses.length === 0

    // 6. Firing all 3 ballistic rifles/shotgun ejects casings with zero leaked scene children
    g.reset()
    const baseChildren = g.scene.children.length
    for (const weapon of ['vx07', 'k50', 'sg12'] as const) {
      g.selectWeapon(weapon)
      run(16)
      g.key('Fire')
      run(1)
      g.release()
    }
    g.fx.clear()
    g.gore.clear()
    const zeroSceneChildLeak = g.scene.children.length === baseChildren

    return {
      sawTelegraph,
      sniperSpeed,
      laserInterrupted,
      grenadeSpawned,
      grenadesIntercepted,
      interceptedCallout,
      focusAfterIntercept,
      hitstopAfterIntercept,
      shakeAfterIntercept,
      blastHitRecorded,
      blastHeavy,
      hadGrenadeBeforeOff,
      grenadesClearedOnOff,
      sawSeekCover,
      sawInCover,
      maxCoverCrouch,
      sawPeek,
      reconState,
      heavyState,
      heavyAdvanced,
      respawnedInKeepMode,
      keptAsRagdoll,
      respawnedTwiceInKeep,
      detachedCorpseInteractive,
      cleanedUpAfterLowering,
      finiteRespawnedWithCorpse,
      finiteCorpseExpired,
      zeroSceneChildLeak,
    }
  })

  expect(results).toMatchObject({
    sawTelegraph: true,
    laserInterrupted: true,
    grenadeSpawned: true,
    grenadesIntercepted: 1,
    blastHitRecorded: true,
    blastHeavy: true,
    hadGrenadeBeforeOff: true,
    grenadesClearedOnOff: true,
    sawSeekCover: true,
    sawInCover: true,
    sawPeek: true,
    reconState: 'flank',
    heavyState: 'advance',
    heavyAdvanced: true,
    respawnedInKeepMode: true,
    keptAsRagdoll: true,
    respawnedTwiceInKeep: true,
    detachedCorpseInteractive: true,
    cleanedUpAfterLowering: true,
    finiteRespawnedWithCorpse: true,
    finiteCorpseExpired: true,
    zeroSceneChildLeak: true,
  })
  expect(results.interceptedCallout).toContain('GRENADE INTERCEPTED')
  expect(results.sniperSpeed).toBeGreaterThan(30)
  expect(results.focusAfterIntercept).toBeGreaterThanOrEqual(69)
  expect(results.hitstopAfterIntercept).toBeGreaterThan(0)
  expect(results.shakeAfterIntercept).toBeGreaterThan(0.3)
  expect(results.maxCoverCrouch).toBeGreaterThan(0.2)
})

test('exotic weapon sandbox: M-90 Railgun over-penetration, X-4 Phaser armor melt & cauterized gore, and Solaris Lightsaber cleave & deflection', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function countBodies() {
      let n = 0
      g.world.forEachRigidBody(() => n++)
      return n
    }

    const baseChildren = g.scene.children.length
    const baseBodies = countBodies()

    // 1. M-90 Railgun (Slot 5, stack 0): punches through TWO lined-up Heavy Breachers' intact Level IV plates in 1 shot!
    g.rebuildSquad('heavy')
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.3), true)
    g.bots[1].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.fx.clear()
    g.focus = 40
    g.key('Digit5')
    g.release()
    run(16)
    const railWeapon = g.weaponId
    const railMagStart = g.ammo
    aim(new V(0, 1.37, 8.3))
    g.key('Fire')
    run(1)
    g.release()
    const railMultiDead = !g.bots[0].anatomy.alive && !g.bots[1].anatomy.alive
    const railMultiKills = g.kills
    const railMultiCallout = g.hitCallout
    const railPlatesShattered = g.bots[0].anatomy.plateHp === 0 && g.bots[1].anatomy.plateHp === 0
    const railVel0 = g.bots[0].ragdoll!.bones.get('chest')!.body.linvel()
    const railKnockbackSpeed = Math.hypot(railVel0.x, railVel0.y, railVel0.z)
    const railFocusAfter = g.focus
    const railCasings = (g.fx as unknown as { casingCount: number }).casingCount
    const railAmmoAfterShot = g.ammo
    g.key('KeyR')
    g.release()
    run(130)
    const railAmmoReloaded = g.ammo

    // 2. X-4 Phaser (Slot 5, tap 5 again -> stack 1): rapidly melts Heavy armor plate in 2 pulses -> thermal vital kill on 3rd; cauterizes & sears limbs!
    g.rebuildSquad('heavy')
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.fx.clear()
    g.key('Digit5')
    g.release()
    run(16)
    const phaserWeapon = g.weaponId
    const phaserMagStart = g.ammo
    aim(new V(0, 1.37, 6.3))
    g.key('Fire')
    run(1)
    g.release()
    const phaserPulse1Alive = g.bots[0].anatomy.alive
    const phaserPulse1Plate = g.bots[0].anatomy.plateHp
    const phaserPulse1Callout = g.hitCallout
    const phaserCasings = (g.fx as unknown as { casingCount: number }).casingCount
    run(8)
    aim(new V(0, 1.37, 6.3))
    g.key('Fire')
    run(1)
    g.release()
    const phaserPulse2Alive = g.bots[0].anatomy.alive
    const phaserPulse2Plate = g.bots[0].anatomy.plateHp
    const phaserPulse2Callout = g.hitCallout
    run(8)
    aim(new V(0, 1.37, 6.3))
    g.key('Fire')
    run(1)
    g.release()
    const phaserPulse3Kill =
      !g.bots[0].anatomy.alive && g.bots[0].thermalDeath && !g.bots[0].anatomy.chestRuptured
    const phaserPulse3Callout = g.hitCallout

    // Non-vital limb cauterization (1-3 pulses stay intact) & sustained burn-through sever on 4th pulse (no bleedout!)
    g.rebuildSquad('recon')
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.selectWeapon('x4')
    run(16)
    aim(new V(-0.36, 1.26, 6.3))
    g.key('Fire')
    run(1)
    g.release()
    const phaserLimbWoundCallout = g.hitCallout
    for (let s = 0; s < 2; s++) {
      run(8)
      aim(new V(-0.36, 1.26, 6.3))
      g.key('Fire')
      run(1)
      g.release()
    }
    const phaser3PulsesStillIntact = !g.bots[0].anatomy.severed.armR && g.bots[0].anatomy.alive
    run(8)
    aim(new V(-0.36, 1.26, 6.3))
    g.key('Fire')
    run(1)
    g.release()
    const phaserLimbSevered = g.bots[0].anatomy.severed.armR && g.bots[0].anatomy.alive
    const phaserLimbSeverCallout = g.hitCallout

    // 3. Solaris Lightsaber (Slot 4, stack 0) works on Vanguard: directional arm cleave, directional decapitation, Q rush, and sniper bolt deflection!
    g.rebuildSquad('mixed')
    g.reset()
    g.setArchetype('vanguard', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 11.8), true)
    g.bots[1].body.setTranslation(new V(0, 0.99, 7.3), true)
    run(5)
    g.key('Digit4')
    g.release()
    run(16)
    const saberWeapon = g.weaponId
    // Aim directly at armR -> severs ONLY armR while soldier stays alive!
    aim(new V(-0.36, 1.26, 11.8))
    g.key('Fire')
    run(1)
    g.release()
    const saberArmSevered = g.bots[0].anatomy.severed.armR
    const saberArmStillAlive = g.bots[0].anatomy.alive
    const saberArmCallout = g.hitCallout
    const saberCombo1 = g.saberCombo

    // Wait for swing cooldown, aim at head -> clean cauterized decapitation!
    run(26)
    g.bots[0].model.root.updateMatrixWorld(true)
    const headPt = new V(0, 0.19, 0.03).applyMatrix4(g.bots[0].model.head.matrixWorld)
    aim(headPt)
    g.key('Fire')
    run(1)
    g.release()
    const saberDecapKill = !g.bots[0].anatomy.alive && !g.bots[0].anatomy.headIntact && g.bots[0].thermalDeath
    const saberDecapCallout = g.hitCallout
    const saberCombo2 = g.saberCombo

    // Saber Q rush cleaves next soldier at 7m
    run(26)
    g.yaw = 0
    g.pitch = 0
    g.look()
    g.key('KeyQ')
    run(18)
    g.release()
    const saberRushKill = !g.bots[1].anatomy.alive

    // Saber Right-Click Guard reflects Marksman sniper bolt along crosshair + Focus refund!
    g.rebuildSquad('marksman')
    g.reset()
    g.setArchetype('vanguard', true)
    g.selectWeapon('saber')
    run(16)
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.3), true)
    g.bots[0].fire = 0.05
    g.focus = 50
    g.toggleHostile(true)
    g.yaw = 0.06
    g.pitch = 0
    g.key('AltFire')
    let saberDeflectedAligned = false
    let saberDeflectedSpeed = 0
    let saberFocusAfterDeflect = 0
    for (let i = 0; i < 200; i++) {
      g.tick()
      const reflected = g.shots.find((s) => s.deflected)
      if (reflected) {
        saberDeflectedSpeed = reflected.vel.length()
        const velDir = reflected.vel.clone().normalize()
        saberDeflectedAligned = velDir.dot(g.forward) > 0.95
        saberFocusAfterDeflect = g.focus
        break
      }
    }
    g.release()
    const saberDeflections = g.saberDeflections
    const saberZeroDamageTaken = g.armor === g.archetype.maxArmor && g.health === 100

    // 4. Clean reset restores exact baseline scene children (+ lazy pooled bolt meshes) and Rapier bodies
    g.toggleHostile(false)
    g.rebuildSquad('mixed')
    g.reset()
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const zeroChildLeak = g.scene.children.length === baseChildren + pooledBolts
    const zeroBodyLeak = countBodies() === baseBodies

    return {
      railWeapon,
      railMagStart,
      railMultiDead,
      railMultiKills,
      railMultiCallout,
      railPlatesShattered,
      railKnockbackSpeed,
      railFocusAfter,
      railCasings,
      railAmmoAfterShot,
      railAmmoReloaded,
      phaserWeapon,
      phaserMagStart,
      phaserPulse1Alive,
      phaserPulse1Plate,
      phaserPulse1Callout,
      phaserCasings,
      phaserPulse2Alive,
      phaserPulse2Plate,
      phaserPulse2Callout,
      phaserPulse3Kill,
      phaserPulse3Callout,
      phaserLimbWoundCallout,
      phaser3PulsesStillIntact,
      phaserLimbSevered,
      phaserLimbSeverCallout,
      saberWeapon,
      saberArmSevered,
      saberArmStillAlive,
      saberArmCallout,
      saberCombo1,
      saberDecapKill,
      saberDecapCallout,
      saberCombo2,
      saberRushKill,
      saberDeflections,
      saberDeflectedAligned,
      saberDeflectedSpeed,
      saberFocusAfterDeflect,
      saberZeroDamageTaken,
      zeroChildLeak,
      zeroBodyLeak,
    }
  })

  expect(results).toMatchObject({
    railWeapon: 'm90',
    railMagStart: 4,
    railMultiDead: true,
    railMultiKills: 2,
    railPlatesShattered: true,
    railCasings: 0,
    railAmmoAfterShot: 3,
    railAmmoReloaded: 4,
    phaserWeapon: 'x4',
    phaserMagStart: 40,
    phaserPulse1Alive: true,
    phaserPulse1Plate: 31,
    phaserCasings: 0,
    phaserPulse2Alive: true,
    phaserPulse2Plate: 0,
    phaserPulse3Kill: true,
    phaser3PulsesStillIntact: true,
    phaserLimbSevered: true,
    saberWeapon: 'saber',
    saberArmSevered: true,
    saberArmStillAlive: true,
    saberCombo1: 1,
    saberDecapKill: true,
    saberCombo2: 2,
    saberRushKill: true,
    saberDeflections: 1,
    saberDeflectedAligned: true,
    saberZeroDamageTaken: true,
    zeroChildLeak: true,
    zeroBodyLeak: true,
  })
  expect(results.railMultiCallout).toContain('RAILGUN MULTI-KILL · x2')
  expect(results.railKnockbackSpeed).toBeGreaterThan(5)
  expect(results.railFocusAfter).toBeGreaterThan(75)
  expect(results.phaserPulse1Callout).toContain('ARMOR MELTING')
  expect(results.phaserPulse2Callout).toContain('PLATE MELTED')
  expect(results.phaserPulse3Callout).toContain('THERMAL')
  expect(results.phaserLimbWoundCallout).toContain('CAUTERIZED')
  expect(results.phaserLimbSeverCallout).toContain('SEARED')
  expect(results.saberArmCallout).toContain('SABER CLEAVE · ARM SEVERED')
  expect(results.saberDecapCallout).toContain('SABER CLEAVE · DECAPITATION')
  expect(results.saberDeflectedSpeed).toBeGreaterThan(34)
  expect(results.saberFocusAfterDeflect).toBeGreaterThan(58)
})

test('realistic soldier locomotion, grounded 2-bone kneeling IK, reloads, suppression, LKP perception, navgrid pathing, and fireteam tactics', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function countBodies() {
      let n = 0
      g.world.forEachRigidBody(() => n++)
      return n
    }

    const baseChildren = g.scene.children.length
    const baseBodies = countBodies()

    // 1. Grounded 2-bone analytical leg IK when kneeling in cover: root stays grounded, pelvis drops, boots never sink underground!
    g.rebuildSquad('rifleman')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(5.2, 0.99, 4.3), true)
    g.bots[0].ai.needsCover = true
    g.bots[0].fire = 4
    run(4)
    g.toggleHostile(true)
    let kneelSnapshot = {
      reached: false,
      rootY: 0,
      pelvisY: 1,
      kneeR: 0,
      kneeL: 0,
      bootRY: -9,
      bootLY: -9,
    }
    for (let i = 0; i < 240; i++) {
      g.tick()
      const b = g.bots[0]
      if (b.ai.state === 'inCover' && b.loc.crouch > 0.72) {
        b.model.root.updateMatrixWorld(true)
        const bootR = new V(0, -0.464, 0).applyMatrix4(b.model.shins[0].matrixWorld)
        const bootL = new V(0, -0.464, 0).applyMatrix4(b.model.shins[1].matrixWorld)
        kneelSnapshot = {
          reached: true,
          rootY: b.model.root.position.y,
          pelvisY: b.model.pelvis.position.y,
          kneeR: b.model.shins[0].rotation.x,
          kneeL: b.model.shins[1].rotation.x,
          bootRY: bootR.y,
          bootLY: bootL.y,
        }
        break
      }
    }

    // 2. Decoupled lower/upper yaw, distance-driven stride phase, footstep emission & elbow articulation while flanking/sprinting
    g.rebuildSquad('recon')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.5), true)
    run(4)
    const startStride = g.bots[0].loc.stridePhase
    g.toggleHostile(true)
    let maxYawSplit = 0
    let footstepsHeard = 0
    let maxSprintBlend = 0
    let elbowAnimated = false
    for (let i = 0; i < 120; i++) {
      g.tick()
      const loc = g.bots[0].loc
      const rawDiff = Math.atan2(Math.sin(loc.legYaw - loc.aimYaw), Math.cos(loc.legYaw - loc.aimYaw))
      maxYawSplit = Math.max(maxYawSplit, Math.abs(rawDiff))
      if (loc.footstep) footstepsHeard++
      maxSprintBlend = Math.max(maxSprintBlend, loc.sprintBlend)
      if (Math.abs(g.bots[0].model.forearms[0].rotation.x) > 0.05) elbowAnimated = true
    }
    const strideDelta = g.bots[0].loc.stridePhase - startStride

    // 3. Tactical magazine depletion -> reload state + kneeling reload pose -> magazine refilled!
    g.rebuildSquad('rifleman')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.5), true)
    g.bots[0].ai.ammo = 1
    g.bots[0].fire = 0.05
    run(4)
    g.toggleHostile(true)
    let sawReloadState = false
    let maxReloadBlend = 0
    let reloadCrouch = 0
    let refilledAfterReload = false
    for (let i = 0; i < 200; i++) {
      g.tick()
      const b = g.bots[0]
      if (b.ai.state === 'reload') {
        sawReloadState = true
        maxReloadBlend = Math.max(maxReloadBlend, b.loc.reloadBlend)
        reloadCrouch = Math.max(reloadCrouch, b.loc.crouch)
      } else if (sawReloadState && b.ai.ammo === b.spec.magSize) {
        refilledAfterReload = true
        break
      }
    }

    // 4. Readable grenade overhand wind-up choreography BEFORE release + nearby soldier grenade evasion reflex!
    g.rebuildSquad('grenadier')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.5), true)
    g.bots[0].ai.grenadeCooldown = 0.05
    g.bots[0].fire = 5
    run(4)
    g.toggleHostile(true)
    let sawWindup = false
    let minThrowArmX = 0
    let sawFollowThrough = false
    for (let i = 0; i < 60; i++) {
      g.tick()
      const b = g.bots[0]
      if (b.ai.grenadeWindup > 0) {
        sawWindup = true
        minThrowArmX = Math.min(minThrowArmX, b.model.arms[1].rotation.x)
      }
      if (b.ai.grenadeFollow > 0 && g.grenades.length > 0) {
        sawFollowThrough = true
        break
      }
    }

    // Place a grounded live grenade near bots[1] -> triggers evade sprint!
    g.grenades[0].pos.set(0, 0.3, 9.0)
    g.grenades[0].vel.set(0, 0, 0)
    g.bots[1].body.setTranslation(new V(1.4, 0.99, 9.0), true)
    let sawEvade = false
    for (let i = 0; i < 25; i++) {
      g.tick()
      if (g.bots[1].ai.state === 'evade') {
        sawEvade = true
        break
      }
    }

    // 5. Near-miss suppression flinch breaks Marksman laser telegraph without landing a direct hit!
    g.rebuildSquad('marksman')
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 4.3), true)
    g.bots[0].fire = 0.05
    run(4)
    g.toggleHostile(true)
    let suppressedBeforeBreak = 0
    let flinchDuckPeak = 0
    let nearMissBrokeLock = false
    let marksmanStillUnhurt = false
    for (let i = 0; i < 60; i++) {
      g.tick()
      if (g.bots[0].ai.state === 'telegraph' && g.bots[0].ai.laserTime > 0.3) {
        // Fire 3 VX-07 rounds 0.65m past their left shoulder (near miss, zero direct hit!)
        for (let s = 0; s < 3; s++) {
          aim(new V(0.65, 1.4, 4.3))
          g.key('Fire')
          run(1)
          g.release()
          run(7)
          flinchDuckPeak = Math.max(flinchDuckPeak, g.bots[0].ai.flinchDuck)
        }
        suppressedBeforeBreak = g.bots[0].ai.suppression
        nearMissBrokeLock = g.bots[0].ai.laserTime === 0 && g.bots[0].ai.needsCover
        marksmanStillUnhurt = g.bots[0].anatomy.alive && g.bots[0].anatomy.clotCount === 0
        break
      }
    }

    // 6. Perception & LKP: when player hides behind Bunker 01 out of squad LOS, lkpAge rises & overwatch enters suppress!
    g.rebuildSquad('rifleman')
    g.toggleHostile(false)
    g.player.setTranslation(new V(-10.5, 0.93, 3.2), true) // South of Bunker 01
    // Put all bots north of Bunker 01 (-10.5, -2.7, halfW=5.3, halfD=3.6 -> z in [-6.3, 0.9]) so bunker blocks squad LOS!
    for (let i = 0; i < g.bots.length; i++) {
      g.bots[i].body.setTranslation(new V(-12.5 + i * 1.4, 0.99, -8.5), true)
      g.bots[i].fire = 3
    }
    run(4)
    g.toggleHostile(true)
    for (const b of g.bots) {
      b.ai.lkp.set(-4.5, 1.3, 0.5)
      b.ai.lkpAge = 0.4
    }
    let sawSuppressOrder = false
    for (let i = 0; i < 45; i++) {
      g.tick()
      if (g.bots.some((b) => b.ai.state === 'suppress')) sawSuppressOrder = true
    }
    const lkpAged = g.bots[0].ai.lkpAge > 0.7

    // 7. Tactical NavGrid pathfinding routes cleanly AROUND shipping container & UP stairs to elevated platform + squad separation!
    const containerPath = g.nav.findPath(new V(11.4, 0.99, 4.0), new V(11.4, 0.99, -2.2))
    const pathAvoidsContainer =
      containerPath.length >= 2 &&
      containerPath.every((p) => !(Math.abs(p.x - 11.4) < 3.4 && Math.abs(p.z - 0.95) < 1.4))
    // Start south-west of platform behind container -> must route around container & climb stairs to y = 2.99!
    const stairPath = g.nav.findPath(new V(12.5, 0.99, 6.2), new V(16.8, 2.99, -3.0))
    const pathClimbsPlatform = stairPath.length >= 2 && stairPath[stairPath.length - 1].y > 2.5

    // Inter-soldier personal-space separation spreads shoulder-to-shoulder teammates apart
    g.rebuildSquad('rifleman')
    g.toggleHostile(false)
    g.player.setTranslation(new V(0, 0.93, 14.3), true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.0), true)
    g.bots[1].body.setTranslation(new V(0.84, 0.99, 6.0), true)
    run(4)
    g.toggleHostile(true)
    g.bots[0].fire = 5
    g.bots[1].fire = 5
    run(55)
    const p0 = g.bots[0].body.translation()
    const p1 = g.bots[1].body.translation()
    const squadSpreadDist = Math.hypot(p0.x - p1.x, p0.z - p1.z)

    // 8. Fireteam coordination (overwatch/push + flank) & casualty reaction when buddy drops nearby!
    g.rebuildSquad('mixed')
    g.reset()
    g.bots[0].body.setTranslation(new V(-1.5, 0.99, 6.3), true)
    g.bots[1].body.setTranslation(new V(1.5, 0.99, 6.3), true)
    run(4)
    g.toggleHostile(true)
    run(10)
    const orders = g.bots.map((b) => b.ai.squadOrder)
    const hasOverwatchOrPush = orders.some((o) => o === 'overwatch' || o === 'push')
    const hasFlankOrder = orders.some((o) => o === 'flank')

    // Drop bots[0] with K-50 headshot -> nearby bots[1] reacts with casualtyGlanceTimer & needsCover!
    g.select(1)
    run(16)
    g.bots[0].model.root.updateMatrixWorld(true)
    const headPt = new V(0, 0.19, 0.03).applyMatrix4(g.bots[0].model.head.matrixWorld)
    aim(headPt)
    g.key('Fire')
    run(1)
    g.release()
    const buddyReacted =
      !g.bots[0].anatomy.alive && g.bots[1].ai.casualtyGlanceTimer > 0 && g.bots[1].ai.needsCover

    // 9. Zero scene-child and zero Rapier rigid-body leaks after all new effects & AI states
    g.toggleHostile(false)
    g.rebuildSquad('mixed')
    g.reset()
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const zeroChildLeak = g.scene.children.length === baseChildren + pooledBolts
    const zeroBodyLeak = countBodies() === baseBodies

    return {
      kneelSnapshot,
      strideDelta,
      maxYawSplit,
      footstepsHeard,
      maxSprintBlend,
      elbowAnimated,
      sawReloadState,
      maxReloadBlend,
      reloadCrouch,
      refilledAfterReload,
      sawWindup,
      minThrowArmX,
      sawFollowThrough,
      sawEvade,
      suppressedBeforeBreak,
      flinchDuckPeak,
      nearMissBrokeLock,
      marksmanStillUnhurt,
      sawSuppressOrder,
      lkpAged,
      pathAvoidsContainer,
      pathClimbsPlatform,
      squadSpreadDist,
      hasOverwatchOrPush,
      hasFlankOrder,
      buddyReacted,
      zeroChildLeak,
      zeroBodyLeak,
    }
  })

  expect(results).toMatchObject({
    kneelSnapshot: { reached: true },
    elbowAnimated: true,
    sawReloadState: true,
    refilledAfterReload: true,
    sawWindup: true,
    sawFollowThrough: true,
    sawEvade: true,
    nearMissBrokeLock: true,
    marksmanStillUnhurt: true,
    sawSuppressOrder: true,
    lkpAged: true,
    pathAvoidsContainer: true,
    pathClimbsPlatform: true,
    hasOverwatchOrPush: true,
    hasFlankOrder: true,
    buddyReacted: true,
    zeroChildLeak: true,
    zeroBodyLeak: true,
  })
  expect(results.kneelSnapshot.rootY).toBeGreaterThan(-0.08)
  expect(results.kneelSnapshot.pelvisY).toBeLessThan(0.72)
  expect(results.kneelSnapshot.kneeR).toBeGreaterThan(0.8)
  expect(results.kneelSnapshot.kneeL).toBeGreaterThan(0.8)
  expect(results.kneelSnapshot.bootRY).toBeGreaterThan(-0.06)
  expect(results.kneelSnapshot.bootLY).toBeGreaterThan(-0.06)
  expect(results.strideDelta).toBeGreaterThan(3)
  expect(results.maxYawSplit).toBeGreaterThan(0.25)
  expect(results.footstepsHeard).toBeGreaterThanOrEqual(2)
  expect(results.maxSprintBlend).toBeGreaterThan(0.3)
  expect(results.maxReloadBlend).toBeGreaterThan(0.3)
  expect(results.reloadCrouch).toBeGreaterThan(0.3)
  expect(results.minThrowArmX).toBeLessThan(-1.2)
  expect(results.suppressedBeforeBreak).toBeGreaterThan(0.5)
  expect(results.flinchDuckPeak).toBeGreaterThan(0.25)
  expect(results.squadSpreadDist).toBeGreaterThan(1.0)
})

test('modern realism overhaul: PBR normal/roughness maps, pooled smoke & decals, near-miss suppression, landing spring, pump cycle, and spatial audio safety', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const artUrl = '/src/art.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const { surface }: typeof import('../src/art') = await import(artUrl)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }

    // 1. Procedural PBR surface() produces valid albedo + normalMap + roughnessMap across all surface styles
    const styles = ['sand', 'stone', 'slab', 'paint', 'metal'] as const
    let allHaveNormalAndRoughness = true
    for (const st of styles) {
      const m = surface(0xffffff, st, 1, 1)
      if (!m.map || !m.normalMap || !m.roughnessMap || !m.isMeshStandardMaterial) {
        allHaveNormalAndRoughness = false
      }
      m.map?.dispose()
      m.normalMap?.dispose()
      m.roughnessMap?.dispose()
      m.dispose()
    }

    // 2. Pooled volumetric smoke, persistent bullet impact decals & dynamic flash lights add ZERO scene children!
    g.reset()
    const baseChildren = g.scene.children.length
    for (let i = 0; i < 40; i++) {
      g.fx.envImpact(
        new V(i * 0.1, 1, 0),
        new V(0, 0, 1),
        i % 3 === 0 ? 'metal' : i % 3 === 1 ? 'concrete' : 'sand',
        1.2,
      )
    }
    g.fx.grenadeExplode(new V(0, 0.5, 4))
    const childrenAfterHeavyVfx = g.scene.children.length
    run(20)
    g.fx.clear()
    const childrenAfterClear = g.scene.children.length

    // 3. Tactical sprint state, jump/landing spring compression, and SG-12 pump-action animation timer
    g.reset()
    g.key('ShiftLeft')
    g.key('KeyW')
    run(12)
    const sprintActive = g.sprinting
    g.release()
    run(6)

    g.key('Space')
    run(5)
    g.release()
    let peakLandingDip = 0
    for (let i = 0; i < 90; i++) {
      g.tick()
      if (g.landingDip > peakLandingDip) peakLandingDip = g.landingDip
    }
    const landingDipSettled = g.landingDip

    g.selectWeapon('sg12') // SG-12 Shotgun
    run(16)
    g.key('Fire')
    run(1)
    g.release()
    const pumpActiveAfterShot = g.pumpTimer > 0.25
    run(40)
    const pumpFinished = g.pumpTimer === 0

    // 4. Hostile near-miss bullet triggers supersonic whiz & player suppression vignette that decays smoothly
    g.reset()
    const bulletObj = g.fx.bolt(new V(1.1, 1.68, 10.5), true)
    g.shots.push({
      obj: bulletObj,
      vel: new V(0, 0, 26),
      owner: g.bots[0].body,
      sourcePos: new V(1.1, 1.68, 8),
      life: 2,
      damage: 12,
    })
    let peakSuppression = 0
    for (let i = 0; i < 30; i++) {
      g.tick()
      if (g.suppression > peakSuppression) peakSuppression = g.suppression
    }
    run(90)
    const suppressionDecayed = g.suppression < peakSuppression * 0.4

    // 5. Spatial & procedural AudioFX API safely executes without throw in headless environment
    g.fx.audio.setListener(new V(0, 1.6, 14), new V(1, 0, 0))
    g.fx.audio.gunshot('vx07')
    g.fx.audio.gunshot('k50')
    g.fx.audio.gunshot('sg12')
    g.fx.audio.gunshot('m90')
    g.fx.audio.gunshot('x4')
    g.fx.audio.soldierShot('marksman', new V(-5, 1.5, 2))
    g.fx.audio.bulletWhiz(new V(0.8, 1.6, 13.5), 0.8)
    g.fx.audio.impact('metal', new V(4, 1, 2), 1.1)
    g.fx.audio.impact('concrete', new V(-3, 1, 2), 1.0)
    g.fx.audio.footstep('concrete', true, false)
    g.fx.audio.reloadStage('magOut')
    g.fx.audio.reloadStage('magIn')
    g.fx.audio.reloadStage('boltRack')
    g.fx.audio.casingClink('heavy', new V(0.4, 0.02, 14))
    g.fx.audio.explosion(new V(0, 0.5, 6))
    g.fx.audio.updateContinuous(0.016, {
      active: true,
      time: 1.5,
      bulletTimeBlend: 0.7,
      saberActive: true,
      saberMotion: 0.5,
      saberGuard: false,
    })

    return {
      allHaveNormalAndRoughness,
      zeroExtraChildren: childrenAfterHeavyVfx === baseChildren && childrenAfterClear === baseChildren,
      sprintActive,
      peakLandingDip,
      landingDipSettled,
      pumpActiveAfterShot,
      pumpFinished,
      peakSuppression,
      suppressionDecayed,
    }
  })

  expect(results).toMatchObject({
    allHaveNormalAndRoughness: true,
    zeroExtraChildren: true,
    sprintActive: true,
    pumpActiveAfterShot: true,
    pumpFinished: true,
    suppressionDecayed: true,
  })
  expect(results.peakLandingDip).toBeGreaterThan(0.06)
  expect(results.landingDipSettled).toBeLessThan(0.02)
  expect(results.peakSuppression).toBeGreaterThan(0.35)
})

test('weapon-specific body destruction profiles: non-dismembering guns, CQB vs distant buckshot, thermal/arc/blunt trauma, and post-mortem fidelity', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const anatomyUrl = '/src/anatomy.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const { raycastAnatomy }: typeof import('../src/anatomy') = await import(anatomyUrl)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function shoot(target: InstanceType<typeof V>, waitTicks = 10) {
      aim(target)
      g.key('Fire')
      run(1)
      g.release()
      run(waitTicks)
    }
    function moveToSeeZone(bot: (typeof g.bots)[0], targetPt: InstanceType<typeof V>, wantZone: string) {
      bot.model.root.updateMatrixWorld(true)
      for (const dist of [1.5, 2.2, 0.95]) {
        for (let k = 0; k < 16; k++) {
          const ang = (k / 16) * Math.PI * 2
          g.player.setTranslation(
            new V(targetPt.x + Math.cos(ang) * dist, 0.93, targetPt.z + Math.sin(ang) * dist),
            true,
          )
          g.look()
          aim(targetPt)
          const d = targetPt.clone().sub(g.eye).normalize()
          const h = raycastAnatomy(
            g.eye,
            d,
            20,
            bot.model,
            bot.anatomy,
            g.effectiveVitalGrace(),
            g.effectiveHeadGrace(),
            g.currentFirearm().penetratesLimb,
            true,
          )
          if (h?.zone === wantZone && !g.ray(g.eye, d, h.distance)) return true
        }
      }
      return false
    }

    // 1. VX-07 (5.56mm) NEVER blows limbs/heads off or ruptures chests — even on Juggernaut with max gore slider (2.0)!
    g.rebuildSquad('recon')
    g.reset()
    g.setArchetype('juggernaut', true)
    g.settings.gore = 2.0
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(0) // VX-07
    run(16)
    for (let i = 0; i < 5; i++) shoot(new V(-0.36, 1.26, 6.3), 8)
    const vxArmFracturedNotSevered =
      g.bots[0].anatomy.alive &&
      !g.bots[0].anatomy.severed.armR &&
      g.bots[0].anatomy.limbs.armR === 10 &&
      g.dismemberments === 0 &&
      g.hitCallout.includes('FRACTURED')

    const headChildrenBefore = g.bots[0].model.head.children.length
    shoot(new V(0, 1.78, 6.3), 10)
    const vxHeadshotIntactWithWound =
      !g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.headIntact &&
      g.bots[0].ragdoll?.bones.size === 11 &&
      g.bots[0].model.head.children.length === headChildrenBefore + 1

    // Post-mortem VX-07 shots to corpse arm & head jolt ragdoll without severing arm or popping head!
    run(90)
    g.bots[0].model.root.updateMatrixWorld(true)
    const corpseArmPt = new V(0, -0.22, 0).applyMatrix4(g.bots[0].model.arms[0].matrixWorld)
    moveToSeeZone(g.bots[0], corpseArmPt, 'armR')
    for (let i = 0; i < 3; i++) shoot(corpseArmPt, 8)
    const vxCorpseArmStillIntact = !g.bots[0].anatomy.severed.armR
    const corpseHeadPt = new V(0, 0.19, 0.03).applyMatrix4(g.bots[0].model.head.matrixWorld)
    moveToSeeZone(g.bots[0], corpseHeadPt, 'head')
    shoot(corpseHeadPt, 8)
    const vxCorpseHeadStillIntact = g.bots[0].anatomy.headIntact

    // VX-07 heart-core kill leaves chest intact with entry wound (no openChest ribcage!)
    g.reset()
    g.setArchetype('vanguard', true)
    g.settings.gore = 1.3
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(0)
    run(16)
    const bodyChildrenBefore = g.bots[0].model.body.children.length
    shoot(new V(0, 1.37, 6.3), 10)
    const vxHeartKillIntactChest =
      !g.bots[0].anatomy.alive &&
      !g.bots[0].anatomy.chestRuptured &&
      !g.bots[0].model.openChest.visible &&
      g.bots[0].model.body.children.length === bodyChildrenBefore + 1

    // 2. SG-12 (12-Gauge Shotgun): devastating CQB dismemberment/head-pop/chest-rupture vs. intact wounds/kills at long range!
    // 2a. CQB (4.5m): arm shreds off in 1-2 blasts, head pops, center-mass ruptures chest!
    g.rebuildSquad('recon')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 9.8), true)
    run(5)
    g.selectWeapon('sg12') // SG-12
    run(16)
    shoot(new V(-0.36, 1.26, 9.8), 42)
    if (!g.bots[0].anatomy.severed.armR) shoot(new V(-0.36, 1.26, 9.8), 42)
    const sgCqbArmSevered = g.bots[0].anatomy.severed.armR && g.bots[0].anatomy.alive
    g.bots[0].model.root.updateMatrixWorld(true)
    const cqbHeadPt = new V(0, 0.19, 0.03).applyMatrix4(g.bots[0].model.head.matrixWorld)
    shoot(cqbHeadPt, 10)
    const sgCqbHeadPopped = !g.bots[0].anatomy.alive && !g.bots[0].anatomy.headIntact

    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 9.8), true)
    run(5)
    g.selectWeapon('sg12')
    run(16)
    shoot(new V(0, 1.37, 9.8), 10)
    const sgCqbChestRuptured = !g.bots[0].anatomy.alive && g.bots[0].anatomy.chestRuptured

    // 2b. Long range (16m): 1 stray center pellet on unhelmeted Recon kills cleanly with head INTACT,
    // while on helmeted Rifleman (NIJ IIIA FAST helmet) it is deflected and chips helmet health!
    g.rebuildSquad('recon')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, -1.7), true)
    run(5)
    g.selectWeapon('sg12')
    run(16)
    shoot(new V(0, 1.78, -1.7), 10)
    const sgFarHeadshotIntact = !g.bots[0].anatomy.alive && g.bots[0].anatomy.headIntact

    g.rebuildSquad('rifleman')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, -1.7), true)
    run(5)
    g.selectWeapon('sg12')
    run(16)
    shoot(new V(0, 1.78, -1.7), 10)
    const sgFarRiflemanHelmetDeflected =
      g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.helmetHp < g.bots[0].anatomy.helmetMax &&
      (g.lastHit?.helmetDeflected ?? false)

    // 2c. Long range (15m): repeated arm blasts wound & clot WITHOUT severing the arm (and stray chest pellets are stopped by vest)!
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, -0.7), true)
    run(5)
    g.selectWeapon('sg12')
    run(16)
    for (let i = 0; i < 3; i++) {
      g.bots[0].model.root.updateMatrixWorld(true)
      const armWorld = new V(0, -0.22, 0.06).applyMatrix4(g.bots[0].model.arms[0].matrixWorld)
      shoot(armWorld, 42)
    }
    const sgFarArmNotSevered =
      g.bots[0].anatomy.alive && !g.bots[0].anatomy.severed.armR && g.bots[0].anatomy.limbs.armR < 100

    // 2d. Long range (16m): single stray buckshot pellet deflects off Heavy Breacher's helmet instead of popping it!
    g.rebuildSquad('heavy')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, -1.7), true)
    run(5)
    g.selectWeapon('sg12')
    run(16)
    shoot(new V(0, 1.78, -1.7), 10)
    const sgFarHeavyHelmetDeflected = g.bots[0].anatomy.alive && (g.lastHit?.helmetDeflected ?? false)

    // 3. X-4 Phaser: thermal headshot leaves charred INTACT head (11-bone ragdoll, no head-pop)!
    g.rebuildSquad('recon')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.selectWeapon('x4') // X-4 Phaser
    run(16)
    shoot(new V(0, 1.78, 6.3), 10)
    const phaserHeadshotIntact =
      !g.bots[0].anatomy.alive &&
      g.bots[0].thermalDeath &&
      g.bots[0].anatomy.headIntact &&
      g.bots[0].ragdoll?.bones.size === 11

    // 4. Arc Conduit (Bio-Arc Bolt + Arc Nova): kills & convulses cleanly with ZERO dismemberment / head-pop / chest-rupture!
    g.rebuildSquad('recon')
    g.reset()
    g.setArchetype('arc', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 10.3), true)
    g.bots[1].body.setTranslation(new V(1.6, 0.99, 10.3), true)
    run(5)
    g.selectWeapon('arc') // Arc Conduit
    run(16)
    g.key('AltFire') // Arc Nova 6m electric wave
    run(3)
    g.release()
    const arcNovaNoDismember =
      g.dismemberments === 0 &&
      g.bots[0].anatomy.electrified > 0 &&
      !g.bots[0].anatomy.severed.armR &&
      !g.bots[0].anatomy.severed.legR

    run(55)
    aim(new V(0, 1.78, 10.3))
    g.key('Fire') // Bio-Arc Bolt direct headshot
    run(1)
    g.release()
    run(18)
    const arcBoltCleanKill =
      !g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.headIntact &&
      !g.bots[0].anatomy.chestRuptured &&
      g.dismemberments === 0

    // 5. Titan Shock Fist (blunt ram & Seismic Slam): kills/staggers with ZERO limb dismemberment or head-pop!
    g.rebuildSquad('recon')
    g.reset()
    g.setArchetype('juggernaut', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 11.8), true) // Close (2.5m -> lethal punch)
    g.bots[1].body.setTranslation(new V(0, 0.99, 9.0), true) // Outer slam wave (5.3m -> non-lethal stagger)
    run(5)
    g.selectWeapon('breacher') // Titan Shock Fist
    run(16)
    g.key('AltFire') // Seismic Slam
    run(3)
    g.release()
    const breacherNoDismember =
      !g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.headIntact &&
      !g.bots[0].anatomy.chestRuptured &&
      g.bots[1].anatomy.alive &&
      g.bots[1].anatomy.stagger > 0 &&
      g.dismemberments === 0

    // 6. Solaris Lightsaber chest cleave kills cleanly with thermal scorch wound (no bloody red openChest!)
    g.rebuildSquad('recon')
    g.reset()
    g.setArchetype('vanguard', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 11.8), true)
    run(5)
    g.selectWeapon('saber') // Solaris Lightsaber
    run(16)
    shoot(new V(0, 1.37, 11.8), 10)
    const saberHeartCleanThermal =
      !g.bots[0].anatomy.alive &&
      g.bots[0].thermalDeath &&
      !g.bots[0].anatomy.chestRuptured &&
      !g.bots[0].model.openChest.visible

    return {
      vxArmFracturedNotSevered,
      vxHeadshotIntactWithWound,
      vxCorpseArmStillIntact,
      vxCorpseHeadStillIntact,
      vxHeartKillIntactChest,
      sgCqbArmSevered,
      sgCqbHeadPopped,
      sgCqbChestRuptured,
      sgFarHeadshotIntact,
      sgFarRiflemanHelmetDeflected,
      sgFarArmNotSevered,
      sgFarHeavyHelmetDeflected,
      phaserHeadshotIntact,
      arcNovaNoDismember,
      arcBoltCleanKill,
      breacherNoDismember,
      saberHeartCleanThermal,
    }
  })

  expect(results).toEqual({
    vxArmFracturedNotSevered: true,
    vxHeadshotIntactWithWound: true,
    vxCorpseArmStillIntact: true,
    vxCorpseHeadStillIntact: true,
    vxHeartKillIntactChest: true,
    sgCqbArmSevered: true,
    sgCqbHeadPopped: true,
    sgCqbChestRuptured: true,
    sgFarHeadshotIntact: true,
    sgFarRiflemanHelmetDeflected: true,
    sgFarArmNotSevered: true,
    sgFarHeavyHelmetDeflected: true,
    phaserHeadshotIntact: true,
    arcNovaNoDismember: true,
    arcBoltCleanKill: true,
    breacherNoDismember: true,
    saberHeartCleanThermal: true,
  })
})

test('realistic physical-modeling DSP audio: firearms, weapon-specific reloads, 3D stereo spatialization, and full SFX catalog', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const audioUrl = '/src/audio.ts'
    const artUrl = '/src/art.ts'
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)
    const { V }: typeof import('../src/art') = await import(artUrl)
    const SR = 44100

    async function measure(durSec: number, fn: (a: InstanceType<typeof AudioFX>) => void) {
      const ctx = new OfflineAudioContext(2, Math.ceil(SR * durSec), SR)
      const a = new AudioFX()
      a.volume = 0.85
      a.start(ctx)
      a.setListener(new V(0, 1.6, 14), new V(1, 0, 0))
      fn(a)
      const buf = await ctx.startRendering()
      const L = buf.getChannelData(0)
      const R = buf.getChannelData(1)
      let peak = 0
      let clipped = 0
      let nonFinite = 0
      let sumL = 0
      let sumR = 0
      let sumMid = 0
      let sumSide = 0
      let sumLate = 0
      const lateStart = Math.floor(SR * 0.18)
      for (let i = 0; i < L.length; i++) {
        const l = L[i]
        const r = R[i]
        if (!Number.isFinite(l) || !Number.isFinite(r)) {
          nonFinite++
          continue
        }
        const m = Math.max(Math.abs(l), Math.abs(r))
        if (m > peak) peak = m
        if (m >= 0.995) clipped++
        sumL += l * l
        sumR += r * r
        const mid = 0.5 * (l + r)
        const side = 0.5 * (l - r)
        sumMid += mid * mid
        sumSide += side * side
        if (i >= lateStart) sumLate += 0.5 * (l * l + r * r)
      }
      return {
        peak,
        clipped,
        nonFinite,
        rmsL: Math.sqrt(sumL / L.length),
        rmsR: Math.sqrt(sumR / R.length),
        rms: Math.sqrt((sumL + sumR) / (2 * L.length)),
        stereoWidth: Math.sqrt(sumSide / Math.max(1e-12, sumMid + sumSide)),
        lateRms: Math.sqrt(sumLate / Math.max(1, L.length - lateStart)),
      }
    }

    // 1. All 7 player firearms render rich, non-clipping, acoustically distinct output
    const vx = await measure(0.8, (a) => a.gunshot('vx07', { ammoLeft: 20, magSize: 40 }))
    const vxAp = await measure(0.8, (a) => a.gunshot('vx07', { ammoLeft: 20, magSize: 30, mode: 'ap' }))
    const k50 = await measure(1.2, (a) => a.gunshot('k50'))
    const sr01 = await measure(0.8, (a) => a.gunshot('sr01', { ammoLeft: 14, magSize: 28 }))
    const sg12 = await measure(0.9, (a) => a.gunshot('sg12'))
    const m90 = await measure(1.2, (a) => a.gunshot('m90'))
    const x4 = await measure(0.6, (a) => a.gunshot('x4'))
    const p42 = await measure(0.7, (a) => a.gunshot('p42', { ammoLeft: 20, magSize: 60 }))

    const allWeaponsCleanAndAudible = [vx, vxAp, k50, sr01, sg12, m90, x4, p42].every(
      (m) => m.clipped === 0 && m.peak > 0.15 && m.peak < 0.995 && m.rms > 0.01,
    )
    const playerGunsTrueStereo = [vx, vxAp, k50, sr01, sg12, m90, p42].every((m) => m.stereoWidth > 0.22)
    const k50HeavierThanVx07 = k50.lateRms > vx.lateRms * 1.35
    const sg12HasPumpEnergy = sg12.lateRms > 0.015
    const glassImpact = await measure(0.55, (a) => a.impact('glass', new V(0, 1.6, 9), 1.0))
    const glassImpactClean =
      glassImpact.nonFinite === 0 &&
      glassImpact.clipped === 0 &&
      glassImpact.peak > 0.08 &&
      glassImpact.rms > 0.008

    // 2. Weapon-specific reloads across all 7 weapons render non-silent & distinct
    const reloadMetrics = await Promise.all(
      (['vx07', 'k50', 'sr01', 'sg12', 'm90', 'x4', 'p42'] as const).map((w) =>
        measure(1.5, (a) => {
          a.timeOffset = 0.02
          a.reloadStage('magOut', undefined, w)
          a.timeOffset = 0.45
          a.reloadStage('magIn', undefined, w)
          a.timeOffset = 0.9
          a.reloadStage('boltRack', undefined, w)
        }),
      ),
    )
    const allReloadsClean = reloadMetrics.every((m) => m.clipped === 0 && m.peak > 0.06 && m.rms > 0.004)
    const reloadsDistinct = new Set(reloadMetrics.map((m) => m.rms.toFixed(4))).size >= 5

    // 3. 3D spatial stereo panning, distance attenuation & enemy class differentiation
    const shotLeft = await measure(0.6, (a) => a.soldierShot('rifleman', new V(-6, 1.5, 10)))
    const shotRight = await measure(0.6, (a) => a.soldierShot('rifleman', new V(6, 1.5, 10)))
    const shotNear = await measure(0.7, (a) => a.soldierShot('marksman', new V(0, 1.5, 10)))
    const shotFar = await measure(0.7, (a) => a.soldierShot('marksman', new V(0, 1.5, -14)))
    const shotRecon = await measure(0.7, (a) => a.soldierShot('recon', new V(0, 1.5, 8)))
    const shotDmr = await measure(0.7, (a) => a.soldierShot('marksman', new V(0, 1.5, 8)))

    const stereoPansLeft = shotLeft.rmsL > shotLeft.rmsR * 1.35
    const stereoPansRight = shotRight.rmsR > shotRight.rmsL * 1.35
    const distanceAttenuates = shotNear.rms > shotFar.rms * 1.4
    const suppressedQuieterThanDmr = shotRecon.rms < shotDmr.rms * 0.55

    // 4. Full end-to-end SFX catalog renders with zero clipping and audible output
    const catalog = await measure(8.8, (a) => {
      let t = 0.02
      const step = (fn: () => void, dt = 0.14) => {
        a.timeOffset = t
        fn()
        t += dt
      }
      step(() => a.dryFire('vx07'))
      step(() => a.dryFire('sr01'))
      step(() => a.dryFire('p42'))
      step(() => a.weaponDraw('vx07'))
      step(() => a.weaponDraw('k50'))
      step(() => a.weaponDraw('sr01'))
      step(() => a.weaponDraw('sg12'))
      step(() => a.weaponDraw('p42'))
      step(() => a.weaponDraw('katana'))
      step(() => a.weaponDraw('breacher'))
      step(() => a.weaponDraw('arc'))
      step(() => a.adsToggle(true))
      step(() => a.adsToggle(false))
      step(() => a.impact('metal', new V(-3, 1.5, 9), 1.1))
      step(() => a.impact('concrete', new V(3, 1.5, 9), 1.0))
      step(() => a.impact('sand', new V(0, 0.2, 9), 1.0))
      step(() => a.impact('glass', new V(1, 1.8, 9), 1.0))
      step(() => a.impact('armor', new V(0, 1.4, 9), 1.0))
      step(() => a.impact('armorBreak', new V(0, 1.4, 9), 1.25))
      step(() => a.impact('flesh', new V(0, 1.3, 9), 1.0))
      step(() => a.headshot(new V(0, 1.6, 9), true))
      step(() => a.vitalKill(new V(0, 1.3, 9), true))
      step(() => a.smartKill(new V(0, 1.3, 9), true))
      step(() => a.dismember(new V(0, 1.2, 9)))
      step(() => a.impact('thermal', new V(0, 1.3, 9), 1.1))
      step(() => a.bulletWhiz(new V(0.7, 1.6, 13.7), 0.9))
      step(() => a.casingClink('rifle', new V(0.4, 0.02, 14), 'concrete'))
      step(() => a.casingClink('pistol', new V(0.4, 0.02, 14), 'concrete'))
      step(() => a.casingClink('heavy', new V(0.4, 0.02, 14), 'sand'))
      step(() => a.casingClink('shotgun', new V(0.4, 0.02, 14), 'concrete'))
      step(() => a.footstep('concrete', false, false))
      step(() => a.footstep('sand', true, true))
      step(() => a.footstep('metal', true, false))
      step(() => a.jump('concrete', false))
      step(() => a.land('concrete', 0.85, true))
      step(() => a.dash('reaper'))
      step(() => a.propFoley('grab', new V(0, 1, 12)))
      step(() => a.propFoley('throw'))
      step(() => a.equipmentDrop('helmet', new V(0, 1, 10)))
      step(() => a.grenadePin(new V(2, 1.5, 9)))
      step(() => a.grenadeBounce(4.5, new V(1, 0.1, 10), 'concrete'))
      step(() => a.grenadeBeep(true, new V(1, 0.1, 10)))
      step(() => a.explosion(new V(1, 0.2, 9)), 0.3)
      step(() => a.bodyThud(5, new V(-1, 0.3, 10), 'sand'))
      step(() => a.bodyImpact('metal', 'heavy', 1.1, true, new V(4, 1.2, 8)))
      step(() => a.bodyImpact('concrete', 'head', 0.8, false, new V(-2, 0.4, 9)))
      step(() => a.bodyImpact('sand', 'limb', 0.65, false, new V(1, 0.2, 10)))
      step(() => a.playerHurt(true, false, new V(0, 1.5, 9)))
      step(() => a.saberIgnite())
      step(() => a.saberGuard(true))
      step(() => a.saberSwing(0))
      step(() => a.saberSwing('heavy'))
      step(() => a.saberSwing('rush'))
      step(() => a.saberFlourish())
      step(() => a.saberDeflect(new V(0, 1.5, 13), true, true))
      step(() => a.saberCleave(new V(0, 1.4, 12.5), 'decap'))
      step(() => a.saberEnvBurn(new V(1, 1.2, 12), 'metal'))
      step(() => a.saberClash(new V(0, 1.5, 13)))
      step(() => a.saberRetract())
      step(() => a.bladeSlash(true, true))
      step(() => a.bladeDeflect(new V(0, 1.5, 13), true))
      step(() => a.breacherPunch(true))
      step(() => a.seismicSlam())
      step(() => a.arcCast())
      step(() => a.arcImpact(new V(2, 1.4, 9)))
      step(() => a.arcNova())
      step(() => a.radioChirp('frag'))
      step(() => a.laserWarning(0.8, new V(-4, 1.6, 3)))
      step(() => a.bulletTimeShift(true))
      step(() => a.bulletTimeShift(false))
      step(() => a.uiCue('combatLive'))
    })

    return {
      allWeaponsCleanAndAudible,
      playerGunsTrueStereo,
      k50HeavierThanVx07,
      sg12HasPumpEnergy,
      glassImpactClean,
      allReloadsClean,
      reloadsDistinct,
      stereoPansLeft,
      stereoPansRight,
      distanceAttenuates,
      suppressedQuieterThanDmr,
      catalogCleanAndAudible:
        catalog.nonFinite === 0 &&
        catalog.clipped === 0 &&
        catalog.peak > 0.4 &&
        catalog.peak < 0.995 &&
        catalog.rms > 0.03,
    }
  })

  expect(results).toEqual({
    allWeaponsCleanAndAudible: true,
    playerGunsTrueStereo: true,
    k50HeavierThanVx07: true,
    sg12HasPumpEnergy: true,
    glassImpactClean: true,
    allReloadsClean: true,
    reloadsDistinct: true,
    stereoPansLeft: true,
    stereoPansRight: true,
    distanceAttenuates: true,
    suppressedQuieterThanDmr: true,
    catalogCleanAndAudible: true,
  })
})

test('realistic ragdoll physics: caliber momentum, off-center torque, sprint carry, role mass, wall slams, elevated pools, stacking, and bone-targeted post-mortem hits', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function fireOnce(target: InstanceType<typeof V>) {
      aim(target)
      g.key('Fire')
      run(1)
      g.release()
    }

    // 1. Light 5.56mm VX-07 headshot: crisp cranial whip, low chest launch, immediate knee buckle, zero joint stretch
    g.rebuildSquad('rifleman')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(0)
    run(16)
    fireOnce(new V(0, 1.78, 6.3))
    const ragVx = g.bots[0].ragdoll!
    const vxHeadV = ragVx.bones.get('head')!.body.linvel()
    const vxChestV = ragVx.bones.get('chest')!.body.linvel()
    const vxHeadSpeed0 = Math.hypot(vxHeadV.x, vxHeadV.y, vxHeadV.z)
    const vxChestSpeed0 = Math.hypot(vxChestV.x, vxChestV.y, vxChestV.z)
    run(20)
    g.sync(1)
    const vxMidKnee = Math.max(g.bots[0].model.shins[0].rotation.x, g.bots[0].model.shins[1].rotation.x)
    run(85)
    g.sync(1)
    const vxPel = ragVx.bones.get('pelvis')!.body.translation()
    const vxCh = ragVx.bones.get('chest')!.body.translation()
    const vxSpineErr = Math.abs(Math.hypot(vxCh.x - vxPel.x, vxCh.y - vxPel.y, vxCh.z - vxPel.z) - 0.125)
    const vxSettled = ragVx.settled

    // 2. Heavy .50 BMG K-50 chest impact: stronger knockdown + physically opposite-sign off-center shoulder twist (no spinning top!)
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(1)
    run(16)
    fireOnce(new V(-0.14, 1.37, 6.3))
    const k50LeftVel = g.bots[0].ragdoll!.bones.get('chest')!.body.linvel()
    const k50ChestSpeed0 = Math.hypot(k50LeftVel.x, k50LeftVel.y, k50LeftVel.z)
    const wyNegX = g.bots[0].ragdoll!.bones.get('chest')!.body.angvel().y

    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(1)
    run(16)
    fireOnce(new V(0.14, 1.37, 6.3))
    const wyPosX = g.bots[0].ragdoll!.bones.get('chest')!.body.angvel().y

    // 3. Pre-death sprint velocity continuity: sprinting soldier shot in the head tumbles forward along travel vector
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.bots[0].loc.velX = 0
    g.bots[0].loc.velZ = 5.0
    g.bots[0].loc.speed = 5.0
    g.select(0)
    run(1)
    g.bots[0].loc.velZ = 5.0
    g.bots[0].loc.speed = 5.0
    fireOnce(new V(0, 1.78, g.bots[0].body.translation().z))
    const sprintStartZ = g.bots[0].ragdoll!.bones.get('chest')!.body.translation().z
    run(105)
    const sprintEndZ = g.bots[0].ragdoll!.bones.get('chest')!.body.translation().z
    const forwardCarryZ = sprintEndZ - sprintStartZ

    // 4. Role-weighted armor mass: Recon Scout accelerates noticeably faster than Heavy Breacher on identical .50 BMG hit
    g.rebuildSquad('recon')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(1)
    run(16)
    fireOnce(new V(0, 1.37, 6.3))
    const rv = g.bots[0].ragdoll!.bones.get('chest')!.body.linvel()
    const reconSpeed0 = Math.hypot(rv.x, rv.y, rv.z)

    g.rebuildSquad('heavy')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(1)
    run(16)
    fireOnce(new V(0, 1.37, 6.3))
    const hv = g.bots[0].ragdoll!.bones.get('chest')!.body.linvel()
    const heavySpeed0 = Math.hypot(hv.x, hv.y, hv.z)

    // 5. M-90 Railgun horizontal wall slam: detects real horizontal wall impact event with zero joint separation
    g.rebuildSquad('rifleman')
    g.reset()
    g.player.setTranslation(new V(1.5, 0.93, -11.5), true)
    g.bots[0].body.setTranslation(new V(1.5, 0.99, -14.2), true)
    run(5)
    g.selectWeapon('m90') // M-90 Railgun
    run(16)
    fireOnce(new V(1.5, 1.37, -14.2))
    let wallSlamSpeed = 0
    for (let i = 0; i < 105; i++) {
      g.tick()
      if (g.lastRagdollImpact?.horizontal && g.lastRagdollImpact.speed > wallSlamSpeed) {
        wallSlamSpeed = g.lastRagdollImpact.speed
      }
    }
    const railImpacts = g.ragdollImpactCount
    const railPel = g.bots[0].ragdoll!.bones.get('pelvis')!.body.translation()
    const railCh = g.bots[0].ragdoll!.bones.get('chest')!.body.translation()
    const railSpineErr = Math.abs(
      Math.hypot(railCh.x - railPel.x, railCh.y - railPel.y, railCh.z - railPel.z) - 0.125,
    )

    // 6. Elevated 2m platform kill: settles cleanly, spawns blood pool on platform, and projects shadow onto platform
    g.reset()
    g.player.setTranslation(new V(17, 2.93, -0.8), true)
    g.bots[0].body.setTranslation(new V(17, 2.99, -3.5), true)
    run(5)
    g.select(0)
    run(16)
    fireOnce(new V(17, 3.78, -3.5))
    run(105)
    g.sync(1)
    const platSettled = g.bots[0].ragdoll!.settled
    const platChestY = g.bots[0].ragdoll!.bones.get('chest')!.body.translation().y
    const platShadeY = g.bots[0].shade.position.y
    const gorePools = (g.gore as unknown as { pools: { mesh: { position: { y: number } } }[] }).pools
    const platMaxPoolY = Math.max(...gorePools.map((p) => p.mesh.position.y))

    // 7. Corpse-vs-corpse stacking: second body collides & separates physically from settled first body
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    g.bots[1].body.setTranslation(new V(2.5, 0.99, 6.3), true)
    run(5)
    g.select(0)
    run(16)
    fireOnce(new V(0, 1.78, 6.3))
    run(95)
    const baseCenter = g.bots[0].ragdoll!.getCenter(new V())
    g.bots[1].body.setTranslation(new V(baseCenter.x, 0.99, baseCenter.z), true)
    run(2)
    fireOnce(new V(baseCenter.x, 1.78, baseCenter.z))
    run(105)
    const p0 = g.bots[0].ragdoll!.bones.get('chest')!.body.translation()
    const p1 = g.bots[1].ragdoll!.bones.get('chest')!.body.translation()
    const stackSep3D = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z)

    // 8. Bone-targeted post-mortem downward shot on shin: jolts shin locally without artificial upward trampoline launch
    const anatomyUrl = '/src/anatomy.ts'
    const { raycastAnatomy }: typeof import('../src/anatomy') = await import(anatomyUrl)
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(0)
    run(16)
    fireOnce(new V(0, 1.78, 6.3))
    run(105)
    g.sync(1)
    g.bots[0].model.root.updateMatrixWorld(true)
    const ragPm = g.bots[0].ragdoll!
    // Pick an unobstructed downward vantage onto an exposed shin (crumpled ragdolls can fold one shin under the thigh/torso)
    let shinTargetId: 'shinR' | 'shinL' = 'shinR'
    let shinPt = new V(0, -0.22, 0.03).applyMatrix4(g.bots[0].model.shins[0].matrixWorld)
    let foundShinLos = false
    for (const [idx, id] of [
      [0, 'shinR'],
      [1, 'shinL'],
    ] as const) {
      const candPt = new V(0, -0.22, 0.03).applyMatrix4(g.bots[0].model.shins[idx].matrixWorld)
      for (const dist of [1.15, 0.78, 1.7]) {
        for (let k = 0; k < 16; k++) {
          const ang = (k / 16) * Math.PI * 2
          g.player.setTranslation(
            new V(candPt.x + Math.sin(ang) * dist, 0.93, candPt.z + Math.cos(ang) * dist),
            true,
          )
          g.look()
          const d = candPt.clone().sub(g.eye).normalize()
          const h = raycastAnatomy(g.eye, d, 10, g.bots[0].model, g.bots[0].anatomy, 0.015, 0.01, false, true)
          if (h?.subPart === id) {
            shinTargetId = id
            shinPt = candPt
            foundShinLos = true
            break
          }
        }
        if (foundShinLos) break
      }
      if (foundShinLos) break
    }
    g.look()
    fireOnce(shinPt)
    const sv = ragPm.bones.get(shinTargetId)!.body.linvel()
    const cv = ragPm.bones.get('chest')!.body.linvel()
    const pmShinSpeed = Math.hypot(sv.x, sv.y, sv.z)
    const pmChestSpeed = Math.hypot(cv.x, cv.y, cv.z)
    const pmChestVy = cv.y

    // 9. Thermal X-4 Phaser & Bio-Electric Arc kills produce crisp style-specific responses and clean settling
    g.rebuildSquad('recon')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.selectWeapon('x4') // X-4 Phaser
    run(16)
    fireOnce(new V(0, 1.78, 6.3))
    const tv = g.bots[0].ragdoll!.bones.get('chest')!.body.linvel()
    const thermalSpeed0 = Math.hypot(tv.x, tv.y, tv.z)

    g.reset()
    g.setArchetype('arc', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 10.3), true)
    run(5)
    g.selectWeapon('arc') // Arc Conduit
    run(16)
    fireOnce(new V(0, 1.78, 10.3))
    run(125)
    const arcSettled = !g.bots[0].anatomy.alive && !!g.bots[0].ragdoll?.settled

    // 10. Grounded anti-flail realism: SG-12 CQB multi-zone kill stays grounded (no flying/double-impulse flail),
    //     and 1-leg severed kill spawns with boot above floor and settles cleanly with bounded limb angular velocity!
    g.rebuildSquad('recon')
    g.reset()
    g.setArchetype('vanguard', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 10.8), true)
    run(5)
    g.selectWeapon('sg12') // SG-12 Shotgun at 3.5m CQB
    run(16)
    fireOnce(new V(0, 1.52, 10.8))
    const sgRag = g.bots[0].ragdoll!
    const sgStart = sgRag.bones.get('chest')!.body.translation()
    const sgStartX = sgStart.x
    const sgStartY = sgStart.y
    const sgStartZ = sgStart.z
    let sgMaxAng = 0
    let sgMaxLift = 0
    for (let i = 0; i < 120; i++) {
      g.tick()
      for (const bone of sgRag.bones.values()) {
        const w = bone.body.angvel()
        const av = Math.hypot(w.x, w.y, w.z)
        if (av > sgMaxAng) sgMaxAng = av
      }
      const cy = sgRag.bones.get('chest')!.body.translation().y
      if (cy - sgStartY > sgMaxLift) sgMaxLift = cy - sgStartY
    }
    const sgEnd = sgRag.bones.get('chest')!.body.translation()
    const sgKnockback = Math.hypot(sgEnd.x - sgStartX, sgEnd.z - sgStartZ)
    const sgSettled = sgRag.settled

    g.rebuildSquad('rifleman')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(5)
    g.select(1) // K-50 sever 1 leg
    run(16)
    fireOnce(new V(0.16, 0.45, 6.3))
    run(40)
    g.select(0) // VX-07 headshot while kneeling on 1 leg
    run(16)
    g.bots[0].model.root.updateMatrixWorld(true)
    const oneLegHead = new V(0, 0.16, 0.02).applyMatrix4(g.bots[0].model.head.matrixWorld)
    fireOnce(oneLegHead)
    const oneLegRag = g.bots[0].ragdoll!
    let oneLegMaxAng = 0
    let oneLegMaxLin = 0
    for (let i = 0; i < 130; i++) {
      g.tick()
      for (const bone of oneLegRag.bones.values()) {
        const v = bone.body.linvel()
        const w = bone.body.angvel()
        const lv = Math.hypot(v.x, v.y, v.z)
        const av = Math.hypot(w.x, w.y, w.z)
        if (lv > oneLegMaxLin) oneLegMaxLin = lv
        if (av > oneLegMaxAng) oneLegMaxAng = av
      }
    }
    const oneLegSettled = oneLegRag.settled

    return {
      vxHeadSpeed0,
      vxChestSpeed0,
      vxMidKnee,
      vxSpineErr,
      vxSettled,
      k50ChestSpeed0,
      wyNegX,
      wyPosX,
      forwardCarryZ,
      reconSpeed0,
      heavySpeed0,
      wallSlamSpeed,
      railImpacts,
      railSpineErr,
      platSettled,
      platChestY,
      platShadeY,
      platMaxPoolY,
      stackSep3D,
      pmShinSpeed,
      pmChestSpeed,
      pmChestVy,
      thermalSpeed0,
      arcSettled,
      sgKnockback,
      sgMaxAng,
      sgMaxLift,
      sgSettled,
      oneLegMaxAng,
      oneLegMaxLin,
      oneLegSettled,
    }
  })

  expect(results.vxSettled).toBe(true)
  expect(results.vxHeadSpeed0).toBeGreaterThan(results.vxChestSpeed0 * 2.5)
  expect(results.vxChestSpeed0).toBeLessThan(1.2)
  expect(results.vxMidKnee).toBeGreaterThan(0.3)
  expect(results.vxSpineErr).toBeLessThan(0.015)

  expect(results.k50ChestSpeed0).toBeGreaterThan(results.vxChestSpeed0 * 4)
  expect(results.wyNegX).toBeLessThan(-2)
  expect(results.wyNegX).toBeGreaterThan(-10)
  expect(results.wyPosX).toBeGreaterThan(2)
  expect(results.wyPosX).toBeLessThan(10)

  expect(results.forwardCarryZ).toBeGreaterThan(1.5)
  expect(results.reconSpeed0).toBeGreaterThan(results.heavySpeed0 * 1.35)

  expect(results.wallSlamSpeed).toBeGreaterThan(3.5)
  expect(results.railImpacts).toBeGreaterThanOrEqual(2)
  expect(results.railSpineErr).toBeLessThan(0.015)

  expect(results.platSettled).toBe(true)
  expect(results.platChestY).toBeGreaterThan(2.05)
  expect(results.platShadeY).toBeGreaterThan(1.95)
  expect(results.platMaxPoolY).toBeGreaterThan(1.95)

  expect(results.stackSep3D).toBeGreaterThan(0.35)

  expect(results.pmShinSpeed).toBeGreaterThan(results.pmChestSpeed * 2)
  expect(results.pmChestVy).toBeLessThan(0.35)

  expect(results.thermalSpeed0).toBeLessThan(1.0)
  expect(results.arcSettled).toBe(true)

  expect(results.sgSettled).toBe(true)
  expect(results.sgKnockback).toBeLessThan(1.35)
  expect(results.sgMaxLift).toBeLessThan(0.08)
  expect(results.sgMaxAng).toBeLessThanOrEqual(15)

  expect(results.oneLegSettled).toBe(true)
  expect(results.oneLegMaxAng).toBeLessThanOrEqual(15)
  expect(results.oneLegMaxLin).toBeLessThan(10)
})

test('Solaris Lightsaber perfection: SmoothSwing physical DSP audio, ignition/retract kinematics, 3-beat combo, R flourish, molten scorching & Perfect Deflect', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const audioResults = await page.evaluate(async () => {
    const audioUrl = '/src/audio.ts'
    const dspUrl = '/src/audioDsp.ts'
    const artUrl = '/src/art.ts'
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)
    const { buildSaberHumBuffers }: typeof import('../src/audioDsp') = await import(dspUrl)
    const { V }: typeof import('../src/art') = await import(artUrl)
    const SR = 44100

    // 1. Verify seamless SmoothSwing stereo loop buffers have zero NaN and tiny wrap boundary jumps
    const probeCtx = new OfflineAudioContext(2, SR, SR)
    const hums = buildSaberHumBuffers(probeCtx)
    const loopsClean = Object.values(hums).every((buf) => {
      const d = buf.getChannelData(0)
      const jump = Math.abs(d[0] - d[d.length - 1])
      return buf.numberOfChannels === 2 && Number.isFinite(jump) && jump < 0.12
    })

    async function measure(durSec: number, fn: (a: InstanceType<typeof AudioFX>) => void) {
      const ctx = new OfflineAudioContext(2, Math.ceil(SR * durSec), SR)
      const a = new AudioFX()
      a.volume = 0.85
      a.start(ctx)
      a.setListener(new V(0, 1.6, 14), new V(1, 0, 0))
      fn(a)
      const buf = await ctx.startRendering()
      const L = buf.getChannelData(0)
      const R = buf.getChannelData(1)
      let peak = 0
      let clipped = 0
      let nonFinite = 0
      let sum = 0
      let sumEarlyL = 0
      let sumEarlyR = 0
      let sumLateL = 0
      let sumLateR = 0
      let zc = 0
      const mid = Math.floor(L.length * 0.45)
      for (let i = 0; i < L.length; i++) {
        const l = L[i]
        const r = R[i]
        if (!Number.isFinite(l) || !Number.isFinite(r)) {
          nonFinite++
          continue
        }
        const m = Math.max(Math.abs(l), Math.abs(r))
        if (m > peak) peak = m
        if (m >= 0.995) clipped++
        sum += 0.5 * (l * l + r * r)
        if (i < mid) {
          sumEarlyL += l * l
          sumEarlyR += r * r
        } else {
          sumLateL += l * l
          sumLateR += r * r
        }
        if (i > 0 && ((L[i - 1] >= 0 && l < 0) || (L[i - 1] < 0 && l >= 0))) zc++
      }
      return {
        peak,
        clipped,
        nonFinite,
        rms: Math.sqrt(sum / L.length),
        earlyBal: Math.sqrt(sumEarlyR / Math.max(1, mid)) - Math.sqrt(sumEarlyL / Math.max(1, mid)),
        lateBal:
          Math.sqrt(sumLateR / Math.max(1, L.length - mid)) -
          Math.sqrt(sumLateL / Math.max(1, L.length - mid)),
        zcrHz: zc / (2 * (L.length / SR)),
      }
    }

    // 2. Measure every lightsaber one-shot SFX family
    const ignite = await measure(1.2, (a) => a.saberIgnite())
    const retract = await measure(0.8, (a) => a.saberRetract())
    const swFore = await measure(0.65, (a) => a.saberSwing('forehand', { panDir: 1 }))
    const swBack = await measure(0.65, (a) => a.saberSwing('backhand', { panDir: -1 }))
    const swHeavy = await measure(0.75, (a) => a.saberSwing('heavy', { panDir: 1 }))
    const swRush = await measure(0.8, (a) => a.saberSwing('rush', { panDir: 1 }))
    const swFlourish = await measure(0.95, (a) => a.saberFlourish())
    const defStd = await measure(0.7, (a) => a.saberDeflect(new V(0, 1.5, 13), false, false))
    const defPerf = await measure(0.7, (a) => a.saberDeflect(new V(0, 1.5, 13), true, true))
    const clvFlesh = await measure(0.6, (a) => a.saberCleave(new V(0, 1.4, 12.5), 'flesh'))
    const clvSever = await measure(0.65, (a) => a.saberCleave(new V(0, 1.4, 12.5), 'sever'))
    const clvDecap = await measure(0.75, (a) => a.saberCleave(new V(0, 1.6, 12.5), 'decap'))
    const clvArmor = await measure(0.65, (a) => a.saberCleave(new V(0, 1.4, 12.5), 'armor'))
    const envMetal = await measure(0.6, (a) => a.saberEnvBurn(new V(0, 1.2, 12.2), 'metal'))
    const envConc = await measure(0.55, (a) => a.saberEnvBurn(new V(0, 1.2, 12.2), 'concrete'))
    const envSand = await measure(0.5, (a) => a.saberEnvBurn(new V(0, 0.1, 12.2), 'sand'))
    const guardOn = await measure(0.4, (a) => a.saberGuard(true))

    const allOneshotClean = [
      ignite,
      retract,
      swFore,
      swBack,
      swHeavy,
      swRush,
      swFlourish,
      defStd,
      defPerf,
      clvFlesh,
      clvSever,
      clvDecap,
      clvArmor,
      envMetal,
      envConc,
      envSand,
      guardOn,
    ].every((m) => m.nonFinite === 0 && m.clipped === 0 && m.peak > 0.12 && m.peak < 0.995 && m.rms > 0.015)

    // Forehand pans right->left (earlyBal > lateBal), Backhand pans left->right (lateBal > earlyBal)!
    const swingsStereoSweep = swFore.earlyBal > swFore.lateBal && swBack.lateBal > swBack.earlyBal
    const perfectDeflectRicher = defPerf.rms > defStd.rms * 1.1
    const envBurnsDistinct =
      new Set([envMetal.rms.toFixed(3), envConc.rms.toFixed(3), envSand.rms.toFixed(3)]).size >= 2

    // 3. Continuous SmoothSwing hum reacts dynamically to angular motion & Bullet Time pitch dilation
    const humIdle = await measure(1.2, (a) => {
      for (let k = 0; k < 70; k++) {
        a.timeOffset = k / 60
        a.updateContinuous(1 / 60, {
          active: true,
          time: k / 60,
          bulletTimeBlend: 0,
          saberActive: true,
          saberMotion: 0,
          saberGuard: false,
          saberAngularVel: 0,
          saberDeploy: 1,
        })
      }
    })
    const humMotion = await measure(1.2, (a) => {
      for (let k = 0; k < 70; k++) {
        a.timeOffset = k / 60
        a.updateContinuous(1 / 60, {
          active: true,
          time: k / 60,
          bulletTimeBlend: 0,
          saberActive: true,
          saberMotion: 0.7,
          saberGuard: false,
          saberAngularVel: 4.0,
          saberDeploy: 1,
        })
      }
    })
    const humBulletTime = await measure(1.2, (a) => {
      a.pitchScale = 0.56
      for (let k = 0; k < 70; k++) {
        a.timeOffset = k / 60
        a.updateContinuous(1 / 60, {
          active: true,
          time: k / 60,
          bulletTimeBlend: 1,
          saberActive: true,
          saberMotion: 0,
          saberGuard: false,
          saberAngularVel: 0,
          saberDeploy: 1,
        })
      }
    })

    return {
      loopsClean,
      allOneshotClean,
      swingsStereoSweep,
      perfectDeflectRicher,
      envBurnsDistinct,
      humIdleAudible: humIdle.clipped === 0 && humIdle.rms > 0.03,
      smoothSwingBoostsMotion: humMotion.clipped === 0 && humMotion.rms > humIdle.rms * 1.18,
      bulletTimeDarkensHum: humBulletTime.clipped === 0 && humBulletTime.zcrHz < humIdle.zcrHz * 0.85,
    }
  })

  expect(audioResults).toEqual({
    loopsClean: true,
    allOneshotClean: true,
    swingsStereoSweep: true,
    perfectDeflectRicher: true,
    envBurnsDistinct: true,
    humIdleAudible: true,
    smoothSwingBoostsMotion: true,
    bulletTimeDarkensHum: true,
  })

  // 4. Live Sandbox simulation: blade deploy, 3-beat combo, R flourish + cancel, molten wall slash, Perfect Deflect & 0 leaks!
  const simResults = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const g = await createSandbox()
    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
    }
    const countBodies = () => {
      let n = 0
      g.world.forEachRigidBody(() => n++)
      return n
    }
    const baseChildren = g.scene.children.length
    const baseBodies = countBodies()

    // Equip Slot 4 (Melee -> Solaris Lightsaber): blade deploys smoothly 0 -> 1 over ~12 ticks
    g.key('Digit4')
    g.release()
    const deployImmediate = g.saberDeploy
    const flareOnIgnite = g.saberFlare
    run(16)
    const deployFull = g.saberDeploy

    // R triggers Blade Flourish; LMB immediately cancels flourish into Combo Beat 1!
    g.key('KeyR')
    g.release()
    run(4)
    const flourishActive = g.saberFlourishTime > 0.35
    g.key('Fire')
    run(1)
    g.release()
    const flourishCanceledByAttack = g.saberFlourishTime === 0
    const beatAfter1 = g.saberStep
    run(24)
    g.key('Fire')
    run(1)
    g.release()
    const beatAfter2 = g.saberStep
    run(24)
    g.key('Fire')
    run(1)
    g.release()
    const beatAfter3 = g.saberStep
    const comboTotal = g.saberCombo

    // Slashing a steel container / floor leaves glowing molten scorch decals cleanly
    g.pitch = -0.9
    g.look()
    run(28)
    const decalsBefore = (g.fx as unknown as { decalCount: number }).decalCount
    g.key('Fire')
    run(1)
    g.release()
    const decalsAfterEnvSlash = (g.fx as unknown as { decalCount: number }).decalCount

    // Timed Perfect Deflect: raise RMB just as a Marksman sniper bolt is in flight (saberGuardTime <= 0.24s!)
    g.rebuildSquad('marksman')
    g.reset()
    g.selectWeapon('saber')
    run(16)
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.3), true)
    g.bots[0].fire = 0.05
    g.focus = 50
    g.toggleHostile(true)
    g.yaw = 0.04
    g.pitch = 0
    let perfectSpeed = 0
    let parryKickPeak = 0
    let focusAfterPerfect = 0
    for (let i = 0; i < 240; i++) {
      if (g.shots.some((s) => s.owner && s.obj.position.distanceTo(g.eye) < 5.5)) g.key('AltFire')
      g.tick()
      if (g.saberParryKick > parryKickPeak) parryKickPeak = g.saberParryKick
      const reflected = g.shots.find((s) => s.deflected)
      if (reflected) {
        perfectSpeed = reflected.vel.length()
        focusAfterPerfect = g.focus
        break
      }
    }
    const perfectCount = g.saberPerfectDeflects
    g.release()

    // Holstering back to slot 1 resets deploy cleanly
    g.select(0)
    run(10)
    const deployAfterHolster = g.saberDeploy

    // Full clean reset -> ZERO scene child leaks & ZERO Rapier body leaks!
    g.toggleHostile(false)
    g.rebuildSquad('mixed')
    g.reset()
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const zeroChildLeak = g.scene.children.length === baseChildren + pooledBolts
    const zeroBodyLeak = countBodies() === baseBodies

    return {
      deployImmediate,
      flareOnIgnite,
      deployFull,
      flourishActive,
      flourishCanceledByAttack,
      beatAfter1,
      beatAfter2,
      beatAfter3,
      comboTotal,
      envSlashAddedDecal: decalsAfterEnvSlash > decalsBefore,
      perfectCount,
      perfectSpeed,
      parryKickPeak,
      focusAfterPerfect,
      deployAfterHolster,
      zeroChildLeak,
      zeroBodyLeak,
    }
  })

  expect(simResults.deployImmediate).toBeLessThan(0.2)
  expect(simResults.flareOnIgnite).toBeGreaterThan(0.8)
  expect(simResults.deployFull).toBe(1)
  expect(simResults.flourishActive).toBe(true)
  expect(simResults.flourishCanceledByAttack).toBe(true)
  expect(simResults.beatAfter1).toBe(1)
  expect(simResults.beatAfter2).toBe(2)
  expect(simResults.beatAfter3).toBe(0)
  expect(simResults.comboTotal).toBe(3)
  expect(simResults.envSlashAddedDecal).toBe(true)
  expect(simResults.perfectCount).toBeGreaterThanOrEqual(1)
  expect(simResults.perfectSpeed).toBeGreaterThan(41)
  expect(simResults.parryKickPeak).toBeGreaterThan(0.5)
  expect(simResults.focusAfterPerfect).toBeGreaterThan(50)
  expect(simResults.deployAfterHolster).toBe(0)
  expect(simResults.zeroChildLeak).toBe(true)
  expect(simResults.zeroBodyLeak).toBe(true)
})

test('weapon-specific realistic hit effects: distinct enemy wounds, exit wounds, armor/helmet marks, cauterized stumps, and surface/prop decals', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function shoot(
      target: InstanceType<typeof V>,
      weapon: Parameters<typeof g.selectWeapon>[0],
      waitAfter = 2,
    ) {
      g.selectWeapon(weapon)
      g.attack = 0
      g.switchTime = 0
      g.reload = 0
      g.mana = 100
      aim(target)
      g.key('Fire')
      run(1)
      g.release()
      if (waitAfter > 0) run(waitAfter)
    }

    type WoundNode = {
      userData: {
        woundKind?: string
        hasExit?: boolean
        exitKind?: string
        pelletCount?: number
        alignedToTangent?: boolean
      }
      children: { scale: { x: number; y: number }; material: { emissiveIntensity?: number } }[]
    }

    // --- PART 1: WEAPON-DISTINCT WOUNDS ON ENEMIES (ENTRY + EXIT + PELLET SPREAD + ARMOR/HELMET + COOLING + STUMPS) ---
    g.rebuildSquad('recon')
    g.reset()
    const baseSceneChildren = g.scene.children.length
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)

    // 1a. VX-07 5.56mm torso shot -> bullet_small + through-and-through bullet_exit in ONE composite child!
    const bodyBeforeVx = g.bots[0].model.body.children.length
    shoot(new V(0.18, 1.32, 6.3), 'vx07', 2)
    const vxNode = g.bots[0].model.body.children[
      g.bots[0].model.body.children.length - 1
    ] as unknown as WoundNode
    const vxSingleChild = g.bots[0].model.body.children.length === bodyBeforeVx + 1
    const vxKind = vxNode.userData.woundKind
    const vxHasExit = !!vxNode.userData.hasExit && vxNode.userData.exitKind === 'bullet_exit'
    const vxEntryW = vxNode.children[0].scale.x

    // 1b. K-50 .50 BMG lower-abdomen torso shot (dead-center x=0, outside 0.175m vitalGrace!) -> bullet_heavy + bullet_exit, noticeably larger than VX-07!
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)
    shoot(new V(0, 0.99, 6.3), 'k50', 2)
    const k50Node = g.bots[0].model.body.children[
      g.bots[0].model.body.children.length - 1
    ] as unknown as WoundNode
    const k50Kind = k50Node.userData.woundKind
    const k50HasExit = !!k50Node.userData.hasExit && k50Node.userData.exitKind === 'bullet_exit'
    const k50LargerThanVx = k50Node.children[0].scale.x > vxEntryW * 1.5

    // 1c. SG-12 Shotgun: CQB cluster (buckshot_cqb on 2-pellet CQB torso hit) vs medium-range spread pellets (buckshot_pellet)
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 9.3), true) // 5.0m hipfire CQB (<= 8.5m): 2 pellets hit left lower torso
    run(4)
    shoot(new V(0.12, 1.05, 9.3), 'sg12', 2)
    let sgCqbKind: string | undefined
    g.bots[0].model.root.traverse((o) => {
      const k = (o as unknown as WoundNode).userData?.woundKind
      if (k === 'buckshot_cqb' || (!sgCqbKind && k)) sgCqbKind = k
    })

    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 3.8), true) // ~10.5m range -> spread pellets
    run(4)
    shoot(new V(0.16, 1.24, 3.8), 'sg12', 2)
    const sgFarNode = g.bots[0].model.body.children[
      g.bots[0].model.body.children.length - 1
    ] as unknown as WoundNode
    const sgFarKind = sgFarNode.userData.woundKind

    // 1d. X-4 Phaser flesh hit -> phaser wound with glowing molten emissive that cools down over worldDt!
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)
    shoot(new V(0.18, 1.32, 6.3), 'x4', 1)
    const phaserNode = g.bots[0].model.body.children[
      g.bots[0].model.body.children.length - 1
    ] as unknown as WoundNode
    const phaserKind = phaserNode.userData.woundKind
    const phaserGlowStart = phaserNode.children[0].material.emissiveIntensity ?? 0
    run(90)
    const phaserGlowCooled = phaserNode.children[0].material.emissiveIntensity ?? 0

    // 1e. M-90 Railgun torso kill -> glowing ionized openChest thermalStump; outer torso wound -> railgun with exit!
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)
    shoot(new V(0, 1.37, 6.3), 'm90', 2)
    const railStumps = (g.gore as unknown as { thermalStumps: { mode: string }[] }).thermalStumps
    const railChestIonized = g.bots[0].anatomy.chestRuptured && railStumps.some((s) => s.mode === 'railgun')

    // 1f. Heavy Breacher ballistic armor plate & helmet marks (VX-07 cracked ceramic vs X-4 molten slag!)
    g.rebuildSquad('heavy')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)
    const plateBefore = g.bots[0].model.plateIntact.children.length
    const damagedBefore = g.bots[0].model.plateDamaged.children.length
    const helmBefore = g.bots[0].model.headgear.children.length
    shoot(new V(0, 1.38, 6.3), 'vx07', 2) // VX-07 (48 dmg) stopped by ceramic plate -> armor_ballistic on plateIntact
    const plateAfterVx = g.bots[0].model.plateIntact.children.length
    const plateVxKind = (
      g.bots[0].model.plateIntact.children[plateAfterVx - 1] as unknown as WoundNode | undefined
    )?.userData.woundKind
    shoot(new V(0, 1.38, 6.3), 'x4', 2) // X-4 (64 melt) shatters remaining 47 HP -> armor_melt on plateDamaged!
    const damagedAfterX4 = g.bots[0].model.plateDamaged.children.length
    const plateX4Kind = (
      g.bots[0].model.plateDamaged.children[damagedAfterX4 - 1] as unknown as WoundNode | undefined
    )?.userData.woundKind
    shoot(new V(0, 1.78, 6.3), 'vx07', 2) // VX-07 deflects off helmet
    const helmAfterVx = g.bots[0].model.headgear.children.length
    const helmVxKind = (
      g.bots[0].model.headgear.children[helmAfterVx - 1] as unknown as WoundNode | undefined
    )?.userData.woundKind

    // 1g. Solaris Lightsaber diagonal chest cleave + glowing cauterized arm stump!
    g.rebuildSquad('recon')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 11.8), true)
    run(4)
    shoot(new V(-0.36, 1.35, 11.8), 'saber', 2) // Sever armR -> thermal cauterized stump
    const saberStumps = (g.gore as unknown as { thermalStumps: { mode: string }[] }).thermalStumps
    const saberThermalStump = g.bots[0].anatomy.severed.armR && saberStumps.some((s) => s.mode === 'thermal')
    shoot(new V(0, 1.37, 11.8), 'saber', 2) // Chest cleave -> diagonal saber_slash wound
    const saberNode = g.bots[0].model.body.children[
      g.bots[0].model.body.children.length - 1
    ] as unknown as WoundNode
    const saberKind = saberNode.userData.woundKind
    const saberAligned = !!saberNode.userData.alignedToTangent

    // 1h. Katana diagonal laceration, Titan Shock Fist blunt contusion, and Arc Conduit Lichtenberg burn!
    g.reset()
    g.setArchetype('reaper', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 12.1), true)
    run(4)
    aim(new V(0, 1.18, 12.1))
    g.selectWeapon('katana')
    g.attack = g.switchTime = 0
    g.key('Fire')
    run(1)
    g.release()
    const katanaNode = g.bots[0].model.body.children[
      g.bots[0].model.body.children.length - 1
    ] as unknown as WoundNode
    const katanaKind = katanaNode.userData.woundKind
    const katanaAligned = !!katanaNode.userData.alignedToTangent

    g.reset()
    g.setArchetype('juggernaut', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 12.1), true)
    run(4)
    shoot(new V(0, 1.34, 12.1), 'breacher', 2)
    const bluntNode = g.bots[0].model.body.children[
      g.bots[0].model.body.children.length - 1
    ] as unknown as WoundNode
    const bluntKind = bluntNode.userData.woundKind

    g.reset()
    g.setArchetype('arc', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 10.6), true)
    run(4)
    shoot(new V(0, 1.34, 10.6), 'arc', 14)
    const arcNode = g.bots[0].model.body.children[
      g.bots[0].model.body.children.length - 1
    ] as unknown as WoundNode
    const arcKind = arcNode.userData.woundKind

    // --- PART 2: WEAPON- & SURFACE-DISTINCT WORLD DECALS + PROP-ATTACHED DECALS + BARREL PASS-THROUGH ---
    g.reset()
    g.setArchetype('vanguard', true)
    for (let i = 0; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(-18, 0.99, -18 + i), true)

    // 2a. Concrete wall tiles differ cleanly by weapon
    g.player.setTranslation(new V(-18.2, 0.93, 3.0), true)
    run(2)
    shoot(new V(-21.79, 1.5, 1.0), 'vx07', 1)
    const concVx = g.fx.lastDecalTile
    shoot(new V(-21.79, 1.5, 2.0), 'k50', 1)
    const concK50 = g.fx.lastDecalTile
    shoot(new V(-21.79, 1.5, 3.0), 'sg12', 1)
    const concSg = g.fx.lastDecalTile
    shoot(new V(-21.79, 1.5, 4.0), 'm90', 1)
    const concM90 = g.fx.lastDecalTile
    shoot(new V(-21.79, 1.5, 5.0), 'x4', 1)
    const concX4 = g.fx.lastDecalTile
    g.player.setTranslation(new V(-19.5, 0.93, 6.0), true)
    run(1)
    shoot(new V(-21.79, 1.5, 6.0), 'saber', 1)
    const concSaber = g.fx.lastDecalTile

    // 2b. Steel shipping container tiles differ cleanly by weapon
    g.player.setTranslation(new V(11.4, 0.93, 6.2), true)
    run(2)
    shoot(new V(9.2, 1.5, 2.45), 'vx07', 1)
    const metalVx = g.fx.lastDecalTile
    shoot(new V(10.2, 1.5, 2.45), 'k50', 1)
    const metalK50 = g.fx.lastDecalTile
    shoot(new V(11.2, 1.5, 2.45), 'sg12', 1)
    const metalSg = g.fx.lastDecalTile

    // 2c. Open desert sand floor creates sand_crater & Bunker observation glass creates glass_shatter!
    g.player.setTranslation(new V(7.5, 0.93, 15.0), true)
    run(2)
    shoot(new V(7.5, 0.0, 12.5), 'k50', 1)
    const sandK50 = g.fx.lastDecalTile

    g.player.setTranslation(new V(-11.3, 4.8, 3.8), true)
    run(2)
    shoot(new V(-10.6, 5.45, -0.52), 'vx07', 1)
    const glassVx = g.fx.lastDecalTile

    // 2d. Dynamic props: decals weld directly onto barrel/crate (ZERO floating world decals!) + K-50 punches front & back exit through steel barrel!
    g.reset()
    for (let i = 0; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(-18, 0.99, -18 + i), true)
    const barrel = g.props.find((p) => p.isBarrel)!
    const crate = g.props.find((p) => !p.isBarrel)!
    barrel.body.setTranslation(new V(-1.2, 0.53, 8.5), true)
    barrel.body.setLinvel(new V(), true)
    barrel.body.setAngvel(new V(), true)
    barrel.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true)
    crate.body.setTranslation(new V(1.4, 0.61, 8.5), true)
    crate.body.setLinvel(new V(), true)
    crate.body.setAngvel(new V(), true)
    crate.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true)
    g.player.setTranslation(new V(0, 0.93, 11.0), true)
    run(2)

    const barrelChildrenBefore = barrel.model.children.length
    const worldDecalsBeforeProp = (g.fx as unknown as { decalCount: number }).decalCount
    shoot(new V(-1.2, 0.58, 8.5), 'k50', 2) // K-50 .50 BMG punches front entry + rear exit breach on steel barrel!
    const barrelDecalsAdded = barrel.model.children.length - barrelChildrenBefore
    const worldDecalsAfterBarrel = (g.fx as unknown as { decalCount: number }).decalCount

    // Solaris Lightsaber slashes crate -> glowing saber_slash welded directly onto crate.model & cools smoothly!
    const crateChildrenBefore = crate.model.children.length
    g.player.setTranslation(new V(1.4, 0.93, 10.6), true)
    run(1)
    shoot(new V(1.4, 0.65, 8.5), 'saber', 1)
    const crateDecalsAdded = crate.model.children.length - crateChildrenBefore
    const crateSlashMesh = crate.model.children[crate.model.children.length - 1] as unknown as {
      userData: { propDecalTile?: string }
      material: { emissiveIntensity?: number }
    }
    const crateSlashTile = crateSlashMesh.userData.propDecalTile
    const crateGlowStart = crateSlashMesh.material.emissiveIntensity ?? 0
    run(100)
    const crateGlowCooled = crateSlashMesh.material.emissiveIntensity ?? 0

    // 2e. Clean reset removes ALL prop decals, body wounds, thermal stumps, and keeps exact baseline scene.children!
    g.reset()
    const barrelCleared = barrel.model.children.length === barrelChildrenBefore
    const crateCleared = crate.model.children.length === crateChildrenBefore
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const zeroSceneChildLeak = g.scene.children.length === baseSceneChildren + pooledBolts

    return {
      vxSingleChild,
      vxKind,
      vxHasExit,
      k50Kind,
      k50HasExit,
      k50LargerThanVx,
      sgCqbKind,
      sgFarKind,
      phaserKind,
      phaserGlowStart,
      phaserGlowCooled,
      railChestIonized,
      plateAddedVx: plateAfterVx === plateBefore + 1,
      plateVxKind,
      plateAddedX4: damagedAfterX4 === damagedBefore + 1,
      plateX4Kind,
      helmAddedVx: helmAfterVx === helmBefore + 1,
      helmVxKind,
      saberThermalStump,
      saberKind,
      saberAligned,
      katanaKind,
      katanaAligned,
      bluntKind,
      arcKind,
      concVx,
      concK50,
      concSg,
      concM90,
      concX4,
      concSaber,
      metalVx,
      metalK50,
      metalSg,
      sandK50,
      glassVx,
      barrelDecalsAdded,
      noFloatingWorldDecal: worldDecalsAfterBarrel === worldDecalsBeforeProp,
      crateDecalsAdded,
      crateSlashTile,
      crateGlowStart,
      crateGlowCooled,
      barrelCleared,
      crateCleared,
      zeroSceneChildLeak,
    }
  })

  expect(results).toMatchObject({
    vxSingleChild: true,
    vxKind: 'bullet_small',
    vxHasExit: true,
    k50Kind: 'bullet_heavy',
    k50HasExit: true,
    k50LargerThanVx: true,
    sgCqbKind: 'buckshot_cqb',
    sgFarKind: 'buckshot_pellet',
    phaserKind: 'phaser',
    railChestIonized: true,
    plateAddedVx: true,
    plateVxKind: 'armor_ballistic',
    plateAddedX4: true,
    plateX4Kind: 'armor_melt',
    helmAddedVx: true,
    helmVxKind: 'armor_ballistic',
    saberThermalStump: true,
    saberKind: 'saber_slash',
    saberAligned: true,
    katanaKind: 'katana_slash',
    katanaAligned: true,
    bluntKind: 'blunt_bruise',
    arcKind: 'arc_burn',
    concVx: 'concrete_small',
    concK50: 'concrete_heavy',
    concSg: 'concrete_pellet',
    concM90: 'railgun_bore',
    concX4: 'phaser_melt',
    concSaber: 'saber_slash',
    metalVx: 'metal_small',
    metalK50: 'metal_heavy',
    metalSg: 'metal_pellet',
    sandK50: 'sand_crater',
    glassVx: 'glass_shatter',
    barrelDecalsAdded: 2,
    noFloatingWorldDecal: true,
    crateDecalsAdded: 1,
    crateSlashTile: 'saber_slash',
    barrelCleared: true,
    crateCleared: true,
    zeroSceneChildLeak: true,
  })
  expect(results.phaserGlowStart).toBeGreaterThan(2.0)
  expect(results.phaserGlowCooled).toBeLessThan(results.phaserGlowStart * 0.45)
  expect(results.crateGlowStart).toBeGreaterThan(2.5)
  expect(results.crateGlowCooled).toBeLessThan(results.crateGlowStart * 0.5)
})

test('production hardening invariants: ragdoll sleep, cached rigs/surfaces, cooled material reclamation, cover pre-scoring, audio safety & simulation guards', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const artUrl = '/src/art.ts'
    const soldierUrl = '/src/soldier.ts'
    const aiUrl = '/src/ai.ts'
    const audioUrl = '/src/audio.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { group, surface, label }: typeof import('../src/art') = await import(artUrl)
    const { createSoldierTarget, disposeSoldier }: typeof import('../src/soldier') = await import(soldierUrl)
    const { findBestCover }: typeof import('../src/ai') = await import(aiUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)

    const g = await createSandbox()
    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }
    const aim = (pt: InstanceType<typeof V>) => {
      g.look()
      const d = pt.clone().sub(g.eye).normalize()
      g.yaw = Math.atan2(-d.x, -d.z)
      g.pitch = Math.asin(Math.max(-0.999, Math.min(0.999, d.y)))
      g.look()
    }

    // 1. H2: Ragdoll unlocks Rapier sleep, sets sleepSynced, wakes on shot, and recovers from NaN quaternion
    g.toggleHostile(false)
    g.settings.corpseDuration = Infinity
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(4)
    g.select(1) // K-50
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    let reachedSleep = false
    for (let i = 0; i < 420; i++) {
      g.tick()
      const rag = g.bots[0].ragdoll
      if (rag && rag.isAsleep() && rag.sleepSynced) {
        reachedSleep = true
        break
      }
    }
    const sleepingRag = g.bots[0].ragdoll!
    const chestBody = sleepingRag.bones.get('chest')!.body
    const cp = chestBody.translation()
    g.player.setTranslation(new V(cp.x, 1.35, cp.z + 2.5), true)
    g.look()
    run(2)
    aim(new V(cp.x, cp.y, cp.z))
    g.key('Fire')
    run(1)
    g.release()
    const wokeOnShot = !sleepingRag.isAsleep() && !sleepingRag.sleepSynced
    const lv = chestBody.linvel()
    const shotMovedSleepingCorpse = Math.hypot(lv.x, lv.y, lv.z) > 0.3

    // Inject NaN quaternion into chest bone and verify full recovery
    chestBody.setRotation({ x: Number.NaN, y: 0, z: 0, w: 1 }, true)
    run(2)
    const recT = chestBody.translation()
    const recR = chestBody.rotation()
    const recV = chestBody.linvel()
    const nanQuatRecovered =
      Number.isFinite(recT.x + recT.y + recT.z) &&
      Number.isFinite(recR.x + recR.y + recR.z + recR.w) &&
      recR.x * recR.x + recR.y * recR.y + recR.z * recR.z + recR.w * recR.w > 0.5 &&
      Number.isFinite(recV.x + recV.y + recV.z)

    // 2. H3: Cached soldier geometries share BufferGeometry across identical (role, variant % 30)
    const sA = createSoldierTarget('rifleman', 2)
    const sB = createSoldierTarget('rifleman', 32)
    const meshA = sA.body.children.find((o) => 'isMesh' in o) as
      { geometry: { userData: Record<string, unknown> } } | undefined
    const meshB = sB.body.children.find((o) => 'isMesh' in o) as
      { geometry: { userData: Record<string, unknown> } } | undefined
    const soldierGeoShared =
      !!meshA &&
      !!meshB &&
      meshA.geometry === meshB.geometry &&
      meshA.geometry.userData.shared === true &&
      sA.vitalOverlay.head.material !== sB.vitalOverlay.head.material
    disposeSoldier(sA)
    disposeSoldier(sB)

    // 3. H8: surface() shares texture sources while isolating repeat & safe dispose; label() shares material
    const matA = surface(0xd95b1e, 'paint', 1, 1)
    const matB = surface(0x4d5963, 'paint', 2, 3)
    const surfaceSourceShared =
      matA.map!.source === matB.map!.source &&
      matA.normalMap!.source === matB.normalMap!.source &&
      matA.roughnessMap!.source === matB.roughnessMap!.source &&
      matA.map!.repeat.x === 1 &&
      matB.map!.repeat.x === 2 &&
      matB.map!.repeat.y === 3
    matA.map!.dispose()
    matA.normalMap!.dispose()
    matA.roughnessMap!.dispose()
    matA.dispose()
    const surfaceDisposeSafe = !!matB.map!.image && matB.map!.repeat.x === 2
    matB.map!.dispose()
    matB.normalMap!.dispose()
    matB.roughnessMap!.dispose()
    matB.dispose()

    const lblGroup = group(g.scene)
    const lbl1 = label(lblGroup, 'OSO  427  06', '#f2e8cf', 0, 0, 0, 1, 0.2)
    const lbl2 = label(lblGroup, 'OSO  427  06', '#f2e8cf', 1, 0, 0, 1, 0.2)
    const labelMatShared = lbl1.material === lbl2.material
    lblGroup.removeFromParent()

    // 4. H5: Simulation invariants (zero/NaN ray guard, prop catch disarms thrown, corpseDuration clamp, ballistics snapshot, rebuildSquad reset)
    g.reset()
    const unmutatedDir = new V(0, 0, 0)
    const zeroRayNull = g.ray(g.eye, unmutatedDir, 10) === null && unmutatedDir.lengthSq() === 0
    const nanRayNull = g.ray(g.eye, new V(Number.NaN, 0, -1), 10) === null
    const negLenRayNull = g.ray(g.eye, new V(0, 0, -1), -5) === null

    // Catching a mid-flight prop disarms `thrown`
    const prop = g.props[0]
    prop.body.setTranslation(new V(0, 1.35, 11.8), true)
    prop.body.setLinvel(new V(0, 0, 0), true)
    g.player.setTranslation(new V(0, 0.93, 14.3), true)
    run(2)
    prop.thrown = 1.1
    const propPos = prop.body.translation()
    aim(new V(propPos.x, propPos.y, propPos.z))
    g.key('KeyF')
    const caughtPropDisarmed = g.held === prop && prop.thrown === 0
    g.release()

    // Dynamic corpseDuration lowering respects elapsed corpseAge on un-detached dead bot without bypassing respawnTime
    g.reset()
    g.settings.corpseDuration = Infinity
    g.settings.respawnTime = 7.5
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(4)
    g.selectWeapon('k50')
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(310) // ~5.17s dead (still un-detached since respawnTime is 7.5s)
    const deadBeforeLower = !g.bots[0].anatomy.alive
    g.settings.corpseDuration = 4
    run(3)
    const expiredImmediatelyOnLower =
      deadBeforeLower &&
      !g.bots[0].anatomy.alive &&
      g.bots[0].corpseCleared &&
      !g.bots[0].ragdoll &&
      !g.bots[0].model.root.visible &&
      g.corpses.length === 0

    // Fast 4s respawnTime respawn preserves lastHit.anatomy dead snapshot during 4.6s ballistics window
    g.reset()
    g.settings.corpseDuration = 4
    g.settings.respawnTime = 4
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(4)
    g.selectWeapon('k50')
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(250) // 4.17s -> bot revived, still inside 4.6s ballistics window
    const ballisticsSnapshotPreserved =
      g.bots[0].anatomy.alive && !!g.lastHit?.anatomy && g.lastHit.anatomy.alive === false
    g.settings.respawnTime = 7.5

    // rebuildSquad resets SquadCoordinator blackboard
    g.squad.lastSeenTime = 42
    g.rebuildSquad('mixed')
    const squadResetOnRebuild = g.squad.lastSeenTime < 0

    // 5. H6: findBestCover pre-scoring prunes worse obstacles before hasLos while preserving preferFlank tall-cover break
    let prunedCalls = 0
    const tallCoverChoice = findBestCover(
      new V(5.2, 0.99, 4.3),
      new V(0, 1.5, 14.3),
      new Set<number>(),
      (from) => {
        prunedCalls++
        // Hide checks sit below y=1.42 (return false = hidden); peek checks sit >=1.45 (return true = clear LOS)
        return from.y >= 1.42
      },
      { preferFlank: true, flankSign: 1 },
    )
    const coverPreScored = tallCoverChoice !== null && prunedCalls < 18

    // 6. H9: Cooled wound, thermal stump & prop decal swap to shared cooled materials with emissiveIntensity === 0
    g.reset()
    g.settings.corpseDuration = Infinity
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(4)
    g.selectWeapon('x4') // X-4 Phaser
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    // Also scorch a barrel with phaser and apply thermal stump directly to verify stump reclamation + defaultMat restore
    const barrel = g.props.find((p) => p.isBarrel)!
    barrel.body.setTranslation(new V(-2.2, 0.52, 8.5), true)
    barrel.body.setLinvel(new V(0, 0, 0), true)
    run(8)
    const bp = barrel.body.translation()
    aim(new V(bp.x, bp.y, bp.z))
    g.key('Fire')
    run(1)
    g.release()
    const stumpMesh = g.bots[1].model.stumps.armR.children.find((o) => 'isMesh' in o) as unknown as {
      material: { emissiveIntensity: number }
      userData: { defaultMat: unknown }
    }
    const origStumpMat = stumpMesh.userData.defaultMat
    g.gore.applyThermalStump(g.bots[1].model.stumps.armR, 'thermal')
    // Run 260 ticks (4.33s > max 3.8s cooling duration)
    run(260)
    const goreAny = g.gore as unknown as {
      wounds: { tracks: { done: boolean; owned: boolean }[] }[]
      thermalStumps: unknown[]
    }
    const fxAny = g.fx as unknown as {
      propDecals: { ownedMat?: unknown; mesh: { material: { emissiveIntensity: number } } }[]
    }
    const woundsCooledReclaimed =
      goreAny.wounds.length > 0 && goreAny.wounds.every((w) => w.tracks.every((tr) => tr.done && !tr.owned))
    const stumpCooledReclaimed =
      goreAny.thermalStumps.length === 0 && stumpMesh.material.emissiveIntensity === 0
    g.gore.clearWoundsFor(g.bots[1].model.root)
    const stumpRestoredOnClear = stumpMesh.material === origStumpMat
    const propDecalCooledReclaimed =
      fxAny.propDecals.length > 0 &&
      fxAny.propDecals.every((pd) => pd.ownedMat === undefined && pd.mesh.material.emissiveIntensity === 0)

    // 7. H4: Audio lazy single-variant synthesis & non-finite AudioParam safety
    const offCtx = new OfflineAudioContext(2, 48000, 48000)
    const audio = new AudioFX()
    audio.start(offCtx)
    const bankAny = (
      audio as unknown as {
        bank?: {
          getSlot: (k: string, c: number, idx: number, s: (v: number) => Float32Array) => AudioBuffer
        }
      }
    ).bank!
    let synthCalls = 0
    const origGetSlot = bankAny.getSlot.bind(bankAny)
    bankAny.getSlot = (k, c, idx, synth) =>
      origGetSlot(k, c, idx, (v) => {
        synthCalls++
        return synth(v)
      })
    audio.saberDeflect(new V(0, 1.4, -1), false, false)
    const builtDeflectCount = synthCalls
    let audioParamSafe = true
    try {
      audio.setListener(new V(Number.NaN, 1, 0), new V(1, 0, 0))
      audio.updateContinuous(Number.NaN, {
        active: true,
        time: Number.NaN,
        bulletTimeBlend: Number.NaN,
        saberActive: false,
        saberMotion: Number.NaN,
        saberGuard: false,
        speederActive: true,
        speederSpeed: Number.NaN,
        speederBoost: Number.POSITIVE_INFINITY,
      })
      audio.updateContinuous(0.016, {
        active: true,
        time: 1.0,
        bulletTimeBlend: 0,
        saberActive: false,
        saberMotion: 0,
        saberGuard: false,
        speederActive: true,
        speederSpeed: Number.NEGATIVE_INFINITY,
        speederBoost: Number.NaN,
      })
      audio.play(0, -10, -1, Number.NaN, true)
      audio.play(0, -10, -1, Number.NaN, false)
      audio.grenadeBeep(true, new V(Number.POSITIVE_INFINITY, 0, 0))
    } catch {
      audioParamSafe = false
    }

    return {
      reachedSleep,
      wokeOnShot,
      shotMovedSleepingCorpse,
      nanQuatRecovered,
      soldierGeoShared,
      surfaceSourceShared,
      surfaceDisposeSafe,
      labelMatShared,
      zeroRayNull,
      nanRayNull,
      negLenRayNull,
      caughtPropDisarmed,
      expiredImmediatelyOnLower,
      ballisticsSnapshotPreserved,
      squadResetOnRebuild,
      coverPreScored,
      woundsCooledReclaimed,
      stumpCooledReclaimed,
      stumpRestoredOnClear,
      propDecalCooledReclaimed,
      builtDeflectCount,
      audioParamSafe,
    }
  })

  expect(results).toEqual({
    reachedSleep: true,
    wokeOnShot: true,
    shotMovedSleepingCorpse: true,
    nanQuatRecovered: true,
    soldierGeoShared: true,
    surfaceSourceShared: true,
    surfaceDisposeSafe: true,
    labelMatShared: true,
    zeroRayNull: true,
    nanRayNull: true,
    negLenRayNull: true,
    caughtPropDisarmed: true,
    expiredImmediatelyOnLower: true,
    ballisticsSnapshotPreserved: true,
    squadResetOnRebuild: true,
    coverPreScored: true,
    woundsCooledReclaimed: true,
    stumpCooledReclaimed: true,
    stumpRestoredOnClear: true,
    propDecalCooledReclaimed: true,
    builtDeflectCount: 1,
    audioParamSafe: true,
  })
})

test('hardening pass 2 invariants: NaN suppression guard, teleport collider sync, moving-prop decals, audio lifecycle, PostFX depth-resolve/clamping, nav rotation, spurt hygiene & ragdoll WASM batching', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const audioUrl = '/src/audio.ts'
    const navUrl = '/src/nav.ts'
    const postfxUrl = '/src/postfx.ts'
    const threeUrl = '/node_modules/three/build/three.module.js'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)
    const { TacticalNav }: typeof import('../src/nav') = await import(navUrl)
    const { PostFX }: typeof import('../src/postfx') = await import(postfxUrl)
    const T: typeof import('three') = await import(threeUrl)

    const g = await createSandbox()
    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }
    const aim = (pt: InstanceType<typeof V>) => {
      g.look()
      const d = pt.clone().sub(g.eye).normalize()
      g.yaw = Math.atan2(-d.x, -d.z)
      g.pitch = Math.asin(Math.max(-0.999, Math.min(0.999, d.y)))
      g.look()
    }

    // 1. H1: Collinear ray with float64 lengthSq > 1 never produces NaN suppression/skeleton collapse
    g.toggleHostile(true)
    const bot0 = g.bots[0]
    bot0.body.setTranslation(new V(0, 0.99, 5.3), true)
    run(2)
    const bp0 = bot0.body.translation()
    const targetPt = new V(bp0.x, bp0.y + 0.35, bp0.z)
    const origin0 = new V(bp0.x, bp0.y + 0.35, bp0.z + 6)
    // Unit-ish vector with lengthSq = 1 + 4e-16 so lengthSq - proj^2 is strictly negative
    const dirOver = targetPt
      .clone()
      .sub(origin0)
      .normalize()
      .multiplyScalar(1 + 2e-16)
    ;(
      g as unknown as {
        applyNearMissSuppression: (
          o: InstanceType<typeof V>,
          d: InstanceType<typeof V>,
          m: number,
          p: number,
        ) => void
      }
    ).applyNearMissSuppression(origin0, dirOver, 12, 1.0)
    run(2)
    bot0.model.root.updateMatrixWorld(true)
    const nanSuppressionSafe =
      Number.isFinite(bot0.ai.suppression) &&
      Number.isFinite(bot0.ai.flinchDuck) &&
      bot0.ai.suppression > 0 &&
      Number.isFinite(bot0.model.pelvis.position.y) &&
      bot0.model.root.matrixWorld.elements.every((v) => Number.isFinite(v))

    // 2. H2: Teleport collider sync & death respawn eye/prevAiming hygiene
    g.reset()
    g.toggleHostile(false)
    g.player.setTranslation(new V(8, 0.93, 4), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.look()
    ;(g as unknown as { prevAiming: boolean }).prevAiming = true
    g.health = 0
    g.tick()
    const capAfterDeath = g.capsule.translation()
    const deathRespawnSynced =
      Math.hypot(capAfterDeath.x, capAfterDeath.z - 14.3) < 0.05 &&
      Math.hypot(g.eye.x, g.eye.z - 14.3) < 0.05 &&
      (g as unknown as { prevAiming: boolean }).prevAiming === false

    const prop0 = g.props[0]
    prop0.body.setTranslation(new V(0, -10, 0), true)
    prop0.body.setRotation(new T.Quaternion().setFromAxisAngle(new V(0, 0, 1), Math.PI * 0.5), true)
    g.tick()
    const propColAfterOob = prop0.body.collider(0).translation()
    const propRotAfterOob = prop0.body.collider(0).rotation()
    const propOobColliderSynced =
      Math.hypot(propColAfterOob.x - prop0.home.x, propColAfterOob.z - prop0.home.z) < 0.05 &&
      propColAfterOob.y > 0 &&
      Math.abs(propRotAfterOob.w) > 0.999 &&
      Math.hypot(propRotAfterOob.x, propRotAfterOob.y, propRotAfterOob.z) < 0.01

    const bot1 = g.bots[1]
    bot1.body.setTranslation(new V(9, 0.99, 9), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    ;(g as unknown as { revive: (b: typeof bot1) => void }).revive(bot1)
    const botColAfterRevive = bot1.collider.translation()
    const botReviveColliderSynced =
      Math.hypot(botColAfterRevive.x - bot1.home.x, botColAfterRevive.z - bot1.home.z) < 0.05

    // 3. H3: Moving/displaced prop syncs prop.model from prop.body before decal projection
    g.reset()
    const barrel = g.props.find((p) => p.isBarrel)!
    barrel.body.setTranslation(new V(0, 0.53, 8.5), true)
    barrel.body.setLinvel(new V(0, 0, 0), true)
    barrel.body.setAngvel(new V(0, 0, 0), true)
    barrel.body.setRotation(new T.Quaternion(), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    // Intentionally leave barrel.model stale at barrel.home (>2.5m away) and do NOT call g.sync()
    const fxAny = g.fx as unknown as { propDecals: { mesh: { position: InstanceType<typeof V> } }[] }
    const decalsBefore = fxAny.propDecals.length
    g.select(1) // K-50 .50 BMG
    run(16)
    aim(new V(0, 0.53, 8.5))
    g.key('Fire')
    run(1)
    g.release()
    const entryDecal = fxAny.propDecals[decalsBefore]
    const movingPropDecalAccurate =
      !!entryDecal &&
      Math.hypot(barrel.model.position.x, barrel.model.position.z - 8.5) < 0.05 &&
      entryDecal.mesh.position.z > 0.3 &&
      Math.abs(entryDecal.mesh.position.x) < 0.15

    // 4. H4: AudioFX unified suspend/resume race & OS interruption state machine
    const makeFakeLiveCtx = (initialState: 'suspended' | 'running') => {
      const backing = new OfflineAudioContext(2, 48000, 48000)
      const listeners = new Set<() => void>()
      let state: 'suspended' | 'running' | 'interrupted' | 'closed' = initialState
      let resumeCalls = 0
      let suspendCalls = 0
      let pendingResumeResolve: (() => void) | null = null
      let pendingSuspendResolve: (() => void) | null = null
      let deferResume = false
      let deferSuspend = false
      let failResume = false
      const emitState = () => {
        for (const fn of [...listeners]) fn()
      }
      const ctx = {
        get state() {
          return state
        },
        get sampleRate() {
          return backing.sampleRate
        },
        get currentTime() {
          return backing.currentTime
        },
        get destination() {
          return backing.destination
        },
        createGain: () => backing.createGain(),
        createWaveShaper: () => backing.createWaveShaper(),
        createDynamicsCompressor: () => backing.createDynamicsCompressor(),
        createBiquadFilter: () => backing.createBiquadFilter(),
        createConvolver: () => backing.createConvolver(),
        createBuffer: (ch: number, len: number, sr: number) => backing.createBuffer(ch, len, sr),
        createBufferSource: () => backing.createBufferSource(),
        createOscillator: () => backing.createOscillator(),
        createStereoPanner: () => backing.createStereoPanner(),
        addEventListener: (type: string, fn: () => void) => {
          if (type === 'statechange') listeners.add(fn)
        },
        removeEventListener: (type: string, fn: () => void) => {
          if (type === 'statechange') listeners.delete(fn)
        },
        resume: () => {
          resumeCalls++
          if (failResume) return Promise.reject(new Error('device unavailable'))
          if (deferResume) {
            return new Promise<void>((res) => {
              pendingResumeResolve = () => {
                state = 'running'
                emitState()
                res()
              }
            })
          }
          state = 'running'
          emitState()
          return Promise.resolve()
        },
        suspend: () => {
          suspendCalls++
          if (deferSuspend) {
            return new Promise<void>((res) => {
              pendingSuspendResolve = () => {
                state = 'suspended'
                emitState()
                res()
              }
            })
          }
          state = 'suspended'
          emitState()
          return Promise.resolve()
        },
      }
      return {
        ctx: ctx as unknown as BaseAudioContext,
        setDeferResume: (v: boolean) => {
          deferResume = v
        },
        setDeferSuspend: (v: boolean) => {
          deferSuspend = v
        },
        setFailResume: (v: boolean) => {
          failResume = v
        },
        resolveResume: () => {
          const fn = pendingResumeResolve
          pendingResumeResolve = null
          fn?.()
        },
        resolveSuspend: () => {
          const fn = pendingSuspendResolve
          pendingSuspendResolve = null
          fn?.()
        },
        forceState: (next: 'suspended' | 'running' | 'interrupted' | 'closed') => {
          state = next
          emitState()
        },
        getCounts: () => ({ state, resumeCalls, suspendCalls, listenerCount: listeners.size }),
      }
    }

    const flushMicrotasks = async () => {
      for (let i = 0; i < 6; i++) await Promise.resolve()
    }

    // 4a: Pause during in-flight resume immediately mutes and suspends once resume resolves
    const fake1 = makeFakeLiveCtx('suspended')
    fake1.setDeferResume(true)
    const audio1 = new AudioFX()
    audio1.start(fake1.ctx)
    audio1.updateContinuous(0.016, {
      active: false,
      time: 0,
      bulletTimeBlend: 0,
      saberActive: false,
      saberMotion: 0,
      saberGuard: false,
    })
    fake1.resolveResume()
    await flushMicrotasks()
    const audioPauseDuringResume =
      fake1.getCounts().state === 'suspended' &&
      fake1.getCounts().suspendCalls === 1 &&
      (audio1 as unknown as { lastMasterGain: number }).lastMasterGain === 0

    // 4b: Quick resume during in-flight suspend hands off to resume when suspend settles
    const fake2 = makeFakeLiveCtx('running')
    const audio2 = new AudioFX()
    audio2.start(fake2.ctx)
    fake2.setDeferSuspend(true)
    ;(
      audio2 as unknown as { wantSuspended: boolean; suspendLiveContext: (c: BaseAudioContext) => void }
    ).wantSuspended = true
    ;(audio2 as unknown as { suspendLiveContext: (c: BaseAudioContext) => void }).suspendLiveContext(
      fake2.ctx,
    )
    audio2.start() // user clicks resume while suspend is in flight
    fake2.resolveSuspend()
    await flushMicrotasks()
    const audioResumeDuringSuspend =
      fake2.getCounts().state === 'running' && fake2.getCounts().resumeCalls >= 1

    // 4c: OS interrupted -> suspended auto-recovers only after leaving interrupted
    const fake3 = makeFakeLiveCtx('running')
    const audio3 = new AudioFX()
    audio3.start(fake3.ctx)
    const beforeInterruptResumes = fake3.getCounts().resumeCalls
    fake3.forceState('interrupted')
    const ignoredDuringInterrupt = fake3.getCounts().resumeCalls === beforeInterruptResumes
    fake3.forceState('suspended')
    await flushMicrotasks()
    const recoveredAfterInterrupt =
      ignoredDuringInterrupt &&
      fake3.getCounts().resumeCalls === beforeInterruptResumes + 1 &&
      fake3.getCounts().state === 'running'

    // 4d: In-flight resume does not burn retry slots; auto-resume retries stay capped & listener detaches on re-init
    fake3.setDeferResume(true)
    ;(audio3 as unknown as { lastResumeAttemptMs: number }).lastResumeAttemptMs = -1e9
    fake3.forceState('suspended')
    const attemptsWhilePendingStart = (audio3 as unknown as { autoResumeAttempts: number }).autoResumeAttempts
    for (let i = 0; i < 6; i++) {
      ;(audio3 as unknown as { lastResumeAttemptMs: number }).lastResumeAttemptMs = -1e9
      audio3.updateContinuous(0.016, {
        active: true,
        time: i,
        bulletTimeBlend: 0,
        saberActive: false,
        saberMotion: 0,
        saberGuard: false,
      })
    }
    const inFlightDidNotBurnRetries =
      attemptsWhilePendingStart === 1 &&
      (audio3 as unknown as { autoResumeAttempts: number }).autoResumeAttempts === 1
    fake3.resolveResume()
    await flushMicrotasks()
    fake3.setDeferResume(false)
    fake3.setFailResume(true)
    const beforeFailResumes = fake3.getCounts().resumeCalls
    ;(audio3 as unknown as { lastResumeAttemptMs: number }).lastResumeAttemptMs = -1e9
    fake3.forceState('suspended')
    await flushMicrotasks()
    for (let i = 0; i < 10; i++) {
      ;(audio3 as unknown as { lastResumeAttemptMs: number }).lastResumeAttemptMs = -1e9
      audio3.updateContinuous(0.016, {
        active: true,
        time: i,
        bulletTimeBlend: 0,
        saberActive: false,
        saberMotion: 0,
        saberGuard: false,
      })
      await flushMicrotasks()
    }
    const failResumes = fake3.getCounts().resumeCalls - beforeFailResumes
    const retriesCapped = inFlightDidNotBurnRetries && failResumes === 4
    const fake4 = makeFakeLiveCtx('running')
    audio3.start(fake4.ctx)
    const oldListenerDetached = fake3.getCounts().listenerCount === 0

    // 5. H6 & H7: PostFX skips MSAA depth resolves, guards maxSamples, clamps to maxTargetSize & survives lost context
    const testCanvas = document.createElement('canvas')
    const testRenderer = new T.WebGLRenderer({ canvas: testCanvas, antialias: false })
    const post = new PostFX(testRenderer)
    const postAny = post as unknown as {
      sceneTarget: InstanceType<typeof T.WebGLRenderTarget>
      bloomA: InstanceType<typeof T.WebGLRenderTarget>
      bloomB: InstanceType<typeof T.WebGLRenderTarget>
      isSoftware: boolean
      maxTargetSize: number
      allocateTargets: (w: number, h: number) => void
    }
    const postNoDepthResolve =
      postAny.sceneTarget.resolveDepthBuffer === false && postAny.sceneTarget.resolveStencilBuffer === false
    postAny.maxTargetSize = 2048
    post.resize(3840, 2160, 1.5)
    const postClampedSize = postAny.sceneTarget.width === 2048 && postAny.sceneTarget.height === 1152
    post.resize(1280, 720, Number.NaN)
    const postNanDprSafe = postAny.sceneTarget.width === 1280 && postAny.sceneTarget.height === 720
    const origCaps = testRenderer.capabilities.maxSamples
    testRenderer.capabilities.maxSamples = 0
    postAny.isSoftware = false
    post.resize(640, 360, 1, true)
    const postZeroMaxSamplesSafe = postAny.sceneTarget.samples === 0
    testRenderer.capabilities.maxSamples = origCaps
    const gl = testRenderer.getContext()
    const origIsLost = gl.isContextLost.bind(gl)
    gl.isContextLost = () => true
    post.refreshCapabilities()
    const postLostContextGuard = post.getMaxTargetSize() === 2048
    gl.isContextLost = origIsLost
    postAny.sceneTarget.dispose()
    postAny.bloomA.dispose()
    postAny.bloomB.dispose()
    testRenderer.dispose()

    // 6. H8: TacticalNav angled barrier #3 matches physical +yaw collider and cover hide spots
    const nav = new TacticalNav()
    const navAngledBarrierFixed =
      !nav.isWalkable(9.5, -9.5) &&
      !nav.isWalkable(6.5, -7.5) &&
      nav.isWalkable(7.29, -9.66) &&
      nav.isWalkable(8.71, -7.98)

    // 7. H9: GoreSystem spurt hygiene (hidden-ancestor prune & clearWoundsFor ordering)
    g.reset()
    const goreAny = g.gore as unknown as { spurts: unknown[] }
    const spurtBot = g.bots[0]
    spurtBot.model.headgear.visible = true
    g.gore.attachDetailedWound(spurtBot.model.headgear, {
      kind: 'armor_melt',
      localPos: new V(0, 0.08, 0.12),
      localNormal: new V(0, 0, 1),
    })
    const spurtAdded1 = goreAny.spurts.length === 1
    spurtBot.model.headgear.visible = false
    g.gore.update(0.016)
    const spurtPrunedOnHiddenAncestor = spurtAdded1 && goreAny.spurts.length === 0

    spurtBot.model.headgear.visible = true
    g.gore.attachDetailedWound(spurtBot.model.headgear, {
      kind: 'armor_melt',
      localPos: new V(0, 0.08, 0.12),
      localNormal: new V(0, 0, 1),
    })
    const spurtAdded2 = goreAny.spurts.length === 1
    g.gore.clearWoundsFor(spurtBot.model.root)
    const spurtClearedImmediately = spurtAdded2 && goreAny.spurts.length === 0

    // 8. H10: Ragdoll.update() single-pass WASM snapshot + batched setAngvel flush
    g.reset()
    g.toggleHostile(false)
    g.settings.corpseDuration = Infinity
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(4)
    g.select(1)
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    const rag = g.bots[0].ragdoll!
    let wasmVecCalls = 0
    let setAngvelCalls = 0
    const restores: (() => void)[] = []
    for (const bone of rag.bones.values()) {
      const body = bone.body as unknown as Record<string, (...args: unknown[]) => unknown>
      for (const m of ['translation', 'rotation', 'linvel', 'angvel', 'setAngvel']) {
        const orig = body[m].bind(body)
        body[m] = (...args: unknown[]) => {
          wasmVecCalls++
          if (m === 'setAngvel') setAngvelCalls++
          return orig(...args)
        }
        restores.push(() => {
          body[m] = orig
        })
      }
    }
    rag.update(1 / 60)
    for (const r of restores) r()
    // 11 awake bones: 44 snapshot reads + <=7 batched setAngvel writes (previously 88-110 calls, 12 setAngvel)
    const ragdollWasmBatched = wasmVecCalls <= 55 && setAngvelCalls <= 7

    return {
      nanSuppressionSafe,
      deathRespawnSynced,
      propOobColliderSynced,
      botReviveColliderSynced,
      movingPropDecalAccurate,
      audioPauseDuringResume,
      audioResumeDuringSuspend,
      recoveredAfterInterrupt,
      retriesCapped,
      oldListenerDetached,
      postNoDepthResolve,
      postClampedSize,
      postNanDprSafe,
      postZeroMaxSamplesSafe,
      postLostContextGuard,
      navAngledBarrierFixed,
      spurtPrunedOnHiddenAncestor,
      spurtClearedImmediately,
      ragdollWasmBatched,
    }
  })

  expect(results).toEqual({
    nanSuppressionSafe: true,
    deathRespawnSynced: true,
    propOobColliderSynced: true,
    botReviveColliderSynced: true,
    movingPropDecalAccurate: true,
    audioPauseDuringResume: true,
    audioResumeDuringSuspend: true,
    recoveredAfterInterrupt: true,
    retriesCapped: true,
    oldListenerDetached: true,
    postNoDepthResolve: true,
    postClampedSize: true,
    postNanDprSafe: true,
    postZeroMaxSamplesSafe: true,
    postLostContextGuard: true,
    navAngledBarrierFixed: true,
    spurtPrunedOnHiddenAncestor: true,
    spurtClearedImmediately: true,
    ragdollWasmBatched: true,
  })
})

test('realistic torso degradation (recessed non-protruding cavity, 3-stage wear) and ballistic helmet health, cracking, and crumbling without ping-off', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const soldierUrl = '/src/soldier.ts'
    const anatomyUrl = '/src/anatomy.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { ROLE_ORDER }: typeof import('../src/soldier') = await import(soldierUrl)
    const { raycastAnatomy }: typeof import('../src/anatomy') = await import(anatomyUrl)
    const g = await createSandbox()

    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }
    const aim = (pt: InstanceType<typeof V>) => {
      const v = pt.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    const shoot = (pt: InstanceType<typeof V>, weapon: Parameters<typeof g.selectWeapon>[0], wait = 10) => {
      g.selectWeapon(weapon)
      g.attack = g.switchTime = 0
      aim(pt)
      g.key('Fire')
      run(1)
      g.release()
      run(wait)
    }
    const moveToSeeZone = (bot: (typeof g.bots)[0], targetPt: InstanceType<typeof V>, wantZone: string) => {
      bot.model.root.updateMatrixWorld(true)
      for (const dist of [1.4, 2.0, 0.95]) {
        for (let k = 0; k < 16; k++) {
          const ang = (k / 16) * Math.PI * 2
          g.player.setTranslation(
            new V(targetPt.x + Math.cos(ang) * dist, 0.93, targetPt.z + Math.sin(ang) * dist),
            true,
          )
          g.look()
          aim(targetPt)
          const d = targetPt.clone().sub(g.eye).normalize()
          const h = raycastAnatomy(
            g.eye,
            d,
            20,
            bot.model,
            bot.anatomy,
            g.effectiveVitalGrace(),
            g.effectiveHeadGrace(),
            false,
            true,
          )
          if (h?.zone === wantZone && !g.ray(g.eye, d, h.distance)) return true
        }
      }
      return false
    }

    // 1. Mathematical geometry invariant across EVERY soldier role:
    //    `openChest` cavity lining MUST sit strictly recessed INSIDE the torso front plane (ZERO outward cube protrusion!).
    let allCavitiesStrictlyRecessed = true
    for (const role of ROLE_ORDER) {
      g.rebuildSquad(role)
      const hs = role === 'heavy' ? 1.09 : role === 'recon' ? 0.96 : 1
      const torsoFrontZ = 0.1525 * hs
      const openChest = g.bots[0].model.openChest
      openChest.visible = true
      openChest.updateMatrixWorld(true)
      let maxZ = -Infinity
      openChest.traverse((o) => {
        const meshObj = o as unknown as {
          isMesh?: boolean
          geometry?: { computeBoundingBox(): void; boundingBox?: { max: { z: number } } }
        }
        if (meshObj.isMesh && meshObj.geometry) {
          meshObj.geometry.computeBoundingBox()
          const z = meshObj.geometry.boundingBox?.max.z
          if (typeof z === 'number' && z > maxZ) maxZ = z
        }
      })
      if (!Number.isFinite(maxZ) || maxZ + openChest.position.z >= torsoFrontZ) {
        allCavitiesStrictlyRecessed = false
      }
    }

    // 2. Progressive torso degradation:
    //    - VX-07 5.56mm degrades torso from Stage 0 -> Stage 1 (torn cloth) after sustained hits, NEVER blowing a Stage 2 .50-cal hollow!
    g.rebuildSquad('recon')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)
    shoot(new V(0.18, 1.32, 6.3), 'vx07', 6) // 1st 5.56mm torso hit -> Stage 0 (76 integrity)
    const vxHit1Stage0 = g.bots[0].anatomy.torsoStage === 0 && g.bots[0].model.torsoIntact.visible
    shoot(new V(-0.18, 1.32, 6.3), 'vx07', 6) // 2nd 5.56mm torso hit -> Stage 1 torn/damaged (52 integrity)
    const vxHit2Stage1 =
      g.bots[0].anatomy.torsoStage === 1 &&
      !g.bots[0].model.torsoIntact.visible &&
      g.bots[0].model.torsoDamaged.visible &&
      !g.bots[0].model.torsoRuptured.visible
    // Dumping 3 more 5.56mm hits keeps torso at Stage 1 without faking a .50 BMG chest cavity
    for (let i = 0; i < 3; i++) shoot(new V(0.18, 1.3, 6.3), 'vx07', 6)
    const vxNeverFakeCavity = g.bots[0].anatomy.torsoStage === 1 && !g.bots[0].anatomy.chestRuptured

    // 3. K-50 .50 BMG on Heavy Breacher: ruptures chest into Stage 2 recessed cavity + breached plate carrier framing the hole!
    g.rebuildSquad('heavy')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)
    shoot(new V(0, 1.37, 6.3), 'k50', 8)
    const heavyK50RecessedAndBreached =
      !g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.torsoStage === 2 &&
      g.bots[0].anatomy.chestRuptured &&
      !g.bots[0].model.torsoIntact.visible &&
      g.bots[0].model.torsoRuptured.visible &&
      g.bots[0].model.openChest.visible &&
      !g.bots[0].model.plateIntact.visible &&
      !g.bots[0].model.plateDamaged.visible &&
      g.bots[0].model.plateBreached.visible

    // 4. X-4 Phaser: first lethal hit kills cleanly at Stage 0; sustained post-mortem thermal pulses degrade Stage 1 -> Stage 2 charred cavity!
    g.rebuildSquad('recon')
    g.reset()
    g.settings.corpseDuration = 30
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)
    shoot(new V(0, 1.37, 6.3), 'x4', 6)
    const phaserKillCleanStage0 = !g.bots[0].anatomy.alive && g.bots[0].anatomy.torsoStage === 0
    run(85)
    for (let i = 0; i < 4; i++) {
      g.bots[0].model.root.updateMatrixWorld(true)
      const corpseChest = new V(0, 0.28, 0.02).applyMatrix4(g.bots[0].model.body.matrixWorld)
      g.selectWeapon('x4')
      if (!moveToSeeZone(g.bots[0], corpseChest, 'vitals')) moveToSeeZone(g.bots[0], corpseChest, 'torso')
      shoot(corpseChest, 'x4', 6)
    }
    const phaserSustainedBurnCavity =
      g.bots[0].anatomy.torsoStage === 2 &&
      g.bots[0].anatomy.chestRuptured &&
      g.bots[0].model.torsoRuptured.visible

    // 5. Realistic weapon-vs-helmet matrix & NO intact ping-off:
    //    - Rifleman (NIJ IIIA, 45 HP, pen 0.85): 5.56mm (0.9) penetrates & kills cleanly, helmet stays strapped on (NO ping-off)!
    g.rebuildSquad('rifleman')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)
    const piecesBeforeRifle = (g.gore as unknown as { pieces: unknown[] }).pieces.length
    shoot(new V(0, 1.78, 6.3), 'vx07', 8)
    const riflemanPenetratedHelmetStaysOn =
      !g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.headIntact &&
      g.bots[0].anatomy.headgearOn &&
      (g.bots[0].model.headgear.visible || g.bots[0].model.headgearDamaged.visible) &&
      // Only the dropped rifle spawns as an equipment piece (never a flying helmet!)
      (g.gore as unknown as { pieces: unknown[] }).pieces.length === piecesBeforeRifle + 1

    //    - Grenadier (ECH rifle-rated, 55 HP, pen 1.15): VX-07 cracks on shot 1, crumbles into shards on shot 2, kills on shot 3!
    g.rebuildSquad('grenadier')
    g.reset()
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)
    const piecesBeforeGren = (g.gore as unknown as { pieces: unknown[] }).pieces.length
    const gibsBeforeGren = (g.gore as unknown as { gibCount: number }).gibCount
    shoot(new V(0, 1.78, 6.3), 'vx07', 6)
    const grenadierShot1Cracked =
      g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.helmetHp === 21 &&
      !g.bots[0].model.headgear.visible &&
      g.bots[0].model.headgearDamaged.visible
    shoot(new V(0, 1.78, 6.3), 'vx07', 6)
    const grenadierShot2Crumbled =
      g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.helmetHp === 0 &&
      !g.bots[0].anatomy.headgearOn &&
      !g.bots[0].model.headgear.visible &&
      !g.bots[0].model.headgearDamaged.visible &&
      (g.gore as unknown as { pieces: unknown[] }).pieces.length === piecesBeforeGren &&
      (g.gore as unknown as { gibCount: number }).gibCount > gibsBeforeGren
    shoot(new V(0, 1.78, 6.3), 'vx07', 6)
    const grenadierShot3Killed = !g.bots[0].anatomy.alive

    //    - Post-mortem helmet protection: killing a Heavy Breacher via heart shot leaves helmet intact,
    //      and post-mortem 5.56mm headshots wear down & crumble the corpse's helmet instead of ignoring it!
    g.rebuildSquad('heavy')
    g.reset()
    g.settings.corpseDuration = 30
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.3), true)
    run(4)
    shoot(new V(0, 1.37, 6.3), 'k50', 95) // K-50 heart kill -> helmet still 85/85 on corpse
    const corpseHelmetIntactStart = g.bots[0].anatomy.helmetHp === 85 && g.bots[0].anatomy.headgearOn
    const shootCorpseHead = () => {
      g.bots[0].model.root.updateMatrixWorld(true)
      const pt = new V(0, 0.19, 0.03).applyMatrix4(g.bots[0].model.head.matrixWorld)
      g.selectWeapon('vx07')
      moveToSeeZone(g.bots[0], pt, 'head')
      shoot(pt, 'vx07', 8)
    }
    shootCorpseHead()
    const corpseHelmetWorn = g.bots[0].anatomy.helmetHp === 51 && g.bots[0].anatomy.headgearOn
    shootCorpseHead()
    shootCorpseHead()
    const corpseHelmetCrumbled = g.bots[0].anatomy.helmetHp === 0 && !g.bots[0].anatomy.headgearOn

    //    - Revive restores torsoStage=0, torsoIntact=true, headgear=true, headgearDamaged=false, plateBreached=false!
    g.reset()
    const cleanAfterReset =
      g.bots[0].anatomy.torsoStage === 0 &&
      g.bots[0].anatomy.torsoIntegrity === 100 &&
      g.bots[0].model.torsoIntact.visible &&
      !g.bots[0].model.torsoDamaged.visible &&
      !g.bots[0].model.torsoRuptured.visible &&
      !g.bots[0].model.openChest.visible &&
      !g.bots[0].model.plateBreached.visible &&
      g.bots[0].model.headgear.visible &&
      !g.bots[0].model.headgearDamaged.visible

    return {
      allCavitiesStrictlyRecessed,
      vxHit1Stage0,
      vxHit2Stage1,
      vxNeverFakeCavity,
      heavyK50RecessedAndBreached,
      phaserKillCleanStage0,
      phaserSustainedBurnCavity,
      riflemanPenetratedHelmetStaysOn,
      grenadierShot1Cracked,
      grenadierShot2Crumbled,
      grenadierShot3Killed,
      corpseHelmetIntactStart,
      corpseHelmetWorn,
      corpseHelmetCrumbled,
      cleanAfterReset,
    }
  })

  expect(results).toEqual({
    allCavitiesStrictlyRecessed: true,
    vxHit1Stage0: true,
    vxHit2Stage1: true,
    vxNeverFakeCavity: true,
    heavyK50RecessedAndBreached: true,
    phaserKillCleanStage0: true,
    phaserSustainedBurnCavity: true,
    riflemanPenetratedHelmetStaysOn: true,
    grenadierShot1Cracked: true,
    grenadierShot2Crumbled: true,
    grenadierShot3Killed: true,
    corpseHelmetIntactStart: true,
    corpseHelmetWorn: true,
    corpseHelmetCrumbled: true,
    cleanAfterReset: true,
  })
})

test('P-42 Lancet experimental HV-AP pistol: high capacity, defeats any armor, tiny pinholes, and penetrates barriers & squads', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const impactsUrl = '/src/impacts.ts'
    const { createSandbox, V, R }: typeof import('./harness') = await import(harnessUrl)
    const { resolveSurfaceImpact }: typeof import('../src/impacts') = await import(impactsUrl)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function shoot(target: InstanceType<typeof V>) {
      aim(target)
      g.key('Fire')
      run(1)
      g.release()
      run(10)
    }

    // 1. High-capacity pistol slot (Digit2 -> Sidearms -> p42), 60-round mag, semi-auto latch, crisp reload
    g.reset()
    g.key('Digit2')
    run(16)
    const equippedWeapon = g.weaponId
    const gunCode = g.currentFirearm().code
    const magCapacity = g.ammo
    aim(new V(0, 1.5, -10))
    g.key('Fire')
    run(15) // Holding trigger only fires 1 semi-auto shot
    const semiAutoAmmoAfterHold = g.ammo
    g.release()
    g.key('KeyR')
    run(75) // 1.05s pistol reload completes
    const reloadedMag = g.ammo

    // 2. Defeats Heavy Breacher Level IV chest plate in 1 accurate heart-core shot (clean pinhole, no plate shatter or chest cave-in)
    g.rebuildSquad('heavy')
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.key('Digit2')
    run(16)
    shoot(new V(0, 1.37, 5.3))
    const heavyPlatePiercedKill = !g.bots[0].anatomy.alive && g.kills === 1
    const heavyChestIntact =
      !g.bots[0].anatomy.chestRuptured &&
      g.bots[0].anatomy.torsoStage === 0 &&
      !g.bots[0].model.openChest.visible
    const heavyPlateStillMounted =
      g.bots[0].model.plateIntact.visible && !g.bots[0].model.plateDamaged.visible
    const heavyPlateArmorPiercedReport = !!g.lastHit?.armorPierced && g.hitCallout.includes('ARMOR PIERCED')

    // 3. Defeats Heavy Breacher ballistic helmet in 1 headshot (head stays intact 11-bone ragdoll, clean pinhole through helmet)
    g.rebuildSquad('heavy')
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.key('Digit2')
    run(16)
    shoot(new V(0, 1.78, 5.3))
    const heavyHelmetPiercedKill = !g.bots[0].anatomy.alive
    const heavyHeadIntact11Bones = g.bots[0].anatomy.headIntact && g.bots[0].ragdoll?.bones.size === 11
    const heavyHelmetKeptOnHead = g.bots[0].anatomy.headgearOn && g.bots[0].model.headgear.visible
    const heavyHelmetPiercedReport = !!g.lastHit?.armorPierced && g.hitCallout.includes('ARMOR PIERCED')

    // 4. Precision reward (razor-tight vitalGrace): off-center chest hit misses vital core & clots; limb shots never sever
    g.rebuildSquad('recon')
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.key('Digit2')
    run(16)
    // Vital core half-width is 0.11m; aiming at x=0.14 is 0.03m outside vital core -> must NOT kill!
    shoot(new V(0.14, 1.37, 5.3))
    const offCenterClottedAlive = g.bots[0].anatomy.alive && g.bots[0].anatomy.clotCount === 1
    const p42WoundNode = g.bots[0].model.body.children[g.bots[0].model.body.children.length - 1]
    const p42WoundKind = p42WoundNode.userData.woundKind
    const p42HasTinyExit =
      !!p42WoundNode.userData.hasExit && p42WoundNode.userData.exitKind === 'bullet_pinhole'
    const p42EntryW = p42WoundNode.children[0].scale.x
    // Compare pinhole wound size against 5.56mm VX-07 entry wound on the next bot
    g.selectWeapon('vx07')
    run(16)
    g.bots[1].body.setTranslation(new V(0, 0.99, 5.3), true)
    g.bots[0].body.setTranslation(new V(6, 0.99, 5.3), true)
    run(4)
    shoot(new V(0.21, 1.37, 5.3))
    const vxWoundNode = g.bots[1].model.body.children[g.bots[1].model.body.children.length - 1]
    const vxEntryW = vxWoundNode.children[0].scale.x
    const pinholeSmallerThanCarbine = p42EntryW < vxEntryW * 0.65

    // Verify P-42 surface decal scale is dramatically smaller than VX-07 & K-50
    const p42ConcreteScale = resolveSurfaceImpact('p42', 'concrete', 0.42).scaleX
    const vxConcreteScale = resolveSurfaceImpact('vx07', 'concrete', 0.85).scaleX
    const tinySurfaceDecal = p42ConcreteScale < vxConcreteScale * 0.6

    // Repeated arm shots never dismember
    g.rebuildSquad('recon')
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(5)
    g.key('Digit2')
    run(16)
    for (let i = 0; i < 6; i++) shoot(new V(-0.36, 1.26, 5.3))
    const limbNeverSevered = !g.bots[0].anatomy.severed.armR && g.bots[0].anatomy.alive

    // 5. Concrete Jersey barrier penetration: K-50 is blocked by a 0.72m barrier, P-42 punches straight through & kills armored Heavy behind it!
    g.rebuildSquad('heavy')
    g.bots[0].body.setTranslation(new V(0, 0.99, 4.3), true)
    const jerseyBarrier = g.world.createCollider(
      R.ColliderDesc.cuboid(2, 1.6, 0.36).setTranslation(0, 1.2, 8.5),
    )
    run(4)
    g.selectWeapon('k50') // K-50 .50 BMG blocked by concrete barrier
    run(16)
    shoot(new V(0, 1.37, 4.3))
    const k50BlockedByBarrier = g.bots[0].anatomy.alive

    g.key('Digit2') // P-42 punches cleanly through 0.72m concrete barrier + Level IV plate!
    run(34) // Clear K-50 0.54s fireInterval + switch draw
    shoot(new V(0, 1.37, 4.3))
    const p42PiercedBarrierAndArmor =
      !g.bots[0].anatomy.alive &&
      g.lastShotBarrierPierces >= 1 &&
      !!g.lastHit?.barrierPierced &&
      !!g.lastHit?.armorPierced &&
      g.hitCallout.includes('BARRIER PIERCED')
    g.world.removeCollider(jerseyBarrier, true)

    // 6. Penetrates dynamic crate (1.22m) + steel barrel (0.76m) stacked in front of a soldier AND attaches entry+exit decals on both props!
    g.rebuildSquad('rifleman')
    g.key('Digit2')
    run(16)
    g.bots[0].body.setTranslation(new V(0, 0.99, 3.8), true)
    const crate = g.props.find((p) => !p.isBarrel)!
    const barrel = g.props.find((p) => p.isBarrel)!
    crate.body.setTranslation(new V(0, 1.45, 9.6), true)
    crate.body.setLinvel(new V(), true)
    barrel.body.setTranslation(new V(0, 1.45, 7.2), true)
    barrel.body.setLinvel(new V(), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    run(1)
    const crateDecalsBefore = crate.model.children.length
    const barrelDecalsBefore = barrel.model.children.length
    shoot(new V(0, 1.37, 3.8))
    const piercedTwoPropsAndKilled =
      !g.bots[0].anatomy.alive && !!g.lastHit?.barrierPierced && g.lastShotBarrierPierces >= 2
    const propEntryExitDecalsPlaced =
      crate.model.children.length >= crateDecalsBefore + 2 &&
      barrel.model.children.length >= barrelDecalsBefore + 2

    // 7. Penetrates a full 3.0m wide steel shipping container AND skewers 2 lined-up soldiers behind a concrete barrier!
    g.rebuildSquad('rifleman')
    const containerBlock = g.world.createCollider(
      R.ColliderDesc.cuboid(3.5, 1.45, 1.5).setTranslation(0, 1.45, 8.5),
    )
    g.bots[0].body.setTranslation(new V(0, 0.99, 4.0), true)
    g.bots[1].body.setTranslation(new V(0, 0.99, 1.8), true)
    for (let i = 2; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(12 + i, 0.99, -12), true)
    run(4)
    g.key('Digit2')
    run(16)
    const killsBeforeMulti = g.kills
    shoot(new V(0, 1.37, 4.0))
    const piercedContainerAndDoubleKill =
      !g.bots[0].anatomy.alive &&
      !g.bots[1].anatomy.alive &&
      g.kills - killsBeforeMulti === 2 &&
      g.lastShotBarrierPierces >= 1 &&
      g.hitCallout.includes('MULTI-KILL')
    g.world.removeCollider(containerBlock, true)

    // 8. Safety bounds: ground floor stops shots cleanly, and ultra-thick 10m solid block (>8.5m budget) stops round
    g.rebuildSquad('recon')
    g.key('Digit2')
    run(16)
    aim(new V(0, 0, 11.5))
    g.key('Fire')
    run(1)
    g.release()
    const groundStoppedShot = g.lastShotBarrierPierces === 0

    g.bots[0].body.setTranslation(new V(0, 0.99, -1.5), true)
    const bunkerSlab = g.world.createCollider(R.ColliderDesc.cuboid(3, 2, 5.0).setTranslation(0, 1.5, 6.0))
    run(4)
    shoot(new V(0, 1.37, -1.5))
    const thickSlabStoppedShot = g.bots[0].anatomy.alive && g.lastShotBarrierPierces === 0
    g.world.removeCollider(bunkerSlab, true)

    return {
      equippedWeapon,
      gunCode,
      magCapacity,
      semiAutoAmmoAfterHold,
      reloadedMag,
      heavyPlatePiercedKill,
      heavyChestIntact,
      heavyPlateStillMounted,
      heavyPlateArmorPiercedReport,
      heavyHelmetPiercedKill,
      heavyHeadIntact11Bones,
      heavyHelmetKeptOnHead,
      heavyHelmetPiercedReport,
      offCenterClottedAlive,
      p42WoundKind,
      p42HasTinyExit,
      pinholeSmallerThanCarbine,
      tinySurfaceDecal,
      limbNeverSevered,
      k50BlockedByBarrier,
      p42PiercedBarrierAndArmor,
      piercedTwoPropsAndKilled,
      propEntryExitDecalsPlaced,
      piercedContainerAndDoubleKill,
      groundStoppedShot,
      thickSlabStoppedShot,
    }
  })

  expect(results).toEqual({
    equippedWeapon: 'p42',
    gunCode: 'P-42 LANCET',
    magCapacity: 60,
    semiAutoAmmoAfterHold: 59,
    reloadedMag: 60,
    heavyPlatePiercedKill: true,
    heavyChestIntact: true,
    heavyPlateStillMounted: true,
    heavyPlateArmorPiercedReport: true,
    heavyHelmetPiercedKill: true,
    heavyHeadIntact11Bones: true,
    heavyHelmetKeptOnHead: true,
    heavyHelmetPiercedReport: true,
    offCenterClottedAlive: true,
    p42WoundKind: 'bullet_pinhole',
    p42HasTinyExit: true,
    pinholeSmallerThanCarbine: true,
    tinySurfaceDecal: true,
    limbNeverSevered: true,
    k50BlockedByBarrier: true,
    p42PiercedBarrierAndArmor: true,
    piercedTwoPropsAndKilled: true,
    propEntryExitDecalsPlaced: true,
    piercedContainerAndDoubleKill: true,
    groundStoppedShot: true,
    thickSlabStoppedShot: true,
  })
})

test('stacked weapon groups, freed C key, universal Melee & Arc Conduit, and configurable opponent respawnTime', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const weaponsUrl = '/src/weapons.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { WEAPON_GROUPS, WEAPON_ORDER }: typeof import('../src/weapons') = await import(weaponsUrl)
    const g = await createSandbox()

    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }
    const aim = (pt: InstanceType<typeof V>) => {
      const v = pt.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    const countBodies = () => {
      let n = 0
      g.world.forEachRigidBody(() => n++)
      return n
    }

    // 1. KeyC is completely freed up (does NOT change archetype or weapon) & redundant Monoblade is removed
    g.reset()
    const archBeforeC = g.archetype.id
    const weaponBeforeC = g.weaponId
    g.key('KeyC')
    g.release()
    const cKeyFreed = g.archetype.id === archBeforeC && g.weaponId === weaponBeforeC
    const noMonoblade = !(WEAPON_ORDER as readonly string[]).includes('blade')
    const groupLayout = WEAPON_GROUPS.map((grp) => ({ key: grp.key, id: grp.id, weapons: [...grp.weapons] }))

    // 2. Number keys select weapon groups & tapping the same number cycles stacked weapons; slots remember last selection
    const seq: string[] = [g.weaponId]
    g.key('Digit1') // vx07 -> k50
    seq.push(g.weaponId)
    g.key('Digit1') // k50 -> sr01
    seq.push(g.weaponId)
    g.key('Digit1') // sr01 -> vx07
    seq.push(g.weaponId)
    g.key('Digit2') // p42
    seq.push(g.weaponId)
    g.key('Digit2') // single-weapon slot stays p42
    seq.push(g.weaponId)
    g.key('Digit3') // sg12
    seq.push(g.weaponId)
    g.key('Digit4') // saber
    seq.push(g.weaponId)
    g.key('Digit4') // katana
    seq.push(g.weaponId)
    g.key('Digit4') // breacher
    seq.push(g.weaponId)
    g.key('Digit4') // wraps -> saber
    seq.push(g.weaponId)
    g.key('Digit4') // -> katana (remembered in slot 4!)
    g.key('Digit5') // m90
    seq.push(g.weaponId)
    g.key('Digit5') // x4
    seq.push(g.weaponId)
    g.key('Digit5') // arc
    seq.push(g.weaponId)
    g.key('Digit5') // m77
    seq.push(g.weaponId)
    g.key('Digit5') // wraps -> m90
    seq.push(g.weaponId)
    // Switch back to Slot 4 -> remembers katana, then tapping 4 again advances to breacher!
    g.key('Digit4')
    const rememberedKatana = g.weaponId === 'katana'
    g.key('Digit4')
    const cycledToBreacher = g.weaponId === 'breacher'
    g.release()

    // 3. Arc Conduit works identically on default Vanguard class (bio-arc bolt kill + RMB arc nova!)
    g.rebuildSquad('recon')
    g.reset()
    g.setArchetype('vanguard', true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 10.3), true)
    g.bots[1].body.setTranslation(new V(1.6, 0.99, 10.3), true)
    run(5)
    g.key('Digit5') // m90
    g.key('Digit5') // x4
    g.key('Digit5') // arc
    g.release()
    run(16)
    const vanguardArcEquipped = g.weaponId === 'arc' && g.archetype.id === 'vanguard'
    g.key('AltFire')
    run(3)
    g.release()
    const vanguardArcNovaHit = g.bots[0].anatomy.electrified > 0 && g.bots[1].anatomy.electrified > 0
    run(55)
    aim(new V(0, 1.78, 10.3))
    g.key('Fire')
    run(1)
    g.release()
    run(20)
    const vanguardArcBoltKill = !g.bots[0].anatomy.alive

    // 4. Configurable opponent respawnTime (fast 1s, slow 15s with 4s corpseDuration, dynamic lower/raise, respawn=false)
    g.rebuildSquad('mixed')
    g.reset()
    const baseBodies = countBodies()

    // 4a. Fast respawn (1s) with 60s corpseDuration -> opponent revives at ~1.1s while corpse remains!
    g.settings.respawnTime = 1
    g.settings.corpseDuration = 60
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(4)
    g.selectWeapon('k50')
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(45) // 0.75s -> still dead
    const fastStillDeadAt075 = !g.bots[0].anatomy.alive
    run(30) // 1.25s -> revived, detached corpse kept!
    const fastRespawnedAt125 = g.bots[0].anatomy.alive && g.corpses.length === 1

    // 4b. Slow respawn (15s) with short corpseDuration (4s): corpse clears at 4s with zero leaks, opponent revives at 15s!
    g.reset()
    g.settings.respawnTime = 15
    g.settings.corpseDuration = 4
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(4)
    g.selectWeapon('k50')
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(260) // 4.33s -> corpse expired & zero ragdoll bodies leaked, bot still dead waiting for 15s!
    const slowCorpseClearedClean =
      !g.bots[0].anatomy.alive &&
      g.bots[0].corpseCleared &&
      !g.bots[0].ragdoll &&
      !g.bots[0].model.root.visible &&
      !g.bots[0].shade.visible &&
      g.corpses.length === 0 &&
      countBodies() === baseBodies
    run(600) // 14.33s -> still dead
    const slowStillDeadAt14 = !g.bots[0].anatomy.alive
    run(60) // 15.33s -> revived cleanly with visible model & shadow and no detached corpse!
    const slowRevivedAt15 =
      g.bots[0].anatomy.alive &&
      !g.bots[0].corpseCleared &&
      g.bots[0].model.root.visible &&
      g.corpses.length === 0

    // 4c. Dynamic respawnTime lowering & raising mid-countdown
    g.reset()
    g.settings.respawnTime = 30
    g.settings.corpseDuration = 300
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(4)
    g.selectWeapon('k50')
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(180) // 3s dead
    g.settings.respawnTime = 2
    run(3)
    const dynamicLowerRevived = g.bots[0].anatomy.alive && g.corpses.length === 1

    g.reset()
    g.settings.respawnTime = 3
    g.settings.corpseDuration = 300
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(4)
    g.selectWeapon('k50')
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(120) // 2s dead
    g.settings.respawnTime = 15
    run(120) // 4s dead -> must NOT revive at old 3s timer
    const dynamicRaiseHeld = !g.bots[0].anatomy.alive

    // 4d. respawn=false still honors corpseDuration cleanly with zero rigid-body leaks
    g.reset()
    g.settings.respawn = false
    g.settings.respawnTime = 1
    g.settings.corpseDuration = 4
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.3), true)
    run(4)
    g.selectWeapon('k50')
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(260) // 4.33s
    const noRespawnCorpseCleared =
      !g.bots[0].anatomy.alive && g.bots[0].corpseCleared && countBodies() === baseBodies

    return {
      cKeyFreed,
      noMonoblade,
      groupLayout,
      seq,
      rememberedKatana,
      cycledToBreacher,
      vanguardArcEquipped,
      vanguardArcNovaHit,
      vanguardArcBoltKill,
      fastStillDeadAt075,
      fastRespawnedAt125,
      slowCorpseClearedClean,
      slowStillDeadAt14,
      slowRevivedAt15,
      dynamicLowerRevived,
      dynamicRaiseHeld,
      noRespawnCorpseCleared,
    }
  })

  expect(results).toEqual({
    cKeyFreed: true,
    noMonoblade: true,
    groupLayout: [
      { key: 1, id: 'rifles', weapons: ['vx07', 'k50', 'sr01'] },
      { key: 2, id: 'sidearms', weapons: ['p42'] },
      { key: 3, id: 'shotguns', weapons: ['sg12'] },
      { key: 4, id: 'melee', weapons: ['saber', 'katana', 'breacher'] },
      { key: 5, id: 'exotic', weapons: ['m90', 'x4', 'arc', 'm77'] },
      { key: 6, id: 'ordnance', weapons: ['airstrike', 'novastrike'] },
    ],
    seq: [
      'vx07',
      'k50',
      'sr01',
      'vx07',
      'p42',
      'p42',
      'sg12',
      'saber',
      'katana',
      'breacher',
      'saber',
      'm90',
      'x4',
      'arc',
      'm77',
      'm90',
    ],
    rememberedKatana: true,
    cycledToBreacher: true,
    vanguardArcEquipped: true,
    vanguardArcNovaHit: true,
    vanguardArcBoltKill: true,
    fastStillDeadAt075: true,
    fastRespawnedAt125: true,
    slowCorpseClearedClean: true,
    slowStillDeadAt14: true,
    slowRevivedAt15: true,
    dynamicLowerRevived: true,
    dynamicRaiseHeld: true,
    noRespawnCorpseCleared: true,
  })
})

test('destructible environment, weapon-differentiated chewing, barrel chain explosions, glass/fixtures, and enhanced PBR gore realism', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const impactsUrl = '/src/impacts.ts'
    const dspUrl = '/src/audioDsp.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { getWoundTextureSet, WOUND_PX }: typeof import('../src/impacts') = await import(impactsUrl)
    const dsp: typeof import('../src/audioDsp') = await import(dspUrl)
    const g = await createSandbox()

    const run = (ticks: number) => {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    const aim = (target: InstanceType<typeof V>) => {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(Math.max(-0.999, Math.min(0.999, v.y)))
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    const shoot = (
      target: InstanceType<typeof V>,
      weapon: Parameters<typeof g.selectWeapon>[0],
      waitAfter = 2,
    ) => {
      g.selectWeapon(weapon)
      g.attack = g.switchTime = g.reload = 0
      g.mana = 100
      aim(target)
      g.key('Fire')
      run(1)
      g.release()
      if (waitAfter > 0) run(waitAfter)
    }

    g.rebuildSquad('recon')
    g.reset()
    const baseSceneChildren = g.scene.children.length
    const baseColliders = g.world.colliders.len()

    // Move bots out of the way for environmental destruction checks
    const parkBots = () => {
      for (let i = 0; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(-18, 0.99, -18 + i), true)
      g.world.propagateModifiedBodyPositionsToColliders()
    }
    parkBots()

    // --- 1. DESTRUCTIBLE CONCRETE JERSEY BARRIERS (WEAPON-DIFFERENTIATED PROGRESSIVE DEGRADATION & BREACHING) ---
    // Barrier #2 at (-9, 7.2, rot=0), center segment at (-9, 0.56, 7.2)
    const barSeg = g.destructibles.barriers.find((b) => b.barrierId === 2 && b.segmentIndex === 1)!
    g.bots[0].body.setTranslation(new V(-9, 0.99, 5.6), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.player.setTranslation(new V(-9, 0.93, 9.2), true)
    run(4)

    // Verify intact 1.12m barrier BLOCKS a low leg shot to the soldier behind it (ray crosses z=7.2 at y≈1.02m < 1.12m!)
    shoot(new V(-8.85, 0.5, 5.6), 'vx07', 2)
    const intactBarrierBlockedShot = g.bots[0].anatomy.clotCount === 0 && barSeg.hp === 89

    // 1a. P-42 Lancet punches tiny surgical hole with minimal structural wear (89 -> 85, stays Stage 0!)
    shoot(new V(-9, 0.72, 7.2), 'p42', 2)
    const p42MinimalBarrierWear = barSeg.stage === 0 && barSeg.hp === 85

    // 1b. K-50 .50 BMG chews concrete rapidly: Stage 0 -> 1 (chipped) -> 2 (exposed rebar, lowered collider) -> 3 (breached rubble!)
    shoot(new V(-9, 0.72, 7.2), 'k50', 2) // 85 -> 41 (Stage 1)
    const k50BarrierStage1 = barSeg.stage === 1 && barSeg.stages[1].visible
    shoot(new V(-9, 0.72, 7.2), 'k50', 2) // 41 -> 0 (breached rubble!)
    const k50BarrierDemolished =
      barSeg.stage === 3 && barSeg.stages[3].visible && barSeg.worldCenter.y <= 0.16

    // Step through Stage 0 -> 1 -> 2 cleanly on neighboring segment #2 of barrier #2!
    const barSegStep = g.destructibles.barriers.find((b) => b.barrierId === 2 && b.segmentIndex === 2)!
    shoot(new V(barSegStep.worldCenter.x, 0.72, 7.2), 'k50', 2) // 100 -> 56 (Stage 1)
    shoot(new V(barSegStep.worldCenter.x, 0.72, 7.2), 'k50', 2) // 56 -> 12 (Stage 2: exposed rebar + lowered collider!)
    const k50BarrierStage2 =
      barSegStep.stage === 2 && barSegStep.stages[2].visible && barSegStep.worldCenter.y < 0.42

    // Verify breaching barSeg ACTUALLY lets the EXACT same leg shot pass over the 0.28m rubble & hit the soldier behind it!
    g.bots[0].body.setTranslation(new V(-9, 0.99, 5.6), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.player.setTranslation(new V(-9, 0.93, 9.2), true)
    run(2)
    shoot(new V(-8.85, 0.5, 5.6), 'vx07', 2)
    const shotPassedBreachedBarrier =
      intactBarrierBlockedShot && (g.bots[0].anatomy.clotCount >= 1 || !g.bots[0].anatomy.alive)

    // 1c. Cold-steel Katana only lightly scores concrete (never demolishes a barrier segment!)
    const barSegKatana = g.destructibles.barriers.find((b) => b.barrierId === 2 && b.segmentIndex === 0)!
    g.setArchetype('reaper', true)
    g.player.setTranslation(new V(barSegKatana.worldCenter.x, 0.93, 9.2), true)
    run(2)
    shoot(new V(barSegKatana.worldCenter.x, 0.72, 7.2), 'katana', 2)
    const katanaLightConcreteScore = barSegKatana.stage === 0 && barSegKatana.hp >= 90

    // --- 2. DESTRUCTIBLE BUNKER OBSERVATION GLASS PANES (CRACK -> SHATTER OPEN) ---
    g.reset()
    parkBots()
    const pane = g.destructibles.glassPanes[3]
    g.player.setTranslation(new V(pane.worldCenter.x, 4.8, 3.8), true)
    run(2)
    // 1st VX-07 cracks glass to Stage 1 (spiderweb pane, collider still enabled, glass_shatter decal)
    shoot(pane.worldCenter.clone(), 'vx07', 2)
    const glassCrackedStage1 =
      pane.stage === 1 &&
      pane.cracked.visible &&
      pane.collider.isEnabled() &&
      g.fx.lastDecalTile === 'glass_shatter'
    // 2nd VX-07 shatters glass completely open (Stage 2, collider disabled, jagged teeth visible, glass shards spawned!)
    shoot(pane.worldCenter.clone(), 'vx07', 2)
    const glassShatteredStage2 =
      pane.stage === 2 &&
      pane.shattered.visible &&
      !pane.collider.isEnabled() &&
      (g.fx as unknown as { glassShardCount: number }).glassShardCount > 0

    // K-50 .50 BMG shatters an intact glass pane in 1 shot!
    const pane2 = g.destructibles.glassPanes[4]
    shoot(pane2.worldCenter.clone(), 'k50', 2)
    const k50OneShotGlassShatter = pane2.stage === 2 && !pane2.collider.isEnabled()

    // --- 3. DESTRUCTIBLE FLOODLIGHT LAMPS & RADIO MAST AVIATION BEACONS ---
    const lamp = g.destructibles.fixtures.find((f) => f.fixtureType === 'lamp')!
    const beacon = g.destructibles.fixtures.find((f) => f.fixtureType === 'beacon')!
    g.player.setTranslation(new V(-11.0, 0.93, 9.5), true)
    run(2)
    shoot(lamp.worldCenter.clone(), 'vx07', 2)
    const floodlightShotOut =
      lamp.broken && !lamp.intactMesh.visible && lamp.brokenMesh.visible && !lamp.collider.isEnabled()

    g.player.setTranslation(new V(beacon.worldCenter.x + 2, 4.8, beacon.worldCenter.z + 5), true)
    run(2)
    shoot(beacon.worldCenter.clone(), 'vx07', 2)
    const beaconShotOut = beacon.broken && !beacon.intactMesh.visible && beacon.brokenMesh.visible

    // --- 4. WEAPON-DIFFERENTIATED FUEL BARRELS & SUPPLY CRATES ---
    g.reset()
    parkBots()
    const barrels = g.props.filter((p) => p.isBarrel)
    const crates = g.props.filter((p) => !p.isBarrel)

    // 4a. VX-07 punctures barrel -> pressurized fuel leak jet -> drips oil_spill decal after 0.25s!
    const bLeak = barrels[0]
    bLeak.body.setTranslation(new V(0, 0.53, 8.5), true)
    bLeak.body.setLinvel(new V(), true)
    bLeak.body.setAngvel(new V(), true)
    g.player.setTranslation(new V(0, 0.93, 12.2), true)
    run(2)
    shoot(new V(0, 0.55, 8.5), 'vx07', 2)
    const vxBarrelLeaking = !bLeak.destroyed && bLeak.leaks.length === 1 && !bLeak.leaks[0].flaming
    run(20) // >0.3s -> pressurized fuel drips oil_spill slick onto the floor!
    const vxBarrelOilSpill = g.fx.lastDecalTile === 'oil_spill'

    // 4b. X-4 Phaser ignites barrel with fiery fuse -> secondary explosion -> chain-detonates adjacent barrel & kills nearby soldier!
    g.reset()
    g.rebuildSquad('recon')
    for (let i = 1; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(-18, 0.99, -18 + i), true)
    const b1 = g.props.filter((p) => p.isBarrel)[0]
    const b2 = g.props.filter((p) => p.isBarrel)[1]
    b1.body.setTranslation(new V(-0.6, 0.53, 7.5), true)
    b1.body.setLinvel(new V(), true)
    b2.body.setTranslation(new V(1.1, 0.53, 7.5), true) // 1.7m away -> sympathetic chain detonation!
    b2.body.setLinvel(new V(), true)
    g.bots[0].body.setTranslation(new V(-0.6, 0.99, 5.5), true) // 2.0m behind b1 -> killed by barrel blast!
    g.world.propagateModifiedBodyPositionsToColliders()
    g.player.setTranslation(new V(0, 0.93, 13.5), true)
    run(2)
    shoot(new V(-0.6, 0.55, 7.5), 'x4', 2) // X-4 Phaser thermal hit -> ignites torch fuse!
    const phaserIgnitedFuse = !b1.destroyed && b1.ignitedFuse > 0
    run(55) // Fuse expires -> b1 explodes -> chain-ignites & explodes b2 -> kills nearby bot!
    const barrelChainExplosionAndKill =
      b1.destroyed && b2.destroyed && g.barrelExplosions >= 2 && !g.bots[0].anatomy.alive

    // 4c. M-90 Railgun instantly detonates an intact barrel in 1 shot!
    g.reset()
    parkBots()
    const bRail = g.props.filter((p) => p.isBarrel)[0]
    bRail.body.setTranslation(new V(0, 0.53, 7.5), true)
    bRail.body.setLinvel(new V(), true)
    g.player.setTranslation(new V(0, 0.93, 13.0), true)
    run(2)
    shoot(new V(0, 0.55, 7.5), 'm90', 2)
    const railgunInstantBarrelBoom = bRail.destroyed && g.barrelExplosions === 1

    // 4d. Cold-steel Katana splits a barrel open WITHOUT a Hollywood fireball!
    g.reset()
    parkBots()
    g.setArchetype('reaper', true)
    const bCold = g.props.filter((p) => p.isBarrel)[0]
    bCold.body.setTranslation(new V(0, 0.53, 11.4), true)
    bCold.body.setLinvel(new V(), true)
    g.player.setTranslation(new V(0, 0.93, 13.0), true)
    run(2)
    for (let i = 0; i < 3; i++) {
      bCold.body.setTranslation(new V(0, 0.53, 11.4), true)
      bCold.body.setLinvel(new V(), true)
      shoot(new V(0, 0.55, 11.4), 'katana', 2)
    }
    const katanaSplitsBarrelNoBoom = bCold.destroyed && g.barrelExplosions === 0

    // 4e. Supply Crate progressive degradation: P-42 preserves crate cleanly; K-50 dents Stage 1 then shatters Stage 3!
    g.reset()
    g.setArchetype('vanguard', true)
    parkBots()
    const cTest = crates[0]
    cTest.body.setTranslation(new V(0, 0.61, 8.2), true)
    cTest.body.setLinvel(new V(), true)
    g.player.setTranslation(new V(0, 0.93, 12.2), true)
    run(2)
    shoot(new V(0, 0.65, 8.2), 'p42', 2) // P-42 pinhole: Stage 0, HP 94
    const p42CrateIntact = !cTest.destroyed && cTest.stage === 0 && cTest.hp === 94
    shoot(new V(0, 0.65, 8.2), 'k50', 2) // K-50 shot 1 -> Stage 1 dented/buckled!
    const k50CrateDented = !cTest.destroyed && cTest.stage === 1 && cTest.model.children[1].visible
    cTest.body.setTranslation(new V(0, 0.61, 8.2), true)
    cTest.body.setLinvel(new V(), true)
    shoot(new V(0, 0.65, 8.2), 'k50', 2) // K-50 shot 2 -> shattered into flying 3D slabs!
    const k50CrateShattered =
      cTest.destroyed &&
      !cTest.model.visible &&
      !cTest.body.isEnabled() &&
      (g.fx as unknown as { slabCount: number }).slabCount > 0

    // --- 5. CUMULATIVE STATIC SURFACE CHEWING (CONCRETE -> REBAR, METAL -> BREACH, THERMAL -> SLAG) ---
    g.reset()
    parkBots()
    g.player.setTranslation(new V(-18.2, 0.93, 3.0), true)
    run(2)
    shoot(new V(-21.79, 1.5, 2.0), 'k50', 1) // 1st K-50 -> concrete_heavy
    const wallShot1 = g.fx.lastDecalTile
    shoot(new V(-21.79, 1.5, 2.0), 'k50', 1) // 2nd K-50 same spot -> escalates to concrete_rebar!
    const wallChewedRebar = g.fx.lastDecalTile === 'concrete_rebar'

    for (let i = 0; i < 3; i++) shoot(new V(-21.79, 1.5, 4.5), 'x4', 1) // 3 X-4 Phaser hits same spot -> thermal_slag!
    const wallMeltedSlag = g.fx.lastDecalTile === 'thermal_slag'

    g.player.setTranslation(new V(11.4, 0.93, 6.2), true)
    run(2)
    shoot(new V(10.2, 1.5, 2.45), 'k50', 1) // 1st K-50 on container -> metal_heavy
    shoot(new V(10.2, 1.5, 2.45), 'k50', 1) // 2nd K-50 same spot -> escalates to metal_breach!
    const containerChewedBreach = g.fx.lastDecalTile === 'metal_breach'

    // --- 6. ENHANCED PBR GORE REALISM (512PX WOUNDS, WET PBR DROPS, BLOOD MIST, WALL SPLATTER, LIMB WEAR, DSP AUDIO) ---
    g.rebuildSquad('recon')
    g.reset()
    const wound256 =
      WOUND_PX >= 512 &&
      (getWoundTextureSet('bullet_heavy').map.image as HTMLCanvasElement).width === WOUND_PX &&
      (getWoundTextureSet('bullet_small').map.image as HTMLCanvasElement).width === WOUND_PX
    const goreAny = g.gore as unknown as {
      dropMesh: { material: { isMeshStandardMaterial?: boolean; roughness?: number } }
      mistCount: number
      pools: { isWall?: boolean }[]
    }
    const glossyPbrBloodDrops =
      !!goreAny.dropMesh.material.isMeshStandardMaterial && (goreAny.dropMesh.material.roughness ?? 1) <= 0.15

    // Place recon right in front of perimeter wall so K-50 hit casts crimson blood mist + gravity-aligned wall splatter!
    g.bots[0].body.setTranslation(new V(-20.4, 0.99, 3.0), true)
    g.player.setTranslation(new V(-16.0, 0.93, 3.0), true)
    run(4)
    // First shoot right arm twice with VX-07 (never severs!) to trigger visible pre-sever progressive limb wear (HP <= 55)!
    shoot(new V(-20.4, 1.24, 2.66), 'vx07', 2)
    shoot(new V(-20.4, 1.24, 2.66), 'vx07', 2)
    const progressiveLimbWearVisible =
      g.bots[0].anatomy.alive &&
      !g.bots[0].anatomy.severed.armR &&
      !g.bots[0].anatomy.severed.armL &&
      (g.bots[0].model.limbWear.armR.visible || g.bots[0].model.limbWear.armL.visible)

    // Now hit chest with K-50 -> spawns volumetric crimson blood mist & directional wall exit splatter behind target!
    shoot(new V(-20.4, 1.37, 3.0), 'k50', 2)
    const bloodMistSpawned = goreAny.mistCount > 0
    const wallSplatterProjected = goreAny.pools.some((p) => !!p.isWall)

    // Verify all 5 new physical destruction DSP audio synthesizers produce clean finite non-silent waveforms!
    const checkDsp = (buf: Float32Array) => {
      let peak = 0
      for (let i = 0; i < buf.length; i++) {
        if (!Number.isFinite(buf[i])) return false
        const a = Math.abs(buf[i])
        if (a > peak) peak = a
      }
      return buf.length > 512 && peak > 0.15 && peak <= 1.0
    }
    const destructionDspClean =
      checkDsp(dsp.synthGlassBreak(48000, false, 0)) &&
      checkDsp(dsp.synthGlassBreak(48000, true, 0)) &&
      checkDsp(dsp.synthConcreteCrumble(48000, false, 0)) &&
      checkDsp(dsp.synthConcreteCrumble(48000, true, 0)) &&
      checkDsp(dsp.synthMetalTear(48000, 0)) &&
      checkDsp(dsp.synthFuelHiss(48000, false)) &&
      checkDsp(dsp.synthFuelHiss(48000, true)) &&
      checkDsp(dsp.synthLampPop(48000))

    // --- 7. FULL CLEAN RESET RESTORES EVERY DESTRUCTIBLE & PROP WITH ZERO SCENE / RAPIER LEAKS ---
    g.reset()
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const cleanResetAllRestored =
      g.destructibles.barriers.every(
        (b) => b.stage === 0 && b.hp === 100 && Math.abs(b.worldCenter.y - 0.56) < 0.01,
      ) &&
      g.destructibles.glassPanes.every((p) => p.stage === 0 && p.collider.isEnabled() && p.intact.visible) &&
      g.destructibles.fixtures.every((f) => !f.broken && f.collider.isEnabled() && f.intactMesh.visible) &&
      g.props.every((p) => !p.destroyed && p.stage === 0 && p.hp === 100 && p.body.isEnabled()) &&
      g.scene.children.length === baseSceneChildren + pooledBolts &&
      g.world.colliders.len() === baseColliders

    return {
      p42MinimalBarrierWear,
      k50BarrierStage1,
      k50BarrierStage2,
      k50BarrierDemolished,
      shotPassedBreachedBarrier,
      katanaLightConcreteScore,
      glassCrackedStage1,
      glassShatteredStage2,
      k50OneShotGlassShatter,
      floodlightShotOut,
      beaconShotOut,
      vxBarrelLeaking,
      vxBarrelOilSpill,
      phaserIgnitedFuse,
      barrelChainExplosionAndKill,
      railgunInstantBarrelBoom,
      katanaSplitsBarrelNoBoom,
      p42CrateIntact,
      k50CrateDented,
      k50CrateShattered,
      wallShot1,
      wallChewedRebar,
      wallMeltedSlag,
      containerChewedBreach,
      wound256,
      glossyPbrBloodDrops,
      progressiveLimbWearVisible,
      bloodMistSpawned,
      wallSplatterProjected,
      destructionDspClean,
      cleanResetAllRestored,
    }
  })

  expect(results).toEqual({
    p42MinimalBarrierWear: true,
    k50BarrierStage1: true,
    k50BarrierStage2: true,
    k50BarrierDemolished: true,
    shotPassedBreachedBarrier: true,
    katanaLightConcreteScore: true,
    glassCrackedStage1: true,
    glassShatteredStage2: true,
    k50OneShotGlassShatter: true,
    floodlightShotOut: true,
    beaconShotOut: true,
    vxBarrelLeaking: true,
    vxBarrelOilSpill: true,
    phaserIgnitedFuse: true,
    barrelChainExplosionAndKill: true,
    railgunInstantBarrelBoom: true,
    katanaSplitsBarrelNoBoom: true,
    p42CrateIntact: true,
    k50CrateDented: true,
    k50CrateShattered: true,
    wallShot1: 'concrete_heavy',
    wallChewedRebar: true,
    wallMeltedSlag: true,
    containerChewedBreach: true,
    wound256: true,
    glossyPbrBloodDrops: true,
    progressiveLimbWearVisible: true,
    bloodMistSpawned: true,
    wallSplatterProjected: true,
    destructionDspClean: true,
    cleanResetAllRestored: true,
  })
})

test('realistic crippled super-soldier floor combat: knockdown collapse, seated hip-brace, combat crawl, blood trails, fractures, quad-amputated berserk, and prone ragdoll transition', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(url)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function shoot(target: InstanceType<typeof V>, waitTicks = 1) {
      aim(target)
      g.key('Fire')
      run(1)
      g.release()
      if (waitTicks > 1) run(waitTicks - 1)
    }
    function countBodies() {
      let n = 0
      g.world.forEachRigidBody(() => n++)
      return n
    }

    const baseBodies = countBodies()

    // 1. Frontal 1-leg sever -> ballistic knockdown (not instant snap!), grounded Seated Hip-Brace Tripod (zero stump hover!)
    g.rebuildSquad('rifleman')
    g.reset()
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.3), true)
    run(5)
    g.select(1) // K-50 .50 BMG
    run(16)
    shoot(new V(0.16, 0.45, 8.3), 1)
    const collapseNotInstant = g.bots[0].loc.downedBlend > 0 && g.bots[0].loc.downedBlend < 0.75
    let sawDownedImpact = false
    for (let i = 0; i < 40; i++) {
      g.tick()
      if (g.bots[0].loc.downedImpact) sawDownedImpact = true
    }
    g.look()
    g.bots[0].model.root.updateMatrixWorld(true)
    const seatedRootY = g.bots[0].model.root.position.y
    const seatedPelvisY = g.bots[0].model.pelvis.position.y
    const seatedHeadY = new V(0, 0.17, 0.02).applyMatrix4(g.bots[0].model.head.matrixWorld).y
    const seatedBootRY = new V(0, -0.464, 0).applyMatrix4(g.bots[0].model.shins[0].matrixWorld).y
    const seatedGrounded =
      g.bots[0].anatomy.alive &&
      g.bots[0].loc.downedBlend === 1 &&
      g.bots[0].loc.proneBlend < 0.05 &&
      Math.abs(seatedRootY) < 0.05 &&
      seatedPelvisY > 0.12 &&
      seatedPelvisY < 0.25 &&
      seatedHeadY < 1.15 &&
      seatedBootRY >= -0.01 &&
      seatedBootRY < 0.16

    // Hostile seated 1-leg soldier returns fire cleanly from the floor!
    g.toggleHostile(true)
    const shotsBeforeSeated = g.shots.length
    g.bots[0].fire = 0.05
    let seatedFired = false
    for (let i = 0; i < 45; i++) {
      g.tick()
      if (g.shots.length > shotsBeforeSeated) {
        seatedFired = true
        break
      }
    }

    // 2. 1-leg severed active combat crawl -> rolls prone, crawls forward with boot above floor, emits crawlStep & blood smears, then props up to fire!
    g.rebuildSquad('heavy')
    g.reset()
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 1.5), true)
    run(5)
    g.select(1)
    run(16)
    shoot(new V(-0.16, 0.45, 1.5), 35) // Sever right leg
    g.toggleHostile(true)
    g.bots[0].fire = 5.0
    const crawlStartZ = g.bots[0].body.translation().z
    let sawCrawlStep = false
    let sawCrawlTag = false
    let minCrawlBootLY = Infinity
    let minCrawlMuzzleY = Infinity
    for (let i = 0; i < 95; i++) {
      g.tick()
      const b = g.bots[0]
      if (b.loc.crawlStep) sawCrawlStep = true
      if (b.ai.callTag === 'CRAWL') sawCrawlTag = true
      if (b.loc.proneBlend > 0.8 && b.loc.crawlMoveBlend > 0.6) {
        b.model.root.updateMatrixWorld(true)
        const by = new V(0, -0.464, 0).applyMatrix4(b.model.shins[1].matrixWorld).y
        const my = new V().setFromMatrixPosition(b.model.muzzle.matrixWorld).y
        if (by < minCrawlBootLY) minCrawlBootLY = by
        if (my < minCrawlMuzzleY) minCrawlMuzzleY = my
      }
    }
    const crawlMovedDist = g.bots[0].body.translation().z - crawlStartZ
    const crawlBloodTrailSpawned = g.bots[0].crawlBleedDrops > 0
    const oneLegCrawlValid =
      sawCrawlStep &&
      sawCrawlTag &&
      crawlMovedDist > 0.7 &&
      crawlBloodTrailSpawned &&
      g.bots[0].loc.proneBlend > 0.9 &&
      minCrawlBootLY > 0.02 &&
      minCrawlMuzzleY > 0.12

    // 3. 2-legs severed -> collapses prone, actively arm-crawls toward distant player, props up to shoot above floor!
    g.rebuildSquad('rifleman')
    g.reset()
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 0.2), true)
    run(5)
    g.select(1)
    run(16)
    shoot(new V(0.16, 0.45, 0.2), 38) // Sever legL
    g.bots[0].model.root.updateMatrixWorld(true)
    const rThigh = new V(0, -0.22, 0).applyMatrix4(g.bots[0].model.legs[0].matrixWorld)
    shoot(rThigh, 35) // Sever legR too!
    const bothLegsSeveredAlive =
      g.bots[0].anatomy.alive && g.bots[0].anatomy.severed.legL && g.bots[0].anatomy.severed.legR
    g.toggleHostile(true)
    g.bots[0].fire = 5.0
    const twoLegStartZ = g.bots[0].body.translation().z
    run(75)
    const twoLegCrawled = g.bots[0].body.translation().z - twoLegStartZ > 0.45
    // Now move within ideal range & let him brace and fire from propped prone!
    g.bots[0].body.setTranslation(new V(0, 0.99, 7.5), true)
    g.bots[0].fire = 0.05
    const volleysBeforeProne = g.bots[0].ai.volleysFired
    let proneFired = false
    let proneMuzzleY = -1
    for (let i = 0; i < 65; i++) {
      g.tick()
      if (g.bots[0].ai.volleysFired > volleysBeforeProne) {
        g.bots[0].model.root.updateMatrixWorld(true)
        proneMuzzleY = new V().setFromMatrixPosition(g.bots[0].model.muzzle.matrixWorld).y
        proneFired = true
        break
      }
    }

    // 4. Prone ragdoll death transition from 2-legs severed soldier: exact 7-bone ragdoll, zero floor ejection, settles cleanly!
    g.toggleHostile(false)
    g.select(0) // VX-07 intact headshot while prone
    run(16)
    g.bots[0].model.root.updateMatrixWorld(true)
    const proneHead = new V(0, 0.17, 0.02).applyMatrix4(g.bots[0].model.head.matrixWorld)
    shoot(proneHead, 1)
    const proneRag = g.bots[0].ragdoll
    const proneRagBones = proneRag ? proneRag.bones.size : 0
    let proneRagMaxLin = 0
    let proneRagMaxAng = 0
    for (let i = 0; i < 120; i++) {
      g.tick()
      if (proneRag) {
        for (const bone of proneRag.bones.values()) {
          const v = bone.body.linvel()
          const w = bone.body.angvel()
          proneRagMaxLin = Math.max(proneRagMaxLin, Math.hypot(v.x, v.y, v.z))
          proneRagMaxAng = Math.max(proneRagMaxAng, Math.hypot(w.x, w.y, w.z))
        }
      }
    }
    const proneRagSettled = !g.bots[0].anatomy.alive && !!proneRag?.settled && proneRagBones === 7

    // 5. Non-dismembering leg fractures (VX-07): 1 leg fractured = upright limp (no sprint); 2nd leg fractured = collapses prone!
    g.rebuildSquad('recon')
    g.reset()
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.3), true)
    run(5)
    g.select(0) // VX-07 5.56mm (non-dismembering)
    run(16)
    for (let k = 0; k < 4; k++) shoot(new V(0.16, 0.45, 8.3), 10) // Fracture legL to floor (10 HP)
    run(20)
    const oneLegFracStillUpright =
      g.bots[0].anatomy.alive &&
      !g.bots[0].anatomy.severed.legL &&
      g.bots[0].anatomy.limbs.legL <= 15 &&
      g.bots[0].loc.downedBlend === 0
    for (let k = 0; k < 4; k++) shoot(new V(-0.16, 0.45, 8.3), 10) // Fracture legR too!
    run(38)
    const twoLegsFracDowned =
      g.bots[0].anatomy.alive &&
      !g.bots[0].anatomy.severed.legR &&
      g.bots[0].anatomy.limbs.legR <= 15 &&
      g.bots[0].loc.downedBlend === 1 &&
      g.bots[0].loc.proneBlend > 0.9

    // 6. Quad-amputated (all 4 limbs gone) -> BERSERK inchworm wriggle toward player & close-range head-snap lunge!
    g.rebuildSquad('rifleman')
    g.reset()
    g.toggleHostile(false)
    g.bots[0].body.setTranslation(new V(0, 0.99, 11.5), true)
    run(5)
    const qb = g.bots[0]
    for (const z of ['armR', 'armL', 'legR', 'legL'] as const) {
      qb.anatomy.severed[z] = true
      qb.anatomy.limbs[z] = 0
      qb.model.stumps[z].visible = true
    }
    qb.anatomy.weaponHeld = false
    qb.model.weapon.visible = false
    qb.model.arms[0].visible = qb.model.arms[1].visible = false
    qb.model.legs[0].visible = qb.model.legs[1].visible = false
    g.toggleHostile(true)
    const quadStartZ = qb.body.translation().z
    run(90)
    const quadCrawled = qb.body.translation().z - quadStartZ > 0.25 && qb.ai.callTag === 'BERSERK'
    // Step right up to quad-amputated soldier -> head-snap lunge damages player!
    g.player.setTranslation(new V(qb.body.translation().x, 0.93, qb.body.translation().z + 1.15), true)
    const hpBeforeLunge = g.armor + g.health
    let sawLunge = false
    for (let i = 0; i < 35; i++) {
      g.tick()
      if (qb.loc.lungePhase > 0.1) sawLunge = true
    }
    const quadLungedAndHit = sawLunge && g.armor + g.health < hpBeforeLunge

    g.reset()
    const cleanBodiesAfterReset = countBodies() === baseBodies

    return {
      collapseNotInstant,
      sawDownedImpact,
      seatedGrounded,
      seatedFired,
      oneLegCrawlValid,
      bothLegsSeveredAlive,
      twoLegCrawled,
      proneFired,
      proneMuzzleY,
      proneRagSettled,
      proneRagMaxLin,
      proneRagMaxAng,
      oneLegFracStillUpright,
      twoLegsFracDowned,
      quadCrawled,
      quadLungedAndHit,
      cleanBodiesAfterReset,
    }
  })

  expect(results).toMatchObject({
    collapseNotInstant: true,
    sawDownedImpact: true,
    seatedGrounded: true,
    seatedFired: true,
    oneLegCrawlValid: true,
    bothLegsSeveredAlive: true,
    twoLegCrawled: true,
    proneFired: true,
    proneRagSettled: true,
    oneLegFracStillUpright: true,
    twoLegsFracDowned: true,
    quadCrawled: true,
    quadLungedAndHit: true,
    cleanBodiesAfterReset: true,
  })
  expect(results.proneMuzzleY).toBeGreaterThan(0.22)
  expect(results.proneRagMaxLin).toBeLessThan(10)
  expect(results.proneRagMaxAng).toBeLessThanOrEqual(15)
})

test('hardening pass 3 invariants: destructibles/P-42 hygiene, Rapier groups, audio resume/saber teardown, ragdoll safety/WASM cache, nav goal tracking, PostFX MSAA & DSP SVF', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const harnessUrl = '/tests/harness.ts'
    const audioUrl = '/src/audio.ts'
    const postfxUrl = '/src/postfx.ts'
    const audioDspUrl = '/src/audioDsp.ts'
    const weaponsUrl = '/src/weapons.ts'
    const T: typeof import('three') = await import(threeUrl)
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)
    const { PostFX }: typeof import('../src/postfx') = await import(postfxUrl)
    const {
      SVF,
      buildDesertRangeIR,
      buildDesertAmbienceBuffer,
      buildSaberHumLayer,
      synthK50,
      synthM90,
      synthExplosion,
      synthGlassBreak,
    }: typeof import('../src/audioDsp') = await import(audioDspUrl)
    const { kitForWeapon }: typeof import('../src/weapons') = await import(weaponsUrl)

    const g = await createSandbox()
    g.toggleHostile(false)
    g.settings.respawn = true

    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
    }
    const aim = (target: InstanceType<typeof V>) => {
      g.look()
      const d = target.clone().sub(g.eye)
      g.yaw = Math.atan2(-d.x, -d.z)
      g.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
      g.look()
    }
    const shoot = (target: InstanceType<typeof V>, weapon: Parameters<typeof kitForWeapon>[0], ticks = 1) => {
      g.select(kitForWeapon(weapon))
      g.attack = g.switchTime = g.reload = 0
      g.mana = 100
      aim(target)
      g.key('Fire')
      run(ticks)
      g.release()
    }
    const parkBots = () => {
      for (let i = 0; i < g.bots.length; i++) {
        g.bots[i].body.setTranslation(new V(-18 + i * 1.4, 0.99, -18), true)
      }
      g.world.propagateModifiedBodyPositionsToColliders()
    }

    // 1. H1 & H2: Stale bunker glass AABB removed, P-42 exit decals guarded on destroyed targets, and Rapier 0.19 groups zeroed/restored
    g.reset()
    parkBots()
    const fxAny = g.fx as unknown as { decalCount: number; decalCursor: number }
    const pane = g.destructibles.glassPanes[3]
    g.player.setTranslation(new V(pane.worldCenter.x, 4.8, 3.8), true)
    run(2)
    // Shatter pane with K-50
    shoot(pane.worldCenter.clone(), 'k50', 2)
    const shatteredGlassGroupsZero =
      pane.stage === 2 &&
      !pane.collider.isEnabled() &&
      pane.collider.collisionGroups() === 0 &&
      pane.collider.solverGroups() === 0
    // Shoot straight through empty shattered window into rear bunker concrete wall -> must NOT stamp glass_shatter!
    g.fx.lastDecalTile = null
    shoot(new V(pane.worldCenter.x, pane.worldCenter.y, -0.6), 'vx07', 2)
    const shatteredOpeningHitsConcrete = g.fx.lastDecalTile !== 'glass_shatter' && g.fx.lastDecalTile !== null

    // P-42 popping a fixture must zero Rapier groups and never stamp a phantom exit decal behind it
    const lamp = g.destructibles.fixtures.find((f) => f.fixtureType === 'lamp')!
    g.player.setTranslation(new V(-11.0, 0.93, 9.5), true)
    run(2)
    shoot(lamp.worldCenter.clone(), 'p42', 1)
    const lampGroupsZero =
      lamp.broken &&
      !lamp.collider.isEnabled() &&
      lamp.collider.collisionGroups() === 0 &&
      lamp.collider.solverGroups() === 0
    // Place a low-HP crate on the y=2.0 elevated platform and shoot upward through it into open sky -> zero floating static exit decals!
    const crate = g.props.find((p) => !p.isBarrel)!
    crate.hp = 1
    crate.body.setTranslation(new V(16.5, 2.62, -2.0), true)
    crate.body.setRotation(new T.Quaternion(), true)
    crate.body.setLinvel(new V(0, 0, 0), true)
    g.player.setTranslation(new V(16.5, 0.93, 4.0), true)
    g.velocity.set(0, 0, 0)
    run(2)
    const decalsBeforeCrate = fxAny.decalCount
    shoot(new V(16.5, 2.62, -2.0), 'p42', 1)
    const crateDestroyedGroupsZero =
      crate.destroyed &&
      !crate.body.isEnabled() &&
      !crate.body.collider(0).isEnabled() &&
      crate.body.collider(0).collisionGroups() === 0 &&
      crate.body.collider(0).solverGroups() === 0
    const p42DestroyedCrateNoMidAirDecal = fxAny.decalCount === decalsBeforeCrate

    // Verify P-42 shattering a glass pane does NOT stamp a phantom glass_shatter decal on exit
    const paneP42 = g.destructibles.glassPanes[4]
    paneP42.hp = 1
    g.player.setTranslation(new V(paneP42.worldCenter.x, 4.8, 3.8), true)
    g.look()
    g.fx.lastDecalTile = null
    shoot(paneP42.worldCenter.clone(), 'p42', 1)
    // P-42 shatters glass pane (0 glass decals) and continues into concrete bunker wall behind it (concrete decal, NOT glass_shatter!)
    const p42GlassShatterClean =
      paneP42.stage === 2 &&
      paneP42.collider.collisionGroups() === 0 &&
      g.fx.lastDecalTile !== 'glass_shatter'

    // Reset must restore full 0xffffffff collision/solver groups on props, glass panes, and fixtures
    g.reset()
    const FULL_GROUPS = 0xffffffff >>> 0
    const groupsRestoredOnReset =
      crate.body.collider(0).isEnabled() &&
      crate.body.collider(0).collisionGroups() === FULL_GROUPS &&
      crate.body.collider(0).solverGroups() === FULL_GROUPS &&
      pane.collider.isEnabled() &&
      pane.collider.collisionGroups() === FULL_GROUPS &&
      pane.collider.solverGroups() === FULL_GROUPS &&
      lamp.collider.isEnabled() &&
      lamp.collider.collisionGroups() === FULL_GROUPS &&
      lamp.collider.solverGroups() === FULL_GROUPS

    // 2. H3: AudioContext stalled non-gesture resume unlocked by explicit gesture + paused-while-suspended saber teardown
    const makeFakeLiveCtx = (initialState: 'suspended' | 'running') => {
      const backing = new OfflineAudioContext(2, 48000, 48000)
      const listeners = new Set<() => void>()
      let state: 'suspended' | 'running' | 'interrupted' | 'closed' = initialState
      let resumeCalls = 0
      let deferResume = false
      const emitState = () => {
        for (const fn of [...listeners]) fn()
      }
      const ctx = {
        get state() {
          return state
        },
        get sampleRate() {
          return backing.sampleRate
        },
        get currentTime() {
          return backing.currentTime
        },
        get destination() {
          return backing.destination
        },
        createGain: () => backing.createGain(),
        createWaveShaper: () => backing.createWaveShaper(),
        createDynamicsCompressor: () => backing.createDynamicsCompressor(),
        createBiquadFilter: () => backing.createBiquadFilter(),
        createConvolver: () => backing.createConvolver(),
        createBuffer: (ch: number, len: number, sr: number) => backing.createBuffer(ch, len, sr),
        createBufferSource: () => backing.createBufferSource(),
        createOscillator: () => backing.createOscillator(),
        createStereoPanner: () => backing.createStereoPanner(),
        addEventListener: (type: string, fn: () => void) => {
          if (type === 'statechange') listeners.add(fn)
        },
        removeEventListener: (type: string, fn: () => void) => {
          if (type === 'statechange') listeners.delete(fn)
        },
        resume: () => {
          resumeCalls++
          if (deferResume) {
            return new Promise<void>(() => {
              // Intentionally stalled non-gesture promise that never settles!
            })
          }
          state = 'running'
          emitState()
          return Promise.resolve()
        },
        suspend: () => {
          state = 'suspended'
          emitState()
          return Promise.resolve()
        },
      }
      return {
        ctx: ctx as unknown as BaseAudioContext,
        setDeferResume: (v: boolean) => {
          deferResume = v
        },
        forceState: (next: 'suspended' | 'running' | 'interrupted' | 'closed') => {
          state = next
          emitState()
        },
        getCounts: () => ({ state, resumeCalls }),
      }
    }
    const flushMicrotasks = async () => {
      for (let i = 0; i < 6; i++) await Promise.resolve()
    }

    const fakeStall = makeFakeLiveCtx('running')
    const audioStall = new AudioFX()
    audioStall.start(fakeStall.ctx)
    // Simulate OS/background suspension where non-gesture auto-resume stalls pending forever
    fakeStall.setDeferResume(true)
    ;(audioStall as unknown as { lastResumeAttemptMs: number }).lastResumeAttemptMs = -1e9
    fakeStall.forceState('suspended')
    const callsAfterStalledAuto = fakeStall.getCounts().resumeCalls
    // Explicit user gesture (clicking Resume -> audio.start()) MUST break through the stalled non-gesture promise!
    fakeStall.setDeferResume(false)
    audioStall.start()
    await flushMicrotasks()
    const explicitGestureUnstuck =
      fakeStall.getCounts().state === 'running' &&
      fakeStall.getCounts().resumeCalls === callsAfterStalledAuto + 1
    // Subsequent OS suspension must still auto-recover (no leaked pending counter from the orphaned first promise!)
    ;(audioStall as unknown as { lastResumeAttemptMs: number }).lastResumeAttemptMs = -1e9
    fakeStall.forceState('suspended')
    await flushMicrotasks()
    const autoRecoveryStillWorksAfterOrphan =
      fakeStall.getCounts().state === 'running' &&
      fakeStall.getCounts().resumeCalls === callsAfterStalledAuto + 2

    // Paused while AudioContext is suspended must mute master and tear down active saber loops while keeping bank cached
    for (let f = 0; f < 6; f++) {
      audioStall.updateContinuous(0.016, {
        active: true,
        time: f * 0.016,
        bulletTimeBlend: 0,
        saberActive: true,
        saberMotion: 0.2,
        saberGuard: false,
      })
    }
    const audioInternal = audioStall as unknown as {
      saberReady: boolean
      saberHumBank: Record<string, unknown>
      lastMasterGain: number
    }
    const saberWasActive = audioInternal.saberReady
    // Suspend externally (e.g. OS sleep/tab throttle) before pause() runs updateContinuous(active: false)
    fakeStall.setDeferResume(true)
    fakeStall.forceState('suspended')
    audioStall.updateContinuous(0.016, {
      active: false,
      time: 1,
      bulletTimeBlend: 0,
      saberActive: false,
      saberMotion: 0,
      saberGuard: false,
    })
    const suspendedPauseToreDownSaber =
      saberWasActive &&
      !audioInternal.saberReady &&
      audioInternal.lastMasterGain === 0 &&
      !!audioInternal.saberHumBank.idle

    // 3. H4 & H8: Ragdoll Infinity/NaN safety, joint-preserving whole-ragdoll OOB shift, post-step WASM cache & sleeping scan reduction
    g.reset()
    parkBots()
    g.player.setTranslation(new V(0, 0.93, 12), true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 6), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    run(2)
    shoot(new V(0, 1.68, 6), 'vx07', 2)
    run(2)
    const rag = g.bots[0].ragdoll!
    // Inject non-finite impulses & infinite velocity spike
    rag.applyHitImpulse('vitals', new V(Number.NaN, 0, 0), new V(Number.NaN, 0, 0), Number.NaN)
    rag.applyBlastImpulse(new V(0, 0, 0), 0, 10)
    rag.applyBlastImpulse(new V(Number.NaN, 0, 0), 5, 10)
    const chestBone = rag.bones.get('chest')!
    chestBone.body.setLinvel({ x: Number.POSITIVE_INFINITY, y: 0, z: 0 }, true)
    chestBone.body.setAngvel({ x: 0, y: Number.POSITIVE_INFINITY, z: 0 }, true)
    run(2)
    let ragAllFiniteAfterPoison = true
    for (const bone of rag.bones.values()) {
      const t = bone.body.translation()
      const r = bone.body.rotation()
      const lv = bone.body.linvel()
      const av = bone.body.angvel()
      if (
        !Number.isFinite(t.x + t.y + t.z + r.x + r.y + r.z + r.w + lv.x + lv.y + lv.z + av.x + av.y + av.z)
      ) {
        ragAllFiniteAfterPoison = false
      }
    }

    // Shift entire coherent ragdoll rigidly so an extremity crosses x > 22.5 -> recovery must preserve chest-to-forearmR joint distance!
    const forearmBone = rag.bones.get('forearmR')!
    const beforeChest = chestBone.body.translation()
    const beforeArm = forearmBone.body.translation()
    const origDist = Math.hypot(
      beforeChest.x - beforeArm.x,
      beforeChest.y - beforeArm.y,
      beforeChest.z - beforeArm.z,
    )
    const shiftToEdge = 22.8 - Math.max(beforeChest.x, beforeArm.x)
    for (const bone of rag.bones.values()) {
      const p = bone.body.translation()
      bone.body.setTranslation({ x: p.x + shiftToEdge, y: Math.max(0.5, p.y), z: p.z }, true)
    }
    rag.update(1 / 60)
    const afterChest = chestBone.body.translation()
    const afterArm = forearmBone.body.translation()
    const afterDist = Math.hypot(
      afterChest.x - afterArm.x,
      afterChest.y - afterArm.y,
      afterChest.z - afterArm.z,
    )
    const ragJointPreservedOnOob =
      Math.abs(afterChest.x) <= 21.05 &&
      Math.abs(afterArm.x) <= 21.05 &&
      Math.abs(afterDist - origDist) < 0.02

    // H8a: Count awake ragdoll Rapier WASM vector calls across 1 full tick + 3 high-Hz sync() frames (must stay <= 55!)
    g.reset()
    parkBots()
    g.player.setTranslation(new V(0, 0.93, 12), true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 6), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    run(2)
    shoot(new V(0, 1.68, 6), 'vx07', 2)
    run(3) // populate postStepCached on tick 1..3
    const awakeRag = g.bots[0].ragdoll!
    let awakeVecCalls = 0
    const restoreAwake: (() => void)[] = []
    for (const bone of awakeRag.bones.values()) {
      const body = bone.body as unknown as Record<string, (...args: unknown[]) => unknown>
      for (const fn of ['translation', 'rotation', 'linvel', 'angvel']) {
        const orig = body[fn]
        body[fn] = (...args: unknown[]) => {
          awakeVecCalls++
          return orig.apply(body, args)
        }
        restoreAwake.push(() => {
          body[fn] = orig
        })
      }
    }
    g.tick()
    g.sync(0.25)
    g.sync(0.5)
    g.sync(0.75)
    for (const r of restoreAwake) r()
    // Before H8: ~199+ WASM vector calls across 1 tick + 3 sync frames; with H8: <= 44!
    const awakeWasmCached = awakeVecCalls <= 55

    // H8b: Let ragdoll sleep, then count isSleeping() calls across 1 tick + 3 sync frames (must be <= 11!)
    g.settings.respawnTime = 30
    g.settings.corpseDuration = Infinity
    for (let i = 0; i < 480 && !awakeRag.sleepSynced; i++) g.tick()
    const ragDidSleep = awakeRag.sleepSynced
    let sleepChecks = 0
    const restoreSleep: (() => void)[] = []
    for (const bone of awakeRag.bones.values()) {
      const body = bone.body as unknown as Record<string, (...args: unknown[]) => unknown>
      const orig = body.isSleeping
      body.isSleeping = (...args: unknown[]) => {
        sleepChecks++
        return orig.apply(body, args)
      }
      restoreSleep.push(() => {
        body.isSleeping = orig
      })
    }
    g.tick()
    g.sync(0.25)
    g.sync(0.5)
    g.sync(0.75)
    for (const r of restoreSleep) r()
    // Only the single authoritative post-step processRagdollImpacts isAsleep() check runs (<= 11 calls)
    const sleepingWasmBatched = ragDidSleep && sleepChecks <= 11

    // 4. H5: Respawn-tick corpse is NOT double-ticked, and living bots / dynamic props recover from horizontal OOB (>23m)
    g.reset()
    parkBots()
    g.settings.respawn = true
    g.settings.respawnTime = 0.5
    g.settings.corpseDuration = 300
    g.player.setTranslation(new V(0, 0.93, 12), true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 6), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    run(2)
    shoot(new V(0, 1.68, 6), 'vx07', 2)
    // Run until right when bot 0 detaches into g.corpses
    let prevBotCorpseAge = g.bots[0].corpseAge
    let detachedAgeDelta = -1
    for (let i = 0; i < 60; i++) {
      prevBotCorpseAge = g.bots[0].corpseAge
      g.tick()
      if (g.corpses.length > 0) {
        detachedAgeDelta = g.corpses[0].age - prevBotCorpseAge
        break
      }
    }
    // Single step (1/60 ≈ 0.01667s), NOT double-stepped (~0.0333s)!
    const noCorpseDoubleTick = detachedAgeDelta > 0.01 && detachedAgeDelta < 0.022

    // Horizontal OOB recovery for living bot and dynamic prop (y = 0.99 > -4, x = 24 > 23)
    const oobBot = g.bots[1]
    const oobProp = g.props[0]
    oobBot.body.setTranslation(new V(24, 0.99, 0), true)
    oobProp.body.setTranslation(new V(-24, 0.65, 0), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.tick()
    const botHorizOobRecovered = Math.abs(oobBot.body.translation().x) < 22
    const propHorizOobRecovered = Math.abs(oobProp.body.translation().x) < 22

    // 5. H6: PostFX probes WebGL2 getInternalformatParameter for RGBA16F MSAA
    const testCanvas = document.createElement('canvas')
    const testRenderer = new T.WebGLRenderer({ canvas: testCanvas, antialias: false })
    const post = new PostFX(testRenderer)
    const postAny = post as unknown as {
      sceneTarget: InstanceType<typeof T.WebGLRenderTarget>
      isSoftware: boolean
    }
    const gl2 = testRenderer.getContext() as WebGL2RenderingContext
    const origGetInternal = gl2.getInternalformatParameter?.bind(gl2)
    let mockedSamples: Int32Array = new Int32Array(0)
    ;(
      gl2 as unknown as { getInternalformatParameter: (...a: unknown[]) => unknown }
    ).getInternalformatParameter = () => mockedSamples
    post.refreshCapabilities()
    postAny.isSoftware = false
    post.resize(640, 360, 1, true)
    const postFloatMsaaZeroClamped = postAny.sceneTarget.samples === 0
    mockedSamples = new Int32Array([2])
    post.refreshCapabilities()
    postAny.isSoftware = false
    post.resize(640, 360, 1, true)
    const postFloatMsaaTwoClamped =
      testRenderer.capabilities.maxSamples >= 2 ? postAny.sceneTarget.samples === 2 : true
    if (origGetInternal) gl2.getInternalformatParameter = origGetInternal
    post.dispose()
    testRenderer.dispose()

    // 6. H9: Tactical A* tracks requested goal so partial paths respect the 0.42s replan throttle
    g.reset()
    g.toggleHostile(false)
    const navBot = g.bots[0]
    navBot.body.setTranslation(new V(-15, 0.99, -6), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    const navAny = g as unknown as {
      nav: { findPath: (...args: unknown[]) => unknown }
      steerAlongNav: (
        b: typeof navBot,
        idx: number,
        pos: InstanceType<typeof V>,
        goal: InstanceType<typeof V>,
        speed: number,
        avoid: InstanceType<typeof V> | undefined,
        out: InstanceType<typeof V>,
      ) => void
    }
    let findPathCalls = 0
    const origFindPath = navAny.nav.findPath.bind(navAny.nav)
    navAny.nav.findPath = (...args: unknown[]) => {
      findPathCalls++
      return origFindPath(...args)
    }
    const partialGoal = new V(16.8, 2.99, -2.8)
    const steerOut = new V()
    navBot.ai.path.length = 0
    navBot.ai.pathTimer = 0
    for (let i = 0; i < 20; i++) {
      navAny.steerAlongNav(navBot, 0, new V(-15, 0.99, -6), partialGoal, 4.2, new V(0, 0.99, 4), steerOut)
      navBot.ai.pathTimer -= 1 / 60
    }
    navAny.nav.findPath = origFindPath
    const navPartialPathThrottled = findPathCalls === 1 && navBot.ai.path.length > 0

    // 7. H10: SVF numerical hardening & DSP buffer finiteness/seam checks
    const svf = new SVF()
    const bad1 = svf.process(1, 1000, Number.NaN, 48000, 'lp')
    const bad2 = svf.process(1, 1000, 0.7, 0, 'lp')
    const bad3 = svf.process(Number.NaN, 1000, 0.7, 48000, 'lp')
    const ok48 = svf.process(1, 1000, 0.7, 48000, 'lp')
    svf.reset()
    const ok22 = svf.process(1, 1000, 0.7, 22050, 'lp')
    const svfHardened =
      Number.isFinite(bad1) &&
      Number.isFinite(bad2) &&
      Number.isFinite(bad3) &&
      Number.isFinite(ok48) &&
      Number.isFinite(ok22) &&
      ok48 !== ok22

    const offCtx = new OfflineAudioContext(2, 48000, 48000)
    const checkFiniteNonZero = (arr: Float32Array) => {
      let peak = 0
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i]
        if (!Number.isFinite(v)) return false
        const a = Math.abs(v)
        if (a > peak) peak = a
      }
      return peak > 0.01
    }
    const irBuf = buildDesertRangeIR(offCtx)
    const ambBuf = buildDesertAmbienceBuffer(offCtx)
    const idleBuf = buildSaberHumLayer(offCtx, 'idle')
    const sizzleBuf = buildSaberHumLayer(offCtx, 'sizzle')
    const k50 = synthK50(48000, 0)
    const m90 = synthM90(48000, 0)
    const exp = synthExplosion(48000, 0)
    const glass = synthGlassBreak(48000, true)
    const idleCh0 = idleBuf.getChannelData(0)
    const sizzleCh0 = sizzleBuf.getChannelData(0)
    const dspWaveformsValid =
      checkFiniteNonZero(irBuf.getChannelData(0)) &&
      checkFiniteNonZero(ambBuf.getChannelData(0)) &&
      checkFiniteNonZero(idleCh0) &&
      checkFiniteNonZero(sizzleCh0) &&
      Math.abs(idleCh0[0] - idleCh0[idleCh0.length - 1]) < 0.05 &&
      Math.abs(sizzleCh0[0] - sizzleCh0[sizzleCh0.length - 1]) < 0.05 &&
      checkFiniteNonZero(k50[0]) &&
      checkFiniteNonZero(m90[0]) &&
      checkFiniteNonZero(exp[0]) &&
      checkFiniteNonZero(glass)

    return {
      shatteredGlassGroupsZero,
      shatteredOpeningHitsConcrete,
      lampGroupsZero,
      crateDestroyedGroupsZero,
      p42DestroyedCrateNoMidAirDecal,
      p42GlassShatterClean,
      groupsRestoredOnReset,
      explicitGestureUnstuck,
      autoRecoveryStillWorksAfterOrphan,
      suspendedPauseToreDownSaber,
      ragAllFiniteAfterPoison,
      ragJointPreservedOnOob,
      awakeWasmCached,
      awakeVecCalls,
      sleepingWasmBatched,
      ragDidSleep,
      sleepChecks,
      noCorpseDoubleTick,
      botHorizOobRecovered,
      propHorizOobRecovered,
      postFloatMsaaZeroClamped,
      postFloatMsaaTwoClamped,
      navPartialPathThrottled,
      svfHardened,
      dspWaveformsValid,
    }
  })

  expect(results).toMatchObject({
    shatteredGlassGroupsZero: true,
    shatteredOpeningHitsConcrete: true,
    lampGroupsZero: true,
    crateDestroyedGroupsZero: true,
    p42DestroyedCrateNoMidAirDecal: true,
    p42GlassShatterClean: true,
    groupsRestoredOnReset: true,
    explicitGestureUnstuck: true,
    autoRecoveryStillWorksAfterOrphan: true,
    suspendedPauseToreDownSaber: true,
    ragAllFiniteAfterPoison: true,
    ragJointPreservedOnOob: true,
    awakeWasmCached: true,
    sleepingWasmBatched: true,
    noCorpseDoubleTick: true,
    botHorizOobRecovered: true,
    propHorizOobRecovered: true,
    postFloatMsaaZeroClamped: true,
    postFloatMsaaTwoClamped: true,
    navPartialPathThrottled: true,
    svfHardened: true,
    dspWaveformsValid: true,
  })
})

test('configurable player jump height (exact apex across heights, gravity & classes) and Advanced/Apex tactical AI', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const aiUrl = '/src/ai.ts'
    const navUrl = '/src/nav.ts'
    const weaponsUrl = '/src/weapons.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { computeGrenadeArc }: typeof import('../src/ai') = await import(aiUrl)
    const { computeSquadSeparation }: typeof import('../src/nav') = await import(navUrl)
    const { SABER_KIT }: typeof import('../src/weapons') = await import(weaponsUrl)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      g.look()
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(Math.max(-0.999, Math.min(0.999, v.y)))
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function countBodies() {
      let n = 0
      g.world.forEachRigidBody(() => n++)
      return n
    }
    function measureJumpPeak(maxTicks = 180) {
      const startY = g.player.translation().y
      g.key('Space')
      g.tick()
      g.release()
      let peakY = startY
      let landed = false
      for (let i = 0; i < maxTicks; i++) {
        g.tick()
        const y = g.player.translation().y
        if (y > peakY) peakY = y
        if (i > 6 && g.grounded) {
          landed = true
          break
        }
      }
      return { rise: peakY - startY, landed }
    }

    const baseChildren = g.scene.children.length
    const baseBodies = countBodies()

    // 1. Configurable Jump Height: exact apex across 0.6m, 3.0m (default), 6.0m super-jump, gravity independence & archetype scaling
    g.reset()
    g.setArchetype('vanguard', true)
    const defaultJump = measureJumpPeak(120)

    g.reset()
    g.settings.jumpHeight = 0.6
    const lowJump = measureJumpPeak(120)

    g.reset()
    g.settings.jumpHeight = 6.0
    const superJump = measureJumpPeak(180)

    // Gravity independence: lowering gravity from 21 to 12 still hits 4.0m apex!
    g.reset()
    g.settings.jumpHeight = 4.0
    g.settings.gravity = 12
    const lowGravJump = measureJumpPeak(200)

    // Archetype scaling: Arc-Soldier (1.14x) > Vanguard (1.0x) > Juggernaut (0.94x) at same setting
    g.reset()
    g.settings.gravity = 21
    g.settings.jumpHeight = 3.0
    g.setArchetype('juggernaut', true)
    const jugJump = measureJumpPeak(160)
    g.reset()
    g.settings.jumpHeight = 3.0
    g.setArchetype('arc', true)
    const arcJump = measureJumpPeak(160)

    // 2. 2.5D Horizon-Shadowcasting Threat Map & Stealth Flanking Pathfinding
    g.reset()
    g.setArchetype('vanguard', true)
    g.settings.jumpHeight = 3.0
    g.nav.updateThreatMap(0, 1.68, 14.3, 0, -1)
    const openCenterExposure = g.nav.exposureAt(0, 6)
    const behindBunkerShadow = g.nav.exposureAt(-10.5, -8.5)
    const behindContainerShadow = g.nav.exposureAt(11.4, -2.2)

    // High-ground elevation check: from Bunker 01 lower roof deck (y = 5.9), cell behind low barrier 0 (1.12m) is exposed!
    g.nav.updateThreatMap(-6.2, 5.9, 0.2, 1, 0.5)
    const lowBarrierExposedFromRoof = g.nav.exposureAt(6.8, 7.6) > 0.2

    // Stealth A* chooses lower-exposure route behind obstacles than direct center path
    g.nav.updateThreatMap(0, 1.68, 14.3, 0, -1)
    const stealthPath = g.nav.findPath(
      new V(8.5, 0.99, 5.0),
      new V(12.5, 0.99, -4.5),
      new V(0, 1.68, 14.3),
      [],
      3.2,
    )
    const stealthPathValid = stealthPath.length >= 2

    // 3. Destructible Cover Breach -> Immediate Cover Displacement in Advanced AI!
    g.rebuildSquad('rifleman')
    g.reset()
    g.setAILevel('advanced')
    g.bots[0].body.setTranslation(new V(5.2, 0.99, 4.3), true)
    g.bots[0].ai.needsCover = true
    g.bots[0].fire = 6
    run(4)
    g.toggleHostile(true)
    let enteredBarrier0 = false
    for (let i = 0; i < 180; i++) {
      g.tick()
      if (
        g.bots[0].ai.coverId === 0 &&
        (g.bots[0].ai.state === 'inCover' || g.bots[0].ai.state === 'seekCover')
      ) {
        enteredBarrier0 = true
        break
      }
    }
    // Demolish all 3 segments of Barrier 0 (simulating player chewing their cover down!)
    for (const seg of g.destructibles.barriers) {
      if (seg.barrierId !== 0) continue
      g.destructibles.applyHit(seg.collider, 'm90', 6, 3)
      g.destructibles.applyHit(seg.collider, 'm90', 6, 3)
    }
    ;(g as unknown as { syncNavBarriers(): void }).syncNavBarriers()
    let displacedFromDemolished = false
    for (let i = 0; i < 25; i++) {
      g.tick()
      if (g.bots[0].ai.coverId !== 0 && g.bots[0].ai.displacing) {
        displacedFromDemolished = true
        break
      }
    }
    const barrier0IntegrityZero = g.destructibles.barrierCoverIntegrity(0) === 0

    // 4. Ignited Explosive Barrel Evasion + Opportunistic Barrel Trap (BARREL!)
    g.rebuildSquad('rifleman')
    g.reset()
    g.setAILevel('advanced')
    const barrel = g.props.find((p) => p.isBarrel)!
    barrel.body.setTranslation(new V(0, 0.54, 7.0), true)
    barrel.ignitedFuse = 2.0
    g.bots[0].body.setTranslation(new V(1.6, 0.99, 7.0), true)
    g.bots[0].fire = 5
    run(3)
    g.toggleHostile(true)
    let evadedIgnitedBarrel = false
    for (let i = 0; i < 30; i++) {
      g.tick()
      if (g.bots[0].ai.state === 'evade') {
        evadedIgnitedBarrel = true
        break
      }
    }

    // Opportunistic Barrel Trap: intact red barrel beside player with Rifleman in clear LOS -> soldier shoots barrel!
    g.rebuildSquad('rifleman')
    g.reset()
    g.setAILevel('advanced')
    const trapBarrel = g.props.find((p) => p.isBarrel)!
    trapBarrel.body.setTranslation(new V(1.5, 0.54, 13.6), true)
    trapBarrel.body.setLinvel(new V(), true)
    trapBarrel.hp = 100
    trapBarrel.ignitedFuse = 0
    g.bots[0].body.setTranslation(new V(0, 0.99, 5.5), true)
    g.bots[0].fire = 0.05
    for (let i = 1; i < g.bots.length; i++) {
      g.bots[i].body.setTranslation(new V(-18, 0.99, -18), true)
      g.bots[i].fire = 10
    }
    run(4)
    g.toggleHostile(true)
    g.bots[0].fire = 0.05
    let tookBarrelTrapShot = false
    for (let i = 0; i < 55; i++) {
      g.tick()
      if (g.bots[0].ai.barrelShotTimer > 0) {
        tookBarrelTrapShot = true
        break
      }
    }

    // 5. Ballistic Velocity Lead Prediction: Advanced/Apex tracks strafing velocity & leads shots; Standard does not!
    g.rebuildSquad('rifleman')
    g.reset()
    g.setAILevel('apex')
    g.bots[0].body.setTranslation(new V(0, 0.99, 3.0), true)
    g.bots[0].fire = 0.45
    for (let i = 1; i < g.bots.length; i++) g.bots[i].fire = 10
    run(4)
    g.toggleHostile(true)
    g.bots[0].fire = 0.45
    g.key('KeyD') // Strafe right (+X)
    let leadDeltaX = 0
    let trackedVelX = 0
    for (let i = 0; i < 65; i++) {
      g.tick()
      trackedVelX = Math.max(trackedVelX, g.squad.estPlayerVel.x)
      const shot = g.shots.find((s) => s.owner === g.bots[0].body)
      if (shot) {
        // Project shot velocity ray forward to player's Z plane to verify lead ahead of current player X
        const tToZ = (g.eye.z - shot.obj.position.z) / Math.max(0.1, shot.vel.z)
        const predictedHitX = shot.obj.position.x + shot.vel.x * tToZ
        leadDeltaX = predictedHitX - g.eye.x
        break
      }
    }
    g.release()

    // Compare Standard mode: estPlayerVel stays 0
    g.rebuildSquad('rifleman')
    g.reset()
    g.setAILevel('standard')
    g.bots[0].body.setTranslation(new V(0, 0.99, 3.0), true)
    run(4)
    g.toggleHostile(true)
    g.key('KeyD')
    run(25)
    g.release()
    const standardVelZero = g.squad.estPlayerVel.lengthSq() === 0

    // 6. Reactive Blade Guard Adaptation: deflecting a round raises guardThreat & triggers frontal HOLD + flushRequested
    g.rebuildSquad('rifleman')
    g.reset()
    g.setAILevel('advanced')
    g.select(SABER_KIT) // Solaris Lightsaber
    run(16)
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.3), true)
    g.bots[0].fire = 0.05
    g.toggleHostile(true)
    g.bots[0].fire = 0.05
    g.yaw = 0
    g.pitch = 0
    g.key('AltFire')
    let guardThreatAfterDeflect = 0
    let flushAfterDeflect = false
    for (let i = 0; i < 160; i++) {
      g.tick()
      if (g.saberDeflections > 0) {
        guardThreatAfterDeflect = g.squad.guardThreat
        g.tick()
        flushAfterDeflect = g.squad.flushRequested
        break
      }
    }
    g.release()

    // 7. Aim-Gaze Awareness & Corner-Swap Peek Feint behind tall Shipping Container 12 in Apex AI!
    g.rebuildSquad('rifleman')
    g.reset()
    g.setAILevel('apex')
    g.player.setTranslation(new V(-12.0, 0.93, -7.2), true)
    g.bots[0].body.setTranslation(new V(-9.0, 0.99, -15.4), true)
    g.bots[0].ai.needsCover = true
    g.bots[0].fire = 10
    for (let i = 1; i < g.bots.length; i++) g.bots[i].fire = 10
    run(4)
    g.toggleHostile(true)
    g.bots[0].fire = 10
    let cornerSwapped = false
    for (let i = 0; i < 240; i++) {
      const b0 = g.bots[0]
      if (b0.ai.coverId >= 0 && !b0.ai.coverLow && b0.ai.hasAltCorner) {
        // Hard-scope straight at their peek corner!
        aim(new V(b0.ai.peekPos.x, b0.ai.peekPos.y + 0.45, b0.ai.peekPos.z))
      }
      g.tick()
      if (b0.ai.cornerSwaps >= 1 && b0.ai.shiftingCorner) {
        cornerSwapped = true
        break
      }
    }

    // 8. Cover-My-Reload, Crossfire Pincer Angles, Reload Punish, Anti-Collinear Spread & Elevated Rooftop Grenade Arc
    g.rebuildSquad('mixed')
    g.reset()
    g.setAILevel('advanced')
    g.bots[0].body.setTranslation(new V(-2.0, 0.99, 6.0), true)
    g.bots[1].body.setTranslation(new V(2.0, 0.99, 6.0), true)
    g.bots[2].body.setTranslation(new V(0.0, 0.99, 3.0), true)
    g.bots[0].ai.ammo = 0 // Triggers reload on tick 1
    run(4)
    g.toggleHostile(true)
    g.bots[0].ai.ammo = 0
    g.mags[0] = 5
    g.key('KeyR') // Player reloads in sight -> triggers playerReloadingSeen!
    g.release()
    let sawCoverAlly = false
    let sawReloadPunish = false
    let sawDesiredAngle = false
    for (let i = 0; i < 30; i++) {
      g.tick()
      if (g.bots.some((b) => b.ai.squadOrder === 'coverAlly')) sawCoverAlly = true
      if (g.squad.playerReloadingSeen) sawReloadPunish = true
      if (g.bots.some((b) => b.ai.hasDesiredAngle)) sawDesiredAngle = true
    }

    // Anti-collinear spread nudges a soldier standing directly behind a teammate along player's line of fire
    const sepOut = new V()
    computeSquadSeparation(
      1,
      new V(0, 0.99, 2.0),
      [new V(0, 0.99, 6.0), new V(0, 0.99, 2.0)],
      [true, true],
      sepOut,
      new V(0, 1.68, 14.3),
    )
    const antiCollinearNudgeX = Math.abs(sepOut.x)

    // Elevated rooftop grenade arc clears 4.3m Bunker roof
    const roofArc = computeGrenadeArc(new V(0, 1.4, 8), new V(-10.5, 4.35, -2.7), 21)
    const roofArcHighVy = roofArc.y > 11.5

    // 9. Clean reset leaves zero scene-child and zero Rapier rigid-body leaks
    g.toggleHostile(false)
    g.rebuildSquad('mixed')
    g.reset()
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const zeroChildLeak = g.scene.children.length === baseChildren + pooledBolts
    const zeroBodyLeak = countBodies() === baseBodies

    return {
      defaultJump,
      lowJump,
      superJump,
      lowGravJump,
      jugJump,
      arcJump,
      openCenterExposure,
      behindBunkerShadow,
      behindContainerShadow,
      lowBarrierExposedFromRoof,
      stealthPathValid,
      enteredBarrier0,
      displacedFromDemolished,
      barrier0IntegrityZero,
      evadedIgnitedBarrel,
      tookBarrelTrapShot,
      trackedVelX,
      leadDeltaX,
      standardVelZero,
      guardThreatAfterDeflect,
      flushAfterDeflect,
      cornerSwapped,
      sawCoverAlly,
      sawReloadPunish,
      sawDesiredAngle,
      antiCollinearNudgeX,
      roofArcHighVy,
      zeroChildLeak,
      zeroBodyLeak,
    }
  })

  expect(results).toMatchObject({
    defaultJump: { landed: true },
    lowJump: { landed: true },
    superJump: { landed: true },
    lowGravJump: { landed: true },
    jugJump: { landed: true },
    arcJump: { landed: true },
    lowBarrierExposedFromRoof: true,
    stealthPathValid: true,
    enteredBarrier0: true,
    displacedFromDemolished: true,
    barrier0IntegrityZero: true,
    evadedIgnitedBarrel: true,
    tookBarrelTrapShot: true,
    standardVelZero: true,
    flushAfterDeflect: true,
    cornerSwapped: true,
    sawCoverAlly: true,
    sawReloadPunish: true,
    sawDesiredAngle: true,
    roofArcHighVy: true,
    zeroChildLeak: true,
    zeroBodyLeak: true,
  })
  // Exact jump height calibration across settings, gravity, and classes
  expect(results.defaultJump.rise).toBeGreaterThan(2.85)
  expect(results.defaultJump.rise).toBeLessThan(3.15)
  expect(results.lowJump.rise).toBeGreaterThan(0.5)
  expect(results.lowJump.rise).toBeLessThan(0.7)
  expect(results.superJump.rise).toBeGreaterThan(5.75)
  expect(results.superJump.rise).toBeLessThan(6.25)
  expect(results.lowGravJump.rise).toBeGreaterThan(3.75)
  expect(results.lowGravJump.rise).toBeLessThan(4.25)
  expect(results.arcJump.rise).toBeGreaterThan(results.jugJump.rise + 0.45)

  // Threat map exposure vs sightline shadow
  expect(results.openCenterExposure).toBeGreaterThan(0.7)
  expect(results.behindBunkerShadow).toBeLessThan(0.05)
  expect(results.behindContainerShadow).toBeLessThan(0.05)

  // Ballistic lead, guard threat & anti-collinear spread
  expect(results.trackedVelX).toBeGreaterThan(2.5)
  expect(results.leadDeltaX).toBeGreaterThan(0.35)
  expect(results.guardThreatAfterDeflect).toBeGreaterThan(0.8)
  expect(results.antiCollinearNudgeX).toBeGreaterThan(0.8)
})

test('cutting-edge graphics & gore realism: PBR materials, meniscus blood pools, arterial strands, visor blood, and PostFX pipeline', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const harnessUrl = '/tests/harness.ts'
    const artUrl = '/src/art.ts'
    const shadersUrl = '/src/shaders.ts'
    const postfxUrl = '/src/postfx.ts'
    const impactsUrl = '/src/impacts.ts'

    const T: typeof import('three') = await import(threeUrl)
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { surface, fleshMat, boneMat, tacticalCloth, gunmetal, gripPolymer }: typeof import('../src/art') =
      await import(artUrl)
    const { createHolographicOpticMaterial }: typeof import('../src/shaders') = await import(shadersUrl)
    const { PostFX }: typeof import('../src/postfx') = await import(postfxUrl)
    const { WOUND_PX }: typeof import('../src/impacts') = await import(impactsUrl)

    // 1. Procedural PBR material library invariants
    const strataMat = surface(0xffffff, 'strata', 3, 2)
    const strataValid =
      strataMat.isMeshStandardMaterial && !!strataMat.map && !!strataMat.normalMap && !!strataMat.roughnessMap
    const flesh = fleshMat(0x881016) as unknown as InstanceType<typeof T.MeshPhysicalMaterial>
    const fleshPhysical =
      Boolean(flesh.isMeshPhysicalMaterial) && flesh.clearcoat >= 0.9 && flesh.clearcoatRoughness <= 0.1
    const bone = boneMat(0xd6c7ae) as unknown as InstanceType<typeof T.MeshStandardMaterial>
    const boneValid = Boolean(bone.isMeshStandardMaterial) && bone.userData.matKind === 'bone'
    const clothCamo = tacticalCloth(0x4d5940, 0x3b4431, 0x7b6d52)
    const clothPlain = tacticalCloth(0x4d5940)
    const clothValid =
      !!clothCamo.map &&
      !!clothCamo.normalMap &&
      !!clothCamo.roughnessMap &&
      clothPlain.map === null &&
      !!clothPlain.normalMap
    const gun = gunmetal(0x283039)
    const grip = gripPolymer(0x24282e)
    const weaponMatsValid = !!gun.map && !!gun.normalMap && !!grip.normalMap && !!grip.roughnessMap
    const holo = createHolographicOpticMaterial('eotech', 0xff5a22, 0x264852)
    const holoValid =
      'isShaderMaterial' in holo && Boolean(holo.isShaderMaterial) && holo.transparent && !holo.depthWrite

    // 2. Gore realism: cohesive arterial strands, meniscus normal-mapped blood pools, 512px wounds, and CQB visor blood
    const g = await createSandbox()
    g.toggleHostile(false)
    g.settings.respawn = false
    const baseChildren = g.scene.children.length
    const goreAny = g.gore as unknown as {
      strandCount: number
      pools: { mat: InstanceType<typeof T.MeshPhysicalMaterial> }[]
    }

    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }
    const aim = (target: InstanceType<typeof V>) => {
      g.look()
      const d = target.clone().sub(g.eye)
      g.yaw = Math.atan2(-d.x, -d.z)
      g.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
      g.look()
    }

    g.selectWeapon('sg12')
    g.player.setTranslation(new V(0, 1.0, 10.2), true)
    const bot = g.bots[1]
    bot.body.setTranslation(new V(0, 0.99, 7.6), true)
    bot.body.setLinvel(new V(0, 0, 0), true)
    run(8)
    const p = bot.body.translation()
    aim(new V(p.x - 0.3, 1.26, p.z))
    g.key('Fire')
    run(1)
    g.release()
    run(6)

    const strandsActive = goreAny.strandCount > 0
    const visorBloodTriggered = g.lensBlood > 0.25
    const peakLensBlood = g.lensBlood

    // Let blood settle into pools and visor droplets slide/decay
    run(75)
    const poolCount = goreAny.pools.length
    const poolMat = goreAny.pools[0]?.mat
    const meniscusPoolValid =
      poolCount > 0 &&
      !!poolMat &&
      'isMeshPhysicalMaterial' in poolMat &&
      Boolean(poolMat.isMeshPhysicalMaterial) &&
      poolMat.clearcoat > 0.15 &&
      poolMat.normalMap !== null
    const visorBloodDecayed = g.lensBlood < peakLensBlood && g.lensBloodSlide > 0.05

    // Reset must clear visor blood, dust, strands, pools, and preserve exact scene child count
    g.reset()
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const resetClean =
      g.lensBlood === 0 &&
      g.lensDust === 0 &&
      goreAny.strandCount === 0 &&
      goreAny.pools.length === 0 &&
      g.scene.children.length === baseChildren + pooledBolts

    // 3. PostFX pipeline render, resize, and disposal with new uniforms
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const renderer = new T.WebGLRenderer({ canvas, antialias: false })
    renderer.setSize(320, 180, false)
    const post = new PostFX(renderer)
    post.resize(320, 180, 1)
    const testScene = new T.Scene()
    const testCam = new T.PerspectiveCamera(68, 320 / 180, 0.1, 100)
    post.render(testScene, testCam, null, null, {
      time: 1.2,
      bulletTime: 0.4,
      damage: 0.15,
      lowHealth: 0.1,
      suppression: 0.2,
      shake: 0.05,
      flash: 0.1,
      lensBlood: 0.65,
      lensBloodSeed: 0.42,
      lensBloodSlide: 0.2,
      lensDust: 0.35,
      outdoor: 1,
    })
    post.resize(480, 270, 1)
    post.render(testScene, testCam, null, null, {
      time: 1.5,
      bulletTime: 0,
      damage: 0,
      lowHealth: 0,
      suppression: 0,
      shake: 0,
      flash: 0,
      lensBlood: 0,
      lensBloodSeed: 0,
      lensBloodSlide: 0,
      lensDust: 0,
      outdoor: 1,
    })
    const glErr = renderer.getContext().getError()
    post.dispose()
    renderer.dispose()

    return {
      woundPx: WOUND_PX,
      strataValid,
      fleshPhysical,
      boneValid,
      clothValid,
      weaponMatsValid,
      holoValid,
      strandsActive,
      visorBloodTriggered,
      meniscusPoolValid,
      visorBloodDecayed,
      resetClean,
      glErrorZero: glErr === 0,
    }
  })

  expect(results).toEqual({
    woundPx: 512,
    strataValid: true,
    fleshPhysical: true,
    boneValid: true,
    clothValid: true,
    weaponMatsValid: true,
    holoValid: true,
    strandsActive: true,
    visorBloodTriggered: true,
    meniscusPoolValid: true,
    visorBloodDecayed: true,
    resetClean: true,
    glErrorZero: true,
  })
})

test('hardening pass 4 invariants: limiter ceiling, single range slab & ragdoll sleep, shared geometries, PMREM/software shaders, PostFX RTT/depth MSAA & audio cascade/saber suspend', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const harnessUrl = '/tests/harness.ts'
    const audioUrl = '/src/audio.ts'
    const artUrl = '/src/art.ts'
    const impactsUrl = '/src/impacts.ts'
    const desertUrl = '/src/desert.ts'
    const shadersUrl = '/src/shaders.ts'
    const postfxUrl = '/src/postfx.ts'
    const T: typeof import('three') = await import(threeUrl)
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)
    const { box, metal }: typeof import('../src/art') = await import(artUrl)
    const { getWorldDecalAtlas }: typeof import('../src/impacts') = await import(impactsUrl)
    const { desert }: typeof import('../src/desert') = await import(desertUrl)
    const { isSoftwareRenderMode, setSoftwareRenderMode }: typeof import('../src/shaders') = await import(
      shadersUrl
    )
    const { PostFX }: typeof import('../src/postfx') = await import(postfxUrl)

    // 1. H1: Master brickwall limiter uses oversample='none' and strictly prevents Gibbs >1.0 clipping even at volume=1.0
    const renderLimiterPeak = async (vol: number) => {
      const sr = 48000
      const off = new OfflineAudioContext(2, Math.floor(sr * 1.4), sr)
      const audio = new AudioFX()
      audio.volume = vol
      const createdShapers: WaveShaperNode[] = []
      const origCreateWS = off.createWaveShaper.bind(off)
      off.createWaveShaper = () => {
        const ws = origCreateWS()
        createdShapers.push(ws)
        return ws
      }
      audio.start(off)
      const oversample = createdShapers[0]?.oversample ?? 'missing'
      audio.setListener(new V(0, 1.65, 14), new V(1, 0, 0))
      audio.timeOffset = 0.05
      audio.impact('thermal', new V(0.5, 1.6, 13.7), 1.4)
      audio.dismember(new V(0.5, 1.6, 13.7))
      audio.headshot(new V(0.5, 1.6, 13.7), true)
      audio.timeOffset = 0.11
      audio.bulletWhiz(new V(0.7, 1.6, 13.7), 0.98)
      audio.explosion(new V(0.6, 1.5, 13.5))
      const buf = await off.startRendering()
      let peak = 0
      let clipped = 0
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch)
        for (let i = 0; i < d.length; i++) {
          const a = Math.abs(d[i])
          if (a > peak) peak = a
          if (a >= 0.999) clipped++
        }
      }
      return { oversample, peak, clipped }
    }
    const limFull = await renderLimiterPeak(1.0)
    const limDefault = await renderLimiterPeak(0.85)
    const limiterBrickwallSafe =
      limFull.oversample === 'none' &&
      limFull.clipped === 0 &&
      limFull.peak > 0.3 &&
      limFull.peak < 0.99 &&
      limDefault.clipped === 0 &&
      limDefault.peak <= 0.81

    // 2. H2: Dustfall Range has no duplicate coplanar slab collider at y=-0.1, and ragdoll settles/sleeps & wakes cleanly
    const g = await createSandbox()
    g.settings.respawn = false
    g.settings.corpseDuration = 300
    g.toggleHostile(false)

    let coplanarSlabColliders = 0
    g.world.forEachCollider((col) => {
      const t = col.translation()
      if (Math.abs(t.x) < 0.05 && Math.abs(t.y + 0.1) < 0.02 && Math.abs(t.z - 10) < 0.1) {
        coplanarSlabColliders++
      }
    })
    const noCoplanarRangeSlab = coplanarSlabColliders === 0

    // Kill a bot right on the concrete firing slab and confirm rapid sleep convergence + wake/re-sleep
    g.player.setTranslation(new V(0, 0.93, 14), true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 9.5), true)
    for (let i = 1; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(-18 + i * 3, 0.99, -18), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.tick()
    g.select(1) // K-50
    for (let i = 0; i < 35; i++) g.tick()
    const aim = new V(0, 1.56, 9.5).sub(g.eye).normalize()
    g.yaw = Math.atan2(-aim.x, -aim.z)
    g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, aim.y)))
    g.look()
    g.key('Fire')
    for (let i = 0; i < 3 && !g.bots[0].ragdoll; i++) g.tick()
    g.keys.delete('Fire')
    const rag = g.bots[0].ragdoll
    let sleptTicks = -1
    for (let i = 0; i < 420; i++) {
      g.tick()
      if (rag && rag.isAsleep()) {
        sleptTicks = i
        break
      }
    }
    let wokeAndReslept = false
    if (rag && sleptTicks >= 0) {
      const cPos = rag.getCenter(new V())
      rag.applyBlastImpulse(cPos, 4, 12)
      const woke = !rag.isAsleep()
      let reslept = false
      for (let i = 0; i < 420; i++) {
        g.tick()
        if (rag.isAsleep()) {
          reslept = true
          break
        }
      }
      wokeAndReslept = woke && reslept
    }

    // 3. H6: Shared cube & tileGeos marked shared, and sector switches never dispose shared cube geometry
    const probeBox = box(new T.Group(), 0xffffff, 0, 0, 0, 1, 1, 1)
    const sharedCubeGeo = probeBox.geometry
    const cubeMarkedShared = sharedCubeGeo.userData?.shared === true
    let cubeDisposeEvents = 0
    const onCubeDispose = () => {
      cubeDisposeEvents++
    }
    sharedCubeGeo.addEventListener('dispose', onCubeDispose)
    g.setMode('mission')
    g.setMode('airstrike')
    g.setMode('sandbox')
    sharedCubeGeo.removeEventListener('dispose', onCubeDispose)
    const sharedCubeNeverDisposed = cubeDisposeEvents === 0

    const atlas = getWorldDecalAtlas()
    const tileGeosShared = Object.values(atlas.tileGeos).every((geo) => geo.userData?.shared === true)

    // 4. H7: Sky PMREM stays <= 768x1024 (canonical 256 face) & import-time materials honor dynamic setSoftwareRenderMode
    const prevSw = isSoftwareRenderMode()
    const cachedMetal = metal(0x28333d, 0.36, 0.78) as InstanceType<typeof T.MeshStandardMaterial>
    setSoftwareRenderMode(false)
    const hwKey = cachedMetal.customProgramCacheKey()
    setSoftwareRenderMode(true)
    const swKey = cachedMetal.customProgramCacheKey()
    setSoftwareRenderMode(prevSw)
    const dynamicShaderModeToggle = hwKey.includes('oso-batch-pbr-v1-metal') && swKey === ''

    const testCanvas = document.createElement('canvas')
    const testRenderer = new T.WebGLRenderer({ canvas: testCanvas, antialias: false })
    const skyScene = new T.Scene()
    const { bakeSky } = desert(skyScene, { highQualityShadows: true })
    setSoftwareRenderMode(false)
    bakeSky(testRenderer)
    setSoftwareRenderMode(prevSw)
    const envImg = (skyScene.environment as unknown as { image?: { width: number; height: number } })?.image
    const pmremBounded = !!envImg && envImg.width <= 768 && envImg.height <= 1024

    // 5. H8: PostFX disables worldTarget MSAA on WEBGL_multisampled_render_to_texture, intersects color+depth samples, & sanitizes NaN bloom
    const post = new PostFX(testRenderer)
    const postAny = post as unknown as {
      sceneTarget: InstanceType<typeof T.WebGLRenderTarget>
      worldTarget: InstanceType<typeof T.WebGLRenderTarget> | null
      threshMat: InstanceType<typeof T.ShaderMaterial>
      isSoftware: boolean
      useDepthFx: boolean
    }
    const gl2 = testRenderer.getContext() as WebGL2RenderingContext
    const origGetInternal = gl2.getInternalformatParameter?.bind(gl2)
    const extObj = testRenderer.extensions as unknown as { has: (name: string) => boolean }
    const origExtHas = extObj.has.bind(extObj)

    // Mock non-4x color samples [8, 2] + depth samples [8, 4, 2] -> must select 2 (not 4!)
    ;(
      gl2 as unknown as { getInternalformatParameter: (t: number, fmt: number, p: number) => unknown }
    ).getInternalformatParameter = (_t: number, fmt: number) =>
      fmt === gl2.DEPTH_COMPONENT24 ? new Int32Array([8, 4, 2]) : new Int32Array([8, 2])
    extObj.has = (name: string) =>
      name === 'WEBGL_multisampled_render_to_texture' ? false : origExtHas(name)
    post.refreshCapabilities()
    postAny.isSoftware = false
    postAny.useDepthFx = true
    post.resize(640, 360, 1, true)
    const non4xSampleSelectedTwo =
      testRenderer.capabilities.maxSamples >= 2 ? postAny.sceneTarget.samples === 2 : true

    // Mock WEBGL_multisampled_render_to_texture -> worldTarget must have samples=0 while sceneTarget keeps MSAA
    extObj.has = (name: string) => (name === 'WEBGL_multisampled_render_to_texture' ? true : origExtHas(name))
    post.refreshCapabilities()
    postAny.isSoftware = false
    postAny.useDepthFx = true
    post.resize(640, 360, 1, true)
    const rttDisablesWorldMsaa =
      postAny.worldTarget !== null &&
      postAny.worldTarget.samples === 0 &&
      (testRenderer.capabilities.maxSamples >= 2 ? postAny.sceneTarget.samples === 2 : true)

    const bloomSanitizesNan = postAny.threshMat.fragmentShader.includes('isnan(')
    extObj.has = origExtHas
    if (origGetInternal) gl2.getInternalformatParameter = origGetInternal
    post.dispose()
    testRenderer.dispose()

    // 6. H10: Same-tick blast dedup (keeping distinct severity variants), UI bus voice headroom, & saber teardown on suspendLiveContext
    const audioMock = new AudioFX()
    const sr = 48000
    const offDedup = new OfflineAudioContext(2, Math.floor(sr * 0.5), sr)
    audioMock.volume = 0.8
    audioMock.start(offDedup)
    let playBufferCalls = 0
    const audioAny = audioMock as unknown as {
      playBuffer: (...a: unknown[]) => void
      hasVoiceHeadroom: (bus: 'weapon' | 'world' | 'ui') => boolean
      activeVoices: number
      offline: boolean
      ctx: BaseAudioContext | null
      wantSuspended: boolean
      saberReady: boolean
      saberMasterGain: GainNode | null
      suspendLiveContext: (c: BaseAudioContext) => void
      ensureSaberContinuous: () => void
    }
    const origPlayBuf = audioAny.playBuffer.bind(audioMock)
    audioAny.playBuffer = (...a: unknown[]) => {
      playBufferCalls++
      return origPlayBuf(...a)
    }
    audioMock.timeOffset = 0.1
    // 10 same-tick identical explosions -> deduplicated to 1
    for (let i = 0; i < 10; i++) audioMock.explosion(new V(0, 1, 10))
    const expAfterStorm = playBufferCalls
    // Distinct severity variants in the same tick (crack vs shatter) both play!
    audioMock.glassBreak(false, new V(0, 1, 10))
    audioMock.glassBreak(true, new V(0, 1, 10))
    audioMock.glassBreak(true, new V(0, 1, 10))
    const glassDistinctPlayed = playBufferCalls - expAfterStorm === 2

    // Dedicated UI voice headroom at activeVoices === 52
    audioAny.offline = false
    audioAny.activeVoices = 52
    const uiVoiceHeadroomReserved =
      !audioAny.hasVoiceHeadroom('world') &&
      !audioAny.hasVoiceHeadroom('weapon') &&
      audioAny.hasVoiceHeadroom('ui')

    // Continuous saber tears down cleanly when suspendLiveContext completes while wantSuspended is true
    let fakeState: AudioContextState = 'running'
    const fakeCtx = new OfflineAudioContext(2, 4800, 48000) as unknown as AudioContext & {
      suspend: () => Promise<void>
    }
    Object.defineProperty(fakeCtx, 'state', { get: () => fakeState, configurable: true })
    fakeCtx.suspend = async () => {
      fakeState = 'suspended'
    }
    const saberAudio = new AudioFX()
    saberAudio.volume = 0.75
    saberAudio.start(fakeCtx as unknown as OfflineAudioContext)
    const saberAny = saberAudio as unknown as {
      offline: boolean
      wantSuspended: boolean
      saberReady: boolean
      saberMasterGain: GainNode | null
      suspendLiveContext: (c: BaseAudioContext) => void
      ensureSaberContinuous: () => void
    }
    saberAny.offline = false
    for (let i = 0; i < 4; i++) saberAny.ensureSaberContinuous()
    const saberWasActive = saberAny.saberReady && Boolean(saberAny.saberMasterGain)
    saberAny.wantSuspended = true
    saberAny.suspendLiveContext(fakeCtx)
    await new Promise((r) => setTimeout(r, 20))
    const saberTornDownOnSuspend = saberWasActive && !saberAny.saberReady && !saberAny.saberMasterGain

    return {
      limiterBrickwallSafe,
      noCoplanarRangeSlab,
      sleptWithinBudget: sleptTicks >= 0,
      wokeAndReslept,
      cubeMarkedShared,
      sharedCubeNeverDisposed,
      tileGeosShared,
      dynamicShaderModeToggle,
      pmremBounded,
      non4xSampleSelectedTwo,
      rttDisablesWorldMsaa,
      bloomSanitizesNan,
      blastDedupWorks: expAfterStorm === 1 && glassDistinctPlayed,
      uiVoiceHeadroomReserved,
      saberTornDownOnSuspend,
    }
  })

  expect(results).toEqual({
    limiterBrickwallSafe: true,
    noCoplanarRangeSlab: true,
    sleptWithinBudget: true,
    wokeAndReslept: true,
    cubeMarkedShared: true,
    sharedCubeNeverDisposed: true,
    tileGeosShared: true,
    dynamicShaderModeToggle: true,
    pmremBounded: true,
    non4xSampleSelectedTwo: true,
    rttDisablesWorldMsaa: true,
    bloomSanitizesNan: true,
    blastDedupWorks: true,
    uiVoiceHeadroomReserved: true,
    saberTornDownOnSuspend: true,
  })
})

test('hardening pass 5 invariants: WebGL2 half-float/PMREM/shadow/SW guards, instanced desert & indexed bake, PointLight/Arc/View/Airstrike, broadPhase LOS, gen-stamped Nav, VFX streaming & wound PBR, audio Hi-Res/Nyquist & soldier dedup', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const harnessUrl = '/tests/harness.ts'
    const postfxUrl = '/src/postfx.ts'
    const desertUrl = '/src/desert.ts'
    const artUrl = '/src/art.ts'
    const modelsUrl = '/src/models.ts'
    const viewUrl = '/src/view.ts'
    const impactsUrl = '/src/impacts.ts'
    const soldierUrl = '/src/soldier.ts'
    const navUrl = '/src/nav.ts'
    const aiUrl = '/src/ai.ts'
    const audioUrl = '/src/audio.ts'
    const dspUrl = '/src/audioDsp.ts'

    const T: typeof import('three') = await import(threeUrl)
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { PostFX, detectSoftwareRenderer }: typeof import('../src/postfx') = await import(postfxUrl)
    const { desert }: typeof import('../src/desert') = await import(desertUrl)
    const { bake, box, cylinder, lit }: typeof import('../src/art') = await import(artUrl)
    const { lightsaber, spell }: typeof import('../src/models') = await import(modelsUrl)
    const { View }: typeof import('../src/view') = await import(viewUrl)
    const { WOUND_PX, getWoundTextureSet }: typeof import('../src/impacts') = await import(impactsUrl)
    const { createSoldierTarget, disposeSoldier }: typeof import('../src/soldier') = await import(soldierUrl)
    const { TacticalNav }: typeof import('../src/nav') = await import(navUrl)
    const { findSafeVipCover }: typeof import('../src/ai') = await import(aiUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)
    const {
      buildDesertRangeIR,
      synthAirstrikeBlast,
      synthGlassBreak,
      synthJetFlyover,
    }: typeof import('../src/audioDsp') = await import(dspUrl)

    // 1. H1: Half-float-only MSAA fail-safe, non-float PMREM skip, shadow clamping & broadened SW detection
    const testCanvas = document.createElement('canvas')
    const testRenderer = new T.WebGLRenderer({ canvas: testCanvas, antialias: false })
    const gl2 = testRenderer.getContext() as WebGL2RenderingContext
    const origGetParam = gl2.getParameter.bind(gl2)
    const origGetExt = gl2.getExtension.bind(gl2)
    ;(gl2 as unknown as { getExtension: (name: string) => unknown }).getExtension = (name: string) =>
      name === 'WEBGL_debug_renderer_info' ? null : origGetExt(name)
    ;(gl2 as unknown as { getParameter: (p: number) => unknown }).getParameter = (p: number) =>
      p === gl2.RENDERER ? 'ANGLE (Microsoft Basic Render Driver Direct3D11)' : origGetParam(p)
    const detectsWarpFallback = detectSoftwareRenderer(testRenderer)
    ;(gl2 as unknown as { getExtension: typeof origGetExt }).getExtension = origGetExt
    ;(gl2 as unknown as { getParameter: typeof origGetParam }).getParameter = origGetParam

    const post = new PostFX(testRenderer)
    const postAny = post as unknown as {
      sceneTarget: InstanceType<typeof T.WebGLRenderTarget>
      isSoftware: boolean
      useHalfFloat: boolean
      gtaoMat: InstanceType<typeof T.ShaderMaterial>
      worldEnhanceMat: InstanceType<typeof T.ShaderMaterial>
      compMat: InstanceType<typeof T.ShaderMaterial>
    }
    const extObj = testRenderer.extensions as unknown as { has: (name: string) => boolean }
    const origExtHas = extObj.has.bind(extObj)
    // Half-float ONLY (no EXT_color_buffer_float) -> must fail-safe to samples = 0
    extObj.has = (name: string) =>
      name === 'EXT_color_buffer_float'
        ? false
        : name === 'EXT_color_buffer_half_float'
          ? true
          : origExtHas(name)
    post.refreshCapabilities()
    postAny.isSoftware = false
    post.resize(320, 180, 1, true)
    const halfFloatOnlyMsaaZero = postAny.useHalfFloat && postAny.sceneTarget.samples === 0

    // Non-float-renderable GPU -> bakeSky skips PMREMGenerator cleanly (scene.environment === null)
    extObj.has = (name: string) =>
      name === 'EXT_color_buffer_float' || name === 'EXT_color_buffer_half_float' ? false : origExtHas(name)
    const dScene = new T.Scene()
    const extraScene = new T.Scene()
    const dApi = desert(dScene, { highQualityShadows: true, maxShadowSize: 1024 })
    dApi.bakeSky(testRenderer, extraScene)
    const nonFloatPmremSkipped = dScene.environment === null && extraScene.environment === null
    const sunLight = dScene.children.find(
      (c) => (c as { isDirectionalLight?: boolean }).isDirectionalLight && c.castShadow,
    ) as InstanceType<typeof T.DirectionalLight> | undefined
    const shadowClamped =
      !!sunLight && sunLight.shadow.mapSize.x === 1024 && sunLight.shadow.mapSize.y === 1024
    extObj.has = origExtHas

    // H5: Shader dead-work guards present
    const postShadersTrimmed =
      postAny.worldEnhanceMat.fragmentShader.includes('radialFalloff > 0.004') &&
      postAny.compMat.fragmentShader.includes('dot(d, d) > maxR * maxR') &&
      !postAny.gtaoMat.fragmentShader.includes('vec3 V = normalize(-P)')

    post.dispose()
    testRenderer.dispose()

    // 2. H3 + H10(art): Desert detail uses 3 InstancedMeshes; bake() preserves indexed geometry & castShadow flags
    const instancedDetails: InstanceType<typeof T.InstancedMesh>[] = []
    dScene.traverse((o) => {
      const im = o as unknown as { isInstancedMesh?: boolean; count?: number }
      if (im.isInstancedMesh && (im.count ?? 0) > 100 && im.count !== 180) {
        instancedDetails.push(o as InstanceType<typeof T.InstancedMesh>)
      }
    })
    const desertDetailInstanced =
      instancedDetails.length === 3 &&
      instancedDetails.filter((m) => m.castShadow).length === 1 &&
      instancedDetails.filter((m) => !m.castShadow).length === 2 &&
      instancedDetails.every((m) => m.boundingSphere !== null && m.boundingSphere.radius > 10)

    const bakeGrp = new T.Group()
    box(bakeGrp, 0x778899, 0, 0, 0, 1, 1, 1, 0.05) // non-indexed RoundedBox
    cylinder(bakeGrp, 0x778899, 2, 0, 0, 0.4, 1.2, 16) // indexed Cylinder
    const b3 = box(bakeGrp, 0x778899, -2, 0, 0, 0.5, 0.5, 0.5)
    b3.castShadow = false
    const litMesh = box(bakeGrp, lit(0x38e4ff, 2.0), 0, 2, 0, 0.2, 0.2, 0.2)
    const litNoShadowBeforeBake = !litMesh.castShadow && !litMesh.receiveShadow
    bake(bakeGrp)
    const bakedMeshes = bakeGrp.children.filter((c) => (c as { isMesh?: boolean }).isMesh) as InstanceType<
      typeof T.Mesh
    >[]
    const indexedMixedBake = bakedMeshes.some(
      (m) =>
        m.castShadow &&
        m.geometry.index !== null &&
        m.geometry.attributes.position.count < m.geometry.index.count,
    )
    const respectsCastShadowFalse = bakedMeshes.some((m) => !m.castShadow && m.receiveShadow)
    const keepSharedCubeIntact = b3.geometry.userData?.shared === true

    // 3. H4: Zero child PointLights on saber/spell, baked spell orb + 2 glow sprites, lazy 3P operator, cloned airstrike
    const sb = lightsaber()
    const sp = spell()
    let modelPointLights = 0
    sb.p.traverse((o) => {
      if ((o as { isPointLight?: boolean }).isPointLight) modelPointLights++
    })
    sp.p.traverse((o) => {
      if ((o as { isPointLight?: boolean }).isPointLight) modelPointLights++
    })
    const orbMeshes = sp.orb.children.filter((c) => (c as { isMesh?: boolean }).isMesh)
    const orbSprites = sp.orb.children.filter((c) => (c as { isSprite?: boolean }).isSprite)
    const spellOrbBakedClean =
      modelPointLights === 0 &&
      sp.p.children[1] === sp.orb &&
      orbMeshes.length <= 4 &&
      orbMeshes.every((m) => !m.castShadow) &&
      orbSprites.length === 2

    const g = await createSandbox()
    g.toggleHostile(false)
    const view = new View(g)
    const viewAny = view as unknown as {
      operator?: unknown
      thirdWeapons: Record<string, InstanceType<typeof T.Object3D>>
    }
    const operatorLazyBefore3P = viewAny.operator === undefined
    g.settings.third = true
    g.look()
    view.update(0.016)
    const operatorCreatedOn3P = viewAny.operator !== undefined
    g.settings.third = false
    g.look()
    view.update(0.016)

    const airAny = g.airstrike as unknown as {
      jets: { root: InstanceType<typeof T.Group>; afterburnerGroup: InstanceType<typeof T.Group> }[]
      bombs: { mesh: InstanceType<typeof T.Group> }[]
    }
    const findFirstGeo = (obj: InstanceType<typeof T.Object3D>) => {
      let geo: InstanceType<typeof T.BufferGeometry> | null = null
      obj.traverse((o) => {
        if (!geo && (o as { isMesh?: boolean }).isMesh) geo = (o as InstanceType<typeof T.Mesh>).geometry
      })
      return geo
    }
    const airstrikeClonedClean =
      airAny.jets.length === 2 &&
      airAny.jets[0].afterburnerGroup !== airAny.jets[1].afterburnerGroup &&
      findFirstGeo(airAny.jets[0].root) === findFirstGeo(airAny.jets[1].root) &&
      airAny.bombs.length === 6 &&
      findFirstGeo(airAny.bombs[0].mesh) === findFirstGeo(airAny.bombs[1].mesh)

    // 4. H6: Destructible see-through glass counter & fast two-phase visual LOS
    const sandboxNoSeeThrough = !g.destructibles.hasActiveSeeThroughGlass()
    g.setMode('mission')
    const missionHasSeeThrough = g.destructibles.hasActiveSeeThroughGlass()
    const firstSeeThrough = g.destructibles.glassPanes.find((p) => p.seeThrough && p.stage < 2)
    let glassLosAccurate = false
    if (firstSeeThrough) {
      const pPos = firstSeeThrough.worldCenter
      const nrm = firstSeeThrough.normal
      const from = pPos.clone().addScaledVector(nrm, 1.5)
      const to = pPos.clone().addScaledVector(nrm, -1.5)
      // Clear glass lets visual LOS pass through!
      const throughIntact = g.hasVisualLos(from, to)
      glassLosAccurate =
        throughIntact && g.destructibles.isSeeThroughGlassHandle(firstSeeThrough.collider.handle)
    }
    g.setMode('sandbox')

    // 5. H7: Generation-stamped TacticalNav wraparound & findSafeVipCover pre-LOS pruning equivalence
    const nav = new TacticalNav({
      minX: -12,
      maxX: 12,
      minZ: -12,
      maxZ: 12,
      cellSize: 1,
      obstacles: [{ x: 0, z: 0, halfW: 1, halfD: 6, yaw: 0, height: 3 }],
      elevationFn: () => 0,
    })
    const navAny = nav as unknown as { searchGen: number }
    navAny.searchGen = 0xfffffffe
    const pWrap1 = nav.findPath(new V(-8, 0, 0), new V(8, 0, 0))
    const pWrap2 = nav.findPath(new V(8, 0, 0), new V(-8, 0, 0))
    const navWrapSafe = pWrap1.length >= 2 && pWrap2.length >= 2 && navAny.searchGen < 10

    const spots = [
      { x: 0, y: 0, z: 0, low: true, side: 'center' as const, coverId: 1 },
      { x: 10, y: 0, z: 0, low: true, side: 'east' as const, coverId: 2 },
      { x: 20, y: 0, z: 0, low: true, side: 'east' as const, coverId: 3 },
      { x: 30, y: 0, z: 0, low: true, side: 'east' as const, coverId: 4 },
      { x: 40, y: 0, z: 0, low: true, side: 'east' as const, coverId: 5 },
      { x: 50, y: 0, z: 0, low: true, side: 'east' as const, coverId: 6 },
      { x: 60, y: 0, z: 0, low: true, side: 'east' as const, coverId: 7 },
    ]
    let losCalls = 0
    const bestSpot = findSafeVipCover(
      new V(0.1, 0, 0),
      new V(20, 0, 20),
      spots,
      () => {
        losCalls++
        return false
      },
      undefined,
      [],
      0,
    )
    const vipCoverPruned = bestSpot !== null && bestSpot.coverId === 1 && losCalls < spots.length

    // 6. H8: DynamicDrawUsage + prefix updateRanges on VFX/Gore pools & 256px wound normal/roughness
    const fxAny = g.fx as unknown as {
      particleMesh: InstanceType<typeof T.InstancedMesh>
      decalMesh: InstanceType<typeof T.InstancedMesh>
    }
    const goreAny = g.gore as unknown as {
      dropMesh: InstanceType<typeof T.InstancedMesh>
      mistMesh: InstanceType<typeof T.InstancedMesh>
    }
    g.fx.burst(new V(0, 1.5, 0), 0xffaa44, 3, 2)
    g.gore.spray(new V(0, 1.5, 0), new V(0, 0, 1), 1, false)
    const streamingRangesUsed =
      fxAny.particleMesh.instanceMatrix.usage === T.DynamicDrawUsage &&
      fxAny.decalMesh.instanceMatrix.usage === T.DynamicDrawUsage &&
      goreAny.dropMesh.instanceMatrix.usage === T.DynamicDrawUsage &&
      goreAny.mistMesh.instanceMatrix.usage === T.DynamicDrawUsage &&
      fxAny.particleMesh.instanceMatrix.updateRanges.length > 0 &&
      goreAny.dropMesh.instanceMatrix.updateRanges.length > 0

    const woundSet = getWoundTextureSet('bullet_small')
    const woundAlbedo512 = WOUND_PX === 512 && (woundSet.map.image as HTMLCanvasElement).width === 512
    const woundNormalRough256 =
      (woundSet.normalMap.image as { width: number }).width === 256 &&
      (woundSet.roughnessMap.image as { width: number }).width === 256

    // 7. H10(soldier): Role-invariant sub-part sharing across variants, openChest non-shadow, unique vitalOverlay mats
    const sol0 = createSoldierTarget('rifleman', 0)
    const sol1 = createSoldierTarget('rifleman', 1)
    const weaponGeo0 = findFirstGeo(sol0.weapon)
    const weaponGeo1 = findFirstGeo(sol1.weapon)
    let openChestCastsShadow = false
    sol0.openChest.traverse((o) => {
      if ((o as { isMesh?: boolean }).isMesh && o.castShadow) openChestCastsShadow = true
    })
    const soldierDedupValid =
      weaponGeo0 !== null &&
      weaponGeo0 === weaponGeo1 &&
      sol0.vitalOverlay.head.material !== sol1.vitalOverlay.head.material &&
      !openChestCastsShadow
    disposeSoldier(sol0)
    disposeSoldier(sol1)

    // 8. H2: Audio 96kHz cap (with native 96kHz IR), 16kHz Nyquist safety, DSP IR/jet/blast finite & muted wind deferred
    const off96 = new OfflineAudioContext(2, 9600, 96000)
    const playedSources96: AudioBufferSourceNode[] = []
    const convolvers96: ConvolverNode[] = []
    const origCreateSrc96 = off96.createBufferSource.bind(off96)
    off96.createBufferSource = () => {
      const s = origCreateSrc96()
      playedSources96.push(s)
      return s
    }
    const origCreateConv96 = off96.createConvolver.bind(off96)
    off96.createConvolver = () => {
      const cv = origCreateConv96()
      convolvers96.push(cv)
      return cv
    }
    const audio96 = new AudioFX()
    audio96.volume = 0
    audio96.start(off96)
    const audio96Any = audio96 as unknown as {
      windBuffer?: AudioBuffer
      windInitTimer: number
    }
    const windDeferredWhenMuted = !audio96Any.windBuffer && audio96Any.windInitTimer === 0
    audio96.volume = 0.7
    audio96.gunshot('vx07')
    const shotBuf96 = playedSources96.find((s) => s.buffer !== null)?.buffer ?? null
    const hiResCappedConvolverNative =
      windDeferredWhenMuted &&
      shotBuf96 !== null &&
      shotBuf96.sampleRate === 48000 &&
      convolvers96[0]?.buffer?.sampleRate === 96000

    // 16kHz headset Nyquist guard in addModes (via high-frequency glass break) + live filter clamping
    const lowGlass = synthGlassBreak(16000, true, 0)
    let lowGlassFinite = true
    for (let i = 0; i < lowGlass.length; i++) if (!Number.isFinite(lowGlass[i])) lowGlassFinite = false
    const off16 = new OfflineAudioContext(2, 4000, 16000)
    const audio16 = new AudioFX()
    audio16.volume = 0.7
    audio16.start(off16)
    audio16.gunshot('vx07')
    audio16.glassBreak(true, new V(0, 1.5, -2))
    const rendered16 = await off16.startRendering()
    let finite16 = true
    for (let ch = 0; ch < 2; ch++) {
      const d = rendered16.getChannelData(ch)
      for (let i = 0; i < d.length; i++) if (!Number.isFinite(d[i])) finite16 = false
    }
    const lowSrSafe = lowGlassFinite && finite16

    // Optimized IR / Jet / Airstrike DSP output sanity
    const off48 = new OfflineAudioContext(2, 4800, 48000)
    const irBuf = buildDesertRangeIR(off48)
    const jet = synthJetFlyover(48000)
    const blast = synthAirstrikeBlast(48000, true, 0)
    const checkFinitePeak = (arr: Float32Array) => {
      let peak = 0
      for (let i = 0; i < arr.length; i++) {
        if (!Number.isFinite(arr[i])) return -1
        const a = Math.abs(arr[i])
        if (a > peak) peak = a
      }
      return peak
    }
    const dspOptimizedValid =
      checkFinitePeak(irBuf.getChannelData(0)) > 0.02 &&
      checkFinitePeak(jet[0]) > 0.25 &&
      checkFinitePeak(jet[1]) > 0.25 &&
      checkFinitePeak(blast[0]) > 0.45 &&
      checkFinitePeak(blast[1]) > 0.45

    return {
      detectsWarpFallback,
      halfFloatOnlyMsaaZero,
      nonFloatPmremSkipped,
      shadowClamped,
      postShadersTrimmed,
      desertDetailInstanced,
      litNoShadowBeforeBake,
      indexedMixedBake,
      respectsCastShadowFalse,
      keepSharedCubeIntact,
      spellOrbBakedClean,
      operatorLazyBefore3P,
      operatorCreatedOn3P,
      airstrikeClonedClean,
      sandboxNoSeeThrough,
      missionHasSeeThrough,
      glassLosAccurate,
      navWrapSafe,
      vipCoverPruned,
      streamingRangesUsed,
      woundAlbedo512,
      woundNormalRough256,
      soldierDedupValid,
      hiResCappedConvolverNative,
      lowSrSafe,
      dspOptimizedValid,
    }
  })

  expect(results).toEqual({
    detectsWarpFallback: true,
    halfFloatOnlyMsaaZero: true,
    nonFloatPmremSkipped: true,
    shadowClamped: true,
    postShadersTrimmed: true,
    desertDetailInstanced: true,
    litNoShadowBeforeBake: true,
    indexedMixedBake: true,
    respectsCastShadowFalse: true,
    keepSharedCubeIntact: true,
    spellOrbBakedClean: true,
    operatorLazyBefore3P: true,
    operatorCreatedOn3P: true,
    airstrikeClonedClean: true,
    sandboxNoSeeThrough: true,
    missionHasSeeThrough: true,
    glassLosAccurate: true,
    navWrapSafe: true,
    vipCoverPruned: true,
    streamingRangesUsed: true,
    woundAlbedo512: true,
    woundNormalRough256: true,
    soldierDedupValid: true,
    hiResCappedConvolverNative: true,
    lowSrSafe: true,
    dspOptimizedValid: true,
  })
})

test('blood effects overhaul: creeping fluid pools, animated wall drips, micro-spatters, no spark-box clots, blade coating, and 3-tier visor blood', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const harnessUrl = '/tests/harness.ts'
    const postfxUrl = '/src/postfx.ts'
    const T: typeof import('three') = await import(threeUrl)
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { PostFX }: typeof import('../src/postfx') = await import(postfxUrl)

    const g = await createSandbox()
    g.toggleHostile(false)
    g.settings.respawn = false
    const baseChildren = g.scene.children.length

    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }
    const aim = (target: InstanceType<typeof V>) => {
      g.look()
      const d = target.clone().sub(g.eye)
      g.yaw = Math.atan2(-d.x, -d.z)
      g.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
      g.look()
    }

    const goreAny = g.gore as unknown as {
      sparkDropCount: number
      microSpatterCount: number
      microSpatterMesh: { instanceMatrix: { usage: number } }
      pools: {
        isWall?: boolean
        mesh: { scale: { x: number } }
        mat: InstanceType<typeof T.MeshPhysicalMaterial>
        uniforms?: { uFlow: { value: number }; uDrip: { value: number }; uCoag: { value: number } }
      }[]
    }

    // 1. Non-lethal ballistic hit must NEVER emit clot boxes into sparkDropMesh
    g.rebuildSquad('recon')
    g.reset()
    g.toggleHostile(false)
    g.settings.respawn = false
    g.selectWeapon('vx07')
    g.bots[0].body.setTranslation(new V(0, 0.99, 6.2), true)
    g.player.setTranslation(new V(0, 1.0, 9.6), true)
    run(8)
    aim(new V(-0.34, 1.24, 6.2))
    g.key('Fire')
    run(1)
    g.release()
    const noClotBoxesOnBallistic = goreAny.sparkDropCount === 0

    // 2. Floor blood pool creeps via shader uFlow without zooming mesh scale, and uses multiple organic variants
    g.gore.addPool(new V(-1.2, 0.02, 5.4), 1.35)
    g.gore.addPool(new V(1.2, 0.02, 5.4), 1.35)
    const p0 = goreAny.pools[goreAny.pools.length - 2]
    const p1 = goreAny.pools[goreAny.pools.length - 1]
    const distinctPoolVariants = p0.mat.map !== p1.mat.map && p0.mat.normalMap !== p1.mat.normalMap
    const startFlow = p0.uniforms?.uFlow.value ?? 1
    const startScaleX = p0.mesh.scale.x
    run(90)
    const endFlow = p0.uniforms?.uFlow.value ?? 0
    const endScaleX = p0.mesh.scale.x
    const poolCreepsWithoutScaling =
      startFlow < 0.35 && endFlow > startFlow + 0.3 && Math.abs(endScaleX - startScaleX) < 1e-4

    // 3. Wall exit splatter animates gravity rivulets downward via uDrip
    g.gore.addPool(new V(-21.2, 1.2, 3.0), 1.2, new V(1, 0, 0))
    const wp = goreAny.pools[goreAny.pools.length - 1]
    const startDrip = wp.uniforms?.uDrip.value ?? 1
    run(120)
    const endDrip = wp.uniforms?.uDrip.value ?? 0
    const wallDripsAnimate = !!wp.isWall && startDrip < 0.15 && endDrip > startDrip + 0.35

    // 4. Falling blood droplets & exit splatters paint instanced forensic micro-spatters (DynamicDrawUsage)
    g.gore.spray(new V(0, 0.65, 5.0), new V(0, -0.3, -1), 1.6, true)
    run(45)
    const microSpattersPainted =
      goreAny.microSpatterCount > 0 && goreAny.microSpatterMesh.instanceMatrix.usage === T.DynamicDrawUsage

    // 5. Katana flesh cleave coats bladeBlood and decays cleanly
    g.setArchetype('reaper', true)
    g.selectWeapon('katana')
    g.bots[0].body.setTranslation(new V(0, 0.99, 7.7), true)
    g.player.setTranslation(new V(0, 1.0, 9.2), true)
    run(8)
    aim(new V(0, 1.32, 7.7))
    g.key('Fire')
    run(2)
    g.release()
    run(2)
    const katanaBloodCoated = g.bladeBlood > 0.35
    const peakBladeBlood = g.bladeBlood
    run(60)
    const katanaBloodDecayed = g.bladeBlood < peakBladeBlood

    // 6. Clean reset clears bladeBlood, microSpatters, pools, and preserves exact baseline scene.children
    g.reset()
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const resetClean =
      g.bladeBlood === 0 &&
      goreAny.microSpatterCount === 0 &&
      goreAny.pools.length === 0 &&
      g.scene.children.length === baseChildren + pooledBolts

    // 7. Upgraded 3-tier refractive PostFX visor blood renders cleanly with zero WebGL errors
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const renderer = new T.WebGLRenderer({ canvas, antialias: false })
    renderer.setSize(320, 180, false)
    const post = new PostFX(renderer)
    post.resize(320, 180, 1)
    const testScene = new T.Scene()
    const testCam = new T.PerspectiveCamera(68, 320 / 180, 0.1, 100)
    post.render(testScene, testCam, null, null, {
      time: 2.0,
      bulletTime: 0.25,
      damage: 0,
      lowHealth: 0,
      suppression: 0,
      shake: 0,
      flash: 0,
      lensBlood: 0.9,
      lensBloodSeed: 0.42,
      lensBloodSlide: 0.45,
      lensDust: 0,
      outdoor: 1,
    })
    const visorGlClean = renderer.getContext().getError() === 0
    post.dispose()
    renderer.dispose()

    return {
      noClotBoxesOnBallistic,
      distinctPoolVariants,
      poolCreepsWithoutScaling,
      wallDripsAnimate,
      microSpattersPainted,
      katanaBloodCoated,
      katanaBloodDecayed,
      resetClean,
      visorGlClean,
    }
  })

  expect(results).toEqual({
    noClotBoxesOnBallistic: true,
    distinctPoolVariants: true,
    poolCreepsWithoutScaling: true,
    wallDripsAnimate: true,
    microSpattersPainted: true,
    katanaBloodCoated: true,
    katanaBloodDecayed: true,
    resetClean: true,
    visorGlClean: true,
  })
})

test('gore upgrades: weapon-matched blood, applicable corpse pools, surface & geometry projection, elevated deck blood, and battle persistence', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const harnessUrl = '/tests/harness.ts'
    const shadersUrl = '/src/shaders.ts'
    const goreUrl = '/src/gore.ts'
    const T: typeof import('three') = await import(threeUrl)
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { setSoftwareRenderMode }: typeof import('../src/shaders') = await import(shadersUrl)
    const { GoreSystem }: typeof import('../src/gore') = await import(goreUrl)

    const g = await createSandbox()
    g.rebuildSquad('recon')
    g.reset()
    g.toggleHostile(false)
    g.settings.respawn = false

    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }
    const aim = (target: InstanceType<typeof V>) => {
      g.look()
      const d = target.clone().sub(g.eye)
      g.yaw = Math.atan2(-d.x, -d.z)
      g.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
      g.look()
    }

    type PoolInspect = {
      isWall?: boolean
      thermal?: boolean
      electric?: boolean
      surface: string
      priority: number
      targetScaleX: number
      mesh: { position: { x: number; y: number; z: number }; quaternion: InstanceType<typeof T.Quaternion> }
      uniforms?: {
        uSurface: { value: number }
        uClipBounds: { value: { x: number; y: number; z: number; w: number } }
        uFlow: { value: number }
      }
    }
    const goreAny = g.gore as unknown as {
      pools: PoolInspect[]
      microSpatterCount: number
      microSpatterMesh: {
        getMatrixAt: (i: number, m: InstanceType<typeof T.Matrix4>) => void
      }
    }

    // 1. Non-vital ballistic hit on living Super Soldier sprays floor/wall blood & accumulates bleedTrauma while staying alive!
    g.selectWeapon('vx07')
    const nvBot = g.bots[0]
    nvBot.body.setTranslation(new V(-20.4, 0.99, 2.0), true) // near west concrete wall on desert sand
    g.player.setTranslation(new V(-16.8, 1.0, 2.0), true)
    run(8)
    const nvP = nvBot.body.translation()
    aim(new V(nvP.x, nvP.y + 0.16, nvP.z + 0.28)) // non-vital arm/flank shot
    g.key('Fire')
    run(1)
    g.release()
    run(20)
    const nonVitalBleedsAndClots =
      nvBot.anatomy.alive &&
      nvBot.anatomy.bleedTrauma > 0.1 &&
      goreAny.microSpatterCount > 0 &&
      goreAny.pools.some((p) => p.surface === 'sand' && !p.thermal && !p.electric)

    // 2. Wall-adjacent floor pool clips uClipBounds against the wall AND stays horizontal (zero quaternion re-entrancy flip!)
    const preWallPools = goreAny.pools.length
    g.gore.addPool(new V(-21.35, 0.02, 4.0), 1.8, new V(0, 1, 0), false, false, { slowBleed: true })
    const wallAdjPool = goreAny.pools[goreAny.pools.length - 1]
    const upVec = new V(0, 0, 1).applyQuaternion(wallAdjPool.mesh.quaternion)
    const cb = wallAdjPool.uniforms?.uClipBounds.value
    const wallClipWorksAndFlat =
      goreAny.pools.length > preWallPools &&
      upVec.y > 0.92 &&
      wallAdjPool.surface === 'sand' &&
      wallAdjPool.uniforms?.uSurface.value === 1 &&
      !!cb &&
      (cb.x > -0.49 || cb.y < 0.49 || cb.z > -0.49 || cb.w < 0.49)

    // 3. Weapon-matched applicable corpse blood pools (P-42 < VX-07 < K-50, Saber = thermal, Arc = electric, Breacher = blunt/none, Hybrid = both!)
    const killWithWeapon = (
      weapon: 'p42' | 'vx07' | 'k50' | 'saber' | 'arc' | 'breacher',
      x: number,
      z: number,
      preBleed = false,
    ) => {
      g.reset()
      g.toggleHostile(false)
      g.settings.respawn = false
      const bot = g.bots[0]
      bot.body.setTranslation(new V(x, 0.99, z), true)
      bot.home.set(x, 0.99, z)
      g.player.setTranslation(
        new V(x, 1.0, z + (weapon === 'saber' || weapon === 'breacher' ? 1.8 : 3.2)),
        true,
      )
      run(8)
      if (preBleed) {
        g.selectWeapon('vx07')
        run(16)
        const bp0 = bot.body.translation()
        aim(new V(bp0.x - 0.28, bp0.y + 0.16, bp0.z))
        g.key('Fire')
        run(2)
        g.release()
        run(10)
        const bp1 = bot.body.translation()
        aim(new V(bp1.x + 0.28, bp1.y + 0.16, bp1.z))
        g.key('Fire')
        run(2)
        g.release()
        run(10)
      }
      const before = goreAny.pools.length
      g.selectWeapon(weapon)
      run(16)
      for (let shot = 0; shot < 4 && bot.anatomy.alive; shot++) {
        const bp = bot.body.translation()
        aim(new V(bp.x, bp.y + 0.34, bp.z))
        g.key('Fire')
        run(2)
        g.release()
        run(weapon === 'saber' || weapon === 'breacher' ? 28 : 14)
      }
      run(95)
      const added = goreAny.pools.slice(before)
      const fluidBlood = added.filter((p) => !p.thermal && !p.electric && !p.isWall)
      const maxFluidScale = fluidBlood.reduce((m, p) => Math.max(m, p.targetScaleX), 0)
      return {
        killed: !bot.anatomy.alive,
        deathPoolMode: bot.anatomy.deathPoolMode,
        fluidCount: fluidBlood.length,
        maxFluidScale,
        hasThermal: added.some((p) => !!p.thermal),
        hasElectric: added.some((p) => !!p.electric),
        concreteTagged: fluidBlood.some((p) => p.surface === 'concrete' && p.uniforms?.uSurface.value === 0),
      }
    }

    const p42Res = killWithWeapon('p42', 0, 6.2)
    const vx07Res = killWithWeapon('vx07', 0, 6.2)
    const k50Res = killWithWeapon('k50', 0, 6.2)
    const saberRes = killWithWeapon('saber', 0, 6.2)
    const arcRes = killWithWeapon('arc', 0, 6.2)
    const breacherRes = killWithWeapon('breacher', 0, 6.2)
    const hybridRes = killWithWeapon('saber', 0, 6.2, true)

    const weaponScalingValid =
      p42Res.killed &&
      vx07Res.killed &&
      k50Res.killed &&
      p42Res.maxFluidScale > 0.7 &&
      vx07Res.maxFluidScale > p42Res.maxFluidScale &&
      k50Res.maxFluidScale > vx07Res.maxFluidScale &&
      vx07Res.concreteTagged
    const applicableCorpsePoolsValid =
      saberRes.killed &&
      saberRes.hasThermal &&
      saberRes.fluidCount === 0 &&
      arcRes.killed &&
      arcRes.hasElectric &&
      arcRes.fluidCount === 0 &&
      breacherRes.killed &&
      breacherRes.fluidCount === 0 &&
      hybridRes.killed &&
      hybridRes.hasThermal &&
      hybridRes.fluidCount >= 1

    // 4. Battlefield persistence (> 40s!) & priority eviction preserves corpse pools when flooded with low-priority smears
    g.reset()
    g.toggleHostile(false)
    g.settings.respawn = false
    g.settings.corpseDuration = 300
    g.gore.addPool(new V(0, 0.02, 6.0), 1.8, new V(0, 1, 0), false, false, { slowBleed: true, priority: 2 })
    const corpsePoolRef = goreAny.pools[goreAny.pools.length - 1]
    run(42 * 60) // 42 full seconds (used to expire at 24-32s!)
    const persistsPast40s = goreAny.pools.includes(corpsePoolRef)
    for (let i = 0; i < 160; i++) {
      g.gore.addPool(
        new V((i % 10) - 5, 0.02, 4 + Math.floor(i / 10) * 0.4),
        0.45,
        new V(0, 1, 0),
        false,
        false,
        {
          style: 'smear',
          priority: 0,
          skipProject: true,
          skipSecondary: true,
        },
      )
    }
    const priorityEvictionKeepsCorpse = goreAny.pools.includes(corpsePoolRef) && goreAny.pools.length <= 140

    // 5. Ironspire Vault elevated Upper Command Deck (y = 3.6m): blood pools & falling micro-spatters land ON the deck, not at y = 0!
    g.setMode('airstrike')
    g.toggleHostile(false)
    g.settings.respawn = false
    const vance = g.bots.find((b) => b.role === 'director')!
    const vp = vance.body.translation()
    g.player.setTranslation(new V(vp.x, vp.y, vp.z + 2.6), true)
    run(8)
    g.selectWeapon('vx07')
    run(16)
    const vp2 = vance.body.translation()
    aim(new V(vp2.x, vp2.y + 0.34, vp2.z))
    g.key('Fire')
    run(3)
    g.release()
    run(105)
    const elevatedPools = goreAny.pools.filter((p) => !p.isWall && p.mesh.position.y > 3.2)
    let elevatedMicros = 0
    const m4 = new T.Matrix4()
    for (let i = 0; i < goreAny.microSpatterCount; i++) {
      goreAny.microSpatterMesh.getMatrixAt(i, m4)
      if (m4.elements[13] > 3.2) elevatedMicros++
    }
    const elevatedDeckBloodValid = !vance.anatomy.alive && elevatedPools.length >= 1 && elevatedMicros >= 3

    // 6. Hardware blood shader path compiles & renders cleanly across sand, concrete, metal, and wall splatters with zero WebGL errors
    setSoftwareRenderMode(false)
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 144
    const renderer = new T.WebGLRenderer({ canvas, antialias: false })
    renderer.setSize(256, 144, false)
    const sc = new T.Scene()
    const cam = new T.PerspectiveCamera(60, 256 / 144, 0.1, 100)
    cam.position.set(0, 2, 4)
    cam.lookAt(0, 0, 0)
    sc.add(new T.DirectionalLight(0xffe1b8, 3.5))
    const gs = new GoreSystem(sc)
    gs.addPool(new V(-1, 0, 0), 1.4, new V(0, 1, 0), false, false, { surface: 'sand', slowBleed: true })
    gs.addPool(new V(0, 0, 0), 1.4, new V(0, 1, 0), false, false, { surface: 'concrete', slowBleed: true })
    gs.addPool(new V(1, 0, 0), 1.4, new V(0, 1, 0), false, false, { surface: 'metal', slowBleed: true })
    gs.addPool(new V(0, 1, -2), 1.3, new V(0, 0, 1), false, false, { surface: 'metal' })
    gs.addMicroSpatter(new V(-0.5, 0, 0.5), new V(0, 1, 0), new V(2, 0, 0), 0.12, false, 'sand')
    gs.update(1.5, cam.quaternion)
    renderer.render(sc, cam)
    const hardwareShaderGlClean = renderer.getContext().getError() === 0
    gs.clear()
    renderer.dispose()
    setSoftwareRenderMode(true)

    return {
      nonVitalBleedsAndClots,
      wallClipWorksAndFlat,
      weaponScalingValid,
      applicableCorpsePoolsValid,
      persistsPast40s,
      priorityEvictionKeepsCorpse,
      elevatedDeckBloodValid,
      hardwareShaderGlClean,
    }
  })

  expect(results).toEqual({
    nonVitalBleedsAndClots: true,
    wallClipWorksAndFlat: true,
    weaponScalingValid: true,
    applicableCorpsePoolsValid: true,
    persistsPast40s: true,
    priorityEvictionKeepsCorpse: true,
    elevatedDeckBloodValid: true,
    hardwareShaderGlClean: true,
  })
})

test('3D conforming blood decal projection: stacked dynamic crates, container double-doors, protruding pilasters/stencils, barriers, and clean prop lifecycle', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const harnessUrl = '/tests/harness.ts'
    const T: typeof import('three') = await import(threeUrl)
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)

    const g = await createSandbox()
    g.toggleHostile(false)
    g.settings.respawn = false
    const baseSceneChildren = g.scene.children.length

    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
    }
    const aim = (target: InstanceType<typeof V>) => {
      g.look()
      const d = target.clone().sub(g.eye)
      g.yaw = Math.atan2(-d.x, -d.z)
      g.pitch = Math.atan2(d.y, Math.hypot(d.x, d.z))
      g.look()
    }

    type PoolInspect = {
      isWall?: boolean
      ownedGeo?: boolean
      parent: InstanceType<typeof T.Object3D>
      mesh: InstanceType<typeof T.Mesh>
    }
    const goreAny = g.gore as unknown as { pools: PoolInspect[] }

    const worldVertExtents = (m: InstanceType<typeof T.Mesh>) => {
      m.updateMatrixWorld(true)
      const pos = m.geometry.attributes.position
      const v = new T.Vector3()
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)
        if (v.x < minX) minX = v.x
        if (v.x > maxX) maxX = v.x
        if (v.z < minZ) minZ = v.z
        if (v.z > maxZ) maxZ = v.z
      }
      return { minX, maxX, minZ, maxZ, tris: pos.count / 3 }
    }

    // 1. Stacked dynamic supply crates receive multi-crate conforming blood decals that move & clean up with props!
    g.reset()
    g.toggleHostile(false)
    g.settings.respawn = false
    const bot1 = g.bots[0]
    bot1.body.setTranslation(new V(4.05, 0.99, -4.65), true)
    bot1.home.set(4.05, 0.99, -4.65)
    g.player.setTranslation(new V(4.05, 1.0, -1.9), true)
    g.selectWeapon('k50')
    run(18)
    const bp1 = bot1.body.translation()
    aim(new V(bp1.x, bp1.y + 0.62, bp1.z))
    g.key('Fire')
    run(2)
    g.release()
    run(40)
    const cratePools = goreAny.pools.filter((p) => p.parent !== g.scene && p.ownedGeo)
    const distinctCrateParents = new Set(cratePools.map((p) => p.parent))
    const cratesProjectedAcrossStack = cratePools.length >= 2 && distinctCrateParents.size >= 2

    // Destroying a bloodied prop cleanly detaches & disposes its blood decals via removePoolsForParent
    const bloodyCrate = g.props.find((pr) => distinctCrateParents.has(pr.model))
    let destroyedCrateCleanedUp = false
    if (bloodyCrate) {
      const beforeDestroy = goreAny.pools.filter((p) => p.parent === bloodyCrate.model).length
      bloodyCrate.hp = 1
      bloodyCrate.destroyed = true
      ;(g as unknown as { syncPropStageVisuals: (p: typeof bloodyCrate) => void }).syncPropStageVisuals(
        bloodyCrate,
      )
      const afterDestroy = goreAny.pools.filter((p) => p.parent === bloodyCrate.model).length
      destroyedCrateCleanedUp =
        beforeDestroy >= 1 && afterDestroy === 0 && bloodyCrate.model.children.length === 3
    }

    // 2. Shipping container double-doors (+9cm proud of collider at x=7.90, doors at x=7.81, rods at x=7.75): blood projects ONTO doors, never buried!
    g.reset()
    g.toggleHostile(false)
    g.settings.respawn = false
    const bot2 = g.bots[0]
    bot2.body.setTranslation(new V(6.65, 0.99, 1.05), true)
    bot2.home.set(6.65, 0.99, 1.05)
    g.player.setTranslation(new V(3.8, 1.0, 1.05), true)
    g.selectWeapon('k50')
    run(18)
    const bp2 = bot2.body.translation()
    aim(new V(bp2.x, bp2.y + 0.56, bp2.z))
    g.key('Fire')
    run(2)
    g.release()
    run(35)
    const doorPools = goreAny.pools.filter((p) => p.isWall && p.ownedGeo)
    const doorExt = doorPools.length > 0 ? worldVertExtents(doorPools[0].mesh) : null
    // Outer door panel is x=7.81 (rods at x=7.75); decal vertices must sit proud of x=7.81 (i.e. minX <= 7.805), NOT buried at x=7.886!
    const containerDoorsProjected = !!doorExt && doorExt.tris >= 20 && doorExt.minX <= 7.805

    // 3. Range 01 concrete wall (z=0.900) + '01' stencil (z=0.919) + protruding orange pilaster (z=0.963): wraps cleanly over ALL layers!
    g.reset()
    g.toggleHostile(false)
    g.settings.respawn = false
    const bot3 = g.bots[0]
    bot3.body.setTranslation(new V(-6.18, 0.99, 2.05), true)
    bot3.home.set(-6.18, 0.99, 2.05)
    g.player.setTranslation(new V(-6.18, 1.0, 4.8), true)
    g.selectWeapon('k50')
    run(18)
    const bp3 = bot3.body.translation()
    aim(new V(bp3.x, bp3.y + 0.52, bp3.z))
    g.key('Fire')
    run(2)
    g.release()
    run(35)
    const pilasterPools = goreAny.pools.filter((p) => p.isWall && p.ownedGeo && p.mesh.position.y > 0.8)
    const pilExt = pilasterPools.length > 0 ? worldVertExtents(pilasterPools[0].mesh) : null
    // Concrete+'01' stencil requires z >= 0.922, protruding orange pilaster requires z >= 0.968!
    const pilasterAndStencilProjected = !!pilExt && pilExt.minZ >= 0.92 && pilExt.maxZ >= 0.968

    // 4. Destructible Jersey barrier attaches conforming decals to active barrier stage, and reset leaves zero leaks!
    g.reset()
    g.toggleHostile(false)
    g.settings.respawn = false
    const bot4 = g.bots[0]
    bot4.body.setTranslation(new V(5.72, 0.99, 7.65), true)
    g.player.setTranslation(new V(5.72, 1.0, 10.4), true)
    g.selectWeapon('k50')
    run(18)
    const bp4 = bot4.body.translation()
    aim(new V(bp4.x, bp4.y + 0.22, bp4.z))
    g.key('Fire')
    run(2)
    g.release()
    run(35)
    const barrierProjected = goreAny.pools.some((p) => p.parent !== g.scene && p.ownedGeo)

    g.reset()
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const cleanResetZeroLeaks =
      goreAny.pools.length === 0 &&
      g.scene.children.length === baseSceneChildren + pooledBolts &&
      g.props.every((p) => p.model.children.length === 3)

    return {
      cratesProjectedAcrossStack,
      destroyedCrateCleanedUp,
      containerDoorsProjected,
      pilasterAndStencilProjected,
      barrierProjected,
      cleanResetZeroLeaks,
    }
  })

  expect(results).toEqual({
    cratesProjectedAcrossStack: true,
    destroyedCrateCleanedUp: true,
    containerDoorsProjected: true,
    pilasterAndStencilProjected: true,
    barrierProjected: true,
    cleanResetZeroLeaks: true,
  })
})

test('realistic clipped bullet impacts, barrier/glass/base decal purging, curved barrel decals, oblique ricochets, and Left Ctrl crouch', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const impactsUrl = '/src/impacts.ts'
    const audioDspUrl = '/src/audioDsp.ts'
    const { createSandbox, V, R }: typeof import('./harness') = await import(harnessUrl)
    const {
      OBJECT_IMPACT_CONFIG,
      getWorldDecalAtlas,
      resolveGrazingProfile,
    }: typeof import('../src/impacts') = await import(impactsUrl)
    const { synthImpactRicochet }: typeof import('../src/audioDsp') = await import(audioDspUrl)
    const g = await createSandbox()
    g.toggleHostile(false)

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      g.look()
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(Math.max(-0.999, Math.min(0.999, v.y)))
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function shoot(target: InstanceType<typeof V>, weapon: Parameters<typeof g.selectWeapon>[0]) {
      g.selectWeapon(weapon)
      g.attack = g.switchTime = g.reload = 0
      g.mana = 100
      aim(target)
      g.key('Fire')
      run(1)
      g.release()
      run(2)
    }

    const baseChildren = g.scene.children.length
    const baseColliders = g.world.colliders.len()

    // 1. Static pillar corner clipping & 90-degree corner-wrap edge chip (ZERO overhang!)
    g.setMode('airstrike')
    g.toggleHostile(false)
    for (const b of g.bots) b.body.setTranslation(new V(-38, 0.99, -35), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.player.setTranslation(new V(-2.5, 0.93, 0.2), true)
    run(4)
    shoot(new V(-2.14, 1.62, -2.77), 'k50')
    const fxAny = g.fx as unknown as {
      decalStates: {
        active: boolean
        hidden: boolean
        clipped: boolean
        worldPos: InstanceType<typeof V>
        ownerId: number
      }[]
      propDecals: {
        mesh: { geometry: unknown; position: InstanceType<typeof V> }
      }[]
    }
    const cornerDecals = fxAny.decalStates.filter((d) => !d.hidden)
    const pillarClipped = cornerDecals.some((d) => d.clipped)
    // Corner-wrap chip wraps past z = -2.77 onto the perpendicular return face of the doorway pillar
    const pillarWrappedEdge = cornerDecals.length >= 2 && cornerDecals.some((d) => d.worldPos.z < -2.78)
    const baseWallTracked = g.fx.activeDecalCountForOwner(-9001) >= 1

    // 2. Ironspire Air Strike base cratering purges all demolished building decals
    ;(g as unknown as { executeBaseCratering: () => void }).executeBaseCratering()
    const baseDecalsPurgedOnCrater = g.fx.activeDecalCountForOwner(-9001) === 0

    // 3. Concrete Jersey barrier stepped surface snapping & Stage 0 -> 2 -> 3 decal purging (zero floating decals!)
    g.reset()
    g.toggleHostile(false)
    for (const b of g.bots) b.body.setTranslation(new V(-38, 0.99, -35), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    const seg = g.destructibles.barriers.find((b) => b.barrierId === 0 && b.segmentIndex === 1)!
    const segHandle = seg.collider.handle
    const fwdX = Math.sin(seg.yaw)
    const fwdZ = Math.cos(seg.yaw)
    g.player.setTranslation(new V(seg.worldCenter.x + fwdX * 2.6, 0.93, seg.worldCenter.z + fwdZ * 2.6), true)
    run(4)
    // Stage 0 upper hazard-stripe impact snaps flush to ±0.273 neck (not 0.36 collider face!)
    shoot(new V(seg.worldCenter.x + fwdX * 0.3, 0.88, seg.worldCenter.z + fwdZ * 0.3), 'p42')
    const upperDecals = fxAny.decalStates.filter((d) => !d.hidden && d.ownerId === segHandle)
    const localNormalDist =
      upperDecals.length >= 1
        ? Math.abs(
            (upperDecals[0].worldPos.x - seg.worldCenter.x) * fwdX +
              (upperDecals[0].worldPos.z - seg.worldCenter.z) * fwdZ,
          )
        : 0
    const snappedFlushToHazardNeck = upperDecals.length >= 1 && Math.abs(localNormalDist - 0.284) < 0.025

    // Break barrier to Stage 2 with ~30 HP remaining (exposed rebar!) -> upper decals MUST be purged!
    shoot(new V(seg.worldCenter.x + fwdX * 0.3, 0.9, seg.worldCenter.z + fwdZ * 0.3), 'k50')
    shoot(new V(seg.worldCenter.x + fwdX * 0.3, 0.86, seg.worldCenter.z + fwdZ * 0.3), 'vx07')
    shoot(new V(seg.worldCenter.x + fwdX * 0.3, 0.84, seg.worldCenter.z + fwdZ * 0.3), 'vx07')
    const reachedStage2 = seg.stage === 2
    const zeroFloatingAboveRebar = g.fx.activeDecalCountForOwner(segHandle, 0.48) === 0

    // Shooting exposed Stage 2 rebar zone must NOT stamp floating decals
    shoot(new V(seg.worldCenter.x + fwdX * 0.2, 0.78, seg.worldCenter.z + fwdZ * 0.2), 'p42')
    const rebarShotNoFloatingDecal = g.fx.activeDecalCountForOwner(segHandle, 0.48) === 0

    // Shooting remaining Stage 2 lower concrete plinth stamps a clean valid low decal
    shoot(new V(seg.worldCenter.x + fwdX * 0.36, 0.24, seg.worldCenter.z + fwdZ * 0.36), 'p42')
    const stage2LowPlinthDecalValid = g.fx.activeDecalCountForOwner(segHandle) >= 1

    // Demolish to Stage 3 -> ALL barrier decals purged
    shoot(new V(seg.worldCenter.x + fwdX * 0.36, 0.25, seg.worldCenter.z + fwdZ * 0.36), 'k50')
    const demolishedPurgesAll = seg.stage === 3 && g.fx.activeDecalCountForOwner(segHandle) === 0

    // 4. Destructible glass pane crack decal clips & purges cleanly upon shatter
    const pane = g.destructibles.glassPanes.find((p) => p.stage === 0 && p.collider.isEnabled())!
    const paneHandle = pane.collider.handle
    const paneViewPos = pane.worldCenter.clone().addScaledVector(pane.normal, 2.2)
    g.player.setTranslation(new V(paneViewPos.x, Math.max(0.93, paneViewPos.y - 0.7), paneViewPos.z), true)
    run(4)
    shoot(pane.worldCenter.clone(), 'p42')
    const glassCrackedHasDecal = pane.stage === 1 && g.fx.activeDecalCountForOwner(paneHandle) >= 1
    shoot(pane.worldCenter.clone(), 'k50')
    const glassShatterPurgesDecal = pane.stage === 2 && g.fx.activeDecalCountForOwner(paneHandle) === 0

    // 5. Curved barrel decals (shared cylindrical patch geo) + corner-clamped crate decals
    g.setMode('sandbox')
    g.toggleHostile(false)
    for (const b of g.bots) b.body.setTranslation(new V(-18, 0.99, -18), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    const barrel = g.props.find((p) => p.isBarrel)!
    const crate = g.props.find((p) => !p.isBarrel)!
    barrel.body.setTranslation(new V(-0.9, 0.53, 8.2), true)
    barrel.body.setLinvel(new V(), true)
    barrel.body.setAngvel(new V(), true)
    barrel.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true)
    crate.body.setTranslation(new V(0.9, 0.61, 8.2), true)
    crate.body.setLinvel(new V(), true)
    crate.body.setAngvel(new V(), true)
    crate.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true)
    g.player.setTranslation(new V(0, 0.93, 10.6), true)
    run(4)
    shoot(new V(-0.9, 0.58, 8.58), 'vx07')
    const atlas = getWorldDecalAtlas()
    const curvedGeos = new Set<unknown>(Object.values(atlas.barrelTileGeos).flat())
    const barrelUsesCurvedGeo = fxAny.propDecals.some((pd) => curvedGeos.has(pd.mesh.geometry))
    const prevPropCount = fxAny.propDecals.length
    shoot(new V(1.42, 1.06, 8.81), 'vx07')
    const crateDecal = fxAny.propDecals[prevPropCount]
    const crateDecalClamped =
      !!crateDecal &&
      Math.abs(crateDecal.mesh.position.x) <= 0.65 &&
      Math.abs(crateDecal.mesh.position.y) <= 0.65 &&
      Math.abs(crateDecal.mesh.position.z) <= 0.65

    // 6. Oblique grazing keyhole profile & ricochet DSP audio synthesis
    const graze = resolveGrazingProfile(0.26, 'vx07', 'metal')
    const direct = resolveGrazingProfile(0.96, 'vx07', 'metal')
    const grazingProfileValid =
      graze.isGrazing &&
      graze.isRicochet &&
      graze.stretchX > 1.4 &&
      graze.squeezeY < 0.85 &&
      graze.damageMul < 1 &&
      !direct.isGrazing &&
      !direct.isRicochet &&
      direct.stretchX === 1 &&
      direct.damageMul === 1 &&
      OBJECT_IMPACT_CONFIG.parallax.strength > 0
    const ricMetal = synthImpactRicochet(48000, true, 0)
    const ricStone = synthImpactRicochet(48000, false, 1)
    let ricPeak = 0
    let ricFinite = ricMetal.length > 4000 && ricStone.length > 4000
    for (let i = 0; i < ricMetal.length; i++) {
      const s = Math.abs(ricMetal[i])
      if (!Number.isFinite(s)) ricFinite = false
      if (s > ricPeak) ricPeak = s
    }
    const ricochetDspClean = ricFinite && ricPeak > 0.05 && ricPeak <= 1.01

    // 7. Left Ctrl (ControlLeft) Player Crouch: physics capsule, grounded feet, cover LOS, speed, recoil, ceiling clearance!
    g.reset()
    g.toggleHostile(false)
    for (const b of g.bots) b.body.setTranslation(new V(-18, 0.99, -18), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.player.setTranslation(new V(0, 0.93, 12.0), true)
    run(12)
    const standHalfH = g.capsuleHalfH
    const standEyeY = g.eye.y
    const standFootY = g.player.translation().y - g.capsuleHalfH - 0.345

    g.key('ControlLeft')
    run(32)
    const crouchedState = g.crouching && g.crouch > 0.95
    const crouchHalfH = g.capsuleHalfH
    const crouchEyeY = g.eye.y
    const crouchFootY = g.player.translation().y - g.capsuleHalfH - 0.345
    const crouchPhysicsValid =
      standHalfH > 0.54 &&
      crouchHalfH < 0.22 &&
      standEyeY - crouchEyeY > 0.6 &&
      crouchEyeY < 1.05 &&
      Math.abs(crouchFootY - standFootY) < 0.06

    // Movement speed slowed & sprint disabled while crouching
    const zCrouchStart = g.player.translation().z
    g.key('KeyW')
    g.key('ShiftLeft')
    run(30)
    const crouchWalkDist = zCrouchStart - g.player.translation().z
    g.release()
    run(24)
    g.player.setTranslation(new V(0, 0.93, 12.0), true)
    run(8)
    const zStandStart = g.player.translation().z
    g.key('KeyW')
    g.key('ShiftLeft')
    run(30)
    const standSprintDist = zStandStart - g.player.translation().z
    g.release()
    const crouchSlowerNoSprint = crouchWalkDist > 0.5 && crouchWalkDist < standSprintDist * 0.48

    // Recoil reduction while crouching
    g.selectWeapon('vx07')
    g.attack = g.switchTime = g.reload = 0
    g.pitch = 0
    g.yaw = 0
    run(12)
    const pBeforeStand = g.pitch
    g.key('Fire')
    run(1)
    g.release()
    const standKick = g.pitch - pBeforeStand
    g.key('ControlLeft')
    run(30)
    g.attack = 0
    g.pitch = 0
    run(4)
    const pBeforeCrouch = g.pitch
    g.key('Fire')
    run(1)
    g.release()
    const crouchKick = g.pitch - pBeforeCrouch
    g.release()
    const crouchTighterRecoil = standKick > 0.005 && crouchKick < standKick * 0.88

    // Cover LOS test: intact 1.12m concrete Jersey barrier blocks enemy LOS when crouched, exposes when standing!
    g.reset()
    const coverSeg = g.destructibles.barriers.find((b) => b.barrierId === 0 && b.segmentIndex === 1)!
    const enemy = g.bots[0]
    for (let i = 1; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(-24, 0.99, -24), true)
    enemy.body.setTranslation(new V(coverSeg.worldCenter.x, 0.99, coverSeg.worldCenter.z - 5.5), true)
    g.player.setTranslation(new V(coverSeg.worldCenter.x, 0.93, coverSeg.worldCenter.z + 1.0), true)
    g.toggleHostile(true)
    g.settings.god = true
    run(16)
    const exposedWhenStanding = enemy.ai.hadLos
    g.key('ControlLeft')
    run(35)
    const hiddenBehindBarrierCrouched = !enemy.ai.hadLos
    g.release()
    g.settings.god = false
    g.toggleHostile(false)

    // Ceiling clearance: cannot stand up into a low overhead obstacle until clear!
    g.player.setTranslation(new V(0, 0.93, 12.0), true)
    run(8)
    g.key('ControlLeft')
    run(30)
    const ceilingCol = g.world.createCollider(
      R.ColliderDesc.cuboid(1.5, 0.1, 1.5).setTranslation(0, 1.48, 12.0),
    )
    g.release()
    run(24)
    const stayedCrouchedUnderCeiling = g.crouching && g.capsuleHalfH < 0.25
    g.world.removeCollider(ceilingCol, true)
    run(28)
    const stoodUpAfterClear = !g.crouching && g.crouch < 0.05 && g.capsuleHalfH > 0.54

    // 8. Clean reset: zero leaked scene.children and zero leaked Rapier colliders!
    g.reset()
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const resetClean =
      !g.crouching &&
      g.crouch === 0 &&
      g.capsuleHalfH > 0.54 &&
      g.scene.children.length === baseChildren + pooledBolts &&
      g.world.colliders.len() === baseColliders

    return {
      pillarClipped,
      pillarWrappedEdge,
      baseWallTracked,
      baseDecalsPurgedOnCrater,
      snappedFlushToHazardNeck,
      reachedStage2,
      zeroFloatingAboveRebar,
      rebarShotNoFloatingDecal,
      stage2LowPlinthDecalValid,
      demolishedPurgesAll,
      glassCrackedHasDecal,
      glassShatterPurgesDecal,
      barrelUsesCurvedGeo,
      crateDecalClamped,
      grazingProfileValid,
      ricochetDspClean,
      crouchedState,
      crouchPhysicsValid,
      crouchSlowerNoSprint,
      crouchTighterRecoil,
      exposedWhenStanding,
      hiddenBehindBarrierCrouched,
      stayedCrouchedUnderCeiling,
      stoodUpAfterClear,
      resetClean,
    }
  })

  expect(results).toEqual({
    pillarClipped: true,
    pillarWrappedEdge: true,
    baseWallTracked: true,
    baseDecalsPurgedOnCrater: true,
    snappedFlushToHazardNeck: true,
    reachedStage2: true,
    zeroFloatingAboveRebar: true,
    rebarShotNoFloatingDecal: true,
    stage2LowPlinthDecalValid: true,
    demolishedPurgesAll: true,
    glassCrackedHasDecal: true,
    glassShatterPurgesDecal: true,
    barrelUsesCurvedGeo: true,
    crateDecalClamped: true,
    grazingProfileValid: true,
    ricochetDspClean: true,
    crouchedState: true,
    crouchPhysicsValid: true,
    crouchSlowerNoSprint: true,
    crouchTighterRecoil: true,
    exposedWhenStanding: true,
    hiddenBehindBarrierCrouched: true,
    stayedCrouchedUnderCeiling: true,
    stoodUpAfterClear: true,
    resetClean: true,
  })
})

test('alternate futuristic ammo modes: B toggle, VX-07 5.56 AP & Bolter M-RPG, K-50 Cryo-Stasis freeze & smart shatter, and M-90 Singularity Generator', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const results = await page.evaluate(async () => {
    const url = '/tests/harness.ts'
    const dspUrl = '/src/audioDsp.ts'
    const { createSandbox, V, R }: typeof import('./harness') = await import(url)
    const dsp: typeof import('../src/audioDsp') = await import(dspUrl)
    const g = await createSandbox()

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }
    function aim(target: InstanceType<typeof V>) {
      const v = target.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }
    function setupSingleBot(distance: number) {
      g.reset()
      g.bots[0].body.setTranslation(new V(0, 0.99, 14.3 - distance), true)
      for (let i = 1; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(-22, 0.99, -22 + i), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      run(5)
    }

    const baseChildren = g.scene.children.length
    const baseColliders = g.world.colliders.len()
    const countWorldPointLights = () => {
      let n = 0
      g.scene.traverse((o) => {
        if ((o as { isPointLight?: boolean }).isPointLight) n++
      })
      return n
    }
    const basePointLights = countWorldPointLights()

    // 1. Ammo mode switching with [B] + independent mag counts per mode (40 STD / 30 AP / 12 M-RPG) + unsupported weapon safety
    g.selectWeapon('vx07')
    const vxStdMag0 = g.ammo
    const vxStdMode = g.ammoModeId === 'standard' && vxStdMag0 === 40
    const zeroAllocSpecCache =
      g.currentFirearm() === g.currentFirearm() && g.bots[0].model.swappableMeshes.length > 0
    g.key('KeyB')
    g.release()
    run(24)
    const vxApMode = g.ammoModeId === 'ap' && g.ammo === 30
    // Fire one AP shot downrange into empty space -> 29 rounds left
    aim(new V(0, 1.8, -40))
    g.key('Fire')
    run(1)
    g.release()
    const vxApFired = g.ammo === 29
    g.key('KeyB')
    g.release()
    run(24)
    const vxBolterMode = g.ammoModeId === 'bolter' && g.ammo === 12
    // Fire one bolter shot downrange into empty space, then wrap back to standard -> standard still at 40!
    aim(new V(0, 1.8, -40))
    g.key('Fire')
    run(1)
    g.release()
    const bolterAirborne = g.bolters.length === 1 && g.ammo === 11
    g.key('KeyB')
    g.release()
    run(24)
    const vxBackToStdMagPreserved = g.ammoModeId === 'standard' && g.ammo === 40
    g.key('KeyB')
    g.release()
    run(24)
    const vxApMagPreserved = g.ammoModeId === 'ap' && g.ammo === 29
    g.key('KeyB')
    g.release()
    run(24)
    const vxBolterMagPreserved = g.ammoModeId === 'bolter' && g.ammo === 11

    // Unsupported firearm (P-42) keeps standard mode cleanly when pressing B
    g.selectWeapon('p42')
    run(16)
    g.key('KeyB')
    g.release()
    const p42StayedStd = g.ammoModeId === 'standard' && g.ammo === 60

    // 1b. VX-07 5.56 AP defeats Heavy Breacher & Grenadier armor cleanly to hit vitals (while 5.56 STD is stopped!)
    const setupArmoredBot = (role: 'heavy' | 'grenadier', dist = 9) => {
      g.reset()
      g.rebuildSquad(role)
      g.bots[0].body.setTranslation(new V(0, 0.99, 14.3 - dist), true)
      for (let i = 1; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(-22, 0.99, -22 + i), true)
      g.world.propagateModifiedBodyPositionsToColliders()
      run(5)
    }

    // Standard 5.56 STD is stopped by Heavy Breacher Level IV chest plate; toggling [B] to 5.56 AP punches clean through!
    setupArmoredBot('heavy', 9)
    g.selectWeapon('vx07')
    run(16)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(10)
    const vxStdStoppedByHeavyPlate = g.bots[0].anatomy.alive && g.bots[0].anatomy.plateHp < 95

    setupArmoredBot('heavy', 9)
    g.selectWeapon('vx07')
    g.key('KeyB') // -> 5.56 AP (30 rds)
    g.release()
    run(24)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(10)
    const vxApHeavyPlateKill =
      !g.bots[0].anatomy.alive &&
      !g.bots[0].anatomy.chestRuptured &&
      g.bots[0].model.plateIntact.visible &&
      !g.bots[0].model.plateDamaged.visible &&
      !!g.lastHit?.armorPierced &&
      g.hitCallout.includes('ARMOR PIERCED')

    // 5.56 AP defeats Heavy Breacher ballistic helmet in 1 headshot (intact 11-bone ragdoll, helmet stays strapped on)
    setupArmoredBot('heavy', 9)
    g.selectWeapon('vx07')
    g.key('KeyB')
    g.release()
    run(24)
    aim(new V(0, 1.78, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(10)
    const vxApHeavyHelmetKill =
      !g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.headIntact &&
      g.bots[0].ragdoll?.bones.size === 11 &&
      g.bots[0].anatomy.headgearOn &&
      g.bots[0].model.headgear.visible &&
      !!g.lastHit?.armorPierced &&
      g.hitCallout.includes('ARMOR PIERCED')

    // 5.56 AP defeats Assault Grenadier armor & helmet cleanly on vital hits
    setupArmoredBot('grenadier', 9)
    g.selectWeapon('vx07')
    g.key('KeyB')
    g.release()
    run(24)
    aim(new V(0, 1.37, 5.3))
    g.key('Fire')
    run(1)
    g.release()
    run(10)
    const vxApGrenadierPlateKill = !g.bots[0].anatomy.alive && !!g.lastHit?.armorPierced

    // Super Soldier vitals-only rule preserved: outer armored chest shot pierces plate & clots without killing; limbs never sever
    setupArmoredBot('heavy', 9)
    g.selectWeapon('vx07')
    g.key('KeyB')
    g.release()
    run(24)
    aim(new V(0.16, 1.37, 5.3)) // Outside 0.11m + 0.015m heart vital grace -> armored outer torso
    g.key('Fire')
    run(1)
    g.release()
    run(10)
    const vxApOuterTorsoClotted =
      g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.clotCount === 1 &&
      !!g.lastHit?.armorPierced &&
      g.hitCallout.includes('ARMOR PIERCED')
    for (let i = 0; i < 4; i++) {
      aim(new V(-0.37, 1.25, 5.3)) // Outstretched armR (no vital behind)
      g.key('Fire')
      run(1)
      g.release()
      run(10)
    }
    const vxApLimbNeverSevers = g.bots[0].anatomy.alive && !g.bots[0].anatomy.severed.armR

    // 5.56 AP penetrates arm shielding vitals (penetratesLimb), but unlike P-42 is blocked by thick concrete barriers
    const vxApPenetratesLimb = g.currentFirearm().penetratesLimb === true
    setupArmoredBot('heavy', 10)
    const jerseyBarrier = g.world.createCollider(
      R.ColliderDesc.cuboid(2, 1.6, 0.36).setTranslation(0, 1.2, 8.5),
    )
    run(4)
    g.selectWeapon('vx07')
    g.key('KeyB')
    g.release()
    run(24)
    aim(new V(0, 1.37, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    run(10)
    const vxApBlockedByBarrier = g.bots[0].anatomy.alive
    g.world.removeCollider(jerseyBarrier, true)

    // 5.56 AP reloads back to 30 and 5.56 STD reloads back to 40
    g.key('KeyR')
    run(85)
    const vxApReloadedTo30 = g.ammoModeId === 'ap' && g.ammo === 30
    g.key('KeyB') // -> bolter
    g.key('KeyB') // -> standard
    g.release()
    run(24)
    aim(new V(0, 1.8, -40))
    g.key('Fire')
    run(1)
    g.release()
    const vxStdFiredTo39 = g.ammo === 39
    g.key('KeyR')
    run(85)
    const vxStdReloadedTo40 = g.ammoModeId === 'standard' && g.ammo === 40

    // 2. VX-07 Bolter M-RPG: shooting a soldier in the ARM severs the arm AND kills them fatally!
    setupSingleBot(10)
    g.selectWeapon('vx07')
    g.key('KeyB') // -> 5.56 AP
    g.key('KeyB') // -> M-RPG
    g.release()
    run(24)
    // Bot faces player (+Z) at z = 4.3; right arm (armR) sits around x = -0.35, y = 1.25
    aim(new V(-0.35, 1.25, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    run(18) // Allow high-speed gyrojet micro-RPG to impact & detonate
    const bolterLimbKill = !g.bots[0].anatomy.alive
    const bolterLimbSevered = g.bots[0].anatomy.severed.armR
    const bolterLimbChestRupture = g.bots[0].anatomy.chestRuptured
    const bolterLimbCallout = g.hitCallout.includes('BOLTER')

    // Bolter destroys fuel barrel / chews barrier cleanly
    g.reset()
    const barrel = g.props.find((p) => p.isBarrel)!
    barrel.body.setTranslation(new V(0, 0.62, 7.5), true)
    barrel.body.setLinvel(new V(0, 0, 0), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.selectWeapon('vx07')
    g.key('KeyB') // -> 5.56 AP
    g.key('KeyB') // -> M-RPG
    g.release()
    run(24)
    aim(new V(0, 0.62, 7.5))
    g.key('Fire')
    run(1)
    g.release()
    run(20)
    const bolterDetonatedBarrel = barrel.destroyed && g.barrelExplosions >= 1

    // 3. K-50 Cryo-Stasis: limb hit instant-kills & freezes soldier solid right where they stand (no ragdoll, solid collider!)
    setupSingleBot(11)
    g.selectWeapon('k50')
    run(16)
    g.key('KeyB')
    g.release()
    run(24)
    const cryoModeActive = g.ammoModeId === 'cryo' && g.ammo === 4
    // Shoot bot's left leg (non-vital for normal bullets, INSTA-FREEZE for Cryo!)
    aim(new V(0.16, 0.48, 3.3))
    g.key('Fire')
    run(1)
    g.release()
    run(10)
    const cryoFrozeBot =
      !g.bots[0].anatomy.alive &&
      g.bots[0].anatomy.frozen &&
      !g.bots[0].anatomy.frozenShattered &&
      !g.bots[0].ragdoll &&
      !!g.bots[0].frozenCollider &&
      g.bots[0].model.root.visible &&
      g.bots[0].anatomy.iceHp === 100
    const frozenPos = g.bots[0].corpsePos.clone()
    run(30)
    const cryoStayedLockedInPlace =
      g.bots[0].corpsePos.distanceTo(frozenPos) < 0.01 && !g.bots[0].ragdoll && g.bots[0].anatomy.frozen

    // Another Cryo hit on already-frozen statue rings harmlessly without shattering it
    run(30)
    aim(new V(0, 1.32, 3.3))
    g.key('Fire')
    run(1)
    g.release()
    const cryoNoSelfShatter =
      g.bots[0].anatomy.frozen && !g.bots[0].anatomy.frozenShattered && g.bots[0].anatomy.iceHp === 100

    // Light 5.56mm VX-07 shot chips & cracks the frozen statue without immediately shattering it
    g.selectWeapon('vx07')
    run(18)
    aim(new V(0, 1.32, 3.3))
    g.key('Fire')
    run(1)
    g.release()
    const lightHitCrackedIce =
      g.bots[0].anatomy.frozen &&
      !g.bots[0].anatomy.frozenShattered &&
      g.bots[0].anatomy.iceHp < 100 &&
      g.bots[0].anatomy.iceHp > 0

    // Two more 5.56mm shots deplete iceHp -> shatters the frozen statue cleanly!
    for (let s = 0; s < 3; s++) {
      run(10)
      aim(new V(0, 1.32, 3.3))
      g.key('Fire')
      run(1)
      g.release()
    }
    const lightFireShatteredIce =
      g.bots[0].anatomy.frozenShattered && !g.bots[0].frozenCollider && !g.bots[0].model.root.visible

    // Heavy hit (.50 BMG) shatters a frozen statue in 1 shot, AND detached frozen corpse persists across bot respawn!
    setupSingleBot(11)
    g.settings.respawn = true
    g.settings.respawnTime = 1.0
    g.settings.corpseDuration = 60
    g.selectWeapon('k50')
    run(16)
    g.key('KeyB')
    g.release()
    run(24)
    aim(new V(0, 1.32, 3.3))
    g.key('Fire')
    run(1)
    g.release()
    // Wait for respawn (1.0s = 60 ticks) -> original frozen statue detaches onto g.corpses while bot revives cleanly!
    run(75)
    const frozenDetachedOnRespawn =
      g.bots[0].anatomy.alive &&
      !g.bots[0].anatomy.frozen &&
      g.corpses.length === 1 &&
      g.corpses[0].anatomy.frozen &&
      !!g.corpses[0].frozenCollider
    // Move respawned bot aside and shatter the detached frozen statue with a single .50 BMG shot!
    g.bots[0].body.setTranslation(new V(-22, 0.99, -22), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.key('KeyB') // K-50 back to .50 BMG standard
    g.release()
    run(24)
    aim(new V(0, 1.32, 3.3))
    g.key('Fire')
    run(1)
    g.release()
    const heavyShatteredDetachedStatue = g.corpses.length === 0

    // 4. M-90 Railgun Singularity Generator: pulls props & soldiers inward, crushes bots in core, collapses cleanly!
    g.settings.respawnTime = 7.5
    setupSingleBot(12)
    // Place two soldiers and a crate around z = 2.3 (12m downrange)
    g.bots[0].body.setTranslation(new V(-2.4, 0.99, 2.3), true)
    g.bots[1].body.setTranslation(new V(2.4, 0.99, 2.3), true)
    const crate = g.props.find((p) => !p.isBarrel)!
    crate.body.setTranslation(new V(3.0, 0.65, 2.3), true)
    crate.body.setLinvel(new V(0, 0, 0), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    run(4)
    const crateStartDist = Math.hypot(crate.body.translation().x - 0, crate.body.translation().z - 2.3)

    g.selectWeapon('m90')
    run(16)
    g.key('KeyB')
    g.release()
    run(24)
    const singularityModeActive = g.ammoModeId === 'singularity' && g.ammo === 2
    aim(new V(0, 0.1, 2.3))
    g.key('Fire')
    run(1)
    g.release()
    const singularitySpawned = g.singularities.length === 1
    // 2 flashLights + 1 saberWorldLight + 2 permanent pooled sector accent lights (constant across all sectors!)
    const constantPointLights = basePointLights <= 5 && countWorldPointLights() === basePointLights
    run(48) // Mid-vortex (~0.8s): crate & bots pulled violently inward!
    const crateMidDist = Math.hypot(crate.body.translation().x - 0, crate.body.translation().z - 2.3)
    const singularityPulledProp = crateMidDist < crateStartDist - 0.5
    run(85) // Complete 1.85s lifespan -> Hawking collapse!
    const singularityCollapsedClean = g.singularities.length === 0
    const singularityCrushedSquad = !g.bots[0].anatomy.alive && !g.bots[1].anatomy.alive

    // 5. DSP Audio verification: all new synths produce finite, audible, non-clipping buffers
    const sr = 24000
    const checkMono = (arr: Float32Array) => {
      let peak = 0
      for (let i = 0; i < arr.length; i++) {
        if (!Number.isFinite(arr[i])) return false
        const a = Math.abs(arr[i])
        if (a > peak) peak = a
      }
      return arr.length > 0 && peak > 0.05 && peak <= 1.01
    }
    const checkStereo = ([L, R]: readonly [Float32Array, Float32Array]) => checkMono(L) && checkMono(R)
    const cryoShot0 = dsp.synthCryoShot(sr, 0)
    const cryoPunchRms = (() => {
      const n = Math.min(cryoShot0[0].length, Math.floor(0.25 * sr))
      let s = 0
      for (let i = 0; i < n; i++) {
        const m = 0.5 * (cryoShot0[0][i] + cryoShot0[1][i])
        s += m * m
      }
      return Math.sqrt(s / Math.max(1, n))
    })()
    const newAudioDspClean =
      checkMono(dsp.synthAmmoSwitch(sr, 'ap')) &&
      checkMono(dsp.synthAmmoSwitch(sr, 'bolter')) &&
      checkMono(dsp.synthAmmoSwitch(sr, 'cryo')) &&
      checkMono(dsp.synthAmmoSwitch(sr, 'singularity')) &&
      checkStereo(dsp.synthVX07AP(sr, 0)) &&
      checkStereo(dsp.synthVX07AP(sr, 1)) &&
      checkStereo(dsp.synthVX07AP(sr, 2)) &&
      checkStereo(dsp.synthVX07AP(sr, 3)) &&
      checkStereo(dsp.synthBolterShot(sr, 0)) &&
      checkStereo(dsp.synthBolterExplode(sr, 0)) &&
      checkStereo(cryoShot0) &&
      checkStereo(dsp.synthCryoShot(sr, 1)) &&
      checkStereo(dsp.synthCryoShot(sr, 2)) &&
      checkStereo(dsp.synthCryoShot(sr, 3)) &&
      cryoShot0[0].length >= Math.floor(sr * 1.2) &&
      cryoPunchRms > 0.18 &&
      checkMono(dsp.synthCryoFreeze(sr, 0)) &&
      checkMono(dsp.synthCryoFreeze(sr, 1)) &&
      checkMono(dsp.synthCryoShatter(sr, true, 0)) &&
      checkMono(dsp.synthCryoShatter(sr, true, 1)) &&
      checkMono(dsp.synthCryoShatter(sr, false, 0)) &&
      checkMono(dsp.synthReloadFoley(sr, 'k50', 'magOut', 'cryo')) &&
      checkMono(dsp.synthReloadFoley(sr, 'k50', 'magIn', 'cryo')) &&
      checkMono(dsp.synthReloadFoley(sr, 'k50', 'boltRack', 'cryo')) &&
      checkStereo(dsp.synthSingularityShot(sr, 0)) &&
      checkMono(dsp.synthSingularityPulse(sr)) &&
      checkStereo(dsp.synthSingularityCollapse(sr, 0))

    // 6. Clean reset invariant: zero leaked scene.children, zero leaked Rapier colliders, ammo reset to standard!
    g.reset()
    const pooledBolts = (g.fx as unknown as { bolts: unknown[] }).bolts.length
    const resetClean =
      g.ammoModeId === 'standard' &&
      g.bolters.length === 0 &&
      g.singularities.length === 0 &&
      g.corpses.length === 0 &&
      g.bots.every((b) => b.model.cryoState === 0) &&
      countWorldPointLights() === basePointLights &&
      g.scene.children.length === baseChildren + pooledBolts &&
      g.world.colliders.len() === baseColliders

    return {
      vxStdMode,
      zeroAllocSpecCache,
      vxApMode,
      vxApFired,
      vxBolterMode,
      bolterAirborne,
      vxBackToStdMagPreserved,
      vxApMagPreserved,
      vxBolterMagPreserved,
      p42StayedStd,
      vxStdStoppedByHeavyPlate,
      vxApHeavyPlateKill,
      vxApHeavyHelmetKill,
      vxApGrenadierPlateKill,
      vxApOuterTorsoClotted,
      vxApLimbNeverSevers,
      vxApPenetratesLimb,
      vxApBlockedByBarrier,
      vxApReloadedTo30,
      vxStdFiredTo39,
      vxStdReloadedTo40,
      bolterLimbKill,
      bolterLimbSevered,
      bolterLimbChestRupture,
      bolterLimbCallout,
      bolterDetonatedBarrel,
      cryoModeActive,
      cryoFrozeBot,
      cryoStayedLockedInPlace,
      cryoNoSelfShatter,
      lightHitCrackedIce,
      lightFireShatteredIce,
      frozenDetachedOnRespawn,
      heavyShatteredDetachedStatue,
      singularityModeActive,
      singularitySpawned,
      constantPointLights,
      singularityPulledProp,
      singularityCollapsedClean,
      singularityCrushedSquad,
      newAudioDspClean,
      resetClean,
    }
  })

  expect(results).toEqual({
    vxStdMode: true,
    zeroAllocSpecCache: true,
    vxApMode: true,
    vxApFired: true,
    vxBolterMode: true,
    bolterAirborne: true,
    vxBackToStdMagPreserved: true,
    vxApMagPreserved: true,
    vxBolterMagPreserved: true,
    p42StayedStd: true,
    vxStdStoppedByHeavyPlate: true,
    vxApHeavyPlateKill: true,
    vxApHeavyHelmetKill: true,
    vxApGrenadierPlateKill: true,
    vxApOuterTorsoClotted: true,
    vxApLimbNeverSevers: true,
    vxApPenetratesLimb: true,
    vxApBlockedByBarrier: true,
    vxApReloadedTo30: true,
    vxStdFiredTo39: true,
    vxStdReloadedTo40: true,
    bolterLimbKill: true,
    bolterLimbSevered: true,
    bolterLimbChestRupture: true,
    bolterLimbCallout: true,
    bolterDetonatedBarrel: true,
    cryoModeActive: true,
    cryoFrozeBot: true,
    cryoStayedLockedInPlace: true,
    cryoNoSelfShatter: true,
    lightHitCrackedIce: true,
    lightFireShatteredIce: true,
    frozenDetachedOnRespawn: true,
    heavyShatteredDetachedStatue: true,
    singularityModeActive: true,
    singularitySpawned: true,
    constantPointLights: true,
    singularityPulledProp: true,
    singularityCollapsedClean: true,
    singularityCrushedSquad: true,
    newAudioDspClean: true,
    resetClean: true,
  })
})

test('hardening pass 6 invariants: forceSinglePass, PostFX MSAA/early-outs, Vault PointLights, 2D decal grid, soldier matrices/poseDirty, rayObb/sleep-gating, nav exposure split, DSP/prewarm & incremental craters', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const harnessUrl = '/tests/harness.ts'
    const dspUrl = '/src/audioDsp.ts'
    const anatomyUrl = '/src/anatomy.ts'
    const soldierUrl = '/src/soldier.ts'
    const desertUrl = '/src/desert.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const dsp: typeof import('../src/audioDsp') = await import(dspUrl)
    const anatomyMod: typeof import('../src/anatomy') = await import(anatomyUrl)
    const soldierMod: typeof import('../src/soldier') = await import(soldierUrl)
    const desertMod: typeof import('../src/desert') = await import(desertUrl)
    const T: typeof import('three') = await import(threeUrl)

    const g = await createSandbox()
    const gAny = g as unknown as {
      decalTriCount: number
      decalGridCols: number
      staticOverlayQuads: unknown[]
      barrierDecalCache: unknown[]
      glassDecalCache: unknown[]
      props: {
        body: import('@dimforge/rapier3d-compat').RigidBody
        model: import('three').Group
        sleepSynced: boolean
        stageMeshes: import('three').Mesh[][]
        destroyed: boolean
      }[]
      sector: {
        root: import('three').Group
        craterBase?: (ord?: 'jdam' | 'nova') => void
        restoreBase?: () => void
        setMainframeState?: (s: 'idle' | 'uploading' | 'done' | 'destroyed', p?: number) => void
      }
      destruction: {
        applyCarve: (c: import('three').Vector3, r: number, m: 'he' | 'nova') => number
        craterPatches: { mesh: import('three').Mesh; collider: unknown; key: string }[]
      }
      nav: {
        updateThreatMap: (
          px: number,
          py: number,
          pz: number,
          fx: number,
          fz: number,
          hazards: { x: number; y: number; z: number; radius: number }[],
          count: number,
        ) => void
        hazardAt: (x: number, z: number) => number
        hasClearSegment: (
          ax: number,
          az: number,
          bx: number,
          bz: number,
          maxStep?: number,
          avoidHazards?: boolean,
          maxExposure?: number,
        ) => boolean
        terrainVer: number
        lastExpTerrainVer: number
      }
      probeVisualRay: (
        o: import('three').Vector3,
        d: import('three').Vector3,
        maxDist: number,
        incDyn?: boolean,
      ) => { point: import('three').Vector3; normal: import('three').Vector3; isVisual?: boolean } | null
      steerAlongNav: (
        b: (typeof g.bots)[number],
        idx: number,
        pos: import('three').Vector3,
        goal: import('three').Vector3,
        spd: number,
        avoid: import('three').Vector3 | undefined,
        out: import('three').Vector3,
      ) => void
    }

    // H1: forceSinglePass on planar/additive transparent DoubleSide materials, excluded on NormalBlending novaSpheres.coreMat
    const fxAny = g.fx as unknown as {
      smokeMesh: import('three').InstancedMesh
      heShockwaves: { domeMat: import('three').Material; ringMat: import('three').Material }[]
      novaSpheres: {
        coreMat: import('three').Material
        coronaMat: import('three').Material
        ringMat: import('three').Material
      }[]
    }
    const goreAny = g.gore as unknown as {
      mistMesh: import('three').InstancedMesh
      wetMicroIndices: number[]
      coolingWounds: unknown[]
      microSpatterWetAttr: import('three').InstancedBufferAttribute
      projectFloorPool: (
        pos: import('three').Vector3,
        sx: number,
        sy: number,
        n: import('three').Vector3 | undefined,
        q: import('three').Quaternion,
      ) => unknown
    }
    const h1ForceSinglePass =
      fxAny.heShockwaves[0].ringMat.forceSinglePass === true &&
      fxAny.novaSpheres[0].ringMat.forceSinglePass === true &&
      (g.bots[0].model.vitalOverlay.graceRing.material as import('three').Material).forceSinglePass ===
        true &&
      (fxAny.smokeMesh.material as import('three').Material).forceSinglePass === true &&
      (goreAny.mistMesh.material as import('three').Material).forceSinglePass === true

    // H3: desert setCraterHole mesh reuse + Vault constant PointLight count + reusable mainframe CanvasTexture
    const tmpScene = new T.Scene()
    const dRes = desertMod.desert(tmpScene, { highQualityShadows: false })
    const cg1 = dRes.setCraterHole(true, 0, -10, 14.5)
    const cg2 = dRes.setCraterHole(true, 0, -10, 23.0)
    const h3CraterGroundReused = cg1 !== null && cg2 === null

    // Switch to Sector 03 (Vault) to check constant PointLight count across craterBase & reusable mainframe texture
    const countVisiblePointLights = (root: import('three').Object3D) => {
      let n = 0
      const walk = (o: import('three').Object3D) => {
        if (!o.visible) return
        if ((o as { isPointLight?: boolean }).isPointLight) n++
        for (const ch of o.children) walk(ch)
      }
      walk(root)
      return n
    }
    g.setMode('airstrike')
    const vaultLightsIntact = countVisiblePointLights(g.scene)
    gAny.sector.craterBase?.('jdam')
    const vaultLightsJdam = countVisiblePointLights(g.scene)
    gAny.sector.craterBase?.('nova')
    const vaultLightsNova = countVisiblePointLights(g.scene)
    gAny.sector.restoreBase?.()
    const vaultLightsRestored = countVisiblePointLights(g.scene)
    const h3VaultConstantLights =
      vaultLightsIntact >= 3 &&
      vaultLightsIntact === vaultLightsJdam &&
      vaultLightsIntact === vaultLightsNova &&
      vaultLightsIntact === vaultLightsRestored

    // Reusable mainframe CanvasTexture across upload progress buckets
    let mfMat: { map?: import('three').Texture | null } | null = null
    gAny.sector.root.traverse((o) => {
      const m = (
        o as {
          isMesh?: boolean
          material?: { isMeshBasicMaterial?: boolean; map?: import('three').Texture | null }
        }
      ).material
      if ((o as { isMesh?: boolean }).isMesh && m?.isMeshBasicMaterial && m.map) {
        const img = m.map.image as { width?: number; height?: number } | undefined
        if (img?.width === 512 && img?.height === 320) mfMat = m
      }
    })
    const texBefore = mfMat ? ((mfMat as { map?: import('three').Texture | null }).map ?? null) : null
    gAny.sector.setMainframeState?.('uploading', 0.25)
    const texMid = mfMat ? ((mfMat as { map?: import('three').Texture | null }).map ?? null) : null
    gAny.sector.setMainframeState?.('uploading', 0.75)
    const texLate = mfMat ? ((mfMat as { map?: import('three').Texture | null }).map ?? null) : null
    const h3MainframeTexReused = texBefore !== null && texBefore === texMid && texBefore === texLate

    // H4: 2D XZ spatial decal grid + pre-indexed barrier/glass/prop receivers + unshifted projectFloorPool 4 wall probes
    // Plus verify non-shadow-casting floor slabs (range slab, compound asphalt) remain visual decal receivers & overlays aren't polluted by pebbles!
    g.setMode('mission')
    const compoundAsphaltHit = gAny.probeVisualRay(new V(0, 1.2, 8.0), new V(0, -1, 0), 2.5, false)
    const h4CompoundGlassCached =
      gAny.glassDecalCache.length > 0 &&
      gAny.barrierDecalCache.length > 0 &&
      gAny.staticOverlayQuads.length < 400 &&
      !!compoundAsphaltHit?.isVisual
    g.setMode('sandbox')
    const rangeSlabHit = gAny.probeVisualRay(new V(0, 1.2, 10), new V(0, -1, 0), 2.5, false)
    const h4SpatialGridReady =
      gAny.decalTriCount > 100 &&
      gAny.decalGridCols > 4 &&
      gAny.staticOverlayQuads.length < 200 &&
      !!rangeSlabHit?.isVisual &&
      gAny.barrierDecalCache.length > 0 &&
      gAny.props.every((p) => p.stageMeshes.length === 3)
    // Verify unshifted projectFloorPool only runs 4 visual wall probes (not 8)
    let visualRayCalls = 0
    const origProbeVisual = gAny.probeVisualRay.bind(g)
    gAny.probeVisualRay = (o, d, m, inc) => {
      visualRayCalls++
      return origProbeVisual(o, d, m, inc)
    }
    goreAny.projectFloorPool(new V(0, 0.02, 0), 0.7, 0.7, new V(0, 1, 0), new T.Quaternion())
    gAny.probeVisualRay = origProbeVisual
    const h4FloorPoolFourProbes = visualRayCalls === 4

    // H5: Soldier static children frozen, all 13 dynamic joints + 2 vital overlays active, shoulderGear merged, vitalOverlay distinct, poseDirty + cryo lock
    const heavyRig = soldierMod.createSoldierTarget('heavy', 99)
    const dynamicSet = new Set<import('three').Object3D>([
      heavyRig.root,
      heavyRig.pelvis,
      heavyRig.body,
      heavyRig.head,
      heavyRig.weaponMount,
      heavyRig.arms[0],
      heavyRig.arms[1],
      heavyRig.forearms[0],
      heavyRig.forearms[1],
      heavyRig.legs[0],
      heavyRig.legs[1],
      heavyRig.shins[0],
      heavyRig.shins[1],
      heavyRig.vitalOverlay.heart,
      heavyRig.vitalOverlay.graceRing,
    ])
    let allDynTrue = true
    let staticFrozenCount = 0
    let staticUnfrozenCount = 0
    heavyRig.root.traverse((o) => {
      if (dynamicSet.has(o)) {
        if (!o.matrixAutoUpdate) allDynTrue = false
      } else {
        if (!o.matrixAutoUpdate) staticFrozenCount++
        else staticUnfrozenCount++
      }
    })
    soldierMod.setSoldierMatrixAutoUpdate(heavyRig, false)
    const lockedAllJoints = !heavyRig.root.matrixAutoUpdate && !heavyRig.weaponMount.matrixAutoUpdate
    soldierMod.setSoldierMatrixAutoUpdate(heavyRig, true)
    const unlockedAllJoints = heavyRig.root.matrixAutoUpdate && heavyRig.weaponMount.matrixAutoUpdate
    soldierMod.disposeSoldier(heavyRig)
    const h5SoldierMatrices =
      allDynTrue &&
      staticFrozenCount >= 30 &&
      staticUnfrozenCount === 0 &&
      lockedAllJoints &&
      unlockedAllJoints &&
      g.bots[0].model.vitalOverlay.head.material !== g.bots[1].model.vitalOverlay.head.material

    // H6: rayObb orthonormal fast-path vs Matrix4.invert + updateRigBoneMatrices + sleeping prop wake on teleport
    const rig0 = g.bots[0].model
    rig0.root.position.set(1.2, 0.05, -2.3)
    rig0.root.rotation.set(0.08, 0.7, -0.05)
    rig0.body.rotation.set(0.15, -0.25, 0.1)
    rig0.head.rotation.set(-0.2, 0.3, 0.05)
    rig0.root.updateMatrixWorld(true)
    const expectedHeadMat = rig0.head.matrixWorld.clone()
    rig0.head.matrixWorld.identity()
    anatomyMod.updateRigBoneMatrices(rig0)
    let boneMatMaxDiff = 0
    for (let i = 0; i < 16; i++) {
      boneMatMaxDiff = Math.max(
        boneMatMaxDiff,
        Math.abs(rig0.head.matrixWorld.elements[i] - expectedHeadMat.elements[i]),
      )
    }
    const nonUnitHit = anatomyMod.raycastAnatomy(
      new V(1.2, 1.55, 1.0),
      new V(0, 0, -5), // intentionally non-unit direction!
      10,
      rig0,
      g.bots[0].anatomy,
      0.06,
      0.04,
      false,
    )
    const unitHit = anatomyMod.raycastAnatomy(
      new V(1.2, 1.55, 1.0),
      new V(0, 0, -1),
      10,
      rig0,
      g.bots[0].anatomy,
      0.06,
      0.04,
      false,
    )
    const h6RayObbAndBones =
      boneMatMaxDiff < 1e-6 &&
      !!nonUnitHit &&
      !!unitHit &&
      nonUnitHit.zone === unitHit.zone &&
      Math.abs(nonUnitHit.distance - unitHit.distance) < 1e-4

    // H2: PostFX shader early-outs & FP MSAA resolve deferral preserve sceneTarget.samples cleanly
    const postUrl = '/src/postfx.ts'
    const postMod: typeof import('../src/postfx') = await import(postUrl)
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const tmpRenderer = new T.WebGLRenderer({ canvas, antialias: false })
    const pfx = new postMod.PostFX(tmpRenderer)
    pfx.resize(64, 64, 1, true)
    const pfxAny = pfx as unknown as {
      sceneTarget: import('three').WebGLRenderTarget
      gtaoMat: import('three').ShaderMaterial
      aoBlurMat: import('three').ShaderMaterial
      compMat: import('three').ShaderMaterial
    }
    const samplesBefore = pfxAny.sceneTarget.samples
    const pCam = new T.PerspectiveCamera(68, 1, 0.05, 280)
    const pScene = new T.Scene()
    const vScene = new T.Scene()
    pfx.render(pScene, pCam, vScene, pCam, {
      time: 1,
      bulletTime: 0,
      damage: 0,
      lowHealth: 0,
      suppression: 0,
      shake: 0,
      flash: 0,
      lensBlood: 0.6,
      lensBloodSeed: 1,
      lensBloodSlide: 0.5,
      lensDust: 0,
      outdoor: 1,
    })
    const h2PostFxClean =
      pfxAny.sceneTarget.samples === samplesBefore &&
      pfxAny.gtaoMat.fragmentShader.includes('zC >= 68.0') &&
      pfxAny.aoBlurMat.fragmentShader.includes('z0 >= 0.999') &&
      pfxAny.compMat.fragmentShader.includes('eClear')
    pfx.dispose()
    tmpRenderer.dispose()

    // Prop sleep-gating & external teleport wake safety
    for (let i = 0; i < 180; i++) g.tick()
    const sleepingProp = gAny.props.find((p) => !p.destroyed && p.sleepSynced)
    let h6PropSleepAndWake = false
    if (sleepingProp) {
      const targetPos = new V(4.25, 1.85, 5.15)
      sleepingProp.body.setTranslation(targetPos, true)
      g.sync(1)
      h6PropSleepAndWake =
        !sleepingProp.sleepSynced &&
        Math.hypot(sleepingProp.model.position.x - targetPos.x, sleepingProp.model.position.z - targetPos.z) <
          0.05
    }

    // H7: Nav exposure split (moving hazard still updates while player stationary!) & upward A* stagger >= base
    gAny.nav.updateThreatMap(0, 1.7, 10, 0, -1, [{ x: 2, y: 0.2, z: 2, radius: 3 }], 1)
    const hazBefore = gAny.nav.hazardAt(2, 2)
    gAny.nav.updateThreatMap(0, 1.7, 10, 0, -1, [{ x: -6, y: 0.2, z: -6, radius: 3 }], 1)
    const hazOldAfter = gAny.nav.hazardAt(2, 2)
    const hazNewAfter = gAny.nav.hazardAt(-6, -6)
    g.bots[0].ai.pathTimer = 0
    g.bots[1].ai.pathTimer = 0
    gAny.steerAlongNav(g.bots[0], 0, new V(-3, 1, 4), new V(4, 1, -4), 3, undefined, new V())
    gAny.steerAlongNav(g.bots[1], 1, new V(2, 1, -4), new V(-4, 1, 4), 3, undefined, new V())
    const h7NavAndStagger =
      hazBefore > 0.5 &&
      hazOldAfter === 0 &&
      hazNewAfter > 0.5 &&
      g.bots[0].ai.pathTimer >= 0.34 - 1e-6 &&
      g.bots[1].ai.pathTimer > g.bots[0].ai.pathTimer

    // H8: Audio DSP finite/audible/non-clipping buffers + pickVar slot-0 first-hit preference in live mode
    const sr = 24000
    const checkArr = (a: Float32Array) => {
      let peak = 0
      for (let i = 0; i < a.length; i++) {
        if (!Number.isFinite(a[i])) return false
        const v = Math.abs(a[i])
        if (v > peak) peak = v
      }
      return a.length > 0 && peak > 0.02 && peak <= 1.01
    }
    const heB = dsp.synthHeGrenadeBlast(sr, 0)
    const novaB = dsp.synthNovaDetonation(sr, false, 0)
    const novaMegaB = dsp.synthNovaDetonation(sr, true, 0)
    const jetB = dsp.synthJetFlyover(sr)
    const airB = dsp.synthAirstrikeBlast(sr, true, 0)
    const h8AudioDsp =
      checkArr(heB[0]) &&
      checkArr(heB[1]) &&
      checkArr(novaB[0]) &&
      checkArr(novaB[1]) &&
      checkArr(novaMegaB[0]) &&
      checkArr(novaMegaB[1]) &&
      checkArr(jetB[0]) &&
      checkArr(jetB[1]) &&
      checkArr(airB[0]) &&
      checkArr(airB[1])

    // H9: Incremental disjoint-cluster crater rebuild preserves untouched cluster mesh & collider + idle-scan draining
    g.reset()
    gAny.destruction.applyCarve(new V(-8, 0.2, 6), 2.5, 'nova')
    const firstPatch = gAny.destruction.craterPatches[0]
    gAny.destruction.applyCarve(new V(8, 0.2, -6), 2.5, 'nova')
    const preservedFirstPatch = gAny.destruction.craterPatches.find(
      (p) => p.mesh === firstPatch.mesh && p.collider === firstPatch.collider,
    )
    const h9IncrementalCraters = gAny.destruction.craterPatches.length === 2 && !!preservedFirstPatch

    // Micro-spatter drying drains wetMicroIndices to 0 & uses updateRanges
    g.gore.addMicroSpatter(new V(0, 0.02, 2), new V(0, 1, 0), new V(1, 0, 0), 0.1, false, 'sand')
    const wetBefore = goreAny.wetMicroIndices.length
    g.gore.update(0.1)
    const usedRangeUpdate = goreAny.microSpatterWetAttr.updateRanges.length > 0
    for (let i = 0; i < 60; i++) g.gore.update(0.1)
    const wetAfter = goreAny.wetMicroIndices.length
    // Effects active glow counters drain cleanly to 0 after cooling
    const fxGlowAny = g.fx as unknown as {
      activeGlowDecalCount: number
      activePropGlowCount: number
    }
    g.fx.addBulletDecal(new V(0, 1, -2), new V(0, 0, 1), 0.2, true)
    const glowActiveBefore = fxGlowAny.activeGlowDecalCount
    for (let i = 0; i < 40; i++) g.fx.update(0.1)
    const glowActiveAfter = fxGlowAny.activeGlowDecalCount
    const h9GoreIdleDrain =
      wetBefore > 0 && usedRangeUpdate && wetAfter === 0 && glowActiveBefore === 1 && glowActiveAfter === 0

    g.reset()
    return {
      h1ForceSinglePass,
      h2PostFxClean,
      h3CraterGroundReused,
      h3VaultConstantLights,
      h3MainframeTexReused,
      h4CompoundGlassCached,
      h4SpatialGridReady,
      h4FloorPoolFourProbes,
      h5SoldierMatrices,
      h6RayObbAndBones,
      h6PropSleepAndWake,
      h7NavAndStagger,
      h8AudioDsp,
      h9IncrementalCraters,
      h9GoreIdleDrain,
    }
  })

  expect(results).toEqual({
    h1ForceSinglePass: true,
    h2PostFxClean: true,
    h3CraterGroundReused: true,
    h3VaultConstantLights: true,
    h3MainframeTexReused: true,
    h4CompoundGlassCached: true,
    h4SpatialGridReady: true,
    h4FloorPoolFourProbes: true,
    h5SoldierMatrices: true,
    h6RayObbAndBones: true,
    h6PropSleepAndWake: true,
    h7NavAndStagger: true,
    h8AudioDsp: true,
    h9IncrementalCraters: true,
    h9GoreIdleDrain: true,
  })
})

test('hardens Nova re-entrancy, target liveness, mission squad guard, destruction eviction/base purge, ragdoll crater floor, glow isolation, gore floor hoisting, and audio DSP/mute hygiene', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const results = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const dspUrl = '/src/audioDsp.ts'
    const audioUrl = '/src/audio.ts'
    const modelsUrl = '/src/models.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const dsp: typeof import('../src/audioDsp') = await import(dspUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)
    const { airstrikeDesignator }: typeof import('../src/models') = await import(modelsUrl)

    const g = await createSandbox()
    const gAny = g as unknown as {
      player: unknown
      grenades: {
        visual: { root: import('three').Group; inUse: boolean }
        pos: import('three').Vector3
        previous: import('three').Vector3
        vel: import('three').Vector3
        rot: import('three').Vector3
        fuse: number
        maxFuse: number
        beepTimer: number
        owner: unknown
        kind: 'frag' | 'he' | 'nova'
        fromPlayer: boolean
        blastRadius: number
      }[]
      bolters: {
        visual: { root: import('three').Group; inUse: boolean }
        pos: import('three').Vector3
        previous: import('three').Vector3
        vel: import('three').Vector3
        dir: import('three').Vector3
        life: number
      }[]
      singularities: {
        visual: { root: import('three').Group; inUse: boolean }
        pos: import('three').Vector3
        age: number
        duration: number
      }[]
      _targets: unknown[]
      _stepGrenades: unknown[]
      _stepBolters: unknown[]
      _stepSingularities: unknown[]
      airstrike: { beaconFlare: import('three').Sprite }
      sector: {
        root: import('three').Group
        craterBase?: (ord?: 'jdam' | 'nova') => void
        restoreBase?: () => void
      }
      destruction: {
        records: { id: number; mode: 'he' | 'nova'; groundRadius: number }[]
        boxes: {
          isBase: boolean
          isFloor: boolean
          carved: boolean
          leaves: unknown[]
          subColliders: unknown[]
        }[]
        caps: {
          active: boolean
          recordIdx: number
          capUniforms: { uSelfIdx: { value: number } }
        }[]
        craterPatches: { mesh: import('three').Mesh; collider: unknown; key: string }[]
        applyCarve: (c: import('three').Vector3, r: number, m: 'he' | 'nova') => number
        clearBaseCarvings: () => void
      }
      isTargetActive: (t: unknown) => boolean
      voidFloorY: () => number
      spawnBolter: (muzzle: import('three').Vector3, dir: import('three').Vector3) => void
      detonateBolter: (
        bl: unknown,
        pt: import('three').Vector3,
        norm: import('three').Vector3,
        dir: import('three').Vector3,
        target: unknown,
        zone: unknown,
      ) => void
      spawnSingularity: (pos: import('three').Vector3) => void
      collapseSingularity: (well: unknown) => void
      updateGrenades: (dt: number) => void
      updateBolters: (dt: number) => void
      updateSingularities: (dt: number) => void
      probeStaticFloor: (
        x: number,
        y: number,
        z: number,
        maxDist?: number,
      ) => { point: import('three').Vector3; normal: import('three').Vector3; surface: string } | null
      saberSlash: (rush: boolean) => void
    }
    const fxAny = g.fx as unknown as {
      grenadePool: {
        root: import('three').Group
        halo: import('three').Sprite
        inUse: boolean
      }[]
      acquireGrenade: (kind?: 'frag' | 'he' | 'nova') => {
        root: import('three').Group
        halo: import('three').Sprite
        inUse: boolean
      } | null
      releaseGrenade: (v: unknown) => void
      bolterExplode: (pos: import('three').Vector3, normal?: import('three').Vector3) => void
    }

    const pushTestGrenade = (pos: import('three').Vector3, kind: 'frag' | 'he' | 'nova', fuse: number) => {
      const visual = fxAny.acquireGrenade(kind)
      if (!visual) throw new Error('grenade pool exhausted')
      visual.root.position.copy(pos)
      const gr = {
        visual,
        pos: pos.clone(),
        previous: pos.clone(),
        vel: new V(0, 0, 0),
        rot: new V(0, 0, 0),
        fuse,
        maxFuse: 2.5,
        beepTimer: 1.0,
        owner: gAny.player,
        kind,
        fromPlayer: true,
        blastRadius: kind === 'nova' ? 4.8 : 5.2,
      }
      gAny.grenades.push(gr)
      return gr
    }

    // H1: Re-entrant Nova vaporization inside updateGrenades, updateSingularities, and updateBolters + guards
    g.reset()
    pushTestGrenade(new V(0, 1.4, 4), 'frag', 2.0)
    pushTestGrenade(new V(0.5, 1.4, 4), 'nova', 0.005)
    gAny.updateGrenades(1 / 60)
    const h1GrenadesClean = gAny.grenades.length === 0 && gAny._stepGrenades.length === 0

    g.reset()
    gAny.spawnSingularity(new V(0, 1.4, 4))
    gAny.spawnSingularity(new V(0.9, 1.4, 4))
    const savedWell = gAny.singularities[0]
    pushTestGrenade(new V(0.2, 1.4, 4), 'frag', 2.0)
    pushTestGrenade(new V(0.8, 1.4, 4), 'nova', 2.0)
    gAny.updateSingularities(1 / 60)
    const killsAfterNovaWell = g.kills
    gAny.collapseSingularity(savedWell) // must be a no-op on already-vaporized well
    const h1SingularitiesClean =
      gAny.singularities.length === 0 &&
      gAny.grenades.length === 0 &&
      gAny._stepSingularities.length === 0 &&
      gAny._stepGrenades.length === 0 &&
      g.kills === killsAfterNovaWell

    g.reset()
    let bolterExplodeCalls = 0
    const origBolterExplode = fxAny.bolterExplode.bind(g.fx)
    fxAny.bolterExplode = (pos, normal) => {
      bolterExplodeCalls++
      origBolterExplode(pos, normal)
    }
    const bolterDir = new V(0, 0, -1)
    const novaInterceptPos = g.eye.clone().addScaledVector(bolterDir, 1.35)
    pushTestGrenade(novaInterceptPos, 'nova', 2.0)
    gAny.spawnBolter(g.eye.clone(), bolterDir)
    gAny.spawnBolter(g.eye.clone(), bolterDir)
    const removedBolter = gAny.bolters[1]
    gAny.updateBolters(1 / 60)
    const explodesAfterNovaIntercept = bolterExplodeCalls
    gAny.detonateBolter(removedBolter, novaInterceptPos, new V(0, 1, 0), bolterDir, undefined, null)
    fxAny.bolterExplode = origBolterExplode
    const h1BoltersClean =
      !!removedBolter &&
      gAny.bolters.length === 0 &&
      gAny._stepBolters.length === 0 &&
      explodesAfterNovaIntercept === 0 &&
      bolterExplodeCalls === 0
    const h1NovaReentrantSafe = h1GrenadesClean && h1SingularitiesClean && h1BoltersClean

    // H2: Active target predicate & _targets cleared across fireWeapon/saberSlash/updateBolters/reset
    g.reset()
    const liveBot = g.bots[0]
    const activeBefore = gAny.isTargetActive(liveBot)
    g.selectWeapon('sg12') // SG-12 shotgun
    for (let i = 0; i < 18; i++) g.tick()
    g.key('Fire')
    g.tick()
    g.release()
    const clearedAfterShotgun = gAny._targets.length === 0
    g.selectWeapon('saber') // Solaris Lightsaber
    gAny.saberSlash(false)
    const clearedAfterSaber = gAny._targets.length === 0
    const botAny = liveBot as unknown as {
      corpseCleared: boolean
      anatomy: { alive: boolean; frozenShattered: boolean }
      ai: { extracted: boolean }
    }
    botAny.ai.extracted = true
    const inactiveWhenExtracted = !gAny.isTargetActive(liveBot)
    botAny.ai.extracted = false
    botAny.anatomy.alive = false
    botAny.corpseCleared = true
    const inactiveWhenCleared = !gAny.isTargetActive(liveBot)
    g.reset()
    const h2TargetsAndMatrixSafe =
      activeBefore &&
      clearedAfterShotgun &&
      clearedAfterSaber &&
      inactiveWhenExtracted &&
      inactiveWhenCleared &&
      gAny._targets.length === 0

    // H3: rebuildSquad() in Mission Mode preserves HVT, elevated guards, and bot count while updating settings.squad
    g.setMode('sandbox')
    g.rebuildSquad('heavy')
    g.setMode('mission')
    const hvtBefore = g.bots.find((b) => b.ai.isHvt)
    const countBefore = g.bots.length
    const elevatedBefore = g.bots.filter((b) => b.home.y > 1.0).length
    g.rebuildSquad('mixed')
    const h3MissionRebuildSquadGuard =
      g.settings.squad === 'mixed' &&
      !!hvtBefore &&
      g.bots.includes(hvtBefore) &&
      g.bots.length === countBefore &&
      g.bots.filter((b) => b.home.y > 1.0).length === elevatedBefore

    // H4: MAX_CARVES (open-world 96+ carves) ring-buffer eviction reconciles floor colliders & removes orphaned crater patch
    g.setMode('sandbox')
    g.reset()
    const maxCarves = (gAny.destruction as unknown as { maxCarves: number }).maxCarves
    gAny.destruction.applyCarve(new V(0, 0.2, 6), 2.5, 'nova')
    const evictedId = gAny.destruction.records[0].id
    for (let i = 1; i < maxCarves; i++) {
      const angle = (i / maxCarves) * Math.PI * 2
      gAny.destruction.applyCarve(new V(Math.cos(angle) * 18, 0.2, Math.sin(angle) * 18), 1.4, 'he')
    }
    // (MAX_CARVES + 1)th carve is elevated (groundRadius < 0.45) so groundCratered === false while evicted record 0 had groundRadius >= 0.45
    gAny.destruction.applyCarve(new V(0, 4.0, -8), 1.8, 'he')
    g.world.step()
    const evictedPatchStillExists = gAny.destruction.craterPatches.some((p) =>
      p.key.split(',').includes(String(evictedId)),
    )
    const evictedFloorHit = gAny.probeStaticFloor(0, 2.0, 6, 4.0)
    const h4MaxCarvesEvictionSync =
      maxCarves >= 64 &&
      gAny.destruction.records.length === maxCarves &&
      !gAny.destruction.records.some((r) => r.id === evictedId) &&
      !evictedPatchStillExists &&
      evictedFloorHit !== null &&
      Math.abs(evictedFloorHit.point.y) < 0.2

    // H5: clearBaseCarvings() resets base leaves, purges base records/caps/craters, reconciles straddling non-base slabs, & tags ruinsRoot noCarve
    g.setMode('airstrike')
    g.reset()
    // Carve (a) base interior, (b) straddling perimeter boundary at z=13.5, and (c) far non-base South Overlook at z=48
    gAny.destruction.applyCarve(new V(0, 0.4, -10), 3.0, 'he')
    gAny.destruction.applyCarve(new V(0, 0.2, 13.5), 3.2, 'nova')
    gAny.destruction.applyCarve(new V(0, 0.2, 48), 2.2, 'nova')
    gAny.destruction.clearBaseCarvings()
    gAny.sector.craterBase?.('nova')
    g.world.step()
    const baseBoxesClean = gAny.destruction.boxes
      .filter((tb) => tb.isBase)
      .every((tb) => !tb.carved && tb.subColliders.length === 0 && tb.leaves.length === 1)
    const survivingRecordsAfterBasePurge = gAny.destruction.records.length
    const capsValid = gAny.destruction.caps
      .filter((c) => c.active)
      .every(
        (c) =>
          c.recordIdx >= 0 &&
          c.recordIdx < gAny.destruction.records.length &&
          c.capUniforms.uSelfIdx.value === c.recordIdx,
      )
    const nonBaseOuterFloorHit = gAny.probeStaticFloor(0, 2.0, 15.0, 4.0)
    // Verify ruinsRoot meshes are tagged noCarve (enable JDAM ruins briefly to check visible ruins subtree)
    gAny.sector.craterBase?.('jdam')
    let ruinsMeshesChecked = 0
    let ruinsAllNoCarve = true
    gAny.sector.root.traverse((o) => {
      if (o.userData.noCarve) {
        if ((o as { isMesh?: boolean }).isMesh && o.visible) ruinsMeshesChecked++
        o.traverse((ch) => {
          if ((ch as { isMesh?: boolean }).isMesh && !ch.userData.noCarve) ruinsAllNoCarve = false
        })
      }
    })
    g.reset()
    const restoredBaseFloorHit = gAny.probeStaticFloor(0, 2.0, -10, 4.0)
    const h5ClearBaseCarvingsClean =
      baseBoxesClean &&
      survivingRecordsAfterBasePurge === 1 &&
      gAny.destruction.records.length === 0 &&
      capsValid &&
      nonBaseOuterFloorHit !== null &&
      Math.abs(nonBaseOuterFloorHit.point.y) < 0.2 &&
      ruinsMeshesChecked > 0 &&
      ruinsAllNoCarve &&
      restoredBaseFloorHit !== null &&
      Math.abs(restoredBaseFloorHit.point.y) < 0.2

    // H6: Ragdoll OOB floor honors sector/crater voidFloorY() while keeping default minFloorY = -3.5
    g.setMode('airstrike')
    g.reset()
    const voidIntact = gAny.voidFloorY()
    gAny.sector.craterBase?.('nova')
    const voidNovaBase = gAny.voidFloorY()
    // Spawn a real ragdoll by shooting a bot in range with M-90 railgun
    const victim = g.bots[0]
    g.selectWeapon('m90')
    for (let i = 0; i < 20; i++) g.tick()
    const px = g.eye.x
    const py = g.eye.y
    const pz = g.eye.z
    victim.body.setTranslation(new V(px, py - 0.55, pz - 5.0), true)
    g.yaw = 0
    g.pitch = 0
    g.tick()
    g.key('Fire')
    g.tick()
    g.release()
    const rag = victim.ragdoll
    let ragStaysInNovaCrater = false
    let ragDefaultStillRecovers = false
    if (rag && rag.bones.size > 0) {
      const chest = rag.bones.get('chest')!
      const baseChestY = chest.body.translation().y
      const shiftY = -5.5 - baseChestY
      for (const b of rag.bones.values()) {
        const p = b.body.translation()
        b.body.setTranslation({ x: p.x, y: p.y + shiftY, z: p.z }, true)
        b.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
      }
      const ragYBefore = chest.body.translation().y
      rag.update(1 / 60, false, gAny.voidFloorY() + 0.5)
      ragStaysInNovaCrater = ragYBefore < -5.0 && chest.body.translation().y < -5.0
      // Default 1-arg update keeps exact -3.5 floor recovery to >= 0.0
      rag.update(1 / 60)
      ragDefaultStillRecovers = chest.body.translation().y >= 0.0
    }
    g.setMode('sandbox')
    g.reset()
    const voidSandboxClean = gAny.voidFloorY()
    gAny.destruction.applyCarve(new V(0, 0.2, 0), 14, 'nova')
    const voidSandboxMegaNova = gAny.voidFloorY()
    g.reset()
    const h6NovaCraterRagdollSettle =
      voidIntact === -4 &&
      voidNovaBase === -11.5 &&
      ragStaysInNovaCrater &&
      ragDefaultStillRecovers &&
      voidSandboxClean === -4 &&
      voidSandboxMegaNova === -6.5 &&
      gAny.voidFloorY() === -4

    // H7: Shared SpriteMaterial isolation on laserEmitGlow, beaconFlare, and all 14 grenadePool halos
    const des = airstrikeDesignator()
    const haloMats = fxAny.grenadePool.map((s) => s.halo.material)
    const uniqueHaloMatCount = new Set(haloMats).size
    const gNova = fxAny.acquireGrenade('nova')
    const gFrag = fxAny.acquireGrenade('frag')
    const novaHexAfterFrag = gNova
      ? (gNova.halo.material as import('three').SpriteMaterial).color.getHex()
      : 0
    const fragHex = gFrag ? (gFrag.halo.material as import('three').SpriteMaterial).color.getHex() : 0
    if (gNova) fxAny.releaseGrenade(gNova)
    if (gFrag) fxAny.releaseGrenade(gFrag)
    const h7GlowMaterialIsolation =
      des.laserEmitGlow.material !== gAny.airstrike.beaconFlare.material &&
      uniqueHaloMatCount === fxAny.grenadePool.length &&
      uniqueHaloMatCount === 14 &&
      novaHexAfterFrag !== fragHex

    // H8: GoreSystem floor probe hoisting (thermalSpray, headPop blood+thermal, crumbleHelmet -> 1 probe each)
    let floorProbes = 0
    const origProbeFloor = gAny.probeStaticFloor.bind(g)
    gAny.probeStaticFloor = (x, y, z, maxDist) => {
      floorProbes++
      return origProbeFloor(x, y, z, maxDist)
    }
    floorProbes = 0
    g.gore.thermalSpray(new V(0, 1.5, 2), new V(0, 0, 1), 1.5, true)
    const probesThermal = floorProbes
    floorProbes = 0
    g.gore.headPop(new V(0, 1.65, 2), new V(0, 0, 1), 1.4, false, false)
    const probesHeadBlood = floorProbes
    floorProbes = 0
    g.gore.headPop(new V(0, 1.65, 2), new V(0, 0, 1), 1.4, false, true)
    const probesHeadThermal = floorProbes
    floorProbes = 0
    g.gore.crumbleHelmet(new V(0, 1.75, 2), new V(0, 0, 1), new V(0, 1, 0), 'rifleman', { full: true })
    const probesHelmet = floorProbes
    gAny.probeStaticFloor = origProbeFloor
    const h8GoreFloorProbeHoisting =
      probesThermal === 1 && probesHeadBlood === 1 && probesHeadThermal === 1 && probesHelmet === 1

    // H9: Audio DSP optimized paths produce finite, audible, non-clipping buffers & seamless saber loops
    const checkBuf = (a: Float32Array) => {
      let peak = 0
      for (let i = 0; i < a.length; i++) {
        if (!Number.isFinite(a[i])) return false
        const v = Math.abs(a[i])
        if (v > peak) peak = v
      }
      return a.length > 0 && peak > 0.02 && peak <= 1.01
    }
    const checkIrBuf = (a: Float32Array) => {
      let sq = 0
      for (let i = 0; i < a.length; i++) {
        if (!Number.isFinite(a[i])) return false
        sq += a[i] * a[i]
      }
      const rms = Math.sqrt(sq / Math.max(1, a.length))
      return a.length > 0 && rms > 0.05 && rms < 0.1
    }
    const sr = 48000
    const off48 = new OfflineAudioContext(2, 4800, sr)
    const ir = dsp.buildDesertRangeIR(off48)
    const humIdle = dsp.buildSaberHumLayer(off48, 'idle')
    const humSizzle = dsp.buildSaberHumLayer(off48, 'sizzle')
    const jet = dsp.synthJetFlyover(sr)
    const novaStd = dsp.synthNovaDetonation(sr, false, 0)
    const novaMega = dsp.synthNovaDetonation(sr, true, 0)
    const cryo = dsp.synthCryoShot(sr, 0)
    const idleCh0 = humIdle.getChannelData(0)
    const sizzleCh0 = humSizzle.getChannelData(0)
    const seamOk =
      Math.abs(idleCh0[0] - idleCh0[idleCh0.length - 1]) < 0.05 &&
      Math.abs(sizzleCh0[0] - sizzleCh0[sizzleCh0.length - 1]) < 0.05
    const h9AudioDspEquivalence =
      checkIrBuf(ir.getChannelData(0)) &&
      checkIrBuf(ir.getChannelData(1)) &&
      checkBuf(idleCh0) &&
      checkBuf(sizzleCh0) &&
      checkBuf(jet[0]) &&
      checkBuf(jet[1]) &&
      checkBuf(novaStd[0]) &&
      checkBuf(novaMega[0]) &&
      checkBuf(cryo[0]) &&
      seamOk

    // H10: Muted continuous saber hum & Bullet Time heartbeat skipped + scheduleSuspend clears windInitTimer
    const audioMuted = new AudioFX()
    audioMuted.volume = 0
    audioMuted.start(off48)
    for (let i = 0; i < 6; i++) {
      audioMuted.updateContinuous(0.25, {
        active: true,
        time: i * 0.25,
        bulletTimeBlend: 0.9,
        saberActive: true,
        saberMotion: 0.6,
        saberGuard: false,
        saberAngularVel: 1.5,
      })
    }
    const audioMutedAny = audioMuted as unknown as {
      saberHumBank: Record<string, unknown>
      saberReady: boolean
      activeVoices: number
      windInitTimer: number
    }
    audioMutedAny.windInitTimer = window.setTimeout(() => {}, 60000)
    audioMuted.scheduleSuspend()
    const h10MutedSaberAndSuspendHygiene =
      Object.keys(audioMutedAny.saberHumBank).length === 0 &&
      !audioMutedAny.saberReady &&
      audioMutedAny.activeVoices === 0 &&
      audioMutedAny.windInitTimer === 0

    g.reset()
    return {
      h1NovaReentrantSafe,
      h2TargetsAndMatrixSafe,
      h3MissionRebuildSquadGuard,
      h4MaxCarvesEvictionSync,
      h5ClearBaseCarvingsClean,
      h6NovaCraterRagdollSettle,
      h7GlowMaterialIsolation,
      h8GoreFloorProbeHoisting,
      h9AudioDspEquivalence,
      h10MutedSaberAndSuspendHygiene,
    }
  })

  expect(results).toEqual({
    h1NovaReentrantSafe: true,
    h2TargetsAndMatrixSafe: true,
    h3MissionRebuildSquadGuard: true,
    h4MaxCarvesEvictionSync: true,
    h5ClearBaseCarvingsClean: true,
    h6NovaCraterRagdollSettle: true,
    h7GlowMaterialIsolation: true,
    h8GoreFloorProbeHoisting: true,
    h9AudioDspEquivalence: true,
    h10MutedSaberAndSuspendHygiene: true,
  })
})

test('hardens saber-grenade WASM safety, destruction leaf peeling/merging & crater bounds, mission defaults, singularity directBot, downed-leg slerp, PostFX RTT depth, audio dedup, marker hidden sync & orphaned gore pools', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const results = await page.evaluate(async () => {
    // Load real index.html HUD markup (without main.ts script) so Hud + Sandbox share the real DOM
    const indexHtml = await (await fetch('/')).text()
    const parsedDoc = new DOMParser().parseFromString(indexHtml, 'text/html')
    parsedDoc.querySelectorAll('script').forEach((s) => s.remove())
    document.body.innerHTML = parsedDoc.body.innerHTML

    const threeUrl = '/node_modules/three/build/three.module.js'
    const T: typeof import('three') = await import(threeUrl)
    const harnessUrl = '/tests/harness.ts'
    const hudUrl = '/src/hud.ts'
    const locUrl = '/src/locomotion.ts'
    const soldierUrl = '/src/soldier.ts'
    const anatomyUrl = '/src/anatomy.ts'
    const postUrl = '/src/postfx.ts'
    const audioUrl = '/src/audio.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { Hud }: typeof import('../src/hud') = await import(hudUrl)
    const { applySoldierPose, createLocomotion }: typeof import('../src/locomotion') = await import(locUrl)
    const { createSoldierTarget, disposeSoldier }: typeof import('../src/soldier') = await import(soldierUrl)
    const { createAnatomy }: typeof import('../src/anatomy') = await import(anatomyUrl)
    const { PostFX }: typeof import('../src/postfx') = await import(postUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)

    const g = await createSandbox()
    const hud = new Hud(g, () => {})
    const gAny = g as unknown as {
      player: { setTranslation: (p: { x: number; y: number; z: number }, w: boolean) => void }
      world: {
        createCollider: (d: unknown) => import('@dimforge/rapier3d-compat').Collider
        removeCollider: (c: import('@dimforge/rapier3d-compat').Collider, w: boolean) => void
      }
      grenades: {
        visual: { root: import('three').Group; inUse: boolean }
        pos: import('three').Vector3
        previous: import('three').Vector3
        vel: import('three').Vector3
        rot: import('three').Vector3
        fuse: number
        maxFuse: number
        beepTimer: number
        owner: unknown
        kind: 'frag' | 'he' | 'nova'
        fromPlayer: boolean
        blastRadius: number
      }[]
      singularities: {
        pos: import('three').Vector3
        age: number
        duration: number
        directBot?: unknown
      }[]
      spawnSingularity: (pos: import('three').Vector3, directBot?: unknown) => void
      aimDirection: () => import('three').Vector3
      saberSlash: (rush: boolean) => void
      revive: (b: unknown) => void
      applyEnvironmentImpact: (
        hitPt: import('three').Vector3,
        envNormal: import('three').Vector3,
        rayDir: import('three').Vector3,
        hitCollider: import('@dimforge/rapier3d-compat').Collider,
        weapon: string,
      ) => void
      rayEnvironment: (
        origin: import('three').Vector3,
        dir: import('three').Vector3,
        maxDist: number,
      ) => {
        timeOfImpact: number
        normal: { x: number; y: number; z: number }
        collider: import('@dimforge/rapier3d-compat').Collider
      } | null
      sector: {
        craterBase?: (ord?: 'jdam' | 'nova') => void
      }
      destructibles: {
        barriers: {
          collider: import('@dimforge/rapier3d-compat').Collider
          worldCenter: import('three').Vector3
          yaw: number
          stage: number
          stages: [import('three').Group, import('three').Group, import('three').Group, import('three').Group]
        }[]
        applyBlast: (origin: import('three').Vector3, radius: number, weapon?: string) => unknown[]
      }
      destruction: {
        applyCarve: (
          center: import('three').Vector3,
          radius: number,
          mode: 'he' | 'nova',
        ) => { wallsBreached: number; groundCratered: boolean; groundRadius: number }
        clearBaseCarvings: () => void
        records: { id: number; mode: 'he' | 'nova'; groundRadius: number }[]
        craterPatches: unknown[]
        boxes: {
          isBase: boolean
          isFloor: boolean
          indestructible?: boolean
          carved: boolean
          w: number
          h: number
          d: number
          x: number
          y: number
          z: number
          collider: import('@dimforge/rapier3d-compat').Collider
          leaves: unknown[]
          subColliders: import('@dimforge/rapier3d-compat').Collider[]
        }[]
      }
    }
    const fxAny = g.fx as unknown as {
      acquireGrenade: (kind: 'frag' | 'he' | 'nova') => { root: import('three').Group; inUse: boolean } | null
    }
    const goreAny = g.gore as unknown as {
      pools: { parent: import('three').Object3D; mesh: import('three').Mesh }[]
    }

    // H1: Saber mid-air grenade interception carving an existing subCollider does NOT trigger Rapier WASM panic
    g.setMode('sandbox')
    g.reset()
    g.selectWeapon('saber')
    gAny.player.setTranslation({ x: 0, y: 1.0, z: 10 }, true)
    g.tick()
    // Pre-carve floor ahead of player so floor collider is subdivided into removable subColliders
    gAny.destruction.applyCarve(new V(0, 0.2, 6.2), 2.2, 'nova')
    const floorBoxH1 = gAny.destruction.boxes.find((b) => b.isFloor)!
    let h1SaberNoThrow = false
    let h1ColliderFreedMidSlash = false
    let h1ApplyEnvSafeOnInvalidAndDisabled = false
    const aimPt = new V(0, 0, 8.8)
    const toAim = aimPt.clone().sub(g.eye)
    const aimDist = toAim.length()
    const aimDir = toAim.clone().divideScalar(aimDist)
    g.yaw = Math.atan2(-aimDir.x, -aimDir.z)
    g.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, aimDir.y)))
    g.tick()
    const preHit = gAny.rayEnvironment(g.eye, gAny.aimDirection(), 3.6)
    const preCol = preHit?.collider
    const visH1 = fxAny.acquireGrenade('nova')
    if (preHit && preCol && floorBoxH1.subColliders.includes(preCol) && visH1) {
      const grPos = g.eye
        .clone()
        .addScaledVector(gAny.aimDirection(), Math.min(1.1, preHit.timeOfImpact * 0.5))
      gAny.grenades.push({
        visual: visH1,
        pos: grPos.clone(),
        previous: grPos.clone(),
        vel: new V(0, 0, 0),
        rot: new V(0, 0, 0),
        fuse: 3.0,
        maxFuse: 3.0,
        beepTimer: 1.0,
        owner: undefined,
        kind: 'nova',
        fromPlayer: true,
        blastRadius: 4.5,
      })
      const beforeIntercept = g.grenadesIntercepted
      let threw = false
      try {
        gAny.saberSlash(false)
      } catch {
        threw = true
      }
      h1SaberNoThrow = !threw && g.grenadesIntercepted === beforeIntercept + 1
      h1ColliderFreedMidSlash = !preCol.isValid()
      // Direct defense-in-depth checks on applyEnvironmentImpact with freed (!isValid) & disabled colliders
      let directThrew = false
      try {
        gAny.applyEnvironmentImpact(new V(0, 0, 0), new V(0, 1, 0), new V(0, -1, 0), preCol, 'saber')
        const disabledCol = floorBoxH1.collider
        gAny.applyEnvironmentImpact(new V(0, 0, 0), new V(0, 1, 0), new V(0, -1, 0), disabledCol, 'saber')
      } catch {
        directThrew = true
      }
      h1ApplyEnvSafeOnInvalidAndDisabled = !directThrew && !floorBoxH1.collider.isEnabled()
    }
    const h1SaberGrenadeWasmSafe =
      h1SaberNoThrow && h1ColliderFreedMidSlash && h1ApplyEnvSafeOnInvalidAndDisabled

    // H2: Outer-slab peeling + coplanar merging eliminates Dustfall 4,050m² floor voids & sealed craters/wall breaches
    g.setMode('sandbox')
    g.reset()
    // Open desert floor coordinates clear of Dustfall containers/walls, including (22.5, 0) (midpoint of right half-slab)
    const craters: [number, number][] = [
      [-8, 12],
      [8, 12],
      [0, 16],
      [22.5, 0],
      [28, -12],
    ]
    for (const [cx, cz] of craters) {
      gAny.destruction.applyCarve(new V(cx, 0.2, cz), 4.5, 'nova')
    }
    g.tick()
    const floorBoxH2 = gAny.destruction.boxes.find((b) => b.isFloor)!
    const allCratersOpen = craters.every(([cx, cz]) => {
      const hit = gAny.rayEnvironment(new V(cx, 2.0, cz), new V(0, -1, 0), 12)
      return !hit || 2.0 - hit.timeOfImpact < -0.5
    })
    const intactFloorPoints: [number, number][] = [
      [10, 28],
      [35, 25],
      [-32, 24],
    ]
    const distantFloorSolid = intactFloorPoints.every(([fx, fz]) => {
      const hit = gAny.rayEnvironment(new V(fx, 2.0, fz), new V(0, -1, 0), 6)
      return !!hit && Math.abs(2.0 - hit.timeOfImpact) < 0.15
    })
    const floorLeavesCompact = floorBoxH2.leaves.length > 0 && floorBoxH2.leaves.length < 280

    // Blackglass Compound 48.5m north perimeter wall multi-breach check (ray from outside north wall inward, clear of terrace)
    g.setMode('mission')
    g.reset()
    const northWall = gAny.destruction.boxes.find((b) => !b.isFloor && !b.indestructible && b.w >= 40)!
    gAny.destruction.applyCarve(new V(northWall.x - 12, northWall.y, northWall.z), 4.5, 'nova')
    gAny.destruction.applyCarve(new V(northWall.x + 12, northWall.y, northWall.z), 4.5, 'nova')
    g.tick()
    const wallHitLeft = gAny.rayEnvironment(
      new V(northWall.x - 12, northWall.y, northWall.z - 1.5),
      new V(0, 0, 1),
      2.5,
    )
    const wallHitRight = gAny.rayEnvironment(
      new V(northWall.x + 12, northWall.y, northWall.z - 1.5),
      new V(0, 0, 1),
      2.5,
    )
    const wallHitIntact = gAny.rayEnvironment(
      new V(northWall.x, northWall.y, northWall.z - 1.5),
      new V(0, 0, 1),
      2.5,
    )
    const wallBreachesClean =
      !wallHitLeft &&
      !wallHitRight &&
      !!wallHitIntact &&
      Math.abs(northWall.z - 1.5 + wallHitIntact.timeOfImpact - northWall.z) < 0.6 &&
      northWall.leaves.length < 256
    const h2LeafPeelMergeNoVoidOrLid =
      allCratersOpen && distantFloorSolid && floorLeavesCompact && wallBreachesClean

    // H3: Non-floor carves inside already-cratered Ironspire Base zero rec.groundRadius & spawn zero phantom craters
    g.setMode('airstrike')
    g.reset()
    gAny.sector.craterBase?.('nova')
    gAny.destruction.clearBaseCarvings()
    const inCraterRes = gAny.destruction.applyCarve(new V(0, -1.5, -10), 4.5, 'nova')
    const outerFloor = gAny.destruction.boxes.find((b) => b.isFloor && !b.isBase && b.collider.isEnabled())!
    const outerRes = gAny.destruction.applyCarve(new V(outerFloor.x, 0.2, outerFloor.z), 3.0, 'nova')
    g.tick()
    const pitRay = gAny.rayEnvironment(new V(0, 1.0, -10), new V(0, -1, 0), 12)
    const pitHitY = pitRay ? 1.0 - pitRay.timeOfImpact : -99
    const h3NoPhantomMidAirCrater =
      !inCraterRes.groundCratered &&
      inCraterRes.groundRadius === 0 &&
      gAny.destruction.records[0].groundRadius === 0 &&
      outerRes.groundCratered &&
      gAny.destruction.craterPatches.length === 1 &&
      pitHitY < -2.0

    // H4: Clicking "Restore defaults" in Mission mode preserves respawn = false while Sandbox restores respawn = true
    g.setMode('mission')
    g.reset()
    hud.prepare()
    const missionRespawnBefore = g.settings.respawn
    ;(document.getElementById('defaults') as HTMLButtonElement).click()
    const missionRespawnAfterDefaults = g.settings.respawn
    const respawnRowHiddenInMission = (document.getElementById('respawnRow') as HTMLElement).hidden
    // Confirm a killed mission bot stays dead past default 7.5s respawn time
    const missionBot = g.bots[0]
    missionBot.anatomy.alive = false
    missionBot.dead = 0
    for (let i = 0; i < 480; i++) g.tick()
    const missionBotStayedDead = !missionBot.anatomy.alive
    g.setMode('sandbox')
    g.reset()
    g.settings.respawn = false
    ;(document.getElementById('defaults') as HTMLButtonElement).click()
    const sandboxRestoresRespawn = Boolean(g.settings.respawn)
    const h4MissionDefaultsKeepNoRespawn =
      missionRespawnBefore === false &&
      missionRespawnAfterDefaults === false &&
      respawnRowHiddenInMission &&
      missionBotStayedDead &&
      sandboxRestoresRespawn

    // H5: Stale SingularityWell.directBot is cleared on death & revive, preventing cross-map ghost kills
    g.setMode('sandbox')
    g.reset()
    g.settings.respawn = true
    g.settings.respawnTime = 0.5
    const sBot = g.bots[0]
    const farPos = new V(sBot.home.x + 15, sBot.home.y, sBot.home.z)
    sBot.body.setTranslation(farPos, true)
    gAny.spawnSingularity(farPos, sBot)
    const wellA = gAny.singularities[0]
    const directLockedInitially = wellA.directBot === sBot
    // Case A: direct same-tick revive clears directBot immediately
    gAny.revive(sBot)
    const clearedOnRevive = wellA.directBot === undefined
    // Case B: kill before 0.22s crush delay, let bot respawn at 0.5s while well is still active (< 1.85s)
    g.reset()
    g.settings.respawn = true
    g.settings.respawnTime = 0.5
    const sBot2 = g.bots[0]
    const farPos2 = new V(sBot2.home.x + 15, sBot2.home.y, sBot2.home.z)
    sBot2.body.setTranslation(farPos2, true)
    gAny.spawnSingularity(farPos2, sBot2)
    const wellB = gAny.singularities[0]
    sBot2.anatomy.alive = false
    sBot2.dead = 0
    g.tick()
    const clearedOnDeadTick = wellB.directBot === undefined
    for (let i = 0; i < 45; i++) g.tick()
    const bt2 = sBot2.body.translation()
    const respawnedBotSafe =
      sBot2.anatomy.alive && Math.hypot(bt2.x - sBot2.home.x, bt2.z - sBot2.home.z) < 2.0
    const h5SingularityDirectBotClear =
      directLockedInitially && clearedOnRevive && clearedOnDeadTick && respawnedBotSafe

    // H6: Downed-leg knockdown blend slerps smoothly without Three.js self-aliasing snap
    const testRig = createSoldierTarget('rifleman', 0)
    const testLoc = createLocomotion(0)
    const testAnat = createAnatomy(100, 100)
    testAnat.severed.legL = true
    const sampleLegQuat = (downedBlend: number, proneBlend: number) => {
      testLoc.downedBlend = downedBlend
      testLoc.proneBlend = proneBlend
      applySoldierPose(testRig, testLoc, testAnat, new V(0, 0.99, 0), {
        hostile: true,
        shootKick: 0,
        time: 1,
        phase: 0,
        updateMatrices: false,
      })
      return testRig.legs[0].quaternion.clone()
    }
    const qSeat001 = sampleLegQuat(0.002, 0)
    const qSeat050 = sampleLegQuat(0.5, 0)
    const qSeat099 = sampleLegQuat(0.99, 0)
    const qSeat100 = sampleLegQuat(1.0, 0)
    const qProne001 = sampleLegQuat(0.002, 1)
    const qProne050 = sampleLegQuat(0.5, 1)
    const qProne099 = sampleLegQuat(0.99, 1)
    const qProne100 = sampleLegQuat(1.0, 1)
    disposeSoldier(testRig)
    const h6DownedLegSlerpNoAlias =
      qSeat050.angleTo(qSeat001) > 0.35 &&
      qSeat050.angleTo(qSeat100) > 0.35 &&
      qSeat099.angleTo(qSeat100) < 0.08 &&
      qProne050.angleTo(qProne001) > 0.35 &&
      qProne050.angleTo(qProne100) > 0.35 &&
      qProne099.angleTo(qProne100) < 0.08

    // H7: PostFX defers sceneTarget MSAA resolve/invalidation on WEBGL_multisampled_render_to_texture until after viewScene
    const pCanvas = document.createElement('canvas')
    pCanvas.width = 64
    pCanvas.height = 64
    const pRenderer = new T.WebGLRenderer({ canvas: pCanvas, antialias: false })
    const pfx = new PostFX(pRenderer)
    const pfxAny = pfx as unknown as {
      hasMultisampledRtt: boolean
      isSoftware: boolean
      useDepthFx: boolean
      sceneTarget: import('three').WebGLRenderTarget
      quadScene: import('three').Scene
    }
    pfxAny.hasMultisampledRtt = true
    pfxAny.isSoftware = false
    pfxAny.useDepthFx = true
    pfx.resize(64, 64, 1, true)
    pfxAny.sceneTarget.samples = 2
    const wScene = new T.Scene()
    const vScene = new T.Scene()
    const pCam = g.camera
    let samplesDuringQuad = -1
    let samplesDuringView = -1
    const origRender = pRenderer.render.bind(pRenderer)
    pRenderer.render = ((scene: import('three').Object3D, cam: import('three').Camera) => {
      if (scene === pfxAny.quadScene && pRenderer.getRenderTarget() === pfxAny.sceneTarget) {
        samplesDuringQuad = pfxAny.sceneTarget.samples
      }
      if (scene === vScene) {
        samplesDuringView = pfxAny.sceneTarget.samples
      }
      origRender(scene, cam)
    }) as typeof pRenderer.render
    pfx.render(wScene, pCam, vScene, pCam, {
      time: 1,
      bulletTime: 0,
      damage: 0,
      lowHealth: 0,
      suppression: 0,
      shake: 0,
      flash: 0,
      lensBlood: 0,
      lensBloodSeed: 0,
      lensBloodSlide: 0,
      lensDust: 0,
      outdoor: 1,
    })
    const h7PostFxRttDepthDefer =
      samplesDuringQuad === 0 && samplesDuringView === 2 && pfxAny.sceneTarget.samples === 2
    pfx.dispose()
    pRenderer.dispose()
    pRenderer.forceContextLoss()

    // H8: Same-tick canPlay deduplication on cryoShatter, bolterExplode, singularityCollapse, and impact (0.014s < 1 frame)
    const audio = new AudioFX()
    const offCtx = new OfflineAudioContext(2, 24000, 48000)
    audio.volume = 0.8
    audio.start(offCtx)
    const audioAny = audio as unknown as { playBuffer: (...a: unknown[]) => void }
    let playCount = 0
    const origPlay = audioAny.playBuffer.bind(audio)
    audioAny.playBuffer = (...a: unknown[]) => {
      playCount++
      return origPlay(...a)
    }
    const aPos = new V(0, 1, 8)
    audio.timeOffset = 0.1
    for (let i = 0; i < 5; i++) audio.cryoShatter(aPos, true)
    const afterFullShatter = playCount
    audio.cryoShatter(aPos, false)
    const afterChipShatter = playCount
    for (let i = 0; i < 4; i++) audio.bolterExplode(aPos)
    const afterBolter = playCount
    for (let i = 0; i < 4; i++) audio.singularityCollapse(aPos)
    const afterSing = playCount
    for (let i = 0; i < 5; i++) audio.impact('flesh', aPos)
    const afterFlesh = playCount
    audio.impact('metal', aPos)
    audio.impact('concrete', aPos)
    const afterDistinctKinds = playCount
    audio.timeOffset += 0.0167
    audio.impact('concrete', aPos)
    const afterNextFrameImpact = playCount
    const h8AudioSameTickDedup =
      afterFullShatter === 1 &&
      afterChipShatter === 2 &&
      afterBolter === 3 &&
      afterSing === 4 &&
      afterFlesh === 5 &&
      afterDistinctKinds === 7 &&
      afterNextFrameImpact === 8

    // H9: Hud.markers() recovers immediately if b.marker.hidden was mutated externally before revive
    g.setMode('sandbox')
    g.reset()
    g.settings.unitMarkers = 'full'
    g.yaw = 0
    g.pitch = 0
    gAny.player.setTranslation({ x: 0, y: 1.0, z: 10 }, true)
    const mBot = g.bots[0]
    mBot.home.set(0, 1.0, 4)
    gAny.revive(mBot)
    g.tick()
    g.sync()
    hud.resize(1280, 720)
    hud.update()
    const visibleBefore = mBot.marker.hidden === false
    // Simulate vaporizeBot / extractHvtBot directly hiding DOM node + same-tick revive before next hud.update()
    mBot.marker.hidden = true
    gAny.revive(mBot)
    g.tick()
    g.sync()
    hud.update()
    const h9MarkerHiddenDesyncFixed = visibleBefore && !mBot.marker.hidden
    g.settings.unitMarkers = 'off'

    // H10: Projected blood pools parented to degraded/hidden destructible barrier stages are reclaimed cleanly
    g.setMode('sandbox')
    g.reset()
    const seg = gAny.destructibles.barriers[0]
    const stage0 = seg.stages[0]
    // Place wall splatter right on barrier front face so collectDecalReceivers parents it to stage0
    const bNorm = new V(Math.sin(seg.yaw), 0, Math.cos(seg.yaw))
    const bPt = seg.worldCenter.clone().addScaledVector(bNorm, 0.31)
    g.gore.addPool(bPt, 0.9, bNorm, false, false, { surface: 'concrete', priority: 2 })
    g.gore.addPool(new V(0, 0.02, 8), 1.0, new V(0, 1, 0), false, false, { surface: 'sand', priority: 1 })
    const poolsOnStage0Before = goreAny.pools.filter((p) => p.parent === stage0).length
    const scenePoolsBefore = goreAny.pools.filter((p) => p.parent === g.scene).length
    // Degrade barrier stage 0 -> hidden
    gAny.destructibles.applyBlast(seg.worldCenter, 2.5, 'he_grenade')
    if (stage0.visible) stage0.visible = false
    g.gore.update(1 / 60)
    const poolsOnStage0After = goreAny.pools.filter((p) => p.parent === stage0).length
    const scenePoolsAfter = goreAny.pools.filter((p) => p.parent === g.scene).length
    const h10GoreOrphanedDestructiblePools =
      poolsOnStage0Before >= 1 &&
      poolsOnStage0After === 0 &&
      scenePoolsBefore >= 1 &&
      scenePoolsAfter === scenePoolsBefore

    g.reset()
    return {
      h1SaberGrenadeWasmSafe,
      h2LeafPeelMergeNoVoidOrLid,
      h3NoPhantomMidAirCrater,
      h4MissionDefaultsKeepNoRespawn,
      h5SingularityDirectBotClear,
      h6DownedLegSlerpNoAlias,
      h7PostFxRttDepthDefer,
      h8AudioSameTickDedup,
      h9MarkerHiddenDesyncFixed,
      h10GoreOrphanedDestructiblePools,
    }
  })

  expect(results).toEqual({
    h1SaberGrenadeWasmSafe: true,
    h2LeafPeelMergeNoVoidOrLid: true,
    h3NoPhantomMidAirCrater: true,
    h4MissionDefaultsKeepNoRespawn: true,
    h5SingularityDirectBotClear: true,
    h6DownedLegSlerpNoAlias: true,
    h7PostFxRttDepthDefer: true,
    h8AudioSameTickDedup: true,
    h9MarkerHiddenDesyncFixed: true,
    h10GoreOrphanedDestructiblePools: true,
  })
})

test('hardens Nova drone splice safety, carved sector indicators, indexed nav min-heap & walkability bounds, wall spatter probes, Fresnel/PostFX HDR NaN guards, single-pass mount/reset, and audio DSP/prewarm', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const T: typeof import('three') = await import(threeUrl)
    const harnessUrl = '/tests/harness.ts'
    const navUrl = '/src/nav.ts'
    const postUrl = '/src/postfx.ts'
    const audioUrl = '/src/audio.ts'
    const dspUrl = '/src/audioDsp.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { TacticalNav }: typeof import('../src/nav') = await import(navUrl)
    const { PostFX }: typeof import('../src/postfx') = await import(postUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)
    const {
      makeRng,
      buildDesertRangeIR,
      synthNovaDetonation,
      synthJetFlyover,
    }: typeof import('../src/audioDsp') = await import(dspUrl)

    const g = await createSandbox()
    const gAny = g as unknown as {
      novaDrones: {
        visual: { inUse: boolean }
        startPos: import('three').Vector3
        targetPos: import('three').Vector3
        pos: import('three').Vector3
        previous: import('three').Vector3
        elapsed: number
        releaseDelay: number
        flightDur: number
        radius: number
        launched: boolean
      }[]
      _stepNovaDrones: unknown[]
      launchNovaDrone: (
        target?: import('three').Vector3,
        delivery?: 'player' | 'orbit',
        radius?: number,
      ) => boolean
      updateNovaDrones: (dt: number) => void
      destruction: {
        applyCarve: (center: import('three').Vector3, radius: number, kind: 'he' | 'nova') => unknown
        ownedMaterials: import('three').Material[]
      }
      sector: {
        root: import('three').Group
        setExfilActive?: (a: boolean) => void
        setVipEvacVisual?: (a: boolean, evacIdx?: number) => void
        setMainframeState?: (s: 'idle' | 'uploading' | 'complete', p: number) => void
        setAlarmVisual?: (a: boolean) => void
        animate?: (t: number, dt: number) => void
        isBaseCratered?: () => boolean
      }
      nav: import('../src/nav').TacticalNav
      airstrike: {
        previewNovaSphereMat: import('three').ShaderMaterial
        shockwaves: { domeMat: import('three').ShaderMaterial }[]
      }
      world: {
        propagateModifiedBodyPositionsToColliders: () => void
      }
      rebuildDecalIndex: () => void
      revive: (b: unknown, defer?: boolean) => void
      executeBaseCratering: (style?: 'jdam' | 'nova') => void
    }

    // H1: updateNovaDrones survives sibling drone vaporization splice mid-iteration (2-drone & 3-drone cases)
    g.settings.grenadeSupply = 'unlimited'
    g.reset()
    let h1NoThrow = true
    let h1TwoClean = false
    let h1ThreeClean = false
    try {
      gAny.launchNovaDrone(new V(0, 0.5, -14), 'player', 4.5)
      gAny.launchNovaDrone(new V(0, 0.5, -4), 'player', 4.5)
      const [dr0, dr1] = gAny.novaDrones
      dr0.pos.set(0, 0.8, -4.2)
      dr0.previous.copy(dr0.pos)
      dr0.launched = true
      dr0.elapsed = 0.05
      dr0.flightDur = 0.85
      dr1.launched = true
      dr1.elapsed = dr1.flightDur
      gAny.updateNovaDrones(1 / 60)
      h1TwoClean =
        gAny.novaDrones.length === 0 &&
        gAny._stepNovaDrones.length === 0 &&
        !dr0.visual.inUse &&
        !dr1.visual.inUse

      // 3-drone case: dr2 vaporizes dr0 while dr1 stays outside blast radius and continues flying
      gAny.launchNovaDrone(new V(0, 0.5, -14), 'player', 4.5)
      gAny.launchNovaDrone(new V(14, 0.5, -8), 'player', 4.5)
      gAny.launchNovaDrone(new V(0, 0.5, -4), 'player', 4.5)
      const [t0, t1, t2] = gAny.novaDrones
      t0.pos.set(0, 0.8, -4.2)
      t0.previous.copy(t0.pos)
      t0.launched = true
      t0.elapsed = 0.05
      t0.flightDur = 0.85
      t1.startPos.set(14, 2, -2)
      t1.pos.set(14, 2, -4)
      t1.previous.copy(t1.pos)
      t1.launched = true
      t1.elapsed = 0.1
      t1.flightDur = 0.85
      t2.launched = true
      t2.elapsed = t2.flightDur
      gAny.updateNovaDrones(1 / 60)
      h1ThreeClean =
        gAny.novaDrones.length === 1 &&
        gAny.novaDrones[0] === t1 &&
        t1.elapsed > 0.1 &&
        !t0.visual.inUse &&
        !t2.visual.inUse &&
        t1.visual.inUse &&
        gAny._stepNovaDrones.length === 0
    } catch {
      h1NoThrow = false
    }
    const h1NovaDroneMidTickSpliceSafe = h1NoThrow && h1TwoClean && h1ThreeClean

    // H2: Sector indicator beams/rings/beacons and bio-pod cores remain live after HE/Nova carve
    g.setMode('mission')
    gAny.destruction.applyCarve(new V(-8, 0.5, 4), 2.8, 'he')
    gAny.sector.setExfilActive?.(true)
    gAny.sector.setVipEvacVisual?.(true, 1)
    gAny.sector.setMainframeState?.('uploading', 0.5)
    gAny.sector.setAlarmVisual?.(true)
    gAny.sector.animate?.(1.23, 1 / 60)
    let c2BeamsActive = 0
    let c2PodCoresLiveAndCarved = 0
    const ownedSet2 = new Set(gAny.destruction.ownedMaterials)
    gAny.sector.root.traverse((obj) => {
      if (!(obj as { isMesh?: boolean }).isMesh) return
      const meshObj = obj as import('three').Mesh
      const mat = meshObj.material as import('three').MeshBasicMaterial & { isMeshBasicMaterial?: boolean }
      const geo = meshObj.geometry as import('three').CylinderGeometry
      if (mat?.isMeshBasicMaterial && geo?.type === 'CylinderGeometry') {
        const h = geo.parameters.height
        if (Math.abs(h - 11) < 0.05) {
          if (meshObj.visible && mat.opacity > 0.1 && meshObj.userData.noCarve === true) c2BeamsActive++
        } else if (Math.abs(h - 2.1) < 0.05 && mat.userData.carveInPlace === true) {
          if (mat.userData.__osoCarveInjected === true && !ownedSet2.has(mat) && mat.color.r > mat.color.g) {
            c2PodCoresLiveAndCarved++
          }
        }
      }
    })
    g.setMode('airstrike')
    gAny.destruction.applyCarve(new V(0, 0.5, 16), 2.8, 'he')
    gAny.sector.setExfilActive?.(true)
    gAny.sector.setVipEvacVisual?.(true, 1)
    gAny.sector.animate?.(1.23, 1 / 60)
    let c3BeamsActive = 0
    let c3HoloProtected = 0
    gAny.sector.root.traverse((obj) => {
      if (!(obj as { isMesh?: boolean }).isMesh) return
      const meshObj = obj as import('three').Mesh
      const geo = meshObj.geometry as import('three').CylinderGeometry
      if (geo?.type === 'CylinderGeometry' && Math.abs(geo.parameters.height - 13) < 0.05) {
        const mat = meshObj.material as import('three').MeshBasicMaterial
        if (meshObj.visible && mat.opacity > 0.1 && meshObj.userData.noCarve === true) c3BeamsActive++
      }
      if (meshObj.geometry?.type === 'OctahedronGeometry' && meshObj.userData.noCarve === true) {
        c3HoloProtected++
      }
    })
    const h2SectorIndicatorsLiveAfterCarve =
      c2BeamsActive === 2 && c2PodCoresLiveAndCarved === 3 && c3BeamsActive === 2 && c3HoloProtected === 1

    // H3: TacticalNav indexed binary min-heap preserves strict pop order under open-node relaxation
    const testNav = new TacticalNav({
      minX: -10,
      maxX: 10,
      minZ: -10,
      maxZ: 10,
      cellSize: 1.0,
      elevationFn: () => 0,
      obstacles: [],
    })
    const navAny = testNav as unknown as {
      cellCount: number
      openHeap: Int32Array
      heapPos: Int32Array
      heapSize: number
      fScore: Float32Array
      pushHeap: (idx: number) => void
      siftUp: (pos: number) => void
      popHeap: () => number
    }
    navAny.heapSize = 0
    navAny.fScore[10] = 50
    navAny.fScore[11] = 20
    navAny.fScore[12] = 40
    navAny.fScore[13] = 35
    navAny.fScore[14] = 30
    navAny.pushHeap(10)
    navAny.pushHeap(11)
    navAny.pushHeap(12)
    navAny.pushHeap(13)
    navAny.pushHeap(14)
    // Relax node 10 from 50 -> 5 (must sift above parent 20) and push node 15 with f=12
    navAny.fScore[10] = 5
    navAny.siftUp(navAny.heapPos[10])
    navAny.fScore[15] = 12
    navAny.pushHeap(15)
    const poppedF: number[] = []
    while (navAny.heapSize > 0) poppedF.push(navAny.fScore[navAny.popHeap()])
    const strictlyOrdered = poppedF.every((v, i) => i === 0 || poppedF[i - 1] <= v)
    // Exercise live A* relaxation with a central hazard wall forcing detour relaxation
    testNav.updateThreatMap(0, 1.5, -8, 0, 1, [{ x: 0, z: 0, radius: 3.5 }], 1)
    const hazardPath = testNav.findPath(new V(0, 0, -7), new V(0, 0, 7), new V(0, 0, 0), [], 2.0)
    const h3NavIndexedMinHeapOrder =
      navAny.openHeap.length === navAny.cellCount &&
      navAny.heapPos.length === navAny.cellCount &&
      poppedF.length === 6 &&
      poppedF[0] === 5 &&
      poppedF[1] === 12 &&
      strictlyOrdered &&
      hazardPath.length >= 1

    // H4: TacticalNav.isWalkable rejects out-of-grid and NaN/Infinity coordinates & keeps perimeter baseBlocked
    const s3Nav = gAny.nav
    const fineNav = new TacticalNav({
      minX: -4,
      maxX: 4,
      minZ: -4,
      maxZ: 4,
      cellSize: 0.5,
      elevationFn: () => 0,
      obstacles: [],
    })
    fineNav.resetDynamicState()
    const fineNavAny = fineNav as unknown as { blocked: Uint8Array; baseBlocked: Uint8Array }
    const h4NavIsWalkableBoundsAndNaN =
      s3Nav.isWalkable(45, 22) === false &&
      s3Nav.isWalkable(-45, 22) === false &&
      s3Nav.isWalkable(0, -45) === false &&
      s3Nav.isWalkable(0, 62) === false &&
      s3Nav.isWalkable(NaN, 0) === false &&
      s3Nav.isWalkable(0, NaN) === false &&
      s3Nav.isWalkable(Infinity, 0) === false &&
      s3Nav.isWalkable(0, 52.5) === true &&
      s3Nav.isWalkable(0, 14) === true &&
      fineNavAny.blocked[0] === 1 &&
      fineNavAny.baseBlocked[0] === 1

    // H5: GoreSystem.addPool satellite wall-probe rays never flip 180deg after iteration 0
    g.setMode('sandbox')
    const goreAny = g.gore as unknown as {
      envProbe: {
        rayVisual?: (
          origin: import('three').Vector3,
          dir: import('three').Vector3,
          maxDist: number,
          includeDestructibles: boolean,
        ) => { point: import('three').Vector3; normal: import('three').Vector3; surface?: string } | null
      }
      microSpatterCount: number
    }
    const wallNorm = new V(0, 0, 1)
    const wallPt = new V(1.6, 1.5, -16.0)
    const origRayVisual = goreAny.envProbe.rayVisual
    const recordedDots: number[] = []
    if (origRayVisual) {
      goreAny.envProbe.rayVisual = (origin, dir, maxDist, inc) => {
        recordedDots.push(dir.dot(wallNorm))
        return origRayVisual(origin, dir, maxDist, inc)
      }
    }
    try {
      g.gore.clear()
      g.gore.addPool(wallPt, 1.15, wallNorm, false, false, { surface: 'concrete', priority: 2 })
    } finally {
      goreAny.envProbe.rayVisual = origRayVisual
    }
    const h5GoreWallSatelliteProbeNoAlias =
      recordedDots.length >= 2 && recordedDots.every((d) => d < -0.99) && goreAny.microSpatterCount >= 2

    // H6: All 4 Fresnel additive HDR dome/sphere shaders clamp ndv to [0.0, 1.0]
    const fxAny = g.fx as unknown as {
      heShockwaves: { domeMat: import('three').ShaderMaterial }[]
      previewNovaSphereMat: import('three').ShaderMaterial
    }
    const fresnelShaders = [
      fxAny.heShockwaves[0].domeMat.fragmentShader,
      fxAny.previewNovaSphereMat.fragmentShader,
      gAny.airstrike.previewNovaSphereMat.fragmentShader,
      gAny.airstrike.shockwaves[0].domeMat.fragmentShader,
    ]
    const h6FresnelShadersClamped = fresnelShaders.every(
      (src) =>
        src.includes('clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0)') &&
        !src.includes('= abs(dot('),
    )

    // H7: PostFX COMPOSITE_FRAG sanitizes NaN/+Inf RGBA16F taps and guards atan(0, 0), compiling & rendering cleanly
    const pCanvas = document.createElement('canvas')
    pCanvas.width = 160
    pCanvas.height = 90
    const pRenderer = new T.WebGLRenderer({ canvas: pCanvas, antialias: false })
    const pfx = new PostFX(pRenderer)
    const pfxAny = pfx as unknown as { compMat: import('three').ShaderMaterial }
    const compFrag = pfxAny.compMat.fragmentShader
    const pScene = new T.Scene()
    const pCam = new T.PerspectiveCamera(60, 160 / 90, 0.1, 50)
    const pViewScene = new T.Scene()
    const pViewCam = new T.PerspectiveCamera(60, 160 / 90, 0.1, 50)
    pfx.resize(160, 90, 1)
    pfx.render(pScene, pCam, pViewScene, pViewCam, {
      bulletTime: 0.4,
      damage: 0.2,
      lowHealth: 0,
      suppression: 0.3,
      shake: 0,
      flash: 0.5,
      lensBlood: 0.65,
      lensBloodSeed: 0.42,
      lensBloodSlide: 0.1,
      time: 1.0,
    })
    const glErr = pRenderer.getContext().getError()
    const h7PostFxSanitizeHdrAndAtanGuard =
      compFrag.includes('vec3 sanitizeHdr(vec3 c)') &&
      compFrag.includes('mix(c, sign(c) * 65504.0, isinf(c))') &&
      compFrag.includes('hdr = sanitizeHdr(hdr);') &&
      compFrag.includes('vec3 nN = sanitizeHdr(') &&
      compFrag.includes('vec3 bloom = sanitizeHdr(') &&
      compFrag.includes('dot(sd, sd) > 1e-12 ? atan(sd.y, sd.x) : 0.0') &&
      glErr === 0
    pfx.dispose()
    pRenderer.dispose()
    pRenderer.forceContextLoss()

    // H8: Single-pass mountSector()/reset() avoids duplicate bot spawn, 3x revive/broadphase syncs & redundant decal rebuilds
    let decalRebuilds = 0
    let broadphaseSyncs = 0
    let reviveCalls = 0
    const origRebuildDecal = gAny.rebuildDecalIndex.bind(g)
    const origPropagate = gAny.world.propagateModifiedBodyPositionsToColliders.bind(gAny.world)
    const origRevive = gAny.revive.bind(g)
    gAny.rebuildDecalIndex = () => {
      decalRebuilds++
      return origRebuildDecal()
    }
    gAny.world.propagateModifiedBodyPositionsToColliders = () => {
      broadphaseSyncs++
      return origPropagate()
    }
    gAny.revive = (b: unknown, defer?: boolean) => {
      reviveCalls++
      return origRevive(b, defer)
    }
    let h8MountResetSinglePassEfficiency = false
    try {
      g.setMode('mission')
      const mBots = g.bots.length
      const mDecal = decalRebuilds
      const mRevives = reviveCalls
      const mSyncs = broadphaseSyncs

      g.setMode('airstrike')
      decalRebuilds = 0
      broadphaseSyncs = 0
      reviveCalls = 0
      g.reset()
      const aBots = g.bots.length
      const aResetDecal = decalRebuilds
      const aResetRevives = reviveCalls
      const aResetSyncs = broadphaseSyncs

      decalRebuilds = 0
      gAny.executeBaseCratering('jdam')
      const crateredDecal = decalRebuilds
      decalRebuilds = 0
      g.reset()
      const restoredDecal = decalRebuilds
      const restoredClean = !gAny.sector.isBaseCratered?.()

      g.setMode('sandbox')
      const sbBots = g.bots.length
      h8MountResetSinglePassEfficiency =
        mBots === 13 &&
        mDecal === 1 &&
        mRevives === mBots &&
        mSyncs <= 3 &&
        aBots === 13 &&
        aResetDecal === 0 &&
        aResetRevives === aBots &&
        aResetSyncs <= 2 &&
        crateredDecal === 1 &&
        restoredDecal === 1 &&
        restoredClean &&
        sbBots === 5
    } finally {
      gAny.rebuildDecalIndex = origRebuildDecal
      gAny.world.propagateModifiedBodyPositionsToColliders = origPropagate
      gAny.revive = origRevive
    }

    // H9: makeRng bit-exact Mulberry32 match & finite deterministic DSP synthesis
    const refMulberry = (seed: number) => {
      let s = seed >>> 0
      return () => {
        s = (s + 0x6d2b79f5) >>> 0
        let t = Math.imul(s ^ (s >>> 15), 1 | s)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
      }
    }
    let rngExact = true
    for (const seed of [0, 1, -1, 0x7fffffff, 0x80000000, 0xffffffff, -123456789, NaN]) {
      const a = makeRng(seed)
      const b = refMulberry(seed)
      for (let i = 0; i < 64; i++) {
        if (!Object.is(a(), b())) {
          rngExact = false
          break
        }
      }
    }
    const offCtx = new OfflineAudioContext(2, 48000, 48000)
    const ir = buildDesertRangeIR(offCtx)
    const nova = synthNovaDetonation(48000, true, 0)
    const jet = synthJetFlyover(48000)
    const checkFinitePeak = (arr: Float32Array) => {
      let peak = 0
      for (let i = 0; i < arr.length; i++) {
        const v = arr[i]
        if (!Number.isFinite(v)) return -1
        const av = Math.abs(v)
        if (av > peak) peak = av
      }
      return peak
    }
    const h9AudioDspBitExact =
      rngExact &&
      checkFinitePeak(ir.getChannelData(0)) > 0.05 &&
      checkFinitePeak(nova[0]) > 0.1 &&
      checkFinitePeak(jet[0]) > 0.05

    // H10: Audio prewarm targeting (no wasted as:jet on novastrike), chronological Nova order, and all 3 JDAM carpet variants
    const audio = new AudioFX()
    audio.volume = 0.8
    audio.start(offCtx)
    const aAny = audio as unknown as {
      offline: boolean
      ctx: { state: string; sampleRate: number; currentTime: number }
      prewarmQueue: { id: string; fn: () => void }[]
      prewarmQueued: Set<string>
      prewarmGrenadeBlast: (k: 'frag' | 'he' | 'nova') => void
      clearPrewarmQueue: () => void
    }
    // Temporarily emulate a running live context solely to inspect enqueuePrewarm ids without spawning timers
    const realCtx = aAny.ctx
    aAny.offline = false
    aAny.ctx = new Proxy(realCtx as unknown as Record<string, unknown>, {
      get(target, prop) {
        if (prop === 'state') return 'running'
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      },
    }) as unknown as typeof aAny.ctx
    const origSetTimeout = window.setTimeout
    window.setTimeout = (() => 1) as unknown as typeof window.setTimeout
    let h10AudioPrewarmTargetingAndOrder = false
    try {
      audio.weaponDraw('novastrike')
      const drawNovaIds = aAny.prewarmQueue.map((q) => q.id)
      const noJetOnNova = !drawNovaIds.includes('single:as:jet')
      const novaDrawOrder =
        drawNovaIds.indexOf('slot:novaDrone:orbit:1:0') !== -1 &&
        drawNovaIds.indexOf('slot:novaDrone:player:1:0') !== -1 &&
        drawNovaIds.indexOf('slot:novaMega:0') !== -1 &&
        drawNovaIds.indexOf('slot:novaDrone:orbit:1:0') < drawNovaIds.indexOf('slot:novaMega:0') &&
        drawNovaIds.indexOf('slot:novaDrone:player:1:0') < drawNovaIds.indexOf('slot:novaMega:0')

      aAny.clearPrewarmQueue()
      aAny.prewarmGrenadeBlast('nova')
      const nadeNovaIds = aAny.prewarmQueue.map((q) => q.id)
      const nadeOrder =
        nadeNovaIds.indexOf('slot:novaDrone:player:0:0') !== -1 &&
        nadeNovaIds.indexOf('slot:novaDrone:orbit:0:0') !== -1 &&
        nadeNovaIds.indexOf('slot:novaExp:0') !== -1 &&
        nadeNovaIds.indexOf('slot:novaDrone:player:0:0') < nadeNovaIds.indexOf('slot:novaExp:0') &&
        nadeNovaIds.indexOf('slot:novaDrone:orbit:0:0') < nadeNovaIds.indexOf('slot:novaExp:0')

      aAny.clearPrewarmQueue()
      audio.airstrikeLock(false)
      const jdamIds = aAny.prewarmQueue.map((q) => q.id)
      const jdamCarpets =
        jdamIds.includes('single:as:jet') &&
        jdamIds.includes('slot:as:carpet:0') &&
        jdamIds.includes('slot:as:carpet:1') &&
        jdamIds.includes('slot:as:carpet:2') &&
        jdamIds.indexOf('slot:as:carpet:2') < jdamIds.indexOf('slot:as:mega:0')

      h10AudioPrewarmTargetingAndOrder = noJetOnNova && novaDrawOrder && nadeOrder && jdamCarpets
    } finally {
      aAny.clearPrewarmQueue()
      window.setTimeout = origSetTimeout
      aAny.offline = true
      aAny.ctx = realCtx
    }

    g.reset()
    return {
      h1NovaDroneMidTickSpliceSafe,
      h2SectorIndicatorsLiveAfterCarve,
      h3NavIndexedMinHeapOrder,
      h4NavIsWalkableBoundsAndNaN,
      h5GoreWallSatelliteProbeNoAlias,
      h6FresnelShadersClamped,
      h7PostFxSanitizeHdrAndAtanGuard,
      h8MountResetSinglePassEfficiency,
      h9AudioDspBitExact,
      h10AudioPrewarmTargetingAndOrder,
    }
  })

  expect(results).toEqual({
    h1NovaDroneMidTickSpliceSafe: true,
    h2SectorIndicatorsLiveAfterCarve: true,
    h3NavIndexedMinHeapOrder: true,
    h4NavIsWalkableBoundsAndNaN: true,
    h5GoreWallSatelliteProbeNoAlias: true,
    h6FresnelShadersClamped: true,
    h7PostFxSanitizeHdrAndAtanGuard: true,
    h8MountResetSinglePassEfficiency: true,
    h9AudioDspBitExact: true,
    h10AudioPrewarmTargetingAndOrder: true,
  })
})

test('hardens floating blood on broken barriers/glass/props & carved voids, decal canvas readbacks, cryo-stump guard, MAX_CARVES commit, muted wind bed & HUD waypoint NaN', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const results = await page.evaluate(async () => {
    const indexHtml = await (await fetch('/')).text()
    const parsedDoc = new DOMParser().parseFromString(indexHtml, 'text/html')
    parsedDoc.querySelectorAll('script').forEach((s) => s.remove())
    document.body.innerHTML = parsedDoc.body.innerHTML

    const threeUrl = '/node_modules/three/build/three.module.js'
    const T: typeof import('three') = await import(threeUrl)
    const harnessUrl = '/tests/harness.ts'
    const hudUrl = '/src/hud.ts'
    const soldierUrl = '/src/soldier.ts'
    const audioUrl = '/src/audio.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { Hud }: typeof import('../src/hud') = await import(hudUrl)
    const { applyCryoFreezeRig }: typeof import('../src/soldier') = await import(soldierUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)

    const g = await createSandbox()
    const hud = new Hud(g, () => {})
    const gAny = g as unknown as {
      probeStaticFloor: (
        x: number,
        y: number,
        z: number,
        maxDist?: number,
      ) => { point: import('three').Vector3; normal: import('three').Vector3 } | null
      probeVisualRay: (
        origin: import('three').Vector3,
        dir: import('three').Vector3,
        maxDist: number,
        includeDynamic?: boolean,
      ) => { point: import('three').Vector3; normal: import('three').Vector3; isVisual?: boolean } | null
      probeStaticRay: (
        origin: import('three').Vector3,
        dir: import('three').Vector3,
        maxDist: number,
      ) => { point: import('three').Vector3; normal: import('three').Vector3 } | null
      destructibles: {
        barriers: {
          collider: { handle: number }
          worldCenter: import('three').Vector3
          yaw: number
          stage: number
          stages: import('three').Group[]
        }[]
        glassPanes: {
          collider: { handle: number }
          worldCenter: import('three').Vector3
          normal: import('three').Vector3
          stage: number
        }[]
        applyBlast: (
          origin: import('three').Vector3,
          radius: number,
          weapon: string,
        ) => {
          kind: string
          colliderHandle: number
          stageChanged: boolean
          stage: number
          worldCenter: import('three').Vector3
          isGlassShatter?: boolean
        }[]
        clearHeightForBarrierStage: (stage: number) => number
      }
      handleBlastDestructibles: (
        dHits: unknown[],
        blastPos: import('three').Vector3,
        thermal: boolean,
      ) => void
      purgeGoreForDestructible: (handle: number, minY?: number) => void
      syncPropStageVisuals: (p: unknown) => void
      props: {
        model: import('three').Group
        body: { translation: () => { x: number; y: number; z: number } }
        destroyed: boolean
        hp: number
        stage: number
        isBarrel: boolean
      }[]
      destruction: {
        applyCarve: (center: import('three').Vector3, radius: number, mode: 'he' | 'nova') => unknown
        isPointCarved: (x: number, y: number, z: number, pad?: number) => boolean
        commitBoxLeaves: (tb: unknown, leaves: unknown) => void
        boxes: { isFloor?: boolean }[]
      }
    }
    const goreAny = g.gore as unknown as {
      pools: {
        mesh: import('three').Mesh
        parent: import('three').Object3D
        mat: import('three').Material
        ownedGeo?: boolean
      }[]
      microSpatters: { pos: import('three').Vector3; age: number; maxAge: number }[]
      microSpatterCount: number
      microSpatterMesh: import('three').InstancedMesh
      thermalStumps: { mesh: import('three').Mesh; mat: import('three').Material }[]
    }

    // H1: probeStaticFloor & probeStaticRay skip destructible barrier proxy cuboids (Stage 0 and Stage 2 rebar) while keeping static elevated decks
    const bar0 = gAny.destructibles.barriers[0]
    const floorOverIntactBarrier = gAny.probeStaticFloor(bar0.worldCenter.x, 1.8, bar0.worldCenter.z, 3.0)
    // Chew barrier to Stage 2/3 so proxy cuboid spans empty rebar air above broken concrete
    for (let k = 0; k < 2; k++) {
      const dh = gAny.destructibles.applyBlast(bar0.worldCenter, 1.0, 'grenade')
      gAny.handleBlastDestructibles(dh, bar0.worldCenter, true)
    }
    const floorOverBrokenBarrier = gAny.probeStaticFloor(bar0.worldCenter.x, 1.8, bar0.worldCenter.z, 3.0)
    const barPerp = new V(Math.sin(bar0.yaw), 0, Math.cos(bar0.yaw))
    const gapOrigin = new V(bar0.worldCenter.x, 0.64, bar0.worldCenter.z).addScaledVector(barPerp, 1.2)
    const gapDir = barPerp.clone().negate()
    const staticThroughBarrierGap = gAny.probeStaticRay(gapOrigin, gapDir, 2.0)
    const visualThroughBarrierGap = gAny.probeVisualRay(gapOrigin, gapDir, 2.0, false)
    const noProxyFallbackHit =
      !staticThroughBarrierGap && (!visualThroughBarrierGap || visualThroughBarrierGap.isVisual !== false)
    g.setMode('mission')
    const floorOnStaticDeck = gAny.probeStaticFloor(0, 4.4, -18, 2.0)
    g.setMode('sandbox')
    const h1FloorProbeSkipsDestructibleBarriers =
      !!floorOverIntactBarrier &&
      floorOverIntactBarrier.point.y < 0.05 &&
      !!floorOverBrokenBarrier &&
      floorOverBrokenBarrier.point.y < 0.05 &&
      noProxyFallbackHit &&
      !!floorOnStaticDeck &&
      floorOnStaticDeck.point.y > 3.5

    // H2: Destructible barrier break, glass shatter, prop destruction & base cratering purge floating pools & world-space micro-spatters
    g.reset()
    g.gore.clear()
    const seg = gAny.destructibles.barriers[0]
    const bNorm = new V(Math.sin(seg.yaw), 0, Math.cos(seg.yaw))
    const bFacePt = seg.worldCenter.clone().setY(0.88).addScaledVector(bNorm, 0.3)
    g.gore.addPool(bFacePt, 0.85, bNorm, false, false, { surface: 'concrete', priority: 2 })
    // Stamp raised world-space micro-spatter on the barrier top + ground micro-spatter right beside it
    g.gore.addMicroSpatter(
      new V(seg.worldCenter.x, 0.88, seg.worldCenter.z),
      new V(0, 1, 0),
      new V(0, -1, 0),
      0.12,
      false,
      'concrete',
    )
    g.gore.addMicroSpatter(
      new V(seg.worldCenter.x, 0.015, seg.worldCenter.z + 0.72),
      new V(0, 1, 0),
      new V(0, -1, 0),
      0.12,
      false,
      'concrete',
    )
    const activeMicros = () =>
      goreAny.microSpatters.slice(0, goreAny.microSpatterCount).filter((m) => m.age < m.maxAge)
    const hadRaisedBefore = activeMicros().some((m) => m.pos.y > 0.5)
    const barrierHits = gAny.destructibles.applyBlast(seg.worldCenter, 1.5, 'he_grenade')
    gAny.handleBlastDestructibles(barrierHits, seg.worldCenter, true)
    const afterBarrierMicros = activeMicros()
    const barrierPurged =
      hadRaisedBefore &&
      goreAny.pools.every((p) => p.parent !== seg.stages[0]) &&
      !afterBarrierMicros.some((m) => m.pos.y > 0.5) &&
      afterBarrierMicros.some((m) => m.pos.y < 0.05)

    // Shattering a glass pane purges its world-space micro-spatters
    g.gore.clear()
    const pane = gAny.destructibles.glassPanes[0]
    g.gore.addMicroSpatter(
      pane.worldCenter.clone(),
      pane.normal.clone(),
      new V(0, 0, 1),
      0.11,
      true,
      'concrete',
    )
    const glassHits = gAny.destructibles.applyBlast(pane.worldCenter, 1.2, 'he_grenade')
    gAny.handleBlastDestructibles(glassHits, pane.worldCenter, true)
    const glassPurged = activeMicros().length === 0

    // Destroying a dynamic crate purges raised micro-spatters on it while preserving floor spatters
    g.gore.clear()
    const crate = gAny.props.find((p) => !p.isBarrel && !p.destroyed)!
    const cp = crate.body.translation()
    g.gore.addMicroSpatter(
      new V(cp.x, cp.y + 0.4, cp.z),
      new V(0, 1, 0),
      new V(0, -1, 0),
      0.12,
      false,
      'metal',
    )
    g.gore.addMicroSpatter(new V(cp.x, 0.015, cp.z), new V(0, 1, 0), new V(0, -1, 0), 0.12, false, 'sand')
    crate.destroyed = true
    crate.hp = 0
    crate.stage = 3
    gAny.syncPropStageVisuals(crate)
    const propMicros = activeMicros()
    const propPurged = !propMicros.some((m) => m.pos.y > 0.2) && propMicros.some((m) => m.pos.y < 0.05)

    // removePoolsInRadius (base cratering) also hides world-space micro-spatters inside crater footprint
    g.gore.clear()
    g.gore.addMicroSpatter(new V(0, 1.2, -10), new V(0, 0, 1), new V(0, 0, 1), 0.12, true, 'concrete')
    g.gore.addMicroSpatter(new V(0, 0.015, 35), new V(0, 1, 0), new V(0, -1, 0), 0.12, false, 'sand')
    g.gore.removePoolsInRadius(0, -10, 15)
    const craterMicros = activeMicros()
    const craterPurged = craterMicros.length === 1 && craterMicros[0].pos.z > 30
    const h2DestructibleBreakPurgesPoolsAndMicroSpatters =
      barrierPurged && glassPurged && propPurged && craterPurged

    // H3: Carved HE/Nova voids reject post-carve visual rays, suppress carved wall pools, and inject GPU discard only on static gore
    g.reset()
    g.gore.clear()
    const holeCenter = new V(1.6, 1.5, -16.0)
    gAny.destruction.applyCarve(holeCenter, 3.2, 'nova')
    const carvedCheck =
      gAny.destruction.isPointCarved(1.6, 1.5, -16.0) === true &&
      gAny.destruction.isPointCarved(8.0, 1.5, -16.0) === false
    const rayThroughHole = gAny.probeVisualRay(new V(1.6, 1.5, -12.0), new V(0, 0, -1), 7.5, false)
    const raySkippedCarvedWall = !rayThroughHole || rayThroughHole.point.z < -18.5
    const poolsBeforeCarvedAdd = goreAny.pools.length
    g.gore.addPool(holeCenter, 1.1, new V(0, 0, 1), false, false, { surface: 'concrete', priority: 2 })
    const noPoolInCarvedVoid = goreAny.pools.length === poolsBeforeCarvedAdd
    // Static pool on intact wall & microSpatterMesh get __osoCarveDiscardInjected; dynamic prop pool does NOT
    g.gore.addPool(new V(7.5, 1.5, -16.0), 0.9, new V(0, 0, 1), false, false, {
      surface: 'concrete',
      priority: 2,
    })
    const staticPoolInjected = goreAny.pools.some(
      (p) => p.parent === g.scene && p.mat.userData.__osoCarveDiscardInjected === true,
    )
    const prop2 = gAny.props.find((p) => !p.destroyed)!
    const p2 = prop2.body.translation()
    g.gore.addPool(new V(p2.x, p2.y, p2.z + 0.61), 0.6, new V(0, 0, 1), false, false, {
      surface: 'metal',
      forceProject: true,
      preferParent: prop2.model,
    })
    const dynamicPoolNotInjected = goreAny.pools.some(
      (p) => p.parent === prop2.model && !p.mat.userData.__osoCarveDiscardInjected,
    )
    const microSpatterInjected =
      (goreAny.microSpatterMesh.material as import('three').Material).userData.__osoCarveDiscardInjected ===
      true
    // Verify blood pool + microSpatter shaders with carve discard compile & render cleanly on WebGL2
    const cCanvas = document.createElement('canvas')
    cCanvas.width = 64
    cCanvas.height = 64
    const cRenderer = new T.WebGLRenderer({ canvas: cCanvas, antialias: false })
    const cCam = new T.PerspectiveCamera(60, 1, 0.1, 40)
    cCam.position.set(7.5, 1.5, -13.0)
    cCam.lookAt(7.5, 1.5, -16.0)
    cRenderer.render(g.scene, cCam)
    const carveGlErr = cRenderer.getContext().getError()
    cRenderer.dispose()
    const h3CarvedVoidBloodClipAndRaySkip =
      carvedCheck &&
      raySkippedCarvedWall &&
      noPoolInCarvedVoid &&
      staticPoolInjected &&
      dynamicPoolNotInjected &&
      microSpatterInjected &&
      carveGlErr === 0

    // H4 (Q1): Procedural fluid decal canvases pass willReadFrequently:true and avoid redundant 512x512 getImageData readbacks
    g.reset()
    g.gore.clear()
    let wrfMissing = 0
    let bigReadbacks = 0
    const origGetCtx = HTMLCanvasElement.prototype.getContext
    const origGetImg = CanvasRenderingContext2D.prototype.getImageData
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      attrs?: CanvasRenderingContext2DSettings,
    ) {
      if (type === '2d' && this.width >= 256 && this.height >= 256 && !attrs?.willReadFrequently) {
        wrfMissing++
      }
      return origGetCtx.call(this, type as '2d', attrs) as never
    } as typeof HTMLCanvasElement.prototype.getContext
    CanvasRenderingContext2D.prototype.getImageData = function (
      this: CanvasRenderingContext2D,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
    ) {
      if (sw === 512 && sh === 512) bigReadbacks++
      return origGetImg.call(this, sx, sy, sw, sh)
    } as typeof CanvasRenderingContext2D.prototype.getImageData
    try {
      // Trigger first uncached blade splatter (1x 512 readback) and first uncached smear (1x 512 readback)
      g.gore.addPool(new V(0, 0.02, 4), 0.9, new V(0, 1, 0), false, false, {
        style: 'blade',
        bladeTangent: new V(1, 0, 0),
        surface: 'concrete',
      })
      g.gore.addPool(new V(2, 0.02, 4), 0.9, new V(0, 1, 0), false, false, {
        style: 'smear',
        dir: new V(1, 0, 0),
        surface: 'concrete',
      })
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetCtx
      CanvasRenderingContext2D.prototype.getImageData = origGetImg
    }
    const h4GoreCanvasWillReadFrequentlyAndNoRedundantReadback = wrfMissing === 0 && bigReadbacks === 2

    // H5 (Q2): GoreSystem.update thermal stump cooling does not overwrite superseded Cryo-Stasis ice material
    g.reset()
    const cryoBot = g.bots[0]
    g.gore.applyThermalStump(cryoBot.model.stumps.armR, 'thermal')
    const hadTrack = goreAny.thermalStumps.length >= 1
    const stumpMesh = goreAny.thermalStumps[0]?.mesh
    applyCryoFreezeRig(cryoBot.model)
    const iceMat = stumpMesh?.material
    g.gore.update(3.5)
    const h5ThermalStumpCryoGuard =
      hadTrack && !!stumpMesh && stumpMesh.material === iceMat && goreAny.thermalStumps.length === 0

    // H6 (Q3): WorldDestructionSystem.applyCarve commits floor Rapier sub-colliders once (not twice) when evicting at MAX_CARVES
    g.reset()
    for (let i = 0; i < 24; i++) {
      gAny.destruction.applyCarve(new V(-14 + (i % 6) * 5, 0.4, -10 + Math.floor(i / 6) * 5), 1.4, 'he')
    }
    let floorCommits = 0
    const origCommit = gAny.destruction.commitBoxLeaves.bind(gAny.destruction)
    gAny.destruction.commitBoxLeaves = (tb: unknown, leaves: unknown) => {
      if ((tb as { isFloor?: boolean }).isFloor) floorCommits++
      return origCommit(tb, leaves)
    }
    try {
      gAny.destruction.applyCarve(new V(0, 0.4, 2), 1.4, 'he')
    } finally {
      gAny.destruction.commitBoxLeaves = origCommit
    }
    const h6ApplyCarveSingleCommitAtCapacity = floorCommits === 1

    // H7 (Q4): Continuous desert-breeze audio bed stops/disconnects when muted or suspended while preserving cached windBuffer
    const offCtx = new OfflineAudioContext(2, 48000, 48000)
    const audio = new AudioFX()
    audio.volume = 0.8
    audio.start(offCtx)
    const aAny = audio as unknown as {
      offline: boolean
      ctx: { state: string }
      windSrc?: unknown
      windGain?: unknown
      windBuffer?: unknown
      ambientDuck?: AudioNode
      initContinuousBeds: (c: BaseAudioContext, dst: AudioNode) => void
    }
    const realCtx = aAny.ctx
    let mockState = 'running'
    aAny.offline = false
    aAny.ctx = new Proxy(realCtx as unknown as Record<string, unknown>, {
      get(target, prop) {
        if (prop === 'state') return mockState
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      },
    }) as unknown as typeof aAny.ctx
    let h7AudioWindBedStopsWhenMutedOrSuspended = false
    try {
      audio.updateContinuous(0.016, {
        active: true,
        time: 1.0,
        bulletTimeBlend: 0,
        saberActive: false,
        saberMotion: 0,
        saberGuard: false,
      })
      const startedWind = !!aAny.windSrc && !!aAny.windGain && !!aAny.windBuffer
      const cachedBuf = aAny.windBuffer
      audio.volume = 0
      audio.updateContinuous(0.2, {
        active: true,
        time: 1.2,
        bulletTimeBlend: 0,
        saberActive: false,
        saberGuard: false,
        saberMotion: 0,
      })
      audio.updateContinuous(0.2, {
        active: true,
        time: 1.4,
        bulletTimeBlend: 0,
        saberActive: false,
        saberGuard: false,
        saberMotion: 0,
      })
      const stoppedOnMute = !aAny.windSrc && !aAny.windGain && aAny.windBuffer === cachedBuf
      audio.volume = 0.8
      audio.updateContinuous(0.016, {
        active: true,
        time: 1.5,
        bulletTimeBlend: 0,
        saberActive: false,
        saberGuard: false,
        saberMotion: 0,
      })
      const restartedOnUnmute = !!aAny.windSrc && !!aAny.windGain && aAny.windBuffer === cachedBuf
      mockState = 'suspended'
      audio.updateContinuous(0.016, {
        active: false,
        time: 1.6,
        bulletTimeBlend: 0,
        saberActive: false,
        saberGuard: false,
        saberMotion: 0,
      })
      const stoppedOnSuspend = !aAny.windSrc && !aAny.windGain
      h7AudioWindBedStopsWhenMutedOrSuspended =
        startedWind && stoppedOnMute && restartedOnUnmute && stoppedOnSuspend
    } finally {
      aAny.offline = true
      aAny.ctx = realCtx
    }

    // H8 (Q5): Hud.projectWaypoint guards post-clamp NaN without breaking ±Infinity edge clamping
    hud.resize(1280, 720)
    g.camera.position.set(0, 1.7, 0)
    g.camera.rotation.set(0, 0, 0)
    g.camera.updateMatrixWorld(true)
    const hudAny = hud as unknown as {
      projectWaypoint: (
        node: HTMLElement,
        distEl: HTMLElement,
        worldPos: import('three').Vector3 | null,
      ) => void
    }
    const wpNode = document.createElement('div')
    const wpDist = document.createElement('span')
    // Exact camera position -> 0/0 = NaN in project()
    hudAny.projectWaypoint(wpNode, wpDist, new V(0, 1.7, 0))
    const trNaN = wpNode.style.transform
    // Point directly to camera right on z_view = 0 plane -> +Infinity X must stay clamped to right edge (1280 - 56 = 1224)
    hudAny.projectWaypoint(wpNode, wpDist, new V(10, 1.7, 0))
    const trInf = wpNode.style.transform
    const h8HudWaypointNaNGuardKeepsInfClamping =
      trNaN.includes('translate3d(') && !trNaN.includes('NaN') && trInf.includes('translate3d(1224px,')

    g.reset()
    return {
      h1FloorProbeSkipsDestructibleBarriers,
      h2DestructibleBreakPurgesPoolsAndMicroSpatters,
      h3CarvedVoidBloodClipAndRaySkip,
      h4GoreCanvasWillReadFrequentlyAndNoRedundantReadback,
      h5ThermalStumpCryoGuard,
      h6ApplyCarveSingleCommitAtCapacity,
      h7AudioWindBedStopsWhenMutedOrSuspended,
      h8HudWaypointNaNGuardKeepsInfClamping,
    }
  })

  expect(results).toEqual({
    h1FloorProbeSkipsDestructibleBarriers: true,
    h2DestructibleBreakPurgesPoolsAndMicroSpatters: true,
    h3CarvedVoidBloodClipAndRaySkip: true,
    h4GoreCanvasWillReadFrequentlyAndNoRedundantReadback: true,
    h5ThermalStumpCryoGuard: true,
    h6ApplyCarveSingleCommitAtCapacity: true,
    h7AudioWindBedStopsWhenMutedOrSuspended: true,
    h8HudWaypointNaNGuardKeepsInfClamping: true,
  })
})

test('Nova Drone strikes vaporize helipad rings and corner lights while keeping surviving indicators live', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const T: typeof import('three') = await import(threeUrl)
    const harnessUrl = '/tests/harness.ts'
    const vaultUrl = '/src/vault.ts'
    const compoundUrl = '/src/compound.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { VAULT_EXFIL_POS, VAULT_ALT_EXFIL_POS }: typeof import('../src/vault') = await import(vaultUrl)
    const { COMPOUND_EXFIL_POS, COMPOUND_ALT_EXFIL_POS }: typeof import('../src/compound') = await import(
      compoundUrl
    )

    const g = await createSandbox()
    const gAny = g as unknown as {
      novaDrones: {
        elapsed: number
        flightDur: number
        launched: boolean
      }[]
      launchNovaDrone: (
        target?: import('three').Vector3,
        delivery?: 'player' | 'orbit',
        radius?: number,
      ) => boolean
      updateNovaDrones: (dt: number) => void
      destruction: {
        ownedMaterials: import('three').Material[]
        update: (dt: number) => void
      }
      sector: {
        root: import('three').Group
        setExfilActive?: (a: boolean) => void
        setVipEvacVisual?: (a: boolean, evacIdx?: number) => void
        animate?: (t: number) => void
      }
    }

    const strikeWithNovaDrone = (target: import('three').Vector3, radius = 4.5) => {
      g.settings.grenadeSupply = 'unlimited'
      const ok = gAny.launchNovaDrone(target, 'orbit', radius)
      const dr = gAny.novaDrones[gAny.novaDrones.length - 1]
      if (!ok || !dr) return false
      dr.launched = true
      dr.elapsed = dr.flightDur + 1
      gAny.updateNovaDrones(1 / 60)
      return gAny.novaDrones.length === 0
    }

    const inspectHelipads = (
      mode: 'airstrike' | 'mission',
      swPos: import('three').Vector3,
      sePos: import('three').Vector3,
    ) => {
      g.setMode(mode)
      g.settings.grenadeSupply = 'unlimited'
      g.reset()
      // Strike the east side of both helipads via Nova Drone (partial vaporization leaving west side intact)
      const swStruck = strikeWithNovaDrone(new V(swPos.x + 2.6, 0.05, swPos.z + 1.4), 4.5)
      const seStruck = strikeWithNovaDrone(new V(sePos.x + 2.6, 0.05, sePos.z + 1.4), 4.5)
      // Cool molten rim glow completely so pixel checks inspect cold crater vs surviving markings
      for (let i = 0; i < 60; i++) gAny.destruction.update(0.1)

      gAny.sector.setExfilActive?.(true)
      gAny.sector.setVipEvacVisual?.(true, 1)
      gAny.sector.animate?.(0.35)

      const ownedSet = new Set(gAny.destruction.ownedMaterials)
      let ringsCarvedInPlaceAndLive = 0
      let cornerLightsCarvedInPlaceAndLive = 0
      const rings: import('three').Mesh[] = []
      const cornerLights: import('three').Mesh[] = []

      gAny.sector.root.traverse((obj) => {
        if (!(obj as { isMesh?: boolean }).isMesh) return
        const meshObj = obj as import('three').Mesh
        const mat = meshObj.material as import('three').MeshBasicMaterial & {
          isMeshBasicMaterial?: boolean
        }
        if (!mat?.isMeshBasicMaterial) return
        const geo = meshObj.geometry as import('three').RingGeometry & {
          parameters?: { innerRadius?: number; outerRadius?: number }
        }
        if (
          geo?.type === 'RingGeometry' &&
          Math.abs((geo.parameters?.innerRadius ?? 0) - 3.15) < 0.05 &&
          Math.abs((geo.parameters?.outerRadius ?? 0) - 3.55) < 0.05
        ) {
          rings.push(meshObj)
          if (
            !meshObj.userData.noCarve &&
            mat.userData.carveInPlace === true &&
            mat.userData.__osoCarveInjected === true &&
            !ownedSet.has(mat) &&
            mat.opacity > 0.25
          ) {
            ringsCarvedInPlaceAndLive++
          }
        } else if (
          Math.abs(meshObj.position.y - 0.27) < 0.01 &&
          Math.abs(meshObj.scale.x - 0.2) < 0.01 &&
          Math.abs(meshObj.scale.y - 0.08) < 0.01 &&
          Math.abs(meshObj.scale.z - 0.2) < 0.01
        ) {
          cornerLights.push(meshObj)
          if (
            !meshObj.userData.noCarve &&
            mat.userData.carveInPlace === true &&
            mat.userData.__osoCarveInjected === true &&
            !ownedSet.has(mat) &&
            Math.max(mat.color.r, mat.color.g, mat.color.b) > 0.3
          ) {
            cornerLightsCarvedInPlaceAndLive++
          }
        }
      })

      return {
        swStruck,
        seStruck,
        ringCount: rings.length,
        ringsCarvedInPlaceAndLive,
        cornerLightCount: cornerLights.length,
        cornerLightsCarvedInPlaceAndLive,
        rings,
        cornerLights,
      }
    }

    const missionCheck = inspectHelipads('mission', COMPOUND_EXFIL_POS, COMPOUND_ALT_EXFIL_POS)
    const vaultCheck = inspectHelipads('airstrike', VAULT_EXFIL_POS, VAULT_ALT_EXFIL_POS)

    // Render the helipad rings and corner lights directly in WebGL2 over a black clear color to verify
    // GPU fragment discard vaporizes pixels inside the Nova sphere while preserving uncarved pixels outside!
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    const renderer = new T.WebGLRenderer({ canvas, antialias: false })
    renderer.setClearColor(0x000000, 1)
    const gl = renderer.getContext()
    const cam = new T.PerspectiveCamera(40, 1, 0.1, 40)
    const pixelBuf = new Uint8Array(64 * 64 * 4)

    const sampleNonBlackRatio = (
      targetMeshes: import('three').Mesh[],
      lookX: number,
      lookY: number,
      lookZ: number,
    ) => {
      const isoScene = new T.Scene()
      const origParents = targetMeshes.map((m) => m.parent)
      const origPos = targetMeshes.map((m) => m.position.clone())
      const origQuat = targetMeshes.map((m) => m.quaternion.clone())
      const origScale = targetMeshes.map((m) => m.scale.clone())
      try {
        for (const m of targetMeshes) {
          m.updateWorldMatrix(true, false)
          const wp = new V()
          const wq = new T.Quaternion()
          const ws = new V()
          m.matrixWorld.decompose(wp, wq, ws)
          isoScene.add(m)
          m.position.copy(wp)
          m.quaternion.copy(wq)
          m.scale.copy(ws)
          m.updateMatrixWorld(true)
        }
        cam.position.set(lookX, lookY + 1.4, lookZ + 0.01)
        cam.lookAt(lookX, lookY, lookZ)
        cam.updateMatrixWorld(true)
        renderer.render(isoScene, cam)
        gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, pixelBuf)
        let litPixels = 0
        for (let i = 0; i < pixelBuf.length; i += 4) {
          if (pixelBuf[i] > 12 || pixelBuf[i + 1] > 12 || pixelBuf[i + 2] > 12) litPixels++
        }
        return litPixels / (64 * 64)
      } finally {
        for (let i = 0; i < targetMeshes.length; i++) {
          const p = origParents[i]
          const m = targetMeshes[i]
          if (p) p.add(m)
          m.position.copy(origPos[i])
          m.quaternion.copy(origQuat[i])
          m.scale.copy(origScale[i])
          m.updateMatrixWorld(true)
        }
      }
    }

    // Inside Nova sphere on east arc of both rings (x + 3.35, z) -> must be 100% vaporized (0 lit pixels)
    // Outside Nova sphere on west arc of both rings (x - 3.35, z) -> must still render visibly (> 0.05)
    const swRingInsideCrater = sampleNonBlackRatio(
      vaultCheck.rings,
      VAULT_EXFIL_POS.x + 3.35,
      0.052,
      VAULT_EXFIL_POS.z,
    )
    const swRingOutsideCrater = sampleNonBlackRatio(
      vaultCheck.rings,
      VAULT_EXFIL_POS.x - 3.35,
      0.052,
      VAULT_EXFIL_POS.z,
    )
    const seRingInsideCrater = sampleNonBlackRatio(
      vaultCheck.rings,
      VAULT_ALT_EXFIL_POS.x + 3.35,
      0.052,
      VAULT_ALT_EXFIL_POS.z,
    )
    const seRingOutsideCrater = sampleNonBlackRatio(
      vaultCheck.rings,
      VAULT_ALT_EXFIL_POS.x - 3.35,
      0.052,
      VAULT_ALT_EXFIL_POS.z,
    )
    // SE corner light cap at (+3.7, 0.27, +3.7) is inside strike at (+2.6, 0.05, +1.4) (dist ~2.56m < 4.5m)
    // NW corner light cap at (-3.7, 0.27, -3.7) is outside strike (dist ~8.1m > 4.5m)
    const swLightInsideCrater = sampleNonBlackRatio(
      vaultCheck.cornerLights,
      VAULT_EXFIL_POS.x + 3.7,
      0.27,
      VAULT_EXFIL_POS.z + 3.7,
    )
    const swLightOutsideCrater = sampleNonBlackRatio(
      vaultCheck.cornerLights,
      VAULT_EXFIL_POS.x - 3.7,
      0.27,
      VAULT_EXFIL_POS.z - 3.7,
    )
    const seLightInsideCrater = sampleNonBlackRatio(
      vaultCheck.cornerLights,
      VAULT_ALT_EXFIL_POS.x + 3.7,
      0.27,
      VAULT_ALT_EXFIL_POS.z + 3.7,
    )
    const seLightOutsideCrater = sampleNonBlackRatio(
      vaultCheck.cornerLights,
      VAULT_ALT_EXFIL_POS.x - 3.7,
      0.27,
      VAULT_ALT_EXFIL_POS.z - 3.7,
    )

    // After reset(), carves clear and previously vaporized ring/light spots render again cleanly
    g.reset()
    gAny.sector.setExfilActive?.(true)
    gAny.sector.setVipEvacVisual?.(true, 1)
    gAny.sector.animate?.(0.35)
    const swRingAfterReset = sampleNonBlackRatio(
      vaultCheck.rings,
      VAULT_EXFIL_POS.x + 3.35,
      0.052,
      VAULT_EXFIL_POS.z,
    )
    const seRingAfterReset = sampleNonBlackRatio(
      vaultCheck.rings,
      VAULT_ALT_EXFIL_POS.x + 3.35,
      0.052,
      VAULT_ALT_EXFIL_POS.z,
    )

    const glErr = gl.getError()
    renderer.dispose()
    g.reset()

    return {
      missionReady:
        missionCheck.swStruck &&
        missionCheck.seStruck &&
        missionCheck.ringCount === 2 &&
        missionCheck.ringsCarvedInPlaceAndLive === 2 &&
        missionCheck.cornerLightCount === 8 &&
        missionCheck.cornerLightsCarvedInPlaceAndLive === 8,
      vaultReady:
        vaultCheck.swStruck &&
        vaultCheck.seStruck &&
        vaultCheck.ringCount === 2 &&
        vaultCheck.ringsCarvedInPlaceAndLive === 2 &&
        vaultCheck.cornerLightCount === 8 &&
        vaultCheck.cornerLightsCarvedInPlaceAndLive === 8,
      swRingVaporized: swRingInsideCrater === 0 && swRingOutsideCrater > 0.05,
      seRingVaporized: seRingInsideCrater === 0 && seRingOutsideCrater > 0.05,
      swLightVaporized: swLightInsideCrater === 0 && swLightOutsideCrater > 0.01,
      seLightVaporized: seLightInsideCrater === 0 && seLightOutsideCrater > 0.01,
      restoredAfterReset: swRingAfterReset > 0.05 && seRingAfterReset > 0.05,
      zeroGlErrors: glErr === 0,
    }
  })

  expect(results).toEqual({
    missionReady: true,
    vaultReady: true,
    swRingVaporized: true,
    seRingVaporized: true,
    swLightVaporized: true,
    seLightVaporized: true,
    restoredAfterReset: true,
    zeroGlErrors: true,
  })
})

test('hardens negative-elevation Nova craters, base-crater & carved world decals, audio volume sync, tactical Nova prewarm, 3P designator collapse & drone sync', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const results = await page.evaluate(async () => {
    const indexHtml = await (await fetch('/')).text()
    const parsedDoc = new DOMParser().parseFromString(indexHtml, 'text/html')
    parsedDoc.querySelectorAll('script').forEach((s) => s.remove())
    document.body.innerHTML = parsedDoc.body.innerHTML

    const threeUrl = '/node_modules/three/build/three.module.js'
    const T: typeof import('three') = await import(threeUrl)
    const harnessUrl = '/tests/harness.ts'
    const hudUrl = '/src/hud.ts'
    const audioUrl = '/src/audio.ts'
    const weaponsUrl = '/src/weapons.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { Hud }: typeof import('../src/hud') = await import(hudUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)
    const { kitForWeapon }: typeof import('../src/weapons') = await import(weaponsUrl)

    const g = await createSandbox()
    const hud = new Hud(g, () => {})
    const gAny = g as unknown as {
      triggerNovaVaporization: (
        center: import('three').Vector3,
        radius: number,
        opts: { mega: boolean; fromAirstrike: boolean; craterBase?: boolean },
      ) => void
      executeBaseCratering: (style?: 'jdam' | 'nova') => void
      launchNovaDrone: (
        explicitTarget?: import('three').Vector3,
        explicitDelivery?: 'player' | 'orbit',
        explicitRadius?: number,
      ) => boolean
      player: {
        setTranslation: (p: { x: number; y: number; z: number }, wake: boolean) => void
      }
      destruction: {
        applyCarve: (center: import('three').Vector3, radius: number, mode: 'he' | 'nova') => unknown
        getCarveUniforms: () => { uCarveCount: { value: number } }
      }
    }
    const fxAny = g.fx as unknown as {
      decalMesh: import('three').InstancedMesh
      decalStates: { hidden: boolean; worldPos: import('three').Vector3; ownerId: number }[]
      decalCount: number
      slabs: { pos: import('three').Vector3; ttl: number }[]
      slabCount: number
    }

    // H1: triggerNovaVaporization handles negative-elevation craters (no inverted Math.max(0, feetY) clamp)
    g.reset()
    g.settings.god = false
    const botCrater = g.bots[0]
    botCrater.body.setTranslation({ x: 0, y: -7.2, z: 0 }, true)
    // Surface Nova 6.98m above bot's head (-6.48) must NOT vaporize it
    gAny.triggerNovaVaporization(new V(0, 0.5, 0), 4.5, { mega: false, fromAirstrike: false })
    const botSparedOutsideDeepCrater = botCrater.anatomy.alive === true
    // Direct hit inside deep crater (-8.2) MUST vaporize it
    gAny.triggerNovaVaporization(new V(0, -8.2, 0), 4.5, { mega: false, fromAirstrike: false })
    const botVaporizedInsideDeepCrater = botCrater.anatomy.alive === false

    // Same exact-sphere check for the player inside a deep crater
    g.health = 100
    g.armor = 100
    gAny.player.setTranslation({ x: 12, y: -7.3, z: 0 }, true)
    g.eye.set(12, -6.55, 0)
    gAny.triggerNovaVaporization(new V(12, 0.5, 0), 4.5, { mega: false, fromAirstrike: false })
    const playerSparedOutsideDeepCrater = g.health === 100 && g.armor === 100
    gAny.triggerNovaVaporization(new V(12, -8.2, 0), 4.5, { mega: false, fromAirstrike: false })
    const playerVaporizedInsideDeepCrater = g.health === 0

    // Standard y >= 0 ground parity check
    g.reset()
    const botSurface = g.bots[0]
    botSurface.body.setTranslation({ x: 4, y: 0.99, z: 0 }, true)
    gAny.triggerNovaVaporization(new V(4, 4.5, 0), 2.0, { mega: false, fromAirstrike: false })
    const surfaceOutsideSpared = botSurface.anatomy.alive === true
    gAny.triggerNovaVaporization(new V(4, 0.5, 0), 2.0, { mega: false, fromAirstrike: false })
    const surfaceInsideVaporized = botSurface.anatomy.alive === false
    const h1NovaVaporizationNegativeElevationCraters =
      botSparedOutsideDeepCrater &&
      botVaporizedInsideDeepCrater &&
      playerSparedOutsideDeepCrater &&
      playerVaporizedInsideDeepCrater &&
      surfaceOutsideSpared &&
      surfaceInsideVaporized

    // H2: executeBaseCratering clears ownerId:0 JDAM blast_crater decals inside crater while preserving permanent perimeter decals & airborne slabs
    g.setMode('airstrike')
    g.fx.clear()
    g.fx.addSurfaceDecal(new V(0, 0.03, -10), new V(0, 1, 0), {
      tile: 'blast_crater',
      scaleX: 12.5,
      scaleY: 12.5,
    })
    g.fx.addSurfaceDecal(new V(10, 0.03, -18), new V(0, 1, 0), {
      tile: 'blast_crater',
      scaleX: 5.4,
      scaleY: 5.4,
    })
    // Permanent south cover wall (dist = 27.81m > 27m) and SW exfil pad corner (dist = 32.68m > 27m)
    g.fx.addSurfaceDecal(new V(5.8, 0.6, 17.2), new V(0, 0, 1), {
      tile: 'concrete_small',
      scaleX: 0.4,
      scaleY: 0.4,
    })
    g.fx.addSurfaceDecal(new V(-16.0, 0.03, 18.5), new V(0, 1, 0), {
      tile: 'blast_crater',
      scaleX: 2.0,
      scaleY: 2.0,
    })
    // Spawn airborne concrete slabs inside the crater right before cratering swap
    g.fx.spawnSlabs(new V(0, 1.5, -10), new V(0, 1, 0), [0x6e685f], 6)
    const activeSlabsBefore = fxAny.slabs
      .slice(0, fxAny.slabCount)
      .filter((s) => s.ttl > 0 && Math.hypot(s.pos.x, s.pos.z + 10) < 25).length
    gAny.executeBaseCratering('jdam')
    const craterDecal0Hidden = fxAny.decalStates[0].hidden === true
    const craterDecal1Hidden = fxAny.decalStates[1].hidden === true
    const southCoverDecalPreserved = fxAny.decalStates[2].hidden === false
    const exfilPadDecalPreserved = fxAny.decalStates[3].hidden === false
    const activeSlabsAfter = fxAny.slabs
      .slice(0, fxAny.slabCount)
      .filter((s) => s.ttl > 0 && Math.hypot(s.pos.x, s.pos.z + 10) < 25).length
    const h2ExecuteBaseCrateringPurgesOwnerZeroDecalsKeepsPerimeterAndSlabs =
      craterDecal0Hidden &&
      craterDecal1Hidden &&
      southCoverDecalPreserved &&
      exfilPadDecalPreserved &&
      activeSlabsBefore > 0 &&
      activeSlabsAfter === activeSlabsBefore

    // H3: Effects.decalMesh is wired to injectCarveDiscardOnly and compiles cleanly on WebGL2
    g.setMode('sandbox')
    g.reset()
    const decalMat = fxAny.decalMesh.material as import('three').Material
    const decalCarveTagged = decalMat.userData.__osoCarveDiscardInjected === true
    const decalCacheKeyChained = decalMat.customProgramCacheKey().includes('#carve-discard-v2--0.0050')
    gAny.destruction.applyCarve(new V(1.6, 1.5, -16.0), 3.2, 'nova')
    const carveCountActive = gAny.destruction.getCarveUniforms().uCarveCount.value >= 1
    g.fx.addSurfaceDecal(new V(4.8, 1.5, -16.0), new V(0, 0, 1), {
      tile: 'concrete_small',
      scaleX: 0.6,
      scaleY: 0.6,
    })
    const cCanvas = document.createElement('canvas')
    cCanvas.width = 64
    cCanvas.height = 64
    const cRenderer = new T.WebGLRenderer({ canvas: cCanvas, antialias: false })
    const cCam = new T.PerspectiveCamera(60, 1, 0.1, 40)
    cCam.position.set(4.8, 1.5, -13.0)
    cCam.lookAt(4.8, 1.5, -16.0)
    cRenderer.render(g.scene, cCam)
    const decalGlErr = cRenderer.getContext().getError()
    cRenderer.dispose()
    g.reset()
    const carveCountClearedOnReset = gAny.destruction.getCarveUniforms().uCarveCount.value === 0
    const h3EffectsDecalMeshCarveDiscardWiredAndCompiles =
      decalCarveTagged &&
      decalCacheKeyChained &&
      carveCountActive &&
      decalGlErr === 0 &&
      carveCountClearedOnReset

    // H4: AudioFX.volume syncs immediately from Pause-menu #volume slider and #defaults without waiting for g.tick()
    g.settings.volume = 0.65
    g.fx.audio.volume = 0.65
    const volInput = document.getElementById('volume') as HTMLInputElement
    volInput.value = '0'
    volInput.dispatchEvent(new Event('input'))
    const mutedImmediatelyOnSlider = g.settings.volume === 0 && g.fx.audio.volume === 0
    const defaultsBtn = document.getElementById('defaults') as HTMLButtonElement
    defaultsBtn.click()
    const restoredImmediatelyOnDefaults = g.settings.volume > 0 && g.fx.audio.volume === g.settings.volume
    const h4AudioVolumeSyncImmediateOnSliderAndDefaults =
      mutedImmediatelyOnSlider && restoredImmediatelyOnDefaults

    // H5: Tactical orbital Nova drone launch calls airstrikeLock(true, false) and prewarms tactical (not Mega) buffers
    const offCtx = new OfflineAudioContext(2, 48000, 48000)
    const audio = new AudioFX()
    audio.volume = 0.8
    audio.start(offCtx)
    const aAny = audio as unknown as {
      offline: boolean
      ctx: { state: string; sampleRate: number; currentTime: number }
      prewarmQueue: { id: string; fn: () => void }[]
      clearPrewarmQueue: () => void
    }
    const realCtx = aAny.ctx
    aAny.offline = false
    aAny.ctx = new Proxy(realCtx as unknown as Record<string, unknown>, {
      get(target, prop) {
        if (prop === 'state') return 'running'
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      },
    }) as unknown as typeof aAny.ctx
    const origSetTimeout = window.setTimeout
    window.setTimeout = (() => 1) as unknown as typeof window.setTimeout
    let tacticalQueueClean = false
    let megaQueuePreserved = false
    try {
      aAny.clearPrewarmQueue()
      audio.airstrikeLock(true, false)
      const tacIds = aAny.prewarmQueue.map((q) => q.id)
      tacticalQueueClean =
        tacIds.includes('slot:novaDrone:orbit:0:0') &&
        tacIds.includes('slot:novaExp:0') &&
        tacIds.indexOf('slot:novaDrone:orbit:0:0') < tacIds.indexOf('slot:novaExp:0') &&
        !tacIds.includes('slot:novaDrone:orbit:1:0') &&
        !tacIds.includes('slot:novaDrone:player:1:0') &&
        !tacIds.includes('slot:novaMega:0')

      aAny.clearPrewarmQueue()
      audio.airstrikeLock(true)
      const megaIds = aAny.prewarmQueue.map((q) => q.id)
      megaQueuePreserved =
        megaIds.includes('slot:novaDrone:orbit:1:0') &&
        megaIds.includes('slot:novaDrone:player:1:0') &&
        megaIds.includes('slot:novaMega:0')
    } finally {
      aAny.clearPrewarmQueue()
      window.setTimeout = origSetTimeout
      aAny.offline = true
      aAny.ctx = realCtx
    }
    // Verify Sandbox.launchNovaDrone('orbit') passes mega = false to airstrikeLock
    const lockArgs: unknown[][] = []
    const origLock = g.fx.audio.airstrikeLock.bind(g.fx.audio)
    g.fx.audio.airstrikeLock = ((...args: [boolean?, boolean?]) => {
      lockArgs.push(args)
      return origLock(...args)
    }) as typeof g.fx.audio.airstrikeLock
    try {
      g.reset()
      gAny.launchNovaDrone(new V(0, 0, -14), 'orbit')
    } finally {
      g.fx.audio.airstrikeLock = origLock
    }
    const sandboxPassesTacticalFlag =
      lockArgs.length === 1 && lockArgs[0][0] === true && lockArgs[0][1] === false
    const h5TacticalNovaDroneLockPrewarmsTacticalNotMega =
      tacticalQueueClean && megaQueuePreserved && sandboxPassesTacticalFlag

    // H6: Unified 1P/wall-collapsed-3P predicate across #designatorHud and #reticle (no blackout, no boundary overlap)
    g.reset()
    g.select(kitForWeapon('novastrike'))
    g.aiming = true
    g.held = undefined
    g.eye.set(0, 1.7, 0)
    const desEl = document.getElementById('designatorHud')!
    const retEl = document.getElementById('reticle')!

    g.settings.third = false
    g.camera.position.set(0, 1.7, 0)
    hud.update()
    const case1p = !desEl.hidden && retEl.hidden

    g.settings.third = true
    g.camera.position.set(0, 1.7, 1.5)
    hud.update()
    const caseNormal3p = desEl.hidden && !retEl.hidden

    g.camera.position.set(0, 1.7, 0.73)
    hud.update()
    const caseExactBoundary = !desEl.hidden && retEl.hidden

    g.camera.position.set(0, 1.7, 0.4)
    hud.update()
    const caseWallCollapsed3p = !desEl.hidden && retEl.hidden
    const h6DesignatorHudAndReticleUnifiedWallCollapse =
      case1p && caseNormal3p && caseExactBoundary && caseWallCollapsed3p

    // H7: Sandbox.sync(alpha) interpolates launched Nova drones smoothly and skips unlaunched orbital drones
    g.reset()
    gAny.launchNovaDrone(new V(0, 0.5, -24), 'player')
    g.tick()
    const launchedDrone = g.novaDrones[0]
    const movedEnough = launchedDrone.pos.distanceTo(launchedDrone.previous) > 0.2
    const expectedMid = launchedDrone.pos.clone().lerp(launchedDrone.previous, 0.5)
    g.sync(0.5)
    const midMatches = launchedDrone.visual.root.position.distanceTo(expectedMid) < 1e-4
    const midDiffersFromPos = launchedDrone.visual.root.position.distanceTo(launchedDrone.pos) > 0.05
    g.sync(1)
    const fullMatches = launchedDrone.visual.root.position.distanceTo(launchedDrone.pos) < 1e-6

    g.reset()
    gAny.launchNovaDrone(new V(0, 0.5, -24), 'orbit')
    const orbitDrone = g.novaDrones[0]
    const origVisPos = orbitDrone.visual.root.position.clone()
    orbitDrone.previous.set(99, 99, 99)
    g.sync(0.5)
    const unlaunchedUntouched =
      !orbitDrone.launched && orbitDrone.visual.root.position.distanceTo(origVisPos) < 1e-6
    const h7NovaDroneSyncInterpolation =
      movedEnough && midMatches && midDiffersFromPos && fullMatches && unlaunchedUntouched

    g.reset()
    return {
      h1NovaVaporizationNegativeElevationCraters,
      h2ExecuteBaseCrateringPurgesOwnerZeroDecalsKeepsPerimeterAndSlabs,
      h3EffectsDecalMeshCarveDiscardWiredAndCompiles,
      h4AudioVolumeSyncImmediateOnSliderAndDefaults,
      h5TacticalNovaDroneLockPrewarmsTacticalNotMega,
      h6DesignatorHudAndReticleUnifiedWallCollapse,
      h7NovaDroneSyncInterpolation,
    }
  })

  expect(results).toEqual({
    h1NovaVaporizationNegativeElevationCraters: true,
    h2ExecuteBaseCrateringPurgesOwnerZeroDecalsKeepsPerimeterAndSlabs: true,
    h3EffectsDecalMeshCarveDiscardWiredAndCompiles: true,
    h4AudioVolumeSyncImmediateOnSliderAndDefaults: true,
    h5TacticalNovaDroneLockPrewarmsTacticalNotMega: true,
    h6DesignatorHudAndReticleUnifiedWallCollapse: true,
    h7NovaDroneSyncInterpolation: true,
  })
})

test('hardens PostFX sun projection, sector/squad retention, ragdoll/rayObb/locomotion NaN guards, ledge/crater gore, Nova nav sync, glass edges & rocket/grenade matrices', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const T: typeof import('three') = await import(threeUrl)
    const harnessUrl = '/tests/harness.ts'
    const postfxUrl = '/src/postfx.ts'
    const shadersUrl = '/src/shaders.ts'
    const anatomyUrl = '/src/anatomy.ts'
    const locomotionUrl = '/src/locomotion.ts'
    const goreUrl = '/src/gore.ts'
    const weaponsUrl = '/src/weapons.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { PostFX }: typeof import('../src/postfx') = await import(postfxUrl)
    const { SUN_DIRECTION }: typeof import('../src/shaders') = await import(shadersUrl)
    const { createAnatomy, raycastAnatomy }: typeof import('../src/anatomy') = await import(anatomyUrl)
    const { createLocomotion, updateLocomotion }: typeof import('../src/locomotion') = await import(
      locomotionUrl
    )
    const { GoreSystem }: typeof import('../src/gore') = await import(goreUrl)
    const { kitForWeapon }: typeof import('../src/weapons') = await import(weaponsUrl)

    const g = await createSandbox()
    const gAny = g as unknown as {
      staticAnimatedMeshes: { mesh: import('three').Mesh; box: import('three').Box3 }[]
      decalStaticCands: import('three').Mesh[]
      decalQueryOverlays: unknown[]
      _squadViews: unknown[]
      _squadViewPool: unknown[]
      _rkEnvHitToi: number
      probeVisualRay: (
        origin: import('three').Vector3,
        dir: import('three').Vector3,
        maxDist: number,
        includeProps?: boolean,
      ) => unknown
      triggerNovaVaporization: (
        center: import('three').Vector3,
        radius: number,
        opts: { mega: boolean; fromAirstrike: boolean; craterBase?: boolean },
      ) => void
      computeRocketLaunch: (
        b: (typeof g.bots)[number],
        targetPos: import('three').Vector3,
        outOrigin: import('three').Vector3,
        outAim: import('three').Vector3,
        outDir: import('three').Vector3,
        assumeStanding?: boolean,
      ) => number
      isRocketShotSafe: (
        b: (typeof g.bots)[number],
        origin: import('three').Vector3,
        aimAt: import('three').Vector3,
        dir: import('three').Vector3,
        targetDist: number,
      ) => boolean
      rayEnvironmentHit: (
        origin: import('three').Vector3,
        dir: import('three').Vector3,
        maxDist: number,
      ) => { timeOfImpact: number } | null
      spawnRocket: (
        b: (typeof g.bots)[number],
        targetPos: import('three').Vector3,
        preOrigin?: import('three').Vector3,
        preAim?: import('three').Vector3,
        preDir?: import('three').Vector3,
      ) => void
      planSafeGrenadeThrow: (
        b: (typeof g.bots)[number],
        targetPos: import('three').Vector3,
        outOrigin: import('three').Vector3,
        outVel: import('three').Vector3,
        outLanding: import('three').Vector3,
      ) => boolean
      spawnGrenade: (b: (typeof g.bots)[number], targetPos: import('three').Vector3) => void
      rockets: { pos: import('three').Vector3; dir: import('three').Vector3 }[]
      clearRockets: () => void
      clearGrenades: () => void
    }

    // H1: PostFX sun screen-space projection guards z_view = 0 NaN singularity & WORLD_ENHANCE_FRAG compiles/renders non-black
    let h1PostFxSunProjectionSafe = false
    const pCanvas = document.createElement('canvas')
    pCanvas.width = 32
    pCanvas.height = 32
    const pRenderer = new T.WebGLRenderer({ canvas: pCanvas, antialias: false, preserveDrawingBuffer: true })
    pRenderer.setSize(32, 32, false)
    const pfx = new PostFX(pRenderer)
    try {
      const pfxAny = pfx as unknown as {
        useDepthFx: boolean
        worldEnhanceMat: import('three').ShaderMaterial
      }
      pfxAny.useDepthFx = true
      pfx.resize(32, 32, 1, true)
      const gl = pRenderer.getContext()
      while (gl.getError() !== 0) {}
      const wScene = new T.Scene()
      // Clone g.camera so it shares the exact Vite Three.js PerspectiveCamera prototype used by PostFX
      const wCam = g.camera.clone()
      wCam.fov = 60
      wCam.aspect = 1
      wCam.near = 0.1
      wCam.far = 120
      wCam.updateProjectionMatrix()
      const box = new T.Mesh(new T.BoxGeometry(6, 6, 6), new T.MeshBasicMaterial({ color: 0xe8b070 }))
      // Pick exact orientation perpendicular to SUN_DIRECTION in the vertical sun plane (x_view = 0, z_view = 0 -> 0/0 NaN previously)
      const sunHoriz = new V(SUN_DIRECTION.x, 0, SUN_DIRECTION.z).normalize()
      const perpFwd = new V(
        sunHoriz.x * SUN_DIRECTION.y,
        -Math.hypot(SUN_DIRECTION.x, SUN_DIRECTION.z),
        sunHoriz.z * SUN_DIRECTION.y,
      ).normalize()
      wCam.position.set(0, 10, 0)
      wCam.lookAt(wCam.position.clone().add(perpFwd))
      wCam.updateMatrixWorld(true)
      box.position.copy(wCam.position).addScaledVector(perpFwd, 8)
      wScene.add(box)

      pfx.render(wScene, wCam, null, null, {
        time: 1.0,
        bulletTime: 0,
        damage: 0,
        lowHealth: 0,
        suppression: 0,
        shake: 0,
        flash: 0,
        outdoor: 1,
      })
      const wu = pfxAny.worldEnhanceMat.uniforms
      const perpUniformsFinite =
        Number.isFinite(wu.uSunScreen.value.x) &&
        Number.isFinite(wu.uSunScreen.value.y) &&
        wu.uSunVisible.value === 0
      const px = new Uint8Array(4)
      gl.readPixels(16, 16, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      const perpPixelNonBlack = px[0] > 20 || px[1] > 20 || px[2] > 20
      const zeroGlErr = gl.getError() === 0

      // Looking directly toward SUN_DIRECTION preserves sunVis > 0.99 & finite screen UV near center
      wCam.lookAt(wCam.position.clone().add(SUN_DIRECTION))
      wCam.updateMatrixWorld(true)
      pfx.render(wScene, wCam, null, null, {
        time: 1.1,
        bulletTime: 0,
        damage: 0,
        lowHealth: 0,
        suppression: 0,
        shake: 0,
        flash: 0,
        outdoor: 1,
      })
      const towardSunOk =
        wu.uSunVisible.value > 0.99 &&
        Math.abs(wu.uSunScreen.value.x - 0.5) < 0.05 &&
        Math.abs(wu.uSunScreen.value.y - 0.5) < 0.05
      box.geometry.dispose()
      ;(box.material as import('three').Material).dispose()
      h1PostFxSunProjectionSafe = perpUniformsFinite && perpPixelNonBlack && zeroGlErr && towardSunOk
    } finally {
      pfx.dispose()
      pRenderer.dispose()
    }

    // H2: No disposed Vault scene-graph leak in decalStaticCands / decalQueryOverlays or dead BotAI retention in _squadViewPool
    g.setMode('airstrike')
    const hadVaultAnim = gAny.staticAnimatedMeshes.length > 0
    if (hadVaultAnim) {
      const boxCenter = gAny.staticAnimatedMeshes[0].box.getCenter(new V())
      const rayOrigin = boxCenter.clone().add(new V(0, 0, 5))
      const rayDir = boxCenter.clone().sub(rayOrigin).normalize()
      gAny.probeVisualRay(rayOrigin, rayDir, 15, false)
    }
    const clearedAfterProbe = gAny.decalStaticCands.length === 0
    g.tick()
    const vaultPoolCount = gAny._squadViewPool.length
    g.setMode('sandbox')
    const clearedAfterSectorSwap =
      gAny.decalStaticCands.length === 0 &&
      gAny.decalQueryOverlays.length === 0 &&
      gAny._squadViewPool.length === 0 &&
      gAny._squadViews.length === 0
    g.tick()
    const rangePoolBounded = gAny._squadViewPool.length <= g.bots.length && vaultPoolCount > g.bots.length
    g.rebuildSquad('heavy')
    const clearedAfterRebuild = gAny._squadViewPool.length === 0 && gAny._squadViews.length === 0
    g.tick()
    g.reset()
    const clearedAfterReset = gAny._squadViewPool.length === 0 && gAny._squadViews.length === 0
    const h2NoDisposedSectorOrSquadPoolRetention =
      hadVaultAnim &&
      clearedAfterProbe &&
      clearedAfterSectorSwap &&
      rangePoolBounded &&
      clearedAfterRebuild &&
      clearedAfterReset

    // H3: Ragdoll.detectImpacts rejects NaN/Infinity velocity, position & worldDt without burning thud cooldowns
    g.reset()
    g.settings.hostile = false
    for (let i = 1; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(18 - i * 2, 0.99, -18), true)
    g.player.setTranslation(new V(0, 0.93, 10), true)
    g.bots[0].body.setTranslation(new V(0, 0.99, 4), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.tick()
    g.look()
    g.bots[0].model.root.updateMatrixWorld(true)
    const targetHead = g.bots[0].model.head.getWorldPosition(new V())
    const dirToHead = targetHead.clone().sub(g.eye).normalize()
    g.yaw = Math.atan2(-dirToHead.x, -dirToHead.z)
    g.pitch = Math.asin(Math.max(-1, Math.min(1, dirToHead.y)))
    g.look()
    g.select(kitForWeapon('k50'))
    g.attack = g.switchTime = g.reload = 0
    g.key('Fire')
    g.tick()
    g.release()
    g.tick()
    const rag = g.bots[0].ragdoll!
    const ragAny = rag as unknown as {
      coreThudCd: number
      headThudCd: number
      limbThudCd: number
      externalImpulseGuard: number
    }
    ragAny.coreThudCd = 0
    ragAny.headThudCd = 0
    ragAny.limbThudCd = 0
    ragAny.externalImpulseGuard = 0
    const chestBone = rag.bones.get('chest')!
    const pelvisBone = rag.bones.get('pelvis')!
    rag.capturePrevious(true)
    const savedChestPos = chestBone.body.translation()
    const savedPelvisPos = pelvisBone.body.translation()
    chestBone.body.setLinvel({ x: Number.POSITIVE_INFINITY, y: 0, z: 0 }, true)
    pelvisBone.body.setTranslation({ x: Number.NaN, y: 1, z: 0 }, true)
    const badEvents: unknown[] = []
    const badCoreSpeed = rag.detectImpacts(1 / 60, -20, badEvents as never)
    const nanDtSpeed = rag.detectImpacts(Number.NaN, -20, badEvents as never)
    const noPoisonEvents =
      badCoreSpeed === 0 &&
      nanDtSpeed === 0 &&
      badEvents.length === 0 &&
      ragAny.coreThudCd === 0 &&
      ragAny.headThudCd === 0 &&
      ragAny.limbThudCd === 0
    // Restore finite state & confirm valid deceleration impact still fires cleanly
    chestBone.body.setTranslation(savedChestPos, true)
    pelvisBone.body.setTranslation(savedPelvisPos, true)
    chestBone.body.setLinvel({ x: 0, y: -8, z: 0 }, true)
    rag.capturePrevious(true)
    chestBone.body.setLinvel({ x: 0, y: 0, z: 0 }, true)
    const goodEvents: { speed: number }[] = []
    const goodSpeed = rag.detectImpacts(1 / 60, -20, goodEvents as never)
    const validImpactStillFires =
      goodSpeed > 4 && goodEvents.length > 0 && Number.isFinite(goodEvents[0].speed)
    const h3RagdollDetectImpactsRejectsNonFinite = noPoisonEvents && validImpactStillFires

    // H4: rayObb rejects singular/NaN bone matrices & negative/NaN maxDist while preserving valid maxDist = Infinity
    g.reset()
    g.settings.hostile = false
    const liveBot = g.bots[0]
    liveBot.body.setTranslation(new V(0, 0.99, 0), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.tick()
    liveBot.model.root.updateMatrixWorld(true)
    const headWorld = liveBot.model.head.getWorldPosition(new V())
    const rayOrig = headWorld.clone().add(new V(0, 0, 5))
    const rayDir = headWorld.clone().sub(rayOrig).normalize()
    const finiteHit = raycastAnatomy(rayOrig, rayDir, 20, liveBot.model, liveBot.anatomy, 0.1, 0.04, false)
    const infMaxHit = raycastAnatomy(
      rayOrig,
      rayDir,
      Number.POSITIVE_INFINITY,
      liveBot.model,
      liveBot.anatomy,
      0.1,
      0.04,
      false,
    )
    const infMatchesFinite =
      !!finiteHit &&
      !!infMaxHit &&
      finiteHit.zone === 'head' &&
      infMaxHit.zone === 'head' &&
      Math.abs(finiteHit.distance - infMaxHit.distance) < 1e-6
    const nanDistMiss =
      raycastAnatomy(rayOrig, rayDir, Number.NaN, liveBot.model, liveBot.anatomy, 0.1, 0.04, false) === null
    const negDistMiss =
      raycastAnatomy(rayOrig, rayDir, -1, liveBot.model, liveBot.anatomy, 0.1, 0.04, false) === null
    const savedHeadMat = liveBot.model.head.matrixWorld.clone()
    const awayDir = new V(0, 0, 1)
    liveBot.model.head.matrixWorld.elements.fill(0)
    const singularMiss =
      raycastAnatomy(rayOrig, awayDir, 20, liveBot.model, liveBot.anatomy, 0.1, 0.04, false, true) === null
    liveBot.model.head.matrixWorld.copy(savedHeadMat)
    liveBot.model.head.matrixWorld.elements[12] = Number.NaN
    const nanMatrixMiss =
      raycastAnatomy(rayOrig, awayDir, 20, liveBot.model, liveBot.anatomy, 0.1, 0.04, false, true) === null
    liveBot.model.head.matrixWorld.copy(savedHeadMat)
    const h4RayObbRejectsSingularAndNonFiniteAllowsInfinity =
      infMatchesFinite && nanDistMiss && negDistMiss && singularMiss && nanMatrixMiss

    // H5: updateLocomotion recovers cleanly from NaN inputs and self-latching poisoned state
    const loc = createLocomotion(0.25)
    const anat = createAnatomy()
    const makeInp = (overrides: Record<string, unknown> = {}) => ({
      dt: 1 / 60,
      worldTime: 1,
      pos: new V(2, 0.99, 2),
      desiredVelX: 2.5,
      desiredVelZ: -1.5,
      lookTarget: new V(2, 1.5, -8),
      hostile: true,
      sprinting: false,
      wantCrouch: 0,
      wantPeekLean: 0,
      reloading: false,
      reloadProgress: 0,
      grenadeWindup: -1,
      grenadeFollow: -1,
      suppressed: 0,
      flinchDuck: 0,
      shootKick: 0,
      role: 'rifleman' as const,
      phase: 0.25,
      anatomy: anat,
      ...overrides,
    })
    updateLocomotion(loc, makeInp())
    updateLocomotion(loc, makeInp({ dt: Number.NaN }))
    updateLocomotion(loc, makeInp({ pos: new V(Number.NaN, 1, 0) }))
    const finiteAfterBadInputs = Number.isFinite(loc.velX + loc.velZ + loc.speed + loc.aimYaw + loc.legYaw)
    // Manually poison self-latching fields (simulating pre-recovery solver NaN)
    loc.velX = Number.NaN
    loc.velZ = Number.NaN
    loc.aimYaw = Number.NaN
    loc.legYaw = Number.NaN
    loc.aimPitch = Number.NaN
    loc.lastPosX = Number.NaN
    loc.crouch = Number.NaN
    loc.leanFwd = Number.NaN
    loc.stridePhase = Number.NaN
    loc.headYawOffset = Number.NaN
    updateLocomotion(
      loc,
      makeInp({
        desiredVelX: Number.NaN,
        lookTarget: new V(2, Number.NaN, -8),
        wantCrouch: Number.NaN,
      }),
    )
    updateLocomotion(loc, makeInp())
    const allLocFinite = Number.isFinite(
      loc.velX +
        loc.velZ +
        loc.speed +
        loc.legYaw +
        loc.aimYaw +
        loc.aimPitch +
        loc.headYawOffset +
        loc.leanFwd +
        loc.leanSide +
        loc.crouch +
        loc.stridePhase +
        loc.lastPosX +
        loc.lastPosZ +
        loc.peekLean +
        loc.suppressDuck +
        loc.scanAngle,
    )
    const h5LocomotionRecoversFromPoisonedNanState = finiteAfterBadInputs && allLocFinite && loc.speed > 0.05

    // H6: Gore drops, gibs & severed limbs fall off elevated 3.6m ledges into deep -8.2m craters (and expire in open void)
    const testScene = new T.Scene()
    const testGore = new GoreSystem(testScene)
    testGore.setEnvironmentProbe({
      findFloor: (x, y, z, maxDist = 16) => {
        if (x > 5) return null // open void
        const floorY = x < 0 ? 3.6 : -8.2
        if (y >= floorY && y - floorY <= maxDist) {
          return { point: new V(x, floorY, z), normal: new V(0, 1, 0), surface: 'concrete' as const }
        }
        return null
      },
      rayStatic: () => null,
      surfaceAt: () => 'concrete' as const,
    })
    const tgAny = testGore as unknown as {
      spawnDrop: (
        pos: import('three').Vector3,
        vel: import('three').Vector3,
        color: number,
        ttl: number,
        size: number,
        clot?: boolean,
        electric?: boolean,
        canSpatter?: boolean,
      ) => void
      spawnGib: (
        pos: import('three').Vector3,
        vel: import('three').Vector3,
        color: number,
        scale: number,
        isMeat: boolean,
      ) => void
      pieces: { root: import('three').Group; vel: import('three').Vector3; bounces: number; floorY: number }[]
      gibs: { pos: import('three').Vector3; bounces: number; floorY: number }[]
      gibCount: number
      dropCount: number
      microSpatters: { pos: import('three').Vector3; age: number; maxAge: number }[]
      microSpatterCount: number
      pools: { mesh: import('three').Mesh }[]
    }
    // Spawn on 3.6m deck right next to drop-off (x = -0.1, crossing x = 0 in <0.85m where mid-flight re-probe won't fire!)
    tgAny.spawnDrop(new V(-0.1, 3.8, 0), new V(0.8, 0.2, 0), 0x8b0000, 5.0, 0.014, true, false, true)
    tgAny.spawnGib(new V(-0.1, 3.8, 0), new V(0.8, 0.2, 0), 0x8b0000, 0.06, true)
    testGore.spawnSeveredLimb('armR', new V(-0.1, 3.8, 0), new V(1, 0, 0), 0.1, 'rifleman', false, false)
    tgAny.pieces[0].vel.set(0.8, 0.2, 0)
    for (let f = 0; f < 240; f++) testGore.update(1 / 60)
    const activeTestMicros = tgAny.microSpatters
      .slice(0, tgAny.microSpatterCount)
      .filter((m) => m.age < m.maxAge && m.pos.x >= 0)
    const zeroMidAirMicros = activeTestMicros.length > 0 && activeTestMicros.every((m) => m.pos.y < -7.5)
    const poolPos = new V()
    const zeroMidAirPools =
      tgAny.pools.length > 0 &&
      tgAny.pools.every((p) => {
        p.mesh.getWorldPosition(poolPos)
        return poolPos.x < 0 || poolPos.y < -7.5
      })
    const gibLandedInCrater =
      tgAny.gibCount > 0 && tgAny.gibs[0].bounces >= 1 && Math.abs(tgAny.gibs[0].pos.y - (-8.2 + 0.04)) < 0.35
    const limbLandedInCrater =
      tgAny.pieces.length === 1 &&
      tgAny.pieces[0].bounces >= 1 &&
      Math.abs(tgAny.pieces[0].root.position.y - (-8.2 + 0.13)) < 0.35
    // Open void freefall must expire cleanly instead of bouncing in mid-air or falling forever
    testGore.clear()
    tgAny.spawnDrop(new V(10, 1.0, 0), new V(0, -1, 0), 0x8b0000, 10.0, 0.014, true, false, true)
    tgAny.spawnGib(new V(10, 1.0, 0), new V(0, -1, 0), 0x8b0000, 0.06, true)
    testGore.spawnSeveredLimb('armL', new V(10, 1.0, 0), new V(0, -1, 0), 0.1, 'rifleman', false, false)
    tgAny.pieces[0].vel.set(0, -1, 0)
    for (let f = 0; f < 180; f++) testGore.update(1 / 60)
    const voidExpiredCleanly = tgAny.dropCount === 0 && tgAny.gibCount === 0 && tgAny.pieces.length === 0
    testGore.clear()
    const h6GoreDropsGibsPiecesFallOffLedgesAndCraters =
      zeroMidAirMicros && zeroMidAirPools && gibLandedInCrater && limbLandedInCrater && voidExpiredCleanly

    // H7: GoreSystem.removePoolsInRadius purges pieces, gibs, drops & strands inside crater while keeping outside ones
    g.reset()
    g.gore.clear()
    const goreAny = g.gore as unknown as {
      spawnDrop: (
        pos: import('three').Vector3,
        vel: import('three').Vector3,
        color: number,
        ttl: number,
        size: number,
      ) => void
      spawnStrand: (
        pos: import('three').Vector3,
        vel: import('three').Vector3,
        color: number,
        ttl: number,
        radius: number,
        length: number,
      ) => void
      spawnGib: (
        pos: import('three').Vector3,
        vel: import('three').Vector3,
        color: number,
        scale: number,
        isMeat: boolean,
      ) => void
      pieces: { root: import('three').Group }[]
      gibs: { pos: import('three').Vector3 }[]
      drops: { pos: import('three').Vector3 }[]
      strands: { pos: import('three').Vector3 }[]
      gibCount: number
      dropCount: number
      strandCount: number
      gibMesh: import('three').InstancedMesh
      dropMesh: import('three').InstancedMesh
      strandMesh: import('three').InstancedMesh
    }
    g.gore.spawnSeveredLimb('head', new V(0, 3.6, -10), new V(0, 1, 0), 0.1, 'rifleman', false, false)
    g.gore.spawnSeveredLimb('armR', new V(0, 0.2, 35), new V(0, 1, 0), 0.1, 'rifleman', false, false)
    goreAny.spawnGib(new V(1, 3.6, -9), new V(0, 0, 0), 0x8b0000, 0.06, true)
    goreAny.spawnGib(new V(1, 0.2, 35), new V(0, 0, 0), 0x8b0000, 0.06, true)
    goreAny.spawnDrop(new V(-1, 3.6, -10), new V(0, 0, 0), 0x8b0000, 4.0, 0.012)
    goreAny.spawnDrop(new V(-1, 0.2, 35), new V(0, 0, 0), 0x8b0000, 4.0, 0.012)
    goreAny.spawnStrand(new V(0, 3.6, -11), new V(0, 0, 0), 0x8b0000, 4.0, 0.01, 0.18)
    goreAny.spawnStrand(new V(0, 0.2, 35), new V(0, 0, 0), 0x8b0000, 4.0, 0.01, 0.18)
    g.gore.removePoolsInRadius(0, -10, 15)
    const h7RemovePoolsInRadiusPurgesPiecesGibsDropsStrands =
      goreAny.pieces.length === 1 &&
      goreAny.pieces[0].root.position.z > 30 &&
      goreAny.gibCount === 1 &&
      goreAny.gibMesh.count === 1 &&
      goreAny.gibs[0].pos.z > 30 &&
      goreAny.dropCount === 1 &&
      goreAny.dropMesh.count === 1 &&
      goreAny.drops[0].pos.z > 30 &&
      goreAny.strandCount === 1 &&
      goreAny.strandMesh.count === 1 &&
      goreAny.strands[0].pos.z > 30

    // H8: triggerNovaVaporization syncs TacticalNav barrier cover heights when barriers are vaporized
    g.reset()
    const navAny = g.nav as unknown as {
      terrainVer: number
      cellBarrierId: Int8Array
      opaqueHeight: Float32Array
    }
    const bar0Seg = g.destructibles.barriers.find((s) => s.barrierId === 0)!
    const bar0Cells: number[] = []
    for (let idx = 0; idx < navAny.cellBarrierId.length; idx++) {
      if (navAny.cellBarrierId[idx] === 0) bar0Cells.push(idx)
    }
    const verBefore = navAny.terrainVer
    const opaqueBeforeOk = bar0Cells.length > 0 && bar0Cells.every((c) => navAny.opaqueHeight[c] >= 1.0)
    gAny.triggerNovaVaporization(bar0Seg.worldCenter.clone(), 4.5, { mega: false, fromAirstrike: false })
    const opaqueAfterOk = bar0Cells.every((c) => navAny.opaqueHeight[c] <= 0.3)
    const h8NovaVaporizeBarriersSyncsTacticalNav =
      opaqueBeforeOk && opaqueAfterOk && navAny.terrainVer > verBefore

    // H9: resolveGlassSurfaceHit snaps top/bottom/side edge hits to orthonormal right-handed vertical plane basis
    g.reset()
    const pane = g.destructibles.glassPanes[0]
    const paneTangent = new V().crossVectors(new V(0, 1, 0), pane.normal).normalize()
    const edgeCases = [
      {
        pt: pane.worldCenter
          .clone()
          .add(new V(0, pane.height * 0.5, 0))
          .addScaledVector(pane.normal, 0.02),
        norm: new V(0, 1, 0),
      },
      {
        pt: pane.worldCenter
          .clone()
          .add(new V(0, -pane.height * 0.5, 0))
          .addScaledVector(pane.normal, -0.02),
        norm: new V(0, -1, 0),
      },
      {
        pt: pane.worldCenter
          .clone()
          .addScaledVector(paneTangent, pane.width * 0.5)
          .addScaledVector(pane.normal, 0.02),
        norm: paneTangent.clone(),
      },
    ]
    const basisMat = new T.Matrix4()
    const basisQuat = new T.Quaternion()
    let h9GlassEdgeHitsYieldOrthonormalInPaneBasis = true
    for (const ec of edgeCases) {
      const sup = g.destructibles.resolveGlassSurfaceHit(pane, ec.pt, ec.norm)
      basisMat.makeBasis(sup.faceU, sup.faceV, sup.snappedNormal)
      basisQuat.setFromRotationMatrix(basisMat)
      const rightHanded = new V().crossVectors(sup.faceU, sup.faceV).dot(sup.snappedNormal) > 0.9999
      const unitLen =
        Math.abs(sup.faceU.length() - 1) < 1e-5 &&
        Math.abs(sup.faceV.length() - 1) < 1e-5 &&
        Math.abs(sup.snappedNormal.length() - 1) < 1e-5 &&
        Math.abs(basisQuat.length() - 1) < 1e-5
      const ortho =
        Math.abs(sup.faceU.dot(sup.faceV)) < 1e-5 &&
        Math.abs(sup.faceU.dot(sup.snappedNormal)) < 1e-5 &&
        Math.abs(sup.faceV.dot(sup.snappedNormal)) < 1e-5
      const relSnap = sup.snappedPos.clone().sub(pane.worldCenter)
      const onPane =
        Math.abs(relSnap.dot(sup.faceU)) <= pane.width * 0.48 + 1e-4 &&
        Math.abs(relSnap.dot(sup.faceV)) <= pane.height * 0.48 + 1e-4 &&
        Math.abs(Math.abs(relSnap.dot(sup.snappedNormal)) - 0.022) < 1e-4
      if (!rightHanded || !unitLen || !ortho || !onPane) {
        h9GlassEdgeHitsYieldOrthonormalInPaneBasis = false
      }
    }

    // H10: Rocket & grenade launch paths avoid full-rig updateMatrixWorld(true), cache _rkEnvHitToi & reuse precomputed rocket vectors
    g.reset()
    g.rebuildSquad('mixed')
    const heavy = g.bots.find((b) => !!b.model.rocketMuzzle)!
    heavy.body.setTranslation(new V(-6, 0.99, -8), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    heavy.model.root.position.set(-6, 0.06, -8)
    heavy.model.root.rotation.set(0, 0.45, 0)
    heavy.model.body.rotation.set(0.1, 0.2, 0)
    let fullRigUpdates = 0
    const origUpdateMw = heavy.model.root.updateMatrixWorld.bind(heavy.model.root)
    heavy.model.root.updateMatrixWorld = ((force?: boolean) => {
      fullRigUpdates++
      origUpdateMw(force)
    }) as typeof heavy.model.root.updateMatrixWorld
    const rkOrig = new V()
    const rkAim = new V()
    const rkDir = new V()
    const grOrig = new V()
    const grVel = new V()
    const grLand = new V()
    const tgt = new V(4, 1.5, 10)
    let zeroFullRigUpdates = false
    let rkMuzzleExact = false
    let grHandExact = false
    try {
      const rkDist = gAny.computeRocketLaunch(heavy, tgt, rkOrig, rkAim, rkDir, false)
      gAny.planSafeGrenadeThrow(heavy, tgt, grOrig, grVel, grLand)
      gAny.spawnGrenade(heavy, tgt)
      zeroFullRigUpdates = fullRigUpdates === 0
      gAny.clearGrenades()
      origUpdateMw(true)
      const truthRkOrig = new V()
      gAny.computeRocketLaunch(heavy, tgt, truthRkOrig, new V(), new V(), false)
      rkMuzzleExact = rkOrig.distanceTo(truthRkOrig) < 1e-5
      const truthGrOrig = new V()
      gAny.planSafeGrenadeThrow(heavy, tgt, truthGrOrig, new V(), new V())
      grHandExact = grOrig.distanceTo(truthGrOrig) < 1e-5
      // Verify isRocketShotSafe caches _rkEnvHitToi matching rayEnvironmentHit
      const safe = gAny.isRocketShotSafe(heavy, rkOrig, rkAim, rkDir, rkDist)
      const directHit = gAny.rayEnvironmentHit(rkOrig, rkDir, Math.min(100, rkDist + 2.5))
      const expectedToi = directHit ? directHit.timeOfImpact : Number.POSITIVE_INFINITY
      const cachedToiMatches =
        !safe ||
        (Number.isFinite(expectedToi)
          ? Math.abs(gAny._rkEnvHitToi - expectedToi) < 1e-5
          : gAny._rkEnvHitToi === Number.POSITIVE_INFINITY)
      // Verify spawnRocket reuses precomputed vectors without calling computeRocketLaunch
      let computeCalls = 0
      const origCompute = gAny.computeRocketLaunch.bind(g)
      gAny.computeRocketLaunch = ((...args: Parameters<typeof gAny.computeRocketLaunch>) => {
        computeCalls++
        return origCompute(...args)
      }) as typeof gAny.computeRocketLaunch
      try {
        gAny.clearRockets()
        const preO = new V(-5, 1.5, -7)
        const preA = new V(5, 1.5, 9)
        const preD = preA.clone().sub(preO).normalize()
        gAny.spawnRocket(heavy, tgt, preO, preA, preD)
        const spawned = gAny.rockets[gAny.rockets.length - 1]
        const precomputedReused =
          computeCalls === 0 &&
          !!spawned &&
          spawned.pos.distanceTo(preO) < 1e-6 &&
          spawned.dir.distanceTo(preD) < 1e-6
        gAny.clearRockets()
        rkMuzzleExact = rkMuzzleExact && cachedToiMatches && precomputedReused
      } finally {
        gAny.computeRocketLaunch = origCompute
      }
    } finally {
      heavy.model.root.updateMatrixWorld = origUpdateMw
    }
    const h10RocketAndGrenadeAvoidFullRigTraversalAndDuplicateRaycast =
      zeroFullRigUpdates && rkMuzzleExact && grHandExact

    g.reset()
    return {
      h1PostFxSunProjectionSafe,
      h2NoDisposedSectorOrSquadPoolRetention,
      h3RagdollDetectImpactsRejectsNonFinite,
      h4RayObbRejectsSingularAndNonFiniteAllowsInfinity,
      h5LocomotionRecoversFromPoisonedNanState,
      h6GoreDropsGibsPiecesFallOffLedgesAndCraters,
      h7RemovePoolsInRadiusPurgesPiecesGibsDropsStrands,
      h8NovaVaporizeBarriersSyncsTacticalNav,
      h9GlassEdgeHitsYieldOrthonormalInPaneBasis,
      h10RocketAndGrenadeAvoidFullRigTraversalAndDuplicateRaycast,
    }
  })

  expect(results).toEqual({
    h1PostFxSunProjectionSafe: true,
    h2NoDisposedSectorOrSquadPoolRetention: true,
    h3RagdollDetectImpactsRejectsNonFinite: true,
    h4RayObbRejectsSingularAndNonFiniteAllowsInfinity: true,
    h5LocomotionRecoversFromPoisonedNanState: true,
    h6GoreDropsGibsPiecesFallOffLedgesAndCraters: true,
    h7RemovePoolsInRadiusPurgesPiecesGibsDropsStrands: true,
    h8NovaVaporizeBarriersSyncsTacticalNav: true,
    h9GlassEdgeHitsYieldOrthonormalInPaneBasis: true,
    h10RocketAndGrenadeAvoidFullRigTraversalAndDuplicateRaycast: true,
  })
})

test('first-action stutter prevention: constant sector PointLights, prewarmed GPU/carve/shadow shaders, tier-1 gore/wound textures & non-blocking audio prewarm', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')
  const results = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const T: typeof import('three') = await import(threeUrl)
    const harnessUrl = '/tests/harness.ts'
    const { R }: typeof import('./harness') = await import(harnessUrl)
    await R.init()

    const desertUrl = '/src/desert.ts'
    const sandboxUrl = '/src/sandbox.ts'
    const viewUrl = '/src/view.ts'
    const postfxUrl = '/src/postfx.ts'
    const shadersUrl = '/src/shaders.ts'
    const impactsUrl = '/src/impacts.ts'
    const audioUrl = '/src/audio.ts'
    const { desert }: typeof import('../src/desert') = await import(desertUrl)
    const { Sandbox }: typeof import('../src/sandbox') = await import(sandboxUrl)
    const { View }: typeof import('../src/view') = await import(viewUrl)
    const { PostFX }: typeof import('../src/postfx') = await import(postfxUrl)
    const { setSoftwareRenderMode }: typeof import('../src/shaders') = await import(shadersUrl)
    const { CORE_WOUND_KINDS, hasWoundTextureSet }: typeof import('../src/impacts') = await import(impactsUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)

    // Keep full hardware shader mode enabled during this dedicated prewarm verification
    setSoftwareRenderMode(false)

    const canvas = document.createElement('canvas')
    canvas.width = 128
    canvas.height = 128
    const renderer = new T.WebGLRenderer({ canvas, antialias: false })
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    renderer.toneMapping = T.NoToneMapping
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.autoClear = false
    renderer.setSize(128, 128, false)

    const scene = new T.Scene()
    const camera = new T.PerspectiveCamera(68, 1, 0.045, 280)
    const post = new PostFX(renderer)
    post.resize(128, 128, 1, true)
    const { bakeSky, setArenaProfile, setCraterHole, carvableMeshes } = desert(scene, {
      highQualityShadows: false,
      maxShadowSize: 512,
    })
    const g = new Sandbox(
      scene,
      camera,
      (mode) => setArenaProfile(mode),
      (active, cx, cz, radius) => {
        const cg = setCraterHole(active, cx, cz, radius)
        if (cg) g.attachWorldCarvableMesh(cg)
      },
    )
    for (const m of carvableMeshes) g.attachWorldCarvableMesh(m)
    const view = new View(g)
    bakeSky(renderer, view.scene)

    const countVisiblePointLights = (root: import('three').Object3D) => {
      let n = 0
      const walk = (o: import('three').Object3D) => {
        if (!o.visible) return
        if ((o as { isPointLight?: boolean }).isPointLight) n++
        for (const ch of o.children) walk(ch)
      }
      walk(root)
      return n
    }

    // 1. Strictly constant NUM_POINT_LIGHTS across ALL sectors & Vault crater states!
    const lightsSandbox = countVisiblePointLights(scene)
    g.setMode('mission')
    const lightsMission = countVisiblePointLights(scene)
    g.setMode('airstrike')
    const lightsVaultIntact = countVisiblePointLights(scene)
    const gAny = g as unknown as {
      sector: { craterBase?: (style?: 'jdam' | 'nova') => void; restoreBase?: () => void }
      destruction: {
        carveVisualsActive: boolean
        sectorBindings: { mesh: import('three').Mesh; origMat: unknown; carveMat?: unknown }[]
        applyCarve: (
          pos: import('three').Vector3,
          r: number,
          mode: 'he' | 'nova',
          opts?: { skipRubble?: boolean },
        ) => void
      }
    }
    gAny.sector.craterBase?.('jdam')
    const lightsVaultJdam = countVisiblePointLights(scene)
    gAny.sector.craterBase?.('nova')
    const lightsVaultNova = countVisiblePointLights(scene)
    gAny.sector.restoreBase?.()
    g.setMode('sandbox')
    const lightsBackSandbox = countVisiblePointLights(scene)
    const constantPointLightsAcrossSectors =
      lightsSandbox === 5 &&
      lightsMission === 5 &&
      lightsVaultIntact === 5 &&
      lightsVaultJdam === 5 &&
      lightsVaultNova === 5 &&
      lightsBackSandbox === 5

    // 2. Prewarm GPU shaders, carve clones, shadow-depth shaders & core gore/wound textures cleanly
    const childrenBeforePrewarm = scene.children.length
    const pre = g.buildGpuPrewarmObjects(true)
    const carveMaterialsPreparedWithoutActivating =
      !gAny.destruction.carveVisualsActive &&
      gAny.destruction.sectorBindings.length > 0 &&
      gAny.destruction.sectorBindings.every((b) => !!b.carveMat && b.mesh.material === b.origMat)
    try {
      await post.prewarmAsync(scene, camera, view.scene, view.camera, {
        worldExtras: pre.worldExtras,
        depthExtras: pre.depthExtras,
        textures: pre.textures,
        includeWorldScene: true,
        includeViewScene: true,
      })
    } finally {
      pre.dispose()
    }
    const zeroSceneChildLeakFromPrewarm = scene.children.length === childrenBeforePrewarm
    const coreWoundsPrewarmed = CORE_WOUND_KINDS.every((k) => hasWoundTextureSet(k))

    // Render one baseline frame before arming gl.linkProgram counter (compiles PostFX fullscreen quads)
    const renderFrame = () => {
      g.sync(1)
      g.look(g.renderPosition)
      view.update(1 / 60)
      post.render(
        scene,
        camera,
        view.root.visible ? view.scene : null,
        view.root.visible ? view.camera : null,
        {
          time: g.time,
          bulletTime: g.bulletTimeBlend,
          damage: 0,
          lowHealth: 0,
          suppression: 0,
          shake: 0,
          flash: g.blastFlash,
          outdoor: 1,
        },
      )
    }
    renderFrame()

    // 3. Instrument gl.linkProgram: first M-90 sniper kill + first HE blast/carve must compile ZERO new WebGL programs!
    const gl = renderer.getContext()
    while (gl.getError() !== 0) {}
    let runtimeLinks = 0
    const origLink = gl.linkProgram.bind(gl)
    gl.linkProgram = ((prog: WebGLProgram) => {
      runtimeLinks++
      return origLink(prog)
    }) as typeof gl.linkProgram

    let firstSnipeLinks = -1
    let firstHeBlastLinks = -1
    try {
      // First action A: Equip M-90 Railgun & snipe a living bot
      g.selectWeapon('m90')
      const target = g.bots.find((b) => b.anatomy.alive && b.team === 'enemy')!
      const bp = target.body.translation()
      const p = g.player.translation()
      const dx = bp.x - p.x
      const dy = bp.y + 0.35 - (p.y + 0.72)
      const dz = bp.z - p.z
      g.yaw = Math.atan2(-dx, -dz)
      g.pitch = Math.atan2(dy, Math.hypot(dx, dz))
      g.look()
      g.key('Fire')
      for (let i = 0; i < 4; i++) g.tick()
      g.release()
      for (let i = 0; i < 8; i++) g.tick()
      renderFrame()
      firstSnipeLinks = runtimeLinks

      // First action B: Trigger HE environment carve + explosion VFX + shadow pass
      runtimeLinks = 0
      gAny.destruction.applyCarve(new T.Vector3(0, 0.5, 2.0), 4.5, 'he')
      g.fx.grenadeExplode(new T.Vector3(0, 0.5, 2.0))
      for (let i = 0; i < 4; i++) g.tick()
      renderFrame()
      firstHeBlastLinks = runtimeLinks
    } finally {
      gl.linkProgram = origLink
    }
    const zeroWebGlErrors = gl.getError() === 0

    // 4. Audio weaponDraw prewarm for melee/arc & non-blocking pickVar variant fallback + clean suspend cancel
    const offCtx = new OfflineAudioContext(2, 48000, 48000)
    const audio = new AudioFX()
    audio.volume = 0.8
    audio.start(offCtx)
    const aAny = audio as unknown as {
      offline: boolean
      ctx: { state: string; sampleRate: number; currentTime: number }
      bank: { hasSlot: (k: string, idx: number) => boolean }
      prewarmQueue: { id: string; fn: () => void }[]
      idlePrewarmQueue: { id: string; fn: () => void }[]
      clearPrewarmQueue: () => void
    }
    const realCtx = aAny.ctx
    aAny.offline = false
    aAny.ctx = new Proxy(realCtx as unknown as Record<string, unknown>, {
      get(target, prop) {
        if (prop === 'state') return 'running'
        const v = Reflect.get(target, prop, target)
        return typeof v === 'function' ? v.bind(target) : v
      },
    }) as unknown as typeof aAny.ctx
    const origSetTimeout = window.setTimeout
    window.setTimeout = (() => 1) as unknown as typeof window.setTimeout
    let audioWeaponDrawPrewarmOk = false
    let audioPickVarNonBlockingFallbackOk = false
    let audioSuspendClearsBothQueues = false
    try {
      aAny.clearPrewarmQueue()
      audio.weaponDraw('katana')
      audio.weaponDraw('breacher')
      audio.weaponDraw('arc')
      const drawIds = aAny.prewarmQueue.map((q) => q.id)
      audioWeaponDrawPrewarmOk =
        drawIds.includes('slot:kat:sw:0') &&
        drawIds.includes('single:br:punch') &&
        drawIds.includes('single:arc:cast')

      // Pre-populate slot 0 of gun:m90; firing 5 shots must never synchronously build slots 1..3 (enqueues idle instead)
      aAny.clearPrewarmQueue()
      audio.weaponDraw('m90')
      for (const task of aAny.prewarmQueue.splice(0)) task.fn()
      const hadSlot0 = aAny.bank.hasSlot('gun:m90', 0)
      for (let i = 0; i < 5; i++) audio.gunshot('m90')
      const noSyncBuildOfUnwarmedSlots =
        hadSlot0 &&
        !aAny.bank.hasSlot('gun:m90', 1) &&
        !aAny.bank.hasSlot('gun:m90', 2) &&
        !aAny.bank.hasSlot('gun:m90', 3) &&
        aAny.idlePrewarmQueue.some((q) => q.id.startsWith('slot:gun:m90:'))
      audioPickVarNonBlockingFallbackOk = noSyncBuildOfUnwarmedSlots

      audio.scheduleSuspend()
      audioSuspendClearsBothQueues = aAny.prewarmQueue.length === 0 && aAny.idlePrewarmQueue.length === 0
    } finally {
      aAny.clearPrewarmQueue()
      window.setTimeout = origSetTimeout
      aAny.offline = true
      aAny.ctx = realCtx
    }

    post.dispose()
    renderer.dispose()

    return {
      constantPointLightsAcrossSectors,
      carveMaterialsPreparedWithoutActivating,
      zeroSceneChildLeakFromPrewarm,
      coreWoundsPrewarmed,
      firstSnipeLinks,
      firstHeBlastLinks,
      zeroWebGlErrors,
      audioWeaponDrawPrewarmOk,
      audioPickVarNonBlockingFallbackOk,
      audioSuspendClearsBothQueues,
    }
  })

  expect(results).toEqual({
    constantPointLightsAcrossSectors: true,
    carveMaterialsPreparedWithoutActivating: true,
    zeroSceneChildLeakFromPrewarm: true,
    coreWoundsPrewarmed: true,
    firstSnipeLinks: 0,
    firstHeBlastLinks: 0,
    zeroWebGlErrors: true,
    audioWeaponDrawPrewarmOk: true,
    audioPickVarNonBlockingFallbackOk: true,
    audioSuspendClearsBothQueues: true,
  })
})

test('hardening invariants (H1-H4, H7-H9): atomic bot splice, Redrock crater/collider/faction parity, own-Core shrapnel guard, FIFO caps, raycast pruning, ground-height cache & drop-pod pool sharing', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const reinfUrl = '/src/reinforcements.ts'
    const redrockUrl = '/src/redrock.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { ReinforcementController }: typeof import('../src/reinforcements') = await import(reinfUrl)
    const { REDROCK_CORE_POS }: typeof import('../src/redrock') = await import(redrockUrl)

    const g = await createSandbox()
    g.setSeed(7101)
    g.settings.god = true

    const gAny = g as unknown as {
      destruction: {
        sectorBindings: { mesh: import('three').Mesh; origMat: import('three').Material; carveMat: import('three').Material | null }[]
        caps: { active: boolean; recordIdx: number }[]
        boxes: {
          isBase?: boolean
          isFloor?: boolean
          indestructible?: boolean
          attachedObjects?: import('three').Object3D[]
          x: number
          y: number
          z: number
          w: number
          h: number
          d: number
        }[]
        records: { groundRadius: number }[]
        groundCraterVersion: number
        applyCarve: (c: import('three').Vector3, r: number, m: 'he' | 'nova') => unknown
        clearBaseWallCarvings: () => void
        clearBaseCarvings: () => void
        sampleGroundHeight: (x: number, z: number) => number
        sampleGroundSurface: (x: number, z: number) => { y: number; inside: boolean }
      }
      fx: {
        debris: { pos: import('three').Vector3; bounces: number; ttl: number; floorY: number }[]
        debrisCount: number
        slabCount: number
        glassShardCount: number
        spawnDebris: (p: import('three').Vector3, n: import('three').Vector3, c: number, cnt: number, spd?: number, sc?: number, floorY?: number) => void
        setFloorHeightSampler: (fn: ((x: number, z: number) => number) | null, getVer?: () => number) => void
      }
      removeBotAt: (idx: number) => void
      expireDeadBotCorpse: (b: (typeof g.bots)[number]) => void
      blastFrozenStatues: (pos: import('three').Vector3, r: number, w: string, fp?: boolean) => void
      freezeBotSolid: (b: (typeof g.bots)[number], pt: import('three').Vector3, dir: import('three').Vector3, w: string) => void
      applyEnvironmentImpact: (
        pt: import('three').Vector3,
        n: import('three').Vector3,
        d: import('three').Vector3,
        col: unknown,
        w: string,
        opts?: { attackerTeam?: 'enemy' | 'friendly'; power?: number; playAudio?: boolean },
      ) => void
      hasDropClearSky: (x: number, y: number, z: number) => boolean
      rayEnvironmentHit: (o: import('three').Vector3, d: import('three').Vector3, maxD: number) => unknown
      selectBotTarget: (
        b: (typeof g.bots)[number],
        pos: import('three').Vector3,
        muzzle: import('three').Vector3,
        maxRange: number,
        prePlayerLos?: boolean,
      ) => { isPlayer: boolean; targetBot: (typeof g.bots)[number] | null; dist: number; visible: boolean }
      ray: (o: import('three').Vector3, d: import('three').Vector3, maxD: number, ignore?: unknown) => unknown
      _botPositions: import('three').Vector3[]
      refreshBotPositions: (start?: number) => void
      matrixSynced: Set<unknown>
      lastHit: { bot?: unknown } | undefined
      frozenByColliderHandle: Map<number, unknown>
    }

    // ------------------------------------------------------------------
    // H1: Atomic removeBotAt() index/cache sync & blastFrozenStatues() cleared-corpse guard
    // ------------------------------------------------------------------
    g.setMode('stronghold')
    g.settings.god = true
    for (let i = 0; i < 4; i++) g.tick()
    gAny.refreshBotPositions(0)

    const victimBot = g.bots[1]
    const callerBot = g.bots[5]
    const watcherBot = g.bots[6]
    const turretTargetBot = g.bots[7]
    const prePositions = g.bots.map((b) => {
      const t = b.body.translation()
      return new V(t.x, t.y, t.z)
    })

    g.mission.qrfCallerBotIdx = 5
    g.mission.qrfCallRemaining = 2.5
    callerBot.ai.qrfCallTimer = 2.5
    watcherBot.ai.targetBotIndex = 7
    watcherBot.ai.targetSwitchTimer = 1.2
    const sh = g.sector.stronghold!
    sh.turrets[0].targetKey = 'bot:7'
    sh.turrets[0].lockTimer = 0.6
    gAny.matrixSynced.add(victimBot)
    gAny.lastHit = { bot: victimBot }

    gAny.removeBotAt(1)

    const h1CallerReindexed = g.mission.qrfCallerBotIdx === 4 && g.bots[g.mission.qrfCallerBotIdx] === callerBot
    const h1TargetReindexed = watcherBot.ai.targetBotIndex === 6 && g.bots[watcherBot.ai.targetBotIndex] === turretTargetBot
    const h1TurretReindexed = sh.turrets[0].targetKey === 'bot:6'
    const h1LastHitAndSyncCleared = gAny.lastHit === undefined && !gAny.matrixSynced.has(victimBot)
    const h1PositionsSynced =
      gAny._botPositions.length === g.bots.length &&
      g.bots.every((b, idx) => {
        const origIdx = idx >= 1 ? idx + 1 : idx
        return gAny._botPositions[idx].distanceTo(prePositions[origIdx]) < 0.01
      })
    // Advance 1 tick and confirm no surviving bot teleported onto a neighbor's coordinates
    const callerBeforeTick = new V(
      callerBot.body.translation().x,
      callerBot.body.translation().y,
      callerBot.body.translation().z,
    )
    g.tick()
    const callerAfterTick = callerBot.body.translation()
    const h1NoTeleportOnTick =
      Math.hypot(callerAfterTick.x - callerBeforeTick.x, callerAfterTick.z - callerBeforeTick.z) < 0.6

    // H1b: Cleared dead frozen bot must NEVER phantom-shatter when another frozen statue exists
    g.setMode('sandbox')
    g.reset()
    g.settings.god = true
    const fbA = g.bots[0]
    const fbB = g.bots[1]
    const pA = fbA.body.translation()
    const pB = fbB.body.translation()
    gAny.freezeBotSolid(fbA, new V(pA.x, pA.y + 0.5, pA.z), new V(0, 0, -1), 'cryo')
    gAny.freezeBotSolid(fbB, new V(pB.x, pB.y + 0.5, pB.z), new V(0, 0, -1), 'cryo')
    const ghostPos = fbA.corpsePos.clone()
    gAny.expireDeadBotCorpse(fbA)
    const frozenRemainingBeforeBlast = gAny.frozenByColliderHandle.size
    gAny.blastFrozenStatues(ghostPos, 4.0, 'grenade', true)
    const h1ClearedFrozenNoPhantomShatter =
      frozenRemainingBeforeBlast === 1 && fbA.corpseCleared && !fbA.anatomy.frozenShattered && !fbB.anatomy.frozenShattered

    // ------------------------------------------------------------------
    // H2: Sector 04 Redrock novaMesh noCarve, Nova moat collar, craterBase colliders & carveInPlace faction mats
    // ------------------------------------------------------------------
    g.setMode('stronghold')
    g.reset()
    g.settings.god = true
    const redSh = g.sector.stronghold!
    let novaMeshFound = false
    let novaMeshHasNoCarve = false
    let novaMeshNotBound = true
    g.sector.root.traverse((o) => {
      const m = o as unknown as {
        isMesh?: boolean
        userData: { noCarve?: boolean }
        material?: { isMeshStandardMaterial?: boolean; customProgramCacheKey?: () => string }
      }
      if (m.isMesh && m.material?.isMeshStandardMaterial) {
        if (m.material.customProgramCacheKey?.() === 'oso-nova-mega-crater-pbr-v3') {
          novaMeshFound = true
          novaMeshHasNoCarve = !!m.userData.noCarve
          if (gAny.destruction.sectorBindings.some((b) => (b.mesh as unknown) === m)) novaMeshNotBound = false
        }
      }
    })
    // Trigger an HE carve on Redrock (activating carve visuals) and verify faction banner/beacon mats still flip cyan!
    gAny.destruction.applyCarve(new V(20, 0.8, 12), 3.6, 'he')
    g.sector.setBaseOwnership?.('friendly')
    let friendlyCyanBannerMeshFound = false
    g.sector.root.traverse((o) => {
      const m = o as unknown as {
        isMesh?: boolean
        material?: {
          isMeshBasicMaterial?: boolean
          userData?: { carveInPlace?: boolean }
          color?: { r: number; g: number; b: number }
        }
      }
      if (m.isMesh && m.material?.isMeshBasicMaterial && m.material.userData?.carveInPlace && m.material.color) {
        // friendly factionBannerMat uses 0x3cf4ff * 2.1 -> b > r * 2
        if (m.material.color.b > m.material.color.r * 2.0 && m.material.color.b > 1.0) {
          friendlyCyanBannerMeshFound = true
        }
      }
    })

    // Crater Redrock with Nova -> step 1 tick to update Rapier broadphase, then verify 4 outer perimeter collar zones
    // hit solid ground at y = 0 & all destructibles are disabled
    g.sector.craterBase?.('nova')
    g.tick()
    const collarProbes: [number, number][] = [
      [0, -23.5], // South highway bridge
      [0, -88.5], // North back collar
      [-32.5, -56.0], // West collar
      [32.5, -56.0], // East collar
    ]
    const collarHitsSolidGround = collarProbes.every(([px, pz]) => {
      const hit = gAny.ray(new V(px, 2.0, pz), new V(0, -1, 0), 4.0) as { timeOfImpact?: number } | null
      return !!hit && hit.timeOfImpact !== undefined && Math.abs(2.0 - hit.timeOfImpact) < 0.25
    })
    const allDestructiblesDisabledOnCrater =
      g.sector.destructibles.barriers.every((b) => !b.collider.isEnabled()) &&
      g.sector.destructibles.glassPanes.every((p) => !p.collider.isEnabled()) &&
      g.sector.destructibles.fixtures.every((f) => !f.collider.isEnabled())

    g.reset()
    const allDestructiblesRestoredOnReset =
      g.sector.destructibles.barriers.every((b) => b.collider.isEnabled()) &&
      g.sector.destructibles.glassPanes.every((p) => p.collider.isEnabled()) &&
      g.sector.destructibles.fixtures.every((f) => f.collider.isEnabled())

    // ------------------------------------------------------------------
    // H3: Hostile own-Core shrapnel/bullet protection & seeded physicsRng determinism
    // ------------------------------------------------------------------
    const coreNode = redSh.getSubsystem('core')!
    const coreHp0 = coreNode.hp
    gAny.applyEnvironmentImpact(
      REDROCK_CORE_POS.clone().add(new V(0, 1.2, 0.5)),
      new V(0, 0, 1),
      new V(0, 0, -1),
      coreNode.colliders[0],
      'frag_shrapnel',
      { attackerTeam: 'enemy', playAudio: false },
    )
    gAny.applyEnvironmentImpact(
      REDROCK_CORE_POS.clone().add(new V(0, 1.2, 0.5)),
      new V(0, 0, 1),
      new V(0, 0, -1),
      coreNode.colliders[0],
      'enemy_rifle',
      { attackerTeam: 'enemy', playAudio: false },
    )
    const enemyBlockedOwnCore = coreNode.hp === coreHp0
    gAny.applyEnvironmentImpact(
      REDROCK_CORE_POS.clone().add(new V(0, 1.2, 0.5)),
      new V(0, 0, 1),
      new V(0, 0, -1),
      coreNode.colliders[0],
      'frag_shrapnel',
      { attackerTeam: 'friendly', playAudio: false },
    )
    const friendlyDamagedHostileCore = coreNode.hp < coreHp0

    // Seeded ragdoll determinism across two independent fresh Sandbox instances
    const runSeededRagdoll = async () => {
      const sb = await createSandbox()
      sb.setSeed(8844)
      sb.reset()
      sb.settings.god = true
      sb.settings.hostile = false
      sb.selectWeapon('m90')
      for (let i = 0; i < 20; i++) sb.tick()
      const b0 = sb.bots[0]
      const bp = b0.body.translation()
      sb.player.setTranslation(new V(bp.x, bp.y, bp.z + 2.4), true)
      sb.world.propagateModifiedBodyPositionsToColliders()
      sb.sync(1)
      sb.look()
      const headPt = new V()
      b0.model.head.getWorldPosition(headPt)
      const d = headPt.sub(sb.eye).normalize()
      sb.pitch = Math.asin(Math.max(-0.99, Math.min(0.99, d.y)))
      sb.yaw = Math.atan2(-d.x, -d.z)
      sb.look()
      sb.key('Fire')
      for (let i = 0; i < 2; i++) sb.tick()
      sb.keys.delete('Fire')
      for (let i = 0; i < 40; i++) sb.tick()
      const chest = b0.ragdoll?.bones.get('chest')?.body.translation()
      return chest ? [chest.x, chest.y, chest.z] : null
    }
    const ragA = await runSeededRagdoll()
    const ragB = await runSeededRagdoll()
    const ragdollSeedDeterministic = ragA !== null && JSON.stringify(ragA) === JSON.stringify(ragB)

    // ------------------------------------------------------------------
    // H4: attachedObjects restoration after collapse+crater+reset & FIFO oldest-cap eviction (>64 wall carves)
    // ------------------------------------------------------------------
    g.setMode('stronghold')
    g.reset()
    const boxWithAttach = gAny.destruction.boxes.find(
      (b) => b.isBase && !b.isFloor && b.attachedObjects && b.attachedObjects.length > 0,
    )!
    gAny.destruction.applyCarve(new V(boxWithAttach.x, boxWithAttach.y, boxWithAttach.z), 8.0, 'nova')
    const hiddenAfterCollapse = boxWithAttach.attachedObjects!.every((o) => !o.visible)
    gAny.destruction.clearBaseWallCarvings()
    g.sector.craterBase?.('jdam')
    gAny.destruction.clearBaseCarvings()
    g.reset()
    const attachRestoredAfterReset = boxWithAttach.attachedObjects!.every((o) => o.visible)

    // Carve 70 wall blasts across large Redrock walls -> active cap slots must keep newest 64 (min recordIdx >= 6), never pinning 1!
    g.reset()
    const largeWallBoxes = gAny.destruction.boxes.filter(
      (b) => !b.isFloor && !b.indestructible && Math.max(b.w, b.d) >= 12 && b.h >= 2.5,
    )
    for (let i = 0; i < 70; i++) {
      const wb = largeWallBoxes[i % largeWallBoxes.length]
      const along = ((Math.floor(i / largeWallBoxes.length) % 10) / 9 - 0.5) * (Math.max(wb.w, wb.d) * 0.72)
      const wx = wb.w >= wb.d ? wb.x + along : wb.x
      const wz = wb.d > wb.w ? wb.z + along : wb.z
      gAny.destruction.applyCarve(new V(wx, Math.max(1.2, wb.y), wz), 0.75, 'he')
    }
    const activeCapIdxs = gAny.destruction.caps.filter((c) => c.active).map((c) => c.recordIdx)
    const minActiveCapIdx = activeCapIdxs.length > 0 ? Math.min(...activeCapIdxs) : -1
    const fifoCapEvictionOk = activeCapIdxs.length === 64 && minActiveCapIdx >= 6

    // ------------------------------------------------------------------
    // H7: hasDropClearSky AA short-circuit & selectBotTarget exact pruning parity
    // ------------------------------------------------------------------
    g.reset()
    let envRayCount = 0
    const origEnvRay = gAny.rayEnvironmentHit.bind(g)
    gAny.rayEnvironmentHit = ((o: import('three').Vector3, d: import('three').Vector3, m: number) => {
      envRayCount++
      return origEnvRay(o, d, m)
    }) as typeof gAny.rayEnvironmentHit
    let allAaJammedFalse = true
    try {
      for (let i = 0; i < 20; i++) {
        const ok = gAny.hasDropClearSky(-52 + (i % 5) * 3, 0, -54 + Math.floor(i / 5) * 3)
        if (ok) allAaJammedFalse = false
      }
    } finally {
      gAny.rayEnvironmentHit = origEnvRay
    }
    const aaShortCircuitZeroRays = allAaJammedFalse && envRayCount === 0

    // selectBotTarget: player close + 2 distant friendlies -> enemy bot prunes distant friendlies (0 extra bot rays!)
    g.setMode('sandbox')
    g.reset()
    g.settings.god = true
    g.callFriendlyReinforcements(new V(0, 0, 14))
    for (let i = 0; i < 210; i++) g.tick()
    const enemyBot = g.bots.find((b) => b.team === 'enemy' && b.anatomy.alive)!
    const ePos = new V(enemyBot.body.translation().x, enemyBot.body.translation().y, enemyBot.body.translation().z)
    // Place player 3m directly in front of enemyBot; place all friendlies 35m away
    g.player.setTranslation(new V(ePos.x, ePos.y, ePos.z + 3.0), true)
    for (const b of g.bots) {
      if (b.team === 'friendly' && b.anatomy.alive) {
        b.body.setTranslation(new V(ePos.x + 28, ePos.y, ePos.z - 22), true)
      }
    }
    g.world.propagateModifiedBodyPositionsToColliders()
    g.look()
    gAny.refreshBotPositions(0)
    let botSelectRays = 0
    const origRay = gAny.ray.bind(g)
    gAny.ray = ((o: import('three').Vector3, d: import('three').Vector3, m: number, ig?: unknown) => {
      botSelectRays++
      return origRay(o, d, m, ig)
    }) as typeof gAny.ray
    let targetRes: { isPlayer: boolean } = { isPlayer: false }
    try {
      targetRes = gAny.selectBotTarget(enemyBot, ePos, ePos.clone().add(new V(0, 0.5, 0)), 60, true)
    } finally {
      gAny.ray = origRay
    }
    const selectBotTargetPrunedRays = targetRes.isPlayer && botSelectRays === 0

    // ------------------------------------------------------------------
    // H8: sampleGroundHeight 0-ULP parity & versioned settled-debris skip + wake on new crater
    // ------------------------------------------------------------------
    // Verify sampleGroundSurface stays shift-safe when clearBaseCarvings() purges a base wall-only carve
    // ahead of a surviving exterior ground crater, AND when MAX_CARVES evicts a wall-only carve ahead of a ground crater!
    g.setMode('stronghold')
    g.reset()
    // Record 0: high wall-only base carve (groundRadius === 0); Record 1: exterior ground crater (z = 48)
    gAny.destruction.applyCarve(new V(0, 4.0, -88.0), 1.4, 'he')
    gAny.destruction.applyCarve(new V(0, 0.4, 48.0), 4.0, 'he')
    gAny.destruction.clearBaseCarvings()
    const clearShiftSurf = gAny.destruction.sampleGroundSurface(0, 48.0)
    const clearShiftH = gAny.destruction.sampleGroundHeight(0, 48.0)
    const groundCacheSafeAfterWallPurge =
      clearShiftSurf.inside && clearShiftSurf.y < -0.5 && Object.is(clearShiftH, clearShiftSurf.y)

    // Eviction shift test: record 0 = wall-only carve (groundRadius === 0), record 1 = ground crater, then 95 wall-only carves
    // so record 0 is shifted out via records.shift() while record 1 shifts from index 1 -> 0!
    g.setMode('sandbox')
    g.reset()
    gAny.destruction.applyCarve(new V(-10.5, 3.0, -2.7), 1.2, 'he')
    gAny.destruction.applyCarve(new V(6.0, 0.4, 12.0), 4.0, 'he')
    for (let i = 0; i < 95; i++) {
      gAny.destruction.applyCarve(new V(-14 + (i % 10) * 0.8, 3.2, -2.7), 0.7, 'he')
    }
    const evictShiftSurf = gAny.destruction.sampleGroundSurface(6.0, 12.0)
    const evictShiftH = gAny.destruction.sampleGroundHeight(6.0, 12.0)
    const groundCacheSafeAfterWallEvict =
      evictShiftSurf.inside && evictShiftSurf.y < -0.5 && Object.is(evictShiftH, evictShiftSurf.y)

    g.reset()
    gAny.destruction.applyCarve(new V(0, 0.4, 6.0), 4.2, 'he')
    gAny.destruction.applyCarve(new V(3.0, 0.4, 6.5), 3.8, 'nova')
    let exactHeightParity = true
    for (let ix = -10; ix <= 10; ix++) {
      for (let iz = -4; iz <= 15; iz++) {
        const px = ix * 0.9
        const pz = iz * 0.9
        const hFast = gAny.destruction.sampleGroundHeight(px, pz)
        const hRef = gAny.destruction.sampleGroundSurface(px, pz).y
        if (!Object.is(hFast, hRef)) exactHeightParity = false
      }
    }
    // Spawn debris on flat ground at (12, 0.25, 12), settle it (with combat passive so bots don't spawn extra debris),
    // confirm 0 floor queries while settled, then carve crater underneath!
    g.settings.hostile = false
    gAny.fx.debrisCount = 0
    gAny.fx.slabCount = 0
    gAny.fx.glassShardCount = 0
    gAny.fx.spawnDebris(new V(12, 0.25, 12), new V(0, 1, 0), 0x888888, 4, 0.4, 1, 0.03)
    for (let i = 0; i < gAny.fx.debrisCount; i++) gAny.fx.debris[i].ttl = 12
    for (let i = 0; i < 180; i++) g.tick()
    const debrisSettled =
      gAny.fx.debrisCount > 0 && gAny.fx.debris.slice(0, gAny.fx.debrisCount).every((d) => d.bounces >= 4)
    let settledFloorCalls = 0
    const origSampleH = gAny.destruction.sampleGroundHeight.bind(gAny.destruction)
    gAny.destruction.sampleGroundHeight = (x: number, z: number) => {
      settledFloorCalls++
      return origSampleH(x, z)
    }
    try {
      for (let i = 0; i < 20; i++) g.tick()
    } finally {
      gAny.destruction.sampleGroundHeight = origSampleH
    }
    const verBefore = gAny.destruction.groundCraterVersion
    const settledPos = gAny.fx.debris[0].pos.clone()
    gAny.destruction.applyCarve(new V(settledPos.x, 0.3, settledPos.z), 4.2, 'he')
    const verAdvanced = gAny.destruction.groundCraterVersion > verBefore
    for (let i = 0; i < 3; i++) g.tick()
    const debrisWokeOnNewCrater = gAny.fx.debris[0].bounces < 4 || gAny.fx.debris[0].pos.y < -0.05

    // ------------------------------------------------------------------
    // H9: Drop pod shared geometry deduplication & ReinforcementController.dispose() owned material cleanup
    // ------------------------------------------------------------------
    const uniquePodGeos = new Set<unknown>()
    const nonSharedPodGeos: string[] = []
    const reinfAny = g.reinforcements as unknown as {
      pods: {
        mesh: { root: import('three').Group; ownedMaterials: import('three').Material[] }
        sonarMat: import('three').Material
      }[]
      gunships: { mesh: { ownedMaterials: import('three').Material[] } }[]
    }
    for (const p of reinfAny.pods) {
      p.mesh.root.traverse((o) => {
        const m = o as unknown as { isMesh?: boolean; geometry?: { userData?: { shared?: boolean }; type: string } }
        if (m.isMesh && m.geometry) {
          uniquePodGeos.add(m.geometry)
          if (!m.geometry.userData?.shared) nonSharedPodGeos.push(m.geometry.type)
        }
      })
    }
    const dropPodsShareGeometries =
      reinfAny.pods.length === 24 && uniquePodGeos.size <= 48 && nonSharedPodGeos.length === 0

    // Test ReinforcementController.dispose() releases all per-instance owned materials without disposing shared geos
    const tmpScene = new (g.scene.constructor as new () => import('three').Scene)()
    const rc = new ReinforcementController(tmpScene, g.world)
    const rcAny = rc as unknown as {
      pods: { mesh: { ownedMaterials: import('three').Material[]; root: import('three').Group }; sonarMat: import('three').Material }[]
      gunships: { mesh: { ownedMaterials: import('three').Material[] } }[]
      previewRingMat: import('three').Material
      previewInnerMat: import('three').Material
      previewBracketMat: import('three').Material
      previewShaftMat: import('three').Material
      previewPipMat: import('three').Material
      lzBeaconShaftMat: import('three').Material
      lzBeaconRingMat: import('three').Material
      flare: { core: { material: import('three').Material } }
    }
    const trackedOwnedMats: import('three').Material[] = [
      rcAny.previewRingMat,
      rcAny.previewInnerMat,
      rcAny.previewBracketMat,
      rcAny.previewShaftMat,
      rcAny.previewPipMat,
      rcAny.lzBeaconShaftMat,
      rcAny.lzBeaconRingMat,
      rcAny.flare.core.material,
    ]
    for (const p of rcAny.pods) {
      trackedOwnedMats.push(...p.mesh.ownedMaterials, p.sonarMat)
    }
    for (const gs of rcAny.gunships) {
      trackedOwnedMats.push(...gs.mesh.ownedMaterials)
    }
    let disposedMatCount = 0
    for (const mat of trackedOwnedMats) {
      const orig = mat.dispose.bind(mat)
      mat.dispose = () => {
        disposedMatCount++
        orig()
      }
    }
    let disposedSharedGeoCount = 0
    const seenSharedGeos = new Set<{ dispose: () => void }>()
    const origGeoDisposes = new Map<{ dispose: () => void }, () => void>()
    rc.root.traverse((o) => {
      const m = o as unknown as { isMesh?: boolean; geometry?: { userData?: { shared?: boolean }; dispose: () => void } }
      if (m.isMesh && m.geometry?.userData?.shared && !seenSharedGeos.has(m.geometry)) {
        seenSharedGeos.add(m.geometry)
        const geo = m.geometry
        const orig = geo.dispose.bind(geo)
        origGeoDisposes.set(geo, orig)
        geo.dispose = () => {
          disposedSharedGeoCount++
          orig()
        }
      }
    })
    try {
      rc.dispose()
    } finally {
      for (const [geo, orig] of origGeoDisposes) geo.dispose = orig
    }
    const rcDisposedOwnedMatsSafely =
      disposedMatCount === trackedOwnedMats.length && disposedMatCount >= 248 && disposedSharedGeoCount === 0

    return {
      h1CallerReindexed,
      h1TargetReindexed,
      h1TurretReindexed,
      h1LastHitAndSyncCleared,
      h1PositionsSynced,
      h1NoTeleportOnTick,
      h1ClearedFrozenNoPhantomShatter,
      novaMeshFound,
      novaMeshHasNoCarve,
      novaMeshNotBound,
      friendlyCyanBannerMeshFound,
      collarHitsSolidGround,
      allDestructiblesDisabledOnCrater,
      allDestructiblesRestoredOnReset,
      enemyBlockedOwnCore,
      friendlyDamagedHostileCore,
      ragdollSeedDeterministic,
      hiddenAfterCollapse,
      attachRestoredAfterReset,
      fifoCapEvictionOk,
      aaShortCircuitZeroRays,
      selectBotTargetPrunedRays,
      exactHeightParity,
      groundCacheSafeAfterWallPurge,
      groundCacheSafeAfterWallEvict,
      debrisSettled,
      settledFloorCallsZero: settledFloorCalls === 0,
      verAdvanced,
      debrisWokeOnNewCrater,
      dropPodsShareGeometries,
      rcDisposedOwnedMatsSafely,
    }
  })

  expect(res).toEqual({
    h1CallerReindexed: true,
    h1TargetReindexed: true,
    h1TurretReindexed: true,
    h1LastHitAndSyncCleared: true,
    h1PositionsSynced: true,
    h1NoTeleportOnTick: true,
    h1ClearedFrozenNoPhantomShatter: true,
    novaMeshFound: true,
    novaMeshHasNoCarve: true,
    novaMeshNotBound: true,
    friendlyCyanBannerMeshFound: true,
    collarHitsSolidGround: true,
    allDestructiblesDisabledOnCrater: true,
    allDestructiblesRestoredOnReset: true,
    enemyBlockedOwnCore: true,
    friendlyDamagedHostileCore: true,
    ragdollSeedDeterministic: true,
    hiddenAfterCollapse: true,
    attachRestoredAfterReset: true,
    fifoCapEvictionOk: true,
    aaShortCircuitZeroRays: true,
    selectBotTargetPrunedRays: true,
    exactHeightParity: true,
    groundCacheSafeAfterWallPurge: true,
    groundCacheSafeAfterWallEvict: true,
    debrisSettled: true,
    settledFloorCallsZero: true,
    verAdvanced: true,
    debrisWokeOnNewCrater: true,
    dropPodsShareGeometries: true,
    rcDisposedOwnedMatsSafely: true,
  })
})

test('hardening WebGL2 invariants (H2, H5, H6): PostFX.prewarmAsync cancellation/dispose hygiene & zero shader errors across Redrock Nova, drop-pod, optic & PostFX shaders', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const threeUrl = '/node_modules/three/build/three.module.js'
    const harnessUrl = '/tests/harness.ts'
    const postUrl = '/src/postfx.ts'
    const sandboxUrl = '/src/sandbox.ts'
    const shadersUrl = '/src/shaders.ts'
    const desertUrl = '/src/desert.ts'
    const viewUrl = '/src/view.ts'

    const T: typeof import('three') = await import(threeUrl)
    const { R }: typeof import('./harness') = await import(harnessUrl)
    const { PostFX }: typeof import('../src/postfx') = await import(postUrl)
    const { Sandbox }: typeof import('../src/sandbox') = await import(sandboxUrl)
    const {
      createDropPodSonarMaterial,
      createDropPodThrusterMaterial,
      createHolographicOpticMaterial,
    }: typeof import('../src/shaders') = await import(shadersUrl)
    const { desert }: typeof import('../src/desert') = await import(desertUrl)
    const { View }: typeof import('../src/view') = await import(viewUrl)

    await R.init()
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 144
    const renderer = new T.WebGLRenderer({ canvas, antialias: false })
    renderer.toneMapping = T.NoToneMapping
    renderer.outputColorSpace = T.SRGBColorSpace
    renderer.autoClear = false

    const scene = new T.Scene()
    const camera = new T.PerspectiveCamera(68, 256 / 144, 0.045, 520)
    const post = new PostFX(renderer)
    post.resize(256, 144, 1, true)
    const dEnv = desert(scene, { highQualityShadows: false, maxShadowSize: 512 })
    const g = new Sandbox(scene, camera)
    const view = new View(g)
    dEnv.bakeSky(renderer, view.scene)

    // H2 + H6: Mount Sector 04 Redrock, prewarm (including novaMesh!), activate carves, render Nova crater + all 6 optic reticles + thruster + sonar!
    g.setMode('stronghold')
    const pre = g.buildGpuPrewarmObjects(true)
    await post.prewarmAsync(scene, camera, view.scene, view.camera, {
      worldExtras: pre.worldExtras,
      depthExtras: pre.depthExtras,
      textures: pre.textures,
      includeWorldScene: true,
      includeViewScene: true,
    })
    pre.dispose()

    // Also render explicit test quads for drop-pod sonar (center UV = 0.5, 0.5), thruster, and all 6 optic reticles
    const shaderTestScene = new T.Scene()
    const shaderTestCam = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
    shaderTestCam.position.set(0, 0, 2)
    const qGeo = new T.PlaneGeometry(2, 2)
    const sonarMat = createDropPodSonarMaterial()
    sonarMat.uniforms.uProgress.value = 0.4
    const thrusterMat = createDropPodThrusterMaterial()
    thrusterMat.uniforms.uThrottle.value = 1.0
    const testMats: InstanceType<typeof T.ShaderMaterial>[] = [sonarMat, thrusterMat]
    for (const kind of ['eotech', 'milDot', 'shotgunRing', 'railCross', 'phaserHex', 'pistolDot'] as const) {
      testMats.push(createHolographicOpticMaterial(kind, 0x4cf4ff, 0x183848))
    }
    const testMesh = new T.Mesh(qGeo, sonarMat)
    shaderTestScene.add(testMesh)

    const gl = renderer.getContext()
    while (gl.getError() !== 0) {}
    for (const mat of testMats) {
      testMesh.material = mat
      renderer.setRenderTarget(null)
      renderer.render(shaderTestScene, shaderTestCam)
    }

    // Activate carves on Redrock & render Nova crater through full PostFX pipeline (lens blood + heat haze + contact shadow)
    const gAny = g as unknown as {
      destruction: { applyCarve: (c: InstanceType<typeof T.Vector3>, r: number, m: 'he' | 'nova') => void }
    }
    gAny.destruction.applyCarve(new T.Vector3(20, 0.5, 10), 3.6, 'he')
    g.sector.craterBase?.('nova')
    g.sync(1)
    g.look(g.renderPosition)
    post.render(scene, camera, view.scene, view.camera, {
      time: 2.5,
      bulletTime: 0.2,
      damage: 0.2,
      lowHealth: 0.1,
      suppression: 0.1,
      shake: 0.1,
      flash: 0.05,
      lensBlood: 0.85,
      lensBloodSeed: 3.1,
      lensBloodSlide: 0.35,
      lensDust: 0.2,
      outdoor: 1,
    })
    const zeroGlErrors = gl.getError() === 0

    // H5: PostFX.prewarmAsync cancellation & dispose() hygiene (no leaked timer or stale-program calls!)
    const fakeProg = {
      isReadyCalls: 0,
      getUniformsCalls: 0,
      isReady() {
        this.isReadyCalls++
        return false
      },
      getUniforms() {
        this.getUniformsCalls++
      },
    }
    const rInfo = renderer.info as unknown as { programs: unknown[] }
    const origPrograms = rInfo.programs
    const origExtGet = renderer.extensions.get.bind(renderer.extensions)
    let cancelledResolved = false
    let noPostCancelPoll = false
    try {
      rInfo.programs = [fakeProg]
      renderer.extensions.get = ((name: string) =>
        name === 'KHR_parallel_shader_compile' ? {} : origExtGet(name)) as typeof renderer.extensions.get

      const p1 = post.prewarmAsync(scene, camera, null, null, {
        includeWorldScene: false,
        includeViewScene: false,
        timeoutMs: 4000,
      })
      const callsBeforeCancel = fakeProg.isReadyCalls
      post.cancelPrewarm()
      await p1
      cancelledResolved = true

      // Start a second prewarm and immediately dispose() -> timer must be cleared and fakeProg never polled again
      const p2 = post.prewarmAsync(scene, camera, null, null, {
        includeWorldScene: false,
        includeViewScene: false,
        timeoutMs: 4000,
      })
      post.dispose()
      await p2
      const callsAtDispose = fakeProg.isReadyCalls
      const uniformsAtDispose = fakeProg.getUniformsCalls
      await new Promise((r) => setTimeout(r, 35))
      noPostCancelPoll =
        callsBeforeCancel >= 1 &&
        fakeProg.isReadyCalls === callsAtDispose &&
        fakeProg.getUniformsCalls === uniformsAtDispose
    } finally {
      rInfo.programs = origPrograms
      renderer.extensions.get = origExtGet
    }

    qGeo.dispose()
    for (const m of testMats) m.dispose()
    renderer.dispose()

    return {
      zeroGlErrors,
      cancelledResolved,
      noPostCancelPoll,
    }
  })

  expect(res).toEqual({
    zeroGlErrors: true,
    cancelledResolved: true,
    noPostCancelPoll: true,
  })
})

test('hardening invariants (H1-H5, H7-H9): Frontier splice/territory/reset/QRF/gunships, plateau craters, nav bounds, drone isolation, audio prewarm & PBR batching', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const artUrl = '/src/art.ts'
    const modelsUrl = '/src/models.ts'
    const audioUrl = '/src/audio.ts'
    const { createSandbox, R, Scene, V }: typeof import('./harness') = await import(harnessUrl)
    const { bake, box, group, lit, matte, metal, polymer }: typeof import('../src/art') = await import(artUrl)
    const { handGrenadeRig, novaDrone }: typeof import('../src/models') = await import(modelsUrl)
    const { AudioFX }: typeof import('../src/audio') = await import(audioUrl)

    const g = await createSandbox()
    const gAny = g as unknown as {
      _botPositions: InstanceType<typeof V>[]
      _botAlives: boolean[]
      _pendingEnemyReinforcementPrune: boolean
      pendingCraterBaseId: string | null
      destruction: {
        records: { floorY: number; cx: number; cz: number; groundRadius: number }[]
        heRubbleGroup: import('three').Group
        applyCarve: (
          c: InstanceType<typeof V>,
          r: number,
          mode: 'he' | 'nova',
          opts?: { heavyRubble?: boolean; mega?: boolean },
        ) => { groundCratered: boolean; floorY: number; groundRadius: number; wallsBreached: number; collapsed: unknown[] }
        resolveTerrainFloorY: (x: number, z: number, refY: number) => number
        isPointCarved: (x: number, y: number, z: number, pad?: number) => boolean
        clearZoneCarvings: (center: InstanceType<typeof V>, radius: number, includeFloors: boolean) => void
        sampleGroundSurface: (x: number, z: number) => { y: number; inCrater: boolean }
      }
      destructibles: {
        barriers: { barrierId: number; baseWorldX: number; baseWorldZ: number; vaporized?: boolean; stage: number; collider: { isEnabled(): boolean } }[]
        glassPanes: { frameDestroyed?: boolean; paneGroup: { visible: boolean } }[]
        fixtures: { broken: boolean; intactMesh: { visible: boolean }; brokenMesh: { visible: boolean }; collider: { isEnabled(): boolean } }[]
        hasActiveSeeThroughGlass: () => boolean
        syncAfterStructuralBlast: (
          center: InstanceType<typeof V>,
          radius: number,
          mode: 'he' | 'nova',
          hasSolid: (x: number, y: number, z: number, pad?: number, incVis?: boolean) => boolean,
          sampleGround: (x: number, z: number) => { y: number; inCrater: boolean },
        ) => { collapsedGlassFrames: unknown[] }
      }
      triggerNovaVaporization: (
        center: InstanceType<typeof V>,
        radius: number,
        opts: { fromPlayer: boolean; fromAirstrike: boolean; mega: boolean; craterBase: boolean },
      ) => void
      freezeBotSolid: (
        b: (typeof g.bots)[number],
        zone: 'torso',
        pt: InstanceType<typeof V>,
        dir: InstanceType<typeof V>,
      ) => void
      handleSubsystemHit: (res: {
        id: string
        baseId?: string
        kind: 'aa_radar' | 'comms' | 'power' | 'core'
        label: string
        hp: number
        maxHp: number
        prevState: 'intact'
        state: 'destroyed'
        justDamaged: boolean
        justDestroyed: boolean
        worldCenter: InstanceType<typeof V>
      }) => void
      executeBaseCratering: (style: 'jdam' | 'nova') => void
      buildMissionBotViews: (useCachedPos?: boolean) => unknown[]
    }

    // ------------------------------------------------------------------
    // H1: Re-entrant spawnTerritoryBaseReserves() never splices this.bots mid-loop
    // ------------------------------------------------------------------
    g.setMode('frontier')
    g.reset()
    g.settings.god = true
    g.settings.hostile = true
    g.settings.enemyReinforcements = 'missions'

    // Mark bot 0 as a dead cleared enemy reinforcement so old splice would shift index 1->0 and skip bot 2
    const b0 = g.bots[0]
    b0.team = 'enemy'
    b0.isReinforcement = true
    b0.anatomy.alive = false
    b0.corpseCleared = true
    b0.body.setEnabled(false)
    b0.collider.setEnabled(false)

    // Place two alive Outpost defenders inside the same Nova blast sphere; outpost reserves not yet activated
    const outpostBase = g.territory.getBase('outpost')!
    const outpostEnemies = g.bots.filter(
      (b) => b.team === 'enemy' && b.anatomy.alive && b.ai.baseId === 'outpost',
    )
    const victimA = outpostEnemies[0]
    const victimB = outpostEnemies[1]
    const blastCenter = new V(outpostBase.spec.center.x, 1.2, outpostBase.spec.center.z)
    victimA.body.setTranslation(new V(blastCenter.x - 1.0, 1.0, blastCenter.z), true)
    victimB.body.setTranslation(new V(blastCenter.x + 1.0, 1.0, blastCenter.z), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    const preLen = g.bots.length
    gAny.triggerNovaVaporization(blastCenter, 5.5, {
      fromPlayer: true,
      fromAirstrike: false,
      mega: false,
      craterBase: false,
    })
    const h1NoMidLoopSplice = g.bots[0] === b0 && g.bots.length > preLen
    const h1BothVictimsVaporized = !victimA.anatomy.alive && !victimB.anatomy.alive
    const h1NewReservesSurvived = g.bots.slice(preLen).every((b) => b.anatomy.alive)
    const h1CachesAligned =
      gAny._botPositions.length === g.bots.length && gAny._botAlives.length === g.bots.length
    // Next tick barrier prunes b0 cleanly
    g.tick()
    const h1PrunedOnTickBarrier = !g.bots.includes(b0) && gAny._botPositions.length === g.bots.length

    // ------------------------------------------------------------------
    // H2a: K-50 Cryo-Stasis kill updates TerritoryController.onBotKilled() in Sector 05
    // H2b: Stale views on Command Core one-shot does NOT prematurely finalize base with live reserves
    // H2c: Repelling final contested counter-raid after Citadel destruction completes theater
    // ------------------------------------------------------------------
    g.reset()
    g.settings.god = true
    const depotBase = g.territory.getBase('depot')!
    const depotDefenders = g.bots.filter(
      (b) => b.team === 'enemy' && b.anatomy.alive && b.ai.baseId === 'depot',
    )
    const cryoVictim = depotDefenders[0]
    const guardsBeforeCryo = g.territory.guardsEliminated
    const depotGuardsBefore = depotBase.guardsEliminated
    cryoVictim.ai.qrfCallTimer = 2.5
    gAny.freezeBotSolid(cryoVictim, 'torso', new V(0, 1, 0), new V(0, 0, -1))
    const h2CryoCounted =
      g.territory.guardsEliminated === guardsBeforeCryo + 1 &&
      depotBase.guardsEliminated === depotGuardsBefore + 1 &&
      cryoVictim.ai.qrfCallTimer === 0

    // Eliminate remaining initial defenders of Valkyrie Relay silently WITHOUT activating reserves, then one-shot its Core
    const valkBase = g.territory.getBase('relay')!
    for (const b of g.bots) {
      if (b.team === 'enemy' && b.ai.baseId === 'relay') {
        b.anatomy.alive = false
        b.corpseCleared = true
        b.body.setEnabled(false)
        b.collider.setEnabled(false)
      }
    }
    const valkCore = g.sector.stronghold!.subsystems.find((s) => s.baseId === 'relay' && s.kind === 'core')!
    gAny.handleSubsystemHit({
      id: valkCore.id,
      baseId: 'relay',
      kind: 'core',
      label: valkCore.label,
      hp: 0,
      maxHp: valkCore.maxHp,
      prevState: 'intact',
      state: 'destroyed',
      justDamaged: false,
      justDestroyed: true,
      worldCenter: valkCore.pos.clone(),
    })
    const h2CoreOneShotNotPremature =
      valkBase.reservesActivated &&
      valkBase.status === 'core_destroyed' &&
      g.bots.some((b) => b.team === 'enemy' && b.anatomy.alive && b.ai.baseId === 'relay')

    // Raid-repel completion soft-lock test: capture Outpost, Relay, Depot; trigger raid on Outpost; crater Citadel; repel raid
    g.reset()
    g.settings.god = true
    for (const id of ['outpost', 'relay', 'depot']) {
      const b = g.territory.getBase(id)!
      b.status = 'captured'
      b.ownership = 'friendly'
      b.captureState = 'captured'
      b.captureProgress = 1
      g.sector.setBaseOwnershipAt?.(id, 'friendly')
    }
    const raidStarted = g.territory.triggerCounterRaid(g.sector, 'outpost') !== null
    const opBase = g.territory.getBase('outpost')!
    opBase.raidGraceTimer = 0
    g.territory.onBaseCratered('citadel', 'jdam', g.sector)
    const notCompletedDuringRaid = !g.territory.completed && opBase.status === 'contested'
    // No living raiders & no inbound gunship -> tick repels raid and MUST complete theater!
    g.tick()
    const h2RaidRepelCompletesTheater =
      raidStarted && notCompletedDuringRaid && opBase.status === 'captured' && g.territory.completed

    // ------------------------------------------------------------------
    // H3: Elevated-plateau crater-in-crater + disabled Nova cutout guard + CPU isPointCarved parity
    // ------------------------------------------------------------------
    g.reset()
    g.settings.god = true
    const vp = new V(-74, 3.25, -4)
    const carve1 = gAny.destruction.applyCarve(vp, 4.4, 'he')
    const bowlAfter1 = gAny.destruction.sampleGroundSurface(vp.x, vp.z)
    // Second blast lands deep inside crater bowl (y < 3.2 - 0.75)
    const deepPt = new V(vp.x + 0.4, Math.min(2.1, bowlAfter1.y + 0.1), vp.z)
    const carve2 = gAny.destruction.applyCarve(deepPt, 4.0, 'he')
    const buriedZeroRecords = gAny.destruction.records.filter(
      (r) => r.floorY < 0.15 && Math.hypot(r.cx - vp.x, r.cz - vp.z) < 8,
    ).length
    const rubbleFloorY = gAny.destruction.resolveTerrainFloorY(deepPt.x, deepPt.z, deepPt.y)
    const bowlNotCarved = !gAny.destruction.isPointCarved(vp.x, bowlAfter1.y + 0.02, vp.z, 0.02)
    const valleyNotCarved = !gAny.destruction.isPointCarved(vp.x, 0.02, vp.z, 0.02)
    // Crater Valkyrie Relay via Nova (disabling plateau centerFloorCollider) and verify follow-up carve does not punch y=0 floor
    gAny.pendingCraterBaseId = 'relay'
    gAny.executeBaseCratering('nova')
    const postMegaCarve = gAny.destruction.applyCarve(new V(-74, 0.6, -4), 3.6, 'he')
    const h3ElevatedPlateauHardened =
      carve1.groundCratered &&
      Math.abs(carve1.floorY - 3.2) < 0.1 &&
      carve2.groundCratered &&
      Math.abs(carve2.floorY - 3.2) < 0.1 &&
      buriedZeroRecords === 0 &&
      Math.abs(rubbleFloorY - 3.2) < 0.1 &&
      bowlNotCarved &&
      valleyNotCarved &&
      !postMegaCarve.groundCratered

    // ------------------------------------------------------------------
    // H4: Uncratered Sector 05 reset hygiene + Citadel fixtures/barriers/phantom glass + JDAM wall rebar
    // ------------------------------------------------------------------
    g.reset()
    g.settings.god = true
    // Capture & alarm Outpost WITHOUT cratering any base, then reset()
    g.sector.setBaseOwnershipAt?.('outpost', 'friendly')
    g.sector.setBaseAlarmAt?.('outpost', true)
    g.sector.setBaseRaidVisualAt?.('outpost', true)
    const armoryPos = g.territory.getBase('outpost')!.spec.resupplyPos
    // Verify solid resupply collider exists when friendly, then vanishes on uncratered reset()
    g.reset()
    let armoryColliderStillHit = false
    const rayHitAfterReset = g.world.castRay(
      new R.Ray(
        { x: armoryPos.x, y: armoryPos.y + 0.6, z: armoryPos.z + 2.5 },
        { x: 0, y: 0, z: -1 },
      ),
      3.5,
      true,
    )
    if (rayHitAfterReset && rayHitAfterReset.timeOfImpact < 2.6) armoryColliderStillHit = true
    const h4ResetClearsUncratered = !armoryColliderStillHit

    // Breach a Citadel wall to spawn wall-mounted rebar, then crater Citadel via JDAM
    const citCenter = g.territory.getBase('citadel')!.spec.center
    gAny.destruction.applyCarve(new V(-22, 2.2, -76), 3.0, 'he')
    gAny.pendingCraterBaseId = 'citadel'
    gAny.executeBaseCratering('jdam')
    const h4FixturesCleared = gAny.destructibles.fixtures.every(
      (f) => f.broken && !f.intactMesh.visible && !f.brokenMesh.visible && !f.collider.isEnabled(),
    )
    const h4GlassCleared =
      !gAny.destructibles.hasActiveSeeThroughGlass() &&
      gAny.destructibles.glassPanes.every((p) => p.frameDestroyed && !p.paneGroup.visible)
    // Distant blast at Dustgate Outpost must emit ZERO phantom collapsedGlassFrames over Citadel
    const distantSync = gAny.destructibles.syncAfterStructuralBlast(
      new V(0, 1.5, 72),
      4.0,
      'he',
      () => false,
      (x, z) => gAny.destruction.sampleGroundSurface(x, z),
    )
    const h4NoPhantomGlassVfx = distantSync.collapsedGlassFrames.length === 0
    // Citadel interior barriers (10..13) disabled; outside highway barriers (0,1,8,9) still intact
    const h4BarriersScoped =
      gAny.destructibles.barriers
        .filter((s) => s.barrierId >= 10 && s.barrierId <= 13)
        .every((s) => s.vaporized && !s.collider.isEnabled()) &&
      gAny.destructibles.barriers
        .filter((s) => s.barrierId === 0 || s.barrierId === 8)
        .every((s) => !s.vaporized && s.collider.isEnabled())
    // Zero floating wall-anchored rebar remaining inside Citadel's zone after JDAM clearZoneCarvings(..., false)
    const remainingCitadelWallRebar = gAny.destruction.heRubbleGroup.children.filter((ch) => {
      if (!ch.userData.onBaseWall && !ch.userData.hasWallAnchors) return false
      return ch.children.some((piece) => {
        const anchor = piece.userData.wallAnchor as { x: number; z: number } | undefined
        if (!anchor) return false
        return Math.hypot(anchor.x - citCenter.x, anchor.z - citCenter.z) <= 44 + 6
      })
    }).length
    const h4WallRebarCleared = remainingCitadelWallRebar === 0

    // ------------------------------------------------------------------
    // H5: QRF caller paralysis fix, comms prep-beacon cancel & gunship pool hijack protection
    // ------------------------------------------------------------------
    g.reset()
    g.settings.god = true
    g.settings.hostile = true
    g.settings.enemyReinforcements = 'missions'
    const relayCallerIdx = g.bots.findIndex((b) => b.team === 'enemy' && b.anatomy.alive && b.ai.baseId === 'relay')
    const relayCaller = g.bots[relayCallerIdx]
    g.territory.qrfCallerBotIdx = relayCallerIdx
    g.territory.qrfCallerBaseId = 'relay'
    g.territory.qrfCallRemaining = 2.8
    relayCaller.ai.qrfCallTimer = 2.8
    g.reinforcements.updateQrfPrepBeacon(new V(-74, 3.2, -4), 0.15)
    const reinfAny = g.reinforcements as unknown as {
      flare: { active: boolean }
      prepBeacon: { active: boolean }
      gunships: { lz: InstanceType<typeof V>; phase: string; troopers: unknown[] }[]
    }
    const valkComms = g.sector.stronghold!.subsystems.find(
      (s) => s.baseId === 'relay' && s.kind === 'comms',
    )!
    gAny.handleSubsystemHit({
      id: valkComms.id,
      baseId: 'relay',
      kind: 'comms',
      label: valkComms.label,
      hp: 0,
      maxHp: valkComms.maxHp,
      prevState: 'intact',
      state: 'destroyed',
      justDamaged: false,
      justDestroyed: true,
      worldCenter: valkComms.pos.clone(),
    })
    const h5CommsCancelledFlare =
      relayCaller.ai.qrfCallTimer === 0 &&
      g.territory.qrfCallerBotIdx === -1 &&
      !reinfAny.prepBeacon.active

    // Toggle QRF off mid-call -> caller released, prep beacon cancelled, zero false intercept count
    const outCallerIdx = g.bots.findIndex((b) => b.team === 'enemy' && b.anatomy.alive && b.ai.baseId === 'outpost')
    const outCaller = g.bots[outCallerIdx]
    g.territory.qrfCallerBotIdx = outCallerIdx
    g.territory.qrfCallerBaseId = 'outpost'
    g.territory.qrfCallRemaining = 2.5
    outCaller.ai.qrfCallTimer = 2.5
    g.reinforcements.updateQrfPrepBeacon(new V(0, 0, 72), 0.25)
    const interceptsBefore = g.territory.qrfIntercepts
    g.settings.enemyReinforcements = 'off'
    g.tick()
    const h5ToggleOffUnstuck =
      outCaller.ai.qrfCallTimer === 0 &&
      g.territory.qrfCallerBotIdx === -1 &&
      !reinfAny.prepBeacon.active &&
      g.territory.qrfIntercepts === interceptsBefore

    // Same-tick capture-abort on Base A + new QRF start on Base B must NOT extinguish Base B's fresh prep beacon!
    g.settings.enemyReinforcements = 'missions'
    const outCapBase = g.territory.getBase('outpost')!
    const depBase = g.territory.getBase('depot')!
    outCapBase.captureState = 'capturing'
    outCapBase.status = 'capturing'
    outCapBase.captureProgress = 0.999
    outCapBase.counterAttackTriggered = true
    g.player.setTranslation(new V(outCapBase.spec.corePos.x, outCapBase.spec.corePos.y + 1.0, outCapBase.spec.corePos.z), true)
    g.territory.qrfCallerBotIdx = outCallerIdx
    g.territory.qrfCallerBaseId = 'outpost'
    g.territory.qrfCallRemaining = 2.5
    outCaller.ai.qrfCallTimer = 2.5
    g.reinforcements.updateQrfPrepBeacon(new V(0, 0, 72), 0.25)
    // Make Depot alerted & eligible with a nearby friendly so Section 3 starts Depot's QRF on the exact same tick
    depBase.alerted = true
    depBase.qrfCooldown = 0
    depBase.baseLost = false
    const depEnemies = g.bots.filter((b) => b.team === 'enemy' && b.anatomy.alive && b.ai.baseId === 'depot')
    for (let i = 1; i < depEnemies.length; i++) {
      depEnemies[i].anatomy.alive = false
      depEnemies[i].body.setEnabled(false)
      depEnemies[i].collider.setEnabled(false)
    }
    g.addBot(depBase.spec.center.x + 2, depBase.spec.center.z, 'rifleman', g.bots.length, {
      team: 'friendly',
      isReinforcement: true,
    })
    g.tick()
    const h5SameTickAbortThenStartKeepsFlare =
      outCaller.ai.qrfCallTimer === 0 &&
      g.territory.qrfCallerBaseId === 'depot' &&
      reinfAny.prepBeacon.active &&
      !reinfAny.flare.active
    // Clear Depot QRF caller cleanly before gunship pool test
    g.reinforcements.clearQrfPrepBeacon()
    g.territory.qrfCallerBotIdx = -1
    g.territory.qrfCallerBaseId = null
    g.territory.qrfCallRemaining = 0

    // Gunship pool protection: fill both slots, verify 3rd dispatch & counter-raid reject cleanly
    g.settings.enemyReinforcements = 'missions'
    const opSt = g.territory.getBase('outpost')!
    opSt.status = 'captured'
    opSt.ownership = 'friendly'
    const ship1Ok = g.callEnemyQrf({ roles: ['rifleman', 'heavy'], baseId: 'depot' })
    const ship2Ok = g.callEnemyQrf({ roles: ['recon', 'medic'], baseId: 'citadel' })
    const gunshipsArr = reinfAny.gunships
    const ship0LzSnap = gunshipsArr[0].lz.clone()
    const ship0TroopersSnap = gunshipsArr[0].troopers.length
    const ship3Blocked = !g.callEnemyQrf({ roles: ['rifleman', 'heavy'], baseId: 'citadel' })
    const raidBlocked = !g.triggerTerritoryCounterRaid('outpost')
    const h5GunshipProtected =
      ship1Ok &&
      ship2Ok &&
      ship3Blocked &&
      raidBlocked &&
      opSt.status === 'captured' &&
      gunshipsArr[0].lz.distanceTo(ship0LzSnap) < 1e-6 &&
      gunshipsArr[0].troopers.length === ship0TroopersSnap

    // ------------------------------------------------------------------
    // H7: Redrock threat-map OOB bounds + Vault permanent extraBlockedFn cliff preservation
    // ------------------------------------------------------------------
    g.setMode('stronghold')
    g.reset()
    const navAny = g.nav as unknown as {
      dimX: number
      dimZ: number
      cellSize: number
      minX: number
      maxX: number
      exposure: Float32Array
      blocked: Uint8Array
      opaqueHeight: Float32Array
      toCellX: (x: number) => number
      toCellZ: (z: number) => number
    }
    const h7RedrockGridCoversMaxX = navAny.minX + navAny.dimX * navAny.cellSize >= navAny.maxX - 1e-6
    g.nav.updateThreatMap(62, 1.5, -10, 1, 0)
    let h7ThreatMapFinite = true
    for (let i = 0; i < navAny.exposure.length; i++) {
      if (!Number.isFinite(navAny.exposure[i])) {
        h7ThreatMapFinite = false
        break
      }
    }

    g.setMode('airstrike')
    g.reset()
    const vNav = g.nav as unknown as {
      dimX: number
      blocked: Uint8Array
      toCellX: (x: number) => number
      toCellZ: (z: number) => number
    }
    // Overlook sandstone cliff edge (|x| > 22.5, z >= 31) is permanently blocked by extraBlockedFn
    const cliffX = 24.0
    const cliffZ = 36.0
    const cliffIdx = vNav.toCellZ(cliffZ) * vNav.dimX + vNav.toCellX(cliffX)
    const cliffBlockedBefore = vNav.blocked[cliffIdx] === 1
    g.nav.carveBlastOpening(new V(cliffX, 4.2, cliffZ), 5.0)
    const h7CliffPermanentBlocked = cliffBlockedBefore && vNav.blocked[cliffIdx] === 1

    // ------------------------------------------------------------------
    // H8: Drone/designator SpriteMaterial isolation + pool geo sharing + audio baselinePrewarmSeeded reset
    // ------------------------------------------------------------------
    const fxAny = g.fx as unknown as {
      novaDronePool: {
        root: import('three').Group
        halo: import('three').Sprite
        noseGlow: import('three').Sprite
      }[]
      acquireNovaDrone: (payload: 'nova' | 'he') => {
        halo: import('three').Sprite
        noseGlow: import('three').Sprite
      } | null
      releaseNovaDrone: (slot: unknown) => void
    }
    const d0 = fxAny.novaDronePool[0]
    const d1 = fxAny.novaDronePool[1]
    const heavyDrone = novaDrone(true)
    const handRig = handGrenadeRig()
    const d0Meshes: import('three').Mesh[] = []
    const d1Meshes: import('three').Mesh[] = []
    d0.root.traverse((o) => {
      if ((o as import('three').Mesh).isMesh) d0Meshes.push(o as import('three').Mesh)
    })
    d1.root.traverse((o) => {
      if ((o as import('three').Mesh).isMesh) d1Meshes.push(o as import('three').Mesh)
    })
    const h8SharedGeos =
      d0Meshes.length > 0 &&
      d0Meshes.length === d1Meshes.length &&
      d0Meshes.every((m, idx) => m.geometry === d1Meshes[idx].geometry && m.geometry.userData?.shared === true)
    const h8DistinctGlowMats =
      d0.halo.material !== d1.halo.material &&
      d0.halo.material !== heavyDrone.halo.material &&
      d0.halo.material !== handRig.novaGlow.material &&
      d0.noseGlow.material !== d1.noseGlow.material
    const novaSlot = fxAny.acquireNovaDrone('nova')!
    const heSlot = fxAny.acquireNovaDrone('he')!
    const novaHaloHex = (novaSlot.halo.material as import('three').SpriteMaterial).color.getHex()
    const heHaloHex = (heSlot.halo.material as import('three').SpriteMaterial).color.getHex()
    const h8NoCrossContamination = novaHaloHex === 0x62f4ff && heHaloHex === 0xff7818
    fxAny.releaseNovaDrone(novaSlot)
    fxAny.releaseNovaDrone(heSlot)

    const audioTest = new AudioFX()
    const audioAny = audioTest as unknown as {
      baselinePrewarmSeeded: boolean
      idlePrewarmQueue: (() => void)[]
      clearPrewarmQueue: () => void
    }
    audioAny.baselinePrewarmSeeded = true
    audioAny.idlePrewarmQueue.push(() => {})
    audioAny.clearPrewarmQueue()
    const h8AudioPrewarmReset =
      !(audioAny.baselinePrewarmSeeded as boolean) && audioAny.idlePrewarmQueue.length === 0

    // ------------------------------------------------------------------
    // H9: bake() PBR vertex-color draw-call batching + turret sorted LOS raycast pruning
    // ------------------------------------------------------------------
    const bakeGrp = group(new Scene())
    box(bakeGrp, matte(0x887766), 0, 0, 0, 1, 1, 1)
    box(bakeGrp, matte(0x445566), 2, 0, 0, 1, 1, 1)
    box(bakeGrp, metal(0xaaaaaa, 0.35), 4, 0, 0, 1, 1, 1)
    box(bakeGrp, metal(0x333333, 0.35), 6, 0, 0, 1, 1, 1)
    box(bakeGrp, polymer(0x222222, 0.45), 8, 0, 0, 1, 1, 1)
    box(bakeGrp, polymer(0x777777, 0.45), 10, 0, 0, 1, 1, 1)
    box(bakeGrp, lit(0x32b8e8, 0.8), 12, 0, 0, 1, 1, 1)
    bake(bakeGrp)
    let batchedCount = 0
    let vertexColorMeshes = 0
    bakeGrp.traverse((o: import('three').Object3D) => {
      const m = o as import('three').Mesh
      if (m.isMesh) {
        batchedCount++
        if ((m.material as import('three').MeshStandardMaterial).vertexColors) vertexColorMeshes++
      }
    })
    // 6 PBR meshes (3 kinds × 2 colors) merge into 3 batched meshes + 1 unbatched emissive mesh = 4 total!
    const h9BakePbrBatchingActive = batchedCount === 4 && vertexColorMeshes === 3

    // Verify StrongholdSystem turret LOS pruning + exact distance-tie index ordering
    g.setMode('stronghold')
    g.reset()
    const sh = g.sector.stronghold!
    const t0 = sh.turrets[0]
    t0.empTimer = 0
    t0.destroyed = false
    const tx = t0.pos.x
    const ty = t0.pos.y + 1.24
    const tz = t0.pos.z
    // Candidate 0 is far (30m), Candidate 1 is close (10m), Candidate 2 ties Candidate 1 at exact 10m (must win tie!)
    const mockCands = [
      { isPlayer: false, botIndex: 10, team: 'friendly' as const, pos: new V(tx, ty, tz + 30), aimPos: new V(tx, ty, tz + 30) },
      { isPlayer: false, botIndex: 11, team: 'friendly' as const, pos: new V(tx + 10, ty, tz), aimPos: new V(tx + 10, ty, tz) },
      { isPlayer: false, botIndex: 12, team: 'friendly' as const, pos: new V(tx - 10, ty, tz), aimPos: new V(tx - 10, ty, tz) },
    ]
    let t0LosCalls = 0
    sh.update(
      0.016,
      1.0,
      true,
      mockCands,
      (from) => {
        if (Math.hypot(from.x - tx, from.z - tz) < 0.1) t0LosCalls++
        return true
      },
      g.fx,
    )
    const h9TurretPrunedAndTieExact = t0LosCalls === 1 && t0.targetKey === 'bot:12'

    return {
      h1NoMidLoopSplice,
      h1BothVictimsVaporized,
      h1NewReservesSurvived,
      h1CachesAligned,
      h1PrunedOnTickBarrier,
      h2CryoCounted,
      h2CoreOneShotNotPremature,
      h2RaidRepelCompletesTheater,
      h3ElevatedPlateauHardened,
      h4ResetClearsUncratered,
      h4FixturesCleared,
      h4GlassCleared,
      h4NoPhantomGlassVfx,
      h4BarriersScoped,
      h4WallRebarCleared,
      h5CommsCancelledFlare,
      h5ToggleOffUnstuck,
      h5SameTickAbortThenStartKeepsFlare,
      h5GunshipProtected,
      h7RedrockGridCoversMaxX,
      h7ThreatMapFinite,
      h7CliffPermanentBlocked,
      h8SharedGeos,
      h8DistinctGlowMats,
      h8NoCrossContamination,
      h8AudioPrewarmReset,
      h9BakePbrBatchingActive,
      h9TurretPrunedAndTieExact,
    }
  })

  expect(res).toEqual({
    h1NoMidLoopSplice: true,
    h1BothVictimsVaporized: true,
    h1NewReservesSurvived: true,
    h1CachesAligned: true,
    h1PrunedOnTickBarrier: true,
    h2CryoCounted: true,
    h2CoreOneShotNotPremature: true,
    h2RaidRepelCompletesTheater: true,
    h3ElevatedPlateauHardened: true,
    h4ResetClearsUncratered: true,
    h4FixturesCleared: true,
    h4GlassCleared: true,
    h4NoPhantomGlassVfx: true,
    h4BarriersScoped: true,
    h4WallRebarCleared: true,
    h5CommsCancelledFlare: true,
    h5ToggleOffUnstuck: true,
    h5SameTickAbortThenStartKeepsFlare: true,
    h5GunshipProtected: true,
    h7RedrockGridCoversMaxX: true,
    h7ThreatMapFinite: true,
    h7CliffPermanentBlocked: true,
    h8SharedGeos: true,
    h8DistinctGlowMats: true,
    h8NoCrossContamination: true,
    h8AudioPrewarmReset: true,
    h9BakePbrBatchingActive: true,
    h9TurretPrunedAndTieExact: true,
  })
})

test('hardening invariants (H1, H3-H10): reinforcePrime release/LZ validation, contested territory, Nova/Cryo attribution, visualOnly crater cleanup, same-tick floor probe, ruins noCarve, HDR Inf guards & nav barrier index', async ({
  page,
}) => {
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const postfxUrl = '/src/postfx.ts'
    const threeUrl = '/node_modules/three/build/three.module.js'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { PostFX }: typeof import('../src/postfx') = await import(postfxUrl)
    const T: typeof import('three') = await import(threeUrl)

    const g = await createSandbox()
    const gAny = g as unknown as {
      reinforcePrime: { holdTime: number } | null
      effectsReset: () => void
      vaporizeBot: (b: (typeof g.bots)[number], pos: InstanceType<typeof V>, fromAirstrike: boolean) => void
      freezeBotSolid: (
        b: (typeof g.bots)[number],
        zone: 'torso',
        pt: InstanceType<typeof V>,
        dir: InstanceType<typeof V>,
      ) => void
      handleSubsystemHit: (res: {
        id: string
        baseId?: string
        kind: 'aa_radar' | 'comms' | 'power' | 'core'
        label: string
        hp: number
        maxHp: number
        prevState: 'intact'
        state: 'destroyed'
        justDamaged: boolean
        justDestroyed: boolean
        worldCenter: InstanceType<typeof V>
      }) => void
      executeBaseCratering: (style: 'jdam' | 'nova') => void
      probeStaticFloor: (
        x: number,
        y: number,
        z: number,
        maxDist?: number,
      ) => { point: InstanceType<typeof V>; normal: InstanceType<typeof V> } | null
      hasDropClearSky: (x: number, y: number, z: number) => boolean
      addBot: (
        x: number,
        z: number,
        role: 'rifleman' | 'heavy',
        slot: number,
        opts?: { team?: 'friendly' | 'enemy'; isReinforcement?: boolean; y?: number },
      ) => void
      destruction: {
        boxes: {
          isBase?: boolean
          isFloor?: boolean
          visualOnly?: boolean
          craterRemoved: boolean
          x: number
          y: number
          z: number
        }[]
        collapses: { isBase: boolean }[]
        sectorBindings: { mesh: import('three').Mesh; floorOnly: boolean }[]
        heRubbleGroup: import('three').Group
        hasPendingFloorSync: () => boolean
        applyCarve: (
          c: InstanceType<typeof V>,
          r: number,
          mode: 'he' | 'nova',
        ) => { groundCratered: boolean; floorY: number; groundRadius: number; wallsBreached: number; collapsed: unknown[] }
        sampleGroundSurface: (x: number, z: number, baseY?: number) => { y: number; ny: number; inside: boolean }
        hasSolidSupportAt: (x: number, y: number, z: number, pad?: number, includeVisualOnly?: boolean) => boolean
      }
      reinforcements: {
        preview: { active: boolean; valid: boolean }
        previewGroup: { visible: boolean }
        friendlyDropsCalled: number
      }
    }

    // ------------------------------------------------------------------
    // H1: Sandbox.release() and effectsReset() cancel active reinforcePrime & hide drop preview
    // ------------------------------------------------------------------
    g.setMode('sandbox')
    g.reset()
    g.settings.hostile = false
    g.key('KeyX')
    for (let i = 0; i < 4; i++) g.tick()
    const h1PrimedBeforeRelease = gAny.reinforcePrime !== null && gAny.reinforcements.preview.active
    g.release()
    const h1ClearedOnRelease =
      gAny.reinforcePrime === null &&
      !gAny.reinforcements.preview.active &&
      !gAny.reinforcements.previewGroup.visible
    for (let i = 0; i < 5; i++) g.tick()
    const h1NoPhantomDropOnResume =
      gAny.reinforcements.friendlyDropsCalled === 0 && !g.settings.hostile

    g.key('KeyX')
    for (let i = 0; i < 4; i++) g.tick()
    gAny.effectsReset()
    const h1ClearedOnEffectsReset =
      gAny.reinforcePrime === null &&
      !gAny.reinforcements.preview.active &&
      !gAny.reinforcements.previewGroup.visible
    for (let i = 0; i < 5; i++) g.tick()
    const h1NoPhantomDropAfterEffectsReset =
      gAny.reinforcements.friendlyDropsCalled === 0 && !g.settings.hostile

    // ------------------------------------------------------------------
    // H3: TerritoryController guards 'contested' bases during counter-raids
    // ------------------------------------------------------------------
    g.setMode('frontier')
    g.reset()
    g.settings.god = true
    g.settings.hostile = true
    const outpost = g.territory.getBase('outpost')!
    // Capture Dustgate Outpost cleanly first
    outpost.status = 'captured'
    outpost.ownership = 'friendly'
    outpost.captureState = 'captured'
    outpost.captureProgress = 1
    outpost.alerted = false
    const raidStarted = g.triggerTerritoryCounterRaid('outpost')
    const suppliesBefore = g.territory.warSupplies
    const nearestHostileWhileContested = g.territory.findNearestHostileBase(outpost.spec.center)
    // Blast friendly core to 0 HP during active counter-raid
    gAny.handleSubsystemHit({
      id: 'outpost_core',
      baseId: 'outpost',
      kind: 'core',
      label: 'OUTPOST CORE',
      hp: 0,
      maxHp: 500,
      prevState: 'intact',
      state: 'destroyed',
      justDamaged: true,
      justDestroyed: true,
      worldCenter: outpost.spec.corePos.clone(),
    })
    const views = g.bots.map((b, index) => ({
      index,
      alive: b.anatomy.alive,
      team: b.team,
      pos: b.body.translation() as unknown as InstanceType<typeof V>,
      ai: b.ai,
      isHvt: b.ai.isHvt,
    }))
    const alertRes = g.territory.alertBase('outpost', outpost.spec.center, views as never, g.sector)
    const outpostNow = g.territory.getBase('outpost')!
    const h3ContestedProtected =
      raidStarted &&
      (outpostNow.status as string) === 'contested' &&
      outpostNow.underRaid &&
      !outpostNow.alerted &&
      !alertRes.newlyAlerted &&
      !alertRes.spawnReserves &&
      g.territory.warSupplies === suppliesBefore &&
      nearestHostileWhileContested?.spec.id !== 'outpost'

    // ------------------------------------------------------------------
    // H4: callFriendlyReinforcements validates LZ BEFORE trimming allies or toggling hostile
    // ------------------------------------------------------------------
    g.setMode('stronghold')
    g.reset()
    g.settings.god = true
    g.settings.reinforcementSize = 4
    // Populate 24 living friendly troops (cap = 24)
    for (let i = 0; i < 24; i++) {
      gAny.addBot(-12 + (i % 6) * 4, 30 + Math.floor(i / 6) * 4, 'rifleman', g.bots.length, {
        team: 'friendly',
        isReinforcement: true,
      })
    }
    const friendlyBeforeBlockedDrop = g.activeFriendlyCount()
    // Aim dead center of Redrock's 56m AA Radar umbrella (>24m from clear sky -> invalid LZ)
    const blockedRes = g.callFriendlyReinforcements(new V(0, 0, -56))
    const h4NoAlliesTrimmedOnFailedDrop =
      friendlyBeforeBlockedDrop === 24 && !blockedRes && g.activeFriendlyCount() === 24

    // Also confirm Sandbox does NOT flip hostile when LZ is blocked
    g.setMode('sandbox')
    g.reset()
    g.settings.hostile = false
    const origSky = gAny.hasDropClearSky.bind(g)
    gAny.hasDropClearSky = () => false
    const sandboxBlocked = g.callFriendlyReinforcements(new V(0, 0, -10))
    gAny.hasDropClearSky = origSky
    const h4SandboxStaysPassiveOnFailedDrop = !sandboxBlocked && !g.settings.hostile

    // ------------------------------------------------------------------
    // H5: vaporizeBot & freezeBotSolid preserve friendly/reinforcement invariants & kill attribution
    // ------------------------------------------------------------------
    g.setMode('sandbox')
    g.reset()
    g.settings.respawn = true
    g.settings.respawnTime = 1.0
    g.settings.friendlyFire = true
    gAny.addBot(-4, -8, 'rifleman', g.bots.length, { team: 'friendly', isReinforcement: true })
    const allyVap = g.bots[g.bots.length - 1]
    gAny.addBot(0, -8, 'rifleman', g.bots.length, { team: 'friendly', isReinforcement: true })
    const allyCryo = g.bots[g.bots.length - 1]
    gAny.addBot(4, -8, 'rifleman', g.bots.length, { team: 'enemy', isReinforcement: true })
    const enemyReinf = g.bots[g.bots.length - 1]

    gAny.vaporizeBot(allyVap, new V(-4, 1, -8), false)
    const h5AllyVapOk =
      allyVap.hp === 0 &&
      !Number.isFinite(allyVap.dead) &&
      g.friendlyCasualties === 1 &&
      g.kills === 0 &&
      g.novaVaporizations === 0

    gAny.freezeBotSolid(allyCryo, 'torso', new V(0, 1.2, -8), new V(0, 0, -1))
    const h5AllyCryoOk =
      allyCryo.hp === 0 &&
      !Number.isFinite(allyCryo.dead) &&
      g.friendlyCasualties === 2 &&
      g.kills === 0

    gAny.vaporizeBot(enemyReinf, new V(4, 1, -8), false)
    const h5EnemyReinfOk =
      enemyReinf.hp === 0 &&
      !Number.isFinite(enemyReinf.dead) &&
      g.kills === 1 &&
      g.novaVaporizations === 1

    // Frontier friendly vaporization must not inflate territory.guardsEliminated
    g.setMode('frontier')
    g.reset()
    gAny.addBot(0, 72, 'rifleman', g.bots.length, { team: 'friendly', isReinforcement: true })
    const frontierAlly = g.bots[g.bots.length - 1]
    const guardsBefore = g.territory.guardsEliminated
    gAny.vaporizeBot(frontierAlly, new V(0, 1, 72), true)
    const h5FrontierAllyNotCountedAsGuard =
      g.territory.guardsEliminated === guardsBefore && g.friendlyCasualties === 1

    // ------------------------------------------------------------------
    // H6 & H8: visualOnly base boxes marked craterRemoved after craterBase() & ruinsRoot noCarve = true
    // ------------------------------------------------------------------
    const collectNewlyVisibleMeshes = (trigger: () => void): import('three').Mesh[] => {
      const hiddenBefore = new Set<import('three').Mesh>()
      const isHierarchyVisible = (obj: import('three').Object3D): boolean => {
        let cur: import('three').Object3D | null = obj
        while (cur) {
          if (!cur.visible) return false
          cur = cur.parent
        }
        return true
      }
      g.sector.root.traverse((o) => {
        const m = o as import('three').Mesh
        if (m.isMesh && !isHierarchyVisible(m)) hiddenBefore.add(m)
      })
      trigger()
      const revealed: import('three').Mesh[] = []
      for (const m of hiddenBefore) {
        if (isHierarchyVisible(m)) revealed.push(m)
      }
      return revealed
    }

    g.setMode('stronghold')
    g.reset()
    // H8: check Redrock JDAM ruins: 3D ruin stubs/rubble have noCarve (unbound), while flat ground ring has carveFloorOnly (bound floorOnly)
    const redrockBindMap = new Map(gAny.destruction.sectorBindings.map((b) => [b.mesh, b]))
    const redrockRevealedRuins = collectNewlyVisibleMeshes(() => g.sector.craterBase?.('jdam'))
    const redrockNoCarveCount = redrockRevealedRuins.filter((m) => !!m.userData.noCarve && !redrockBindMap.has(m)).length
    const redrockFloorRingCount = redrockRevealedRuins.filter(
      (m) => !!m.userData.carveFloorOnly && redrockBindMap.get(m)?.floorOnly === true,
    ).length
    const redrockRuinsCheck =
      redrockNoCarveCount > 0 &&
      redrockFloorRingCount === 1 &&
      redrockNoCarveCount + redrockFloorRingCount === redrockRevealedRuins.length

    // H6: Nova-crater Redrock, then detonate an HE carve outside the base — zero phantom visualOnly collapses!
    g.reset()
    gAny.executeBaseCratering('nova')
    const collapsesAfterNova = gAny.destruction.collapses.filter((c) => c.isBase).length
    const mullionSupportAfterNova = gAny.destruction.hasSolidSupportAt(-16.0, 1.9, -56.0, 0.1, true)
    const extCarve = gAny.destruction.applyCarve(new V(0, 0.35, 34), 3.6, 'he')
    const collapsesAfterExtCarve = gAny.destruction.collapses.filter((c) => c.isBase).length
    g.reset()
    const allResetClearedCraterRemoved = gAny.destruction.boxes.every((b) => !b.craterRemoved)
    const h6VisualOnlyCraterCleanup =
      collapsesAfterNova === 0 &&
      !mullionSupportAfterNova &&
      extCarve.collapsed.length === 0 &&
      collapsesAfterExtCarve === 0 &&
      allResetClearedCraterRemoved

    // Also check Frontier JDAM ruins across all 4 bases: 3D ruin stubs/rubble noCarve + 4 flat ground rings carveFloorOnly
    g.setMode('frontier')
    g.reset()
    const frontierBindMap = new Map(gAny.destruction.sectorBindings.map((b) => [b.mesh, b]))
    const frontierRevealedRuins = collectNewlyVisibleMeshes(() => {
      g.sector.craterBaseAt?.('outpost', 'jdam')
      g.sector.craterBaseAt?.('relay', 'jdam')
      g.sector.craterBaseAt?.('depot', 'jdam')
      g.sector.craterBaseAt?.('citadel', 'jdam')
    })
    const frontierNoCarveCount = frontierRevealedRuins.filter((m) => !!m.userData.noCarve && !frontierBindMap.has(m)).length
    const frontierFloorRingCount = frontierRevealedRuins.filter(
      (m) => !!m.userData.carveFloorOnly && frontierBindMap.get(m)?.floorOnly === true,
    ).length
    const frontierRuinsCheck =
      frontierNoCarveCount >= 4 &&
      frontierFloorRingCount === 4 &&
      frontierNoCarveCount + frontierFloorRingCount === frontierRevealedRuins.length
    const h8RuinsNoCarve = redrockRuinsCheck && frontierRuinsCheck

    // ------------------------------------------------------------------
    // H7: Same-tick probeStaticFloor bridges Rapier broadphase blind spot on flat AND raised plateaus
    // ------------------------------------------------------------------
    g.setMode('frontier')
    g.reset()
    // 1. Flat ground carve (without calling g.tick() / world.step())
    gAny.destruction.applyCarve(new V(0, 0.35, 110), 3.8, 'he')
    const h7PendingFlagSet = gAny.destruction.hasPendingFloorSync()
    const flatSurf = gAny.destruction.sampleGroundSurface(0, 110, 0)
    const flatProbe = gAny.probeStaticFloor(0, 1.5, 110, 4.5)
    const h7FlatSameTickAccurate =
      !!flatProbe && flatSurf.inside && Math.abs(flatProbe.point.y - flatSurf.y) < 0.05 && flatProbe.point.y < -0.15
    // 2. Raised plateau carve (open Valkyrie Ridge SE courtyard at (-60, 3.2, 12) sitting directly above permanent y=0 floor!)
    gAny.destruction.applyCarve(new V(-60, 3.5, 12), 3.6, 'he')
    const plateauSurf = gAny.destruction.sampleGroundSurface(-60, 12, 3.2)
    const plateauProbe = gAny.probeStaticFloor(-60, 4.6, 12, 5.5)
    const h7PlateauSameTickNoFallthrough =
      !!plateauProbe &&
      plateauSurf.inside &&
      plateauProbe.point.y > 1.5 &&
      Math.abs(plateauProbe.point.y - plateauSurf.y) < 0.05
    // 3. Solid-wall occlusion must NOT be bypassed by pending floor fallback (inside intact wall at (-10, 1.2, 54) -> null)
    const solidWallBox = gAny.destruction.boxes.find((b) => !b.isFloor && !b.visualOnly && !b.craterRemoved)!
    const occludedWallProbe = gAny.probeStaticFloor(solidWallBox.x, solidWallBox.y, solidWallBox.z, 4.5)
    const h7SolidWallStillOccludes = occludedWallProbe === null
    g.tick()
    const h7ClearedAfterStep = !gAny.destruction.hasPendingFloorSync()

    // ------------------------------------------------------------------
    // H9: WORLD_ENHANCE_FRAG & THRESHOLD_FRAG sanitize +Inf/NaN without black-quad corruption
    // ------------------------------------------------------------------
    const pCanvas = document.createElement('canvas')
    pCanvas.width = 64
    pCanvas.height = 64
    const pRenderer = new T.WebGLRenderer({ canvas: pCanvas, antialias: false })
    const pfx = new PostFX(pRenderer)
    pfx.resize(64, 64, 1)
    const pfxAny = pfx as unknown as {
      worldEnhanceMat: import('three').ShaderMaterial
      threshMat: import('three').ShaderMaterial
      quadScene: import('three').Scene
      quadCam: import('three').OrthographicCamera
      quad: import('three').Mesh
    }
    const worldFrag = pfxAny.worldEnhanceMat.fragmentShader
    const threshFrag = pfxAny.threshMat.fragmentShader
    // Feed an IEEE-754 binary16 +Inf (0x7c00) texture directly into both WORLD_ENHANCE_FRAG and THRESHOLD_FRAG
    // (runs on both hardware GPUs and software WebGL2 where PostFX skips depth FX by default)
    const infHalfData = new Uint16Array(4 * 4 * 4).fill(0x7c00)
    const infTex = new T.DataTexture(infHalfData, 4, 4, T.RGBAFormat, T.HalfFloatType)
    infTex.minFilter = T.NearestFilter
    infTex.magFilter = T.NearestFilter
    infTex.needsUpdate = true
    // Depth 0.5 -> linearizeDepth(0.5) ~ 0.09m < 14m -> distFactor === 0.0 (the exact mix(+Inf, aerialCol, 0.0) hazard!)
    const depthData = new Uint8Array(4 * 4 * 4).fill(128)
    const depthTex = new T.DataTexture(depthData, 4, 4, T.RGBAFormat, T.UnsignedByteType)
    depthTex.minFilter = T.NearestFilter
    depthTex.magFilter = T.NearestFilter
    depthTex.needsUpdate = true
    const aoData = new Uint8Array(4 * 4 * 4).fill(255)
    const aoTex = new T.DataTexture(aoData, 4, 4, T.RGBAFormat, T.UnsignedByteType)
    aoTex.minFilter = T.NearestFilter
    aoTex.magFilter = T.NearestFilter
    aoTex.needsUpdate = true

    const gl = pRenderer.getContext()
    const pxWorld = new Uint8Array(4)
    const pxThresh = new Uint8Array(4)

    pfxAny.worldEnhanceMat.uniforms.tWorld.value = infTex
    pfxAny.worldEnhanceMat.uniforms.tDepth.value = depthTex
    pfxAny.worldEnhanceMat.uniforms.tAo.value = aoTex
    pfxAny.worldEnhanceMat.uniforms.uNear.value = 0.045
    pfxAny.worldEnhanceMat.uniforms.uFar.value = 280
    pfxAny.worldEnhanceMat.uniforms.uOutdoor.value = 1.0
    pfxAny.worldEnhanceMat.uniforms.uSunVisible.value = 0.0
    pfxAny.quad.material = pfxAny.worldEnhanceMat
    pRenderer.setRenderTarget(null)
    pRenderer.render(pfxAny.quadScene, pfxAny.quadCam)
    gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pxWorld)

    pfxAny.threshMat.uniforms.tDiffuse.value = infTex
    pfxAny.threshMat.uniforms.uThreshold.value = 1.0
    pfxAny.threshMat.uniforms.uKnee.value = 0.5
    pfxAny.quad.material = pfxAny.threshMat
    pRenderer.render(pfxAny.quadScene, pfxAny.quadCam)
    gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pxThresh)

    const h9PostFxInfSanitized =
      worldFrag.includes('sanitizeWorldHdr') &&
      worldFrag.includes('isinf(c)') &&
      worldFrag.includes('clamp(col, vec3(0.0), vec3(65504.0))') &&
      threshFrag.includes('isinf(c)') &&
      gl.getError() === 0 &&
      pxWorld[0] >= 240 &&
      pxWorld[1] >= 240 &&
      pxWorld[2] >= 240 &&
      pxThresh[0] >= 240 &&
      pxThresh[1] >= 240 &&
      pxThresh[2] >= 240
    infTex.dispose()
    depthTex.dispose()
    aoTex.dispose()
    pfx.dispose()
    pRenderer.dispose()
    pRenderer.forceContextLoss()

    // ------------------------------------------------------------------
    // H10: TacticalNav barrier cell index & no-op terrainVer guard
    // ------------------------------------------------------------------
    g.setMode('frontier')
    g.reset()
    const navAny = g.nav as unknown as {
      terrainVer: number
      cellBarrierId: Int8Array
      opaqueHeight: Float32Array
      barrierCells: Map<number, number[]>
    }
    const ver0 = navAny.terrainVer
    g.nav.setBarrierCoverHeight(0, 1.12)
    const verAfterNoOp1 = navAny.terrainVer
    g.nav.setBarrierCoverHeight(0, 0.28)
    const verAfterChange = navAny.terrainVer
    const b0Cells = navAny.barrierCells.get(0) ?? []
    const allB0Updated =
      b0Cells.length > 0 && b0Cells.every((idx) => Math.abs(navAny.opaqueHeight[idx] - 0.28) < 1e-4)
    g.nav.setBarrierCoverHeight(0, 0.28)
    const verAfterNoOp2 = navAny.terrainVer
    const h10NavBarrierIndexAndNoOpGuard =
      verAfterNoOp1 === ver0 &&
      verAfterChange === ver0 + 1 &&
      allB0Updated &&
      verAfterNoOp2 === verAfterChange

    return {
      h1PrimedBeforeRelease,
      h1ClearedOnRelease,
      h1NoPhantomDropOnResume,
      h1ClearedOnEffectsReset,
      h1NoPhantomDropAfterEffectsReset,
      h3ContestedProtected,
      h4NoAlliesTrimmedOnFailedDrop,
      h4SandboxStaysPassiveOnFailedDrop,
      h5AllyVapOk,
      h5AllyCryoOk,
      h5EnemyReinfOk,
      h5FrontierAllyNotCountedAsGuard,
      h6VisualOnlyCraterCleanup,
      h7PendingFlagSet,
      h7FlatSameTickAccurate,
      h7PlateauSameTickNoFallthrough,
      h7SolidWallStillOccludes,
      h7ClearedAfterStep,
      h8RuinsNoCarve,
      h9PostFxInfSanitized,
      h10NavBarrierIndexAndNoOpGuard,
    }
  })

  expect(res).toEqual({
    h1PrimedBeforeRelease: true,
    h1ClearedOnRelease: true,
    h1NoPhantomDropOnResume: true,
    h1ClearedOnEffectsReset: true,
    h1NoPhantomDropAfterEffectsReset: true,
    h3ContestedProtected: true,
    h4NoAlliesTrimmedOnFailedDrop: true,
    h4SandboxStaysPassiveOnFailedDrop: true,
    h5AllyVapOk: true,
    h5AllyCryoOk: true,
    h5EnemyReinfOk: true,
    h5FrontierAllyNotCountedAsGuard: true,
    h6VisualOnlyCraterCleanup: true,
    h7PendingFlagSet: true,
    h7FlatSameTickAccurate: true,
    h7PlateauSameTickNoFallthrough: true,
    h7SolidWallStillOccludes: true,
    h7ClearedAfterStep: true,
    h8RuinsNoCarve: true,
    h9PostFxInfSanitized: true,
    h10NavBarrierIndexAndNoOpGuard: true,
  })
})

test('SR-01 Oracle Smart Rifle: Slot 1 precision auto, universal surgical lethality, deep wall penetration, adaptive synthesis & hybrid X-ray vision', async ({
  page,
}) => {
  await page.goto('/simulation')

  const res = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const impactsUrl = '/src/impacts.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const { resolveBodyWound, resolveStructureDamage }: typeof import('../src/impacts') = await import(impactsUrl)
    const g = await createSandbox()

    const run = (n: number) => {
      for (let i = 0; i < n; i++) g.tick()
      g.look()
      g.sync(1)
    }
    const aim = (pt: InstanceType<typeof V>) => {
      const v = pt.clone().sub(g.eye).normalize()
      g.pitch = Math.asin(v.y)
      g.yaw = Math.atan2(-v.x, -v.z)
      g.look()
    }

    // 1. Slot 1 cycles VX-07 -> K-50 -> SR-01 Oracle: 28-rd core, ~450 RPM full-auto, caseless, surgical wound profile
    g.rebuildSquad('heavy')
    g.reset()
    g.key('Digit1') // k50
    g.key('Digit1') // sr01
    g.release()
    run(16)
    const slot1Selected = g.weaponId === 'sr01'
    const spec = g.currentFirearm()
    const cadenceOk =
      spec.magSize === 28 &&
      spec.auto === true &&
      Math.abs(spec.fireInterval - 0.133) < 0.005 &&
      spec.casing === 'none' &&
      spec.pierceBarriers === 14.0 &&
      spec.smartLethal === true
    const woundProfile = resolveBodyWound('sr01')
    const surgicalWoundProfileOk = woundProfile.kind === 'smart_micro' && woundProfile.exitKind === 'smart_micro'
    const barrelStruct = resolveStructureDamage('sr01', 'barrel')
    const hardwareDamageOk = barrelStruct.damage >= 50 && barrelStruct.ignite === true

    // Full-auto burst fires multiple rounds while Fire is held (caseless -> 0 casings spawned)
    aim(new V(0, 2.4, -20))
    const magBeforeBurst = g.mags[g.kit]
    g.key('Fire')
    run(18) // 0.30s -> >= 2 shots at 0.133s interval
    g.release()
    const autoBurstFired =
      magBeforeBurst - g.mags[g.kit] >= 2 && (g.fx as unknown as { casingCount: number }).casingCount === 0
    // Reload restores full 28-rd Omnimatter core
    g.key('KeyR')
    g.release()
    run(80)
    const reloadOk = g.mags[g.kit] === 28

    // 2. Universal Surgical Lethality: 1-shot limb hit on Heavy Breacher overrides instant-clotting & leaves body 100% intact!
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.0), true)
    for (let i = 1; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(22 + i * 3, 0.99, -22), true)
    run(8)
    // Aim strictly at the right leg/thigh (non-vital for every normal rifle!)
    aim(new V(-0.16, 0.62, 8.0))
    run(3)
    const scanLimbMode = g.oracleScan.mode
    const scanLimbLocked = g.oracleScan.locked && g.oracleScan.targetBotUid === g.bots[0].uid
    g.key('Fire')
    run(1)
    g.release()
    run(125) // ~2.1s: let ragdoll settle & anti-coagulated hyper-thinned blood puddle spread!
    const limbKillInstant = !g.bots[0].anatomy.alive
    const limbBodyIntact =
      g.bots[0].anatomy.headIntact &&
      !g.bots[0].anatomy.chestRuptured &&
      !g.bots[0].anatomy.severed.armR &&
      !g.bots[0].anatomy.severed.armL &&
      !g.bots[0].anatomy.severed.legR &&
      !g.bots[0].anatomy.severed.legL
    const limbCalloutOk = g.hitCallout.includes('BIO-DISRUPT')
    const poolsAny = (
      g.gore as unknown as {
        pools: {
          nonClotting?: boolean
          targetScaleX: number
          uniforms?: { uCoag: { value: number }; uFlow: { value: number } }
          mat: { clearcoat: number }
        }[]
      }
    ).pools
    const unclottedPools = poolsAny.filter((p) => p.nonClotting && p.targetScaleX >= 1.45)
    const unclottedPuddleOk =
      unclottedPools.length >= 1 &&
      unclottedPools.every((p) => (p.uniforms?.uCoag.value ?? 1) === 0 && p.mat.clearcoat >= 0.35)

    // 3. Armor Phase-AP: 1-shot through intact Heavy Breacher Level IV chest plate (body + plate intact, zero deflection!)
    g.reset()
    g.selectWeapon('sr01')
    run(16)
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.0), true)
    for (let i = 1; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(22 + i * 3, 0.99, -22), true)
    run(8)
    aim(new V(0, 1.37, 8.0))
    run(3)
    const scanArmorMode = g.oracleScan.mode
    g.key('Fire')
    run(1)
    g.release()
    run(10)
    const armorPiercedKill = !g.bots[0].anatomy.alive && g.lastHit?.armorPierced === true && !g.bots[0].anatomy.chestRuptured

    // 4. Deep Wall Penetration + Hybrid Through-Wall X-Ray Vision:
    // Dustfall Range west shipping container sits around (-10.8, y=0..2.7, z=-2.2) — place player & bot across solid container!
    g.reset()
    g.selectWeapon('sr01')
    run(16)
    // Exposed bot at open LOS should NOT show X-ray clutter
    g.bots[0].body.setTranslation(new V(0, 0.99, 8.0), true)
    // Occluded mid-range bot behind solid west container (~18m away from spawn at (0, y, 16.5))
    // Place player directly south of the (-10.8, 0, -2.2) container looking north through its solid body!
    g.player.setTranslation(new V(-10.8, 1.25, 4.5), true)
    g.bots[0].body.setTranslation(new V(-10.8, 0.99, 9.0), true) // open LOS behind player -> move in front open: (-6, 0.99, 0)
    g.bots[0].body.setTranslation(new V(-4.2, 0.99, 2.0), true) // clear open LOS
    g.bots[1].body.setTranslation(new V(-10.8, 0.99, -7.8), true) // occluded directly behind west shipping container (~12.3m away)
    for (let i = 2; i < g.bots.length; i++) g.bots[i].body.setTranslation(new V(30 + i * 2, 0.99, -30), true)
    run(10)
    aim(new V(-10.8, 1.35, -7.8))
    run(4)
    const openBotNoXray = g.bots[0].model.xrayOverlay.visible === false
    const hipOccludedXrayOn = g.bots[1].model.xrayOverlay.visible === true
    const hipOpacity = g.bots[1].model.xrayOverlay.mat.uniforms.uOpacity.value as number
    const hipSharpness = g.bots[1].model.xrayOverlay.mat.uniforms.uSharpness.value as number
    const hipRange = g.oracleXrayRange()

    // Now aim down sights (ADS via AltFire): scanner range, opacity, and sharpness ramp up cleanly!
    g.key('AltFire')
    run(24)
    const adsOpacity = g.bots[1].model.xrayOverlay.mat.uniforms.uOpacity.value as number
    const adsSharpness = g.bots[1].model.xrayOverlay.mat.uniforms.uSharpness.value as number
    const adsRange = g.oracleXrayRange()
    const wallScanDetected =
      g.oracleScan.mode === 'wall_breach' &&
      g.oracleScan.wallCount >= 1 &&
      g.oracleScan.wallDepth > 1.0 &&
      g.oracleScan.locked === true

    // Fire straight through the shipping container -> kills occluded Heavy Breacher cleanly & disables dead X-ray!
    g.key('Fire')
    run(1)
    g.release()
    run(10)
    const wallBangKill =
      !g.bots[1].anatomy.alive &&
      g.lastShotBarrierPierces >= 1 &&
      g.lastHit?.barrierPierced === true &&
      g.bots[1].model.xrayOverlay.visible === false

    // 5. Switching away from SR-01 immediately clears all X-ray overlays & resets scan telemetry
    g.bots[2].body.setTranslation(new V(-10.8, 0.99, -7.8), true)
    run(5)
    const xrayBeforeSwitch = g.bots[2].model.xrayOverlay.visible === true
    g.selectWeapon('vx07')
    run(4)
    const xrayClearedAfterSwitch =
      g.bots[2].model.xrayOverlay.visible === false && g.oracleScan.mode === 'idle'

    return {
      slot1Selected,
      cadenceOk,
      surgicalWoundProfileOk,
      hardwareDamageOk,
      autoBurstFired,
      reloadOk,
      scanLimbMode,
      scanLimbLocked,
      limbKillInstant,
      limbBodyIntact,
      limbCalloutOk,
      unclottedPuddleOk,
      scanArmorMode,
      armorPiercedKill,
      openBotNoXray,
      hipOccludedXrayOn,
      hybridRampsOnAds:
        adsRange > hipRange * 2.2 && adsOpacity > hipOpacity * 1.4 && adsSharpness > hipSharpness + 0.5,
      wallScanDetected,
      wallBangKill,
      xrayBeforeSwitch,
      xrayClearedAfterSwitch,
    }
  })

  expect(res).toEqual({
    slot1Selected: true,
    cadenceOk: true,
    surgicalWoundProfileOk: true,
    hardwareDamageOk: true,
    autoBurstFired: true,
    reloadOk: true,
    scanLimbMode: 'bio_disrupt',
    scanLimbLocked: true,
    limbKillInstant: true,
    limbBodyIntact: true,
    limbCalloutOk: true,
    unclottedPuddleOk: true,
    scanArmorMode: 'armor_phase',
    armorPiercedKill: true,
    openBotNoXray: true,
    hipOccludedXrayOn: true,
    hybridRampsOnAds: true,
    wallScanDetected: true,
    wallBangKill: true,
    xrayBeforeSwitch: true,
    xrayClearedAfterSwitch: true,
  })
})
