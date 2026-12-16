# worker/

BullMQ processors (one process, concurrency per queue):

- `process-response`: Zod-parse the payload (passthrough), skip `outcome = "lowQuality"`, upsert `responses` (ignore stale `updatedAt`), enqueue the recovery fast path if a rating is present, and enqueue `classify` when there is text and the response is finished (or delay 10 min for unfinished one-tap responses).
- `classify`: redact, then route (cheap → maybe strong) and store the classification; enqueue recovery.
- `recovery`: evaluate rules and trigger Novu.
- `dead-letter`: persist to `dead_letters`; `npm run dlq:replay`.
- Scheduler (repeatable jobs): sweeper (re-enqueue stuck deliveries), reconciler (Formbricks Management API backfill), drift job (M5).

Retries: 5 attempts, exponential backoff with jitter; provider SDK retries are off (`maxRetries: 0`).
