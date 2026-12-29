import { create } from 'zustand'
import { PC_APP } from './desktop'

interface PromptEvent extends Event {
  prompt: () => Promise<void>
}

const standalone = (): boolean => !!PC_APP || window.matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone

export const isIOS = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)

export const useInstall = create<{ installed: boolean; event: PromptEvent | null }>(() => ({ installed: standalone(), event: null }))

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  useInstall.setState({ event: e as PromptEvent })
})
window.addEventListener('appinstalled', () => useInstall.setState({ installed: true, event: null }))

// iOS bug (WebKit 313800): an installed app can be shorter than the screen, with a strip under it
// that the page cannot paint. The home bar sits in that strip, so no room has to be kept for it.
const measure = (): void => {
  const sides = [screen.width, screen.height]
  const full = window.matchMedia('(orientation: portrait)').matches ? Math.max(...sides) : Math.min(...sides)
  document.documentElement.classList.toggle('strip', isIOS() && standalone() && full - window.innerHeight > 30)
}
measure()
window.addEventListener('resize', measure)
