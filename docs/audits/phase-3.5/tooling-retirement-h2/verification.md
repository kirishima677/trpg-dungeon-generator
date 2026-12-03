# H2の変更前後と再適格性確認

同じ定義・版で測定する。JS/TSの集計範囲はH1と同じで、Git追跡ファイルからsrc、通常tests、e2e、設備負例fixtureを除く。CCはESLint 10.16.0 / SonarJS 4.2.3、Adjustedは `Σ(CC − 1)`、Cognitiveは正値の合計、p95/p99はnearest rank。SLOCは退役直前Refの旧ASTで両ツリーを集計し、現行CLIの値とも照合する。Exportは同じ `tsconfig.quality.json` によるTypeScript Compiler APIの名前数。依存はdependency-cruiser 18.9.0の同じ型込みグラフから内部pairを数え、type-onlyとpreCompilationOnlyをruntimeから除く。[H1の計測定義](../tooling-retirement-h1/verification.md)

実行費用は同一macOS arm64端末・Node 26.13.1/npm 11.20.0、依存・外部Tool・Chromium導入済みの暖機キャッシュ、ローカル計測を直列で実行。wall、CPU、RSSを `/usr/bin/time -l` で採取する。端末全体の同時負荷は未統制。遠隔CIの時間とは比較しない。

## 設備規模の実測

| 指標 | 変更前 | 変更後 |
|---|---:|---:|
| JS/TSファイル | 57 | 56 |
| SLOC | 10,878 | 10,747 |
| 関数・評価単位 | 819 | 806 |
| CC合計 | 2,013 | 1,990 |
| Adjusted CC | 1,194 | 1,184 |
| Cognitive正値合計 | 1,140 | 1,137 |
| CC p95（順位） | 8（779位） | 8（766位） |
| CC p99（順位） | 19（811位） | 19（798位） |
| 最大CC / 最大Cognitive | 75 / 143 | 75 / 143 |
| Export | 111 | 110 |
| 実行時 / 型込み内部pair | 52 / 53 | 50 / 51 |
| 循環ありRuntime SCC | 0 | 0 |

削除131 SLOC、追加0、純削減131 SLOC。内訳は一括起動を記述する `run.mjs` の7 SLOCと、物理退役した履歴集計と呼出2行の124 SLOC。分離だけで残存解析器を削除したとは数えない。
削除されたExportは `collectHistory`。内部辺は `analyze.ts` → `history.ts` → `common.ts` の2組が減った。一括の子process依存はGit/import graphのpairとは別に1回減。npm入口、設定ファイル、外部依存、テスト・fixtureの変更0。6つの現行静的出力と任意の統合・CSV・派生出力を維持した。
変更ファイル以外のpath・symbol・行・列・値は一致。編集箇所より下の座標はGitの削除行数で対応付けた。残存する測定行の値とCCの分布、しきい値、範囲は既存定義で比較し、同一Refの複雑度再計測も全行一致した。最大値の原因となる既存Hotspotを再設計する変更は含めない。

## 運用費用

| コマンド | 前（秒） | 後（秒） |
|---|---:|---:|
| `npm test` | 16.41 | 16.26 |
| `quality:fast` | 42.98 | 42.10 |
| `quality:gate` | 95.88 | 95.12 |
| `quality:verify-tools` | 17.19 | 16.38 |
| `analyze:complexity` | 11.42 | 10.68 |
| `analyze:all` | 91.01 | 85.88 |
| `audit:codebase` | 6.17 | 5.61 |
| `docs:check` | 2.59 | 2.58 |

`analyze:all` は20→19 Tool。分離前の `custom-audit` は子process 1回、実測6.52秒。分離後は任意一括で0回、個別CLIを必要時に1回。単発の総時間比から恒常的な実行性能の変化は判断しない。移行の負担は、静的6出力の個別起動と、工程別履歴が必要な利用者の旧checkout・依存取得。

## 再適格性の証拠

- 完全ゲートの15必須結果、構成fingerprint、変更ファイル以外のFinding identity・severity・多重度・分類は前後で一致。退役ファイルやfast範囲外のMarkdownをResolvedにした件数は0。同一測定範囲の複雑度比較は評価成功。
- 旧 `custom-audit` の成功JSONを任意一括の出力先に残した隔離確認でも、現在の統合JSONやFindingに同Toolが現れなかった。新旧一括Reportは `quality:compare` がTool集合の差で `comparable=false`、`changedMetrics=null` と報告し、Resolvedを出さなかった。個別の旧JSON比較は成功。
- Node 1,339、互換性129、Chromium 7、Golden 105が成功。固定100 Seedは84成功・16失敗、fingerprintは `9f33e72f5db513db41499e2ee15f64f25fdc3dad337f74a2d9d8449522fcf871`。既存の保存CAS、旧DB、独立Validator/Oracle、GM/Player、Work、Worker生成・取消・終了を確認。
- 設備Unit 32、全設備Fixture 19、必須Fixture 12、Historical/Micro、設備の負対照9、独立Validatorの負対照6が成功。過去と同じ負対照手順を [08-B](../tooling-simplification/requalification.md) から再利用した。
- 独立監査の通常7件と、隔離したCLI正例・負例・存在しない対象Refを確認。正例はalias・動的・Worker・barrel・Markdown資産を認識。負例ではbarrelのruntime循環、未解決Worker・相対import、未参照資産、構文診断を識別。CLIは構文不正と存在しないRefで非0を返した。任意Tool不在の対照はstatus unavailable・exit 2。
- `audit:typecheck` と `analyze:coverage`、`analyze:all` が成功し、残る任意Toolの観測結果を記録した。Full Audit専用Workflowの個別起動は未実施。旧AST分離は両一括入口が共有する関数の削除と任意一括の実行で照合した。
- 退役後Refの6静的レポートを、退役直前の計測器に同じRefを渡した結果と照合し時刻以外一致。初期の固定Refから旧7種を再生し保存値と一致した。旧ブラウザの再生条件はH1の記録を引き継ぐ。

[機械可読の計測・結果](../../../../reports/quality/tooling-retirement-h2/verification.json)は開始Refと実装Refを記録。最終コミットの必須CIは別に対象SHAと6 group・集約を確認する。

文書はUpdated。ADR-0023の判定・保存形式、Baseline・Goldenの意味に変更はなく、新規ADRはNot Applicable。製品、CI定義、Lockfile、Baseline、Goldenの差分は0。
