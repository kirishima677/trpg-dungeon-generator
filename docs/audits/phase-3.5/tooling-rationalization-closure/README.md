# Phase 3.5-08-C2-03 / C3-03 設備合理化の最終判断

開始点はH2のPR #51マージ後 `623cb68fc6a0ee7ca9480da321c97be8fc967970`。H2最終 `f19b101` とツリーが一致。 [masterの必須CI全7ジョブ](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/47046195423)・[H2最終CI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/47042492826) を確認した。

| 候補 | 最終判断 |
|---|---|
| D1 Worker補助走査 | **Retain**。共有案は2→1回、依存2本の中央値で約0.12秒の差。増える状態・責務に見合う効果が小さい |
| R1 CSV・DOT・Matrix | **Hold**。派生出力は復元できる。外部読者と代替の運用が未確認 |
| P1 c8 | **Hold**。隔離でCoverage一致。構成Fingerprint不一致で既存Baseline比較を拒否。適用は個別承認が必要 |
| H2 / H3 / P2 | 現行の個別監査、Golden、Coverage、比較、必須検査と独立検証を維持 |
| AUDIT-018 / C-S | 文書検査は変更契機まで保留。全面的な構造再編は不採用 |

本工程の差分は判断・終結・運用の文書と小さい計測記録。実装変更と追加純削減は0。08-B以降のH1/H2の純削減は660 SLOC、5ファイル、4 npm入口、Adjusted CC 35、内部Runtime依存6組。既存のBaseline、Golden、Evidenceと選択的縮退の成果を保護した。[候補の根拠](candidate-decisions.md)・[計測と検証](comparison-and-verification.md)

| 項目 | 評価 |
|---|---|
| マージ | **B · Merge with Follow-up** |
| 設備合理化 | **Established**。H1・H2の削減、残存候補の採否と再評価条件を記録 |
| 設備再適格性 | **Established**。既存の必須・任意検査、独立した正負例、Evidenceの失敗伝播を確認 |
| 運用効率 | **Acceptable**。日常・PR・必要時のFull Auditを既存入口で運用。D1の局所的な時間差だけで全ゲートの速度改善を判断しない |
| Phase 3.5終結 | **Ready for Closure with Follow-up** |
| Phase 4移行 | **B · Ready with Follow-up** |

AUDIT-015 Fixed、016 Addressed、017 Partial、018 Open。現行契約内の回帰、既存制約、未計測の製品リスクを引き継ぐ。人による最終判断はPRマージ、正式終結、Phase 4移行と残存リスクの扱い。P1を後日進める場合の構成変更、R1に対する外部用途確認は別の判断となる。

文書はUpdated。既存の契約・Baseline・判定を継承するため、新規ADRはNot Applicable。差分を戻す場合は通常のGit revertを利用する。

[Phase 3.5全体の成果](closure-assessment.md)・[Phase 4引継ぎ](phase-4-handover.md)・[ADR-0023](../../../adr/0023-quality-evidence-contract.md)
