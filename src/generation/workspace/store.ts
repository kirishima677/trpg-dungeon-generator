import { createStore } from "zustand/vanilla";
import {
  GENERATION_PRESETS,
  normalizeProfile,
} from "../../model/generation/profile";
import type { GenerationProfile } from "../../model/generation/profile";
import {
  toProfileForm,
  fromProfileForm,
  patchProfileForm,
} from "../profileForm";
import type { ProfileForm } from "../profileForm";
import type { GenerationRecipe } from "../../model/generation/recipe";
import {
  parseRecipeJson,
  createGenerationRecipe,
} from "../../model/generation/recipe";
import { buildGenerationContext, inputFailure } from "../../model/generation/context";
import { generateRandomSeed } from "../../model/random";
import { prepareGeneration } from "../../application/generation/prepareGeneration";
import type { GenerationInputReader } from "../../model/generation/request";
import type {
  GeneratedDungeonCandidate,
  GeneratedDungeonRepository,
  ApplyGenerationResult,
} from "../../application/generation/generationService";
import {
  applyGeneratedDungeon,
  nameGeneratedDungeonCandidate,
} from "../../application/generation/generationService";
import type { GenerationDiagnostic } from "../../model/generation/preflight";
import type {
  GenerationProgressEvent,
  GenerationReport,
} from "../../model/generation/integrated";
import { runGenerationWorker, GenerationWorkerError } from "../worker/client";
import type { WorkerFactory, WorkerTimings } from "../worker/client";
export type WorkspaceStatus =
  | "idle"
  | "preparing"
  | "ready"
  | "starting"
  | "running"
  | "cancelling"
  | "cancelled"
  | "succeeded"
  | "failed"
  | "applying"
  | "applied";
