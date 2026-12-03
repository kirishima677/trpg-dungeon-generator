# 最終計測と再適格性確認

## 比較の根拠

開始 `623cb68` はH2最終 `f19b101` と同じGitツリー。本工程で実装・構成・依存を変更しないため、SLOC・Export・依存はH2で同一の固定計測器（`b4a359a`）から取得した値を継承する。比較母集団は索引付きのJS/TS Toolingから製品、通常テスト/E2E、設備の負例fixtureを除いたもの。文書と小さな証拠JSONの追加をここに数えない。ファイル56、SLOC 10,747、関数・評価単位806、CC合計1,990、Adjusted CC 1,184、Cognitive正値1,137、最大CC 75、最大Cognitive 143、Export 110、実行時/型込み内部Pair 50/51、Runtime SCC 0。実装削除・追加、npm入口、恒久状態、依存、設定の増減は0。最終コミットの `analyze:complexity` を2回取得し、同じ版・入力の既存座標と照合する。[固定計測器の定義](../tooling-retirement-h2/verification.md)

### 実行費用

ローカルはmacOS 26.6.2 arm64、Node 26.13.1、npm 11.20.0、依存取得済みの環境。`/usr/bin/time -l` の単発wall観測。端末負荷は統制していない。Full Auditも別のコマンドを含むため、簡易・完全ゲートと別の母集団。Linux CIの所要時間をローカル速度と比較しない。

| 入口 | wall秒 | 証拠のRef |
|---|---:|---|
| `npm test` | 16.26 | H2実装 `f778114`、同じ製品・Nodeテスト |
| `quality:fast` | 41.67 | H2最終 `f19b101` |
| `quality:gate` | 94.87 | H2最終 `f19b101` |
| `quality:verify-tools` | 16.39 | H2最終 `f19b101` |
| `analyze:all` | 84.04 | H2最終 `f19b101` |
| `analyze:complexity` | 10.58 | H2最終 `f19b101` |
| `audit:codebase` | 5.63 | H2最終 `f19b101` |
| `docs:check` | 2.51 | H2最終 `f19b101` |
| `audit:full` | 187.39 | 今回の開始点 `623cb68` |

## Full Audit

ローカルの `audit:full` は、H2分離前の `tools/custom-audit.json` を置いた新規出力先で実行した。開始点のclean tree、exit 0、必須15＋任意20結果。現行 `analyze:all` に対応する19 Toolと、Full Audit固有のLycheeを観測。旧成功キャッシュはそのまま残り、現在のTool一覧・Finding・Resolvedには現れなかった。Lychee 0.24.2はexit 0、集計1,324件のうち成功50、対象外1,274、エラー・timeout 0。全URLの恒久的な有効性の判定には使わない。

別に[GitHub Full Audit専用Workflow](https://github.com/kirishima677/trpg-dungeon-generator/actions/runs/47046585083)を開始点 `623cb68` で手動実行した。結果とArtifactは同runに、ローカルの旧キャッシュ対照は本資料に記録する。必須7ジョブのCIは独立したWorkflowとして最終SHAで照合する。

## 既存契約の再適格性

- 完全ゲートの必須6 groupと15結果。Node 1,339件、互換性129件、Chromium 7件、Golden 105件、固定100 Seed 84成功・16失敗、fingerprint `9f33e72f5db513db41499e2ee15f64f25fdc3dad337f74a2d9d8449522fcf871`。保存CAS・旧DB、独立Validator/Oracle、GM/Player、Workerの生成・取消・終了・Workの既存回帰を使用。
- 設備Unit 32、全fixture 19、必須fixture 12、独立監査テスト7。Micro/Historical、設備の負対照9と独立Validatorの負対照6、同一Refの複雑度比較をカバーする。負対照は [08-Bの方法](../tooling-simplification/requalification.md) と [H2の対照](../tooling-retirement-h2/verification.md) を再利用。
- Evidenceの鮮度、Finding identity・多重度・severity、`evaluatedPaths`、必須結果の重複・欠損、未評価と0、scopeとTool集合、旧Report読取りを保護する。P1の構成差は比較不能で非0、D1の補助失敗は両方式で必須結果欠損の失敗を観測。旧H1/H2の出力や旧ブラウザ観測は固定Refの証拠を継承する。
- 最終HEADで `quality:fast`、`quality:gate`、全 `quality:verify-tools`、`analyze:all`、`audit:codebase`、`docs:check`、複雑度再計測と既存負対照を実行し、対象SHAの必須CI・差分を照合する。

[機械可読の観測記録](../../../../reports/quality/tooling-rationalization-closure/observations.json)は、開始点の実行、候補の隔離試験と再利用したH2の実測を保存する。製品・設備の以前の測定結果と、今回の最終HEADの実行を分けて追跡する。
