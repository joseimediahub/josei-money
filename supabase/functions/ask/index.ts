// "Ask" assistant and "Suggest budgets", powered by Claude.
// Your Anthropic API key stays here on Supabase, never on your phone:
//   supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
//   supabase functions deploy ask
// Only a signed-in person can call it. Supabase's own JWT check also lets the public anon key through
// (it is a valid token too, and it sits in the web page), so the login is checked again below.
// Optional: limit it to your own account with  supabase secrets set ASK_EMAILS=you@example.com
import { createClient } from 'npm:@supabase/supabase-js@2';

const KEY = Deno.env.get('ANTHROPIC_API_KEY');
const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!);
const ALLOWED = (Deno.env.get('ASK_EMAILS') ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean);
const MODEL = Deno.env.get('ANTHROPIC_MODEL') ?? 'claude-sonnet-5-5';

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!KEY) return reply(500, { error: 'ANTHROPIC_API_KEY is not set on Supabase' });
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const { data: who } = await auth.auth.getUser(jwt);
  if (!who?.user) return reply(401, { error: 'Please sign in again.' });
  if (ALLOWED.length && !ALLOWED.includes(String(who.user.email ?? '').toLowerCase())) return reply(403, { error: 'This account cannot use Ask.' });
  let body: { mode?: string; prompt?: string };
  try { body = await req.json(); } catch { return reply(400, { error: 'Bad request' }); }
  const prompt = String(body.prompt ?? '').slice(0, 60000);
  if (!prompt) return reply(400, { error: 'Empty question' });

  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 900, messages: [{ role: 'user', content: prompt }] }),
  });
  if (r.status === 429) return reply(429, { error: 'rate limited' });
  if (!r.ok) {
    let why = '';
    try { const e = await r.json(); why = String(e?.error?.message ?? '').slice(0, 300); } catch { /* ignore */ }
    return reply(502, { error: 'Claude API error ' + r.status + (why ? ': ' + why : '') });
  }
  const out = await r.json();
  const text = (out.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('').trim();

  if (body.mode === 'json') {
    const m = text.match(/\{[\s\S]*\}/);
    try { return reply(200, { json: m ? JSON.parse(m[0]) : null }); } catch { return reply(200, { json: null }); }
  }
  return reply(200, { text });
});
