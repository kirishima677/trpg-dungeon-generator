import { useRef } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/shallow";
import type { GenerationWorkspaceController } from "../../../generation/workspace/store";
import { STAGE_LABELS, PHASE_LABELS } from "../../../generation/workspace/labels";
import { buildRecipeExport } from "../../../model/generation/recipe";
import { GENERATION_LIMITS } from "../../../model/generation/profile";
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
};

export function GenerationJobControls({ controller, error, execute }: JobControlsProps) {
  const s = useStore(controller.store, useShallow(state => ({
    status: state.status,
    recipe: state.recipe,
    revision: state.revision,
    preparedRevision: state.preparedRevision,
    diagnostics: state.diagnostics,
    error: state.error,
  })));
  const { actions } = controller;
  const { recipe } = s;
  const busy = actions.busy();
  const file = useRef<HTMLInputElement>(null);
  return (
    <section className="generation-job" aria-label="生成操作">
      <h2>入力を確認して生成</h2>
      <div className="generation-actions">
        <button disabled={busy} onClick={() => void actions.prepare()}>
          設定を確認・最新素材でRecipe作成
        </button>
        <button
          className="generation-primary"
          disabled={
            busy ||
            s.status !== "ready" ||
            !s.recipe ||
            (s.preparedRevision !== null &&
              s.preparedRevision !== s.revision)
          }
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
        <button disabled={busy} onClick={() => file.current?.click()}>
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
        ref={file}
        aria-label="Recipe JSONファイル"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f)
            void execute(async () => {
              if (f.size > GENERATION_LIMITS.recipeBytes)
                throw new Error("Recipeは32 MiBまでです。");
              await actions.importRecipe(await f.text());
            });
        }}
      />
      <p role="status" aria-live="polite">
        {STATUS_LABELS[s.status]}
        {s.status === "ready" && s.preparedRevision === null
          ? "（読み込んだRecipeの固定素材を使用）"
          : ""}
      </p>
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
