// Minimal fake Discord (REST + gateway) to work on the interface without a real bot.
// Log in with the token "mock-token".
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

const TOKEN = 'mock-token'
let seq = 0
let next = 1n
const at = (minutesAgo) => String((BigInt(Date.now() - minutesAgo * 60_000 - 1420070400000) << 22n) + next++)
const timeOf = (id) => new Date(Number(BigInt(id) >> 22n) + 1420070400000).toISOString()

const user = (id, username, global_name, bot = false) => ({ id, username, global_name, bot, avatar: null, discriminator: '0' })
const ME = user('900000000000000001', 'nova', 'Nova', true)
const pic = (w, h, c) => `http://localhost:4100/img/${w}/${h}/${c}`
const LEA = user('900000000000000002', 'lea.m', 'Léa')
const TOM = { ...user('900000000000000003', 'tomtom', 'Tom'), public_flags: 64 | 512 | 4194304, accent_color: 0x6d28d9, banner: 'a_mock', primary_guild: { identity_guild_id: '800000000000000001', identity_enabled: true, tag: 'CTRL', badge: 'mock' } }
const INES = user('900000000000000004', 'ines_dev', 'Inès')
const MODO = user('900000000000000005', 'modobot', 'Modo', true)

const G = '800000000000000001'
const G2 = '800000000000000002'
const role = (id, name, color, position, permissions = '0', hoist = true) => ({ id, name, color, position, permissions, hoist, managed: false })
const ROLES = [
  role(G, '@everyone', 0, 0, String(0x400 | 0x800 | 0x10000 | 0x40 | 0x4000 | 0x8000), false),
  role('810000000000000001', 'Fondateur', 0xf2b84e, 5),
  role('810000000000000002', 'Nova', 0x7fc8a9, 4, '8'),
  role('810000000000000003', 'Équipe', 0xe5735f, 3),
  role('810000000000000004', 'Membres', 0, 1)
]
const member = (u, ...roles) => ({ user: u, nick: null, roles: roles.map((n) => '81000000000000000' + n), joined_at: '2024-03-02T10:00:00Z' })
const MEMBERS = [member(LEA, 1, 3), member(ME, 2), member(TOM, 3), member(INES, 4), member(MODO, 4)]
const ch = (id, type, name, parent_id = null, extra = {}) => ({ id: '82000000000000000' + id, type, name, parent_id: parent_id && '82000000000000000' + parent_id, position: id, guild_id: G, permission_overwrites: [], ...extra })
const CHANNELS = [
  ch(1, 4, 'Accueil'),
  ch(2, 5, 'annonces', 1, { permission_overwrites: [{ id: G, type: 0, allow: '0', deny: '2048' }] }),
  ch(3, 0, 'général', 1, { topic: 'On parle de tout, dans la bonne humeur.' }),
  ch(4, 4, 'Projet'),
  ch(5, 0, 'développement', 4),
  ch(6, 15, 'idées', 4),
  ch(7, 0, 'vide', 4),
  ch(8, 2, 'Salon vocal', 4)
]
const THREADS = [
  { ...ch(91, 11, 'Refonte du site', 5), id: '830000000000000001' },
  { ...ch(92, 11, 'Un mode sombre ?', 6), id: '830000000000000002' },
  { ...ch(93, 11, 'Soirée jeux du vendredi', 6), id: '830000000000000003' }
]
const guild = {
  id: G, name: 'Atelier Nova', icon: null, owner_id: LEA.id, member_count: MEMBERS.length, premium_tier: 0,
  roles: ROLES, channels: CHANNELS, threads: THREADS, members: MEMBERS,
  presences: [
    { user: { id: LEA.id }, status: 'online', client_status: { desktop: 'online' }, activities: [{ type: 0, name: 'Hollow Knight' }] },
    { user: { id: TOM.id }, status: 'idle', client_status: { mobile: 'idle', desktop: 'idle' }, activities: [{ type: 4, name: 'Custom Status', state: 'au calme', emoji: { name: '🌙' } }, { type: 2, name: 'Spotify', details: 'Une chanson', state: 'Un artiste', timestamps: { start: Date.now() - 60000 } }] },
    { user: { id: ME.id }, status: 'online', activities: [] },
    { user: { id: INES.id }, status: 'dnd', activities: [{ type: 4, name: 'Custom Status', state: 'en réunion' }] }
  ],
  voice_states: [{ user_id: TOM.id, channel_id: CHANNELS[7].id }], emojis: [], stickers: [{ id: '860000000000000001', name: 'Coucou', format_type: 1, available: true }]
}
const guild2 = {
  id: G2, name: 'Test & Co', icon: null, owner_id: TOM.id, member_count: 2, premium_tier: 0,
  roles: [role(G2, '@everyone', 0, 0, '1024', false), role('810000000000000098', 'Staff', 0x7fc8a9, 1)],
  channels: [{ ...ch(3, 0, 'lecture-seule'), id: '820000000000000099', guild_id: G2 }, { ...ch(4, 0, 'staff', null, { topic: 'Réservé', permission_overwrites: [{ id: G2, type: 0, allow: '0', deny: '1024' }, { id: '810000000000000098', type: 0, allow: '1024', deny: '0' }] }), id: '820000000000000098', guild_id: G2, last_message_id: at(500) }],
  threads: [], members: [member(ME), member(TOM)], presences: [], voice_states: [], emojis: []
}

