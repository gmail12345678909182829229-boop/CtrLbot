import { PC_OUT } from './changelog'

/** The Windows app: this same site inside a window, which adds what a browser tab cannot do. */

interface PC {
  version: string
  startup: boolean
  tray: boolean
  /** Whether it knows where to look for a newer version. */
  updates: boolean
  /** The Microsoft Store installed it, and updates it. */
  store?: boolean
  /** Whether the page can float over the desktop, in separate panes without a window around them. */
  glass?: boolean
}

type Host = EventTarget & { postMessage: (message: unknown) => void }
type Told = { large?: boolean; open?: string; updateFailed?: true }

const { ctrlbotPC, chrome } = window as typeof window & { ctrlbotPC?: PC; chrome?: { webview?: Host } }
const host = ctrlbotPC && chrome?.webview

/** Null in a browser. */
export const PC_APP: PC | null = host ? ctrlbotPC : null
export const SETUP = './CtrLbot-Setup.exe'
/** Whether to offer the app here. */
export const isWindows = (): boolean => PC_OUT && /Windows NT/.test(navigator.userAgent)

export const tellPC = (message: { do: 'notify' | 'clear' | 'badge' | 'set' | 'update' | 'full' | 'glass' | 'panes' | 'window' } & Record<string, unknown>): void => host?.postMessage(message)

export function hearPC(listen: (told: Told) => void): () => void {
  const on = (e: Event): void => listen((e as MessageEvent<Told>).data)
  host?.addEventListener('message', on)
  return () => host?.removeEventListener('message', on)
}
