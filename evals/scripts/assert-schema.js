// promptfoo javascript assertion: post-validation that JSON Schema alone does not enforce.
// Mirrors src/shared/classification.ts (keep in sync until the Zod schema is shared).
module.exports = (output) => {
  const o = typeof output === 'string' ? JSON.parse(output) : output;
  const labels = (o.topics || []).map((t) => t.label);
  const problems = [];
  if (labels.length < 1 || labels.length > 3) problems.push('topics must have 1-3 items');
  if (!labels.includes(o.primary_topic)) problems.push('primary_topic not in topics');
  if (typeof o.confidence !== 'number' || o.confidence < 0 || o.confidence > 1) problems.push('confidence out of range');
  if (/https?:\/\/|www\.|₹|rs\.?\s?\d|\bfree\b|\brefund\b/i.test(o.suggested_reply || '')) problems.push('reply contains link/amount/promise');
  return problems.length === 0
    ? { pass: true, score: 1, reason: 'post-validation ok' }
    : { pass: false, score: 0, reason: problems.join('; ') };
};
