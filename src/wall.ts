import { PC_APP, tellPC } from './desktop'
import { loadWall, storeWall } from './storage'
import { themeOf } from './theme'
import type { Settings } from './types'
import logo from './wall/logo.webp'
import tall from './wall/tall.webp'
import wide from './wall/wide.webp'

/** What shows behind the whole app: our logo, a picture of the user, nothing, or the desktop of Windows. */

let current = ''
let shown: string | null = null
let floating = true
let now: Look | null = null
let edition = 0

type Look = Pick<Settings, 'wall' | 'wallAt' | 'wallShow' | 'fog' | 'blur' | 'theme' | 'colorTheme' | 'accent'>

const listeners = new Set<() => void>()
/** Called each time the backdrop changes. */
export const onBackdrop = (listen: () => void): void => void listeners.add(listen)

const read = new Map<string, Promise<ImageBitmap | null>>()
function pictureOf(url: string): Promise<ImageBitmap | null> {
  let picture = read.get(url)
  if (!picture) {
    // The one of the user changes, and is large: the last one is not kept.
    for (const old of read.keys()) if (old.startsWith('blob:')) read.delete(old)
    const image = new Image()
    image.src = url
    picture = image.decode().then(() => createImageBitmap(image)).catch(() => null)
    read.set(url, picture)
  }
  return picture
}

/** Where our logo stands: the middle and the side of its square, then how bright it is. Never behind a form, whose panes would cut it. */
type Spot = [x: number, y: number, side: number, light: number] | null
let spot: Spot = null
/** Nobody is logged in: there is nothing to read over the backdrop. */
let door = false

function findSpot(): Spot {
  const [W, H] = [innerWidth, innerHeight]
  const inside = (x: number, y: number, w: number, h: number, most: number, light: number): Spot => {
    const side = Math.min(w * 0.86, h * 0.72, most)
    return side < 190 ? null : [Math.round(x + w / 2), Math.round(y + h / 2), Math.round(side), light]
  }
  const page = document.querySelector('.page')
  if (page) {
    const text = page.querySelector('.page-inner')?.getBoundingClientRect()
    return text ? inside(text.right, 0, W - text.right, H, 520, 0.9) : null
  }
  const card = document.querySelector('.login-card')?.getBoundingClientRect()
  if (card) return !PC_APP?.glass && card.left > W * 0.4 ? inside(0, 0, card.left, H, 700, 1.25) : null
  const chat = document.querySelector('.chat')?.getBoundingClientRect()
  return chat ? inside(chat.x, chat.y, chat.width, chat.height, 560, 0.62) : null
}

/** To call when the panes have moved. */
export function moveLogo(): void {
  if (document.documentElement.dataset.wall !== 'logo') return
  const next = findSpot()
  const out = !!document.querySelector('.login-card')
  if (String(next) === String(spot) && out === door) return
  spot = next
  door = out
  repaint()
}

const repaint = (): void => {
  edition++
  void spread()
  listeners.forEach((listen) => listen())
}

type Rgb = [number, number, number]
const rgb = (hex: string): Rgb => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as Rgb

/** Everything that lies behind the panes, and how the glass covers it. */
export interface Scene {
  canvas: HTMLCanvasElement
  /** Points of the canvas for one of the page. */
  scale: number
  tint: Rgb
  /** Share of the tint, away from the rim. */
  fog: number
  blur: number
  /** How solid the glass is, at its rim and away from it: in the Windows app the desktop shows through. */
  solid: [number, number]
}

let scene: { key: string; made: Promise<Scene | null> } | null = null

/** The lights of the theme, then the picture. The same one for all the panes, so that they look cut in one block. */
export function backdrop(): Promise<Scene | null> {
  if (!now) return Promise.resolve(null)
  const [W, H, scale] = [innerWidth, innerHeight, Math.min(2, devicePixelRatio || 1)]
  const key = [edition, W, H, scale].join()
  if (scene?.key !== key) scene = { key, made: draw(now, W, H, scale) }
  return scene.made
}

