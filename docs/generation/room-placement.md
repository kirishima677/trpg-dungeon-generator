# Phase 3-05：Room Placement Generator

2026-11-29。検証済みComposition／Graphから、実際のPiece・回転・整数グリッド座標を決める非UIの物理配置工程を実装した。
生成するのは`RoomPlacementPlan`。Connection Instance、Corridor Network、Entity、永続化用Room ID、DungeonDocumentは生成しない。

## 公開APIと非UIスモーク

入口は`src/model/generation/placement/index.ts`。

```ts
import {
  generateRoomPlacement,
  validateRoomPlacementPlan,
  renderRoomPlacementSvg,
} from './model/generation/placement';
import { createGenerationWorkBudget } from './model/generation/workBudget';

// ContextはprepareGeneration / buildGenerationContextのready結果。
const result = await generateRoomPlacement(context, composition, graph, {
  attemptIndex: 0,
  budget: createGenerationWorkBudget(100_000), // 省略可。他工程とも共有可
  signal: abortController.signal,             // 省略可
});
if (result.status === 'success') {
  const check = await validateRoomPlacementPlan(
    context, composition, graph, result.plan,
  );
  if (check.valid) {
    const svg = renderRoomPlacementSvg(context, result.plan, {
      clearance: true,
      view: 'occupied',
    });
    // Corridor Generatorへ渡す。ここでは保存やマップ適用を行わない。
  }
}
```

Contextの実行時識別を確認し、既存Composition／Graph Validatorを再利用する。
上流Planを再生成せず、Repositoryや現Libraryを再取得しない。元Context、Snapshot、Composition、Graphは変更しない。
React、Zustand、IndexedDB、DOM、Canvas、UUID、現在時刻に依存しない。

```sh
npx tsx --tsconfig tsconfig.app.json scripts/room-placement-smoke.ts
npx tsx --tsconfig tsconfig.app.json scripts/room-placement-smoke.ts --json
npx tsx --tsconfig tsconfig.app.json scripts/room-placement-smoke.ts --svg --clearance
npx tsx --tsconfig tsconfig.app.json scripts/room-placement-smoke.ts --svg --full-map
```

固定FixtureのRequest→Recipe→Context→Composition→Graph→Placement→各検証→Recipe Export / Import→全Planの同一再生成を実行する。
元ライブラリを空にした後でもRecipeのみで再生できる。ユーザーDBへFixtureを登録しない。
スモーク内の純粋な互換性アダプターは、参考割り当てが既存`canConnect`を順次満たすことも確認する。

`--json`は`type: room-placement-plan-debug-gm-only`の全中間Plan。正式な保存・Import形式やPlayer向け出力ではない。
SVGはGM用で、青い床、黄色の間隔領域、青い外接枠、Connector・方向、灰色／紫色の論理線、部屋一覧を表示する。
APIの既定はマップ全域、スモークの既定は部屋外接範囲＋2セルの拡大表示。`--full-map`で全域を表示する。
部屋一覧にはTheme名、Piece ID、回転、座標を記載し、長い文字列は省略表示＋titleに保持する。文字列はXMLエスケープする。
`grid`、`clearance`、`bounds`、`connectors`、`logicalEdges`、`labels`を切り替えられる。
出力は2 MiB以下、間隔可視化は200万反復以下。SVGはレンダリングして目視確認済み。

![8室・非矩形を含む配置と間隔領域](../images/room-placement-debug.svg)

図の破線は論理的な接続要求であり、通路の経路ではない。通路の同時成立は未検証。

## Planと識別情報

