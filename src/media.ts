import { useEffect, useState } from 'react'
import { db } from './supabase'

/** Thu nhỏ ảnh trước khi gửi. Việc vẽ lại cũng bỏ luôn vị trí chụp lưu trong ảnh. */
export async function shrink(file: File, max = 1600) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  return new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('image'))), 'image/jpeg', 0.85))
}

/** Đưa ảnh lên kho của trang cá nhân, trả về đường dẫn trong kho. */
export async function uploadPhoto(owner: string, file: File, max?: number) {
  const path = `${owner}/${crypto.randomUUID()}.jpg`
  const { error } = await db.storage.from('profile').upload(path, await shrink(file, max), { contentType: 'image/jpeg' })
  if (error) throw error
  return path
}

export async function removePhotos(paths: string[]) {
  if (paths.length) await db.storage.from('profile').remove(paths)
}

// Đường dẫn tạm sống 1 giờ, dùng lại trong 50 phút để không phải xin lại cho từng ảnh.
const cache = new Map<string, { at: number; url: Promise<string> }>()
export function usePhoto(bucket: 'photos' | 'profile', path: string) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let stale = false
    setUrl('')
    if (!path) return
    const key = `${bucket}/${path}`
    let hit = cache.get(key)
    if (!hit || Date.now() - hit.at > 3_000_000) {
      hit = { at: Date.now(), url: db.storage.from(bucket).createSignedUrl(path, 3600).then(({ data }) => { if (!data) cache.delete(key); return data?.signedUrl ?? '' }) }
      cache.set(key, hit)
    }
    hit.url.then((next) => { if (!stale) setUrl(next) })
    return () => { stale = true }
  }, [bucket, path])
  return url
}
