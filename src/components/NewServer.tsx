import { useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { useStore } from '../store'
import { External } from './icons'
import { Modal } from './Overlays'
import { inviteUrl } from './ServerRail'
import { openServerTab } from './ServerSettings'

/** Discord no longer lets bots create servers: the person creates it, the bot comes in and sets everything up. */
export default function NewServer() {
  const appId = useStore((s) => s.user!.appId)
  const guilds = useStore((s) => s.guilds)
  const before = useRef(new Set(guilds.map((g) => g.id)))
  const [created, setCreated] = useState(false)
  const close = (): void => useStore.setState({ dialog: null })
  const fresh = guilds.find((g) => !before.current.has(g.id))

  useEffect(() => {
    if (!fresh) return
    close()
    useStore.getState().selectGuild(fresh.id)
    if (created) openServerTab('templates')
  }, [fresh])

  return (
    <Modal title={t('Add a server')} onClose={close} width={460}>
      <div className="form">
        <h3>{t('A server you already have')}</h3>
        <a className="btn" href={inviteUrl(appId)} target="_blank" rel="noreferrer noopener">{t('Add the bot')} <External size={15} /></a>
        <h3>{t('A new server')}</h3>
        <ol className="steps">
          <li>{t('Create it on Discord: a name, a picture, done.')}</li>
          <li>{t('Add the bot to it. CtrLbot opens it by itself.')}</li>
          <li>{t('Choose a template: channels, roles and rules are made for you.')}</li>
        </ol>
        <div className="field-row">
          <a className={'btn' + (created ? '' : ' primary')} href="https://discord.new" target="_blank" rel="noreferrer noopener" onClick={() => setCreated(true)}>{t('Create the server')} <External size={15} /></a>
          <a className={'btn' + (created ? ' primary' : '')} href={inviteUrl(appId)} target="_blank" rel="noreferrer noopener" onClick={() => setCreated(true)}>{t('Add the bot')} <External size={15} /></a>
        </div>
        {created && <p className="muted"><span className="spinner" /> {t('Waiting for the bot to come in…')}</p>}
      </div>
    </Modal>
  )
}
