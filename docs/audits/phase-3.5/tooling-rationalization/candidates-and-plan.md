# 縮退候補とC2・C3の計画

H1は [C2-01 / C3-01](../tooling-retirement-h1/README.md) で退役しました。以下の候補規模・計画はC1時点の記録です。

H2は [C2-02 / C3-02](../tooling-retirement-h2/README.md) で任意一括から分離し、初期工程の履歴集計を退役しました。現行の静的6出力と独立監査テストを使用します。

D1の現行維持、R1・P1の保留の根拠と再評価条件は [最終判断](../tooling-rationalization-closure/candidate-decisions.md) に記録しました。

範囲はC1の証拠に基づく提案。選定・実装は利用者の承認後。Markdown・JSON・YAMLへの移動は削減と数えず、61 JS/TSファイルに含まれない設定・外部依存・旧読者の費用も見る。Prioritiesは採用順で、欠陥のseverityとは別。

## 削減候補

| ID / 分類 | 設備・現行の必要性 | 削減・費用・維持すべき能力 | 必要な判断 |
|---|---|---|---|
| H1 · Isolate → Archive | `scripts/audit/{baseline.ts,test-reporter.mjs,validate.ts,probes.ts}`。旧Native、初期検証、保存事故再現のCLI。現在の必須実行・testsから直接importされない。歴史資料からリンク、型/lintの対象には含む | 候補4file **529 SLOC / Adjusted CC 25 / Cognitive正値16**、4 npm入口（baseline、coverageのwrapper、verify、probes）の現在入口。新規依存/runnerなし。過去のreportと固定lock、旧版の保存挙動、現行 `docs:check` と保存CASの証拠を保持 | 第一候補。手動利用・docs readerを確認し、対応するGit Refと移行後リンクを提示。過去の期間の実ブラウザや外部Mermaid parser全体は未確認 |
| H2 · Isolate · Archive条件付き | `analyze.ts`、 `lexical.ts`、 `duplicates.ts`、 `functionMetrics.ts`、 `history.ts`。旧AST/履歴、 `analyze:all` とfull/任意CIで稼働。 `tests/auditTooling.test.ts` の5ケースで現行の独立性を検査 | **1,179 SLOC / Adjusted CC 263 / Cognitive正値315**は関連本体の上限。先に現在の任意一括runから外す案で、コード保有量はその段階で0減。過去の7本の出力を史料として残す。alias・Worker・資産・SCC・診断分母の能力は別途対応 | 任意一括の `custom-audit` 外部起動1回、既存08の単発約6秒が比較対象。当時の時間を性能保証に使わない。通常Node上の専用testや旧Report consumerの移行を個別承認。H1と一括で削除しない |
| H3 · Retain / 部分隔離 | `common.ts` のGit/保存/版は現行 `generation.ts` と `bundle.ts`、 `compare.ts` / `coverage.ts` は通常テストに参照あり。 `validate` の古い文書検査と 現行Gateは適用範囲が異なる | Goldenランナーとその足場は必須。異なる旧Bundle・Nativeの再現を保留。07/08の独立期待値、生成hashと旧Reportの読取を維持 | 依存閉包とテスト対応表が整ってから。 `scripts/audit` 全体の移動や再設計は候補外 |
| D1 · Consolidate | `adapters.mjs dependencies` のWorker補助scan。入力、root、TS configは両設定で同じ | 同一code起動内の `readConfigFile` / AST走査を2→1。生のarchitecture/runtime出力は2、判定とSCCは独立。追加する一時入力束の寿命は一Stage内。他runへのcache・新依存なし | 性能は未分離。別runと単一groupの扱い、補助エラー両方のfail、追加引数/所有権の費用をC2で評価 |
| R1 · Isolate、Retire判定保留 | `core.report` のCSV、 `adapters.mjs` のDOT/Matrix。見える自動消費側は未確認、手動読者は不明 | 対象ローカルgateで634,347＋440,735 byteの派生出力。V1 JSONとCSVの7列・多重度は一致。DOT/Matrixはraw＋Workerから復元する候補。代替formatterの出力順・費用は未検証 | 外部利用確認後。CI圧縮節約は実測。JSON/AI要約/Markdown、native・判定Evidenceは保持 |
| P1 · Obsolete Candidate / Undetermined | `c8` 12.0.0 と `.c8rc.json`。現行CoverageはIstanbulまたはNode native。現行入口からc8 CLIを実行する参照を発見できず | direct dev依存1＋設定1の候補。外部読者、lockで減るtransitive数は未計測。 `toolVersions/configuration` が両者をfingerprintへ含め、単純削除はBaseline比較不能 | C2最初の対象外。依存と構成IDの移行判断・人の承認が必要。Baseline自動更新や例外でのpassを避ける |
| P2 · Retain / Undetermined | ESLint/Oxlint/TS、dependency-cruiser/Madge、Coverage両系列、セキュリティ複数、互換subset/Node、CI別build | 同一負例でもOxlint現行構成は型付き指摘を出せず、combined依存設定はruntime cycle規則を実行しない。別の失敗や独立期待値・provenanceを持つ | 既存の個別入口を使い分ける。置換やCI束ねは検出の陽性/陰性、時間・Artifact、設定・ライセンスを再検証 |

