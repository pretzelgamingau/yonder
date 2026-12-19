/* Yonder AI relay: a Cloudflare Worker that sits between the app and Claude.

   The Claude key lives only here, as the secret ANTHROPIC_API_KEY. Phones never see it.
   Before anything reaches Claude, each request must:
     1. carry a real Yonder sign-in (a Firebase ID token, checked against Google's keys),
     2. come from a phone the owner has let in with a guest code (while Yonder is invite-only),
     3. come from a phone that has joined a trip that exists (or, with a smaller allowance, from a phone
        still choosing where to go),
     4. fit within that phone's daily allowance and the overall daily allowance.
   Every request uses Claude Haiku 5.5 with a capped answer length, whatever the phone asks for.

   Settings (Cloudflare: Worker > Settings > Variables and Secrets):
     ANTHROPIC_API_KEY  secret, required
     PHONE_DAILY        requests per phone per day (default 40)
     ALL_DAILY          requests for everyone together per day (default 300)
     NOTRIP_DAILY       requests per phone per day before it has joined a trip, such as choosing where to go (default 10)
   A request that searches the web counts as SEARCH_WEIGHT requests (default 5), since searches cost more.
   Binding (Worker > Settings > Bindings): a KV namespace bound as CAPS, which keeps the daily counts. */

const PROJECT = 'yonder-b82f5';
const MODEL = 'claude-haiku-5-5';
const MAX_TOKENS = 8192;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ORIGINS = ['https://goyonder.page', 'https://www.goyonder.page', 'https://pretzelgamingau.github.io'];
const FIRESTORE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '';
    const cors = corsHeaders(origin, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const url = new URL(req.url);
    try {
      if (url.pathname === '/status' && req.method === 'GET') return await status(req, env, cors);
      if (url.pathname === '/ai' && req.method === 'POST') return await ai(req, env, cors);
      return json({ error: 'not_found' }, 404, cors);
    } catch (e) {
      if (e instanceof Refusal) return json({ error: e.code, message: e.message }, e.status, cors);
      return json({ error: 'relay_error', message: 'Something went wrong in the relay.' }, 500, cors);
    }
  }
};

class Refusal extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

function corsHeaders(origin, env) {
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) && env.ALLOW_LOCAL === '1';
  const ok = ORIGINS.includes(origin) || local;
  return {
    'Access-Control-Allow-Origin': ok ? origin : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin'
  };
}
function json(obj, status, cors) {
  return new Response(JSON.stringify(obj), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

/* ---------- 1. sign-in ---------- */
let jwks = null, jwksUntil = 0;
async function googleKeys() {
  if (jwks && Date.now() < jwksUntil) return jwks;
  const r = await fetch(JWKS_URL);
  if (!r.ok) throw new Refusal(503, 'auth_unavailable', 'Sign-in could not be checked. Try again shortly.');
  const m = /max-age=(\d+)/.exec(r.headers.get('Cache-Control') || '');
  jwks = (await r.json()).keys; jwksUntil = Date.now() + (m ? +m[1] : 3600) * 1000;
  return jwks;
}
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function signedIn(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('Authorization') || '');
  if (!m) throw new Refusal(401, 'signed_out', 'Open Yonder and try again.');
  const token = m[1], parts = token.split('.');
  if (parts.length !== 3) throw new Refusal(401, 'bad_token', 'Open Yonder and try again.');
  let head, body;
  try { head = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); body = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); }
  catch (e) { throw new Refusal(401, 'bad_token', 'Open Yonder and try again.'); }
  const now = Math.floor(Date.now() / 1000);
  if (head.alg !== 'RS256' || body.aud !== PROJECT || body.iss !== 'https://securetoken.google.com/' + PROJECT
      || !body.sub || body.exp < now || body.iat > now + 300) throw new Refusal(401, 'bad_token', 'Open Yonder and try again.');
  const jwk = (await googleKeys()).find(k => k.kid === head.kid);
  if (!jwk) throw new Refusal(401, 'bad_token', 'Open Yonder and try again.');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const good = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!good) throw new Refusal(401, 'bad_token', 'Open Yonder and try again.');
  return { uid: body.sub, token };
}

