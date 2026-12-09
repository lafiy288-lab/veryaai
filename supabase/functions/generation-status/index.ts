// POST /functions/v1/generation-status
// Body: { id: string }
// Checks a running job on fal.ai. When finished, copies the file into the
// private "creations" storage bucket. If it failed, refunds the credits.
import { admin, cors, FAL_KEY, getUser, json } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const db = admin();
  const user = await getUser(req, db);
  if (!user) return json({ error: "Please log in." }, 401);

  const { id } = await req.json().catch(() => ({}));
  if (!id) return json({ error: "Missing id." }, 400);

  const { data: gen } = await db.from("generations").select("*").eq("id", id).eq("user_id", user.id).single();
  if (!gen) return json({ error: "Not found." }, 404);
  if (gen.status === "done" || gen.status === "failed" || !gen.fal_status_url) return json({ generation: gen });

  const auth = { Authorization: `Key ${FAL_KEY()}` };
  const fail = async (msg: string) => {
    // Only refund once: switch status first, refund only if this call changed it.
    const { data: changed } = await db.from("generations")
      .update({ status: "failed", error: msg, finished_at: new Date().toISOString() })
      .eq("id", gen.id).in("status", ["queued", "running"]).select().single();
    if (changed) await db.rpc("add_credits", { p_user: user.id, p_amount: gen.cost });
    return json({ generation: changed ?? { ...gen, status: "failed", error: msg } });
  };

  try {
    const st = await fetch(gen.fal_status_url, { headers: auth }).then((r) => r.json());
    if (st.status === "IN_QUEUE" || st.status === "IN_PROGRESS") return json({ generation: gen });
    if (st.status !== "COMPLETED") return await fail("Generation failed. Credits refunded.");

    const resp = await fetch(gen.fal_response_url, { headers: auth });
    const out = await resp.json();
    if (!resp.ok) {
      const detail = JSON.stringify(out).toLowerCase();
      return await fail(detail.includes("nsfw") || detail.includes("safety")
        ? "Blocked by the safety filter. Credits refunded."
        : "Generation failed. Credits refunded.");
    }

    const fileUrl: string | undefined = gen.kind === "image" ? out?.images?.[0]?.url : out?.video?.url;
    if (out?.has_nsfw_concepts?.[0]) return await fail("Blocked by the safety filter. Credits refunded.");
    if (!fileUrl) return await fail("No result returned. Credits refunded.");

    // Copy result into our own private storage.
    const file = await fetch(fileUrl);
    const type = file.headers.get("content-type") ?? (gen.kind === "image" ? "image/png" : "video/mp4");
    const ext = type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : gen.kind === "image" ? "png" : "mp4";
    const path = `${user.id}/${gen.id}.${ext}`;
    const up = await db.storage.from("creations").upload(path, await file.arrayBuffer(), { contentType: type, upsert: true });
    if (up.error) throw up.error;

    const { data: done } = await db.from("generations").update({
      status: "done", storage_path: path, finished_at: new Date().toISOString(),
    }).eq("id", gen.id).select().single();
    return json({ generation: done });
  } catch (e) {
    console.error(e);
    // Temporary error: keep it running, the browser will ask again.
    return json({ generation: gen });
  }
});
