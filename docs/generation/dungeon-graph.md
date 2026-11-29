# Phase 3-04：Dungeon Graph Generator

2026-11-29。固定したGeneration Contextと検証済みRoom Composition Planから、論理接続を持つ`DungeonGraphPlan`を生成する純粋なドメイン工程を追加した。

## 公開API

入口は`src/model/generation/graph/index.ts`。

```ts
import {
  generateDungeonGraph,
  validateDungeonGraphPlan,
  exportDungeonGraphDot,
  renderDungeonGraphSvg,
} from './model/generation/graph';
import { createGenerationWorkBudget } from './model/generation/workBudget';

// ContextはprepareGeneration / buildGenerationContextのready結果。
// compositionはgenerateRoomCompositionのsuccess結果のPlan。
const graph = await generateDungeonGraph(context, composition, {
  attemptIndex: 0,
  budget: createGenerationWorkBudget(100_000), // 他工程とも共有可。省略可
  signal: abortController.signal,             // 省略可
});
if (graph.status === 'success') {
  const validation = await validateDungeonGraphPlan(context, composition, graph.plan);
  if (validation.valid) {
    const dot = exportDungeonGraphDot(context, graph.plan);
    const svg = renderDungeonGraphSvg(context, graph.plan);
    // 配置工程へ渡す。ここではDungeonDocumentへ変換しない。
  }
}
```

Contextの実行時識別、Snapshot検証、RecipeのFingerprint・バージョン、Compositionの完全な検証を再利用する。
Compositionを自動で再生成せず、素材をRepositoryから再取得しない。React、Zustand、IndexedDB、UUID、現在時刻に依存しない。
Planと返却候補は再帰的にfreezeし、ContextとCompositionは変更しない。

## 非UIスモーク・デバッグ

```sh
npx tsx --tsconfig tsconfig.app.json scripts/dungeon-graph-smoke.ts
npx tsx --tsconfig tsconfig.app.json scripts/dungeon-graph-smoke.ts --json
npx tsx --tsconfig tsconfig.app.json scripts/dungeon-graph-smoke.ts --dot
npx tsx --tsconfig tsconfig.app.json scripts/dungeon-graph-smoke.ts --svg
```

Request→固定Fixture→Recipe→Context→Composition→Graph→独立検証→Recipe Export / Import→両Planの同一再生成を確認する。
`--json`は`type: dungeon-graph-debug-gm-only`を付けた両Plan、`--dot`はGraphviz用テキスト、`--svg`はブラウザで表示できるSVGを標準出力へ出す。
通常／秘密接続、必須隣接、Room Key、Theme名、次数、残存Piece候補数を確認できる。
文字列はDOT用引用／XMLエスケープを行い、各出力を2 MiB以下に制限する。

デバッグはGM専用で、正式なPlan保存形式やImport UIではない。ユーザーDBへのFixture登録、Player出版、ZIPへの追加は行わない。
SVGの円形配置は図示専用であり、Graph Planに物理座標を追加しない。大量の頂点ではラベルが重なり得る。

![9部屋・2閉路のGM向け論理グラフ](../images/dungeon-graph-debug.svg)

サンプルは9頂点・10辺・2独立閉路、通常接続の連結成分1。破線2辺を除いても連結している。
SVGはレンダリングして目視確認し、DOTもGraphvizで構文確認した。Graphvizは本体／テストの実行依存には追加していない。

## Plan・バージョン・識別

| フィールド | 内容 |
| --- | --- |
| schemaVersion | Graph中間Planの構造`1.0.0` |
| graphVersion | 探索・候補順序・乱数消費・処理単位の契約`dungeon-graph-v1` |
| inputFingerprint | 元RecipeのSnapshot Fingerprint |
| compositionIdentity | 順序を正規化したComposition全体のSHA-256（64桁hex） |
| execution | Seed、Random Version、Generator Version、Composition Version、Composition／Graph Attempt Index |
| vertices | 全Room Key、Theme ID、次数、通常／秘密次数、隣接リスト、絞り込み済みPiece・回転候補 |
| edges | 安定Key、端点、接続種別、由来、生成順、充足する規則ID |
| statistics | 実際のグラフから求めた連結成分・次数・独立閉路・距離・橋・関節点 |
| topology | 要求Style、評価スコア、preferred／discouraged辺数、追加数、最初の有効解を返す方針 |
| constraintEvaluation | 必須要求ごとの充足辺、通常連結、Connector同時充足可否、床セル数の上下限、未評価の物理工程 |

