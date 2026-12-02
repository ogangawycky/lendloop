import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { verify, webhookSecret } from "./lib/hmac";

// Endpoints called by n8n. Every request must carry a valid HMAC signature
// (see lib/hmac.ts); anything else gets a 401 and no data.

const http = httpRouter();

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function authorised(request: Request, body: string): Promise<boolean> {
  return verify(
    webhookSecret(),
    request.headers.get("X-LendLoop-Timestamp"),
    request.headers.get("X-LendLoop-Signature"),
    body,
  );
}

http.route({
  path: "/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    if (!(await authorised(request, ""))) return json(401, { error: "invalid signature" });
    const loans = await ctx.runQuery(internal.automation.overdueLoans, {});
    return json(200, { loans });
  }),
});

const STATUSES = new Set(["sent", "failed"]);
const KINDS = new Set(["request_notification", "overdue_reminder"]);

http.route({
  path: "/n8n/automation-events",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const body = await request.text();
    if (body.length > 4_000) return json(413, { error: "payload too large" });
    if (!(await authorised(request, body))) return json(401, { error: "invalid signature" });

    let data: { idempotencyKey?: unknown; loanId?: unknown; kind?: unknown; status?: unknown; detail?: unknown };
    try {
      data = JSON.parse(body);
    } catch {
      return json(400, { error: "invalid JSON" });
    }
    const { idempotencyKey, loanId, kind, status, detail } = data;
    if (
      typeof idempotencyKey !== "string" ||
      idempotencyKey.length > 200 ||
      typeof loanId !== "string" ||
      typeof kind !== "string" ||
      !KINDS.has(kind) ||
      typeof status !== "string" ||
      !STATUSES.has(status) ||
      (detail !== undefined && (typeof detail !== "string" || detail.length > 500))
    ) {
      return json(400, { error: "invalid fields" });
    }
    const id = await ctx.runQuery(internal.automation.loanExists, { loanId });
    if (!id) return json(404, { error: "unknown loan" });

    const result = await ctx.runMutation(internal.automation.recordEvent, {
      idempotencyKey,
      loanId: id,
      kind: kind as "request_notification" | "overdue_reminder",
      status: status as "sent" | "failed",
      detail: detail as string | undefined,
    });
    // Same answer for first delivery and retries: the write is idempotent.
    return json(200, { ok: true, created: result.created });
  }),
});

export default http;