export interface CandidateEntry {
  candidate: GeneratedDungeonCandidate;
  revision: number;
  timings: WorkerTimings;
  save?: ApplyGenerationResult;
}
export interface JobHistory {
  jobId: string;
  status: string;
  seed: string;
  roomCount?: number;
  work?: number;
  elapsedMs?: number;
}
export interface WorkspaceState {
  baseline: GenerationProfile;
  form: ProfileForm;
  seed: string;
  themeId: string;
  revision: number;
  status: WorkspaceStatus;
  recipe: GenerationRecipe | null;
  preparedRevision: number | null;
  diagnostics: GenerationDiagnostic[];
  error: string;
  jobId: string | null;
  progress: GenerationProgressEvent | null;
  entries: CandidateEntry[];
  selected: number;
  history: JobHistory[];
  failureReport: GenerationReport | null;
  name: string;
  navigationError: string;
}
export function createGenerationWorkspace(deps: {
  readerFactory: (profile: GenerationProfile) => GenerationInputReader;
  repository: GeneratedDungeonRepository;
  workerFactory?: WorkerFactory;
  openDocument?: (id: string) => boolean;
}) {
  const baseline = GENERATION_PRESETS[0];
  // A visible, editable first-run draft. The library preset and generation algorithms stay unchanged.
  const initialForm = patchProfileForm(
    patchProfileForm(
      patchProfileForm(toProfileForm(baseline), "scale.maxMapWidthCells", "32"),
      "scale.maxMapHeightCells",
      "32",
    ),
    "limits.maxTotalWorkUnits",
    "500000",
  );
  const store = createStore<WorkspaceState>(() => ({
    baseline,
    form: initialForm,
    seed: "",
    themeId: "",
    revision: 0,
    status: "idle",
    recipe: null,
    preparedRevision: null,
    diagnostics: [],
    error: "",
    jobId: null,
    progress: null,
    entries: [],
    selected: 0,
    history: [],
    failureReport: null,
    name: "自動生成ダンジョン",
    navigationError: "",
  }));
  let ticket = 0,
    active: ReturnType<typeof runGenerationWorker> | null = null,
    recipeLoad: AbortController | null = null,
    disposed = false;
  const busy = () =>
    ["preparing", "starting", "running", "cancelling", "applying"].includes(
      store.getState().status,
    );
  const history = (row: JobHistory) =>
    store.setState((s) => ({ history: [row, ...s.history].slice(0, 20) }));
  const edit = (
    patch: Partial<
      Pick<WorkspaceState, "form" | "seed" | "themeId" | "baseline">
    >,
  ) => {
    const previous = store.getState();
    store.setState({
      ...patch,
      revision: previous.revision + 1,
      error: "",
      ...(previous.status === "ready" ? { status: "idle" as const } : {}),
    });
  };
  const selected = () => {
    const s = store.getState();
    return s.entries[s.selected];
  };
  const actions = {
    edit,
    profile(profile: GenerationProfile) {
      edit({ baseline: profile, form: toProfileForm(profile) });
    },
    reset() {
      actions.profile(store.getState().baseline);
    },
    select(index: number) {
      if (busy() || !store.getState().entries[index]) return;
      const e = store.getState().entries[index];
      store.setState({
        selected: index,
        name: e.candidate.document.name,
        error: "",
        navigationError: "",
      });
    },
    setName(name: string) {
      if (
        busy() ||
        selected()?.save?.status === "saved" ||
        selected()?.save?.status === "already-applied"
      )
        return;
      store.setState({ name });
    },
    async prepare() {
      if (busy() || disposed) return;
      const id = ++ticket,
        s = store.getState();
      store.setState({ status: "preparing", error: "", diagnostics: [], progress: null, failureReport: null });
      try {
        const profile = normalizeProfile({
          ...fromProfileForm(s.form),
          createdAt: s.baseline.createdAt,
          updatedAt: s.baseline.updatedAt,
        });
        const result = await prepareGeneration(
          {
            generationProfileId: profile.id,
            ...(s.themeId ? { dungeonThemeId: s.themeId } : {}),
            ...(s.seed ? { seed: s.seed } : {}),
          },
          deps.readerFactory(profile),
        );
        if (disposed || id !== ticket) return;
        if (s.revision !== store.getState().revision) {
          store.setState({
            status: "idle",
            error: "確認中に設定が変更されました。再度、事前検証してください。",
          });
          return;
        }
        const recipe =
          result.status === "ready"
            ? result.context.recipe
            : (result.recipe ?? null);
        store.setState({
          status: result.status === "ready" ? "ready" : "failed",
          recipe,
          preparedRevision: s.revision,
          diagnostics: result.diagnostics,
          ...(recipe ? { seed: recipe.seed } : {}),
          error:
            result.status === "ready"
              ? ""
              : "入力を確認してください。探索は開始していません。",
        });
      } catch (e) {
        if (!disposed && id === ticket)
          store.setState({ status: "failed", diagnostics: inputFailure(e).diagnostics, error: "設定を確認してください。" });
      }
    },
    async importRecipe(source: string | ((signal: AbortSignal) => Promise<string>)) {
      if (busy() || disposed) return;
      const id = ++ticket, load = new AbortController();
      recipeLoad = load;
      store.setState({ status: "preparing", error: "", diagnostics: [], progress: null, failureReport: null });
      try {
        const text = typeof source === "string" ? source : await source(load.signal);
        if (disposed || id !== ticket) return;
        const recipe = await parseRecipeJson(text),
          prepared = await buildGenerationContext(recipe);
        if (disposed || id !== ticket) return;
        // Imported recipes are independent frozen snapshots. They never overwrite the settings draft or libraries.
        store.setState({
          recipe,
          preparedRevision: null,
          diagnostics: prepared.diagnostics,
          status: prepared.status === "ready" ? "ready" : "failed",
          error:
            prepared.status === "ready"
              ? ""
              : "このRecipeは内容確認のみ可能です。診断を確認してください。",
        });
      } catch (e) {
        if (!disposed && id === ticket)
          store.setState({ status: "failed", diagnostics: inputFailure(e).diagnostics, error: "Recipeを読み込めませんでした。" });
      } finally {
        if (recipeLoad === load) recipeLoad = null;
      }
    },
    async run(recipe?: GenerationRecipe) {
      if (busy() || disposed) return;
      const s = store.getState(),
        input = recipe ?? s.recipe;
      if (
        !input ||
        (!recipe &&
          (s.status !== "ready" ||
            (s.preparedRevision !== null && s.preparedRevision !== s.revision)))
      )
        return;
      const id = ++ticket,
        revision = recipe
          ? (s.entries.find((e) => e.candidate.recipe === recipe)?.revision ??
            -1)
          : (s.preparedRevision ?? -1);
      store.setState({
        status: "starting",
        error: "",
        progress: null,
        failureReport: null,
        navigationError: "",
      });
      const operation = runGenerationWorker(input, {
        factory: deps.workerFactory,
        onRunning: () => {
          if (!disposed && id === ticket) store.setState({ status: "running" });
        },
        onProgress: (progress) => {
          if (!disposed && id === ticket) store.setState({ progress });
        },
      });
      active = operation;
      store.setState({ jobId: operation.jobId });
      try {
        const { result, timings } = await operation.promise;
        if (disposed || id !== ticket) return;
        if (result.status === "success") {
          const entry: CandidateEntry = {
            candidate: result.candidate,
            revision,
            timings,
          };
          store.setState((old) => ({
            status: "succeeded",
            entries: [entry, ...old.entries.slice(0, 1)],
            selected: 0,
            name: entry.candidate.document.name,
            jobId: null,
          }));
          history({
            jobId: operation.jobId,
            status: "success",
            seed: input.seed,
            roomCount: entry.candidate.plan.statistics.roomCount,
            work: entry.candidate.report.budget.used,
            elapsedMs: timings.totalMs,
          });
        } else {
          store.setState({
            status: "failed",
            failureReport: result.report,
            error: `生成結果: ${result.status}。成功候補は保持しています。`,
            jobId: null,
          });
          history({
            jobId: operation.jobId,
            status: result.status,
            seed: input.seed,
            work: result.report.budget.used,
            elapsedMs: timings.totalMs,
          });
        }
      } catch (e) {
        if (disposed || id !== ticket) return;
        const cancelled =
          e instanceof GenerationWorkerError && e.code === "WORKER_CANCELLED";
        store.setState({
          status: cancelled ? "cancelled" : "failed",
          error: errorText(e),
          jobId: null,
        });
        history({
          jobId: operation.jobId,
          status: cancelled
            ? "cancelled"
            : e instanceof GenerationWorkerError
              ? e.code
              : "failed",
          seed: input.seed,
          work: store.getState().progress?.workUnits,
        });
      } finally {
        if (active === operation) active = null;
      }
    },
    async regenerate(newSeed = false) {
      const entry = selected();
      if (!entry || busy() || disposed) return;
      const recipe = newSeed
        ? await createGenerationRecipe(
            entry.candidate.recipe.inputSnapshot,
            generateRandomSeed(),
          )
        : entry.candidate.recipe;
      if (disposed || busy()) return;
      await actions.run(recipe);
    },
    cancel() {
      if (store.getState().status === "preparing") {
        ticket++;
        recipeLoad?.abort();
        recipeLoad = null;
        store.setState({
          status: "cancelled",
          error: "入力の確認を中断しました。",
        });
      } else if (active) {
        store.setState({ status: "cancelling" });
        active.cancel();
      }
    },
    async save() {
      if (busy() || disposed) return;
      const s = store.getState(),
        entry = selected();
      if (!entry) return;
      if (
        entry.save?.status === "saved" ||
        entry.save?.status === "already-applied"
      ) {
        actions.open();
        return;
      }
      try {
        const candidate = nameGeneratedDungeonCandidate(
            entry.candidate,
            s.name,
          ),
          pinned = { ...entry, candidate };
        store.setState((old) => ({
          entries: old.entries.map((e, i) => (i === s.selected ? pinned : e)),
          status: "applying",
          error: "",
        }));
        const save = await applyGeneratedDungeon(candidate, deps.repository);
        if (disposed) return;
        store.setState((old) => ({
          entries: old.entries.map((e) => (e === pinned ? { ...e, save } : e)),
          status:
            save.status === "saved" || save.status === "already-applied"
              ? "applied"
              : "succeeded",
          error: "message" in save ? save.message : "",
        }));
        // Opening stays a separate user gesture: browsers may block a popup after an async transaction.
      } catch (e) {
        if (!disposed)
          store.setState({ status: "succeeded", error: errorText(e) });
      }
    },
    open() {
      const entry = selected();
      if (
        !entry ||
        (entry.save?.status !== "saved" &&
          entry.save?.status !== "already-applied")
      )
        return;
      try {
        if (!deps.openDocument?.(entry.candidate.document.id))
          throw new Error(
            "保存済みです。別ウィンドウを開けませんでした。ポップアップを許可して「編集画面で開く」を押してください。",
          );
        store.setState({ navigationError: "" });
      } catch (e) {
        store.setState({ navigationError: errorText(e) });
      }
    },
    dispose() {
      disposed = true;
      ticket++;
      recipeLoad?.abort();
      recipeLoad = null;
      active?.cancel();
      active = null;
      store.setState({
        entries: [],
        recipe: null,
        progress: null,
        jobId: null,
        history: [],
        failureReport: null,
      });
    },
    busy,
  };
  return { store, actions };
}
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : "処理を完了できませんでした。";
export type GenerationWorkspaceController = ReturnType<
  typeof createGenerationWorkspace
>;
