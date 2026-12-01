# Phase 3.5-04: Domain・Generator改善結果

2026-12-01。開始点はmaster `e1622cd`、製品の最終変更は`4102817`、比較Fixtureの型guard改善は`70c7991`。改善計画は[調査記録](domain-refactor-plan.md)、設計判断は[ADR-0020](../../adr/0020-ordered-independent-validation.md)、現行構造は[読解ガイド](../../architecture/generation/ordered-validation.md)を参照。

## 実装と効果

AUDIT-002の重点2関数を、順序付き公開facadeと責務別の内部moduleへ分離した。Preflightは重み参照・材料・部屋候補・隣接/Graph/床面積の必要条件・勢力/Encounter候補を分離した。Encounter Validatorは基本条件/索引・Encounter・Entity共通条件・Origin・抽選・Entry網羅性・最終再計算を分離した。Generatorの探索側へ判定helperは共有していない。

型安全性は、ContentKindの有限Recordを網羅的なliteralへ置換し、既存の拒否を明示的なnever関数として表すことで改善した。公開関数・型export・入力許容範囲・最初のErrorを保つ。今後は制約やOriginを変更する際に、巨大関数全体から該当条件を探す範囲を縮小できる。分割でimport・補助関数・ファイルが増える費用もある。

## 証拠と測定条件

- [Before/After機械集計](../../../reports/quality/domain-refactor/before-after.json): 定義、immutable Git ref、Tool、規模、全体/重点関数の複雑度、依存、Rule、Coverage、重複、未使用候補。
- [検証manifest](../../../reports/quality/domain-refactor/verification.json): 実行済みコマンド相当の検査結果、Golden fingerprint、変更範囲と保護path。
- [性能比較](../../../reports/quality/domain-refactor/performance-comparison.json): 前後各3試行、105ケースごとの成功/失敗・Work・Retryと時間分布、Stage/規模別集計。

作業前にquality:fast / quality:gate / docs:check / analyze:all / audit:codebaseを実行した。ESLint/SonarJS、dependency-cruiser、Knip、jscpd、Istanbul、固定Seedの既存Runnerを同一設定で使用した。品質比較CLIは同一scope/configとして比較可能と判定した。独自ASTの旧CC177と専用ESLintのCC186など、異なる定義の値を混在させない。

Raw/HTML/SARIF/coverage-final/Tool版はignored cache `node_modules/.cache/quality/domain-refactor/`のbefore-analysis、after-analysis、before-gate、after-gate、final-gate等にある。巨大RawはGitへ加えず、小さい集計と追跡refを保存する。任意分析/Coverageは製品変更`4102817`時点、最終Git規模は`70c7991`時点。最後の変更はFixtureの既存前提をassertする3箇所だけで、期待値・製品コードは不変。厳格型probeと最終全体gateは`70c7991`で再実行した。

## コード規模と複雑度

| Metric | Before | After | Difference |
|---|---|---|---|
| Production files | 354 | 368 | +14 |
| Production SLOC | 36,665 | 36,935 | +270 |
| Domain SLOC (Generation除外) | 1,729 | 1,729 | +0 |
| Generator SLOC | 19,318 | 19,588 | +270 |
| Test SLOC (E2E含む/Fixture除外) | 20,206 | 20,220 | +14 |
| Fixture SLOC (期待値含む) | 1,451 | 4,192 | +2,741 |

Source分類にはCSS/declarationを含み、コードModuleは343→357。最大Productionファイルはprofile.tsの769物理行で不変。最大関数はpreflightGenerationの548行から、既存のGenerationWorkspaceの478行へ移った。関数物理行p95は37→38。Domainはsrc/modelのうちgeneration以下を除く。Generatorはsrc/model/generation。Fixture増加の大半は変更前の期待値2,598物理行で、製品機能は増えていない。

