# Subsystem別の確認範囲と評価

対象: `211d221`、2026-11-30。As-Isの確認と後続案を分けます。関連: [監査索引](README.md)、[Finding](findings.md)、[Architecture](../../architecture/README.md)。

## Domain・Geometry・Generation

Factory/Normalizer/Resolver、実セル回転、Connector・衝突・A*・Network、Profile/Recipe、7 Stageと統合層の入口・状態・独立Validatorを追跡しました。全trackedファイルへAST/LOC/import解析を実施したことと、全行を手動精査したことは同義ではありません。手動調査は主要境界・高複雑度関数・呼出し経路を優先しています。

DomainからReact/Zustand/Repository/DBへのruntime依存は検出していません。純粋Geometryがeditorディレクトリにあるため、ディレクトリ名だけの理想レイヤー判定は不適切です。readonly型・deepFreeze・WeakSet/WeakMapの構築済み判定を用途別に使っています。IDは多くがstringで、型だけでDefinition/Instanceを取り違えない保証はできません。例えばRoomFactionAssignmentはstatusとoptional controller属性の組合せをNormalizerで検証します。

Validatorの大きさとpreflightの複数責務をAUDIT-002へ記録しました。必要な独立条件まで共通化してはいけません。各RunのWork/abort/diagnosticは似ていますが、code・metrics・消費箇所が異なり、機械的なBase Class統一を推奨しません。Graph/Placement/Encounterで共有するdistinct matchingは同一の必要条件機構として既に再利用されています。

[Generator解説](../../architecture/generation/algorithms.md)で入力/出力、ハード・ソフト制約、探索順、データ構造、stop/retry、validator、計算量の支配要因、関連テストを対応付けました。固定100 Seedと上限規模失敗はAUDIT-011で意味を保護します。

## Application・Repository・保存

prepare/generate/apply、ID mapping、Snapshot変換、Role/Origin変換、固定経路・Networkの再構築、独立Scenario文書、create-only transactionを確認しました。LibraryにはCASがあり、通常Document構造保存にはありません。AUDIT-001は実probeで再現しました。

Markdownの部分保存は構造と互いに上書きしない経路ですが、同じ構造を二つのEditorが保存する問題とは別です。`save`全体置換、`saveMainEditorSnapshot`構造部分、`saveMarkdown`本文部分の契約を区別します。直接書込Use Caseを全て単一の抽象Repositoryへ再設計する根拠は、今回の監査からは出していません。

Document JSON 1.8.0/旧版、DB v7、Library JSON、Recipeの版は異なる軸です。[既存互換性テスト129件](../../../reports/audit/compatibility.json)で、移行、再読込、Origin、Snapshot、固定経路、公開分離等を再確認しました。

## UI・Zustand・Worker・CSS

Appのlazy query route、既存Editor、Library Editor hook、Generation、出版・Markdown別窓を確認しました。Editor StoreとGeneration Storeは独立です。生成の2候補・20履歴と閉じる際の解放、古いprepare/resultの拒否、保存中の候補固定をテストで確認しました。

Workerの起動/ready/start、typed result、異なるRecipe拒否、強制終了、listener解放、StrictModeをNode実Workerと本番E2Eの両方で確認しました。Main側の候補復元は意味検証を繰り返すため、AUDIT-004で大規模の計測不足を明記しています。Recipe/全候補で同じ32 MiB制限を使う点はAUDIT-013です。Window登録Mapは候補ごとに異なる名前が増え得るため、Store cleanupとは別にAUDIT-014へ記録しました。

GenerationWorkspaceの複数表示責務・全Store購読はAUDIT-003です。実測していないFPS低下を確定問題とは報告しません。CSSは画面別stylesheetとinline styleが混在し、全体token/theme統一や全画面dark modeは確認できません。今回はデザイン・Component動作を変更しません。

## 公開境界・入力

Raw Document→audience extraction→Geometry/Guide/HTML/ZIPの経路を追跡しました。PublishSnapshotは全GM Documentを渡す内部channel envelopeで、Player-safe projectionではありません。Mapの公開時にsecretと接続口を先に絞ること、Entity/Faction/Encounter公開説明、生成Player DOM全体の除去を確認しました。

巨大/深いJSON、重複key、特殊prototype、版/参照、Markdown sanitize、ファイル名、Worker shapeの拒否経路と既存異常系を確認しました。新たな情報漏洩を再現していませんが、全入力/全ブラウザの包括的security auditではありません。npm auditの取得時点では既知脆弱性0件、更新なしです。

## テスト・開発環境

基準はNode 1,287件、Playwright4件。動的ケース生成と宣言数を分け、RegExp.testをテスト宣言へ誤計上しないようimport bindingを確認する監査ツールテストも追加しました。Oracle、固定Seed、独立Reference、実Workerとstub、fake DBと実ブラウザの役割を区別しました。

Source Coverageの確定値は未取得です。Native coverageの重複分母を発見し、誤った率をgateへ使わない形式で保存しました。CI workflow、tests/scripts/e2eの全体型検査は既存設定にありません。AUDIT-005〜007で具体化しています。
