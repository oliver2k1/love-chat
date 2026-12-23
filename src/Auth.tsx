import { useState, type FormEvent, type ReactNode } from 'react'
import { db, explain } from './supabase'
import { Heart } from './ui'

function Welcome({ children }: { children: ReactNode }) {
  return (
    <div className="welcome">
      <div className="art">
        <Heart
          left={<g fill="#c81e4a"><circle cx="-104" cy="-180" r="8.5" /><circle cx="-79" cy="-180" r="8.5" /><circle cx="-54" cy="-180" r="8.5" /></g>}
          right={<path transform="translate(57 -207) scale(2)" fill="#c81e4a" d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />}
        />
        <p>Nhắn một câu, gọi một cuộc, gần nhau thêm một chút</p>
      </div>
      <main>{children}</main>
    </div>
  )
}

/** Chạy một thao tác, khóa nút và hiện lỗi nếu có. */
function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = (action: (form: FormData) => Promise<void>) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await action(new FormData(e.currentTarget))
    } catch (err) {
      setError(explain(err))
    }
    setBusy(false)
  }
  return { busy, error, setError, run }
}

export function Auth() {
  const [mode, setMode] = useState<'up' | 'in' | 'forgot'>('up')
  const [notice, setNotice] = useState('')
  const { busy, error, setError, run } = useAction()
  const pick = (next: typeof mode) => { setMode(next); setError(''); setNotice('') }

  const submit = run(async (form) => {
    const email = String(form.get('email'))
    const password = String(form.get('password'))
    setNotice('')
    if (mode === 'forgot') {
      const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: location.origin })
      if (error) throw error
      setNotice('Nếu email này có tài khoản, bạn sẽ nhận được đường dẫn đặt lại mật khẩu.')
    } else if (mode === 'up') {
      const { data, error } = await db.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } })
      if (error) throw error
      if (!data.session) setNotice('Bạn mở email và bấm đường dẫn xác nhận để vào Love Chat.')
    } else {
      const { error } = await db.auth.signInWithPassword({ email, password })
      if (error) throw error
    }
  })

  return (
    <Welcome>
      <form onSubmit={submit}>
        <h1>Love Chat</h1>
        {mode === 'forgot' ? <p>Nhập email để nhận đường dẫn đặt lại mật khẩu.</p> : (
          <div className="tabs">
            <button type="button" aria-pressed={mode === 'up'} onClick={() => pick('up')}>Đăng ký</button>
            <button type="button" aria-pressed={mode === 'in'} onClick={() => pick('in')}>Đăng nhập</button>
          </div>
        )}
        <label>Email<input name="email" type="email" autoComplete="email" required placeholder="ban@email.com" /></label>
        {mode !== 'forgot' && (
          <label>Mật khẩu
            <input name="password" type="password" required minLength={mode === 'up' ? 8 : undefined} placeholder={mode === 'up' ? 'Ít nhất 8 ký tự' : undefined}
              autoComplete={mode === 'up' ? 'new-password' : 'current-password'} />
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <button className="primary" disabled={busy}>{mode === 'up' ? 'Tạo tài khoản' : mode === 'in' ? 'Đăng nhập' : 'Gửi đường dẫn'}</button>
        {mode !== 'forgot' && import.meta.env.VITE_GOOGLE_LOGIN === '1' && (
          <button type="button" className="secondary" onClick={() => db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin } })}>Tiếp tục với Google</button>
        )}
        {mode === 'in' && <button type="button" className="link" onClick={() => pick('forgot')}>Quên mật khẩu</button>}
        {mode === 'forgot' && <button type="button" className="link" onClick={() => pick('in')}>Quay lại đăng nhập</button>}
        <p className="small">Dành cho người từ 18 tuổi. Xem <a href="/quyen-rieng-tu.html">chính sách quyền riêng tư</a>.</p>
      </form>
    </Welcome>
  )
}

export function Onboard({ onDone }: { onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction()
  const submit = run(async (form) => {
    const { error } = await db.rpc('create_profile', { name: form.get('name'), birth_date: form.get('birth') })
    if (error) throw error
    await onDone()
  })
  return (
    <Welcome>
      <form onSubmit={submit}>
        <h1>Bạn là ai?</h1>
        <label>Tên hiển thị<input name="name" autoComplete="nickname" required maxLength={40} pattern=".*\S.*" placeholder="Mọi người sẽ tìm bạn bằng tên này" /></label>
        <label>Ngày sinh<input name="birth" type="date" autoComplete="bday" required min="1900-01-01" /></label>
        <p className="small">Ngày sinh chỉ dùng để kiểm tra bạn đủ 18 tuổi, không được lưu lại.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>Vào Love Chat</button>
        <button type="button" className="link" onClick={() => db.auth.signOut()}>Đăng xuất</button>
      </form>
    </Welcome>
  )
}

export function NewPassword({ onDone }: { onDone: () => void }) {
  const { busy, error, run } = useAction()
  const submit = run(async (form) => {
    const { error } = await db.auth.updateUser({ password: String(form.get('password')) })
    if (error) throw error
    onDone()
  })
  return (
    <Welcome>
      <form onSubmit={submit}>
        <h1>Đặt mật khẩu mới</h1>
        <label>Mật khẩu mới<input name="password" type="password" autoComplete="new-password" required minLength={8} placeholder="Ít nhất 8 ký tự" /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>Lưu mật khẩu</button>
      </form>
    </Welcome>
  )
}
