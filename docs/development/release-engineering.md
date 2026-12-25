# Build & Release Engineering

対象は配信候補の作成と検証。設計判断は[ADR-0025](../adr/0025-immutable-release-artifacts.md)。AWSの試験環境・Deployは[AWS Sandbox Deployment](aws-sandbox-deployment.md)に分離した。GitHub Releaseへの公開、認証・署名鍵の管理は別工程であり、現在のコマンドはAWSやGitHubへ書き込まない。

## ローカルとCIの共通手順

ツールの準備は[ローカル環境のセットアップ](local-environment-setup.md)を参照する。Nodeは[.node-version](../../.node-version)、npmは[package.json](../../package.json)のpackageManagerで固定する。macOS/LinuxのGit、tar、Node、npmを使い、npmがlockfileの取得・インストールを完了できる環境を用意する。通常開発の `npm run build` は従来どおりViteのdistを作成する。

1. リリース対象のコミットをcheckoutし、`package.json` と `package-lock.json` の版を一致させる。リリース版を付ける場合は版更新も先にコミットする。候補生成時に版の自動増分やGit tag作成は行わない。
2. [品質ゲート](quality/quality-gates.md)を実行し、対象commitに対する結果を確認する。DBまたは保存データの変更がある場合は[Schema Evolution Policy](quality/schema-evolution-policy.md)の互換性・復旧要件を満たす。候補生成コマンド自体は品質ゲート成功やリリース承認を証明しない。
3. cleanなcheckoutから次を実行する。既存の未管理・無視ファイルやdistを配布物に流用しない。

```bash
npm run release:build
npm run release:verify -- "release-artifacts/trpg-dungeon-generator-v0.1.0-$(git rev-parse HEAD)"
```

`release:build` はGitの対象commitから一時ディレクトリへ `git archive` で抽出し、新規環境で `npm ci --include=dev --no-audit --no-fund`、`npm run build` を実行する。Node/npmの版、package/lockの名前・版の一致、clean checkoutを検査する。外部の `VITE_*` 環境変数による上書きを拒否し、TZをUTC、SOURCE_DATE_EPOCHをcommit時刻とする。プロジェクトの `.env` はGitに含まれていないため、通常のローカル用ファイルは抽出されない。npm registry/cacheなど利用可能性とインストールの成否は実行環境に依存し、失敗はそのまま終了する。

`-- --out directory` で出力先の親ディレクトリを変更できる。既に同じ版・commitのディレクトリがある場合は上書きせず失敗する。比較時は別の出力先を指定する。ネットワークなしで実行する場合、必要な全依存が取得済みのnpmキャッシュを明示し、npmのoffline設定を利用できる。依存が欠けていれば失敗し、現在のnode_modulesにFallbackしない。

## 配布候補の構造

```text
release-artifacts/
└── trpg-dungeon-generator-v0.1.0-<full-commit-sha>/
    ├── dist.zip
    ├── release-manifest.json
    ├── sbom.cdx.json
    └── SHA256SUMS
```

| File | 契約 |
|---|---|
| dist.zip | 静的配信用のdistだけをルート相対で格納。HTML、JS/CSS、Worker、既存素材を含む。ソース、node_modules、ローカル環境設定、利用者DBは含めない |
| release-manifest.json | 形式版1、Application名/版、全commit SHA、commit日時、Node/npm、OS/architecture、lockfile SHA-256、ZIP/SBOMと全配信fileのpath・size・SHA-256 |
| sbom.cdx.json | npmのlockfileから作るCycloneDX runtime依存Inventory（dev依存除外）。bundleに実際に含まれるコードの完全なSBOMではない |
| SHA256SUMS | ZIP・SBOM・ManifestのSHA-256を記録する整合性検査用のsidecar |

生成された候補はGitへ追加しない。すべてのfileの作成・検証が完了した候補を整合性検証済みとする。途中失敗は非0で終了し、同一IDの既存候補を変更しない。品質ゲートと承認を別途確認してから配備する。

## 再現性・検証・リリース契約

ZIPの収録順、mtime、OS/permissionを固定し、同一内容のdistを同一ZIP bytesにする。圧縮実装自体も既存lockfileのfflateを使う。サイズ上限128 MiB、最大10,000 filesに限定し、symlink、危険なpath、entry point欠落を拒否する。この上限は配布ツールの制約で、Document/Recipe/生成の上限を変更しない。

同一commit・依存・toolchain・OS/architectureで2回の隔離ビルドを行い、ZIP SHA-256とManifestの全配信file digestが一致することを確認する。異なるOS/architectureでの同一byte列は保証しない。npm SBOMは生成時刻や識別子を持つため、SBOMおよびそれを参照するManifest/チェックサムのbyte一致は主張しない。ZIPの再現性と補助証拠の同一性は分けて評価する。

```bash
npm run release:build -- --out release-artifacts/repro-a
npm run release:build -- --out release-artifacts/repro-b
```

両候補の `dist.zip` のhashを比較する。`release:verify` はZIPとSBOM・Manifestとchecksumの整合、ZIP内の配信fileの件数・サイズ・hashを独立に再計算する。tarを使ったsource抽出はコミット済み入力に限る。任意の外部ZIPの安全な取り込み機能ではない。checksumだけでは改ざん者がすべてのsidecarを差し替えることを防げないため、成果物の出所と配布権限を検証する仕組みは後続の配布工程で決める。今回、署名・SBOMの完全な仕様検証・脆弱性なしの保証・CIでの公開は導入していない。

Build Once, Deploy Manyの原則で、配備環境ごとに再ビルドせず検証済みZIPを使う。アプリケーションの版/commitでDBの互換性を推測せず、[ADR-0024](../adr/0024-forward-only-schema-evolution.md)に従って配布コードの切替と利用者データの復旧を独立に判断する。

## テストと次工程

[Release Engineeringテスト](../../tests/releaseEngineering.test.ts)ではZIP内容・SHA-256・同一bytes・上書き拒否・危険な入力・改変検知を確認する。既存テスト入口に含まれる。実際の隔離ビルドと成果物比較はツールの検証として別に実施する。

AWSの試験環境と手動配備コマンドは[AWS Sandbox Deployment](aws-sandbox-deployment.md)で定義した。次工程は実環境検証と候補の保管・選択・承認のCI/CD連携とする。Build/Artifact/Infrastructure/Deployの責務は分離したまま、品質結果と成果物のcommitをつなぐ。Public releaseタグ運用、署名/証明、成果物保存期間、環境間の互換性判定は運用導入前に具体化する。環境の停止・破棄・再構築は[AWS Sandbox Deployment](aws-sandbox-deployment.md#変更停止破棄再構築)を参照する。
