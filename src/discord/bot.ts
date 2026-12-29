import { CDN, MOCK_API } from '../config'
import { bareName, decorate } from '../channelStyle'
import { t } from '../i18n'
import { box, message, text, textOf } from '../containers'
import { emojiUrl } from '../emojis'
import type { VoiceNote } from '../voiceNote'
import type {
  JournalLine,
  ActionResult,
  ApiComponent,
  AttachmentFile,
  AuditEntry,
  BanInfo,
  BotProfile,
  BotUser,
  CategoryInfo,
  ChannelDetail,
  ChannelInfo,
  ChannelKind,
  ChannelOverwrite,
  ChannelView,
  ActivityInfo,
  DMStatus,
  GuildSettings,
  InviteInfo,
  InviteFacts,
  ScheduledEvent,
  WebhookInfo,
  DMInfo,
  EmojiInfo,
  GuildDetail,
  GuildInfo,
  HistoryPage,
  OnlineMember,
  Person,
  Reaction,
  FoundPerson,
  MemberDetail,
  Mentions,
  MessageData,
  ModRule,
  NewChannelKind,
  NewChannelOptions,
  PermValue,
  ProfileData,
  RoleRef,
  ServerTemplate
} from '../types'
import { Gateway, type GatewayState } from './gateway'
import { FLAGS, channelPermissions, guildPermissions, has, names, type Flag } from './permissions'
import { DiscordError, NO_RELAY, Rest } from './rest'

const INTENT = {
  base: (1 << 0) | (1 << 3) | (1 << 7) | (1 << 9) | (1 << 10) | (1 << 11) | (1 << 12) | (1 << 13) | (1 << 14),
  members: 1 << 1,
  presences: 1 << 8,
  content: 1 << 15
}

const APP_FLAG = {
  presences: (1 << 12) | (1 << 13),
  members: (1 << 14) | (1 << 15),
  content: (1 << 18) | (1 << 19)
}

const TYPE = { text: 0, dm: 1, voice: 2, category: 4, announcement: 5, stage: 13, forum: 15, media: 16 }
const KINDS: Record<number, ChannelKind> = {
  [TYPE.text]: 'text',
  [TYPE.announcement]: 'announcement',
  [TYPE.voice]: 'voice',
  [TYPE.stage]: 'stage',
  [TYPE.forum]: 'forum',
  [TYPE.media]: 'forum'
}

const FULL_MEMBER_LIST_LIMIT = 20_000
const MB = 1024 * 1024

interface User {
  id: string
  username: string
  global_name?: string | null
  discriminator?: string
  avatar?: string | null
  banner?: string | null
  accent_color?: number | null
  bot?: boolean
  public_flags?: number
  avatar_decoration_data?: { asset: string } | null
  collectibles?: { nameplate?: { asset: string } | null } | null
  primary_guild?: { identity_guild_id?: string | null; identity_enabled?: boolean | null; tag?: string | null; badge?: string | null } | null
}
interface Member {
  user: User
  nick?: string | null
  avatar?: string | null
  roles: string[]
  joined_at?: string | null
  banner?: string | null
  premium_since?: string | null
  avatar_decoration_data?: { asset: string } | null
  communication_disabled_until?: string | null
}
interface Role {
  id: string
  name: string
  color: number
  position: number
  permissions: string
  hoist: boolean
  managed: boolean
  mentionable?: boolean
}
interface Channel {
  id: string
  type: number
  name: string
  guild_id?: string
  parent_id?: string | null
  position?: number
  topic?: string | null
  rate_limit_per_user?: number
  nsfw?: boolean
  bitrate?: number
  user_limit?: number
  last_message_id?: string | null
  permission_overwrites?: { id: string; type: number; allow: string; deny: string }[]
}
interface Guild {
  id: string
  name: string
  icon: string | null
  owner_id: string
  member_count: number
  premium_tier: number
  features: string[]
  roles: Map<string, Role>
  channels: Map<string, Channel>
  threads: Map<string, Channel>
  members: Map<string, Member>
  presences: Map<string, { status: string; activities: any[]; client_status?: Record<string, string> }>
  /** Voice states, by user ID. */
  voice: Map<string, any>
  emojis: any[]
  stickers: any[]
  membersLoaded?: Promise<void>
}

export interface MissingIntents {
  presences: boolean
  members: boolean
  content: boolean
}

export interface BotEvents {
  ready: (u: BotUser, missing: MissingIntents) => void
  user: (u: BotUser) => void
  guilds: (g: GuildInfo[]) => void
  emojis: (e: EmojiInfo[]) => void
  dm: (d: DMInfo) => void
  message: (m: MessageData) => void
  messageUpdate: (m: MessageData) => void
  messageDelete: (d: { channelId: string; ids: string[] }) => void
  members: (guildId: string, m: OnlineMember[]) => void
  typing: (d: { channelId: string; name: string }) => void
  /** Who the direct messages are with: their status, by user ID. */
  statuses: (list: Record<string, DMStatus>) => void
  /** Every event as Discord sends it, for the modules. */
  raw: (type: string, d: any) => void
  latency: (ms: number) => void
  /** Who comes and goes, on a server and in its voice channels. */
  journal: (line: Omit<JournalLine, 'key' | 'at'>) => void
  state: (s: GatewayState) => void
  fatal: (message: string) => void
}

const byId = <T extends { id: string }>(list: T[] = []): Map<string, T> => new Map(list.map((x) => [x.id, x]))
const hex = (color: number | null | undefined): string | null =>
  color ? '#' + color.toString(16).padStart(6, '0') : null
const stickerUrl = (s: { id: string; format_type: number }): string | null =>
  s.format_type === 3 ? null : `https://media.discordapp.net/stickers/${s.id}.${s.format_type === 4 ? 'gif' : 'png'}?size=160`
/** Bits of a message. */
const FLAG = { noPreviews: 1 << 2, silent: 1 << 12, voice: 1 << 13 }
const createdAt = (id: string): number => Number(BigInt(id) >> 22n) + 1420070400000
const nameOf = (u: User): string => u.global_name || u.username
const img = (path: string, hash: string, size: number): string =>
  `${CDN}/${path}/${hash}.${hash.startsWith('a_') ? 'gif' : 'webp'}?size=${size}`

/** Discord has no streaming status: it is an activity shown in place of the real one. */
const statusOf = (p?: { status: string; activities?: any[] }): string =>
  p?.activities?.some((a) => a.type === 1) ? 'streaming' : (p?.status ?? '')

// Discord's own badge pictures, by bit of `public_flags`.
const BADGES: [number, string, string][] = [
  [0, 'Discord staff', '5e74e9b61934fc1f67c65515d1f7e60d'],
  [1, 'Partnered server owner', '3f9748e53446a137a052f3454e2de41e'],
  [18, 'Moderator programs alumni', 'fee1624003e2fee35cb398e125dc479b'],
  [2, 'HypeSquad events', 'bf01d1073931f921909045f3a39fd264'],
  [6, 'HypeSquad Bravery', '8a88d63823d8a71cd5e390baa45efa02'],
  [7, 'HypeSquad Brilliance', '011940fd013da3f7fb926e4a1cd2e618'],
  [8, 'HypeSquad Balance', '3aa41de486fa12454c3761e8e223442e'],
  [3, 'Bug hunter', '2717692c7dca7289b35297368a940dd0'],
  [14, 'Bug hunter, level 2', '848f79194d4be5ff5f81505cbd0ce1e6'],
  [22, 'Active developer', '6bdc42827a38498929a4920da12695d9'],
  [17, 'Early verified bot developer', '6df5892e0f35b051f8b61eace34f4967'],
  [9, 'Early supporter', '7060786766c9c840eb3019e725d2b358']
]
const NITRO = '2ba85e8026a8614b640c2837bcdfe21b'
const badgeUrl = (hash: string): string => `${CDN}/badge-icons/${hash}.png`

function activityImage(a: any): string | null {
  const key: string | undefined = a.assets?.large_image ?? a.assets?.small_image
  if (!key) return null
  if (key.startsWith('spotify:')) return `https://i.scdn.co/image/${key.slice(8)}`
  if (key.startsWith('mp:')) return `https://media.discordapp.net/${key.slice(3)}`
  return a.application_id && /^\d+$/.test(key) ? `${CDN}/app-assets/${a.application_id}/${key}.png?size=128` : null
}

const bannerOf = (u: User): string | null => (u.banner ? img(`banners/${u.id}`, u.banner, 600) : null)

function avatarOf(u: User, size: number, guildId?: string, member?: Member): string {
  if (member?.avatar) return img(`guilds/${guildId}/users/${u.id}/avatars`, member.avatar, size)
  if (u.avatar) return img(`avatars/${u.id}`, u.avatar, size)
  return `${CDN}/embed/avatars/${Number((BigInt(u.id) >> 22n) % 6n)}.png`
}

/** What Discord writes in place of a missing icon: the first letter of each word, and the signs between them. */
const shortName = (name: string): string =>
  name.replaceAll("'s ", ' ').replace(/([\p{L}\p{N}_])[\p{L}\p{N}_]*|\s+/gu, '$1').slice(0, 4)

const highestFirst = (roles: Iterable<Role>): Role[] => [...roles].sort((low, high) => high.position - low.position)
const roleRef = ({ id, name, color }: Role): RoleRef => ({ id, name, color: hex(color) })

/** Bots still have the four digits that people lost. */
const handle = ({ username, discriminator }: User): string => (Number(discriminator) ? `${username}#${discriminator}` : username)

/** Highest role first, then by name. */
const byRank = (a: { rank: number; name: string }, b: { rank: number; name: string }): number => b.rank - a.rank || a.name.localeCompare(b.name)

export function explain(e: unknown): string {
  if (!(e instanceof DiscordError)) return t("Can't reach Discord. Check your connection.")
  if (e.code === NO_RELAY) return t('The site cannot reach Discord: its relay (api.php) is not running on this host.')
  switch (e.code) {
    case 50013:
      return t('The bot is missing the permission for that action, or its role is too low.')
    case 50001:
      return t("The bot can't access that channel or server.")
    case 50007:
      return t("This user doesn't accept messages from the bot.")
    case 40005:
      return t('That file is too large.')
    case 10008:
      return t('That message no longer exists.')
    case 30003:
      return t('This channel has reached its pin limit.')
  }
  if (e.status === 401) return t('Discord rejected the token.')
  if (e.status === 429) return t('Discord is rate-limiting the bot. Try again in a moment.')
  return e.message
}

function result(p: Promise<unknown>): Promise<ActionResult> {
  return p.then(
    () => ({ ok: true }),
    (e) => ({ ok: false, error: explain(e) })
  )
}

export type TokenCheck =
  | { ok: true; name: string; avatar: string; guilds: number | null; missing: MissingIntents }
  | { ok: false; error: string }

