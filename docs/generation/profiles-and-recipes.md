# Phase 3-02：Generation Profile・Recipe

2026-11-28。自動生成の設定管理、入力固定、事前検証、Recipeによる入力復元を追加した。
部屋構成・接続グラフ・物理配置・通路・勢力領域・Encounter・Entityを生成するアルゴリズムは含まない。

2026-11-29追記：部屋構成は[Phase 3-03](room-composition.md)で実装した。重み0のrequired隣接先と、任意sourceの条件付き衝突について、前段の候補・事前検証を整合させた。詳細と監査結果は同資料を参照。

## 操作

自動生成画面で試せるRecipe、編集用ProfileのJSON、固定シードは[テンプレートガイド](template-guide.md)を参照してください。

1. メイン画面の「生成設定」から専用ウィンドウを開く。同じ名前のウィンドウは再利用する。
2. 新規作成、または「標準設定から作成」でテンプレートを複製する。
3. 基本設定で名称・タグ・部屋数・構造の好み・生成工程の有効／無効を編集する。
4. 詳細設定の項目を切り替えて、出現数・隣接・重み・回転・配置・通路・探索上限を編集する。
5. 「入力の確認・Recipe」でDungeon Themeとシードを選び、「事前検証・Recipe作成」を実行する。
6. 固定した実効設定、候補数、必須部屋数、未解決参照、警告、未評価項目、入力サイズを確認する。
7. 「Recipe JSONを出力」でGM用の入力を保存する。「Recipe JSONを読み込む」で現在のライブラリに依存せず再確認できる。

未保存の編集内容でもプレビューできる。入力欄の空のシードは未指定とし、自動生成する。
直接APIへ渡した明示的な空文字列はPhase 3-01と同じ入力エラーになる。
数字を入力中の空欄、`-`、未完成の指数などは編集画面に保持し、保存・プレビューを無効にする。
任意の上限は空欄で省略できる。無効にした工程の設定値は消さず、構造検証の対象にする。

参照欄にはID・名称・Content種別を表示する。ライブラリ検索は先頭50件ずつ表示し、直接IDを入力して未解決参照を保持することもできる。
重み未指定は既定値、0は任意抽選からの除外。選択ポリシーで除外した素材を重みで復活させない。
重みから実際の生成結果の出現頻度を保証する表示は行わない。

Profile一覧は名称・概要・タグを検索し、タグで絞り込み、50件ずつ表示する。
保存済み単体、複数選択、検索結果、全体のJSON出力を提供する。
Importは全件検証後に同じ内容の再利用／異なる内容のスキップ／新規IDでの登録を選択する。
既存の共有編集フックを使い、未保存変更の保存・破棄・キャンセル、保存失敗時の保持、更新日時による競合拒否、BroadcastChannelとフォーカス時の再取得を維持する。

## 責務と依存関係

| 概念 | 保持する情報 |
| --- | --- |
| Dungeon Theme | 世界観と使用してよい素材の選択方針 |
| Generation Profile | 再利用する生成条件。シードや配置済みオブジェクトを含まない |
| Generation Request | Profile ID、任意のDungeon Theme ID・シード、限定的な上書き |
| Input Snapshot | Profile全体、実効設定、選択したDungeon Theme、5ライブラリ全体の固定した定義 |
| Generation Recipe | Snapshot、正規化シード、Fingerprint、乱数・生成基盤のバージョン、参照元ID |
| Generation Context | Recipe、実効設定、読み取り専用Catalog、候補、診断、乱数ストリームファクトリー |

Domainは`src/model/generation`、入力取得を調整するApplicationは`src/application/generation`、IndexedDBアダプターは`src/repository`、画面は`src/components/generation`に配置した。
ContextにRepository、React、Zustand、現在のエディタ状態は含めない。
ContextそのものをJSONにしない。交換形式はRecipeとする。

```ts
const result = await prepareGeneration({
  generationProfileId: profileId,
  dungeonThemeId: themeId, // 省略すると全ライブラリから候補を解決
  seed: 'castle-001',
  overrides: { roomCount: { min: 10, max: 15 } },
}, generationInputReader);

if (result.status === 'ready') {
  const data = await buildRecipeExport(result.context.recipe);
  const imported = await parseRecipeJson(JSON.stringify(data));
  const restored = await buildGenerationContext(imported); // DB取得なし
}
```

`prepareGeneration`は保存済みまたは標準Profileを読み取る。画面のプレビューでは、独立した編集Profileを注入したReaderを利用する。
未保存Profileの日時は、その編集項目を開いている間は固定する。保存済みProfileの日時は保持する。
Recipeは元のProfile IDが削除された後も利用できる。

