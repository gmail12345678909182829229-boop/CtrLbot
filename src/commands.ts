import { box, button, colorOf, DANGER, failure, hidden, line, message, minutesText, row, SECONDARY, success, text, SILVER } from './containers'
import type { Bot } from './discord/bot'
import { explain } from './discord/bot'
import { FLAGS, type Flag } from './discord/permissions'
import { locale, t } from './i18n'
import type { Answer } from './reply'
import type { Tickets } from './tickets'
import type { ActionResult, Giveaway } from './types'

/** Slash commands. Discord keeps the list, the open app answers. */

type Words = [en: string, fr: string]
const OF = { sub: 1, text: 3, number: 4, yes: 5, user: 6, channel: 7, role: 8 } as const

export interface Option {
  type: number
  name: string
  required?: boolean
  options?: Option[]
  [more: string]: unknown
}

const words = ([en, fr]: Words, [aboutEn, aboutFr]: Words) => ({ name: en, name_localizations: { fr }, description: aboutEn, description_localizations: { fr: aboutFr } })
const opt = (type: keyof typeof OF, name: Words, about: Words, more: object = {}): Option => ({ type: OF[type], ...words(name, about), ...more })
const need = { required: true }
const choices = (list: [string, string, number | string][]) => ({ choices: list.map(([en, fr, value]) => ({ name: en, name_localizations: { fr }, value })) })

const MEMBER: Words = ['member', 'membre']
const CHANNEL: Words = ['channel', 'salon']
const REASON = opt('text', ['reason', 'raison'], ['Shown in the audit log', 'Affichée dans le journal d’audit'], { max_length: 300 })
const HERE = opt('channel', CHANNEL, ['This one if empty', 'Celui-ci si vide'], { channel_types: [0, 5] })
const DURATIONS = choices([['10 minutes', '10 minutes', 10], ['1 hour', '1 heure', 60], ['6 hours', '6 heures', 360], ['1 day', '1 jour', 1440], ['3 days', '3 jours', 4320], ['1 week', '1 semaine', 10080]])

export interface Command {
  name: string
  description: string
  description_localizations: { fr: string }
  icon: string
  flag: Flag | null
  options: Option[]
}
const cmd = (name: string, icon: string, about: Words, flag: Flag | null, options: Option[] = []): Command => ({ name, description: about[0], description_localizations: { fr: about[1] }, icon, flag, options })

