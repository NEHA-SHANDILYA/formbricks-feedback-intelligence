// Sketch: classification schema v1. Keep enums in sync with docs/PRD.md section 9.
import { z } from "zod";

export const TOPICS = [
  "food_quality", "food_temperature", "portion_size", "order_accuracy", "wait_time",
  "delivery", "packaging", "staff_behaviour", "hygiene", "food_safety", "pricing_value",
  "billing_payment", "offers_loyalty", "app_ordering", "ambience", "other",
] as const;

export const Classification = z.object({
  sentiment: z.enum(["positive", "neutral", "negative", "mixed"]),
  topics: z.array(z.object({ label: z.enum(TOPICS), evidence: z.string() })),
  primary_topic: z.enum(TOPICS),
  urgency: z.enum(["low", "medium", "high", "critical"]),
  urgency_reason: z.string(),
  order_channel: z.enum(["dine_in", "takeaway", "delivery", "unknown"]),
  outlet_mention: z.string().nullable(),
  language: z.string(),
  suggested_reply: z.string(),
  injection_suspected: z.boolean(),
  confidence: z.number(),
});
export type Classification = z.infer<typeof Classification>;

/** Checks the JSON schema cannot express. Returns a list of problems (empty = valid). */
export function postValidate(c: Classification, redactedText: string): string[] {
  const problems: string[] = [];
  const labels = c.topics.map((t) => t.label);
  if (labels.length < 1 || labels.length > 3) problems.push("topics must have 1-3 items");
  if (!labels.includes(c.primary_topic)) problems.push("primary_topic not in topics");
  if (c.confidence < 0 || c.confidence > 1) problems.push("confidence out of range");
  for (const t of c.topics) {
    if (!t.evidence || !redactedText.includes(t.evidence)) problems.push(`ungrounded evidence for ${t.label}`);
  }
  if (c.suggested_reply.length > 400) problems.push("reply too long");
  if (/https?:\/\/|www\.|₹|rs\.?\s?\d|\bfree\b|\brefund\b/i.test(c.suggested_reply)) {
    problems.push("reply contains link/amount/promise");
  }
  return problems;
}
