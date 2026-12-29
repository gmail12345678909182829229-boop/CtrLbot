import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { t } from '../i18n'
import { useEscape } from '../escape'
import { useStore } from '../store'
import { Check, Chevron, Close } from './icons'

export function Modal({ title, onClose, children, width = 540, footer }: {
  title: string
  onClose: () => void
  children: ReactNode
  width?: number
  footer?: ReactNode
}) {
  useEscape(onClose)
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: width }} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label={t('Close')}><Close /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  )
}

type At = { x: number; y: number }

/** For onContextMenu: opens one of our menus where the pointer is, instead of the browser's. */
export const menuAt = (open: (at: At) => Partial<ReturnType<typeof useStore.getState>>) => (e: React.MouseEvent): void => {
  e.preventDefault()
  useStore.setState(open({ x: e.clientX, y: e.clientY }))
}

/** Colour of a name, when a role gives it one. */
export const tint = (color: string | null | undefined): { color: string } | undefined => (color ? { color } : undefined)

const EDGE = 8
const fit = (at: number, length: number, room: number): number => Math.max(EDGE, Math.min(at, room - length - EDGE))

/** Menu that stays inside the window. */
export function Menu({ x, y, onClose, children }: At & { onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState({ left: x, top: y })
  useEscape(onClose)
  useLayoutEffect(() => {
    const { width, height } = box.current!.getBoundingClientRect()
    setPlace({ left: fit(x, width, window.innerWidth), top: fit(y, height, window.innerHeight) })
  }, [x, y])
  const leave = (e: React.MouseEvent): void => {
    if (e.type === 'contextmenu') e.preventDefault()
    if (e.type === 'contextmenu' || !box.current?.contains(e.target as Node)) onClose()
  }
  return (
    <div className="menu-back" onClick={leave} onContextMenu={leave}>
      <div className="menu" role="menu" ref={box} style={place}>{children}</div>
    </div>
  )
}

export function ConfirmDialog() {
  const c = useStore((s) => s.confirm)
  if (!c) return null
  return (
    <Modal
      title={c.title}
      width={420}
      onClose={() => c.resolve(false)}
      footer={
        <>
          <button className="btn" onClick={() => c.resolve(false)}>{t('Cancel')}</button>
          <button className={'btn ' + (c.safe ? 'primary' : 'danger')} autoFocus onClick={() => c.resolve(true)}>{c.action}</button>
        </>
      }
    >
      <p className="muted">{c.body}</p>
    </Modal>
  )
}

const ZOOMS = [1, 2.5]
const MOST = 8

/** A picture in full. Touch it to zoom, drag it once zoomed, slide or use the arrows for the next one. */
export function Lightbox() {
  const src = useStore((s) => s.lightbox)
  const [list, setList] = useState<string[]>([])
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 })
  const fingers = useRef(new Map<number, At>())
  const start = useRef({ x: 0, y: 0, far: 0, zoom: 1, moved: false, two: false })
  const close = (): void => useStore.setState({ lightbox: null })
  useEscape(close, !!src)

  // The other pictures of the conversation, in the order of the screen.
  useEffect(() => {
    if (!src) return setList([])
    setView({ zoom: 1, x: 0, y: 0 })
    setList((now) => now.includes(src) ? now : [...new Set([...document.querySelectorAll<HTMLImageElement>('.message-scroll .picture img')].filter((x) => x.offsetWidth).map((x) => x.getAttribute('src')!))])
  }, [src])

  const at = src ? list.indexOf(src) : -1
  const go = (by: number): void => { if (at >= 0 && list[at + by]) useStore.setState({ lightbox: list[at + by] }) }
  const keys = useRef(go)
  keys.current = go
  useEffect(() => {
    if (!src) return
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'ArrowLeft') keys.current(-1); else if (e.key === 'ArrowRight') keys.current(1) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [src])
  if (!src) return null

  /** Zooms around a point of the screen, which stays where it is. */
  const zoomTo = (zoom: number, px: number, py: number): void => setView((v) => {
    const next = Math.max(1, Math.min(MOST, zoom))
    if (next === 1) return { zoom: 1, x: 0, y: 0 }
    const cx = px - innerWidth / 2, cy = py - innerHeight / 2
    return { zoom: next, x: cx - ((cx - v.x) * next) / v.zoom, y: cy - ((cy - v.y) * next) / v.zoom }
  })
  const spread = (): number => {
    const [a, b] = [...fingers.current.values()]
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
  const down = (e: React.PointerEvent): void => {
    if (!fingers.current.size) start.current.two = start.current.moved = false
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    e.currentTarget.setPointerCapture?.(e.pointerId)
    Object.assign(start.current, { x: e.clientX, y: e.clientY, far: spread(), zoom: view.zoom })
    if (fingers.current.size > 1) start.current.two = true
  }
  const move = (e: React.PointerEvent): void => {
    const was = fingers.current.get(e.pointerId)
    if (!was) return
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const s = start.current
    if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 6) s.moved = true
    if (fingers.current.size === 2 && s.far) {
      const [a, b] = [...fingers.current.values()]
      zoomTo((s.zoom * spread()) / s.far, (a.x + b.x) / 2, (a.y + b.y) / 2)
    } else if (view.zoom > 1) setView((v) => ({ ...v, x: v.x + e.clientX - was.x, y: v.y + e.clientY - was.y }))
  }
  const up = (e: React.PointerEvent): void => {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size) return
    const s = start.current
    const across = e.clientX - s.x
    if (s.two) return
    if (view.zoom === 1 && Math.abs(across) > 60 && Math.abs(across) > Math.abs(e.clientY - s.y)) go(across < 0 ? 1 : -1)
    else if (!s.moved) zoomTo(view.zoom > 1 ? ZOOMS[0] : ZOOMS[1], e.clientX, e.clientY)
  }
  return (
    <div className="modal-back lightbox" onClick={(e) => e.target === e.currentTarget && close()} onWheel={(e) => zoomTo(view.zoom * (e.deltaY < 0 ? 1.25 : 0.8), e.clientX, e.clientY)}>
      <img src={src} alt="" draggable={false} className={view.zoom > 1 ? 'zoomed' : ''} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={(e) => { fingers.current.delete(e.pointerId) }} />
      <a href={src} target="_blank" rel="noreferrer noopener">{t('Open original')}</a>
      <button className="icon-btn light-close" onClick={close} aria-label={t('Close')} title={t('Close')}><Close size={24} /></button>
      {at > 0 && <button className="icon-btn light-side before" onClick={() => go(-1)} aria-label={t('Previous image')} title={t('Previous image')}><Chevron size={28} /></button>}
      {at >= 0 && at < list.length - 1 && <button className="icon-btn light-side after" onClick={() => go(1)} aria-label={t('Next image')} title={t('Next image')}><Chevron size={28} /></button>}
    </div>
  )
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts)
  return (
    <div className="toasts" role="status">
      {toasts.map((x) => (
        <button key={x.id} className={'toast ' + x.kind} onClick={() => useStore.getState().closeToast(x.id)} title={t('Close')}>
          {x.kind === 'success' && <Check size={16} />}
          {x.text}
        </button>
      ))}
    </div>
  )
}

/** On phones the tabs are a strip that scrolls: keeps the open one visible. */
export function useTabInView(tab: string) {
  const nav = useRef<HTMLElement>(null)
  // The braces matter: recent browsers return a promise here, which React would take for a cleanup.
  useEffect(() => { void nav.current?.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [tab])
  return nav
}
