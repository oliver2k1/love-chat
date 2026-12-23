import type { ReactNode } from 'react'

export function Heart({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <svg className="heart" aria-hidden="true" viewBox="-150 -255 300 265">
      <path d="M0 0-117-117A75 75 0 0 1-11-223L106-106Z" fill="#ffd3da" />
      <path d="M0 0 117-117A75 75 0 0 0 11-223L-106-106Z" fill="#fff" />
      <path d="M0 0 106-106 0-212-106-106Z" fill="#ff9aad" />
      {left}
      {right}
    </svg>
  )
}

export function PlainHeart({ label }: { label?: string }) {
  return (
    <svg className="plain-heart" viewBox="-150 -255 300 265" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d="M0 0-117-117A75 75 0 0 1-11-223L0-212 11-223A75 75 0 0 1 117-117Z" fill="currentColor" />
    </svg>
  )
}

const phone =
  'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z'
const icons = {
  phone: <path d={phone} fill="currentColor" stroke="none" />,
  hangup: <path d={phone} fill="currentColor" stroke="none" transform="rotate(135 12 12)" />,
  back: <path d="m15 5-7 7 7 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  send: <path d="M12 20V5M5 12l7-7 7 7" />,
  more: <path d="M12 5v.01M12 12v.01M12 19v.01" strokeWidth="4" />,
  image: <><rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="m4 18 5-4 3 2 4-4 5 5" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></>,
  micOff: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M4 4l16 16" /></>,
}

export function Icon({ name, size = 24 }: { name: keyof typeof icons; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      {icons[name]}
    </svg>
  )
}

export const initial = (name: string) => (name.trim().split(/\s+/).pop() ?? '').charAt(0).toUpperCase()

const tints = ['#ffb3c1', '#ffd6a5', '#e2c6f5', '#ffc9b5', '#c9d8f7', '#f9e0a0', '#cfe6df']
export function Avatar({ id, name }: { id: string; name: string }) {
  return <span className="avatar" aria-hidden="true" style={{ background: tints[parseInt(id.slice(0, 4), 16) % tints.length] }}>{initial(name)}</span>
}
