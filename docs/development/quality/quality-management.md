# 品質判断の役割

Mandatoryは機械的に判定できる契約、Advisoryは調査候補、Metricsは測定値、Periodic Auditは工程の節目の評価です。検出件数・LOC・Coverageを一つの品質scoreに合成しません。

専用ツールは標準的な解析、自前監査は固定Seed、Plan/Report/Work/Markdown、互換性、履歴などを担当します。比較する際はscope、version、type-only、重複の分母を一致させます。依存の型SCCと実行時SCCを区別し、計算できなかった値を0へ置換しません。

```mermaid
flowchart LR
  Code[Source] --> Tools[Dedicated tools]
  Code --> Audit[Project audit and tests]
  Tools --> Report[Normalized report]
  Audit --> Report
  Report --> Gate[Mandatory gate]
  Report --> Review[Human and AI review]
```

共通Findingにはtool/rule/path/symbol/severity/confidence/gate/fingerprint/baselineStatusを保持します。source位置・trace・native SARIFは別に保持し、同一問題だと確定しないツール間のFindingを勝手に一つへ潰しません。

Tool状態はsuccess/findings-detected/configuration-error/execution-error/unavailable/skipped/timeout/unsupportedを区別します。必須Toolが実行不能ならFailです。任意Toolの失敗はmandatory判定を変更しませんが、任意分析コマンドは非0で未実行を報告します。

レビューでは、問題の再現、意図的な独立性、framework entry、未調査候補、設定誤りを区別します。未使用・重複・複雑度の候補をそのまま削除や分割の指示としません。修正はFindingを根拠に別PRへ分けます。

関連: [ADR-0013](../../adr/0013-dedicated-custom-analysis.md)、[ADR-0014](../../adr/0014-gates-and-ratchets.md)。
