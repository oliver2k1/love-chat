// Trả thông tin đăng nhập trạm chuyển tiếp cuộc gọi (Metered TURN).
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
  // Tự kiểm tra đăng nhập: cổng Supabase cho qua cả yêu cầu chỉ có khóa công khai.
  const user = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
    headers: { Authorization: req.headers.get('Authorization') ?? '', apikey: Deno.env.get('SUPABASE_ANON_KEY')! },
  })
  if (!user.ok) return new Response(JSON.stringify({ error: 'not_signed_in' }), { status: 401, headers })
  const res = await fetch(
    `https://${Deno.env.get('METERED_APP')}.metered.live/api/v1/turn/credentials?apiKey=${Deno.env.get('METERED_API_KEY')}`,
  ).catch(() => null)
  if (!res?.ok) return new Response(JSON.stringify({ error: 'turn_unavailable' }), { status: 502, headers })
  // shortcut: mật khẩu trạm không tự hết hạn, đổi sang loại có hạn khi mở cho nhiều người dùng.
  return new Response(JSON.stringify({ iceServers: await res.json() }), { headers })
})
