# ADR-0011: Worker実行とTerminationによる中断

- Status: Historical
- Date: 2026-12-01
- Decision Date: Unknown
- Record Type: Retrospective
- Subsystem: Worker / UI
- Related Issues: None
- Related Pull Requests: None
- Related Documents: [react-state-worker](../architecture/react-state-worker.md)
- Supersedes: None
- Superseded By: None

## Context

探索をMain threadから分離し、古いジョブの結果が状態を上書きしないようにする。

## Problem

Worker / UIの境界と変更時に保護する条件を、コードと根拠から追跡できるようにする。

## Constraints

既存のRecipe、保存互換性、乱数・Work・独立Validator・GM/Player分離を維持する。Lost Update修正は別工程とする。

## Decision Drivers

再現可能性、境界の明確さ、検証可能性、現行実装との整合、局所的な変更のしやすさ。

## Considered Options

Main threadでの同期実行、中断フラグだけを使った長時間探索。 当時これらが議論されたかは不明。

## Decision

生成を専用Workerで実行し、中断時はWorkerをterminateする。job ID/版を確認し、Main側でも転送結果を再検証する。

## Rationale

確認できる現行実装と資料を記録する。当時の議論・採用理由は未確認。以下の利点や比較は本記録時点の設計評価であり、過去の発言を再現したものではない。

## Consequences

停止と解放を明確にできる。起動・転送・Main側再検証の負荷は残る。大規模復元の性能は未評価部分がある。

## Invariants

不変条件の詳細は[互換性と保護対象](../audits/phase-3.5/invariants-and-compatibility.md)を参照。構造整理と仕様変更を混同せず、Goldenの無断更新をしない。

## Verification

Evidenceのコードと既存テストを読み、関連する品質groupと必要な個別分析を実行する。自動検証の成功は全入力の意味的な正しさの証明ではない。

## Reconsideration Criteria

境界・保存形式・性能要件・利用条件の変化、または既存の検証で契約を維持できない場合。判断変更は新ADRへ記録する。

## Evidence

- [src/generation/worker/client.ts](../../src/generation/worker/client.ts)
- [src/generation/worker/protocol.ts](../../src/generation/worker/protocol.ts)
- [react-state-worker](../architecture/react-state-worker.md)
- 調査基準commit `7403d0c`。原設計のDecision Dateは未確認。

## Open Questions

当時の代替案・評価・正式な採用日は未確認。現在の不具合や制約はFindingを参照。
