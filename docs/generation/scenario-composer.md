# Phase 3-09: Scenario Composer

確定済みの物理構造、勢力、Encounter、Entityを参照して、冒険の目的・手掛かり・進行条件・終了条件とGM資料を構成する非UI工程。LLM、外部API、現在時刻、新しいライブラリに依存しない。上流Planやライブラリは変更しない。

## 前工程と今回の範囲

- 開始点は `origin/master` の `9615196`。Phase 3-08の実装コミット `7e03798` が取り込まれていることを実コード・テストで確認した。前PRの説明文ではなく、Encounter & Entity Generatorの実装を基準とした。
- 作業前は **1,207 tests / build / lint 成功**。
- 追加は `src/model/generation/scenario/`、専用テスト、非UIスクリプト、本資料・サンプル。既存変更は診断stageの追加と、既存出版と共有する明示的公開説明の抽出ヘルパーのみ。
- Dungeon JSON **1.7.0**、IndexedDB **v7**、Recipe、Profile、Document、Undo/Redo、保存済みMarkdown、経路探索に変更はない。
- 現在のProfileにはScenario専用設定が存在しないため、固定のバージョン付き既定値で動作する。未定義の `enabled` やTemplate上書きオプションは受理しない。無効時のモードや新しい永続化設定は追加していない。

## 公開API

入口は `src/model/generation/scenario/index.ts`。呼び出し側でComposition → Graph → Placement → Corridors → Factions → Encounters/Entitiesを成功させてから渡す。

```ts
const result = await composeScenario(
  context, composition, graph, placement, corridors, factions, contents,
  { attemptIndex: 0, budget: sharedBudget, signal },
);
if (result.status === 'success') {
  const verified = await validateScenarioPlan(
    context, composition, graph, placement, corridors, factions, contents,
    result.plan,
  );
  if (!verified.valid) throw new Error('Scenario validation failed');
  const gm = buildGmScenarioProjection(context, result.plan, contents, factions);
  const player = buildPlayerBriefingProjection(result.plan, contents);
  const gmMarkdown = renderGmScenarioMarkdown(gm);
  const playerMarkdown = renderPlayerBriefingMarkdown(player);
}
```

`budget` / `signal` / `attemptIndex` は省略可能。`attemptIndex` は0以上の安全な整数。Generator結果は `success | invalid-input | proven-impossible | search-exhausted | budget-exceeded | cancelled`。成功時のみ完成した `plan` があり、全結果に `diagnostics` / `metrics` がある。Validatorは `unknown` のPlan群を受け、`{valid, diagnostics, metrics}` を返す。乱数を消費せず、生成器の選択を再現する方式ではない。

GM専用のデバッグAPIは `exportScenarioDebugJson(plan)`、`renderScenarioProgressionMermaid(plan.progression)`、`renderScenarioDebugSvg(context, placement, corridors, factions, contents, plan)`。GM JSON、Mermaid、SVGをPlayer出版へ流用しない。

## 三層とPlan

| 層 | モジュール | 役割 |
|---|---|---|
| Fact | `model.ts` | 全上流検証、正規化、識別情報、型付き参照、部屋別索引、通常物理距離 |
| Scenario | `templates.ts`, `composer.ts`, `narrative.ts` | 適合候補、決定的な選択、目的・提案・手掛かり・Event・Resolution |
| Scenario | `conditions.ts`, `plan.ts`, `validation.ts` | AND/OR、進行構造、Guideと統計、独立検証 |
| Presentation | `projection.ts`, `render.ts` | GM／Player Projection、Markdown、GM用デバッグ |
| 共通 | `types.ts`, `runtime.ts` | 型、版、上限、共有予算、診断と決定的Metrics |

Planは `schemaVersion: 1.0.0` / `scenarioGenerationVersion: scenario-generation-v1`。Recipeの入力fingerprint・seed、上流の各identity・generation version・attempt、正規化したEncounterEntityPlan全体のSHA-256を保持する。実行中のMap、キャッシュ、乱数器、Clockを保存しない。

`startingLocation`、`selectedTemplateId`、`objectives`、`hooks`、`clues`、`events`、`resolutions` が構成の中核。`keyLocations`、`keyCharacters`、`factionContexts`、全部屋の `roomGuides`、`progression`、`playerBriefing`、`constraintEvaluation`、`statistics` を導出する。結果をdeep freezeし、入力への変更を防ぐ。

