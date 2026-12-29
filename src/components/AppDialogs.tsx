import { useState } from 'react'
import { isWindows, SETUP } from '../desktop'
import { t, typeset } from '../i18n'
import { SOURCE } from '../config'
import { isIOS, useInstall } from '../install'
import { data, privacy, terms } from '../legal'
import { useStore } from '../store'
import type { Dialog } from '../types'
import { applyUpdate } from '../updates'
import { NotifyDialog } from './Notices'
import { Modal } from './Overlays'

const close = (): void => useStore.setState({ dialog: null })

function News({ d }: { d: Extract<Dialog, { kind: 'news' }> }) {
  const [busy, setBusy] = useState(false)
  return (
    <Modal
      title={d.update ? t('Update to V{v}', { v: d.version }) : t('Updated to V{v}', { v: d.version })}
      onClose={close}
      width={480}
      footer={d.update
        ? <><button className="btn" onClick={() => { close(); useStore.getState().toast(t('The update waits for you in Settings, Updates.')) }}>{t('Later')}</button><button className="btn primary" disabled={busy} onClick={() => { setBusy(true); void applyUpdate(d.version) }}>{busy ? <span className="spinner" /> : t('Update now')}</button></>
        : <button className="btn primary" onClick={close}>{t('Got it')}</button>}
    >
      <h3 className="news-title">{t('Features')}</h3>
      <ul className="news">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      {d.update && <p className="muted">{t('It takes a second. You stay logged in and nothing is lost: status, settings, modules and unsent messages.')}</p>}
    </Modal>
  )
}

const LEGAL = [['terms', 'Terms of use'], ['privacy', 'Privacy'], ['data', 'Data'], ['licence', 'Licence']] as const

export function LegalText({ start = 'terms' }: { start?: (typeof LEGAL)[number][0] }) {
  const [tab, setTab] = useState(start)
  return (
    <div className="legal">
      <div className="tabs" role="tablist">{LEGAL.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{t(label)}</button>)}</div>
      {tab === 'licence' ? (
        <>
          <p>{t('CtrLbot is free software, under the GNU GPL version 3. You may read its code, change it and share it under the same licence. It comes with no warranty.')}</p>
          <p>{t('The CtrLbot name and logo are not included: a changed copy must use another name, and nobody may pose as us.')}</p>
          <p><a href={SOURCE} target="_blank" rel="noreferrer noopener">{t('Read the code')}</a></p>
          <p className="muted">{t('Discord is a trademark of Discord Inc. CtrLbot is not affiliated with it.')}</p>
        </>
      ) : (tab === 'terms' ? terms() : tab === 'privacy' ? privacy() : data()).map(([title, text]) => <section key={title}><h3>{title}</h3><p>{typeset(text)}</p></section>)}
    </div>
  )
}

export function InstallGuide() {
  const { installed, event } = useInstall()
  if (installed) return <p className="notice">{t('CtrLbot is installed on this device.')}</p>
  if (isWindows())
    return (
      <>
        <a className="btn primary" href={SETUP} download>{t('Download for Windows')}</a>
        {event && <p className="notice"><span>{t('No file to open and no Windows warning: install it from here. It opens in its own window.')}</span><button className="btn small" onClick={() => void event.prompt()}>{t('Install from the browser')}</button></p>}
        <ol className="steps">
          <li>{t('Open the downloaded file, CtrLbot-Setup.')}</li>
          <li>{t('If Windows shows a blue “Windows protected your PC” window: More info, then Run anyway. It does that with every new app that has no paid certificate.')}</li>
          <li>{t('Click Install, then log in with your token once.')}</li>
        </ol>
        <p className="muted">{t('Windows 10 or 11. Your token stays on your PC, encrypted.')}</p>
      </>
    )
  if (event) return <button className="btn primary" onClick={() => void event.prompt()}>{t('Install the app')}</button>
  if (isIOS())
    return (
      <>
        <ol className="steps">
          <li>{t('Open this page in Safari.')}</li>
          <li>{t('Touch the ≡ or ••• button next to the address, then scroll to the very top of the menu and touch Share. With an older iPhone, Share is the square with an arrow at the bottom.')}</li>
          <li>{t('Scroll down and touch “Add to Home Screen”. If you do not see it, touch “More” first.')}</li>
          <li>{t('Keep “Open as Web App” on, then touch Add.')}</li>
        </ol>
        <p className="muted">{t('The app on the home screen does not share its login with Safari: log in once more there, with “Stay logged in” ticked.')}</p>
      </>
    )
  return <ol className="steps"><li>{t('Open the menu of your browser (⋮).')}</li><li>{t('Choose “Install app” or “Add to Home Screen”.')}</li></ol>
}

export default function AppDialogs() {
  const d = useStore((s) => s.dialog)
  if (d?.kind === 'news') return <News d={d} />
  if (d?.kind === 'legal') return <Modal title={t('Legal information')} onClose={close} width={620}><LegalText start={d.tab} /></Modal>
  if (d?.kind === 'notify') return <NotifyDialog key={d.id} d={d} />
  if (d?.kind === 'install') return <Modal title={t('Install the app')} onClose={close} width={460}><InstallGuide /></Modal>
  return null
}
