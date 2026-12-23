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

const pic = (x) => `${x.id}/${crypto.randomUUID()}.jpg`
const upload = (x, path, blob = jpg) => x.db.storage.from('profile').upload(path, blob)

test('không đổi được tên sau khi đăng ký', async () => {
  denied(await a.db.from('profiles').update({ name: 'Tên Mới' }).eq('id', a.id), /permission denied/)
})

test('bài đăng: người đã đăng nhập xem và thả tim được, chỉ chủ bài đăng và xóa', async () => {
  const path = pic(a)
  ok(await upload(a, path))
  ok(await a.db.from('posts').insert({ author: a.id, body: 'Bài đầu tiên', photos: [path] }))
  const [post] = (await c.db.rpc('get_posts', { peer: a.id })).data
  assert.equal(post.body, 'Bài đầu tiên')
  ok(await c.db.storage.from('profile').download(path))
  ok(await c.db.from('post_likes').insert({ post: post.id }))
  assert.ok((await c.db.from('post_likes').insert({ post: post.id })).error)
  const seen = async (x) => (await x.db.rpc('get_posts', { peer: a.id })).data[0]
  assert.deepEqual([(await seen(a)).likes, (await seen(a)).liked, (await seen(c)).liked], [1, false, true])
  denied(await c.db.from('posts').insert({ author: a.id, body: 'giả' }), rls)
  denied(await c.db.from('posts').insert({ author: c.id, body: 'x', photos: [path] }), /check constraint/)
  denied(await a.db.from('posts').insert({ author: a.id }), /check constraint/)
  assert.equal((await c.db.from('posts').delete().eq('id', post.id).select()).data.length, 0)
  await c.db.storage.from('profile').remove([path])
  ok(await a.db.storage.from('profile').download(path))
  ok(await c.db.from('reports').insert({ reporter: c.id, reported: a.id, post: post.id, reason: 'thử' }))
  const anon = createClient(url, key, { auth: { persistSession: false } })
  denied(await anon.from('posts').select(), /permission denied/)
})

test('album và kho ảnh trang cá nhân: chỉ chủ thêm được', async () => {
  const path = pic(a)
  assert.ok((await upload(c, path)).error)
  assert.ok((await upload(a, `${a.id}/x.html`, new Blob(['<p>'], { type: 'text/html' }))).error)
  ok(await upload(a, path))
  const album = (await a.db.from('albums').insert({ name: 'Đà Lạt' }).select().single()).data
  ok(await a.db.from('album_photos').insert({ album: album.id, path }))
  assert.equal((await c.db.from('albums').select('name, album_photos(path)').eq('owner', a.id)).data[0].album_photos.length, 1)
  denied(await c.db.from('album_photos').insert({ album: album.id, path: pic(c) }), /foreign key/)
  denied(await a.db.from('profiles').update({ avatar: pic(c) }).eq('id', a.id), /check constraint/)
  ok(await a.db.from('profiles').update({ avatar: path }).eq('id', a.id))
  assert.equal((await c.db.rpc('search_people', { q: 'dang khoa' })).data.find((p) => p.id === a.id).avatar, path)
})

const friends = async (x) => (await x.db.rpc('my_friends')).data
const feed = async (x) => (await x.db.rpc('get_feed')).data.map((p) => p.body)
const invite = (x, y) => x.db.from('friendships').insert({ addressee: y.id })

