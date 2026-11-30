# 実装アルゴリズムと独立検証

対象: 現行生成基盤。調査基準: `211d221`（2026-11-30）。As-Isと既知の制約を記述します。

## 1. Random・Probability Foundation

目的はUIや時刻から独立した再現可能な乱数源です。入力はNFC正規化Seedと階層path、出力は`SeededRandomSource`と抽選結果。`xoshiro128**`は4つのuint32状態を持ち、全ゼロを拒否します。導出はdomain-separated・長さ付きUTF-8をSHA-256へ渡し、先頭128bitを状態へ変換します。

`createRandomStreamFactory`は同じpathから新しい同一状態のstreamを作り、グローバルに共有した可変streamを配りません。PathにはStage版・上流Identity・attempt・部屋/候補等が含まれます。単一候補で不要な抽選を省く箇所もあるので、結果が同じに見えても乱数消費を追加してはいけません。

`randomInt`はrejection samplingでmodulo biasを避け、`weightedPick`は整数重みの区間ticketを走査します。重み合計は2^32まで。n候補の1回抽選は概ねO(n)、重複なしk回の配列実装はO(kn)です。空候補、重み、拒否回数、Dice式の制限は`RandomError`で分類します。Alias tableや暗号学的PRNGを実装したとみなしません。Web CryptoはSeed導出と明示的なランダムSeed作成に使います。

入力/出力型・状態: [contracts](../../../src/model/random/contracts.ts)。主要関数: [seed](../../../src/model/random/seed.ts)、[sampling](../../../src/model/random/sampling.ts)、[weightedSampling](../../../src/model/random/weightedSampling.ts)、[dice](../../../src/model/random/dice.ts)。検証は固定vectorと独立Python fixture、`randomSource.test.ts`、`randomSampling.test.ts`。変更時は版、path encoding、候補順、消費回数を比較します。

## 2. Room Composition Generator

入力は構築済みContext、出力は`RoomCompositionPlan`。部屋数範囲、必須/最大Theme数、unthemed方針、選択可能なPiece・Content・隣接の必要条件を扱います。

`generateRoomComposition`は候補構築→許容部屋数の列挙→必須依存の閉包→正の重みを使った候補選択→深さ優先backtrackingを行います。`CompositionState`にslots/countsとrollback位置、失敗したcount vectorをSetへmemo化します。最小条件を満たすだけの構成を出し、実配置・通路が存在するとは保証しません。

探索は候補数b、残り枠dに対して一般に指数的なCSPですが、maxCompositionAttempts、maxBacktrackSteps、Work、memo上限、必要条件の枝刈りで制限します。各nodeのstream pathを変えないことが重要です。`validateRoomCompositionPlan`は候補・数・必須参照を別に検査します。`proven-impossible`は評価した必要条件の不成立、`search-exhausted`は有限探索失敗です。下流から構成を変える推奨も受けます。

読む順: [candidates](../../../src/model/generation/composition/candidates.ts)→[state](../../../src/model/generation/composition/state.ts)→[generator](../../../src/model/generation/composition/generator.ts)→[validation](../../../src/model/generation/composition/validation.ts)。関連: `roomComposition.test.ts`, `roomCompositionProperties.test.ts`。独立ValidatorをGeneratorの最終化処理へ置換しません。

## 3. Dungeon Graph Generator

入力はContextとComposition、出力は`DungeonGraphPlan`。通常辺での連結、次数、必須/禁止隣接、追加辺数、接続種別とConnector容量を満たす論理Graphを探します。

潜在辺とincident listを構築し、通常Graphの到達性や要求辺の必要条件を確認します。要求の候補数が少ないもの、未連結成分をつなぐ辺、追加辺を優先してbacktrackingします。`canMatchDistinctRequirements`はaugmenting pathによる二部matchingで、各接続要求へ異なるConnectorを割り当てられるかを判定します。Graph段階で実Connector座標を確定するわけではありません。

潜在辺は最大O(V²)。連結確認はその候補GraphのO(V+E)走査、matchingは実装の要求数×探索辺数が支配します。辺集合探索全体は組合せ的なので、maxGraphAttempts/Backtrack/Workで止めます。`graphStreamPath`はComposition Identityとattemptを含みます。Validatorは種別・次数・連結・隣接・候補整合を再計算します。候補Graphが通常接続で分断される場合はcomposition変更推奨です。

主要コード: [model](../../../src/model/generation/graph/model.ts)、[generator](../../../src/model/generation/graph/generator.ts)、[connectorMatching](../../../src/model/generation/graph/connectorMatching.ts)、[validation](../../../src/model/generation/graph/validation.ts)。関連: `dungeonGraph.test.ts`, `dungeonGraphOracle.test.ts`。BFSの順序、matchingの候補順、同点規則を維持します。