事実は実際のRoom / Faction / Encounter / Entity / Connection参照で表す。文章は `ScenarioText {templateId, references, text, visibility}`、追加の物語案は `NarrativeProposal {key, text, referencedFacts, status: suggested, visibility: gm-only}`。参照の存在、所在、所属、数量を保持し、説明文の単語から捕虜・対立・宝物庫・事件を推定しない。数量付きEntity Groupを一人の名前付きNPCへ分割しない。

## Template・対象・開始地点

組み込みRegistryはimmutableで各Templateの版は `1`。正の重みを持つ候補の中から適合性を確認し、重み付き重複なし抽選で探索順を決める。

| Template | 重み | 有効な対象と前提 |
|---|---:|---|
| exploration | 8 | 2.015 | 21,614 | 2 | 0 | 1 | 主要経路は不要 |
| retrieval | 7 | 2.019 | 21,759 | 2 | 1 | 1 | 要 |
| investigation | 14 | 2.023 | 21,820 | 2 | 0 | 1 | 要 |
| contact | 7 | 1.909 | 21,740 | 2 | 1 | 1 | 要 |
| threat-resolution | 7 | 1.953 | 21,716 | 2 | 0 | 1 | 要 |
| faction-intervention | 7 | 2.226 | 21,844 | 2 | 0 | 7 | 要 |
| location-discovery | 8 | 1.651 | 21,614 | 2 | 0 | 1 | 主要経路は不要 |
| secret-discovery | 2 | 2.089 | 21,736 | 2 | 0 | 2 | 要 |
| combined | 8 | 1.611 | 21,614 | 2 | 0 | 1 | 主要経路は不要 |
| rescue-proposal / escort-planning | 0 | 捕虜／護衛対象と状態契約がないため候補外。制約をRegistryに明示 |

対象の評価は実占有セル数、通常論理次数、境界接続、実Encounter、本拠地候補のsoft score。これは候補順を決めるだけで、世界内の重要性を確定する事実ではない。重要施設には実在の目的地・開始候補・本拠地候補・係争地域・Encounter・秘密接続端点を関連付け、重要人物は既存NPCと目的に関わるMonster Groupを参照する。

開始候補は乱数で同点を解決し、**通常物理隣接数**、実占有セル数の順に最大3部屋を試す。外部入口を生成・推定しない。`kind: recommended-room, externalEntrance: false` を保持し警告する。部屋名が「入口」でも開始候補を強制しない。

各Templateで最大8対象、全体64候補試行。主要目的は1件、副次目的は最大2件。副次目的の完了を主要成功に自動追加しない。複雑な対象を支えるEntity／Encounter／Faction／秘密接続がなければ探索へfallbackする。予算停止や不正上流Planをfallback成功で隠さない。

候補ごとに新しいcoreを構築し、失敗時は目的・手掛かり・Event集合を捨てて次候補へ進む。消費Work、試行回数、バックトラック回数は戻さない。キャッシュは完成した物理距離だけで、未完了探索結果は残さない。

## 手掛かり・進行条件・Resolution

主要目的への情報提供案を2経路（GM導入／推奨開始部屋）構築する。どちらもGMが採用する提案であり、手紙・依頼人・NPCの知識を生成したことにはしない。取得条件とGM採用の前提を区別する。探索・場所発見では手掛かりは任意、それ以外の生成目的は対象行動 AND (Clue1 OR Clue2)。

Clue Sourceの契約はroom / entity / encounter / faction / connection / gm-briefing。所在と必要な行為をValidatorで検証する。限定的な `confirmed-fact` は実際の同室観察に対応する参照のみ受理し、それ以外は `gm-proposal` とする。生成器は安全側で提案型を用いる。

条件はpositiveなASTであり、任意文字列の式を実行しない。`always`、`room-visited`、`entity-contacted`、`entity-obtained`、`encounter-resolved`、`clue-acquired`、`objective-completed`、`event-triggered`、`all`、`any`、`gm-adjudication` に限定する。空のAND／ORは両方不正。深度16・1条件512ノード、未知属性、存在しない参照、直接の自己依存を拒否する。

進行条件が正規の情報源であり、グラフの辺は説明用の派生情報。ANDの必須辺、ORの代替辺、導入・関連付けの情報辺を区別する。必須辺はstableなKahn法でDAG検証・順序・深度を算出する。直接の自己依存と必須辺の閉路は、任意Event側でも拒否する。**別経路のあるOR相互参照は拒否しない**。