const messages = new Map()
const listOf = (id) => messages.get(id) ?? messages.set(id, []).get(id)
function make(channel_id, author, content, minutesAgo, extra = {}) {
  const id = at(minutesAgo)
  const m = {
    id, channel_id, author, content, type: 0, timestamp: timeOf(id), edited_timestamp: null, attachments: [], embeds: [],
    components: [], mentions: [], mention_roles: [], reactions: [], pinned: false, ...extra
  }
  listOf(channel_id).push(m)
  const home = [...CHANNELS, ...THREADS].find((c) => c.id === channel_id)
  if (home) home.last_message_id = id
  return m
}

const GENERAL = CHANNELS[2].id
const LINES = ['Salut tout le monde', 'Quelqu’un a testé la dernière version ?', 'Oui, ça tourne bien chez moi.', 'Je regarde ça ce soir.', 'Pensez à mettre à jour vos rôles.', 'Ok parfait']
for (let i = 0; i < 180; i++) make(GENERAL, [LEA, TOM, INES][Math.floor(i / 2) % 3], `${LINES[i % LINES.length]} (${i + 1})`, 4000 - i * 15)
const image = (w, h, c) => ({ id: at(0), url: `http://localhost:4100/img/${w}/${h}/${c}`, filename: 'capture.svg', size: 24000, content_type: 'image/svg+xml', width: w, height: h })
make(GENERAL, LEA, '**Grande nouvelle** : la v2 est en ligne !\n- nouvelle page d’accueil\n- mode sombre\n> merci à toute l’équipe\nLe code : `npm run build`', 95, { pinned: true, reactions: [{ emoji: { id: null, name: '🎉' }, count: 4, me: false }, { emoji: { id: null, name: '❤️' }, count: 2, me: true }] })
make(GENERAL, TOM, 'Voilà à quoi ça ressemble', 90, { attachments: [image(800, 450, '5b8def'), image(400, 450, 'e5735f')] })
make(GENERAL, MODO, '', 60, {
  embeds: [{
    title: 'Règlement du serveur', url: 'https://example.com', description: 'Lis bien ces quelques points avant de poster.\n**Respect** avant tout.', color: 0xf2b84e,
    author: { name: 'Modo' }, footer: { text: 'Mis à jour par Léa' }, timestamp: new Date().toISOString(),
    fields: [{ name: 'Salons', value: 'Reste dans le sujet', inline: true }, { name: 'Liens', value: 'Pas de pub', inline: true }, { name: 'Aide', value: `Demande à <@${LEA.id}>`, inline: true }],
    thumbnail: { url: 'http://localhost:4100/img/160/160/7fc8a9' }
  }],
  components: [{ type: 1, components: [{ type: 2, style: 3, label: 'J’accepte' }, { type: 2, style: 4, label: 'Refuser' }, { type: 2, style: 5, label: 'Site', url: 'https://example.com' }] }]
})
const ask = make(GENERAL, INES, `<@${ME.id}> tu peux nous donner les stats ? ||c’est un secret||`, 12, { mentions: [ME] })
make(GENERAL, ME, 'Bien sûr : 5 membres, 7 salons.\n```js\nconst total = 5 + 7\n```', 10, { type: 19, message_reference: { message_id: ask.id }, referenced_message: ask })
make(CHANNELS[4].id, TOM, 'Le build passe.', 30)
make(THREADS[0].id, LEA, 'On en parle ici.', 30)
make(THREADS[1].id, INES, 'Je vote pour.', 30)

const sockets = new Set()
const emit = (t, d) => { for (const s of sockets) s.send(JSON.stringify({ op: 0, t, d, s: ++seq })) }
const guildOf = (channel) => (channel === '820000000000000099' ? G2 : [...CHANNELS, ...THREADS].some((c) => c.id === channel) ? G : undefined)
const emitMessage = (t, m) => {
  const g = guildOf(m.channel_id)
  const mem = MEMBERS.find((x) => x.user.id === m.author.id)
  emit(t, g ? { ...m, guild_id: g, member: mem && { ...mem, user: undefined } } : m)
}

const DM = '840000000000000001'
const people = [ME, LEA, TOM, INES, MODO]
const app = { id: ME.id, owner: { id: LEA.id }, name: 'Nova', description: 'Le bot de l’atelier.', approximate_guild_count: 2, flags: process.env.NO_INTENTS ? 0 : (1 << 13) | (1 << 15) | (1 << 19) }

