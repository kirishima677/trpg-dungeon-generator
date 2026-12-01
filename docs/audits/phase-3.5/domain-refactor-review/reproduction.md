# 計測と再現手順

対象ref、Tool版、設定fingerprint、関数IDと差分は[comparison JSON](../../../../reports/quality/domain-refactor/complexity-review/complexity-comparison.json)に保存する。集計は分析用であり、新しい品質基準・Baseline・再利用CLIを追加していない。

## 実際に実行した確認

```sh
git status --short
git fetch origin master codex/domain-generator-refactoring
git rev-parse HEAD origin/master
git merge-base HEAD origin/master
QUALITY_OUT=node_modules/.cache/quality/complexity-review/current npm run analyze:complexity
```

GitHub connectorでPR #42がopen/merged=false、base=e1622cd、head=315a4f4であることを取得した。315a4f4のpull_request CI run46541150116はsuccess。元のpush CI run46537441938も成功記録がある。今回の分析追記とは区別する。

既存のBefore/After `analyze:all`、`audit:codebase`、Coverage、105 Goldenを再利用した。Beforeの2旧fileは`git show e1622cd:<path>`の文字列をESLint `lintText(source, { filePath })`へ渡し、同じ`tools/quality/configs/complexity.mjs`を使った。CC/CognitiveのRule/line/column/messageが旧Raw出力89件と一致した。製品fileを一時的に書き戻す方式は使っていない。これらのRuleは構文の指標で、古いコードに現在の型情報を混ぜて安全性を再判定したものではない。

## Cacheがない場合

評価対象refを読む専用のclean checkoutをそれぞれ用意する。既存の未コミット作業をreset/破棄しない。Codexから新worktreeを必要とする場合はアプリのworktree作成手段を使う。各checkoutで同じNode/npmを使用し、lockfileに従って依存を復元した上で、既存コマンドを実行する。

```sh
npm ci
QUALITY_OUT=node_modules/.cache/quality/review-metrics npm run analyze:complexity
npm run audit:codebase -- --ref HEAD --out node_modules/.cache/quality/review-codebase
QUALITY_OUT=node_modules/.cache/quality/review-coverage npm run analyze:coverage
```

BeforeのCLI/設定はe1622cdにも存在する。`analyze:all`は不要なoptional解析まで実行するため、再現に必要な上記個別解析を優先できる。Baseline更新・Golden captureは不要。生成再確認が必要な場合は既存基準に対するcheckだけを使う。

```sh
npm run audit:generation -- --ref HEAD --check reports/audit/generation-baseline.json --out node_modules/.cache/quality/review-golden
```

使用したnpm版の歴史記録は旧レポートにない。今回の同一環境の2旧file再測定と、同一blobの現在の全体測定の一致で補った。再現時にTool版や設定が違えば同じ数値であると仮定せず、その差を先に記録する。

## 集計の再実行例

既存ToolのJSONにある`metrics.cyclomatic`と`metrics.cognitiveAboveZero`を使う。以下はProductionだけの統計・分布の最小再計算で、新しいRuleを定義するものではない。

```js
import fs from 'node:fs';
const file = process.argv[2];
const report = JSON.parse(fs.readFileSync(file, 'utf8'));
const cc = report.metrics.cyclomatic
  .filter(row => row.path.startsWith('src/'))
  .map(row => row.value).sort((a, b) => a - b);
const n = cc.length;
const sum = cc.reduce((a, b) => a + b, 0);
const percentile = p => cc[Math.ceil(n * p) - 1];
console.log({
  n, sum, adjustedSum: sum - n, mean: sum / n,
  median: (cc[Math.floor((n - 1) / 2)] + cc[Math.floor(n / 2)]) / 2,
  p75: percentile(.75), p90: percentile(.90),
  p95: percentile(.95), p99: percentile(.99),
  max: cc.at(-1), above15: cc.filter(v => v > 15).length,
  above15Percent: 100 * cc.filter(v => v > 15).length / n,
  atMost9: cc.filter(v => v <= 9).length, rank95: Math.ceil(.95 * n),
});
```

