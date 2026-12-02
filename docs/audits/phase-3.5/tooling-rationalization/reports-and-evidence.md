# Report、Evidence、派生出力の必要性

`quality:gate` の実測出力は展開時12,971,327 byte。masterの6 CI Artifactの圧縮サイズ合計は1,895,354 byteで、入口とOS・圧縮条件が違う。CIの保存設定は14日。ローカル出力はignored cacheにあり、保持期間は利用者の掃除に依存。履歴の小さいmanifestと固定測定はGitに保存する。外部の手動利用頻度は取得していない。[実測](../../../../reports/quality/tooling-rationalization/observations.json)・[対象CI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/46810176267)

| 出力と生成元 | 実行入口、消費者、役割 | 再生成と削減余地 |
|---|---|---|
| `tools/*.json` / Runnerとadapter | 実行ごと。Tool状態、各指摘、metrics、範囲の診断、Evidenceをレビュー。run中の検証と一部が重なるが、保存時の情報量が統合結果と違う | ゲート出力が壊れた際の切り分けとscope読者を確認してから変更。1,710,219 byte（gate）。作成時間は未分離 |
| native出力、`raw/*.stdout` / `stderr`、SARIF | 計測ごと。adapterより独立したnativeの根拠、exit・signal・timeoutの調査。rawはgate 5,044,742 byte | 派生文書による置換を避ける。OSや版変更後の再生成では同じEvidenceを得られない場合がある |
| `quality-report.json` | 1,973,084 byte。互換比較、Gate判定、Artifact、AI/人の追跡。CIはrunの成功とnonempty uploadを要求 | 現在の機械可読の判定正本として維持。両configでの不一致や未完了を統合成功と解釈しない |
| `summary.md` / `ai-summary.json` | 3,181 / 41,144 byte。人とAIの迅速な状態確認。現行ガイドが案内。全Findingの代わりに限定一覧を表示 | 条件は正本と一貫させる。利用が確認できるうえサイズ効果が限定的で現行保持 |
| `findings.csv` | 634,347 byte。表形式・手動解析。正本と同じ現在・Resolved行。ゲートの判定後に生成 | Repo内部の読取り入口・外部利用は未確認。既存出力フォーマットへの依存を確認後、必要時に生成する候補。互換・値の追跡を保持 |
| native graph JSON、Worker JSON、DOT、Matrix | 別設定ごとの依存図、調査・レビュー。2 graph計2,291,245 byte、DOT/Matrix計440,735 byte、Worker JSONは両方283 byteで同一内容 | raw JSONとgraphの `modules` は一致、 `summary` は出力のpath表現が異なる。rawの保全を優先。DOT/Matrixはnative/補助辺から再生成可能な候補。版とWorker edgeが必要 |
| Coverage JSON/summary、HTML、LCOV | coverage任意、fixtureで検出確認。元TSの分母・未実行、JSONは比較、HTMLは人、LCOVは外部連携候補 | 既存の分母・COUNTERとfixtureを保持。HTML/LCOVの実消費を確認する。providerが異なる旧Nativeからの変換は前提外 |
| Benchmark、初期監査・旧Bundle・旧Native | 選んで実行。速度/設計・履歴を判断。Gitの小さい成果物は現行Reportとは役割が違う | Git Refと入力・lock・版・手順・期待値を保持。環境依存結果は許容差を先に明記 |
| CI ArtifactとWorkflow結果 | group・SHA単位で保存。失敗でも保全する。 `test -s` とupload、matrix結果・集約で評価。現在runの証拠 | 14日後の追跡は必要な要約をGitに。古いArtifactの再利用を現在の判定に代えない |

実測のCSV 2,963行はJSONの現在2,547とResolved 416に対応し、7列の値と行の多重度も一致した。AIの集計はnew 13・existing 2,534・resolved 416。後続で出力を変える場合は、同一対象を比較し、列順・fingerprint多重度・quote・既存読者・旧Report読取り境界を確認する。

保護する情報は、未評価と測定済み0、 `evaluatedPaths`、解消の評価範囲、Toolのexit状態、identityと多重度、Severity、比較可能性、Fail-Closed、Commit・Fingerprint、旧v1読取り。削除済みパスを解消へ昇格させない。Tool専用JSONとnative出力では、実際の観測を残し、正規化が成功した状態と区別する。[08-Bの実測と契約](../tooling-simplification/comparison.md)・[ADR-0023](../../../adr/0023-quality-evidence-contract.md)

転送量や生成費用の期待値は最大削減候補の目安。実際の圧縮量と時間、Readerの頻度、将来の規約変更は未測定。Report出力の限界は、削除の採否を決める情報として利用する。
