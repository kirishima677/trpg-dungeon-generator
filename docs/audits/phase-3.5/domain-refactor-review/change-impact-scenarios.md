# 仮想変更課題による変更容易性の比較

[分析本体](complexity-review.md)の補助評価。Before=e1622cd、After=315a4f4。コードは変更しない。編集file/Symbolの数は、下記の限定課題に対して選んだ最低限の候補数であり、人間/AIの実行比較ではない。確認sourceの物理LOCはfile全体を合計した読解範囲の上包絡で、必要な全行・Token・時間・認知負荷とは同一視しない。実際に確認すべき型や前提は同じ課題でも経験により変わる。

| Task | 確認file B→A | 確認Source LOC B→A | 確認関数上包絡 B→A | 編集file候補 B→A | 編集Symbol候補 B→A | 必須資料数 B→A | 資料LOC B→A |
|---|---|---|---|---|---|---|---|
| S1 | 3→7 | 1522→1379 | 96→84 | 1→1 | 1→1 | 3→5 | 206→376 |
| S2 | 7→12 | 2488→1967 | 153→114 | 1→2 | 2→3 | 3→5 | 206→376 |
| S3 | 4→7 | 1201→1027 | 65→62 | 1→1 | 1→1 | 3→5 | 206→376 |
| S4 | 5→8 | 1287→1025 | 77→71 | 1→1 | 1→1 | 3→5 | 206→376 |
| S5 | 1→3 | 619→146 | 46→8 | 1→1 | 1→1 | 3→5 | 206→376 |

S2は全製品のContentKind追加を完了する総数ではなく、最低限のDomain/材料/由来の調査と編集候補。新しい網羅的Recordへ明示追加する必要が生じ、編集候補が増える点を隠さない。UI/Schema/Import/出版等の全影響と版判断は追加調査であり、総変更数は未評価。

資料数のBefore3→After5はChange Guide、Algorithms、ADR-0006に加え、ordered-validationとADR-0020を確認するため。After資料の基準もimmutable PR HEADを用い、作業途中に未trackedだった資料を0LOCと数えない。

## S1: 既存設定を使う床面積の必要条件をPreflightへ追加

**Beforeの必須確認source**: `src/model/generation/preflight.ts`, `src/model/generation/profile.ts`, `src/model/generation/snapshot.ts`。

**Beforeの編集候補**: `src/model/generation/preflight.ts`。対象Symbol: `preflightGeneration`。

**Afterの必須確認source**: `src/model/generation/preflight.ts`, `src/model/generation/preflight/constraints.ts`, `src/model/generation/preflight/rooms.ts`, `src/model/generation/preflight/types.ts`, `src/model/generation/preflight/diagnostics.ts`, `src/model/generation/profile.ts`, `src/model/generation/snapshot.ts`。

**Afterの編集候補**: `src/model/generation/preflight/constraints.ts`。対象Symbol: `checkRoomArea`。

必須の型/契約: `GenerationInputSnapshot`, `EffectiveGenerationSettings`, `PreflightRooms`, `GenerationDiagnostic`。

関連Test（現在の最低限。Before当時はCharacterization未追加）: `tests/generationPreflight.test.ts`, `tests/generationRecipe.test.ts`, `tests/domainRefactorCharacterization.test.ts`。将来の意味変更では既存期待値の無条件更新は認めない。

維持する不変条件: 必要条件のみ、候補/診断順、凍結、Recipe、全Golden。新仕様の診断差は別承認が必要。

追加確認候補: Graph/Composition側で同じ条件が既に保証されているか、UIでの診断表示。独立Validatorへpredicateを共有しない。

## S2: ContentKind追加時の材料候補・設定・由来の漏れを確認

**Beforeの必須確認source**: `src/model/content.ts`, `src/model/entity.ts`, `src/model/roomThemeResolver.ts`, `src/model/generation/profile.ts`, `src/model/generation/preflight.ts`, `src/model/generation/encounters/types.ts`, `src/model/generation/encounters/validation.ts`。

**Beforeの編集候補**: `src/model/content.ts`。対象Symbol: `CONTENT_KINDS`, `CONTENT_LABELS`。

