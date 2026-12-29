import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useEscape } from '../escape'
import { RELEASES } from '../changelog'
import { APP_NAME, APP_VERSION } from '../config'
import { isWindows, PC_APP, tellPC } from '../desktop'
import { locale, t } from '../i18n'
import { notifyPermission, systemNotification, ping, TONES } from '../notify'
import { eraseEverything } from '../storage'
import { bot, presencePayload, streamUrl, useStore } from '../store'
import { DUOS, THEMES } from '../theme'
import { takeWall } from '../wall'
import { isMuted } from '../rules'
import type { Language, NotificationMode, Settings as SettingsType } from '../types'
import { applyUpdate, lookForUpdate, notesOf } from '../updates'
import { InstallGuide, LegalText } from './AppDialogs'
import Avatar from './Avatar'
import Extensions from './Extensions'
import { Close, Picture } from './icons'
import { useTabInView } from './Overlays'
import { STATUSES } from './SelfProfile'
import StreamFields from './StreamFields'
import { VoiceSettings } from './Voice'

const TABS = [['account', 'Account'], ['appearance', 'Appearance'], ['extensions', 'Plugins'], ['notifications', 'Notifications'], ['voice', 'Voice'], ['presence', 'Bot status'], ['news', 'Updates'], ['app', 'Application'], ['legal', 'Terms and privacy'], ['advanced', 'Advanced']] as const
const ACTIVITIES: [number, string][] = [[0, 'Playing'], [2, 'Listening to'], [3, 'Watching'], [5, 'Competing in'], [4, 'Custom status']]

type Tab = (typeof TABS)[number][0]
let wanted: Tab | null = null