AND／OR条件を保った単調固定点計算で、GM前提を許す場合／許さない場合の2種類の潜在進行集合を求める。閉じた代替経路だけでは主要目的に到達できず不正となる。成立しない任意Eventだけが孤立していても、主要目的に成立経路があれば区別して扱う。

物理到達性は既存Factionの通常Territory Graphと重み付き距離計算を再利用。通路合流で生じる物理近道を使い、秘密接続を通常経路に混ぜない。主要対象、Clue Source、関連部屋の通常到達性を確認する。部屋訪問やEntity接触は「セッションで完了した」ではなく「構造上実行可能な行為」を表す。

生成Eventはv1では部屋訪問の候補に限定し、ゲーム状態を変更しない。成功Resolutionは主要目的完了だけに依存し、部分達成／失敗／中止にはGM判断を残す。条件が重なる場合は成功を優先し、それ以外はGMが選択する。勢力の支配・所属・外交や世界の歴史を結末に合わせて書き換えない。

`structurally-feasible` と `requires-gm-adjudication` は**主要進行経路**の区分。副次目的や任意提案には別途GM判断が残り得る。戦闘・交渉・技能判定・宝物取得の成功保証ではない。

## 決定性・予算・診断

RNGは `scenario / scenario-generation-v1 / execution-scope-hash / scenario-attempt-N / ...`。Template、開始、主要目的、副次目的のstreamを分離する。scopeは上流executionと安定room keysから求め、入力全体の整合性は別のidentityで検証する。文章の言い換えで構造用乱数を消費しない。候補署名を長いstream segmentにせず、安定した候補番号を使用する。

上流再検証、通常到達性、対象解決、依存評価、最終検証まで同じWork予算へ課金する。外部 `GenerationWorkBudget` とProfileの `maxTotalWorkUnits` の両方が有効。再試行や失敗候補でも返金しない。`AbortSignal` は上流／走査／条件ループで監視する。

| 上限 | 値 |
|---|---:|
| 候補試行 / 開始候補 / Template別対象 | 64 / 3 / 8 |
| 生成主要 / 副次目的 | 1 / 最大2 |
| Validatorの目的 / Clue / Event / 進行node | 16 / 64 / 64 / 256 |
| 条件深度 / 1条件ノード | 16 / 512 |
| Plan / Projection・Markdown / SVG | 8 MiB / 16 MiB / 2 MiB |
| 診断 | 100（超過分は抑制件数） |

バックトラックは既存Profileの上限も適用する。生成時のPlanサイズ超過は `budget-exceeded`、持ち込みPlanの超過は `invalid-input`。同じ有効入力でも探索範囲内で見つからなければ `search-exhausted` であり、不可能と断定しない。予算／中断を伴う停止も不可能性の証明に使わない。

主な診断は `SCENARIO_INVALID_*`、`SCENARIO_OBJECTIVE_DEPENDENCY_CYCLE`、`SCENARIO_REQUIRED_CLUE_MISSING`、`SCENARIO_WORK_BUDGET_EXCEEDED`、`SCENARIO_ATTEMPT_LIMIT`、`SCENARIO_BACKTRACK_LIMIT`、`SCENARIO_CANCELLED`、`SCENARIO_FALLBACK_TEMPLATE_USED`、`SCENARIO_GM_ASSUMPTION_REQUIRED`、`SCENARIO_START_LOCATION_UNDEFINED`。上流エラーは元のコードと停止区分を残す。独立Validatorは再試行を行わず、参照・文章の事実根拠・条件・全Guide・identity・公開Projection・統計を再計算する。

## 情報分離と文書

GM資料には、導入・主要／副次目的・実在の勢力と関係・重要施設とGroup・Clue Sourceと条件・進行・Encounterの状況／Role／構成Entity・全部屋のTheme／支配／接続／Content・終了条件・GM判断事項を掲載する。生成順や部屋Guideの並びを必須探索順とみなさない。

PlayerはGM Projectionを削除編集せず、**独立した公開テンプレートから構築**する。既存出版と共有する `explicitPublicDescription` により、配置単位の `visibility === public` かつ空でない `publicDescription` だけを許可する。Definitionの名前／説明／GM情報にfallbackしない。公開設定のないFaction・Room・生成目的の実名は自動公開しない。

非公開のタイトル、対象種別、名前、ID、数量、秘密通路の存在、非公開要素数、診断、生成上の提案はPlayer入力にしない。非公開要素を変更／追加してもPlayer文書が同じであることをテストする。未公開の主要目的の代わりに具体的な依頼を推測することもないため、現在のBriefingは汎用の探索導入で、GMが公開する目的に従う案内になる。公開人物／勢力がなければその節自体を省略する。