/* ---------- 2. let in ----------
   Asks the database, as this phone, for a spot that the rules open only to phones with a guest code
   that is still on. "Not found" means the phone may read it, so it is in; "not allowed" means it is not. */
async function letIn(env, who) {
  const r = await fetch(`${env.FIRESTORE_URL || FIRESTORE}/data/users/${who.uid}/gate`, { headers: { Authorization: 'Bearer ' + who.token } });
  if (r.status === 200 || r.status === 404) return;
  if (r.status === 403) throw new Refusal(403, 'not_invited', 'Yonder is invite-only for now. Ask the person who invited you for a guest code.');
  throw new Refusal(503, 'check_unavailable', 'Could not check this phone. Try again shortly.');
}

/* ---------- 3. on a trip ---------- */
async function onTrip(env, code, who) {
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{6,64}$/.test(code)) throw new Refusal(403, 'no_trip', 'AI help works inside a shared trip.');
  const base = `${env.FIRESTORE_URL || FIRESTORE}/t/${code}`;
  const h = { Authorization: 'Bearer ' + who.token };
  const [m, t] = await Promise.all([fetch(`${base}/m/${who.uid}?mask.fieldPaths=at`, { headers: h }), fetch(`${base}/p/trip?mask.fieldPaths=at`, { headers: h })]);
  if (m.status === 200 && t.status === 200) return;
  if (m.status === 404 || t.status === 404) throw new Refusal(403, 'no_trip', 'AI help works inside a shared trip that you have joined.');
  throw new Refusal(503, 'check_unavailable', 'Could not check the trip. Try again shortly.');
}

/* ---------- 4. daily allowances ---------- */
function day() { return new Date().toISOString().slice(0, 10); }
function limits(env) {
  return { phone: +(env.PHONE_DAILY || 40), all: +(env.ALL_DAILY || 300), search: +(env.SEARCH_WEIGHT || 5), notrip: +(env.NOTRIP_DAILY || 10) };
}
async function counts(env, uid) {
  const d = day();
  const [p, a] = await Promise.all([env.CAPS.get(`p:${d}:${uid}`), env.CAPS.get(`a:${d}`)]);
  return { d, phone: +(p || 0), all: +(a || 0) };
}
async function spend(env, uid, c, w) {
  const opt = { expirationTtl: 60 * 60 * 48 };
  await Promise.all([env.CAPS.put(`p:${c.d}:${uid}`, String(c.phone + w), opt), env.CAPS.put(`a:${c.d}`, String(c.all + w), opt)]);
}

async function status(req, env, cors) {
  const who = await signedIn(req);
  const L = limits(env), c = await counts(env, who.uid);
  return json({ ok: true, model: MODEL, left: Math.max(0, Math.min(L.phone - c.phone, L.all - c.all)), searchCost: L.search }, 200, cors);
}

