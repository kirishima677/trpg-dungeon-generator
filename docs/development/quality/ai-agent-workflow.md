# AIエージェントの調査手順

まず[AGENTS.md](../../../AGENTS.md)、対象ModuleのArchitecture、関連ADR、[Change Guide](../../architecture/change-guide.md)、代表テストを読む。古いレポートを現行コードより優先しません。

1. `git status`、commit、仕様、対象範囲を確認する。
2. `node_modules/.cache/quality/ai-summary.json`のcommit・設定Fingerprint・実行scope/complete/evaluatedMandatory・未評価を確認する。文書だけの最新結果から全ゲート成功を推測しない。
3. 変更された領域だけ個別分析を再実行し、対象の詳細JSON/rawとコードへ進む。
4. `quality:fast`、文書/ADRの更新、`quality:gate`を実行する。
5. 実際の検証と残課題を報告し、必要に応じて分析結果をFindingへ結び付ける。

`summary.md`は各Tool状態、`ai-summary.json`は新規・解消・重要候補、`quality-report.json`は全正規化結果、`raw/`は根拠です。SARIFはネイティブ出力を読む。source全体や巨大coverage/CodeQL DBを毎回LLMへ渡しません。

機械判定は型/Lint/依存/重複等のToolへ任せ、AIは原因、意味、独立性、優先順位を評価します。未使用候補や静的taintは確認済みの不具合とは限りません。Config変更による差をコード改善に見せず、未知の結果を0へ置き換えません。

トークン利用量はこの工程ではAPIの実利用値を取得していません。summaryと全Sourceのbyte/ファイル数を代理値として比較する場合も、実測token削減率とは呼びません。新しい基準を作る前に差分の理由を説明します。
