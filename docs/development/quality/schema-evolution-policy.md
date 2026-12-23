# Data Schema Evolution Policy

2026-12-24制定。[ADR-0024](../../adr/0024-forward-only-schema-evolution.md)の開発・リリース時の適用規則。対象は利用者の永続データとその復旧可能性であり、AWSやTerraform、配信方式には依存しない。

## 適用範囲と現状

- 現行DBはIndexedDB/Dexie v8。v1〜v7からのUpgrade、旧storeの隔離、RepositoryのCAS契約は[現行保存契約](../../architecture/document-persistence.md)を正本とする。
- 現行実装には、全storeを対象とする移行直前のBackup/Restore機構、全旧版writerの停止を保証する仕組み、復元後の検証済みの復旧UIはない。今回の規則制定はそれらの実装完了を意味しない。
- 次の物理DB version変更、またはデータの意味・表現を不可逆に書き換える変更を導入する前に、本規則を実現する仕組みと回帰テストを整備する。既存v8 migrationの履歴を書き換えない。

## Versionと変更の分類

| 対象 | 分離する契約と変更時の判断 |
|---|---|
| Application release | 配信するコードの版。DB版と連動して毎回更新しない |
| Physical DB schema | store、key、index、保存レコードの物理形式。変更を要するDB版は単調増加 |
| Portable Document / Library | 各JSON envelopeの版・受理範囲・意味。DB版と独立 |
| Recipe / Snapshot / Generator / PRNG / Worker | 既存契約を個別に評価し、DB版で互換性を代用しない |
| Recovery backup | 保存形式・復元可能なsource DB版・検証方法を明示する独立版 |

物理DB版を下げるDown Migrationはサポートしない。公開済みのMigrationの順序、意味、適用済みデータを後から変更する定義は書き換えず、修正は新しい前方Migrationで行う。未公開の変更と既に利用者へ配信された変更を区別する。

単なるindex追加でも物理DB版を変更する場合は移行前Backupを必要とする。逆に配信コードのみの更新や、既存表現を損なわない読取時の補完は物理DB版の更新を強制しない。読み書きの境界・既定値・復元可能性を確認し、永続レコードを書き換える場合はデータ移行として分類する。識別子、参照、Snapshot、未認識fieldの欠落、数値精度や意味変更を単なる型変更と扱わない。

## 永続化境界

Repository契約を上位層の窓口とし、物理DBへのアクセス、Mapper、Migration、互換性検査、Backup/Restoreの責務は永続化層内で分離する。必要に応じてDomainのNormalizer/Validatorを利用するが、UI/GeneratorへDexieのtable名やDB versionの分岐を伝播させない。物理形式の変換をDomainの意味変更の隠蔽に使わない。意味を変える場合は仕様とADR、影響範囲、比較テストが必要になる。

通常のCAS、transaction、Revision、既存JSON互換性、Generator/Validator/Oracle、GM/Player分離、乱数・Work・Snapshotの不変条件は維持する。バックアップは公開・配布用Player成果物ではない。

## 移行の実行契約

1. 起動時、書込や自動Upgradeを始める前に保存DBの版と対応範囲を確認する。新規DB作成と既存DB移行を区別する。未知の新版・不正状態は通常の書込や初期化に進めず、理由と復旧手順を提示する。
2. 既存接続・未保存編集・進行中の書込を整理し、移行担当を一つに限定する。書込停止の成立を確認し、旧版コードが書込停止に協力しない場合は移行を保留する。未保存原稿は保持または利用者に退避を案内する。
3. 書込停止を維持したまま、旧スキーマと永続データの一貫したBackupを**Migrationの直前に**取得し、保存成功・Manifest・整合性を検証する。既に存在する古いBackupだけで代用しない。
4. 検証済みBackupが存在することを条件に、前方Migrationを原子的に実行する。失敗・中断・容量不足で中途半端なSchemaやデータを通常運用に公開しない。Migrationの結果を確認してから成功通知する。
5. 移行後にSchema、レコード、参照、意味と必要な不変条件を検証する。検証失敗時は通常の読書きを再開せず、Backupと現在の状態を保持して復旧へ進む。成功してもBackupは即時削除しない。

Backupの読取とMigrationの開始を別transactionで行う場合、その間を含めて排他と一貫性を保証する。通知やBroadcastChannelだけで競合防止が成立したとみなさない。Dexieの自動Upgradeを起動する前に旧状態を取得する方法を設計し、既存コードが接続を閉じた後に再接続する挙動を検証する。旧版が書込を再開できる場合、「全writer停止済み」と報告しない。安全を証明できないときは、書込隔離が検証できる切替方式を別途設計するまで版更新を出荷しない。

