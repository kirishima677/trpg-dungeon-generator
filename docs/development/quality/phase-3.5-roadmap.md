# Phase 3.5の改訂計画

Phase 3.5-02で品質基盤を先行する利用者の仕様に合わせた計画です。既存Finding IDと過去測定値を変更しません。[以前の詳細案](../../audits/phase-3.5/refactoring-roadmap.md)は旧番号の案として保持します。

| 新工程 | 内容 | 旧工程との対応 | 対象と完了条件 |
|---|---|---|---|
| 3.5-01 | 構造監査・定量分析 | 実施済み | 元commitの基準を履歴として保持 |
| 3.5-02 | 静的解析・CI・Coverage・ADR・文書 | 旧05の品質基盤部分を先行 | 検出fixture、正確な分母、失敗を隠さないgate、再実行手順 |
| 3.5-03 | Lost Update独立修正 | 旧03のAUDIT-001 | [実装・検証記録](../../audits/phase-3.5/lost-update-results.md)。原子的CAS、未保存編集保護、Markdown/Apply分離の回帰 |
| 3.5-04 | Domain・Generator整理 | 旧02 | [実装・前後比較](../../audits/phase-3.5/domain-refactor-results.md)。AUDIT-002を責務分離、008は個別評価を継続。診断順・Work・乱数・独立Validatorを維持 |
| 3.5-05 | Application・Repository整理 | 旧03の責務整理部分 | [実装・比較と判定B](../../audits/phase-3.5/application-refactor/results.md)。保存補完/会計/readonly権限、保存/互換性/rollback維持、F2部分対応 |
| 3.5-06 | React・Store・Worker整理 | 旧04 | [結果と判定B](../../audits/phase-3.5/react-worker/results.md)。003/014を改善、004/013は評価・追跡、公開分離を回帰 |
| 3.5-07 | Test・Fixture・Tooling整理 | 旧05の残り | [検証結果](../../audits/phase-3.5/tooling-refactor/results.md)。F1・Report/CI証拠・解析Goldenを検証、既存型を6件解消。F2の順序保証等は追跡 |
| 3.5-08 | 全体回帰・定量比較 | 旧06 | [最終評価と判定B](../../audits/phase-3.5/final-assessment/README.md)。105 Golden、3エンジン、同条件比較、残存リスク |
| 3.5-08-A | 品質管理設備の構造監査 | 08補足 | [監査結果](../../audits/phase-3.5/tooling-complexity-review/README.md)。範囲をそろえた工程比較、証拠と保守上の負担、限定改善案 |
| 3.5-08-B | 設備の限定的な簡素化と再適格性確認 | 08-Aの後続 | [実装と検証](../../audits/phase-3.5/tooling-simplification/README.md)。AUDIT-015を修正、016を限定整理。017は部分対応、018は今後の変更時に再評価。 |
| 3.5-08-C1 | 設備の必要性再評価 | 08-Bの後続 | [評価Bと縮退候補](../../audits/phase-3.5/tooling-rationalization/README.md)。履歴再生、代替比較、実行費用、要求と検査の対応を記録 |
| 3.5-08-C2-01 / C3-01 | H1退役と同工程の再適格性確認 | 個別承認済み | [H1退役と再適格性](../../audits/phase-3.5/tooling-retirement-h1/README.md)。固定Ref・旧Coverage・保存probeの再現、現行回帰と証拠を検証 |
| 3.5-08-C2-02 / C3-02 | H2の段階的縮退と再適格性確認 | 個別承認済み | [H2縮退と再適格性](../../audits/phase-3.5/tooling-retirement-h2/README.md)。個別CLI、初期履歴の再現、現行の独立監査を確認 |
| 3.5-08-C2-03 / C3-03 | D1・R1・P1の最終判断と再適格性 | 評価済み・正式終結は利用者判断 | [終結評価](../../audits/phase-3.5/tooling-rationalization-closure/README.md)。D1は現行維持、R1とP1は保留、残存事項を引継ぎ |
| Phase 4 | 実用評価・UX・Library | B · Ready with Follow-up・移行は利用者判断 | [品質方針と残存リスク](../../audits/phase-3.5/tooling-rationalization-closure/phase-4-handover.md)。現行上限内から進め、対象境界の変更時に再評価 |

Phase 4-01/02の生成画面と配布サンプルは[使い方](../../generation/quick-start.md)と[検証記録](../../generation/generation-ux-verification.md)を参照してください。Phase 4-03で共通素材とテーマ別の[Content Pack](../../content-packs/README.md)を提供しました。配布・Importの[検証記録](../../content-packs/verification.md)に実測値と次工程への引継ぎをまとめています。

AUDIT-001は新Phase 3.5-03でDocument CAS、原子的transaction、別Window、Markdown部分保存、競合通知、再試行、未保存編集の保護を実装しました。[対応状態](../../audits/phase-3.5/finding-status.md)と回帰結果を確認してから3.5-04へ進みます。

後続工程では`quality:gate`、必要な個別解析、Before/After、関連ADR、Documentation Policyを使います。Generatorの意味が変わった差をrefactorとして隠さず、Coverageの率だけを上げるための無意味なテストや期待値の自動更新を行いません。

Phase 3.5-04-Aは[複雑度・構造の独立評価](../../audits/phase-3.5/domain-refactor-review/complexity-review.md)と[判定Bの根拠](../../audits/phase-3.5/domain-refactor-review/merge-assessment.md)を追加しました。AUDIT-002-F1（未到達拒否経路）は3.5-07、F2（分散したphase契約）は3.5-05/07へ追跡します。追加リファクタリングはこの分析に含めません。

Phase 3.5-05はF2のreadonly読取境界を部分対応した。phase順/内部importとF1は07で引き続き評価する。[Skillと計測設備](../../audits/phase-3.5/application-refactor/reproduction.md)は初期版で、全変更への全量監査や新しいfail条件にはしない。UI/Store/Workerは06のまま。
