import { PC_APP, tellPC } from './desktop'
import { backdrop, moveLogo, onBackdrop } from './wall'

/** Liquid glass: the rim of each pane bends what is behind it, like a lens.
 *
 *  Panes that lie on the backdrop get a picture of it, bent and blurred once per size: scrolling then costs nothing.
 *  What floats over the conversation needs a live filter, which only Chromium can apply to a backdrop.
 *  Where neither works, styles.css alone gives blurred glass. */

/** The element, the part of it that is the glass, and the variable that receives the picture. */
const STILL: [string, string | null, string][] = [
  ...['.rail', '.sidebar', '.user-panel', '.chat', '.page', '.login-card'].map((pane): [string, string, string] => [pane, '::before', '--baked']),
  ['.page', '::after', '--baked-2'],
  ['.members', null, '--baked']
]
const LIVE: [string, string | null][] = [['.modal', '::before'], ['.menu', null], ['.popover', null], ['.suggest', null]]
const PANES = '.rail, .sidebar, .user-panel, .chat, .page, .login-card, .members'
const FLOATS = LIVE.map(([pane]) => pane).join()

const RIM = 24
const PULL = 42
/** Share of the tint left at the very edge. */
const CLEAR = 0.76
const chromium = /Chrome\//.test(navigator.userAgent)
const phone = window.matchMedia('(max-width: 820px)')

/* Panes on the backdrop */

const baked = new Map<Element, Map<string, { key: string; url: string }>>()
let edition = 0

/** The glass over that rectangle of the backdrop. Its rim gathers what lies just outside, like the edge of a lens: nothing is mirrored. */
async function bake(x: number, y: number, w: number, h: number, r: number): Promise<string | null> {
  const scene = await backdrop()
  if (!scene) return null
  const { scale: k, tint, fog, blur, solid } = scene
  ;[x, y, w, h] = [x, y, w, h].map((v) => Math.round(v * k))
  const rim = RIM * k
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  if (blur) pen.filter = `blur(${blur * k}px)`
  pen.drawImage(scene.canvas, -x, -y)
  pen.filter = 'none'
  // What the rim reaches for, as far as the backdrop goes.
  const reach = Math.ceil(PULL * k) + 2
  const [x0, y0] = [Math.max(-reach, -x), Math.max(-reach, -y)]
  const [W, H] = [Math.min(w + reach, scene.canvas.width - x) - x0, Math.min(h + reach, scene.canvas.height - y) - y0]
  if (W < 3 || H < 3) return null
  const around = document.createElement('canvas')
  around.width = W
  around.height = H
  const wider = around.getContext('2d', { willReadFrequently: true })!
  if (blur) wider.filter = `blur(${blur * k}px)`
  wider.drawImage(scene.canvas, -x - x0, -y - y0)
  const from = wider.getImageData(0, 0, W, H).data
  pen.fillStyle = `rgb(${tint.join(' ')} / ${fog})`
  pen.fillRect(0, 0, w, h)
  if (solid[1] < 1) {
    pen.globalCompositeOperation = 'destination-in'
    pen.fillStyle = `rgb(0 0 0 / ${solid[1]})`
    pen.fillRect(0, 0, w, h)
  }
  const image = pen.getImageData(0, 0, w, h)
  const to = image.data
  const radius = Math.min(r * k, w / 2, h / 2)
  const [hx, hy] = [w / 2 - radius, h / 2 - radius]
  // Thick glass: clear and bent at its rim, deeper and calm where the text is.
  const bend = (px: number, py: number): void => {
    const [cx, cy] = [px + 0.5 - w / 2, py + 0.5 - h / 2]
    const [qx, qy] = [Math.abs(cx) - hx, Math.abs(cy) - hy]
    const corner = qx > 0 && qy > 0
    const depth = radius - (corner ? Math.hypot(qx, qy) : Math.max(qx, qy))
    if (depth >= rim || depth < -1.5) return
    const length = corner ? Math.hypot(qx, qy) || 1 : 1
    const [nx, ny] = corner ? [qx / length, qy / length] : qx > qy ? [1, 0] : [0, 1]
    const inside = Math.max(depth, 0) / rim
    const push = PULL * k * (1 - inside) ** 2
    const sx = Math.min(W - 2, Math.max(0, px - x0 + nx * Math.sign(cx) * push))
    const sy = Math.min(H - 2, Math.max(0, py - y0 + ny * Math.sign(cy) * push))
    const [ix, iy] = [Math.floor(sx), Math.floor(sy)]
    const [fx, fy] = [sx - ix, sy - iy]
    const a = (iy * W + ix) * 4
    const b = a + W * 4
    const out = (py * w + px) * 4
    const deep = inside * inside * (3 - 2 * inside)
    const cover = fog * (CLEAR + (1 - CLEAR) * deep)
    for (let c = 0; c < 3; c++) {
      const seen = (from[a + c] * (1 - fx) + from[a + 4 + c] * fx) * (1 - fy) + (from[b + c] * (1 - fx) + from[b + 4 + c] * fx) * fy
      to[out + c] = seen + (tint[c] - seen) * cover
    }
    to[out + 3] = 255 * (solid[0] + (solid[1] - solid[0]) * deep)
  }
  const band = Math.ceil(Math.max(rim, radius))
  for (let py = 0; py < h; py++) {
    const whole = py < band || py >= h - band
    for (let px = 0; px < w; px++) {
      if (!whole && px === band && w > band * 2) px = w - band
      bend(px, py)
    }
  }
  pen.putImageData(image, 0, 0)
  const file = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.94))
  return file && URL.createObjectURL(file)
}

