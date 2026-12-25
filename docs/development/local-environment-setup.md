# ローカル開発・AWS配備環境のセットアップ

新しいmacOS（Apple Silicon、zsh）開発端末から、アプリのビルド、Terraformの事前検証、AWS試験環境の操作を行える状態までを扱う。LinuxではOSに合う公式配布方法を利用する。AWSへのリソース作成・削除はここでは実行しない。認証設定・疎通確認の後に[AWS Sandbox Deployment](aws-sandbox-deployment.md)へ進む。

## 1. 必要なツールとバージョン

| ツール | 用途と選定 |
|---|---|
| Git / tar | ソース管理・隔離ビルド。macOS標準または既存の利用可能な版 |
| Homebrew | macOS用のツール導入手段。既存の環境を優先する |
| Node / npm | [Node版](../../.node-version)と[packageManager](../../package.json)の指定に一致させる。Nodeのversion managerは既存のものでもよい |
| npm dependency | package-lock.jsonからnpm ciでインストールする |
| Terraform / tfenv | [.terraform-version](../../.terraform-version)でTerraform CLI版を固定。tfenvは推奨のversion manager |
| AWS Provider | 両rootのversions.tfに記載の版、Git管理する .terraform.lock.hcl で固定 |
| AWS CLI v2 | AWS認証・配備・EC2操作。条件付きS3 PutObjectに対応する版 |
| Session Manager plugin | ローカルからのSSM接続とport forwarding |
| jq | Terraform output等のJSON処理 |
| Python 3 | instance側Installerのローカルテスト |
| git-secrets | 任意の追加防御。Git hookによる認証情報の誤コミット防止 |

