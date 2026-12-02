# 変更影響・簡素化案・Finding

## Findingと改善の優先順位

| ID / 優先 | Severity / Confidence | 実体、影響、契機 | 現在の統制・候補 |
|---|---|---|---|
| AUDIT-015 / P1 | Medium / Confirmed | `core.mjs report` → `evaluateGate` → `compareFindings` は全Baselineと照合する。実測の `quality:fast` で、評価済み一覧にないMarkdownlintの102件が `resolved`。ツール単位で未実行のgroup・失敗・調査Reportを読む際に解消数を誤認できる。現在のゲートの失敗条件は既存/newの判定と必須結果に基づく | `gate.complete=false` と評価済み一覧で手動判別可能。比較後のResolvedに観測可能範囲を適用し、既存/new・重大度・多重度と合否の契約を保持。未評価と測定済み0をテスト |
| AUDIT-016 / P1 | Medium / Confirmed (保守上の結合) | `run.mjs` のstage選択と必須結果ID、 `workflows.mjs` の6group、CI matrixが別管理。必須/任意やgroupの変更は複数箇所の同期が必要。現行の一致は確認済みで、実稼働の誤成功は未観測 | 独立した設定検査と実行証拠、集約は維持。既存境界の比較を一手順にして、欠損・重複・skipを否定。登録と検査の両方を同じ可変リストから生成して見落とす案は避ける |
| AUDIT-017 / P2 | Low / Confirmed (限定的な重複) | `compareComplexity` がAfterの `populations` を `summarizeComplexity` の前後で2度取得。 `dependencies(false/true)` でもTS configの読込みと補助Workerの走査が2回。処理時間への寄与は分離測定していない | 同一入力の再検証や走査だけを比較。外部Reportのread boundary、独立Tool検査、別configのtype/runtime契約は維持。効果が低ければ現行維持 |
| AUDIT-018 / P2 | Low / Confirmed (責務の集中) | `checkDocuments` がリンク、図、symbol、ADRと全体整合を制御。最大CC 75 / Cognitive 143。ADR追加や参照方式変更ではファイルループの前提、metadata、遅延TS programを把握する必要がある | 既存正・負文書とADRテスト。追加変更が必要になった時は契約の境界単位で局所化する。再lex機会は基準6 lookup/4 target。速度効果は未測定 |

PriorityとSeverityを分けた。P0に相当する必須ゲートの実際の誤成功・必須検出の破綻は今回の試験・コード調査範囲で確認していない。独立期待値を利用した故障試験には適用限界がある。担当者とリスク受容は未決定。[再現と既存対照](reproduction.md)

## 仮想変更10件

変更点の数は想定されるレビュー単位。候補ファイルを挙げ、実装工数・将来のスコアは測定していない。各行の動作変更は実施していない。

| 変更課題 | 現行の影響箇所 / 契約 | 確認するテスト・決定 |
|---|---|---|
| 1. 静的解析Tool追加 | `package.json`、`run.mjs analyses` と単独mode、`adapters.mjs`、config、任意WorkflowまたはCLI。Toolのversion/scopeを比較に反映 | 正・負fixture、exit分類、比較可能性。必須への昇格は別評価 |
| 2. 既存Tool出力変更 | 該当adapter、native parser、Finding identity、raw、fixture。例としてESLint JSONは `eslint` と `lintFixture` | 旧版とのidentity、構文異常、不正JSON、同じ診断が既存か。Toolや設定変更に伴うBaselineの扱い |
| 3. Exit Status契約変更 | `execute/statusOf/result` の共通契約、例外は該当adapterのaccepted code、verify-tools | 有効な指摘終了と利用不能・timeout・signal。共通allowed codeを全Toolへ拡大する影響を確認 |
| 4. Metric追加 | analyzerの `metrics`、集約、 `metricChanges`、関連レポート。複雑度なら `complexityMetrics.ts` とHistorical fixture | 欠測か実測0か、計測分母・scope。必須Gateへの連動は別の決定 |
| 5. Report schema更新 | `core.report`、`artifactContracts.checkedComparisonReport`、 `run compare`、読取りDocs、旧JSONのreplay | 版不一致、未知field、多重度、破損・部分。旧Reportを再評価する境界と互換性 |
| 6. Baseline identity更新 | `core.finding/syntaxContext/compareFindings`、identityを供給するadapter、既存Baseline、管理ガイド | 行移動・同数置換・severity・重複、危険な一括再承認を避ける新旧差の審査 |
| 7. 必須を任意へ | `run.stages` と `mandatoryGroups`、adapterの `mode/gate`、CI/workflows、command docs、ルール設定の確認 | 未実行必須とintentional advisory。降格で失う能力と代替、明示承認 |
| 8. 任意を必須へ | 実行順、Toolのinstall/version、scope、上記必須登録、CI予算 | 既知の誤警告、optional unavailable→fail、必須証拠を揃える。既存負債の扱いを承認 |
| 9. 外部Tool交換 | adapter・依存/lock/config、版、native出力、Reporting、fixtures、任意Workflow | 同じ代表ケースで検出とfalse positive、scope・意味差、旧証拠との比較不能。継続できるか審査 |
| 10. Gate Evidence変更 | `artifactContracts.ts`、`run.mjs`、`core.report`、CIのArtifact、ADR-0023/quality docs | stale commit、欠損・重複、無効JSON、skip/失敗、群の集約、ADR判断。検査自体を弱める承認に流用しない |

