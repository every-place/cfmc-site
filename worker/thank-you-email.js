// Thank-you email after a Store purchase.
//
// Stripe calls POST /stripe/webhook when a checkout finishes (event
// checkout.session.completed). We check Stripe's signature, find the product by its
// Payment Link, and send Kristen's thank-you letter for that product (worker/emails/<slug>.txt)
// through ZeptoMail (Zoho's email-sending service), with the buyer's download link.
// Products without a letter file get no email.
//
// Cloudflare secrets (Worker > Settings > Variables and Secrets):
//   STRIPE_WEBHOOK_SECRET  the webhook's signing secret (whsec_...) from Stripe
//   ZEPTOMAIL_TOKEN        ZeptoMail "Send Mail" token (the part after "Zoho-enczapikey ")
// Adding the buyer to the Zoho Campaigns "Customers" list (skipped until all four are set):
//   ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET   from the Self Client at api-console.zoho.com
//   ZOHO_REFRESH_TOKEN                   long-lived token from the Self Client's one-time code
//   ZOHO_CUSTOMERS_LIST_KEY              optional: the list's key. If missing, we look up the
//                                        list named "Customers" (needs scope ZohoCampaigns.contact.READ)
// Optional plain variables:
//   THANK_YOU_FROM         sender address (default info@caringformycaregivers.com)
//   THANK_YOU_REPLY_TO     reply-to address (default kristen@caringformycaregivers.com)

import productList from '../src/data/products.json';
import heartJournalLetter from './emails/heart-journal.txt';
import careCardsLetter from './emails/dementia-care-cards.txt';

const LETTERS = { 'heart-journal': heartJournalLetter, 'dementia-care-cards': careCardsLetter };
const SITE = 'https://caringformycaregivers.com';

