# 品質要求と設備の必要性

対象はPR #48マージ後の `e8f2db2`。検査が防ぐ失敗、判定、観測方法を分けて整理した。要求番号は今回の監査内で使用する。MはMandatory、AはAdvisory、HはHistorical、TはTransitional。代替の候補は[縮退計画](candidates-and-plan.md)で扱う。

## 要求と検査の対応

| 要求・防ぐ失敗 | 現行検査、入口と対象 | 判定と証拠・正例／負例 | 独立性・代替候補 |
|---|---|---|---|
| Q01 型・構文・局所規約 | M `code`。TS build project、全体TS、ESLint型付き、Oxlint。scopeは各config | 製品型エラー、既存identityと新規違反。valid/invalid-types、ESLint正負。TSの型とpromise/Hook規約は別 | 現行を維持。Oxlintの既定設定のみでは型付き検査を代替できない |
| Q02 層、runtime循環、Worker入口 | M `code` の2つのdependency-cruiser設定＋AST補助。A Madgeと旧Git AST比較 | layer違反、未解決、barrel cycle、type-cycle許容、dynamic/Worker。positive、negative、Worker入口fixture | 型・runtimeの判定と補助の期待値は独立。C2では同じWorker走査の共有のみ優先 |
| Q03 複雑度と責務移動 | A `analyze:complexity`、現行ESLint＋SonarJS、08-B集計 | 契約単位のbefore/after、分位と分布。Micro/Historical 04-A、欠測・異常値の負例 | 現行値を保持。旧AST数値は履歴の別定義。CCの数値でゲート判定しない |
| Q04 重複と未使用候補 | A jscpd/Knip、旧AST/資産参照、`analyze:all` | 同一token等の候補、リンク資産、未使用のテストfixture。候補と削除許可を区別 | 独立Validator/OracleとGM/Player投影は保護。旧token/Markdown資産範囲は一般置換不可 |
| Q05 危険な実装・依存 | A Semgrep、CodeQL、npm audit。別の任意Workflow | 自前の構文規則、データフロー、registry advisory。security fixtureと意図した見逃し記録 | 検出原理が異なる。補完として維持。Vendor出力を直接読める範囲だけ変換を減らす余地 |
| Q06 再現可能な生成・Work | M `tests` と `regression`。固定100 Seedの個別結果、Golden 105・Work・診断・attempt・正規化 | 84/16と105 fingerprint。正常と改変Plan、段階間の主要不変条件 | Goldenランナー `scripts/audit/generation.ts` は必須。旧ASTや外部snapshotで独立Validatorを代替しない |
| Q07 保存データと後方互換 | M Node/Compatibility/Chromium。CAS・DB旧版と正本・別窓・未保存draft | 129 subset、v7→v8、通知なしの競合、旧writer隔離、コピー/再読込 | fake IndexedDBと実ブラウザは補完。旧調査 `probes.ts` は履歴候補で、現行回帰は維持 |
| Q08 独立検証と公開境界 | M 改変Plan、独立Oracle、GM/Player sentinel、DOMとexport | F1 6変異、非公開データを含むrich Recipe、Workerと直接pipelineの照合、GM/Player出力 | 同じ期待値をGenerator/Validatorで共有しない。公開投影の似たコードも維持 |
| Q09 Workerと取消・予算 | M Nodeのport/dispatch・実E2E。A Runtime反復 | 開始、進捗、取消、候補保持、再実行、停止、規定Work。旧Job・不正結果の負例 | rawイベントと成果物を別に確認。大規模の全環境測定は08の適用範囲を継承 |
| Q10 文書・ADRの判断可能性 | M Markdownlint、`documents.mjs`、`workflows.mjs` | 形式、実リンク、図、Code symbol、ADR履歴、matrix。正負文書とADR、groupの変異 | native lintは文章形式、独自検査は横断参照。旧 `validate.ts` の歴史検査を分離する候補 |
| Q11 測定と判定の完全性 | M/共通 `execute`、adapter、`artifactContracts.ts`、`core.mjs` | commit/version/scope/対象パス、identity、多重度、severity、結果shape。欠損・古い・失敗・比較不能・未計測・0の対照 | nativeのJSONや終了コードだけでBaseline ratchetを代替できない。表現の変更時にADR-0023を評価 |
| Q12 CIで必須結果を強制 | M Runner登録、独立名契約、6群→集約、artifact | 欠落・重複・誤共有、failure/cancel/skip。最終SHAと必須結果の紐付け | GitHub matrixとローカル判定、期待値を分ける。CI固有設定は現行維持 |
| Q13 性能、Coverage、配布物 | A `analyze:coverage` / `analyze:bundle`、benchmark、Playwright、旧Native coverage | 実測時間・元TS分母・bundle raw/gzip・Worker、未到達と未実行母集団 | 元TSの計装と旧Nativeは別。単発時間に強制閾値を追加しない |
| Q14 歴史と当時の期待値 | H `scripts/audit` の一部、既存JSON、Git。T 現行入口から歴史的一覧へ移す場合の互換 | immutable refと固定lock、出力schema、構文測定の再生。依存バイナリの入手条件 | 履歴の参照と日常実行を分ける。現行Golden、独立期待値、Micro/Historicalは別 |

