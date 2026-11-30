# Quality tooling

入口は[品質管理ガイド](../../docs/development/quality/README.md)です。

- core: Tool状態、fingerprint、多重度付き差分、レポート。
- adapters / analyses: 専用Toolとnative出力、LOC、Coverage、Bundle、Security。
- run: 同じ必須groupをローカルとCIで実行。未知/失敗を成功へ変えない。
- documents / workflows: Markdown、リンク、明示Symbol、Mermaid、ADR、Workflow。
- coverage-register / coverage: 元TS/TSXへ計測counterを挿入し、全Sourceをfile単位でmerge。
- verify-tools: 隔離した正例/負例。`--mandatory`は軽量な必須検出のみ。
- core.test: identity置換、行移動、literal、設定差、状態、SCC、CSV等の独立期待値。

出力はignored cache、明示Baselineは`reports/quality/baseline`です。外部CLIは専用install scriptと利用条件を確認してください。実ユーザーDBを操作する処理はありません。
