# 複雑度・重複・型安全性

対象: 基準commit `211d221`（2026-11-30）。監査で追加した資料・ツールは基準規模へ混入させません。詳細の機械可読値は[reports/audit](../../../reports/audit)を参照してください。

Cyclomatic ComplexityはCompiler APIのASTで計測しました。本監査規約は1 + if/loop/case/catch/三項条件/&&/||/??です。nested function本体は外側へ加えず個別計測し、switch defaultとoptional chainingは加えません。ESLint等の別規約と数値を直結させません。

Formal Cognitive Complexityは測定していません。max nesting、return、代入、local function、引数数を補助情報として保持します。独自指標をCognitive Complexityと呼びません。

| 製品関数 | 平均CC | 中央値 | p95 | 最大 |
|---|---|---|---|---|
| 4205 | 2.653 | 1 | 9 | 177 |

小さなcallbackも含むため、平均値は大きなValidatorの理解負荷を代表しません。長さはコメント/入れ子の関数を含む物理範囲で、CCとは異なる分母です。

| Path / Symbol | line | LOC | CC | nest | 引数 | local functions |
|---|---|---|---|---|---|---|
| src/model/generation/encounters/validation.ts / validateEncounterEntitiesUsingModel | 45 | 490 | 177 | 6 | 4 | 14 |
| src/model/generation/preflight.ts / preflightGeneration | 72 | 548 | 88 | 4 | 1 | 31 |
| src/model/generation/scenario/validation.ts / validateScenarioUsingModel | 50 | 396 | 87 | 5 | 4 | 20 |
| src/model/generation/factions/validation.ts / validateFactionsUsingModel | 31 | 196 | 52 | 4 | 4 | 4 |
| src/model/generation/corridors/network.ts / analyzePhysicalNetwork | 124 | 214 | 51 | 4 | 4 | 14 |
| src/editor/connectors/routing/aStarRouter.ts / aStarRoute | 105 | 59 | 45 | 3 | 4 | 2 |
| src/components/publishing/PublishingWorkspace.tsx / PublishingView | 18 | 69 | 43 | 5 | 1 | 21 |
| src/model/encounter/resolver.ts / resolveEncounterFacts | 41 | 60 | 43 | 4 | 5 | 12 |
| src/model/generation/composition/feasibility.ts / evaluateComposition | 25 | 312 | 43 | 4 | 4 | 13 |
| src/model/dungeonValidation.ts / validateDungeonDocument | 16 | 56 | 42 | 4 | 2 | 2 |
| src/components/factions/DungeonFactionPanel.tsx / DungeonFactionPanel | 19 | 68 | 41 | 2 | 1 | 47 |
| src/model/generation/graph/validation.ts / validateGraphUsingModel | 54 | 147 | 40 | 6 | 4 | 7 |
| src/publishing/package/packagePlan.ts / validatePackagePlan | 84 | 19 | 40 | 3 | 1 | 2 |
| src/components/generation/workspace/GenerationWorkspace.tsx / GenerationWorkspace | 64 | 478 | 39 | 2 | 1 | 21 |
| src/editor/pieces/pieceDefinition.ts / pieceErrors | 23 | 44 | 39 | 5 | 1 | 4 |
| src/components/themes/RoomThemePanel.tsx / RoomThemePanel | 25 | 66 | 37 | 3 | 1 | 32 |
| src/model/generation/composition/generator.ts / generateRoomComposition | 35 | 262 | 37 | 4 | 2 | 1 |
| src/model/generation/composition/validation.ts / validatePlanUsingCandidates | 28 | 126 | 36 | 4 | 5 | 2 |
| src/model/generation/corridors/debugExport.ts / renderCorridorDebugSvg | 24 | 156 | 36 | 5 | 4 | 3 |
| src/model/generation/placement/debugExport.ts / renderRoomPlacementSvg | 22 | 139 | 36 | 6 | 3 | 3 |

Encounter/Scenario Validatorは多数の独立条件を持つため高くなります。単純なswitch化やGeneratorと同じ結果作成関数を再利用して、検証能力を弱めるべきではありません。preflightは必要条件と候補抽出を複数分野へまたがって担うため、条件群単位の凝集した整理が候補です。A*は短い物理行にも分岐が密集し、LOCだけでは複雑度を比較できません。

## 完全一致token窓

コメントと空白を除いた50 token窓を使い、識別子とliteralは変えません。同じ文字列の窓を比較し、rolling hashの衝突は実token照合で除きます。重なった窓を足し算せず、ファイルごとの被覆token unionを計算します。ファイル内だけの重複、短い重複、識別子を変えた構造/意味上の重複は測定対象外です。

| 分類 | token数 | 被覆token | 重複率 |
|---|---|---|---|
| Production Source | 205711 | 7714 | 3.75% |
| Test Source | 107847 | 5986 | 5.55% |
| Test Fixture | 7479 | 0 | 0% |

この率はjscpdの標準値でも意味的重複率でもありません。Stage Runtimeのbudget/signal/diagnostic周辺、JSON入出力、UIフォーム、テストsetupには類似があります。既にDefinition Repository、Library Editor、Profile Fields、出版処理は共有されており、再び大きな汎用Frameworkを追加する根拠にはしません。

Generatorと独立Validator、productionとoracle、GMとPlayerは意図的独立性を評価してから扱います。例と完全な窓の規約は[duplicates.json](../../../reports/audit/duplicates.json)です。

## 型とコメント

| Production AST項目 | 件数 |
|---|---|
| any | 0 |
| unknown | 281 |
| assertions | 399 |
| nonNull | 397 |
| readonly | 127 |
| optional | 1753 |
| unions | 479 |
| tsIgnore | 0 |
| tsExpectError | 0 |

型alias/interface、Component/Hook、export構文、generic利用は[symbols.json](../../../reports/audit/symbols.json)へ記録しました。Component/Hookは名前・JSXに基づく推定で、実行時のReact登録数ではありません。explicit anyがないことはunsafe castがないことを意味しません。unknown境界を正規化・Validatorで絞っているか、Non-null Assertionの前提が変更されないかを重点に確認します。

コードコメントのTODO/互換/legacy等は9件、Markdown未完了taskは8件を抽出しました。コメント件数を品質scoreへ変換しません。READMEの古い概略は実装と乖離しており、AUDIT-009に記録しています。