export const COMMANDS: Command[] = [
  cmd('panel', '🎫', ['Set up a panel', 'Configurer un panneau'], 'ManageGuild', [
    opt('sub', ['ticket', 'ticket'], ['Set up and post a ticket panel', 'Configurer et publier un panneau de tickets'], { options: [HERE] })
  ]),
  cmd('ticket', '📩', ['Manage the open ticket', 'Gérer le ticket ouvert'], null, [
    opt('sub', ['add', 'ajouter'], ['Let someone in', 'Faire entrer quelqu’un'], { options: [opt('user', MEMBER, ['Who', 'Qui'], need)] }),
    opt('sub', ['remove', 'retirer'], ['Take someone out', 'Faire sortir quelqu’un'], { options: [opt('user', MEMBER, ['Who', 'Qui'], need)] }),
    opt('sub', ['close', 'fermer'], ['Close this ticket', 'Fermer ce ticket'])
  ]),
  cmd('clear', '🧹', ['Delete the latest messages', 'Supprimer les derniers messages'], 'ManageMessages', [
    opt('number', ['amount', 'nombre'], ['1 to 100', 'De 1 à 100'], { required: true, min_value: 1, max_value: 100 }),
    opt('user', MEMBER, ['Only the messages of this person', 'Seulement les messages de cette personne'])
  ]),
  cmd('delete', '🗑️', ['Delete a channel, a category or a role', 'Supprimer un salon, une catégorie ou un rôle'], 'ManageChannels', [
    opt('sub', CHANNEL, ['Delete a channel', 'Supprimer un salon'], { options: [opt('channel', CHANNEL, ['This one if empty', 'Celui-ci si vide'], { channel_types: [0, 2, 5, 13, 15] })] }),
    opt('sub', ['category', 'catégorie'], ['Delete a category, its channels stay', 'Supprimer une catégorie, ses salons restent'], { options: [opt('channel', ['category', 'catégorie'], ['Which one', 'Laquelle'], { required: true, channel_types: [4] })] }),
    opt('sub', ['role', 'rôle'], ['Delete a role', 'Supprimer un rôle'], { options: [opt('role', ['role', 'rôle'], ['Which one', 'Lequel'], need)] })
  ]),
  cmd('create', '➕', ['Create a channel, a category or a role', 'Créer un salon, une catégorie ou un rôle'], 'ManageChannels', [
    opt('sub', CHANNEL, ['Create a channel', 'Créer un salon'], { options: [
      opt('text', ['name', 'nom'], ['Its name', 'Son nom'], { required: true, max_length: 100 }),
      opt('text', ['type', 'type'], ['Text if empty', 'Texte si vide'], choices([['Text', 'Texte', 'text'], ['Voice', 'Vocal', 'voice']])),
      opt('channel', ['category', 'catégorie'], ['Where to put it', 'Où le mettre'], { channel_types: [4] }),
      opt('yes', ['private', 'privé'], ['Hidden from members', 'Caché aux membres'])
    ] }),
    opt('sub', ['category', 'catégorie'], ['Create a category', 'Créer une catégorie'], { options: [opt('text', ['name', 'nom'], ['Its name', 'Son nom'], { required: true, max_length: 100 })] }),
    opt('sub', ['role', 'rôle'], ['Create a role', 'Créer un rôle'], { options: [opt('text', ['name', 'nom'], ['Its name', 'Son nom'], { required: true, max_length: 100 }), opt('text', ['color', 'couleur'], ['For example #3ba55d', 'Par exemple #3ba55d'], { max_length: 7 })] })
  ]),
  cmd('lock', '🔒', ['Stop members from writing in a channel', 'Empêcher les membres d’écrire dans un salon'], 'ManageChannels', [HERE]),
  cmd('unlock', '🔓', ['Let members write again', 'Laisser les membres écrire à nouveau'], 'ManageChannels', [HERE]),
  cmd('slowmode', '🐌', ['Time to wait between two messages', 'Temps d’attente entre deux messages'], 'ManageChannels', [
    opt('number', ['duration', 'durée'], ['How long', 'Combien de temps'], { required: true, ...choices([['Off', 'Désactivé', 0], ['5 seconds', '5 secondes', 5], ['10 seconds', '10 secondes', 10], ['30 seconds', '30 secondes', 30], ['1 minute', '1 minute', 60], ['5 minutes', '5 minutes', 300], ['1 hour', '1 heure', 3600]]) }),
    HERE
  ]),
  cmd('timeout', '⏳', ['Mute a member for a while', 'Rendre un membre muet un moment'], 'ModerateMembers', [
    opt('user', MEMBER, ['Who', 'Qui'], need),
    opt('number', ['duration', 'durée'], ['How long', 'Combien de temps'], { required: true, ...DURATIONS }),
    REASON
  ]),
  cmd('untimeout', '🔊', ['Let a member talk again', 'Rendre la parole à un membre'], 'ModerateMembers', [opt('user', MEMBER, ['Who', 'Qui'], need)]),
  cmd('kick', '👢', ['Kick a member', 'Expulser un membre'], 'KickMembers', [opt('user', MEMBER, ['Who', 'Qui'], need), REASON]),
  cmd('ban', '🔨', ['Ban a member', 'Bannir un membre'], 'BanMembers', [opt('user', MEMBER, ['Who', 'Qui'], need), REASON]),
  cmd('unban', '🕊️', ['Lift a ban', 'Lever un bannissement'], 'BanMembers', [opt('user', MEMBER, ['The person or their ID', 'La personne ou son ID'], need)]),
  cmd('role', '🏷️', ['Give or take a role', 'Donner ou retirer un rôle'], 'ManageRoles', [
    opt('sub', ['add', 'ajouter'], ['Give a role', 'Donner un rôle'], { options: [opt('user', MEMBER, ['Who', 'Qui'], need), opt('role', ['role', 'rôle'], ['Which one', 'Lequel'], need)] }),
    opt('sub', ['remove', 'retirer'], ['Take a role', 'Retirer un rôle'], { options: [opt('user', MEMBER, ['Who', 'Qui'], need), opt('role', ['role', 'rôle'], ['Which one', 'Lequel'], need)] })
  ]),
  cmd('say', '💬', ['Make the bot say something in a container', 'Faire parler le bot dans un container'], 'ManageMessages', [
    opt('text', ['message', 'message'], ['Write \\n to go to the next line', 'Écris \\n pour aller à la ligne'], { required: true, max_length: 3000 }),
    opt('text', ['title', 'titre'], ['Shown larger above', 'Affiché en grand au-dessus'], { max_length: 200 }),
    opt('text', ['color', 'couleur'], ['For example #3ba55d', 'Par exemple #3ba55d'], { max_length: 7 }),
    HERE
  ]),
  cmd('giveaway', '🎉', ['Start a giveaway', 'Lancer un giveaway'], 'ManageGuild', [
    opt('text', ['prize', 'lot'], ['What there is to win', 'Ce qu’il y a à gagner'], { required: true, max_length: 200 }),
    opt('number', ['duration', 'durée'], ['How long', 'Combien de temps'], { required: true, ...DURATIONS }),
    opt('number', ['winners', 'gagnants'], ['1 if empty', '1 si vide'], { min_value: 1, max_value: 20 }),
    HERE
  ]),
  cmd('server', '📊', ['About this server', 'Infos sur ce serveur'], null),
  cmd('user', '👤', ['About someone', 'Infos sur quelqu’un'], null, [opt('user', MEMBER, ['You if empty', 'Toi si vide'])]),
  cmd('help', '❓', ['Every command', 'Toutes les commandes'], null)
]

