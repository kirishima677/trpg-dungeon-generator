# Phase 3.5 Finding対応状態

過去の[Finding原文](findings.md)と[機械可読監査](../../../reports/audit/findings.json)は、その時点の結果として保持する。

## AUDIT-001

- Status: Fixed / 最終回帰結果は[完了記録](lost-update-results.md)を参照。
- 修正commit: `eafa189`（Repository・DB v8）、`5f81e30`（編集保護・UI）。追加検証は後続commit。
- 根本原因: 通常構造保存とMarkdownに期待Revisionがなく、古いSnapshotを無条件に更新できた。
- 修正: Repositoryの原子的CAS、新規/更新/削除の分離、Domain外Token、旧writer隔離、保存中追加編集・古い非同期結果の保護。
- 関連ADR: [ADR-0019](../../adr/0019-document-optimistic-concurrency.md)。
- 回帰: [Repository](../../../tests/dungeonConcurrency.test.ts)、[Migration](../../../tests/dungeonMigration.test.ts)、[Session](../../../tests/editingSession.test.ts)、[UI](../../../tests/dungeonSaveUi.test.ts)、[実ブラウザ](../../../e2e/persistence.spec.ts)。
- 残存制約: 異なるFieldも自動Mergeしない。旧コードは旧storeを再作成して保存できるが、新版正本へ影響しない。旧画面の原稿はExportして回収する。端末間同期・汎用履歴・Merge Editorは対象外。

他Findingの一括修正は行っていない。初回品質BaselineやGoldenは変更しない。

## AUDIT-002

- Status: Addressed（重点2関数の責務分離）。
- 対応commit: `c908212`（preflight）、`4102817`（独立Encounter Validator）。
- 対応Module: 公開facadeと責務別の内部module。[現行構造](../../architecture/generation/ordered-validation.md)。
- 改善内容: 順序付きphase、有限Recordの網羅性、既存guardで確認済みのnullable参照を型で追跡。Generatorへ検証判定を共通化しない。
- 検証: 関連テスト、50 Characterizationケース、各変更後の105 Golden、最終品質ゲートと前後比較は[完了記録](domain-refactor-results.md)。
- 関連ADR: [ADR-0020](../../adr/0020-ordered-independent-validation.md)。
- 残存制約: 必要条件の数そのものは減らさず、Room候補等には複雑度が残る。全Domainの一括整理や入力意味の変更はしない。

AUDIT-008の未使用候補は評価したが、削除効果・旧案内/APIの確認・対象境界を考慮して本工程では削除しない。runtime依存、独立Validator/Oracle/Projectionの意図的な重複も維持する。

### Phase 3.5-04-Aの追加評価と後続

[独立評価](domain-refactor-review/complexity-review.md)はB: Merge with Follow-up。AUDIT-002の重点2関数は分離済みだが、条件総量の削減とは扱わない。PreflightのCognitive合計157→161、Validator群137→113。以下は分析による追跡項目で、今回は実装していない。

| ID / 状態 | 根拠・影響 | 後続 |
|---|---|---|
| AUDIT-002-F1 / Open / Medium / Confirmed | drawの4つの拒否ifやEntry欠落/Skip理由の一部が未到達。旧実装にもある検証gap。矛盾Characterizationが前段で拒否されるため、後段検査の検証になっていない | 3.5-07。対象の拒否へ到達する改変Planとfirst-error/tickを検討 |
| AUDIT-002-F2 / Partially Addressed / Low / Confirmed contract limitation | 抽出helperのphase順とmutable Map/Setの前提を型/内部import Ruleでは強制しない。元のlocal順序依存がfileを跨ぐ費用 | 3.5-05/07。readonly入力/限定bundle/内部境界の必要性を評価。新たなRuntime拒否やgeneric化を先行しない |

新規の確認済み製品不具合やマージ前の製品修正必須事項は確認されなかった。実装には別途承認が必要。[判定根拠と残存リスク](domain-refactor-review/merge-assessment.md)を参照。

