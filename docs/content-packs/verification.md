# Phase 4-03 実生成・素材検証

開始点はPhase 4-01/02をマージした `origin/master` の `2482254` です。[開始点のGitHub CI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/47645817845) は成功しました。前工程の初回利用者による操作観察、モバイル実機、Safari／Firefoxの確認は未実施です。本工程では利用者への評価とは別に、Chromiumで配布から新規Documentまでの操作を検証しました。

## Import、参照と再現

[配布物のNodeテスト](../../tests/contentPacks.test.ts)では、既存ParserとRepositoryを使って空のIndexedDBに素材を登録します。Pieceは既存の構造検証にかけ、配布JSONの重複キーも確認します。Core単体およびCoreと対象Packの組み合わせで、配布Recipeと登録済みProfileから作ったRecipeが一致しました。

- 4件の固定Recipeを再実行し、PlanとReportの一致、独立Validatorの成功、通常接続の連結性、確定した通路、目的と手掛かりを確認しました。各候補を既存Repositoryで新規保存できました。
- 同一素材の再Importで既存定義を再利用しました。異なるContentの衝突ではスキップと新規ID登録を確認し、元IDの定義が保持されました。異なるPieceは衝突として拒否されました。
- 全Pack登録後に全7 Profileを準備・生成し、同系列の部屋・勢力・Encounterと、同系列またはCoreのEntityが選ばれました。Coreの16 Pieceと全84 Contentには、いずれかのRoom Themeで適格となる組み合わせがあります。未解決の必須内容や、異なるPackへの意図しない参照は確認されませんでした。
- CoreのProfileを複製し4部屋に編集して、新しいRecipeから生成しました。元Profileと同梱Recipeは引き続き再現できました。
- 各配布SVGは既存Player投影の出力と一致しました。EntityのGMメモ、非公開の勢力名、内部Document ID、秘密接続の描画を含まないことを確認しました。
- [本番Chromium試験](../../e2e/contentPacks.spec.ts)では配布ページからCoreとFortressのファイルを取得し、7種類の管理画面でImportしました。Fortress用ProfileとThemeで新しいRecipeを作成し、実Workerで生成し、新規保存後に編集画面で開きました。

### 固定Recipeの結果

| Profile | 部屋 | 接続 | 通路セル | 勢力 | Encounter | Entity群 | 目的・手掛かり | Work |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Core Fantasy Exploration | 5 | 4 | 15 | 0 | 0 | 4 | 3・2 | 89,561 |
| Classic Dungeon Small | 6 | 5 | 44 | 0 | 4 | 10 | 3・2 | 281,096 |
| Ancient Ruins Small | 5 | 4 | 14 | 0 | 5 | 15 | 3・2 | 295,160 |
| Fortress Rival Factions | 7 | 7 | 28 | 3 | 7 | 25 | 3・2 | 490,923 |

固定シード、Player用地図、Profile・Recipeのダウンロードは[配布一覧](README.md)を参照してください。応用設定のAncient Ruins Explorationでも2勢力・秘密接続1本を確認しました。Fortressは未支配区画を許容したうえで3勢力を選ぶProfileとしています。

### 複数Seedでの観測

全Packを同じLibraryに登録し、上表の各代表Profileで `phase403-<系列>-<Profile末尾>-00` から `-11` まで連続した12 Seedを事前に定め、全48件を実行しました。Node 26.13.1のローカル環境で、事前検証はLibrary読取り・Snapshot正規化・候補解決を含み、生成はApplicationの生成からDocument検証までを含みます。時刻には揺らぎがあるため、端末性能の基準にはしません。

| Profile | 成功／失敗 | 部屋／回 | 平均事前検証 | 平均生成 | 平均Work | 最大Work |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Core Fantasy Exploration | 12／0 | 5 | 19 ms | 101 ms | 133,889 | 577,338 |
| Classic Dungeon Small | 12／0 | 6 | 19 ms | 118 ms | 368,009 | 441,362 |
| Ancient Ruins Small | 12／0 | 5 | 18 ms | 114 ms | 319,332 | 419,787 |
| Fortress Rival Factions | 12／0 | 7 | 20 ms | 165 ms | 585,286 | 621,156 |

