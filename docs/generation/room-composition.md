# Phase 3-03：Room Composition Generator

2026-11-29。固定したGeneration Contextから部屋の種類・数量と構造候補を決める工程を実装した。
出力は`RoomCompositionPlan`であり、DungeonDocumentやEntity Instanceを作らない。
Piece、回転、座標、接続辺、Connectorの割り当て、通路、勢力、Encounterはこの段階で確定しない。

## 公開APIと実行例

公開入口は`src/model/generation/composition/index.ts`。

```ts
import {
  generateRoomComposition,
  validateRoomCompositionPlan,
} from './model/generation/composition';
import { createGenerationWorkBudget } from './model/generation/workBudget';

// ContextはprepareGenerationまたはbuildGenerationContextのready結果を使う。
const result = await generateRoomComposition(context, {
  attemptIndex: 0,
  budget: createGenerationWorkBudget(100_000), // 省略可。他工程とも共有できる
  signal: abortController.signal,             // 省略可
});

if (result.status === 'success') {
  const validation = validateRoomCompositionPlan(context, result.plan);
  if (validation.valid) {
    // 次期Dungeon Graph Generatorへ渡す。ここでは保存や配置を行わない。
  }
}
```

ContextはRecipeを検証したBuilderから取得する。実行時のWeakSetで構築済みContextを識別するため、JSON化したContextや単なるオブジェクト複製は受け付けない。
復元にはRecipeを読み込み、`buildGenerationContext`を呼ぶ。WeakSetの識別情報はRecipe／Snapshotへ追加しない。
GeneratorはRepository、IndexedDB、React、Zustandに依存せず、素材を再取得しない。

非UIスモークテスト：

```sh
npx tsx --tsconfig tsconfig.app.json scripts/room-composition-smoke.ts
```

`--json`を付けると、`type: room-composition-plan-debug-gm-only`のデバッグJSONを標準出力へ出す。
正式な保存・Import形式ではない。GM専用の参照や内部条件を含むため、Player成果物へ追加しない。
スクリプトはテスト用Fixtureをメモリ上に作るだけで、ユーザーライブラリへ登録しない。

## Planの構造

| フィールド | 意味 |
| --- | --- |
| schemaVersion | 中間Planの構造バージョン`1.0.0` |
| compositionVersion | 候補・探索・乱数消費の契約`room-composition-v1` |
| inputFingerprint | 元RecipeのSnapshot全体のFingerprint |
| execution | Seed、Random Version、Generator Version、成功したAttempt Index |
| roomCount / rooms | 確定した部屋数とPlannedRoom |
| adjacencyRequirements | 規則ID、関係、source／targetのRoom Key、好みの重み |
| topologyFeasibility | 必要辺数・端点数、次数の上限、潜在辺数、未評価の工程 |
| statistics | 数量・由来・セル数・Connector・必須Entityグループ数の集計 |

部屋には`room-0001`から始まる一意なKeyを最終的な選択順で付ける。
KeyはPlan内の生成識別子であり、UUID、現在時刻、部屋名称、DB登録順に依存しない。
後続グラフの頂点IDや乱数ストリーム識別に使い、永続化用Room IDや表示番号への変換は統合工程で行う。

PlannedRoomは以下を持つ。

- `roomThemeId`: Theme ID、または未設定を示すnull。架空のTheme IDを使わない。
- `origin` / `reason`: 最小出現数、required隣接による追加、重み付き選択を区別する。最小出現枠には規則IDを保持する。
- `pieceCandidates`: Piece ID、重み、占有セル数、回転ごとの外接寸法・Connector能力・変換済みConnector。
- `requiredContents`: 必須Entry ID、Content ID、種別、数量。名称・説明・GM情報は複製しない。
- `capabilities`: 個別候補から求める最小／最大セル数、Connector能力、論理次数上限、回転の集合。

