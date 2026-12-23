import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { clock, db, when, type Kind, type Message, type Person } from './supabase'
import { Avatar, Icon, PlainHeart } from './ui'

const PAGE = 50

/** Thu nhỏ ảnh trước khi gửi. Việc vẽ lại cũng bỏ luôn vị trí chụp lưu trong ảnh. */
async function shrink(file: File) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('image'))), 'image/jpeg', 0.85))
}

function Photo({ path }: { path: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    db.storage.from('photos').createSignedUrl(path, 3600).then(({ data }) => setUrl(data?.signedUrl ?? ''))
  }, [path])
  return <a className="photo" href={url || undefined} target="_blank" rel="noreferrer">{url && <img src={url} alt="Ảnh trong cuộc trò chuyện" width="240" height="240" />}</a>
}

function Bubble({ m, mine }: { m: Message; mine: boolean }) {
  if (m.kind === 'call') {
    const text = m.body !== '0' ? `Cuộc gọi thoại ${clock(+m.body)}` : mine ? 'Không có người nghe' : 'Cuộc gọi nhỡ'
    return <li className="note"><p>{text}</p></li>
  }
  return (
    <li className={mine ? 'mine' : ''}>
      {m.kind === 'heart' ? <PlainHeart label="Trái tim" /> : m.kind === 'image' ? <Photo path={m.body} /> : <p>{m.body}</p>}
      <time dateTime={m.created_at}>{when(m.created_at)}</time>
    </li>
  )
}

type Props = {
  me: Person; peer: Person; blocked: boolean; incoming?: Message; refresh: number
  onBack: () => void; onCall: () => void; onChanged: () => void; onToast: (text: string) => void; onError: (e: unknown) => void
}

