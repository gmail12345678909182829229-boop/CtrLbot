import { useEffect, useMemo, useRef, useState } from 'react'
import { useEscape } from '../escape'
import { PERMISSION_GROUPS } from '../discord/permissions'
import { locale, t } from '../i18n'
import { bot, useStore } from '../store'
import type { ActionResult, ChannelDetail, MemberDetail, RoleDetail } from '../types'
import Avatar from './Avatar'
import { ChannelIcon } from './ChannelSidebar'
import { IMAGES, readImage } from '../images'
import { Close } from './icons'
import { Modal, useTabInView } from './Overlays'
import ChannelPermissions from './ChannelPermissions'
import Modules from './Modules'
import { ChannelStyle, Events, Invites, ServerOptions, Webhooks } from './ServerMore'
import { AuditLog, AutoMod, Bans, Emojis, Templates } from './ServerTools'

const TABS = [['overview', 'Overview'], ['roles', 'Roles'], ['members', 'Members'], ['channels', 'Channels'], ['modules', 'Modules'], ['automod', 'Protection'], ['invites', 'Invites'], ['webhooks', 'Webhooks'], ['events', 'Events'], ['bans', 'Bans'], ['emojis', 'Emoji'], ['style', 'Channel style'], ['templates', 'Templates'], ['audit', 'Audit log']] as const

const SLOWMODES: [string, number][] = [['Off', 0], ['5 seconds', 5], ['10 seconds', 10], ['30 seconds', 30], ['1 minute', 60], ['5 minutes', 300], ['1 hour', 3600], ['6 hours', 21600]]

/** Minutes of each length offered. */
const TIMEOUTS = { '1 minute': 1, '5 minutes': 5, '10 minutes': 10, '1 hour': 60, '1 day': 24 * 60, '1 week': 7 * 24 * 60 }

/** Waits for a change to the server, says how it went, then reads the server again. */
export async function act(change: Promise<ActionResult>, success: string): Promise<boolean> {
  const { run, reloadServer } = useStore.getState()
  if (!(await run(change, success))) return false
  await reloadServer()
  return true
}

function Identity() {
  const d = useStore((s) => s.serverDetail)!
  const toast = useStore((s) => s.toast)
  const [name, setName] = useState(d.name)
  const [icon, setIcon] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const can = d.caps.manageGuild
  const valid = name.trim().length > 1 && (name.trim() !== d.name || !!icon)
  return (
    <>
      <div className="self-head">
        <Avatar of={{ name: d.name, avatar: icon || d.icon }} size={72} />
        <input ref={input} type="file" accept={IMAGES} hidden onChange={(e) => readImage(e.target, setIcon, toast)} />
        <button className="btn" disabled={!can} onClick={() => input.current?.click()}>{t('Change picture')}</button>
      </div>
      <h3>{t('Name')}</h3>
      <div className="field-row">
        <input className="input" value={name} maxLength={100} disabled={!can} onChange={(e) => setName(e.target.value)} aria-label={t('Name')} />
        <button className="btn primary" disabled={!can || !valid} onClick={() => act(bot().editGuild(d.id, { name: name.trim(), ...(icon ? { icon } : {}) }), t('Server updated'))}>{t('Save')}</button>
      </div>
      {!can && <p className="notice warn">{t('The bot is missing the Manage Server permission.')}</p>}
    </>
  )
}

function Overview() {
  const d = useStore((s) => s.serverDetail)!
  const caps: [string, boolean][] = [
    ['Manage channels', d.caps.manageChannels],
    ['Manage roles', d.caps.manageRoles],
    ['Kick members', d.caps.kick],
    ['Ban members', d.caps.ban],
    ['Time out members', d.caps.moderate]
  ]
  const facts: [string, number][] = [['Members', d.memberCount], ['Roles', d.roles.length - 1], ['Channels', d.channels.filter((c) => c.type !== 'category').length]]
  return (
    <>
      <h2>{t('Overview')}</h2>
      <Identity key={d.name + d.icon} />
      <ServerOptions />
      <ul className="facts">{facts.map(([k, v]) => <li key={k}>{t(k)}<b>{v.toLocaleString(locale())}</b></li>)}</ul>
      <h3>{t('What the bot can do here')}</h3>
      <ul className="facts">{caps.map(([k, v]) => <li key={k}>{t(k)}<span className={v ? 'yes' : 'no'}>{v ? t('Yes') : t('No')}</span></li>)}</ul>
    </>
  )
}

