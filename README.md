# Davimaxx

Davi Group's streaming platform, in two products on one account:

- **Davimaxx Music** (music.davimaxx.com): independent artists upload music they own. Listeners stream, follow, build playlists, tip artists and can take **Music Premium**.
- **Davimaxx TV** (tv.davimaxx.com): films and series from independent filmmakers. **Rent (48h) or buy** first; subscriptions (Standard, Premium) also exist.

Business rule everywhere: creators get **70%**, Davimaxx keeps **30%**. Every sale and tip is split when it happens and paid out monthly through Stripe Connect.

## Structure

```
apps/web                      Next.js website (App Router, TypeScript, Tailwind)
  src/app/(tv)                Davimaxx TV pages (served at / and on tv.davimaxx.com)
  src/app/music               Davimaxx Music pages (served at /music and on music.davimaxx.com)
  src/app/(account)           Shared sign-in, account and parental-control pages
  src/app/legal               Legal pages in French (mentions légales, CGU/CGV, privacy, cookies, takedown)
  src/app/admin/moderation    Moderation queue (uploads, reports, takedown notices)
  src/app/design              Design system preview
  src/proxy.ts                Sends each domain to its product; on/off switch per product
packages/core                 Shared logic: catalogues, plans, access rules, 70/30 split, statements,
                              age ratings, upload/takedown validation, design tokens
docs/costs.md                 Running costs (Cloudflare, Supabase, Stripe)
supabase/migrations           Database tables (run in order)
```

### Two products, one site

Live on Cloudflare Worker `davimax` with custom domains davimaxx.com, www.davimaxx.com, music.davimaxx.com and tv.davimaxx.com.

One deployment serves both domains. `proxy.ts` looks at the host name: `music.davimaxx.com/x` shows `/music/x`, `tv.davimaxx.com` shows the TV pages.
Set `DAVIMAX_MUSIC_ENABLED` or `DAVIMAX_TV_ENABLED` to `false` to keep one product on "coming soon" while the other is live.
On a neutral address (localhost, workers.dev) TV is at `/` and Music at `/music`.

### Access is decided on the server

Video and audio addresses are only sent to the browser after the server checks the viewer's plan, rentals and purchases
(`titleAccess`, `trackAccess`). In demo mode the "purchases" live in a cookie so the same checks run.
For real paid content, videos should come from Cloudflare Stream with signed, short-lived links.

Planned: `apps/mobile` (Expo, iOS/Android) and `apps/tv` (Android TV / Fire TV, then Tizen/webOS), both reusing `@davimax/core`.

