import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin, requireUser } from "./lib/auth";
import { isIsoDay, rangesOverlap, todayUtc } from "./lib/dates";
import { upsertEvent } from "./lib/events";

const MAX_LOAN_DAYS = 30;

async function assertNoClash(ctx: QueryCtx, toolId: Id<"tools">, start: string, end: string, ignore?: Id<"loans">) {
  const loans = await ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", toolId)).collect();
  const clash = loans.some(
    (l) => l._id !== ignore && l.status === "approved" && rangesOverlap(start, end, l.startDate, l.endDate),
  );
  if (clash) throw new ConvexError("The tool is already booked for some of those dates.");
}

/** Every status change notifies the other party through n8n (see automation.ts). */
async function queueNotification(ctx: MutationCtx, loanId: Id<"loans">, status: Doc<"loans">["status"]) {
  const idempotencyKey = `notify:${loanId}:${status}`;
  await upsertEvent(ctx, {
    idempotencyKey,
    loanId,
    kind: "request_notification",
    status: "queued",
  });
  await ctx.scheduler.runAfter(0, internal.automation.deliverRequestEvent, { loanId, idempotencyKey, attempt: 1 });
}

export const request = mutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  handler: async (ctx, { toolId, startDate, endDate }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) throw new ConvexError("Tool not found.");
    if (tool.ownerId === me._id) throw new ConvexError("You cannot borrow your own tool.");
    if (!isIsoDay(startDate) || !isIsoDay(endDate)) throw new ConvexError("Dates must be valid days.");
    if (startDate < todayUtc()) throw new ConvexError("The start date cannot be in the past.");
    if (endDate < startDate) throw new ConvexError("The end date must be on or after the start date.");
    const days = (Date.parse(endDate) - Date.parse(startDate)) / 86_400_000 + 1;
    if (days > MAX_LOAN_DAYS) throw new ConvexError(`Loans can be at most ${MAX_LOAN_DAYS} days.`);

    const mine = await ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", me._id)).collect();
    if (mine.some((l) => l.toolId === toolId && l.status === "requested")) {
      throw new ConvexError("You already have a pending request for this tool.");
    }
    await assertNoClash(ctx, toolId, startDate, endDate);

    const loanId = await ctx.db.insert("loans", {
      toolId,
      ownerId: tool.ownerId,
      borrowerId: me._id,
      startDate,
      endDate,
      status: "requested",
    });
    await queueNotification(ctx, loanId, "requested");
    return loanId;
  },
});

export const decide = mutation({
  args: { loanId: v.id("loans"), decision: v.union(v.literal("approved"), v.literal("declined")) },
  handler: async (ctx, { loanId, decision }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) throw new ConvexError("Request not found.");
    if (loan.ownerId !== me._id) throw new ConvexError("Only the tool's owner can decide on this request.");
    if (loan.status !== "requested") throw new ConvexError("This request has already been handled.");
    if (decision === "approved") await assertNoClash(ctx, loan.toolId, loan.startDate, loan.endDate, loanId);
    await ctx.db.patch(loanId, { status: decision, decidedAt: Date.now() });
    await queueNotification(ctx, loanId, decision);
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) throw new ConvexError("Request not found.");
    if (loan.borrowerId !== me._id) throw new ConvexError("You can only cancel your own requests.");
    if (loan.status !== "requested") throw new ConvexError("Only pending requests can be cancelled.");
    await ctx.db.patch(loanId, { status: "cancelled" });
    await queueNotification(ctx, loanId, "cancelled");
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan) throw new ConvexError("Loan not found.");
    if (loan.ownerId !== me._id) throw new ConvexError("Only the tool's owner can mark it returned.");
    if (loan.status !== "approved") throw new ConvexError("Only active loans can be marked returned.");
    await ctx.db.patch(loanId, { status: "returned", returnedAt: Date.now() });
    await queueNotification(ctx, loanId, "returned");
  },
});

async function describe(ctx: QueryCtx, loan: Doc<"loans">, viewerId: Id<"users"> | null) {
  const [tool, owner, borrower] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(loan.ownerId),
    ctx.db.get(loan.borrowerId),
  ]);
  const events = await ctx.db
    .query("automationEvents")
    .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
    .collect();
  events.sort((a, b) => b.updatedAt - a.updatedAt);
  return {
    _id: loan._id,
    toolName: tool?.name ?? "Removed tool",
    status: loan.status,
    startDate: loan.startDate,
    endDate: loan.endDate,
    overdue: loan.status === "approved" && loan.endDate < todayUtc(),
    ownerFirstName: owner?.name.split(" ")[0] ?? "?",
    borrowerFirstName: borrower?.name.split(" ")[0] ?? "?",
    viewerIsOwner: viewerId === loan.ownerId,
    activity: events.slice(0, 3).map((e) => ({ kind: e.kind, status: e.status, at: e.updatedAt })),
  };
}

export const myRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const loans = await ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", me._id)).order("desc").collect();
    return Promise.all(loans.map((l) => describe(ctx, l, me._id)));
  },
});

export const incoming = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const loans = await ctx.db.query("loans").withIndex("by_owner", (q) => q.eq("ownerId", me._id)).order("desc").collect();
    return Promise.all(loans.map((l) => describe(ctx, l, me._id)));
  },
});

export const listAllForAdmin = query({
  args: {},
  handler: async (ctx) => {
    const admin = await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(500);
    return Promise.all(loans.map((l) => describe(ctx, l, admin._id)));
  },
});
