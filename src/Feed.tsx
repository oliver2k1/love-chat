import { useState } from 'react'
import { Posts, Viewer, type Photos } from './ProfilePage'
import type { Person } from './supabase'

export function Feed({ me, onToast, onError }: { me: Person; onToast: (text: string) => void; onError: (e: unknown) => void }) {
  const [view, setView] = useState<Photos>()
  return (
    <main className="feed" aria-label="Bảng feed">
      <h1>Feed</h1>
      <Posts me={me} mine onView={(photos, at, name) => setView({ photos, at, name })} onToast={onToast} onError={onError} />
      {view && <Viewer {...view} onClose={() => setView(undefined)} />}
    </main>
  )
}
