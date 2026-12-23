import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Account } from './Account'
import { Comments } from './Comments'
import { removePhotos, uploadPhoto, usePhoto } from './media'
import { FriendButtons } from './Friends'
import { Report } from './Report'
import { db, type Friend, type Person } from './supabase'
import { Avatar, Icon, PlainHeart } from './ui'

type Profile = Person & { bio: string; gender: string; birth_year: number | null; city: string; job: string; hobbies: string; cover: string }
type Post = { id: number; body: string; photos: string[]; created_at: string; likes: number; liked: boolean; comments: number }
type FeedPost = Post & { author: string; name: string; avatar: string }
export type Photos = { photos: string[]; at: number; name: string }
type Album = { id: number; name: string; album_photos: { id: number; path: string }[] }
type Shared = { mine: boolean; onView: (photos: string[], at: number, name: string) => void; onToast: (text: string) => void; onError: (e: unknown) => void }
type Notify = Omit<Shared, 'mine' | 'onView'>

const PAGE = 10
const genders: Record<string, string> = { nam: 'Nam', nu: 'Nữ', khac: 'Khác' }
const longDate = (iso: string) => new Date(iso).toLocaleString('vi-VN', { dateStyle: 'long', timeStyle: 'short' })

/** Nút chọn ảnh. */
function PickPhoto({ label, multiple, disabled, className, children, onPick }: {
  label: string; multiple?: boolean; disabled?: boolean; className: string; children: ReactNode; onPick: (files: File[]) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={input} type="file" accept="image/*" multiple={multiple} hidden onChange={(e) => { onPick([...e.target.files!]); e.target.value = '' }} />
      <button type="button" className={className} aria-label={label} disabled={disabled} onClick={() => input.current?.click()}>{children}</button>
    </>
  )
}

function Thumb({ path, label, onClick }: { path: string; label: string; onClick: () => void }) {
  const url = usePhoto('profile', path)
  return <button className="thumb" aria-label={label} onClick={onClick}>{url && <img src={url} alt="" width="300" height="300" loading="lazy" />}</button>
}

export function Viewer({ photos, at: start, name, onClose }: Photos & { onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [at, setAt] = useState(start)
  const url = usePhoto('profile', photos[at])
  const move = (step: number) => setAt((n) => (n + step + photos.length) % photos.length)
  useEffect(() => { box.current?.showModal() }, [])
  return (
    <dialog ref={box} className="viewer" aria-label={`Ảnh của ${name}`} onClose={onClose}
      onKeyDown={(e) => { if (e.key === 'ArrowLeft') move(-1); if (e.key === 'ArrowRight') move(1) }}>
      {url && <img src={url} alt={`Ảnh ${at + 1} trên ${photos.length} của ${name}`} width="1600" height="1200" />}
      <button className="icon round close" aria-label="Đóng" onClick={() => box.current?.close()}><Icon name="close" /></button>
      {photos.length > 1 && (
        <>
          <button className="icon round prev" aria-label="Ảnh trước" onClick={() => move(-1)}><Icon name="back" /></button>
          <button className="icon round next" aria-label="Ảnh sau" onClick={() => move(1)}><Icon name="next" /></button>
        </>
      )}
    </dialog>
  )
}

function Composer({ me, onPosted, onToast, onError }: { me: Person; onPosted: () => void } & Notify) {
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<{ file: File; url: string }[]>([])
  const [busy, setBusy] = useState(false)
  const drop = (gone: typeof files) => gone.forEach((f) => URL.revokeObjectURL(f.url))

  function add(picked: File[]) {
    const room = 4 - files.length
    if (picked.length > room) onToast('Mỗi bài đăng có tối đa 4 ảnh.')
    setFiles([...files, ...picked.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }))])
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy || (!body.trim() && !files.length)) return
    setBusy(true)
    const photos: string[] = []
    try {
      for (const f of files) photos.push(await uploadPhoto(me.id, f.file))
      const { error } = await db.from('posts').insert({ author: me.id, body: body.trim(), photos })
      if (error) throw error
      setBody('')
      drop(files)
      setFiles([])
      onPosted()
    } catch (err) {
      removePhotos(photos)
      onError(err)
    }
    setBusy(false)
  }

  return (
    <form className="card composer" onSubmit={submit}>
      <textarea aria-label="Bài đăng mới" placeholder="Bạn đang nghĩ gì?" rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
      {files.length > 0 && (
        <div className="grid">
          {files.map((f, i) => (
            <div key={f.url} className="thumb">
              <img src={f.url} alt={`Ảnh ${i + 1} sẽ đăng`} width="300" height="300" />
              <button type="button" className="icon round" aria-label={`Bỏ ảnh ${i + 1}`} disabled={busy} onClick={() => { drop([f]); setFiles(files.filter((x) => x !== f)) }}><Icon name="close" size={18} /></button>
            </div>
          ))}
        </div>
      )}
      <footer>
        <PickPhoto label="Thêm ảnh vào bài đăng" multiple className="secondary" disabled={busy || files.length === 4} onPick={add}>Thêm ảnh</PickPhoto>
        <button className="primary" disabled={busy || (!body.trim() && !files.length)}>{busy ? 'Đang đăng' : 'Đăng'}</button>
      </footer>
    </form>
  )
}

