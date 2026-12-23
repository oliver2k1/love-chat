import { useEffect, useState } from 'react'
import { Icon } from './ui'

// Chrome và Edge gửi sự kiện này khi web cài được. Nó có thể đến trước khi giao diện dựng xong, nên phải nghe ngay từ đầu.
type InstallEvent = Event & { prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }> }
let ready: InstallEvent | undefined
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ready = e as InstallEvent; dispatchEvent(new Event('install-change')) })
addEventListener('appinstalled', () => { ready = undefined; dispatchEvent(new Event('install-change')) })

const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
// iPad tự nhận là máy Mac, nhưng máy Mac không có màn hình cảm ứng.
const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const HIDDEN = 'an-goi-y-cai-app'

/** Gợi ý cài lên màn hình chính. closable: có nút tắt, tắt rồi thì không hiện lại ở chỗ đó. */
export function Install({ closable }: { closable?: boolean }) {
  const [prompt, setPrompt] = useState(ready)
  const [hidden, setHidden] = useState(() => !!closable && !!localStorage.getItem(HIDDEN))
  useEffect(() => {
    const sync = () => setPrompt(ready)
    sync()
    addEventListener('install-change', sync)
    return () => removeEventListener('install-change', sync)
  }, [])

  if (hidden || installed() || (closable && !prompt && !apple)) return null
  return (
    <section className="install" aria-label="Cài Love Chat">
      <div>
        <b>Cài Love Chat lên máy</b>
        <p>{prompt ? 'Mở như một app, không cần cửa hàng ứng dụng.'
          : apple ? 'Trong Safari, bấm nút Chia sẻ (hoặc dấu ba chấm rồi Chia sẻ), chọn Thêm vào MH chính. Lần đầu mở app, bạn cần đăng nhập lại.'
          : 'Mở menu của trình duyệt, chọn Cài đặt ứng dụng hoặc Thêm vào màn hình chính.'}</p>
      </div>
      {prompt && <button className="primary" onClick={async () => { await prompt.prompt(); ready = undefined; setPrompt(undefined) }}>Cài</button>}
      {closable && <button className="icon" aria-label="Ẩn gợi ý cài app" onClick={() => { localStorage.setItem(HIDDEN, '1'); setHidden(true) }}><Icon name="close" size={20} /></button>}
    </section>
  )
}
