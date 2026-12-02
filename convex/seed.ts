import { internalMutation } from "./_generated/server";

/**
 * Demo data for local testing: `npx convex run seed:demo`.
 * Internal, so it can only be run from the CLI or dashboard, never from the browser.
 * Creates two demo neighbours, a few tools and one overdue loan for the reminder workflow.
 */
export const demo = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", "demo|amina")).unique();
    if (existing) return "Demo data already exists.";

    const amina = await ctx.db.insert("users", {
      tokenIdentifier: "demo|amina",
      name: "Amina Demo",
      email: "amina@example.com",
      role: "user",
      trustedLender: true,
    });
    const brian = await ctx.db.insert("users", {
      tokenIdentifier: "demo|brian",
      name: "Brian Demo",
      email: "brian@example.com",
      role: "user",
      trustedLender: false,
    });

    const drill = await ctx.db.insert("tools", {
      ownerId: amina,
      name: "Cordless drill",
      category: "power tools",
      condition: "good",
      description: "18V with two batteries and a bit set.",
    });
    await ctx.db.insert("tools", {
      ownerId: amina,
      name: "Hedge trimmer",
      category: "garden",
      condition: "fair",
      description: "Electric, 50 cm blade.",
    });
    await ctx.db.insert("tools", {
      ownerId: brian,
      name: "4-person tent",
      category: "camping",
      condition: "new",
      description: "Pops up in five minutes.",
    });

    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    await ctx.db.insert("loans", {
      toolId: drill,
      ownerId: amina,
      borrowerId: brian,
      startDate: day(-5),
      endDate: day(-2),
      status: "approved",
      decidedAt: Date.now() - 6 * 86_400_000,
    });
    return "Demo data created: 2 users, 3 tools, 1 overdue loan.";
  },
});
