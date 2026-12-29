import { create } from 'zustand'
import type { Release } from './changelog'
import { textOf } from './containers'
import { exorcise, bury, forget, haunt, noteEdit, witness } from './ghosts'
import { plain } from './format'
import { heardRead, shareRead, startSync, stopSync } from './sync'
import { setLanguage, t } from './i18n'
import { Bot, explain, type MissingIntents } from './discord/bot'
import type { GatewayState } from './discord/gateway'
import { emptyModules, loadModules, Modules, saveModules } from './modules'
import { clearSystem, ping, registerWorker, systemNotification } from './notify'
import { concerns, isMuted, silenced, wants } from './rules'
import { keepData, loadCollapsed, loadDMs, further, hasSettings, isReadKey, loadGone, loadHeld, loadRead, readCopy, saveGone, saveHeld, saveVoiceReport, saveCollapsed, takePlace, loadSettings, loadVault, saveDMs, saveRead, saveSettings, saveVault, takeHandOff, type Session } from './storage'
import type { CallRoom, GroupTalk,
  AgendaItem,
  JournalLine,
  ActionResult,
  CardData,
  SavedBot,
  BotUser,
  ChannelView,
  Dialog,
  DMInfo,
  DMStatus,
  EmojiInfo,
  GuildDetail,
  GuildInfo,
  GuildModules,
  OnlineMember,
  MessageData,
  NotificationMode,
  Notice,
  ProfileData,
  Settings,
  SideMenu,
  VoiceState
} from './types'
import { Voice } from './voice'
import { announceVersion, watchUpdates } from './updates'

export type ToastKind = 'info' | 'error' | 'success'
export type Overlay = 'settings' | 'server' | 'embed' | 'switcher' | 'editProfile' | 'selfProfile' | 'pins' | 'inbox' | null

export interface ConfirmRequest {
  title: string
  body: string
  action: string
  /** Nothing is lost, so the button is not red. */
  safe?: boolean
  resolve: (ok: boolean) => void
}

type Place = { x: number; y: number; id: string }
/** Numbers by channel ID. */
type Tally = Record<string, number>

/** The bot that is connected, and what Discord sends it. */
interface Live {
  user: BotUser | null
  missing: MissingIntents
  session: Session | null
  connection: GatewayState
  latency: number | null
  guilds: GuildInfo[]
  dms: DMInfo[]
  emojis: EmojiInfo[]
  members: OnlineMember[]
  /** Status of the people in direct messages, by user ID. */
  statuses: Record<string, DMStatus>
  modules: Record<string, GuildModules>
  unread: Tally
  pings: Tally
  /** Last sign that the other person had the conversation open. */
  seen: Tally
  /** Until when someone is typing, by channel ID. */
  typers: Tally
  /** Notifications received since the app was opened, latest first. */
  inbox: Notice[]
  cards: CardData[]
  /** Planned messages and reminders, and who came and went since the app was opened. */
  agenda: AgendaItem[]
  journal: JournalLine[]
  /** The call the bot is in, and who is talking there. */
  voice: VoiceState | null
  /** The call opened from private messages, while the bot is in it. */
  callRoom: CallRoom | null
  groups: Record<string, GroupTalk>
  talking: string[]
}

/** The open conversation. */
interface Conversation {
  channel: ChannelView | null
  messages: MessageData[]
  hasMore: boolean
  loading: boolean
  loadingOlder: boolean
  typing: string | null
  replyTo: MessageData | null
  editingId: string | null
  jumpId: string | null
  mentionInsert: { id: string; at: number } | null
  /** Messages ticked to be copied or deleted together. */
  selected: string[] | null
}

/** What is on the screen, apart from the conversation. */
interface Screen {
  ready: boolean
  view: 'login' | 'app'
  connecting: boolean
  loginError: string
  accounts: SavedBot[]
  settings: Settings
  activeGuildId: string | null
  collapsed: Record<string, boolean>
  overlay: Overlay
  drawer: 'nav' | 'members' | null
  serverDetail: GuildDetail | null
  channelSettingsId: string | null
  profile: ProfileData | 'loading' | null
  lightbox: string | null
  dialog: Dialog | null
  confirm: ConfirmRequest | null
  messageMenu: (Place & { react: boolean }) | null
  channelMenu: (Place & { name: string }) | null
  sideMenu: SideMenu | null
  toasts: { id: number; text: string; kind: ToastKind }[]
  /** The version waiting to be installed. */
  update: Release | null
}