const missingFrom = (flags: number): MissingIntents => ({
  presences: !(flags & APP_FLAG.presences),
  members: !(flags & APP_FLAG.members),
  content: !(flags & APP_FLAG.content)
})

/** Bot tokens are three dot-separated parts. Catches the usual mix-ups without bothering Discord. */
export function tokenFormatError(token: string): string | null {
  if (MOCK_API) return null
  if (/^\d{17,20}$/.test(token)) return t('That is an ID, not the token. The token is in the Bot tab.')
  if (/^[\w-]{32}$/.test(token)) return t('That looks like the client secret or the public key. The token is in the Bot tab.')
  if (!/^[\w-]{18,}\.[\w-]{4,}\.[\w-]{20,}$/.test(token)) return t('That is not a complete bot token. Copy all of it, dots included.')
  return null
}

/** Asks Discord who the token belongs to, without connecting the bot. */
export async function checkToken(token: string): Promise<TokenCheck> {
  try {
    const rest = new Rest(token)
    const [me, app] = await Promise.all([rest.get<User>('/users/@me'), rest.get('/applications/@me')])
    return {
      ok: true,
      name: nameOf(me),
      avatar: avatarOf(me, 128),
      guilds: app.approximate_guild_count ?? null,
      missing: missingFrom(Number(app.flags ?? 0))
    }
  } catch (e) {
    if (e instanceof DiscordError && e.status === 401)
      return { ok: false, error: t('Discord refuses this token: it is wrong, or it was reset.') }
    return { ok: false, error: explain(e) }
  }
}

export class Bot {
  private rest: Rest
  private gateway: Gateway | null = null
  private guilds = new Map<string, Guild>()
  private dms = new Map<string, User>()
  private raw = new Map<string, any>()
  private me!: User
  private appId = ''
  private stopped = false
  private missing: MissingIntents = { presences: false, members: false, content: false }
  private activeChannel = ''
  private activeGuild = ''
  private showHidden = false
  /** Messages deleted from here: they are not kept as deleted messages. */
  readonly erased = new Set<string>()
  private guildTimer: ReturnType<typeof setTimeout> | undefined
  private memberTimer: ReturnType<typeof setTimeout> | undefined
  private statusTimer: ReturnType<typeof setTimeout> | undefined
  private chunkWaiters = new Map<string, () => void>()

  constructor(
    private token: string,
    private on: BotEvents
  ) {
    this.rest = new Rest(token)
  }

  // ---- connection ---------------------------------------------------------

  async login(presence: unknown): Promise<ActionResult> {
    try {
      const app = await this.rest.get('/applications/@me')
      this.appId = app.id
      this.missing = missingFrom(Number(app.flags ?? 0))
      const info = await this.rest.get('/gateway/bot')
      if (info.session_start_limit?.remaining === 0) {
        return { ok: false, error: t('This bot has used all its connections for today. Try again tomorrow.') }
      }
      // stop() may have been called while these requests were in flight.
      if (this.stopped) return { ok: true }
      const intents =
        INTENT.base |
        (this.missing.presences ? 0 : INTENT.presences) |
        (this.missing.members ? 0 : INTENT.members) |
        (this.missing.content ? 0 : INTENT.content)
      this.gateway = new Gateway(this.token, info.url, intents, presence, {
        dispatch: (type, d) => {
          this.dispatch(type, d)
          this.on.raw(type, d)
        },
        state: (s) => this.on.state(s),
        latency: (ms) => this.on.latency(ms),
        fatal: (code) => this.on.fatal(this.fatalMessage(code))
      })
      return { ok: true }
    } catch (e) {
      if (e instanceof DiscordError && e.status === 401)
        return { ok: false, error: t('Invalid token. Check it in the Developer Portal.') }
      return { ok: false, error: explain(e) }
    }
  }

  private fatalMessage(code: number): string {
    if (code === 4004) return t('Invalid token. Check it in the Developer Portal.')
    if (code === 4014) return t('Discord refused the intents. Turn them on in the Developer Portal, then log in again.')
    if (code === 4010 || code === 4011) return t('This bot is in too many servers for the web version (sharding required).')
    return t('Discord closed the connection (code {code}).', { code })
  }

  stop(): void {
    this.stopped = true
    clearTimeout(this.guildTimer)
    clearTimeout(this.memberTimer)
    clearTimeout(this.statusTimer)
    this.gateway?.stop()
  }

  setPresence(presence: unknown): void {
    this.gateway?.setPresence(presence)
  }

  private tell(what: JournalLine['what'], g: Guild, u: User, channel?: string): void {
    const m = g.members.get(u.id)
    this.on.journal({ what, userId: u.id, name: m ? this.displayName(m) : nameOf(u), avatar: avatarOf(u, 64), server: g.name, channel })
  }

  private tellVoice(g: Guild, d: { user_id: string; channel_id: string | null }): void {
    const was = g.voice.get(d.user_id)?.channel_id
    const u = g.members.get(d.user_id)?.user
    if (!u || was === (d.channel_id ?? undefined)) return
    this.tell(!was ? 'voiceIn' : d.channel_id ? 'voiceMove' : 'voiceOut', g, u, g.channels.get(d.channel_id ?? was!)?.name)
  }

  // ---- events -------------------------------------------------------------

  private dispatch(type: string, d: any): void {
    const guild = d?.guild_id ? this.guilds.get(d.guild_id) : undefined
    switch (type) {
      case 'READY':
        this.me = d.user
        this.guilds.clear()
        for (const g of d.guilds) this.addGuild(g)
        this.on.ready(this.botUser(), this.missing)
        this.emitGuilds()
        break
      case 'GUILD_CREATE':
        this.addGuild(d)
        this.emitGuilds()
        this.on.emojis(this.emojis())
        break
      case 'GUILD_UPDATE': {
        const g = this.guilds.get(d.id)
        if (!g) break
        Object.assign(g, { name: d.name, icon: d.icon, owner_id: d.owner_id, premium_tier: d.premium_tier, features: d.features ?? [], roles: byId(d.roles) })
        this.emitGuilds()
        break
      }
      case 'GUILD_DELETE':
        if (d.unavailable) break
        this.guilds.delete(d.id)
        this.emitGuilds()
        break
      case 'GUILD_EMOJIS_UPDATE':
        if (guild) guild.emojis = d.emojis
        this.on.emojis(this.emojis())
        break
      case 'GUILD_STICKERS_UPDATE':
        if (guild) guild.stickers = d.stickers
        break
      case 'GUILD_ROLE_CREATE':
      case 'GUILD_ROLE_UPDATE':
        guild?.roles.set(d.role.id, d.role)
        this.emitGuilds()
        break
      case 'GUILD_ROLE_DELETE':
        guild?.roles.delete(d.role_id)
        this.emitGuilds()
        break
      case 'CHANNEL_CREATE':
      case 'CHANNEL_UPDATE':
        guild?.channels.set(d.id, d)
        this.emitGuilds()
        break
      case 'CHANNEL_DELETE':
        guild?.channels.delete(d.id)
        this.emitGuilds()
        break
      case 'THREAD_CREATE':
      case 'THREAD_UPDATE':
        if (d.thread_metadata?.archived) guild?.threads.delete(d.id)
        else guild?.threads.set(d.id, d)
        this.emitGuilds()
        break
      case 'THREAD_DELETE':
        guild?.threads.delete(d.id)
        this.emitGuilds()
        break
      case 'THREAD_LIST_SYNC':
        for (const th of d.threads) guild?.threads.set(th.id, th)
        this.emitGuilds()
        break
      case 'GUILD_MEMBERS_CHUNK':
        for (const m of d.members) guild?.members.set(m.user.id, m)
        for (const p of d.presences ?? []) guild?.presences.set(p.user.id, p)
        if (d.chunk_index + 1 >= d.chunk_count) this.chunkWaiters.get(d.guild_id)?.()
        break
      case 'GUILD_MEMBER_ADD':
      case 'GUILD_MEMBER_UPDATE':
        if (!guild) break
        if (type === 'GUILD_MEMBER_ADD') {
          guild.member_count++
          this.tell('join', guild, d.user)
        }
        guild.members.set(d.user.id, { ...guild.members.get(d.user.id), ...d })
        if (d.user.id === this.me.id) this.emitGuilds()
        this.emitMembers(guild.id)
        break
      case 'GUILD_MEMBER_REMOVE':
        if (!guild) break
        guild.member_count--
        this.tell('leave', guild, d.user)
        guild.members.delete(d.user.id)
        guild.presences.delete(d.user.id)
        this.emitMembers(guild.id)
        break
      case 'PRESENCE_UPDATE':
        if (!guild) break
        if (d.status === 'offline') guild.presences.delete(d.user.id)
        else guild.presences.set(d.user.id, d)
        if ([...this.dms.values()].some((u) => u.id === d.user.id)) this.emitStatuses()
        this.emitMembers(guild.id)
        break
      case 'VOICE_STATE_UPDATE':
        if (!guild) break
        if (d.member) guild.members.set(d.user_id, d.member)
        this.tellVoice(guild, d)
        if (d.channel_id) guild.voice.set(d.user_id, d)
        else guild.voice.delete(d.user_id)
        this.emitGuilds()
        this.emitMembers(guild.id)
        break
      case 'USER_UPDATE':
        this.me = { ...this.me, ...d }
        this.on.user(this.botUser())
        break
      case 'MESSAGE_CREATE': {
        this.remember(d)
        this.noteLast(d.channel_id, d.id)
        if (guild) this.learnMembers(guild, d)
        else if (!d.guild_id && d.author.id !== this.me.id) this.addDM(d.channel_id, d.author)
        this.on.message(this.toMessage(d))
        break
      }
      case 'MESSAGE_UPDATE': {
        const merged = { ...this.raw.get(d.id), ...d }
        if (!merged.author) break
        this.remember(merged)
        this.on.messageUpdate(this.toMessage(merged))
        break
      }
      case 'MESSAGE_DELETE':
        this.on.messageDelete({ channelId: d.channel_id, ids: [d.id] })
        break
      case 'MESSAGE_DELETE_BULK':
        this.on.messageDelete({ channelId: d.channel_id, ids: d.ids })
        break
      case 'MESSAGE_REACTION_ADD':
      case 'MESSAGE_REACTION_REMOVE':
      case 'MESSAGE_REACTION_REMOVE_ALL':
      case 'MESSAGE_REACTION_REMOVE_EMOJI':
        this.applyReaction(type, d)
        break
      case 'TYPING_START':
        if (d.user_id === this.me.id) break
        if (d.member && guild) guild.members.set(d.user_id, d.member)
        this.on.typing({
          channelId: d.channel_id,
          name: d.member ? this.displayName(d.member) : nameOf(this.dms.get(d.channel_id) ?? { id: '', username: '…' })
        })
        break
    }
  }

