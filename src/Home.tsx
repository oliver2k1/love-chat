import { useCallback, useEffect, useRef, useState } from 'react'
import { Account } from './Account'
import { useCall, type Signal } from './call'
import { CallScreen } from './CallScreen'
import { ChatView } from './ChatView'
import { clock, db, explain, when, type Chat, type Message, type Person } from './supabase'
import { Avatar, Heart } from './ui'

const preview = (c: Chat) => {
  if (c.kind === 'call') return c.body === '0' ? 'Cuộc gọi nhỡ' : `Cuộc gọi thoại ${clock(+c.body)}`
  return (c.mine ? 'Bạn: ' : '') + (c.kind === 'heart' ? 'đã gửi trái tim' : c.kind === 'image' ? 'đã gửi ảnh' : c.body)
}

export function Home({ me, onRename }: { me: Person; onRename: (p: Person) => void }) {
  const [chats, setChats] = useState<Chat[]>()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<Person[]>()
  const [openId, setOpenId] = useState(location.hash.slice(1))
  const [picked, setPicked] = useState<Person>()
  const [incoming, setIncoming] = useState<Message>()
  const [refresh, setRefresh] = useState(0)
  const [toast, setToast] = useState('')
  const [account, setAccount] = useState(false)

  const fail = useCallback((e: unknown) => setToast(explain(e)), [])
  const loadChats = useCallback(async () => {
    const { data, error } = await db.rpc('my_chats')
    if (error) return fail(error)
    setChats(data)
    return data as Chat[]
  }, [fail])

  const calling = useCall(me, fail, async (peer, seconds) => {
    const { error } = await db.from('messages').insert({ sender: me.id, recipient: peer.id, kind: 'call', body: String(seconds) })
    if (error) fail(error)
  })
  const receive = useRef(calling.receive)
  receive.current = calling.receive

  useEffect(() => {
    const catchUp = () => { loadChats(); setRefresh((n) => n + 1) }
    const channel = db.channel('inbox')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, ({ new: m }) => { setIncoming(m as Message); loadChats() })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'call_signals' }, ({ new: s }) =>
        receive.current(s as Signal, async (id) => (await loadChats())?.find((c) => c.id === id && !c.blocked)))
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
  const ringing = calling.call?.phase === 'in' ? calling.call.peer.name : ''
  useEffect(() => {
    document.title = ringing ? `${ringing} đang gọi` : unread ? `(${unread}) Love Chat` : 'Love Chat'
  }, [unread, ringing])

  const open = (p: Person) => { setPicked(p); setQuery(''); location.hash = p.id }
  const chat = chats?.find((c) => c.id === openId)
  const peer = chat ?? (picked?.id === openId ? picked : undefined)
  const searching = query.trim().length >= 2

  return (
    <div className={peer ? 'home chatting' : 'home'}>
      <aside>
        <header>
          <div>
            <Heart />
            <h1>Love Chat</h1>
            <button onClick={() => setAccount(true)}>Tài khoản</button>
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
                <Avatar id={c.id} name={c.name} />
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
          onBack={() => { location.hash = '' }} onCall={() => calling.start({ id: peer.id, name: peer.name })} onChanged={loadChats} onToast={setToast} onError={fail} />
      ) : (
        <section className="empty">
          <Heart />
          <h2>Chào {me.name}</h2>
          <p>Tìm một người theo tên ở cột bên trái, rồi nhắn hoặc gọi cho họ.</p>
        </section>
      )}
      {account && <Account me={me} onRename={onRename} onClose={() => setAccount(false)} />}
      {calling.call && <CallScreen call={calling.call} myName={me.name} onAnswer={calling.answer} onMute={calling.mute} onHangUp={calling.hangUp} />}
      <audio ref={calling.audio} autoPlay />
      {toast && <p className="toast" role="alert">{toast}</p>}
    </div>
  )
}