| Symbol / Metric | Before | After |
|---|---|---|
| preflightGeneration: ESLint CC / Cognitive / 物理行 | 92 / 125 / 548 | 2 / 1 / 30 |
| validateEncounterEntitiesUsingModel: CC / Cognitive / 物理行 | 186 / 125 / 490 | 9 / 12 / 56 |
| 全src Cyclomatic: 関数数 / 最大 / p95 | 4,330 / 186 / 9 | 4,349 / 88 / 10 |
| 全src Cyclomatic: >15件数 | 109 | 118 |
| 全src Cognitive正値: 件数 / 最大 / p95 | 1,399 / 125 / 22 | 1,414 / 105 / 22 |
| 全src Cognitive正値: >15件数 | 101 | 104 |

分割で中程度の複雑度を持つhelperが増え、全体p95や閾値超過数は改善していない。閾値15は分析用で必須gateへ追加していない。CognitiveはToolが返す正値だけの分布で、全関数平均は未評価/null。preflightのbuildRoomCandidatesはCognitive49、Validator群の最大はcheckEntryCoverageの26で、本質的な条件数が残る。単一関数のスコア低下を全コードの複雑性解消とは扱わない。

## 型・Rule・依存

| Metric / Rule | Before | After |
|---|---|---|
| ESLint全scope | 2,773 | 2,772 |
| no-unnecessary-condition | 346 | 345 |
| no-unsafe-member-access | 1,023 | 1,023 |
| no-unsafe-assignment | 464 | 464 |
| no-unsafe-argument | 204 | 204 |
| no-unsafe-return | 181 | 181 |
| no-unsafe-call | 260 | 260 |
| no-unnecessary-type-assertion | 119 | 119 |
| switch-exhaustiveness-check | 1 | 1 |
| 重点Validator群: AST non-null assertion | 46 | 3 |
| 重点Preflight群: AST as cast | 1 | 0 |
| Source型エラー / 既存全scope TS診断 | 0 / 59 | 0 / 59 |
| 任意strict options probe | 2,464 | 2,464 |
| 新規必須違反 | 0 | 0 |

この工程で解消した既存Lintは、encounters/validation.tsのno-unnecessary-condition 1件。その他unsafe Ruleの指摘数は不変で、抑制や設定変更はない。残る3つのMap.get断定は同じ検証passで作成した索引の前提、JSON cloneのas EncounterEntityPlanは既存のRuntime検証入口に依存するため残した。新規拒否や大量のID castを導入して一律削除していない。比較Fixtureで増えたstrict probe3件は既存材料のassertで解消し、最終値はBeforeと同じ。

| Dependency Metric | Before | After |
|---|---|---|
| dependency-cruiser modules / edges | 353 / 2,103 | 367 / 2,185 |
| Type-only edges | 794 | 842 |
| Runtime edges (Worker edge含む) | 1,309 | 1,343 |
| Runtime SCC / Type-only SCC / Combined SCC | 0 / 2 / 3 | 0 / 2 / 3 |
| Layer違反 / Runtime循環 | 0 / 0 | 0 / 0 |
| 独自graph全src fan-in: p95 / max | 33 / 102 | 33 / 102 |
| 独自graph全src fan-out: p95 / max | 13 / 23 | 13 / 23 |

Type-only/combined SCCをRuntime循環と数えない。独自graphにはテスト用の意図的循環もあるため、本表は製品srcを対象にする専用ToolのSCCを使う。fan-in/outはtype/dynamicを含む独自graphの定義で、個別facade/内部moduleと論理module別の値も機械集計へ保存した。既存barrelからの公開型exportを維持し、内部型の依存にはimport typeを使う。

## 重複・未使用候補

Source jscpdは56→55 clone候補、重複Token4,889→4,838、Token率1.4530%→1.4294%。行率2.1304%→2.0951%。root Testsは61→61 clone、5,373 Tokenで不変（率2.1691%→2.1676%、FixtureはこのTool scopeに含まれない）。明示的な共通化で全面的に削減したものではなく、境界と表現・分母の変化もある。