### Phase 3.5-05の所有権・保存境界評価

[実装・前後比較](application-refactor/results.md)と[ADR-0021](../../adr/0021-readonly-state-ownership.md)でF2の読取権限を局所改善した。完了Map/SetはReadonlyMap/ReadonlySet、producerのWriter bundleだけmutable、Session metadataはreadonly。正例と6つの負操作のコンパイルを検証した。phase順、Map値/generic draftの深い不変性、内部import統制は完全強制しておらず、F2はPartially Addressedで3.5-07へ残す。F1の拒否経路は今回変更せずOpenを維持する。

AUDIT-001のCAS/DB v8/旧writer隔離/未保存編集保護は回帰対象として保持した。新たな確認済み製品不具合は今回見つかっていない。Library通知callbackがcommit後例外を伝える既存契約差は調査事項として記録し、一括仕様変更しない。Source Adjusted/Cognitiveは不変で、責務分離を条件数削減と呼ばない。新Tooling高CCと依存増加の説明を含め[判定B](application-refactor/merge-assessment.md)。品質/Golden Baseline変更なし。AUDIT-003/004/013/014は06、既存型59やF1/残るF2/設備候補は07で評価する。

## Phase 3.5-06のReact・Zustand・Worker評価

| Finding | 対応状態 | 証拠と追跡先 |
|---|---|---|
| AUDIT-003 | Addressed | 進捗の購読範囲と設定のcommitを改善。Runtime/静的比較を[結果](react-worker/results.md)へ記録 |
| AUDIT-014 | Addressed for repeated opens | 同名focusを維持し、次回openでclosed登録を掃除。最後のclosed参照と他ブラウザの回収は未測定 |
| AUDIT-004 | Evaluated / Open | 実7部屋候補のMain再検証・保存を反復。大規模候補復元・保持調査を3.5-08へ |
| AUDIT-013 | Evaluated / Open | 転送容量の制約と拒否の境界を確認。実上限近傍の負荷計測を残し、拡張はPhase 4の契約判断 |
| AUDIT-001、AUDIT-002-F1/F2 | Regression / Carry-forward | 保存、公開、Worker、Golden回帰。未到達拒否とphase型の残課題は3.5-07 |

[ADR-0022](../../adr/0022-generation-ui-and-popup-lifecycle.md)と[リソース台帳](../../architecture/react-state-worker.md)を参照。過去の観測条件は原報告に残す。

## Phase 3.5-07の検査設備

AUDIT-002-F1は指摘された経路についてResolved。Encounter/Optional draw 4件、Entry欠落2件、Skip理由3件の最初の診断とWorkを固定し、6つの独立変異で検出を確認した。F2はPartial。readonlyとownerの書込の型検査を維持。順序の完全保証は後続へ残す。[検証結果](tooling-refactor/results.md)

AUDIT-005はauthored Coverageの採用済み範囲と分母を確認。AUDIT-006はCIの集約条件、必須groupとReportの証拠を補強。AUDIT-007は全体型検査の既存59件中6件を修正。AUDIT-008は公開型とCLI等の候補分類、AUDIT-009は案内と歴史記録の差を評価した。[設備と前後比較](tooling-refactor/equipment.md)

## Phase 3.5-08の最終評価