function RoleManage({ r, onDeleted }: { r: RoleDetail; onDeleted: () => void }) {
  const d = useStore((s) => s.serverDetail)!
  const ask = useStore((s) => s.ask)
  const everyone = r.id === d.id
  const [name, setName] = useState(r.name)
  const [color, setColor] = useState(r.color ?? '#99aab5')
  const can = d.caps.manageRoles && (d.caps.isOwner || r.position < d.caps.rank)
  const save = (changes: Parameters<ReturnType<typeof bot>['editRole']>[2]): void => void act(bot().editRole(d.id, r.id, changes), t('Role updated'))
  return (
    <>
      {!can && <p className="notice warn">{d.caps.manageRoles ? t('This role ranks above the bot, so it cannot change it.') : t('The bot is missing the Manage Roles permission.')}</p>}
      {!everyone && (
        <>
          <h3>{t('Name and colour')}</h3>
          <div className="field-row">
            <input type="color" value={color} disabled={!can} onChange={(e) => setColor(e.target.value)} aria-label={t('Colour')} />
            <input className="input" value={name} maxLength={100} disabled={!can} onChange={(e) => setName(e.target.value)} aria-label={t('Name')} />
            <button className="btn primary" disabled={!can || !name.trim() || (name.trim() === r.name && color === (r.color ?? '#99aab5'))} onClick={() => save({ name: name.trim(), color: parseInt(color.slice(1), 16) })}>{t('Save')}</button>
          </div>
          <div className="field-row wrap">
            <button className="btn small" disabled={!can || r.position + 1 >= d.caps.rank} onClick={() => act(bot().moveRole(d.id, r.id, 1), t('Role moved'))}>{t('Move up')}</button>
            <button className="btn small" disabled={!can || r.position <= 1} onClick={() => act(bot().moveRole(d.id, r.id, -1), t('Role moved'))}>{t('Move down')}</button>
          </div>
          <label className="toggle-row"><span><b>{t('Show separately')}</b><small>{t('Members with this role get their own group in the list.')}</small></span><input type="checkbox" role="switch" checked={r.hoist} disabled={!can} onChange={(e) => save({ hoist: e.target.checked })} /></label>
          <label className="toggle-row"><span><b>{t('Anyone can mention it')}</b><small>{t('Lets everyone ping this role.')}</small></span><input type="checkbox" role="switch" checked={r.mentionable} disabled={!can} onChange={(e) => save({ mentionable: e.target.checked })} /></label>
        </>
      )}
      <h3>{t('Permissions')}</h3>
      <p className="muted">{t('The bot can only give permissions it has itself.')}</p>
      {PERMISSION_GROUPS.map((g) => (
        <section key={g.title}>
          <h4>{t(g.title)}</h4>
          <div className="role-grid">
            {g.flags.map(([flag, label]) => {
              const on = r.permissions.includes(flag)
              return <label key={flag} className={'check' + (can ? '' : ' off')}><input type="checkbox" checked={on} disabled={!can} onChange={() => act(bot().setRolePermission(d.id, r.id, flag, !on), t('Role updated'))} />{t(label)}</label>
            })}
          </div>
        </section>
      ))}
      {!everyone && !r.managed && (
        <button className="btn danger" disabled={!can} onClick={async () => {
          if (!(await ask({ title: t('Delete {name}', { name: r.name }), body: t('Everyone who has this role will lose it. This cannot be undone.'), action: t('Delete') }))) return
          if (await act(bot().deleteRole(d.id, r.id), t('Role deleted'))) onDeleted()
        }}>{t('Delete role')}</button>
      )}
    </>
  )
}