重点familyの独自集計（重複rangeの物理行union / family全物理行）は、Preflight0%→0%、Validator5.0934%→2.9870%。全体jscpd率と定義が異なる。Generator/独立Validator、Geometry/独立Oracle、GM/Player Projectionの似た判定は誤りの共有を避けるため意図的に維持した。

Knipは376→378候補。追加2件は移動した既存公開型WeightedDefinition/GenerationPieceCandidateで、互換APIを維持するため削除しない。新規実装の死蔵が確認された件数ではない。確認済みDead Codeとしての削除は0。旧connectorLogic等の候補は文書/APIの追跡を含む3.5-07へ引き継ぐ。未使用候補数を下げるためのignore・除外は追加していない。

Semgrep32、CodeQL226、npm audit9候補は変化なし。これらを確認済み不具合と断定しない。新たな確定バグFindingは登録していない。AUDIT-002の対象2関数はAddressed、残る条件数は継続評価とした。

## Coverage

| Scope | Metric | Before | After |
|---|---|---|---|
| Source全体 | lines | 86.75% | 86.9% |
| Source全体 | branches | 79.82% | 79.98% |
| Source全体 | functions | 81.05% | 81.13% |
| Source全体 | statements | 84.6% | 84.74% |
| Domain | lines | 99.11% | 99.11% |
| Domain | branches | 93.16% | 93.16% |
| Domain | functions | 98.36% | 98.36% |
| Domain | statements | 96.02% | 96.02% |
| Generation | lines | 93.9% | 94.17% |
| Generation | branches | 85.36% | 85.8% |
| Generation | functions | 96.11% | 96.17% |
| Generation | statements | 93.41% | 93.68% |
| preflight全family | lines | 97.74% | 99.51% |
| preflight全family | branches | 93.77% | 98.08% |
| preflight全family | functions | 100% | 100% |
| preflight全family | statements | 97.44% | 99.13% |
| validator全family | lines | 87.69% | 92.41% |
| validator全family | branches | 87.54% | 90.49% |
| validator全family | functions | 95.83% | 97.05% |
| validator全family | statements | 88.34% | 93.1% |

Istanbulで元TS/TSX ASTを測定したNode Unit/Integrationの値。E2Eは未統合、execArgvを置換してaudit loaderを外すWorkerは範囲外。分割で分母も変わり、Coverage増加だけで品質を証明しない。分割先を含めて測定し、除外や下限変更はない。

## 決定性・互換性・回帰

製品変更前に20 Preflight入力と30 Validator入力を取得した。2テスト内の50ケースであり、50件のテスト追加とは数えない。全出力hash・診断順・候補順・凍結・参照同一性・入力不変・最初のError・全tick trace・予算0/途中・中断・12 MiB境界を比較した。Validatorの乱数要求を禁止した。初回期待値を変更後に作り直していない。

Preflight分割後、Validator分割後、最終全体gateの105 Goldenはすべて一致。固定100 Seedも各Seedごとに84成功/16失敗を保持した。105全体は86成功。Plan/Report/Work/Retry/選択Attempt/Markdown等の既存比較項目を維持し、fingerprintは`9f33e72f5db513db41499e2ee15f64f25fdc3dad337f74a2d9d8449522fcf871`で不変。

前後のquality:fast / quality:gate / analyze:all、最終quality:gateが成功。Node1,321→1,323、Quality Unit11、必須Tool fixture12、E2E7、Compatibility subset129が成功。build / lint / Source型 / 依存 / 決定性 / 文書検査も成功。既存全scope型59・Markdown102・ESLint2,772はBaseline上の残存指摘であり、0件へ置換していない。Baseline、Golden、依存package、品質設定を更新していない。

DB v8/Revision/Repository/未保存編集保護、Document/Recipe JSON、Import/Export、Worker/Apply、GM/Playerを変更せず、AUDIT-001の競合・二重編集・イベント・Apply等の既存回帰を全体gateで実行した。変更した製品pathは2つのfacadeとその内部moduleのみ。CIのpush対象へ今回のbranchを追加し、利用者がPRを作る前にも同じ既存の6群とQuality Gateを検証できるようにした。RulesetやRequired Checkは変更しない。

