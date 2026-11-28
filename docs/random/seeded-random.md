# Phase 3-01：シード付き乱数・確率処理基盤

実装日: 2026-11-28。公開入口は`src/model/random/index.ts`。既存の手動編集・ID・保存・出版の仕様は変更しません。

## 構成と既存基盤

Phase 2.5の[設計](../phase-2-5/architecture.md)と[API一覧](../phase-2-5/interfaces.md)を確認しました。既存Selection／Room Theme／Faction／Encounter Resolverは候補抽出を担当し、今回のモジュールは渡された候補からの抽選だけを担当します。

既存の数量範囲はEncounter Entry内の`{min,max}`で、独立したQuantitySpec型はありませんでした。`model/quantity.ts`へ同じ形・同じ1〜1,000,000の制約を切り出し、Encounterと乱数評価で共用しました。手動適用の初期数量は引き続き最小値です。ダイス式を既存の永続化形式へ追加していません。

既存コードに抽選用PRNGやMath.randomの呼出しはありません。UUID・crypto.randomUUIDは永続化ID／通信要求等の別用途なので置換しません。Dateはメタデータ／既存日時検証に残します。

| ファイル | 責務 |
| --- | --- |
| `contracts.ts` | RandomSource、状態・版・エラー・上限 |
| `xoshiro128ss.ts` | 同期PRNG、状態取得／復元／clone |
| `seed.ts` | Unicode検証、NFC、入力フレーム、SHA-256、Stream Factory、明示的なシード自動生成 |
| `sampling.ts` | 整数・53ビットfloat・確率・一様抽選・シャッフル |
| `weightedSampling.ts` | 整数重みの検証、単一／複数の逐次抽選 |
| `quantity.ts` | 既存数量制約と整数抽選の接続 |
| `dice.ts` | 限定文法のParser、AST検証、範囲・個別出目・合計の評価 |

React・Zustand・Dexie・Repository・DOM・ネットワークには依存しません。SHA-256と自動シード生成は、標準Web Crypto APIを使う初期化時のプラットフォーム処理です。乱数生成中にハッシュ・BigInt・時刻・ログ・グローバル乱数状態を使いません。新しい依存ライブラリは追加していません。

## アルゴリズムと版

