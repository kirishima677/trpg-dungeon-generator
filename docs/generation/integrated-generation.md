# Phase 3-10: Integrated Dungeon Generator

Recipeから7工程を統合実行し、確定済みの物理構造と社会的構造を維持したDungeonDocumentを組み立てる。プレビュー候補の生成と新規保存を分け、既存ダンジョン・Markdown・Store・履歴は自動変更しない。正式な設定／プレビューUIはPhase 3-11の範囲。

## 開始点と互換性

- 最新master **079b600**（PR #36でPhase 3-09の `cdb9cf7` をマージ済み）から開始。実コード、Generator公開API、Validator、Repository、Snapshot、Undo/Redo、Markdown部分保存、入力取得トランザクションを確認した。
- 作業前の実測は **1,234 tests、TypeScript検査・production build・lint成功**。
- `integrated-dungeon-generation-v1` / `integrated-retry-v1` / `integrated-budget-v1` をPlanとReportへ記録する。結果に影響する再試行・配分規則はこの版の固定契約であり、公開実行オプションから変更しない。
- Recipe形式1.0.0、Input Snapshot、既存Profileと各Stage Generator Version、ハード制約は変更しない。未対応Recipeの版は既存Context構築で拒否する。統合Planの未対応版も検証で拒否する。将来の再生にはRecipeだけでなく対応する統合Generator版も必要。
- Dungeon JSONのみ **1.8.0**。確定経路と `optional-generated` Originを最小限追加。IndexedDBは **v7のまま**で新規テーブルはない。

## 公開APIと層

| 層 | 入口 | 責務 |
|---|---|---|
| Domain | `src/model/generation/integrated/index.ts` | 7工程、Attempt、Checkpoint、共有予算、進捗、全体検証、GMデバッグ |
| Assembly | `src/application/generation/assembly/index.ts` | 二段階ID割当、既存Factory／NormalizerによるSnapshot構築、Document比較 |
| Application | `src/application/generation/index.ts` | Request準備、Candidate生成、明示Apply、保存失敗の再試行 |
| Infrastructure | `src/repository/dungeonRepository.ts` | create-onlyトランザクション、同一操作の再送と競合の判定 |

DomainはReact／Zustand／Repository／DB／DOMへ依存しない。既存GeneratorをAdapterから呼び、探索アルゴリズムを作り直さない。AssemblyにもGeneratorの再実行はない。Clock／ID FactoryはAssembly境界に注入でき、既存Factoryの既定値も維持する。

```ts
const service = createDungeonGenerationService({
  reader: generationInputReader,
  repository: dungeonRepository,
});
const prepared = await service.prepare(request);
if (prepared.status === 'ready') {
  const result = await service.generate(prepared.context.recipe, {
    documentName: '生成ダンジョン',
    signal: controller.signal,
    onProgress: event => updatePreviewProgress(event),
  });
  if (result.status === 'success') {
    // Preview here. Call only on an explicit user Apply action:
    const saved = await service.apply(result.candidate);
    // Switch the editor only after saved/already-applied, using documentId.
  }
}
```

`prepareDungeonGeneration(request, reader)` は既存の `prepareGeneration` と同じ契約。既存の本番ReaderはProfile・Theme・Piece・Content・Faction・Encounterを1つのread transactionから固定する。生成／再生中はライブラリを再読込しない。

`generateDungeon(context, {budget?, signal?, onProgress?})` は検証済みIntegrated PlanとReportまで。`generateDungeonCandidate(recipe, {documentName?, idFactory?, clock?, signal?, onProgress?})` はAssemblyとDocument検証まで。後者はRepositoryに依存せず、Preview候補を返す。`assembleDungeonDocument(context, plan, options)` は単独でも使え、未検証Planは独立検証を通す。

