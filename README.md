# TRPGダンジョンエディタ

TRPGのダンジョン自動生成＋編集ツール（MVP実装）

![Editor](docs/images/editor.png)

## 概要

React + TypeScript + Vite で構築した、ブラウザ上で動作するダンジョン編集ツールです。

## 技術監査・自動生成基盤の準備

Phase 2.5で保存・出力時の全体検証、Snapshotの独立コピー、UIに依存しない部屋生成・複合操作、Encounterの診断コード、ライブラリ保存手順を整理しました。保存形式（Dungeon JSON 1.7.0／DB v6）と既存制作機能を維持しています。

- [監査結果・修正・検証・制約](docs/phase-2-5/results.md)
- [現行アーキテクチャと参照整合性](docs/phase-2-5/architecture.md)
- [Generatorから利用できるAPIと使用例](docs/phase-2-5/interfaces.md)
- [前後の性能計測](docs/phase-2-5/performance.md)

Phase 3-10までに、シード付き乱数、生成設定・Recipeによる入力固定／復元、Room Composition、Dungeon Graph、Room Placement、Corridor、Faction & Territory、Encounter & Entity、Scenario Composerと統合生成エンジンを追加しました。生成結果を検証し、編集可能なDungeonDocumentへ変換して、明示的な操作で新規保存できます。Phase 3-11では、実Web Workerを使う専用の自動生成画面を追加しました。

## ダンジョン自動生成画面

エディタの「自動生成」から、設定・事前検証・生成・読み取り専用プレビュー・新規保存を操作できます。現在編集中のダンジョンを維持し、保存後は別ウィンドウのエディタで編集を続けられます。GM／Player表示と出力を分離し、現在と前回の成功候補を比較できます。

初回は「Basic Dungeonを試す」から、追加の素材登録なしで検証済みの7部屋を再現できます。4種類のサンプルでRecipeと編集用Profileを個別にダウンロードできます。

- [標準Library・Content Pack](docs/content-packs/README.md) · 共通素材と地下迷宮・遺跡・城塞を既存Libraryへ登録できます。
- [クイックスタート](docs/generation/quick-start.md)・[テンプレートガイド](docs/generation/template-guide.md)・[設定項目リファレンス](docs/generation/generation-settings-reference.md)
- [使い方・入力固定・公開範囲・保存・実装境界](docs/generation/generation-ui.md)
- [本番ビルドの実Worker・1〜200部屋の描画計測・既知の制限](docs/generation/generation-ui-performance.md)
- ブラウザ検証: `npx playwright install chromium` の後に `npm run test:e2e`

## 構造監査・アーキテクチャ資料

Phase 3.5-01で、Phase 3-11までの全コードベースを監査しました。製品コードや生成アルゴリズムは変更していません。

- [アーキテクチャ索引・コード読解と変更ガイド](docs/architecture/README.md)
- [監査結果・実測規模・Finding・後続リファクタリング計画](docs/audits/phase-3.5/README.md)
- [再実行可能な分析ツール・Golden比較手順](docs/development/codebase-audit-tools.md)

## 継続的品質管理

Phase 3.5-02で専用静的解析、品質ゲート、Source Coverage、CI、ADR、文書検証を整備しました。

- 日常確認: `npm run quality:fast`、PR前: `npm run quality:gate`
- [品質管理・コマンド・導入・移植ガイド](docs/development/quality/README.md)
- [ADR索引](docs/adr/README.md) / [開発規則](AGENTS.md)
- [導入結果・検出能力・比較・制約](docs/audits/phase-3.5/quality-02/README.md)

## Integrated Dungeon Generator

Recipeから全Generatorを順に実行し、失敗原因に応じた再試行と共有予算を管理します。成功済みの上流Planを再利用し、部屋・通路・勢力・Encounter・Entity・Scenarioを含むDungeonDocumentを構築します。生成と保存は別のAPIで、現在編集中のダンジョンを変更しません。

```sh
node --import tsx scripts/integrated-generation-smoke.ts
node --import tsx scripts/integrated-generation-smoke.ts --document > /tmp/generated-dungeon.json
node --import tsx scripts/integrated-generation-smoke.ts --ruins
node --import tsx scripts/integrated-generation-smoke.ts --empty
node --import tsx scripts/integrated-generation-smoke.ts --trace
node --import tsx scripts/integrated-generation-benchmark.ts
```

生成済みの確定通路と任意生成Entityの由来を保持するため、Dungeon JSONは **1.8.0** に更新しました。旧1.0.0〜1.7.0を読み込めます。DBのテーブル構成はv7のままです。
[API・再試行・保存互換性・検証・性能・Phase 3-11への引き継ぎ](docs/generation/integrated-generation.md)と、[エディタへImportできるサンプル](docs/generation/integrated-sample-dungeon.json)を参照してください。

## Scenario Composer

確定済みの部屋・勢力・Encounter・Entityを参照し、主要／副次目的、手掛かり、進行条件、終了条件、全部屋のGuideを構成します。既存の事実とGMへの提案を分け、通常通路上の到達性とAND／OR条件を検証します。GM向けMarkdownと、明示的な公開説明だけを使うプレイヤー向けBriefingを別々に出力できます。

```sh
node --import tsx scripts/scenario-composer-smoke.ts
node --import tsx scripts/scenario-composer-smoke.ts --gm > /tmp/scenario-gm.md
node --import tsx scripts/scenario-composer-smoke.ts --player > /tmp/scenario-player.md
node --import tsx scripts/scenario-composer-smoke.ts --mermaid
node --import tsx scripts/scenario-composer-smoke.ts --ruins
node --import tsx scripts/scenario-composer-smoke.ts --empty
node --import tsx scripts/scenario-composer-benchmark.ts
```

