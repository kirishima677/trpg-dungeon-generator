# 依存関係・循環・結合度

対象: 基準commit `211d221`（2026-11-30）。監査で追加した資料・ツールは基準規模へ混入させません。詳細の機械可読値は[reports/audit](../../../reports/audit)を参照してください。

ASTで相対Import、type-only、named/barrel Export、dynamic import、Workerのnew URL、tsImport adapterを区別しました。Path AliasはtsconfigとCompiler APIで解決します。HTML/CSS/Markdownのasset/docリンクはcode runtime辺とは別です。外部package辺も保持し、未解決は隠しません。

## レイヤー別matrix

単位は**解決できたruntime import/export記述の辺数**です。同じModuleへの複数構文は複数辺、type-onlyとasset/docは含めません。下表のカテゴリは監査用分類で、ファイル移動や理想の設計を表していません。

| From / To | Domain | Application | Persistence | Worker | UI/State | Geometry/Support | Publication | Library/UI Support | Test/Tool/Docs |
|---|---|---|---|---|---|---|---|---|---|
| Domain | 585 | 0 | 0 | 0 | 0 | 27 | 0 | 1 | 0 |
| Application | 38 | 23 | 0 | 0 | 0 | 4 | 0 | 0 | 0 |
| Persistence | 12 | 0 | 16 | 0 | 0 | 4 | 0 | 12 | 0 |
| Worker | 4 | 4 | 0 | 5 | 0 | 0 | 0 | 0 | 0 |
| UI/State | 100 | 3 | 36 | 1 | 191 | 61 | 33 | 58 | 0 |
| Geometry/Support | 4 | 0 | 0 | 0 | 0 | 33 | 0 | 1 | 0 |
| Publication | 11 | 0 | 0 | 0 | 2 | 19 | 56 | 1 | 0 |
| Library/UI Support | 23 | 0 | 0 | 0 | 0 | 4 | 0 | 8 | 0 |
| Test/Tool/Docs | 521 | 18 | 87 | 5 | 71 | 105 | 141 | 33 | 223 |

Domain→Geometry/Supportは純粋なセル・占有・Piece検証等です。Domain→React/Repository/DB/Storeのruntime禁止依存は既存架構テストでも検査しています。Application→Workerではなく、WorkerがApplicationを呼ぶ実経路に注意してください。UIから具体Repositoryへの依存は現状として残ります。

## SCC

| graph | 循環群 |
|---|---|
| runtimeStatic | 0 |
| runtimeIncludingDynamic | 0 |
| typeOnly | 2 |
| combined | 3 |

### runtimeStatic

検出した循環群なし。

### runtimeIncludingDynamic

検出した循環群なし。

### typeOnly

- `src/model/dungeonTheme.ts` → `src/model/encounter/resolver.ts` → `src/model/encounter/state.ts` → `src/model/encounter/template.ts` → `src/model/faction.ts` → `src/model/factionState.ts` → `src/model/roomTheme.ts` → `src/model/themeSelection.ts` → `src/model/types.ts`
- `src/publishing/scenario/encounterGuide.ts` → `src/publishing/scenario/entityGuide.ts` → `src/publishing/scenario/scenarioGuide.ts`

### combined

- `src/model/content.ts` → `src/model/dungeonTheme.ts` → `src/model/encounter/resolver.ts` → `src/model/encounter/state.ts` → `src/model/encounter/template.ts` → `src/model/entity.ts` → `src/model/faction.ts` → `src/model/factionResolver.ts` → `src/model/factionState.ts` → `src/model/quantity.ts` → `src/model/roomInformation.ts` → `src/model/roomTheme.ts` → `src/model/themeSelection.ts` → `src/model/types.ts`
- `src/application/generation/generationService.ts` → `src/application/generation/transferredCandidate.ts`
- `src/publishing/scenario/encounterGuide.ts` → `src/publishing/scenario/entityGuide.ts` → `src/publishing/scenario/scenarioGuide.ts`

型だけのSCCは初期化順のruntime問題ではありません。combined graphの循環も、少なくとも一辺が型のみならruntime cycleと同一視しません。computed dynamic importや実行時reflectionの完全な追跡はできません。

## 結合度

Fan-in/Fan-outは解決された参照元/参照先ファイルのunique数、InstabilityはFan-out/(Fan-in+Fan-out)です。基礎型とcanonical処理の高Fan-inは再利用の結果でもあり、単独で欠陥とはしません。

| Path | Fan-in | Fan-out | Instability | export構文 |
|---|---|---|---|---|
| src/model/types.ts | 97 | 5 | 0.049 | 15 |
| src/model/generation/canonical.ts | 96 | 0 | 0 | 4 |
| src/model/generation/context.ts | 89 | 6 | 0.063 | 6 |
| src/model/content.ts | 62 | 1 | 0.016 | 13 |
| src/model/generation/profile.ts | 51 | 5 | 0.089 | 22 |
| src/model/generation/recipe.ts | 48 | 7 | 0.127 | 10 |
| src/utils/exportImport.ts | 48 | 6 | 0.111 | 6 |
| src/db/db.ts | 47 | 7 | 0.13 | 3 |
| src/model/dungeonTheme.ts | 40 | 1 | 0.024 | 16 |
| src/model/random/index.ts | 40 | 7 | 0.149 | 42 |
| src/model/entity.ts | 39 | 1 | 0.025 | 18 |
| src/model/generation/workBudget.ts | 39 | 0 | 0 | 4 |
| tests/fixtures/compositionFixture.ts | 39 | 8 | 0.17 | 7 |
| src/model/pieceLibrary.ts | 36 | 1 | 0.027 | 1 |
| src/model/themeSelection.ts | 34 | 3 | 0.081 | 34 |

export未使用候補は274件。到達不能候補は`src/editor/connectors/connectorLogic.ts`です。named import単位の候補で、public API、namespace/barrel、documented APIを確認せず削除しません。Dynamic/Worker/CLI/testはentryへ含めました。

未解決辺、asset候補、全4,426辺のgraphは[dependencies.json](../../../reports/audit/dependencies.json)。`index.html`の`/vite.svg`はbaseline treeで実ファイルへ解決できません。UIへの影響はfaviconに限定される静的な残存候補で、今回は変更していません。

外部依存: declared production 10、development 12。lock entryは155、npm auditの取得時点は`packages-execution.json`に記録し、取得できたregistry情報では既知脆弱性0件でした。これは将来や全入力の安全性保証ではありません。outdatedは15件のversion候補を返し、更新はしていません。ライセンスはlockのメタデータをinventory化したもので、法的義務の判定ではありません。

詳細: [packages](../../../reports/audit/packages.json)、[npm audit](../../../reports/audit/npm-audit.json)、[outdated](../../../reports/audit/npm-outdated.json)、[取得結果](../../../reports/audit/packages-execution.json)。`@types`はCompilerが暗黙利用するため、通常importがないことだけで不要とは判断しません。