H1/H2の規模は08-Bと同一母集団のファイル別実測。設備全体は同じ入力の61ファイル、11,407 SLOC、Adjusted CC 1,219、Cognitive正値合計1,156。上限の合計1,708 SLOCおよびAdjusted CC 288は、移行の追加コードと能力の再検証を差し引く前の参考量。移行前後の実測や削減できる条件数とは区別する。[ファイル別記録](../../../../reports/quality/tooling-rationalization/observations.json)・[要求と現行検査](requirements-and-tools.md)

## 歴史再現の選択

| 方式 | 役割と費用 | 評価 |
|---|---|---|
| A 現行に保持 | 同じ入口で再実行できる。最新型/lint・依存更新・テストの影響を受け続ける | 活動中のGolden/Evidenceは適合、初期専用wrapperの既定値には費用が残る |
| B 別の歴史入口 | 現行ツールの実行経路から分離。保存するコードが同じ場合は所有費用が発生 | 手動利用が残る間の移行 |
| C 過去のGit Ref | 当時のsource＋lock＋入力をdetached cloneで再実行。refの到達、Node/OS・registryの確保が必要 | 初期静的7出力のPoC成功。Wall timeや全実ブラウザの長期保証は未評価 |
| D 機械可読Reportとmanifestを保存 | 今のCIが旧ツールを実行せずに履歴を読める。再実行の代わりにはGitと環境が必要 | 比較結果・統計・メタと期待値を保全 |
| E C＋D、必要時B | 保有する現在のコードと常時実行を減らし、史料と固定Refの両方で再現可能性を追跡 | **推奨**。隔離checkoutで実施したコマンドと確認方法を[再現手順](reproduction.md)へ保存 |

