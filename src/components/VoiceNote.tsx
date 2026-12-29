import { useEffect, useMemo, useRef, useState } from 'react'
import { t } from '../i18n'
import { bot, useStore } from '../store'
import type { AttachmentFile } from '../types'
import { makeNote } from '../voiceNote'
import { Pause, Play, Send, Trash } from './icons'

const LONGEST = 600
const time = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Takes the place of the message box while a voice message is recorded. */
export function Recorder({ channelId, replyTo, onClose }: { channelId: string; replyTo?: string; onClose: () => void }) {
  const [secs, setSecs] = useState(0)
  const [bars, setBars] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const rec = useRef<MediaRecorder | null>(null)
  const parts = useRef<Blob[]>([])

  useEffect(() => {
    let live = true
    let stop = (): void => {}
    const { voiceInput, noise, echo } = useStore.getState().settings
    const wish = { noiseSuppression: noise, echoCancellation: echo, autoGainControl: true }
    const ask = (audio: MediaTrackConstraints): Promise<MediaStream> => navigator.mediaDevices.getUserMedia({ audio })
    void (async () => {
      let mic: MediaStream
      try {
        mic = await ask({ ...wish, ...(voiceInput ? { deviceId: { exact: voiceInput } } : {}) }).catch((e) => (voiceInput && e?.name !== 'NotAllowedError' ? ask(wish) : Promise.reject(e)))
      } catch {
        useStore.getState().toast(t('The browser refused the microphone. Allow it in the site’s settings.'), 'error')
        return onClose()
      }
      if (!live) return mic.getTracks().forEach((x) => x.stop())
      const ctx = new AudioContext()
      const ear = ctx.createAnalyser()
      ear.fftSize = 512
      ctx.createMediaStreamSource(mic).connect(ear)
      const now = new Float32Array(ear.fftSize)
      const from = Date.now()
      const r = new MediaRecorder(mic)
      r.ondataavailable = (e) => { if (e.data.size) parts.current.push(e.data) }
      r.start(500)
      rec.current = r
      const timer = setInterval(() => {
        if (r.state !== 'recording') return
        ear.getFloatTimeDomainData(now)
        setBars((b) => [...b.slice(-59), Math.min(1, Math.sqrt(now.reduce((n, x) => n + x * x, 0) / now.length) * 5)])
        const s = (Date.now() - from) / 1000
        setSecs(s)
        if (s >= LONGEST) r.stop()
      }, 100)
      stop = () => {
        clearInterval(timer)
        if (r.state !== 'inactive') r.stop()
        mic.getTracks().forEach((x) => x.stop())
        void ctx.close()
      }
    })()
    return () => { live = false; stop() }
  }, [])

  const send = async (): Promise<void> => {
    const r = rec.current
    if (!r || busy) return
    setBusy(true)
    try {
      if (r.state !== 'inactive') await new Promise<void>((done) => { r.addEventListener('stop', () => done(), { once: true }); r.stop() })
      const sent = await bot().sendVoice(channelId, await makeNote(new Blob(parts.current, { type: r.mimeType })), replyTo)
      if (sent.ok) {
        useStore.setState({ replyTo: null })
        return onClose()
      }
      useStore.getState().toast(sent.error, 'error')
    } catch (e) {
      console.error('Voice message', e)
      useStore.getState().toast(t('The voice message could not be made.'), 'error')
    }
    setBusy(false)
  }

  return (
    <div className="composer-box">
      <div className="composer-row recording" role="group" aria-label={t('Voice message')}>
        <button className="icon-btn" onClick={onClose} disabled={busy} aria-label={t('Cancel')} title={t('Cancel')}><Trash size={20} /></button>
        <i className="rec-dot" /><time>{time(secs)}</time>
        <span className="note-wave live">{bars.map((b, i) => <i key={i} style={{ height: `${Math.max(10, b * 100)}%` }} />)}</span>
        <button className="send" onClick={() => void send()} disabled={busy || secs < 0.5} aria-label={t('Send')}>{busy ? <span className="spinner" /> : <Send size={19} />}</button>
      </div>
    </div>
  )
}

/** A voice message, with its bars. A click on them moves in the sound. */
export function VoicePlayer({ f }: { f: AttachmentFile }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [on, setOn] = useState(false)
  const [at, setAt] = useState(0)
  const [speed, setSpeed] = useState(1)
  const total = f.secs || 1
  const bars = useMemo(() => {
    let raw = ''
    try { raw = atob(f.wave ?? '') } catch { /* no bars */ }
    const n = Math.min(48, Math.max(16, Math.round(total * 4)))
    return Array.from({ length: n }, (_, i) => (raw ? raw.charCodeAt(Math.floor((i * raw.length) / n)) / 255 : 0.3))
  }, [f.wave, total])
  const toggle = (): void => {
    const a = audio.current!
    if (on) return a.pause()
    a.playbackRate = speed
    a.play().catch(() => useStore.getState().toast(t('This browser cannot play this sound.'), 'error'))
  }
  const faster = (): void => {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1
    setSpeed(next)
    audio.current!.playbackRate = next
  }
  return (
    <div className="voice-note">
      <audio ref={audio} src={f.url} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => setAt(0)} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} />
      <button className="note-play" onClick={toggle} aria-label={on ? t('Pause') : t('Play')}>{on ? <Pause size={18} /> : <Play size={18} />}</button>
      <span className="note-wave" onClick={(e) => {
        const box = e.currentTarget.getBoundingClientRect()
        const to = ((e.clientX - box.left) / box.width) * total
        if (audio.current!.readyState) audio.current!.currentTime = to
      }}>{bars.map((b, i) => <i key={i} className={at > 0 && i / bars.length <= at / total ? 'past' : ''} style={{ height: `${Math.max(12, b * 100)}%` }} />)}</span>
      <time>{time(on || at ? at : total)}</time>
      <button className="note-speed" onClick={faster} aria-label={t('Speed')} title={t('Speed')}>{speed}×</button>
    </div>
  )
}
