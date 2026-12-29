import { useStore } from './store'
import type { Settings } from './types'

export type ExtId =
  | 'deleted' | 'edits' | 'raw' | 'translate' | 'reveal' | 'seconds'
  | 'silent' | 'ctrlEnter' | 'doubleClick' | 'replace' | 'cleanLinks' | 'anonymous' | 'guard' | 'stamps'
  | 'typing' | 'hidden' | 'platforms' | 'counter' | 'css'
  | 'saved' | 'remind' | 'later' | 'snippets' | 'format' | 'preview' | 'gifs' | 'tabs' | 'journal' | 'export'

export interface Extension {
  id: ExtId
  name: string
  about: string
}

/** Deleted messages and the edit history are on, the rest is off until someone turns it on. Names and texts are translated where they are shown. */
export const EXTENSIONS: { title: string; list: Extension[] }[] = [
  {
    title: 'Messages',
    list: [
      { id: 'deleted', name: 'Keep deleted messages', about: 'A message deleted while CtrLbot is open stays on screen, in red. Kept in memory only: it is gone when you close the app.' },
      { id: 'edits', name: 'Edit history', about: 'Touch “edited” under a message to read what it said before. Kept in memory only.' },
      { id: 'reveal', name: 'Show spoilers', about: 'Hidden text and images are visible right away.' },
      { id: 'seconds', name: 'Precise time', about: 'Shows the seconds next to each message.' },
      { id: 'translate', name: 'Translate', about: 'Adds “Translate” to the menu of a message. The text opens in Google Translate, in a new tab.' },
      { id: 'raw', name: 'Message source', about: 'Adds “See the source” to the menu of a message: raw text and all the data Discord sends.' },
      { id: 'saved', name: 'Saved messages', about: 'Adds “Save the message” to the menu of a message. Find them again in the bell.' },
      { id: 'remind', name: 'Reminders', about: 'Adds “Remind me” to the menu of a message: it rings at the time you choose.' },
      { id: 'export', name: 'Save a conversation', about: 'Adds “Save the conversation” to the menu of a channel: a file with its last 1,000 messages.' }
    ]
  },
  {
    title: 'Writing',
    list: [
      { id: 'silent', name: 'Silent typing', about: 'Nobody sees “is typing…” when you write.' },
      { id: 'doubleClick', name: 'Double click', about: 'Double click a message to reply to it, or to edit it when it is yours.' },
      { id: 'ctrlEnter', name: 'Send with Ctrl + Enter', about: 'Enter starts a new line, Ctrl + Enter sends.' },
      { id: 'replace', name: 'Text replacements', about: 'Your shortcuts are replaced when you send: “brb” becomes “be right back”.' },
      { id: 'cleanLinks', name: 'Clean links', about: 'Removes the trackers from the links you send (utm, fbclid, igsh…).' },
      { id: 'anonymous', name: 'Anonymous files', about: 'Files are sent with a random name instead of the one on your device.' },
      { id: 'guard', name: 'Mention guard', about: 'Asks before sending a message that pings @everyone, @here or a role.' },
      { id: 'stamps', name: 'Dates for everyone', about: 'A button to insert a date that everyone reads in their own time zone.' },
      { id: 'later', name: 'Send later', about: 'Choose when your message leaves. CtrLbot must be open at that time.' },
      { id: 'snippets', name: 'Ready replies', about: 'Texts you send often, one touch away from the message box.' },
      { id: 'format', name: 'Formatting bar', about: 'Bold, italic, title, list, code or spoiler in one touch, without knowing the signs.' },
      { id: 'preview', name: 'Preview', about: 'Shows your message as others will see it, before you send it.' },
      { id: 'gifs', name: 'Favourite GIFs', about: 'Keep the GIFs you like and send them from the emoji button.' }
    ]
  },
  {
    title: 'Servers and members',
    list: [
      { id: 'typing', name: 'Who is typing, everywhere', about: 'Three dots next to the channels where someone is typing.' },
      { id: 'hidden', name: 'Hidden channels', about: 'Lists the channels the bot cannot open, with a padlock. Their messages stay private.' },
      { id: 'platforms', name: 'Devices', about: 'Shows in the member list who is on a phone, a computer or a browser.' },
      { id: 'counter', name: 'Member counter', about: 'The number of members and of people online, on top of the member list.' },
      { id: 'journal', name: 'Server log', about: 'Who joins, who leaves and who enters a voice channel, listed in the bell. Kept in memory only.' }
    ]
  },
  {
    title: 'Appearance',
    list: [
      { id: 'tabs', name: 'Channel tabs', about: 'The channels you open stay in tabs above the conversation, to go from one to the other.' },
      { id: 'css', name: 'Your own CSS', about: 'Change the look of the app with your own style sheet. It stays on this device.' }
    ]
  }
]

export const has = (s: Settings, id: ExtId): boolean => !!s.extensions[id]
export const useExt = (id: ExtId): boolean => useStore((s) => !!s.settings.extensions[id])

const TRACKERS = /^(utm_\w+|fbclid|gclid|dclid|msclkid|yclid|ttclid|twclid|igsh|igshid|mc_eid|mc_cid|ref_src|ref_url|_hsenc|_hsmi|mkt_tok|spm)$/i
const PER_SITE: [RegExp, RegExp][] = [
  [/(^|\.)(youtube\.com|youtu\.be|spotify\.com)$/, /^(si|feature|pp)$/],
  [/(^|\.)(twitter\.com|x\.com)$/, /^(s|t)$/],
  [/(^|\.)tiktok\.com$/, /^(_r|_t|is_from_webapp|sender_device|web_id)$/]
]

function clean(link: string): string {
  try {
    const url = new URL(link)
    const extra = PER_SITE.find(([site]) => site.test(url.hostname))?.[1]
    const bad = [...url.searchParams.keys()].filter((k) => TRACKERS.test(k) || extra?.test(k))
    if (!bad.length) return link
    for (const k of bad) url.searchParams.delete(k)
    return url.href
  } catch {
    return link
  }
}

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** What the extensions make of a text about to be sent. Code is left alone. */
export function outgoing(text: string, s: Settings): string {
  return text.split(/(```[\s\S]*?```|`[^`\n]*`)/).map((piece, i) => {
    if (i % 2) return piece
    let out = piece
    if (has(s, 'replace'))
      for (const [from, to] of s.replacements)
        if (from) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped(from)}(?![\\p{L}\\p{N}])`, 'giu'), () => to)
    if (has(s, 'cleanLinks')) out = out.replace(/https?:\/\/[^\s<>)]+/g, clean)
    return out
  }).join('')
}

/** The name a file is sent under. */
export function disguise(file: File, spoiler: boolean, s: Settings): File {
  let name = file.name
  if (has(s, 'anonymous')) name = Math.random().toString(36).slice(2, 12) + (/\.\w{1,8}$/.exec(name)?.[0] ?? '')
  if (spoiler) name = 'SPOILER_' + name
  return name === file.name ? file : new File([file], name, { type: file.type })
}

/** The person's style sheet, without what could call another site. */
export const safeCss = (css: string): string => css.replace(/@import[^;]*;?/gi, '').replace(/(?:url|image-set|src)\s*\([^)]*\)?/gi, 'none').replace(/\\/g, '')
