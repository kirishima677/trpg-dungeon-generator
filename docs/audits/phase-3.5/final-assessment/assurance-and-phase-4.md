# Assurance Case・Finding・Phase 4引継ぎ

本資料は08時点の製品評価です。設備縮退後の終結判断と継続運用は [C2-03 / C3-03のPhase 4引継ぎ](../tooling-rationalization-closure/phase-4-handover.md) を参照してください。

対象は[最終製品Ref](../../../../reports/quality/final-assessment/refs.json)。Establishedは表の適用範囲で成立、Partialは追加の証拠や統制が必要な状態。製品の全入力・全環境への保証や認証は扱わない。

## Assurance Case

| Claim | Argument | Evidence | Limitation | Status |
|---|---|---|---|---|
| C1 既存Generation契約 | fixed seedを再実行し、独立Validatorへ不正Planを渡す | 決定的な105 Golden、互換性129、独立Oracle、F1の診断・Work | 新しいSchema、未指定入力への外挿は別評価 | Established |
| C2 既知の保存消失経路 | 更新と削除時に同一transaction内で期待revisionを確認する | 決定的なRepository試験、3エンジンのIndexedDB/Markdown/移行E2E、ADR-0019 | 端末間同期や自動マージは契約範囲外 | Established |
| C3 GM/Player分離 | Player projectionと公開アダプタのsentinel漏れを検出する | 独立投影のテスト、実Workerのrich Recipe、DOM/SVG/Markdown/ZIPの確認 | 新規出力とfieldは都度追加検証 | Established |
| C4 構造的複雑性の説明 | 同じ構文規則でimmutable blobsを計測し、主要抽出の依存と責務を追跡 | 構造実測・座標再現、04-A/05/06のコードレビューとlineage、07の曖昧性fixture | 一般semantic lineage、全実行時call graph、保守費用の実測は未評価 | Partial |
| C5 Workerと主要Resource | 実Jobの開始・進捗・終了に加え、cycle後の状態とheapを観測 | 実Browser、ストアの取消試験、32起動/終了、別窓反復、direct Worker CDP | 稼働中peak・長期保持・全端末の即時解放は未評価 | Partial |
| C6 設備の検出能力 | 正負例と既知の変異に対するfingerprint、診断、検出結果を照合 | 全19 Fixture、設備Unit、Micro/Historical Golden、隔離変異の失敗 | 既知の観点に限定。一般的な意味判定器は未実装 | Established |
| C7 設備失敗の伝播 | 終了理由と欠落を検査し、集約時に必須groupと証拠を要求 | 失敗/timeout/signal/欠損の実プロセス、Reportの欠落・古いGoldenの負対照、GitHub CI | 全OS故障・GitHub上の破壊的障害注入は未実施 | Established |
| C8 開発時の設計知識 | 仕様取得、契約と所有権、該当検査、ADRをたどれる | README、Module CatalogとADR、変更ガイド、07と08の再現、docs:check | 開発者交代時の独立作業時間と判断の一致率は未計測 | Established |

証拠の区分は表のとおり。設計判断の記録は[ADR-0019〜0023の索引](../../../adr/README.md)、実行とfixtureは[再現手順](reproduction.md)、数値は[検証記録](../../../../reports/quality/final-assessment/verification.json)と[Runtime](runtime.md)で参照できる。

## Findingの最終評価

元の重要度と確信度を[初期Finding](../findings.md)に保存する。現在状態は対象の範囲と残りの判断を示す。