function PostCard({ post, owner, me, mine, expanded, onView, onChanged, onToast, onError }: { post: Post; owner: Person; me: Person; expanded: boolean; onChanged: () => void } & Shared) {
  const [like, setLike] = useState({ on: post.liked, n: post.likes })
  const [count, setCount] = useState(post.comments)
  const [open, setOpen] = useState(expanded)

  async function toggle() {
    const was = like
    setLike({ on: !was.on, n: was.n + (was.on ? -1 : 1) })
    const { error } = was.on
      ? await db.from('post_likes').delete().eq('post', post.id).eq('person', me.id)
      : await db.from('post_likes').insert({ post: post.id })
    if (error) { setLike(was); onError(error) }
  }

  async function remove() {
    if (!confirm('Xóa bài đăng này? Không lấy lại được.')) return
    const { error } = await db.from('posts').delete().eq('id', post.id)
    if (error) return onError(error)
    removePhotos(post.photos)
    onChanged()
  }

  return (
    <article className="card post">
      <header>
        <Avatar {...owner} />
        <div><a href={`#u/${owner.id}`}><b>{owner.name}</b></a><time dateTime={post.created_at}>{longDate(post.created_at)}</time></div>
        {mine ? <button className="link" onClick={remove}>Xóa</button> : (
          <Report title="Báo cáo bài đăng" target={{ reporter: me.id, reported: owner.id, post: post.id }} onToast={onToast} onError={onError}>Bài này có vấn đề gì?</Report>
        )}
      </header>
      {post.body && <p>{post.body}</p>}
      {post.photos.length > 0 && (
        <div className={`grid n${post.photos.length}`}>
          {post.photos.map((path, i) => <Thumb key={path} path={path} label={`Xem ảnh ${i + 1} của bài đăng`} onClick={() => onView(post.photos, i, owner.name)} />)}
        </div>
      )}
      <div className="react">
        <button className="like" aria-pressed={like.on} aria-label={`Thả tim, ${like.n} lượt`} onClick={toggle}><PlainHeart />{like.n > 0 && like.n}</button>
        <button className="like" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="chat" />{count > 0 ? `${count} bình luận` : 'Bình luận'}</button>
      </div>
      {open && <Comments post={post.id} me={me} mine={mine} onCount={(step) => setCount((n) => n + step)} onToast={onToast} onError={onError} />}
    </article>
  )
}

