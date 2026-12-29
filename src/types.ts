export type NotificationMode = 'all' | 'pings' | 'none'
export type Language = 'auto' | 'fr' | 'en'

/** Whatever Discord gives an ID to. */
export interface Named {
  id: string
  name: string
}

/** Someone or something shown with a picture. */
export interface Face extends Named {
  avatar: string
}

export interface Person extends Face {
  bot: boolean
}

export interface RoleRef extends Named {
  /** Null: the role does not change the colour of names. */
  color: string | null
}

export interface SavedBot extends Face {
  token: string
}

export interface Settings {
  language: Language
  theme: string
  colorTheme: string
  accent: string
  /** Behind the whole app: our logo, a picture kept on this device, plain, or the desktop of Windows. */
  wall: 'logo' | 'own' | 'none' | 'desk'
  /** Which glass these settings were made with. */
  glass: number
  /** When that picture was chosen, to know that it changed. */
  wallAt: number
  /** How visible the backdrop is, tint of the glass and how much it blurs. */
  wallShow: number
  fog: number
  blur: number
  compactMessages: boolean
  spellcheck: boolean
  historyLimit: number
  notificationMode: NotificationMode
  sound: boolean
  /** Red number on every new message, not only on mentions. */
  countAll: boolean
  /** Channels and servers muted for good. */
  mutedChannels: string[]
  /** Until when others are muted, by ID. */
  mutedUntil: Record<string, number>
  /** Notifications chosen for one channel or server, by ID. */
  levels: Record<string, NotificationMode>
  /** Cards shown inside the app, where, and for how many seconds. 0 keeps them until they are closed. */
  inApp: boolean
  cardPlace: 'top' | 'right' | 'bottom'
  cardSeconds: number
  /** Notifications say who writes, not what. */
  hideText: boolean
  tone: string
  volume: number
  /** Reading here clears the notifications of the other devices. */
  sync: boolean
  /** Nothing pops up while the bot's status is "do not disturb". */
  quietDnd: boolean
  /** @everyone and the bot's roles count as mentions. */
  pingEveryone: boolean
  keywords: string[]
  /** Names of the people whose messages are folded, by ID. */
  ignored: Record<string, string>
  pinnedDMs: string[]
  /** Private notes about people, by ID. */
  notes: Record<string, string>
  /** How often each emoji was used. */
  emojiUse: Record<string, number>
  extensions: Record<string, boolean>
  replacements: [string, string][]
  css: string
  /** Texts ready to insert: [name, text]. */
  snippets: [string, string][]
  saved: SavedMessage[]
  gifs: Gif[]
  /** Channels of the tab strip. */
  recent: string[]
  serverOrder: string[]
  showMembers: boolean
  lastGuildId: string
  lastChannels: Record<string, string>
  presenceStatus: string
  presenceType: number
  presenceText: string
  streamTitle: string
  /** Twitch or YouTube link. */
  streamUrl: string
  /** Voice: chosen devices ('' for the usual one), volume, and what the browser cleans up. */
  voiceInput: string
  voiceOutput: string
  voiceVolume: number
  noise: boolean
  echo: boolean
  /** The microphone only opens while a key, or the button, is held. */
  pushToTalk: boolean
  talkKey: string
  /** Volume of each person, by ID. */
  volumes: Record<string, number>
}

export type ChannelKind = 'text' | 'voice' | 'announcement' | 'forum' | 'stage'

export type ThreadInfo = Named

/** Someone in a voice channel. */
export interface Talker extends Face {
  id: string
  bot: boolean
  muted: boolean
  deaf: boolean
  /** Shows their screen or a game. */
  live: boolean
  camera: boolean
}

/** The call the bot is in. */
export interface VoiceState {
  guildId: string
  channelId: string
  state: 'joining' | 'on' | 'again'
  since: number
  muted: boolean
  deaf: boolean
  /** Encrypted end to end. */
  secure: boolean
  /** Why nobody hears the bot, if so. */
  silent: 'mic' | 'rights' | null
  /** To the voice server and back, in ms. */
  ping?: number
  /** The sound of the PC goes in the call too. */
  sharing?: boolean
}

export interface ChannelInfo extends Named {
  /** The bot cannot open it. Only listed with the extension that asks for it. */
  hidden?: boolean
  type: ChannelKind
  topic: string | null
  threads: ThreadInfo[]
  /** Who is talking there, for voice channels. */
  voiceMembers: Talker[]
}

/** Channels outside any category are grouped under a null one. */
export interface CategoryInfo extends Record<keyof Named, string | null> {
  channels: ChannelInfo[]
}

