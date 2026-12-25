# Documentation Policy

現行の構造資料はコードと同じPRで更新します。特定commitの監査値や過去Baselineは履歴として保持します。古い測定値を現在値へ書き換えません。Acceptedの判断変更は新ADRで追跡します。

各PRで`Updated`、理由付き`Not Applicable`、利用者の明示承認と追跡Issueを伴う`Deferred by Explicit Approval`のいずれかを報告します。軽微な変更へ意味のない文書変更を要求しません。

| 変更 | 対応する現行資料 |
|---|---|
| Domain/Instance/Snapshot | [Domain Model](../../architecture/domain-model.md) |
| Module/依存 | [Catalog](../../architecture/module-catalog.md)、[System](../../architecture/system-overview.md) |
| Generator/Algorithm/Profile/Work | [Generation索引](../../architecture/generation/README.md)、既存の各Generator API資料 |
| Repository/Schema/Markdown | [永続化](../../architecture/application-persistence.md)、[Schema Evolution Policy](schema-evolution-policy.md)、関連の互換性資料 |
| React/Store/Worker | [React・Worker](../../architecture/react-state-worker.md)、操作変更はUser Guide |
| Publication/Security | [公開境界](../../architecture/publication-security.md) |
| Tests/開発・品質 | [テスト構造](../../architecture/test-architecture.md)、本ディレクトリ |
| 開発環境/Build/Release/成果物 | [ローカル環境のセットアップ](../local-environment-setup.md)、[Release Engineering](../release-engineering.md)、[AWS Sandbox Deployment](../aws-sandbox-deployment.md)、関連ADR |
| 重要判断/負債 | [ADR](../../adr/README.md)、Finding tracker |

`docs:check`は全Git管理・非ignored新規Markdownの構文、相対リンク、Markdown anchor、URI encoding、パスの大小文字、図、ADR、Workflowを確認します。負のfixtureは通常検証から隔離します。既存Markdownスタイル違反は個別Baselineへ残しますが、壊れたリンク/ADRを新しく許可しません。

コードへの確実な参照は次の記法です。repository rootからのpathで、`#`以降はトップレベル宣言またはexport名を指定します。

```text
<!-- code-ref: scripts/quality/core.mjs#evaluateGate -->
<!-- code-ref: src/model/types.ts -->
```

TypeScript Compiler APIで型、関数、Component、alias/re-export等の存在を確認します。自然文やサンプル中の任意のinline codeを全て実在pathとみなしません。動的生成名・深い局所symbol・実装の意味的整合はレビュー対象です。

Mermaidはローカルparserで構文を検証します。パース成功は図の見やすさ・実装との意味的一致の保証ではありません。相対リンクはGitHub形式の見出しslugを検査します。任意HTML全体のanchorやリモートサイトの内容は通常gateでは取得しません。

`docs:external-links`はlycheeによる任意のネットワーク観察で、timeout/rate limit/認証等を恒久的リンク破損と区別します。`docs:textlint`は日本語文章のadvisoryです。コードや技術語への誤検出を吟味し、結果だけで一括書き換えしません。
