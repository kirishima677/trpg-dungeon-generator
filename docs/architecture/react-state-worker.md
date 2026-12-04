# React・State・Workerの構成

対象: 現行TRPG Dungeon Editor。調査基準: Phase 3.5-06（2026-12-01）。通常保存はPhase 3.5-03の契約を維持。[Document保存の状態遷移](document-persistence.md)を参照してください。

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
  Generation --> Job["GenerationJobControls / GenerationProgress"]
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

通常Editorは`useShallow`等で必要な値を選びます。生成Workspaceは候補・選択・保存・履歴、Settingsはform・baseline・seed・theme、JobControlsは状態・Recipe・診断を購読します。GenerationProgressだけがWork進捗を購読します。値の出所はControllerの既存Storeです。GeometryのmemoとPlayerの独立モデルは維持します。根拠と費用は[Phase 3.5-06の評価](../audits/phase-3.5/react-worker/results.md)を参照してください。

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

## 実行順序と反映の条件

| 操作 | Identityと正本 | 遅延・取消・失敗時 |
|---|---|---|
| 準備・Recipe import | Controllerのticket。準備は開始時のdraft revisionも確認 | cancel/unmountでticket失効。編集後に古い準備結果をreadyにしない。Importは独立した固定Recipe |
| Worker通信 | ClientのjobId・v1、Controllerのticketとactive handle | 別jobの値をparse前に無視。ready重複・起動前応答を拒否。進捗はWork値の表示、完了率とは別 |
| 完了候補の復元 | Clientのterminal/receivingResultとAbortSignal。MainでRecipeと意味を再検証 | 有効resultを受信してport解放後にも取消可能。検証済み候補だけをControllerへ返す |
| 保存 | 操作開始時の候補をpin、Repositoryのcreate-only commit | applying中に選択と二重保存を制限。失敗時は候補を保持。commit後の取消は保存を取り消さない |
| Editor / Markdown保存 | 各Sessionのepoch・編集世代・期待Revision | 切替前の完了を反映せず、保存中に増えた編集も保持。通知は再取得のヒント。[状態図](document-persistence.md)を参照 |
| 出版Snapshotと出力 | EditorのdungeonId・provider token・publish request、出版側revision | 供給元を変更した古い読込結果を破棄。出力時のrevisionとmounted条件を確認。画面投影はAudience別 |

## リソース台帳

| リソース | 生成・所有者 | 正常・例外時の解放 | 確認と観測限界 |
|---|---|---|---|
| Worker、3 listener、起動timeout | 一回のrunを所有するWorker client | readyでtimeoutを解除。結果受信、起動失敗、通信失敗、中断でdetach/terminate。復元中はAbortSignalを使用 | Nodeのcontrolled Workerと実ブラウザのlive/terminate/listenerカウント。全Browser timer数とWorker heapは未計測 |
| Workspace Storeとpagehide listener | GenerationWorkspaceWindowのeffect。StrictModeでsetup/cleanupごとにControllerを所有 | pagehideはcancel、React cleanupではlistener解除・dispose。Disposeはticketを進め、配布Recipeの取得を中断し、候補/Recipe/Report/履歴の参照を破棄 | StrictMode、遅いprepare/result、候補上限2・履歴20をテスト |
| 配布Recipe・ローカルファイルの非同期読込み | Workspace Storeが既存の事前検証ticketを所有。配布Recipeの取得はAbortSignalを受け取る | parse・Context構築へ合流。中断・disposeはticket無効化と取得の中止。ローカルFile.textの遅延完了も破棄 | 遅延返信・競合する読込み・再試行と既存候補の保持を検証 |
| 生成画面のStore購読・設定のchannel | useStoreの部品と設定effect。SettingsのProfileと素材購読は別 | Reactの購読cleanup。設定はfocus解除とchannel.close。素材hookはversionを失効。プロフィール旧読込の成功側はversion確認 | Profilerは設定のcommitを観測。全購読数や設定の遅延失敗順は未計測 |
| 編集・Markdown・出版のpopup登録 | openerのeditorWindows Map。名前は固定管理窓またはDocument/発行token別 | 次のopenでclosedを除去。liveは同名focus、closeによる再openは保存データを読込。opener終了でもMap寿命終了 | 別名12件の負対照、実Chromiumで10反復と未保存保持。openを再度行わない場合のclosed参照は残る |
| Canvas、Editor keydown、Piece参照 | GridCanvas wheel、EditorのResizeObserver/keyboard/参照登録 | cleanupでwheel・keydown解除、observer disconnect。非同期の参照登録は終了後に届いてもstop | Zoom/Pan/操作と既存参照テスト。ブラウザ全体のlistener/DOM保持量は未測定 |
| Markdown本文・autosave・EasyMDE | Markdown WindowとSession。本文の変更通知、1000 ms debounce、CodeMirror change | 編集世代に合わせtimer解除。EasyMDEのlistener解除とtoTextArea。読み込みにはAbortController | 実IndexedDB競合とMarkdown popup。短いflash timer、印刷時のBlob/afterprint/fallbackの反復は未測定 |
| 出版Snapshot channel・URL・印刷・ZIP | usePublicationSnapshot、usePublicationOutput、usePublicationActions、PackagePanel | channelと5秒待機をcleanup。Blob URLは置換/cleanup。印刷はpagehide/cleanup、ZIPは中断。PieceSheetの素材取得はactive flagで反映を止める | 出版・package・Player sentinel。通常popup開閉を反復。印刷/PNG/PieceSheet調整の資源トレースは未測定 |
| Preview・編集履歴 | 候補/レイヤー・audience別モデルとUI、Editor Store | Candidate/表示対象変更でkeyが変わる。Undo/Redoは上限50。出版cacheはSnapshot/session単位 | 1/10/40/100/200のPreview測定。最大構成のRetained DOM/SVGは未評価 |

生成画面にはWorkerから直接保存する経路を設けません。Player表示は設定・開始・診断・Report・GM出力をmountせず、独立Projectionを使用します。詳細は[公開境界](publication-security.md)を参照してください。

CSSは画面別ファイルとinline styleが混在し、体系的な全画面design tokenやdark modeの統一は確認できません。生成画面には800/1150px等のresponsive ruleがあります。大きな配列は部屋・Entity一覧の50件ページ切替を使いますが、全UIのvirtualizationはしていません。

コード: [App](../../src/App.tsx)、[dungeonStore](../../src/store/dungeonStore.ts)、[generation store](../../src/generation/workspace/store.ts)、[Worker client](../../src/generation/worker/client.ts)、[Worker handler](../../src/generation/worker/handler.ts)。検証: [generationWorkspaceStore](../../tests/generationWorkspaceStore.test.ts)、[generationWorkspaceUi](../../tests/generationWorkspaceUi.test.ts)、[generationWorker](../../tests/generationWorker.test.ts)、[本番E2E](../../e2e/generation.spec.ts)。

関連: [全体索引](README.md) / [変更ガイド](change-guide.md)。制約: 将来のサーバー、Tauri、プラグインは実装済みとして扱いません。