Pieceの複数回転を別Pieceとして重みに加算しない。Pieceや回転を選ぶ乱数は消費しない。
Plan・候補配列・Connector・集計は再帰的にfreezeし、探索中の可変状態とは分離する。
グラフの再試行では同じPlanを再利用できる。後続工程で候補を狭める場合は派生データとして保持する。

`requiredRoomCount + adjacencyRequiredRoomCount + weightedRoomCount`はroomCountと一致する。
`unthemedRoomCount`はThemeの有無を表す別の集計なので、weightedRoomCountと重複し得る。
最大占有セル数は候補ごとの上限の合計であり、全Pieceを同時に配置できることを示さない。

## 候補と既存処理の再利用

Phase 3-02の固定したResolver結果を使い、候補を再取得・再抽選しない。
Dungeon Theme、Room Theme、タグ、明示指定・除外、構造条件、Profileの回転・重みは既存Resolverの結果を維持する。
適格性で除外されたPieceを大きな重みで復活させない。Pieceの重み0は必須Themeでも解除しない。

`pieceBounds`と`getWorldConnectors`で回転済み寸法、Connectorの位置と方向を求める。
同じPiece・回転の幾何情報は1回のGenerator呼び出し内でキャッシュする。
一部屋用と複数部屋用の候補を分け、再試行のたびに変わらない形状を評価し直さない。
呼び出し間の可変キャッシュは使わないため、初回／2回目でPlanや処理予算の消費が変わらない。

マップ幅・高さ、単独Pieceの床セル数と総床セル上限を満たさない候補を除く。
複数部屋では通常接続に使えるConnectorが最低1つ必要。一部屋ならConnectorなしも許可する。
Room Themeのrequired隣接先の種類数を満たす候補も必要になる。

### Connector能力の監査結果

既存`canConnect`は同じ部屋・欠落端点・使用済み端点を拒否するが、Connector.kindによって論理接続の種類を制限しない。
そのためopen / door / secret / lockedを独自に「通常接続不可」とは扱わない。
有効な幅1の外周Connectorを1つの端点として数え、同じIDを複数の接続枠として数えない。
Profileで正の重みを持つ接続種別を`connectionTypes`へ残す。通常能力はcorridorまたはdoorが有効な場合に数える。
通常・全接続能力は同じ端点集合の上限なので、両方を加算して利用できるとはしない。

この上限はConnectorの同時利用、対向方向、隣の部屋、通路の成立を保証しない。
具体的なConnectorの割り当てや接続種別は後続工程で決める。

### 必須コンテンツ

既存Resolverの未解決・種別不一致・制作条件との衝突は自動承認せず、そのThemeを使わない。
必須Themeなら失敗、任意Themeなら除外して診断する。必須Entryを省略してThemeを使うことはない。
Entityの既存純粋なContent Snapshot検証を公開し、256 KiB上限も再利用する。UUIDを発行するFactoryは呼ばない。
必須Entryは1件につき1つのEntityグループとして数え、quantityをInstance件数へ加算しない。
maxTotalEntitiesは既存の上限500以下。Encounter・任意Content・最終的なEntity全体のバイト数は後続工程で確認する。

## 構成探索

1. 構築済みContextとOptionsを検証する。
2. 適格な候補・構造・必須Contentを用意する。
3. Profile範囲内の部屋数ごとに、必須枠・依存条件・セル数・端点数などの必要条件を確認する。
4. 残った部屋数から一様に選ぶ。候補が1つなら乱数を消費しない。
5. ID順の最小出現枠を乱数なしで確保し、required隣接の依存関係を閉じる。
6. 現在の残り枠、maxCount、セル数、Entity数と矛盾しない正の重みの候補を抽選する。
7. 追加した部屋から新しい依存条件が発生したら、その追加必須枠も確保する。
8. 構成全体の必要条件を確認し、失敗時は直前の任意選択と依存枠を戻して別候補を試す。
9. 成功したPlanを確定し、独立検証と同じ再計算処理を通して返す。

