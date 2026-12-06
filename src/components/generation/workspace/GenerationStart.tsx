import type { WorkspaceStatus } from "../../../generation/workspace/store";
import { GenerationInputError } from "../../../model/generation/errors";
import { GENERATION_LIMITS } from "../../../model/generation/profile";

const samplesRoot = `${import.meta.env?.BASE_URL ?? "/"}samples/`;
const sampleRoot = `${samplesRoot}generation/`;
const samples = [
  {
    id: "basic",
    name: "Basic Dungeon",
    rooms: 7,
    purpose: "初めての生成に。標準ピースで部屋と通路を作ります。",
    materials: "標準Pieceのみ（追加素材なし）",
  },
  {
    id: "branching",
    name: "Branching Dungeon",
    rooms: 7,
    purpose: "3か所の分岐と1つのループで追加接続を確認できます。",
    materials: "標準Pieceのみ（追加素材なし）",
  },
  {
    id: "ruined-temple",
    name: "Ruined Temple",
    rooms: 5,
    purpose: "遺跡のDungeon ThemeとRoom Themeを使い、目的と手掛かりを生成します。",
    materials: "遺跡のPiece・Dungeon Theme、Room Theme 3件、Encounter 1件、Content 7件",
  },
  {
    id: "faction-fortress",
    name: "Faction Fortress",
    rooms: 8,
    purpose: "3勢力の支配領域、遭遇、Entity、GMとPlayerの地図の違いを確認できます。",
    materials: "城のPiece・Dungeon Theme、Room Theme 8件、Faction 3件、Encounter 1件、Content 7件",
  },
] as const;

type SampleId = (typeof samples)[number]["id"];

export async function readSampleRecipe(id: SampleId, signal: AbortSignal) {
  const request = new AbortController();
  const abort = () => request.abort();
  if (signal.aborted) abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = window.setTimeout(abort, 15_000);
  try {
    const response = await fetch(`${sampleRoot}${id}/recipe.json`, {
      signal: request.signal,
    });
    if (!response.ok) throw new Error();
    if (Number(response.headers.get("content-length")) > GENERATION_LIMITS.recipeBytes)
      throw new GenerationInputError("RECIPE_SIZE_LIMIT_EXCEEDED", "Recipeは32 MiBまでです。");
    const file = await response.blob();
    if (file.size > GENERATION_LIMITS.recipeBytes)
      throw new GenerationInputError("RECIPE_SIZE_LIMIT_EXCEEDED", "Recipeは32 MiBまでです。");
    return await file.text();
  } catch (e) {
    if (e instanceof GenerationInputError) throw e;
    throw new GenerationInputError(
      "SAMPLE_RECIPE_UNAVAILABLE",
      "サンプルを取得できませんでした。接続状況を確認して再試行してください。",
    );
  } finally {
    signal.removeEventListener("abort", abort);
    window.clearTimeout(timeout);
  }
}

const steps = [
  { id: "generation-settings", label: "設定" },
  { id: "generation-check", label: "事前検証" },
  { id: "generation-run", label: "生成" },
  { id: "generation-review", label: "結果を確認" },
  { id: "generation-save", label: "保存・編集" },
];
const stepByStatus: Record<WorkspaceStatus, number> = {
  idle: 0,
  preparing: 1,
  ready: 2,
  starting: 2,
  running: 2,
  cancelling: 2,
  cancelled: 2,
  succeeded: 3,
  failed: 2,
  applying: 4,
  applied: 4,
};

