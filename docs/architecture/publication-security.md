# 公開Projectionと入力境界

対象: 現行TRPG Dungeon Editor。調査基準: `211d221`（2026-11-30）。以下はAs-Isです。改善案は[監査Finding](../audits/phase-3.5/findings.md)へ分離します。

同じGMブラウザ内のPlayer Previewと、配布ファイルからの情報除去は別の境界です。前者は表示確認で、アクセス制御ではありません。認証・サーバー側権限管理の実装はありません。

```mermaid
flowchart LR
  Raw["GM DungeonDocument / Candidate"] --> GM["GM projection"] --> GMFile["GM artifacts"]
  Raw --> Filter["Player allowlist projection"]
  Filter --> Safe["Anonymous map / public descriptions / independent briefing"]
  Safe --> Renderer["SVG / sanitized HTML / sheet renderer"]
  Renderer --> Public["Player artifacts"]
  Raw --> Project["Full project JSON - GM only"]
  Safe -. "no raw Recipe, report, GM notes" .-> Public
```

| 経路 | 現在の保護・注意 |
|---|---|
| 地図 | `buildPublishDocument`が秘密Connectionを先に除去し、接続口と匿名IDを再構成。`fixedRoute`を保持して公開側Network/開口を構築 |
| 部屋情報 | 出版オプションで番号・名称・説明を選択。GM NotesやタグはGM経路限定。全ての部屋形状は公開される設計で、未発見部屋のfog-of-warではない |
| Entity / Encounter | 公開範囲を抽出段階で判定し、公開説明とGM内部情報を分離。件数やSnapshot経由の漏洩も回帰テスト対象 |
| Faction | GM支配Overlayと公開勢力ガイドを分ける。支配InstanceとEntity所属を同一視しない |
| Generation Preview | Playerではフォーム・Inspector・Report・履歴・GM出力操作自体を外し、独立モデルを描画。私的部屋ラベルは空にする |
| Scenario | `buildPlayerBriefingProjection`は公開説明から構成。GM Markdownの非表示処理で代用しない |
| Project JSON | 完全な制作データ。Player用ではない。Recipe・Plan・ReportもGM専用 |
| ZIP | audienceと収録オプションを検証し、同じSnapshotから作成。PlayerへGM/制作データを混ぜる設定を拒否 |

Markdown変換は`editor/markdown/markdownRender.ts#renderMarkdownToHtml`です。通常編集Previewとpublication modeを区別し、出版時はHTMLタグ・属性・URLのallowlistを適用して画像や外部リソースの自動取得を防ぎます。公開リンクを利用者が押して移動することまで禁止する設計ではありません。SVGは既存rendererのescaped markupで作り、任意の外部SVGをそのまま挿入するImportはしていません。

| 未信頼入力 | 主な入口・上限・検証 |
|---|---|
| Document JSON | `utils/exportImport.ts#parseDungeonJson`、重複JSON key拒否、20 MiB、版と全体参照検証、旧版の明示移行 |
| Recipe JSON | `generation/recipe.ts#parseRecipeJson`、32 MiB、canonical深さ64/200万要素、予約key/特殊prototype/循環の拒否、Fingerprintと版検証 |
| Library JSON | 各`*Json.ts`とNormalizer、モデルごとのサイズ・数量・参照チェック。Source定義とSnapshotを区別 |
| Worker Message | protocol形・版・jobId・数値・配列、開始Recipeと結果の一致、候補の意味検証。cloneで保存能力が残ると仮定しない |
| ファイル名・HTML | 出版ファイル名の正規化、HTML/Markdownのescape・sanitize。出力形式ごとのテストを参照 |

公開Projection同士の共通化は、GM専用属性の存在をPlayerへ戻すリスクがあります。独立Projectionとprivacy sentinelテストを残します。今回は確認した経路・テストで新たな公開情報漏洩を再現していませんが、全入力の安全性を数学的に証明したものではありません。URL・巨大入力・全ブラウザの包括的fuzzingは未実施です。

コード: [publishDocumentBuilder](../../src/publishing/publishDocumentBuilder.ts)、[generation preview](../../src/generation/workspace/preview.ts)、[scenario projection](../../src/model/generation/scenario/projection.ts)、[markdownRender](../../src/editor/markdown/markdownRender.ts)、[exportImport](../../src/utils/exportImport.ts)。検証: [entityPublishing](../../tests/entityPublishing.test.ts)、[generationWorkspaceUi](../../tests/generationWorkspaceUi.test.ts)、[E2E](../../e2e/generation.spec.ts)。

関連: [全体索引](README.md) / [変更ガイド](change-guide.md)。制約: 将来のサーバー、Tauri、プラグインは実装済みとして扱いません。
