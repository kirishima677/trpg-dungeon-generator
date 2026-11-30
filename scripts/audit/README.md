# Audit CLI

対象: Phase 3.5-01 / baseline `211d221`、2026-11-30。

- `lexical.ts` / `functionMetrics.ts` / `duplicates.ts` / `history.ts`: 分析単位ごとの実装。
- `analyze.ts`: immutable Git blobsの分類/LOC/AST/CC/import/SCC/token重複/履歴。
- `baseline.ts`: quality / compatibility / coverage / e2e / packagesの実行結果と環境。
- `generation.ts`: 明示Golden capture / check、固定105ケース、非決定時間の分離。
- `bundle.ts`: 本番chunk・module内訳、raw/gzip/Brotli、別Worker artifact。
- `compare.ts`: 欠測をnullで保つBefore/After比較。生成意味差は失敗として返す。
- `probes.ts`: isolated fake IndexedDBで既存stale保存を観測。実ブラウザDBを操作しない。
- `validate.ts`: 新資料のfile links、JSON、Mermaid、集計、製品差分。
- `test-reporter.mjs` / `coverage.ts`: Node event集計。native重複分母をsource率としない。
- `common.ts`: Git対象・相対path・出力保護・統計等。
- `tsconfig.json` / `jsdom.d.ts`: 監査自身の型検査。製品の型設定は変更しない。

通常出力は`node_modules/.cache/codebase-audit/reports`。tracked baselineの上書きは明示`--replace`なしで拒否します。Goldenはさらにcaptureを必須にします。

[コマンド・精度・制約・再現手順](../../docs/development/codebase-audit-tools.md) / [監査結果](../../docs/audits/phase-3.5/README.md)。
