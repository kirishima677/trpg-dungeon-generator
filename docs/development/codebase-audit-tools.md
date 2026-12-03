# コードベース監査ツール

対象: Phase 3.5-01、基準`211d221`、2026-11-30。製品コードを変えずに計測・比較するためのNode/TypeScript CLIです。[監査索引](../audits/phase-3.5/README.md)から結果を読めます。

## 実行環境と出力の保護

静的集計・比較、生成Golden、Bundle計測は既存のNode、tsx、TypeScript Compiler API、Git、Vite、zlibを利用します。初期baseline、Native Coverage、文書検証、保存probeは[H1で退役](../audits/phase-3.5/tooling-retirement-h1/README.md)しました。旧版の再実行は[固定Refとlockfile](../audits/phase-3.5/tooling-retirement-h1/history.md)を使います。

H2では現行の静的集計を個別の `audit:codebase` にしました。初期工程の履歴集計が必要な場合は、[旧静的7種の固定Ref再現](../audits/phase-3.5/tooling-retirement-h2/history.md)を使ってください。

**通常出力先は`node_modules/.cache/codebase-audit/reports`です。** committed baselineの`reports/audit`を暗黙に更新しません。`--out`で別の保存先を選べます。tracked reportの上書きは拒否し、意図的に更新するときだけ`--replace`を明示します。Goldenには既存ファイルの追加ガードもあります。

```sh
npm ci
# 軽量・オフライン: HEADにある全Git blobを解析
npm run audit:codebase
# 特定commitの規模/依存を分析（checkoutは変更しない）
npm run audit:codebase -- --ref 211d221 --out node_modules/.cache/audit-before

# 現行の動作検証と元TS/TSXのCoverage
npx playwright install chromium
npm run quality:gate
npm run analyze:coverage
npm run docs:check
npm run audit:bundle
npm run audit:typecheck
```

生成・Bundleと現行ゲートは作業ツリーのコードを実行します。過去の製品動作を確認するときは対象の履歴に対応するcheckoutが必要です。初期 `211d221` のNode 1,287件と、以降の通常Nodeテストの件数は各Refの記録を参照してください。

## Golden: captureとcheckを分ける

```sh
# 新しい空の出力先へ明示capture。既存固定100 Seed + 代表規模5例
npm run audit:generation -- --capture --out node_modules/.cache/new-golden
# committed基準と比較する。基準ファイルは書き換えない
npm run audit:generation -- --check reports/audit/generation-baseline.json
# 意図した基準更新時だけ。意味の変化を先にレビューする
# npm run audit:generation -- --capture --replace --out reports/audit
```

成功Plan、各Stage、Report、GM/Player Markdown、正規化DocumentをSHA-256で比較します。DocumentのUUID/Clockは監査用の安定Factoryへ明示注入します。生成・探索・乱数stream・Workの意味を変えません。巨大Plan全文を保存せず、Seed/Recipe Identity/Fingerprint/版/attempt/retry/Work/hashを保持します。

比較に不一致があれば非0で終了し、Seedと変更fieldを出力します。失敗状態も基準であり、16失敗を黙って除外しません。実時間は別の`generation-performance.json`で、意味hashへ含めません。

## Before/After比較

```sh
npm run audit:codebase -- --out node_modules/.cache/audit-after
npm run audit:compare -- --before reports/audit --after node_modules/.cache/audit-after
```

Production/Test LOC、files、500行超の製品ファイル、CC、SCC、重複、export候補、Coverage状態、test/build時間、Bundle、生成hash等を比較します。missingはnull、環境/lock/tool版の違いはwarningです。今回保存した`comparison.json`は同じ基準commitの静的分析を別出力先へ再実行した比較です。性能・生成等の再測定がない欄はnullに保ち、refactor後の改善を示す資料とは扱いません。7種の集計の再現一致は`static-reproducibility.json`、生成の独立再実行は`generation-comparison.json`に分けています。CPU負荷を統制しない単発時間から自動で性能回帰と断定しません。Goldenの意味が異なる場合は非0で終了します。

## 規約と精度

- Git scopeは`ls-tree -rz`と`cat-file --batch`のimmutable blob。Untracked、ignored、node_modules、dist、cache、ブラウザ成果物を含めません。symlink先を読まずblobを数えます。
- 分類は排他的。実装、test、fixture、生成資料、sample、doc、configuration、tool、benchmark、asset、dependency metadataを分けます。binaryはbyte数だけです。
- LOCはphysical、blank、comment-only、code/contentを分けます。コメントは字句近似。Markdown/JSONを実装SLOCへ混ぜません。
- ASTはFunction/Class/Interface/type/export、引数・ネスト・CC、any/unknown/cast/non-null等を抽出します。import bindingを確認し、RegExp.testをテスト宣言へ数えません。Component/Hookはheuristicです。
- importはtype/static/dynamic/Worker、barrel、alias、test、externalを区別。SCCはruntime/type/combinedを別集計。Fan-in/outとmodule couplingを記録します。
- 完全一致token窓は50 token、cross-fileのみ。識別子を保ち、rolling hashの衝突はtoken比較で除去。被覆unionを使い、重なる窓を合算しません。意味的重複率とは呼びません。
- 未使用export/file/asset/packageは候補です。public API、computed import、implicit types、外部利用を確認せず削除しません。
- 初期の工程別履歴はfirst-parent deltaです。固定Refの旧版を使うと、当時のbranch名による工程分類で再現できます。
- CCは1+if/loop/case/catch/三項/&&/||/??。nested関数は別計測。Cognitive Complexityの正式値は未測定です。

## Coverage

初期監査ではNative Nodeを専用reporterで実行しました。tsx/Workerの複数module URLが同じsource pathに対応するため、保存済み `coverage.json` はpartialで、元TSの率はnullです。現行の計測は `analyze:coverage` と[Coverageの定義](quality/concepts/coverage.md)を参照してください。

## Packageネットワーク監査

初期版は `npm ls`、`npm audit`、`npm outdated` の取得日時・子コマンド終了コード・JSONを保存しました。現行の任意検査は `analyze:security` を使います。outdatedのexit 1は更新候補、通信・JSONエラーは未評価として記録します。

## 図と文書の検証

現行文書の必須検証は `docs:check` とgateのdocs groupです。ローカル参照・図・コード参照・ADR・Workflowの検査範囲は[Documentation Policy](quality/documentation-policy.md)を参照してください。初期資料の集計と保護差分を再検証する場合は、[固定Refの手順](../audits/phase-3.5/tooling-retirement-h1/history.md)で旧Mermaid parserを含めて実行します。

## レポートschemaと量

個別の `audit:codebase` は `metrics`、`symbols`、`complexity`、`dependencies`、`duplicates`、`packages` の6 JSONを出力します。旧 `history.json` は固定Refから生成します。再利用した出力先に残る旧ファイルの取得元Refは個別に確認し、現在の出力は新しいディレクトリと実行時の `outputs` を照合します。Golden、Bundle、保存済みの初期レポートは各手順を参照してください。

全graph/関数索引の大きなJSONはcompactで保存し、詳細な手動評価はMarkdownに置きます。duplicate例は100件、遅いテストは30件へ制限し、総数やunion集計は全対象から計算します。NPM path等はrepo-relativeへ正規化します。生のcoverage、全Planや巨大browser成果物を無制限にGit登録しません。

監査ツール自身のテストは[tests/auditTooling.test.ts](../../tests/auditTooling.test.ts)、入口は[scripts/audit](../../scripts/audit)です。[未評価事項](../audits/phase-3.5/limitations.md)も併読してください。
