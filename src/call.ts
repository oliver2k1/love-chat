import { useEffect, useRef, useState } from 'react'
import { db, type Person } from './supabase'

export type Signal = { sender: string; call_id: string; kind: 'offer' | 'answer' | 'end'; sdp: string; created_at: string }
export type Call = { id: string; peer: Person; phase: 'out' | 'in' | 'joining' | 'on'; seconds: number; muted: boolean }
type Live = { call: Call; caller: boolean; offer?: string; pc?: RTCPeerConnection; mic?: MediaStream; timer?: ReturnType<typeof setTimeout>; since?: number }

const RING_MS = 40_000

async function iceServers(): Promise<RTCIceServer[]> {
  // Không có trạm chuyển tiếp thì vẫn gọi được khi hai máy nối thẳng được với nhau.
  const timeout = new Promise<null>((r) => setTimeout(r, 4000, null))
  const reply = await Promise.race([db.functions.invoke('turn', { method: 'POST' }), timeout])
  return reply?.data?.iceServers ?? [{ urls: 'stun:stun.cloudflare.com:3478' }]
}

/** Chờ máy tìm xong các đường nối, tối đa 3 giây, để gửi tất cả trong một tín hiệu. */
function gathered(pc: RTCPeerConnection) {
  return new Promise<void>((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve()
    setTimeout(resolve, 3000)
    pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && resolve())
  })
}

function startRinging() {
  const ctx = new AudioContext()
  const beep = () => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    gain.gain.value = 0.08
    osc.frequency.value = 520
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.8)
  }
  beep()
  const timer = setInterval(beep, 2400)
  return () => { clearInterval(timer); ctx.close() }
}

export function useCall(me: Person, onError: (e: unknown) => void, onLogged: (peer: Person, seconds: number) => void) {
  const [call, setCall] = useState<Call | null>(null)
  const audio = useRef<HTMLAudioElement>(null)
  // Phần nằm ngoài React: kết nối, micro và trạng thái mới nhất cho các hàm gọi lại.
  const live = useRef<Live | null>(null)

  const update = (patch: Partial<Call>) => {
    if (!live.current) return
    live.current.call = { ...live.current.call, ...patch }
    setCall(live.current.call)
  }

  const signal = async (peer: string, call_id: string, kind: Signal['kind'], sdp = '') => {
    const { error } = await db.from('call_signals').insert({ sender: me.id, recipient: peer, call_id, kind, sdp })
    if (error) throw error
  }

  function finish(tellPeer: boolean) {
    const l = live.current
    if (!l) return
    live.current = null
    setCall(null)
    clearTimeout(l.timer)
    l.pc?.close()
    l.mic?.getTracks().forEach((t) => t.stop())
    if (tellPeer) signal(l.call.peer.id, l.call.id, 'end').catch(() => {})
    // Chỉ người gọi ghi lại cuộc gọi, để không bị ghi hai lần.
    if (l.caller) onLogged(l.call.peer, l.since ? Math.max(1, Math.round((Date.now() - l.since) / 1000)) : 0)
  }

  /** Mở micro và kết nối. Trả về null nếu cuộc gọi đã kết thúc trong lúc chờ. */
  async function open() {
    const l = live.current!
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true })
    const servers = await iceServers()
    if (live.current !== l) { mic.getTracks().forEach((t) => t.stop()); return null }
    const pc = new RTCPeerConnection({ iceServers: servers })
    l.mic = mic
    l.pc = pc
    mic.getTracks().forEach((t) => pc.addTrack(t, mic))
    pc.ontrack = (e) => { if (audio.current) { audio.current.srcObject = e.streams[0]; audio.current.play().catch(() => {}) } }
    pc.onconnectionstatechange = () => {
      if (live.current !== l) return
      if (pc.connectionState === 'connected' && !l.since) {
        clearTimeout(l.timer)
        l.since = Date.now()
        update({ phase: 'on' })
      }
      if (pc.connectionState === 'failed') finish(true)
    }
    return pc
  }

  async function start(peer: Person) {
    if (live.current) return
    const next: Call = { id: crypto.randomUUID(), peer, phase: 'out', seconds: 0, muted: false }
    const l: Live = { call: next, caller: true }
    live.current = l
    setCall(next)
    try {
      const pc = await open()
      if (!pc) return
      await pc.setLocalDescription(await pc.createOffer())
      await gathered(pc)
      if (live.current !== l) return
      await signal(peer.id, next.id, 'offer', pc.localDescription!.sdp)
      l.timer = setTimeout(() => finish(true), RING_MS)
    } catch (e) {
      if (Object.is(live.current, l)) { l.caller = false; finish(false); onError(e) }
    }
  }

  async function answer() {
    const l = live.current
    if (!l?.offer || l.call.phase !== 'in') return
    update({ phase: 'joining' })
    clearTimeout(l.timer)
    try {
      const pc = await open()
      if (!pc) return
      await pc.setRemoteDescription({ type: 'offer', sdp: l.offer })
      await pc.setLocalDescription(await pc.createAnswer())
      await gathered(pc)
      if (live.current !== l) return
      await signal(l.call.peer.id, l.call.id, 'answer', pc.localDescription!.sdp)
      l.timer = setTimeout(() => finish(true), 20_000)
    } catch (e) {
      if (live.current === l) { finish(true); onError(e) }
    }
  }

  async function receive(s: Signal, findPeer: (id: string) => Promise<Person | undefined>) {
    if (s.kind === 'offer') {
      if (Date.now() - Date.parse(s.created_at) > RING_MS) return
      const peer = await findPeer(s.sender)
      if (!peer) return
      if (live.current) return void signal(s.sender, s.call_id, 'end').catch(() => {})
      const next: Call = { id: s.call_id, peer, phase: 'in', seconds: 0, muted: false }
      live.current = { call: next, caller: false, offer: s.sdp, timer: setTimeout(() => finish(false), RING_MS) }
      setCall(next)
      return
    }
    const l = live.current
    if (!l || l.call.id !== s.call_id || l.call.peer.id !== s.sender) return
    if (s.kind === 'end') return finish(false)
    try {
      if (l.caller && l.pc?.signalingState === 'have-local-offer') {
        clearTimeout(l.timer)
        l.timer = setTimeout(() => finish(true), 20_000)
        await l.pc.setRemoteDescription({ type: 'answer', sdp: s.sdp })
      }
    } catch (e) {
      finish(true)
      onError(e)
    }
  }

  const phase = call?.phase
  useEffect(() => {
    if (phase === 'on') {
      const timer = setInterval(() => live.current?.since && update({ seconds: Math.floor((Date.now() - live.current.since) / 1000) }), 500)
      return () => clearInterval(timer)
    }
    if (phase === 'in' || phase === 'out') return startRinging()
  }, [phase])

  useEffect(() => {
    // Đóng tab giữa cuộc gọi: ngắt kết nối, máy kia tự kết thúc.
    const leave = () => finish(true)
    addEventListener('pagehide', leave)
    return () => { removeEventListener('pagehide', leave); leave() }
  }, [])

  const mute = () => {
    const l = live.current
    if (!l) return
    l.mic?.getAudioTracks().forEach((t) => (t.enabled = l.call.muted))
    update({ muted: !l.call.muted })
  }

  return { call, audio, start, answer, receive, mute, hangUp: () => finish(true) }
}