  private addGuild(g: any): void {
    if (g.unavailable) return
    this.guilds.set(g.id, {
      id: g.id,
      name: g.name,
      icon: g.icon,
      owner_id: g.owner_id,
      member_count: g.member_count,
      premium_tier: g.premium_tier ?? 0,
      features: g.features ?? [],
      roles: byId(g.roles),
      channels: byId(g.channels),
      threads: byId(g.threads),
      members: new Map((g.members ?? []).map((m: Member) => [m.user.id, m])),
      presences: new Map((g.presences ?? []).map((p: any) => [p.user.id, p])),
      voice: new Map((g.voice_states ?? []).map((v: any) => [v.user_id, v])),
      emojis: g.emojis ?? [],
      stickers: g.stickers ?? []
    })
  }

  private applyReaction(type: string, d: any): void {
    const m = this.raw.get(d.message_id)
    if (!m) return
    const same = (r: any): boolean => (d.emoji?.id ? r.emoji.id === d.emoji.id : r.emoji.name === d.emoji?.name)
    let list: any[] = (m.reactions ?? []).map((r: any) => ({ ...r }))
    const mine = d.user_id === this.me.id
    const found = list.find(same)
    if (type === 'MESSAGE_REACTION_ADD') {
      if (found) {
        found.count++
        found.me ||= mine
      } else list.push({ emoji: d.emoji, count: 1, me: mine })
    } else if (type === 'MESSAGE_REACTION_REMOVE' && found) {
      found.count--
      if (mine) found.me = false
      list = list.filter((r) => r.count > 0)
    } else if (type === 'MESSAGE_REACTION_REMOVE_ALL') list = []
    else if (type === 'MESSAGE_REACTION_REMOVE_EMOJI') list = list.filter((r) => !same(r))
    m.reactions = list
    this.on.messageUpdate(this.toMessage(m))
  }

  /** Reactions and partial edits only patch messages, so keep the active channel's originals. */
  private remember(m: any): void {
    if (m.channel_id === this.activeChannel) this.raw.set(m.id, m)
  }

  private learnMembers(guild: Guild, m: any): void {
    if (m.member && !m.webhook_id) guild.members.set(m.author.id, { ...m.member, user: m.author })
    for (const u of m.mentions ?? []) if (u.member) guild.members.set(u.id, { ...u.member, user: u })
  }

  private addDM(channelId: string, user: User): void {
    this.dms.set(channelId, user)
    this.on.dm({ channelId, userId: user.id, name: nameOf(user), avatar: avatarOf(user, 64) })
    this.emitStatuses()
  }

  private noteLast(channelId: string, id: string): void {
    const c = this.guildOf(channelId)?.channels.get(channelId)
    if (c) c.last_message_id = id
  }

  private presenceOf(userId: string): { shared: boolean; p?: { status: string; activities: any[]; client_status?: Record<string, string> } } {
    let shared = false
    for (const g of this.guilds.values()) {
      const p = g.presences.get(userId)
      if (p) return { shared: true, p }
      shared ||= g.members.has(userId)
    }
    return { shared }
  }

  private emitStatuses(): void {
    clearTimeout(this.statusTimer)
    this.statusTimer = setTimeout(() => {
      const out: Record<string, DMStatus> = {}
      for (const u of this.dms.values()) {
        const { shared, p } = this.presenceOf(u.id)
        out[u.id] = {
          // Without a server in common, or without the intent, Discord does not say.
          status: this.missing.presences || !shared ? '' : statusOf(p) || 'offline',
          activity: this.activityText(p?.activities)
        }
      }
      this.on.statuses(out)
    }, 200)
  }

  private emitGuilds(): void {
    this.emitStatuses()
    clearTimeout(this.guildTimer)
    this.guildTimer = setTimeout(() => {
      this.on.guilds([...this.guilds.values()].map((g) => this.toGuildInfo(g)))
      this.on.user(this.botUser())
    }, 120)
  }

  private emitMembers(guildId: string, delay = 1500): void {
    if (guildId !== this.activeGuild) return
    clearTimeout(this.memberTimer)
    this.memberTimer = setTimeout(() => {
      const g = this.guilds.get(guildId)
      if (g) this.on.members(guildId, this.memberList(g))
    }, delay)
  }

  // ---- views --------------------------------------------------------------

  private botUser(): BotUser {
    return {
      id: this.me.id,
      appId: this.appId,
      name: nameOf(this.me),
      avatar: avatarOf(this.me, 128),
      banner: bannerOf(this.me),
      bannerColor: hex(this.me.accent_color),
      guildCount: this.guilds.size
    }
  }

  private displayName(m: Member): string {
    return m.nick || nameOf(m.user)
  }

  private topRole(g: Guild, m: Member | undefined, test: (r: Role) => boolean): Role | null {
    let best: Role | null = null
    for (const id of m?.roles ?? []) {
      const r = g.roles.get(id)
      if (r && test(r) && (!best || r.position > best.position)) best = r
    }
    return best
  }

  private colorOf(g: Guild, m?: Member): string | null {
    return hex(this.topRole(g, m, (r) => r.color !== 0)?.color)
  }

  private guildOf(channelId: string): Guild | undefined {
    for (const g of this.guilds.values()) if (g.channels.has(channelId) || g.threads.has(channelId)) return g
    return undefined
  }

  private permsIn(g: Guild, ch: Channel): bigint {
    const roles = g.members.get(this.me.id)?.roles ?? []
    const base = guildPermissions(g, this.me.id, roles)
    const source = g.threads.has(ch.id) ? g.channels.get(ch.parent_id!) : ch
    return channelPermissions(base, g.id, this.me.id, roles, source?.permission_overwrites)
  }

