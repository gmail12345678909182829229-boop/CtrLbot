/** Voice messages: recorded here, then written as Opus in an Ogg file, the form Discord plays on every device. */

import { readNote } from './discord/rest'
import { openingOf, readOgg, readWebm, toCaf, toWav, toWebm, type Packet, type Sound } from './opus'
import { webkit } from './voice/support'

export interface VoiceNote {
  file: File
  secs: number
  /** Loudness along the message, for the little bars. */
  wave: string
}

const RATE = 48000

const CRC = Uint32Array.from({ length: 256 }, (_, i) => {
  let r = i << 24
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1
  return r >>> 0
})

/** One Ogg page with whole packets in it. */
function page(packets: Uint8Array[], at: number, index: number, flags: number): Uint8Array {
  const lacing = packets.flatMap((p) => [...Array<number>(Math.floor(p.length / 255)).fill(255), p.length % 255])
  const head = new Uint8Array(27 + lacing.length)
  const v = new DataView(head.buffer)
  head.set([0x4f, 0x67, 0x67, 0x53, 0, flags])
  v.setBigInt64(6, BigInt(at), true)
  v.setUint32(14, 0x4c525443, true)
  v.setUint32(18, index, true)
  head[26] = lacing.length
  head.set(lacing, 27)
  const out = new Uint8Array(head.length + packets.reduce((n, p) => n + p.length, 0))
  out.set(head)
  let to = head.length
  for (const p of packets) { out.set(p, to); to += p.length }
  let crc = 0
  for (const b of out) crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ b) & 255]) >>> 0
  new DataView(out.buffer).setUint32(22, crc, true)
  return out
}

function ogg({ packets, channels, skip: SKIP }: Sound, total: number): Uint8Array[] {
  const head = openingOf({ packets, channels, skip: SKIP })
  const name = new TextEncoder().encode('CtrLbot')
  const tags = new Uint8Array(8 + 4 + name.length + 4)
  tags.set(new TextEncoder().encode('OpusTags'))
  new DataView(tags.buffer).setUint32(8, name.length, true)
  tags.set(name, 12)
  const pages = [page([head], 0, 0, 2), page([tags], 0, 1, 0)]
  let at = 0
  for (let i = 0; i < packets.length; i += 25) {
    const part = packets.slice(i, i + 25)
    at += part.reduce((n, p) => n + p.samples, 0)
    const last = i + 25 >= packets.length
    pages.push(page(part.map((p) => p.data), last ? Math.min(at, total + SKIP) : at, pages.length, last ? 4 : 0))
  }
  return pages
}

async function encode(sound: Float32Array<ArrayBuffer>): Promise<Uint8Array[]> {
  const packets: Packet[] = []
  let failure: unknown
  const encoder = new AudioEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      packets.push({ data, samples: Math.round(((chunk.duration ?? 20_000) * RATE) / 1e6) })
    },
    error: (e) => { failure = e }
  })
  encoder.configure({ codec: 'opus', sampleRate: RATE, numberOfChannels: 1, bitrate: 48_000 })
  for (let i = 0; i < sound.length; i += RATE) {
    const data = sound.slice(i, i + RATE)
    const part = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: data.length, numberOfChannels: 1, timestamp: Math.round((i / RATE) * 1e6), data })
    encoder.encode(part)
    part.close()
  }
  await encoder.flush()
  encoder.close()
  if (failure || !packets.length) throw failure ?? new Error('Empty sound')
  return ogg({ packets, channels: 1, skip: 312 }, sound.length)
}

function waveform(sound: Float32Array): string {
  const n = Math.max(1, Math.min(256, Math.ceil((sound.length / RATE) * 10)))
  const step = sound.length / n
  const loud = Array.from({ length: n }, (_, i) => {
    let sum = 0
    const from = Math.floor(i * step), to = Math.floor((i + 1) * step)
    for (let k = from; k < to; k++) sum += sound[k] ** 2
    return Math.sqrt(sum / Math.max(1, to - from))
  })
  return barsOf(loud)
}

