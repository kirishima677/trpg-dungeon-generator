# データのライフサイクル

対象: 現行TRPG Dungeon Editor。調査基準: `211d221`（2026-11-30）。以下はAs-Isです。改善案は[監査Finding](../audits/phase-3.5/findings.md)へ分離します。

```mermaid
flowchart LR
  Definition["Definition Library"] --> Snapshot["Input Snapshot"]
  Snapshot --> Recipe["Recipe"] --> Context["Context"]
  Context --> Stages["Stage Plans"] --> Integrated["Integrated Plan"]
  Integrated --> Assembly["Document Assembly / ID Mapping"]
  Assembly --> Candidate["Immutable Candidate"]
  Candidate --> Apply["Explicit create-only Apply"] --> DB[("IndexedDB")]
  DB --> Editor["Mutable Editor Document"]
  Editor --> Export["GM Project JSON"]
  Editor --> Projection["Audience projection"] --> Publication["Public artifacts"]
```

| 段階 | 所有者・可変性 | 検証・保存・公開 |
|---|---|---|
| Definition登録 | Repositoryが定義を正規化して保存 | DefinitionごとのValidator、CAS。通常はGM制作データ |
| Library Selection | Theme/ProfileがDefinition IDやタグを指定 | Resolverが適格性・候補不足を診断 |
| Input Snapshot | `createGenerationInputReader`が一貫したtransactionで取得、独立コピー | 件数・サイズ・定義検証。ライブラリ更新から分離 |
| Recipe | Applicationで作成して凍結 | canonical SHA-256と版を検査。GM専用JSONで明示出力可能 |
| Context | Recipeから再構築した一時値 | WeakSetによる構築済み判定、読み取り専用catalog index。永続化しない |
| Stage / Integrated Plan | Generatorの凍結結果 | 独立Validator、上流Identity、attempt、Work。GM用診断資料 |
| Assembly | `assembleDungeonDocument`が新しいIDを割当 | 定義ID/Instance IDを分離。PlanとDocumentの意味比較 |
| Candidate | Applicationが保持する凍結結果 | Worker clone後は意味検証してローカル保存能力を復元。自動保存しない |
| Apply / 保存 | Main側ApplicationとRepository | Document全体をcreate-only transactionで一括保存 |
| Editor | StoreのDocumentコピーと最大50履歴 | 手動操作で編集。変更内容は明示保存。通常編集は読込時Revisionを保持し、全体・本文保存をCASで保護。[保存契約](document-persistence.md)参照 |
| Project Export | `buildExportEnvelope` | 現行Document全体を検証してJSON化。GM専用情報を含む |
| Publication | audienceごとのallowlist model | 秘密通路・非公開情報を抽出段階で除去。rendererへ原本全体を渡さない経路を使用 |

Recipe Replayは保存済みRecipeのSnapshotからContextを作り、Repositoryを読み直しません。同じRecipe・版・処理順でPlan/Report/Markdownを比較できます。UUID、保存時刻、実時間は生成の意味と分離します。

コード: [prepareGeneration](../../src/application/generation/prepareGeneration.ts)、[generationInputReader](../../src/repository/generationInputReader.ts)、[generationService](../../src/application/generation/generationService.ts)、[assembly](../../src/application/generation/assembly/assembler.ts)、[publishSnapshot](../../src/publishing/publishSnapshot.ts)。検証: [generationRecipe](../../tests/generationRecipe.test.ts)、[integratedAssembly](../../tests/integratedAssembly.test.ts)、[generationWorker](../../tests/generationWorker.test.ts)。

関連: [全体索引](README.md) / [変更ガイド](change-guide.md)。制約: 将来のサーバー、Tauri、プラグインは実装済みとして扱いません。
