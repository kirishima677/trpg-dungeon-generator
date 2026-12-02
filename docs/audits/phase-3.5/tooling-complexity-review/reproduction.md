# 計測と検証の再現

初期 `211d2218f24e4244bb0134c2b7437443150abf3f`、再計測 `c76d149c2e229f00dd60e1b721ebc8b74acb16e9`。最終評価PR #46は `cd22468f5b0976e66c6f49e2ed95e128113d2ca7` にマージされた。製品・測定対象・lock・品質設定の差分を照合した。 `c76d149` で測った値と、マージ後の評価ブランチの検証結果は区別する。

実行環境は2026-12-02 JST、macOS 26.6.2 arm64、Apple M4 Max、Node 26.13.1、npm 11.20.0。ESLint 10.16.0、SonarJS 4.2.3、TypeScript 6.0.3、typescript-eslint 8.74.0、dependency-cruiser 18.9.0。lockと設定のdigest、scope、完全なrefは[集計JSON](../../../../reports/quality/tooling-complexity-review/measurements.json)。標準Toolと設定は [品質設備導入](../../../development/quality/tool-installation.md)を参照。

## 実行結果

| Command / 対象 | 結果 | 時間・限界 |
|---|---|---|
| `quality:fast` / 製品Ref | 成功、部分ゲート。Node 1,339、設備Unit 28、必須fixture 12 | 44.95秒。未評価Markdownlintの既存102をResolvedに含むことを記録 |
| `quality:gate` / 製品Ref | 完全gate成功、Node 1,339・互換性129・Chromium E2E 7・本番build。Golden 105一致、固定100 Seed 84/16。製品型・禁止依存・runtime SCC・新規必須違反0 | 98.48秒。既存負債は全体型53、ESLint 2,383、Markdownlint 102 |
| `quality:verify-tools` / 製品Ref | 任意を含む全19 Fixture成功。必須12はgateでも実行 | 17.86秒。既知の正負例を対象 |
| `analyze:complexity` 2回 / 製品Ref | 全CC 9,156、Cognitive正値2,312、座標、symbol、summary一致。08の同版canonical値にも一致 | 11.39 / 11.16秒。任意解析でありGate合否とは別 |
| `docs:check`、`quality:gate -- --group docs`、`git diff --check` | 監査資料込みで実行。HEADのCIでもdocsを評価 | 書き換えた文書への回帰 |
| 07の設備とValidatorの隔離変異 / 再利用 | 設備4、Validator 6で既知の変異を検出。Micro/Historicalと異常processは設備Unitで再実行 | 全障害モードや将来のToolへの一般化は未実施 |
| 全任意解析 / 08結果再利用 | 今回の独立調査では依存と複雑度を個別に実行 | 全任意解析の新規実行なし。08は単発95.4秒。CodeQL、npm advisory等の網羅や最新診断を再判定していない |

今回の単発wall時間を08の測定と速度比較しない。full gateの主な内訳はBrowser 27.60秒、Golden 20.41秒、Node 17.98秒、ESLint 8.45秒、設備Unit 3.92秒、必須fixture 3.11秒、文書検査の `documents` 1.45秒。parse、正規化、比較、Artifact処理を個別に計時していない。コードの最大スコアが処理時間の最大に対応するわけではない。`quality:fast` とGateの繰り返しに同じテストが含まれ、08/08-Aで別の目的として実行した。レビューの工数・時間短縮は未測定。

[07のFixture・変異・対照](../tooling-refactor/reproduction.md)・[08の製品回帰と制約](../final-assessment/reproduction.md)・[初期Golden](../../../../reports/audit/generation-baseline.json)。

## コマンド

現行依存を `npm ci` で入れたうえで、製品Refで実行する。Playwright Chromiumは環境に合う実行ファイルが必要。

```sh
phase08a_out=node_modules/.cache/quality/tooling-complexity-review
npx playwright install chromium
QUALITY_OUT="$phase08a_out/fast" npm run quality:fast
QUALITY_OUT="$phase08a_out/gate" npm run quality:gate
QUALITY_OUT="$phase08a_out/fixtures" npm run quality:verify-tools
QUALITY_OUT="$phase08a_out/complexity" npm run analyze:complexity
QUALITY_OUT="$phase08a_out/repeat" npm run analyze:complexity
```

必須ゲートは `quality-report.json` の `gate.passed` と `complete` を確認する。 `gate/generation/generation-comparison.json` の `equal` と比較のfingerprint `9f33e72f5db513db41499e2ee15f64f25fdc3dad337f74a2d9d8449522fcf871` を照合する。2回の複雑度は各 `tools/complexity.json` の `metrics` 全体を比較する。

AUDIT-015は同じ `fast/quality-report.json` を読めば再現できる。 `gate.complete` がfalse、 `gate.evaluatedMandatory` に `markdownlint` が含まれないことと、 `resolved` のうち `tool === 'markdownlint'` が102件であることを比較する。同じRefの完全gateのmarkdownlintは既存102件を報告する。

## 歴史測定・責務集計・依存

