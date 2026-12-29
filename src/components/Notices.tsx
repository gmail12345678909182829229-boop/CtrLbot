import { useEffect, useRef, useState } from 'react'
import { useEscape } from '../escape'
import { locale, t } from '../i18n'
import { isMuted } from '../rules'
import { bot, useStore } from '../store'
import type { CardData, Dialog, NotificationMode } from '../types'
import Avatar from './Avatar'
import { Bell, BellOff, Check, Close, Gear, Reply, Send } from './icons'
import { Deleted, Journal, Planned, Saved } from './Library'
import { Modal } from './Overlays'
import { openSettings } from './Settings'

const HOUR = 3_600_000
export const TIMES: [string, number][] = [['15 minutes', HOUR / 4], ['1 hour', HOUR], ['8 hours', 8 * HOUR], ['24 hours', 24 * HOUR], ['Until I turn it back on', Infinity]]
export const muteFor = (id: string, time: number): void => {
  useStore.getState().mute(id, time === Infinity ? time : Date.now() + time)
  useStore.getState().toast(t('Muted'), 'success')
}

/** How far a finger must go to throw a card away. */
const THROW = 70

/** A message that arrived in another conversation. */
function Card({ c }: { c: CardData }) {
  const seconds = useStore((s) => s.settings.cardSeconds)
  const canReply = useStore((s) => !c.guildId || !!s.guilds.find((g) => g.id === c.guildId))
  const { closeCard, goTo, markRead, run } = useStore.getState()
  const [mode, setMode] = useState<'' | 'reply' | 'mute'>('')
  const [held, setHeld] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [pull, setPull] = useState({ x: 0, y: 0 })
  const from = useRef<{ x: number; y: number } | null>(null)
  const moved = useRef(false)
  const close = (): void => closeCard(c.channelId)
  useEscape(() => setMode(''), !!mode)

  // Nobody loses a card they are pointing at or answering.
  useEffect(() => {
    if (!seconds || mode || held) return
    const timer = setTimeout(close, seconds * 1000)
    return () => clearTimeout(timer)
  }, [seconds, mode, held, c.at])

  const answer = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!text.trim() || busy) return
    setBusy(true)
    const ok = await run(bot().send(c.channelId, text.trim()), t('Reply sent'))
    setBusy(false)
    if (ok) markRead(c.channelId)
  }

  return (
    <article
      className={'incoming' + (mode ? ' open' : '')}
      style={pull.x || pull.y ? { transform: `translate(${pull.x}px, ${pull.y}px)`, opacity: 1 - Math.min(0.7, Math.max(Math.abs(pull.x), -pull.y) / 200), transition: 'none' } : undefined}
      onPointerEnter={(e) => e.pointerType === 'mouse' && setHeld(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && setHeld(false)}
      onPointerDown={(e) => { if (e.pointerType !== 'mouse' && !mode) from.current = { x: e.clientX, y: e.clientY }; moved.current = false }}
      onPointerMove={(e) => {
        if (!from.current) return
        const x = e.clientX - from.current.x
        const y = Math.min(0, e.clientY - from.current.y)
        if (Math.hypot(x, y) > 8) moved.current = true
        if (moved.current) setPull(Math.abs(x) > -y ? { x, y: 0 } : { x: 0, y })
      }}
      onPointerUp={() => { from.current = null; if (Math.abs(pull.x) > THROW || pull.y < -THROW / 2) close(); else setPull({ x: 0, y: 0 }) }}
      onPointerCancel={() => { from.current = null; setPull({ x: 0, y: 0 }) }}
    >
      <button className="incoming-main" onClick={() => !moved.current && goTo(c.channelId)}>
        <Avatar of={{ name: c.author, avatar: c.avatar }} size={38} />
        <span>
          <span className="incoming-head"><b className="ellipsis">{c.author}</b>{c.count > 1 && <span className="badge inline">{c.count}</span>}</span>
          {c.where && <small className="incoming-where ellipsis">{c.where}</small>}
          <small className="incoming-text">{c.text}</small>
        </span>
      </button>
      <button className="icon-btn incoming-close" onClick={close} aria-label={t('Close')} title={t('Close')}><Close size={17} /></button>
      {mode === 'reply' ? (
        <form className="incoming-reply" onSubmit={answer}>
          <input className="input small" autoFocus value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder={t('Reply to {name}', { name: c.author })} aria-label={t('Reply to {name}', { name: c.author })} />
          <button className="send" disabled={busy || !text.trim()} aria-label={t('Send')}>{busy ? <span className="spinner" /> : <Send size={17} />}</button>
        </form>
      ) : mode === 'mute' ? (
        <div className="incoming-times">{TIMES.map(([label, time]) => <button key={label} className="chip-btn" onClick={() => muteFor(c.channelId, time)}>{t(label)}</button>)}</div>
      ) : (
        <div className="incoming-actions">
          {canReply && <button onClick={() => setMode('reply')}><Reply size={15} />{t('Reply')}</button>}
          <button onClick={() => markRead(c.channelId)}><Check size={15} />{t('Read')}</button>
          <button onClick={() => setMode('mute')}><BellOff size={15} />{t('Silence')}</button>
        </div>
      )}
    </article>
  )
}

export function Cards() {
  const cards = useStore((s) => s.cards)
  const place = useStore((s) => s.settings.cardPlace)
  if (!cards.length) return null
  return (
    <div className={'incoming-stack ' + place} role="status">
      {cards.map((c) => <Card key={c.channelId} c={c} />)}
      {cards.length > 1 && <button className="btn small incoming-all" onClick={() => useStore.getState().closeCard()}>{t('Close all')}</button>}
    </div>
  )
}

