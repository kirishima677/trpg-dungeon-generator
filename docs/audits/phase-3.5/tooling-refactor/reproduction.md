# Phase 3.5-07の再現手順

BeforeとAfterは[比較記録](../../../../reports/quality/tooling-refactor/comparison.json)を参照。Node 26.13.1、npm 11.20.0、同じlock、Chromiumと同じツール構成で、適切なcheckoutを用意する。

```sh
npm ci
npx playwright install chromium
QUALITY_OUT=node_modules/.cache/quality/tooling-refactor/before-fast npm run quality:fast
QUALITY_OUT=node_modules/.cache/quality/tooling-refactor/before-gate npm run quality:gate
QUALITY_OUT=node_modules/.cache/quality/tooling-refactor/before-analysis npm run analyze:all
QUALITY_OUT=node_modules/.cache/quality/tooling-refactor/before-repeat npm run analyze:complexity
# Afterで同じコマンドをafter-*へ
QUALITY_OUT=node_modules/.cache/quality/tooling-refactor/compare npm run quality:compare -- --before node_modules/.cache/quality/tooling-refactor/before-analysis/quality-report.json --after node_modules/.cache/quality/tooling-refactor/after-analysis/quality-report.json
npm run quality:test
npm run quality:verify-tools
npm run docs:check
npx tsx --tsconfig tsconfig.app.json --test tests/encounterRejectionPaths.test.ts
```

ローカルは既存の PLAYWRIGHT_BROWSERS_PATH を使用した。外部解析のインストールと版は[導入手順](../../../development/quality/tool-installation.md)。時間・絶対path・日時は決定的比較から除外し、スコアや分母の差は残す。

## 隔離対照

git archiveでmaster b0d3217のsrc、tests、package.json、tsconfig.app.jsonを一時directoryへ展開する。依存へのsymlinkを置き、追加のF1テストをコピー。以下の各invalid呼出を一箇所だけvoid 0へ置換して --test-name-pattern で指定のケースを実行し、毎回元へ戻す。期待するAssertionErrorと診断差または誤受入を確認する。

| file | 置換する診断 | テスト名部分 |
|---|---|---|
| decisions.ts | Encounter抽選記録・希望数・実現数が不正です。 | encounter-record |
| decisions.ts | Encounter発生確率・有効設定・希望数に矛盾があります。 | encounter-chance |
| decisions.ts | Optional抽選記録が不正です。 | optional-record |
| decisions.ts | Optionalの発生確率・設定・希望数に矛盾があります。 | optional-chance |
| coverage.ts | Encounter Entryが欠落しています。 | missing- |
| coverage.ts | 任意Entryのスキップ理由が不正です。 | invalid-skip- |

品質設備はscripts/qualityとFixtureを一時directoryへコピー。Baselineのfindings必須、計測Statusの成功制約、Golden commitの一致、必須結果の存在を一つずつ外し、該当するNodeテストを実行する。ケース名と結果は[対照記録](../../../../reports/quality/tooling-refactor/controls.json)を参照。CI集約のshell判定はsuccess/failure/cancelled/skippedをローカルで再現。Report存在は欠損・空・実在を分けて試した。

## 再適格性確認

[解析Golden](../../../../tools/quality/fixtures/complexity-history/domain-review.json)の正常値は[公開済み04-A資料](../domain-refactor-review/complexity-review.md)から固定し、同Refの個別スコアをHistogram入力にする。固定母集団のペアは04-Aのlineage証拠を再利用する。入力条件、Middlewareやツールの版、測定定義を改訂する場合は、正負例・失敗・境界・同一Ref再現を確認して新旧を併記する。歴史的Goldenを新しい定義の結果で無条件に更新しない。
