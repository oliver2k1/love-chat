import { useState } from 'react'
import { Posts, Viewer, type Photos } from './ProfilePage'
import type { Person } from './supabase'

/** Bảng feed, hoặc một bài duy nhất khi có only. */
export function Feed({ me, only, onToast, onError }: { me: Person; only?: number; onToast: (text: string) => void; onError: (e: unknown) => void }) {
  const [view, setView] = useState<Photos>()
  return (
    <main className="feed" aria-label={only ? 'Bài đăng' : 'Bảng feed'}>
      <h1>{only ? 'Bài đăng' : 'Feed'}</h1>
      <Posts me={me} only={only} mine={!only} onView={(photos, at, name) => setView({ photos, at, name })} onToast={onToast} onError={onError} />
      {view && <Viewer {...view} onClose={() => setView(undefined)} />}
    </main>
  )
}
