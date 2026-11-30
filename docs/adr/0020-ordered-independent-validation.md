# ADR-0020: 順序を保つ事前検証と独立Validatorの責務分離

- Status: Accepted
- Date: 2026-12-01
- Decision Date: 2026-12-01
- Record Type: Contemporary
- Subsystem: Domain / Generation / Validation
- Related Issues: AUDIT-002
- Related Pull Requests: None
- Related Documents: [改善計画](../audits/phase-3.5/domain-refactor-plan.md)、[現行の構造](../architecture/generation/ordered-validation.md)
- Supersedes: None
- Superseded By: None

## Context

preflightGenerationとvalidateEncounterEntitiesUsingModelはそれぞれCognitive Complexity 125で、候補・設定・診断や、由来・参照・抽選・集計の変更点が集中している。利用者のPhase 3.5-04仕様は、生成結果を変えずに内部構造と型安全性を改善することを求めている。

## Problem

長い関数を調べずに関連する責務へ到達でき、既存の診断順・最初の失敗・Work・候補順・独立検証能力を維持する構造が必要である。

## Constraints

生成Algorithm、Random Stream、候補/neighbor/comparator、Retry、Work、許容入力、Error、JSON/Recipe、Worker、GM/Player、DB v8とRevision契約を変更しない。既存Goldenと品質Baselineは更新しない。

## Decision Drivers

変更理由が一致する責務、明確な入出力、既存guardによる型の絞り込み、独立Validatorの保持、CharacterizationとGoldenでの検証可能性。

## Considered Options

| 方式 | 評価 |
|---|---|
| 大規模関数を維持 | 局所の挙動は追いやすいが、AUDIT-002の変更集中が残る |
| 全Stage共通のGeneric Pipeline | Stageごとに異なる失敗・Budget・不変条件を多数のOptionへ押し込むため不採用 |
| GeneratorとValidatorの判定を共通化 | 同じ誤りを共有し、独立した不正検出を弱めるため不採用 |
| 複雑度閾値だけで機械分割 | 行数と数値は下がっても、責務や調査範囲が明確にならないため不採用 |
| 公開facadeと責務別の内部module | 採用。呼出順を一覧でき、個別条件の変更を局所化できる |

## Decision

既存のpreflight.tsとencounters/validation.tsを公開facadeとして維持し、既存の関数名・引数・戻り値・type exportを保持する。Preflightの型宣言は専用typesへ移し、facadeから互換re-exportする。

Preflightは重み参照、材料、部屋候補、隣接/Graph/床面積の必要条件、勢力/Encounter候補、最終診断を順序付きで実行する。有限のContentKind Recordを明示して型検査し、評価順は既存CONTENT_KINDSと一致させる。

Encounter Validatorは基本条件と索引、Encounter、Entity共通条件、3種類のOrigin、Room抽選、Entry網羅性、最終再計算を分ける。補助索引は一回の検証だけが所有する。検索側へ新しい判定helperを提供しない。生成後に既存の独立Validatorを呼ぶ経路は維持する。

既存のrejectを明示的なnever関数へ表し、既存のguardで存在を確認した値から不要なnon-null assertionを除く。Originの宣言unionが網羅的でも、実行時JSONに備えてdefaultの拒否を残す。正規化時のJSON clone assertionや、同一pass内のMap構築に依存する断定は、追加の入力拒否を導入してまで一律削除しない。

## Rationale

実測とFindingに基づくA/B候補へ絞る。Domain全体のID brand化や巨大Context共通化より、変更が集中している検証の境界を明示する方が今回の目的へ直接対応する。型が強くなってもRuntime Validationを代替せず、判定式と既存の拒否を維持する。

## Consequences

ファイル・関数・importは増える。単一関数の複雑度低下だけで全体の容易性を主張しない。Room候補や必要条件には本質的な条件数が残る。共通Utilityや一律のBase Classは追加しない。

調査時はfacadeから当該責務のmoduleへ進める。新たな条件は関係する検査・Characterization・不正Planテストへ局所化できる。公開型の移動を外部Import契約の破壊としない。

## Invariants

- 診断のcode/message/context/順序、候補順、参照同一性、凍結を維持する。
- Validatorの最初のError、正規化、全tickの順序、Work、Budget終了・中断・サイズ上限を維持する。
- GeneratorとValidator/Oracle、GMとPlayer、PlanとDocument、生成とApplyの独立性を保護する。
- 105 Goldenと固定100 Seedの個別結果を維持し、Baselineの更新で差異を回避しない。
- Repository、DB v8、Revision、未保存編集保護は変更しない。

## Verification

製品変更前に20 preflight入力と30 Validator入力の期待値を取得した。全出力hash、診断順、入力不変、定義参照、最初のError、全Work traceを比較し、Validatorの乱数要求を禁止する。各論理変更後に関連テスト・型/Lint・依存と105 Goldenを再確認する。最終回帰・前後指標・性能の条件と限界は[完了記録](../audits/phase-3.5/domain-refactor-results.md)に記録する。

## Reconsideration Criteria

新しいOrigin/制約が現行責務と合わない場合、型や内部状態の変更が公開契約へ影響する場合、独立検出能力やWork一致が維持できない場合は再評価する。Algorithmや許容入力を変える場合は別工程とする。

## Evidence

- [preflight facade](../../src/model/generation/preflight.ts)、[内部module](../../src/model/generation/preflight)
- [Validator facade](../../src/model/generation/encounters/validation.ts)、[検証module](../../src/model/generation/encounters/validation)
- [50ケースの定義](../../tests/fixtures/domainRefactorCases.ts)、[変更前期待値](../../tests/fixtures/domainRefactorCharacterization.ts)、[比較テスト](../../tests/domainRefactorCharacterization.test.ts)
- [既存改変Plan検証](../../tests/encounterGenerationValidation.test.ts)、[独立Oracle](../../tests/encounterGenerationOracle.test.ts)
- [ADR-0006](0006-independent-validators.md)、[ADR-0014](0014-gates-and-ratchets.md)、[ADR-0019](0019-document-optimistic-concurrency.md)

## Open Questions

残る高複雑度関数や未使用候補を、同じ手順で継続評価する。今回の1事例を完成した汎用Skillとは扱わない。保持heapや複数端末での性能は未評価。