Fingerprintだけでは同じ入力から異なるCompositionを区別できないため、Composition全体を正規化して識別する。
部屋・Piece・回転・Connector・規則などの集合を安定順へそろえる。元Recipe内で意味のある順序を持つ必須Content Entryは維持する。
辺Keyは端点をUTF-16比較で並べた`edge:${JSON.stringify([a,b])}`。区切り文字を含むKeyでも衝突せず、逆向きの同一ペアも同じKeyになる。
単純無向グラフなので自己辺と同一ペアの複数辺を許可しない。接続種別が異なっても同一ペアを再使用できない。

辺の由来は`required-adjacency`、`connectivity`、`additional-connection`。
`generationIndex`は探索中の追加順で、最終`edges`配列はKey順に整列する。配列順を入れ替えても検証可能で、由来は生成順に再検証する。
Graph Version／辺Key／候補順／処理単位／乱数パスを変える場合はバージョン契約を更新する。
Recipe、Profile、Snapshot、Composition Version、DB v7、Dungeon JSON 1.7.0は変更していない。

## ハード条件と探索

1. 正規化したCompositionを元Contextに対して完全検証し、SHA-256を計算する。
2. forbiddenを全接続種別に適用し、正の重みを持ち両端の候補で利用できる接続種別を持つ潜在辺を構築する。
3. requiredを各source部屋単位の要求へ展開する。未充足要求の候補辺数が少ないものを優先し、同数ならRoom Key／Rule IDの安定順を使う。
4. 追加数Kの確実な上下限を求め、Profile範囲に残る値から抽選する。K固定では乱数を消費しない。loop-richは大きなKを選びやすくする。
5. required充足→通常連結成分の結合→残る追加辺の順に探索する。通常連結では小さな成分を優先し、corridor／doorだけを使用する。
6. 辺を加えるたびに次数・接続種別・Connectorの同時利用・床セル数下限を再評価する。
7. 行き詰まったら型・辺・候補を巻き戻す。どの段階も戻れる。別のKはGraph Attemptを増やした再試行で抽選する。
8. 最初の有効解を確定し、探索の可変集計を信用しない再検証を通して返す。

N=1は辺0、全接続種別の重み0でも有効。N>1では秘密接続をすべて除いても全頂点が連結しなければならない。
requiredは各sourceから別のtargetへの直接辺を1つ以上必要とする。同じThemeでも自己辺では満たさない。
一つの辺が相互要求や複数規則を同時に充足できる。要求数を単純に必要辺数へ加算しない。
requiredでは通常接続を優先するが、秘密接続も候補に残す。秘密接続は次数・Connector・辺数を消費し、通常骨格を代替しない。
forbiddenは対称な直接接続禁止であり、間接経路は許可する。

全辺数は`E = N - 1 + K`。requiredによる循環もKを消費するため、requiredの辺にKをさらに加算しない。
上限は単純グラフの全ペア数、禁止後の潜在辺数、次数総和の半分から安全に求める。実現可能な連続区間を保証する値とは扱わない。

枝刈りは残り辺数と通常連結成分数、未使用ペア数、残る次数端点数、未充足要求の候補辺に基づく必要条件だけを使用する。
連結成分はBFSで再計算し、巻き戻し不能なUnion-Findを使わない。
失敗した辺／種別集合は呼び出しの各試行内で最大10,000状態まで記録し、同じ失敗状態の再探索を省く。

## Connector・Piece候補

各部屋について、全てのincident edgeの接続種別を左側、同じPiece・回転にあるConnectorを右側とする二部マッチングを行う。
増加路探索で全接続を異なるConnectorへ割り当てられる候補だけを残す。単なる合計容量や「各接続に何か1つの候補がある」だけでは通さない。
異なるPiece・回転のConnectorを足して一部屋を成立させない。Hall条件の反例と、増加路による再割り当てをテストしている。

