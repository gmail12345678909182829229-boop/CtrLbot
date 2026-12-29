import type { Bot } from './discord/bot'
import { t } from './i18n'

/**
 * Reading on the PC clears the phone, and the other way round. There is no server: the devices share one silent
 * message, which the bot keeps in its private conversation with its owner. Editing a message notifies nobody.
 */
const TAG = 'ctrlbot=read.'
const MOST = 60
const WAIT = 1500
const SILENT = 4096

type Read = Record<string, string>
let place: { channel: string; message: string } | null = null
let sent = ''
let timer: ReturnType<typeof setTimeout> | undefined

const pack = (read: Read): string =>
  Object.entries(read).sort(([, a], [, b]) => (BigInt(a) > BigInt(b) ? -1 : 1)).slice(0, MOST).map(([c, m]) => `${BigInt(c).toString(36)}.${BigInt(m).toString(36)}`).join('_')
const number = (s: string): string => String([...s].reduce((n, c) => n * 36n + BigInt(parseInt(c, 36)), 0n))
const unpack = (text: string): Read => Object.fromEntries(text.split('_').filter((x) => /^[a-z0-9]+\.[a-z0-9]+$/.test(x)).map((x) => x.split('.').map(number)))
const packed = (m: any): string | undefined => m?.embeds?.[0]?.url?.split(TAG)[1]
const body = (text: string): object => ({
  embeds: [{ title: t('CtrLbot sync'), description: t('This message lets your devices know what you already read. Keep it, there is nothing to do.'), url: `https://discord.com/channels/@me?${TAG}${text}` }]
})

/** Finds the message, or writes it the first time. Gives what the other devices read. */
export async function startSync(bot: Bot, read: Read): Promise<Read> {
  stopSync()
  const app = await bot.call<any>('GET', '/applications/@me')
  const owner: string = app.team?.owner_user_id ?? app.owner.id
  const { id: channel } = await bot.call<any>('POST', '/users/@me/channels', { recipient_id: owner })
  const latest = await bot.call<any[]>('GET', `/channels/${channel}/messages?limit=100`)
  const found = latest.find((m) => m.author.id === bot.id && packed(m) !== undefined)
  if (found) {
    place = { channel, message: found.id }
    return unpack(packed(found)!)
  }
  const made = await bot.call<any>('POST', `/channels/${channel}/messages`, { flags: SILENT, ...body((sent = pack(read))) })
  place = { channel, message: made.id }
  return {}
}

export function stopSync(): void {
  clearTimeout(timer)
  place = null
  sent = ''
}

export function shareRead(bot: Bot, read: Read): void {
  if (!place) return
  clearTimeout(timer)
  timer = setTimeout(() => {
    const text = pack(read)
    if (!place || text === sent) return
    sent = text
    void bot.call('PATCH', `/channels/${place.channel}/messages/${place.message}`, body(text)).catch(() => { sent = '' })
  }, WAIT)
}

/** What another device read, if this is about it. */
export function heardRead(bot: Bot, type: string, d: any): Read | null {
  if (!place || (type !== 'MESSAGE_UPDATE' && type !== 'MESSAGE_CREATE') || d.guild_id || d.author?.id !== bot.id) return null
  const text = packed(d)
  if (text === undefined || text === sent) return null
  place = { channel: d.channel_id, message: d.id }
  return unpack(text)
}