[全Findingの最終状態](final-assessment/assurance-and-phase-4.md#findingの最終評価)と[残存リスク](final-assessment/assurance-and-phase-4.md#残存リスク)を参照。AUDIT-001はFixedを維持。F1は指摘対象でResolved、F2はPartially Addressed。大規模候補と転送は、有効な40室・約19 MBの候補を実Worker経由で確認し、100・200室の有効結果、32 MiB近傍の実容量、長期資源を追跡する。

## Phase 3.5-08-Aの品質設備

| ID | 状態 | 対応範囲 |
|---|---|---|
| AUDIT-015 | Open / Medium / Confirmed | 部分実行で未測定の既存FindingをResolvedと表示。08-Bで観測範囲をそろえる |
| AUDIT-016 | Open / Medium / Confirmed | 必須groupのRunner・static checker・Workflowにまたがる保守結合。実行時の誤成功は未観測 |
| AUDIT-017 | Open / Low / Confirmed | 複雑度比較・Worker補助解析の同じ入力への再処理。費用を測って優先を判断 |
| AUDIT-018 | Open / Low / Confirmed | 文書検査の責務集中。文書契約の変更時に局所化を評価 |

[Findingの証拠、発生条件と08-B案](tooling-complexity-review/improvement.md)を参照。検査契約はADR-0023、Phase 4移行はReady with Follow-upを継続する。

## Phase 3.5-08-Bの対応結果

AUDIT-015はFixed。成功・比較可能で対象パスを確認できた検査の解消だけを報告する。AUDIT-016はAddressed。選択と期待結果の契約を局所化し、静的CI検査、実行結果、集約を独立に確認する。AUDIT-017はPartial。複雑度比較のAfterを1度検証し、Worker依存の重複走査は追跡する。AUDIT-018はOpen。文書検査契約の変更時に見直す。外部Report消費側の利用状況は未確定。[変更と検証](tooling-simplification/README.md)

## Phase 3.5-08-C1の再評価

| ID | 状態 | C1の証拠と後続 |
|---|---|---|
| AUDIT-015 | Fixed | Gate実測のCSVとJSONで7列・多重度が一致。未評価と解消範囲の契約を出力候補の条件として維持 |
| AUDIT-016 | Addressed | 最新masterで6 groupと集約が成功。C2/C3でもローカル期待値とリモート集約を独立に検証 |
| AUDIT-017 | Partial | 2つの現行依存出力でWorker補助辺が一致。走査共有をD1で候補化。native runtime固有の負対照も再確認 |
| AUDIT-018 | Open | 文書検査の参照・図・ADR・CIの役割を確認。旧入口の隔離と現行の文書契約を分けて追跡 |

08-Bの300秒timeoutは今回の同一入力の直列実行では未再現。端末負荷等の時系列がなく原因は未確定。C1の候補と外部利用未確認を新たな欠陥や解消として登録しない。[評価と後続判断](tooling-rationalization/README.md)

## Phase 3.5-08-C2-01 / C3-01のH1退役

初期監査専用のH1を退役し、旧Reportと固定Refによる再現へ移行した。AUDIT-015はFixed、016はAddressed、017はPartial、018はOpen。退役対象をLintや型の解消件数へ算入しない観測範囲、必須Groupの独立検証、現行文書検査を引き継ぐ。[退役と再適格性](tooling-retirement-h1/README.md)

## Phase 3.5-08-C2-02 / C3-02のH2縮退

旧ASTの一括起動を分離し、初期の工程別履歴集計を固定Refへ移した。AUDIT-015はFixed、016はAddressed、017はPartial、018はOpen。新旧一括ReportはTool集合の差を比較不能として扱う。現行の独立依存検査、観測範囲による解消、必須Groupと文書検査を引き継ぐ。[縮退と再適格性](tooling-retirement-h2/README.md)

## Phase 3.5-08-C2-03 / C3-03の終結評価

AUDIT-015はFixed、016はAddressed。現行の観測範囲による解消と独立の必須Groupを回帰で確認した。017はPartial。D1の共有は費用対効果を測定して見送り、補助走査の費用が問題になった場合に再評価。018はOpen。文書検査契約・不具合・測定された費用に変更が生じるまで維持する。R1の外部利用は未確認、P1はFingerprintの移行を要する。[候補の判断と証拠](tooling-rationalization-closure/candidate-decisions.md)・[残存リスク](tooling-rationalization-closure/phase-4-handover.md)