function clear(pane: HTMLElement): void {
  baked.get(pane)?.forEach(({ url }, name) => { URL.revokeObjectURL(url); pane.style.removeProperty(name) })
  baked.set(pane, new Map())
  delete pane.dataset.baked
}

async function settle(pane: HTMLElement): Promise<void> {
  // On small screens the servers and the members slide over the conversation: what is behind them is not the backdrop.
  if ((phone.matches && pane.closest('.nav')) || getComputedStyle(pane).position === 'fixed') return clear(pane)
  const mine = baked.get(pane) ?? new Map<string, { key: string; url: string }>()
  baked.set(pane, mine)
  for (const [selector, part, name] of STILL) {
    if (!pane.matches(selector)) continue
    const look = getComputedStyle(pane, part)
    const box = pane.getBoundingClientRect()
    const [w, h, left, top] = part ? [look.width, look.height, look.left, look.top].map((v) => Math.round(parseFloat(v))) : [box.width, box.height, 0, 0].map(Math.round)
    if (!(w > 20 && h > 20)) continue
    const key = [edition, innerWidth, innerHeight, Math.round(box.x) + left, Math.round(box.y) + top, w, h].join()
    if (mine.get(name)?.key === key) continue
    const old = mine.get(name)
    mine.set(name, { key, url: old?.url ?? '' })
    const url = await bake(Math.round(box.x) + left, Math.round(box.y) + top, w, h, parseFloat(look.borderTopLeftRadius) || 0)
    if (mine.get(name)?.key !== key || !pane.isConnected) { if (url) URL.revokeObjectURL(url); continue }
    if (!url) { clear(pane); return }
    pane.style.setProperty(name, `url("${url}")`)
    pane.dataset.baked = ''
    mine.set(name, { key, url })
    if (old?.url) setTimeout(() => URL.revokeObjectURL(old.url), 500)
  }
}

/* The Windows app: the desktop is blurred behind each pane, and shows as it is between them */

const FLOATING: [string, string | null][] = [...STILL.map(([pane, part]): [string, string | null] => [pane, part]), ...LIVE, ['.drop', null], ['.login > footer', null], ['.toast', null], ['.rail-tip', null]]
let sent = ''

function tellPanes(): void {
  if (!PC_APP?.glass) return
  const [list, scale] = [[] as number[][], devicePixelRatio]
  let cut = ''
  for (const [selector, part] of FLOATING) {
    for (const pane of document.querySelectorAll(selector)) {
      const box = pane.getBoundingClientRect()
      const look = getComputedStyle(pane, part)
      const [x, y, w, h] = part ? [box.x + parseFloat(look.left), box.y + parseFloat(look.top), parseFloat(look.width), parseFloat(look.height)] : [box.x, box.y, box.width, box.height]
      if (!(w > 4 && h > 4)) continue
      const r = Math.min(parseFloat(look.borderTopLeftRadius) || 0, w / 2, h / 2)
      list.push([x, y, w, h, r].map((v) => Math.round(v * scale * 10) / 10))
      if (!LIVE.some(([over]) => over === selector)) cut += `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}z`
    }
  }
  const { style } = document.documentElement
  const about = { do: 'panes' as const, list, blur: parseFloat(style.getPropertyValue('--blur')) || 0, scale }
  const now = JSON.stringify([about, cut])
  if (now === sent) return
  sent = now
  tellPC(about)
  // What darkens the app behind a dialog must not darken the desktop.
  style.setProperty('--cut', `path("${cut}")`)
}

