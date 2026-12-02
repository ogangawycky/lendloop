# LendLoop

**Borrow what you need. Lend what you don't.**

A neighbourhood tool-lending board. Neighbours list tools, ask to borrow them for a date range, and get notified and reminded automatically through n8n.

**Stack:** Next.js 16 (App Router) · TypeScript · Clerk (auth) · Convex (data and backend logic) · n8n (workflow automation) · Tailwind CSS 4

---

## What it does

| Area | Details |
| --- | --- |
| Public page | Tagline, a read-only list of available tools (**name and category only**, no owner details) read from Convex, and a "Sign in to lend or borrow" button wired to Clerk. |
| Members | List a tool (name, category, condition, short description); edit or delete only their own listings; request a tool for a date range; approve or decline requests on their own tools; mark a loan returned; cancel their own pending request. |
| Views | **All tools** (availability status, category filter), **My listings**, **My requests**, **Incoming requests**. |
| Admin | Remove any listing, view all loans, mark or unmark a member as **Trusted Lender**. |
| Automation | n8n notifies the other party whenever a request is created or changes status, and sends a daily reminder for overdue loans. Each loan card shows recent automation activity, e.g. "Reminder sent 2 days ago". |

## Architecture

```
 Browser (Next.js + Clerk)
   │  Clerk session -> JWT (template "convex")
   ▼
 Convex ── queries / mutations ──► all access rules enforced here
   │   (users, tools, loans, automationEvents)
   │
   │ 1. status change -> mutation schedules an action
   │    action POSTs a signed event ─────────────► n8n "Request notification"
   │                                               verify HMAC -> 202 -> notify -> signed write-back
   │ ◄──────────── POST /n8n/automation-events ───┘
   │
   │ 2. daily 08:00 UTC                            n8n "Overdue reminders"
   │ ◄──────────── GET /n8n/overdue-loans (signed) ┤
   │                                               remind each borrower
   │ ◄──────────── POST /n8n/automation-events ───┘ (signed, idempotent)
   │
   └─ 3. any failed n8n run -> "Error handler" workflow logs it
```

### Code map

| Path | Purpose |
| --- | --- |
| `convex/schema.ts` | Tables: `users`, `tools`, `loans`, `automationEvents` (with indexes). |
| `convex/lib/auth.ts` | `requireUser` / `requireAdmin`, used by every public function. |
| `convex/users.ts` | Syncs the Clerk identity into `users`; admin role comes from `ADMIN_EMAILS`. Trusted Lender toggle. |
| `convex/tools.ts` | Public list (name + category only), member list with availability and filter, create, edit and delete with ownership checks. |
| `convex/loans.ts` | Request, approve or decline, cancel, mark returned, with date validation and double-booking checks. Queues a notification on each status change. |
| `convex/automation.ts` | Signed delivery to n8n with retries and backoff, overdue query, idempotent event recording. |
| `convex/http.ts` | Signed HTTP endpoints for n8n: `GET /n8n/overdue-loans`, `POST /n8n/automation-events`. |
| `convex/lib/hmac.ts` | HMAC-SHA256 signing and verification (constant-time compare, 5-minute replay window). |
| `convex/seed.ts` | `npx convex run seed:demo` creates demo neighbours, tools and one overdue loan. |
| `src/app/page.tsx` | Public page. |
| `src/app/app/page.tsx` | Signed-in dashboard (tabs). Protected by `src/proxy.ts` (Clerk). |
| `n8n/workflows/*.json` | Exported n8n workflows (no secrets inside). |
| `docker-compose.yml` | Self-hosted n8n. |
| `scripts/signed-request.mjs` | Calls the Convex endpoints the way n8n does, for testing without n8n. |

## Local setup

