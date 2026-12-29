import { useEffect, useState } from 'react'
import { TEXT_LIMIT, textsOf, withTexts } from '../containers'
import { explain } from '../discord/bot'
import { emojiUrl } from '../emojis'
import { formatContent } from '../format'
import { locale, t } from '../i18n'
import { bot, useStore } from '../store'
import type { Dialog, Person, Reaction } from '../types'
import Avatar from './Avatar'
import { Check, Close, Hash } from './icons'
import { copyText } from './Message'
import { Modal } from './Overlays'

type Of<K extends Dialog['kind']> = Extract<Dialog, { kind: K }>
const close = (): void => useStore.setState({ dialog: null })
const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Puts a text where the cursor is in the message box. */
export const insertText = (text: string): void => void window.dispatchEvent(new CustomEvent('insert-text', { detail: text }))

function Forward({ d }: { d: Of<'forward'> }) {
  const guilds = useStore((s) => s.guilds)
  const dms = useStore((s) => s.dms)
  const [query, setQuery] = useState('')
  const [sent, setSent] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const q = fold(query.trim())
  const places = [
    ...dms.map((x) => ({ id: x.channelId, name: x.name, where: t('Direct message'), avatar: x.avatar as string | null })),
    ...guilds.flatMap((g) => g.categories.flatMap((c) => c.channels.filter((x) => !x.hidden && (x.type === 'text' || x.type === 'announcement')).map((x) => ({ id: x.id, name: x.name, where: g.name, avatar: null }))))
  ].filter((x) => fold(x.name + ' ' + x.where).includes(q))
  const send = async (id: string): Promise<void> => {
    setBusy(id)
    if (await useStore.getState().run(bot().forward(d.channelId, d.id, id), t('Message forwarded'))) setSent((x) => [...x, id])
    setBusy('')
  }
  return (
    <Modal title={t('Forward to')} onClose={close} width={440}>
      <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Channel, server or person')} aria-label={t('Channel, server or person')} />
      <div className="place-list">
        {places.slice(0, 60).map((x) => (
          <div key={x.id} className="place">
            {x.avatar !== null ? <Avatar of={{ name: x.name, avatar: x.avatar }} size={28} /> : <Hash size={18} />}
            <span><b className="ellipsis">{x.name}</b><small className="ellipsis">{x.where}</small></span>
            <button className="btn small" disabled={!!busy || sent.includes(x.id)} onClick={() => void send(x.id)}>{busy === x.id ? <span className="spinner" /> : sent.includes(x.id) ? <><Check size={14} /> {t('Sent')}</> : t('Send')}</button>
          </div>
        ))}
        {!places.length && <p className="empty-note">{t('Nothing found.')}</p>}
      </div>
    </Modal>
  )
}

const keyOf = (r: Reaction): string => r.id ?? r.emoji

function Reactors({ d }: { d: Of<'reactors'> }) {
  const [on, setOn] = useState(d.reactions[0])
  const [people, setPeople] = useState<Person[] | null>(null)
  useEffect(() => {
    let live = true
    setPeople(null)
    bot().reactors(d.channelId, d.id, on).then((list) => live && setPeople(list), (e) => { if (live) setPeople([]); useStore.getState().toast(explain(e), 'error') })
    return () => { live = false }
  }, [d.channelId, d.id, on])
  return (
    <Modal title={t('Reactions')} onClose={close} width={420}>
      <div className="reactions reactor-tabs">
        {d.reactions.map((r) => (
          <button key={keyOf(r)} className={'reaction' + (r === on ? ' me' : '')} aria-pressed={r === on} onClick={() => setOn(r)}>
            {r.id ? <img alt={r.emoji} src={emojiUrl(r.id, r.animated, 32)} /> : r.emoji}<span>{r.count}</span>
          </button>
        ))}
      </div>
      {!people && <span className="spinner" />}
      {people?.map((p) => (
        <button key={p.id} className="row member" onClick={() => { close(); void useStore.getState().openProfile(p.id) }}>
          <Avatar of={p} size={32} /><span className="ellipsis">{p.name}</span>{p.bot && <span className="tag">Bot</span>}
        </button>
      ))}
    </Modal>
  )
}

function Source({ d }: { d: Of<'raw'> }) {
  const content = useStore((s) => s.messages.find((m) => m.id === d.id)?.content ?? '')
  const data = JSON.stringify(bot().source(d.id) ?? {}, null, 2)
  return (
    <Modal title={t('Message source')} onClose={close} width={640} footer={<>{content && <button className="btn" onClick={() => copyText(content, t('Text copied'))}>{t('Copy text')}</button>}<button className="btn primary" onClick={() => copyText(data, t('Data copied'))}>{t('Copy the data')}</button></>}>
      {content && <><h3>{t('Raw text')}</h3><pre className="code-block source">{content}</pre></>}
      <h3>{t('Data')}</h3>
      <pre className="code-block source">{data}</pre>
    </Modal>
  )
}

