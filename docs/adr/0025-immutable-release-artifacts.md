# ADR-0025: コミット単位の配布成果物とBuild Once Deploy Many

- Status: Accepted
- Date: 2026-12-24
- Decision Date: 2026-12-24
- Record Type: Contemporary
- Subsystem: Build / Release
- Related Issues: None
- Related Pull Requests: None
- Related Documents: [Release Engineering](../development/release-engineering.md)、[ADR-0024](0024-forward-only-schema-evolution.md)
- Supersedes: None
- Superseded By: None

## Context

現行のReact/Viteアプリケーションはブラウザの静的成果物として配信できる。既存の品質ゲートとNode版の固定がある。AWS/Terraform等の配備先検討に先立ち、どのコミットから何を配布するかを独立に確定できる入口が必要である。

## Problem

手元や配備先で都度ビルドすると、未コミットのソース、ローカル設定、異なる依存・toolchain、古いdistが混入する可能性がある。静的成果物の同一性はリリース名だけでは証明できず、アプリケーションコードの切替と永続データの互換性判断も別である。

## Constraints

製品コード・DB版・生成/Recipe/Document・公開範囲・品質gate/Baselineは変更しない。AWSリソース、GitHubへの自動公開、署名鍵は本工程で作成しない。既存のpackage-lock.json、Vite、fflateを利用する。

## Decision Drivers

再現可能な入力、識別可能な候補、配布物の独立検証、ローカルとCIの共通入口、配備先ごとの再ビルド排除、既存ツールの再利用。

## Considered Options

| 方式 | 評価 |
|---|---|
| EC2でcheckoutし都度ビルド | 配備環境へ開発依存・Git/Nodeを持ち込み、環境差が発生する |
| 手元の既存distをそのままZIP化 | 手順が軽いが、生成元commitや環境を証明できない |
| 固定commitの隔離snapshot・npm ci・Build・識別済みZIP | 採用。配布物と入力の検証を環境構築から分離できる |

## Decision

Gitのcleanなcommitからsourceを抽出し、固定されたNode/npm版で新規npm ciと既存production buildを実行する。配布候補は版・全commit SHAで識別するディレクトリへ、静的dist ZIP、Manifest、lockfile由来runtime依存のCycloneDX Inventory、SHA256SUMSとして生成する。全配信fileのhashを検査し、既存候補を上書きしない。ZIPのmtime・順序等を固定し、同一条件でbyte同一性を検証する。配備は承認済みの同一ZIPを用いる。

この操作は候補生成と整合性検証であり品質gate成功、署名、公開承認、データのロールバック可否を意味しない。署名・出所の証明とCI/CD・Terraform連携は別工程とし、[Schema Evolution Policy](../development/quality/schema-evolution-policy.md)の永続データ保全規則を維持する。

## Rationale

隔離snapshotと新規依存解決によりローカルの無視ファイルと既存distを排除できる。ZIPのhashを共通の配備識別子として使えば配備環境で同じコードを再ビルドする必要がない。SBOMは補助的な依存台帳として配布候補と関連付け、実際のbundleの完全なSBOMと混同しない。

## Consequences

ビルドごとに依存をインストールする時間・一時容量・registry/cacheへのアクセスが必要。SBOMには生成時刻等があり、ManifestとSBOMのbyte一致はZIPの再現性と独立する。成果物はユーザーデータを含まない。Git archive/tarはmacOS/Linuxで検証対象とし、他OSや異なるCPU間の同一byte列を保証しない。

## Invariants

配布ZIPはビルド済みdistだけを含む。既存成果物の上書き、未検証候補の成功報告、失敗の隠蔽は行わない。DB Schema、ユーザーデータ、Document/Recipe、乱数・Work・Snapshot、公開投影の契約を変えない。

## Verification

[Release Engineering](../development/release-engineering.md)の整合性検査、[テスト](../../tests/releaseEngineering.test.ts)、隔離ビルド2回のZIP hash比較、既存品質ゲートを用いる。CIでの実行と署名は未実装であり評価済みとみなさない。

## Reconsideration Criteria

Vite/OS間の差異、容量増加、実際のbundle SBOM、署名・provenance、成果物の保管と配備、コンテナやデスクトップ版の追加で要件が変わる場合に再評価する。

## Evidence

- [package manifest](../../package.json)、[lockfile](../../package-lock.json)、[Node版](../../.node-version)
- [Build入口](../../scripts/release/build.ts)、[Package/検証](../../scripts/release/artifact.ts)、[テスト](../../tests/releaseEngineering.test.ts)
- [Schema Evolution Policy](../development/quality/schema-evolution-policy.md)

## Open Questions

配布対象のタグ・承認規則、CIリリースと保管、署名鍵またはprovenance、bundle構成のSBOM、AWSの配備方式、同じ成果物による配備確認を後続工程で設計する。
