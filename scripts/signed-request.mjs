// Sends a signed request to a LendLoop Convex HTTP endpoint, the same way n8n does.
// Handy for testing the integration without n8n.
//
//   LENDLOOP_WEBHOOK_SECRET=... CONVEX_SITE_URL=http://127.0.0.1:3211 \
//     node scripts/signed-request.mjs GET /n8n/overdue-loans
//   node scripts/signed-request.mjs POST /n8n/automation-events '{"idempotencyKey":"...","loanId":"...","kind":"overdue_reminder","status":"sent"}'
import { createHmac } from "node:crypto";

const [method = "GET", path = "/n8n/overdue-loans", body = ""] = process.argv.slice(2);
const secret = process.env.LENDLOOP_WEBHOOK_SECRET;
const base = process.env.CONVEX_SITE_URL;
if (!secret || !base) {
  console.error("Set LENDLOOP_WEBHOOK_SECRET and CONVEX_SITE_URL first.");
  process.exit(1);
}

const timestamp = Math.floor(Date.now() / 1000).toString();
const signature = "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");

const res = await fetch(base + path, {
  method,
  headers: {
    "X-LendLoop-Timestamp": timestamp,
    "X-LendLoop-Signature": signature,
    ...(body ? { "Content-Type": "application/json" } : {}),
  },
  body: method === "GET" ? undefined : body,
});
console.log(res.status, await res.text());