async function draw(look: Look, W: number, H: number, scale: number): Promise<Scene | null> {
  const { wall, float } = document.documentElement.dataset
  const { colors, lights, light } = themeOf(look)
  const picture = wall === 'own' || wall === 'logo' ? await pictureOf(wall === 'own' ? current : H > W ? tall : wide) : null
  const mark = wall === 'logo' && spot ? await pictureOf(logo) : null
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * scale)
  canvas.height = Math.round(H * scale)
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  if (!pen) return null
  pen.scale(scale, scale)
  pen.fillStyle = colors['bg-darker']
  pen.fillRect(0, 0, W, H)
  const shine = (color: string, x: number, y: number, r: number, share: number): void => {
    const [a, b, c] = rgb(color)
    const glow = pen.createRadialGradient(x, y, 0, x, y, r)
    // Eased by hand: a straight gradient leaves a visible edge.
    for (let i = 0; i <= 8; i++) glow.addColorStop(i / 8, `rgb(${a} ${b} ${c} / ${share * (1 - i / 8) ** 2 * (1 + i / 4)})`)
    pen.fillStyle = glow
    pen.fillRect(0, 0, W, H)
  }
  const far = Math.max(W, H)
  if (lights) {
    shine(lights[0], W * 0.08, -H * 0.1, far * 0.7, light ? 0.5 : 0.75)
    shine(lights[1], W * 1.02, H * 1.05, far * 0.8, light ? 0.5 : 0.85)
    shine(lights[1], W * 0.42, H * 0.7, far * 0.35, 0.22)
  }
  if (picture) {
    const size = Math.max(W / picture.width, H / picture.height)
    const [w, h] = [picture.width * size, picture.height * size]
    const place = [(W - w) / 2, (H - h) / 2, w, h] as const
    pen.globalAlpha = look.wallShow / 100
    pen.imageSmoothingQuality = 'high'
    // The cloth of metal is drawn on black: only its light is kept, or its shadow on a light theme.
    if (wall === 'logo') pen.globalCompositeOperation = light ? 'difference' : 'screen'
    pen.drawImage(picture, ...place)
    pen.globalAlpha = 1
    pen.globalCompositeOperation = 'source-over'
  }
  if (mark && spot) {
    const [x, y, side, share] = spot
    pen.globalAlpha = light ? 0.3 : Math.min(1, (look.wallShow / 65) * share)
    pen.imageSmoothingQuality = 'high'
    pen.drawImage(mark, x - side / 2, y - side / 2, side, side)
    pen.globalAlpha = 1
  }
  const calm = window.matchMedia('(prefers-reduced-transparency: reduce)').matches
  const fog = (calm ? 94 : light ? Math.max(62, look.fog) : look.fog) / 100
  const solid: [number, number] = float !== 'on' || calm ? [1, 1] : wall === 'desk' ? [fog * 0.35, fog] : [0.5, 0.97]
  return { canvas, scale, tint: rgb(light ? colors['bg-dark'] : colors.bg), fog, blur: look.blur, solid }
}

const screen = document.createElement('canvas')
screen.className = 'scene'
screen.setAttribute('aria-hidden', 'true')

/** In a browser the scene also shows between the panes. */
async function spread(): Promise<void> {
  const { dataset } = document.documentElement
  if (dataset.float === 'on') return screen.remove()
  const mine = await backdrop()
  if (!mine || mine !== (await scene?.made)) return
  screen.width = mine.canvas.width
  screen.height = mine.canvas.height
  const pen = screen.getContext('2d')!
  pen.drawImage(mine.canvas, 0, 0)
  // Darker than the panes, which then have a clean edge.
  pen.fillStyle = dataset.appearance === 'light' ? 'rgb(0 0 0 / .07)' : `rgb(0 0 0 / ${door ? 0.18 : 0.72})`
  pen.fillRect(0, 0, screen.width, screen.height)
  if (!screen.isConnected) document.body.prepend(screen)
}

let rest = 0
addEventListener('resize', () => { clearTimeout(rest); rest = window.setTimeout(() => void spread(), 120) })

/** Puts the backdrop and the glass on the page. styles.css reads the variables. */
export async function paintWall(look: Look): Promise<void> {
  const { wall: chosen, wallAt, fog, blur } = look
  const { style, dataset } = document.documentElement
  const wall = chosen === 'desk' && !PC_APP?.glass ? 'logo' : chosen
  now = look
  dataset.wall = wall
  // In the Windows app the panes float over the desktop: the picture is then only inside them.
  const floats = !!PC_APP?.glass
  dataset.float = floats ? 'on' : ''
  if (PC_APP?.glass && floating !== floats) tellPC({ do: 'glass', on: (floating = floats) })
  style.setProperty('--fog', `${fog}%`)
  style.setProperty('--blur', `${blur}px`)
  const wanted = wall === 'own' ? `own${wallAt}` : ''
  if (wanted !== shown) {
    shown = wanted
    const picture = wanted ? await loadWall() : null
    if (shown !== wanted) return
    if (current) URL.revokeObjectURL(current)
    current = picture ? URL.createObjectURL(picture) : ''
    if (current) style.setProperty('--wall', `url("${current}")`)
    else style.removeProperty('--wall')
  }
  spot = wall === 'logo' ? findSpot() : null
  repaint()
}

/** Keeps a picture as the backdrop, on this device only. False when it is not a picture. */
export async function takeWall(file: File): Promise<boolean> {
  const picture = await createImageBitmap(file).catch(() => null)
  if (!picture) return false
  const share = Math.min(1, 2560 / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(picture.width * share)
  canvas.height = Math.round(picture.height * share)
  const pen = canvas.getContext('2d')!
  pen.imageSmoothingQuality = 'high'
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height)
  picture.close()
  // Safari has no WebP here and falls back to PNG by itself.
  const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.88))
  if (!small) return false
  await storeWall(small)
  return true
}
