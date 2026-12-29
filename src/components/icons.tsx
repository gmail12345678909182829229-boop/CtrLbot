import type { ReactNode } from 'react'

const svg = (children: ReactNode) =>
  function Icon({ size = 20 }: { size?: number }) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    )
  }

export const Hash = svg(<path d="M10 4 8 20M16 4l-2 16M4.5 9h16M3.5 15h16" />)
export const Speaker = svg(<><path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" /><path d="M15 9a4 4 0 0 1 0 6M17.8 6.2a8 8 0 0 1 0 11.6" /></>)
export const Megaphone = svg(<><path d="M4 10v4h3l9 5V5l-9 5H4Z" /><path d="M19.5 10v4" /></>)
export const Forum = svg(<><path d="M4 5h12v9H9l-3.5 3V14H4V5Z" /><path d="M19 9h1v9h-1.5v2.5L15.5 18H12" /></>)
export const Thread = svg(<path d="M6 4v7a4 4 0 0 0 4 4h9M15 11l4 4-4 4" />)
export const Gear = svg(<><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></>)
export const Chat = svg(<path d="M4 5h16v11H10l-4 4v-4H4V5Z" />)
export const Search = svg(<><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5" /></>)
export const Pin = svg(<path d="M9 4h6l-.8 6 3.3 3.5H6.5L9.8 10 9 4ZM12 13.5V21" />)
export const People = svg(<><circle cx="9" cy="8" r="3.2" /><path d="M3 19c.5-3.5 2.8-5.2 6-5.2s5.500 1.700 6 5.200M16 5.200a3 3 0 0 1 0 5.600M17.500 14.200c2 .6 3.200 2.200 3.500 4.800" /></>)
export const Menu = svg(<path d="M4 7h16M4 12h16M4 17h16" />)
export const Close = svg(<path d="m6 6 12 12M18 6 6 18" />)
export const Plus = svg(<path d="M12 5v14M5 12h14" />)
export const Smile = svg(<><circle cx="12" cy="12" r="8.500" /><path d="M8.500 14c.8 1.300 2 2 3.500 2s2.700-.7 3.500-2M9 9.500v.4M15 9.500v.4" /></>)
export const Reply = svg(<path d="M9 6 4 11l5 5M4 11h9a7 7 0 0 1 7 7" />)
export const Pencil = svg(<path d="M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4" />)
export const Copy = svg(<><path d="M9 9h11v11H9z" /><path d="M5 15H4V4h11v1" /></>)
export const Trash = svg(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" />)
export const Send = svg(<path d="M4 12 20 4l-5 16-3.500-6.500L4 12Z" />)
export const Card = svg(<><path d="M4 5h16v14H4z" /><path d="M8 9.500h8M8 14h5" /></>)
export const Folder = svg(<path d="M3.500 6.500a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2v8.500a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-11Z" />)
export const File = svg(<path d="M7 3h7l5 5v13H7V3ZM14 3v5h5" />)
export const Chevron = svg(<path d="m7 10 5 5 5-5" />)
export const Down = svg(<path d="M12 5v14M6 13l6 6 6-6" />)
export const Swap = svg(<path d="M4 9h15l-4-4M20 15H5l4 4" />)
export const Exit = svg(<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9" />)
export const Check = svg(<path d="m5 12.500 4.500 4.500L19 7.500" />)
export const External = svg(<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />)

/** The C of the Ctrl. logo, traced from the brand image. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="303 326 320 320" aria-hidden>
      <defs>
        <linearGradient id="mark-silver" x1="0" y1="0" x2=".6" y2="1">
          <stop stopColor="#fff" />
          <stop offset=".7" stopColor="#b9b9c0" />
          <stop offset="1" stopColor="var(--accent-hover)" />
        </linearGradient>
      </defs>
      <path d="M425 373H566L523 418H441L370 485.500 441 553H523L566 599H425L313 485.500Z" fill="url(#mark-silver)" />
      <path d="M522 451H613L556 518H465Z" fill="var(--accent-hover)" />
    </svg>
  )
}
export const Bolt = svg(<path d="M13 3 5 13.500h6L10.500 21 19 10.500h-6L13 3Z" />)
export const Lock = svg(<><path d="M6 11h12v9H6z" /><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" /></>)
export const Poll = svg(<path d="M5 20V10M12 20V4M19 20v-7" />)
export const Bell = svg(<><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7Z" /><path d="M10 20.500h4" /></>)
export const BellOff = svg(<><path d="M8.500 5.200A6 6 0 0 1 18 10c0 2.500.5 4 1 5M6.300 8.500C6 13.500 4 15.500 4 17h12M10 20.500h4M4 4l16 16" /></>)
export const Eye = svg(<><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z" /><circle cx="12" cy="12" r="2.800" /></>)
export const Clock = svg(<><circle cx="12" cy="12" r="8.500" /><path d="M12 7v5l3.500 2" /></>)
export const Phone = svg(<><rect x="7" y="3" width="10" height="18" rx="2" /><path d="M11 18h2" /></>)
export const Computer = svg(<><path d="M3 5h18v11H3zM9 20h6M12 16v4" /></>)
export const Globe = svg(<><circle cx="12" cy="12" r="8.500" /><path d="M3.500 12h17M12 3.500c3 3 3 14 0 17M12 3.500c-3 3-3 14 0 17" /></>)
export const Mic = svg(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21" /></>)
export const MicOff = svg(<><path d="M9 9v2a3 3 0 0 0 4.500 2.600M15 11V6a3 3 0 0 0-5.700-1.300M5.500 11a6.500 6.500 0 0 0 10 5.500M18.500 11a6.400 6.400 0 0 1-.7 2.900M12 17.500V21M4 4l16 16" /></>)
export const Headphones = svg(<path d="M4 15v-3a8 8 0 0 1 16 0v3M4 14h3v6H4zM17 14h3v6h-3z" />)
export const HeadphonesOff = svg(<path d="M4 15v-3a8 8 0 0 1 2-5.300M9 4.600A8 8 0 0 1 20 12v4M4 14h3v6H4zM17 17v3h3M4 4l16 16" />)
export const Play = svg(<path d="M8 5.500v13l10.500-6.500z" fill="currentColor" />)
export const Pause = svg(<path d="M8.500 6v12M15.500 6v12" strokeWidth="3.500" />)
export const Call = svg(<path d="M6.500 3.500 9.500 4l1.500 4-2 1.700a12 12 0 0 0 5.300 5.300l1.700-2 4 1.500.5 3c0 1.700-1.300 3-3 3C10.500 20 4 13.500 3.500 6.500c0-1.700 1.300-3 3-3Z" />)
export const Picture = svg(<path d="M4 5h16v14H4zM4 16l4.500-4.500 4 4 2.500-2.500 5 5M15.500 9.500h.01" />)
export const Screen = svg(<path d="M3.500 5h17v11h-17zM9 20h6M12 16v4" />)
export const Camera = svg(<path d="M3.500 7h11v10h-11zM14.500 11l6-3.500v9l-6-3.500" />)
export const HangUp = svg(<path d="M3.500 14.500c0-6 17-6 17 0v1.500l-5 .500-.500-3.500c-2-.7-4-.7-6 0L8.500 16.500l-5-.5v-1.500Z" />)