[08の構文比較コード](../final-assessment/probe-scripts.md#harmonizedmjs)と同じESLint設定を使う。以下の短い履歴用コードを一時ファイルへ保存する。前回のraw出力を引数に指定した場合、そこに存在する同一Refの座標と値も照合する。保存済みrawがない場合は `-` を渡し、最終Ref結果を通常解析のtooling rowsと照合する。

```sh
node /private/tmp/phase08a-history.mjs "$PWD" - /private/tmp/phase08a-history.json \
  211d221 7403d0c 0894a98 e1622cd c3bf780 055c639 b0d3217 c76d149
```

```js
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const [repo, prior, output, ...refs] = process.argv.slice(2);
const require = createRequire(repo+'/package.json');
const { ESLint } = require('eslint');
const { qualityConfig } = await import(pathToFileURL(repo+'/eslint.config.mjs'));
const { complexityMetricOutput, summarizeComplexity } = await import(pathToFileURL(repo+'/scripts/quality/complexityMetrics.ts'));
const tool = new ESLint({overrideConfigFile:true,overrideConfig:qualityConfig({metrics:true,project:false})});
const git = (...args) => execFileSync('git',args,{cwd:repo,encoding:'utf8',maxBuffer:32*1024*1024});
const inScope = p => /\.(?:tsx?|[cm]?js)$/.test(p) && !/^(src|tests|e2e|tools\/quality\/fixtures)\//.test(p);
const reused = prior === '-' ? {} : JSON.parse(readFileSync(prior,'utf8'));
const keys = ['cyclomatic','cognitiveAboveZero'];
const cache = new Map();
const results = {};
const coordinate = entries => entries.map(x=>[x.path,x.line,x.column,x.value]).sort();
for (const ref of refs) {
  const sha = git('rev-parse',ref).trim();
  const entries = git('ls-tree','-r',sha).trim().split('\n').map(s=>s.split('\t')).filter(([,p])=>p&&inScope(p));
  const rows = {cyclomatic:[],cognitiveAboveZero:[]};
  const files = [];
  for(const [meta,path] of entries) {
    const blob = meta.split(' ')[2], key = path+':'+blob;
    if(!cache.has(key)) {
      const [result] = await tool.lintText(git('cat-file','blob',blob), {filePath:path,warnIgnored:false});
      assert(result && !result.fatalErrorCount, path);
      cache.set(key,complexityMetricOutput(result.messages.map(m=>({...m,path}))));
    }
    const scores = cache.get(key);
    files.push({path,blob});
    for (const k of keys) rows[k].push(...scores[k]);
  }
  if (reused[sha]) {
    for (const k of keys) assert.deepEqual(coordinate(rows[k]),coordinate(reused[sha].rows[k].filter(x=>inScope(x.path))));
  }
  results[sha] = {refs:ref,files,rows,summary:summarizeComplexity(rows).scopes.tooling};
  console.log(sha.slice(0,7), files.length, rows.cyclomatic.length, results[sha].summary.cyclomatic.adjustedTotal,results[sha].summary.cognitivePositive.total);
}
writeFileSync(output,JSON.stringify(results));
```

LOCは `audit:codebase -- --ref <ref> --out <cache_dir>` の `fileMetrics` を同じ入力pathで合計する。Top20は `cyclomatic` と `cognitiveAboveZero` を降順、同点は入力順。既存のTS ASTと `scripts/audit/lexical.ts` で最小包含関数、本体のSLOCを確認する。関数の開始行とAST範囲で照合し、行/列・未報告を保持した。責務別集計は[JSONに記載のpath](../../../../reports/quality/tooling-complexity-review/measurements.json)。集中度は各母集団で上位k件の和を総和で割り、上位10%の件数は切上げ。

依存解析は現行のdependency-cruiserで対象を絞った。 `/private/tmp/phase08a-dep.cjs` に次の設定を保存する。

```js
module.exports = {
  options: {
    tsConfig: { fileName: 'tsconfig.quality.json' },
    tsPreCompilationDeps: true,
    doNotFollow: { path: '^node_modules' },
    exclude: { path: '^tools/quality/fixtures/' },
  },
};
```

```sh
node_modules/.bin/depcruise --config /private/tmp/phase08a-dep.cjs --output-type json \
  scripts tools/quality/configs eslint.config.mjs vite.config.ts playwright.config.ts \
  > /private/tmp/phase08a-deps.json
```

両端がTooling入力集合の辺を保持。同一from/toはpairとして1件、 `type-only` またはpreCompilationOnlyを実行時集計から除外する。fan-in/outと推移到達は各pathの集合、SCCは同じ内部グラフで計算した。6外部未解決とCLI/ENV/File contractは別に明記した。外部packageの名前解決完備を示す測定ではない。

## 最終差分とCI

```sh
npm run docs:check
git diff --check cd22468 HEAD
git diff --exit-code cd22468 HEAD -- src scripts tests e2e tools .github package.json \
  package-lock.json 'tsconfig*.json' eslint.config.mjs reports/audit/generation-baseline.json   reports/quality/baseline
```

CIが参照する最新HEADを照合。masterの保護設定では `Quality Gate` がrequired。対象branchは通常のpush対象外なので、既存の `workflow_dispatch` またはPRのイベントを利用する。Workflow・製品・設備・Golden・Baselineの全てを差分確認する。手元の完全gateとリモートの必須jobは個別の実行結果として扱う。
