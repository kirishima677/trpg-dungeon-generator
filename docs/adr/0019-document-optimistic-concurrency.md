# ADR-0019: Documentの原子的な楽観的競合制御

- Status: Accepted
- Date: 2026-12-01
- Decision Date: 2026-12-01
- Record Type: Contemporary
- Subsystem: Repository / Application / Editor
- Related Issues: AUDIT-001
- Related Pull Requests: None
- Related Documents: [契約と状態遷移](../architecture/document-persistence.md)、[原因調査](../audits/phase-3.5/lost-update-investigation.md)
- Supersedes: None
- Superseded By: None

## Context

通常構造保存には期待Revisionがなく、先行する部屋移動を古いSnapshotの保存が消す。Markdownも元値を確認せず同一本文を上書きできる。利用者のPhase 3.5-03仕様に従い、複数画面でも保存済みデータと未保存編集を保護する。[ADR-0001](0001-local-persistence.md)は旧構造のHistorical記録として残す。

## Problem

通知の有無に依存せずLost Updateを防止し、削除済みDocumentを復活させず、保存中の追加編集も失わない契約が必要である。

## Constraints

Generator・Recipe・Portable Document 1.8.0・GM/Player Projectionを変更しない。定義LibraryのCASは今回の対象外。新たなサーバー、認証、共同編集、汎用Merge Editorは導入しない。

## Decision Drivers

原子的な検証、未保存内容の保護、既存Documentの保持、旧版画面の書込隔離、少ない追加メモリ、検証可能性。

## Considered Options

| 方式 | 評価 |
|---|---|
| Document単位のOptimistic Concurrency Control | 採用。短いIndexedDB transactionで比較と更新を一体化できる |
| 単調増加整数 | 調査可能だが削除・再作成の世代と上限対策が必要 |
| Opaque UUID Token | 採用。再作成でも古いTokenと一致せず、時刻や生成乱数から独立 |
| Content Fingerprint | 大きいDocumentの全体計算と正規化定義が必要。今回は不採用 |
| Pessimistic Lock | 長時間の編集・閉じた画面・期限切れ処理が必要。過剰 |
| Last Write Wins | 未保存／先行保存を無言で失うため不採用 |
| Field-level Patch / Revision | 競合範囲を狭めるが親子削除・参照・不変条件の設計が増える。今回はDocument CASの内側でMarkdownのみpatchする |
| Three-way Merge | 対象FieldのBase/Local/Remoteが必要。安全性を確認できない構造自動Mergeは導入しない |
| Single Writer | 別画面とのリーダー選出・障害復旧が増える |
| Window間通知のみ | 遅延・欠落・順序逆転・同時保存を排除できず不採用 |

## Decision

Domain外の`dungeonRevisions`にOpaque Tokenを保持する。`loadVersioned`でDocumentとTokenを同じtransactionから返す。新規作成は期待値nullのみ、更新・削除は読込時のTokenが一致する場合のみ許可する。書込成功ごとに新しいTokenを発行する。Timestampは判定に使わない。

DB v8で旧`dungeons`を`dungeonDocuments`へ一行ずつ原子的にコピーし、旧storeを廃止する。論理的な`DungeonDB.dungeons` APIは新版storeを指す。Metadataのない行は`loadVersioned`のrw transactionで一度だけ初期化する。

旧storeの廃止は必要である。実行したDexie 4では古い宣言でも新しいDBを再接続し、欠けた旧storeをSchema repairで作り直せる。旧画面の保存を必ずエラーにできるとは報告しない。再作成された旧storeの書込は新版storeと隔離され、新版から再取り込みしない。利用者には旧画面の原稿をエクスポートして再読込する手順を案内する。

構造保存は既存Markdownを維持するが、Markdown保存を含む外部更新後の古いTokenは拒否する。本文保存も同じCASを使用し、最新行のMarkdown/updatedAtだけを更新する。異なるFieldでも自動Mergeせず競合とする。

編集セッションはdraft、Revision、編集世代、dirty、保存状態を持つ。同一世代の保存はsingle flightとし、保存開始後の編集を保存結果で置換しない。異なる世代の完了結果は無視する。競合・削除では自動／無条件再試行を禁止し、storage failureは明示再試行を許可する。

## Rationale

RevisionをDomain外へ置くとExportやRecipeへ混入させずにRepository契約を強化できる。旧storeを残したままのMetadata追加だけでは旧画面がCASを迂回するため、実測に基づき物理storeを分離した。Integerと時刻を避けるのはABAと時刻変更に依存しないためである。

## Consequences

短い読み書きにもDocument単位の競合が生じる。安全な再統合は利用者の明示操作となる。画面は本文を含まないID/Revision通知とfocus再確認を使うが、自動再読込は行わない。通知失敗は保存を失敗に変えない。

原稿を保持したまま最新内容を確認でき、破棄確認付き再読込、メイン側の別IDコピー保存、Markdown/JSON Exportで復旧する。巨大なbase複製を追加せず、進行中保存は一つのimmutable draft参照を保持する。

## Invariants

- 古い保存は先行保存・Revisionを変更せず、更新で削除済みIDを復活させない。
- 比較・更新・Token変更・削除は同じtransactionで完了する。成功通知はroot transactionのcomplete後。
- 入力検証・storage error・abortは成功へ変換しない。nested transactionを使う内部呼出元は外側commitを待ってから利用者へ成功を伝える。
- 未保存編集・Undo/Redoを競合で変更しない。保存完了は現在のdraftを巻き戻さない。
- Generatorと独立Validator、乱数、Work、保存済み固定通路、Definition Snapshot、GM/Player分離を維持する。

## Verification

修正前失敗、二つのDB接続、同時保存、ABA、部分保存、abort、Quota/clone/storage failure、原子的Migration、旧接続のblocked/versionchangeとSchema repair、Storeの遅延完了、実ブラウザ複数タブ／popup／debounceを検証する。Golden 105ケースと固定100 Seedを維持する。実測と未評価範囲は[完了記録](../audits/phase-3.5/lost-update-results.md)を参照。

## Reconsideration Criteria

Document単位の競合頻度が実用上問題となる場合、Field-level Mergeを対象不変条件と独立テスト付きで検討する。HTTP実装へ置換する場合はETag/If-Match等で同等のAtomic CASとnot-foundを実現する。大規模データの移行性能・他ブラウザの実測結果が制約を超える場合も再評価する。

## Evidence

- [Repository契約](../../src/repository/dungeonPersistence.ts)、[実装](../../src/repository/dungeonRepository.ts)、[DB v8](../../src/db/db.ts)
- [編集セッション](../../src/application/persistence/editingSession.ts)、[Store連携](../../src/editor/mainPersistence.ts)
- [Repository回帰](../../tests/dungeonConcurrency.test.ts)、[Migration](../../tests/dungeonMigration.test.ts)、[画面](../../tests/dungeonSaveUi.test.ts)、[E2E](../../e2e/persistence.spec.ts)
- [Dexie transaction](https://dexie.org/docs/Dexie/Dexie.transaction%28%29)、[versionchange](https://dexie.org/docs/Dexie/Dexie.on.versionchange)、[upgrade](https://dexie.org/docs/Version/Version.upgrade%28%29)。2026-12-01参照。実際の旧版再接続はインストール済みDexieとテストで確認した。

## Open Questions

Safari/WebKit・Firefox、極端な件数や容量のDB、端末間同期は未評価。既に開いている旧版コード自体は新版へ書き換えられないため、旧画面が別領域へ保存した原稿はその画面でExportして回収する。
