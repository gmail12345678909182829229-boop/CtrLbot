import type { AgendaItem, CallRoom, SavedBot, DMInfo, EmbedDraft, Settings } from './types'

const SETTINGS_KEY = 'botcord:settings'
const VAULT_KEY = 'botcord:vault'
const DM_KEY = 'botcord:dms:'
const READ_KEY = 'botcord:read:'

const DEFAULTS: Settings = {
  language: 'auto',
  theme: 'dark',
  colorTheme: '',
  accent: '',
  wall: 'logo',
  glass: 2,
  wallAt: 0,
  wallShow: 65,
  fog: 72,
  blur: 0,
  compactMessages: false,
  spellcheck: true,
  historyLimit: 50,
  notificationMode: 'pings',
  sound: true,
  countAll: true,
  mutedChannels: [],
  mutedUntil: {},
  levels: {},
  inApp: true,
  cardPlace: 'top',
  cardSeconds: 5,
  hideText: false,
  tone: 'chime',
  volume: 100,
  sync: false,
  quietDnd: false,
  pingEveryone: false,
  keywords: [],
  ignored: {},
  pinnedDMs: [],
  notes: {},
  emojiUse: {},
  extensions: {},
  replacements: [],
  css: '',
  snippets: [],
  saved: [],
  gifs: [],
  recent: [],
  serverOrder: [],
  showMembers: true,
  lastGuildId: '',
  lastChannels: {},
  presenceStatus: 'online',
  presenceType: 0,
  presenceText: '',
  streamTitle: '',
  streamUrl: '',
  voiceInput: '',
  voiceOutput: '',
  voiceVolume: 100,
  noise: true,
  echo: true,
  pushToTalk: false,
  talkKey: 'F8',
  volumes: {}
}

function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') as T
  } catch {
    return fallback
  }
}

export function loadSettings(): Settings {
  const kept = read<Partial<Settings>>(SETTINGS_KEY, {})
  // Before 2.5 the app chose these by itself: they were not a choice of the user.
  if (kept.wallShow === 22) delete kept.wallShow
  if (!kept.glass && kept.wall === 'desk') delete kept.wall
  const s = { ...DEFAULTS, ...kept }
  // On unless someone turned them off.
  return { ...s, extensions: { deleted: true, edits: true, ...s.extensions } }
}
export const hasSettings = (): boolean => localStorage.getItem(SETTINGS_KEY) !== null
export const saveSettings = (s: Settings): void => localStorage.setItem(SETTINGS_KEY, JSON.stringify(s))
export const loadDMs = (botId: string): DMInfo[] => read<DMInfo[]>(DM_KEY + botId, [])
export const saveDMs = (botId: string, list: DMInfo[]): void =>
  localStorage.setItem(DM_KEY + botId, JSON.stringify(list.slice(0, 50)))

/** The last message read in each channel, by channel ID. */
export const loadRead = (botId: string): Record<string, string> => read(READ_KEY + botId, {})
/** Another tab may have read further: the furthest wins. A copy goes to IndexedDB, which writes to the disk at once:
 *  browsers keep localStorage in memory for a few seconds, and lose it when the app is closed abruptly. */
export function saveRead(botId: string, list: Record<string, string>): void {
  further(list, loadRead(botId))
  localStorage.setItem(READ_KEY + botId, JSON.stringify(list))
  void keepCopy(READ_KEY + botId, list)
}
export const isReadKey = (key: string | null, botId: string): boolean => key === READ_KEY + botId

/** Moves each channel of the first list forward to where the second one is. */
export function further(list: Record<string, string>, other: Record<string, string>): void {
  for (const [id, last] of Object.entries(other)) if (!list[id] || BigInt(last) > BigInt(list[id])) list[id] = last
}

const copies = new Map<string, unknown>()
let copying = false
async function keepCopy(key: string, value: unknown): Promise<void> {
  copies.set(key, value)
  if (copying) return
  copying = true
  try {
    const db = await keys()
    while (copies.size) {
      const batch = [...copies]
      copies.clear()
      await new Promise<void>((done, fail) => {
        const tx = db.transaction('keys', 'readwrite', { durability: 'strict' })
        for (const [k, v] of batch) tx.objectStore('keys').put(v, k)
        tx.oncomplete = () => done()
        tx.onabort = tx.onerror = () => fail(tx.error)
      })
    }
  } catch {
    // Private windows may refuse: localStorage is enough there.
  }
  copying = false
}

