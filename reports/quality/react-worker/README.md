# Phase 3.5-06の機械可読資料

[結果・マージ評価](../../../docs/audits/phase-3.5/react-worker/results.md)、[計測の解釈](../../../docs/audits/phase-3.5/react-worker/measurements.md)、[再現手順](../../../docs/audits/phase-3.5/react-worker/reproduction.md)。

- [比較と検証](comparison.json)は計測条件、複雑度の分布、対象関数座標、結合とcoverage、品質差分、再現性を含む。
- [変更前](runtime-before.json)と[変更後](runtime-after.json)は同じ本番モードのChromiumで取得した3シナリオ各10反復のサンプル。Candidateの本文やRecipe中身は保存しない。
- [ブラウザ回帰計測](browser-e2e.json)は単発の大規模PreviewとWorker E2E。どのタイミング値も正式な品質閾値にしない。

大容量のHTML、Trace、Raw log、CDP Heap SnapshotはGitに含めない。JS heapはCDPの値で、Workerのheap、個別ObjectのRetained Size、プロセスRSSまたは真のPeakは未測定。
