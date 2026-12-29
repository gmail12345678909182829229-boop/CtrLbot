import { useEffect, useState, type FormEvent } from 'react'
import { bareName, decorate, emojiFor, SEPARATORS } from '../channelStyle'
import { explain } from '../discord/bot'
import { locale, t } from '../i18n'
import { bot, useStore } from '../store'
import type { GuildSettings } from '../types'
import Avatar from './Avatar'
import { ChannelIcon } from './ChannelSidebar'
import { Copy, Trash } from './icons'
import { copyText } from './Message'
import { useList } from './ServerTools'

const when = (at: number): string => new Date(at).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })

type Choice = [string, number]
const VERIFICATION: Choice[] = [['None', 0], ['Verified email', 1], ['Account older than 5 minutes', 2], ['Member for more than 10 minutes', 3], ['Verified phone number', 4]]
const NOTIFY: Choice[] = [['Every message', 0], ['Mentions only', 1]]
const FILTER: Choice[] = [['Off', 0], ['Members without a role', 1], ['Everyone', 2]]
const AFK: Choice[] = [['1 minute', 60], ['5 minutes', 300], ['15 minutes', 900], ['30 minutes', 1800], ['1 hour', 3600]]
const AUTO: [string, number][] = [['Join messages', 1], ['Boost messages', 2], ['Setup tips', 4], ['Sticker button on join messages', 8]]

