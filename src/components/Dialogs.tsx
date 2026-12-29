import { useEffect, useMemo, useRef, useState } from 'react'
import { useEscape } from '../escape'
import { useShallow } from 'zustand/react/shallow'
import { draftComponents, sizeOfTexts, TEXT_LIMIT, textsOf } from '../containers'
import { explain } from '../discord/bot'
import { plain } from '../format'
import { IMAGES, readImage } from '../images'
import { useExt } from '../extensions'
import { locale, t } from '../i18n'
import { isMuted } from '../rules'
import { loadDraft, saveDraft } from '../storage'
import { bot, useStore, voice } from '../store'
import type { BotProfile, ChannelKind, Dialog, EmbedDraft, EmbedText } from '../types'
import Avatar from './Avatar'
import { ChannelIcon } from './ChannelSidebar'
import { Close, Plus } from './icons'
import { exportChannel, gifOf, remindOf, toggleGif } from './Library'
import { copyText, deleteMessage } from './Message'
import { EmojiPicker } from './MessageInput'
import { Menu, Modal } from './Overlays'
import { Component } from './Rich'
import { ChannelManageItems } from './Manage'
import { bannerStyle } from './SelfProfile'

const QUICK = ['👍', '❤️', '😂', '🎉', '😮', '😢']

