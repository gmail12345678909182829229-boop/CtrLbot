import { useEffect, useState } from 'react'
import { explain } from '../discord/bot'
import { t } from '../i18n'
import { loadVoiceReport } from '../storage'
import { canShare, screenFilm, screenPicture, type Film } from '../share'
import { bot, useStore, voice } from '../store'
import { touchOnly } from '../touch'
import type { ChannelInfo, Talker } from '../types'
import { canChooseOutput, canSetVolume } from '../voice/support'
import Avatar from './Avatar'
import { Camera, HangUp, Headphones, HeadphonesOff, Lock, Mic, MicOff, Picture, Play, Screen, Speaker } from './icons'
import { menuAt } from './Overlays'

const useVoice = () => useStore((s) => s.voice)
const useRoom = (id: string | undefined): ChannelInfo | undefined =>
  useStore((s) => s.guilds.flatMap((g) => g.categories).flatMap((c) => c.channels).find((c) => c.id === id))
const useTalking = (id: string): boolean => useStore((s) => s.talking.includes(id))

function Since({ at }: { at: number }) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  const s = Math.max(0, Math.floor((Date.now() - at) / 1000))
  const two = (n: number): string => String(n).padStart(2, '0')
  return <>{s >= 3600 && Math.floor(s / 3600) + ':'}{two(Math.floor(s / 60) % 60)}:{two(s % 60)}</>
}

const stateText = (state: 'joining' | 'on' | 'again'): string => (state === 'on' ? t('In voice') : state === 'joining' ? t('Connecting…') : t('Reconnecting…'))

function Buttons({ children }: { children?: React.ReactNode }) {
  const v = useVoice()
  if (!v) return null
  const shut = v.muted || v.deaf || !!v.silent
  const mic = v.silent === 'rights' ? t('The bot is not allowed to speak here') : shut ? t('Turn the microphone on') : t('Turn the microphone off')
  const ears = v.deaf ? t('Listen again') : t('Stop listening')
  return (
    <>
      <button className={'icon-btn' + (shut ? ' off' : '')} disabled={v.silent === 'rights'} aria-pressed={shut} onClick={() => voice.mute(v.silent === 'mic' ? false : !(v.muted || v.deaf))} aria-label={mic} title={mic}>{shut ? <MicOff /> : <Mic />}</button>
      <button className={'icon-btn' + (v.deaf ? ' off' : '')} aria-pressed={v.deaf} onClick={() => voice.deafen(!v.deaf)} aria-label={ears} title={ears}>{v.deaf ? <HeadphonesOff /> : <Headphones />}</button>
      {children}
      <button className="icon-btn hang" onClick={() => voice.leave()} aria-label={t('Leave voice')} title={t('Leave voice')}><HangUp /></button>
    </>
  )
}

/** Above the bot's name, while it is in a call. */
export function VoiceBar() {
  const v = useVoice()
  const room = useRoom(v?.channelId)
  const server = useStore((s) => s.guilds.find((g) => g.id === v?.guildId)?.name)
  if (!v) return null
  return (
    <div className="voice-bar">
      <button className="voice-where" onClick={() => useStore.getState().goTo(v.channelId)} title={t('Open the channel')}>
        <b className={v.state === 'on' ? 'good' : 'warn-text'}>{v.state === 'on' && v.ping ? t('In voice, {n} ms', { n: v.ping }) : stateText(v.state)}{v.secure && v.state === 'on' && <Lock size={13} />}</b>
        <small className="ellipsis">{room?.name} · {server}</small>
      </button>
      <span className="voice-tools"><Buttons /></span>
    </div>
  )
}

/** On a phone, where the sidebar is hidden. */
export function VoiceStrip() {
  const v = useVoice()
  const room = useRoom(v?.channelId)
  const here = useStore((s) => s.channel?.channelId === v?.channelId)
  if (!v || here) return null
  return (
    <div className="voice-strip">
      <button className="voice-where" onClick={() => void useStore.getState().openChannel(v.channelId)}><Speaker size={16} /><span className="ellipsis">{room?.name}</span></button>
      <Buttons />
    </div>
  )
}

export function VoiceMarks({ of }: { of: Talker }) {
  return <>{of.live && <span className="live">{t('LIVE')}</span>}{of.camera && <Camera size={15} />}{of.muted && <MicOff size={15} />}{of.deaf && <HeadphonesOff size={15} />}</>
}

function Tile({ p }: { p: Talker }) {
  const talking = useTalking(p.id)
  return (
    <button className={'voice-tile' + (talking ? ' talking' : '')} onClick={() => void useStore.getState().openProfile(p.id)} onContextMenu={menuAt((at) => ({ sideMenu: { ...at, kind: 'member', id: p.id, name: p.name } }))}>
      <Avatar of={p} size={56} />
      <span className="ellipsis">{p.name}</span>
      {(p.muted || p.deaf || p.live || p.camera) && <span className="voice-marks"><VoiceMarks of={p} /></span>}
    </button>
  )
}