単体Composerは非UIの生成・出力APIです。新規Documentへの適用はIntegrated Dungeon Generatorを利用でき、保存済みシナリオの上書きと正式な生成画面は後続工程です。
[仕様・API・情報分離・検証・性能・後続工程への引き継ぎ](docs/generation/scenario-composer.md)と、[GMサンプル](docs/generation/scenario-sample-gm.md)／[Playerサンプル](docs/generation/scenario-sample-player.md)を参照してください。

## Encounter & Entity Generator

Room Themeの必須Content、Encounter TemplateとFaction Roleに基づくEntity、Kind別の任意Contentを生成します。由来・数量・所属・容量を独立Validatorで検証し、GM用JSON／SVG／部屋レポートを出力できます。正式なDocument適用・永続化・プレイヤー向け出力は後続工程です。

```sh
node --import tsx scripts/encounter-generation-smoke.ts
node --import tsx scripts/encounter-generation-smoke.ts --svg > /tmp/encounter-entities.svg
node --import tsx scripts/encounter-generation-smoke.ts --report
node --import tsx scripts/encounter-generation-benchmark.ts
```

[仕様差分・アルゴリズム・検証・性能測定・後続工程への引き継ぎ](docs/generation/encounter-entity-generation.md)

## Faction & Territory Generator

既存のFaction Definitionから勢力を選び、通常通路ネットワーク上に固有起点・支配領域・未支配／係争地域・勢力境界を生成します。秘密通路を通常の領域連結に含めず、Room Theme適合性と設定を独立Validatorで検証します。正式なDocument適用・Entity生成・プレイヤー向け出力は後続工程です。

```sh
node --import tsx scripts/faction-generation-smoke.ts
node --import tsx scripts/faction-generation-smoke.ts --svg > /tmp/faction-territories.svg
node --import tsx scripts/faction-generation-benchmark.ts
```

[設計・仕様差分・検証・性能測定・Phase 3-08への引き継ぎ](docs/generation/faction-territory-generation.md)

## Corridor Generator

Room Placement Planから、最終Connector割り当てと全論理辺の通路を生成します。既存A*・Geometry・Corridor Networkを再利用し、代替経路、経路解除、再割り当て、有界バックトラック、通路合流と秘密通路の分離に対応します。完成後は実際の方向マスクと開口から通常接続の物理到達性を確認します。

非UIで `npx tsx --tsconfig tsconfig.app.json scripts/corridor-generation-smoke.ts` を実行できます。`--json` / `--svg` はGM専用のデバッグ出力です。
[通路生成のAPI・制約・検証・成功率・性能・後続工程への引き継ぎ](docs/generation/corridor-generation.md)を参照してください。

## Room Placement Generator

Dungeon Graph Planから、各部屋のPiece・回転・整数グリッド座標を決めます。実セルによる衝突・間隔、Connectorの閉塞・距離下限・全体割り当て、空き領域の連結性を確認し、候補と参考割り当てを後続の通路生成へ渡します。

非UIで `npx tsx --tsconfig tsconfig.app.json scripts/room-placement-smoke.ts` を実行できます。`--json` / `--svg` はGM向けデバッグ、`--svg --clearance` は間隔領域も表示します。
[Placement実装メモ・Geometry・探索・検証・性能・引き継ぎ](docs/generation/room-placement.md)を参照してください。

## Dungeon Graph Generator

Room Composition Planから、通常接続で連結した単純無向グラフを生成します。必須・禁止隣接、次数・追加接続数、同一Piece・回転内でのConnector同時割り当て可否を確認し、候補を後続の配置工程へ引き継ぎます。Topology Styleは有界探索の候補順序に反映します。

非UIで `npx tsx --tsconfig tsconfig.app.json scripts/dungeon-graph-smoke.ts` を実行できます。`--json` / `--dot` / `--svg` はGM向けのデバッグ出力です。
[Graph実装メモ・API・性能・後続工程の責務](docs/generation/dungeon-graph.md)を参照してください。

## Room Composition Generator

Generation Contextから、必須出現数・重み・隣接依存・構造上の必要条件を満たす部屋構成Planを生成します。Piece・回転は候補として維持し、有界探索、バックトラック、再試行、共有処理予算、独立したPlan検証に対応します。

今回は非UIの生成工程です。`npx tsx --tsconfig tsconfig.app.json scripts/room-composition-smoke.ts`でRecipeの作成から構成生成・復元まで確認できます。
公開API・乱数パス・予算・検証結果・後続工程への引き継ぎは [Room Composition実装メモ](docs/generation/room-composition.md) を参照してください。

## Generation Profile・Recipe

ツールバーの「生成設定」から、部屋数・構造・Room Theme出現数と隣接・素材の重み・配置／通路条件・勢力・Encounter・任意コンテンツ・探索上限を管理できます。標準4設定の複製、検索・タグ、JSON入出力、保存競合と未保存編集の保護に対応します。

「入力の確認・Recipe」では、Dungeon Themeとシードを選び、ライブラリ全体を固定して事前検証します。GM用Recipe JSONは元のライブラリがなくても入力を復元できます。実際の部屋配置・ダンジョン生成はまだ実行しません。既存ダンジョンJSON・Player出版・ZIPへRecipeは追加しません。

設定・API・制限・再現性・検証結果は [Generation Profile・Recipe実装メモ](docs/generation/profiles-and-recipes.md) を参照してください。

## シード付き乱数・確率処理

