import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { APP_NAME } from '../config'
import { checkToken, tokenFormatError, type TokenCheck } from '../discord/bot'
import { isWindows, PC_APP } from '../desktop'
import { t } from '../i18n'
import { useInstall } from '../install'
import { canStoreTokens } from '../storage'
import { useStore } from '../store'
import Avatar from './Avatar'
import { Check, Close, External, Lock } from './icons'

const clean = (raw: string): string => raw.trim().replace(/^Bot\s+/i, '').replace(/^["']|["']$/g, '')

function Verdict({ check }: { check: Extract<TokenCheck, { ok: true }> }) {
  const off = [
    check.missing.presences && 'Presence',
    check.missing.members && 'Server Members',
    check.missing.content && 'Message Content'
  ].filter(Boolean)
  return (
    <div className="verdict" role="status">
      <Avatar of={check} size={46} />
      <div>
        <span className="verdict-ok"><Check size={15} /> {t('Valid token')}</span>
        <b>{check.name}</b>
        {check.guilds !== null && <small>{t('{n} servers', { n: check.guilds })}</small>}
        <small className={off.length ? 'warn-text' : ''}>
          {off.length ? t('Turned off: {list}. Part of Discord will stay hidden.', { list: off.join(', ') }) : t('All intents are on.')}
        </small>
      </div>
    </div>
  )
}

export default function Login() {
  const [raw, setRaw] = useState('')
  const [keep, setKeep] = useState(true)
  const [shown, setShown] = useState(false)
  const [check, setCheck] = useState<TokenCheck | null>(null)
  const [checking, setChecking] = useState(false)
  const { connecting, connection, loginError, accounts, login, switchAccount, forgetAccount: forget } = useStore(
    useShallow(({ connecting, connection, loginError, accounts, login, switchAccount, forgetAccount }) => ({ connecting, connection, loginError, accounts, login, switchAccount, forgetAccount }))
  )
  const unreachable = connecting && connection === 'reconnecting'
  const storable = canStoreTokens()
  const installed = useInstall((s) => s.installed)
  const token = clean(raw)
  const latest = useRef(token)
  latest.current = token

  const verify = async (): Promise<TokenCheck | null> => {
    const format = tokenFormatError(token)
    setChecking(!format)
    const result: TokenCheck = format ? { ok: false, error: format } : await checkToken(token)
    if (latest.current !== token) return null
    setChecking(false)
    setCheck(result)
    return result
  }

  useEffect(() => {
    setCheck(null)
    setChecking(false)
    if (!token) return
    const timer = setTimeout(verify, 600)
    return () => clearTimeout(timer)
  }, [token])

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    if (!token || connecting || checking) return
    const result = check?.ok ? check : await verify()
    if (result?.ok) void login(token, keep && storable)
  }

  const error =
    (check && !check.ok ? check.error : '') || loginError || (unreachable ? t("Can't reach Discord. Check your connection.") : '')

  return (
    <div className="login">
      <main className="login-card">
          <header className="login-head">
            <img src="./icon.svg" alt="" width="44" height="44" />
            <span><h1>{APP_NAME}</h1><p>{t('Log in with your Discord bot')}</p></span>
          </header>

          {accounts.length > 0 && (
            <div className="login-accounts">
              {accounts.map((a) => (
                <div key={a.id} className="login-account">
                  <button onClick={() => switchAccount(a)} disabled={connecting}>
                    <Avatar of={a} size={32} />
                    <span>{a.name}</span>
                  </button>
                  <button className="icon-btn" onClick={() => forget(a.id)} aria-label={t('Forget this bot')} title={t('Forget this bot')}>
                    <Close size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={submit}>
            <label className="label" htmlFor="token">{t('Bot token')}</label>
            <div className={'token-field' + (check ? (check.ok ? ' good' : ' bad') : '')}>
              <input
                id="token"
                type={shown ? 'text' : 'password'}
                value={raw}
                onChange={(e) => setRaw(e.target.value)}
                placeholder={t('Paste your bot token')}
                autoComplete="off"
                spellCheck={false}
                autoFocus
              />
              <button type="button" onClick={() => setShown(!shown)}>{shown ? t('Hide') : t('Show')}</button>
            </div>
            {checking && <div className="checking" role="status"><span className="spinner" /> {t('Checking with Discord…')}</div>}
            {check?.ok && <Verdict check={check} />}
            {!checking && error && <div className="notice error" role="alert">{error}</div>}
            <label className={'check' + (storable ? '' : ' off')}>
              <input type="checkbox" checked={keep && storable} disabled={!storable} onChange={(e) => setKeep(e.target.checked)} />
              <span>
                {t('Stay logged in on this device')}
                {!storable && <small>{t('Only available when the site uses HTTPS.')}</small>}
              </span>
            </label>
            <button className="btn primary big" type="submit" disabled={connecting || !check?.ok}>
              {connecting ? <span className="spinner" /> : check?.ok ? t('Log in as {name}', { name: check.name }) : t('Log in')}
            </button>
          </form>

          <details>
            <summary>{t('Where do I find the token?')}</summary>
            <ol>
              <li>{t('Open the Developer Portal and pick your application.')}</li>
              <li>{t('In the Bot tab, click Reset Token, then copy it.')}</li>
              <li>{t('On the same page, turn on the three intents: Presence, Server Members and Message Content.')}</li>
            </ol>
            <p>{t('Resetting the token disconnects your bot wherever it is hosted. If you already have it, use the current one.')}</p>
            <a className="btn small" href="https://discord.com/developers/applications" target="_blank" rel="noreferrer noopener">
              {t('Developer Portal')} <External size={15} />
            </a>
          </details>
          {!installed && <button className="login-install" onClick={() => useStore.setState({ dialog: { kind: 'install' } })}>{t(isWindows() ? 'Download for Windows' : 'Install the app')}</button>}
          <p className="login-privacy"><Lock size={15} /> {t(PC_APP ? 'Your token stays on this PC. The app only sends it to Discord.' : 'Your token stays on your device. The site passes it on to Discord and keeps no copy.')}</p>
      </main>
      <footer>
        {t('Unofficial, not affiliated with Discord.')}{' '}
        {([['terms', 'Terms of use'], ['privacy', 'Privacy'], ['data', 'Data'], ['licence', 'Licence']] as const).map(([tab, label]) => (
          <button key={tab} onClick={() => useStore.setState({ dialog: { kind: 'legal', tab } })}>{t(label)}</button>
        ))}
      </footer>
    </div>
  )
}
