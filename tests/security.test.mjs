// Kiểm tra quyền đọc và giới hạn. Chạy trên Supabase ở máy: npx supabase start && npm run test:security
import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import test from 'node:test'

const url = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY
assert.match(url, /127\.0\.0\.1|localhost/, 'chỉ chạy trên máy, không chạy trên dữ liệu thật')

const adult = '1995-05-05'
async function user(name, birth_date = adult) {
  const db = createClient(url, key, { auth: { persistSession: false } })
  const { data, error } = await db.auth.signUp({ email: `${crypto.randomUUID()}@test.local`, password: 'matkhau-123' })
  assert.ifError(error)
  const made = await db.rpc('create_profile', { name, birth_date })
  return { db, id: data.user.id, made }
}
const send = (a, b, body = 'chào', extra = {}) => a.db.from('messages').insert({ sender: a.id, recipient: b.id, kind: 'text', body, ...extra })
const ok = (r) => assert.ifError(r.error)
const denied = (r, text) => assert.match(r.error?.message ?? 'KHÔNG BỊ CHẶN', text)
const rls = /row-level security/
const jpg = new Blob([new Uint8Array([255, 216, 255, 217])], { type: 'image/jpeg' })

const [a, b, c] = await Promise.all([user('Đăng Khoa'), user('Bình'), user('Kẻ Tò Mò')])

test('dưới 18 tuổi không tạo được hồ sơ và không nhắn được', async () => {
  const d = new Date()
  const almost = new Date(Date.UTC(d.getFullYear() - 18, d.getMonth(), d.getDate() + 3)).toISOString().slice(0, 10)
  const kid = await user('Nhỏ', almost)
  denied(kid.made, /too_young/)
  denied(await kid.db.from('profiles').insert({ id: kid.id, name: 'Nhỏ' }), /permission denied/)
  denied(await send(kid, a), rls)
  assert.deepEqual((await kid.db.rpc('search_people', { q: 'dang khoa' })).data, [])
})

test('người thứ ba không đọc, không giả mạo, không sửa được tin', async () => {
  ok(await send(a, b, 'bí mật'))
  assert.equal((await b.db.from('messages').select()).data.length, 1)
  assert.equal((await c.db.from('messages').select()).data.length, 0)
  assert.equal((await c.db.rpc('my_chats')).data.length, 0)
  denied(await c.db.from('messages').insert({ sender: a.id, recipient: b.id, kind: 'text', body: 'giả' }), rls)
  denied(await b.db.from('messages').update({ body: 'sửa' }).eq('sender', a.id), /permission denied/)
  denied(await a.db.from('messages').delete().eq('sender', a.id), /permission denied/)
  denied(await a.db.from('messages').insert({ sender: a.id, recipient: b.id, kind: 'text', body: 'x', created_at: '2020-01-01' }), /permission denied/)
  const anon = createClient(url, key, { auth: { persistSession: false } })
  denied(await anon.from('messages').select(), /permission denied/)
  denied(await anon.rpc('search_people', { q: 'dang' }), /permission denied/)
})

test('hồ sơ người khác chỉ thấy qua tìm kiếm, không dấu vẫn tìm ra', async () => {
  assert.equal((await c.db.from('profiles').select()).data.length, 1)
  assert.ok((await c.db.rpc('search_people', { q: 'dang kh' })).data.some((p) => p.id === a.id))
  assert.equal((await c.db.rpc('search_people', { q: '%' })).data.length, 0)
})

test('ảnh chỉ hai người trong cuộc xem được', async () => {
  const path = `${a.id}/${b.id}/x.jpg`
  ok(await a.db.storage.from('photos').upload(path, jpg))
  ok(await b.db.storage.from('photos').download(path))
  assert.ok((await c.db.storage.from('photos').download(path)).error)
  assert.ok((await c.db.storage.from('photos').upload(`${a.id}/${b.id}/y.jpg`, jpg)).error)
  denied(await send(c, a, path, { kind: 'image' }), /check constraint/)
})