| ID | 元重要度 | 最終状態と証拠 | 残り |
|---|---|---|---|
| AUDIT-001 | High | Fixed。CAS、transaction、旧writer隔離。実IndexedDB・Markdown・v7→v8の回帰 | 同期や自動mergeは契約変更 |
| AUDIT-002 | Medium | Addressed（重点2関数）。責務分離と独立性、順序・診断・Workは現行のGoldenで一致 | 拡張時にphase契約、分割の結合を再評価 |
| AUDIT-002-F1 | Medium | Resolved（指摘された経路）。Encounter/Optional drawの4拒否、Entry欠落2件、Skip理由3件。最初の診断とWorkを固定し、最終のNodeとCoverageで到達 | 新規拒否と全Validatorの網羅は別。07の6負対照が陰性結果を検出 |
| AUDIT-002-F2 | Low | Partially Addressed。完了後の入力はreadonly、writerとreadersの型契約を検証 | phase順、深い不変性・内部importの完全強制は残る |
| AUDIT-003 | Medium | Addressed。設定変更はcommit、進捗だけで設定commit 0、Work表示は更新 | 本番ブラウザ全体の描画とcommit費用は未測定 |
| AUDIT-004 | Medium | Partially Addressed。実40室、合成Catalogで約19 MBの候補を再検証し、予算停止後の再試行・保存も確認 | 100・200室の有効候補と低メモリ・長期の負荷 |
| AUDIT-005 | Medium | Addressed（Node authored）。Istanbul元TS/TSXの分母、F1 branch、未実行ファイルも確認 | BrowserのCoverage統合 |
| AUDIT-006 | Medium | Addressed。CI 6 group＋集約、必須証拠検査と負対照 | 設備の版更新、Repository設定更新時は再評価 |
| AUDIT-007 | Medium | Partially Addressed。製品型0、全体型59→53、test/tool/e2eの診断を取得 | 既存53件。strict probeは任意 |
| AUDIT-008 | Low | Evaluated / Open。Knip 377候補、旧connector helperと依存候補を07で確認 | 公開型、動的入口、CLI、設計上残す参照を削除時に再調査 |
| AUDIT-009 | Low | Partially Addressed。現行Architecture、ADR、品質運用への導線を整備 | 初期Model例などREADME内の歴史的記述を追跡 |
| AUDIT-010 | Info | Observed。型のみSCC 2→2、製品runtime SCC 0→0 | 型barrelや動的入口を変更する際に再計測 |
| AUDIT-011 | Info | Observed。固定100の84成功・16失敗と規模試験のWork停止を保持 | 生成方式や予算変更は別評価 |
| AUDIT-012 | Info | Accepted design constraint。Validator/Oracle、GM/Playerの独立を維持。jscpdで候補を観測 | 重複削除では独立性を改めて立証 |
| AUDIT-013 | Medium | Partially Addressed。32 MiBの構造境界、約19 MBの実Worker復元を確認 | 有効結果の32 MiB近傍、Chrome以外での負荷と拒否後の状態 |
| AUDIT-014 | Medium | Addressed for repeated opens。次回openでclosed登録を掃除し、短い反復でheapを再現 | 最後のclosed参照の即時解放、retaining pathと長時間 |

機械可読の分類と審査条件は[decision.json](../../../../reports/quality/final-assessment/decision.json)を参照。元FindingのOpenを一括で閉じず、今回の結果を[対応状態](../finding-status.md)へ追記した。

## 残存リスク

全行の担当者は **Unassigned**。優先は該当領域を変更する場合の再評価順。利用者または保守者の受容記録は未取得。

| ID / 優先 | 影響 / Finding | 現行の統制と証拠 | 再評価Trigger | 状態 |
|---|---|---|---|---|
| R01 / 高 | phase順の変更による診断、Work、独立性の変化（F2） | facade、readonly、負操作型テスト、50 + 16ケース、F1、Golden | phase追加、内部import、Validator再編 | Partially Controlled |
| R02 / 中 | Test/E2Eの型診断が欠陥を隠す（007） | 製品型検査と例外identityの比較。既存53件を明示 | TS更新、対象ファイル変更 | Partially Controlled |
| R03 / 低 | 旧APIや動的入口の誤削除（008・009） | Knip/依存資料と、公開型・CLIを含む手動分類 | 削除や移植、公開契約の更新 | Partially Controlled |
| R04 / 中 | 関数の対応誤認・Reportの欠損を成功として扱う（006） | 座標・Git・14手動lineage、必須属性と異常の負対照 | parser、Report schema、比較方式、CIの変更 | Partially Controlled |
| R05 / 中 | Browserにしかない分岐の計測漏れ（005） | Node元TS/TSX、3ブラウザE2E | Coverage統合、Browser対応の追加 | Partially Controlled |
| R06 / 高 | 大規模候補の失敗・停止・入力の重さ（004・011） | Work上限、候補保持、40室/100・200室停止の回帰 | 100室以上の実生成、Geometry、Entity数・Catalog上限変更 | Partially Controlled |
| R07 / 高 | 32 MiB近傍の引き継ぎと長いMain処理（013） | 構造/サイズ拒否、既存上限、合成Catalogの約19 MBで復元 | Worker protocol、32 MiBやSnapshot上限の変更 | Partially Controlled |
| R08 / 中 | Workerが稼働中に保持するheapやpeak（004・013） | 起動近傍のCDP計測と終了の個別ログ | Workerプール化、取消の順序変更、結果の大型化 | Undetermined |
| R09 / 中 | E2E外のエンジン/配布版の環境差（004・014） | Playwright各7件。CI既定Chromium | 対応ブラウザの拡大、Safariやモバイルでの公開 | Partially Controlled |
| R10 / 中 | 最後のclosed窓参照と長時間の蓄積（014） | 次回openで閉じた登録を掃除。10回反復とページ数・GC後JS heap | Close時の設計変更、開窓頻度増、印刷/編集反復の拡大 | Partially Controlled |
| R11 / 高 | CAS・旧writer隔離・公開境界の退行（001・012） | 実IndexedDB、Validator/Oracle、Player sentinel、ADR | DB移行、Repository transaction、公開field追加 | Controlled |

