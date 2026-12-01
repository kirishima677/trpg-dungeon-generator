# Phase 3.5-05: Application・Repository改善結果

2026-12-01。判定は **B: Merge with Follow-up**。保存互換補完と生成後会計の担当を分離し、Session metadataとValidator完了結果の読取権限を型で限定した。今回の改善は責務と権限を見つけやすくするもので、条件総量の削減ではない。新しい製品file2、内部export2、helper呼出と追跡の費用も増える。最終マージは利用者が判断する。

Beforeはマージ済みPR #42を含む最新master `c3bf78078dca129234d25b0af7388d58b335d734`。After code/設備は`98cf737b7433fd7db30992efff2d173c4829c156`。実装前に[計画](plan.md)と16ケースの期待値を固定した。Source/設備の変更と、後続の文書/小さい集約のcommitを区別する。関連: [ADR-0021](../../../adr/0021-readonly-state-ownership.md)、[所有権・Use Case正本](../../../architecture/application-persistence.md)、[保存契約](../../../architecture/document-persistence.md)。

## 変更と維持した契約

| 対象 | 変更 / 効果 | 維持 / 追加費用 |
|---|---|---|
| Repository | normalizeStructureをnormalizeMainEditorSnapshotとして純粋adapterへ移動 | 関数bodyのtoken同一。最新row/Revision比較後、同じCAS transaction内で呼ぶ。検証→保存済みMarkdown保持→write、通知root completeを維持。追跡fileは増える |
| Application | buildAssemblyReportが入力Reportをcloneし、完了した組立の工程/Work会計を所有 | Budget消費権なし。失敗診断cap、実行順、WeakSet能力、WeakMap Apply single flightはServiceに残す。新しいruntime import1 |
| Session | EditingSnapshot propertyをreadonly | open/edit/save/observeだけがmetadataを更新。generic Tのdeep readonly/freezeを追加せず、参照変化による編集世代/epochを維持 |
| AUDIT-002-F2 | 完了Map/SetをReadonlyMap/ReadonlySet、origin Writer bundleの読取参照も限定 | producerの必要なMap/Set書込を維持。phase順を型で完全強制しない。Runtime guard、tick、first-errorを変更しない |
| 設備 | 生のCCからscope別Adjusted/分布/分位点/順位/閾値率と比較を追加。初期SkillをAGENTSから案内 | 補助指標を新たな必須failにしない。未知入力の検査とTooling複雑度が増える。基準/Rule/対象除外を変更しない |

DocumentとLibraryの契約は一律に共通化しない。DocumentはUUID Revisionとrowを同一transactionでCAS、DefinitionはupdatedAt CAS、Pieceは独自参照/削除契約。load/listは参照、編集開始はversioned load。save全体検証はCAS前、main保存の補完はCAS後という既存のfirst-error差も維持した。失敗/競合/削除を一つのundefinedへ変換していない。DomainへDexie/Window/Revisionを逆流させず、未知Import→parse/重複key/version/正規化/検証、Exportのmetadata非混入、独立GM/Player投影を保持した。Server実装や共通Repository frameworkは追加していない。

## 規模と複雑度

[機械可読集約](../../../../reports/quality/application-refactor/before-after.json)。Source SLOCは36,935→36,952（+17）、Source file368→370（CSS等も含む）。Applicationは12file/1,465SLOC→13/1,479、Repositoryは12/563→13/566。Runtime/開発依存とlockは不変。Toolingの規模は52file/10,557SLOC→54/10,751で、追加計測とそのテストの費用を含む。Test/Fixtureの規模は同集約の排他的分類を参照する。

| Scope | 関数数 | CC合計 | Adjusted | p95 / p99 | max | CC>15 | Cognitive正値合計 |
|---|---|---|---|---|---|---|---|
| Production | 4,349→4,350 | 12,111→12,112 | 7,762→7,762 | 10/24→10/24 | 88→88 | 118→117 | 7,171→7,171 |
| Application | 88→89 | 283→284 | 195→195 | 12/24→12/24 | 24→24 | 3→2 | 191→191 |
| Repository | 83→83 | 221→221 | 138→138 | 7/21→7/21 | 21→21 | 1→1 | 93→93 |
| Generator | 1,315→1,315 | 4,192→4,192 | 2,877→2,877 | 13/31→13/31 | 88→88 | 58→58 | 3,321→3,321 |
| Test/E2E | 3,909→3,937 | 5,737→5,792 | 1,828→1,855 | 4/7→4/7 | 20→20 | 4→4 | 1,763→1,792 |
| Tooling等 | 728→777 | 1,791→1,907 | 1,063→1,130 | 8/21→8/21 | 75→75 | 11→12 | 1,065→1,113 |

