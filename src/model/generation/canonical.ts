/** generation-canonical-v1: UTF-16 key order, JSON numbers, object undefined omitted.
 * Arrays keep order and reject holes/undefined. Strings retain their Unicode form. */
export const CANONICAL_VERSION = "generation-canonical-v1";
export const compareIds = (a: string, b: string) =>
  a < b ? -1 : a > b ? 1 : 0;
export function canonicalSerialize(input: unknown): string {
  const ancestors = new Set<object>();
  let nodes = 0;
  function visit(value: unknown, depth: number): string {
    if (++nodes > 2_000_000 || depth > 64)
      throw new Error("JSONの階層・要素数が上限を超えています。");
    if (value === null) return "null";
    if (typeof value === "string" || typeof value === "boolean")
      return JSON.stringify(value);
    if (typeof value === "number" && Number.isFinite(value))
      return JSON.stringify(value);
    if (typeof value !== "object")
      throw new Error("JSONにできない値が含まれています。");
    if (ancestors.has(value)) throw new Error("循環参照はJSONにできません。");
    if (Object.getOwnPropertySymbols(value).length)
      throw new Error("Symbolのプロパティは使用できません。");
    ancestors.add(value);
    try {
      if (Array.isArray(value)) {
        if (Object.keys(value).length !== value.length)
          throw new Error("配列の欠損・追加プロパティは使用できません。");
        for (const key of Object.keys(value))
          if (!("value" in Object.getOwnPropertyDescriptor(value, key)!))
            throw new Error("アクセサープロパティは使用できません。");
        return `[${Array.from(value, (v) => visit(v, depth + 1)).join(",")}]`;
      }
      if (![Object.prototype, null].includes(Object.getPrototypeOf(value)))
        throw new Error("通常のJSONオブジェクトが必要です。");
      const fields: string[] = [];
      for (const key of Object.keys(value).sort(compareIds)) {
        if (["__proto__", "prototype", "constructor"].includes(key))
          throw new Error("予約されたプロパティは使用できません。");
        const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
        if (!("value" in descriptor))
          throw new Error("アクセサープロパティは使用できません。");
        if (descriptor.value !== undefined)
          fields.push(
            `${JSON.stringify(key)}:${visit(descriptor.value, depth + 1)}`,
          );
      }
      return `{${fields.join(",")}}`;
    } finally {
      ancestors.delete(value);
    }
  }
  const result = visit(input, 0);
  if (new TextEncoder().encode(result).length > 32 * 1024 * 1024)
    throw new Error("JSONは32 MiBまでです。");
  return result;
}
export function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) deepFreeze(item);
    Object.freeze(value);
  }
  return value;
}
