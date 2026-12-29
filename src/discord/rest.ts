import { MOCK_API, RELAY } from '../config'

export const NO_RELAY = -1

export class DiscordError extends Error {
  constructor(
    public status: number,
    public code: number,
    message: string
  ) {
    super(message)
  }
}

interface Options {
  body?: unknown
  files?: File[]
  /** Kept by Discord in the audit log. */
  reason?: string
}

/** The file of a voice message. Pages may not read it themselves, so the relay hands it over. */
export async function readNote(url: string): Promise<Uint8Array> {
  const { pathname, search } = new URL(url)
  const res = MOCK_API ? await fetch(url) : await fetch(RELAY, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'X-Relay-Method': 'GET', 'X-Relay-Path': pathname + search } })
  if (!res.ok) throw new Error('Voice message: ' + res.status)
  return new Uint8Array(await res.arrayBuffer())
}

/** Calls Discord through the site's own relay, or the Windows app (see server/relay.mjs for why). */
export class Rest {
  constructor(private token: string) {}

  private async call(method: string, path: string, type: string, body?: BodyInit, reason?: string): Promise<Response> {
    if (MOCK_API) {
      const headers: Record<string, string> = { Authorization: 'Bot ' + this.token }
      if (type) headers['Content-Type'] = type
      return fetch(MOCK_API + path, { method, headers, body })
    }
    const res = await fetch(RELAY, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-Relay-Method': method,
        'X-Relay-Path': path,
        'X-Relay-Token': this.token,
        'X-Relay-Type': type,
        ...(reason ? { 'X-Relay-Reason': encodeURIComponent(reason) } : {})
      },
      body
    })
    if (!res.headers.has('X-Relay')) throw new DiscordError(res.status, NO_RELAY, 'No relay')
    return res
  }

  async request<T = any>(method: string, path: string, opts: Options = {}): Promise<T> {
    let type = ''
    let body: BodyInit | undefined
    if (opts.files?.length) {
      const form = new FormData()
      form.append('payload_json', JSON.stringify(opts.body ?? {}))
      opts.files.forEach((f, i) => form.append(`files[${i}]`, f, f.name))
      const encoded = new Response(form)
      type = encoded.headers.get('Content-Type')!
      // Not a Blob: the Windows app would receive nothing.
      body = await encoded.arrayBuffer()
    } else if (opts.body !== undefined) {
      type = 'application/json'
      body = JSON.stringify(opts.body)
    }

    for (let attempt = 0; ; attempt++) {
      const res = await this.call(method, path, type, body, opts.reason)
      if (res.status === 204) return undefined as T
      const data = await res.json().catch(() => null)
      if (res.ok) return data as T
      const wait = Number(data?.retry_after)
      if (res.status === 429 && attempt < 4 && wait >= 0 && wait <= 15) {
        await new Promise((r) => setTimeout(r, wait * 1000 + 100))
        continue
      }
      throw new DiscordError(res.status, data?.code ?? 0, data?.message || `HTTP ${res.status}`)
    }
  }

  get = <T = any>(path: string) => this.request<T>('GET', path)
  post = <T = any>(path: string, body: unknown, files?: File[]) => this.request<T>('POST', path, { body, files })
  put = <T = any>(path: string, body?: unknown) => this.request<T>('PUT', path, { body })
  patch = <T = any>(path: string, body: unknown) => this.request<T>('PATCH', path, { body })
  delete = <T = any>(path: string) => this.request<T>('DELETE', path)
}
