import { useEffect, useRef, useState, type FormEvent } from 'react'
import { db, explain, type Person } from './supabase'

async function deletePhotos(uid: string) {
  const photos = db.storage.from('photos')
  const { data: people, error } = await photos.list(uid, { limit: 1000 })
  if (error) throw error
  for (const person of people) {
    for (;;) {
      const { data: files, error } = await photos.list(`${uid}/${person.name}`, { limit: 100 })
      if (error) throw error
      if (!files.length) break
      const { data: removed, error: failed } = await photos.remove(files.map((f) => `${uid}/${person.name}/${f.name}`))
      if (failed) throw failed
      if (!removed.length) throw new Error('photos')
    }
  }
}

export function Account({ me, onRename, onClose }: { me: Person; onRename: (p: Person) => void; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { box.current?.showModal() }, [])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError(explain(e)) }
    setBusy(false)
  }

  const rename = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const name = String(new FormData(e.currentTarget).get('name')).trim()
    run(async () => {
      const { error } = await db.from('profiles').update({ name }).eq('id', me.id)
      if (error) throw error
      onRename({ ...me, name })
      onClose()
    })
  }

  const remove = () => run(async () => {
    await deletePhotos(me.id)
    const { error } = await db.rpc('delete_account')
    if (error) throw error
    await db.auth.signOut({ scope: 'local' })
  })

  return (
    <dialog ref={box} onClose={onClose} aria-labelledby="account-title">
      <form onSubmit={rename}>
        <h2 id="account-title">Tài khoản</h2>
        {confirming ? (
          <>
            <p>Tài khoản, ảnh và file bạn đã gửi cùng toàn bộ tin nhắn của bạn sẽ bị xóa vĩnh viễn. Không lấy lại được.</p>
            {error && <p className="error" role="alert">{error}</p>}
            <button type="button" className="primary" disabled={busy} onClick={remove}>Xóa vĩnh viễn</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setConfirming(false)}>Giữ tài khoản</button>
          </>
        ) : (
          <>
            <label>Tên hiển thị<input name="name" defaultValue={me.name} required maxLength={40} pattern=".*\S.*" /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary" disabled={busy}>Lưu tên</button>
            <button type="button" className="secondary" onClick={() => db.auth.signOut({ scope: 'local' })}>Đăng xuất</button>
            <button type="button" className="link" onClick={() => setConfirming(true)}>Xóa tài khoản</button>
            <a href="/quyen-rieng-tu.html">Chính sách quyền riêng tư</a>
            <button type="button" className="link" onClick={onClose}>Đóng</button>
          </>
        )}
      </form>
    </dialog>
  )
}