重み0でもminCountはハード制約として確保する。
未指定maxCountはProfileの最大部屋数を使い、到達したThemeを追加抽選から除く。
未設定部屋はallowUnthemedRoomsがtrueでunthemedRoomWeightが正のときだけ追加抽選できる。
候補不足時に部屋数を減らす、maxCountを増やす、未設定部屋へ置き換える、除外を無視する処理はない。

### required隣接の閉包

sourceが出現した場合だけtargetを要求する。連鎖を繰り返し、増加しなくなったところで止める。
相互依存は不正とせず、一つずつのAとBが同じ辺を共有できる場合も残す。
同じThemeへのrequiredは別の2部屋を必要とし、自己接続では満たさない。

複数sourceは同じtargetを共有できる。sourceごとにtargetを単純加算しない。
targetが他のrequired先へ使う端点を除いた最大次数から、必要なtarget数の下限を求める。
足りない枠を決定的に追加し、由来にrequired規則IDを付ける。最大出現数・部屋数・適格性は維持する。
この追加必須枠に限って重み0のThemeを使える。
循環でも部屋数・maxCount・処理予算で有界になる。

forbiddenは共存禁止ではなく直接接続禁止。別のThemeを経由できる構成は許可する。
preferred / discouragedは部屋を強制追加せず、元の重みと対象Room Keyを次工程へ引き継ぐ。
すべての隣接規則で`allowSelfConnection: false`を明示し、同じKeyを辺の両端へ使わない。

### バックトラックと再試行

各探索ノードは未試行候補を保持する。選んだ候補を削除し、同じノードで失敗候補を引き直さない。
選択数・残り枠・追加必須枠・セル数・端点数・Entity数をチェックポイントまで戻す。
消費済み処理予算とbacktrackStepsは戻さない。

制約の成立は出現数で決まるため、失敗した出現数ベクトルを最大10,000件までメモ化する。
由来の違いは成功Planへ残すが、失敗状態の実現可能性判定には影響しない。
キャッシュ満杯では新しい記録を止め、別の状態を同一だと扱ったり条件を緩和したりしない。

探索失敗時はmaxCompositionAttemptsまでAttempt Indexを増やし、同じSeed・Snapshot・ハード条件で再試行する。
各試行で部屋数を再抽選できるが、固定部屋数は維持する。Attempt Indexの安全整数上限を超える再試行は行わない。
一度の抽選の重みと、制約・最大数・依存・バックトラック後の最終出現頻度は一致するとは限らない。

## 必要条件の評価と保証範囲

- セル数：各部屋の適格Pieceの最小床セル数を加算し、明示上限とマップ面積以下であること。
- 通常接続：連結骨格に最低N−1辺、2(N−1)端点が必要であること。
- 追加接続：Profileの最低追加数と、required隣接から確実に必要な辺数を含むこと。
- 単純グラフ：必要辺数が潜在辺数・次数の端点上限を超えないこと。
- 潜在接続：forbiddenを除いた部屋間の潜在グラフに分断・孤立がないこと。
- 隣接：各sourceに別のtargetがあり、異なる必須隣接先ごとの最低次数と、target共有の能力が不足しないこと。
- Entity：必須Entryから求めるグループ件数がmaxTotalEntities以下であること。

必要次数を満たさない個別Piece・回転は除き、その候補集合から最小床セル数を再計算する。
また、他の部屋の最大端点数では補えない次数や、特定targetへの必須接続負荷も評価する。
「小さいが1端点のPiece」と「大きいが4端点のPiece」の別々の集計値だけで同時成立とはしない。

Planの`additionalConnectionUpperBoundNecessary`は必要条件上の上限で、実現できる追加接続数の連続区間ではない。
最低追加数以上を実現できる可能性を評価し、Profileの最大追加数まで必ず作れるとは要求しない。

この検証は実際の次数制約付きグラフ、接続口の割り当て、通路、間隔、物理配置の成功を保証しない。
`graphRealization`と`physicalPlacement`は`not-evaluated`を保持する。

