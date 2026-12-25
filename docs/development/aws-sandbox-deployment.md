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

[ローカル環境のセットアップ](local-environment-setup.md)でツール・認証・事前検証を済ませる。Terraformを利用者のversion manager（tfenv等）で指定版に設定する。AWS CLI v2（条件付きS3 PutObjectをサポートする版）、Session Manager plugin、jq、Node/npmはRelease Engineeringの指定版を利用する。認証は利用者の既存AWS CLI profileや一時credentialを使用し、secretをtfvarsやGitへ入れない。Terraform実行者はネットワーク・IAM・EC2・S3の作成権限が必要。Deploy実行者には対象stateの読取、S3 PutObject、STS identity、対象instanceへのSSM SendCommandと結果参照が必要であり、AWS-RunShellScriptはinstance上の管理者権限に相当するため信頼される担当者に限定する。

```bash
terraform version
aws --version
aws sts get-caller-identity
```

以下のexampleは初回のみコピーし、既存のローカル設定は上書きしない。account IDを実際に操作するaccountに変更する。default regionは東京。providerとS3 backendの許可account、CLIの実accountを一致させる。Terraformのprofileを使用する場合は同じ環境変数でAWS CLIも実行する。

### 2. State bucketのBootstrap

```bash
test -e infra/terraform/bootstrap/terraform.tfvars || cp infra/terraform/bootstrap/terraform.tfvars.example infra/terraform/bootstrap/terraform.tfvars
# account_id、regionを編集
terraform -chdir=infra/terraform/bootstrap init -lockfile=readonly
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
test -e infra/terraform/sandbox/backend.hcl || cp infra/terraform/sandbox/backend.hcl.example infra/terraform/sandbox/backend.hcl
test -e infra/terraform/sandbox/terraform.tfvars || cp infra/terraform/sandbox/terraform.tfvars.example infra/terraform/sandbox/terraform.tfvars
aws ssm get-parameter \
  --region ap-northeast-1 \
  --name /aws/service/canonical/ubuntu/server/24.04/stable/current/arm64/hvm/ebs-gp3/ami-id \
  --query Parameter.Value --output text
# backend.hclにstate bucket、region、account IDを設定
# terraform.tfvarsにaccount ID、region、取得・確認した公式AMI IDを設定
# 初回はhostnameを空にする
terraform -chdir=infra/terraform/sandbox init -backend-config=backend.hcl -lockfile=readonly
terraform -chdir=infra/terraform/sandbox fmt -check
terraform -chdir=infra/terraform/sandbox validate
terraform -chdir=infra/terraform/sandbox plan -out=sandbox.tfplan
terraform -chdir=infra/terraform/sandbox show sandbox.tfplan
# 意図したリソースのみであること、費用、公開範囲を人間が承認してから実行
terraform -chdir=infra/terraform/sandbox apply sandbox.tfplan
terraform -chdir=infra/terraform/sandbox output -json deployment_target
```