const BANS = [{ user: user('900000000000000009', 'spammeur', 'Spammeur'), reason: 'Publicité' }]
const RULES = []
const LOGS = []
const log = (action_type, target_id, name) => LOGS.unshift({ id: at(0), action_type, target_id, user_id: ME.id, changes: name ? [{ key: 'name', old_value: name }] : [] })
let made = 100
const INVITES = [{ code: 'abc123', channel: { name: 'général' }, inviter: LEA, uses: 4, max_uses: 10, expires_at: null }]
const HOOKS = []
const EVENTS = []
const reactors = {}

const COMMANDS = [{ id: '700', name: 'ping', description: 'Répond pong', type: 1 }]
const answers = []
const typed = []

/** The rules Discord applies to messages made of containers. */
function check(body, was = 0, modal = false) {
  const flags = (body.flags ?? 0) | was
  const errors = []
  const ids = new Set()
  let count = 0, size = 0
  const v2 = !!(flags & 32768)
  if (v2 && !modal && (body.content || body.embeds?.length)) errors.push('content or embeds with V2')
  if (!v2 && !modal && body.components?.some((c) => c.type !== 1)) errors.push('V2 component without the flag')
  const walk = (c, parent) => {
    count++
    const bad = (x) => errors.push(`${parent}>${c.type}: ${x}`)
    if (c.custom_id !== undefined) { if (!c.custom_id || c.custom_id.length > 100) bad('custom_id'); if (ids.has(c.custom_id)) bad('duplicate ' + c.custom_id); ids.add(c.custom_id) }
    if ([2, 3, 5, 6, 7, 8].includes(c.type) && ![1, 9, 18].includes(parent)) bad('must be in a row')
    if (c.type === 1 && (!c.components.length || (c.components[0].type === 2 ? c.components.length > 5 : c.components.length > 1))) bad('row size')
    if (c.type === 2 && (c.style === 5 ? !c.url || c.custom_id : !c.custom_id)) bad('button link/id')
    if (c.type === 2 && !c.emoji && !c.label) bad('empty button')
    if (c.type === 2 && c.label?.length > 80) bad('label')
    if (c.type === 3) { if (!c.options?.length || c.options.length > 25) bad('options'); if (new Set(c.options.map((o) => o.value)).size !== c.options.length) bad('same values'); for (const o of c.options) if (!o.label || o.label.length > 100 || !o.value || o.value.length > 100 || o.description?.length > 100) bad('option') }
    if (c.type === 9 && (!c.components.length || c.components.length > 3 || !c.accessory)) bad('section')
    if (c.type === 10) { if (!c.content) bad('empty text'); size += c.content.length }
    if (c.type === 12 && (!c.items.length || c.items.some((i) => !/^https?:/.test(i.media.url)))) bad('gallery')
    if (c.type === 17 && (parent !== 0 || !c.components.length || (c.accent_color ?? 0) > 0xffffff)) bad('container')
    if (c.type === 18 && (!c.label || c.label.length > 45 || c.description?.length > 100)) bad('label')
    if (c.type === 4 && ((c.value?.length ?? 0) > (c.max_length ?? 4000) || c.value === '' || c.placeholder?.length > 100)) bad('text input')
    for (const x of c.components ?? []) walk(x, c.type)
    if (c.accessory) walk(c.accessory, 9)
    if (c.component) walk(c.component, 18)
  }
  for (const c of body.components ?? []) walk(c, 0)
  if (count > 40) errors.push('too many components: ' + count)
  if (size > 4000) errors.push('too much text: ' + size)
  if (v2 && !modal && !body.components?.length) errors.push('empty')
  if (modal && (!body.title || body.title.length > 45 || body.components.length > 5)) errors.push('modal')
  if (errors.length) console.log('INVALID', errors.join(' | '))
  return errors
}

