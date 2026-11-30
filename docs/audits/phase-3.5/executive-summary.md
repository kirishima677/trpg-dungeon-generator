# 監査結果の要約

対象: 基準commit `211d221`（2026-11-30）。監査で追加した資料・ツールは基準規模へ混入させません。詳細の機械可読値は[reports/audit](../../../reports/audit)を参照してください。

製品コードを変更せず、630個のGit管理ファイルの分類・AST・import graph・履歴を解析しました。実行時循環は検出せず、生成/保存/公開分離の回帰基準を取得しました。優先すべき正当性の問題は、複数Editorが同じDocumentを保存する際の古い構造による上書きです。fake IndexedDBで再現し、修正は別工程へ分離しています。

| 指標 | 基準時点の実測 |
|---|---|
| Git管理files / text / binary | 630 / 589 / 41 |
| 全tracked text Physical LOC | 136306 |
| Production files / SLOC | 348 / 36356 |
| Production TS/TSX/JS code files / 論理Module群 | 337 / 25 |
| 最大Production Module群 | Presentation / 99 files / 8523 LOC |
| Test Source SLOC | 19294 |
| Fixture Physical LOC / SLOC | 1620 / 1451 |
| Documentation Physical LOC | 7547 |
| 最大Production file | src/model/generation/profile.ts / 769 LOC |
| 最大Production function | preflightGeneration / 548 LOC |
| Production関数 CC 平均 / p95 / 最大 | 2.653 / 9 / 177 |
| Production exact token duplicate percent | 3.750% |
| Runtime-static / type-only SCC | 0 / 2 |
| 未使用export候補 | 274 |
| AST test call site / Node実行 / E2E | 887 / 1287 / 4 |
| Authored Branch Coverage | 未確定（native計測の重複分母を不採用） |
| 基準Node tests command wall time | 16.446 s |
| Production build command wall time | 3.194 s |
| main JS chunks raw / gzip | 1628766 / 529300 bytes |
| Worker raw / gzip | 345694 / 97084 bytes |
| 固定100 Seed 最終Candidate成功 / 失敗 | 84 / 16 |
| Golden比較cases | 105 |

LOCは手書き実装・データ・lock・画像を分けています。Function/Component等のAST規約と未使用候補の限界を[複雑度](complexity-duplication.md)へ記載しました。CCだけ、ファイル行数だけ、テスト件数だけで品質を判定しません。主な論理Module分類と最大ファイルは[Module Catalog](../../architecture/module-catalog.md)です。

## Findings

| Severity | Confirmed | Strong Evidence | Suspected | Not Evaluated |
|---|---|---|---|---|
| Critical | 0 | 0 | 0 | 0 |
| High | 1 | 0 | 0 | 0 |
| Medium | 5 | 3 | 0 | 0 |
| Low | 1 | 1 | 0 | 0 |
| Info | 3 | 0 | 0 | 0 |

- **AUDIT-001 High / Confirmed**: stale構造保存による先行編集の消失をfake IndexedDBで再現。現在のユーザーデータへ被害があったという報告ではありません。
- **AUDIT-002/003**: Validatorの異なる条件群、生成Workspaceの複数操作・購読責務を後続で整理する候補。
- **AUDIT-004/013**: 大規模復元と転送容量は、計測・契約整理を先行する領域。未再現の性能問題を確定不具合と呼びません。
- **AUDIT-005/006/007**: Coverageの正しい分母、CI、tests/toolsの型検査を後続の品質gate整備へ。
- **AUDIT-008/009**: 旧Helper/依存の不要候補とREADMEの過去モデル例。候補を自動削除しません。
- **AUDIT-014**: Editor用Window参照Mapの解放候補。閉じたWindow参照が蓄積する実装を確認し、保持メモリの規模は未測定。
- **AUDIT-010〜012**: 型循環、既存探索失敗、独立性のある重複は観察・保護事項です。全Findingを削減目標にしません。

[根拠・影響・工数・検証を含むFinding](findings.md) / [具体的な後続PR計画](refactoring-roadmap.md)。

## 基準と資料

基準commitは`211d2218f24e4244bb0134c2b7437443150abf3f`、Phase 3-11はPR #38でmerge済み。作業開始時のworking treeはcleanでした。schemaはDungeon JSON 1.8.0、DB v7、Recipe 1.0.0。新しいOffice形式は作成していません。

- [全体規模・言語・履歴](codebase-metrics.md)
- [依存matrix・SCC・package](dependency-analysis.md)
- [Subsystemの確認範囲](subsystem-audit.md)
- [性能と品質基準](performance-baseline.md)、[保護する不変条件](invariants-and-compatibility.md)
- [アーキテクチャ索引](../../architecture/README.md)、[再実行ツール](../../development/codebase-audit-tools.md)
- [未評価・測定限界](limitations.md)

未評価: authored source Coverage、React Profilerによる全画面計測、GC/OSの保持メモリ、Safari/Firefox、複雑な200部屋の成功保証、全入力fuzz、外部に非公開のCI設定、法的ライセンス義務判定。
