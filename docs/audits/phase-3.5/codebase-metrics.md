# コード規模・分布・履歴

対象: 基準commit `211d221`（2026-11-30）。監査で追加した資料・ツールは基準規模へ混入させません。詳細の機械可読値は[reports/audit](../../../reports/audit)を参照してください。

測定対象は`git ls-tree`と`git cat-file --batch`で取得した全tracked blobです。working tree、untracked、node_modules、dist、coverage、test-results、cacheは含めません。Git管理下のlock、sample、生成済み測定資料は全体へ含め、実装と分けます。symlinkはリンク先を追わずblobを数えます。バイナリにはLOCを付与しません。

Physical LOCはLFで区切った物理行。最後のLFを余分な空行へ加えません。SLOCはコード言語の非空・非comment-only行です。混在行はコードへ数え、Markdown/JSONの内容行を手書き実装SLOCへ混ぜません。TypeScript scannerとCSS/HTMLコメント除去による分類は、JSX、template、regex、CSS文字列で近似になる場合があります。意味的な命令文数ではありません。

## 分類別

| 分類 | ファイル | Physical LOC | SLOC | bytes |
|---|---|---|---|---|
| Benchmark | 11 | 3286 | 3279 | 114606 |
| Configuration | 7 | 135 | 51 | 3098 |
| Dependency Metadata | 2 | 2579 | 対象外 | 83037 |
| Development Tool | 8 | 1177 | 1163 | 39146 |
| Documentation | 41 | 7547 | 対象外 | 641903 |
| Generated Artifact | 28 | 54322 | 対象外 | 4172536 |
| Production Source | 348 | 37342 | 36356 | 1666361 |
| Sample Data | 3 | 8263 | 対象外 | 258168 |
| Static Asset | 54 | 488 | 対象外 | 3703970 |
| Test Fixture | 31 | 1620 | 1451 | 72284 |
| Test Source | 97 | 19547 | 19294 | 1037923 |

分類は一ファイル一分類です。優先順位はdependency metadata、Static Asset、Generated Artifact、Sample Data、Fixture、Test、Production、Benchmark、Tool、Documentation、Configurationです。screenshots/SVGはStatic Asset、測定JSONや生成MarkdownはGenerated Artifactです。source bundle等の外部依存コピーはtracked treeに検出していません。

## 言語別

| 言語 | ファイル | Physical LOC | 空行 | comment-only | SLOC |
|---|---|---|---|---|---|
| CSS | 11 | 949 | 58 | 0 | 891 |
| HTML | 2 | 24 | 0 | 0 | 24 |
| JSON | 30 | 64632 | 4 | 4 | 対象外 |
| JavaScript | 1 | 6 | 0 | 0 | 6 |
| Markdown | 48 | 8199 | 2084 | 0 | 対象外 |
| Mermaid | 1 | 23 | 0 | 0 | 対象外 |
| SVG | 13 | 488 | 0 | 0 | 対象外 |
| TSX | 75 | 7236 | 244 | 39 | 6953 |
| Text | 3 | 58 | 10 | 0 | 対象外 |
| TypeScript | 403 | 54650 | 615 | 315 | 53720 |
| c | 1 | 22 | 0 | 0 | 対象外 |
| jpg | 37 | 0 | 0 | 0 | 対象外 |
| png | 4 | 0 | 0 | 0 | 対象外 |
| py | 1 | 19 | 2 | 0 | 対象外 |

## 分布

| 対象 | 平均 | 中央値 | p90 | p95 | p99 | 最大 |
|---|---|---|---|---|---|---|
| Benchmark | 298.73 | 321 | 563 | 568 | 568 | 568 |
| Configuration | 19.29 | 23 | 33 | 33 | 33 | 33 |
| Dependency Metadata | 1289.5 | 1289.5 | 2539 | 2539 | 2539 | 2539 |
| Development Tool | 147.12 | 142.5 | 233 | 233 | 233 | 233 |
| Documentation | 184.07 | 150 | 378 | 452 | 683 | 683 |
| Generated Artifact | 1940.07 | 166.5 | 5086 | 15395 | 24547 | 24547 |
| Production Source | 107.3 | 64 | 256 | 336 | 589 | 769 |
| Sample Data | 2754.33 | 2042 | 4272 | 4272 | 4272 | 4272 |
| Static Asset | 37.54 | 1 | 122 | 122 | 122 | 122 |
| Test Fixture | 52.26 | 23 | 114 | 230 | 240 | 240 |
| Test Source | 201.52 | 157 | 452 | 582 | 765 | 765 |