## Run it

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # payments and 70/30 split, statements, access rules, routing, age ratings, uploads, contrast
npm run build
```

The MVP runs on demo data. Use the **Plans** page to switch between Free / Standard / Premium and preview ads and paywalls.

## Deploy (Cloudflare Workers)

The web app runs on Cloudflare Workers through the OpenNext adapter.

```bash
cd apps/web
npx wrangler login     # once
npm run preview        # build and run the Worker locally
npm run deploy         # build and deploy to <name>.workers.dev
```

Or connect the repo in **Cloudflare dashboard → Workers & Pages → Create → Import a repository**:
root directory `apps/web`, build command `npx opennextjs-cloudflare build`, deploy command `npx opennextjs-cloudflare deploy`.
Add the variables from `apps/web/.env.example` as **build variables** (the `NEXT_PUBLIC_*` ones are baked in at build time)
and as **secrets** on the Worker (the rest).

## Accounts and payments

Without keys, the site runs in **demo mode** (plan switcher, no sign-in). To switch on real accounts and billing:

1. **Supabase**: create a project, run `supabase/migrations/0001_profiles.sql` in the SQL editor, and copy the URL, anon key and service-role key.
   Under Authentication → URL configuration, set the site URL and add `<site>/auth/callback` as a redirect URL.
   Then run `supabase/migrations/0002_davimax_music_tv.sql` (Music Premium, rentals, tips, earnings, payouts, library)
   and `supabase/migrations/0003_trust_safety.sql` (uploads queue, reports, takedown notices, parental controls).
2. **Stripe**: create products *Standard* and *Premium* (TV), each with a monthly and a yearly recurring price, and *Music Premium* with a monthly price. Copy the five price ids.
   Turn on **Connect** (Express accounts) for creator payouts.
   Turn on the customer portal (Settings → Billing → Customer portal).
3. **Stripe webhook**: add an endpoint at `<site>/api/stripe/webhook` for `checkout.session.completed`,
   `customer.subscription.created|updated|deleted` and `account.updated` (also "events on connected accounts"), and copy its signing secret.
4. **Monthly payouts**: on the 5th of each month, run
   `curl -X POST <site>/api/admin/payouts -H "Authorization: Bearer $ADMIN_SECRET" -d month=YYYY-MM`.
   It builds each creator's statement from the earnings ledger and transfers their 70%. Running it twice pays nobody twice.
5. Put everything in `apps/web/.env.local` (local) or the Cloudflare variables (production).

A viewer's plan is only ever changed by the Stripe webhook, never by the browser.

## Environment variables

Copy `apps/web/.env.example` to `apps/web/.env.local`. Never commit real keys. In production, add them in Cloudflare
(**secret** = Worker secret; **build** = build variable, because `NEXT_PUBLIC_*` values are baked in at build time).

| Variable | Where | What it is |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | build | The site's public address, e.g. `https://tv.davimaxx.com` |
| `NEXT_PUBLIC_MUSIC_URL`, `NEXT_PUBLIC_TV_URL` | build | Product addresses once the domains are connected (empty: `/music` and `/` on one site) |
| `DAVIMAX_MUSIC_ENABLED`, `DAVIMAX_TV_ENABLED` | build | `false` shows "coming soon" for that product |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | build | Supabase project (Settings → API). Empty = demo mode |
| `SUPABASE_SERVICE_ROLE_KEY` | secret | Server-only key for webhooks, reports, takedowns and moderation |
| `STRIPE_SECRET_KEY` | secret | Stripe secret key (`sk_test_…` while testing) |
| `STRIPE_WEBHOOK_SECRET` | secret | Signing secret of the `/api/stripe/webhook` endpoint |
| `STRIPE_PRICE_STANDARD_MONTHLY`, `…_YEARLY`, `STRIPE_PRICE_PREMIUM_MONTHLY`, `…_YEARLY` | secret | TV plan price ids |
| `STRIPE_PRICE_MUSIC_PREMIUM_MONTHLY` | secret | Music Premium price id |
| `ADMIN_SECRET` | secret | Long random string that protects the monthly payout run |
| `MODERATOR_EMAILS` | secret | Comma-separated accounts allowed into `/admin/moderation` |
| `NEXT_PUBLIC_COMPANY_FORM`, `_CAPITAL`, `_RCS`, `_VAT`, `_ADDRESS`, `_DIRECTOR` | build | Davi Group details for the legal pages (from the Kbis). Shown as "[à compléter]" until set |
| `NEXT_PUBLIC_COMPANY_EMAIL`, `NEXT_PUBLIC_PRIVACY_EMAIL`, `NEXT_PUBLIC_LEGAL_EMAIL` | build | Contact addresses on the legal pages |
| `VAST_TAG_URL` | secret | VAST ad tag from the ad network (Google Ad Manager, etc.) for free-plan TV ad breaks. Empty = house promo. Test tag: Google's IMA sample `https://pubads.g.doubleclick.net/gampad/ads?iu=/21775744923/external/single_ad_samples&sz=640x480&cust_params=sample_ct%3Dlinear&ciu_szs=300x250%2C728x90&gdfp_req=1&output=vast&unviewed_position_start=1&env=vp&impl=s` |
| `NEXT_PUBLIC_CONSUMER_MEDIATOR` | build | Name and website of the consumer mediator (required in France) |

## Trust and safety

- **Uploads**: creators confirm they own the rights and accept a non-exclusive licence (70/30, versioned), give a French age rating
  for video and their SACEM IPI number if they are members. Checked in the browser and in `/api/uploads`; uploads wait in the moderation queue.
- **Age ratings**: Tous publics, -10, -12, -16, -18. **Parental controls** (`/account/parental`) hide and block titles above a limit, with a hashed 4-digit PIN.
- **Report button** on titles, albums and artists; **takedown form** at `/legal/takedown` (LCEN / DSA); moderators work in `/admin/moderation`.
- **Cookies**: only necessary cookies today; the banner makes "Refuser" as easy as "Accepter" and remembers the choice for 6 months.
- The legal pages are a draft: have a lawyer review them before launch.

## Roadmap

- ~~Auth and database (Supabase)~~
- ~~Checkout and recurring billing (Stripe Billing)~~
- ~~Creator payouts (Stripe Connect) with monthly statements~~
- ~~Davimaxx Music: artists, albums, playlists, follows, tips, Music Premium~~
- ~~TV rent/buy~~
- Real uploads: audio to Cloudflare R2, video to Cloudflare Stream (signed links)
- ~~Rights confirmation, French age ratings, moderation, legal pages~~
- ~~Davigoo design system (sand palette, liquid-glass controls)~~
- ~~Real ads via VAST tags (Google IMA SDK) at each break in `adSchedule`~~ (set `VAST_TAG_URL`)
- Mobile and TV apps

### Deploys

Add runtime settings such as `VAST_TAG_URL` as **Secrets** in Cloudflare (Settings → Variables and Secrets): plain-text dashboard variables are removed by the next `wrangler deploy`.


Cloudflare Workers Builds deploys `main` automatically (Worker **davimax**, Settings → Builds → Production branch = `main`). After reconnecting GitHub, check that setting: if it falls back to another branch, pushes to `main` only run `wrangler preview` and never go live. If pushes stop deploying, check Cloudflare → Workers & Pages → streamax → Settings → Build: a "disconnected from your Git account" banner means the GitHub connection must be reconnected (Manage, or Disconnect + Connect).
