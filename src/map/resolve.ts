/**
 * Follows `var()` references in a custom property's value to the text they stand for, as CSS
 * substitutes them (css-variables-1 §3): every `var()` in the value, nested ones included, with
 * its fallback when the property it names is not declared or is invalid. The properties in a
 * dependency cycle are invalid (§2.3) and are refused; a property outside the cycle that names one
 * of them takes its fallback, as for any invalid property.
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
  const inCycle = cycleMembers(lookup);
  if (self !== undefined && inCycle(self)) return { ok: false, reason: "cyclic-var", via: self };
  return substitute(value, lookup, inCycle);
}

const VAR = /(?<![A-Za-z0-9_-])var\(/gi;

/** Each `var()` in `text`: where it starts and ends, the property it names, and its fallback. */
function* references(text: string): Generator<{ start: number; end: number; name: string; fallback: string | undefined }> {
  let from = 0;
  for (;;) {
    VAR.lastIndex = from;
    const found = VAR.exec(text);
    if (found === null) return;
    const close = closingParen(text, found.index + found[0].length - 1);
    // A var( that never closes is not a reference: the rest stays as written.
    if (close === -1) return;
    const inner = text.slice(found.index + found[0].length, close);
    const comma = topLevelComma(inner);
    yield { start: found.index, end: close + 1, name: (comma === -1 ? inner : inner.slice(0, comma)).trim(), fallback: comma === -1 ? undefined : inner.slice(comma + 1) };
    from = close + 1;
  }
}

/** Every property a value depends on: each `var()` it holds, fallbacks included. */
function dependencies(text: string): string[] {
  const out: string[] = [];
  for (const r of references(text)) {
    out.push(r.name);
    if (r.fallback !== undefined) out.push(...dependencies(r.fallback));
  }
  return out;
}

/** Whether a property is in a dependency cycle: whether it can reach itself (§2.3). */
function cycleMembers(lookup: (name: string) => string | undefined): (name: string) => boolean {
  const memo = new Map<string, boolean>();
  return (start) => {
    const known = memo.get(start);
    if (known !== undefined) return known;
    const seen = new Set<string>();
    const stack = [...dependencies(lookup(start) ?? "")];
    let found = false;
    while (stack.length > 0 && !found) {
      const n = stack.pop()!;
      if (n === start) found = true;
      else if (!seen.has(n)) {
        seen.add(n);
        stack.push(...dependencies(lookup(n) ?? ""));
      }
    }
    memo.set(start, found);
    return found;
  };
}

function substitute(text: string, lookup: (name: string) => string | undefined, inCycle: (name: string) => boolean): Resolution {
  let out = "";
  let from = 0;
  for (const ref of references(text)) {
    out += text.slice(from, ref.start);
    const declared = lookup(ref.name);
    // The property named is invalid when it is in a cycle, undeclared, or does not resolve.
    let r: Resolution = inCycle(ref.name)
      ? { ok: false, reason: "cyclic-var", via: ref.name }
      : declared === undefined
        ? { ok: false, reason: "unresolved-var", via: ref.name }
        : substitute(declared, lookup, inCycle);
    if (!r.ok) {
      if (ref.fallback === undefined) return r;
      r = substitute(ref.fallback, lookup, inCycle);
      if (!r.ok) return r;
    }
    out += r.value;
    from = ref.end;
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
