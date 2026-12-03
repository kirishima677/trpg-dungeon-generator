# 退役の計測と再適格性確認

開始点はPR #49マージ後のmaster `17854d2`。前後のTooling母集団は08-A/Bから継承し、Gitで追跡するJS/TSからsrc・tests・e2e・設備の負例fixtureを除いたもの。測定定義は同じで、対象から消えたH1のファイルだけを差分とする。[集計の定義とコマンド](../tooling-complexity-review/reproduction.md#歴史測定責務集計依存)

SLOCは `audit:codebase` の静的レポート、CC/Cognitiveは `analyze:complexity` の同じESLint/SonarJS規則。Adjusted CCは各計測単位の `CC - 1` の和。Cognitiveは正値だけの合計。Exportは同じ `tsconfig.quality.json` とTypeScript Compiler APIの `getExportsOfModule` でファイルごとの名前を数えた。依存はdependency-cruiserの型込み出力から同じ2端点間を1 pairとし、型のみとpreCompilationOnlyを除いたものをruntimeとして集計した。

保護対象の配列・設定はGit diffで照合する。判定Evidenceは `evaluatedPaths`、必須結果の欠落・重複、実測0と未測定、同数置換、severity、stale Golden、Fail-Closedを確認する。MicroとHistoricalを含む設備Unitの正例と、独立した負対照は同じ既存テストを使用する。隔離実行の方法は [08-Bの負例手順](../tooling-simplification/requalification.md)、[07の再現手順](../tooling-refactor/reproduction.md) を参照する。

前後のローカル所要時間は同一端末の単発のwall秒。NodeとChromiumを揃え、インストール後のキャッシュを使用し、計測同士を直列実行する。端末負荷・ブラウザの初期状態は制御していない。

## 実測差分

| 指標 | 退役前 | 退役後 |
|---|---:|---:|
| JS/TSファイル | 61 | 57 |
| SLOC | 11,407 | 10,878 |
| 関数・評価単位 | 837 | 819 |
| CC合計 | 2,056 | 2,013 |
| Adjusted CC | 1,219 | 1,194 |
| Cognitive正値合計 | 1,156 | 1,140 |
| CC p95（順位） | 8（796位） | 8（779位） |
| 最大CC / 最大Cognitive | 75 / 143 | 75 / 143 |
| Exportされた名前の合計 | 112 | 111 |
| 内部Runtime / 型込みimport pair | 56 / 57 | 52 / 53 |
| 循環を含むRuntime SCC | 0 | 0 |

削除529 SLOC、追加0、純削減529。追加コードや別ディレクトリへの移動は0件。削除では既存の単位18、基礎値18、Adjusted CC 25、Cognitive正値16が計測から外れた。残存した全行のpath・symbol・行・列・値は前後で一致し、同一Refの再計測も一致。旧reporterのdefault exportが1減。内部依存4 pairはH1から `common.ts` または `coverage.ts` に向かう辺。旧reporterへのCLI起動3箇所は子processの依存として数えた。H1への残存コードの内部辺は0。

npm入口は4減、追加0。構成ファイル、依存、Lockfile、テスト、fixtureの増減は0。文書・機械可読の小さい記録を追加し、現行ガイド、索引、C1候補状態を更新した。型・Lint設定の除外を加えず、対象の物理削除によって測定された値。

## 運用時間

| コマンド | 退役前（秒） | 退役後（秒） |
|---|---:|---:|
| `npm test` | 18.74 | 17.19 |
| `quality:fast` | 46.76 | 43.87 |
| `quality:gate` | 98.37 | 98.09 |
| `quality:verify-tools` | 17.74 | 16.30 |
| `analyze:complexity` | 10.99 | 11.42 |
| `docs:check` | 2.52 | 2.50 |

退役前の全設備fixtureは初回に、Semgrepキャッシュ内の消失したPythonへのsymlinkで1件失敗した。既存指定版のSemgrep 1.187.0を再取得し、同じ条件で19件通った再実行を前後表に使用した。実測は単発で、処理速度の恒常的な改善は判断できない。今回確認した効果は保守コード・入口・内部依存の削減。

## 再適格性

- 現行Node 1,339、互換性129、Chromium 7、Golden 105が成功。固定100 Seedの84成功・16失敗、既存fingerprint `9f33e72f5db513db41499e2ee15f64f25fdc3dad337f74a2d9d8449522fcf871` を確認。CAS、旧DB、Worker生成・取消・終了、Work、独立Validator/Oracle、GM/Player情報分離は既存の回帰を実行した。
- 設備Unit 32、全Fixture 19、必須Fixture 12、Micro・Historicalが成功。隔離した設備の9変異を、対応するassertionまたは必須group契約が検出した。Validator 6変異は、期待診断の差4件と、誤受入2件で検出した。CI集約とArtifactのshellでは成功・失敗・取消・skipと欠損・空を照合した。
- 完全gateの15必須結果、構成fingerprintと、退役ファイルを除いたFindingのidentity・多重度・severity・分類が前後で一致。退役パスの誤解消は0。fastのMarkdown未測定による誤解消は0。実機CIは最終ブランチのcommit checksで、既存の6 groupと集約を照合する。
- 退役後のブランチから取得した隔離checkoutでも初期の静的7出力と旧文書検証を再現。CAS修正後の検証Refでは部屋座標10を維持し、競合通知あり、Markdownを保持、create-onlyはconflict、strict型検査exit 0。現行の旧JSON比較も実行した。
- `tests/auditTooling.test.ts` 7件、`audit:typecheck`、元TS/TSXの `analyze:coverage` が成功。`analyze:all` はexit 0、旧ASTの `custom-audit` と `bundle` はsuccess。任意の指摘ありは各Toolの結果として記録した。

基準のmasterと設備の変更commit、実行回数と状態は[機械可読記録](../../../../reports/quality/tooling-retirement-h1/verification.json)に記載。最終検証は作業ブランチのHEADで、完全ゲート、短縮ゲート、全設備Fixture、複雑度2回、文書と既存負対照を実行し、別途リモートの実行SHAを照合する。

文書はUpdated。ADR-0023の判定、証拠・互換条件に変更がないため新規ADRはNot Applicable。既存Findingの状態を引き継ぐ。Phase 4移行はB（Ready with Follow-up）。
