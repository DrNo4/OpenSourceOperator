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
    const {
      synthHeGrenadeBlast,
      synthNovaDetonation,
      synthNovaDroneLaunch,
    }: typeof import('../src/audioDsp') = await import(dspUrl)
    const g = await createSandbox()
    g.settings.god = true

    function run(ticks: number) {
      for (let i = 0; i < ticks; i++) g.tick()
      g.look()
    }

    // ------------------------------------------------------------------
    // 1. Supply defaults & cycling (Unlimited default across ALL modes, 5-type T cycle, configurable limits)
    // ------------------------------------------------------------------
    const sandboxDefaultUnlimited =
      g.settings.grenadeSupply === 'unlimited' &&
      !Number.isFinite(g.remainingGrenades('frag')) &&
      !Number.isFinite(g.remainingGrenades('he')) &&
      !Number.isFinite(g.remainingGrenades('he_rocket')) &&
      !Number.isFinite(g.remainingGrenades('he_strike')) &&
      !Number.isFinite(g.remainingGrenades('nova'))

    // Cycle Frag -> HE -> HE Rocket -> HE Strike -> Nova -> Frag via KeyT
    const cycleSeq: string[] = [g.selectedGrenade]
    for (let i = 0; i < 5; i++) {
      g.key('KeyT')
      cycleSeq.push(g.selectedGrenade)
    }

    // Test finite limit in sandbox
    g.setGrenadeSupply('2')
    const limitedStart =
      g.remainingGrenades('frag') === 2 &&
      g.remainingGrenades('he') === 2 &&
      g.remainingGrenades('he_rocket') === 2 &&
      g.remainingGrenades('he_strike') === 2 &&
      g.remainingGrenades('nova') === 2
    // Tap G -> release G -> throws 1 frag and decrements count to 1
    g.key('KeyG')
    run(2)
    g.keys.delete('KeyG')
    run(1)
    const afterOneThrow = g.remainingGrenades('frag') === 1 && g.grenades.length === 1

    // Hold G to AIM without cooking: fuse must NEVER burn down even after holding past full 2.35s fuse!
    run(25)
    g.key('KeyG')
    run(180) // 3.0s held aiming — well past 2.35s frag fuse!
    const aimNoCookActive =
      g.grenadePrime !== null &&
      g.grenadePrime.cooking === false &&
      g.grenadePrime.fuse === g.grenadePrime.maxFuse &&
      g.remainingGrenades('frag') === 1

    // Live grenade type cycling (KeyT) while aiming uncooked updates active aimed ordnance cleanly
    g.key('KeyT')
    run(2)
    const aimCycleLive =
      g.grenadePrime !== null &&
      g.grenadePrime.kind === 'he' &&
      g.grenadePrime.cooking === false &&
      g.grenadePrime.fuse === g.grenadePrime.maxFuse

    // Right-click (AltFire) while aiming cancels safely WITHOUT throwing, consuming ammo, or entering ADS!
    g.key('AltFire')
    run(2)
    g.keys.delete('AltFire')
    g.keys.delete('KeyG')
    run(2)
    const rmbCancelSafe =
      g.grenadePrime === null &&
      g.remainingGrenades('he') === 2 &&
      g.remainingGrenades('frag') === 1 &&
      !g.aiming

    // Weapon swap (Digit2) while aiming uncooked also cancels safely without consuming ammo
    g.selectGrenade('frag')
    g.key('KeyG')
    run(8)
    g.key('Digit2')
    g.keys.delete('Digit2')
    g.keys.delete('KeyG')
    run(2)
    const swapCancelSafe =
      g.grenadePrime === null && g.remainingGrenades('frag') === 1 && g.weaponId === 'p42'

    // Pause/release while actively cooking cancels safely WITHOUT consuming ammo or throwing!
    g.key('Digit1')
    g.keys.delete('Digit1')
    run(25)
    const magBeforeCook = g.mags[g.kit]
    g.key('KeyG')
    run(8)
    g.key('Fire') // LMB starts cooking without firing a rifle round!
    run(12)
    const cookingActive =
      g.grenadePrime !== null && g.grenadePrime.cooking === true && g.mags[g.kit] === magBeforeCook
    // RMB must NOT cancel once live fuse is already cooking
    g.key('AltFire')
    run(2)
    const rmbCannotCancelLiveCook = g.grenadePrime !== null && g.grenadePrime.cooking === true
    g.release()
    run(1)
    const cancelSafe = g.grenadePrime === null && g.remainingGrenades('frag') === 1

    // Test uncooked aimed throw keeps FULL fuse vs LMB/R cooked throw reduces fuse!
    g.setGrenadeSupply('unlimited')
    g.reset()
    g.settings.god = true
    g.selectGrenade('frag')
    g.key('KeyG')
    run(160) // ~2.66s aimed without cooking -> still full 2.35s fuse!
    g.keys.delete('KeyG')
    run(1)
    const aimedThrownFuse = g.grenades[0] ? g.grenades[0].fuse : 0
    const aimThrowFullFuse = aimedThrownFuse > 2.25 && g.grenades[0]?.fromPlayer === true

    // Now test intentional cooking via LMB (Fire) reduces thrown fuse without firing weapon
    g.reset()
    g.settings.god = true
    g.selectGrenade('frag')
    const fullMagLmb = g.mags[g.kit]
    g.key('KeyG')
    run(10) // brief aim
    g.key('Fire') // start cooking via LMB
    run(50) // ~0.83s cook
    const cookedHoldFuse = g.grenadePrime ? g.grenadePrime.fuse : 99
    g.keys.delete('KeyG')
    run(1)
    const cookedThrownFuse = g.grenades[0] ? g.grenades[0].fuse : 99
    const cookWorked =
      cookedHoldFuse < 1.8 &&
      cookedThrownFuse < 1.8 &&
      g.grenades[0]?.fromPlayer === true &&
      g.mags[g.kit] === fullMagLmb

    // And test keyboard alias KeyR starts cooking without triggering reload!
    g.reset()
    g.settings.god = true
    g.selectGrenade('frag')
    g.mags[g.kit] = Math.max(1, g.mags[g.kit] - 5)
    g.key('KeyG')
    run(10)
    g.key('KeyR')
    g.keys.delete('KeyR')
    run(50)
    const keyRCookHoldFuse = g.grenadePrime ? g.grenadePrime.fuse : 99
    const keyRDidNotReload = g.reload <= 0
    g.keys.delete('KeyG')
    run(1)
    const keyRCookWorked = keyRCookHoldFuse < 1.8 && keyRDidNotReload && (g.grenades[0]?.fuse ?? 99) < 1.8

    // Test Unlimited default persists across ALL modes (Sandbox, Blackglass Compound, Ironspire Vault)
    // AND manual 'tactical' supply option still works when chosen!
    g.setMode('mission')
    const missionDefaultUnlimited =
      g.settings.grenadeSupply === 'unlimited' &&
      !Number.isFinite(g.remainingGrenades('frag')) &&
      !Number.isFinite(g.remainingGrenades('he')) &&
      !Number.isFinite(g.remainingGrenades('he_rocket')) &&
      !Number.isFinite(g.remainingGrenades('he_strike')) &&
      !Number.isFinite(g.remainingGrenades('nova'))
    g.setMode('airstrike')
    const airstrikeDefaultUnlimited =
      g.settings.grenadeSupply === 'unlimited' &&
      !Number.isFinite(g.remainingGrenades('frag')) &&
      !Number.isFinite(g.remainingGrenades('he')) &&
      !Number.isFinite(g.remainingGrenades('he_rocket')) &&
      !Number.isFinite(g.remainingGrenades('he_strike')) &&
      !Number.isFinite(g.remainingGrenades('nova'))
    g.setGrenadeSupply('tactical')
    const manualTacticalSupply =
      g.settings.grenadeSupply === 'tactical' &&
      g.remainingGrenades('frag') === 4 &&
      g.remainingGrenades('he') === 2 &&
      g.remainingGrenades('he_rocket') === 2 &&
      g.remainingGrenades('he_strike') === 2 &&
      g.remainingGrenades('nova') === 1
    g.setGrenadeSupply('unlimited')
    g.setMode('sandbox')
    const sandboxRestoredUnlimited =
      g.settings.grenadeSupply === 'unlimited' &&
      !Number.isFinite(g.remainingGrenades('he_rocket')) &&
      !Number.isFinite(g.remainingGrenades('he_strike')) &&
      !Number.isFinite(g.remainingGrenades('nova'))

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
    // 3b. Drone-delivered HE additions (M-99R HE Rocket-Drone from player & M-99S HE Strike Drone from orbit):
    //     - Mimic Nova's drone delivery mechanism on [G] (spot designation, never cooked, [R]/[B] live flip, [RMB] cancel)
    //     - Detonate with full M-99 HE concussive demolition (breach walls, demolish barriers, chain barrels, kill inside blast!)
    //     - Available & unlimited across ALL modes (Sandbox, Blackglass Compound, Ironspire Vault)!
    // ------------------------------------------------------------------
    g.reset()
    g.settings.god = true
    g.settings.hostile = false
    g.settings.heBlastRadius = 5.5
    g.setNovaDelivery('auto')

    g.selectGrenade('he_rocket')
    g.key('KeyG')
    run(180) // Hold well past 2.55s HE fuse -> NEVER cooks or explodes in hand!
    const heDroneDesignatingNotCooking =
      g.grenadePrime !== null &&
      g.grenadePrime.kind === 'he_rocket' &&
      g.grenadePrime.cooking === false &&
      g.grenadePrime.fuse === g.grenadePrime.maxFuse

    // Pressing KeyR while designating HE Rocket flips live to HE Strike WITHOUT mutating Nova delivery!
    g.key('KeyR')
    g.keys.delete('KeyR')
    run(2)
    const heDroneFlippedToStrike =
      g.grenadePrime !== null &&
      g.grenadePrime.kind === 'he_strike' &&
      g.selectedGrenade === 'he_strike' &&
      g.grenadePrime.cooking === false &&
      g.settings.novaDelivery === 'auto'
    // Pressing KeyB flips right back to HE Rocket
    g.key('KeyB')
    g.keys.delete('KeyB')
    run(2)
    const heDroneFlippedBackToRocket =
      g.grenadePrime !== null &&
      g.grenadePrime.kind === 'he_rocket' &&
      g.selectedGrenade === 'he_rocket' &&
      g.settings.novaDelivery === 'auto'

    // Cancel safely with RMB -> zero drone launched!
    g.key('AltFire')
    g.keys.delete('AltFire')
    g.keys.delete('KeyG')
    run(2)
    const heDroneCancelNoLaunch = g.grenadePrime === null && g.novaDrones.length === 0

    // Test M-99R HE Rocket-Drone (Player launch): clear LOS to perimeter wall at x=-8, z=-22 ->
    // breaches static perimeter wall, kills inside, spares outside, chain-explodes barrel!
    g.player.setTranslation(new V(-8, 0.93, -12.0), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.yaw = 0
    g.pitch = 0
    g.look()
    const heRocketWallRayStart = new V(-8, 1.4, -20.0)
    const beforeHeRocketWall = !!(
      g as unknown as {
        rayEnvironment: (o: InstanceType<typeof V>, d: InstanceType<typeof V>, l: number) => unknown
      }
    ).rayEnvironment(heRocketWallRayStart, wallRayDir, 4.0)
    g.bots[0].body.setTranslation(new V(-8, 0.99, -19.6), true)
    g.bots[1].body.setTranslation(new V(4, 0.99, -19.6), true)
    run(3)
    const launchedHeRocket = g.launchHeDrone(new V(-8, 1.2, -21.55), 'player', g.settings.heBlastRadius)
    const heRocketDroneActive =
      launchedHeRocket &&
      g.novaDrones.length === 1 &&
      g.novaDrones[0].payload === 'he' &&
      g.novaDrones[0].delivery === 'player' &&
      g.grenades.length === 0 &&
      g.heDronesLaunched === 1
    run(75)
    const afterHeRocketWall = !!(
      g as unknown as {
        rayEnvironment: (o: InstanceType<typeof V>, d: InstanceType<typeof V>, l: number) => unknown
      }
    ).rayEnvironment(heRocketWallRayStart, wallRayDir, 4.0)
    const heRocketBreachedWallAndKilled =
      g.novaDrones.length === 0 &&
      beforeHeRocketWall &&
      !afterHeRocketWall &&
      g.heWallsBreached > 0 &&
      !g.bots[0].anatomy.alive &&
      g.bots[1].anatomy.alive

    // Return to spawn for clear LOS to fuel barrel & Jersey barrier
    g.player.setTranslation(new V(0, 0.93, 14.3), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.look()

    // Verify HE Rocket-Drone chain-explodes fuel barrel (distinct from Nova's silent vaporization!)
    const heBarrelTarget = new V(-3.34, 0.65, 6.88)
    const heBarrelBefore = g.barrelExplosions
    const heNearBarrel = g.props.find((p) => p.isBarrel && p.home.distanceTo(heBarrelTarget) < 1.2)!
    g.launchHeDrone(heBarrelTarget, 'player', 5.5)
    run(70)
    const heRocketChainExplodedBarrel = heNearBarrel.destroyed && g.barrelExplosions > heBarrelBefore

    // Test M-99S HE Strike Drone (Orbital dive from above): demolishes Jersey barrier to stage 3 & kills enemy inside!
    const heBarrier1 = g.destructibles.barriers.find((b) => b.barrierId === 1 && b.segmentIndex === 1)!
    const heStrikeTarget = heBarrier1.worldCenter.clone().add(new V(0, 0.35, 0.4))
    g.bots[2].body.setTranslation(heStrikeTarget.clone().add(new V(0, 0.65, -2.0)), true)
    g.bots[3].body.setTranslation(heStrikeTarget.clone().add(new V(11.0, 0.65, 0)), true)
    run(3)
    const launchedHeStrike = g.launchHeDrone(heStrikeTarget, 'orbit', g.settings.heBlastRadius)
    const heStrikeDroneActive =
      launchedHeStrike &&
      g.novaDrones.length === 1 &&
      g.novaDrones[0].payload === 'he' &&
      g.novaDrones[0].delivery === 'orbit' &&
      g.grenades.length === 0 &&
      g.heDronesLaunched >= 3
    run(75)
    const heStrikeDemolishedAndKilled =
      g.novaDrones.length === 0 &&
      heBarrier1.stage === 3 &&
      !heBarrier1.vaporized &&
      !g.bots[2].anatomy.alive &&
      g.bots[3].anatomy.alive

    // Verify [G] release launches BOTH HE drone variants cleanly across Mission (Blackglass) & Air Strike (Ironspire)!
    g.setMode('mission')
    g.settings.god = true
    g.settings.hostile = false
    run(3)
    g.selectGrenade('he_rocket')
    g.key('KeyG')
    run(4)
    g.keys.delete('KeyG')
    run(1)
    const missionHeRocketLaunched =
      g.novaDrones.length === 1 && g.novaDrones[0].payload === 'he' && g.novaDrones[0].delivery === 'player'
    run(80)
    g.selectGrenade('he_strike')
    g.key('KeyG')
    run(4)
    g.key('Fire') // LMB confirms designation & launches immediately!
    g.keys.delete('KeyG')
    run(1)
    const missionHeStrikeLaunched =
      g.novaDrones.length === 1 && g.novaDrones[0].payload === 'he' && g.novaDrones[0].delivery === 'orbit'
    run(80)

    g.setMode('airstrike')
    g.settings.god = true
    g.settings.hostile = false
    run(3)
    g.selectGrenade('he_rocket')
    g.key('KeyG')
    run(4)
    g.keys.delete('KeyG')
    run(1)
    const airstrikeHeRocketLaunched =
      g.novaDrones.length === 1 && g.novaDrones[0].payload === 'he' && g.novaDrones[0].delivery === 'player'
    run(80)
    g.selectGrenade('he_strike')
    g.key('KeyG')
    run(4)
    g.keys.delete('KeyG')
    run(1)
    const airstrikeHeStrikeLaunched =
      g.novaDrones.length === 1 && g.novaDrones[0].payload === 'he' && g.novaDrones[0].delivery === 'orbit'
    run(80)
    g.setMode('sandbox')

    // ------------------------------------------------------------------
    // 4. Forever War Nova Strike Drone (NEVER hand-thrown!):
    //    - Designate spot via [G], toggle delivery mode (player rocket-drone vs orbital drone) via [R]/[B],
    //      launch on release [G] or [LMB] -> fast drone delivery -> exact spherical vaporization!
    //    - Inside R (4.5m): soldier completely vaporized (NO corpse, NO ragdoll, hidden mesh!),
    //      barrier completely erased (NO rubble stub!), fuel barrel erased with ZERO secondary fireball,
    //      static wall cleanly bored through!
    //    - Outside R (5.4m): soldier 100% untouched!
    // ------------------------------------------------------------------
    g.reset()
    g.settings.god = true
    g.settings.hostile = false
    g.settings.novaBlastRadius = 4.5
    g.setNovaDelivery('auto')

    // Verify level-dependent Nova delivery defaults & live toggling
    const sandboxDefaultDelivery =
      g.resolvedNovaDelivery(false) === 'player' && g.resolvedNovaDelivery(true) === 'orbit'
    g.selectGrenade('nova')
    g.key('KeyG')
    run(10)
    const novaDesignatingNotCooking =
      g.grenadePrime !== null && g.grenadePrime.kind === 'nova' && g.grenadePrime.cooking === false
    // Pressing KeyR while designating Nova toggles delivery mode (player -> orbit) instead of cooking!
    g.key('KeyR')
    g.keys.delete('KeyR')
    run(2)
    const novaModeToggledLive =
      g.grenadePrime !== null && g.grenadePrime.cooking === false && g.resolvedNovaDelivery(false) === 'orbit'
    // Cancel safely with RMB (no drone launched!)
    g.key('AltFire')
    g.keys.delete('AltFire')
    g.keys.delete('KeyG')
    run(2)
    const novaCancelNoLaunch = g.grenadePrime === null && g.novaDrones.length === 0

    // Launch a fast PLAYER rocket-drone directly onto novaCenter (barrel + inside bot + outside bot!)
    g.setNovaDelivery('player')
    const novaCenter = new V(-3.34, 0.65, 6.88) // right on top of fuel barrel at (-3.34, 6.88)!
    // Place bot 0 strictly INSIDE sphere (dist = 2.8m)
    g.bots[0].body.setTranslation(new V(-0.54, 0.99, 6.88), true)
    // Place bot 1 strictly OUTSIDE sphere (dist = 5.4m > 4.5m)
    g.bots[1].body.setTranslation(new V(2.06, 0.99, 6.88), true)
    run(3)
    const barrelBefore = g.barrelExplosions
    const nearBarrel = g.props.find((p) => p.isBarrel && p.home.distanceTo(novaCenter) < 1.2)!
    const launchedPlayerDrone = g.launchNovaDrone(novaCenter, 'player', g.settings.novaBlastRadius)
    const playerDroneActiveNotGrenade =
      launchedPlayerDrone &&
      g.novaDrones.length === 1 &&
      g.novaDrones[0].delivery === 'player' &&
      g.grenades.length === 0
    // Fast rocket-drone reaches target well within 1.1s (66 ticks)!
    run(68)
    const novaVaporizedInsideBot =
      g.novaDrones.length === 0 &&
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

    // Also verify fast ORBITAL tactical Nova drone delivery (from high above onto a barrier!)
    const barrier2 = g.destructibles.barriers.find((b) => b.barrierId === 2 && b.segmentIndex === 1)!
    const orbitTarget = barrier2.worldCenter.clone().add(new V(0, 0.4, 0))
    const launchedOrbitDrone = g.launchNovaDrone(orbitTarget, 'orbit', 4.5)
    const orbitDroneActive =
      launchedOrbitDrone && g.novaDrones.length === 1 && g.novaDrones[0].delivery === 'orbit'
    run(70) // ~1.16s: fast 0.14s uplink + 0.68s supersonic orbital dive!
    const novaErasedBarrierCompletely =
      g.novaDrones.length === 0 &&
      barrier2.vaporized === true &&
      barrier2.stages.every((st) => !st.visible) &&
      !barrier2.collider.isEnabled()

    // Verify Blackglass Compound defaults to 'player' for both tactical & LD-9 Nova (indoor-safe!)
    g.setNovaDelivery('auto')
    g.setMode('mission')
    const missionDefaultPlayerDelivery =
      g.resolvedNovaDelivery(false) === 'player' && g.resolvedNovaDelivery(true) === 'player'
    g.setMode('sandbox')
    g.settings.god = true
    g.settings.hostile = false

    // Verify 3 overlapping Nova craters fuse cleanly into ONE unified CSG ground crater patch (zero overlapping saucers!)
    g.triggerNovaVaporization(new V(4.2, 0.35, 3.0), 4.5, {
      mega: false,
      fromPlayer: true,
      fromAirstrike: false,
    })
    g.triggerNovaVaporization(new V(7.5, 0.35, 2.2), 4.5, {
      mega: false,
      fromPlayer: true,
      fromAirstrike: false,
    })
    g.triggerNovaVaporization(new V(0.6, 0.35, 3.2), 4.5, {
      mega: false,
      fromPlayer: true,
      fromAirstrike: false,
    })
    const overlappingNovasUnified = g.destruction.craterPatchCount === 1

    // Verify player can drop smoothly into a carved Nova crater and jump right out without OOB respawn!
    g.player.setTranslation(new V(4.2, 0.6, 3.0), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    run(55)
    const droppedIntoCraterY = g.player.translation().y
    const craterWalkableBelowGround = droppedIntoCraterY < -0.5 && droppedIntoCraterY > -2.5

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
    const barrierResetRef = g.destructibles.barriers.find((b) => b.barrierId === 2 && b.segmentIndex === 1)!
    g.triggerNovaVaporization(barrierResetRef.worldCenter.clone().add(new V(0, 0.4, 0)), 4.5, {
      mega: false,
      fromPlayer: true,
      fromAirstrike: false,
    })
    const sceneCountBeforeReset = g.scene.children.length
    g.reset()
    const restoredWallAfterReset = !!(
      g as unknown as {
        rayEnvironment: (o: InstanceType<typeof V>, d: InstanceType<typeof V>, l: number) => unknown
      }
    ).rayEnvironment(nRayStart, wallRayDir, 4.0)
    const restoredBarrierAfterReset =
      !barrierResetRef.vaporized && barrierResetRef.stages[0].visible && barrierResetRef.collider.isEnabled()
    const zeroCarvesAfterReset = g.destruction.records.length === 0
    const sceneLeakFree = g.scene.children.length <= sceneCountBeforeReset

    // ------------------------------------------------------------------
    // 5. LD-9 Nova Bomb Drone Strike on Slot [6] (Ironspire Vault: Orbital default + Player toggle via [B]!)
    // ------------------------------------------------------------------
    g.setNovaDelivery('auto')
    g.setMode('airstrike')
    g.settings.god = true
    const ironspireDefaultOrbit =
      g.resolvedNovaDelivery(false) === 'orbit' && g.resolvedNovaDelivery(true) === 'orbit'
    g.key('Digit6') // LD-9 Valkyrie
    const firstSlot6IsJdam = g.weaponId === 'airstrike'
    g.key('Digit6') // LD-9 Nova Bomb!
    const secondSlot6IsNova = g.weaponId === 'novastrike'
    // Verify [B] toggles LD-9 Nova between Orbital and Player Rocket-Drone!
    g.key('KeyB')
    const slot6ToggledPlayer = g.resolvedNovaDelivery(true) === 'player'
    g.key('KeyB')
    const slot6ToggledBackOrbit = g.resolvedNovaDelivery(true) === 'orbit'
    const baseCenter = g.sector.airstrikeZone!.center.clone()
    const novaStrikeCalled = g.callAirstrike(baseCenter, 'nova')
    const novaStrikeUsedOrbit = g.airstrike.activeNovaDelivery === 'orbit'
    run(115) // ~1.9s: fast orbital Nova Drone plunges in ~1.42s & vaporizes Ironspire!
    const novaBombCrateredBase =
      !!g.sector.isBaseCratered?.() &&
      g.sector.getCraterStyle?.() === 'nova' &&
      g.mission.hvtEliminated &&
      g.novaVaporizations > 0
    // Verify player can walk down to the bottom of the colossal 8.2m-deep Ironspire Nova Crater without OOB reset!
    g.player.setTranslation(new V(baseCenter.x, -4.0, baseCenter.z), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    run(95)
    const novaMegaFloorY = g.player.translation().y
    const novaMegaCraterWalkable =
      novaMegaFloorY < -6.2 &&
      novaMegaFloorY > -8.2 &&
      Math.hypot(g.player.translation().x - baseCenter.x, g.player.translation().z - baseCenter.z) < 2.0

    // Also verify LD-9 Nova in PLAYER rocket-drone mode craters Ironspire cleanly too!
    g.reset()
    g.settings.god = true
    g.setNovaDelivery('player')
    const playerMegaStrikeCalled = g.callAirstrike(baseCenter, 'nova', 'player')
    const playerMegaDeliveryActive = g.airstrike.activeNovaDelivery === 'player'
    run(110) // ~1.8s: player rocket-drone flies across canyon & vaporizes Ironspire!
    const playerMegaCrateredBase =
      playerMegaStrikeCalled &&
      playerMegaDeliveryActive &&
      !!g.sector.isBaseCratered?.() &&
      g.sector.getCraterStyle?.() === 'nova'

    // Verify JDAM airstrike still sets distinct 'jdam' crater style after reset!
    g.reset()
    g.settings.god = true
    g.sector.craterBase?.('jdam')
    const jdamCraterStyleDistinct = g.sector.getCraterStyle?.() === 'jdam'
    g.sector.restoreBase?.()
    const restoreClearsStyle = g.sector.getCraterStyle?.() === 'none' && !g.sector.isBaseCratered?.()

    // ------------------------------------------------------------------
    // 6. Audio DSP synthesis hygiene (lightning-strike Nova detonation + fast rocket/orbital drone audio!)
    // ------------------------------------------------------------------
    const heAudio = synthHeGrenadeBlast(22050, 0)
    const novaSmallAudio = synthNovaDetonation(22050, false, 0)
    const novaMegaAudio = synthNovaDetonation(22050, true, 0)
    const dronePlayerSmall = synthNovaDroneLaunch(22050, 'player', false, 0)
    const droneOrbitSmall = synthNovaDroneLaunch(22050, 'orbit', false, 0)
    const dronePlayerMega = synthNovaDroneLaunch(22050, 'player', true, 0)
    const droneOrbitMega = synthNovaDroneLaunch(22050, 'orbit', true, 0)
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
    const dspClean =
      audioFinite(heAudio) &&
      audioFinite(novaSmallAudio) &&
      audioFinite(novaMegaAudio) &&
      audioFinite(dronePlayerSmall) &&
      audioFinite(droneOrbitSmall) &&
      audioFinite(dronePlayerMega) &&
      audioFinite(droneOrbitMega)

    return {
      sandboxDefaultUnlimited,
      cycleSeq,
      limitedStart,
      afterOneThrow,
      aimNoCookActive,
      aimCycleLive,
      rmbCancelSafe,
      swapCancelSafe,
      cookingActive,
      rmbCannotCancelLiveCook,
      cancelSafe,
      aimThrowFullFuse,
      cookWorked,
      keyRCookWorked,
      missionDefaultUnlimited,
      airstrikeDefaultUnlimited,
      manualTacticalSupply,
      sandboxRestoredUnlimited,
      fragBlockedByCover,
      fragDidNotCarveWalls,
      heBreachedStaticWall,
      heKilledInside,
      heSparedOutside,
      heDemolishedBarrier,
      heDroneDesignatingNotCooking,
      heDroneFlippedToStrike,
      heDroneFlippedBackToRocket,
      heDroneCancelNoLaunch,
      heRocketDroneActive,
      heRocketBreachedWallAndKilled,
      heRocketChainExplodedBarrel,
      heStrikeDroneActive,
      heStrikeDemolishedAndKilled,
      missionHeRocketLaunched,
      missionHeStrikeLaunched,
      airstrikeHeRocketLaunched,
      airstrikeHeStrikeLaunched,
      sandboxDefaultDelivery,
      novaDesignatingNotCooking,
      novaModeToggledLive,
      novaCancelNoLaunch,
      playerDroneActiveNotGrenade,
      novaVaporizedInsideBot,
      novaSparedOutsideBot,
      novaVaporizedBarrelSilently,
      orbitDroneActive,
      novaErasedBarrierCompletely,
      missionDefaultPlayerDelivery,
      overlappingNovasUnified,
      craterWalkableBelowGround,
      novaCarvedCleanWallHole,
      restoredWallAfterReset,
      restoredBarrierAfterReset,
      zeroCarvesAfterReset,
      sceneLeakFree,
      ironspireDefaultOrbit,
      firstSlot6IsJdam,
      secondSlot6IsNova,
      slot6ToggledPlayer,
      slot6ToggledBackOrbit,
      novaStrikeCalled,
      novaStrikeUsedOrbit,
      novaBombCrateredBase,
      novaMegaCraterWalkable,
      playerMegaCrateredBase,
      jdamCraterStyleDistinct,
      restoreClearsStyle,
      dspClean,
    }
  })

  expect(results).toEqual({
    sandboxDefaultUnlimited: true,
    cycleSeq: ['frag', 'he', 'he_rocket', 'he_strike', 'nova', 'frag'],
    limitedStart: true,
    afterOneThrow: true,
    aimNoCookActive: true,
    aimCycleLive: true,
    rmbCancelSafe: true,
    swapCancelSafe: true,
    cookingActive: true,
    rmbCannotCancelLiveCook: true,
    cancelSafe: true,
    aimThrowFullFuse: true,
    cookWorked: true,
    keyRCookWorked: true,
    missionDefaultUnlimited: true,
    airstrikeDefaultUnlimited: true,
    manualTacticalSupply: true,
    sandboxRestoredUnlimited: true,
    fragBlockedByCover: true,
    fragDidNotCarveWalls: true,
    heBreachedStaticWall: true,
    heKilledInside: true,
    heSparedOutside: true,
    heDemolishedBarrier: true,
    heDroneDesignatingNotCooking: true,
    heDroneFlippedToStrike: true,
    heDroneFlippedBackToRocket: true,
    heDroneCancelNoLaunch: true,
    heRocketDroneActive: true,
    heRocketBreachedWallAndKilled: true,
    heRocketChainExplodedBarrel: true,
    heStrikeDroneActive: true,
    heStrikeDemolishedAndKilled: true,
    missionHeRocketLaunched: true,
    missionHeStrikeLaunched: true,
    airstrikeHeRocketLaunched: true,
    airstrikeHeStrikeLaunched: true,
    sandboxDefaultDelivery: true,
    novaDesignatingNotCooking: true,
    novaModeToggledLive: true,
    novaCancelNoLaunch: true,
    playerDroneActiveNotGrenade: true,
    novaVaporizedInsideBot: true,
    novaSparedOutsideBot: true,
    novaVaporizedBarrelSilently: true,
    orbitDroneActive: true,
    novaErasedBarrierCompletely: true,
    missionDefaultPlayerDelivery: true,
    overlappingNovasUnified: true,
    craterWalkableBelowGround: true,
    novaCarvedCleanWallHole: true,
    restoredWallAfterReset: true,
    restoredBarrierAfterReset: true,
    zeroCarvesAfterReset: true,
    sceneLeakFree: true,
    ironspireDefaultOrbit: true,
    firstSlot6IsJdam: true,
    secondSlot6IsNova: true,
    slot6ToggledPlayer: true,
    slot6ToggledBackOrbit: true,
    novaStrikeCalled: true,
    novaStrikeUsedOrbit: true,
    novaBombCrateredBase: true,
    novaMegaCraterWalkable: true,
    playerMegaCrateredBase: true,
    jdamCraterStyleDistinct: true,
    restoreClearsStyle: true,
    dspClean: true,
  })
})

