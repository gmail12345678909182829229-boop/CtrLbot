import { useEffect, useRef, useState, type FormEvent } from 'react'
import { COMMANDS, optionWords, type Command, type Option } from '../commands'
import { HIDDEN, textOf } from '../containers'
import { explain } from '../discord/bot'
import { plain } from '../format'
import { locale, t } from '../i18n'
import type { Answer } from '../reply'
import { bot, modules, useStore } from '../store'
import type { ApiComponent, Face, Mentions } from '../types'
import Avatar from './Avatar'
import { Close } from './icons'
import { openModule } from './Modules'
import { Component, Press } from './Rich'
import { openServerTab } from './ServerSettings'

/** Slash commands typed in CtrLbot itself: the bot does the work right away. */

export interface Entry {
  /** As the command is named in the code, for example "delete channel". */
  key: string
  /** As the person reads it, for example "delete salon". */
  label: string
  about: string
  icon: string
  command: Command
  options: Option[]
}

export interface Card {
  parts: ApiComponent[]
  names: Mentions
}

type Values = Record<string, string | number | boolean>

const bare = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function entries(): Entry[] {
  const fr = locale().startsWith('fr')
  return COMMANDS.flatMap((command) => {
    const about = fr ? command.description_localizations.fr : command.description
    const subs = command.options.filter((o) => o.type === 1)
    if (!subs.length) return [{ key: command.name, label: command.name, about, icon: command.icon, command, options: command.options }]
    return subs.map((o) => {
      const own = optionWords(o, fr)
      return { key: `${command.name} ${o.name}`, label: `${command.name} ${own.name}`, about: own.about, icon: command.icon, command, options: o.options ?? [] }
    })
  })
}

/** Commands that go with what was typed after the slash. `rest` is what follows the name. */
export function findCommands(typed: string): { entry: Entry; rest: string }[] {
  const q = bare(typed)
  const all = entries()
  const named = all.find((e) => [e.label, e.key].some((n) => q.startsWith(bare(n) + ' ')))
  if (named) {
    const name = [named.label, named.key].find((n) => q.startsWith(bare(n) + ' '))!
    return [{ entry: named, rest: typed.slice(name.length).trim() }]
  }
  const score = (e: Entry): number => {
    const names = [bare(e.label), bare(e.key)]
    if (names.some((n) => n.startsWith(q))) return 0
    if (q.length > 1 && names.some((n) => n.includes(' ' + q))) return 1
    return q.length > 2 && bare(e.about).includes(q) ? 2 : 3
  }
  return all.map((entry) => ({ entry, rest: '', at: score(entry) })).filter((x) => x.at < 3).sort((a, b) => a.at - b.at)
}

/** Names behind the IDs an answer may hold. */
function namesOf(guildId: string, people: Record<string, string>): Mentions {
  const g = useStore.getState().guilds.find((x) => x.id === guildId)
  const channels: Record<string, string> = {}
  for (const c of g?.categories ?? []) {
    if (c.id) channels[c.id] = c.name!
    for (const ch of c.channels) for (const x of [ch, ...ch.threads]) channels[x.id] = x.name
  }
  return { channels, roles: Object.fromEntries((g?.roles ?? []).map((r) => [r.id, { name: r.name, color: r.color }])), users: { ...bot().knownNames(guildId), ...people } }
}

interface Place {
  guildId: string
  channelId: string
}

/** Answers go to the screen, not to Discord: a short one is a toast, a longer one a card. */
class Here implements Answer {
  failed = false
  private before: Mentions

  constructor(
    private at: Place,
    private people: Record<string, string>,
    private show: (card: Card | null) => void
  ) {
    this.before = namesOf(at.guildId, people)
  }

  /** What was just deleted keeps its name, what was just created has one too. */
  private names(): Mentions {
    const now = namesOf(this.at.guildId, this.people)
    return { users: { ...now.users, ...this.before.users }, roles: { ...now.roles, ...this.before.roles }, channels: { ...now.channels, ...this.before.channels } }
  }

  think = async (): Promise<void> => {}
  form = async (): Promise<void> => {}

  say = async (data: { flags: number; components: ApiComponent[] }): Promise<void> => {
    // An answer everyone should see is a message of the bot.
    if (!(data.flags & HIDDEN)) return bot().call('POST', `/channels/${this.at.channelId}/messages`, { ...data, allowed_mentions: { parse: [] } })
    const [first] = data.components
    if (data.components.length > 1 || first.components?.length !== 1) return this.show({ parts: data.components, names: this.names() })
    this.failed = first.accent_color === 0xf23f5d
    const said = textOf(data.components).split('\n').map((x) => plain(x, this.names())).join(' · ')
    useStore.getState().toast(said, this.failed ? 'error' : 'success')
    this.show(null)
  }

