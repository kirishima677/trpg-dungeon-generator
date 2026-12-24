# AWS Sandbox Deployment

対象は手動承認による小規模AWS試験環境への静的配布。[ADR-0026](../adr/0026-aws-sandbox-deployment.md)に判断を記録する。[Release Engineering](release-engineering.md)で作成した候補を使う。Terraformは環境の構成、Deployは検証済み成果物の搬送と切替のみを担当する。アプリケーションのビルド、利用者DBの変更・移行はEC2で実施しない。

## 構成

| 要素 | 採用する構成 |
|---|---|
| Terraform | [.terraform-version](../../.terraform-version)とrequired versionで1.17.3、AWS providerは6.75.0に固定 |
| State | [Bootstrap](../../infra/terraform/bootstrap/main.tf)で別S3を作成し、versioning、暗号化、公開禁止、S3 native lockを使用。Bootstrap自身はlocal state |
| Compute | [Sandbox](../../infra/terraform/sandbox/instance.tf)でUbuntu 24.04 LTS ARM64、t4g.micro、standard CPU credits、暗号化gp3 12 GiB、IMDSv2必須 |
| Network | 専用VPC、public subnet、Internet Gateway、Elastic IP。SSHなし、初期値は全inbound禁止 |
| Access | SSM Session Manager。任意の公開hostnameを設定したときのみTCP 80/443を許可 |
| 配信 | Caddy。SSM経由のloopback HTTP、hostname設定時は自動HTTPS。サーバー側のAPI/DBなし |
| Artifact | private S3、versioning、暗号化、TLS必須。EC2のroleはrelease prefixのGetObjectとSSM管理権限のみ |
| DNS | public modeにする場合は利用者が既存DNSのA recordをEIPへ設定（DNS zoneの作成・管理は範囲外） |

EC2・EBS・public IPv4・S3 storage/requests・通信・DNS等はAWS利用料金の対象となる。小規模試験用途で、HA・ALB・NAT Gateway・RDS等は作らない。想定利用量・リージョンの料金を確認し、必要なら既存のAWS Budgetsを利用する。単一instanceであるため停止、再作成、AZ障害時は配信停止を許容する。

Ubuntuのapt packageでCaddy、AWS CLI、Python、curlを導入する。AMIとOS packageはアプリケーションのBuild Onceと別の入力であり、AMIは明示IDを指定する。OS packageの版までは固定していない。初期化後にSSM接続し、cloud-initとCaddyの状態、package versionを確認する。SSM Agentが存在・稼働するCanonicalの公式AMIを選定する。

## 初回セットアップ（実際にAWS費用が発生する操作）

### 1. ツールとAWS認証

Terraformを利用者のversion manager（tfenv等）で指定版に設定する。AWS CLI v2（条件付きS3 PutObjectをサポートする版）、Session Manager plugin、jq、Node/npmはRelease Engineeringの指定版を利用する。認証は利用者の既存AWS CLI profileや一時credentialを使用し、secretをtfvarsやGitへ入れない。Terraform実行者はネットワーク・IAM・EC2・S3の作成権限が必要。Deploy実行者には対象stateの読取、S3 PutObject、STS identity、対象instanceへのSSM SendCommandと結果参照が必要であり、AWS-RunShellScriptはinstance上の管理者権限に相当するため信頼される担当者に限定する。

```bash
terraform version
aws --version
aws sts get-caller-identity
```

以下のexampleのaccount IDを実際に操作するaccountに変更する。default regionは東京。providerとS3 backendの許可account、CLIの実accountを一致させる。Terraformのprofileを使用する場合は同じ環境変数でAWS CLIも実行する。

### 2. State bucketのBootstrap

```bash
cp infra/terraform/bootstrap/terraform.tfvars.example infra/terraform/bootstrap/terraform.tfvars
# account_id、regionを編集
terraform -chdir=infra/terraform/bootstrap init
terraform -chdir=infra/terraform/bootstrap providers lock -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64
terraform -chdir=infra/terraform/bootstrap fmt -check
terraform -chdir=infra/terraform/bootstrap validate
terraform -chdir=infra/terraform/bootstrap plan -out=bootstrap.tfplan
terraform -chdir=infra/terraform/bootstrap show bootstrap.tfplan
# 内容と費用を人間が承認してから実行
terraform -chdir=infra/terraform/bootstrap apply bootstrap.tfplan
terraform -chdir=infra/terraform/bootstrap output -raw state_bucket
```

