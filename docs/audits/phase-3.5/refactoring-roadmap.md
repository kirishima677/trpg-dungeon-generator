# Phase 3.5-02以降の具体的な作業計画

対象: `211d221`、2026-11-30。As-Isの確認と後続案を分けます。関連: [監査索引](README.md)、[Finding](findings.md)、[Architecture](../../architecture/README.md)。

## 計画改訂（Phase 3.5-02）

利用者の次工程仕様により、品質管理・ADRを新Phase 3.5-02として先行します。現行番号と旧番号の対応・完了条件は[改訂計画](../../development/quality/phase-3.5-roadmap.md)を参照してください。以下はPhase 3.5-01で記録した旧番号の詳細案です。測定値・Finding IDは変更しません。

## 優先順とGate

1. 基準と再現手順を確認し、AUDIT-001の正当性修正を独立PRで先行する。通常構造保存の仕様修正は純粋refactorに混ぜない。
2. Domain/Validatorの凝集度を改善する。乱数・候補順・Work・検証独立性を維持する。
3. Application/Persistenceの境界を、実在する問題に絞って整える。全面DI/Repository Framework化をしない。
4. UI/Store/WorkerとWindow lifecycleを整理し、大規模性能・容量は測定と契約判断を先にする。
5. Coverage/型/CI/Fixtureとunused候補を整え、最終に同条件で比較する。

対象は下記の実Findingです。各PRは目的・非対象・不変条件・検証結果を独立記述します。仕様変更が必要ならGolden差をrefactor成功として隠しません。

## Phase 3.5-02: Domain・Generator

- **対象**: AUDIT-002、008の旧Helper候補、010/012の保護事項。
- **目的**: Encounter/Scenario/preflightの異なる不変条件群を読みやすくし、Phase 4で条件追加を局所化する。
- **Module/予定ファイル**: `generation/encounters/validation.ts`、`scenario/validation.ts`、`preflight.ts`と必要な内部helper。`connectorLogic.ts`は参照意図を先に確認。
- **前提**: 105ケースGolden、CC規約、改変Plan/独立Oracleを取得済み。Sourceのみのunused判定でpublic APIを削除しない。
- **非対象**: 選択アルゴリズム、乱数stream、探索順、制約緩和、全Generator共通Base Class。
- **手順**: 検査の責務表→条件群ごとの関数抽出→診断順とtick維持→小さいPRごと比較。既存のmatching等は再利用するがGeneratorとValidatorを同じ結果作成機構へ置換しない。
- **検証**: Domain全テスト、独立Oracle、改変Plan、GoldenとWork、型/runtime SCC。
- **完了**: 同一105結果、診断/Workの差なし、責務が追跡可能。LOC低減だけを完了条件にしない。
- **リスク/PR単位**: 高。Encounter検証、Scenario検証、preflightを分ける。旧コード削除は別PR。

## Phase 3.5-03: Application・Repository

- **対象**: AUDIT-001を先行。Assembly/Mapping/Markdownの既存保護を回帰対象にする。
- **目的**: 同一Documentの古い構造保存を、競合として検出し編集を保持する。
- **Module/予定ファイル**: `repository/dungeonRepository.ts`、必要なRepository port、`MenuBar`の保存回復、Document保存テスト。必要なら構造revisionの設計資料を追加。
- **前提**: fake DBの現象を自動再現。updatedAtはMarkdownも更新するため、単純CASで正当な別領域更新を不必要に拒否しない設計が必要。
- **非対象**: 生成アルゴリズム、JSON/DBの無条件version変更、既存Documentへの生成部分適用、全Libraryの一斉抽象化。
- **手順**: 期待する競合契約→transaction内比較方式→失敗/競合のUI回復→Markdown/Applyとの分離確認。永続属性が必要な場合は互換migrationを別に評価する。
- **検証**: stale A/B、同じ構造の別窓Markdown、rollback、保存再試行、新規create-only、既存JSON往復、Undo非破壊。
- **完了**: 先行した構造編集を黙って失わず、競合時に未保存変更を保つ。Goldenは不変。保存競合の新期待値は正当性修正として説明する。
- **リスク/PR単位**: 中。契約・transaction・UI回復を一つのreview可能なbug-fix PRへ。追加の責務整理が必要なら後続PR。

