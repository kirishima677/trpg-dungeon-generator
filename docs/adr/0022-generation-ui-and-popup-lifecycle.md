# ADR-0022: 生成画面の購読範囲と編集ウィンドウ登録の寿命

- Status: Accepted
- Date: 2026-12-01
- Decision Date: 2026-12-01
- Record Type: Contemporary
- Subsystem: React / Zustand / Editor Windows
- Related Issues: AUDIT-003, AUDIT-014
- Related Pull Requests: None
- Related Documents: [React・State・Worker](../architecture/react-state-worker.md)、[Phase 3.5-06](../audits/phase-3.5/react-worker/plan.md)
- Supersedes: None
- Superseded By: None

## Context

生成中の進捗通知はWorkを逐次表示する。従来のWorkspaceとSettingsは全Storeを購読し、進捗だけでも設定のコミットが起きた。生成候補ごとの別名WindowProxyは、閉じても登録に残った。

## Problem

状態とリソースの寿命を、その利用者と更新の頻度に合わせる。画面遷移、明示Apply、同名Editorへのフォーカス、実行中Jobの識別を保つ。

## Constraints

新規ランタイム依存を使わない。Worker v1、Recipe、Work、生成結果、DB v8、保存時のRevisionおよび公開モデルの契約に従う。

## Decision Drivers

実際に描画する値の購読、頻繁な進捗更新の局所化、閉じたWindowProxyの参照解放、既存の未保存編集の保持。

## Considered Options

- Store全体購読、または親子全般へのmemo追加。頻繁な進捗の所有先が広く残る。
- Store分割・進捗スロットリング。状態伝播や通知粒度が変わるため、今回の根拠に対して変更が広い。
- 定期タイマーや子のunloadを使う窓掃除。永続Timerが増え、再読込やブラウザ復元時の寿命判定が難しい。
- 次のopenでclosed登録を掃除し、同名で開いている窓にフォーカスする。

## Decision

進捗はGenerationProgressが単一値を購読する。GenerationJobControlsは準備・Recipe・開始・中断を表示し、SettingsとWorkspace本体は既存Storeの必要な値を浅い比較で購読する。ジョブやDraftの正本はWorkspace Controllerが所有する。

Window登録はopenerのmoduleに置き、同じopenerから次に開く前に、closedの参照だけを除去する。同名で開いている窓に対する再要求はfocus。閉じた窓は保存済みDocumentを開き直す。

## Rationale

進捗を受けるたびに設定を再評価する必要がない。WindowProxy.closedは再読込と確定した閉鎖を区別でき、openerに常設監視を加えず反復時の閉じた登録の累積を防げる。

## Consequences

表示componentと購読が増える。新規openで開いている登録数に応じた走査が入る。最後のcloseから次のopenまではclosed参照が残り、opener終了でも解放される。この判断は意図的な同時open数の上限を設定しない。

## Invariants

RecipeとWork通知はControllerから読み、コピーした派生Storeを作らない。Player表示ではGM操作・進捗を描画しない。文書を保存してから独立した操作でEditorを開く。focus再利用で既存のdraftを置き換えない。

## Verification

React Profilerの進捗のみ更新、Work表示の更新と消去、GM・Player切替、実ブラウザ上の同名focus・再open、12個の閉じた登録の負対照、実Worker・IndexedDB・Golden回帰。

## Reconsideration Criteria

多数のライブ窓による走査コストや最後のclosed参照が無視できない場合、または実ブラウザでWindowProxy.closedの挙動に差が見つかった場合。

## Evidence

- [GenerationJobControls](../../src/components/generation/workspace/GenerationJobControls.tsx)
- [editorWindows](../../src/editor/editorWindows.ts)と[解放検証](../../tests/editorWindows.test.ts)
- [実行時評価](../audits/phase-3.5/react-worker/results.md)

## Open Questions

Firefox/WebKitでの反復ヒープと、最後のclosed参照を含むRetaining Pathは未測定。
