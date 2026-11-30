# Tool導入と利用条件

基準Nodeは26.13.1、TypeScriptは既存の6.0.3です。新しいnpm Toolはdev dependencyへ追加し、無関係なruntime dependencyを更新しません。詳細は[実測manifest](../../../reports/quality/manifests/tool-inventory.json)。

| Tool | Version | License metadata | 分類 | 設定/実行 |
|---|---|---|---|---|
| typescript | 6.0.3 | Apache-2.0 | Mandatory | tsconfig*.json / `quality:gate` |
| oxlint | 1.74.0 | MIT | Mandatory | .oxlintrc.json / `lint` |
| eslint | 10.16.0 | MIT | Mandatory | eslint.config.mjs / `quality:gate` |
| typescript-eslint | 8.74.0 | MIT | Mandatory/advisory | eslint.config.mjs / `quality:gate` |
| eslint-plugin-react-hooks | 7.1.1 | MIT | Mandatory/advisory | eslint.config.mjs / `quality:gate` |
| dependency-cruiser | 18.9.0 | MIT | Mandatory | tools/quality/configs/dependencies.mjs / `analyze:dependencies` |
| madge | 8.0.0 | MIT | Supplemental | adapter options / `analyze:madge` |
| knip | 6.49.0 | ISC | Advisory | tools/quality/configs/knip.json / `analyze:unused` |
| jscpd | 5.4.3 | MIT | Advisory | adapter min50token/min5line/weak / `analyze:duplicates` |
| eslint-plugin-sonarjs | 4.2.3 | LGPL-3.0-only | Advisory | tools/quality/configs/complexity.mjs / `analyze:cognitive` |
| c8 | 12.0.0 | ISC | Experimental | [.c8rc.json](../../../.c8rc.json) / `fixture experiment` |
| istanbul-lib-instrument | 6.0.3 | BSD-3-Clause | Recommended Optional | scripts/quality/coverage-register.mjs / `analyze:coverage` |
| esbuild | 0.28.2 | MIT | Coverage support | audit loader options / `analyze:coverage` |
| rollup-plugin-visualizer | 7.3.0 | MIT | Metrics | analysis build options / `analyze:bundle` |
| markdownlint-cli2 | 0.24.2 | MIT | Mandatory ratchet | tools/quality/configs/markdownlint.mjs / `docs:lint` |
| textlint | 16.1.4 | MIT | Advisory | .textlintrc.json / `docs:textlint` |
| textlint-rule-preset-ja-technical-writing | 12.1.0 | MIT | Advisory | .textlintrc.json / `docs:textlint` |
| mermaid | 12.4.0 | MIT | Mandatory | documents.mjs parser / `docs:mermaid` |
| github-slugger | 2.0.0 | ISC | Mandatory support | documents.mjs anchors / `docs:links` |
| yaml | 2.9.1 | ISC | Mandatory support | workflows.mjs / `docs:check` |
| Semgrep CE | 1.187.0 | CE engine LGPL-2.1; Registry rules have separate terms | Advisory | tools/quality/configs/semgrep.yml / `analyze:semgrep` |
| CodeQL | 2.27.6 | GitHub CodeQL Terms; this repository is public | Advisory | tools/quality/configs/codeql.yml / `analyze:codeql` |
| cloc | 2.10 | GPL-2.0 | Supplemental | tracked scope file list / `analyze:loc` |
| tokei | 15.0.0 | MIT OR Apache-2.0 | Supplemental | tracked scope file list / `analyze:loc` |
| lychee | 0.24.2 | MIT OR Apache-2.0 | Advisory | wrapper https/http only / `docs:external-links` |

## npmと外部CLI

```sh
npm ci
npx playwright install chromium
# Optional CLIをrepository内のignored cacheへ導入。Python3.12、cargo、Perl、tarが前提
python3 scripts/quality/install-external.py
# CodeQL利用条件とOSを満たす場合だけ、別配布の大きなbundleも取得
python3 scripts/quality/install-external.py --codeql
```

