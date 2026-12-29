/** Opus sound, taken out of a file and put in another: iPhones do not read the one Discord uses. */

export interface Packet {
  data: Uint8Array
  /** At 48 kHz, whatever the sound was. */
  samples: number
}
export interface Sound {
  packets: Packet[]
  channels: number
  /** Samples at the start that are not to be heard. */
  skip: number
}
type Bytes = Uint8Array<ArrayBuffer>

const text = (s: string): Uint8Array => new TextEncoder().encode(s)
const join = (parts: Uint8Array[]): Bytes => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let to = 0
  for (const p of parts) { out.set(p, to); to += p.length }
  return out
}

/** How long a packet lasts is written in its first byte or two (RFC 6716, 3.1). */
export function samplesOf(p: Uint8Array): number {
  const kind = p[0] >> 3
  const frame = kind < 12 ? [480, 960, 1920, 2880][kind & 3] : kind < 16 ? [480, 960][kind & 1] : [120, 240, 480, 960][kind & 3]
  return frame * [1, 2, 2, (p[1] ?? 0) & 63][p[0] & 3]
}

const isHead = (p: Uint8Array): boolean => p.length >= 19 && String.fromCharCode(...p.subarray(0, 8)) === 'OpusHead'

/** Null when it is something else than Opus in Ogg. */
export function readOgg(b: Uint8Array): Sound | null {
  const v = new DataView(b.buffer, b.byteOffset, b.length)
  const whole: Uint8Array[] = []
  let part: Uint8Array[] = []
  for (let at = 0; at + 27 <= b.length && v.getUint32(at) === 0x4f676753; ) {
    const n = b[at + 26]
    let from = at + 27 + n
    for (let i = 0, start = from; i < n; i++) {
      const size = b[at + 27 + i]
      from += size
      if (size < 255 || i === n - 1) {
        part.push(b.subarray(start, from))
        start = from
      }
      // A size of 255 means that the packet goes on.
      if (size < 255) {
        whole.push(part.length > 1 ? join(part) : part[0])
        part = []
      }
    }
    at = from
  }
  if (!whole[0] || !isHead(whole[0])) return null
  const packets = whole.slice(2).filter((p) => p.length).map((data) => ({ data, samples: samplesOf(data) }))
  return packets.length ? { packets, channels: whole[0][9], skip: whole[0][10] | (whole[0][11] << 8) } : null
}

/** Reads the number at the start of an element of a WebM file. */
function readSize(b: Uint8Array, at: number, keep: boolean): [value: number, next: number] {
  const length = Math.clz32(b[at]) - 23
  let value = keep ? b[at] : b[at] & (0xff >> length)
  let unknown = value === 0xff >> length
  for (let i = 1; i < length; i++) {
    value = value * 256 + b[at + i]
    unknown &&= b[at + i] === 0xff
  }
  // Written while recording: goes on to the end.
  return [!keep && unknown ? Infinity : value, at + length]
}

/** What a browser records as WebM. */
export function readWebm(b: Uint8Array): Sound | null {
  const packets: Packet[] = []
  let head: Uint8Array | null = null
  const walk = (at: number, end: number): void => {
    while (at < end && b[at]) {
      const [id, next] = readSize(b, at, true)
      const [size, from] = readSize(b, next, false)
      const to = Math.min(end, from + size)
      // Segment, tracks, one track, group of blocks, block with its length.
      if ([0x18538067, 0x1654ae6b, 0xae, 0x1f43b675, 0xa0].includes(id)) {
        walk(from, to)
      } else if (id === 0x63a2) head = b.subarray(from, to)
      else if (id === 0xa3 || id === 0xa1) {
        // Track number, time, flags. Blocks with several packets are not made by recorders.
        const data = b.subarray(readSize(b, from, false)[1] + 3, to)
        if (data.length) packets.push({ data, samples: samplesOf(data) })
      }
      at = to
    }
  }
  walk(0, b.length)
  const h = head as Uint8Array | null
  return h && isHead(h) && packets.length ? { packets, channels: h[9], skip: h[10] | (h[11] << 8) } : null
}

export function openingOf({ channels, skip }: Sound): Uint8Array {
  const head = new Uint8Array(19)
  head.set(text('OpusHead'))
  head.set([1, channels], 8)
  const v = new DataView(head.buffer)
  v.setUint16(10, skip, true)
  v.setUint32(12, 48000, true)
  return head
}

