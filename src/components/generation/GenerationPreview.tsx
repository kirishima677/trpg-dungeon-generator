import { useMemo, useRef, useState } from "react";
import type {
  GenerationProfile,
  GenerationProfileDraft,
} from "../../model/generation/profile";
import type {
  GenerationOverrides,
  GenerationInputReader,
} from "../../model/generation/request";
import type { GenerationRecipe } from "../../model/generation/recipe";
import {
  buildRecipeExport,
  parseRecipeJson,
} from "../../model/generation/recipe";
import { buildGenerationContext } from "../../model/generation/context";
import type { PrepareGenerationResult } from "../../model/generation/context";
import { generateRandomSeed } from "../../model/random";
import { prepareGeneration } from "../../application/generation/prepareGeneration";
import { createGenerationInputReader } from "../../repository/generationInputReader";
import { db } from "../../db";
import { snapshotByteSize } from "../../model/generation/snapshot";
import {
  GENERATION_LIMITS,
  normalizeProfile,
} from "../../model/generation/profile";
import { parseNumericText } from "../../generation/profileForm";
import type { GenerationMaterialList } from "./useGenerationMaterials";
import type { downloadJson } from "../../utils/exportImport";

export type PreviewReaderFactory = (
  profile: GenerationProfile,
) => GenerationInputReader;
export const previewReaderFactory: PreviewReaderFactory = (profile) =>
  createGenerationInputReader(db, profile);