Domain結果は `success | invalid-input | proven-impossible | search-exhausted | budget-exceeded | cancelled | validation-failed`。完成・検証済みの場合だけPlan／Candidateがある。Assemblyの `invalid-plan / assembly-failed` はApplicationでは `validation-failed`、予算と中断は元の分類を維持する。保存結果は別の `saved | already-applied | conflict | save-failed | cancelled | invalid-candidate`。

## Plan・Attempt・Checkpoint

Integrated Plan schema1.0.0はRecipe Identity（Recipe全体のSHA-256）、Input Fingerprint、3つの統合Version、7つの成功Plan、`selectedAttempts`、独立再計算可能な統計を持つ。Map／Set／探索Queue／Callback／Clock／永続IDは含めない。成功Planをdeep freezeし、上流結果を変更しない。

工程順は `composition → graph → placement → routing → faction → encounter-entity → scenario`。各入力はその時点の成功済み上流Planのみ。既存の上流identityとexecutionを通じて乱数scopeを分離するため、Placement 0のRouting 0とPlacement 1のRouting 0は異なる試行となる。Compositionをroot generation attemptとして扱い、別の重複したgeneration番号は新設しない。

Orchestratorの最大開始回数は、同一上流scopeごとにComposition2、Graph2、Placement3、Routing2、Faction2、Encounter2、Scenario2。RootのComposition開始数は既存Profileの `maxGenerationAttempts` でも制限する。全体のGenerator呼び出しは48回まで。既存の `maxRoutingAttempts` や `maxPlacementAttempts` 等は**各Generator内部の探索上限**のままで、Orchestrator再起動数に流用しない。

CheckpointはRecipe Identity・統合Version・上流output identities・工程input identity・出力hash・不変Plan・正常検証済み状態を保持する。現在の成功prefixだけ、最大7件。Checkpointの参照証明は当該管理器が発行したものだけを受理し、別Recipe／版／入力／未完了／偽造レコードを拒否する。外部CheckpointのImport／途中永続化はしない。

上流再試行では対象とその下流を全破棄し、対象のAttemptを増やして子番号を0に戻す。例えばPlacement再試行ならCompositionとGraphを同じ参照で保持し、Placement〜Scenarioを破棄する。過去Planは保存せず、上限付きStage履歴とRetry Recordのみ残す。完全に同じ入力identity・Attemptの重複呼び出しを抑制するが、同じ見た目でもscopeが違う有意な再探索を禁止しない。

## 再試行と失敗の意味

`invalid-input`、`cancelled`、内部例外／検証不成立は即時終了。内部例外を数学的な不能に変換しない。GeneratorのRetry Recommendationを参考に、現在の工程以下の上流で、開始回数が残る対象だけを選ぶ。

通常は同一Stageを再試行し、上限後に近い上流へ戻す。局所 `proven-impossible` は同じ入力を再試行せず上流へ戻す。Routing入力だけの不能をRecipe全体の不能に昇格しない。上流に戻れなければ `search-exhausted`。全範囲の必要条件を検査するCompositionの確実な不能だけは全体 `proven-impossible` を維持する。

任意Encounterの正常スキップ、任意Content不足、正常な探索Scenario fallbackは再試行理由にしない。Room Count、選択素材、必須項目、禁止／必須隣接、部屋間隔、最大通路長、合流設定、Faction数、公開範囲を緩和しない。

Reportは失敗Stage、前後Attempt、再試行先、理由、残予算、無効化した下流を記録する。過去試行のエラーはStage履歴にあり、成功した最終結果のErrorと混同しない。失敗した最終試行の診断は最終diagnosticsにも残る。履歴は最大48呼び出し、診断100件で抑制件数も記録する。

## 予算と進捗

Profileの `maxTotalWorkUnits` を全工程共通の上限にする。Domainへ外部予算を渡す場合も上限を超えないbranded viewを作る。新しい `createGenerationWorkBudgetView(parent, limit)` は局所消費を親へ**1回だけ**課金し、失敗した予約は非消費。再試行／破棄／Checkpoint再利用でも返金しない。未使用の割当は消費していないため後工程へ使える。