**Prerequisites:** Node.js 20 or 22, a free [Clerk](https://clerk.com) application, a free [Convex](https://convex.dev) account, and Docker for n8n (or `npx n8n`, or n8n Cloud).

### 1. Install and start Convex

```bash
npm install
npx convex dev          # log in, create a project; writes NEXT_PUBLIC_CONVEX_URL etc. to .env.local
```

Keep `npx convex dev` running in its own terminal.

### 2. Clerk

1. In the Clerk dashboard, create an application, then open **Integrations → Convex** and activate it. This creates the JWT template named `convex`. Make sure the token includes the `email` and `email_verified` claims, since the admin role depends on them.
2. Copy the **Frontend API URL** (`https://<your-app>.clerk.accounts.dev`).
3. Add your Clerk keys to `.env.local` (see `.env.example`):

```bash
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
```

### 3. Convex environment variables

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
npx convex env set ADMIN_EMAILS you@example.com
npx convex env set LENDLOOP_WEBHOOK_SECRET <64 hex chars>
npx convex env set N8N_REQUEST_WEBHOOK_URL <n8n webhook URL, see step 5>
```

Generate the shared secret once:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 4. Run the app

```bash
npm run dev                 # http://localhost:3000
npx convex run seed:demo    # optional demo data
```

### 5. n8n

```bash
cp .env.n8n.example .env.n8n   # same LENDLOOP_WEBHOOK_SECRET; CONVEX_SITE_URL = your *.convex.site URL
docker compose up -d           # http://localhost:5678
```

No Docker? Run n8n directly with the same environment variables:

```bash
NODE_FUNCTION_ALLOW_BUILTIN=crypto N8N_BLOCK_ENV_ACCESS_IN_NODE=false \
LENDLOOP_WEBHOOK_SECRET=... CONVEX_SITE_URL=... npx n8n
```

Then in n8n:

1. **Import** the three files in `n8n/workflows/` (Workflows → Import from file).
2. Open **LendLoop - Request notification** and **LendLoop - Overdue reminders**, then **Settings → Error workflow → LendLoop - Error handler**. Workflow IDs are only known after import, so this link can't be shipped in the JSON.
3. **Activate** both workflows. The webhook's production URL is `<n8n base>/webhook/lendloop-request`. Set it as `N8N_REQUEST_WEBHOOK_URL` in Convex.

A Convex cloud deployment cannot reach `localhost`. For local n8n, expose it with a tunnel (for example `cloudflared tunnel --url http://localhost:5678`) or use n8n Cloud. With a local Convex backend, `http://localhost:5678/...` works directly; inside Docker, reach a local Convex at `http://host.docker.internal:3211`.

### Test the integration without n8n

```bash
LENDLOOP_WEBHOOK_SECRET=... CONVEX_SITE_URL=https://<deployment>.convex.site \
  node scripts/signed-request.mjs GET /n8n/overdue-loans
```

## Environment variables

| Where | Name | Notes |
| --- | --- | --- |
| `.env.local` | `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL`, `CONVEX_DEPLOYMENT` | Written by `npx convex dev`. |
| `.env.local` | `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | From Clerk → API keys. |
| Convex | `CLERK_JWT_ISSUER_DOMAIN` | Clerk Frontend API URL. |
| Convex | `ADMIN_EMAILS` | Comma-separated. Only **verified** emails get the admin role. |
| Convex | `LENDLOOP_WEBHOOK_SECRET` | Shared HMAC secret, at least 32 characters. |
| Convex | `N8N_REQUEST_WEBHOOK_URL` | Unset = automation skipped (recorded as "skipped"). |
| n8n (`.env.n8n`) | `LENDLOOP_WEBHOOK_SECRET`, `CONVEX_SITE_URL`, `N8N_ENCRYPTION_KEY` | Never in workflow JSON. |

All real env files are git-ignored. Only the `*.example` files are committed.

## Security decisions

- **Authorisation lives in Convex, not in the UI.** Every public query and mutation calls `requireUser` or `requireAdmin` and checks ownership: only the owner can edit or delete a listing, approve or decline a request, or mark it returned; only the borrower can cancel their request; only admins can remove other people's listings, see all loans or set Trusted Lender. The Next.js proxy only redirects signed-out users and is not relied on for security.
- **Roles can't be self-assigned.** The role is computed on the server from `ADMIN_EMAILS`, and only for verified emails. No mutation lets a client set its own role.
- **Server-side validation.** Categories and conditions come from allow-lists. Lengths are capped. Dates must be real calendar days, not in the past, at most 30 days, and must not overlap an approved loan (checked again when the owner approves).
- **Signed webhooks in both directions.** HMAC-SHA256 over `timestamp.body`, sent as `X-LendLoop-Timestamp` and `X-LendLoop-Signature`, compared in constant time, and rejected if older than 5 minutes (replay window). Convex sends the payload as a string inside the JSON body, so n8n verifies the exact bytes that were signed and never depends on JSON re-serialisation. A bad signature gets a 401 and no data.
- **Secrets stay out of code.** Convex reads them from deployment environment variables; n8n Code nodes read `$env` from the container environment. The exported workflow JSON contains no secrets.
- **Idempotent write-backs.** Each automation event has an idempotency key (`notify:<loanId>:<status>` or `overdue:<loanId>:<date>`). The write-back endpoint upserts by key, so n8n retries update one row and never create duplicates. A confirmed `sent` is never downgraded by a late retry. The overdue endpoint skips loans already reminded today, so a second run the same day sends nothing.
- **Failures are visible.** Convex retries delivery to n8n with exponential backoff (4 attempts) and records `retrying` and then `failed` with the reason. The n8n HTTP nodes retry 3 times. Both workflows route errors to the error-handler workflow, and all executions are saved in n8n.
- **Soft delete.** Removing a listing hides it and cancels its open requests but keeps loan history for auditing.

## Data minimisation

- The public query returns tool **name and category only**.
- Signed-in members see a lender's **first name** and Trusted Lender badge, never their email.
- Payloads to n8n carry only what the message needs: recipient first name and email, tool name, status and dates. No user IDs, no Clerk tokens, no other personal data.
- The n8n verification step forwards only the parsed event, not raw request headers. The error handler logs workflow, node and message, never payload data.
- Admins see member emails because they moderate the community; nobody else does.

## What I would change for production

- **Real notifications:** replace the mock Code nodes with an email provider (Postmark, Resend or SES) or Slack, and store per-user notification preferences.
- **Timezones:** loan dates and the overdue check use UTC days. Store a timezone per user or community and schedule reminders in local time.
- **Admin management:** move from `ADMIN_EMAILS` to Clerk organisation roles or a Convex admin table with an audit log of role changes.
- **Secret rotation:** support two active webhook secrets during rotation. Store them in a secret manager, not a `.env` file.
- **n8n hardening:** pin the n8n image version, use Postgres instead of SQLite, put n8n behind HTTPS with a stable domain and IP allow-listing, enable n8n's user management, and alert on the error workflow via Slack or PagerDuty.
- **Scale:** paginate the list queries, denormalise availability onto `tools` instead of computing it per read, and add rate limits on request creation.
- **Quality:** add unit tests for the access rules (`convex-test`), end-to-end tests for the main flows (Playwright), and CI that runs lint, typecheck, tests and `npx convex deploy`.
- **Observability:** structured logs, error tracking (Sentry) and dashboards for automation success rates.
- **Privacy:** a retention policy that deletes old automation events and loan history, and a "delete my account" flow that cascades.
