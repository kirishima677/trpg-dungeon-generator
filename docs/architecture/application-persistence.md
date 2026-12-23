# Application・Repository・Markdown保存

対象: 現行TRPG Dungeon Editor。調査基準: `211d221`（2026-11-30）。基本モデルは同基準。通常保存はPhase 3.5-03、内部責務と所有権はPhase 3.5-05（2026-12-01）で更新。競合契約は[Document保存](document-persistence.md)を参照します。

`application/generation/generationService.ts`はprepare/generate/applyを分離します。DomainはPlanを返し、Assemblyが編集可能なDocumentを作ります。UIはRepositoryの具体実装も利用します。全Use CaseがRepository interfaceだけへ依存する構造ではありません。

`assembly/idMapping.ts#buildGeneratedIdMapping`は安定したキー順で新しいInstance IDを割り当て、定義IDとの衝突と全体の重複を拒否します。`document.ts#assembleDocumentDraft`がRoom、固定Connection、勢力、Role Binding、Entity Origin、Scenario Markdownを変換します。`validation.ts#compareDocumentWithPlan`は逆参照、Snapshot、状態、実セル、通路maskまで照合します。

```mermaid
sequenceDiagram
  participant UI as Generation UI
  participant App as applyGeneratedDungeon
  participant Repo as dungeonRepository
  participant DB as IndexedDB
  UI->>App: verified candidate
  App->>App: local capability / Document validation
  App->>Repo: createGenerated(document)
  Repo->>DB: rw transaction / lookup ID
  alt absent
    Repo->>DB: add complete row
    DB-->>App: created
  else same document
    Repo-->>App: already-applied
  else different document
    Repo-->>App: conflict
  end
  App-->>UI: saved or error, keep candidate
```

失敗を含むPromiseを永久キャッシュせず、保存失敗後の再試行を許します。同じ候補・Repositoryでの並行ApplyはWeakMapでまとめます。transactionのcommit後に遅れた中断が到着しても、保存を未実行とは報告しません。生成候補はUndoの部分操作へ混ぜません。

`src/db/db.ts#DungeonDB`はDB v8です。以下はIndexedDBのindexであり、SQLの外部キーではありません。

| Table | Primary / index | 保存単位・参照・削除 |
|---|---|---|
| dungeonDocuments | id / name, updatedAt | Document一行。論理APIはdungeons。全体・部分更新・削除をCASで保護 |
| dungeonRevisions | id | Domain外のOpaque Token。Document更新と同じtransactionで変更 |
| pieceLibrary | id / name, shape | Piece定義。削除時の参照確認は`pieceRepository`とPiece参照管理で実施 |
| settings | key | UI設定等のunknown値。参照は利用側が解釈 |
| contentDefinitions | id / kind, name, updatedAt | Content Definition。配置済みSnapshotとは独立 |
| dungeonThemes | id / name, genre, category, updatedAt | Definition選択ルール |
| roomThemes | id / name, genre, category, updatedAt | Room用途・制約・必須Content |
| factionDefinitions | id / name, genre, category, updatedAt | 勢力の定義。Instance状態はDocument側 |
| encounterTemplates | id / name, genre, category, updatedAt | Role/EntryのDefinition参照 |
| generationProfiles | id / name, updatedAt, multi-entry tags | Profile設定。標準Presetはコード側にあり保存済み定義とは区別 |

v1はdungeons/pieceLibrary/settings、v2 Content、v3 DungeonTheme、v4 RoomTheme、v5 Faction、v6 Encounter、v7 Profileを追加しています。v8は旧dungeonsを正本dungeonDocumentsへ原子的に移し、競合Metadata storeを追加しました。Documentの旧Schema補完はDB table versionとは別に`normalizeDungeon.ts`等で行います。現行Dungeon JSON 1.8.0は1.0.0〜1.7.0を受理します。Recipe 1.0.0、generator版、PRNG版、Worker版を同じversionとみなしません。

今後のSchema変更と復旧に関する規則は[Schema Evolution Policy](../development/quality/schema-evolution-policy.md)。下位の物理変更はRepository境界で扱い、前方Migrationと移行直前Backupを要求する。現行v8には全store Backup/Restore機構は未実装であり、As-Isの説明と区別する。

Library Repositoryは`definitionRepository.ts#createDefinitionRepository`でCAS・単調な更新時刻・transaction・通知を共有し、各Definition固有の正規化は呼び出し側に残しています。別ウィンドウで更新・削除された定義の保存は拒否できます。通常Documentも`loadVersioned`で取得したOpaque RevisionによるCASを使用します。比較、全体検証、row/Token更新は一つのrw transactionです。createとupdateを分け、更新で消えたDocumentを再作成しません。[AUDIT-001の対応状態](../audits/phase-3.5/finding-status.md)を記録しています。

