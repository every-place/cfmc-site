// Private business dashboard at /admin/stats: website visits (Cloudflare Web Analytics),
// sales (Stripe) and email sign-ups (Zoho Campaigns) on one page. Each source is fetched
// live when the page opens; a source that isn't connected shows how to connect it and
// never breaks the rest of the page.
//
// Cloudflare secrets / variables (Worker > Settings > Variables and Secrets):
//   DASHBOARD_PASSWORD   required: the page's password (any user name works at the prompt)
//   CF_ACCOUNT_ID        Cloudflare account id (plain variable is fine)
//   CF_ANALYTICS_TOKEN   API token with permission Account > Account Analytics > Read
//   STRIPE_SECRET_KEY    already set for downloads ("Checkout Sessions: Read" is all it needs)
//   ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET, ZOHO_REFRESH_TOKEN   already used by the webhook
//                        (needs scope ZohoCampaigns.contact.READ)

import productList from '../src/data/products.json';
import { getZohoAccessToken, getCampaignsLists } from './zoho.js';

const HOSTS = ['caringformycaregivers.com', 'www.caringformycaregivers.com'];
const RANGES = { 7: 'Last 7 days', 30: 'Last 30 days' };
const TZ = 'America/Los_Angeles';

export async function handleDashboard(request, env, url) {
  const denied = await checkPassword(request, env);
  if (denied) return denied;

  const days = RANGES[url.searchParams.get('days')] ? Number(url.searchParams.get('days')) : 7;
  const end = new Date();
  const start = new Date(end.getTime() - days * 86400000);

  const [traffic, sales, lists] = await Promise.all([
    settle(() => getTraffic(env, start, end)),
    settle(() => getSales(env, start)),
    settle(() => getLists(env)),
  ]);

  return new Response(render({ days, start, end, traffic, sales, lists }), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

// ---------- password ----------

export async function checkPassword(request, env) {
  const ask = (msg) => new Response(msg, {
    status: 401,
    headers: { 'WWW-Authenticate': 'Basic realm="CFMC dashboard", charset="UTF-8"', 'Cache-Control': 'no-store' },
  });
  if (!env.DASHBOARD_PASSWORD) return new Response('The dashboard is not set up yet (missing DASHBOARD_PASSWORD).', { status: 503 });
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Basic ')) return ask('Password required.');
  let given = '';
  try {
    const decoded = atob(header.slice(6));
    given = decoded.slice(decoded.indexOf(':') + 1);
  } catch {
    return ask('Password required.');
  }
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, env.DASHBOARD_PASSWORD].map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(a, b) ? null : ask('Wrong password.');
}

async function settle(fn) {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    console.log('dashboard source error', String(e));
    return { ok: false, error: String(e.message || e) };
  }
}

class NotConnected extends Error {}

// ---------- Cloudflare Web Analytics ----------

async function getTraffic(env, start, end) {
  if (!env.CF_ACCOUNT_ID || !env.CF_ANALYTICS_TOKEN) throw new NotConnected('traffic');
  const query = `query ($account: String!, $filter: AccountRumPageloadEventsAdaptiveGroupsFilter_InputObject) {
    viewer { accounts(filter: { accountTag: $account }) {
      total: rumPageloadEventsAdaptiveGroups(limit: 1, filter: $filter) { count sum { visits } }
      byDay: rumPageloadEventsAdaptiveGroups(limit: 100, filter: $filter, orderBy: [date_ASC]) { count sum { visits } dimensions { date } }
      pages: rumPageloadEventsAdaptiveGroups(limit: 10, filter: $filter, orderBy: [count_DESC]) { count dimensions { requestPath } }
      referrers: rumPageloadEventsAdaptiveGroups(limit: 10, filter: $filter, orderBy: [sum_visits_DESC]) { sum { visits } dimensions { refererHost } }
      devices: rumPageloadEventsAdaptiveGroups(limit: 5, filter: $filter, orderBy: [sum_visits_DESC]) { sum { visits } dimensions { deviceType } }
      countries: rumPageloadEventsAdaptiveGroups(limit: 10, filter: $filter, orderBy: [sum_visits_DESC]) { sum { visits } dimensions { countryName } }
    } }
  }`;
  const filter = { AND: [
    { datetime_geq: start.toISOString(), datetime_leq: end.toISOString() },
    { requestHost_in: HOSTS },
    { bot: 0 },
  ] };
  const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.CF_ANALYTICS_TOKEN.trim()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { account: env.CF_ACCOUNT_ID.trim(), filter } }),
  });
  const data = await res.json().catch(() => ({}));
  if (data.errors?.length) throw new Error(`Cloudflare: ${data.errors.map((e) => e.message).join('; ')}`);
  const acct = data.data?.viewer?.accounts?.[0];
  if (!acct) throw new Error(`Cloudflare: no data for that account (HTTP ${res.status})`);
  return {
    visits: acct.total[0]?.sum.visits || 0,
    pageviews: acct.total[0]?.count || 0,
    byDay: Object.fromEntries(acct.byDay.map((r) => [r.dimensions.date, r.sum.visits])),
    pages: acct.pages.map((r) => [r.dimensions.requestPath, r.count]),
    referrers: acct.referrers.map((r) => [r.dimensions.refererHost || 'Direct / unknown', r.sum.visits]),
    devices: acct.devices.map((r) => [r.dimensions.deviceType || 'unknown', r.sum.visits]),
    countries: acct.countries.map((r) => [r.dimensions.countryName || 'unknown', r.sum.visits]),
  };
}

