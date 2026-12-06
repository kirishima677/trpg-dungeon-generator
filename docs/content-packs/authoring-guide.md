# Content Packの素材設計と制作

## ID、タグ、依存

配布用のDefinition IDは `fantasy-<系列>-<種別>-<用途>` を使います。系列は `core`、`classic`、`ancient-ruins`、`faction-fortress` です。名前と説明は日本語にでき、名称変更でIDを変える必要はありません。別の内容を配布する場合は新しいIDを割り当て、参照のある定義も確認します。

ConnectorのIDはPiece内、必須構成はRoom Theme内、RoleとEntryはEncounter内、部屋出現規則と隣接規則はProfile内の識別子です。これらは定義への参照や生成済みInstanceのIDとは用途が異なります。Faction定義の活動方針と、生成済みFactionの関係・支配状態は別に扱います。

タグは小文字ASCIIに統一しました。`fantasy` は世界観、系列タグは配布元、`guard`・`wild`・`record`・`trade`・`supply`・`rest`・`relic`・`hazard` は素材検索と部屋の用途を表します。Dungeon ThemeのContent・Room Themeは `filtered` の `anyOf` で自系列とCoreを許可し、Faction・Encounterは自系列を許可します。Room Themeは適合するPieceと用途に合った素材・遭遇を明示IDで選び、Profileは同系列の部屋を出現規則で選びます。Encounterの決定には部屋・Dungeon Theme・接続数・支配状態・Roleの条件も使います。ローカルのResolverではタグを大小文字を区別して比較し、除外を優先します。

旧Ruined Templeと旧Faction Fortressには、`dungeon-composition`、`patrol`、`content-monster` など、同じIDで定義が異なる素材があります。旧Recipeは従来どおり独立して再現できます。新しいPackは両サンプルのPiece形状2点をCoreの新しいIDで再利用し、その他の素材は新しい定義を用意しました。旧Profileを編集目的で使う場合は、Ancient RuinsまたはFortressの対応する新ProfileとDungeon Themeから始めると参照が揃います。

## 既存形式と保存契約

| Library | 形式・主な上限 | 参照と保存 |
| --- | --- | --- |
| Piece | `trpg-dungeon-piece` 1.0.0、単体JSON 1 MB、最大16×16セル | 外周Connectorと床連結を正規化で検証。既存形状の変更は複製して新ID |
| Content | 単体／Library JSON 1.0.0、10 MiB・1,000件 | 定義参照にはIDとContent種別を使用。任意属性はデータとして保持 |
| Room Theme | 単体／Library JSON 1.0.0、10 MiB・500件 | PieceとContentとEncounterを選択。必須Contentの種別と適格性を検証 |
| Dungeon Theme | 単体／Library JSON 1.0.0、10 MiB・500件 | Piece、Room Theme、Faction、Encounter、種別ごとのContentを選択 |
| Faction | 単体／Library JSON 1.0.0、10 MiB・500件 | Monster・NPC、Room Theme、Encounterを選択。関係はInstance側で評価 |
| Encounter | 単体／Library JSON 1.0.0、10 MiB・500件 | Dungeon ThemeとRoom Themeへの適用条件、Role、Entryの参照を保持 |
| Profile | 単体／Library JSON 1.0.0、10 MiB・500件 | Room Theme規則、重み、制約。組み込みProfileの予約IDは利用不可 |
| Recipe・Snapshot | 1.0.0、32 MiB・20 MiB | Normalizer、版とFingerprintを検証。シードと当時のLibraryを復元 |

定義系Libraryは既存Normalizerで日時をUTC ISO形式として検査し、更新時は更新日時を保存競合の検出に使います。Importは各Library内のトランザクションで確定し、既存の同一性判定と更新通知を使います。各編集画面の既存保護と、衝突時の制約は[Import手順](import-guide.md)を参照してください。

## 制作して再検証する

1. 既存Editorから新しいIDのPiece・内容・テーマを作ります。狭い部屋のConnector数、分岐用Pieceの接続口、回転後の外周と占有セルを確認します。
2. 部屋の用途ごとに候補を絞り、必要な備品だけ必須にします。役割が任意の場合、そのRoleに依存するEncounter Entryも任意にします。GM用の情報は公開説明から分けます。
3. 既存の各Export形式で書き出し、新しい空のLibraryに登録します。対応するProfileとDungeon Themeで `prepareGeneration` を実行し、既存 `buildRecipeExport` でRecipeを出力します。
4. `generateDungeonCandidate` の成功を確認し、独立ValidatorでPlanを検証します。既存 `buildGenerationPreview` のPlayer投影でSVGを保存します。配布SVGの再現テストは固定時計と [PackテストのID生成](../../tests/fixtures/contentPackFixture.ts)を使います。
5. 既存テストと品質ゲートでImport、再生成、複数Packの共存、保存、公開用の分離を確認します。追加のPackのSeed観測では、試行するSeedを先に固定します。