MarkdownはDocumentのmarkdownだけをpatchし、通常構造保存は既存Markdownを保持します。ただし両方ともDocument単位CASで、外部更新後の古いTokenは拒否します。通知による本文の無条件置換は廃止し、dirty・保存中・競合・削除・storage failureを区別します。詳細なRepository契約、Migration、旧writer隔離、Window/Storeの状態遷移は[Document保存](document-persistence.md)へ集約しています。`snapshotWithSavedMarkdown`による出版Snapshotの保存済み本文読取は維持しています。

コード: [dungeonRepository](../../src/repository/dungeonRepository.ts)、[definitionRepository](../../src/repository/definitionRepository.ts)、[DB](../../src/db/db.ts)、[assembly](../../src/application/generation/assembly/assembler.ts)、[MarkdownEditorWindow](../../src/components/markdown/MarkdownEditorWindow.tsx)。検証: [generationPersistence](../../tests/generationPersistence.test.ts)、[integratedApply](../../tests/integratedPersistence.test.ts)、[保存CAS](../../tests/dungeonConcurrency.test.ts)。過去の保存probeは[固定Refの履歴再現](../audits/phase-3.5/tooling-retirement-h1/history.md)を参照してください。

関連: [全体索引](README.md) / [変更ガイド](change-guide.md)。制約: 将来のサーバー、Tauri、プラグインは実装済みとして扱いません。

## Phase 3.5-05のUse Caseと境界

2026-12-01更新。状態権限の判断は[ADR-0021](../adr/0021-readonly-state-ownership.md)。保存/Migration/競合の正本は引き続き[Document保存契約](document-persistence.md)であり、ここではUse Caseとownerを対応付ける。

| Use Case / 呼出元 | 入出力・前提 | 副作用・結果・取消 | 検証 |
|---|---|---|---|
| prepareGeneration / Workspace・Service | Request+GenerationInputReader→Recipe/Contextまたはinvalid | Readerを一度使用し、取得/正規化のErrorを既存診断へ変換。Reader transactionは7storeの同時snapshot | generationRecipe / generationPersistence |
| generateDungeonCandidate / Worker・Service | 固定Recipe→CandidateまたはReport | Domain生成→Assembly→会計、同じBudget。読取後にLibraryを再読込しない。Signalは生成/組立へ伝播 | integratedGeneration / integratedAssembly / Characterization |
| buildAssemblyReport / Service内部 | 完了したPlan/AssemblyとBudget view→cloneしたReport/status | DB/乱数/Work消費なし。失敗診断上限と能力登録はServiceが担当 | Characterizationの6ケース・105 Golden |
| restore/name candidate / Worker結果・UI命名 | unknown転送値→意味検証済みCandidate、検証済みCandidate→命名済みclone | WeakSetへ能力登録、renameはSource不変。転送値は型castだけで信用しない | generationWorker / integratedPrivacy / integratedPersistence |
| applyGeneratedDungeon / Workspace | 検証済みCandidate+createGenerated契約→保存結果 | 同Repo/Candidateをsingle flight、失敗Promiseを除去。commit開始後の取消は保存未実行に変えない | integratedPersistence / generationWorker / 実Worker E2E |
| create/load/list/copy / Editor・保存一覧 | Document/ID→保存/読取結果 | 編集開始はloadVersioned。load/listは参照用。copyは別IDのcreate-only | dungeonConcurrency / dungeonSaveUi |
| save main / MenuBar→Session | draft+読込時Revision→次Revision | CAS transaction内でmainEditorSnapshot補完→検証→保存済み本文保持→write。取消APIはない | Repository10 Characterization / dungeonConcurrency |
| save Markdown / 別窓Session | 本文+読込時Revision→次Revision | 1秒debounceと明示保存がsingle flightを共有。Conflict/deletedで停止し、現在文字列を保持 | editingSession / dungeonSaveUi / popup E2E |
| delete/batch/generated create / Repository | Revision付き削除/create-only batch/冪等Apply | transaction内でrowとTokenを一体更新。Conflictを自動Retryしない | dungeonConcurrency / integratedPersistence |
| Definition Library / 各管理UI | Domain別DraftとupdatedAt→定義/ImportReport | 既存共通Repositoryでtimestamp CAS。通知はcommit後。Document UUID Revisionとは別契約 | contentLibrary / themePersistence / factionModel等 |
| Piece Library / Piece管理 | Piece→定義、参照guard付きdelete | 標準piece不可・形状固定・履歴/保存参照を確認。汎用Definitionと意味を統合しない | pieceEditor / pieceReferences |
| Import/Export / UIとJSON helper | raw→bytes/parse/duplicate key/version/validation、Domain→Envelope | Importはメモリ上へ開きcreate-onlyとして扱う。Export日時/DOM downloadはBrowser境界。Revisionを混入しない | dungeonValidation / Compatibility / 各Library migration |
| Publication Projection / Publishing UI | Snapshot→GM/Playerのallowlist出力 | 保存正本の代用にしない。PlayerへMarkdown/GM notes/非公開Entity/secret Connection等を渡さない既存投影を維持 | integratedPrivacy / scenarioPrivacy / package / E2E |

