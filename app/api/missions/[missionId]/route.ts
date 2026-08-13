import { getMissionView } from "@/lib/workflow";
import { fail, ok } from "@/lib/http";
export async function GET(_request: Request, context: { params: Promise<{ missionId: string }> }) { try { return ok(await getMissionView((await context.params).missionId)); } catch (error) { return fail(error); } }
