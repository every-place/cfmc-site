// Private "Product publishing checklists" at /admin/publishing: one checklist per product,
// from finished PDF to on sale in the Store. Same password as /admin/stats (DASHBOARD_PASSWORD).
//
// The checklists are saved in the private R2 bucket (binding DOWNLOADS) as one JSON file,
// admin/publishing-checklists.json, so a phone and a computer see the same ticks. That key is
// never served to buyers: /download/* only serves the files named in src/data/products.json.
// The first time the page opens, the products already in the Store are added as finished.

import { checkPassword } from './dashboard.js';
import productList from '../src/data/products.json';

const KEY = 'admin/publishing-checklists.json';
const REDIRECT = 'https://caringformycaregivers.com/thank-you?product=SHORT-NAME&session_id={CHECKOUT_SESSION_ID}';

export const STEPS = [
  ['Start', 'Copy the finished PDF into the <b>Products</b> folder in Aaron’s own Dropbox, and do every manual step from that copy. That keeps Aaron out of the CFMC&nbsp;-&nbsp;AI folder as much as possible.'],
  ['Rename', 'Lowercase words with dashes, like <code>beyond-the-care.pdf</code>. This is the R2 file name.'],
  ['Upload', 'Put it in the CFMC site’s R2 storage (Cloudflare → R2 → bucket <code>cfmc-downloads</code>) with that exact name.'],
  ['Stripe product', 'Add it to the Stripe Product catalog with its name and price.'],
  ['Payment Link', 'Create a Payment Link for that product.'],
  ['Redirect', `On the Payment Link’s <b>After payment</b> tab, choose “Don’t show confirmation page” and redirect to the thank-you page with <code>?product=</code> and the short name, the same way as Beyond the Care:<br><code class="url" data-redirect>${REDIRECT}</code><br>Keep <code>{CHECKOUT_SESSION_ID}</code> exactly as it is.`],
  ['Send Claude', 'The <code>buy.stripe.com</code> link, the <code>plink_</code> ID, the R2 file name, the name and price, and the short name. Fill in the boxes above, including where the PDF, description and cover are in CFMC&nbsp;-&nbsp;AI, then use <b>Copy details for Claude</b> and paste it to Claude.'],
  ['Build', 'Claude adds it to the Store.'],
  ['Approve', 'Kristen OKs the Store text and the thank-you letter on the preview.'],
  ['Test', 'Aaron makes a test purchase and checks that the download works.'],
  ['Live', 'It goes on sale.'],
];

const FIELDS = ['name', 'short', 'price', 'buyUrl', 'plinkId', 'folder', 'pdfFile', 'descriptionFile', 'coverFile'];

export async function handlePublishing(request, env, url) {
  const denied = await checkPassword(request, env);
  if (denied) return denied;
  if (!env.DOWNLOADS) return new Response('The checklists need the R2 bucket binding DOWNLOADS.', { status: 503 });

  if (request.method === 'POST') return save(request, env, url);
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

  const data = await load(env);
  return new Response(render(data), { headers: htmlHeaders() });
}

async function load(env) {
  const obj = await env.DOWNLOADS.get(KEY);
  if (obj) {
    try {
      const data = await obj.json();
      if (Array.isArray(data.products)) return data;
    } catch {}
  }
  // First visit: the products already in the Store are done.
  const now = new Date().toISOString();
  const data = {
    products: productList.filter((p) => !p.retired).map((p) => ({
      id: p.slug,
      name: p.name,
      short: p.slug,
      price: '',
      buyUrl: p.buyUrl || '',
      plinkId: p.paymentLinkId || '',
      steps: STEPS.map(() => true),
      created: now,
      updated: now,
    })),
  };
  await env.DOWNLOADS.put(KEY, JSON.stringify(data), { httpMetadata: { contentType: 'application/json' } });
  return data;
}