Bootstrapのlocal stateは復旧用に暗号化しアクセス制御された保管先へ別途バックアップする。State bucketはsandboxと独立したlifecycleを持ち、自動削除しない。State・plan・tfvars・backend設定をGitに追加しない。bucket policyはTLSを強制し、State用bucketにrelease fileやユーザーデータを保存しない。

### 3. Sandbox計画

```bash
cp infra/terraform/sandbox/backend.hcl.example infra/terraform/sandbox/backend.hcl
cp infra/terraform/sandbox/terraform.tfvars.example infra/terraform/sandbox/terraform.tfvars
aws ssm get-parameter \
  --region ap-northeast-1 \
  --name /aws/service/canonical/ubuntu/server/24.04/stable/current/arm64/hvm/ebs-gp3/ami-id \
  --query Parameter.Value --output text
# backend.hclにstate bucket、region、account IDを設定
# terraform.tfvarsにaccount ID、region、取得・確認した公式AMI IDを設定
# 初回はhostnameを空にする
terraform -chdir=infra/terraform/sandbox init -backend-config=backend.hcl
terraform -chdir=infra/terraform/sandbox providers lock -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64
terraform -chdir=infra/terraform/sandbox fmt -check
terraform -chdir=infra/terraform/sandbox validate
terraform -chdir=infra/terraform/sandbox plan -out=sandbox.tfplan
terraform -chdir=infra/terraform/sandbox show sandbox.tfplan
# 意図したリソースのみであること、費用、公開範囲を人間が承認してから実行
terraform -chdir=infra/terraform/sandbox apply sandbox.tfplan
terraform -chdir=infra/terraform/sandbox output -json deployment_target
```

初回のprovider初期化では各root直下に .terraform.lock.hcl が生成される。初回の実行環境で上記のproviders lockによりprovider署名とhashを確認し、必要なplatformのhashを追加したlockfileをGit管理する。現工程の環境にはTerraformがないため、lockfile生成・fmt・validate・planは未実施である。version制約だけでproviderのbyte同一性を保証しない。実際のapplyより前にlockfileを確定する。

## SSMとHTTPS

SSMでinstanceへ接続し、cloud-init完了（正常終了）とCaddy稼働を確認する。初回の配布物がない間はHTTP 404で正常。

```bash
INSTANCE_ID=$(terraform -chdir=infra/terraform/sandbox output -json deployment_target | jq -r .instance_id)
aws ssm start-session --target "$INSTANCE_ID" --region ap-northeast-1
# instance上: sudo cloud-init status --wait
# instance上: sudo systemctl status caddy
# instance上: caddy version; aws --version; python3 --version
```

SSM-only modeは次のport forwardingを実行し、ブラウザから `http://127.0.0.1:8080` を使用する。対象リージョンが異なる場合は変更する。接続権限はAWS IAMで管理し、認証情報はアプリに渡さない。

```bash
aws ssm start-session --target "$INSTANCE_ID" --region ap-northeast-1 \
  --document-name AWS-StartPortForwardingSession \
  --parameters '{"portNumber":["8080"],"localPortNumber":["8080"]}'
```

Public modeへ移行する場合は利用するFQDNを決め、EIPを参照するA recordを自身のDNSで設定した上でhostnameを設定してplan/applyする。cloud-init変更はinstanceの置換を起こし得る。Caddyの自動TLSの証明書発行・更新には正しいDNSと80/443の到達性が必要。公開モードは**誰でも静的アプリを取得できる**構成であり、利用者認証は追加しない。SSM-onlyから切り替えるとIndexedDBのoriginが変わるので、意図しないデータ消失と誤認しないよう別browser profileで試験し、必要なデータは事前にエクスポートする。HTTPSを優先し、IPを直接開くHTTP配信を通常利用にしない。

## 承認・配備・切替

1. 対象commitの品質ゲート、リリース候補、[Schema Evolution Policy](quality/schema-evolution-policy.md)を確認する。旧版へ切り替える場合も同じ承認が必要。Schema変更時は移行直前のデータBackup、互換性、旧版Writer隔離を実装・検証済みであることが必要であり、本配備機構はその代用にならない。
2. [Release Engineering](release-engineering.md)で作成した候補を選び、元commit、ZIP SHAとManifest・SBOMを確認する。
3. 明示的な承認引数を付けて配備コマンドを実行する。引数は承認操作であって品質結果や署名を自動認証する仕組みではない。