作者による[xoshiro128** 1.1のC参照実装](https://prng.di.unimi.it/xoshiro128starstar.c)を採用しました。作者の[設計・比較資料](https://prng.di.unimi.it/)も確認しています。128ビット状態と32ビット演算で実装でき、同期的な多数の抽選に利用できるためです。出力のscramblerは参照版1.1と同じ`s[1]`を使用します。

4つのuint32について、出力は`rotl(s[1] * 5, 7) * 9`、状態遷移は参照実装のXOR・左シフト9・rotate-left 11です。32ビット乗算にMath.imul、状態・出力の符号なし化に`>>> 0`を使います。全ゼロ状態は拒否します。

```ts
RANDOM_VERSION = {
  algorithm: 'xoshiro128ss-v1',
  seedDerivation: 'seed-derivation-v1',
  sampling: 'sampling-v1',
}
```

この版は状態遷移だけでなく、以下の正規化・導出・抽選・消費順も固定します。出力や消費を変える変更は対応する版を変更する必要があります。未知の版は拒否し、旧版の別実装へ暗黙に切り替えません。

本PRNGはダンジョン生成向けの非暗号用途です。認証情報・鍵・セキュリティトークンには使いません。自動シードに安全な乱数を使っても、PRNG自身が暗号学的に安全になるわけではありません。

## シードとストリームの厳密な契約

- シードは文字列。数値への変換・前後のtrim・大文字小文字の変換をしません。`123`と`00123`、`seed`と` seed`は別です。
- 未対応のサロゲートを拒否した後、Unicode NFCで正規化しUTF-8へ変換します。空文字は拒否、空白だけの非空文字列は有効です。
- 正規化後UTF-8で最大1,024バイト。巨大入力の事前防御として元のUTF-16文字列も2,048コード単位までに制限します。
- Stream Pathは文字列配列。各要素も同じUnicode検証・NFCを行い、case／空白を保持します。空Pathと空の要素は有効ですが、`[]`と`['']`は別です。
- Pathは最大32階層、各256 UTF-8バイト（元UTF-16も各512コード単位）、合計8,192バイト。配列は作成時にエンコードするので、非同期処理中の入力配列の変更も影響しません。

導出入力は次のバイト列です。全ての長さ・件数は**big-endian uint32**です。

```text
UTF8("trpg-dungeon-random:seed-derivation-v1\0")
uint32(seedBytes.length) + seedBytes
uint32(path.length)
各segment: uint32(segmentBytes.length) + segmentBytes
```

上記を[標準Web CryptoのSHA-256](https://www.w3.org/TR/webcrypto/)でハッシュし、先頭16バイトをbig-endianの4 uint32にします。全ゼロになった場合だけ、最初のwordを`0x9e3779b9`にする固定補正を行います。状態復元ではこの補正をせず、全ゼロを拒否します。

`createRandomStreamFactory(seed).create(path)`はPromiseで新しい独立したRNGを返します。Root SeedとPathだけで導出し、親RNGの乱数を消費しません。同じPathを再度createすると消費前の新しいRNGになります。継続消費は呼出し側で作成済みRNGを保持してください。

Treasureの消費や新しいストリームの追加はGraphの消費に影響しません。ただし、異なるPathの系列に数学的な完全非重複を保証するものではありません。上流の部屋構成が変わって後続入力が変わることも、分離によって防ぐ対象ではありません。

`generateRandomSeed()`は明示的に16バイトをcrypto.getRandomValuesで生成し、小文字32桁のhexにします。未指定シードをPRNGが勝手に自動生成することはありません。安全なAPIが利用できなければ明示エラーとし、Math.randomや現在時刻へフォールバックしません。

SHA-256の互換アダプターを注入できますが、同一の導出仕様を保証するには同じSHA-256を返す必要があります。異なるハッシュを注入した結果は標準の再現性契約に含みません。

## 状態・復元・clone

```ts
interface RandomSource { nextUint32(): number }
// 0以上4294967295以下。各RNGだけが可変状態を持つ。
interface RandomStateSnapshot {
  algorithmVersion: 'xoshiro128ss-v1';
  state: readonly [number, number, number, number];
}
```

`getState()`はコピー、`restoreState()`は版・配列長・全要素の型／整数範囲・全ゼロ禁止を全て検証してから置換します。失敗時の状態は維持します。JSON往復したSnapshotも復元できます。`clone()`は同じ継続系列を持つ独立RNGです。

SnapshotはPRNGの状態であり、Samplingやシード導出の版を代用しません。将来のRecipeはRoot Seed、RANDOM_VERSION全体、Generator版・入力Snapshot等を別途管理してください。今回はDB保存を追加していません。

## Sampling v1

入力配列をソート・変更せず、オブジェクトも変更しません。返したTの参照は入力要素そのものです。同じID／値が重複していても別の配列位置として扱います。IDの重複排除・候補の安定化は既存Resolverの責務です。

| 関数 | 固定した方式・消費 |
| --- | --- |
| `randomInt(rng,min,max)` | 両端包含。安全整数、幅最大2^32。`limit=floor(2^32/width)*width`以上を棄却し、採用wordの剰余を利用。通常1word、再試行ごとに1word。最大128試行。固定値は0word |
| `randomFloat(rng)` | 2word。上位27ビットと上位26ビットを連結して2^53で割る。0以上1未満、最大1−2^-53 |
| `chance(rng,p)` | 0／1は0word、それ以外はrandomFloatを2word消費し`float < p`。0〜1の有限数のみ |
| `pickOne` | randomInt(0,n−1)。空はエラー、1件は0word |
| `sampleWithReplacement` | 入力順の配列からpickOne相当をcount回。count=0は0word |
| `sampleWithoutReplacement` | コピーして前からi=0..count−1、j=randomInt(i,n−1)で交換し先頭count件。最後に選択肢が1つなら0word |
| `shuffle` | コピーして後ろからi=n−1..1、j=randomInt(0,i)で交換。空・1件は0word |
| `weightedPick` | 入力順の正の重みの累積区間。ticket=randomInt(0,total−1)。正の候補が1つなら0word |
| `weightedSampleWithReplacement` | 重みを先に検証・コピーし、同じ区間から逐次count回抽選 |
| `weightedSampleWithoutReplacement` | 抽選した配列位置を除去して合計を減らし、残った相対重みで次の抽選。最後の正の候補は0word |
| `resolveQuantity` | 既存QuantitySpecの制約で検証し、randomInt(min,max)。固定値は0word |

重みは0〜2^32の安全整数、合計も2^32までです。小数、負数、非有限数を拒否します。重み0は選択しません。空候補、合計0、正の候補不足を別エラーにします。count=0は空／全重み0でも空配列ですが、不正な重みや合計超過の検証は行います。

候補100,000件、抽選件数100,000件まで。複数重み付き抽選は`count × 正の候補数 ≤ 10,000,000`も要求し、過大な逐次探索を乱数消費前に拒否します。単一の重み付き抽選はO(n)、高度な事前計算・木構造・Alias法は導入していません。

0件抽選、空／1件シャッフル、固定数量は乱数を使いません。入力エラーは可能な限り消費前に検出します。異常なRandomSourceの返却値を検証し、棄却上限では偏った方式へ切り替えません。Sourceの失敗や棄却上限など抽選途中のエラーでは状態が進む場合があるため、ロールバックしたい呼出側はSnapshot／cloneを使用してください。

## 数量とダイス式

`QuantitySpec = {min:number,max:number}`は既存の1〜1,000,000の整数、min≤maxです。ダイスの0・負数の結果を数量として自動採用したり、1へ補正したりしません。数量として使う方針は後続のProfile仕様の責務です。

```text
Expression = Term (("+" | "-") Term)*
Term       = Dice | PositiveInteger
Dice       = PositiveInteger ("d" | "D") PositiveInteger
```

`1d6`、`2d6+3`、`3d8-2`、`2d6-1d4`、`10`などに対応します。トークン間のECMAScript空白を許可し、数字の途中の空白は許可しません。先頭の単項+/−、省略d20、括弧、乗除算、爆発／keep、変数・関数は対象外です。固定0は正整数ではないので拒否しますが、`1d1-1`や`1d1-3`の結果0／−2は有効です。

- `parseDiceExpression(text)`は文字列全体を消費してASTを返します。解析時に乱数を使いません。
- `getDiceExpressionBounds(ast)`は符号を考慮して範囲を返し、乱数を使いません。減算項は`[min,max]→[-max,-min]`です。
- `evaluateDiceExpression(rng,ast)`は各項の個別出目・符号・正のsubtotalと、符号を反映したtotalを返します。正の項も負の項も、ダイスごとにrandomInt(1,sides)を使います。1面ダイスや定数は0wordです。
- AST自体も公開入力として全項を検証・コピーし、境界計算まで完了してから振ります。途中の不正な項が検出される前に先行項のダイスを振りません。evalやFunctionは使用しません。

上限は式256 UTF-16コード単位、32項、全ダイス1,000個、1,000,000面、定数1,000,000,000。0個・0面は禁止です。各値と算術結果を安全整数として検証します。上限は`DICE_LIMITS`で管理します。

## エラー

全て`RandomError.code`で判別できます。メッセージの解析は不要です。

`INVALID_SEED`、`INVALID_STREAM_PATH`、`INVALID_RANDOM_STATE`、`UNSUPPORTED_RANDOM_VERSION`、`INVALID_RANDOM_SOURCE`、`RANDOM_PLATFORM_UNAVAILABLE`、`INVALID_RANGE`、`INVALID_PROBABILITY`、`EMPTY_CANDIDATES`、`INVALID_SAMPLE_COUNT`、`INVALID_WEIGHT`、`WEIGHT_SUM_OVERFLOW`、`ZERO_TOTAL_WEIGHT`、`INSUFFICIENT_CANDIDATES`、`INVALID_DICE_EXPRESSION`、`DICE_LIMIT_EXCEEDED`、`RANDOM_RETRY_LIMIT_EXCEEDED`。

外部から注入したRandomSource／ハッシュ処理自体が投げた例外は、その処理の例外をそのまま返します。失敗を別の乱数方式で補いません。

## 使用例

```ts
import {
  RANDOM_VERSION, createRandomStreamFactory, pickOne,
  resolveQuantity, parseDiceExpression, evaluateDiceExpression,
} from './model/random';

const streams = createRandomStreamFactory('ゴブリンの地下迷宮');
const selection = await streams.create(['encounter', 'room-001', 'selection']);
const quantity = await streams.create(['encounter', 'room-001', 'quantity']);
// orderedCandidatesは既存Resolverが返す安定順の候補。
const selected = pickOne(selection, orderedCandidates);
const count = resolveQuantity(quantity, {min:2,max:4});
const saved = quantity.getState();
const roll = evaluateDiceExpression(quantity, parseDiceExpression('2d6+3'));
quantity.restoreState(saved); // 同じ操作なら同じrollを再現。
// 将来のRecipeにseedとRANDOM_VERSION全体を含める。今回保存は追加しない。
```

Pathには生成計画の安定キー・固定Entry ID・明示的再試行番号を使い、作成のたびに変わる永続化UUIDを使わないでください。乱数系列・抽選結果の再現性には、同じ版・seed・Path・入力順・操作列が必要です。ダンジョン全体の再現にはLibrary入力・設定・Generator版・制約規則も必要です。UUID・日時・JSON全体のバイト一致は今回保証しません。

## 検証結果

作業基点はmaster `0b0316c`（前回Phase 2.5のマージ）、未コミット変更なし。開始テスト775件すべて成功、約3,499.66 msでした。

- xoshiro C参照実装を独立してコンパイル・実行し、異なる2初期状態×24出力の固定ベクトルとTypeScriptを照合しました。CハーネスとJSONは`tests/fixtures/xoshiro128ss-*`に保存しています。今回のmacOS環境ではSDKとlinkerのTBD互換問題があったため、実libSystemのinstall-nameとprintf系シンボルを指定した互換リンクスタブを一時領域で使用しました。乱数本体やベクトル計算は変更していません。
- seed入力のNFC・長さ付きフレーム・SHA-256・big-endian初期状態は、Python標準ライブラリによる独立した6ベクトルと照合。生成スクリプトも保持しています。
- 状態不正／復元原子性／独立clone、Unicode・境界サイズ・階層Path、作成／消費順と他工程の大量消費、固定Sourceによる棄却・累積区間・乱数消費・不正重み、全ダイス構文・出目・減算・上限を検証しました。
- 各120,000試行の固定seedでd6、10候補、60:30:10、25%確率、2d6を検証。χ²値はそれぞれ約0.947／5.216／0.278／0.086／10.448で、固定した緩い健全性基準50未満を満たしました。品質全体の数学的証明ではありません。
- Room Theme／Content Resolver→シード付き選択→数量→既存Entity Factoryを、React・Store・DBを起動しないスモークテストで実行。同じ意味上の選択・数量を再現し、既存候補を変更しません。
- **全882件成功（既存775＋追加107、失敗0・スキップ0）**。約3,472.20 ms。TypeScriptを含む`npm run build`、警告なしの`npm run lint`、`git diff --check`成功。

既存の手動Encounter・必須配置・編集・Undo／Redo・JSON互換・DB移行・出版／印刷／ZIPのテストを維持しています。UI追加がないため、今回の乱数機能のブラウザ操作は実施していません。Web Cryptoがない環境では明示的に失敗します。

## 性能と制約

`scripts/random-benchmark.ts`をNode v26.13.1 / Darwin arm64 / Apple M4 Maxで実行。各処理1回ウォームアップ後に5回計測し、中央値・全サンプル・統計頻度を[performance-baseline.json](performance-baseline.json)へ記録しました。実行例:

```sh
./node_modules/.bin/tsx --tsconfig tsconfig.app.json scripts/random-benchmark.ts
```

100万回のword／整数／float、10万回の確率、1,000候補の重み付き抽選・シャッフル・重複なし抽選、1,000ストリームの逐次初期化、ダイス解析／評価を計測しています。環境共通の固定時間を合格条件にはしません。

重み付き逐次抽選はO(n)、ストリーム作成ごとにSHA-256を実行します。RNG自体はインスタンス内で可変なので、継続処理では同じRNGを保持してください。Web Worker・ストリームキャッシュ・Generation Profile／Recipe・自動生成・IDの決定的生成・高度なダイス式は未実装です。次期Profileはこの公開APIと版情報を利用できます。

| 計測対象 | 中央値 ms |
| --- | ---: |
| nextUint32 × 1,000,000 | 5.272 |
| randomInt × 1,000,000 | 5.569 |
| randomFloat × 1,000,000 | 13.408 |
| chance × 100,000 | 1.035 |
| 1,000候補の重み付き単一抽選 × 10,000 | 39.995 |
| 1,000候補のシャッフル × 1,000 | 37.094 |
| 1,000候補から100件の重複なし抽選 × 1,000 | 3.643 |
| ストリーム初期化 × 1,000 | 12.397 |
| ダイス式解析 × 10,000 | 6.865 |
| ダイス式評価 × 100,000 | 54.240 |
