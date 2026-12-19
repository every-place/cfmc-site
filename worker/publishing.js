// Private "Product publishing checklist" at /admin/publishing: the steps from a finished
// PDF to a product on sale in the Store. Same password as /admin/stats (DASHBOARD_PASSWORD).
// The ticks are saved only in the browser that ticks them (localStorage), so one person can
// work through a product and pick up where they left off; "Start a new product" clears them.

import { checkPassword } from './dashboard.js';

const REDIRECT = 'https://caringformycaregivers.com/thank-you?product=SHORT-NAME&session_id={CHECKOUT_SESSION_ID}';

const STEPS = [
  ['Start', 'Take the finished PDF from the <b>Products</b> folder in Aaron’s own Dropbox, not the CFMC&nbsp;-&nbsp;AI folder.'],
  ['Rename', 'Lowercase words with dashes, like <code>beyond-the-care.pdf</code>. This is the R2 file name.'],
  ['Upload', 'Put it in the CFMC site’s R2 storage (Cloudflare → R2 → bucket <code>cfmc-downloads</code>) with that exact name.'],
  ['Stripe product', 'Add it to the Stripe Product catalog with its name and price.'],
  ['Payment Link', 'Create a Payment Link for that product.'],
  ['Redirect', `On the Payment Link’s <b>After payment</b> tab, choose “Don’t show confirmation page” and redirect to the thank-you page with <code>?product=</code> and the short name, the same way as Beyond the Care:<br><code class="url">${REDIRECT}</code><br>Replace <code>SHORT-NAME</code> and keep <code>{CHECKOUT_SESSION_ID}</code> exactly as it is.`],
  ['Send Claude', 'The <code>buy.stripe.com</code> link, the <code>plink_</code> ID, the R2 file name, the name and price, and the short name.'],
  ['Build', 'Claude adds it to the Store.'],
  ['Approve', 'Kristen OKs the Store text and the thank-you letter on the preview.'],
  ['Test', 'Aaron makes a test purchase and checks that the download works.'],
  ['Live', 'It goes on sale.'],
];

export async function handlePublishing(request, env) {
  const denied = await checkPassword(request, env);
  if (denied) return denied;
  return new Response(render(), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

function render() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Product publishing checklist · Caring for My Caregivers</title>
<style>
  :root { --ink:#2f2229; --muted:#6d5a64; --line:#eadde3; --bg:#fdf7f9; --card:#fff; --berry:#93174c; --plum:#5a0a33; }
  @media (prefers-color-scheme: dark) { :root { --ink:#f4e9ee; --muted:#c3aeb9; --line:#3d2a34; --bg:#1c1318; --card:#271b22; --berry:#e27aa6; --plum:#f2b8d0; } }
  * { box-sizing: border-box; }
  body { margin:0; font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif; color:var(--ink); background:var(--bg); }
  main { max-width:760px; margin:0 auto; padding:20px 16px 48px; }
  header { display:flex; flex-wrap:wrap; gap:12px; align-items:baseline; justify-content:space-between; margin-bottom:6px; }
  h1 { font:600 1.5rem Georgia,serif; color:var(--plum); margin:0; }
  header a { color:var(--berry); font-size:.92rem; }
  .intro { color:var(--muted); margin:0 0 16px; }
  ol { list-style:none; padding:0; margin:0; counter-reset:step; }
  li { background:var(--card); border:1px solid var(--line); border-radius:12px; margin-bottom:8px; }
  label { display:grid; grid-template-columns:28px 1fr; gap:10px; padding:12px 14px; cursor:pointer; }
  input { width:22px; height:22px; margin:2px 0 0; accent-color:var(--berry); }
  .t { font-weight:650; }
  .t::before { counter-increment:step; content:counter(step) ". "; color:var(--berry); }
  li.done { opacity:.6; }
  li.done .t { text-decoration:line-through; }
  code { font-size:.88em; background:var(--bg); border:1px solid var(--line); border-radius:4px; padding:0 4px; }
  code.url { display:inline-block; margin:4px 0; overflow-wrap:anywhere; }
  .tip { background:var(--card); border:1px dashed var(--berry); border-radius:12px; padding:12px 14px; margin-top:14px; }
  .bar { display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; margin-top:16px; color:var(--muted); font-size:.92rem; }
  button { font:inherit; padding:8px 14px; border-radius:999px; border:1px solid var(--berry); background:var(--berry); color:#fff; cursor:pointer; }
</style></head><body><main>
<header>
  <h1>Product publishing checklist</h1>
  <a href="/admin/stats">Dashboard</a>
</header>
<p class="intro">From finished PDF to on sale in the Store. Tick each step as you go; the ticks stay on this device.</p>
<ol>
${STEPS.map(([title, text], i) => `  <li><label><input type="checkbox" data-step="${i}"><span><span class="t">${title}</span><br>${text}</span></label></li>`).join('\n')}
</ol>
<p class="tip"><b>Tip:</b> use the file name without <code>.pdf</code> as the short name, so everything matches. For example <code>beyond-the-care.pdf</code> in R2 and <code>?product=beyond-the-care</code> on the Payment Link.</p>
<div class="bar"><span id="count"></span><button type="button" id="reset">Start a new product</button></div>
<script>
(() => {
  const KEY = 'cfmc-publishing-checklist';
  const boxes = [...document.querySelectorAll('input[data-step]')];
  const count = document.getElementById('count');
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch {}
  const show = () => {
    boxes.forEach((b) => b.closest('li').classList.toggle('done', b.checked));
    count.textContent = boxes.filter((b) => b.checked).length + ' of ' + boxes.length + ' done';
  };
  boxes.forEach((b, i) => {
    b.checked = !!saved[i];
    b.addEventListener('change', () => {
      try { localStorage.setItem(KEY, JSON.stringify(boxes.map((x) => x.checked))); } catch {}
      show();
    });
  });
  document.getElementById('reset').addEventListener('click', () => {
    if (!boxes.some((b) => b.checked)) return;
    boxes.forEach((b) => { b.checked = false; });
    try { localStorage.removeItem(KEY); } catch {}
    show();
  });
  show();
})();
</script>
</main></body></html>`;
}
