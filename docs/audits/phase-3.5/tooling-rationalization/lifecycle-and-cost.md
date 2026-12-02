# ライフサイクル・実行経路・運用費用

## 実行経路

```mermaid
flowchart LR
  Fast["quality fast"] --> Code["code: tools and equipment checks"]
  Fast --> Tests["tests: Node suite"]
  Gate["quality gate / CI six groups"] --> Code
  Gate --> Tests
  Gate --> Regression["regression: compatibility and Golden"]
  Gate --> Build["build: tsc and Vite"]
  Gate --> Browser["browser: build and two preview servers"]
  Gate --> Docs["docs: lint, references, diagram, ADR and CI"]
  Regression --> Golden["audit generation and artifact checks"]
  Optional["analyze all / full audit"] --> Native["Advisory, coverage and bundle"]
  Optional --> Audit["Legacy Git blob audit"]
  History["Historical commands and benchmarks"] --> Archive["Pinned commit or recorded report"]
  Gate --> Report["Decision JSON and native evidence"]
  Report --> CI["Artifact and Quality Gate aggregate"]
```

| 入口 | 直下の処理・回数 | 再計算の意味 |
|---|---|---|
| `quality:fast` | code 8＋tests 1、直接外部プロセス9。raw stdoutに20個の固有ID（必須Fixtureの子プロセスを含む） | 全104 Nodeファイルを走らせる。直後の `quality:gate` で同じ9結果を再採取 |
| `quality:gate` / `--group` | 全6group・15結果。直下の外部プロセス14とin-process文書検査1、raw stdoutの固有ID25 | code/tests、regression 129＋105、build、Chromium、docs。CIは6groupごとに別runnerで同じ再現条件を使う |
| `quality:verify-tools` | 全19、必須12。全実行でnative rawの固有ID14。isolated fixture、tsc/ESLint/depcruise/重複/SAST等 | 正負例、状態分類、実ツールの出力を設備Unitと別に検査。全群は設備変更や再適格性時 |
| `analyze:complexity` / `quality:compare` | 専用設定で外部ESLint 1回、保存済みReport 2件のshape・scope・版・状態・指標比較 | advisory。After正規化は08-Bで1回。旧ASTとは別測定 |
| `docs:check` | markdownlint 1回、process内で参照・図・ADR・Workflow | Markdown整形と意味上の参照を検証。TS program・Mermaidは必要時 |
| 任意Workflow | Staticは `analyze:all`、Full Auditは必須＋任意解析＋外部リンク。Performanceはregression・E2E・Bundle。SecurityはSemgrep/CodeQL | `analyze:all` は旧 `audit:codebase` を起動。Coverageは計装付きNodeを再実行 |
| 歴史入口・Benchmark | `audit:baseline` / `audit:coverage` / `audit:verify` 等、Benchmark/Smoke | 当時のprovider・固定入力・現行製品との区別が重要 |