function Roles() {
  const d = useStore((s) => s.serverDetail)!
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const current = d.roles.find((r) => r.id === selected)
  return (
    <div className="split">
      <div className="split-list">
        <h2>{t('Roles')}</h2>
        <form className="field-row" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && (await act(bot().createRole(d.id, name.trim()), t('Role created')))) setName('') }}>
          <input className="input" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder={t('New role')} aria-label={t('New role')} disabled={!d.caps.manageRoles} />
          <button className="btn" disabled={!d.caps.manageRoles || !name.trim()}>{t('Create')}</button>
        </form>
        <div className="split-scroll">
          {d.roles.map((r) => (
            <button key={r.id} className={'row' + (selected === r.id ? ' active' : '')} onClick={() => setSelected(r.id)}>
              <span className="role plain"><i style={{ background: r.color ?? 'var(--text-faint)' }} /><span className="ellipsis">{r.id === d.id ? '@everyone' : r.name}</span></span>
              {r.managed && <span className="tag">{t('Integration')}</span>}
              {r.id !== d.id && <small className="row-end">{r.memberCount}</small>}
            </button>
          ))}
        </div>
      </div>
      <div className="split-detail">{current ? <RoleManage key={current.id} r={current} onDeleted={() => setSelected('')} /> : <p className="empty-note">{t('Pick a role to change its colour and permissions.')}</p>}</div>
    </div>
  )
}

function MemberManage({ m, refresh }: { m: MemberDetail; refresh: (m: MemberDetail) => void }) {
  const d = useStore((s) => s.serverDetail)!
  const ask = useStore((s) => s.ask)
  const [minutes, setMinutes] = useState(10)
  const [busy, setBusy] = useState(false)
  const { caps } = d
  const reachable = m.id !== d.ownerId && (caps.isOwner || m.rank < caps.rank)

  const owned = new Set(m.roleIds)
  const give = async (id: string, on: boolean): Promise<void> => {
    setBusy(true)
    const changed = await act(bot().setMemberRole(d.id, m.id, id, on), on ? t('Role added') : t('Role removed'))
    if (changed) {
      if (on) owned.add(id)
      else owned.delete(id)
      refresh({ ...m, roleIds: [...owned] })
    }
    setBusy(false)
  }

  return (
    <>
      <div className="self-head">
        <Avatar of={m} size={52} />
        <span><b>{m.name}</b><small>@{m.username}{m.joinedAt ? ' · ' + t('Joined {date}', { date: new Date(m.joinedAt).toLocaleDateString(locale()) }) : ''}</small></span>
      </div>
      <h3>{t('Roles')}</h3>
      {!caps.manageRoles && <p className="notice warn">{t('The bot is missing the Manage Roles permission.')}</p>}
      <div className="role-grid">
        {d.roles.filter((r) => r.id !== d.id && !r.managed).map((r) => {
          const locked = busy || !caps.manageRoles || (!caps.isOwner && r.position >= caps.rank)
          return (
            <label key={r.id} className={'check' + (locked ? ' off' : '')}>
              <input type="checkbox" checked={owned.has(r.id)} disabled={locked} onChange={() => give(r.id, !owned.has(r.id))} />
              <span className="role"><i style={{ background: r.color ?? 'var(--text-faint)' }} />{r.name}</span>
            </label>
          )
        })}
      </div>
      <h3>{t('Moderation')}</h3>
      {!reachable && <p className="notice warn">{t("This member ranks above the bot, so it can't moderate them.")}</p>}
      <div className="field-row wrap">
        <select className="input auto" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label={t('Timeout length')}>{Object.entries(TIMEOUTS).map(([l, v]) => <option key={v} value={v}>{t(l)}</option>)}</select>
        <button className="btn" disabled={!caps.moderate || !reachable} onClick={() => act(bot().timeout(d.id, m.id, minutes), t('Member timed out'))}>{t('Time out')}</button>
        <button className="btn" disabled={!caps.moderate || !reachable} onClick={() => act(bot().timeout(d.id, m.id, 0), t('Timeout lifted'))}>{t('Lift timeout')}</button>
      </div>
      <div className="field-row wrap">
        <button className="btn danger" disabled={!caps.kick || !reachable} onClick={async () => { if (await ask({ title: t('Kick {name}', { name: m.name }), body: t('They will be able to come back with an invite.'), action: t('Kick') })) void act(bot().kick(d.id, m.id), t('Member kicked')) }}>{t('Kick')}</button>
        <button className="btn danger" disabled={!caps.ban || !reachable} onClick={async () => { if (await ask({ title: t('Ban {name}', { name: m.name }), body: t('They will be removed and unable to come back.'), action: t('Ban') })) void act(bot().ban(d.id, m.id), t('Member banned')) }}>{t('Ban')}</button>
      </div>
    </>
  )
}

