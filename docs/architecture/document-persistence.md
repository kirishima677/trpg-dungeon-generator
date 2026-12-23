# Document保存契約と編集セッション

2026-12-01更新。設計判断は[ADR-0019](../adr/0019-document-optimistic-concurrency.md)、発生機構は[調査記録](../audits/phase-3.5/lost-update-investigation.md)、操作は[利用者ガイド](../document-conflicts.md)。

## Repositoryと保存経路

`DungeonRepository`はDexieを含まない契約で、`createDungeonRepository`がIndexedDBへ実装する。Domain Document 1.8.0、Recipe、Export、PlanへRevisionを入れない。

| API | 期待値・結果 | Atomicな対象 |
|---|---|---|
| load / list | 読取専用のDomain Document | 従来の出版・参照確認用。編集開始には使わない |
| loadVersioned | DocumentとOpaque Revision。不存在はundefined | 一つのrw transaction。旧行のMetadata初期化も同時 |
| save | null/省略はcreate-only。Token付きは全体CAS更新 | 存在確認、比較、全体検証、rowとTokenの更新 |
| saveMainEditorSnapshot | nullは新規作成。更新は読込時Token必須 | 旧版補完、構造検証、保存済みMarkdown保持、Token更新 |
| saveMarkdown | 読込時Token必須 | 存在/Token確認、最新行の本文patch、全体検証、Token更新 |
| delete | 読込時Token必須 | 存在/Token確認、rowとMetadata削除 |
| saveAll | create-only batch | 全入力検証と一括transaction。ID衝突を含め全てrollback |
| createGenerated | create-only、同一内容はalready-applied | 従来の冪等Apply。既存行・Tokenは変更しない |

通常EditorのRoom、Corridor、Entity、Encounter、Theme、Faction、部屋GM情報はStoreへ変更し、MenuBarから明示保存する。メインのAuto Saveはない。Markdown別窓だけが本文を1秒debounceし、同時の明示保存とsingle flightを共有する。Importはメモリ上へ開き、既存IDと無条件に結び直さない。ID衝突は保存時に拒否し、利用者は別IDコピーを選べる。生成Applyは既存Documentの置換を行わない。

`DungeonPersistenceError.kind`はconflict / not-foundを区別する。IndexedDBのquota、clone、abort、その他例外はstorage failureとしてそのまま伝える。エラー／ログへDocumentや本文を付加しない。

## DB v8と旧画面

正本storeは`dungeonDocuments`（id/name/updatedAt）、競合Metadataは`dungeonRevisions`（id）。公開する論理Table名`DungeonDB.dungeons`は正本を指す。既存v1〜v7データはupgrade transactionで一行ずつコピーし、成功時に旧storeを廃止する。失敗時はコピー・廃止を含め全体がrollbackする。

Domain行の内容をMigrationで変更せず、Revisionは最初のversioned読込時に同じrw transactionで一度だけ初期化する。同時初期化した別接続も同じTokenを取得する。UUIDによるTokenは削除・同じIDの再作成でも新規となり、古いTokenを再利用しない。

Dexieの既定versionchangeは旧接続を閉じるが、旧コードが再接続してSchema repairで旧`dungeons`を再作成することを実測した。その書込は新版storeに影響せず、後の読込でも再取り込みしない。旧画面には保存成功が表示される可能性があるため、原稿をExportして全画面を再読込する。blocked状態を独自に無視／強制破棄しない。閉じられない旧画面がある場合は原稿を退避して閉じる。

今後のSchema変更は[ADR-0024](../adr/0024-forward-only-schema-evolution.md)と[Schema Evolution Policy](../development/quality/schema-evolution-policy.md)に従う。DB v8の現行実装に全storeの移行直前Backup/Restoreや全旧版writer停止の保証はまだない。次の対象Schema変更前に実装・検証する。

内部でRepository呼出を別transactionへネストする場合、両Tableを外側scopeに含め、外側のcommitまで成功表示しない。通常UIはRepositoryの独立transaction完了を待つ。

## 正常保存と競合

```mermaid
sequenceDiagram
  participant UI as Editor Session
  participant Repo as Repository
  participant DB as IndexedDB
  UI->>Repo: draft + base Revision
  Repo->>DB: rw: read Document and Revision
  alt Revision matches
    Repo->>DB: validate + write row and fresh Token
    DB-->>Repo: commit
    Repo-->>UI: saved Revision
  else stale Revision
    Repo-->>UI: conflict (no writes)
    UI->>UI: keep draft, history and dirty
  end
```

## Markdown部分保存

