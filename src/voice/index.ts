import { t } from '../i18n'
import type { Bot } from '../discord/bot'
import type { Settings, VoiceState } from '../types'
import { touchOnly } from '../touch'
import type { Call } from './connection'
import { canCall, older, standard, webkit } from './support'

/** What the calls need from the app. */
interface Host {
  bot: () => Bot
  settings: () => Settings
  get: () => VoiceState | null
  set: (v: VoiceState | null) => void
  talking: (ids: string[]) => void
  error: (text: string) => void
  /** Kept after the call, to understand what went wrong. */
  keep: (report: string) => void
}

/** Codes after which insisting is useless. */
const FINAL: Record<number, () => string> = {
  4004: () => t('Discord refused the voice connection.'),
  4012: () => t('Discord refused the voice connection.'),
  4016: () => t('Discord refused the voice connection.'),
  4017: () => t('This browser is too old for Discord’s encrypted voice. Update it, or use a recent Chrome, Edge, Firefox or Safari.'),
  4020: () => t('Discord refused the voice connection.'),
  4021: () => t('Discord refused the voice connection.'),
  4022: () => t('The bot was disconnected from voice.')
}
const LOUD = 0.012
/** For the sound of the PC. */
const MUSIC = 96_000
/** Same as STUCK in the connection, which is only fetched for a call. */
const STUCK_CODE = -1
// Heavy: only fetched by those who go in a call.
let engine: typeof import('./connection') | null = null

export class Voice {
  private call: Call | null = null
  private mic: MediaStream | null = null
  /** What is sent: a copy of the microphone, so that measuring it does not depend on being heard. */
  private track: MediaStreamTrack | null = null
  /** Measures how loud the bot and the others are. */
  private context: AudioContext | null = null
  private meter: AnalyserNode | null = null
  private wave = new Float32Array(512)
  /** The sound of the PC, mixed with the microphone. */
  private mix: { stream: MediaStream; to: MediaStreamAudioDestinationNode; gain: GainNode; meter: AnalyserNode; mic: MediaStreamAudioSourceNode | null } | null = null
  private players = new Map<string, { audio: HTMLAudioElement; receiver: RTCRtpReceiver; meter: AnalyserNode | null }>()
  private sessionId = ''
  private server: { token: string; endpoint: string } | null = null
  private answer: ReturnType<typeof setTimeout> | undefined
  private again: ReturnType<typeof setTimeout> | undefined
  private tries = 0
  /** Calls started over because nobody could hear anybody. */
  private restarts = 0
  private kept = 0
  /** Discord hung up, and will say whether the bot was moved or removed. */
  private ousted = false
  private held = false
  private ears: ReturnType<typeof setInterval> | undefined
  private shown = ''
  private lamp: WakeLockSentinel | null = null
  private lastHeard = new Map<string, number>()

  constructor(private host: Host) {
    window.addEventListener('pagehide', () => this.leave())
    window.addEventListener('keydown', (e) => this.key(e, true))
    window.addEventListener('keyup', (e) => this.key(e, false))
    window.addEventListener('blur', () => this.hold(false))
    // Browsers may hold back the sound until the page is touched. On a phone, only a finger that lifts counts.
    for (const touched of ['pointerdown', 'pointerup', 'click', 'keydown']) window.addEventListener(touched, () => this.wake())
    document.addEventListener('visibilitychange', () => void this.back())
  }

  /** Starts again what the phone put to sleep. */
  private wake(): void {
    // Safari also says "interrupted", after a phone call.
    if (this.context && this.context.state !== 'running' && this.context.state !== 'closed') void this.context.resume().catch(() => {})
    this.players.forEach(({ audio }) => audio.paused && void audio.play().catch(() => {}))
  }

  /** The page is shown again: phones may have taken the microphone meanwhile. */
  private async back(): Promise<void> {
    if (document.hidden || !this.host.get()) return
    this.wake()
    this.stayAwake()
    if (this.mic?.getAudioTracks()[0]?.readyState === 'ended') await this.retryMic()
  }

  /** A phone that locks itself cuts the call. */
  private stayAwake(): void {
    if (!touchOnly() || (this.lamp && !this.lamp.released)) return
    navigator.wakeLock?.request('screen').then((lamp) => {
      if (this.host.get()) this.lamp = lamp
      else void lamp.release()
    }, () => {})
  }