Tool固有のparse/exitは概ねadapterとfixtureの近く。Report、Baseline、証拠の横断変更はCLI・型・履歴・CIで知識が分散する。 `quality:compare` の共通 `metrics` は追加可能だが、計測の意味と版を同じ比較へ載せられるかは各Toolに依存。関数の分割より、根拠が分散する変更のレビュー範囲を狭める優先度を高くした。

## 代替と廃止可能性

| 現行 / 候補 | 重複する能力 | 固有の能力と失うもの | 判定 |
|---|---|---|---|
| ESLint / Oxlint | 一部のJS/TS静的診断 | ESLintの型付き・custom rule、SonarJS座標、Oxlintの既存lint規則と高速実行。等価性は未検証 | 維持、重複Ruleを対象変更時に調査 |
| dependency-cruiser / Madge / Git監査 | import/SCC | 必須layer・type/runtime、独立集計・Worker URL、歴史blob、Madgeの任意結果。個別実行に範囲差 | Mandatory dependencyを維持。Madgeの運用上の用途・独立性が確認できた時に任意の廃止を判断 |
| ESLint/SonarJS / 旧AST複雑度 | 複雑度の測定 | 計測定義、履歴の再現性、同一Ref比較。旧値を現行Cognitiveへ変換できない | 旧定義の現行用途を文書で範囲指定。保管と再現入口を維持 |
| Knip / import graph / TS | 未使用候補・静的参照 | 動的入口、npm公開契約、参照型、候補の意味が異なる | 現行Advisory。候補のみで削除しない |
| Semgrep / CodeQL / npm audit | セキュリティ調査 | ルール/データフロー/依存advisoryの検出対象が異なる。任意の独立fixtureも別 | 既存の任意運用維持。速度だけで統合しない |
| Coverage・Report・Benchmark | 複数出力や実行が存在 | authored counter、旧native、履歴の独立期待値。JSON/MD/CSV/AI要約の外部利用頻度は未知。Benchmarkは固定生成の速度・形状、Goldenは決定性 | 使途の確認を先行。形式廃止・比較器置換は追跡可能性を確認した場合のみ |
| 初期監査のprobeと比較 | 通常Gateと一部の製品scenarioが重なる | 初回の保存、メモリ、旧layoutを再現する。初回と最終の意味が異なる。時間は機種依存 | 歴史入口として保持。日常の必須検査に昇格しない |

## 設計案

下表の効果は設計上の見込み。After計測値・変更工数は未取得。

