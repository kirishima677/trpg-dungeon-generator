# Findings

対象: 基準`211d221`、2026-11-30。製品コードの修正は今回行いません。確認済みの再現、静的根拠、推測・未計測を区別します。機械可読版は[findings.json](../../../reports/audit/findings.json)。

## AUDIT-001

**通常Documentの古い構造保存を競合として検出しない**

- 分類: Persistence / 重要度: **High** / 確信度: **Confirmed**
- 対象: `src/repository/dungeonRepository.ts` / `saveMainEditorSnapshot`
- 作業種別: bug-fix / 工数: medium / 対応工程: 3.5-03 (独立した正当性修正を先行) / 回帰リスク: medium

**根拠**

- expected revision引数と保存時比較がない。既存rowのrooms/connections等を更新する。
- scripts/audit/probes.tsをfake-indexeddbで実行。snapshot Aの部屋x=10を保存後、古いsnapshot Bの名前を保存するとx=0へ戻る。競合例外なし。
- 同じprobeで新しいMarkdownは保持し、createGeneratedはconflictで拒否した。

**影響**

- 同一Documentを複数Editor/タブで編集した場合、先行保存した構造を古い状態で置き換え得る。
- 実ユーザーデータの破損が発生したと確認したものではない。

**改善案**

- 構造revisionまたは明示CASを通常Document保存へ導入し、競合時は未保存編集を保持して確認できるようにする。
- Markdown部分保存、生成create-only Applyとは独立のバグ修正PRにする。

**必要な検証**

- 古いsnapshotの保存拒否
- 同一revisionのtransaction内更新
- 別窓Markdown保持
- 新規Applyの冪等性
- 保存失敗・競合でEditor/Undo無変更

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-002

**必須条件の多いValidatorとpreflightに変更点が集中する**

- 分類: Validation / 重要度: **Medium** / 確信度: **Confirmed**
- 対象: `src/model/generation/encounters/validation.ts` / `validateEncounterEntitiesUsingModel / preflightGeneration`
- 作業種別: refactoring / 工数: medium / 対応工程: 3.5-02 / 回帰リスク: high

**根拠**

- 独自AST規約でvalidateEncounterEntitiesUsingModelは490 physical LOC、CC177。
- Origin、Role Binding、数量、公開範囲、決定履歴、統計等を一関数で検証する。preflightGenerationは548 LOCで候補抽出と各機能の必要条件を扱う。

**影響**

- 新しいEntity/Theme/Profile条件の変更が複数の長い検証手順に及ぶ。
- 行数だけでなく異なる不変条件群と診断順序が同居している。

**改善案**

- 不変条件群ごとの小さな内部検証関数へ分け、独立ValidatorとGeneratorの別実装は残す。
- 診断順・最初の失敗・Work消費・canonical出力を変えない。

**必要な検証**

- 全既存Oracle
- 固定105ケースGolden
- 改変Planの拒否
- 診断code/順とWork比較

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-003

**Generation Workspaceが複数操作の表示責務と全Store購読を抱える**

- 分類: React / 重要度: **Medium** / 確信度: **Confirmed**
- 対象: `src/components/generation/workspace/GenerationWorkspace.tsx` / `GenerationWorkspace / GenerationSettings`
- 作業種別: refactoring / 工数: medium / 対応工程: 3.5-04 / 回帰リスク: medium

**根拠**

- GenerationWorkspaceは478 LOCでprepare/import、進捗、候補比較、出力、保存・遷移を組み立てる。
- WorkspaceとSettingsはuseStore(controller.store)で全状態を購読。既存ProfileFieldsやPreview componentは分離済み。

**影響**

- Phase 4の操作性変更が大きなJSXと複数の状態表示にまたがる。
- 進捗更新で無関係なフォーム等も再render対象になる。FPS低下の実害は未測定。

**改善案**

- 操作単位の表示を凝集した範囲で分割し、selectorと進捗表示の購読を限定する。
- Geometry memoとPlayer独立モデルを維持。計測せずに仮想化・global store統合を先行しない。

**必要な検証**

