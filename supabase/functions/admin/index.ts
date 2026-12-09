// POST /functions/v1/admin
// Admin-only actions. The caller must be logged in AND have profiles.is_admin = true
// (set only from the Supabase SQL Editor — users cannot change it).
//
// Body: { action: "stats" }
//       { action: "users", q?: string }
//       { action: "set_credits", user_id: string, credits: number }
//       { action: "generations", status?: string }
//       { action: "messages" }
//       { action: "message_done", id: string, handled: boolean }
import { admin, cors, getUser, isAdmin, json } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const db = admin();
  const user = await getUser(req, db);
  if (!user) return json({ error: "Please log in." }, 401);
  if (!(await isAdmin(db, user.id))) return json({ error: "Admins only." }, 403);

  const b = await req.json().catch(() => ({})) as Record<string, unknown>;

  switch (b.action) {
    case "stats": {
      const dayAgo = new Date(Date.now() - 86400_000).toISOString();
      const count = async (table: string, f?: (q: any) => any) => {
        let q = db.from(table).select("id", { count: "exact", head: true });
        if (f) q = f(q);
        return (await q).count ?? 0;
      };
      const [users, paying, gens, gens24, failed24, images, videos, messages] = await Promise.all([
        count("profiles"),
        count("profiles", (q) => q.neq("plan", "free")),
        count("generations"),
        count("generations", (q) => q.gte("created_at", dayAgo)),
        count("generations", (q) => q.gte("created_at", dayAgo).eq("status", "failed")),
        count("generations", (q) => q.eq("kind", "image").eq("status", "done")),
        count("generations", (q) => q.eq("kind", "video").eq("status", "done")),
        count("contact_messages", (q) => q.eq("handled", false)),
      ]);
      const { data: plans } = await db.from("profiles").select("plan");
      const byPlan: Record<string, number> = {};
      for (const p of plans ?? []) byPlan[p.plan] = (byPlan[p.plan] ?? 0) + 1;
      return json({ users, paying, gens, gens24, failed24, images, videos, messages, byPlan });
    }

    case "users": {
      const q = String(b.q ?? "").trim();
      let query = db.from("profiles")
        .select("id, email, full_name, credits, plan, is_admin, stripe_customer_id, created_at")
        .order("created_at", { ascending: false }).limit(100);
      if (q) query = query.ilike("email", `%${q.replace(/[%_]/g, "")}%`);
      const { data, error } = await query;
      if (error) return json({ error: error.message }, 500);
      return json({ users: data });
    }

    case "set_credits": {
      const credits = Number(b.credits);
      if (!Number.isInteger(credits) || credits < 0 || credits > 1_000_000) return json({ error: "Credits must be a whole number from 0 to 1,000,000." }, 400);
      const { data, error } = await db.from("profiles").update({ credits }).eq("id", String(b.user_id)).select("id, credits").single();
      if (error) return json({ error: error.message }, 500);
      console.log(`admin ${user.email} set credits of ${b.user_id} to ${credits}`);
      return json({ user: data });
    }

    case "generations": {
      let query = db.from("generations")
        .select("id, user_id, kind, model, prompt, cost, status, error, created_at, finished_at")
        .order("created_at", { ascending: false }).limit(100);
      if (b.status) query = query.eq("status", String(b.status));
      const { data, error } = await query;
      if (error) return json({ error: error.message }, 500);
      const ids = [...new Set((data ?? []).map((g) => g.user_id))];
      const { data: who } = ids.length ? await db.from("profiles").select("id, email").in("id", ids) : { data: [] };
      const email = Object.fromEntries((who ?? []).map((p) => [p.id, p.email]));
      return json({ generations: (data ?? []).map((g) => ({ ...g, email: email[g.user_id] ?? "" })) });
    }

    case "messages": {
      const { data, error } = await db.from("contact_messages").select("*").order("created_at", { ascending: false }).limit(100);
      if (error) return json({ error: error.message }, 500);
      return json({ messages: data });
    }

    case "message_done": {
      const { error } = await db.from("contact_messages").update({ handled: !!b.handled }).eq("id", String(b.id));
      if (error) return json({ error: error.message }, 500);
      return json({ ok: true });
    }
  }
  return json({ error: "Unknown action." }, 400);
});
