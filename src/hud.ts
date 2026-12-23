import { V } from './art'
import { archetypes, type ArchetypeId } from './archetypes'
import { firearms, signatureMeta } from './weapons'
import { defaults, type Sandbox, type VitalOverlayMode } from './sandbox'
import { stanceDrop } from './anatomy'

export function el<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T
}
const meter = (id: string, n: number) => (el(id).style.width = Math.max(0, Math.min(100, n)) + '%')
function text(id: string, value: string | number) {
  const node = el(id)
  if (node.textContent !== String(value)) node.textContent = String(value)
}

const controls = [
  ['bulletTimeScale', 'Bullet time scale', 0.1, 0.6, 0.02],
  ['vitalGrace', 'Vital grace mult', 0.5, 2, 0.05],
  ['gore', 'Gore intensity', 0.25, 2, 0.05],
  ['sensitivity', 'Mouse sensitivity', 0.2, 3, 0.05],
  ['fov', 'Field of view', 50, 100, 1],
  ['speed', 'Move speed', 2, 11, 0.1],
  ['gravity', 'Gravity', 8, 34, 0.5],
  ['jump', 'Jump speed', 4, 12, 0.1],
  ['dash', 'Dash distance', 3, 13, 0.5],
  ['recoil', 'Weapon recoil', 0, 2, 0.1],
  ['volume', 'Volume', 0, 1, 0.05],
] as const

const input = (id: string) => el<HTMLInputElement>(id)
const selectEl = (id: string) => el<HTMLSelectElement>(id)
const checks = ['hostile', 'respawn', 'god', 'hints'] as const

const sigIcons = {
  blade: '#blade',
  katana: '#blade',
  breacher: '#fist',
  arc: '#fire',
} as const

export class Hud {
  private ticks: HTMLDivElement[] = []
  private bucket = NaN
  private kit = -1
  private archId: ArchetypeId | '' = ''
  private slots = document.querySelectorAll('#kits .slot')

  constructor(
    private g: Sandbox,
    resize: () => void,
  ) {
    const s = g.settings
    for (let i = -15; i <= 15; i++) {
      const tick = document.createElement('div')
      this.ticks.push(tick)
      el('ticks').append(tick)
    }
    for (const [id, title, min, max, step] of controls) {
      const row = document.createElement('label')
      row.innerHTML = `<span>${title}</span><input id="${id}" type="range" min="${min}" max="${max}" step="${step}"><output id="${id}Out"></output>`
      el('sliders').append(row)
      input(id).oninput = () => {
        s[id] = +input(id).value
        text(id + 'Out', s[id])
      }
    }
    for (const id of checks) input(id).onchange = () => (s[id] = input(id).checked)
    input('tint').oninput = () => (s.tint = input('tint').value)
    selectEl('archetype').onchange = () => {
      g.setArchetype(selectEl('archetype').value as ArchetypeId, true)
      this.prepare()
    }
    selectEl('vitalOverlay').onchange = () => {
      s.vitalOverlay = selectEl('vitalOverlay').value as VitalOverlayMode
    }
    selectEl('view').onchange = () => (s.third = !!selectEl('view').selectedIndex)
    selectEl('quality').onchange = () => {
      s.quality = +selectEl('quality').value
      resize()
    }
    el('reset').onclick = () => {
      g.reset()
      this.prepare()
      text('reset', 'Range reset ✓')
    }
    el('add').onclick = () => {
      text('add', g.addBot() ? `Bots: ${g.bots.length}` : 'Range full')
      g.sync()
    }
    el('defaults').onclick = () => {
      Object.assign(s, defaults)
      g.setArchetype(defaults.archetype, true)
      this.prepare()
      resize()
    }
    this.prepare()
  }

  prepare() {
    const s = this.g.settings
    selectEl('archetype').value = s.archetype
    text('archSummary', archetypes[s.archetype].summary)
    selectEl('vitalOverlay').value = s.vitalOverlay
    selectEl('view').selectedIndex = +s.third
    for (const [id] of controls) {
      input(id).value = String(s[id])
      text(id + 'Out', s[id])
    }
    for (const id of checks) input(id).checked = s[id]
    selectEl('quality').value = String(s.quality)
    input('tint').value = s.tint
    text('add', 'Add bot')
    text('reset', 'Reset range')
  }

