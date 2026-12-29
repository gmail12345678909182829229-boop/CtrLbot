import { useEffect, useState } from 'react'
import { APP_NAME } from '../config'
import { hearPC, PC_APP, tellPC } from '../desktop'
import { t } from '../i18n'

/** In the Windows app there is no frame: the page draws the title bar, and says when it is held. */

const does = (what: string, more?: object): void => tellPC({ do: 'window', what, ...more })
/** Sides and corners, with the number Windows gives each. */
const EDGES = { w: 10, e: 11, n: 12, nw: 13, ne: 14, s: 15, sw: 16, se: 17 }
/** Empty space of these holds the window. Their buttons and fields keep their own use. */
const HOLDS = '.winbar, .chat-head, .sidebar-head, .rail, .workspace, .page, .login, .nav'
const OWN_USE = 'button, a, input, textarea, select, label, [role], [contenteditable], .row, .rail-item, .members, .chat > :not(.chat-head), .page-nav, .page-body, .login-card, footer, .modal-back, .menu, .popover, .edge'

function hold(e: MouseEvent): void {
  const at = e.target as Element
  if (e.button || !at.closest?.(HOLDS) || at.closest(OWN_USE)) return
  e.preventDefault()
  does(e.detail === 2 ? 'max' : 'drag')
}

const Sign = ({ d }: { d: string }) => <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>

export default function WindowBar() {
  const [large, setLarge] = useState(false)
  useEffect(() => hearPC((m) => { if (m.large !== undefined) setLarge(m.large) }), [])
  useEffect(() => {
    document.addEventListener('mousedown', hold)
    return () => document.removeEventListener('mousedown', hold)
  }, [])
  if (!PC_APP?.glass) return null
  return (
    <>
      <div className="winbar">
        <span className="drop"><img src="./icon-192.png" alt="" width={18} height={18} />{APP_NAME}</span>
        <span className="drop">
          <button onClick={() => does('min')} aria-label={t('Minimize')}><Sign d="M2 6h8" /></button>
          <button onClick={() => does('max')} aria-label={large ? t('Restore') : t('Maximize')}><Sign d={large ? 'M4 4V2h6v6H8M2 4h6v6H2Z' : 'M2.2 2.2h7.6v7.6H2.2Z'} /></button>
          <button className="shut" onClick={() => does('close')} aria-label={t('Close')}><Sign d="m2.5 2.5 7 7m0-7-7 7" /></button>
        </span>
      </div>
      {!large && Object.entries(EDGES).map(([side, edge]) => <i key={side} className={'edge edge-' + side} onMouseDown={(e) => { if (!e.button) does('size', { edge }) }} />)}
    </>
  )
}
