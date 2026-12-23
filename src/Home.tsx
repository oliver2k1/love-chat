import { useCallback, useEffect, useState } from 'react'
import { ChatView } from './ChatView'
import { ProfilePage } from './ProfilePage'
import { db, explain, fileName, when, type Chat, type Message, type Person } from './supabase'
import { Avatar, Heart } from './ui'

const sent = { heart: 'đã gửi trái tim', image: 'đã gửi ảnh', sticker: 'đã gửi nhãn dán' }
const preview = (c: Chat) =>
  (c.mine ? 'Bạn: ' : '') + (c.kind === 'text' ? c.body : c.kind === 'file' ? `đã gửi ${fileName(c.body)}` : sent[c.kind])

export function Home({ me, onMe }: { me: Person; onMe: (p: Person) => void }) {
  const [chats, setChats] = useState<Chat[]>()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Person[]>()
  const [openId, setOpenId] = useState(location.hash.slice(1))
  const [picked, setPicked] = useState<Person>()
  const [incoming, setIncoming] = useState<Message>()
  const [refresh, setRefresh] = useState(0)
  const [toast, setToast] = useState('')

  const fail = useCallback((e: unknown) => setToast(explain(e)), [])
  const loadChats = useCallback(async () => {
    const { data, error } = await db.rpc('my_chats')
    if (error) return fail(error)
    setChats(data)
  }, [fail])

  useEffect(() => {
    const catchUp = () => { loadChats(); setRefresh((n) => n + 1) }
    const channel = db.channel('inbox')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: m }) => { setIncoming(m as Message); loadChats() })
      // Mỗi lần nối lại thì tải lại, để không sót tin lúc mất mạng.
      .subscribe((state) => state === 'SUBSCRIBED' && catchUp())
    const onVisible = () => document.visibilityState === 'visible' && catchUp()
    const onHash = () => setOpenId(location.hash.slice(1))
    loadChats()
    document.addEventListener('visibilitychange', onVisible)
    addEventListener('hashchange', onHash)
    return () => {
      db.removeChannel(channel)
      document.removeEventListener('visibilitychange', onVisible)
      removeEventListener('hashchange', onHash)
    }
  }, [loadChats])

  useEffect(() => {
    setFound(undefined)
    if (query.trim().length < 2) return
    let stale = false
    const timer = setTimeout(async () => {
      const { data, error } = await db.rpc('search_people', { q: query })
      if (stale) return
      if (error) fail(error)
      else setFound(data)
    }, 250)
    return () => { stale = true; clearTimeout(timer) }
  }, [query, fail])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(setToast, 6000, '')
    return () => clearTimeout(timer)
  }, [toast])

  const unread = chats?.reduce((n, c) => n + c.unread, 0) ?? 0
  useEffect(() => {
    document.title = unread ? `(${unread}) Love Chat` : 'Love Chat'
  }, [unread])

  const open = (p: Person) => { setPicked(p); setQuery(''); location.hash = p.id }
  const chat = chats?.find((c) => c.id === openId)
  const peer = chat ?? (picked?.id === openId ? picked : undefined)
  const searching = query.trim().length >= 2

  const toasted = toast && <p className="toast" role="alert">{toast}</p>
  if (openId.startsWith('u/')) {
    const id = openId.slice(2)
    return (
      <>
        <ProfilePage key={id} id={id} me={me} onMe={onMe} onBack={() => { location.hash = id === me.id ? '' : id }} onChat={open} onToast={setToast} onError={fail} />
        {toasted}
      </>
    )
  }

  return (
    <div className={peer ? 'home chatting' : 'home'}>
      <aside>
        <header>
          <div>
            <Heart />
            <h1>Love Chat</h1>
            <button onClick={() => { location.hash = `u/${me.id}` }}><Avatar {...me} />Cá nhân</button>
          </div>
          <input type="search" aria-label="Tìm người theo tên" placeholder="Tìm người theo tên" value={query} onChange={(e) => setQuery(e.target.value)} />
        </header>
        <nav aria-label={searching ? 'Kết quả tìm kiếm' : 'Trò chuyện'}>
          <h2>{searching ? 'Kết quả tìm kiếm' : 'Trò chuyện'}</h2>
          {searching
            ? found?.map((p) => (
              <button key={p.id} className="row" onClick={() => open(p)}><Avatar {...p} /><span><b>{p.name}</b><small>Nhắn tin</small></span></button>
            ))
            : chats?.map((c) => (
              <button key={c.id} className="row" aria-current={c.id === openId || undefined} onClick={() => open(c)}>
                <Avatar id={c.id} name={c.name} avatar={c.avatar} />
                <span><b>{c.name}</b><small>{preview(c)}</small></span>
                <span className="meta"><time>{when(c.created_at)}</time>{c.unread > 0 && <em aria-label={`${c.unread} tin chưa đọc`}>{c.unread > 99 ? '99+' : c.unread}</em>}</span>
              </button>
            ))}
          {searching && found?.length === 0 && <p>Không có ai tên như vậy. Thử gõ tên ngắn hơn.</p>}
          {!searching && chats?.length === 0 && <p>Chưa có cuộc trò chuyện nào. Tìm một người theo tên để bắt đầu.</p>}
        </nav>
      </aside>
      {peer ? (
        <ChatView key={peer.id} me={me} peer={peer} blocked={chat?.blocked ?? false} incoming={incoming} refresh={refresh}
          onBack={() => { location.hash = '' }} onChanged={loadChats} onToast={setToast} onError={fail} />
      ) : (
        <section className="empty">
          <Heart />
          <h2>Chào {me.name}</h2>
          <p>Tìm một người theo tên ở cột bên trái, rồi nhắn cho họ.</p>
        </section>
      )}
      {toasted}
    </div>
  )
}