| フィールド | 内容 |
| --- | --- |
| schemaVersion | 中間Planの構造`1.0.0` |
| placementVersion | 候補・探索・乱数・Workの契約`room-placement-v1` |
| inputFingerprint | 元RecipeのSnapshot Fingerprint |
| compositionIdentity | Graph工程と同じ正規化Composition全体のSHA-256 |
| graphIdentity | 正規化Graph全体のSHA-256 |
| execution | Seed、Random／Generator／Composition／GraphのVersion、3工程のAttempt Index |
| mapBounds | width / height。各辺1〜512、領域は半開区間 |
| rooms | Room Key、Theme ID、確定Piece ID／回転／原点、実セル、外接矩形、物理Connector |
| connections | 元Graphの全辺と同じKey・端点・種別、適格なConnectorペア候補 |
| referenceAssignment | 全辺でConnectorを重複使用しない参考割り当て。次工程を拘束しない |
| occupiedBounds | 部屋全体の占有外接矩形 |
| statistics | 実床セル数、外接面積、2種類の占有率、距離下限、Connector／ペア候補数 |
| constraintEvaluation | 検証済みの物理条件と、未評価のRouting条件 |

rooms／connections／参考割り当てはKey順、セルはy→x、ConnectorはID順、ペアはsource ID→target ID順に整列する。
Planを再帰的にfreezeし、可変の探索状態から切り離す。Piece定義は部屋ごとに複製せず、RecipeのSnapshotを参照する。
占有セルとConnectorは再構築可能な派生情報で、Validatorはこれらを信用せず元Pieceから検証する。
Graph全体を識別するため、同じFingerprintでも異なるGraph／Attemptを別入力として扱う。

Profile／Recipe／Snapshot、Composition Version、Graph Version、DB v7、Dungeon JSON 1.7.0は変更していない。
手動配置、既存Routing、Undo / Redo、出版、印刷、ZIPの動作・形式も維持する。

## 既存GeometryとConnector規則の監査

既存`getWorldCells`、`getWorldConnectors`、`pieceBounds`を使い、Piece ID＋回転ごとに一度だけ事前計算する。
キャッシュは一回の呼び出し内に閉じ、別Snapshotの形状を再使用しない。回転対称性の省略は行わず、全適格回転を維持する。

Xは右、Yは下、1単位は1セル。回転後の最小x／yを引き、部屋原点を回転後の外接矩形左上とする。
原点は整数、外接矩形は`{x,y,w,h}`で右端・下端を含まない。
L字・凹形状の外接矩形内の空白は占有しない。外接矩形が重なっていても実セルが重ならなければ、間隔条件の範囲内で配置できる。

| Connectorフィールド | 定義 |
| --- | --- |
| cell | 部屋内の所属セル。既存getWorldConnectorsのworldPosition |
| boundary | 所属セル中心＋方向ベクトル×0.5。既存connectorPointの境界アンカー |
| outside | 既存connectorOutsideCellで求める隣接外側セル |
| direction | 回転後のworldDirection |
| kind / width / id | 元の定義を保持。Graphで適格な幅1を使用 |
| connectionTypes | Graphが検証した論理接続種別 |
| availability | free／out-of-bounds／self-blocked／blocked-by-room。必要なら閉塞相手Key |

所属セル、境界アンカー、外側セルを別フィールドにし、ピクセル座標や丸めた座標を混在させない。
既知の0／90／180／270度の固定期待値と、既存PlacedRoom相当のデータから得るセル・bounds・Connectorを照合した。

現在使われる`model/connections.ts`の`canConnect`は、同じ部屋、不存在端点、端点の重複使用を拒否する。
向き・距離・kindの組み合わせを手動接続のハード条件にはしていない。
`editor/connectors/connectorLogic.ts`には対向・kind制限付きの隣接候補ヘルパーがあるが、手動Connection作成の制約として使われていない。
その制限を自動生成へ追加せず、方向の一致は座標候補の優先に使う。曲がる接続も許可する。
直接接続だけは既存`isDirectConnection`の対向・同じ境界アンカー条件を使う。

## 占有グリッドと間隔

既存Routing用`SparseOccupancyGrid`は読み取り・線分検査用で、所有者・配置解除・間隔参照数を持たない。
最大512×512という制限と、候補ごとのセル参照が多い用途から、配置には専用のDense Gridを選んだ。
Sparse／Chunkedの本番実装を同時に追加していない。

`PlacementOccupancyGrid`は2つのUint16Arrayを持つ。

- 所有者：0は空き、1〜200は現在の部屋。解除したIDは再利用する。
- 間隔参照数：各部屋のマンハッタン膨張領域からの参照数。最大部屋数200以下で管理する。

