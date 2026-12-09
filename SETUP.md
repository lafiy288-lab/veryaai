# VEYRA AI — Setup guide (accounts, generation, Stripe)

Kifach khdam: l-client **khasso ykon 3ndo compte** bach ydkhol l-Studio (`app.html`) w ygenerer image wla video.
Kol generation katkhssar credits. Credits kayjiw mn l-plan li khlless 3lih f Stripe.

```
Visitor ──► Sign up / Log in (auth.html)  ──► Studio (app.html)  ──► generate ──► fal.ai (AI)
                 Supabase Auth                    checks credits         ▲
Pay button ──► Stripe Payment Link ──► webhook ──► adds credits ─────────┘
```

| Part | Service | Why |
|---|---|---|
| Accounts, database, file storage | **Supabase** (free plan OK) | login, credits, saved images/videos |
| AI image + video | **fal.ai** | one API key for image and Seedance video models |
| Payments | **Stripe** | subscriptions, intro prices, cancel, refunds |

---

## 1. Supabase (accounts + database)

1. Create a project on https://supabase.com.
2. **SQL Editor → New query** → paste all of `supabase/schema.sql` → **Run**.
3. **Authentication → URL Configuration**
   - Site URL: `https://www.veyraai.cc`
   - Redirect URLs: add `https://www.veyraai.cc/**`, `https://veyraai.cc/**` and `https://*-YOUR-VERCEL-TEAM.vercel.app/**` (for preview testing)
4. **Authentication → Providers → Email**: keep **Confirm email** ON (stops fake accounts).
   (Optional) enable **Google** and set `GOOGLE_LOGIN: true` in `assets/config.js`.
5. **Project Settings → API**: copy **Project URL** and **anon public** key into `assets/config.js`.

## 2. fal.ai (the AI)

1. Create an account on https://fal.ai, add billing, create an **API key**.
2. Check the model ids you want on https://fal.ai/models. Defaults in
   `supabase/functions/_shared/common.ts`:
   - image: `fal-ai/flux/dev` (6 credits)
   - video: `fal-ai/bytedance/seedance/v1/lite/text-to-video` (35 credits)
   You can change them without editing code with the secrets `FAL_IMAGE_MODEL` / `FAL_VIDEO_MODEL`.
   If you change costs, change them in **both** `common.ts` and `assets/config.js`.

## 3. Deploy the server functions

Install the Supabase CLI (https://supabase.com/docs/guides/cli), then in this folder:

```bash
supabase login
```

```bash
supabase link --project-ref YOUR_PROJECT_REF
```

```bash
supabase secrets set FAL_KEY=your_fal_key SITE_URL=https://veyraai.cc
```

```bash
supabase functions deploy generate
```

```bash
supabase functions deploy generation-status
```

```bash
supabase functions deploy stripe-webhook
```

## 4. Stripe (payments)

1. **Product catalog → Add product** → name `VEYRA AI Subscription`. Add 5 recurring prices:
   | Plan key | Price | Billing period | Credits per period |
   |---|---|---|---|
   | monthly | $15 | Monthly | 1,500 |
   | quarterly | $30 | Every 3 months | 3,000 |
   | semiannual | $40 | Every 6 months | 4,000 |
   | yearly | $50 | Yearly | 5,000 |
   | biennial | $100 | Every 2 years (custom: 24 months) | 10,000 |
2. **Payment Links**: one per price. After payment → redirect to `https://www.veyraai.cc/app?paid=1`.
   Paste each link into `PAYMENT_LINKS` in `assets/config.js`.
3. **Settings → Billing → Customer portal**: turn on (cancel, update card, invoices), copy the **login link** into `BILLING_PORTAL_URL`.
4. **Developers → Webhooks → Add endpoint**: `https://YOUR_PROJECT_REF.supabase.co/functions/v1/stripe-webhook`
   with events `checkout.session.completed`, `invoice.paid`, `customer.subscription.deleted`, `charge.refunded`.
5. Secrets (use your real `price_...` ids):

```bash
supabase secrets set STRIPE_SECRET_KEY=sk_test_xxx STRIPE_WEBHOOK_SECRET=whsec_xxx PRICE_CREDITS='{"price_MONTHLY":{"plan":"monthly","credits":1500},"price_3M":{"plan":"quarterly","credits":3000},"price_6M":{"plan":"semiannual","credits":4000},"price_1Y":{"plan":"yearly","credits":5000},"price_2Y":{"plan":"biennial","credits":10000}}'
```

Test first in Stripe **test mode** with card `4242 4242 4242 4242`.

## 5. Deploy the website (Vercel)

The site is static HTML: no build step. `vercel.json` adds clean URLs (`/terms`, `/app`),
security headers and redirects from the old site's addresses (`/login`, `/image`, `/pricing`…).
`.vercelignore` keeps `supabase/` and this file off the website.

## How it behaves

- New account → **20 free credits**, must confirm email first.
- `app.html` and `account.html` → redirect to login when not logged in.
- Pay buttons → redirect to sign-up when not logged in; otherwise open Stripe with the user id.
- Each payment (first purchase + every renewal) → credits **reset** to the plan amount for that period.
- Generation fails or is blocked by the safety filter → credits refunded automatically.
- Full refund in Stripe → credits set to 0. Subscription ends → plan back to `free`.
- Max 3 generations running at once per user.

## Security notes

- `assets/config.js` holds only public values. **Never** put `sk_...`, `whsec_...`, the
  `service_role` key or `FAL_KEY` in the website files — they live only in Supabase secrets.
- Users can read only their own profile, generations and files (Row Level Security).
  They cannot change their credits from the browser.
