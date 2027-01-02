import type { Sandbox } from './sandbox'
import type { TacticalMapMeta } from './sector'
import type { TerritoryBaseStatus } from './territory'
import { OPEN_WORLD_BASE_BLUEPRINTS, OPEN_WORLD_HALF } from './world/terrainField'

const FALLBACK_META: Record<string, TacticalMapMeta> = {
  sandbox: {
    minX: -24,
    maxX: 24,
    minZ: -24,
    maxZ: 24,
    rects: [
      { x: -10.5, z: -2.7, w: 10.6, d: 7.2, kind: 'building', label: 'BUNKER' },
      { x: 17.0, z: -3.0, w: 5.0, d: 7.0, kind: 'ridge', label: 'DECK' },
    ],
    pois: [{ x: 0, z: 0, label: 'DUSTFALL RANGE', kind: 'fob' }],
  },
  mission: {
    minX: -34,
    maxX: 34,
    minZ: -34,
    maxZ: 34,
    rects: [
      { x: 0, z: -6, w: 48, d: 34, kind: 'wall' },
      { x: -11, z: -8, w: 16, d: 14, kind: 'building', label: 'BIO-LAB' },
      { x: 0, z: -20, w: 38, d: 10, kind: 'ridge', label: 'COMMAND' },
    ],
    pois: [{ x: 0, z: -8, label: 'BLACKGLASS', kind: 'stronghold' }],
  },
  airstrike: {
    minX: -38,
    maxX: 38,
    minZ: -36,
    maxZ: 62,
    rects: [
      { x: 0, z: 51, w: 28, d: 14, kind: 'fob', label: 'OVERLOOK' },
      { x: 0, z: 22, w: 10, d: 32, kind: 'road' },
      { x: 0, z: -10, w: 48, d: 36, kind: 'wall' },
      { x: -12, z: -10, w: 16, d: 15, kind: 'building', label: 'VAULT' },
    ],
    pois: [{ x: 0, z: -10, label: 'IRONSPIRE VAULT', kind: 'stronghold' }],
  },
}

export type TacticalMapView = {
  zoom: number
  centerX: number
  centerZ: number
}

export type TacticalMapHit =
  | { kind: 'fob'; id: 'fob_home'; label: string }
  | { kind: 'base'; baseId: string; label: string; status: TerritoryBaseStatus }
  | { kind: 'point'; worldX: number; worldZ: number }

type MapTransform = {
  meta: TacticalMapMeta
  scale: number
  offX: number
  offY: number
  spanX: number
  spanZ: number
  viewMinX: number
  viewMaxX: number
  viewMinZ: number
  viewMaxZ: number
  toX: (wx: number) => number
  toY: (wz: number) => number
  toWorldX: (px: number) => number
  toWorldZ: (py: number) => number
}

const MINI_RADAR_OPEN_WORLD_RADIUS = 230

// Cached Voronoi territory influence canvas for Sector 06 (redrawn only when ownership changes!)
let _voronoiCanvas: HTMLCanvasElement | null = null
let _voronoiKey = -1

const VORONOI_STATUS_CODE: Record<TerritoryBaseStatus, number> = {
  hostile: 0,
  capturing: 1,
  captured: 2,
  contested: 3,
  core_destroyed: 4,
  destroyed: 5,
}

function getTerritoryVoronoiOverlay(g: Sandbox): HTMLCanvasElement | null {
  if (!g.sector.openWorld || !g.territory.active) return null
  let key = 0
  const bases = g.territory.bases
  for (let i = 0; i < bases.length; i++) {
    key = (key << 3) | (VORONOI_STATUS_CODE[bases[i].status] & 7)
  }
  if (_voronoiCanvas && _voronoiKey === key) return _voronoiCanvas

  const size = 144
  if (!_voronoiCanvas) {
    _voronoiCanvas = document.createElement('canvas')
    _voronoiCanvas.width = size
    _voronoiCanvas.height = size
  }
  const ctx = _voronoiCanvas.getContext('2d')
  if (!ctx) return null
  const img = ctx.createImageData(size, size)
  const data = img.data
  const span = OPEN_WORLD_HALF * 2

  const sites = OPEN_WORLD_BASE_BLUEPRINTS.map((bp) => {
    const tb = bp.tier === 0 ? null : g.territory.getBase(bp.id)
    const state =
      bp.tier === 0
        ? 'friendly'
        : tb?.status === 'captured' || tb?.status === 'contested'
          ? 'friendly'
          : tb?.status === 'destroyed'
            ? 'destroyed'
            : 'hostile'
    return { x: bp.x, z: bp.z, state }
  })

  for (let py = 0; py < size; py++) {
    const wz = -OPEN_WORLD_HALF + (py / (size - 1)) * span
    for (let px = 0; px < size; px++) {
      const wx = -OPEN_WORLD_HALF + (px / (size - 1)) * span
      let bestD1 = Infinity
      let bestD2 = Infinity
      let bestIdx = 0
      let secondIdx = 0
      for (let i = 0; i < sites.length; i++) {
        const dx = wx - sites[i].x
        const dz = wz - sites[i].z
        const dSq = dx * dx + dz * dz
        if (dSq < bestD1) {
          bestD2 = bestD1
          secondIdx = bestIdx
          bestD1 = dSq
          bestIdx = i
        } else if (dSq < bestD2) {
          bestD2 = dSq
          secondIdx = i
        }
      }
      const d1 = Math.sqrt(bestD1)
      const d2 = Math.sqrt(bestD2)
      const isBorder = d2 - d1 < 12.0 && sites[bestIdx].state !== sites[secondIdx].state
      const st = sites[bestIdx].state
      const o = (py * size + px) * 4
      if (isBorder) {
        data[o] = 248
        data[o + 1] = 232
        data[o + 2] = 160
        data[o + 3] = 135
      } else if (st === 'friendly') {
        data[o] = 44
        data[o + 1] = 228
        data[o + 2] = 245
        data[o + 3] = 36
      } else if (st === 'destroyed') {
        data[o] = 120
        data[o + 1] = 92
        data[o + 2] = 80
        data[o + 3] = 28
      } else {
        data[o] = 236
        data[o + 1] = 68
        data[o + 2] = 48
        data[o + 3] = 30
      }
    }
  }
  ctx.putImageData(img, 0, 0)
  _voronoiKey = key
  return _voronoiCanvas
}

