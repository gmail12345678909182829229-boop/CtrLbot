import type { Bot } from './discord/bot'
import type { ApiComponent } from './types'

/** Another device where the app is open answered first. */
export class Taken extends Error {}

/** Where the answers of commands go: to Discord, or to the screen when typed in CtrLbot. */
export interface Answer {
  think(): Promise<void>
  say(data: { flags: number; components: ApiComponent[] }): Promise<void>
  update(data: { components?: ApiComponent[] }): Promise<void>
  form(id: string, title: string, components: object[]): Promise<void>
}

/** The answer to a command, a button or a form. Discord wants the first one within three seconds. */
export class Reply implements Answer {
  answered = false
  private waiting = false

  constructor(
    private bot: Bot,
    private d: { id: string; token: string }
  ) {}

  private async first(type: number, data?: object): Promise<void> {
    try {
      await this.bot.call('POST', `/interactions/${this.d.id}/${encodeURIComponent(this.d.token)}/callback`, { type, data })
      this.answered = true
    } catch (e) {
      // 10062: too late or unknown. 40060: already answered.
      if ([10062, 40060].includes((e as { code?: number }).code ?? 0)) throw new Taken()
      throw e
    }
  }

  private get hook(): string {
    return `/webhooks/${this.bot.applicationId()}/${encodeURIComponent(this.d.token)}`
  }

  /** Shows that the bot is working. The next `say` takes its place. */
  async think(): Promise<void> {
    await this.first(5, { flags: 64 })
    this.waiting = true
  }

  say = (data: { flags: number; components: unknown[] }): Promise<void> => {
    if (!this.answered) return this.first(4, { allowed_mentions: { parse: [] }, ...data })
    if (!this.waiting) return this.bot.call('POST', this.hook, { allowed_mentions: { parse: [] }, ...data })
    this.waiting = false
    return this.bot.call('PATCH', this.hook + '/messages/@original', { allowed_mentions: { parse: [] }, flags: 1 << 15, components: data.components })
  }

  /** Changes the message that holds the button. */
  update = (data: object): Promise<void> => this.first(7, { allowed_mentions: { parse: [] }, ...data })

  form = (custom_id: string, title: string, components: object[]): Promise<void> => this.first(9, { custom_id, title: title.slice(0, 45), components })
}

/** What was typed or picked in a form, by custom ID. */
export function formValues(d: any): Record<string, string> {
  const out: Record<string, string> = {}
  for (const c of d.data.components ?? [])
    for (const f of c.component ? [c.component] : (c.components ?? [])) out[f.custom_id] = f.value ?? f.values?.[0] ?? ''
  return out
}