前3つの小領域はProductionに含まれ、足して全体としない。SourceのCC+1は新しい関数のbase値+1で、Adjusted増加0。未変更責務の固定4,301関数はCC11,963/Adjusted7,662のまま。抽出群は48→49関数、148→149/Adjusted100のまま。全体のmedian1、p75=2、p90=6も不変。Source p95順位4,132→4,133で値10は維持、p99順位4,306→4,307で値24を維持した。Application p90=7→8は順位80→81に対し、CC≤7が前後80件のままで、22→8の本体と新15の位置が変わったため。関数増加だけを説明にせず、境界直下の件数まで確認した。最大/Adjustedの悪化ではない。全分布・率・境界の実数をJSONに保存した。

| 責務group | Before CC / Cognitive | After CC / Cognitive | 解釈 |
|---|---|---|---|
| generateDungeonCandidate本体 | 22 / 25 | 8 / 8 | 実行制御を残す |
| buildAssemblyReport本体 | なし | 15 / 17 | 既存会計/工程条件の移動。2つのmap callbackも移動 |
| 上2本体合計 | 22 / 25 | 23 / 25 | CC+1はbase。Cognitive総量は減っていない |
| normalizeStructure→normalizeMainEditorSnapshot | 21 / 10 | 21 / 10 | body token同一の移動/改名。高複雑度の解消とは扱わない |

[Lineage](../../../../reports/quality/application-refactor/function-lineage.json)はpath/symbol/line/現在columnとGitの抽出groupを保存する。旧column欠測を測定済み値で埋めず、名前だけでcallbackを同一視しない。readonly3fileは同じTypeScript条件のJS出力が一致する。一般的semantic lineage・closure同値を実装/証明していない。Cognitiveは正値母集団なので全関数平均/percentileはnull。Adjustedを本質的複雑性や全実行経路と呼ばない。

## 増加・閾値・結合度の統制

| 変化 | 原因・判断 | 統制 / 後続 |
|---|---|---|
| Production CC+1、file/export増加 | Explained and Accepted。会計の独立owner、base1追加 | Source Adjusted/Cognitive不変、Characterization/Golden、caller限定 |
| Repo高CC21が新pathに出現 | Explained and Accepted。既存補完の移動 | body token同一、保存/競合/Migrationで回帰。点数目的の細分化なし |
| Tooling Adjusted+67、Cognitive+48、高CC+1 | Explained and Accepted。summary/比較/fixtureとunknown外部出力の検査 | complexityValues CC19はarray/object/rule/path/message/値の検証と任意座標。8テスト。新gateなし、未測定を0扱いしない |
| Test Adjusted+27/Cognitive+29 | Explained and Accepted。16ケースcharacterizationと型の正負検査 | 製品変更前に固定した期待値を保存。既存test削除/変更なし |
| F2のphase順と深いmutable値 | Explained with Follow-up | readonlyでcollection誤更新を拒否。内部import Rule/opaque phase型は費用に対する必要性を再評価、3.5-07で追跡 |

直接fan-out（type含む）はService13→14、Repo8→7。小さくなったRepoの直接数だけで結合低減とは扱わない。推移到達はService167→168（runtime162→163）、Repo28→29（runtime25→26）。assemblyReportは直接3type参照、runtime依存0だがtype barrelを辿る到達164があり、型読解の広がりは残る。mainEditorSnapshotは直接4（type含む）、推移22（runtime20）。module単位のApplication efferent7/afferent7は不変、Repository efferent7は不変、afferent5→6は追加CharacterizationのFixtures辺も含む。全数は[結合集約](../../../../reports/quality/application-refactor/before-after.json)を参照。

限定した実行経路では、会計をService直下のhelperへ移したため追加の関数呼出は1段。Repo補完は元からlocal関数呼出で、file移動によるcall深度増加はない。これは対象経路の手動評価で、Promise/JS callbackを含む全体最大call-depthは未測定。新内部export2にproduction caller各1、public indexへのre-exportなし。既存層/循環検査を維持し、新内部専用Ruleを追加したとは扱わない。

## 状態・順序・テストの解釈

