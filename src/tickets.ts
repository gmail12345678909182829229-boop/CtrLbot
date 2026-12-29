import { box, button, colorOf, DANGER, emojiOf, failure, hidden, line, message, picture, PRIMARY, row, SECONDARY, SUCCESS, success, text } from './containers'
import type { Bot } from './discord/bot'
import { explain } from './discord/bot'
import { t } from './i18n'
import { formValues, type Answer } from './reply'
import type { ApiComponent, GuildModules, TicketKind, TicketPanel } from './types'

// The team and the category of each button travel in its ID: panels keep working
// from any device, after an update, and even once local data has been erased.
const OLD_OPEN = 'ctrlbot:ticket'
const OPEN = 'ctrlbot:t:'
const MENU = 'ctrlbot:tm'
const CLOSE = 'ctrlbot:close'
const CLAIM = 'ctrlbot:claim'
const REOPEN = 'ctrlbot:reopen'
const TRASH = 'ctrlbot:trash'
const BUILD = 'ctrlbot:b:'

export const MAX_KINDS = 10

export const emptyPanel = (): TicketPanel => ({
  key: crypto.randomUUID().slice(0, 8),
  messageId: '',
  channelId: '',
  title: '🎫 ' + t('Need help?'),
  text: t('Press the button: a private channel opens between you and the team.'),
  color: '#e4e4e7',
  image: '',
  button: t('Open a ticket'),
  menu: false,
  roleId: '',
  parentId: '',
  opening: t('Explain your problem here, the team will answer you.'),
  kinds: []
})

const target = (p: TicketPanel, k: TicketKind | null, i: number): string => `${k?.roleId || p.roleId}:${p.parentId}:${i}`

/** The panel as members see it. In a preview its buttons do nothing. */
export function panelBox(p: TicketPanel, preview = false): ApiComponent {
  const kinds: (TicketKind | null)[] = p.kinds.length ? p.kinds : [null]
  const parts: ApiComponent[] = []
  if (p.title.trim()) parts.push(text('## ' + p.title.trim()))
  if (p.text.trim()) parts.push(text(p.text.trim()))
  if (/^https?:\/\/\S+$/i.test(p.image.trim())) parts.push(picture(p.image.trim()))
  if (parts.length) parts.push(line())
  if (p.menu && p.kinds.length)
    parts.push(row({
      type: 3,
      custom_id: preview ? 'ctrlbot:p:menu' : MENU,
      placeholder: (p.button.trim() || t('Open a ticket')).slice(0, 150),
      disabled: preview,
      options: p.kinds.map((k, i) => ({ label: k.name.slice(0, 100), value: target(p, k, i), description: k.hint.slice(0, 100) || undefined, emoji: emojiOf(k.emoji) }))
    }))
  else
    for (let i = 0; i < kinds.length; i += 5)
      parts.push(row(...kinds.slice(i, i + 5).map((k, j) =>
        button(k ? k.name : p.button.trim() || t('Open a ticket'), preview ? `ctrlbot:p:${i + j}` : OPEN + target(p, k, i + j), k ? SECONDARY : PRIMARY, { disabled: preview, emoji: emojiOf(k ? k.emoji : '🎫') }))))
  return box(parts, colorOf(p.color))
}

/** Lets another device where the app is open answer first. */
const later = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

const slug = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 30)
const ownerOf = (topic?: string | null): string | undefined => /^(?:ticket|closed):(\d+)/.exec(topic ?? '')?.[1]

const find = (list: ApiComponent[] | undefined, test: (c: ApiComponent) => boolean): ApiComponent | undefined => {
  for (const c of list ?? []) {
    const hit = test(c) ? c : find(c.components, test)
    if (hit) return hit
  }
}

export class Tickets {
  constructor(
    private bot: Bot,
    private read: (guildId: string) => GuildModules,
    private save: (guildId: string, change: Partial<GuildModules>) => void
  ) {}

  // ---- members ---------------------------------------------------------------