/** What the disk has, for when localStorage is behind. */
export async function readCopy(botId: string): Promise<Record<string, string>> {
  try {
    const db = await keys()
    return await new Promise((done, fail) => {
      const ask = db.transaction('keys').objectStore('keys').get(READ_KEY + botId)
      ask.onsuccess = () => done(ask.result ?? {})
      ask.onerror = () => fail(ask.error)
    })
  } catch {
    return {}
  }
}

/** Messages put back as unread by hand: the first one, by channel ID. */
const HELD_KEY = 'botcord:held:'
export const loadHeld = (botId: string): Record<string, string> => read(HELD_KEY + botId, {})
export const saveHeld = (botId: string, list: Record<string, string>): void => localStorage.setItem(HELD_KEY + botId, JSON.stringify(list))

/** Notifications taken off the list by hand: they do not come back. */
const GONE_KEY = 'botcord:gone:'
export const loadGone = (botId: string): string[] => read(GONE_KEY + botId, [])
export const saveGone = (botId: string, list: string[]): void => localStorage.setItem(GONE_KEY + botId, JSON.stringify(list))

export const AGENDA_KEY = 'botcord:agenda'
export const loadAgenda = (): AgendaItem[] => read(AGENDA_KEY, [])
export const saveAgenda = (list: AgendaItem[]): void => localStorage.setItem(AGENDA_KEY, JSON.stringify(list))

/** Voice channels made for a call, until they are deleted. */
const ROOMS_KEY = 'botcord:calls'
export const loadCallRooms = (): CallRoom[] => read(ROOMS_KEY, [])
export const saveCallRooms = (list: CallRoom[]): void => localStorage.setItem(ROOMS_KEY, JSON.stringify(list))

/** The last call in numbers, to understand a silence afterwards. */
const REPORT_KEY = 'botcord:voice-report'
export const loadVoiceReport = (): string => localStorage.getItem(REPORT_KEY) ?? ''
export const saveVoiceReport = (text: string): void => { try { localStorage.setItem(REPORT_KEY, text) } catch { /* Full: only the report is lost. */ } }

const DRAFTS_KEY = 'botcord:drafts'
const CONTAINER_KEY = 'botcord:container'
const COLLAPSED_KEY = 'botcord:collapsed'
const PLACE_KEY = 'botcord:place'

export const loadDrafts = (): [string, string][] => read(DRAFTS_KEY, [])
export const saveDrafts = (list: [string, string][]): void => localStorage.setItem(DRAFTS_KEY, JSON.stringify(list.slice(-50)))
export const loadDraft = (empty: EmbedDraft): EmbedDraft => ({ ...empty, ...read<Partial<EmbedDraft>>(CONTAINER_KEY, {}) })
export const saveDraft = (d: EmbedDraft): void => localStorage.setItem(CONTAINER_KEY, JSON.stringify(d))

/** Closed categories. */
export const loadCollapsed = (): Record<string, boolean> => read(COLLAPSED_KEY, {})
export const saveCollapsed = (list: Record<string, boolean>): void => localStorage.setItem(COLLAPSED_KEY, JSON.stringify(list))

/** What was open just before an update. */
export interface Place {
  botId: string
  guildId: string | null
  channelId: string | null
  drawer: boolean
}
export const savePlace = (p: Place, restart = false): void => leave(PLACE_KEY, JSON.stringify(p), restart)

/** Leaves something for the next opening. A reload keeps the tab; a restart of the PC app does not, so it goes to
 *  localStorage, good for five minutes. */
function leave(key: string, value: string, restart: boolean): void {
  if (restart) localStorage.setItem(key, `${Date.now()} ${value}`)
  else sessionStorage.setItem(key, value)
}
function pick(key: string): string | null {
  const near = sessionStorage.getItem(key)
  const far = localStorage.getItem(key)
  sessionStorage.removeItem(key)
  localStorage.removeItem(key)
  if (near || !far) return near
  const at = far.indexOf(' ')
  return Date.now() - Number(far.slice(0, at)) < 5 * 60_000 ? far.slice(at + 1) : null
}

