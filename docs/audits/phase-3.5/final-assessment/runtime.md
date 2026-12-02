# 実行時の回帰・容量・ブラウザ

対象は[最終製品Ref](../../../../reports/quality/final-assessment/refs.json)。同一の本番buildを使い、Playwright headlessで実測した。反復・容量はmacOS 26.6.2 / Apple M4 Max / 64 GiB、Node 26.13.1、Chromium 159.0.8154.6。以下のMBは十進、MiBは2進。[実測サンプル](../../../../reports/quality/final-assessment/runtime.json)

## Reactとライフサイクルの再現

[専用Profilerテスト](../../../../tests/generationWorkspaceUi.test.ts)を最終Refで再実行。設定seedの変更はcommitし、進捗だけの3回の更新では設定commitが0。Work表示は30→40へ更新し、進捗を消すとメーターも消えた。設定・候補・Jobの購読元は現行構造を維持する。計測はNode/jsdomのReact Profilerで、本番ブラウザの全commit、layout、paintの時間は未計測。

06の手順を再利用し、7室の固定seedでwarm-up 2回、再生成10回、200室要求の実Jobを途中でキャンセル10回、別の候補を保存してEditor・Markdown・出版を開閉10回。10回は過去と比較するために固定した。CDPで各操作の完了後にGCを指示した。[06の実測と条件](../react-worker/measurements.md)

| 観測 | 06変更前 | 06変更後 | 最終 |
|---|---:|---:|---:|
| 再生成から候補表示、中央値 [最小–最大] ms | 206.0 [201.2–216.9] | 204.5 [200.2–221.7] | 205.7 [200.4–213.8] |
| Main再検証、画面表示の中央値 ms | 31.6 | 31.5 | 32.7 |
| Cancelから状態確定、中央値 [最小–最大] ms | 27.4 [25.4–45.2] | 27.4 [25.2–47.5] | 26.7 [25.5–45.2] |
| 保存から編集画面を開けるまで、中央値 [最小–最大] ms | 55.0 [53.0–69.8] | 62.8 [52.7–67.6] | 63.4 [60.1–66.8] |
| 初期 / warm-up後のGC後JS heap、MB | 4.22 / 8.08 | 4.25 / 8.00 | 4.25 / 8.00 |
| 再生成10回 / Cancel10回のGC後JS heap、MB | 10.29 / 10.05 | 10.23 / 10.07 | 10.22 / 10.07 |
| 別窓1回目 / 10回目close後のGC後JS heap、MB | 18.37 / 92.43 | 16.25 / 16.66 | 16.25 / 16.67 |

同一条件の短い反復では06の変更後と同じ傾向だった。最終ではWorker起動32、終了32、live 0、観測対象の製品listener残存0。再生成、取消、新規保存・開窓の各系列が終わってから採取した。cancelのタイミングで進捗イベントの数は変わる。容量計測ではJobごとにordinalを記録し、start・ready・結果/停止・terminateを照合した。古いresultを採用しない順序は既存Worker/Storeテストが補う。

各Editorで同名ウィンドウのfocus再利用を確認し、Markdown・出版の子窓も閉じ、各反復後にテストのページ数が1に戻った。次回open時のclosed登録掃除は専用Unitで検査した。最後のclosed参照は次回openまで保持され得る。Window Mapの各サイズとretaining path、子realm・DOM・GPU・プロセス全体のメモリは未計測。未保存原稿の保持は複数タブとMarkdownの競合E2Eで確認し、反復GC計測は保存済み候補で行った。

## 実候補の容量

`bareExplorationInput`の部屋数を固定し、最大512×512セル・linear・最大次数2・追加辺0・Work上限1,000万。各行は `phase08-linear-N` の1回。候補数はJobにつき1件。byteはNodeでのcanonical result全体で、Recipe export、Document、Heapやブラウザ転送の物理byteとは異なる。

