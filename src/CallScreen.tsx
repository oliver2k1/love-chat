import { useEffect, useRef } from 'react'
import type { Call } from './call'
import { clock } from './supabase'
import { Heart, Icon, initial } from './ui'

const status = { in: 'Đang gọi cho bạn', out: 'Đang đổ chuông', joining: 'Đang kết nối' }

export function CallScreen({ call, myName, onAnswer, onMute, onHangUp }: { call: Call; myName: string; onAnswer: () => void; onMute: () => void; onHangUp: () => void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => { box.current?.showModal() }, [])
  return (
    <dialog className="call" ref={box} aria-label="Cuộc gọi thoại" onCancel={(e) => e.preventDefault()}>
      <header>
        <h2>{call.peer.name}</h2>
        <p role={call.phase === 'on' ? undefined : 'status'}>{call.phase === 'on' ? clock(call.seconds) : status[call.phase]}</p>
      </header>
      <Heart
        left={<text x="-76" y="-163" textAnchor="middle">{initial(myName)}</text>}
        right={<text x="76" y="-163" textAnchor="middle">{initial(call.peer.name)}</text>}
      />
      <footer>
        {call.phase === 'in' ? (
          <>
            <button onClick={onHangUp}><span className="dark"><Icon name="close" size={30} /></span>Từ chối</button>
            <button onClick={onAnswer}><span className="light"><Icon name="phone" size={30} /></span>Nghe</button>
          </>
        ) : (
          <>
            <button onClick={onMute} aria-pressed={call.muted}><span className={call.muted ? 'light' : ''}><Icon name={call.muted ? 'micOff' : 'mic'} size={30} /></span>{call.muted ? 'Bật tiếng' : 'Tắt tiếng'}</button>
            <button onClick={onHangUp}><span className="dark"><Icon name="hangup" size={30} /></span>Kết thúc</button>
          </>
        )}
      </footer>
    </dialog>
  )
}
