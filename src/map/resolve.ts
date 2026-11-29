/**
 * Follows `var()` references in a custom property's value to the text they stand for, as CSS
 * substitutes them: every `var()` in the value, nested ones included, with its fallback when the
 * property it names is not declared. A cycle is refused, and no fallback rescues it, because CSS
 * makes every property in a cycle invalid.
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
  void value;
  void lookup;
  void self;
  throw new Error("not implemented");
}