function guildRoute(method, id, b, c, d, body) {
  const fail = (status, code, message) => ({ status, body: { code, message } })
  const g = id === G ? guild : guild2
  if (b === 'invites') return INVITES
  if (b === 'webhooks') return HOOKS
  if (b === 'scheduled-events') {
    if (method === 'POST') { EVENTS.push({ id: at(0), user_count: 0, status: 1, ...body }); return EVENTS.at(-1) }
    if (method === 'DELETE') { EVENTS.splice(EVENTS.findIndex((e) => e.id === c), 1); return null }
    return EVENTS
  }
  if (b === 'members' && d === 'roles') return null
  if (!b) { if (method === 'PATCH') { Object.assign(g, body, body.icon ? { icon: 'mockicon' } : {}); emit('GUILD_UPDATE', { ...g, channels: undefined, members: undefined }); log(1, id) } return g }
  if (b === 'channels') {
    if (method === 'PATCH') {
      for (const x of body) { const found = CHANNELS.find((y) => y.id === x.id); Object.assign(found, x); emit('CHANNEL_UPDATE', found) }
      return null
    }
    const { type, name, ...rest } = body
    const c2 = { ...ch(++made, type, name, null, rest), guild_id: id }
    if (type !== 4 && type !== 2) c2.name = name.toLowerCase().replace(/\s+/g, '-')
    CHANNELS.push(c2); emit('CHANNEL_CREATE', c2); log(10, c2.id)
    return c2
  }
  if (b === 'roles') {
    if (method === 'POST') {
      const r = { ...role('8100000000000' + ++made, body.name, body.color, 1, body.permissions, body.hoist) }
      for (const x of ROLES) if (x.position > 0) x.position++
      ROLES.push(r); emit('GUILD_ROLE_CREATE', { guild_id: id, role: r }); log(30, r.id)
      return r
    }
    if (!c) { for (const x of body) ROLES.find((r) => r.id === x.id).position = x.position; return ROLES }
    const i = ROLES.findIndex((r) => r.id === c)
    if (method === 'DELETE') { log(32, c, ROLES[i].name); ROLES.splice(i, 1); emit('GUILD_ROLE_DELETE', { guild_id: id, role_id: c }); return null }
    Object.assign(ROLES[i], body); emit('GUILD_ROLE_UPDATE', { guild_id: id, role: ROLES[i] }); log(31, c)
    return ROLES[i]
  }
  if (b === 'bans') {
    if (method === 'GET') return BANS
    if (method === 'DELETE') { BANS.splice(BANS.findIndex((x) => x.user.id === c), 1); return null }
    const i = MEMBERS.findIndex((m) => m.user.id === c)
    const [m] = MEMBERS.splice(i, 1)
    BANS.push({ user: m.user, reason: null }); emit('GUILD_MEMBER_REMOVE', { guild_id: id, user: m.user }); log(22, c)
    return null
  }
  if (b === 'members' && method === 'DELETE') { const [m] = MEMBERS.splice(MEMBERS.findIndex((x) => x.user.id === c), 1); emit('GUILD_MEMBER_REMOVE', { guild_id: id, user: m.user }); log(20, c); return null }
  if (b === 'members' && method === 'PATCH') { const m = MEMBERS.find((x) => x.user.id === (c === '@me' ? ME.id : c)); if ('nick' in body) m.nick = body.nick || null; if (body.communication_disabled_until) m.communication_disabled_until = body.communication_disabled_until; emit('GUILD_MEMBER_UPDATE', { guild_id: id, ...m }); log(24, m.user.id); return m }
  if (b === 'audit-logs') return { users: people, audit_log_entries: LOGS }
  if (b === 'auto-moderation') {
    if (method === 'GET') return RULES
    if (method === 'POST') {
      if (body.trigger_type !== 1 && RULES.some((r) => r.trigger_type === body.trigger_type)) return fail(400, 50035, 'Invalid Form Body')
      const r = { id: at(0), ...body }; RULES.push(r); log(140); return r
    }
    if (method === 'DELETE') { RULES.splice(RULES.findIndex((r) => r.id === d), 1); return null }
    return Object.assign(RULES.find((r) => r.id === d), JSON.parse(JSON.stringify(body)))
  }
  if (b === 'emojis') {
    if (method === 'POST') { const e = { id: at(0), name: body.name, animated: false }; g.emojis.push(e); emit('GUILD_EMOJIS_UPDATE', { guild_id: id, emojis: g.emojis }); return e }
    g.emojis = g.emojis.filter((e) => e.id !== c); emit('GUILD_EMOJIS_UPDATE', { guild_id: id, emojis: g.emojis }); return null
  }
  return null
}