/** Bài của một người, hoặc bảng feed khi không có owner, hoặc một bài khi có only. */
export function Posts({ owner, only, me, ...shared }: { owner?: Person; only?: number; me: Person } & Shared) {
  const { mine, onError } = shared
  const ownerId = owner?.id
  const [posts, setPosts] = useState<(Post | FeedPost)[]>()
  const [more, setMore] = useState(false)
  const load = useCallback(async (before?: number) => {
    const { data, error } = ownerId
      ? await db.rpc('get_posts', { peer: ownerId, before: before ?? null })
      : await db.rpc('get_feed', { before: before ?? null, only_post: only ?? null })
    if (error) return onError(error)
    setMore(data.length === PAGE)
    setPosts((old) => (before ? [...(old ?? []), ...data] : data))
  }, [ownerId, only, onError])
  useEffect(() => { load() }, [load])
  return (
    <>
      {mine && <Composer me={me} onPosted={load} onToast={shared.onToast} onError={onError} />}
      {posts?.map((p) => {
        const author = 'author' in p ? { id: p.author, name: p.name, avatar: p.avatar } : owner!
        return <PostCard key={p.id} post={p} owner={author} me={me} {...shared} mine={author.id === me.id} expanded={!!only} onChanged={() => setPosts(posts.filter((x) => x.id !== p.id))} />
      })}
      {only && posts?.length === 0 && <p className="card small">Bài này đã bị xóa hoặc bạn không xem được.</p>}
      {!owner && !only && posts?.length === 0 && <p className="card small"><span>Chưa có bài nào. <a href="#ban-be">Tìm và kết bạn</a> để thấy bài của họ ở đây.</span></p>}
      {owner && posts?.length === 0 && <p className="card small">{mine ? 'Bạn chưa có bài đăng nào. Viết bài đầu tiên ở trên nhé.' : `${owner.name} chưa có bài đăng nào.`}</p>}
      {more && <button className="secondary" onClick={() => load(posts!.at(-1)!.id)}>Xem bài cũ hơn</button>}
    </>
  )
}

function Albums({ owner, mine, onView, onError }: { owner: Person } & Shared) {
  const [albums, setAlbums] = useState<Album[]>()
  const [posted, setPosted] = useState<string[]>([])
  const [openId, setOpenId] = useState<number>()
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    const [a, p] = await Promise.all([
      db.from('albums').select('id, name, album_photos(id, path)').eq('owner', owner.id).order('id', { ascending: false }).order('id', { referencedTable: 'album_photos' }),
      db.from('posts').select('photos').eq('author', owner.id).neq('photos', '{}').order('id', { ascending: false }).limit(30),
    ])
    if (a.error || p.error) return onError(a.error ?? p.error)
    setAlbums(a.data)
    setPosted(p.data.flatMap((x) => x.photos))
  }, [owner.id, onError])
  useEffect(() => { load() }, [load])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    try { await action() } catch (e) { onError(e) }
    await load()
    setBusy(false)
  }

  const create = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    run(async () => {
      const { data, error } = await db.from('albums').insert({ name: String(new FormData(form).get('name')).trim() }).select('id').single()
      if (error) throw error
      form.reset()
      setOpenId(data.id)
    })
  }

  const add = (album: Album, files: File[]) => run(async () => {
    for (const file of files) {
      const path = await uploadPhoto(owner.id, file)
      const { error } = await db.from('album_photos').insert({ album: album.id, path })
      if (error) { removePhotos([path]); throw error }
    }
  })

  const removeAlbum = (album: Album) => confirm(`Xóa album "${album.name}" và mọi ảnh trong đó? Không lấy lại được.`) && run(async () => {
    const { error } = await db.from('albums').delete().eq('id', album.id)
    if (error) throw error
    await removePhotos(album.album_photos.map((p) => p.path))
    setOpenId(undefined)
  })

  const removeOne = (photo: { id: number; path: string }) => confirm('Xóa ảnh này? Không lấy lại được.') && run(async () => {
    const { error } = await db.from('album_photos').delete().eq('id', photo.id)
    if (error) throw error
    await removePhotos([photo.path])
  })

  const open = albums?.find((a) => a.id === openId)
  if (open) {
    const paths = open.album_photos.map((p) => p.path)
    return (
      <section className="card">
        <header className="bar">
          <button className="icon" aria-label="Quay lại các album" onClick={() => setOpenId(undefined)}><Icon name="back" /></button>
          <h2>{open.name}</h2>
          {mine && <PickPhoto label="Thêm ảnh vào album" multiple className="primary" disabled={busy} onPick={(files) => add(open, files)}>{busy ? 'Đang lưu' : 'Thêm ảnh'}</PickPhoto>}
        </header>
        {paths.length === 0 && <p className="small">Album chưa có ảnh nào.</p>}
        <div className="grid">
          {open.album_photos.map((p, i) => (
            <div key={p.id} className="thumb">
              <Thumb path={p.path} label={`Xem ảnh ${i + 1}`} onClick={() => onView(paths, i, owner.name)} />
              {mine && <button className="icon round" aria-label={`Xóa ảnh ${i + 1}`} disabled={busy} onClick={() => removeOne(p)}><Icon name="close" size={18} /></button>}
            </div>
          ))}
        </div>
        {mine && <button className="link" disabled={busy} onClick={() => removeAlbum(open)}>Xóa album</button>}
      </section>
    )
  }
  return (
    <>
      <section className="card">
        <h2>Album</h2>
        {mine && (
          <form className="new-album" onSubmit={create}>
            <input name="name" aria-label="Tên album mới" placeholder="Tên album mới" required maxLength={60} pattern=".*\S.*" />
            <button className="primary" disabled={busy}>Tạo album</button>
          </form>
        )}
        {albums?.length === 0 && <p className="small">Chưa có album nào.</p>}
        <div className="grid">
          {albums?.map((a) => (
            <div key={a.id} className="album">
              <Thumb path={a.album_photos[0]?.path ?? ''} label={`Mở album ${a.name}`} onClick={() => setOpenId(a.id)} />
              <b>{a.name}</b><small>{a.album_photos.length} ảnh</small>
            </div>
          ))}
        </div>
      </section>
      {posted.length > 0 && (
        <section className="card">
          <h2>Ảnh trong bài đăng</h2>
          <div className="grid">{posted.map((path, i) => <Thumb key={path} path={path} label={`Xem ảnh ${i + 1}`} onClick={() => onView(posted, i, owner.name)} />)}</div>
        </section>
      )}
    </>
  )
}

