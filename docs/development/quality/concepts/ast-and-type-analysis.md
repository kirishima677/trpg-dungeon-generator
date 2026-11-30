# AST・名前解決・型情報

ASTはソースの構造です。`a + b`は文字列の一致ではなくBinaryExpressionとoperandとして扱えます。コメントの`if`や文字列の`test()`を実コードの分岐・テストへ誤カウントしないために使います。

```ts
// "if" はこの関数の分岐ではない
export function choose(value: number | null) {
  return value === null ? 0 : value;
}
```

Symbol Tableは、同じ文字列がどの宣言を参照するか区別します。import alias、re-export、同名の局所変数を文字列検索だけで処理すると、未使用候補や文書参照で誤判定します。型情報は宣言からunionやPromiseの性質を追跡します。

Type-aware LintではtsconfigのscopeとCompiler Programが重要です。ファイルを対象へ渡してもProgramに含まれなければ正しい解析はできません。本基盤はsrc/tests/e2e/scripts/configを`tsconfig.quality.json`へ含め、意図的な負のfixtureを分離します。JS toolingは型推論をLintへ提供しますがcheckJsはfalseで、Compilerによる完全なJS型保証とは呼びません。

`strict`等の実効値と、`noUncheckedIndexedAccess`・`exactOptionalPropertyTypes`・`noImplicitReturns`追加時の診断を別に記録します。厳格化の大量診断を理由に製品全体へ無差別なassertionやignoreを追加しません。

文書の`code-ref`はTypeScript Compiler APIでトップレベル宣言/exportsを検証します。存在確認は契約や説明内容の正しさの証明ではありません。自然文中の任意の名前は機械判定対象にしません。
