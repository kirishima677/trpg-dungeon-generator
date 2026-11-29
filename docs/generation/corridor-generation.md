# Phase 3-06：Corridor Generator

2026-11-30。検証済みComposition／Graph／Placementから、全論理辺の最終Connector割り当てと実際の通路セルを生成する非UI工程を追加した。
出力は`CorridorPlan`。部屋のPiece・回転・原点、Graphの辺・種別は変更しない。

## 公開API・スモーク・デバッグ

入口は`src/model/generation/corridors/index.ts`。

```ts
import {
  generateCorridors,
  validateCorridorPlan,
  renderCorridorDebugSvg,
} from './model/generation/corridors';
import { createGenerationWorkBudget } from './model/generation/workBudget';

// ContextはprepareGeneration / buildGenerationContextのready結果。
const result = await generateCorridors(context, composition, graph, placement, {
  attemptIndex: 0,
  budget: createGenerationWorkBudget(100_000), // 他工程と共有可。省略可
  signal: abortController.signal,             // 省略可
});
if (result.status === 'success') {
  const check = await validateCorridorPlan(
    context, composition, graph, placement, result.plan,
  );
  if (check.valid) {
    const svg = renderCorridorDebugSvg(context, placement, result.plan, {
      view: 'occupied',
    });
    // Faction／統合Generatorへ渡す。ここではDocumentへ適用・保存しない。
  }
}
```

構築済みContextの識別と、既存Composition／Graph／Placement Validatorを再利用する。
元Pieceから占有・Connectorを再構築し、Snapshotと全上流Planを変更しない。
React、Zustand、IndexedDB、Repository、DOM、Canvas、現在時刻、UUIDに依存しない。
上流工程を暗黙に再実行せず、失敗した場合は診断で再試行先を推奨する。

```sh
npx tsx --tsconfig tsconfig.app.json scripts/corridor-generation-smoke.ts
npx tsx --tsconfig tsconfig.app.json scripts/corridor-generation-smoke.ts --json
npx tsx --tsconfig tsconfig.app.json scripts/corridor-generation-smoke.ts --svg
npx tsx --tsconfig tsconfig.app.json scripts/corridor-generation-smoke.ts --svg --full-map
```

Request→固定Fixture→Recipe→Context→Composition→Graph→Placement→Corridors→独立検証→Recipe Export / Import→全Planの同一再生成を確認する。
途中で元ライブラリを空にしてもRecipeだけで再生できる。ユーザーDBへFixtureを登録しない。
JSONは`type: corridor-plan-debug-gm-only`で全中間Planを含む。正式な保存・Import形式ではない。

SVGは既存Placement SVGへ生成済み通路を重ね、既存corridorWallsでマスクに対応する壁を描く。
通常通路、door、秘密通路、選択済み／未使用Connector、合流、直接接続、Edge Keyと実セル長を表示する。
論理線、物理追加隣接、Grid、部屋ラベル、通常／秘密レイヤー等を切り替えられる。
拡大表示には通路の迂回部分も含める。文字列はXMLエスケープし、出力を2 MiB以下、辺一覧を先頭100件までに制限する。
SVGはレンダリングして目視確認した。

![通常通路・door・秘密通路を含む生成済みNetwork](../images/corridor-generation-debug.svg)

この図は5室・6辺、通常4辺／秘密2辺。全経路59セル、和集合50セル、共有9セル。
GM専用で、レイヤーを非表示にしてもPlayer向けの情報抽出にはならない。
既存Player出版・ZIPへPlan、デバッグSVG、物理隣接、秘密経路を追加しない。

## 追加モジュール

`src/model/generation/corridors/`に責務を分けて配置した。

| モジュール | 責務 |
| --- | --- |
| types / runtime | Plan・Version・Options・Metrics・予算・中断・診断 |
| model / geometry | 上流検証・完全識別・元Geometry・経路セル化 |
| occupancy / state | セル／方向所有者、端点割り当て、登録・解除、残り要求 |
| paths / generator | 既存A*連携、同一ペア代替経路、有界探索・再開始 |
| network / plan | 経路列からの独立再構築、物理グラフ、統計、確定 |
| validation / debugExport | 独立Validator、既存Placement SVGへのGM用描画 |

## Planとバージョン

