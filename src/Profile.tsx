import { useEffect, useRef, useState } from 'react'
import { db, type Person } from './supabase'
import { Avatar } from './ui'

export type Profile = Person & { bio: string; gender: string; birth_year: number | null; city: string; job: string; hobbies: string }

export const genders: Record<string, string> = { nam: 'Nam', nu: 'Nữ', khac: 'Khác' }

/** Trả về null nếu không được xem, ví dụ khi một bên đã chặn bên kia. */
export async function loadProfile(peer: string) {
  const { data, error } = await db.rpc('get_profile', { peer }).maybeSingle()
  if (error) throw error
  return data as Profile | null
}

export function ProfileCard({ p }: { p: Profile }) {
  const facts = [
    ['Giới tính', genders[p.gender]],
    ['Năm sinh', p.birth_year],
    ['Nơi ở', p.city],
    ['Công việc', p.job],
    ['Sở thích', p.hobbies],
  ].filter(([, value]) => value)
  return (
    <div className="profile">
      <Avatar {...p} />
      <h2>{p.name}</h2>
      {p.bio && <p>{p.bio}</p>}
      {facts.length > 0 && <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      {!p.bio && !facts.length && <p className="small">Chưa có thông tin nào.</p>}
    </div>
  )
}

export function ProfileDialog({ peer, onClose, onError }: { peer: Person; onClose: () => void; onError: (e: unknown) => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [p, setP] = useState<Profile | null>()
  useEffect(() => {
    box.current?.showModal()
    loadProfile(peer.id).then(setP).catch((e) => { onError(e); onClose() })
  }, [])
  return (
    <dialog ref={box} onClose={onClose} aria-label={`Trang cá nhân của ${peer.name}`}>
      <div className="stack">
        {p ? <ProfileCard p={p} /> : <p role="status">{p === null ? 'Không xem được trang cá nhân này.' : 'Đang tải'}</p>}
        <button className="secondary" onClick={() => box.current?.close()}>Đóng</button>
      </div>
    </dialog>
  )
}
