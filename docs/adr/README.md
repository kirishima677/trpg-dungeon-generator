# ADR索引

Architecture資料は現在の構造、ADRは判断と再評価条件を扱います。Status/変更手順は[運用ガイド](../development/quality/adr-workflow.md)を参照してください。

| ID | Title | Status | Date | Record Type | Subsystem | Supersedes / Superseded By |
|---|---|---|---|---|---|---|
| ADR-0001 | [RepositoryとDexieによるローカル永続化](0001-local-persistence.md) | Historical | 2026-12-01 | Retrospective | Repository / Database | None / None |
| ADR-0002 | [SVGを用いたグリッドとダンジョン描画](0002-svg-rendering.md) | Historical | 2026-12-01 | Retrospective | Geometry / React | None / None |
| ADR-0003 | [Definition・Instance・Snapshotの分離](0003-definitions-snapshots.md) | Historical | 2026-12-01 | Retrospective | Domain / Content | None / None |
| ADR-0004 | [シードとパスによる乱数ストリーム分離](0004-deterministic-random.md) | Historical | 2026-12-01 | Retrospective | Random / Generation | None / None |
| ADR-0005 | [RecipeとStage単位の生成パイプライン](0005-recipe-stage-pipeline.md) | Historical | 2026-12-01 | Retrospective | Generation | None / None |
| ADR-0006 | [GeneratorとValidatorの独立性](0006-independent-validators.md) | Historical | 2026-12-01 | Retrospective | Domain / Test | None / None |
| ADR-0007 | [Work BudgetとRetryの決定的な探索制御](0007-work-retry.md) | Historical | 2026-12-01 | Retrospective | Generation | None / None |
| ADR-0008 | [確定通路の保存と幾何検証](0008-fixed-routes.md) | Historical | 2026-12-01 | Retrospective | Geometry / Persistence | None / None |
| ADR-0009 | [GMとPlayer向けProjectionの分離](0009-audience-projections.md) | Historical | 2026-12-01 | Retrospective | Publication / Security | None / None |
| ADR-0010 | [生成候補と明示的Applyの分離](0010-generation-apply.md) | Historical | 2026-12-01 | Retrospective | Application / Repository | None / None |
| ADR-0011 | [Worker実行とTerminationによる中断](0011-worker-cancellation.md) | Historical | 2026-12-01 | Retrospective | Worker / UI | None / None |
| ADR-0012 | [決定性Goldenと独立した監査工程](0012-golden-audit.md) | Historical | 2026-12-01 | Retrospective | Quality / Generation | None / None |
| ADR-0013 | [専用解析ツールと自前監査の併用](0013-dedicated-custom-analysis.md) | Accepted | 2026-12-01 | Contemporary | Quality | None / None |
| ADR-0014 | [必須ゲート・任意分析・既存負債の分離](0014-gates-and-ratchets.md) | Accepted | 2026-12-01 | Contemporary | Quality / CI | None / None |
| ADR-0015 | [GitHub Actionsの集約品質チェック](0015-ci-required-check.md) | Accepted | 2026-12-01 | Contemporary | CI | None / None |
| ADR-0016 | [文書更新とADRをDefinition of Doneへ含める](0016-documentation-adr-done.md) | Accepted | 2026-12-01 | Contemporary | Documentation / Development | None / None |
| ADR-0017 | [機械可読レポートとAI向け差分要約](0017-machine-readable-reports.md) | Accepted | 2026-12-01 | Contemporary | Quality / AI | None / None |
| ADR-0018 | [TypeScript変換前のAST計測によるCoverage](0018-authored-source-coverage.md) | Accepted | 2026-12-01 | Contemporary | Quality / Coverage | None / None |
| ADR-0019 | [Documentの原子的な楽観的競合制御](0019-document-optimistic-concurrency.md) | Accepted | 2026-12-01 | Contemporary | Repository / Application / Editor | None / None |
| ADR-0020 | [順序を保つ事前検証と独立Validatorの責務分離](0020-ordered-independent-validation.md) | Accepted | 2026-12-01 | Contemporary | Domain / Generation / Validation | None / None |
| ADR-0021 | [読取専用の状態viewと保存境界の所有権](0021-readonly-state-ownership.md) | Accepted | 2026-12-01 | Contemporary | Application / Repository / Domain.Generation | None / None |
| ADR-0022 | [生成画面の購読範囲と編集ウィンドウ登録の寿命](0022-generation-ui-and-popup-lifecycle.md) | Accepted | 2026-12-01 | Contemporary | React / Zustand / Editor Windows | None / None |
| ADR-0023 | [品質ゲートの証拠と解析Goldenの入力契約](0023-quality-evidence-contract.md) | Accepted | 2026-12-02 | Contemporary | Quality Tooling / CI | None / None |

| ADR-0024 | [前方Schema移行と移行直前Backup](0024-forward-only-schema-evolution.md) | Accepted | 2026-12-24 | Contemporary | Repository / Database / Release | None / None |
| ADR-0025 | [コミット単位の配布成果物とBuild Once Deploy Many](0025-immutable-release-artifacts.md) | Accepted | 2026-12-24 | Contemporary | Build / Release | None / None |
| ADR-0026 | [Terraformによる小規模AWS配備と検証済み成果物の切替](0026-aws-sandbox-deployment.md) | Accepted | 2026-12-25 | Contemporary | Infrastructure / Deployment | None / None |

Historicalは確認した既存構造の記録であり、過去に承認された議論を意味しません。Acceptedは今回の明示方針の採用です。全ADRの構造は`npm run docs:adr`で検証します。

[テンプレート](template.md) / [Architecture索引](../architecture/README.md) / [品質管理](../development/quality/README.md)。
