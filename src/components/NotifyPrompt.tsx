import { useState } from 'react'
import { t } from '../i18n'
import { isIOS, useInstall } from '../install'
import { notifyPermission } from '../notify'
import { useStore } from '../store'
import { Close } from './icons'

const KEY = 'botcord:notify-asked'

/** Asks once for notifications: browsers only allow the question after a click. */
export default function NotifyPrompt() {
  const installed = useInstall((s) => s.installed)
  const [hidden, setHidden] = useState(() => !!localStorage.getItem(KEY))
  const supported = 'Notification' in window
  const needsInstall = !supported && isIOS() && !installed
  if (hidden || (supported ? notifyPermission() !== 'default' : !needsInstall)) return null
  const done = (): void => {
    localStorage.setItem(KEY, '1')
    setHidden(true)
  }
  return (
    <div className="notify-prompt">
      <span>{needsInstall ? t('Add CtrLbot to your home screen to get notifications.') : t('Get notified of new messages.')}</span>
      <button className="btn small primary" onClick={() => {
        if (needsInstall) useStore.setState({ dialog: { kind: 'install' } })
        else void Notification.requestPermission().then(done)
      }}>{needsInstall ? t('How?') : t('Allow')}</button>
      <button className="icon-btn" onClick={done} aria-label={t('Close')}><Close size={15} /></button>
    </div>
  )
}
