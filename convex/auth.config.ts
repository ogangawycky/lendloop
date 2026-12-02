import type { AuthConfig } from "convex/server";

// Clerk issues the JWTs. CLERK_JWT_ISSUER_DOMAIN is set in the Convex dashboard
// (Settings -> Environment Variables), e.g. https://your-app.clerk.accounts.dev
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