`src/model/random`に、UIや保存処理から独立したxoshiro128**、SHA-256によるシード／階層ストリーム導出、状態復元・複製、整数・確率・一様／重み付き抽選・シャッフル・数量・限定ダイス式を用意しています。既存Resolverで候補を抽出した後に利用できます。既存の手動配置や保存形式は変更しません。

[仕様・API・乱数消費・検証結果](docs/random/seeded-random.md)と[性能ベースライン](docs/random/performance-baseline.json)を参照してください。

## 機能

### キャンバス
- SVGによる方眼紙表示
- マウスホイールによる拡大・縮小
- 中ボタンドラッグまたはSpaceキー＋ドラッグでパン操作

### ピース
| 種別 | 説明 |
|------|------|
| 正方形の部屋 (4×4) | 標準的な正方形部屋 |
| 長方形の部屋 (3×6) | 横長の部屋 |
| L字の部屋 | L字形状の部屋 |
| 通路 (4マス) | 長い廊下 |
| 短い通路 (2マス) | 短い廊下 |

各ピースは以下の操作が可能：
- **配置**: サイドバーから選択 → キャンバスにクリック
- **移動**: ドラッグ
- **回転**: R キー または プロパティパネルの回転ボタン
- **削除**: Delete モードまたはプロパティパネルの削除ボタン

### コネクター
各ピースはコネクター（接続口）を持ちます。コネクターには以下の属性があります：
- **方向**: north / south / east / west
- **幅**: グリッドセル単位
- **種類**: open / door / secret / locked

### 手動接続（コネクターシステム MVP）

- ツールバーの 🔗 ボタン、または `C` キーで接続モードへ切り替える
- 異なる部屋の白い接続ポイントを2つクリックして接続を作成する
- ポイントは白が未接続、青が選択中、灰色が接続済み。1ポイントにつき1接続
- 同じポイントの再クリック、`Esc`、キャンセルボタンで始点の選択を解除する
- 新しい接続の種類は通路 / ドア / 階段 / 隠し通路から選択する
- 線を選択して右パネルの「接続を削除」、`Delete` / `Backspace`、または削除モードで線をクリックすると削除する
- 接続の作成・削除、部屋削除に伴う接続削除は Undo / Redo に対応する
- `V` キーで選択モードへ戻り、部屋を移動・回転すると線が追従する

接続は `DungeonDocument.connections` に部屋ID・固定コネクターID・種類を保存します。
接続経路は部屋の現在位置・回転後のコネクター方向から毎回計算し、SVG・経路座標・自動生成通路ピースは保存しません。
手動接続では距離・方向・幅・コネクター種類による制約を設けません。
既存の隣接コネクター候補判定は別用途のロジックとして残しています。

### 直交ルーティング

接続線は水平・垂直線を組み合わせたL字・Z字・折り返し経路で描画します。
始点はコネクターの外向き方向へ伸び、終点は外側から接続口へ入ります。
対向・直角・同方向の全16通りに対応し、部屋の移動・回転やUndo / Redo後も自動で再計算します。
対向する接続口が一直線上にあり、間に障害物がない場合は水平または垂直の1本線になります。

Routing層とRendererは分離しています。経路は保存データに追加せず、既存の接続情報から再生成します。
交差回避・Waypoint・手動経路編集・通路アセット生成は今後の拡張です。
詳細は [直交ルーティング実装メモ](docs/orthogonal-routing.md) を参照してください。

![Orthogonal Routing](docs/images/orthogonal-routing.png)

### 障害物回避ルーティング

- 配置済みの全ピースを、実際の占有セルから障害物として扱う（L字の空き部分は通行可能）
- 既存の直交経路が安全なら再利用し、衝突する場合だけ上下左右4方向のA*で迂回する
- 接続元・接続先の部屋も障害物に含め、接続口の外側の空きセル同士をつなぐ
- 接続対象以外の部屋の追加・移動・回転・削除でも経路を更新する
- 接続口が塞がれている場合や探索上限に達した場合は、接続を保持して赤い警告経路を表示する
- 赤い経路は通行可能な経路ではなく接続関係の表示。線の説明で失敗理由を確認でき、配置を変えると自動復旧する

占有グリッド・経路・探索状態は保存しません。現在の保存形式 `1.7.0` でも既存データの互換性を維持します。
探索範囲とノード数には上限があります。具体値と検証内容は [障害物回避実装メモ](docs/obstacle-routing.md) を参照してください。

![Obstacle Routing](docs/images/obstacle-routing.jpg)

### 動的通路の床・壁描画

- `corridor` 接続を、1グリッドセル幅の床・壁を持つ通路として描画する
- 方向ビットマスクから水平・垂直・曲がり角・接続端部の壁を生成し、接続方向には壁を描かない
- 部屋と同じ40px間隔・色・太さのマス目を描画し、選択中や共有区間でも維持する
- 部屋側の接続口も開口し、1セル通路・隣接部屋の直接接続に対応する
- 床セルから生成元Connectionを選択し、経路全体を強調表示できる
- `door` / `stairs` は従来の線表示、`secret` は紫の破線表示を維持する
- 経路探索失敗時は通路を描かず赤い警告線を表示し、配置変更で復旧する

通路はConnection単位で生成した後、通常通路同士の同一セルを集約します。
生成セル・ビットマスク・床や壁の形状をPieceや保存データへ追加せず、読み込み後に再生成します。
手動配置の通路Pieceは従来どおり保存・編集できます。
展開は1接続4,096セル・全体16,384セルを上限とし、超過時は線表示へ戻します。
詳細は [動的通路描画実装メモ](docs/dynamic-corridors.md) を参照してください。

