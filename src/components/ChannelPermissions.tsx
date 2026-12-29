import { useState } from 'react'
import { PERMISSION_GROUPS, type Flag } from '../discord/permissions'
import { t } from '../i18n'
import { bot, useStore } from '../store'
import type { ActionResult, ChannelDetail, PermValue } from '../types'
import { Trash } from './icons'

const STATES = [['deny', 'No'], ['neutral', 'Default'], ['allow', 'Yes']] as const

/** Who can do what in one channel or category, by role and by member. */
export default function ChannelPermissions({ c }: { c: ChannelDetail }) {
  const d = useStore((s) => s.serverDetail)!
  const run = useStore((s) => s.run)
  const [target, setTarget] = useState(d.id)
  const [list, setList] = useState(() => bot().channelPermissions(c.id))
  const [synced, setSynced] = useState(() => bot().isSynced(c.id))
  const can = d.caps.manageRoles
  const refresh = (): void => {
    setList(bot().channelPermissions(c.id))
    setSynced(bot().isSynced(c.id))
  }
  const apply = async (p: Promise<ActionResult>, ok?: string): Promise<boolean> => {
    const done = await run(p, ok)
    refresh()
    return done
  }

  const nameOf = (id: string): string => (id === d.id ? '@everyone' : d.roles.find((r) => r.id === id)?.name ?? d.members.find((m) => m.id === id)?.name ?? id)
  const listed = [d.id, ...list.map((o) => o.targetId).filter((id) => id !== d.id)]
  const current = list.find((o) => o.targetId === target)
  const type = current ? (current.member ? 1 : 0) : 0
  const everyone = list.find((o) => o.targetId === d.id)
  const hidden = !!everyone?.deny.includes('ViewChannel')
  const voice = c.type === 'voice' || c.type === 'stage'
  const fits = (scope: string): boolean => scope !== 'server' && (c.type === 'category' || scope === 'all' || (scope === 'voice') === voice)
  const stateOf = (flag: Flag): PermValue => (current?.allow.includes(flag) ? 'allow' : current?.deny.includes(flag) ? 'deny' : 'neutral')

  const setPrivate = async (on: boolean): Promise<void> => {
    // The bot keeps its own access first, or it would lock itself out.
    const me = bot().selfId()
    if (on && !(await run(bot().setChannelPermission(c.id, me, 'ViewChannel', 'allow', 1)))) return
    await apply(bot().setChannelPermission(c.id, d.id, 'ViewChannel', on ? 'deny' : 'neutral'), t('Channel updated'))
  }

  return (
    <>
      {!can && <p className="notice warn">{t('The bot is missing the Manage Roles permission.')}</p>}
      {c.parentId && !synced && (
        <div className="notice">{t('Its permissions differ from those of its category.')}<button className="btn small" disabled={!can} onClick={() => apply(bot().syncChannel(c.id), t('Permissions synced'))}>{t('Sync')}</button></div>
      )}
      <label className="toggle-row"><span><b>{t('Private')}</b><small>{t('Only the roles and members you allow below can see it.')}</small></span><input type="checkbox" role="switch" checked={hidden} disabled={!can} onChange={(e) => setPrivate(e.target.checked)} /></label>
      <h3>{t('Roles and members')}</h3>
      <div className="targets">
        {listed.map((id) => (
          <button key={id} className={'chip-btn' + (id === target ? ' on' : '')} onClick={() => setTarget(id)}>
            <i style={{ background: d.roles.find((r) => r.id === id)?.color ?? 'var(--text-faint)' }} />{nameOf(id)}
          </button>
        ))}
        <select className="input auto" value="" disabled={!can} aria-label={t('Add a role or member')} onChange={async (e) => {
          const [kind, id] = e.target.value.split(':')
          if (id && (await apply(bot().addOverwrite(c.id, id, kind === 'm' ? 1 : 0)))) setTarget(id)
        }}>
          <option value="">+ {t('Add a role or member')}</option>
          <optgroup label={t('Roles')}>{d.roles.filter((r) => !listed.includes(r.id)).map((r) => <option key={r.id} value={'r:' + r.id}>{r.name}</option>)}</optgroup>
          <optgroup label={t('Members')}>{d.members.filter((m) => !listed.includes(m.id)).slice(0, 200).map((m) => <option key={m.id} value={'m:' + m.id}>{m.name}</option>)}</optgroup>
        </select>
        {target !== d.id && current && <button className="icon-btn" disabled={!can} aria-label={t('Remove {name}', { name: nameOf(target) })} title={t('Remove {name}', { name: nameOf(target) })} onClick={async () => { if (await apply(bot().removeOverwrite(c.id, target))) setTarget(d.id) }}><Trash size={17} /></button>}
      </div>
      {PERMISSION_GROUPS.map((g) => {
        const flags = g.flags.filter(([, , scope]) => fits(scope))
        return flags.length > 0 && (
          <section key={g.title}>
            <h4>{t(g.title)}</h4>
            <ul className="facts">
              {flags.map(([flag, label]) => (
                <li key={flag}>
                  {t(label)}
                  <span className="tri" role="group" aria-label={t(label)}>
                    {STATES.map(([v, text]) => <button key={v} className={v + (stateOf(flag) === v ? ' on' : '')} aria-pressed={stateOf(flag) === v} disabled={!can} onClick={() => apply(bot().setChannelPermission(c.id, target, flag, v, type))}>{t(text)}</button>)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}