export function ChatView({ me, peer, blocked, incoming, refresh, onBack, onCall, onChanged, onToast, onError }: Props) {
  const [messages, setMessages] = useState<Message[]>()
  const [older, setOlder] = useState(false)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const log = useRef<HTMLOListElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const report = useRef<HTMLDialogElement>(null)
  const pair = `and(sender.eq.${me.id},recipient.eq.${peer.id}),and(sender.eq.${peer.id},recipient.eq.${me.id})`

  const merge = useCallback((more: Message[]) => {
    setMessages((old = []) => [...new Map([...old, ...more].map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id))
  }, [])

  const load = useCallback(async (before?: number) => {
    let q = db.from('messages').select('id, sender, recipient, kind, body, created_at').or(pair).order('id', { ascending: false }).limit(PAGE)
    if (before) q = q.lt('id', before)
    const { data, error } = await q
    if (error) return onError(error)
    // Sau khi mất mạng lâu, bỏ phần cũ thay vì để hở một đoạn ở giữa.
    if (!before && data.length === PAGE) setMessages((old) => (old?.some((m) => m.id >= data[PAGE - 1].id) ? old : undefined))
    merge(data as Message[])
    return data.length === PAGE
  }, [pair, merge, onError])

  useEffect(() => { load().then((more) => setOlder((was) => was || !!more)) }, [load, refresh])

  useEffect(() => {
    if (incoming && [incoming.sender, incoming.recipient].includes(peer.id)) merge([incoming])
  }, [incoming, peer.id, merge])

  const lastId = messages?.at(-1)?.id
  useLayoutEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight) }, [lastId])

  const lastFromPeer = messages?.findLast((m) => m.sender === peer.id)?.id
  useEffect(() => {
    if (lastFromPeer && document.visibilityState === 'visible') db.rpc('mark_read', { peer: peer.id }).then(onChanged)
  }, [lastFromPeer, refresh, peer.id, onChanged])

  async function send(kind: Kind, body = '') {
    const { data, error } = await db.from('messages').insert({ sender: me.id, recipient: peer.id, kind, body })
      .select('id, sender, recipient, kind, body, created_at').single()
    if (error) { onError(error); return false }
    merge([data as Message])
    onChanged()
    return true
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text || busy) return
    setBusy(true)
    if (await send('text', text)) setDraft('')
    setBusy(false)
  }

  async function sendPhoto(picked?: File) {
    if (!picked) return
    setBusy(true)
    try {
      const blob = await shrink(picked)
      const path = `${me.id}/${peer.id}/${crypto.randomUUID()}.jpg`
      const { error } = await db.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' })
      if (error) throw error
      if (!(await send('image', path))) await db.storage.from('photos').remove([path])
    } catch (e) {
      if ((e as Error).name === 'InvalidStateError') onToast('Không đọc được ảnh này. Bạn thử ảnh JPG hoặc PNG nhé.')
      else onError(e)
    }
    setBusy(false)
  }

  async function toggleBlock() {
    menu.current?.hidePopover()
    const { error } = blocked
      ? await db.from('blocks').delete().eq('blocked', peer.id)
      : await db.from('blocks').insert({ blocker: me.id, blocked: peer.id })
    if (error) return onError(error)
    if (!blocked && !messages?.length) onBack()
    onChanged()
  }

  async function sendReport(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const { error } = await db.from('reports').insert({ reporter: me.id, reported: peer.id, reason: new FormData(form).get('reason') })
    if (error) return onError(error)
    form.reset()
    report.current?.close()
    onToast('Đã gửi báo cáo. Cảm ơn bạn.')
  }

  return (
    <section className="chat" aria-label={`Trò chuyện với ${peer.name}`}>
      <header>
        <button className="icon back" aria-label="Quay lại danh sách" onClick={onBack}><Icon name="back" /></button>
        <Avatar {...peer} />
        <h2>{peer.name}</h2>
        <button className="icon round" aria-label="Gọi thoại" disabled={blocked} onClick={() => (lastFromPeer ? onCall() : onToast('Bạn gọi được sau khi người này nhắn lại cho bạn.'))}><Icon name="phone" size={21} /></button>
        <button className="icon" aria-label="Tùy chọn" popoverTarget="chat-menu"><Icon name="more" /></button>
        <div id="chat-menu" className="menu" popover="auto" ref={menu}>
          <button onClick={() => { menu.current?.hidePopover(); report.current?.showModal() }}>Báo cáo</button>
          <button className="danger" onClick={toggleBlock}>{blocked ? 'Bỏ chặn' : 'Chặn'}</button>
        </div>
      </header>
      <ol ref={log} role="log" tabIndex={0} aria-label="Tin nhắn">
        {older && <li className="note"><button className="secondary" onClick={async () => setOlder(!!(await load(messages?.[0]?.id)))}>Xem tin cũ hơn</button></li>}
        {messages?.length === 0 && <li className="note"><p>Gửi lời chào đầu tiên nhé</p></li>}
        {messages?.map((m) => <Bubble key={m.id} m={m} mine={m.sender === me.id} />)}
      </ol>
      {blocked ? <p className="blocked">Bạn đã chặn người này. Hai bên không nhắn và không gọi được cho nhau.</p> : (
        <form onSubmit={submit}>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { sendPhoto(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className="icon round soft" aria-label="Gửi ảnh" disabled={busy} onClick={() => file.current?.click()}><Icon name="image" /></button>
          <input aria-label="Tin nhắn" placeholder="Viết tin nhắn" autoComplete="off" maxLength={2000} value={draft} onChange={(e) => setDraft(e.target.value)} />
          {draft.trim()
            ? <button className="icon round" aria-label="Gửi" disabled={busy}><Icon name="send" /></button>
            : <button type="button" className="icon love" aria-label="Gửi trái tim" disabled={busy} onClick={() => send('heart')}><PlainHeart /></button>}
        </form>
      )}
      <dialog ref={report} aria-labelledby="report-title">
        <form onSubmit={sendReport}>
          <h2 id="report-title">Báo cáo {peer.name}</h2>
          <label>Chuyện gì đã xảy ra?<textarea name="reason" required maxLength={1000} rows={4} /></label>
          <button className="primary">Gửi báo cáo</button>
          <button type="button" className="secondary" onClick={() => report.current?.close()}>Hủy</button>
        </form>
      </dialog>
    </section>
  )
}