**Afterの必須確認source**: `src/model/content.ts`, `src/model/entity.ts`, `src/model/roomThemeResolver.ts`, `src/model/generation/profile.ts`, `src/model/generation/preflight.ts`, `src/model/generation/preflight/materials.ts`, `src/model/generation/preflight/types.ts`, `src/model/generation/encounters/types.ts`, `src/model/generation/encounters/validation.ts`, `src/model/generation/encounters/validation/entities.ts`, `src/model/generation/encounters/validation/origins.ts`, `src/model/generation/encounters/validation/decisions.ts`。

**Afterの編集候補**: `src/model/content.ts`, `src/model/generation/preflight/materials.ts`。対象Symbol: `CONTENT_KINDS`, `CONTENT_LABELS`, `resolveRoomMaterials`。

必須の型/契約: `ContentKind`, `ContentDefinition`, `PlannedEntityOrigin`, `GenerationRoomMaterials`, `EffectiveGenerationSettings`。

関連Test（現在の最低限。Before当時はCharacterization未追加）: `tests/contentLibrary.test.ts`, `tests/generationPreflight.test.ts`, `tests/encounterGenerationValidation.test.ts`, `tests/domainRefactorCharacterization.test.ts`。将来の意味変更では既存期待値の無条件更新は認めない。

維持する不変条件: 有限kind網羅、候補の順序、必須/任意、旧JSON、公開情報、Schema/versionの明示判断。

追加確認候補: 実際の全実装変更数は未評価。Profile/ResolverはCONTENT_KINDSを列挙するため編集必須とは数えず確認対象。Content/Theme/Encounter UI、Import/Export/出版の全kind参照を追加調査。表は最低限の編集候補で、Afterでは有限Record追加が必要。

## S3: 必須Room Content由来の整合性検査を変更

**Beforeの必須確認source**: `src/model/generation/encounters/validation.ts`, `src/model/generation/encounters/model.ts`, `src/model/generation/encounters/types.ts`, `src/model/entity.ts`。

**Beforeの編集候補**: `src/model/generation/encounters/validation.ts`。対象Symbol: `validateEncounterEntitiesUsingModel`。

**Afterの必須確認source**: `src/model/generation/encounters/validation.ts`, `src/model/generation/encounters/validation/entities.ts`, `src/model/generation/encounters/validation/origins.ts`, `src/model/generation/encounters/validation/state.ts`, `src/model/generation/encounters/model.ts`, `src/model/generation/encounters/types.ts`, `src/model/entity.ts`。

**Afterの編集候補**: `src/model/generation/encounters/validation/origins.ts`。対象Symbol: `checkRequiredOrigin`。

必須の型/契約: `PlannedEntityOrigin`, `GenerationRoomContext`, `RequiredContentEntry`, `EntityChecks`。

関連Test（現在の最低限。Before当時はCharacterization未追加）: `tests/encounterGenerationValidation.test.ts`, `tests/encounterGenerationOracle.test.ts`, `tests/domainRefactorCharacterization.test.ts`。将来の意味変更では既存期待値の無条件更新は認めない。

維持する不変条件: requiredとoptionalの独立、最初のError、originKeys一意性、Work/tick、quantity/公開条件。

追加確認候補: checkRoomDecisionsの必須存在確認とGeneratorが作るOrigin。判定実装は共有せず契約とテストで対応させる。

## S4: EntityのcontentDefinitionIdとkindの参照整合性検査を変更

**Beforeの必須確認source**: `src/model/generation/encounters/validation.ts`, `src/model/generation/encounters/model.ts`, `src/model/generation/encounters/types.ts`, `src/model/entity.ts`, `src/model/content.ts`。

**Beforeの編集候補**: `src/model/generation/encounters/validation.ts`。対象Symbol: `validateEncounterEntitiesUsingModel`。

**Afterの必須確認source**: `src/model/generation/encounters/validation.ts`, `src/model/generation/encounters/validation/entities.ts`, `src/model/generation/encounters/validation/envelope.ts`, `src/model/generation/encounters/validation/state.ts`, `src/model/generation/encounters/model.ts`, `src/model/generation/encounters/types.ts`, `src/model/entity.ts`, `src/model/content.ts`。

