# 旧静的レポートを固定Refから再現する

`history.json` は初期工程のbranch名による分類とfirst-parentの物理行deltaを持つ。現在の個別CLIは静的6種を出力する。初期の7種や工程分類が必要な場合は、次の2つの設備Refから目的に合う方を選ぶ。

| 用途 | 設備Ref | 入力Ref | Lockfile SHA-256 |
|---|---|---|---|
| 初期監査の保存結果・定義を再現 | `7403d0cdf12e7fe976101d6bb586f8c5561be986` | `211d2218f24e4244bb0134c2b7437443150abf3f` | `a55f961e67d68ab1c20cf967a43d4c5b3e6e4c6f31d8718efb8624378299a473` |
| H2退役直前の実装で計測・Git履歴を取得 | `b4a359a41b397b643f9af05e5fec51c8f160ac06` | 退役直前のRef、または同じ計測器で比べる任意の対象Ref | `f0d356e42661ebc7e75e0569f01a7936625d32b7d0ffbe16ae67f070fbcd69c0` |

Node 26.13.1、npm 11.20.0、TypeScript 6.0.3、macOS 26.6.2 arm64で確認。初期監査は固定Refを持つ独立checkoutと、当時のlockからの `npm ci` が必要。cloneは測定対象のcommitを含む完全な履歴を用意し、計測出力は新規のディレクトリへ保存する。

```sh
archive="$(mktemp -d)"
git clone --no-checkout --no-hardlinks "$PWD" "$archive/repo"
git -C "$archive/repo" switch --detach 7403d0cdf12e7fe976101d6bb586f8c5561be986
(
  cd "$archive/repo" || exit
  shasum -a 256 package-lock.json
  npm ci --cache "$archive/npm-cache" --no-audit --no-fund
  npm run audit:codebase -- --ref 211d2218f24e4244bb0134c2b7437443150abf3f --out "$archive/initial"
)
```

`metrics.json`、`symbols.json`、`complexity.json`、`dependencies.json`、`duplicates.json`、`packages.json`、`history.json` を `reports/audit/` の同名ファイルと突き合わせる。JSONの最上位 `measuredAt` を除いて全項目が一致する条件を確認した。旧CLIの標準出力に表示される `outputs` は当時から6種で、7番目の `history.json` は出力ディレクトリに存在する。

前後計測は同じ手順を別checkoutで `b4a359a` に固定し、`--ref` に退役前後それぞれのGit Refを指定する。固定計測器は退役後Refの解析も可能。退役後の個別CLIで同じ入力Refを解析した6本は、最上位 `measuredAt` 以外で退役直前の計測器と一致を確認する。Git履歴の旧定義やファイル分類は固定済みの実装で再現できる。

旧Runtime・ブラウザ・Mermaidは [H1の再現記録と条件](../tooling-retirement-h1/history.md) を参照。今回は静的7本を再実行し、旧Runtimeの再現実測はH1の観測を引き継ぐ。旧OSそのもの、他ブラウザ、オンライン依存の将来の取得は未確認。Git履歴の到達可能性と、Registryの提供状況を分けて確認する。
