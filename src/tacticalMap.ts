import type { Sandbox } from './sandbox'
import type { TacticalMapMeta } from './sector'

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

/**
 * Renders both the compact corner open-world radar and the full [Tab] Strategic Battle Map.
 * Driven purely by SectorInstance.mapConfig + live Sandbox state so future Multi-POI maps work automatically.
 */
export function renderTacticalMap(
  canvas: HTMLCanvasElement,
  g: Sandbox,
  fullMode: boolean,
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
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

  const toX = (wx: number) => offX + (wx - meta.minX) * scale
  const toY = (wz: number) => offY + (wz - meta.minZ) * scale

  // Background slate
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = fullMode ? '#09121ce8' : '#08111ad6'
  ctx.fillRect(0, 0, w, h)

  // Subtle tactical coordinate grid
  const gridStep = spanX > 100 ? 25 : 10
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

  const baseCratered = !!g.sector.isBaseCratered?.()
  const baseFriendly = g.sector.stronghold?.ownership === 'friendly'

  // Terrain landmarks, roads, ridges, FOB & stronghold structures
  for (const r of meta.rects) {
    const rx = toX(r.x - r.w * 0.5)
    const ry = toY(r.z - r.d * 0.5)
    const rw = r.w * scale
    const rd = r.d * scale
    if (r.kind === 'road') {
      ctx.fillStyle = 'rgba(130, 146, 162, 0.22)'
      ctx.fillRect(rx, ry, rw, rd)
    } else if (r.kind === 'ridge') {
      ctx.fillStyle = 'rgba(196, 138, 86, 0.20)'
      ctx.strokeStyle = 'rgba(220, 164, 110, 0.35)'
      ctx.lineWidth = 1
      ctx.fillRect(rx, ry, rw, rd)
      ctx.strokeRect(rx, ry, rw, rd)
    } else if (r.kind === 'fob') {
      ctx.fillStyle = 'rgba(54, 214, 240, 0.16)'
      ctx.strokeStyle = 'rgba(84, 240, 255, 0.55)'
      ctx.lineWidth = 1.5
      ctx.fillRect(rx, ry, rw, rd)
      ctx.strokeRect(rx, ry, rw, rd)
    } else if (r.kind === 'wall') {
      ctx.fillStyle = baseCratered
        ? 'rgba(255, 92, 48, 0.14)'
        : baseFriendly
          ? 'rgba(54, 242, 180, 0.14)'
          : 'rgba(230, 68, 46, 0.12)'
      ctx.strokeStyle = baseCratered
        ? 'rgba(255, 112, 54, 0.45)'
        : baseFriendly
          ? 'rgba(60, 244, 186, 0.72)'
          : 'rgba(255, 86, 62, 0.62)'
      ctx.lineWidth = fullMode ? 2 : 1.4
      ctx.fillRect(rx, ry, rw, rd)
      ctx.strokeRect(rx, ry, rw, rd)
    } else if (r.kind === 'building') {
      ctx.fillStyle = baseFriendly ? 'rgba(60, 244, 255, 0.22)' : 'rgba(255, 132, 68, 0.18)'
      ctx.strokeStyle = baseFriendly ? 'rgba(92, 248, 255, 0.7)' : 'rgba(255, 152, 86, 0.52)'
      ctx.lineWidth = 1.2
      ctx.fillRect(rx, ry, rw, rd)
      ctx.strokeRect(rx, ry, rw, rd)
    } else if (r.kind === 'breach' && !baseCratered) {
      ctx.fillStyle = '#ffbe3b'
      ctx.fillRect(rx, ry, Math.max(2, rw), Math.max(3, rd))
    }

    if (fullMode && r.label) {
      ctx.fillStyle = r.kind === 'fob' ? '#88f4ff' : 'rgba(220, 234, 246, 0.58)'
      ctx.font = '700 11px "Barlow Condensed", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(r.label, toX(r.x), toY(r.z) + 4)
    }
  }

  // Stronghold Subsystems + AA Jamming Bubble + Automated Sentry Turrets
  const sh = g.sector.stronghold
  if (sh) {
    // AA Jamming Umbrella Circle
    for (const s of sh.subsystems) {
      if (s.kind === 'aa_radar' && s.state !== 'destroyed' && s.state !== 'captured') {
        const ax = toX(s.aaCenter.x)
        const ay = toY(s.aaCenter.z)
        const ar = s.aaRadius * scale
        ctx.save()
        ctx.setLineDash(fullMode ? [7, 5] : [4, 3])
        ctx.strokeStyle = 'rgba(255, 158, 46, 0.65)'
        ctx.fillStyle = 'rgba(255, 118, 38, 0.06)'
        ctx.lineWidth = fullMode ? 1.8 : 1.2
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
      const r = fullMode ? 5.5 : 3.2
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
      const rad = fullMode ? (s.kind === 'core' ? 9 : 7) : s.kind === 'core' ? 5 : 4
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
      ctx.lineWidth = fullMode ? 2 : 1.4
      ctx.beginPath()
      ctx.arc(sx, sy, rad, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()

      if (s.state === 'destroyed') {
        ctx.strokeStyle = s.kind === 'core' ? '#ff4638' : '#a8b6c2'
        ctx.lineWidth = fullMode ? 2 : 1.4
        ctx.beginPath()
        ctx.moveTo(sx - rad * 0.65, sy - rad * 0.65)
        ctx.lineTo(sx + rad * 0.65, sy + rad * 0.65)
        ctx.moveTo(sx + rad * 0.65, sy - rad * 0.65)
        ctx.lineTo(sx - rad * 0.65, sy + rad * 0.65)
        ctx.stroke()
      }
      if (fullMode) {
        ctx.fillStyle = s.state === 'destroyed' ? '#95a5b4' : '#ffffff'
        ctx.font = '800 11px "Barlow Condensed", sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(s.shortLabel, sx, sy - rad - 5)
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
      ctx.fillText(g.squadOrderMode === 'hold' ? 'HOLD' : 'ASSAULT', ox, oy - 11)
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
    ctx.arc(px, py, fullMode ? 6 : 3.8, 0, Math.PI * 2)
    ctx.stroke()
  }
  for (const ship of g.reinforcements.getActiveGunshipCoords()) {
    const gx = toX(ship.x)
    const gy = toY(ship.z)
    const sz = fullMode ? 8 : 5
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

  // Living Soldiers (Hostiles crimson, Friendlies cyan)
  for (let i = 0; i < g.bots.length; i++) {
    const b = g.bots[i]
    if (!b.anatomy.alive || b.ai.extracted) continue
    const bp = b.body.translation()
    const bx = toX(bp.x)
    const by = toY(bp.z)
    if (b.team === 'friendly') {
      ctx.fillStyle = '#4cf4ff'
      ctx.beginPath()
      ctx.arc(bx, by, fullMode ? 4.2 : 2.6, 0, Math.PI * 2)
      ctx.fill()
      if (g.squadOrderActive && (g.squadOrderMode === 'assault' || g.squadOrderMode === 'hold')) {
        ctx.strokeStyle = 'rgba(76, 244, 255, 0.25)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(bx, by)
        ctx.lineTo(toX(g.squadOrderPoint.x), toY(g.squadOrderPoint.z))
        ctx.stroke()
      }
    } else {
      ctx.fillStyle = b.ai.isHvt ? '#ffd25a' : '#ff4634'
      const sz = fullMode ? (b.ai.isHvt ? 5.2 : 3.8) : 2.5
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
  // Player forward in world XZ is (-sin(yaw), -cos(yaw)); on canvas +X right, +Y down (+Z)
  const heading = Math.atan2(-Math.cos(g.yaw), -Math.sin(g.yaw))
  ctx.save()
  ctx.translate(plX, plY)
  ctx.rotate(heading)
  // Subtle translucent FOV cone
  ctx.fillStyle = 'rgba(136, 248, 255, 0.16)'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.arc(0, 0, fullMode ? 32 : 20, -0.52, 0.52)
  ctx.closePath()
  ctx.fill()
  // Crisp directional operator chevron
  const ps = fullMode ? 7.5 : 4.8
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
