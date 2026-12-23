import type { ReactNode } from 'react'
import { usePhoto } from './media'
import type { Person } from './supabase'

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

const icons = {
  back: <path d="m15 5-7 7 7 7" />,
  next: <path d="m9 5 7 7-7 7" />,
  feed: <path d="M4 5h16v14H4zM8 9h8M8 13h8" />,
  chat: <path d="M4 5h16v11H11l-5 4v-4H4z" />,
  friends: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3.5 2.6 3.5 5.5" /></>,
  bell: <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  camera: <><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13" r="3.5" /></>,
  send: <path d="M12 20V5M5 12l7-7 7 7" />,
  more: <path d="M12 5v.01M12 12v.01M12 19v.01" strokeWidth="4" />,
  clip: <path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.4 3.4 0 0 1 4.8 4.8l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4L14.500 7.300" />,
  sticker: <><path d="M20 13V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h6l7-7h-4a3 3 0 0 0-3 3v4" /><path d="M9 9v.01M15 9v.01" /></>,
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
export function Avatar({ id, name, avatar }: Person) {
  const url = usePhoto('profile', avatar)
  return <span className="avatar" aria-hidden="true" style={{ background: tints[parseInt(id.slice(0, 4), 16) % tints.length] }}>{url ? <img src={url} alt="" width="92" height="92" /> : initial(name)}</span>
}