両配列は最大領域で計1 MiB。空き領域のラベル／キュー各Int32Arrayを含めると基礎配列は計3 MiB。
これに部屋別の実セル・間隔差分、候補、上流Planなどが加わる。
境界外は空きセルとは扱わず、`isOccupied`はtrue、`getOwner`はundefined、`canPlace`はfalse。
セルの重複、空配列、不正座標、同一Room Keyの二重配置、201室目を拒否する。

必要間隔cは、異なる部屋の最小セル間マンハッタン距離dに対する`d >= c + 1`。
c=0は重複だけ、c=1は上下左右の隣接も禁止する。斜め隣接をチェビシェフ距離で禁止しない。
間隔はマップ外周からの余白ではない。外周に接した部屋も、必要なConnectorを満たせば許可する。

各部屋のセルから多始点BFSで距離cまで膨張し、部屋内で重複除去した差分を保持する。
占有・間隔差分を全て計算し、予算・中断・整合性を確認してから配列を更新する。
複数部屋の間隔領域が重なっていても、解除時は当該部屋の参照だけを減らす。
探索でグリッド全体をコピーせず、部屋単位で解除する。

間隔領域は部屋配置用であり、通路の障害物や予約床にはしない。
床セル総数は実際の部屋セルだけを数え、空白・間隔・将来通路を含めない。
配置済みセル＋未配置の最小セル数を、明示上限とマップ面積に対して再評価する。

## 配置順序・Piece・回転・座標候補

通常接続で配置済みの隣室を持つ部屋を優先する。初期部屋は全室から選ぶ。
候補順はPiece候補数が少ない→配置済み通常隣室が多い→通常次数が大きい→最小床面積が大きい→Room Key順。
各ノードで上位3室の順序を戻せる。部屋名から入口や重要度を推測しない。
秘密接続だけを根拠に配置順を決めず、閉じた秘密辺も他の辺と同様に検証する。

PieceはGraphの候補から、既存weightedPickによる重複なしの遅延試行順を作る。
候補の重み0を復活させない。Pieceの複数回転をPiece重みに加算しない。
Pieceを選んだ後で、適格な回転を既存shuffleで独立に並べる。失敗時は座標→回転→Piece→室順→以前の配置へ戻る。

1 Piece・回転・状態につき最大96原点。重複を除き、領域外の候補は保持しない。

1. 全域の0／25／50／75／100%位置の25通りを先に予約する。中央固定にはしない。
2. 64セル以下の小マップは補助戦略として全ての有効原点を列挙する。大マップでは全域から12点を決定的にサンプルする。
3. 配置済み通常隣室のうちKey順の最大8室をアンカーにする。
4. 各アンカーから対向を優先する最大16 Connectorペアを、巨大な直積を保存せず選ぶ。隣室間をround-robinで走査する。
5. 所属セル基準で、アンカー方向へ`c+1 / c+3 / c+7 / c+15`セル移動し、候補ローカルConnectorセルを引いて原点を求める。
6. 外接矩形の左右上下へ`c / c+2 / c+6 / c+14`の補助余白を試す。96点に達した後の提案は保持しない。

座標のスコア・y・xで順に試す。候補1点やPiece1件は選択用乱数を消費しない。
座標生成のアンカー数は制限するが、実際の候補検証では全ての配置済み隣室・将来要求を評価する。
有限候補であるため、配置可能な全ての原点・室順を網羅する完全ソルバーではない。

## 決定的なソフトスコア

中心座標は2倍して整数で扱う。既配置の各接続先について中心間マンハッタン距離Dを計算する。
希望間隔はcompact=`c+1`、balanced=`c+4`、spread-out=`c+12`。
目標中心距離Tは希望間隔×2＋両部屋の幅和／高さ和の小さい方。
基本値は`8 × Σ|D−T| + 面積係数 × 全体外接面積 + 方向ペナルティ`。
面積係数はcompact=4、balanced=1、spread-out=0。対向方向の候補がない隣室には方向ペナルティ8を加える。