| フィールド | 内容 |
| --- | --- |
| schemaVersion | 中間Plan構造`1.0.0` |
| routingVersion | 探索・乱数・Work契約`corridor-generation-v1` |
| inputFingerprint | 元RecipeのSnapshot Fingerprint |
| compositionIdentity / graphIdentity | 前段と同じ完全Plan識別 |
| placementIdentity | 正規化Placement全体のSHA-256 |
| execution | Seed、Random／Generator／3前段Version、4工程のAttempt Index |
| mapBounds | Placementと同じ半開区間のマップ領域 |
| connections | 全Edge Keyに1件の最終割り当て・元種別・directまたは順序付き経路セル |
| network | 既存形式のセル・接続マスク・sourceConnectionIds、normal／secretレイヤー、Connector開口 |
| physicalAdjacency | 他の部屋を経由しない到達関係。normal／secret-dependent、論理辺の有無、禁止規則ID |
| statistics | 実長・和集合・共有・曲がり角・分岐・物理到達性・追加隣接 |
| constraintEvaluation | 全辺、最終割り当て、衝突、長さ、合流、分離、マスク、物理連結の検証結果 |

connectionsはEdge Key順、Networkセルはy→x、所有者はID順、開口と物理隣接も安定順にする。
経路セル列はsourceからtargetへの順序を保持し、集合として並べ替えない。
Pieceや上流Planを部屋・辺ごとに複製せず、参照とGeometry派生値を利用する。
確定結果は再帰的にfreezeし、探索状態から切り離す。

Profile／Recipe／Snapshot、Composition／Graph／PlacementのVersion、DB v7、Dungeon JSON 1.7.0は変更しない。
正式なConnection Instance、永続化用ID、DungeonDocument、Faction、Encounter、Entity、UI、保存、Undo / Redo適用は今回の対象外。

## 既存実装の監査と再利用

| 対象 | 採用した既存規則 |
| --- | --- |
| Geometry | 所属セル・境界アンカー・外側セル・回転方向を前段から維持 |
| A* | aStarRouteと既存のBinary Heap、単位コスト、マンハッタンhを再利用 |
| 直接接続 | isDirectConnectionの同じ境界アンカー・対向方向。通路セル0 |
| セル化 | generateCorridorCellsで境界stub・経路・接続方向を検証／再構築 |
| Network | buildCorridorNetworkで経路寄与を集約。近接だけでは接続しない |
| マスク／壁 | NORTH=1、EAST=2、SOUTH=4、WEST=8とcorridorWallsを再利用 |
| システム上限 | 既存A*展開10,000、経路4,096、通路総セル16,384を参照 |

A*へmaxPathCells、近傍順列、onWork、計測用onQueueSpanを追加した。
指定しなければ既存の近傍順・Heap比較・経路結果を維持する。手動Routingの回帰テストも成功した。
onQueueSpanはベンチマーク側だけが時計を読むための任意コールバックで、Generatorは使用しない。

現在の手動Connection作成は向き・kindの組み合わせをハード条件にしていないため、独自の制約を加えない。
対向は直接接続だけの必須条件。通常の経路は外側セルで曲がることができる。
対応種別はcorridor／door／secret。stairsと可変幅の新規導入は行わない。

既存Networkはcorridor同士だけを共有グループにし、door／secretは辺単位に分離する。
生成側もcorridor同士だけをProfileに従って合流させ、doorを通路へ変換したり互換性を追加したりしない。
door／secretも物理経路セルを計画するが、既存手動Sceneの線描画は維持する。新しいセル表示はGM用デバッグだけ。
正式なエディタ適用・描画統合は後続工程で扱う。

## Connector割り当てと経路順序

Placementの全候補を保持し、参考割り当てを固定しない。
端点は`JSON.stringify([roomKey, connectorId])`で識別し、同じPieceの同じIDでも別室の端点を混同しない。
一つのConnectorは最大一辺が使う。登録と解除では経路・端点・所有者をまとめて更新する。

各ノードで、未使用端点と現在の通路占有を考慮した生存ペアを再評価する。
直接接続以外は、両外側セルが当該種別で利用可能であることも確認する。
残り要求を各部屋のConnectorへ割り当てられるか、前段の増加路マッチングを再利用して確認する。
これは現在の分岐の必要条件であり、全Routing成立の保証や入力全体の不能証明にはしない。

辺は生存ペア数が少ない順、同数なら秘密辺優先、最後にUTF-16のEdge Key順。
各ノードでは上位3辺の探索順を戻せる。通常辺を不可逆に全確定してから秘密辺を処理する方式にはしない。

