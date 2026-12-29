import { Commands, explained } from './commands'
import { heard } from './groups'
import { box, line, message, replacement, text } from './containers'
import type { Bot } from './discord/bot'
import { t } from './i18n'
import { Reply, Taken } from './reply'
import { Tickets } from './tickets'
import type { ApiComponent, Giveaway, GuildModules } from './types'

/** Runs in the page: Discord only reaches the bot through it, so nothing here works while the app is closed. */

const KEY = 'botcord:modules:'
const PARTY = '🎉'

export const emptyModules = (): GuildModules => ({
  welcome: { on: false, channelId: '', text: t('Welcome {user} to **{server}**! You are member number {count}.') },
  leave: { on: false, channelId: '', text: t('**{name}** left the server.') },
  autorole: { on: false, roleId: '' },
  replies: { on: false, list: [] },
  tickets: { on: false, roleId: '', parentId: '' },
  panels: [],
  reactionRoles: [],
  giveaways: []
})

type All = Record<string, GuildModules>

export function loadModules(botId: string): All {
  try {
    return JSON.parse(localStorage.getItem(KEY + botId) ?? '{}')
  } catch {
    return {}
  }
}

export const saveModules = (botId: string, all: All): void => localStorage.setItem(KEY + botId, JSON.stringify(all))

const fill = (text: string, user: any, bot: Bot, guildId: string): string => {
  const values: Record<string, string> = {
    user: `<@${user.id}>`,
    name: user.global_name || user.username,
    server: bot.guildName(guildId),
    count: String(bot.memberCount(guildId))
  }
  return text.replace(/\{(user|name|server|count)\}/g, (_, k) => values[k])
}

const plainText = (s: string): string => s.toLowerCase().replace(/’/g, "'").trim()

/** Whole words only: "ip" must not answer to "équipe". */
function triggered(message: string, trigger: string): boolean {
  const word = plainText(trigger).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return !!word && new RegExp(`(^|[^\\p{L}\\p{N}])${word}($|[^\\p{L}\\p{N}])`, 'u').test(plainText(message))
}

const giveawayBox = (g: Giveaway, count?: number): ApiComponent => box([
  text(`## ${PARTY} ${g.prize}`),
  text(g.won
    ? g.won.length
      ? t('Winner: {names}', { names: g.won.map((id) => `<@${id}>`).join(', ') })
      : t('Nobody took part.')
    : t('React with {emoji} to take part.', { emoji: PARTY }) + '\n' + t('Draw {when}', { when: `<t:${Math.floor(g.endsAt / 1000)}:R>` })),
  line(),
  text(`-# ${t('{n} winner(s)', { n: g.winners })}` + (count === undefined ? '' : ' · ' + t('{n} entries', { n: count })) + ` · <t:${Math.floor(g.endsAt / 1000)}:f>`)
])

function pick<T>(from: T[], n: number): T[] {
  const pool = [...from]
  const out: T[] = []
  while (out.length < n && pool.length) {
    const limit = Math.floor(2 ** 32 / pool.length) * pool.length
    let x: number
    do x = crypto.getRandomValues(new Uint32Array(1))[0]
    while (x >= limit)
    out.push(pool.splice(x % pool.length, 1)[0])
  }
  return out
}

export class Modules {
  private timer: ReturnType<typeof setInterval> | undefined
  private leader = false
  private release: () => void = () => {}
  private drawing = new Set<string>()
  private answered = new Map<string, number>()
  private stopped = false
  readonly tickets: Tickets
  readonly commands: Commands

  constructor(
    private bot: Bot,
    private botId: string,
    private read: () => All,
    private update: (guildId: string, change: Partial<GuildModules>) => void
  ) {
    this.tickets = new Tickets(bot, (guildId) => ({ ...emptyModules(), ...this.read()[guildId] }), update)
    this.commands = new Commands(bot, this.tickets, (guildId, g) => this.startGiveaway(guildId, g))
    const lead = (): void => {
      if (this.stopped) return
      this.leader = true
      this.timer = setInterval(() => void this.tick(), 10_000)
      setTimeout(() => void this.tick(), 3000)
    }
    // With the app open in two tabs, only one of them answers.
    if (navigator.locks)
      void navigator.locks.request('ctrlbot:' + this.botId, () => {
        lead()
        return this.stopped ? undefined : new Promise<void>((resolve) => { this.release = resolve })
      })
    else lead()
  }

  stop(): void {
    this.stopped = true
    this.leader = false
    clearInterval(this.timer)
    this.release()
  }

  private post = (channelId: string, body: object, ping: string[] = ['users']): Promise<any> =>
    this.bot.call('POST', `/channels/${channelId}/messages`, { allowed_mentions: { parse: ping }, ...body })

