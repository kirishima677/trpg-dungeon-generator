# Application・Repository・Markdown保存

対象: 現行TRPG Dungeon Editor。調査基準: `211d221`（2026-11-30）。以下はAs-Isです。改善案は[監査Finding](../audits/phase-3.5/findings.md)へ分離します。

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

`src/db/db.ts#DungeonDB`はDB v7です。以下はIndexedDBのindexであり、SQLの外部キーではありません。

| Table | Primary / index | 保存単位・参照・削除 |
|---|---|---|
| dungeons | id / name, updatedAt | Document一行。Room/Connection/勢力/Encounter/Entityは埋め込み。削除はDocument全体 |
| pieceLibrary | id / name, shape | Piece定義。削除時の参照確認は`pieceRepository`とPiece参照管理で実施 |
| settings | key | UI設定等のunknown値。参照は利用側が解釈 |
| contentDefinitions | id / kind, name, updatedAt | Content Definition。配置済みSnapshotとは独立 |
| dungeonThemes | id / name, genre, category, updatedAt | Definition選択ルール |
| roomThemes | id / name, genre, category, updatedAt | Room用途・制約・必須Content |
| factionDefinitions | id / name, genre, category, updatedAt | 勢力の定義。Instance状態はDocument側 |
| encounterTemplates | id / name, genre, category, updatedAt | Role/EntryのDefinition参照 |
| generationProfiles | id / name, updatedAt, multi-entry tags | Profile設定。標準Presetはコード側にあり保存済み定義とは区別 |

v1はdungeons/pieceLibrary/settings、v2 Content、v3 DungeonTheme、v4 RoomTheme、v5 Faction、v6 Encounter、v7 Profileを追加しています。Documentの旧Schema補完はDB table versionとは別に`normalizeDungeon.ts`等で行います。現行Dungeon JSON 1.8.0は1.0.0〜1.7.0を受理します。Recipe 1.0.0、generator版、PRNG版、Worker版を同じversionとみなしません。

Library Repositoryは`definitionRepository.ts#createDefinitionRepository`でCAS・単調な更新時刻・transaction・通知を共有し、各Definition固有の正規化は呼び出し側に残しています。別ウィンドウで更新・削除された定義の保存は拒否できます。一方、通常Documentの`saveMainEditorSnapshot`にはexpected revision引数がなく、古い構造の保存を拒否しません。[AUDIT-001](../audits/phase-3.5/findings.md#audit-001)はこの差を再現したものです。

MarkdownはDocumentの`markdown`に保存します。`saveMainEditorSnapshot`は既存行更新時にMarkdownを上書きせず、`saveMarkdown`はMarkdownとupdatedAtだけを更新します。`MarkdownEditorWindow`は別窓・デバウンス保存を行い、更新通知にDocument IDを使います。`snapshotWithSavedMarkdown`は未保存マップの独立コピーへ保存済みMarkdownだけを読み込みます。これらは構造の複数Editor間CASとは別の保護です。Server Repositoryは未実装で、現在のUIの具体Repo依存とPiece参照確認も移行時の検討対象になります。

コード: [dungeonRepository](../../src/repository/dungeonRepository.ts)、[definitionRepository](../../src/repository/definitionRepository.ts)、[DB](../../src/db/db.ts)、[assembly](../../src/application/generation/assembly/assembler.ts)、[MarkdownEditorWindow](../../src/components/markdown/MarkdownEditorWindow.tsx)。検証: [generationPersistence](../../tests/generationPersistence.test.ts)、[integratedApply](../../tests/integratedPersistence.test.ts)、[監査probe](../../scripts/audit/probes.ts)。

関連: [全体索引](README.md) / [変更ガイド](change-guide.md)。制約: 将来のサーバー、Tauri、プラグインは実装済みとして扱いません。