const WIDE = []
const VOICE_ID = () => CHANNELS.find((c) => c.type === 2).id
function route(method, path, query, body) {
  const [a, id, b, c, d, e, f] = path.split('/').filter(Boolean)
  const fail = (status, code, message) => ({ status, body: { code, message } })
  if (path === '/applications/@me') { if (method === 'PATCH') Object.assign(app, body); return app }
  if (path === '/gateway/bot') return { url: 'ws://localhost:4100', shards: 1, session_start_limit: { remaining: 900 } }
  if (path === '/users/@me/channels') return { id: DM, type: 1, recipients: [people.find((u) => u.id === body.recipient_id) ?? user(body.recipient_id, 'inconnu', 'Inconnu')] }
  if (path === '/users/@me') { if (method !== 'PATCH') return ME; if (body.username) ME.username = body.username; if ('banner' in body) { console.log('banner', body.banner?.slice(0, 30) ?? null); ME.banner = body.banner && 'mockbanner' } ME.global_name = null; return ME }
  if (a === 'users') return people.find((u) => u.id === id) ?? fail(404, 10013, 'Unknown User')
  if (a === 'channels' && b === 'typing') { typed.push(id); return null }
  if (a === 'interactions') {
    if (answers.some((x) => x.id === id && !x.follow)) return fail(400, 40060, 'Interaction has already been acknowledged.')
    const errors = body.type === 9 ? check(body.data, 0, true) : body.type === 5 || (body.type === 7 && !body.data) ? [] : check(body.data)
    answers.push({ id, token: b, ...body, errors })
    if (errors.length) return fail(400, 50035, errors.join())
    if (body.type === 7) { const m = [...messages.values()].flat().find((x) => x.id === b.split('-')[1]); if (m) { Object.assign(m, body.data); emitMessage('MESSAGE_UPDATE', m) } }
    return null
  }
  if (a === 'applications' && b === 'commands') { if (method === 'POST') { WIDE.push({ id: at(0), ...body }); return WIDE.at(-1) } return WIDE }
  if (a === 'applications' && d === 'commands') {
    if (method === 'GET') return COMMANDS
    if (method === 'DELETE') { COMMANDS.splice(COMMANDS.findIndex((x) => x.id === e), 1); return null }
    const bad = []
    const NAME = /^[-_\u02BC\p{L}\p{N}\p{sc=Deva}\p{sc=Thai}]{1,32}$/u
    const look = (o, where) => {
      for (const n of [o.name, ...Object.values(o.name_localizations ?? {})]) if (!NAME.test(n) || n !== n.toLowerCase()) bad.push(where + ' name ' + n)
      for (const n of [o.description, ...Object.values(o.description_localizations ?? {})]) if (!n || n.length > 100) bad.push(where + ' description')
      const list = o.options ?? []
      if (list.length > 25 || (o.choices?.length ?? 0) > 25) bad.push(where + ' options')
      if (new Set(list.map((x) => x.name)).size !== list.length || new Set(list.map((x) => x.name_localizations?.fr)).size !== list.length) bad.push(where + ' same names')
      if (list.some((x, i) => x.required && list.slice(0, i).some((y) => !y.required))) bad.push(where + ' required last')
      if (list.some((x) => x.type < 3) && list.some((x) => x.type >= 3)) bad.push(where + ' mixed')
      for (const x of list) look(x, where + '/' + x.name)
    }
    look(body, body.name)
    if (bad.length) { console.log('INVALID command', bad.join(' | ')); return fail(400, 50035, bad.join()) }
    const old = COMMANDS.findIndex((x) => x.name === body.name)
    const made2 = { id: old < 0 ? at(0) : COMMANDS[old].id, ...body }
    if (old < 0) COMMANDS.push(made2); else COMMANDS[old] = made2
    return made2
  }
  if (a === 'webhooks' && (c || (b && method === 'POST'))) {
    const errors = check(body, d ? 32768 : 0)
    answers.push({ token: b, follow: method, ...body, errors })
    return errors.length ? fail(400, 50035, errors.join()) : null
  }
  if (a === 'webhooks') { HOOKS.splice(HOOKS.findIndex((h) => h.id === id), 1); return null }
  if (a === 'invites' && method === 'GET') return id === 'perdu' ? fail(404, 10006, 'Unknown Invite') : { code: id, guild: { id: id === 'autre' ? '1' : G, name: id === 'autre' ? 'Ailleurs' : 'Atelier Nova', icon: null }, channel: { id: id === 'autre' ? '2' : VOICE_ID(), name: 'Salon vocal', type: id === 'autre' ? 0 : 2 }, approximate_presence_count: 12, approximate_member_count: 186 }
  if (a === 'invites') { INVITES.splice(INVITES.findIndex((i) => i.code === id), 1); return null }
  if (a === 'channels' && b === 'webhooks') { HOOKS.push({ id: at(0), name: body.name, channel_id: id, token: 'mock', avatar: null }); return HOOKS.at(-1) }
  if (a === 'channels' && (b === 'threads' || d === 'threads')) {
    const th = { ...ch(++made, 11, body.name), id: at(0), parent_id: id, guild_id: G }
    THREADS.push(th); emit('THREAD_CREATE', th)
    if (body.message) emitMessage('MESSAGE_CREATE', make(th.id, ME, body.message.content, 0))
    return th
  }
  if (a === 'channels' && b === 'messages' && c === 'pins') {
    const list = listOf(id)
    if (method === 'GET') return { items: list.filter((m) => m.pinned).map((message) => ({ message })), has_more: false }
    const m = list.find((x) => x.id === d)
    m.pinned = method === 'PUT'
    emitMessage('MESSAGE_UPDATE', m)
    return null
  }
  if (a === 'channels' && b === 'invites') return { code: 'mock' + body.max_age + 'x' + body.max_uses }
  if (a === 'users' && b === 'guilds') { emit('GUILD_DELETE', { id: c }); return null }
  if (a === 'channels' && c === 'bulk-delete') {
    if (body.messages.length < 2 || body.messages.length > 100) return fail(400, 50016, 'Provided too few or too many messages')
    messages.set(id, listOf(id).filter((m) => !body.messages.includes(m.id)))
    emit('MESSAGE_DELETE_BULK', { ids: body.messages, channel_id: id, guild_id: G })
    return null
  }
  if (a === 'channels' && b === 'messages') {
    const list = listOf(id)
    if (!c && method === 'GET') {
      const after = query.get('after')
      if (after) return list.filter((m) => BigInt(m.id) > BigInt(after)).slice(0, Number(query.get('limit') ?? 50)).reverse()
      const before = query.get('before')
      return list.filter((m) => !before || BigInt(m.id) < BigInt(before)).slice(-Number(query.get('limit') ?? 50)).reverse()
    }
    if (!c) {
      if (body.content?.includes('ECHEC')) return fail(403, 50013, 'Missing Permissions')
      const errors = check(body)
      if (errors.length) return fail(400, 50035, errors.join())
      if (body.message_reference?.type === 1) {
        const from = listOf(body.message_reference.channel_id).find((m) => m.id === body.message_reference.message_id)
        const m = make(id, ME, '', 0, { message_reference: body.message_reference, message_snapshots: [{ message: from }] })
        emitMessage('MESSAGE_CREATE', m)
        return m
      }
      const ref = body.message_reference && list.find((m) => m.id === body.message_reference.message_id)
      const m = make(id, ME, body.content ?? '', 0, { ...(body.nonce && { nonce: body.nonce }), embeds: body.embeds ?? [], components: body.components ?? [], flags: body.flags ?? 0, attachments: body.files ?? [], ...(body.poll ? { poll: { question: body.poll.question, answers: body.poll.answers.map((x, i) => ({ answer_id: i + 1, ...x })), expiry: new Date(Date.now() + body.poll.duration * 3600e3).toISOString(), results: { is_finalized: false, answer_counts: [{ id: 1, count: 3 }, { id: 2, count: 1 }] } } } : {}), ...(ref ? { type: 19, referenced_message: ref } : {}), ...(body.sticker_ids ? { sticker_items: body.sticker_ids.map((x) => ({ id: x, name: 'Coucou', format_type: 1 })) } : {}) })
      emitMessage('MESSAGE_CREATE', m)
      return m
    }
    const m = list.find((x) => x.id === c)
    if (!m) return fail(404, 10008, 'Unknown Message')
    if (d === 'crosspost') { m.flags = (m.flags ?? 0) | 1; emitMessage('MESSAGE_UPDATE', m); return m }
    if (d === 'reactions' && !e) { emit('MESSAGE_REACTION_REMOVE_ALL', { channel_id: id, message_id: c, guild_id: guildOf(id) }); m.reactions = []; return null }
    if (d === 'reactions') {
      if (method === 'GET') return (reactors[c] ?? []).concat(ME)
      const event = { user_id: ME.id, channel_id: id, message_id: c, guild_id: guildOf(id), emoji: { id: null, name: decodeURIComponent(e) } }
      emit(method === 'PUT' ? 'MESSAGE_REACTION_ADD' : 'MESSAGE_REACTION_REMOVE', event)
      return null
    }
    if (method === 'PATCH') { const errors = check(body, m.flags); if (errors.length) return fail(400, 50035, errors.join()); Object.assign(m, body); m.edited_timestamp = new Date().toISOString(); emitMessage('MESSAGE_UPDATE', m); return m }
    messages.set(id, list.filter((x) => x !== m))
    emit('MESSAGE_DELETE', { id: c, channel_id: id, guild_id: guildOf(id) })
    return null
  }
  if (a === 'channels' && b === 'permissions') {
    const t = CHANNELS.find((x) => x.id === id), i = t.permission_overwrites.findIndex((o) => o.id === c)
    if (i >= 0) t.permission_overwrites.splice(i, 1)
    if (method === 'PUT') t.permission_overwrites.push({ id: c, ...body })
    emit('CHANNEL_UPDATE', t)
    return null
  }
  if (a === 'channels') {
    const i = CHANNELS.findIndex((x) => x.id === id)
    if (method === 'DELETE') { const [gone] = CHANNELS.splice(i, 1); emit('CHANNEL_DELETE', gone); return gone }
    Object.assign(CHANNELS[i], body)
    emit('CHANNEL_UPDATE', CHANNELS[i])
    return CHANNELS[i]
  }
  if (a === 'guilds' && c === 'search') return MEMBERS.filter((m) => (m.user.username + m.user.global_name).toLowerCase().includes(query.get('query').toLowerCase()))
  if (a === 'guilds' && b === 'members' && !d && method === 'GET') return MEMBERS.find((m) => m.user.id === c) ?? fail(404, 10007, 'Unknown Member')
  if (a === 'guilds') return guildRoute(method, id, b, c, d, body)
  // Test hooks: /mock/say, /mock/dm, /mock/drop, /mock/reset
  if (a === 'mock') {
    if (id === 'say') emitMessage('MESSAGE_CREATE', make(GENERAL, LEA, query.get('text') ?? 'Coucou', 0))
    if (id === 'edit' || id === 'gone') {
      const channel = query.get('channel') ?? GENERAL
      const m = listOf(channel).find((x) => x.id === query.get('id'))
      if (id === 'edit') { Object.assign(m, { content: query.get('text'), edited_timestamp: new Date().toISOString() }); emitMessage('MESSAGE_UPDATE', m) }
      else { messages.set(channel, listOf(channel).filter((x) => x !== m)); emit('MESSAGE_DELETE', { id: m.id, channel_id: channel, guild_id: guildOf(channel) }) }
    }
    if (id === 'in') return emitMessage('MESSAGE_CREATE', make(query.get('channel'), { LEA, TOM, INES }[query.get('user') ?? 'LEA'], query.get('text') ?? 'Coucou', 0, query.get('everyone') ? { mention_everyone: true } : {})) ?? null
    if (id === 'typed') return typed
    if (id === 'type') emit('TYPING_START', { channel_id: GENERAL, guild_id: G, user_id: TOM.id, member: MEMBERS[2] })
    if (id === 'dm') emitMessage('MESSAGE_CREATE', make(DM, TOM, query.get('text') ?? 'Salut le bot', 0))
    if (id === 'dmtype') emit('TYPING_START', { channel_id: DM, user_id: TOM.id })
    if (id === 'react') { const m = [...messages.values()].flat().find((x) => x.id === query.get('id')); reactors[m.id] = [LEA, TOM, INES]; for (const u of [LEA, TOM, INES]) emit('MESSAGE_REACTION_ADD', { user_id: u.id, channel_id: m.channel_id, message_id: m.id, guild_id: G, emoji: { id: null, name: '🎉' } }) }
    if (id === 'join') { const m = member(user(at(0), 'nouveau', 'Nouveau')); MEMBERS.push(m); emit('GUILD_MEMBER_ADD', { guild_id: G, ...m }) }
    if (id === 'left') { const m = MEMBERS.pop(); emit('GUILD_MEMBER_REMOVE', { guild_id: G, user: m.user }) }
    if (id === 'voice') emit('VOICE_STATE_UPDATE', { guild_id: G, channel_id: query.get('channel') || null, user_id: INES.id, session_id: 'v', member: MEMBERS.find((m) => m.user === INES) })
    if (id === 'gif') emitMessage('MESSAGE_CREATE', make(GENERAL, TOM, 'https://tenor.com/view/mock-1', 0, { embeds: [{ type: 'gifv', url: 'https://tenor.com/view/mock-1', thumbnail: { url: 'http://localhost:4100/img/200/120/5b8def' }, video: { url: 'http://localhost:4100/none.mp4' } }] }))
    if (id === 'button') emit('INTERACTION_CREATE', { id: at(0), token: 'tok', type: 3, guild_id: G, channel_id: query.get('channel') ?? GENERAL, channel: CHANNELS.find((c) => c.id === query.get('channel')), data: { custom_id: query.get('id') }, member: MEMBERS[2] })
    if (id === 'answers') return answers.splice(0)
    if (id === 'commands') return COMMANDS
    if (id === 'channels') return CHANNELS
    if (id === 'messages') return listOf(query.get('channel'))
    if (id === 'interact') {
      // An interaction as Discord sends it: ?user=TOM&type=2|3|5&data={...}&channel=&message=
      const who = { LEA: MEMBERS[0], TOM: MEMBERS.find((m) => m.user === TOM), INES: MEMBERS.find((m) => m.user === INES) }[query.get('user') ?? 'LEA']
      const channel = query.get('channel') ?? GENERAL
      const message = query.get('message') && listOf(channel).find((m) => m.id === query.get('message'))
      const iid = at(0)
      emit('INTERACTION_CREATE', { id: iid, token: 'tok-' + (message?.id ?? '0') + '-' + iid, type: Number(query.get('type') ?? 2), guild_id: G, channel_id: channel, channel: CHANNELS.find((c) => c.id === channel), locale: 'fr', data: JSON.parse(query.get('data')), member: { ...who, permissions: query.get('permissions') ?? (who.user === LEA ? '8' : '0') }, ...(message ? { message } : {}) })
      return { id: iid }
    }
    if (id === 'group') { const iid = at(0); const shown = query.get('shown'); emit('INTERACTION_CREATE', { id: iid, token: 'grp-' + iid, type: 2, context: 2, channel_id: '777', channel: { id: '777', type: 3, name: 'Les potes', recipients: [TOM, LEA] }, user: TOM, locale: 'fr', data: shown ? { type: 3, name: 'Send to CtrLbot', target_id: '5', resolved: { messages: { 5: { id: '5', content: shown, author: LEA } } } } : { type: 1, name: 'ctrl', options: [{ name: 'message', type: 3, value: query.get('text') ?? 'yo le bot' }] } }) }
    if (id === 'wide') return WIDE
    if (id === 'last') return [...messages.entries()].map(([k, v]) => ({ k, n: v.length, last: v.at(-1)?.content, id: v.at(-1)?.id, embeds: v.at(-1)?.embeds }))
    if (id === 'drop') for (const s of sockets) s.close(4000)
    if (id === 'reset') for (const s of sockets) s.close(4009)
    return null
  }
  return fail(404, 0, `mock: ${method} ${path} (${f ?? ''})`)
}