ペア順は次のとおり。

- preferShortRoutes=true：直接接続→距離下限→参考割り当て→ペアID順。
- false：参考割り当て→直接接続→距離下限→ペアID順。

falseでも長い経路を無制限に生成しない。両者ともハード条件を優先し、経路コストによる候補の復活は行わない。

## A*・距離・代替経路

開始・終了はConnector外側セル。部屋内部・領域外・互換性のない既存通路・一時回避セルは障害物。
部屋間隔のClearance領域は通路障害物や硬い予約領域にしない。
探索領域はPlacementのマップ内に限定し、マップ外の迂回を許可しない。

移動は4近傍、gは移動回数、hはマンハッタン距離。割引・負コスト・曲がり角コストは使わない。
方向依存コストを導入していないため、同一座標の最短gが長い到達状態を支配し、座標だけのbest／closedを使用できる。
Heapはf→h→挿入連番で比較する。近傍順だけを専用RNGで決定的に並べる。

長さは移動回数ではなく、開始／終了を含む経路セル数。
直接接続0、同じ外側セル1、一般経路は移動回数＋1。
`g+h+1 > maxPathCells`の状態を展開しない。コストと長さが一致する方式なので、割引経路のコスト最小解だけを見て長さ違反とする問題を持ち込まない。
単一A*は、その時点の障害物・一時回避条件内で最短の長さを探索する。複数辺全体の最短性は保証しない。

同一ペアにも実質的に異なる経路を試す。

1. まず現在の占有状態でA*を実行する。
2. 経路の中央、1/3、2/3、先頭寄り、末尾寄りの内側セルから一時回避候補を作る。
3. 最大2セルの回避集合で再探索する。順序付きセル列で重複を除く。
4. 一ペア・ノードあたり最大8経路、24検索、回避キュー64件まで。
5. 次の辺が成立しなければ先の経路と端点を解除し、別経路・別ペア・別辺順を試す。

A*は遅延実行し、最初の有効経路で先へ進む。全代替候補を先に探索しない。
各深さで未生成辺が減り、同じノードで同一経路を重複試行しない。探索メモ化・呼び出し間の経路キャッシュは追加していない。
局所的な任意の競合辺解除ではなく、戻り先の明確なDFSバックトラックをRip-up and Rerouteの基本実装とした。
有限候補・上位3辺・有界再試行による不完全探索なので、未発見を配置不能と断定しない。

## 通路占有・合流・秘密分離

部屋には前段のPlacementOccupancyGrid、通路には独立したCorridorOccupancyGridを使う。
通路グリッドは疎な座標Mapで、各セルに種別と`edgeKey → 当該経路の方向マスク`を保持する。
経路ごとのセル差分で解除し、残った所有者のマスクをORし直す。セル／方向の参照数は所有者Mapから正確に再構築できる。
単純な占有フラグや、解除した辺のビットを無条件に消す方式にはしない。

- 合流禁止：異なる全経路のセル共有を禁止する。
- 合流許可：corridor同士だけが共有できる。T字・十字を許可する。
- doorは他のdoor・corridorへ共有しない。
- secretは通常通路にも別のsecretにも共有しない。
- 隣接セルでも、実経路の遷移や開口がなければマスクを追加しない。

同一セルでの交差は、許可されたcorridor同士の物理的合流を意味する。立体交差や、同一セル内で互いに通れない交差は導入しない。
秘密経路を取り除いても通常の所有者・方向マスクが変わらないことを検証した。

登録はセル、重複、型互換、総数、予算を確認した後に行う。
共有セル・共有方向から一経路だけを解除しても、残る経路の床と方向は維持する。
探索グリッド全体のコピーは作らず、revisionと経路別の差分を更新する。

## 長さ・総セル数・安全な根の証明

個別経路はProfileのmaxCorridorLengthCellsと既存4,096セル上限を守る。
maxTotalCorridorCellsは、全種別の物理床セル和集合に適用し、共有を一回だけ数える。省略時もシステム上限16,384を守る。
直接接続の増分は0。解除時は最後の所有者がいなくなったセルだけを総数から減らす。

根では、全候補の最小距離下限に基づく次の安全な下限だけを使用する。

- 合流禁止：各辺の最小下限の和。
- 合流許可：各辺の最小下限の最大値。共有されるため和を使わない。