test('kết bạn: chỉ người nhận đồng ý được, người thứ ba không thấy', async () => {
  const [x, y] = await Promise.all([user('Mai'), user('Nam')])
  ok(await x.db.from('posts').insert({ author: x.id, body: 'bài của Mai' }))
  ok(await c.db.from('posts').insert({ author: c.id, body: 'bài người lạ' }))
  denied(await x.db.from('friendships').insert({ addressee: y.id, requester: c.id }), /permission denied/)
  denied(await x.db.from('friendships').insert({ addressee: y.id, accepted: true }), /permission denied/)
  denied(await invite(x, x), /check constraint/)
  ok(await invite(x, y))
  denied(await invite(y, x), /friendships_pair/)
  const [{ friendship, state }] = await friends(y)
  assert.deepEqual([state, (await friends(x))[0].state], ['incoming', 'outgoing'])
  const accept = (who) => who.db.from('friendships').update({ accepted: true }).eq('id', friendship).select()
  assert.equal((await accept(x)).data.length, 0)
  assert.equal((await accept(c)).data.length, 0)
  assert.deepEqual(await feed(y), [])
  assert.equal((await accept(y)).data.length, 1)
  assert.deepEqual([(await friends(x))[0].state, await feed(y), await feed(x)], ['friend', ['bài của Mai'], ['bài của Mai']])
  assert.equal((await c.db.from('friendships').select()).data.length, 0)
  assert.equal((await c.db.from('friendships').delete().eq('id', friendship).select()).data.length, 0)
  const anon = createClient(url, key, { auth: { persistSession: false } })
  denied(await anon.rpc('get_feed'), /permission denied/)
  denied(await anon.rpc('my_friends'), /permission denied/)
  ok(await y.db.from('blocks').insert({ blocker: y.id, blocked: x.id }))
  assert.deepEqual([await friends(x), await friends(y), await feed(y)], [[], [], []])
  denied(await invite(x, y), rls)
})

const comment = (x, post, body, parent) => x.db.from('comments').insert({ post, body, ...(parent && { parent }) })
const comments = async (x, post) => (await x.db.rpc('get_comments', { post })).data
const notices = async (x) => (await x.db.rpc('my_notifications')).data.map((n) => `${n.kind} ${n.name}`)
const newPost = async (x) => {
  ok(await x.db.from('posts').insert({ author: x.id, body: 'bài' }))
  return (await x.db.rpc('get_posts', { peer: x.id })).data[0].id
}

test('bình luận: trả lời đúng chỗ, không giả mạo, chỉ người viết và chủ bài xóa được', async () => {
  const [x, y, z] = await Promise.all([user('Chủ'), user('Yến'), user('Zung')])
  const [post, other] = [await newPost(x), await newPost(x)]
  ok(await comment(y, post, 'gốc'))
  const [root] = await comments(x, post)
  ok(await comment(z, post, 'trả lời', root.id))
  const reply = (await comments(x, post))[1]
  ok(await comment(y, post, 'trả lời câu trả lời', reply.id))
  assert.deepEqual((await comments(z, post)).map((c) => [c.parent, c.reply_name]), [[null, null], [root.id, 'Yến'], [root.id, 'Zung']])
  assert.equal((await z.db.rpc('get_posts', { peer: x.id })).data.find((p) => p.id === post).comments, 3)
  assert.equal((await z.db.rpc('get_feed', { only_post: post })).data[0].comments, 3)
  denied(await comment(z, other, 'sai bài', root.id), /comment_gone/)
  denied(await comment(z, post, '  '), /check constraint/)
  denied(await comment(z, post, 'x'.repeat(1001)), /check constraint/)
  denied(await z.db.from('comments').insert({ post, body: 'giả', author: y.id }), /permission denied/)
  denied(await z.db.from('comments').update({ body: 'sửa' }).eq('id', root.id), /permission denied/)
  const remove = async (who, id) => (await who.db.from('comments').delete().eq('id', id).select()).data.length
  assert.equal(await remove(z, root.id), 0)
  assert.equal(await remove(z, reply.id), 1)
  assert.equal(await remove(x, root.id), 1)
  assert.deepEqual(await comments(x, post), [])
  ok(await comment(y, post, 'lần nữa'))
  ok(await z.db.from('reports').insert({ reporter: z.id, reported: y.id, post, comment: (await comments(z, post))[0].id, reason: 'thử' }))
  const anon = createClient(url, key, { auth: { persistSession: false } })
  denied(await anon.rpc('get_comments', { post }), /permission denied/)
  denied(await anon.from('comments').select(), /permission denied/)
})