![Dynamic Corridors](docs/images/dynamic-corridor.jpg)

### 通路の交差・合流・分岐

- 通常通路が同じセルを通ると方向ビットを統合し、T字路・十字路・共有区間を生成する
- 床と壁は統合後に一度だけ描画し、合流点の接続方向を開口する
- 隣接するだけの通路は接続せず、ドア・階段・隠し通路は独立した線表示を維持する
- 共有セルの再クリックで生成元Connectionを1本ずつ切り替え、選択した経路全体を強調する
- 右パネルの接続一覧からも選択でき、端点・種類を確認して個別に削除できる
- 削除モードでも共有セルのクリックは選択切替のみ。削除は右パネルまたはDeleteキーで実行する
- 削除・移動・回転・Undo / Redo・読み込み後は、残る論理データからネットワークを再生成する

物理的な合流によって移動できる部屋の組み合わせが増えても、論理Connectionを自動追加・変更しません。
ネットワーク・合流点・生成元ID一覧は保存しません。失敗した経路は集約から除外し、既存の警告を表示します。
詳細は [通路ネットワーク実装メモ](docs/corridor-network.md) を参照してください。

![Shared Corridor Network](docs/images/corridor-network-shared.jpg)

### 衝突判定
ピース配置時および移動時に、他のピースとの重なりを自動検出します。
重なりがある場合は赤色で表示され、配置できません。

### ピースエディタ

- ツールバーの「ピースエディタ」から別ウィンドウで開く（開いていれば同じウィンドウを再利用）
- 最大16×16のグリッドで床セルを追加・削除し、自由形状を作成する
- 外周セルに幅1の接続口を設定し、方向と種類（open / door / secret / locked）を指定する
- 名称・タグを付けて保存すると、メイン画面のピースライブラリへ自動反映する
- ユーザー定義ピースも標準ピースと同様に配置・回転・接続・保存できる
- 標準ピースは複製して編集する。保存済みユーザー定義ピースも、形状・接続口を変える場合は複製する
- 保存後の名称・タグは変更可能。配置済みの部屋は配置時のスナップショットを維持する
- 参照中のピースは削除不可。保存済みダンジョン・開いている編集画面・配置待ち・履歴を確認する
- ピース単体のJSON入出力と、ユーザー定義ピースを含む既存のダンジョンJSON入出力に対応する

床セルは上下左右でつながる1領域が必要です。セル変更で無効になった接続口は、件数を表示して除去します。
詳細・参照保護の条件・既知の制約は [ピースエディタ実装メモ](docs/piece-editor.md) を参照してください。

![Custom Piece and Corridors](docs/images/piece-editor-dungeon.jpg)

### コンテンツライブラリ

- ツールバーの「コンテンツ」から別ウィンドウを開き、Monster / Treasure / Trap / Object / NPC / Eventを管理する
- 名称・概要・公開説明・GM専用情報・タグ・任意属性を編集し、Markdownをプレビューする
- 名称・概要・タグの検索と種別フィルターを組み合わせる。一覧は50件ずつ表示する
- 保存済みコンテンツの複製・削除、未保存変更の保存／破棄／キャンセルに対応する
- 任意属性は文字列・数値・真偽値。型変更で入力値を破棄せず、変換できない値は修正を求める
- 単体・複数選択・検索結果・全体のJSON出力と、単体／ライブラリJSONのImportに対応する
- ID衝突時は同一内容を再利用し、異なる内容はスキップまたは新規IDで登録する。一括Importは全件をまとめて保存する
- 別ウィンドウの更新は通知し、未保存の編集を保護する。同じデータの保存・削除競合は上書きせずエラーにする

コンテンツはダンジョンから独立したGM用ライブラリです。部屋へ配置する際は、その時点の定義をEntityへコピーして保持します。
DBバージョン6で独立したライブラリを管理し、既存のダンジョン・ピース・Markdown・設定を保持します。
操作・データモデル・JSON形式・制限・検証結果は [コンテンツライブラリ実装メモ](docs/content-library.md) を参照してください。

![Content Editor](docs/images/content-editor.jpg)

### 部屋へのEntity配置

- 部屋を選び、右パネルの「Entity」からコンテンツライブラリの素材を追加する
- 6種別のEntityを分類し、数量・個別名称・配置固有の公開説明・GM情報・公開範囲を編集する
- 「Entity情報を適用」で編集をまとめて確定する。複製・移動・削除・定義更新はUndo / Redoに対応する
- 部屋削除時は所属Entityもまとめて削除し、Undoで部屋・Entity・接続を復元する
- ライブラリを変更・削除しても配置時点の定義を維持する。「ライブラリの最新版を反映」から確認後に更新できる
- Entityとスナップショットをダンジョンへ保存し、ライブラリがない環境でもJSONから復元できる
- GMガイドでは種別・数量・素材情報・配置情報を表示し、プレイヤーには公開指定した配置固有の公開説明だけを渡す
- シナリオ印刷とZIPにも同じ公開範囲を適用する。マップ・ピースシート・必要数量にはEntityを加算しない

Entityの初期公開範囲はGM専用です。数量や名称をプレイヤーに知らせる場合は、配置の公開説明へ明示的に記述してください。
保存形式は1.7.0です。1.0.0〜1.2.0はEntity一覧を空として読み込めます。
構成・操作・公開情報の抽出・制限・検証結果は [部屋へのEntity関連付け実装メモ](docs/room-entities.md) を参照してください。

![Room Entities](docs/images/room-entities.jpg)

### Dungeon Theme管理

