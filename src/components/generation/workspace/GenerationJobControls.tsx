import type { RefObject } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/shallow";
import type { GenerationWorkspaceController, WorkspaceState } from "../../../generation/workspace/store";
import { STAGE_LABELS, PHASE_LABELS } from "../../../generation/workspace/labels";
import { buildRecipeExport } from "../../../model/generation/recipe";
import { GENERATION_LIMITS } from "../../../model/generation/profile";
import { GenerationInputError } from "../../../model/generation/errors";
import type { GenerationDiagnostic } from "../../../model/generation/preflight";
import { downloadJson } from "../../../utils/exportImport";

const STATUS_LABELS = {
  idle: "設定を編集中",
  preparing: "入力の事前検証中",
  ready: "生成を開始できます",
  starting: "生成用Workerを起動中",
  running: "ダンジョンを生成中",
  cancelling: "生成を停止中",
  cancelled: "生成を中断しました",
  succeeded: "生成候補を確認できます",
  failed: "処理を完了できませんでした",
  applying: "新しいDocumentを保存中",
  applied: "新しいDocumentを保存しました",
};
type JobControlsProps = {
  controller: GenerationWorkspaceController;
  error: string;
  execute: (action: () => void | Promise<void>) => Promise<void>;
  recipeFile: RefObject<HTMLInputElement | null>;
};
type JobStatus = Pick<WorkspaceState, "status" | "preparedRevision" | "diagnostics"> & {
  hasFailureReport: boolean;
  lastStatus?: string;
};

const MATERIAL_CODES = new Set([
  "MISSING_PIECE",
  "MISSING_ROOM_THEME",
  "MISSING_FACTION",
  "MISSING_ENCOUNTER",
  "MISSING_CONTENT",
  "ADJACENCY_TARGET_UNAVAILABLE",
  "INSUFFICIENT_FACTION_CANDIDATES",
  "FACTION_ROOM_THEME_UNAVAILABLE",
  "ENCOUNTER_REQUIRED_CONTENT_UNAVAILABLE",
  "INSUFFICIENT_ENCOUNTER_CANDIDATES",
  "EMPTY_OPTIONAL_CONTENT",
]);
const WORKER_FAILURES = new Set([
  "WORKER_LOAD_OR_RUNTIME_FAILED",
  "WORKER_MESSAGE_CLONE_FAILED",
  "WORKER_PROTOCOL_OR_RESULT_INVALID",
  "WORKER_START_TIMEOUT",
  "WORKER_UNAVAILABLE",
  "WORKER_EXECUTION_FAILED",
]);

function DiagnosticAction({ diagnostic: d }: { diagnostic: GenerationDiagnostic }) {
  if (d.code === "SAMPLE_RECIPE_UNAVAILABLE")
    return <a href="#generation-start-title">サンプル一覧へ戻る</a>;
  if (MATERIAL_CODES.has(d.code))
    return <>素材を確認してください。 <a href="#generation-materials">素材の一覧と管理</a></>;
  if (d.code === "ZERO_TOTAL_WEIGHT")
    return <>候補の素材と設定した重みを確認してください。 <a href="#generation-materials">素材の一覧と管理</a></>;
  if (d.state === "PROVEN_IMPOSSIBLE")
    return <>必須数や接続条件を見直してください。 <a href="#generation-settings">生成設定へ</a></>;
  if (d.stage === "input-preparation" && d.severity === "error")
    return <>形式やバージョンを確認してください。 <a href="#generation-settings-reference">設定項目リファレンス</a></>;
  if (d.severity === "error")
    return <a href="#generation-settings">生成設定を確認する</a>;
  return null;
}

function GenerationJobStatus({ status, preparedRevision, diagnostics, hasFailureReport, lastStatus }: JobStatus) {
  const workerFailed = status === "failed" && !hasFailureReport &&
    !diagnostics.some((d) => d.severity === "error") && WORKER_FAILURES.has(lastStatus ?? "");
  return (
    <>
      <p role="status" aria-live="polite">
        {STATUS_LABELS[status]}
        {status === "ready" && preparedRevision === null && "（読み込んだRecipeの固定素材を使用）"}
      </p>
      {status === "ready" && <p>事前検証が完了しました。「生成開始」で探索します。</p>}
      {(status === "succeeded" || status === "applied") && (
        <p><a href="#generation-review">結果を確認</a>し、必要なら<a href="#generation-save">保存・編集</a>に進めます。</p>
      )}
      {status === "cancelled" && <p>再開するときは設定を確認するか、Recipeを読み込み直してください。</p>}
      {workerFailed && <p>生成用Workerに問題が発生しました。入力を確認して再試行し、繰り返す場合は画面を開き直してください。</p>}
      {status === "failed" && hasFailureReport && <p><a href="#generation-failure">失敗の理由と対応を見る</a></p>}
    </>
  );
}