Requestの上書きは`roomCount`、`maxMapWidthCells`、`maxMapHeightCells`、`factionEnabled`、`encounterEnabled`、`optionalContentEnabled`だけを許可する。
任意の再帰マージは行わない。Profile自体を変更せず、実効設定に同じ構造検証を適用する。
Snapshotの復元時にも、Profileから許可された上書きだけで導ける実効設定であることを確認する。

## 保存と互換性

IndexedDB v7で`generationProfiles: id, name, updatedAt, *tags`だけを追加した。
既存8テーブルのデータ更新処理はない。v1〜v6から最新DBへの移行を自動テストする。
`DungeonDocument`とプロジェクトJSONは1.7.0のまま。Recipe専用テーブルは作らない。
Entity Origin、Connection、手動配置、ルーティング、Undo / Redo、テーマ・勢力・Encounterの手動適用を変更しない。
Player出版・印刷・ZIP、Complete PackageにもRecipeやシードを自動追加しない。

Profileの弱い外部参照は保存できる。保存可能性とContext構築可能性を分ける。
Profile削除でダンジョンや既存Recipeは削除しない。
Profileの複製では外部参照を保持し、Profile IDとRoom Theme規則・隣接規則の内部IDを再発行する。
衝突Importの新規ID発行は外側のProfile IDを変更する。内部規則IDはそのProfile内に閉じているため維持する。
日時と集合順序を除く内容が同じID・同じ内容の判定対象となる。

標準4設定は固定ID・固定日時の読み取り専用定義で、DBへの保存・削除・同じIDのImportを拒否する。
UIは編集可能なユーザー定義へ複製する。APIは標準IDを直接指定でき、その内容もSnapshotへ固定する。

| 標準設定 | 部屋数 | 構造 | 最大次数 | 追加接続 | Faction |
| --- | --- | --- | --- | --- | --- |
| Small Linear Dungeon | 5〜8 | linear | 3 | 0 | 無効 |
| Standard Branching Dungeon | 10〜20 | branching | 4 | 0〜2 | 1〜2 |
| Complex Dungeon | 20〜40 | mixed | 4 | 2〜5 | 2〜4 |
| Large Faction Dungeon | 40〜80 | mixed | 5 | 3〜8 | 3〜5 |

## 設定と事前検証

| 項目 | 意味・今回の評価 |
| --- | --- |
| scale | 正の部屋数範囲、通路を含むマップ幅・高さ、任意の部屋床セル総数上限 |
| topology | 連結性、次数、追加接続数、接続種別重み。構造・分岐・行き止まりの好みはソフト制約 |
| roomComposition | Room Themeの最小／最大出現数、既定・個別重み、未設定部屋の明示的許可、隣接規則 |
| placement | Pieceの既定・個別重み、許可回転とRoom Themeの構造条件の共通部分、間隔、配置の好み |
| routing | 合流の許可、接続単位の通路長上限、共有を除く通路セル総数上限、短い経路の好みを固定 |
| factions | 有効化、異なる定義による勢力数、重み、未支配・係争の許可、領域の好み |
| encounters | 有効化、部屋ごとの確率、対象部屋の個数、総数上限、重み、同じ部屋でのTemplate再利用 |
| contents | Room Theme必須構成の維持、任意追加の有効化、6種別ごとの確率・グループ数・数量・重み・再利用 |
| limits | 全体／各工程の試行回数、巻き戻し回数、Entity総数、処理単位数 |

Room Theme、Piece、Content、Faction、Encounterの候補解決は既存Resolverを再利用する。
適格性を先に評価し、次に重みを適用する。各実際の候補集合の合計重みはPhase 3-01と同じ2^32以内。
未設定部屋は`kind: 'unthemed'`、テーマありの部屋は`kind: 'themed'`で表し、予約Theme IDには置き換えない。

必須部屋の合計が元の最小部屋数を超える場合、最大部屋数以下なら実効最小値を引き上げる。
合計が最大部屋数を超える場合はエラー。重み0でも必須出現数は残し、追加抽選には使用しない。
出現数上限によって部屋数範囲の一部だけが可能な場合は警告する。範囲全体が不可能なら準備を止める。

必須Room Themeが未解決・除外済み・適格Pieceなし・必須Contentを解決不能／条件と衝突する場合はエラー。
同じ問題が任意のRoom Themeにある場合は警告して候補から除く。
任意重みの参照切れは警告。重み0や任意追加の無効化によって、Room ThemeやEncounterの必須構成は省略しない。

