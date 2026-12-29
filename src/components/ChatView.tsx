import { dropped } from '../folder'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useEscape } from '../escape'
import waveBottom from '../assets/wave-bottom.webp'
import { useExt } from '../extensions'
import { plain } from '../format'
import { locale, t } from '../i18n'
import { bot, useStore } from '../store'
import type { MessageData } from '../types'
import Avatar from './Avatar'
import { Call, Close, Down, Gear, Hash, Menu, People, Pin, Search, Speaker, Thread } from './icons'
import { TabStrip } from './Library'
import Message from './Message'
import { statusLabel } from './Profile'
import MessageInput from './MessageInput'
import { SelectionBar } from './MessageTools'
import { VoicePanel, VoiceStrip } from './Voice'

const day = (ts: number): string => new Date(ts).toDateString()

function Pins() {
  const channel = useStore((s) => s.channel)!
  const run = useStore((s) => s.run)
  const show = useStore((s) => s.show)
  const jump = useStore((s) => s.jump)
  const toast = useStore((s) => s.toast)
  const [pins, setPins] = useState<MessageData[] | null>(null)
  const close = useCallback(() => show(null), [show])
  useEscape(close)
  useEffect(() => {
    bot().pins(channel.channelId).then(setPins, () => {
      toast(t('Could not load pinned messages.'), 'error')
      close()
    })
  }, [channel.channelId, close, toast])
  return (
    <>
      <div className="pop-back" onClick={close} />
      <div className="popover pins">
        <h3>{t('Pinned messages')}</h3>
        {!pins && <span className="spinner" />}
        {pins?.length === 0 && <p className="empty-note">{t('Nothing pinned here. Right-click a message, or press and hold it, to pin it.')}</p>}
        {pins?.map((m) => (
          <div key={m.id} className="pin">
            <button className="pin-main" onClick={() => { close(); jump(m.id) }}>
              <Avatar of={{ name: m.author, avatar: m.avatarUrl }} size={32} />
              <span><b>{m.author}</b><span className="clamp">{plain(m.content, m.mentions) || t('Attachment or embed')}</span></span>
            </button>
            {channel.canManageMessages && (
              <button
                className="icon-btn"
                aria-label={t('Unpin')}
                title={t('Unpin')}
                onClick={async () => {
                  if (await run(bot().pin(m.channelId, m.id, false), t('Message unpinned'))) setPins(pins.filter((p) => p.id !== m.id))
                }}
              ><Close size={16} /></button>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

function Messages({ query }: { query: string }) {
  const channel = useStore((s) => s.channel)!
  const messages = useStore((s) => s.messages)
  const loading = useStore((s) => s.loading)
  const hasMore = useStore((s) => s.hasMore)
  const loadingOlder = useStore((s) => s.loadingOlder)
  const compact = useStore((s) => s.settings.compactMessages)
  const typing = useStore((s) => s.typing)
  const lastSign = useStore((s) => s.seen[channel.channelId] ?? 0)
  const loadOlder = useStore((s) => s.loadOlder)
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const lastTop = useRef(0)
  const before = useRef({ first: '', height: 0 })
  const [away, setAway] = useState(false)

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? messages.filter((m) => (m.content + ' ' + m.author + ' ' + JSON.stringify(m.embeds)).toLowerCase().includes(q)) : messages
  }, [messages, query])

  // Discord never tells a bot that a message was read. Writing, typing or reacting proves it was.
  const seenAt = useMemo(
    () => channel.isDM ? messages.reduce((at, m) => (!m.isSelf || m.reactions.some((r) => r.count > (r.me ? 1 : 0)) ? Math.max(at, m.timestamp) : at), lastSign) : 0,
    [channel, messages, lastSign]
  )

  const toBottom = (): void => {
    const el = scroller.current
    if (el) el.scrollTop = el.scrollHeight
  }

  useLayoutEffect(() => {
    stick.current = true
    setAway(false)
  }, [channel])

  useLayoutEffect(() => {
    const el = scroller.current!
    const first = shown[0]?.id ?? ''
    const old = before.current
    if (stick.current) toBottom()
    else if (old.first && first !== old.first && shown.some((m) => m.id === old.first)) el.scrollTop += el.scrollHeight - old.height
    before.current = { first, height: el.scrollHeight }
  }, [shown])

  useEffect(() => {
    const ro = new ResizeObserver(() => {
      if (stick.current) toBottom()
      if (scroller.current) before.current.height = scroller.current.scrollHeight
    })
    ro.observe(content.current!)
    ro.observe(scroller.current!)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const el = scroller.current!
    if (hasMore && !loading && !query && el.scrollHeight <= el.clientHeight + 50) void loadOlder()
  }, [hasMore, loading, query, messages, loadOlder])

  const onScroll = (): void => {
    const el = scroller.current!
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight
    // Images loading below also create a gap: only an upward scroll lets go of the bottom.
    if (gap < 80) stick.current = true
    else if (el.scrollTop < lastTop.current) stick.current = false
    lastTop.current = el.scrollTop
    setAway(gap > 500 && !stick.current)
    if (el.scrollTop < 400 && !query) void loadOlder()
  }

  return (
    <div className="messages">
      <div className="message-scroll" ref={scroller} onScroll={onScroll} tabIndex={-1}>
        <div ref={content}>
          {loading ? (
            <div className="skeletons" aria-label={t('Loading')}>{[70, 45, 85, 60, 35, 75].map((w, i) => <div key={i}><i /><span><b /><b style={{ width: w + '%' }} /></span></div>)}</div>
          ) : (
            <>
              {loadingOlder && <div className="older"><span className="spinner" /></div>}
              {!hasMore && !query && (
                <div className="intro">
                  <h2>{channel.isDM ? channel.name : '#' + channel.name}</h2>
                  <p>{channel.isDM ? t('Start of your conversation.') : t('Start of the channel.')}</p>
                </div>
              )}
              {query && !shown.length && <p className="empty-note center">{t('No loaded message contains “{q}”.', { q: query })}</p>}
              {shown.map((m, i) => {
                const prev = shown[i - 1]
                const newDay = !prev || day(prev.timestamp) !== day(m.timestamp)
                const grouped =
                  !newDay && !query && prev.authorId === m.authorId && prev.author === m.author && !m.replyTo && !m.forwarded &&
                  [0, 19, 20].includes(prev.type) && m.timestamp - prev.timestamp < 420_000
                return (
                  <div key={m.id}>
                    {newDay && <div className="day"><span>{new Date(m.timestamp).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span></div>}
                    <Message m={m} grouped={grouped} compact={compact} tick={channel.isDM && m.isSelf && shown[i + 1]?.isSelf !== true ? (m.timestamp <= seenAt ? 'seen' : 'sent') : undefined} />
                  </div>
                )
              })}
            </>
          )}
        </div>
      </div>
      {away && <button className="to-bottom" onClick={() => { stick.current = true; toBottom() }}><Down size={16} /> {t('Latest messages')}</button>}
      {typing && <div className="typing"><i /><i /><i /> {t('{name} is typing…', { name: typing })}</div>}
    </div>
  )
}

export default function ChatView() {
  const channel = useStore((s) => s.channel)
  const guildName = useStore((s) => s.guilds.find((g) => g.id === s.activeGuildId)?.name)
  const showMembers = useStore((s) => s.settings.showMembers)
  const overlay = useStore((s) => s.overlay)
  const apply = useStore((s) => s.apply)
  const show = useStore((s) => s.show)
  const setDrawer = useStore((s) => s.setDrawer)
  const openChannel = useStore((s) => s.openChannel)
  const openChannelSettings = useStore((s) => s.openChannelSettings)
  const [query, setQuery] = useState('')
  const [dropping, setDropping] = useState(false)

  useEffect(() => setQuery(''), [channel])

  const waiting = useStore((s) => Object.entries(s.settings.countAll ? s.unread : s.pings).reduce((n, [id, x]) => (id === s.channel?.channelId ? n : n + x), 0))
  const status = useStore((s) => s.statuses[s.channel?.userId ?? ''])
  const face = useStore((s) => s.dms.find((d) => d.channelId === s.channel?.channelId)?.avatar)
  const selecting = useStore((s) => !!s.selected)
  const calling = useStore((s) => (s.callRoom && s.callRoom.dm === s.channel?.channelId && s.voice?.channelId === s.callRoom.channelId ? s.callRoom : null))
  const tabs = useExt('tabs')
  const burger = <button className="icon-btn phone-only burger" onClick={() => setDrawer('nav')} aria-label={t('Channels')}><Menu />{waiting > 0 && <span className="badge">{waiting > 99 ? '99+' : waiting}</span>}</button>

  if (!channel)
    return (
      <main className="chat">
        <header className="chat-head">{burger}</header>
        <VoiceStrip />
        <div className="blank">
          <img className="wave bottom" src={waveBottom} alt="" />
          <h2>{guildName ?? t('Pick a conversation')}</h2>
          <p>{t('Choose a channel on the left, or press Ctrl K to find one by name.')}</p>
          <button className="btn" onClick={() => show('switcher')}>{t('Find a channel')}</button>
        </div>
      </main>
    )

  return (
    <main
      className="chat"
      onDragOver={(e) => { if (channel.canSend && !channel.isForum && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDropping(true) } }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDropping(false)}
      onDrop={(e) => {
        if (!dropping) return
        e.preventDefault()
        setDropping(false)
        window.dispatchEvent(new CustomEvent('dropped-files', { detail: dropped(e.dataTransfer) }))
      }}
    >
      {tabs && <TabStrip />}
      <header className="chat-head">
        {burger}
        {channel.isDM && channel.userId ? (
          <button className="dm-head" onClick={() => useStore.getState().openProfile(channel.userId!)} title={t('Profile')}>
            <Avatar of={{ name: channel.name, avatar: face }} size={32} status={status?.status} />
            <span><h1 className="ellipsis">{channel.name}</h1>{status?.status && <small className="ellipsis">{statusLabel(status.status)}{status.activity && ' · ' + status.activity}</small>}</span>
          </button>
        ) : <h1 className="ellipsis">{channel.isVoice ? <Speaker size={20} /> : <Hash size={20} />}{channel.name}</h1>}
        {channel.topic && <span className="topic ellipsis" title={channel.topic}>{channel.topic}</span>}
        <span className="grow" />
        {channel.isDM && channel.userId && !calling && <button className="icon-btn" onClick={() => useStore.setState({ dialog: { kind: 'call', channelId: channel.channelId, userId: channel.userId!, name: channel.name } })} aria-label={t('Call')} title={t('Call')}><Call /></button>}
        {!channel.isForum && (
          <>
            <label className="search"><Search size={16} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search loaded messages')} aria-label={t('Search loaded messages')} /></label>
            <span className="anchor">
              <button className={'icon-btn' + (overlay === 'pins' ? ' on' : '')} onClick={() => show(overlay === 'pins' ? null : 'pins')} aria-label={t('Pinned messages')} title={t('Pinned messages')}><Pin /></button>
              {overlay === 'pins' && <Pins />}
            </span>
          </>
        )}
        {channel.canManageChannel && <button className="icon-btn wide-only" onClick={() => openChannelSettings(channel.channelId)} aria-label={t('Channel settings')} title={t('Channel settings')}><Gear /></button>}
        {!channel.isDM && (
          <>
            <button className={'icon-btn desk-only' + (showMembers ? ' on' : '')} onClick={() => apply({ showMembers: !showMembers })} aria-label={t('Members')} title={t('Members')}><People /></button>
            <button className="icon-btn phone-only" onClick={() => setDrawer('members')} aria-label={t('Members')}><People /></button>
          </>
        )}
      </header>
      {!calling && <VoiceStrip />}
      {calling && <VoicePanel guildId={calling.guildId} channelId={calling.channelId} waiting={channel.name} />}
      {channel.isVoice && channel.guildId && <VoicePanel guildId={channel.guildId} channelId={channel.channelId} />}
      {channel.isForum ? (
        <div className="forum">
          <h2>{t('Open posts')}</h2>
          {channel.canThread && <button className="btn primary" onClick={() => useStore.setState({ dialog: { kind: 'thread', channelId: channel.channelId } })}>{t('New post')}</button>}
          {!channel.threads.length && <p className="empty-note">{t('No open post in this forum.')}</p>}
          {channel.threads.map((th) => <button key={th.id} className="forum-post" onClick={() => openChannel(th.id)}><Thread /> {th.name}</button>)}
        </div>
      ) : (
        <>
          <Messages query={query} />
          {selecting ? <SelectionBar /> : <MessageInput key={channel.channelId} />}
        </>
      )}
      {dropping && <div className="dropzone">{t('Drop to attach to #{name}', { name: channel.name })}</div>}
    </main>
  )
}
