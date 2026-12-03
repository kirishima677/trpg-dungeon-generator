# Audit CLI

対象: Phase 3.5-01 / baseline `211d221`、2026-11-30。

- `lexical.ts` / `functionMetrics.ts` / `duplicates.ts`: 分析単位ごとの実装。
- `analyze.ts`: immutable Git blobsの分類、LOC、AST、CC、import、SCC、token重複、Package集計。個別の `audit:codebase` で実行。
- `generation.ts`: 明示Golden capture / check、固定105ケース、非決定時間の分離。
- `bundle.ts`: 本番chunk・module内訳、raw/gzip/Brotli、別Worker artifact。
- `compare.ts`: 欠測をnullで保つBefore/After比較。生成意味差は失敗として返す。
- `coverage.ts`: 旧Native出力を比較・検証する集計。通常の監査ツールテストから参照する。
- `common.ts`: Git対象・相対path・出力保護・統計等。
- `tsconfig.json`: 監査自身の型検査。

通常出力は`node_modules/.cache/codebase-audit/reports`。tracked baselineの上書きは明示`--replace`なしで拒否します。Goldenはさらにcaptureを必須にします。

旧baseline・Native reporter・文書検証・保存probeはH1で退役しました。[固定Refでの履歴再現](../../docs/audits/phase-3.5/tooling-retirement-h1/history.md)を使って当時のCLIを実行できます。現行の品質・文書検査は[品質コマンド一覧](../../docs/development/quality/command-reference.md)を参照してください。

H2の初期工程別履歴集計は[旧静的7種の固定Ref再現](../../docs/audits/phase-3.5/tooling-retirement-h2/history.md)へ移行しました。

[コマンド・精度・制約・再現手順](../../docs/development/codebase-audit-tools.md) / [監査結果](../../docs/audits/phase-3.5/README.md)。
