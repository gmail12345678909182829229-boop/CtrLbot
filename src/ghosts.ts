import type { MessageData } from './types'

/**
 * Deleted messages and earlier versions of edited ones, for whoever turns those extensions on.
 * They live in memory only: closing or reloading the page forgets them all.
 */
const KEPT = 60
const seen = new Map<string, MessageData[]>()
const deleted = new Map<string, MessageData[]>()
const versions = new Map<string, string[]>()

const older = (a: MessageData, b: MessageData): number => (BigInt(a.id) < BigInt(b.id) ? -1 : 1)

/** Notes a message of a channel that may not be open. */
export function witness(m: MessageData): void {
  const list = seen.get(m.channelId) ?? []
  list.push(m)
  seen.set(m.channelId, list.slice(-KEPT))
}

/** Keeps what was deleted, and gives it back marked as such. */
export function bury(channelId: string, ids: string[], shown: MessageData[]): MessageData[] {
  const known = [...(seen.get(channelId) ?? []), ...shown]
  const found = ids.flatMap((id) => known.find((m) => m.id === id && !m.gone) ?? []).map((m) => ({ ...m, gone: true }))
  deleted.set(channelId, [...(deleted.get(channelId) ?? []), ...found].sort(older).slice(-KEPT * 3))
  return found
}

/** Puts the deleted messages back at their place in a page of history. */
export function haunt(channelId: string, page: MessageData[], start: boolean): MessageData[] {
  const here = new Set(page.map((m) => m.id))
  const lost = (deleted.get(channelId) ?? []).filter((m) => !here.has(m.id) && (start || (page[0] && older(page[0], m) < 0)))
  return lost.length ? [...page, ...lost].sort(older) : page
}

/** Those of every channel, latest first. */
export const allDeleted = (): MessageData[] => [...deleted.values()].flat().sort((a, b) => older(b, a))

export function forget(channelId: string, id: string): void {
  deleted.set(channelId, (deleted.get(channelId) ?? []).filter((m) => m.id !== id))
}

export function noteEdit(before: MessageData | undefined, now: MessageData): void {
  const old = before ?? seen.get(now.channelId)?.find((m) => m.id === now.id)
  if (!old?.content || old.content === now.content) return
  versions.set(now.id, [...(versions.get(now.id) ?? []), old.content].slice(-10))
  const list = seen.get(now.channelId)
  const at = list?.findIndex((m) => m.id === now.id) ?? -1
  if (list && at >= 0) list[at] = now
}

export const earlier = (id: string): string[] => versions.get(id) ?? []

export function exorcise(): void {
  seen.clear()
  deleted.clear()
  versions.clear()
}
