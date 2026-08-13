import { createIncident } from "@/lib/workflow";
import { fail, ok } from "@/lib/http";
export async function POST(request: Request, context: { params: Promise<{ missionId: string }> }) { try { const body = await request.json() as { kind?: string }; return ok(await createIncident((await context.params).missionId, body.kind ?? "")); } catch (error) { return fail(error); } }
