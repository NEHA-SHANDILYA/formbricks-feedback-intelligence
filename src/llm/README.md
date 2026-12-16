# llm/

- `types.ts`: `LLMProvider` interface (provider-pluggable).
- `anthropic.ts` (M2): `@anthropic-ai/sdk`, `client.messages.parse({ model, max_tokens, system, messages, output_config: { format: zodOutputFormat(Classification), effort: "low" } })`. Check `stop_reason` (`refusal`, `max_tokens`) and `parsed_output` before use. No forced `tool_choice` (Sonnet 5.5 rejects it).
- `router.ts` (M3): escalation triggers from PRD section 11.
- `pricing.ts`: $/M tokens per model (input, output, cache read). Re-check list prices before quoting.
- `prompts/classify.v1.md`: versioned prompt; byte-stable prefix for caching. Mirrors `evals/prompts/classify.v1.json`.

Defaults: cheap `claude-haiku-5-5`, strong `claude-sonnet-5-5` (env `LLM_MODEL_CHEAP`, `LLM_MODEL_STRONG`).