グラフは自己辺・多重辺のない無向単純グラフを前提とし、通常接続の連結性を必須とする。
各部屋数Nについて辺数の必要下限`N - 1 + additional.min`が完全グラフと次数の上限を満たすか検証する。
3部屋以上・最大次数1、追加接続数の過大、複数部屋・通常接続重み0などの明らかな矛盾を拒否する。
secretは追加の近道だけに使用する設定で、連結骨格の代わりに数えない。
追加接続数・部屋数の範囲の一部が不適格な場合は、黙って変更せず警告する。
この必要条件を満たしても、接続口を持つ物理配置の成立は保証しない。

required隣接は方向ありで、各source部屋に別のtarget部屋が少なくとも1つ隣接することを要求する。
forbiddenは対称。preferred／discouragedは好みである。
同じ組へのrequired／forbiddenの衝突、必須sourceの隣接先不足、同テーマ必須隣接で2部屋を確保できない場合、必要な異なる隣接先が次数上限を超える場合を検出する。
sourceが任意で実際の出現が未確定の場合、その存在を仮定して不可能とはしない。
複雑な隣接規則の同時成立を解く汎用ソルバーは追加しない。

Factionは同じ定義から複数勢力を暗黙に作らず、正の重みを持つ異なる候補数が最小要求数を満たすか確認する。
Faction Resolverによる構成員・推奨Room Themeの候補不足は警告する。領域の成立は未評価。
Faction無効時は候補を返さず、後続工程で勢力数0・全室未支配として扱う。無効時の設定値は保存する。

EncounterはDungeon Themeの候補と適用条件、および単体Resolverで静的に解決できる必須Entryを確認する。
同じ部屋でTemplateを再利用しない場合の候補数不足を確認する。
実際の部屋に依存するRoom Theme、床面積、正常接続数、Role Binding、支配状態、勢力間関係はまだ評価しない。
`staticResolution.evaluated`はfalseのまま。任意Contentの候補も部屋候補ごとに保持する。

部屋の間隔は占有床セル間のマンハッタン距離による条件を固定する。0は重なりのみ禁止、1は辺の隣接も禁止。
通路長は接続ごと、総通路セル数はネットワーク内の共有セルを1回数える意味を持つが、今回の既存ルーティングへ自動適用はしない。
部屋床セル総数には通路や外接矩形の空白を含めない。

## 制限

仕様書の上限案より、既存の永続化・描画の上限を優先した。
特にEntity総数は既存の500件を使用し、2000件へ拡張しない。数量とEntityグループ数は区別する。

| 対象 | 上限 |
| --- | --- |
| 部屋数 | 1〜200 |
| マップ各辺・面積 | 512セル・262,144セル |
| 最大次数 | 1〜199 |
| 追加接続数 | 0〜19,701。実際は部屋数・次数の必要条件も検証 |
| 回転 | 0 / 90 / 180 / 270度、非空・重複不可 |
| 部屋の間隔 | 0〜512セル |
| 接続ごとの通路長・総通路セル | 4,096・16,384（省略可） |
| Factionインスタンス | 0〜50 |
| Encounter | 部屋ごと1〜20、総数200以下 |
| 任意Content | 部屋・種別ごとのグループ数1〜50、数量1〜1,000,000 |
| 個別・合計重み | 非負整数、2^32以下 |
| Room Theme規則・隣接規則 | それぞれ200件 |
| 各Definition重みリスト | 500件 |
| Profile・一括JSON | 512 KiB・10 MiB／500件 |
| Snapshot | 正規化前と後のcanonical UTF-8が20 MiB以下 |
| Snapshotライブラリ件数 | Piece 1,000（組み込みを含む）、Content 2,000、Room Theme／Faction／Encounter 各500 |
| Recipe JSON | 32 MiB以下。整形後の出力サイズも確認 |
| Canonical処理 | 深さ64、走査2,000,000要素、UTF-8出力32 MiB |

Profileの日時、名称、タグ、参照ID、Markdown、各素材定義は既存モデルまたはProfileの制限を通す。
ライブラリ件数は読み取りトランザクション内で先に確認する。超過した素材を切り捨てない。

| 探索上限 | 既定値 | 設定可能な最大値 |
| --- | --- | --- |
| 全体試行 | 10 | 100 |
| 部屋構成 | 100 | 10,000 |
| グラフ | 200 | 10,000 |
| 配置 | 10,000 | 1,000,000 |
| 巻き戻し | 5,000 | 1,000,000 |
| 通路 | 5,000 | 100,000 |
| 勢力 | 500 | 100,000 |
| Encounter | 1,000 | 100,000 |
| Entity総数 | 500 | 500 |
| 処理単位数 | 100,000 | 10,000,000 |

