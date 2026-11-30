# Phase 3.5 Finding対応状態

過去の[Finding原文](findings.md)と[機械可読監査](../../../reports/audit/findings.json)は、その時点の結果として保持する。

## AUDIT-001

- Status: Fixed / 最終回帰結果は[完了記録](lost-update-results.md)を参照。
- 修正commit: `eafa189`（Repository・DB v8）、`5f81e30`（編集保護・UI）。追加検証は後続commit。
- 根本原因: 通常構造保存とMarkdownに期待Revisionがなく、古いSnapshotを無条件に更新できた。
- 修正: Repositoryの原子的CAS、新規/更新/削除の分離、Domain外Token、旧writer隔離、保存中追加編集・古い非同期結果の保護。
- 関連ADR: [ADR-0019](../../adr/0019-document-optimistic-concurrency.md)。
- 回帰: [Repository](../../../tests/dungeonConcurrency.test.ts)、[Migration](../../../tests/dungeonMigration.test.ts)、[Session](../../../tests/editingSession.test.ts)、[UI](../../../tests/dungeonSaveUi.test.ts)、[実ブラウザ](../../../e2e/persistence.spec.ts)。
- 残存制約: 異なるFieldも自動Mergeしない。旧コードは旧storeを再作成して保存できるが、新版正本へ影響しない。旧画面の原稿はExportして回収する。端末間同期・汎用履歴・Merge Editorは対象外。

他Findingの一括修正は行っていない。初回品質BaselineやGoldenは変更しない。
