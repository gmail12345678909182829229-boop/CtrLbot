import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { emojiCode, emojiNames, standardEmojis } from '../emojis'
import { disguise, has, outgoing, useExt } from '../extensions'
import { zipFolders, type Dropped, type Found } from '../folder'
import { formatContent } from '../format'
import { t } from '../i18n'
import { loadDrafts, saveDrafts } from '../storage'
import { bot, useStore } from '../store'
import type { MemberDetail } from '../types'
import Avatar from './Avatar'
import { Bolt, Card, Clock, Close, Eye, File as FileIcon, Folder, Mic, Plus, Send, Smile, Poll } from './icons'
import { tint } from './Overlays'
import { FormatBar, GifPicker, sendLater, Snippets } from './Library'
import { findCommands, runHere, runsAtOnce, SlashCard, SlashForm, type Card as Answer, type Entry } from './Slash'
import { Recorder } from './VoiceNote'

const LIMIT = 2000
/** Phones mostly cannot pick a folder. */
const canFolder = 'webkitdirectory' in HTMLInputElement.prototype && !matchMedia('(pointer: coarse)').matches
/** Unsent messages, by channel ID. They survive a reload. */
const drafts = new Map(loadDrafts())

function keepDraft(channelId: string, text: string): void {
  drafts.delete(channelId)
  if (text.trim()) drafts.set(channelId, text)
  saveDrafts([...drafts])
}

interface Suggestion {
  key: string
  label: string
  hint?: string
  insert: string
  avatar?: string
  image?: string
  char?: string
  color?: string | null
  command?: { entry: Entry; rest: string }
}

type Picked = { insert: string; react: string }

/** Counts the emoji used, to list the favourites first. */
function counted(e: Picked): Picked {
  const { settings, apply } = useStore.getState()
  const uses = Object.entries({ ...settings.emojiUse, [e.insert]: (settings.emojiUse[e.insert] ?? 0) + 1 })
  apply({ emojiUse: Object.fromEntries(uses.sort(([, a], [, b]) => b - a).slice(0, 80)) })
  return e
}

export function EmojiPicker({ onPick: give }: { onPick: (e: Picked) => void }) {
  const uses = useStore((s) => s.settings.emojiUse)
  const onPick = (e: Picked): void => { counted(e); give(e) }
  const custom = useStore((s) => s.emojis)
  const [q, setQ] = useState('')
  const needle = q.toLowerCase()
  const own = custom.filter((e) => e.name.toLowerCase().includes(needle)).slice(0, 150)
  const std = standardEmojis.filter(({ name }) => name.includes(needle))
  const often = needle ? [] : Object.entries(uses).sort(([, a], [, b]) => b - a).flatMap(([code]) => {
    const e = custom.find((x) => emojiCode(x) === code)
    if (e) return { key: e.id, insert: code, react: `${e.name}:${e.id}`, url: e.url, name: e.name }
    const s = standardEmojis.find((x) => x.char === code)
    return s ? { key: code, insert: code, react: code, url: '', name: s.name } : []
  }).slice(0, 16)
  return (
    <div className="emoji-picker">
      <input className="input small" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search emoji')} aria-label={t('Search emoji')} />
      <div className="emoji-scroll">
        {often.length > 0 && <h4>{t('Often used')}</h4>}
        <div className="emoji-grid">
          {often.map((e) => <button type="button" key={e.key} title={`:${e.name}:`} onClick={() => onPick(e)}>{e.url ? <img src={e.url} alt={e.name} /> : e.insert}</button>)}
        </div>
        {own.length > 0 && <h4>{t('Your servers')}</h4>}
        <div className="emoji-grid">
          {own.map((e) => (
            <button type="button" key={e.id} title={`:${e.name}:`} onClick={() => onPick({ insert: emojiCode(e), react: `${e.name}:${e.id}` })}>
              <img src={e.url} alt={e.name} loading="lazy" />
            </button>
          ))}
        </div>
        {std.length > 0 && <h4>{t('Standard')}</h4>}
        <div className="emoji-grid">
          {std.map(({ char, name }) => <button type="button" key={char} title={`:${name}:`} onClick={() => onPick({ insert: char, react: char })}>{char}</button>)}
        </div>
        {!own.length && !std.length && <p className="empty-note">{t('No emoji found.')}</p>}
      </div>
    </div>
  )
}