## 乱数と再現性

Phase 3-01のファクトリー、一様抽選、重み付き抽選を再利用する。
ストリームのパスは次のとおり。

```text
room-composition / room-composition-v1 / attempt-I / room-count
room-composition / room-composition-v1 / attempt-I / selection / node-J
```

IはOptionsのattemptIndexに内部再試行数を加えた非負の安全整数。
Jは各試行内で0から増える探索ノード番号。呼び出し前の他工程の乱数消費や以前の試行のノード数を使わない。
各ノードに専用のストリームを使い、未試行候補の重み付き順序を遅延して一度ずつ決める。
バックトラックで同じノードの乱数を初期化し直さない。

必須枠、依存枠、Piece、回転は抽選しない。固定部屋数・候補1つの選択も乱数語を消費しない。
Graph・Placement・Faction・Encounterのストリームは消費しない。
Planの再現にはFingerprintだけでなくSeed、Random Version、Composition Version、Generator Version、成功Attempt Indexを確認する。
処理時間はPlan／決定性比較に入れず、ベンチマーク側で計測する。
候補・閉包・枝刈り・探索・パス・Key割り当ての再現性に関わる変更はComposition Versionの変更対象とする。

## 予算・キャンセル・診断

ProfileのmaxCompositionAttempts、maxBacktrackSteps、maxTotalWorkUnits、maxTotalEntitiesを使う。
共有Budgetの上限が小さい場合はそれも守る。大きい共有Budgetを渡してもProfileの上限は超えない。
Budgetはatomicな`consume`だけを持ち、巻き戻し・再試行で返金しない。

処理単位の契約はComposition Versionに含む。

| 処理 | 消費 |
| --- | --- |
| Context診断の確認 | 診断要素ごと1 |
| 候補・個数別適格性評価 | 候補ごと1 |
| 未キャッシュのPiece・回転変換 | 1 + セル数×2 + Connector数×2 |
| キャッシュ済み回転参照 | 1 |
| 必須Content Snapshot検証 | Entryごと1、初回は追加で1 + JSON文字数／1024の切り上げ |
| 依存の展開 | 規則ごと1、source集合・必要な相手条件の要素数も加算 |
| 追加／巻き戻す枠 | 枠ごと1 |
| 探索ノード | 1。メモ化キー作成は出現数ベクトルの要素数+1 |
| 重み付き選択 | 現在の候補数×3を予約。乱数語ごとにさらに1 |
| 潜在辺・到達確認 | 各部屋ペア／走査した隣接先ごと1 |
| 必要次数・集計 | 部屋・Piece・回転・規則など走査対象の要素数 |
| Plan JSON確認 | 1 + JSON文字数／1024の切り上げ |

この単位はCPU命令数やミリ秒と同一ではない。予約できない作業で上限を超えて消費しない。
JSON処理自体には既存canonicalの深さ・要素・32 MiB制限があり、Plan出力は20 MiBまで。
出力の容量・要素数を超えた生成もbudget-exceededとし、不完全なPlanを返さない。

signal.abortedを処理境界で確認する。Web Workerは追加していない。
単一スレッドの同期ループ中にUIイベントを必ず受け取れるという保証はしない。
経過時間で生成結果や打ち切りを決める処理はない。

診断は既存GenerationDiagnosticへ`stage: room-composition`を追加する。
コードとcontextで識別し、メッセージ文字列で分岐しない。
最大100件、元Contextからの警告は先頭20件を代表として保持する。残りはsuppressedDiagnosticsへ計上し、終端の失敗診断を優先して残す。

| status | 意味 |
| --- | --- |
| success | 構成Planが必要条件を満たす |
| invalid-input | Context・Options・形式が不正 |
| proven-impossible | 全部屋数候補が確実な必要条件違反で除外された |
| search-exhausted | 有界探索の試行数内で発見できなかった。不可能性の証明ではない |
| budget-exceeded | Work、backtrack、または出力容量上限に達した |
| cancelled | 外部の中断指定を検知した |