初期部屋とhub-and-spokeは、マップ中心からの距離に通常次数を掛けて加算する。
linearは接続先とのY中心差×2、loop-richは接続先距離の総和を加算し、branchingは外接幅・高さの小さい方を減算する。
preferShortRoutesがtrueなら接続先距離総和を加算する。同点はy→xで決める。
方向・Topology・配置密度はソフト条件であり、衝突や間隔違反を減点だけで通さない。
回転順は独立抽選で、異なる回転のスコアを横断最適化する実装ではない。

配置傾向は固定Seed集合で実測した。最初の有効配置を返し、大域最適化や全配置の一様サンプリングは保証しない。

## ConnectorとRoutingの必要条件

各候補配置で、全配置済み部屋の外側セルを再分類する。
未使用Connectorの閉塞は許可するが、全incident edgeを異なるConnectorへ割り当てられることを維持する。

両端配置済みの辺は、次のペアだけを保持する。

- Graphの接続種別を両端が許容する。
- 幅1で、有効な元Connector IDである。
- 通常は両方の外側セルがマップ内かつ空いている。
- 直接接続は既存の対向・同じ境界アンカーに加え、それぞれの外側セルが接続相手の所属領域である。
- 通路セル数の距離下限がmaxCorridorLengthCells以下である。

部屋ごとのマッチングはPhase 3-04の増加路処理を汎用化して再利用した。
既存Graph向け入口・マッチング順・Work消費は維持する。
各incident edgeを左側、当該辺のペア候補に現れるConnectorを右側にする。
未配置の隣室への辺は、種別に適合する空き外側セルのConnectorを候補にする。
これにより、新しい部屋が以前の部屋の必要な接続口を塞ぐ配置も拒否する。

### 距離下限の定義

既存generateCorridorCellsはstart／goalの外側セルを両方含める。開始と終了が同じ外側セルなら1セル、直接接続は0セル。
したがって下限は、直接接続=0、それ以外=`Manhattan(source.outside, target.outside) + 1`。
移動辺数や境界アンカー間距離に取り違えない。既存上限4,096も超えない。
障害物で迂回する実経路の長さは、この下限より長くなり得る。
各辺の下限の単純和を、共有を除く通路総セル数の下限とは扱わない。

### 空き領域と全体割り当て

完成時は、占有セルだけを障害物とする4近傍Flood Fillを行う。
必要な外側セルを含む領域を遅延ラベル付けし、同じラベル間または直接接続のペアだけを残す。
対象領域の再訪を避け、占有revisionが変わるとキャッシュを無効化する。候補ごとに全マップをFlood Fillしない。
通路が生成マップ内を移動する前提であり、マップ外を迂回する経路は後続の生成契約に含めない。

その後、少数候補の辺を優先する有界CSPで全辺のConnectorペア割り当てを探す。
個別辺の候補存在や部屋単位のマッチングだけでは全体成立と判断しない。
辺単位のMRV、安定Edge Key、ID順のペア、各端点の一回使用を使い、明示スタックで戻る。辺数に比例する再帰スタックを作らない。
予算内で解を発見した場合だけ、候補集合と非拘束の参考割り当てをPlanへ保持する。

部屋配置と個別到達の必要条件を保証するが、A*は実行していない。
実経路長、通路競合・交差・合流の同時成立、maxTotalCorridorCellsは未評価。
allowCorridorMergingを後続へ渡すが、実際の共有セルや硬い通路予約は作らない。

## 探索・再試行・予算・診断

既存maxPlacementAttemptsはこれまで実行側の定義がなく、UIでは「配置の試行回数」だった。
今回、**全呼び出しを通じた個別Piece・回転・原点の検証回数上限**として定義し、全体の再開始回数とは分けた。
既存Profileの構造・既定値10,000・上限1,000,000を変更していない。

全体の再開始はPlacement Version内で最大8回。attemptIndexから安全整数範囲内で増やす。
再開始ではPiece順・回転順・サンプル座標用ストリームが変わるが、Seed・Snapshot・上流Plan・ハード条件は維持する。
途中のWork、候補評価数、backtrackStepsは再開始しても返金しない。
探索メモ化や全ノードでのグリッド複製は行わない。