分位点はnearest-rank、中央値は中央二値の平均です。バイナリは分布から除外します。完全なディレクトリ別集計とファイルbytes/LOCは[metrics.json](../../../reports/audit/metrics.json)です。

## 分類別の大きなファイル

### Production Source

| Path | Physical LOC | SLOC |
|---|---|---|
| src/model/generation/profile.ts | 769 | 767 |
| src/model/generation/encounters/search.ts | 671 | 670 |
| src/model/generation/preflight.ts | 619 | 616 |
| src/model/generation/encounters/validation.ts | 589 | 588 |
| src/components/generation/workspace/GenerationWorkspace.tsx | 541 | 541 |
| src/components/generation/ProfileFields.tsx | 522 | 521 |
| src/components/generation/GenerationProfileEditor.tsx | 519 | 518 |
| src/model/generation/scenario/validation.ts | 502 | 502 |

### Test Source

| Path | Physical LOC | SLOC |
|---|---|---|
| tests/corridorGeneration.test.ts | 765 | 758 |
| tests/roomComposition.test.ts | 673 | 672 |
| tests/dungeonGraph.test.ts | 643 | 639 |
| tests/scenarioValidation.test.ts | 617 | 616 |
| tests/factionGeneration.test.ts | 582 | 582 |
| tests/encounterGeneration.test.ts | 577 | 577 |
| tests/generationUi.test.ts | 532 | 532 |
| tests/encounterGenerationValidation.test.ts | 519 | 518 |

### Test Fixture

| Path | Physical LOC | SLOC |
|---|---|---|
| tests/fixtures/compositionFixture.ts | 240 | 239 |
| tests/fixtures/scenarioFixture.ts | 230 | 230 |
| tests/fixtures/fixedRoutingFixture.ts | 206 | 206 |
| tests/fixtures/factionGenerationFixture.ts | 114 | 114 |
| tests/fixtures/encounterGenerationFixture.ts | 102 | 102 |
| tests/fixtures/integratedGenerationFixture.ts | 94 | 94 |
| tests/fixtures/random-seed-vectors.json | 88 | 対象外 |
| tests/fixtures/largePreviewCandidate.ts | 62 | 61 |

### Documentation

| Path | Physical LOC | SLOC |
|---|---|---|
| README.md | 683 | 対象外 |
| docs/generation/encounter-entity-generation.md | 555 | 対象外 |
| docs/generation/faction-territory-generation.md | 452 | 対象外 |
| docs/generation/corridor-generation.md | 415 | 対象外 |
| docs/generation/room-placement.md | 378 | 対象外 |
| docs/generation/room-composition.md | 332 | 対象外 |
| docs/generation/integrated-generation.md | 310 | 対象外 |
| docs/generation/profiles-and-recipes.md | 299 | 対象外 |

### Generated Artifact

| Path | Physical LOC | SLOC |
|---|---|---|
| docs/generation/encounter-entity-performance-baseline.json | 24547 | 対象外 |
| docs/generation/faction-territory-performance-baseline.json | 15395 | 対象外 |
| docs/generation/scenario-performance-baseline.json | 5086 | 対象外 |
| docs/generation/integrated-performance-baseline.json | 2007 | 対象外 |
| docs/generation/corridor-performance-baseline.json | 1883 | 対象外 |
| docs/generation/composition-performance-baseline.json | 1332 | 対象外 |
| docs/generation/placement-performance-baseline.json | 1280 | 対象外 |
| docs/generation/graph-performance-baseline.json | 690 | 対象外 |


最大製品ファイルはProfileの型・上限・Normalizer・Presetをまとめたものです。LOCのみで分割すべきとは判断しません。単一行へ圧縮された旧コードは短いLOCでも分岐が多いため、複雑度・責務・変更リスクを合わせて見ます。

## 工程別増加