export function GenerationStart({
  busy,
  loadSample,
  chooseFile,
}: {
  busy: boolean;
  loadSample: (id: SampleId) => void;
  chooseFile: () => void;
}) {
  return (
    <section className="generation-start" aria-labelledby="generation-start-title">
      <h2 id="generation-start-title">生成を始める</h2>
      <div className="generation-start-options">
        <div>
          <h3>まずはサンプル</h3>
          <p>追加素材なしで、検証済みの7部屋を再現できます。</p>
          <button
            className="generation-primary"
            disabled={busy}
            onClick={() => loadSample("basic")}
          >
            Basic Dungeonを試す
          </button>
        </div>
        <div>
          <h3>Profileを選ぶ</h3>
          <p>規模や構成のひな形から始めます。</p>
          <a href="#generation-profile">生成Profileを選ぶ</a>
        </div>
        <div>
          <h3>自分で設定する</h3>
          <p>部屋数や構造を設定します。詳しい制約は詳細設定で調整できます。</p>
          <a href="#generation-settings">生成設定を開く</a>
        </div>
        <div>
          <h3>Recipeを再現する</h3>
          <p>保存済みのJSONから、当時の素材・設定・シードを使います。</p>
          <button disabled={busy} onClick={chooseFile}>手元のRecipeを選ぶ</button>
        </div>
      </div>
      <details id="generation-templates">
        <summary>サンプル・ダウンロード（4種類）</summary>
        <p>
          Recipeは今すぐ生成できる固定入力です。Profileは設定のひな形です。
          Profileをダウンロードしたら「<a href="#generation-profile-manager">Profileを管理</a>」から
          Import JSONを選び、読み込んだ設定を編集・保存できます。
        </p>
        <p>
          対応版はRecipe・Snapshot・Profile JSON 1.0.0、生成入力 generation-input-v1-dev です。
          <a href="#generation-settings-reference">設定項目リファレンス</a>も参照できます。
        </p>
        <div className="generation-sample-list">
          {samples.map((sample) => {
            const base = `${sampleRoot}${sample.id}/`;
            return (
              <article key={sample.id}>
                <h3>{sample.name} · {sample.rooms}部屋</h3>
                <p>{sample.purpose}</p>
                <p>素材の構成は {sample.materials} です。Recipeにはすべて同梱しています。</p>
                <div className="generation-actions">
                  <button disabled={busy} onClick={() => loadSample(sample.id)}>
                    {sample.name}のRecipeを読み込む
                  </button>
                  <a href={`${base}recipe.json`} download={`${sample.id}.recipe.gm.json`}>
                    Recipe JSONをダウンロード
                  </a>
                  <a href={`${base}profile.json`} download={`${sample.id}.generation-profile.json`}>
                    Profile JSONをダウンロード
                  </a>
                  <a href={`${base}map.svg`} target="_blank" rel="noreferrer">
                    生成された地図（Player用）
                  </a>
                </div>
              </article>
            );
          })}
        </div>
        <p>
          Ruined TempleとFaction FortressのProfileで同じ構成を狙う場合は、
          対応する素材をLibraryで用意し、生成設定でDungeon Themeを選んでください。
        </p>
      </details>
      <p>
        <a href={`${samplesRoot}content-packs/index.html`} target="_blank" rel="noreferrer">
          標準Library・Content Packをダウンロード
        </a>
      </p>
    </section>
  );
}

export function GenerationSteps({
  status,
  hasCandidate,
  hasInputError,
  hasRun,
  saved,
}: {
  status: WorkspaceStatus;
  hasCandidate: boolean;
  hasInputError: boolean;
  hasRun: boolean;
  saved: boolean;
}) {
  const current = (status === "failed" && hasInputError) || (status === "cancelled" && !hasRun)
    ? 1
    : stepByStatus[status];
  return (
    <nav className="generation-steps" aria-label="生成の手順">
      <ol>
        {steps.map(({ id, label }, index) => {
          const complete = (index < current && index < 3) ||
            (index === 3 && current === 4) || (index === 4 && saved);
          const state = complete ? "完了" : index === current ? "現在" : index === current + 1 ? "次へ" : "未実施";
          const available = index < 3 || hasCandidate;
          return (
            <li key={id} aria-current={index === current ? "step" : undefined}>
              {available ? <a href={`#${id}`}>{label}</a> : <span>{label}</span>}
              <small>{state}</small>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