失敗結果はplanを持たない。Metricsはattempts、searchNodes、candidateEvaluations、pieceVariantEvaluations、dependencyExpansions、potentialEdgeEvaluations、backtrackSteps、prunedBranches、memoHits、workUnits、randomWords等を返す。

## 独立したPlan検証

`validateRoomCompositionPlan(context, unknownPlan)`は乱数を使わず、元Contextから適格候補、最小枠、依存枠、出現数、Piece、回転、Connector、必須Content、隣接条件、集計を再計算する。
部屋数・Key・由来、Seed・Fingerprint・各バージョンも照合する。
Generator内部では不変候補だけを再利用し、探索の可変Stateや集計値を検証の根拠にはしない。
外部から単独で検証する場合は候補の構築から行い、独立したProfile上限内の予算で実施する。

検証は中間Planの構造・整合性の確認であり、暗号署名や「実際にその乱数列で選ばれたこと」の証明ではない。
予算不足は検証不能としてfalseと診断を返す。元PlanとContextは変更しない。

## Phase 3-02との整合修正

前段の事前検証には次の修正が必要だった。

1. 重み0・minCount 0でもrequired隣接のtarget候補は保持する。
2. requiredによる追加枠は重み0を使えるため、「targetの必須minCountが足りない」だけで不可能としない。
3. requiredとforbiddenの衝突は、sourceが元から必須ならエラー、任意なら警告とし、実際の出現時に構成探索で拒否する。
4. 前段の最大出現数の見積もりは依存先の枠を含む楽観的な上限にし、今回の閉包・探索で実際の必要数を確認する。

前段から条件を緩和したのではなく、「任意抽選の重み」と「出現したsourceが要求する必須追加」を区別した。
旧条件のままでは、今回仕様にある重み0の依存先や、衝突する任意sourceを選ばない構成を探索前に排除してしまう。
個別の回帰テストと小規模総当たり検証を追加した。

Recipe・Profile・Snapshotの形式、DB v7、Dungeon JSON 1.7.0は変更しない。
既存Recipeは同じSnapshotから再構築でき、Composition VersionはPlan側で独立して保持する。
既存の手動Room Theme適用における例外承認、Entity Factory、Connection、Undo / Redo、出版・印刷・ZIPは変更しない。

## 品質検証

作業前は996テスト、型検査を含むbuildとlintが成功。
作業後は68テストを追加して全1064テスト成功。既存テストのうち任意sourceの衝突ケースだけ、今回の条件付き判定に合わせて期待値を警告へ変更した。

- 基本機能：必須／任意／未設定、min/max、重み、Piece、回転、マップ寸法、Entity数・Snapshot容量。
- 隣接：連鎖、循環、自己隣接、共有target、端点不足、残り枠不足、forbiddenの共存と分断、ソフト条件。
- 探索：依存枠込みの復元、失敗状態のメモ化、再試行・backtrack・共有予算の上限、中断、診断上限。
- 再現性：Recipe Export／Import、取得配列順、ソース更新、時刻・UUID、他工程のストリームからの独立。
- 検証：改変した参照、Key、回転、Connector、数量、集計、Fingerprint、Seed、バージョンを拒否。

独立した小規模参照実装では2〜3種類・1〜5部屋の全出現数と実際の辺集合を列挙した。
360ケース中237ケースにグラフの成立例があり、Generatorの99件のproven-impossibleには成立例がなかった。
残りには前段で不成立となるケースや、探索方式による未発見を含む。参照グラフ生成器はテスト内だけに置いた。