| 主な処理 | Work単位 |
| --- | --- |
| 上流Plan検証・識別 | 既存の全消費を共通Budgetへ計上。JSONは1＋文字数／1,024切り上げ |
| Geometry事前計算 | 1＋実セル数×4＋Connector数×4 |
| グリッド用配列初期化 | 1＋マップ面積／1,024切り上げ |
| 部屋順序・候補・原点・ペア・接続要求 | 走査要素ごと1。向き評価も走査Connector数を加算 |
| Pieceの重み付き順序 | 現在の候補数×3を予約。乱数語ごと追加1 |
| 衝突・間隔・占有差分 | セル、膨張BFSの訪問／隣接先、変更対象配列要素に応じて消費 |
| Flood Fill | 訪問セルごと1（固定4近傍の検査を含む）。ラベル初期化も計上 |
| 全体割り当て | 探索ノード・未割り当て辺・候補ペアごと1 |
| 配置／割り当て巻き戻し | 1＋解除するセル・間隔差分・集計要素。双方でmaxBacktrackStepsを共有 |
| Plan集計・独立再検証 | 候補・セル等の走査とJSON量に応じて消費 |

単位はCPU命令数やミリ秒とは一致しない。Profile上限と外部共有Budgetの小さい方を守り、拒否した消費はatomicで増やさない。
maxTotalWorkUnitsの既定100,000／最大10,000,000、maxBacktrackStepsの既存設定を使う。
Geometry準備、Connectorマッチング、CSP、Flood Fill、巻き戻し、最終再検証でもsignal.abortedを確認する。
Promiseで配置探索の再帰スタックを解放するが、Workerや同期処理中の即時UI中断は追加しない。

診断はコード＋contextで重複を抑え、100件まで保持する。終端失敗を優先し、抑えた件数をMetricsへ記録する。
Room Key、Piece／辺／座標／衝突相手、必要間隔、Work、再試行推奨などを保持する。
ペア候補は完成評価あたり計100,000件、Planは20 MiB。canonicalの深さ64・200万要素・32 MiB制限も使う。
容量超過、Work不足、割り当て未評価で不完全なPlanを返さない。

| status | 意味 |
| --- | --- |
| success | 全室、物理条件、全体Connector割り当て、独立再検証が完了 |
| invalid-input | Context／Options／上流Plan／参照・Versionが不正 |
| proven-impossible | 全候補の寸法、最小実セル総数などの確実な根の必要条件違反 |
| search-exhausted | 有限候補、個別候補上限、全体再開始の範囲で未発見 |
| budget-exceeded | Work、巻き戻し、候補容量・Plan容量の上限へ到達 |
| cancelled | 外部中断を検知 |

マップ内の最大マンハッタン距離は`width+height−2`なので、複数室でcがこれ以上なら確実に不可能と判定できる。
それ以外の衝突や全体割り当て失敗は、その分岐の不成立でありGraph全体の不可能性とはしない。
対象をscope=graphで示し、必要に応じretry-placement／retry-graph／change-generation-settingsを推奨する。上流を自動再実行しない。

## 乱数と再現性

```text
room-placement / room-placement-v1 / graphIdentity
  / composition-attempt-I / graph-attempt-J / placement-attempt-K
    / piece-selection / node-N / roomKey
    / rotation-selection / node-N / roomKey / pieceId
    / coordinate-selection / node-N / roomKey / pieceId / rotation-R
```

元Seedから既存RandomStreamFactoryを使う。ノード番号は各再開始で0から増やし、前工程・他工程の乱数語を消費しない。
ID比較は既存canonicalのUTF-16比較、同点座標はy→xで固定し、ロケール・時刻・UUID・経過時間・CPU速度を使わない。
ライブラリ取得配列の正規化、上流Planの集合順正規化、完全Planの識別、Recipe復元を通して同じPlanを再生成できる。
乱数パス・順序・スコア・処理単位・候補上限を変更する場合はPlacement Versionを更新する。

## 独立したValidator

