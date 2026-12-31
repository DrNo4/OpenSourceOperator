import type { Sandbox } from './sandbox'
import type { TacticalMapMeta } from './sector'
import type { TerritoryBaseStatus } from './territory'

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
  toX: (wx: number) => number
  toY: (wz: number) => number
  toWorldX: (px: number) => number
  toWorldZ: (py: number) => number
}

function getMapTransform(canvas: HTMLCanvasElement, g: Sandbox, fullMode: boolean): MapTransform {
  const w = canvas.width
  const h = canvas.height
  const meta = g.sector.mapConfig ?? FALLBACK_META[g.mode] ?? FALLBACK_META.sandbox
  const pad = fullMode ? 24 : 8
  const spanX = Math.max(1, meta.maxX - meta.minX)
  const spanZ = Math.max(1, meta.maxZ - meta.minZ)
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
    toX: (wx: number) => offX + (wx - meta.minX) * scale,
    toY: (wz: number) => offY + (wz - meta.minZ) * scale,
    toWorldX: (px: number) => meta.minX + (px - offX) / scale,
    toWorldZ: (py: number) => meta.minZ + (py - offY) / scale,
  }
}

/**
 * Hit-test a mouse click/hover position on the [Tab] Strategic Battle Map canvas.
 * Resolves Home FOB, Territory Bases (for Fast-Travel or Army Assault), or open valley coordinates.
 */
export function hitTestTacticalMap(
  canvas: HTMLCanvasElement,
  g: Sandbox,
  clientX: number,
  clientY: number,
): TacticalMapHit | null {
  const rect = canvas.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  const px = ((clientX - rect.left) / rect.width) * canvas.width
  const py = ((clientY - rect.top) / rect.height) * canvas.height
  const xf = getMapTransform(canvas, g, true)
  const wx = xf.toWorldX(px)
  const wz = xf.toWorldZ(py)
  if (wx < xf.meta.minX || wx > xf.meta.maxX || wz < xf.meta.minZ || wz > xf.meta.maxZ) {
    return null
  }

  // 1. Check multi-base Territory POIs first
  if (g.territory.active) {
    for (const b of g.territory.bases) {
      const bx = xf.toX(b.spec.center.x)
      const by = xf.toY(b.spec.center.z)
      const hitPx = Math.max(22, b.spec.radius * xf.scale)
      if (Math.hypot(px - bx, py - by) <= hitPx) {
        return { kind: 'base', baseId: b.spec.id, label: b.spec.name, status: b.status }
      }
    }
    if (g.sector.fobPos) {
      const fx = xf.toX(g.sector.fobPos.x)
      const fy = xf.toY(g.sector.fobPos.z)
      if (Math.hypot(px - fx, py - fy) <= 28) {
        return { kind: 'fob', id: 'fob_home', label: 'AEGIS HOME FOB' }
      }
    }
  }

  return { kind: 'point', worldX: wx, worldZ: wz }
}

/**
 * Renders both the compact corner open-world radar and the full [Tab] Strategic Battle Map.
 * Driven purely by SectorInstance.mapConfig + live Sandbox/Territory state so Single-Base (Sector 04)
 * and Multi-Base Territory (Sector 05) both render crisply with zero allocations.
 */
