import { useEffect, useState, type FormEvent } from 'react'
import { callPerson } from '../calls'
import { explain } from '../discord/bot'
import { GroupsDialog } from './Groups'
import NewServer from './NewServer'
import { t } from '../i18n'
import { isMuted } from '../rules'
import { bot, useStore } from '../store'
import type { ActionResult, Dialog, NewChannelKind, SideMenu } from '../types'
import Avatar from './Avatar'
import { ChannelIcon } from './ChannelSidebar'
import { Close, Plus } from './icons'
import { exportChannel } from './Library'
import { copyText } from './Message'
import { Menu, Modal } from './Overlays'
import { openServerTab } from './ServerSettings'

type Of<K extends Dialog['kind']> = Extract<Dialog, { kind: K }>
type Then = (fn: () => void) => () => void

const openDialog = (dialog: Dialog | null): void => useStore.setState({ dialog })
const close = (): void => openDialog(null)

const confirmThen = async (title: string, body: string, action: string, run: () => Promise<ActionResult>, ok: string): Promise<void> => {
  const s = useStore.getState()
  if (await s.ask({ title, body, action })) await s.run(run(), ok)
}

const deleteChannel = (id: string, name: string, category = false): void => void confirmThen(
  t('Delete {name}', { name }),
  category ? t('Its channels stay, but without a category.') : t('The channel and all its messages will be lost. This cannot be undone.'),
  t('Delete'),
  () => bot().deleteChannel(id),
  category ? t('Category deleted') : t('Channel deleted')
)

/** The first channel someone can be invited to. */
const inviteChannel = (guildId: string): string | undefined =>
  useStore.getState().guilds.find((g) => g.id === guildId)?.categories.flatMap((c) => c.channels).find((c) => !c.hidden)?.id

/** Management entries of the menu shown on a channel. */
export function ChannelManageItems({ id, name, then }: { id: string; name: string; then: Then }) {
  const guild = useStore((s) => s.guilds.find((g) => g.categories.some((c) => c.channels.some((x) => x.id === id))))
  if (!guild) return null
  const parentId = guild.categories.find((c) => c.channels.some((x) => x.id === id))!.id
  const manage = bot().can(guild.id, 'ManageChannels')
  return (
    <>
      <button className="menu-item" disabled={!bot().can(guild.id, 'CreateInvite')} onClick={then(() => openDialog({ kind: 'invite', channelId: id }))}>{t('Invite people')}</button>
      <button className="menu-item" disabled={!manage} onClick={then(() => openDialog({ kind: 'create', guildId: guild.id, parentId }))}>{t('Create a channel')}</button>
      <button className="menu-item" onClick={then(() => void useStore.getState().openChannelSettings(id))}>{t('Channel settings')}</button>
      <hr />
      <button className="menu-item danger" disabled={!bot().can(guild.id, 'ManageMessages')} onClick={then(() => openDialog({ kind: 'purge', channelId: id, name }))}>{t('Clean up messages')}</button>
      <button className="menu-item danger" disabled={!manage} onClick={then(() => deleteChannel(id, name))}>{t('Delete channel')}</button>
    </>
  )
}

function CategoryItems({ m, then, guildId }: { m: SideMenu; then: Then; guildId: string }) {
  const manage = bot().can(guildId, 'ManageChannels')
  return (
    <>
      <button className="menu-item" disabled={!manage} onClick={then(() => openDialog({ kind: 'create', guildId, parentId: m.id }))}>{t('Create a channel')}</button>
      <button className="menu-item" disabled={!manage} onClick={then(() => openDialog({ kind: 'create', guildId, parentId: null, category: true }))}>{t('Create a category')}</button>
      <hr />
      <button className="menu-item" onClick={then(() => void useStore.getState().openChannelSettings(m.id))}>{t('Rename and permissions')}</button>
      <button className="menu-item" onClick={then(() => copyText(m.id, t('ID copied')))}>{t('Copy category ID')}</button>
      <hr />
      <button className="menu-item danger" disabled={!manage} onClick={then(() => deleteChannel(m.id, m.name, true))}>{t('Delete category')}</button>
    </>
  )
}