| 要求部屋数 | ドメイン結果 / Work | result byte | Chromiumの受信後再検証 / 観測まで |
|---|---|---:|---:|
| 1 | success / 5,983 | 58,213 | 13.7 / 155 ms |
| 10 | success / 4,501,675 | 232,858 | 81.5 / 1,895 ms |
| 40 | success / 2,348,925 | 691,976 | 130.5 / 889 ms |
| 100 | routingで予算停止 / 8,000,003 | 42,759（失敗report込み） | 対象候補なし / 1,908 ms |
| 200 | placementで予算停止 / 8,000,003 | 18,727（失敗report込み） | 対象候補なし / 1,914 ms |
| 1、合成Catalog 190種 | success / 42,251 | 19,099,207 | 416.2 / 1,159 ms |

Nodeの終端WorkとBrowserの最後のprogressは別サンプル。100・200は `GENERATION_DOWNSTREAM_RESERVE`。直前の40室候補と保存操作が維持され、再試行の40室を保存してEditorで開けた。この試行と、100・200室の**描画専用**Preview容量テストは別。100・200室の実候補の成功転送、EntityとConnectorの最大数の組合せ、Plan/Reportの容量内訳は未評価。

19 MBは1室・未選出の合成Content Catalog。19,047,342 byteのRecipeをUIでimportし、実Workerが生成した候補をMainで復元した。大型入力を含む一連の試行では6件・最大669 msを観測した。MainのGCなしJS heapサンプルは、大型候補の表示時291.9 MB、直後の40室では306.9 MB。原因の配分、GC後の大型候補の残留、最大値や低メモリ端末での挙動は未確定。画面の「転送と応答待ち」には残差が含まれ、structured clone、store、React、SVGの個別時間は未取得。clickから観測までの時間は操作待ち込み。

## 境界・Worker Heap

- 32 MiBの判定対象はRecipe import/exportおよびWorker resultのcanonical JSON。resultの構造パーサに33,554,431 / 33,554,432 / 33,554,433 byteを直接渡し、前2つは受理、超過1 byteはサイズ拒否。受理した2つも実候補のschema復元で拒否した。境界値の検査は合成値。到達した有効候補の実測は19 MB。
- SnapshotとDungeon JSONは20 MiB。canonical JSONにはdepth 64・node 200万の制約もある。200室はProfile上の入力制約、Work上限や下流予約は生成の制約。32 MiBの値からブラウザのclone可否・プロセスメモリ・応答時間の上限は導けない。
- 7個のWorkerをChromium CDPのWorker Targetへ接続し、`Runtime.getHeapUsage`でJS heapを直接取得した。起動直後の観測で431,516〜431,904 byte、totalSize 1,048,576 byte。結果の生成中の最大値・retained size・終了後のOSメモリは未測定。終了後のWorkerに対するheap取得は本手順の対象外。取消・終了数と独立して扱う。
- 製品の上限を拡張する際は、成功境界と拒否後の状態回復、実ブラウザの処理時間・長いタスク、GC後保持を測る。固定条件の未達は、製品の上限を広げる根拠に使用しない。

## Browser matrix

| Playwright headless の7シナリオ | Chromium 159.0.8154.6 | Firefox 159.0 | WebKit 27.2 |
|---|---|---|---|
| 空LibraryでWorker生成・出力・再生成・画面遷移 | 成功 | 成功 | 成功 |
| Rich Recipeを直実行と比較、Player DOM / export | 成功 | 成功 | 成功 |
| 実Worker取消・候補保持・再生成・停止 | 成功 | 成功 | 成功 |
| 1/10/40/100/200室Preview用fixture | 成功 | 成功 | 成功 |
| 実IndexedDB・古いタブ・未保存編集・確認付き再読込とコピー | 成功 | 成功 | 成功 |
| Markdown popup・自動保存の衝突と原稿保持 | 成功 | 成功 | 成功 |
| v7データの移行、旧store隔離とrevision | 成功 | 成功 | 成功 |

失敗・skipなし。Chrome/Firefoxの配布版、実Safari、モバイル、private browsing、低メモリ環境、長時間のクロスエンジン資源測定は未実施。CIの既定Browser groupはChromiumを対象とする。[ローカル再現](reproduction.md)
