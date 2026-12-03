# H2の利用関係と独立検証

## 現行の呼出経路

| 入口と読者 | H2への経路 | C2-02の判断 |
|---|---|---|
| `analyze:all`、Static Analysis | `run.mjs` の `analyses()` → 子processの `audit:codebase`、統合結果の `custom-audit` と `custom/` | **Isolate**。既存個別CLIへ。統合JSONに今回実測したToolだけを載せる |
| `audit:full`、Full Audit | 必須6 groupの後に同じ `analyses()` を呼び、別に外部リンク解析も実行する | 同じ分離。必須groupと他の任意解析、Workflow定義を維持 |
| `audit:codebase` | `analyze.ts` のmain → Git blobと `collectAnalysis`。旧版は別に `collectHistory` を起動 | 個別の静的6種と異常終了を維持。初期工程履歴の生成だけArchive |
| `audit:typecheck`、全体の型・Lint | 現行JS/TSの範囲に監査コードを含めて検査 | 設定を維持。物理削除したファイルは通常の計測対象から外れる |
| `quality:fast`、`quality:gate` | 通常Node経由で `tests/auditTooling.test.ts` の7件。必須Runnerに旧CLIを追加起動する登録はない | 独立テストと必須結果の構成を維持 |
| `analyze:complexity`、`analyze:coverage` | ESLint/SonarJS、元TS/TSXのIstanbul。解析器としてH2を呼ばない。Coverage中の通常NodeテストがH2を検証 | 計測定義とテストを維持 |
| `quality:compare` と `audit:compare` | 統合ReportのEvidenceを読む経路と、旧静的JSONを読む経路。後者は `history.json` を読まない | 独立した両入口を維持。Tool集合差は前者で比較不能 |
| 旧レポート、運用資料、Fixture、Benchmark、外部 | 旧 `audit:verify` は初期 `history.json` の物理行合計を照合したがH1で退役済み。現行Workflow、通常・設備テスト、Golden、Report比較、Benchmark、ADR・Skillから同ファイルの自動読取りなし | 初期統計を固定Refへ案内。リポジトリ外の手動利用・添付・CI Artifactの個別読者は未確認 |

## 責務別の判断

| 実装と責務 | 要求、独立性、読者 | 比較した既存Toolまたは手順 | 分類 |
|---|---|---|---|
| `common.readTree`、`analyze.collectAnalysis` の列挙・分類・parse・出力 | immutable Git blob、source/fixture/assetの区分、文法診断の母集団。旧6出力とSLOC定義の継続 | Gitの列挙とTypeScript Compiler APIを利用済み。現行compilerの対象とGit-blob全体は別母集団 | Retain |
| `lexical.tokens`・`lines`、`duplicates.measureDuplicates` | 文字列とコメントを区別したSLOC。旧重複の50-token窓と重複区間union。通常テスト、工程前後の静的比較 | cloc/tokeiは現行全体量、jscpdは任意の重複候補。native出力とfixtureがあっても、旧定義と一致する根拠は未取得 | Retain。置換はHold |
| `functionMetrics.analyzeFunction`、`analyze` のsymbol・型・テスト宣言 | nested callbackと外側の独立集計、import bindingに基づくテスト宣言。旧 `complexity.json` と `symbols.json` の読取りも継続 | ESLint/SonarJSは現行の座標付きCC/Cognitiveと負例の証拠。旧ASTの値や分母とは測定定義が異なる | Retain。置換はHold |
| `analyze` の `addEdge`・SCC・資産参照・候補 | Worker URL、alias、相対・barrel、動的・型、Markdown資産と未解決参照を独立に確認 | dependency-cruiser 18.9.0の2設定、Worker補助、Madge 8.0.0、Knip 6.49.0。C1の実repoと負例では、同じ内部pairでもruntime検出差があり、nativeにWorker辺が出ないfixtureあり。資産の対象と動的解決も一致未確認 | Independent / Retain |
| `analyze` のlock・package集計、静的6出力 | 版・宣言・利用候補を対象Refから取得し旧JSON比較へ。ネットワーク結果とは分けて記録 | `npm ls` は実インストール、Knipは現行設定の候補。既存Report利用を保護 | Retain |
| `history.collectHistory` と `analyze` mainの旧履歴出力 | 初期のfirst-parent物理行delta、初期branch名による工程分類。保存済み `history.json` と初期検証の根拠 | 当時のGit Ref・lockで再現。現行の `analyze:hotspots` は作業履歴の補完で、工程別合計の代替には使わない | Archive / Retire |
| H3 `generation.ts`・`bundle.ts`・`coverage.ts`・`compare.ts` | 現行Golden・Bundle・旧Coverage分母・旧Report比較。H2と別の保護対象 | 105 Golden、通常テスト、実レポート読取り、既存のauthored Coverage | Essential / Retain |

固定Refと現行動作は [履歴の再現](history.md) を参照。ESLint 10.16.0、SonarJS 4.2.3、jscpd 5.4.3、TypeScript 6.0.3を現行lockで使用。新しい依存・Adapter・代替定義の導入は0件。C1の [同一入力のTool比較](../tooling-rationalization/requirements-and-tools.md) を利用した。追加PoCは現行旧ASTの出力と終了契約を検証する目的に絞った。

## 通常の独立監査テスト7件

| ケース | 実際のassertion | 依存先・品質要求 |
|---|---|---|
| immutable blob分類 | 5件、排他的なカテゴリの合計、コメントと文字列の区別、物理行の照合、Gitにignored入力なし | H2 lexical/metrics と共有のGit列挙。現行計測の分母 |
| 関数の局所判定 | 外側CC 2、nested CC 2、局所関数1、旧Cognitiveはnull | H2 functionMetrics。歴史定義と未測定 |
| 型・動的・Workerと依存 | aliasの解決先、Worker/dynamic辺、未解決0、runtime SCC 0・type SCC 1 | H2 edges/SCC。現行の独立検査。このケースでbarrel構文も入力する。別の隔離負例でruntime/barrel SCCを確認 |
| 重複・Markdown資産 | 被覆を二重加算せず100%、参照済みSVGを未使用候補に含めない | H2 lexical/duplicates/asset。候補定義と独立証拠 |
| テストbinding | 別名の `node:test` の通常とskipを2件として抽出 | H2 symbols。テスト宣言の分母。一般のRegExpや同名methodを排除 |
| 旧Coverage | 重複モジュールのNative値を保持、src率null、partialと重複1 | H3 coverage。欠測と0の区別 |
| 旧Report比較 | LOC差1、CC欠測null、Golden不一致でexit 1、入力ファイル不変 | H3 compare。旧JSON互換と失敗伝播 |

正常fixtureの `unresolved` が空であることと、負例の未解決を識別できることは別の観測。旧ASTの未解決相対参照は `unresolved`、解決できないbare/aliasは外部候補に分類される。必須のdepcruiseの `no-unresolved` と型チェックの診断も保護する。旧ASTの `parseDiagnostics` はGit入力のTS構文診断で、型付きcompilerと役割が異なる。
