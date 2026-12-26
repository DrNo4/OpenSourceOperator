import './style.css'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { Hud, el } from './hud'
import { desert } from './desert'
import { PostFX } from './postfx'
import { Sandbox, step } from './sandbox'
import { SABER_KIT, TOTAL_KITS } from './weapons'
import { View } from './view'

async function start() {
  await Promise.all([R.init(), document.fonts?.load('900 240px "Barlow Condensed"').catch(() => undefined)])
  const canvas = el<HTMLCanvasElement>('viewport')
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.toneMapping = T.NoToneMapping // Handled inside HDR PostFX ACES Filmic composite pass
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.autoClear = false

  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(68, 1, 0.045, 210)
  const { bakeSky, updateAtmosphere } = desert(scene)
  const g = new Sandbox(scene, camera)
  const view = new View(g)
  const post = new PostFX(renderer)
  bakeSky(renderer, view.scene)

  let state: 'ready' | 'running' | 'paused' = 'ready'
  let contextLost = false
  let locked = false,
    queuedFire = false
  let rafId = 0
  let last = performance.now(),
    acc = 0,
    frames = 0,
    elapsed = 0,
    wind = 0

  const draw = () => {
    if (contextLost) return
    const lowHealth = Math.max(0, Math.min(1, (45 - g.health) / 45))
    post.render(
      scene,
      camera,
      view.root.visible ? view.scene : null,
      view.root.visible ? view.camera : null,
      {
        time: g.time,
        bulletTime: g.bulletTimeBlend,
        damage: Math.max(0, g.damage),
        lowHealth,
        suppression: g.suppression,
        shake: g.shake,
        flash: g.blastFlash,
      },
    )
  }
  const stopLoop = () => {
    if (rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
  }
  const startLoop = () => {
    if (rafId || state === 'paused' || document.hidden || contextLost) return
    last = performance.now()
    rafId = requestAnimationFrame(frame)
  }
  const resize = () => {
    const w = Math.max(1, innerWidth)
    const h = Math.max(1, innerHeight)
    const dpr = Math.min(devicePixelRatio, 1.6) * g.settings.quality
    renderer.setPixelRatio(dpr)
    renderer.setSize(w, h)
    post.resize(w, h, dpr)
    view.resize()
    if (state === 'paused' && !contextLost) draw()
  }
  addEventListener('resize', resize)
  resize()
  const hud = new Hud(g, resize)
  const pause = () => {
    state = 'paused'
    stopLoop()
    acc = frames = elapsed = 0
    g.release()
    queuedFire = false
    g.fx.audio.updateContinuous(0.016, {
      active: false,
      time: g.time,
      bulletTimeBlend: 0,
      saberActive: false,
      saberMotion: 0,
      saberGuard: false,
    })
    hud.prepare()
    el('menu').hidden = false
    el('hud').hidden = true
    canvas.style.cursor = 'default'
    try {
      if (document.pointerLockElement) document.exitPointerLock()
    } catch {}
  }
  const play = () => {
    state = 'running'
    el('menu').hidden = true
    el('hud').hidden = false
    el('prompt').hidden = true
    canvas.focus()
    canvas.style.cursor = 'none'
    g.fx.audio.start()
    startLoop()
    // Embedded browsers can deny mouse capture. Relative motion still works over the canvas.
    try {
      canvas.requestPointerLock()?.catch(() => g.say('Mouse capture unavailable · Esc for menu', 2))
    } catch {
      g.say('Mouse capture unavailable · Esc for menu', 2)
    }
  }
  el('pause').onclick = pause
  el('resume').onclick = play
  document.addEventListener('pointerlockchange', () => {
    const isLocked = document.pointerLockElement === canvas
    if (isLocked && state !== 'running') {
      locked = false
      try {
        document.exitPointerLock?.()
      } catch {}
      return
    }
    const wasLocked = locked
    locked = isLocked
    if (wasLocked && !locked && state === 'running') pause()
  })
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    contextLost = true
    stopLoop()
    if (state === 'running') pause()
  })
  canvas.addEventListener('webglcontextrestored', () => {
    if (renderer.getContext().isContextLost()) return
    contextLost = false
    bakeSky(renderer, view.scene)
    post.recreate()
    resize()
    if (state !== 'paused') startLoop()
  })
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onmousedown = (e) => {
    if (state === 'ready') {
      play()
      return
    }
    if (state !== 'running') return
    if (e.button === 0) {
      queuedFire = !g.held
      g.key('Fire')
    }
    if (e.button === 1) {
      e.preventDefault()
      g.key('BulletTime')
    }
    if (e.button === 2) g.key('AltFire')
  }
  addEventListener('mouseup', (e) => {
    if (e.button === 0) g.keys.delete('Fire')
    if (e.button === 2) g.keys.delete('AltFire')
  })
  addEventListener('mousemove', (e) => {
    if (state !== 'running') return
    const speed = 0.002 * g.settings.sensitivity * (g.aiming ? 0.62 : 1)
    g.yaw -= e.movementX * speed
    g.pitch = T.MathUtils.clamp(g.pitch - e.movementY * speed, -1.47, 1.47)
  })
  canvas.onwheel = (e) => {
    if (state === 'running') g.select((g.kit + (e.deltaY > 0 ? 1 : TOTAL_KITS - 1)) % TOTAL_KITS)
  }
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.altKey || e.ctrlKey) return
    if (e.code === 'Escape') {
      if (state === 'paused') play()
      else pause()
    } else if (state === 'running') {
      if (e.code === 'Space') e.preventDefault()
      g.key(e.code)
    }
  })
  addEventListener('keyup', (e) => g.keys.delete(e.code))
  addEventListener('blur', () => {
    if (state === 'running') pause()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (state === 'running') pause()
      else {
        stopLoop()
        frames = elapsed = 0
      }
    } else {
      startLoop()
    }
  })
  function frame(now: number) {
    rafId = 0
    const dt = Math.max(0, (now - last) / 1000)
    last = now
    if (state === 'paused' || contextLost) return
    if (state === 'running') {
      acc += Math.min(dt, 0.15)
      while (acc >= step) {
        const tap = queuedFire && !g.keys.has('Fire')
        if (tap) g.keys.add('Fire')
        g.tick()
        if (tap) g.keys.delete('Fire')
        queuedFire = false
        acc -= step
      }
    }
    const clampedDt = Math.min(dt, 0.1)
    wind += clampedDt * g.worldScale
    g.animateRange(wind)
    g.sync(acc / step)
    g.look(g.renderPosition)
    updateAtmosphere(wind, camera.quaternion)
    view.update(clampedDt)
    g.fx.audio.updateContinuous(clampedDt, {
      active: state === 'running',
      time: g.time,
      bulletTimeBlend: g.bulletTimeBlend,
      saberActive: g.kit === SABER_KIT && !g.held,
      saberMotion: Math.min(
        1,
        (g.swing > 0 ? 0.92 : 0) +
          (g.saberFlourishTime > 0 ? 0.72 : 0) +
          (g.dashTime > 0 ? 0.78 : 0) +
          g.motion * 0.38,
      ),
      saberGuard: g.guarding && g.kit === SABER_KIT,
      saberAngularVel: g.saberAngularVel,
      saberPanBias: g.saberPanBias,
      saberDeploy: g.saberDeploy,
      saberFlare: g.saberFlare,
    })
    hud.update()
    draw()
    frames++
    elapsed += dt
    if (elapsed > 0.6) {
      el('fps').textContent = `${Math.round(frames / elapsed)} FPS`
      frames = elapsed = 0
    }
    if (!document.hidden) {
      rafId = requestAnimationFrame(frame)
    }
  }
  frame(last)
  el('loading').hidden = true
}
start().catch((error) => {
  console.error(error)
  el('status').textContent = 'Could not load the range. Enable WebGL 2 and refresh.'
})