  async join(guildId: string, channelId: string): Promise<void> {
    const { host } = this
    const now = host.get()
    if (now?.channelId === channelId) return
    if (!canCall()) {
      host.error(FINAL[4017]())
      return
    }
    const rights = host.bot().voiceRights(guildId, channelId)
    if (!rights.connect) {
      host.error(t('The bot is not allowed to connect to this channel.'))
      return
    }
    this.hangUp()
    if (now && now.guildId !== guildId) host.bot().setVoice(now.guildId, null, false, false)
    this.tries = this.restarts = 0
    const muted = now?.muted ?? false
    const deaf = now?.deaf ?? false
    host.set({ guildId, channelId, state: 'joining', since: Date.now(), muted, deaf, secure: false, silent: null, sharing: !!this.mix })
    this.stayAwake()
    // Asked right after the click: Safari refuses later.
    if (rights.speak && !this.mic) await this.openMic()
    try {
      engine ??= await import('./connection')
    } catch {
      this.leave()
      host.error(t('Voice could not load. Reload the page, then try again.'))
      return
    }
    const state = host.get()
    if (state?.channelId !== channelId) return
    host.set({ ...state, silent: !rights.speak ? 'rights' : this.mic ? null : 'mic' })
    // Already there from another place: out first.
    if (host.bot().voiceOf(guildId, host.bot().id) === channelId) this.rejoin(0)
    else this.ask()
  }

  leave(): void {
    const now = this.host.get()
    if (!now) return
    this.drop()
    this.host.bot()?.setVoice(now.guildId, null, false, false)
  }

  /** The bot is no longer in the call. */
  drop(): void {
    this.hangUp()
    this.closeMic()
    this.closeMix()
    void this.context?.close()
    this.context = null
    void this.lamp?.release().catch(() => {})
    this.lamp = null
    this.host.set(null)
  }

  mute(muted: boolean): void {
    const now = this.host.get()
    if (!now) return
    // Listening again when speaking again, as on Discord.
    this.change({ ...now, muted, deaf: muted ? now.deaf : false })
    if (!muted && now.silent === 'mic') void this.retryMic()
  }

  deafen(deaf: boolean): void {
    const now = this.host.get()
    if (now) this.change({ ...now, deaf })
  }

  hold(down: boolean): void {
    if (this.held === down) return
    this.held = down
    this.gate()
  }

  /** After a change in the settings. */
  async refresh(before: Settings): Promise<void> {
    const s = this.host.settings()
    if (!this.host.get()) return
    if (s.voiceInput !== before.voiceInput || s.noise !== before.noise || s.echo !== before.echo) await this.retryMic()
    this.gate()
    this.tune()
  }

  /** Everything Discord says, in case it is about the call. */
  handle(type: string, d: any): void {
    const now = this.host.get()
    if (!now) return
    const bot = this.host.bot()
    if (type === 'READY') {
      // Discord forgot the call during an outage.
      this.hangUp()
      this.host.set({ ...now, state: 'again' })
      this.again = setTimeout(() => this.ask(), 1500)
    }
    if (d?.guild_id !== now.guildId) return
    if (type === 'VOICE_STATE_UPDATE' && d.user_id === bot.id) {
      if (d.channel_id) {
        if (now.state === 'on' && this.sessionId && d.session_id !== this.sessionId) {
          this.drop()
          this.host.error(t('The bot went in voice from somewhere else.'))
          return
        }
        this.sessionId = d.session_id
        const silent = d.mute || d.suppress ? 'rights' : this.mic ? null : 'mic'
        if (d.suppress && bot.voiceRights(now.guildId, d.channel_id).speak) void bot.goOnStage(now.guildId, d.channel_id)
        if (silent !== now.silent && d.channel_id === now.channelId) this.host.set({ ...now, silent })
        if (d.channel_id !== now.channelId) {
          // Moved by someone.
          this.hangUp(false)
          this.host.set({ ...now, channelId: d.channel_id, state: 'joining', silent })
          this.rejoin(4000)
        }
        this.start()
      } else if (now.state === 'on' || this.ousted) {
        this.drop()
        this.host.error(t('The bot was disconnected from voice.'))
      }
    }
    if (type === 'VOICE_SERVER_UPDATE') {
      this.server = d.endpoint ? { token: d.token, endpoint: d.endpoint } : null
      this.call?.leave()
      this.call = null
      this.start()
    }
  }