function ServerItems({ m, then }: { m: SideMenu; then: Then }) {
  const manage = bot().can(m.id, 'ManageChannels')
  const target = inviteChannel(m.id)
  const guild = useStore((s) => s.guilds.find((g) => g.id === m.id))
  const waiting = useStore((s) => guild?.categories.flatMap((c) => c.channels).some((c) => s.unread[c.id]))
  return (
    <>
      {guild && (
        <div className="menu-server">
          <Avatar of={{ name: guild.name, avatar: guild.icon ?? '' }} size={40} />
          <span><b className="ellipsis">{guild.name}</b><small>{t('{n} members', { n: guild.memberCount })}{guild.onlineCount !== null && ' · ' + t('{n} online', { n: guild.onlineCount })}</small></span>
        </div>
      )}
      <button className="menu-item accent" disabled={!target || !bot().can(m.id, 'CreateInvite')} onClick={then(() => openDialog({ kind: 'invite', channelId: target! }))}>{t('Invite people')}</button>
      <hr />
      <button className="menu-item" disabled={!manage} onClick={then(() => openDialog({ kind: 'create', guildId: m.id, parentId: null }))}>{t('Create a channel')}</button>
      <button className="menu-item" disabled={!manage} onClick={then(() => openDialog({ kind: 'create', guildId: m.id, parentId: null, category: true }))}>{t('Create a category')}</button>
      <button className="menu-item" onClick={then(() => openServerTab('templates'))}>{t('Use a template')}</button>
      <button className="menu-item" onClick={then(() => openServerTab('events'))}>{t('Events')}</button>
      <button className="menu-item" onClick={then(() => openServerTab('invites'))}>{t('Active invites')}</button>
      <hr />
      <button className="menu-item" disabled={!waiting} onClick={then(() => guild?.categories.flatMap((c) => c.channels).forEach((c) => useStore.getState().markRead(c.id)))}>{t('Mark everything as read')}</button>
      <button className="menu-item" onClick={then(() => openDialog({ kind: 'notify', id: m.id, name: m.name, what: 'server' }))}>{t('Notifications')}</button>
      <button className="menu-item" onClick={then(() => openServerTab('overview'))}>{t('Server settings')}</button>
      <button className="menu-item" onClick={then(() => openServerTab('modules'))}>{t('Modules and commands')}</button>
      <button className="menu-item" onClick={then(() => openServerTab('automod'))}>{t('Protection')}</button>
      <button className="menu-item" onClick={then(() => copyText(m.id, t('ID copied')))}>{t('Copy server ID')}</button>
      <hr />
      <button className="menu-item danger" onClick={then(() => void confirmThen(t('Leave {name}', { name: m.name }), t('The bot will need a new invite to come back.'), t('Leave'), () => bot().leaveGuild(m.id), t('The bot left the server')))}>{t('Leave server')}</button>
    </>
  )
}

function MemberItems({ m, then, guildId }: { m: SideMenu; then: Then; guildId: string }) {
  const s = useStore.getState()
  const self = m.id === s.user?.id
  const can = (flag: 'KickMembers' | 'BanMembers' | 'ModerateMembers' | 'ManageNicknames'): boolean => bot().can(guildId, flag)
  return (
    <>
      <button className="menu-item" onClick={then(() => void s.openProfile(m.id))}>{t('Profile')}</button>
      <button className="menu-item" onClick={then(() => useStore.setState({ mentionInsert: { id: m.id, at: Date.now() } }))}>{t('Mention')}</button>
      <button className="menu-item" disabled={!self && !can('ManageNicknames')} onClick={then(() => openDialog({ kind: 'nick', guildId, userId: m.id, name: m.name }))}>{t('Change nickname')}</button>
      <button className="menu-item" onClick={then(() => copyText(m.id, t('ID copied')))}>{t('Copy ID')}</button>
      {!self && <button className="menu-item" onClick={then(() => s.ignore(m.id, s.settings.ignored[m.id] ? null : m.name))}>{s.settings.ignored[m.id] ? t('Stop ignoring {name}', { name: m.name }) : t('Ignore {name}', { name: m.name })}</button>}
      {!self && (
        <>
          <hr />
          {bot().voiceOf(guildId, m.id) && <button className="menu-item" disabled={!bot().can(guildId, 'MoveMembers')} onClick={then(() => void s.run(bot().disconnectVoice(guildId, m.id), t('Disconnected from voice')))}>{t('Disconnect from voice')}</button>}
          <button className="menu-item danger" disabled={!can('ModerateMembers')} onClick={then(() => void s.run(bot().timeout(guildId, m.id, 10), t('Member timed out')))}>{t('Time out for 10 minutes')}</button>
          <button className="menu-item danger" disabled={!can('KickMembers')} onClick={then(() => void confirmThen(t('Kick {name}', { name: m.name }), t('They will be able to come back with an invite.'), t('Kick'), () => bot().kick(guildId, m.id), t('Member kicked')))}>{t('Kick')}</button>
          <button className="menu-item danger" disabled={!can('BanMembers')} onClick={then(() => void confirmThen(t('Ban {name}', { name: m.name }), t('They will be removed and unable to come back.'), t('Ban'), () => bot().ban(guildId, m.id), t('Member banned')))}>{t('Ban')}</button>
        </>
      )}
    </>
  )
}