interface Actions {
  // Session
  init(): Promise<void>
  login(token: string, keep: boolean): Promise<void>
  switchAccount(to: SavedBot): Promise<void>
  forgetAccount(id: string): Promise<void>
  leaveToLogin(): void
  logout(): Promise<void>
  apply(changes: Partial<Settings>): void
  // Moving around
  show(overlay: Overlay): void
  setDrawer(drawer: Screen['drawer']): void
  selectGuild(id: string | null): void
  /** Sends a text, shown at once. False when Discord refused it. */
  say: (channelId: string, content: string, opts: { replyTo?: MessageData | null; silent?: boolean }) => Promise<boolean>
  openChannel(id: string): Promise<void>
  openDM(userId: string): Promise<void>
  closeDM(channelId: string): void
  goTo(channelId: string): void
  loadOlder(): Promise<void>
  jump(messageId: string): void
  openProfile(id: string): Promise<void>
  openServer(): Promise<void>
  reloadServer(): Promise<void>
  openChannelSettings(id: string): Promise<void>
  // Channels and modules
  markRead(id: string): void
  /** This message and the ones after it count as unread again. */
  markUnread(m: MessageData): void
  toggleMute(id: string): void
  /** Mutes a channel or a server until a date. Infinity: for good. 0: no longer muted. */
  mute(id: string, until: number): void
  setLevel(id: string, level: NotificationMode | null): void
  ignore(id: string, name: string | null): void
  // Notifications
  closeCard(channelId?: string): void
  dropNotice(id: string): void
  /** Rings for a reminder. */
  remind(item: AgendaItem): void
  /** Channel and server, in words. */
  placeOf(channelId: string): string
  saveMessage(m: MessageData): void
  clearInbox(): void
  readAll(): void
  // Messages
  dismissGhost(m: MessageData): void
  toggleSelected(id: string): void
  toggleCategory(key: string): void
  setModules(guildId: string, change: Partial<GuildModules>): void
  // Talking to the person
  ask(question: Omit<ConfirmRequest, 'resolve'>): Promise<boolean>
  run(work: Promise<ActionResult>, done?: string): Promise<boolean>
  toast(text: string, kind?: ToastKind): void
  closeToast(id: number): void
}

type State = Live & Conversation & Screen & Actions

const MAX_MESSAGES = 600
let place = takePlace()
const isPhone = (): boolean => window.matchMedia('(max-width: 820px)').matches

let current: Bot | null = null
let engine: Modules | null = null
/** Last message read, and last message known, by channel ID. */
let read: Record<string, string> = {}
let newest: Record<string, string> = {}
/** First message put back as unread, by channel ID, and notifications taken off the list. */
let held: Record<string, string> = {}
let gone: string[] = []
let unmuteTimer: ReturnType<typeof setTimeout> | undefined
const INBOX_MAX = 80
/** Counts the channels opened: an answer that comes after the next one is dropped. */
let visits = 0
/** Whether the open channel still shows what it had last time, while the news load. */
let stale = false
/** What the channels already opened looked like: they show at once when they are opened again. */
const kept = new Map<string, { messages: MessageData[]; hasMore: boolean }>()
/** Messages leave one after the other, in the order they were written. */
let leaving: Promise<unknown> = Promise.resolve()
let toastId = 0
let lineId = 0
let typingTimer: ReturnType<typeof setTimeout> | undefined
let jumpTimer: ReturnType<typeof setTimeout> | undefined

/** Only valid while the app view is shown. */
export const bot = (): Bot => current!

/** Does the bot's automatic work on servers. */
export const modules = (): Modules | null => engine

const after = (a: string, b: string | undefined): boolean => !b || BigInt(a) > BigInt(b)
const idNow = (): string => String(BigInt(Date.now() - 1420070400000) << 22n)

/** The link as Discord wants it, or '' when it would ignore it: only these two sites work. */
export const streamUrl = (raw: string): string => {
  const url = raw.trim().replace(/^(https?:\/\/)?/i, 'https://')
  return /^https:\/\/(www\.)?(twitch\.tv|youtube\.com)\/\S+$/i.test(url) ? url : ''
}

export const presencePayload = (s: Settings): unknown =>
  s.presenceStatus === 'streaming'
    ? { since: null, afk: false, status: 'online', activities: [{ name: s.streamTitle || 'Live', type: 1, url: s.streamUrl }] }
    : {
        since: null,
        afk: false,
        status: s.presenceStatus,
        activities: !s.presenceText
          ? []
          : s.presenceType === 4
            ? [{ name: 'Custom Status', type: 4, state: s.presenceText }]
            : [{ name: s.presenceText, type: s.presenceType }]
      }

const SESSION = {
  user: null,
  guilds: [] as GuildInfo[],
  dms: [] as DMInfo[],
  emojis: [] as EmojiInfo[],
  activeGuildId: null,
  channel: null,
  messages: [] as MessageData[],
  members: [] as OnlineMember[],
  hasMore: false,
  loading: false,
  loadingOlder: false,
  typing: null,
  unread: {},
  pings: {},
  statuses: {},
  seen: {},
  typers: {},
  inbox: [] as Notice[],
  cards: [] as CardData[],
  journal: [] as JournalLine[],
  voice: null,
  callRoom: null,
  groups: {},
  talking: [] as string[],
  selected: null,
  latency: null,
  overlay: null as Overlay,
  drawer: null,
  channelSettingsId: null,
  serverDetail: null,
  messageMenu: null,
  sideMenu: null,
  dialog: null,
  channelMenu: null,
  profile: null,
  replyTo: null,
  editingId: null
}

