import { memo, useState } from 'react'
import { emojiUrl } from '../emojis'
import { has, useExt } from '../extensions'
import { formatContent, plain } from '../format'
import { earlier } from '../ghosts'
import { locale, t } from '../i18n'
import { bot, useStore } from '../store'
import type { AttachmentFile, MessageData, Reaction } from '../types'
import Avatar from './Avatar'
import { Check, Copy, File, Pencil, Pin, Reply, Smile, Trash } from './icons'
import { tint } from './Overlays'
import { InviteCard, inviteCodes } from './InviteCard'
import { Component, Embed, Picture } from './Rich'
import { VoicePlayer } from './VoiceNote'

const clock = (ts: number): string => new Date(ts).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', ...(has(useStore.getState().settings, 'seconds') ? { second: '2-digit' } : {}) })

function when(ts: number): string {
  const d = new Date(ts)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return clock(ts)
  if (d.toDateString() === yesterday.toDateString()) return t('Yesterday, {time}', { time: clock(ts) })
  return d.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + clock(ts)
}

const sizeOf = (bytes: number): string =>
  bytes > 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB'

function systemText(m: MessageData): string | null {
  switch (m.type) {
    case 6: return t('pinned a message.')
    case 7: return t('joined the server.')
    case 8: case 9: case 10: case 11: return t('boosted the server.')
    case 18: return t('started a thread: {name}', { name: m.content })
    default: return null
  }
}

export const deleteMessage = async (m: MessageData): Promise<void> => {
  const s = useStore.getState()
  const ok = await s.ask({
    title: t('Delete message'),
    body: t('This message will be removed for everyone. This cannot be undone.'),
    action: t('Delete')
  })
  if (ok) void s.run(bot().remove(m.channelId, m.id))
}

export const copyText = (text: string, done: string): void => {
  const { toast } = useStore.getState()
  const copied = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('no clipboard'))
  copied.then(() => toast(done, 'success')).catch(() => toast(t('The browser blocked copying.'), 'error'))
}

/** The message this one answers, on one line. */
function Quoted({ to, mentions }: { to: NonNullable<MessageData['replyTo']>; mentions: MessageData['mentions'] }) {
  const { id, author: name, avatar, content } = to
  return (
    <button className="reply-line" onClick={() => id && useStore.getState().jump(id)}>
      <Reply size={13} />
      {avatar && <Avatar of={{ name, avatar }} size={16} />}
      <b>{name}</b>
      <span className="ellipsis">{plain(content, mentions) || t('Attachment or embed')}</span>
    </button>
  )
}

function Media({ f }: { f: AttachmentFile }) {
  const reveal = useExt('reveal')
  const [shown, setShown] = useState(false)
  const media = f.kind === 'image' ? <Picture src={f.url} />
    : f.kind === 'video' ? <video src={f.url} controls preload="metadata" />
    : f.secs ? <VoicePlayer f={f} />
    : f.kind === 'audio' ? <audio src={f.url} controls preload="none" />
    : (
      <a className="file" href={f.url} target="_blank" rel="noreferrer noopener">
        <File /> <span className="ellipsis">{f.name}</span> <small>{sizeOf(f.size)}</small>
      </a>
    )
  if (!f.spoiler || shown || reveal) return media
  return (
    <div className="media-spoiler" onClick={() => setShown(true)}>
      <span inert>{media}</span>
      <button aria-label={t('Show')}>{t('Spoiler')}</button>
    </div>
  )
}

/** Says a message was edited. With the extension, shows what it said before. */
function Edited({ m }: { m: MessageData }) {
  const on = useExt('edits')
  const [open, setOpen] = useState(false)
  const past = on ? earlier(m.id) : []
  if (!past.length) return <small className="edited"> {t('(edited)')}</small>
  return (
    <>
      {' '}<button className="edited link-btn" aria-expanded={open} onClick={() => setOpen(!open)}>{t('(edited)')}</button>
      {open && <span className="past">{past.map((text, i) => <span key={i}>{formatContent(text, m.mentions)}</span>)}</span>}
    </>
  )
}

