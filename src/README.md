# src/

Placeholder layout (design phase). One codebase, three processes: `receiver`, `worker`, `scheduler`.

| Folder | Responsibility |
|---|---|
| `receiver/` | HTTP entry point: Standard Webhooks verification, delivery dedupe, enqueue |
| `worker/` | BullMQ processors: normalise, classify, recovery; DLQ; sweeper and reconciler |
| `llm/` | Provider interface, Anthropic adapter, prompts, router, pricing |
| `recovery/` | Deterministic service-recovery rules and the Novu client |
| `db/` | Migrations, queries, SQL views for the dashboard |
| `dashboard/` | Grafana provisioning and the minimal manager ack page |
| `shared/` | Zod schemas (webhook payload, classification), config, logger, PII redaction |

Rule: only `llm/` talks to a model provider, and only `recovery/` causes external side effects.
