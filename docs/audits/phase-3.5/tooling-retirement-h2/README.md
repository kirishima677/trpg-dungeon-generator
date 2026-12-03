# Phase 3.5-08-C2-02 / C3-02 旧AST解析設備H2の縮退

開始点はH1のPR #50マージ後の `b4a359a41b397b643f9af05e5fec51c8f160ac06`。[masterの必須CI全7ジョブ](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/47015649986) が成功した。同じツリーのH1作業末尾で個別解析と必須CIも確認済み。[H1最終CI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/47001553506)

- **実行経路の分離**　`analyze:all` と共通Runnerを使う `audit:full` から `custom-audit` の子process起動を外した。現行の旧ASTは `npm run audit:codebase` から必要時に実行する。統合レポートのTool一覧は実行済みToolのみ。旧一括Reportと新一括Reportでは比較scopeが異なる。
- **物理退役**　初期工程の履歴集計を担う `scripts/audit/history.ts` と `analyze.ts` の専用呼出を削除した。保存済み `history.json` と当時の測定器は履歴から再生できる。現行のCLIは静的6出力を維持する。npm入口の増減は0。
- **維持・保留**　`analyze.ts` の主要部分、`lexical.ts`、`duplicates.ts`、`functionMetrics.ts` は通常の独立テスト・静的計測定義・旧JSON比較に使う。標準Toolの現行設定ではWorker URL・資産や旧分母を同等に置き換える根拠が不足している。独立検証や計測定義を置き換える判断は保留とした。

内部利用はES Module、npm、子process、Workflow、型・Lint、通常・設備テスト、Fixture、Golden、Baseline、Report比較、Benchmark、運用資料、ADR・Skillを確認。旧 `history.json` の保存結果と検証は初期監査用で、現行の自動読取りは見つからなかった。外部の手動利用やCI Artifactの個別読者は未確認。旧CLIが生成したファイルを継続利用する場合は、固定Refへ移行する。旧キャッシュに残るファイルは元の実行の証拠として扱い、現在の実行の証拠は新規出力先と現在の統合Reportで照合する。

| 項目 | 評価 |
|---|---|
| マージ | B · Merge with Follow-up。外部の旧一括Tool一覧・履歴出力への依存は確認範囲外 |
| 設備縮退 | Established。任意一括からの分離と、初期履歴集計の物理退役を個別に実測 |
| 独立監査能力 | Maintained。個別CLI、既存の通常テスト7件、代表正負例を保護 |
| 設備再適格性 | Established。必須回帰、Evidence契約、旧JSON読取りと固定Refでの同値を確認。最終CIはcommit checksを照合 |
| 運用効率 | Maintained。旧CLIの一括起動を1回省いた。wall timeの単発値から恒常的な短縮は判断しない |
| Phase 4移行 | B · Ready with Follow-up。既存の大規模候補・資源境界の追跡を継続 |

## 引継ぎとRollback

H3のGolden、Bundle、Coverage、比較の入口は現行利用を確認した。D1のWorker補助、R1の派生出力、P1の `c8`、AUDIT-018の文書検査に、今回の削除から直ちに不要になる依存は確認されなかった。C-Sの横断再編は残存するHotspotと利用者の証拠を基に別途判断する。AUDIT-015 Fixed、016 Addressed、017 Partial、018 Openを引き継ぐ。

必須検査、独立性、再現性または外部利用に重大な影響が確認された場合は、対象コミットをGitでrevertし、該当の旧CLI出力と完全ゲートを再検証する。一括実行だけを戻す場合は分離のコミットを、旧履歴出力を戻す場合は履歴退役のコミットを選び、対応する運用記載も戻す。全体を戻す場合はPR単位のrevertを使う。

[利用関係と7件の独立検証](capabilities.md)・[固定Refの再現](history.md)・[前後計測と検証](verification.md)・[ADR-0023](../../../adr/0023-quality-evidence-contract.md)
