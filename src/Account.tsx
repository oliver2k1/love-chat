import { useEffect, useRef, useState } from 'react'
import { Install } from './Install'
import { db, explain, type Person } from './supabase'

async function deletePhotos(uid: string) {
  const photos = db.storage.from('photos')
  for (;;) {
    const { data: files, error } = await db.storage.from('profile').list(uid, { limit: 100 })
    if (error) throw error
    if (!files.length) break
    const { data: gone, error: failed } = await db.storage.from('profile').remove(files.map((f) => `${uid}/${f.name}`))
    if (failed) throw failed
    if (!gone.length) throw new Error('photos')
  }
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

export function Account({ me, onClose }: { me: Person; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { box.current?.showModal() }, [])

  async function remove() {
    setBusy(true)
    setError('')
    try {
      await deletePhotos(me.id)
      const { error } = await db.rpc('delete_account')
      if (error) throw error
      location.hash = ''
      await db.auth.signOut({ scope: 'local' })
    } catch (e) { setError(explain(e)) }
    setBusy(false)
  }

  return (
    <dialog ref={box} onClose={onClose} aria-label="Cài đặt tài khoản">
      <div className="stack">
        {confirming ? (
          <>
            <h2>Xóa tài khoản</h2>
            <p>Tài khoản, bài đăng, bình luận, ảnh, file và toàn bộ tin nhắn của bạn sẽ bị xóa vĩnh viễn. Không lấy lại được.</p>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary" disabled={busy} onClick={remove}>Xóa vĩnh viễn</button>
            <button className="secondary" disabled={busy} onClick={() => setConfirming(false)}>Giữ tài khoản</button>
          </>
        ) : (
          <>
            <h2>Cài đặt</h2>
            <Install />
            <button className="secondary" onClick={() => { location.hash = ''; db.auth.signOut({ scope: 'local' }) }}>Đăng xuất</button>
            <button className="link" onClick={() => setConfirming(true)}>Xóa tài khoản</button>
            <a href="/quyen-rieng-tu.html">Chính sách quyền riêng tư</a>
            <button className="link" onClick={() => box.current?.close()}>Đóng</button>
          </>
        )}
      </div>
    </dialog>
  )
}
