# ADR-0008: 確定通路の保存と幾何検証

- Status: Historical
- Date: 2026-12-01
- Decision Date: Unknown
- Record Type: Retrospective
- Subsystem: Geometry / Persistence
- Related Issues: None
- Related Pull Requests: None
- Related Documents: [geometry-architecture](../architecture/geometry-architecture.md)
- Supersedes: None
- Superseded By: None

## Context

生成した接続経路を再読込後にも保持し、手動移動による無効化を検出する。

## Problem

Geometry / Persistenceの境界と変更時に保護する条件を、コードと根拠から追跡できるようにする。

## Constraints

既存のRecipe、保存互換性、乱数・Work・独立Validator・GM/Player分離を維持する。Lost Update修正は別工程とする。

## Decision Drivers

再現可能性、境界の明確さ、検証可能性、現行実装との整合、局所的な変更のしやすさ。

## Considered Options

保存後に常に自動で経路を再探索する方式。 当時これらが議論されたかは不明。

## Decision

固定経路をDocumentに保存し、端点・占有・通路Networkと整合させる。Schema 1.8.0の互換性を維持する。

## Rationale

確認できる現行実装と資料を記録する。当時の議論・採用理由は未確認。以下の利点や比較は本記録時点の設計評価であり、過去の発言を再現したものではない。

## Consequences

表示と出力が確定結果を使えるが、部屋の変更に追従する失効判定が必要になる。

## Invariants

不変条件の詳細は[互換性と保護対象](../audits/phase-3.5/invariants-and-compatibility.md)を参照。構造整理と仕様変更を混同せず、Goldenの無断更新をしない。

## Verification

Evidenceのコードと既存テストを読み、関連する品質groupと必要な個別分析を実行する。自動検証の成功は全入力の意味的な正しさの証明ではない。

## Reconsideration Criteria

境界・保存形式・性能要件・利用条件の変化、または既存の検証で契約を維持できない場合。判断変更は新ADRへ記録する。

## Evidence

- [src/model/types.ts](../../src/model/types.ts)
- [tests/integratedRouting.test.ts](../../tests/integratedRouting.test.ts)
- [geometry-architecture](../architecture/geometry-architecture.md)
- 調査基準commit `7403d0c`。原設計のDecision Dateは未確認。

## Open Questions

当時の代替案・評価・正式な採用日は未確認。現在の不具合や制約はFindingを参照。