すべて正の整数。CPU実行時間を決定性の条件にしない。
探索回数や処理単位をどの操作で消費するかは後続アルゴリズムで定義する。今回これらの探索を実行する機能はない。
確定後の部屋別Entity数や総数の成立も後続工程で確認し、数量を勝手に減らさない。

## Snapshotと再現性

Profile、選択したDungeon Theme、Piece／Content／Room Theme／Faction／Encounter全体を1つの読み取りトランザクションで取得する。
他のDungeon Theme一覧全体は含めず、選択した定義だけを含める。
組み込みPieceと標準Profileはバージョンだけに依存せず、実際の内容を含める。
入力取得後にDBへ再取得を要求しない。

正規化で新しいオブジェクトを作り、再帰的にfreezeする。
CatalogのMapは内部Mapをクロージャーに隠したReadonlyMapファサードで、`set`／`delete`／`clear`を公開しない。
候補・診断も固定し、生成中の可変作業データと分離する。乱数ストリームのインスタンスだけは利用側の作業データとなる。

ライブラリ配列はIDのUTF-16順、タグと選択方針の文字列集合も決定的な順に正規化する。
Profileの重み・規則は識別IDで正規化する。既存Definition内のオブジェクト配列は既存の評価順を維持する。
特にEncounter Entry、Role、関係条件の定義順序を変更しない。
SeedだけをNFC正規化し、他の説明文やIDは既存normalizerの規則に従う。caseやUnicode表現を一律に変換しない。

`generation-canonical-v1`の規則：

- オブジェクトキーはロケールを使わないJavaScriptの文字列比較順。配列順は維持。
- 有限数値を`JSON.stringify`の表現で出力。`-0`は`0`。
- 文字列は`JSON.stringify`のエスケープを使い、日本語・Unicodeを保持。
- オブジェクトのundefinedは省略。配列のundefined・欠損と、ルートundefinedは拒否。
- NaN、Infinity、BigInt、関数、Symbol、循環、Date、Map、通常のJSONでないprototypeを拒否。
- Symbolキー、アクセサー、`__proto__`／`prototype`／`constructor`を拒否。
- 入力は変更しない。共有参照は循環でなければ許可。

Fingerprintは正規化したSnapshot全体のcanonical UTF-8に対するSHA-256の小文字64桁。
Profile・実効設定・Dungeon Theme・全素材の日時・概要・GM情報を含むため、説明だけの変更でも変わる。
Seed、乱数バージョン、生成基盤バージョンはFingerprintの外側に独立して保持する。
署名ではなく整合性確認であり、生成結果の差や真正性を保証しない。

| バージョン | 値 |
| --- | --- |
| Profile JSON／Recipe JSON／Recipe／Snapshot | 各々独立して1.0.0 |
| Random Algorithm | xoshiro128ss-v1 |
| Seed Derivation | seed-derivation-v1 |
| Sampling | sampling-v1 |
| Canonical | generation-canonical-v1 |
| Generator | generation-input-v1-dev |

未対応のRecipe／Snapshot／canonicalスキーマは拒否する。
形式とFingerprintが妥当な未知のRandom／Generatorバージョンは内容確認・再出力できるが、Contextを構築しない。
Recipe Importはサイズ、重複JSONキー、構文、種別、スキーマ、Snapshot、Fingerprint、バージョンを検証する。
参照元IDとSnapshotのIDも一致を要求する。
Importした素材を現在のライブラリへ自動登録しない。

Contextの準備では乱数語を消費しない。Phase 3-01のファクトリーに確定シードだけを渡す。
ストリームパスにRecipe作成日時やランダムな保存IDを使用しない。
候補の評価順、診断順、バージョンも固定入力として扱う。

## 診断と未評価の範囲

診断は既存`Diagnostic`のseverity／categoryにstage、state、生成用contextを加えたもの。
codeを機械判定に使い、メッセージの文字列解析で分岐しない。
境界例外は`GenerationInputError.code`で識別できる。

| state | 意味 |
| --- | --- |
| INVALID | 構造・参照・互換性などの問題 |
| PROVEN_IMPOSSIBLE | 必須部屋数超過やグラフの必要条件などで不可能 |
| READY_FOR_SEARCH | 既知の事前条件を満たす。生成成功の保証ではない |
| NOT_EVALUATED | 実際の生成探索が必要 |

