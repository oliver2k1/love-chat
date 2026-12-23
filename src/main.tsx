import type { Session } from '@supabase/supabase-js'
import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Auth, NewPassword, Onboard } from './Auth'
import { Home } from './Home'
import { db, type Person } from './supabase'
import './style.css'

function App() {
  const [session, setSession] = useState<Session | null>()
  const [me, setMe] = useState<Person | null>()
  const [recovering, setRecovering] = useState(false)
  const [failed, setFailed] = useState(false)
  const uid = session?.user.id

  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((event, next) => {
      setSession(next)
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const loadMe = useCallback(async () => {
    if (!uid) return
    setFailed(false)
    const { data, error } = await db.from('profiles').select('id, name, avatar').eq('id', uid).maybeSingle()
    if (error) setFailed(true)
    else setMe(data)
  }, [uid])

  useEffect(() => {
    setMe(undefined)
    loadMe()
  }, [loadMe])

  if (session === null) return <Auth />
  if (recovering) return <NewPassword onDone={() => setRecovering(false)} />
  if (failed) return <p className="center">Không tải được Love Chat. <button className="link" onClick={loadMe}>Thử lại</button></p>
  if (me === null) return <Onboard onDone={loadMe} />
  if (!me || me.id !== uid) return <p className="center" role="status">Đang mở Love Chat</p>
  return <Home key={me.id} me={me} onMe={setMe} />
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
