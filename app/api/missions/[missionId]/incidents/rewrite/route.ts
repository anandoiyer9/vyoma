import { fail, ok } from "@/lib/http";
import { rewriteOperatorCaseFile } from "@/lib/workflow";

export async function POST(
  _request: Request,
  context: { params: Promise<{ missionId: string }> },
) {
  try {
    const { missionId } = await context.params;
    return ok(await rewriteOperatorCaseFile(missionId));
  } catch (error) {
    return fail(error);
  }
}
