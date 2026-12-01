# Phase 3.5-05の再現と測定条件

2026-12-01。基準はmaster `c3bf78078dca129234d25b0af7388d58b335d734`、製品・設備のAfterは`98cf737b7433fd7db30992efff2d173c4829c156`。後続の文書/報告commitはSource/測定設備を変更しない。Node v26.13.1、npm 11.20.0、TS 6.0.3、ESLint 10.16.0、SonarJS 4.2.3、typescript-eslint 8.74.0、darwin arm64。Node 26の型除去で計測helperを実行する。新しいruntime/開発依存はない。

## 手順

別途適切なcheckoutで対象Refを取得し、既存lockに従い依存を用意する。変更前後を同時負荷で実行しない。

```sh
QUALITY_OUT=node_modules/.cache/quality/application-refactor/before-fast npm run quality:fast
QUALITY_OUT=node_modules/.cache/quality/application-refactor/before-gate npm run quality:gate
QUALITY_OUT=node_modules/.cache/quality/application-refactor/before-analysis npm run analyze:all
npm run audit:codebase -- --ref c3bf780 --out node_modules/.cache/quality/application-refactor/before-codebase
# After checkoutで同じコマンドをafter-*へ出力する
npm run audit:codebase -- --ref 98cf737 --out node_modules/.cache/quality/application-refactor/after-codebase
QUALITY_OUT=node_modules/.cache/quality/application-refactor/after-compare npm run quality:compare -- --before node_modules/.cache/quality/application-refactor/before-analysis/quality-report.json --after node_modules/.cache/quality/application-refactor/after-analysis/quality-report.json
npm run docs:check
```

Browserの実行環境が必要。今回のローカルは`PLAYWRIGHT_BROWSERS_PATH=/private/tmp/trpg-generation-browsers`を指定した。CIはChromiumを導入する。解析外部Toolの導入/対応版は[導入手順](../../../development/quality/tool-installation.md)を参照する。未導入/実行Errorを0件成功へ置換しない。

## 出力と比較の定義

設定fingerprintは前後`2c0a42fb54e18a8babfa1f4a20cac1a696b061406af2a26d1306923414e7a3c1`。既存quality/Golden Baseline、閾値、対象除外、lockを変更していない。quality:compareの条件判定はcomparable。旧Beforeのsummary未搭載を既知の未測定列として表示し、別のcomplexity-comparison.jsonが既存の生のCC/Cognitive列から同じ集計を計算する。旧comparison.jsonの形式を変更しない。

CCはESLint classic、CognitiveはSonarJSのown-function正値。過去のAST補助CCと混ぜない。分位点nearest rank、median偶数時は中央2値平均。Adjustedはsum(CC−1)であり、総経路数/本質的複雑性ではない。Application/Repository/GeneratorはProductionに含まれる重複view。coverageのfunction母数はIstanbul ASTによる別定義で、CC母数と一致を要求しない。

履歴ESLintにはcolumnがなく、現在のcollectorはcolumnを加える。Git/TypeScript scannerで補完処理body tokenの一致、readonly3fileの同一JS出力を確認した。Report分割はGit hunkと6つの変更前の公的入口ケースで追跡する。一般的なclosure同値や自動semantic lineageは実装していない。推移import到達数はcall depthではない。限定した実行経路の追加helper呼出を1段として別途評価する。

小さい集約と手動評価は[機械可読資料](../../../../reports/quality/application-refactor/README.md)に保存する。巨大Raw/Coverage HTML/CodeQL DBはignored cache、CIは14日artifactへ保存する。検証用PyYAMLだけを一時directoryへ導入してSkillのfrontmatter検証を行い、製品/lockへ追加していない。
