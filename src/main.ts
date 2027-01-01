import './style.css'
import * as T from 'three'
import R from '@dimforge/rapier3d-compat'
import { Hud, el, type CommandTab } from './hud'
import { desert } from './desert'
import { setSoftwareRenderMode } from './shaders'
import { PostFX } from './postfx'
import { Sandbox, step } from './sandbox'
import { installDevBridge } from './debug'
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
  const {
    bakeSky,
    updateAtmosphere,
    updateSunFocus,
    setArenaProfile,
    setCraterHole,
    setCraterHoles,
    syncShadowMap,
    carvableMeshes,
  } = desert(
    scene,
    {
      highQualityShadows: !post.isSoftwareRenderer(),
      maxShadowSize: post.getMaxTargetSize(),
    },
  )
  let openLevelMenuRef: (() => void) | undefined
  let warmSectorGpuRef: (() => void) | undefined
  const g = new Sandbox(
    scene,
    camera,
    (mode) => {
      setArenaProfile(mode)
      const nextFar =
        mode === 'openworld'
          ? 2200
          : mode === 'frontier'
            ? 1320
            : mode === 'stronghold'
              ? 880
              : mode === 'airstrike'
                ? 520
                : 280
      if (camera.far !== nextFar) {
        camera.far = nextFar
        camera.updateProjectionMatrix()
      }
      warmSectorGpuRef?.()
    },
    (active, cx, cz, radius) => {
      const cg = setCraterHole(active, cx, cz, radius)
      if (cg) g.attachWorldCarvableMesh(cg)
    },
    () => openLevelMenuRef?.(),
    (holes) => {
      const cg = setCraterHoles(holes)
      if (cg) g.attachWorldCarvableMesh(cg)
    },
  )
  for (const m of carvableMeshes) g.attachWorldCarvableMesh(m)
  const view = new View(g)
  bakeSky(renderer, view.scene)

  let warmInFlight: Promise<void> | null = null
  let warmQueued = false
  let warmQueuedFull = false
  const runWarmGpuAssets = async (initialFull: boolean) => {
    let full = initialFull
    try {
      for (;;) {
        if (contextLost || post.isSoftwareRenderer() || renderer.getContext().isContextLost()) return
        const pre = g.buildGpuPrewarmObjects(full)
        try {
          await post.prewarmAsync(scene, camera, full ? view.scene : null, full ? view.camera : null, {
            worldExtras: pre.worldExtras,
            depthExtras: pre.depthExtras,
            textures: pre.textures,
            includeWorldScene: true,
            includeViewScene: full,
          })
        } catch (err) {
          if (!contextLost && !renderer.getContext().isContextLost()) {
            console.warn('GPU prewarm skipped:', err)
          }
        } finally {
          pre.dispose()
        }
        if (!warmQueued || contextLost || renderer.getContext().isContextLost()) {
          warmQueued = false
          warmQueuedFull = false
          return
        }
        full = warmQueuedFull
        warmQueued = false
        warmQueuedFull = false
      }
    } finally {
      warmQueued = false
      warmQueuedFull = false
      warmInFlight = null
    }
  }
  const warmGpuAssets = (full: boolean): Promise<void> => {
    // Software rasterizers (SwiftShader/llvmpipe) JIT-compile shaders on CPU; speculative bulk prewarm
    // saturates CPU workers without real GPU driver pipeline benefit.
    if (contextLost || post.isSoftwareRenderer() || renderer.getContext().isContextLost()) {
      return Promise.resolve()
    }
    if (warmInFlight) {
      warmQueued = true
      warmQueuedFull = warmQueuedFull || full
      post.cancelPrewarm()
      return warmInFlight
    }
    warmInFlight = runWarmGpuAssets(full)
    return warmInFlight
  }
  warmSectorGpuRef = () => {
    void warmGpuAssets(false)
  }

  type LockSource = 'canvas' | 'resume' | 'escape' | 'key' | 'timer'
  type KeyboardLockApi = {
    lock?: (keyCodes?: string[]) => Promise<void>
    unlock?: () => void
  }
  const keyboardApi = (navigator as Navigator & { keyboard?: KeyboardLockApi }).keyboard
  const FULLSCREEN_PLAY_LOCK_KEYS = [
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'KeyR',
    'KeyT',
    'KeyF',
    'KeyG',
    'KeyH',
    'KeyO',
    'KeyB',
    'KeyQ',
    'KeyE',
    'KeyV',
    'KeyN',
    'KeyX',
    'KeyZ',
    'KeyC',
    'Space',
    'Digit1',
    'Digit2',
    'Digit3',
    'Digit4',
    'Digit5',
    'Digit6',
    'Digit7',
    'Digit8',
    'Digit9',
    'F1',
    'F2',
    'Backquote',
    'Escape',
  ]
  const FULLSCREEN_MENU_LOCK_KEYS = ['Escape']
  let state: 'ready' | 'running' | 'paused' = 'ready'
  let quickDrawerOpen = false
  let quickDrawerPinned = false
  let quickDrawerPassthrough = false
  let booted = false
  let simPaused = false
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
  let lastCrouchBlurAt = 0
  let pendingFullscreenEscResumeAt = 0
  let appliedKeyboardLockMode: 'none' | 'menu' | 'play' = 'none'
  let keyboardLockChain: Promise<boolean> = Promise.resolve(false)
  let lockFallbackTimer = 0
  let retryLockTimer = 0
  let queuedFire = false
  let rafId = 0
  let last = performance.now(),
    acc = 0,
    frames = 0,
    elapsed = 0,
    wind = 0

  const hudEl = el('hud')
  const promptEl = el('prompt')
  const promptTextEl = el('promptText')
  const HUD_BUTTON_SELECTOR = '#hud button'
  const TOUCH_START_PAD = 8
  const TOUCH_END_PAD = 18
  const TOUCH_MAX_DRIFT = 48
  type ActiveHudTap = {
    kind: 'touch' | 'pointer'
    id: number
    button: HTMLButtonElement
    startX: number
    startY: number
    coordsValid: boolean
  }
  let activeHudTap: ActiveHudTap | null = null
  let dispatchingTouchClick = false
  let lastTouchActivatedBtn: HTMLButtonElement | null = null
  let lastTouchActivatedAt = 0
  let suppressCanvasMouseUntil = 0
  let suppressUnlockPauseUntil = 0

  const clearActiveHudTap = () => {
    if (!activeHudTap) return
    activeHudTap.button.classList.remove('touchActive')
    activeHudTap = null
  }
  const setActiveHudTap = (tap: ActiveHudTap) => {
    if (activeHudTap && activeHudTap.button !== tap.button) {
      activeHudTap.button.classList.remove('touchActive')
    }
    activeHudTap = tap
    tap.button.classList.add('touchActive')
  }
  const isHudButtonVisible = (btn: HTMLButtonElement) => {
    if (hudEl.hidden || !btn.isConnected || btn.disabled) return false
    const r = btn.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  }
  const pointInRect = (x: number, y: number, r: DOMRect, pad = 0) =>
    x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad
  const findHudButton = (
    target: EventTarget | null,
    x?: number,
    y?: number,
    pad = TOUCH_START_PAD,
  ): HTMLButtonElement | null => {
    if (hudEl.hidden) return null
    const hasCoords = x !== undefined && y !== undefined && Number.isFinite(x) && Number.isFinite(y)
    if (hasCoords) {
      const hit = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>(HUD_BUTTON_SELECTOR)
      if (hit && isHudButtonVisible(hit)) return hit
    }
    if (target instanceof Element) {
      const direct = target.closest<HTMLButtonElement>(HUD_BUTTON_SELECTOR)
      if (direct && isHudButtonVisible(direct)) return direct
    }
    if (hasCoords && pad > 0) {
      let best: HTMLButtonElement | null = null
      let bestDistSq = Infinity
      const buttons = hudEl.querySelectorAll<HTMLButtonElement>('button')
      for (let i = 0; i < buttons.length; i++) {
        const btn = buttons[i]
        if (btn.disabled || !btn.isConnected) continue
        const r = btn.getBoundingClientRect()
        if (r.width <= 0 || r.height <= 0 || !pointInRect(x, y, r, pad)) continue
        const dx = Math.max(r.left - x, 0, x - r.right)
        const dy = Math.max(r.top - y, 0, y - r.bottom)
        const distSq = dx * dx + dy * dy
        if (distSq < bestDistSq) {
          bestDistSq = distSq
          best = btn
        }
      }
      if (best) return best
    }
    return null
  }
  const activateHudButton = (button: HTMLButtonElement) => {
    if (!isHudButtonVisible(button)) return
    const now = performance.now()
    lastTouchActivatedBtn = button
    lastTouchActivatedAt = now
    suppressCanvasMouseUntil = now + 450
    const opensModal = button.id === 'pause' || button.id === 'modeToggle' || button.id === 'debriefSectors'
    if (!opensModal) suppressUnlockPauseUntil = Math.max(suppressUnlockPauseUntil, now + 180)
    dispatchingTouchClick = true
    try {
      button.click()
    } finally {
      dispatchingTouchClick = false
    }
    if (state === 'running') canvas.focus({ preventScroll: true })
  }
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
    if (!booted || rafId || state === 'paused' || document.hidden || contextLost) return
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
    if (state === 'paused' && !contextLost) draw()
  }
  addEventListener('resize', () => resize())
  resize()
  let play!: (source: LockSource) => void
  let pause!: (tab?: CommandTab) => void
  let openLevelMenu!: () => void
  let openQuickDrawer!: () => void
  let closeQuickDrawer!: (relock?: boolean) => void
  let toggleQuickDrawer!: () => void
  const isQuickDrawerInteractive = () => quickDrawerOpen && !quickDrawerPassthrough
  hud = new Hud(g, () => resize(), {
    openLevelMenu: () => openLevelMenu(),
    selectLevel: (id: SectorId, restart?: boolean) => {
      closeQuickDrawer(false)
      if (id !== g.mode) g.setMode(id)
      else if (restart) g.reset()
      hud.prepare()
      hud.prepareLevelMenu()
      play('resume')
    },
    onTacticalMapClosed: () => {
      if (state === 'running' && !isQuickDrawerInteractive() && !locked && !captureUnsupported) {
        requestLock('key')
      }
    },
    onTacticalMapHidden: () => {
      if (state === 'running' && !isQuickDrawerInteractive() && !locked && !lockPending && !captureUnsupported) {
        needsPointerLock = true
        setPrompt('Click to lock mouse', true)
        canvas.style.cursor = 'default'
      }
    },
    onToggleQuickDrawer: () => toggleQuickDrawer(),
    onCloseQuickDrawer: () => closeQuickDrawer(true),
    onOpenFullFromDrawer: () => pause(),
    onPinQuickDrawer: (pinned: boolean) => {
      quickDrawerPinned = pinned
      if (!pinned) quickDrawerPassthrough = false
      hud.setQuickDrawerState(quickDrawerOpen, quickDrawerPinned, quickDrawerPassthrough)
    },
    onDevToolsChanged: (enabled: boolean) => {
      if (!enabled && quickDrawerOpen) {
        quickDrawerOpen = false
        quickDrawerPassthrough = false
        hud.setQuickDrawerState(false, quickDrawerPinned, false)
      }
    },
    onOpenMapFromMenu: () => {
      if (!booted || contextLost) return
      closeQuickDrawer(false)
      if (!g.tacticalMapOpen) g.toggleTacticalMap(true)
      queuedFire = false
      g.cancelActiveInputs()
      suppressUnlockPauseUntil = Math.max(suppressUnlockPauseUntil, performance.now() + 500)
      lockAttemptId++
      lockPending = false
      needsPointerLock = false
      clearLockTimers()
      setPrompt('Click to lock mouse', false)
      canvas.style.cursor = 'default'
      try {
        if (document.pointerLockElement) document.exitPointerLock()
      } catch {}
      if (state !== 'running') play('resume')
    },
    onResume: () => play('resume'),
  })
  const onLockFailed = (attemptId: number, source: LockSource) => {
    if (attemptId !== lockAttemptId || !lockPending) return
    lockPending = false
    clearLockTimers()
    if (state !== 'running' || g.tacticalMapOpen || isQuickDrawerInteractive()) {
      return
    }
    if (document.pointerLockElement === canvas) {
      syncLocked()
      return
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
        if (
          state === 'running' &&
          !locked &&
          !lockPending &&
          needsPointerLock &&
          !g.tacticalMapOpen &&
          !isQuickDrawerInteractive()
        ) {
          requestLock('timer')
        }
      }, delay)
    }
  }
  const requestLock = (source: LockSource) => {
    if (state !== 'running' || contextLost || g.tacticalMapOpen || isQuickDrawerInteractive()) return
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
            if (
              state === 'running' &&
              !g.tacticalMapOpen &&
              !isQuickDrawerInteractive() &&
              document.pointerLockElement === canvas
            ) {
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
  const suspendForModal = () => {
    clearActiveHudTap()
    if (quickDrawerOpen) {
      quickDrawerOpen = false
      quickDrawerPassthrough = false
      hud.setQuickDrawerState(false, quickDrawerPinned, false)
    }
    state = 'paused'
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
      speederActive: false,
      speederSpeed: 0,
      speederBoost: 0,
    })
    el('menu').hidden = false
    el('hud').hidden = true
    setPrompt('Click to play', false)
    canvas.style.cursor = 'default'
    void syncKeyboardLock()
    try {
      if (document.pointerLockElement) document.exitPointerLock()
    } catch {}
  }
  pause = (tab?: CommandTab) => {
    if (!booted) return
    if (tab) {
      hud.clearSearch()
      hud.setActiveTab(tab)
    }
    hud.prepare()
    suspendForModal()
  }
  openLevelMenu = () => {
    if (!booted) return
    lastCrouchBlurAt = 0
    hud.clearSearch()
    hud.setActiveTab('sectors')
    hud.prepare()
    hud.prepareLevelMenu()
    suspendForModal()
  }
  openLevelMenuRef = openLevelMenu
  const desiredKeyboardLockMode = (): 'none' | 'menu' | 'play' => {
    if (!document.fullscreenElement) return 'none'
    return state === 'running' && !isQuickDrawerInteractive() ? 'play' : 'menu'
  }
  const syncKeyboardLock = (): Promise<boolean> => {
    if (!keyboardApi) return Promise.resolve(false)
    keyboardLockChain = keyboardLockChain.then(async () => {
      for (let iter = 0; iter < 4; iter++) {
        const desired = desiredKeyboardLockMode()
        if (desired === appliedKeyboardLockMode) {
          return desired === 'play'
        }
        if (desired === 'none') {
          appliedKeyboardLockMode = 'none'
          try {
            keyboardApi.unlock?.()
          } catch {}
          return false
        }
        if (typeof keyboardApi.lock !== 'function') {
          appliedKeyboardLockMode = 'none'
          return false
        }
        const keys = desired === 'play' ? FULLSCREEN_PLAY_LOCK_KEYS : FULLSCREEN_MENU_LOCK_KEYS
        try {
          await keyboardApi.lock(keys)
          appliedKeyboardLockMode = desired
        } catch {
          appliedKeyboardLockMode = 'none'
          return false
        }
      }
      return appliedKeyboardLockMode === 'play'
    })
    return keyboardLockChain
  }
  const fullscreenBtn = el<HTMLButtonElement>('fullscreenToggle')
  const fullscreenDivider = el('fullscreenDivider')
  const menuFullscreenBtn = el<HTMLButtonElement>('menuFullscreen')
  const fullscreenSupported =
    typeof document.documentElement.requestFullscreen === 'function' &&
    document.fullscreenEnabled !== false
  if (!fullscreenSupported) {
    fullscreenBtn.hidden = true
    fullscreenDivider.hidden = true
    menuFullscreenBtn.hidden = true
  }
  const syncFullscreenUi = () => {
    const active = Boolean(document.fullscreenElement)
    fullscreenBtn.classList.toggle('active', active)
    fullscreenBtn.setAttribute('aria-pressed', String(active))
    fullscreenBtn.title = active
      ? 'Exit fullscreen (F11 or hold Esc)'
      : 'Fullscreen (F11) — captures Ctrl+W while crouching in Chromium browsers'
    menuFullscreenBtn.classList.toggle('active', active)
    menuFullscreenBtn.setAttribute('aria-pressed', String(active))
    menuFullscreenBtn.innerHTML = active ? 'Exit Fullscreen <kbd>F11</kbd>' : 'Fullscreen <kbd>F11</kbd>'
  }
  const toggleFullscreen = () => {
    if (!fullscreenSupported) return
    if (document.fullscreenElement) {
      suppressUnlockPauseUntil = Math.max(suppressUnlockPauseUntil, performance.now() + 400)
      Promise.resolve(document.exitFullscreen?.()).catch(() => undefined)
      return
    }
    suppressUnlockPauseUntil = Math.max(suppressUnlockPauseUntil, performance.now() + 400)
    Promise.resolve(document.documentElement.requestFullscreen())
      .then(async () => {
        syncFullscreenUi()
        const playLocked = await syncKeyboardLock()
        if (
          state === 'running' &&
          !g.tacticalMapOpen &&
          !isQuickDrawerInteractive() &&
          !locked &&
          !lockPending &&
          !captureUnsupported
        ) {
          requestLock('key')
        }
        if (state === 'running' && document.fullscreenElement) {
          g.say(playLocked ? 'FULLSCREEN  /  CTRL+W CAPTURE ACTIVE' : 'FULLSCREEN ACTIVE', 1.8)
        }
      })
      .catch(() => {
        if (state === 'running') g.say('FULLSCREEN UNAVAILABLE', 1.4)
      })
  }
  fullscreenBtn.onclick = () => {
    toggleFullscreen()
    fullscreenBtn.blur()
  }
  menuFullscreenBtn.onclick = () => {
    toggleFullscreen()
    menuFullscreenBtn.blur()
  }
  document.addEventListener('fullscreenchange', () => {
    pendingFullscreenEscResumeAt = 0
    if (state === 'running') {
      suppressUnlockPauseUntil = Math.max(suppressUnlockPauseUntil, performance.now() + 250)
    }
    syncFullscreenUi()
    void syncKeyboardLock()
    resize()
  })
  syncFullscreenUi()
  openQuickDrawer = () => {
    if (!booted || contextLost || !g.settings.devToolsEnabled) return
    if (state !== 'running') {
      state = 'running'
      el('menu').hidden = true
      el('hud').hidden = false
      g.fx.audio.volume = g.settings.volume
      g.fx.audio.start()
      startLoop()
    }
    if (g.tacticalMapOpen) g.toggleTacticalMap(false)
    quickDrawerOpen = true
    quickDrawerPassthrough = false
    queuedFire = false
    g.cancelActiveInputs()
    suppressUnlockPauseUntil = Math.max(suppressUnlockPauseUntil, performance.now() + 500)
    lockAttemptId++
    lockPending = false
    needsPointerLock = false
    clearLockTimers()
    setPrompt('Click to lock mouse', false)
    canvas.style.cursor = 'default'
    hud.setQuickDrawerState(true, quickDrawerPinned, false)
    void syncKeyboardLock()
    try {
      if (document.pointerLockElement) document.exitPointerLock()
    } catch {}
  }
  closeQuickDrawer = (relock = true) => {
    if (!quickDrawerOpen) return
    quickDrawerOpen = false
    quickDrawerPassthrough = false
    hud.setQuickDrawerState(false, quickDrawerPinned, false)
    void syncKeyboardLock()
    if (relock && state === 'running' && !g.tacticalMapOpen && !locked && !captureUnsupported) {
      requestLock('key')
    }
  }
  toggleQuickDrawer = () => {
    if (!g.settings.devToolsEnabled) return
    if (quickDrawerOpen && quickDrawerPassthrough) {
      openQuickDrawer()
    } else if (quickDrawerOpen) {
      closeQuickDrawer(true)
    } else {
      openQuickDrawer()
    }
  }
  play = (source: LockSource) => {
    if (!booted || contextLost) return
    if (document.activeElement instanceof HTMLElement && document.activeElement !== canvas) {
      document.activeElement.blur()
    }
    lastCrouchBlurAt = 0
    pendingFullscreenEscResumeAt = 0
    state = 'running'
    el('menu').hidden = true
    el('hud').hidden = false
    canvas.focus({ preventScroll: true })
    void syncKeyboardLock()
    // Embedded browsers can deny mouse capture. Relative motion still works over the canvas.
    // Acquire pointer lock while transient user activation is freshest, before audio DSP init.
    if (g.tacticalMapOpen || isQuickDrawerInteractive()) {
      needsPointerLock = false
      setPrompt('Click to play', false)
      canvas.style.cursor = 'default'
    } else if (captureUnsupported) {
      setPrompt('Click to play', false)
      canvas.style.cursor = 'none'
    } else {
      requestLock(source)
    }
    g.fx.audio.volume = g.settings.volume
    g.fx.audio.start()
    startLoop()
  }
  el('pause').onclick = () => {
    lastCrouchBlurAt = 0
    pause()
  }
  el('resume').onclick = () => play('resume')
  el('levelClose').onclick = () => play('resume')
  document.addEventListener('pointerlockchange', () => {
    const isLocked = document.pointerLockElement === canvas
    if (isLocked && (state !== 'running' || g.tacticalMapOpen || isQuickDrawerInteractive())) {
      locked = false
      if (g.tacticalMapOpen || isQuickDrawerInteractive()) {
        lockPending = false
        needsPointerLock = false
        clearLockTimers()
        setPrompt('Click to lock mouse', false)
        canvas.style.cursor = 'default'
      }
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
      if (g.tacticalMapOpen || isQuickDrawerInteractive()) {
        needsPointerLock = false
        setPrompt('Click to lock mouse', false)
        canvas.style.cursor = 'default'
        return
      }
      if (activeHudTap || lastUnlockAt < suppressUnlockPauseUntil) {
        needsPointerLock = true
        setPrompt('Click to lock mouse', true)
        canvas.style.cursor = 'default'
        return
      }
      if (g.keys.has('ControlLeft')) lastCrouchBlurAt = lastUnlockAt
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
    warmQueued = false
    warmQueuedFull = false
    post.cancelPrewarm()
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
    void warmGpuAssets(true)
    if (state !== 'paused') startLoop()
  })
  window.addEventListener(
    'touchstart',
    (e) => {
      if (hudEl.hidden || e.changedTouches.length === 0) return
      let touch: Touch | undefined
      let btn: HTMLButtonElement | null = null
      for (let i = 0; i < e.changedTouches.length; i++) {
        const candidate = e.changedTouches[i]
        const hit = findHudButton(e.target, candidate.clientX, candidate.clientY, TOUCH_START_PAD)
        if (hit) {
          touch = candidate
          btn = hit
          break
        }
      }
      if (!btn || !touch) {
        if (activeHudTap?.kind === 'pointer') clearActiveHudTap()
        return
      }
      const rect = btn.getBoundingClientRect()
      const coordsValid = pointInRect(touch.clientX, touch.clientY, rect, TOUCH_START_PAD)
      setActiveHudTap({
        kind: 'touch',
        id: touch.identifier,
        button: btn,
        startX: touch.clientX,
        startY: touch.clientY,
        coordsValid,
      })
      suppressCanvasMouseUntil = performance.now() + 600
    },
    { capture: true, passive: true },
  )
  window.addEventListener(
    'touchend',
    (e) => {
      if (activeHudTap?.kind !== 'touch') return
      let touch: Touch | undefined
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeHudTap.id) {
          touch = e.changedTouches[i]
          break
        }
      }
      if (!touch) return
      const tap = activeHudTap
      clearActiveHudTap()
      if (e.cancelable) e.preventDefault()
      e.stopPropagation()
      suppressCanvasMouseUntil = performance.now() + 450
      if (!isHudButtonVisible(tap.button)) return
      const rect = tap.button.getBoundingClientRect()
      const drift = Math.hypot(touch.clientX - tap.startX, touch.clientY - tap.startY)
      const directTarget =
        e.target instanceof Element ? e.target.closest<HTMLButtonElement>(HUD_BUTTON_SELECTOR) : null
      const stillOnButton = tap.coordsValid
        ? pointInRect(touch.clientX, touch.clientY, rect, TOUCH_END_PAD) &&
          drift <= Math.max(TOUCH_MAX_DRIFT, Math.max(rect.width, rect.height) + TOUCH_END_PAD)
        : directTarget === tap.button && drift <= TOUCH_MAX_DRIFT
      if (stillOnButton) {
        activateHudButton(tap.button)
      } else if (
        state === 'running' &&
        !g.tacticalMapOpen &&
        !locked &&
        !captureUnsupported &&
        !document.pointerLockElement
      ) {
        needsPointerLock = true
        setPrompt('Click to lock mouse', true)
        canvas.style.cursor = 'default'
      }
    },
    { capture: true, passive: false },
  )
  window.addEventListener(
    'touchcancel',
    (e) => {
      if (activeHudTap?.kind !== 'touch') return
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeHudTap.id) {
          clearActiveHudTap()
          break
        }
      }
    },
    true,
  )
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (hudEl.hidden || !e.isPrimary || activeHudTap?.kind === 'touch') return
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return
      // Under active pointer lock, Chromium overwrites PointerEvent.clientX/Y with the locked cursor position,
      // so only use coordinates when unlocked; touchstart immediately follows with true screen coordinates for touch.
      const coordsValid = !document.pointerLockElement
      const btn = coordsValid
        ? findHudButton(e.target, e.clientX, e.clientY, TOUCH_START_PAD)
        : findHudButton(e.target)
      if (!btn) return
      setActiveHudTap({
        kind: 'pointer',
        id: e.pointerId,
        button: btn,
        startX: e.clientX,
        startY: e.clientY,
        coordsValid,
      })
      suppressCanvasMouseUntil = performance.now() + 600
    },
    true,
  )
  window.addEventListener(
    'pointerup',
    (e) => {
      if (activeHudTap?.kind !== 'pointer' || e.pointerId !== activeHudTap.id) return
      const tap = activeHudTap
      clearActiveHudTap()
      suppressCanvasMouseUntil = performance.now() + 450
      if (!isHudButtonVisible(tap.button)) return
      const rect = tap.button.getBoundingClientRect()
      const directTarget =
        e.target instanceof Element ? e.target.closest<HTMLButtonElement>(HUD_BUTTON_SELECTOR) : null
      const stillOnButton = tap.coordsValid
        ? pointInRect(e.clientX, e.clientY, rect, TOUCH_END_PAD)
        : directTarget === tap.button
      if (stillOnButton) {
        activateHudButton(tap.button)
      } else if (
        state === 'running' &&
        !g.tacticalMapOpen &&
        !locked &&
        !captureUnsupported &&
        !document.pointerLockElement
      ) {
        needsPointerLock = true
        setPrompt('Click to lock mouse', true)
        canvas.style.cursor = 'default'
      }
    },
    true,
  )
  window.addEventListener(
    'pointercancel',
    (e) => {
      if (activeHudTap?.kind === 'pointer' && e.pointerId === activeHudTap.id) {
        clearActiveHudTap()
      }
    },
    true,
  )
  window.addEventListener(
    'click',
    (e) => {
      if (dispatchingTouchClick) return
      if (lastTouchActivatedBtn && performance.now() - lastTouchActivatedAt < 500) {
        const hitBtn =
          e.target instanceof Element ? e.target.closest<HTMLButtonElement>(HUD_BUTTON_SELECTOR) : null
        if (hitBtn === lastTouchActivatedBtn || e.target === canvas) {
          lastTouchActivatedBtn = null
          e.preventDefault()
          e.stopImmediatePropagation()
        }
      }
    },
    true,
  )
  canvas.oncontextmenu = (e) => e.preventDefault()
  canvas.onmousedown = (e) => {
    if (!booted) return
    const now = performance.now()
    if (activeHudTap || now < suppressCanvasMouseUntil) {
      const fromTouch = (e as MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } })
        .sourceCapabilities?.firesTouchEvents
      if (activeHudTap || fromTouch === true || (fromTouch === undefined && now - lastTouchActivatedAt < 350))
        return
    }
    if (state === 'ready') {
      play('canvas')
      return
    }
    if (state !== 'running' || g.tacticalMapOpen) return
    if (isQuickDrawerInteractive()) {
      if (quickDrawerPinned) {
        quickDrawerPassthrough = true
        hud.setQuickDrawerState(true, true, true)
      } else {
        quickDrawerOpen = false
        quickDrawerPassthrough = false
        hud.setQuickDrawerState(false, quickDrawerPinned, false)
      }
      void syncKeyboardLock()
      if (!captureUnsupported) requestLock('canvas')
      else canvas.style.cursor = 'none'
      return
    }
    if (!locked && !captureUnsupported) {
      const recapturing = needsPointerLock
      requestLock('canvas')
      if (recapturing) {
        if (e.button === 1) e.preventDefault()
        return
      }
    }
    if (e.button === 0) {
      g.key('Fire')
      queuedFire = g.keys.has('Fire')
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
    if (state !== 'running' || g.tacticalMapOpen || isQuickDrawerInteractive()) return
    if (!locked && !captureUnsupported) return
    if (!Number.isFinite(e.movementX) || !Number.isFinite(e.movementY)) return
    const speed = 0.002 * g.settings.sensitivity * (g.aiming ? g.settings.adsSensMult : 1)
    g.yaw -= e.movementX * speed
    if (!g.redeployActive) {
      const dy = (g.settings.invertY ? 1 : -1) * e.movementY * speed
      g.pitch = T.MathUtils.clamp(g.pitch + dy, -1.47, 1.47)
    }
  })
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (
        state === 'running' &&
        !g.tacticalMapOpen &&
        !isQuickDrawerInteractive() &&
        (!e.ctrlKey || g.keys.has('ControlLeft')) &&
        e.deltaY !== 0
      ) {
        if (e.ctrlKey) e.preventDefault()
        g.select((g.kit + (e.deltaY > 0 ? 1 : TOTAL_KITS - 1)) % TOTAL_KITS)
      }
    },
    { passive: false },
  )
  const CROUCH_MOVE_KEYS = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'Space',
    'ShiftLeft',
    'ShiftRight',
  ])
  const CROUCH_GAME_KEYS = new Set([
    ...CROUCH_MOVE_KEYS,
    'KeyR',
    'KeyF',
    'KeyG',
    'KeyT',
    'KeyX',
    'KeyZ',
    'KeyC',
    'Tab',
    'KeyQ',
    'KeyE',
    'KeyB',
    'KeyV',
    'KeyN',
    'KeyH',
    'KeyO',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Escape',
    'F1',
    'F2',
    'F3',
    'Backquote',
  ])
  const CROUCH_MAP_KEYS = new Set(['Tab', 'Escape', 'KeyZ', 'KeyC', 'KeyX', 'KeyH', 'KeyE'])
  const isTypingInMenu = () => {
    const active = document.activeElement
    if (active instanceof HTMLTextAreaElement) return true
    if (active instanceof HTMLInputElement) {
      return active.type === 'text' || active.type === 'search'
    }
    return false
  }
  addEventListener('keydown', (e) => {
    if (!booted || e.metaKey || e.altKey) return
    const typing = isTypingInMenu()
    if (e.code === 'F11' && (!e.ctrlKey || (state === 'running' && g.keys.has('ControlLeft')))) {
      if (fullscreenSupported) {
        e.preventDefault()
        if (!e.repeat) toggleFullscreen()
      }
      return
    }
    if (e.code === 'ControlLeft') {
      if (state === 'running' && !g.tacticalMapOpen && !isQuickDrawerInteractive()) {
        e.preventDefault()
        if (!e.repeat) {
          if (!locked && !lockPending && !captureUnsupported) requestLock('key')
          g.key('ControlLeft')
        }
      }
      return
    }
    if (e.ctrlKey) {
      const isMoveKey = CROUCH_MOVE_KEYS.has(e.code)
      const isGameKey = CROUCH_GAME_KEYS.has(e.code) || /^Digit[1-9]$/.test(e.code)
      const isDevToolsShortcut =
        e.shiftKey && (e.code === 'KeyI' || e.code === 'KeyJ' || e.code === 'KeyC' || e.code === 'KeyK')
      const crouchedInGame =
        state === 'running' &&
        !isDevToolsShortcut &&
        (!g.tacticalMapOpen
          ? (g.keys.has('ControlLeft') && (isMoveKey || isGameKey)) || (isMoveKey && !e.shiftKey)
          : g.keys.has('ControlLeft') && CROUCH_MAP_KEYS.has(e.code))
      if (!crouchedInGame) return
      e.preventDefault()
    }
    if ((e.code === 'F3' && !typing) || (state === 'running' && !isQuickDrawerInteractive() && (e.code === 'Space' || e.code === 'Tab'))) {
      e.preventDefault()
    }
    if (e.repeat) return
    if (e.code === 'F3' && !typing) {
      g.setDebugOverlay(!g.settings.debugOverlay)
      hud.prepare()
      g.say(g.settings.debugOverlay ? 'TACTICAL DEBUG OVERLAY  /  ON' : 'TACTICAL DEBUG OVERLAY  /  OFF', 1.2)
      return
    }
    if (e.code === 'Escape') {
      if (state === 'paused' && hud.hasActiveSearch()) {
        hud.clearSearch()
        if (typing) (document.activeElement as HTMLElement).blur()
        return
      }
      if (typing) {
        ;(document.activeElement as HTMLElement).blur()
        return
      }
      if (state === 'running' && isQuickDrawerInteractive()) {
        closeQuickDrawer(true)
        return
      }
      if (state === 'running' && g.tacticalMapOpen) {
        g.toggleTacticalMap(false)
        if (!locked && !captureUnsupported) requestLock('key')
        return
      }
      if (state === 'paused') {
        if (performance.now() - unlockedPauseAt < 80) return
        if (document.fullscreenElement && appliedKeyboardLockMode === 'menu') {
          // Defer resume to keyup so holding Esc (~1.5s) exits fullscreen without unpausing into combat.
          pendingFullscreenEscResumeAt = performance.now()
          return
        }
        play('escape')
      } else {
        lastCrouchBlurAt = 0
        pause()
      }
    } else if ((e.code === 'F1' || e.code === 'Backquote') && !typing) {
      if (g.settings.devToolsEnabled) {
        e.preventDefault()
        toggleQuickDrawer()
      }
    } else if (e.code === 'F2' && !typing) {
      e.preventDefault()
      if (state === 'paused' && hud.getActiveTab() === 'sectors') {
        play('key')
      } else {
        openLevelMenu()
      }
    } else if (state === 'paused' && hud.getActiveTab() === 'sectors' && !typing && /^Digit[1-9]$/.test(e.code)) {
      const idx = +e.code[5] - 1
      const target = SECTOR_CATALOG[idx]
      if (target) {
        if (target.id !== g.mode) g.setMode(target.id)
        hud.prepare()
        hud.prepareLevelMenu()
        play('key')
      }
    } else if (state === 'running') {
      if (isQuickDrawerInteractive()) return
      if (e.code === 'Tab') {
        const nowOpen = g.toggleTacticalMap()
        if (nowOpen) {
          queuedFire = false
          g.cancelActiveInputs()
          suppressUnlockPauseUntil = performance.now() + 500
          lockAttemptId++
          lockPending = false
          needsPointerLock = false
          clearLockTimers()
          setPrompt('Click to lock mouse', false)
          canvas.style.cursor = 'default'
          try {
            if (document.pointerLockElement) document.exitPointerLock()
          } catch {}
        } else if (!locked && !lockPending && !captureUnsupported) {
          requestLock('key')
        }
        return
      }
      if (g.tacticalMapOpen) {
        if (
          e.code === 'KeyZ' ||
          e.code === 'KeyC' ||
          e.code === 'KeyX' ||
          e.code === 'KeyH' ||
          e.code === 'KeyE'
        ) {
          g.key(e.code)
        }
        return
      }
      if (!locked && !lockPending && !captureUnsupported) requestLock('key')
      g.key(e.code)
    }
  })
  addEventListener('keyup', (e) => {
    g.keys.delete(e.code)
    if (e.code === 'Escape' && pendingFullscreenEscResumeAt > 0) {
      const heldMs = performance.now() - pendingFullscreenEscResumeAt
      pendingFullscreenEscResumeAt = 0
      if (heldMs < 350 && document.fullscreenElement && state === 'paused') {
        play('escape')
      }
    }
  })
  addEventListener('beforeunload', (e) => {
    const recentlyCrouchedBlur = lastCrouchBlurAt > 0 && performance.now() - lastCrouchBlurAt < 400
    if (state === 'running' || recentlyCrouchedBlur) {
      g.keys.clear()
      e.preventDefault()
      e.returnValue = ''
    }
  })
  addEventListener('blur', () => {
    pendingFullscreenEscResumeAt = 0
    if (state === 'running') {
      lastCrouchBlurAt = g.keys.has('ControlLeft') ? performance.now() : 0
      pause()
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pendingFullscreenEscResumeAt = 0
      if (state === 'running') {
        if (g.keys.has('ControlLeft')) lastCrouchBlurAt = performance.now()
        pause()
      } else {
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
    if (state === 'paused' || contextLost) return
    if (state === 'running' && !simPaused) {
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
    updateSunFocus(g.renderPosition.x, g.renderPosition.z)
    updateAtmosphere(wind, camera.quaternion)
    view.update(clampedDt)
    g.fx.audio.volume = g.settings.volume
    g.fx.audio.updateContinuous(clampedDt, {
      active: state === 'running',
      time: g.time,
      bulletTimeBlend: g.bulletTimeBlend,
      saberActive: g.weaponId === 'saber' && !g.held && !g.speeder.isRiding && !g.redeployActive,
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
      speederActive: g.speeder.isRiding,
      speederSpeed: Math.abs(g.speeder.speed),
      speederBoost: g.speeder.boostBlend,
    })
    hud.update()
    draw()
    frames++
    elapsed += dt
    if (elapsed > 0.6) {
      el('fps').textContent = `${Math.round(frames / elapsed)} FPS`
      frames = elapsed = 0
    }
    if (!document.hidden && !rafId) {
      rafId = requestAnimationFrame(frame)
    }
  }
  // Optional URL dev/debug bootstrap: ?seed=<int>, ?debug=1, ?dev=1 (zero impact on normal sessions!)
  const params = new URLSearchParams(location.search)
  const seedParam = params.get('seed')
  if (seedParam !== null && seedParam.trim() !== '') {
    const parsedSeed = Number(seedParam)
    if (Number.isFinite(parsedSeed)) g.setSeed(parsedSeed)
  }
  const debugParam = params.get('debug')
  if (debugParam === '1' || debugParam === 'true') {
    g.setDebugOverlay(true)
    hud.prepare()
  }
  const devParam = params.get('dev')
  if (devParam === '1' || devParam === 'true' || debugParam === '1' || debugParam === 'true') {
    installDevBridge(g, {
      getSimPaused: () => simPaused,
      setSimPaused: (p) => {
        simPaused = p
      },
      onStep: (ticks) => {
        for (let i = 0; i < ticks; i++) g.tick()
        g.sync(1)
        g.look(g.renderPosition)
        draw()
      },
      onSyncHud: () => {
        hud.prepare()
        hud.prepareLevelMenu()
        hud.update()
      },
    })
  }

  await warmGpuAssets(true)
  booted = true
  stopLoop()
  last = performance.now()
  frame(last)
  el('loading').hidden = true
  if (!post.isSoftwareRenderer()) {
    g.gore.startIdleTexturePrewarm((textures) => {
      if (!contextLost) post.initTextures(textures)
    })
  }
}
start().catch((error) => {
  console.error(error)
  el('status').textContent = 'Could not load the range. Enable WebGL 2 and refresh.'
})
