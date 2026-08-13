import { runtimeStatus } from "@/lib/payment";
import { fail, ok } from "@/lib/http";
export async function GET() { try { return ok(await runtimeStatus()); } catch (error) { return fail(error); } }