export function MessageMenu() {
  const menu = useStore((s) => s.messageMenu)
  const m = useStore((s) => s.messages.find((x) => x.id === s.messageMenu?.id))
  const channel = useStore((s) => s.channel)
  const run = useStore((s) => s.run)
  const translate = useExt('translate')
  const raw = useExt('raw')
  const saved = useExt('saved')
  const remind = useExt('remind')
  const gifs = useExt('gifs')
  const kept = useStore((s) => s.settings.saved.some((x) => x.id === s.messageMenu?.id))
  const ignored = useStore((s) => !!m && !!s.settings.ignored[m.authorId])
  if (!menu || !m || !channel) return null
  const close = (): void => useStore.setState({ messageMenu: null })
  const gif = gifs ? gifOf(m) : null
  const hasGif = !!gif && useStore.getState().settings.gifs.some((x) => x.url === gif.url)
  const then = (fn: () => void) => () => { close(); fn() }
  const react = (e: string): void => { close(); void run(bot().react(m.channelId, m.id, e, true)) }
  const dialog = (d: Dialog) => then(() => useStore.setState({ dialog: d }))
  if (m.gone)
    return (
      <Menu key="gone" x={menu.x} y={menu.y} onClose={close}>
        {m.content && <button className="menu-item" onClick={then(() => copyText(m.content, t('Text copied')))}>{t('Copy text')}</button>}
        <button className="menu-item" onClick={then(() => void useStore.getState().openProfile(m.authorId))}>{t('Profile')}</button>
        <button className="menu-item danger" onClick={then(() => useStore.getState().dismissGhost(m))}>{t('Remove from the screen')}</button>
      </Menu>
    )
  if (menu.react) return <Menu key="react" x={menu.x} y={menu.y} onClose={close}><EmojiPicker onPick={(e) => react(e.react)} /></Menu>
  return (
    <Menu key="menu" x={menu.x} y={menu.y} onClose={close}>
      <div className="menu-emoji">
        {QUICK.map((e) => <button key={e} onClick={() => react(e)}>{e}</button>)}
        <button onClick={() => useStore.setState({ messageMenu: { ...menu, react: true } })} aria-label={t('More emoji')}><Plus size={18} /></button>
      </div>
      {channel.canSend && <button className="menu-item" onClick={then(() => useStore.setState({ replyTo: m, editingId: null }))}>{t('Reply')}</button>}
      {m.isSelf && m.content && <button className="menu-item" onClick={then(() => useStore.setState({ editingId: m.id, replyTo: null }))}>{t('Edit')}</button>}
      {m.isSelf && !m.content && textsOf(m.components).length > 0 && <button className="menu-item" onClick={dialog({ kind: 'texts', channelId: m.channelId, id: m.id, components: m.components })}>{t('Edit the texts')}</button>}
      {channel.canThread && <button className="menu-item" onClick={then(() => useStore.setState({ dialog: { kind: 'thread', channelId: m.channelId, messageId: m.id, name: plain(m.content, m.mentions).slice(0, 60) } }))}>{t('Start a thread')}</button>}
      <button className="menu-item" onClick={dialog({ kind: 'forward', channelId: m.channelId, id: m.id })}>{t('Forward')}</button>
      {saved && <button className="menu-item" onClick={then(() => useStore.getState().saveMessage(m))}>{kept ? t('Remove from saved') : t('Save the message')}</button>}
      {remind && <button className="menu-item" onClick={then(() => remindOf(m, (plain(m.content || textsOf(m.components).join(' '), m.mentions)).slice(0, 200)))}>{t('Remind me')}</button>}
      {gif && <button className="menu-item" onClick={then(() => toggleGif(gif))}>{hasGif ? t('Remove from my GIFs') : t('Add to my GIFs')}</button>}
      {!m.isSelf && <button className="menu-item" onClick={then(() => useStore.getState().markUnread(m))}>{t('Mark as unread')}</button>}
      {m.reactions.length > 0 && <button className="menu-item" onClick={dialog({ kind: 'reactors', channelId: m.channelId, id: m.id, reactions: m.reactions })}>{t('Who reacted')}</button>}
      <button className="menu-item" onClick={then(() => void useStore.getState().openProfile(m.authorId))}>{t('Profile')}</button>
      {!m.isSelf && <button className="menu-item" onClick={then(() => useStore.getState().ignore(m.authorId, ignored ? null : m.author))}>{ignored ? t('Stop ignoring {name}', { name: m.author }) : t('Ignore {name}', { name: m.author })}</button>}
      <hr />
      <button className="menu-item" onClick={then(() => useStore.getState().toggleSelected(m.id))}>{t('Select messages')}</button>
      {translate && m.content && <a className="menu-item" href={`https://translate.google.com/?sl=auto&tl=${locale().slice(0, 2)}&op=translate&text=${encodeURIComponent(plain(m.content, m.mentions))}`} target="_blank" rel="noreferrer noopener" onClick={close}>{t('Translate')}</a>}
      {raw && <button className="menu-item" onClick={dialog({ kind: 'raw', id: m.id })}>{t('See the source')}</button>}
      {m.content && <button className="menu-item" onClick={then(() => copyText(m.content, t('Text copied')))}>{t('Copy text')}</button>}
      <button className="menu-item" onClick={then(() => copyText(`https://discord.com/channels/${channel.guildId ?? '@me'}/${m.channelId}/${m.id}`, t('Link copied')))}>{t('Copy link')}</button>
      <button className="menu-item" onClick={then(() => copyText(m.id, t('ID copied')))}>{t('Copy message ID')}</button>
      {channel.canPin && (
        <button className="menu-item" onClick={then(() => void run(bot().pin(m.channelId, m.id, !m.pinned), m.pinned ? t('Message unpinned') : t('Message pinned')))}>{m.pinned ? t('Unpin') : t('Pin')}</button>
      )}
      {channel.isNews && !(m.flags & 1) && (m.isSelf || channel.canManageMessages) && <button className="menu-item" onClick={then(() => void run(bot().publish(m.channelId, m.id), t('Announcement published')))}>{t('Publish to followers')}</button>}
      {m.embeds.length > 0 && m.content && (m.isSelf || channel.canManageMessages) && <button className="menu-item" onClick={then(() => void run(bot().hidePreviews(m), t('Previews removed')))}>{t('Remove the previews')}</button>}
      {m.reactions.length > 0 && channel.canManageMessages && <button className="menu-item danger" onClick={then(() => void run(bot().clearReactions(m.channelId, m.id), t('Reactions removed')))}>{t('Remove all reactions')}</button>}
      {!m.isSelf && <a className="menu-item danger" href="https://dis.gd/report" target="_blank" rel="noreferrer noopener" onClick={then(() => copyText(`https://discord.com/channels/${channel.guildId ?? '@me'}/${m.channelId}/${m.id}`, t('Message link copied: paste it in the report.')))}>{t('Report to Discord')}</a>}
      {(m.isSelf || channel.canManageMessages) && (<><hr /><button className="menu-item danger" onClick={then(() => void deleteMessage(m))}>{t('Delete')}</button></>)}
    </Menu>
  )
}