この下限が総セル上限を超える場合は、対象をscope=placementとするproven-impossibleを返す。
一件のA*失敗、ノード上限、現在の通路による分断、有限代替候補の枯渇を入力全体の証明にはしない。

## Network再構築と物理到達性

順序付き経路セル列を正規情報源とする。
既存generateCorridorCellsで各辺のマスクを再構築し、既存buildCorridorNetworkで所有者・共有マスクを集約する。
始端／終端セルには、Connectorの部屋側へ向かうビットを追加する。部屋内セルを通路へ登録しない。
探索中の占有マスクと、全残存経路からの独立Network再構築が一致することを確認する。

各マスクビットについて、同じ共有グループの隣セルに逆向きビットがあるか、指定された使用済みConnector開口へ到達するかを確認する。
壁面への侵入、未使用Connectorへの開口、異種レイヤー接続、非対称マスク、孤立通路を拒否する。

通常到達性は、秘密経路・秘密開口を除いた次の実グラフからBFSする。

- 部屋ノード
- 通常通路セルと、対称マスクによる接続
- 部屋と使用済みConnector開口の接続
- 通常の直接部屋接続

Graphの連結フラグだけを根拠に成功とはしない。全論理辺の経路連続性も個別に確認する。

### 物理隣接と禁止Theme警告

他の部屋を通過せず、同じ通路成分の開口から直接到達できる部屋の組をphysicalAdjacencyへ出す。
これは一般的な間接到達性や論理辺追加とは異なる。直接接続も独立に記録する。
部屋上限200により組数を有界にし、組の列挙もWorkへ計上する。

許可された合流による追加normal隣接は統計とROUTING_ADDITIONAL_PHYSICAL_ADJACENCYへ記録する。
その組が前段のforbidden Theme規則に該当すればROUTING_FORBIDDEN_THEME_PHYSICAL_ADJACENCYを警告する。
forbiddenの意味を論理辺禁止から厳格な物理合流禁止へ変更しない。秘密分離違反は警告ではなく不成立とする。

## 独立Validator・統計

validateCorridorPlanは乱数を使わず、全上流Plan検証と元Piece Geometryからやり直す。
全Edge Keyが一件ずつあり、余分な辺がなく、元の端点・種別・適格ペアを保ち、各Connectorを一回だけ使うことを確認する。
各経路の整数座標、領域、部屋回避、端点、4近傍連続、同一セル再訪なし、直接接続を検証する。
新しい占有状態から共有・秘密分離・長さ・和集合を再計算し、Network・開口・物理到達性・隣接・全統計・識別を照合する。
経路の未定義フィールドも保持せず、正規の再構築結果との完全一致を要求する。

配列順だけの違いは集合部分を正規化して受け付けるが、経路セル列の逆転・並べ替えは端点整合性を検証する。
独立ValidatorもProfile予算を守り、未検証をvalidとしない。
Generatorの最終検証は入力の不変モデルだけを再利用し、探索の可変グリッドや集計を根拠にしない。

統計の定義：

- totalPathCellCount：各辺のセル数の和。直接接続は0。
- uniqueCorridorCellCount：全経路の和集合。normalにはdoorも含む。
- sharedCorridorCellCount：所有者が2辺以上のセル。
- 曲がり角：各辺のマスクにある二方向の折れ。Connector外側セルでの折れも含む。
- junctionCount：集約マスクの接続方向が3つ以上のセル。
- averagePathLength：直接接続の0も含む全辺の平均。辺0なら0。
- reuseRatio：`1 − 和集合セル数 / 全経路セル数`。分母0なら0。
- additionalPhysicalAdjacencyCount：normalの物理隣接で、normal論理辺がない組の数。

## 予算・中断・診断

maxRoutingAttemptsの実行側の意味は従来未定義だったため、今回、全呼び出し内の個別経路検索回数上限とした。
直接接続候補も一検索と数える。既定5,000・上限100,000とProfile構造は変更していない。
全体の再開始はVersion内で最大6回。attemptIndexから安全整数範囲で増やす。
maxBacktrackStepsとmaxTotalWorkUnitsは全再開始・全体探索・最終検証で共有する。
外部Budgetが小さい場合はそれも守り、大きいBudgetでもProfile上限を超えない。

