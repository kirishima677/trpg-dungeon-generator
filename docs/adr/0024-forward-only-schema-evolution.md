# ADR-0024: 前方Schema移行と移行直前Backup

- Status: Accepted
- Date: 2026-12-24
- Decision Date: 2026-12-24
- Record Type: Contemporary
- Subsystem: Repository / Database / Release
- Related Issues: None
- Related Pull Requests: None
- Related Documents: [Schema Evolution Policy](../development/quality/schema-evolution-policy.md)、[Document保存契約](../architecture/document-persistence.md)、[ADR-0019](0019-document-optimistic-concurrency.md)
- Supersedes: None
- Superseded By: None

## Context

現行の利用者データはブラウザ内のIndexedDBに保持され、Dexie v8は過去のDBから原子的にUpgradeする。旧v7 writerが旧storeに再接続・再作成できる挙動を確認しており、正本の分離によって既存DocumentとRevisionの契約を保護している。将来のビルド・デプロイ・リリース基盤整備に先立ち、データの変更と配信コードの変更の扱いを定義する。

## Problem

コードを旧版へ切り替えても、既に移行したDBや失われた情報は元に戻らない。transaction成功後に初めて判明する意味的な不具合があり、予測不能な障害に備えた復旧点が必要である。利用者のブラウザごとに実施される移行のため、サーバー側の配信操作だけではBackupできない。

## Constraints

DBとPortable Document・Library・Recipe・Generator版を区別する。[ADR-0019](0019-document-optimistic-concurrency.md)のCAS、原子的な移行、旧writer隔離、未保存内容保護を維持する。乱数・Work、確定通路、Snapshot、GM/Player、Generator/Validator/Oracleの独立性を守る。Backupに未公開GM情報が含まれる。新規DB作成と既存DB移行を区別する。

## Decision Drivers

利用者データの保全、故障後の回復可能性、移行の検証可能性、物理形式変更の局所化、逆方向の変換を保守する複雑性の低減。デプロイ方式に依存しないこと。

## Considered Options

| 方式 | 評価 |
|---|---|
| DBのUp/Down Migrationを両方実装 | Schemaの逆変換だけでは削除情報や移行後の編集を復元できず、逆方向の実装と検証が必要 |
| 前方Migrationのみ、transaction rollbackに依存 | commit前の失敗は保護できるがcommit後の意味不具合には対応できない |
| 前方Migrationと直前の検証済みBackup、明示的な復元 | 採用。移行失敗と後日判明する問題に備え、物理DB版を単調増加にできる |
| DBを毎回新規作成、利用者が再Import | 永続利用者データ・設定の消失を招くため不採用 |

## Decision

DB Schemaの進化をForward-onlyとしDown Migrationは提供しない。物理DB版を進める直前、または不可逆な永続データ変換の直前に書込を停止し、全永続データの一貫したBackupを取得・検証する。失敗時は進めない。transactionと移行後の意味検証を併用し、成功直後にもBackupを保持する。

Repositoryを上位層の契約境界とし、物理アクセス・Mapping・Migration・Recoveryは永続化層内で責務を分離する。抽象化でDomainの意味変更を隠蔽しない。旧版コードに対する対応Schema確認と書込隔離を実装・検証し、安全が確認できない版更新は出荷しない。

障害時は原則として対応修正版へRoll Forwardする。同一のDB/データ契約を安全に扱える場合のみ配信コード切替を許す。必要なデータ復元は現在状態を退避した上で利用者の明示操作とし、旧Backupを現行契約へ安全に前方変換する。復元後も物理版の通常運用を逆行させない。

詳細と検証条件は[Schema Evolution Policy](../development/quality/schema-evolution-policy.md)で管理する。このADRは現在の合意を記録するものであり、Backup・復元の実装完了を表さない。次回対象Schema変更の出荷前に必要な実装とテストを整備する。

## Rationale

配信コード、物理Schema、データの意味的な可逆性は独立した性質である。前方のみの履歴により逆変換の実装・検証を不要にし、Backupで変換元の情報を保持する。物理表現の変更をRepository境界に局所化することで上位層と永続データの契約を保護できる。ただしBackup以降の編集や端末全体の消失まで自動で復元できるとは限らない。

## Consequences

移行前に書込停止と検証済みBackupを確保するため、一時的な運用停止、追加の保存容量・復元検証が必要になる。旧codeの再接続や複数タブを含む排他の検証が必要で、通知だけを排他としない。保存領域・保持世代・外部退避・復旧UIは実装時の設計対象。通常のコードのみの配信にDB移行やBackupを強制しない。

## Invariants

- 公開済みMigrationを履歴改変せず、物理DB版は単調増加する。
- BackupからMigrationの開始までに正本が変わらない。Backup取得や検証が失敗した場合は書換えを開始しない。
- 失敗したMigrationや復元で正本・Backup・未保存原稿を黙って破棄しない。
- 旧版による正本への不適合な書込みを防止し、未知の新版に対する無条件初期化をしない。
- BackupのGM情報を公開成果物や外部送信へ混入させない。

## Verification

現行のMigrationと競合回帰を維持し、今後の実装に対する追加条件は[Schema Evolution Policyの変更時の検証とPR](../development/quality/schema-evolution-policy.md#変更時の検証とpr)を参照する。今回の文書変更は既存コード・DB版・現行品質gate・Baselineを変更しない。

## Reconsideration Criteria

端末間同期、永続化Backendの追加、対応ブラウザ、保存容量や移行時間、Backupを保持できない利用環境、互換性契約が変わる場合に再評価する。安全に成立しない場合は明示的な判断と別ADRを要する。

## Evidence

- [現行DB定義](../../src/db/db.ts)、[保存契約](../architecture/document-persistence.md)、[永続化](../architecture/application-persistence.md)
- [移行回帰テスト](../../tests/dungeonMigration.test.ts)、[v1移行テスト](../../tests/contentMigration.test.ts)、[実ブラウザ保存テスト](../../e2e/persistence.spec.ts)
- [先行判断のADR-0019](0019-document-optimistic-concurrency.md)

## Open Questions

次の対象Schema変更前に、排他・自動Upgradeより前のBackup取得方式、保存形式/保存先、実容量、保持期間と世代数、外部退避、復元UI、対応ブラウザでの検証条件を具体化する。既存v8に移行済みの利用者へのBackup導入方法も実装時に検討する。
