# Content PackのImport

## ダウンロードして既存Libraryに登録する

1. メインエディタの「自動生成」から「標準Library・Content Packをダウンロード」を開きます。
2. Core Fantasy Libraryの素材と、使いたいテーマ別Packの素材をダウンロードします。Core単体で生成する場合はCoreのDungeon ThemeとProfileも取得します。
3. 開いている管理画面に編集中のデータがある場合は先に保存します。
4. メインエディタの各管理画面で「Import JSON」からファイルを指定します。下表の順に共通素材とテーマ別素材を入れます。
5. 自動生成画面で同じPackのDungeon ThemeとGeneration Profileを選び、事前検証を実行します。入力診断を確認し、「生成開始」で生成します。
6. 地図と必要な内容を確認し、「この候補を新規保存」から「編集画面で開く」に進みます。

| 順番 | ファイル | メインエディタで開く画面 |
| ---: | --- | --- |
| 1 | `pieces/` の個別JSON | ピースエディタ。1ファイルずつ読み込み |
| 2 | `contents.json` | コンテンツ |
| 3 | `room-themes.json` | Room Theme管理 |
| 4 | `factions.json` | Faction管理。ファイルのあるPackのみ |
| 5 | `encounters.json` | Encounter管理。ファイルのあるPackのみ |
| 6 | `dungeon-themes.json` | テーマ管理 |
| 7 | `profiles.json` | 生成設定 |

Room ThemeとEncounterは互いを参照し、Encounterの適用条件はDungeon Themeも参照します。Importは個別スキーマを先に検証し、参照先の登録まで一部の参照が未解決と表示される場合があります。全部登録した後、ProfileとDungeon Themeの組み合わせで事前検証します。

既存の固定Recipeは「手元のRecipeを選ぶ」から読み込み、事前検証が完了してから「生成開始」を押します。この操作はSnapshotに入っている素材を使います。

## 再Import・ID衝突・途中で停止した場合

- 同じID・同じ内容の定義は既存Importで再利用されます。PieceのImportは同一内容なら登録済み定義を使います。
- 同じIDで内容が異なる場合、Pieceは衝突を表示します。その他のLibraryではスキップまたは新規IDで登録できます。新規IDは他の定義の参照を書き換えません。
- 衝突結果のスキップまたは新規ID発行が1件以上なら、そのままPackのProfileを実行せず、該当IDの登録内容を確認します。元のIDを持つ独自素材を残す場合は、別ブラウザプロファイルで公式データを使うか、対象定義を複製し参照側のIDまで編集します。生成で検出できる参照不足と、たまたま適格な別定義を参照した状態は別です。
- ImportはLibraryごとに確定します。途中で失敗した場合は、登録済みファイルを削除せず、原因を確認して不足分をImportできます。成功したファイルを再Importして再利用件数を確認する方法もあります。
- Profileと素材を自分用に変更するときは、ライブラリで「複製」して保存します。形状や接続口を変えるPieceも複製が必要です。ProfileとDungeon Themeを選び直し、事前検証で編集後の素材を固定した新しいRecipeを作ります。

各形式の詳細は[Content](../content-library.md)、[Piece](../piece-editor.md)、[Dungeon Theme](../dungeon-themes.md)、[Room Theme](../room-themes.md)、[Faction](../factions.md)、[Encounter](../encounter-templates.md)、[ProfileとRecipe](../generation/profiles-and-recipes.md)を参照してください。
