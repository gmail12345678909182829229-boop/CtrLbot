import type { ChannelKind, NewChannelKind } from './types'

type Kind = ChannelKind | NewChannelKind

const plainText = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

// The first match wins, so the more precise words come first.
const EMOJI: [RegExp, string][] = [
  [/regle|rules|charte/, '📜'],
  [/giveaway|cadeau|concours/, '🎉'],
  [/bienvenue|welcome|arrivee/, '👋'],
  [/depart|goodbye/, '🚪'],
  [/ticket/, '🎫'],
  [/annonce|announce|news/, '📢'],
  [/nouveau|update|mise-a-jour|changelog|version/, '🚀'],
  [/signalement|report/, '🚨'],
  [/equipe|team-chat|staff|modo|admin/, '🔒'],
  [/cherche|find-a/, '🔎'],
  [/bug/, '🐛'],
  [/idee|idea|suggestion/, '💡'],
  [/entraide|aide|help|support|question/, '🆘'],
  [/creation|showcase|fan-?art|(^|-)arts?($|-)/, '🎨'],
  [/clip|video|live|stream/, '🎬'],
  [/meme/, '😂'],
  [/(^|-)dev|code|projet|project/, '💻'],
  [/photo|image|media/, '📸'],
  [/musique|music/, '🎵'],
  [/commande|command|bot/, '🤖'],
  [/lien|link|site/, '🔗'],
  [/role/, '🎭'],
  [/partenaria|partner/, '🤝'],
  [/log|journal/, '📋'],
  [/boost/, '💎'],
  [/jeu|game|gaming|squad|duo/, '🎮'],
  [/afk/, '💤'],
  [/general|chat|discussion|blabla/, '💬']
]

export function emojiFor(name: string, kind: Kind | 'category'): string {
  const key = plainText(name).replace(/\s+/g, '-')
  if (kind === 'voice' || kind === 'stage') return /afk/.test(key) ? '💤' : /duo|squad|jeu|game|gaming/.test(key) ? '🎮' : /musi/.test(key) ? '🎵' : '🔊'
  return EMOJI.find(([test]) => test.test(key))?.[1] ?? (kind === 'forum' ? '🧵' : '💬')
}

export const SEPARATORS = ['・', '│', '┃', '»']

/** The name without the emoji and symbols put in front of it or around it. */
export function bareName(name: string): string {
  const bare = name.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[^\p{L}\p{N}!?)]+$/u, '')
  return bare || name
}

export function decorate(name: string, kind: Kind | 'category', emoji = '', separator = '・'): string {
  const bare = bareName(name)
  if (kind === 'category') return `✦ ${separator} ${bare.toUpperCase()}`
  return (emoji || emojiFor(bare, kind)) + separator + bare
}
