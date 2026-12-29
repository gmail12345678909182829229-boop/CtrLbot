import type { Settings } from './types'

/** One colour per CSS variable of styles.css, without the leading dashes. */
export type Colors = typeof BLACK

const BLACK = {
  // Surfaces, from the window behind everything to what floats above it.
  'bg-darker': '#000000',
  'bg-dark': '#0A0A0B',
  bg: '#0E0E10',
  'bg-input': '#1B1B1E',
  'bg-float': '#161618',
  hover: '#19191C',
  'hover-light': '#29292D',
  active: '#2A2A2F',
  divider: '#242428',
  shadow: 'rgba(0,0,0,0.6)',
  // Text, from the most to the least visible.
  text: '#F4F4F5',
  'text-muted': '#C9C9CE',
  'text-dim': '#9B9BA3',
  'text-faint': '#717179',
  link: '#7CB7FF',
  // Brand.
  accent: '#E4E4E7',
  'accent-hover': '#FFFFFF',
  'accent-text': '#0B0B0D',
  mention: '#1C1C20',
  'mention-bar': '#FFFFFF',
  /** Filter of the pictures of the login page. */
  art: 'grayscale(1)',
  // Meaning.
  online: '#3BB273',
  idle: '#F0B232',
  dnd: '#F0565A',
  danger: '#E5484D',
  'danger-hover': '#C93A3F'
}

export interface Theme {
  label: string
  light?: true
  /** Black, white and greys: the surfaces take no light from the accent. */
  mono?: true
  /** What shines behind the glass: from the top left, then from the bottom right. */
  lights?: [string, string]
  colors: Colors
}

/** In the order of the settings page. */
export const THEMES: Record<string, Theme> = {
  dark: { label: 'Black', mono: true, lights: ['#3A3A42', '#33333B'], colors: BLACK },
  discord: {
    label: 'Discord',
    lights: ['#4752C4', '#5865F2'],
    colors: {
      ...BLACK,
      'bg-darker': '#1E1F22', 'bg-dark': '#2B2D31', bg: '#313338', 'bg-input': '#383A40', 'bg-float': '#232428',
      hover: '#35373C', 'hover-light': '#43454B', active: '#404249', divider: '#3F4147', shadow: 'rgba(0,0,0,0.4)',
      text: '#F2F3F5', 'text-muted': '#DBDEE1', 'text-dim': '#A4A9B1', 'text-faint': '#80848E', link: '#00A8FC',
      accent: '#5865F2', 'accent-hover': '#4752C4', 'accent-text': '#FFFFFF', mention: '#444037', 'mention-bar': '#F0B232',
      online: '#23A55A', idle: '#F0B232', dnd: '#F23F43', danger: '#F23F43', 'danger-hover': '#DA373C'
    }
  },
  blue: {
    label: 'Blue',
    lights: ['#0B4DFF', '#19B7FF'],
    colors: {
      ...BLACK,
      'bg-dark': '#05080F', bg: '#080C14', 'bg-input': '#121B2C', 'bg-float': '#101827',
      hover: '#101A2C', 'hover-light': '#1A2842', active: '#182E57', divider: '#18243B',
      text: '#EFF3FA', 'text-muted': '#BCC6D8', 'text-dim': '#8D9AB3', 'text-faint': '#5F6D88', link: '#7FB0FF',
      accent: '#1F62F0', 'accent-hover': '#4A87FF', 'accent-text': '#FFFFFF', mention: '#0E1E3E', 'mention-bar': '#4A87FF', art: 'hue-rotate(-45deg)'
    }
  },
  ash: {
    label: 'Ash',
    mono: true,
    lights: ['#5A5A64', '#4E4E58'],
    colors: {
      ...BLACK,
      'bg-darker': '#0F0F11', 'bg-dark': '#17171A', bg: '#1C1C1F', 'bg-input': '#28282C', 'bg-float': '#252529',
      hover: '#252529', 'hover-light': '#35353A', active: '#38383E', divider: '#303035', mention: '#2A2A2E'
    }
  },
  light: {
    label: 'Light',
    light: true,
    mono: true,
    colors: {
      ...BLACK,
      'bg-darker': '#E7E7EA', 'bg-dark': '#F7F7F8', bg: '#FFFFFF', 'bg-input': '#EFEFF1', 'bg-float': '#FFFFFF',
      hover: '#EDEDF0', 'hover-light': '#E0E0E4', active: '#DADADF', divider: '#E1E1E5', shadow: 'rgba(0,0,0,0.18)',
      text: '#17171A', 'text-muted': '#414147', 'text-dim': '#5F5F67', 'text-faint': '#88888F', link: '#1D5FD6',
      accent: '#1D1D20', 'accent-hover': '#3A3A40', 'accent-text': '#FFFFFF', mention: '#F0F0F3', 'mention-bar': '#1D1D20',
      online: '#23864F', danger: '#C93A3F', 'danger-hover': '#A92E33'
    }
  }
}

