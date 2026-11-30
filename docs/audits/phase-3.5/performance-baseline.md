# 品質・生成・描画・Bundleの基準

対象: `211d221`、2026-11-30。As-Isの確認と後続案を分けます。関連: [監査索引](README.md)、[Finding](findings.md)、[Architecture](../../architecture/README.md)。

## 環境と条件

| 項目 | 記録 |
|---|---|
| os | darwin |
| release | 25.6.0 |
| arch | arm64 |
| cpu | Apple M4 Max |
| logicalCpus | 16 |
| memoryBytes | 68719476736 |
| npm | 11.20.0 |
| lockfileSha256 | a55f961e67d68ab1c20cf967a43d4c5b3e6e4c6f31d8718efb8624378299a473 |

Browserは実起動probeでChromium 159.0.8154.6、Playwright 1.65.1。Node/TS/OS/CPU/メモリ/lock hash/実行引数は[manifest](../../../reports/audit/baseline-manifest.json)へ保存しています。各runner内のコマンドは順次ですが、ホストの他プロセス負荷は統制していません。各測定1回、専用warm-upなし。Node testファイル間は既定の並列です。異なる環境の値へ自動回帰判定をしません。

| 品質コマンド | exit | wall ms |
|---|---|---|
| typecheck | 0 | 2883.04 |
| lint | 0 | 185.45 |
| tests | 0 | 16446.35 |
| build | 0 | 3193.95 |
| diff-check | 0 | 7.37 |

Native Coverage実行は約24.62秒、成功1,287件。ただし1,227 module URLが315 source pathへ対応し、912件の重複計上があるため、authored source Coverageは未確定です。raw率をテスト網羅率として公表しません。[coverage.json](../../../reports/audit/coverage.json)に欠測と理由があります。

E2Eは4件成功、runner wall 15.11秒（2 buildとserver起動を含む）。互換性subsetは129件成功、1.52秒。CI実行時間は管理下CIがないため未取得です。

## 固定Seed生成

Phase 3-10の既存corpus/Seedを利用し、100例中84成功、16失敗でした。候補(Documentまで)を分母にします。105ケース全体のfingerprintは `9f33e72f5db513db41499e2ee15f64f25fdc3dad337f74a2d9d8449522fcf871`。再実行比較は完全一致しました。[Golden comparison](../../../reports/audit/generation-comparison.json)。

100例の全体時間は平均148.01ms、中央値141.17ms、nearest-rank p95 219.23ms。Recipe準備、Application内Context/生成/Assembly、Stage progress境界の時間、retry、Workは[generation-performance](../../../reports/audit/generation-performance.json)です。Identity/Plan/Report/Workと実時間を別ファイルにしています。

| 代表規模 | 状態 | 全体ms | Work |
|---|---|---|---|
| size-1 | success | 31.98 | 10791 |
| size-8 | success | 496.23 | 1942471 |
| size-32 | budget-exceeded | 1048.57 | 8000003 |
| size-96 | budget-exceeded | 1336.39 | 8000003 |
| size-200 | budget-exceeded | 1387.76 | 8000002 |

1/8/32/96/200は既存city benchmarkの代表Seedを再利用しました。大規模のbudget-exceededは、このProfile/Seed/予算での最終生成結果です。解の不存在や200部屋Preview不能を意味しません。

## 本番UI・Worker

通常の7部屋Candidateについて、今回の再測定は以下です。転送/dispatchは残差で、structured clone単体の時間ではありません。

```text
起動
15.6 ms
Recipe検証
1.9 ms
Context構築
2.0 ms
統合生成
120.3 ms
Document組み立て検証
5.4 ms
受信後の再検証
33.8 ms
転送と応答待ち
5.2 ms
全体
184.5 ms
```

| 操作 | wall ms |
|---|---|
| saveMs | 63 |
| navigationAndReloadMs | 1678 |

中断から停止表示は40ms。実ジョブ反復のWorker auditは{"created": 5, "terminated": 5, "live": 0, "messages": 90, "progress": 81}。終了/解放の機能確認であり、OS/GCの保持heapを測ったものではありません。保存/遷移の時間は自動操作、DOM待ち、別窓reloadも含みます。

## Preview容量（通常生成から分離）

| 部屋数 | 初回render ms | zoom | select | layer | pan |
|---|---|---|---|---|---|
| 1 | 17.2 | 29 | 7 | 34 | 37 |
| 10 | 5.8 | 30 | 4 | 30 | 30 |
| 40 | 12.1 | 42 | 6 | 42 | 30 |
| 100 | 24.9 | 32 | 7 | 27 | 31 |
| 200 | 44 | 35 | 12 | 45 | 39 |

既存の検証済み一本道配置/Assembly fixtureを実際のPreview componentへ渡します。生成の探索失敗を描画測定の失敗としません。初回はReact flushから次frame、操作はdriver/schedulingを含みます。200部屋の複雑な分岐・巨大Piece・大量Entity、完全候補のMain復元/保存、React Profiler、retained heapは未測定です。全体Fitでは横長の一本道は細くなり、選択部屋への移動・拡大で確認します。

## Bundle

| 項目 | raw bytes | gzip bytes |
|---|---|---|
| Main全JS chunk合計 | 1628766 | 529300 |
| CSS合計 | 34870 | 10328 |
| Worker | 345694 | 97084 |

Main合計は一画面の初回転送量ではありません。Workerは別pipelineなので別集計です。全chunk、dynamic import、module内訳、Brotliは[bundle.json](../../../reports/audit/bundle.json)へ記録しています。`renderedLength`はbundler報告の長さで、packageごとの実gzip占有ではありません。Dependency寄与はmodule内訳を集計する補助値で、正確な圧縮byte配賦とは区別します。

| 主なchunk | raw | gzip |
|---|---|---|
| assets/MarkdownEditorWindow-Dg1HBEHm.js | 333309 | 108950 |
| assets/GenerationWorkspaceWindow-DB96elZp.js | 233254 | 64209 |
| assets/PublishMapRenderer-BdfIco47.js | 200155 | 61875 |
| assets/index-B6U2Da3H.js | 198838 | 62390 |
| assets/db-DncXwafT.js | 154991 | 48186 |
| assets/PublishingWindow-C4ySJhsn.js | 108124 | 36922 |
| assets/markdownRender-CoDfu7Qf.js | 71091 | 24008 |
| assets/generationInputReader-CyX9s24B.js | 51457 | 16637 |

`windowLoading`テストは初期entryと各画面が不要な他画面/EasyMDEをeager loadしないことを検証します。今回はBundle削減・依存更新を行っていません。
