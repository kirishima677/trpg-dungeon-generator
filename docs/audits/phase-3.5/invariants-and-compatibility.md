# 保護する不変条件と比較基準

対象: `211d221`、2026-11-30。As-Isの確認と後続案を分けます。関連: [監査索引](README.md)、[Finding](findings.md)、[Architecture](../../architecture/README.md)。

| 保護対象 | 実コード・保証手順 | 比較・関連テスト |
|---|---|---|
| ID・参照 | `dungeonValidation`, `connections`, `factionState`, `encounter/state` | duplicate/dangling参照拒否、既存Document往復 |
| Snapshot独立 | Normalizer/Factory、frozen Recipe、深いコピー | 入力/定義更新後にInstanceが変わらないこと |
| Connector | endpointsの存在・同じport重複使用禁止 | connections、Graph matching、Placement/Route Validator |
| Geometry | 実占有、回転min offset、clearance、固定route | integratedRouting、cell/mask oracle、manual edit後の失効 |
| Random | xoshiro版、Seed/path encoding、抽選範囲・消費順 | vectors、sampling、固定105ケースのstage hash |
| 探索順 | stable ID順、候補列挙、重み、tie-breaking | Plan hash、selectedAttempts、retry履歴 |
| Work | 消費箇所・局所/総view・返金なし | Report hash、Work内訳、budget boundary |
| Checkpoint | Recipe/版/prefix identity、対象以降の無効化 | integratedControl / RetryRegression |
| Stage失敗 | proven-impossibleとsearch/budget/cancelを区別 | 16既存失敗を失敗のまま記録。自動fallbackで偽成功にしない |
| Faction | 支配・係争・無所属、関係unknown、所属とは別 | Faction Oracle、Document参照・公開Guide |
| Encounter/Entity | Role Binding、必須容量、Groupとquantity、Origin | Encounter Oracle、改変Plan、旧版Snapshot |
| Scenario | 事実と提案、通常到達性、依存条件、公開文 | Scenario Oracle/Privacy、Markdown hash |
| Assembly | Definition IDと新Instance IDの分離、意味比較 | normalizedDocumentHash、ID Mapping、fixed route/cells |
| Apply | 新規作成のみ、一行transaction、冪等/競合・rollback | integratedPersistence、保存失敗後再試行 |
| Markdown | Map部分保存と本文更新を分離 | 保存probe、別窓/E2E、出版Snapshot |
| Editor履歴 | Domain操作と最大50履歴、view/selectionは別 | dungeonCommands、Store回帰、Undo/Redo |
| Generation UI | Draft revision、1 active job、2候補/20履歴 | store/UI、StrictMode、遅延result、保存中切替禁止 |
| Worker | 実module Worker、job/版/shape、terminate、clone再検証 | Node実Worker、bad messages、production E2E |
| 公開分離 | Player allowlistと独立Briefing、GM JSON/Recipeを分離 | privacy sentinel、SVG openings/masks、HTML/ZIP、Player DOM |

型だけで保証されるもの、Normalizer/Validatorで保証されるもの、Use Case/Repositoryで保証されるものを混同しません。IndexedDBは外部キーを自動保証しません。AUDIT-001のstale構造保存は、この表で「保証済み」とは扱いません。

[Golden](../../../reports/audit/generation-baseline.json)には既存100 Seedに加え代表サイズ5例、計105例を保持しました。成功はPlan/各Stage/Report/GM・Player Markdown/正規化DocumentのSHA-256、失敗はstatus・Work・diagnostics/retryを比較します。Documentは監査だけの安定ID Factoryと固定Clockを注入し、UUID/実時刻を比較へ混ぜません。巨大Plan全文は新たに大量登録しません。

Goldenの更新は明示的captureで、既存ファイルを更新するにはさらにreplaceが必要です。比較は差分を示して不一致で終了し、基準を自動で書き換えません。Generatorアルゴリズム、Random path、Schema、Work等の意味を変えるなら独立した仕様変更として扱います。

既存互換性テストのsubsetは[compatibility.json](../../../reports/audit/compatibility.json)へ保存しました。旧Document Import、Export/Import、fake IndexedDB保存・rollback・再読込、Geometry、Faction/Encounter参照、Origin、Markdown、Snapshot、Command/Undo、GM/Player・Packageを含む129件が成功しました。これは全ての過去ユーザーデータの実物を検査したという意味ではありません。
