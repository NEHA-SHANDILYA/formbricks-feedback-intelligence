# Architecture

Status: design. See [PRD](PRD.md) for requirements. Items marked **verify** are not yet confirmed against running software.

## 1. Components

```mermaid
flowchart LR
  subgraph FB[Formbricks - separate deployment, AGPL]
    S[Survey link with hidden fields<br/>outlet_id, order_id, channel]
    FBW[Webhook delivery<br/>Standard Webhooks signed<br/>5 attempts, then dropped]
    MAPI[Management API<br/>x-api-key]
  end

  subgraph SVC[feedback-intelligence - this repo, MIT]
    RCV[Receiver<br/>Fastify, raw body<br/>verify + dedupe]
    REC[Reconciler<br/>every 15 min]
    SWP[Sweeper<br/>re-enqueue stuck rows]
    Q[(Redis / BullMQ<br/>process-response<br/>classify<br/>recovery<br/>dead-letter)]
    W1[Worker: normalise<br/>+ redact PII]
    W2[Worker: classify<br/>router + LLM provider]
    W3[Worker: recovery<br/>rules engine]
    API[Read API +<br/>manager ack page]
    DB[(Postgres)]
  end

  LLM[(LLM provider<br/>Claude Haiku 5.5 / Sonnet 5.5)]
  NOVU[Novu<br/>push / email / WhatsApp]
  GRAF[Grafana<br/>per-outlet dashboard]

  S --> FBW -->|POST /webhooks/formbricks/:sourceId| RCV
  RCV -->|insert delivery| DB
  RCV -->|enqueue jobId = webhook-id| Q
  SWP --> DB
  SWP --> Q
  REC -->|list recent responses| MAPI
  REC --> Q
  Q --> W1 --> DB
  W1 -->|rating present| Q
  W1 -->|text present| Q
  Q --> W2 -->|redacted text only| LLM
  W2 --> DB
  W2 --> Q
  Q --> W3 --> DB
  W3 -->|trigger, transactionId = action.id| NOVU
  API --> DB
  GRAF -->|SQL views| DB
```

**Processes.** Three Node processes from one codebase: `receiver`, `worker` (all queues, concurrency per queue) and `scheduler` (sweeper plus reconciler, run as BullMQ repeatable jobs). They scale independently.

**Why a queue and not inline processing?** Formbricks gives the receiver 5 s, while an LLM call plus a possible escalation can take longer than 10 s. The queue absorbs bursts (dinner rush), keeps retries on our side with our own backoff, isolates LLM outages from ingestion, and lets the rating-only fast path run before classification finishes.

**Why BullMQ and not Kafka?** The workload is a job queue (per-item retries, delays, deduplication by job ID, a dead-letter queue), not an event log with many consumers. Redis is already needed. Kafka becomes worth it with several independent consumers of the same stream, or when replay from an offset matters more than per-job retry.

## 2. Happy-path sequence

```mermaid
sequenceDiagram
  autonumber
  participant FB as Formbricks
  participant R as Receiver
  participant PG as Postgres
  participant Q as BullMQ
  participant N as Normalise worker
  participant C as Classify worker
  participant L as LLM (Haiku / Sonnet)
  participant X as Recovery worker
  participant NV as Novu

  FB->>R: POST body + webhook-id, webhook-timestamp, webhook-signature
  R->>R: verify HMAC over "id.ts.rawBody", |now - ts| <= 300s
  R->>PG: INSERT webhook_deliveries ON CONFLICT (webhook_id) DO NOTHING
  alt duplicate webhook-id
    R-->>FB: 200 (no-op)
  else new
    R->>Q: add process-response {jobId: webhook-id}
    R->>PG: status = enqueued
    R-->>FB: 200 (p95 < 200 ms)
  end
  Q->>N: process-response
  N->>PG: upsert responses (skip if fb_updated_at older)
  opt overall_rating present
    N->>Q: add recovery {jobId: resp:<id>:fast}
  end
  opt text present and (finished or idle 10 min)
    N->>Q: add classify {jobId: cls:<respId>:<textSha>:<promptVer>}
  end
  Q->>X: recovery (fast path)
  X->>PG: INSERT recovery_actions (response_id, rule_id) ON CONFLICT DO NOTHING
  X->>NV: trigger low-rating-alert (transactionId = action.id)
  Q->>C: classify
  C->>C: redact PII, build prompt
  C->>L: cheap model, output_config.format = schema
  L-->>C: JSON
  C->>C: Zod + post-validation + routing checks
  opt escalate
    C->>L: strong model, same schema
    L-->>C: JSON
  end
  C->>PG: INSERT classifications (is_final = true for winning tier)
  C->>Q: add recovery {jobId: resp:<id>:cls:<classificationId>}
  Q->>X: recovery (post-classification: R2, R3, R4)
  X->>PG: upsert actions, update alert with labels
  X->>NV: trigger critical-escalation / guest-apology (after approval)
```

## 3. Idempotency keys

