# db/

Postgres schema from PRD section 16. Migrations (drizzle-kit or node-pg-migrate, decide in T0.5), query helpers, and SQL views for dashboard metrics (`v_outlet_daily`, `v_topic_share`, `v_recovery_sla`, `v_llm_cost`).
Postgres is the source of truth; Redis can be rebuilt from `webhook_deliveries`.
