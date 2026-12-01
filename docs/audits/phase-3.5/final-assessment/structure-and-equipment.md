# 構造の初期・最終比較と品質設備

初期と最終のGit blobを本工程の同じNode、TypeScript、ESLint、SonarJS、分類条件で再計測した。CCはESLintの関数スコア、CognitiveはSonarJSの関数内の正値。初期監査で用いた独自ASTのCCとは定義が異なる。初期の型付き分析やauthored Coverage、現行gateの速度の基準は未取得。比較データには欠測と実測を保持する。[比較データ](../../../../reports/quality/final-assessment/comparison.json)

## 規模と配布物

| 範囲 / 指標 | 初期 | 最終 |
|---|---:|---:|
| Git追跡ファイル | 630 | 968 |
| Production Source（全file / SLOC） | 348 / 36,356 | 371 / 37,000 |
| Test（Fixtureを除きE2Eを含む、file / SLOC） | 97 / 19,294 | 108 / 20,512 |
| Test Fixture（file / SLOC） | 31 / 1,451 | 35 / 5,899 |
| Development Tool + Benchmark（file / SLOC） | 19 / 4,442 | 56 / 11,026 |
| Documentation（file / 物理行） | 41 / 7,547 | 152 / 14,751 |
| 生成資料等（生成Artifact / file） | 28 | 111 |
| Main JS全67 chunk（raw / gzip、byte） | 1,628,766 / 529,300 | 1,642,099 / 534,441 |
| Worker JS（raw / gzip、byte） | 345,694 / 97,084 | 347,929 / 98,018 |
| CSS（raw / gzip、byte） | 34,870 / 10,328 | 34,870 / 10,328 |

SLOCは空行とコメントだけの行を除く。Fixture、設定、生成資料の判別とLOC単位は[監査Tool資料](../../../development/codebase-audit-tools.md)を参照。構造比較は追跡blobのため、最終評価の追加文書は集計外。Bundleの初期は当時のbuild、最終は同じ監査コマンドで取得。ランタイム依存の宣言・解決版は一致し、lock全体は異なる。build設備を含めた純粋なソース効果の分離や画面別HTTP転送量は未評価。[検証データ](../../../../reports/quality/final-assessment/verification.json)

## 複雑度と移動

Adjusted CCは `Σ(CC − 1)`。CC>15は調査用閾値。分位はnearest rankを使用し、偶数の中央値は中央2値の平均。Cognitiveの平均、分位、超過率は正値群を使い、全関数の統計は欠測。責務・制御順・Resource所有権の負荷は指標と別に検討した。

| 製品の指標 | 初期 | 最終 |
|---|---:|---:|
| 関数数 / CC合計 | 4,271 / 11,918 | 4,357 / 12,119 |
| Adjusted CC / 平均CC | 7,647 / 2.79 | 7,762 / 2.78 |
| CC中央値 / p90 / p95 / p99 | 1 / 6 / 9 / 25 | 1 / 6 / 10 / 24 |
| 最大CC / CC>15 | 186 / 109 (2.55%) | 88 / 118 (2.71%) |
| Cognitive正値数 / 合計 | 1,369 / 7,105 | 1,418 / 7,175 |
| Cognitive正値 p95 / p99 / 最大 | 22 / 50 / 125 | 22 / 46 / 105 |
| Cognitive>15（正値群） | 100 (7.30%) | 104 (7.33%) |

| 範囲 | 関数数 初期→最終 | Adjusted CC 初期→最終 | Cognitive正値合計 初期→最終 |
|---|---:|---:|---:|
| Domain | 1,724→1,743 | 3,840→3,841 | 4,135→4,115 |
| Generator | 1,296→1,315 | 2,876→2,877 | 3,341→3,321 |
| Validation / preflight | 161→180 | 721→722 | 690→670 |
| Application | 78→89 | 174→195 | 166→191 |
| Repository | 66→83 | 112→138 | 77→93 |
| React | 1,630→1,667 | 1,776→1,844 | 1,159→1,204 |
| Zustand | 81→81 | 168→169 | 143→143 |
| Worker | 22→22 | 60→60 | 61→61 |
| Test | 3,675→3,982 | 1,696→1,866 | 1,713→1,803 |
| Fixture | 145→239 | 158→206 | 111→160 |
| Tooling | 176→817 | 105→1,196 | 123→1,135 |

範囲には包含関係がある。Toolingは標準比較器の対象で、上のLOC分類とは別。分布と解析対象pathを[比較データ](../../../../reports/quality/final-assessment/comparison.json)と[再現手順](reproduction.md)で確認できる。

| CC区間 | 1 | 2–5 | 6–10 | 11–15 | 16–20 | 21–30 | 31–50 | 51–100 | 101以上 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 初期 | 2,634 | 1,204 | 254 | 70 | 39 | 42 | 20 | 7 | 1 |
| 最終 | 2,666 | 1,230 | 268 | 75 | 44 | 47 | 22 | 5 | 0 |

