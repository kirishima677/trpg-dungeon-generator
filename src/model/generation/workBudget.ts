export interface GenerationWorkBudget {
  readonly limit: number;
  readonly used: number;
  readonly remaining: number;
  /** Atomic reservation. A rejected reservation consumes nothing. There is no refund. */
  consume(units: number): boolean;
}
const budgets = new WeakSet<object>();
export const isGenerationWorkBudget = (
  value: unknown,
): value is GenerationWorkBudget =>
  !!value && typeof value === "object" && budgets.has(value);
export function createGenerationWorkBudget(
  limit: number,
): GenerationWorkBudget {
  if (!Number.isSafeInteger(limit) || limit < 0)
    throw new Error("処理予算は0以上の安全整数で指定してください。");
  let used = 0;
  const budget = Object.freeze({
    limit,
    get used() {
      return used;
    },
    get remaining() {
      return limit - used;
    },
    consume(units: number) {
      if (!Number.isSafeInteger(units) || units < 0)
        throw new Error("処理単位は0以上の安全整数で指定してください。");
      if (units > limit - used) return false;
      used += units;
      return true;
    },
  });
  budgets.add(budget);
  return budget;
}
