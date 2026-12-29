/** Encrypts and decrypts the sound itself, one frame at a time (20 ms), with the secrets of the call. */

const MARK = 0xfa
const TAG = 8
/** Silence that Discord's server makes up when someone mutes: the only frame it may send in clear. */
const isSilence = (b: Uint8Array): boolean => b.length === 3 && b[0] === 0xf8 && b[1] === 0xff && b[2] === 0xfe

const hmac = (key: Uint8Array): Promise<CryptoKey> => crypto.subtle.importKey('raw', key as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])

/** ExpandWithLabel of MLS (RFC 9420, 8.0), for outputs of at most 32 bytes. */
async function expand(secret: Uint8Array, label: string, generation: number, length: number): Promise<Uint8Array> {
  const name = new TextEncoder().encode('MLS 1.0 ' + label)
  const info = new Uint8Array(2 + 1 + name.length + 1 + 4 + 1)
  const view = new DataView(info.buffer)
  view.setUint16(0, length)
  info[2] = name.length
  info.set(name, 3)
  info[3 + name.length] = 4
  view.setUint32(4 + name.length, generation)
  info[info.length - 1] = 1
  return new Uint8Array(await crypto.subtle.sign('HMAC', await hmac(secret), info)).slice(0, length)
}

/** The key of one person changes every 2^24 frames. */
export class Ratchet {
  private keys = new Map<number, Promise<CryptoKey>>()
  private at = 0
  private secret: Promise<Uint8Array>

  constructor(base: Uint8Array) {
    this.secret = Promise.resolve(base)
  }