- 「テーマ管理」から別ウィンドウで世界観・施設分類・概要・Markdown・タグを編集する
- Pieceと6種別のContentに、全件／条件／明示指定／使用しないの選択方針を独立して設定する
- 「Room Theme候補」で部屋テーマのタグ条件・明示ID・除外条件を設定する
- 必須・いずれか・除外タグとID指定を使い、現在のライブラリから候補と参照警告を表示する
- 「テーマ設定」でダンジョンへ適用・変更・解除する。部屋・接続・Entity・Markdownは保持する
- 適用時の定義をコピーし、ライブラリ更新では自動変更しない。確認後の明示更新とUndo / Redoに対応する
- テーマの単体・複数選択・検索結果・全体JSON入出力、ID衝突処理、未保存変更・保存競合の保護に対応する
- Player成果物やGMガイドにテーマ情報を載せず、CompleteのプロジェクトJSONへ適用定義を保存する

テーマは制作方針で、手動素材選択を制限しません。候補素材自体は固定せず、現在のライブラリによって変わります。
DB v6とDungeon JSON 1.7.0へ更新し、旧データを維持します。
操作・評価順序・スナップショット・互換性・上限・検証結果は [Dungeon Theme実装メモ](docs/dungeon-themes.md) を参照してください。

![Dungeon Theme](docs/images/dungeon-themes.jpg)

### Room Theme管理

- 「Room Theme管理」で部屋の分類・用途・Markdown・素材選択方針・必須構成を再利用できる定義として管理する
- 占有セル数・コネクタ数・幅・高さの条件を設定し、適合する回転方向と候補を確認する
- Dungeon ThemeとRoom Themeの素材候補を積集合で統合し、単体との差や必須素材との競合を表示する
- 部屋の「Room Theme」タブで適用・変更・解除・確認後の定義更新を行う。部屋情報や既存Entityは保持する
- 必須Contentの配置予定を確認し、未配置の項目だけを一括追加する。未解決・種別不一致・制限超過は全件中止する
- 由来情報で再配置の重複を防ぎ、既存Entityの数量・説明・公開範囲などの手動編集を保持する
- テーマ操作・必須配置・部屋削除・部屋全体複製はUndo / Redoに対応し、部屋複製ではThemeとEntityを独立コピーする
- 単体・複数・検索結果・全体JSON、Importの衝突処理と競合保護、通知による一覧・候補更新に対応する

新規Dungeon ThemeのRoom候補はnone、Room選択方針がない旧定義はallへ補完します。手動制作では候補外も選択できます。
Room Themeの制作情報はGM/Playerガイドへ自動掲載しません。生成したEntityは従来の公開範囲に従い、CompleteのプロジェクトJSONにはSnapshotと由来を保持します。
構成・操作・上限・互換性・検証結果は [Room Theme実装メモ](docs/room-themes.md) を参照してください。

![Required Content Placement](docs/images/room-theme-required-placement.jpg)

### Faction管理・勢力分布

- 「Faction管理」で再利用できる勢力定義とMonster／NPC・推奨Room Theme候補を編集する
- Dungeon Themeの「Faction候補」と組み合わせて候補を確認する。候補は手動配置を制限しない
- 「勢力設定」でダンジョン内の独立した勢力を登録し、同盟・敵対などの対称関係と個別情報を管理する
- 部屋の「勢力」タブで無所属／単独支配／係争中を設定する。一括支配設定は上書き予定を確認して確定する
- MonsterとNPCの「所属勢力」を部屋の支配とは独立して指定する。部屋・Entityの複製や移動にも追従する
- 「勢力支配」で実際の床セルに色を重ね、係争地を複数色で表示する。凡例・グリッド・選択表示を維持する
- 削除は影響を確認して関連参照をまとめて解除し、Undoで復元できる。部屋・Entityは削除しない
- GMガイドに登録済み勢力・支配・所属を掲載し、GMマップに任意の支配図を出力する
- プレイヤーには公開指定した公開名称・公開説明だけを渡す。マップ・PNG・ZIPへ支配図を含めない

定義はDB v6の専用ライブラリ、勢力・関係・支配・所属はDungeon JSON 1.7.0に保存します。
適用時点のスナップショットを維持し、元定義の変更は明示的に反映します。
操作・モデル・上限・互換性・検証結果は [Faction実装メモ](docs/factions.md) を参照してください。

![Faction Overlay](docs/images/faction-overlay.jpg)

### Encounter Template管理

- 「Encounter管理」で再利用できる状況・目的・GM情報・部屋条件・参加勢力の役割・構成素材を編集する
- Dungeon Theme／Room Theme／Factionの「Encounter候補」から参照する。新規方針はnone、旧定義の未指定方針はall
- 必須／任意の役割と勢力間関係を評価し、実際の勢力・素材・数量は手動で指定する
- 部屋の「Encounter」で候補・不足・例外条件と適用予定を確認し、EncounterとEntityを1回の操作で生成する
- 同じテンプレートも確認後に別Encounterとして追加でき、既存EntityとRoom Theme必須配置を維持する
- 個別状況・公開説明の編集、関連Entityへの移動、Encounterだけ／関連Entityも含む削除、部屋複製とUndo／Redoに対応する
- 元定義を変更・削除しても適用時のSnapshotを保持し、全体の「Encounter一覧」から対象部屋へ移動できる
- 単体・複数・検索結果・全体のJSON、Importの衝突処理・保存競合保護・ウィンドウ間通知に対応する
- GMガイドには現在の状況・参加勢力・構成Entityを掲載する。Playerには公開指定したEncounter固有の公開説明だけを渡す

