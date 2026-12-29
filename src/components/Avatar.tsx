import { useState } from 'react'
import { placeholder } from '../theme'

function Letters({ name }: { name: string }) {
  const { background, letters } = placeholder(name)
  return <span className="avatar-fallback" style={{ background }}>{letters}</span>
}

/** Picture of a person, a bot or a server, or its letters when there is none or it does not load. */
export default function Avatar({ of, size, status }: { of: { name: string; avatar?: string | null }; size: number; status?: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  const picture = of.avatar && of.avatar !== broken ? of.avatar : null
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {picture ? <img src={picture} alt="" loading="lazy" draggable={false} onError={() => setBroken(picture)} /> : <Letters name={of.name} />}
      {status && <i className={`status-dot ${status}`} />}
    </span>
  )
}
