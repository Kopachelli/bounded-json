import { BudgetExceededError, resolveLimits } from './limits.js';
import type { JsonLimits } from './limits.js';

class Parser {
  private pos = 0;
  private nodes = 0;
  private keys = 0;

  constructor(
    private readonly text: string,
    private readonly limits: ReturnType<typeof resolveLimits>,
  ) {}

  parse(): unknown {
    this.ws();
    const v = this.value(0);
    this.ws();
    if (this.pos !== this.text.length) this.fail('Unexpected trailing characters.');
    return v;
  }

  private fail(msg: string): never {
    throw new SyntaxError(`${msg} at position ${this.pos}.`);
  }

  private ws(): void {
    while (this.pos < this.text.length) {
      const c = this.text.charCodeAt(this.pos);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) this.pos++;
      else break;
    }
  }

  private peek(): string {
    return this.text[this.pos];
  }

  private value(depth: number): unknown {
    if (depth > this.limits.maxDepth) {
      throw new BudgetExceededError('maxDepth', `nesting deeper than ${this.limits.maxDepth}`);
    }
    this.nodes++;
    if (this.nodes > this.limits.maxNodes) {
      throw new BudgetExceededError('maxNodes', `more than ${this.limits.maxNodes} values`);
    }
    const c = this.peek();
    if (c === '{') return this.object(depth);
    if (c === '[') return this.array(depth);
    if (c === '"') return this.string();
    if (c === 't') return this.literal('true', true);
    if (c === 'f') return this.literal('false', false);
    if (c === 'n') return this.literal('null', null);
    if (c === '-' || (c >= '0' && c <= '9')) return this.number();
    this.fail(`Unexpected character ${JSON.stringify(c)}`);
  }

  private literal(word: string, val: unknown): unknown {
    if (this.text.startsWith(word, this.pos)) {
      this.pos += word.length;
      return val;
    }
    this.fail(`Invalid literal near "${word}".`);
  }

  private string(): string {
    // this.pos points at opening quote
    this.pos++;
    let out = '';
    let len = 0;
    const push = (s: string) => {
      out += s;
      len += s.length;
      if (len > this.limits.maxStringLength) {
        throw new BudgetExceededError(
          'maxStringLength',
          `string longer than ${this.limits.maxStringLength} characters`,
        );
      }
    };
    for (;;) {
      if (this.pos >= this.text.length) this.fail('Unterminated string.');
      const code = this.text.charCodeAt(this.pos);
      if (code === 0x22) {
        this.pos++;
        return out;
      }
      if (code === 0x5c) {
        // escape
        this.pos++;
        if (this.pos >= this.text.length) this.fail('Unterminated escape.');
        const e = this.text[this.pos];
        this.pos++;
        switch (e) {
          case '"': push('"'); break;
          case '\\': push('\\'); break;
          case '/': push('/'); break;
          case 'b': push('\b'); break;
          case 'f': push('\f'); break;
          case 'n': push('\n'); break;
          case 'r': push('\r'); break;
          case 't': push('\t'); break;
          case 'u': {
            const hex = this.text.slice(this.pos, this.pos + 4);
            if (!/^[0-9a-fA-F]{4}$/.test(hex)) this.fail('Invalid \\u escape.');
            this.pos += 4;
            const cu = parseInt(hex, 16);
            // Handle surrogate pairs.
            if (cu >= 0xd800 && cu <= 0xdbff && this.text.startsWith('\\u', this.pos)) {
              const hex2 = this.text.slice(this.pos + 2, this.pos + 6);
              if (/^[0-9a-fA-F]{4}$/.test(hex2)) {
                const lo = parseInt(hex2, 16);
                if (lo >= 0xdc00 && lo <= 0xdfff) {
                  this.pos += 6;
                  push(String.fromCharCode(cu, lo));
                  break;
                }
              }
            }
            push(String.fromCharCode(cu));
            break;
          }
          default:
            this.fail(`Invalid escape \\${e}.`);
        }
        continue;
      }
      if (code < 0x20) this.fail('Control character in string.');
      // Consume one UTF-16 code unit; surrogate pairs pass through as-is.
      push(this.text[this.pos]);
      this.pos++;
    }
  }

  private number(): number {
    const start = this.pos;
    if (this.peek() === '-') this.pos++;
    // int part
    if (this.peek() === '0') {
      this.pos++;
    } else if (this.peek() >= '1' && this.peek() <= '9') {
      while (this.peek() >= '0' && this.peek() <= '9') this.pos++;
    } else {
      this.fail('Invalid number.');
    }
    // fraction
    if (this.peek() === '.') {
      this.pos++;
      if (!(this.peek() >= '0' && this.peek() <= '9')) this.fail('Invalid fraction.');
      while (this.peek() >= '0' && this.peek() <= '9') this.pos++;
    }
    // exponent
    if (this.peek() === 'e' || this.peek() === 'E') {
      this.pos++;
      if (this.peek() === '+' || this.peek() === '-') this.pos++;
      if (!(this.peek() >= '0' && this.peek() <= '9')) this.fail('Invalid exponent.');
      while (this.peek() >= '0' && this.peek() <= '9') this.pos++;
    }
    const raw = this.text.slice(start, this.pos);
    const digits = (raw.match(/[0-9]/g) ?? []).length;
    if (digits > this.limits.maxNumberDigits) {
      throw new BudgetExceededError(
        'maxNumberDigits',
        `number literal with ${digits} digits (limit ${this.limits.maxNumberDigits})`,
      );
    }
    return Number(raw);
  }

  private array(depth: number): unknown[] {
    this.pos++; // [
    const arr: unknown[] = [];
    this.ws();
    if (this.peek() === ']') {
      this.pos++;
      return arr;
    }
    for (;;) {
      arr.push(this.value(depth + 1));
      this.ws();
      const c = this.peek();
      if (c === ',') {
        this.pos++;
        this.ws();
        continue;
      }
      if (c === ']') {
        this.pos++;
        return arr;
      }
      this.fail('Expected , or ] in array.');
    }
  }

  private object(depth: number): Record<string, unknown> {
    this.pos++; // {
    const obj: Record<string, unknown> = {};
    this.ws();
    if (this.peek() === '}') {
      this.pos++;
      return obj;
    }
    for (;;) {
      this.ws();
      if (this.peek() !== '"') this.fail('Expected object key.');
      const key = this.string();
      this.keys++;
      if (this.keys > this.limits.maxKeys) {
        throw new BudgetExceededError('maxKeys', `more than ${this.limits.maxKeys} object keys`);
      }
      this.ws();
      if (this.peek() !== ':') this.fail('Expected : after object key.');
      this.pos++;
      this.ws();
      const val = this.value(depth + 1);
      // "__proto__" assignment mutates the prototype instead of creating an
      // own property — classic prototype pollution in hand-rolled parsers.
      // JSON.parse creates an own property; match that.
      if (key === '__proto__') {
        Object.defineProperty(obj, key, { value: val, writable: true, enumerable: true, configurable: true });
      } else {
        obj[key] = val;
      }
      this.ws();
      const c = this.peek();
      if (c === ',') {
        this.pos++;
        continue;
      }
      if (c === '}') {
        this.pos++;
        return obj;
      }
      this.fail('Expected , or } in object.');
    }
  }
}

/**
 * JSON.parse with hard resource budgets. Throws BudgetExceededError
 * when any limit is violated and SyntaxError on malformed input —
 * the same error contract as JSON.parse, plus budgets.
 *
 * Limits bound adversarial input: deeply nested structures, element
 * floods, oversized strings/keys, and number literals with absurd
 * precision — the cases where byte size alone is not enough.
 */
export function parseBounded(text: string, limits?: JsonLimits): unknown {
  const resolved = resolveLimits(limits);
  if (text.length > resolved.maxInputBytes) {
    throw new BudgetExceededError(
      'maxInputBytes',
      `input of ${text.length} characters exceeds ${resolved.maxInputBytes}`,
    );
  }
  return new Parser(text, resolved).parse();
}
