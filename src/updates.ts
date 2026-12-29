import { RELEASES, type Release } from './changelog'
import { APP_VERSION, MOCK_API } from './config'
import { hearPC, PC_APP, tellPC } from './desktop'
import { locale, typeset } from './i18n'
import { handOff, savePlace } from './storage'
import { useStore } from './store'

const SEEN = 'botcord:version'
let offered = ''

export const notesOf = (r: Pick<Release, 'notes'>): string[] => r.notes.map((n) => typeset(locale().startsWith('fr') ? n.fr : n.en))

const newer = (a: string, b: string): boolean => a.localeCompare(b, undefined, { numeric: true }) > 0

/** On the first opening of a version, says what it brings. */
export function announceVersion(returning: boolean): void {
  const seen = localStorage.getItem(SEEN)
  localStorage.setItem(SEEN, APP_VERSION)
  if ((seen || returning) && seen !== APP_VERSION) useStore.setState({ dialog: { kind: 'news', version: APP_VERSION, notes: notesOf(RELEASES[0]), update: false } })
}

const windowBehind = (latest: Release): boolean => !!PC_APP && !!latest.next && newer(latest.next.version, PC_APP.version)

/** Looks for a newer version. Null when the site cannot be reached. */
export async function lookForUpdate(): Promise<Release | false | null> {
  try {
    const latest: Release = await (await fetch('./version.json', { cache: 'no-store' })).json()
    // On the PC app, the window around the site has a version of its own.
    if (!newer(latest.version, APP_VERSION) && !windowBehind(latest)) return false
    // Stays in the settings for whoever answers "Later".
    useStore.setState({ update: latest })
    return latest
  } catch {
    return null
  }
}

async function check(): Promise<void> {
  if (document.hidden || MOCK_API || (PC_APP && !PC_APP.updates)) return
  const latest = await lookForUpdate()
  if (!latest || latest.version === offered) return
  offered = latest.version
  useStore.setState({ dialog: { kind: 'news', version: latest.version, notes: notesOf(latest), update: true } })
}

/** Reloads on the new version without logging anyone out. */
export async function applyUpdate(version: string): Promise<void> {
  localStorage.setItem(SEEN, version)
  const { session, user, activeGuildId, channel, drawer } = useStore.getState()
  const { update } = useStore.getState()
  const whole = !!update && windowBehind(update)
  await handOff(session, whole)
  if (user) savePlace({ botId: user.id, guildId: activeGuildId, channelId: channel?.channelId ?? null, drawer: drawer === 'nav' }, whole)
  if (!whole) return location.reload()
  // The app downloads its new version, closes and opens again. If it cannot, the site at least is updated.
  hearPC((told) => told.updateFailed && location.reload())
  tellPC({ do: 'update' })
}

export function watchUpdates(): void {
  setInterval(check, 5 * 60_000)
  document.addEventListener('visibilitychange', check)
  void check()
}
