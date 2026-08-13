import { createMission, listMissions } from "@/lib/workflow";
import { fail, ok } from "@/lib/http";
export async function GET() { try { return ok(await listMissions()); } catch (error) { return fail(error); } }
export async function POST(request: Request) { try { const body = await request.json() as { intent?: string; template?: string }; return ok(await createMission({ intent: body.intent ?? "", template: body.template }), 201); } catch (error) { return fail(error); } }
