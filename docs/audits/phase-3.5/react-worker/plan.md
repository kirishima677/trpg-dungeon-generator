# Phase 3.5-06の開始点と変更対象

開始点はPR #43マージ済みのmaster `055c639`。変更前に `quality:fast`、全 `quality:gate`、`analyze:all`、同一Refの `analyze:complexity` を取得。同じ本番ビルドで操作を反復し、比較条件を記録する。ADR-0011、0019、0020、0021、既存の保存・構造評価とFindingを参照した。

| 対象 | 現状の根拠 | 変更・検証 |
|---|---|---|
| AUDIT-003 | GenerationWorkspaceとSettingsが全Store購読。進捗更新時に設定・Recipe・候補・Previewも再評価 | 生成操作・進捗を表示責務で分け、既存useShallowと単一値selectorを使用。実Reactのcommitと進捗DOM、Basic/Advanced、Player、実Workerで確認 |
| AUDIT-014 | 生成Documentごとに別名のWindowProxyをMapに登録。閉じた別名が残る | 次のopenでclosedを掃除。既存Windowへのfocusを保持し、登録解放と実ブラウザでの再オープンを検証 |
| AUDIT-004 | 200部屋FixtureのPreviewは既測定。実際の候補のMain側復元・保存は別経路 | 実候補の復元・保存を反復して測る。大規模な有効Worker候補に届かなければ範囲を明記し、独立検証を保持 |
| AUDIT-013 | Recipeと転送全体に32 MiBの上限 | 受信契約を再評価。容量変更は別仕様。既存の転送拒否・候補保持と決定性を確認 |
| AUDIT-001・002-F1/F2 | 保存競合・順序・読取権限の既存契約 | 実IndexedDB・Golden・既存テストで回帰。F1/F2の残課題を追跡 |

Workerの全経路とStoreの処理順を調べ、成立している所有境界を維持する。Profile/Editor/Publishingの別Store統合、現状の公開投影、恒常的なタイマーの追加は対象としない。静的比較のLevel 2に、今回求められた反復計測・仮想変更・マージ評価を加える。