  // ---- connection ----------------------------------------------------------

  private ask(): void {
    const now = this.host.get()
    if (!now) return
    this.sessionId = ''
    this.server = null
    clearTimeout(this.answer)
    this.answer = setTimeout(() => {
      this.leave()
      this.host.error(t('Discord did not answer. The channel may be full.'))
    }, 12_000)
    this.host.bot().setVoice(now.guildId, now.channelId, now.muted && !this.mix, now.deaf)
  }

  /** Both halves of Discord's answer are needed. */
  private start(): void {
    const now = this.host.get()
    if (!now || !engine || this.call || !this.sessionId || !this.server) return
    clearTimeout(this.answer)
    clearTimeout(this.again)
    const call = new engine.Call(
      { ...this.server, serverId: now.guildId, channelId: now.channelId, userId: this.host.bot().id, sessionId: this.sessionId },
      this.out(),
      {
        connected: () => {
          if (this.mix) void call.setTrack(this.out(), MUSIC)
          this.tries = 0
          const v = this.host.get()
          if (v) this.host.set({ ...v, state: 'on', since: v.state === 'joining' ? Date.now() : v.since })
          this.gate()
          this.listen()
        },
        closed: (code) => this.call === call && this.closed(code),
        secure: (secure) => {
          const v = this.host.get()
          if (v && v.secure !== secure) this.host.set({ ...v, secure })
        },
        ping: (ping) => {
          const v = this.host.get()
          if (v && this.call === call) this.host.set({ ...v, ping })
        },
        sound: (userId, receiver) => this.play(userId, receiver),
        talks: (userId) => !this.host.bot().voiceMuted(now.guildId, userId),
        present: () => this.host.bot().voicePeople(now.guildId, this.host.get()?.channelId ?? ''),
        again: () => {
          this.restarts++
          if (this.restarts === 3) this.host.error(t('The call connects, but the sound does not get through. Copy the voice report in Settings > Voice.'))
          return this.restarts < 3
        }
      }
    )
    this.call = call
  }

  private closed(code: number): void {
    const now = this.host.get()
    this.hangUp(false)
    if (!now) return
    if (code === STUCK_CODE) {
      this.host.set({ ...now, state: 'again' })
      this.rejoin(300)
      return
    }
    if (FINAL[code] || this.tries >= 3) {
      this.leave()
      this.host.error((FINAL[code] ?? (() => t('The voice connection does not get through. Your network may be blocking it.')))())
      return
    }
    this.tries++
    this.ousted = code === 4014
    this.host.set({ ...now, state: 'again' })
    // 4014: Discord ended it itself. If the bot was moved or removed, an event says so meanwhile.
    this.rejoin(code === 4014 ? 2000 : 800 * this.tries)
  }

  /** Discord only gives a new address to someone who comes in, so the bot goes out first. */
  private rejoin(delay: number): void {
    this.again = setTimeout(() => {
      const now = this.host.get()
      if (!now) return
      this.ousted = false
      this.host.bot().setVoice(now.guildId, null, false, false)
      this.again = setTimeout(() => this.ask(), 600)
    }, delay)
  }

  private hangUp(forget = true): void {
    clearTimeout(this.answer)
    clearTimeout(this.again)
    clearInterval(this.ears)
    this.call?.leave()
    this.call = null
    for (const { audio, meter } of this.players.values()) {
      audio.srcObject = null
      audio.remove()
      meter?.disconnect()
    }
    this.players.clear()
    this.shown = ''
    this.lastHeard.clear()
    this.host.talking([])
    this.ousted = false
    this.server = null
    if (forget) this.sessionId = ''
  }

  private change(next: VoiceState): void {
    this.host.set(next)
    this.host.bot().setVoice(next.guildId, next.channelId, next.muted && !this.mix, next.deaf)
    this.gate()
    this.tune()
  }

  // ---- microphone ----------------------------------------------------------