function DMItems({ m, then }: { m: SideMenu; then: Then }) {
  const s = useStore.getState()
  const muted = isMuted(s.settings, m.channelId)
  const { pinnedDMs, ignored } = s.settings
  const pinned = pinnedDMs.includes(m.channelId!)
  return (
    <>
      <button className="menu-item" onClick={then(() => void s.openProfile(m.id))}>{t('Profile')}</button>
      <button className="menu-item" onClick={then(() => s.markRead(m.channelId!))}>{t('Mark as read')}</button>
      <button className="menu-item" onClick={then(() => s.toggleMute(m.channelId!))}>{muted ? t('Unmute') : t('Mute')}</button>
      <button className="menu-item" onClick={then(() => openDialog({ kind: 'notify', id: m.channelId!, name: m.name, what: 'dm' }))}>{t('Notifications')}</button>
      <button className="menu-item" onClick={then(() => s.apply({ pinnedDMs: pinned ? pinnedDMs.filter((x) => x !== m.channelId) : [...pinnedDMs, m.channelId!] }))}>{pinned ? t('Unpin the conversation') : t('Pin the conversation')}</button>
      <button className="menu-item" onClick={then(() => s.ignore(m.id, ignored[m.id] ? null : m.name))}>{ignored[m.id] ? t('Stop ignoring {name}', { name: m.name }) : t('Ignore {name}', { name: m.name })}</button>
      {s.settings.extensions.export && <button className="menu-item" onClick={then(() => void exportChannel(m.channelId!, m.name))}>{t('Save the conversation')}</button>}
      <button className="menu-item" onClick={then(() => copyText(m.id, t('ID copied')))}>{t('Copy ID')}</button>
      <hr />
      <button className="menu-item" onClick={then(() => s.closeDM(m.channelId!))}>{t('Close the conversation')}</button>
    </>
  )
}

export function SideMenus() {
  const m = useStore((s) => s.sideMenu)
  const guildId = useStore((s) => s.activeGuildId)
  if (!m || (!guildId && m.kind !== 'dm')) return null
  const hide = (): void => useStore.setState({ sideMenu: null })
  const then: Then = (fn) => () => { hide(); fn() }
  return (
    <Menu key={m.kind + m.id} x={m.x} y={m.y} onClose={hide}>
      {m.kind === 'dm' ? <DMItems m={m} then={then} /> : m.kind === 'category' ? <CategoryItems m={m} then={then} guildId={guildId!} /> : m.kind === 'server' ? <ServerItems m={m} then={then} /> : <MemberItems m={m} then={then} guildId={guildId!} />}
    </Menu>
  )
}

const KINDS: [NewChannelKind, string, string][] = [
  ['text', 'Text', 'Messages, images and files'],
  ['voice', 'Voice', 'Talk and share your screen'],
  ['forum', 'Forum', 'One thread per topic'],
  ['announcement', 'Announcements', 'News other servers can follow']
]