first-parentの各commitを第一親との差分で数え、merged branch側のcommitをもう一度加算しません。rename検出を無効化し、追加/削除/純増を記録します。PR差分行数は現在のProduction SLOCではありません。

| 工程 | merge / commit | 追加 | 削除 | 純増 | 変更files | 新規files |
|---|---|---|---|---|---|---|
| other/unclassified | 63bbe9c | 23 | 0 | 23 | 2 | 2 |
| 1 | e259901 | 3827 | 2 | 3825 | 38 | 37 |
| other/unclassified | feaff7f | 40 | 0 | 40 | 1 | 0 |
| other/unclassified | c75c483 | 46 | 7 | 39 | 3 | 2 |
| 1/markdown | 925e159 | 897 | 14 | 883 | 18 | 7 |
| 2/connector | 8284771 | 1366 | 57 | 1309 | 23 | 7 |
| 2/orthogonal | 5e05783 | 455 | 21 | 434 | 9 | 5 |
| 2/dynamic-corridor | a205ed8 | 1641 | 93 | 1548 | 34 | 20 |
| 2/junctions | 1214f21 | 639 | 38 | 601 | 13 | 6 |
| 2/grid | 6a01f64 | 92 | 9 | 83 | 9 | 2 |
| 2/piece-editor | cbd1f88 | 1039 | 23 | 1016 | 23 | 13 |
| 2/room-info | cd401f2 | 788 | 86 | 702 | 35 | 9 |
| 2/map-export | b21b667 | 885 | 34 | 851 | 20 | 14 |
| 2/html-guide | d974f6b | 1254 | 193 | 1061 | 22 | 12 |
| 2/print | ea17428 | 799 | 27 | 772 | 16 | 10 |
| 2/piece-sheets | 9ee8c22 | 914 | 15 | 899 | 14 | 9 |
| 2/zip | abc7816 | 987 | 17 | 970 | 17 | 10 |
| 2/refactor-high | c0c3fe0 | 878 | 375 | 503 | 23 | 15 |
| 2/refactor-medium | 822cc4f | 187 | 7 | 180 | 7 | 4 |
| 2/refactor-low | d1441e8 | 165 | 7 | 158 | 7 | 4 |
| 2/content | 99a20c7 | 1155 | 2 | 1153 | 23 | 17 |
| 2/entities | c8dca2b | 1095 | 44 | 1051 | 36 | 15 |
| 2/dungeon-theme | 95a3d23 | 1441 | 165 | 1276 | 48 | 27 |
| 2/room-theme | 2d9bf03 | 1527 | 149 | 1378 | 58 | 25 |
| 2/faction | 19265fb | 1254 | 94 | 1160 | 69 | 24 |
| 2/encounter | be8ffc7 | 1126 | 84 | 1042 | 68 | 28 |
| 2.5 | 0b0316c | 2119 | 443 | 1676 | 49 | 25 |
| 3-01 | 5f14a8f | 974 | 3 | 971 | 24 | 21 |
| 3-02 | 58e6e7d | 6534 | 12 | 6522 | 41 | 29 |
| 3-03 | af7b9c8 | 5490 | 11 | 5479 | 26 | 20 |
| 3-04 | 8aaeffa | 4274 | 2 | 4272 | 24 | 22 |
| 3-05 | 920545d | 5948 | 6 | 5942 | 27 | 24 |
| 3-06 | b2a073b | 7200 | 26 | 7174 | 27 | 24 |
| 3-07 | ce52e56 | 19793 | 2 | 19791 | 22 | 19 |
| 3-08 | 9615196 | 29987 | 13 | 29974 | 23 | 19 |
| 3-09 | 079b600 | 11317 | 6 | 11311 | 34 | 29 |
| 3-10 | 0ee71c3 | 15180 | 35 | 15145 | 65 | 41 |
| 3-11 | 211d221 | 5104 | 12 | 5092 | 45 | 33 |

履歴の純増合計は136,306行で、現行tracked textのPhysical LOCと一致しました。工程はmerge branch名の根拠で対応付け、初期の説明追加等は未分類に残します。障害物回避は後続PR差分へ含まれている可能性があり、独立mergeが見えない工程へ架空の増加量を付けません。カテゴリ別追加/削除は[history.json](../../../reports/audit/history.json)です。
