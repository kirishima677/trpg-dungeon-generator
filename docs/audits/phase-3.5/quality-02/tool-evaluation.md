# Tool検出能力と比較

[検出結果](../../../../reports/quality/manifests/tool-verification.json)の19ケースが成功しました。正常と違反、type-onlyとruntime、dynamic/Worker、同じCCの異なるネスト、未使用とframework entry、clone閾値、safe sanitizer、危険なeval、手計算Coverage、壊れた文書/ADRを隔離して検証しています。Tool起動だけを検出成功としていません。

| 領域 | 自前/旧基準 | 専用Toolの実測・差異 |
|---|---|---|
| Production SLOC | 36,356 | [LOC比較](../../../../reports/quality/manifests/loc-comparison.json)。cloc/tokeiはsrc directory（SVG2個含む）とコメント/埋込定義が異なる |
| Runtime SCC | 0 | dependency-cruiser 0、madge runtime cycle 0 |
| Type-only SCC | 2群 | dependency-cruiser 2群。preCompilationOnlyとexplicit type-onlyの違いを校正 |
| Worker URL | 自前ASTで取得 | 専用graphが落とす1辺を小さいAST resolverで補足 |
| CC | mean 2.653 / max 177 | ESLint mean 2.790 / max 186、規約差を保持 |
| Cognitive | 前工程null | 非0 Source関数1,369、max 125。全関数平均はnull |
| Duplication | exact token union 3.750% | jscpd source token 1.469%、min50/min5/weak。分母が異なる |
| Unused | 旧候補274（全scope） | Knip候補377。public/dynamic/test-only等のレビュー前に削除しない |
| Coverage | 重複分母で未確定 | 元AST/337 Sourceの正式な4指標を取得 |
| Bundle | main raw 1,628,766 / gzip 529,300 bytes | raw 1,628,766 / gzip 529,300、別Worker treemap |

[依存比較](../../../../reports/quality/manifests/dependency-comparison.json)、[候補/重複比較](../../../../reports/quality/manifests/candidate-comparison.json)、[複雑度](../../../../reports/quality/manifests/complexity-summary.json)に分母と個別データがあります。madgeのcycle pathsをSCC群数と直接比較しません。CLIのJSONがNode26のpipeで64KiBに切れる問題は、同じToolの公式APIで全graphを保存して回避しました。TS5 peerのscoped overrideはSupplementalとして明示しています。

cloc/tokeiはworking tree、customはimmutable HEADを読むため、新しい文書の増加をToolの測定誤りとみなしません。Productionは変更なしです。未使用/重複/CCだけを根拠に独立ValidatorやOracle、GM/Playerを共通化しません。

Semgrepはunsafe HTMLとsafe sanitizer、CodeQLはevalを検出しました。CodeQLが同じ孤立fixtureのDOM代入を見逃したことを記録し、一般queryにGeneratorの決定性policyを期待しません。[Security記録](../../../../reports/quality/manifests/security-summary.json)はnative SARIFを元にし、候補を確認済みの漏洩と呼びません。

NPM監査は`--include=dev`で対象を明示し、Bundle APIが変更したNODE_ENVを復元する回帰テストを追加しました。全依存の既知advisoryは9件、production-onlyは別記録です。無条件audit fixは実行していません。
