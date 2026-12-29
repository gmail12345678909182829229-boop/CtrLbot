import { useEffect, useState } from 'react'
import { plan, sendNow, unplan } from '../agenda'
import { has, useExt } from '../extensions'
import { allDeleted } from '../ghosts'
import { locale, t } from '../i18n'
import { plain } from '../format'
import { textOf } from '../containers'
import { bot, useStore } from '../store'
import type { AgendaItem, Dialog, Gif, JournalLine, MessageData } from '../types'
import Avatar from './Avatar'
import { Bolt, Clock, Close, Hash, Plus, Speaker } from './icons'
import { ago } from './Notices'
import { Modal } from './Overlays'

/** What the newer extensions keep: saved messages, planned ones, ready replies, GIFs, open tabs, the log. */

const closeDialog = (): void => useStore.setState({ dialog: null })
const pad = (n: number): string => String(n).padStart(2, '0')
const forInput = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
const said = (at: number): string => new Date(at).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// ---- when --------------------------------------------------------------------

const inMinutes = (n: number) => (): number => Date.now() + n * 60_000
const nextAt = (hour: number, days = 0) => (): number => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  d.setHours(hour, 0, 0, 0)
  if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1)
  return d.getTime()
}
const MOMENTS: [string, () => number][] = [['In 10 minutes', inMinutes(10)], ['In 1 hour', inMinutes(60)], ['In 3 hours', inMinutes(180)], ['This evening, 8 pm', nextAt(20)], ['Tomorrow, 9 am', nextAt(9, 1)]]

/** Chooses a moment: one touch on a usual one, or an exact date. */
function When({ d }: { d: Extract<Dialog, { kind: 'plan' }> }) {
  const [at, setAt] = useState(() => forInput(new Date(Date.now() + 3_600_000)))
  const later = d.item.kind === 'send'
  const time = new Date(at).getTime()
  const choose = (when: number): void => {
    plan({ ...d.item, at: when })
    closeDialog()
    useStore.getState().toast(later ? t('Message planned: {when}', { when: said(when) }) : t('Reminder set: {when}', { when: said(when) }), 'success')
    if (later) window.dispatchEvent(new Event('message-planned'))
  }
  return (
    <Modal title={later ? t('Send later') : t('Remind me')} onClose={closeDialog} width={440}>
      <p className="quoted-text">{d.item.text || t('Attachment or embed')}</p>
      <div className="chips">{MOMENTS.map(([label, when]) => <button key={label} className="chip-btn" onClick={() => choose(when())}>{t(label)}</button>)}</div>
      <h3>{t('Or on a date')}</h3>
      <div className="field-row">
        <input type="datetime-local" className="input" value={at} min={forInput(new Date())} onChange={(e) => setAt(e.target.value)} aria-label={t('Date')} />
        <button className="btn primary" disabled={!(time > Date.now())} onClick={() => choose(time)}>{later ? t('Plan') : t('Save')}</button>
      </div>
      <p className="muted">{later ? t('CtrLbot must be open at that time, on this device: nothing is stored on our servers. If it is closed, the message waits and you choose.') : t('CtrLbot must be open to ring. If it is closed, the reminder shows when you open it.')}</p>
    </Modal>
  )
}

export function LibraryDialogs() {
  const d = useStore((s) => s.dialog)
  return d?.kind === 'plan' ? <When key={d.item.id} d={d} /> : null
}

const item = (kind: AgendaItem['kind'], text: string, channelId: string): AgendaItem => {
  const { user, where } = { user: useStore.getState().user!, where: useStore.getState().placeOf(channelId) }
  return { id: crypto.randomUUID(), botId: user.id, kind, at: 0, channelId, where, text }
}

export const remindOf = (m: MessageData, text: string): void =>
  useStore.setState({ dialog: { kind: 'plan', item: { ...item('remind', text, m.channelId), messageId: m.id, author: m.author, avatar: m.avatarUrl } } })

export const sendLater = (channelId: string, text: string, more: Partial<AgendaItem>): void =>
  useStore.setState({ dialog: { kind: 'plan', item: { ...item('send', text, channelId), ...more } } })

// ---- pages of the bell ---------------------------------------------------------

const Nothing = ({ children }: { children: string }) => <div className="inbox-empty"><p>{children}</p></div>