  /** Buttons, menus and forms of tickets. Says whether it was one of them. */
  async handle(d: any, reply: Answer): Promise<boolean> {
    const id: string = d.data.custom_id
    if (id.startsWith(BUILD)) await this.build(d, reply)
    else if (id === OLD_OPEN) {
      const { on, roleId, parentId } = this.read(d.guild_id).tickets
      if (on) await this.open(d, reply, `${roleId}:${parentId}:0`, t('Ticket'), '🎫')
      else await reply.say(failure(t('Tickets are closed for now.')))
    } else if (id.startsWith(OPEN)) {
      const pressed = find(d.message.components, (c) => c.custom_id === id)
      await this.open(d, reply, id.slice(OPEN.length), pressed?.label ?? t('Ticket'), pressed?.emoji?.id ? '🎫' : (pressed?.emoji?.name ?? '🎫'))
    } else if (id === MENU) {
      const value: string = d.data.values[0]
      const picked = find(d.message.components, (c) => c.custom_id === MENU)?.options?.find((o) => o.value === value)
      await this.open(d, reply, value, picked?.label ?? t('Ticket'), picked?.emoji?.id ? '🎫' : (picked?.emoji?.name ?? '🎫'))
    } else if (id === CLOSE) await this.close(d, reply)
    else if (id === CLAIM) await this.claim(d, reply)
    else if (id === REOPEN) await this.reopen(d, reply)
    else if (id === TRASH) await this.trash(d, reply)
    else return false
    return true
  }

  private async open(d: any, reply: Answer, to: string, kind: string, emoji: string): Promise<void> {
    const user = d.member.user
    const [roleId, parentId] = to.split(':')
    const panel = this.read(d.guild_id).panels.find((x) => x.messageId === d.message.id)
    // The device that made the panel knows its first message: it goes first.
    if (!panel && d.data.custom_id !== OLD_OPEN) await later(900)
    // Creating the channel can take longer than the three seconds Discord gives.
    await reply.think()
    const already = this.bot.ticketOf(d.guild_id, user.id)
    if (already) return reply.say(failure(t('You already have a ticket: {channel}', { channel: `<#${already}>` })))
    let id: string
    const several = kind !== t('Ticket') && this.count(d.message) > 1
    const name = `${emoji}・${several ? slug(kind) || 'ticket' : 'ticket'}-${user.username}`.slice(0, 100)
    try {
      id = await this.bot.openTicket(d.guild_id, user.id, name, this.bot.hasChannel(d.guild_id, parentId) ? parentId : '', this.bot.hasRole(d.guild_id, roleId) ? roleId : '')
    } catch (e) {
      return reply.say(failure(t('The bot could not create the ticket. It needs the Manage Channels and Manage Roles permissions.') + `\n-# ${explain(e)}`))
    }
    const opening = panel?.opening.trim() || t('Explain your problem here, the team will answer you.')
    const staff = this.bot.hasRole(d.guild_id, roleId)
    await this.bot.call('POST', `/channels/${id}/messages`, {
      ...message(
        text(`<@${user.id}>` + (staff ? ` <@&${roleId}>` : '')),
        box([text(`## ${several ? `${emoji} ${kind}` : t('Ticket opened')}`), text(opening), line(), this.controls(false)])
      ),
      allowed_mentions: { users: [user.id], roles: staff ? [roleId] : [] }
    })
    await reply.say(success(t('Your ticket is ready: {channel}', { channel: `<#${id}>` })))
  }

  private count = (m: any): number => {
    const all = (list: ApiComponent[] = []): number => list.reduce((n, c) => n + (c.custom_id?.startsWith(OPEN) ? 1 : (c.options?.length ?? 0)) + all(c.components), 0)
    return all(m.components)
  }

  private controls = (claimed: boolean): ApiComponent =>
    row(...(claimed ? [] : [button(t('Take it'), CLAIM, SUCCESS, { emoji: { name: '🙋' } })]), button(t('Close the ticket'), CLOSE, DANGER, { emoji: { name: '🔒' } }))

  /** The team: whoever manages channels, or has a role that was let into the ticket. */
  isStaff(d: any): boolean {
    if (this.bot.allows(d.member.permissions, 'ManageChannels')) return true
    return this.bot.channelPermissions(d.channel_id).some((o) => !o.member && o.targetId !== d.guild_id && o.allow.includes('ViewChannel') && d.member.roles.includes(o.targetId))
  }

  /** What the message says, without its buttons, plus one line. */
  private restate(d: any, note: string, controls: ApiComponent) {
    const old: ApiComponent[] = d.message.components ?? []
    const inside = old.find((c) => c.type === 17)?.components?.filter((c) => c.type !== 1) ?? [text('## 🎫 ' + t('Ticket'))]
    return replacementOf(old.filter((c) => c.type === 10), box([...inside, text(`-# ${note}`), controls]))
  }

  private async claim(d: any, reply: Answer): Promise<void> {
    if (!this.isStaff(d)) return reply.say(failure(t('Only the team can do that.')))
    await reply.update(this.restate(d, t('{name} takes care of it.', { name: `<@${d.member.user.id}>` }), this.controls(true)))
  }

