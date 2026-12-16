# dashboard/

- `grafana/`: provisioned Postgres datasource and dashboard JSON (M4). Panels: average rating, % negative, topic share and trend, open urgent cases, time to acknowledge, recovery rate, LLM cost per 1k, escalation rate, DLQ size.
- `ack/`: minimal server-rendered page behind a signed link. The manager views the case, edits and approves the reply, and resolves it.
