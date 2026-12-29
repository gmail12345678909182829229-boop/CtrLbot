import { createContext, useContext } from 'react'
import { emojiUrl } from '../emojis'
import { formatContent } from '../format'
import { locale, t } from '../i18n'
import { useStore } from '../store'
import type { ApiComponent, ApiEmbed, Mentions } from '../types'
import { External, File } from './icons'

const css = (color?: number | null): string | undefined =>
  color == null ? undefined : '#' + color.toString(16).padStart(6, '0')
const web = (url?: string): string | undefined => (url && /^https?:\/\//i.test(url) ? url : undefined)

export function Picture({ src, className }: { src?: string; className?: string }) {
  if (!web(src)) return null
  return (
    <button className={'picture ' + (className ?? '')} onClick={() => useStore.setState({ lightbox: src! })} aria-label={t('Enlarge image')}>
      <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => (e.currentTarget.parentElement!.style.display = 'none')} />
    </button>
  )
}

const Maybe = ({ href, children }: { href?: string; children: React.ReactNode }) =>
  web(href) ? <a href={href} target="_blank" rel="noreferrer noopener">{children}</a> : <>{children}</>

export function Embed({ e, mentions }: { e: ApiEmbed; mentions?: Mentions }) {
  const image = e.image?.proxy_url ?? e.image?.url
  const thumb = e.thumbnail?.proxy_url ?? e.thumbnail?.url
  if (e.type === 'image') return <Picture src={thumb ?? e.url} />
  if (e.type === 'gifv')
    return <video className="gifv" src={web(e.video?.proxy_url ?? e.video?.url)} poster={web(thumb)} autoPlay loop muted playsInline />
  const isVideo = e.type === 'video'
  return (
    <article className="embed" style={{ borderLeftColor: css(e.color) }}>
      <div className="embed-main">
        {e.provider?.name && <div className="embed-provider">{e.provider.name}</div>}
        {e.author?.name && (
          <div className="embed-author">
            {web(e.author.proxy_icon_url ?? e.author.icon_url) && <img src={e.author.proxy_icon_url ?? e.author.icon_url} alt="" referrerPolicy="no-referrer" />}
            <Maybe href={e.author.url}>{e.author.name}</Maybe>
          </div>
        )}
        {e.title && <div className="embed-title"><Maybe href={e.url}>{formatContent(e.title, mentions)}</Maybe></div>}
        {e.description && !isVideo && <div className="embed-desc">{formatContent(e.description, mentions)}</div>}
        {!!e.fields?.length && (
          <div className="embed-fields">
            {e.fields.map((f, i) => (
              <div key={i} className={f.inline ? 'inline' : ''}>
                <b>{formatContent(f.name, mentions)}</b>
                <div>{formatContent(f.value, mentions)}</div>
              </div>
            ))}
          </div>
        )}
        <Picture src={image ?? (isVideo ? thumb : undefined)} className="embed-image" />
        {(e.footer?.text || e.timestamp) && (
          <div className="embed-footer">
            {web(e.footer?.proxy_icon_url ?? e.footer?.icon_url) && <img src={e.footer!.proxy_icon_url ?? e.footer!.icon_url} alt="" referrerPolicy="no-referrer" />}
            {[e.footer?.text, e.timestamp && new Date(e.timestamp).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' })].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>
      {!isVideo && <Picture src={thumb} className="embed-thumb" />}
    </article>
  )
}

/** What the buttons do in an answer shown by the app. Those of messages cannot be pressed by a bot. */
export const Press = createContext<((id: string) => void) | null>(null)

const BUTTON = ['', 'primary', 'secondary', 'success', 'danger', 'link', 'secondary']

export function Component({ c, mentions }: { c: ApiComponent; mentions?: Mentions }) {
  const press = useContext(Press)
  const kids = (c.components ?? []).map((x, i) => <Component key={i} c={x} mentions={mentions} />)
  switch (c.type) {
    case 1:
      return <div className="comp-row">{kids}</div>
    case 2: {
      const face = (
        <>
          {c.emoji?.id ? (
            <img className="custom-emoji" src={emojiUrl(c.emoji.id, c.emoji.animated, 48)} alt="" />
          ) : c.emoji?.name && <span>{c.emoji.name}</span>}
          {c.label && <span>{c.label}</span>}
          {c.style === 5 && <External size={14} />}
        </>
      )
      if (press && c.custom_id && !c.disabled) return <button type="button" className={'comp-btn ' + (BUTTON[c.style ?? 2] ?? 'secondary')} onClick={() => press(c.custom_id!)}>{face}</button>
      return c.style === 5 && web(c.url) ? (
        <a className="comp-btn link" href={c.url} target="_blank" rel="noreferrer noopener">{face}</a>
      ) : (
        <span className={'comp-btn ' + (BUTTON[c.style ?? 2] ?? 'secondary')} title={t('Bots cannot click buttons')}>{face}</span>
      )
    }
    case 3: case 5: case 6: case 7: case 8:
      return <span className="comp-select" title={t('Bots cannot use menus')}>{c.placeholder || t('Select an option')}</span>
    case 9:
      return <div className="comp-section"><div>{kids}</div>{c.accessory && <Component c={c.accessory} mentions={mentions} />}</div>
    case 10:
      return <div className="message-text">{formatContent(c.content ?? '', mentions)}</div>
    case 11:
      return <Picture src={c.media?.proxy_url ?? c.media?.url} className="embed-thumb" />
    case 12:
      return <div className="media">{c.items?.map((x, i) => <Picture key={i} src={x.media.proxy_url ?? x.media.url} />)}</div>
    case 13:
      return <a className="file" href={web(c.file?.url)} target="_blank" rel="noreferrer noopener"><File /> <span>{c.name ?? t('File')}</span></a>
    case 14:
      return c.divider === false ? <div className="comp-gap" /> : <hr className="comp-sep" />
    case 17:
      return <article className="embed comp-box" style={{ borderLeftColor: css(c.accent_color) }}><div className="embed-main">{kids}</div></article>
    default:
      return null
  }
}
