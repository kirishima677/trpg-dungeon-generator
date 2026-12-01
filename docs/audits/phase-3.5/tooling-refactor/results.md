# Phase 3.5-07の検証結果

評価は **B（Merge with Follow-up）**。F1の指摘経路を直接検証し、品質ゲートの証拠検査と複雑度の歴史的Goldenを追加した。F2は読取権限までの部分対応を継続する。開始点はPR #44を含むmaster b0d3217。詳細は[再現手順](reproduction.md)、[設備と実測](equipment.md)、[証拠](../../../../reports/quality/tooling-refactor/README.md)、[ADR-0023](../../../adr/0023-quality-evidence-contract.md)。

## 設備・Fixtureの棚卸し

| 層 | 主要契約・証拠 | 保証範囲 |
|---|---|---|
| 製品Unit / Integration | Domain、React/Store、Repository、Worker。固定50 + 16 Characterizationと今回のF1 | 実ブラウザや複数Windowは別 |
| 独立Oracle / 計算 | 小規模の列挙Oracle、改変Plan、105 Golden、固定100個別結果 | 有効なGoldenだけで不正Plan拒否を保証できない。Oracleと製品の条件を独立させる |
| Fake / Mock | fake-indexeddb、WorkerPort、jsdom、Controlled Promise | 競合や失敗の順序を固定。実IndexedDBの原子性と実Workerの停止は別途E2E |
| 実ブラウザ | Chromiumで別窓・CAS・旧DB移行・生成再実行・Player DOM/出力 | Firefox、WebKit、長期の資源測定は別 |
| 型・静的解析 | TS、ESLint、Oxlint、dependency-cruiser、runtime SCC、動的Worker辺、Knip、jscpd | 参照候補・構文・型の証拠。全処理順と意味は別 |
| 計測設備の検査 | 品質Unit、設備Fixture、再計測、独立期待値、プロセス異常、隔離変異 | 未取得を正常値へ変換しない。全Tool/OSの故障網羅はしていない |

製品Fixtureは既存ランナーで作った正常Planを同じ公開Validatorで確認し、ケースごとにcloneへ局所改変を適用する。期待診断は固定し、生成器の計算で更新しない。競合は決定的な制御を優先し、時間待ち・retryを増やしていない。

## AUDIT-002-F1

[公開Validatorの到達性テスト](../../../../tests/encounterRejectionPaths.test.ts)は正常Planを先に検証し、最初の診断全体、Work、乱数を読まないことを確認する。

| 対象 | 正常prefixと改変 | 最初の診断 | Work |
|---|---|---|---:|
| Encounter draw、記録 | 無効設定の正常1部屋からgeneratedのみ1。Encounterが空なので枠検査を通る | Encounter抽選記録・希望数・実現数 | 185 |
| Encounter draw、確率 | 同じPlanのchanceSelectedのみtrue。希望数と実現数は0 | Encounter発生確率・有効設定・希望数 | 185 |
| Optional draw、記録 | Optional Entity無し、同部屋のgeneratedのみ1。先行Origin検査を通る | Optional抽選記録 | 191 |
| Optional draw、確率 | 同じPlanのchanceSelectedのみtrue。設定は無効 | Optionalの発生確率・設定・希望数 | 191 |
| 必須Entry欠落 | 正常な必須guardと任意extraからguardのEntityと逆参照だけを除去 | ENCOUNTER_REQUIRED_ENTRY_UNRESOLVED | 971 |
| 任意Entry欠落 | extraのEntityと逆参照だけを除去。Skipを足さない | ENCOUNTER_REQUIRED_ENTRY_UNRESOLVED | 972 |
| Skip unbound-role | extraを外し、Roleを要求しないEntryにunbound-roleを記録 | 任意Entryのスキップ理由 | 970 |
| Skip no-candidate | 同上。生成済みだったEntryには実候補がある | 任意Entryのスキップ理由 | 971 |
| Skip capacity | 同上。全体／部屋上限に空きがある | 任意Entryのスキップ理由 | 970 |

