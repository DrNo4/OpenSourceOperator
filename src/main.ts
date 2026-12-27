import './style.css'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { Hud, el } from './hud'
import { desert } from './desert'
import { setSoftwareRenderMode } from './shaders'
import { PostFX } from './postfx'
import { Sandbox, step } from './sandbox'
import { SECTOR_CATALOG, type SectorId } from './sector'
import { TOTAL_KITS } from './weapons'
import { View } from './view'

async function start() {
  const fontLoad = document.fonts?.load('900 240px "Barlow Condensed"').catch(() => undefined)
  let fontTimer = 0
  const fontReady = fontLoad
    ? Promise.race([
        fontLoad,
        new Promise<void>((resolve) => {
          fontTimer = window.setTimeout(resolve, 1500)
        }),
      ]).finally(() => {
        if (fontTimer) {
          window.clearTimeout(fontTimer)
          fontTimer = 0
        }
      })
    : Promise.resolve()
  await Promise.all([R.init(), fontReady])
  const canvas = el<HTMLCanvasElement>('viewport')
  const renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.toneMapping = T.NoToneMapping // Handled inside HDR PostFX ACES Filmic composite pass
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.autoClear = false

  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(68, 1, 0.045, 280)
  const post = new PostFX(renderer)
  setSoftwareRenderMode(post.isSoftwareRenderer())
  const { bakeSky, updateAtmosphere, setArenaProfile, setCraterHole, syncShadowMap } = desert(scene, {
    highQualityShadows: !post.isSoftwareRenderer(),
    maxShadowSize: post.getMaxTargetSize(),
  })
  let openLevelMenuRef: (() => void) | undefined
  const g = new Sandbox(
    scene,
    camera,
    (mode) => setArenaProfile(mode),
    (active, cx, cz, radius) => setCraterHole(active, cx, cz, radius),
    () => openLevelMenuRef?.(),
  )
  const view = new View(g)
  bakeSky(renderer, view.scene)

  type LockSource = 'canvas' | 'resume' | 'escape' | 'key' | 'timer'
  let state: 'ready' | 'running' | 'paused' | 'levels' = 'ready'
  let contextLost = false
  let locked = false
  let everLocked = false
  let lockPending = false
  let needsPointerLock = false
  let captureUnsupported = false
  let lockAttemptId = 0
  let lastLockSource: LockSource = 'canvas'
  let lastUnlockAt = 0
  let unlockedPauseAt = 0
  let lockFallbackTimer = 0
  let retryLockTimer = 0
  let queuedFire = false
  let rafId = 0
  let last = performance.now(),
    acc = 0,
    frames = 0,
    elapsed = 0,
    wind = 0

  const promptEl = el('prompt')
  const promptTextEl = el('promptText')
  const setPrompt = (label: string, visible: boolean) => {
    if (promptTextEl.textContent !== label) promptTextEl.textContent = label
    promptEl.hidden = !visible
  }
  const clearLockTimers = () => {
    if (lockFallbackTimer) {
      window.clearTimeout(lockFallbackTimer)
      lockFallbackTimer = 0
    }
    if (retryLockTimer) {
      window.clearTimeout(retryLockTimer)
      retryLockTimer = 0
    }
  }
  const syncLocked = () => {
    locked = true
    everLocked = true
    lockPending = false
    needsPointerLock = false
    captureUnsupported = false
    clearLockTimers()
    setPrompt('Click to play', false)
    canvas.style.cursor = 'none'
  }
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
        lensBlood: g.lensBlood,
        lensBloodSeed: g.lensBloodSeed,
        lensBloodSlide: g.lensBloodSlide,
        lensDust: g.lensDust,
        outdoor: 1,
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
    if (rafId || state === 'paused' || state === 'levels' || document.hidden || contextLost) return
    last = performance.now()
    rafId = requestAnimationFrame(frame)
  }
  let hud!: Hud
  const resize = (forcePost = false) => {
    const w = Math.max(1, Number.isFinite(innerWidth) ? innerWidth : 1)
    const h = Math.max(1, Number.isFinite(innerHeight) ? innerHeight : 1)
    const rawDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
    const rawScale = Math.min(rawDpr, post.isSoftwareRenderer() ? 1 : 1.6) * g.settings.quality
    const maxDim = post.getMaxTargetSize()
    const maxSide = Math.max(w, h) * rawScale
    const dpr = maxSide > maxDim ? rawScale * (maxDim / maxSide) : rawScale
    if (!contextLost) {
      renderer.setPixelRatio(dpr)
      renderer.setSize(w, h)
      post.resize(w, h, dpr, forcePost)
    }
    view.resize()
    if (hud) hud.resize(w, h)
    if ((state === 'paused' || state === 'levels') && !contextLost) draw()
  }
  addEventListener('resize', () => resize())
  resize()
  let play!: (source: LockSource) => void
  let openLevelMenu!: () => void
  hud = new Hud(g, () => resize(), {
    openLevelMenu: () => openLevelMenu(),
    selectLevel: (id: SectorId, restart?: boolean) => {
      if (id !== g.mode) g.setMode(id)
      else if (restart) g.reset()
      hud.prepare()
      hud.prepareLevelMenu()
      play('resume')
    },
  })
  const onLockFailed = (attemptId: number, source: LockSource) => {
    if (attemptId !== lockAttemptId || !lockPending || state !== 'running') return
    if (document.pointerLockElement === canvas) {
      syncLocked()
      return
    }
    lockPending = false
    if (lockFallbackTimer) {
      window.clearTimeout(lockFallbackTimer)
      lockFallbackTimer = 0
    }
    const elapsedSinceUnlock = lastUnlockAt > 0 ? performance.now() - lastUnlockAt : Infinity
    const inCooldown = elapsedSinceUnlock < 1800
    const canRetry =
      typeof canvas.requestPointerLock === 'function' && (everLocked || inCooldown || source !== 'canvas')
    if (!canRetry) {
      captureUnsupported = true
      needsPointerLock = false
      setPrompt('Click to play', false)
      canvas.style.cursor = 'none'
      g.say('Mouse capture unavailable · Esc for menu', 2)
      return
    }
    needsPointerLock = true
    setPrompt('Click to lock mouse', true)
    canvas.style.cursor = 'default'
    // Chromium enforces a ~1.25s cooldown after Escape exits pointer lock, even on valid clicks.
    // Retry once automatically after the cooldown while transient user activation is still live.
    if (inCooldown && source !== 'timer' && !retryLockTimer) {
      const delay = Math.max(150, Math.ceil(1350 - elapsedSinceUnlock))
      retryLockTimer = window.setTimeout(() => {
        retryLockTimer = 0
        if (state === 'running' && !locked && !lockPending && needsPointerLock) {
          requestLock('timer')
        }
      }, delay)
    }
  }
  const requestLock = (source: LockSource) => {
    if (state !== 'running' || contextLost) return
    if (document.pointerLockElement === canvas) {
      syncLocked()
      return
    }
    if (lockPending) return
    const attemptId = ++lockAttemptId
    lastLockSource = source
    lockPending = true
    clearLockTimers()
    if (typeof canvas.requestPointerLock !== 'function') {
      onLockFailed(attemptId, source)
      return
    }
    if (source === 'canvas' || source === 'resume') {
      setPrompt('Click to lock mouse', false)
      canvas.style.cursor = 'none'
    }
    try {
      const result = canvas.requestPointerLock() as unknown as Promise<void> | undefined
      if (result && typeof result.then === 'function') {
        result.then(
          () => {
            if (attemptId !== lockAttemptId) return
            if (state === 'running' && document.pointerLockElement === canvas) {
              syncLocked()
            } else {
              onLockFailed(attemptId, source)
            }
          },
          () => onLockFailed(attemptId, source),
        )
      } else {
        lockFallbackTimer = window.setTimeout(() => {
          lockFallbackTimer = 0
          if (attemptId === lockAttemptId && lockPending && document.pointerLockElement !== canvas) {
            onLockFailed(attemptId, source)
          }
        }, 400)
      }
    } catch {
      onLockFailed(attemptId, source)
    }
  }
  const suspendForModal = (nextState: 'paused' | 'levels') => {
    state = nextState
    locked = false
    lockAttemptId++
    lockPending = false
    needsPointerLock = false
    clearLockTimers()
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
    el('menu').hidden = nextState !== 'paused'
    el('levelMenu').hidden = nextState !== 'levels'
    el('hud').hidden = true
    setPrompt('Click to play', false)
    canvas.style.cursor = 'default'
    try {
      if (document.pointerLockElement) document.exitPointerLock()
    } catch {}
  }
  const pause = () => {
    hud.prepare()
    suspendForModal('paused')
  }
  openLevelMenu = () => {
    hud.prepareLevelMenu()
    suspendForModal('levels')
  }
  openLevelMenuRef = openLevelMenu
  play = (source: LockSource) => {
    if (contextLost) return
    if (document.activeElement instanceof HTMLElement && document.activeElement !== canvas) {
      document.activeElement.blur()
    }
    state = 'running'
    el('menu').hidden = true
    el('levelMenu').hidden = true
    el('hud').hidden = false
    canvas.focus({ preventScroll: true })
    // Embedded browsers can deny mouse capture. Relative motion still works over the canvas.
    // Acquire pointer lock while transient user activation is freshest, before audio DSP init.
    if (captureUnsupported) {
      setPrompt('Click to play', false)
      canvas.style.cursor = 'none'
    } else {
      requestLock(source)
    }
    g.fx.audio.start()
    startLoop()
  }
  el('pause').onclick = pause
  el('resume').onclick = () => play('resume')
  el('levelClose').onclick = () => play('resume')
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
    if (isLocked) {
      syncLocked()
      return
    }
    if (wasLocked && state === 'running') {
      lastUnlockAt = performance.now()
      unlockedPauseAt = lastUnlockAt
      pause()
    }
  })
  document.addEventListener('pointerlockerror', () => {
    onLockFailed(lockAttemptId, lastLockSource)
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
    post.refreshCapabilities()
    setSoftwareRenderMode(post.isSoftwareRenderer())
    syncShadowMap(renderer, !post.isSoftwareRenderer())
    bakeSky(renderer, view.scene)
    resize(true)
    if (state !== 'paused' && state !== 'levels') startLoop()
  })
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onmousedown = (e) => {
    if (state === 'ready') {
      play('canvas')
      return
    }
    if (state !== 'running') return
    if (!locked && !captureUnsupported) {
      const recapturing = needsPointerLock
      requestLock('canvas')
      if (recapturing) {
        if (e.button === 1) e.preventDefault()
        return
      }
    }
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
    if (!locked && !captureUnsupported) return
    if (!Number.isFinite(e.movementX) || !Number.isFinite(e.movementY)) return
    const speed = 0.002 * g.settings.sensitivity * (g.aiming ? 0.62 : 1)
    g.yaw -= e.movementX * speed
    g.pitch = T.MathUtils.clamp(g.pitch - e.movementY * speed, -1.47, 1.47)
  })
  canvas.onwheel = (e) => {
    if (state === 'running' && !e.ctrlKey && e.deltaY !== 0) {
      g.select((g.kit + (e.deltaY > 0 ? 1 : TOTAL_KITS - 1)) % TOTAL_KITS)
    }
  }
  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.altKey || e.ctrlKey) return
    if (e.code === 'Escape') {
      if (state === 'paused' || state === 'levels') {
        if (performance.now() - unlockedPauseAt < 80) return
        play('escape')
      } else {
        pause()
      }
    } else if (e.code === 'KeyM') {
      if (state === 'levels') {
        play('key')
      } else {
        openLevelMenu()
      }
    } else if (state === 'levels' && /^Digit[1-9]$/.test(e.code)) {
      const idx = +e.code[5] - 1
      const target = SECTOR_CATALOG[idx]
      if (target) {
        if (target.id !== g.mode) g.setMode(target.id)
        hud.prepare()
        hud.prepareLevelMenu()
        play('key')
      }
    } else if (state === 'running') {
      if (e.code === 'Space') e.preventDefault()
      if (!locked && !lockPending && !captureUnsupported) requestLock('key')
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
        g.fx.audio.scheduleSuspend()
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
    if (state === 'paused' || state === 'levels' || contextLost) return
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
      saberActive: g.weaponId === 'saber' && !g.held,
      saberMotion: Math.min(
        1,
        (g.swing > 0 ? 0.92 : 0) +
          (g.saberFlourishTime > 0 ? 0.72 : 0) +
          (g.dashTime > 0 ? 0.78 : 0) +
          g.motion * 0.38,
      ),
      saberGuard: g.guarding && g.weaponId === 'saber',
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
