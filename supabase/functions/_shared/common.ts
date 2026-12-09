// Shared helpers for VEYRA AI edge functions.
import { createClient, SupabaseClient, User } from "npm:@supabase/supabase-js@2.119.2";

export const cors = {
  // "*" is safe here: requests are authorised by the user's token, not by cookies.
  // It also lets both veyraai.cc and www.veyraai.cc (and Vercel previews) call the functions.
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

/** Supabase client with the service role key (bypasses RLS). Server only. */
export function admin(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, serverKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * The server-only key. Supabase injects it into Edge Functions automatically:
 * legacy projects as SUPABASE_SERVICE_ROLE_KEY, projects on the new API keys
 * as SUPABASE_SECRET_KEYS (JSON). It is never sent to the browser.
 */
function serverKey(): string {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  const json = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (json) {
    try {
      const keys = JSON.parse(json) as Record<string, string>;
      const k = keys.default ?? Object.values(keys)[0];
      if (k) return k;
    } catch { /* fall through */ }
  }
  const own = Deno.env.get("VEYRA_SECRET_KEY"); // optional manual fallback, set via `supabase secrets set`
  if (own) return own;
  throw new Error("No Supabase server key available to the function.");
}

/** Returns the logged-in user from the request's Authorization header, or null. */
export async function getUser(req: Request, db: SupabaseClient): Promise<User | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}

// ---------------- Models & prices (credits) ----------------
// The server decides the cost: the browser only sends the model key.
// Inputs follow each model's schema on fal.ai (checked 2026-12-10).
type Aspect = "1:1" | "16:9" | "9:16";
export type ModelDef = {
  kind: "image" | "video";
  id: string;
  label: string;
  cost: number;
  input: (prompt: string, aspect: Aspect) => Record<string, unknown>;
};

const FLUX_SIZE: Record<Aspect, string> = { "1:1": "square_hd", "16:9": "landscape_16_9", "9:16": "portrait_16_9" };

export const MODELS: Record<string, ModelDef> = {
  "flux-schnell": {
    kind: "image", id: "fal-ai/flux/schnell", label: "Flux Fast", cost: 2,
    input: (prompt, a) => ({ prompt, image_size: FLUX_SIZE[a], num_images: 1, enable_safety_checker: true, output_format: "jpeg" }),
  },
  "flux-dev": {
    kind: "image", id: "fal-ai/flux/dev", label: "Flux Standard", cost: 6,
    input: (prompt, a) => ({ prompt, image_size: FLUX_SIZE[a], num_images: 1, enable_safety_checker: true, output_format: "jpeg" }),
  },
  "flux-ultra": {
    kind: "image", id: "fal-ai/flux-pro/v1.1-ultra", label: "Flux Ultra HD", cost: 15,
    input: (prompt, a) => ({ prompt, aspect_ratio: a, num_images: 1, safety_tolerance: "2", output_format: "jpeg" }),
  },
  "seedance-lite": {
    kind: "video", id: "fal-ai/bytedance/seedance/v1/lite/text-to-video", label: "Seedance Lite · 720p · 5s", cost: 35,
    input: (prompt, a) => ({ prompt, aspect_ratio: a, resolution: "720p", duration: "5", enable_safety_checker: true }),
  },
  "seedance-pro": {
    kind: "video", id: "fal-ai/bytedance/seedance/v1/pro/text-to-video", label: "Seedance Pro · 1080p · 5s", cost: 120,
    input: (prompt, a) => ({ prompt, aspect_ratio: a, resolution: "1080p", duration: "5", enable_safety_checker: true }),
  },
};

export const FAL_KEY = () => Deno.env.get("FAL_KEY")!;

/** Is this user an admin? (profiles.is_admin, set only in the database) */
export async function isAdmin(db: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await db.from("profiles").select("is_admin").eq("id", userId).maybeSingle();
  return !!data?.is_admin;
}
