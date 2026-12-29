import type { Language } from './types'
import { fr } from './locales/fr'

let current: 'fr' | 'en' = 'en'

export function setLanguage(lang: Language): void {
  current = lang === 'auto' ? (navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en') : lang
  document.documentElement.lang = current
}

export const locale = (): string => (current === 'fr' ? 'fr-FR' : 'en-GB')

/** French puts a space before these signs, which must not end up alone on the next line. */
export const typeset = (s: string): string => (current === 'fr' ? s.replace(/ ([:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0') : s)

/** English source strings double as keys. */
export function t(en: string, vars?: Record<string, string | number>): string {
  const text = typeset(current === 'fr' ? (fr[en] ?? en) : en)
  return vars ? text.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) : text
}
