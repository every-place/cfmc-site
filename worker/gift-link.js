// Short gift links: caringformycaregivers.com/g/<code>
//
// A full gift link carries the Stripe purchase code plus the names and note, so it is
// several hundred characters long and looks like gibberish in an email. The /gift page
// asks this Worker for a short link instead:
//   POST /gift/link  {product, session_id, to, from, occasion, note}
// It checks with Stripe that the purchase was paid, saves the gift's details in the
// private R2 bucket (gift-links/<code>.json) and answers {url: "https://.../g/<code>"}.
// The same details always give the same code, so asking twice doesn't add files.
//   GET /g/<code>  redirects to the full /gift?...&view=1 link.
import productList from '../src/data/products.json';

const SLUGS = new Set(productList.map((p) => p.slug));
const CODE = /^[A-Za-z0-9]{10}$/;
const clean = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

export async function handleGiftLink(request, env, url) {
  if (request.method !== 'POST') return json(405, { error: 'POST only' });
  if (!env.DOWNLOADS || !env.STRIPE_SECRET_KEY) return json(503, { error: 'not set up' });

  let input;
  try { input = await request.json(); } catch { return json(400, { error: 'bad request' }); }
  const gift = {
    product: String(input.product || ''),
    session_id: String(input.session_id || ''),
    to: clean(input.to, 60),
    from: clean(input.from, 60),
    occasion: clean(input.occasion, 20).replace(/[^a-z]/g, ''),
    note: String(input.note || '').trim().slice(0, 400),
  };
  if (!SLUGS.has(gift.product) || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(gift.session_id)) {
    return json(400, { error: 'bad gift' });
  }

  // Only real, paid purchases get a short link.
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${gift.session_id}`, {
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
  });
  if (!res.ok) return json(res.status === 404 ? 403 : 502, { error: 'purchase not confirmed' });
  const session = await res.json();
  const paid = session.status === 'complete' && ['paid', 'no_payment_required'].includes(session.payment_status);
  if (!paid) return json(402, { error: 'not paid' });

  const code = await codeFor(gift);
  const key = `gift-links/${code}.json`;
  if (!(await env.DOWNLOADS.head(key))) {
    await env.DOWNLOADS.put(key, JSON.stringify(gift), { httpMetadata: { contentType: 'application/json' } });
  }
  return json(200, { url: `https://${url.host}/g/${code}` });
}

export async function handleShortGift(request, env, url) {
  const code = url.pathname.replace(/^\/g\//, '').replace(/\/$/, '');
  const obj = CODE.test(code) && env.DOWNLOADS ? await env.DOWNLOADS.get(`gift-links/${code}.json`) : null;
  if (!obj) return Response.redirect(`https://${url.host}/gift?view=1`, 302); // shows "link looks incomplete"
  const gift = await obj.json();
  const full = new URL('/gift', `https://${url.host}`);
  full.searchParams.set('product', gift.product);
  full.searchParams.set('session_id', gift.session_id);
  if (gift.to) full.searchParams.set('to', gift.to);
  if (gift.from) full.searchParams.set('from', gift.from);
  if (gift.occasion) full.searchParams.set('occasion', gift.occasion);
  if (gift.note) full.searchParams.set('note', gift.note);
  full.searchParams.set('view', '1');
  return new Response(null, { status: 302, headers: { Location: full.toString(), 'Cache-Control': 'no-store' } });
}

async function codeFor(gift) {
  const data = new TextEncoder().encode(JSON.stringify(gift));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < 10; i++) out += abc[hash[i] % abc.length];
  return out;
}

function json(status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}