function getMapTransform(
  canvas: HTMLCanvasElement,
  g: Sandbox,
  fullMode: boolean,
  view?: TacticalMapView,
): MapTransform {
  const w = canvas.width
  const h = canvas.height
  const meta = g.sector.mapConfig ?? FALLBACK_META[g.mode] ?? FALLBACK_META.sandbox
  const pad = fullMode ? 18 : 4

  // Sliding player-centered corner minimap radar in Sector 06 (230m local window!)
  if (!fullMode && g.sector.openWorld) {
    const px = g.renderPosition.x
    const pz = g.renderPosition.z
    const r = MINI_RADAR_OPEN_WORLD_RADIUS
    const span = r * 2
    const availW = w - pad * 2
    const availH = h - pad * 2
    const scale = Math.min(availW / span, availH / span)
    const offX = pad + (availW - span * scale) * 0.5
    const offY = pad + (availH - span * scale) * 0.5
    const viewMinX = px - r
    const viewMinZ = pz - r
    return {
      meta,
      scale,
      offX,
      offY,
      spanX: span,
      spanZ: span,
      viewMinX,
      viewMaxX: px + r,
      viewMinZ,
      viewMaxZ: pz + r,
      toX: (wx: number) => offX + (wx - viewMinX) * scale,
      toY: (wz: number) => offY + (wz - viewMinZ) * scale,
      toWorldX: (cx: number) => viewMinX + (cx - offX) / scale,
      toWorldZ: (cy: number) => viewMinZ + (cy - offY) / scale,
    }
  }

  const baseSpanX = Math.max(1, meta.maxX - meta.minX)
  const baseSpanZ = Math.max(1, meta.maxZ - meta.minZ)
  const zoom = fullMode && view ? Math.max(1.0, Math.min(4.5, view.zoom)) : 1.0
  const spanX = baseSpanX / zoom
  const spanZ = baseSpanZ / zoom
  const halfX = spanX * 0.5
  const halfZ = spanZ * 0.5
  const defaultCx = (meta.minX + meta.maxX) * 0.5
  const defaultCz = (meta.minZ + meta.maxZ) * 0.5
  const cx =
    fullMode && view && zoom > 1.001
      ? Math.max(meta.minX + halfX, Math.min(meta.maxX - halfX, view.centerX))
      : defaultCx
  const cz =
    fullMode && view && zoom > 1.001
      ? Math.max(meta.minZ + halfZ, Math.min(meta.maxZ - halfZ, view.centerZ))
      : defaultCz

  const viewMinX = cx - halfX
  const viewMaxX = cx + halfX
  const viewMinZ = cz - halfZ
  const viewMaxZ = cz + halfZ
  const availW = w - pad * 2
  const availH = h - pad * 2
  const scale = Math.min(availW / spanX, availH / spanZ)
  const offX = pad + (availW - spanX * scale) * 0.5
  const offY = pad + (availH - spanZ * scale) * 0.5

  return {
    meta,
    scale,
    offX,
    offY,
    spanX,
    spanZ,
    viewMinX,
    viewMaxX,
    viewMinZ,
    viewMaxZ,
    toX: (wx: number) => offX + (wx - viewMinX) * scale,
    toY: (wz: number) => offY + (wz - viewMinZ) * scale,
    toWorldX: (px: number) => viewMinX + (px - offX) / scale,
    toWorldZ: (py: number) => viewMinZ + (py - offY) / scale,
  }
}

/** Clamp `view.zoom`, `view.centerX`, and `view.centerZ` strictly to the valid visible map bounds. */
export function clampTacticalMapView(g: Sandbox, view: TacticalMapView) {
  const meta = g.sector.mapConfig ?? FALLBACK_META[g.mode] ?? FALLBACK_META.sandbox
  const zoom = Math.max(1.0, Math.min(4.5, Number.isFinite(view.zoom) ? view.zoom : 1.0))
  view.zoom = zoom <= 1.01 ? 1.0 : zoom
  const defaultCx = (meta.minX + meta.maxX) * 0.5
  const defaultCz = (meta.minZ + meta.maxZ) * 0.5
  if (view.zoom <= 1.001) {
    view.centerX = defaultCx
    view.centerZ = defaultCz
    return
  }
  const halfX = Math.max(1, meta.maxX - meta.minX) / (2 * view.zoom)
  const halfZ = Math.max(1, meta.maxZ - meta.minZ) / (2 * view.zoom)
  const cx = Number.isFinite(view.centerX) ? view.centerX : defaultCx
  const cz = Number.isFinite(view.centerZ) ? view.centerZ : defaultCz
  view.centerX = Math.max(meta.minX + halfX, Math.min(meta.maxX - halfX, cx))
  view.centerZ = Math.max(meta.minZ + halfZ, Math.min(meta.maxZ - halfZ, cz))
}

/** Convert a client mouse coordinate on the tactical map canvas into world `(worldX, worldZ)` (or null if outside visible bounds). */
export function mapClientToWorld(
  canvas: HTMLCanvasElement,
  g: Sandbox,
  clientX: number,
  clientY: number,
  view?: TacticalMapView,
): { worldX: number; worldZ: number } | null {
  const rect = canvas.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  const px = ((clientX - rect.left) / rect.width) * canvas.width
  const py = ((clientY - rect.top) / rect.height) * canvas.height
  const xf = getMapTransform(canvas, g, true, view)
  const wx = xf.toWorldX(px)
  const wz = xf.toWorldZ(py)
  if (wx < xf.viewMinX || wx > xf.viewMaxX || wz < xf.viewMinZ || wz > xf.viewMaxZ) return null
  return { worldX: wx, worldZ: wz }
}

/**
 * Hit-test a mouse click/hover position on the [Tab] Strategic Battle Map canvas (pan/zoom aware!).
 */
export function hitTestTacticalMap(
  canvas: HTMLCanvasElement,
  g: Sandbox,
  clientX: number,
  clientY: number,
  view?: TacticalMapView,
): TacticalMapHit | null {
  const rect = canvas.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  const px = ((clientX - rect.left) / rect.width) * canvas.width
  const py = ((clientY - rect.top) / rect.height) * canvas.height
  const xf = getMapTransform(canvas, g, true, view)
  const wx = xf.toWorldX(px)
  const wz = xf.toWorldZ(py)
  if (wx < xf.viewMinX || wx > xf.viewMaxX || wz < xf.viewMinZ || wz > xf.viewMaxZ) {
    return null
  }

  // 1. Check multi-base Territory POIs first
  if (g.territory.active) {
    for (const b of g.territory.bases) {
      const bx = xf.toX(b.spec.center.x)
      const by = xf.toY(b.spec.center.z)
      const hitPx = Math.max(20, b.spec.radius * xf.scale)
      if (Math.hypot(px - bx, py - by) <= hitPx) {
        return { kind: 'base', baseId: b.spec.id, label: b.spec.name, status: b.status }
      }
    }
    if (g.sector.fobPos) {
      const fx = xf.toX(g.sector.fobPos.x)
      const fy = xf.toY(g.sector.fobPos.z)
      if (Math.hypot(px - fx, py - fy) <= 26) {
        return { kind: 'fob', id: 'fob_home', label: 'AEGIS HOME FOB' }
      }
    }
  }

  return { kind: 'point', worldX: wx, worldZ: wz }
}

