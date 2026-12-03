# 残存候補の最終判断

| 候補 | 採否 | 対象と根拠 | 再評価する契機・判断事項 |
|---|---|---|---|
| D1 Worker補助走査 | **Retain** | 依存解析2本の中央値は現行2.555秒、共有案2.440秒。差は約0.12秒。既存の独立したnative解析と補助の検出を保てたが、共有の状態・引数・Exportが増える | code groupの実測費用が問題になった場合、入力と失敗時の順序を改めて比較 |
| R1 CSV・DOT・Matrix | **Hold** | ローカル完全ゲートの派生出力1,061,785 byte。CSVは統合JSON、DOT/Matrixはnative＋補助辺から復元確認。人や外部の出力利用は未確認 | 外部読者と必要な形式・順序を確認できた場合にRetain/Isolate/Retireを再判断 |
| P1 `c8` と設定 | **Hold** | 隔離で直接1、推移8依存を削除でき、元TS/TSXのCoverage結果は一致。構成Fingerprintが変わり既存Baselineでcode groupはexit 1 | LockfileとFingerprintの移行を別途実施する場合だけ、人による個別承認と新旧Evidenceの説明が必要 |

## D1 · 補助走査を共有する案

現行のarchitectureとruntimeは別設定のdependency-cruiserを起動し、native出力が読めた後に、同じrepo root・`tsconfig.app.json` とGit追跡＋非ignoredの `src/**/*.ts(x)` を用いて補助解析を呼ぶ。調査対象の両呼出は同じ母集団とWorker URL辺を返した。native解析の型込み・runtime設定および個別のSCC/解決失敗の判定は別々に必要。[C1の比較](../tooling-rationalization/requirements-and-tools.md)

隔離コピーだけで、code stageの2呼出へ遅延計算を渡した。成功した配列だけを同じstage内で最大1回保持し、初回のthrow後は二つ目で再試行する。個別CLIは従来の既定値で計算する。共有状態の所有者はcode stageの1実行で、別CLI、保存ファイル、外部依存への移転は0。native解析・設定・出力形式は2系統のまま。未壊の本体で4組の実行順を交互に切り替えた。計測は依存2本で、`/usr/bin/time -l` を使用。補助ASTの内訳は同じ計測器を両方に挿入し、設定・対象列挙の費用は全体時間に含めた。

| 指標 | 現行 | 共有案 |
|---|---:|---:|
| AST補助呼出 | 2 | 1 |
| 依存2本のwall秒、中央値（範囲） | 2.555（2.53–2.57） | 2.440（2.42–2.46） |
| user / sys CPU秒、中央値 | 4.48 / 0.24 | 4.30 / 0.23 |
| 最大RSS、中央値 | 約408 MB | 約411 MB |
| 補助AST合計、中央値 | 約216 ms | 約129 ms |
| JS/TSの増減 / Export・状態の増減 | 基準 | +6 SLOC / +1 Export、stage内のmemo 1個 |
| 編集2ファイルの計測単位 / Adjusted CC / Cognitive正値 | 96 / 138 / 93 | 98 / 140 / 93 |

正常時は両native graph、Worker補助、DOT/Matrix、Findingとmetricsが一致。未解決のWorker URLを入れると両方式・両解析で `no-unresolved` を検出した。補助を初回または毎回失敗させ、初回のみのケースは後続解析が計算を再試行することを確認。毎回失敗の単独code groupは両方式で2件のadapter失敗と2必須結果の欠落を検出してexit 1。故障を注入した補助fixture自体も失敗した。既存fixtureのalias、runtime/type-only、barrel/SCC、正常入力は最終の全設備fixtureを確認する。新しい結合と状態を増やす効果としては小さいので、現行を維持する。

## R1 · 派生出力

対象はH2最終SHAのローカル完全ゲート。作業開始masterは同じGitツリー。CSV 621,050 byte、DOT/Matrix 440,735 byte、合計1,061,785 byte。C1の1,075,082 byteとは別の観測。同じmasterのCIでは6分割Artifactが生成されるため、この非圧縮容量をそのままCIの転送削減量にできない。

- CSVは統合JSONの `findings` と `resolved` から、7列の値、全2,887行の順序と多重度が一致。空セルと欠測の意味は統合JSON、Tool状態と `evaluatedPaths` から読む。JSON自体は同じ情報を参照できるが、表計算への貼り付けや既存CSV読者の代替性は未確認。
- DOT 3種とMatrix 2種を、各native JSONの辺、Worker補助1辺、現行の階層分類から一時的に再生成した。Matrixの行列値とDOTのbyte列が両解析で一致。nativeだけのグラフ集計では補助辺が欠落する。既存 `depcruise-fmt` のDOT出力は閲覧に使えるが、補助込みの現行成果物と同一ではない。
- 現行の `quality:compare` が読むのは統合JSONで、リポジトリ内でCSV・DOT・Matrixを自動読取りする箇所は確認できなかった。CIは出力ディレクトリをArtifactに取り込み、監査・運用資料は派生出力を参照する。Artifactダウンロード後の処理、人・AIの手動利用、リポジトリ外の読者は取得できない。

閲覧用途を失わずに退役できるかを判断するには読者の確認が必要。現行の生成と既存Artifactを保全し、専用Formatterやフラグは追加しない。

## P1 · c8と構成契約

`c8` 12.0.0と `.c8rc.json` は過去の比較実験と現在の構成同一性に関係する。npm scripts、Workflow、動的・子process起動、通常・設備テスト、Micro/Historical、旧記録を照合し、現行のCoverage入口からのc8 CLI呼出は確認できなかった。現行はIstanbul、旧Nativeは固定RefのNode機能を使用する。外部手動利用は未確認。

隔離checkoutで `npm uninstall --package-lock-only --ignore-scripts --offline c8` と設定削除を行い、そのlockで `npm ci` を実行した。削除は開発直接依存1、推移8、設定1、lock 138行。残るlock entryの版・整合性は同じ。9アーカイブの手元cacheの合計は211,915 byte。ネットワーク転送実測とは分ける。

`analyze:coverage` はexit 0。H2の同一製品・検査定義と、計装版、対象・分母、集計値、Module別値がすべて一致した。Fingerprintは `2c0a42fb54e18a8babfa1f4a20cac1a696b061406af2a26d1306923414e7a3c1` から `d59f955b62e0634efd6475d1c7a76e2618579ba3cfa3c0e1b473e9bcfd984e03` に変わった。code groupは8結果を取得し、既存Baselineとの比較不能を理由にexit 1。既存Evidenceとの互換には移行判断が必要なため、隔離環境だけで評価を終えた。
