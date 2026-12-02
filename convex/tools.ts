import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { categories, conditions } from "./schema";
import { requireAdmin, requireUser } from "./lib/auth";
import { todayUtc } from "./lib/dates";

const LIMITS = { name: 80, description: 500 };

function clean(input: { name: string; category: string; condition: string; description: string }) {
  const name = input.name.trim();
  const description = input.description.trim();
  if (!name || name.length > LIMITS.name) throw new ConvexError(`Name must be 1-${LIMITS.name} characters.`);
  if (description.length > LIMITS.description) {
    throw new ConvexError(`Description must be at most ${LIMITS.description} characters.`);
  }
  if (!(categories as readonly string[]).includes(input.category)) throw new ConvexError("Unknown category.");
  if (!(conditions as readonly string[]).includes(input.condition)) throw new ConvexError("Unknown condition.");
  return { name, description, category: input.category, condition: input.condition };
}

export type Availability = "available" | "on loan";

async function availability(ctx: QueryCtx, toolId: Id<"tools">): Promise<Availability> {
  const today = todayUtc();
  const loans = await ctx.db
    .query("loans")
    .withIndex("by_tool", (q) => q.eq("toolId", toolId))
    .collect();
  const onLoan = loans.some((l) => l.status === "approved" && l.startDate <= today);
  return onLoan ? "on loan" : "available";
}

function live(tools: Doc<"tools">[]) {
  return tools.filter((t) => t.removedAt === undefined);
}

/** Public page: name and category only. No owner details leave the backend. */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = live(await ctx.db.query("tools").order("desc").take(200));
    const result = [];
    for (const t of tools) {
      if ((await availability(ctx, t._id)) === "available") {
        result.push({ _id: t._id, name: t.name, category: t.category });
      }
    }
    return result;
  },
});

/** Signed-in browse view with availability and an optional category filter. */
export const listForMembers = query({
  args: { category: v.optional(v.string()) },
  handler: async (ctx, { category }) => {
    const me = await requireUser(ctx);
    const tools = category
      ? await ctx.db.query("tools").withIndex("by_category", (q) => q.eq("category", category)).collect()
      : await ctx.db.query("tools").order("desc").collect();
    const result = [];
    for (const t of live(tools)) {
      const owner = await ctx.db.get(t.ownerId);
      result.push({
        _id: t._id,
        name: t.name,
        category: t.category,
        condition: t.condition,
        description: t.description,
        availability: await availability(ctx, t._id),
        isMine: t.ownerId === me._id,
        // First name only: enough to recognise a neighbour, nothing more.
        ownerFirstName: owner?.name.split(" ")[0] ?? "Neighbour",
        ownerTrusted: owner?.trustedLender ?? false,
      });
    }
    return result;
  },
});

export const myListings = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const tools = live(await ctx.db.query("tools").withIndex("by_owner", (q) => q.eq("ownerId", me._id)).collect());
    const result = [];
    for (const t of tools) result.push({ ...t, availability: await availability(ctx, t._id) });
    return result;
  },
});

const toolFields = {
  name: v.string(),
  category: v.string(),
  condition: v.string(),
  description: v.string(),
};

export const create = mutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    return await ctx.db.insert("tools", { ownerId: me._id, ...clean(args) });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...fields }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) throw new ConvexError("Tool not found.");
    if (tool.ownerId !== me._id) throw new ConvexError("You can only edit your own listings.");
    await ctx.db.patch(toolId, clean(fields));
  },
});

/** Owners delete their own listings; admins can remove any listing. */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removedAt !== undefined) throw new ConvexError("Tool not found.");
    if (tool.ownerId !== me._id && me.role !== "admin") {
      throw new ConvexError("You can only delete your own listings.");
    }
    const loans = await ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", toolId)).collect();
    if (me.role !== "admin" && loans.some((l) => l.status === "approved")) {
      throw new ConvexError("This tool is lent out or booked. Mark the loan returned first.");
    }
    // Open requests on a removed tool are cancelled so nobody waits on them.
    for (const l of loans) if (l.status === "requested") await ctx.db.patch(l._id, { status: "cancelled" });
    await ctx.db.patch(toolId, { removedAt: Date.now() });
  },
});

export const listAllForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const tools = live(await ctx.db.query("tools").order("desc").collect());
    const result = [];
    for (const t of tools) {
      const owner = await ctx.db.get(t.ownerId);
      result.push({ _id: t._id, name: t.name, category: t.category, ownerName: owner?.name ?? "?", ownerId: t.ownerId });
    }
    return result;
  },
});
