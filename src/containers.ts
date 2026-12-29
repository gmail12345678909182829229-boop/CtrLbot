import { t } from './i18n'
import type { ApiComponent, EmbedDraft } from './types'

/** Discord's "components V2": messages made of containers, in place of the old embeds. */

const V2 = 1 << 15
export const HIDDEN = 1 << 6
export const SILVER = 0xe4e4e7
/** Characters Discord accepts in one message, all its texts together. */
export const TEXT_LIMIT = 4000

export const text = (content: string): ApiComponent => ({ type: 10, content })
export const line = (): ApiComponent => ({ type: 14 })
export const row = (...components: ApiComponent[]): ApiComponent => ({ type: 1, components })
export const picture = (...urls: string[]): ApiComponent => ({ type: 12, items: urls.map((url) => ({ media: { url } })) })
export const box = (components: ApiComponent[], accent_color = SILVER): ApiComponent => ({ type: 17, accent_color, components })

export const PRIMARY = 1, SECONDARY = 2, SUCCESS = 3, DANGER = 4
export const button = (label: string, custom_id: string, style = SECONDARY, more: Partial<ApiComponent> = {}): ApiComponent => ({ type: 2, style, label: label.slice(0, 80), custom_id, ...more })
export const linkButton = (label: string, url: string): ApiComponent => ({ type: 2, style: 5, label: label.slice(0, 80), url })

export const message = (...components: ApiComponent[]) => ({ flags: V2, components })
export const hidden = (...components: ApiComponent[]) => ({ flags: V2 | HIDDEN, components })
/** For editing: older messages still hold an embed, which cannot stay next to containers. */
export const replacement = (...components: ApiComponent[]) => ({ content: null, embeds: [], flags: V2, components })

export const colorOf = (hex: string): number => parseInt(hex.replace('#', ''), 16) || 0
const isLink = (s: string): boolean => /^https?:\/\/\S+$/i.test(s.trim())

/** Every text of a message made of containers, for previews and notifications. */
export const textOf = (components: ApiComponent[] = []): string =>
  components.map((c) => (c.type === 10 ? (c.content ?? '').replace(/^(#{1,3}|-#) +/gm, '') : textOf(c.components))).filter(Boolean).join('\n')

/** The texts of a message made of containers, in the order they are read. */
export const textsOf = (components: ApiComponent[] = []): string[] => components.flatMap((c) => (c.type === 10 ? [c.content ?? ''] : textsOf(c.components)))

/** The same message with other texts. An emptied text goes away. */
export function withTexts(components: ApiComponent[], texts: string[]): ApiComponent[] {
  let at = 0
  const media = (m: { url: string }): { url: string } => ({ url: m.url })
  const change = (list: ApiComponent[]): ApiComponent[] =>
    list.map((c): ApiComponent => {
      if (c.type === 10) return { type: 10, content: texts[at++].trim() }
      const out = { ...c }
      if (c.components) out.components = change(c.components)
      if (c.media) out.media = media(c.media)
      if (c.items) out.items = c.items.map((x) => ({ ...x, media: media(x.media) }))
      if (c.accessory?.media) out.accessory = { ...c.accessory, media: media(c.accessory.media) }
      return out
    }).filter((c) => c.type !== 10 || c.content)
  return change(components)
}

export const sizeOfTexts = (components: ApiComponent[] = []): number => components.reduce((n, c) => n + (c.content?.length ?? 0) + sizeOfTexts(c.components), 0)

/** The components of a draft, or null when there is nothing to show in a container. */
export function draftComponents(d: EmbedDraft): ApiComponent[] | null {
  const link = isLink(d.url) ? d.url.trim() : ''
  const author = d.authorName.trim() && (isLink(d.authorUrl) ? `**[${d.authorName.trim()}](${d.authorUrl.trim()})**` : `**${d.authorName.trim()}**`)
  const title = d.title.trim() && '## ' + (link ? `[${d.title.trim()}](${link})` : d.title.trim())
  const head = [author, title, d.description.trim()].filter(Boolean).map(text)
  const fields = d.fields.filter((f) => f.name.trim() && f.value.trim()).map((f) => text(`**${f.name.trim()}**\n${f.value.trim()}`))
  const footer = [d.footerText.trim(), d.timestamp && `<t:${Math.floor(Date.now() / 1000)}:f>`].filter(Boolean).join(' · ')
  const thumb = isLink(d.thumbnail) ? d.thumbnail.trim() : ''
  const parts: ApiComponent[] = thumb && head.length ? [{ type: 9, components: head, accessory: { type: 11, media: { url: thumb } } }] : [...head]
  if (fields.length) parts.push(...(parts.length ? [line()] : []), ...fields)
  const pictures = [isLink(d.image) && d.image.trim(), !head.length && thumb].filter((x) => !!x) as string[]
  if (pictures.length) parts.push(picture(...pictures))
  if (d.buttonLabel.trim() && isLink(d.buttonUrl)) parts.push(row(linkButton(d.buttonLabel.trim(), d.buttonUrl.trim())))
  // A colour or a date alone show nothing.
  if (!parts.length && !d.footerText.trim()) return d.content.trim() ? [text(d.content.trim())] : null
  if (footer) parts.push(...(parts.length ? [line()] : []), text(`-# ${footer}`))
  return [...(d.content.trim() ? [text(d.content.trim())] : []), box(parts, colorOf(d.color))]
}

/** An emoji as buttons want it. Anything else is left out: Discord would refuse the whole message. */
export function emojiOf(raw: string): ApiComponent['emoji'] | undefined {
  const own = /^<?(a?):?(\w+):(\d{17,20})>?$/.exec(raw.trim())
  if (own) return { id: own[3], name: own[2], animated: !!own[1] }
  const plain = raw.trim()
  return plain.length <= 16 && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(plain) && !/[\p{L}\s]/u.test(plain) ? { name: plain } : undefined
}

export const failure = (what: string) => hidden(box([text(what)], 0xf23f5d))
export const success = (what: string) => hidden(box([text(what)], 0x2fbf71))
export const minutesText = (minutes: number): string =>
  minutes % 1440 === 0 ? t('{n} d', { n: minutes / 1440 }) : minutes % 60 === 0 ? t('{n} h', { n: minutes / 60 }) : t('{n} min', { n: minutes })