export function VoiceMember({ p }: { p: Talker }) {
  const talking = useTalking(p.id)
  return (
    <button className={'row voice-member' + (talking ? ' talking' : '')} onClick={() => void useStore.getState().openProfile(p.id)} onContextMenu={menuAt((at) => ({ sideMenu: { ...at, kind: 'member', id: p.id, name: p.name } }))}>
      <Avatar of={p} size={22} /><span className="ellipsis">{p.name}</span><VoiceMarks of={p} />
    </button>
  )
}

/** The sound of the PC in the call, and pictures or recordings in the messages. */
function Share({ channelId }: { channelId: string }) {
  const on = useStore((s) => !!s.voice?.sharing)
  const max = useStore((s) => s.channel?.maxFileBytes ?? 10_000_000)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [film, setFilm] = useState<(Film & { at: number }) | null>(null)
  if (!canShare()) return null
  const work = async (make: () => Promise<unknown>): Promise<void> => {
    setOpen(false)
    setBusy(true)
    try {
      await make()
    } catch (e) {
      useStore.getState().toast(explain(e), 'error')
    }
    setBusy(false)
    setFilm(null)
  }
  const send = (file: File): Promise<boolean> => useStore.getState().run(bot().send(channelId, '', { files: [file] }))
  const picture = async (): Promise<void> => {
    const file = await screenPicture(max)
    if (file) await send(file)
  }
  const record = async (): Promise<void> => {
    const f = await screenFilm(max, send)
    if (f) setFilm({ ...f, at: Date.now() })
    await f?.done
  }
  if (film) return <button className="btn small film" onClick={film.stop}><i /> <Since at={film.at} /> — {t('Stop and send')}</button>
  return (
    <span className="anchor">
      <button className={'icon-btn' + (on ? ' sharing' : '')} disabled={busy} aria-expanded={open} onClick={() => setOpen(!open)} aria-label={t('Share')} title={t('Share')}>{busy ? <span className="spinner" /> : <Screen />}</button>
      {open && (
        <>
          <div className="pop-back" onClick={() => setOpen(false)} />
          <div className="popover share-menu" role="menu">
            <button role="menuitem" className="menu-item" onClick={() => { setOpen(false); void voice.share() }}><Speaker size={18} /> {on ? t('Stop the sound of my PC') : t('Sound of my PC')}</button>
            <button role="menuitem" className="menu-item" onClick={() => void work(picture)}><Picture size={18} /> {t('Picture of my screen')}</button>
            <button role="menuitem" className="menu-item" onClick={() => void work(record)}><Play size={18} /> {t('Record my screen')}</button>
          </div>
        </>
      )}
    </span>
  )
}

/** Who is in the open voice channel, above its messages. */
export function VoicePanel({ guildId, channelId, waiting }: { guildId: string; channelId: string; waiting?: string }) {
  const v = useVoice()
  const room = useRoom(channelId)
  const hold = useStore((s) => s.settings.pushToTalk)
  const key = useStore((s) => s.settings.talkKey)
  const people = room?.voiceMembers ?? []
  const inside = v?.channelId === channelId
  return (
    <section className="voice-panel" aria-label={t('Voice')}>
      {people.length > 0 ? <div className="voice-tiles">{people.map((p) => <Tile key={p.id} p={p} />)}</div> : <p className="muted">{t('Nobody here yet.')}</p>}
      {inside ? (
        <>
          <p className="voice-state"><b className={v.state === 'on' ? 'good' : 'warn-text'}>{stateText(v.state)}</b>{v.state === 'on' && <> <Since at={v.since} />{v.secure && <span className="muted"><Lock size={13} /> {t('encrypted end to end')}</span>}</>}</p>
          {waiting && v.state === 'on' && people.length < 2 && <p className="muted">{t('Waiting for {name}…', { name: waiting })}</p>}
          {v.silent && <p className="muted">{v.silent === 'rights' ? t('Listening only: the bot is not allowed to speak here.') : t('Listening only: no microphone.')}</p>}
          {hold && !v.silent && (touchOnly()
            ? <button className="btn voice-hold" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); voice.hold(true) }} onPointerUp={() => voice.hold(false)} onPointerCancel={() => voice.hold(false)} onContextMenu={(e) => e.preventDefault()}>{t('Hold to talk')}</button>
            : <p className="muted">{t('Hold {key} to talk.', { key: keyName(key) })}</p>)}
          {v.sharing && <p className="good">{t('Everyone hears the sound of your PC.')}</p>}
          <div className="voice-tools"><Buttons><Share channelId={channelId} /></Buttons></div>
        </>
      ) : (
        <button className="btn primary" onClick={() => void voice.join(guildId, channelId)}><Speaker size={18} /> {t('Join voice')}</button>
      )}
    </section>
  )
}

