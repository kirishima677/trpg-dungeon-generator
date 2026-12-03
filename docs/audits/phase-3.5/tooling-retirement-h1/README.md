# Phase 3.5-08-C2-01 / C3-01 旧監査設備H1の退役

C1の評価を受けて承認された選択的縮退方針に沿って、初回監査専用の4ファイル・4入口を退役した。保存済みReportと固定Git Refを使って当時の実行を再現する。開始はPR #49マージ後の `17854d24e1f1917ae3ba38b015284dbdf0606ac0`。同SHAの [master CI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/46998962969) で全7ジョブ成功を確認した。

| ファイル・入口 | 現行の利用関係と移行先 | 履歴再現 | 判定 |
|---|---|---|---|
| `scripts/audit/baseline.ts` / `audit:baseline`、`audit:coverage` | package entryから呼ぶ手動診断。現行回帰は `quality:gate` と6 group、元TSのCoverageは `analyze:coverage` | 初期設備Refで品質、互換性、E2E、packages、旧Nativeを実行 | Retire |
| `scripts/audit/test-reporter.mjs` | 旧baselineのNode reporter 3箇所から起動。共有の `coverage.ts` は通常テストから参照する | 初期のNode出力とNativeの件数・分母を確認 | Retire |
| `scripts/audit/validate.ts` / `audit:verify` | package entryからの初期資料検査。現行のリンク・図・ADR・CI契約は `docs:check` とdocs group | 初期設備Ref・Mermaid 12.4.0で旧18図・Reportの検証 | Retire |
| `scripts/audit/probes.ts` / `audit:probes` | package entryからの初期事故調査。現行は保存CAS/旧DB/実IndexedDBの回帰 | 初期とCAS後の固定Refで競合通知と座標を個別照合 | Retire |

依存閉包はnpm scripts、内部import・dynamic import・子process、CI、Node/設備テスト、fixture、Golden、Benchmarks、Report生成、ADR・運用文書・Skillを確認。H1のコード依存は旧baselineから旧reporterと、H1側から共通監査や製品への参照。現行経路がH1へ到達する参照は確認されなかった。型・Lintの全体対象にあった4ファイルは同じ設定でソースの削除に伴って母集団から外れる。旧リンクは固定Refへ向け、実行手順は [固定Ref再現](history.md) へ案内した。

外部配布用のnpm packageではない。リポジトリ外の手動操作、AIや外部Scriptの実行頻度は取得できない。既知の現行利用者による保留は0件。旧入口の利用が後から判明した場合は、固定Refへの移行を案内する。必須検出や重大な履歴再現性が欠ける場合は、退役PRをGitでrevertする。復旧後は `quality:gate` とCI全7ジョブを確認する。

## 判定

| 項目 | 評価 |
|---|---|
| マージ評価 | B · Merge with Follow-up。リポジトリ外の旧入口利用は未確認。利用が判明した場合に固定Refへの移行を案内 |
| 設備縮退 | Established。旧4ファイル・4入口を退役、純削減529 SLOC。保留0 |
| 設備再適格性 | Established。現行の完全ゲート、同じ正負例、保存済みEvidenceの読取りと同一Ref比較で確認。最終SHAのリモート結果はcommit checksで照合 |
| 履歴再現 | 固定Refで旧baseline、Chromium、Native Coverage、文書、保存probeを確認。旧OS・他ブラウザ・将来の依存配布は未確認 |
| Phase 4移行 | B · Ready with Follow-up。既存の大規模候補や資源境界の課題を引き継ぐ |

## H2・H3と次の判断

この節はH1終了時点の記録です。旧ASTの後続の分離・退役範囲は [H2の結果](../tooling-retirement-h2/README.md) を参照してください。

`audit:codebase` と `analyze:all` の `custom-audit` を継続する。独立監査の `tests/auditTooling.test.ts` はWorker URL・alias・資産・SCC・診断分母を検証し、Coverage分母と旧Report比較も確認する。H1から `common.ts` / `coverage.ts` に向かう利用が減り、H2からの参照と通常テスト、現行Goldenの `generation.ts`、`bundle.ts`、`compare.ts` は残る。

H2の候補本体はC1実測の1,179 SLOC、Adjusted CC 263、Cognitive正値合計315。任意一括から `custom-audit` を個別に呼ぶ構成は次工程で評価できる。旧静的7種の履歴再生を利用しつつ、通常テストと外部の旧JSON読者、alias・Worker・資産・SCC・未測定の分母を保護し、任意解析とその負対照を再実行する必要がある。H2、D1、R1、P1はそれぞれ別の承認事項。

[固定Refと履歴の検証](history.md)・[前後計測と再適格性](verification.md)・[現行の品質コマンド](../../../development/quality/command-reference.md)・[ADR-0023](../../../adr/0023-quality-evidence-contract.md)