初期Gitは測定対象 `211d221`、当時の設備は `7403d0c`、Node v26.13.1/npm 11.20.0/TS 6.0.3。当時のlock SHAと7つの出力（metrics、symbols、complexity、dependencies、duplicates、packages、history）を保持した。 `git clone --shared` はPoCの一時用途で、長期保管は到達可能Refまたは独立コピーの確保を要する。保存probeは当時の `7403d0c` とCAS調整 `eafa189`、現行 `e8f2db2` で期待結果が異なる。各CLIを再現する場合、旧Browser/任意のMermaid依存/OS/パッケージ提供期間を別に確認する。[Git cloneの共有元への依存](https://git-scm.com/docs/git-clone)

## 設計案の比較

| 案 | 能力・独立性 | コード・費用・依存 | 履歴・移行・Rollback | Phase 4 |
|---|---|---|---|---|
| A 維持 | 現行契約・既存証拠 | 全保守面を保持 | 現状の再現。移行なし | Bを維持 |
| B 限定 | Worker共有や局所処理。検査境界を保護 | 実行の重複のみ減らせる。新たな寿命と引数を管理 | 比較と小差分revertが可能 | 並行可 |
| C-R 縮退 | 歴史wrapper・任意経路など、保存する能力を明示 | 履歴専用コードと不要な実行を減らせる。追加依存なしの案を優先 | H1を先に。Reader・旧lock・期待出力を確認。C2ごとにrevert可 | **推奨、Bを維持** |
| C-S 再編 | 検査・Evidence・独立性を全面再立証 | Run/Reporter/Adapterに依存・設定を移す費用。効果未測定 | 旧v1やBaselineの併存、rollback判断点が多い | 現時点は保留 |
| C-RS 段階的 | C-R実測後、残る構造の責務別 | 追加の再編は実測による。常時二重運用は費用 | H1/H2の確認後に別評価 | 大きな変更を後で再判定 |
| D 保留 | 未立証の検出能力を安全に維持 | 削減の効果を未確定として記録 | 外部読者・再現に必要な版が特定できない候補 | 個別候補に適用 |

08-Aの変更シナリオでは、Tool追加/交換およびexit変更はadapter・native出力・fixtureで検証する。Metric/形式/Schema変更は旧値の定義とReaderを調べる。Baseline identityやEvidence変更はADR-0023、互換、欠落・範囲・鮮度を先に検査する。必須/任意やCIの変更は同じ期待結果の独立性を維持する。C-RはH1を対象とする限りこれらの現行境界への波及が小さい。C-Sで横断化すると不要になった機能まで共通化する費用が出るため判断を保留する。

## 承認後のC2

1. **H1を独立PRにする。** 当時のCLIと今回の再現方法を運用ガイドから参照。現行Reader、歴史資料のリンク、残る `coverage` / `compare` tests、 `common`、 `generation` のimportを照合する。現行の `audit:baseline` 等を退役する判断を記録し、外部利用者がいる場合は移行期間・説明を先に決める。Git Refとlockを確認してから対象コードだけを除く。戻す場合はそのコミットをrevert。旧Reportは変更無しで保全。Baseline/Goldenを再生成しない。
2. **D1とH2を別に判断する。** D1は一つのcode Stage内でWorker補助を共有した場合と現行を並行計測。Type/Runtimeのnative実行を維持し、補助失敗とBuilderの署名差を検査。効果が追加状態を上回らなければ現行維持。H2はまず手動 `audit:codebase` 入口と `analyze:all` の一括利用を分ける案。Gate・通常の `auditTooling` 能力の移行と旧JSONの区別が成立するまで本体を保持。各変更をrevertできる粒度にする。
3. **R1/P1は確認を先行。** CSVとDOTの外部読者、運用で必要な頻度、出力を復元する方法を確認する。新しい恒久formatterは第一候補に含めない。c8/設定の退役は比較fingerprintの扱いを別PRとし、旧v1報告と基準の意味を保護する判断を明示承認へ回す。
4. 現行61 fileの規模と依存・scopeをBefore/Afterで記録。実行経路だけ外す場合、日常の費用・歴史専用コード・リポジトリ保有総量を別欄にする。追加設定や外部実行の費用を差し引く。比較できない指標の定義を統合しない。

## C3の受入条件

| 領域 | 同じFixture・負対照で確認する結果 |
|---|---|
| 製品 | Golden 105と固定100の84/16、既存fingerprint `9f33e72f5db513db41499e2ee15f64f25fdc3dad337f74a2d9d8449522fcf871`。Node 1,339、互換性129、Chromium 7を基準に、CAS・旧DB、独立Validator/Oracle、GM/Player、Worker停止・Work。変更が承認されれば内容と件数の対応を説明 |
| 設備 | 32 Unit、全19 Fixture・必須12、設備9変異・Validator6変異、Historical/Micro、同Ref測定。欠落・重複・無効JSON、exit/timeout/signal、別commit、scope、未評価/成功0、必須group、cancel/failure/skip、同数置換、多重度とseverity |
| 置換 | 対象と設定、negative/positive、期待と不一致を区別。Worker URL、runtime/type、alias、barrel cycle、正常、未解決、補助の失敗はD1の対照。対等性が崩れればrollback |
| 出力・Git | ADR-0023、08-Bの `evaluatedPaths`、同じ判定の表現、鮮度と証拠を維持。旧Refの再取得・lockとNode、7静的Reportの同値、未再現領域の留保。リンクとReaderの移行 |
| 完了 | `quality:fast`、完全ゲート、全Fixture、文書、CI全7を新HEADで確認。Before/Afterの測定条件は揃え、隔離と実削減を区別。旧設備廃止は、守る検出と互換性、再現、rollbackが判明してから個別承認 |

Phase 4は既存のReady with Follow-upを維持する。Q01〜Q12の必須契約が変わるときは先に影響を確認する。設備の縮退をPhase 4全体の開始条件にしない。