/** Name and description of an option, in the language of the app. */
export const optionWords = (o: Option, fr: boolean): { name: string; about: string } =>
  fr ? { name: (o.name_localizations as { fr: string }).fr, about: (o.description_localizations as { fr: string }).fr } : { name: o.name, about: o.description as string }

const body = ({ icon: _, flag, ...c }: Command) => ({ ...c, type: 1, default_member_permissions: flag && FLAGS[flag].toString() })

interface Known {
  id: string
  name: string
  description: string
}
const ours = (c: Known): boolean => COMMANDS.some((x) => x.name === c.name && x.description === c.description)

export class Commands {
  private known = new Map<string, Promise<Known[]>>()

  constructor(
    private bot: Bot,
    private tickets: Tickets,
    private giveaway: (guildId: string, g: Omit<Giveaway, 'id' | 'won'>) => Promise<void>
  ) {}

  private path = (guildId: string): string => `/applications/${this.bot.applicationId()}/guilds/${guildId}/commands`

  private list(guildId: string): Promise<Known[]> {
    let list = this.known.get(guildId)
    if (!list) {
      list = this.bot.call<Known[]>('GET', this.path(guildId))
      this.known.set(guildId, list)
      list.catch(() => this.known.delete(guildId))
    }
    return list
  }

  /** Which commands are on, and which names another program of this bot already uses. */
  async state(guildId: string): Promise<{ on: string[]; taken: string[] }> {
    this.known.delete(guildId)
    const [here, everywhere] = await Promise.all([this.list(guildId), this.bot.call<Known[]>('GET', `/applications/${this.bot.applicationId()}/commands`)])
    return { on: here.filter(ours).map((c) => c.name), taken: [...here, ...everywhere].filter((c) => !ours(c)).map((c) => c.name) }
  }