/* ---------- the request ---------- */
function checkBody(b) {
  if (!b || typeof b !== 'object') throw new Refusal(400, 'bad_request', 'Bad request.');
  const msgs = b.messages;
  if (!Array.isArray(msgs) || !msgs.length || msgs.length > 40) throw new Refusal(400, 'bad_request', 'Bad request.');
  let size = 0;
  const clean = msgs.map(m => {
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') throw new Refusal(400, 'bad_request', 'Bad request.');
    size += m.content.length; return { role: m.role, content: m.content };
  });
  if (clean[clean.length - 1].role !== 'user') throw new Refusal(400, 'bad_request', 'Bad request.');
  const system = typeof b.system === 'string' ? b.system : '';
  size += system.length;
  if (size > 80000) throw new Refusal(413, 'too_long', 'That is too much to send at once. Try a shorter question.');
  let images = [];
  if (b.images != null) {
    if (!Array.isArray(b.images) || b.images.length > 1) throw new Refusal(400, 'bad_request', 'Send one picture at a time.');
    images = b.images.map(i => {
      if (!i || !IMAGE_TYPES.includes(i.mediaType) || typeof i.data !== 'string' || i.data.length > 7000000 || !/^[A-Za-z0-9+/=]+$/.test(i.data.slice(0, 200)))
        throw new Refusal(400, 'bad_image', 'That picture could not be used. Try a JPEG or PNG under 5 MB.');
      return { type: 'image', source: { type: 'base64', media_type: i.mediaType, data: i.data } };
    });
  }
  if (images.length) { const last = clean[clean.length - 1]; last.content = [...images, { type: 'text', text: last.content }]; }
  return { messages: clean, system, search: b.webSearch === true, stream: b.stream === true,
    maxTokens: Math.max(16, Math.min(MAX_TOKENS, Math.floor(+b.maxTokens || 1500))),
    effort: b.effort === 'medium' ? 'medium' : 'low' };
}

async function ai(req, env, cors) {
  if (!env.ANTHROPIC_API_KEY || !env.CAPS) throw new Refusal(503, 'not_set_up', 'AI help is not switched on yet.');
  const who = await signedIn(req);
  let raw; try { raw = await req.json(); } catch (e) { throw new Refusal(400, 'bad_request', 'Bad request.'); }
  const b = checkBody(raw);
  const hasTrip = raw.code != null && raw.code !== '';
  const trip = hasTrip ? onTrip(env, raw.code, who) : null;
  if (trip) trip.catch(() => {});
  await letIn(env, who);
  if (trip) await trip;
  const L = limits(env), w = b.search ? L.search : 1, c = await counts(env, who.uid);
  if (!hasTrip && c.phone + w > Math.min(L.phone, L.notrip)) throw new Refusal(429, 'phone_used', 'You have used today\'s AI help for choosing a trip. Join or plan a trip for more, or come back tomorrow.');
  if (c.all + w > L.all) throw new Refusal(429, 'all_used', 'AI help has been used a lot today. It will be back tomorrow.');
  if (c.phone + w > L.phone) throw new Refusal(429, 'phone_used', 'You have used today\'s AI help on this phone. It will be back tomorrow.');
  await spend(env, who.uid, c, w);

  const payload = { model: MODEL, max_tokens: b.maxTokens, messages: b.messages, output_config: { effort: b.effort } };
  if (b.system) payload.system = b.system;
  if (b.search) payload.tools = [{ type: 'web_search_20260318', name: 'web_search', max_uses: 3 }];
  if (b.stream) payload.stream = true;
  const up = await fetch(env.ANTHROPIC_URL || 'https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!up.ok) {
    const t = await up.text();
    await spend(env, who.uid, { d: c.d, phone: c.phone + w, all: c.all + w }, -w).catch(() => {});
    if (up.status === 429 || up.status === 529) throw new Refusal(503, 'busy', 'AI help is busy. Try again in a minute.');
    if (/credit balance/i.test(t)) throw new Refusal(503, 'no_credit', 'AI help is paused for now. Try again later.');
    throw new Refusal(502, 'upstream', 'AI help could not answer. Try again.');
  }
  if (b.stream) return new Response(up.body, { status: 200, headers: { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' } });
  const r = await up.json();
  const text = (r.content || []).filter(x => x.type === 'text').map(x => x.text).join('');
  const sources = [];
  for (const x of r.content || []) if (x.type === 'web_search_tool_result' && Array.isArray(x.content))
    for (const s of x.content) if (s.url && !sources.some(o => o.url === s.url)) sources.push({ url: s.url, title: s.title || s.url });
  return json({ text, sources, stop: r.stop_reason, truncated: r.stop_reason === 'max_tokens' }, 200, cors);
}