```mermaid
sequenceDiagram
  participant UI as Workspace
  participant App as Apply Service
  participant Repo as Repository
  UI->>App: save verified candidate
  App->>Repo: create-only transaction
  Repo-->>App: save-failed
  App-->>UI: keep candidate, show failure
  UI->>App: save retry, no regeneration
  App->>Repo: create-only transaction
  Repo-->>UI: saved
```

この図は既存の生成保存回復です。通常Editorのstale保存は未解決なので、この図だけでCASを実装済みと見なしません。

## Phase 3.5-04: React・Zustand・Worker

- **対象**: AUDIT-003、004、013、014。
- **目的**: 生成画面の操作単位、購読、Window lifecycleを整理し、大規模の計測不足を埋める。
- **Module/予定ファイル**: `components/generation/workspace/GenerationWorkspace.tsx`、`GenerationSettings.tsx`、`generation/workspace/store.ts`、`generation/worker/client.ts`、`editor/editorWindows.ts`、E2E harness。
- **前提**: 既存Basic/Advanced・Player privacy・2候補/20履歴・StrictMode・保存遷移のE2Eを維持。
- **非対象**: 新しいglobal Store、EditorとGeneration統合、Workerなしfallback、見た目の全面変更、Main検証の単純削除。
- **手順**: progress/selectorsを分離→操作単位の表示抽出→closed Window登録のpruneとfocus再利用テスト→大規模復元/保存/heap計測。必要な場合だけ追加のmemo化等を選ぶ。
- **容量の別判断**: AUDIT-013のEnvelope受入は契約変更の可能性がある。調査・上限表示・Protocol/資源制御案を先に示し、拡張は別の仕様PRとする。
- **検証**: 古いprepare/result、cancelとresultの競合、保存中切替、二重保存、Window open/close、実Worker、本番build、Player DOM/出力、1〜200部屋の描画・復元・保存を分けた測定。
- **完了**: 既存操作/公開範囲が不変、購読責務が限定され、Window登録が増え続けない。性能差は同環境の実測で説明。
- **リスク/PR単位**: 中〜高。UI分離、Window lifecycle、大規模計測、容量契約を別PRへ分ける。

## Phase 3.5-05: Test・Fixture・Tooling

- **対象**: AUDIT-005、006、007、008の依存候補、009。
- **目的**: Source Coverageの分母、テスト/CLI型検査、継続CIを整備する。
- **Module/予定ファイル**: `package.json`、独立test/tools tsconfig、CI workflow、coverage config、必要なtest helper、README。
- **前提**: 現行のOracle、fixture由来、runtime件数と宣言数を把握。少数の独立期待値fixtureでcoverageの正しさを確認する。
- **非対象**: tests削除による速度向上、期待値の機械更新、Productionから期待値を作るOracle置換、大規模dependency update。
- **手順**: Coverage toolのsource map/Worker mergeを評価→test/tools型検査→CIの軽量/重いjob分離→本当に不要な依存/Helperだけ削除→資料更新。
- **検証**: 未実行ファイルとgenerated helper、Node/browser型、全テストと実Worker E2E、smoke、imports、npm ci。独立性が異なるtestを重複だけでまとめない。
- **完了**: 間違ったcoverage率をgateにせず、対象と欠測が明確。CI失敗を成功扱いしない。不要候補は確認したものだけ扱う。
- **リスク/PR単位**: 中。coverage、型、CI、unused/dependency整理、documentationを分ける。

## Phase 3.5-06: 最終検証

- **対象**: 全Findingの対応結果とAUDIT-010〜012の不変条件。
- **目的**: Before/Afterを同じ条件で比較し、意図した差と未達を示す。
- **予定ファイル**: 新しいafter report directory、Architecture/監査索引、検証報告。基準Goldenの自動上書きはしない。
- **前提**: 02〜05の各PRの目的、仕様変更、測定環境を追跡できる。
- **非対象**: 成功率・Work・公開条件の差をrefactorとして正当化すること。
- **手順/検証**: 全Node/Integration/E2E、固定105 Golden、Schema往復/IndexedDB、Geometry、公開全成果物、Worker、Bundle、LOC/CC/SCC/duplicates、UI/heapの同条件測定、link/Mermaid検証。
- **完了**: 基準と同一の意味、または独立bug-fix/仕様変更として説明済みの差のみ。未測定/nullは未測定のまま開示する。
- **リスク/PR単位**: 低（検証）〜高（差の判断）。最終比較と文書更新のPRとしてまとめる。
