import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Report } from './Report'
import { db, when, type Person } from './supabase'
import { Avatar, Icon } from './ui'

type Comment = { id: number; parent: number | null; body: string; created_at: string; author: string; name: string; avatar: string; reply_name: string | null }

const PAGE = 20

/** Bình luận dưới một bài. mine: mình là chủ bài, nên xóa được bình luận của người khác. */
export function Comments({ post, me, mine, onCount, onToast, onError }: {
  post: number; me: Person; mine: boolean; onCount: (step: number) => void; onToast: (text: string) => void; onError: (e: unknown) => void
}) {
  const [list, setList] = useState<Comment[]>()
  const [more, setMore] = useState(false)
  const [replyTo, setReplyTo] = useState<Comment>()
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const load = useCallback(async (before?: number) => {
    const { data, error } = await db.rpc('get_comments', { post, before: before ?? null })
    if (error) return onError(error)
    const page = data as Comment[]
    setMore(page.filter((c) => !c.parent).length === PAGE)
    setList((old) => (before ? [...page, ...(old ?? [])] : page))
  }, [post, onError])
  useEffect(() => { load() }, [load])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const body = draft.trim()
    if (!body || busy) return
    setBusy(true)
    const { error } = await db.from('comments').insert({ post, parent: replyTo?.id ?? null, body })
    if (error) onError(error)
    else {
      setDraft('')
      setReplyTo(undefined)
      onCount(1)
      await load()
    }
    setBusy(false)
  }

  async function remove(c: Comment) {
    const replies = list!.filter((x) => x.parent === c.id).length
    if (!confirm(replies ? `Xóa bình luận này và ${replies} câu trả lời? Không lấy lại được.` : 'Xóa bình luận này? Không lấy lại được.')) return
    const { error } = await db.from('comments').delete().eq('id', c.id)
    if (error) return onError(error)
    if (replyTo && (replyTo.id === c.id || replyTo.parent === c.id)) setReplyTo(undefined)
    setList(list!.filter((x) => x.id !== c.id && x.parent !== c.id))
    onCount(-1 - replies)
  }

  const item = (c: Comment) => (
    <div className="comment">
      <Avatar id={c.author} name={c.name} avatar={c.avatar} />
      <div>
        <p><a href={`#u/${c.author}`}><b>{c.name}</b></a>{c.reply_name && <small>trả lời {c.reply_name}</small>}<span>{c.body}</span></p>
        <footer>
          <time dateTime={c.created_at}>{when(c.created_at)}</time>
          <button className="link" aria-label={`Trả lời ${c.name}`} onClick={() => { setReplyTo(c); input.current?.focus() }}>Trả lời</button>
          {(mine || c.author === me.id) && <button className="link" aria-label={`Xóa bình luận của ${c.name}`} onClick={() => remove(c)}>Xóa</button>}
          {c.author !== me.id && (
            <Report title="Báo cáo bình luận" label={`Báo cáo bình luận của ${c.name}`} target={{ reporter: me.id, reported: c.author, post, comment: c.id }} onToast={onToast} onError={onError}>
              Bình luận này có vấn đề gì?
            </Report>
          )}
        </footer>
      </div>
    </div>
  )

  const roots = list?.filter((c) => !c.parent).sort((a, b) => a.id - b.id)
  return (
    <section className="comments" aria-label="Bình luận">
      {more && <button className="link" onClick={() => load(roots![0].id)}>Xem bình luận cũ hơn</button>}
      {roots && roots.length > 0 && (
        <ul>
          {roots.map((c) => {
            const replies = list!.filter((r) => r.parent === c.id)
            return <li key={c.id}>{item(c)}{replies.length > 0 && <ul>{replies.map((r) => <li key={r.id}>{item(r)}</li>)}</ul>}</li>
          })}
        </ul>
      )}
      {roots?.length === 0 && <p className="small">Chưa có bình luận nào. Bạn viết câu đầu tiên nhé.</p>}
      {replyTo && <p className="small replying">Đang trả lời {replyTo.name} <button className="link" onClick={() => setReplyTo(undefined)}>Hủy</button></p>}
      <form onSubmit={submit}>
        <input ref={input} aria-label={replyTo ? `Trả lời ${replyTo.name}` : 'Viết bình luận'} placeholder={replyTo ? 'Viết câu trả lời' : 'Viết bình luận'} autoComplete="off" maxLength={1000} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <button className="icon round" aria-label="Gửi bình luận" disabled={busy || !draft.trim()}><Icon name="send" /></button>
      </form>
    </section>
  )
}
