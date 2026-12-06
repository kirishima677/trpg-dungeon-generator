# 標準Library・Content Pack

自動生成画面の「標準Library・Content Packをダウンロード」から、配布版1.0.0のファイルを取得できます。ダンジョンをすぐ試す場合はRecipeを選びます。素材を配置・編集して新しい生成条件を組み立てる場合は、各LibraryとProfileへ登録します。

| Pack | 用途 | Piece | Content | Room Theme | Dungeon Theme | Faction | Encounter | Profile |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Core Fantasy Library | 探索・休息・記録、共通素材 | 16 | 55 | 7 | 1 | 0 | 0 | 1 |
| Classic Dungeon | 地下迷宮の物資・財宝・危険 | 0 | 10 | 6 | 1 | 0 | 7 | 2 |
| Ancient Ruins | 遺跡の刻文・手掛かり・封印 | 0 | 10 | 6 | 1 | 2 | 7 | 2 |
| Faction Fortress | 城塞の警備・交渉・領域争い | 0 | 9 | 7 | 1 | 4 | 7 | 2 |
| 合計 | 各Libraryの追加定義 | 16 | 84 | 26 | 4 | 6 | 21 | 7 |

テーマ別Packで新しいRecipeを作るには、Core Fantasy LibraryのPiece・Content・Room Themeも登録します。これらは共通IDの定義を各Packから参照します。固定Recipeは依存素材をSnapshotに同梱しており、Libraryが空でも実行できます。

| Pack | 編集用Profile | 固定シード | 成果物 |
| --- | --- | --- | --- |
| Core Fantasy Library | Core Fantasy Exploration | `phase403-core-exploration-00` | [Profile](../../public/samples/content-packs/core-fantasy/profiles.json)、[Recipe](../../public/samples/content-packs/core-fantasy/recipe.json)、[Player用地図](../../public/samples/content-packs/core-fantasy/map.svg) |
| Classic Dungeon | Classic Dungeon Small、Classic Dungeon Branching | `phase403-classic-small-00` | [Profile](../../public/samples/content-packs/classic-dungeon/profiles.json)、[Recipe](../../public/samples/content-packs/classic-dungeon/recipe.json)、[Player用地図](../../public/samples/content-packs/classic-dungeon/map.svg) |
| Ancient Ruins | Ancient Ruins Small、Ancient Ruins Exploration | `phase403-ancient-ruins-small-00` | [Profile](../../public/samples/content-packs/ancient-ruins/profiles.json)、[Recipe](../../public/samples/content-packs/ancient-ruins/recipe.json)、[Player用地図](../../public/samples/content-packs/ancient-ruins/map.svg) |
| Faction Fortress | Fortress Patrol、Fortress Rival Factions | `phase403-faction-fortress-rivals-00` | [Profile](../../public/samples/content-packs/faction-fortress/profiles.json)、[Recipe](../../public/samples/content-packs/faction-fortress/recipe.json)、[Player用地図](../../public/samples/content-packs/faction-fortress/map.svg) |

素材はシステムを指定しない汎用ファンタジー向けです。描写、交渉、休息、資源管理を卓に合わせて調整できます。Eventは部屋に関連付ける場面の案です。ルールごとの能力値や戦闘難易度はGMが決めます。素材とRecipeはGM向けで、Playerには公開用の地図や導入文を共有します。

- [Importと利用手順](import-guide.md)
- [素材のID・タグ設計と制作手順](authoring-guide.md)
- [生成・参照・容量の検証記録](verification.md)
- [既存の固定サンプルとテンプレート](../generation/template-guide.md)

記述と地図はこのリポジトリのオリジナル素材です。一部のPieceに既存サンプルの形状を再利用しました。配布には[リポジトリのMIT許諾文](../../public/samples/content-packs/LICENSE.txt)が適用されます。再配布時は著作権表示と許諾文を添付してください。
