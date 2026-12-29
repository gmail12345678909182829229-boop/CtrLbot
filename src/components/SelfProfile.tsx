import { useEffect, useState } from 'react'
import { useEscape } from '../escape'
import { t } from '../i18n'
import { bot, presencePayload, streamUrl, useStore } from '../store'
import Avatar from './Avatar'
import { copyText } from './Message'
import { Copy, Exit, Pencil, Plus } from './icons'
import StreamFields from './StreamFields'

export const STATUSES: [string, string][] = [['online', 'Online'], ['idle', 'Idle'], ['dnd', 'Do not disturb'], ['streaming', 'Streaming'], ['invisible', 'Invisible']]

export const bannerStyle = (banner: string | null, color?: string | null) => ({
  background: (banner ? `url("${banner}") center/cover, ` : '') + (color ?? 'linear-gradient(120deg, #050506 10%, var(--glow))')
})

export default function SelfProfile() {
  const user = useStore((s) => s.user)!
  const accounts = useStore((s) => s.accounts)
  const settings = useStore((s) => s.settings)
  const status = settings.presenceStatus
  const [streaming, setStreaming] = useState(false)
  const [title, setTitle] = useState(settings.streamTitle)
  const [url, setUrl] = useState(settings.streamUrl)
  const show = useStore((s) => s.show)
  const switchAccount = useStore((s) => s.switchAccount)
  const others = accounts.filter((a) => a.id !== user.id)
  const close = (): void => show(null)
  useEscape(close)

  // The session's own copy of the profile can lack the banner.
  useEffect(() => { bot().botProfile().catch(() => {}) }, [])

  const setStatus = (change: Partial<typeof settings>): void => {
    useStore.getState().apply(change)
    bot().setPresence(presencePayload(useStore.getState().settings))
    setStreaming(false)
  }

  return (
    <>
      <div className="pop-back" onClick={close} />
      <div className="popover self">
        <button className="self-banner" onClick={() => show('editProfile')} title={t('Change banner')} aria-label={t('Change banner')} style={bannerStyle(user.banner, user.bannerColor)}><Pencil size={15} /></button>
        <div className="self-head over">
          <Avatar of={user} size={60} status={status} />
          <span><b>{user.name}</b><small>{t('{n} servers', { n: user.guildCount })}</small></span>
        </div>
        <div className="status-grid">
          {STATUSES.map(([id, label]) => (
            <button key={id} className={'menu-item' + ((streaming ? id === 'streaming' : status === id) ? ' active' : '')} onClick={() => (id === 'streaming' ? setStreaming(!streaming) : setStatus({ presenceStatus: id }))}><i className={'status-dot flat ' + id} /> {t(label)}</button>
          ))}
        </div>
        {streaming && (
          <form className="stream-form" onSubmit={(e) => { e.preventDefault(); setStatus({ presenceStatus: 'streaming', streamTitle: title.trim(), streamUrl: streamUrl(url) }) }}>
            <StreamFields title={title} url={url} onTitle={setTitle} onUrl={setUrl} />
            <button className="btn primary" disabled={!streamUrl(url)}>{t('Go streaming')}</button>
          </form>
        )}
        <hr />
        <button className="menu-item" onClick={() => show('editProfile')}><Pencil size={17} /> {t('Edit bot profile')}</button>
        <button className="menu-item" onClick={() => { copyText(user.id, t('ID copied')); close() }}><Copy size={17} /> {t('Copy bot ID')}</button>
        <hr />
        {others.map((a) => (
          <button key={a.id} className="menu-item" onClick={() => switchAccount(a)}><Avatar of={a} size={20} /> <span className="ellipsis">{a.name}</span></button>
        ))}
        <button className="menu-item" onClick={() => useStore.getState().leaveToLogin()}><Plus size={17} /> {t('Use another bot')}</button>
        <button className="menu-item danger" onClick={() => useStore.getState().logout()}><Exit size={17} /> {t('Log out')}</button>
      </div>
    </>
  )
}
