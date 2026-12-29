import { CallGroup } from './mls'
import type { FromWorker, Side, ToWorker } from './frames.worker'
import { older, standard } from './support'
import { readOffer, readServer, writeAnswer, type Offer, type Slot, type Source } from './sdp'

const PROTOCOL = 1

export interface CallPlace {
  endpoint: string
  token: string
  serverId: string
  channelId: string
  userId: string
  sessionId: string
}

export interface CallEvents {
  connected: () => void
  /** The end of the call. The code is Discord's, or 0 when the sound could not get through. */
  closed: (code: number) => void
  secure: (on: boolean) => void
  /** To the voice server and back, in ms. */
  ping: (ms: number) => void
  /** The sound of someone, or null when they are gone. */
  sound: (userId: string, receiver: RTCRtpReceiver | null) => void
  /** Can this person talk, or are they muted? */
  talks: (userId: string) => boolean
  /** The others in the channel, according to the bot's main connection. */
  present: () => string[]
  /** Nobody hears anybody, even with new keys: may the call start over? */
  again: () => boolean
}

/** The end of a call that was connected without a way to hear each other. */
export const STUCK = -1

/** The sound of people nobody announced, until it is known who they are. */
export const STRANGERS = ''

/** One call: the socket that organises it, the sound, and the keys. */
export class Call {
  private ws: WebSocket
  private pc: RTCPeerConnection
  private beat = new Worker(new URL('../discord/heartbeat.worker.ts', import.meta.url), { type: 'module' })
  private worker = new Worker(new URL('./frames.worker.ts', import.meta.url), { type: 'module' })
  /** Safari forgets a sound given to a worker that is still loading: nobody would hear anybody. */
  private workerReady: Promise<void>
  private isReady = false
  private seq = -1
  private done = false
  private live = false
  private sending: RTCRtpTransceiver
  private slots: Slot[] = []
  private transceivers = new Map<string, RTCRtpTransceiver>()
  /** Who is heard in each slot. */
  private sources = new Map<string, Source>()
  /** The sound address of each person. */
  private people = new Map<string, number>()
  private here = new Set<string>()
  private offer: Offer | null = null
  private server: string[] | null = null
  private group: CallGroup
  private version = 0
  /** Changes of key announced and not done yet. */
  private changes = new Map<number, { version: number; own: Uint8Array | null }>()
  private own: Uint8Array | null = null
  // One at a time: each step starts from the result of the one before.
  private keyWork: Promise<unknown> = Promise.resolve()
  private soundWork: Promise<unknown> = Promise.resolve()
  private patience: ReturnType<typeof setTimeout>
  /**
   * Discord does not always announce those already in the call. Browsers accept a sound nobody announced
   * only when a single slot receives, and never again in a slot that once shared that with others.
   * This is the one slot that can: the microphone's at first, then the newest while it is alone.
   */
  private open: string | null = null
  /** Everyone announced is on hold for a moment, to hear those who were not. */
  private searching = false
  private searches = 0
  /** Slots several people came through: browsers lose sound there, so nobody is put in them again. */
  private spoiled = new Set<string>()
  /** Unknown sounds in a row that turned out to be nobody's. */
  private mixes = 0
  private searchedAt = 0
  private pause = 1000
  /** A search showed that this browser really hears everyone that way. */
  private proven = false
  private watch: ReturnType<typeof setInterval>
  private quietSince = 0
  private transition = 0
  private repairs = 0
  private repairedAt = 0
  private counted: ((c: object) => void) | null = null
  /** What happened, for the report: no name, no address, no key. */
  private notes: string[] = []
  private born = Date.now()
  /** Since when others are there without a way to talk with them. */
  private stuckAt = 0
  private stuckTries = 0
  private spokeAt = 0