export function GenerationPreview({
  draft,
  baseline,
  materials,
  download,
  readerFactory = previewReaderFactory,
}: {
  draft: GenerationProfileDraft | null;
  baseline: GenerationProfile | null;
  materials: GenerationMaterialList;
  download: typeof downloadJson;
  readerFactory?: PreviewReaderFactory;
}) {
  const [themeId, setThemeId] = useState(""),
    [seed, setSeed] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [result, setResult] = useState<PrepareGenerationResult | null>(null),
    [recipe, setRecipe] = useState<GenerationRecipe | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string | boolean>>(
      {},
    ),
    [checked, setChecked] = useState<string[]>([]),
    [signature, setSignature] = useState("");
  const input = useRef<HTMLInputElement>(null),
    lock = useRef(false);
  const timestamp = useMemo(() => new Date().toISOString(), [draft?.id]);
  const currentSignature = JSON.stringify([
    draft,
    themeId,
    seed,
    overrides,
    checked,
  ]);
  const execute = async (action: () => Promise<void> | void) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const prepare = () =>
    execute(async () => {
      if (!draft) throw new Error("編集欄の入力を修正してください。");
      const profile = normalizeProfile({
        ...draft,
        createdAt: baseline?.createdAt ?? timestamp,
        updatedAt: baseline?.updatedAt ?? timestamp,
      });
      const o: GenerationOverrides = {};
      for (const k of checked) {
        if (k === "roomCount")
          o.roomCount = {
            min: parseNumericText(overrides.roomMin ?? "")!,
            max: parseNumericText(overrides.roomMax ?? "")!,
          };
        else if (k === "maxMapWidthCells" || k === "maxMapHeightCells")
          o[k] = parseNumericText(overrides[k] ?? "")!;
        else if (
          k === "factionEnabled" ||
          k === "encounterEnabled" ||
          k === "optionalContentEnabled"
        )
          o[k] = overrides[k] === true;
      }
      const prepared = await prepareGeneration(
        {
          generationProfileId: profile.id,
          ...(themeId ? { dungeonThemeId: themeId } : {}),
          ...(seed === "" ? {} : { seed }),
          overrides: o,
        },
        readerFactory(profile),
      );
      const next =
        prepared.status === "ready"
          ? prepared.context.recipe
          : (prepared.recipe ?? null);
      setResult(prepared);
      setRecipe(next);
      setSignature(currentSignature);
    });
  return (
    <section aria-label="生成設定プレビュー">
      <h2>入力の確認・Recipe</h2>
      <p>
        現在の編集内容を固定して確認します。部屋の配置やダンジョン生成は実行しません。RecipeはGM専用データです。
      </p>
      <fieldset disabled={busy} className="generation-fields">
        <label>
          Dungeon Theme
          <select
            aria-label="プレビューのDungeon Theme"
            value={themeId}
            onChange={(e) => setThemeId(e.target.value)}
          >
            <option value="">指定なし（ライブラリ全体）</option>
            {themeId &&
              !materials.dungeonThemes.some((t) => t.id === themeId) && (
                <option value={themeId}>未解決: {themeId}</option>
              )}
            {materials.dungeonThemes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} / {t.id}
              </option>
            ))}
          </select>
        </label>
        <label>
          シード
          <input
            aria-label="生成シード"
            value={seed}
            maxLength={2048}
            placeholder="空欄なら自動生成"
            onChange={(e) => setSeed(e.target.value)}
          />
        </label>
        <button
          onClick={() => void execute(() => setSeed(generateRandomSeed()))}
        >
          シードを自動生成
        </button>
      </fieldset>
      <details>
        <summary>今回だけ上書き</summary>
        <p>
          チェックした項目だけを変更します。ライブラリの設定は変更しません。
        </p>
        <fieldset disabled={busy}>
          {(
            [
              ["roomCount", "部屋数"],
              ["maxMapWidthCells", "マップ幅"],
              ["maxMapHeightCells", "マップ高さ"],
              ["factionEnabled", "勢力生成"],
              ["encounterEnabled", "Encounter生成"],
              ["optionalContentEnabled", "任意コンテンツ"],
            ] as const
          ).map(([k, label]) => (
            <div key={k} className="generation-override">
              <label className="generation-check">
                <input
                  type="checkbox"
                  aria-label={`${label}を今回だけ上書き`}
                  checked={checked.includes(k)}
                  onChange={(e) =>
                    setChecked(
                      e.target.checked
                        ? [...checked, k]
                        : checked.filter((v) => v !== k),
                    )
                  }
                />
                {label}
              </label>
              <fieldset disabled={!checked.includes(k)}>
                {k === "roomCount" ? (
                  ["roomMin", "roomMax"].map((v, i) => (
                    <label key={v}>
                      上書き部屋数 {i ? "最大" : "最小"}
                      <input
                        aria-label={`上書き部屋数${i ? "最大" : "最小"}`}
                        inputMode="numeric"
                        value={String(overrides[v] ?? "")}
                        onChange={(e) =>
                          setOverrides({ ...overrides, [v]: e.target.value })
                        }
                      />
                    </label>
                  ))
                ) : k.endsWith("Enabled") ? (
                  <label className="generation-check">
                    <input
                      type="checkbox"
                      aria-label={`上書き${label}を有効`}
                      checked={overrides[k] === true}
                      onChange={(e) =>
                        setOverrides({ ...overrides, [k]: e.target.checked })
                      }
                    />
                    有効
                  </label>
                ) : (
                  <label>
                    上書き{label}
                    <input
                      aria-label={`上書き${label}`}
                      inputMode="numeric"
                      value={String(overrides[k] ?? "")}
                      onChange={(e) =>
                        setOverrides({ ...overrides, [k]: e.target.value })
                      }
                    />
                  </label>
                )}
              </fieldset>
            </div>
          ))}
        </fieldset>
      </details>
      <div className="generation-actions">
        <button disabled={busy || !draft} onClick={() => void prepare()}>
          事前検証・Recipe作成
        </button>
        <button disabled={busy} onClick={() => input.current?.click()}>
          Recipe JSONを読み込む
        </button>
        <button
          disabled={busy || !recipe}
          onClick={() =>
            void execute(async () => {
              if (recipe)
                download(
                  await buildRecipeExport(recipe),
                  "generation-recipe.gm.json",
                );
            })
          }
        >
          Recipe JSONを出力
        </button>
      </div>
      <input
        ref={input}
        hidden
        type="file"
        accept=".json,application/json"
        aria-label="Recipe JSONファイル"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file)
            void execute(async () => {
              if (file.size > GENERATION_LIMITS.recipeBytes)
                throw new Error("Recipeは32 MiBまでです。");
              const imported = await parseRecipeJson(await file.text()),
                restored = await buildGenerationContext(imported);
              setRecipe(imported);
              setResult(restored);
              setSignature("imported");
            });
        }}
      />
      {busy && <p role="status">入力を確認しています…</p>}
      {error && <p role="alert">{error}</p>}
      {result && (
        <section className="generation-result" aria-label="事前検証結果">
          <h3>
            {result.status === "ready"
              ? "探索の入力を準備できました"
              : "入力を準備できませんでした"}
          </h3>
          {signature === "imported" ? (
            <p>
              読み込んだRecipe内の素材だけで確認しています。現在のライブラリへの登録は行いません。
            </p>
          ) : signature !== currentSignature ? (
            <p role="status">
              表示中の結果は前回確認時の入力です。編集内容を反映するには再度確認してください。
            </p>
          ) : (
            <p>この結果とRecipeは確認時点の素材を維持します。</p>
          )}
          {recipe && (
            <>
              <p>
                確定シード: <code>{recipe.seed}</code>
              </p>
              <p>
                Fingerprint: <code>{recipe.inputFingerprint.value}</code>
              </p>
              <p>
                入力データ:{" "}
                {snapshotByteSize(recipe.inputSnapshot).toLocaleString()} bytes
                / 基盤: {recipe.generatorVersion}
              </p>
            </>
          )}
          {result.status === "ready" && (
            <dl className="generation-statistics">
              {[
                [
                  "部屋数",
                  `${result.context.preflight.effectiveRoomCount.min}〜${result.context.preflight.effectiveRoomCount.max}`,
                ],
                [
                  "Room Theme候補",
                  result.context.preflight.candidates.rooms.filter(
                    (r) => r.kind === "themed",
                  ).length,
                ],
                ["必須部屋数", result.context.preflight.requiredRoomCount],
                [
                  "Piece候補",
                  new Set(
                    result.context.preflight.candidates.rooms.flatMap((r) =>
                      r.pieces.map((p) => p.definition.id),
                    ),
                  ).size,
                ],
                [
                  "Faction候補",
                  result.context.preflight.candidates.factions.length,
                ],
                [
                  "Encounter候補",
                  result.context.preflight.candidates.encounters.length,
                ],
              ].map(([label, v]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <ul>
            {result.diagnostics.map((d, i) => (
              <li key={i} data-severity={d.severity}>
                <strong>
                  {d.state === "NOT_EVALUATED"
                    ? "未評価"
                    : d.severity === "error"
                      ? "エラー"
                      : d.severity === "warning"
                        ? "警告"
                        : "確認"}
                </strong>{" "}
                {d.message}
                <small>{d.code}</small>
              </li>
            ))}
          </ul>
          {recipe && (
            <details>
              <summary>固定した実効設定</summary>
              <pre>
                {JSON.stringify(
                  recipe.inputSnapshot.effectiveSettings,
                  null,
                  2,
                )}
              </pre>
            </details>
          )}
        </section>
      )}
    </section>
  );
}
