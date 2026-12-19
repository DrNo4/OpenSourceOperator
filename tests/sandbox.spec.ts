import { test, expect } from '@playwright/test'

// Drive the real simulation at fixed steps without depending on the host GPU frame rate.
test('movement, physical interactions, damage and resets', async ({ page }) => {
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
      g.bots[0].body.setTranslation(new V(0, 1, 14.3 - distance), true)
      run(5)
    }
    g.key('KeyW')
    run(60)
    const walked = 14.3 - g.player.translation().z
    g.release()
    g.key('Space')
    run(21)
    const jumped = g.player.translation().y
    run(50)
    const landed = g.grounded
    setup(10)
    aim(new V(0, 1.75, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    const headshot = g.kills
    run(280)
    const respawn = g.bots[0].hp
    setup(10)
    g.select(1)
    run(20)
    aim(new V(0, 1.2, 4.3))
    g.key('Fire')
    run(1)
    g.release()
    run(25)
    const spell = g.bots[0].hp
    setup(8.5)
    g.select(2)
    run(20)
    g.key('KeyQ')
    run(15)
    const rush = g.kills
    const dash = 14.3 - g.player.translation().z
    setup(5)
    g.select(1)
    run(20)
    g.key('AltFire')
    run(1)
    g.release()
    const blast = g.bots[0].hp
    setup(7)
    g.select(2)
    run(20)
    const wall = g.world.createCollider(R.ColliderDesc.cuboid(2, 2, 0.25).setTranslation(0, 2, 9))
    run(2)
    g.key('KeyQ')
    run(15)
    const stopped = g.player.translation().z > 9 && g.bots[0].hp === 100
    g.world.removeCollider(wall, true)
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
    run(26)
    const thrown = g.kills
    g.reset()
    const restored = new V().copy(box.body.translation()).distanceTo(box.home)
    g.settings.hostile = true
    run(177)
    const armor = g.armor
    return {
      walked,
      jumped,
      landed,
      headshot,
      respawn,
      spell,
      blast,
      rush,
      dash,
      stopped,
      grab,
      thrown,
      restored,
      armor,
    }
  })
  expect(results).toMatchObject({
    landed: true,
    headshot: 1,
    respawn: 100,
    spell: 30,
    blast: 30,
    rush: 1,
    stopped: true,
    grab: true,
    thrown: 1,
  })
  expect(results.walked).toBeGreaterThan(5)
  expect(results.jumped).toBeGreaterThan(2)
  expect(results.dash).toBeCloseTo(7, 1)
  expect(results.restored).toBeLessThan(0.05)
  expect(results.armor).toBeLessThan(50)
})