// Body: { action: 'add', name } | { action: 'update', id, fields?, step?, done? } | { action: 'delete', id }
// Each save changes one product, so two devices only clash on the very same product.
async function save(request, env, url) {
  // Only this page may save: a JSON body can't be sent from another site without the browser
  // asking first, and the Origin must be ours.
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return json({ error: 'Wrong site' }, 403);
  if (!(request.headers.get('Content-Type') || '').includes('application/json')) return json({ error: 'JSON only' }, 415);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'Bad JSON' }, 400); }

  const data = await load(env);
  const now = new Date().toISOString();
  const clean = (v) => String(v ?? '').trim().slice(0, 300);

  if (body.action === 'add') {
    const name = clean(body.name);
    if (!name) return json({ error: 'Give the product a name.' }, 400);
    const short = slugify(name);
    let id = short || 'product', n = 2;
    while (data.products.some((p) => p.id === id)) id = `${short}-${n++}`;
    data.products.unshift({ id, name, short, price: '', buyUrl: '', plinkId: '', steps: STEPS.map(() => false), created: now, updated: now });
  } else {
    const p = data.products.find((x) => x.id === body.id);
    if (!p) return json({ error: 'That product is gone. Reload the page.' }, 404);
    if (body.action === 'delete') {
      data.products = data.products.filter((x) => x !== p);
    } else if (body.action === 'update') {
      if (Number.isInteger(body.step) && body.step >= 0 && body.step < STEPS.length) p.steps[body.step] = !!body.done;
      for (const f of FIELDS) if (body.fields && f in body.fields) p[f] = clean(body.fields[f]);
      if (body.fields && 'short' in body.fields) p.short = slugify(p.short);
      p.updated = now;
    } else {
      return json({ error: 'Unknown action' }, 400);
    }
  }
  await env.DOWNLOADS.put(KEY, JSON.stringify(data), { httpMetadata: { contentType: 'application/json' } });
  return json(data);
}