  async handle(type: string, d: any): Promise<void> {
    const guildId = d?.guild_id
    if (type === 'INTERACTION_CREATE' && !guildId) return heard(this.bot, d, this.leader).catch((e) => console.warn('group', e))
    if (!this.leader || !guildId) return
    if (type === 'INTERACTION_CREATE') return this.interaction(d)
    const m: GuildModules | undefined = this.read()[guildId]
    if (!m) return
    try {
      switch (type) {
        case 'GUILD_MEMBER_ADD':
          if (m.welcome.on && m.welcome.channelId) void this.post(m.welcome.channelId, message(box([{ type: 9, components: [text(fill(m.welcome.text, d.user, this.bot, guildId))], accessory: { type: 11, media: { url: this.bot.portrait(d.user) } } }]))).catch(() => {})
          if (m.autorole.on && m.autorole.roleId && !d.user.bot) await this.bot.call('PUT', `/guilds/${guildId}/members/${d.user.id}/roles/${m.autorole.roleId}`)
          break
        case 'GUILD_MEMBER_REMOVE':
          if (m.leave.on && m.leave.channelId) await this.post(m.leave.channelId, message(box([text(fill(m.leave.text, d.user, this.bot, guildId))])), [])
          break
        case 'MESSAGE_CREATE': {
          if (!m.replies.on || d.author.bot || d.webhook_id || !d.content) break
          const hit = m.replies.list.find((r) => triggered(d.content, r.trigger))
          const key = hit && d.channel_id + hit.trigger
          if (!hit || !key || Date.now() - (this.answered.get(key) ?? 0) < 5000) break
          this.answered.set(key, Date.now())
          await this.post(d.channel_id, { ...message(box([text(fill(hit.answer, d.author, this.bot, guildId))])), message_reference: { message_id: d.id, fail_if_not_exists: false } })
          break
        }
        case 'MESSAGE_REACTION_ADD':
        case 'MESSAGE_REACTION_REMOVE': {
          if (d.user_id === this.botId) break
          const pair = m.reactionRoles.find((x) => x.id === d.message_id)?.pairs.find((p) => p.emoji === (d.emoji.id ? `${d.emoji.name}:${d.emoji.id}` : d.emoji.name))
          if (pair) await this.bot.call(type === 'MESSAGE_REACTION_ADD' ? 'PUT' : 'DELETE', `/guilds/${guildId}/members/${d.user_id}/roles/${pair.roleId}`)
          break
        }
      }
    } catch (e) {
      console.warn('module', type, e)
    }
  }

  /** Commands, buttons, menus and forms. */
  private async interaction(d: any): Promise<void> {
    const reply = new Reply(this.bot, d)
    try {
      if (d.type === 2) await this.commands.handle(d, reply)
      else if ((d.type === 3 || d.type === 5) && String(d.data.custom_id).startsWith('ctrlbot:') && !(await this.commands.confirm(d, reply))) await this.tickets.handle(d, reply)
    } catch (e) {
      if (e instanceof Taken) return
      console.warn('interaction', e)
      await reply.say(explained(e)).catch(() => {})
    }
  }

  // ---- roles by reaction ----------------------------------------------------

  async postReactionRoles(guildId: string, channelId: string, title: string, pairs: { emoji: string; roleId: string }[]): Promise<void> {
    const show = (e: string): string => (/^\w+:\d+$/.test(e) ? `<:${e}>` : e)
    const msg = await this.post(channelId, { ...message(box([text(`## ${title}`), line(), text(pairs.map((p) => `${show(p.emoji)} <@&${p.roleId}>`).join('\n'))])) }, [])
    this.update(guildId, { reactionRoles: [...(this.read()[guildId]?.reactionRoles ?? []), { id: msg.id, channelId, title, pairs }] })
    for (const p of pairs) await this.bot.call('PUT', `/channels/${channelId}/messages/${msg.id}/reactions/${encodeURIComponent(p.emoji)}/@me`)
  }

  // ---- giveaways ------------------------------------------------------------

  async startGiveaway(guildId: string, g: Omit<Giveaway, 'id' | 'won'>): Promise<void> {
    const draft: Giveaway = { ...g, id: '', won: null }
    const msg = await this.post(g.channelId, message(giveawayBox(draft)), [])
    this.update(guildId, { giveaways: [{ ...draft, id: msg.id }, ...(this.read()[guildId]?.giveaways ?? [])].slice(0, 50) })
    await this.bot.call('PUT', `/channels/${g.channelId}/messages/${msg.id}/reactions/${encodeURIComponent(PARTY)}/@me`)
  }

  private async tick(): Promise<void> {
    if (!this.leader) return
    for (const [guildId, m] of Object.entries(this.read()))
      for (const g of m.giveaways ?? []) if (!g.won && g.endsAt <= Date.now()) await this.draw(guildId, g).catch(() => {})
  }

  /** Entries are the reactions kept by Discord, so none is lost while the app is closed. */
  async draw(guildId: string, g: Giveaway): Promise<void> {
    if (this.drawing.has(g.id)) return
    this.drawing.add(g.id)
    const save = (won: string[]): void =>
      this.update(guildId, { giveaways: (this.read()[guildId]?.giveaways ?? []).map((x) => (x.id === g.id ? { ...x, won, endsAt: Math.min(x.endsAt, Date.now()) } : x)) })
    try {
      const entries: string[] = []
      for (let after = '0', page = 0; page < 50; page++) {
        const list: any[] = await this.bot.call('GET', `/channels/${g.channelId}/messages/${g.id}/reactions/${encodeURIComponent(PARTY)}?limit=100&after=${after}`)
        entries.push(...list.filter((u) => !u.bot).map((u) => u.id))
        if (list.length < 100) break
        after = list.at(-1).id
      }
      const fresh = entries.filter((id) => !g.won?.includes(id))
      const won = pick(fresh.length ? fresh : entries, g.winners)
      save(won)
      await this.bot.call('PATCH', `/channels/${g.channelId}/messages/${g.id}`, replacement(giveawayBox({ ...g, won, endsAt: Math.min(g.endsAt, Date.now()) }, entries.length)))
      await this.post(g.channelId, {
        ...message(box([text(won.length ? `${PARTY} ` + t('Congratulations {names}! You win **{prize}**.', { names: won.map((id) => `<@${id}>`).join(', '), prize: g.prize }) : t('Nobody took part in **{prize}**.', { prize: g.prize }))])),
        message_reference: { message_id: g.id, fail_if_not_exists: false }
      })
    } catch (e) {
      // The message or its channel was deleted: nothing left to draw.
      if ((e as { status?: number }).status === 404) save([])
      throw e
    } finally {
      this.drawing.delete(g.id)
    }
  }
}