元Context・Composition・Graphの検証からやり直し、元Pieceを再変換する。
全部屋・適格Piece・回転・整数原点・境界・実セル・間隔・床セル総数・Connector座標と方向を再計算する。
全論理辺のペア候補、距離・空き領域・部屋マッチングも独立に再構築する。

参考割り当ては、全辺を含み、再構築した候補内であり、各Room Key＋Connector IDを一回だけ使うことを検証する。
これは全体割り当てが存在する具体的な証拠になるため、ValidatorでCSPの探索をやり直す必要はない。
別の有効な参考割り当ても受け付け、残りの派生情報は再計算結果との完全一致を要求する。
Planのtrueやfeasibleフラグ、統計、セル、候補、Fingerprint、Versionを無条件に信用しない。

順序だけを変えたPlanは正規化して受け付ける。乱数は消費せず、入力は変更しない。
独立ValidatorもProfileのWork上限内で動作し、予算不足はfalseと診断で返す。
Generatorの最終再検証は入力の不変モデルだけを共有し、新しい占有グリッドで再構築する。探索状態のキャッシュ・集計は根拠にしない。

## 品質検証

作業前：1084テスト、型検査を含むbuild、警告なしlintが成功。
作業後：31テストを追加し、全1115テスト・build・警告なしlintが成功。既存テストの期待値は変更していない。

- 固定座標の全4回転、非矩形・凹形状、既存Geometry／衝突判定との一致、定義非変更。
- 所有者・最大512×512・入力セル重複・原子的失敗・中断・ID再利用・間隔0／1／2・斜め・外周・参照数の重複と復元。
- 固定乱数180ケースの占有・間隔を独立したマンハッタン実装と照合。40個の連結形状で四回回転後の一致を確認。
- 外側セルの4分類、直接接続、0／1セルの距離定義と既存通路セル展開の一致、空き領域分断・キャッシュ無効化。
- 個別辺と部屋マッチングが成立しても全体CSPが不成立の奇数閉路反例、解のある別候補、割り当ての巻き戻し上限。固定100ケースの相関付きペア集合も独立した全割り当て列挙と照合。
- 5 Graph Style・循環・秘密辺、全隣室評価、適格Piece・回転、実床セル上限によるPiece再選択、密な配置で戻って成功する探索。
- Work共有・候補上限・中断・全8回の再開始・安全整数上限、部分成功を返さない分類。
- 31種類のPlacement Plan改変、集合順、上流改変の早期拒否、完全入力識別、Attempt・他工程乱数・時刻・UUIDの独立。
- 4×4／6×6／8×8、1〜4室、3 Piece、複数回転・間隔の36ケースを独立した全Piece／回転／原点列挙で照合。生成不能の証明9ケースには配置例がなかった。参照器はテスト内だけ。
- 固定100シードでComposition／Graph／Placement各100件成功し、成功した全Planを独立検証。
- 3 Preference×24シードで全件成功し、外接面積・密度・距離の統計的傾向を確認。
- 新プロセスで非UI統合、Recipe復元後の全Plan一致、既存手動Connection規則との互換性、GM向けSVGを確認。

## 性能ベースライン

```sh
npx tsx --tsconfig tsconfig.app.json scripts/room-placement-benchmark.ts
```

[placement-performance-baseline.json](placement-performance-baseline.json)にNode 26／macOS arm64・各3試行を記録した。
Geometry準備、グリッド初期化、1,000回の衝突／間隔参照、Connector評価、Flood Fill、配置全体、独立検証を計測する。
探索ノード・候補数・Work・巻き戻し・Planサイズ・成功率・予算到達率とメモリも保持する。
メモリはGCを含むheap差分と、プロセス全寿命の最大RSS。ケース単独の厳密なピーク値ではない。
CIに環境依存の実行時間閾値は置かず、全上限を同時に満たす最悪入力の成功保証とはしない。