  /** The channel stays for the team, only the member stops seeing it. */
  async close(d: any, reply: Answer): Promise<void> {
    const owner = ownerOf(d.channel?.topic ?? this.bot.topicOf(d.channel_id))
    if (!owner) return reply.say(failure(t('This channel is not a ticket.')))
    if (owner !== d.member.user.id && !this.isStaff(d)) return reply.say(failure(t('Only the team can do that.')))
    const note = t('Closed by {name}.', { name: `<@${d.member.user.id}>` })
    const after = row(button(t('Reopen'), REOPEN), button(t('Delete the ticket'), TRASH, DANGER, { emoji: { name: '🗑️' } }))
    if (d.type === 3) await reply.update(this.restate(d, note, after))
    else await reply.say({ ...message(box([text('## 🔒 ' + t('Ticket closed')), text(note), after])) })
    await this.bot.call('DELETE', `/channels/${d.channel_id}/permissions/${owner}`)
  }

  private async reopen(d: any, reply: Answer): Promise<void> {
    const owner = ownerOf(d.channel?.topic ?? this.bot.topicOf(d.channel_id))
    if (!owner || !this.isStaff(d)) return reply.say(failure(t('Only the team can do that.')))
    await reply.update(this.restate(d, t('Reopened by {name}.', { name: `<@${d.member.user.id}>` }), this.controls(false)))
    await this.bot.letIn(d.channel_id, owner)
  }

  private async trash(d: any, reply: Answer): Promise<void> {
    if (!this.isStaff(d)) return reply.say(failure(t('Only the team can do that.')))
    await reply.say(success(t('Deleting the ticket…')))
    await this.bot.call('DELETE', `/channels/${d.channel_id}`)
  }

  async addOrRemove(d: any, reply: Answer, userId: string, add: boolean): Promise<void> {
    if (!ownerOf(d.channel?.topic ?? this.bot.topicOf(d.channel_id))) return reply.say(failure(t('This channel is not a ticket.')))
    if (!this.isStaff(d)) return reply.say(failure(t('Only the team can do that.')))
    await reply.think()
    if (add) await this.bot.letIn(d.channel_id, userId)
    else await this.bot.call('DELETE', `/channels/${d.channel_id}/permissions/${userId}`)
    await reply.say(success(add ? t('{name} can now see this ticket.', { name: `<@${userId}>` }) : t('{name} no longer sees this ticket.', { name: `<@${userId}>` })))
  }

  // ---- panels ----------------------------------------------------------------

  /** Posts the panel, or changes the one already posted. */
  async publish(guildId: string, p: TicketPanel): Promise<void> {
    const kept = !!p.messageId && (await this.bot.call('PATCH', `/channels/${p.channelId}/messages/${p.messageId}`, replacementOf([], panelBox(p))).then(() => true, (e) => {
      // The old message was deleted: a new one takes its place.
      if (e.status === 404) return false
      throw e
    }))
    const messageId: string = (kept && p.messageId) || (await this.bot.call('POST', `/channels/${p.channelId}/messages`, { ...message(panelBox(p)), allowed_mentions: { parse: [] } })).id
    const saved = { ...p, messageId }
    this.save(guildId, { panels: [saved, ...this.read(guildId).panels.filter((x) => x.messageId !== messageId && x.messageId !== p.messageId)].slice(0, 25), panel: { ...emptyPanel(), roleId: p.roleId, parentId: p.parentId } })
  }

  /** What /panel ticket shows: the panel as it will be, and what changes it. */
  private screen(p: TicketPanel, note = '') {
    const id = (x: string): string => `${BUILD}${p.key}:${x}`
    const chosen = (value: string, type: string) => (value ? [{ id: value, type }] : [])
    return hidden(
      ...(note ? [text(note)] : []),
      panelBox(p, true),
      text(`### ${t('Set up the panel')}\n-# ${t('Team that answers, category of the tickets, then the channel where the panel goes.')}`),
      row({ type: 6, custom_id: id('role'), placeholder: t('Team role'), min_values: 0, max_values: 1, default_values: chosen(p.roleId, 'role') }),
      row({ type: 8, custom_id: id('parent'), placeholder: t('Category of the tickets'), channel_types: [4], min_values: 0, max_values: 1, default_values: chosen(p.parentId, 'channel') }),
      row({ type: 8, custom_id: id('channel'), placeholder: t('Channel of the panel'), channel_types: [0, 5], min_values: 0, max_values: 1, default_values: chosen(p.channelId, 'channel') }),
      row(
        button(t('Texts'), id('texts'), SECONDARY, { emoji: { name: '✏️' } }),
        button(t('Colour and image'), id('look'), SECONDARY, { emoji: { name: '🎨' } }),
        button(t('Add a type'), id('add'), SECONDARY, { emoji: { name: '➕' }, disabled: p.kinds.length >= MAX_KINDS }),
        button(t('Remove the last type'), id('pop'), SECONDARY, { disabled: !p.kinds.length }),
        button(p.menu ? t('Show buttons') : t('Show a menu'), id('menu'), SECONDARY, { disabled: !p.kinds.length })
      ),
      row(button(p.messageId ? t('Update the panel') : t('Publish the panel'), id('send'), SUCCESS, { emoji: { name: '✅' }, disabled: !p.channelId }), button(t('Start over'), id('reset'), DANGER))
    )
  }