## 性能

同じ105入力を前後3試行ずつ実行した。全105ケースの時間合計の中央値は19,831.92→19,858.36 ms（+0.13%）、範囲はBefore19,814.27–20,548.62 / After19,759.84–19,876.98 ms。個別Seedごとのstatus/Work/Retryは6試行すべて一致した。

| Stage: 105ケース合計の中央値 | Before ms | After ms |
|---|---|---|
| composition | 419.01 | 422.35 |
| graph | 1342.38 | 1345.00 |
| placement | 3768.98 | 3739.45 |
| routing | 5170.43 | 5160.97 |
| faction | 1310.57 | 1319.53 |
| encounter-entity | 1614.57 | 1627.49 |
| scenario | 1915.89 | 1899.66 |
| integrated-validation | 2474.80 | 2479.32 |
| document-assembly | 113.17 | 115.69 |
| document-validation | 339.42 | 334.55 |

| 規模 / Recipe | Before中央値 ms | After中央値 ms |
|---|---|---|
| phase3-10-fixed100 | 15436.27 | 15432.53 |
| size-1 | 31.16 | 31.50 |
| size-8 | 482.18 | 490.91 |
| size-32 | 1093.93 | 1085.21 |
| size-96 | 1426.43 | 1403.71 |
| size-200 | 1439.87 | 1415.04 |

size32/96/200のbudget-exceededも従来どおりで、成功ケースへの入れ替えはしていない。時間は同一端末の逐次観測で、負荷・warmup・cacheは制御しておらず高速化/有意差を主張しない。性能改善を目的に探索や検査を省略していない。processHeapUsedはケース後のプロセス標本で、Peak/保持heapは未評価。端末別性能・長時間メモリは3.5-06/08へ残す。

## 対象別の判断と後続

| 対象 | 今回の対応と見送った理由 |
|---|---|
| Domain Model / ID / Definition・Instance・Snapshot | 有限ContentKind Recordとnullable guardを改善。ID一括brand化・Constructor刷新・immutable化はDTO/Mutation境界に大量castや新規拒否を持ち込むため行わない |
| Geometry / Grid / Connector | 座標・回転offset・実占有/BBox・距離/clearanceの意味と独立Oracleを保つ。既存構造と回帰を確認し、同名という理由で共通化しない |
| RNG / Seed / Stream / Sampling | 実装と呼出順を維持。新規非決定的APIやtrace方式を製品へ追加せず、Goldenで全体結果を保護 |
| Profile / Recipe / Preflight | 型/Schema/正規化は不変、Preflightの必要条件を責務分離。探索やAlgorithmは追加しない |
| Context / Diagnostic / Budget | 既存契約を維持。全Stage共通generic/巨大Context刷新はStage別の失敗意味を曖昧にするため見送り |
| Composition / Graph | 既存候補・探索・Validator境界を維持。今回の実測重点外へ形式的変更を加えない |
| Placement / Collision / Backtracking | 候補/neighbor/comparator・undo/backtrack・Workを保持。構造改善と配置性能変更を混在させない |
| Routing / Network / Direct・Secret | 固定経路/合流/接続口/永続化を保持。独立OracleとCharacterizationを含む既存テストを実行 |
| Faction / Territory / Adjacency | Preflightの候補作成を局所化。配置/同盟/支配の探索とValidatorは変更しない |
| Encounter / Entity | 独立Validatorを分離。required/Encounter/optional、Entry/Group/数量/抽選の処理順を保持。検索helperを共有しない |
| Scenario / Fact・Narrative / Markdown | 既存の事実整合性・投影を維持。生成MarkdownもGoldenで比較 |
| Integrated / Retry / Invalidation / Apply | orchestration・試行選択・再生成・Applyを維持。既存stage moduleを再編する根拠がないため今回変更しない |
| Validator / 重複 / Public API | 独立判定を維持し、責務内の型を改善。公開型2件は互換性のため保持。確認済みDead Code削除0 |
| UI / Persistence / Worker | 変更対象外。全体回帰とpath差分で保護 |

