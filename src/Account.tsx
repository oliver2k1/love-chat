import { useEffect, useRef, useState, type FormEvent } from 'react'
import { genders, loadProfile, ProfileCard, type Profile } from './Profile'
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
  const [view, setView] = useState<'show' | 'edit' | 'delete'>('show')
  const [profile, setProfile] = useState<Profile | null>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    box.current?.showModal()
    loadProfile(me.id).then(setProfile).catch((e) => setError(explain(e)))
  }, [me.id])
  useEffect(() => { box.current?.scrollTo(0, 0) }, [view])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try { await action() } catch (e) { setError(explain(e)) }
    setBusy(false)
  }

  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const text = (key: string) => String(form.get(key)).trim()
    const next = {
      name: text('name'), bio: text('bio'), gender: text('gender'), birth_year: Number(text('birth_year')) || null,
      city: text('city'), job: text('job'), hobbies: text('hobbies'),
    }
    run(async () => {
      const { error } = await db.from('profiles').update(next).eq('id', me.id)
      if (error) throw error
      setProfile({ id: me.id, ...next })
      onRename({ ...me, name: next.name })
      setView('show')
    })
  }

  const remove = () => run(async () => {
    await deletePhotos(me.id)
    const { error } = await db.rpc('delete_account')
    if (error) throw error
    await db.auth.signOut({ scope: 'local' })
  })

  return (
    <dialog ref={box} onClose={onClose} aria-label="Trang cá nhân của bạn">
      <form onSubmit={save}>
        {view === 'delete' ? (
          <>
            <h2>Xóa tài khoản</h2>
            <p>Tài khoản, ảnh và file bạn đã gửi cùng toàn bộ tin nhắn của bạn sẽ bị xóa vĩnh viễn. Không lấy lại được.</p>
            {error && <p className="error" role="alert">{error}</p>}
            <button type="button" className="primary" disabled={busy} onClick={remove}>Xóa vĩnh viễn</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => setView('show')}>Giữ tài khoản</button>
          </>
        ) : view === 'edit' && profile ? (
          <>
            <h2>Sửa trang cá nhân</h2>
            <label>Tên hiển thị<input name="name" defaultValue={profile.name} required maxLength={40} pattern=".*\S.*" /></label>
            <label>Giới thiệu<textarea name="bio" defaultValue={profile.bio} maxLength={300} rows={3} /></label>
            <div className="pair">
              <label>Giới tính
                <select name="gender" defaultValue={profile.gender}>
                  <option value="">Không ghi</option>
                  {Object.entries(genders).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label>Năm sinh<input name="birth_year" type="number" inputMode="numeric" min={1900} max={new Date().getFullYear() - 18} defaultValue={profile.birth_year ?? ''} /></label>
            </div>
            <label>Nơi ở<input name="city" defaultValue={profile.city} maxLength={60} /></label>
            <label>Công việc<input name="job" defaultValue={profile.job} maxLength={60} /></label>
            <label>Sở thích<input name="hobbies" defaultValue={profile.hobbies} maxLength={200} /></label>
            <p className="small">Người dùng Love Chat khác xem được những thông tin này. Ô nào không muốn ghi thì để trống.</p>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary" disabled={busy}>Lưu</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => { setError(''); setView('show') }}>Hủy</button>
          </>
        ) : (
          <>
            {profile ? <ProfileCard p={profile} /> : !error && <p role="status">Đang tải</p>}
            {error && <p className="error" role="alert">{error}</p>}
            <button type="button" className="primary" disabled={!profile} onClick={() => setView('edit')}>Sửa trang cá nhân</button>
            <button type="button" className="secondary" onClick={() => db.auth.signOut({ scope: 'local' })}>Đăng xuất</button>
            <button type="button" className="link" onClick={() => { setError(''); setView('delete') }}>Xóa tài khoản</button>
            <a href="/quyen-rieng-tu.html">Chính sách quyền riêng tư</a>
            <button type="button" className="link" onClick={onClose}>Đóng</button>
          </>
        )}
      </form>
    </dialog>
  )
}