function Members() {
  const d = useStore((s) => s.serverDetail)!
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<MemberDetail[]>([])
  const [selected, setSelected] = useState<MemberDetail | null>(null)

  useEffect(() => {
    setFound([])
    if (query.trim().length < 2) return
    let live = true
    const timer = setTimeout(() => bot().searchMembers(d.id, query.trim()).then((r) => live && setFound(r), () => {}), 300)
    return () => { live = false; clearTimeout(timer) }
  }, [query, d.id])

  const list = useMemo(() => {
    const wanted = query.trim().toLowerCase()
    // The names already here come first, then what Discord found.
    const rows = new Map(d.members.filter((m) => [m.name, m.username].some((n) => n.toLowerCase().includes(wanted))).map((m) => [m.id, m]))
    for (const m of found) if (!rows.has(m.id)) rows.set(m.id, m)
    return [...rows.values()].slice(0, 200)
  }, [d.members, found, query])
  const current = selected && (d.members.find((m) => m.id === selected.id) ?? selected)

  return (
    <div className="split">
      <div className="split-list">
        <h2>{t('Members')}</h2>
        <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search a member')} aria-label={t('Search a member')} />
        <div className="split-scroll">
          {list.map((m) => <button key={m.id} className={'row member' + (current?.id === m.id ? ' active' : '')} onClick={() => setSelected(m)}><Avatar of={m} size={28} /><span className="ellipsis">{m.name}</span>{m.bot && <span className="tag">Bot</span>}</button>)}
          {!list.length && <p className="empty-note">{t('Nobody by that name.')}</p>}
        </div>
      </div>
      <div className="split-detail">{current ? <MemberManage key={current.id} m={current} refresh={setSelected} /> : <p className="empty-note">{t('Pick a member to manage their roles or moderate them.')}</p>}</div>
    </div>
  )
}