| Boundary | Key | Mechanism |
|---|---|---|
| Webhook receipt | `webhook-id` header (stable across Formbricks retries of the same event) | `webhook_deliveries.webhook_id` PK |
| Enqueue | BullMQ `jobId` = `webhook-id` | BullMQ ignores an add with an existing jobId while the job is retained. Keep completed jobs ≥ 24 h (`removeOnComplete: {age: 86400}`). **Verify** jobId character rules (avoid `:` if disallowed and use `_` instead). |
| Response state | Formbricks `response.id` + `updatedAt` | Upsert; ignore stale events |
| Classification | `(response_id, text_sha256, prompt_version, tier)` | Unique constraint; skip the LLM call if a row exists. This also stops `responseUpdated` events with unchanged text from costing money. |
| Recovery action | `(response_id, rule_id)` | Unique constraint; the action row is created *before* the side effect |
| Notification | Novu `transactionId = recovery_actions.id` | Retries of the same action reuse the same ID (**verify** Novu dedupe behaviour on repeated `transactionId`) |
| Coupon | `coupon_ledger` (guest key, 30-day window) + action ID | Check and insert in one transaction |

Note: different events for the same response (`responseCreated`, then `responseFinished`) have **different** `webhook-id`s. Delivery dedupe only stops retries; the response-level keys above stop duplicate work across events.

## 4. Retries and dead-letter queue

```mermaid
flowchart TD
  J[Job picked by worker] --> E{Run}
  E -->|ok| D[Completed<br/>kept 24h for dedupe]
  E -->|retryable error<br/>LLM 429/5xx/timeout,<br/>DB conn, Novu 5xx| B{attempts < 5?}
  B -->|yes| BK[Exponential backoff<br/>2s, 4s, 8s, 16s + jitter<br/>429: honour retry-after] --> J
  B -->|no| DLQ
  E -->|non-retryable<br/>payload invalid, 4xx from provider,<br/>schema invalid on strong model| U[UnrecoverableError] --> DLQ
  DLQ[dead-letter queue + dead_letters row<br/>alert if size > 0 for 15 min] --> RP[Replay CLI<br/>npm run dlq:replay -- --id ...]
  RP --> J
  E -->|worker crash / stalled| ST[BullMQ stalled-job check<br/>re-queues automatically] --> J
```

- Classification failures that are *about the content* (schema invalid twice, refusal) are not DLQ'd. They are stored as `needs_review = true`, and recovery still runs from the rating.
- LLM SDK retries (Anthropic SDK default 2) are turned **off** in the worker (`maxRetries: 0`), so BullMQ is the only retry layer and attempts are counted once.
- Budget exhaustion is not an error: the job is re-added with a delay to the next budget window.
- Redis must run with `maxmemory-policy noeviction` and AOF persistence. If Redis is lost anyway, the sweeper re-enqueues from `webhook_deliveries` (Postgres is the source of truth).

## 5. Model routing flow

```mermaid
flowchart TD
  IN[Redacted text + rating + channel] --> SH{len < 15 chars?}
  SH -->|yes| RULE[Rule + cheap model only<br/>never escalate]
  SH -->|no| KW{Safety keyword<br/>backstop hit?}
  KW -->|yes| STRONG
  KW -->|no| CHEAP[Cheap model<br/>claude-haiku-5-5, effort low]
  CHEAP --> V{Schema + post-validation ok?}
  V -->|no| STRONG
  V -->|yes| CK{Any escalation trigger?<br/>conf < 0.75<br/>rating/sentiment contradiction<br/>urgency high/critical or food_safety<br/>injection_suspected<br/>long or other language}
  CK -->|no| FINAL[Store cheap result as final]
  CK -->|yes| BUD{Brand budget left<br/>and escalation cap ok?}
  BUD -->|no| FLAG[Store cheap result<br/>+ needs_review]
  BUD -->|yes| STRONG[Strong model<br/>claude-sonnet-5-5, effort low]
  STRONG --> V2{Valid?}
  V2 -->|yes| FINAL2[Store strong result as final<br/>keep cheap result for eval]
  V2 -->|no / refusal| FLAG
```

Both calls use the same prompt and the same JSON schema via `output_config.format`. Forced `tool_choice` is not used because Sonnet 5.5 rejects it. The prompt prefix (system prompt plus taxonomy) is kept byte-stable so prompt caching can apply if it meets the model's minimum cacheable length (**verify**).

## 6. Provider interface

```ts
// src/llm/types.ts (sketch)
export interface ClassifyRequest {
  textRedacted: string;
  rating: number | null;
  channelHint: "dine_in" | "takeaway" | "delivery" | null;
  promptVersion: string;
}
export interface ClassifyResult {
  output: unknown;          // validated later with Zod
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  latencyMs: number;
  stopReason: string;       // "end_turn" | "refusal" | "max_tokens" ...
}
export interface LLMProvider {
  readonly name: string;    // "anthropic" | "openai-compatible" | "ollama"
  classify(req: ClassifyRequest, model: string): Promise<ClassifyResult>;
}
```

The router depends only on `LLMProvider`. The Anthropic adapter uses `@anthropic-ai/sdk` `messages.parse` with `output_config.format` (`zodOutputFormat`). Pricing per model lives in a config table, so cost accounting works for any provider.

## 7. Deployment (local and demo)

- `docker-compose.yml` in this repo runs Postgres (5433) and Redis (6380) for this service only.
- Formbricks runs from its own compose stack (see TASKS M0). Webhook URL: an ngrok URL, or `http://host.docker.internal:4000/...` with `DANGEROUSLY_ALLOW_WEBHOOK_INTERNAL_URLS=1` on the Formbricks container.
- Novu: Novu Cloud free tier for the demo (simplest); self-host optional.
- Grafana: added to compose in M4 with a provisioned Postgres datasource and dashboard JSON.
