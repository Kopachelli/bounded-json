# bounded-json

[![npm](https://img.shields.io/npm/v/bounded-json)](https://www.npmjs.com/package/bounded-json) [![minzip](https://img.shields.io/bundlephobia/minzip/bounded-json)](https://bundlephobia.com/package/bounded-json) [![zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)](https://www.npmjs.com/package/bounded-json?activeTab=dependencies)

Resource-bounded JSON parsing and validation. A drop-in `JSON.parse` replacement that refuses adversarial input before it exhausts memory.

> *"Is this input safe to parse — not just in bytes, but in structure?"*

Byte-size limits alone don't stop a 4 MiB payload containing a million tiny elements or a string of a million keys — validation and traversal can still exhaust memory. `bounded-json` enforces budgets on the things that actually cost resources: depth, node count, key count, string length, and number precision.

## Usage

```ts
import { parseBounded, assertWithinBudget, BudgetExceededError } from 'bounded-json';

try {
  const data = parseBounded(requestBody, {
    maxDepth: 64,
    maxNodes: 100_000,
    maxStringLength: 64 * 1024,
    maxKeys: 10_000,
  });
} catch (e) {
  if (e instanceof BudgetExceededError) {
    // e.limit tells you exactly which budget was violated
    res.status(413).json({ error: e.message });
  } else {
    throw e; // SyntaxError for malformed JSON, same as JSON.parse
  }
}

// Already-parsed value (e.g. from another parser or a cache)?
assertWithinBudget(value, { maxDepth: 64 });
```

## Limits

| Limit | Default | Bounds |
|---|---|---|
| `maxDepth` | 128 | Array/object nesting |
| `maxNodes` | 1,000,000 | Total JSON values |
| `maxStringLength` | 1,000,000 chars | Any string or object key |
| `maxKeys` | 100,000 | Total object keys |
| `maxNumberDigits` | 400 | Digits per number literal |
| `maxInputBytes` | 64 MiB | Input size, checked before parsing |

All limits are optional and merged over the defaults. Parsing is a small dependency-free recursive-descent parser — no regex catastrophic backtracking, no intermediate DOM, budgets checked *during* the scan so oversized input is rejected early.

## Contract

- Valid input produces results **identical to `JSON.parse`** (including escapes, surrogate pairs, and number grammar — `01`, `+1`, `.5`, `1.` are rejected).
- Malformed input throws `SyntaxError`, same as `JSON.parse`.
- Budget violations throw `BudgetExceededError` with `.limit` and `.detail`.
- `assertWithinBudget` is iterative (explicit stack), safe on structures deeper than the call stack.

## Guarantees and limits

- Budgets bound *structure*, not semantics. A payload within all budgets can still be large in absolute terms — combine with transport-level size limits.
- `maxNumberDigits` counts digits in the literal; `assertWithinBudget` approximates via `String(value)` since the literal is gone.
- Keys like `__proto__`, `constructor`, `prototype` can never pollute the prototype chain — output objects are null-prototype or safely assigned regardless of input.
- Pure TypeScript, zero dependencies, runs in Node and browsers.

## Development

```sh
npm install
npm test
```

## Related packages

- [redact-log](https://github.com/Kopachelli/redact-log) — secret redaction for logs
- [verifiable-log](https://github.com/Kopachelli/verifiable-log) — tamper-evident audit logs

All by the same author; zero dependencies, MIT.
