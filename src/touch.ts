const HOLD = 420
const SLACK = 10

/** Dragging starts with a long press on touch screens, which is kept for the menus. */
export const touchOnly = (): boolean => window.matchMedia('(hover: none)').matches

/** iPhones never send `contextmenu`, so a long press sends one to whatever is under the finger. */
export function enableLongPress(): void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let start = { x: 0, y: 0 }
  let held = false
  const cancel = (): void => clearTimeout(timer)

  window.addEventListener('touchstart', (e) => {
    cancel()
    held = false
    const target = e.target as HTMLElement
    if (e.touches.length !== 1 || target.closest('input, textarea, select, video, audio, .menu')) return
    const { clientX: x, clientY: y } = e.touches[0]
    start = { x, y }
    timer = setTimeout(() => {
      // Someone canceled the event: a menu opened, so lifting the finger must not click.
      held = !target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }))
      if (held) navigator.vibrate?.(12)
    }, HOLD)
  }, { passive: true })
  window.addEventListener('touchmove', (e) => {
    const p = e.touches[0]
    if (Math.hypot(p.clientX - start.x, p.clientY - start.y) > SLACK) cancel()
  }, { passive: true })
  window.addEventListener('touchend', (e) => {
    cancel()
    if (held) e.preventDefault()
    held = false
  }, { passive: false })
  window.addEventListener('touchcancel', cancel)
  // Android sends its own: whichever comes first wins.
  window.addEventListener('contextmenu', (e) => {
    if (!e.isTrusted) return
    cancel()
    if (held) {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }, true)
}
