# React・State・Workerの構成

対象: 現行TRPG Dungeon Editor。調査基準: `211d221`（2026-11-30）。生成Workspaceは同基準、通常保存はPhase 3.5-03で更新。[Document保存の状態遷移](document-persistence.md)を参照してください。

主要な画面構成は次のとおりです。Routerライブラリではなくquery parameterで切り替えます。完全な小HelperまでのTreeではありません。

```mermaid
flowchart TD
  App["App / WindowLoader"] --> Editor["Editor"]
  App --> Library["Library Editor windows"]
  App --> Publishing["PublishingWindow"]
  App --> Markdown["MarkdownEditorWindow"]
  App --> Generation["GenerationWorkspaceWindow"]
  Editor --> Canvas["GridCanvas / PlacedRoomSvg / Connections"]
  Editor --> Properties["Properties / Theme / Faction / Entity panels"]
  Generation --> Settings["GenerationSettings / ProfileField / ProfileRules"]
  Generation --> Preview["GenerationPreviewPanel"]
  Preview --> Map["GenerationMap"]
  Preview --> Details["GenerationInspector / ScenarioMarkdown"]
  Generation --> Report["GenerationReportPanel / explicit save"]
```

状態の所有者を分けます。

| 所有者 | 状態・更新・保存 |
|---|---|
| `useDungeonStore` | Document、選択、編集モード、表示、接続操作、undoStack/redoStack。Domain commandでDocumentを変更し履歴へ積む。最大50履歴。表示だけの変更は保存データとは別 |
| `createGenerationWorkspace` / vanilla Zustand | Profile Form、revision、Seed、Theme、Recipe、job、進捗、候補2件、軽量履歴20件、Apply状態。Editor Storeを更新しない |
| React local state / hooks | 管理画面Draft、検索、タブ、map viewBox、表示レイヤー、選択部屋。`useLibraryEditor`が定義管理の共有手順を担当 |
| Editing Session | draft参照、読込Revision、編集epoch、dirty、saving/failed/conflict/deleted。保存完了は追加編集を置換しない |
| Repository | 保存済みDocument/Definitions。Document CASとAtomic transactionを保証。Storeとは常に同一ではない |

通常Editorは`useShallow`等で必要な値を選びます。生成WorkspaceとSettingsはStore全体を購読します。Geometryは候補とレイヤーをキーにmemo化される一方、進捗で親UIが更新される構造は残っています。実害のFPS低下は未測定で、[AUDIT-003/004](../audits/phase-3.5/findings.md)に静的根拠と計測課題を分けて記録しました。

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> preparing: prepare or import
  preparing --> ready: valid frozen Recipe
  preparing --> failed: input error
  preparing --> idle: stale draft revision
  ready --> starting: start Worker
  starting --> running: ready and start sent
  running --> succeeded: result restored and validated
  running --> failed: domain or transport failure
  starting --> cancelling: cancel
  running --> cancelling: cancel
  cancelling --> cancelled: terminate
  succeeded --> applying: explicit save
  applying --> applied: commit
  applying --> succeeded: save failure, retain candidate
  failed --> starting: explicit candidate replay
  cancelled --> starting: explicit candidate replay
```

これは画面の主状態です。候補はfailed/cancelledでも残るため、「stateがfailedなら候補なし」という型上の仮定はできません。Draft revisionとprepare ticketが遅延結果を無効化し、保存中は候補切替を抑止します。閉じる際はactive jobを中断し、大きな参照を解放します。

Workerは`new Worker(new URL('./generation.worker.ts', import.meta.url), {type:'module'})`で起動します。通信版`dungeon-generation-worker-v1`、独立UUIDのjobId、ready/start/progress/result/errorを使います。入力は固定Recipeだけです。WorkerはContext構築→生成→Document変換を行い、Mainが受信値とRecipe一致を検査して候補を復元し、明示Applyだけで保存します。

```mermaid
sequenceDiagram
  participant UI as Workspace
  participant Client as Worker Client
  participant Worker as Generation Worker
  participant App as Generation Service
  UI->>Client: run fixed Recipe
  Client->>Worker: create module Worker
  Worker-->>Client: ready
  Client->>Worker: start(jobId, Recipe)
  Worker->>App: generateDungeonCandidate
  App-->>Worker: progress / candidate or report
  Worker-->>Client: typed result
  Client->>Worker: terminate and remove listeners
  Client->>Client: semantic candidate restoration
  Client-->>UI: immutable candidate
```

cancelメッセージを送るだけでは、同期探索中のWorkerは処理できません。Mainから`terminate()`し、遅延jobのmessageを無視します。結果復元中はAbortSignalも検査します。起動timeout、ロード・実行エラー、clone/通信/結果エラーを区別し、Mainで生成を代行しません。StrictModeのeffect setup/cleanupで自動jobを作らず、実行は明示操作から一回だけ開始します。

CSSは画面別ファイルとinline styleが混在し、体系的な全画面design tokenやdark modeの統一は確認できません。生成画面には800/1150px等のresponsive ruleがあります。大きな配列は部屋・Entity一覧の50件ページ切替を使いますが、全UIのvirtualizationはしていません。

コード: [App](../../src/App.tsx)、[dungeonStore](../../src/store/dungeonStore.ts)、[generation store](../../src/generation/workspace/store.ts)、[Worker client](../../src/generation/worker/client.ts)、[Worker handler](../../src/generation/worker/handler.ts)。検証: [generationWorkspaceStore](../../tests/generationWorkspaceStore.test.ts)、[generationWorkspaceUi](../../tests/generationWorkspaceUi.test.ts)、[generationWorker](../../tests/generationWorker.test.ts)、[本番E2E](../../e2e/generation.spec.ts)。

関連: [全体索引](README.md) / [変更ガイド](change-guide.md)。制約: 将来のサーバー、Tauri、プラグインは実装済みとして扱いません。
