import { ts, isCode } from "./common";
import type { TrackedFile } from "./common";
export function tokens(text: string, jsx = false) {
  const scanner = ts.createScanner(
      ts.ScriptTarget.Latest,
      false,
      jsx ? ts.LanguageVariant.JSX : ts.LanguageVariant.Standard,
      text,
    ),
    result: { kind: number; text: string; start: number; end: number }[] = [];
  for (
    let k = scanner.scan();
    k !== ts.SyntaxKind.EndOfFileToken;
    k = scanner.scan()
  )
    result.push({
      kind: k,
      text: scanner.getTokenText(),
      start: scanner.getTokenPos(),
      end: scanner.getTextPos(),
    });
  return result;
}
export const comments = new Set([
    ts.SyntaxKind.SingleLineCommentTrivia,
    ts.SyntaxKind.MultiLineCommentTrivia,
  ]),
  trivia = new Set([
    ...comments,
    ts.SyntaxKind.WhitespaceTrivia,
    ts.SyntaxKind.NewLineTrivia,
    ts.SyntaxKind.ShebangTrivia,
  ]);
export function lines(f: TrackedFile) {
  if (f.text === null)
    return { physical: 0, blank: 0, comment: 0, content: 0, sloc: null };
  const text = f.text,
    original = text === "" ? [] : text.replace(/\n$/, "").split(/\r?\n/);
  let stripped = text;
  if (isCode(f) || f.language === "JSON") {
    const t = tokens(text, f.path.endsWith(".tsx"));
    for (const item of [...t].reverse())
      if (comments.has(item.kind))
        stripped =
          stripped.slice(0, item.start) +
          item.text.replace(/[^\r\n]/g, " ") +
          stripped.slice(item.end);
  } else if (f.language === "CSS")
    stripped = text.replace(/\/\*[\s\S]*?\*\//g, (s) =>
      s.replace(/[^\r\n]/g, " "),
    );
  else if (["Markdown", "HTML", "SVG"].includes(f.language))
    stripped = text.replace(/<!--[\s\S]*?-->/g, (s) =>
      s.replace(/[^\r\n]/g, " "),
    );
  const clean = stripped.replace(/\n$/, "").split(/\r?\n/);
  let blank = 0,
    comment = 0,
    content = 0;
  original.forEach((line, i) => {
    if (!line.trim()) blank++;
    else if (!clean[i]?.trim()) comment++;
    else content++;
  });
  return {
    physical: original.length,
    blank,
    comment,
    content,
    sloc: ["TypeScript", "TSX", "JavaScript", "CSS", "HTML", "Shell"].includes(
      f.language,
    )
      ? content
      : null,
  };
}
