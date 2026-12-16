# recovery/

Deterministic rules R1–R5 (PRD section 12), configured per brand in YAML. The LLM supplies labels and a draft reply only; rules decide recipients, coupon value and whether anything is sent.

- Create the `recovery_actions` row (unique `(response_id, rule_id)`) **before** any side effect.
- Novu: `@novu/api` → `novu.trigger({ workflowId, to, payload, transactionId: action.id })`. Workflows: `low-rating-alert`, `critical-escalation`, `guest-apology`, `pattern-alert`.
- Coupons: stub issuer; 30-day cooldown per guest in `coupon_ledger` (same transaction as the action).