export interface GuildInfo extends Named {
  icon: string | null
  /** Letters shown in place of a missing icon. */
  short: string
  memberCount: number
  /** Null when Discord does not say. */
  onlineCount: number | null
  roles: RoleRef[]
  categories: CategoryInfo[]
}

/** Names behind the IDs of a message. */
export interface Mentions extends Record<'users' | 'channels', Record<string, string>> {
  roles: Record<string, Omit<RoleRef, 'id'>>
}

export interface Reaction {
  /** The character, or the name of a server's emoji, which also has an ID. */
  emoji: string
  id: string | null
  animated: boolean
  me: boolean
  count: number
}

export interface AttachmentFile {
  spoiler?: boolean
  url: string
  name: string
  size: number
  kind: 'image' | 'video' | 'audio' | 'file'
  /** Of a voice message: its length, and how loud it is along the way. */
  secs?: number
  wave?: string
}

/** Where an invite link leads. */
export interface InviteFacts {
  guildId: string
  guild: string
  icon: string
  channelId: string
  channel: string
  voice: boolean
  online: number
  members: number
}

/** What is said with the bot in a private group. Kept in memory only. */
export interface GroupTalk {
  id: string
  name: string
  /** Lets the bot answer, until then and that many times. */
  token: string
  until: number
  left: number
  news: number
  lines: { id: string; author: string; avatar: string; text: string; at: number; mine: boolean }[]
}

export interface ApiEmbed {
  type?: string
  title?: string
  description?: string
  url?: string
  color?: number
  timestamp?: string
  author?: { name: string; url?: string; icon_url?: string; proxy_icon_url?: string }
  footer?: { text: string; icon_url?: string; proxy_icon_url?: string }
  image?: { url: string; proxy_url?: string }
  thumbnail?: { url: string; proxy_url?: string }
  video?: { url?: string; proxy_url?: string }
  provider?: { name?: string }
  fields?: { name: string; value: string; inline?: boolean }[]
}

export interface ApiComponent {
  type: number
  components?: ApiComponent[]
  accessory?: ApiComponent
  label?: string
  style?: number
  url?: string
  disabled?: boolean
  placeholder?: string
  content?: string
  emoji?: { id?: string; name?: string; animated?: boolean }
  media?: { url: string; proxy_url?: string }
  items?: { media: { url: string; proxy_url?: string } }[]
  file?: { url: string }
  name?: string
  accent_color?: number | null
  divider?: boolean
  custom_id?: string
  options?: { label: string; value: string; description?: string; emoji?: ApiComponent['emoji'] }[]
  channel_types?: number[]
  min_values?: number
  max_values?: number
  default_values?: { id: string; type: string }[]
}

/** A notification kept in the list. */
export interface Notice {
  /** ID of the message. */
  id: string
  channelId: string
  guildId: string | null
  /** Channel and server, or '' for a direct message. */
  where: string
  author: string
  avatar: string
  text: string
  at: number
  read: boolean
}

export interface SavedMessage extends Omit<Notice, 'read'> {
  botId: string
}

export interface Gif {
  url: string
  still: string
  video: string
}

/** A message to send later, or a reminder. */
export interface AgendaItem {
  id: string
  botId: string
  kind: 'send' | 'remind'
  at: number
  channelId: string
  where: string
  text: string
  silent?: boolean
  replyTo?: string
  /** What the reminder is about. */
  messageId?: string
  author?: string
  avatar?: string
  /** Why it did not leave. */
  state?: 'late' | 'cut' | 'failed'
  error?: string
}

export interface JournalLine {
  key: number
  what: 'join' | 'leave' | 'voiceIn' | 'voiceOut' | 'voiceMove'
  userId: string
  name: string
  avatar: string
  server: string
  channel?: string
  at: number
}

/** One card per conversation, for what just arrived. */
export interface CardData extends Notice {
  count: number
}

export interface MessageData {
  id: string
  channelId: string
  guildId: string | null
  /** The channel a thread belongs to. */
  parentId: string | null
  flags: number
  /** Deleted on Discord, still shown here. */
  gone?: boolean
  /** Shown before Discord has it. */
  waiting?: boolean
  /** Given by the app that sent it. */
  nonce?: string
  type: number
  author: string
  authorId: string
  bot: boolean
  isSelf: boolean
  content: string
  forwarded: boolean
  timestamp: number
  edited: boolean
  replyTo: { id: string; author: string; content: string; avatar: string | null } | null
  avatarUrl: string
  roleColor: string | null
  files: AttachmentFile[]
  stickers: { name: string; url: string | null }[]
  embeds: ApiEmbed[]
  components: ApiComponent[]
  poll: { question: string; closed: boolean; answers: { text: string; votes: number }[] } | null
  mentionsMe: boolean
  directPing: boolean
  pinned: boolean
  reactions: Reaction[]
  mentions: Mentions
}