export function ChannelMenu() {
  const menu = useStore((s) => s.channelMenu)
  const muted = useStore((s) => !!s.channelMenu && isMuted(s.settings, s.channelMenu.id))
  const guildId = useStore((s) => s.activeGuildId)
  if (!menu) return null
  const s = useStore.getState()
  const type = s.guilds.find((g) => g.id === guildId)?.categories.flatMap((c) => c.channels).find((c) => c.id === menu.id)?.type
  const spoken = type === 'voice' || type === 'stage'
  const inside = s.voice?.channelId === menu.id
  const close = (): void => useStore.setState({ channelMenu: null })
  const then = (fn: () => void) => () => { close(); fn() }
  return (
    <Menu x={menu.x} y={menu.y} onClose={close}>
      {spoken && <button className="menu-item" onClick={then(() => (inside ? voice.leave() : void voice.join(guildId!, menu.id)))}>{inside ? t('Leave voice') : t('Join voice')}</button>}
      <button className="menu-item" onClick={then(() => s.markRead(menu.id))}>{t('Mark as read')}</button>
      <button className="menu-item" onClick={then(() => s.toggleMute(menu.id))}>{muted ? t('Unmute') : t('Mute')}</button>
      <button className="menu-item" onClick={then(() => useStore.setState({ dialog: { kind: 'notify', id: menu.id, name: menu.name, what: 'channel' } }))}>{t('Notifications')}</button>
      <hr />
      <button className="menu-item" onClick={then(() => copyText(`https://discord.com/channels/${guildId}/${menu.id}`, t('Link copied')))}>{t('Copy link')}</button>
      <button className="menu-item" onClick={then(() => copyText(menu.id, t('ID copied')))}>{t('Copy channel ID')}</button>
      {s.settings.extensions.export && type !== 'forum' && <button className="menu-item" onClick={then(() => void exportChannel(menu.id, menu.name))}>{t('Save the conversation')}</button>}
      <hr />
      <ChannelManageItems id={menu.id} name={menu.name} then={then} />
    </Menu>
  )
}

export function EditBotProfile() {
  const user = useStore((s) => s.user)!
  const show = useStore((s) => s.show)
  const toast = useStore((s) => s.toast)
  const run = useStore((s) => s.run)
  const [saved, setSaved] = useState<BotProfile | null>(null)
  const [name, setName] = useState('')
  const [about, setAbout] = useState('')
  const [avatar, setAvatar] = useState('')
  /** undefined: untouched, null: removed. */
  const [banner, setBanner] = useState<string | null | undefined>()
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const bannerInput = useRef<HTMLInputElement>(null)
  const close = (): void => show(null)
  const shownBanner = banner === undefined ? (saved?.banner ?? user.banner) : banner

  useEffect(() => {
    bot().botProfile().then((p) => { setSaved(p); setName(p.username); setAbout(p.description) }, (e) => toast(explain(e), 'error'))
  }, [toast])

  const dirty = !!saved && (name.trim() !== saved.username || about !== saved.description || !!avatar || banner !== undefined)
  const save = async (): Promise<void> => {
    setBusy(true)
    const ok = await run(bot().editBotProfile({
      ...(name.trim() !== saved!.username ? { username: name.trim() } : {}),
      ...(about !== saved!.description ? { description: about } : {}),
      ...(avatar ? { avatar } : {}),
      ...(banner !== undefined ? { banner } : {})
    }), t('Profile updated'))
    setBusy(false)
    if (ok) close()
  }

  return (
    <Modal title={t('Edit bot profile')} onClose={close} width={460} footer={<><button className="btn" onClick={close}>{t('Cancel')}</button><button className="btn primary" disabled={!dirty || !name.trim() || busy} onClick={save}>{busy ? <span className="spinner" /> : t('Save')}</button></>}>
      <div className="edit-banner" style={bannerStyle(shownBanner, user.bannerColor)}>
        <input ref={bannerInput} type="file" accept={IMAGES} hidden onChange={(e) => readImage(e.target, setBanner, toast)} />
        <button className="btn small" disabled={!saved} onClick={() => bannerInput.current?.click()}>{t('Change banner')}</button>
        {shownBanner && <button className="btn small" onClick={() => setBanner(saved?.banner ? null : undefined)}>{t('Remove')}</button>}
      </div>
      <div className="self-head over">
        <Avatar of={{ name: user.name, avatar: avatar || user.avatar }} size={84} />
        <input ref={input} type="file" accept={IMAGES} hidden onChange={(e) => readImage(e.target, setAvatar, toast)} />
        <button className="btn" onClick={() => input.current?.click()}>{t('Change picture')}</button>
      </div>
      <p className="muted">{t('Best banner size: 680 × 240 pixels.')}</p>
      <h3>{t('Name')}</h3>
      <input className="input" value={name} maxLength={32} disabled={!saved} onChange={(e) => setName(e.target.value)} aria-label={t('Name')} />
      <p className="muted">{t('Discord allows two name changes per hour.')}</p>
      <h3>{t('About the bot')}</h3>
      <textarea className="input" rows={4} value={about} maxLength={400} disabled={!saved} onChange={(e) => setAbout(e.target.value)} aria-label={t('About the bot')} />
    </Modal>
  )
}

