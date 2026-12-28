import { z } from "zod";

/**
 * Zod's array, but its validation stops at the first wrong item. Zod keeps an issue for each,
 * so a request with millions of wrong items would fill the server's memory.
 */
export const GuardedArray: z.core.$constructor<z.ZodArray> = z.core.$constructor(
  "GuardedArray",
  (inst, def) => {
    z.ZodArray.init(inst, def);
    inst._zod.parse = (payload, context) => {
      const input: unknown = payload.value;
      if (!Array.isArray(input)) {
        payload.issues.push({ expected: "array", code: "invalid_type", input, inst });
        return payload;
      }
      // As long as the input from the start, for checks on its length to judge.
      const items: unknown[] = [...input];
      payload.value = items;
      for (const [index, item] of input.entries()) {
        const result = def.element._zod.run({ value: item, issues: [] }, context);
        if (result instanceof Promise) {
          throw new z.core.$ZodAsyncError();
        }
        if (result.issues.length > 0) {
          payload.issues.push(...z.core.util.prefixIssues(index, result.issues));
          return payload;
        }
        items[index] = result.value;
      }
      return payload;
    };
  },
);

/**
 * A schema for arrays from untrusted input that have no maximum length, in place of `z.array`.
 * It reports only the first wrong item, so what is wrong with a request stays small however long
 * the array is. An array with a `max` doesn't need it: Zod refuses one too long unread.
 *
 * @param element The items' schema, which can't be asynchronous.
 */
export function guardedArray<Element extends z.ZodType>(element: Element): z.ZodArray<Element> {
  // The constructor is typed for any element, and keeps the one it is given.
  return new GuardedArray({ type: "array", element }) as unknown as z.ZodArray<Element>;
}