  constructor(
    private place: CallPlace,
    track: MediaStreamTrack | null,
    private on: CallEvents
  ) {
    this.here.add(place.userId)
    this.group = new CallGroup(place.userId, place.channelId, (id) => this.isHere(id))
    this.pc = new RTCPeerConnection({ bundlePolicy: 'max-bundle', ...(older ? { encodedInsertableStreams: true } : {}) } as RTCConfiguration)
    let ready = (): void => {}
    this.workerReady = new Promise((done) => { ready = () => { this.isReady = true; done() } })
    this.sending = this.pc.addTransceiver(track ?? 'audio', { direction: 'sendrecv' })
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => (data.kind === 'ready' ? ready() : this.heed(data))
    this.attach(this.sending.sender, 'send', 0)
    this.attach(this.sending.receiver, 'receive', 0)
    this.watch = setInterval(() => this.search(), 300)
    this.pc.onconnectionstatechange = () => {
      const state = this.pc.connectionState
      this.note('link ' + state)
      if (state === 'failed') this.end(0)
      if (state !== 'connected' || this.live) return
      this.live = true
      clearTimeout(this.patience)
      this.speaking(true)
      this.on.connected()
    }
    this.patience = setTimeout(() => this.end(0), 20_000)
    this.beat.onmessage = () => this.send(3, { t: Date.now(), seq_ack: this.seq })
    this.ws = new WebSocket(`${/^wss?:/.test(place.endpoint) ? '' : 'wss://'}${place.endpoint}/?v=8`)
    this.ws.binaryType = 'arraybuffer'
    this.ws.onopen = () =>
      this.send(0, { server_id: place.serverId, channel_id: place.channelId, user_id: place.userId, session_id: place.sessionId, token: place.token, video: false, max_dave_protocol_version: PROTOCOL })
    this.ws.onmessage = ({ data }) => {
      if (typeof data === 'string') this.receive(JSON.parse(data))
      else this.receiveKeys(new Uint8Array(data))
    }
    this.ws.onclose = (e) => this.end(e.code)
  }

  private note(text: string): void {
    this.notes.push(`${((Date.now() - this.born) / 1000).toFixed(1)} ${text}`)
    if (this.notes.length > 90) this.notes.splice(20, 1)
  }

  /** Both of Discord's connections say who is in the channel, and either can be late. */
  private isHere(id: string): boolean {
    return this.here.has(id) || this.on.present().includes(id)
  }

  /**
   * The link can be up while nobody hears anybody: the keys were never shared, or no sound leaves.
   * New keys are asked for first, then the call starts over.
   */
  private check(): void {
    if (!this.live) return
    const others = this.on.present().length
    const members = this.version ? this.group.safeMembers() : []
    const apart = this.version > 0 && (!this.own || !this.on.present().some((id) => members.includes(id)))
    if (!others || !apart) {
      this.stuckAt = 0
      if (this.own) this.stuckTries = 0
      return
    }
    this.stuckAt ||= Date.now()
    if (Date.now() - this.stuckAt < 5000 + Math.min(5, this.stuckTries) * 3000) return
    this.stuckAt = Date.now()
    this.note(`apart: key ${!!this.own}, group ${members.length}, there ${others}, try ${++this.stuckTries}`)
    if (this.stuckTries > 2 && this.on.again()) this.end(STUCK)
    else this.repair()
  }

  private repair(): void {
    this.keys(async () => {
      this.send(31, { transition_id: this.transition })
      await this.renew()
    })
  }

  /** Changes what is sent: another microphone, or nothing. */
  async setTrack(track: MediaStreamTrack | null, rate?: number): Promise<void> {
    const { sender } = this.sending
    await sender.replaceTrack(track)
    const p = sender.getParameters()
    // Music needs more than a voice does.
    if (!p.encodings?.length || p.encodings[0].maxBitrate === rate) return
    if (rate) p.encodings[0].maxBitrate = rate
    else delete p.encodings[0].maxBitrate
    await sender.setParameters(p).catch(() => {})
  }

  /** Discord wants to know, before the first word, which sound address is whose. */
  speaking(on: boolean): void {
    if (!this.offer) return
    this.spokeAt = Date.now()
    this.send(5, { speaking: on ? 1 : 0, delay: 0, ssrc: this.offer.ssrc })
  }

  /** Said again when the bot starts talking: whoever missed it cannot tell whose sound arrives. */
  remind(): void {
    if (this.live && Date.now() - this.spokeAt > 1500) this.speaking(true)
  }

  leave(): void {
    if (this.done) return
    this.done = true
    clearTimeout(this.patience)
    clearInterval(this.watch)
    this.beat.terminate()
    this.ws.onclose = null
    this.ws.close(1000)
    this.pc.onconnectionstatechange = null
    this.pc.close()
    this.worker.terminate()
  }

  private end(code: number): void {
    if (this.done) return
    this.leave()
    this.on.closed(code)
  }

