# shared/

- `classification.ts`: Zod schema for LLM output plus post-validation (single source; JSON schema exported for the API and evals).
- `formbricks-payload.ts` (M1): Zod schema for the webhook body, `.passthrough()` because Formbricks adds keys additively.
- `redact.ts` (M2): PII redaction (phone, email, UPI, Luhn cards).
- `config.ts`, `logger.ts` (pino; never log review text).
