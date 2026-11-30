# GitHub Actionsとマージ制御

| Workflow | Trigger | 内容 |
|---|---|---|
| CI | PR、master push、merge_group、手動、今回の導入branch push | code/tests/regression/build/browser/docsのmatrixとQuality Gate |
| Static Analysis | 手動 | 専用/自前解析、Coverage、Bundle、統合レポート |
| Security Analysis | 手動 | ローカル設定Semgrep、CodeQL native SARIF |
| Performance Audit | 手動 | 全Seed・本番E2EのPreview/Worker計測・Bundle |
| Full Audit | 手動 | 必須gateと全任意分析 |

初回branch pushを明示したのは、PRを自動作成せずリモートCIを確認するためです。通常の後続branchはPR時に同じCIが動きます。今回のbranchにもPRを作るとpushとPRの両triggerが動く場合があります。必須Workflowにpath filterはなく、集約checkは常に結論を出します。

全Actionは公式repoのcommit SHAを固定し、対応tagは[pin記録](../../../tools/quality/configs/action-pins.json)へ保存します。Nodeは`.node-version`、npmはlockを使います。jobsは最小のcontents:read、集約はpermissionsなし。pull_request_targetやsecret付き未信頼コード実行は行いません。CodeQLのSARIFはArtifactへ保存し、Code Scanning uploadは`never`です。

Artifactはcommit/group別、14日保存です。RawとHTMLはignored cacheへ生成し、Gitへ大規模登録しません。CodeQL DBやV8/Istanbul rawなどは必要なnative結果と区別します。ブラウザはChromium、Linux CIの時間はローカルmacOSの時間と比較して自動回帰判定しません。

## Required Status Checkの有効化

作業開始時のread-only API確認ではmasterのprotectionはfalse、既存rulesetはdisabledでした。Workflow配置だけではマージ禁止は有効になりません。今回、所有者の既存運用設定を自動変更していません。

1. このPRのリモート`Quality Gate`成功を確認する。
2. 所有者がGitHub Settings → Rules → Rulesetsでmasterに適用する規則を選ぶ。
3. Require status checksでcheck名`Quality Gate`を指定する。repository ruleset/branch protectionの二重設定を確認する。
4. 直接push制限、管理者適用、bypass、merge queueは所有者の運用方針で選ぶ。
5. 試験PRで失敗・skip・取消がマージを止めることを確認してから運用する。

既存disabled rulesetを勝手に有効化すると、他の未確認規則も同時に作用し得るため、本工程では行いません。設定権限やplanが不足する場合は所有者に手順と理由を渡します。実際のremote結果・未確認事項は[実行記録](../../audits/phase-3.5/quality-02/README.md)を参照してください。
