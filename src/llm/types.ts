// Sketch: provider-agnostic contract. The router depends only on this.
export type Channel = "dine_in" | "takeaway" | "delivery";

export interface ClassifyRequest {
  textRedacted: string; // PII already removed
  rating: number | null;
  channelHint: Channel | null;
  promptVersion: string; // e.g. "classify.v1"
}

export interface ClassifyResult {
  output: unknown; // validated by shared/classification.ts
  model: string;
  stopReason: string; // "end_turn" | "refusal" | "max_tokens" | ...
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  costUsd: number;
  latencyMs: number;
}

export interface LLMProvider {
  readonly name: string; // "anthropic" | "openai-compatible" | "ollama"
  classify(req: ClassifyRequest, model: string): Promise<ClassifyResult>;
}

export interface ModelPrice {
  inputPerM: number;
  outputPerM: number;
  cacheReadPerM?: number;
}
