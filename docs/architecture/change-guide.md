# コード読解順序・拡張と変更影響

対象: 現行実装。調査基準: `211d221`（2026-11-30）。改善は[監査計画](../audits/phase-3.5/refactoring-roadmap.md)へ分離しています。

## 読み始める順序

1. [全体像](system-overview.md)→`App` / `WindowLoader`で実画面を理解する。
2. [Domain](domain-model.md)→`types.ts` / `dungeonFactory.ts` / `dungeonValidation.ts`で保存できる単位と条件を読む。
3. `themeSelection.ts`→`roomThemeResolver.ts`→`encounter/resolver.ts`でDefinition候補の抽出を読む。
4. [Geometry](geometry-architecture.md)→`getWorldCells` / `getWorldConnectors` / `createConnectionSceneResolver`で論理と物理を分ける。
5. `dungeonStore.ts`→`Editor` / `GridCanvas`で編集と履歴を追う。
6. [Random](generation/algorithms.md)→`contracts` / `seed` / `sampling` / `weightedSampling`で決定性を読む。
7. [Generator](generation/README.md)をCompositionから順に読み、各validationとOracleを対にする。
8. `integrated/pipeline.ts` / `checkpoints.ts` / `retry.ts`で再試行と予算を読む。
9. [Assembly・保存](application-persistence.md)→`idMapping` / `compareDocumentWithPlan` / `applyGeneratedDungeon`で意味変換を追う。
10. [React・Worker](react-state-worker.md)→Store、client、handler、Windowを読む。
11. [公開境界](publication-security.md)→ProjectionからRenderer、HTML/ZIP生成へ追う。
12. [テスト](test-architecture.md)→既存FixtureとGoldenを使って変更前の結果を固定する。

## 典型的な変更の入口と影響

| 変更 | 型・入口・Factory/Validator | Repo/UIへの影響 | 必須検証・version注意 |
|---|---|---|---|
| Piece属性・形状 | `types.ts#Piece`, `pieceDefinition.ts`, `createPlacedRoom`, `getWorldCells` | pieceRepository、Piece Editor、配置Snapshot、出版 | Piece JSON/Document旧版、回転、非矩形、Snapshot独立。永続属性ならschema検討 |
| Room座標・回転 | `getWorldCells`, `getWorldConnectors`, placement model/validation | Store移動/回転、Scene cache、Preview | 実占有・clearance・固定経路失効・Undo。乱数列挙順へ波及する変更はGolden確認 |
| Content Kind | `CONTENT_KINDS`, `ContentDefinition`, Entity Normalizer | Content/Theme/Encounter管理、optional設定、公開ガイド | kind別Fixture・必須/任意・Import互換。JSON識別子とProfile/Recipe版検討 |
| RoomTheme制約 | `roomTheme.ts`, Resolver、preflight、composition/placement validation | RoomTheme Editor、Library JSON/Repository | 必須内容、候補不足、小規模oracle、旧定義補完。Generatorの意味変更をrefactorと呼ばない |
| Generation Profile | `profile.ts`, `request.ts`, `snapshot.ts`, `recipe.ts`, `profileForm.ts` | Profile Editor/Workspace、Profile Repository | Basic/Advanced同期、Snapshot fingerprint、未対応版。新属性の暗黙defaultを避ける |
| Preflight必要条件 | `preflight.ts` facade、preflight内部の材料/部屋/制約/候補/診断 | Context構築、全Stage入力、Profile UI診断 | 診断/候補順・型export・50 Characterization・105 Golden。[構造](generation/ordered-validation.md) |
| Encounter Validator | validation facade、検証専用のenvelope/encounters/entities/origins/decisions/coverage | 不正Plan検出、Work/Budget、中断、公開Validator | 検査式/最初のError/全tickを維持。Generatorへ判定を共有しない |
| 新Generator | Stage types/registry、Plan型、独立Validator、retry/checkpoint | Assembly/Worker/進捗/Report/UI | version、attempt/stream path、Work、全Stage意味比較。汎用Base Class追加を先行しない |
| 候補選択・score | 各generator/search/candidates、Random sampling | 同じSeedでもPlan/Reportが変わり得る | Golden差分を仕様変更として説明。候補順、同点、乱数消費を保護 |
| Faction | Definition/Instance、resolver、control/relations、faction Plan | Faction Repo/UI、Entity所属、公開Overlay | 関係unknownとneutral、係争、secret物理距離、Snapshot、公開情報 |
| Entity / Encounter | Entity Origin、Role Binding、template/state/validation | Content/Encounter UI、Document、Guide | Groupとquantity、必須容量、所属/支配別、Origin、旧schema・公開sentinel |
| Scenario Template | `scenario/templates.ts`, narrative/conditions/projection | GM/Player PreviewとMarkdown | 目的・到達性・依存・GM裁定、公開Briefing、決定的Markdown |
| Inspector・UI項目 | Preview model、Component、Store selector | Main Store全体購読を増やさない。Playerモデルも検討 | read-only、選択解除、狭い画面、公開DOM、render計測。見た目だけならschema不要 |
| Export形式 | publishing output generator/Projection/profile | Publishing UI、ZIP options/manifest | GM/Player全出力、ファイル名、制限、旧JSON復元。JSONと公開成果物を分ける |
| Document保存・競合 | `dungeonPersistence.ts`, `dungeonRepository.ts`, `editingSession.ts` | MenuBar、Markdown、StoreのloadedRevision/epoch、Metadata通知 | 同時接続、部分保存、削除/ABA、保存中編集、旧writer隔離、Migration。[保存契約](document-persistence.md) |
| IndexedDB Schema | `db/db.ts`, Repository、Normalizer/Import | library/Document管理全画面 | migration・原子性・CAS・既存Snapshot。DB版とDocument版を混同しない。[Schema Evolution Policy](../development/quality/schema-evolution-policy.md) |
| Worker Message | protocol、client、handler、transfer validator | UI state/progress/cancel、production Worker bundle | 通信版、clone、stale job、bad shape、StrictMode、terminate。実Worker E2E必須 |