固定配分v1は最適性を主張しない、実測比較用の保守的な規則：

| 用途 | 局所上限／予約（全体予算に対する割合） |
|---|---|
| Composition / Graph | 各試行12% |
| Placement | 各試行20% |
| Routing | 初回14%、同一scopeの次回17.5% |
| 最終検証用予約 | 10% |
| 前半4工程が残す下流用予約 | 追加10% |
| 最終検証が残すAssembly用予約 | 5% |

実際の試行上限は局所上限と残予算から予約を引いた量の小さい方。整数切り捨てで、予約は追加Workではない。Faction／Encounter／Scenarioは最終検証分を残した残予算内。開始できる局所予算が0なら `GENERATION_DOWNSTREAM_RESERVE` で停止し、0予算の再起動を繰り返さない。予約不足でもValidatorを省略しない。予約は完全な必要量保証ではなく、最終検証で不足すれば明示的に `budget-exceeded`。

上流再検証、Plan hash、入力索引、再試行判定、統合検証、Snapshot組立、Document検証、物理Networkの比較も課金する。AssemblyのWorkは構造と固定Snapshot由来で計数し、永続IDの文字数やClockによって決定的Reportを変えない。WorkはCPU命令数やミリ秒ではない。DomainにClockや実時間による停止条件を入れていない。

Reportの `successfulAttempts + failedAttempts + control = used`。successには最終的に破棄された成功Stage呼び出しも含む。Controlはidentity hash等で、総計への二重加算はない。Checkpoint再利用数は再試行時に保持した上流件数の累積であり、保持Plan数ではない。

進捗はStage開始／完了／失敗／再試行／中断と、Attempt、単調増加するWork、予算、成功済みStage数。通知は工程境界に限定し、候補ごとの通知はしない。上流へ戻ると成功済みStage数は減る。通知のpayloadとAttemptはfreezeし、Observer例外は結果や乱数・予算を変更せず `observerErrors` に記録する。

SignalはStage、Generator内部ループ、再試行、統合検証、Assembly、Document検証、Apply直前で確認する。ただし同一JS threadの長い同期探索中はUIからのabort処理自体が実行されない場合がある。即時UI中断の保証にはWorker等の実行分離が必要。

## 独立検証と証明の再利用

`validateIntegratedDungeonPlan(context, unknownPlan, {budget?,signal?})` は乱数を使わない。Recipe／Version／全Stage集合／各Attempt／全identity／参照／全体統計を確認する。既存Scenario Validatorの内部と同じ検証チェーンがCompositionから全上流Validatorを呼ぶため、一巡で全7工程を検査する。7つの独立した公開Validatorを順に呼んで同じprefixを7回検査する方式にはしない。

生成器がsuccessを返した後の統合検証不成立は `validation-failed` で、再試行により隠さない。同じContextとdeep-frozen Planを検証したprocess内だけWeakMap証明を発行し、直後のAssemblerでは二重の上流検証を避ける。未検証・deserialize済み・別ContextのPlanには証明がなく、再検証が必要。

## Document AssemblyとJSON 1.8

Pass1でDocument・Room・Connection・Faction・Relation・Encounter・EntityのIDをすべて確保し、Pass2で型別のMappingから参照を変換する。IDは1〜128文字、Document内全体で一意、Definition IDとの流用を拒否。MappingはJSON互換のRecordで、欠落・追加・種類違いを検出する。文字列の無差別置換はしない。

Roomは既存 `createPlacedRoom` を使い、Recipe内Pieceを独立コピーする。Room Key順に01から番号を付け、Theme名とGM情報を個別情報へ反映する。Themeに公開用配置metadataがないので、その説明を公開Room説明へ自動転記しない。GM Markdown内の `room-0001` 等は生成用キーのままで、番号01等と同じ安定順序に対応し、完全なID対応表はCandidate／デバッグにある。本文へ永続UUIDを埋め込まない。