export function Saved({ go }: { go: (channelId: string, messageId?: string) => void }) {
  const all = useStore((s) => s.settings.saved)
  const me = useStore((s) => s.user?.id)
  const list = all.filter((x) => x.botId === me)
  const remove = (id: string): void => useStore.getState().apply({ saved: all.filter((x) => x.id !== id) })
  if (!list.length) return <Nothing>{t('Nothing saved yet. Right-click a message, or press and hold it, then “Save the message”.')}</Nothing>
  return (
    <ul className="inbox">
      {list.map((n) => (
        <li key={n.id}>
          <button className="inbox-main" onClick={() => go(n.channelId, n.id)}>
            <Avatar of={{ name: n.author, avatar: n.avatar }} size={38} />
            <span>
              <span className="incoming-head"><b className="ellipsis">{n.author}</b><time>{ago(n.at)}</time></span>
              <small className="incoming-where ellipsis">{n.where || t('Direct message')}</small>
              <small className="incoming-text">{n.text}</small>
            </span>
          </button>
          <button className="icon-btn" onClick={() => remove(n.id)} aria-label={t('Remove')} title={t('Remove')}><Close size={16} /></button>
        </li>
      ))}
    </ul>
  )
}

export function Planned({ go }: { go: (channelId: string, messageId?: string) => void }) {
  const me = useStore((s) => s.user?.id)
  const agenda = useStore((s) => s.agenda)
  const list = agenda.filter((x) => x.botId === me)
  const [busy, setBusy] = useState('')
  if (!list.length) return <Nothing>{t('Nothing planned. “Send later” is next to the message box, “Remind me” is in the menu of a message.')}</Nothing>
  const why = (x: AgendaItem): string => (x.state === 'late' ? t('Not sent: CtrLbot was closed.') : x.state === 'cut' ? t('Interrupted while sending: check the channel.') : t('Not sent: {why}', { why: x.error ?? '' }))
  return (
    <ul className="inbox">
      {list.map((x) => (
        <li key={x.id}>
          <div className="inbox-main">
            <i className="ext-icon">{x.kind === 'send' ? '🗓️' : '⏰'}</i>
            <span>
              <span className="incoming-head"><b className="ellipsis">{said(x.at)}</b></span>
              <small className="incoming-where ellipsis">{x.kind === 'send' ? t('Message for {where}', { where: x.where }) : t('Reminder: {who}, {where}', { who: x.author ?? '', where: x.where })}</small>
              <small className="incoming-text">{x.text || t('Attachment or embed')}</small>
              {x.state && <small className="plan-problem">{why(x)}</small>}
              <span className="plan-actions">
                {x.kind === 'send'
                  ? <button className="btn small" disabled={!!busy} onClick={async () => { setBusy(x.id); await sendNow(x); setBusy('') }}>{busy === x.id ? <span className="spinner" /> : t('Send now')}</button>
                  : <button className="btn small" onClick={() => go(x.channelId, x.messageId)}>{t('See the message')}</button>}
                <button className="btn small" onClick={() => useStore.setState({ overlay: null, dialog: { kind: 'plan', item: { ...x, state: undefined, error: undefined } } })}>{t('Change the time')}</button>
              </span>
            </span>
          </div>
          <button className="icon-btn" onClick={() => unplan(x.id)} aria-label={t('Remove')} title={t('Remove')}><Close size={16} /></button>
        </li>
      ))}
    </ul>
  )
}

const EVENTS: Record<JournalLine['what'], [string, string]> = {
  join: ['📥', 'joined the server'],
  leave: ['📤', 'left the server'],
  voiceIn: ['🔊', 'entered {channel}'],
  voiceOut: ['🔇', 'left {channel}'],
  voiceMove: ['🔀', 'moved to {channel}']
}