function Info({ p, mine, onSaved, onError }: { p: Profile; mine: boolean; onSaved: (p: Profile) => void; onError: (e: unknown) => void }) {
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const facts = [
    ['Giới tính', genders[p.gender]],
    ['Năm sinh', p.birth_year],
    ['Nơi ở', p.city],
    ['Công việc', p.job],
    ['Sở thích', p.hobbies],
  ].filter(([, value]) => value)

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const text = (key: string) => String(form.get(key)).trim()
    const next = {
      bio: text('bio'), gender: text('gender'), birth_year: Number(text('birth_year')) || null,
      city: text('city'), job: text('job'), hobbies: text('hobbies'),
    }
    setBusy(true)
    const { error } = await db.from('profiles').update(next).eq('id', p.id)
    setBusy(false)
    if (error) return onError(error)
    onSaved({ ...p, ...next })
    setEditing(false)
  }

  if (editing) return (
    <form className="card stack" onSubmit={save}>
      <h2>Sửa giới thiệu</h2>
      <label>Giới thiệu<textarea name="bio" defaultValue={p.bio} maxLength={300} rows={3} /></label>
      <div className="pair">
        <label>Giới tính
          <select name="gender" defaultValue={p.gender}>
            <option value="">Không ghi</option>
            {Object.entries(genders).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Năm sinh<input name="birth_year" type="number" inputMode="numeric" min={1900} max={new Date().getFullYear() - 18} defaultValue={p.birth_year ?? ''} /></label>
      </div>
      <label>Nơi ở<input name="city" defaultValue={p.city} maxLength={60} /></label>
      <label>Công việc<input name="job" defaultValue={p.job} maxLength={60} /></label>
      <label>Sở thích<input name="hobbies" defaultValue={p.hobbies} maxLength={200} /></label>
      <p className="small">Ô nào không muốn ghi thì để trống. Tên hiển thị không đổi được sau khi đăng ký.</p>
      <button className="primary" disabled={busy}>Lưu</button>
      <button type="button" className="secondary" disabled={busy} onClick={() => setEditing(false)}>Hủy</button>
    </form>
  )
  return (
    <section className="card">
      <h2>Giới thiệu</h2>
      {facts.length > 0
        ? <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        : <p className="small">Chưa có thông tin nào.</p>}
      {mine && <button className="secondary" onClick={() => setEditing(true)}>Sửa giới thiệu</button>}
    </section>
  )
}

