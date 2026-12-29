import type { Bot } from './discord/bot'
import { locale, t } from './i18n'
import { useStore } from './store'
import type { ActionResult, GroupTalk } from './types'

/**
 * Discord does not let a bot be a member of a private group. But someone of the group can add the bot to their
 * account, and call it there with a command: the bot then gets that message, and may answer five times in the
 * fifteen minutes that follow. Calling it again starts over.
 */
export const COMMAND = 'ctrl'
const SHOW = 'Send to CtrLbot'
const ANSWERS = 5
const LASTS = 15 * 60_000 - 10_000

export const installLink = (appId: string): string => `https://discord.com/oauth2/authorize?client_id=${appId}&integration_type=1&scope=applications.commands`

/** Servers, private messages with the bot, and private groups. */
const PLACES = { integration_types: [1], contexts: [0, 1, 2] }
const WANTED = [
  { ...PLACES, type: 1, name: COMMAND, description: 'Talk to the bot in this group', description_localizations: { fr: 'Parler au bot dans ce groupe' }, options: [{ type: 3, name: 'message', description: 'What you want to say', description_localizations: { fr: 'Ce que tu veux dire' }, required: true, max_length: 1500 }] },
  { ...PLACES, type: 3, name: SHOW, name_localizations: { fr: 'Envoyer à CtrLbot' } }
]

const everywhere = (c: any): boolean => PLACES.contexts.every((x) => c.contexts?.includes(x))

/** Lets people add the bot to their account, and gives them the two commands. */
export async function turnOn(bot: Bot): Promise<void> {
  const app = await bot.call<any>('GET', '/applications/@me')
  if (!app.integration_types_config?.['1'])
    await bot.call('PATCH', '/applications/@me', {
      integration_types_config: { ...(app.integration_types_config ?? { 0: {} }), 1: { oauth2_install_params: { scopes: ['applications.commands'], permissions: '0' } } }
    })
  const path = `/applications/${bot.applicationId()}/commands`
  const there = await bot.call<any[]>('GET', path)
  for (const c of WANTED) {
    const old = there.find((x) => x.name === c.name && x.type === c.type)
    if (!old) await bot.call('POST', path, c)
    else if (!everywhere(old)) await bot.call('PATCH', `${path}/${old.id}`, { contexts: PLACES.contexts })
  }
}

export const isOn = async (bot: Bot): Promise<boolean> => {
  const there = await bot.call<any[]>('GET', `/applications/${bot.applicationId()}/commands`)
  return WANTED.every((c) => there.some((x) => x.name === c.name && x.type === c.type && everywhere(x)))
}

const nameOf = (u: any): string => u?.global_name || u?.username || '?'

/** A command used in a group. `answers`: this window is the one that answers Discord. */
export async function heard(bot: Bot, d: any, answers: boolean): Promise<void> {
  if (d.type !== 2 || !WANTED.some((c) => c.name === d.data?.name && c.type === (d.data.type ?? 1))) return
  const user = d.user ?? d.member?.user
  const shown = d.data.type === 3 ? (Object.values(d.data.resolved?.messages ?? {})[0] as any) : null
  const text: string = shown ? shown.content || t('Attachment or embed') : (d.data.options?.[0]?.value ?? '')
  const from = shown ? shown.author : user
  if (answers)
    await bot.call('POST', `/interactions/${d.id}/${encodeURIComponent(d.token)}/callback`, {
      type: 4,
      data: shown ? { flags: 64, content: '✅' } : { content: `**${nameOf(user)}** : ${text}`.slice(0, 2000), allowed_mentions: { parse: [] } }
    })
  const { groups } = useStore.getState()
  const id: string = d.channel_id
  const old = groups[id]
  const name = d.channel?.name || (d.channel?.recipients ?? []).map(nameOf).join(', ') || old?.name || t('Group of {name}', { name: nameOf(user) })
  const next: GroupTalk = {
    id, name, token: d.token, until: Date.now() + LASTS, left: ANSWERS, news: (old?.news ?? 0) + 1,
    lines: [...(old?.lines ?? []), { id: d.id, author: nameOf(from), avatar: bot.portrait(from), text, at: Date.now(), mine: false }].slice(-100)
  }
  useStore.setState({ groups: { ...groups, [id]: next } })
  if (useStore.getState().dialog?.kind !== 'groups') useStore.getState().toast(`${name} · ${nameOf(from)} : ${text.slice(0, 80)}`, 'success')
}

export async function answer(bot: Bot, id: string, text: string): Promise<ActionResult> {
  const g = useStore.getState().groups[id]
  if (!g || g.left < 1 || g.until < Date.now()) return { ok: false, error: t('Someone in the group must call the bot again with /ctrl.') }
  try {
    await bot.call('POST', `/webhooks/${bot.applicationId()}/${encodeURIComponent(g.token)}`, { content: text, allowed_mentions: { parse: ['users'] } })
  } catch (e) {
    return { ok: false, error: (e as Error).message }
  }
  const me = useStore.getState().user!
  const { groups } = useStore.getState()
  const now = groups[id]
  useStore.setState({ groups: { ...groups, [id]: { ...now, left: now.token === g.token ? now.left - 1 : now.left, lines: [...now.lines, { id: String(Date.now()), author: me.name, avatar: me.avatar, text, at: Date.now(), mine: true }] } } })
  return { ok: true }
}

/** Ready to paste to a friend, in the language of the app. */
export const howTo = (appId: string): string =>
  locale().startsWith('fr')
    ? `Ajoute mon bot à ton compte : ${installLink(appId)}\nEnsuite, dans le groupe, écris /${COMMAND} puis ton message. Je te réponds avec le bot.`
    : `Add my bot to your account: ${installLink(appId)}\nThen, in the group, type /${COMMAND} and your message. I will answer with the bot.`