256個の固定Seedでは全件成功し、各Planを独立検証した。異なる構成は180種類、平均5.41015625探索ノード、平均backtrack 0。
別の失敗分岐用テストではbacktrack・依存枠復元・メモ化ヒットを明示的に確認した。
無制約の60:30:10設定は512Seed・5,120選択で3,084 / 1,519 / 517（約60.23% / 29.67% / 10.10%）。各期待比率から4ポイント以内を合格条件にし、固定SeedでCIを安定させた。

非UIスモークテストはRequest→Recipe→Context→Plan→検証→Recipe復元→同一Planまで確認する。
React・Zustand・IndexedDB・ブラウザを起動せず実行し、既存UIへ生成ボタンやマップ適用は追加していない。

## 性能ベースラインと次期工程

測定スクリプトは`npx tsx --tsconfig tsconfig.app.json scripts/room-composition-benchmark.ts`。
詳細は[composition-performance-baseline.json](composition-performance-baseline.json)。Node 26、macOS arm64、5試行の観測値を記録した。
候補解決、既存Piece構造評価、必須依存の展開、生成、独立検証、ノード数、巻き戻し、Work、Planサイズ、成功率を含む。
Profile上限とJSONサイズ上限をすべて同時に満たす最大負荷の性能保証ではない。
小5〜10部屋／10候補、中20〜40部屋／30候補、大80〜100部屋／100候補、200部屋、厳しい制約、巻き戻し、探索枯渇、生成不能を測定する。
200部屋は明示的にWorkを1,000,000へ増やしたケースを完了でき、既定100,000ではbudget-exceededとしてPlanを返さないことも記録した。
測定時間は環境に依存し、CIの成否や生成結果の同一性には使わない。

| データセット | 生成中央値 ms | 独立検証中央値 ms | 成功 | 最大ノード / 巻き戻し | 最大Plan bytes |
| --- | ---: | ---: | --- | ---: | ---: |
| 小規模 | 1.529 | 0.634 | 5/5 | 11 / 0 | 30,573 |
| 中規模 | 3.443 | 2.358 | 5/5 | 35 / 0 | 101,072 |
| 大規模 | 10.72 | 7.24 | 5/5 | 95 / 0 | 277,419 |
| 200部屋・予算100万 | 27.689 | 17.986 | 5/5 | 201 / 0 | 587,668 |
| 200部屋・既定予算 | 3.532 | — | 0/5 | 162 / 0 | 0 |
| 制約付き | 2.469 | 2.077 | 5/5 | 6 / 0 | 85,466 |
| 巻き戻しあり | 0.434 | 0.323 | 5/5 | 7 / 3 | 13,040 |
| 探索枯渇 | 0.045 | — | 0/5 | 6 / 3 | 0 |
| 生成不能 | 0.041 | — | 0/5 | 0 / 0 | 0 |

ベンチマークの別の100Seed群は成功率100%、平均探索ノード5.6、平均巻き戻し0、平均Work 2,350.66だった。

次期Dungeon Graph Generatorはrooms[].key、Theme、個別Piece・回転・Connector候補、roomDegrees、隣接規則、必要辺数を利用する。
最低次数を満たす候補が残っていても、全体のグラフ・Piece・回転の同時成立は未確定である。
実グラフの構築、端点の同時利用、配置、Routing、Faction、Encounter、Entityの追加は後続の責務とする。

残る制約：

- 有界の重み付き探索であり、すべての成立構成を発見する完全ソルバーではない。
- required追加は必要な枠の下限から展開する。より複雑なグラフ成立のための追加やPiece全体最適化は探索枯渇となり得る。
- グラフ段階で成立しないPlanが必要条件を満たすことはあり得る。後続段階の失敗から構成を再試行する統合方針が必要。
- 正式なPlanの永続化・Importやプレイヤー向け出力、Worker上の中断UIは今回含めない。
- 独立検証とGeneratorの可否評価は共通の必要条件を使う。計算式自体の健全性は別実装の小規模グラフ列挙で検証した。
- 予算単位は後続工程でも共有できるが、各工程の消費規則・統合キャンセルは段階ごとに定義する。