const tabs = { posts: 'Bài đăng', photos: 'Ảnh', info: 'Giới thiệu' }

export function ProfilePage({ id, me, friends, onMe, onBack, onChat, onFriends, onToast, onError }: {
  id: string; me: Person; friends?: Friend[]; onFriends: () => Promise<void>; onMe: (p: Person) => void; onBack: () => void; onChat: (p: Person) => void
} & Notify) {
  const mine = id === me.id
  const [p, setP] = useState<Profile | null>()
  const [tab, setTab] = useState<keyof typeof tabs>('posts')
  const [view, setView] = useState<Photos>()
  const [settings, setSettings] = useState(false)
  const [busy, setBusy] = useState(false)
  const cover = usePhoto('profile', p?.cover ?? '')

  useEffect(() => {
    // Không có dữ liệu nghĩa là không được xem, ví dụ khi hai bên chặn nhau.
    db.rpc('get_profile', { peer: id }).maybeSingle().then(({ data, error }) => { if (error) onError(error); setP(data as Profile | null) })
  }, [id, onError])

  async function change(key: 'avatar' | 'cover', file?: File) {
    if (!file || !p) return
    setBusy(true)
    try {
      const path = await uploadPhoto(me.id, file, key === 'avatar' ? 512 : 1600)
      const { error } = await db.from('profiles').update({ [key]: path }).eq('id', me.id)
      if (error) { removePhotos([path]); throw error }
      removePhotos(p[key] ? [p[key]] : [])
      setP({ ...p, [key]: path })
      if (key === 'avatar') onMe({ ...me, avatar: path })
    } catch (e) { onError(e) }
    setBusy(false)
  }

  const shared = { mine, onToast, onError, onView: (photos: string[], at: number, name: string) => setView({ photos, at, name }) }
  return (
    <div className="page">
      <header className="top">
        <button className="icon" aria-label="Quay lại" onClick={onBack}><Icon name="back" /></button>
        <b>{p?.name ?? 'Trang cá nhân'}</b>
        {mine && <button onClick={() => setSettings(true)}>Cài đặt</button>}
      </header>
      <main>
        {!p ? <p className="card" role="status">{p === null ? 'Không xem được trang cá nhân này.' : 'Đang tải'}</p> : (
          <>
            <section className="hero">
              <div className="cover">
                {cover && <img src={cover} alt={`Ảnh bìa của ${p.name}`} width="1600" height="600" />}
                {mine && <PickPhoto label="Đổi ảnh bìa" className="secondary" disabled={busy} onPick={([f]) => change('cover', f)}><Icon name="camera" size={20} />Ảnh bìa</PickPhoto>}
              </div>
              <div className="face">
                <Avatar {...p} />
                {mine && <PickPhoto label="Đổi ảnh đại diện" className="icon round" disabled={busy} onPick={([f]) => change('avatar', f)}><Icon name="camera" size={20} /></PickPhoto>}
              </div>
              <h1>{p.name}</h1>
              {p.bio && <p>{p.bio}</p>}
              {!mine && (
                <div className="actions">
                  <button className="primary" onClick={() => onChat({ id: p.id, name: p.name, avatar: p.avatar })}>Nhắn tin</button>
                  <FriendButtons peer={p} friends={friends} onChanged={onFriends} onError={onError} />
                </div>
              )}
              <div className="tabbar">
                {Object.entries(tabs).map(([key, label]) => <button key={key} aria-pressed={tab === key} onClick={() => setTab(key as typeof tab)}>{label}</button>)}
              </div>
            </section>
            {tab === 'posts' && <Posts owner={p} me={me} {...shared} />}
            {tab === 'photos' && <Albums owner={p} {...shared} />}
            {tab === 'info' && <Info p={p} mine={mine} onSaved={setP} onError={onError} />}
          </>
        )}
      </main>
      {view && <Viewer {...view} onClose={() => setView(undefined)} />}
      {settings && <Account me={me} onClose={() => setSettings(false)} />}
    </div>
  )
}