Faction／Room Control／Relationのunknownとneutral、EncounterのSnapshotとRole、Entityの数量・所属・公開metadataを維持する。Room Theme必須OriginとEncounter Entry Originを既存形式へ対応付ける。新しい `optional-generated {generationRuleKey, slotIndex}` Originを追加し、任意生成Groupを手動由来へ偽装せず、既存Groupとも統合しない。Entity編集画面にも由来を表示する。

SourceはすべてRecipe内Definition。Snapshot用の既存Factory／Normalizerを再利用し、元ライブラリに登録／変更しない。変更可能な参照をRecipeと共有しない。ClockはAssemblyにだけあり、名前・ID・日時をSeedへ混入しない。

### 確定通路の保存

従来Connectionは端点と種別だけで、RendererがA*で再計算していた。このままでは複数経路の競合を解決したGenerator結果が消えるため、Connectionへ任意の `fixedRoute` を追加した。

```ts
type FixedRoute =
  | { version: '1'; kind: 'direct' }
  | { version: '1'; kind: 'cells'; cells: {x:number; y:number}[] };
```

セル経路は整数・直交連続・重複なし・1〜4096セル。未知の版・種別・属性・異常座標を拒否する。旧Documentにはこの属性を作らず、今までどおり動的Routingする。新規生成は直接接続／通常／door／secretを含め確定形状を保存する。IDやConnector IDを経路セルに埋め込まない。

Resolverは保存経路の端点、Connector外側セル、実占有との非衝突を確認し、有効ならA*を使わず採用する。部屋移動・回転・別部屋による閉塞などで無効なら、通常Routerへfallbackする。元の経路は履歴payloadに残るため、Undoで戻せば確定経路を再利用できる。メタデータ編集はGeometryを変えない。Scene cacheの署名にもfixedRouteを含める。

既存Corridor Networkへ同じセルと方向マスクを渡し、特殊接続の床も描画対象にする。特殊接続の線／秘密表示は床上に維持する。直接接続は床セル0・両端の開口を保持する。保存／Import／Undo/Redo後のGeometryをテストした。任意の手動編集後に生成時のハード制約を維持する保証はなく、編集後は通常エディタの規則に従う。

旧1.0.0〜1.7.0は既存Normalizerで1.8.0へ移行する。1.7のFaction／Encounter必須配列検証も残す。DBの新規テーブル／index migrationは不要。従来出版物のgolden hashは維持し、旧テストの現行schema期待値だけを1.8に更新した。

### Documentの意味的比較

既存 `assertDungeonDocument` の後、`compareDocumentWithPlan(context, document, plan, mapping)` が全Snapshot、参照、数量、Origin、Role、支配、公開範囲、Markdownを再構築結果と比較する。部屋数だけの比較ではない。

永続IDはMappingで正規化し、名前と日時はAssembly metadataとして扱う。別のID Factory／Clockでも同じ意味のDocumentを認める。全Room実セルと、既存Geometryから再構成した通路セル・方向マスク・共有・秘密レイヤーも比較する。この比較ではA*のfallbackを使わず、確定経路が失われたら不一致にする。

## Scenarioと公開情報

Documentの既存 `markdown` にGM Scenarioを格納する。Player Briefingは独立Projectionから構築し、Candidateの `scenarioDocuments.playerMarkdown` に保持する。Player文書、構造化Scenario Plan、Recipe、生成履歴、ID MappingはDocumentに追加永続化せず、Candidate／GM用Export／Recipe再生で扱う。Quest管理スキーマは新設しない。

現在のライブラリではなく固定Planの公開metadataだけがPlayer文書へ届く。生成候補・プロジェクトJSON・Recipe・ReportはすべてGM用で、Player JSONとして配布しない。Player SVG／HTML／ZIPは既存Publisherを経由する。秘密Connectionを先に除き、独立した公開Networkと開口を作り直す。保存経路も含めた新しいGeometryが既存公開APIを通るようにした。