各root直下のGit管理済み .terraform.lock.hcl を利用し、初期化ではlockfileを変更しない。対応platformの追加やprovider更新が必要な場合は[事前検証](local-environment-setup.md#6-awsリソースを作成せずに事前検証)のlock更新をレビューする。各実行環境でfmt、validate、planを確認し、結果を記録する。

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

## 変更・停止・破棄・再構築

TerraformのplanとアプリのDeployを分離する。AMI・user dataの変更でinstanceが交換され、root volume、Caddyの証明書、展開済みreleaseが失われる場合がある。環境ごとにDeployとTerraform applyを直列化し、SSM command ID・active commit・release Manifest hashを記録する。S3 versioningとstate lockは利用者のIndexedDB Backupではない。成果物の署名や第三者検証可能なprovenanceは未導入。

### 運用方式の選択

| 操作 | EC2 / root EBS | Elastic IP / Network / IAM | artifact S3 | State S3 |
|---|---|---|---|---|
| SSM sessionを閉じる | 維持・稼働継続 | 維持 | 維持 | 維持 |
| EC2を停止 | 停止 / EBS維持 | 維持 | 維持 | 維持 |
| EC2を起動 | 同じinstanceとEBSを再開 | 維持 | 維持 | 維持 |
| sandboxを破棄 | 終了 / root EBS削除 | Terraform管理分を削除・EIP解放 | 空にしたうえで削除 | 維持 |
| sandboxを再構築 | 新instance、新EBS | 新規作成、EIP変更の可能性 | 新規bucket | 同じbackendを再利用 |

短期間の休止はEC2停止、試験終了や長期間使わない場合はsandbox破棄を選ぶ。SSM接続を終了するだけではEC2は停止しない。EC2停止中もEBS、Elastic IP、S3等の費用は残る。破棄後も独立管理のstate S3やDNS、Terraform管理外のsnapshot等の費用は残り得る。請求・リソース状況を別途確認する。

### EC2の停止・再開

Deploy、Terraform更新を終了し、必要な利用者データを保存・エクスポートしてSSM sessionや作業中のブラウザタブを閉じる。停止・起動はAWS CLIで行い、Terraformの設定やstateを直接書き換えない。対象instanceがEBS-backedの今回の構成であることを確認する。この操作には対象instanceのDescribeInstances、StopInstances / StartInstances、STSの呼び出し等が必要。

下記の操作はrepository rootから実行する。ACTIONはstop（停止）またはstart（再開）を明示する。実際にAWSリソースの状態を変更する。実行前にAWS profile・account・region・対象環境を確認し、意図した操作である場合にのみ実行する。

```bash
(
  set -eu
  ACTION=stop
  TARGET=$(terraform -chdir=infra/terraform/sandbox output -json deployment_target)
  ACCOUNT_ID=$(printf '%s\n' "$TARGET" | jq -er '.account_id')
  REGION=$(printf '%s\n' "$TARGET" | jq -er '.region')
  INSTANCE_ID=$(printf '%s\n' "$TARGET" | jq -er '.instance_id')
  test "$(aws sts get-caller-identity --region "$REGION" --query Account --output text)" = "$ACCOUNT_ID"
  aws ec2 describe-instances --region "$REGION" --instance-ids "$INSTANCE_ID" \
    --query 'Reservations[].Instances[].{ID:InstanceId,State:State.Name}' --output table
  printf 'Confirm %s by entering instance ID %s: ' "$ACTION" "$INSTANCE_ID"
  read -r CONFIRMATION
  test "$CONFIRMATION" = "$INSTANCE_ID"
  case "$ACTION" in
    stop)
      aws ec2 stop-instances --region "$REGION" --instance-ids "$INSTANCE_ID"
      aws ec2 wait instance-stopped --region "$REGION" --instance-ids "$INSTANCE_ID"
      ;;
    start)
      aws ec2 start-instances --region "$REGION" --instance-ids "$INSTANCE_ID"
      aws ec2 wait instance-status-ok --region "$REGION" --instance-ids "$INSTANCE_ID"
      ;;
    *)
      echo "Unsupported ACTION" >&2
      exit 1
      ;;
  esac
)
```

waitの失敗・timeoutは状態不明としてDescribeInstancesで再確認する。競合する操作を行わない。再開後はSSM接続、Caddy、現在のrelease、loopback HTTPおよびブラウザの動作を確認する。停止前のroot EBSは保持されるので通常は再配備不要だが、配信が復旧しない場合は原因を調査する。SSMへの再接続が可能になるまで時間を要する場合がある。Public modeではHTTPS証明書も確認する。

### Sandboxの完全破棄

**破棄は不可逆操作であり、AWS上の展開済みreleaseと空にしたartifact bucketの内容を失う。** 必ず以下の順番で実施し、自動承認やforce_destroyの有効化で保護を回避しない。state bucketのBootstrap rootは通常の破棄対象に含めない。

#### 準備・成果物の保全

1. 対象環境のDeploy・Terraform更新・アップロードを停止して競合しない状態にする。SSM sessionを閉じる。必要なIndexedDBデータは[Schema Evolution Policy](quality/schema-evolution-policy.md)に従ってバックアップし、利用者の保存先を確認する。
2. Terraform outputからaccount、region、instance ID、artifact bucket名、公開IP・URLを記録する。公開DNSを利用する場合は、EIP解放前に他の利用者への影響を確認してA recordを削除・変更する。DNSは手動管理であり、TTLにより旧IPが一時的に参照される可能性がある。第三者へ再割当されたIPを参照し続けないようにする。
3. 再配備に必要な承認済みrelease候補一式（4ファイル）をローカルまたは別のアクセス制御された保管先へ保存し、release:verifyで検証する。旧版HTMLが参照するassetのために必要な過去候補も保全する。ローカルに存在しない候補は記録済みS3 prefixから4ファイルすべてを取得し、元のManifest hashと照合する。実行者には対象objectの読取権限が必要。必要な候補の保全・検証が完了しなければ破棄しない。
4. state bucketのversioningおよびBootstrapのlocal stateのバックアップを確認する。stateは機密情報を含み得るため、アクセス制御された暗号化済み保管先で扱う。

#### Artifact bucketの確認と削除準備

現行のartifact bucketはsandbox root内にあり、force_destroy=falseである。空でないbucketはTerraformで削除できず、destroyが途中まで進んだ後にエラーとなり得る。S3 versioningが有効なので、現行objectだけでなく全versionとdelete markerを確認する。次は参照のみのコマンドである。

```bash
(
  set -eu
  set -o pipefail
  TARGET=$(terraform -chdir=infra/terraform/sandbox output -json deployment_target)
  ACCOUNT_ID=$(printf '%s\n' "$TARGET" | jq -er '.account_id')
  REGION=$(printf '%s\n' "$TARGET" | jq -er '.region')
  BUCKET=$(printf '%s\n' "$TARGET" | jq -er '.bucket')
  test "$(aws sts get-caller-identity --region "$REGION" --query Account --output text)" = "$ACCOUNT_ID"
  printf 'Artifact bucket: %s\n' "$BUCKET"
  aws s3api list-object-versions --region "$REGION" --bucket "$BUCKET" \
    --expected-bucket-owner "$ACCOUNT_ID" --output json |
    jq '{versions: (.Versions // [] | length), delete_markers: (.DeleteMarkers // [] | length)}'
  aws s3api list-multipart-uploads --region "$REGION" --bucket "$BUCKET" \
    --expected-bucket-owner "$ACCOUNT_ID" --query 'Uploads' --output json
)
```

一覧をすべて取得でき、エラーがないことを確認する。version/delete marker件数の確認には対象bucketのlist権限が必要。破棄に必要な削除権限は別途承認する。

保全が完了し、削除が承認された場合に限り、AWS S3 consoleの対象artifact bucketのEmpty操作で全object version・delete markerを削除する。未完了のmultipart uploadがある場合は、他の利用者がいないことを確認して中止する。State bucketは操作しない。通常のaws s3 rm --recursiveではversioningされた過去のversionは消えない。上記一覧で両件数が0、未完了uploadなし（Uploadsがnullまたは空配列）を確認するまで破棄しない。

#### Destroy planの確認と実行

```bash
terraform -chdir=infra/terraform/sandbox plan -destroy -out=destroy.tfplan
terraform -chdir=infra/terraform/sandbox show destroy.tfplan
# 対象account・region・削除対象・費用を人間が確認して承認した場合のみ
terraform -chdir=infra/terraform/sandbox apply destroy.tfplan
terraform -chdir=infra/terraform/sandbox state list
```

planの削除対象にsandboxのEC2、EIP、network、IAM、artifact bucketと関連設定が含まれ、Bootstrapのstate bucketや他環境のresourceが含まれないことを確認する。保存済みの古いplanを繰り返し使用しない。実行後はstate listにsandbox resourceが残っていないこと、AWS consoleで対象instanceがterminated、EIPや関連EBS・network・artifact bucketが残っていないことを確認する。State S3、その他Terraform管理外のresource、外部DNSなどは別途確認する。使用済みplanは機密情報として扱い、不要になったら保管方針に従って安全に削除する。

途中失敗は全件破棄済みとは限らない。stateと実際のAWS resourceを突き合わせ、原因を解消して新しいdestroy planを確認する。stateの手動削除や強制unlock、対象を限定したdestroyで失敗を隠さない。lockが残った場合は他のTerraform実行が存在しないことを確認してから公式の復旧手順を参照する。

### 再構築・再配備

1. 同じBootstrapのstate bucketとsandboxのbackend key、意図したaccount・region、現在のTerraform設定を利用する。既存のbackend.hclとterraform.tfvarsをexampleから上書きしない。Bootstrapを毎回新規作成しない。AMI IDは対象regionの公式ARM64 AMIを必要に応じて更新する。
2. [Sandbox計画](#3-sandbox計画)のinit、fmt、validate、通常のplanを実行する。新規作成の内容を確認し、承認してapplyする。EC2 ID、artifact bucket名、EIPは変更され得るため、古いoutputの値を使わない。
3. SSM接続とcloud-init完了、Caddy稼働を確認する。公開modeでも公開DNSを新EIPに向けるのは最終的な承認済み候補を確認した後とする。
4. 保存していた承認済みreleaseを[配備手順](#承認配備切替)で再配備する。同じ候補を使用できるので再ビルドは不要。過去のassetが必要な場合は対応する候補を再配備し、最後は承認済みactive releaseを配備する。旧版が利用者へ配信されないよう配備中のアクセスを隔離し、公開前の旧版切替やSchema互換性は個別に承認する。公開modeでは最終候補の確認後に新EIPへDNSを更新して証明書を含めて疎通確認する。HTTPS再発行には時間がかかる場合がある。
5. SSM-only modeでは同じbrowser profileから同じscheme、host、port（例: `http://127.0.0.1:8080`。localhostとの混用を避ける）を利用する。Public modeでも同一のHTTPS hostnameを利用する。IndexedDBはoriginごとに分離されるため、EC2 IDやIPの変更自体でDBが消えるわけではないが、originやbrowser profileが変わると別データになる。実データのBackup・移行・復旧はschema方針に従う。旧版Writerや複数tabを新instanceで自動的に停止できるとはみなさない。

### 運用上の残課題

現状は配布用S3もsandboxの破棄対象である。頻繁な再構築でartifactをAWS内に長期保管したい場合は、state用S3とは別の永続artifact用rootに分離する設計を再評価する。今回は移動や既存stateのmigrationは行わず、承認・保全・削除・再配備手順を明文化した。過去releaseとassetは自動削除しない。保存期間、容量監視、利用中の旧版を考慮した安全な回収方法は運用導入前に決める。

参考: [EC2の停止と起動](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/how-ec2-instance-stop-start-works.html)、[停止中の費用](https://docs.aws.amazon.com/cost-management/latest/userguide/coh-stop-idle-resources.html)、[S3 bucketの空化](https://docs.aws.amazon.com/AmazonS3/latest/userguide/empty-bucket.html)、[Terraform destroy](https://developer.hashicorp.com/terraform/cli/commands/destroy)。

## 検証と残りの工程

```bash
npm run deploy:test
npm run quality:gate
npm run docs:check
```

[Installerテスト](../../infra/tests/test_install_release.py)は切替、既存release保持、immutable asset衝突、改ざん、path traversal、symlink、切替後のHTTP失敗時の非自動ロールバックを一時ディレクトリで検証する。[CLIテスト](../../tests/deployAws.test.ts)は対象・承認・remote commandに関する入力制約と、mock CLIによるcandidate・account確認、upload、SSM成功/失敗の扱いを検証する。実AWSへの接続はテストに含めない。

初回のAWS検証では両rootのTerraform fmt/validate、provider lock、plan確認後に、sandbox apply、SSM接続、releaseの配備、再配備、失敗時のcurrent維持、ブラウザ試験、EC2停止・再開、成果物保全、破棄計画、破棄後の残存resource確認と同一成果物での再構築も確認する。Terraform 1.17.3のfmt -checkと両rootのinit -backend=false、AWS Provider 6.75.0の署名・チェックサム取得は確認済み。実行環境でのProviderのUnix socket bindが拒否されvalidateは実行エラーとなった。plan、Caddyの実サービス・OS package導入・AWS API/権限の疎通は未検証であり、正常なローカル環境で再確認する。CI/CDによる承認・OIDC・artifact保管運用、公開前のセキュリティ確認と監視は次工程に残す。

参考: [Terraform S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3)、[AWS Provider](https://registry.terraform.io/providers/hashicorp/aws/latest)、[Ubuntu on AWS documentation](https://documentation.ubuntu.com/aws/)、[Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)、[SSM Session Manager](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager.html)。