**Afterの編集候補**: `src/model/generation/encounters/validation/entities.ts`。対象Symbol: `checkEntities`。

必須の型/契約: `EncounterModel`, `PlanIndexes`, `PlannedEntity`, `ContentDefinition`。

関連Test（現在の最低限。Before当時はCharacterization未追加）: `tests/encounterGenerationValidation.test.ts`, `tests/encounterGenerationOracle.test.ts`, `tests/domainRefactorCharacterization.test.ts`。将来の意味変更では既存期待値の無条件更新は認めない。

維持する不変条件: 未知PlanのRuntime拒否、catalogに存在するID、kind整合性、bytes/Work、最初のError。

追加確認候補: ModelのentityCompatible集合を作る規則、Schema/Assembly/公開Projection。TS型だけで未知JSONの妥当性を仮定しない。

## S5: 既存Preflight診断のcategory決定規則を変更

**Beforeの必須確認source**: `src/model/generation/preflight.ts`。

**Beforeの編集候補**: `src/model/generation/preflight.ts`。対象Symbol: `preflightGeneration/report`。

**Afterの必須確認source**: `src/model/generation/preflight.ts`, `src/model/generation/preflight/diagnostics.ts`, `src/model/generation/preflight/types.ts`。

**Afterの編集候補**: `src/model/generation/preflight/diagnostics.ts`。対象Symbol: `createPreflightReporter/report`。

必須の型/契約: `GenerationDiagnostic`, `Feasibility`。

関連Test（現在の最低限。Before当時はCharacterization未追加）: `tests/generationPreflight.test.ts`, `tests/domainRefactorCharacterization.test.ts`。将来の意味変更では既存期待値の無条件更新は認めない。

維持する不変条件: code/severity/state/context/構築順/最終sort、全Golden。診断意味の変更は純refactorではない。

追加確認候補: Generator UIとReport表示のcategory使用。旧実装にもreport局所関数があり、その関数自体の複雑度改善とは評価しない。

## 局所性・認知負荷の移動

S1はBeforeの548行のpreflightGeneration内で床面積部分を探し、材料や候補のlocal変数も把握する必要がある。AfterはcheckRoomAreaが入口になり、facadeの順序・PreflightRoomsのcapacity等へ戻れる。編集Symbol1→1でも無関係な処理を同じ関数内で扱う範囲が縮む。file移動とReturnTypeの追跡は増える。

S3/S4はBeforeの490行Validatorで、catch/Work/Map状態とOriginを同時に追う。AfterはcheckRequiredOrigin/checkEntitiesを入口にし、入力・書込先を狭く読める。前段Envelope/EncounterChecksの成立、後段のcoverage/decisionsの消費は確認が必要で、単独helperを安全な独立サービスとは扱わない。単一順序の通読から、契約を辿る読解へ負荷が移る。

S5は旧実装にもreportという独立local関数が存在し、そこだけのCC/Cognitiveは6/4で不変。file分離で場所は見つけやすくなるが、その検査自体の複雑性が減ったという根拠にはならない。S2も全体への広い知識を必要とし、分割だけで局所課題にはならない。

呼出依存の補助値は分析JSONの部分graphでPreflight最大6→7、Validator4→5 node。外部Resolver・動的callは含めないので完全な調査深さではない。選んだsource file内の関数/型一覧とlineageを辿れる一方、全依存closure40/121fileを常に読む必要があると仮定しない。

人間には入口と順序、変更理由、型・Testを明示できる。AIもAGENTS→Catalog/Change Guide→facade→内部module→ADR/テストという経路を取れる。局所Contextで一次調査が可能なことと、意味変更を局所Contextだけで承認できることは違う。人間対象の比較実験、同一課題のAI A/B実行、実Token・時間は未測定。LOC差や資料増加を効率の実証値へ換算しない。

機械データは[scenario JSON](../../../../reports/quality/domain-refactor/complexity-review/change-impact-scenarios.json)。必要なsource/型/Test、追加確認候補、count定義を保持している。