GeneratedDungeonRepositoryはcreateGeneratedだけの小さいApplication契約で、full DungeonRepositoryの代替ではない。ApplyのFakeは実行制御の検証には使えるがCAS/rollbackを証明しない。fake-indexeddbを使うNodeテストと、実IndexedDBのブラウザテストを区別する。現時点の保存実装はDexieのみでServer実装はない。

settingsのget<T>はschemaをRuntime検証する契約ではない。Library固有のschema・時計・ID衝突・通知方針をDocumentと一括変更しない。Definitionのnotify callbackがthrowした場合は既存どおりcommit後でも例外が伝わる。Document通知の隔離とは異なるため、今回Errorの意味を変更せず、将来の契約検討事項として残す。

## 状態所有権と順序

| State | Owner / Writers | Readers | 寿命・同期・破棄 | 不変条件と検証 |
|---|---|---|---|---|
| Document正本+Revision | DB / Repositoryの短いtransaction | versioned load、編集開始、参照/出版 | 保存済み。通知はhintのみ、CASで同期 | UUID/ABA/rollback。dungeonConcurrency / migration / E2E |
| Library Definition | 各Repository / 保存・Import | Snapshot構築、管理UI、Resolver | DBで永続化。配置Snapshotとは独立 | updatedAt CAS・正規化。Library回帰 |
| Store draft / Undo | Dungeon Storeの編集action | Canvas/UI、Main Session、Export | 現在Documentの編集期間、切替でepoch | 未保存のまま保存結果で置換しない。dungeonSaveUi |
| EditingSnapshot metadata | createEditingSessionのopen/edit/save/observe | UIとsubscribe利用者 | session内、readonly property view。Runtime freezeではない | 保存中の追加編集/old completion。editingSession / 型fixture |
| generic draft T | Store/Markdown入力が新しい参照を渡す | Session persistが開始時参照を保持 | generic Tの深いMutationは型で禁止しない | editは参照変化を前提。新規base全複製を持たない |
| saved revision / edits / epoch / flight | Sessionのclosure | save処理と状態通知 | 同session、旧epochの完了を破棄 | started snapshotと現在draftを区別。遅延結果テスト |
| Markdown local text | Markdown Window / 入力・明示reload | debounce、保存、Export/print | Window lifetime。再読込はdirty確認 | conflict時自動再開なし。popup E2E |
| Library draft | 各Library Editorの既存hook | フォーム/保存 | 管理画面の編集期間 | 自動上書きしない。UI/Library回帰、全体再設計は06 |
| Generation Input Snapshot/Recipe | Reader→Domain正規化 | 生成各段階 | detached/frozen snapshot、Readerは一度 | 生成中にDBを読み直さない。Recipe/Golden |
| Completed Assembly / Budget view | Assembly / Workを消費する元段階 | buildAssemblyReport | 同operation、helperは会計用のreadonly view | used/remainingを消費/再計算しない。Report hash/Golden |
| Report clone | buildAssemblyReport→Service | 失敗診断処理、Candidate/結果 | 元ReportをstructuredClone、最終freeze | source不変・phase順・診断上限を維持。Characterization |
| Candidate能力 / Apply cache | generationServiceのWeakSet/WeakMap | restore/name/apply | Candidate/Repo identityに結び付く弱い参照 | 未検証値を保存しない、失敗cacheは除去。integratedPersistence |
| Validator phase結果 | envelope/encounters/entitiesの各producer | 後続helper | 一回の検証pass。ReadonlyMap/ReadonlySet view | Writer bundleだけMutation可、phase順はfacade/Testに依存 |
| Projection / Preview / 出版cache | 各既存workspace/publication session | 描画/Export | 派生状態、正本へ書き戻さない | Player sentinel、実Worker/公開E2E |

Read viewはcollectionへのset/add/clearやmetadataの代入をTSから拒否するが、Map値、draft T、JS/cast経由のRuntime Mutationまでは防がない。Writer bundleはcheckEntitiesが所有するcollectionをOrigin helperへ貸し、返却後は後段が読む。phase順をopaque型で全面強制したとは扱わない。根拠は[型の正負fixture](../../tests/applicationOwnership.test.ts)と[既存順序のガイド](generation/ordered-validation.md)。

通常保存は、読込時Tokenを保持→current row/Token比較→互換補完→全体検証→row/新Token→root transaction complete通知の順。補完helperの[mainEditorSnapshot](../../src/repository/mainEditorSnapshot.ts)はDB/Revisionを知らず、transactionの呼出位置を移していない。外側のtransactionを使う内部呼出では、外側commitまで成功表示しない。[保存契約](document-persistence.md)の状態図と通知/再読込/Copy手順を正本とする。
