# GitHub Actionsとマージ制御

| Workflow | Trigger | 内容 |
|---|---|---|
| CI | PR、master push、merge_group、手動、品質基盤導入/Lost Update修正/Domain改善branch push | code/tests/regression/build/browser/docsのmatrixとQuality Gate |
| Static Analysis | 手動 | 現行の任意解析、Coverage、Bundle、統合レポート |
| Security Analysis | 手動 | ローカル設定Semgrep、CodeQL native SARIF |
| Performance Audit | 手動 | 全Seed・本番E2EのPreview/Worker計測・Bundle |
| Full Audit | 手動 | 必須gate、現行の任意解析、外部リンク |

Static AnalysisとFull Auditの旧ASTは [個別の `audit:codebase`](../codebase-audit-tools.md) で実行します。両WorkflowのArtifactに含まれる現在の統合レポートは、その実行に含まれたToolを列挙します。

品質基盤導入・Lost Update修正・Domain改善のbranch pushを明示したのは、PRを自動作成せずリモートCIを確認するためです。通常の後続branchはPR時に同じCIが動きます。今回のbranchにもPRを作るとpushとPRの両triggerが動く場合があります。必須Workflowにpath filterはなく、集約checkは常に結論を出します。

全Actionは公式repoのcommit SHAを固定し、対応tagは[pin記録](../../../tools/quality/configs/action-pins.json)へ保存します。Nodeは`.node-version`、npmはlockを使います。jobsは最小のcontents:read、集約はpermissionsなし。pull_request_targetやsecret付き未信頼コード実行は行いません。CodeQLのSARIFはArtifactへ保存し、Code Scanning uploadは`never`です。

Artifactはcommit/group別、14日保存です。RawとHTMLはignored cacheへ生成し、Gitへ大規模登録しません。CodeQL DBやV8/Istanbul rawなどは必要なnative結果と区別します。ブラウザはChromium、Linux CIの時間はローカルmacOSの時間と比較して自動回帰判定しません。

## Required Status Checkの運用

作業開始時のread-only API確認ではmasterのprotectionはfalse、既存rulesetはdisabledでした。2026-12-01、[導入branchのCI](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/46475781894)で全6groupと集約checkの成功を確認した後、仕様115に従い[required-quality-gate](https://github.com/kirishima677/trpg-dungeon-generator/rules/28412680)を有効にしました。APIでmasterに適用される実際の規則も確認済みです。

| 設定 | 値 |
|---|---|
| Ruleset | `28412680` / `required-quality-gate` / active |
| 対象 | `refs/heads/master`のみ |
| Required Check | `Quality Gate`、発行元GitHub Actions（integration ID `15368`） |
| 最新baseへの更新必須 | false |
| Bypass | 指定なし。管理者もbypass actorへ追加していない |
| 追加規則 | PR承認数、直接push専用の制限、Merge Queue規則は追加していない |

既存disabled ruleset（`28089646`）は変更していません。今回の新規規則には必須Status Checkだけを含め、現行branchのcheckが存在する前に有効化してマージを妨げることを避けました。check名・発行元を変更する場合は、所有者がSettings → Rules → Rulesetsで実checkとの対応を確認して更新します。他のprotectionとの重複も確認してください。

集約Jobは各groupの失敗・skip・取消を成功扱いしません。意図的な失敗PRの提出やマージ操作は行っておらず、実際の失敗PRでのUI確認は未実施です。リモート実行結果・Artifact・規則の機械可読記録は[remote manifest](../../../reports/quality/manifests/remote-ci.json)、実装全体は[実行記録](../../audits/phase-3.5/quality-02/README.md)を参照してください。

Phase 3.5-05の`codex/refactor-application-and-repository`もpush対象へ追加し、PR作成前に同じ6群とQuality Gateを実行する。Required Check・実行権限・ToolのFail基準は変更しない。

Phase 3.5-07はgroupごとの必須結果と非空Reportを要求し、アップロードするファイルがない場合も失敗にする。既存の集約条件と名称を維持する。[ADR-0023](../../adr/0023-quality-evidence-contract.md)