Madge 8のTypeScript peerは5系列です。製品のTypeScriptを下げず、Madgeだけに`$typescript`のscoped overrideを設定し、正常・循環・alias等の実行結果を比較します。公式peer範囲外であることを隠さず、補助ツールとして扱います。npmのpeer検査全体をlegacyモードにしません。

外部CLIはVersion付きofficial releaseとchecksumを使い、Semgrepは隔離venv、tokeiはcargo --lockedで導入します。macOSの既存linkerが新SDKのarchitecture表記を読めない環境では、導入scriptが存在する互換SDKを選びます。System SDKを変更・更新しません。CodeQLのApple Silicon実行には既存RosettaとXcode CLI toolsが必要で、これらを自動導入しません。`SEMGREP_BIN`、`CODEQL_BIN`、`CLOC_BIN`、`TOKEI_BIN`、`LYCHEE_BIN`で明示pathも渡せます。

Semgrepはlocal ruleのみ、metrics/version check無効、log/settingsはcacheへ出します。Registryルールの配布条件とCE engineのlicenseを混同しません。CodeQLはpublic GitHub repoの利用条件を確認しました。非公開repoへ移植する場合はGitHub Code Security/契約を再確認します。CLI/query DBをGitに含めず、Code Scanningへ無条件にuploadしません。

ライセンス欄は配布元のメタデータと公式説明の記録です。法的義務や商用配布可否の個別判定ではありません。Toolの脆弱性候補はnpm auditのrawと新規Findingへ分け、audit fixを無差別実行しません。

## 参照した公式資料

参照日: 2026-12-01。対象Versionは上表とlock/CLI manifestに固定し、以下は設定・能力・利用条件を確認する入口です。

- [typescript-eslint typed linting](https://typescript-eslint.io/getting-started/typed-linting/): Programと型付き規則。
- [dependency-cruiser options](https://github.com/sverweij/dependency-cruiser/blob/main/doc/options-reference.md): tsPreCompilationDeps、解決設定。
- [dependency-cruiser rules](https://github.com/sverweij/dependency-cruiser/blob/main/doc/rules-reference.md): 禁止辺と循環。
- [Madge README](https://github.com/pahen/madge): graphとAPI。
- [Knip configuration](https://knip.dev/reference/configuration): entry/project/ignore。
- [jscpd](https://github.com/kucherenko/jscpd): token/clone設定。導入版のCLI --helpも確認。
- [SonarJS cognitive rule](https://github.com/SonarSource/eslint-plugin-sonarjs/blob/master/docs/rules/cognitive-complexity.md): 閾値と報告。
- [c8](https://github.com/bcoe/c8): V8/source map方式。今回の採否は独立fixture実測に基づく。
- [Semgrep CLI](https://docs.semgrep.dev/cli-reference)、[licensing](https://docs.semgrep.dev/licensing): local実行と利用形態。
- [CodeQL CLI](https://docs.github.com/en/code-security/concepts/code-scanning/codeql/codeql-cli)、[setup](https://docs.github.com/en/code-security/how-tos/find-and-fix-code-vulnerabilities/scan-from-the-command-line/set-up-codeql-cli): 利用条件とApple Silicon。
- [cloc](https://github.com/AlDanial/cloc)、[tokei](https://github.com/XAMPPRocky/tokei): 言語/コメント計測と配布。
- [rollup-plugin-visualizer](https://github.com/btd/rollup-plugin-visualizer): Vite/RolldownとHTML/raw出力。
- [markdownlint-cli2](https://github.com/DavidAnson/markdownlint-cli2)、[textlint日本語preset](https://github.com/textlint-ja/textlint-rule-preset-ja-technical-writing): 文書構文と文章品質。

GitHub Actionは[SHA pin](../../../tools/quality/configs/action-pins.json)の公式repo/tagをAPIで解決して記録し、CodeQL Actionのinputsも実action.ymlを確認しています。
