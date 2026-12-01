# React・Zustand・Workerの前後計測

Before `055c639924f515aa01bef93b766cbfc451b02dc6`、After製品 `273b1c3d90f4dcf4483e9d6ccf2484ffefdd6125`。比較条件、分布、対象関数のline/column、到達辺、coverage分母、実行結果は[比較JSON](../../../../reports/quality/react-worker/comparison.json)を参照。Afterの文書・比較結果の追加はSource計測から独立している。

## 静的複雑度・依存

| 指標 | Before | After |
|---|---:|---:|
| Production Files / SLOC | 370 / 36,952 | 371 / 37,000 |
| React SLOC | 8,337 | 8,382 |
| Store SLOC | 814 | 814 |
| Worker SLOC | 426 | 426 |
| Production関数数 | 4,350 | 4,357 |
| CC合計 / Adjusted | 12,112 / 7,762 | 12,119 / 7,762 |
| CC p95 / p99 / max | 10 / 24 / 88 | 10 / 24 / 88 |
| CC>15 | 117 (2.69%) | 118 (2.71%) |
| Cognitive正値合計 | 7,171 | 7,175 |
| React関数数 / Adjusted / Cognitive正値合計 | 1,660 / 1,846 / 1,203 | 1,667 / 1,844 / 1,204 |
| Store関数数 / Adjusted / Cognitive正値合計 | 81 / 169 / 143 | 81 / 169 / 143 |
| Worker関数数 / Adjusted / Cognitive正値合計 | 22 / 60 / 61 | 22 / 60 / 61 |
| Runtime SCC / 禁止依存 | 0 / 0 | 0 / 0 |
| ESLint既存指摘 / 既存型診断 | 2,750 / 59 | 2,742 / 59 |
| Node authored line / statement coverage | 86.98% / 84.80% | 87.06% / 84.88% |
| Node authored function / branch coverage | 81.18% / 80.17% | 81.23% / 80.23% |

ProductionのCC合計+7は関数のbase+7。Adjustedは対象全体で同じ。ReactではWorkspaceの51/12（CC/Cognitive）が32/7、JobControlsが16/4、Progressが2/1へ移る。親の不要な候補guardを減らし、Recipe確認のcallbackと表示selectorの責務を残す。設定は18/5のまま。CC>15の純増1は既存条件をまとめたJobControlsの16で、分割後もWorkspaceの32が残る。ウィンドウ関数は5/3→7/6で、閉じた登録を確認して削除するloopとifが必要。ReactのCognitive +1と合わせて全体+4。悪化は **Explained and Accepted**。条件の移動、関数base、解放の新条件を区別し、全体の複雑性を減らしたとは扱わない。

Production p95の順位は4,133→4,140で値10。p99順位4,307→4,314で値24。全関数Cognitive統計は欠測のためnull。scope分類はProductionの下位の重複集計。TestとToolingは別。ReactのGPU描画費用と非同期契約の数は静的指標に含まれない。

Workspaceの直接内部fan-outは13→12、推移runtime到達は214→215、型込み219→220。JobControls新規辺を経由したWork購読に表示責務が移った。新規JobControlsは直接5、runtime到達37、型込み178で型barrelの到達を含む。Storeには新しい型利用元が1つ、Workerの依存辺・SLOCは同じ。Window関数は同じ呼出場所で走査が増え、追加の呼出helperはない。全JS実行時の呼出graphや全部のclosure同値は未計測。分割のlineageは型・名前だけでなく差分のJSX・条件とテストで確認した。

Nodeのfile範囲と実ブラウザの適用範囲を分離した。必要な箇所のbranch offsetをJSONへ保存し、file率を個別関数率へ転記しない。既存F1の到達しない拒否は残る。Workerも予期せぬ全ブラウザ故障を網羅するわけではない。復元中の取消テストは意図したdetachへ実際に到達する。

## 実行時

macOS arm64、Chromium headless 159.0.8154.6、1500×1000、Node v26.13.1、本番Vite、固定seed `generation-ui-0` の7部屋。初回と最初の再生成をwarm-upとして別記録。各系列10回。中断は200部屋要求の固定Recipeをimportし、実進捗を待って止める。別窓系列はさらに10個の異なる候補を保存し、同名Editorのfocus再利用とMarkdown・出版の開閉からEditorを閉じるまでを実行。各系列で製品Workerを置換せずイベントを数えた。[実サンプルと環境](../../../../reports/quality/react-worker/README.md)。

