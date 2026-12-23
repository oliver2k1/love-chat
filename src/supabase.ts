import { createClient } from '@supabase/supabase-js'

export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)

export type Person = { id: string; name: string; avatar: string }
/** friendship là mã dòng trong bảng friendships. */
export type Friend = Person & { friendship: number; state: 'friend' | 'incoming' | 'outgoing' }
export type Kind = 'text' | 'heart' | 'image' | 'sticker' | 'file'
export type Message = { id: number; sender: string; recipient: string; kind: Kind; body: string; created_at: string }
/** Tên gốc của file, là phần cuối trong nội dung tin. */
export const fileName = (body: string) => body.split('/').at(-1)!
export type Chat = Person & { blocked: boolean; unread: number; last_id: number; kind: Kind; body: string; mine: boolean; created_at: string }
/** post có giá trị khi thông báo nói về một bài đăng. */
export type Notice = {
  id: number; kind: 'friend_request' | 'friend_accept' | 'like' | 'comment' | 'reply'; post: number | null; excerpt: string
  created_at: string; unread: boolean; actor: string; name: string; avatar: string
}

const known: [string, string][] = [
  ['too_young', 'Love Chat chỉ dành cho người từ 18 tuổi.'],
  ['too_fast', 'Bạn gửi hơi nhanh. Chờ một phút rồi thử lại nhé.'],
  ['too_many_strangers', 'Hôm nay bạn đã nhắn cho 20 người mới. Mai nhắn tiếp nhé.'],
  ['too_many_posts', 'Hôm nay bạn đã đăng 30 bài. Mai đăng tiếp nhé.'],
  ['too_many_requests', 'Hôm nay bạn đã gửi 30 lời mời kết bạn. Mai gửi tiếp nhé.'],
  ['comment_gone', 'Bình luận bạn đang trả lời không còn nữa.'],
  ['friendships_pair', 'Hai bạn đã có lời mời kết bạn rồi.'],
  ['InvalidStateError', 'Không đọc được ảnh này. Bạn thử ảnh JPG hoặc PNG nhé.'],
  ['row-level security', 'Không thực hiện được. Có thể một bên đã chặn, hoặc bạn đã có đủ 300 ảnh.'],
  ['Invalid login credentials', 'Email hoặc mật khẩu chưa đúng.'],
  ['already registered', 'Email này đã có tài khoản. Bạn chọn Đăng nhập nhé.'],
  ['Email not confirmed', 'Bạn mở email và bấm đường dẫn xác nhận trước nhé.'],
  ['rate limit', 'Bạn thử lại sau ít phút nhé.'],
  ['Password should be', 'Mật khẩu này chưa đủ mạnh. Bạn chọn mật khẩu dài hơn nhé.'],
  ['different from the old', 'Mật khẩu mới phải khác mật khẩu cũ.'],
]

export function explain(error: unknown) {
  const e = error as { name?: string; message?: string }
  const text = `${e?.name} ${e?.message}`
  return known.find(([key]) => text.includes(key))?.[1] ?? 'Có lỗi xảy ra. Bạn kiểm tra mạng rồi thử lại nhé.'
}

export function when(iso: string) {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? time : `${d.getDate()}/${d.getMonth() + 1}`
}
