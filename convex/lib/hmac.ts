// HMAC-SHA256 signing shared by both directions of the n8n integration.
//
// Signed string: `${timestamp}.${body}`
// Headers:       X-LendLoop-Timestamp: unix seconds
//                X-LendLoop-Signature: sha256=<hex>
// Requests older than MAX_SKEW_SECONDS are rejected to limit replays.

export const MAX_SKEW_SECONDS = 300;

const encoder = new TextEncoder();

async function key(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sign(secret: string, timestamp: string, body: string): Promise<string> {
  const mac = await crypto.subtle.sign("HMAC", await key(secret), encoder.encode(`${timestamp}.${body}`));
  return `sha256=${toHex(mac)}`;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verify(
  secret: string,
  timestamp: string | null,
  signature: string | null,
  body: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!timestamp || !signature) return false;
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > MAX_SKEW_SECONDS) return false;
  const expected = await sign(secret, timestamp, body);
  return constantTimeEqual(expected, signature);
}

export function webhookSecret(): string {
  const secret = process.env.LENDLOOP_WEBHOOK_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("LENDLOOP_WEBHOOK_SECRET is missing or shorter than 32 characters.");
  }
  return secret;
}