function CreateDialog({ d }: { d: Of<'create'> }) {
  const guild = useStore((s) => s.guilds.find((g) => g.id === d.guildId))
  const [kind, setKind] = useState<NewChannelKind>('text')
  const [name, setName] = useState('')
  const [parent, setParent] = useState(d.parentId ?? '')
  const [secret, setSecret] = useState(false)
  const [busy, setBusy] = useState(false)
  const type = d.category ? 'category' : kind

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    const s = useStore.getState()
    const r = await bot().createChannel(d.guildId, name, type, { parentId: d.category ? null : parent, private: secret })
    setBusy(false)
    if (!(await s.run(Promise.resolve(r), d.category ? t('Category created') : t('Channel created')))) return
    close()
    if (r.id && (kind === 'text' || kind === 'announcement') && !d.category) void s.openChannel(r.id)
  }

  return (
    <Modal title={d.category ? t('Create a category') : t('Create a channel')} onClose={close} width={460}>
      <form className="form" onSubmit={submit}>
        {!d.category && (
          <div className="kinds" role="radiogroup" aria-label={t('Type')}>
            {KINDS.filter(([id]) => id !== 'announcement' || bot().hasFeature(d.guildId, 'COMMUNITY')).map(([id, label, hint]) => (
              <button key={id} type="button" role="radio" aria-checked={kind === id} className={'kind' + (kind === id ? ' active' : '')} onClick={() => setKind(id)}>
                <ChannelIcon type={id === 'category' ? 'text' : id} size={20} /><span><b>{t(label)}</b><small>{t(hint)}</small></span>
              </button>
            ))}
          </div>
        )}
        <h3>{t('Name')}</h3>
        <input className="input" autoFocus value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder={d.category ? t('New category') : t('new-channel')} aria-label={t('Name')} />
        {!d.category && (
          <>
            <h3>{t('Category')}</h3>
            <select className="input" value={parent} onChange={(e) => setParent(e.target.value)} aria-label={t('Category')}>
              <option value="">{t('None')}</option>
              {guild?.categories.map((c) => c.id && <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </>
        )}
        <label className="check"><input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} /><span>{t('Private')}<small>{t('Only the bot and administrators see it at first. Add roles in its settings.')}</small></span></label>
        <button className="btn primary" disabled={!name.trim() || busy}>{busy ? <span className="spinner" /> : t('Create')}</button>
      </form>
    </Modal>
  )
}

const AGES: [string, number][] = [['30 minutes', 1800], ['1 hour', 3600], ['1 day', 86400], ['7 days', 604800], ['Never', 0]]

function CallDialog({ d }: { d: Of<'call'> }) {
  const [places, setPlaces] = useState<{ id: string; name: string }[] | null>(null)
  const [place, setPlace] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { void bot().callPlaces(d.userId).then((list) => { setPlaces(list); setPlace(list[0]?.id ?? '') }) }, [d.userId])
  const go = async (): Promise<void> => {
    setBusy(true)
    if (await callPerson(place, d.channelId, d.userId, d.name)) close()
    else setBusy(false)
  }
  return (
    <Modal title={t('Call {name}', { name: d.name })} onClose={close} width={440}
      footer={<><button className="btn" onClick={close}>{t('Cancel')}</button><button className="btn primary" disabled={busy || !place} onClick={() => void go()}>{busy ? <span className="spinner" /> : t('Call')}</button></>}>
      <div className="form">
        {!places ? <p className="empty-note"><span className="spinner" /></p> : !places.length ? (
          <p>{t('No server in common where the bot can create a channel. {name} must be on one of your servers, and the bot needs the “Manage channels” permission there.', { name: d.name })}</p>
        ) : (
          <>
            <p>{t('Discord does not let bots ring people in private messages. CtrLbot opens a private voice channel, sends the link to {name} here, and deletes it when you hang up.', { name: d.name })}</p>
            <h3>{t('On which server')}</h3>
            <select className="input" aria-label={t('On which server')} value={place} onChange={(e) => setPlace(e.target.value)}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <p className="muted">{t('Administrators of this server can see the channel too.')}</p>
          </>
        )}
      </div>
    </Modal>
  )
}