  key(generation: number): Promise<CryptoKey> {
    // Someone cannot jump ahead: a wild number would only cost time.
    if (generation > this.at + 16) return Promise.reject(new Error('Too far'))
    while (this.at <= generation) {
      const n = this.at++
      const secret = this.secret
      this.keys.set(n, secret.then((s) => expand(s, 'key', n, 16)).then((k) => crypto.subtle.importKey('raw', k as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt'])))
      this.secret = secret.then((s) => expand(s, 'secret', n, 32))
      this.keys.delete(n - 2)
    }
    return this.keys.get(generation) ?? Promise.reject(new Error('Too old'))
  }
}

function leb(value: number): number[] {
  const out: number[] = []
  while (value >= 0x80) {
    out.push(0x80 | (value & 0x7f))
    value = Math.floor(value / 128)
  }
  out.push(value)
  return out
}
function readLeb(b: Uint8Array, at: number, end: number): [value: number, next: number] {
  let value = 0
  for (let shift = 1; at < end; shift *= 128) {
    const x = b[at++]
    value += (x & 0x7f) * shift
    if (x < 0x80) return [value, at]
  }
  throw new Error('Bad number')
}

const algorithm = (nonce: number, additionalData: Uint8Array): AesGcmParams => {
  const iv = new Uint8Array(12)
  new DataView(iv.buffer).setUint32(8, nonce, true)
  return { name: 'AES-GCM', iv, additionalData: additionalData as BufferSource, tagLength: TAG * 8 }
}

export async function encrypt(ratchet: Ratchet, nonce: number, frame: Uint8Array): Promise<Uint8Array> {
  const key = await ratchet.key(nonce >>> 24)
  const sealed = new Uint8Array(await crypto.subtle.encrypt(algorithm(nonce, new Uint8Array()), key, frame as BufferSource))
  const n = leb(nonce)
  const out = new Uint8Array(sealed.length + n.length + 3)
  out.set(sealed)
  out.set([...n, TAG + n.length + 3, MARK, MARK], sealed.length)
  return out
}

interface Sealed {
  nonce: number
  /** Pieces left in clear: [start, length]. */
  open: [number, number][]
  /** Where the sound ends and the footer starts. */
  body: number
}

/** Null when it is not an encrypted frame. */
export function parse(b: Uint8Array): Sealed | null {
  const n = b.length
  if (n < TAG + 4 || b[n - 1] !== MARK || b[n - 2] !== MARK) return null
  const size = b[n - 3]
  if (size < TAG + 4 || size > n) return null
  try {
    const body = n - size
    const end = n - 3
    let [nonce, at] = readLeb(b, body + TAG, end)
    if (nonce > 0xffffffff) return null
    const open: [number, number][] = []
    let floor = 0
    while (at < end) {
      const [start, next] = readLeb(b, at, end)
      const [length, after] = readLeb(b, next, end)
      if (start < floor || start + length > body) return null
      open.push([start, length])
      floor = start + length
      at = after
    }
    return { nonce, open, body }
  } catch {
    return null
  }
}

export async function decrypt(ratchet: Ratchet, b: Uint8Array, s: Sealed): Promise<Uint8Array> {
  const key = await ratchet.key(s.nonce >>> 24)
  const tag = b.subarray(s.body, s.body + TAG)
  const shut: [number, number][] = []
  let at = 0
  for (const [start, length] of s.open) {
    if (start > at) shut.push([at, start - at])
    at = start + length
  }
  if (at < s.body) shut.push([at, s.body - at])
  const join = (parts: [number, number][], extra?: Uint8Array): Uint8Array => {
    const out = new Uint8Array(parts.reduce((sum, p) => sum + p[1], extra?.length ?? 0))
    let to = 0
    for (const [start, length] of parts) {
      out.set(b.subarray(start, start + length), to)
      to += length
    }
    if (extra) out.set(extra, to)
    return out
  }
  const plain = new Uint8Array(await crypto.subtle.decrypt(algorithm(s.nonce, join(s.open)), key, join(shut, tag) as BufferSource))
  const out = b.slice(0, s.body)
  let from = 0
  for (const [start, length] of shut) {
    out.set(plain.subarray(from, from + length), start)
    from += length
  }
  return out
}

/** How long the keys from before a change still open late frames. */
const GRACE = 10_000

/** Every key of the call. Lives in the worker, next to the sound. */
export class FrameKeys {
  /** False: this call is not encrypted end to end (a stage). */
  secure = false
  /** Until when frames in clear are let through, while the call changes. */
  private clearUntil = 0
  private mine: Ratchet | null = null
  private nonce = 0
  private people: { map: Record<string, Ratchet>; until: number }[] = []

  constructor(private now: () => number = Date.now) {}

  /** New secrets to listen with. They are used for talking only once the change is done. */
  add(secrets: Record<string, Uint8Array>): void {
    for (const p of this.people) p.until = Math.min(p.until, this.now() + GRACE)
    this.people = [{ map: Object.fromEntries(Object.entries(secrets).map(([id, s]) => [id, new Ratchet(s)])), until: Infinity }, ...this.people.filter((p) => p.until > this.now())]
  }

  /** The change is done: talk with this secret, or in clear when there is none to use. */
  use(secure: boolean, own: Uint8Array | null): void {
    if (this.secure !== secure || !secure) this.clearUntil = this.now() + GRACE
    this.secure = secure
    this.mine = own && new Ratchet(own)
    this.nonce = 0
  }

  async seal(frame: Uint8Array): Promise<Uint8Array | null> {
    if (!this.secure) return frame
    // Alone, or not in the group yet: better silence than a voice in clear.
    if (!this.mine) return null
    return encrypt(this.mine, this.nonce++, frame)
  }

  async open(userId: string | undefined, frame: Uint8Array): Promise<Uint8Array | null> {
    return (await this.openBy(userId, frame)).data
  }

  /** Also says whose key opened the frame: Discord does not always announce who a sound belongs to. */
  async openBy(userId: string | undefined, frame: Uint8Array): Promise<{ data: Uint8Array | null; by?: string; sealed: boolean }> {
    if (isSilence(frame)) return { data: frame, sealed: false }
    const sealed = parse(frame)
    if (!sealed) return { data: !this.secure || this.now() < this.clearUntil ? frame : null, sealed: false }
    for (const { map, until } of this.people) {
      if (until < this.now()) continue
      for (const id of userId && map[userId] ? [userId, ...Object.keys(map).filter((x) => x !== userId)] : Object.keys(map)) {
        const ratchet = map[id]
        if (!ratchet) continue
        try {
          return { data: await decrypt(ratchet, frame, sealed), by: id, sealed: true }
        } catch {
          // Try the next key.
        }
      }
    }
    return { data: null, sealed: true }
  }
}
