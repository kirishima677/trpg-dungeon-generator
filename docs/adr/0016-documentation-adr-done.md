# ADR-0016: 文書更新とADRをDefinition of Doneへ含める

- Status: Accepted
- Date: 2026-12-01
- Decision Date: 2026-12-01
- Record Type: Contemporary
- Subsystem: Documentation / Development
- Related Issues: None
- Related Pull Requests: None
- Related Documents: [documentation-policy](../development/quality/documentation-policy.md)
- Supersedes: None
- Superseded By: None

## Context

コードと案内資料の乖離、過去の判断理由の創作を防止する。

## Problem

Documentation / Developmentの境界と変更時に保護する条件を、コードと根拠から追跡できるようにする。

## Constraints

既存のRecipe、保存互換性、乱数・Work・独立Validator・GM/Player分離を維持する。Lost Update修正は別工程とする。

## Decision Drivers

再現可能性、境界の明確さ、検証可能性、現行実装との整合、局所的な変更のしやすさ。

## Considered Options

資料更新を常に別工程へ延期、または全ての軽微修正へADRを要求する方式。 この案と採用案を、今回の制約・既存の基準で比較した。

## Decision

同一PRで文書影響を評価し、必要な更新と重要判断のADRを行う。構文・リンク・明示参照・ADRを機械検証し、意味は人が評価する。

## Rationale

利用者のPhase 3.5-02仕様に従い、現行の不変条件と検証可能性を判断基準とした。

## Consequences

学習・変更の入口を保てる。保守工数が必要で、Acceptedの判断変更は新ADRとSupersedesで追跡する。

## Invariants

不変条件の詳細は[互換性と保護対象](../audits/phase-3.5/invariants-and-compatibility.md)を参照。構造整理と仕様変更を混同せず、Goldenの無断更新をしない。

## Verification

Evidenceのコードと既存テストを読み、関連する品質groupと必要な個別分析を実行する。自動検証の成功は全入力の意味的な正しさの証明ではない。

## Reconsideration Criteria

境界・保存形式・性能要件・利用条件の変化、または既存の検証で契約を維持できない場合。判断変更は新ADRへ記録する。

## Evidence

- [AGENTS.md](../../AGENTS.md)
- [.github/pull_request_template.md](../../.github/pull_request_template.md)
- [documentation-policy](../development/quality/documentation-policy.md)
- 利用者から提示されたPhase 3.5-02の品質基盤仕様と、本PRの設定・検出fixture。

## Open Questions

将来のCI負荷・Tool更新・例外解消の経過に合わせて再評価する。Branch Protection等の実有効化状況はCI運用記録を参照。
