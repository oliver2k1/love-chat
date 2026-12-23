// Cấp quyền tạm thời dùng trạm chuyển tiếp cuộc gọi (Cloudflare TURN).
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
    `https://rtc.live.cloudflare.com/v1/turn/keys/${Deno.env.get('TURN_KEY_ID')}/credentials/generate-ice-servers`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('TURN_KEY_API_TOKEN')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: 7200 }),
    },
  )
  if (!res.ok) return new Response(JSON.stringify({ error: 'turn_unavailable' }), { status: 502, headers })
  return new Response(await res.text(), { headers })
})