既存`canConnect`はopen / door / secret / lockedによって論理接続種別を制限しない。
Compositionの`connectionTypes`をそのまま使い、独自のkind制限を追加しない。
将来の制限にも対応できるよう、マッチング処理はConnectorごとの接続種別を評価する。
適格性のために具体的な組み合わせを内部計算するが、最終Piece・回転・Connector IDの選択結果をPlanに確定しない。

マッチング結果を部屋＋接続種別ごとの要求数で最大4,096件キャッシュする。毎回元Composition候補から求めるため、巻き戻し後に候補を取り戻せる。
候補減少後は最小床セル数を再集計し、`maxTotalOccupiedRoomCells`とマップ幅×高さの両方以下であることを確認する。
床セル合計の条件を満たしても、実際に矩形範囲へ配置できるとは保証しない。

## ソフト条件・統計

linear / branching / loop-rich / hub-and-spoke / mixed、branchingPreference、deadEndPreference、preferred／discouragedを候補の重みに使う。
これらは候補順序と評価スコアに作用し、ハード制約を追加しない。高い好みの重みでも禁止辺を復活させない。
preferred／discouragedの重みは整数bit長で圧縮し、合計を±512、辺の抽選重みを1〜1,024へ制限する。discouragedでも適格な辺を重み0にはしない。
接続種別はProfileの正の重みだけで抽選する。連結工程では通常種別に限定して再重み付けする。
全探索の一様サンプリングや大域最適性、最終頻度と入力重みの一致は保証しない。

統計は全辺グラフと通常辺グラフを別に計算する。
独立閉路数は`E - V + C`であり、単純閉路を列挙した件数ではない。
次数1を行き止まり、次数3以上を分岐として数え、N=1の次数0を行き止まりに加算しない。
BFSの距離は論理辺数であり、物理的な移動マス数ではない。Tarjan法で橋・関節点を求める。

全点対BFSは50頂点まで。大きなグラフでは`distanceStatus: omitted-for-size`とし、diameter／averageShortestPathLengthと通常版の値は省略する。
未計算値を0と報告しない。非連結のユーティリティ入力でも`disconnected`を返して距離集計を省略する。
linearの最終スコアは距離省略時に直径項を含めず、分岐・好みの項だけを使う。Styleは成功判定には影響しない。
`optimization: first-valid`を明記し、有効解を発見後に予算を使い切る最適化探索は行わない。

## 決定性・乱数

既存のSeed付きRNG・階層ストリーム・pickOne／weightedPickを再利用する。

```text
dungeon-graph / dungeon-graph-v1 / compositionIdentity
  / composition-attempt-I / graph-attempt-J / edge-count
  / composition-attempt-I / graph-attempt-J / required-adjacency / node-K
  / composition-attempt-I / graph-attempt-J / connectivity / node-K
  / composition-attempt-I / graph-attempt-J / additional-connection / node-K
  / composition-attempt-I / graph-attempt-J / connection-types / node-K / edge-L
```

IはCompositionの成功Attempt、JはOptionsのattemptIndex＋内部再試行、Kは試行内の探索ノード連番、Lは安定した潜在辺index。
他工程の乱数消費はGraphへ伝播しない。固定K・候補1件は乱数語を消費しない。
各ノードは未試行候補を除いて重み付き順序を遅延構築し、巻き戻し後も同じ候補を引き直さない。
時間・メモリ計測はベンチマークだけに置き、Plan・スコア・打ち切り判定に含めない。

## 予算・中断・失敗

Profileの`maxGraphAttempts`、`maxBacktrackSteps`、`maxTotalWorkUnits`を守る。
共有Budgetが小さい場合はそれも守り、大きい共有Budgetを渡してもProfile上限を超えない。
Compositionの再検証・候補構築に使うWorkもGraph呼び出しの総予算へ計上する。
共有Budgetはatomicに消費し、再試行・巻き戻しで返金しない。失敗に部分Planは付けない。

