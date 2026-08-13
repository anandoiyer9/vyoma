import { createCheckout } from "@/lib/payment";
import { fail, ok } from "@/lib/http";
export async function POST(_request: Request, context: { params: Promise<{ missionId: string }> }) { try { return ok(await createCheckout((await context.params).missionId)); } catch (error) { return fail(error); } }