Markdownは文字列生成API。素材のHTML、リンク、見出し、コードフェンス等はliteralにescapeし、元の複数行は ` / ` にする。素材Markdownの装飾を有効化しない。実際のMarkdown Editorと既存出版sanitizerで悪意ある文字列を含む出力を検証済み。DomainはDOMやsanitizerに依存しない。UIでHTML化する場合は既存のsanitizerを通す。

GM／Player Rendererは別々のruntime属性契約を持ち、GM ProjectionをPlayerへcastして渡しても拒否する。既存の保存済みシナリオMarkdownを読み書きしない。後続UIで生成文をEditorへ渡す場合、preview／明示適用、手編集の保護、再生成時の差分確認を設ける必要がある。

## サンプルと再現手順

```sh
node --import tsx scripts/scenario-composer-smoke.ts
node --import tsx scripts/scenario-composer-smoke.ts --gm
node --import tsx scripts/scenario-composer-smoke.ts --player
node --import tsx scripts/scenario-composer-smoke.ts --mermaid
node --import tsx scripts/scenario-composer-smoke.ts --svg
node --import tsx scripts/scenario-composer-smoke.ts --json
node --import tsx scripts/scenario-composer-smoke.ts --ruins
node --import tsx scripts/scenario-composer-smoke.ts --empty
node --import tsx scripts/scenario-composer-benchmark.ts
```

- 廃城（`castle-5`）：3勢力、兵舎・礼拝堂・中央広間・宝物庫・地下牢等8部屋、NPC／Treasure、係争地域、秘密接続を持つ。勢力の目的や巡回状況はfixtureの明示データでありComposerの推測ではない。[GM Markdown](scenario-sample-gm.md)、[Player Briefing](scenario-sample-player.md)、[全Plan JSON](scenario-sample-plan.json)、[進行Mermaid](scenario-progression.mmd)、[デバッグSVG](../images/scenario-debug.svg)。Room GuideはGM文書の「部屋ごとの解説」とPlanの `roomGuides` に含む。
- 地下遺跡（`ruins-0`）：Factionなしの5部屋、Encounterなしの部屋、守護者・祭具・Trap・秘密接続を備える。[GM Markdown](scenario-ruins-gm.md)。
- 空の探索（`empty-0`）：Theme・Faction・Encounter・Entityなしの1部屋で探索fallback。捕虜、報酬、歴史を補完しない。[GM Markdown](scenario-empty-gm.md)。通常通路ありの複数部屋／内容なしもテストする。

スモークはReact／Zustand／IndexedDBなしの新しいprocessで全工程を実行し、独立Validatorと両Markdownを確認する。Recipeをexport/importし、元ライブラリを削除した状態から全上流Plan、Scenario Plan、両Markdownが完全一致する。SVGは既存の部屋実セル・通路図を再利用し、S＝開始、O1＝主要対象、C＝手掛かり候補を部屋へ重ねる。Entity座標は追加しない。SVGをPNGに変換して表示確認も実施した。

## 検証結果

追加 **27 tests**、全体 **1,234 tests成功**。`npm run build`（TypeScript検査とproduction build）、`npm run lint` 成功。

参照／identity／版／文章／条件／Guide／統計／visibilityの改変、未定義NPC・捕虜・外交、全Clue Source、OR代替経路、必須循環、深度・空条件、物理合流の近道、秘密経路分離、GM前提、非公開派生漏洩、悪意あるMarkdown／HTML、最大安全attempt、乱数streamの独立性、共有予算、走査中キャンセル、サイズ上限、draft破棄後の状態と回数上限を確認した。Validatorは合法な別条件を持つPlanも受け入れ、生成器の再実行に依存しない。

小規模独立参照検証は **144ケース**（1〜6部屋、1〜3目的、0〜5Clue）。生成器とは別のAND／OR到達閉包実装と、GM前提あり／なしの潜在進行を比較した。**24ケースの閉じた必須循環を拒否**し、現実の逃げ道があるOR循環を許可し、全ケースが一致した。この範囲を超える全条件構造の完全性を主張するものではない。

固定100シードはPhase 3-08と同じSnapshot構築、`placement-corpus-0`〜`99`、64×64、Work 500,000を使用。Scenario設定を追加してCorpusを簡単にしていない。

| 工程 | 成功数 / 100 |
|---|---:|
| Composition / Graph / Placement | 各100 |
| Routing / Faction / Encounter-Entity | 各70 |
| Scenario / 独立Validator / 両Markdown | 各70 |

