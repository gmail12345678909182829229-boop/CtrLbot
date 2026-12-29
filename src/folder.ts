import { zipSync, type Zippable } from 'fflate'
import { t } from './i18n'

/** Left out: too big to send, and everyone can get them back on their own. */
const SKIPPED = ['node_modules', '.git']
const MOST = 300 * 1048576

export interface Found {
  /** With the name of the folder first: folder/sub/file.txt */
  path: string
  file: File
}

const wanted = (path: string): boolean => !path.split('/').some((p) => SKIPPED.includes(p))

/** Discord takes no folders: each becomes a .zip with the same name. */
export async function zipFolders(found: Found[]): Promise<{ files: File[]; skipped: string[] }> {
  const kept = found.filter((x) => wanted(x.path))
  if (kept.reduce((n, x) => n + x.file.size, 0) > MOST) throw new Error(t('This folder is too large to send.'))
  const folders = new Map<string, Zippable>()
  for (const { path, file } of kept) {
    const name = path.split('/')[0]
    const inside = folders.get(name) ?? {}
    inside[path] = new Uint8Array(await file.arrayBuffer())
    folders.set(name, inside)
  }
  return {
    files: [...folders].map(([name, inside]) => new File([zipSync(inside, { level: 6 }) as BlobPart], name + '.zip', { type: 'application/zip' })),
    skipped: SKIPPED.filter((s) => found.some((x) => x.path.split('/').includes(s)))
  }
}

async function walk(entry: FileSystemEntry, into: Found[]): Promise<void> {
  const path = entry.fullPath.replace(/^\//, '')
  if (!wanted(path)) {
    // Kept as a mention, so that the person is told.
    into.push({ path: path + '/', file: new File([], 'x') })
    return
  }
  if (entry.isFile) return void into.push({ path, file: await new Promise<File>((ok, no) => (entry as FileSystemFileEntry).file(ok, no)) })
  const reader = (entry as FileSystemDirectoryEntry).createReader()
  for (;;) {
    // Given a hundred at a time.
    const part = await new Promise<FileSystemEntry[]>((ok, no) => reader.readEntries(ok, no))
    if (!part.length) return
    for (const e of part) await walk(e, into)
  }
}

export interface Dropped {
  files: File[]
  folders: Promise<Found[]> | null
}

/** What was dropped on the page: plain files, and what the folders hold. Must be called at once, before the drop is over. */
export function dropped(data: DataTransfer): Dropped {
  const entries = [...data.items].map((i) => ({ file: i.getAsFile(), entry: i.webkitGetAsEntry?.() ?? null }))
  const dirs = entries.filter((x) => x.entry?.isDirectory).map((x) => x.entry!)
  return {
    files: entries.filter((x) => x.file && !x.entry?.isDirectory).map((x) => x.file!),
    folders: dirs.length ? (async () => { const into: Found[] = []; for (const d of dirs) await walk(d, into); return into })() : null
  }
}
