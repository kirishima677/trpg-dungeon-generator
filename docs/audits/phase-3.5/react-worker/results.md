# Phase 3.5-06の実装・検証とマージ評価

評価は **B — Merge with Follow-up**。進捗を購読する範囲を絞り、閉じた編集ウィンドウの登録が次回openまでに解放される構造にした。主要な費用は購読箇所・内部componentの増加、open時の走査、最後の閉じたWindowProxyの遅延解放。大規模候補のMain復元、転送容量、ブラウザ間のメモリ差は後続評価に残る。

[開始点と対象選定](plan.md)、[状態・リソースの正本](../../../architecture/react-state-worker.md)、[ADR-0022](../../../adr/0022-generation-ui-and-popup-lifecycle.md)、[再現手順](reproduction.md)、[機械可読資料](../../../../reports/quality/react-worker/README.md)。

## 変更とFinding

| Finding | 状態 | 証拠と次の判断 |
|---|---|---|
| AUDIT-003 Medium | Addressed | Settingsがform/baseline/seed/themeのみ購読。親は候補・保存・履歴、JobControlsはRecipe・診断、進捗は子の単一値。設定の意図した更新は通り、進捗のみ3更新のProfiler commitは3→0、Work DOMは30→40→削除。操作応答時間全体の短縮は別測定 |
| AUDIT-014 Medium | Addressed for repeated opens | 別名12窓のold登録が掃除される。旧実装を隔離して同テストが失敗することを確認。実ブラウザで同名focus後も未保存編集中の値を保ち、close後は保存済み値を開き直せる。最後のcloseから次回openまで1件以上残り得る |
| AUDIT-004 Medium | Evaluated / Open | 既存の1/10/40/100/200部屋Previewと、実7部屋候補のMain復元・保存の反復を区別。200部屋指定は中断経路。40〜200部屋の完全な有効候補と長いMain taskの因果は未評価 |
| AUDIT-013 Medium | Evaluated / Open | Recipe単体と転送候補全体の同32 MiB制限。既存の版・形・jobId・意味検査と候補保持を維持。上限近傍の有効生成とEnvelope容量の仕様判断は後続 |
| AUDIT-001、002-F1/F2 | Regression / Carry-forward | CAS/旧writer隔離とMarkdown競合、独立ValidatorとGM/Player分離を回帰。F1は3.5-07、F2のphase順の完全な型保証も3.5-07 |

Reactの責務整理に加え、Window登録の掃除はリソース解放の修正として独立コミットにした。Worker実装では、受信時にportを終了し、その後にMainで候補を復元する既存の境界が成立していた。この順序を保ち、有効resultを渡して終了と3 listenerの解除を見た後にcancelしても、結果が採用されずWORKER_CANCELLEDが返る経路を追加検証した。

## 静的比較とマージ判断

[前後の静的・実行時計測](measurements.md)と[検証JSON](../../../../reports/quality/react-worker/comparison.json)に結果を記録した。マージ評価はgateの成否と別に、誤った結果の反映、保存原子性、公開範囲、解放の証拠、比較の限界を検討した。

| 評価軸 | 判定 | 根拠・残る費用 |
|---|---|---|
| 責務・局所的理解・変更容易性 | Improved | 進捗表示と操作を探す入口が明確。新component、selector、error共有propsを通じた追跡が増える |
| 全体理解・依存 | Mixed | Storeと生成/保存の正本は一つ。WorkspaceからJobControlsへの内部依存が増える |
| 型安全・状態所有権 | Improved | 表示の依存フィールドを明示。Jobの識別・Cancel状態はController/Workerに残る。新しいPhase型は導入しない |
| 非同期整合・時間的結合 | Unchanged | prepare ticket、draft revision、Worker jobId、terminal/AbortSignal、保存中選択制約、CAS epochを使用。進捗表示の切り離しによる通知順変更はない |
| リソース・ライフサイクル | Improved | 同名focusを維持し、次回openでclosedを削除。解除範囲はopener内。インターバルと追加Browser listenerは不要 |
| 描画 | Mixed | 進捗時の設定commitを削減。layout/paintを個別には評価していない |
| メモリ | Improved in sampled scenario | 実ブラウザの反復結果とclosed参照の負対照。特定Objectのretained sizeやプロセス全体の改善量は未測定 |
| テスト容易性・統制 | Improved | progress限定、復元中cancel、closed解放、既存実ブラウザ回帰を区別。自動的な全呼出graph/retainer判定は未実施 |

