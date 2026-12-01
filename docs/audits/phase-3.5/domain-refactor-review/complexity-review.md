# Phase 3.5-04-A: 複雑度変化と構造の独立評価

2026-12-01。対象は未マージの[PR #42](https://github.com/kirishima677/trpg-dungeon-generator/pull/42)。判定は **B: Merge with Follow-up**。決定分岐の大部分は責務別moduleへ移動した。全体の分岐総量が大幅に減ったとはいえない。一方、Validatorのネストと確認済み参照の型表現は改善し、新たな管理不能の状態や確認済み動作回帰は見つからなかった。後段の拒否経路不足と分散した順序契約は追跡する。[マージ判断](merge-assessment.md)、[仮想変更課題](change-impact-scenarios.md)、[再現手順](reproduction.md)へ根拠を分ける。人間が最終判断し、この作業ではマージしない。

製品コード、既存Test、Expectation、Baseline、Golden、解析設定・閾値、依存package、DBは変更しない。以下の統計は評価対象の固定refであり、分析文書の追記を製品改善に加算しない。

## 1. 比較基準・設備・限界

| 対象 | 固定値 / 選定理由 |
|---|---|
| Phase 3.5-04開始 | `e1622cd7cf601ed3c7c941ad4ee30a86fdf403b5` |
| 調査開始時PR HEAD | `315a4f4079270cb17547b67096c4c696f5e094f2` |
| fetch後のmaster / Merge Base | 両方`e1622cd7cf601ed3c7c941ad4ee30a86fdf403b5` |
| PR状態 | #42 open、draft=false、merged=false。分析追記は同じ未マージbranch |
| 実測cacheのBefore / After | `e1622cd` / `4102817`。Afterのsrc treeはPR HEADとbyte一致 |
| 今回の追加計測 | PR HEAD全体のanalyze:complexity、Beforeの2旧実装を同じESLintのlintTextで再測定 |
| 実行環境 | Node v26.13.1、npm 11.20.0、ESLint 10.16.0、SonarJS 4.2.3、TS 6.0.3、parser 8.74.0 |

開始時clean。現在のcheckoutを使い、強制checkout・reset・未コミット変更破棄は行っていない。元の監査/実装報告を評価結果で書き換えない。履歴資料へのリンクだけを追加する。

同一lockfile・設定・Tool版・分類を確認した。Before/Afterの旧analyze:allのscope fingerprintは一致する。今回のcomplexity単独runはTool集合が違うため全体report fingerprintは異なるが、対象Rule/config/入力分類を個別照合した。旧npm版は独立記録がないため同一だったと推測しない。今回同じ環境でBeforeの2ファイルをimmutable blobからlintTextし、CC/Cognitive89件のline/column/messageが旧出力と一致した。変更のないsrc355 blob（CSS/asset等を含む）の4,260関数は今回の全体再測定で全件一致。これで製品の比較母集団を再確認した。Testは最後のFixture guard追加を含むPR HEADで集計し、古いAfter結果を流用していない。

Sourceはsrc配下、Domainはsrc/modelのうちgenerationを除外、Generatorはsrc/model/generation。Validator表はGenerator内のvalidation.ts/validationディレクトリというファイル境界であり、全てのvalidate名の関数を網羅する分類ではない。TestはtestsとE2E、Fixtureはその内数、Toolingは残るCLI/設定で分離した。各scopeは分析用の重複するviewで、足し合わせない。

機械データは[comparison](../../../../reports/quality/domain-refactor/complexity-review/complexity-comparison.json)、[分布CSV](../../../../reports/quality/domain-refactor/complexity-review/complexity-distribution.csv)、[lineage CSV](../../../../reports/quality/domain-refactor/complexity-review/function-lineage.csv)、[閾値超過全件](../../../../reports/quality/domain-refactor/complexity-review/threshold-exceeded-functions.csv)、[結合度CSV](../../../../reports/quality/domain-refactor/complexity-review/module-coupling-comparison.csv)。全体Raw、Coverage HTML、AST、DBをGitへ追加しない。

## 2. 指標の定義

ESLint classic CCは関数ごとに基礎値1。if、for/for-of/for-in/while/do-while、catch、三項、各&&/||/??、default parameter/代入pattern、論理代入、optional member/call各段、default以外のswitch caseへ1を加える。switch自体/defaultはclassicでは加算しない。arrow・nested function・callbackは別関数で、外側へ内側の分岐を重複加算しない。class field initializer/static blockも暗黙関数として対象になり、TS宣言だけの型やファイルProgramは除く。関数名だけで識別せずpath/line/columnを使う。同じ行の同名callbackがあるためcolumnを落とすと固定母集団を誤対応する。

SonarJS Cognitiveはif/loop/catch/三項/switchの構造とネスト、else/else-if、ラベル付きbreak/continue等を評価する。switchはcaseごとにCCと同じ加算ではない。この版の論理式は演算子の連続をflattenし、||/??を加算せず、&&等の切替を加算する（JSX短絡等の例外あり）。optional chaining/default引数をCCと同様には加算しない。通常のreturnは単独加算しない。個々の関数のown scoreを使い、nested込みのfile scoreと混ぜない。

CCはmax0、Cognitiveは閾値0の既存収集設定のまま。分析上の超過は**strictly >15**で、正式gateに追加しない。p値はnearest rank `sorted[ceil(p*n)-1]`、偶数medianは中央2値の平均。Cognitiveは正値のみToolから得られるので、平均/分位点/割合も正値母集団の値。全関数の平均・分位点・超過割合は未評価/null。正値合計は0の寄与を足しても変わらないが、Toolの加算スコアの総和でありシステム認知負荷ではない。

## 3. Production全体のCCと分布

| Metric | Before | After | 差分 |
|---|---|---|---|
| 解析入力file | 343 | 357 | 14 |
| 関数を含むfile | 302 | 315 | 13 |
| Function数 | 4,330 | 4,349 | 19 |
| CC総和 | 12,091 | 12,111 | 20 |
| Σ(CC−1) | 7,761 | 7,762 | 1 |
| 平均 | 2.7924 | 2.7848 | -0.0076 |
| Median | 1 | 1 | 0 |
| p75 | 2 | 2 | 0 |
| p90 | 6 | 6 | 0 |
| p95 | 9 | 10 | 1 |
| p99 | 24 | 24 | 0 |
| 最大 | 186 | 88 | -98 |
| CC>15件数 | 109 | 118 | 9 |
| CC>15割合 (%) | 2.5173 | 2.7133 | 0.1959 |

| CC区間 | Before | After | 差分 |
|---|---|---|---|
| 1 | 2658 | 2662 | 4 |
| 2-5 | 1227 | 1229 | 2 |
| 6-10 | 264 | 266 | 2 |
| 11-15 | 72 | 74 | 2 |
| 16-20 | 39 | 43 | 4 |
| 21-30 | 42 | 48 | 6 |
| 31-50 | 20 | 21 | 1 |
| 51-100 | 7 | 6 | -1 |
| 101+ | 1 | 0 | -1 |

CC総和+20のうち+19はFunction数増加に伴う基礎値。残る分岐要素は+1（7,761→7,762）。Adjustedを実行時の全経路数や本質的複雑性と同一視しない。

p95の順位は4,114→4,132（+18）。CC9以下は4,115→4,124（+9）で、Beforeは境界に1件の余裕、Afterは8件不足する。CC10の区間へ順位が入ったため9→10になった。計測方式変更や既存4,260関数の悪化が原因ではない。低CCの関数も置換され、全体ではCC1が+4、2–5が+2、6–10が+2、11–15が+2、中程度以上が+9。母集団を増やしたこと自体でp95上昇が必然になるわけではなく、この具体的な分布と順位の組合せによる。

固定母集団は、byte一致fileの4,260関数に、変更file内の同一公開Symbolまたは一意な正規化AST対応57関数を加えた4,317。CC p95は9→9、総和12,062→11,795。後者の−267は主にfacadeから分岐を出した値なので、改善総量として解釈しない。未対応13旧関数→32抽出先関数のAdjustedは16→284（+268）。固定側−267と合わせて全体+1に整合する。抽出先を捨てて固定母集団だけを評価すると、移動分を削減と誤認する。

Columnを含めた固定対応では、既存関数のCC増加は確認0。2つのfacadeは低下、55関数はCC不変（うち53は移動したAST対応）。正規化では型/コメント/書式/括弧/nonnull/asを除くが、closure環境の等価性までは証明しない。重複hashを無理に1対1へ結び付けず、未対応は責務lineageで扱った。名前だけ変更した独立関数・新規ドメイン検査・完全な検査削除として確認できたものは0。抽出/置換を新機能/削除とは数えない。

## 4. Scope別・Cognitive

| Scope | 関数数 Before→After | CC合計 | Adjusted | p95 | >15件数 |
|---|---|---|---|---|---|
| production | 4330→4349 | 12091→12111 | 7761→7762 | 9→10 | 109→118 |
| domain | 428→428 | 1392→1392 | 964→964 | 11→11 | 11→11 |
| generator | 1296→1315 | 4172→4192 | 2876→2877 | 12→13 | 49→58 |
| generatorValidatorFiles | 115→125 | 703→713 | 588→588 | 28→24 | 8→14 |
| changedFamilies | 70→89 | 399→419 | 329→330 | 8→23 | 2→11 |
| unchangedProduction | 4260→4260 | 11692→11692 | 7432→7432 | 9→9 | 107→107 |
| tests | 3830→3909 | 5629→5737 | 1799→1828 | 4→4 | 4→4 |
| testFixtures | 145→219 | 303→401 | 158→182 | 5→5 | 0→0 |
| toolingAndConfiguration | 728→728 | 1791→1791 | 1063→1063 | 8→8 | 11→11 |

Cognitive正値母集団の全体値は以下。全関数分母による平均/割合/分位点は未評価。

| Metric | Before | After |
|---|---|---|
| n | 1,399 | 1,414 |
| sum | 7,191 | 7,171 |
| mean | 5.1401 | 5.0714 |
| median | 2 | 2 |
| p90 | 12 | 12 |
| p95 | 22 | 22 |
| p99 | 50 | 46 |
| max | 125 | 105 |
| above15 | 101 | 104 |
| above15Percent | 7.2194 | 7.355 |

| Cognitive正値区間 | Before | After |
|---|---|---|
| 1 | 648 | 650 |
| 2-5 | 435 | 438 |
| 6-10 | 159 | 161 |
| 11-15 | 56 | 61 |
| 16-20 | 26 | 27 |
| 21-30 | 36 | 39 |
| 31-50 | 26 | 27 |
| 51-100 | 10 | 10 |
| 101+ | 3 | 1 |

重要なのはfamily全体で、PreflightのCognitive合計は**157→161（+4）**、Encounter Validator群は**137→113（−24）**。全体7,191→7,171（−20）はその差と一致する。Preflight facadeの125→1だけを根拠に大きな複雑性削減を主張することはできない。

Preflightの+4はContentKind callbackの処理を明示for-ofへ移した部分。旧materials本体/子callback群の合計15→新resolveRoomMaterials/子callback群19。for-of自身+1と、既存のif/内側if/三項に付くネスト+1ずつで+4。その他の候補/制約の総和はほぼ同じ位置から責務へ移動している。有限Recordのcastを除ける代わりに構造スコアは増加した。

ValidatorはOriginの条件をcatch/Entity loop/if-chainの内側から専用関数へ出し、own-control最大ネスト5→4、Origin個別は1になった。この−24はネスト依存の構造スコアの改善であり、参照/数量/枠/公開等の判断自体が不要になったわけではない。Preflightの最大ネストは4→4。長いBoolean式は残り、抽選検査はそれぞれBoolean演算20を含みCC24でもCognitive7。二つの指標が異なる情報を示す例である。

## 5. Lineage・責務と閾値超過11件

```mermaid
flowchart TD
  OP[旧 preflightGeneration CC92 Cog125] --> PF[preflightGeneration facade]
  OP --> RM[buildRoomCandidates]
  OP --> MT[resolveRoomMaterials]
  OP --> CO[checkAdjacency / checkTopology / checkRoomArea]
  OP --> PO[buildFactionCandidates / buildEncounterCandidates]
  OP --> DI[createPreflightReporter / checkWeightReferences]
  OV[旧 validateEncounterEntitiesUsingModel CC186 Cog125] --> VF[validation facade]
  OV --> EN[checkPlanEnvelope / checkEncounters]
  OV --> ET[checkEntities]
  ET --> OR[checkRequiredOrigin / checkEncounterOrigin / checkOptionalOrigin]
  OV --> DE[checkRoomDecisions / checkEncounterDraw / checkOptionalDraw]
  OV --> CV[checkEntryCoverage]
```

旧Preflightは1file46関数→8file55関数、CC179→189、Adjusted133→134。旧Validatorは1file24関数→8file34関数、CC220→230、Adjusted196→196。Function数にはcallbackを含む。移動先は全て元のDomain.Generation内で、汎用Utilityへの隠蔽・Generator探索からValidatorへの判定移動・新規探索の追加はない。既存local helperの移設も含むため、全行をfacadeから新規抽出された関数とは数えない。

| 抽出先（全件） | 抽出元の確認範囲 | CC | Cognitive | 責務 |
|---|---|---|---|---|
| checkEntryCoverage | 旧validateEncounterEntitiesUsingModel内 L445–509 | 26 | 26 | Skip reason / inverse Entity references / required and optional Entry completeness |
| checkEncounterDraw | 旧validateEncounterEntitiesUsingModel内 L371–403 | 24 | 7 | Encounter chance, requested/generated count and status consistency |
| checkOptionalDraw | 旧validateEncounterEntitiesUsingModel内 L404–443 | 24 | 7 | Optional Content chance/count/status consistency |
| checkEncounters | 旧validateEncounterEntitiesUsingModel内 L127–186 | 23 | 12 | Template / Role / room slot / repetition / public metadata |
| checkEntities | 旧validateEncounterEntitiesUsingModel内 L187–351 | 17 | 13 | Common Content reference / kind / affiliation / capacity / payload, then Origin dispatch |
| checkEncounterOrigin | 旧validateEncounterEntitiesUsingModel内 L248–291 | 22 | 5 | Encounter Entry / role / candidate / quantity / edits cross-reference |
| checkOptionalOrigin | 旧validateEncounterEntitiesUsingModel内 L292–339 | 22 | 2 | Optional settings / slot / kind / candidate / quantity / repetition / privacy |
| checkAdjacency | 旧preflightGeneration内 L327–393 | 19 | 29 | Required and forbidden theme adjacency / missing references / degree |
| checkTopology | 旧preflightGeneration内 L394–451 | 16 | 12 | Graph necessary degree/style/count/type-weight conditions |
| resolveRoomMaterials | 旧preflightGeneration内 L178–240 | 18 | 17 | Piece geometry and weight / finite ContentKind materials / required warnings |
| buildRoomCandidates | 旧preflightGeneration内 L137–326 | 37 | 49 | Required counts / themed and unthemed eligibility / zero-weight dependencies / capacity |

旧の高CC2関数が閾値以下となり、上記11件が抽出先として閾値を超えるので **109−2+11=118**。残る107超過関数はbyte一致で不変。11件のBefore CCを0として差分計算しない。独立した旧関数としては存在せず、CC92/186等の親へ含まれていたためである。閾値CSVには旧facade2件と新旧不変107件、抽出先11件を残した。

検査式の移動をAST分岐要素で照合すると、Preflightはif35、logical50、optional member9、三項26、default2、for1が不変で、for-of10→11だけ増加。Validatorはif39→36とnon-default switch case0→3が相殺し、logical124、optional8、三項11、for-of10、catch2、default2が不変。これは判定が増えていないことの構文的補助証拠で、式の意味・短絡順・実到達可能性を単独で保証しない。Git diff、Characterization、Goldenも併用する。

Validatorのnon-null46→3は、主に既存rejectをneverの関数宣言にして既存guardで型を狭めた結果。OriginのExtract unionで引数を区別するが新しい受入検査は追加していない。unknown Originの拒否defaultも旧elseの拒否を保持。残るMap断定3、正規化JSON cloneのas1は未証明部分として残る。PreflightのRecord literal網羅性はcompile時の改善で、Runtime guard追加ではない。

## 6. 責務単位の集計

| 責務file群 | 関数数 | ΣCC | Σ(CC−1) | Cognitive正値合計 | 最大ownネスト |
|---|---|---|---|---|---|
| preflightFacade | 3 | 6 | 3 | 1 | 1 |
| preflightSelection | 5 | 9 | 4 | 3 | 2 |
| preflightMaterials | 6 | 26 | 20 | 19 | 4 |
| preflightRooms | 10 | 50 | 40 | 51 | 3 |
| preflightConstraints | 16 | 55 | 39 | 46 | 4 |
| preflightPopulation | 10 | 32 | 22 | 36 | 3 |
| preflightDiagnostics | 5 | 11 | 6 | 5 | 2 |
| validationFacade | 9 | 26 | 17 | 23 | 3 |
| referenceEnvelope | 5 | 19 | 14 | 7 | 1 |
| encounterValidation | 2 | 24 | 22 | 12 | 2 |
| entityValidation | 2 | 18 | 16 | 13 | 2 |
| originValidation | 8 | 58 | 50 | 9 | 1 |
| selectionValidation | 3 | 54 | 51 | 23 | 3 |
| completenessValidation | 3 | 28 | 25 | 26 | 4 |
| validationState | 2 | 3 | 1 | 0 | 0 |

複数関数を跨ぐ合計を人間の認知負荷と同一視しない。Reference検証はenvelopeだけで完結せず、encounters/entities/originsにもある。表の責務境界は排他的file単位の補助集計で、重なるドメイン概念を恣意的に二重加算しない。

| Hotspot / Source | 分類 | 根拠・削減可能性 |
|---|---|---|
| buildRoomCandidates / checkAdjacency / checkTopology | Mixed | 必須数・隣接・Graph成立条件は仕様上必要。候補/容量計算や重み0の特例は高密度で、宣言的表への全面置換の有効性は未評価 |
| resolveRoomMaterials | Mixed | 回転/占有/必須と任意の区別はEssential。型castを除くordered loopによる静的増加は説明可能。短いコードへ戻すだけでは改善しない |
| checkEncounters / checkEntities / Origin群 | Mixed | 相互参照・数量・所属・公開条件はEssential。文字列key encodingの反復とmutable参照bundleは実装上の負担。3残存assertionは条件が型へ表現されていない |
| checkEncounterDraw / checkOptionalDraw | Mixed | enabled/chance/status/requested/generatedの状態区別はEssential。長いBoolean式は読み替えが必要だが、異なるstatus集合を共通genericへ統合する利益は確認できない |
| checkEntryCoverage | Mixed | required/optional、Skip理由、逆参照はEssential。4loop/ネストと前段Mapの成立への依存が負担。現行分割後もCognitive26が残る |
| 単一passの順序 / Work / Runtime拒否 / 独立Validator | Essential | 先行検査、最初のError、予算、中断、未知入力、共有誤り回避の契約。数値のために省略できない |
| 旧の巨大関数での責務混在 | Accidental | 原因の異なる変更が同じ関数へ集まる。分離で入口は明確になった |
| 抽出先をpublic exportする内部境界 / mutable bundle | Mixed | TS module間呼出にはexportが必要。直接呼出を禁止する機械Ruleやphase型がなく、文書とcall-siteに依存する部分は偶発的負担 |
| システムの実認知負荷・AI Token/時間 | Undetermined | 比較実験がなく、行数やToolスコアから実測値を創作しない |

## 7. Module結合・呼出・共有状態

`src/model/generation/preflight.ts`（入力元fan-inはTestを含む全解決edge、fan-outは相手fileの重複を除く）

| Metric | Before | After |
|---|---|---|
| fanIn | 21 | 22 |
| fanOut | 14 | 8 |
| importStatements | 16 | 8 |
| typeOnlyImportStatements | 8 | 2 |
| runtimeOrMixedImportStatements | 8 | 6 |
| exportStatements | 9 | 2 |
| runtimeEdges | 8 | 6 |
| typeEdges | 8 | 10 |
| transitiveSrcOut | 33 | 40 |
| transitiveSrcIn | 117 | 124 |
| transitiveRuntimeOut | 19 | 25 |

`src/model/generation/encounters/validation.ts`（入力元fan-inはTestを含む全解決edge、fan-outは相手fileの重複を除く）

| Metric | Before | After |
|---|---|---|
| fanIn | 5 | 6 |
| fanOut | 9 | 12 |
| importStatements | 12 | 15 |
| typeOnlyImportStatements | 3 | 3 |
| runtimeOrMixedImportStatements | 9 | 12 |
| exportStatements | 3 | 3 |
| runtimeEdges | 9 | 12 |
| typeEdges | 3 | 3 |
| transitiveSrcOut | 107 | 121 |
| transitiveSrcIn | 48 | 48 |
| transitiveRuntimeOut | 89 | 102 |

Import文と解決edgeは異なる。re-exportやmixed importがあるので単純に足してfan-outへ置換しない。Preflightの型re-export8個と関数1個、Validatorの公開関数3個は同じ。Preflight facadeの直接fan-out14→8だけで全体の結合減少を主張できない。Validator facadeは9→12と増え、推移的な到達先も両方で増えた。追加helper/型module分が含まれる。fan-in各+1は追加Characterizationからの参照で、外部製品の新規利用ではない。

内部moduleは主にfacadeからのfan-in1。diagnosticsは6、validation/stateは7から参照される。Runtime SCC0、Type-only2、Combined3で不変。ただし同じDomain.Generation内のhelper境界と実行順はlayer Ruleでは強制しない。既存の検索側から新validation helperへのimportは0で、Generator→従来公開Validatorの呼出は維持。Geometry/Oracle・GM/Playerの判定を共通化していない。

静的部分call graph（同family内の名前付き呼出、reviewしたreporter closure、認識した同期array callbackのみ）の最大深さはPreflight6→7、Validator4→5 node。全70→89 node、81→123 edge。深さ増加は実在する追跡費用である。外部Resolver、動的dispatch、native method等を辿らないため完全なruntime call depthではない。helper間はこの範囲で循環なし。facadeから順序と委譲先を特定できる反面、単一fileを上から読む利点は減る。

| 境界 / 入出力 | 状態・Mutationと順序契約 | 評価 |
|---|---|---|
| Preflight facade / Snapshot→候補・診断 | normalizeInputSnapshotでdeepFreezeされる入力を読む。TS型自体はdeep readonlyではない。最後にsort/deepFreeze | 入力と最終公開契約は同じ。凍結を型だけで保証しない |
| createPreflightReporter / array+3 closure | diagnostics配列を同passだけで共有しpush。totalWeightもreportする副作用あり | 新規globalではないがreporterの所有と呼出順は理解が必要 |
| rooms / Snapshot+Reporter→PreflightRooms | local roomsを構築、capacity/required countを返す。materials closureはsnapshot/reporterを捕捉 | Search/RNGを持ち込まず必要条件に限定。ReturnType依存で制約側がrooms構造を参照 |
| constraints / PreflightRooms+Reporter | adjacency→topology→areaの順で診断を蓄積 | 意味のある順序がfacadeへ表れた。変更者がhelperの順を任意と扱うリスクは残る |
| population / Snapshot+rooms+Reporter | Faction候補はroomsを前提にし、Encounter候補は静的参照のみ | 変更理由は独立するが完全な無依存関数ではない |
| checkPlanEnvelope / Model+Plan→PlanIndexes | keyと個数を検査して4Mapを作る | Unknown JSONをtyped引数で安全と仮定できない。前段normalization/catchが必要 |
| checkEncounters / Model+Plan+run+indexes→EncounterChecks | resolutions/roomCountsの2Map、tick、first error。後段が全Encounter resolutionを前提にする | 部分成功stateを公開しない現行call-siteを維持する必要 |
| checkEntities / Model+Plan+run+2結果+generated→EntityChecks | originKeys/3Map、Snapshot bytes、tick。origin helperへmutable参照を渡す | 旧local stateと同じ寿命。ただし6引数と分散した書込先は追加の契約負担 |
| Origin helper | requiredはSet、EncounterはentryKeys、OptionalはSet/optionalCountsを書換え | 参照範囲を型で限定するがreadonlyではなく、同pass内の順序依存は残る |
| decisions / coverage | 書込済みMap/Setを読み、必須存在・抽選・Skip・逆参照を確認 | 新たに各helperを単独呼出すと前提を満たせるとは限らない |
| run | 既存Work Budget/metrics/中断を更新。RNGは要求しない | Mutableだが保護された既存状態。Search State/Random Stateの共有追加なし |

Preflight全familyの最大引数は旧reportを含め5→5、Validatorは公開入口を含め7→7。抽出した内部helperの最大は6。Boolean parameter出現は1→3で、既存generated flagをentitiesへ渡す分と、既存local enabledをOptional drawへ渡す分。新しい永続状態や分岐条件ではないがAPI理解の費用になる。引数名・型・必須/optional/default・戻り値はlineage JSONに保存した。

隠れた結合は、(1)envelopeで確定したkey数/一意性、(2)encountersで作ったresolutions、(3)entitiesが埋めたorigin/entry/count、(4)それをdecisions/coverageが読む順序。3つのMap.get!はこの前提の一部。旧実装にもlocal変数とコード順として存在したが、分割で跨ぐfileとexport面が増えた。facade・ADR・構造ガイドとCharacterizationで追える範囲であり、現時点で管理不能とは判断しない。一方、型だけでphase順を証明できるとは報告しない。

## 8. Coverage・拒否経路・残存リスク

CoverageはIstanbul元TS/TSX ASTのNode run。行/文/分岐/関数の率はfileの最小単位で、同file内の個別helperへ按分しない。function hit counterも保存したが、呼ばれたことと全契約の検査は違う。新helperのCognitive0は「未報告」と区別し、未計測率を0扱いしない。

| file | Line % | Branch % | Function % | Statement % |
|---|---|---|---|---|
| encounters/validation/coverage.ts | 88.46 | 82.85 | 66.66 | 89.28 |
| encounters/validation/decisions.ts | 82.6 | 92.18 | 100 | 84.61 |
| encounters/validation/encounters.ts | 96.66 | 96.66 | 100 | 96.77 |
| encounters/validation/entities.ts | 94.28 | 91.66 | 100 | 94.73 |
| encounters/validation/origins.ts | 100 | 100 | 100 | 100 |
| preflight/constraints.ts | 98.18 | 98.3 | 100 | 98.41 |
| preflight/materials.ts | 100 | 96.15 | 100 | 100 |
| preflight/rooms.ts | 100 | 98.46 | 100 | 100 |

family全体ではPreflight branch93.77→98.08%、Validator87.54→90.49%。分割で単独facadeのbranch率が変わるため、旧fileだけとの比較で検証悪化/改善を結論しない。

**AUDIT-002-F1: 拒否経路の到達確認不足（既存gap、確認済み、Medium、3.5-07へ）**。decisions.tsの18/37/59/78行の4つのifは拒否側hit0。旧validation.tsの対応372/391/409/428行でも0で、分割による退行ではない。「decision-contradiction」はcheckEncountersのslot整合性、「optional-decision-contradiction」はcheckOptionalOriginで先に拒否される。後段drawの検査が機能するかという目的には到達していない。Entry欠落のcoverage.ts L72、Skipの理由分岐L38/L41等も未到達。Goldenの有効Planだけでは不正Planの受入れを防ぐ保証にならない。将来の変更前に、そこへ到達する局所改変Planとfirst-error/tickを確認する追加テストを検討する。今回はテスト実装しない。

Origin fileの率100%は有用だが、条件の全組合せ・全意味入力・MC/DCの証明ではない。Entity payload L65はgenerated側だけ観測、非generated側の拒否は未観測。Envelopeの全体上限やper-room容量の拒否側にも未到達がある。追加50ケースは20Preflight/30Validatorを2テストで実行し、全Origin、正常/不正参照、診断順、input不変、凍結、size/budget/cancelを含むが全分岐網羅ではない。具体的なoutcome/tick回数と責務対応はJSONに保存した。型59件、Knip候補2件の公開型維持、保持heap/Peak未評価は既存報告どおり残る。

変更外の高CC/低Node coverage候補はGenerationWorkspace（line53.12/branch65.11/function33.33%）、PublishingWorkspace（52.17/76.82/44%）、PieceSheetPanel（65.67/61.16/53.57%）。いずれもbyte一致で、新規退行としない。UIのE2EをNode coverageへ混ぜていないので直ちに無検証とは扱わず、既存AUDIT-003/004/013/014の3.5-06実ブラウザ/寿命調査へ渡す。高CC高率のRouting/Resolverでも全入力保証はない。Source全体の上位15関数に対応するfile率と未到達sampleも機械データへ保存した。

## 9. 統制対応表と判定の分担

| Complexity Source | Invariant | Documentation | Test | Static Check | Residual Risk |
|---|---|---|---|---|---|
| 材料/候補/隣接/Graph必要条件 | 候補順・参照・診断・NOT_EVALUATEDと必要条件の区別 | ADR-0020 / 構造ガイド / Profile・Recipe | 20Characterization、generationPreflight/Recipe、Golden | Source型/有限Record、Layer | 未観測branch、仕様を満たす全組合せではない |
| Encounter/Entity相互参照・Origin・公開条件 | required/optional、Role、量、所属、公開を独立に検証 | ADR-0006/0020、Encounterガイド | 30Characterization、改変Plan、独立Oracle | TS union/never、Runtime guards、Rule | 未知JSON、clone as、残存Map断定、共有モデル境界 |
| 抽選・Skip・網羅性 | RNG再実行せず合法な結果を独立検証 | Encounter API、構造ガイド | quantity変更検証、Golden、部分Characterization | Runtime Validator、TypeScript | AUDIT-002-F1の拒否側が未到達 |
| Work/size/cancel/first error | tick列・予算・中断・最初の拒否を維持 | ADR-0004/0012/0020、Algorithm | 全tick trace、境界、105 GoldenのWork/attempt | Gate/immutable基準 | trace50は全入力ではない、bytes境界の残存枝 |
| 分割順とmutable pass state | 前段成立後に後段、同pass所有 | facade、ADR、入力/戻り値、構造ガイド | Characterizationと不正Plan | Layer/SCC、Source型 | AUDIT-002-F2: phase順・内部importを型/Ruleで強制しない |
| Definition/Instance/SnapshotとGM/Player | Schema/版・公開Projection・保存競合を保持 | Domain/公開境界/ADR-0019 | 互換129、公開sentinel、E2E7、AUDIT-001回帰 | 禁止依存、型、Required Quality Gate | 意味的な漏れを依存graphだけでは保証しない |

機械は型/解析/固定結果/lineage統計/リンク/Symbol/Workflowを再検査できる。AIの調査に適するのは分割元との対応、設計理由、文書更新要否、順序/公開/独立性の意味的一貫性。人間は新しい受入規則、境界/負債受容、Golden更新、マージ可否を判断する。CIはADR本文の意味・全入力の安全性・人間の作業時間・AI Token効率を強制していない。将来のAI意味レビューを、現在のRequired Checkで実施済みとは扱わない。

AGENTS→Architecture/Catalog→Change Guide→当該facade→ADRとテストという入口は存在する。追加moduleの前提は文書で追えるが、巨大Contextを読めば何でも安全に変えられる仕組みにはなっていない。global state/新規Search State/外部からの内部helper利用は確認0で、順序が完全不明・対応テストなしという新規管理不能領域は確認されなかった。ただしhelperを無秩序に再利用し始めると現在の設備では不十分になる。

## 10. 総合評価・引き渡し

| Evaluation Area | Assessment | Evidence |
|---|---|---|
| 局所的理解容易性 | Improved | 責務名と入口が明確。Origin等を限定して読める。実験的な認知負荷低下は未証明 |
| 全体的理解容易性 | Mixed | 14module増加とcall深さ+1。単一fileのlocal stateが分散 |
| 型安全性 | Improved | 既存guardでnonnull46→3、Record cast1→0。Runtime検査を保持 |
| 責務分離 | Improved | 材料/部屋/制約/由来/抽選/網羅性の変更理由で区分 |
| Module結合度 | Mixed | Preflight直接fan-out低下、Validator/推移到達と内部export増加 |
| 変更容易性 | Mixed | 仮想課題では必要なfocal範囲が減るがfile/docは増える。実作業時間未実測 |
| テスト容易性 | Mixed | 特定helperへ到達しやすいがpass状態の組立が必要。拒否経路gapは既存 |
| 決定性 | Unchanged | 105の個別hashとWork/tick。基準を再生成せず比較 |
| Compatibility | Unchanged | Schema/Repository/Worker不変、129 subset/GM・Player/E2E成功 |
| AI調査容易性 | Improved | 入口と責務/ADR/関連テストへ辿れる構造。ただし実Token/時間効果はUndetermined |
| 品質管理による統制可能性 | Mixed | 既存gateと固定traceが有効。内部phase契約と未到達拒否経路は未強制 |

B判定の理由は、指標上の分岐増加を限定的に説明でき、必要な責務・型安全性・不変条件の保護が確認できる一方、残る拒否経路gapと内部契約を追跡する価値があるため。Aの全面的改善とせず、Cに相当する確認済みの新規回帰や制御不能な状態は見つからず、Dに留めるほど証拠不足でもない。後続提案と受容する限界は[merge-assessment](merge-assessment.md)へ明示する。全コードの認知負荷削減・トークン削減・完全安全を保証する判定ではない。

旧Quality基盤はCC/Cognitive、分布、依存/循環、未使用候補、元TS Coverage、個別Seed比較を取得するには十分だった。取れなかったのは自動Function Lineage、scope変化の因果説明、phase順の意味保証、全関数Cognitive統計、実作業負荷。Git/ASTによる対応付け、抽選ケースのfirst-error追跡、責務の分類、仮想変更は手動・意味的分析が必要だった。将来の補助設備候補はcolumnを含む安定ID、lineage/Adjusted併記、highCC×未到達拒否枝、内部境界のRule/readonly phase入力である。現在の解析基準は変更しない。

Skill候補として「分割前後の同一性・分布境界の評価」「Characterizationが意図する段階へ到達したかの確認」「分散した順序/状態のレビュー」を記録する。一般化できるのは入力/Tool/母集団を固定し、基礎値・抽出・新規分岐を区別する手順。Seed/Work/105 Golden/ADR-0020の具体的意味はproject固有。一事例を完成した汎用Skillとせず、正式Skillや品質設備の実装は追加しない。

## 11. 今回の最終検証

| 実行 | 結果 |
|---|---|
| analyze:complexity（PR HEAD全体） | 成功。旧AfterとSourceのCC/Cognitive5,763測定が一致 |
| Before2旧fileの同一環境再測定 | 89測定が旧Rawと一致 |
| quality:fast | 成功、42.700秒 |
| quality:gate | 成功、94.260秒。Node1,323、Quality Unit11、Tool fixture12、Compatibility subset129、E2E7、Build |
| 105 Golden | 全一致、差分0。個別Seed/Plan/Report/Work/selected attempt/Markdown比較。固定100の84成功/16失敗も維持 |
| docs:check / git diff --check | 成功。文書の最終追記後も再確認 |
| JSON/CSV/対象path整合 | 分布、lineage、閾値120行（現行118＋旧facade2）、新規超過11件を照合 |
| 315a4f4からの保護対象差分 | src/tests/E2E/scripts/tools/.github/package/lock/Baseline/Golden/解析設定は不変 |

[実行manifest](../../../../reports/quality/domain-refactor/complexity-review/validation.json)に状態・対象commit・設定を保存する。分析結果を既存PR branchへ追記し、push後の最新commitのCIも確認して引き渡す。PRのマージは行わない。