| 処理 | Workの主な単位 |
| --- | --- |
| 上流検証・Geometry・識別 | 前段の全消費を共通Budgetへ加算。JSON量も計上 |
| 生存ペア・残りマッチング | 走査した辺・ペア・端点・増加路ごと |
| A* | inspect、展開、4近傍検査、Heapのpush／pop／比較ごと1 |
| 経路候補・回避・セル化 | 順序付きセル数、回避候補数、変換要素数 |
| 登録・解除・所有者・マスク | 変更・再構築するセル／所有者数 |
| Network・開口・物理BFS・隣接組 | 走査要素と列挙組数 |
| 最終独立検証 | 再構築・集計・JSON量に応じて加算 |

WorkはCPU命令数やミリ秒ではない。拒否した消費はatomicで増やさず、巻き戻し・再開始で返金しない。
A*内やHeap比較でもrun.tickを通して中断を確認する。
Promiseで探索の再帰スタックを解放するが、Workerや同期ループ中の即時UI中断は追加しない。

上限は、A*展開10,000／検索、8経路・24検索／ペア、回避キュー64、全経路セル参照262,144、Network16,384セル、Plan20 MiB、診断100件。
canonicalの深さ64・200万要素・32 MiB制限も使う。最終検証が予算内に完了しない場合はsuccessを返さない。

| status | 意味 |
| --- | --- |
| success | 全辺の最終割り当て・経路・制約・物理連結と独立再検証が完了 |
| invalid-input | Context／Options／上流Plan／参照・Versionが不正 |
| proven-impossible | 根の安全な必要条件違反を証明。現在のPlacementが対象 |
| search-exhausted | 有限候補、個別検索上限、全体再開始内で未発見 |
| budget-exceeded | Work、巻き戻し、セル参照・出力容量上限へ到達 |
| cancelled | 外部中断を検知 |

A*一回の展開上限による未発見はlimitedPathSearchesへ計上し、他候補を試せる範囲で探索を続ける。全体不能の証明とはしない。
診断はコード＋contextで重複を抑え、終端失敗を優先して100件まで保持する。
Edge Key、Connector、セル、長さ・総数上限、試行結果、Work、再試行推奨を保持する。

Metricsはattempts、searchNodes、connectorPairEvaluations、pathSearches、aStarExpandedNodes、neighborEvaluations、priorityQueueOperations、alternativePathsGenerated、failedPathSearches、limitedPathSearches、rerouteCount、releasedRouteCount、connectorReassignments、connectorMatchingEvaluations、backtrackSteps、floodFillVisitedCells、networkRebuilds、prunedBranches、workUnits、upstreamValidationUnits、randomWords、suppressedDiagnostics。
再登録は全体再開始を含む。Connector変更回数は、その辺で直前に実登録したペアから変更した回数。
floodFillVisitedCellsは物理グラフ探索の通路セル訪問数で、部屋ノードはWorkには含めるがセル訪問数には加算しない。
時間はPlanや成功判定に含めない。

## 再現性

```text
corridor-generation / corridor-generation-v1 / placementIdentity
  / composition-attempt-I / graph-attempt-J / placement-attempt-K
  / routing-attempt-L / path-tie-break / node-N / edgeKey / pairKey
```

既存RandomStreamFactoryから、非directペアの近傍順列に専用乱数を使う。directは乱数語を消費しない。
近傍4方向の順列を準備するため、同じ外側セル1つの経路でも3語を消費する。
乱数パスは完全Placement識別と各Attemptを含み、Faction等の他工程の消費から独立する。
ID比較はUTF-16、同点はHeapの挿入連番。時刻、UUID、ロケール、経過時間、CPU速度を使わない。
経路順序・近傍順・Heap・候補上限・マスク規則・予算単位を変える場合はRouting Versionを更新する。

## 品質検証

作業前の最新masterは920545d（Phase 3-05マージ済み）。1115テスト、build、警告なしlintが成功。
今回25テストを追加し、既存期待値を変更せず全1140テスト・型検査を含むbuild・警告なしlintが成功。

