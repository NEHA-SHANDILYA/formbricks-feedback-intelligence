// Sketch: Standard Webhooks verification, written from the spec (https://www.standardwebhooks.com/).
// Not wired up yet. Prefer the `standardwebhooks` npm package in production; keep this for tests/learning.
import { createHmac, timingSafeEqual } from "node:crypto";

export class WebhookVerificationError extends Error {}

export function verifyStandardWebhook(
  rawBody: string,
  headers: Record<string, string | undefined>,
  secret: string, // "whsec_<base64>"
  toleranceSec = 300,
  nowSec = Math.floor(Date.now() / 1000),
): void {
  const id = headers["webhook-id"];
  const ts = headers["webhook-timestamp"];
  const sigHeader = headers["webhook-signature"];
  if (!id || !ts || !sigHeader) throw new WebhookVerificationError("missing headers");

  const tsNum = Number(ts);
  if (!Number.isInteger(tsNum) || Math.abs(nowSec - tsNum) > toleranceSec) {
    throw new WebhookVerificationError("timestamp outside tolerance");
  }

  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${ts}.${rawBody}`).digest();

  // Header may hold several space-separated signatures ("v1,<sig> v1,<sig2>") during secret rotation.
  const ok = sigHeader.split(" ").some((part) => {
    const [version, sig] = part.split(",", 2);
    if (version !== "v1" || !sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
  if (!ok) throw new WebhookVerificationError("invalid signature");
}
