import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertWithinBudget, BudgetExceededError, parseBounded } from '../dist/esm/index.js';

test('parses valid JSON identically to JSON.parse', () => {
  const samples = [
    '{}',
    '[]',
    '{"a":1,"b":[true,false,null],"c":"x","d":{"e":1.5e3}}',
    '"unicode: héllo wörld \\u0041\\ud83d\\ude00"',
    '[0,-1,3.14159,1e10,-2E-3]',
    '{"nested":{"deep":[{"x":[1,2,{"y":"z"}]}]}}',
    '"escapes: \\" \\\\ \\/ \\b \\f \\n \\r \\t"',
  ];
  for (const s of samples) {
    assert.deepEqual(parseBounded(s), JSON.parse(s));
  }
});

test('rejects malformed JSON like JSON.parse', () => {
  for (const s of ['{', '[1,', '{"a":}', '01', '+1', '.5', '"unterminated', '{a:1}', 'tru', '1.', '1e', '{"a" 1}']) {
    assert.throws(() => parseBounded(s), SyntaxError, `input: ${s}`);
  }
});

test('maxDepth stops nesting attacks', () => {
  const deep = '['.repeat(500) + '1' + ']'.repeat(500);
  assert.throws(() => parseBounded(deep, { maxDepth: 100 }), BudgetExceededError);
  try {
    parseBounded(deep, { maxDepth: 100 });
  } catch (e) {
    assert.equal((e as BudgetExceededError).limit, 'maxDepth');
  }
  // Within budget it parses.
  assert.deepEqual(parseBounded('[[[1]]]', { maxDepth: 10 }), [[[1]]]);
});

test('maxNodes stops element floods', () => {
  const flood = '[' + '1,'.repeat(5000) + '1]';
  assert.throws(() => parseBounded(flood, { maxNodes: 1000 }), BudgetExceededError);
});

test('maxKeys stops key floods', () => {
  const flood = '{' + Array.from({ length: 2000 }, (_, i) => `"k${i}":0`).join(',') + '}';
  assert.throws(() => parseBounded(flood, { maxKeys: 500 }), BudgetExceededError);
});

test('maxStringLength stops huge strings', () => {
  const s = '"' + 'x'.repeat(5000) + '"';
  assert.throws(() => parseBounded(s, { maxStringLength: 100 }), BudgetExceededError);
  // Long object key also caught.
  const k = '{"' + 'k'.repeat(5000) + '":1}';
  assert.throws(() => parseBounded(k, { maxStringLength: 100 }), BudgetExceededError);
});

test('maxNumberDigits stops precision floods', () => {
  const n = '1' + '0'.repeat(1000);
  assert.throws(() => parseBounded(n, { maxNumberDigits: 100 }), BudgetExceededError);
});

test('maxInputBytes rejects oversized input early', () => {
  const s = ' '.repeat(100) + '1';
  assert.throws(() => parseBounded(s, { maxInputBytes: 50 }), BudgetExceededError);
});

test('defaults are generous enough for normal payloads', () => {
  const big = JSON.stringify({ data: Array.from({ length: 10000 }, (_, i) => ({ id: i, name: `item-${i}` })) });
  assert.doesNotThrow(() => parseBounded(big));
});

test('assertWithinBudget validates parsed values', () => {
  assert.doesNotThrow(() => assertWithinBudget({ a: [1, 2, { b: 'x' }] }));
  assert.throws(
    () => assertWithinBudget({ a: 'x'.repeat(5000) }, { maxStringLength: 100 }),
    BudgetExceededError,
  );
  const deep: Record<string, unknown> = {};
  let cur = deep;
  for (let i = 0; i < 300; i++) {
    cur.n = {};
    cur = cur.n as Record<string, unknown>;
  }
  assert.throws(() => assertWithinBudget(deep, { maxDepth: 100 }), BudgetExceededError);
  // Key flood.
  const manyKeys: Record<string, number> = {};
  for (let i = 0; i < 2000; i++) manyKeys[`k${i}`] = i;
  assert.throws(() => assertWithinBudget(manyKeys, { maxKeys: 500 }), BudgetExceededError);
});

test('__proto__ key creates own property, no prototype pollution', () => {
  const out = parseBounded('{"__proto__":{"polluted":true},"a":1}') as Record<string, unknown>;
  assert.equal(Object.prototype.hasOwnProperty.call(out, '__proto__'), true);
  assert.equal(({} as any).polluted, undefined, 'global Object.prototype must stay clean');
  // the own property holds the parsed object
  assert.deepEqual(Object.getOwnPropertyDescriptor(out, '__proto__')?.value, { polluted: true });
  assert.equal(out.a, 1);
});

test('constructor and prototype keys parse as normal own properties', () => {
  const out = parseBounded('{"constructor":1,"prototype":2}') as Record<string, unknown>;
  assert.equal(out.constructor, 1);
  assert.equal(out.prototype, 2);
});
