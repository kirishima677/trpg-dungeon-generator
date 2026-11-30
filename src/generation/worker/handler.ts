import { generateDungeonCandidate } from "../../application/generation/generationService";
import {
  validateGenerationRecipe,
  recipeCompatibility,
} from "../../model/generation/recipe";
import { deepFreeze } from "../../model/generation/canonical";
import { WORKER_PROTOCOL } from "./protocol";
import {
  object,
  assertJobId,
} from "../../application/generation/transferValidation";
import type { WorkerMessage } from "./protocol";
/** Shared by the browser Worker and the real worker_threads integration harness. No browser or repository dependencies. */
export function createGenerationWorkerHandler(
  post: (message: WorkerMessage) => void,
) {
  let started = false;
  return async (value: unknown) => {
    let jobId = "invalid";
    try {
      const r = object(value);
      assertJobId(r.jobId);
      jobId = r.jobId;
      if (
        started ||
        r.version !== WORKER_PROTOCOL ||
        r.type !== "start" ||
        Object.keys(r).sort().join() !== "jobId,recipe,type,version"
      )
        throw new Error("Worker開始要求が不正です。");
      started = true;
      const begin = performance.now(),
        recipe = await validateGenerationRecipe(r.recipe);
      if (recipeCompatibility(recipe).length)
        throw new Error("このRecipeの版は実行できません。");
      const phases = {
        recipeMs: performance.now() - begin,
        contextMs: 0,
        generationMs: 0,
        assemblyMs: 0,
      };
      const result = await generateDungeonCandidate(deepFreeze(recipe), {
        onTiming: (phase, ms) => {
          phases[`${phase}Ms`] = ms;
        },
        onProgress: (progress) =>
          post({ version: WORKER_PROTOCOL, type: "progress", jobId, progress }),
      });
      post({
        version: WORKER_PROTOCOL,
        type: "result",
        jobId,
        result,
        elapsedMs: performance.now() - begin,
        phases,
      });
    } catch (e) {
      post({
        version: WORKER_PROTOCOL,
        type: "error",
        jobId,
        code: "WORKER_EXECUTION_FAILED",
        message: e instanceof Error ? e.message : "Worker実行に失敗しました。",
      });
    }
  };
}