Scenario到達入力に対する成功は **70/70（100%）**、全工程は **70/100（70%）**。上流Routingの **budget-exceeded 29件 / search-exhausted 1件** をScenario成功へ含めない。Scenario自身の予算到達は0/70、fallbackは0/70。

Template分布は threat-resolution 24、location-discovery 17、investigation 16、combined 13。このCorpusのContentには取得・接触の適合対象がなく、Factionに依存しないEncounterを用いるため、全Templateの出現率を評価する分布ではない。別fixtureで各種適合性・明示Role・Treasure／NPC・係争を確認する。

## 性能計測

実測環境はNode v26.13.1 / darwin arm64。詳細な各試行・診断・Metricsは [baseline JSON](scenario-performance-baseline.json) に保存する。時刻・経過時間・メモリはPlanに含めない。

### 規模別（各3試行）

Scenarioを上流Routingの失敗から分離するため、独立検証済みの固定line配置を用いる。サイズケースのProfile Work上限は10,000,000。これは100シードCorpusの500,000とは別であり、通常設定で200部屋が成功するという主張ではない。200部屋は50勢力・既存Entity上限500 Group内（必須400＋任意100）。全15/15ケースで生成・独立Validator・Markdownが成功した。

| 部屋 / 勢力 | Composer ms | Validator ms | Projection ms | Markdown ms | Work範囲 | Plan KiB範囲 | GM Markdown KiB範囲 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 / 1 | 4.246 | 3.340 | 0.191 | 0.103 | 2,318–2,402 | 21.4–22.8 | 7.3–7.7 |
| 8 / 2 | 9.694 | 8.828 | 0.310 | 0.158 | 15,719–15,806 | 30.5–32.2 | 15.8–16.2 |
| 32 / 4 | 34.172 | 28.888 | 0.797 | 0.301 | 80,058–80,248 | 65.6–66.3 | 46.1–46.3 |
| 96 / 8 | 98.908 | 87.143 | 3.227 | 0.704 | 348,091–349,413 | 154.8–156.6 | 125.4–125.8 |
| 200 / 50 | 284.308 | 271.723 | 7.719 | 1.263 | 2,121,976–2,167,653 | 312.0–312.9 | 247.1–247.6 |

時間は3試行の中央値。Composerは上流再検証と自身の最終検証を含む。別列の公開Validatorは上流から再検証し直すため、Composerとは別呼び出しの時間。Projection／Markdown列はGMとPlayerの合計。Player Markdownは全サイズで516 bytesであり、非公開規模によって内容を増やさない。

CorpusでScenarioへ到達した70件のComposer中央値は16.135 ms、p95は23.544 ms。成功70件の全上流＋Composerの中央値は82.278 ms、p95は111.348 ms。上流で停止した30件の処理時間はこの成功群の時間集計に含めない。

### Template別比較

同じ廃城fixtureに**明示的なhostile Relation**を持つ有効なFaction Planを固定し、対応するEntity Planを生成し直して比較した。1主要目的、0副次目的のdraftを各Registry候補から直接構成する計測用境界で、公開APIの結果を変えるTemplateオプションではない。全候補で独立Validatorが成功。

| Template | 候補数 | 構築・検証 ms | Work | Clue | 関連Entity | 要素のある部屋 / 8 | GM判断 |
|---|---:|---:|---:|---:|---:|---:|---|
| exploration | 8 | 2.015 | 21,614 | 2 | 0 | 1 | 主要経路は不要 |
| retrieval | 7 | 2.019 | 21,759 | 2 | 1 | 1 | 要 |
| investigation | 14 | 2.023 | 21,820 | 2 | 0 | 1 | 要 |
| contact | 7 | 1.909 | 21,740 | 2 | 1 | 1 | 要 |
| threat-resolution | 7 | 1.953 | 21,716 | 2 | 0 | 1 | 要 |
| faction-intervention | 7 | 2.226 | 21,844 | 2 | 0 | 7 | 要 |
| location-discovery | 8 | 1.651 | 21,614 | 2 | 0 | 1 | 主要経路は不要 |
| secret-discovery | 2 | 2.089 | 21,736 | 2 | 0 | 2 | 要 |
| combined | 8 | 1.611 | 21,614 | 2 | 0 | 1 | 主要経路は不要 |
| rescue-proposal | 0 | 対象外 | — | — | — | — | 捕虜・拘束状態が未定義。通常候補外。GMが前提を設定する将来の提案型。 |
| escort-planning | 0 | 対象外 | — | — | — | — | 護衛対象・移動条件が未定義。通常候補外。 |