/** What was deleted since the app was opened, in every channel. */
export function Deleted({ go }: { go: (channelId: string, messageId?: string) => Promise<void> }) {
  const list = allDeleted()
  if (!list.length) return <Nothing>{t('Nothing yet. Messages deleted while CtrLbot is open are listed here, whatever the channel.')}</Nothing>
  return (
    <ul className="inbox">
      {list.map((m) => (
        <li key={m.id}>
          <button className="inbox-main" onClick={() => void go(m.channelId, m.id)}>
            <Avatar of={{ name: m.author, avatar: m.avatarUrl }} size={34} />
            <span>
              <span className="incoming-head"><b className="ellipsis">{m.author}</b><time>{ago(m.timestamp)}</time></span>
              <small className="incoming-where ellipsis">{useStore.getState().placeOf(m.channelId) || t('Direct message')}</small>
              <small className="incoming-text">{m.content || t('Attachment or embed')}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

export function Journal() {
  const list = useStore((s) => s.journal)
  if (!list.length) return <Nothing>{t('Nothing yet. Who joins, who leaves and who enters a voice channel is listed here while CtrLbot is open.')}</Nothing>
  return (
    <ul className="inbox">
      {list.map((x) => (
        <li key={x.key}>
          <button className="inbox-main" onClick={() => { useStore.setState({ overlay: null }); void useStore.getState().openProfile(x.userId) }}>
            <Avatar of={{ name: x.name, avatar: x.avatar }} size={34} />
            <span>
              <span className="incoming-head"><b className="ellipsis">{x.name}</b><time>{ago(x.at)}</time></span>
              <small>{EVENTS[x.what][0]} {t(EVENTS[x.what][1], { channel: x.channel ?? '' })}</small>
              <small className="incoming-where ellipsis">{x.server}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

// ---- message box ---------------------------------------------------------------

const MARKS: [label: string, name: string, before: string, after: string, className?: string][] = [
  ['B', 'Bold', '**', '**', 'b'], ['I', 'Italic', '*', '*', 'i'], ['U', 'Underline', '__', '__', 'u'], ['S', 'Strikethrough', '~~', '~~', 's'],
  ['T', 'Title', '# ', ''], ['•', 'List', '- ', ''], ['❝', 'Quote', '> ', ''], ['</>', 'Code', '`', '`'], ['{ }', 'Code block', '```\n', '\n```'], ['▒', 'Spoiler', '||', '||']
]

/** Dresses the selected text. A second touch takes the marks away. */
export function FormatBar({ box, change }: { box: React.RefObject<HTMLTextAreaElement | null>; change: (text: string, from: number, to: number) => void }) {
  const apply = (before: string, after: string): void => {
    const area = box.current
    if (!area) return
    const { value } = area
    let { selectionStart: from, selectionEnd: to } = area
    if (!after) {
      // At the start of every line of the selection.
      from = value.lastIndexOf('\n', from - 1) + 1
      const lines = value.slice(from, to).split('\n')
      const on = lines.every((x) => x.startsWith(before))
      const text = lines.map((x) => (on ? x.slice(before.length) : before + x)).join('\n')
      return change(value.slice(0, from) + text + value.slice(to), from + (lines.length > 1 ? 0 : text.length), from + text.length)
    }
    const inner = value.slice(from, to)
    if (value.slice(0, from).endsWith(before) && value.slice(to).startsWith(after) && !(before === '*' && value.slice(0, from).endsWith('**') && !value.slice(0, from).endsWith('***')))
      return change(value.slice(0, from - before.length) + inner + value.slice(to + after.length), from - before.length, to - before.length)
    change(value.slice(0, from) + before + inner + after + value.slice(to), from + before.length, to + before.length)
  }
  return (
    <div className="format-bar" role="toolbar" aria-label={t('Formatting')} onMouseDown={(e) => e.preventDefault()}>
      {MARKS.map(([label, name, before, after, cls]) => <button key={name} type="button" className={cls} onClick={() => apply(before, after)} aria-label={t(name)} title={t(name)}>{label}</button>)}
    </div>
  )
}

export function Snippets({ later, onPick }: { later: (() => void) | null; onPick: (text: string) => void }) {
  const on = useExt('snippets')
  const list = useStore((s) => s.settings.snippets).filter(([, text]) => text.trim())
  return (
    <div className="tool-list">
      {has(useStore.getState().settings, 'later') && <button type="button" className="menu-item" disabled={!later} onClick={later ?? undefined}><Clock size={18} /> {later ? t('Send later…') : t('Send later: write the message first')}</button>}
      {on && <h4>{t('Ready replies')}</h4>}
      {on && list.map(([name, text], i) => <button type="button" key={i} className="menu-item" onClick={() => onPick(text)}><Bolt size={18} /><span className="snippet"><b className="ellipsis">{name || text}</b>{name && <small className="ellipsis">{text}</small>}</span></button>)}
      {on && !list.length && <p className="empty-note">{t('No ready reply yet. Write them in Settings, Plugins.')}</p>}
    </div>
  )
}

export function SnippetOptions() {
  const list = useStore((s) => s.settings.snippets)
  const save = (snippets: [string, string][]): void => useStore.getState().apply({ snippets })
  return (
    <div className="ext-options">
      {list.map(([name, text], i) => (
        <div key={i} className="snippet-edit">
          <div className="field-row">
            <input className="input small" value={name} maxLength={60} onChange={(e) => save(list.with(i, [e.target.value, text]))} placeholder={t('Name of the reply')} aria-label={t('Name of the reply')} />
            <button className="icon-btn" onClick={() => save(list.filter((_, j) => j !== i))} aria-label={t('Remove')}><Close size={16} /></button>
          </div>
          <textarea className="input" rows={2} value={text} maxLength={2000} onChange={(e) => save(list.with(i, [name, e.target.value]))} placeholder={t('Text to insert')} aria-label={t('Text to insert')} />
        </div>
      ))}
      <button className="btn small" onClick={() => save([...list, ['', '']])}><Plus size={15} /> {t('Add')}</button>
    </div>
  )
}

// ---- GIFs ------------------------------------------------------------------------

const LINK = /^https:\/\/\S+$/

/** The GIF or picture a message links to. Files sent on Discord are left out: their address stops working after a day. */
export function gifOf(m: MessageData): Gif | null {
  const e = m.embeds.find((x) => x.type === 'gifv' || x.type === 'image')
  const url = e?.url ?? ''
  if (!e || !LINK.test(url) || /\/\/(cdn|media)\.discordapp\.(com|net)\/(attachments|ephemeral)/.test(url)) return null
  return { url, still: e.thumbnail?.proxy_url ?? e.thumbnail?.url ?? '', video: e.type === 'gifv' ? (e.video?.proxy_url ?? e.video?.url ?? '') : '' }
}

export function toggleGif(g: Gif): void {
  const { settings, apply, toast } = useStore.getState()
  const had = settings.gifs.some((x) => x.url === g.url)
  apply({ gifs: had ? settings.gifs.filter((x) => x.url !== g.url) : [g, ...settings.gifs].slice(0, 200) })
  toast(had ? t('Removed from your GIFs') : t('Added to your GIFs'), 'success')
}

export function GifPicker({ onPick }: { onPick: (url: string) => void }) {
  const gifs = useStore((s) => s.settings.gifs)
  const [link, setLink] = useState('')
  const good = LINK.test(link.trim())
  const add = (): void => { toggleGif({ url: link.trim(), still: /\.(gif|png|jpe?g|webp)(\?|$)/i.test(link) ? link.trim() : '', video: '' }); setLink('') }
  return (
    <div className="emoji-picker">
      <div className="field-row gif-add">
        <input className="input small" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && good) { e.preventDefault(); add() } }} placeholder={t('Paste the link of a GIF')} aria-label={t('Paste the link of a GIF')} />
        <button type="button" className="btn small" disabled={!good || gifs.some((x) => x.url === link.trim())} onClick={add}>{t('Add')}</button>
      </div>
      <div className="emoji-scroll">
        <div className="gif-grid">
          {gifs.map((g) => (
            <span key={g.url} className="gif">
              <button type="button" onClick={() => onPick(g.url)} title={g.url}>
                {g.video ? <video src={g.video} poster={g.still || undefined} autoPlay loop muted playsInline /> : g.still ? <img src={g.still} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <small>{g.url.replace(/^https:\/\/(www\.)?/, '')}</small>}
              </button>
              <button type="button" className="gif-off" onClick={() => toggleGif(g)} aria-label={t('Remove')} title={t('Remove')}><Close size={13} /></button>
            </span>
          ))}
        </div>
        {!gifs.length && <p className="empty-note">{t('No GIF yet. In the menu of a message with a GIF, choose “Add to my GIFs”.')}</p>}
      </div>
    </div>
  )
}

// ---- tabs ------------------------------------------------------------------------

export function TabStrip() {
  const recent = useStore((s) => s.settings.recent)
  const open = useStore((s) => s.channel?.channelId)
  const guilds = useStore((s) => s.guilds)
  const dms = useStore((s) => s.dms)
  const unread = useStore((s) => s.unread)
  const strip = useState(() => ({ current: null as HTMLDivElement | null }))[0]
  useEffect(() => { strip.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [open, strip])
  const channels = guilds.flatMap((g) => g.categories.flatMap((c) => c.channels.flatMap((x) => [{ id: x.id, name: x.name, type: x.type as string, where: g.name }, ...x.threads.map((y) => ({ id: y.id, name: y.name, type: 'thread', where: g.name }))])))
  const tabs = recent.flatMap((id) => {
    const dm = dms.find((x) => x.channelId === id)
    if (dm) return { id, name: dm.name, type: 'dm', where: t('Direct message'), avatar: dm.avatar }
    const c = channels.find((x) => x.id === id)
    return c ? { ...c, avatar: '' } : []
  })
  if (tabs.length < 2) return null
  const close = (id: string): void => {
    const { apply, goTo } = useStore.getState()
    const next = tabs[tabs.findIndex((x) => x.id === id) + 1] ?? tabs[tabs.findIndex((x) => x.id === id) - 1]
    apply({ recent: recent.filter((x) => x !== id) })
    if (id === open && next) goTo(next.id)
  }
  return (
    <div className="tab-strip" role="tablist" ref={(el) => { strip.current = el }}>
      {tabs.map((x) => (
        <span key={x.id} className={x.id === open ? 'on' : ''} onAuxClick={(e) => e.button === 1 && close(x.id)}>
          <button role="tab" aria-selected={x.id === open} title={`${x.name} · ${x.where}`} onClick={() => useStore.getState().goTo(x.id)}>
            {x.type === 'dm' ? <Avatar of={{ name: x.name, avatar: x.avatar }} size={18} /> : x.type === 'voice' || x.type === 'stage' ? <Speaker size={15} /> : <Hash size={15} />}
            <span className="ellipsis">{x.name}</span>
            {!!unread[x.id] && x.id !== open && <b className="badge inline">{unread[x.id] > 99 ? '99+' : unread[x.id]}</b>}
          </button>
          <button className="tab-off" onClick={() => close(x.id)} aria-label={t('Close {name}', { name: x.name })}><Close size={13} /></button>
        </span>
      ))}
    </div>
  )
}

// ---- export ------------------------------------------------------------------------

const MAX_EXPORT = 1000
const safe = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** Writes a conversation in a file that opens in any browser. */
export async function exportChannel(channelId: string, name: string): Promise<void> {
  const { toast } = useStore.getState()
  toast(t('Preparing the file…'))
  try {
    let list: MessageData[] = []
    for (let more = true; more && list.length < MAX_EXPORT; ) {
      const page = await bot().history(channelId, 100, list[0]?.id)
      list = [...page.messages, ...list]
      more = page.hasMore
    }
    const rows = list.map((m) => {
      const extras = [...m.files.map((f) => `<a href="${safe(f.url)}">${safe(f.name)}</a>`), ...m.embeds.map((e) => safe([e.title, e.description].filter(Boolean).join(' : ')))].filter(Boolean)
      return `<p><b>${safe(m.author)}</b> <time>${safe(new Date(m.timestamp).toLocaleString(locale()))}</time><br>${safe(plainOf(m))}${extras.map((x) => `<br><small>${x}</small>`).join('')}</p>`
    })
    const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${safe(name)}</title><style>body{max-width:820px;margin:32px auto;padding:0 18px;background:#0c0c0e;color:#e6e6ea;font:15px/1.5 system-ui}time,small{color:#9b9ba3;font-size:13px}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:0 0 14px}a{color:#8ab4ff}</style><h1>${safe(name)}</h1><small>${safe(t('{n} messages, saved with CtrLbot', { n: list.length }))}</small>${rows.join('\n')}`
    const file = new File([page], `${name.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'conversation'}.html`, { type: 'text/html' })
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name })
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    toast(list.length >= MAX_EXPORT ? t('File ready: the last {n} messages', { n: list.length }) : t('File ready: {n} messages', { n: list.length }), 'success')
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), 'error')
  }
}
const plainOf = (m: MessageData): string => plain(m.content || textOf(m.components), m.mentions)
