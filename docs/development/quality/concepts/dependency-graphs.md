# 依存グラフとSCC

ModuleをVertex、import/re-export等を有向Edgeとすると、Fan-outは依存先、Fan-inは利用元を表します。SCC（強連結成分）は互いに到達可能な頂点の集合です。2頂点以上、または自己辺を持つ成分は循環を含みます。

```mermaid
flowchart LR
  A --> B
  B --> C
  C --> B
  A -. type only .-> T
```

B/CはSCCですが、Aは戻る経路がないため含まれません。自前のTarjan法はDFSのindex/low-link/stackでO(V+E)です。専用ツールの解決結果にも同じ分類を適用し、単にファイル名を巡回した結果から循環数を推測しません。

TypeScriptのtype-only辺は実行時のModule初期化とは異なります。dependency-cruiserは`tsPreCompilationDeps: specify`で型を見せ、runtime解析はfalseで分けます。BarrelやDynamic importは別種として記録し、型循環を実行時の初期化不具合と同一視しません。

fixtureではLayer違反、runtime/barrel循環、型SCC、alias、dynamic、未解決を検証します。専用ツールがWorkerのnew URL辺を取得しないことも確認したため、`worker-edges.mjs`で補足し、既存監査との独立比較を残します。

DOTは全file graph、JSON matrixはdirectory単位です。巨大全体図を一枚の見栄えだけで評価せず、必要なSubsystemを絞ります。Domain→純粋Geometryの現行依存を理想図のために消さず、Domain→UI/DB等の禁止境界を実在pathへ対応付けます。
