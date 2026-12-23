import { when, type Chat, type Notice } from './supabase'
import { Avatar } from './ui'

const said: Record<Notice['kind'], string> = {
  friend_request: 'gửi lời mời kết bạn cho bạn',
  friend_accept: 'đã đồng ý kết bạn',
  like: 'thả tim bài của bạn',
  comment: 'bình luận bài của bạn',
  reply: 'trả lời bình luận của bạn',
}
const link = (n: Notice) => (n.post ? `#p/${n.post}` : n.kind === 'friend_request' ? '#ban-be' : `#u/${n.actor}`)

export function Notices({ notices, chats }: { notices?: Notice[]; chats?: Chat[] }) {
  const waiting = chats?.filter((c) => c.unread > 0) ?? []
  if (!notices || !chats) return null
  return (
    <>
      <h2>Thông báo</h2>
      {waiting.map((c) => (
        <a key={c.id} className="row notice" data-unread href={`#${c.id}`}>
          <Avatar id={c.id} name={c.name} avatar={c.avatar} />
          <span><span><b>{c.name}</b> gửi bạn {c.unread} tin nhắn mới</span><time>{when(c.created_at)}</time></span>
        </a>
      ))}
      {notices.map((n) => (
        <a key={n.id} className="row notice" data-unread={n.unread || undefined} href={link(n)}>
          <Avatar id={n.actor} name={n.name} avatar={n.avatar} />
          <span><span><b>{n.name}</b> {said[n.kind]}</span>{n.excerpt && <small>{n.excerpt}</small>}<time>{when(n.created_at)}</time></span>
        </a>
      ))}
      {!waiting.length && !notices.length && <p>Chưa có thông báo nào. Khi có người kết bạn, thả tim, bình luận hoặc nhắn tin, bạn sẽ thấy ở đây.</p>}
    </>
  )
}