/** A reaction and its count. A click adds or takes back the bot's own. */
function Reacted({ r: { emoji, id, animated, me, count }, to }: { r: Reaction; to: MessageData }) {
  const toggle = (): void => void useStore.getState().run(bot().react(to.channelId, to.id, id ? [emoji, id].join(':') : emoji, !me))
  return (
    <button className={me ? 'reaction me' : 'reaction'} aria-pressed={me} onClick={toggle}>
      {id ? <img alt={emoji} src={emojiUrl(id, animated, 32)} /> : emoji}
      <span>{count}</span>
    </button>
  )
}

function Row({ m, grouped, compact, tick }: { m: MessageData; grouped: boolean; compact: boolean; tick?: 'sent' | 'seen' }) {
  const canSend = useStore((s) => !!s.channel?.canSend)
  const canManage = useStore((s) => !!s.channel?.canManageMessages)
  const jumped = useStore((s) => s.jumpId === m.id)
  const who = { name: m.author, avatar: m.avatarUrl }
  const profile = (): void => void useStore.getState().openProfile(m.authorId)
  useExt('seconds')
  const ignored = useStore((s) => !!s.settings.ignored[m.authorId])
  const ticked = useStore((s) => (s.selected ? s.selected.includes(m.id) : null))
  const [peek, setPeek] = useState(false)
  const picking = ticked !== null && !m.gone
  const pick = (): void => useStore.getState().toggleSelected(m.id)
  const system = systemText(m)
  const openMenu = (x: number, y: number, react: boolean): void =>
    useStore.setState({ messageMenu: { x, y, id: m.id, react } })

  if (system)
    return (
      <div id={'msg-' + m.id} className="message system">
        <button className="link-btn" onClick={profile}>{who.name}</button> {system} <time>{when(m.timestamp)}</time>
      </div>
    )

  if (ignored && !peek)
    return <div id={'msg-' + m.id} className="message system">{t('Message from someone you ignore.')} <button className="link-btn" onClick={() => setPeek(true)}>{t('Show')}</button></div>

  return (
    <div
      id={'msg-' + m.id}
      onClickCapture={picking ? (e) => { e.preventDefault(); e.stopPropagation(); pick() } : undefined}
      onDoubleClick={(e) => {
        if (picking || m.gone || !has(useStore.getState().settings, 'doubleClick') || (e.target as HTMLElement).closest('a, button, video, audio')) return
        window.getSelection()?.removeAllRanges()
        if (m.isSelf && m.content) useStore.setState({ editingId: m.id, replyTo: null })
        else if (canSend) useStore.setState({ replyTo: m, editingId: null })
      }}
      className={'message' + (m.gone ? ' gone' : '') + (m.waiting ? ' waiting' : '') + (picking ? ' picking' : '') + (ticked ? ' ticked' : '') + (grouped ? ' grouped' : '') + (compact ? ' compact' : '') + (m.mentionsMe ? ' mention' : '') + (jumped ? ' jumped' : '')}
      onContextMenu={(e) => {
        // A right-click on a link keeps the browser's menu. A long press has none to offer.
        if (e.nativeEvent.isTrusted && ((e.target as HTMLElement).closest('a') || window.getSelection()?.toString())) return
        e.preventDefault()
        if (!picking) openMenu(e.clientX, e.clientY, false)
      }}
    >
      {m.replyTo && <Quoted to={m.replyTo} mentions={m.mentions} />}
      <div className="message-grid">
        {grouped ? (
          <time className="gutter-time">{clock(m.timestamp)}</time>
        ) : (
          <button className="avatar-btn" aria-label={t('Profile of {name}', who)} onClick={profile}><Avatar of={who} size={40} /></button>
        )}
        <div className="message-body">
          {!grouped && (
            <div className="message-head">
              <button className="author" onClick={profile} style={tint(m.roleColor)}>{who.name}</button>
              {m.bot && <span className={'tag' + (m.isSelf ? ' self' : '')}>{m.isSelf ? t('You') : 'Bot'}</span>}
              <time>{when(m.timestamp)}</time>
              {m.pinned && <Pin size={13} />}
              {m.gone && <span className="gone-tag">{t('Deleted')}</span>}
            </div>
          )}
          {m.forwarded && <div className="forwarded">{t('Forwarded')}</div>}
          {m.content && (
            <div className="message-text">
              {formatContent(m.content, m.mentions)}
              {m.edited && <Edited m={m} />}
            </div>
          )}
          {m.files.length > 0 && (
            <div className="media">
              {m.files.map((f, i) => <Media key={i} f={f} />)}
            </div>
          )}
          {m.content && inviteCodes(m.content).map((code) => <InviteCard key={code} code={code} author={m.author} />)}
          {m.stickers.map((s, i) => s.url ? <img key={i} className="sticker" src={s.url} alt={s.name} title={s.name} /> : <span key={i} className="muted">{t('Sticker: {name}', { name: s.name })}</span>)}
          {m.embeds.map((e, i) => <Embed key={i} e={e} mentions={m.mentions} />)}
          {m.poll && (
            <div className="poll">
              <b>{m.poll.question}</b>
              {m.poll.answers.map((a, i) => {
                const total = m.poll!.answers.reduce((n, x) => n + x.votes, 0)
                const share = total ? Math.round((a.votes / total) * 100) : 0
                return <div key={i} className="poll-answer"><i style={{ width: share + '%' }} /><span>{a.text}</span><small>{a.votes} · {share} %</small></div>
              })}
              <small className="muted">{m.poll.closed ? t('Poll closed') : t('Poll open: people vote in Discord.')}</small>
            </div>
          )}
          {m.components.length > 0 && <div className="components">{m.components.map((c, i) => <Component key={i} c={c} mentions={m.mentions} />)}</div>}
          {m.reactions.length > 0 && <div className="reactions">{m.reactions.map((r) => <Reacted key={r.id ?? r.emoji} r={r} to={m} />)}</div>}
          {tick && (
            <div className={'ticks ' + tick} title={tick === 'seen' ? t('Seen: they wrote, typed or reacted since.') : t('Sent. Discord does not tell bots when a message is read: it turns to seen once the person writes, types or reacts.')}>
              <Check size={14} />{tick === 'seen' && <Check size={14} />} {tick === 'seen' ? t('Seen') : t('Sent')}
            </div>
          )}
        </div>
      </div>
      {picking && <i className="tick" role="checkbox" aria-checked={!!ticked}>{ticked && <Check size={14} />}</i>}
      {!picking && !m.gone && <div className="message-actions">
        <button onClick={(e) => openMenu(e.clientX - 200, e.clientY + 12, true)} aria-label={t('React')} title={t('React')}><Smile size={18} /></button>
        {canSend && <button onClick={() => useStore.setState({ replyTo: m, editingId: null })} aria-label={t('Reply')} title={t('Reply')}><Reply size={18} /></button>}
        {m.isSelf && m.content && <button onClick={() => useStore.setState({ editingId: m.id, replyTo: null })} aria-label={t('Edit')} title={t('Edit')}><Pencil size={18} /></button>}
        {m.content && <button onClick={() => copyText(m.content, t('Text copied'))} aria-label={t('Copy text')} title={t('Copy text')}><Copy size={18} /></button>}
        {(m.isSelf || canManage) && <button className="danger" onClick={() => deleteMessage(m)} aria-label={t('Delete')} title={t('Delete')}><Trash size={18} /></button>}
      </div>}
    </div>
  )
}

export default memo(Row)
