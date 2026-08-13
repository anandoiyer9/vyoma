import { ingestStripeWebhook } from "@/lib/payment";
import { fail, ok } from "@/lib/http";
export async function POST(request: Request) { try { return ok(await ingestStripeWebhook(await request.text(), request.headers.get("stripe-signature") ?? "")); } catch (error) { return fail(error); } }