一意な非公開文字列をDefinition／部屋／勢力／Entity／IDへ入れ、実際のPlayer Markdown・SVG・HTML・ZIP・manifestからの非漏洩を確認した。明示的にpublic指定された配置説明は公開される。特殊接続のピース印刷は既存Publisherの警告／未対応条件を維持する。

## ApplyとRepository

`applyGeneratedDungeon(candidate, repository, {signal?})` はこの実行で検証・freezeしたCandidateだけを受理する。Documentを保存前に再検証する。ライブラリ変更を理由に固定候補を無効にしない。生成時にはRepositoryにもStoreにも書き込まない。

Repositoryの `createGenerated` は1つのread-write transactionで新規行をaddする。GM Markdownは同じDocument行なので部分保存がない。既存IDの同一payloadは `already-applied`、異なるpayloadは `conflict` で上書きしない。別WindowでMarkdownが変わっていても保護される。

同一Candidate・同一Repositoryの進行中Applyをまとめ、成功した操作の再送で重複Documentを作らない。保存例外／quota／transaction abort後は候補を保持し、保存だけ再試行できる。Transaction開始前のabortは保存しない。commit境界後にabortされた場合、保存済みなのに未保存と報告しない。

既存Document置換／部分Mergeは**未対応**。そのため既存Documentを対象にしたCAS置換や一括置換Undoは提供しない。新規保存後のエディタ切り替えはPhase 3-11が明示的に行う。通常編集のUndo/Redo・Markdown部分保存の回帰は維持する。processをまたぐCandidate復元／apply証明は未実装で、Worker導入時はdeserialize後の再検証と証明発行が必要。

## 検証とサンプル

作業前1,234件から **30 testsを追加し、全1,264件成功**。`npm run build`（TypeScript型検査＋production build）と `npm run lint` も成功。

制御用Adapterテストでは正常順序、Routing／Placement／Graph／Composition／Faction／Encounter／Scenarioへの再試行、局所不能、即時終了、Checkpoint破棄と偽造拒否、予算view、通知不変性、キャンセル、診断抑制時の最終理由保持を確認した。実Generatorによる固定Seed19ではComposition／Graphを保持し、Placement1でRoutingを回復して同じPlan・Reportを再生する。

Assembly・保存テストでは全ID、Snapshot独立性、Origin、直接接続、競合解消済み通路、Geometry改変、参照改変、公開情報改変、JSON round-trip、別ID／日時の意味的同一性、最終Validator不足、中断、実IndexedDBのtransaction rollback、保存だけの再試行、重複Apply、ID競合、既存Markdownの保護、commit後のキャンセルを確認した。既存のエディタ・出版・JSON互換性・静的依存関係の回帰テストもすべて通過。

```sh
npm test
npm run build
npm run lint
node --import tsx scripts/integrated-generation-smoke.ts
node --import tsx scripts/integrated-generation-smoke.ts --ruins
node --import tsx scripts/integrated-generation-smoke.ts --empty
node --import tsx scripts/integrated-generation-benchmark.ts
```

非UIスモークは全工程、統合検証、Assembly、Document検証、JSON round-trip、元ライブラリ削除後のRecipe再生、両Markdownと決定的Reportの一致を確認する。React／Zustand／DOM／IndexedDBを起動しない。