errorが1つでもあれば`invalid-input`と診断を返し、Contextは返さない。
構造が妥当なRecipeは、事前検証が失敗しても調査用に保持・出力できる。
警告だけなら`ready`を返せる。Repository障害でも不完全なContextは作らない。
画面は前回確認後の編集を検知し、古い結果を最新の検証結果と表示しない。
ライブラリ更新後も既存Recipe／Contextは変更しない。新しい状態は再検証で取得する。

後続工程に引き継ぐもの：

- Phase 3-03：部屋テーマの数量・隣接規則を満たす構成探索。
- Phase 3-04：通常接続の連結性・次数・追加接続・隣接を満たすグラフ。
- Phase 3-05：占有セル、回転、間隔、マップ上限、接続口を満たす配置。
- Phase 3-06：通路の接続単位の長さ、共有セル総数、合流条件。
- Phase 3-07：Faction選択、領域、支配・係争条件。
- Phase 3-08：部屋固有のEncounter適格性・Role・関係、必須／任意Content、Entity上限。
- Phase 3-09以降：正式な生成UI・キャンセル、工程別処理単位の消費、生成結果の検証。
- Phase 3-10：ダンジョン全体の再現性、保存・Complete PackageへのRecipe収録方針。

## 検証と性能

`npm run build`、`npm run lint`、`npm test`、`git diff --check`を使用する。
自動テストは既存882件に114件を追加（全996件）。
設定・上限・弱い参照・グラフ・隣接・無効工程・合計重み・不変性・canonical固定値・Fingerprint・バージョン・CAS・原子Import・移行・React実画面を検証する。
Theme／Profile／Requestから部屋とPieceを固定ストリームで重み付き抽選し、ライブラリ編集・削除後のRecipe復元でも候補順と抽選結果が一致する統合テストを含む。
既存の手動編集、出版・ZIPの回帰テストと、専用ウィンドウの遅延読込境界テストも継続する。

ブラウザでは保存、タグ、数値入力中の保護、詳細規則、未解決必須参照による失敗、未保存変更の破棄、正常なRecipe生成・ダウンロードを確認した。
ダウンロードしたJSONは別処理で読み取り、SnapshotのSHA-256一致を確認した。直接開いた検証タブでは警告・エラーログはなかった。
メイン画面の「生成設定」から専用ウィンドウを開き、再度押しても同じウィンドウを再利用することを確認した。
このポップアップ確認では、ホストのElectron由来の初期化エラー2件（`node:electron/js2c/sandbox_bundle`）を観測したが、アプリ画面の表示・再利用は正常だった。
ブラウザでのファイルアップロードとライブラリの完全削除は実行していない。Import／削除は実画面を描画する自動テストで確認した。
検証用に追加した「Phase 3-02 検証用設定」はブラウザのローカルライブラリに残している。

再計測：`npx tsx --tsconfig tsconfig.app.json scripts/generation-benchmark.ts`。
結果は[performance-baseline.json](performance-baseline.json)。Node 26・macOS arm64、fake-indexeddb、3回の中央値。
実ブラウザのストレージ速度や最大件数・最大バイトをすべて同時に満たす負荷試験ではない。

| ケース | Piece / Content / Room Theme / Faction / Encounter | Profile | Snapshot bytes | Recipe bytes |
| --- | --- | --- | --- | --- |
| 小 | 5 / 6 / 3 / 3 / 3 | 10 | 24,638 | 51,547 |
| 中 | 50 / 200 / 25 / 25 / 25 | 100 | 236,393 | 462,293 |
| 大 | 200 / 1,000 / 100 / 100 / 100 | 500 | 1,015,827 | 1,945,732 |

大ケースはProfile一覧約24ms、保存1ms未満、整合読み取り約7ms、Snapshot正規化約32ms、canonical約10ms、SHA-256約1ms未満、Catalog約0.2ms、事前検証約0.45秒、Recipe出力約55ms、読み込み約68ms。
時間は環境に依存する観測値で、CIの閾値には使わない。
現段階で圧縮・差分Snapshot・Content Addressable Storageは追加しない。最大規模でのUI応答性やWorker化は、後続の正式生成UIで実測して判断する。

## Phase 3.5-04: 内部の責務分離

`preflightGeneration`と既存のtype import入口を維持したまま、材料・部屋候補・隣接/Graph/床面積・勢力/Encounter・診断を内部moduleへ分けました。Profile/Recipeの形式、Default/Validation順、候補順、診断codeと順序、0重みと必須Contentの意味は変更していません。実装を読む場合は[順序付き検証ガイド](../architecture/generation/ordered-validation.md)と[ADR-0020](../adr/0020-ordered-independent-validation.md)を参照してください。