DB v6はEncounter専用テーブルだけを追加し、Dungeon JSON 1.7.0は適用Snapshot・役割割り当て・由来を保持します。旧1.0.0〜1.6.0を読み込めます。
操作・評価・上限・保存・公開範囲・検証結果は [Encounter Template実装メモ](docs/encounter-templates.md) を参照してください。

![Encounter適用プレビュー](docs/images/encounter-application.jpg)

### 部屋番号・部屋情報

- 新規配置した部屋や手動通路ピースに、数値番号の最大値＋1で番号を付与する（01、02…）
- 右パネルで番号・部屋名称・公開説明・GM専用情報・部屋タグを入力し、「部屋情報を適用」でまとめて確定する
- 番号は `A-01` / `B1-05` などの文字列も利用でき、空・重複はエラーとして既存値を維持する
- 部屋ごとの名称・説明・タグはPiece定義と独立し、名称未設定時はPiece名を表示する
- 番号と名称を実際の床セル内に描画し、ツールバーで個別に表示を切り替える
- 左側の「部屋一覧」から選択できる。部屋削除で他の部屋を再採番しない
- 情報の適用は1回のUndo / Redoで復元でき、情報だけの変更では通路を再計算しない
- 公開説明・GM専用情報はMarkdown文字列として保存し、ダンジョン全体のMarkdownとは別に管理する

旧データは既存の番号を優先し、未設定の番号と空の部屋情報を安定した順序で補完します。
JSONはGM専用情報も含む完全なプロジェクトデータです。プレイヤーへのマップ配布には「出版」を使ってください。
採番・移行・保存・検証の詳細は [部屋情報管理実装メモ](docs/room-information.md) を参照してください。

![Room Information](docs/images/room-information.jpg)

### 出版 / マップ出力

- ツールバーの「出版」から別ウィンドウを開き、現在の未保存内容も含めてマップ全体を出力する
- GM用・プレイヤー用を選び、グリッド・部屋番号・名称・白色／透明背景・解像度・余白を設定する
- プレイヤー用は隠し通路をデータ抽出時に除外し、GM専用情報をSVGへ含めない。部屋自体はすべて表示する
- 同じSVGをプレビュー・SVG出力・PNG変換に使い、編集画面の選択・パン・ズームに依存しない
- 開いた時点の状態を保持する。最新状態を取り込む場合は、編集画面で再度「出版」を押す
- 未解決の接続がある場合は警告し、「この状態で出力する」を選ぶまで出力を停止する
- PNGは一辺8,192px・合計16,777,216画素まで。解像度は1マス1〜512px、初期値64px

出版操作でダンジョンを自動保存せず、履歴・ピースライブラリ・JSON形式1.7.0を維持します。
操作方法・情報分離・制限・検証結果は [出版システム実装メモ](docs/publishing.md) を参照してください。

![Publishing](docs/images/publishing-gm.jpg)

### シナリオガイド / HTML出版

- 出版画面の「シナリオガイド」へ切り替え、GM用・プレイヤー用の独立したHTML文書を生成する
- 目次・マップ・公開説明を個別に選び、GM用では全体Markdown・GM専用情報・部屋タグも出力できる
- プレイヤー用の初期設定は部屋番号のみ。名称は明示的に有効にし、Piece名には置き換えない
- 部屋番号の自然順でガイドを並べ、目次から各部屋へ移動する。マップにも同じ部屋番号を表示する
- Markdownは既存のmarked / DOMPurifyを使い、出版時は外部画像・危険なHTML・URLを除去する
- 全体MarkdownはMarkdownエディタで保存した内容を取り込む。出版操作では自動保存しない
- 単一HTMLにSVGマップ・文書スタイル・印刷用CSSを含める

出力したHTMLはブラウザで開いて参照・印刷するための文書です。GM専用情報はプレイヤー用データの抽出時に除外します。
詳しい操作・生成方式・制限・検証範囲は [シナリオガイド実装メモ](docs/scenario-guide.md) を参照してください。

![Scenario Guide](docs/images/scenario-guide-gm.jpg)

### 印刷 / PDF保存

- 出版画面の「印刷 / PDF」で、シナリオガイド・参照用マップ・卓上プレイ用マップを選ぶ
- A5 / A4 / A3 / Letter、縦横、上下左右の余白（mm）を設定する
- 参照用マップは縦横比を保って1ページ内へ配置する
- 卓上マップは1マス15 / 20 / 25 / 25.4 / 30mmまたはカスタム寸法で出力し、必要な枚数へ分割する
- グリッド上の接合位置、指定mmの重複、カットマーク、ページラベル、縮尺確認用目盛りを利用する
- ページ一覧から1枚ずつプレビューし、ブラウザ標準の「印刷 / PDF保存」または「印刷用HTMLを保存」を使う

実寸印刷では倍率100%、自動縮小なし、指定用紙を選び、印刷後に目盛りを測定してください。
計算方式・上限・検証範囲は [印刷レイアウト実装メモ](docs/print-layout.md) を参照してください。

![Battle Map Print Preview](docs/images/print-battle-map.jpg)

### ピース印刷シート

- 出版画面の「ピース印刷」で、ダンジョン使用ピース・標準／ユーザー定義ライブラリ・基本通路素材を選ぶ
- 必要数量を自動計算し、印刷数量を個別に調整する。共有・交差通路は合流後のセルから重複せず集計する
- 物理グリッド寸法を維持して自動面付けし、90度回転・複数ページ・部屋と通路の分類配置に対応する
- 実際のセル外周・穴・接続口に切り抜き線を描き、グリッド・Connector記号・名称を切り替える
- 未配置・重なり・領域超過・不正数量を検査し、完全に配置できない状態での出力を停止する
- 同じ面付け結果をプレビュー・独立した印刷用HTML・ブラウザ標準印刷へ使用する

