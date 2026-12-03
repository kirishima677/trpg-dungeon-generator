# Phase 3.5の終結評価

## 製品の到達状態

開始前 `211d221` と08の `c76d149` を、同じ構文規則と範囲で比較した既存結果を使用する。08から終結の開始点まで、製品、通常テスト・E2E、主要なbuild設定とlockに差分はない。終結の確認は既存回帰と計測設備を対象とし、08の実行時の数値は当時の実測として扱う。[08の構造計測](../final-assessment/structure-and-equipment.md)・[保存済みの比較値](../../../../reports/quality/final-assessment/comparison.json)

| 製品・検証の指標 | 初期 | 08からの継承値 / 終結時確認 |
|---|---:|---|
| 製品ファイル / SLOC | 348 / 36,356 | 371 / 37,000 |
| 製品の関数数 / CC合計 | 4,271 / 11,918 | 4,357 / 12,119 |
| 製品Adjusted CC / Cognitive正値合計 | 7,647 / 7,105 | 7,762 / 7,175 |
| 最大CC / CC p95 | 186 / 9 | 88 / 10 |
| 製品内部Runtime pair / Runtime SCC | 1,749 / 0 | 1,853 / 0 |
| Node / 互換性 / Chromium | 1,287 / 129 / 4 | 1,339 / 129 / 7 |
| Golden / 固定100 Seed | 105 / 84成功・16失敗 | 同一fingerprintと全ケースを検証 |
| 元TS/TSXのCoverage | 比較可能な初期分母なし | 360ファイル、行87.11%、文84.93%、関数81.23%、分岐80.31%。Node計装の範囲 |
| 現行の必須CI / 設備fixture | 現行契約の導入前 | 必須6 group＋集約。設備Unit 32、全fixture 19、必須12 |

保存にはRevision CAS、原子的transaction、DB v8での旧writer隔離、未保存原稿保護が加わった。Generationは既存固定入力で診断・抽選・Work・結果を維持し、独立Validator/Oracleで異常を拒否する。GM/Playerは独立投影と出力検証、Workerは生成・取消・終了と候補保持を確認。責務分離と最大CCの改善とともに、保存制御・分割の結合に伴う条件の追加も発生した。加算された条件を削減と数えない。

08の実測は実Worker 32起動/終了、別窓反復後のGC後JS heap、実40室・約19 MBの候補、100/200室固定試験の予算停止と復帰、Playwrightの3エンジン各7件。32 MiBは合成の構造境界、Snapshot/Dungeonは20 MiB契約。大規模の有効候補、長期のpeak/保持、各配布ブラウザ、Browser Coverage統合の留保は継承する。今回のChromium回帰と08の3エンジン実測は別の証拠。[08のRuntime・容量・Browser](../final-assessment/runtime.md)・[独立した保証の範囲](../final-assessment/assurance-and-phase-4.md)

## 品質設備の変化

次は同じJS/TS Tooling母集団。初期21ファイル4,480 SLOCと08の61ファイル11,276 SLOCは08-Aの調和済み計測。LOC分類の Development Tool + Benchmark 19→56ファイル、4,442→11,026 SLOCとは対象が異なり、別系列。[08-Aの母集団](../../../../reports/quality/tooling-complexity-review/measurements.json)

| 指標 | 初期 | 08 | 08-B | H1後 | H2後・終結 |
|---|---:|---:|---:|---:|---:|
| JS/TS Toolingファイル | 21 | 61 | 61 | 57 | 56 |
| SLOC | 4,480 | 11,276 | 11,407 | 10,878 | 10,747 |
| 関数・評価単位 | 176 | 817 | 837 | 819 | 806 |
| CC合計 | 281 | 2,013 | 2,056 | 2,013 | 1,990 |
| Adjusted CC | 105 | 1,196 | 1,219 | 1,194 | 1,184 |
| Cognitive正値合計 | 123 | 1,135 | 1,156 | 1,140 | 1,137 |
| 実行時 / 型込み内部Pair | 同設定の実測なし | 53 / 54 | 56 / 57 | 52 / 53 | 50 / 51 |
| Runtime SCC | 同設定の実測なし | 0 | 0 | 0 | 0 |

08-B以降の累積削減は660 SLOC、5ファイル、4 npm入口、31計測単位、Adjusted CC 35、Cognitive正値19、Export 2、内部Runtime pair 6。H2では任意一括から旧ASTの子process起動を1回分離した。今回の実装・純削減は0。初期より設備は大きい。追加された必須CI、型と循環の検査、独立Oracle、レポートの出所・スコープ・鮮度・欠落の確認が費用を伴う。H1とH2で旧用設備を取り除き、初期の計測・証拠は固定Refに保全した。[08-Bの計測](../../../../reports/quality/tooling-simplification/metrics.json)・[H1](../tooling-retirement-h1/README.md)・[H2](../tooling-retirement-h2/README.md)

同じ結果件数でも、失敗、未計測、比較不能、解消を別の状態として判定する。15必須結果は実行時とCIで独立に照合し、負対照とMicro/Historicalが検出能力を補う。任意解析は現行19 Tool、旧ASTの個別6出力を継続。広範な再編C-Sを行う費用に見合う追加効果は確認できなかった。全領域の将来の保守工数とAIのContext負担は未計測。

## 工程ごとの成果

| 工程 | 成果 |
|---|---|
| 01、02 | 初期の状態とGoldenを取得し、静的解析、Coverage、文書管理、ADR、CIを運用に入れた |
| 03 | Lost Updateを再現・修正。CAS、原子的保存と旧DB互換を検証 |
| 04、04-A | Validator/preflightの責務と順序を追跡。複雑性・結合・独立性の費用を評価 |
| 05、06 | 保存・会計・readonly所有権、React購読と別窓・Workerの寿命を検証 |
| 07、08 | 拒否経路、Evidence、解析Goldenを確認。初期からの構造・製品回帰とRuntime・容量の限界を実測 |
| 08-A、08-B | 設備のHotspotと結合を監査。未計測の誤解消を修正し、必須結果を独立確認 |
| 08-C1 | 設備要求・再現性・代替・費用からC-Rを選択 |
| C2-01、C3-01 | H1 529 SLOCと4入口を退役し、旧Native・旧ブラウザ・旧保存probeを固定Refで確認 |
| C2-02、C3-02 | H2 131 SLOCと一括起動を削減。現行独立監査と過去7出力を保持 |
| C2-03、C3-03 | D1/R1/P1の判断、Full Audit、現行の再適格性とPhase 4引継ぎ |

詳細と出典は [既存ロードマップ](../../../development/quality/phase-3.5-roadmap.md) と [Finding対応](../finding-status.md) を参照。