インストール済みのツールまで再導入しない。Homebrewが未導入の場合は[公式サイト](https://brew.sh/)の手順を利用し、Xcode Command Line Toolsが必要な場合は案内に従う。次は導入後の確認例。

```bash
uname -m
brew --version
git --version
tar --version
```

Apple Siliconでは通常 arm64 になる。Rosetta上のshellやIntel用のHomebrewが混在する場合は、使用するarchitectureとPATHを確認してから進める。

## 2. Node・npm・開発依存

既存のNode version managerを使用するか、未導入の場合はfnmなどを選ぶ。fnmによる例（既にclone済みのrepository rootで実行）。

```bash
brew install fnm
eval "$(fnm env --shell zsh)"
fnm install "$(cat .node-version)"
fnm use "$(cat .node-version)"
node --version
npm --version
```

Nodeの一致を確認し、npmのversionはpackage.jsonのpackageManagerと照合する。npmの版が異なる場合に限り、選択中のNode version manager内で指定版を導入する。system-wideのNodeやnpmを上書きする手順ではない。

```bash
npm install -g "$(node -p 'require("./package.json").packageManager')"
npm --version
npm ci
```

fnmを普段使う場合は、上記のevalを自身のzsh設定へ追加するか、terminal起動ごとに実行する。複数のNode version managerを同じshellで競合させない。開発・品質検証に追加で必要なCLI、Playwright browser等は[Tool導入](quality/tool-installation.md)を参照する。Node/npmの版不一致や依存の取得失敗を無視しない。

## 3. Terraform・補助ツール

```bash
brew install tfenv jq
# Python 3がない場合だけ
brew install python
```

TerraformをHomebrewで直接インストール済みの場合や別のversion managerがある場合は、まずPATHを確認する。既存のversion managerで同じ版を選べるならtfenvへの変更は不要。tfenvを使用する場合はrepository rootで次を実行する。

```bash
tfenv --version
tfenv install "$(cat .terraform-version)"
tfenv list
command -v terraform
terraform version
jq --version
python3 --version
```

tfenvはrepositoryの .terraform-version を参照するため、他プロジェクトのglobal defaultを変更する必要はない。TFENV_TERRAFORM_VERSION が設定されていれば上書きされ得るので確認し、terraform versionがリポジトリ指定と一致しない場合は以降の操作を中止する。インストール先のarchitectureも確認する。

## 4. AWS CLI v2とSession Manager plugin

[AWS CLI v2公式インストール手順](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)のmacOS pkg、[Session Manager plugin公式手順](https://docs.aws.amazon.com/systems-manager/latest/userguide/install-plugin-macos-overview.html)のApple Silicon用署名済みinstallerを案内する。配布元、署名、対象OS/architectureを確認してから導入する。既存のHomebrew版などが正常に動作するなら重複導入不要。

```bash
type -a aws
aws --version
session-manager-plugin --version
```

aws --versionが起動時にdlopenやdylib未検出等で失敗する場合、まずPATH上のawsの導入元を確認する。Homebrew版ならbrew linkage --test awscliなどで依存を調査し、必要に応じて同じ導入元で修復する。公式installer版とHomebrew版を混ぜない。認証やTerraform操作より先に起動エラーを解決する。Session Manager pluginもawsとは別に動作確認する。

## 5. AWS認証・作業対象の確認

利用するAWS account、region、権限を決める。既存のprofileまたは短期credentialを利用する。IAM Identity Centerを利用可能な場合は、専用profileの手順の例として次を使う（既存の組織設定に従う）。

```bash
aws configure sso --profile trpg-sandbox
aws sso login --profile trpg-sandbox
export AWS_PROFILE=trpg-sandbox
aws sts get-caller-identity --region ap-northeast-1
```

既存profileを利用する場合はconfigure sso不要。trpg-sandboxとregionは例であり、実際のprofile、実行先regionに置き換える。SSOのregionはsandboxの実行先と異なる場合がある。環境変数のAWS_ACCESS_KEY_ID、AWS_SECRET_ACCESS_KEY、AWS_SESSION_TOKENなどがprofileの利用を妨げないか確認する。値そのものを画面やログへ出力しない。root userのaccess keyは作らない。

AWS CLI、Terraform provider、S3 backend、配備CLIは同じ意図したaccount・region・認証経路で実行する。get-caller-identityのAccountをtfvarsとbackend.hclの期待accountに用いる。誤ったaccount、期限切れcredential、必要権限の不足がある場合は操作を中止する。必要なAWS権限は[AWS Sandbox Deployment](aws-sandbox-deployment.md#1-ツールとaws認証)を参照する。

### 認証情報とGit

- credential、secret、private keyをHCL、tfvars、backend.hcl、共有logやGitへ入れない。AWS CLIの設定をrepositoryへコピーしない。
- Terraformのstateとplanは機密情報を含み得る。保護された場所に置き、Gitに含めない。provider lockfileはcredentialではないためGit管理する。
- 任意でgit-secretsを個別repositoryに導入する。既存のGit hookとcore.hooksPathを確認し、他のhookやglobal設定を無断で上書きしない。

```bash
brew install git-secrets
# 対象のrepository rootで実行
git secrets --install
git secrets --register-aws
git secrets --scan --cached
```

既存hookがある場合はinstallを強制せず統合方法を確認する。secret scanは補助防御であり、すべての機密情報の検出を保証しない。実際のsecretをコミットして動作確認しない。漏えい時は対象credentialの失効・再発行を行い、履歴からの削除だけで解決したとみなさない。

## 6. AWSリソースを作成せずに事前検証

次の検証はネットワーク経由でTerraform providerの取得が必要だが、AWS backendに接続せず、リソースを作成しない。

```bash
terraform fmt -check -recursive infra/terraform

terraform -chdir=infra/terraform/bootstrap init -backend=false -lockfile=readonly
terraform -chdir=infra/terraform/bootstrap validate

terraform -chdir=infra/terraform/sandbox init -backend=false -lockfile=readonly
terraform -chdir=infra/terraform/sandbox validate
```

両rootのGit管理済みlockfileを変更せずに初期化する。対応platformの追加・providerの版変更など、lockfileを明示的に更新する場合のみ、次の例でprovider署名とhashを確認する。Apple SiliconとLinuxの利用を想定したplatformであり、追加のplatformが必要な場合はレビューして追加する。

```bash
terraform -chdir=infra/terraform/bootstrap providers lock -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64
terraform -chdir=infra/terraform/sandbox providers lock -platform=darwin_arm64 -platform=linux_amd64 -platform=linux_arm64
```

各root直下の .terraform.lock.hcl の差分をレビューしてGitに追加する。既存lockfileのあるcheckoutでは勝手にproviderをupgradeしない。版更新は明示的な変更として行う。validateに成功してもAWS上の権限、AMIの可用性、EC2起動、実際の費用、公開範囲を確認したことにはならない。実構築の前に[初回セットアップ](aws-sandbox-deployment.md#初回セットアップ実際にaws費用が発生する操作)でbackendを明示してinitし、planの内容を確認する。

## 7. アプリケーションと文書の検証

```bash
npm run deploy:test
npm run docs:check
npm run build
```

完全な品質確認は[品質ゲート](quality/quality-gates.md)を利用する。buildは通常の開発用distの生成であり、release候補は[Release Engineering](release-engineering.md)の隔離ビルドを使用する。AWSリソース作成の操作はここでは行わない。

環境構築完了の目安は、版の一致、AWS CLI/SSM pluginの正常起動、意図したaccountの確認、Terraform fmt/validate、lockfileの確定、アプリの検証である。未実施・失敗した確認を成功として扱わない。ツールや依存の版を更新する場合は変更前後の検証を行い、既存のlockや指定版を再現可能に保つ。

## 参考資料

- [MacにTerraform環境を導入してみた（DevelopersIO、2021年）](https://dev.classmethod.jp/articles/beginner-terraform-install-mac/): tfenvとgit-secretsの導入方針の参考。掲載時のOS・バージョンは採用しない。
- [tfenv公式README](https://github.com/tfutils/tfenv)、[fnm公式README](https://github.com/Schniz/fnm)、[git-secrets公式README](https://github.com/awslabs/git-secrets)。
- [IAM Identity CenterのCLI認証](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html)。
- [Terraform validate](https://developer.hashicorp.com/terraform/cli/commands/validate)、[Dependency lock file](https://developer.hashicorp.com/terraform/language/files/dependency-lock)。