複数の中間版を一括して移行するなら、その一回のUpgradeの直前に元のDB状態を取得し、全移行を原子的に扱う。中間でcommitして次の移行を始める構成なら、その開始時点でもBackup条件を満たす。具体的な排他・永続化方式は実装時に検証する。

## BackupとRecovery

Backupは移行前の全永続store（Document、Revision、全Library、設定および将来の永続store）、レコードとkey、復元に必要な物理Schema情報を対象とする。Draft、Undo、Workerの途中状態など未永続データは含まないため、別途保護する。未認識のstoreやfieldを黙って捨てない。structured cloneで保存可能な型、key、値を損失なく復元できる形式を選び、単なるJSON stringifyで十分とは仮定しない。

ManifestにはBackup形式版、source DBの論理版とnative版、source application/build識別子（判明範囲）、作成時刻、storeごとのSchema・件数、検証可能なchecksumを記録する。件数・checksumに加え、読取/復元可能性を実テストで検証する。未取得の値を推測して埋めない。

Backupの保存先はMigrationが失敗しても失われない領域とし、アプリから明示的に外部ファイルへ退避できるようにする。未公開GM情報や内部Revisionを含むため、Player出力への混入、自動外部送信、ログへの本文出力を禁止する。容量・保存失敗時は移行を中止して理由を案内する。同一ブラウザ保管はストレージ消去への耐性を保証しない。外部ファイルの保存・再読取の完了と、開始しただけのDownloadを区別する。

少なくとも最新移行の直前Backupを、移行後の正常動作確認だけで自動削除しない。新しい検証済みの世代があっても無通知で旧世代を破棄しない。保持期間、世代数、容量上限、明示削除・外部退避を実装時に定義し、Backup不足時に既存データを犠牲にしない。

復旧は利用者の明示操作とする。復元直前にも現在データを退避し、前回Backup以降の変更が含まれない可能性を提示する。入力の版・完全性・権限境界・互換性を検証し、別領域で復元と前方変換を検証してから切替えるなど、現行正本を途中で失わない方式を採る。古い物理DBを同じ正本上へ無条件に書き戻すDown Migrationは行わない。復元に失敗しても元のBackupと現在データを失わない。

| 障害 | 方針 |
|---|---|
| Backup取得・検証に失敗 | 移行しない。元の正本を保持 |
| Upgrade transaction失敗 | transaction rollback。検証済みBackupを保持 |
| commit後の意味検証失敗・後日判明した不具合 | 書込停止、状態退避、対応修正版へ前進。必要に応じて明示的に復元 |
| 配信コードの障害 | 同一DB/データ契約を安全に扱える場合に限り配信成果物を切替可能。それ以外はRoll Forward |
| ブラウザデータの消失 | 利用者が退避していた外部Backupから復旧。運営者が復元できると保証しない |

## 変更時の検証とPR

物理版または保存データの意味・互換性を変えるPRでは、対象旧版、変更前後のSchema/データ差、不可逆情報、停止とBackup/復旧手順、追加・更新するADRを説明する。以下を必要な範囲で自動化し、未評価環境を明記する。

- 空DB、各サポート対象旧版から最新への直接移行と複数段階移行、データ内容・参照・Revisionを含む全storeの比較。
- Backup成功/失敗、破損・不正形式、容量不足、中断、移行途中の失敗、再開・再試行、commit後の検証失敗。未検証Backupで進まないこと。
- 移行前後の同時接続・旧版再起動・書込競合・未保存原稿保護。Backupから移行までの間への書込試行を検証。
- 復元前状態退避、外部Backupの再読取、復元と前方変換、復元失敗、未対応版拒否、GM情報の非漏洩。
- 実IndexedDBの代表ブラウザE2EとNodeの回帰テスト。fake-indexeddbのみで実ブラウザの互換性を保証しない。
- 既存のPortable Document/Library/Recipe、公開分離、Snapshot、CAS、品質/Golden Baselineを守る。Baseline更新で失敗を隠さない。

既存の[品質ゲート](quality-gates.md)と[Definition of Done](definition-of-done.md)を使う。今回の文書PRは新しい実装済み品質gateを追加しない。次のスキーマ版変更を出荷する前に上記要件の実装・検証と、対応ブラウザ・制限・ユーザー操作を記述した文書を同じ開発工程で整備する。
