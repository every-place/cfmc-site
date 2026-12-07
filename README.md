# Caring for My Caregivers

Website for [caringformycaregivers.com](https://caringformycaregivers.com): encouragement, tips, and resources for dementia and Alzheimer's caregivers, by Kristen Dean.

Built with [Astro](https://astro.build) as a static site and hosted on Cloudflare (Workers static assets).

## Pages

| Page | File |
| --- | --- |
| Home | `src/pages/index.astro` |
| About Kristen | `src/pages/about.astro` |
| Grandma Rose & Lily | `src/pages/stories.astro` (the only page that uses the story artwork) |
| Blog | `src/pages/blog/` with posts in `src/content/blog/*.md` |
| Caregiver Resources | `src/pages/resources.astro` with the list in `src/data/resources.json` |
| Contact | `src/pages/contact.astro` |

Site-wide settings (contact email, Facebook / YouTube / Instagram links) live in `src/data/site.json`. Links left blank are hidden. Store products (Heart Journal, Dementia Care Cards, ...) live in `src/data/products.json`; see "Selling downloads" below.

**Branding:** colors and fonts come from the official logo (`public/images/logo.webp`) and The Caregiver's Heart Journal: berry/plum, blush pink and lavender, with Playfair Display headings and Great Vibes script accents. Tokens are at the top of `src/styles/global.css`.

## Coming Soon switch

While `"comingSoon": true` is set in `src/data/site.json`, every page shows only a Coming Soon page (logo, contact email, caregiver support line), search engines are told not to index it, and the sitemap and RSS feed are empty. The blog editor at `/admin` keeps working, so posts can be written before launch. **To launch, change it to `false` and commit.**

## Selling downloads (Heart Journal and other paid PDFs)

Buyers pay on a **Stripe Payment Link**. Stripe sends them to `/thank-you?session_id=...`, and the download button there hits `/download/heart-journal`. `worker/downloads.js` asks Stripe whether that checkout was paid, then streams the PDF from the private R2 bucket `cfmc-downloads`. The PDF is never in `public/` or `dist/`. Links work for 60 days after purchase.

One-time setup:

1. **R2 bucket** (do this before merging, or the deploy fails): Cloudflare → **R2 Object Storage** → **Create bucket** → name `cfmc-downloads`. Open it → **Upload** the approved journal PDF and name it exactly `heart-journal.pdf`.
2. **Stripe Payment Link:** Stripe → **Product catalog** → **Add product** ("The Caregiver's Heart Journal", one-time price). Then **Payment Links** → **New** → that product → **After payment** tab → **Don't show confirmation page** → redirect to `https://caringformycaregivers.com/thank-you?session_id={CHECKOUT_SESSION_ID}`. Create it and copy the link (`https://buy.stripe.com/...`) and its id (`plink_...`).
3. **Stripe key:** Stripe → **Developers** → **API keys** → **Create restricted key** → give it **Checkout Sessions: Read** only → copy it (`rk_live_...`).
4. **Cloudflare secrets:** Workers & Pages → `cfmc-site` → **Settings** → **Variables and Secrets** → **Add**, type **Secret**: `STRIPE_SECRET_KEY` = the restricted key, and `HEART_JOURNAL_PAYMENT_LINK` = the `plink_...` id.
5. **Button:** put the `https://buy.stripe.com/...` link in that product's `buyUrl` in `src/data/products.json`, and its `plink_...` id in `paymentLinkId`. The buy button appears on the Store page (and the Coming Soon page).

### Adding another product to the Store
1. Add an entry to `src/data/products.json` (copy an existing one): `slug`, text, `image` (put the cover in `public/images/store/`), `file` (its name in the R2 bucket), leave `buyUrl` empty until ready.
2. Upload the PDF to the R2 bucket `cfmc-downloads` with that `file` name.
3. Make a Stripe Payment Link whose "after payment" redirect is `https://caringformycaregivers.com/thank-you?product=<slug>&session_id={CHECKOUT_SESSION_ID}`.
4. Fill in `buyUrl` and `paymentLinkId`. With more than one product on sale, every product needs its `paymentLinkId`, otherwise its download is refused (so one receipt can't unlock another product).

To replace the PDF later, upload a new `heart-journal.pdf` to the bucket. No code change is needed.

## Common edits

**New blog post:** add a file to `src/content/blog/`, e.g. `my-post.md`. The file name becomes the URL (`/blog/my-post`).

```md
---
title: "When Mom Forgot the Cookies"
description: "One sentence shown in the blog list."
date: 2026-12-01
---

Write the post here in plain text. Blank lines start new paragraphs.
```

Set `draft: true` to hide a post. Kristen normally uses the blog editor instead (below).

## Blog editor (/admin)

Kristen writes posts at **https://caringformycaregivers.com/admin**, on a computer, phone, or tablet. It's [Sveltia CMS](https://github.com/sveltia/sveltia-cms): a Word-like editor with photo upload. Each **Save** commits the post to `main` on GitHub, and Cloudflare redeploys the site in a minute or two. On a phone or tablet she can use **Add to Home Screen** to get an app icon for it.

- Editor settings (fields, photo folder, the Caregiver Resources editor): `public/admin/config.yml`
- Sign-in: `worker/index.js`, a small Worker that handles only `/admin` and `/oauth/*`. Everything else is served straight from `dist`.
- Photos are resized to 1600px and saved as WebP in `public/images/blog/`.
- Kristen signs in with her own free GitHub account, which must be a collaborator on this repo.

### One-time setup

1. **GitHub OAuth app.** On GitHub: profile picture → **Settings** → **Developer settings** → **OAuth Apps** → **New OAuth App**.
   - Application name: `Caring for My Caregivers Editor`
   - Homepage URL: `https://caringformycaregivers.com`
   - Authorization callback URL: `https://caringformycaregivers.com/oauth/callback`
   - Click **Register application**, copy the **Client ID**, then click **Generate a new client secret** and copy it.
2. **Cloudflare secrets.** Cloudflare dashboard → **Workers & Pages** → `cfmc-site` → **Settings** → **Variables and Secrets** → **Add**. Type **Secret**, name `GITHUB_CLIENT_ID`, paste the Client ID, then **Deploy**. Repeat for `GITHUB_CLIENT_SECRET` with the client secret.
3. **Kristen's login.** She creates a free account at https://github.com/signup (her site email works). Then on this repo: **Settings** → **Collaborators** → **Add people** → her username. She accepts the invitation email.

To test locally, put the same two values in a `.dev.vars` file (git-ignored), run `npm run build` and `npx wrangler dev`.

**Add a local resource:** add an entry to the `local` list in `src/data/resources.json`. Entries are grouped by `location`:

```json
{ "location": "Texas: Dallas area", "name": "Example Support Group", "url": "https://example.org", "phone": "555-555-5555", "description": "Meets the first Tuesday of each month." }
```

## Business dashboard (/admin/stats)

A private page with website visitors (Cloudflare Web Analytics), Stripe sales and Zoho Campaigns list sizes, fetched live each time it opens (see `worker/dashboard.js`). Pick "Last 7 days" or "Last 30 days" at the top. Each source shows a setup note until it is connected.

Setup (Workers & Pages → `cfmc-site` → **Settings** → **Variables and Secrets**):

1. `DASHBOARD_PASSWORD` (Secret): the page's password. The browser asks for a user name and password; any user name works.
2. Turn on **Analytics & Logs → Web Analytics** for caringformycaregivers.com (automatic setup).
3. `CF_ACCOUNT_ID`: the Account ID shown on the Cloudflare account home page (right side).
4. `CF_ANALYTICS_TOKEN` (Secret): My Profile → API Tokens → Create Token → Custom token, permission **Account → Account Analytics → Read**, for this account only.
5. Sales use the existing `STRIPE_SECRET_KEY`. Email lists use the existing Zoho secrets once the Zoho sign-in works.

## Run locally

```sh
npm install
npm run dev      # http://localhost:4321
npm run build    # outputs to dist/
```

## Deploying on Cloudflare

The site deploys as a Cloudflare Worker with static assets (config in `wrangler.jsonc`). In the Cloudflare dashboard: **Workers & Pages → Create application → Import a repository**, pick `cfmc-site`, name the project `cfmc-site` (it must match `name` in `wrangler.jsonc`), build command `npm run build`, deploy command `npx wrangler deploy`. Every push to `main` redeploys. The `routes` in `wrangler.jsonc` attach caringformycaregivers.com and www automatically on deploy.

It also works on classic Cloudflare Pages (preset Astro, build `npm run build`, output `dist`).

When adding the custom domain, only the `@` and `www` web records change. Never edit the Zoho email records (MX, the SPF TXT record, and `zoho._domainkey`).

## Planned later

Stripe memberships (including international), a downloads store for the activity book, and a Patreon/Facebook tie-in. The blog schema already has a `membersOnly` flag reserved for the membership phase.