失敗工程はこの48件では観測されませんでした。別Seed・編集後の条件での成功は、個別の生成で確認してください。

| Profile | 事前検証候補のPiece／Room Theme／Content／Faction／Encounter | 出現した異なるPiece／Room Theme／Faction／Encounter |
| --- | --- | --- |
| Core Fantasy Exploration | 12／7／47／0／0 | 10／7／0／0 |
| Classic Dungeon Small | 11／6／57／0／7 | 10／6／0／7 |
| Ancient Ruins Small | 9／6／51／0／7 | 9／6／0／7 |
| Fortress Rival Factions | 13／7／50／4／7 | 11／7／4／7 |

| Profile | Monster | Treasure | Trap | Object | NPC | Event |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Core Fantasy Exploration | 0 | 0 | 0 | 52 | 0 | 7 |
| Classic Dungeon Small | 21 | 11 | 11 | 40 | 28 | 41 |
| Ancient Ruins Small | 17 | 21 | 12 | 68 | 13 | 19 |
| Fortress Rival Factions | 8 | 20 | 15 | 151 | 41 | 36 |

上表のEntityはグループ単位です。Coreは探索用の物品と出来事を主に選びます。Classicでは1回あたり6種の部屋を各1件使い、Ancientでは前室・記録室・聖堂が各12回現れました。PieceではAncientの「屈曲した遺跡区画」が33／60件、Fortressの「小門衛所」が59／84件でした。Fortressでは4種類の勢力とRole付きの「巡回者と訪問者」8件が現れ、係争区画は観測されませんでした。検証済みの部屋・通路・参照に加え、Pieceの見た目の多様性と勢力同士の緊張が卓でどう伝わるかは人間による受入で確認します。

## 容量と境界

配布追加はファイル47件、769,604 Bです。素材・Profileの単独ファイルで最大はFortressのRoom Themeの36,249 Bでした。

| Pack | 固定Recipe配布ファイル | 最小構成Snapshot | 全Pack登録時Snapshot | 全Pack登録時の整形Recipe出力 |
| --- | ---: | ---: | ---: | ---: |
| Core Fantasy Library | 65,380 B | 64,817 B | 188,679 B | 344,882 B |
| Classic Dungeon | 99,823 B | 99,263 B | 188,706 B | 344,981 B |
| Ancient Ruins | 107,268 B | 106,690 B | 189,275 B | 345,811 B |
| Faction Fortress | 114,435 B | 113,846 B | 189,545 B | 346,220 B |

Snapshotは既存Canonical UTF-8の計測値です。固定Recipeの静的ファイルはコンパクトなJSON、既存画面の出力はインデント付きです。全Packを登録すると、選んだテーマの候補集合へ入らない素材もSnapshotに固定されます。同じSeedでも新しいRecipeのFingerprintと配置が変わることを確認しました。対象の上限はSnapshot 20 MiB、Recipe・Worker通信32 MiBです。

Workspace JSのVite表示値はgzipで70.25 kBから70.30 kB、アプリ入口のJSは約63.1 kBです。Workerのファイルハッシュは同じでした。配布ページと素材は静的リンクで取得し、本番ブラウザで初期表示時のPack通信が0件であることを確認しました。

変更はLevel 1です。製品コードは生成画面への配布リンクのみで、既存のRepository、Generator、保存と公開投影を使います。既存 `analyze:complexity` のAdjusted CCはProduction 7,820、Application 195、Repository 138、Generator 2,877、Tooling 1,184でした。すべて開始時の値と一致しました。新しい保存や公開の設計判断がないためADRは該当しません。

## 人間による受入と次工程

初回利用者が各Importを迷わず行えるか、部屋・遭遇と配置の内容が遊ぶ卓に合うかを確認します。GMの編集が必要な箇所はプレイ前に見直してください。Pieceの個別登録にかかる手間、係争の頻度、実機での使い方はPhase 4-04へ引き継ぎます。