  private compass() {
    const angle = (-this.g.yaw * 180) / Math.PI
    const bucket = Math.floor(angle / 5)
    if (this.bucket !== bucket) {
      this.bucket = bucket
      this.ticks.forEach((tick, i) => {
        const n = ((((bucket + i - 15) % 72) + 72) % 72) * 5
        tick.style.left = (i - 15) * 1.1 + 'rem'
        tick.className = n % 15 ? '' : 'major'
        tick.innerHTML =
          n % 15
            ? ''
            : `<b class="${n % 45 ? '' : 'cardinal'}">${n % 45 ? n : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][n / 45]}</b>`
      })
    }
    el('ticks').style.transform = `translateX(${-(angle / 5 - bucket) * 1.1}rem)`
  }

  private markers() {
    const g = this.g
    for (const b of g.bots) {
      const m = b.marker
      const drop = stanceDrop(b.anatomy)
      const p = b.model.root.position.clone().add(new V(0, 1.56 - drop * 0.2, 0))
      const d = p.clone().sub(g.camera.position)
      const screen = p
        .clone()
        .add(new V(0, 0.62, 0))
        .project(g.camera)
      m.hidden =
        !b.anatomy.alive ||
        screen.z > 1 ||
        screen.z < 0 ||
        Math.abs(screen.x) > 1 ||
        Math.abs(screen.y) > 1 ||
        g.ray(g.camera.position, d.clone().normalize(), d.length())?.collider !== b.collider
      if (m.hidden) continue
      m.style.left = (screen.x + 1) * 50 + '%'
      m.style.top = (1 - screen.y) * 50 + '%'
      m.classList.toggle('clotting', b.anatomy.clotFlash > 0)
      const limbs = m.firstElementChild!.children
      limbs[0].className = b.anatomy.severed.armR ? 'gone' : b.anatomy.limbs.armR < 100 ? 'hurt' : ''
      limbs[1].className = b.anatomy.severed.armL ? 'gone' : b.anatomy.limbs.armL < 100 ? 'hurt' : ''
      limbs[2].className = b.anatomy.severed.legR ? 'gone' : b.anatomy.limbs.legR < 100 ? 'hurt' : ''
      limbs[3].className = b.anatomy.severed.legL ? 'gone' : b.anatomy.limbs.legL < 100 ? 'hurt' : ''
    }
  }

  private refreshWeaponReadout() {
    const g = this.g
    const sig = g.archetype.signature
    for (let i = 0; i < 4; i++) this.slots[i].classList.toggle('chosen', i === g.kit)
    el('sigIcon').setAttribute('href', sigIcons[sig])

    if (g.kit < 3) {
      const gun = firearms[g.kit]
      el('gunName').innerHTML = `${gun.code} <span>/</span> ${gun.role}`
      el('ammo').innerHTML = '<strong></strong><span>/</span><b>∞</b>'
      const graceLabel =
        g.kit === 0
          ? `${gun.caliber} · TIGHT VITALS`
          : g.kit === 1
            ? `${gun.caliber} · WIDE SHOCK GRACE`
            : `${gun.caliber} · LIMB SHREDDER`
      text('caliberTag', graceLabel)
    } else {
      const meta = signatureMeta[sig]
      el('gunName').innerHTML = `${meta.code} <span>/</span> ${meta.role}`
      el('ammo').innerHTML = meta.usesEnergy
        ? '<strong></strong><span>/</span><b>100</b>'
        : '<strong>∞</strong>'
      text(
        'caliberTag',
        sig === 'katana'
          ? 'RAZOR CLEAVE · DEFLECTS ROUNDS'
          : sig === 'breacher'
            ? 'KINETIC RAM · SEISMIC SLAM'
            : sig === 'arc'
              ? 'BIO-ARC BOLT · NOVA BLAST'
              : 'MONOBLADE · GUARD & RUSH',
      )
    }
  }

