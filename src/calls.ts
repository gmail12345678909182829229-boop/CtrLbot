import { t } from './i18n'
import { loadCallRooms, saveCallRooms } from './storage'
import { bot, useStore, voice } from './store'
import type { CallRoom } from './types'

/**
 * Discord does not let bots ring someone in private messages. A call goes through a voice channel instead,
 * made for the two of them on a server they share, and deleted when the bot hangs up.
 */
export async function callPerson(guildId: string, dm: string, userId: string, name: string): Promise<boolean> {
  const made = await bot().createChannel(guildId, `📞 ${name}`.slice(0, 90), 'voice', { private: true, userIds: [userId] })
  if (!made.ok || !made.id) {
    useStore.getState().toast(made.ok ? t('Channel not found.') : made.error, 'error')
    return false
  }
  const room: CallRoom = { guildId, channelId: made.id, userId, dm, at: Date.now() }
  // Noted first: if the page closes now, the channel is still found and deleted later.
  saveCallRooms([...loadCallRooms(), room])
  await voice.join(guildId, room.channelId)
  if (useStore.getState().voice?.channelId !== room.channelId) {
    await close(room.channelId)
    return false
  }
  useStore.setState({ callRoom: room })
  const sent = await bot().send(dm, `📞 ${t('Join me in voice:')} https://discord.com/channels/${guildId}/${room.channelId}`)
  if (!sent.ok) {
    useStore.getState().toast(sent.error, 'error')
    voice.leave()
    return false
  }
  return true
}

const closing = new Set<string>()

/** Only ever deletes a channel that a call made. */
async function close(channelId: string): Promise<void> {
  if (closing.has(channelId) || !loadCallRooms().some((r) => r.channelId === channelId)) return
  closing.add(channelId)
  if (useStore.getState().callRoom?.channelId === channelId) useStore.setState({ callRoom: null })
  const r = await bot().deleteChannel(channelId)
  if (r.ok) saveCallRooms(loadCallRooms().filter((x) => x.channelId !== channelId))
  // Tried again at the next change on the server.
  else setTimeout(() => closing.delete(channelId), 60_000)
}

/** Channels left behind when the page closed during a call: deleted once nobody is in them. */
function sweep(): void {
  const rooms = loadCallRooms()
  if (!rooms.length) return
  const { guilds, voice: now } = useStore.getState()
  for (const r of rooms) {
    const guild = guilds.find((g) => g.id === r.guildId)
    if (!guild || Date.now() - r.at < 60_000 || now?.channelId === r.channelId) continue
    const channel = guild.categories.flatMap((c) => c.channels).find((c) => c.id === r.channelId)
    if (!channel) saveCallRooms(loadCallRooms().filter((x) => x.channelId !== r.channelId))
    else if (!channel.voiceMembers.length) void close(r.channelId)
  }
}

useStore.subscribe((s, before) => {
  if (before.voice && before.voice.channelId !== s.voice?.channelId) void close(before.voice.channelId)
  if (s.guilds !== before.guilds) sweep()
})