/** Two colours each: the first tints the surfaces, the second is the accent. */
export const DUOS = new Map(
  `Mint Apple #83EDB6 #2FB37A
  Citrus Sherbet #FFD57E #F0883E
  Cotton Candy #CDB4FF #7D5BED
  Sea Foam #A7E8D6 #36B59A
  Dusk #C9A9FF #8A6CF0
  Sakura #FFC1E3 #E06FAE
  Clear Sky #BCDCFF #5B9BF0
  Sandstone #EFE3C0 #C2A35A
  Midnight Blurple #7A6BFF #3A2FB0
  Aurora #5B9BFF #B14DF0
  Mango Sunset #FF7E5F #FEB47B
  Bubblegum #FF6FB5 #A24DF0
  Forest #3FA45B #2F6E3F
  Crimson Moon #E0564F #B1342F
  Deep Indigo #5B5FD0 #3B3FB0
  Maple #D08A5A #A35A36
  Teal Dream #3FBEB8 #2F9E9A
  Neon Nights #E94560 #9B2C46
  Ocean #26D0CE #1A6FA8`.split('\n').map((line) => {
    const words = line.trim().split(' ')
    const accent = words.pop()!
    const tint = words.pop()!
    return [words.join(' '), { tint, accent }]
  })
)

/** How much of its colour each surface of a coloured theme takes, over black. */
const TINTED = { 'bg-darker': 0.07, 'bg-dark': 0.11, bg: 0.13, 'bg-input': 0.2, 'bg-float': 0.12, hover: 0.18, 'hover-light': 0.27, active: 0.29, divider: 0.22 } as const

const channels = (hex: string): number[] => [1, 3, 5].map((at) => Number(`0x${hex.slice(at, at + 2)}`))

/** `share` of `color` poured into `base`. */
function blend(base: string, color: string, share: number): string {
  const target = channels(color)
  const mixed = channels(base).map((from, i) => Math.round(from + (target[i] - from) * share))
  return `#${mixed.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

/** An accent, with its pressed shade and a text colour that stays readable on it. */
function branded(accent: string): Pick<Colors, 'accent' | 'accent-hover' | 'accent-text'> {
  return { accent, 'accent-hover': blend(accent, '#000000', 0.18), 'accent-text': light(accent) < 127.5 ? '#FFFFFF' : '#11131A' }
}

const light = (color: string): number => { const [r, g, b] = channels(color); return r * 0.299 + g * 0.587 + b * 0.114 }

/** The same colour, light enough to be seen on black. */
function lifted(color: string, least: number): string {
  for (let i = 0; i < 12 && light(color) < least; i++) color = blend(color, '#FFFFFF', 0.08)
  return color
}

function duo({ tint, accent }: { tint: string; accent: string }): Colors {
  const own = lifted(accent, 112)
  const colors = { ...BLACK, ...branded(own), 'mention-bar': own, link: lifted(tint, 165) }
  for (const [name, share] of Object.entries(TINTED)) colors[name as keyof typeof TINTED] = blend('#030304', blend(tint, accent, 0.6), share)
  return colors
}

type Choice = Pick<Settings, 'theme' | 'colorTheme' | 'accent'>

/** What the settings amount to. */
export function themeOf({ theme, colorTheme, accent }: Choice): Theme {
  const own = colorTheme.startsWith('custom:') ? { tint: colorTheme.slice(7), accent: colorTheme.slice(7) } : DUOS.get(colorTheme)
  if (own) return { label: colorTheme, lights: [own.tint, own.accent], colors: duo(own) }
  const system = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  const base = THEMES[theme === 'sync' ? system : theme] ?? THEMES.dark
  return accent ? { ...base, mono: undefined, lights: [accent, accent], colors: { ...base.colors, ...branded(accent) } } : base
}

/** Puts a theme on the page. styles.css reads the variables and the data attributes. */
export function paint({ colors, light, mono }: Theme): void {
  const { style, dataset } = document.documentElement
  for (const name in colors) style.setProperty(`--${name}`, colors[name as keyof Colors])
  dataset.appearance = light ? 'light' : 'dark'
  dataset.look = mono ? 'mono' : ''
  dataset.glass = 'on'
  // Phones colour the edges of the screen with it.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', colors['bg-darker'])
}

/** Background and letters of someone without a picture. The same name always gets the same colour. */
export function placeholder(name: string): { background: string; letters: string } {
  const wheel = ['#5865F2', '#3BA55D', '#FAA81A', '#ED4245', '#EB459E', '#9B59B6', '#1ABC9C', '#E67E22']
  const hash = [...name].reduce((sum, letter) => (Math.imul(sum, 31) + letter.charCodeAt(0)) | 0, 0)
  const words = name.match(/\S+/g) ?? ['?']
  const letters = words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)
  return { background: wheel[Math.abs(hash) % wheel.length], letters: letters.toUpperCase() }
}
