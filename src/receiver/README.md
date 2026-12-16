# receiver/

`POST /webhooks/formbricks/:sourceId` (Fastify, raw body).

1. Look up the source secret (`sources` table).
2. Verify the `webhook-id`, `webhook-timestamp` and `webhook-signature` headers (Standard Webhooks, HMAC-SHA256, `v1,` prefix, 300 s tolerance). Use the `standardwebhooks` npm package or `verify.ts`.
3. `INSERT INTO webhook_deliveries … ON CONFLICT (webhook_id) DO NOTHING`.
4. Enqueue `process-response` with `jobId = webhook-id`.
5. Return 200. Bad signature → 401 (Formbricks will not retry a 4xx). Unknown source → 404.

Must ack in under 200 ms p95; Formbricks times out at 5 s.
