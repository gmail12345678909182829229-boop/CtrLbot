import { GATEWAY_URL } from '../config'

export type GatewayState = 'connecting' | 'online' | 'reconnecting'

interface Handlers {
  dispatch: (type: string, data: any) => void
  state: (s: GatewayState) => void
  latency: (ms: number) => void
  fatal: (code: number) => void
}

const FATAL = new Set([4004, 4010, 4011, 4012, 4013, 4014])
const NEW_SESSION = new Set([4007, 4009])

export class Gateway {
  private ws: WebSocket | null = null
  private seq: number | null = null
  private sessionId = ''
  private resumeUrl = ''
  private acked = true
  private beatAt = 0
  private attempts = 0
  private stopped = false
  private retry: ReturnType<typeof setTimeout> | undefined
  private probe: ReturnType<typeof setTimeout> | undefined
  private firstBeat: ReturnType<typeof setTimeout> | undefined
  // Hidden tabs throttle page timers to one per minute, slower than Discord's
  // heartbeat interval; worker timers are not throttled.
  private ticker = new Worker(new URL('./heartbeat.worker.ts', import.meta.url), { type: 'module' })

  constructor(
    private token: string,
    private url: string,
    private intents: number,
    private presence: unknown,
    private on: Handlers
  ) {
    this.ticker.onmessage = () => this.beat()
    window.addEventListener('online', this.onOnline)
    document.addEventListener('visibilitychange', this.onVisible)
    this.connect()
  }

  setPresence(presence: unknown): void {
    this.presence = presence
    this.send(3, presence)
  }

  send(op: number, d: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ op, d }))
  }

  stop(): void {
    this.stopped = true
    clearTimeout(this.retry)
    this.stopBeating()
    this.ticker.terminate()
    window.removeEventListener('online', this.onOnline)
    document.removeEventListener('visibilitychange', this.onVisible)
    this.ws?.close(1000)
  }

  private onOnline = (): void => {
    if (this.stopped || this.ws?.readyState === WebSocket.OPEN) return
    this.attempts = 0
    this.connect()
  }

  /** Phones freeze the page in the background: check the connection as soon as it is back. */
  private onVisible = (): void => {
    if (document.hidden || this.stopped) return
    if (this.ws?.readyState !== WebSocket.OPEN) {
      if (this.ws?.readyState !== WebSocket.CONNECTING) this.onOnline()
      return
    }
    const sent = performance.now()
    this.beat(true)
    clearTimeout(this.probe)
    this.probe = setTimeout(() => {
      if (!this.stopped && !this.acked && this.beatAt >= sent) this.restart()
    }, 4000)
  }

  private connect(): void {
    clearTimeout(this.retry)
    this.on.state(this.attempts || this.sessionId ? 'reconnecting' : 'connecting')
    const base = GATEWAY_URL || (this.sessionId && this.resumeUrl) || this.url
    const ws = new WebSocket(`${base}${base.includes('?') ? '&' : '/?'}v=10&encoding=json`)
    this.ws = ws
    ws.onmessage = (e) => ws === this.ws && this.receive(JSON.parse(e.data))
    ws.onclose = (e) => ws === this.ws && this.closed(e.code)
  }

  private closed(code: number): void {
    this.stopBeating()
    if (this.stopped) return
    if (FATAL.has(code)) {
      this.stop()
      this.on.fatal(code)
      return
    }
    if (NEW_SESSION.has(code)) this.sessionId = ''
    const delay = Math.min(30_000, 1000 * 2 ** this.attempts++) + Math.random() * 500
    this.on.state('reconnecting')
    this.retry = setTimeout(() => this.connect(), delay)
  }

  private restart(): void {
    const ws = this.ws
    this.ws = null
    // Any code other than 1000/1001 keeps the session resumable.
    ws?.close(4000)
    this.closed(4000)
  }

  private receive(p: { op: number; d: any; s: number | null; t: string }): void {
    if (p.s !== null && p.s !== undefined) this.seq = p.s
    switch (p.op) {
      case 0:
        if (p.t === 'READY') {
          this.sessionId = p.d.session_id
          this.resumeUrl = p.d.resume_gateway_url
        }
        if (p.t === 'READY' || p.t === 'RESUMED') {
          this.attempts = 0
          this.on.state('online')
        }
        this.on.dispatch(p.t, p.d)
        break
      case 1:
        this.beat(true)
        break
      case 7:
        this.restart()
        break
      case 9:
        if (!p.d) {
          this.sessionId = ''
          this.seq = null
        }
        setTimeout(() => this.authenticate(), 1000 + Math.random() * 4000)
        break
      case 10:
        this.acked = true
        this.ticker.postMessage(p.d.heartbeat_interval)
        this.firstBeat = setTimeout(() => this.beat(), Math.random() * 3000)
        this.authenticate()
        break
      case 11:
        this.acked = true
        this.on.latency(Math.round(performance.now() - this.beatAt))
        break
    }
  }

  private authenticate(): void {
    if (this.sessionId) {
      this.send(6, { token: this.token, session_id: this.sessionId, seq: this.seq })
      return
    }
    this.send(2, {
      token: this.token,
      intents: this.intents,
      large_threshold: 250,
      properties: { os: 'browser', browser: 'ctrlbot', device: 'ctrlbot' },
      ...(this.presence ? { presence: this.presence } : {})
    })
  }

  private beat(requested = false): void {
    if (this.ws?.readyState !== WebSocket.OPEN) return
    if (!requested && !this.acked) {
      this.restart()
      return
    }
    this.acked = false
    this.beatAt = performance.now()
    this.send(1, this.seq)
  }

  private stopBeating(): void {
    clearTimeout(this.probe)
    clearTimeout(this.firstBeat)
    this.ticker.postMessage(0)
  }
}