/** A line of the member list. */
export interface OnlineMember extends Person {
  /** desktop, mobile, web. */
  devices: string[]
  status: string
  activity: string
  /** The role they are listed under, and how high it is. */
  role: string | null
  rank: number
  roleColor: string | null
}

export interface DMInfo {
  channelId: string
  userId: string
  name: string
  avatar: string
}

export interface BotUser {
  id: string
  appId: string
  name: string
  avatar: string
  banner: string | null
  bannerColor: string | null
  guildCount: number
}

export interface DMStatus {
  /** '' when Discord does not say. */
  status: string
  activity: string
}

export interface ChannelView {
  channelId: string
  /** The other person, in a direct message. */
  userId?: string
  guildId: string | null
  name: string
  topic: string | null
  isDM: boolean
  isForum: boolean
  isNews: boolean
  isVoice: boolean
  threads: ThreadInfo[]
  canSend: boolean
  canManageMessages: boolean
  canPin: boolean
  canThread: boolean
  canManageChannel: boolean
  maxFileBytes: number
}

export interface HistoryPage {
  messages: MessageData[]
  hasMore: boolean
}

export interface ActivityInfo {
  type: number
  name: string
  details: string
  state: string
  emoji: { url?: string; text?: string } | null
  image: string | null
  since: number | null
}

export interface ProfileData extends Omit<Person, 'name'> {
  username: string
  globalName: string
  displayName: string
  verified: boolean
  owner: boolean
  status: string
  /** desktop, mobile, web */
  devices: string[]
  activities: ActivityInfo[]

  banner: string | null
  bannerColor: string | null
  decoration: string | null
  nameplate: string | null
  badges: { name: string; icon: string }[]
  tag: { text: string; icon: string | null } | null

  roles: Omit<RoleRef, 'id'>[]
  roleColor: string | null
  servers: (Named & { icon: string | null })[]

  /** Dates in milliseconds. */
  createdAt: number
  joinedAt: number | null
  boostingSince: number | null
  timedOutUntil: number | null
}

export interface RoleDetail extends RoleRef {
  permissions: string[]
  position: number
  memberCount: number
  hoist: boolean
  mentionable: boolean
  /** Belongs to a bot or an integration: nobody can give it. */
  managed: boolean
}

export interface ChannelDetail {
  id: string
  name: string
  topic: string
  type: ChannelKind | 'category'
  slowmode?: number
  nsfw?: boolean
  parentId?: string | null
  bitrate?: number
  userLimit?: number
}

export interface MemberDetail extends Person {
  username: string
  joinedAt: number | null
  roleIds: string[]
  /** Position of their highest role. */
  rank: number
}

type Right = 'manageGuild' | 'manageRoles' | 'manageChannels' | 'moderate' | 'kick' | 'ban' | 'auditLog' | 'expressions' | 'webhooks' | 'events'

/** What the bot may do on a server. */
export interface Rights extends Record<Right, boolean> {
  isOwner: boolean
  /** Position of its highest role: it cannot touch what is at this height or above. */
  rank: number
}

export interface GuildDetail extends Named {
  icon: string | null
  ownerId: string
  community: boolean
  boostLevel: number
  memberCount: number
  caps: Rights
  channels: ChannelDetail[]
  roles: RoleDetail[]
  members: MemberDetail[]
}

export interface ChannelOverwrite {
  targetId: string
  member: boolean
  allow: string[]
  deny: string[]
}

/** Neutral leaves the choice to the category or the server. */
export type PermValue = 'neutral' | keyof Pick<ChannelOverwrite, 'allow' | 'deny'>

export interface BotProfile {
  username: string
  banner: string | null
  description: string
}

export interface EmojiInfo {
  name: string
  id: string
  animated: boolean
  url: string
}

export type ActionResult = { ok: true } | { ok: false; error: string }

/** The text boxes of the embed builder. */
export type EmbedText =
  | 'content' | 'title' | 'url' | 'description' | 'color'
  | 'image' | 'thumbnail'
  | 'authorName' | 'authorUrl'
  | 'footerText'
  | 'buttonLabel' | 'buttonUrl'

export interface EmbedDraft extends Record<EmbedText, string> {
  timestamp: boolean
  fields: { name: string; value: string }[]
}

/** Someone found by name in the bot's servers. */
export interface FoundPerson extends Named {
  username: string
  avatar: string
}

export type NewChannelKind = 'text' | 'voice' | 'category' | 'announcement' | 'forum'