新規の必須違反、Golden差異、保存・公開の新規回帰があればマージ判定を見直す。現行のBは実測範囲での改善と残る明確な調査項目に基づく。最終マージ判断はPR差分と最新CIを確認した利用者が行う。

## 仮想変更による局所性

| 将来の変更 | Before | After | 同時に見るもの |
|---|---|---|---|
| Work表示へ工程の説明を追加 | GenerationWorkspace全体で候補描画・Recipe操作と同居 | GenerationJobControls内のGenerationProgressを編集。Store/Workerまで編集するのは通知意味が変わる場合 | Progress型、GM/Player切替、Work DOM・Golden |
| 事前検証ボタンの有効条件 | GenerationWorkspaceの長いJSX | GenerationJobControlsに表示条件、Controllerに実行guard。既存の二箇所を追跡 | preparedRevision、ticket、stale prepare test |
| 保存編集窓を再利用する動作の変更 | 呼出側とeditorWindowsの同名Map | editorWindowsで開窓とclosed掃除を判断。保存/Revisionはその呼出前に完了 | フォーカス、別名、blocked popup、IndexedDB E2E |
| Worker result復元中にナビゲーションする | Workspace Effect、runのticket、受信のterminal/abort、restore | 同じ境界。追加の復元中cancelテストが直接の入口 | 独立Validator、既存候補、Job履歴、E2E |

実行時間・認知負荷・tokenを見積もった値ではない。編集箇所が局所化しても、ユーザー操作からJob・保存までの調査には複数の境界が必要になる。

## 統制と保証範囲

| 複雑性の出所 | Ownerと不変条件 | 文書・機械検証 | 残存リスク |
|---|---|---|---|
| 頻繁な進捗と状態伝播 | ControllerのWork値をGenerationProgressだけが購読 | ADR-0022、ProfilerとDOM。型/禁止依存をgateで確認 | Browserでの全React commit、layout/paintは未計測 |
| closed参照と同名窓 | openerはclosedのみ破棄し、live focusでdraftを維持 | ADR-0022、隔離負対照、実窓再開、反復ヒープ | 最終close、他ブラウザ、多数live窓の走査 |
| Worker起動・転送・復元 | ClientがjobId/port/terminalを所有。Mainで検証してから候補採用 | ADR-0011、実Workerとprotocol異常、復元途中cancel、GCとは独立のlive count | Worker heap、巨大有効候補、完全なイベント順の網羅 |
| draft・保存中の編集 | SessionとRepositoryがepoch/Revisionとatomic CASを所有 | ADR-0019、Node/IndexedDB/旧writer回帰、新規Source差分確認 | 同一Documentへの無条件統合は行わない既存契約 |
| GM/Playerと出版 | Reactの表示境界、独立投影、Snapshot providerとrevision | 公開Projection資料、sentinel、DOM/ファイルの回帰 | 印刷/PNG/PieceSheetの反復Memory未測定 |
| 独立Validatorと決定性 | 選択・Work・生成結果は既存Domain/Validator | ADR-0020/0021、105 Goldenと固定100の個別比較 | 既存F1到達性とF2phase契約の残り |

## 検証結果

`quality:fast`、`quality:gate`、`analyze:all`、個別 `analyze:complexity`、`docs:check` と `git diff --check` を実行。1,329 Nodeテスト、品質設備19テスト、必須Tool fixture 12、互換性129、Chromium E2E 7、Production buildが成功した。Golden 105ケースのfingerprint完全一致、固定100 Seedは84成功・16失敗が個別一致。新規必須違反・禁止依存・Runtime循環は0。ESLint既存指摘8件を解消し、既存型診断59件を記録した。比較と既存負債の数は[検証JSON](../../../../reports/quality/react-worker/comparison.json)を参照。

Source比較ではDomain、Application、Repository、Document・Recipe・DB、Worker実装、Store正本、出版投影、既存Golden/品質基準、依存lockを変更していない。実ブラウザではMarkdownの保存競合と再読込、v7移行、GM/PlayerのDOMと出力、別窓の未保存編集、実Workerの停止と再実行を確認した。

## 文書影響

Updated。React/Store/Worker、Module Catalog、変更案内、ADR、Finding、ロードマップを更新。Not Applicable。DB/JSON/Recipe/Worker protocol・公開投影の仕様は契約の変更がないため既存文書を参照する。未測定のブラウザ・容量・retainerは調査の残課題として記録する。
