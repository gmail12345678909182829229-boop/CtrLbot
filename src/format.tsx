import { Fragment, useState, type ReactNode } from 'react'
import { emojiUrl } from './emojis'
import { locale } from './i18n'
import type { Mentions } from './types'

/** Discord markdown rendered to React nodes, never to raw HTML. */

interface Ctx {
  mentions?: Mentions
  jumbo?: boolean
}

type Rule = [RegExp, (m: RegExpExecArray, ctx: Ctx) => ReactNode]

const safeUrl = (url: string): boolean => /^https?:\/\//i.test(url)

const Link = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} title={href} target="_blank" rel="noreferrer noopener" className="md-link">
    {children}
  </a>
)

function Spoiler({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false)
  return (
    <span className={'spoiler' + (shown ? ' shown' : '')} onClick={() => setShown(true)}>
      {children}
    </span>
  )
}

function timestamp(seconds: number, style: string): string {
  const d = new Date(seconds * 1000)
  if (style === 'R') {
    const diff = seconds - Date.now() / 1000
    const units: [Intl.RelativeTimeFormatUnit, number][] = [
      ['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]
    ]
    const [unit, size] = units.find(([, s]) => Math.abs(diff) >= s) ?? units[5]
    return new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }).format(Math.round(diff / size), unit)
  }
  const formats: Record<string, Intl.DateTimeFormatOptions> = {
    t: { timeStyle: 'short' },
    T: { timeStyle: 'medium' },
    d: { dateStyle: 'short' },
    D: { dateStyle: 'long' },
    f: { dateStyle: 'long', timeStyle: 'short' },
    F: { dateStyle: 'full', timeStyle: 'short' }
  }
  return new Intl.DateTimeFormat(locale(), formats[style] ?? formats.f).format(d)
}

/** A mention. Those of roles take the colour of the role, over a light wash of it. */
function Pill({ color, children }: { color?: string | null; children: ReactNode }) {
  const style = color ? { color, background: `${color}28` } : {}
  return <span className="mention-pill" style={style}>{children}</span>
}