プレイヤー用は隠し通路を集計前に除き、部屋の秘密情報を含めず汎用素材番号を使用します。
数量・寸法・上限・検証範囲は [ピース印刷シート実装メモ](docs/piece-print-sheets.md) を参照してください。

![Piece Print Sheets](docs/images/piece-sheet-corridor-tiles.jpg)

### ZIPパッケージ / 一括出版

- 出版画面の「一括出版」で、プレイヤー用・GM用・完全版を選び、収録予定のファイルを確認する
- SVG／PNG、HTMLガイド、印刷用HTML、ピースシート、必要数量CSV、プロジェクトJSONを選択してZIPへまとめる
- 各出版タブの設定とピース印刷数量を引き継ぎ、同じスナップショットから順番に生成する
- プレイヤー用へのGM・制作データの混入を拒否し、秘密情報を公開範囲別の抽出段階で除外する
- manifest・READMEを同梱し、完全版のJSONは既存のImport機能で復元できる
- 進捗表示・キャンセル・多重実行防止・容量制限・失敗時の出力停止に対応する

PDF本体は収録せず、独立した印刷用HTMLを同梱します。GM用・完全版全体はプレイヤーへ配布しないでください。
操作方法・構成・情報分離・制限・検証範囲は [ZIP一括出版の実装メモ](docs/publication-packages.md) を参照してください。

個別出力とZIP出力は共通の出版生成処理を利用します。画面の責務分離と出力互換性の検証については [出版処理リファクタリング](docs/publication-refactor.md) を参照してください。

ピース印刷は全体の印刷用HTMLと選択ページのプレビューを分けて保持します。[ページ切り替えの最適化と検証](docs/piece-preview-performance.md) に詳細を記載しています。

各画面は必要になったときに読み込みます。[画面読み込みの分割と検証](docs/window-lazy-loading.md) に構成とビルド容量の比較を記載しています。

![ZIP Publication Package](docs/images/zip-package-complete.jpg)

### 保存
Dexie + IndexedDB を使用してブラウザローカルに保存します。
メニューバーの「保存」で保存し、「読込」で保存済みダンジョンを開きます。
ページ再読み込み後も「読込」から部屋・接続を復元できます。
読み込み時には現在の未保存の編集を置き換えます。

### Export / Import
JSON形式でエクスポート・インポートが可能です。
フォーマット識別子 `trpg-dungeon-generator` とスキーマバージョンを含みます。
現在のスキーマは `1.8.0` で、接続情報・部屋情報・Entityと配置時点のコンテンツ定義・Dungeon/Room Themeスナップショット・Entity由来・勢力のスナップショット・関係・支配・所属・Encounterと構成Entityの由来も含みます。従来の `1.0.0` / `1.1.0` / `1.2.0` / `1.3.0` / `1.4.0` / `1.5.0` / `1.6.0` / `1.7.0` を読み込み可能です。
接続情報のない旧データは空の接続一覧として読み込みます。
旧 `PlacedRoom.connections` に接続がある場合はドキュメント単位の接続へ移行し、
部屋単位のマップは除去します。詳細は [コネクター実装メモ](docs/connector-system.md) を参照してください。

### Markdown Editor
- ツールバーの `Markdown` ボタンから別ウィンドウで開く
- EasyMDE ベースの編集（Edit / Preview / Split）
- DungeonDocument に紐づく Markdown を Repository 経由で保存
- 1秒デバウンスの自動保存 + 手動保存
- `.md` のインポート / エクスポート
- Preview を使った PDF 出力（ブラウザ印刷）

### Undo / Redo
- `Ctrl+Z` で元に戻す（最大50履歴）
- `Ctrl+Y` または `Ctrl+Shift+Z` でやり直す

## 技術スタック

| 技術 | 用途 |
|------|------|
| React 19 | UIフレームワーク |
| TypeScript 6 | 型安全性 |
| Vite 8 | ビルドツール・開発サーバー |
| SVG | キャンバス描画 |
| Zustand 5 | 状態管理 (Undo/Redo含む) |
| Dexie 4 | IndexedDB ORM |
| uuid | ID生成 |

## ディレクトリ構成

```
src/
  model/          - TypeScript型定義・ピースライブラリ
  content/        - コンテンツの入力変換・検索・JSON入出力・更新通知
  themes/         - テーマの入力変換・検索・JSON入出力・更新通知
  factions/       - 勢力の入力変換・JSON入出力・更新通知・支配図
  store/          - Zustand状態管理（Undo/Redo）
  db/             - Dexie DBセットアップ
  repository/     - データアクセス層
  editor/
    connectors/   - コネクター座標計算・互換性ロジック
      routing/    - 占有グリッド・直交経路・A*・Router境界
      corridor/   - 通路セル・方向ビット・壁形状・描画用データ
    collision/    - 衝突判定
  utils/
    geometry.ts   - 回転・座標変換ユーティリティ
    exportImport.ts - JSON Export/Import
  components/
    canvas/       - SVGキャンバス（グリッド・ズーム・パン）
    pieces/       - ピース描画・配置ゴースト
    connections/  - 通路床壁・接続線・警告描画・接続ポイントUI
    sidebar/      - ピースライブラリUI
    toolbar/      - ツールバー
    ui/           - メニューバー・プロパティパネル
    editor/       - エディタメインレイアウト
```