function InviteDialog({ d }: { d: Of<'invite'> }) {
  const toast = useStore((s) => s.toast)
  const [age, setAge] = useState(604800)
  const [uses, setUses] = useState(0)
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const create = async (): Promise<void> => {
    setBusy(true)
    try {
      setLink(await bot().createInvite(d.channelId, age, uses))
    } catch (e) {
      toast(explain(e), 'error')
    }
    setBusy(false)
  }
  // As in Discord, a link is ready as soon as the window opens.
  useEffect(() => void create(), [])
  return (
    <Modal title={t('Invite people')} onClose={close} width={440}>
      <div className="form">
        {link ? (
          <>
            <div className="field-row"><input className="input" readOnly value={link} aria-label={t('Invite link')} onFocus={(e) => e.target.select()} /><button className="btn primary" onClick={() => copyText(link, t('Link copied'))}>{t('Copy link')}</button></div>
            {'share' in navigator && <button className="btn" onClick={() => void navigator.share({ url: link }).catch(() => {})}>{t('Share the link')}</button>}
          </>
        ) : (
          <button className="btn primary" disabled={busy} onClick={create}>{busy ? <span className="spinner" /> : t('Create the link')}</button>
        )}
        <h3>{t('Expires after')}</h3>
        <select className="input" value={age} onChange={(e) => { setAge(Number(e.target.value)); setLink('') }} aria-label={t('Expires after')}>{AGES.map(([l, v]) => <option key={v} value={v}>{t(l)}</option>)}</select>
        <h3>{t('Maximum uses')}</h3>
        <select className="input" value={uses} onChange={(e) => { setUses(Number(e.target.value)); setLink('') }} aria-label={t('Maximum uses')}>{[0, 1, 5, 10, 25, 50, 100].map((n) => <option key={n} value={n}>{n || t('No limit')}</option>)}</select>
      </div>
    </Modal>
  )
}

function PurgeDialog({ d }: { d: Of<'purge'> }) {
  const toast = useStore((s) => s.toast)
  const [count, setCount] = useState(20)
  const [busy, setBusy] = useState(false)
  const purge = async (): Promise<void> => {
    setBusy(true)
    try {
      toast(t('{n} messages deleted', { n: await bot().purge(d.channelId, count) }), 'success')
      close()
    } catch (e) {
      toast(explain(e), 'error')
      setBusy(false)
    }
  }
  return (
    <Modal title={t('Clean up #{name}', { name: d.name })} onClose={close} width={440} footer={<><button className="btn" onClick={close}>{t('Cancel')}</button><button className="btn danger" disabled={busy} onClick={purge}>{busy ? <span className="spinner" /> : t('Delete for good')}</button></>}>
      <div className="form">
        <h3>{t('Latest messages to delete: {n}', { n: count })}</h3>
        <input className="range" type="range" min={1} max={100} value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label={t('Latest messages to delete: {n}', { n: count })} />
        <p className="muted">{t('Pinned messages and those older than two weeks are kept. This cannot be undone.')}</p>
      </div>
    </Modal>
  )
}

function NickDialog({ d }: { d: Of<'nick'> }) {
  const run = useStore((s) => s.run)
  const [nick, setNick] = useState(d.name)
  return (
    <Modal title={t('Change nickname')} onClose={close} width={420}>
      <form className="form" onSubmit={async (e) => { e.preventDefault(); if (await run(bot().setNickname(d.guildId, d.userId, nick.trim()), t('Nickname changed'))) close() }}>
        <input className="input" autoFocus value={nick} maxLength={32} onChange={(e) => setNick(e.target.value)} aria-label={t('Nickname')} />
        <p className="muted">{t('Leave empty to go back to their usual name.')}</p>
        <button className="btn primary">{t('Save')}</button>
      </form>
    </Modal>
  )
}