test('live browser E2E: grenade HUD slot, T cycling, G cook/throw, crouch throw, Esc settings & LD-9 Nova optics', async ({
  page,
}, info) => {
  test.setTimeout(180_000)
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

  // 2. Press T to cycle FRAG -> HE -> HE ROCKET -> HE STRIKE -> NOVA
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('HE')
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('HE ROCKET')
  await expect(page.locator('#grenadeCount')).toHaveText('∞')

  // Hold G on HE ROCKET -> designates player rocket-drone (never cooks!), R flips live to HE STRIKE, RMB cancels!
  await page.keyboard.down('KeyG')
  await expect(page.locator('#grenadeSlot')).toHaveClass(/aiming/)
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/cooking/)
  await expect(page.locator('#message')).toContainText('DESIGNATING M-99R HE ROCKET')
  await expect(page.locator('#message')).toContainText('ROCKET DRONE')
  await page.keyboard.press('KeyR')
  await expect(page.locator('#grenadeTag')).toHaveText('HE STRIKE')
  await expect(page.locator('#message')).toContainText('DESIGNATING M-99S HE STRIKE')
  await expect(page.locator('#message')).toContainText('ORBITAL DRONE')
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/cooking/)
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(50)
  await page.mouse.up({ button: 'right' })
  await page.keyboard.up('KeyG')
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/aiming/)

  // Press T from HE STRIKE -> NOVA
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('NOVA')
  await snapshot('hud-nova-selected')

  // 3. Hold G to DESIGNATE Nova Strike Drone spot (NEVER hand-thrown or cooked! Toggle Player <-> Orbit via [R], cancel via RMB, launch via LMB/release G!)
  await page.keyboard.down('KeyG')
  await expect(page.locator('#grenadeSlot')).toHaveClass(/aiming/)
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/cooking/)
  await expect(page.locator('#message')).toContainText('DESIGNATING M-1000 NOVA')
  await expect(page.locator('#message')).toContainText('ROCKET DRONE')
  await page.waitForTimeout(200)
  await snapshot('aiming-nova-arc')
  // Press R while designating Nova to toggle live to Orbital Drone mode!
  await page.keyboard.press('KeyR')
  await expect(page.locator('#message')).toContainText('ORBITAL DRONE')
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/cooking/)
  // Right-click while designating cancels safely without launching!
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(60)
  await page.mouse.up({ button: 'right' })
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/aiming/)
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/cooking/)
  await page.keyboard.up('KeyG')
  await page.waitForTimeout(80)

  // Now hold G to designate & click LMB to launch fast Orbital Nova Drone immediately (zero cooking!)
  await page.keyboard.down('KeyG')
  await expect(page.locator('#grenadeSlot')).toHaveClass(/aiming/)
  await page.mouse.down({ button: 'left' })
  await page.waitForTimeout(60)
  await page.mouse.up({ button: 'left' })
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/aiming/)
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/cooking/)
  await page.keyboard.up('KeyG')
  // Walk right & turn directly toward the stacked grey/orange shipping containers to bite BOTH container & ground!
  await page.waitForTimeout(300)
  await page.keyboard.down('KeyD')
  await page.waitForTimeout(1800)
  await page.keyboard.up('KeyD')
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(820)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('KeyG')
  await page.keyboard.press('KeyR') // toggle back to Player Rocket-Drone!
  await page.waitForTimeout(120)
  await page.keyboard.up('KeyG')
  // Turn slightly left for an overlapping crater right next to the container bite!
  await page.waitForTimeout(450)
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(360)
  await page.keyboard.up('ArrowLeft')
  await page.keyboard.down('KeyG')
  await page.waitForTimeout(120)
  await page.keyboard.up('KeyG')
  // Wait for all 3 Nova drones to impact & cool into dark volcanic obsidian, then capture front + oblique multi-angle views!
  await page.waitForTimeout(4500)
  await page.keyboard.down('KeyA')
  await page.waitForTimeout(1200)
  await page.keyboard.up('KeyA')
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(240)
  await page.keyboard.up('ArrowRight')
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(180)
  await page.keyboard.up('ArrowDown')
  await snapshot('multi-nova-front')

  // Strafe further right & look back across the overlapping craters and straight into the carved container cavity!
  await page.keyboard.down('KeyD')
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(1500)
  await page.keyboard.up('KeyD')
  await page.keyboard.up('KeyW')
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(520)
  await page.keyboard.up('ArrowLeft')
  await snapshot('multi-nova-oblique')

  await page.keyboard.down('ArrowUp')
  await page.waitForTimeout(180)
  await page.keyboard.up('ArrowUp')

  // 4. Crouch (Left Ctrl) + T cycle, G aim & R cook works seamlessly without browser shortcut hijack
  await page.keyboard.down('ControlLeft')
  await page.keyboard.press('KeyT')
  await expect(page.locator('#grenadeTag')).toHaveText('FRAG')
  await page.keyboard.down('KeyG')
  await expect(page.locator('#grenadeSlot')).toHaveClass(/aiming/)
  await expect(page.locator('#message')).toContainText(/AIMING M-67 FRAG\s+·\s+\d+m/)
  await page.keyboard.press('KeyR')
  await expect(page.locator('#grenadeSlot')).toHaveClass(/cooking/)
  await page.keyboard.up('KeyG')
  await expect(page.locator('#grenadeSlot')).not.toHaveClass(/cooking/)
  await page.keyboard.up('ControlLeft')

  // 5. Esc Command Center -> Arsenal tab: tune Grenade supply to finite limit ('2'), tune Nova delivery, HE & Nova blast radii!
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="arsenal"]').click()
  await expect(page.locator('#grenadeSupply')).toHaveValue('unlimited')
  await page.locator('#grenadeSupply').selectOption('2')
  await page.locator('#novaDelivery').selectOption('auto')
  await expect(page.locator('#novaDelivery')).toHaveValue('auto')
  await page.locator('#heBlastRadius').fill('8')
  await page.locator('#heBlastRadius').dispatchEvent('input')
  await expect(page.locator('#heBlastRadiusOut')).toHaveText('8.0m')
  await page.locator('#novaBlastRadius').fill('6')
  await page.locator('#novaBlastRadius').dispatchEvent('input')
  await expect(page.locator('#novaBlastRadiusOut')).toHaveText('6.0m')
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page.locator('#grenadeCount')).toHaveText('2')

  // Aim Frag and cancel with RMB -> count stays at 2!
  await page.keyboard.down('KeyG')
  await expect(page.locator('#grenadeSlot')).toHaveClass(/aiming/)
  await page.mouse.down({ button: 'right' })
  await page.waitForTimeout(50)
  await page.mouse.up({ button: 'right' })
  await page.keyboard.up('KeyG')
  await expect(page.locator('#grenadeCount')).toHaveText('2')

  // Throw one frag -> count decrements cleanly from 2 to 1!
  await page.keyboard.down('KeyG')
  await page.waitForTimeout(80)
  await page.keyboard.up('KeyG')
  await expect(page.locator('#grenadeCount')).toHaveText('1')

  // Restore unlimited before switching to Mission so we verify Mission defaults + unlimited across modes
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#defaults').click()
  await expect(page.locator('#grenadeSupply')).toHaveValue('unlimited')
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page.locator('#grenadeCount')).toHaveText('∞')

  // 6. Switch to Mission sector (Blackglass Compound) -> defaults to Unlimited (∞) for ALL 5 ordnance types!
  await page.keyboard.press('F2')
  await expect(page.locator('#levelMenu')).toBeVisible()
  await page.locator('#levelMenu .levelCard[data-sector="mission"] .levelDeploy').click()
  await expect(page.locator('#grenadeTag')).toHaveText('FRAG')
  await expect(page.locator('#grenadeCount')).toHaveText('∞')
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('HE')
  await expect(page.locator('#grenadeCount')).toHaveText('∞')
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('HE ROCKET')
  await expect(page.locator('#grenadeCount')).toHaveText('∞')
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('HE STRIKE')
  await expect(page.locator('#grenadeCount')).toHaveText('∞')
  await page.keyboard.press('t')
  await expect(page.locator('#grenadeTag')).toHaveText('NOVA')
  await expect(page.locator('#grenadeCount')).toHaveText('∞')

  // Verify Restore Defaults in Mission mode ALSO restores Unlimited (∞)!
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu')).toBeVisible()
  await page.locator('#ccNav .ccNavBtn[data-tab="arsenal"]').click()
  await page.locator('#grenadeSupply').selectOption('tactical')
  await expect(page.locator('#grenadeSupply')).toHaveValue('tactical')
  await page.locator('#defaults').click()
  await expect(page.locator('#grenadeSupply')).toHaveValue('unlimited')
  await page.locator('#resume').click()
  await expect(page.locator('#menu')).toBeHidden()
  await expect(page.locator('#grenadeCount')).toHaveText('∞')

  // 7. Slot [6] Ordnance stack: press 6 -> LD-9 Valkyrie, press 6 again -> LD-9 Nova + cyan optical HUD!
  await page.keyboard.press('6')
  await expect(page.locator('#gunName')).toContainText('LD-9 VALKYRIE')
  await expect(page.locator('#stackBar')).toBeVisible()
  await expect(page.locator('#stackBar .active')).toHaveText('AIR STRIKE')
  await page.keyboard.press('6')
  await expect(page.locator('#gunName')).toContainText('LD-9 NOVA')
  await expect(page.locator('#stackBar .active')).toHaveText('NOVA BOMB')
  await expect(page.locator('#ammoModeBtn')).toBeVisible()
  await expect(page.locator('#ammoModeList .active')).toHaveText('PLAYER')
  await page.keyboard.press('b')
  await expect(page.locator('#ammoModeList .active')).toHaveText('ORBITAL')
  await page.keyboard.press('b')
  await expect(page.locator('#ammoModeList .active')).toHaveText('PLAYER')
  await page.mouse.down({ button: 'right' })
  await expect(page.locator('#designatorHud')).toBeVisible()
  await expect(page.locator('#designatorHud')).toHaveClass(/nova/)
  await expect(page.locator('#desHeader')).toContainText('LD-9 NOVA')
  await page.waitForTimeout(160)
  await snapshot('nova-designator-optics')
  await page.mouse.up({ button: 'right' })

  // 8. Deploy to Ironspire Vault & call an LD-9 Nova Bomb Airstrike -> verify colossal smooth Nova Crater from overlook & rim!
  await page.keyboard.press('F2')
  await expect(page.locator('#levelMenu')).toBeVisible()
  await page.locator('#levelMenu .levelCard[data-sector="airstrike"] .levelDeploy').click()
  await page.keyboard.press('6')
  await page.keyboard.press('6')
  await expect(page.locator('#gunName')).toContainText('LD-9 NOVA')
  await page.keyboard.press('b')
  await expect(page.locator('#ammoModeList .active')).toHaveText('ORBITAL')
  // Open optical designator HUD & tap pitch down gently until #desStatus locks directly onto Ironspire Base!
  // Fire with mouse.down/up in place (no cursor teleport -> no spurious mousemove pitch whip!).
  await page.mouse.down({ button: 'right' })
  await expect(page.locator('#designatorHud')).toBeVisible()
  for (let step = 0; step < 12; step++) {
    const statusText = (await page.locator('#desStatus').textContent()) ?? ''
    if (statusText.includes('BASE LOCKED')) break
    await page.keyboard.down('ArrowDown')
    await page.waitForTimeout(55)
    await page.keyboard.up('ArrowDown')
    await page.waitForTimeout(80)
  }
  await expect(page.locator('#desStatus')).toContainText('BASE LOCKED', { timeout: 6000 })
  await page.mouse.down({ button: 'left' })
  await page.waitForTimeout(90)
  await page.mouse.up({ button: 'left' })
  await page.mouse.up({ button: 'right' })
  await expect(page.locator('#message')).toContainText('NOVA BOMB DESIGNATED')
  // Wait for twin Valkyrie flyover + Nova Bomb drop + blinding flash + cooling into giant 46m obsidian hemisphere!
  await page.waitForTimeout(7800)
  await snapshot('ironspire-nova-overlook')

  // Sprint down the overlook ramp toward the south rim of the colossal 46m obsidian hemisphere!
  await page.keyboard.down('ShiftLeft')
  await page.keyboard.down('KeyW')
  await page.waitForTimeout(4200)
  await page.keyboard.up('KeyW')
  await page.keyboard.up('ShiftLeft')
  await page.keyboard.down('ArrowDown')
  await page.waitForTimeout(320)
  await page.keyboard.up('ArrowDown')
  await snapshot('ironspire-nova-rim')

  expect(errors).toEqual([])
})