- 製品のCC合計増201は関数base +86、調整後 +115。323個のbyte一致Source fileは個別座標とスコアが一致し、Adjusted 6,927。残りの変更・追加群は720→835。p95の順位は4,058→4,140。CC 9以下は4,060→4,131件、最終のCC 10以下は4,164件。最終の順位がCC 10に入る。未変更群の回帰は観測していない。
- 04-Aの追跡ではEncounterの旧CC 186がfacadeと検査フェーズへ移り、familyのCognitiveが137→113。Preflightは157→161で、長いBoolean条件とphase前提も残る。旧判定は独立性を保って移動した。最終の最大は既存の `validateScenarioUsingModel`（CC 88 / Cognitive 105）。[責務と個別座標](../domain-refactor-review/complexity-review.md)
- 03でCASの競合・未保存状態・旧writer隔離の条件が増えた。05の補完と会計の抽出は当該工程で製品Adjustedを維持し、writer/readersを明示した。06はWorkspaceの51/12がWorkspace 32/7、JobControls 16/4、Progress 2/1へ移った。別窓の掃除にも新しい判定が加わった。前後を結び付けるにはGit差分と責務が必要で、名前やスコアの一致だけでは判定できない。[保存比較](../lost-update-results.md)・[分割のLineage](../../../../reports/quality/application-refactor/function-lineage.json)・[React測定](../react-worker/measurements.md)
- Toolingでは計測器・基準・証拠集約の作業が増えた。Tooling最大CCは25→75、最大Cognitiveは43→143。構造の費用として追跡する。次に設備を変更する際は、比較、出力、失敗分類のどの責務に費用が集まるかを特定する。新規の正式閾値は設けていない。

## 結合と変更箇所

全体の製品内runtime import pairは1,749→1,853。実行時SCCはstaticとdynamic込みの両方で0、型のみのSCCは2→2。禁止依存0。設備の意図的な負例は製品のSCC集計から除いた。動的import、Workerへの入口、型だけの参照を[依存資料](../../../architecture/README.md)と照合した。

| 対象 | runtime fan-in / fan-out 初期→最終 | 推移runtime到達 初期→最終 |
|---|---|---:|
| generationService | 9 / 13 → 9 / 14 | 153→168 |
| dungeonRepository | 6 / 6 → 7 / 7 | 26→29 |
| GenerationWorkspace | 1 / 13 → 1 / 12 | 201→220 |
| Worker client | 1 / 6 → 1 / 6 | 157→172 |

Repositoryはrevision・補完の境界、ApplicationはAssembly集計と抽出Validator、Worker clientの推移分はサービス側を経由する。Workspaceの直接依存が減った後も到達範囲は拡大した。これらはソースのimport graphで、実行順や実行時の呼出回数を含まない。独立Validator、独立Oracle、GM/Player projectionの重複には検証上の理由がある。jscpdのSource 55・Test 61は参照候補として扱う。

## 設備の適格性と再現性

| 操作 | 結果 | 費用・範囲 |
|---|---|---|
| `quality:fast` / `quality:gate` | 成功、45.7 / 99.2秒。必須の新規違反0 | 既存ESLint 2,383、全体型53、Markdown 102。製品source型0。各時間は単発wall time |
| `analyze:all` / `analyze:complexity` | 19ツールの処理完了 / 95.4秒。再測定11.0秒 | 任意解析はAdvisoryを含む。任意解析runでは必須gateを実行しない |
| `quality:compare` | 07の計測との設定・範囲は比較可能。新規5件は旧07完了文書のtextlint advisory。解消・severity変更0件 | 比較元の製品・テスト・設備はFinalと同一。時間の変化は速度改善として判定しない |
| Micro / Historical Golden | 品質Unit 28件内で成功。正常・異常・欠測と歴史的p95を検証 | 04-A由来の固定ケース。一般的なsemantic lineageは未実装 |
| 同一Ref | CC 9,156、Cognitive 2,312の全座標・symbol・値・summaryが再一致。比較用syntax-onlyでもFinalの全座標・値が一致 | 測定時刻・wall timeは一致要件外。Initialの型付き計測は欠測 |
| `quality:verify-tools` | 全19 Fixture成功、17.5秒。通常gateでは必須12 Fixture | 正常/異常・構文・型とWorker入口、Coverage、SASTの既知のfixture |
| Failure handling | 実プロセスの欠損、signal、timeout、想定した指摘の終了を分離。必須証拠欠落と古いrefをUnitで拒否 | 07の4変異、CI集約とArtifactのshell負対照も参照。全Tool/OSの障害注入は未実施 |

Node authored Coverage は360 file。行10,570/12,133（87.11%）、文13,917/16,386（84.93%）、関数3,486/4,291（81.23%）、分岐9,598/11,950（80.31%）。初期のnative Coverageは変換過程を含み、比較可能な分母がない。E2Eで機能を確認し、Browserのカウンタはこの率に含めていない。F1は個別branchを診断とWorkのassertionに対応させた。[07の設備と負対照](../tooling-refactor/equipment.md)

厳格型診断2,458、Knip 377、Semgrep 32、CodeQL 226、依存監査9（開発依存込み、high/critical 0）。候補は調査対象であり、重大な製品不具合の件数や安全性の判定として使わない。今回の任意解析の結果と以前の比較を[機械可読の検証](../../../../reports/quality/final-assessment/verification.json)に保存した。全診断を手動確認する費用、ツール移植や運用者間の判断一致、時間短縮効果は未測定。
