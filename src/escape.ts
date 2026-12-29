import { useEffect, useRef } from 'react'

const escapeStack: { current: () => void }[] = []

window.addEventListener('keydown', (e) => {
  const top = escapeStack.at(-1)
  if (e.key !== 'Escape' || !top) return
  e.stopPropagation()
  top.current()
}, true)

/** Escape closes only the most recently opened layer. */
export function useEscape(onClose: () => void, enabled = true): void {
  const latest = useRef(onClose)
  latest.current = onClose
  useEffect(() => {
    if (!enabled) return
    escapeStack.push(latest)
    return () => void escapeStack.splice(escapeStack.indexOf(latest), 1)
  }, [enabled])
}
