// POST /functions/v1/contact
// Body: { name, email, subject, message, website (honeypot, must be empty) }
// Saves a contact message. Login is optional. Admins read messages in admin.html.
import { admin, cors, getUser, json } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const b = await req.json().catch(() => ({})) as Record<string, string>;
  // Bots fill every field, people never see this one.
  if (b.website) return json({ ok: true });

  const name = String(b.name ?? "").trim().slice(0, 100);
  const email = String(b.email ?? "").trim().toLowerCase().slice(0, 200);
  const subject = String(b.subject ?? "").trim().slice(0, 150);
  const message = String(b.message ?? "").trim().slice(0, 5000);
  if (!name) return json({ error: "Please enter your name." }, 400);
  if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: "Please enter a valid email address." }, 400);
  if (message.length < 10) return json({ error: "Please write a longer message." }, 400);

  const db = admin();
  const user = await getUser(req, db);

  // At most 3 messages per email address per hour.
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await db.from("contact_messages").select("id", { count: "exact", head: true })
    .eq("email", email).gte("created_at", since);
  if ((count ?? 0) >= 3) return json({ error: "You have sent several messages already. We will reply soon." }, 429);

  const { error } = await db.from("contact_messages").insert({
    name, email, subject: subject || "General question", message, user_id: user?.id ?? null,
  });
  if (error) { console.error(error); return json({ error: "Could not send your message. Please email contact@veyraai.cc." }, 500); }
  return json({ ok: true });
});