  update() {
    const g = this.g
    const arch = g.archetype
    this.compass()
    this.markers()

    // Archetype badge & CSS accent
    if (this.archId !== arch.id) {
      this.archId = arch.id
      text('archName', arch.name.toUpperCase())
      text('archTag', arch.tag)
      document.documentElement.style.setProperty('--arch', arch.accentHex)
      this.refreshWeaponReadout()
    }

    // Vitals & Focus (Bullet Time)
    text('health', Math.ceil(g.health))
    text('armor', Math.ceil(g.armor))
    text('focusVal', Math.floor(g.focus))
    meter('hp', g.health)
    meter('blue', (g.armor / arch.maxArmor) * 100)
    meter('focusBar', (g.focus / arch.btMaxFocus) * 100)
    text('kills', String(g.kills).padStart(2, '0'))

    // Bullet Time screen vignette & E slot indicator
    const btVig = el('btVignette')
    if (g.bulletTimeBlend > 0.01) {
      btVig.style.opacity = String(g.bulletTimeBlend)
      btVig.style.background = `radial-gradient(ellipse 68% 72% at 50% 50%, transparent 46%, ${arch.btTint} 100%)`
      btVig.style.boxShadow = `inset 0 0 ${Math.round(g.bulletTimeBlend * 44)}px ${arch.btTint}`
    } else {
      btVig.style.opacity = '0'
    }
    el('btSlot').classList.toggle('active', g.bulletTime)
    el('btSlot').lastElementChild!.setAttribute(
      'style',
      `width:${Math.max(0, (g.focus / arch.btMaxFocus) * 100)}%`,
    )

    el('damage').style.background =
      g.damage > 0 ? `radial-gradient(transparent 36%,rgba(235,21,7,${g.damage * 1.8}))` : 'none'

    // Hitmarker & anatomical callout
    el('hit').style.opacity = String(Math.max(0, g.hit * 8))
    el('hit').style.color = g.lethal ? '#ff4028' : 'white'
    el('hit').style.transform = `translate(-50%, -50%) scale(${g.lethal ? 1.25 : 1})`

    const callout = el('callout')
    if (g.hitCalloutTimer > 0 && g.hitCallout) {
      text('callout', g.hitCallout)
      callout.style.opacity = String(Math.min(1, g.hitCalloutTimer * 2.2))
      callout.className = g.lethal ? (g.hitGrace ? 'vital grace' : 'vital') : 'clot'
    } else {
      callout.style.opacity = '0'
    }

    el('reticle').hidden = g.aiming && g.camera.position.distanceTo(g.eye) < 0.73
    const spreadPx = g.kit === 2 ? 12 + g.kick * 8 : g.kick * 7 + g.motion * 3
    el('reticle').style.setProperty('--spread', `${spreadPx}px`)

    text(
      'message',
      g.notice > 0
        ? g.message
        : g.held
          ? 'LMB  Throw   ·   F  Drop'
          : g.reload > 0
            ? 'Reloading'
            : g.guarding
              ? 'Guarding'
              : g.bulletTime
                ? `BULLET TIME  ·  ${Math.round(g.worldScale * 100)}%`
                : '',
    )
    el('help').hidden = !g.settings.hints

    if (this.kit !== g.kit) {
      this.kit = g.kit
      this.refreshWeaponReadout()
    }

    const sigMeta = signatureMeta[arch.signature]
    const magEl = el('mag')
    if (g.kit < 3) {
      const gun = firearms[g.kit]
      magEl.style.setProperty('--pips', String(gun.magSize))
      el('ammo').firstElementChild!.textContent = String(g.mags[g.kit])
      magEl.firstElementChild!.setAttribute(
        'style',
        `width:${(g.mags[g.kit] / gun.magSize) * 100}%;background:${g.kit === 1 ? '#ffc044' : g.kit === 2 ? '#ff5844' : 'var(--orange)'}`,
      )
    } else if (sigMeta.usesEnergy) {
      magEl.style.setProperty('--pips', '10')
      el('ammo').firstElementChild!.textContent = String(Math.floor(g.mana))
      magEl.firstElementChild!.setAttribute(
        'style',
        `width:${g.mana}%;background:${arch.signature === 'breacher' ? '#ffb020' : 'var(--ice)'}`,
      )
    } else {
      magEl.style.setProperty('--pips', '1')
      magEl.firstElementChild!.setAttribute(
        'style',
        `width:100%;background:${arch.signature === 'katana' ? '#ff384c' : 'var(--ice)'}`,
      )
    }

    const dashMax = arch.id === 'reaper' ? 1.2 : 1.6
    el('rush').lastElementChild!.setAttribute(
      'style',
      `width:${100 - Math.max(0, g.cooldown / dashMax) * 100}%`,
    )
  }
}
