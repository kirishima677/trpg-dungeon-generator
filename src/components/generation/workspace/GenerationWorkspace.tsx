import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/shallow";
import { createGenerationWorkspace } from "../../../generation/workspace/store";
import type { GenerationWorkspaceController } from "../../../generation/workspace/store";
import { createGenerationInputReader } from "../../../repository/generationInputReader";
import { dungeonRepository } from "../../../repository/dungeonRepository";
import { db } from "../../../db";
import { openEditorWindow } from "../../../editor/editorWindows";
import { buildRecipeExport } from "../../../model/generation/recipe";
import { buildExportEnvelope, downloadJson } from "../../../utils/exportImport";
import { GenerationSettings } from "./GenerationSettings";
import { GenerationPreviewPanel, downloadText } from "./GenerationPreviewPanel";
import { GenerationReportPanel } from "./GenerationDetails";
import {
  renderGenerationReportMarkdown,
  exportIntegratedDebugJson,
} from "../../../model/generation/integrated";
import { GenerationJobControls } from "./GenerationJobControls";
import { GenerationStart, GenerationSteps, readSampleRecipe } from "./GenerationStart";

export function GenerationWorkspaceWindow() {
  const [controller, setController] =
    useState<GenerationWorkspaceController | null>(null);
  useEffect(() => {
    const c = createGenerationWorkspace({
      readerFactory: (p) => createGenerationInputReader(db, p),
      repository: dungeonRepository,
      openDocument: (id) =>
        openEditorWindow(
          `generated-dungeon-${id}`,
          { dungeonId: id },
          "popup=yes,width=1440,height=1000",
        ),
    });
    setController(c);
    const unload = () => c.actions.cancel();
    window.addEventListener("pagehide", unload);
    return () => {
      window.removeEventListener("pagehide", unload);
      c.actions.dispose();
    };
  }, []);
  return controller ? (
    <GenerationWorkspace controller={controller} />
  ) : (
    <p role="status">生成画面を準備しています…</p>
  );
}
export function GenerationWorkspace({
  controller,
}: {
  controller: GenerationWorkspaceController;
}) {
  const s = useStore(controller.store, useShallow(state => ({
      status: state.status,
      entries: state.entries,
      selected: state.selected,
      revision: state.revision,
      name: state.name,
      navigationError: state.navigationError,
      failureReport: state.failureReport,
      history: state.history,
      hasInputError: state.diagnostics.some((d) => d.severity === "error"),
      hasRun: state.jobId !== null || state.progress !== null,
    }))),
    { actions } = controller,
    [audience, setAudience] = useState<"gm" | "player">("gm"),
    [error, setError] = useState(""),
    recipeFile = useRef<HTMLInputElement>(null);
  const busy = actions.busy(),
    entry = s.entries.find((_, index) => index === s.selected),
    candidate = entry?.candidate,
    gm = audience === "gm";
  const execute = async (fn: () => void | Promise<void>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "操作に失敗しました。");
    }
  };
  const focusSettings = () => document.getElementById("generation-settings")?.focus();
  return (
    <main className="generation-workspace">
      <header>
        <div>
          <h1>ダンジョン自動生成</h1>
          <p>
            生成結果を確認し、新しいダンジョンとして保存します。プレビューは読み取り専用です。
          </p>
        </div>
        <div className="generation-actions" role="group" aria-label="表示対象">
          <button
            aria-pressed={gm}
            onClick={() => {
              setAudience("gm");
              setError("");
            }}
          >
            GM表示
          </button>
          <button
            aria-pressed={!gm}
            onClick={() => {
              setAudience("player");
              setError("");
            }}
          >
            Player表示
          </button>
        </div>
      </header>
      {gm && (
        <>
          <GenerationSteps
            status={s.status}
            hasCandidate={!!candidate}
            hasInputError={s.hasInputError}
            hasRun={s.hasRun}
            saved={entry?.save?.status === "saved" || entry?.save?.status === "already-applied"}
          />
          <GenerationStart
            busy={busy}
            loadSample={(id) => {
              void execute(() => actions.importRecipe((signal) => readSampleRecipe(id, signal)));
              document.getElementById("generation-check")?.focus();
            }}
            chooseFile={() => recipeFile.current?.click()}
          />
        </>
      )}
      {gm ? (
        <div className="generation-workspace-layout">
          <GenerationSettings controller={controller} />
          <div className="generation-workspace-main">
            <GenerationJobControls controller={controller} error={error} execute={execute} recipeFile={recipeFile} />
            {candidate && (
              <>
                <section aria-label="生成候補の比較" id="generation-review" tabIndex={-1}>
                  <h2>生成候補</h2>
                  <p>
                    現在と直前の成功候補を保持します。設定変更や生成失敗で候補を書き換えません。
                  </p>
                  <div className="generation-candidates">
                    {s.entries.map((e, i) => (
                      <button
                        key={e.candidate.candidateId}
                        disabled={busy}
                        aria-pressed={s.selected === i}
                        onClick={() => actions.select(i)}
                      >
                        <strong>
                          {i === 0 ? "今回" : "前回"} ·{" "}
                          {e.candidate.recipe.seed}
                        </strong>
                        <span>
                          {e.candidate.plan.statistics.roomCount}部屋 · 通路
                          {e.candidate.plan.statistics.corridorCells}セル · 勢力
                          {e.candidate.plan.statistics.factions} · 遭遇
                          {e.candidate.plan.statistics.encounters} · Entity
                          {e.candidate.plan.statistics.entityGroups}群 / 数量
                          {e.candidate.plan.statistics.quantity}
                        </span>
                        <span>
                          目的{e.candidate.plan.statistics.objectives} ·{" "}
                          {Math.round(e.timings.totalMs)}ms ·{" "}
                          {e.candidate.report.budget.used} Work
                        </span>
                      </button>
                    ))}
                  </div>
                  {entry.revision !== s.revision && (
                    <p role="status">
                      表示中の候補は固定Recipeの結果です。現在の設定とは異なる場合があります。
                    </p>
                  )}
                  <p>
                    候補の確定シード: <code>{candidate.recipe.seed}</code>
                  </p>
                  <div className="generation-actions">
                    <button
                      disabled={busy}
                      onClick={() => void actions.regenerate()}
                    >
                      同じRecipeで再生成
                    </button>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void execute(() => actions.regenerate(true))
                      }
                    >
                      素材・設定を固定して新しいシードで生成
                    </button>
                    <button onClick={focusSettings}>設定を変更して生成</button>
                  </div>
                  <details>
                    <summary>この候補の設定・実測時間</summary>
                    <p>
                      候補 {candidate.candidateId} / Recipe{" "}
                      {candidate.plan.recipeIdentity}
                    </p>
                    <p>
                      Worker起動 {entry.timings.startupMs.toFixed(1)}ms /
                      Worker内の検証・生成・組み立て{" "}
                      {entry.timings.workerMs.toFixed(1)}ms / 受信後の候補再検証{" "}
                      {entry.timings.hydrateMs.toFixed(1)}ms / 全体{" "}
                      {entry.timings.totalMs.toFixed(1)}ms
                    </p>
                    <dl aria-label="実行時間">
                      {Object.entries({
                        起動: entry.timings.startupMs,
                        Recipe検証: entry.timings.phases?.recipeMs,
                        Context構築: entry.timings.phases?.contextMs,
                        統合生成: entry.timings.phases?.generationMs,
                        Document組み立て検証: entry.timings.phases?.assemblyMs,
                        受信後の再検証: entry.timings.hydrateMs,
                        転送と応答待ち: entry.timings.transportAndDispatchMs,
                        全体: entry.timings.totalMs,
                      }).map(([label, ms]) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>
                            {ms === undefined
                              ? "未計測"
                              : `${ms.toFixed(1)} ms`}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <small>
                      転送と応答待ちは全体時間から各処理時間を差し引いた値で、メッセージの検査・ブラウザの待ち時間を含みます。
                    </small>
                    <pre>
                      {JSON.stringify(
                        candidate.recipe.inputSnapshot.effectiveSettings,
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                </section>
                <GenerationPreviewPanel
                  key={`${candidate.candidateId}:gm`}
                  candidate={candidate}
                  audience="gm"
                />
                <section
                  className="generation-save"
                  aria-label="新規Document保存"
                  id="generation-save"
                  tabIndex={-1}
                >
                  <h2>新しいダンジョンとして保存</h2>
                  <p>
                    既存のDocumentへ上書き・部分反映しません。編集中の別ウィンドウは維持します。保存名はRecipeに影響しません。
                  </p>
                  <label>
                    保存名
                    <input
                      aria-label="生成Documentの保存名"
                      value={s.name}
                      maxLength={200}
                      disabled={
                        busy ||
                        entry.save?.status === "saved" ||
                        entry.save?.status === "already-applied"
                      }
                      onChange={(e) => actions.setName(e.target.value)}
                    />
                  </label>
                  <div className="generation-actions">
                    <button
                      className="generation-primary"
                      disabled={
                        busy ||
                        !s.name.trim() ||
                        entry.save?.status === "saved" ||
                        entry.save?.status === "already-applied"
                      }
                      onClick={() => void actions.save()}
                    >
                      {s.status === "applying"
                        ? "保存中…"
                        : "この候補を新規保存"}
                    </button>
                    <button
                      disabled={
                        entry.save?.status !== "saved" &&
                        entry.save?.status !== "already-applied"
                      }
                      onClick={actions.open}
                    >
                      編集画面で開く
                    </button>
                    <button
                      onClick={() =>
                        void execute(() =>
                          downloadJson(
                            buildExportEnvelope(candidate.document),
                            "generated-dungeon.gm.json",
                          ),
                        )
                      }
                    >
                      Document JSONを出力（GM専用）
                    </button>
                  </div>
                  {entry.save &&
                    (entry.save.status === "saved" ||
                      entry.save.status === "already-applied") && (
                      <p role="status">
                        保存済みです。「編集画面で開く」から手動編集を続けられます。
                      </p>
                    )}
                  {entry.save && "message" in entry.save && (
                    <p role="alert">
                      保存できませんでした: {entry.save.message}{" "}
                      候補を保持しているので、保存を再試行できます。
                    </p>
                  )}
                  {s.navigationError && <p role="alert">{s.navigationError}</p>}
                </section>
                <GenerationReportPanel
                  report={candidate.report}
                  onSettings={focusSettings}
                />
                <div className="generation-actions">
                  <button
                    onClick={() =>
                      void execute(async () =>
                        downloadJson(
                          await buildRecipeExport(candidate.recipe),
                          "candidate-recipe.gm.json",
                        ),
                      )
                    }
                  >
                    候補のRecipe（GM専用）
                  </button>
                  <button
                    onClick={() =>
                      void execute(() =>
                        downloadText(
                          exportIntegratedDebugJson(
                            candidate.recipe,
                            candidate.plan,
                            candidate.report,
                          ),
                          "generated-plan.gm.json",
                          "application/json",
                        ),
                      )
                    }
                  >
                    Plan JSON（GM専用）
                  </button>
                  <button
                    onClick={() =>
                      void execute(() =>
                        downloadText(
                          renderGenerationReportMarkdown(candidate.report),
                          "generation-report.gm.md",
                          "text/markdown",
                        ),
                      )
                    }
                  >
                    レポート（GM専用）
                  </button>
                </div>
              </>
            )}
            {!candidate && (
              <section className="generation-empty">
                <h2>ここに生成結果を表示します</h2>
                <p>
                  設定を確認してRecipeを作成した後、「生成開始」を押してください。ライブラリへの自動登録やDocumentの自動保存は行いません。
                </p>
              </section>
            )}
            {s.failureReport && (
              <GenerationReportPanel
                report={s.failureReport}
                onSettings={focusSettings}
              />
            )}
            {s.history.length > 0 && (
              <details>
                <summary>この画面での実行履歴（最大20件）</summary>
                <ul>
                  {s.history.map((h) => (
                    <li key={h.jobId}>
                      {h.seed} · {h.status} ·{" "}
                      {h.roomCount === undefined
                        ? "結果なし"
                        : `${h.roomCount}部屋`}{" "}
                      · {h.work ?? "未観測"} Work
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        </div>
      ) : (
        <div className="generation-player">
          <p>Player用プレビュー · 地図と公開された導入文を確認できます。</p>
          {candidate ? (
            <GenerationPreviewPanel
              key={`${candidate.candidateId}:player`}
              candidate={candidate}
              audience="player"
            />
          ) : (
            <p>表示できるマップがありません。</p>
          )}
        </div>
      )}
    </main>
  );
}
