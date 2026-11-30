async function work(): Promise<void> {}
work();
[1].forEach(async () => { await work(); });
export function invalid(v: "a" | "b") { switch(v) { case "a": return 1; } }
declare const unsafe: any;
export const unsafeString: string = unsafe;
export function unsafeReturn(): string { return unsafe; }
import { useState } from 'react';
export function Invalid({ enabled }: { enabled: boolean }) {
  if (enabled) useState(1);
  return null;
}