- 単一経路、障害物迂回、単位最短長、長さ制限、外側セル一致、直接接続、マップ境界、部屋侵入拒否。
- 既存A*の既定出力、近傍順列、Work中断、Heap計測spanのバランス。
- 経路寄与キャッシュを改変しても経路セル列から正しいNetworkを再構築し、探索中の占有マスク改変は不一致として拒否。
- 全16マスクと既存壁形状、T字・十字、共有セル／方向所有者、合流可否、door／secret分離、原子的失敗。
- 固定100個の所有者履歴を、残存経路からの既存Network独立再構築と照合。
- 最短貪欲法で失敗する5×5固定マップを、同じペアの別経路へ戻って解決。独立した非共有経路の具体例でも成立を確認。
- 最終ペアの再選択、途中失敗の占有・端点復元、参考割り当てへの非固定。
- 秘密経路を除いたNetworkが元のnormalマスクと完全一致し、Player向け出版の既存回帰も維持。
- 全論理辺の充足、追加物理隣接・禁止Theme警告、集合順・改変した経路／マスク／所有者／識別等30ケース、時刻・UUID・他工程ストリームからの独立。
- Work共有、個別検索上限、全6回の再開始、安全整数上限、途中中断、部分Planを返さない分類。
- 4×4〜6×6・2〜4室・少数ペアの16ケースで、全ペア割り当てと長さ制限内の単純経路を独立列挙。11成功、3件の不能証明には参照解なし。残りは有限探索の未発見として区別。
- 前回と同じ固定100シードで全段階を連続実行し、通路成功全件を独立したセル・マスク検査とValidatorへ通す。
- 200室・512×512の成立する固定配置で199辺を生成し、独立検証。Recipe復元の新プロセス非UIスモーク、GM用SVGを確認。

## 性能・配置戦略・合流比較

```sh
npx tsx --tsconfig tsconfig.app.json scripts/corridor-generation-benchmark.ts
```

詳細は[corridor-performance-baseline.json](corridor-performance-baseline.json)。Node 26／macOS arm64で記録した観測値で、CIに厳しい時間閾値は置かない。
上流の構成・Graph・Placement時間、Routing単体、最初の全工程、独立検証を分ける。
成立例では、入力準備、部屋占有再構築、生存ペア＋マッチング、A*、Heap、Network、物理Flood Fill＋隣接、一本の経路解除も別のroot-stateマイクロ計測で測る。
これらは全Routingの段階別時間の総和ではなく、未成立ケースの未計測値はnullにする。
Heap時間は任意observerで実際のpush／pop区間を測る。計測器によるオーバーヘッドを含む。
メモリはGCを含むheap差分と、プロセス全寿命の最大RSS。ケース単独の厳密なピークではない。


| ケース | 室数 / マップ | Work上限 | Routing平均 / 最大 ms | 独立検証中央値 ms | 成功 | 予算到達 | 最大Plan bytes |
| --- | --- | ---: | ---: | ---: | --- | --- | ---: |
| small | 6 / 64² | 100,000 | 8.237 / 11.596 | 5.569 | 3/3 | 0/3 | 11,353 |
| medium | 36 / 128² | 1,000,000 | 89.761 / 108.288 | — | 0/3 | 3/3 | 0 |
| medium-default-budget | 20〜40 / 128² | 100,000 | Placement段階で停止 | — | Routing未到達 | — | 0 |
| large | 96 / 256² | 5,000,000 | 279.348 / 295.702 | — | 0/3 | 3/3 | 0 |
| upper-limit | 200 / 512² | 10,000,000 | 772.657 / 858.861 | — | 0/3 | 3/3 | 0 |
| high-density | 8 / 10² | 1,000,000 | 108.820 / 111.864 | — | 0/3 | 3/3 | 0 |
| nonrectangular | 6 / 64² | 500,000 | 10.959 / 11.149 | 9.679 | 3/3 | 0/3 | 12,898 |
| upper-fixed-feasible | 200 / 512² | 10,000,000 | 178.889 / 181.006 | 101.957 | 3/3 | 0/3 | 162,838 |

small／nonrectangularは各3件成功。自動生成した中規模・大規模・200室・高密度の配置は、この予算と探索戦略では全3件がRouting予算に到達した。
upper-fixed-feasibleは成立する200室・512²の固定配置で、199本の1セル経路を全3件生成・独立検証した。難しい自動配置と同じ成功率とは扱わない。

| 成立例のマイクロ計測 ms | 入力準備 | 部屋占有 | 生存候補＋Matching | A* | Heap内区間 | Network再構築 | 物理BFS＋隣接 | 一本解除 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| small | 4.276 | 0.051 | 0.060 | 0.065 | 0.013 | 0.097 | 0.118 | 0.042 |
| nonrectangular | 8.784 | 0.024 | 0.036 | 0.054 | 0.002 | 0.080 | 0.140 | 0.003 |

