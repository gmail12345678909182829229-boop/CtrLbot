import { useCallback, useEffect, useRef, useState } from 'react'
import { emojiUrl } from '../emojis'
import { explain } from '../discord/bot'
import { locale, t } from '../i18n'
import { IMAGES, readImage } from '../images'
import { bot, useStore } from '../store'
import { templates } from '../templates'
import type { ActionResult, ModRule, ServerTemplate } from '../types'
import Avatar from './Avatar'
import { ChannelIcon } from './ChannelSidebar'
import { act } from './ServerSettings'
import { Trash } from './icons'

/** Loads a list from Discord, null while waiting. */
export function useList<T>(load: () => Promise<T[]>): [T[] | null, () => void] {
  const toast = useStore((s) => s.toast)
  const [list, setList] = useState<T[] | null>(null)
  const latest = useRef(load)
  latest.current = load
  const refresh = useCallback(() => {
    latest.current().then(setList, (e) => { setList([]); toast(explain(e), 'error') })
  }, [toast])
  useEffect(refresh, [refresh])
  return [list, refresh]
}

export function Bans() {
  const d = useStore((s) => s.serverDetail)!
  const run = useStore((s) => s.run)
  const [list, refresh] = useList(() => (d.caps.ban ? bot().bans(d.id) : Promise.resolve([])))
  return (
    <>
      <h2>{t('Bans')}</h2>
      {!d.caps.ban && <p className="notice warn">{t('The bot is missing the Ban Members permission.')}</p>}
      {!list ? <span className="spinner" /> : !list.length ? <p className="empty-note">{t('Nobody is banned.')}</p> : (
        <ul className="facts">
          {list.map((b) => (
            <li key={b.id}>
              <span className="who"><Avatar of={b} size={32} /><span>{b.name}{b.reason && <small>{b.reason}</small>}</span></span>
              <button className="btn small" onClick={async () => { if (await run(bot().unban(d.id, b.id), t('Ban lifted'))) refresh() }}>{t('Unban')}</button>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

const WORDS = 'CtrLbot: words'
const RULES: { name: string; label: string; hint: string; trigger_type: number; trigger_metadata: ModRule['trigger_metadata'] }[] = [
  { name: 'CtrLbot: spam', label: 'Block spam', hint: 'Messages Discord recognises as spam.', trigger_type: 3, trigger_metadata: {} },
  { name: 'CtrLbot: mentions', label: 'Block mass mentions', hint: 'Messages that ping too many people at once.', trigger_type: 5, trigger_metadata: { mention_total_limit: 5 } },
  { name: 'CtrLbot: invites', label: 'Block invites to other servers', hint: 'discord.gg links and the like.', trigger_type: 1, trigger_metadata: { keyword_filter: ['*discord.gg/*', '*discord.com/invite/*', '*discordapp.com/invite/*'] } },
  { name: 'CtrLbot: insults', label: 'Block insults and sexual content', hint: 'Word lists kept up to date by Discord, mostly in English.', trigger_type: 4, trigger_metadata: { presets: [1, 2, 3] } }
]

export function AutoMod() {
  const d = useStore((s) => s.serverDetail)!
  const run = useStore((s) => s.run)
  const can = d.caps.manageGuild
  const [list, refresh] = useList(() => (can ? bot().modRules(d.id) : Promise.resolve([])))
  const [words, setWords] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Discord allows a single rule of each type, except for word lists.
  const find = (type: number, name: string): ModRule | undefined => list?.find((r) => r.trigger_type === type && (type !== 1 || r.name === name))
  const wordRule = find(1, WORDS)
  const text = words ?? (wordRule?.trigger_metadata.keyword_filter ?? []).join(', ')
  const apply = async (change: Promise<ActionResult>): Promise<void> => {
    setBusy(true)
    await run(change, t('Protection updated'))
    setBusy(false)
    refresh()
  }
  const save = (rule: Partial<ModRule>): Promise<void> => apply(bot().saveModRule(d.id, rule))
  const saveWords = (): void => {
    const keyword_filter = [...new Set(text.split(/[,\n]/).map((w) => w.trim()).filter(Boolean))].slice(0, 1000)
    // Discord refuses a word rule without words.
    if (wordRule && !keyword_filter.length) void apply(bot().removeModRule(d.id, wordRule.id))
    else void save({ ...(wordRule ? { id: wordRule.id } : { name: WORDS, trigger_type: 1 }), enabled: true, trigger_metadata: { keyword_filter } })
  }
  return (
    <>
      <h2>{t('Protection')}</h2>
      <p className="muted">{t('Discord applies these rules itself: they keep working when this site is closed and the bot is offline.')}</p>
      {!can && <p className="notice warn">{t('The bot is missing the Manage Server permission.')}</p>}
      {!list ? <span className="spinner" /> : (
        <>
          {RULES.map((p) => {
            const rule = find(p.trigger_type, p.name)
            return (
              <label key={p.name} className="toggle-row">
                <span><b>{t(p.label)}</b><small>{t(p.hint)}</small></span>
                <input type="checkbox" role="switch" checked={!!rule?.enabled} disabled={!can || busy} onChange={(e) => save(rule ? { id: rule.id, enabled: e.target.checked } : { name: p.name, trigger_type: p.trigger_type, trigger_metadata: p.trigger_metadata })} />
              </label>
            )
          })}
          <h3>{t('Forbidden words')}</h3>
          <textarea className="input" rows={3} value={text} disabled={!can} onChange={(e) => setWords(e.target.value)} placeholder={t('word, another word, *part*')} aria-label={t('Forbidden words')} />
          <p className="muted">{t('Separate them with commas. *word* also blocks words that contain it.')}</p>
          <button className="btn primary" disabled={!can || busy || words === null || (!wordRule && !words.trim())} onClick={saveWords}>{t('Save')}</button>
        </>
      )}
    </>
  )
}

export function Emojis() {
  const d = useStore((s) => s.serverDetail)!
  useStore((s) => s.emojis)
  const toast = useStore((s) => s.toast)
  const run = useStore((s) => s.run)
  const ask = useStore((s) => s.ask)
  const input = useRef<HTMLInputElement>(null)
  const list = bot().guildEmojis(d.id)
  const can = d.caps.expressions
  const add = (image: string, file: File): void => {
    const name = file.name.replace(/\.\w+$/, '').replace(/\W+/g, '_').slice(0, 32).padEnd(2, '_')
    void run(bot().addEmoji(d.id, name, image), t('Emoji added'))
  }
  return (
    <>
      <h2>{t('Emoji')}</h2>
      <p className="muted">{t('The file name becomes the emoji name. 256 KB at most.')}</p>
      {!can && <p className="notice warn">{t('The bot is missing the Manage Expressions permission.')}</p>}
      <input ref={input} type="file" accept={IMAGES} hidden onChange={(e) => readImage(e.target, add, toast, 256)} />
      <button className="btn primary" disabled={!can} onClick={() => input.current?.click()}>{t('Add an emoji')}</button>
      {!list.length && <p className="empty-note">{t('No custom emoji yet.')}</p>}
      <div className="emoji-admin">
        {list.map((e) => (
          <div key={e.id}>
            <img src={emojiUrl(e.id, e.animated, 64)} alt="" /><span className="ellipsis">:{e.name}:</span>
            <button className="icon-btn" disabled={!can} aria-label={t('Delete {name}', { name: e.name })} onClick={async () => { if (await ask({ title: t('Delete {name}', { name: e.name }), body: t('It will disappear from old messages too.'), action: t('Delete') })) void run(bot().removeEmoji(d.id, e.id), t('Emoji deleted')) }}><Trash size={16} /></button>
          </div>
        ))}
      </div>
    </>
  )
}

const ACTIONS: Record<number, string> = {
  1: 'Changed the server', 10: 'Created a channel', 11: 'Changed a channel', 12: 'Deleted a channel', 13: 'Changed permissions', 14: 'Changed permissions', 15: 'Changed permissions',
  20: 'Kicked', 21: 'Removed inactive members', 22: 'Banned', 23: 'Lifted a ban', 24: 'Changed a member', 25: 'Changed roles', 26: 'Moved a member', 27: 'Disconnected a member', 28: 'Added a bot',
  30: 'Created a role', 31: 'Changed a role', 32: 'Deleted a role', 40: 'Created an invite', 42: 'Deleted an invite', 50: 'Created a webhook', 51: 'Changed a webhook', 52: 'Deleted a webhook',
  60: 'Added an emoji', 61: 'Changed an emoji', 62: 'Deleted an emoji', 72: 'Deleted messages', 73: 'Cleaned up messages', 74: 'Pinned a message', 75: 'Unpinned a message',
  140: 'Added a protection rule', 141: 'Changed a protection rule', 142: 'Deleted a protection rule', 143: 'Blocked a message'
}

export function AuditLog() {
  const d = useStore((s) => s.serverDetail)!
  const [list] = useList(() => (d.caps.auditLog ? bot().auditLog(d.id) : Promise.resolve([])))
  return (
    <>
      <h2>{t('Audit log')}</h2>
      <p className="muted">{t('Who did what, most recent first.')}</p>
      {!d.caps.auditLog && <p className="notice warn">{t('The bot is missing the View Audit Log permission.')}</p>}
      {!!list && !list.length && d.caps.auditLog && <p className="empty-note">{t('Nothing here yet.')}</p>}
      {!list ? <span className="spinner" /> : (
        <ul className="facts">
          {list.map((e) => (
            <li key={e.id}>
              <span className="who"><span><b>{e.by}</b> {t(ACTIONS[e.action] ?? 'Other action').toLowerCase()}{e.target && e.target !== e.by && <> · {e.target}</>}{e.reason && <small>{e.reason}</small>}</span></span>
              <time className="muted">{new Date(e.at).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })}</time>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export function Templates() {
  const d = useStore((s) => s.serverDetail)!
  const ask = useStore((s) => s.ask)
  const [open, setOpen] = useState('')
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const can = d.caps.manageChannels && d.caps.manageRoles
  const apply = async (tpl: ServerTemplate): Promise<void> => {
    if (!(await ask({ title: t('Add “{name}”', { name: tpl.name }), body: t('The missing channels and roles will be created on {name}. Nothing already there is changed or deleted.', { name: d.name }), action: t('Add'), safe: true }))) return
    setProgress([0, 1])
    await act(bot().applyTemplate(d.id, tpl, (done, total) => setProgress([done, total])), t('Your server is ready'))
    setProgress(null)
  }
  return (
    <>
      <h2>{t('Templates')}</h2>
      <p className="muted">{t('Set up a whole server in one click.')}</p>
      {!can && <p className="notice warn">{t('The bot needs the Manage Channels and Manage Roles permissions.')}</p>}
      {progress && <div className="progress" role="progressbar" aria-valuenow={progress[0]} aria-valuemax={progress[1]}><i style={{ width: (progress[0] / progress[1]) * 100 + '%' }} /></div>}
      <div className="templates">
        {templates().map((tpl) => (
          <section key={tpl.id}>
            <header>
              <button className="template-name" aria-expanded={open === tpl.id} onClick={() => setOpen(open === tpl.id ? '' : tpl.id)}><b>{tpl.name}</b><small>{tpl.about}</small></button>
              <button className="btn primary" disabled={!can || !!progress} onClick={() => apply(tpl)}>{t('Add')}</button>
            </header>
            {open === tpl.id && (
              <div className="template-body">
                {tpl.categories.map((c) => <div key={c.name}><b>{c.name}{c.private ? ' · ' + t('Private') : ''}</b>{c.channels.map((x) => <span key={x.name}><ChannelIcon type={x.kind === 'category' ? 'text' : x.kind} size={15} /> {x.name}</span>)}</div>)}
                <div><b>{t('Roles')}</b>{tpl.roles.map((r) => <span key={r.name} className="role plain"><i style={{ background: '#' + r.color.toString(16).padStart(6, '0') }} />{r.name}</span>)}</div>
              </div>
            )}
          </section>
        ))}
      </div>
    </>
  )
}
