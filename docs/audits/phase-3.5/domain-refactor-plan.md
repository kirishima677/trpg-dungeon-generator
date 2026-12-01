# Phase 3.5-04: 調査と改善計画

2026-12-01。開始点はPhase 3.5-03をマージしたmaster `e1622cd`。開始時clean。AGENTS、元Finding、品質ガイド、ADR-0003/0004/0006/0007/0008/0012/0014/0019、Domain/Geometry/Generator/変更ガイドを確認した。元の監査報告は書き換えない。

## 開始時の検証・選定根拠

`quality:fast`、`quality:gate`、`docs:check`、`analyze:all`、Git blobの`audit:codebase`が成功。必須範囲はSource型エラー0、既存型診断59、ESLint 2,773、Markdown 102、Runtime SCC 0。Node 1,321、Quality Unit 11、必須Tool fixture 12、E2E 7、Compatibility subset 129が成功。105 Goldenは全一致し、固定100 Seedの84成功/16失敗を保持した。

専用ESLint/SonarJSの実測では、preflightGenerationはCC 92・Cognitive 125、validateEncounterEntitiesUsingModelはCC 186・Cognitive 125。旧監査の独自CC（177等）と同じ測定方式とは扱わない。Domain全体のLint候補は118件で、不要条件60、unsafe member23、unsafe argument11、unsafe assignment10、不要assertion8、unsafe return6。重点2ファイルのLintは計1件だが、nullable参照の多数の断定と複数責務があるため、単純な件数順ではなくAUDIT-002の変更集中を優先する。

## 改善候補と検証

| Item | Module / Symbol | Evidence | Risk | Proposed Change | Verification |
|---|---|---|---|---|---|
| B1 / AUDIT-002 | generation/preflight / preflightGeneration | 設定参照、Room材料、候補、隣接/Graph/床面積、Faction/Encounter、診断を一関数へ集約 | Medium | 責務ごとの内部moduleと短い順序付きfacade。公開型/関数は互換re-export | 20入力の完全出力hash、診断順、定義参照、凍結、105 Golden |
| A1 | preflight / contents Record | Object.fromEntriesをContentKind Recordへassertしている | Low | 有限kindの網羅的Recordを型検査し、既存CONTENT_KINDS順に評価 | key順・候補順・全結果hash、TypeScript |
| B2 / AUDIT-002 | encounters/validation / validateEncounterEntitiesUsingModel | Origin/Role/数量/公開/抽選/Skip/統計が混在 | High | Validator専用の段階へ分離。検索側へhelperを共有しない | 30入力の最初のError・Work tick列・metrics・中断・サイズ境界、既存改変Plan/Oracle、105 Golden |
| A2 | 同Validatorのnullable参照 | rejectがneverでも局所arrow定義では型の絞り込みが不明瞭 | Medium | 明示したnever関数で既存rejectを表し、既存guardで証明できるnon-null断定を除く | 条件と順序は不変、strict型検査、改変入力とError比較 |
| C1 | Geometry / 座標・方向・距離 | 実占有/BBox、回転offset、Connector scope、独立判定で意味が異なる | High | 今回は共通化しない | 既存Geometry・Routing・非矩形Oracleと固定通路の回帰を維持 |
| C2 / AUDIT-008 | connectorLogic / Knip候補 | 旧Helperの到達辺はないがDomain重点外、文書と旧APIの整理も必要 | Low | 今回削除しない。未使用候補数を削除目標にしない | type/dynamic/barrel/Worker/CLI/文書を後続cleanupで再確認 |
| D1 | ID brand、Stage統合、全immutable化 | 既存の境界DTO・Stage失敗・Mutation用途は異なる | High | 大量castや共通genericを導入しない | JSON/Recipe、各Stage独立Validator、Work/Retryの保護 |

意味と変更理由が明確な候補だけを実装する。preflightは必要条件だけを検査し、構成/配置/通路/勢力/Encounter探索を追加しない。Validatorでは既存の検査式、正規化、繰返し、最初の失敗、run.tick、最終再計算をそのまま保つ。型改善のための新規入力拒否・許容範囲変更はしない。

## 変更前Characterization

[ケース定義](../../../tests/fixtures/domainRefactorCases.ts)の20 preflight入力と30 Validator入力を、製品変更前の実装で実行して[初回期待値](../../../tests/fixtures/domainRefactorCharacterization.ts)を取得した。自動更新経路はない。

Preflightは候補と診断を含む全出力のhash、入力hashと診断順を保持し、入力不変・凍結・定義参照同一性を確認する。Validatorはrequired/Encounter/optionalの全Originを持つ有効Plan、複合不正、参照・数量・所属・抽選・Skip・統計・不正shape、予算0/途中・中断・12 MiB境界を検証する。Workの総量だけでなく全tickの順序を記録し、乱数要求を禁止する。2テスト内の50ケースであり、テスト件数へ50件を加算しない。

生成の比較基準は既存105 Goldenを変更せず使用する。性能は同じCLI・入力・Seedを3試行ずつ測り、Stage時間とWorkを区別する。Before/Afterで異なる成功Seedへ入れ替わることを認めない。未計測の保持heapや端末別性能を推測しない。

## Findingの分類と境界

| ID | 今回の扱い |
|---|---|
| AUDIT-001 | 前工程で修正済み。Repository/DB v8/編集セッションは変更せず回帰を保護 |
| AUDIT-002 | Domain/Generator対象。重点2関数の責務分離と型改善 |
| AUDIT-003/004/013/014 | UI/Worker・寿命・転送/性能。3.5-06へ継続 |
| AUDIT-005/006 | 前工程でCoverage定義・CIを整備済み。本工程でも実測を利用 |
| AUDIT-007 | Test/CLI型の既存負債。3.5-07へ継続。今回の新規診断は許容しない |
| AUDIT-008 | 未使用の個別評価候補として記録、runtime依存削除はしない |
| AUDIT-009 | 重点範囲の現行資料を更新。元の履歴は維持 |
| AUDIT-010/011/012 | Runtime循環0、固定失敗と独立Validator/Projection重複を保護 |

RNG、候補/neighbor/comparator、Work、Retry、Routing形状、必須/任意Group、Definition/Instance/Snapshot、GM/Player、JSON/Recipe、Worker/Applyの意味は変更しない。既存のStage別module分割がある領域へ形式的な変更を追加しない。

## 進め方

初回計測とCharacterizationを先にコミットし、preflight、Encounter Validatorの順に局所変更する。各変更後に対象テスト・型/Lint・関連解析と105 Goldenを比較する。差異は最初のStage/診断/Workから追跡し、Baselineの変更で回避しない。重要判断はADRへ、現行構造はArchitectureへ、対応状態とSkill候補は完了記録へ分ける。
