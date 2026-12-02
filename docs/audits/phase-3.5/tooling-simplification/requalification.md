# 再適格性と再現方法

判定は **Established（試験した契約の範囲）**。旧来の誤表示を実際の部分実行で比較し、通常経路と隔離した負対照で検出能力を確認した。開始点はPR #47マージ後の `375df11`。実装の参照はAUDIT-015 `a835051`、016 `ed72210`、017 `26e667a`。計測済みの製品・設備入力と、評価資料まで含むPR最終HEADを区別する。

## 正例と負対照

| 契約 | 再適格性の確認 |
|---|---|
| Finding identity・多重度・severity | 新規・既存・正当な解消、同数入れ替え、既存対象の部分減少、重大度変更。必須違反のFail-Closedを設備Unitで確認 |
| AUDIT-015範囲 | 未実行・対象外パス・範囲欠落・空範囲・成功0件・重複・失敗・設定差。旧Reportが読めることと、比較でAfter側の証拠が必要なことを確認 |
| 不正Evidence・実プロセス | 欠落、壊れたJSON、未知Schema、無効パス配列。実ENOENT・期限切れ・signalを区別し、不成功の結果に実測パスが付かないことを検査 |
| AUDIT-016静的照合 | 正常のCI YAML、groupの欠落・重複・未知、CLIの不正引数、常に成功する集約への変更。独立契約がRunner登録とCI matrixの同時欠落をそれぞれ拒否 |
| 実際の必須結果・集約 | 必須Tool結果の欠落・重複・mode不一致、比較JSONの不正形、古いcommit・Golden fingerprint不一致。実Workflowのshellをローカルで実行し、成功0・失敗/取消/skipは1。Report欠損・空は1、実在は0 |
| 既存設備用fixture | 設備Unit 28→32。既存のMicro、04-AのHistorical、正負ケースを保持。必須fixture 12、全19 fixtureは既存の入口から実行 |
| 07の対照と新規対照 | 既存設備4件、重複結果1件、誤解消3件、共通登録を削る対照1件で異常を検出した。独立Validatorの6変異も再実行し、期待する診断のassertionが失敗した |

隔離試験は評価対象のGit archiveを一時directoryへ展開し、既にある依存を参照。ひとつの具体的な条件だけを変異させ、1ケースに絞った既存または追加テストを実行する。各結果をexit/理由で判定し、毎回元の内容に戻した。Runnerとmatrixから `tests` を両方除いた対照は、実行前にstage registryを拒否。静的Workflow検査もmatrix不足を報告した。結合後の実機障害を起こす試験は行わず、失敗・skip・cancelの区分はCIの実コマンドと隔離YAMLで確認した。[負対照の記録](../../../../reports/quality/tooling-simplification/controls.json)

## 実レポートと製品回帰

比較前の `quality:fast` はMarkdownlintを実行せず、そのBaseline 102をResolvedに含めていた。修正後の実 `quality:fast` は成功し、Markdownlintの誤解消は0件。Markdownlintを評価したdocs groupは既存102件を報告した。JSONの `resolved`、Markdownの件数、CSVのResolved行数、AI JSONの件数を同じ結果と照合した。AI用の例示は旧来の上限件数を持つ。[実行証拠](../../../../reports/quality/tooling-simplification/verification.json)

製品テストの対象はNode 1,339、互換性129（subset）、Chromium E2E 7、105 Golden。保存CAS、旧DB、独立Validator/Oracle、GM/Player、Workerの生成・取消・終了、Work Budgetを固定する既存回帰を通す。固定100 Seedの結果は84成功・16失敗。正規化Golden fingerprintは `9f33e72f5db513db41499e2ee15f64f25fdc3dad337f74a2d9d8449522fcf871`。他エンジン、長期メモリ等は08の評価範囲を引き継ぐ。

旧Baselineの内容は現行の `quality-v2` 構成証拠で比較する。既存v1 Reportの読取りと複雑度比較を実行した。保存済みAfterに実測範囲の証拠がないLint/型の解消は保留。内部利用は `quality:compare`、JSON、Markdown、AI要約、CSVとCI Artifactを確認。外部消費者は未確定。製品・設備の実行に使う設定とlock、Golden、Analysis Golden、Baselineを更新していない。

## 再現と環境

Node 26.13.1、npm 11.20.0、TypeScript 6.0.3、ESLint 10.16.0、SonarJS 4.2.3、macOS 26.6.2 arm64。既存版はlockで取得する。Playwright Chromiumは `npx playwright install chromium` で用意する。オプションの外部Toolは[導入資料](../../../development/quality/tool-installation.md)に従う。実行時間は各1試行（同一Ref複雑度は2回）。キャッシュ・ホストの同時負荷による差を含むため性能改善の実測としない。

```sh
npm ci
phase08b_out=node_modules/.cache/quality/tooling-simplification
QUALITY_OUT="$phase08b_out/fast" npm run quality:fast
QUALITY_OUT="$phase08b_out/gate" npm run quality:gate
QUALITY_OUT="$phase08b_out/fixtures" npm run quality:verify-tools
QUALITY_OUT="$phase08b_out/complexity" npm run analyze:complexity
QUALITY_OUT="$phase08b_out/repeat" npm run analyze:complexity
QUALITY_OUT="$phase08b_out/compare" npm run quality:compare -- \
  --before node_modules/.cache/quality/tooling-complexity-review/complexity/quality-report.json \
  --after "$phase08b_out/complexity/quality-report.json"
npm run docs:check
git diff --check 375df11 HEAD
```

Beforeキャッシュがない場合は `375df11` のcheckoutで `analyze:complexity` を取得する。Gateは同じ構成・製品入力と証拠結果で比較できる。 `quality:gate` で `gate.complete` と `passed` を確認。 `quality:fast` の実行結果からMarkdownlintが存在せずResolvedにも含まれないこと、完全gateの `tools/markdownlint.json` に実測範囲と指摘があることを確認する。ReferenceのSLOC・依存用コマンドは[08-A再現手順](../tooling-complexity-review/reproduction.md)。両方の `tools/complexity.json` の `metrics` から座標・symbol・値・summaryを同Refで照合する。

負対照は[07の再現手順](../tooling-refactor/reproduction.md)を使用する。追加対照は `core.mjs` の観測パス検査、 `measured`、 `comparable` の条件をそれぞれ外し、 `core.test.mjs` の `only successful unique evidence` を個別実行。必須結果欠損・重複は `artifactContracts.ts` の該当検査を外し、 `a required result must appear` を実行。共通登録の対照は隔離Runnerの `stages.tests` とCIのmatrixから `tests` を削除し、 `gate --group docs` のregistry拒否と静的checkerの不足検出を確認する。負対照の改変ファイルは隔離ディレクトリだけに置く。

リモート検証ではPRの最新HEADまたは同じpush SHAの `Quality code / tests / regression / build / browser / docs` と `Quality Gate` の完了を照合する。今回追加したpush対象は作業ブランチのCI起動用。失敗・取消・未実施は成功に含めない。
