export const FLAGS = {
  CreateInvite: 1n << 0n,
  KickMembers: 1n << 1n,
  BanMembers: 1n << 2n,
  Administrator: 1n << 3n,
  ManageChannels: 1n << 4n,
  ManageGuild: 1n << 5n,
  AddReactions: 1n << 6n,
  ViewAuditLog: 1n << 7n,
  PrioritySpeaker: 1n << 8n,
  Stream: 1n << 9n,
  ViewChannel: 1n << 10n,
  SendMessages: 1n << 11n,
  SendTTSMessages: 1n << 12n,
  ManageMessages: 1n << 13n,
  EmbedLinks: 1n << 14n,
  AttachFiles: 1n << 15n,
  ReadMessageHistory: 1n << 16n,
  MentionEveryone: 1n << 17n,
  UseExternalEmojis: 1n << 18n,
  ViewGuildInsights: 1n << 19n,
  Connect: 1n << 20n,
  Speak: 1n << 21n,
  MuteMembers: 1n << 22n,
  DeafenMembers: 1n << 23n,
  MoveMembers: 1n << 24n,
  UseVAD: 1n << 25n,
  ChangeNickname: 1n << 26n,
  ManageNicknames: 1n << 27n,
  ManageRoles: 1n << 28n,
  ManageWebhooks: 1n << 29n,
  ManageExpressions: 1n << 30n,
  UseApplicationCommands: 1n << 31n,
  RequestToSpeak: 1n << 32n,
  ManageEvents: 1n << 33n,
  ManageThreads: 1n << 34n,
  CreatePublicThreads: 1n << 35n,
  CreatePrivateThreads: 1n << 36n,
  UseExternalStickers: 1n << 37n,
  SendMessagesInThreads: 1n << 38n,
  UseEmbeddedActivities: 1n << 39n,
  ModerateMembers: 1n << 40n,
  UseSoundboard: 1n << 42n,
  CreateGuildExpressions: 1n << 43n,
  CreateEvents: 1n << 44n,
  UseExternalSounds: 1n << 45n,
  SendVoiceMessages: 1n << 46n,
  SetVoiceChannelStatus: 1n << 48n,
  SendPolls: 1n << 49n,
  UseExternalApps: 1n << 50n,
  PinMessages: 1n << 51n,
  BypassSlowmode: 1n << 52n
} as const

export type Flag = keyof typeof FLAGS

export type PermissionScope = 'server' | 'text' | 'voice' | 'all'

