// POST /functions/v1/stripe-webhook   (deploy with --no-verify-jwt)
// Receives Stripe events and gives the user their plan credits.
//
// Secrets needed:
//   STRIPE_SECRET_KEY       sk_live_... / sk_test_...
//   STRIPE_WEBHOOK_SECRET   whsec_...
//   PRICE_CREDITS           JSON: which Stripe price gives which plan & credits, e.g.
//     {"price_123":{"plan":"monthly","credits":1500},"price_456":{"plan":"yearly","credits":5000}}
//   "credits" = total credits for ONE billing period of that price.
import Stripe from "npm:stripe@14.25.0";
import { admin } from "../_shared/common.ts";

const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
  apiVersion: "2023-10-16",
  httpClient: Stripe.createFetchHttpClient(),
});
const crypto = Stripe.createSubtleCryptoProvider();
const PRICE_CREDITS: Record<string, { plan: string; credits: number }> =
  JSON.parse(Deno.env.get("PRICE_CREDITS") ?? "{}");

Deno.serve(async (req) => {
  const sig = req.headers.get("stripe-signature");
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body, sig!, Deno.env.get("STRIPE_WEBHOOK_SECRET")!, undefined, crypto,
    );
  } catch (e) {
    console.error("Bad signature", e);
    return new Response("Bad signature", { status: 400 });
  }

  const db = admin();

  // Process each event only once (Stripe can send the same event again).
  const { error: dup } = await db.from("stripe_events").insert({ id: event.id });
  if (dup) return new Response("already processed", { status: 200 });

  try {
    switch (event.type) {
      // Payment Link finished: link the Stripe customer to the VEYRA user.
      case "checkout.session.completed": {
        const s = event.data.object as Stripe.Checkout.Session;
        if (s.client_reference_id && s.customer) {
          await db.from("profiles").update({ stripe_customer_id: s.customer as string })
            .eq("id", s.client_reference_id);
        }
        break;
      }

      // Every successful subscription payment (first month and each renewal).
      case "invoice.paid": {
        const inv = event.data.object as Stripe.Invoice;
        const customer = inv.customer as string;
        const userId = await findUser(db, customer, inv.subscription as string | null);
        if (!userId) { console.error("No user for customer", customer); break; }

        for (const line of inv.lines.data) {
          const price = line.price;
          const conf = price ? PRICE_CREDITS[price.id] : undefined;
          if (!conf) { console.warn("Unknown price", price?.id); continue; }
          // Credits reset to the plan amount at every billing period (see Terms 5.4).
          await db.from("profiles").update({ credits: conf.credits, plan: conf.plan })
            .eq("id", userId);
        }
        break;
      }

      // Subscription ended (cancelled and period finished, or unpaid).
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        await db.from("profiles").update({ plan: "free" }).eq("stripe_customer_id", sub.customer as string);
        break;
      }

      // Refund issued: remove the plan credits (see Refund Policy 7).
      case "charge.refunded": {
        const ch = event.data.object as Stripe.Charge;
        if (ch.refunded) {
          await db.from("profiles").update({ credits: 0 }).eq("stripe_customer_id", ch.customer as string);
        }
        break;
      }
    }
  } catch (e) {
    console.error(e);
    // Let Stripe retry later.
    await db.from("stripe_events").delete().eq("id", event.id);
    return new Response("error", { status: 500 });
  }
  return new Response("ok", { status: 200 });
});

/** Find the VEYRA user for a Stripe customer, linking them if needed. */
async function findUser(db: ReturnType<typeof admin>, customer: string, subscription: string | null) {
  const { data } = await db.from("profiles").select("id").eq("stripe_customer_id", customer).maybeSingle();
  if (data) return data.id as string;
  // invoice.paid can arrive before checkout.session.completed: look up the checkout session.
  if (subscription) {
    const sessions = await stripe.checkout.sessions.list({ subscription, limit: 1 });
    const uid = sessions.data[0]?.client_reference_id;
    if (uid) {
      await db.from("profiles").update({ stripe_customer_id: customer }).eq("id", uid);
      return uid;
    }
  }
  return null;
}
