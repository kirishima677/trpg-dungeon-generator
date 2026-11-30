# 別のTypeScriptプロジェクトへの移植

他の既存リポジトリを自動変更しません。本リポジトリの小さい`tools/quality/fixtures/valid`を独立した一時projectとして実行し、設定差し替え、型/Lint/依存、文書、比較の原理を検証しています。

| 順序 | 移植作業 | 確認 |
|---|---|---|
| 1 | Node/TypeScript/Runnerと現行規則を確認 | 対応version・peer・license |
| 2 | 関連dev dependencyとlockを導入 | 無関係なruntime更新をしない |
| 3 | ESLintとtsconfigを対象scopeへ対応付け | 正常/違反fixtureで検出確認 |
| 4 | Layer path、entry、alias、Workerを置き換え | 実在する構造だけ制約化 |
| 5 | Knip/jscpd/複雑度の候補を調査 | 全てを即Fail/削除にしない |
| 6 | 外部CLIを隔離導入 | Semgrep/CodeQLの利用条件、telemetry、OS |
| 7 | Coverage providerを既存Runnerへ統合 | 手計算・未実行・重複・map検証 |
| 8 | report/status/fingerprintと明示Baseline | 失敗・比較不能・同件数置換テスト |
| 9 | 文書/ADR/PR/AGENTSを既存資料へ統合 | 存在する参照先、過去判断の不明点 |
| 10 | CIとRequired Checkを段階導入 | ローカル同等、リモート成功、所有者設定 |

汎用部分は`core.mjs`の状態/比較、各Tool adapter、文書・ADR検証、自己検証fixtureです。プロジェクト固有部分は`tools/quality/configs/dependencies.mjs`のpath、`worker-edges.mjs`のmodule Worker対応、Golden/Recipe/Work、GM/Player、既存互換性テストです。これらを別プロジェクトの契約へ置き換えます。

React以外ではHooks設定を取り除く理由を記録し、ElectronではMain/Preload/RendererとIPC・未信頼入力の境界を追加します。NodeではDOMを前提にしません。Coverage loaderはTS/TSXとNodeに特化しており、別Runnerやdecorator等へ無検証で移植しません。

初回Baselineで既存負債を限定し、新規違反の無断登録やGoldenの自動更新を禁止します。Tool更新の際はfixtureを再実行し、config/version差をレビューします。
