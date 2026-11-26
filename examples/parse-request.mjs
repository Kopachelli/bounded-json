// Parse an untrusted JSON body with hard resource budgets — the defense
// against payloads that are small in bytes but huge in structure.
//
// Run:  npm install && npm run build && node examples/parse-request.mjs
import { assertWithinBudget, BudgetExceededError, parseBounded } from 'bounded-json';

const MAX = {
  maxDepth: 32,
  maxNodes: 50_000,
  maxStringLength: 256 * 1024,
  maxKeys: 5_000,
  maxNumberDigits: 100,
};

// A normal webhook payload parses fine.
const ok = parseBounded('{"event":"invoice.paid","id":"in_123","amount":19900}', MAX);
console.log('parsed:', ok.event, ok.id);

// A 4 KiB payload with 100k nested arrays? No — depth stops it first.
const attack = '['.repeat(10_000) + '1' + ']'.repeat(10_000);
try {
  parseBounded(attack, MAX);
} catch (e) {
  console.log('blocked:', e instanceof BudgetExceededError ? `${e.limit}: ${e.detail}` : e.message);
}

// Element flood: many small values cost nodes, not bytes.
const flood = '[' + '0,'.repeat(60_000) + '0]';
try {
  parseBounded(flood, MAX);
} catch (e) {
  console.log('blocked:', e instanceof BudgetExceededError ? `${e.limit}: ${e.detail}` : e.message);
}

// Value from another source (cache, queue): same budgets apply.
try {
  assertWithinBudget({ nested: { deep: { deeper: 'x'.repeat(300_000) } } }, MAX);
} catch (e) {
  console.log('blocked:', e instanceof BudgetExceededError ? `${e.limit}: ${e.detail}` : e.message);
}
