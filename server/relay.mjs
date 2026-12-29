// Discord refuses bot tokens sent with a browser User-Agent, and pages cannot change theirs.
// This passes each call on with the User-Agent Discord asks bots to use. It stores and logs nothing.
const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
const PATH = /^\/[\w@/:%.~-]+(\?[\w=&%.~+!'()*-]*)?$/

/** A voice message: pages may not read Discord's files themselves. No token goes with it. */
const NOTE = /^\/attachments\/\d+\/\d+\/voice-message\.ogg\?[\w=&]+$/
const NOTE_MAX = 26_000_000

const reply = (status, message) =>
  new Response(JSON.stringify({ code: 0, message }), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Relay': '1', 'Cache-Control': 'no-store' }
  })

export async function relay(request) {
  const h = request.headers
  const site = h.get('sec-fetch-site')
  if (request.method !== 'POST' || (site && site !== 'same-origin')) return reply(403, 'Forbidden')
  const method = h.get('x-relay-method') ?? ''
  const path = h.get('x-relay-path') ?? ''
  const token = h.get('x-relay-token') ?? ''
  if (method === 'GET' && NOTE.test(path)) {
    const res = await fetch('https://cdn.discordapp.com' + path, { redirect: 'manual' }).catch(() => null)
    if (!res) return reply(502, 'Discord unreachable')
    if (!res.ok || Number(res.headers.get('content-length')) > NOTE_MAX) return reply(res.ok ? 413 : res.status, 'No voice message')
    return new Response(res.body, { headers: { 'Content-Type': 'application/octet-stream', 'X-Relay': '1', 'Cache-Control': 'no-store' } })
  }
  if (!METHODS.has(method) || !PATH.test(path) || path.includes('..') || !/^[\w.-]{1,200}$/.test(token))
    return reply(400, 'Bad request')

  const headers = {
    Authorization: 'Bot ' + token,
    'User-Agent': `DiscordBot (${new URL(request.url).origin}, 1.0.0)`
  }
  const type = h.get('x-relay-type')
  if (type) headers['Content-Type'] = type
  const reason = h.get('x-relay-reason') ?? ''
  if (/^[\w%.!~*'()-]{1,3000}$/.test(reason)) headers['X-Audit-Log-Reason'] = reason
  const body = method === 'GET' ? undefined : await request.arrayBuffer()
  let res
  try {
    res = await fetch('https://discord.com/api/v10' + path, { method, headers, body, redirect: 'manual' })
  } catch (e) {
    console.error('Discord unreachable:', e.cause?.code ?? e.message)
    return reply(502, 'Discord unreachable')
  }
  return new Response(res.status === 204 ? null : await res.arrayBuffer(), {
    status: res.status,
    headers: { 'Content-Type': 'application/json', 'X-Relay': '1', 'Cache-Control': 'no-store' }
  })
}