  update = async (data: { components?: ApiComponent[] }): Promise<void> => this.show({ parts: data.components ?? [], names: this.names() })
}

/** Runs a command. Says whether it went well. */
export async function runHere(entry: Entry, values: Values, at: Place, people: Record<string, string>, show: (card: Card | null) => void): Promise<boolean> {
  if (entry.key === 'panel ticket') {
    // The page of the settings does the same with a live preview.
    useStore.setState({ activeGuildId: at.guildId })
    openModule('tickets')
    openServerTab('modules')
    return true
  }
  const reply = new Here(at, people, show)
  try {
    await modules()!.commands.runHere(at.guildId, at.channelId, entry.key, values, reply)
  } catch (e) {
    useStore.getState().toast(explain(e), 'error')
    return false
  }
  return !reply.failed
}

/** Nothing to fill in, and nothing that could be regretted. */
export const runsAtOnce = (e: Entry): boolean => e.key === 'panel ticket' || (!e.options.length && e.key !== 'ticket close')

export function SlashCard({ card, at, show }: { card: Card; at: Place; show: (card: Card | null) => void }) {
  const [busy, setBusy] = useState(false)
  const press = async (id: string): Promise<void> => {
    if (id === 'ctrlbot:cancel') return show(null)
    if (busy) return
    setBusy(true)
    try {
      await modules()!.commands.confirm({ local: true, guild_id: at.guildId, channel_id: at.channelId, data: { custom_id: id } }, new Here(at, card.names.users, show))
    } catch (e) {
      useStore.getState().toast(explain(e), 'error')
      show(null)
    }
    setBusy(false)
  }
  return (
    <div className="slash-card" role="status">
      <header><small>{t('Only you can see this')}</small><button className="icon-btn" onClick={() => show(null)} aria-label={t('Close')}><Close size={16} /></button></header>
      <Press value={(id) => void press(id)}>{card.parts.map((c, i) => <Component key={i} c={c} mentions={card.names} />)}</Press>
    </div>
  )
}

type Choice = { id: string; name: string }

function PersonField({ guildId, banned, start, onPick }: { guildId: string; banned: boolean; start: string; onPick: (who: Choice | null) => void }) {
  const online = useStore((s) => s.members)
  const [q, setQ] = useState(start)
  const [picked, setPicked] = useState<Choice | null>(null)
  const [found, setFound] = useState<Face[]>([])
  const [bans, setBans] = useState<Face[]>([])
  const query = q.trim().replace(/^@/, '')
  const isId = /^\d{17,20}$/.test(query)

  useEffect(() => {
    if (banned) bot().bans(guildId).then(setBans, () => {})
  }, [banned, guildId])
  useEffect(() => {
    if (banned || picked || isId || query.length < 2) return setFound([])
    let live = true
    const timer = setTimeout(() => bot().searchMembers(guildId, query).then((r) => live && setFound(r), () => {}), 300)
    return () => { live = false; clearTimeout(timer) }
  }, [banned, guildId, isId, picked, query])

  const pick = (who: Choice | null): void => { setPicked(who); onPick(who) }
  const pool: Face[] = banned ? bans : [...online, ...found]
  const list = new Map<string, Choice & { avatar?: string }>()
  if (isId) list.set(query, { id: query, name: query })
  else for (const p of pool) if (list.size < 6 && (found.includes(p) || bare(p.name).includes(bare(query)))) list.set(p.id, p)
  const options = [...list.values()]

  if (picked) return <div className="slash-who"><span className="ellipsis">@{picked.name}</span><button type="button" className="icon-btn" onClick={() => { pick(null); setQ('') }} aria-label={t('Remove {name}', { name: picked.name })}><Close size={15} /></button></div>
  return (
    <div>
      <input
        className="input" value={q} autoComplete="off" onChange={(e) => setQ(e.target.value)} placeholder={t('Name or ID')} aria-label={t('Name or ID')}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (options[0]) pick(options[0]) } }}
      />
      <div className="slash-people">
        {options.map((p) => <button type="button" key={p.id} onClick={() => pick(p)}>{p.avatar && <Avatar of={{ name: p.name, avatar: p.avatar }} size={22} />}<span className="ellipsis">{p.name}</span></button>)}
      </div>
    </div>
  )
}

/** Channel types as Discord numbers them. */
const NUMBER: Record<string, number> = { text: 0, voice: 2, announcement: 5, stage: 13, forum: 15 }