export function ServerOptions() {
  const d = useStore((s) => s.serverDetail)!
  const run = useStore((s) => s.run)
  const toast = useStore((s) => s.toast)
  const [v, setV] = useState<GuildSettings | null>(null)
  const can = d.caps.manageGuild
  useEffect(() => { bot().guildSettings(d.id).then(setV, (e) => toast(explain(e), 'error')) }, [d.id, toast])
  if (!v) return <span className="spinner" />

  const save = async (change: Partial<GuildSettings>): Promise<void> => {
    if (await run(bot().editGuild(d.id, change), t('Server updated'))) setV({ ...v, ...change })
  }
  const pick = (label: string, key: 'verification_level' | 'default_message_notifications' | 'explicit_content_filter' | 'afk_timeout', choices: Choice[]) => (
    <label className="setting"><span>{t(label)}</span><select className="input" value={v[key]} disabled={!can} onChange={(e) => save({ [key]: Number(e.target.value) })}>{choices.map(([l, n]) => <option key={n} value={n}>{t(l)}</option>)}</select></label>
  )
  const channel = (label: string, key: 'system_channel_id' | 'afk_channel_id', type: 'text' | 'voice') => (
    <label className="setting"><span>{t(label)}</span><select className="input" value={v[key] ?? ''} disabled={!can} onChange={(e) => save({ [key]: e.target.value || null })}><option value="">{t('None')}</option>{d.channels.filter((c) => c.type === type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
  )
  return (
    <>
      <h3>{t('Safety')}</h3>
      {pick('Verification level', 'verification_level', VERIFICATION)}
      {pick('Filter explicit images from', 'explicit_content_filter', FILTER)}
      <h3>{t('Default notifications')}</h3>
      {pick('New members are notified of', 'default_message_notifications', NOTIFY)}
      <h3>{t('Discord’s automatic messages')}</h3>
      {channel('Channel', 'system_channel_id', 'text')}
      {AUTO.map(([label, bit]) => (
        <label key={bit} className="toggle-row"><span><b>{t(label)}</b></span><input type="checkbox" role="switch" checked={!(v.system_channel_flags & bit)} disabled={!can || !v.system_channel_id} onChange={() => save({ system_channel_flags: v.system_channel_flags ^ bit })} /></label>
      ))}
      <h3>{t('Inactive members in voice')}</h3>
      {channel('Move them to', 'afk_channel_id', 'voice')}
      {pick('After', 'afk_timeout', AFK)}
      <label className="toggle-row"><span><b>{t('Show the boost progress bar')}</b></span><input type="checkbox" role="switch" checked={v.premium_progress_bar_enabled} disabled={!can} onChange={(e) => save({ premium_progress_bar_enabled: e.target.checked })} /></label>
    </>
  )
}

export function Invites() {
  const d = useStore((s) => s.serverDetail)!
  const run = useStore((s) => s.run)
  const [list, refresh] = useList(() => (d.caps.manageGuild ? bot().invites(d.id) : Promise.resolve([])))
  const first = d.channels.find((c) => c.type === 'text')
  return (
    <>
      <h2>{t('Invites')}</h2>
      {!d.caps.manageGuild && <p className="notice warn">{t('The bot is missing the Manage Server permission.')}</p>}
      <button className="btn primary" disabled={!first} onClick={() => useStore.setState({ dialog: { kind: 'invite', channelId: first!.id } })}>{t('Create the link')}</button>{' '}
      <button className="btn" onClick={refresh}>{t('Refresh')}</button>
      {!list ? <span className="spinner" /> : !list.length ? <p className="empty-note">{t('No active invite.')}</p> : (
        <ul className="facts">
          {list.map((i) => (
            <li key={i.code}>
              <span className="who"><span><b>discord.gg/{i.code}</b><small>#{i.channel} · {i.by} · {t('{n} uses', { n: i.maxUses ? `${i.uses}/${i.maxUses}` : i.uses })} · {i.expires ? t('until {date}', { date: when(i.expires) }) : t('never expires')}</small></span></span>
              <span className="row-tools">
                <button className="icon-btn" aria-label={t('Copy link')} title={t('Copy link')} onClick={() => copyText('https://discord.gg/' + i.code, t('Link copied'))}><Copy size={17} /></button>
                <button className="icon-btn" aria-label={t('Revoke')} title={t('Revoke')} onClick={async () => { if (await run(bot().deleteInvite(i.code), t('Invite revoked'))) refresh() }}><Trash size={17} /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export function Webhooks() {
  const d = useStore((s) => s.serverDetail)!
  const run = useStore((s) => s.run)
  const ask = useStore((s) => s.ask)
  const can = d.caps.webhooks
  const [list, refresh] = useList(() => (can ? bot().webhooks(d.id) : Promise.resolve([])))
  const channels = d.channels.filter((c) => c.type === 'text' || c.type === 'announcement')
  const [name, setName] = useState('')
  const [channel, setChannel] = useState(channels[0]?.id ?? '')
  const create = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (await run(bot().createWebhook(channel, name.trim()), t('Webhook created'))) { setName(''); refresh() }
  }
  return (
    <>
      <h2>{t('Webhooks')}</h2>
      <p className="muted">{t('A link that lets another service post in a channel. Whoever has the link can post: keep it private.')}</p>
      {!can && <p className="notice warn">{t('The bot is missing the Manage Webhooks permission.')}</p>}
      <form className="field-row wrap" onSubmit={create}>
        <input className="input grow" value={name} maxLength={80} disabled={!can} onChange={(e) => setName(e.target.value)} placeholder={t('Name')} aria-label={t('Name')} />
        <select className="input auto" value={channel} disabled={!can} onChange={(e) => setChannel(e.target.value)} aria-label={t('Channel')}>{channels.map((c) => <option key={c.id} value={c.id}>#{c.name}</option>)}</select>
        <button className="btn primary" disabled={!can || !name.trim() || !channel}>{t('Create')}</button>
      </form>
      {!list ? <span className="spinner" /> : !list.length ? <p className="empty-note">{t('No webhook yet.')}</p> : (
        <ul className="facts">
          {list.map((w) => (
            <li key={w.id}>
              <span className="who"><Avatar of={w} size={32} /><span><b>{w.name}</b><small>#{w.channel}</small></span></span>
              <span className="row-tools">
                {w.url && <button className="btn small" onClick={() => copyText(w.url!, t('Link copied'))}>{t('Copy link')}</button>}
                <button className="icon-btn" aria-label={t('Delete {name}', { name: w.name })} onClick={async () => { if (await ask({ title: t('Delete {name}', { name: w.name }), body: t('Services using this link will stop posting. This cannot be undone.'), action: t('Delete') }) && await run(bot().deleteWebhook(w.id), t('Webhook deleted'))) refresh() }}><Trash size={17} /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

const localNow = (): string => {
  const d = new Date(Date.now() + 86_400_000 - new Date().getTimezoneOffset() * 60_000)
  return d.toISOString().slice(0, 14) + '00'
}

export function Events() {
  const d = useStore((s) => s.serverDetail)!
  const run = useStore((s) => s.run)
  const ask = useStore((s) => s.ask)
  const can = d.caps.events
  const [list, refresh] = useList(() => bot().events(d.id))
  const voices = d.channels.filter((c) => c.type === 'voice')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [start, setStart] = useState(localNow)
  const [hours, setHours] = useState(2)
  const [channelId, setChannelId] = useState('')
  const [location, setLocation] = useState('')
  const create = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (await run(bot().createEvent(d.id, { name: name.trim(), description: description.trim(), start: new Date(start), hours, channelId, location: location.trim() }), t('Event created'))) {
      setName('')
      setDescription('')
      refresh()
    }
  }
  return (
    <>
      <h2>{t('Events')}</h2>
      {!can && <p className="notice warn">{t('The bot is missing the Create Events permission.')}</p>}
      {!list ? <span className="spinner" /> : !list.length ? <p className="empty-note">{t('No event planned.')}</p> : (
        <ul className="facts">
          {list.map((e) => (
            <li key={e.id}>
              <span className="who"><span><b>{e.name}</b><small>{when(e.start)} · {e.where} · {t('{n} interested', { n: e.interested })}</small></span></span>
              <button className="icon-btn" disabled={!can} aria-label={t('Delete {name}', { name: e.name })} onClick={async () => { if (await ask({ title: t('Delete {name}', { name: e.name }), body: t('The event disappears for everyone.'), action: t('Delete') }) && await run(bot().deleteEvent(d.id, e.id), t('Event deleted'))) refresh() }}><Trash size={17} /></button>
            </li>
          ))}
        </ul>
      )}
      <h3>{t('New event')}</h3>
      <form className="form" onSubmit={create}>
        <input className="input" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder={t('Name')} aria-label={t('Name')} />
        <textarea className="input" rows={3} value={description} maxLength={1000} onChange={(e) => setDescription(e.target.value)} placeholder={t('Description')} aria-label={t('Description')} />
        <label className="setting"><span>{t('Start')}</span><input className="input" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label className="setting"><span>{t('Duration')}</span><select className="input" value={hours} onChange={(e) => setHours(Number(e.target.value))}>{[1, 2, 3, 4, 6, 12, 24].map((n) => <option key={n} value={n}>{n} h</option>)}</select></label>
        <label className="setting"><span>{t('Where')}</span><select className="input" value={channelId} onChange={(e) => setChannelId(e.target.value)}><option value="">{t('Somewhere else')}</option>{voices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        {!channelId && <input className="input" value={location} maxLength={100} onChange={(e) => setLocation(e.target.value)} placeholder={t('Place or link')} aria-label={t('Place or link')} />}
        <button className="btn primary" disabled={!can || !name.trim() || !start || (!channelId && !location.trim())}>{t('Create')}</button>
      </form>
    </>
  )
}

/** Puts an emoji and a symbol before every channel name. */
export function ChannelStyle() {
  const d = useStore((s) => s.serverDetail)!
  const toast = useStore((s) => s.toast)
  const reload = useStore((s) => s.reloadServer)
  const [separator, setSeparator] = useState(SEPARATORS[0])
  const [emoji, setEmoji] = useState<Record<string, string>>({})
  const [skipped, setSkipped] = useState<string[]>([])
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const can = d.caps.manageChannels
  const rows = d.channels.map((c) => {
    const icon = emoji[c.id] ?? emojiFor(bareName(c.name), c.type)
    return { ...c, icon, next: decorate(c.name, c.type, icon, separator).slice(0, 100) }
  })
  const todo = rows.filter((r) => r.next !== r.name && !skipped.includes(r.id))
  const rename = async (list: { id: string; to: string }[]): Promise<void> => {
    setProgress([0, list.length])
    let failed = 0
    for (const [i, r] of list.entries()) {
      const res = await bot().editChannel(r.id, { name: r.to })
      if (!res.ok) failed++
      setProgress([i + 1, list.length])
    }
    setProgress(null)
    toast(failed ? t('{n} channels could not be renamed. Discord allows two renames per channel every ten minutes.', { n: failed }) : t('Channels renamed'), failed ? 'error' : 'success')
    await reload()
  }
  return (
    <>
      <h2>{t('Channel style')}</h2>
      <p className="muted">{t('An emoji before each name. Touch an emoji to change it, untick a channel to leave it as it is.')}</p>
      {!can && <p className="notice warn">{t('The bot is missing the Manage Channels permission.')}</p>}
      <div className="field-row wrap"><span className="muted">{t('Symbol')}</span><span className="tri">{SEPARATORS.map((x) => <button key={x} className={separator === x ? 'on' : ''} aria-pressed={separator === x} onClick={() => setSeparator(x)}>{x}</button>)}</span></div>
      <div className="style-list">
        {rows.map((r) => (
          <div key={r.id} className={r.type === 'category' ? 'cat' : ''}>
            <input type="checkbox" checked={!skipped.includes(r.id)} aria-label={r.name} onChange={() => setSkipped(skipped.includes(r.id) ? skipped.filter((x) => x !== r.id) : [...skipped, r.id])} />
            {r.type !== 'category' && <><ChannelIcon type={r.type} size={16} /><input className="input emoji-input" value={r.icon} aria-label={t('Emoji')} onFocus={(e) => e.target.select()} onChange={(e) => setEmoji({ ...emoji, [r.id]: e.target.value.trim().slice(0, 8) })} /></>}
            <span className="ellipsis">{skipped.includes(r.id) ? r.name : r.next}</span>
          </div>
        ))}
      </div>
      {progress && <div className="progress" role="progressbar" aria-valuenow={progress[0]} aria-valuemax={progress[1]}><i style={{ width: (progress[0] / progress[1]) * 100 + '%' }} /></div>}
      <div className="field-row wrap sticky-actions">
        <button className="btn primary" disabled={!can || !!progress || !todo.length} onClick={() => rename(todo.map((r) => ({ id: r.id, to: r.next })))}>{t('Rename {n} channels', { n: todo.length })}</button>
        <button className="btn" disabled={!can || !!progress} onClick={() => rename(rows.filter((r) => bareName(r.name) !== r.name).map((r) => ({ id: r.id, to: bareName(r.name) })))}>{t('Remove the style')}</button>
      </div>
    </>
  )
}
