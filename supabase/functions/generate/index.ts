// POST /functions/v1/generate
// Body: { model: "flux-dev" | ... (see MODELS), prompt: string, aspect?: "1:1" | "16:9" | "9:16" }
// Requires a logged-in user. Spends credits, then queues the job on fal.ai.
import { admin, cors, FAL_KEY, getUser, json, MODELS } from "../_shared/common.ts";

const ASPECTS = ["1:1", "16:9", "9:16"] as const;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const db = admin();
  const user = await getUser(req, db);
  if (!user) return json({ error: "Please log in to generate." }, 401);

  let body: { model?: string; kind?: string; prompt?: string; aspect?: string };
  try { body = await req.json(); } catch { return json({ error: "Invalid request." }, 400); }

  // Older pages sent only { kind }: map it to the default model.
  const key = body.model ?? (body.kind === "video" ? "seedance-lite" : "flux-dev");
  const model = MODELS[key];
  if (!model) return json({ error: "Choose a model." }, 400);
  const kind = model.kind;
  const prompt = (body.prompt ?? "").trim();
  const aspect = (ASPECTS as readonly string[]).includes(body.aspect ?? "") ? body.aspect as typeof ASPECTS[number] : "1:1";
  if (prompt.length < 3) return json({ error: "Write a longer prompt." }, 400);
  if (prompt.length > 1500) return json({ error: "Prompt is too long (max 1500 characters)." }, 400);


  // Do not allow more than 3 jobs running at the same time per user.
  const { count } = await db.from("generations").select("id", { count: "exact", head: true })
    .eq("user_id", user.id).in("status", ["queued", "running"]);
  if ((count ?? 0) >= 3) return json({ error: "You already have 3 generations in progress. Please wait." }, 429);

  // 1) Spend credits atomically.
  const { data: balance, error: spendErr } = await db.rpc("spend_credits", { p_user: user.id, p_amount: model.cost });
  if (spendErr) return json({ error: "Could not check your credits." }, 500);
  if (balance === null) return json({ error: "Not enough credits.", code: "NO_CREDITS" }, 402);

  // 2) Create the generation row.
  const { data: gen, error: insErr } = await db.from("generations").insert({
    user_id: user.id, kind, prompt, aspect, model: model.id, cost: model.cost, status: "queued",
  }).select().single();
  if (insErr || !gen) {
    await db.rpc("add_credits", { p_user: user.id, p_amount: model.cost });
    return json({ error: "Could not start the generation." }, 500);
  }

  // 3) Queue the job on fal.ai.
  const input = model.input(prompt, aspect);

  try {
    const res = await fetch(`https://queue.fal.run/${model.id}`, {
      method: "POST",
      headers: { Authorization: `Key ${FAL_KEY()}`, "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(`fal ${res.status}: ${await res.text()}`);
    const q = await res.json();
    const { data: updated } = await db.from("generations").update({
      status: "running", fal_status_url: q.status_url, fal_response_url: q.response_url,
    }).eq("id", gen.id).select().single();
    return json({ generation: updated ?? gen, credits: balance });
  } catch (e) {
    console.error(e);
    await db.rpc("add_credits", { p_user: user.id, p_amount: model.cost });
    await db.from("generations").update({ status: "failed", error: "Service unavailable, credits refunded.", finished_at: new Date().toISOString() }).eq("id", gen.id);
    return json({ error: "The AI service is busy. Your credits were refunded — please try again." }, 502);
  }
});
