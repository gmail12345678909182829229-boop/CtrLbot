import { useState } from 'react'
import { useEscape } from '../escape'
import { locale, t } from '../i18n'
import { bot, useStore } from '../store'
import type { ActivityInfo, ProfileData } from '../types'
import Avatar from './Avatar'
import { Check, Close } from './icons'
import { copyText } from './Message'
import { bannerStyle, STATUSES } from './SelfProfile'
import { PersonVolume } from './Voice'

export const statusLabel = (status: string): string => t(STATUSES.find(([id]) => id === status)?.[1] ?? 'Offline')

const VERBS: Record<number, string> = { 0: 'Playing', 1: 'Streaming', 2: 'Listening to', 3: 'Watching', 5: 'Competing in' }
const DEVICES: Record<string, string> = { desktop: 'Computer', mobile: 'Phone', web: 'Browser', embedded: 'Console' }

function Picture({ src, className, title }: { src: string; className: string; title?: string }) {
  const [broken, setBroken] = useState(false)
  return broken ? null : <img className={className} src={src} alt={title ?? ''} title={title} draggable={false} onError={() => setBroken(true)} />
}

const elapsed = (since: number): string => {
  const min = Math.max(1, Math.floor((Date.now() - since) / 60_000))
  return min < 60 ? t('for {n} min', { n: min }) : t('for {n} h', { n: Math.floor(min / 60) })
}

function Activity({ a }: { a: ActivityInfo }) {
  if (a.type === 4)
    return <p className="profile-custom">{a.emoji && (a.emoji.url ? <Picture className="custom-emoji" src={a.emoji.url} /> : a.emoji.text)} {a.details}</p>
  return (
    <div className="profile-activity">
      {a.image && <Picture className="activity-art" src={a.image} />}
      <span>
        <small>{t(VERBS[a.type] ?? 'Playing')}{a.since && a.type !== 2 ? ' ' + elapsed(a.since) : ''}</small>
        <b>{a.name}</b>
        {a.details && <span className="ellipsis">{a.details}</span>}
        {a.state && <span className="ellipsis">{a.state}</span>}
      </span>
    </div>
  )
}

function Card({ p, close }: { p: ProfileData; close: () => void }) {
  const openDM = useStore((s) => s.openDM)
  const openPicture = (src: string | null): void => { if (src) useStore.setState({ lightbox: src }) }
  const self = useStore((s) => s.user?.id)
  const canSend = useStore((s) => s.channel?.canSend)
  const [note, setNote] = useState(() => useStore.getState().settings.notes[p.id] ?? '')
  const keepNote = (text: string): void => {
    setNote(text)
    const { settings, apply } = useStore.getState()
    const { [p.id]: _, ...notes } = settings.notes
    apply({ notes: text.trim() ? { ...notes, [p.id]: text } : notes })
  }
  const date = (ts: number): string => new Date(ts).toLocaleDateString(locale(), { dateStyle: 'long' })
  const dates: [string, number | null][] = [['Account created', p.createdAt], ['Joined the server', p.joinedAt], ['Boosting since', p.boostingSince], ['Timed out until', p.timedOutUntil]]
  return (
    <>
      <button className="icon-btn profile-close" onClick={close} aria-label={t('Close')}><Close size={18} /></button>
      <div className="profile-scroll">
      <button className="profile-banner" style={bannerStyle(p.banner, p.bannerColor)} disabled={!p.banner} onClick={() => openPicture(p.banner)} aria-label={t('Banner')} />
      <div className="profile-body">
        <button className="profile-face" onClick={() => openPicture(p.avatar)} aria-label={t('Profile picture')}>
          <Avatar of={{ name: p.displayName, avatar: p.avatar }} size={92} status={p.status} />
          {p.decoration && <Picture className="decoration" src={p.decoration} />}
        </button>
        <div className="profile-name">
          {p.nameplate && <Picture className="nameplate" src={p.nameplate} />}
          <h2 style={p.roleColor ? { color: p.roleColor } : undefined}>
            {p.displayName}
            {p.bot && <span className="tag">{p.verified && <Check size={11} />}Bot</span>}
            {p.tag && <span className="tag server-tag" title={t('Server tag')}>{p.tag.icon && <Picture className="tag-icon" src={p.tag.icon} />}{p.tag.text}</span>}
          </h2>
          <p className="muted">{p.displayName !== p.globalName && p.globalName + ' · '}@{p.username}</p>
        </div>
        {p.badges.length > 0 && <div className="profile-badges">{p.badges.map((b) => <Picture key={b.icon} className="profile-badge" src={b.icon} title={b.name} />)}</div>}
        {p.status && (
          <p className="profile-status"><i className={'status-dot flat ' + p.status} /> {statusLabel(p.status)}{p.devices.length > 0 && <span className="muted"> · {p.devices.map((d) => t(DEVICES[d] ?? d)).join(', ')}</span>}</p>
        )}
        {p.activities.map((a, i) => <Activity key={i} a={a} />)}
        {p.badges.length > 0 && <><h3>{t('Badges')}</h3><ul className="badge-list">{p.badges.map((b) => <li key={b.icon}><Picture className="profile-badge" src={b.icon} />{b.name}</li>)}</ul></>}
        <dl>{dates.map(([label, at]) => at && <div key={label}><dt>{t(label)}</dt><dd>{date(at)}</dd></div>)}</dl>
        {(p.roles.length > 0 || p.owner) && (
          <>
            <h3>{t('Roles')}</h3>
            <div className="pills">
              {p.owner && <span className="role">👑 {t('Owner')}</span>}
              {p.roles.map((r, i) => <span key={i} className="role"><i style={{ background: r.color ?? 'var(--text-faint)' }} />{r.name}</span>)}
            </div>
          </>
        )}
        {p.servers.length > 0 && (
          <>
            <h3>{t('Servers in common')}</h3>
            <div className="pills">{p.servers.map((g) => <span key={g.id} className="role"><Avatar of={{ name: g.name, avatar: g.icon }} size={18} />{g.name}</span>)}</div>
          </>
        )}
        <PersonVolume id={p.id} />
        <h3>{t('Private note')}</h3>
        <textarea className="input profile-memo" rows={2} maxLength={500} value={note} onChange={(e) => keepNote(e.target.value)} placeholder={t('Only you see it, on this device')} aria-label={t('Private note')} />
        <div className="field-row profile-actions">
          {!p.bot && p.id !== self && <button className="btn primary" onClick={() => { close(); void openDM(p.id) }}>{t('Send a message')}</button>}
          {canSend && <button className="btn" onClick={() => useStore.setState({ profile: null, mentionInsert: { id: p.id, at: Date.now() } })}>{t('Mention')}</button>}
          <button className="btn" onClick={() => copyText(p.id, t('ID copied'))}>{t('Copy ID')}</button>
        </div>
        <p className="muted profile-note">{t('Discord does not show bots the bio, the pronouns or the linked accounts.')}</p>
      </div>
      </div>
    </>
  )
}

export default function ProfileCard() {
  const p = useStore((s) => s.profile)
  const close = (): void => useStore.setState({ profile: null })
  useEscape(close, !!p)
  if (!p || !bot()) return null
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal profile" role="dialog" aria-modal="true" aria-label={t('Profile')}>
        {p === 'loading' ? <div className="profile-wait"><span className="spinner" /></div> : <Card p={p} close={close} />}
      </div>
    </div>
  )
}