- 廃城（`castle-5`）：8部屋、3勢力、係争1部屋、秘密接続2、Encounter7、Entity Group22。 [Document JSON](integrated-sample-dungeon.json) / [Recipe](integrated-sample-recipe.json) / [Integrated Plan](integrated-sample-plan.json) / [Report](integrated-sample-report.md) / [Trace](integrated-pipeline-trace.txt) / [GM Markdown](integrated-sample-gm.md) / [Player Briefing](integrated-sample-player.md) / [SVG](../images/integrated-dungeon-debug.svg)。Player Briefing以外はGM用。
- 地下遺跡（`ruins-0`）：非矩形L字Piece、5部屋、Factionなし、未支配領域、守護者・祭具・Trap、秘密経路。 [Document JSON](integrated-ruins-dungeon.json)。
- 空の探索：Theme／Faction／Encounter／Entityなしでも探索ScenarioとDocumentを構築。 `--empty` で再現できる。
- 大規模地下都市：96／200部屋までの生成を実測し、到達上限と失敗工程を記録する。成功していない大規模Documentを成果物として追加しない。

既存のImport関数でDocumentを読み戻し、実際の既存Map RendererでSVGを生成してPNGに変換し、廃城と非矩形遺跡を目視確認した。[廃城の表示](../images/integrated-document-map.svg) / [遺跡の表示](../images/integrated-ruins-map.svg)。

ブラウザーでは既存エディタの起動まで確認した。ファイル選択の自動操作が利用できなかったため、ブラウザーUIからのImport操作の完了は未確認。Import・Repository読込・Store編集・Undo/Redoは実APIを使う自動テストで確認している。

## 固定Seed比較・性能

最新masterと同じStage Generator群を、同じSnapshot・ハード制約・Seed（`placement-corpus-0`〜`99`）・共有Work **500,000** で比較した。Recipe／Context準備、全7工程、統合検証、Assembly、Document検証まで。Repositoryの保存時間は含まない。過去の各Stageへ別々に500,000を与える方式の70件成功とは条件を区別する。今回の単一共有予算ではRoutingまで70件、最終Documentまで69件となった。

[測定baseline JSON](integrated-performance-baseline.json) に692ケースの数値を保存した。A〜Dは内部Adapterを使う比較用policyで、公開Recipeオプションではない。Eは公開Domain APIとAssemblerを使う。各Stageの内部探索・Versionは同じ。

| 指標 | A: 単一試行 | E: 配分付き統合 |
|---|---:|---:|
| 全工程成功 | 69/100 | 84/100 |
| Routing成功 | 70 | 85 |
| 予算到達 | 31 | 16 |
| 平均Work | 254,357.61 | 212,955.38 |
| 平均処理ms | 121.214 | 140.675 |
| 中央値ms | 117.107 | 135.827 |
| p95 ms | 177.791 | 214.017 |
| 最大ms | 199.738 | 247.016 |

成功数は増え、平均Workは減ったが、実時間は増えた。短い試行を切り替える際の再検証・hash等の負担もあり、Workを実時間の代替指標とみなせない。時間はローカルでの観測値で、CPU専有や他環境での同値を保証しない。

| Stage成功数（再試行を含め、そのSeedで一度でも成功） | A / 100 | E / 100 |
|---|---:|---:|
| composition | 100 | 100 |
| graph | 100 | 100 |
| placement | 100 | 100 |
| routing | 70 | 85 |
| faction | 70 | 85 |
| encounter-entity | 70 | 85 |
| scenario | 70 | 84 |
| integrated-validation | 69 | 84 |
| document-assembly | 69 | 84 |
| document-validation | 69 | 84 |

同時成功 68、回復 **16**、成功→失敗 **1**、両方失敗 15。回復Seedの最後の切替はRouting 2件、Placement 14件。Graph／Composition／下流Stage再試行だけによる回復は今回0件。成功率目標90%には到達しておらず、84%を実測値として報告する。

回復したSeed：8, 12, 17, 19, 21, 29, 31, 37, 50, 55, 59, 63, 64, 77, 85, 92。回帰したSeed：placement-corpus-51。Seed51は局所Routing上限と切替により、単一試行では見つかった経路へ到達しなかった。ハード制約を緩めて回帰を隠していない。

EのCheckpoint再利用は累計279件。2回目以降の同名Stage呼び出しの消費は7,026,121 Work（再実行コストの部分集計）。A/E全体Work差は-4,140,223。両者は意味が異なり、追加再試行コストが負という意味ではない。

