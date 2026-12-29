import { useEffect, useState, type DragEvent } from 'react'
import { useExt } from '../extensions'
import { t } from '../i18n'

import { isMuted } from '../rules'
import { bot, useStore } from '../store'
import { touchOnly } from '../touch'
import type { ChannelInfo, FoundPerson } from '../types'
import Avatar from './Avatar'
import { Bell, Chevron, Forum, Gear, Hash, Lock, Megaphone, People, Pin, Plus, Search, Speaker, Thread } from './icons'
import NotifyPrompt from './NotifyPrompt'
import { menuAt } from './Overlays'
import { statusLabel } from './Profile'
import SelfProfile from './SelfProfile'
import { inviteUrl } from './ServerRail'
import { VoiceBar, VoiceMember } from './Voice'

const ICONS = { text: Hash, voice: Speaker, stage: Speaker, announcement: Megaphone, forum: Forum, category: Chevron }

export function ChannelIcon({ type, size = 18 }: { type: keyof typeof ICONS; size?: number }) {
  const Icon = ICONS[type]
  return <Icon size={size} />
}

let dragged = ''
let category = false

const accepts = (parentId: string | null, beforeId: string | null): boolean =>
  !!dragged && (category ? !beforeId && dragged !== parentId : dragged !== beforeId)

/** Channels can be dragged onto another one or onto a category, and categories onto each other. */
const dropTarget = (guildId: string, parentId: string | null, beforeId: string | null) => ({
  onDragOver: (e: DragEvent) => {
    if (!accepts(parentId, beforeId)) return
    e.preventDefault()
    e.currentTarget.classList.add('drop')
  },
  onDragLeave: (e: DragEvent) => e.currentTarget.classList.remove('drop'),
  onDrop: (e: DragEvent) => {
    e.currentTarget.classList.remove('drop')
    if (!accepts(parentId, beforeId)) return
    e.preventDefault()
    void useStore.getState().run(bot().moveChannel(guildId, dragged, parentId, category ? parentId : beforeId))
    dragged = ''
  }
})

function ChannelRow({ ch, guildId, parentId }: { ch: ChannelInfo; guildId: string; parentId: string | null }) {
  const activeId = useStore((s) => s.channel?.channelId)
  const muted = useStore((s) => isMuted(s.settings, ch.id))
  const unread = useStore((s) => s.unread[ch.id] ?? 0)
  const count = useStore((s) => (s.settings.countAll ? s.unread : s.pings)[ch.id] ?? 0)
  const open = useStore((s) => s.openChannel)
  const typing = useStore((s) => !!s.settings.extensions.typing && !!s.typers[ch.id])
  const threadsShown = ch.type !== 'forum' || activeId === ch.id || ch.threads.some((x) => x.id === activeId)

  if (ch.hidden)
    return (
      <button className="row channel muted-row" onClick={() => useStore.setState({ dialog: { kind: 'hidden', guildId, id: ch.id } })} title={t('Hidden channel')}>
        <ChannelIcon type={ch.type} />
        <span className="ellipsis">{ch.name}</span>
        <Lock size={13} />
      </button>
    )

  return (
    <>
      <button
        className={'row channel' + (activeId === ch.id ? ' active' : '') + (unread && !muted ? ' fresh' : '') + (muted ? ' muted-row' : '')}
        onClick={() => open(ch.id)}
        onContextMenu={menuAt((at) => ({ channelMenu: { ...at, id: ch.id, name: ch.name } }))}
        title={ch.topic ?? undefined}
        draggable={!touchOnly() && bot()?.can(guildId, 'ManageChannels')}
        onDragStart={(e) => { dragged = ch.id; category = false; e.dataTransfer.effectAllowed = 'move' }}
        onDragEnd={() => { dragged = '' }}
        {...dropTarget(guildId, parentId, ch.id)}
      >
        <ChannelIcon type={ch.type} />
        <span className="ellipsis">{ch.name}</span>
        {typing && <span className="typing-dots" role="img" aria-label={t('Someone is typing')}><i /><i /><i /></span>}
        {count > 0 && <span className="badge inline">{count > 99 ? '99+' : count}</span>}
      </button>
      {threadsShown && ch.threads.slice(0, 15).map((th) => (
        <button key={th.id} className={'row thread' + (activeId === th.id ? ' active' : '')} onClick={() => open(th.id)}>
          <Thread size={14} />
          <span className="ellipsis">{th.name}</span>
        </button>
      ))}
      {ch.voiceMembers.map((p) => <VoiceMember key={p.id} p={p} />)}
    </>
  )
}

