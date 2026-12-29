import { useEffect, useState } from 'react'
import { t } from '../i18n'
import { bot, useStore } from '../store'
import type { InviteFacts } from '../types'
import Avatar from './Avatar'

const LINK = /(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]{2,40})/gi
export const inviteCodes = (text: string): string[] => [...new Set([...text.matchAll(LINK)].map((m) => m[1]))].slice(0, 3)

const known = new Map<string, Promise<InviteFacts | null>>()
const facts = (code: string): Promise<InviteFacts | null> => {
  let p = known.get(code)
  if (!p) {
    p = bot().inviteFacts(code)
    known.set(code, p)
  }
  return p
}

/** What an invite link leads to, as Discord shows it. */
export function InviteCard({ code, author }: { code: string; author: string }) {
  const [i, setI] = useState<InviteFacts | null | undefined>()
  useEffect(() => {
    let live = true
    facts(code).then((x) => live && setI(x), () => { known.delete(code); if (live) setI(null) })
    return () => { live = false }
  }, [code])
  const guild = useStore((s) => s.guilds.find((g) => g.id === i?.guildId))
  if (i === undefined) return <div className="invite-card"><span className="spinner" /></div>
  if (!i) return <div className="invite-card"><b>{t('This invite is no longer valid.')}</b></div>
  const inside = guild?.categories.flatMap((c) => c.channels).find((c) => c.id === i.channelId)
  const there = inside?.voiceMembers ?? []
  const open = (): void => {
    if (inside) void useStore.getState().openChannel(i.channelId)
    else window.open('https://discord.gg/' + encodeURIComponent(code), '_blank', 'noopener,noreferrer')
  }
  return (
    <div className="invite-card">
      <small className="ellipsis">{i.voice ? '🔊' : '#'} {i.guild} / {i.channel}</small>
      <div className="invite-main">
        <b>{i.voice
          ? there.length ? t('{name} invites you to join in voice with {n} people', { name: author, n: there.length }) : t('{name} invites you to join in voice', { name: author })
          : t('{name} invites you to join {server}', { name: author, server: i.guild })}</b>
        <span className="invite-faces">
          {there.slice(0, 3).map((p) => <Avatar key={p.id} of={p} size={34} />)}
          <Avatar of={{ name: i.guild, avatar: i.icon }} size={44} />
        </span>
      </div>
      {i.members > 0 && <small>{t('{online} online · {n} members', { online: i.online, n: i.members })}</small>}
      <button className="btn" onClick={open}>{t('Open')}</button>
      {!guild && <small>{t('The bot is not on this server: the link opens in Discord.')}</small>}
    </div>
  )
}
