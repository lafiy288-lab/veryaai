// =============================================================
// VEYRA AI — site configuration. Fill these in (see SETUP.md).
// These values are PUBLIC (safe to put in the browser).
// Never put secret keys (sk_..., service_role, FAL_KEY) here.
// =============================================================
window.VEYRA_CONFIG = {
  // Supabase → Project Settings → API
  SUPABASE_URL: "https://ilrpcfykotwnznlzhkjr.supabase.co",
  // Publishable key (public, safe in the browser). Never put the Secret / service_role key here.
  SUPABASE_ANON_KEY: "sb_publishable_DqZX1yyfwm7p3R8_l3GrOg_j7Tco22b",

  // Show "Continue with Google" on the login page (enable Google in Supabase → Auth → Providers first)
  GOOGLE_LOGIN: false,

  // Payment links (Stripe or HitPay). One link per button.
  PAYMENT_LINKS: {
    monthly:    "https://checkout.hit-pay.com/payment-request/@veyraai/a391caf7-9a1f-49e1-a21b-809be01217e0/checkout",   // $15 / month
    quarterly:  "https://checkout.hit-pay.com/payment-request/@veyraai/a391cb34-c1ba-4814-81f7-b3dfe74c76af/checkout",   // $30 / 3 months
    semiannual: "https://checkout.hit-pay.com/payment-request/@veyraai/a391cadc-1cf3-4edb-9c91-3df0e76ad8fc/checkout",   // $40 / 6 months
    yearly:     "https://checkout.hit-pay.com/payment-request/@veyraai/a391caab-8165-4cb8-a7a7-6cdbe604f7eb/checkout",   // $50 / year
    biennial:   "https://checkout.hit-pay.com/payment-request/@veyraai/a391ca2f-7057-4fda-82be-468c592925d0/checkout",   // $100 / 2 years
  },

  // Stripe → Settings → Billing → Customer portal → "Login link"
  BILLING_PORTAL_URL: "",

  // Models shown in the Studio. Costs are for display only: the server
  // (supabase/functions/_shared/common.ts) decides the real cost.
  MODELS: [
    { key: "flux-schnell",  kind: "image", label: "Flux Fast",      note: "Quick drafts",           cost: 2 },
    { key: "flux-dev",      kind: "image", label: "Flux Standard",  note: "Best balance",            cost: 6, default: true },
    { key: "flux-ultra",    kind: "image", label: "Flux Ultra HD",  note: "Highest detail",          cost: 15 },
    { key: "seedance-lite", kind: "video", label: "Seedance Lite",  note: "720p · 5 seconds",        cost: 35, default: true },
    { key: "seedance-pro",  kind: "video", label: "Seedance Pro",   note: "1080p · 5 seconds",       cost: 120 },
  ],
};
