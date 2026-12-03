# 固定Refからの履歴再現

## 保存地点と入力

| 実行する設備 | 測定対象・入力 | Lockfile SHA-256 |
|---|---|---|
| `7403d0cdf12e7fe976101d6bb586f8c5561be986`（初期監査CLI） | `211d2218f24e4244bb0134c2b7437443150abf3f` のsrc、Node/E2E・互換性fixture。静的解析・旧baselineはこの対象Refで、Probeの実行元は設備checkout | `a55f961e67d68ab1c20cf967a43d4c5b3e6e4c6f31d8718efb8624378299a473` |
| `c48a327259ede0e8378d62543ffd82fd34323c4c`（CAS修正後の検証Ref） | 同RefのRepository・DB。Probeのfixtureはfake IndexedDB内の固定部屋・古いスナップショット | `f0d356e42661ebc7e75e0569f01a7936625d32b7d0ffbe16ae67f070fbcd69c0` |

初期対象、初期設備、CAS修正コミットおよび検証RefはC1マージ後の `origin/master` の祖先にあり、Git履歴から取得できる。採取済みの [初期監査Report](../../../../reports/audit/validation.json) と [CAS修正のEvidence](../../../../reports/quality/lost-update/verification.json) を参照する。履歴の浅いcloneでは該当コミットを含む履歴を取得する。masterの履歴・Registry・旧ブラウザバイナリは利用時に取得可能性を確認する。

今回の互換環境は macOS 26.6.2 arm64、Node 26.13.1、npm 11.20.0。lockから取得した主要版は TypeScript 6.0.3、tsx 4.23.15、Vite 8.3.8、Oxlint 1.74.0、Playwright 1.65.1、JSDOM 31.0.1、fake-indexeddb 6.2.5。Chromiumの実行はPlaywright配布build 1255（Chromium 159.0.8154.6）。旧文書検証用のMermaid 12.4.0は初期lockの外にあり、隔離cacheに版を指定して取得した。parserの推移依存は固定対象外なので、再取得時は実際の版と判定を確認する。

## 初期版の実行

通常の作業checkoutとは別のディレクトリへ完全な履歴をcloneする。Node/npmの版を合わせ、新規の出力先を使う。

```sh
history_root="$(mktemp -d)"
git clone --no-checkout --no-hardlinks "$PWD" "$history_root/initial"
git -C "$history_root/initial" switch --detach 7403d0cdf12e7fe976101d6bb586f8c5561be986
(
  cd "$history_root/initial" || exit
  shasum -a 256 package-lock.json
  npm ci --cache "$history_root/npm-cache" --no-audit --no-fund
  npm --prefix node_modules/.cache/audit-mermaid install --cache "$history_root/npm-cache" \
    --no-package-lock --no-audit --no-fund mermaid@12.4.0
  export PLAYWRIGHT_BROWSERS_PATH="$history_root/browsers"
  npx playwright install chromium
  old_product=211d2218f24e4244bb0134c2b7437443150abf3f
  npm run audit:codebase -- --ref "$old_product" --out "$history_root/static"
  npm run audit:verify -- --ref "$old_product" --out "$history_root/verify"
  npm run audit:probes -- --ref "$old_product" --out "$history_root/probe-before"
  npm run audit:coverage -- --ref "$old_product" --out "$history_root/coverage"
  for mode in quality compatibility e2e packages; do
    npm run audit:baseline -- --mode "$mode" --ref "$old_product" --out "$history_root/$mode"
  done
)
```

各コマンドの終了コードと出力内の子コマンド結果を個別に確認する。ブラウザは実行環境の起動許可とローカルのpreviewポートを必要とする。保管Reportには時刻・環境・所要時間が含まれる。レジストリやOSに依存する値は採取時点の証拠として確認する。

| 出力 | 今回確認した結果と照合方法 |
|---|---|
| 静的7種 | `metrics`、`symbols`、`complexity`、`dependencies`、`duplicates`、`packages`、`history` の各JSONを [保存済みReport](../../../../reports/audit/validation.json) と比較。最上位 `measuredAt` を除き一致 |
| 旧baseline / reporter | 型・Lint・Build・差分と子テストがすべてexit 0。品質の `test-results.json` は1,287成功、互換性の `compatibility.json` は129成功。Chromiumは旧E2E 4件成功 |
| 旧Native Coverage | 子Nodeはexit 0・1,287成功。`coverage.json` は `partial`、元TSの率はnull。337 source・315パス・1,227モジュールURL・重複912を観測し、保存値と一致 |
| 旧監査検証 | `validation.json` はpassed、Mermaid 18図 parsed、破損リンク・コード参照・JSONエラー・保護差分0。全ローカル図の構文範囲を確認 |
| Package取得 | 子 `npm ls` / `npm audit` はexit 0、`npm outdated` はexit 1で一覧を取得。旧wrapperのexitと各子コマンドの結果を照合。時点依存の一覧・advisoryは当時の保存値を参照 |
| 初期保存Probe | 旧保存順で部屋X座標10→0、競合通知なし、新Markdown保持。既知のLost Updateを [初期Probeの保存結果](../../../../reports/audit/probes.json) と照合 |

## CAS修正後の確認

```sh
git clone --no-checkout --no-hardlinks "$PWD" "$history_root/cas"
git -C "$history_root/cas" switch --detach c48a327259ede0e8378d62543ffd82fd34323c4c
(
  cd "$history_root/cas" || exit
  shasum -a 256 package-lock.json
  npm ci --cache "$history_root/npm-cache" --no-audit --no-fund
  npm run audit:probes -- --out "$history_root/probe-after"
)
```

比較は `probes.json` の座標、競合通知、Markdownとcreate-onlyの結果。CAS導入直後の中間Ref `eafa189f38bb2deb667102b63d35186e6be6a07d` でも、座標10→10、競合通知あり、新Markdown保持を観測した。その中間Refのstrict型検査は未移行のMarkdown呼出（TS2554）でexit 2。CAS修正完了の検証Refとは分けて扱う。ProbeはNode内のfake DBで実行し、実ブラウザの永続化は現行E2Eで確認する。

## 適用範囲

固定Refで初期CLI・Native・検証・Probe・当時のChromium fixtureの再現を実測。旧OSそのもの、他ブラウザ、Mermaidの描画、将来のパッケージ配布、オンラインPackage監査の過去時点との同一性は未確認。外部スクリプトが旧npm入口を直接呼ぶ場合は、履歴Refまたは [現行の対応コマンド](../../../development/quality/command-reference.md#既存コマンドとの対応) に移行する。