## 4. Room Placement Generator

入力はContext・Composition・Graph、出力は`RoomPlacementPlan`。Piece/回転の適格性、map bounds、実占有、clearance、接続口の候補がハード制約です。compact/balanced/spread-out等は好みで、制約を破る免除ではありません。

Piece rotation variantを用意し、部屋順・Piece・回転・座標候補を探索します。占有gridへ仮置きし、Connector domain、自由空間連結性、異なるportの割当可能性を検査し、失敗時にundoします。`placementCoordinateCandidates`の有限列挙と同点順が結果に影響します。最終状態はvalidatorへ渡します。

大きなmap boundsは座標候補評価を増やします。部屋数だけで処理時間を予測できません。探索全体の厳密な多項式上界は主張せず、variant数×座標候補×探索nodeと各連結検査を支配要因とします。Stage/Global Work、配置候補・backtrack上限で停止します。通路が全て実現する保証は後段です。retry-placement/graph等の診断を統合側が解釈します。

主要コード: [model](../../../src/model/generation/placement/model.ts)、[candidates](../../../src/model/generation/placement/candidates.ts)、[occupancy](../../../src/model/generation/placement/occupancy.ts)、[connectors](../../../src/model/generation/placement/connectors.ts)、[generator](../../../src/model/generation/placement/generator.ts)。関連: `roomPlacement.test.ts`, `roomPlacementOracle.test.ts`。回転offset、列挙順、clearanceの距離定義を保護します。

## 5. Corridor Generator

入力は配置までのPlan、出力は`CorridorPlan`。Connectorの重複利用禁止、障害物、長さ・共有セル・秘密レイヤー・通常到達性を満たす確定経路を生成します。

モデルが接続ごとのConnector対を列挙し、direct、距離下限、参照対、安定ID順を優先します。`CorridorSearchState`へ経路を登録し、残り辺と経路候補をbacktrackingします。長さ下限と共有可否を評価し、A*による有限のgrid探索、経路候補幅、restart、Workを組み合わせます。状態登録/rollbackと方向mask計算が意味を持ちます。

A*のopen集合は決定的min-heapで、f、h、挿入順を比較します。各grid検索の処理は探索状態数とheap操作に依存し、接続順・対・代替経路の積を含む全体探索は別です。`search-exhausted`/`budget-exceeded`は到達不能証明ではありません。`validateCorridorPlan`は固定経路、隣接、障害物、port、Network、統計を検証します。

主要コード: [paths](../../../src/model/generation/corridors/paths.ts)、[state](../../../src/model/generation/corridors/state.ts)、[network](../../../src/model/generation/corridors/network.ts)、[generator](../../../src/model/generation/corridors/generator.ts)、[A*](../../../src/editor/connectors/routing/aStarRouter.ts)。関連: `corridorGeneration.test.ts`, `corridorGenerationOracle.test.ts`, `integratedRouting.test.ts`。共有maskとsecret除去を同時に回帰確認します。

## 6. Faction and Territory Generator

入力は通路までの物理Plan、出力は`FactionTerritoryPlan`。候補勢力と適格部屋を抽出し、別々の支配seedを割当て、領域を拡張します。controlled/contested/unclaimedを区別し、HQ・frontier・集計を生成します。現行の勢力関係は定義ルールから自動推定せずunknownを保持します。

`selectFactions`とseed選択は候補・matching・backtrackingを用います。物理territory graphは通常通路の実距離を使い、部屋を通り抜ける近道やsecretを通常接続として扱いません。各勢力seedから距離を求め、適格性・支配済み隣接・サイズ・好みに基づいて拡張し、上限付きrepairを行います。単純な矩形Voronoi分割ではありません。

物理距離構築は複数出発点からのBFS等と到達可能セル数、領域拡張は勢力×部屋×候補評価に依存し、seed割当全体は組合せ探索です。repairもWorkを返金しません。`factionStreamPath`、勢力順、同点順が再現性に影響します。Validatorは資格、distinct seed、全部屋control、通常物理隣接、統計を検査します。連結性の一部はsoftとしてPlanに明示されます。

主要コード: [model](../../../src/model/generation/factions/model.ts)、[search](../../../src/model/generation/factions/search.ts)、[validation](../../../src/model/generation/factions/validation.ts)。関連: `factionGeneration.test.ts`, `factionGenerationOracle.test.ts`。Entityの所属と領域支配は独立です。

## 7. Encounter and Entity Generator

