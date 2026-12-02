import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { automationKind, automationStatus } from "./schema";
import { sign, webhookSecret } from "./lib/hmac";
import { todayUtc } from "./lib/dates";
import { upsertEvent } from "./lib/events";
import type { Doc, Id } from "./_generated/dataModel";

const MAX_ATTEMPTS = 4;

export const recordEvent = internalMutation({
  args: {
    idempotencyKey: v.string(),
    loanId: v.id("loans"),
    kind: automationKind,
    status: automationStatus,
    detail: v.optional(v.string()),
  },
  handler: async (ctx, args) => upsertEvent(ctx, args),
});

type NotificationContext = {
  loanId: Id<"loans">;
  status: Doc<"loans">["status"];
  toolName: string;
  startDate: string;
  endDate: string;
  recipientEmail: string;
  recipientFirstName: string;
};

/** Only the fields the notification needs. No ids of people, no phone numbers. */
export const notificationContext = internalQuery({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }): Promise<NotificationContext | null> => {
    const loan = await ctx.db.get(loanId);
    if (!loan) return null;
    const [tool, owner, borrower] = await Promise.all([
      ctx.db.get(loan.toolId),
      ctx.db.get(loan.ownerId),
      ctx.db.get(loan.borrowerId),
    ]);
    if (!tool || !owner || !borrower) return null;
    // A new request goes to the owner; every later change goes to the borrower.
    const recipient = loan.status === "requested" || loan.status === "cancelled" ? owner : borrower;
    return {
      loanId: loan._id,
      status: loan.status,
      toolName: tool.name,
      startDate: loan.startDate,
      endDate: loan.endDate,
      recipientEmail: recipient.email,
      recipientFirstName: recipient.name.split(" ")[0],
    };
  },
});

export const deliverRequestEvent = internalAction({
  args: { loanId: v.id("loans"), idempotencyKey: v.string(), attempt: v.number() },
  handler: async (ctx, { loanId, idempotencyKey, attempt }): Promise<{ created: boolean }> => {
    const record = (
      status: "delivered" | "retrying" | "failed" | "skipped",
      detail?: string,
    ): Promise<{ created: boolean }> =>
      ctx.runMutation(internal.automation.recordEvent, {
        idempotencyKey,
        loanId,
        kind: "request_notification",
        status,
        detail,
      });

    const url = process.env.N8N_REQUEST_WEBHOOK_URL;
    if (!url) return record("skipped", "N8N_REQUEST_WEBHOOK_URL is not set");

    const context: NotificationContext | null = await ctx.runQuery(internal.automation.notificationContext, { loanId });
    if (!context) return record("failed", "Loan or related records no longer exist");

    // The payload travels as a string inside the JSON body so the receiver can
    // verify the signature over the exact bytes that were signed.
    const payload: string = JSON.stringify({ event: "loan.status_changed", idempotencyKey, ...context });
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const signature = await sign(webhookSecret(), timestamp, payload);

    try {
      const res: Response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LendLoop-Timestamp": timestamp,
          "X-LendLoop-Signature": signature,
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ payload }),
      });
      if (res.ok) return record("delivered", `n8n accepted (HTTP ${res.status})`);
      throw new Error(`n8n answered HTTP ${res.status}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (attempt >= MAX_ATTEMPTS) return record("failed", `Gave up after ${attempt} attempts: ${message}`);
      // Exponential backoff: 30 s, 2 min, 4.5 min.
      const delayMs = 30_000 * attempt * attempt;
      await ctx.scheduler.runAfter(delayMs, internal.automation.deliverRequestEvent, {
        loanId,
        idempotencyKey,
        attempt: attempt + 1,
      });
      return record("retrying", `Attempt ${attempt} failed: ${message}`);
    }
  },
});

/** Overdue loans that have not had a reminder sent today. Minimal fields only. */
export const overdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const today = todayUtc();
    const overdue = await ctx.db
      .query("loans")
      .withIndex("by_status_and_end", (q) => q.eq("status", "approved").lt("endDate", today))
      .take(200);
    const result = [];
    for (const loan of overdue) {
      const idempotencyKey = `overdue:${loan._id}:${today}`;
      const done = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", idempotencyKey))
        .unique();
      if (done?.status === "sent") continue;
      const [tool, borrower] = await Promise.all([ctx.db.get(loan.toolId), ctx.db.get(loan.borrowerId)]);
      if (!tool || !borrower) continue;
      result.push({
        loanId: loan._id,
        idempotencyKey,
        toolName: tool.name,
        dueDate: loan.endDate,
        borrowerEmail: borrower.email,
        borrowerFirstName: borrower.name.split(" ")[0],
      });
    }
    return result;
  },
});

export const loanExists = internalQuery({
  args: { loanId: v.string() },
  handler: async (ctx, { loanId }) => {
    const id = ctx.db.normalizeId("loans", loanId);
    if (!id) return null;
    return (await ctx.db.get(id)) ? id : null;
  },
});