保全の根拠は[独立検証と契約](../tooling-simplification/requalification.md)、[Architecture](../../../architecture/README.md)、[ADR-0023](../../../adr/0023-quality-evidence-contract.md)。設備一覧・既存利用区分は[08-Aの棚卸し](../tooling-complexity-review/equipment.md)を再利用した。保持の要否が未確定なのは、標準化で置き換えられる補助解析・派生出力の外部利用と歴史入口の移行範囲。日常ゲートの必須性とは別に判断する。

## 同じ入力での差分とMake or Buy

| 対象・分類 | オンラインまたは版固定の根拠と観測 | 判断・代替で残る費用 |
|---|---|---|
| ESLint / Oxlint、TypeScriptと型付きLint · Complementary | ESLint 10.16.0のJSONはファイル結果と指摘を返す。設定異常と指摘の終了値を区別。TS 6.0.3の `--listFiles` はコンパイラの対象証拠。ビルドproject、TS全体、型規約の成功/失敗は別。Oxlint 1.74.0の実プロジェクト設定を隔離した既存正負fixtureで確認 | ルールごとの等価性、既存fingerprint、型解析が必要。将来のOxlint型対応はバージョン・追加型エンジン・構成で比較する。ESLintやTSの代替は保留。[ESLint CLI](https://eslint.org/docs/latest/use/command-line-interface.html)・[TS listFiles](https://www.typescriptlang.org/tsconfig/listFiles.html)・[Oxlint公式構成](https://github.com/oxc-project/website/blob/main/src/docs/guide/usage/linter/config.md) |
| dependency-cruiser 18.9.0の2設定 · 一部Exact Duplication Candidate | native JSONの同じ入力を比較。本番内部import pairは型除去後1,348対1,348、負例内部は8対8。負例runtime nativeはcycle規則を2件報告し、combined設定はその規則を実行しない。現行2ジョブのWorker補助結果は同一1辺 | runtimeの判定はpair一致以上が必要。C2では共通のWorker補助計算だけを1回検討し、両native実行・別Evidenceを維持。単一グラフ化は否定対照・規則差を別途立証。[dependency-cruiserの設定仕様](https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md) |
| Madge 8.0.0 / dependency-cruiser / 旧AST · Complementary / Intentional Independence | 既存fixtureはMadgeのruntime cycleと型除去、dynamicの差を個別に検査。08の実repoでruntime SCCは両側0。旧ASTはimmutable Git blob、Worker URL、資産・aliasを独立に抽出する。Madgeの循環経路列挙とSCCの個数は定義が異なる | Madgeは任意の第二意見。運用者の利用とWorker/alias/型import条件を検証してから、任意workflowの頻度を決める。native graphと必須補助へ丸ごと置換しない |
| 旧AST CC / ESLint classic・SonarJS 4.2.3 · Historical Duplication | 旧ASTは制御構文の独自集計で、Cognitive正値の情報も持たない。現行は行・列と版、全関数の位置を保持。歴史の7出力の再実行と、現行同一Refの解析を別々に比較 | 旧定義・旧入力をGitで保存。現行ツールで置き換える場合は並行計測・別名称・比較可能性。新しい統一指標は作らない |
| Knip 6.49.0 / jscpd 5.4.3 / 旧参照・token · Complementary | 現行は使用候補と複製候補。旧設備は参照・リンク資産やtoken union。Fixtureが位置と既知例を確認。単純な候補件数の一致は検出目的を保証しない | TS/Knipが未使用候補を捉えても外部APIや動的入口への根拠は別。実利用の確認を継続。旧json schemaをnative出力で移し替えない |
| Markdownlint 0.24.2 / 自前Markdown・Mermaid・ADR・CI検査 · Complementary | Markdownlintは既存102件を実測。textlintは任意の文章診断。現行 `checkDocuments` はリンクターゲット/anchor、図、symbol、ADR整合、CIへ委譲。旧 `validate.ts` は正規表現と初回監査照合 | 形式の重複だけで文書検査を削らない。既存Gateで現在の資料は検査済み。旧公開値の再照合を独立の履歴入口に分離 |
| Istanbul 6.0.3 / Node Native / c8 12.0.0 · Historical Duplication | Istanbul AST counterは元TS/TSX、未importを分母に含める。Native reporterは当時の観測形式。旧重複pathを正規化して測定済みとしないテストがある。現行分母・Worker/E2E未統合はC3で保護 | Coverage Provider変更は別指標。旧Native入口を史料へ移しても authored JSON/Lcovと負対照は保護。c8の依存削除は直接import・設定fingerprint、利用証拠を別に検討 |
| Semgrep 1.187.0 / CodeQL 2.27.6 / npm audit · Complementary | 既存19 Fixtureに独立のSecurity観測。Semgrepは決定性等のローカル規則、CodeQLは分析DBとSARIF、npmは依存情報。過去のrepository診断は時点付き | オプションCLIとバイナリ、query/version、ライセンスとOSが費用。CodeQL CLIは用途によって利用条件が異なる。共通Wrapperで比較を広げる提案は保留。[CodeQL公式](https://docs.github.com/en/code-security/concepts/code-scanning/codeql/codeql-cli) |
| 製品Golden / Node回帰、設備Fixture / 設備Unit · Intentional Independence | 固定入力の全面hashと、不正入力の到達診断・状態は別。Fixtureは専用ツールの実入力とexit、Unitはunknown/shape/欠損・信頼関係を見る | 件数と実行時間だけで統合しない。C3では要求と実際の負対照の対応関係を保つ |

隔離したLint正例は両Toolともexit 0。負例でESLintはexit 1、未処理・誤用Promise、switch網羅性、any、unsafe assignmentとreturn、Hookの7規則を報告した。同じ1ファイルにOxlint現行設定はexit 0、diagnostics 0。既存設定での見逃しを示す。正例に誤検出は観測されず、全ruleでの差や別構成は未評価。

バージョン・ライセンスは実際に解決したpackage metadataを起点とした。ESLint、Oxlint、dependency-cruiser、Madge、jscpd、Markdownlint、textlintはMIT、SonarJSはLGPL-3.0-only、TypeScriptはApache-2.0、Knip/c8はISC、istanbul-lib-instrumentはBSD-3-Clause。Semgrep CLIとルールの配布条件は別。候補に新規OSSの導入を含めていない。既存の版・構成・CIを使う候補を先に確認し、人のレビュー工数や変換速度は未計測とする。

## 自前実装の責務

| 実装と機能 | 必要な処理と代替範囲 |
|---|---|
| `run.mjs`、`core.mjs` の実行・判定・Report、`artifactContracts.ts` | NodeのprocessやGitHubのgroup/uploadへ起動・保管を委ねる。commit・scope・指摘同一性・多重度・Tool固有の失敗と現在のE2E/Goldenを結ぶ契約はプロジェクト固有。CSVなど別表現は派生候補 |
| `adapters.mjs`、`analyses.mjs`、`worker-edges.mjs` | native JSONと規則を採用済み。解析器固有の終了／対象範囲、Worker URLの補助と失敗、Evidence用の変換を独自に扱う。同じWorker補助の二重実行と派生図は候補 |
| `documents.mjs`、`workflows.mjs` | Markdownlintの整形だけで扱えないローカル参照、図、ADR履歴、固定group。Workflowの実運用と比較できる独立の期待値を維持 |
| `complexityMetrics.ts`、`coverage.mjs` / `coverage-register.mjs` | ESLint/SonarJSとIstanbulが規則・計装を担う。比較の条件・関数座標・分母・未実行・元TSと出力の対応は固有。旧定義との数値互換は仮定しない |
| `scripts/audit` の `analyze`、`common`、`baseline`、`compare`、`validate`、`generation` | Gitはblob/ref取得を担う。旧AST・旧Native・検証の一部は過去の定義を再現する役割。現在のGolden、任意検査・通常テストに残る依存を分離して評価 |

論理判定と時刻に関する出口を標準Toolへ委ねられる場合も、プロジェクト固有の保存CAS、Golden、情報分離、Tool別終了規約、未計測と0、commit/scope/identityを結び付ける責務は残る。共通APIで固有の検出差を覆う案は選ばない。Rule設定やnativeのJSONを利用する代替でも、JS→設定へ移す条件・テスト・更新の費用を前後で比較する。[実行とPoC](reproduction.md)