const EMPTY: EmbedDraft = {
  color: '#e4e4e7', fields: [], timestamp: false,
  content: '', title: '', url: '', description: '',
  image: '', thumbnail: '',
  authorName: '', authorUrl: '',
  footerText: '',
  buttonLabel: '', buttonUrl: ''
}

type Field = EmbedDraft['fields'][number]

function FieldEdit({ f, onChange, onRemove }: { f: Field; onChange: (patch: Partial<Field>) => void; onRemove: () => void }) {
  return (
    <div className="embed-field-edit">
      <div className="field-row">
        <input className="input" placeholder={t('Name')} aria-label={t('Name')} maxLength={256} value={f.name} onChange={({ target }) => onChange({ name: target.value })} />
        <button className="icon-btn" aria-label={t('Remove')} onClick={onRemove}><Close size={16} /></button>
      </div>
      <textarea className="input" placeholder={t('Text')} aria-label={t('Text')} rows={2} maxLength={1024} value={f.value} onChange={({ target }) => onChange({ value: target.value })} />
    </div>
  )
}

export function EmbedBuilder() {
  const channel = useStore((s) => s.channel)
  const user = useStore((s) => s.user)!
  const show = useStore((s) => s.show)
  const run = useStore((s) => s.run)
  const [d, setD] = useState(() => loadDraft(EMPTY))
  const [busy, setBusy] = useState(false)
  useEffect(() => saveDraft(d), [d])
  const components = draftComponents(d)
  const size = components ? sizeOfTexts(components) : 0
  if (!channel) return null
  const set = (patch: Partial<EmbedDraft>): void => setD((x) => ({ ...x, ...patch }))
  /** Ties a box to one of the texts. */
  const text = (key: EmbedText) => ({ value: d[key], onChange: (e: { target: { value: string } }) => set({ [key]: e.target.value }) })
  const field = (key: EmbedText, label: string, max?: number) => <input className="input" maxLength={max} placeholder={t(label)} aria-label={t(label)} {...text(key)} />
  const setField = (i: number, patch: Partial<Field>): void => set({ fields: d.fields.with(i, { ...d.fields[i], ...patch }) })
  const send = async (): Promise<void> => {
    setBusy(true)
    const ok = await run(bot().send(channel.channelId, '', { components }), t('Container sent'))
    setBusy(false)
    if (!ok) return
    saveDraft(EMPTY)
    show(null)
  }

  return (
    <Modal title={t('Create a container')} width={960} onClose={() => show(null)} footer={<><button className="btn" onClick={() => setD(EMPTY)}>{t('Clear')}</button><button className="btn primary" disabled={busy || !components || size > TEXT_LIMIT} onClick={send}>{busy ? <span className="spinner" /> : t('Send to {where}', { where: (channel.isDM ? '@' : '#') + channel.name })}</button></>}>
      <div className="embed-builder">
        <div className="embed-form">
          <h3>{t('Text above the container')}</h3>
          <textarea className="input" rows={2} maxLength={2000} {...text('content')} aria-label={t('Text above the container')} />
          <h3>{t('Main')}</h3>
          {field('title', 'Title', 256)}
          <textarea className="input" rows={5} maxLength={TEXT_LIMIT} {...text('description')} placeholder={t('Description (markdown works)')} aria-label={t('Description (markdown works)')} />
          {field('url', 'Title link')}
          <div className="field-row fit">
            <input type="color" aria-label={t('Colour')} {...text('color')} />
            <label className="check"><input type="checkbox" checked={d.timestamp} onChange={(e) => set({ timestamp: e.target.checked })} /><span>{t('Show the date')}</span></label>
          </div>
          <h3>{t('Fields')} {d.fields.length}/25</h3>
          {d.fields.map((f, i) => <FieldEdit key={i} f={f} onChange={(patch) => setField(i, patch)} onRemove={() => set({ fields: d.fields.toSpliced(i, 1) })} />)}
          {d.fields.length < 25 && <button className="btn" onClick={() => set({ fields: [...d.fields, { name: '', value: '' }] })}><Plus size={16} /> {t('Add a field')}</button>}
          <h3>{t('Images')}</h3>
          {field('image', 'Large image (link)')}
          {field('thumbnail', 'Small image (link)')}
          <h3>{t('Author')}</h3>
          {field('authorName', 'Name', 256)}
          {field('authorUrl', 'Link')}
          <h3>{t('Footer')}</h3>
          {field('footerText', 'Text', 500)}
          <h3>{t('Link button')}</h3>
          {field('buttonLabel', 'Button text', 80)}
          {field('buttonUrl', 'Link')}
        </div>
        <div className="embed-preview">
          <h3>{t('Preview')} <small className={size > TEXT_LIMIT ? 'counter over' : 'counter'}>{size}/{TEXT_LIMIT}</small></h3>
          <div className="message-grid">
            <Avatar of={user} size={40} />
            <div className="message-body">
              <div className="message-head"><span className="author">{user.name}</span><span className="tag self">{t('You')}</span></div>
              {components ? <div className="components">{components.map((c, i) => <Component key={i} c={c} />)}</div> : <p className="empty-note">{t('Fill in a field to see the result.')}</p>}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

export function QuickSwitcher() {
  const { guilds, dms, show } = useStore(useShallow(({ guilds, dms, show }) => ({ guilds, dms, show })))
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const list = useRef<HTMLDivElement>(null)
  const close = (): void => show(null)
  useEscape(close)

  const results = useMemo(() => {
    const fold = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    const q = fold(query.trim())
    const all = [
      ...dms.map((d) => ({ id: d.channelId, name: d.name, where: t('Direct message'), guildId: null as string | null, type: null as ChannelKind | null })),
      ...guilds.flatMap((g) => g.categories.flatMap((c) => c.channels.filter((ch) => !ch.hidden).map((ch) => ({ id: ch.id, name: ch.name, where: g.name, guildId: g.id as string | null, type: ch.type as ChannelKind | null }))))
    ]
    if (!q) return all.slice(0, 12)
    const score = (x: (typeof all)[number]): number => {
      const n = fold(x.name)
      return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : fold(x.where).includes(q) ? 3 : 9
    }
    return all.map((x) => ({ x, s: score(x) })).filter((r) => r.s < 9).sort((a, b) => a.s - b.s).slice(0, 12).map((r) => r.x)
  }, [guilds, dms, query])

  useEffect(() => { list.current?.children[index]?.scrollIntoView({ block: 'nearest' }) }, [index])

  const go = (r?: (typeof results)[number]): void => {
    if (!r) return
    useStore.setState({ activeGuildId: r.guildId })
    if (r.guildId) useStore.getState().apply({ lastGuildId: r.guildId })
    void useStore.getState().openChannel(r.id)
    close()
  }

  return (
    <div className="modal-back top" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="modal switcher" role="dialog" aria-modal="true" aria-label={t('Find a channel')}>
        <input
          className="input"
          autoFocus
          value={query}
          placeholder={t('Channel, server or person')}
          aria-label={t('Channel, server or person')}
          onChange={(e) => { setQuery(e.target.value); setIndex(0) }}
          onKeyDown={(e) => {
            const move = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
            if (move) { e.preventDefault(); setIndex((i) => (i + move + results.length) % Math.max(1, results.length)) }
            if (e.key === 'Enter') go(results[index])
          }}
        />
        <div ref={list}>
          {results.map((r, i) => (
            <button key={r.id} className={'row' + (i === index ? ' active' : '')} onMouseMove={() => setIndex(i)} onClick={() => go(r)}>
              {r.type ? <ChannelIcon type={r.type} /> : '@'}<span className="ellipsis">{r.name}</span><small className="ellipsis">{r.where}</small>
            </button>
          ))}
          {!results.length && <p className="empty-note">{t('Nothing by that name.')}</p>}
        </div>
      </div>
    </div>
  )
}
