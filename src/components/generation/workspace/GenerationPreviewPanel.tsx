import { useMemo, useState } from "react";
import type { GeneratedDungeonCandidate } from "../../../application/generation/generationService";
import {
  buildGenerationPreview,
  defaultPreviewLayers,
  LAYER_LABELS,
} from "../../../generation/workspace/preview";
import { GenerationMap } from "./GenerationMap";
import { GenerationInspector, ScenarioMarkdown } from "./GenerationDetails";
export function downloadText(text: string, name: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
export function GenerationPreviewPanel({
  candidate,
  audience,
}: {
  candidate: GeneratedDungeonCandidate;
  audience: "gm" | "player";
}) {
  const [layers, setLayers] = useState(defaultPreviewLayers),
    [selected, setSelected] = useState(""),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState(""),
    [page, setPage] = useState(0),
    [tab, setTab] = useState("map"),
    [error, setError] = useState("");
  const model = useMemo(
    () => buildGenerationPreview(candidate, audience, layers),
    [candidate, audience, layers],
  );
  const rooms = model.rooms.filter(
    (r) =>
      r.search.toLowerCase().includes(query.toLowerCase()) &&
      (!filter || r.filterTags.includes(filter)),
  );
  const gm = model.audience === "gm";
  return (
    <section
      aria-label={gm ? "GMプレビュー" : "Playerプレビュー"}
      className="generation-preview"
    >
      <div
        className="generation-actions"
        role="tablist"
        aria-label="プレビュー内容"
      >
        <button
          role="tab"
          aria-selected={tab === "map"}
          onClick={() => setTab("map")}
        >
          マップ
        </button>
        <button
          role="tab"
          aria-selected={tab === "scenario"}
          onClick={() => setTab("scenario")}
        >
          {gm ? "GMシナリオ" : "Player Briefing"}
        </button>
      </div>
      <div className="generation-actions">
        <button
          onClick={() => {
            try {
              downloadText(
                model.svg,
                `generated-map.${audience}.svg`,
                "image/svg+xml",
              );
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          {gm ? "GM専用" : "Player用"} SVGを出力
        </button>
        <button
          onClick={() => {
            try {
              downloadText(
                model.markdown,
                gm ? "scenario.gm.md" : "briefing.player.md",
                "text/markdown",
              );
            } catch (e) {
              setError((e as Error).message);
            }
          }}
        >
          {gm ? "GM専用シナリオ" : "Player Briefing"}を出力
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <fieldset className="generation-layers">
        <legend>表示レイヤー</legend>
        {Object.entries(LAYER_LABELS)
          .filter(([key]) => gm || ["grid", "rooms"].includes(key))
          .map(([key, label]) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={layers[key as keyof typeof layers]}
                onChange={(e) =>
                  setLayers((v) => ({ ...v, [key]: e.target.checked }))
                }
              />
              {label}
            </label>
          ))}
      </fieldset>
      {tab === "map" ? (
        <div className="generation-map-layout">
          <div>
            <GenerationMap
              model={model}
              selected={selected}
              onSelect={setSelected}
            />
            <section aria-label="部屋一覧" className="generation-room-list">
              <label>
                部屋検索
                <input
                  aria-label="部屋検索"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setPage(0);
                  }}
                />
              </label>
              {gm && (
                <label>
                  部屋フィルター
                  <select
                    aria-label="部屋フィルター"
                    value={filter}
                    onChange={(e) => {
                      setFilter(e.target.value);
                      setPage(0);
                    }}
                  >
                    {[
                      ["", "全部屋"],
                      ["headquarters", "本拠地"],
                      ["encounter", "遭遇あり"],
                      ["entity", "Entityあり"],
                      ["objective", "目的あり"],
                      ["key", "重要地点"],
                      ["clue", "手掛かりあり"],
                      ["secret", "秘密接続あり"],
                    ].map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p>{rooms.length}部屋</p>
              <div className="generation-room-buttons">
                {rooms.slice(page * 50, (page + 1) * 50).map((r) => (
                  <button
                    key={r.id}
                    aria-pressed={selected === r.id}
                    onClick={() => setSelected(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              <button
                disabled={page === 0}
                onClick={() => setPage((v) => v - 1)}
              >
                前の50部屋
              </button>
              <button
                disabled={(page + 1) * 50 >= rooms.length}
                onClick={() => setPage((v) => v + 1)}
              >
                次の50部屋
              </button>
            </section>
          </div>
          {gm ? (
            <GenerationInspector
              candidate={candidate}
              selected={selected}
              onSelect={setSelected}
            />
          ) : (
            <aside aria-label="Player部屋情報">
              <h2>
                {model.rooms.find((r) => r.id === selected)?.label ??
                  "部屋を選択してください"}
              </h2>
              <p>Player用のマップと公開された導入文を表示しています。</p>
            </aside>
          )}
        </div>
      ) : (
        <div role="tabpanel" aria-label={gm ? "GMシナリオ" : "Player Briefing"}>
          <ScenarioMarkdown markdown={model.markdown} />
          {gm && (
            <GenerationInspector
              candidate={candidate}
              selected={selected}
              onSelect={(id) => {
                setSelected(id);
                setTab("map");
              }}
            />
          )}
        </div>
      )}
    </section>
  );
}