export function toWebm(s: Sound): Bytes {
  const number = (n: number): Uint8Array => {
    const out: number[] = []
    do { out.unshift(n % 256); n = Math.floor(n / 256) } while (n)
    return new Uint8Array(out)
  }
  const real = (n: number): Uint8Array => {
    const out = new Uint8Array(8)
    new DataView(out.buffer).setFloat64(0, n)
    return out
  }
  const element = (id: number, ...inside: Uint8Array[]): Uint8Array => {
    const body = join(inside)
    const size = new Uint8Array(8)
    new DataView(size.buffer).setUint32(4, body.length)
    size[0] = 1
    return join([number(id), size, body])
  }
  const clusters: Uint8Array[] = []
  let blocks: Uint8Array[] = []
  let first = 0
  let at = 0
  const close = (): void => {
    if (blocks.length) clusters.push(element(0x1f43b675, element(0xe7, number(first)), ...blocks))
    blocks = []
  }
  for (const { data, samples } of s.packets) {
    const ms = Math.round(at / 48)
    if (ms - first > 5000) close()
    if (!blocks.length) first = ms
    const t = ms - first
    blocks.push(element(0xa3, new Uint8Array([0x81, t >> 8, t & 255, 0x80]), data))
    at += samples
  }
  close()
  return join([
    element(0x1a45dfa3, element(0x4286, number(1)), element(0x42f7, number(1)), element(0x42f2, number(4)), element(0x42f3, number(8)), element(0x4282, text('webm')), element(0x4287, number(4)), element(0x4285, number(2))),
    element(0x18538067,
      element(0x1549a966, element(0x2ad7b1, number(1_000_000)), element(0x4489, real(at / 48)), element(0x4d80, text('CtrLbot')), element(0x5741, text('CtrLbot'))),
      element(0x1654ae6b, element(0xae, element(0xd7, number(1)), element(0x73c5, number(1)), element(0x83, number(2)), element(0x86, text('A_OPUS')), element(0x56aa, number(Math.round((s.skip / 48000) * 1e9))), element(0x56bb, number(80_000_000)), element(0x63a2, openingOf(s)), element(0xe1, element(0xb5, real(48000)), element(0x9f, number(s.channels))))),
      ...clusters)
  ])
}

/** The only file with Opus that older iPhones know. Null when its packets do not all last as long. */
export function toCaf(s: Sound): Bytes | null {
  const [{ samples }] = s.packets
  if (s.packets.some((p) => p.samples !== samples)) return null
  const chunk = (name: string, ...inside: Uint8Array[]): Uint8Array => {
    const body = join(inside)
    const size = new Uint8Array(8)
    new DataView(size.buffer).setUint32(4, body.length)
    return join([text(name), size, body])
  }
  const about = new Uint8Array(32)
  const a = new DataView(about.buffer)
  a.setFloat64(0, 48000)
  about.set(text('opus'), 8)
  a.setUint32(20, samples)
  a.setUint32(24, s.channels)
  const table = new Uint8Array(24)
  const v = new DataView(table.buffer)
  v.setUint32(4, s.packets.length)
  v.setUint32(12, s.packets.length * samples - s.skip)
  v.setUint32(16, s.skip)
  const sizes = s.packets.flatMap(({ data: { length: n } }) => (n < 128 ? [n] : [0x80 | (n >> 7), n & 127]))
  return join([text('caff'), new Uint8Array([0, 1, 0, 0]), chunk('desc', about), chunk('pakt', table, new Uint8Array(sizes)), chunk('data', new Uint8Array(4), ...s.packets.map((p) => p.data))])
}

/** The plainest sound file: everything plays it. */
export function toWav(sound: Float32Array, rate: number): Bytes {
  const out = new Uint8Array(44 + sound.length * 2)
  const v = new DataView(out.buffer)
  out.set(text('RIFF'))
  v.setUint32(4, 36 + sound.length * 2, true)
  out.set(text('WAVEfmt '), 8)
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  out.set(text('data'), 36)
  v.setUint32(40, sound.length * 2, true)
  for (let i = 0; i < sound.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sound[i])) * 32767, true)
  return out
}