/** Voice messages are kept as they were sent, to be played back. */
const SOUNDS = []
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', '*, Authorization')
  res.setHeader('Access-Control-Allow-Methods', '*')
  if (req.method === 'OPTIONS') return res.writeHead(204).end()
  const pic = /^\/img\/(\d+)\/(\d+)\/(\w{6})$/.exec(url.pathname)
  if (pic) return res.setHeader('Content-Type', 'image/svg+xml').end(`<svg xmlns="http://www.w3.org/2000/svg" width="${pic[1]}" height="${pic[2]}"><rect width="100%" height="100%" fill="#${pic[3]}"/></svg>`)
  const heard = SOUNDS[/^\/sound\/(\d+)\//.exec(url.pathname)?.[1]]
  if (heard) return res.setHeader('Content-Type', 'application/octet-stream').end(heard)
  const path = url.pathname.replace('/api/v10', '')
  const chunks = []
  req.on('data', (x) => chunks.push(x))
  req.on('end', () => {
    if (!path.startsWith('/mock') && req.headers.authorization !== 'Bot ' + TOKEN) return res.writeHead(401, { 'Content-Type': 'application/json' }).end('{"message":"401: Unauthorized","code":0}')
    const raw = Buffer.concat(chunks).toString()
    let body = {}
    if (req.headers['content-type']?.startsWith('multipart')) {
      body = JSON.parse(/name="payload_json"\r\n(?:Content-Type:.*\r\n)?\r\n([\s\S]*?)\r\n--/.exec(raw)?.[1] ?? '{}')
      body.sound = body.attachments?.[0]
      body.files = [...raw.matchAll(/name="files\[\d+\]"; filename="([^"]*)"/g)].map((m) => ({ id: at(0), url: 'http://localhost:4100/img/300/200/888888', filename: m[1], size: 1234, content_type: /png|jpe?g|svg/.test(m[1]) ? 'image/png' : /ogg$/.test(m[1]) ? 'audio/ogg' : /m4a$/.test(m[1]) ? 'audio/mp4' : 'text/plain', ...(body.sound ?? {}) }))
      if (body.sound?.waveform) {
        const all = Buffer.concat(chunks)
        const from = all.indexOf('\r\n\r\n', all.indexOf('name="files[0]"')) + 4
        SOUNDS.push(all.subarray(from, all.indexOf('\r\n--', from)))
        body.files[0].url = `http://localhost:4100/sound/${SOUNDS.length - 1}/${body.files[0].filename}`
      }
    } else if (raw) body = JSON.parse(raw)
    const out = route(req.method, path, url.searchParams, body)
    if (out === null) return res.writeHead(204).end()
    res.writeHead(out.status && out.body ? out.status : 200, { 'Content-Type': 'application/json' }).end(JSON.stringify(out.status && out.body ? out.body : out))
  })
})