## 開発・実行

```bash
npm install
npm run dev      # 開発サーバー起動
npm run build    # プロダクションビルド
npm run lint     # Oxlint
npm test         # 接続・経路・通路セル／描画・履歴・互換性・保存の回帰テスト
```

ツールとAWS認証の準備は[ローカル環境のセットアップ](docs/development/local-environment-setup.md)、配布候補の作成は[Release Engineering](docs/development/release-engineering.md)、AWS試験環境と配備は[AWS Sandbox Deployment](docs/development/aws-sandbox-deployment.md)を参照してください。

## データモデル

以下は初期の概略例です。現行の固定経路・Encounter等を含む型と保存契約は、[Domain Model](docs/architecture/domain-model.md)と実コードを参照してください。

```typescript
// コネクター（接続口）
interface Connector {
  id: string;
  direction: 'north' | 'south' | 'east' | 'west';
  width: number;
  kind: 'open' | 'door' | 'secret' | 'locked';
  position: { x: number; y: number };
}

// ピーステンプレート
interface Piece {
  id: string;
  name: string;
  shape: 'rectangle' | 'l-shape' | 'corridor' | 'custom';
  cells: { x: number; y: number }[];
  connectors: Connector[];
  tags?: string[];
}

// キャンバス上の配置済みピース
interface PlacedRoom {
  id: string;
  pieceId: string;
  piece: Piece;
  position: { x: number; y: number };
  rotation: 0 | 90 | 180 | 270;
  information: RoomInformation;
  roomTheme?: RoomThemeAssignment;
}

interface RoomInformation {
  number: string;
  name: string;
  description: string;
  gmNotes: string;
  tags: string[];
}

// 配置済み部屋同士の論理的な接続（座標は保存しない）
interface Connection {
  id: string;
  fromRoomId: string;
  fromConnectorId: string;
  toRoomId: string;
  toConnectorId: string;
  type: 'corridor' | 'door' | 'stairs' | 'secret';
}

// ダンジョンドキュメント
interface DungeonDocument {
  id: string;
  name: string;
  version: string;
  rooms: PlacedRoom[];
  connections: Connection[];
  entities: EntityInstance[];
  factions: FactionInstance[];
  factionRelations: FactionRelation[];
  roomFactionAssignments: RoomFactionAssignment[];
  theme?: DungeonThemeAssignment;
  markdown: string;
  meta: DungeonMeta;
  createdAt: string;
  updatedAt: string;
}
```

## 技術スタック採用理由

### React

コンポーネント指向でエディタUIを構築しやすく、

将来的な機能追加・分割が容易なため採用。

### TypeScript

型安全性を確保し、

ダンジョンデータやコネクターなど複雑なデータ構造を安全に扱うため採用。

### Vite

高速な開発サーバーとビルド速度を重視して採用。

### SVG

部屋や通路、コネクターをベクター形式で描画するため採用。

CanvasよりDOMとして扱いやすく、クリック判定や編集機能との相性が良い。

### Zustand

シンプルな状態管理ライブラリ。

Undo/Redoや選択状態など、エディタ向けの状態管理を容易に実装できる。

### Dexie

IndexedDBを扱いやすくするORM。

ブラウザだけで保存・読込ができ、将来的なオフライン編集にも対応できる。

### UUID

配置済み部屋やドキュメントを一意に識別するため採用。

## ロードマップ

### Phase1（MVP）

- [x] SVGキャンバス

- [x] ピース配置

- [x] Undo / Redo

- [x] Export / Import

### Phase2

- [x] 手動コネクター接続 MVP（直線・追従・保存・Undo / Redo）

- [x] 直交ルーティング基盤（コネクター方向に応じたL字・Z字・折り返し経路）

- [x] 障害物回避ルーティング（実セル占有・A*・探索上限・失敗表示）

- [x] 動的通路描画（1セル幅の床・壁・接続口開口・接続単位の操作）

- [ ] コネクター自動接続

- [ ] 自動ダンジョン生成

- [ ] ピース編集

### Phase3

- [ ] EncounterTemplate

- [ ] Monster配置

- [ ] Event配置

### Phase4

- [ ] Tauri版

- [ ] プラグイン対応

## 複数画面の保存競合

同じダンジョンの古い画面からの上書きを防ぎ、競合時には編集内容を保持します。最新内容の確認、破棄確認付き再読込、別ダンジョンへのコピー保存で復旧できます。

- [利用者向けの保存・競合・旧画面の原稿回収手順](docs/document-conflicts.md)
- [保存契約・DB移行・状態遷移](docs/architecture/document-persistence.md)
- [調査と検証結果](docs/audits/phase-3.5/lost-update-results.md)

## Domain・Generatorの内部改善

Phase 3.5-04では、生成結果と既存契約を維持しながら、事前検証と独立Encounter Validatorを責務別に分けました。

- [公開入口と内部moduleの読解順序](docs/architecture/generation/ordered-validation.md)
- [対象選定・変更前の振る舞い固定](docs/audits/phase-3.5/domain-refactor-plan.md)
- [Before/After・回帰・既知の制約](docs/audits/phase-3.5/domain-refactor-results.md)

Phase 3.5-05のApplication・Repository改善は[結果・定量比較](docs/audits/phase-3.5/application-refactor/results.md)、[状態所有権](docs/architecture/application-persistence.md)、[ADR-0021](docs/adr/0021-readonly-state-ownership.md)、[再現手順](docs/audits/phase-3.5/application-refactor/reproduction.md)を参照してください。保存のCAS/生成結果/公開境界を維持し、F2の読取権限を部分改善しました。
