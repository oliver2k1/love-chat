import { createClient } from '@supabase/supabase-js'

export const db = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)

export type Person = { id: string; name: string }
export type Kind = 'text' | 'heart' | 'image' | 'call'
export type Message = { id: number; sender: string; recipient: string; kind: Kind; body: string; created_at: string }
export type Chat = Person & { blocked: boolean; unread: number; last_id: number; kind: Kind; body: string; mine: boolean; created_at: string }

const known: [string, string][] = [
  ['too_young', 'Love Chat chỉ dành cho người từ 18 tuổi.'],
  ['too_fast', 'Bạn gửi hơi nhanh. Chờ một phút rồi thử lại nhé.'],
  ['too_many_strangers', 'Hôm nay bạn đã nhắn cho 20 người mới. Mai nhắn tiếp nhé.'],
  ['call_needs_reply', 'Bạn gọi được sau khi người này nhắn lại cho bạn.'],
  ['row-level security', 'Không gửi được cho người này.'],
  ['Invalid login credentials', 'Email hoặc mật khẩu chưa đúng.'],
  ['already registered', 'Email này đã có tài khoản. Bạn chọn Đăng nhập nhé.'],
  ['Email not confirmed', 'Bạn mở email và bấm đường dẫn xác nhận trước nhé.'],
  ['rate limit', 'Bạn thử lại sau ít phút nhé.'],
  ['Password should be', 'Mật khẩu này chưa đủ mạnh. Bạn chọn mật khẩu dài hơn nhé.'],
  ['different from the old', 'Mật khẩu mới phải khác mật khẩu cũ.'],
  ['NotAllowedError', 'Bạn cần cho phép dùng micro để gọi.'],
  ['NotFoundError', 'Không tìm thấy micro trên máy này.'],
]

export function explain(error: unknown) {
  const e = error as { name?: string; message?: string }
  const text = `${e?.name} ${e?.message}`
  return known.find(([key]) => text.includes(key))?.[1] ?? 'Có lỗi xảy ra. Bạn kiểm tra mạng rồi thử lại nhé.'
}

export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`

export function when(iso: string) {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === new Date().toDateString() ? time : `${d.getDate()}/${d.getMonth() + 1}`
}
