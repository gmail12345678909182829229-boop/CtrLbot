import { Component, type ReactNode } from 'react'
import { t } from '../i18n'

/** Without this, one faulty screen would leave the whole page empty. */
export default class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <div className="crash">
        <h1>{t('This screen stopped working.')}</h1>
        <p className="muted">{t('Your bot and your servers are fine. Reload to continue.')}</p>
        <button className="btn primary" onClick={() => location.reload()}>{t('Reload')}</button>
      </div>
    )
  }
}
