import { ui } from "../components/ui";
import { b } from "./b";
import type { B } from "./types-b";
export const a = () => ui + b();
export type A = { b: B | null };
