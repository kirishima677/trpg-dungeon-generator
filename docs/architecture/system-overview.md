# システム概要と実行境界

対象: 現行TRPG Dungeon Editor。調査基準: `211d221`（2026-11-30）。以下はAs-Isです。改善案は[監査Finding](../audits/phase-3.5/findings.md)へ分離します。

ブラウザ内でダンジョンを手動編集・自動生成し、ライブラリ、Markdown、地図・ガイド・印刷用HTML・ZIPを管理します。ネットワーク上のアプリケーションサーバーへDocumentを保存する実装はありません。IndexedDBとダウンロードしたファイルが保存先です。

```mermaid
flowchart LR
  GM["GM"] --> Browser["Browser / React App"]
  Browser --> Editor["Dungeon Editor"]
  Browser --> Generation["Generation Workspace"]
  Browser --> Library["Library Editors"]
  Browser --> Markdown["Markdown Editor"]
  Generation --> Worker["Web Worker"]
  Editor --> DB[("IndexedDB / Dexie")]
  Library --> DB
  Markdown --> DB
  Generation --> DB
  Browser --> Import["JSON / Markdown Import"]
  Browser --> GMFiles["GM JSON / HTML / SVG / ZIP"]
  Browser --> PublicFiles["Player HTML / SVG / ZIP"]
  PublicFiles --> Player["Player"]
```

`src/App.tsx`のquery parameterによるlazy画面切替が入口です。`src/main.tsx`はReactを起動し、`WindowLoader`が読込中・例外を表示します。通常Editor、各定義管理、出版、Markdown、生成は別エントリ画面です。生成済みDocumentの`dungeonId`を指定すると`SavedDungeonWindow`が保存データをロードしてからEditorを起動します。

```mermaid
flowchart TD
  UI["Presentation: components"] --> ES["Editor Store"]
  UI --> GS["Generation Store"]
  UI --> Repo["Concrete Repositories"]
  GS --> Client["Worker Client"]
  Client --> W["Worker Handler"]
  W --> App["Generation Application Service"]
  GS --> App
  App --> D["Domain Models / Generators"]
  App --> Port["GeneratedDungeonRepository interface"]
  Repo -. "createGenerated implementation" .-> Port
  Repo --> DB[("Dexie / IndexedDB")]
  D --> Pure["Pure Geometry in editor/ and utils/"]
  UI --> Pub["Publication projection and rendering"]
```

これは理想化したClean Architectureではありません。UIは具体的Repositoryを直接利用し、Applicationの明示的な抽象ポートは生成保存など一部です。DomainはReact・Zustand・IndexedDBへ依存しませんが、`editor/`名のディレクトリにある純粋Geometryを利用しています。現在の依存を隠して逆向きに描いていません。

実行時のWindow/Worker境界とimportレイヤーは異なります。WorkerはApplication経由でDomainを実行し、Repositoryを書き込みません。実importの完全な辺集合は[dependencies.json](../../reports/audit/dependencies.json)、画面間のeager load保護は[windowLoading.test.ts](../../tests/windowLoading.test.ts)を参照してください。

関連コード: [App](../../src/App.tsx)、[Editor](../../src/components/editor/Editor.tsx)、[generationService](../../src/application/generation/generationService.ts)、[architecture tests](../../tests/architecture.test.ts)。

関連: [全体索引](README.md) / [変更ガイド](change-guide.md)。制約: 将来のサーバー、Tauri、プラグインは実装済みとして扱いません。