function StickerPicker({ guildId, onPick }: { guildId: string; onPick: (id: string) => void }) {
  return (
    <div className="emoji-picker">
      <div className="emoji-scroll sticker-grid">
        {bot().stickers(guildId).map((s) => <button type="button" key={s.id} title={s.name} onClick={() => onPick(s.id)}>{s.url ? <img src={s.url} alt={s.name} loading="lazy" /> : s.name}</button>)}
      </div>
    </div>
  )
}

function Preview({ file }: { file: File }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    if (!file.type.startsWith('image/')) return
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [file])
  return url ? <img src={url} alt="" /> : null
}

/** Makes the box as tall as its text, up to the height where it scrolls. */
function grow(box: HTMLTextAreaElement): void {
  box.style.height = 'auto'
  const wanted = box.scrollHeight
  box.style.height = `${wanted < 240 ? wanted : 240}px`
}

export default function MessageInput() {
  const channel = useStore((s) => s.channel)!
  const members = useStore((s) => s.members)
  const roles = useStore((s) => s.guilds.find((g) => g.id === channel.guildId)?.roles)
  const emojis = useStore((s) => s.emojis)
  const categories = useStore((s) => s.guilds.find((g) => g.id === channel.guildId)?.categories)
  const dm = useStore((s) => s.dms.find((d) => d.channelId === channel.channelId))
  const me = useStore((s) => s.user)
  const replyTo = useStore((s) => s.replyTo)
  const editingId = useStore((s) => s.editingId)
  const mentionInsert = useStore((s) => s.mentionInsert)
  const spellcheck = useStore((s) => s.settings.spellcheck)
  const toast = useStore((s) => s.toast)
  const show = useStore((s) => s.show)
  const [text, setText] = useState(() => drafts.get(channel.channelId) ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [sending, setSending] = useState(false)
  const [recording, setRecording] = useState(false)
  const [picker, setPicker] = useState<'' | 'emoji' | 'stickers' | 'gifs' | 'tools' | 'add'>('')
  const [zipping, setZipping] = useState(false)
  const [spoilers, setSpoilers] = useState<File[]>([])
  const stamps = useExt('stamps')
  const later = useExt('later')
  const snippets = useExt('snippets')
  const format = useExt('format')
  const preview = useExt('preview')
  const gifs = useExt('gifs')
  const hasStickers = !!channel.guildId && bot().stickers(channel.guildId).length > 0
  const [token, setToken] = useState<{ kind: '@' | ':' | '/' | '#'; query: string; start: number } | null>(null)
  const [slash, setSlash] = useState<{ entry: Entry; rest: string } | null>(null)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const [found, setFound] = useState<MemberDetail[]>([])
  const [index, setIndex] = useState(0)
  const area = useRef<HTMLTextAreaElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const typedAt = useRef(0)

  useEffect(() => {
    if (!editingId) keepDraft(channel.channelId, text)
  }, [channel.channelId, editingId, text])

  useEffect(() => {
    if (!editingId) return
    const { messages } = useStore.getState()
    setText(messages.find(({ id }) => id === editingId)?.content ?? '')
    area.current?.focus()
    return () => setText('')
  }, [editingId])

  useEffect(() => {
    if (replyTo) area.current?.focus()
  }, [replyTo])

  useEffect(() => {
    if (!mentionInsert) return
    setText((x) => (x && !/\s$/.test(x) ? x + ' ' : x) + `<@${mentionInsert.id}> `)
    useStore.setState({ mentionInsert: null })
    area.current?.focus()
  }, [mentionInsert])

  useEffect(() => {
    if (area.current) grow(area.current)
  }, [text])

  useEffect(() => {
    const onText = (e: Event): void => {
      const box = area.current
      if (!box) return
      const { selectionStart: from, selectionEnd: to, value } = box
      insertAt(from, to, (e as CustomEvent<string>).detail, value)
    }
    window.addEventListener('insert-text', onText)
    return () => window.removeEventListener('insert-text', onText)
  }, [])

  // A folder arrives later than the files dropped with it.
  const attached = useRef(files)
  attached.current = files
  const addFiles = useCallback((list: File[]) => {
    const ok = list.filter((f) => f.size <= channel.maxFileBytes)
    if (ok.length < list.length) toast(t('Too large: {max} MB per file at most here.', { max: channel.maxFileBytes / 1048576 }), 'error')
    const all = [...attached.current, ...ok]
    if (all.length > 10) toast(t('10 files per message at most.'), 'error')
    attached.current = all.slice(0, 10)
    setFiles(attached.current)
    area.current?.focus()
  }, [channel.maxFileBytes, toast])

  const addFolders = useCallback(async (found: Found[]) => {
    if (!found.length) return
    setZipping(true)
    try {
      const { files: zips, skipped } = await zipFolders(found)
      if (skipped.length) toast(t('Left out of the folder: {list}.', { list: skipped.join(', ') }), 'success')
      if (zips.length) addFiles(zips)
      else toast(t('This folder is empty.'), 'error')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    setZipping(false)
  }, [addFiles, toast])

  // It left the box for the list of planned messages.
  useEffect(() => {
    const empty = (): void => { setText(''); cancel() }
    window.addEventListener('message-planned', empty)
    return () => window.removeEventListener('message-planned', empty)
  }, [])

  useEffect(() => {
    const onFiles = (e: Event): void => {
      const { files, folders } = (e as CustomEvent<Dropped>).detail
      if (files.length) addFiles(files)
      void folders?.then(addFolders)
    }
    window.addEventListener('dropped-files', onFiles)
    return () => window.removeEventListener('dropped-files', onFiles)
  }, [addFiles, addFolders])

  useEffect(() => {
    setFound([])
    if (token?.kind !== '@' || token.query.length < 2 || !channel.guildId) return
    let live = true
    const timer = setTimeout(() => {
      bot().searchMembers(channel.guildId!, token.query).then((r) => live && setFound(r), () => {})
    }, 300)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [token, channel.guildId])

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!token) return []
    if (token.kind === '/') return findCommands(token.query).map((c) => ({ key: c.entry.key, label: '/' + c.entry.label, insert: '', char: c.entry.icon, hint: c.entry.about, command: c }))
    const q = token.query.toLowerCase()
    if (token.kind === ':') {
      const own = emojis
        .filter((e) => e.name.toLowerCase().includes(q))
        .map((e) => ({ key: e.id, label: `:${e.name}:`, insert: emojiCode(e), image: e.url }))
      const std = emojiNames.filter(({ name }) => name.includes(q)).map(({ char, name }) => ({ key: name, label: `:${name}:`, insert: char, char }))
      return [...own, ...std].slice(0, 8)
    }
    if (channel.isDM) {
      // Only the two of them are there.
      const both = [
        ...(dm ? [{ id: dm.userId, name: dm.name, avatar: dm.avatar, hint: t('member') }] : []),
        ...(me ? [{ id: me.id, name: me.name, avatar: me.avatar, hint: t('You') }] : [])
      ]
      return token.kind === '@' ? both.filter((x) => x.name.toLowerCase().includes(q)).map((x) => ({ key: x.id, label: x.name, insert: `<@${x.id}>`, avatar: x.avatar, hint: x.hint })) : []
    }
    if (token.kind === '#')
      return (categories ?? []).flatMap((c) => c.channels).filter((c) => !c.hidden && c.name.toLowerCase().includes(q)).slice(0, 8).map((c) => ({ key: c.id, label: c.name, insert: `<#${c.id}>`, char: c.type === 'voice' || c.type === 'stage' ? '🔊' : '#', hint: t('channel') }))
    const people = new Map<string, Suggestion>()
    for (const m of [...members, ...found]) {
      if (people.size >= 6) break
      const handle = 'username' in m ? m.username : ''
      if (m.name.toLowerCase().includes(q) || handle.toLowerCase().includes(q))
        people.set(m.id, { key: m.id, label: m.name, insert: `<@${m.id}>`, avatar: m.avatar, hint: t('member') })
    }
    const teams: Suggestion[] = []
    for (const { id, name, color } of roles ?? []) {
      if (teams.length === 4) break
      if (name.toLowerCase().includes(q)) teams.push({ key: id, label: `@${name}`, insert: `<@&${id}>`, color, hint: t('role') })
    }
    for (const [word, hint] of [['everyone', t('all the server')], ['here', t('people online')]])
      if (word.startsWith(q)) teams.push({ key: word, label: '@' + word, insert: '@' + word, hint })
    return [...people.values(), ...teams]
  }, [token, emojis, members, found, roles, categories, dm, me, channel.isDM])

  // The braces matter: recent browsers return a promise here, which React would take for a cleanup and crash on.
  useEffect(() => { void list.current?.children[index]?.scrollIntoView({ block: 'nearest' }) }, [index])

  const at = { guildId: channel.guildId ?? '', channelId: channel.channelId }
  const detect = (value: string, caret: number): void => {
    if (channel.guildId && !editingId && /^\/[^\n]*$/.test(value)) {
      setIndex(0)
      return setToken({ kind: '/', query: value.slice(1), start: 0 })
    }
    const m = /(?:^|\s)([@:#])([^\s@:#]*)$/.exec(value.slice(0, caret))
    setIndex(0)
    if (m && (m[1] !== ':' || m[2].length >= 2)) setToken({ kind: m[1] as '@' | ':' | '#', query: m[2], start: caret - m[2].length - 1 })
    else setToken(null)
  }

  const insertAt = (start: number, end: number, value: string, now = text): void => {
    setText(now.slice(0, start) + value + now.slice(end))
    const caret = start + value.length
    requestAnimationFrame(() => {
      area.current?.focus()
      area.current?.setSelectionRange(caret, caret)
    })
  }

  const choose = (s: Suggestion): void => {
    if (s.command) {
      setToken(null)
      setText('')
      setAnswer(null)
      if (runsAtOnce(s.command.entry)) void runHere(s.command.entry, {}, at, {}, setAnswer)
      else setSlash(s.command)
      return
    }
    insertAt(token!.start, token!.start + 1 + token!.query.length, s.insert + ' ')
    setToken(null)
  }

  const cancel = (): void => useStore.setState({ replyTo: null, editingId: null })

  const submit = async (): Promise<void> => {
    const value = text.trim()
    if (sending || value.length > LIMIT || (!value && (!files.length || editingId))) return
    const { settings, ask } = useStore.getState()
    // As in Discord, "@silent" sends without a notification.
    const silent = !editingId && /^@silent(\s|$)/.test(value)
    const said = outgoing(silent ? value.slice(7).trim() : value, settings)
    if (!said && !files.length) return
    if (said.length > LIMIT) return toast(t('Too long once your replacements are made.'), 'error')
    if (!editingId && has(settings, 'guard') && /@(everyone|here)\b|<@&\d+>/.test(said) && !(await ask({ title: t('Notify many people?'), body: t('This message pings @everyone, @here or a role.'), action: t('Send') }))) return
    const id = channel.channelId
    if (!editingId && !files.length) {
      const wrote = text
      setText('')
      setPicker('')
      typedAt.current = 0
      keepDraft(id, '')
      cancel()
      requestAnimationFrame(() => area.current?.focus())
      if (!(await useStore.getState().say(id, said, { replyTo, silent }))) {
        // Nothing written is lost, unless something else was typed since.
        if (useStore.getState().channel?.channelId === id) setText((now) => now || wrote)
        else keepDraft(id, wrote)
      }
      return
    }
    setSending(true)
    const r = editingId
      ? await bot().edit(id, editingId, said)
      : await bot().send(id, said, { replyTo: replyTo?.id, files: files.map((f) => disguise(f, spoilers.includes(f), settings)), silent })
    setSending(false)
    if (!r.ok) {
      toast(r.error, 'error')
      return
    }
    setText('')
    setFiles([])
    setSpoilers([])
    setPicker('')
    typedAt.current = 0
    keepDraft(id, '')
    cancel()
    requestAnimationFrame(() => area.current?.focus())
  }

  const planIt = (): void => {
    const { settings, toast } = useStore.getState()
    const value = text.trim()
    const silent = /^@silent(\s|$)/.test(value)
    const said = outgoing(silent ? value.slice(7).trim() : value, settings)
    if (said.length > LIMIT) return toast(t('Too long once your replacements are made.'), 'error')
    setPicker('')
    sendLater(channel.channelId, said, { silent, replyTo: replyTo?.id })
  }

  /** Keys of the suggestion list. Says whether it used the key. */
  const pickWith = (key: string): boolean => {
    const last = suggestions.length - 1
    if (!token || last < 0) return false
    switch (key) {
      case 'ArrowDown':
        setIndex(index >= last ? 0 : index + 1)
        return true
      case 'ArrowUp':
        setIndex(index <= 0 ? last : index - 1)
        return true
      case 'Tab':
      case 'Enter':
        choose(suggestions[Math.min(index, last)])
        return true
      case 'Escape':
        setToken(null)
        return true
      default:
        return false
    }
  }

  /** The arrow up in an empty box edits the bot's last message. */
  const editLast = (): boolean => {
    const mine = useStore.getState().messages.findLast((m) => m.isSelf && m.content)
    if (mine) useStore.setState({ editingId: mine.id, replyTo: null })
    return !!mine
  }

  const onKeyDown = (e: React.KeyboardEvent): void => {
    if (e.nativeEvent.isComposing) return
    let used = pickWith(e.key)
    const sends = has(useStore.getState().settings, 'ctrlEnter') ? e.ctrlKey || e.metaKey : !e.shiftKey
    if (!used && e.key === 'Enter' && sends) {
      used = true
      void submit()
    } else if (!used && e.key === 'ArrowUp' && !text) used = editLast()
    else if (!used && e.key === 'Escape') cancel()
    if (used) e.preventDefault()
  }

  const typed = ({ value, selectionStart }: HTMLTextAreaElement): void => {
    setText(value)
    detect(value, selectionStart)
    // Discord shows "is typing" for ten seconds.
    if (!value || editingId || has(useStore.getState().settings, 'silent') || Date.now() - typedAt.current <= 8000) return
    typedAt.current = Date.now()
    bot().typing(channel.channelId)
  }

  if (!channel.canSend) return <div className="composer"><div className="composer-locked">{t('The bot cannot write in this channel.')}</div></div>

  const over = text.trim().length - LIMIT
  // Only worth showing when it will not look like what is being typed.
  const looks = preview && /[*_~`|>#\[<]|^- |^\d+\. /m.test(text) ? outgoing(text.trim(), useStore.getState().settings) : ''
  return (
    <div className="composer">
      {looks && !slash && <div className="composer-preview"><small>{t('Preview')}</small><div className="message-text">{formatContent(looks, bot().mentionsOf(looks, channel.guildId))}</div></div>}
      {token && suggestions.length > 0 && (
        <div ref={list} className={'suggest' + (token.kind === '/' ? ' commands' : '')} role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {suggestions.map((s, i) => (
            // Pressing the mouse on it must not take the focus out of the box.
            <button key={s.key} role="option" className={i === index ? 'active' : ''} aria-selected={i === index} onMouseEnter={() => setIndex(i)} onMouseDown={(e) => { choose(s); e.preventDefault() }}>
              {s.avatar && <Avatar of={{ name: s.label, avatar: s.avatar }} size={24} />}
              {s.image && <img src={s.image} alt="" />}
              {s.char && <span className="suggest-char">{s.char}</span>}
              <span className="ellipsis" style={tint(s.color)}>{s.label}</span>
              {s.hint && <small>{s.hint}</small>}
            </button>
          ))}
        </div>
      )}
      {(replyTo || editingId) && (
        <div className="composer-note">
          <span className="ellipsis">{editingId ? t('Editing your message') : t('Replying to {name}', { name: replyTo!.author })}</span>
          <button className="icon-btn" onClick={cancel} aria-label={t('Cancel')}><Close size={16} /></button>
        </div>
      )}
      {answer && <SlashCard card={answer} at={at} show={setAnswer} />}
      {slash ? <SlashForm key={slash.entry.key} entry={slash.entry} rest={slash.rest} at={at} show={setAnswer} onClose={() => { setSlash(null); requestAnimationFrame(() => area.current?.focus()) }} /> : recording ? <Recorder channelId={channel.channelId} replyTo={replyTo?.id} onClose={() => setRecording(false)} /> : <div className="composer-box">
        {files.length > 0 && !editingId && (
          <div className="composer-files">
            {files.map((f, i) => (
              <div key={i} className="chip">
                <Preview file={f} />
                <button className={spoilers.includes(f) ? 'on' : ''} aria-pressed={spoilers.includes(f)} onClick={() => setSpoilers(spoilers.includes(f) ? spoilers.filter((x) => x !== f) : [...spoilers, f])} aria-label={t('Hide as a spoiler')} title={t('Hide as a spoiler')}><Eye size={15} /></button>
                <span className="ellipsis">{f.name}</span>
                <button onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={t('Remove {name}', { name: f.name })}><Close size={14} /></button>
              </div>
            ))}
          </div>
        )}
        {format && <FormatBar box={area} change={(value, from, to) => { setText(value); requestAnimationFrame(() => { area.current?.focus(); area.current?.setSelectionRange(from, to) }) }} />}
        <div className={'composer-row' + (stamps || later || snippets ? ' crowded' : '')}>
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => { addFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
          <input ref={folderInput} type="file" hidden {...{ webkitdirectory: '' }} onChange={(e) => { void addFolders([...(e.target.files ?? [])].map((file) => ({ path: file.webkitRelativePath || file.name, file }))); e.target.value = '' }} />
          <span className="anchor">
            <button className={'icon-btn' + (picker === 'add' ? ' on' : '')} onClick={() => (canFolder ? setPicker(picker === 'add' ? '' : 'add') : fileInput.current?.click())} disabled={!!editingId || zipping} aria-label={t('Attach files')} title={t('Attach files')}>{zipping ? <span className="spinner" /> : <Plus size={22} />}</button>
            {picker === 'add' && (
              <>
                <div className="pop-back" onClick={() => setPicker('')} />
                <div className="popover up add-menu" role="menu">
                  <button role="menuitem" className="menu-item" onClick={() => { setPicker(''); fileInput.current?.click() }}><FileIcon size={18} /> {t('Files')}</button>
                  <button role="menuitem" className="menu-item" onClick={() => { setPicker(''); folderInput.current?.click() }}><Folder size={18} /> {t('Folder')} <small>.zip</small></button>
                </div>
              </>
            )}
          </span>
          <textarea
            ref={area}
            rows={1}
            value={text}
            spellCheck={spellcheck}
            placeholder={window.innerWidth < 500 ? t('Message') : t('Message {where}', { where: (channel.isDM ? '@' : '#') + channel.name })}
            aria-label={t('Message {where}', { where: (channel.isDM ? '@' : '#') + channel.name })}
            onChange={(e) => typed(e.target)}
            onKeyDown={onKeyDown}
            onBlur={() => setToken(null)}
            onPaste={(e) => {
              if (!e.clipboardData.files.length) return
              e.preventDefault()
              addFiles([...e.clipboardData.files])
            }}
          />
          {over > -200 && <span className={'counter' + (over > 0 ? ' over' : '')}>{-over}</span>}
          {!editingId && <button className="icon-btn wide-only" onClick={() => useStore.setState({ dialog: { kind: 'poll', channelId: channel.channelId } })} aria-label={t('Create a poll')} title={t('Create a poll')}><Poll size={21} /></button>}
          <button className="icon-btn" onClick={() => show('embed')} aria-label={t('Create a container')} title={t('Create a container')}><Card size={21} /></button>
          {stamps && <button className="icon-btn" onClick={() => useStore.setState({ dialog: { kind: 'stamp' } })} aria-label={t('Insert a date')} title={t('Insert a date')}><Clock size={21} /></button>}
          {(later || snippets) && !editingId && (
            <span className="anchor">
              <button className={'icon-btn' + (picker === 'tools' ? ' on' : '')} onClick={() => setPicker(picker === 'tools' ? '' : 'tools')} aria-label={t('Ready replies and later')} title={t('Ready replies and later')}><Bolt size={21} /></button>
              {picker === 'tools' && (
                <>
                  <div className="pop-back" onClick={() => setPicker('')} />
                  <div className="popover up"><Snippets later={text.trim() && over <= 0 ? planIt : null} onPick={(value) => { const at = area.current?.selectionStart ?? text.length; insertAt(at, at, value); setPicker('') }} /></div>
                </>
              )}
            </span>
          )}
          <span className="anchor">
            <button className={'icon-btn' + (picker && picker !== 'tools' && picker !== 'add' ? ' on' : '')} onClick={() => setPicker(picker ? '' : 'emoji')} aria-label={t('Emoji')} title={t('Emoji')}><Smile size={22} /></button>
            {picker && picker !== 'tools' && picker !== 'add' && (
              <>
                <div className="pop-back" onClick={() => setPicker('')} />
                <div className="popover up">
                  {(hasStickers || gifs) && !editingId && <div className="tabs picker-tabs" role="tablist">{([['emoji', 'Emoji', true], ['stickers', 'Stickers', hasStickers], ['gifs', 'GIFs', gifs]] as const).filter(([, , on]) => on).map(([id, label]) => <button key={id} role="tab" aria-selected={picker === id} className={picker === id ? 'on' : ''} onClick={() => setPicker(id)}>{t(label)}</button>)}</div>}
                  {picker === 'gifs' ? <GifPicker onPick={(url) => { setPicker(''); void useStore.getState().run(bot().send(channel.channelId, url)) }} /> : picker === 'stickers'
                    ? <StickerPicker guildId={channel.guildId!} onPick={(id) => { setPicker(''); void useStore.getState().run(bot().sendSticker(channel.channelId, id)) }} />
                    : <EmojiPicker onPick={(e) => { const at = area.current?.selectionStart ?? text.length; insertAt(at, at, e.insert); setPicker('') }} />}
                </div>
              </>
            )}
          </span>
          {!text.trim() && !files.length && !editingId && <button className="icon-btn" onClick={() => setRecording(true)} aria-label={t('Record a voice message')} title={t('Record a voice message')}><Mic size={21} /></button>}
          <button className="send" onClick={submit} disabled={sending || over > 0 || (!text.trim() && !files.length)} aria-label={t('Send')}>
            {sending ? <span className="spinner" /> : <Send size={19} />}
          </button>
        </div>
      </div>}
    </div>
  )
}
