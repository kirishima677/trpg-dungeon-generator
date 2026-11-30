# コードベース監査ツール

対象: Phase 3.5-01、基準`211d221`、2026-11-30。製品コードを変えずに計測・比較するためのNode/TypeScript CLIです。[監査索引](../audits/phase-3.5/README.md)から結果を読めます。

## 実行環境と出力の保護

既存Node、tsx、TypeScript Compiler API、Git、Vite、Node zlibを利用します。project dependencyとlockfileの更新はありません。Node 26.13.1、TypeScript 6.0.3で実行確認しました。ブラウザE2Eには既存Playwright、Mermaidの構文検証だけには任意のローカルparserを使います。

**通常出力先は`node_modules/.cache/codebase-audit/reports`です。** committed baselineの`reports/audit`を暗黙に更新しません。`--out`で別の保存先を選べます。tracked reportの上書きは拒否し、意図的に更新するときだけ`--replace`を明示します。Goldenには既存ファイルの追加ガードもあります。

```sh
npm ci
# 軽量・オフライン: HEADにある全Git blobを解析
npm run audit:codebase
# 特定commitの規模/依存を分析（checkoutは変更しない）
npm run audit:codebase -- --ref 211d221 --out node_modules/.cache/audit-before

# 重い動作検証は別コマンド
npm run audit:baseline -- --mode quality
npm run audit:baseline -- --mode compatibility
npm run audit:coverage
npx playwright install chromium
npm run audit:baseline -- --mode e2e
npm run audit:bundle
npm run audit:probes
npm run audit:typecheck
```

Quality/生成/Probe/Bundleは実際のworking treeのコードを実行します。`--ref`はcheckoutの代用ではありません。Qualityと生成ではsrc/既存fixture等の対象差分を検出して誤ったcommitラベル付けを防ぎます。Qualityのテスト集合は対象commitの`tests/*.test.ts`から取得します。基準`211d221`では元の1,287件、今回追加した監査テストを含む現在の`npm test`では7件分増えます。全ての現在テストを確認する最終手順は`npm test`です。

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
- 履歴はfirst-parent delta。merged branchを再度加えず、branch名で対応の分からないものは未分類へ残します。
- CCは1+if/loop/case/catch/三項/&&/||/??。nested関数は別計測。Cognitive Complexityの正式値は未測定です。

## Coverage

Native Nodeを監査専用reporterで実行します。現在のtsx/Worker構成では複数module URLが同一source pathへ対応するため、raw分母をauthored source率にしません。`coverage.json`はpartial、sourceの率はnullで、native値・重複・欠測を残します。raw logはcacheにだけ保持し、16 MiB規模の詳細をGitへ追加しません。全Node結果とE2Eのブラウザ実行範囲も区別します。

## Packageネットワーク監査

```sh
npm run audit:baseline -- --mode packages
```

`npm ls --all --json`、`npm audit --json`、`npm outdated --json`の取得日時・exit code・JSONを保存します。outdatedのexit 1は更新候補を意味する場合があります。通信/JSONエラーを「脆弱性0」と読み替えません。audit fixやdependency更新はしません。送信は通常のregistryへのpackage metadataで、ソースコードやGMデータを外部解析サービスへ送る処理はありません。ライセンスはlock metadataのinventoryです。

## 図と文書の検証

通常の監査CLIは追加packageなしで動きます。Mermaidを実parserで確認する場合は、製品manifestを変えずcacheへ導入します。

```sh
npm --prefix node_modules/.cache/audit-mermaid install --no-audit --no-fund mermaid
npm run audit:verify
```

今回のparserはMermaid 12.4.0、MIT。採用理由はMermaid fenceの構文検査です。実moduleをローカルJSDOMでparseし、図を外部サービスへ送信しません。parserがなければ未検証/失敗を出し、成功扱いしません。Phase 3.5-01時点では小さな型宣言を利用しました。Phase 3.5-02からは開発依存`@types/jsdom`を利用し、既存コマンドを維持しています。

新資料のrelative file target、code path、JSON構文、Mermaid parse、集計整合と製品差分を検査します。全GitHub anchor・remote URLや図の全ブラウザlayoutの見栄えは保証しません。code Symbol名は実装調査と索引を併用します。

## レポートschemaと量

JSONはschemaVersion=1、対象commit、日時、tool versions、条件/limitationsを持ちます。`metrics`、`symbols`、`complexity`、`dependencies`、`duplicates`、`history`、`packages`、`baseline-manifest`、`coverage`、`generation-baseline`、`generation-comparison`、`generation-performance`、`bundle`、`compatibility`、`probes`、`validation`を用途別に保存します。

全graph/関数索引の大きなJSONはcompactで保存し、詳細な手動評価はMarkdownに置きます。duplicate例は100件、遅いテストは30件へ制限し、総数やunion集計は全対象から計算します。NPM path等はrepo-relativeへ正規化します。生のcoverage、全Planや巨大browser成果物を無制限にGit登録しません。

監査ツール自身のテストは[tests/auditTooling.test.ts](../../tests/auditTooling.test.ts)、入口は[scripts/audit](../../scripts/audit)です。[未評価事項](../audits/phase-3.5/limitations.md)も併読してください。