export interface NewChannelOptions {
  parentId?: string | null
  topic?: string
  private?: boolean
  readOnly?: boolean
  /** Roles that keep access to a private or read-only channel. */
  roleIds?: string[]
  /** People who can come in a private channel. */
  userIds?: string[]
}

/** The voice channel made for a call with someone. */
export interface CallRoom {
  guildId: string
  channelId: string
  userId: string
  /** Their private messages. */
  dm: string
  at: number
}

export interface BanInfo {
  id: string
  name: string
  avatar: string
  reason: string
}

export interface AuditEntry {
  id: string
  action: number
  by: string
  target: string
  reason: string
  at: number
}

export interface ModRule {
  id: string
  name: string
  enabled: boolean
  trigger_type: number
  trigger_metadata: { keyword_filter?: string[]; presets?: number[]; mention_total_limit?: number }
}

export interface ServerTemplate {
  id: string
  name: string
  about: string
  roles: { name: string; color: number; staff?: boolean }[]
  categories: {
    name: string
    private?: boolean
    channels: { name: string; kind: NewChannelKind; topic?: string; readOnly?: boolean; embed?: { title: string; description: string } }[]
  }[]
}

export type SideMenu = { x: number; y: number; kind: 'category' | 'server' | 'member' | 'dm'; id: string; name: string; channelId?: string }

export type Dialog =
  | { kind: 'create'; guildId: string; parentId: string | null; category?: boolean }
  | { kind: 'invite'; channelId: string }
  | { kind: 'groups' }
  | { kind: 'newServer' }
  | { kind: 'call'; channelId: string; userId: string; name: string }
  | { kind: 'purge'; channelId: string; name: string }
  | { kind: 'nick'; guildId: string; userId: string; name: string }
  | { kind: 'poll'; channelId: string }
  | { kind: 'thread'; channelId: string; messageId?: string; name?: string }
  | { kind: 'install' }
  | { kind: 'notify'; id: string; name: string; what: 'channel' | 'server' | 'dm' }
  | { kind: 'forward'; channelId: string; id: string }
  | { kind: 'reactors'; channelId: string; id: string; reactions: Reaction[] }
  | { kind: 'texts'; channelId: string; id: string; components: ApiComponent[] }
  | { kind: 'raw'; id: string }
  | { kind: 'stamp' }
  | { kind: 'plan'; item: AgendaItem }
  | { kind: 'hidden'; guildId: string; id: string }
  | { kind: 'legal'; tab?: 'terms' | 'privacy' | 'data' | 'licence' }
  | { kind: 'news'; version: string; notes: string[]; update: boolean }

export interface GuildSettings {
  verification_level: number
  default_message_notifications: number
  explicit_content_filter: number
  system_channel_id: string | null
  /** Bits that turn off join, boost and other automatic messages. */
  system_channel_flags: number
  afk_channel_id: string | null
  afk_timeout: number
  premium_progress_bar_enabled: boolean
}

export interface InviteInfo {
  code: string
  by: string
  channel: string
  uses: number
  maxUses: number
  expires: number | null
}

export interface WebhookInfo {
  id: string
  name: string
  channel: string
  avatar: string | null
  url: string | null
}

export interface ScheduledEvent {
  id: string
  name: string
  description: string
  start: number
  where: string
  interested: number
}

export interface Giveaway {
  id: string
  channelId: string
  prize: string
  winners: number
  endsAt: number
  /** Null while it runs. */
  won: string[] | null
}

/** What the bot does by itself on one server while the app is open. */
/** One kind of ticket: a button or a line of the menu. */
export interface TicketKind {
  name: string
  emoji: string
  hint: string
  /** Empty: the role of the panel. */
  roleId: string
}

export interface TicketPanel {
  /** Ties the setup shown in Discord to the device that runs it. */
  key: string
  /** Empty until it is posted. */
  messageId: string
  channelId: string
  title: string
  text: string
  color: string
  image: string
  button: string
  menu: boolean
  roleId: string
  parentId: string
  /** First message of a ticket. */
  opening: string
  kinds: TicketKind[]
}

export interface GuildModules {
  welcome: { on: boolean; channelId: string; text: string }
  leave: { on: boolean; channelId: string; text: string }
  autorole: { on: boolean; roleId: string }
  replies: { on: boolean; list: { trigger: string; answer: string }[] }
  /** The single button of versions before 1.3. */
  tickets: { on: boolean; roleId: string; parentId: string }
  /** The panel being made. */
  panel?: TicketPanel
  panels: TicketPanel[]
  reactionRoles: { id: string; channelId: string; title: string; pairs: { emoji: string; roleId: string }[] }[]
  giveaways: Giveaway[]
}
