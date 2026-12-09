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

  // Stripe → Payment Links. One link per button.
  PAYMENT_LINKS: {
    monthly:    "",   // $15 / month
    quarterly:  "",   // $30 / 3 months
    semiannual: "",   // $40 / 6 months
    yearly:     "",   // $50 / year
    biennial:   "",   // $100 / 2 years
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