/** Changes the texts of a container. The buttons, images and colours stay. */
function Texts({ d }: { d: Of<'texts'> }) {
  const before = textsOf(d.components)
  const [texts, setTexts] = useState(before)
  const [busy, setBusy] = useState(false)
  const size = texts.reduce((n, x) => n + x.trim().length, 0)
  const save = async (): Promise<void> => {
    setBusy(true)
    const ok = await useStore.getState().run(bot().editComponents(d.channelId, d.id, withTexts(d.components, texts)), t('Message edited'))
    setBusy(false)
    if (ok) close()
  }
  return (
    <Modal title={t('Edit the texts')} onClose={close} width={640} footer={<><button className="btn" onClick={close}>{t('Cancel')}</button><button className="btn primary" disabled={busy || !size || size > TEXT_LIMIT || texts.every((x, i) => x === before[i])} onClick={() => void save()}>{busy ? <span className="spinner" /> : t('Save')}</button></>}>
      <p className="muted">{t('The buttons, images and colours stay as they are. An emptied text goes away.')} <small className={size > TEXT_LIMIT ? 'counter over' : 'counter'}>{size}/{TEXT_LIMIT}</small></p>
      <div className="text-parts">{texts.map((x, i) => <textarea key={i} className="input" rows={Math.min(12, Math.max(1, Math.ceil(x.length / 60) + x.split('\n').length - 1))} value={x} onChange={(e) => setTexts(texts.with(i, e.target.value))} aria-label={t('Text {n}', { n: i + 1 })} />)}</div>
    </Modal>
  )
}

const pad = (n: number): string => String(n).padStart(2, '0')
const STYLES = ['f', 'F', 'D', 'd', 't', 'T', 'R']

function Stamp() {
  const [at, setAt] = useState(() => {
    const d = new Date(Date.now() + 3_600_000)
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`
  })
  const seconds = Math.floor(new Date(at).getTime() / 1000)
  return (
    <Modal title={t('Insert a date')} onClose={close} width={420}>
      <input type="datetime-local" className="input" value={at} onChange={(e) => setAt(e.target.value)} aria-label={t('Date')} />
      <p className="muted stamp-note">{t('Everyone reads it in their own time zone. Choose how it looks:')}</p>
      {Number.isFinite(seconds) && <div className="stamps">{STYLES.map((s) => <button key={s} className="row" onClick={() => { close(); insertText(`<t:${seconds}:${s}>`) }}>{formatContent(`<t:${seconds}:${s}>`)}</button>)}</div>}
    </Modal>
  )
}

function Hidden({ d }: { d: Of<'hidden'> }) {
  const c = bot().hiddenChannel(d.guildId, d.id)
  if (!c) return null
  return (
    <Modal title={'🔒 ' + c.name} onClose={close} width={440}>
      <p className="muted">{t('The bot does not have the right to open this channel. Its messages cannot be read.')}</p>
      {c.topic && <><h3>{t('Topic')}</h3><p>{c.topic}</p></>}
      {c.last && <><h3>{t('Last message')}</h3><p>{new Date(c.last).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' })}</p></>}
      <h3>{t('Roles that can see it')}</h3>
      <div className="pills">{c.roles.map((r) => <span key={r.id} className="role"><i style={{ background: r.color ?? 'var(--text-faint)' }} />{r.name}</span>)}{!c.roles.length && <span className="muted">{t('None')}</span>}</div>
    </Modal>
  )
}

export default function MessageDialogs() {
  const d = useStore((s) => s.dialog)
  switch (d?.kind) {
    case 'forward': return <Forward key={d.id} d={d} />
    case 'reactors': return <Reactors key={d.id} d={d} />
    case 'texts': return <Texts key={d.id} d={d} />
    case 'raw': return <Source d={d} />
    case 'stamp': return <Stamp />
    case 'hidden': return <Hidden d={d} />
    default: return null
  }
}

/** Takes the place of the message box while messages are ticked. */
export function SelectionBar() {
  const selected = useStore((s) => s.selected)!
  const messages = useStore((s) => s.messages)
  const canManage = useStore((s) => !!s.channel?.canManageMessages)
  const channelId = useStore((s) => s.channel!.channelId)
  const [busy, setBusy] = useState(false)
  const stop = (): void => useStore.setState({ selected: null })
  const list = messages.filter((m) => selected.includes(m.id))
  const mine = list.filter((m) => canManage || m.isSelf)
  const remove = async (): Promise<void> => {
    const { ask, toast } = useStore.getState()
    if (!(await ask({ title: t('Delete {n} messages', { n: mine.length }), body: t('They will be removed for everyone. This cannot be undone.'), action: t('Delete') }))) return
    setBusy(true)
    try {
      toast(t('{n} messages deleted', { n: await bot().removeMany(channelId, mine.map((m) => m.id)) }), 'success')
      stop()
    } catch (e) {
      toast(explain(e), 'error')
    }
    setBusy(false)
  }
  return (
    <div className="composer">
      <div className="composer-box selection-bar">
        <b>{t('{n} selected', { n: selected.length })}</b>
        <span className="grow" />
        <button className="btn small" disabled={!list.some((m) => m.content)} onClick={() => copyText(list.map((m) => `${m.author} : ${m.content}`).join('\n'), t('Text copied'))}>{t('Copy')}</button>
        <button className="btn small danger" disabled={busy || !mine.length || mine.length < list.length} title={mine.length < list.length ? t('The bot can only delete its own messages here.') : undefined} onClick={remove}>{busy ? <span className="spinner" /> : t('Delete')}</button>
        <button className="icon-btn" onClick={stop} aria-label={t('Cancel')} title={t('Cancel')}><Close size={18} /></button>
      </div>
    </div>
  )
}