三つの正当なSkipも生成し、公開Validatorで受け入れを確認した。[6変異](../../../../reports/quality/tooling-refactor/controls.json)を一つずつ隔離コピーで実行。Optionalの2箇所を外すと誤受入、残りでは後段の再計算診断へ変化し、すべて検出した。指摘されていた経路は解決。全論理項・稀な上限・未知入力の網羅は別の検証範囲とする。

## AUDIT-002-F2

| Phase | 必要な状態 | 次の段階へ渡す状態と書込権限 |
|---|---|---|
| Envelope | modelと正規化Plan | PlanIndexes。Mapの構築はEnvelope、後段はreadonly view |
| Encounters | PlanIndexes・model | Resolutionとroom counts。producerが構築、Entities・Decisions・Coverageが読む |
| Entities / Origin | PlanIndexes・EncounterChecks | EntityChecks。Entry/Optional/Origin記録の書込は所有段階・限定bundleのみ |
| Room decisions | 各完了結果 | 検査済みの処理状態。件数と必須Originを読む |
| Entry coverage | 各完了結果 | 検査結果。SkipのローカルMapだけを書き、逆参照とResolutionを読む |
| 最終再計算 | 先行検査成功 | Facadeが既存の順序で意味を照合。独立Oracleは別 |

[正負型Fixture](../../../../tests/applicationOwnership.test.ts)で読取側の変更6操作の拒否と、書込担当の操作を確認。Map値・別名参照の深い不変性や任意呼出の順序までは型で保証されない。Facadeの限定した利用元とF1の診断順で管理できる範囲を維持し、新しいブランド型やImport Ruleを加える証拠は不足している。F2はPartial。

## 型診断と未使用候補

開始時59件はtests/Fixture 52、Tooling 7、Production 0。Result判定直後の到達不能4箇所と独立Oracleのunion参照2件を解消し、残り53件。型設定・除外を維持した。

| 候補 | 分類・判断 |
|---|---|
| connectorLogic / markdown events | 文書で案内された旧helper／互換re-export。静的参照は見つからないが外部の利用意図が未確定 |
| WeightedDefinition等 | 公開型。barrel契約を維持 |
| dependency-cruiser、jscpd、markdownlint-cli2、textlint | subprocessで参照するCLI。Knipの限界 |
| c8 | 旧比較実験と構成fingerprintに関わる |
| dexie-react-hooks | 静的な利用なし。依存/lockを変更する削除は別判断 |

AUDIT-005/006/007は現行のauthored Coverage、CI、全体の型検査と残債を確認。008は候補分類、009は現行Architectureへの導線を確認した。旧READMEの全例の修正は残る。文書影響はUpdated（品質手順・ADR・Architecture・Finding・ロードマップ）。DB/Recipe/公開・Workerの製品仕様は変更に該当しない。

## 最終検証

quality:fast、quality:gate、analyze:all、analyze:complexity再計測、quality:compare、docs:checkとgit diff --checkを実行。Node 1,339、設備Unit 28、必須設備Fixture 12（任意含む全19）、Chromium E2E 7、互換性129が通った。固定100 Seedは84成功・16失敗で、全105 Goldenはfingerprint完全一致。新規必須違反、禁止依存、runtime SCCは0。型診断6件、ESLint指摘359件を解消した。Source、E2E、品質Baseline、製品Golden、依存lock、品質設定をGit差分で確認した。[計測記録](../../../../reports/quality/tooling-refactor/comparison.json)

## マージ判断

ゲートの成否と別に、最初の拒否、証拠欠損時の扱い、期待値の独立性、設備の追加費用を評価した。Phase 3.5-08へF2、残型診断と未使用候補、全Report schema/lineage、他ブラウザと大規模候補、Worker Heapを引き継ぐ。最終判断は利用者がPR差分と最新CIを確認して行う。