function DMList() {
  const list = useStore((s) => s.dms)
  const pinned = useStore((s) => s.settings.pinnedDMs)
  const showTyping = useExt('typing')
  const typers = useStore((s) => s.typers)
  const dms = [...list.filter((d) => pinned.includes(d.channelId)), ...list.filter((d) => !pinned.includes(d.channelId))]
  const activeId = useStore((s) => s.channel?.channelId)
  const counts = useStore((s) => (s.settings.countAll ? s.unread : s.pings))
  const statuses = useStore((s) => s.statuses)

  const news = useStore((s) => Object.values(s.groups).reduce((n, g) => n + g.news, 0))
  const { openChannel: open, openDM } = useStore.getState()
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState<FoundPerson[] | null>(null)
  const who = query.trim()
  const isId = /^\d{17,20}$/.test(who)

  useEffect(() => {
    setPeople(null)
    if (isId || who.replace(/^@/, '').length < 2) return
    let live = true
    const timer = setTimeout(() => void bot().findPeople(who).then((list) => live && setPeople(list)), 300)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [who, isId])

  const start = (id: string): void => {
    setQuery('')
    void openDM(id)
  }
  return (
    <>
      <form className="dm-new" onSubmit={(e) => { e.preventDefault(); if (isId) start(who); else if (people?.length) start(people[0].id) }}>
        <input className="input small" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Username or ID')} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-label={t('Username or ID')} />
        <button className="btn small" disabled={!isId && !people?.length}>{t('Open')}</button>
      </form>
      {people && (
        <div className="found">
          {people.map((p) => (
            <button key={p.id} type="button" className="row dm" onClick={() => start(p.id)}>
              <Avatar of={p} size={32} />
              <span className="member-text"><span className="ellipsis">{p.name}</span><small className="ellipsis">@{p.username}</small></span>
            </button>
          ))}
          {!people.length && <p className="empty-note">{t('Nobody by that name in the bot’s servers. Discord only lets a bot find people who share a server with it.')}</p>}
        </div>
      )}
      <button className="row dm" onClick={() => useStore.setState({ dialog: { kind: 'groups' } })}>
        <span className="group-icon"><People size={18} /></span>
        <span className="member-text"><span className="dm-name">{t('Groups')}</span><small className="ellipsis">{t('Talk in a private group')}</small></span>
        {news > 0 && <span className="badge inline">{news}</span>}
      </button>

      {!dms.length && (
        <p className="empty-note">{t('Discord does not give bots their message history list. Conversations show up here when someone writes to the bot, or when you open one.')}</p>
      )}
      {dms.map((d) => (
        <button key={d.channelId} className={'row dm' + (activeId === d.channelId ? ' active' : '')} onClick={() => open(d.channelId)} onContextMenu={menuAt((at) => ({ sideMenu: { ...at, kind: 'dm', id: d.userId, name: d.name, channelId: d.channelId } }))}>
          <Avatar of={d} size={32} status={statuses[d.userId]?.status} />
          <span className="member-text">
            <span className="dm-name"><span className="ellipsis">{d.name}</span>{pinned.includes(d.channelId) && <Pin size={12} />}</span>
            {statuses[d.userId]?.status && <small className="ellipsis">{statuses[d.userId].activity || statusLabel(statuses[d.userId].status)}</small>}
          </span>
          {showTyping && typers[d.channelId] && <span className="typing-dots" role="img" aria-label={t('Someone is typing')}><i /><i /><i /></span>}
          {counts[d.channelId] > 0 && <span className="badge inline">{counts[d.channelId]}</span>}
        </button>
      ))}
    </>
  )
}

function UserPanel() {
  const user = useStore((s) => s.user)
  const latency = useStore((s) => s.latency)
  const connection = useStore((s) => s.connection)
  const status = useStore((s) => s.settings.presenceStatus)
  const overlay = useStore((s) => s.overlay)
  const show = useStore((s) => s.show)
  const update = useStore((s) => !!s.update)
  const fresh = useStore((s) => s.inbox.filter((n) => !n.read).length)
  const online = connection === 'online'
  return (
    <footer className="user-panel">
      {overlay === 'selfProfile' && <SelfProfile />}
      <button className="user-main" onClick={() => show(overlay === 'selfProfile' ? null : 'selfProfile')}>
        <Avatar of={user ?? { name: '' }} size={34} status={online ? status : 'invisible'} />
        <span className="user-text">
          <b className="ellipsis">{user?.name}</b>
          <small className={online ? '' : 'warn-text'} title={online && latency !== null ? t('Time to reach Discord in the United States and come back. Calls use a server near you.') : undefined}>
            {online ? (latency === null ? t('Connected') : t('Connected, {n} ms', { n: latency })) : t('Reconnecting…')}
          </small>
        </span>
      </button>
      <button className="icon-btn" onClick={() => show('inbox')} aria-label={t('Notifications')} title={t('Notifications')}><Bell />{fresh > 0 && <span className="badge">{fresh > 99 ? '99+' : fresh}</span>}</button>
      <button className="icon-btn" onClick={() => show('settings')} aria-label={t('Settings')} title={t('Settings')}><Gear />{update && <span className="dot" />}</button>
    </footer>
  )
}

export default function ChannelSidebar() {
  const guildId = useStore((s) => s.activeGuildId)
  const guild = useStore((s) => s.guilds.find((g) => g.id === s.activeGuildId))
  const collapsed = useStore((s) => s.collapsed)
  const user = useStore((s) => s.user)
  const show = useStore((s) => s.show)
  const openServer = useStore((s) => s.openServer)

  return (
    <aside className="sidebar">
      <header className="sidebar-head">
        {guild ? (
          <button
            className="server-name"
            aria-haspopup="menu"
            title={t('Server menu')}
            onClick={(e) => {
              const { left, bottom } = e.currentTarget.getBoundingClientRect()
              useStore.setState({ sideMenu: { x: left, y: bottom + 4, kind: 'server', id: guild.id, name: guild.name } })
            }}
          >
            <h2 className="ellipsis">{guild.name}</h2><Chevron size={16} />
          </button>
        ) : <h2 className="ellipsis">{guildId === null && t('Direct messages')}</h2>}
        {guild && <button className="icon-btn" onClick={openServer} aria-label={t('Server settings')} title={t('Server settings')}><Gear /></button>}
      </header>
      <button className="quick-find" onClick={() => show('switcher')}>
        <Search size={16} /> {t('Go to…')} <kbd>Ctrl K</kbd>
      </button>
      <div
        className="sidebar-scroll"
        onContextMenu={(e) => {
          if (e.defaultPrevented || !guild) return
          e.preventDefault()
          useStore.setState({ sideMenu: { x: e.clientX, y: e.clientY, kind: 'server', id: guild.id, name: guild.name } })
        }}
      >
        {guildId === null ? (
          <>
            <DMList />
            {user?.guildCount === 0 && (
              <div className="empty-note">
                <p>{t('This bot is not in any server yet.')}</p>
                <a className="btn small" href={inviteUrl(user.appId)} target="_blank" rel="noreferrer noopener">{t('Add the bot to a server')}</a>
              </div>
            )}
          </>
        ) : (
          guild?.categories.map((cat) => {
            const key = cat.id ?? guildId
            const id = cat.id
            return (
              <section key={key}>
                {id && cat.name && (
                  <div
                    className="cat-row"
                    draggable={!touchOnly() && bot()?.can(guildId, 'ManageChannels')}
                    onDragStart={(e) => { dragged = id; category = true; e.dataTransfer.effectAllowed = 'move' }}
                    onDragEnd={() => { dragged = '' }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      useStore.setState({ sideMenu: { x: e.clientX, y: e.clientY, kind: 'category', id, name: cat.name! } })
                    }}
                    {...dropTarget(guildId, id, null)}
                  >
                    <button
                      className={'cat-head' + (collapsed[key] ? ' closed' : '')}
                      aria-expanded={!collapsed[key]}
                      onClick={() => useStore.getState().toggleCategory(key)}
                    >
                      <Chevron size={14} /> <span className="ellipsis">{cat.name}</span>
                    </button>
                    {bot()?.can(guildId, 'ManageChannels') && (
                      <button className="cat-add" onClick={() => useStore.setState({ dialog: { kind: 'create', guildId, parentId: id } })} aria-label={t('Create a channel')} title={t('Create a channel')}><Plus size={16} /></button>
                    )}
                  </div>
                )}
                {!collapsed[key] && cat.channels.map((ch) => <ChannelRow key={ch.id} ch={ch} guildId={guildId} parentId={id} />)}
              </section>
            )
          })
        )}
      </div>
      <NotifyPrompt />
      <VoiceBar />
      <UserPanel />
    </aside>
  )
}
