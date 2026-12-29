import { useExt } from '../extensions'
import { locale, t } from '../i18n'
import { useStore } from '../store'
import type { OnlineMember } from '../types'
import Avatar from './Avatar'
import { Computer, Globe, Phone } from './icons'
import { menuAt, tint } from './Overlays'

const DEVICES = [['mobile', Phone, 'Phone'], ['desktop', Computer, 'Computer'], ['web', Globe, 'Browser']] as const

function Line({ of }: { of: OnlineMember }) {
  const { id, name, bot, status, activity, roleColor, devices } = of
  const platforms = useExt('platforms')
  return (
    <button className="row member" onClick={() => void useStore.getState().openProfile(id)} onContextMenu={menuAt((at) => ({ sideMenu: { ...at, kind: 'member', id, name } }))}>
      <Avatar of={of} size={32} status={status} />
      <span className="member-text">
        <span className="member-name"><span className="ellipsis" style={tint(roleColor)}>{name}</span>{bot && <span className="tag">Bot</span>}</span>
        {activity && <small className="ellipsis">{activity}</small>}
      </span>
      {platforms && devices.length > 0 && <span className="devices">{DEVICES.map(([key, Icon, label]) => devices.includes(key) && <span key={key} title={t(label)}><Icon size={14} /></span>)}</span>}
    </button>
  )
}

export default function MemberList() {
  const members = useStore((s) => s.members)
  const { presences, members: partial } = useStore((s) => s.missing)
  const counter = useExt('counter')
  const guild = useStore((s) => s.guilds.find((g) => g.id === s.channel?.guildId))
  const titleOf = (m: OnlineMember): string => m.role ?? (presences ? t('Members') : t('Online'))
  // The list comes sorted by role, so the titles do too.
  const titles = [...new Set(members.map(titleOf))]
  return (
    <aside className="members">
      {counter && guild && <p className="member-counter"><b>{guild.memberCount.toLocaleString(locale())}</b> {t('members')}{guild.onlineCount !== null && <><i className="status-dot flat online" /><b>{guild.onlineCount.toLocaleString(locale())}</b> {t('online')}</>}</p>}
      {(presences || partial) && <p className="empty-note">{t('This list is partial: turn on the Presence and Server Members intents in the Developer Portal.')}</p>}
      {titles.map((title) => {
        const listed = members.filter((m) => titleOf(m) === title)
        return (
          <section key={title}>
            <h3>{title} <span>{listed.length}</span></h3>
            {listed.map((m) => <Line key={m.id} of={m} />)}
          </section>
        )
      })}
    </aside>
  )
}