- Basic/Advanced同期
- 古いprepare/result拒否
- 候補2件・保存中固定
- Player DOM/出力
- React Profilerによる前後比較

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-004

**大規模候補のMain側再検証の負荷が未計測**

- 分類: Performance / 重要度: **Medium** / 確信度: **Strong Evidence**
- 対象: `src/generation/worker/client.ts` / `receive / restoreGeneratedDungeonCandidate`
- 作業種別: refactoring / 工数: medium / 対応工程: 3.5-04 / 回帰リスク: high

**根拠**

- Worker終了後、MainでContext・統合Plan・Document・Geometry・Scenarioを再検証する。
- 通常7部屋の再検証は既存/今回のE2E計測で観測できる。200部屋Preview単独は測定済みだが、200部屋の完全候補復元・保存の計測ではない。

**影響**

- 重い入力でMain threadの応答性が影響を受ける可能性がある。
- 現時点の大規模フリーズやメモリリークを確認したFindingではない。

**改善案**

- 検証済み大規模候補の復元、保存、Main長時間taskを先に測る。
- 証明/capabilityの境界を維持し、単純なcastや検証省略で高速化しない。

**必要な検証**

- 1/10/40/100/200の復元計測
- clone・改変・誤Recipe拒否
- 中断/遅延結果/StrictMode
- heap retainedの測定

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-005

**Native coverageをそのままSource coverageとして利用できない**

- 分類: Test / 重要度: **Medium** / 確信度: **Confirmed**
- 対象: `scripts/audit/coverage.ts` / `summarizeCoverage`
- 作業種別: refactoring / 工数: medium / 対応工程: 3.5-05 / 回帰リスク: low

**根拠**

- 監査でNode native coverageを実行。1,227 instrumented URLが315 source pathへ対応し、912のpath重複。
- tsx helper等を含み、同じファイルのbranch集計を二重計上する。既存にCoverage scriptはない。

**影響**

- raw集計を品質gateにすると分母・網羅率を誤読する。
- Statement/Branch/Function/Lineのauthored source coverageは未確定。

**改善案**

- 今回のraw/native観測とsource未確定(null)を保持する。
- 後続でsource-map対応・Worker対応のcoverage環境を評価し、既知の小さなfixtureで分母とbranchのmergeを検証する。

**必要な検証**

- 未実行ファイルの扱い
- 同一module URLの重複排除
- generated helper除外
- 期待branch数のfixture検証
- Node/E2E対象差の説明

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-006

**リポジトリ内に自動品質gateのCI設定がない**

- 分類: Development Tooling / 重要度: **Medium** / 確信度: **Confirmed**
- 対象: `.github/workflows` / `未配置`
- 作業種別: refactoring / 工数: small / 対応工程: 3.5-05 / 回帰リスク: low

**根拠**

- 基準Git treeに.github/workflowsと他のCI設定は見つからない。
- package.jsonにtest/build/lint/test:e2eがあるが、これを実行する管理下workflowはない。

**影響**

- 変更の検証が手動運用に依存する。外部の未公開CI設定の有無は未確認。

**改善案**

- 既存コマンドを利用するCIを別PRで追加する。
- 軽量検査、固定Seed回帰、実Worker E2E、重い性能測定を分ける。

**必要な検証**

- clean checkoutのnpm ci
- 実ブラウザ依存の導入
- 失敗を成功扱いしないgate
- 成果物の容量制御

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-007

**通常の型検査はtests/scripts/e2eを対象にしない**

- 分類: Development Tooling / 重要度: **Medium** / 確信度: **Confirmed**
- 対象: `tsconfig.app.json` / `include / tsconfig.node.json`
- 作業種別: refactoring / 工数: medium / 対応工程: 3.5-05 / 回帰リスク: medium

**根拠**

- app includeはsrc、node includeはvite.config.tsのみ。
- tsxテストはtranspile実行で、テスト・Fixture・CLI全体の型検査コマンドはない。Sourceへの読み取り専用--strict probeは成功した。

**影響**

- API変更時にテスト/Fixture/ツール側の型不整合をcompileで検出できない。実行テストで検出する範囲とは異なる。