## リファクタリングの境界

変更前に[audit:baselineとGolden手順](../development/codebase-audit-tools.md)を使います。単体テスト成功だけでなく、Plan/Report/Work/Markdownのfingerprintを比較します。更新するためだけにGoldenを再作成しません。

通常Document保存へのCAS追加、Workerの受入容量契約の変更、候補選択規則の変更は、構造整理だけのPRとは分けます。GeneratorとValidator、GMとPlayer、PlanとDocument、Worker実行とApplyは、似た処理があっても独立性を維持します。

関連: [Architecture索引](README.md) / [制約](../audits/phase-3.5/limitations.md)。

## Phase 3.5-05の局所変更の入口

- Main Editorの旧入力補完は`repository/mainEditorSnapshot.ts#normalizeMainEditorSnapshot`。CAS/通知は`dungeonRepository`に残す。補完をtransaction外へ動かさず、Markdown検証・保存済み本文保持・first-errorを確認する。
- 組立後のReport会計は`application/generation/assemblyReport.ts#buildAssemblyReport`。Generator/Assemblyを再実行せず、既存Budgetを消費しない。Serviceの失敗診断上限・能力登録とは分けて確認する。
- 読取のmetadata/phase viewはreadonly。Writer bundleをreadonly化して実際のMutationを壊さず、型fixtureと既存Work traceを確認する。
- 構造/所有権/順序を変える場合は[分析Skill](../../.agents/skills/complexity-change-analysis/SKILL.md)と[状態所有権](application-persistence.md#状態所有権と順序)へ進む。正式なgate/閾値やBaselineを数値目的で変えない。

生成進捗の表示変更はGenerationJobControls内のGenerationProgressを入口にします。通知の意味と順序に変更がある場合はWorkspace Controller・Worker client・protocolも確認します。閉じた窓の扱いはeditorWindows、保存と再読込は独立したDocument保存契約を参照してください。[React・State・Worker](react-state-worker.md)
