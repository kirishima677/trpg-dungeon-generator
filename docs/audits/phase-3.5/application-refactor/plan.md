# Phase 3.5-05: 改善計画と開始時の証拠

2026-12-01。PR #42はマージ済み。最新master `c3bf78078dca129234d25b0af7388d58b335d734`から`codex/refactor-application-and-repository`を作成した。開始時clean、既存checkoutを使用。AGENTS、ADR-0019/0020、04/04-A、Application/保存契約・Catalog・Change Guide・Findingを確認した。

## 選定と非対象

| 対象 | 根拠 / 変更理由 | 実施 / 検証 |
|---|---|---|
| generationService / generateDungeonCandidate | CC22 / Cognitive25。実行制御が、組立後の工程記録・予算会計も兼ねる | 会計と工程記録を副作用のないhelperへ分離。失敗診断の上限・能力登録・保存のWeakMapは現在のownerに残す。6入力でreport全文hash・Work・到達phase・観測者失敗を固定 |
| dungeonRepository / normalizeStructure | CC21 / Cognitive10。旧Editor入力の補完方針が同じfileのCAS transactionと混在 | 純粋なmain-editor adapterへ移動し、比較→補完→検証→保存のtransaction内呼出順は保持。関数そのものを複雑度目的に分割しない |
| EditingSnapshot / AUDIT-002-F2 | snapshot metadataと段階結果の読取側にも変更可能な型が公開される | readonly property / ReadonlyMap / ReadonlySetの読取view、書込ownerには必要なmutable参照を残す。型fixtureで許可/拒否を検証。Runtime guard/順序変更なし |
| 比較設備 / Skill | 前回は分布・Adjusted・境界順位を個別集計した | 既存ESLint結果の補助集計とcompareを再利用可能にする。新規gate/閾値なし。初期complexity-change-analysis Skillをrepoへ配置しAGENTSから案内 |
| CAS / DB v8 / Editing single flight / Apply能力 | 既存契約と回帰がある。大幅変更の根拠なし | transaction/UUID/通知complete/epoch/WeakMapの意味と寿命を調査し保持。Generic Repository/DI Container/Serverは追加しない |
| Library / Import・Export / Projection / Worker | 領域ごとに有効な契約・独立検証がある | 現状棚卸し・Owner/副作用/Errorと残存差異を記録。既存公開境界を共通化しない。必要性のない形式的変更を作らない |

F2のphase順を完全に表すopaque state machineや新規依存gateは採用しない。既存呼出元が限定され、readonlyの局所改善に利益がある。新たな依存RuleとBaseline承認を伴う変更は今回の必須条件にしない。内部importの統制は評価し、維持する境界と残存リスクを明示する。F1の拒否経路は今回触らず3.5-07へ引き継ぐ。

## 開始時検証

最新masterでquality:fast / quality:gate / analyze:allとimmutable Git解析を実行した。正式Beforeはignored cache `node_modules/.cache/quality/application-refactor/before-*`の実測値を採用する。Source型0、既存型診断59、ESLint2,772、Markdown102、Runtime循環0、Node1,323、E2E7、105 Golden完全一致を確認した。前回の参考値を最新実測と置換しない。

## 変更前Characterization

10 Repositoryケースは、旧版の省略/空配列/Entity metadata/Room Theme、既存Markdown保持前の検証、CAS競合/不存在のfirst-error、空名の既存正規化を記録する。6 Applicationケースは成功、Clock/ID factory失敗、組立/検証での中断、timing observer失敗を公的入口から実行し、report/document hashとphase/Workを比較する。16ケースを2テストで実行し、16テストと数えない。

初回未コミットのケース作成時、空名が拒否ではなく既存正規化で受け入れられることを確認した。ケース名を訂正し、複合不正は数値MarkdownにしてCASの先行拒否を確認した。製品変更前に期待値を取得・コミットし、その後は自動更新しない。既存Test/Golden/Baselineは変更しない。

## 変更単位と判定

Characterizationを先にコミットする。Repository adapter、Application report、readonly境界、計測設備/Skillの論理単位で検証する。Source型/Lint/依存・関連回帰と105 Goldenを比較し、差異は最初の段階・Work・保存内容から追跡する。最終はquality:fast / quality:gate / analyze:all / docs:check / CI、規模・Lineage・分布・結合度・Coverage・Owner/順序・仮想変更を評価する。ファイル/関数/到達依存が増えた費用も説明し、最終マージ評価はA/B/C/Dで独立に判定する。
