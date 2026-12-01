# ADR-0023: 品質ゲートの証拠と解析Goldenの入力契約

- Status: Accepted
- Date: 2026-12-02
- Decision Date: 2026-12-02
- Record Type: Contemporary
- Subsystem: Quality Tooling / CI
- Related Issues: AUDIT-005, AUDIT-006, AUDIT-007
- Related Pull Requests: None
- Related Documents: [品質設備の評価](../audits/phase-3.5/tooling-refactor/results.md)、[Baseline](../development/quality/baseline-management.md)
- Supersedes: None
- Superseded By: None

## Context

既存の品質ゲートはFindingの同一性と生成Goldenを追跡する。最新の実行証拠、破損、部分計測を区別する必要がある。

## Problem

必須ツールの未実行、壊れた結果、古い証拠を区別する。歴史的複雑度の基礎値と分位点を設備改訂後にも再現する。

## Constraints

製品と品質の既存Baseline、閾値、除外、公開契約を保護する。

## Decision Drivers

欠測と測定済みの0の区別、実行証拠の整合性、再現性、既存設備の再利用と実行コスト。

## Considered Options

プロセスの終了コードだけで判断する案、汎用schemaエンジンに置換する案、既存入口で使用フィールドを検証する案を比較した。

## Decision

Baseline/Tool出力の構造と各CI groupの必須結果を検査する。生成比較は旧ファイルを除去してから実行し、commit・基準fingerprint・差分を検証する。CIはReportの存在とアップロードも確認する。補助比較は構成、scope、Tool版、計測成功がそろう入力を評価する。破損は評価不能を出力して非0終了する。

## Rationale

現行CLIとReport形式で誤判定の起点を限定できる。Micro Goldenと公開済み04-Aを正解にし、集計器で期待値を自己生成する循環を避ける。

## Consequences

欠損・未計測・部分計測の比較では判定を保留する。比較用Reportの読取り契約と少数のFixtureが保守対象として加わる。

## Invariants

重複Findingの件数と既存identityを維持する。複雑度は補助の調査指標とし、必須品質条件・生成Goldenを置換しない。

## Verification

正常、破損JSON、未対応版、必須結果欠損/重複、古いGolden、timeout、signal、同一Refおよび歴史的Goldenを検証する。

## Reconsideration Criteria

Reportの版、対象ツールの終了規約、比較可能性の定義、必要な再現性が変化したときに再評価する。

## Evidence

- [入力契約](../../scripts/quality/artifactContracts.ts)、[対照テスト](../../scripts/quality/artifactContracts.test.mjs)
- [歴史的Golden](../../tools/quality/fixtures/complexity-history/domain-review.json)、[再現手順](../audits/phase-3.5/tooling-refactor/reproduction.md)
- [CI](../../.github/workflows/ci.yml)

## Open Questions

全Report schemaの移行、Semantic Lineage、Node/Browser Coverageの統合、Worker Heapは個別に評価する。