  /** Turns commands on or off, one by one: those of another program are never touched. */
  async set(guildId: string, wanted: string[], step: (done: number, total: number) => void): Promise<void> {
    const { on, taken } = await this.state(guildId)
    const add = COMMANDS.filter((c) => wanted.includes(c.name) && !on.includes(c.name) && !taken.includes(c.name))
    const remove = (await this.list(guildId)).filter((c) => ours(c) && !wanted.includes(c.name))
    let done = 0
    try {
      for (const c of add) { await this.bot.call('POST', this.path(guildId), body(c)); step(++done, add.length + remove.length) }
      for (const c of remove) { await this.bot.call('DELETE', `${this.path(guildId)}/${c.id}`); step(++done, add.length + remove.length) }
    } finally {
      this.known.delete(guildId)
    }
  }

  // ---- answers ---------------------------------------------------------------

  async confirm(d: any, reply: Answer): Promise<boolean> {
    const [, what, kind, id] = (d.data.custom_id as string).split(':')
    if (what === 'cancel') return await reply.update(hidden(box([text(t('Cancelled.'))]))), true
    if (what !== 'del') return false
    const flag: Flag = kind === 'role' ? 'ManageRoles' : 'ManageChannels'
    if (!d.local && (!this.bot.allows(d.member.permissions, flag) || (kind === 'role' && !this.bot.roleBelow(d.guild_id, id, d.member)))) return await reply.say(failure(t('You are not allowed to do that.'))), true
    await reply.update(hidden(box([text(t('Deleting…'))])))
    await this.report(reply, kind === 'role' ? this.bot.deleteRole(d.guild_id, id) : this.bot.deleteChannel(id), t('Deleted.'))
    return true
  }

  private async report(reply: Answer, work: Promise<ActionResult>, ok: string): Promise<void> {
    const r = await work
    await reply.say(r.ok ? success(ok) : failure(r.error))
  }

  async handle(d: any, reply: Answer): Promise<void> {
    const command = COMMANDS.find((c) => c.name === d.data.name)
    // The bot may run another program: only commands made by CtrLbot get an answer from here.
    if (command && (await this.list(d.guild_id)).some((c) => c.id === d.data.id && ours(c))) await this.run(command, d, reply)
  }

  /** A command typed in CtrLbot: the bot acts for itself, and Discord refuses what it may not do. */
  async runHere(guildId: string, channelId: string, key: string, values: Record<string, unknown>, reply: Answer): Promise<void> {
    const [name, sub] = key.split(' ')
    const given = Object.entries(values).map(([name, value]) => ({ name, value }))
    // Someone banned is not in the server: their ID is enough.
    const who = name === 'unban' ? undefined : (values.member as string | undefined) ?? (name === 'server' ? this.bot.serverFacts(guildId).ownerId : undefined)
    const resolved = who ? await this.bot.lookUp(guildId, who) : {}
    const data = { name, options: sub ? [{ type: 1, name: sub, options: given }] : given, resolved }
    await this.run(COMMANDS.find((c) => c.name === name)!, { local: true, type: 2, guild_id: guildId, channel_id: channelId, locale: locale(), member: this.bot.asMember(guildId, channelId), data }, reply)
  }

