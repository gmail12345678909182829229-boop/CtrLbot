import { FrameKeys } from './frames'

/** The sound of a call goes through here between the microphone (or the network) and the browser. */
export type ToWorker =
  | { kind: 'pipe'; side: Side; slot: number; readable: ReadableStream; writable: WritableStream }
  | { kind: 'add'; secrets: Record<string, Uint8Array> }
  | { kind: 'use'; secure: boolean; own: Uint8Array | null }
  | { kind: 'who'; ssrc: number; userId: string }
  | { kind: 'gone'; ssrc: number }
  /** This slot now belongs to someone else. */
  | { kind: 'reuse'; slot: number }
  | { kind: 'count' }
export type FromWorker =
  /** A sound nobody announced. Without its owner when it is not encrypted. */
  | { kind: 'found'; ssrc: number; userId: string | null }
  /** Two people came through the same slot: browsers then lose the first one. */
  | { kind: 'mixed'; slot: number }
  /** Someone talks. */
  | { kind: 'voice'; ssrc: number }
  /** The voice of someone has not opened for a while: the keys are out of step. */
  | { kind: 'locked' }
  | { kind: 'count'; count: typeof count }
  /** From now on nothing said to this worker is lost. */
  | { kind: 'ready' }
export type Side = 'send' | 'receive'

interface EncodedFrame {
  data: ArrayBuffer
  getMetadata(): { synchronizationSource?: number }
}

const keys = new FrameKeys()
const who = new Map<number, string>()
const strangers = new Set<number>()
/** Who came through each slot. */
const through = new Map<number, number>()
const mixed = new Set<number>()
/** Since when each voice does not open, and how many frames were lost. */
const shut = new Map<number, { since: number; frames: number }>()
const count = { sent: 0, arrived: 0, opened: 0, shut: 0, refused: 0 }
let told = 0

const say = (m: FromWorker): void => self.postMessage(m)

async function hear(frame: EncodedFrame, data: Uint8Array, slot: number): Promise<Uint8Array | null> {
  const ssrc = frame.getMetadata().synchronizationSource ?? -1
  if (!through.has(slot)) through.set(slot, ssrc)
  else if (through.get(slot) !== ssrc && !mixed.has(slot)) {
    mixed.add(slot)
    say({ kind: 'mixed', slot })
  }
  const known = who.get(ssrc)
  const { data: result, by, sealed } = await keys.openBy(known, data)
  count.arrived++
  if (result) count.opened++
  else if (sealed) count.shut++
  else count.refused++
  if (by) {
    shut.delete(ssrc)
    if (by !== known) {
      who.set(ssrc, by)
      say({ kind: 'found', ssrc, userId: by })
    }
  } else if (sealed) {
    const s = shut.get(ssrc) ?? { since: Date.now(), frames: 0 }
    s.frames++
    shut.set(ssrc, s)
    if (s.frames > 100 && Date.now() - s.since > 3000) {
      shut.delete(ssrc)
      say({ kind: 'locked' })
    }
  } else if (result && data.length > 3 && !keys.secure && !known && !strangers.has(ssrc)) {
    strangers.add(ssrc)
    say({ kind: 'found', ssrc, userId: null })
  }
  // Anything longer than a few bytes is a voice, not silence.
  if (data.length > 50 && Date.now() - told > 200) {
    told = Date.now()
    say({ kind: 'voice', ssrc })
  }
  return result
}

function pipe(readable: ReadableStream, writable: WritableStream, side: Side, slot: number): void {
  const change = new TransformStream<EncodedFrame, EncodedFrame>({
    async transform(frame, out) {
      try {
        const data = new Uint8Array(frame.data)
        const result = side === 'send' ? await keys.seal(data) : await hear(frame, data, slot)
        if (!result) return
        if (side === 'send') count.sent++
        if (result !== data) frame.data = result.slice().buffer as ArrayBuffer
        out.enqueue(frame)
      } catch {
        // One lost frame is 20 ms of silence. An error here would cut the sound for good.
      }
    }
  })
  readable.pipeThrough(change).pipeTo(writable).catch(() => {})
}

self.onmessage = ({ data: m }: MessageEvent<ToWorker>) => {
  if (m.kind === 'pipe') pipe(m.readable, m.writable, m.side, m.slot)
  else if (m.kind === 'add') keys.add(m.secrets)
  else if (m.kind === 'use') keys.use(m.secure, m.own)
  else if (m.kind === 'who') who.set(m.ssrc, m.userId)
  else if (m.kind === 'gone') {
    who.delete(m.ssrc)
    strangers.delete(m.ssrc)
    shut.delete(m.ssrc)
  } else if (m.kind === 'reuse') {
    through.delete(m.slot)
    mixed.delete(m.slot)
  } else say({ kind: 'count', count })
}

// How recent browsers hand over the sound.
self.addEventListener('rtctransform', (e) => {
  const { transformer } = e as Event & { transformer: { readable: ReadableStream; writable: WritableStream; options: { side: Side; slot: number } } }
  pipe(transformer.readable, transformer.writable, transformer.options.side, transformer.options.slot)
})

say({ kind: 'ready' })
