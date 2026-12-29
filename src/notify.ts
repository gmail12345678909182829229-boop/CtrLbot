import { hearPC, PC_APP, tellPC } from './desktop'

/** System notifications, sound and the number on the app icon. */

/** The Windows app sends them itself: there is nothing to ask. */
export const notifyPermission = (): NotificationPermission => (PC_APP ? 'granted' : 'Notification' in window ? Notification.permission : 'denied')
export const canNotify = (): boolean => notifyPermission() === 'granted'

export function registerWorker(open: (channelId: string) => void): void {
  hearPC((told) => told.open && told.open !== 'ctrlbot' && open(told.open))
  if (!('serviceWorker' in navigator)) return
  // The Windows app has its own notifications. Its first version left a worker behind.
  if (PC_APP) return void navigator.serviceWorker.getRegistrations().then((all) => all.forEach((r) => void r.unregister())).catch(() => {})
  navigator.serviceWorker.register('./sw.js').catch(() => {})
  navigator.serviceWorker.addEventListener('message', (e) => e.data?.open && open(e.data.open))
}

export async function systemNotification(title: string, body: string, icon: string, channelId: string, open: () => void): Promise<void> {
  if (!canNotify()) return
  if (PC_APP) return tellPC({ do: 'notify', id: channelId, title, body, icon })
  // Phones only accept notifications sent by a service worker.
  const worker = await navigator.serviceWorker?.getRegistration().catch(() => undefined)
  if (worker?.active) return worker.showNotification(title, { body, icon, badge: './icon-192.png', tag: channelId, renotify: true, data: channelId } as NotificationOptions).catch(() => {})
  try {
    new Notification(title, { body, icon, tag: channelId }).onclick = () => { window.focus(); open() }
  } catch {
    // Android without a service worker.
  }
}

/** Takes away what the system still shows for a conversation once it is read. */
export async function clearSystem(channelId: string): Promise<void> {
  if (!canNotify()) return
  if (PC_APP) return tellPC({ do: 'clear', id: channelId })
  const worker = await navigator.serviceWorker?.getRegistration().catch(() => undefined)
  for (const n of (await worker?.getNotifications?.({ tag: channelId }).catch(() => [])) ?? []) n.close()
}

let audio: AudioContext | undefined

// Browsers keep a page silent until it is touched once.
window.addEventListener('pointerdown', () => {
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
})

type Tone = { label: string; wave: OscillatorType; notes: [freq: number, delay: number][]; length: number }

/** Every sound is computed here: there is no file to load. */
export const TONES: Record<string, Tone> = {
  chime: { label: 'Chime', wave: 'sine', notes: [[784, 0], [1175, 0.09]], length: 0.32 },
  pop: { label: 'Pop', wave: 'sine', notes: [[520, 0], [780, 0.045]], length: 0.12 },
  bell: { label: 'Bell', wave: 'triangle', notes: [[1319, 0], [1976, 0.02], [2637, 0.04]], length: 0.75 },
  soft: { label: 'Soft', wave: 'sine', notes: [[440, 0], [554, 0.12], [659, 0.24]], length: 0.4 },
  retro: { label: 'Retro', wave: 'square', notes: [[660, 0], [880, 0.08], [1320, 0.16]], length: 0.1 }
}

export function ping(name = 'chime', volume = 100): void {
  if (audio?.state !== 'running' || volume <= 0) return
  const { wave, notes, length } = TONES[name] ?? TONES.chime
  const peak = (0.16 * volume) / 100 * (wave === 'square' ? 0.4 : 1)
  for (const [freq, delay] of notes) {
    const at = audio.currentTime + delay
    const tone = audio.createOscillator()
    const gain = audio.createGain()
    tone.type = wave
    tone.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(peak, at + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    tone.connect(gain).connect(audio.destination)
    tone.start(at)
    tone.stop(at + length + 0.02)
  }
}

export function iconBadge(n: number): void {
  if (PC_APP) return tellPC({ do: 'badge', n })
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  void (n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {})
}