この断片を任意の一時`.mjs`へ保存して`node <temporary-script> <tools/complexity.json>`で実行できる。Cognitiveは正値配列に同じ集計を適用し、Adjustedは計算せず、全関数平均/割合/分位点をnullとして分離する。

## Function Lineageと分岐の手順

1. `git ls-tree -r <ref> src`のblob IDが同じfileを分離する。各CC findingのpath/line/**column**で関数を同定し、同じfile内の全値を照合する。Tool metricsの簡易symbol/lineだけでは同一行のcallbackが衝突する。
2. 変更した2familyのBefore/After blobをTS 6.0.3でparseし、finding位置を含む最小のbody付きfunction nodeへ対応させる。Cognitiveの報告位置はCCと違うため、同じ行/columnを要求せず、それぞれを同じAST functionへ解決する。
3. 公開function identityを先に対応させる。残りはparameter/bodyの構造hashが両側で一意なら移動候補。構造hashはSyntaxKindとleafのtextを使い、型・コメント・書式・括弧・nonnull/as assertionを除く。closure環境の同一性は別途レビューする。
4. 一意でないhashや分割されたbodyを無理に対応させない。CSVのSplitOrReplaced/Extractedを、Git diffと旧親functionのline範囲から意味的に確認する。57対のCC差と未対応13→32の差を別集計し、全体へ再加算する。
5. ESTree parserで選択2familyのESLint CC対象nodeを数える。元/先の関数ごとの基礎値を除いたTool合計と一致することを確認。optional member/callやdefault引数も落とさない。Validatorのif3→case3、Preflightのfor-of+1が差分。
6. own-controlネストはif/loop/switch/catch/三項の構造深さで、nested関数のbodyを別に数える。SonarJSの正式スコアと混同しない。

Comparison JSONのlineageにはsource位置、body hash、引数/戻り値/構造、before/afterがある。CSVには長いcallback symbolも省略せず保持する。名前変更/抽出/移動の意味は構文一致だけでは自動確定できない。

## 結合度・Call・Coverage・変更課題

結合度は`audit:codebase`のedges/couplingを再利用する。fan-in/outは相手file数、import/exportはAST statement数、Runtime/Typeは解決edge数。推移到達数はsrc内の解決edgeをDFSし自身を除外、Runtime版ではruntime-static/dynamic/worker edgeだけを使う。Testからのfan-inを含むが、推移到達はsrcだけという定義を揃える。自前graph内の負の検証fixtureの循環を製品Runtime SCCへ混ぜない。

Call graphは同familyの名前付き関数・確認したreporter closure・inline同期array callbackの部分graph。method/外部Resolver/動的callを辿らず、最長単純経路のnode数を深さとする。全runtimeの深さではない。共有Map/Set/runの読書き、隠れたphase順、独立Validatorの判定非共有はGit diff/利用箇所の意味レビューで補う。

Coverageは既存Istanbul coverage-finalからfile単位で集計し、branch arm hit0の位置を残す。高CCの変更外fileにはsampleと全未到達arm数を保存し、巨大coverage dumpはGitへ加えない。率100%やfunction hitを、全不正入力・MC/DC・独立性の証明にしない。今回の50ケースは期待値データのid/outcomeを読み、入力名だけで目的段階への到達を判断していない。

仮想変更のsource/資料file数とLOCは、scenario JSONに列挙したimmutable fileを合計する。function数はそのfile内でToolが報告した全関数/callbackの上包絡。編集file/Symbolは意味的な候補推定。S2のProfile/Resolverはkindを列挙するため編集必須とは数えず確認対象へ残した。人間/AIの作業時間・Token・認知負荷はこの計測からは得られない。

## 完了時の検証

文書と機械集計の整合、CSV行数とJSON統計、参照path/Symbol、source tree保護を確認する。`quality:fast`、`quality:gate`、`docs:check`、`git diff --check`の実行結果は分析本体の最終節へ記録する。既存結果を今回再実行した検証とは扱わない。
