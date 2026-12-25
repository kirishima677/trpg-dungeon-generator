# ADR-0026: Terraformによる小規模AWS配備と検証済み成果物の切替

- Status: Accepted
- Date: 2026-12-25
- Decision Date: 2026-12-25
- Record Type: Contemporary
- Subsystem: Infrastructure / Deployment
- Related Issues: None
- Related Pull Requests: None
- Related Documents: [ローカル環境のセットアップ](../development/local-environment-setup.md)、[AWS Sandbox Deployment](../development/aws-sandbox-deployment.md)、[ADR-0025](0025-immutable-release-artifacts.md)、[ADR-0024](0024-forward-only-schema-evolution.md)
- Supersedes: None
- Superseded By: None

## Context

静的Webアプリの配布候補は既にcommit・Manifest・hash単位で作成できる。軽量なAWS instance上で配信を試すため、環境構築を再現可能にし、成果物と環境の変更を独立させる。

## Problem

手作業によるinstance設定は環境差が発生し、配備時のビルドや配信directoryへの直接上書きは失敗時の中間状態を生む。利用者データはbrowserのIndexedDBであり、instanceやコードを戻しても元のデータに戻るとは限らない。

## Constraints

試験用途の単一instanceとし、費用・公開範囲を明示してリソース作成を利用者が承認する。製品コード、DB Schema、生成契約、品質gate/Baselineを変更しない。CI/CDや実AWSへのapply、証明書・DNSの発行作業は本工程の範囲外とする。

## Decision Drivers

低い運用コスト、Build Once Deploy Many、stateとartifactの分離、最小公開範囲、上書き防止、切替前の独立検証、前方Schema移行との整合。

## Considered Options

| 方式 | 評価 |
|---|---|
| EC2でビルド、手動SSHで上書き | 環境差・鍵管理・中間状態が増える |
| S3 / CloudFront | 静的配信に適するが、今回のEC2での運用試験とは異なる |
| TerraformでEC2、private S3、SSM、Caddy | 採用。最小構成で環境の再構成、同一成果物配備、明示的な公開を行える |

## Decision

Terraform版とprovider版を固定し、state用S3とsandboxを別rootにする。SandboxはARM64 Ubuntu、t4g.micro、Caddy、SSM、private artifact S3を利用し、SSHを公開しない。初期値はSSMによるloopback HTTP接続のみ。公開hostname指定時には80/443を許可しCaddyでHTTPSを提供する。AMIはリージョンで解決した公式IDを明示する。

配備はTerraform applyから独立させ、承認済み候補のsnapshotを検証し、account照合後にprivate S3へ上書き不可のkeyで送る。SSM経由でinstanceのInstallerを実行し、Manifest digest・ZIP/SBOM・各fileを再検証する。検証済みdirectoryへのsymlink切替を原子的に行う。ハッシュ付きassetは旧版参照のため保持し、衝突を禁止する。HTTP smokeを実施するが自動rollbackは行わない。

## Rationale

配備先のgit/Node/build依存を不要にし、環境の更新とversionの選択を独立にできる。SSMとinstance roleで固定SSH鍵を配布せずに管理できる。S3 state lockingとversioningは環境変更の競合と復旧に有用である。Schemaの前進とコードの切替は別判断とする。

## Consequences

単一instanceは停止・交換時に配信不能になり得る。AMI/user data変更でinstanceの再作成が起こり得るため、成果物の再配備を用意する。HTTPSにはDNS・外部到達性が必要。public IPv4等に費用がかかる。S3とinstance上の過去成果物は保持し、容量監視・保存期限・回収手順を別途整備する。OS package版の確定、成果物の署名、AWS疎通、継続監視は残課題。

## Invariants

未承認候補を配備しない。配備先で再ビルドしない。既存artifactやimmutable assetを上書きしない。切替前の検証失敗でcurrentを変えない。切替後の異常時はactive状態を確認し、IndexedDBの復旧とコード切替を混同しない。GM/Player、Repository、Generator、Validatorの製品境界は変更しない。

## Verification

[AWS Sandbox Deployment](../development/aws-sandbox-deployment.md)の手順と、[Installer](../../infra/tests/test_install_release.py)、[CLI](../../tests/deployAws.test.ts)のテストを用いる。初回実装後にTerraform fmtとprovider初期化・lock生成を確認した。validateは実行環境のUnix socket制限で失敗し、plan、実AWS/SSM/Caddy疎通、停止・再構築の実地試験も未実施である。実リソース作成前の確認が必要。

## Reconsideration Criteria

多環境運用、アクセス認証、HA、S3/CloudFront移行、CI/CD、署名・provenance、利用状況とコスト、asset・artifactの保存期間、OSの更新方針が必要になったとき再評価する。

## Evidence

- [Bootstrap](../../infra/terraform/bootstrap/main.tf)、[Sandbox](../../infra/terraform/sandbox/instance.tf)、[Caddy設定](../../infra/terraform/sandbox/Caddyfile.tftpl)
- [配備CLI](../../scripts/deploy/aws.ts)、[Installer](../../infra/scripts/install-release.py)
- [Release Engineering](../development/release-engineering.md)、[Schema Evolution Policy](../development/quality/schema-evolution-policy.md)

## Open Questions

実AWS上の検証結果、公開DNS、IAM配備者権限の環境別制限、CIの承認とOIDC、監視、artifact署名・保管期限、実運用に向けた旧版Writer隔離を後続工程で扱う。
