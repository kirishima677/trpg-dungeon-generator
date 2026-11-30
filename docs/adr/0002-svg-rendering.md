# ADR-0002: SVGを用いたグリッドとダンジョン描画

- Status: Historical
- Date: 2026-12-01
- Decision Date: Unknown
- Record Type: Retrospective
- Subsystem: Geometry / React
- Related Issues: None
- Related Pull Requests: None
- Related Documents: [geometry-architecture](../architecture/geometry-architecture.md)
- Supersedes: None
- Superseded By: None

## Context

部屋・接続・通路・選択とズームを同じ座標系で表現し、出版用の図形へつなぐ。

## Problem

Geometry / Reactの境界と変更時に保護する条件を、コードと根拠から追跡できるようにする。

## Constraints

既存のRecipe、保存互換性、乱数・Work・独立Validator・GM/Player分離を維持する。Lost Update修正は別工程とする。

## Decision Drivers

再現可能性、境界の明確さ、検証可能性、現行実装との整合、局所的な変更のしやすさ。

## Considered Options

Canvas/WebGLによる一括描画。 当時これらが議論されたかは不明。

## Decision

画面はSVGベースのGridCanvasと描画部品を利用する。図形計算と表示上の強調を区別する。

## Rationale

確認できる現行実装と資料を記録する。当時の議論・採用理由は未確認。以下の利点や比較は本記録時点の設計評価であり、過去の発言を再現したものではない。

## Consequences

SVGの属性とDOMをテストできる。大量ノードの負荷は別に実測し、SVG採用だけを性能保証にしない。

## Invariants

不変条件の詳細は[互換性と保護対象](../audits/phase-3.5/invariants-and-compatibility.md)を参照。構造整理と仕様変更を混同せず、Goldenの無断更新をしない。

## Verification

Evidenceのコードと既存テストを読み、関連する品質groupと必要な個別分析を実行する。自動検証の成功は全入力の意味的な正しさの証明ではない。

## Reconsideration Criteria

境界・保存形式・性能要件・利用条件の変化、または既存の検証で契約を維持できない場合。判断変更は新ADRへ記録する。

## Evidence

- [src/components/canvas/GridCanvas.tsx](../../src/components/canvas/GridCanvas.tsx)
- [src/editor/grid.ts](../../src/editor/grid.ts)
- [geometry-architecture](../architecture/geometry-architecture.md)
- 調査基準commit `7403d0c`。原設計のDecision Dateは未確認。

## Open Questions

当時の代替案・評価・正式な採用日は未確認。現在の不具合や制約はFindingを参照。
