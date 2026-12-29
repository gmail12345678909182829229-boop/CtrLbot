import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { explain } from '../discord/bot'
import { locale, t } from '../i18n'
import { emptyModules } from '../modules'
import { modules, useStore } from '../store'
import type { Giveaway, GuildModules } from '../types'
import CommandList from './CommandList'
import { Close, Plus, Trash } from './icons'
import TicketPanels from './TicketPanels'

const DURATIONS: [string, number][] = [['10 minutes', 10], ['1 hour', 60], ['6 hours', 360], ['1 day', 1440], ['3 days', 4320], ['1 week', 10080], ['2 weeks', 20160]]

/** Runs a module action, showing what Discord answers when it fails. */
export async function attempt(run: () => Promise<unknown>, ok: string): Promise<boolean> {
  const { toast } = useStore.getState()
  try {
    await run()
    toast(ok, 'success')
    return true
  } catch (e) {
    toast(explain(e), 'error')
    return false
  }
}

let openFirst = ''
/** The module of that name is unfolded the next time the page shows. */
export const openModule = (id: string): void => { openFirst = id }

function Module({ id, icon, name, hint, on, onToggle, children }: { id?: string; icon: string; name: string; hint: string; on?: boolean; onToggle?: (v: boolean) => void; children: ReactNode }) {
  const [open, setOpen] = useState(!!id && id === openFirst)
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!id || id !== openFirst) return
    openFirst = ''
    box.current?.scrollIntoView({ block: 'start' })
  }, [id])
  return (
    <section ref={box} className={'module' + (open ? ' open' : '')}>
      <header>
        <button className="module-name" aria-expanded={open} onClick={() => setOpen(!open)}><span className="module-icon">{icon}</span><span><b>{name}</b><small>{hint}</small></span></button>
        {onToggle && <label className="toggle-row"><input type="checkbox" role="switch" checked={!!on} aria-label={name} onChange={(e) => { onToggle(e.target.checked); if (e.target.checked) setOpen(true) }} /></label>}
      </header>
      {open && <div className="module-body form">{children}</div>}
    </section>
  )
}

