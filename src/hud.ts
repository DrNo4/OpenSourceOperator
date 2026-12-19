import { V } from './art'
import { defaults, type Sandbox } from './sandbox'

export function el<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T
}
const meter = (id: string, n: number) => (el(id).style.width = Math.max(0, n) + '%')
function text(id: string, value: string | number) {
  const node = el(id)
  if (node.textContent !== String(value)) node.textContent = String(value)
}
const controls = [
  ['sensitivity', 'Mouse sensitivity', 0.2, 3, 0.05],
  ['fov', 'Field of view', 50, 100, 1],
  ['speed', 'Move speed', 2, 11, 0.1],
  ['gravity', 'Gravity', 8, 34, 0.5],
  ['jump', 'Jump speed', 4, 12, 0.1],
  ['dash', 'Dash distance', 3, 13, 0.5],
  ['recoil', 'Rifle recoil', 0, 2, 0.1],
  ['volume', 'Volume', 0, 1, 0.05],
] as const
const input = (id: string) => el<HTMLInputElement>(id)
const checks = ['hostile', 'respawn', 'god', 'hints'] as const
export class Hud {
  private ticks: HTMLDivElement[] = []
  private bucket = NaN
  private kit = -1
  private slots = document.querySelectorAll('.slot')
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
    el<HTMLSelectElement>('view').onchange = () => (s.third = !!el<HTMLSelectElement>('view').selectedIndex)
    el('quality').onchange = () => {
      s.quality = +input('quality').value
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
      this.prepare()
      resize()
    }
    this.prepare()
  }
  prepare() {
    const s = this.g.settings
    el<HTMLSelectElement>('view').selectedIndex = +s.third
    for (const [id] of controls) {
      input(id).value = String(s[id])
      text(id + 'Out', s[id])
    }
    for (const id of checks) input(id).checked = s[id]
    input('quality').value = String(s.quality)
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
      const p = b.model.root.position.clone().add(new V(0, 1.56, 0))
      const d = p.clone().sub(g.camera.position)
      const screen = p
        .clone()
        .add(new V(0, 0.59, 0))
        .project(g.camera)
      m.hidden =
        !b.hp ||
        screen.z > 1 ||
        screen.z < 0 ||
        Math.abs(screen.x) > 1 ||
        Math.abs(screen.y) > 1 ||
        g.ray(g.camera.position, d.clone().normalize(), d.length())?.collider !== b.collider
      if (m.hidden) continue
      m.style.left = (screen.x + 1) * 50 + '%'
      m.style.top = (1 - screen.y) * 50 + '%'
      const bar = m.firstElementChild as HTMLElement
      bar.style.width = b.hp === 100 ? '0' : b.hp + '%'
    }
  }
  update() {
    const g = this.g
    this.compass()
    this.markers()
    text('health', g.health)
    text('armor', Math.ceil(g.armor))
    meter('hp', g.health)
    meter('blue', g.armor * 2)
    text('kills', String(g.kills).padStart(2, '0'))
    el('damage').style.background =
      g.damage > 0 ? `radial-gradient(transparent 36%,rgba(235,21,7,${g.damage * 1.8}))` : 'none'
    el('hit').style.opacity = String(Math.max(0, g.hit * 10))
    el('hit').style.color = g.lethal ? '#ff462c' : 'white'
    el('reticle').hidden = g.aiming && g.camera.position.distanceTo(g.eye) < 0.73
    el('reticle').style.setProperty('--spread', `${g.kick * 7 + g.motion * 3}px`)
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
              : '',
    )
    el('help').hidden = !g.settings.hints
    if (this.kit !== g.kit) {
      this.kit = g.kit
      this.slots.forEach((s, i) => s.classList.toggle('chosen', i === g.kit))
      el('gunName').innerHTML = [
        'VX-07 <span>/</span> RIFLE',
        'ARC <span>/</span> MAGIC',
        'RIFT <span>/</span> BLADE',
      ][g.kit]
      el('ammo').innerHTML = [
        '<strong></strong><span>/</span><b>∞</b>',
        '<strong></strong><span>/</span><b>100</b>',
        '<strong>∞</strong>',
      ][g.kit]
    }
    if (g.kit !== 2) el('ammo').firstElementChild!.textContent = String(g.kit ? Math.floor(g.mana) : g.ammo)
    el('mag').firstElementChild!.setAttribute(
      'style',
      `width:${g.kit === 0 ? g.ammo / 0.3 : g.kit === 1 ? g.mana : 100}%;background:${g.kit ? 'var(--ice)' : 'var(--orange)'}`,
    )
    el('rush').lastElementChild!.setAttribute('style', `width:${100 - Math.max(0, g.cooldown) * 62.5}%`)
  }
}
