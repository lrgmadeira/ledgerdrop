import { verifyEvent } from "@/lib/stripe";
import { processEvent } from "@/lib/billing";

export async function POST(request: Request) {
  let event;
  try {
    event = verifyEvent(
      await request.text(),
      request.headers.get("stripe-signature") ?? "",
    );
  } catch {
    return new Response("Invalid Stripe signature", { status: 400 });
  }
  try {
    await processEvent(event);
    return Response.json({ received: true });
  } catch {
    return new Response("Payment processing pending", { status: 503 });
  }
}
