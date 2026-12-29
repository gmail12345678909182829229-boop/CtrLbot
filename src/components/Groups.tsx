import { useEffect, useRef, useState } from 'react'
import { explain } from '../discord/bot'
import { formatContent } from '../format'
import { answer, howTo, isOn, turnOn } from '../groups'
import { t } from '../i18n'
import { bot, useStore } from '../store'
import Avatar from './Avatar'
import { Send } from './icons'
import { copyText } from './Message'
import { Modal } from './Overlays'

/** A group made in Discord, where the bot can only answer when called. */
function Away() {
  const groups = useStore((s) => s.groups)
  const appId = useStore((s) => s.user!.appId)
  const list = Object.values(groups)
  const [on, setOn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState('')
  const [text, setText] = useState('')
  const [now, setNow] = useState(Date.now())
  const end = useRef<HTMLDivElement>(null)
  const g = groups[picked] ?? list.at(-1)

  useEffect(() => { isOn(bot()).then(setOn, () => setOn(false)) }, [])
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    void end.current?.scrollIntoView({ block: 'nearest' })
    if (g?.news) useStore.setState({ groups: { ...useStore.getState().groups, [g.id]: { ...g, news: 0 } } })
  }, [g])

  const enable = async (): Promise<void> => {
    setBusy(true)
    try {
      await turnOn(bot())
      setOn(true)
    } catch (e) {
      useStore.getState().toast(explain(e), 'error')
    }
    setBusy(false)
  }
  const minutes = g ? Math.ceil((g.until - now) / 60_000) : 0
  const can = !!g && g.left > 0 && minutes > 0
  const send = async (): Promise<void> => {
    const value = text.trim()
    if (!value || !can || busy) return
    setBusy(true)
    const r = await answer(bot(), g!.id, value)
    setBusy(false)
    if (r.ok) setText('')
    else useStore.getState().toast(r.error, 'error')
  }

  return (
      <div className="form away">
        {on === null ? <p className="empty-note"><span className="spinner" /></p> : !on ? (
          <>
            <p>{t('Discord does not let a bot be a member of a private group. But a friend can add your bot to their account and make it speak in the group with /ctrl. Their message arrives here, and you answer.')}</p>
            <p className="muted">{t('This adds two commands to your bot and lets people add it to their account.')}</p>
            <button className="btn primary" disabled={busy} onClick={() => void enable()}>{busy ? <span className="spinner" /> : t('Turn on groups')}</button>
          </>
        ) : (
          <>
            {!g && (
              <ol className="steps">
                <li>{t('Send the link to a friend who is in the group. They add the bot to their account.')}</li>
                <li>{t('In the group, they type /ctrl and their message.')}</li>
                <li>{t('The message shows up here, and you answer.')}</li>
              </ol>
            )}
            {list.length > 1 && <div className="tabs">{list.map((x) => <button key={x.id} className={x === g ? 'on' : ''} onClick={() => setPicked(x.id)}>{x.name}{x.news > 0 && ` (${x.news})`}</button>)}</div>}
            {g && (
              <>
                {list.length === 1 && <h3>{g.name}</h3>}
                <div className="group-lines">
                  {g.lines.map((l) => <div key={l.id} className={'group-line' + (l.mine ? ' mine' : '')}><Avatar of={{ name: l.author, avatar: l.avatar }} size={30} /><span><b>{l.author}</b><span className="message-text">{formatContent(l.text, bot().mentionsOf(l.text, null))}</span></span></div>)}
                  <div ref={end} />
                </div>
                <form className="field-row" onSubmit={(e) => { e.preventDefault(); void send() }}>
                  <input className="input" value={text} maxLength={2000} disabled={!can} onChange={(e) => setText(e.target.value)} placeholder={t('Answer in the group')} aria-label={t('Answer in the group')} />
                  <button className="btn primary" disabled={!can || busy || !text.trim()} aria-label={t('Send')}><Send size={18} /></button>
                </form>
                <p className="muted">{can ? t('{n} answers left, for {m} min. Each new /ctrl gives 5 more.', { n: g.left, m: minutes }) : t('Someone in the group must call the bot again with /ctrl.')}</p>
              </>
            )}
            <button className="btn" onClick={() => copyText(howTo(appId), t('Copied: send it to your friend.'))}>{t('Copy the link for a friend')}</button>
            <p className="muted">{t('Only messages sent with /ctrl arrive here: Discord hides the others from bots. Voice in a group is not possible.')}</p>
          </>
        )}
      </div>
  )
}

export function GroupsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={t('Groups')} onClose={onClose} width={520}>
      <Away />
    </Modal>
  )
}