export function takePlace(): Place | null {
  const raw = pick(PLACE_KEY)
  return raw ? (JSON.parse(raw) as Place) : null
}

/** Asks the browser not to clear the app's data when space runs low. */
export const keepData = (): void => void navigator.storage?.persist?.().catch(() => {})

// ---- token vault -----------------------------------------------------------
// Tokens are sealed with an AES key the browser refuses to export, so a copy of
// localStorage alone is useless. It does not protect against code running on
// this page, which is what the Content-Security-Policy is for.

interface Vault {
  accounts: SavedBot[]
  autoLoginId: string
}

export interface Session {
  token: string
  keep: boolean
}

const EMPTY: Vault = { accounts: [], autoLoginId: '' }

export const canStoreTokens = (): boolean => window.isSecureContext && !!crypto.subtle && !!window.indexedDB

let opened: Promise<IDBDatabase> | undefined
function keys(): Promise<IDBDatabase> {
  return (opened ??= new Promise((resolve, reject) => {
    const open = indexedDB.open('botcord', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('keys')
    open.onerror = () => { opened = undefined; reject(open.error) }
    open.onsuccess = () => {
      const db = open.result
      // Lets another tab, or "Erase local data", delete it.
      db.onversionchange = () => { opened = undefined; db.close() }
      db.onclose = () => { opened = undefined }
      resolve(db)
    }
  }))
}

async function vaultKey(): Promise<CryptoKey> {
  const db = await keys()
  return new Promise((resolve, reject) => {
    const existing = db.transaction('keys').objectStore('keys').get('vault')
    existing.onerror = () => reject(existing.error)
    existing.onsuccess = async () => {
      if (existing.result) return resolve(existing.result)
      const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
      const tx = db.transaction('keys', 'readwrite')
      tx.objectStore('keys').put(key, 'vault')
      tx.oncomplete = () => resolve(key)
      tx.onerror = () => reject(tx.error)
    }
  })
}

const toB64 = (b: Uint8Array): string => btoa(String.fromCharCode(...b))
const fromB64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function open<T>(sealed: string | null, fallback: T): Promise<T> {
  if (!sealed || !canStoreTokens()) return fallback
  try {
    const [iv, data] = sealed.split('.').map(fromB64)
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await vaultKey(), data)
    return JSON.parse(new TextDecoder().decode(plain))
  } catch {
    return fallback
  }
}

async function seal(value: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const plain = new TextEncoder().encode(JSON.stringify(value))
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await vaultKey(), plain)
  return toB64(iv) + '.' + toB64(new Uint8Array(sealed))
}

export const loadVault = (): Promise<Vault> => open(localStorage.getItem(VAULT_KEY), EMPTY)

const HANDOFF = 'botcord:handoff'

/** Carries the session over a reload. Sealed like the vault, read once. */
export async function handOff(session: Session | null, restart = false): Promise<void> {
  if (session && canStoreTokens()) leave(HANDOFF, await seal(session), restart)
}

export async function takeHandOff(): Promise<Session | null> {
  const sealed = pick(HANDOFF)
  return open<Session | null>(sealed, null)
}

export async function saveVault(v: Vault): Promise<void> {
  if (!v.accounts.length) {
    localStorage.removeItem(VAULT_KEY)
    return
  }
  if (!canStoreTokens()) return
  localStorage.setItem(VAULT_KEY, await seal(v))
}

/** The picture behind the app. It never leaves this device. */
export async function storeWall(picture: Blob): Promise<void> {
  const db = await keys()
  return new Promise((done, fail) => {
    const tx = db.transaction('keys', 'readwrite')
    tx.objectStore('keys').put(picture, 'wall')
    tx.oncomplete = () => done()
    tx.onabort = tx.onerror = () => fail(tx.error)
  })
}
export async function loadWall(): Promise<Blob | null> {
  try {
    const db = await keys()
    return await new Promise((done, fail) => {
      const ask = db.transaction('keys').objectStore('keys').get('wall')
      ask.onsuccess = () => done(ask.result ?? null)
      ask.onerror = () => fail(ask.error)
    })
  } catch {
    return null
  }
}

export function eraseEverything(): void {
  for (const key of Object.keys(localStorage)) if (key.startsWith('botcord:')) localStorage.removeItem(key)
  sessionStorage.clear()
  indexedDB.deleteDatabase('botcord')
}