  private async openMic(): Promise<void> {
    const s = this.host.settings()
    const wish = { noiseSuppression: s.noise, echoCancellation: s.echo, autoGainControl: true }
    let mic: MediaStream
    try {
      mic = await navigator.mediaDevices.getUserMedia({ audio: { ...wish, ...(s.voiceInput ? { deviceId: { exact: s.voiceInput } } : {}) } })
        // The chosen microphone may be unplugged.
        .catch((e) => (s.voiceInput && e?.name !== 'NotAllowedError' ? navigator.mediaDevices.getUserMedia({ audio: wish }) : Promise.reject(e)))
    } catch {
      this.host.error(t('No microphone: you can listen, but nobody hears you. Allow it in the browser, then press the microphone.'))
      return
    }
    // Left meanwhile, or asked twice.
    if (!this.host.get() || this.mic) {
      mic.getTracks().forEach((x) => x.stop())
      return
    }
    this.mic = mic
    const [source] = mic.getAudioTracks()
    // Safari may give nothing but silence in a copy.
    this.track = webkit ? source : source.clone()
    source.addEventListener('ended', () => { if (this.mic === mic && !document.hidden) void this.retryMic() })
    this.gate()
    this.meter = this.measure(mic)
  }

  private closeMic(): void {
    this.mic?.getTracks().forEach((x) => x.stop())
    this.track?.stop()
    this.meter?.disconnect()
    this.mic = this.track = this.meter = null
  }

  // ---- sound of the PC -----------------------------------------------------

  private out(): MediaStreamTrack | null {
    return this.mix?.to.stream.getAudioTracks()[0] ?? this.track
  }

  private plugMic(): void {
    if (!this.mix) return
    this.mix.mic?.disconnect()
    this.mix.mic = this.track && this.context!.createMediaStreamSource(new MediaStream([this.track]))
    this.mix.mic?.connect(this.mix.to)
  }