/** In the profile of someone who is in the same call. */
export function PersonVolume({ id }: { id: string }) {
  const v = useVoice()
  const room = useRoom(v?.channelId)
  const volume = useStore((s) => s.settings.volumes[id] ?? 100)
  const self = useStore((s) => s.user?.id === id)
  const [works] = useState(canSetVolume)
  if (!works || self || !room?.voiceMembers.some((p) => p.id === id)) return null
  const change = (n: number): void => {
    const { settings, apply } = useStore.getState()
    const { [id]: _, ...rest } = settings.volumes
    apply({ volumes: n === 100 ? rest : { ...rest, [id]: n } })
  }
  return (
    <>
      <h3>{t('Volume in voice: {n} %', { n: volume })}</h3>
      <input className="range" type="range" min={0} max={100} step={5} value={volume} onChange={(e) => change(Number(e.target.value))} aria-label={t('Volume in voice: {n} %', { n: volume })} />
    </>
  )
}

const keyName = (code: string): string => (code === 'Space' ? t('Space') : code.replace(/^(Key|Digit)/, ''))

export function VoiceSettings({ Toggle }: { Toggle: (p: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) => React.ReactNode }) {
  const s = useStore((x) => x.settings)
  const { apply, toast } = useStore.getState()
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [waiting, setWaiting] = useState(false)
  const [works] = useState(canSetVolume)
  const inCall = useStore((x) => !!x.voice)
  const media = navigator.mediaDevices as MediaDevices | undefined

  useEffect(() => {
    if (!media) return
    const load = (): void => void media.enumerateDevices().then(setDevices, () => {})
    load()
    media.addEventListener('devicechange', load)
    return () => media.removeEventListener('devicechange', load)
  }, [media])

  useEffect(() => {
    if (!waiting) return
    const take = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      if (e.code !== 'Escape') apply({ talkKey: e.code })
      setWaiting(false)
    }
    window.addEventListener('keydown', take, true)
    return () => window.removeEventListener('keydown', take, true)
  }, [waiting, apply])

  const named = devices.some((d) => d.kind === 'audioinput' && d.label)
  const allow = async (): Promise<void> => {
    try {
      const mic = await media!.getUserMedia({ audio: true })
      setDevices(await media!.enumerateDevices())
      mic.getTracks().forEach((x) => x.stop())
    } catch {
      toast(t('The browser refused the microphone. Allow it in the site’s settings.'), 'error')
    }
  }
  const pick = (kind: MediaDeviceKind, value: string, onPick: (id: string) => void, label: string) => (
    <label className="setting">
      <span>{label}</span>
      <select className="input" value={devices.some((d) => d.deviceId === value) ? value : ''} onChange={(e) => onPick(e.target.value)}>
        <option value="">{t('Default')}</option>
        {devices.filter((d) => d.kind === kind && d.label && d.deviceId && d.deviceId !== 'default').map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
      </select>
    </label>
  )
  return (
    <>
      <h2>{t('Voice')}</h2>
      <p className="muted">{t('For voice channels. Your microphone is only used while the bot is in one.')}</p>
      {named ? pick('audioinput', s.voiceInput, (id) => apply({ voiceInput: id }), t('Microphone')) : <button className="btn" onClick={() => void allow()}><Mic size={17} /> {t('Choose a microphone')}</button>}
      {named && canChooseOutput() && pick('audiooutput', s.voiceOutput, (id) => apply({ voiceOutput: id }), t('Headphones or speakers'))}
      {works && <label className="setting"><span>{t('Volume: {n} %', { n: s.voiceVolume })}</span><input className="range" type="range" min={0} max={100} step={5} value={s.voiceVolume} onChange={(e) => apply({ voiceVolume: Number(e.target.value) })} /></label>}
      <Toggle label={t('Remove background noise')} hint={t('Fan, keyboard, street.')} on={s.noise} onChange={(v) => apply({ noise: v })} />
      <Toggle label={t('Remove echo')} hint={t('Keep it on without headphones.')} on={s.echo} onChange={(v) => apply({ echo: v })} />
      <Toggle label={t('Hold to talk')} hint={t('The microphone only opens while you hold a key, or the button on a phone.')} on={s.pushToTalk} onChange={(v) => apply({ pushToTalk: v })} />
      {s.pushToTalk && !touchOnly() && <div className="setting"><span>{t('Key')}</span><button className="btn" onClick={() => setWaiting(true)}>{waiting ? t('Press a key…') : keyName(s.talkKey)}</button></div>}
      {s.pushToTalk && !touchOnly() && <p className="muted">{t('It works while this page is in front: a site cannot see keys pressed elsewhere.')}</p>}
      {(inCall || loadVoiceReport()) && <button className="btn" onClick={() => void (inCall ? voice.report() : Promise.resolve(loadVoiceReport())).then((r) => navigator.clipboard.writeText(r)).then(() => toast(t('Voice report copied')), () => toast(t('Could not copy'), 'error'))}>{t('Copy the voice report')}</button>}
    </>
  )
}
