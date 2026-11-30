# Generationの全体フローとReplay

対象: 現行生成基盤。調査基準: `211d221`（2026-11-30）。As-Isと既知の制約を記述します。

Profile DraftはUI入力で、Generation Requestは素材ID・Seed・許可されたOverrideです。`prepareGeneration`が一貫したLibrary読み取りと正規化を行い、Input Snapshot、Recipe、Contextへ進みます。preflightは必要条件であり、探索の成功判定ではありません。

```mermaid
flowchart TD
  Request["Generation Request / temporary Profile"] --> Reader["Consistent library reader"]
  Reader --> Recipe["Frozen Recipe / fingerprint"]
  Recipe --> Context["Context / preflight / catalogs / random factory"]
  Context --> Composition["Composition"] --> Graph["Graph"] --> Placement["Placement"]
  Placement --> Routing["Corridor"] --> Faction["Faction"] --> Content["Encounter and Entity"]
  Content --> Scenario["Scenario"] --> Validation["Integrated validation"]
  Validation --> Assembly["Document assembly and validation"] --> Candidate["Candidate"]
  Candidate --> Apply["Explicit Apply"]
```

```mermaid
sequenceDiagram
  participant UI as Generation UI
  participant Store as Workspace Store
  participant Reader as Input Reader
  participant Worker as Web Worker
  participant Engine as Integrated Generator
  participant Stage as Stage Registry
  participant Assembler as Document Assembler
  UI->>Store: prepare draft revision
  Store->>Reader: read one transaction
  Reader-->>Store: fixed input snapshot
  Store->>Store: Recipe and preflight
  UI->>Store: generate
  Store->>Worker: versioned start / jobId / Recipe
  Worker->>Worker: rebuild Context
  Worker->>Engine: generateDungeon
  loop seven stages / bounded retries
    Engine->>Stage: validated upstream plans and budget view
    Stage-->>Engine: plan or diagnostic result
  end
  Engine-->>Worker: validated Integrated Plan and Report
  Worker->>Assembler: plan to new Document and mapping
  Assembler-->>Worker: semantic validation and Scenario documents
  Worker-->>Store: result
  Store->>Store: validate transferred candidate
  Store-->>UI: readonly preview
```

```mermaid
sequenceDiagram
  participant User as User
  participant UI as Workspace
  participant Context as Context Builder
  participant Worker as Worker
  User->>UI: import Recipe JSON
  UI->>Context: validate snapshot, versions, fingerprint
  Context-->>UI: ready or inspect-only diagnostics
  Note over UI,Worker: No generation or save is started by import
  User->>UI: explicit start
  UI->>Worker: imported Recipe, no library reread
```

コード経路: `GenerationWorkspace`→`createGenerationWorkspace`→`prepareGeneration` / `runGenerationWorker`→`createGenerationWorkerHandler`→`generateDungeonCandidate`→`generateDungeon`→`executePipeline`→`executeGenerationStage`。外部時計はApplicationの計測用で、Domainの探索順やWorkへ実時間を混入させません。

成功候補は読み取り専用で、編集は保存後に通常Editorで行います。上位入力が変わったら再prepareし、既存候補のRecipeを勝手に更新しません。

コード: [prepareGeneration](../../../src/application/generation/prepareGeneration.ts)、[stage registry](../../../src/model/generation/integrated/stages.ts)、[Worker](../../../src/generation/worker/handler.ts)、[Application](../../../src/application/generation/generationService.ts)。

関連: [Architecture索引](../README.md) / [固定Seed基準](../../../reports/audit/generation-baseline.json)。計算量の一般論は実測の成功保証ではありません。
