/** Voice messages: recorded here, then written as Opus in an Ogg file, the form Discord plays on every device. */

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

function ogg(packets: { data: Uint8Array; samples: number }[], total: number): Uint8Array[] {
  const SKIP = 312
  const head = new Uint8Array(19)
  head.set(new TextEncoder().encode('OpusHead'))
  head.set([1, 1], 8)
  const v = new DataView(head.buffer)
  v.setUint16(10, SKIP, true)
  v.setUint32(12, RATE, true)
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
  const packets: { data: Uint8Array; samples: number }[] = []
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
  return ogg(packets, sound.length)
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
  const top = Math.max(...loud, 0.02)
  return btoa(String.fromCharCode(...loud.map((x) => Math.round(Math.sqrt(x / top) * 255))))
}

export async function makeNote(recorded: Blob): Promise<VoiceNote> {
  const buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await recorded.arrayBuffer())
  const sound = new Float32Array(buffer.length)
  for (let c = 0; c < buffer.numberOfChannels; c++) buffer.getChannelData(c).forEach((x, i) => { sound[i] += x / buffer.numberOfChannels })
  const secs = Math.round(buffer.duration * 100) / 100
  const wave = waveform(sound)
  if (typeof AudioEncoder !== 'undefined')
    try {
      return { file: new File((await encode(sound)) as BlobPart[], 'voice-message.ogg', { type: 'audio/ogg' }), secs, wave }
    } catch (e) {
      console.warn('Opus', e)
    }
  // An older browser: sent as it was recorded.
  const type = recorded.type.split(';')[0] || 'audio/mp4'
  return { file: new File([recorded], 'voice-message.' + (type.split('/')[1] ?? 'mp4'), { type }), secs, wave }
}
