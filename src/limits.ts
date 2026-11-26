export interface JsonLimits {
  /** Maximum nesting depth of arrays/objects. Default: 128. */
  maxDepth?: number;
  /** Maximum total JSON values (objects, arrays, strings, numbers, booleans, null). Default: 1_000_000. */
  maxNodes?: number;
  /** Maximum length of any single string or object key, in characters. Default: 1_000_000. */
  maxStringLength?: number;
  /** Maximum total object keys. Default: 100_000. */
  maxKeys?: number;
  /** Maximum digits in any number literal. Default: 400. */
  maxNumberDigits?: number;
  /** Maximum input size in characters (≈ bytes for ASCII/UTF-8 JSON). Default: 67_108_864 (64 MiB). */
  maxInputBytes?: number;
}

export type LimitName = keyof Required<JsonLimits>;

export class BudgetExceededError extends Error {
  readonly limit: LimitName;
  readonly detail: string;

  constructor(limit: LimitName, detail: string) {
    super(`JSON budget exceeded: ${limit} — ${detail}`);
    this.name = 'BudgetExceededError';
    this.limit = limit;
    this.detail = detail;
  }
}

export const DEFAULT_LIMITS: Required<JsonLimits> = {
  maxDepth: 128,
  maxNodes: 1_000_000,
  maxStringLength: 1_000_000,
  maxKeys: 100_000,
  maxNumberDigits: 400,
  maxInputBytes: 64 * 1024 * 1024,
};

export function resolveLimits(limits?: JsonLimits): Required<JsonLimits> {
  return { ...DEFAULT_LIMITS, ...limits };
}