前回と同じ固定100シード：Composition 100/100、Graph 100/100、Placement 100/100、Routing到達 100/100、Routing成功 75/100（全工程成功75/100）。
Routing未完了はbudget-exceeded 24件、search-exhausted 1件。成功全件を独立検証した。
Routingに到達した全100件を分母とする平均は、A*展開7191.81ノード、Connector変更9.99回、巻き戻し44.17回。予算到達率24%。

| 配置戦略（各24 Seed） | Placement成功 | Routing成功 / 到達 | 全工程成功 | 平均和集合セル | 平均通路長 | 平均最大長 | 平均共有セル | 平均A*展開 / 到達 |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: |
| compact | 24/24 | 20/24 | 20/24 | 39.35 | 6.02 | 12.95 | 2.60 | 2695.88 |
| balanced | 24/24 | 8/24 | 8/24 | 54.75 | 8.77 | 21.12 | 5.38 | 10011.62 |
| spread-out | 24/24 | 20/24 | 20/24 | 125.40 | 17.96 | 31.45 | 0.35 | 2879.54 |

通路長・セル数の平均はRouting成功例が分母、A*展開はRoutingに到達した全例が分母。全戦略でPlacementは24件成功した。
固定集合ではBalancedのRouting成功率が最も低く、Spread-outは長さが増えた。Placementの密度だけではRouting成立を予測できないため、統合Generatorの戦略選択へこの観測を引き継ぐ。

| 同一構造・配置の合流比較（各10 Seed） | 成功 | 経路長合計 | 和集合セル | 共有セル | 追加物理隣接 |
| --- | --- | ---: | ---: | ---: | ---: |
| 禁止 | 10/10 | 8.00 | 8.00 | 0.00 | 0.00 |
| 許可 | 10/10 | 8.00 | 7.00 | 1.00 | 3.00 |

両設定で別の有効Recipeを構築し、固定Piece・回転・座標・Graph・ペアGeometryを同じにした。合流はセルを減らす一方、論理辺にない物理隣接を生むことを確認した。


## 後続Faction／統合Generatorへの引き継ぎ

Faction等はCorridorPlanのnetwork、physicalAdjacency、connections、normalPhysicallyConnectedを利用できる。
論理Graphと、部屋を通らない物理隣接を別々に保持する。通常移動の判定ではsecret-dependentをnormalと混同しない。
通路だけの成分、部屋の開口、実方向マスクから領域や到達性を再評価できる。

Room KeyとEdge Keyは上流と同じ生成識別子で、永続化用UUIDではない。
元のPlacementからPiece・回転・部屋占有を再構築でき、最終割り当てはconnectionsに保持する。
通路の正規情報源は順序付きセル列。rebuildCorridorNetworkは検証済みmodelと経路列からセルマスクを作り直し、探索中の寄与一覧やUndo Logを必要としない。
方向参照数・所有者・開口・物理隣接は再構築可能な派生情報であり、新しいDocument保存形式として追加しない。

保証済み：全論理辺の最終端点割り当て、部屋回避・連続性、長さ・総数、型互換のある合流、秘密分離、正しいマスクと使用済み開口、通常ネットワークの物理連結。
未対応：最終Document適用、永続化用ID、Faction／Encounter／Entity、自動保存、正式な生成UI、階段・複数フロア・立体交差・可変幅・Worker。

既知の制約・技術的課題：

- 有界のペア・経路・辺順探索で、全実現解を列挙する完全ソルバーではない。
- 高密度、doorやsecretの非共有経路、終盤の衝突では多数の再探索が発生する。配置成功だけではRouting成功を保証しない。
- 大きいProfile予算でも常に発見できるとは限らない。統合Generatorは同じPlacement内の再試行と、Placement／Graphの再生成を区別して予算を配分する必要がある。
- 安全な局所到達性の枝刈りは端点・残りマッチングが中心。競合辺の限定解除や、より多様な代替経路生成は今後の改善候補。
- 全体検索の一様性、全経路長の大域最適性、最小ターン数、最高再利用率は保証しない。
- 許可した通路合流が論理Graphを短絡する可能性を、追加物理隣接と禁止Theme警告で可視化する。厳格な物理隣接禁止は独立仕様が必要。
- 既存壁形状・マスク・Networkとの互換を確認したが、正式なエディタ／出版への適用は次工程で行う。GMデバッグをPlayer成果物へ流用しない。
