# Phase 3.5-04 マージ妥当性の判定

**B: Merge with Follow-up**。対象は[PR #42](https://github.com/kirishima677/trpg-dungeon-generator/pull/42)、評価した製品refは`315a4f4`。[定量・構造分析](complexity-review.md)、[仮想変更](change-impact-scenarios.md)、[再現性](reproduction.md)が根拠。分析追記commitによる製品差分はない。最終判断は人間が行い、この作業ではPR作成・マージ・追加リファクタリングを実行しない。

## 判定理由

分岐のほとんどは移動した。CC総和+20はFunction基礎値+19とordered loop+1で説明できる。p95の9→10は母集団と分位境界による。旧関数の悪化は確認0だが、それだけで成功とはしない。PreflightのCognitive全familyは+4、Validatorは−24、call深さ/内部export/推移依存は増えた。全体理解の費用はMixedである。

責務の入口、nonnullの型表現、Originのlocalなネスト、個別変更の調査範囲には改善がある。独立ValidatorとGenerator判定の共通化はなく、元の条件を省略していない。105の個別比較、Work/first-error trace、互換性、保存競合、GM/Player、実ブラウザ、PR HEAD CIが不変条件の保護を支持する。完全な正しさや全入力保証とは扱わない。

共有状態は元の単一pass内のMap/Set/run/diagnosticsで、新しいglobal/RNG/Search stateは確認されない。順序はfacadeと返却型・資料へ明示され、呼出箇所も限定される。したがって新しい管理不能な結合を理由にHoldする証拠はない。ただしphase順の型/依存Ruleによる強制はなく、後段の拒否経路に既存の検証gapがあるためAよりBが適切と評価する。

## 後続Findingと改善提案

| Priority / ID | Problem / Evidence | 扱い・提案 | Risk |
|---|---|---|---|
| Medium / AUDIT-002-F1 | draw4つの拒否if、Entry欠落/Skip理由の一部が未到達。矛盾Characterizationは前段で拒否 | 後続3.5-07で対応可能。既存guardを全て満たして対象拒否へ到達する改変Planを設計し、最初のErrorとWorkを検証。変更時は優先 | テストが前段拒否で見かけ上成功する可能性。期待値の無条件更新を避ける |
| Low / AUDIT-002-F2 | 新export面とMap/Set bundleがphase順を型で保証しない。残るMap.get!3個、state/coverage参照が根拠 | 後続3.5-05/07で契約表現を検討。読取段のReadonlyMap/ReadonlySet、限定bundle、内部import境界が実効的か評価 | 大量generic/brand/新規Runtime guardでかえって複雑化し、Workや拒否順を変える恐れ |
| Medium / 既存AUDIT-003/004/013/014 | 変更外Workspace/出版UIに高CC・低Node coverage候補。Worker寿命/heap未評価 | 予定の3.5-06/08で実ブラウザと寿命・情報分離を調査。今回の新規退行としない | Node率だけでUIの無検証を断定しない |
| Optional / 補助指標 | Function数やcolumn/lineageを失うとp95・移動を誤解する | 将来の品質設備候補。Adjusted/lineage/境界順位、高CC×未到達拒否を併記する価値を複数事例で確認 | 一律の新gate・閾値変更・数値目的の分割は避ける |
| 維持 / 独立性 | Generator/Validator/Oracle、GM/Playerの異なる判断 | 本質的な検出・公開境界として維持。重複率目的に共通化しない | 同じ誤りの共有 |
| 効果不足 / draw共通化 | Encounter/Optionalでstatus集合・limit・設定の意味が異なる | 現時点では実装提案しない。必要性の証拠なくgeneric化しない | 特例parameterが増え独立性・読解性を損なう |

マージ前の製品修正・追加リファクタリングが必要な確認済み問題はない。F1/F2は改善の許可ではなく、分析による提案と追跡項目であり、実装には別途承認が必要。抽選/Entryの意味を変更する作業を行うなら、該当拒否へ到達するテスト設計を先に確認する。

## 許容する残存リスク・未評価

既存の型診断59、Knip候補（公開型を維持した+2を含む）、必要条件の多さ、未到達の拒否枝、unknown JSONとclone as、Map前提、Workerを含むCoverageの範囲限界を残す。保持heap/Peak、端末別性能、全入力、実作業時間・AI Token・認知負荷は未評価。これらを今回解消したとは報告しない。

ADR-0020のAccepted判断は変更しない。今回の分析は採用理由を独立に評価する追補であり、Supersedesを作る設計変更ではない。文書StatusはUpdated（分析・Finding・索引へのリンク）。製品構造・契約が不変のためSchema/保存/ユーザー操作資料の変更はNot Applicable。分析に必要な文書を明示承認なく延期していない。

## 後続工程へ

3.5-05はphase結果とRepository/Projection/Model境界を混同せず、F2のreadonly/所有を必要な箇所で評価する。3.5-06は既存UI/Worker負債と実ブラウザ・保持heap。3.5-07はF1と型/Fixture/unused候補の個別確認、3.5-08は同一ref/設定/Seedによる全体再評価。数値を下げるための基準更新は行わない。

CIと最終差分検証の結果は分析本体の実行記録へ追記する。PR HEAD時点の[既存PR CI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/46541150116)はsuccessである。今回の文書追記後の検査は別の記録として扱う。
