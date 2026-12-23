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

    // 2. Non-vital ARM shots: wound, instant clot, stagger, sever on 2nd shot — ZERO bleedout, stays ALIVE!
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
    // Let attack cooldown finish & fire 2nd shot into the same arm to sever it
    run(10)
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

    // 3. Non-vital LEG sever with .50 Cal K-50 Kodiak: 1-shot dismemberment + stance drop, STILL ALIVE!
    setup(9)
    g.select(1) // K-50 .50 Cal
    run(16)
    aim(new V(0.16, 0.45, 5.3)) // Left leg
    g.key('Fire')
    run(1)
    g.release()
    const legSeveredOneShot = g.bots[0].anatomy.severed.legL
    const legSeverStillAlive = g.bots[0].anatomy.alive
    run(4)
    const legDropY = g.bots[0].model.root.position.y

    // 4. Caliber Aim Grace comparison: exact same off-center upper-chest shot!
    // Vital core half-width is 0.11m at y = 1.37; aiming at x = 0.21 is 0.10m outside the core!
    setup(10)
    g.select(0) // 5.56mm VX-07 (tight vitalGrace = 0.015m -> misses vital core -> non-vital torso wound!)
    run(16)
    aim(new V(0.21, 1.37, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    const carbineOffCenterAlive = g.bots[0].anatomy.alive
    const carbineOffCenterCallout = g.hitCallout

    setup(10)
    g.select(1) // .50 Cal K-50 Kodiak (wide vitalGrace = 0.175m -> hydrostatic shock ruptures vitals!)
    run(16)
    aim(new V(0.21, 1.37, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    const heavyOffCenterDead = !g.bots[0].anatomy.alive
    const heavyOffCenterGrace = g.hitGrace
    const heavyChestRuptured = g.bots[0].anatomy.chestRuptured && g.bots[0].model.openChest.visible

    // 5. Instant Headshot Vital Kill + Auto-Respawn restoration
    setup(10)
    aim(new V(0, 1.78, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    const headshotKills = g.kills
    const headPopped = !g.bots[0].anatomy.headIntact
    run(470) // Wait for corpse duration & respawn
    const respawnedAlive =
      g.bots[0].anatomy.alive && g.bots[0].anatomy.headIntact && !g.bots[0].anatomy.severed.armR

    // 6. SG-12 12-Gauge Shotgun close-range center-mass kill
    setup(4.5)
    g.select(2)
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

    // 8. Archetype adaptation: Juggernaut vital grace & breacher slam, Arc-Soldier electric rounds & conduit, Reaper deepest BT & katana rush
    setup(10)
    g.setArchetype('vanguard', true)
    const vanguardGrace = g.effectiveVitalGrace()
    g.setArchetype('juggernaut', true)
    const juggernautGrace = g.effectiveVitalGrace()
    g.select(3) // Titan Breacher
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
    g.select(3) // Arc Conduit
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
    g.select(3) // Phantom Katana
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
    g.select(3)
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
    run(190)
    const armorAfterHostile = g.armor

    return {
      walked,
      jumped,
      landed,
      armWoundAlive,
      armWoundClots,
      armWoundHp,
      armWoundStagger,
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