  private async run(command: Command, d: any, reply: Answer): Promise<void> {
    const guildId: string = d.guild_id
    const sub = d.data.options?.[0]?.type === 1 ? d.data.options[0] : null
    const given: Record<string, any> = Object.fromEntries((sub ? (sub.options ?? []) : (d.data.options ?? [])).map((o: any) => [o.name, o.value]))
    const may = (flag: Flag, channelId?: string): boolean => d.local || this.bot.allows((channelId && d.data.resolved?.channels?.[channelId]?.permissions) || d.member.permissions, flag)
    const refuse = (): Promise<void> => reply.say(failure(t('You are not allowed to do that.')))
    const where: string = given.channel ?? d.channel_id
    const at = `<#${where}>`
    if (command.flag && !may(command.flag, given.channel)) return refuse()

    const who: string | undefined = given.member
    const target = who && d.data.resolved?.members?.[who]
    /** Staff cannot act on someone placed as high as them, nor on themselves. */
    const above = (): boolean => !who || who === d.member.user.id || who === this.bot.selfId() || (target && !this.bot.outranks(guildId, d.member, who, target.roles))
    const sanction = async (work: () => Promise<ActionResult>, ok: string): Promise<void> => {
      if (above()) return reply.say(failure(d.local ? t('The bot cannot do that to this person: their role is as high as its own, or higher.') : t('You cannot do that to this person: their role is as high as yours, or higher.')))
      await reply.think()
      await this.report(reply, work(), ok + (given.reason ? `\n-# ${t('Reason: {text}', { text: given.reason })}` : ''))
    }
    const sure = (question: string, kind: string, id: string): Promise<void> =>
      reply.say(hidden(box([text(`### ${question}`), text(t('This cannot be undone.')), row(button(t('Delete'), `ctrlbot:del:${kind}:${id}`, DANGER), button(t('Cancel'), 'ctrlbot:cancel', SECONDARY))], 0xf23f5d)))

    switch (sub ? `${command.name} ${sub.name}` : command.name) {
      case 'panel ticket':
        return this.tickets.start(d, reply, given.channel ?? '')
      case 'ticket add':
      case 'ticket remove':
        return this.tickets.addOrRemove(d, reply, who!, sub.name === 'add')
      case 'ticket close':
        return this.tickets.close(d, reply)

      case 'clear': {
        await reply.think()
        const n = await this.bot.purge(d.channel_id, given.amount, who)
        return reply.say(success('🧹 ' + t('{n} messages deleted', { n }) + (n < given.amount ? `\n-# ${t('Pinned messages and those older than two weeks stay.')}` : '')))
      }
      case 'delete channel':
        return sure(t('Delete {name}?', { name: at }), 'channel', where)
      case 'delete category':
        return sure(t('Delete {name}?', { name: `<#${given.category}>` }), 'category', given.category)
      case 'delete role':
        if (!may('ManageRoles') || !this.bot.roleBelow(guildId, given.role, d.member)) return refuse()
        return sure(t('Delete {name}?', { name: `<@&${given.role}>` }), 'role', given.role)
      case 'create channel': {
        await reply.think()
        const r = await this.bot.createChannel(guildId, given.name, given.type ?? 'text', { parentId: given.category ?? null, private: !!given.private })
        return reply.say(r.ok ? success(t('Created: {name}', { name: d.local ? `**#${given.name}**` : `<#${r.id}>` })) : failure(r.error))
      }
      case 'create category': {
        await reply.think()
        return this.report(reply, this.bot.createChannel(guildId, given.name, 'category'), t('Created: {name}', { name: `**${given.name}**` }))
      }
      case 'create role':
        if (!may('ManageRoles')) return refuse()
        await reply.think()
        return this.report(reply, this.bot.createRole(guildId, given.name, colorOf(given.color ?? '')), t('Created: {name}', { name: `**${given.name}**` }))

      case 'lock':
      case 'unlock': {
        await reply.think()
        const lock = command.name === 'lock'
        return this.report(reply, this.bot.setChannelPermission(where, guildId, 'SendMessages', lock ? 'deny' : 'neutral'), lock ? '🔒 ' + t('{channel} is locked.', { channel: at }) : '🔓 ' + t('{channel} is open again.', { channel: at }))
      }
      case 'slowmode':
        await reply.think()
        return this.report(reply, this.bot.editChannel(where, { rate_limit_per_user: given.duration }), given.duration ? '🐌 ' + t('One message every {n} s in {channel}.', { n: given.duration, channel: at }) : t('Slow mode is off in {channel}.', { channel: at }))

      case 'timeout':
        return sanction(() => this.bot.timeout(guildId, who!, given.duration, given.reason), '⏳ ' + t('{name} is muted for {time}.', { name: `<@${who}>`, time: minutesText(given.duration) }))
      case 'untimeout':
        return sanction(() => this.bot.timeout(guildId, who!, 0), '🔊 ' + t('{name} can talk again.', { name: `<@${who}>` }))
      case 'kick':
        return sanction(() => this.bot.kick(guildId, who!, given.reason), '👢 ' + t('{name} was kicked.', { name: `<@${who}>` }))
      case 'ban':
        return sanction(() => this.bot.ban(guildId, who!, given.reason), '🔨 ' + t('{name} was banned.', { name: `<@${who}>` }))
      case 'unban':
        await reply.think()
        return this.report(reply, this.bot.unban(guildId, who!), '🕊️ ' + t('{name} is no longer banned.', { name: `<@${who}>` }))
      case 'role add':
      case 'role remove': {
        if (!this.bot.roleBelow(guildId, given.role, d.member)) return refuse()
        const add = sub.name === 'add'
        await reply.think()
        return this.report(reply, this.bot.setMemberRole(guildId, who!, given.role, add), (add ? t('{role} given to {name}.', { role: `<@&${given.role}>`, name: `<@${who}>` }) : t('{role} taken from {name}.', { role: `<@&${given.role}>`, name: `<@${who}>` })))
      }

      case 'say': {
        const parts = [...(given.title ? [text(`## ${given.title}`)] : []), text(String(given.message).replaceAll('\\n', '\n'))]
        await reply.think()
        await this.bot.call('POST', `/channels/${where}/messages`, { ...message(box(parts, given.color ? colorOf(given.color) : SILVER)), allowed_mentions: { parse: may('MentionEveryone', given.channel) ? ['users', 'roles', 'everyone'] : ['users'] } })
        return reply.say(success(t('Sent in {channel}.', { channel: at })))
      }
      case 'giveaway':
        await reply.think()
        await this.giveaway(guildId, { channelId: where, prize: given.prize, winners: given.winners ?? 1, endsAt: Date.now() + given.duration * 60_000 })
        return reply.say(success('🎉 ' + t('Giveaway started in {channel}.', { channel: at })))

      case 'server': {
        const g = this.bot.serverFacts(guildId)
        return reply.say(hidden(box([
          text(`## ${g.name}`),
          line(),
          text([
            `👑 ${t('Owner')} : <@${g.ownerId}>`, `👥 ${t('Members')} : **${g.members}**`, `💬 ${t('Channels')} : **${g.channels}**`,
            `🏷️ ${t('Roles')} : **${g.roles}**`, `🚀 Boosts : **${t('level {n}', { n: g.boost })}**`, `📅 ${t('Created')} : <t:${Math.floor(g.createdAt / 1000)}:D>`
          ].join('\n'))
        ])))
      }
      case 'user': {
        const id = who ?? d.member.user.id
        const user = (who && d.data.resolved?.users?.[who]) || d.member.user
        const m = who ? target : d.member
        return reply.say(hidden(box([
          text(`## ${user.global_name ?? user.username}\n-# @${user.username} · ${id}`),
          line(),
          text([
            `📅 ${t('Account created')} : <t:${Math.floor(this.bot.bornAt(id) / 1000)}:D>`,
            ...(m?.joined_at ? [`📥 ${t('Joined')} : <t:${Math.floor(Date.parse(m.joined_at) / 1000)}:D>`] : [t('Not in this server.')]),
            ...(m?.roles?.length ? [`🏷️ ${m.roles.slice(0, 20).map((r: string) => `<@&${r}>`).join(' ')}`] : [])
          ].join('\n'))
        ])))
      }
      case 'help': {
        const on = d.local ? COMMANDS : (await this.list(guildId)).filter(ours)
        const say = (c: Command): string => (d.locale?.startsWith('fr') ? c.description_localizations.fr : c.description)
        return reply.say(hidden(box([
          text('## ' + t('Commands')),
          line(),
          text(COMMANDS.flatMap((c) => (on.some((x) => x.name === c.name) ? [`${c.icon} **/${c.name}** · ${say(c)}`] : [])).join('\n')),
          line(),
          text('-# CtrLbot')
        ])))
      }
    }
  }
}

export const explained = (e: unknown) => failure(explain(e))
