import { BudgetExceededError, resolveLimits } from './limits.js';
import type { JsonLimits } from './limits.js';

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Validate an already-parsed value against the same budgets enforced by
 * parseBounded. Throws BudgetExceededError on the first violation.
 * Iterative (explicit stack) so it is safe on deeply nested input that
 * JSON.parse itself survived.
 */
export function assertWithinBudget(value: unknown, limits?: JsonLimits): void {
  const l = resolveLimits(limits);
  let nodes = 0;
  let keys = 0;
  const stack: { v: unknown; depth: number }[] = [{ v: value, depth: 0 }];

  while (stack.length > 0) {
    const { v, depth } = stack.pop()!;
    if (depth > l.maxDepth) {
      throw new BudgetExceededError('maxDepth', `nesting deeper than ${l.maxDepth}`);
    }
    nodes++;
    if (nodes > l.maxNodes) {
      throw new BudgetExceededError('maxNodes', `more than ${l.maxNodes} values`);
    }

    if (typeof v === 'string') {
      if (v.length > l.maxStringLength) {
        throw new BudgetExceededError(
          'maxStringLength',
          `string longer than ${l.maxStringLength} characters`,
        );
      }
    } else if (typeof v === 'number') {
      if (!Number.isFinite(v)) {
        throw new BudgetExceededError('maxNumberDigits', 'non-finite number is not valid JSON');
      }
      const digits = (String(v).match(/[0-9]/g) ?? []).length;
      if (digits > l.maxNumberDigits) {
        throw new BudgetExceededError(
          'maxNumberDigits',
          `number with ${digits} digits (limit ${l.maxNumberDigits})`,
        );
      }
    } else if (Array.isArray(v)) {
      for (let i = v.length - 1; i >= 0; i--) stack.push({ v: v[i], depth: depth + 1 });
    } else if (isObject(v)) {
      for (const [k, val] of Object.entries(v)) {
        keys++;
        if (keys > l.maxKeys) {
          throw new BudgetExceededError('maxKeys', `more than ${l.maxKeys} object keys`);
        }
        if (k.length > l.maxStringLength) {
          throw new BudgetExceededError(
            'maxStringLength',
            `object key longer than ${l.maxStringLength} characters`,
          );
        }
        stack.push({ v: val, depth: depth + 1 });
      }
    }
    // booleans, null, undefined: nothing further to check
  }
}