new WebSocketServer({ server }).on('connection', (ws) => {
  const send = (op, d, t) => ws.send(JSON.stringify({ op, d, t: t ?? null, s: op === 0 ? ++seq : null }))
  send(10, { heartbeat_interval: 10_000 })
  ws.on('close', () => sockets.delete(ws))
  ws.on('message', (data) => {
    const { op, d } = JSON.parse(data)
    if (op !== 1) console.log('op', op, op === 2 ? { intents: d.intents, presence: d.presence } : op === 6 ? 'resume' : d)
    if (op === 1) send(11)
    if ((op === 2 || op === 6) && d.token !== TOKEN) return ws.close(4004)
    if (op === 6) { sockets.add(ws); send(0, {}, 'RESUMED') }
    if (op === 2) {
      sockets.add(ws)
      send(0, { user: ME, session_id: 'mock', resume_gateway_url: 'ws://localhost:4100', guilds: [{ id: G, unavailable: true }, { id: G2, unavailable: true }] }, 'READY')
      send(0, guild, 'GUILD_CREATE')
      send(0, guild2, 'GUILD_CREATE')
    }
    if (op === 4) {
      const state = { guild_id: d.guild_id, channel_id: d.channel_id, user_id: ME.id, session_id: 'voice-' + ME.id, self_mute: d.self_mute, self_deaf: d.self_deaf, mute: false, deaf: false, suppress: false }
      const now = guild.voice_states.findIndex((v) => v.user_id === ME.id)
      const moved = d.channel_id && guild.voice_states[now]?.channel_id !== d.channel_id
      if (now >= 0) guild.voice_states.splice(now, 1)
      if (d.channel_id) guild.voice_states.push(state)
      send(0, state, 'VOICE_STATE_UPDATE')
      if (moved) send(0, { guild_id: d.guild_id, token: 'voice', endpoint: 'ws://localhost:4190' }, 'VOICE_SERVER_UPDATE')
    }
    if (op === 8) send(0, { guild_id: d.guild_id, members: d.guild_id === G ? MEMBERS : guild2.members, presences: [], chunk_index: 0, chunk_count: 1 }, 'GUILD_MEMBERS_CHUNK')
  })
})

server.listen(4100, () => console.log('Fake Discord on http://localhost:4100, token: ' + TOKEN))
