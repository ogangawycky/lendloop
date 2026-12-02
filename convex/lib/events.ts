import type { MutationCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";

export type EventInput = {
  idempotencyKey: string;
  loanId: Id<"loans">;
  kind: Doc<"automationEvents">["kind"];
  status: Doc<"automationEvents">["status"];
  detail?: string;
};

/**
 * Idempotent upsert keyed by idempotencyKey. Retries from Convex or n8n with the
 * same key update the existing row, so they never create duplicate records.
 * A final "sent" is never downgraded by a late "delivered", "retrying" or "failed".
 */
export async function upsertEvent(ctx: MutationCtx, args: EventInput): Promise<{ created: boolean }> {
  const existing = await ctx.db
    .query("automationEvents")
    .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
    .unique();
  const now = Date.now();
  if (!existing) {
    await ctx.db.insert("automationEvents", { ...args, attempts: 1, updatedAt: now });
    return { created: true };
  }
  if (existing.status === "sent") return { created: false };
  if (existing.status === args.status && existing.detail === args.detail) return { created: false };
  await ctx.db.patch(existing._id, {
    status: args.status,
    detail: args.detail,
    attempts: existing.attempts + 1,
    updatedAt: now,
  });
  return { created: false };
}