function ChannelManage({ c, onDeleted }: { c: ChannelDetail; onDeleted: () => void }) {
  const d = useStore((s) => s.serverDetail)!
  const ask = useStore((s) => s.ask)
  const [tab, setTab] = useState<'overview' | 'permissions'>('overview')
  const [name, setName] = useState(c.name)
  const [topic, setTopic] = useState(c.topic)
  const can = d.caps.manageChannels
  const hasTopic = c.type === 'text' || c.type === 'announcement' || c.type === 'forum'
  const changed = name.trim() !== c.name || topic !== c.topic

  const voice = c.type === 'voice' || c.type === 'stage'
  const parents = d.channels.filter((x) => x.type === 'category')
  const isVoice = (x: ChannelDetail): boolean => x.type === 'voice' || x.type === 'stage'
  const siblings = d.channels.filter((x) => (c.type === 'category' ? x.type === 'category' : x.type !== 'category' && (x.parentId ?? null) === (c.parentId ?? null) && isVoice(x) === voice))
  const index = siblings.findIndex((x) => x.id === c.id)
  const move = (beforeId: string | null): void => void act(bot().moveChannel(d.id, c.id, c.parentId ?? null, beforeId), t('Channel moved'))
  const edit = (changes: Parameters<ReturnType<typeof bot>['editChannel']>[1]): void => void act(bot().editChannel(c.id, changes), t('Channel updated'))

  const tabs = (
    <div className="tabs" role="tablist">
      {([['overview', 'Overview'], ['permissions', 'Permissions']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{t(label)}</button>)}
    </div>
  )
  if (tab === 'permissions') return <>{tabs}<ChannelPermissions c={c} /></>

  return (
    <>
      {tabs}
      {!can && <p className="notice warn">{t('The bot is missing the Manage Channels permission.')}</p>}
      <h3>{t('Name')}</h3>
      <input className="input" value={name} maxLength={100} disabled={!can} onChange={(e) => setName(e.target.value)} aria-label={t('Name')} />
      {hasTopic && (
        <>
          <h3>{t('Topic')}</h3>
          <textarea className="input" rows={2} value={topic} maxLength={1024} disabled={!can} onChange={(e) => setTopic(e.target.value)} aria-label={t('Topic')} />
        </>
      )}
      <button className="btn primary" disabled={!can || !changed || !name.trim()} onClick={() => act(bot().editChannel(c.id, { name: name.trim(), ...(hasTopic ? { topic } : {}) }), t('Channel updated'))}>{t('Save')}</button>

      {(c.type === 'text' || c.type === 'forum') && (
        <>
          <h3>{t('Slow mode')}</h3>
          <select className="input" value={c.slowmode ?? 0} disabled={!can} onChange={(e) => act(bot().editChannel(c.id, { rate_limit_per_user: Number(e.target.value) }), t('Channel updated'))} aria-label={t('Slow mode')}>
            {!SLOWMODES.some(([, v]) => v === (c.slowmode ?? 0)) && <option value={c.slowmode}>{c.slowmode} s</option>}
            {SLOWMODES.map(([l, v]) => <option key={v} value={v}>{t(l)}</option>)}
          </select>
          <p className="muted">{t('How long each person waits between two messages.')}</p>
        </>
      )}
      <h3>{t('Order')}</h3>
      <div className="field-row">
        <button className="btn" disabled={!can || index <= 0} onClick={() => move(siblings[index - 1].id)}>↑ {t('Move up')}</button>
        <button className="btn" disabled={!can || index < 0 || index === siblings.length - 1} onClick={() => move(siblings[index + (c.type === 'category' ? 1 : 2)]?.id ?? null)}>↓ {t('Move down')}</button>
      </div>
      {voice && (
        <>
          <h3>{t('User limit')}</h3>
          <select className="input" value={c.userLimit ?? 0} disabled={!can} onChange={(e) => edit({ user_limit: Number(e.target.value) })} aria-label={t('User limit')}>
            {[...new Set([0, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 50, 99, c.userLimit ?? 0])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n || t('No limit')}</option>)}
          </select>
          <h3>{t('Sound quality')}</h3>
          <select className="input" value={c.bitrate ?? 64000} disabled={!can} onChange={(e) => edit({ bitrate: Number(e.target.value) })} aria-label={t('Sound quality')}>
            {[...new Set([8000, 32000, 64000, 96000, ...(d.boostLevel > 0 ? [128000] : []), ...(d.boostLevel > 1 ? [256000] : []), ...(d.boostLevel > 2 ? [384000] : []), c.bitrate ?? 64000])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n / 1000} kbps</option>)}
          </select>
        </>
      )}
      {c.type !== 'category' && (
        <>
          <h3>{t('Category')}</h3>
          <select className="input" value={c.parentId ?? ''} disabled={!can} onChange={(e) => edit({ parent_id: e.target.value || null })} aria-label={t('Category')}>
            <option value="">{t('None')}</option>
            {parents.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </>
      )}
      {c.type !== 'category' && <label className="check"><input type="checkbox" checked={!!c.nsfw} disabled={!can} onChange={(e) => act(bot().editChannel(c.id, { nsfw: e.target.checked }), t('Channel updated'))} />{t('Adults only')}</label>}

      <h3>{t('Delete')}</h3>
      <button
        className="btn danger"
        disabled={!can}
        onClick={async () => {
          if (!(await ask({ title: t('Delete {name}', { name: c.name }), body: t('The channel and all its messages will be lost. This cannot be undone.'), action: t('Delete') }))) return
          if (await act(bot().deleteChannel(c.id), t('Channel deleted'))) onDeleted()
        }}
      >{t('Delete channel')}</button>
    </>
  )
}

