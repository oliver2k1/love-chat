// Cấp quyền tạm thời dùng trạm chuyển tiếp cuộc gọi (Cloudflare TURN). Supabase đã kiểm tra đăng nhập trước khi vào đây.
const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Content-Type': 'application/json',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers })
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
