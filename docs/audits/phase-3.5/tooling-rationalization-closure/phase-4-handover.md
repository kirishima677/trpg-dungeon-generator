# Phase 4への引継ぎ

Phase 4評価は **B · Ready with Follow-up**。現行の上限と契約を保つ変更から進められる。正式な終結、マージ、残存リスクの受容、移行は利用者が判断する。個々のFindingの未解消は、以下の変更契機と観測範囲を添えて既存管理先で追跡する。[08の移行条件](../final-assessment/assurance-and-phase-4.md#phase-4の進め方)

| 領域と既存Finding | 分類 | 統制・再評価の契機 |
|---|---|---|
| 保存CASと旧DB、GM/Player公開分離（001・012） | Controlled | DB移行、transaction、公開field・成果物追加時に既存の実IndexedDB・sentinel・独立投影を使う |
| Generator/Validatorの独立と順序（002/F1/F2・011） | Controlled / Deferred | 現行のWork、診断と固定入力は保護。phase変更や新ファミリの追加で独立期待値・readonly・順序を再評価 |
| 有効な大規模生成、Work上限と大容量Import/Export（004・011・013） | Controlled / Undetermined | 現行制約と境界の拒否は確認済み。100・200室の有効候補、32 MiB近傍の実データ、より低い資源環境は未確認。上限、Geometry、Snapshot、Worker protocolを変える際に実測 |
| Worker peak、長期メモリ、最後の閉じた窓（004・013・014） | Undetermined / Deferred | Chromiumの回帰と08の短い反復まで。プール化、停止順、巨大候補、開窓頻度の変更時に保持・解放を追跡 |
| Browser実環境とCoverage（004・005・014） | Undetermined | 08 Playwright 3エンジンと現在のChromiumが証拠。Browser分岐の統合Coverage、モバイル、配布版Safari等は追加対応時に確認 |
| 広い型・未使用候補・文書差（007・008・009） | Deferred | 既存型のidentity、公開型と動的入口。Tool更新・削除や資料更新時に検証 |
| 設備の証拠、必須Group（006・015・016） | Controlled | 別時点・欠落・重複・未評価・失敗を拒否する既存契約。Tool/CI/基準変更時に正負例を再実行 |
| D1と文書検査の集中（017・018） | Deferred | 017 Partial、018 Open。文書契約の変更、実不具合、測定可能な費用や変更波及が生じた場合に再評価 |
| R1読者・P1構成移行 | Undetermined / Deferred | 現行出力とFingerprintを保持。外部読者の確認、個別承認のある構成移行が判断契機 |
| 端末間同期、自動マージ、現行サイズ・予算境界 | Accepted Constraint | 文書化済みの製品契約。未知の上限近傍や長期性能を受容済みとみなさない |

終結時点で新たなBlocking事項は確認されなかった。必須Gateの誤成功、根拠のないGolden差、保存消失、情報漏えい、独立検証の破損、資源の管理不能が再現した場合は、終結・移行評価を見直す。旧OS、外部出力の利用者、将来のパッケージ取得は未確認のまま追跡する。

## 継続運用

- **日常開発**　変更領域の局所テスト・個別解析と `quality:fast` を使う。PR前は既存の完全ゲートと文書検査、CI全groupの確定結果とEvidenceを確認する。
- **境界変更**　Domain、Generator、Validator、Repository、Worker、UI、保存・公開・Evidenceの契約が変わる場合は、影響範囲の依存・複雑性・状態の所有者を確認し、該当回帰を選ぶ。一般化できない結果と未計測の境界を明記する。[変更ガイド](../../../architecture/change-guide.md)・[既存のPhase 4計画](../final-assessment/assurance-and-phase-4.md)
- **設備変更**　対応する品質要求、既存の設備や標準Toolで不足する根拠、独立性、追加コードと依存、運用費用と変更範囲、廃止の条件を決定前に説明する。既存入口を用いた正常・異常・未評価・同Ref・リモートCIで再適格性を確認する。置換により不要になった旧処理は、読者と固定Refによる再現を確認して退役する。
- **比較と保管**　既存のADR、Finding、BaselineとGoldenの管理を使用。基準、計測定義、出力を変える場合は目的・差・範囲・承認の記録が必要。小さい証拠はGit、rawや巨大出力は既存cache/Artifactとする。[品質コマンド](../../../development/quality/command-reference.md)・[Baselineの管理](../../../development/quality/baseline-management.md)

利用者の判断事項は、終結・マージ・Phase 4開始、上記未計測項目の優先度と担当、将来R1を変更する場合の利用者確認、P1構成移行の個別承認。終結時点で新たな受容の承認や担当割当は記録していない。
