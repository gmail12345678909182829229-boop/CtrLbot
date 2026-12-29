/**
 * Discord's voice server does not speak full SDP, the language browsers use to agree on a call.
 * It takes a few lines of the browser's offer, gives back where to connect, and the rest of the
 * answer is written here.
 */

/** One media line of the browser's offer. */
export interface Slot {
  mid: string
  /** Sends the microphone. Others receive one person each. */
  sends: boolean
}

/** A person whose sound arrives in a slot. */
export interface Source {
  userId: string
  ssrc: number
}

export interface Offer {
  /** What Discord gets. */
  fragment: string
  opus: number
  ssrc: number
  extensions: string[]
}

const lines = (sdp: string): string[] => sdp.split(/\r?\n/)

export function readOffer(sdp: string): Offer {
  const all = lines(sdp)
  const opus = Number(all.map((l) => /^a=rtpmap:(\d+) opus\/48000/i.exec(l)?.[1]).find(Boolean) ?? 111)
  return {
    fragment: [...new Set(all.filter((l) => /^a=(extmap-allow-mixed|ice-|fingerprint|extmap:)/i.test(l) || /^a=rtpmap:\d+ opus\//i.test(l)))].join('\n'),
    opus,
    ssrc: Number(all.map((l) => /^a=ssrc:(\d+) cname:/.exec(l)?.[1]).find(Boolean) ?? 0),
    extensions: [...new Set(all.filter((l) => /^a=extmap:\d+(\/\w+)? \S*(ssrc-audio-level|transport-wide-cc)/.test(l)).map((l) => l.replace(/^(a=extmap:\d+)\/\w+/, '$1')))]
  }
}

/** Where to connect, from Discord. Throws when a part is missing. */
export function readServer(sdp: string): string[] {
  const all = lines(sdp.replace(/\\r\\n|\\n/g, '\n')).map((l) => l.trim())
  const first = (start: string): string => {
    const found = all.find((l) => l.startsWith(start))
    if (!found) throw new Error('Incomplete voice server answer: ' + start)
    return found
  }
  first('a=candidate:')
  return [first('c='), first('a=ice-ufrag:'), first('a=ice-pwd:'), first('a=fingerprint:'), ...new Set(all.filter((l) => l.startsWith('a=candidate:')))]
}

/**
 * @param open The slot that receives sounds nobody announced, if there is one.
 * @param wary Unknown sounds are refused, by letting the first slot receive as well.
 */
export function writeAnswer(server: string[], offer: Offer, slots: Slot[], sources: Map<string, Source>, open: string | null, wary = false): string {
  const [address, ...transport] = server
  const out = ['v=0', 'o=- 1420070400000 0 IN IP4 127.0.0.1', 's=-', 't=0 0', `a=group:BUNDLE ${slots.map((s) => s.mid).join(' ')}`, 'a=msid-semantic: WMS *']
  for (const { mid, sends } of slots) {
    const from = sources.get(mid)
    out.push(
      `m=audio 9 UDP/TLS/RTP/SAVPF ${offer.opus}`,
      address,
      ...transport,
      'a=setup:passive',
      `a=mid:${mid}`,
      `a=${sends ? (mid === open || wary ? 'sendrecv' : 'recvonly') : from || mid === open ? 'sendonly' : 'inactive'}`,
      'a=rtcp-mux',
      `a=rtpmap:${offer.opus} opus/48000/2`,
      `a=fmtp:${offer.opus} minptime=10;useinbandfec=1;usedtx=1`,
      `a=rtcp-fb:${offer.opus} transport-cc`,
      'a=maxptime:60',
      ...offer.extensions
    )
    if (from) out.push(`a=msid:${from.userId}-${from.ssrc} a${from.userId}-${from.ssrc}`, `a=ssrc:${from.ssrc} cname:${from.userId}-${from.ssrc}`)
  }
  return out.join('\r\n') + '\r\n'
}
