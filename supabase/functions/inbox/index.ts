// Receives MoMo / Access Bank SMS alerts from the iPhone Shortcuts automation.
// POST { "text": "<the SMS>" } with header  x-inbox-key: <key from the app's Settings>
// Deploy WITHOUT JWT checks (the Shortcut has no login):
//   supabase functions deploy inbox --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

Deno.serve(async req => {
  if (req.method !== 'POST') return reply(405, { error: 'POST only' });
  const key = req.headers.get('x-inbox-key') ?? '';
  if (!/^jm_[0-9a-f]{48}$/.test(key)) return reply(401, { error: 'Missing or bad key' });

  const { data: owner } = await admin.from('inbox_keys').select('user_id').eq('key_hash', await sha256(key)).maybeSingle();
  if (!owner) return reply(401, { error: 'Unknown key. Make a new one in the app Settings.' });

  let text = '';
  try {
    const ct = req.headers.get('content-type') ?? '';
    if (ct.includes('application/json')) text = String((await req.json()).text ?? '');
    else if (ct.includes('form')) text = String((await req.formData()).get('text') ?? '');
    else text = await req.text();
  } catch { return reply(400, { error: 'Could not read the message' }); }
  text = text.trim().slice(0, 2000);
  if (text.length < 10) return reply(400, { error: 'Message is empty' });

  // Keep it tidy: at most 200 unconfirmed messages waiting.
  const { count } = await admin.from('inbox').select('id', { count: 'exact', head: true }).eq('user_id', owner.user_id).eq('processed', false);
  if ((count ?? 0) >= 200) return reply(429, { error: 'Inbox full. Open the app and add your alerts.' });

  const { error } = await admin.from('inbox').insert({ user_id: owner.user_id, text });
  if (error) return reply(500, { error: 'Could not save' });
  return reply(200, { ok: true });
});