```mermaid
sequenceDiagram
  participant Main as Main Editor
  participant MD as Markdown Window
  participant Repo as Repository
  MD->>Repo: loadVersioned
  Repo-->>MD: body + r1
  Main->>Repo: structure + r1
  Repo-->>Main: committed r2
  MD->>Repo: body patch + r1
  Repo-->>MD: conflict, no structure/body changes
  MD->>MD: keep local text, pause auto save
  MD->>Repo: explicit reload after confirmation
  Repo-->>MD: latest body + r2
  MD->>Repo: newly edited body + r2
  Repo-->>MD: commit r3 (latest structure preserved)
```

異なるFieldの編集でも自動Mergeしない。部屋削除後の古い構造、親要素削除後の子編集、Document置換と本文保存も、Document CASで安全側に拒否する。保存直前のToken読取を古いdraftへ付け替えることは禁止する。

## 保存中の追加編集・Window切替

```mermaid
sequenceDiagram
  participant Store as Store / Local Text
  participant Session as Editing Session
  participant Repo as Repository
  Store->>Session: edit A
  Session->>Repo: capture A + base Token
  Store->>Session: edit B while saving
  Repo-->>Session: commit A + next Token
  Session->>Session: advance base, retain A+B, dirty
  Note over Store,Session: opening another Document increments epoch, older completions are ignored
```

`createEditingSession`はdraft参照と編集世代を使い、追加の完全なBase Documentコピーを持たない。同じ編集世代の保存要求は一つのPromiseへ集約する。完了は保存基準だけを進め、現在のStoreや本文を置換しない。`setDungeon`/新規/Import/明示再読込はepochを変え、旧要求の完了・失敗を現在状態へ反映しない。再読込中に追加編集された場合も、その読込結果を破棄する。

```mermaid
stateDiagram-v2
  [*] --> clean: versioned load
  clean --> dirty: edit
  dirty --> saving: save
  saving --> clean: commit, no later edits
  saving --> dirty: commit, later edits remain
  saving --> failed: storage error
  failed --> saving: explicit retry
  saving --> conflict: stale Token
  saving --> deleted: missing Document
  conflict --> clean: confirmed reload
  deleted --> clean: explicit new-ID copy
```

failed/conflict/deletedで自動保存を継続しない。conflict/deletedの通常保存は再読込まで拒否する。通知を閉じる／プレビューを閉じることでは編集を破棄しない。dirtyまたはsaving時はbeforeunloadでも退避を促すが、ブラウザ強制終了まで原稿を永続保証する機能ではない。

## Window通知と削除

```mermaid
sequenceDiagram
  participant A as Window A
  participant DB as Repository
  participant B as Window B
  A->>DB: save or delete + valid Token
  DB-->>A: commit
  A-->>B: optional ID and Revision hint
  B->>DB: focus or hint: inspect latest
  B->>B: show external update, retain local state
  B->>DB: save with original Token
  DB-->>B: conflict or not-found
  B->>DB: optional explicit new-ID copy
```

`DUNGEON_CHANGED`はIDとRevision（削除はnull）のみ。本文・GM情報・Document全体を送らない。順序逆転した通知も取得のきっかけに使うだけで、Tokenを直接採用しない。focus再確認も補助で、欠落しても実保存のCASが保証する。cleanの外部更新も自動反映せず、選択・Pan/Zoom・編集中操作を維持して明示再読込を案内する。

## 検証と変更影響

- [Repository競合](../../tests/dungeonConcurrency.test.ts)：別接続、同時保存、Token、ABA、部分保存、rollback、Export/Apply。
- [Migration](../../tests/dungeonMigration.test.ts)：旧接続、blocked、upgrade rollback、旧writer隔離、Metadata初期化。
- [編集セッション](../../tests/editingSession.test.ts)、[画面とStore](../../tests/dungeonSaveUi.test.ts)：遅延結果、single flight、失敗・競合・追加編集・再読込・コピー。
- [本番E2E](../../e2e/persistence.spec.ts)：実IndexedDB、通知なし複数タブ、Markdown popup、自動保存、確認操作、ブラウザ旧DB移行。

将来の保存経路も必ず期待Revisionを編集開始時に保持する。新規エディタ・Import置換・HTTP実装・Field Mergeの変更時は、この契約と回帰テスト、[変更ガイド](change-guide.md)を確認する。

## Phase 3.5-05の内部責務

保存の公開契約、Revision、DB v8、比較と更新の原子性は不変。旧Editor入力の補完を[mainEditorSnapshot](../../src/repository/mainEditorSnapshot.ts)へ移したが、最新行のCAS確認後、同じtransactionで呼ぶ。構造保存の入力Markdownも既存どおり保持前に検証する。読取Session metadataのreadonlyは型の権限制約で、generic draftのRuntime freezeは追加していない。[所有権と判断](../adr/0021-readonly-state-ownership.md)を参照。