export function renderTacticalMap(
  canvas: HTMLCanvasElement,
  g: Sandbox,
  fullMode: boolean,
  hoveredId?: string | null,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width
  const h = canvas.height
  const xf = getMapTransform(canvas, g, fullMode)
  const { meta, scale, offX, offY, spanX, spanZ, toX, toY } = xf

  // Background slate
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = fullMode ? '#09121ce8' : '#08111ad6'
  ctx.fillRect(0, 0, w, h)

  // Subtle tactical coordinate grid
  const gridStep = spanX > 200 ? 40 : spanX > 100 ? 25 : 10
  ctx.strokeStyle = 'rgba(116, 178, 214, 0.11)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let gx = Math.ceil(meta.minX / gridStep) * gridStep; gx <= meta.maxX; gx += gridStep) {
    const px = toX(gx)
    ctx.moveTo(px, offY)
    ctx.lineTo(px, offY + spanZ * scale)
  }
  for (let gz = Math.ceil(meta.minZ / gridStep) * gridStep; gz <= meta.maxZ; gz += gridStep) {
    const py = toY(gz)
    ctx.moveTo(offX, py)
    ctx.lineTo(offX + spanX * scale, py)
  }
  ctx.stroke()

  // Map outer boundary frame
  ctx.strokeStyle = 'rgba(102, 226, 255, 0.24)'
  ctx.lineWidth = 1.2
  ctx.strokeRect(offX, offY, spanX * scale, spanZ * scale)

  // Supply-line corridor links between multi-base POIs
  if (meta.links && meta.links.length > 0) {
    ctx.save()
    ctx.setLineDash(fullMode ? [6, 5] : [3, 3])
    ctx.strokeStyle = 'rgba(124, 198, 232, 0.26)'
    ctx.lineWidth = fullMode ? 1.6 : 1.0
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
    const rx = toX(r.x - r.w * 0.5)
    const ry = toY(r.z - r.d * 0.5)
    const rw = r.w * scale
    const rd = r.d * scale
    const bs = baseStateForRect(r.baseId)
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
      ctx.fillStyle = hovered ? 'rgba(54, 232, 255, 0.28)' : 'rgba(54, 214, 240, 0.16)'
      ctx.strokeStyle = hovered ? '#ffffff' : 'rgba(84, 240, 255, 0.65)'
      ctx.lineWidth = hovered ? 2.2 : 1.5
      ctx.fillRect(rx, ry, rw, rd)
      ctx.strokeRect(rx, ry, rw, rd)
    } else if (r.kind === 'wall') {
      const hovered = !!r.baseId && hoveredId === r.baseId
      ctx.fillStyle = bs.cratered
        ? 'rgba(120, 82, 68, 0.16)'
        : bs.contested
          ? 'rgba(255, 174, 38, 0.22)'
          : bs.friendly
            ? 'rgba(54, 242, 180, 0.16)'
            : 'rgba(230, 68, 46, 0.13)'
      ctx.strokeStyle = hovered
        ? '#ffffff'
        : bs.cratered
          ? 'rgba(170, 112, 88, 0.48)'
          : bs.contested
            ? '#ffb430'
            : bs.capturing
              ? '#5cf4ff'
              : bs.friendly
                ? 'rgba(60, 244, 186, 0.80)'
                : 'rgba(255, 86, 62, 0.68)'
      ctx.lineWidth = hovered ? 2.6 : fullMode ? 2 : 1.4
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
                ? '#988882'
                : 'rgba(232, 240, 248, 0.74)'
      ctx.font = '800 10.5px "Barlow Condensed", sans-serif'
      ctx.textAlign = 'center'
      const labelY = r.baseId ? toY(r.z - r.d * 0.5) - 5 : toY(r.z) + 4
      ctx.fillText(r.label, toX(r.x), labelY)
    }
  }

  // Multi-Base Territory Status Rings (Capture Progress, Raid Pulse, Fast-Travel Badge, Tier Tag)
  if (g.territory.active) {
    for (const b of g.territory.bases) {
      const bx = toX(b.spec.center.x)
      const by = toY(b.spec.center.z)
      const rad = Math.max(fullMode ? 12 : 6, b.spec.radius * scale * 0.82)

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
        ctx.font = '800 10px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        if (b.status === 'captured') {
          ctx.fillStyle = '#5cf4bc'
          ctx.fillText(`AEGIS · FT · +${b.spec.perkLabel}`, bx, by + rad + 12)
        } else if (b.status === 'destroyed') {
          ctx.fillStyle = '#9c867c'
          ctx.fillText('DESTROYED', bx, by + rad + 12)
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
    // AA Jamming Umbrella Circles
    for (const s of sh.subsystems) {
      if (s.kind === 'aa_radar' && s.state !== 'destroyed' && s.state !== 'captured') {
        const ax = toX(s.aaCenter.x)
        const ay = toY(s.aaCenter.z)
        const ar = s.aaRadius * scale
        ctx.save()
        ctx.setLineDash(fullMode ? [7, 5] : [4, 3])
        ctx.strokeStyle = 'rgba(255, 158, 46, 0.65)'
        ctx.fillStyle = 'rgba(255, 118, 38, 0.055)'
        ctx.lineWidth = fullMode ? 1.8 : 1.1
        ctx.beginPath()
        ctx.arc(ax, ay, ar, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        ctx.restore()
      }
    }

    // Automated Sentry Turrets (hex/diamond)
    for (const t of sh.turrets) {
      const tx = toX(t.pos.x)
      const ty = toY(t.pos.z)
      const r = fullMode ? 4.8 : 2.6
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

    // Subsystems (AA, Comms, Power, Core)
    for (const s of sh.subsystems) {
      const sx = toX(s.pos.x)
      const sy = toY(s.pos.z)
      const rad = fullMode ? (s.kind === 'core' ? 7.5 : 5.5) : s.kind === 'core' ? 4.2 : 3.2
      const col =
        s.state === 'destroyed'
          ? s.kind === 'core'
            ? '#ff3d32'
            : '#6f7e8a'
          : s.state === 'captured'
            ? '#3cf296'
            : s.kind === 'core'
              ? '#58ecff'
              : '#ffaa32'

      ctx.save()
      ctx.strokeStyle = col
      ctx.fillStyle = s.state === 'destroyed' ? 'rgba(20,24,30,0.85)' : col
      ctx.lineWidth = fullMode ? 1.9 : 1.3
      ctx.beginPath()
      ctx.arc(sx, sy, rad, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()

      if (s.state === 'destroyed') {
        ctx.strokeStyle = s.kind === 'core' ? '#ff4638' : '#a8b6c2'
        ctx.lineWidth = fullMode ? 1.8 : 1.2
        ctx.beginPath()
        ctx.moveTo(sx - rad * 0.65, sy - rad * 0.65)
        ctx.lineTo(sx + rad * 0.65, sy + rad * 0.65)
        ctx.moveTo(sx + rad * 0.65, sy - rad * 0.65)
        ctx.lineTo(sx - rad * 0.65, sy + rad * 0.65)
        ctx.stroke()
      }
      if (fullMode && (s.kind !== 'core' || !g.territory.active)) {
        ctx.fillStyle = s.state === 'destroyed' ? '#95a5b4' : '#ffffff'
        ctx.font = '800 9.5px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(s.shortLabel, sx, sy - rad - 4)
      }
      ctx.restore()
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
      ctx.fillText(g.squadOrderMode === 'hold' ? 'DEFEND / HOLD' : 'ARMY ASSAULT', ox, oy - 11)
    }
    ctx.restore()
  }

  // Inbound Orbital Drop Pods & Armored QRF Gunships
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

  // Living Soldiers (Hostiles crimson, Raiders amber-red, Mobile Allies cyan circles, Base Garrisons emerald squares)
  for (let i = 0; i < g.bots.length; i++) {
    const b = g.bots[i]
    if (!b.anatomy.alive || b.ai.extracted) continue
    const bp = b.body.translation()
    const bx = toX(bp.x)
    const by = toY(bp.z)
    if (b.team === 'friendly') {
      const isHoldGarrison = !!b.ai.isGarrison && !g.garrisonsRallied
      if (isHoldGarrison) {
        const s = fullMode ? 3.5 : 2.1
        ctx.fillStyle = '#3cf296'
        ctx.fillRect(bx - s, by - s, s * 2, s * 2)
      } else {
        ctx.fillStyle = '#4cf4ff'
        ctx.beginPath()
        ctx.arc(bx, by, fullMode ? 4.0 : 2.4, 0, Math.PI * 2)
        ctx.fill()
        if (g.squadOrderActive && (g.squadOrderMode === 'assault' || g.squadOrderMode === 'hold')) {
          ctx.strokeStyle = 'rgba(76, 244, 255, 0.22)'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.moveTo(bx, by)
          ctx.lineTo(toX(g.squadOrderPoint.x), toY(g.squadOrderPoint.z))
          ctx.stroke()
        }
      }
    } else {
      ctx.fillStyle = b.ai.isHvt ? '#ffd25a' : b.ai.raidTargetBaseId ? '#ff9c28' : '#ff4634'
      const sz = fullMode ? (b.ai.isHvt ? 5.2 : 3.5) : 2.2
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
  ctx.fillStyle = 'rgba(136, 248, 255, 0.16)'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, fullMode ? 28 : 18, -0.52, 0.52)
  ctx.closePath()
  ctx.fill()
  const ps = fullMode ? 7.2 : 4.5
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

  // North Compass Indicator
  ctx.fillStyle = 'rgba(166, 218, 244, 0.72)'
  ctx.font = fullMode ? '800 12px "Barlow Condensed", sans-serif' : '800 10px "Barlow Condensed", sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText('N ▲', offX + 6, offY + (fullMode ? 16 : 13))
}