test('super-soldier Frag & HE throw range, exact preview-to-detonation precision, crosshair convergence & strafe stability', async ({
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

    /**
     * Aim, hold [G] to capture the live predicted landing point & range, release [G] to throw,
     * and step the real simulation until detonation to measure true range, lateral drift & preview error!
     */
    function measureThrow(
      kind: 'frag' | 'he',
      pos: InstanceType<typeof V>,
      yaw: number,
      pitch: number,
      strafeVelX = 0,
    ) {
      g.settings.god = true
      g.settings.hostile = false
      g.setGrenadeSupply('unlimited')
      g.selectGrenade(kind)
      g.player.setTranslation(pos, true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.velocity.set(strafeVelX, 0, 0)
      g.yaw = yaw
      g.pitch = pitch
      g.look()
      // Aim without cooking so grenadePreviewLanding updates cleanly
      g.key('KeyG')
      g.velocity.set(strafeVelX, 0, 0)
      g.tick()
      const predicted = g.grenadePreviewLanding.clone()
      const previewRange = g.grenadePreviewRange
      const eyeStart = g.eye.clone()

      // Release G to throw with exact same state (pin position before release tick so drift measures true launch alignment!)
      g.player.setTranslation(pos, true)
      g.world.propagateModifiedBodyPositionsToColliders()
      g.look()
      const eyeAtThrow = g.eye.clone()
      g.keys.delete('KeyG')
      g.velocity.set(strafeVelX, 0, 0)
      g.tick()
      const gr = g.grenades[g.grenades.length - 1]
      const spawned = !!gr
      const lastPos = gr ? gr.pos.clone() : new V()
      let firstGroundPos: InstanceType<typeof V> | null = null
      let prevVy = gr ? gr.vel.y : 0
      for (let t = 0; t < 240 && g.grenades.includes(gr); t++) {
        lastPos.copy(gr.pos)
        g.tick()
        if (!firstGroundPos && prevVy < -1.5 && gr.vel.y >= -0.5) {
          firstGroundPos = gr.pos.clone()
        }
        prevVy = gr.vel.y
      }
      const horizRange = Math.hypot(lastPos.x - eyeStart.x, lastPos.z - eyeStart.z)
      const previewError = lastPos.distanceTo(predicted)
      const postBounceRoll = firstGroundPos
        ? Math.hypot(lastPos.x - firstGroundPos.x, lastPos.z - firstGroundPos.z)
        : 0
      return {
        spawned,
        horizRange,
        previewRange,
        previewError,
        driftX: Math.abs(lastPos.x - eyeAtThrow.x),
        finalPos: lastPos,
        postBounceRoll,
      }
    }

    // 1. Open canyon long-range super-soldier throws on Ironspire Vault (Overlook at z=46 -> 100m+ clear valley!)
    g.setMode('airstrike')
    g.settings.god = true
    g.settings.hostile = false
    g.setArchetype('vanguard', false)
    run(4)
    const overlookPos = new V(0, 4.2 + 0.93, 46.0)

    const fragFlat = measureThrow('frag', overlookPos, 0, 0)
    const heFlat = measureThrow('he', overlookPos, 0, 0)
    const fragLong = measureThrow('frag', overlookPos, 0, 0.46) // ~26.4 deg arc
    const heLong = measureThrow('he', overlookPos, 0, 0.5) // ~28.6 deg arc

    // Juggernaut throws even further than Vanguard!
    g.setArchetype('juggernaut', false)
    const juggFragLong = measureThrow('frag', overlookPos, 0, 0.46)
    g.setArchetype('vanguard', false)

    // 2. Dustfall Range precision tests: level center-line, elevated mid-range, strafing sideways, and wall bank-shot!
    g.setMode('sandbox')
    g.settings.god = true
    g.settings.hostile = false
    run(4)

    // Level throw down exact center lane (x = 0, yaw = 0) -> zero left-hand parallax drift!
    const fragCenter = measureThrow('frag', new V(0, 0.93, 14.3), 0, 0)
    g.reset()
    const heCenter = measureThrow('he', new V(0, 0.93, 14.3), 0, 0)

    // High-speed sideways strafing throw (+7.5 m/s lateral velocity!) -> super-soldier stabilization keeps it dead-center!
    g.reset()
    const fragStrafe = measureThrow('frag', new V(0, 0.93, 14.3), 0, 0, 7.5)
    g.reset()
    const heStrafe = measureThrow('he', new V(0, 0.93, 14.3), 0, 0, -7.5)

    // Wall bank-shot angled at the West concrete perimeter wall (x = -22) -> preview matches bank & settle!
    g.reset()
    const fragBank = measureThrow('frag', new V(-14.0, 0.93, 10.0), 0.72, 0.05)
    g.reset()
    const heBank = measureThrow('he', new V(-14.0, 0.93, 10.0), 0.72, 0.05)

    return {
      fragFlatRange: fragFlat.horizRange,
      heFlatRange: heFlat.horizRange,
      fragLongRange: fragLong.horizRange,
      heLongRange: heLong.horizRange,
      juggThrowsFurther: juggFragLong.horizRange > fragLong.horizRange + 3.0,
      fragFlatPreviewErr: fragFlat.previewError,
      heFlatPreviewErr: heFlat.previewError,
      fragLongPreviewErr: fragLong.previewError,
      heLongPreviewErr: heLong.previewError,
      fragCenterPreviewErr: fragCenter.previewError,
      heCenterPreviewErr: heCenter.previewError,
      fragBankPreviewErr: fragBank.previewError,
      heBankPreviewErr: heBank.previewError,
      fragCenterDriftX: fragCenter.driftX,
      heCenterDriftX: heCenter.driftX,
      fragStrafeDriftX: fragStrafe.driftX,
      heStrafeDriftX: heStrafe.driftX,
      fragLongRoll: fragLong.postBounceRoll,
      heLongRoll: heLong.postBounceRoll,
      previewRangeSynced: Math.abs(fragLong.previewRange - fragLong.horizRange) < 0.25,
    }
  })

  // Much further super-soldier range for BOTH Frag and HE
  expect(res.fragFlatRange).toBeGreaterThan(22)
  expect(res.heFlatRange).toBeGreaterThan(20)
  expect(res.fragLongRange).toBeGreaterThan(58)
  expect(res.heLongRange).toBeGreaterThan(52)
  expect(res.juggThrowsFurther).toBe(true)

  // Pinpoint preview-to-detonation accuracy (<0.18m error even across 60m+ arcs and wall bank-shots!)
  expect(res.fragFlatPreviewErr).toBeLessThan(0.18)
  expect(res.heFlatPreviewErr).toBeLessThan(0.18)
  expect(res.fragLongPreviewErr).toBeLessThan(0.18)
  expect(res.heLongPreviewErr).toBeLessThan(0.18)
  expect(res.fragCenterPreviewErr).toBeLessThan(0.18)
  expect(res.heCenterPreviewErr).toBeLessThan(0.18)
  expect(res.fragBankPreviewErr).toBeLessThan(0.18)
  expect(res.heBankPreviewErr).toBeLessThan(0.18)
  expect(res.previewRangeSynced).toBe(true)

  // Zero left-hand parallax drift & full strafe-stabilized crosshair accuracy!
  expect(res.fragCenterDriftX).toBeLessThan(0.15)
  expect(res.heCenterDriftX).toBeLessThan(0.15)
  expect(res.fragStrafeDriftX).toBeLessThan(0.15)
  expect(res.heStrafeDriftX).toBeLessThan(0.15)

  // Controlled tactical ground settle (never skids 20m past target on 60m throws!)
  expect(res.fragLongRoll).toBeLessThan(8.5)
  expect(res.heLongRoll).toBeLessThan(6.0)
})

