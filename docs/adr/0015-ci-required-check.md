# ADR-0015: GitHub Actionsの集約品質チェック

- Status: Accepted
- Date: 2026-12-01
- Decision Date: 2026-12-01
- Record Type: Contemporary
- Subsystem: CI
- Related Issues: None
- Related Pull Requests: None
- Related Documents: [ci-workflows](../development/quality/ci-workflows.md)
- Supersedes: None
- Superseded By: None

## Context

PR・master・Merge Queueで同じ検証を行い、失敗・取消・意図しないskipを成功扱いしない。

## Problem

CIの境界と変更時に保護する条件を、コードと根拠から追跡できるようにする。

## Constraints

既存のRecipe、保存互換性、乱数・Work・独立Validator・GM/Player分離を維持する。Lost Update修正は別工程とする。

## Decision Drivers

再現可能性、境界の明確さ、検証可能性、現行実装との整合、局所的な変更のしやすさ。

## Considered Options

手元での申告だけに依存、各Jobをcontinue-on-errorにする方式。 この案と採用案を、今回の制約・既存の基準で比較した。

## Decision

同じgroupをローカルquality:gateとCIで実行し、Quality Gateが全matrix成功を要求する。手動監査と最小権限・Artifactを分ける。

## Rationale

利用者のPhase 3.5-02仕様に従い、現行の不変条件と検証可能性を判断基準とした。

## Consequences

再現できる検証が得られるが、Workflow配置とRequired Status Checkの有効化は別である。仕様115に従い、導入branchの実CI成功後、masterにQuality Gateのみを要求する新規rulesetを有効にした。既存disabled rulesetを変更せず、他の運用制約は追加していない。実設定と限界はCI運用記録を参照する。

## Invariants

不変条件の詳細は[互換性と保護対象](../audits/phase-3.5/invariants-and-compatibility.md)を参照。構造整理と仕様変更を混同せず、Goldenの無断更新をしない。

## Verification

Evidenceのコードと既存テストを読み、関連する品質groupと必要な個別分析を実行する。自動検証の成功は全入力の意味的な正しさの証明ではない。

## Reconsideration Criteria

境界・保存形式・性能要件・利用条件の変化、または既存の検証で契約を維持できない場合。判断変更は新ADRへ記録する。

## Evidence

- [scripts/quality/run.mjs](../../scripts/quality/run.mjs)
- [.github/workflows/ci.yml](../../.github/workflows/ci.yml)
- [ci-workflows](../development/quality/ci-workflows.md)
- 利用者から提示されたPhase 3.5-02の品質基盤仕様と、本PRの設定・検出fixture。

## Open Questions

将来のCI負荷・Tool更新・例外解消の経過に合わせて再評価する。Branch Protection等の実有効化状況はCI運用記録を参照。
