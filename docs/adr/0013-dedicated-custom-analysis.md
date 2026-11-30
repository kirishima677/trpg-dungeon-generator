# ADR-0013: 専用解析ツールと自前監査の併用

- Status: Accepted
- Date: 2026-12-01
- Decision Date: 2026-12-01
- Record Type: Contemporary
- Subsystem: Quality
- Related Issues: None
- Related Pull Requests: None
- Related Documents: [tool-installation](../development/quality/tool-installation.md)
- Supersedes: None
- Superseded By: None

## Context

標準ツールの検出力と、Recipe/Work等のプロジェクト固有の比較能力が必要。

## Problem

Qualityの境界と変更時に保護する条件を、コードと根拠から追跡できるようにする。

## Constraints

既存のRecipe、保存互換性、乱数・Work・独立Validator・GM/Player分離を維持する。Lost Update修正は別工程とする。

## Decision Drivers

再現可能性、境界の明確さ、検証可能性、現行実装との整合、局所的な変更のしやすさ。

## Considered Options

全解析を自作へ統一、または自前機能を専用ツール導入時に削除する方式。 この案と採用案を、今回の制約・既存の基準で比較した。

## Decision

標準解析を専用ツールへ委ね、既存自前監査は決定性・互換性・Git履歴等に維持する。重複領域は同一scopeと定義を確認して比較する。

## Rationale

利用者のPhase 3.5-02仕様に従い、現行の不変条件と検証可能性を判断基準とした。

## Consequences

標準仕様と独立した比較を得る一方、Version・設定・測定定義を維持するコストが増える。

## Invariants

不変条件の詳細は[互換性と保護対象](../audits/phase-3.5/invariants-and-compatibility.md)を参照。構造整理と仕様変更を混同せず、Goldenの無断更新をしない。

## Verification

Evidenceのコードと既存テストを読み、関連する品質groupと必要な個別分析を実行する。自動検証の成功は全入力の意味的な正しさの証明ではない。

## Reconsideration Criteria

境界・保存形式・性能要件・利用条件の変化、または既存の検証で契約を維持できない場合。判断変更は新ADRへ記録する。

## Evidence

- [scripts/quality/adapters.mjs](../../scripts/quality/adapters.mjs)
- [scripts/audit/analyze.ts](../../scripts/audit/analyze.ts)
- [tool-installation](../development/quality/tool-installation.md)
- 利用者から提示されたPhase 3.5-02の品質基盤仕様と、本PRの設定・検出fixture。

## Open Questions

将来のCI負荷・Tool更新・例外解消の経過に合わせて再評価する。Branch Protection等の実有効化状況はCI運用記録を参照。