export default function Modules() {
  const d = useStore((s) => s.serverDetail)!
  const saved = useStore((s) => s.modules[d.id])
  const missing = useStore((s) => s.missing)
  const m: GuildModules = { ...emptyModules(), ...saved }
  const set = (change: Partial<GuildModules>): void => useStore.getState().setModules(d.id, change)
  const texts = d.channels.filter((c) => c.type === 'text' || c.type === 'announcement')
  const roles = d.roles.filter((r) => r.id !== d.id && !r.managed && (d.caps.isOwner || r.position < d.caps.rank))

  const channelSelect = (value: string, onChange: (id: string) => void) => (
    <label className="setting"><span>{t('Channel')}</span><select className="input" value={value} onChange={(e) => onChange(e.target.value)}><option value="">{t('Choose')}</option>{texts.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}</select></label>
  )
  const roleSelect = (label: string, value: string, onChange: (id: string) => void) => (
    <label className="setting"><span>{t(label)}</span><select className="input" value={value} onChange={(e) => onChange(e.target.value)}><option value="">{t('Choose')}</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
  )
  const needsMembers = missing.members && <p className="notice warn">{t('Turn on the Server Members intent in the Developer Portal first.')}</p>
  const vars = <p className="muted">{t('You can write {user}, {name}, {server} and {count}: they are replaced each time.', { user: '{user}', name: '{name}', server: '{server}', count: '{count}' })}</p>

  return (
    <>
      <h2>{t('Modules')}</h2>
      <p className="notice">{t('Your bot does this by itself while CtrLbot is open on this device. Nothing is sent to our servers, so it pauses when you close the app. Giveaway entries keep counting.')}</p>

      <Module icon="⌨️" name={t('/ commands')} hint={t('/panel ticket, /clear, /delete channel, /ban and many more.')}><CommandList /></Module>

      <Module icon="🎉" name={t('Giveaways')} hint={t('Members react to take part, the bot draws the winners.')}><Giveaways list={m.giveaways} set={set} channelSelect={channelSelect} /></Module>

      <Module icon="👋" name={t('Welcome')} hint={t('A message when someone joins.')} on={m.welcome.on} onToggle={(on) => set({ welcome: { ...m.welcome, on } })}>
        {needsMembers}
        {channelSelect(m.welcome.channelId, (channelId) => set({ welcome: { ...m.welcome, channelId } }))}
        <textarea className="input" rows={3} maxLength={1500} value={m.welcome.text} onChange={(e) => set({ welcome: { ...m.welcome, text: e.target.value } })} aria-label={t('Message')} />
        {vars}
      </Module>

      <Module icon="🚪" name={t('Goodbye')} hint={t('A message when someone leaves.')} on={m.leave.on} onToggle={(on) => set({ leave: { ...m.leave, on } })}>
        {needsMembers}
        {channelSelect(m.leave.channelId, (channelId) => set({ leave: { ...m.leave, channelId } }))}
        <textarea className="input" rows={3} maxLength={1500} value={m.leave.text} onChange={(e) => set({ leave: { ...m.leave, text: e.target.value } })} aria-label={t('Message')} />
        {vars}
      </Module>

      <Module icon="🏷️" name={t('Automatic role')} hint={t('Given to every new member.')} on={m.autorole.on} onToggle={(on) => set({ autorole: { ...m.autorole, on } })}>
        {needsMembers}
        {roleSelect('Role', m.autorole.roleId, (roleId) => set({ autorole: { ...m.autorole, roleId } }))}
      </Module>

      <Module icon="🎭" name={t('Reaction roles')} hint={t('Members pick their roles with an emoji.')}><ReactionRoles list={m.reactionRoles} set={set} roles={roles} channelSelect={channelSelect} /></Module>

      <Module id="tickets" icon="🎫" name={t('Tickets')} hint={t('A panel that opens a private channel with the team.')}>
        <TicketPanels m={m} set={set} roles={roles} />
        {(m.tickets.on || m.tickets.roleId) && <label className="check"><input type="checkbox" checked={m.tickets.on} onChange={(e) => set({ tickets: { ...m.tickets, on: e.target.checked } })} /><span>{t('Keep the old ticket button working')}<small>{t('The one posted before version 1.3.')}</small></span></label>}
      </Module>

      <Module icon="💬" name={t('Automatic replies')} hint={t('The bot answers when a message contains a word.')} on={m.replies.on} onToggle={(on) => set({ replies: { ...m.replies, on } })}>
        {missing.content && <p className="notice warn">{t('Turn on the Message Content intent in the Developer Portal first.')}</p>}
        {m.replies.list.map((r, i) => {
          const edit = (change: Partial<typeof r>): void => set({ replies: { ...m.replies, list: m.replies.list.map((x, j) => (j === i ? { ...x, ...change } : x)) } })
          return (
            <div key={i} className="reply-edit">
              <input className="input" value={r.trigger} maxLength={60} onChange={(e) => edit({ trigger: e.target.value })} placeholder={t('Word, for example !rules')} aria-label={t('Word')} />
              <textarea className="input" rows={2} value={r.answer} maxLength={1500} onChange={(e) => edit({ answer: e.target.value })} placeholder={t('What the bot answers')} aria-label={t('What the bot answers')} />
              <button className="icon-btn" aria-label={t('Delete')} onClick={() => set({ replies: { ...m.replies, list: m.replies.list.filter((_, j) => j !== i) } })}><Trash size={17} /></button>
            </div>
          )
        })}
        <button className="btn small" disabled={m.replies.list.length >= 50} onClick={() => set({ replies: { ...m.replies, list: [...m.replies.list, { trigger: '', answer: '' }] } })}><Plus size={15} /> {t('Add a reply')}</button>
      </Module>
    </>
  )
}

type ChannelSelect = (value: string, onChange: (id: string) => void) => ReactNode