| 主な処理 | Workの消費 |
| --- | --- |
| Composition検証 | 既存Compositionの処理単位を共通Budgetへ加算 |
| 潜在辺、隣接・要求・候補の走査 | ペア／走査要素ごと1。接続種別3つの確認は3 |
| ソフト重みの圧縮 | 規則／ペアあたり33を予約 |
| Connectorマッチング | Piece・回転・端点・増加路内の端点走査ごと1 |
| 探索ノード・巻き戻し | 各1。メモ化キーは現在の辺数＋1 |
| 辺の重み付き選択 | 現在の候補数×3を予約、乱数語は別に1 |
| 種別候補の順序 | 現在の種別数を予約、乱数語は別に1 |
| BFS、Tarjan、統計・Plan集計 | 走査した頂点・隣接先・候補などの要素数 |
| Composition識別／Plan JSON確認 | 1＋JSON文字数÷1,024の切り上げ |

単位はCPU命令数・ミリ秒と一致しない。JSON自体には既存canonicalの深さ・2百万要素・32 MiB制限、Graph Planには20 MiB制限がある。
キャッシュ・失敗状態・診断にも上限を設ける。診断は100件、重複はコード＋contextで抑え、終端失敗を優先する。
`signal.aborted`を処理境界で確認する。Promiseで探索スタックは解放するが、Workerや同期ループ中のUIイベント受付を保証する仕組みは今回追加していない。

| status | 意味 |
| --- | --- |
| success | 全ての論理ハード条件を満たし、再検証済み |
| invalid-input | Context、Options、Composition、入力形式・参照・識別が不正 |
| proven-impossible | 根で確実な必要条件違反を証明。対象はこのComposition |
| search-exhausted | 有界探索・試行内で発見できなかった。不能の証明ではない |
| budget-exceeded | Work・巻き戻し・出力容量上限へ到達 |
| cancelled | 外部中断を検知 |

潜在通常グラフの分断、候補辺のない必須要求、確実な辺数上下限の矛盾だけを根の証明に使う。現在の手動Connector規則では多くをComposition段階でも検出する。
探索の一分岐や、潜在グラフは連結でも実グラフが成立しない例を根の証明とはしない。
対象を`scope: composition`とし、探索枯渇では`retryRecommendation: retry-composition`を診断contextに示す。
上流の統合器がCompositionを別Attemptで再生成するか判断し、Graph Generatorから上流を自動再帰呼び出ししない。

Metricsはattempts、searchNodes、potentialEdgeCount、edgeEvaluations、connectorMatchingEvaluations、matchingCacheHits、connectivityEvaluations、backtrackSteps、prunedBranches、memoHits、validGraphCount、workUnits、compositionValidationUnits、randomWords、suppressedDiagnosticsを返す。

## 独立したGraph Validator

`validateDungeonGraphPlan(context, unknownComposition, unknownGraph)`は乱数を消費せず、Composition検証・識別・潜在辺構築からやり直す。
全頂点・Key・自己辺／重複・辺数・通常連結・required／forbidden・次数・種別・同時マッチング・床セル数・絞り込み済み候補・識別情報・全統計を再計算する。
辺の由来はgenerationIndex順に検証し、required／connectivity／additionalの前提を確認する。
返却された`constraintEvaluation`のtrue、次数、候補、集計値を根拠として信用しない。
順序だけを変えたPlanは受け付け、実際の参照・候補・集計の改変は拒否する。

ValidatorもProfileの独立したWork上限を守り、予算不足ではfalse＋診断とする。
暗号署名や「その乱数列で実際に選ばれたこと」の証明ではない。
再計算のドメイン関数はGeneratorと共有し、計算式自体の健全性は独立したテスト用列挙器で確認する。

## 品質検証

作業前は1064テスト、build／lint成功。今回20テストを追加し、全1084テスト・型検査を含むbuild・警告なしのlintが成功した。既存テストの期待値は変更していない。