時間列は対象解決〜draft〜最終検証で、上流検証を含まない。Work列は上流検証を含み、各Template共通の上流コストは20,635 units。全Templateの主要目的は1件、成功Resolutionは1件を含む4種、最大必須依存深度は1。探索／場所発見／combinedは4辺、他は6辺（情報辺を含む）。複雑な目的はClue2件のORで、個々の必須Clue数は0。

この比較のcombinedはprimary境界を測るため副次目的を付けていない。通常Composerの最大2副次目的、様々な対象、広い関連部屋は別の実用サンプルとCorpusで確認する。介入の部屋coverageが高いのは、Faction参照がその支配／係争部屋に関連するためで、探索順序や物語の品質点ではない。件数、関連参照、Clue冗長性、GM前提を品質の観測値とし、自然言語の面白さの保証には使わない。

### 内部処理の計測境界

32部屋・4勢力の取得型draftを既存関数の境界で1回測定。公開Composerと同じ乱数選択を再演した計測ではない。

| 関数境界でまとめた処理 | ms |
|---|---:|
| upstreamValidationAndFactIndex | 24.021 |
| objectiveTargets | 0.282 |
| normalReachability | 0.047 |
| objectivesCluesAndNarrative | 0.071 |
| progressionGuidesAndStatistics | 0.477 |
| finalValidatorWithoutUpstream | 3.340 |
| projection | 0.770 |
| markdown | 0.296 |

Fact Indexだけ、Template評価だけ、Clueだけ、Room Guideだけの個別wall timeは**未測定**。上流検証＋Fact、Objective/Clue/narrative、進行/Guide/統計の実在する関数境界でまとめて計測した。独立Validator単体列は上流検証を除く内部境界。計測用ClockをDomainへ追加していない。

観測中のprocess全体の累積maxRSSは最大 **553.11 MiB**。KiBをbytesへ変換した値をJSONに保持する。ケース別の独立peakや関数別peakではない。heap差分はGCを含み-12.41〜75.50 MiBで、負数もあり、常駐メモリ量とは異なる。

### 異常系

共有Work予算100では `budget-exceeded`、Work100（うち上流99）、乱数0、候補試行0で停止し、Planを返さない。参照・循環・サイズ不正は通常テストでも分類を確認する。予算を各候補で初期化して成功率を上げる処理はない。


## Phase 3-10 / 3-11への引き継ぎ

Phase 3-10では本APIを上流Generator群の後へ接続し、全成功を確認してから適用する。Scenario再試行は `attemptIndex` を増やし、同一の共有Work予算を渡す。実在の事実が不足する場合は探索fallbackを許容し、より豊富な目的が必要ならEntity／Faction／Composition設定へ戻す。構造不成立と単なる探索停止を区別して上流再試行を決める。100シードの残30件はRouting課題であり、Scenario側から通路を修正しない。

Document適用時はRoom key → Room instance ID、edgeKey → Connection ID、Faction key → Faction instance ID、Encounter key → Encounter instance ID、Entity key → Entity instance IDの対応表を**適用トランザクション内で一度構築**し、Planの全参照を変換する。Definition IDとInstance IDを混同しない。既存Definitionを再読込せずRecipe Snapshotから既存のSnapshot生成関数を使う。適用前に全Planを再検証し、原子操作／Undo対象を後続工程で設計する。本工程は永続IDや外部入口を作成しない。

Phase 3-11ではScenarioのpreview、GM前提の明示、Player Projectionの独立確認、公開目標の編集契約、手編集済みMarkdownの保護が必要。生成物を保存済みシナリオへ黙って上書きしない。公開対象を増やす場合はInstanceの公開metadataと専用Projectionを設計し、非公開タイトルや件数から派生しないという不変条件を保つ。

既知の範囲は、組み込みTemplate／固定既定値、最大副次目的2件、提案型の固定2情報源、部屋訪問Event、positive条件のみ。Rescue／Escortの状態モデル、条件のNOT／排他・時間制約、セッション状態機械、固有NPC生成、戦闘バランス、自然言語による世界設定の整合検証、Template Editor、UI／永続化／自動出版連携は未実装。自由記述の設定文同士の矛盾は解決しない。将来の構造・重み・文言変更は再現性に関わるため、Generation VersionとRecipe側の契約を併せて管理する。
