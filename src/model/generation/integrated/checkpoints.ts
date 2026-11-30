import { deepFreeze } from "../canonical";
import { GENERATION_STAGES, INTEGRATED_GENERATION_VERSION } from "./types";
import type { GeneratorStage, GenerationPlans, StagePlan } from "./types";
import { IntegratedStop, generationIdentity } from "./runtime";
export interface GenerationCheckpoint {
  stage: GeneratorStage;
  recipeIdentity: string;
  version: string;
  inputIdentity: string;
  outputIdentity: string;
  plan: StagePlan;
  validated: true;
}
/** Only the current successful prefix is retained; failed drafts and previous branches are never stored. */
export class GenerationCheckpoints {
  private readonly values = new Map<GeneratorStage, GenerationCheckpoint>();
  readonly recipeIdentity: string;
  constructor(recipeIdentity: string) {
    this.recipeIdentity = recipeIdentity;
  }
  inputIdentity(
    stage: GeneratorStage,
    tick: (units?: number) => void = () => {},
  ) {
    const prefix = GENERATION_STAGES.slice(
      0,
      GENERATION_STAGES.indexOf(stage),
    ).map((s) => {
      const c = this.values.get(s);
      if (!c)
        throw new IntegratedStop(
          "validation-failed",
          "GENERATION_CHECKPOINT_INVALID",
          "必要な上流Checkpointがありません。",
        );
      this.assert(c);
      return [s, c.outputIdentity];
    });
    return generationIdentity(
      [this.recipeIdentity, INTEGRATED_GENERATION_VERSION, stage, prefix],
      tick,
    );
  }
  assert(c: GenerationCheckpoint, inputIdentity = c.inputIdentity) {
    if (
      this.values.get(c.stage) !== c ||
      c.recipeIdentity !== this.recipeIdentity ||
      c.version !== INTEGRATED_GENERATION_VERSION ||
      !c.validated ||
      c.inputIdentity !== inputIdentity ||
      !Object.isFrozen(c.plan)
    )
      throw new IntegratedStop(
        "validation-failed",
        "GENERATION_CHECKPOINT_INVALID",
        "CheckpointのRecipe・版・入力・検証状態が一致しません。",
      );
  }
  async put(
    stage: GeneratorStage,
    inputIdentity: string,
    plan: StagePlan,
    tick: (units?: number) => void = () => {},
  ) {
    const outputIdentity = await generationIdentity(plan, tick);
    this.values.set(
      stage,
      deepFreeze({
        stage,
        recipeIdentity: this.recipeIdentity,
        version: INTEGRATED_GENERATION_VERSION,
        inputIdentity,
        outputIdentity,
        plan,
        validated: true,
      }),
    );
    return outputIdentity;
  }
  get(stage: GeneratorStage, inputIdentity: string) {
    const c = this.values.get(stage);
    if (!c)
      throw new IntegratedStop(
        "validation-failed",
        "GENERATION_CHECKPOINT_INVALID",
        "Checkpointがありません。",
      );
    this.assert(c, inputIdentity);
    return c;
  }
  invalidate(stage: GeneratorStage) {
    const invalidated = GENERATION_STAGES.slice(
      GENERATION_STAGES.indexOf(stage),
    );
    for (const s of invalidated) this.values.delete(s);
    return [...invalidated];
  }
  plans(): Partial<GenerationPlans> {
    return Object.fromEntries(
      [...this.values].map(([s, c]) => {
        this.assert(c);
        return [s, c.plan];
      }),
    ) as Partial<GenerationPlans>;
  }
  get size() {
    return this.values.size;
  }
}