- 既知のpath／star／cycle／分断・秘密橋、BFS、橋・関節点、安定Key、自己辺・並行辺を確認。
- 二部マッチングの増加路、Hall反例、異なる回転の合算禁止、重複端点IDを確認。
- N=1／2、sourceごとのrequired、相互・自己Theme、共有要求、forbidden、ソフト条件、required循環のK計上、秘密辺除去後の連結を確認。
- 巻き戻しによる候補・通常連結成分・型別数・要求・面積の復元、戻って成功する探索、不能な連結候補グラフ、予算・巻き戻し上限、途中中断を確認。
- 24種類のPlan改変、入力順序、Seed・試行・完全Composition識別、時刻／UUID非依存、他工程ストリームの独立、JSON再生成、デバッグ文字列のエスケープを確認。
- 1〜5頂点の少数種別・次数・required／forbidden・Kを、独立した全辺／種別列挙＋端点割り当ての参照実装と比較。前段の構成検証で不成立となるケースはそこで停止する。
- 固定100シードの制約付き構成は全件成功し、全Graphを独立Validatorで検証。
- 5 Style×固定50シードは全件成功。同一のハード条件で直径・分岐数・最大次数・閉路数の傾向を比較し、Styleを追加ハード制約としていないことを確認。
- 新しいプロセスで非UIスモークを実行し、Recipe復元後の両Planが一致することを確認。

## 性能ベースライン

```sh
npx tsx --tsconfig tsconfig.app.json scripts/dungeon-graph-benchmark.ts
```

[graph-performance-baseline.json](graph-performance-baseline.json)に、Node 26／macOS arm64、3試行の観測値を記録した。
潜在グラフ構築、別計測のマッチングバッチ、生成、独立検証、探索・Work・メモリ差分・Planサイズ・成功率・予算到達率を含む。
メモリはGCを含むheap差分であり、ピーク使用量や環境横断の保証値ではない。CIに実行時間の厳しい閾値は置かない。
上限サイズ・規則数・素材数を全て同時に最大化した処理の成功保証ではない。

| ケース | 部屋数 | 生成中央値 ms | 検証中央値 ms | 成功 | 最大Work | 最大Plan bytes |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| small | 7 | 3.742 | 2.518 | 3/3 | 3,260 | 22,644 |
| medium | 25 | 10.591 | 7.673 | 3/3 | 27,411 | 75,441 |
| large | 85 | 36.052 | 26.160 | 3/3 | 230,785 | 250,500 |
| large-default-budget | 85 | 18.845 | — | 0/3 | 100,000 | 0 |
| upper-dense | 200 | 138.451 | 71.883 | 3/3 | 1,613,126 | 586,303 |
| upper-default-budget | 200 | 構成段階で予算到達 | — | 0 | 100,000 | 0 |
| strict | 7 | 6.950 | 6.817 | 3/3 | 6,837 | 69,275 |
| search-exhausted | 5 | 2.508 | — | 0/3 | 5,837 | 0 |

85部屋は既定Work 100,000ではGraph段階で打ち切り、200部屋は同予算ではComposition段階で停止した。大規模実行ではProfileに明示的な予算設定が必要。200部屋・高密度19,900ペアはWork 2,000,000で全3試行を完了した。

| Style（12部屋、K=0〜4、各50 Seed） | 平均直径 | 平均分岐数 | 平均最大次数 | 平均独立閉路数 |
| --- | ---: | ---: | ---: | ---: |
| linear | 6.40 | 3.38 | 3.26 | 1.92 |
| branching | 5.84 | 4.94 | 3.90 | 2.00 |
| loop-rich | 5.46 | 4.94 | 4.22 | 2.78 |
| hub-and-spoke | 5.90 | 3.92 | 4.04 | 1.94 |
| mixed | 5.66 | 4.40 | 4.14 | 2.24 |

## 次期工程への引き継ぎ

配置工程はRoom Key、接続先・種別、eligiblePieceCandidatesと回転済みConnector情報を使う。
実際のPiece・回転・Connectorの選択、部屋座標・表示番号、端点の向き・間隔、衝突・交差、通路探索、Faction／Encounter／Entityの生成とDungeonDocument変換は後続の責務とする。
`physicalPlacement`／`routing`は`not-evaluated`であり、Graphが成立しても物理配置や通路生成の成功は保証しない。

有界探索の最初の有効解を返す実装であり、全解列挙・大域最適化・常時の最短経路化は行わない。
探索枯渇は上流再試行の根拠にはなるが、Profile全体の不可能性の証明にはならない。
正式なGraph編集UI・自動配置・マップ適用、Plan永続化、既存Connection／Routing／Undo・Redo、Player向け出版／ZIPの形式は今回の変更対象外。