function barsOf(all: number[]): string {
  const loud = all.length > 256 ? Array.from({ length: 256 }, (_, i) => all[Math.floor((i * all.length) / 256)]) : all.length ? all : [0]
  const top = Math.max(...loud, 0.02)
  return btoa(String.fromCharCode(...loud.map((x) => Math.round(Math.sqrt(x / top) * 255))))
}

const OPUS = 'audio/webm;codecs=opus'

/** Without an encoder, as on iPhones before iOS 26, the recording itself has to be Opus when it can. */
export const recorderFor = (mic: MediaStream): MediaRecorder =>
  new MediaRecorder(mic, typeof AudioEncoder === 'undefined' && MediaRecorder.isTypeSupported(OPUS) ? { mimeType: OPUS, audioBitsPerSecond: 48_000 } : {})

/** @param measured What was seen while recording, in case the browser cannot read its own file again. */
export async function makeNote(recorded: Blob, measured: { secs: number; bars: number[] }): Promise<VoiceNote> {
  const bytes = await recorded.arrayBuffer()
  // A copy: reading the sound empties the original.
  const webm = typeof AudioEncoder === 'undefined' && recorded.type.includes('webm') ? readWebm(new Uint8Array(bytes.slice(0))) : null
  let secs = Math.round(measured.secs * 100) / 100
  let wave = barsOf(measured.bars)
  let sound: Float32Array<ArrayBuffer> | null = null
  try {
    const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(bytes)
    sound = new Float32Array(buffer.length)
    for (let c = 0; c < buffer.numberOfChannels; c++) buffer.getChannelData(c).forEach((x, i) => { sound![i] += x / buffer.numberOfChannels })
    secs = Math.round(buffer.duration * 100) / 100
    wave = waveform(sound)
  } catch (e) {
    console.warn('Recording', e)
  }
  const file = (parts: Uint8Array[]): File => new File(parts as BlobPart[], 'voice-message.ogg', { type: 'audio/ogg' })
  if (sound && typeof AudioEncoder !== 'undefined')
    try {
      return { file: file(await encode(sound)), secs, wave }
    } catch (e) {
      console.warn('Opus', e)
    }
  if (webm) return { file: file(ogg(webm, webm.packets.reduce((n, p) => n + p.samples, 0) - webm.skip)), secs, wave }
  // An older browser: sent as it was recorded. Discord would take ".mp4" for a video.
  const type = recorded.type.split(';')[0] || 'audio/mp4'
  return { file: new File([recorded], 'voice-message.' + (type === 'audio/mp4' ? 'm4a' : type.split('/')[1]), { type }), secs, wave }
}

/** Whether voice messages have to be turned into something else to be heard here. */
export const mustConvert = (name: string): boolean => name === 'voice-message.ogg' && (webkit || !new Audio().canPlayType('audio/ogg; codecs="opus"'))

const ready = new Map<string, Promise<string>>()

/** iPhones do not play Discord's voice messages, or badly, but can read what is inside another file. */
export function convert(id: string, url: string): Promise<string> {
  const known = ready.get(id)
  if (known) return known
  const work = readNote(url).then(async (b) => {
    const sound = readOgg(b)
    if (!sound) throw new Error('Not Opus')
    const length = sound.packets.reduce((n, p) => n + p.samples, 0) / RATE
    for (const make of [() => toWebm(sound), () => toCaf(sound), () => new Uint8Array(b)])
      for (const rate of [24_000, RATE])
        try {
          const file = make()
          if (!file) break
          const out = await new OfflineAudioContext(1, 1, rate).decodeAudioData(file.buffer)
          // Some versions give a piece of it without a word.
          if (out.duration > length * 0.9) return URL.createObjectURL(new Blob([toWav(out.getChannelData(0), out.sampleRate)], { type: 'audio/wav' }))
        } catch {
          // The next form.
        }
    throw new Error('No way to read it')
  })
  work.catch(() => ready.delete(id))
  ready.set(id, work)
  if (ready.size > 30) {
    const [old, made] = ready.entries().next().value!
    ready.delete(old)
    void made.then(URL.revokeObjectURL, () => {})
  }
  return work
}