3.5-05へはModel/DTO/Projection・Definition/Instance/Snapshotの契約を引き継ぐ。3.5-06へはWorkspace478行やWorker寿命・転送・保持heapを残す。3.5-07へは型59、strict options既存2,464、unsafe群、残るMap/clone断定、Knip候補と公開型維持理由を渡す。3.5-08では同一scope/Tool/ref/Seedの指標とCIを再比較する。残課題を今回のBaseline更新で消さない。

## 文書影響とSkill育成用事例

Documentation Status: Updated。README、Domain Model、Module Catalog、Change Guide、Test Architecture、Generation構造/Algorithm/Profile・Recipe/Encounterガイド、Finding Status、ロードマップ、CIガイド、ADR indexを更新した。ADR-0020を新規Acceptedとして追加した。過去の監査結果を現行値で置き換えず、追補へリンクした。Schema/DB/Repository契約の資料は意味が変わらないためNot Applicable。明示承認が必要な未完了文書の延期はない。

再利用手順は、(1)現行ref/Tool/config/入力を固定、(2)全結果・順序・中断/予算/不正値を変更前に記録、(3)実測と変更理由で候補選定、(4)順序を示すfacadeと責務別helperへ局所変更、(5)型が示す安全性を既存guardで証明、(6)各コミットで差分・Goldenを確認、(7)全体回帰と残存指標を報告すること。有効だった点はfirst-errorとtick列を期待値に含めたこと、独立ValidatorへGeneratorのpredicateを共有しなかったこと、API exportを先に固定したこと。

失敗を避ける注意点として、複雑度は母集団/Rule定義が違えば比較しない、分割後のhelperも集計する、Knipの型移動をDead Codeと断定しない、type narrowingのために入力拒否を増やさない、Fixtureのstrict診断も最終確認する、性能は単一試行で断定しない、を記録する。

| Skill候補 | 一般化できる手順 | このproject固有の条件 / 未確立点 |
|---|---|---|
| safe-refactoring | 変更前証拠、小規模commit、失敗を隠さないgate | DB Revision/Worker/GM・Player契約、全技術スタックへの一般化は未評価 |
| deterministic-refactoring | 候補順・最初のError・処理量を固定して比較 | Seed stream / Work / Retry / 105 Goldenという既存protocol |
| complexity-reduction | 責務で分け、facadeとhelper両方を計測 | Preflight/Origin固有条件、全体p95改善はしていない |
| type-safety-improvement | 既存guardとneverでnullable参照を狭める | ContentKind有限Record、残るclone/Map断定は今後評価 |
| architecture-review | 独立性・公開API・依存種別・実測で候補選定 | 独立Validator/Oracle、型循環の既存許容 |
| characterization-testing | 変更前の全出力/失敗/副作用trace、境界を記録 | 20+30ケースはこの2関数専用、全不正shapeを網羅する証明ではない |

一事例だけで完成した汎用Skillとは扱わず、正式なSkillファイルや独自管理方式は追加していない。工程の適用可否は今後の複数事例で評価する。

## GitHub検証と引き渡し

Phase 3.5-04-Aの追加評価は[独立分析](domain-refactor-review/complexity-review.md)と[マージ判定](domain-refactor-review/merge-assessment.md)を参照。facadeだけでなく抽出先・共有状態・未到達拒否経路を評価し、B: Merge with Follow-upとした。本報告の過去実測値は変更しない。

`codex/domain-generator-refactoring`へpush済み。実装・テスト・最終資料を含む`4a98601`の[CI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/46536823368)で、code / tests / regression / build / browser / docsと集約Quality Gateの7 jobがすべて成功した。[機械記録](../../../reports/quality/domain-refactor/remote-ci.json)にjob IDとcommitを保存する。この記録の追記は文書のみの別commitとし、その最新headのCIも確認して引き渡す。PR作成・マージは利用者が行う。