/** Convert pixel drag delta on the map canvas into world-space pan delta. */
export function mapDragDeltaToWorld(
  canvas: HTMLCanvasElement,
  g: Sandbox,
  dxClient: number,
  dyClient: number,
  view: TacticalMapView,
): { dwx: number; dwz: number } {
  const rect = canvas.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return { dwx: 0, dwz: 0 }
  const xf = getMapTransform(canvas, g, true, view)
  const dxPx = (dxClient / rect.width) * canvas.width
  const dyPx = (dyClient / rect.height) * canvas.height
  return { dwx: -dxPx / xf.scale, dwz: -dyPx / xf.scale }
}

/**
 * Renders both the compact corner radar (sliding 230m window in Sector 06!) and the full [Tab] Strategic Battle Map
 * (pan/zoom topographic relief + Voronoi territory + Minor POIs + Patrols + Skirmishes + Base Integrity/Repair!).
 */
export function renderTacticalMap(
  canvas: HTMLCanvasElement,
  g: Sandbox,
  fullMode: boolean,
  hoveredId?: string | null,
  view?: TacticalMapView,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height
  const xf = getMapTransform(canvas, g, fullMode, view)
  const { meta, scale, offX, offY, spanX, spanZ, viewMinX, viewMaxX, viewMinZ, viewMaxZ, toX, toY } = xf
  const ow = g.sector.openWorld
  const owPerks = ow ? ow.director.getPerks(g.territory) : null
  const invScale = 1 / Math.max(1e-4, scale)
  const padIcon = (fullMode ? 18 : 10) * invScale
  const padLabel = (fullMode ? 76 : 16) * invScale
  const inView = (x: number, z: number, margin: number) =>
    x + margin >= viewMinX && x - margin <= viewMaxX && z + margin >= viewMinZ && z - margin <= viewMaxZ

  // Background slate
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = fullMode ? '#09121ce8' : '#08111ad6'
  ctx.fillRect(0, 0, w, h)

  ctx.save()
  ctx.beginPath()
  ctx.rect(offX, offY, spanX * scale, spanZ * scale)
  ctx.clip()

  // Sector 06 Topographic Relief Canvas + Voronoi Territory Influence Layer!
  if (ow) {
    const mapX = toX(-OPEN_WORLD_HALF)
    const mapY = toY(-OPEN_WORLD_HALF)
    const mapW = OPEN_WORLD_HALF * 2 * scale
    const mapH = OPEN_WORLD_HALF * 2 * scale
    ctx.drawImage(ow.topoCanvas, mapX, mapY, mapW, mapH)
    const voronoi = getTerritoryVoronoiOverlay(g)
    if (voronoi) {
      ctx.drawImage(voronoi, mapX, mapY, mapW, mapH)
    }
  }

  // Subtle tactical coordinate grid
  const gridStep = spanX > 700 ? 150 : spanX > 300 ? 100 : spanX > 140 ? 40 : 20
  ctx.strokeStyle = ow ? 'rgba(136, 198, 228, 0.14)' : 'rgba(116, 178, 214, 0.11)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let gx = Math.ceil(viewMinX / gridStep) * gridStep; gx <= viewMaxX; gx += gridStep) {
    const px = toX(gx)
    ctx.moveTo(px, offY)
    ctx.lineTo(px, offY + spanZ * scale)
  }
  for (let gz = Math.ceil(viewMinZ / gridStep) * gridStep; gz <= viewMaxZ; gz += gridStep) {
    const py = toY(gz)
    ctx.moveTo(offX, py)
    ctx.lineTo(offX + spanX * scale, py)
  }
  ctx.stroke()

  // Supply-line corridor links between multi-base POIs
  if (meta.links && meta.links.length > 0) {
    ctx.save()
    ctx.setLineDash(fullMode ? [6, 5] : [3, 3])
    ctx.strokeStyle = ow ? 'rgba(186, 222, 242, 0.30)' : 'rgba(124, 198, 232, 0.26)'
    ctx.lineWidth = fullMode ? 1.5 : 1.0
    ctx.beginPath()
    for (const [x1, z1, x2, z2] of meta.links) {
      ctx.moveTo(toX(x1), toY(z1))
      ctx.lineTo(toX(x2), toY(z2))
    }
    ctx.stroke()
    ctx.restore()
  }

  const singleCratered = !g.territory.active && !!g.sector.isBaseCratered?.()
  const singleFriendly = !g.territory.active && g.sector.stronghold?.ownership === 'friendly'

  const baseStateForRect = (baseId?: string) => {
    if (baseId && g.territory.active) {
      const tb = g.territory.getBase(baseId)
      if (tb) {
        return {
          cratered: tb.cratered || tb.status === 'destroyed',
          friendly: tb.status === 'captured' || tb.status === 'contested',
          contested: tb.status === 'contested' || tb.underRaid,
          capturing: tb.status === 'capturing',
        }
      }
    }
    return {
      cratered: singleCratered,
      friendly: singleFriendly,
      contested: false,
      capturing: false,
    }
  }

  // Terrain landmarks, roads, ridges, FOB & stronghold structures
  for (const r of meta.rects) {
    const rMargin = Math.max(r.w, r.d) * 0.5 + (fullMode && r.label ? padLabel : padIcon)
    if (!inView(r.x, r.z, rMargin)) continue
    const rx = toX(r.x - r.w * 0.5)
    const ry = toY(r.z - r.d * 0.5)
    const rw = r.w * scale
    const rd = r.d * scale
    const bs = baseStateForRect(r.baseId)
    const selected = !!r.baseId && g.selectedMapBaseId === r.baseId
    if (r.kind === 'road') {
      ctx.fillStyle = 'rgba(130, 146, 162, 0.22)'
      ctx.fillRect(rx, ry, rw, rd)
    } else if (r.kind === 'ridge') {
      ctx.fillStyle = bs.friendly ? 'rgba(54, 214, 240, 0.14)' : 'rgba(196, 138, 86, 0.20)'
      ctx.strokeStyle = bs.friendly ? 'rgba(84, 240, 255, 0.42)' : 'rgba(220, 164, 110, 0.35)'
      ctx.lineWidth = 1
      ctx.fillRect(rx, ry, rw, rd)
      ctx.strokeRect(rx, ry, rw, rd)
    } else if (r.kind === 'fob') {
      const hovered = hoveredId === 'fob_home'
      ctx.fillStyle = hovered ? 'rgba(54, 232, 255, 0.32)' : 'rgba(54, 214, 240, 0.20)'
      ctx.strokeStyle = hovered ? '#ffffff' : 'rgba(84, 240, 255, 0.80)'
      ctx.lineWidth = hovered ? 2.4 : 1.7
      ctx.fillRect(rx, ry, rw, rd)
      ctx.strokeRect(rx, ry, rw, rd)
    } else if (r.kind === 'wall') {
      const hovered = !!r.baseId && hoveredId === r.baseId
      ctx.fillStyle = bs.cratered
        ? 'rgba(120, 82, 68, 0.24)'
        : bs.contested
          ? 'rgba(255, 174, 38, 0.28)'
          : bs.friendly
            ? 'rgba(54, 242, 180, 0.22)'
            : 'rgba(230, 68, 46, 0.20)'
      ctx.strokeStyle =
        hovered || selected
          ? '#ffffff'
          : bs.cratered
            ? 'rgba(170, 112, 88, 0.65)'
            : bs.contested
              ? '#ffb430'
              : bs.capturing
                ? '#5cf4ff'
                : bs.friendly
                  ? 'rgba(60, 244, 186, 0.88)'
                  : 'rgba(255, 86, 62, 0.82)'
      ctx.lineWidth = hovered || selected ? 2.8 : fullMode ? 2 : 1.5
      ctx.fillRect(rx, ry, rw, rd)
      ctx.strokeRect(rx, ry, rw, rd)
    } else if (r.kind === 'building') {
      ctx.fillStyle = bs.cratered
        ? 'rgba(92, 72, 62, 0.18)'
        : bs.friendly
          ? 'rgba(60, 244, 255, 0.24)'
          : 'rgba(255, 132, 68, 0.18)'
      ctx.strokeStyle = bs.cratered
        ? 'rgba(140, 108, 92, 0.4)'
        : bs.friendly
          ? 'rgba(92, 248, 255, 0.72)'
          : 'rgba(255, 152, 86, 0.52)'
      ctx.lineWidth = 1.2
      ctx.fillRect(rx, ry, rw, rd)
      ctx.strokeRect(rx, ry, rw, rd)
    } else if (r.kind === 'breach' && !bs.cratered) {
      ctx.fillStyle = '#ffbe3b'
      ctx.fillRect(rx, ry, Math.max(2, rw), Math.max(3, rd))
    }

    if (fullMode && r.label) {
      ctx.fillStyle =
        r.kind === 'fob'
          ? '#88f4ff'
          : bs.contested
            ? '#ffd266'
            : bs.friendly
              ? '#84ffe0'
              : bs.cratered
                ? '#b49e94'
                : '#ffe0d4'
      ctx.font = '800 10.5px "Barlow Condensed", sans-serif'
      ctx.textAlign = 'center'
      const labelY = r.baseId ? toY(r.z - r.d * 0.5) - 6 : toY(r.z - r.d * 0.5) - 5
      ctx.fillText(r.label, toX(r.x), labelY)
    }
  }

  // Sector 06 Minor Roadside POIs (Roadblocks, Watchtowers, Field Bore-Harvesters, Forward Sensor Posts)
  if (ow && owPerks) {
    const widebandRecon = ow.director.hasWidebandRecon(g.territory)
    for (const poi of ow.director.pois) {
      if (!inView(poi.spec.x, poi.spec.z, padIcon)) continue
      const px = toX(poi.spec.x)
      const py = toY(poi.spec.z)
      const distPlayer = Math.hypot(poi.spec.x - g.renderPosition.x, poi.spec.z - g.renderPosition.z)
      // Reveal all POIs when Wideband Recon is active (Saltwind or blown Sensor Post), within 380m, or cleared
      if (!widebandRecon && distPlayer > 380 && !poi.cleared && poi.spec.kind !== 'field_harvester') continue
      const r = fullMode ? 4.4 : 3.0
      ctx.save()
      ctx.translate(px, py)
      const col = poi.cleared
        ? 'rgba(84, 236, 168, 0.55)'
        : poi.spec.kind === 'field_harvester'
          ? '#ffa438'
          : poi.spec.kind === 'sensor_post'
            ? '#ff4c38'
            : '#ff7848'
      ctx.strokeStyle = col
      ctx.fillStyle = poi.cleared ? 'rgba(40, 120, 86, 0.35)' : col
      ctx.lineWidth = 1.4
      if (poi.spec.kind === 'field_harvester' || poi.spec.kind === 'sensor_post') {
        ctx.beginPath()
        ctx.moveTo(0, -r)
        ctx.lineTo(r, 0)
        ctx.lineTo(0, r)
        ctx.lineTo(-r, 0)
        ctx.closePath()
        ctx.fill()
      } else if (poi.spec.kind === 'watchtower') {
        ctx.beginPath()
        ctx.moveTo(0, -r)
        ctx.lineTo(r, r * 0.85)
        ctx.lineTo(-r, r * 0.85)
        ctx.closePath()
        ctx.stroke()
      } else {
        ctx.fillRect(-r * 0.75, -r * 0.75, r * 1.5, r * 1.5)
      }
      ctx.restore()
    }
  }

  // Multi-Base Territory Status Rings (Capture Progress, Repair Arc, Raid Pulse, Integrity, Selection!)
  if (g.territory.active) {
    const sh = g.sector.stronghold
    for (const b of g.territory.bases) {
      if (!inView(b.spec.center.x, b.spec.center.z, b.spec.radius + padLabel)) continue
      const bx = toX(b.spec.center.x)
      const by = toY(b.spec.center.z)
      const rad = Math.max(fullMode ? 14 : 7, b.spec.radius * scale * 0.86)
      const repairJob = ow?.repair.getActiveJob(b.spec.id)
      const selected = g.selectedMapBaseId === b.spec.id

      if (selected && fullMode) {
        ctx.save()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 2.0
        ctx.setLineDash([4, 3])
        ctx.beginPath()
        ctx.arc(bx, by, rad + 5, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }

      // Active Nanite Repair / Rebuild Progress Ring!
      if (repairJob) {
        const prog = Math.min(1, repairJob.elapsed / repairJob.duration)
        const rCol = repairJob.targetOwner === 'hostile' ? '#ff7c32' : '#4cf4ff'
        ctx.save()
        ctx.strokeStyle = rCol
        ctx.lineWidth = fullMode ? 3.0 : 2.0
        ctx.beginPath()
        ctx.arc(bx, by, rad + 2, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * prog)
        ctx.stroke()
        if (fullMode) {
          ctx.fillStyle = rCol
          ctx.font = '900 10px "Barlow Condensed", sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(
            `${repairJob.isRebuild ? 'REBUILD' : 'REPAIR'} ${Math.round(prog * 100)}%`,
            bx,
            by + rad + 13,
          )
        }
        ctx.restore()
        continue
      }

      // Base structural integrity ring in Sector 06 when damaged
      if (ow && sh && !b.cratered && b.status !== 'destroyed') {
        const stats = sh.getBaseIntegrityStats(b.spec.id)
        if (stats.hpRatio < 0.99) {
          ctx.save()
          ctx.strokeStyle = stats.hpRatio < 0.5 ? '#ff8a34' : '#ffe066'
          ctx.lineWidth = fullMode ? 2.2 : 1.4
          ctx.beginPath()
          ctx.arc(bx, by, rad + 1.5, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * stats.hpRatio)
          ctx.stroke()
          ctx.restore()
        }
      }

      if (b.underRaid) {
        const pulse = 0.5 + 0.5 * Math.sin(g.time * 8.0)
        ctx.save()
        ctx.strokeStyle = `rgba(255, 178, 38, ${0.5 + pulse * 0.5})`
        ctx.lineWidth = fullMode ? 2.6 : 1.8
        ctx.beginPath()
        ctx.arc(bx, by, rad * (0.95 + pulse * 0.16), 0, Math.PI * 2)
        ctx.stroke()
        if (fullMode) {
          ctx.fillStyle = '#ffcc44'
          ctx.font = '900 11px "Barlow Condensed", sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(`! RAID ${Math.round(b.raidProgress * 100)}%`, bx, by + rad + 13)
        }
        ctx.restore()
      } else if (b.status === 'capturing' && fullMode) {
        ctx.save()
        ctx.strokeStyle = '#54f4ff'
        ctx.lineWidth = 2.6
        ctx.beginPath()
        ctx.arc(bx, by, rad, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * b.captureProgress)
        ctx.stroke()
        ctx.fillStyle = '#78f8ff'
        ctx.font = '800 10.5px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(`CAPTURING ${Math.round(b.captureProgress * 100)}%`, bx, by + rad + 13)
        ctx.restore()
      } else if (fullMode) {
        ctx.save()
        ctx.font = '800 9.5px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        if (b.status === 'captured') {
          ctx.fillStyle = '#5cf4bc'
          ctx.fillText(`AEGIS · +${b.spec.perkLabel}`, bx, by + rad + 12)
        } else if (b.status === 'destroyed') {
          ctx.fillStyle = '#c4a698'
          ctx.fillText(ow ? 'RUIN · REBUILDABLE' : 'DESTROYED', bx, by + rad + 12)
        } else {
          ctx.fillStyle = '#ff9884'
          ctx.fillText(`T${b.spec.tier} · +${b.spec.perkLabel}`, bx, by + rad + 12)
        }
        ctx.restore()
      }
    }
  }

  // Stronghold Subsystems + AA Jamming Bubbles + Automated Sentry Turrets
  const sh = g.sector.stronghold
  if (sh) {
    for (const s of sh.subsystems) {
      if (s.kind === 'aa_radar' && s.state !== 'destroyed' && s.state !== 'captured') {
        if (!inView(s.aaCenter.x, s.aaCenter.z, s.aaRadius + 10)) continue
        const ax = toX(s.aaCenter.x)
        const ay = toY(s.aaCenter.z)
        const ar = s.aaRadius * scale
        ctx.save()
        ctx.setLineDash(fullMode ? [7, 5] : [4, 3])
        ctx.strokeStyle = 'rgba(255, 158, 46, 0.62)'
        ctx.fillStyle = 'rgba(255, 118, 38, 0.055)'
        ctx.lineWidth = fullMode ? 1.6 : 1.1
        ctx.beginPath()
        ctx.arc(ax, ay, ar, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        ctx.restore()
      }
    }

    // Show individual turret & subsystem icons when zoomed in or on non-1.2km maps
    const showHardwareDetail = !ow || !fullMode || (view?.zoom ?? 1) >= 1.75
    if (showHardwareDetail) {
      for (const t of sh.turrets) {
        if (!inView(t.pos.x, t.pos.z, padIcon)) continue
        const tx = toX(t.pos.x)
        const ty = toY(t.pos.z)
        const r = fullMode ? 4.2 : 2.5
        ctx.save()
        ctx.translate(tx, ty)
        ctx.beginPath()
        ctx.moveTo(0, -r)
        ctx.lineTo(r, 0)
        ctx.lineTo(0, r)
        ctx.lineTo(-r, 0)
        ctx.closePath()
        if (t.destroyed) {
          ctx.strokeStyle = 'rgba(130, 142, 154, 0.45)'
          ctx.lineWidth = 1
          ctx.stroke()
        } else if (!t.powered || t.empTimer > 0) {
          ctx.fillStyle = 'rgba(120, 140, 160, 0.55)'
          ctx.fill()
        } else {
          ctx.fillStyle = t.team === 'friendly' ? '#4cf4ff' : '#ff5a36'
          ctx.fill()
        }
        ctx.restore()
      }

      for (const s of sh.subsystems) {
        if (!inView(s.pos.x, s.pos.z, fullMode ? padLabel : padIcon)) continue
        const sx = toX(s.pos.x)
        const sy = toY(s.pos.z)
        const rad = fullMode ? (s.kind === 'core' ? 6.5 : s.kind === 'harvester' ? 5.6 : 4.8) : s.kind === 'core' ? 4.0 : 3.0
        const col =
          s.state === 'destroyed'
            ? s.kind === 'core'
              ? '#ff3d32'
              : s.kind === 'harvester' && !s.selfRepairBlocked
                ? '#4cf4ff'
                : '#6f7e8a'
            : s.state === 'captured'
              ? s.kind === 'harvester'
                ? '#4cf4ff'
                : '#3cf296'
              : s.kind === 'core'
                ? '#58ecff'
                : s.kind === 'harvester'
                  ? '#ff7838'
                  : '#ffaa32'

        ctx.save()
        ctx.strokeStyle = col
        ctx.fillStyle = s.state === 'destroyed' ? 'rgba(20,24,30,0.85)' : col
        ctx.lineWidth = fullMode ? 1.8 : 1.2
        if (s.kind === 'harvester') {
          ctx.beginPath()
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3 - Math.PI / 6
            const px = sx + Math.cos(a) * rad
            const py = sy + Math.sin(a) * rad
            if (k === 0) ctx.moveTo(px, py)
            else ctx.lineTo(px, py)
          }
          ctx.closePath()
          ctx.fill()
          ctx.stroke()
          if (s.state === 'destroyed' && !s.selfRepairBlocked && s.selfRepairDuration > 0) {
            const prog = Math.min(1, s.selfRepairElapsed / s.selfRepairDuration)
            ctx.strokeStyle = '#6cf8ff'
            ctx.lineWidth = 2.0
            ctx.beginPath()
            ctx.arc(sx, sy, rad + 2.5, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * prog)
            ctx.stroke()
          }
        } else {
          ctx.beginPath()
          ctx.arc(sx, sy, rad, 0, Math.PI * 2)
          ctx.fill()
          ctx.stroke()
        }
        if (fullMode && (s.kind !== 'core' || !g.territory.active)) {
          ctx.fillStyle = s.state === 'destroyed' ? '#95a5b4' : '#ffffff'
          ctx.font = '800 9px "Barlow Condensed", sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(s.shortLabel, sx, sy - rad - 3)
        }
        ctx.restore()
      }
    }
  }

  // Sector 06 Autonomous Aegis Frontline Vector, Virtualized Patrols, Aegis Assault Waves & Skirmishes!
  if (ow && owPerks) {
    const widebandRecon = ow.director.hasWidebandRecon(g.territory)
    // Animated cyan Autonomous Aegis Frontline Offensive Arrow
    const frontFromId = ow.director.aegisFrontFromBaseId
    const frontTargetId = ow.director.aegisFrontTargetBaseId
    if (frontFromId && frontTargetId) {
      const fromCell = ow.streamer.getBase(frontFromId)
      const toTb = g.territory.getBase(frontTargetId)
      if (fromCell && toTb && (toTb.status === 'hostile' || toTb.status === 'capturing')) {
        const fx = toX(fromCell.center.x)
        const fy = toY(fromCell.center.z)
        const tx = toX(toTb.spec.center.x)
        const ty = toY(toTb.spec.center.z)
        ctx.save()
        ctx.setLineDash(fullMode ? [8, 6] : [4, 4])
        ctx.lineDashOffset = -(g.time * 22)
        ctx.strokeStyle = 'rgba(76, 244, 255, 0.72)'
        ctx.lineWidth = fullMode ? 2.4 : 1.5
        ctx.beginPath()
        ctx.moveTo(fx, fy)
        ctx.lineTo(tx, ty)
        ctx.stroke()
        // Arrowhead near target base perimeter
        const ang = Math.atan2(ty - fy, tx - fx)
        const headDist = Math.max(14, toTb.spec.radius * scale * 0.92)
        const ax = tx - Math.cos(ang) * headDist
        const ay = ty - Math.sin(ang) * headDist
        const ah = fullMode ? 8 : 5
        ctx.setLineDash([])
        ctx.fillStyle = '#5cf4ff'
        ctx.beginPath()
        ctx.moveTo(ax, ay)
        ctx.lineTo(ax - Math.cos(ang - 0.45) * ah, ay - Math.sin(ang - 0.45) * ah)
        ctx.lineTo(ax - Math.cos(ang + 0.45) * ah, ay - Math.sin(ang + 0.45) * ah)
        ctx.closePath()
        ctx.fill()
        if (fullMode && inView(toTb.spec.center.x, toTb.spec.center.z, toTb.spec.radius + padLabel)) {
          const pulse = 0.5 + 0.5 * Math.sin(g.time * 5.2)
          ctx.strokeStyle = `rgba(76, 244, 255, ${0.42 + pulse * 0.45})`
          ctx.lineWidth = 2.0
          ctx.beginPath()
          ctx.arc(tx, ty, Math.max(16, toTb.spec.radius * scale * 0.95) + 3 + pulse * 3, 0, Math.PI * 2)
          ctx.stroke()
          ctx.fillStyle = '#7ef8ff'
          ctx.font = '900 9.5px "Barlow Condensed", sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText('AEGIS FRONT', tx, ty - Math.max(16, toTb.spec.radius * scale * 0.86) - 18)
        }
        ctx.restore()
      }
    }

    for (const sq of ow.director.squads) {
      if (sq.hydrated || (sq.kind !== 'patrol' && sq.kind !== 'assault') || sq.members.length === 0) continue
      if (!inView(sq.pos.x, sq.pos.z, padIcon)) continue
      if (sq.team === 'enemy' && !widebandRecon) {
        if (Math.hypot(sq.pos.x - g.renderPosition.x, sq.pos.z - g.renderPosition.z) > 360) continue
      }
      const px = toX(sq.pos.x)
      const py = toY(sq.pos.z)
      ctx.save()
      ctx.translate(px, py)
      if (sq.kind === 'assault') {
        // Distinct glowing cyan forward chevron for Autonomous Aegis Assault Task Forces!
        ctx.rotate(-sq.yaw + Math.PI)
        const s = fullMode ? 6.2 : 3.8
        ctx.fillStyle = '#5cf8ff'
        ctx.strokeStyle = '#081420'
        ctx.lineWidth = 1.3
        ctx.beginPath()
        ctx.moveTo(0, -s)
        ctx.lineTo(s * 0.8, s * 0.75)
        ctx.lineTo(0, s * 0.25)
        ctx.lineTo(-s * 0.8, s * 0.75)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      } else {
        ctx.fillStyle = sq.team === 'friendly' ? '#4cf4ff' : '#ff6848'
        ctx.strokeStyle = '#08111a'
        ctx.lineWidth = 1.1
        const sz = fullMode ? 4.4 : 3.0
        ctx.beginPath()
        ctx.arc(0, 0, sz, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
      }
      ctx.restore()
    }

    for (const sk of ow.director.getActiveSkirmishes()) {
      if (!inView(sk.x, sk.z, padLabel)) continue
      const sx = toX(sk.x)
      const sy = toY(sk.z)
      const pulse = 0.5 + 0.5 * Math.sin(g.time * 9.0)
      ctx.save()
      ctx.strokeStyle = `rgba(255, 204, 68, ${0.55 + pulse * 0.45})`
      ctx.lineWidth = fullMode ? 2.2 : 1.5
      ctx.beginPath()
      ctx.arc(sx, sy, (fullMode ? 9 : 6) + pulse * 4, 0, Math.PI * 2)
      ctx.stroke()
      if (fullMode) {
        ctx.fillStyle = '#ffe066'
        ctx.font = '900 9.5px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('CLASH', sx, sy - 11)
      }
      ctx.restore()
    }

    // Mid-Corridor Hero Landmarks, Base-Linked Sabotage Relays & Field Clone-Fab Outposts
    for (const lm of ow.landmarks) {
      if (!inView(lm.center.x, lm.center.z, padLabel)) continue
      const lx = toX(lm.center.x)
      const ly = toY(lm.center.z)
      if (lm.blueprint.kind === 'relay_pylon' || lm.blueprint.kind === 'clone_outpost') {
        const isCloneOutpost = lm.blueprint.kind === 'clone_outpost'
        // Dashed sabotage link line to parent base
        if (!lm.relayDestroyed && lm.blueprint.linkedBaseId && fullMode) {
          const tb = g.territory.getBase(lm.blueprint.linkedBaseId)
          if (tb) {
            ctx.save()
            ctx.setLineDash([4, 4])
            ctx.strokeStyle = isCloneOutpost ? 'rgba(255, 110, 48, 0.52)' : 'rgba(255, 86, 54, 0.48)'
            ctx.lineWidth = 1.2
            ctx.beginPath()
            ctx.moveTo(lx, ly)
            ctx.lineTo(toX(tb.spec.center.x), toY(tb.spec.center.z))
            ctx.stroke()
            ctx.restore()
          }
        }
        const sz = fullMode ? 5.2 : 3.2
        ctx.save()
        ctx.translate(lx, ly)
        ctx.fillStyle = lm.relayDestroyed ? '#3cf296' : isCloneOutpost ? '#ff6a2c' : '#ff462c'
        ctx.strokeStyle = '#08121c'
        ctx.lineWidth = 1.2
        if (isCloneOutpost) {
          ctx.beginPath()
          ctx.moveTo(0, -sz)
          ctx.lineTo(sz, sz * 0.85)
          ctx.lineTo(-sz, sz * 0.85)
          ctx.closePath()
        } else {
          ctx.beginPath()
          ctx.moveTo(0, -sz)
          ctx.lineTo(sz, 0)
          ctx.lineTo(0, sz)
          ctx.lineTo(-sz, 0)
          ctx.closePath()
        }
        ctx.fill()
        ctx.stroke()
        if (fullMode) {
          ctx.fillStyle = lm.relayDestroyed ? '#5cf4bc' : isCloneOutpost ? '#ffb278' : '#ff9884'
          ctx.font = '800 8.5px "Barlow Condensed", sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText(
            isCloneOutpost
              ? lm.relayDestroyed
                ? 'FAB DOWN'
                : 'CLONE OUTPOST'
              : lm.relayDestroyed
                ? 'RELAY OFF'
                : 'EW RELAY',
            0,
            -sz - 3,
          )
        }
        ctx.restore()
      } else if (fullMode && (widebandRecon || (view?.zoom ?? 1) >= 1.35 || Math.hypot(lm.center.x - g.renderPosition.x, lm.center.z - g.renderPosition.z) < 320)) {
        ctx.save()
        ctx.strokeStyle = lm.blueprint.hasUpdraft ? 'rgba(76, 244, 255, 0.72)' : 'rgba(244, 200, 66, 0.65)'
        ctx.lineWidth = 1.4
        ctx.beginPath()
        ctx.arc(lx, ly, 4.2, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = lm.blueprint.hasUpdraft ? '#7ef8ff' : '#f4d97c'
        ctx.font = '800 8px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        const tag =
          lm.blueprint.kind === 'overpass'
            ? 'OVERPASS'
            : lm.blueprint.kind === 'freighter'
              ? 'FREIGHTER'
              : lm.blueprint.kind === 'arch'
                ? 'ARCH · UPDRAFT'
                : 'CONDUIT · UPDRAFT'
        ctx.fillText(tag, lx, ly - 7)
        ctx.restore()
      }
    }

    // Active Dynamic Corridor Events: Syndicate Convoys, Orbital Crucible Drops, Distress Flares & Rally Beacon!
    for (const cv of ow.events.convoys) {
      if (!inView(cv.pos.x, cv.pos.z, padLabel)) continue
      const cx = toX(cv.pos.x)
      const cy = toY(cv.pos.z)
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(-cv.yaw + Math.PI)
      ctx.fillStyle = '#ff9c28'
      ctx.strokeStyle = '#ff3220'
      ctx.lineWidth = 1.6
      const s = fullMode ? 6.4 : 4.2
      ctx.beginPath()
      ctx.moveTo(0, -s)
      ctx.lineTo(s * 0.7, s)
      ctx.lineTo(-s * 0.7, s)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.restore()
      if (fullMode) {
        ctx.save()
        ctx.fillStyle = '#ffc052'
        ctx.font = '900 9.5px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('QRF COLUMN', cx, cy - 10)
        ctx.restore()
      }
    }
    for (const drop of ow.events.crucibleDrops) {
      if (!inView(drop.pos.x, drop.pos.z, padLabel)) continue
      const dx = toX(drop.pos.x)
      const dy = toY(drop.pos.z)
      const pulse = 0.5 + 0.5 * Math.sin(g.time * 7.5)
      ctx.save()
      ctx.strokeStyle = '#ffd24c'
      ctx.fillStyle = 'rgba(255, 200, 56, 0.32)'
      ctx.lineWidth = fullMode ? 2.2 : 1.5
      const r = (fullMode ? 8.5 : 5.2) + pulse * 3.2
      ctx.beginPath()
      ctx.arc(dx, dy, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      if (fullMode) {
        ctx.fillStyle = '#ffe680'
        ctx.font = '900 9.5px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('CRUCIBLE DROP', dx, dy - r - 3)
      }
      ctx.restore()
    }
    for (const ev of ow.events.distressEvents) {
      if (!inView(ev.pos.x, ev.pos.z, padLabel)) continue
      const sx = toX(ev.pos.x)
      const sy = toY(ev.pos.z)
      const pulse = 0.5 + 0.5 * Math.sin(g.time * 8.5)
      ctx.save()
      ctx.strokeStyle = '#5cf4ff'
      ctx.lineWidth = fullMode ? 2.0 : 1.4
      ctx.beginPath()
      ctx.arc(sx, sy, (fullMode ? 7.5 : 4.8) + pulse * 3.0, 0, Math.PI * 2)
      ctx.stroke()
      if (fullMode) {
        ctx.fillStyle = '#8efaff'
        ctx.font = '900 9.5px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('AEGIS SOS', sx, sy - 11)
      }
      ctx.restore()
    }
    if (ow.events.rallyBeacon && inView(ow.events.rallyBeacon.pos.x, ow.events.rallyBeacon.pos.z, padLabel)) {
      const rx = toX(ow.events.rallyBeacon.pos.x)
      const ry = toY(ow.events.rallyBeacon.pos.z)
      const sz = fullMode ? 6.2 : 3.8
      ctx.save()
      ctx.translate(rx, ry)
      ctx.fillStyle = '#4cf4ff'
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 1.4
      ctx.beginPath()
      ctx.moveTo(0, -sz)
      ctx.lineTo(sz, 0)
      ctx.lineTo(0, sz)
      ctx.lineTo(-sz, 0)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      if (fullMode) {
        ctx.fillStyle = '#9cfaff'
        ctx.font = '900 9px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('RALLY BEACON', 0, -sz - 4)
      }
      ctx.restore()
    }
    // Staged Spearhead Assault Vector Line!
    if (g.stagedAssaultBaseId && fullMode) {
      const tb = g.territory.getBase(g.stagedAssaultBaseId)
      if (tb) {
        ctx.save()
        ctx.setLineDash([6, 4])
        ctx.strokeStyle = '#ffe066'
        ctx.lineWidth = 2.0
        ctx.beginPath()
        ctx.moveTo(toX(g.stagedAssaultPos.x), toY(g.stagedAssaultPos.z))
        ctx.lineTo(toX(tb.spec.center.x), toY(tb.spec.center.z))
        ctx.stroke()
        ctx.restore()
      }
    }
  }

  // Active [Z] Squad Order Beacon & Vector Line
  if (g.squadOrderActive && (g.squadOrderMode === 'assault' || g.squadOrderMode === 'hold')) {
    const ox = toX(g.squadOrderPoint.x)
    const oy = toY(g.squadOrderPoint.z)
    const ordCol = g.squadOrderMode === 'hold' ? '#ffe066' : '#4cf4ff'
    ctx.save()
    ctx.strokeStyle = ordCol
    ctx.lineWidth = fullMode ? 2 : 1.4
    ctx.beginPath()
    ctx.arc(ox, oy, fullMode ? 8 : 5, 0, Math.PI * 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(ox - 4, oy)
    ctx.lineTo(ox + 4, oy)
    ctx.moveTo(ox, oy - 4)
    ctx.lineTo(ox, oy + 4)
    ctx.stroke()
    if (fullMode) {
      ctx.fillStyle = ordCol
      ctx.font = '800 10px "Barlow Condensed", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(
        g.stagedAssaultBaseId
          ? 'STAGED SPEARHEAD'
          : g.squadOrderMode === 'hold'
            ? 'DEFEND / HOLD'
            : 'ARMY ASSAULT',
        ox,
        oy - 11,
      )
    }
    ctx.restore()
  }

  // Inbound Orbital Drop Pods, Active VX-Skiff Hover-Speeder & Armored QRF Gunships
  if (g.speeder.isActive && !g.speeder.isRiding && inView(g.speeder.pos.x, g.speeder.pos.z, padIcon)) {
    const vx = toX(g.speeder.pos.x)
    const vy = toY(g.speeder.pos.z)
    ctx.save()
    ctx.translate(vx, vy)
    ctx.rotate(-g.speeder.yaw)
    ctx.fillStyle = '#52f6ff'
    ctx.strokeStyle = '#081822'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(0, fullMode ? -6 : -4)
    ctx.lineTo(fullMode ? 4 : 2.6, fullMode ? 5 : 3.2)
    ctx.lineTo(fullMode ? -4 : -2.6, fullMode ? 5 : 3.2)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.restore()
  }
  for (const pod of g.reinforcements.getActiveDropPodCoords()) {
    const px = toX(pod.x)
    const py = toY(pod.z)
    ctx.strokeStyle = '#6cf8ff'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.arc(px, py, fullMode ? 5.5 : 3.4, 0, Math.PI * 2)
    ctx.stroke()
  }
  for (const ship of g.reinforcements.getActiveGunshipCoords()) {
    const gx = toX(ship.x)
    const gy = toY(ship.z)
    const sz = fullMode ? 7.5 : 4.5
    ctx.save()
    ctx.strokeStyle = '#ff4430'
    ctx.fillStyle = 'rgba(255, 58, 38, 0.35)'
    ctx.lineWidth = 1.8
    ctx.beginPath()
    ctx.arc(gx, gy, sz, 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
    if (fullMode) {
      ctx.fillStyle = '#ff9884'
      ctx.font = '800 10px "Barlow Condensed", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('QRF', gx, gy - sz - 4)
    }
    ctx.restore()
  }

  // Living Hydrated Soldiers
  for (let i = 0; i < g.bots.length; i++) {
    const b = g.bots[i]
    if (!b.anatomy.alive || b.ai.extracted) continue
    const bp = b.body.translation()
    if (!inView(bp.x, bp.z, padIcon)) continue
    const bx = toX(bp.x)
    const by = toY(bp.z)
    if (b.team === 'friendly') {
      const isHoldGarrison = !!b.ai.isGarrison && !g.garrisonsRallied
      if (isHoldGarrison) {
        const s = fullMode ? 3.5 : 2.2
        ctx.fillStyle = '#3cf296'
        ctx.fillRect(bx - s, by - s, s * 2, s * 2)
      } else {
        ctx.fillStyle = '#4cf4ff'
        ctx.beginPath()
        ctx.arc(bx, by, fullMode ? 4.0 : 2.5, 0, Math.PI * 2)
        ctx.fill()
      }
    } else {
      ctx.fillStyle = b.ai.isHvt ? '#ffd25a' : b.ai.raidTargetBaseId ? '#ff9c28' : '#ff4634'
      const sz = fullMode ? (b.ai.isHvt ? 5.2 : 3.5) : 2.4
      ctx.beginPath()
      ctx.moveTo(bx, by - sz)
      ctx.lineTo(bx + sz * 0.85, by + sz * 0.8)
      ctx.lineTo(bx - sz * 0.85, by + sz * 0.8)
      ctx.closePath()
      ctx.fill()
    }
  }

  // Player Operator Arrow + Vision Cone
  const plX = toX(g.renderPosition.x)
  const plY = toY(g.renderPosition.z)
  const heading = Math.atan2(-Math.cos(g.yaw), -Math.sin(g.yaw))
  ctx.save()
  ctx.translate(plX, plY)
  ctx.rotate(heading)
  ctx.fillStyle = 'rgba(136, 248, 255, 0.18)'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, fullMode ? 26 : 20, -0.52, 0.52)
  ctx.closePath()
  ctx.fill()
  const ps = fullMode ? 7.2 : 4.8
  ctx.fillStyle = '#ffffff'
  ctx.strokeStyle = '#08121c'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(ps, 0)
  ctx.lineTo(-ps * 0.72, ps * 0.65)
  ctx.lineTo(-ps * 0.35, 0)
  ctx.lineTo(-ps * 0.72, -ps * 0.65)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  ctx.restore()

  // Map outer boundary frame
  ctx.strokeStyle = 'rgba(102, 226, 255, 0.32)'
  ctx.lineWidth = 1.2
  ctx.strokeRect(offX, offY, spanX * scale, spanZ * scale)

  // North Compass & Zoom Readout
  ctx.fillStyle = 'rgba(186, 228, 250, 0.85)'
  ctx.font = fullMode ? '800 12px "Barlow Condensed", sans-serif' : '800 10px "Barlow Condensed", sans-serif'
  ctx.textAlign = 'left'
  const zoomTag = fullMode && ow && view ? `  ·  ${view.zoom.toFixed(1)}×` : ''
  ctx.fillText(`N ▲${zoomTag}`, offX + 6, offY + (fullMode ? 16 : 13))
}