/** What a command needs, in place of the message box. */
export function SlashForm({ entry, rest, at, onClose, show }: { entry: Entry; rest: string; at: Place; onClose: () => void; show: (card: Card | null) => void }) {
  const guild = useStore((s) => s.guilds.find((g) => g.id === at.guildId))
  const fr = locale().startsWith('fr')
  const box = useRef<HTMLFormElement>(null)
  const [people, setPeople] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const choicesOf = (o: Option): Choice[] | null => {
    if (o.type === 7) {
      const wanted = o.channel_types as number[]
      return (guild?.categories ?? []).flatMap((c) => (wanted.includes(4) ? (c.id ? [{ id: c.id, name: c.name! }] : []) : c.channels.filter((x) => wanted.includes(NUMBER[x.type])).map((x) => ({ id: x.id, name: '#' + x.name }))))
    }
    if (o.type === 8) return (guild?.roles ?? []).filter((r) => bot().aboveRole(at.guildId, r.id)).map((r) => ({ id: r.id, name: '@' + r.name }))
    const list = o.choices as { name: string; name_localizations: { fr: string }; value: string | number }[] | undefined
    return list ? list.map((c) => ({ id: String(c.value), name: fr ? c.name_localizations.fr : c.name })) : null
  }

  // What was typed after the name fills the first field: "/clear 10".
  const [values, setValues] = useState<Values>(() => {
    const [o] = entry.options
    if (!rest || !o || o.type === 6) return {}
    const list = choicesOf(o)
    if (list) {
      const hit = list.find((c) => bare(c.name).replace(/^[#@]/, '') === bare(rest).replace(/^[#@]/, ''))
      return hit ? { [o.name]: o.type === 4 ? Number(hit.id) : hit.id } : {}
    }
    if (o.type === 4) return /^\d+$/.test(rest) ? { [o.name]: Number(rest) } : {}
    return { [o.name]: rest }
  })
  const set = (name: string, value: string | number | boolean | undefined): void => setValues(({ [name]: _, ...others }) => (value === undefined || value === '' ? others : { ...others, [name]: value }))

  useEffect(() => {
    const fields = [...box.current!.querySelectorAll<HTMLElement>('input, select, textarea')] as HTMLInputElement[]
    ;(fields.find((f) => !f.value) ?? box.current!.querySelector<HTMLElement>('.btn.primary'))?.focus()
  }, [])

  const ready = entry.options.every((o) => !o.required || values[o.name] !== undefined)
  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    const ok = await runHere(entry, values, at, people, show)
    setBusy(false)
    if (ok) onClose()
  }

  const field = (o: Option) => {
    const about = optionWords(o, fr).about
    const value = values[o.name]
    const list = choicesOf(o)
    if (o.type === 6) return <PersonField guildId={at.guildId} banned={entry.key === 'unban'} start={o === entry.options[0] ? rest : ''} onPick={(who) => { set(o.name, who?.id); if (who) setPeople({ ...people, [who.id]: who.name }) }} />
    if (list)
      return (
        <select className="input" value={value === undefined ? '' : String(value)} onChange={(e) => set(o.name, o.type === 4 && e.target.value ? Number(e.target.value) : e.target.value)}>
          <option value="">{o.required ? t('Choose') : about}</option>
          {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      )
    if (o.type === 5) return <input type="checkbox" checked={!!value} onChange={(e) => set(o.name, e.target.checked || undefined)} />
    if (o.type === 4) return <input className="input" type="number" inputMode="numeric" required={o.required} min={o.min_value as number} max={o.max_value as number} value={value === undefined ? '' : String(value)} placeholder={about} onChange={(e) => set(o.name, e.target.value === '' ? undefined : Number(e.target.value))} />
    const shared = { className: 'input', maxLength: o.max_length as number, value: String(value ?? '') }
    if ((o.max_length as number) > 1000) return <textarea {...shared} rows={3} onChange={(e) => set(o.name, e.target.value)} />
    return <input {...shared} placeholder={about} onChange={(e) => set(o.name, e.target.value)} />
  }

  return (
    <form ref={box} className="slash-form" onSubmit={submit} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }}>
      <header>
        <span className="suggest-char">{entry.icon}</span>
        <span className="slash-name"><b>/{entry.label}</b><small>{entry.about}</small></span>
        <button type="button" className="icon-btn" onClick={onClose} aria-label={t('Cancel')}><Close size={18} /></button>
      </header>
      {entry.options.length > 0 && (
        <div className="slash-fields">
          {entry.options.map((o) => {
            const { name } = optionWords(o, fr)
            // The search of a person holds buttons, which a label would press.
            const Row = o.type === 6 ? 'div' : 'label'
            return <Row key={o.name} className="setting"><span>{name[0].toUpperCase() + name.slice(1)}{o.required && ' *'}</span>{field(o)}</Row>
          })}
        </div>
      )}
      <button className="btn primary" disabled={!ready || busy}>{busy ? <span className="spinner" /> : t('Run')}</button>
    </form>
  )
}