  private toGuildInfo(g: Guild): GuildInfo {
    const order = (a: Channel, b: Channel): number => {
      const voice = (c: Channel): number => (c.type === TYPE.voice || c.type === TYPE.stage ? 1 : 0)
      return voice(a) - voice(b) || (a.position ?? 0) - (b.position ?? 0) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1)
    }
    const all = [...g.channels.values()].sort(order)
    const cats: CategoryInfo[] = [{ id: null, name: null, channels: [] }]
    for (const c of all) if (c.type === TYPE.category) cats.push({ id: c.id, name: c.name, channels: [] })
    const threads = [...g.threads.values()].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? 1 : -1))
    for (const c of all) {
      const kind = KINDS[c.type]
      const hidden = !!kind && !has(this.permsIn(g, c), 'ViewChannel')
      if (!kind || (hidden && !this.showHidden)) continue
      const info: ChannelInfo = {
        id: c.id,
        name: c.name,
        type: kind,
        topic: c.topic ?? null,
        ...(hidden ? { hidden } : {}),
        voiceMembers: [],
        threads: threads.filter((th) => th.parent_id === c.id).map((th) => ({ id: th.id, name: th.name }))
      }
      for (const [userId, v] of g.voice) {
        const m = v.channel_id === c.id ? g.members.get(userId) : undefined
        if (m)
          info.voiceMembers.push({
            id: userId,
            name: this.displayName(m),
            avatar: avatarOf(m.user, 80, g.id, m),
            bot: !!m.user.bot,
            muted: !!(v.mute || v.self_mute || v.suppress),
            deaf: !!(v.deaf || v.self_deaf),
            live: !!v.self_stream,
            camera: !!v.self_video
          })
      }
      ;(cats.find((x) => x.id === (c.parent_id ?? null)) ?? cats[0]).channels.push(info)
    }
    return {
      id: g.id,
      name: g.name,
      icon: g.icon ? img(`icons/${g.id}`, g.icon, 96) : null,
      short: shortName(g.name),
      // An empty category shows only to a bot that can fill it.
      categories: cats.filter((c) => c.channels.length || (c.id && this.can(g.id, 'ManageChannels') && !all.some((x) => x.parent_id === c.id))),
      roles: highestFirst(g.roles.values()).filter((r) => r.id !== g.id).map(roleRef),
      memberCount: g.member_count,
      onlineCount: this.missing.presences ? null : g.presences.size
    }
  }

  private memberList(g: Guild): OnlineMember[] {
    const out: OnlineMember[] = []
    for (const m of g.members.values()) {
      const p = g.presences.get(m.user.id)
      if (!this.missing.presences && !p) continue
      const hoisted = this.topRole(g, m, (r) => r.hoist)
      out.push({
        id: m.user.id,
        name: this.displayName(m),
        bot: !!m.user.bot,
        status: statusOf(p),
        devices: Object.keys(p?.client_status ?? {}),
        activity: g.voice.has(m.user.id) ? t('In voice') : this.activityText(p?.activities),
        role: hoisted?.name ?? null,
        rank: hoisted?.position ?? -1,
        roleColor: this.colorOf(g, m),
        avatar: avatarOf(m.user, 64, g.id, m)
      })
    }
    return out.sort(byRank).slice(0, 300)
  }

  private activityText(activities: any[] = []): string {
    const custom = activities.find((a) => a.type === 4)
    if (custom?.state) return custom.state
    const a = activities.find((x) => x.type !== 4)
    if (!a) return ''
    const verb = { 1: t('Streaming {x}', { x: a.details ?? a.name }), 0: t('Playing {x}', { x: a.name }), 2: t('Listening to {x}', { x: a.name }), 3: t('Watching {x}', { x: a.name }) }
    return verb[a.type as 0 | 1 | 2 | 3] ?? a.name
  }

  private emojis(): EmojiInfo[] {
    return [...this.guilds.values()].flatMap((g) =>
      g.emojis
        .filter((e) => e.name && e.available !== false)
        .map((e) => ({
          name: e.name,
          id: e.id,
          animated: !!e.animated,
          url: emojiUrl(e.id, e.animated, 48)
        }))
    )
  }

  /** The names behind the mentions of a text that is still being written. */
  mentionsOf = (content: string, guildId: string | null): Mentions => this.mentionsIn({ content }, this.guilds.get(guildId ?? ''))

  private mentionsIn(m: any, g?: Guild): Mentions {
    const out: Mentions = { users: {}, roles: {}, channels: {} }
    const text = JSON.stringify([m.content, m.embeds, m.components, m.message_snapshots, m.referenced_message?.content])
    const users = byId<User>(m.mentions)
    for (const [, kind, id] of text.matchAll(/<(@!?|@&|#)(\d+)>/g)) {
      if (kind === '#') {
        const c = g?.channels.get(id) ?? g?.threads.get(id)
        if (c) out.channels[id] = c.name
      } else if (kind === '@&') {
        const r = g?.roles.get(id)
        if (r) out.roles[id] = { name: r.name, color: hex(r.color) }
      } else {
        const member = g?.members.get(id)
        const user = users.get(id)
        if (member) out.users[id] = this.displayName(member)
        else if (user) out.users[id] = nameOf(user)
        else if (id === this.me.id) out.users[id] = nameOf(this.me)
        else {
          const friend = [...this.dms.values()].find((u) => u.id === id)
          if (friend) out.users[id] = nameOf(friend)
        }
      }
    }
    return out
  }

  private toMessage(m: any): MessageData {
    const g = m.guild_id ? this.guilds.get(m.guild_id) : this.guildOf(m.channel_id)
    const member = m.webhook_id ? undefined : g?.members.get(m.author.id)
    const snapshot = m.message_snapshots?.[0]?.message
    const body = snapshot ?? m
    const ref = m.referenced_message
    const refMember = ref && !ref.webhook_id ? g?.members.get(ref.author.id) : undefined
    const files: AttachmentFile[] = (body.attachments ?? []).map((a: any) => {
      const ct = a.content_type ?? ''
      const kind = /^(image|video|audio)\//.exec(ct)?.[1] as AttachmentFile['kind'] | undefined
      return { url: a.url, name: a.filename, size: a.size, kind: kind ?? 'file', ...(a.filename?.startsWith('SPOILER_') ? { spoiler: true } : {}), ...(a.duration_secs && kind === 'audio' ? { secs: a.duration_secs, wave: a.waveform } : {}) }
    })
    const myRoles = g?.members.get(this.me.id)?.roles ?? []
    const pinged = new RegExp(`<@!?${this.me.id}>`).test(m.content ?? '')
    return {
      id: m.id,
      channelId: m.channel_id,
      guildId: g?.id ?? m.guild_id ?? null,
      parentId: g?.threads.get(m.channel_id)?.parent_id ?? null,
      flags: m.flags ?? 0,
      type: m.type,
      author: member ? this.displayName(member) : nameOf(m.author),
      authorId: m.author.id,
      bot: !!m.author.bot,
      isSelf: m.author.id === this.me.id,
      content: body.content ?? '',
      forwarded: !!snapshot,
      timestamp: Date.parse(m.timestamp),
      nonce: m.nonce === undefined ? undefined : String(m.nonce),
      edited: !!m.edited_timestamp,
      replyTo:
        m.type === 19 || m.type === 23
          ? {
              id: ref?.id ?? '',
              author: ref ? (refMember ? this.displayName(refMember) : nameOf(ref.author)) : '',
              content: ref ? (ref.content || textOf(ref.components)).slice(0, 160) : t('Original message was deleted'),
              avatar: ref ? avatarOf(ref.author, 32, g?.id, refMember) : null
            }
          : null,
      avatarUrl: avatarOf(m.author, 80, g?.id, member),
      roleColor: g ? this.colorOf(g, member) : null,
      files,
      stickers: (m.sticker_items ?? []).map((s: any) => ({
        name: s.name,
        url: stickerUrl(s)
      })),
      embeds: body.embeds ?? [],
      components: body.components ?? [],
      poll: m.poll
        ? {
            question: m.poll.question?.text ?? '',
            closed: !!m.poll.results?.is_finalized || Date.parse(m.poll.expiry) < Date.now(),
            answers: m.poll.answers.map((a: any) => ({
              text: [a.poll_media?.emoji?.id ? '' : a.poll_media?.emoji?.name, a.poll_media?.text].filter(Boolean).join(' '),
              votes: m.poll.results?.answer_counts?.find((c: any) => c.id === a.answer_id)?.count ?? 0
            }))
          }
        : null,
      mentionsMe:
        !!g && (pinged || !!m.mention_everyone || (m.mention_roles ?? []).some((id: string) => myRoles.includes(id))),
      directPing: pinged || !(g || m.guild_id),
      pinned: !!m.pinned,
      reactions: (m.reactions ?? []).map((r: any) => ({
        emoji: r.emoji.name ?? '❓',
        id: r.emoji.id ?? null,
        animated: !!r.emoji.animated,
        count: r.count,
        me: r.me
      })),
      mentions: this.mentionsIn(m, g)
    }
  }

  // ---- channels & messages ------------------------------------------------

  openChannel(channelId: string): ChannelView | null {
    const g = this.guildOf(channelId)
    const ch = g?.channels.get(channelId) ?? g?.threads.get(channelId)
    const dm = this.dms.get(channelId)
    if (!ch && !dm) return null
    this.activeChannel = channelId
    this.raw.clear()
    if (!g || !ch) {
      this.activeGuild = ''
      return {
        channelId,
        guildId: null,
        userId: dm!.id,
        name: nameOf(dm!),
        topic: null,
        isDM: true,
        isForum: false,
        isNews: false,
        isVoice: false,
        threads: [],
        canSend: true,
        canManageMessages: false,
        canPin: true,
        canThread: false,
        canManageChannel: false,
        maxFileBytes: 10 * MB
      }
    }
    const perms = this.permsIn(g, ch)
    const isThread = g.threads.has(channelId)
    this.activeGuild = g.id
    void this.loadMembers(g)
    return {
      channelId,
      guildId: g.id,
      name: ch.name,
      topic: ch.topic ?? null,
      isDM: false,
      isForum: KINDS[ch.type] === 'forum',
      isNews: ch.type === TYPE.announcement,
      isVoice: ch.type === TYPE.voice || ch.type === TYPE.stage,
      threads: [...g.threads.values()].filter((x) => x.parent_id === channelId).map((x) => ({ id: x.id, name: x.name })),
      canSend: has(perms, isThread ? 'SendMessagesInThreads' : 'SendMessages'),
      canManageMessages: has(perms, 'ManageMessages'),
      canPin: has(perms, 'PinMessages') || has(perms, 'ManageMessages'),
      canThread: !isThread && (ch.type === TYPE.text || ch.type === TYPE.announcement || KINDS[ch.type] === 'forum') && has(perms, 'CreatePublicThreads'),
      canManageChannel: !isThread && has(perms, 'ManageChannels'),
      maxFileBytes: (g.premium_tier >= 3 ? 100 : g.premium_tier === 2 ? 50 : 10) * MB
    }
  }

  private async loadMembers(g: Guild): Promise<void> {
    this.emitMembers(g.id, 0)
    if (this.missing.members || g.member_count > FULL_MEMBER_LIST_LIMIT) return
    g.membersLoaded ??= new Promise<void>((resolve) => {
      const done = (): void => {
        this.chunkWaiters.delete(g.id)
        resolve()
      }
      this.chunkWaiters.set(g.id, done)
      setTimeout(done, 15_000)
      this.gateway?.send(8, { guild_id: g.id, query: '', limit: 0, presences: !this.missing.presences })
    })
    await g.membersLoaded
    this.emitMembers(g.id, 0)
  }

  async history(channelId: string, limit: number, before?: string): Promise<HistoryPage> {
    const list: any[] = await this.rest.get(
      `/channels/${channelId}/messages?limit=${limit}${before ? `&before=${before}` : ''}`
    )
    list.reverse()
    for (const m of list) this.remember(m)
    return { messages: list.map((m) => this.toMessage(m)), hasMore: list.length === limit }
  }

  async openDM(userId: string): Promise<string> {
    const ch = await this.rest.post('/users/@me/channels', { recipient_id: userId })
    this.addDM(ch.id, ch.recipients[0])
    return ch.id
  }

  restoreDMs(list: DMInfo[]): void {
    for (const d of list)
      if (!this.dms.has(d.channelId)) this.dms.set(d.channelId, { id: d.userId, username: d.name })
  }

  send(channelId: string, content: string, opts: { replyTo?: string; files?: File[]; components?: ApiComponent[] | null; silent?: boolean; nonce?: string } = {}) {
    return result(
      this.rest.post(
        `/channels/${channelId}/messages`,
        {
          ...(opts.nonce && { nonce: opts.nonce, enforce_nonce: true }),
          ...(opts.components ? message(...opts.components) : { content: content || undefined, flags: opts.silent ? FLAG.silent : undefined }),
          message_reference: opts.replyTo ? { message_id: opts.replyTo, fail_if_not_exists: false } : undefined
        },
        opts.files
      )
    )
  }

  /** The message as Discord will send it back. Its ID is the time, like the real ones. */
  draft(channelId: string, content: string, replyTo?: MessageData): MessageData {
    const id = String((BigInt(Date.now()) - 1420070400000n) << 22n)
    const m = this.toMessage({ id, nonce: id, channel_id: channelId, author: this.me, type: 0, content, timestamp: new Date().toISOString() })
    return { ...m, waiting: true, mentionsMe: false, directPing: false, replyTo: replyTo ? { id: replyTo.id, author: replyTo.author, content: replyTo.content.slice(0, 160), avatar: replyTo.avatarUrl } : null }
  }

  sendVoice = (channelId: string, { file, secs, wave }: VoiceNote, replyTo?: string) =>
    result(this.rest.post(`/channels/${channelId}/messages`, {
      flags: FLAG.voice,
      attachments: [{ id: '0', filename: file.name, duration_secs: secs, waveform: wave }],
      message_reference: replyTo ? { message_id: replyTo, fail_if_not_exists: false } : undefined
    }, [file]))

  /** Null when the invite is over. */
  async inviteFacts(code: string): Promise<InviteFacts | null> {
    try {
      const i = await this.rest.get(`/invites/${encodeURIComponent(code)}?with_counts=true`)
      if (!i.guild) return null
      return {
        guildId: i.guild.id, guild: i.guild.name, icon: i.guild.icon ? `https://cdn.discordapp.com/icons/${i.guild.id}/${i.guild.icon}.webp?size=96` : '',
        channelId: i.channel?.id ?? '', channel: i.channel?.name ?? '', voice: i.channel?.type === 2 || i.channel?.type === 13,
        online: i.approximate_presence_count ?? 0, members: i.approximate_member_count ?? 0
      }
    } catch (e) {
      if (e instanceof DiscordError && e.status === 404) return null
      throw e
    }
  }

  editComponents = (channelId: string, id: string, components: ApiComponent[]) => result(this.rest.patch(`/channels/${channelId}/messages/${id}`, { components }))

  edit = (channelId: string, id: string, content: string) =>
    result(this.rest.patch(`/channels/${channelId}/messages/${id}`, { content }))

  remove(channelId: string, id: string) {
    this.erased.add(id)
    return result(this.rest.delete(`/channels/${channelId}/messages/${id}`))
  }

  /** Deletes several messages. Discord only takes the recent ones in one go, and not in direct messages. */
  async removeMany(channelId: string, ids: string[]): Promise<number> {
    for (const id of ids) this.erased.add(id)
    const inGuild = !!this.guildOf(channelId)
    const recent = inGuild ? ids.filter((id) => createdAt(id) > Date.now() - 13.9 * 86_400_000) : []
    const bulk = recent.length > 1 ? recent.slice(0, 100) : []
    if (bulk.length) await this.rest.post(`/channels/${channelId}/messages/bulk-delete`, { messages: bulk })
    for (const id of ids) if (!bulk.includes(id)) await this.rest.delete(`/channels/${channelId}/messages/${id}`)
    return ids.length
  }

  forward = (from: string, id: string, to: string) =>
    result(this.rest.post(`/channels/${to}/messages`, { message_reference: { type: 1, channel_id: from, message_id: id } }))

  /** Sends an announcement to the servers that follow the channel. */
  publish = (channelId: string, id: string) => result(this.rest.post(`/channels/${channelId}/messages/${id}/crosspost`, undefined))

  hidePreviews = (m: MessageData) => result(this.rest.patch(`/channels/${m.channelId}/messages/${m.id}`, { flags: m.flags | FLAG.noPreviews }))

  clearReactions = (channelId: string, id: string) => result(this.rest.delete(`/channels/${channelId}/messages/${id}/reactions`))

  async reactors(channelId: string, id: string, r: Reaction): Promise<Person[]> {
    const g = this.guildOf(channelId)
    const list: User[] = await this.rest.get(`/channels/${channelId}/messages/${id}/reactions/${encodeURIComponent(r.id ? `${r.emoji}:${r.id}` : r.emoji)}?limit=100`)
    return list.map((u) => {
      const m = g?.members.get(u.id)
      return { id: u.id, name: m ? this.displayName(m) : nameOf(u), avatar: avatarOf(u, 64, g?.id, m), bot: !!u.bot }
    })
  }

  sendSticker = (channelId: string, id: string) => result(this.rest.post(`/channels/${channelId}/messages`, { sticker_ids: [id] }))

  /** Those of the server: a bot cannot send the others. */
  stickers = (guildId: string): { id: string; name: string; url: string | null }[] =>
    (this.guilds.get(guildId)?.stickers ?? []).filter((s) => s.available !== false).map((s) => ({ id: s.id, name: s.name, url: stickerUrl(s) }))

  /** A message of the open channel as Discord sent it. */
  source = (id: string): unknown => this.raw.get(id)

  setShowHidden(on: boolean): void {
    if (this.showHidden === on) return
    this.showHidden = on
    if (this.guilds.size) this.emitGuilds()
  }

  /** Who can see a channel closed to the bot, as far as Discord says. */
  hiddenChannel(guildId: string, id: string): { name: string; topic: string; last: number | null; roles: RoleRef[] } | null {
    const g = this.guilds.get(guildId)
    const c = g?.channels.get(id)
    if (!g || !c) return null
    const open = (c.permission_overwrites ?? []).filter((o) => o.type === 0 && has(BigInt(o.allow), 'ViewChannel')).map((o) => o.id)
    const roles = highestFirst(g.roles.values()).filter((r) => r.id !== g.id && (open.includes(r.id) || has(BigInt(r.permissions), 'Administrator')))
    return { name: c.name, topic: c.topic ?? '', last: c.last_message_id ? createdAt(c.last_message_id) : null, roles: roles.map(roleRef) }
  }

  react(channelId: string, id: string, emoji: string, on: boolean) {
    const path = `/channels/${channelId}/messages/${id}/reactions/${encodeURIComponent(emoji)}/@me`
    return result(on ? this.rest.put(path) : this.rest.delete(path))
  }

  typing(channelId: string): void {
    this.rest.post(`/channels/${channelId}/typing`, undefined).catch(() => {})
  }

  async pins(channelId: string): Promise<MessageData[]> {
    const res = await this.rest.get(`/channels/${channelId}/messages/pins?limit=50`)
    return res.items.map((i: any) => this.toMessage(i.message))
  }

  pin(channelId: string, id: string, on: boolean) {
    const path = `/channels/${channelId}/messages/pins/${id}`
    return result(on ? this.rest.put(path) : this.rest.delete(path))
  }

  // ---- people -------------------------------------------------------------

  /** Everything Discord tells a bot about someone. */
  async profile(userId: string): Promise<ProfileData> {
    const user = await this.rest.get<User>(`/users/${userId}`)
    const active = this.guilds.get(this.activeGuild)
    const look = async (g: Guild): Promise<Member | undefined> => {
      const known = g.members.get(userId)
      if (known) return known
      const found = await this.rest.get<Member>(`/guilds/${g.id}/members/${userId}`).catch(() => undefined)
      if (found) g.members.set(userId, found)
      return found
    }
    const near = active ? [active] : [...this.guilds.values()].slice(0, 10)
    await Promise.all(near.map(look))
    const shared = [...this.guilds.values()].filter((g) => g.members.has(userId))
    const g = active
    const member = g?.members.get(userId)
    const { p } = this.presenceOf(userId)
    const banner = member?.banner ? img(`guilds/${g!.id}/users/${user.id}/banners`, member.banner, 600) : bannerOf(user)
    const flags = user.public_flags ?? 0
    const badges = BADGES.filter(([bit]) => flags & (1 << bit)).map(([, name, hash]) => ({ name: t(name), icon: badgeUrl(hash) }))
    // Discord does not tell bots who has Nitro, but only Nitro gives these two.
    if (!user.bot && (user.banner || user.avatar?.startsWith('a_'))) badges.push({ name: t('Nitro (they have a banner or an animated picture)'), icon: badgeUrl(NITRO) })
    const tag = user.primary_guild
    const decoration = (member?.avatar_decoration_data ?? user.avatar_decoration_data)?.asset
    const plate = user.collectibles?.nameplate?.asset
    return {
      id: user.id,
      username: handle(user),
      globalName: nameOf(user),
      displayName: member ? this.displayName(member) : nameOf(user),
      avatar: avatarOf(user, 256, g?.id, member),
      banner,
      bannerColor: hex(user.accent_color),
      bot: !!user.bot,
      verified: !!(flags & (1 << 16)),
      status: this.missing.presences || !shared.length ? '' : statusOf(p) || 'offline',
      devices: Object.keys(p?.client_status ?? {}),
      activities: (p?.activities ?? []).map((a: any): ActivityInfo => ({
        type: a.type,
        name: a.name,
        details: a.type === 4 ? (a.state ?? '') : (a.details ?? ''),
        state: a.type === 4 ? '' : (a.state ?? ''),
        emoji: a.emoji ? (a.emoji.id ? { url: emojiUrl(a.emoji.id, a.emoji.animated, 32) } : { text: a.emoji.name }) : null,
        image: activityImage(a),
        since: a.timestamps?.start ?? null
      })),
      badges,
      tag: tag?.identity_enabled && tag.tag ? { text: tag.tag, icon: tag.badge ? `${CDN}/guild-tag-badges/${tag.identity_guild_id}/${tag.badge}.png?size=32` : null } : null,
      decoration: decoration ? `${CDN}/avatar-decoration-presets/${decoration}.png?size=160&passthrough=true` : null,
      nameplate: plate ? `${CDN}/assets/collectibles/${plate}static.png` : null,
      boostingSince: member?.premium_since ? Date.parse(member.premium_since) : null,
      timedOutUntil: member?.communication_disabled_until && Date.parse(member.communication_disabled_until) > Date.now() ? Date.parse(member.communication_disabled_until) : null,
      owner: !!g && g.owner_id === user.id,
      servers: shared.map((x) => ({ id: x.id, name: x.name, icon: x.icon ? img(`icons/${x.id}`, x.icon, 64) : null })),
      roles: highestFirst(member?.roles.flatMap((id) => g!.roles.get(id) ?? []) ?? []).map(roleRef),
      roleColor: g ? this.colorOf(g, member) : null,
      createdAt: createdAt(user.id),
      joinedAt: member?.joined_at ? Date.parse(member.joined_at) : null
    }
  }

  async searchMembers(guildId: string, query: string): Promise<MemberDetail[]> {
    const g = this.guilds.get(guildId)
    if (!g) return []
    const found: Member[] = await this.rest.get(
      `/guilds/${guildId}/members/search?limit=20&query=${encodeURIComponent(query)}`
    )
    for (const m of found) g.members.set(m.user.id, m)
    return found.map((m) => this.toMemberDetail(g, m))
  }

  private toMemberDetail(g: Guild, m: Member): MemberDetail {
    return {
      id: m.user.id,
      name: this.displayName(m),
      username: m.user.username,
      avatar: avatarOf(m.user, 64, g.id, m),
      bot: !!m.user.bot,
      roleIds: m.roles,
      rank: this.topRole(g, m, () => true)?.position ?? 0,
      joinedAt: m.joined_at ? Date.parse(m.joined_at) : null
    }
  }

  async botProfile(): Promise<BotProfile> {
    const [app, me] = await Promise.all([this.rest.get('/applications/@me'), this.rest.get<User>('/users/@me')])
    this.me = { ...this.me, ...me }
    this.on.user(this.botUser())
    return { username: me.username, banner: bannerOf(me), description: app.description ?? '' }
  }

  editBotProfile(changes: { username?: string; description?: string; avatar?: string; banner?: string | null }): Promise<ActionResult> {
    const { description, ...user } = changes
    return result(
      (async () => {
        if (Object.keys(user).length) {
          this.me = { ...this.me, ...(await this.rest.patch('/users/@me', user)) }
          this.on.user(this.botUser())
        }
        if (description !== undefined) await this.rest.patch('/applications/@me', { description })
      })()
    )
  }

  // ---- server management --------------------------------------------------

  async guildDetail(guildId: string): Promise<GuildDetail | null> {
    const g = this.guilds.get(guildId)
    if (!g) return null
    await this.loadMembers(g)
    const mine = g.members.get(this.me.id)
    const perms = guildPermissions(g, this.me.id, mine?.roles ?? [])
    const counts = new Map<string, number>()
    for (const m of g.members.values()) for (const r of m.roles) counts.set(r, (counts.get(r) ?? 0) + 1)
    const channels = this.toGuildInfo(g).categories.flatMap((cat): ChannelDetail[] => [
      ...(cat.id ? [{ id: cat.id, name: cat.name!, topic: '', type: 'category' as const }] : []),
      ...cat.channels.map((c) => ({ id: c.id, name: c.name, topic: c.topic ?? '', type: c.type, slowmode: g.channels.get(c.id)?.rate_limit_per_user ?? 0, nsfw: !!g.channels.get(c.id)?.nsfw, parentId: g.channels.get(c.id)?.parent_id ?? null, bitrate: g.channels.get(c.id)?.bitrate, userLimit: g.channels.get(c.id)?.user_limit ?? 0 }))
    ])
    for (const c of g.channels.values())
      if (c.type === TYPE.category && !channels.some((x) => x.id === c.id))
        channels.push({ id: c.id, name: c.name, topic: '', type: 'category' })
    return {
      id: g.id,
      name: g.name,
      icon: g.icon ? img(`icons/${g.id}`, g.icon, 128) : null,
      community: g.features.includes('COMMUNITY'),
      boostLevel: g.premium_tier,
      ownerId: g.owner_id,
      memberCount: g.member_count,
      roles: highestFirst(g.roles.values()).map((r) => ({
        ...roleRef(r),
        permissions: names(r.permissions),
        position: r.position,
        memberCount: counts.get(r.id) ?? 0,
        hoist: r.hoist,
        mentionable: !!r.mentionable,
        managed: r.managed
      })),
      channels,
      members: [...g.members.values()]
        .map((m) => this.toMemberDetail(g, m))
        .sort(byRank)
        .slice(0, 1000),
      caps: {
        manageRoles: has(perms, 'ManageRoles'),
        manageChannels: has(perms, 'ManageChannels'),
        kick: has(perms, 'KickMembers'),
        ban: has(perms, 'BanMembers'),
        moderate: has(perms, 'ModerateMembers'),
        manageGuild: has(perms, 'ManageGuild'),
        auditLog: has(perms, 'ViewAuditLog'),
        expressions: has(perms, 'ManageExpressions'),
        webhooks: has(perms, 'ManageWebhooks'),
        events: has(perms, 'CreateEvents') || has(perms, 'ManageEvents'),
        rank: this.topRole(g, mine, () => true)?.position ?? 0,
        isOwner: g.owner_id === this.me.id
      }
    }
  }

  can(guildId: string, flag: Flag): boolean {
    const g = this.guilds.get(guildId)
    return !!g && has(guildPermissions(g, this.me.id, g.members.get(this.me.id)?.roles ?? []), flag)
  }

  hasFeature = (guildId: string, feature: string): boolean => !!this.guilds.get(guildId)?.features.includes(feature)

  /** Servers where the bot can open a voice channel for someone who is there too. */
  async callPlaces(userId: string): Promise<{ id: string; name: string }[]> {
    const able = [...this.guilds.values()].filter((g) => (['ManageChannels', 'ViewChannel', 'Connect'] as const).every((f) => this.can(g.id, f)))
    const there = await Promise.all(able.slice(0, 25).map(async (g) => {
      if (g.members.has(userId)) return true
      const found = await this.rest.get<Member>(`/guilds/${g.id}/members/${userId}`).catch(() => undefined)
      if (found) g.members.set(userId, found)
      return !!found
    }))
    return able.filter((_, i) => there[i]).map((g) => ({ id: g.id, name: g.name }))
  }

  /** Names and pictures of members. Those who left are not in it. */
  async faces(guildId: string, ids: string[]): Promise<FoundPerson[]> {
    const g = this.guilds.get(guildId)
    if (!g) return []
    const list = await Promise.all(ids.map(async (id) => g.members.get(id) ?? (await this.rest.get<Member>(`/guilds/${guildId}/members/${id}`).catch(() => undefined))))
    return list.filter((m) => !!m).map((m) => ({ id: m.user.id, name: this.displayName(m), username: m.user.username, avatar: avatarOf(m.user, 64, guildId, m) }))
  }

  private async makeChannel(guildId: string, name: string, kind: NewChannelKind, o: NewChannelOptions = {}): Promise<Channel> {
    const hidden = FLAGS.ViewChannel | (kind === 'voice' ? FLAGS.Connect : 0n)
    const deny = (o.private ? hidden : 0n) | (o.readOnly ? FLAGS.SendMessages : 0n)
    const c: Channel = await this.rest.post(`/guilds/${guildId}/channels`, {
      name: name.trim(),
      type: TYPE[kind],
      parent_id: o.parentId || undefined,
      topic: o.topic,
      // The bot keeps its own access, or it would lock itself out.
      permission_overwrites: deny
        ? [
            { id: guildId, type: 0, allow: '0', deny: deny.toString() },
            ...[{ id: this.me.id, type: 1 }, ...(o.userIds ?? []).map((id) => ({ id, type: 1 })), ...(o.roleIds ?? []).map((id) => ({ id, type: 0 }))].map((x) => ({ ...x, allow: deny.toString(), deny: '0' }))
          ]
        : undefined
    })
    this.guilds.get(guildId)?.channels.set(c.id, c)
    this.emitGuilds()
    return c
  }

  async createChannel(guildId: string, name: string, kind: NewChannelKind, options?: NewChannelOptions): Promise<ActionResult & { id?: string }> {
    let id = ''
    const r = await result(this.makeChannel(guildId, name, kind, options).then((c) => { id = c.id }))
    return { ...r, id }
  }

  /** Puts a channel before another one of the same category, or last when `beforeId` is null. */
  moveChannel(guildId: string, channelId: string, parentId: string | null, beforeId: string | null) {
    const g = this.guilds.get(guildId)
    const moved = g?.channels.get(channelId)
    if (!g || !moved) return result(Promise.reject(new DiscordError(404, 0, t('Channel not found.'))))
    if (moved.type === TYPE.category) return this.moveCategory(g, moved, beforeId)
    const voice = (c: Channel): boolean => c.type === TYPE.voice || c.type === TYPE.stage
    const list = [...g.channels.values()]
      .filter((c) => c.id !== channelId && c.type !== TYPE.category && (c.parent_id ?? null) === parentId && voice(c) === voice(moved))
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
    const at = list.findIndex((c) => c.id === beforeId)
    list.splice(at < 0 ? list.length : at, 0, moved)
    const body = list.map((c, position) => ({ id: c.id, position, ...(c === moved ? { parent_id: parentId } : {}) }))
    return result(this.rest.patch(`/guilds/${guildId}/channels`, body).then(() => {
      moved.parent_id = parentId
      list.forEach((c, position) => { c.position = position })
      this.emitGuilds()
    }))
  }

  /** Takes the place of another category. */
  private moveCategory(g: Guild, moved: Channel, targetId: string | null) {
    const list = [...g.channels.values()]
      .filter((c) => c.type === TYPE.category)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
    const to = list.findIndex((c) => c.id === targetId)
    list.splice(list.indexOf(moved), 1)
    list.splice(to, 0, moved)
    return result(this.rest.patch(`/guilds/${g.id}/channels`, list.map((c, position) => ({ id: c.id, position }))).then(() => {
      list.forEach((c, position) => { c.position = position })
      this.emitGuilds()
    }))
  }

  async createInvite(channelId: string, maxAge: number, maxUses: number): Promise<string> {
    const r = await this.rest.post(`/channels/${channelId}/invites`, { max_age: maxAge, max_uses: maxUses, unique: true })
    return `https://discord.gg/${r.code}`
  }

  /** Deletes the latest messages. Discord refuses to bulk delete those older than two weeks. */
  async purge(channelId: string, count: number, authorId?: string): Promise<number> {
    const all: any[] = await this.rest.get(`/channels/${channelId}/messages?limit=${authorId ? 100 : count}`)
    const list = authorId ? all.filter((m) => m.author.id === authorId).slice(0, count) : all
    const ids: string[] = list.filter((m) => !m.pinned && createdAt(m.id) > Date.now() - 13.9 * 86_400_000).map((m) => m.id)
    for (const id of ids) this.erased.add(id)
    if (ids.length === 1) await this.rest.delete(`/channels/${channelId}/messages/${ids[0]}`)
    else if (ids.length) await this.rest.post(`/channels/${channelId}/messages/bulk-delete`, { messages: ids })
    return ids.length
  }

  sendPoll(channelId: string, question: string, answers: string[], hours: number, multiple: boolean) {
    return result(this.rest.post(`/channels/${channelId}/messages`, {
      poll: { question: { text: question }, answers: answers.map((text) => ({ poll_media: { text } })), duration: hours, allow_multiselect: multiple }
    }))
  }

  editGuild(guildId: string, changes: { name?: string; icon?: string } & Partial<GuildSettings>) {
    return result(this.rest.patch(`/guilds/${guildId}`, changes).then((d) => {
      const g = this.guilds.get(guildId)
      if (g && d) Object.assign(g, { name: d.name, icon: d.icon })
      this.emitGuilds()
    }))
  }

  leaveGuild = (guildId: string) => result(this.rest.delete(`/users/@me/guilds/${guildId}`))

  private keepRole = (guildId: string) => (r: Role): Role => {
    this.guilds.get(guildId)?.roles.set(r.id, r)
    this.emitGuilds()
    return r
  }

  private makeRole = (guildId: string, name: string, color: number, hoist: boolean): Promise<Role> =>
    this.rest.post(`/guilds/${guildId}/roles`, { name, color, hoist, permissions: '0' }).then(this.keepRole(guildId))

  createRole = (guildId: string, name: string, color = 0xe4e4e7) => result(this.makeRole(guildId, name, color, true))

  editRole = (guildId: string, roleId: string, changes: { name?: string; color?: number; hoist?: boolean; mentionable?: boolean }) =>
    result(this.rest.patch(`/guilds/${guildId}/roles/${roleId}`, changes).then(this.keepRole(guildId)))

  setRolePermission(guildId: string, roleId: string, flag: Flag, on: boolean) {
    const now = BigInt(this.guilds.get(guildId)?.roles.get(roleId)?.permissions ?? 0)
    const permissions = String(on ? now | FLAGS[flag] : now & ~FLAGS[flag])
    return result(this.rest.patch(`/guilds/${guildId}/roles/${roleId}`, { permissions }).then(this.keepRole(guildId)))
  }

  /** `step` is 1 to go up, -1 to go down. */
  moveRole(guildId: string, roleId: string, step: 1 | -1) {
    const g = this.guilds.get(guildId)
    if (!g) return result(Promise.resolve())
    const order = [...g.roles.values()].filter((r) => r.id !== guildId).sort((x, y) => x.position - y.position || (BigInt(x.id) < BigInt(y.id) ? 1 : -1))
    const from = order.findIndex((r) => r.id === roleId)
    const to = from + step
    if (from < 0 || !order[to]) return result(Promise.resolve())
    ;[order[from], order[to]] = [order[to], order[from]]
    // Some servers have roles sharing a position, so everything up to the move is renumbered.
    const body = order.slice(0, Math.max(from, to) + 1).map((r, i) => ({ id: r.id, position: i + 1 }))
    return result(this.rest.patch(`/guilds/${guildId}/roles`, body).then((list: Role[]) => list.forEach(this.keepRole(guildId))))
  }

  deleteRole = (guildId: string, roleId: string) =>
    result(this.rest.delete(`/guilds/${guildId}/roles/${roleId}`).then(() => {
      this.guilds.get(guildId)?.roles.delete(roleId)
      this.emitGuilds()
    }))

  setNickname = (guildId: string, userId: string, nick: string) =>
    result(this.rest.patch(`/guilds/${guildId}/members/${userId === this.me.id ? '@me' : userId}`, { nick }))

  async bans(guildId: string): Promise<BanInfo[]> {
    const list: any[] = await this.rest.get(`/guilds/${guildId}/bans?limit=200`)
    return list.map((b) => ({ id: b.user.id, name: nameOf(b.user), avatar: avatarOf(b.user, 64), reason: b.reason ?? '' }))
  }

  unban = (guildId: string, userId: string) => result(this.rest.delete(`/guilds/${guildId}/bans/${userId}`))

  async auditLog(guildId: string): Promise<AuditEntry[]> {
    const d = await this.rest.get(`/guilds/${guildId}/audit-logs?limit=50`)
    const who = new Map<string, string>(d.users.map((u: User) => [u.id, nameOf(u)]))
    const g = this.guilds.get(guildId)
    return d.audit_log_entries.map((e: any) => ({
      id: e.id,
      action: e.action_type,
      by: who.get(e.user_id) ?? '?',
      target:
        who.get(e.target_id) ?? g?.channels.get(e.target_id)?.name ?? g?.roles.get(e.target_id)?.name ??
        e.changes?.find((c: any) => c.key === 'name')?.old_value ?? '',
      reason: e.reason ?? '',
      at: createdAt(e.id)
    }))
  }

  modRules = (guildId: string): Promise<ModRule[]> => this.rest.get(`/guilds/${guildId}/auto-moderation/rules`)

  saveModRule = (guildId: string, rule: Partial<ModRule>) =>
    result(rule.id
      ? this.rest.patch(`/guilds/${guildId}/auto-moderation/rules/${rule.id}`, { enabled: rule.enabled, trigger_metadata: rule.trigger_metadata })
      : this.rest.post(`/guilds/${guildId}/auto-moderation/rules`, { event_type: 1, actions: [{ type: 1 }], enabled: true, ...rule }))

  removeModRule = (guildId: string, id: string) => result(this.rest.delete(`/guilds/${guildId}/auto-moderation/rules/${id}`))

  guildEmojis = (guildId: string): { name: string; id: string; animated: boolean }[] =>
    (this.guilds.get(guildId)?.emojis ?? []).map((e) => ({ name: e.name, id: e.id, animated: !!e.animated }))

  addEmoji = (guildId: string, name: string, image: string) => result(this.rest.post(`/guilds/${guildId}/emojis`, { name, image, roles: [] }))

  removeEmoji = (guildId: string, id: string) => result(this.rest.delete(`/guilds/${guildId}/emojis/${id}`))

  /** Adds what the template has and the server lacks. Nothing existing is changed or removed. */
  applyTemplate(guildId: string, tpl: ServerTemplate, step: (done: number, total: number) => void) {
    return result((async () => {
      const g = this.guilds.get(guildId)!
      const total = tpl.roles.length + tpl.categories.reduce((n, c) => n + 1 + c.channels.length, 0)
      let done = 0
      const same = (a: string, b: string): boolean => bareName(a).toLowerCase() === bareName(b).toLowerCase()
      const staff: string[] = []
      for (const r of tpl.roles) {
        const role = [...g.roles.values()].find((x) => same(x.name, r.name)) ?? (await this.makeRole(guildId, r.name, r.color, true))
        if (r.staff) staff.push(role.id)
        step(++done, total)
      }
      const find = (name: string, kind: NewChannelKind): Channel | undefined =>
        [...g.channels.values()].find((c) => same(c.name, name) && (kind === 'category' || kind === 'voice' ? c.type === TYPE[kind] : c.type !== TYPE.category && c.type !== TYPE.voice))
      for (const cat of tpl.categories) {
        if (cat.channels.every((c) => find(c.name, c.kind))) {
          step((done += 1 + cat.channels.length), total)
          continue
        }
        const options = { private: cat.private, roleIds: staff }
        const parent = find(cat.name, 'category') ?? (await this.makeChannel(guildId, decorate(cat.name, 'category'), 'category', options))
        step(++done, total)
        for (const c of cat.channels) {
          if (!find(c.name, c.kind)) {
            const made = await this.makeChannel(guildId, decorate(c.name, c.kind), c.kind, { ...options, parentId: parent.id, topic: c.topic, readOnly: c.readOnly })
            if (c.embed) await this.rest.post(`/channels/${made.id}/messages`, message(box([text(`## ${c.embed.title}`), text(c.embed.description)])))
          }
          step(++done, total)
        }
      }
    })())
  }

  editChannel(channelId: string, changes: { name?: string; topic?: string; rate_limit_per_user?: number; nsfw?: boolean; bitrate?: number; user_limit?: number; parent_id?: string | null }) {
    return result(this.rest.patch(`/channels/${channelId}`, changes).then((c) => {
      this.guildOf(channelId)?.channels.set(channelId, c)
      this.emitGuilds()
    }))
  }

  deleteChannel(channelId: string) {
    return result(this.rest.delete(`/channels/${channelId}`).then(() => {
      this.guildOf(channelId)?.channels.delete(channelId)
      this.emitGuilds()
    }))
  }

  channelPermissions(channelId: string): ChannelOverwrite[] {
    const ch = this.guildOf(channelId)?.channels.get(channelId)
    return (ch?.permission_overwrites ?? []).map((o) => ({ targetId: o.id, member: o.type === 1, allow: names(o.allow), deny: names(o.deny) }))
  }

  setChannelPermission(channelId: string, roleId: string, flag: Flag, value: PermValue, type: 0 | 1 = 0) {
    const ch = this.guildOf(channelId)?.channels.get(channelId)
    if (!ch) return result(Promise.reject(new DiscordError(404, 0, t('Channel not found.'))))
    const old = ch.permission_overwrites?.find((o) => o.id === roleId)
    const bit = FLAGS[flag]
    const allow = (BigInt(old?.allow ?? 0) & ~bit) | (value === 'allow' ? bit : 0n)
    const deny = (BigInt(old?.deny ?? 0) & ~bit) | (value === 'deny' ? bit : 0n)
    const next = { id: roleId, type, allow: allow.toString(), deny: deny.toString() }
    return result(
      this.rest.put(`/channels/${channelId}/permissions/${roleId}`, { type, allow: next.allow, deny: next.deny }).then(() => {
        ch.permission_overwrites = [...(ch.permission_overwrites ?? []).filter((o) => o.id !== roleId), next]
        this.emitGuilds()
      })
    )
  }

  /** Lists a role or a member in the channel's permissions, with nothing changed yet. */
  addOverwrite(channelId: string, targetId: string, type: 0 | 1) {
    return this.setChannelPermission(channelId, targetId, 'ViewChannel', 'neutral', type)
  }

  removeOverwrite(channelId: string, targetId: string) {
    return result(this.rest.delete(`/channels/${channelId}/permissions/${targetId}`).then(() => {
      const ch = this.guildOf(channelId)?.channels.get(channelId)
      if (ch) ch.permission_overwrites = ch.permission_overwrites?.filter((o) => o.id !== targetId)
      this.emitGuilds()
    }))
  }

  /** Whether the channel has the same permissions as its category. */
  isSynced(channelId: string): boolean {
    const g = this.guildOf(channelId)
    const ch = g?.channels.get(channelId)
    const parent = ch?.parent_id ? g!.channels.get(ch.parent_id) : undefined
    const key = (c?: Channel): string => JSON.stringify((c?.permission_overwrites ?? []).filter((o) => o.allow !== '0' || o.deny !== '0').map((o) => [o.id, String(o.allow), String(o.deny)]).sort())
    return !parent || key(ch) === key(parent)
  }

  syncChannel(channelId: string) {
    const g = this.guildOf(channelId)
    const parent = g?.channels.get(g.channels.get(channelId)?.parent_id ?? '')
    return result(this.rest.patch(`/channels/${channelId}`, { permission_overwrites: parent?.permission_overwrites ?? [] }).then((c) => {
      g?.channels.set(channelId, c)
      this.emitGuilds()
    }))
  }

  // ---- server options -------------------------------------------------------

  async guildSettings(guildId: string): Promise<GuildSettings> {
    const g = await this.rest.get(`/guilds/${guildId}`)
    return {
      verification_level: g.verification_level ?? 0,
      default_message_notifications: g.default_message_notifications ?? 0,
      explicit_content_filter: g.explicit_content_filter ?? 0,
      system_channel_id: g.system_channel_id ?? null,
      system_channel_flags: g.system_channel_flags ?? 0,
      afk_channel_id: g.afk_channel_id ?? null,
      afk_timeout: g.afk_timeout ?? 300,
      premium_progress_bar_enabled: !!g.premium_progress_bar_enabled
    }
  }

  async invites(guildId: string): Promise<InviteInfo[]> {
    const list: any[] = await this.rest.get(`/guilds/${guildId}/invites`)
    return list.map((i) => ({
      code: i.code, by: i.inviter ? nameOf(i.inviter) : '', channel: i.channel?.name ?? '', uses: i.uses ?? 0, maxUses: i.max_uses ?? 0,
      expires: i.max_age ? Date.parse(i.created_at) + i.max_age * 1000 : null
    }))
  }

  deleteInvite = (code: string) => result(this.rest.delete(`/invites/${code}`))

  async webhooks(guildId: string): Promise<WebhookInfo[]> {
    const list: any[] = await this.rest.get(`/guilds/${guildId}/webhooks`)
    const g = this.guilds.get(guildId)
    return list.map((w) => ({
      id: w.id, name: w.name ?? '', channel: g?.channels.get(w.channel_id)?.name ?? '',
      avatar: w.avatar ? img(`avatars/${w.id}`, w.avatar, 64) : null,
      url: w.token ? `https://discord.com/api/webhooks/${w.id}/${w.token}` : null
    }))
  }

  createWebhook = (channelId: string, name: string) => result(this.rest.post(`/channels/${channelId}/webhooks`, { name }))

  deleteWebhook = (id: string) => result(this.rest.delete(`/webhooks/${id}`))

  async events(guildId: string): Promise<ScheduledEvent[]> {
    const list: any[] = await this.rest.get(`/guilds/${guildId}/scheduled-events?with_user_count=true`)
    const g = this.guilds.get(guildId)
    return list
      .map((e) => ({ id: e.id, name: e.name, description: e.description ?? '', start: Date.parse(e.scheduled_start_time), where: e.entity_metadata?.location ?? g?.channels.get(e.channel_id)?.name ?? '', interested: e.user_count ?? 0 }))
      .sort((a, b) => a.start - b.start)
  }

  createEvent(guildId: string, e: { name: string; description: string; start: Date; hours: number; channelId: string; location: string }) {
    return result(this.rest.post(`/guilds/${guildId}/scheduled-events`, {
      name: e.name,
      description: e.description || undefined,
      privacy_level: 2,
      scheduled_start_time: e.start.toISOString(),
      scheduled_end_time: new Date(e.start.getTime() + e.hours * 3_600_000).toISOString(),
      ...(e.channelId ? { entity_type: 2, channel_id: e.channelId } : { entity_type: 3, entity_metadata: { location: e.location } })
    }))
  }

  deleteEvent = (guildId: string, id: string) => result(this.rest.delete(`/guilds/${guildId}/scheduled-events/${id}`))

  /** Starts a thread on a message, or a post in a forum when there is a first message. */
  async createThread(channelId: string, name: string, from: { messageId?: string; content?: string }): Promise<ActionResult & { id?: string }> {
    let id = ''
    const path = `/channels/${channelId}` + (from.messageId ? `/messages/${from.messageId}` : '') + '/threads'
    const r = await result(this.rest.post(path, { name, ...(from.content ? { message: { content: from.content } } : {}) }).then((c) => {
      id = c.id
      this.guildOf(channelId)?.threads.set(c.id, c)
      this.emitGuilds()
    }))
    return { ...r, id }
  }

  get id(): string {
    return this.me.id
  }

  /** Enters a voice channel, moves to another, changes the microphone, or leaves with null. */
  setVoice(guildId: string, channelId: string | null, muted: boolean, deaf: boolean): void {
    this.gateway?.send(4, { guild_id: guildId, channel_id: channelId, self_mute: muted, self_deaf: deaf })
  }

  voiceRights(guildId: string, channelId: string): { connect: boolean; speak: boolean } {
    const g = this.guilds.get(guildId)
    const ch = g?.channels.get(channelId)
    if (!g || !ch) return { connect: false, speak: false }
    const perms = this.permsIn(g, ch)
    return { connect: has(perms, 'ViewChannel') && has(perms, 'Connect'), speak: has(perms, ch.type === TYPE.stage ? 'MuteMembers' : 'Speak') }
  }

  /** On a stage, everyone starts in the audience. */
  goOnStage = (guildId: string, channelId: string) => result(this.rest.patch(`/guilds/${guildId}/voice-states/@me`, { channel_id: channelId, suppress: false }))

  /** The others in a voice channel. */
  voicePeople = (guildId: string, channelId: string): string[] =>
    [...(this.guilds.get(guildId)?.voice ?? [])].filter(([id, v]) => v.channel_id === channelId && id !== this.me.id).map(([id]) => id)

  /** The voice channel someone is in. */
  voiceOf = (guildId: string, userId: string): string | undefined => this.guilds.get(guildId)?.voice.get(userId)?.channel_id

  voiceMuted = (guildId: string, userId: string): boolean => {
    const v = this.guilds.get(guildId)?.voice.get(userId)
    return !!v && !!(v.mute || v.self_mute || v.suppress)
  }

  disconnectVoice = (guildId: string, userId: string) => result(this.rest.patch(`/guilds/${guildId}/members/${userId}`, { channel_id: null }))

  // ---- unread while away ------------------------------------------------------

  /** The latest message of each readable channel, to spot what arrived while the app was closed. */
  latest(): { id: string; last: string }[] {
    const out: { id: string; last: string }[] = []
    for (const g of this.guilds.values())
      for (const c of g.channels.values())
        if (c.last_message_id && (c.type === TYPE.text || c.type === TYPE.announcement) && has(this.permsIn(g, c), 'ViewChannel')) out.push({ id: c.id, last: c.last_message_id })
    return out
  }

  /** Last message Discord announced in a channel, even deleted since. */
  lastOf(channelId: string): string | undefined {
    for (const g of this.guilds.values()) {
      const c = g.channels.get(channelId) ?? g.threads.get(channelId)
      if (c) return c.last_message_id ?? undefined
    }
  }

  dmChannels = (): string[] => [...this.dms.keys()]

  async since(channelId: string, after: string): Promise<MessageData[]> {
    const list: any[] = await this.rest.get(`/channels/${channelId}/messages?limit=50&after=${after}`)
    return list.reverse().map((m) => this.toMessage(m))
  }

  // ---- modules ----------------------------------------------------------------

  call = <T = any>(method: string, path: string, body?: unknown): Promise<T> => this.rest.request<T>(method, path, { body })

  selfId = (): string => this.me.id
  applicationId = (): string => this.appId
  guildName = (guildId: string): string => this.guilds.get(guildId)?.name ?? ''
  memberCount = (guildId: string): number => this.guilds.get(guildId)?.member_count ?? 0
  hasChannel = (guildId: string, id: string): boolean => !!this.guilds.get(guildId)?.channels.has(id)
  hasRole = (guildId: string, id: string): boolean => !!this.guilds.get(guildId)?.roles.has(id)
  topicOf = (channelId: string): string => this.guildOf(channelId)?.channels.get(channelId)?.topic ?? ''
  portrait = (user: User): string => avatarOf(user, 256)
  bornAt = createdAt

  /** Whether permissions given by Discord include one. */
  allows = (permissions: string, flag: Flag): boolean => has(BigInt(permissions), 'Administrator') || has(BigInt(permissions), flag)

  private topOf = (g: Guild, roles: string[]): number => Math.max(0, ...roles.map((id) => g.roles.get(id)?.position ?? 0))

  outranks(guildId: string, actor: { user: { id: string }; roles: string[] }, targetId: string, targetRoles: string[]): boolean {
    const g = this.guilds.get(guildId)
    if (!g || targetId === g.owner_id) return false
    return actor.user.id === g.owner_id || this.topOf(g, actor.roles) > this.topOf(g, targetRoles)
  }

  roleBelow(guildId: string, roleId: string, actor: { user: { id: string }; roles: string[] }): boolean {
    const g = this.guilds.get(guildId)
    const role = g?.roles.get(roleId)
    return !!g && !!role && (actor.user.id === g.owner_id || this.topOf(g, actor.roles) > role.position)
  }

  // What Discord sends along with a command, for those typed in the app.
  asMember(guildId: string, channelId: string) {
    const g = this.guilds.get(guildId)!
    const ch = g.channels.get(channelId) ?? g.threads.get(channelId)
    const m = g.members.get(this.me.id)
    return { user: this.me, roles: m?.roles ?? [], joined_at: m?.joined_at, permissions: (ch ? this.permsIn(g, ch) : 0n).toString() }
  }

  async lookUp(guildId: string, userId: string): Promise<{ users: Record<string, User>; members?: Record<string, Member> }> {
    const m: Member | null = await this.rest.get(`/guilds/${guildId}/members/${userId}`).catch((e) => {
      if (e.status === 404) return null
      throw e
    })
    if (!m) return { users: { [userId]: await this.rest.get<User>(`/users/${userId}`) } }
    this.guilds.get(guildId)?.members.set(userId, m)
    return { users: { [userId]: m.user }, members: { [userId]: m } }
  }

  knownNames = (guildId: string): Record<string, string> =>
    Object.fromEntries([...(this.guilds.get(guildId)?.members.values() ?? [])].map((m) => [m.user.id, this.displayName(m)]))

  /** Whether the bot is placed above a role, so that it may give or delete it. */
  aboveRole = (guildId: string, roleId: string): boolean =>
    this.roleBelow(guildId, roleId, { user: this.me, roles: this.guilds.get(guildId)?.members.get(this.me.id)?.roles ?? [] })

  serverFacts(guildId: string) {
    const g = this.guilds.get(guildId)!
    return { name: g.name, ownerId: g.owner_id, members: g.member_count, channels: [...g.channels.values()].filter((c) => c.type !== TYPE.category).length, roles: g.roles.size - 1, boost: g.premium_tier, createdAt: createdAt(g.id) }
  }

  /** People of the bot's servers whose username, name or nickname matches. Exact usernames come first. */
  async findPeople(query: string): Promise<FoundPerson[]> {
    const q = query.trim().replace(/^@/, '').toLowerCase()
    if (q.length < 2) return []
    const out = new Map<string, FoundPerson>()
    const take = (g: Guild, m: Member): void => {
      if (m.user.bot || m.user.id === this.me.id || out.has(m.user.id)) return
      if ([m.user.username, m.user.global_name, m.nick].some((n) => n?.toLowerCase().includes(q))) out.set(m.user.id, { id: m.user.id, name: this.displayName(m), username: m.user.username, avatar: avatarOf(m.user, 64, g.id, m) })
    }
    for (const g of this.guilds.values()) for (const m of g.members.values()) take(g, m)
    await Promise.all([...this.guilds.values()].slice(0, 10).map(async (g) => {
      const found: Member[] = await this.rest.get(`/guilds/${g.id}/members/search?limit=10&query=${encodeURIComponent(q)}`).catch(() => [])
      for (const m of found) { g.members.set(m.user.id, m); take(g, m) }
    }))
    const score = (p: FoundPerson): number => (p.username.toLowerCase() === q ? 0 : p.username.toLowerCase().startsWith(q) ? 1 : p.name.toLowerCase().startsWith(q) ? 2 : 3)
    return [...out.values()].sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name)).slice(0, 8)
  }

  private access = (FLAGS.ViewChannel | FLAGS.SendMessages | FLAGS.ReadMessageHistory | FLAGS.AttachFiles).toString()

  /** The ticket this person can still see. */
  ticketOf = (guildId: string, userId: string): string | undefined =>
    [...(this.guilds.get(guildId)?.channels.values() ?? [])].find((c) => c.topic === `ticket:${userId}` && c.permission_overwrites?.some((o) => o.id === userId && has(BigInt(o.allow), 'ViewChannel')))?.id

  letIn = (channelId: string, userId: string): Promise<unknown> => this.rest.put(`/channels/${channelId}/permissions/${userId}`, { type: 1, allow: this.access, deny: '0' })

  async openTicket(guildId: string, userId: string, name: string, parentId: string, staffRoleId: string): Promise<string> {
    const allow = this.access
    const c: Channel = await this.rest.post(`/guilds/${guildId}/channels`, {
      name, type: TYPE.text, topic: `ticket:${userId}`, parent_id: parentId || undefined,
      permission_overwrites: [
        { id: guildId, type: 0, allow: '0', deny: FLAGS.ViewChannel.toString() },
        { id: this.me.id, type: 1, allow, deny: '0' },
        { id: userId, type: 1, allow, deny: '0' },
        ...(staffRoleId ? [{ id: staffRoleId, type: 0, allow, deny: '0' }] : [])
      ]
    })
    this.guilds.get(guildId)?.channels.set(c.id, c)
    this.emitGuilds()
    return c.id
  }

  setMemberRole(guildId: string, userId: string, roleId: string, add: boolean) {
    const path = `/guilds/${guildId}/members/${userId}/roles/${roleId}`
    return result((add ? this.rest.put(path) : this.rest.delete(path)).then(() => {
      const m = this.guilds.get(guildId)?.members.get(userId)
      if (m) m.roles = add ? [...new Set([...m.roles, roleId])] : m.roles.filter((r) => r !== roleId)
    }))
  }

  private forget = (guildId: string, userId: string) => (): void => {
    this.guilds.get(guildId)?.members.delete(userId)
    this.emitMembers(guildId, 0)
  }

  kick = (guildId: string, userId: string, reason?: string) =>
    result(this.rest.request('DELETE', `/guilds/${guildId}/members/${userId}`, { reason }).then(this.forget(guildId, userId)))

  ban = (guildId: string, userId: string, reason?: string) =>
    result(this.rest.request('PUT', `/guilds/${guildId}/bans/${userId}`, { body: {}, reason }).then(this.forget(guildId, userId)))

  timeout = (guildId: string, userId: string, minutes: number, reason?: string) =>
    result(
      this.rest.request('PATCH', `/guilds/${guildId}/members/${userId}`, {
        body: { communication_disabled_until: minutes ? new Date(Date.now() + minutes * 60_000).toISOString() : null },
        reason
      })
    )
}