test('thông báo: đúng người, một lần, đánh dấu đã đọc, người khác không thấy', async () => {
  const [x, y, z] = await Promise.all([user('Xuân'), user('Yên'), user('Zin')])
  const post = await newPost(x)
  const like = () => y.db.from('post_likes').insert({ post })
  const unlike = () => y.db.from('post_likes').delete().eq('post', post)
  ok(await like())
  ok(await unlike())
  assert.deepEqual(await notices(x), [])
  ok(await like())
  assert.deepEqual(await notices(x), ['like Yên'])
  ok(await x.db.from('post_likes').insert({ post }))
  ok(await comment(x, post, 'tự bình luận'))
  const [root] = await comments(x, post)
  ok(await comment(y, post, 'trả lời chủ bài', root.id))
  const reply = (await comments(x, post))[1]
  ok(await comment(z, post, 'trả lời Yên', reply.id))
  assert.deepEqual(await notices(x), ['comment Zin', 'reply Yên', 'like Yên'])
  assert.deepEqual(await notices(y), ['reply Zin'])
  ok(await invite(x, y))
  assert.deepEqual(await notices(y), ['friend_request Xuân', 'reply Zin'])
  ok(await y.db.from('friendships').update({ accepted: true }).eq('requester', x.id))
  assert.equal((await notices(x))[0], 'friend_accept Yên')
  const list = (await x.db.rpc('my_notifications')).data
  ok(await y.db.rpc('mark_notifications_read', { upto: list[0].id }))
  assert.ok((await x.db.rpc('my_notifications')).data.every((n) => n.unread))
  ok(await x.db.rpc('mark_notifications_read', { upto: list[1].id }))
  assert.deepEqual((await x.db.rpc('my_notifications')).data.map((n) => n.unread), [true, false, false, false])
  assert.equal((await z.db.from('notifications').select()).data.length, 0)
  denied(await z.db.from('notifications').insert({ person: x.id, actor: z.id, kind: 'like' }), /permission denied/)
})

test('chặn thì bình luận và thông báo của nhau biến mất', async () => {
  const [x, y, z] = await Promise.all([user('Ẩn'), user('Bị Chặn'), user('Khách')])
  const post = await newPost(x)
  ok(await comment(y, post, 'phiền'))
  const [root] = await comments(x, post)
  ok(await comment(z, post, 'trả lời', root.id))
  ok(await x.db.from('blocks').insert({ blocker: x.id, blocked: y.id }))
  // Người thứ ba cũng không còn thấy, để chủ bài dọn được bài của mình bằng cách chặn.
  for (const who of [x, y, z]) assert.deepEqual(await comments(who, post), [])
  assert.deepEqual(await notices(x), [])
  denied(await comment(y, post, 'nữa'), rls)
  denied(await comment(z, post, 'nữa', root.id), /comment_gone/)
  assert.deepEqual((await y.db.rpc('get_feed', { only_post: post })).data, [])
})

test('bình luận quá nhanh bị dừng', async () => {
  const x = await user('Nhanh Tay')
  const post = await newPost(x)
  for (let i = 0; i < 20; i++) ok(await comment(x, post, `${i}`))
  denied(await comment(x, post, 'nữa'), /too_fast/)
  assert.equal((await comments(x, post)).length, 20)
})

test('từ chối rồi gửi lại được, tối đa 30 lời mời một ngày', async () => {
  const [x, ...people] = await Promise.all(Array.from({ length: 32 }, () => user('Mời')))
  ok(await invite(x, people[0]))
  ok(await people[0].db.from('friendships').delete().eq('requester', x.id))
  assert.deepEqual(await friends(x), [])
  for (const p of people.slice(0, 30)) ok(await invite(x, p))
  denied(await invite(x, people[30]), /too_many_requests/)
})

test('chặn thì cả hai bên không nhắn, không tìm thấy nhau', async () => {
  ok(await b.db.from('blocks').insert({ blocker: b.id, blocked: a.id }))
  denied(await send(a, b), rls)
  denied(await send(b, a), rls)
  assert.ok((await a.db.storage.from('photos').upload(`${a.id}/${b.id}/z.jpg`, jpg)).error)
  assert.equal((await a.db.rpc('search_people', { q: 'bình' })).data.some((p) => p.id === b.id), false)
  assert.equal((await a.db.from('blocks').select()).data.length, 0)
  assert.equal((await a.db.rpc('get_profile', { peer: b.id })).data.length, 0)
  assert.equal((await b.db.rpc('get_posts', { peer: a.id })).data.length, 0)
  assert.equal((await b.db.from('albums').select().eq('owner', a.id)).data.length, 0)
  const { avatar } = (await a.db.rpc('get_profile', { peer: a.id })).data[0]
  ok(await c.db.storage.from('profile').download(avatar))
  assert.ok((await b.db.storage.from('profile').download(avatar)).error)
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