| ケース | 室数・マップ | 平均／最大生成 ms | 検証中央値 ms | 成功 | 予算到達 | 最大候補／巻き戻し | 最大Plan bytes |
| --- | --- | ---: | ---: | --- | --- | ---: | ---: |
| small | 6 / 64² | 7.959 / 12.215 | 3.532 | 3/3 | 0/3 | 29 / 0 | 27,620 |
| medium | 36 / 128² | 31.780 / 36.137 | 18.792 | 3/3 | 0/3 | 434 / 0 | 140,540 |
| medium-default-budget | 36 / 128² | 19.879 / 20.298 | — | 0/3 | 3/3 | 289 / 0 | 0 |
| large | 96 / 256² | 125.946 / 176.140 | 50.023 | 2/3 | 1/3 | 1175 / 58 | 378,129 |
| upper-limit | 200 / 512² | 248.156 / 249.370 | 116.528 | 3/3 | 0/3 | 2449 / 0 | 780,310 |
| high-density | 8 / 10² | 21.509 / 51.679 | 4.063 | 2/3 | 1/3 | 6029 / 671 | 32,564 |
| nonrectangular-strict | 6 / 64² | 9.348 / 9.572 | 8.299 | 3/3 | 0/3 | 42 / 0 | 25,278 |
| search-exhausted | 3 / 4² | 2.145 / 2.201 | — | 0/3 | 0/3 | 200 / 1 | 0 |
| proven-impossible | 2 / 4² | 0.985 / 1.078 | — | 0/3 | 0/3 | 0 / 0 | 0 |

36室の既定Work 100,000は3件とも予算に達した。96室・Work 5,000,000と高密度8室・Work 1,000,000も各1件が予算に達しており、上限内で常に発見できるとは扱わない。200室・512²は明示的にWork 10,000,000を設定し、全3件が完了した。

| Preference（7室・64²、各24 Seed） | 平均外接面積 | 平均外接占有率 | 平均接続距離下限 |
| --- | ---: | ---: | ---: |
| compact | 58.125 | 0.5047 | 4.804 |
| balanced | 102.458 | 0.2808 | 5.131 |
| spread-out | 995.500 | 0.0315 | 14.762 |

別の固定100シード群は3工程とも100%成功、予算到達0件、平均探索ノード8.09、平均巻き戻し0.00、平均外接占有率0.3446、平均Connectorペア候補81.06。実際の通路生成成功率は測定していない。

## Phase 3-06への引き継ぎと既知の制約

Corridor GeneratorはRoomPlacementPlanのrooms、connections、referenceAssignment、mapBounds、constraintEvaluationを利用する。
部屋はSnapshotのPiece ID、回転、整数座標から既存Geometryでも再構築できる。
占有グリッドは`new PlacementOccupancyGrid(plan.mapBounds, clearance)`へ全room.cellsをoccupyすれば再構築できる。
ただしRoutingの障害物は実セルだけであり、clearanceCountを通路障害物にしない。

Connector候補はID、境界アンカー、外側セル、方向と接続種別を保持する。参考割り当てを使うか、別候補を試すかは後続が決める。
保証済みなのは、全室の適格Piece・回転・座標、実セル衝突なし、間隔・マップ・総床セル条件、必要な外側セル・距離下限・空き領域、全体Connector割り当ての存在。
未評価なのは、A*の実経路・実長、全辺の同時Routing、合流・交差・共有を含む通路セル数、最終Connector割り当て、Document適用。

残る制約・改善候補：

- 座標96点・室順上位3・全体8回の有界探索。候補不足による未発見があり、完全な配置不能判定器ではない。
- 高密度や空き領域を分断する配置では、終盤に戻って何度もFlood Fillし、Work上限へ達することがある。安全な局所到達性の事前評価や候補順位の改善が候補。
- ペアCSPは有界で、予算不足を不能とは扱わない。大規模ケースはProfileに明示的な予算を設定する必要がある。
- 部屋単位の床セル・間隔差分を保持する。最大Clearance・大規模形状の同時指定はWork・メモリが増える。
- minimumRoomDistanceの全セル対計算は省略し、未計算の統計値を0として追加していない。
- 共有Work単位は各工程のVersion契約に属する。統合Generatorは上流再試行と予算配分を明示する必要がある。
- 正式な自動生成UI・Worker・Plan保存形式・実際のRouting・Document適用は追加していない。