**改善案**

- テスト・CLI用tsconfigを独立PRで導入し、既存type assertionの意図を確認して段階的に検査する。
- 今回の監査でproduction/testの設定や期待値を変えない。

**必要な検証**

- 既存全テスト
- Fixtureのreadonly/型契約
- Worker mjs adapterとNode/browser型の分離
- 型エラーをexcludeで隠さない

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-008

**旧接続Helperと未利用依存に削除候補がある**

- 分類: Dependency / 重要度: **Low** / 確信度: **Strong Evidence**
- 対象: `src/editor/connectors/connectorLogic.ts` / `接続候補Helper / dexie-react-hooks`
- 作業種別: candidate-review / 工数: small / 対応工程: 3.5-02 / 3.5-05 / 回帰リスク: low

**根拠**

- 全tracked entryとtype/dynamic/Workerを含むgraphでconnectorLogic.tsへの到達辺なし。
- dexie-react-hooksはlock/manifest以外の実importを確認できない。@types系の自動型利用はこの候補と分ける。
- export候補の全件数はdependencies.jsonへ記録。名前ベースの静的候補であり、public API/barrel経由を手動確認する必要がある。

**影響**

- 旧仕様の案内が現行の接続操作と混同される可能性と、不要な保守対象が残る。

**改善案**

- 文書化されたpublic API・将来利用・外部参照を確認して、不要と確定したものだけ別PRで削除する。
- 静的candidate数を削除目標としない。

**必要な検証**

- 全entry到達性
- smoke/CLI
- production bundle
- 公開APIの意図確認

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-009

**READMEの初期Model例・ロードマップが現行実装と異なる**

- 分類: Documentation / 重要度: **Low** / 確信度: **Confirmed**
- 対象: `README.md` / `データモデル / ロードマップ`
- 作業種別: documentation / 工数: small / 対応工程: 3.5-01 index / 3.5-05 documentation / 回帰リスク: low

**根拠**

- 後半のConnection例にfixedRoute、DungeonDocument例にencountersがない。
- 自動生成・Piece編集等が実装済みでも初期ロードマップは未チェックのまま。先頭のPhase 3-11解説とは一致しない。

**影響**

- 新規開発者が初期サンプルを現行Schemaと誤認する可能性がある。

**改善案**

- 現行Architecture Indexへ誘導し、初期概略と現在の型を区別する。
- 後続でREADMEの古い例を実型参照へ置換し、仕様書を実装の代用にしない。

**必要な検証**

- Markdownリンク
- 型/Symbol参照
- 現行Schemaの確認

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-010

**Runtime循環はなく、型循環は存在する**

- 分類: Architecture / 重要度: **Info** / 確信度: **Confirmed**
- 対象: `reports/audit/dependencies.json` / `cycles`
- 作業種別: observation / 工数: small / 対応工程: 3.5-02 / 回帰リスク: low

**根拠**

- Runtime-static SCCは0。dynamic/Workerを含むruntime SCCも0。
- type-only SCCは2群。Domain定義群とpublication guide群。型とruntimeを合算したSCCにはgenerationService/transfer候補も含む。

**影響**

- 型循環自体は初期化順の不具合を意味しない。module移動やbarrel変更時にruntime importへ変換しない注意が必要。

**改善案**

- type-only importを維持し、変更後もSCCを比較する。基礎型の高Fan-inだけで分割を勧めない。

**必要な検証**

- type/runtime別graph
- 既存architecture test
- bundle境界

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-011

**固定Seedの失敗と大規模生成の予算到達を基準化した**

- 分類: Generator / 重要度: **Info** / 確信度: **Confirmed**
- 対象: `reports/audit/generation-baseline.json` / `phase3-10-fixed100 / size cases`
- 作業種別: baseline / 工数: small / 対応工程: 3.5-06 / 回帰リスク: high

**根拠**

- 既存固定100 Seedの最終Candidateは84成功・16失敗。基準hashとWork/attempt/retryを保存。
- 代表規模1/8部屋は成功、32/96/200は今回の指定設定でbudget-exceeded。Preview容量の失敗ではない。