### 戦略別（同一共有予算・各100Seed）

| 戦略 | 成功 | 平均Work | 中央値ms | p95 ms |
|---|---:|---:|---:|---:|
| A-single-pass | 69/100 | 254,357.6 | 117.107 | 177.791 |
| B-routing-retry | 69/100 | 254,357.7 | 115.839 | 168.688 |
| C-placement-retry | 69/100 | 254,357.7 | 115.068 | 171.351 |
| D-hierarchical | 69/100 | 254,357.8 | 115.215 | 170.917 |
| E-budgeted | 84/100 | 212,955.4 | 135.827 | 214.017 |

B〜Dは局所配分なしなので、最初のRoutingが共有予算をほぼ使い切ると再試行できず、成功数を増やせなかった。Eは局所停止と未使用予算の再利用を組み合わせる。予算到達には全体枯渇だけでなく局所上限・下流予約による停止も含む。

### 予算感度・入力条件比較

感度分析は同じ20Seed、配置／Topology／合流比較は同じ10Seed。100Seed全体の結果と混ぜない。各条件のProfileとInput Fingerprintを記録し、部屋数等のハード制約を黙って変えない。

| 条件 | 成功 / 試行 | 平均Work | 中央値ms |
|---|---:|---:|---:|
| budget-0.5 | 15/20 | 161,920.3 | 129.478 |
| budget-1 | 15/20 | 252,718.5 | 140.955 |
| budget-2 | 19/20 | 355,741.0 | 148.451 |
| budget-4 | 17/20 | 547,923.7 | 142.112 |
| placement-compact | 8/10 | 224,051.0 | 141.208 |
| placement-balanced | 6/10 | 275,731.6 | 140.392 |
| placement-spread-out | 10/10 | 169,806.9 | 141.426 |
| topology-linear | 10/10 | 180,347.6 | 138.182 |
| topology-branching | 6/10 | 275,731.6 | 142.591 |
| topology-loop-rich | 9/10 | 210,148.4 | 144.221 |
| topology-hub-and-spoke | 7/10 | 258,477.5 | 141.665 |
| topology-mixed | 10/10 | 207,257.5 | 152.030 |
| merging-false | 7/10 | 252,831.6 | 136.305 |
| merging-true | 6/10 | 275,731.6 | 142.618 |

予算設定もSnapshotとInput Fingerprintに含まれ、乱数scopeや局所停止点が変わるため、2倍より4倍で成功数が少ない条件もあった。配置／Topology／合流設定の変更もFingerprintを変えるので、同一Placementに対して1つのスイッチだけを操作した局所比較ではない。特定の配置好みや合流設定が常に最適とは言えない。規模や制約が違う入力にこの順位を一般化しない。

### 規模・高密度・異常系

規模ケースは512×512、linear、追加辺0、2×2 Piece、既存のFaction／Encounter設定、Work上限10,000,000。全設定最大ではない。各規模2Seedを実際のCompositionから実行し、固定した成功Planを注入して成功数を増やしていない。

| 部屋数／条件 | 成功 / 試行 | 平均Work | 平均ms | 最大ms | 主な停止 |
|---|---:|---:|---:|---:|---|
| size-1 | 2/2 | 10,751.5 | 27.504 | 27.742 | なし |
| size-8 | 2/2 | 1,942,437.5 | 478.270 | 488.299 | なし |
| size-32 | 1/2 | 5,262,900.0 | 909.919 | 1031.001 | budget-exceeded |
| size-96 | 0/2 | 8,000,003.0 | 1390.146 | 1417.010 | budget-exceeded |
| size-200 | 0/2 | 8,000,002.5 | 1375.708 | 1410.688 | budget-exceeded |
| dense | 0/1 | 400,003.0 | 112.727 | 112.727 | budget-exceeded |
| tight-routing | 0/1 | 450,003.0 | 149.865 | 149.865 | budget-exceeded |