test('file chỉ hai người trong cuộc tải được, và chỉ nhận loại tài liệu cho phép', async () => {
  const id = crypto.randomUUID()
  const path = `${a.id}/${b.id}/${id}.pdf`
  const pdf = new Blob(['%PDF-1.4'], { type: 'application/pdf' })
  const file = (body, from = a) => send(from, b, body, { kind: 'file' })
  ok(await a.db.storage.from('photos').upload(path, pdf))
  ok(await file(`${path}/Báo cáo tháng 12.pdf`))
  ok(await b.db.storage.from('photos').download(path))
  assert.ok((await c.db.storage.from('photos').download(path)).error)
  assert.ok((await a.db.storage.from('photos').upload(`${a.id}/${b.id}/x.html`, new Blob(['<p>'], { type: 'text/html' }))).error)
  for (const bad of [`${path}/virus.exe`, `${path}/`, `${a.id}/${b.id}/${id}.exe/a.exe`, `${path}/a/b.pdf`]) denied(await file(bad), /check constraint/)
  denied(await file(`${path}/a.pdf`, c), /check constraint/)
})

test('nhãn dán chỉ nhận mã hợp lệ, và không còn tin gọi', async () => {
  ok(await send(a, b, 'yeu', { kind: 'sticker' }))
  denied(await send(a, b, '<b>', { kind: 'sticker' }), /check constraint/)
  denied(await send(a, b, '5', { kind: 'call' }), /check constraint/)
})

test('trang cá nhân: chỉ tự sửa của mình, người khác xem được', async () => {
  const set = (x, values, id = x.id) => x.db.from('profiles').update(values).eq('id', id).select()
  const view = async (x, y) => (await x.db.rpc('get_profile', { peer: y.id })).data
  ok(await set(a, { bio: 'Thích cà phê', gender: 'nam', birth_year: 1995 }))
  assert.equal((await view(c, a))[0].bio, 'Thích cà phê')
  assert.equal((await set(c, { bio: 'sửa trộm' }, a.id)).data.length, 0)
  assert.equal((await view(a, a))[0].bio, 'Thích cà phê')
  denied(await set(a, { birth_year: new Date().getFullYear() - 17 }), /check constraint/)
  denied(await set(a, { gender: 'x' }), /check constraint/)
  const anon = createClient(url, key, { auth: { persistSession: false } })
  denied(await anon.rpc('get_profile', { peer: a.id }), /permission denied/)
})

test('chặn thì cả hai bên không nhắn, không tìm thấy nhau', async () => {
  ok(await b.db.from('blocks').insert({ blocker: b.id, blocked: a.id }))
  denied(await send(a, b), rls)
  denied(await send(b, a), rls)
  assert.ok((await a.db.storage.from('photos').upload(`${a.id}/${b.id}/z.jpg`, jpg)).error)
  assert.equal((await a.db.rpc('search_people', { q: 'bình' })).data.some((p) => p.id === b.id), false)
  assert.equal((await a.db.from('blocks').select()).data.length, 0)
  assert.equal((await a.db.rpc('get_profile', { peer: b.id })).data.length, 0)
})

test('nhắn quá nhanh bị dừng', async () => {
  const x = await user('Nhanh')
  for (let i = 0; i < 30; i++) ok(await send(x, c))
  denied(await send(x, c), /too_fast/)
})

test('mỗi ngày nhắn tối đa 20 người lạ', async () => {
  const x = await user('Lạ')
  const people = await Promise.all(Array.from({ length: 21 }, () => user('Ai Đó')))
  for (const p of people.slice(0, 20)) ok(await send(x, p))
  denied(await send(x, people[20]), /too_many_strangers/)
  ok(await send(people[20], x))
  ok(await send(x, people[20]))
})

test('xóa tài khoản xóa luôn tin nhắn', async () => {
  const x = await user('Tạm')
  ok(await send(x, c))
  ok(await x.db.rpc('delete_account'))
  assert.equal((await c.db.from('messages').select().eq('sender', x.id)).data.length, 0)
})
