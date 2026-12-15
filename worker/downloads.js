// Paid downloads for the Store (see src/data/products.json).
//
// Flow: the buyer pays on a Stripe Payment Link. Stripe sends them back to
//   /thank-you?session_id={CHECKOUT_SESSION_ID}
// and the button there opens /download/<product>?session_id=... . This Worker asks
// Stripe whether that checkout session was paid. If it was, it streams the PDF from the
// private R2 bucket "cfmc-downloads". The PDF is never in ./dist, so it can't be
// downloaded without paying.
//
// Cloudflare secrets (Worker > Settings > Variables and Secrets):
//   STRIPE_SECRET_KEY            a Stripe restricted key with "Checkout Sessions: Read"
//   <PRODUCT>_PAYMENT_LINK       optional, per product (e.g. HEART_JOURNAL_PAYMENT_LINK):
//                                the Payment Link id (plink_...) so only purchases from
//                                that link unlock that product's file

// Products and their R2 file names live in src/data/products.json (shared with the Store page).
import productList from '../src/data/products.json';
const PRODUCTS = Object.fromEntries(productList.map((p) => [p.slug, {
  name: p.name,
  object: p.file, // file name inside the R2 bucket
  filename: p.downloadName, // name the buyer's device saves
  paymentLinkEnv: p.paymentLinkEnv,
  paymentLinkId: p.paymentLinkId, // plink_... (not secret); env var overrides
  onSale: Boolean(p.buyUrl),
}]));
// With more than one product on sale, each must name its Payment Link, or a receipt
// for one product could unlock another.
const ON_SALE = productList.filter((p) => p.buyUrl).length;

// A buyer (or the person they gave it to) can download for this long after paying.
const DOWNLOAD_WINDOW_DAYS = 365;

export async function handleDownload(request, env, url) {
  const slug = url.pathname.replace(/^\/download\//, '').replace(/\/$/, '');
  const product = PRODUCTS[slug];
  if (!product || !product.onSale) return message(404, "We couldn't find that download.");

  const sessionId = url.searchParams.get('session_id') || '';
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) {
    return message(400, 'This download link is missing its purchase code. Please use the link on your thank-you page or in your receipt email.');
  }
  if (!env.STRIPE_SECRET_KEY || !env.DOWNLOADS) {
    return message(503, 'Downloads are not set up yet. Please email us and we will send your download right away.');
  }

  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`, {
    headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` },
  });
  if (res.status === 404) return message(403, "We couldn't find that purchase. Please check the link, or email us and we'll help.");
  if (!res.ok) return message(502, 'We could not confirm your purchase just now. Please try again in a minute.');
  const session = await res.json();

  const paid = session.status === 'complete' && ['paid', 'no_payment_required'].includes(session.payment_status);
  if (!paid) return message(402, "This purchase isn't complete yet. If you just paid, wait a minute and try again.");

  const expectedLink = env[product.paymentLinkEnv] || product.paymentLinkId;
  if (!expectedLink && ON_SALE > 1) {
    return message(503, 'Your purchase is confirmed, but this download is not fully set up yet. Please email us and we will send it right away.');
  }
  if (expectedLink && session.payment_link !== expectedLink) {
    return message(403, 'This purchase is for a different product.');
  }

  const ageDays = (Date.now() / 1000 - session.created) / 86400;
  if (ageDays > DOWNLOAD_WINDOW_DAYS) {
    return message(410, 'This download link has expired. Please email us with your receipt and we will send a fresh one.');
  }

  const file = await env.DOWNLOADS.get(product.object);
  if (!file) return message(503, 'Your purchase is confirmed, but the file is missing on our side. Please email us and we will send it right away.');

  return new Response(file.body, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${product.filename}"`,
      'Content-Length': String(file.size),
      'Cache-Control': 'private, no-store',
      'X-Robots-Tag': 'noindex',
    },
  });
}

function message(status, text) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Download | Caring for My Caregivers</title></head>
<body style="font-family:system-ui,sans-serif;background:#fff8f8;color:#3a1f2b;padding:48px 20px;text-align:center;line-height:1.6">
<p style="max-width:520px;margin:0 auto 24px">${escapeHtml(text)}</p>
<p><a href="mailto:kristen@caringformycaregivers.com" style="color:#93174c">kristen@caringformycaregivers.com</a></p>
</body></html>`;
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
