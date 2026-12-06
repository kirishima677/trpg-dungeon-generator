# 自動生成テンプレート

生成画面の「サンプル・ダウンロード」から、各サンプルのRecipe読込み、RecipeとProfileの個別ダウンロード、実際の生成結果のPlayer用地図を開けます。

| サンプル | 実行用Recipe | 編集用Profile | 地図 |
| --- | --- | --- | --- |
| Basic Dungeon | [Recipe](../../public/samples/generation/basic/recipe.json) | [Profile](../../public/samples/generation/basic/profile.json) | [Player用SVG](../../public/samples/generation/basic/map.svg) |
| Branching Dungeon | [Recipe](../../public/samples/generation/branching/recipe.json) | [Profile](../../public/samples/generation/branching/profile.json) | [Player用SVG](../../public/samples/generation/branching/map.svg) |
| Ruined Temple | [Recipe](../../public/samples/generation/ruined-temple/recipe.json) | [Profile](../../public/samples/generation/ruined-temple/profile.json) | [Player用SVG](../../public/samples/generation/ruined-temple/map.svg) |
| Faction Fortress | [Recipe](../../public/samples/generation/faction-fortress/recipe.json) | [Profile](../../public/samples/generation/faction-fortress/profile.json) | [Player用SVG](../../public/samples/generation/faction-fortress/map.svg) |

| サンプル | 固定シード | 生成結果 | 消費Work |
| --- | --- | --- | ---: |
| Basic Dungeon | `generation-ui-0` | 7部屋、6接続、標準Pieceのみ | 89,484 |
| Branching Dungeon | `branching-0` | 7部屋、3分岐・1ループ（通常接続） | 119,615 |
| Ruined Temple | `ruins-0` | 5部屋、目的3・手掛かり2・遭遇3 | 77,995 |
| Faction Fortress | `castle-5` | 8部屋、3勢力、支配7部屋・係争1部屋、遭遇7・Entity 22群 | 167,707 |

旧応用サンプルをもとに自分の設定で生成する場合は、Ancient RuinsまたはFaction Fortressの[標準Libraryと新しいProfile](../content-packs/README.md)を使えます。配布済みの旧Recipeは引き続きそのまま実行できます。

## Recipeで再現する

Recipeにはシード、Profile、実効設定、使用する素材のSnapshot、版、Fingerprintが入っています。画面で明示的に読み込んだ後、「生成開始」を押します。ダウンロードしたファイルは「手元のRecipeを選ぶ」から同じ手順で利用できます。読み込んだRecipeの素材は、その生成に使います。現在のライブラリへ素材を登録する操作は別です。

RecipeはGM向けです。秘密接続・私的な設定を含む実行用データをプレイヤーと共有する場合は、Player用の地図・導入文を選んでください。Recipeの入力を直接編集するとFingerprintの検証に失敗する場合があります。設定を編集するときはProfileを使って新しいRecipeを作成します。

## Profileから設定を作る

1. Profile JSONをダウンロードし、「Profileを管理」から `Import JSON` を選びます。
2. 内容を確認して `Importを実行` を押し、ライブラリに追加されたProfileを選びます。
3. 「複製」を押して名前と条件を編集し、新しいProfileとして保存します。
4. 自動生成画面に戻り、保存したProfileを選んで事前検証します。「生成開始」で実行します。

| Profile | 現在のライブラリに必要な素材 |
| --- | --- |
| Basic Dungeon / Branching Dungeon | 組み込みの標準Piece |
| Ruined Temple | Piece `ruins-room`、Dungeon Theme「地下遺跡」、Room Theme `a`・`b`・`c`、Encounter `patrol`、Content 7件 |
| Faction Fortress | Piece `castle-room`、Dungeon Theme「廃城」、Room Theme `entrance`・`guard`・`barracks`・`storage`・`canteen`・`prison`・`treasury`・`chapel`、Faction `faction-def-0`〜`faction-def-2`、Encounter `patrol`、Content 7件 |

応用Profileでは、対応するRecipeの `inputSnapshot` を素材定義の参照元にできます。Content IDは両方とも `content-altar`、`content-monster`、`content-treasure`、`content-trap`、`content-object`、`content-npc`、`content-event` です。応用Profileを素材の異なる環境で使う場合は、素材をライブラリの各管理画面で用意してDungeon Themeを選ぶか、Room Themeルールや重みを自分の定義に合わせて編集します。配布時と同じ結果を確認するには素材を同梱したRecipeを使います。

## 作成・再検証

4件ともリポジトリ内の標準素材または合成Fixtureを使用しています。版はRecipe・Snapshot・Profile JSONが `1.0.0`、生成入力が `generation-input-v1-dev`、Canonicalが `generation-canonical-v1`、乱数が `xoshiro128ss-v1`／`seed-derivation-v1`／`sampling-v1` です。

1. Basicは標準Small Linear Profileの初回設定（32×32マス、500,000 Work）と `DEFAULT_PIECES` を使います。Branchingはそこから7部屋に固定し、Topologyをbranching、追加接続数を1、Work上限を1,000,000にします。
2. Ruined Templeは[統合Fixture](../../tests/fixtures/integratedGenerationFixture.ts)の `integratedRuinsInput`、Faction Fortressは[シナリオFixture](../../tests/fixtures/scenarioFixture.ts)の `ruinedCastleInput` を使います。
3. `settingsOf` で実効設定を揃え、`createGenerationRecipe` と `buildRecipeExport` で固定シードのRecipeを作成します。Profileは `duplicateGenerationProfile` で独立IDを作り、名前を付けて正規化し、`buildProfileExport` で単体JSONにします。
4. `parseRecipeJson` と `buildGenerationContext` で検証し、`generateDungeonCandidate` の成功結果から `buildGenerationPreview` のPlayer用SVGを保存します。配布地図の比較では[配布物のテスト](../../tests/generationSamples.test.ts)と同じ固定IDを使います。

`npm test` の配布物テストで、各ファイルのImport、同じRecipeの再実行、Plan・Reportの一致、独立Validator、保存可能性、Player用地図を確認できます。
