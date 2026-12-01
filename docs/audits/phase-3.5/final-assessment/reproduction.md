# 再現手順

[対象Ref・設定](../../../../reports/quality/final-assessment/refs.json)に全commit、測定に使用したlockと設定のハッシュを保存した。2026-12-02 JSTのmacOS 26.6.2 arm64、Apple M4 Max（64 GiB）、Node 26.13.1、npm 11.20.0、TS 6.0.3、ESLint 10.16.0、SonarJS 4.2.3、Playwright 1.65.1。最終製品Refのcheckoutで `npm ci` を実行する。Semgrep 1.187.0、CodeQL 2.27.6、cloc 2.10、tokei 15.0.0は任意解析用。詳細な環境構築は[ツール導入](../../../development/quality/tool-installation.md)を参照。

## 必須検証と再計測

checkoutの既存編集を確認し、以下は最終製品とツールのRefで実施する。監査PR固有の文書とCIは、そのPRのHEADで追加検証する。 `quality:fast` と `analyze:all` の実行結果には通常gate全体の合否が含まれない。

```sh
initial=211d2218f24e4244bb0134c2b7437443150abf3f
final=c76d149c2e229f00dd60e1b721ebc8b74acb16e9
out=node_modules/.cache/quality/final-assessment
npm ci
npx playwright install chromium firefox webkit

QUALITY_OUT="$out/fast" npm run quality:fast
QUALITY_OUT="$out/gate" npm run quality:gate
QUALITY_OUT="$out/all" npm run analyze:all
QUALITY_OUT="$out/repeat" npm run analyze:complexity
QUALITY_OUT="$out/fixtures" npm run quality:verify-tools
npm run audit:codebase -- --ref "$initial" --out "$out/initial-static"
npm run audit:bundle -- --out "$out/audit-bundle"
npm run docs:check
git diff --check
```

本番生成物のbuild後に `audit:bundle` を実行する。実行順は、Bundleの基準となる `dist` が最終製品Refに対応することを確認する。BrowserとViteの実行環境はloopbackとブラウザプロセスが使えることを確認してから実行する。

- `gate/quality-report.json` は `gate.complete: true` と `gate.passed: true`。 `gate/raw/` にUnit、Browser、互換性、Markdown、TypeScriptの各結果。 `gate/generation/generation-comparison.json` は `equal: true`、差分配列が空で、初期の105 Goldenとfingerprintが一致する。
- `fixtures/tool-verification-full.json` は19件成功。 `quality:gate` 内の設備Unit 28件にMicro/Historical Goldenと実プロセス異常が含まれる。 [07の再現手順](../tooling-refactor/reproduction.md)で隔離変異と集約shellの対照を再現できる。
- `all/tools/complexity.json` と `repeat/tools/complexity.json` の `metrics` を比較。時刻、所要時間、他Toolの集合を除外する。Finalでは座標・symbol・数値・summaryが一致した。 `all/custom` の構造・依存と、 `initial-static` の結果が同一測定方法の入力。
- `quality:compare` の比較元は07の `7f321773fe26e47a6ae34ae9562ed542ec8c8398` の `analyze:all` 。既存キャッシュが無ければそのRefで再取得する。同じ版で再実行できない任意Toolを報告する。今回の比較報告は `comparable: true`。時間や文書候補は再実行時点の変動を含む。

```sh
QUALITY_OUT="$out/compare" npm run quality:compare -- --before \
  node_modules/.cache/quality/tooling-refactor/after-analysis/quality-report.json \
  --after "$out/all/quality-report.json"
npx tsx --tsconfig tsconfig.app.json --test --test-name-pattern='progress-only writes' \
  tests/generationWorkspaceUi.test.ts
```

## 初期・最終の構文比較

[計測コード](probe-scripts.md)の `harmonized.mjs` を一時ファイルへ保存し、最終製品Refのルートで次を実行する。

```sh
node /private/tmp/phase08/harmonized.mjs \
  "$initial" "$final" "$out/harmonized.json"
```

現行のESLint設定を `metrics:true, project:false` で用い、両Refを `git ls-tree` と `git cat-file` で読む。ルールは構文のみ。型付きlint・Coverageまで後方適用していない。パース失敗時は停止する。製品、tests、toolingは標準集計を利用し、Domain/Validator/React/Store/Worker/Fixtureのpath範囲はコードに明記した。dist、生成JSON、Markdown、テスト用の検査設備fixtureは関数の母集団に含めない。

比較結果ではFinalの `path,line,column,value` を通常の `analyze:all` と照合した。byte一致ファイルと変更群を分け、Git由来のblob一致群は個別値まで照合する。補助依存は `src/` 内のruntime-staticとruntime-dynamicの到達。SCCのtype-onlyは別。依存宣言とruntime用lockの解決版を比較し、全lockハッシュは両側で保存した。

## Browserと容量

```sh
# サーバーのポートを共有するため、各E2Eは順番に実行する
npm run test:e2e -- --browser=chromium --reporter=json
npm run test:e2e -- --browser=firefox --reporter=json
npm run test:e2e -- --browser=webkit --reporter=json
```

各7件。Playwrightの版に対応するbrowser buildが必要。配布版実機、資源計測は別手順。04の解析範囲、06の反復99%以上などの統計的推定を本書は定めない。06のGC反復は[固定Cancel Recipeと計測コード](../react-worker/reproduction.md)を再利用し、 `dist` を引数へ渡した。

[追加測定コード](probe-scripts.md)の `candidates.mts` と `sizes.mts` は `$out` へ保存する。生成はリポジトリの既存fixtureと実サービス。 `browser-probe.mjs` は `/private/tmp/phase08` へ保存し、最終buildのdistを読む。

```sh
mkdir -p /private/tmp/phase08
npx tsx --tsconfig tsconfig.app.json "$out/candidates.mts"
npx tsx --tsconfig tsconfig.app.json "$out/sizes.mts"
node /private/tmp/phase08/browser-probe.mjs dist /private/tmp/phase08 \
  /private/tmp/phase08/browser-large.json
```

期待する結果は1/10/40室の生成と復元、100/200室の予算停止、直前候補保持と再試行・保存、19 MBの合成Catalog候補の成功、32 MiB + 1 byteの構造拒否。CDPでWorker Targetの起動近傍に接続し、取得可能なJS heapを別に保存する。時間とheapは観測値として扱う。合成Recipeはキャッシュに留める。[実測結果](runtime.md)

## Gitでの照合とCI

```sh
git diff --exit-code 7f321773fe26e47a6ae34ae9562ed542ec8c8398 "$final" -- \
  src tests e2e scripts tools package-lock.json eslint.config.mjs
git diff --exit-code "$final" HEAD -- src tests e2e scripts tools package.json \
  package-lock.json eslint.config.mjs tsconfig.app.json tsconfig.node.json \
  tsconfig.quality.json reports/audit/generation-baseline.json reports/quality/baseline
git diff --check "$final" HEAD
```

対象PRのHEADをGitHub Actionsのrunと照合し、Quality code/tests/regression/browser/docs/buildおよびQuality Gateの7 jobを確認する。merge-baseのgateや別のSHAをHEADの代わりに使わない。pushで同じ品質Workflowを起動する対象にこの評価branchを追加した。比較定義、既存閾値、必須job、依存、製品Schema、Golden/Baselineへの変更は差分照合の対象。GitHub Actionsのログは保持期限があるため、将来の検証は同じcommitの再実行から始める。