/* What floats over the rest */

const SVG = 'http://www.w3.org/2000/svg'
const svg = document.createElementNS(SVG, 'svg')
const lenses = new Map<Element, SVGFilterElement>()
let count = 0

/** Which way and how far each point is pushed: red for across, blue for down, mid grey for not at all. */
function map(w: number, h: number, r: number): string {
  const picture = `<svg xmlns="${SVG}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>`
    + '<linearGradient id="x"><stop stop-color="#f00"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="y" x2="0" y2="1"><stop stop-color="#00f"/><stop offset="1" stop-color="#000"/></linearGradient>'
    + `<filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${RIM / 3}"/></filter></defs>`
    + `<rect width="${w}" height="${h}"/><rect width="${w}" height="${h}" fill="url(#x)"/><rect width="${w}" height="${h}" fill="url(#y)" style="mix-blend-mode:screen"/>`
    + [[RIM / 2, ' filter="url(#b)"'], [RIM, '']].map(([at, more]) => `<rect x="${at}" y="${at}" width="${Math.max(1, w - 2 * +at)}" height="${Math.max(1, h - 2 * +at)}" rx="${r}" fill="#800080"${more}/>`).join('') + '</svg>'
  return 'data:image/svg+xml,' + encodeURIComponent(picture)
}

const node = (name: string, about: Record<string, string | number>): SVGElement => {
  const e = document.createElementNS(SVG, name)
  for (const [key, value] of Object.entries(about)) e.setAttribute(key, String(value))
  return e
}

function lens(pane: HTMLElement): void {
  const part = LIVE.find(([selector]) => pane.matches(selector))![1]
  const [w, h] = [pane.offsetWidth, pane.offsetHeight]
  if (w < 30 || h < 30) return
  const id = `lens-${++count}`
  const filter = node('filter', { id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' }) as SVGFilterElement
  filter.append(
    node('feImage', { href: map(w, h, parseFloat(getComputedStyle(pane, part).borderTopLeftRadius) || 0), x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'map' }),
    node('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: 90, xChannelSelector: 'R', yChannelSelector: 'B' })
  )
  svg.append(filter)
  pane.style.setProperty('--lens', `url(#${id})`)
  lenses.get(pane)?.remove()
  lenses.set(pane, filter)
}

export function startGlass(): void {
  let moving = 0
  const move = (): void => { moving ||= requestAnimationFrame(() => { moving = 0; moveLogo() }) }
  new MutationObserver(move).observe(document.body, { childList: true, subtree: true })
  addEventListener('resize', move)
  if (PC_APP?.glass) {
    let asked = 0
    const soon = (): void => { asked ||= requestAnimationFrame(() => { asked = 0; tellPanes() }) }
    const sizes = new ResizeObserver(soon)
    new MutationObserver(() => { document.querySelectorAll(PANES + ',' + FLOATS).forEach((pane) => sizes.observe(pane)); soon() }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] })
    for (const event of ['resize', 'animationend', 'transitionend']) addEventListener(event, soon)
    onBackdrop(soon)
  }
  // Safari cannot blur what a page draws: it keeps the glass of styles.css.
  if (!chromium) return
  svg.setAttribute('aria-hidden', 'true')
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'
  document.body.append(svg)
  // Sizes change at every frame while a window is dragged: panes are only cut again once they rest.
  let rest = 0
  const later = (ms = 90): void => {
    clearTimeout(rest)
    rest = window.setTimeout(() => { for (const pane of baked.keys()) void settle(pane as HTMLElement) }, ms)
  }
  const panes = new ResizeObserver(() => later())
  const floats = new ResizeObserver((list) => { if (!phone.matches) for (const { target } of list) lens(target as HTMLElement) })
  let asked = 0
  const look = (): void => {
    asked = 0
    for (const pane of baked.keys()) if (!pane.isConnected) { clear(pane as HTMLElement); baked.delete(pane); panes.unobserve(pane) }
    for (const [pane, filter] of lenses) if (!pane.isConnected) { filter.remove(); lenses.delete(pane); floats.unobserve(pane) }
    for (const pane of document.querySelectorAll<HTMLElement>(PANES)) if (!baked.has(pane)) { baked.set(pane, new Map()); panes.observe(pane); void settle(pane) }
    for (const pane of document.querySelectorAll(FLOATS)) floats.observe(pane)
  }
  new MutationObserver(() => { asked ||= requestAnimationFrame(look) }).observe(document.body, { childList: true, subtree: true })
  addEventListener('resize', () => later())
  onBackdrop(() => { edition++; later(30) })
  look()
}