function slugify(s) {
  return String(s).toLowerCase().replace(/\.pdf$/, '').replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

function htmlHeaders() {
  return { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow' };
}

function render(data) {
  // </script> can't appear inside the JSON because "<" is escaped.
  const state = JSON.stringify(data).replace(/</g, '\\u003c');
  const steps = JSON.stringify(STEPS).replace(/</g, '\\u003c');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Product publishing checklists · Caring for My Caregivers</title>
<style>
  :root { --ink:#2f2229; --muted:#6d5a64; --line:#eadde3; --bg:#fdf7f9; --card:#fff; --berry:#93174c; --plum:#5a0a33; --ok:#2e7d4f; }
  @media (prefers-color-scheme: dark) { :root { --ink:#f4e9ee; --muted:#c3aeb9; --line:#3d2a34; --bg:#1c1318; --card:#271b22; --berry:#e27aa6; --plum:#f2b8d0; --ok:#7fd1a0; } }
  * { box-sizing: border-box; }
  body { margin:0; font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif; color:var(--ink); background:var(--bg); }
  main { max-width:780px; margin:0 auto; padding:20px 16px 48px; }
  header { display:flex; flex-wrap:wrap; gap:12px; align-items:baseline; justify-content:space-between; margin-bottom:6px; }
  h1 { font:600 1.5rem Georgia,serif; color:var(--plum); margin:0; }
  h2 { font-size:1rem; margin:22px 0 8px; color:var(--muted); font-weight:600; }
  header a { color:var(--berry); font-size:.92rem; }
  .intro { color:var(--muted); margin:0 0 14px; }
  form.add { display:flex; gap:8px; flex-wrap:wrap; }
  form.add input { flex:1 1 220px; }
  input[type=text] { font:inherit; padding:8px 10px; border:1px solid var(--line); border-radius:8px; background:var(--card); color:var(--ink); width:100%; }
  button { font:inherit; padding:8px 14px; border-radius:999px; border:1px solid var(--berry); background:var(--berry); color:#fff; cursor:pointer; }
  button.ghost { background:transparent; color:var(--berry); }
  button.link { border:0; background:none; color:var(--muted); text-decoration:underline; padding:4px 0; font-size:.88rem; }
  details.product { background:var(--card); border:1px solid var(--line); border-radius:12px; margin-bottom:10px; }
  summary { list-style:none; cursor:pointer; padding:12px 14px; display:grid; grid-template-columns:1fr auto; gap:4px 12px; align-items:center; }
  summary::-webkit-details-marker { display:none; }
  summary .name { font-weight:650; }
  summary .meta { color:var(--muted); font-size:.85rem; grid-column:1; }
  summary .pct { grid-row:1 / span 2; grid-column:2; font-size:.85rem; color:var(--muted); text-align:right; }
  .meter { grid-column:1 / -1; height:6px; background:var(--line); border-radius:999px; overflow:hidden; }
  .meter span { display:block; height:100%; background:var(--berry); }
  .product.finished .meter span { background:var(--ok); }
  .body { padding:0 14px 14px; }
  .fields { display:grid; grid-template-columns:repeat(auto-fit,minmax(210px,1fr)); gap:8px 12px; margin:4px 0 12px; }
  .fields label { font-size:.82rem; color:var(--muted); }
  ol { list-style:none; padding:0; margin:0; counter-reset:step; }
  li { border-top:1px solid var(--line); }
  li label { display:grid; grid-template-columns:28px 1fr; gap:10px; padding:10px 0; cursor:pointer; }
  li input { width:22px; height:22px; margin:2px 0 0; accent-color:var(--berry); }
  .t { font-weight:650; }
  .t::before { counter-increment:step; content:counter(step) ". "; color:var(--berry); }
  li.done { opacity:.6; }
  li.done .t { text-decoration:line-through; }
  code { font-size:.88em; background:var(--bg); border:1px solid var(--line); border-radius:4px; padding:0 4px; }
  code.url { display:inline-block; margin:4px 0; overflow-wrap:anywhere; }
  .actions { display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; margin-top:10px; }
  .tip { background:var(--card); border:1px dashed var(--berry); border-radius:12px; padding:12px 14px; margin-top:18px; }
  #status { position:fixed; bottom:12px; left:50%; transform:translateX(-50%); background:var(--plum); color:#fff; padding:6px 14px; border-radius:999px; font-size:.88rem; opacity:0; transition:opacity .2s; pointer-events:none; }
  #status.show { opacity:1; }
  #status.err { background:#b3261e; }
  .empty { color:var(--muted); }
</style></head><body><main>
<header>
  <h1>Product publishing checklists</h1>
  <a href="/admin/stats">Dashboard</a>
</header>
<p class="intro">One checklist per product, from finished PDF to on sale. Ticks save right away and show on every device.</p>
<form class="add" id="add"><input type="text" name="name" placeholder="New product name, e.g. Caregiver Morning Pages" aria-label="New product name" required><button type="submit">Add a product</button></form>
<h2>In progress</h2><div id="open"></div>
<h2>On sale</h2><div id="done"></div>
<p class="tip"><b>Tip:</b> use the file name without <code>.pdf</code> as the short name, so everything matches. For example <code>beyond-the-care.pdf</code> in R2 and <code>?product=beyond-the-care</code> on the Payment Link.</p>
<div id="status" role="status" aria-live="polite"></div>
<script>
(() => {
  let data = ${state};
  const STEPS = ${steps};
  const openIds = new Set();
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]);
  const status = document.getElementById('status');
  let timer;
  const say = (msg, err) => { status.textContent = msg; status.className = 'show' + (err ? ' err' : ''); clearTimeout(timer); timer = setTimeout(() => { status.className = ''; }, err ? 5000 : 1200); };

  async function send(body) {
    try {
      const res = await fetch(location.pathname, { method:'POST', headers:{ 'Content-Type':'application/json' }, body: JSON.stringify(body) });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(out.error || 'Could not save (' + res.status + ')');
      data = out; say('Saved');
      return true;
    } catch (e) { say(e.message + ' Your last change was not saved.', true); return false; }
  }

  const doneCount = (p) => p.steps.filter(Boolean).length;
  const FIELD_LABELS = [['name','Product name'],['short','Short name (R2 file name without .pdf)'],['price','Price'],['buyUrl','buy.stripe.com link'],['plinkId','plink_ ID'],['folder','CFMC - AI folder, e.g. 02_Books-and-Journals'],['pdfFile','Finished PDF there (READY)'],['descriptionFile','Store description file there'],['coverFile','Cover picture there (READY)']];

  function card(p) {
    const n = doneCount(p), finished = n === STEPS.length;
    const redirect = 'https://caringformycaregivers.com/thank-you?product=' + (p.short || 'SHORT-NAME') + '&session_id={CHECKOUT_SESSION_ID}';
    const updated = new Date(p.updated).toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' });
    return '<details class="product' + (finished ? ' finished' : '') + '" data-id="' + esc(p.id) + '"' + (openIds.has(p.id) ? ' open' : '') + '>' +
      '<summary><span class="name">' + esc(p.name) + '</span><span class="pct">' + n + ' of ' + STEPS.length + '</span>' +
      '<span class="meta">' + (finished ? 'On sale' : 'Next: ' + esc(STEPS[p.steps.indexOf(false)][0])) + ' · updated ' + esc(updated) + '</span>' +
      '<span class="meter"><span style="width:' + Math.round(n / STEPS.length * 100) + '%"></span></span></summary>' +
      '<div class="body"><div class="fields">' +
        FIELD_LABELS.map(([f, label]) => '<label>' + label + '<input type="text" data-field="' + f + '" value="' + esc(p[f]) + '"></label>').join('') +
      '</div><ol>' +
        STEPS.map(([t, html], i) => '<li class="' + (p.steps[i] ? 'done' : '') + '"><label><input type="checkbox" data-step="' + i + '"' + (p.steps[i] ? ' checked' : '') + '><span><span class="t">' + t + '</span><br>' +
          html.replace(/<code class="url" data-redirect>[^<]*<\\/code>/, '<code class="url">' + esc(redirect) + '</code>') + '</span></label></li>').join('') +
      '</ol><div class="actions"><button type="button" class="ghost" data-copy>Copy details for Claude</button><button type="button" class="link" data-delete>Delete this checklist</button></div></div></details>';
  }

  function draw() {
    const open = data.products.filter((p) => doneCount(p) < STEPS.length);
    const done = data.products.filter((p) => doneCount(p) === STEPS.length);
    document.getElementById('open').innerHTML = open.length ? open.map(card).join('') : '<p class="empty">Nothing in progress. Add a product above to start one.</p>';
    document.getElementById('done').innerHTML = done.length ? done.map(card).join('') : '<p class="empty">None yet.</p>';
  }

  document.getElementById('add').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = e.target.elements.name;
    if (await send({ action:'add', name: input.value })) { openIds.add(data.products[0].id); input.value = ''; draw(); }
  });

  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (d.matches && d.matches('details.product')) d.open ? openIds.add(d.dataset.id) : openIds.delete(d.dataset.id);
  }, true);

  document.addEventListener('change', async (e) => {
    const box = e.target.closest('[data-step]');
    const field = e.target.closest('[data-field]');
    const id = e.target.closest('details.product')?.dataset.id;
    if (!id) return;
    if (box) await send({ action:'update', id, step: Number(box.dataset.step), done: box.checked });
    else if (field) await send({ action:'update', id, fields: { [field.dataset.field]: field.value } });
    else return;
    draw();
  });

  document.addEventListener('click', async (e) => {
    const d = e.target.closest('details.product');
    if (!d) return;
    const p = data.products.find((x) => x.id === d.dataset.id);
    if (e.target.closest('[data-copy]')) {
      const text = 'New product for the Store:\\n' +
        'Name: ' + p.name + '\\nPrice: ' + (p.price || '?') + '\\nShort name: ' + (p.short || '?') +
        '\\nR2 file name: ' + (p.short ? p.short + '.pdf' : '?') + '\\nBuy link: ' + (p.buyUrl || '?') + '\\nplink ID: ' + (p.plinkId || '?') +
        '\\nCFMC - AI folder: ' + (p.folder || '?') + '\\nPDF: ' + (p.pdfFile || '?') + '\\nDescription: ' + (p.descriptionFile || '?') + '\\nCover: ' + (p.coverFile || '?');
      try { await navigator.clipboard.writeText(text); say('Copied'); } catch { say('Could not copy on this device', true); }
    } else if (e.target.closest('[data-delete]')) {
      if (!confirm('Delete the checklist for "' + p.name + '"? This does not change the Store.')) return;
      openIds.delete(p.id);
      if (await send({ action:'delete', id: p.id })) draw();
    }
  });

  draw();
})();
</script>
</main></body></html>`;
}
