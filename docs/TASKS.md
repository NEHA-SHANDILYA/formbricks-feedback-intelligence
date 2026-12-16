# Tasks

Issue-sized items (each about 0.5–1 day). Work top to bottom. Acceptance criteria per milestone are in [PRD section 17](PRD.md#17-milestones).

## M0: Setup and contract

- [ ] **T0.1 Run Formbricks locally (Docker).** This is current self-host flow on `main` as of 2026-12-17; re-check `docs/self-hosting/setup/docker.mdx` before running. The v5/v6 stack is heavier than older versions: Formbricks Web, Postgres, Redis/Valkey, Formbricks Hub, Cube and SpiceDB.
  ```bash
  mkdir -p ~/dev/formbricks-quickstart/cube/schema && cd ~/dev/formbricks-quickstart
  B=https://raw.githubusercontent.com/formbricks/formbricks/stable/docker
  curl -fsSL -o docker-compose.yml $B/docker-compose.yml
  curl -fsSL -o authzed-postgres-bootstrap.sh $B/authzed-postgres-bootstrap.sh && chmod 700 authzed-postgres-bootstrap.sh
  curl -fsSL -o cube/cube.js $B/cube/cube.js
  curl -fsSL -o cube/schema/FeedbackRecords.js $B/cube/schema/FeedbackRecords.js
  # create .env exactly as in the docs (WEBAPP_URL, BETTER_AUTH_URL, POSTGRES_PASSWORD, BETTER_AUTH_SECRET,
  # ENCRYPTION_KEY, CRON_SECRET, HUB_API_KEY, CUBEJS_*, AUTHZED_*), chmod 600 .env
  echo "DANGEROUSLY_ALLOW_WEBHOOK_INTERNAL_URLS=1" >> .env   # local only, lets webhooks hit host.docker.internal
  docker compose up -d
  curl -fsS http://localhost:3000/health
  ```
  Done when you have an admin account at `localhost:3000` and a workspace. Note RAM use; if it is too heavy, use Formbricks Cloud free tier plus ngrok instead.
- [ ] **T0.2 Create the F&B survey.** One-tap rating (`overall_rating`, 1–5), optional open text (`comment`), hidden fields `outlet_id`, `order_id`, `channel`. Set question codes. Done when a link with `?outlet_id=…` produces a response that shows the hidden fields.
- [ ] **T0.3 Create an API key and webhook.** UI (Configuration → Integrations → Webhooks) or `POST /api/v2/management/webhooks` with `x-api-key`. Triggers: all three. Copy the `whsec_…` secret. Point it at `https://webhook.site` or a `nc`/ngrok stub first.
- [ ] **T0.4 Capture fixtures.** Save raw body plus headers for `responseCreated`, `responseUpdated` and `responseFinished` to `test/fixtures/formbricks/`. Note whether a one-tap response ever sends `responseFinished`, whether `dataByQuestionCode` is present, how hidden fields appear, and whether any workspace or environment ID is in the body.
- [ ] **T0.5 Repo bootstrap.** Node 22 LTS, TypeScript strict, pnpm or npm, eslint/prettier, vitest, pino, zod, tsx. `docker compose up -d` for this repo's Postgres and Redis. Smoke test connecting to both.
- [ ] **T0.6 Document the survey contract** in `docs/PRD.md` section 6 with the real field paths from the fixtures. Fix anything marked "verify".

## M1: Ingestion

- [ ] **T1.1 DB migrations** (drizzle-kit or node-pg-migrate) for `brands`, `outlets`, `sources`, `webhook_deliveries`, `responses`, `dead_letters`.
- [ ] **T1.2 Signature verification.** Raw-body Fastify route; `standardwebhooks` library or my own implementation from the spec. Unit tests: valid fixture, tampered body, wrong secret, stale timestamp, missing headers.
- [ ] **T1.3 Receiver route** `POST /webhooks/formbricks/:sourceId`. Look up the source secret, verify, insert the delivery with `ON CONFLICT DO NOTHING`, enqueue with `jobId = webhook-id`, return 200. Return 401 on a bad signature and 404 on an unknown source.
- [ ] **T1.4 Payload Zod schema** (passthrough) and normaliser that maps to the `responses` row; stale `updatedAt` is ignored; `outcome = lowQuality` is skipped.
- [ ] **T1.5 BullMQ setup.** Queues `process-response`, `classify`, `recovery`, `dead-letter`; shared retry and backoff config; `removeOnComplete: {age: 86400}`; graceful shutdown.
- [ ] **T1.6 DLQ handler and replay CLI** (`npm run dlq:replay -- --id`).
- [ ] **T1.7 Sweeper.** A repeatable job re-enqueues `webhook_deliveries` stuck in `received` for more than 2 min.
- [ ] **T1.8 Reconciler.** A Management API client (`x-api-key`) lists responses for the last 2 h per survey and enqueues missing or stale ones. Verify the v1 vs v2 endpoint, its pagination and its filters.
- [ ] **T1.9 Idempotency tests.** Same delivery 5× gives 1 job; kill the worker mid-job and it recovers; Redis flush is recovered by the sweeper.
- [ ] **T1.10 Ack latency check.** autocannon locally gives p95 < 200 ms.

## M2: Classification

- [ ] **T2.1 PII redactor** with table-driven tests: Indian phone numbers, email, UPI, Luhn cards, and false positives (order IDs, prices).
- [ ] **T2.2 Zod classification schema** plus JSON schema export; post-validation (topics 1–3, primary in topics, evidence substring, reply filter).
- [ ] **T2.3 Prompt v1** (`src/llm/prompts/classify.v1.md`): system prompt with taxonomy definitions, untrusted-data framing and 4–6 short examples. Byte-stable prefix.
- [ ] **T2.4 `LLMProvider` interface plus Anthropic adapter.** `@anthropic-ai/sdk`, `messages.parse` with `output_config.format`, `maxRetries: 0`, handle `stop_reason` (`refusal`, `max_tokens`), record usage and latency.
- [ ] **T2.5 Pricing table and cost calculator** (per model, input/output/cache-read). Unit tests.
- [ ] **T2.6 Classify worker.** Text-hash dedupe, idle-timeout delayed job for unfinished responses, store the classification.
- [ ] **T2.7 Seed 100 dev examples** in `evals/datasets/dev.jsonl` and run them end to end through the worker (not only promptfoo).

## M3: Evals and routing

- [ ] **T3.1 Labelling guide** `evals/LABELING.md` with definitions, edge cases, and `high` vs `critical` examples.
- [ ] **T3.2 Grow the golden set** to 250 dev, 150 test and 40 adversarial; Hinglish about 25%; class minimums met.
- [ ] **T3.3 Re-label 60** after a week; compute κ.
- [ ] **T3.4 promptfoo config.** Providers Haiku and Sonnet; tests from JSONL; `is-json` with the schema; per-field `javascript` assertions with `metric` names; `cost` and `latency` assertions.
- [ ] **T3.5 Scorer** `evals/scripts/score.ts`: reads promptfoo JSON output (`-o results.json`) and prints per-label P/R/F1, confusion matrices, grounding rate, cost per 1k and latency p50/p95. Writes a Markdown table.
- [ ] **T3.6 Router** with escalation triggers, safety keyword backstop and budget check. Unit tests per trigger.
- [ ] **T3.7 Routed eval.** Run the router over the dev set (a script, not promptfoo), then tune the confidence threshold with calibration buckets.
- [ ] **T3.8 Held-out report.** Haiku-only vs Sonnet-only vs routed. Commit to `evals/reports/`.
- [ ] **T3.9 CI gate** (GitHub Actions): evals on changes to `src/llm/**` or `evals/**`; fail on threshold regression. Add the API key as a repo secret; cache promptfoo.

## M4: Recovery and dashboard

- [ ] **T4.1 Migrations** for `recovery_actions`, `coupon_ledger`, `label_corrections`, `llm_usage_daily`.
- [ ] **T4.2 Rules engine** for R1–R5 from per-brand YAML; pure functions; unit tests.
- [ ] **T4.3 Novu setup.** Workflows `low-rating-alert`, `critical-escalation`, `guest-apology`, `pattern-alert`; `@novu/api` `trigger({ workflowId, to, payload, transactionId })`. Verify `transactionId` dedupe.
- [ ] **T4.4 Recovery worker.** Fast path plus post-classification; action row before the side effect; coupon cooldown in a transaction; stub coupon issuer.
- [ ] **T4.5 Manager ack page.** Signed link: view the case, edit and approve the reply, resolve.
- [ ] **T4.6 R4 pattern detection** (sliding 2 h window per outlet and topic).
- [ ] **T4.7 SQL views** for PRD section 13 metrics.
- [ ] **T4.8 Grafana** in compose; provisioned datasource and dashboard JSON; 3 seeded outlets with a week of synthetic data.

## M5: Hardening and showcase

- [ ] **T5.1 k6 load test.** 1k signed webhooks/min for 10 min with the LLM mocked; zero loss; report p95.
- [ ] **T5.2 Chaos checks.** Kill the worker, restart Redis, make the LLM return 429/5xx; verify no loss and no duplicates.
- [ ] **T5.3 Drift job.** Weekly override rate and distribution shift; alert.
- [ ] **T5.4 Observability.** Pino fields, queue depth and DLQ metrics, LLM cost panel.
- [ ] **T5.5 README numbers.** Replace targets with measured values; add the eval table and architecture image.
- [ ] **T5.6 Demo.** Record the 4-minute demo (INTERVIEW_GUIDE section 6); seed script for an offline demo.
- [ ] **T5.7 Write-up.** Blog or LinkedIn post: "Evals before models: routing cheap vs strong LLMs for restaurant feedback."
