import { useMemo, useState } from 'react'
import { FLAGS, type Flag } from '../discord/permissions'
import { locale, t } from '../i18n'
import { useStore } from '../store'
import { touchOnly } from '../touch'
import type { GuildInfo } from '../types'
import { Mark, Plus } from './icons'

// What the app can do: read, write, manage messages, channels and roles, moderate.
// Discord lists each permission on its page and lets the person untick any of them.
const NEEDED: Flag[] = [
  'CreateInvite', 'KickMembers', 'BanMembers', 'ManageChannels', 'ManageGuild', 'AddReactions', 'ViewAuditLog', 'ViewChannel', 'SendMessages', 'ManageMessages', 'PinMessages',
  'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'MentionEveryone', 'UseExternalEmojis', 'Connect', 'Speak', 'MuteMembers', 'DeafenMembers', 'MoveMembers', 'ChangeNickname',
  'ManageNicknames', 'ManageRoles', 'ManageWebhooks', 'ManageExpressions', 'CreateGuildExpressions', 'ManageThreads', 'CreatePublicThreads', 'CreatePrivateThreads',
  'SendMessagesInThreads', 'ModerateMembers', 'CreateEvents', 'ManageEvents', 'SendPolls'
]
const PERMISSIONS = String(NEEDED.reduce((bits, f) => bits | FLAGS[f], 0n))

export const inviteUrl = (appId: string): string =>
  `https://discord.com/oauth2/authorize?client_id=${appId}&scope=bot+applications.commands&permissions=${PERMISSIONS}`

export function orderGuilds(guilds: GuildInfo[], order: string[]): GuildInfo[] {
  const rank = new Map(order.map((id, i) => [id, i]))
  return [...guilds].sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6))
}

export default function ServerRail() {
  const guilds = useStore((s) => s.guilds)
  const active = useStore((s) => s.activeGuildId)
  const order = useStore((s) => s.settings.serverOrder)
  const unread = useStore((s) => s.unread)
  const counts = useStore((s) => (s.settings.countAll ? s.unread : s.pings))
  const dms = useStore((s) => s.dms)
  const user = useStore((s) => s.user)
  const select = useStore((s) => s.selectGuild)
  const apply = useStore((s) => s.apply)
  const [drag, setDrag] = useState('')
  const [tip, setTip] = useState<{ text: string; sub: string; y: number } | null>(null)
  const sorted = useMemo(() => orderGuilds(guilds, order), [guilds, order])
  const dmPings = dms.reduce((n, d) => n + (counts[d.channelId] ?? 0), 0)

  const drop = (target: string): void => {
    const ids = sorted.map((g) => g.id)
    const from = ids.indexOf(drag)
    const to = ids.indexOf(target)
    if (from < 0 || from === to) return
    ids.splice(to, 0, ids.splice(from, 1)[0])
    apply({ serverOrder: ids })
    setDrag('')
  }

  const hover = (text: string, sub = '') => ({
    onPointerEnter: (e: React.PointerEvent) => {
      // A tap also "enters": the tip would stay over the channels.
      if (e.pointerType !== 'mouse') return
      const r = e.currentTarget.getBoundingClientRect()
      setTip({ text, sub, y: r.top + r.height / 2 })
    },
    onPointerLeave: () => setTip(null)
  })

  return (
    <nav className="rail" aria-label={t('Servers')}>
      <button className={'rail-item home' + (active === null ? ' active' : '')} onClick={() => select(null)} aria-label={t('Direct messages')} {...hover(t('Direct messages'))}>
        <span className="rail-face"><Mark size={30} /></span>
        {dmPings > 0 && <span className="badge">{dmPings > 99 ? '99+' : dmPings}</span>}
      </button>
      <span className="rail-sep" />
      <div className="rail-scroll" onScroll={() => setTip(null)}>
        {sorted.map((g) => {
          const ids = g.categories.flatMap((c) => c.channels.map((ch) => ch.id))
          const n = ids.reduce((sum, id) => sum + (counts[id] ?? 0), 0)
          const fresh = ids.some((id) => unread[id])
          const members = t('{n} members', { n: g.memberCount.toLocaleString(locale()) })
          return (
            <button
              key={g.id}
              className={'rail-item' + (active === g.id ? ' active' : '') + (fresh ? ' fresh' : '')}
              onClick={() => select(g.id)}
              onContextMenu={(e) => {
                e.preventDefault()
                setTip(null)
                select(g.id)
                useStore.setState({ sideMenu: { x: e.clientX, y: e.clientY, kind: 'server', id: g.id, name: g.name } })
              }}
              aria-label={g.name}
              draggable={!touchOnly()}
              onDragStart={() => { setDrag(g.id); setTip(null) }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => drop(g.id)}
              {...hover(g.name, g.onlineCount === null ? members : `${members} · ${t('{n} online', { n: g.onlineCount.toLocaleString(locale()) })}`)}
            >
              <span className="rail-face">{g.icon ? <img src={g.icon} alt="" draggable={false} /> : g.short}</span>
              {n > 0 && <span className="badge">{n > 99 ? '99+' : n}</span>}
            </button>
          )
        })}
        {user && (
          <button className="rail-item add" onClick={() => useStore.setState({ dialog: { kind: 'newServer' } })} aria-label={t('Add a server')} {...hover(t('Add a server'))}>
            <span className="rail-face"><Plus /></span>
          </button>
        )}
      </div>
      {tip && <div className="rail-tip" style={{ top: tip.y }}>{tip.text}{tip.sub && <small>{tip.sub}</small>}</div>}
    </nav>
  )
}