```bash
RELEASE_DIR=release-artifacts/実際の候補ディレクトリ名
npm run release:verify -- "$RELEASE_DIR"
npm run deploy:aws -- infra/terraform/sandbox "$RELEASE_DIR" --approve-release
```

[配備CLI](../../scripts/deploy/aws.ts)は候補を一時snapshot化して検証し、Terraform outputとAWS STSのaccountを照合する。Manifestのhashとupload UUIDを含むS3 keyに4ファイルを条件付きPutObject（上書き不可、SHA-256 checksum、期待bucket owner）で送る。アップロード成功後にSSM Run Commandで[instance側Installer](../../infra/scripts/install-release.py)へ識別子を渡す。instanceは自身の設定にあるbucketから候補を取得する。

InstallerはManifestのhash・ZIP/SBOM・checksum・全entryを検証し、危険なpath、非通常ファイル、重複、容量超過や既存immutable assetとの衝突を拒否する。排他lock下で非公開stageへ展開し、/opt/trpg/releases/manifest-sha に確定した後で /opt/trpg/current のsymlinkを原子的に切り替える。/assets/ は不変ファイルの共通領域に保持し、旧版HTMLが参照する過去のハッシュ付きJS/CSS等を残す。それ以外はno-storeとする。旧版の実行・動的sample参照・DB互換性を保証するものではない。

切替後はloopback HTTPでindex.htmlのbytesを検査し、SSMの成功を確認する。公開HTTPSの実際の証明書・ブラウザ操作（素材取得、Worker、保存/再読込、Console error）も確認する。失敗が切替後またはSSM待機timeoutの場合は、新版が配信されている可能性があるので状況を調査する。**自動ロールバックしない。** 不具合修正版への前進を優先する。旧成果物へ切り替えるときは保存Schema互換性を明示確認し、同じ配備コマンドで対象候補を選び直す。データは別途規定されたBackupから復旧する。

## 変更・停止・復旧

- TerraformのplanとアプリのDeployを分離する。AMI・user data変更やinstance交換でroot volume、Caddyの証明書、展開済みreleaseは失われ得る。EIP/DNS・S3に残る成果物を利用し、適切なreleaseを再配備する。復旧時は過去のassetも必要に応じて再配備し、最後に承認済みactive releaseを配備する。新instanceで旧版Writerを自動的に停止することはできない。
- S3 versioningとstate lockは利用者のIndexedDB Backupではない。成果物の署名や第三者検証可能なprovenanceもまだない。IAMと承認済みmanifest hashによる整合性を信頼境界とする。
- S3の候補とobject version、instance上のreleaseとimmutable assetは自動削除しない。利用量・disk空き容量、利用中の旧版を確認し、保存期限と安全な回収方法は運用前に別途決定する。破棄時には必要な成果物を保管してからsandboxのplan -destroyを確認する。non-emptyのartifact bucketは自動削除されない。State bucketの破棄は禁止している。EC2を停止してもEBS・EIP等の費用が残り得る。
- 競合Deployはinstance上で直列実行するが「最後に承認した候補」が最終activeになる保証はない。運用担当者は環境ごとにDeployとTerraform applyを直列化し、SSM command IDとactive commitを記録する。

## 検証と残りの工程

```bash
npm run deploy:test
npm run quality:gate
npm run docs:check
```

[Installerテスト](../../infra/tests/test_install_release.py)は切替、既存release保持、immutable asset衝突、改ざん、path traversal、symlink、切替後のHTTP失敗時の非自動ロールバックを一時ディレクトリで検証する。[CLIテスト](../../tests/deployAws.test.ts)は対象・承認・remote commandに関する入力制約と、mock CLIによるcandidate・account確認、upload、SSM成功/失敗の扱いを検証する。実AWSへの接続はテストに含めない。

初回のAWS検証では両rootのTerraform fmt/validate、provider lock、plan確認後に、sandbox apply、SSM接続、releaseの配備、再配備、失敗時のcurrent維持、ブラウザ試験、停止/再配備・破棄計画を確認する。Caddyの実サービス・OS package導入・AWS API/権限の疎通は現工程では未検証。CI/CDによる承認・OIDC・artifact保管運用、公開前のセキュリティ確認と監視は次工程に残す。

参考: [Terraform S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3)、[AWS Provider](https://registry.terraform.io/providers/hashicorp/aws/latest)、[Ubuntu on AWS documentation](https://documentation.ubuntu.com/aws/)、[Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)、[SSM Session Manager](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager.html)。