  /** Sends what the PC plays, or stops. */
  async share(): Promise<void> {
    const { host } = this
    if (this.mix) {
      this.closeMix()
      await this.shared()
      return
    }
    if (!host.get()) return
    // Without this, the others would hear themselves. Only recent browsers know it.
    const audio = { restrictOwnAudio: true, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    // Discord takes no video from bots: the smallest one is asked for, and not used.
    const wish = { video: { frameRate: 1, width: 320, height: 180 }, audio, systemAudio: 'include' } as DisplayMediaStreamOptions
    const stream = await navigator.mediaDevices.getDisplayMedia(wish).catch(() => null)
    if (!stream) return
    if (!host.get() || !stream.getAudioTracks().length) {
      stream.getTracks().forEach((x) => x.stop())
      if (host.get()) host.error(t('No sound was shared. Choose the whole screen or a tab, and turn on “Share audio”.'))
      return
    }
    const context = (this.context ??= new AudioContext())
    void context.resume().catch(() => {})
    const to = context.createMediaStreamDestination()
    const gain = context.createGain()
    const meter = context.createAnalyser()
    meter.fftSize = this.wave.length
    gain.gain.value = 0.7
    context.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(gain).connect(to)
    gain.connect(meter)
    this.mix = { stream, to, gain, meter, mic: null }
    this.plugMic()
    for (const x of stream.getTracks()) x.addEventListener('ended', () => { if (this.mix?.stream === stream) void this.share() })
    await this.shared()
  }

  private async shared(): Promise<void> {
    await this.call?.setTrack(this.out(), this.mix ? MUSIC : undefined).catch(() => {})
    const now = this.host.get()
    if (now) this.change({ ...now, sharing: !!this.mix })
  }

  private closeMix(): void {
    const { mix } = this
    this.mix = null
    mix?.stream.getTracks().forEach((x) => x.stop())
    mix?.mic?.disconnect()
    mix?.gain.disconnect()
  }

  private measure(stream: MediaStream): AnalyserNode | null {
    try {
      this.context ??= new AudioContext()
      if (this.context.state !== 'running') void this.context.resume().catch(() => {})
      const meter = this.context.createAnalyser()
      meter.fftSize = this.wave.length
      this.context.createMediaStreamSource(stream).connect(meter)
      return meter
    } catch {
      // Only the ring around a picture is lost.
      return null
    }
  }

  private loud(meter: AnalyserNode | null): boolean {
    if (!meter) return false
    meter.getFloatTimeDomainData(this.wave)
    return Math.sqrt(this.wave.reduce((sum, x) => sum + x * x, 0) / this.wave.length) > LOUD
  }

  private async retryMic(): Promise<void> {
    this.closeMic()
    await this.openMic()
    const now = this.host.get()
    if (!now) return
    this.plugMic()
    await this.call?.setTrack(this.out(), this.mix ? MUSIC : undefined)
    if (now.silent !== 'rights') this.host.set({ ...now, silent: this.mic ? null : 'mic' })
  }

  /** Opens or shuts the microphone. */
  private gate(): void {
    const now = this.host.get()
    if (this.track) this.track.enabled = !!now && !now.muted && !now.deaf && (!this.host.settings().pushToTalk || this.held)
  }

  private key(e: KeyboardEvent, down: boolean): void {
    if (!this.host.get() || !this.host.settings().pushToTalk || e.code !== this.host.settings().talkKey || e.repeat) return
    this.hold(down)
  }

  // ---- sound ---------------------------------------------------------------

  private play(userId: string, receiver: RTCRtpReceiver | null): void {
    const old = this.players.get(userId)
    if (old) old.audio.srcObject = null
    old?.audio.remove()
    old?.meter?.disconnect()
    this.players.delete(userId)
    if (!receiver) return
    const audio = new Audio()
    audio.autoplay = true
    // Without these, iPhones may play nothing.
    audio.setAttribute('playsinline', '')
    audio.hidden = true
    document.body.append(audio)
    const stream = new MediaStream([receiver.track])
    audio.srcObject = stream
    this.players.set(userId, { audio, receiver, meter: webkit ? null : this.measure(stream) })
    this.tune()
    void audio.play().catch(() => {})
  }

  /** To find out why someone is not heard. Numbers only: no name, no address, no key. */
  async report(): Promise<string> {
    const sound = [...this.players.values()].map(({ audio, receiver }) => ({ plays: !audio.paused, muted: audio.muted, volume: audio.volume, track: `${receiver.track.readyState}${receiver.track.muted ? ' muted' : ''}` }))
    return JSON.stringify({ way: standard ? 'standard' : older ? 'older' : 'none', browser: navigator.userAgent, state: this.host.get()?.state, deaf: this.host.get()?.deaf, meter: this.context?.state, call: await this.call?.report(), sound }, null, 1)
  }

  private tune(): void {
    const s = this.host.settings()
    const deaf = this.host.get()?.deaf ?? false
    for (const [id, { audio }] of this.players) {
      audio.muted = deaf
      audio.volume = Math.min(1, ((s.volumes[id] ?? 100) / 100) * (s.voiceVolume / 100))
      const sink = audio as HTMLAudioElement & { sinkId?: string; setSinkId?: (id: string) => Promise<void> }
      if (sink.setSinkId && (sink.sinkId ?? '') !== s.voiceOutput) void sink.setSinkId(s.voiceOutput).catch(() => {})
    }
  }

  /** Watches who is talking, for the ring around their picture. */
  private listen(): void {
    clearInterval(this.ears)
    this.ears = setInterval(() => {
      const now = performance.now()
      const note = (id: string, loud: boolean): void => { if (loud) this.lastHeard.set(id, now) }
      for (const [id, { receiver, meter }] of this.players) if (id && id[0] !== '?') note(id, this.loud(meter) || (receiver.getSynchronizationSources()[0]?.audioLevel ?? 0) > LOUD)
      if (this.track?.enabled || this.mix) note(this.host.bot().id, (!!this.track?.enabled && this.loud(this.meter)) || this.loud(this.mix?.meter ?? null))
      if (performance.now() - this.kept > 4000) {
        this.kept = performance.now()
        void this.report().then((r) => this.call && this.host.keep(r), () => {})
      }
      const ids = [...this.lastHeard].filter(([, at]) => now - at < 350).map(([id]) => id).sort()
      if (ids.join() === this.shown) return
      const me = this.host.bot().id
      if (ids.includes(me) && !this.shown.includes(me)) this.call?.remind()
      this.shown = ids.join()
      this.host.talking(ids)
    }, 120)
  }
}