// ---------- Stripe ----------

async function getSales(env, start) {
  if (!env.STRIPE_SECRET_KEY) throw new NotConnected('sales');
  // All completed checkouts since launch (small store: a few pages at most).
  const sessions = [];
  let after = '';
  for (let page = 0; page < 20; page++) {
    const q = new URLSearchParams({ limit: '100', status: 'complete' });
    if (after) q.set('starting_after', after);
    const res = await fetch(`https://api.stripe.com/v1/checkout/sessions?${q}`, {
      headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Stripe: ${body.error?.message || `HTTP ${res.status}`}`);
    sessions.push(...body.data);
    if (!body.has_more || !body.data.length) break;
    after = body.data[body.data.length - 1].id;
  }
  const paid = sessions.filter((s) => ['paid', 'no_payment_required'].includes(s.payment_status));
  const productOf = (s) => productList.find((p) => p.paymentLinkId && p.paymentLinkId === s.payment_link)?.name || 'Other';
  const orders = paid.map((s) => ({
    created: new Date(s.created * 1000),
    amount: (s.amount_total || 0) / 100,
    discount: (s.total_details?.amount_discount || 0) / 100,
    currency: (s.currency || 'usd').toUpperCase(),
    product: productOf(s),
    name: (s.customer_details?.name || '').split(' ')[0],
    country: s.customer_details?.address?.country || '',
  }));
  const inRange = orders.filter((o) => o.created >= start);
  const byProduct = {};
  for (const o of inRange) {
    byProduct[o.product] ??= { count: 0, amount: 0 };
    byProduct[o.product].count++;
    byProduct[o.product].amount += o.amount;
  }
  const byDay = {};
  for (const o of inRange) byDay[dayKey(o.created)] = (byDay[dayKey(o.created)] || 0) + o.amount;
  return {
    count: inRange.length,
    amount: sum(inRange.map((o) => o.amount)),
    discount: sum(inRange.map((o) => o.discount)),
    allTimeCount: orders.length,
    allTimeAmount: sum(orders.map((o) => o.amount)),
    byProduct: Object.entries(byProduct).sort((a, b) => b[1].amount - a[1].amount),
    byDay,
    recent: orders.slice(0, 10),
  };
}

// ---------- Zoho Campaigns ----------

async function getLists(env) {
  const token = await getZohoAccessToken(env);
  if (!token) throw new NotConnected('lists');
  const lists = await getCampaignsLists(token);
  return lists.map((l) => [l.listname, Number(l.noofcontacts ?? l.no_of_contacts ?? l.contacts_count ?? 0)]);
}

// ---------- page ----------

const sum = (a) => a.reduce((x, y) => x + y, 0);
const money = (n) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const num = (n) => n.toLocaleString('en-US');
const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function daysList(start, end) {
  const out = [];
  for (let t = start.getTime() + 86400000; t <= end.getTime() + 1; t += 86400000) out.push(dayKey(new Date(t)));
  if (out[out.length - 1] !== dayKey(end)) out.push(dayKey(end));
  return [...new Set(out)];
}

const HELP = {
  traffic: 'Add <code>CF_ACCOUNT_ID</code> and <code>CF_ANALYTICS_TOKEN</code> (an API token with Account Analytics: Read) to the Worker, and turn on Web Analytics for the site.',
  sales: 'Add <code>STRIPE_SECRET_KEY</code> to the Worker.',
  lists: 'Zoho Campaigns isn\'t connected yet (needs <code>ZOHO_CLIENT_ID</code>, <code>ZOHO_CLIENT_SECRET</code> and <code>ZOHO_REFRESH_TOKEN</code>).',
};

function problem(result, key) {
  if (result.ok) return '';
  const notConnected = result.error === key;
  return `<p class="note">${notConnected ? HELP[key] : `Couldn't load this just now: ${esc(result.error)}`}</p>`;
}

function tile(label, value, sub = '') {
  return `<div class="tile"><div class="label">${esc(label)}</div><div class="value">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
}

// One series per chart, so no legend: the heading names it. Hover a bar for its value.
function bars(days, values, fmt, label) {
  const w = 640, h = 160, pad = 22;
  const max = Math.max(1, ...days.map((d) => values[d] || 0));
  const slot = w / days.length;
  const bw = Math.max(4, slot - 2); // 2px gap between bars
  const rects = days.map((d, i) => {
    const v = values[d] || 0;
    const bh = v ? Math.max(3, (v / max) * (h - pad)) : 0;
    const x = i * slot + (slot - bw) / 2;
    const day = new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
    return `<g class="bar" tabindex="0"><title>${esc(day)}: ${fmt(v)}</title>
      <rect class="hit" x="${i * slot}" y="0" width="${slot}" height="${h}" />
      ${bh ? `<rect class="mark" x="${x}" y="${h - bh}" width="${bw}" height="${bh}" rx="${Math.min(4, bw / 2)}" />` : ''}</g>`;
  }).join('');
  const first = new Date(`${days[0]}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const last = new Date(`${days[days.length - 1]}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `<svg viewBox="0 0 ${w} ${h + 18}" role="img" aria-label="${esc(label)} per day">
    <line class="base" x1="0" x2="${w}" y1="${h}" y2="${h}" />
    <text class="axis" x="0" y="12">${fmt(max)}</text>
    ${rects}
    <text class="axis" x="0" y="${h + 15}">${first}</text>
    <text class="axis" x="${w}" y="${h + 15}" text-anchor="end">${last}</text>
  </svg>`;
}

function table(rows, cols, firstNumber = 1) {
  if (!rows.length) return '<p class="empty">Nothing yet.</p>';
  return `<table><thead><tr>${cols.map((c, i) => `<th${i >= firstNumber ? ' class="n"' : ''}>${c}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td${i >= firstNumber ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

function render({ days, start, end, traffic, sales, lists }) {
  const dayKeys = daysList(start, end);
  const t = traffic.ok ? traffic.data : null;
  const s = sales.ok ? sales.data : null;
  const l = lists.ok ? lists.data : null;
  const updated = end.toLocaleString('en-US', { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' });
  const conversion = t && s && t.visits ? `${((s.count / t.visits) * 100).toFixed(1)}% of visits bought` : '';

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Dashboard · Caring for My Caregivers</title>
<style>
  :root { --ink:#2f2229; --muted:#6d5a64; --line:#eadde3; --bg:#fdf7f9; --card:#fff; --berry:#93174c; --plum:#5a0a33; }
  @media (prefers-color-scheme: dark) { :root { --ink:#f4e9ee; --muted:#c3aeb9; --line:#3d2a34; --bg:#1c1318; --card:#271b22; --berry:#e27aa6; --plum:#f2b8d0; } }
  * { box-sizing: border-box; }
  body { margin:0; font:16px/1.45 system-ui,-apple-system,'Segoe UI',sans-serif; color:var(--ink); background:var(--bg); }
  main { max-width:1040px; margin:0 auto; padding:20px 16px 48px; }
  header { display:flex; flex-wrap:wrap; gap:12px; align-items:baseline; justify-content:space-between; margin-bottom:16px; }
  h1 { font:600 1.5rem Georgia,serif; color:var(--plum); margin:0; }
  h2 { font-size:1rem; margin:0 0 10px; }
  .range a { display:inline-block; padding:6px 12px; border:1px solid var(--line); border-radius:999px; color:var(--ink); text-decoration:none; margin-left:4px; font-size:.9rem; }
  .range a.on { background:var(--berry); border-color:var(--berry); color:#fff; }
  .tiles { display:grid; grid-template-columns:repeat(auto-fit,minmax(170px,1fr)); gap:12px; margin-bottom:12px; }
  .tile, .card { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:14px 16px; }
  .label { color:var(--muted); font-size:.85rem; }
  .value { font-size:1.8rem; font-weight:650; font-variant-numeric:tabular-nums; }
  .sub { color:var(--muted); font-size:.82rem; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(300px,1fr)); gap:12px; margin-bottom:12px; }
  svg { width:100%; height:auto; display:block; }
  .mark { fill:var(--berry); }
  .hit { fill:transparent; }
  .bar:hover .hit, .bar:focus .hit { fill:var(--line); }
  .bar:focus { outline:none; }
  .base { stroke:var(--line); stroke-width:1; }
  .axis { fill:var(--muted); font-size:11px; }
  table { width:100%; border-collapse:collapse; font-size:.92rem; }
  th { text-align:left; color:var(--muted); font-weight:600; border-bottom:1px solid var(--line); padding:4px 0; }
  td { padding:5px 0; border-bottom:1px solid var(--line); overflow-wrap:break-word; }
  @media (max-width:600px) { .orders th:nth-child(3), .orders td:nth-child(3), .orders th:nth-child(4), .orders td:nth-child(4) { display:none; } }
  .n { text-align:right; font-variant-numeric:tabular-nums; padding-left:12px; white-space:nowrap; }
  .note { background:var(--bg); border:1px dashed var(--line); border-radius:8px; padding:8px 10px; font-size:.88rem; color:var(--muted); }
  .empty, footer { color:var(--muted); font-size:.88rem; }
  code { font-size:.85em; }
</style></head><body><main>
<header>
  <h1>Caring for My Caregivers · Dashboard</h1>
  <nav class="range"><a href="/admin/publishing">Publishing checklist</a>${Object.entries(RANGES).map(([d, name]) => `<a href="?days=${d}"${Number(d) === days ? ' class="on" aria-current="page"' : ''}>${name}</a>`).join('')}</nav>
</header>

<section class="tiles">
  ${tile('Visitors', t ? num(t.visits) : '–', 'real people, bots removed')}
  ${tile('Page views', t ? num(t.pageviews) : '–')}
  ${tile('Orders', s ? num(s.count) : '–', conversion)}
  ${tile('Sales', s ? money(s.amount) : '–', s && s.discount ? `after ${money(s.discount)} in promo discounts` : 'before Stripe fees')}
  ${tile('Sales since launch', s ? money(s.allTimeAmount) : '–', s ? `${num(s.allTimeCount)} orders` : '')}
</section>
${problem(traffic, 'traffic')}${problem(sales, 'sales')}

<section class="grid">
  <div class="card"><h2>Visitors per day</h2>${t ? bars(dayKeys, t.byDay, num, 'Visitors') : '<p class="empty">Not connected.</p>'}</div>
  <div class="card"><h2>Sales per day</h2>${s ? bars(dayKeys, s.byDay, money, 'Sales') : '<p class="empty">Not connected.</p>'}</div>
</section>

<section class="grid">
  <div class="card"><h2>Sales by product</h2>${s ? table(s.byProduct.map(([n, v]) => [esc(n), num(v.count), money(v.amount)]), ['Product', 'Orders', 'Sales']) : ''}</div>
  <div class="card"><h2>Email lists (all time)</h2>${l ? table(l.map(([n, c]) => [esc(n), num(c)]), ['List', 'People']) : problem(lists, 'lists')}</div>
</section>

${t ? `<section class="grid">
  <div class="card"><h2>Most viewed pages</h2>${t ? table(t.pages.map(([p, c]) => [esc(p), num(c)]), ['Page', 'Views']) : ''}</div>
  <div class="card"><h2>Where visitors came from</h2>${t ? table(t.referrers.map(([r, c]) => [esc(r), num(c)]), ['Source', 'Visits']) : ''}</div>
  <div class="card"><h2>Phone or computer</h2>${t ? table(t.devices.map(([d, c]) => [esc(d), num(c)]), ['Device', 'Visits']) : ''}</div>
  <div class="card"><h2>Countries</h2>${t ? table(t.countries.map(([d, c]) => [esc(d), num(c)]), ['Country', 'Visits']) : ''}</div>
</section>` : ''}

<section class="card orders">
  <h2>Latest orders</h2>
  ${s ? table(s.recent.map((o) => [
    esc(o.created.toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })),
    esc(o.product), esc(o.name || '–'), esc(o.country || '–'), money(o.amount),
  ]), ['When', 'Product', 'First name', 'Country', 'Paid'], 4) : ''}
</section>

<footer><p>Updated ${esc(updated)} Pacific. Sales are what buyers paid, before Stripe fees and refunds. Visitor counts come from Cloudflare Web Analytics.</p></footer>
</main></body></html>`;
}