function Channels() {
  const d = useStore((s) => s.serverDetail)!
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'text' | 'voice' | 'category'>('text')
  const current = d.channels.find((c) => c.id === selected)
  return (
    <div className="split">
      <div className="split-list">
        <h2>{t('Channels')}</h2>
        <form className="new-channel" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && (await act(bot().createChannel(d.id, name, kind), t('Channel created')))) setName('') }}>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('New channel')} aria-label={t('New channel')} disabled={!d.caps.manageChannels} />
          <select className="input" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label={t('Type')} disabled={!d.caps.manageChannels}>
            <option value="text">{t('Text')}</option><option value="voice">{t('Voice')}</option><option value="category">{t('Category')}</option>
          </select>
          <button className="btn" disabled={!d.caps.manageChannels || !name.trim()}>{t('Create')}</button>
        </form>
        <div className="split-scroll">{d.channels.map((c) => <button key={c.id} className={'row channel' + (selected === c.id ? ' active' : '')} onClick={() => setSelected(c.id)}><ChannelIcon type={c.type} /><span className="ellipsis">{c.name}</span></button>)}</div>
      </div>
      <div className="split-detail">{current ? <ChannelManage key={current.id} c={current} onDeleted={() => setSelected('')} /> : <p className="empty-note">{t('Pick a channel to rename it, set its permissions or delete it.')}</p>}</div>
    </div>
  )
}

let startTab: (typeof TABS)[number][0] = 'overview'

/** Opens the server settings on a given tab. */
export const openServerTab = (tab: typeof startTab): void => {
  startTab = tab
  void useStore.getState().openServer()
}

export default function ServerSettings() {
  const d = useStore((s) => s.serverDetail)
  const show = useStore((s) => s.show)
  const [tab, setTab] = useState<(typeof TABS)[number][0]>(startTab)
  const nav = useTabInView(tab)
  useEffect(() => { startTab = 'overview' }, [])
  useEscape(() => show(null))
  return (
    <div className="page">
      <nav className="page-nav" ref={nav}>
        <h1 className="ellipsis">{d?.name ?? t('Server')}</h1>
        {TABS.map(([id, label]) => <button key={id} className={'row' + (tab === id ? ' active' : '')} onClick={() => setTab(id)}>{t(label)}</button>)}
      </nav>
      <div className="page-body">
        <button className="icon-btn page-close" onClick={() => show(null)} aria-label={t('Close')}><Close /></button>
        <div className={'page-inner' + (tab === 'members' || tab === 'channels' || tab === 'roles' ? ' wide' : '')}>
          {!d ? <span className="spinner" /> : tab === 'overview' ? <Overview /> : tab === 'roles' ? <Roles /> : tab === 'members' ? <Members /> : tab === 'channels' ? <Channels /> : tab === 'bans' ? <Bans /> : tab === 'automod' ? <AutoMod /> : tab === 'emojis' ? <Emojis /> : tab === 'audit' ? <AuditLog /> : tab === 'modules' ? <Modules /> : tab === 'invites' ? <Invites /> : tab === 'webhooks' ? <Webhooks /> : tab === 'events' ? <Events /> : tab === 'style' ? <ChannelStyle /> : <Templates />}
        </div>
      </div>
    </div>
  )
}

export function ChannelSettingsModal() {
  const id = useStore((s) => s.channelSettingsId)
  const d = useStore((s) => s.serverDetail)
  if (!id) return null
  const c = d?.channels.find((x) => x.id === id)
  const close = (): void => useStore.setState({ channelSettingsId: null, serverDetail: null })
  return <Modal title={c ? c.name : t('Channel settings')} onClose={close}>{c ? <ChannelManage c={c} onDeleted={close} /> : <span className="spinner" />}</Modal>
}
