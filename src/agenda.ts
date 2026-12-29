import { has } from './extensions'
import { t } from './i18n'
import { AGENDA_KEY, loadAgenda, saveAgenda } from './storage'
import { bot, useStore } from './store'
import type { AgendaItem } from './types'

/** Messages to send later and reminders. They are kept on this device, and only leave while CtrLbot is open. */

/** Beyond this delay a message no longer goes by itself: the app was closed, and it may be out of place. */
const LATE = 2 * 60_000

const publish = (list: AgendaItem[]): void => {
  const agenda = list.toSorted((a, b) => a.at - b.at)
  saveAgenda(agenda)
  useStore.setState({ agenda })
}

/** Storage is the reference: another tab may have changed it. */
export const plan = (item: AgendaItem): void => publish([...loadAgenda().filter((x) => x.id !== item.id), item])
export const unplan = (id: string): void => publish(loadAgenda().filter((x) => x.id !== id))

export async function sendNow(item: AgendaItem): Promise<void> {
  // Written first: if the app closes halfway, the message is not sent twice.
  plan({ ...item, state: 'cut' })
  const r = await bot().send(item.channelId, item.text, { replyTo: item.replyTo, silent: item.silent })
  if (r.ok) return unplan(item.id)
  plan({ ...item, state: 'failed', error: r.error })
  useStore.getState().toast(t('Planned message not sent: {why}', { why: r.error }), 'error')
}

async function due(): Promise<void> {
  const { user, view, connection } = useStore.getState()
  if (!user || view !== 'app' || connection !== 'online') return
  for (const item of loadAgenda().filter((x) => x.botId === user.id && !x.state && x.at <= Date.now())) {
    if (item.kind === 'remind') {
      unplan(item.id)
      useStore.getState().remind(item)
    } else if (Date.now() - item.at > LATE) {
      plan({ ...item, state: 'late' })
      useStore.getState().toast(t('A planned message was not sent: CtrLbot was closed. It waits in the bell.'), 'error')
    } else await sendNow(item)
  }
}

let busy = false
async function tick(): Promise<void> {
  if (busy || !loadAgenda().some((x) => !x.state && x.at <= Date.now())) return
  busy = true
  try {
    // One tab at a time.
    if (navigator.locks) await navigator.locks.request('ctrlbot-agenda', { ifAvailable: true }, (lock) => (lock ? due() : undefined))
    else await due()
  } finally {
    busy = false
  }
}

export function startAgenda(): () => void {
  useStore.setState({ agenda: loadAgenda() })
  const onStorage = (e: StorageEvent): void => { if (e.key === AGENDA_KEY) useStore.setState({ agenda: loadAgenda() }) }
  const now = (): void => void tick()
  const timer = setInterval(now, 1000)
  window.addEventListener('storage', onStorage)
  return () => {
    clearInterval(timer)
    window.removeEventListener('storage', onStorage)
  }
}

export const agendaOn = (): boolean => {
  const { settings } = useStore.getState()
  return has(settings, 'later') || has(settings, 'remind')
}
