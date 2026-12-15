// Link previews for gift certificates (/gift?...&occasion=...&to=...&from=...).
//
// The /gift page fills itself in with JavaScript, but Messenger, Facebook, iMessage and
// email apps only read the page's <meta> tags. So this Worker route serves the same
// static page with its preview tags swapped for the gift's occasion: a themed picture
// (public/images/gift/og-<occasion>.jpg) and a title like "Merry Christmas, Kristen!".
import productList from '../src/data/products.json';

const OCCASIONS = {
  christmas: 'Merry Christmas',
  birthday: 'Happy Birthday',
  justbecause: 'Just Because',
  thinking: 'Thinking of You',
};
const ALIASES = { gift: 'justbecause', thanks: 'justbecause' };
const clean = (s, n) => (s || '').replace(/\s+/g, ' ').trim().slice(0, n);

export async function handleGiftPage(request, env, url) {
  const assetUrl = new URL('/gift/', url.origin);
  const res = await env.ASSETS.fetch(new Request(assetUrl, request));
  if (!res.ok || !(res.headers.get('Content-Type') || '').includes('text/html')) return res;

  const p = url.searchParams;
  const asked = p.get('occasion') || '';
  const occasion = OCCASIONS[asked] ? asked : (ALIASES[asked] || 'christmas');
  const to = clean(p.get('to'), 60);
  const from = clean(p.get('from'), 60);
  const product = productList.find((x) => x.slug === p.get('product'));

  const title = `${OCCASIONS[occasion]}${to ? `, ${to}` : ''}! A gift for you`;
  const description = `${from ? `${from} sent you` : "You've been sent"} ${product ? `"${product.name}" by Kristen Dean` : 'a gift'} from Caring for My Caregivers. Tap to open your gift.`;
  const pageUrl = new URL(url);
  pageUrl.protocol = 'https:';
  const image = `https://${url.host}/images/gift/og-${occasion}.jpg`;

  const set = (value) => ({ element(el) { el.setAttribute('content', value); } });
  const out = new HTMLRewriter()
    .on('title', { element(el) { el.setInnerContent(title); } })
    .on('meta[property="og:title"]', set(title))
    .on('meta[property="og:description"]', set(description))
    .on('meta[name="description"]', set(description))
    .on('meta[property="og:image"]', set(image))
    // Facebook follows the canonical link and og:url. Point both at this exact gift link,
    // or it reads /gift/ without the names and shows a generic preview.
    .on('link[rel="canonical"]', { element(el) { el.setAttribute('href', pageUrl.toString()); } })
    .on('head', {
      element(el) {
        el.append(
          `<meta property="og:url" content="${escapeAttr(pageUrl.toString())}">` +
          `<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">` +
          `<meta property="og:image:alt" content="${OCCASIONS[occasion]}: a gift from Caring for My Caregivers">` +
          `<meta name="twitter:card" content="summary_large_image">`,
          { html: true },
        );
      },
    })
    .transform(res);
  const headers = new Headers(out.headers);
  headers.set('Cache-Control', 'no-store');
  return new Response(out.body, { status: out.status, headers });
}

function escapeAttr(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
