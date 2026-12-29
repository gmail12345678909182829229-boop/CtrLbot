import { t } from '../i18n'
import { streamUrl } from '../store'

interface Props {
  title: string
  url: string
  onTitle: (v: string) => void
  onUrl: (v: string) => void
}

export default function StreamFields({ title, url, onTitle, onUrl }: Props) {
  return (
    <>
      <input className="input" value={title} maxLength={128} onChange={(e) => onTitle(e.target.value)} placeholder={t('Stream title')} aria-label={t('Stream title')} />
      <input className="input" value={url} onChange={(e) => onUrl(e.target.value)} placeholder="https://twitch.tv/..." aria-label={t('Stream link')} />
      <small className={url && !streamUrl(url) ? 'warn-text' : 'muted'}>{t('Discord only accepts a Twitch or YouTube link.')}</small>
    </>
  )
}