入力はFactionまでのPlan、出力は`EncounterEntityPlan`。必須RoomTheme Content、部屋別Encounter、独立Optional Contentを順に構築します。EntityはGroupとquantityを持ち、`room-theme-required`、`encounter`、`optional-generated`の由来を残します。

必須Entityの容量を先に確保し、EncounterのRole候補をrequired優先・候補数・ID順に並べます。augmenting-path matchingによる必要条件を使い、役割割当をbacktrackingしてEntry条件も再評価します。任意のEntry/Templateはスキップ理由を記録し、必須不足やBudget中断を黙って空成功へ変えません。部屋ごと50 Groupと全体上限はquantity上限と異なります。

複数Roleの割当は候補の積となり、Template/Entry/Room数との組合せが支配します。上限付き試行・Backtrack・Workを使います。`encounterStreamPath`のroom/slot/roleの区切りを維持します。`validateEncounterEntitiesUsingModel`はOrigin、Role、所属、参照、範囲、決定、統計の独立検証を多数担います。複雑度が高いことは全て不要な条件という意味ではありません。

主要コード: [search](../../../src/model/generation/encounters/search.ts)、[generator](../../../src/model/generation/encounters/generator.ts)、[validation](../../../src/model/generation/encounters/validation.ts)。関連: `encounterGeneration.test.ts`, `encounterGenerationOracle.test.ts`。同一Definitionの別Groupを勝手にまとめません。

## 8. Scenario Composer

入力はEntityまでの確定事実、出力は`ScenarioPlan`と公開用Projectionです。目的・手掛かり・進行条件・Guideを構成し、事実とGMのsuggested proposalを分けます。汎用文章生成モデルやLLMを呼ぶ実装ではありません。

既存Templateの適格対象を抽出し、重み付きの順で候補化します。開始候補、主要目的、副目的を有限に列挙し、通常経路での到達性を確認します。`buildScenarioDraft`で条件と手掛かりを作り、依存関係とAND/OR条件を検証します。有効な探索型Templateがfallbackで、外部入口を推定しません。

開始候補・対象数・副目的・条件深さ・node数・Workに上限があります。各候補ではgraph到達性と条件評価を行い、全ケースの無制限探索はしません。GM裁定が必要な条件を「実行可能と証明済み」と同一視しません。Player Briefingは独立した公開説明のProjectionです。

主要コード: [composer](../../../src/model/generation/scenario/composer.ts)、[templates](../../../src/model/generation/scenario/templates.ts)、[conditions](../../../src/model/generation/scenario/conditions.ts)、[projection](../../../src/model/generation/scenario/projection.ts)、[validation](../../../src/model/generation/scenario/validation.ts)。関連: `scenarioComposition.test.ts`, `scenarioOracle.test.ts`。Markdownの文字列・構造化参照・公開条件を比較します。

## 9. Integrated Dungeon Generator

`generateDungeon`は7 Stage、共有予算、現在の成功prefixだけのCheckpointを管理します。必要な上流を残して、原因に従う有限retryを行います。`validateIntegratedDungeonPlan`は最後のScenario検証から上流の検証連鎖をたどり、版、Recipe Identity、attempt、統計も比較します。同じ凍結PlanとContextのプロセス内検証結果に限って再利用するcertificateがあります。

全体コストは「実際に開始したStage呼び出し＋Identity/canonical計算＋最終検証＋Assembly」の和です。局所Generatorが持つ探索複雑度を統合層が消すわけではありません。固定100 Seedでの成功率とWorkは基準レポートへ保存し、性能改善と意味変更を分けて比較します。

主要コード: [pipeline](../../../src/model/generation/integrated/pipeline.ts)、[checkpoints](../../../src/model/generation/integrated/checkpoints.ts)、[validation](../../../src/model/generation/integrated/validation.ts)、[retry](../../../src/model/generation/integrated/retry.ts)。関連: `integratedControl.test.ts`, `integratedRetryRegression.test.ts`。詳細は[再試行・予算](retry-and-budget.md)。

関連: [Architecture索引](../README.md) / [固定Seed基準](../../../reports/audit/generation-baseline.json)。計算量の一般論は実測の成功保証ではありません。

## Phase 3.5-04の内部構造更新

[Preflightと独立Encounter Validator](ordered-validation.md)を責務別moduleへ分離しました。公開入口は従来どおりで、上記のAlgorithm、探索順序、Work、候補やErrorの意味は変更していません。必要条件と後段の探索、Generatorの決定と独立検証は引き続き区別します。50 Characterizationケースと105 Goldenで、診断・候補・最初のError・全Work trace・生成結果を比較します。