function ThreadDialog({ d }: { d: Of<'thread'> }) {
  const [name, setName] = useState(d.name ?? '')
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(false)
  const post = !d.messageId
  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    setBusy(true)
    const s = useStore.getState()
    const r = await bot().createThread(d.channelId, name.trim(), post ? { content: content.trim() } : { messageId: d.messageId })
    setBusy(false)
    if (!(await s.run(Promise.resolve(r), post ? t('Post published') : t('Thread started')))) return
    close()
    if (r.id) void s.openChannel(r.id)
  }
  return (
    <Modal title={post ? t('New post') : t('Start a thread')} onClose={close} width={460}>
      <form className="form" onSubmit={submit}>
        <h3>{t('Name')}</h3>
        <input className="input" autoFocus value={name} maxLength={100} onChange={(e) => setName(e.target.value)} aria-label={t('Name')} />
        {post && <><h3>{t('Message')}</h3><textarea className="input" rows={5} maxLength={2000} value={content} onChange={(e) => setContent(e.target.value)} aria-label={t('Message')} /></>}
        <button className="btn primary" disabled={busy || !name.trim() || (post && !content.trim())}>{busy ? <span className="spinner" /> : t('Create')}</button>
      </form>
    </Modal>
  )
}

const DURATIONS: [string, number][] = [['1 hour', 1], ['4 hours', 4], ['8 hours', 8], ['1 day', 24], ['3 days', 72], ['1 week', 168]]

function PollDialog({ d }: { d: Of<'poll'> }) {
  const run = useStore((s) => s.run)
  const [question, setQuestion] = useState('')
  const [answers, setAnswers] = useState(['', ''])
  const [hours, setHours] = useState(24)
  const [multiple, setMultiple] = useState(false)
  const [busy, setBusy] = useState(false)
  const filled = answers.map((a) => a.trim()).filter(Boolean)
  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    setBusy(true)
    if (await run(bot().sendPoll(d.channelId, question.trim(), filled, hours, multiple), t('Poll sent'))) close()
    else setBusy(false)
  }
  return (
    <Modal title={t('Create a poll')} onClose={close} width={460}>
      <form className="form" onSubmit={submit}>
        <h3>{t('Question')}</h3>
        <input className="input" autoFocus value={question} maxLength={300} onChange={(e) => setQuestion(e.target.value)} aria-label={t('Question')} />
        <h3>{t('Answers')}</h3>
        {answers.map((a, i) => (
          <div key={i} className="field-row">
            <input className="input" value={a} maxLength={55} onChange={(e) => setAnswers(answers.map((x, j) => (j === i ? e.target.value : x)))} placeholder={t('Answer {n}', { n: i + 1 })} aria-label={t('Answer {n}', { n: i + 1 })} />
            {answers.length > 2 && <button type="button" className="icon-btn" onClick={() => setAnswers(answers.filter((_, j) => j !== i))} aria-label={t('Remove {name}', { name: t('Answer {n}', { n: i + 1 }) })}><Close size={16} /></button>}
          </div>
        ))}
        {answers.length < 10 && <button type="button" className="btn small" onClick={() => setAnswers([...answers, ''])}><Plus size={15} /> {t('Add an answer')}</button>}
        <h3>{t('Duration')}</h3>
        <select className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label={t('Duration')}>{DURATIONS.map(([l, v]) => <option key={v} value={v}>{t(l)}</option>)}</select>
        <label className="check"><input type="checkbox" checked={multiple} onChange={(e) => setMultiple(e.target.checked)} />{t('Allow several answers')}</label>
        <button className="btn primary" disabled={busy || !question.trim() || filled.length < 2}>{busy ? <span className="spinner" /> : t('Send the poll')}</button>
      </form>
    </Modal>
  )
}

export default function ManageDialogs() {
  const d = useStore((s) => s.dialog)
  switch (d?.kind) {
    case 'create': return <CreateDialog d={d} />
    case 'groups': return <GroupsDialog onClose={close} />
    case 'newServer': return <NewServer />
    case 'call': return <CallDialog d={d} />
    case 'invite': return <InviteDialog d={d} />
    case 'purge': return <PurgeDialog d={d} />
    case 'nick': return <NickDialog d={d} />
    case 'poll': return <PollDialog d={d} />
    case 'thread': return <ThreadDialog key={d.channelId + d.messageId} d={d} />
    default: return null
  }
}