export function GenerationJobControls({ controller, error, execute, recipeFile }: JobControlsProps) {
  const s = useStore(controller.store, useShallow(state => ({
    status: state.status,
    recipe: state.recipe,
    revision: state.revision,
    preparedRevision: state.preparedRevision,
    diagnostics: state.diagnostics,
    error: state.error,
    hasFailureReport: state.failureReport !== null,
    lastStatus: state.history[0]?.status,
  })));
  const { actions } = controller;
  const { recipe } = s;
  const busy = actions.busy();
  const canRun = s.status === "ready" && recipe &&
    (s.preparedRevision === null || s.preparedRevision === s.revision);
  return (
    <section className="generation-job" aria-label="生成操作" id="generation-check" tabIndex={-1}>
      <h2>入力を確認して生成</h2>
      <p>設定を使う場合は事前検証で素材を固定します。Recipeを読み込んだ場合は、検証が済んだらそのまま生成できます。</p>
      <div className="generation-actions">
        <button className={canRun ? undefined : "generation-primary"} disabled={busy} onClick={() => void execute(actions.prepare)}>
          設定を確認・最新素材でRecipe作成
        </button>
        <button
          id="generation-run"
          className={canRun ? "generation-primary" : undefined}
          disabled={busy || !canRun}
          onClick={() => void actions.run()}
        >
          生成開始
        </button>
        <button
          disabled={!busy || s.status === "applying"}
          onClick={actions.cancel}
        >
          中断
        </button>
        <button disabled={busy} onClick={() => recipeFile.current?.click()}>
          Recipe JSONを読み込む
        </button>
        <button
          disabled={!recipe || busy}
          onClick={() =>
            recipe && void execute(async () =>
              downloadJson(
                await buildRecipeExport(recipe),
                "prepared-recipe.gm.json",
              ),
            )
          }
        >
          準備したRecipeを出力（GM専用）
        </button>
      </div>
      <input
        hidden
        type="file"
        accept=".json,application/json"
        ref={recipeFile}
        aria-label="Recipe JSONファイル"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f)
            void execute(() => actions.importRecipe(async () => {
              if (f.size > GENERATION_LIMITS.recipeBytes)
                throw new GenerationInputError("RECIPE_SIZE_LIMIT_EXCEEDED", "Recipeは32 MiBまでです。");
              return f.text();
            }));
        }}
      />
      <GenerationJobStatus
        status={s.status}
        preparedRevision={s.preparedRevision}
        diagnostics={s.diagnostics}
        hasFailureReport={s.hasFailureReport}
        lastStatus={s.lastStatus}
      />
      {s.recipe && (
        <details>
          <summary>準備したRecipe・確定設定</summary>
          <p>
            シード: <code>{s.recipe.seed}</code> / Fingerprint:{" "}
            <code>{s.recipe.inputFingerprint.value}</code>
          </p>
          <p>
            入力確認時の素材を固定しています。生成中の設定変更は実行中のJobへ反映しません。
          </p>
          {s.preparedRevision !== null &&
            s.preparedRevision !== s.revision && (
              <p>
                設定が変更されています。新しい設定で生成するには再度、事前検証してください。
              </p>
            )}
          <pre>
            {JSON.stringify(
              s.recipe.inputSnapshot.effectiveSettings,
              null,
              2,
            )}
          </pre>
        </details>
      )}
      <GenerationProgress controller={controller} />
      {s.diagnostics.length > 0 && (
        <ul aria-label="事前検証の診断">
          {s.diagnostics.map((d, i) => (
            <li key={i}>
              <strong>
                {d.state === "NOT_EVALUATED"
                  ? "未評価"
                  : d.severity === "error"
                    ? "エラー"
                    : d.severity === "warning"
                      ? "警告"
                      : "情報"}
              </strong>{" "}
              {d.message} <code>{d.code}</code>
              <small><DiagnosticAction diagnostic={d} /></small>
            </li>
          ))}
        </ul>
      )}
      {(s.error || error) && <p role="alert">{s.error || error}</p>}
    </section>
  );
}

function GenerationProgress({ controller }: { controller: GenerationWorkspaceController }) {
  const progress = useStore(controller.store, state => state.progress);
  if (!progress) return null;
  return (
    <div aria-label="生成進捗">
      <p>
        {STAGE_LABELS[progress.stage]} ·{" "}
        {PHASE_LABELS[progress.phase]}
      </p>
      <progress
        aria-label="Work予算の消費"
        value={progress.workUnits}
        max={progress.totalWorkBudget}
      />
      <p>
        観測した処理量 {progress.workUnits.toLocaleString()} /{" "}
        {progress.totalWorkBudget.toLocaleString()} Work ·
        生成工程 {progress.successfulStages} / 7
        成功（組み立て・検証を除く）
      </p>
      <p>
        処理量は完成率ではありません。中断時は最後に届いた値で、最終消費量ではありません。
      </p>
    </div>
  );
}