96／200部屋は予算到達を正しく報告し、Document未完成を成功にしていない。高密度は8×8、tight-routingは最大通路長1セルで、通常の500,000 Work内で検査した。いずれも探索停止であり、入力全体の数学的不能を主張しない。

### 処理境界・サイズ・メモリ

Recipe／Context準備を `prepareMs`、生成〜検証を `milliseconds`、両方を `totalMilliseconds` として記録する。Stage遷移間の時間を集計し、Retry Decisionだけ／Checkpoint照合だけ／Markdownだけの個別wall timeは未測定。MarkdownはAssembly時間に含む。RepositoryによるSnapshot取得・保存時間も未測定。

| E成功群の処理境界 | 中央値ms |
|---|---:|
| composition | 3.013 |
| graph | 8.076 |
| placement | 12.302 |
| routing | 14.193 |
| faction | 13.891 |
| encounter-entity | 16.921 |
| scenario | 20.173 |
| integrated-validation | 27.295 |
| document-assembly | 1.190 |
| document-validation | 3.625 |

E成功群のIntegrated Planは168,477〜320,361 bytes、Documentは36,318〜65,163 bytes、Recipeは25,368〜25,369 bytes。Document IDは永続化境界で生成するため、Documentのbyte数は同じ意味でも変わり得る。

実行環境：Apple M4 Max、16 logical CPUs、RAM 64 GiB、darwin 25.6.0 / arm64、Node v26.13.1。process全体の累積maxRSS最大は **355.36 MiB**（KiBをbytesへ変換）。heapはGCを含む観測値。Stage別独立peakやCPU専有条件の測定ではない。

## Phase 3-11への引き継ぎ

UIは `createDungeonGenerationService` のprepare／generate／applyとCandidate／Reportだけを利用でき、各Generatorの内部状態を操作する必要はない。公開ProfileとRequestの既存編集機能からRecipeを固定し、AbortSignalと進捗Callbackは実行境界に置く。

PreviewではCandidate.documentとscenarioDocumentsを使い、GM前提、最終状態、過去失敗履歴、残予算を別々に表示する。Work消費率を完成率にしない。`conflict` と `save-failed` は生成失敗と区別し、後者はCandidateから保存だけ再試行する。保存成功後にrepository.load(documentId)を既存エディタへ渡す。

再生成はRecipeと対応する統合3Versionから行い、時刻／永続IDを除いたPlan・Attempt・Markdown・Reportを比較する。Result／Candidateのデータ本体はJSON互換だが、Runtime Context、Signal、Callback、Repository、検証証明はWorkerへ渡せない。Worker境界ではRecipeからContextを再構築し、受信結果を適用前に再検証する必要がある。

既存Markdown Editorを開くと保存したGM文書を利用できる。再生成で手編集済みMarkdownを上書きする機能はない。Player Briefingの保存・公開目標の編集、構造化Scenarioの永続化は後続設計。Recipe／Report／GM候補をPlayer出版へそのまま含めない。

## 既知の制約

- 同一予算比較で成功率は改善したが、全Seedの成功を保証せず、成功から失敗に変わるSeedも記録した。配置／Routingの探索量が主な制約。
- 局所予算は入力規模別の最適化済み予測ではなく固定割合。入力によっては予約が過大／不足となる。予算を増やすと試行の切替時点も変わるため、成功集合は単調に増えるとは限らない。
- 96／200部屋ケースには全工程成功がなく、既存上限内でも予算到達する。大規模Stageアルゴリズムの最適化、配分予測、Workerを今後検討する。
- 実測時間はローカル環境の観測値であり、Workと同一視しない。メモリはprocess全体の累積peakで、Stage別独立peakではない。
- 置換／Merge、永続Checkpoint、Worker通信、サーバー生成、複数フロアは未実装。新規Document保存に限定する。