test('HE crater seam integrity: watertight 360° rim parity, overlapping craters, DoubleSide desert ground & zero world see-through from inside crater', async ({
  page,
}) => {
  test.setTimeout(90_000)

  // 1. Deterministic geometry, physics & CPU/GLSL parity checks on HE craters (single + overlapping + non-floor)
  await page.route('**/simulation', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<div id="markers"></div>' }),
  )
  await page.goto('/simulation')

  const sim = await page.evaluate(async () => {
    const harnessUrl = '/tests/harness.ts'
    const { createSandbox, V }: typeof import('./harness') = await import(harnessUrl)
    const desertUrl = '/src/desert.ts'
    const { desert }: typeof import('../src/desert') = await import(desertUrl)
    const g = await createSandbox()
    const dEnv = desert(g.scene, { highQualityShadows: false })
    for (const m of dEnv.carvableMeshes) g.attachWorldCarvableMesh(m)

    g.setMode('airstrike')
    g.settings.hostile = false
    g.settings.god = true

    // Verify desert ground plane uses Three.js DoubleSide (2) so rays from inside craters below y = -0.018 never see through!
    const desertGroundMesh = dEnv.carvableMeshes[0]
    const desertGroundDoubleSide =
      !Array.isArray(desertGroundMesh.material) && desertGroundMesh.material.side === 2

    // Carve an HE Strike crater on open Ironspire desert sand (-32, 0.1, 20) completely clear of walls/barriers/ramps,
    // plus a disjoint overlapping pair of HE craters across the approach tarmac & East desert (2, 0.1, 22.5) + (6.5, 0.1, 23.5)!
    const rSingle = g.destruction.applyCarve(new V(-32, 0.1, 20), 7.5, 'he')
    const rOvl1 = g.destruction.applyCarve(new V(2, 0.1, 22.5), 7.5, 'he')
    const rOvl2 = g.destruction.applyCarve(new V(6.5, 0.1, 23.5), 6.2, 'he')
    g.tick()

    const records = g.destruction.records
    const rec0 = records[0]
    const gAny = g as unknown as {
      destruction: {
        craterPatches: {
          mesh: { geometry: { attributes: { position: { count: number; getY: (i: number) => number } } } }
          collider: unknown
        }[]
      }
      rayEnvironment: (
        o: InstanceType<typeof V>,
        d: InstanceType<typeof V>,
        max: number,
      ) => { timeOfImpact: number } | null
    }
    const patchCount = gAny.destruction.craterPatches.length // 1 single + 1 merged overlapping cluster = 2

    // Sample 36 angles around the HE crater rim:
    // - Inside the rim (92% of effR): isPointCarved(x, 0, z) MUST be true AND physics floor dips cleanly below y = -0.05!
    // - Outside the rim (108% of effR): isPointCarved(x, 0, z) MUST be false AND floor stays flush near y = 0!
    // - Right at the rim boundary: crater visual mesh vertices MUST rise all the way above CRATER_RIM_Y (-0.016)
    //   so no wavy discard gap ever opens below ground level!
    const evalHeRimFactor = (dx: number, dz: number, seed: number) => {
      const ang = Math.atan2(dz, dx)
      return (
        0.91 +
        Math.sin(ang * 3 + seed * 0.8) * 0.032 +
        Math.sin(ang * 5 + seed * 1.7) * 0.036 +
        Math.cos(ang * 9 - seed * 2.3) * 0.022
      )
    }
    let rimCarveParityOk = true
    let rimFloorContinuous = true
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * Math.PI * 2
      const dx = Math.cos(a)
      const dz = Math.sin(a)
      const effR = rec0.groundRadius * evalHeRimFactor(dx, dz, rec0.seed)
      const ix = rec0.center.x + dx * (effR * 0.9)
      const iz = rec0.center.z + dz * (effR * 0.9)
      const ox = rec0.center.x + dx * (effR * 1.08)
      const oz = rec0.center.z + dz * (effR * 1.08)
      if (!g.destruction.isPointCarved(ix, 0.0, iz) || g.destruction.isPointCarved(ox, 0.0, oz)) {
        rimCarveParityOk = false
      }
      const hitIn = gAny.rayEnvironment(new V(ix, 2.0, iz), new V(0, -1, 0), 8)
      const hitOut = gAny.rayEnvironment(new V(ox, 2.0, oz), new V(0, -1, 0), 8)
      if (!hitIn || !hitOut) {
        rimFloorContinuous = false
      } else {
        const yIn = 2.0 - hitIn.timeOfImpact
        const yOut = 2.0 - hitOut.timeOfImpact
        if (yIn < -2.1 || yIn > 0.08 || Math.abs(yOut) > 0.08) rimFloorContinuous = false
      }
    }

    // Verify visual crater patch geometry has solid rim skirt vertices reaching >= -0.016 (CRATER_RIM_Y)
    const patch0Pos = gAny.destruction.craterPatches[0].mesh.geometry.attributes.position
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 0; i < patch0Pos.count; i++) {
      const y = patch0Pos.getY(i)
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    const visualBowlCoversRim = minY < -1.4 && maxY >= -0.01

    // Drop player inside the tarmac/sand overlapping HE crater and crouch so eye.y < 0 (exact repro of seeing-under-world camera height!)
    g.crouching = true
    g.crouch = 1
    g.player.setTranslation(new V(2, -0.5, 22.5), true)
    g.world.propagateModifiedBodyPositionsToColliders()
    g.velocity.setScalar(0)
    for (let i = 0; i < 45; i++) g.tick()
    g.look()
    const crouchedInCraterGrounded = g.grounded && g.player.translation().y < -0.5 && g.eye.y < -0.05

    // Verify non-floor HE carve inside already-cratered Ironspire Base sets groundRadius = 0 and never punches phantom ground holes
    g.sector.craterBase?.('nova')
    g.destruction.clearBaseCarvings()
    const airCarve = g.destruction.applyCarve(new V(0, 0.2, -10), 6.0, 'he')
    const noPhantomGroundHole = airCarve.groundRadius === 0 && !g.destruction.isPointCarved(0, -0.01, -10)

    return {
      desertGroundDoubleSide,
      groundCrateredAll: rSingle.groundCratered && rOvl1.groundCratered && rOvl2.groundCratered,
      patchCount,
      rimCarveParityOk,
      rimFloorContinuous,
      visualBowlCoversRim,
      crouchedInCraterGrounded,
      noPhantomGroundHole,
    }
  })

  expect(sim.desertGroundDoubleSide).toBe(true)
  expect(sim.groundCrateredAll).toBe(true)
  expect(sim.patchCount).toBe(2)
  expect(sim.rimCarveParityOk).toBe(true)
  expect(sim.rimFloorContinuous).toBe(true)
  expect(sim.visualBowlCoversRim).toBe(true)
  expect(sim.crouchedInCraterGrounded).toBe(true)
  expect(sim.noPhantomGroundHole).toBe(true)
})
