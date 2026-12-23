import { useState } from 'react'
import { db, type Friend, type Person } from './supabase'
import { Avatar } from './ui'

type Actions = { onChanged: () => Promise<void>; onError: (e: unknown) => void }

/** Nút kết bạn, đổi theo quan hệ hiện tại với người kia. */
export function FriendButtons({ peer, friends, onChanged, onError }: { peer: Person; friends?: Friend[] } & Actions) {
  const [busy, setBusy] = useState(false)
  if (!friends) return null
  const link = friends.find((f) => f.id === peer.id)
  const table = db.from('friendships')

  async function run(action: PromiseLike<{ error: unknown }>) {
    setBusy(true)
    const { error } = await action
    if (error) onError(error)
    await onChanged()
    setBusy(false)
  }
  const remove = () => run(table.delete().eq('id', link!.friendship))
  const button = (label: string, className: string, onClick: () => void) =>
    <button className={className} disabled={busy} aria-label={`${label}: ${peer.name}`} onClick={onClick}>{label}</button>

  switch (link?.state) {
    case 'friend': return button('Hủy kết bạn', 'secondary', () => { if (confirm(`Hủy kết bạn với ${peer.name}?`)) remove() })
    case 'outgoing': return button('Hủy lời mời', 'secondary', remove)
    case 'incoming': return (
      <>
        {button('Đồng ý', 'primary', () => run(table.update({ accepted: true }).eq('id', link.friendship)))}
        {button('Từ chối', 'secondary', remove)}
      </>
    )
    default: return button('Kết bạn', 'secondary', () => run(table.insert({ addressee: peer.id })))
  }
}

const groups = { incoming: 'Lời mời kết bạn', outgoing: 'Lời mời đã gửi', friend: 'Bạn bè' }

export function FriendList({ friends, onChat, ...actions }: { friends?: Friend[]; onChat: (p: Person) => void } & Actions) {
  if (friends?.length === 0) return <p>Bạn chưa có bạn bè nào. Tìm một người theo tên ở ô phía trên rồi bấm Kết bạn.</p>
  return Object.entries(groups).map(([state, title]) => {
    const people = friends?.filter((f) => f.state === state) ?? []
    return people.length > 0 && (
      <section key={state} aria-label={title}>
        <h2>{title} ({people.length})</h2>
        {people.map((f) => (
          <div key={f.id} className="person">
            <a className="row" href={`#u/${f.id}`}><Avatar {...f} /><span><b>{f.name}</b></span></a>
            {f.state === 'friend'
              ? <button className="secondary" aria-label={`Nhắn tin: ${f.name}`} onClick={() => onChat(f)}>Nhắn tin</button>
              : <FriendButtons peer={f} friends={friends} {...actions} />}
          </div>
        ))}
      </section>
    )
  })
}