/** Opens the settings on one of their pages. */
export function openSettings(tab: Tab): void {
  wanted = tab
  useStore.getState().show('settings')
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle-row">
      <span><b>{label}</b><small>{hint}</small></span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

/** What only the Windows app can do. */
function PCOptions() {
  const [pc, setPC] = useState(PC_APP!)
  const set = (change: { startup?: boolean; tray?: boolean }): void => { setPC({ ...pc, ...change }); tellPC({ do: 'set', ...change }) }
  return (
    <>
      <Toggle label={t('Start with Windows')} hint={t('CtrLbot opens by itself, next to the clock.')} on={pc.startup} onChange={(startup) => set({ startup })} />
      <Toggle label={t('Stay open when I close the window')} hint={t('The bot stays connected and notifies you. To really close it: right-click the icon next to the clock, then Quit.')} on={pc.tray} onChange={(tray) => set({ tray })} />
      <p className="muted">{t('Windows app V{v}', { v: pc.version })}</p>
    </>
  )
}

function Updates() {
  const update = useStore((x) => x.update)
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<string | null>(null)
  const search = async (): Promise<void> => {
    setBusy(true)
    const r = await lookForUpdate()
    setBusy(false)
    setFound(r === null ? t('The site cannot be reached. Try again in a moment.') : r ? null : t('You have the latest version.'))
  }
  return (
    <>
      <h2>{t('Updates')}</h2>
      {update ? (
        <section className="update-card ready">
          <h3>{t('V{v} is ready', { v: update.version })}</h3>
          <ul className="news">{notesOf(update).map((n) => <li key={n}>{n}</li>)}</ul>
          <button className="btn primary" disabled={busy} onClick={() => { setBusy(true); void applyUpdate(update.version) }}>{busy ? <span className="spinner" /> : t('Update now')}</button>
        </section>
      ) : (
        <section className="update-card">
          <span><b>{APP_NAME} V{APP_VERSION}</b><small>{found ?? t('Installed version')}</small></span>
          {(!PC_APP || PC_APP.updates) && <button className="btn" disabled={busy} onClick={search}>{busy ? <span className="spinner" /> : t('Check for updates')}</button>}
        </section>
      )}
      {PC_APP && !PC_APP.updates && <p className="notice">{t(PC_APP.store ? 'The Microsoft Store updates CtrLbot by itself.' : 'To update, open the new CtrLbot-Setup: it installs over this version.')}</p>}
      <p className="muted">{t('An update never erases anything: bot status, saved bots, themes, modules, conversations, unsent messages and the open channel stay as they are.')}</p>
      <h3>{t('History')}</h3>
      {RELEASES.map((r) => (
        <section key={r.version} className="release">
          <h3>V{r.version} <small className="muted">{new Date(r.date).toLocaleDateString(locale(), { dateStyle: 'long' })}</small></h3>
          <ul className="news">{notesOf(r).map((n) => <li key={n}>{n}</li>)}</ul>
        </section>
      ))}
    </>
  )
}

const PLACES: [SettingsType['cardPlace'], string][] = [['top', 'At the top'], ['right', 'Top right'], ['bottom', 'Bottom right']]
const SECONDS: [number, string][] = [[3, '3 seconds'], [5, '5 seconds'], [10, '10 seconds'], [30, '30 seconds'], [0, 'Until I close it']]

/** How the cards look and sound, and who or what is heard. */
function CardOptions() {
  const s = useStore((x) => x.settings)
  const names = useStore((x) => x.guilds)
  const dms = useStore((x) => x.dms)
  const { apply, mute, setLevel, ignore } = useStore.getState()
  const [word, setWord] = useState('')
  const nameOf = (id: string): string => names.find((g) => g.id === id)?.name ?? names.flatMap((g) => g.categories.flatMap((c) => c.channels.flatMap((ch) => [ch, ...ch.threads]))).find((c) => c.id === id)?.name ?? dms.find((d) => d.channelId === id)?.name ?? t('Unknown channel')
  const special = [...new Set([...s.mutedChannels, ...Object.keys(s.mutedUntil).filter((id) => s.mutedUntil[id] > Date.now()), ...Object.keys(s.levels)])]
  const LEVEL = { all: 'Every message', pings: 'Mentions only', none: 'Nothing' }
  const add = (e: FormEvent): void => {
    e.preventDefault()
    const value = word.trim()
    if (value && !s.keywords.includes(value)) apply({ keywords: [...s.keywords, value].slice(0, 50) })
    setWord('')
  }
  const attempt = (): void => useStore.setState({ cards: [{ id: '0', channelId: 'test', guildId: 'test', where: t('Example'), author: APP_NAME, avatar: './icon-192.png', text: t('This is what a notification looks like. Close it with the cross, or slide it away on a phone.'), at: Date.now(), read: false, count: 1 }] })
  return (
    <>
      <h3>{t('Inside the app')}</h3>
      <Toggle label={t('Cards')} hint={t('A card shows up when a message arrives in another conversation.')} on={s.inApp} onChange={(v) => apply({ inApp: v })} />
      {s.inApp && (
        <>
          <label className="setting"><span>{t('Place')}</span><select className="input" value={s.cardPlace} onChange={(e) => apply({ cardPlace: e.target.value as SettingsType['cardPlace'] })}>{PLACES.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}</select></label>
          <label className="setting"><span>{t('Stays for')}</span><select className="input" value={s.cardSeconds} onChange={(e) => apply({ cardSeconds: Number(e.target.value) })}>{SECONDS.map(([n, label]) => <option key={n} value={n}>{t(label)}</option>)}</select></label>
          <button className="btn" onClick={attempt}>{t('See a card')}</button>
        </>
      )}
      <Toggle label={t('Sound')} hint={t('A short chime with each notification.')} on={s.sound} onChange={(v) => { apply({ sound: v }); if (v) ping(s.tone, s.volume) }} />
      {s.sound && (
        <>
          <label className="setting"><span>{t('Ringtone')}</span><select className="input" value={s.tone} onChange={(e) => { apply({ tone: e.target.value }); ping(e.target.value, s.volume) }}>{Object.entries(TONES).map(([id, { label }]) => <option key={id} value={id}>{t(label)}</option>)}</select></label>
          <label className="setting"><span>{t('Volume: {n} %', { n: s.volume })}</span><input className="range" type="range" min={10} max={100} step={10} value={s.volume} onChange={(e) => apply({ volume: Number(e.target.value) })} onPointerUp={() => ping(s.tone, useStore.getState().settings.volume)} /></label>
        </>
      )}
      <h3>{t('Privacy and quiet')}</h3>
      <Toggle label={t('Hide the text')} hint={t('Notifications say who writes, not what.')} on={s.hideText} onChange={(v) => apply({ hideText: v })} />
      <Toggle label={t('Read on one device, read on all')} hint={t('What you read on the PC clears the notification on the phone, and the other way round. Turn it on on each device. The bot keeps one silent message in its conversation with you for that.')} on={s.sync} onChange={(v) => apply({ sync: v })} />
      <Toggle label={t('Quiet in “Do not disturb”')} hint={t('No card, sound or system notification while the bot has this status. They still go in the list.')} on={s.quietDnd} onChange={(v) => apply({ quietDnd: v })} />
      <Toggle label={t('@everyone and roles')} hint={t('Count them as mentions of the bot.')} on={s.pingEveryone} onChange={(v) => apply({ pingEveryone: v })} />
      <h3>{t('Words to watch')}</h3>
      <p className="muted">{t('A message with one of these words notifies you like a mention.')}</p>
      <form className="field-row" onSubmit={add}><input className="input" value={word} maxLength={60} onChange={(e) => setWord(e.target.value)} placeholder={t('For example: help')} aria-label={t('Words to watch')} /><button className="btn" disabled={!word.trim()}>{t('Add')}</button></form>
      {s.keywords.length > 0 && <div className="chips">{s.keywords.map((k) => <button key={k} className="chip-btn" onClick={() => apply({ keywords: s.keywords.filter((x) => x !== k) })} title={t('Remove')}>{k} <Close size={13} /></button>)}</div>}
      <h3>{t('Servers and channels with their own choice')}</h3>
      {!special.length && <p className="muted">{t('None. Right-click a server, a channel or a conversation, or press and hold it, then choose Notifications.')}</p>}
      <ul className="facts">{special.map((id) => <li key={id}><span className="ellipsis">{nameOf(id)}</span><span className="row-tools"><small className="muted">{isMuted(s, id) ? t('Muted') : t(LEVEL[s.levels[id]])}</small><button className="icon-btn" onClick={() => { mute(id, 0); setLevel(id, null) }} aria-label={t('Remove')} title={t('Remove')}><Close size={15} /></button></span></li>)}</ul>
      {Object.keys(s.ignored).length > 0 && (
        <>
          <h3>{t('People you ignore')}</h3>
          <ul className="facts">{Object.entries(s.ignored).map(([id, name]) => <li key={id}><span className="ellipsis">{name}</span><button className="icon-btn" onClick={() => ignore(id, null)} aria-label={t('Remove')} title={t('Remove')}><Close size={15} /></button></li>)}</ul>
        </>
      )}
      <h3>{t('Outside the app')}</h3>
    </>
  )
}

/** The picture behind the glass. */
function Backdrop() {
  const s = useStore((x) => x.settings)
  const { apply, toast } = useStore.getState()
  const [busy, setBusy] = useState(false)
  const choose = async (file?: File): Promise<void> => {
    if (!file) return
    setBusy(true)
    const kept = await takeWall(file).catch(() => false)
    setBusy(false)
    // Darker at first, so that the text stays readable on any picture.
    if (kept) apply({ wall: 'own', wallAt: Date.now(), ...(s.wall === 'own' ? {} : { fog: Math.max(s.fog, 62) }) })
    else toast(t('This picture can’t be read. Try a JPG, PNG or WebP.'), 'error')
  }
  const slider = (label: string, key: 'wallShow' | 'fog' | 'blur', min: number, max: number): ReactNode => (
    <label className="setting"><span>{label}</span><input className="range" type="range" min={min} max={max} value={s[key]} onChange={(e) => apply({ [key]: Number(e.target.value) })} /></label>
  )
  return (
    <>
      <h3>{t('Background')}</h3>
          <div className="swatches walls">
            <button className={'swatch' + (s.wall === 'logo' ? ' active' : '')} onClick={() => apply({ wall: 'logo' })}><span className="wall-logo" />{t('CtrLbot logo')}</button>
            <label className={'swatch' + (s.wall === 'own' ? ' active' : '')}>
              <input type="file" accept="image/*" disabled={busy} onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = '' }} />
              <span className={s.wall === 'own' ? 'wall-own' : 'wall-add'}>{busy ? <i className="spinner" /> : s.wall !== 'own' && <Picture size={24} />}</span>{s.wall === 'own' ? t('Change my picture') : t('My picture')}
            </label>
            <button className={'swatch' + (s.wall === 'none' ? ' active' : '')} onClick={() => apply({ wall: 'none' })}><span className="wall-none" />{t('Plain')}</button>
            {PC_APP?.glass && <button className={'swatch' + (s.wall === 'desk' ? ' active' : '')} onClick={() => apply({ wall: 'desk' })}><span className="wall-desk" />{t('See through')}</button>}
          </div>
          <p className="muted">{s.wall === 'desk' ? t('Clear glass: your desktop shows through the panes. What is behind is only shown, never kept nor sent.') : t('Your picture stays on this device.')}</p>
          {(s.wall === 'logo' || s.wall === 'own') && slider(t('Visibility of the picture'), 'wallShow', 5, 100)}
          {slider(t('Tint of the glass'), 'fog', 15, 95)}
          {slider(t('Blur of the glass'), 'blur', 0, 30)}
    </>
  )
}

