import type { ReactNode } from 'react'

const heart = 'M0 0-117-117A75 75 0 0 1-11-223L0-212 11-223A75 75 0 0 1 117-117Z'
const mini = (x: number, y: number, scale: number, fill = '#c81e4a') => <path d={heart} transform={`translate(${x} ${y}) scale(${scale})`} fill={fill} stroke="none" />
const dots = <g fill="#3a0d1e" stroke="none"><circle cx="-46" cy="-148" r="11" /><circle cx="46" cy="-148" r="11" /></g>
const shut = <path d="M-64-146q18 16 36 0M28-146q18 16 36 0" />
const happy = <path d="M-64-140q18-22 36 0M28-140q18-22 36 0" />
const cheeks = <g fill="#c81e4a" opacity=".45" stroke="none"><ellipse cx="-74" cy="-116" rx="17" ry="10" /><ellipse cx="74" cy="-116" rx="17" ry="10" /></g>

const stickers: Record<string, { label: string; fill: string; face: ReactNode }> = {
  yeu: { label: 'Yêu quá', fill: '#ff9aad', face: <>{mini(-46, -126, 0.19)}{mini(46, -126, 0.19)}<path d="M-34-102q34 38 68 0" /></> },
  cuoi: { label: 'Cười vui', fill: '#ffb84d', face: <>{happy}<path d="M-38-112h76q-6 46-38 46t-38-46Z" fill="#fff" /></> },
  hon: { label: 'Hôn một cái', fill: '#ff9aad', face: <>{cheeks}<circle cx="-46" cy="-148" r="11" fill="#3a0d1e" stroke="none" /><path d="M28-146q18 16 36 0" /><path d="M-8-116q20 4 4 16 18 8-4 18" />{mini(98, -205, 0.2)}</> },
  ngai: { label: 'Ngại ghê', fill: '#ffc2cd', face: <>{cheeks}{shut}<path d="M-16-104q16 14 32 0" /></> },
  wow: { label: 'Ngạc nhiên', fill: '#e2c6f5', face: <>{dots}<path d="M-64-180q18-12 36 0M28-180q18-12 36 0" /><ellipse cy="-94" rx="17" ry="23" fill="#c81e4a" /></> },
  khoc: { label: 'Khóc nhè', fill: '#a9c6f7', face: <><g fill="#fff" stroke="none"><path d="M-58-136h22v52a11 11 0 0 1-22 0ZM36-136h22v52a11 11 0 0 1-22 0Z" /></g>{shut}<path d="M-22-82q22-30 44 0" /></> },
  buon: { label: 'Buồn thiu', fill: '#c9d8f7', face: <>{dots}<path d="M-70-176l34-14M70-176l-34-14M-24-88q24-24 48 0" /></> },
  gian: { label: 'Giận rồi', fill: '#f2647f', face: <>{dots}<path d="M-72-186l44 18M72-186l-44 18M-26-88q26-24 52 0" /></> },
  ngu: { label: 'Ngủ ngon', fill: '#cfe6df', face: <>{shut}<circle cy="-98" r="9" /><path d="M84-240h26l-26 30h26M54-222h16l-16 18h16" stroke="#7d4a58" /></> },
  tanvo: { label: 'Tan nát cõi lòng', fill: '#ff9aad', face: <>{dots}<path d="M-22-86q22-22 44 0" /><path d="M0-214l-16 26 26 14-14 22" stroke="#fff" strokeWidth="12" /></> },
}

export const stickerNames = Object.keys(stickers)

export function Sticker({ name }: { name: string }) {
  const s = stickers[name]
  if (!s) return <p>Nhãn dán</p>
  return (
    <svg className="sticker" viewBox="-150 -255 300 265" role="img" aria-label={`Nhãn dán: ${s.label}`} fill="none" stroke="#3a0d1e" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round">
      <path d={heart} fill={s.fill} stroke="none" />
      {s.face}
    </svg>
  )
}
