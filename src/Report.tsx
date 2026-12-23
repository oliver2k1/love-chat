import { useRef, type FormEvent, type ReactNode } from 'react'
import { db } from './supabase'

/** Nút Báo cáo và hộp ghi lý do. target: người, bài hoặc bình luận bị báo cáo. */
export function Report({ title, label, children, target, onToast, onError }: {
  title: string; label?: string; children: ReactNode; target: { reporter: string; reported: string; post: number; comment?: number }
  onToast: (text: string) => void; onError: (e: unknown) => void
}) {
  const box = useRef<HTMLDialogElement>(null)

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const { error } = await db.from('reports').insert({ ...target, reason: new FormData(form).get('reason') })
    if (error) return onError(error)
    form.reset()
    box.current?.close()
    onToast('Đã gửi báo cáo. Cảm ơn bạn.')
  }

  return (
    <>
      <button className="link" aria-label={label} onClick={() => box.current?.showModal()}>Báo cáo</button>
      <dialog ref={box} aria-label={title}>
        <form onSubmit={send}>
          <h2>{title}</h2>
          <label>{children}<textarea name="reason" required maxLength={1000} rows={4} /></label>
          <button className="primary">Gửi báo cáo</button>
          <button type="button" className="secondary" onClick={() => box.current?.close()}>Hủy</button>
        </form>
      </dialog>
    </>
  )
}
