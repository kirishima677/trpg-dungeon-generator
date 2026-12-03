# AUDIT-001: Lost Update調査記録

調査開始: 2026-12-01。基準commit: `0894a98`（Phase 3.5-02を取り込んだmaster）。開始時の作業ツリーはclean。元の[Finding](findings.md#audit-001)と[当時の監査probe](https://github.com/kirishima677/trpg-dungeon-generator/blob/0894a98415f66ff93074fb9611a5116d2a693e2a/scripts/audit/probes.ts)を一次情報とした。旧入口を使う再調査は[固定Refの履歴再現](tooling-retirement-h1/history.md)を参照。

## 修正前の再現

fake-indexeddbの隔離DBへDocument `lost-update-regression`、部屋`room`を作成する。同一DocumentをA/Bが別々に読み、Aが部屋x=10を保存した後、Bが名前のみを変更して古いSnapshotを保存する。Bの保存は拒否されず、Aの部屋位置をx=0へ戻す。実ユーザーのブラウザDBは使用しない。

`npx tsx --tsconfig tsconfig.app.json --test tests/dungeonConcurrency.test.ts`は修正前に1件失敗（`Missing expected rejection`）、成功0件。Mockの保存結果ではなく、実Repositoryとfake IndexedDBの保存で検証した。回帰テストの契約引数は競合制御導入に合わせて更新する。

開始時`quality:fast`は成功。TypeScriptの既存診断59件、ESLint 2,789件、Runtime循環0件を確認した。Goldenや品質Baselineは変更しない。

## 保存経路の棚卸し

| Entry Point | Application / Repository | 保存単位 | 修正前Transaction・競合検出 |
|---|---|---|---|
| 通常Editorの保存ボタン | MenuBar → saveMainEditorSnapshot | Markdown以外のDocument構造 | rw transaction、Revisionなし |
| Room/Corridor/Entity/Encounter/Theme/Faction/GM部屋情報編集 | dungeonStore → 上記の明示保存 | Store内DocumentとUndo/Redo | 編集時は永続化しない |
| Markdown別窓の保存ボタン | MarkdownEditorWindow → saveMarkdown | 全体Markdown本文 | update、fallbackのget/putは別処理、元値確認なし |
| Markdown自動保存 | 同上、1秒debounce | 全体Markdown本文 | 同上。保存中の再要求・失敗再試行の制御も必要 |
| Generation Apply | applyGeneratedDungeon → createGenerated | 新規Document一行 | create-only rw transaction、同一内容は冪等 |
| JSON Import | MenuBar → parseDungeonJson / setDungeon | メモリ上のDocument | Import自体はDocumentを書き込まない。保存は通常Editor経由 |
| 新規Document | newDungeon | メモリ上の新規ID | 保存は通常Editor経由 |
| 部屋複製・Undo/Redo | dungeonStore | メモリ上のDocument | 永続化は通常Editor経由。Document複製UIはない |
| 汎用save / saveAll / delete | dungeonRepository | 全体 / batch / 削除 | 製品画面からの呼出なし。無条件put / bulkPut / delete契約にも対処が必要 |
| Migration・旧Document補完 | DungeonDB / assertDungeonDocument | DB Schema / 読込時の補完 | DB v7。競合Metadataなし |

出版・Exportは保存済みMarkdownの読取のみ。Piece削除はDocument参照を読むが書き込まない。メインEditorのAuto Save、既存DocumentへのGeneration Apply、サーバー同期は存在しない。

## 仮説と結果

| ID | 仮説 | 検証・結果 |
|---|---|---|
| H1 | 古い構造Snapshotの無条件更新が原因 | 再現済み。transaction内でも期待Revisionの比較がないため防止できない |
| H2 | Markdown部分保存だけで他構造も失う | 通常のMarkdown updateは構造を変更しない。構造とは別に、同一本文の二重編集を無条件上書きできる |
| H3 | Window通知を増やせば防止できる | 不採用。現行通知は本文を送るが、欠落・順序逆転・同時保存に対する原子性がない |
| H4 | updatedAtで安全に判定できる | 不採用。同時刻・名前変更時刻未更新・外部由来時刻のため独立Tokenが必要 |
| H5 | 生成Applyも無条件上書きする | 不成立。既存のcreate-onlyと内容一致判定が保護する。原子性・冪等性を維持する |
| H6 | Storeが保存完了で追加編集を失う | メイン側は現時点で保存結果をStoreへ適用しないがDirty契約もない。導入時に巻戻しを防ぐテストが必要。Markdown側は重複保存と古い非同期結果を制御する必要がある |

## 根本原因と修正境界

読込状態に対応する永続化Revisionを保持せず、Repositoryが無条件更新を受け付ける。transactionの有無だけでは古いSnapshotを識別できない。構造保存、同一Markdown保存、削除後の更新が対象である。Repositoryの原子的な比較更新、新規作成と更新の分離、編集セッション側の保存基準・非同期結果・競合状態の管理を修正範囲とする。

採用方針はDocument単位のOpaque Revision TokenとCAS。MetadataはDomain Documentから分離し、全体・部分保存とも古いRevisionを拒否する。異なるフィールドの自動Mergeは行わず、競合時に最新保存内容とローカル編集をそれぞれ保持する。詳細な契約・代替案・Migration・検証は実装とADRへ追記する。

## 追加調査と実装への反映

修正commitは`eafa189`（Repository/DB）と`5f81e30`（Application/UI）。当初のMetadata store追加だけでは、旧版Dexieが新版DBを再接続しCASを迂回できることが分かった。旧物理storeを廃止して正本を移し、さらに旧版のSchema repairが旧storeを再作成する実挙動もテストした。旧画面の書込を必ず拒否できるとは報告せず、新版正本へ影響しないことを確認した。

修正前のred testは欠けたAPIやMockによる失敗ではない。修正後は読込時RevisionをA/Bの編集へ明示的に関連付け、Bの拒否とAの保存内容・Revision不変を検証する。従来の直列serializationテストには各操作の期待Revisionを追加し、旧DB版の期待値を8へ更新した。競合テストでは保存直前の最新Tokenへ付け替えない。旧audit probeも現行契約を使い、競合を実測して返す。

## 実践ケースとSkill候補

リポジトリに`.agents/skills`、`.codex/skills`の既存管理基盤はない。本件は事例記録を成果物とし、汎用Skillは作成しない。一事例だけで再利用性を断定しない。

| 候補 | 実際に有効だった手順 | 再利用前の課題 |
|---|---|---|
| bug-investigation | 元Findingとcommit固定、保存順序を制御した最小再現、仮説と不成立理由、製品修正前のred test | DB以外の不具合でも再現・根拠の粒度が適切か検証 |
| bug-fix | 確定原因から契約・回帰を先行、最小の実装、UIの編集保護、互換性/Golden/文書を同時検証 | 性能やUIのみの不具合へ過剰な手順を要求しない |
| data-integrity-investigation | 全書込経路と作成/更新/削除の区別、二接続の実DB、compare/writeの同一transaction、ABA、upgrade rollback、旧writer評価 | Dexie固有のrepairを一般的DB挙動と混同しない。HTTP条件付き更新等でも評価 |
| concurrency-investigation | 単一instanceのMutexに依存しない再現、single flightとepochを別に検証、通知を欠落させたE2E | 汎用ロックSkillにせず上記の観点として蓄積 |
| regression-investigation | 旧期待値の意味を区別、必要な契約変更だけ適応、Goldenと品質Baselineの無断更新をしない | 別の原因・失敗パターンで同件数置換や検出力を再確認 |

プロジェクト固有情報はStore/DB/store名/JSON版、永続化固有情報はCAS/commit/ABA/upgrade、汎用手順は再現・仮説・反証・最小修正・独立回帰である。全コードの再監査や2,950件の一括修正は不要だった。専用解析は型/Lint・依存・Coverage・SASTを使い、コード読解と実行証拠で判断した。次回は異なる不具合を通して、調査と修正の責務分離が有効かを追加検証する。
