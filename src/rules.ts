import type { MessageData, NotificationMode, Settings } from './types'

/** Whether one of these channels or servers is muted, for good or for a while. */
export const isMuted = (s: Settings, ...ids: (string | null | undefined)[]): boolean =>
  ids.some((id) => !!id && (s.mutedChannels.includes(id) || (s.mutedUntil[id] ?? 0) > Date.now()))

const homes = (m: MessageData): (string | null)[] => [m.channelId, m.parentId, m.guildId]

export const silenced = (s: Settings, m: MessageData): boolean => !!s.ignored[m.authorId] || isMuted(s, ...homes(m))

/** The choice closest to the message wins: its channel, then its server, then the general one. */
export function levelOf(s: Settings, m: MessageData): NotificationMode {
  const id = homes(m).find((x) => x && s.levels[x])
  return id ? s.levels[id] : s.notificationMode
}

/** Whether the message speaks to the bot: a mention, a direct message or a chosen word. */
export function concerns(s: Settings, m: MessageData): boolean {
  if (m.directPing || (s.pingEveryone && m.mentionsMe)) return true
  const text = m.content.toLowerCase()
  return s.keywords.some((word) => text.includes(word.toLowerCase()))
}

export function wants(s: Settings, m: MessageData): boolean {
  const level = levelOf(s, m)
  return level === 'all' || (level === 'pings' && concerns(s, m))
}
