# 未評価・推定・測定上の限界

対象: `211d221`、2026-11-30。As-Isの確認と後続案を分けます。関連: [監査索引](README.md)、[Finding](findings.md)、[Architecture](../../architecture/README.md)。

| 項目 | 状態と理由 |
|---|---|
| 全コード精査 | 全tracked blobを機械解析。主要境界・高複雑度・Subsystemの手動調査であり、全行の独立レビューではない |
| LOC/comments | JSX/template/regex/CSS文字列等の字句近似あり。SLOCは命令文数ではない |
| AST Component/Hook | 命名とJSXのheuristic。実行時のReact登録数ではない |
| 複雑度 | 独自の明示CC規約。正式Cognitive Complexityは未測定。認知負荷を同名scoreへ置換しない |
| 重複 | cross-file 50-token完全一致の被覆。intra-file、短い/名前変更/意味上の重複は未計測 |
| unused | named import/entry graphの候補。reflection、computed import、外部public API、asset動的生成の完全追跡はできない |
| Coverage | Native計測は実行済み。tsx/Workerのmodule URL重複とhelperを含み、authored sourceの正式な率はnull。22の未計上source path等を記録 |
| テスト分類 | 1コマンド内のUnit/Integration/Oracleは完全に排他的分類できない。宣言siteと動的ケース数を分離 |
| E2E | Chromium/macOS arm64。Safari/Firefox/Windows/Linuxは未実行。headlessの操作時間は人の体感と同一ではない |
| UI性能 | 代表Candidateと1/10/40/100/200の固定配置を測定。全画面React Profiler、複雑な200部屋のMain復元・保存は未計測 |
| メモリ | observed heapとWorker終了は確認。forced GC/retained heap/OS回収は未計測。Window registryの影響は静的根拠 |
| 生成性能 | 既存Seed集合と代表サイズ、各1回・専用warm-upなし。失敗を除外して成功率を上げて報告しない |
| Git Phase | first-parent merge branch名に基づく。独立mergeのない工程を架空配賦しない。PR行数は現在SLOCではない |
| Packages | audit/outdatedは記録日時のregistry応答。将来の脆弱性や全入力の安全性を保証しない |
| ライセンス | lock metadata inventoryのみ。法的な義務・配布可否は評価していない |
| セキュリティ | 主要境界と既存sentinel/異常系を確認。包括的fuzzingや認証/権限監査は対象外。Player Previewはアクセス制御ではない |
| CI | Git管理下設定は未配置。外部で非公開のCI設定が存在するかは不明 |
| 図とリンク | ローカルfile targetとMermaid parserを検査。GitHubの全anchor描画やremote URL到達性は取得しない |

未測定やnullを0、問題なし、100%保証へ置き換えません。疑いのある問題はFindingのconfidenceと再現/未再現を併記しています。Office依存の文書・外部SaaSへのソース送信・依存のaudit fix・製品コード変更は行っていません。
