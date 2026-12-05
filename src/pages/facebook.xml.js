// Feed for posting blog articles to Kristen's Facebook Page (via IFTTT).
// Each item carries the post's FULL text as plain text, plus a photo, so Facebook
// readers can read the whole post without leaving Facebook. /rss.xml stays the normal feed.
import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import site from '../data/site.json';

// Turn a Markdown post body into readable plain text for a Facebook caption.
function toPlainText(md) {
  return md
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // images
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1') // links -> link text
    .replace(/<[^>]+>/g, '') // stray HTML
    .replace(/^#{1,6}\s+/gm, '') // headings
    .replace(/^\s*>\s?/gm, '') // quotes
    .replace(/^\s*[-*+]\s+/gm, '• ') // bullet lists
    .replace(/(\*\*|__)(.+?)\1/g, '$2') // bold
    .replace(/(\*|_)(.+?)\1/g, '$2') // italics
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*(-{3,}|\*{3,})\s*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function GET(context) {
  // Only posts dated on/after facebookFeedSince go to Facebook. Older posts (the archive being
  // backfilled with their original dates) were already on Facebook, so they are skipped.
  const since = new Date(site.facebookFeedSince || '1970-01-01');
  const posts = site.comingSoon ? [] : (await getCollection('blog', ({ data }) => !data.draft && data.date >= since))
    .sort((a, b) => b.data.date.valueOf() - a.data.date.valueOf());
  const abs = (path) => new URL(path, context.site).href;
  return rss({
    title: `${site.name} (Facebook)`,
    description: site.tagline,
    site: context.site,
    xmlns: { media: 'http://search.yahoo.com/mrss/' },
    items: posts.map((p) => {
      const image = abs(p.data.image || '/images/og.jpg');
      const text = `${p.data.title}\n\n${toPlainText(p.body || '')}\n\n💜 You can also find this on caringformycaregivers.com`;
      return {
        title: p.data.title,
        description: text,
        pubDate: p.data.date,
        link: `/blog/${p.id}/`,
        customData: `<media:content url="${image}" medium="image" />`,
      };
    }),
  });
}