export const useStore = create<State>((set, get) => {
  /** Unread messages of a channel, and how many of them concern the bot. */
  const tally = (id: string, unread: number, pings: number): void =>
    set((s) => ({ unread: { ...s.unread, [id]: unread }, pings: { ...s.pings, [id]: pings } }))

  const stop = (): void => {
    voice.leave()
    stopSync()
    visits++
    kept.clear()
    current?.stop()
    engine?.stop()
    current = null
    engine = null
  }

  const noteRead = (channelId: string, messageId: string): void => {
    if (!after(messageId, read[channelId])) return
    read[channelId] = messageId
    saveRead(get().user!.id, read)
    if (current) shareRead(current, read)
  }

  /** Read in another tab, or on another device. */
  const readElsewhere = (list: Record<string, string>): void => {
    const { unread, inbox } = get()
    further(read, list)
    for (const id of new Set([...Object.keys(unread).filter((x) => unread[x]), ...inbox.filter((n) => !n.read).map((n) => n.channelId)]))
      if (!held[id] && newest[id] && !after(newest[id], read[id])) get().markRead(id)
  }

  /** The list was cleaned by hand: these notifications do not come back at the next opening. */
  const noteGone = (list: Notice[]): void => {
    gone = [...gone, ...list.map((n) => n.id)].slice(-400)
    saveGone(get().user!.id, gone)
  }

  /** The person has the app in front of them. On a phone, a page has no focus until it is touched. */
  const present = (): boolean => !document.hidden && (document.hasFocus() || matchMedia('(pointer: coarse)').matches)

  /** The open channel was on screen while something arrived. */
  const lookAgain = (): void => {
    const id = get().channel?.channelId
    if (id && !document.hidden && !held[id] && (get().unread[id] || get().cards.some((c) => c.channelId === id) || get().inbox.some((n) => n.channelId === id && !n.read))) get().markRead(id)
  }

  /** Counts what arrived while the app was closed or frozen. */
  const catchUp = async (from: Bot): Promise<void> => {
    if (from !== current) return
    further(read, await readCopy(get().user!.id))
    if (get().settings.sync) further(read, await startSync(from, read).catch(() => ({})))
    if (from !== current) return
    const behind: string[] = []
    const homeOf = new Map(get().guilds.flatMap((g) => g.categories.flatMap((c) => c.channels.map((ch) => [ch.id, g.id] as const))))
    const skip = (id: string): boolean => isMuted(get().settings, id, homeOf.get(id)) || id === get().channel?.channelId
    for (const { id, last } of from.latest()) {
      if (after(last, newest[id])) newest[id] = last
      if (!read[id]) read[id] = last
      else if ((held[id] || after(last, read[id])) && !skip(id)) behind.push(id)
    }
    behind.sort((a, b) => (after(newest[a], newest[b]) ? -1 : 1))
    const direct: string[] = []
    for (const id of from.dmChannels().slice(0, 12)) {
      if (!read[id]) read[id] = idNow()
      else if (!skip(id)) direct.push(id)
    }
    saveRead(get().user!.id, read)
    const count = async (id: string): Promise<void> => {
      const start = held[id] ? String(BigInt(held[id]) - 1n) : read[id]
      const all = await from.since(id, start).catch(() => null)
      if (from !== current || !all) return
      // Discord gives the 50 oldest: the last one known may be further.
      if (all.length && after(all.at(-1)!.id, newest[id])) newest[id] = all.at(-1)!.id
      // It may have been opened while Discord was answering.
      if (id === get().channel?.channelId) return
      const list = held[id] ? all : all.filter((m) => after(m.id, read[id]))
      const { settings } = get()
      const theirs = list.filter((m) => !m.isSelf && !settings.ignored[m.authorId])
      tally(id, theirs.length, theirs.filter((m) => concerns(settings, m)).length)
      for (const m of theirs.filter((x) => wants(settings, x) && !gone.includes(x.id)).slice(-10)) note(m)
    }
    const rest = Object.fromEntries(behind.slice(12).map((id) => [id, Math.max(1, get().unread[id] ?? 0)]))
    set((s) => ({ unread: { ...s.unread, ...rest } }))
    for (const id of [...direct, ...behind.slice(0, 12)]) await count(id)
  }

  /** Where a message was written, in words. */
  const whereOf = (guildId: string | null, channelId: string): string => {
    const g = get().guilds.find((x) => x.id === guildId)
    if (!g) return ''
    const all = g.categories.flatMap((c) => c.channels)
    const name = all.find((c) => c.id === channelId)?.name ?? all.flatMap((c) => c.threads).find((x) => x.id === channelId)?.name
    return (name ? `#${name} · ` : '') + g.name
  }
  const homeOf = (channelId: string): GuildInfo | undefined => get().guilds.find((g) => g.categories.some((c) => c.channels.some((ch) => ch.id === channelId || ch.threads.some((x) => x.id === channelId))))

  const noticeOf = (m: MessageData): Notice => ({
    id: m.id,
    channelId: m.channelId,
    guildId: m.guildId,
    where: whereOf(m.guildId, m.channelId),
    author: m.author,
    avatar: m.avatarUrl,
    text: plain(m.content || textOf(m.components), m.mentions).slice(0, 200) || t('Sent an attachment'),
    at: m.timestamp,
    read: false
  })

  const note = (m: MessageData): Notice => {
    const added = noticeOf(m)
    set((s) => ({ inbox: [added, ...s.inbox.filter((x) => x.id !== m.id)].sort((a, b) => b.at - a.at).slice(0, INBOX_MAX) }))
    return added
  }

  const forgetUntil = (): void => {
    clearTimeout(unmuteTimer)
    const list = Object.entries(get().settings.mutedUntil)
    if (!list.length) return
    const left = Math.min(...list.map(([, until]) => until)) - Date.now()
    if (left <= 0) return get().apply({ mutedUntil: Object.fromEntries(list.filter(([, until]) => until > Date.now())) })
    unmuteTimer = setTimeout(forgetUntil, Math.min(left + 50, 2 ** 31 - 1))
  }

  const connect = async (token: string, keep: boolean): Promise<void> => {
    stop()
    exorcise()
    set({ ...SESSION, connecting: true, loginError: '', session: { token, keep } })
    let restored = false
    let resync = false
    let started = false

    const instance: Bot = new Bot(token, {
      ready: (user, missing) => {
        // Discord started a new session after an outage: keep the view, refetch what was missed.
        if (started) {
          resync = true
          setTimeout(() => void catchUp(instance), 2500)
          return
        }
        started = true
        const dms = loadDMs(user.id)
        instance.restoreDMs(dms)
        read = loadRead(user.id)
        held = loadHeld(user.id)
        gone = loadGone(user.id)
        newest = {}
        set({ modules: loadModules(user.id) })
        engine = new Modules(instance, user.id, () => get().modules, (guildId, change) => get().setModules(guildId, change))
        setTimeout(() => void catchUp(instance), 2500)
        set({ user, missing, dms, view: 'app', connecting: false, drawer: isPhone() ? 'nav' : null })
        if (keep) {
          const accounts = [
            { id: user.id, name: user.name, avatar: user.avatar, token },
            ...get().accounts.filter((a) => a.id !== user.id)
          ]
          set({ accounts })
          void saveVault({ accounts, autoLoginId: user.id })
        }
      },
      user: (user) => set({ user }),
      guilds: (guilds) => {
        set({ guilds })
        const open = get().channel?.channelId
        const now = open && guilds.flatMap((g) => g.categories).flatMap((c) => c.channels).find((c) => c.id === open)
        if (now) set((s) => ({ channel: s.channel && { ...s.channel, name: now.name, topic: now.topic ?? '' } }))
        if (resync && open && guilds.length) {
          resync = false
          void get().openChannel(open)
        }
        // Back where it was before an update.
        if (place && place.botId === get().user?.id && (!place.guildId || guilds.some((g) => g.id === place!.guildId))) {
          const { guildId, channelId, drawer } = place
          place = null
          restored = true
          set({ activeGuildId: guildId })
          if (channelId) void get().openChannel(channelId)
          if (drawer && isPhone()) set({ drawer: 'nav' })
        }
        const last = get().settings.lastGuildId || (guilds[0]?.id ?? '')
        if (!restored && !get().channel && get().activeGuildId === null && guilds.some((g) => g.id === last)) {
          restored = true
          get().selectGuild(last)
        }
      },
      emojis: (emojis) => set({ emojis }),
      dm: (dm) => {
        if (get().dms[0]?.channelId === dm.channelId && get().dms[0].avatar === dm.avatar && get().dms[0].name === dm.name) return
        const dms = [dm, ...get().dms.filter((d) => d.channelId !== dm.channelId)]
        set({ dms })
        saveDMs(get().user!.id, dms)
      },
      message: (m) => receive(m),
      messageUpdate: (changed) => {
        const at = get().messages.findIndex(({ id }) => id === changed.id)
        if (get().settings.extensions.edits) noteEdit(get().messages[at], changed)
        if (at >= 0) set({ messages: get().messages.with(at, changed) })
        const page = kept.get(changed.channelId)
        if (page) page.messages = page.messages.map((m) => (m.id === changed.id ? changed : m))
      },
      messageDelete: ({ channelId, ids }) => {
        const { channel, messages, settings } = get()
        const open = channelId === channel?.channelId
        const lost = ids.filter((id) => !instance.erased.has(id))
        const page = kept.get(channelId)
        if (page) page.messages = page.messages.filter((m) => !ids.includes(m.id))
        const ghosts = settings.extensions.deleted ? bury(channelId, lost, open ? messages : []) : []
        set((s) => ({ inbox: s.inbox.filter((n) => !ids.includes(n.id)), cards: s.cards.filter((c) => !ids.includes(c.id)), selected: s.selected && s.selected.filter((id) => !ids.includes(id)) }))
        if (open) set({ messages: messages.flatMap((m) => (ids.includes(m.id) ? ghosts.filter((k) => k.id === m.id) : m)) })
      },
      members: (guildId, members) => {
        if (guildId === get().channel?.guildId) set({ members })
      },
      statuses: (statuses) => set({ statuses }),
      journal: (line) => {
        if (get().settings.extensions.journal) set((s) => ({ journal: [{ ...line, key: ++lineId, at: Date.now() }, ...s.journal].slice(0, 200) }))
      },
      raw: (type, d) => {
        voice.handle(type, d)
        const elsewhere = heardRead(instance, type, d)
        if (elsewhere) readElsewhere(elsewhere)
        void engine?.handle(type, d)
      },
      typing: ({ channelId, name }) => {
        const until = Date.now() + 9000
        set((s) => ({ seen: { ...s.seen, [channelId]: Date.now() }, typers: { ...s.typers, [channelId]: until } }))
        setTimeout(() => {
          if (get().typers[channelId] === until) quiet(channelId)
        }, 9000)
        if (channelId !== get().channel?.channelId) return
        set({ typing: name })
        clearTimeout(typingTimer)
        typingTimer = setTimeout(() => set({ typing: null }), 9000)
      },
      latency: (latency) => set({ latency }),
      state: (connection) => set({ connection }),
      fatal: (message) => {
        stop()
        set({ ...SESSION, session: null, view: 'login', connecting: false, loginError: message })
      }
    })
    current = instance
    instance.setShowHidden(!!get().settings.extensions.hidden)
    const res = await instance.login(presencePayload(get().settings))
    if (!res.ok && current === instance) {
      stop()
      set({ session: null, view: 'login', connecting: false, loginError: res.error })
    }
  }

  const quiet = (channelId: string): void =>
    set((s) => ({ typers: Object.fromEntries(Object.entries(s.typers).filter(([id]) => id !== channelId)) }))

  const receive = (m: MessageData): void => {
    const s = get()
    if (s.typers[m.channelId]) quiet(m.channelId)
    if (s.settings.extensions.deleted || s.settings.extensions.edits) witness(m)
    const active = m.channelId === s.channel?.channelId
    const known = s.messages.some(({ id }) => id === m.id)
    const draft = active && m.isSelf && m.nonce ? s.messages.findIndex((x) => x.waiting && x.nonce === m.nonce) : -1
    if (draft >= 0) set({ messages: s.messages.with(draft, m) })
    else if (active && !known) set({ typing: null, messages: s.messages.concat(m).slice(-MAX_MESSAGES) })
    const page = active ? undefined : kept.get(m.channelId)
    if (page) page.messages = page.messages.concat(m).slice(-50)
    newest[m.channelId] = m.id
    if (!m.isSelf) set((x) => ({ seen: { ...x.seen, [m.channelId]: m.timestamp } }))
    const looking = active && present()
    if (m.isSelf || looking) noteRead(m.channelId, m.id)
    if (m.isSelf || silenced(s.settings, m) || looking) return
    const { unread, pings } = get()
    tally(m.channelId, (unread[m.channelId] ?? 0) + 1, (pings[m.channelId] ?? 0) + Number(concerns(s.settings, m)))
    notify(m, s.settings)
  }

  const notify = (m: MessageData, settings: Settings): void => {
    if (!wants(settings, m)) return
    show(note(m), settings)
  }

  /** Rings, then shows it where the person is: in the app, or in the system. */
  const show = (added: Notice, settings: Settings): void => {
    if (settings.quietDnd && settings.presenceStatus === 'dnd') return
    if (settings.sound) ping(settings.tone, settings.volume)
    const text = settings.hideText ? t('New message') : added.text
    if (!present()) return void systemNotification(added.author, text, added.avatar, added.channelId, () => get().goTo(added.channelId))
    if (!settings.inApp) return
    // One card per conversation: a new message goes in the card already there.
    const { cards } = get()
    const count = (cards.find((c) => c.channelId === added.channelId)?.count ?? 0) + 1
    const card = { ...added, text, count, at: Date.now() }
    set({ cards: count > 1 ? cards.map((c) => (c.channelId === added.channelId ? card : c)) : [card, ...cards].slice(0, isPhone() ? 2 : 3) })
  }

  registerWorker((id) => get().goTo(id))

  // Phones and the Windows app may come back without a focus event.
  for (const sign of ['focus', 'pageshow', 'pointerdown', 'keydown']) window.addEventListener(sign, lookAgain, true)
  document.addEventListener('visibilitychange', lookAgain)

  // Read in another tab.
  window.addEventListener('storage', (e) => {
    const { user } = get()
    if (user && isReadKey(e.key, user.id)) readElsewhere(loadRead(user.id))
  })

  return {
    ...SESSION,
    ready: false,
    view: 'login',
    connecting: false,
    loginError: '',
    missing: { presences: false, members: false, content: false },
    settings: loadSettings(),
    accounts: [],
    session: null,
    modules: {},
    connection: 'connecting',
    collapsed: loadCollapsed(),
    update: null,
    lightbox: null,
    agenda: [],
    confirm: null,
    jumpId: null,
    mentionInsert: null,
    toasts: [],

    init: async () => {
      const returning = hasSettings()
      get().apply({})
      forgetUntil()
      const vault = await loadVault()
      const kept = await takeHandOff()
      const auto = vault.accounts.find((a) => a.id === vault.autoLoginId)
      set({ accounts: vault.accounts, ready: true })
      if (kept) await connect(kept.token, kept.keep)
      else if (auto) await connect(auto.token, true)
      if (returning) keepData()
      announceVersion(returning)
      watchUpdates()
    },

    login: connect,

    logout: async () => {
      const id = get().user?.id
      get().leaveToLogin()
      if (id) await get().forgetAccount(id)
    },

    leaveToLogin: () => {
      stop()
      set({ ...SESSION, session: null, view: 'login', connecting: false, loginError: '' })
      void saveVault({ accounts: get().accounts, autoLoginId: '' })
    },

    switchAccount: (a) => connect(a.token, true),

    forgetAccount: async (id) => {
      const accounts = get().accounts.filter((a) => a.id !== id)
      set({ accounts })
      const active = get().user?.id
      await saveVault({ accounts, autoLoginId: accounts.some((a) => a.id === active) ? active! : '' })
    },

    selectGuild: (id) => {
      set({ activeGuildId: id })
      if (!id) return
      get().apply({ lastGuildId: id })
      if (isPhone()) return
      const channels = get().guilds.find((g) => g.id === id)?.categories.flatMap((c) => c.channels) ?? []
      const last = get().settings.lastChannels[id]
      const target =
        channels.find((c) => c.id === last && !c.hidden) ?? channels.find((c) => !c.hidden && (c.type === 'text' || c.type === 'announcement'))
      if (target) void get().openChannel(target.id)
    },

    say: async (channelId, content, { replyTo, silent }) => {
      const sent = bot().draft(channelId, content, replyTo ?? undefined)
      const { nonce } = sent
      if (get().channel?.channelId === channelId) set((s) => ({ typing: null, messages: s.messages.concat(sent) }))
      const trip = leaving.then(() => bot().send(channelId, content, { replyTo: replyTo?.id, silent, nonce }))
      leaving = trip.catch(() => {})
      const r = await trip
      const off = (): void => set((s) => ({ messages: s.messages.filter((m) => !m.waiting || m.nonce !== nonce) }))
      if (r.ok) setTimeout(off, 15_000)
      else {
        off()
        get().toast(r.error, 'error')
      }
      return r.ok
    },

    openChannel: async (id) => {
      const from = get()
      if (from.channel && !from.loading && !stale) kept.set(from.channel.channelId, { messages: from.messages.filter((m) => !m.waiting).slice(-50), hasMore: from.hasMore || from.messages.length > 50 })
      if (kept.size > 30) kept.delete(kept.keys().next().value!)
      const channel = current?.openChannel(id)
      if (!channel) return
      const visit = ++visits
      const old = channel.isForum ? undefined : kept.get(id)
      stale = !!old
      const sameGuild = channel.guildId !== null && channel.guildId === get().channel?.guildId
      set({
        channel,
        messages: old?.messages ?? [],
        hasMore: old?.hasMore ?? false,
        loadingOlder: false,
        selected: null,
        loading: !channel.isForum && !old,
        replyTo: null,
        editingId: null,
        typing: null,
        drawer: null,
        overlay: null,
        ...(sameGuild ? {} : { members: [] })
      })
      get().markRead(id)
      if (channel.guildId) get().apply({ lastChannels: { ...get().settings.lastChannels, [channel.guildId]: id } })
      const { recent, extensions } = get().settings
      if (extensions.tabs && !recent.includes(id)) get().apply({ recent: [...recent, id].slice(-10) })
      if (channel.isForum) return
      try {
        const page = await current!.history(id, get().settings.historyLimit)
        if (visit !== visits) return
        stale = false
        const known = new Set(page.messages.map((m) => m.id))
        const latest = page.messages.at(-1)?.id
        const arrived = get().messages.filter((m) => !known.has(m.id) && (m.waiting || !latest || BigInt(m.id) > BigInt(latest)))
        set({ messages: haunt(id, [...page.messages, ...arrived], !page.hasMore), hasMore: page.hasMore, loading: false })
        const last = get().messages.at(-1)
        if (last) noteRead(id, last.id)
      } catch (e) {
        if (visit !== visits) return
        stale = false
        set({ loading: false })
        get().toast(explain(e), 'error')
      }
    },

    openDM: async (userId) => {
      try {
        const id = await current!.openDM(userId)
        set({ activeGuildId: null })
        await get().openChannel(id)
      } catch (e) {
        get().toast(explain(e), 'error')
      }
    },

    loadOlder: async () => {
      const { channel, messages, hasMore, loadingOlder, settings } = get()
      if (!channel || !hasMore || loadingOlder || stale || !messages.length) return
      const visit = visits
      set({ loadingOlder: true })
      try {
        const page = await current!.history(channel.channelId, settings.historyLimit, messages[0].id)
        if (visit !== visits) return
        set((s) => ({ messages: [...haunt(channel.channelId, page.messages, !page.hasMore).filter((m) => !s.messages.some((x) => x.id === m.id)), ...s.messages], hasMore: page.hasMore, loadingOlder: false }))
      } catch (e) {
        if (visit !== visits) return
        set({ loadingOlder: false, hasMore: false })
        get().toast(explain(e), 'error')
      }
    },

    apply: (partial) => {
      const before = get().settings
      const settings = { ...before, ...partial }
      saveSettings(settings)
      setLanguage(settings.language)
      set({ settings })
      if (partial.extensions) {
        current?.setShowHidden(!!partial.extensions.hidden)
        if (!partial.extensions.deleted && !partial.extensions.edits) exorcise()
        if (!partial.extensions.deleted) set((s) => ({ messages: s.messages.filter((m) => !m.gone) }))
      }
      if (partial.mutedUntil) forgetUntil()
      if (partial.sync === false) stopSync()
      if (partial.sync && current) startSync(current, read).then(readElsewhere, (e) => {
        get().apply({ sync: false })
        get().toast(explain(e), 'error')
      })
      void voice.refresh(before)
    },

    show: (overlay) => set({ overlay, ...(overlay ? { drawer: null } : { serverDetail: null }) }),
    setDrawer: (drawer) => set({ drawer }),

    openServer: async () => {
      set({ overlay: 'server', serverDetail: null, drawer: null })
      await get().reloadServer()
    },

    reloadServer: async () => {
      const id = get().activeGuildId
      const detail = id ? await current!.guildDetail(id) : null
      set({ serverDetail: detail })
    },

    openChannelSettings: async (id) => {
      set({ channelSettingsId: id, serverDetail: null })
      await get().reloadServer()
    },

    openProfile: async (id) => {
      set({ profile: 'loading' })
      try {
        const profile = await current!.profile(id)
        if (get().profile === 'loading') set({ profile })
      } catch (e) {
        set({ profile: null })
        get().toast(explain(e), 'error')
      }
    },

    toggleMute: (id) => {
      get().mute(id, isMuted(get().settings, id) ? 0 : Infinity)
    },

    mute: (id, until) => {
      const { mutedChannels, mutedUntil } = get().settings
      const { [id]: _, ...others } = mutedUntil
      get().apply({
        mutedChannels: [...mutedChannels.filter((x) => x !== id), ...(until === Infinity ? [id] : [])],
        mutedUntil: until && until !== Infinity ? { ...others, [id]: until } : others
      })
      const inside = get().guilds.find((g) => g.id === id)?.categories.flatMap((c) => c.channels.flatMap((ch) => [ch.id, ...ch.threads.map((x) => x.id)]))
      if (until) for (const channelId of inside ?? [id]) if (!inside || get().unread[channelId] || get().cards.some((c) => c.channelId === channelId)) get().markRead(channelId)
    },

    setLevel: (id, level) => {
      const { [id]: _, ...levels } = get().settings.levels
      get().apply({ levels: level ? { ...levels, [id]: level } : levels })
    },

    ignore: (id, name) => {
      const { [id]: _, ...ignored } = get().settings.ignored
      get().apply({ ignored: name === null ? ignored : { ...ignored, [id]: name } })
    },

    closeCard: (channelId) => set((s) => ({ cards: channelId ? s.cards.filter((c) => c.channelId !== channelId) : [] })),
    dropNotice: (id) => {
      noteGone(get().inbox.filter((n) => n.id === id))
      set((s) => ({ inbox: s.inbox.filter((n) => n.id !== id) }))
    },
    placeOf: (channelId) => {
      const dm = get().dms.find((d) => d.channelId === channelId)
      return dm ? dm.name : whereOf(homeOf(channelId)?.id ?? null, channelId)
    },

    remind: (item) => {
      const added: Notice = { id: item.id, channelId: item.channelId, guildId: homeOf(item.channelId)?.id ?? null, where: item.where, author: t('Reminder: {name}', { name: item.author ?? '' }), avatar: item.avatar ?? '', text: item.text || t('Sent an attachment'), at: Date.now(), read: false }
      set((s) => ({ inbox: [added, ...s.inbox].slice(0, INBOX_MAX) }))
      show(added, { ...get().settings, quietDnd: false, inApp: true })
    },

    saveMessage: (m) => {
      const { settings, user } = get()
      const had = settings.saved.some((x) => x.id === m.id)
      const { read: _, ...kept } = noticeOf(m)
      get().apply({ saved: had ? settings.saved.filter((x) => x.id !== m.id) : [{ ...kept, text: kept.text.slice(0, 200), where: get().placeOf(m.channelId), botId: user!.id }, ...settings.saved].slice(0, 300) })
      get().toast(had ? t('No longer saved') : t('Message saved. Find it in the bell.'), 'success')
    },

    clearInbox: () => {
      noteGone(get().inbox)
      set({ inbox: [], cards: [] })
    },

    readAll: () => {
      const { unread, inbox } = get()
      for (const id of new Set([...Object.keys(unread).filter((x) => unread[x]), ...inbox.filter((n) => !n.read).map((n) => n.channelId)])) get().markRead(id)
    },

    dismissGhost: (m) => {
      forget(m.channelId, m.id)
      set((s) => ({ messages: s.messages.filter((x) => x.id !== m.id) }))
    },

    toggleSelected: (id) => set((s) => {
      const now = s.selected ?? []
      return { selected: now.includes(id) ? now.filter((x) => x !== id) : [...now, id], replyTo: null, editingId: null }
    }),

    toggleCategory: (key) => {
      const collapsed = { ...get().collapsed, [key]: !get().collapsed[key] }
      if (!collapsed[key]) delete collapsed[key]
      saveCollapsed(collapsed)
      set({ collapsed })
    },

    markRead: (id) => {
      const last = [newest[id], current?.lastOf(id)].reduce((a, b) => (b && after(b, a) ? b : a), undefined)
      if (last) noteRead(id, last)
      if (held[id]) {
        delete held[id]
        saveHeld(get().user!.id, held)
      }
      tally(id, 0, 0)
      void clearSystem(id)
      const { inbox, cards } = get()
      if (cards.some((c) => c.channelId === id)) set({ cards: cards.filter((c) => c.channelId !== id) })
      if (inbox.some((n) => n.channelId === id && !n.read)) set({ inbox: inbox.map((n) => (n.channelId === id ? { ...n, read: true } : n)) })
    },

    markUnread: (m) => {
      held[m.channelId] = m.id
      saveHeld(get().user!.id, held)
      const after = get().messages.filter((x) => !x.isSelf && !x.gone && BigInt(x.id) >= BigInt(m.id))
      tally(m.channelId, Math.max(1, after.length), after.filter((x) => concerns(get().settings, x)).length)
    },

    closeDM: (channelId) => {
      const dms = get().dms.filter((d) => d.channelId !== channelId)
      saveDMs(get().user!.id, dms)
      set((s) => ({ dms, channel: s.channel?.channelId === channelId ? null : s.channel }))
      get().markRead(channelId)
    },

    setModules: (guildId, change) => {
      const modules = { ...get().modules, [guildId]: { ...emptyModules(), ...get().modules[guildId], ...change } }
      set({ modules })
      saveModules(get().user!.id, modules)
    },

    goTo: (channelId) => {
      const guild = homeOf(channelId)
      set({ activeGuildId: guild?.id ?? null })
      void get().openChannel(channelId)
    },

    jump: (messageId) => {
      const row = document.getElementById(`msg-${messageId}`)
      if (!row) return get().toast(t('That message is older than the loaded history. Scroll up to load more.'))
      void row.scrollIntoView({ block: 'center', behavior: 'smooth' })
      // It stays lit for a moment.
      clearTimeout(jumpTimer)
      set({ jumpId: messageId })
      jumpTimer = setTimeout(set, 2000, { jumpId: null })
    },

    ask: (r) =>
      new Promise((resolve) =>
        set({
          confirm: {
            ...r,
            resolve: (ok) => {
              set({ confirm: null })
              resolve(ok)
            }
          }
        })
      ),

    run: async (p, ok) => {
      const r = await p
      if (!r.ok) get().toast(r.error, 'error')
      else if (ok) get().toast(ok, 'success')
      return r.ok
    },

    toast: (text, kind = 'info') => {
      const added = { id: ++toastId, text, kind }
      set({ toasts: get().toasts.slice(-3).concat(added) })
      setTimeout(() => get().closeToast(added.id), 5000)
    },
    closeToast: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) })
  }
})

export const voice = new Voice({
  bot,
  settings: () => useStore.getState().settings,
  get: () => useStore.getState().voice,
  set: (v) => {
    useStore.setState({ voice: v })
  },
  talking: (ids) => useStore.setState({ talking: ids }),
  error: (text) => useStore.getState().toast(text, 'error'),
  keep: saveVoiceReport
})
