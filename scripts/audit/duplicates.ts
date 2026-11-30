import { tokens, trivia } from "./lexical";
import type { TrackedFile } from "./common";
export function measureDuplicates(code: TrackedFile[], scope: string) {
  const selected = code.filter((f) => f.category === scope),
    sequences = selected.map((f) => ({
      file: f,
      tokens: tokens(f.text!, f.path.endsWith(".tsx")).filter(
        (t) => !trivia.has(t.kind),
      ),
    }));
  const window = 50;
  const hashes = new Map<number, { file: number; start: number }[]>();
  const tokenHashes = new Map<string, number>();
  const hashToken = (s: string) => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++)
      h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  let pow = 1;
  for (let i = 1; i < window; i++) pow = Math.imul(pow, 31);
  const masks = sequences.map((s) => new Uint8Array(s.tokens.length)),
    examples: any[] = [];
  let duplicateWindows = 0;
  for (let file = 0; file < sequences.length; file++) {
    const sequence = sequences[file].tokens,
      h = sequence.map((t) => {
        const key = t.kind + ":" + t.text;
        let v = tokenHashes.get(key);
        if (v === undefined) {
          v = hashToken(key);
          tokenHashes.set(key, v);
        }
        return v;
      });
    let rolling = 0;
    for (let i = 0; i < h.length; i++) {
      rolling = (Math.imul(rolling, 31) + h[i]) >>> 0;
      if (i >= window)
        rolling =
          (rolling - Math.imul(h[i - window], Math.imul(pow, 31))) >>> 0;
      if (i + 1 < window) continue;
      const start = i - window + 1,
        previous = hashes.get(rolling) ?? [];
      const match = previous.find(
        (p) =>
          p.file !== file &&
          sequence
            .slice(start, start + window)
            .every(
              (t, k) =>
                t.kind === sequences[p.file].tokens[p.start + k].kind &&
                t.text === sequences[p.file].tokens[p.start + k].text,
            ),
      );
      if (match) {
        duplicateWindows++;
        masks[file].fill(1, start, start + window);
        masks[match.file].fill(1, match.start, match.start + window);
        if (
          examples.length < 100 &&
          (!examples.length ||
            examples.at(-1).to.path !== selected[file].path ||
            start - examples.at(-1).tokenStart >= window)
        )
          examples.push({
            from: {
              path: selected[match.file].path,
              line: selected[match.file]
                .text!.slice(0, sequences[match.file].tokens[match.start].start)
                .split("\n").length,
            },
            to: {
              path: selected[file].path,
              line: selected[file]
                .text!.slice(0, sequence[start].start)
                .split("\n").length,
            },
            tokenStart: start,
            tokens: window,
          });
      }
      previous.push({ file, start });
      hashes.set(rolling, previous);
    }
  }
  const totalTokens = sequences.reduce((n, s) => n + s.tokens.length, 0),
    coveredTokens = masks.reduce((n, a) => n + a.reduce((a, b) => a + b, 0), 0);
  return {
    scope,
    windowTokens: window,
    totalTokens,
    coveredTokens,
    duplicateTokenPercent: totalTokens
      ? (100 * coveredTokens) / totalTokens
      : null,
    matchedWindows: duplicateWindows,
    examples,
    limitations: [
      "cross-file exact token windows only; identifiers and literals preserved",
      "not jscpd or a semantic duplication measure; short/intra-file clones are omitted",
      "examples capped at 100; total union coverage includes all matched windows",
    ],
  };
}
