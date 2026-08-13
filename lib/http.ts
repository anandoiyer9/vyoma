export const ok = (body: unknown, status = 200) => Response.json(body, { status });
export function fail(error: unknown) {
  const code = error && typeof error === "object" && "code" in error ? String((error as { code: unknown }).code) : error instanceof Error ? error.message.split(":", 1)[0] : "internal_error";
  const message = error instanceof Error ? error.message : "Unexpected server error";
  const status = code.includes("not_found") ? 404 : code.includes("not_configured") || code.includes("disabled") ? 503 : code.includes("authority") || code.includes("signature") ? 403 : code.includes("invalid") || code.includes("required") || code.includes("changed") ? 400 : 409;
  return Response.json({ error: { code, message } }, { status });
}