## Phase 4の進め方

**現行上限と既存契約を保つ変更から開始できる。** CASの破壊、GM/Player漏洩、根拠のないGolden差、独立検証の破壊、再現性の破綻、管理不能なWorker停止や再現する重大リーク、必須gateの誤成功が見つかった場合は移行判定を見直す。既存の証拠で未評価の容量・対応環境を拡張する変更は、以下の追加検証を実施してから判断する。

1. 要求と対象範囲を確認し、[Architecture](../../../architecture/README.md)、[Module Catalog](../../../architecture/module-catalog.md)、[Change Guide](../../../architecture/change-guide.md)から契約、状態の所有者、永続化、公開/非公開の境界を特定する。仕様の不足は既存製品・決定記録と照合し、判断を要する差を見える状態にする。
2. 変更種別をPRに記録する。通常機能・文書・局所修正はLevel 1を起点とし、対象testと既存の必須回帰を実行する。構造・契約・所有権が変わる場合はLevel 2で依存、分布、責務の移動、該当Runtimeを比較する。Persistence・Generator・公開・Lifecycle・設備などで影響が重大、または指標の悪化が説明できない場合はLevel 3で独立評価、追加計測、負対照、残存リスクの受容を追加する。[変更分析手順](../../../../.agents/skills/complexity-change-analysis/SKILL.md)
3. Golden、Baseline、設備を変更するときは旧値と意図した差、その観測条件、影響、承認者を記録する。製品Goldenと解析Goldenの出典をそれぞれ追跡する。少なくとも正常/異常・欠損、境界、同じRefの再現を該当設備で見直す。Schema、判断基準、計測定義が変わる場合は適合する既存ADRを再評価する。[基準管理](../../../development/quality/baseline-management.md)
4. Findingは既存ID、影響、再評価Triggerと証拠のrefを保つ。定期レビューと節目の監査は、前回から変更したModuleとリスクから始める。軽微な変更は `quality:fast`、PR前は `quality:gate`、追加解析は該当範囲。生のCodeQL DB、Coverage HTML、巨大な一時候補はキャッシュに保存し、必要な小さい証拠をGitへ置く。[品質コマンド](../../../development/quality/command-reference.md)

### 次の変更を想定した確認箇所

| 変更例 | 所有・影響範囲 | 最初に確認する証拠と再評価 |
|---|---|---|
| Optional Encounterの制約追加 | preflight、独立Validator、Generator。候補順とWorkの境界 | 04-Aの分割表から対応フェーズを確認。F1のfirst error/tickに加え、独立OracleとGoldenで意図した差を確認 |
| 保存形式や保存タイミングの変更 | Repositoryがrevisionとtransactionを所有。編集セッションは未保存状態を保持 | 05の仮想変更例、ADR-0019、通知なし競合、旧writer、実Windowとコピー分岐 |
| 大型候補、再試行UIの拡張 | Job identityとWorker解放が先、Mainが復元して候補採用、ApplyがDocumentを保存 | R06〜R10の境界。正当な大容量候補、長いタスク、失敗・取消後の再操作、再検証と反復メモリ |
| 誤診断の抑制や新しいTool | 設備責務、既存identity、必須証拠の集約 | Micro/Historical Goldenを再実行し、positive/negative、欠落・timeout、versionと範囲を確認 |

### 利用者が判断する項目

- 現行のWork・候補容量・対応環境を前提に、未計測の上限近傍と長時間を継続課題として受容するか。
- Phase 4の変更計画に応じ、F2、実大規模候補と転送、Firefox/WebKitの資源・配布版の対応について優先度と担当を決める。
- 評価PRの最終差分と最新CIを確認し、Phase 3.5のマージとPhase 4への移行をそれぞれ判断する。