| Option | 能力 | 複雑性と結合 | 変更容易性・リスク | 推奨 |
|---|---|---|---|---|
| A 現行維持 | 既存必須・任意・歴史再現を全部維持 | Adviceで `complete` と `evaluatedMandatory` の読み方を補う | 変更リスクは低いが未計測のResolved表示と手動照合が残る | Bまでの運用 |
| B1 比較範囲を明示 | 既存identity、必須fail-close、実測0を維持 | 出力別でなく比較の入口で観測済みToolの範囲を定める。Resolve判定を1箇所へ。観測範囲を受け渡す設計費用あり | JSON/MD/CSV/AI結果が同じ差分を使用。既存レポート利用者と失敗時を確認 | **優先1** |
| B2 必須group照合 | CI matrix、検査の独立期待値、distinct Tool結果・最新Goldenを維持 | 現行のRunnerが処理するgroupとCI期待値の照合だけに寄せる。二重手書きの更新点を減らせるか確認 | `workflows.mjs` とRunner、専用fixture。静的確認と実行後集約の双方が残る | **優先2** |
| B3 局所の再計算を削減 | 固有parse・scope・未測定・独立性を保持 | 同一Afterの2回正規化、1runでの同内容のWorker入力走査を候補とする。測定を先に行い、結果やエラーを隠すcacheは使わない | 共有期間・失敗キャッシュの新たなコストが削減を上回れば見送り。文書最高スコアの分割は別判断 | 変更時 |
| C 横断再編 | 同等の正負、失敗、歴史再現を全Toolで立証する必要 | framework、万能schema、共通job登録が新しい境界と互換処理を増やす | 移行費用が高く、現在の増分に一律効く証拠が無い | 現時点で見送り |

B1で減るのは出力側・読取り側で調整する範囲判断と誤解。単純な関数分割より明示的に修正できる。B2は、独立な期待値をなくす案ではない。候補となる合同照合では、同じ定義から誤った設定と期待値を生成した場合でも、必須結果欠落とCI結果の負対照を維持する。B3・文書分割はdirect/transitive edge、公開export、呼出depth、TS program/metadataの寿命が増えない形を先に比較する。変更範囲を定量化してから採否を決める。

## 08-Bの対象案と再適格性

1. AUDIT-015を先に解消する。 `core.compareFindings/evaluateGate/report` のうち観測した範囲を渡す最小の境界を確認。目標は、部分、失敗、完全、測定済み0がJSONと人が読む3出力で同じ意味になること。既存identityの多重度、severity、新規違反判定は比較して維持する。
2. AUDIT-016は小さい別差分で評価する。 `run.mjs`、`workflows.mjs`、CIの同期点を減らすBefore/Afterを示す。誤った共通入力の自己検証を避け、欠落・二重登録・skip・failure・cancelで実際に落ちる設備のFixtureまたは独立した対照を守る。
3. ADR-0023、全19 Fixture（必須12）、28設備Unit、07の設備4変異・Validator6変異、Micro/Historical、同Ref、既存Baseline、105製品Goldenを保護。保存、独立Validator/Oracle、GM/Player、Workerの回帰と最新HEADの7ジョブを確認。変更するときは実測CC、条件の重複、状態、変換、依存、対象fileを前後で比較する。
4. 未確定なのは外部のReport消費側、実際の保守工数と稼働負担、どこまで古い出力を再現する必要があるか。Field改訂で消費側が変わるならADR-0023を再評価し、旧入力・保存済みEvidenceの扱いを人間が確認する。

08-BはPhase 4と並行可能。08-BをPhase 4の一律の開始条件にはしない。Gate/Reportを変更するPhase 4のPRでは先にAUDIT-015・016の影響を確認する。他の残存リスクは[既存の移行条件](../final-assessment/assurance-and-phase-4.md)を継承する。

## 今後の設備変更

既存設備で検出できる範囲・必要な独立性、追加するstate・判断・出力と廃止できる処理をPRで説明する。設計時の影響見込みと実測CC・Cognitive・状態・依存・変換・失敗再現を照合し、検出能力、運用費用、残る担当を確認する。保守負担が増えて説明できない、同じ契約の正本が増える、任意解析の追加が必須ゲートに波及する場合を重点調査とする。調査のための新しい数値閾値や恒久基盤は設けない。

構造・変換・変更局所性・交換容易性は **Improvement Recommended**。既知契約の検出、失敗伝播、再現性と現行の運用費用は測定範囲で **Acceptable**。全OSの障害注入、長期保守・利用頻度、レポート利用者、設計案実装後の費用は **Undetermined**。Phase 4の移行判定はBを維持する。