状態のowner/writer/readers/寿命/同期/不変条件は[正本の表](../../../architecture/application-persistence.md#状態所有権と順序)に記録した。CAS前後、session epoch/edit generation/single flight、stale result、save中追加編集、commit開始後取消、Recipe Snapshot、能力/Apply cacheの所有と破棄を評価した。本文保存は既存debounce、失敗/競合時は現在draftを保持し、無条件Retry/自動Mergeを追加しない。Library notify例外はcommit後に伝わる既存差異で、Document通知の隔離と同じではない。実害を確認済みの新bugとはせず契約検討を残す。

型の正例はread viewの読取とwriter更新を許可、負例6操作はMap/Set/readonly propertyの誤用を拒否した（TS2339×3、TS2540×3）。Runtime freezeやT/Map値の深い不変性までは保証しない。F2はPartially Addressed。Runtime順序/先行拒否/tickは変更なし。F1の未到達拒否は今回の分岐を触らず、解決したとも新テストで覆ったとも扱わない。

変更前の公的入口CharacterizationはRepository10、Application6の16ケースを2テストで実行する。保存hash、入力不変、revision変化、通知数、競合/不存在と不正入力のfirst-error、Report全文hash、Work、到達phase、observer失敗を比較した。空名は既存正規化で受け入れられる挙動を固定。Fake Applyは制御の検証、fake-indexeddb NodeはCAS/rollback、実Chromium E2Eは実IndexedDB/別窓/Workerを担い、Fakeのみで永続化原子性を証明しない。

Source Coverageは357→359file、branch9,557/11,949（79.98%）→9,580/11,949（80.17%）。Applicationは240/307（78.17%）→258/307（84.03%）、Repository+DBは181/192（94.27%）→182/192（94.79%）。期待した追加ケースの効果があるが、file率を特定関数の率へ転記しない。新fileも分母に含む。抽出helperの未到達は[branch位置の手動評価](../../../../reports/quality/application-refactor/coverage-path-review.json)へ保存した。組立budget-exceeded、旧補完の最終entities空配列fallbackは既存gap、assemblyStatusが非成功時の内側success分岐は現条件では到達不能な既存記述で、点数目的には削除しない。[検証集約](../../../../reports/quality/application-refactor/verification.json)にline/statement/functionと分母を併記する。

## 設備・Skillと未測定

既存生結果を使う補助集計、標準compare、悪化時の調査手順、[初期Skill](../../../../.agents/skills/complexity-change-analysis/SKILL.md)を実装した。前回04-Aのp95順位4,114→4,132、afterでCC≤9が4,124なのでp95=10となる説明を再現し、今回のbase増加とreadonly writer/readersを実際に追跡した。Level 2を基本に、今回要求された仮想変更/独立評価を追加。全量監査を軽微な変更へ一律要求しない。自動AST lineageや高CC×未到達分岐の関数単位joinは未実装で、3.5-07で具体的必要性と費用を評価する。効果時間/tokenは未測定。

[仮想変更4課題](change-impact.md)は、実装fileを局所化しても調査fileが増える費用を示す。機械的なSLOC減少から認知改善を推定しない。性能は同じ105ケースの単発観測とBundle/チェック所要時間を記録し、最適化効果とは判断しない。保持heap/Peak、save/load専用遅延bench、全体最大call-depthは未測定。Sourceの条件移動に対して大規模UI/Store再設計を先行させない。

## 最終検証とマージ判断

最終結果は[verification.json](../../../../reports/quality/application-refactor/verification.json)、再実行は[reproduction](reproduction.md)。必須品質gateと補助解析を区別し、既存型59/ESLint等の負債を0件とは報告しない。補助解析はstrict probe2,464、Semgrep32、CodeQL226、npm audit9（high/critical0）で不変。Knip378→377は診断候補の変化、削除の許可とはしない。Source複製55、Test複製61は不変で、独立Validator/Projectionの意図的重複を共通化しない。設備が生成する集約の追加は旧形式に対するadditive変更。Rule/閾値/Baseline更新なし。

独立評価は[merge-assessment](merge-assessment.md)。実装完了・品質成功・マージ推奨は別の判断である。対応する後続F1/F2と未測定を明記したB判定とし、PR作成/マージは行わない。

## 文書影響評価

Status: Updated。Application/Persistence・Module Catalog・Change Guide・Test Architecture・ordered-validation・品質コマンド/CI・ADR索引・Finding/工程索引・READMEを更新した。状態/transactionの図と通常保存/部分保存の回復手順は既存Document保存を正本として参照し、同じ契約の第二の状態図を作らない。ADR-0019/0020のAccepted判断は上書きせず、局所的権限の決定を0021へ記録した。

Error Handling、Import/Export、Projection、Domain JSON/Recipe/Worker版の仕様本文はNot Applicable（意味/公開契約を変更していない）。現行入口と未変更証拠、回帰先はUse Case表・保護領域JSONへ記録した。新規の文書延期や承認待ちはない。開発Skillはrepo内に置き、AGENTSの短い参照で案内する。
