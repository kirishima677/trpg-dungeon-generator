# ADR-0009: GMとPlayer向けProjectionの分離

- Status: Historical
- Date: 2026-12-01
- Decision Date: Unknown
- Record Type: Retrospective
- Subsystem: Publication / Security
- Related Issues: None
- Related Pull Requests: None
- Related Documents: [publication-security](../architecture/publication-security.md)
- Supersedes: None
- Superseded By: None

## Context

非公開の本文・配置・開口・由来等をPlayer向け成果物へ持ち込まない。

## Problem

Publication / Securityの境界と変更時に保護する条件を、コードと根拠から追跡できるようにする。

## Constraints

既存のRecipe、保存互換性、乱数・Work・独立Validator・GM/Player分離を維持する。Lost Update修正は別工程とする。

## Decision Drivers

再現可能性、境界の明確さ、検証可能性、現行実装との整合、局所的な変更のしやすさ。

## Considered Options

完全なGMモデルを渡して画面だけで秘密を隠す方式。 当時これらが議論されたかは不明。

## Decision

公開データをallowlistで構成し、GM出力とPlayer出力を独立して検証する。UI上の非表示はアクセス制御とはみなさない。

## Rationale

確認できる現行実装と資料を記録する。当時の議論・採用理由は未確認。以下の利点や比較は本記録時点の設計評価であり、過去の発言を再現したものではない。

## Consequences

出力境界を検査できる。公開対象を追加するときは全出力形式とsentinelを検証する必要がある。

## Invariants

不変条件の詳細は[互換性と保護対象](../audits/phase-3.5/invariants-and-compatibility.md)を参照。構造整理と仕様変更を混同せず、Goldenの無断更新をしない。

## Verification

Evidenceのコードと既存テストを読み、関連する品質groupと必要な個別分析を実行する。自動検証の成功は全入力の意味的な正しさの証明ではない。

## Reconsideration Criteria

境界・保存形式・性能要件・利用条件の変化、または既存の検証で契約を維持できない場合。判断変更は新ADRへ記録する。

## Evidence

- [src/model/generation/scenario/projection.ts](../../src/model/generation/scenario/projection.ts)
- [src/publishing/publishSnapshot.ts](../../src/publishing/publishSnapshot.ts)
- [publication-security](../architecture/publication-security.md)
- 調査基準commit `7403d0c`。原設計のDecision Dateは未確認。

## Open Questions

当時の代替案・評価・正式な採用日は未確認。現在の不具合や制約はFindingを参照。