直下の回数はStage定義と `execute` の照合。raw数は固有IDで子孫総数とは異なる。Nodeテストは104ファイル、process分離と既定concurrencyは `availableParallelism() - 1`。今回の端末は16、既定上限15。Chromium E2Eはworker 1、プレビューサーバー2。内部TS programの正確な生成回数、子孫全体・スレッド、ファイル走査回数の動的traceは未取得。[Node 26.13.1 CLIの契約](https://github.com/nodejs/node/blob/v26.13.1/doc/api/cli.md#--test-concurrency)

### 重なりと必要性

- 型は `tsc -b --force` が製品とbuild project、 `tsc --project tsconfig.quality.json --noEmit --listFiles` が全体と解消判定のscope。型付きESLintは独自ruleを適用する。共有するソースがあっても、規則、対象範囲、失敗条件が異なる。
- architecture/runtime-dependenciesは別のdepcruise設定とnative結果。それぞれ同じ `tsconfig.app.json` を読み、 `workerEdges` を実行する。同一runでの補助計算の共有を候補にし、禁止依存、runtime SCC、型だけのSCCの判定は分ける。[同じ入力での比較](requirements-and-tools.md)
- `compatibility` の14ファイル129件はNode全体の部分集合。同じ構成のCIで別runnerのregressionにあり、失敗とEvidenceの局所化を担う。Goldenの105ケースとNodeの固定Seed Oracleは期待値と通る経路が異なる。
- gateのbuildとE2E webServerに `npm run build` が各1回。E2EはPreview fixtureも別build。Nodeのwindow分割テストは `write:false` のVite。設備UnitはBundle環境の復元を検査する。CIのrunner間で成果物を共有するとprovenance・配置・失敗伝播の負担が増える。
- master `e8f2db2` のCIは6 runnerで `npm ci` を実行（各5〜8秒、合計43 runner秒、並列）。Chromium導入はbrowserのみ。依存キャッシュのhit/transfer量、groupを束ねた場合の節約値は未測定。[master CI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/46810176267)
- `report` は同じ判定からJSON、Markdown、CSV、AI JSONを作る。08-Bで比較時のAfter再検証を削減した。残る表現の必要性は[Evidence棚卸し](reports-and-evidence.md)。Gate判定をCI YAMLやShellへ移す案は採らない。

## ローカル実測とTimeout

macOS 26.6.2 / Darwin 25.6.0 arm64、Apple M4 Max・16論理CPU・64 GiB、Node 26.13.1、npm 11.20.0。2026-12-03 JST、既存lock・インストール済み依存/Chromium、cache削除なし。各runnerを他のC1重い測定と直列にした。端末の他アプリやCPU周波数は統制していない。

| 入口 | Wall秒 | user / sys CPU秒 | timeが報告した最大RSS（byte） | 結果 |
|---|---:|---:|---:|---|
| 単独 `npm test` | 16.85 | 132.27 / 11.29 | 728,121,344 | 1,339成功、exit 0 |
| 完全 `quality:gate` | 97.22 | 233.37 / 19.10 | 1,971,650,560 | 15結果、105 Golden、E2E 7、exit 0 |
| `quality:fast` | 45.12 | 175.74 / 14.09 | 1,875,329,024 | code/tests、1,339成功、exit 0 |
| 全 `quality:verify-tools` | 18.99 | 44.60 / 6.16 | 2,491,924,480 | 19成功、exit 0 |

Gateの主な内訳はE2E 26.22、Golden 20.18、Node 16.63、ESLint 9.07秒。fastではNode 17.09、ESLint 9.19秒。同じNodeコマンドの3観測は16.63〜17.09秒、中央値16.85秒、失敗0。入口と直前cacheが異なり、厳密な反復とは扱わない。最大RSSは測定器の値で同時residentの総量は未計測。block I/Oカウンタ0からディスク実総量は求められない。

### 08-Bの300秒

- Gateの `tests` は `npm test` をdefault 300,000 msで実行する。08-Bの当該 `tools/tests.json` は `timeout`、raw exitCode 1、signal欄はnull、300.293秒。timeoutログには完了集計がなく、時間付きの✔行は248。終了後の子process・Timerのsnapshotは無く、記録が無いケースの到達は未確定。
- 同じ08-Bの完走fastはNode 268.41秒、ESLint 99.87秒。失敗runのログには固定100 Seedのcorridor Oracleが244.27秒で完走した記録があり、今回の単独実行では8.93秒。複数のOracleやJSdom経路が遅く、単一Workerの残留・特定テストのハングは立証できない。
- 同じコードのC1では再現せず、08-B push側でも全CI成功。master CIのtests gate stepは103秒でLinux runnerの別条件。併走コマンドや端末の資源競合は候補。08-B当時のCPU/メモリ/ディスク/cache・process別の時系列を取得していないので原因は未確定。300秒と全テストを維持し、再現時は同Refの単独/併走、ファイル別イベントと子process状態を切り分ける。[比較データ](../../../../reports/quality/tooling-rationalization/observations.json)

## 日常利用と保守

| 場面 | 現行入口の用途 |
|---|---|
| 編集中の即時確認 | 対象テスト、型・解析の個別実行や `docs:check` を変更範囲に応じて使う |
| commit前 | `quality:fast` でcodeと全Nodeを確認。直後の完全gateと重複する費用を見積もる |
| PR前・CI | 必須 `quality:gate` またはCIの既存全group。部分結果からcompleteを推定しない |
| 設備再適格性 | 全Fixture、該当の変異、Micro/Historical、同一Refと必要な任意解析 |

設備寿命の区分は、日常開発用が個別確認とfast、必須CI用が6 groupと集約、任意解析用が `analyze:all` や負荷・Coverage。初期監査用は `audit:codebase` の旧Git集計と `audit:baseline`、特定Findingの再現用は `audit:probes` とCASの過去checkout。歴史的測定用には旧Coverage/Bundleと記録済みReportを含む。移行期間用はH1のReader等が確認された場合の旧入口案。一時調査はC1のPoCと資源採取で、repo運用には追加しない。Golden runnerは通常の必須検査として維持する。

Git非merge履歴 `211d221..e8f2db2` でscripts/auditに3コミット、scripts/qualityに6コミットが触れた。初期監査、設備導入、保存probeのCAS調整、複雑度比較、Evidence、08-Bの改善を追跡できる。追加時期と保守時の変更面は分かるが、今後の工数、頻度、AI消費量は未計測。外部Tool交換はAdapter・設定・Fixture・Reportへ波及し、旧監査はGit blob・旧AST・歴史JSON読者を伴う。08-Aの変更シナリオを[候補計画](candidates-and-plan.md)で比較した。