function Giveaways({ list, set, channelSelect }: { list: Giveaway[]; set: (c: Partial<GuildModules>) => void; channelSelect: ChannelSelect }) {
  const d = useStore((s) => s.serverDetail)!
  const [channelId, setChannelId] = useState('')
  const [prize, setPrize] = useState('')
  const [winners, setWinners] = useState(1)
  const [minutes, setMinutes] = useState(1440)
  const [busy, setBusy] = useState(false)
  const act = async (run: () => Promise<unknown>, ok: string): Promise<boolean> => {
    setBusy(true)
    const done = await attempt(run, ok)
    setBusy(false)
    return done
  }
  const start = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (await act(() => modules()!.startGiveaway(d.id, { channelId, prize: prize.trim(), winners, endsAt: Date.now() + minutes * 60_000 }), t('Giveaway started'))) setPrize('')
  }
  return (
    <>
      <form className="form" onSubmit={start}>
        <input className="input" value={prize} maxLength={200} onChange={(e) => setPrize(e.target.value)} placeholder={t('What is there to win?')} aria-label={t('What is there to win?')} />
        {channelSelect(channelId, setChannelId)}
        <label className="setting"><span>{t('Duration')}</span><select className="input" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>{DURATIONS.map(([l, v]) => <option key={v} value={v}>{t(l)}</option>)}</select></label>
        <label className="setting"><span>{t('Winners')}</span><input className="input" type="number" min={1} max={20} value={winners} onChange={(e) => setWinners(Math.min(20, Math.max(1, Number(e.target.value) || 1)))} /></label>
        <button className="btn primary" disabled={busy || !prize.trim() || !channelId}>{t('Start the giveaway')}</button>
      </form>
      {list.length > 0 && (
        <ul className="facts">
          {list.map((g) => (
            <li key={g.id}>
              <span className="who"><span><b>{g.prize}</b><small>{g.won ? t('Finished') : t('Ends {date}', { date: new Date(g.endsAt).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) })}</small></span></span>
              <span className="row-tools">
                <button className="btn small" disabled={busy} onClick={() => act(() => modules()!.draw(d.id, g), t('Winner drawn'))}>{g.won ? t('Draw again') : t('Draw now')}</button>
                {g.won && <button className="icon-btn" aria-label={t('Remove from the list')} title={t('Remove from the list')} onClick={() => set({ giveaways: list.filter((x) => x.id !== g.id) })}><Close size={16} /></button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function ReactionRoles({ list, set, roles, channelSelect }: { list: GuildModules['reactionRoles']; set: (c: Partial<GuildModules>) => void; roles: { id: string; name: string }[]; channelSelect: ChannelSelect }) {
  const d = useStore((s) => s.serverDetail)!
  const [channelId, setChannelId] = useState('')
  const [title, setTitle] = useState(() => t('Pick your roles'))
  const [pairs, setPairs] = useState([{ emoji: '🔔', roleId: '' }])
  const [busy, setBusy] = useState(false)
  const filled = pairs.filter((p) => p.emoji.trim() && p.roleId)
  const edit = (i: number, change: Partial<(typeof pairs)[number]>): void => setPairs(pairs.map((p, j) => (j === i ? { ...p, ...change } : p)))
  return (
    <>
      <input className="input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} aria-label={t('Title')} />
      {channelSelect(channelId, setChannelId)}
      {pairs.map((p, i) => (
        <div key={i} className="field-row">
          <input className="input emoji-input" value={p.emoji} onFocus={(e) => e.target.select()} onChange={(e) => edit(i, { emoji: e.target.value.trim() })} aria-label={t('Emoji')} />
          <select className="input" value={p.roleId} onChange={(e) => edit(i, { roleId: e.target.value })} aria-label={t('Role')}><option value="">{t('Choose')}</option>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
          {pairs.length > 1 && <button className="icon-btn" aria-label={t('Delete')} onClick={() => setPairs(pairs.filter((_, j) => j !== i))}><Trash size={17} /></button>}
        </div>
      ))}
      <button className="btn small" disabled={pairs.length >= 20} onClick={() => setPairs([...pairs, { emoji: '⭐', roleId: '' }])}><Plus size={15} /> {t('Add a role')}</button>
      <button className="btn primary" disabled={busy || !channelId || !filled.length || !title.trim()} onClick={async () => {
        setBusy(true)
        await attempt(() => modules()!.postReactionRoles(d.id, channelId, title.trim(), filled), t('Message posted'))
        setBusy(false)
      }}>{t('Post the message')}</button>
      {list.length > 0 && (
        <ul className="facts">
          {list.map((r) => (
            <li key={r.id}>
              <span className="who"><span><b>{r.title}</b><small>{r.pairs.map((p) => p.emoji).join(' ')}</small></span></span>
              <button className="btn small" onClick={() => set({ reactionRoles: list.filter((x) => x.id !== r.id) })}>{t('Stop')}</button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