**影響**

- 全Seed成功を既存の契約と誤認してrefactorの判定をしてはいけない。上限拡大は意味変更になる。

**改善案**

- 同一105ケースの結果・hash・Workを維持し、成功率改善を目的とする変更は別仕様として扱う。

**必要な検証**

- Golden再実行・差分
- Stage到達と全体成功の分母を分離
- 失敗を成功へ黙ってfallbackしない

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-012

**重複には維持すべきValidator・Projectionの独立性が含まれる**

- 分類: Architecture / 重要度: **Info** / 確信度: **Confirmed**
- 対象: `reports/audit/duplicates.json` / `exact token windows`
- 作業種別: guardrail / 工数: small / 対応工程: 3.5-02 / 3.5-05 / 回帰リスク: high

**根拠**

- 50 tokenの完全一致窓によるProduction重複被覆は約3.75%。識別子・literalは保存して計測。
- Stage Runや検証・公開処理には似た形があるが、独立Validator、Reference Model、GM/Playerの違いには意味がある。

**影響**

- 重複率だけで統合すると検証能力・公開情報境界・Work計上を失うリスクがある。

**改善案**

- 用途が本当に同じ小さな機構だけを候補にし、ValidatorとGeneratorやGM/Playerを同じ結果生成関数へ置換しない。

**必要な検証**

- 意図的重複と構造/意味の重複を手動評価
- 異常Plan/公開sentinel/独立oracle

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-013

**Recipe単体とWorker候補全体が同じ32 MiB上限を使う**

- 分類: Worker / 重要度: **Medium** / 確信度: **Strong Evidence**
- 対象: `src/generation/worker/protocol.ts` / `parseWorkerMessage / transferredCandidate`
- 作業種別: contract-review / 工数: medium / 対応工程: 3.5-04 investigation / Phase 4 contract decision / 回帰リスク: medium

**根拠**

- Recipe検証はRecipeにcanonical32 MiB上限を適用する。Worker結果ではRecipeにPlan/Document/Reportを合わせた値へ同じ上限を適用する。
- Phase 3-11ガイドにもこの制約が明記されている。上限近くの完全に有効な候補を実生成する再現は未実施。

**影響**

- Recipe単体の受入だけでは、完成候補をMainへ戻せる容量を保証しない。
- 実際の一般ユーザー入力で問題が発生したと確認したものではない。

**改善案**

- 受入容量の契約と事前表示を整理する。Envelope容量の拡張・データ削減・検証方法変更は資源制御の仕様変更として別PRにする。

**必要な検証**

- 境界サイズ・深さ・要素数
- 実Worker clone/転送
- 失敗時の候補保持
- 検証を省略しない

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。

## AUDIT-014

**生成した編集Windowの登録に解放・上限がない**

- 分類: State Management / 重要度: **Medium** / 確信度: **Strong Evidence**
- 対象: `src/editor/editorWindows.ts` / `windows Map / openEditorWindow`
- 作業種別: lifecycle-review / 工数: small / 対応工程: 3.5-04 / 回帰リスク: low

**根拠**

- module scopeのMapへwindow名とWindowを保存するが、閉じたWindowの削除や全件pruneがない。
- GenerationWorkspaceWindowはgenerated-dungeon-<documentId>という候補ごとの異なる名前を渡す。通常の固定名Library窓とは登録数の増え方が異なる。

**影響**

- 長時間の制作で閉じたWindowの登録と参照が蓄積する構造。
- 実際のWindow/Document heapがOSで回収されないというメモリリークまでは未計測。

**改善案**

- 閉じた登録のpruneや適切な上限を検討し、同じDocumentを既に開いている場合のfocus再利用を維持する。
- 閉じる・再度開く・多くの異なるDocumentを開くケースをブラウザで計測する。

**必要な検証**

- 固定名窓のfocus再利用
- closed登録の解放
- 異なる生成Documentの反復open/close
- 保存済みDocumentと未保存Editorを置き換えない

依存: 他Findingの実装完了は必須としない。共有Golden/不変条件を先に確認する。
