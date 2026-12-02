# C1の再実行

## 条件

対象は `e8f2db278a5b9ec2fa16240169f0d253805a3514`。Node 26.13.1、npm 11.20.0、macOS arm64。別checkoutに同じlockで依存を入れ、Chromiumを導入する。既存ブラウザバイナリを使う場合は `PLAYWRIGHT_BROWSERS_PATH` を指定する。今回は導入後のcacheを温存し、計測同士を直列にした。各出力先はGitで無視されるcacheまたは一時ディレクトリとする。

```sh
out="$PWD/node_modules/.cache/quality/tooling-rationalization"
mkdir -p "$out"
git rev-parse HEAD
node --version
npm --version
/usr/bin/time -l npm test
QUALITY_OUT="$out/gate" /usr/bin/time -l npm run quality:gate
QUALITY_OUT="$out/fast" /usr/bin/time -l npm run quality:fast
QUALITY_OUT="$out/fixtures" /usr/bin/time -l npm run quality:verify-tools
QUALITY_OUT="$out/complexity-first" /usr/bin/time -l npm run analyze:complexity
QUALITY_OUT="$out/complexity-second" /usr/bin/time -l npm run analyze:complexity
npm run docs:check
```

macOSの `time -l` は秒とbyteを報告する。ツールのexitと計測器のexitを確認。重い処理の併走、依存初回導入、OS差がある場合は同じ性能母集団に入れない。 `quality:gate` は各必須結果とcompleteを確認し、 `tools/{tests,compatibility,determinism,e2e}.json`、 `execution-gate.json`、 `generation` の当該SHAとレポート参照を照合する。全設備は `tool-verification-full.json` の19件、gateはその必須12件を含む。Micro/Historicalはgateのcode設備Unitに含まれる。複雑度は2回の `tools/complexity.json` の `metrics` を座標・symbol・値・分布まで比較する。今回は08-Bの保存分とも同一。分析Report同士を既存比較に渡す場合は、 `npm run quality:compare -- --before <first-report> --after <second-report>` を使い、入力のscope、version、comparableを先に見る。

300秒事象は08-Bの `tooling-simplification/gate/tools/tests.json` と `gate/raw/tests.stdout`、完走 `fast` の同ファイルを起点にする。途中ログの完了行と最終集計を区別する。再現時は単独・併走、端末負荷、ファイル別イベント、process treeと未終了ハンドルを採取してから原因を判断する。時間設定や検査を変更せず、異なる条件の成功で失敗を上書きしない。

## 初期監査の隔離再生

元repoから静的レポートを読む。 `git clone --shared` はその場の比較用。将来再生する場合は両refを含む独立cloneや保存済みarchiveを使う。

```sh
current="$PWD"
scratch="$(mktemp -d)"
git clone --shared --no-checkout "$current" "$scratch/history"
git -C "$scratch/history" switch --detach 7403d0cdf12e7fe976101d6bb586f8c5561be986
(
  cd "$scratch/history" &&
  npm ci --cache "$scratch/npm-cache" --prefer-offline --no-audit --no-fund &&
  npm run audit:codebase -- --ref 211d2218f24e4244bb0134c2b7437443150abf3f --out "$scratch/replay"
)
shasum -a 256 "$scratch/history/package-lock.json"
```

lock SHA256は `a55f961e67d68ab1c20cf967a43d4c5b3e6e4c6f31d8718efb8624378299a473`。出力 `{metrics,symbols,complexity,dependencies,duplicates,packages,history}.json` と `reports/audit` の同名ファイルをJSONとして読み込み、今回差が出た最上位の `measuredAt` だけを除いて比較する。一致したのは全7件。パッケージ取得済みでも将来のregistry提供は別途確認する。初期runtime baseline、実ブラウザ、当時のOS、旧Mermaid依存の全再生は今回の範囲外。

## 代替候補のPoC

1. **型付きLint。** 全設備Fixtureの `eslint-positive` / `eslint-negative` を実行する。Oxlintは同じ `tools/quality/fixtures/{valid,invalid-lint}` を一時ディレクトリへ複製し、各fixtureの直下へ現行 `.oxlintrc.json` を `oxlint.json` としてコピー。そこを作業ディレクトリにして現行checkoutのバイナリで `oxlint -c oxlint.json --format json src` を実行する。既存設定と版を保ち、exitと `diagnostics` を個別に記録する。
2. **依存グラフ。** 上のgateと全Fixtureの `raw/{architecture,runtime-dependencies}.stdout`、 `raw/fixture-dep-{all,runtime}.stdout` のJSONを使う。 `modules[].dependencies[]` の解決済み内部辺を `(source, resolved)` で比較。combined側から `preCompilationOnly` と `dependencyTypes` の `type-only` を除く。両グラフにあるパスを対象にする。 `summary.violations[].rule.name` は別に比較する。Worker補助JSONは差集合を取り、入口から生成WorkerへのURL辺があることを確認する。runtime規則をPoCで再実装して判定を置換しない。
3. **出力。** ローカルgateを対象にファイル長を合計する。CSVはヘッダーを除き、7列の値と多重度を、統合JSONの `findings` と `resolved` の同じ列と比較する。graphとnative JSONは `modules` と `summary.optionsUsed.baseDir` を別々に見る。CIの圧縮済みサイズはbase SHAのArtifact一覧から読む。

すべて既存入口か一時比較で実施した。本資料のSHAは基準のCI結果と区別する。PR時には最終HEADに対応する6 groupとQuality Gate集約の成功・Artifactを確認する。[基準CI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/46810176267)
