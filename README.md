# formbricks-feedback-intelligence

Turn raw restaurant feedback into action within a minute. This service listens to [Formbricks](https://github.com/formbricks/formbricks) survey webhooks, classifies each response with an LLM (sentiment, topic, urgency, outlet, a draft reply), stores the result in Postgres, starts service recovery when a guest is unhappy, and shows per-outlet trends on a dashboard. Every prompt change is measured by an eval suite that reports precision and recall per label, cost per 1,000 reviews and latency.

It is built for multi-outlet food and beverage (F&B) brands: QSR chains, cafés and cloud kitchens, where one bad order at one outlet should reach that outlet's manager before the guest posts a one-star public review.

## Status

**Design phase.** The PRD, architecture and task list are written. No working code yet. The `src/` folders hold placeholders and small typed sketches only. Every number in these docs is a **target until measured**.

## Features (planned)

- **Signed, idempotent webhook receiver.** Verifies Formbricks' Standard Webhooks signature (`webhook-id`, `webhook-timestamp`, `webhook-signature`) and dedupes on `webhook-id`, so the at-least-once retries Formbricks makes never cause double work.
- **Queue-based processing.** BullMQ on Redis, with retries, backoff and a dead-letter queue. The receiver answers in milliseconds; LLM calls happen in the worker.
- **PII redaction before the LLM.** Phone numbers, emails, UPI IDs and card-like numbers are masked before any text leaves the service.
- **Structured classification.** JSON-schema-constrained output with an F&B taxonomy: sentiment, up to three topics with evidence quotes, urgency, order channel, language and a suggested reply.
- **Cheap-to-strong model routing.** Claude Haiku 5.5 handles most reviews; uncertain, contradictory or high-stakes ones are sent to Claude Sonnet 5.5. The provider is pluggable.
- **Service recovery.** Deterministic rules (not the LLM) decide who is notified and whether a coupon is offered. Delivery runs through [Novu](https://github.com/novuhq/novu): manager alert, CX escalation, apology plus coupon after approval.
- **Per-outlet dashboard.** Average rating, share of negative reviews, top complaint topics, open urgent cases, time to acknowledge, recovery rate, LLM spend.
- **Evals as a release gate.** A [promptfoo](https://github.com/promptfoo/promptfoo) suite on a labelled golden set of F&B reviews (English and Hinglish), plus a scorer that computes per-label precision, recall and F1.

## Planned quickstart

```bash
# 1. Infra for this service (Postgres on 5433, Redis on 6380, so they don't clash with Formbricks' stack)
cp .env.example .env
docker compose up -d

# 2. Formbricks itself: run it separately, following docs/TASKS.md (M0)

# 3. Service (not implemented yet)
npm install
npm run db:migrate
npm run dev:receiver   # POST /webhooks/formbricks/:sourceId
npm run dev:worker

# 4. Evals
npx promptfoo@latest eval -c evals/promptfooconfig.yaml
```

## Docs

- [Product requirements (PRD)](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Task list by milestone](docs/TASKS.md)
- [Interview guide](docs/INTERVIEW_GUIDE.md)

## How it relates to Formbricks

This is a separate service. It talks to Formbricks only over HTTP: inbound webhooks and the public Management API. It does not copy, link or modify Formbricks code. That keeps this repo under MIT while Formbricks core stays AGPLv3. See [PRD, section 5](docs/PRD.md#5-licensing-boundary).

## License

MIT. See [LICENSE](LICENSE).