export async function handleStripeWebhook(request, env) {
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (!env.STRIPE_WEBHOOK_SECRET) return new Response('Webhook not set up', { status: 503 });

  const body = await request.text();
  const ok = await verifyStripeSignature(body, request.headers.get('Stripe-Signature') || '', env.STRIPE_WEBHOOK_SECRET);
  if (!ok) return new Response('Bad signature', { status: 400 });

  const event = JSON.parse(body);
  if (event.type !== 'checkout.session.completed') return new Response('Ignored', { status: 200 });

  const session = event.data.object;
  const paid = ['paid', 'no_payment_required'].includes(session.payment_status);
  const product = productList.find((p) => p.paymentLinkId && p.paymentLinkId === session.payment_link);
  const letter = product && LETTERS[product.slug];
  const to = session.customer_details?.email;
  if (!paid || !product || !to) return new Response('Nothing to do', { status: 200 });

  // Best effort: a Customers-list problem must never block the thank-you email.
  // The result is put in the response, which Stripe shows under the event's delivery details.
  let zoho = 'Customers list: ';
  try {
    zoho += await addToCustomersList(env, to);
  } catch (e) {
    zoho += `ERROR ${String(e).slice(0, 400)}`;
    console.log('Zoho Campaigns error', String(e));
  }

  if (!letter) return new Response(`No email needed. ${zoho}`, { status: 200 });
  if (!env.ZEPTOMAIL_TOKEN) return new Response(`Email not set up yet. ${zoho}`, { status: 200 }); // 200 so Stripe doesn't keep retrying

  // Stripe can send the same event more than once; only email once per checkout.
  const marker = `emails-sent/${session.id}`;
  if (env.DOWNLOADS && (await env.DOWNLOADS.head(marker))) return new Response(`Email already sent. ${zoho}`, { status: 200 });

  const downloadUrl = `${SITE}/thank-you?product=${product.slug}&session_id=${session.id}`;
  const { subject, html, text } = buildEmail(letter, product, downloadUrl);
  const res = await fetch('https://api.zeptomail.com/v1.1/email', {
    method: 'POST',
    headers: {
      Authorization: `Zoho-enczapikey ${env.ZEPTOMAIL_TOKEN}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      from: { address: env.THANK_YOU_FROM || 'info@caringformycaregivers.com', name: 'Kristen at Caring for My Caregivers' },
      to: [{ email_address: { address: to, name: session.customer_details?.name || '' } }],
      reply_to: [{ address: env.THANK_YOU_REPLY_TO || 'kristen@caringformycaregivers.com', name: 'Kristen Dean' }],
      subject,
      htmlbody: html,
      textbody: text,
    }),
  });
  if (!res.ok) {
    // A non-2xx makes Stripe retry later.
    console.log('ZeptoMail error', res.status, await res.text());
    return new Response('Email failed', { status: 502 });
  }
  if (env.DOWNLOADS) await env.DOWNLOADS.put(marker, new Date().toISOString());
  return new Response(`Email sent. ${zoho}`, { status: 200 });
}

// Adds a buyer to the Customers list. Uses the bulk-add call so the buyer is not sent a
// "confirm your subscription" email (they told us at checkout that we may email them).
async function addToCustomersList(env, email) {
  // Trim: pasted secrets often carry a stray space, newline or quotes.
  const clean = (v) => (v || '').trim().replace(/^["']|["']$/g, '').trim();
  const id = clean(env.ZOHO_CLIENT_ID), secret = clean(env.ZOHO_CLIENT_SECRET), refresh = clean(env.ZOHO_REFRESH_TOKEN);
  if (!id || !secret || !refresh) return 'skipped (Zoho secrets missing)';
  const params = new URLSearchParams({ refresh_token: refresh, client_id: id, client_secret: secret, grant_type: 'refresh_token' });
  // Zoho documents these as query parameters; try that first, then a form body.
  let token = await (await fetch(`https://accounts.zoho.com/oauth/v2/token?${params}`, { method: 'POST' })).json();
  if (!token.access_token) {
    token = await (await fetch('https://accounts.zoho.com/oauth/v2/token', { method: 'POST', body: params })).json();
  }
  if (!token.access_token) {
    // Safe hints only (never the values): a refresh token looks like 1000.<32>.<32> (70 characters).
    const hint = `refresh token: ${refresh.length} chars, starts "${refresh.slice(0, 5)}", dots ${refresh.split('.').length - 1}; client id: ${id.length} chars, starts "${id.slice(0, 5)}"`;
    throw new Error(`token: ${JSON.stringify(token)} (${hint})`);
  }
  const auth = { Authorization: `Zoho-oauthtoken ${token.access_token}` };
  let listKey = env.ZOHO_CUSTOMERS_LIST_KEY;
  if (!listKey) {
    const lists = await (await fetch('https://campaigns.zoho.com/api/v1.1/getmailinglists?resfmt=JSON&range=100', { headers: auth })).json();
    const found = (lists.list_of_details || []).find((l) => (l.listname || '').trim().toLowerCase() === 'customers');
    if (!found) throw new Error(`no "Customers" list: ${JSON.stringify(lists).slice(0, 300)}`);
    listKey = found.listkey;
  }
  const url = new URL('https://campaigns.zoho.com/api/v1.1/addlistsubscribersinbulk');
  url.search = new URLSearchParams({ resfmt: 'JSON', listkey: listKey, emailids: email }).toString();
  const res = await fetch(url, { method: 'POST', headers: auth });
  const out = await res.text();
  if (!res.ok || /"status"\s*:\s*"error"/.test(out)) throw new Error(`campaigns ${res.status}: ${out}`);
  return `added (${out.slice(0, 200)})`;
}

// The letter file's first line is "Subject: ...", then a blank line, then the letter.
export function buildEmail(letter, product, downloadUrl) {
  const lines = letter.replace(/\r\n/g, '\n').trim().split('\n');
  const subject = lines[0].replace(/^Subject:\s*/i, '').trim();
  const paragraphs = lines.slice(1).join('\n').trim().split(/\n\s*\n/);
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const linkify = (s) => esc(s).replace(/(www\.caringformycaregivers\.com)/g, `<a href="${SITE}" style="color:#93174c">$1</a>`);
  const p = (s) => `<p style="margin:0 0 16px">${linkify(s).replace(/\n/g, '<br>')}</p>`;
  const button = `<p style="margin:8px 0 24px"><a href="${downloadUrl}" style="display:inline-block;background:#93174c;color:#fff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:bold">Download ${esc(product.name)}</a></p>`;
  const footer = `<p style="margin:24px 0 0;font-size:13px;color:#6d5560">Your download link works for 60 days. If you're struggling, call or text the 988 Suicide &amp; Crisis Lifeline (U.S.), any time.</p>`;
  const html = `<!doctype html><html><body style="margin:0;background:#fff8f8"><div style="max-width:600px;margin:0 auto;padding:32px 24px;font-family:Georgia,serif;font-size:16px;line-height:1.6;color:#3a1f2b">`
    + paragraphs.slice(0, 2).map(p).join('') + button + paragraphs.slice(2).map(p).join('') + footer + `</div></body></html>`;
  const text = `${paragraphs.slice(0, 2).join('\n\n')}\n\nDownload ${product.name}: ${downloadUrl}\n\n${paragraphs.slice(2).join('\n\n')}\n\nYour download link works for 60 days. If you're struggling, call or text the 988 Suicide & Crisis Lifeline (U.S.), any time.`;
  return { subject, html, text };
}

// Stripe-Signature: t=<timestamp>,v1=<hex HMAC-SHA256 of "<timestamp>.<body>">
async function verifyStripeSignature(body, header, secret) {
  const parts = Object.fromEntries(header.split(',').map((kv) => kv.split('=')).filter((a) => a.length === 2).map(([k, v]) => [k, v]));
  const sigs = header.split(',').filter((kv) => kv.startsWith('v1=')).map((kv) => kv.slice(3));
  const t = parts.t;
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 600) return false; // reject replays older than 10 minutes
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${body}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return sigs.some((s) => timingSafeEqual(s, hex));
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
