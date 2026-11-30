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

/** A branded, non-refundable local view. Every accepted unit is charged to the parent exactly once. */
export function createGenerationWorkBudgetView(parent: GenerationWorkBudget, limit: number): GenerationWorkBudget {
  if (!isGenerationWorkBudget(parent) || !Number.isSafeInteger(limit) || limit < 0)
    throw new Error("局所予算には有効な親予算と0以上の安全整数が必要です。");
  let used = 0;
  const view = Object.freeze({
    limit,
    get used() { return used; },
    get remaining() { return Math.min(limit - used, parent.remaining); },
    consume(units: number) {
      if (!Number.isSafeInteger(units) || units < 0) throw new Error("処理単位が不正です。");
      if (units > limit - used || !parent.consume(units)) return false;
      used += units;
      return true;
    },
  });
  budgets.add(view);
  return view;
}