  private send(op: number, d: unknown): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ op, d }))
  }
  private sendBytes(op: number, bytes: Uint8Array): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(new Uint8Array([op, ...bytes]))
  }
  private tell(m: ToWorker, transfer: Transferable[] = []): void {
    this.worker.postMessage(m, transfer)
  }

  private attach(end: RTCRtpSender | RTCRtpReceiver, side: Side, slot: number): void {
    if (standard) {
      const through = (): void => { end.transform = new RTCRtpScriptTransform(this.worker, { side, slot }) }
      if (this.isReady) through()
      else void this.workerReady.then(() => this.done || through())
      return
    }
    if (!older) return
    const { readable, writable } = (end as unknown as { createEncodedStreams(): { readable: ReadableStream; writable: WritableStream } }).createEncodedStreams()
    this.tell({ kind: 'pipe', side, slot, readable, writable }, [readable, writable] as unknown as Transferable[])
  }

  private receive({ op, d, seq }: { op: number; d: any; seq?: number }): void {
    if (seq !== undefined) this.seq = seq
    if (![3, 5, 6, 15, 18, 20].includes(op)) this.note(`op ${op}${op === 11 ? ' n' + d.user_ids?.length : ''}${d?.transition_id !== undefined ? ' t' + d.transition_id : ''}${op === 4 ? ' v' + d.dave_protocol_version : ''}${d?.epoch !== undefined ? ' e' + d.epoch : ''}`)
    switch (op) {
      case 8:
        this.beat.postMessage(d.heartbeat_interval)
        break
      case 6:
        if (typeof d?.t === 'number') this.on.ping(Math.max(1, Date.now() - d.t))
        break
      case 2:
        void this.introduce()
        break
      case 4:
        this.server = null
        try {
          this.server = readServer(d.sdp ?? '')
        } catch {
          this.end(0)
          return
        }
        this.keys(async () => {
          this.version = d.dave_protocol_version ?? 0
          this.on.secure(this.version > 0)
          this.tell({ kind: 'use', secure: this.version > 0, own: null })
          if (this.version) await this.renew()
        })
        void this.negotiate()
        this.send(15, { any: 100 })
        this.speaking(true)
        break
      case 5:
        this.here.add(d.user_id)
        this.hear(d.user_id, d.ssrc)
        break
      // Meant for cameras, but it also says which sound is whose.
      case 12:
        this.here.add(d.user_id)
        this.hear(d.user_id, d.audio_ssrc)
        break
      case 11:
        for (const id of d.user_ids ?? []) this.here.add(id)
        this.pause = 1000
        this.speaking(true)
        break
      case 13:
        this.here.delete(d.user_id)
        this.lose(d.user_id)
        break
      case 21:
        this.keys(async () => {
          this.changes.set(d.transition_id, { version: d.protocol_version, own: d.protocol_version ? this.own : null })
          if (d.transition_id === 0) this.execute(0)
          else this.send(23, { transition_id: d.transition_id })
        })
        break
      case 22:
        this.keys(async () => this.execute(d.transition_id))
        break
      case 24:
        if (d.epoch === 1) this.keys(async () => { this.version = d.protocol_version; await this.renew() })
        break
    }
  }

  // ---- sound ---------------------------------------------------------------

  /** Shows the browser's offer to Discord. */
  private async introduce(): Promise<void> {
    await this.workerReady
    if (this.done) return
    const offer = await this.pc.createOffer()
    await this.pc.setLocalDescription(offer)
    this.offer = readOffer(this.pc.localDescription!.sdp)
    this.slots = [{ mid: this.sending.mid!, sends: true }]
    this.open = this.sending.mid
    this.send(1, {
      protocol: 'webrtc',
      data: this.offer.fragment,
      sdp: this.offer.fragment,
      rtc_connection_id: crypto.randomUUID(),
      codecs: [{ name: 'opus', type: 'audio', priority: 1000, payload_type: this.offer.opus, rtx_payload_type: null }]
    })
  }

  private hear(userId: string, ssrc: number): void {
    if (userId === this.place.userId || !ssrc || this.people.get(userId) === ssrc) return
    // This sound had another owner, or none yet.
    for (const [id, x] of this.people)
      if (x === ssrc) {
        this.people.delete(id)
        this.on.sound(id, null)
      }
    this.people.set(userId, ssrc)
    if (!userId.startsWith('?')) this.tell({ kind: 'who', ssrc, userId })
    this.searching = false
    void this.negotiate()
  }

  private heed(m: FromWorker): void {
    if (this.done) return
    if (m.kind === 'count') this.counted?.(m.count)
    if (m.kind === 'found' && m.userId && !this.isHere(m.userId)) {
      // The last words of someone who just left.
      this.tell({ kind: 'gone', ssrc: m.ssrc })
      return
    }
    if (m.kind === 'found') {
      this.mixes = 0
      const missing = this.missing()
      this.hear(m.userId ?? (missing.length === 1 ? missing[0] : `?${m.ssrc}`), m.ssrc)
    }
    if (m.kind === 'mixed') {
      const mid = this.slots[m.slot]?.mid
      if (mid && m.slot) {
        this.spoiled.add(mid)
        if (!this.searching) {
          this.mixes++
          if (this.open === mid) this.open = null
        }
        if (this.sources.delete(mid)) void this.negotiate()
      }
    }
    if (m.kind === 'voice') {
      this.quietSince = Date.now()
      if (this.searching && [...this.people.values()].includes(m.ssrc)) {
        this.proven = true
        this.stopSearch()
      }
    }
    if (m.kind === 'locked') {
      this.note('voices do not open')
      this.mend()
    }
  }

  /** Not too often: each repair makes the others work too. */
  private mend(): void {
    if (Date.now() - this.repairedAt < 10_000 * Math.min(6, this.repairs)) return
    this.repairs++
    this.repairedAt = Date.now()
    this.repair()
  }

  /** Those in the call whose sound address is unknown. */
  private missing(): string[] {
    return [...this.here].filter((id) => id !== this.place.userId && !this.people.has(id))
  }

  /** When nobody talks, listens for those Discord did not announce. */
  private search(): void {
    this.check()
    if (!this.live || this.done) return
    const now = Date.now()
    if (this.searching) {
      // Not sure it works in this browser: never keep people on hold for long.
      if (this.sources.size && !this.proven && now - this.searchedAt > 1500) this.stopSearch()
      return
    }
    if (this.open || this.searches > 40 || (this.sources.size && now - this.quietSince < this.pause) || !this.missing().some(this.on.talks)) return
    this.searching = true
    this.searches++
    this.searchedAt = now
    void this.negotiate()
  }

  private stopSearch(): void {
    // Nobody found: search less often.
    this.pause = Math.min(30_000, this.pause * 2)
    this.quietSince = Date.now()
    this.searching = false
    this.open = null
    this.on.sound(STRANGERS, null)
    void this.negotiate()
  }

  /** Numbers only: what arrives and what opens. */
  async report(): Promise<object> {
    const counted = new Promise<object>((resolve) => {
      this.counted = resolve
      setTimeout(() => resolve({}), 1000)
    })
    this.tell({ kind: 'count' })
    let packets = 0
    let out = 0
    let level = 0
    let energy = 0
    for (const r of (await this.pc.getStats()).values()) {
      if (r.type === 'inbound-rtp') {
        packets += r.packetsReceived ?? 0
        energy += r.totalAudioEnergy ?? 0
      }
      if (r.type === 'outbound-rtp') out += r.packetsSent ?? 0
      if (r.type === 'media-source') level = r.totalAudioEnergy ?? 0
    }
    return {
      link: this.pc.connectionState, dave: this.version, group: this.group.size, key: !!this.own, there: this.here.size - 1, announced: this.people.size,
      slots: this.sources.size, open: !!this.open, searches: this.searches, spoiled: this.spoiled.size, proven: this.proven, repairs: this.repairs, stuck: this.stuckTries, present: this.on.present().length, packets, energy: +energy.toFixed(4), out, mic: +level.toFixed(4), frames: await counted, notes: this.notes
    }
  }

  private lose(userId: string): void {
    const ssrc = this.people.get(userId)
    if (ssrc === undefined) return
    this.people.delete(userId)
    this.tell({ kind: 'gone', ssrc })
    this.on.sound(userId, null)
    void this.negotiate()
  }

  /** Gives each person a slot to be heard, then tells the browser. */
  private negotiate(): Promise<unknown> {
    return (this.soundWork = this.soundWork.then(async () => {
      if (this.done || !this.server || !this.offer) return
      const { searching } = this
      const heard: [string, RTCRtpReceiver][] = []
      for (const [mid, s] of this.sources) if (this.people.get(s.userId) !== s.ssrc) this.sources.delete(mid)
      const placed = new Set([...this.sources.values()].map((s) => s.userId))
      // The slot where someone was found is the best one for them.
      const free = this.slots.filter((s) => !s.sends && !this.sources.has(s.mid) && !this.spoiled.has(s.mid)).map((s) => s.mid).sort((a, b) => Number(b === this.open) - Number(a === this.open))
      const added: [RTCRtpTransceiver, Source | null][] = []
      const add = (source: Source | null): void => {
        const transceiver = this.pc.addTransceiver('audio', { direction: 'recvonly' })
        this.attach(transceiver.receiver, 'receive', this.slots.length + added.length)
        added.push([transceiver, source])
      }
      for (const [userId, ssrc] of this.people) {
        if (placed.has(userId)) continue
        const mid = free.shift()
        if (!mid) {
          add({ userId, ssrc })
          continue
        }
        this.sources.set(mid, { userId, ssrc })
        if (mid !== this.open) this.tell({ kind: 'reuse', slot: this.slots.findIndex((s) => s.mid === mid) })
        heard.push([userId, this.transceivers.get(mid)!.receiver])
      }
      const strangers = searching && !this.transceivers.has(this.open ?? '')
      if (strangers) add(null)
      // Once someone has a slot, the microphone's only sends.
      const first = this.slots[0].mid
      const total = this.sources.size + added.filter(([, s]) => s).length
      if (total && this.open === first) {
        this.open = null
        this.on.sound(STRANGERS, null)
      }
      // Unknown sounds keep coming and nobody can tell whose: with two slots receiving, they are refused.
      const wary = !!total && this.mixes > 8
      this.sending.direction = this.open === first || wary ? 'sendrecv' : 'sendonly'
      for (const [mid, x] of this.transceivers) x.direction = (searching ? mid === this.open && !strangers : this.sources.has(mid) || mid === this.open) ? 'recvonly' : 'inactive'
      if (added.length || this.pc.signalingState === 'stable') await this.pc.setLocalDescription(await this.pc.createOffer())
      for (const [transceiver, source] of added) {
        const mid = transceiver.mid!
        this.slots.push({ mid, sends: false })
        this.transceivers.set(mid, transceiver)
        if (source) {
          this.sources.set(mid, source)
          heard.push([source.userId, transceiver.receiver])
        }
        if (!source || (total === 1 && !wary)) this.open = mid
      }
      if (!searching && this.sources.size > 1) this.open = null
      await this.pc.setRemoteDescription({ type: 'answer', sdp: writeAnswer(this.server, this.offer, this.slots, searching ? new Map() : this.sources, this.open, wary) })
      for (const [userId, receiver] of heard) this.on.sound(userId, receiver)
      if (strangers || this.open === first) this.on.sound(STRANGERS, added.at(-1)?.[0].receiver ?? this.sending.receiver)
      else if (!searching) this.on.sound(STRANGERS, null)
    }).catch((e) => {
      if (this.done) return
      console.error('Voice', e)
      this.end(0)
    }))
  }

  // ---- keys ----------------------------------------------------------------

  private keys(work: () => Promise<void>): void {
    this.keyWork = this.keyWork.then(() => (this.done ? undefined : work())).catch((e) => {
      this.note('keys: ' + String(e?.message ?? e).slice(0, 120))
      console.error('Voice keys', e)
    })
  }

  /** Leaves the group and asks to come back in. */
  private async renew(): Promise<void> {
    this.own = null
    this.sendBytes(26, await this.group.reset())
  }

  private async learn(transition: number): Promise<void> {
    this.transition = transition
    const secrets = await this.group.secrets()
    this.own = secrets[this.place.userId] ?? null
    this.tell({ kind: 'add', secrets })
    this.changes.set(transition, { version: this.version || PROTOCOL, own: this.own })
    if (transition === 0) this.execute(0)
    else this.send(23, { transition_id: transition })
  }

  private execute(transition: number): void {
    const change = this.changes.get(transition)
    if (!change) return
    this.changes.delete(transition)
    this.version = change.version
    this.tell({ kind: 'use', secure: change.version > 0, own: change.own })
    this.on.secure(change.version > 0)
    this.note(`talk with key ${!!change.own}`)
    this.speaking(true)
  }

  private receiveKeys(b: Uint8Array): void {
    const view = new DataView(b.buffer, b.byteOffset)
    this.seq = view.getUint16(0)
    const op = b[2]
    const body = b.slice(3)
    this.note(`key op ${op}${op === 29 || op === 30 ? ' t' + view.getUint16(3) : ''}`)
    if (op === 25) this.keys(() => this.group.setSender(body))
    if (op === 27)
      this.keys(async () => {
        try {
          const commit = await this.group.proposals(body)
          this.note(commit ? `commit sent ${commit.length}` : 'nothing to commit')
          if (commit) this.sendBytes(28, commit)
        } catch (e) {
          // Out of step with the group: whoever waits to come in would never be heard.
          this.note('proposals: ' + String((e as Error)?.message ?? e).slice(0, 120))
          this.mend()
        }
      })
    if (op === 29 || op === 30) {
      const transition = view.getUint16(3)
      this.keys(async () => {
        try {
          if (op === 30) await this.group.welcome(body.slice(2))
          else if (!(await this.group.commit(body.slice(2)))) return
          await this.learn(transition)
        } catch (e) {
          this.note('refused: ' + String((e as Error)?.message ?? e).slice(0, 120))
          console.warn('Voice group refused', e)
          this.send(31, { transition_id: transition })
          await this.renew()
        }
      })
    }
  }
}