| 観測（ms、中央値 [min–max]） | Before | After |
|---|---:|---:|
| 再生成操作→候補 | 206.0 [201.2–216.9] | 204.5 [200.2–221.7] |
| 7部屋のMain再検証（画面の0.1 ms表示） | 31.6 [31.3–33.2] | 31.5 [31.0–32.9] |
| 中断操作→終端・候補保持 | 27.4 [25.4–45.2] | 27.4 [25.2–47.5] |
| 保存操作→編集画面で開ける状態 | 55.0 [53.0–69.8] | 62.8 [52.7–67.6] |

操作時間には自動操作の待ち時間を含む。単一セッション各10回で分布が重なり、保存中央値+7.8 msを速度退行と認定できない。DB経路は技術的には同一だが、長期/他規模での差は未評価。反復完了時の両方でWorker 32起動/32終了/残存0、登録した製品Worker listener残存0。進捗到達数の差（456/454）は中断タイミング依存。同一Workerの時間保証ではなく、時間やイベント数をGoldenに混ぜない。Main pageの観測long taskは1件ずつ（両方61 ms）。Worker側時間や全PageのMain占有率、レイアウト/paintを推測で補わない。

| CDP JS heap after GC（十進MB） | Before | After |
|---|---:|---:|
| 初期 | 4.22 | 4.25 |
| 2回warm-up後 | 8.08 | 8.00 |
| 再生成10回後 | 10.29 | 10.23 |
| Cancel10回後 | 10.05 | 10.07 |
| 別窓1回目のclose後 | 18.37 | 16.25 |
| 別窓10回目のclose後 | 92.43 | 16.66 |
| 編集画面へ移動し、新realmで取得 | 3.38 | 3.37 |

各操作のUI完了を待ち、`Runtime.getHeapUsage`→`HeapProfiler.collectGarbage`→`Runtime.getHeapUsage` を実行。別窓のclose後にはPlaywright側でpage数1も確認した。変更前は別窓ごとに約8.2 MBが増え続け、Afterの同区間は16.25→16.66 MB。開窓前のclosed登録掃除と負対照は原因の切り分けを支える。一方、JS engine・子realm・意図したキャッシュの寄与は分解しておらず、特定のRetainer/Detached DOMのpathやOS全体の使用量は測っていない。生のbefore-GCサンプル最大は離散的な観測最大。最後のclosed参照が次回openまで残る。全ブラウザにおけるリーク解消の保証はしない。

生成、取消、Editor/Markdown/出版切替は実際に反復した。DocumentのPiece大量編集・Undo/Redo、Markdown編集競合、Previewのパン/ズーム/選択は既存Node/E2Eの機能回帰と区別。Piece大量編集や印刷のヒープを同じ反復で測っていない。既存のPreview測定は1/10/40/100/200部屋の描画専用fixture。実際に40〜200部屋の検証済み候補を受信してApplyした計測、Worker heap、Firefox/WebKit/Safariは未評価。

## 計測設備の再現性

Node 26.13.1、TS 6.0.3、ESLint 10.16.0、SonarJS 4.2.3、同じlockと品質設定。Before/After各Refで `analyze:all` と `analyze:complexity` のCC/Cognitiveの配列（座標を含む）とsummaryが完全一致。時刻やtoolの実行時間は除く。比較ツールはcomparable。04-Aのp95が9→10、順位4,114→4,132、afterのCC≤9が4,124。05のbase+1/Adjusted0を既存rawから集計し直した。異なる定義で採った古いAST補助CCは比較に使用していない。正式な品質閾値を増やしていない。

既存手順で数値・分布・追加の調査箇所を抽出できた。JSXの抽出意味、Window所有と実行時の解放タイミング、未到達の原因は人手で評価した。今回の追加観点は、関数ライン分割からだけでは分からない「購読commitとDOM」「解放観測とGC/retained」「観測不能値」の区別。別Skillを増やさず、3.5-07で履歴事例のfixture化と再計測の契約を検討する。チーム間判断の完全一致と時間短縮は未評価。