/** Every permission, grouped as Discord groups them. The scope says which channels can override it. */
export const PERMISSION_GROUPS: { title: string; flags: [Flag, string, PermissionScope][] }[] = [
  {
    title: 'General',
    flags: [
      ['ViewChannel', 'View channels', 'all'],
      ['ManageChannels', 'Manage channels', 'all'],
      ['ManageRoles', 'Manage roles and permissions', 'all'],
      ['ManageWebhooks', 'Manage webhooks', 'all'],
      ['ManageGuild', 'Manage server', 'server'],
      ['ViewAuditLog', 'View audit log', 'server'],
      ['ViewGuildInsights', 'View server insights', 'server'],
      ['CreateGuildExpressions', 'Create emoji and stickers', 'server'],
      ['ManageExpressions', 'Manage emoji and stickers', 'server']
    ]
  },
  {
    title: 'Members',
    flags: [
      ['CreateInvite', 'Create invites', 'all'],
      ['ChangeNickname', 'Change own nickname', 'server'],
      ['ManageNicknames', 'Manage nicknames', 'server'],
      ['KickMembers', 'Kick members', 'server'],
      ['BanMembers', 'Ban members', 'server'],
      ['ModerateMembers', 'Time out members', 'server']
    ]
  },
  {
    title: 'Text channels',
    flags: [
      ['SendMessages', 'Send messages', 'all'],
      ['SendMessagesInThreads', 'Send messages in threads', 'text'],
      ['CreatePublicThreads', 'Create public threads', 'text'],
      ['CreatePrivateThreads', 'Create private threads', 'text'],
      ['EmbedLinks', 'Embed links', 'all'],
      ['AttachFiles', 'Attach files', 'all'],
      ['AddReactions', 'Add reactions', 'all'],
      ['UseExternalEmojis', 'Use external emoji', 'all'],
      ['UseExternalStickers', 'Use external stickers', 'all'],
      ['MentionEveryone', 'Mention @everyone and all roles', 'all'],
      ['ManageMessages', 'Manage messages', 'all'],
      ['PinMessages', 'Pin messages', 'text'],
      ['BypassSlowmode', 'Bypass slow mode', 'all'],
      ['ManageThreads', 'Manage threads', 'text'],
      ['ReadMessageHistory', 'Read message history', 'all'],
      ['SendTTSMessages', 'Send text-to-speech messages', 'all'],
      ['SendVoiceMessages', 'Send voice messages', 'all'],
      ['SendPolls', 'Create polls', 'all'],
      ['UseApplicationCommands', 'Use commands', 'all'],
      ['UseExternalApps', 'Use external apps', 'all']
    ]
  },
  {
    title: 'Voice channels',
    flags: [
      ['Connect', 'Connect', 'voice'],
      ['Speak', 'Speak', 'voice'],
      ['Stream', 'Video and screen sharing', 'voice'],
      ['UseEmbeddedActivities', 'Use activities', 'voice'],
      ['UseSoundboard', 'Use soundboard', 'voice'],
      ['UseExternalSounds', 'Use external sounds', 'voice'],
      ['UseVAD', 'Use voice activity', 'voice'],
      ['PrioritySpeaker', 'Priority speaker', 'voice'],
      ['MuteMembers', 'Mute members', 'voice'],
      ['DeafenMembers', 'Deafen members', 'voice'],
      ['MoveMembers', 'Move members', 'voice'],
      ['SetVoiceChannelStatus', 'Set voice channel status', 'voice'],
      ['RequestToSpeak', 'Request to speak', 'voice']
    ]
  },
  {
    title: 'Events',
    flags: [
      ['CreateEvents', 'Create events', 'voice'],
      ['ManageEvents', 'Manage events', 'voice']
    ]
  },
  { title: 'Advanced', flags: [['Administrator', 'Administrator (everything)', 'server']] }
]

const ALL = (1n << 60n) - 1n

export function has(perms: bigint, flag: Flag): boolean {
  return (perms & FLAGS[flag]) !== 0n
}

export function names(bits: string): Flag[] {
  const value = BigInt(bits)
  return (Object.keys(FLAGS) as Flag[]).filter((f) => has(value, f))
}

interface RoleLike {
  id: string
  permissions: string
}
interface Overwrite {
  id: string
  allow: string
  deny: string
}

export function guildPermissions(
  guild: { id: string; owner_id: string; roles: Map<string, RoleLike> },
  userId: string,
  roleIds: string[]
): bigint {
  if (guild.owner_id === userId) return ALL
  let perms = 0n
  for (const id of [guild.id, ...roleIds]) perms |= BigInt(guild.roles.get(id)?.permissions ?? 0)
  return has(perms, 'Administrator') ? ALL : perms
}

export function channelPermissions(
  base: bigint,
  guildId: string,
  userId: string,
  roleIds: string[],
  overwrites: Overwrite[] = []
): bigint {
  if (base === ALL) return ALL
  let perms = base
  const apply = (allow: bigint, deny: bigint): void => {
    perms = (perms & ~deny) | allow
  }
  const everyone = overwrites.find((o) => o.id === guildId)
  if (everyone) apply(BigInt(everyone.allow), BigInt(everyone.deny))
  let allow = 0n
  let deny = 0n
  for (const o of overwrites) {
    if (o.id !== guildId && roleIds.includes(o.id)) {
      allow |= BigInt(o.allow)
      deny |= BigInt(o.deny)
    }
  }
  apply(allow, deny)
  const own = overwrites.find((o) => o.id === userId)
  if (own) apply(BigInt(own.allow), BigInt(own.deny))
  return perms
}