  async start(d: any, reply: Answer, channelId: string): Promise<void> {
    const p = { ...(this.read(d.guild_id).panel ?? emptyPanel()) }
    if (!p.messageId) p.channelId = channelId || p.channelId || d.channel_id
    this.save(d.guild_id, { panel: p })
    await reply.say(this.screen(p))
  }

  private async build(d: any, reply: Answer): Promise<void> {
    const [, , key, action] = (d.data.custom_id as string).split(':')
    const p = this.read(d.guild_id).panel
    // The panel is being made on another device, or was published since.
    if (!p || p.key !== key) {
      await later(1800)
      return void (await reply.say(failure(t('This setup has expired. Type /panel ticket again.'))))
    }
    if (!this.bot.allows(d.member.permissions, 'ManageGuild')) return void (await reply.say(failure(t('You need the Manage Server permission.'))))
    const value: string = d.data.values?.[0] ?? ''
    const change = async (next: Partial<TicketPanel>, note?: string): Promise<void> => {
      const changed = { ...p, ...next }
      this.save(d.guild_id, { panel: changed })
      await reply.update(this.screen(changed, note))
    }
    const form = (name: string, title: string, fields: object[]): Promise<void> => reply.form(`${BUILD}${key}:${name}`, title, fields)
    switch (action) {
      case 'role': return change({ roleId: value })
      case 'parent': return change({ parentId: value })
      case 'channel': return change({ channelId: value, messageId: value === p.channelId ? p.messageId : '' })
      case 'menu': return change({ menu: !p.menu })
      case 'pop': return change({ kinds: p.kinds.slice(0, -1) })
      case 'reset': return change({ ...emptyPanel(), channelId: p.channelId })
      case 'texts':
        return form('set-texts', t('Texts of the panel'), [
          field('title', t('Title'), p.title, { max_length: 200, required: false }),
          field('text', t('Text'), p.text, { style: 2, max_length: 2000, required: false }),
          field('button', t('Button text'), p.button, { max_length: 80, required: false }),
          field('opening', t('First message of the ticket'), p.opening, { style: 2, max_length: 1000, required: false })
        ])
      case 'look':
        return form('set-look', t('Colour and image'), [
          field('color', t('Colour (for example #e4e4e7)'), p.color, { max_length: 7, required: false }),
          field('image', t('Large image (link)'), p.image, { max_length: 500, required: false })
        ])
      case 'add':
        return form('set-kind', t('Add a type'), [
          field('name', t('Name'), '', { max_length: 80, placeholder: t('Partnership') }),
          field('emoji', t('Emoji'), '', { max_length: 60, required: false, placeholder: '🤝' }),
          field('hint', t('Description (shown in a menu)'), '', { max_length: 100, required: false }),
          { type: 18, label: t('Team role'), description: t('Empty: the role of the panel'), component: { type: 6, custom_id: 'role', required: false, max_values: 1 } }
        ])
      case 'set-texts': {
        const v = formValues(d)
        return change({ title: v.title, text: v.text, button: v.button, opening: v.opening })
      }
      case 'set-look': {
        const v = formValues(d)
        const color = /^#?[\da-f]{6}$/i.test(v.color.trim()) ? '#' + v.color.trim().replace('#', '').toLowerCase() : p.color
        return change({ color, image: v.image.trim() })
      }
      case 'set-kind': {
        const v = formValues(d)
        return change({ kinds: [...p.kinds, { name: v.name.trim(), emoji: v.emoji.trim(), hint: v.hint.trim(), roleId: v.role ?? '' }].slice(0, MAX_KINDS) })
      }
      case 'send':
        await reply.update(hidden(box([text(t('Publishing…'))])))
        try {
          await this.publish(d.guild_id, p)
          await reply.say(success(t('The panel is in {channel}.', { channel: `<#${p.channelId}>` })))
        } catch (e) {
          await reply.say(failure(explain(e)))
        }
    }
  }
}

const field = (custom_id: string, label: string, value: string, more: object = {}) => ({ type: 18, label: label.slice(0, 45), component: { type: 4, custom_id, style: 1, value: value || undefined, ...more } })
const replacementOf = (before: ApiComponent[], container: ApiComponent) => ({ content: null, embeds: [], ...message(...before, container) })