export default function Settings() {
  const s = useStore((x) => x.settings)
  const user = useStore((x) => x.user)!
  const missing = useStore((x) => x.missing)
  const update = useStore((x) => x.update)
  const apply = useStore((x) => x.apply)
  const show = useStore((x) => x.show)
  const logout = useStore((x) => x.logout)
  const toast = useStore((x) => x.toast)
  const ask = useStore((x) => x.ask)
  const [tab, setTab] = useState<Tab>(wanted ?? (useStore.getState().update ? 'news' : 'account'))
  useEffect(() => { wanted = null }, [])
  const nav = useTabInView(tab)
  const [status, setStatus] = useState(s.presenceStatus)
  const [type, setType] = useState(s.presenceType)
  const [text, setText] = useState(s.presenceText)
  const [url, setUrl] = useState(s.streamUrl)
  const [title, setTitle] = useState(s.streamTitle)
  const streaming = status === 'streaming'
  const [permission, setPermission] = useState(notifyPermission)
  useEscape(() => show(null))

  const savePresence = (): void => {
    apply({ presenceStatus: status, presenceType: type, presenceText: text.trim(), ...(streaming ? { streamTitle: title.trim(), streamUrl: streamUrl(url) } : {}) })
    bot().setPresence(presencePayload(useStore.getState().settings))
    toast(t('Status updated'), 'success')
  }
  const intents: [string, boolean][] = [[t('Presence'), missing.presences], [t('Server Members'), missing.members], [t('Message Content'), missing.content]]

  return (
    <div className="page">
      <nav className="page-nav" ref={nav}>
        <h1>{t('Settings')}</h1>
        {TABS.map(([id, label]) => <button key={id} className={'row' + (tab === id ? ' active' : '')} onClick={() => setTab(id)}>{t(label)}{id === 'news' && update && <span className="dot" />}</button>)}
        <button className="row danger" onClick={logout}>{t('Log out')}</button>
      </nav>
      <div className="page-body">
        <button className="icon-btn page-close" onClick={() => show(null)} aria-label={t('Close')}><Close /></button>
        <div className="page-inner">
          {tab === 'account' && (
            <>
              <h2>{t('Account')}</h2>
              <div className="account">
                <Avatar of={user} size={72} />
                <span><b>{user.name}</b><small>ID {user.id}</small><small>{t('{n} servers', { n: user.guildCount })}</small></span>
                <button className="btn" onClick={() => show('editProfile')}>{t('Edit')}</button>
              </div>
              <h3>{t('Intents')}</h3>
              <p className="muted">{t('Without them, Discord hides part of the information. They are turned on in the Developer Portal, Bot tab.')}</p>
              <ul className="facts">{intents.map(([label, off]) => <li key={label}>{label}<span className={off ? 'no' : 'yes'}>{off ? t('Off') : t('On')}</span></li>)}</ul>
            </>
          )}

          {tab === 'appearance' && (
            <>
              <h2>{t('Appearance')}</h2>
              <h3>{t('Theme')}</h3>
              <div className="swatches">
                {[...Object.keys(THEMES), 'sync'].map((id) => {
                  const { label, colors, lights } = THEMES[id] ?? { ...THEMES.dark, label: 'System' }
                  return (
                    <button key={id} className={'swatch' + (s.theme === id && !s.colorTheme ? ' active' : '')} onClick={() => apply({ theme: id, colorTheme: '' })}>
                      <span style={{ background: id === 'sync' ? `linear-gradient(120deg, ${THEMES.light.colors.bg} 50%, ${THEMES.dark.colors.bg} 50%)` : `radial-gradient(90% 120% at 0 0, ${lights?.[0] ?? colors.accent}, transparent), radial-gradient(90% 120% at 100% 100%, ${lights?.[1] ?? '#fff'}, transparent), ${colors.bg}` }} />
                      {t(label)}
                    </button>
                  )
                })}
              </div>
              <Backdrop />
              <h3>{t('Colour themes')}</h3>
              <div className="colors">
                {[...DUOS].map(([name, { tint, accent }]) => <button key={name} title={name} aria-label={name} className={s.colorTheme === name ? 'active' : ''} style={{ background: `linear-gradient(135deg, ${tint}, ${accent})` }} onClick={() => apply({ colorTheme: name })} />)}
              </div>
              <h3>{t('Accent colour')}</h3>
              <div className="field-row fit">
                <input type="color" value={s.accent || (THEMES[s.theme] ?? THEMES.dark).colors.accent} onChange={(e) => apply({ accent: e.target.value, colorTheme: '' })} aria-label={t('Accent colour')} />
                <button className="btn" disabled={!s.accent} onClick={() => apply({ accent: '' })}>{t('Reset')}</button>
              </div>
              <h3>{t('Language')}</h3>
              <select className="input" value={s.language} onChange={(e) => apply({ language: e.target.value as Language })}>
                <option value="auto">{t('Same as the browser')}</option>
                <option value="fr">Français</option>
                <option value="en">English</option>
              </select>
              <Toggle label={t('Compact messages')} hint={t('Smaller text and less space between lines.')} on={s.compactMessages} onChange={(v) => apply({ compactMessages: v })} />
              <Toggle label={t('Spellcheck')} hint={t('Underline mistakes while you type.')} on={s.spellcheck} onChange={(v) => apply({ spellcheck: v })} />
            </>
          )}

          {tab === 'notifications' && (
            <>
              <h2>{t('Notifications')}</h2>
              {permission !== 'granted' && (
                <div className="notice">
                  {permission === 'denied' ? t('Notifications are blocked for this site. Allow them in your browser settings.') : t('Your browser has to allow notifications first.')}
                  {permission === 'default' && <button className="btn small primary" onClick={async () => setPermission(await Notification.requestPermission())}>{t('Allow')}</button>}
                </div>
              )}
              {([['all', 'Every message'], ['pings', 'Mentions and direct messages only'], ['none', 'Nothing']] as [NotificationMode, string][]).map(([id, label]) => (
                <label key={id} className="radio"><input type="radio" name="notif" checked={s.notificationMode === id} onChange={() => apply({ notificationMode: id })} /> {t(label)}</label>
              ))}
              <Toggle label={t('Red number on every message')} hint={t('Off: only for mentions and direct messages.')} on={s.countAll} onChange={(v) => apply({ countAll: v })} />
              <CardOptions />
              <button className="btn" onClick={() => { ping(s.tone, s.volume); if (permission === 'granted') void systemNotification(APP_NAME, t('Notifications work.'), './icon-192.png', 'test', () => {}); else toast(t('Allow notifications first.')) }}>{t('Try a notification')}</button>
              <p className="muted">{t('They arrive while CtrLbot is open, even behind another window. When a phone closes or freezes the app, they stop, and what you missed shows as a red number when you come back. Notifying a closed app would require keeping your token on a server, which we refuse to do.')}</p>
            </>
          )}

          {tab === 'voice' && <VoiceSettings Toggle={Toggle} />}

          {tab === 'extensions' && <Extensions />}

          {tab === 'presence' && (
            <>
              <h2>{t('Bot status')}</h2>
              <p className="muted">{t('What everyone sees under the bot’s name. If the bot also runs elsewhere, its own status can take over.')}</p>
              <h3>{t('Availability')}</h3>
              <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>{STATUSES.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}</select>
              <h3>{streaming ? t('Streaming') : t('Activity')}</h3>
              {streaming ? <div className="stream-form"><StreamFields title={title} url={url} onTitle={setTitle} onUrl={setUrl} /></div> : <div className="field-row">
                <select className="input auto" value={type} onChange={(e) => setType(Number(e.target.value))} aria-label={t('Activity type')}>{ACTIVITIES.map(([id, label]) => <option key={id} value={id}>{t(label)}</option>)}</select>
                <input className="input" value={text} maxLength={128} onChange={(e) => setText(e.target.value)} placeholder={t('Leave empty for none')} aria-label={t('Activity')} />
              </div>}
              <button className="btn primary" disabled={streaming && !streamUrl(url)} onClick={savePresence}>{t('Save')}</button>
            </>
          )}

          {tab === 'app' && (
            <>
              <h2>{t('Application')}</h2>
              {PC_APP ? <PCOptions /> : <><p className="muted">{isWindows() ? t('CtrLbot in its own window, with the same functions and the same updates as here.') : t('CtrLbot on your home screen: full screen, its own icon, and notifications on iPhone.')}</p><InstallGuide /></>}
            </>
          )}

          {tab === 'news' && <Updates />}

          {tab === 'legal' && <><h2>{t('Terms and privacy')}</h2><LegalText /></>}

          {tab === 'advanced' && (
            <>
              <h2>{t('Advanced')}</h2>
              <h3>{t('Messages loaded at a time: {n}', { n: s.historyLimit })}</h3>
              <input className="range" type="range" min={20} max={100} step={10} value={s.historyLimit} onChange={(e) => apply({ historyLimit: Number(e.target.value) })} aria-label={t('Messages loaded at a time: {n}', { n: s.historyLimit })} />
              <h3>{t('Data on this device')}</h3>
              <p className="muted">{PC_APP ? t('Your settings, bots and tokens stay on this PC. Saved tokens are encrypted and only sent to Discord.') : t('Your settings, bots and tokens stay in this browser, on this computer. Saved tokens are encrypted. They only pass through this site on their way to Discord, and it keeps no copy.')}</p>
              <button
                className="btn danger"
                onClick={async () => {
                  if (!(await ask({ title: t('Erase local data'), body: t('Saved bots and settings will be removed from this browser. Nothing changes on Discord.'), action: t('Erase') }))) return
                  useStore.getState().leaveToLogin()
                  eraseEverything()
                  location.reload()
                }}
              >{t('Erase local data')}</button>
              <h3>{t('About')}</h3>
              <p className="muted">{APP_NAME} {APP_VERSION}</p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
