# ADR-0021: 読取専用の状態viewと保存境界の所有権

- Status: Accepted
- Date: 2026-12-01
- Decision Date: 2026-12-01
- Record Type: Contemporary
- Subsystem: Application / Repository / Domain.Generation
- Related Issues: AUDIT-002-F2
- Related Pull Requests: None
- Related Documents: [保存契約](../architecture/document-persistence.md)、[Applicationと状態所有権](../architecture/application-persistence.md)、[改善計画](../audits/phase-3.5/application-refactor/plan.md)
- Supersedes: None
- Superseded By: None

## Context

Phase 3.5-04-Aは、Validatorの単一pass内のMap/Setと前段結果がfileを跨ぎ、読取側にもmutable APIが見えることをF2として記録した。ApplicationのEditingSnapshotも所有者以外からmetadataを変更できる型だった。Phase 3.5-05は既存挙動を保ちながら所有権を明示する。

## Problem

状態を作る段階と読む段階の権限を区別し、保存の互換補完・生成後会計を見つけやすくする。新しい状態機械やRuntime拒否を追加せず、既存のCAS/Work/first-errorを維持する必要がある。

## Constraints

ADR-0019の同一transaction内CAS、DB v8、旧writer隔離、UUID Revision、Markdown保持を変更しない。生成/Validatorの順序・乱数・Work・JSON/Recipe/Worker・公開範囲は不変。readonlyをRuntime不変性の保証とは扱わない。

## Decision Drivers

現在の呼出元が限定されていること、読取と書込が特定できること、コンパイルで実際に誤用を拒否できること、小さい変更で既存traceと照合できること。

## Considered Options

| 方法 | 評価 |
|---|---|
| 現状のmutable viewを維持 | Runtimeは安定するが、読取側がMap/Setやsession metadataを書き換えられる |
| ReadonlyMap/ReadonlySet・readonly property | 採用。所有する段階のmutable参照は残し、後段の権限を限定できる |
| DeepReadonlyと全面freeze | 不採用。generic draft/Map値の意味とRuntime挙動を広く変える |
| Opaque phase型・Generic State Machine | 不採用。現時点で順序誤用はなく、型/構築経路の増加に見合う証拠がない |
| 新たな内部依存gate | 今回は導入しない。境界の利用状況を評価し、既存の層/循環検査と限定されたcall-siteを維持する |

## Decision

EditingSnapshotのpropertyをreadonlyにし、更新はcreateEditingSessionのopen/edit/save等へ集約する。T自体をdeep readonlyへ変更せず、新規freeze/copy/epochは追加しない。

PlanIndexes、EncounterChecks、EntityChecksはreadonly propertyと読取専用collection viewを返す。OriginのWriter bundleはcheckEntitiesが所有するentryKeys/originKeys/optionalCountsだけを書き換え可能にし、参照する前段Mapはreadonlyとする。抽選検査のcount引数もReadonlyMapとする。

旧Editor入力の補完はmainEditorSnapshot adapterに置く。既存CAS transactionが最新行を取得してから呼び、同じ順序で検証・Markdown保持・writeを行う。Adapter自体にはDB/Revision/通知を持たせない。

buildAssemblyReportは入力Reportをcloneして工程記録と会計を作る。Budgetはlimit/used/remainingのviewだけを受け、消費しない。生成Serviceは実行順・失敗診断上限・能力登録・Applyを所有したままとする。

## Rationale

責務と権限を現在の動作に沿って表す。readonlyの導入だけでphase順が証明されたとは扱わない。既存helperを大規模再設計せず、明確な読取境界を改善する。

## Consequences

新しいadapter/report moduleとimportが増える。関数の分岐は主に移動し、直接/推移依存と追跡の手間は評価する。Map/Setの値、generic draft、JSからのcastを含むRuntimeの完全不変性は保証しない。

## Invariants

- CAS比較・補完・全体検証・row/Revision変更を同じtransactionで完了する。
- stored Markdown保持の前にも既存どおり入力検証を行い、競合/不存在のfirst-errorを維持する。
- Report・phase・Work・診断順と観測者失敗の扱いを維持する。
- WriterのMap/Set Mutationと寿命、Validatorの実行順・拒否・tickを変更しない。
- 保存失敗・競合・中断で未保存の現在draftを置換しない。

## Verification

製品変更前にRepository10ケース、Application6ケースの公的入口の期待値を取得した。保存結果hash、Revisionの変化、通知、first-error、Report全文hash、Work/phaseを比較する。readonly正例では読取とWriterの更新がcompileでき、負例ではmetadata/collectionの変更を拒否する。既存50 Characterization、保存競合/Migration/Apply/公開分離、105 Golden、実IndexedDB E2Eも確認する。

## Reconsideration Criteria

内部helperが外部から使われ始める、phase順誤用が起きる、mutableな値の漏れが見つかる、別のRepository実装が必要となる場合は再評価する。Runtime guardやGate追加、外部形式変更は別の設計判断とする。

## Evidence

- [読取viewとWriter bundle](../../src/model/generation/encounters/validation/state.ts)、[読取の抽選検査](../../src/model/generation/encounters/validation/decisions.ts)
- [Editing Session](../../src/application/persistence/editingSession.ts)、[型の正負fixture検証](../../tests/applicationOwnership.test.ts)
- [main editor adapter](../../src/repository/mainEditorSnapshot.ts)、[transaction owner](../../src/repository/dungeonRepository.ts)
- [assembly report](../../src/application/generation/assemblyReport.ts)、[Service](../../src/application/generation/generationService.ts)
- [変更前Characterization](../../tests/applicationRefactorCharacterization.test.ts)

## Open Questions

残るMap.get断定、内部importの機械的制約、未知入力の全検証、保持heap/Peakは未解決。F1の拒否経路は今回変更せず後続3.5-07へ渡す。