const RULES: Rule[] = [
  [/`([^`\n]+)`/, (m) => <code className="code-inline">{m[1]}</code>],
  [/\\([^\w\s])/, (m) => m[1]],
  [
    /\[([^\]\n]+)\]\(<?(https?:\/\/[^\s)>]+)>?(?:\s+"[^"]*")?\)/,
    (m, c) => <Link href={m[2]}>{inline(m[1], c)}</Link>
  ],
  [/<(https?:\/\/[^\s>]+)>/, (m) => <Link href={m[1]}>{m[1]}</Link>],
  [/https?:\/\/[^\s<]+[^\s<.,:;"')\]!?]/, (m) => <Link href={m[0]}>{m[0]}</Link>],
  [
    /<(a?)(:\w+:)(\d+)>/,
    ([, animated, name, id], { jumbo }) => (
      <img className={jumbo ? 'custom-emoji jumbo' : 'custom-emoji'} src={emojiUrl(id, !!animated, 96)} alt={name} title={name} draggable={false} />
    )
  ],
  [/<t:(-?\d{1,13})(?::([tTdDfFR]))?>/, (m) => <span className="md-time">{timestamp(Number(m[1]), m[2] ?? 'f')}</span>],
  [/<@&(\d+)>/, (m, c) => <Pill color={c.mentions?.roles[m[1]]?.color}>@{c.mentions?.roles[m[1]]?.name ?? 'role'}</Pill>],
  [/<@!?(\d+)>/, (m, c) => <Pill>@{c.mentions?.users[m[1]] ?? m[1]}</Pill>],
  [/<#(\d+)>/, (m, c) => <Pill>#{c.mentions?.channels[m[1]] ?? m[1]}</Pill>],
  [/<\/([^:>]+):\d+>/, (m) => <Pill>/{m[1]}</Pill>],
  [/@(everyone|here)\b/, (m) => <Pill>{m[0]}</Pill>],
  [/\|\|([\s\S]+?)\|\|/, (m, c) => <Spoiler>{inline(m[1], c)}</Spoiler>],
  [/\*\*\*([\s\S]+?)\*\*\*/, (m, c) => <b><i>{inline(m[1], c)}</i></b>],
  [/\*\*([\s\S]+?)\*\*/, (m, c) => <b>{inline(m[1], c)}</b>],
  [/__([\s\S]+?)__/, (m, c) => <u>{inline(m[1], c)}</u>],
  [/~~([\s\S]+?)~~/, (m, c) => <s>{inline(m[1], c)}</s>],
  [/\*([^*\s](?:[^*\n]*[^*\s])?)\*/, (m, c) => <i>{inline(m[1], c)}</i>],
  [/(?<!\w)_([^_\n]+)_(?!\w)/, (m, c) => <i>{inline(m[1], c)}</i>]
]

function inline(text: string, ctx: Ctx): ReactNode[] {
  const out: ReactNode[] = []
  let rest = text
  while (rest) {
    let best: RegExpExecArray | null = null
    let render: Rule[1] | null = null
    for (const [re, fn] of RULES) {
      const m = re.exec(rest)
      if (m && (!best || m.index < best.index)) {
        best = m
        render = fn
      }
    }
    if (!best || !render) {
      out.push(rest)
      break
    }
    if (best.index) out.push(rest.slice(0, best.index))
    out.push(<Fragment key={out.length}>{render(best, ctx)}</Fragment>)
    rest = rest.slice(best.index + best[0].length)
  }
  return out
}

function blocks(text: string, ctx: Ctx): ReactNode[] {
  const out: ReactNode[] = []
  const lines = text.split('\n')
  let quote: string[] = []
  let plain = false
  const flush = (): void => {
    if (!quote.length) return
    out.push(<blockquote key={out.length} className="block-quote">{blocks(quote.join('\n'), ctx)}</blockquote>)
    quote = []
    plain = false
  }
  lines.forEach((line, i) => {
    if (line.startsWith('>>> ')) {
      flush()
      quote = [line.slice(4), ...lines.slice(i + 1)]
      lines.length = i + 1
      return
    }
    if (line.startsWith('> ')) {
      quote.push(line.slice(2))
      return
    }
    flush()
    const key = out.length
    const head = /^(#{1,3}|-#) +(.+)/.exec(line)
    const item = /^(\s*)(?:[-*]|(\d+)\.) +(.+)/.exec(line)
    if (head) {
      const cls = head[1] === '-#' ? 'md-sub' : 'md-h' + head[1].length
      out.push(<div key={key} className={cls}>{inline(head[2], ctx)}</div>)
      plain = false
    } else if (item) {
      out.push(
        <div key={key} className="md-item" style={{ marginLeft: Math.min(item[1].length, 8) * 8 }}>
          <span className="md-bullet">{item[2] ? item[2] + '.' : '•'}</span>
          <span>{inline(item[3], ctx)}</span>
        </div>
      )
      plain = false
    } else {
      if (plain) out.push('\n')
      out.push(<Fragment key={key}>{inline(line, ctx)}</Fragment>)
      plain = true
    }
  })
  flush()
  return out
}

const EMOJI_ONLY = /^(?:<a?:\w+:\d+>|\p{Extended_Pictographic}|\p{Emoji_Component}|\s){1,120}$/u

export function formatContent(text: string, mentions?: Mentions): ReactNode {
  const jumbo = EMOJI_ONLY.test(text) && !/^[\d\s#*]+$/.test(text)
  const ctx: Ctx = { mentions, jumbo }
  const unbreak = (s: string): string => (s.startsWith('\n') ? s.slice(1) : s)
  // Odd pieces are the code between the ``` fences.
  const out = text.split(/```(?:[\w+-]+\n)?([\s\S]+?)```/).map((piece, i) => {
    if (i % 2) return <pre key={i} className="code-block"><code>{unbreak(piece)}</code></pre>
    return piece && <Fragment key={i}>{blocks(i ? unbreak(piece) : piece, ctx)}</Fragment>
  })
  return jumbo ? <span className="jumbo-text">{out}</span> : out
}

export { safeUrl }

/** One-line version for reply previews, pins and notifications. */
export function plain(text: string, mentions?: Mentions): string {
  return text
    .replace(/\|\|[\s\S]+?\|\|/g, '▒▒▒▒')
    .replace(/<@!?(\d+)>/g, (_, id) => '@' + (mentions?.users[id] ?? '…'))
    .replace(/<@&(\d+)>/g, (_, id) => '@' + (mentions?.roles[id]?.name ?? '…'))
    .replace(/<#(\d+)>/g, (_, id) => '#' + (mentions?.channels[id] ?? '…'))
    .replace(/<a?(:\w+:)\d+>/g, '$1')
    .replace(/```(?:\w+\n)?|\*\*|~~|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