export function ago(at: number): string {
  const min = Math.floor((Date.now() - at) / 60_000)
  const f = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto', style: 'short' })
  if (min < 1) return t('now')
  return min < 60 ? f.format(-min, 'minute') : min < 1440 ? f.format(-Math.floor(min / 60), 'hour') : f.format(-Math.floor(min / 1440), 'day')
}

export function Inbox() {
  const inbox = useStore((s) => s.inbox)
  const hide = useStore((s) => s.settings.hideText)
  const { show, goTo, dropNotice, clearInbox, readAll } = useStore.getState()
  const close = (): void => show(null)
  const ext = useStore((s) => s.settings.extensions)
  const stuck = useStore((s) => s.agenda.filter((x) => x.botId === s.user?.id && x.state).length)
  const pages = ([['', 'Notifications', true], ['saved', 'Saved', ext.saved], ['planned', 'Planned', ext.later || ext.remind || stuck], ['deleted', 'Deleted', ext.deleted], ['journal', 'Log', ext.journal]] as const).filter(([, , on]) => on)
  const [page, setPage] = useState<string>(stuck ? 'planned' : '')
  const go = async (channelId: string, messageId?: string): Promise<void> => {
    close()
    if (useStore.getState().channel?.channelId !== channelId) await useStore.getState().openChannel(channelId)
    useStore.setState({ activeGuildId: useStore.getState().channel?.guildId ?? null })
    if (messageId) requestAnimationFrame(() => useStore.getState().jump(messageId))
  }
  const tabs = pages.length > 1 && <div className="tabs" role="tablist">{pages.map(([id, label]) => <button key={id} role="tab" aria-selected={page === id} className={page === id ? 'on' : ''} onClick={() => setPage(id)}>{t(label)}{id === 'planned' && stuck > 0 && <span className="badge inline">{stuck}</span>}</button>)}</div>
  if (page && pages.some(([id]) => id === page))
    return (
      <Modal title={t('Notifications')} onClose={close} width={500}>
        {tabs}
        {page === 'saved' ? <Saved go={go} /> : page === 'planned' ? <Planned go={go} /> : page === 'deleted' ? <Deleted go={go} /> : <Journal />}
      </Modal>
    )
  return (
    <Modal title={t('Notifications')} onClose={close} width={500}>
      {tabs}
      <div className="inbox-tools">
        <button className="btn small" onClick={readAll}>{t('All read')}</button>
        <button className="btn small" disabled={!inbox.length} onClick={clearInbox}>{t('Clear the list')}</button>
        <span className="grow" />
        <button className="icon-btn" onClick={() => openSettings('notifications')} aria-label={t('Notification settings')} title={t('Notification settings')}><Gear /></button>
      </div>
      {!inbox.length && <div className="inbox-empty"><Bell size={34} /><p>{t('Nothing here. The messages you are notified of are listed in this place, even after their card is gone.')}</p></div>}
      <ul className="inbox">
        {inbox.map((n) => (
          <li key={n.id} className={n.read ? 'read' : ''}>
            <button className="inbox-main" onClick={() => { close(); goTo(n.channelId) }}>
              <Avatar of={{ name: n.author, avatar: n.avatar }} size={38} />
              <span>
                <span className="incoming-head"><b className="ellipsis">{n.author}</b><time>{ago(n.at)}</time></span>
                <small className="incoming-where ellipsis">{n.where || t('Direct message')}</small>
                <small className="incoming-text">{hide ? t('New message') : n.text}</small>
              </span>
            </button>
            <button className="icon-btn" onClick={() => dropNotice(n.id)} aria-label={t('Remove')} title={t('Remove')}><Close size={16} /></button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}

const LEVELS: [NotificationMode | '', string][] = [['', 'Same as my general setting'], ['all', 'Every message'], ['pings', 'Mentions and direct messages only'], ['none', 'Nothing']]

/** What one server, channel or conversation may notify. */
export function NotifyDialog({ d }: { d: Extract<Dialog, { kind: 'notify' }> }) {
  const s = useStore((x) => x.settings)
  const { setLevel, mute } = useStore.getState()
  const muted = isMuted(s, d.id)
  const until = s.mutedUntil[d.id]
  const levels = d.what === 'dm' ? LEVELS.filter(([id]) => id !== 'pings') : LEVELS
  return (
    <Modal title={(d.what === 'channel' ? '#' : '') + d.name} onClose={() => useStore.setState({ dialog: null })} width={440}>
      <h3>{t('Notify me of')}</h3>
      {levels.map(([id, label]) => (
        <label key={id} className="radio"><input type="radio" name="level" disabled={muted} checked={(s.levels[d.id] ?? '') === id} onChange={() => setLevel(d.id, id || null)} /> {t(label)}</label>
      ))}
      <h3>{t('Mute')}</h3>
      {muted ? (
        <div className="notice">
          {until && !s.mutedChannels.includes(d.id) ? t('Muted until {time}', { time: new Date(until).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' }) }) : t('Muted until you turn it back on')}
          <button className="btn small primary" onClick={() => mute(d.id, 0)}>{t('Turn back on')}</button>
        </div>
      ) : <div className="chips">{TIMES.map(([label, time]) => <button key={label} className="chip-btn" onClick={() => muteFor(d.id, time)}>{t(label)}</button>)}</div>}
      <p className="muted">{d.what === 'server' ? t('This applies to all its channels. A channel can have its own choice: right-click it, or press and hold it.') : t('Muted: no notification and no red number.')}</p>
    </Modal>
  )
}
