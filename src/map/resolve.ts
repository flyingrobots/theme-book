/**
 * Follows `var()` references in a custom property's value to the text they stand for, as CSS
 * substitutes them: every `var()` in the value, nested ones included, with its fallback when the
 * property it names is not declared or does not resolve. A cycle is refused, and no fallback
 * rescues it, because CSS makes every property in a cycle invalid.
 */

export type Resolution =
  | { readonly ok: true; readonly value: string }
  | {
      readonly ok: false;
      readonly reason: "cyclic-var" | "unresolved-var";
      /** The property whose reference failed: the one undeclared, or the one that closes the cycle. */
      readonly via: string;
    };

/**
 * Resolves `value` against `lookup`, which gives a property's declared value or undefined when the
 * property is not declared. `self` names the property `value` belongs to, so that a reference back
 * to it is a cycle.
 */
export function resolveValue(value: string, lookup: (name: string) => string | undefined, self?: string): Resolution {
  return substitute(value, lookup, self === undefined ? [] : [self]);
}

const VAR = /(?<![A-Za-z0-9_-])var\(/gi;

function substitute(text: string, lookup: (name: string) => string | undefined, stack: readonly string[]): Resolution {
  let out = "";
  let from = 0;
  for (;;) {
    VAR.lastIndex = from;
    const found = VAR.exec(text);
    if (found === null) break;
    const start = found.index;
    const close = closingParen(text, start + found[0].length - 1);
    // A var( that never closes is not a reference: leave the text as written.
    if (close === -1) break;
    out += text.slice(from, start);
    const inner = text.slice(start + found[0].length, close);
    const comma = topLevelComma(inner);
    const name = (comma === -1 ? inner : inner.slice(0, comma)).trim();
    const fallback = comma === -1 ? undefined : inner.slice(comma + 1);
    if (stack.includes(name)) return { ok: false, reason: "cyclic-var", via: name };
    const declared = lookup(name);
    let r: Resolution = declared === undefined ? { ok: false, reason: "unresolved-var", via: name } : substitute(declared, lookup, [...stack, name]);
    if (!r.ok && r.reason === "cyclic-var") return r;
    if (!r.ok) {
      if (fallback === undefined) return r;
      r = substitute(fallback, lookup, stack);
      if (!r.ok) return r;
    }
    out += r.value;
    from = close + 1;
  }
  out += text.slice(from);
  return { ok: true, value: out.replace(/\s+/g, " ").trim() };
}

/** The index of the `)` that closes the `(` at `open`, or -1. */
function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(") depth++;
    else if (ch === ")" && --depth === 0) return i;
  }
  return -1;
}

/** The index of the first comma outside parentheses, or -1. */
function topLevelComma(text: string): number {
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (ch === "," && depth === 0) return i;
  }
  return -1;
}
