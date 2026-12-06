import { useMemo, useState } from "react";
import type { GeneratedDungeonCandidate } from "../../../application/generation/generationService";
import type { GenerationReport } from "../../../model/generation/integrated";
import {
  factionDisplayName,
  RELATION_LABELS,
} from "../../../model/factionState";
import { encounterDisplayName } from "../../../model/encounter/state";
import { renderMarkdownToHtml } from "../../../editor/markdown/markdownRender";
import { STAGE_LABELS } from "../../../generation/workspace/labels";
import type { ScenarioReference } from "../../../model/generation/scenario";
import type { GenerationStatus } from "../../../model/generation/integrated";
const REPORT_OUTCOMES = {
  "invalid-input": ["入力の検証に失敗", "Recipeの内容やバージョンを確認し、もう一度読み込んでください。"],
  "proven-impossible": ["制約を同時に満たせません", "必須数、適格な素材、接続口の制約を確認してください。"],
  "search-exhausted": ["試行した範囲で候補が見つかりませんでした", "再試行の上限や部屋数、追加接続数を確認してください。別のシードを試すこともできます。"],
  "budget-exceeded": ["Work予算を使い切りました", "詳細設定のWork予算や部屋数、追加接続数を確認してください。"],
  cancelled: ["利用者が中断", "設定を確認するか、Recipeを読み込み直すと再試行できます。"],
  "validation-failed": ["生成結果の検証に失敗", "最終診断を確認してください。再現する場合はRecipeと生成レポートを控えてください。"],
} satisfies Record<Exclude<GenerationStatus, "success">, readonly [string, string]>;

export function ScenarioMarkdown({ markdown }: { markdown: string }) {
  const html = useMemo(() => renderMarkdownToHtml(markdown, true), [markdown]);
  return (
    <article
      className="generation-markdown"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
export function GenerationReportPanel({
  report,
  onSettings,
}: {
  report: GenerationReport;
  onSettings?: () => void;
}) {
  const outcome = report.status === "success" ? null : REPORT_OUTCOMES[report.status];
  return (
    <section aria-label="生成レポート" id={outcome ? "generation-failure" : undefined} tabIndex={outcome ? -1 : undefined}>
      <h2>生成レポート（GM専用）</h2>
      <p>
        {outcome ? <><strong>{outcome[0]}</strong> <code>{report.status}</code></> : "成功：Documentまで検証済み"}
      </p>
      <p>
        処理量 {report.budget.used.toLocaleString()} /{" "}
        {report.budget.limit.toLocaleString()} Work · 再試行{" "}
        {report.retries.length}回 · 再利用 {report.checkpointReuseCount}回
      </p>
      <p>過去の失敗試行は履歴です。予算消費率は完成率ではありません。</p>
      {outcome && (
        <p>
          {outcome[1]}{" "}
          <button onClick={onSettings}>設定を確認</button>
        </p>
      )}
      {outcome && (
        <p>
          最終診断:{" "}
          {report.diagnostics.filter((d) => d.severity === "error").at(-1)
            ?.message ?? "工程別の履歴を確認してください。"}
        </p>
      )}
      <details>
        <summary>
          診断の詳細（{report.diagnostics.length}件・探索履歴を含む）
        </summary>
        {report.status === "success" && (
          <p>
            探索中に退けた配置や試行の診断を含みます。最終候補は検証に成功しています。
          </p>
        )}
        <ul>
          {report.diagnostics.map((d, i) => (
            <li key={i}>
              <strong>
                {d.severity === "error"
                  ? "エラー"
                  : d.severity === "warning"
                    ? "警告"
                    : "情報"}
              </strong>{" "}
              {d.message} <code>{d.code}</code>
              {d.context && <small>{JSON.stringify(d.context)}</small>}
            </li>
          ))}
        </ul>
      </details>
      <details>
        <summary>工程・試行履歴・版の詳細</summary>
        <table>
          <thead>
            <tr>
              <th>工程</th>
              <th>状態</th>
              <th>消費Work</th>
              <th>試行番号</th>
            </tr>
          </thead>
          <tbody>
            {report.stages.map((s, i) => (
              <tr key={i}>
                <td>{STAGE_LABELS[s.stage]}</td>
                <td>{s.status}</td>
                <td>{s.consumedWorkUnits}</td>
                <td>{Object.values(s.attemptPath).join(" / ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <pre>{JSON.stringify(report, null, 2)}</pre>
      </details>
    </section>
  );
}
export function GenerationInspector({
  candidate,
  selected,
  onSelect,
}: {
  candidate: GeneratedDungeonCandidate;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const [tab, setTab] = useState("room"),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(0);
  const d = candidate.document,
    p = candidate.plan.plans,
    index = /^room-[0-9]+$/.test(selected) ? Number(selected.slice(5)) : -1,
    room = d.rooms[index],
    roomKey = room
      ? Object.keys(candidate.idMapping.rooms).find(
          (k) => candidate.idMapping.rooms[k] === room.id,
        )
      : undefined;
  const selectRoom = (id: string) => {
    const i = d.rooms.findIndex((r) => r.id === id);
    if (i >= 0) onSelect(`room-${i}`);
  };
  const refRoom = (ref: ScenarioReference): string | undefined => {
    if (ref.kind === "room") return candidate.idMapping.rooms[ref.roomKey];
    if (ref.kind === "entity")
      return d.entities.find(
        (e) => e.id === candidate.idMapping.entities[ref.entityKey],
      )?.roomId;
    if (ref.kind === "encounter")
      return d.encounters.find(
        (e) => e.id === candidate.idMapping.encounters[ref.encounterKey],
      )?.roomId;
    if (ref.kind === "faction") {
      const key = p.faction.factions.find(
        (f) => f.key === ref.factionKey,
      )?.headquartersRoomKey;
      return key ? candidate.idMapping.rooms[key] : undefined;
    }
    if (ref.kind === "connection")
      return d.connections.find(
        (c) => c.id === candidate.idMapping.connections[ref.edgeKey],
      )?.fromRoomId;
  };
  const reference = (ref: ScenarioReference, i: number) => {
    const id = refRoom(ref);
    return id ? (
      <button key={i} onClick={() => selectRoom(id)}>
        関連部屋へ（{ref.kind}）
      </button>
    ) : (
      <span key={i}>関連参照: {ref.kind}（配置なし）</span>
    );
  };
  const factionName = (id: string) => {
    const f = d.factions.find((f) => f.id === id);
    return f ? factionDisplayName(f) : "なし";
  };
  const entities = d.entities.filter(
    (e) =>
      (!room || e.roomId === room.id) &&
      `${e.customName} ${e.contentSnapshot.name} ${e.contentSnapshot.kind}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const encounters = d.encounters.filter(
    (e) =>
      (!room || e.roomId === room.id) &&
      encounterDisplayName(e).toLowerCase().includes(query.toLowerCase()),
  );
  const guide = p.scenario.roomGuides.find((r) => r.roomKey === roomKey),
    control = d.roomFactionAssignments.find((a) => a.roomId === room?.id);
  return (
    <section aria-label="生成候補の詳細" className="generation-inspector">
      <div className="generation-actions" role="tablist" aria-label="詳細表示">
        {[
          ["room", "部屋"],
          ["factions", "勢力"],
          ["encounters", "遭遇"],
          ["entities", "Entity"],
          ["scenario", "シナリオ参照"],
        ].map(([id, label]) => (
          <button
            role="tab"
            aria-selected={tab === id}
            key={id}
            onClick={() => {
              setTab(id);
              setPage(0);
              setQuery("");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-label="詳細内容">
        {tab === "room" &&
          (!room ? (
            <p>マップまたは部屋一覧から部屋を選択してください。</p>
          ) : (
            <>
              <h2>
                {room.information.number} {room.information.name}
              </h2>
              <p>
                Room Theme: {room.roomTheme?.themeSnapshot.name ?? "未設定"} ·
                Piece: {room.piece.name} · {room.rotation}度 · 床
                {room.piece.cells.length}マス
              </p>
              <p>
                支配:{" "}
                {control?.status === "controlled"
                  ? factionName(control.controllingFactionId!)
                  : control?.status === "contested"
                    ? `係争（${control.contestingFactionIds.map(factionName).join("、")}）`
                    : "無所属"}
              </p>
              <p>
                通常接続 {guide?.normalConnectionKeys.length ?? 0} / 秘密接続{" "}
                {guide?.secretConnectionKeys.length ?? 0}
              </p>
              <ScenarioMarkdown markdown={room.information.gmNotes} />
              <p>
                Entityの表示は部屋への関連付けです。セル内の座標は割り当てていません。
              </p>
            </>
          ))}
        {tab === "factions" && (
          <>
            <h2>勢力・支配領域</h2>
            <p>
              所属Entityと部屋の支配は独立しています。関係不明は中立を意味しません。未支配は通常色、係争は複数色で表示します。
            </p>
            {d.factions.length === 0 && <p>勢力なし</p>}
            {d.factions.map((f) => {
              const key = Object.keys(candidate.idMapping.factions).find(
                  (k) => candidate.idMapping.factions[k] === f.id,
                ),
                planned = p.faction.factions.find((f) => f.key === key);
              return (
                <article key={f.id}>
                  <h3>{factionDisplayName(f)}</h3>
                  <p>
                    支配{" "}
                    {
                      d.roomFactionAssignments.filter(
                        (a) => a.controllingFactionId === f.id,
                      ).length
                    }
                    部屋 / 係争{" "}
                    {
                      d.roomFactionAssignments.filter((a) =>
                        a.contestingFactionIds.includes(f.id),
                      ).length
                    }
                    部屋 / 所属{" "}
                    {d.entities.filter((e) => e.factionId === f.id).length}群
                  </p>
                  {planned?.headquartersRoomKey && (
                    <button
                      onClick={() =>
                        selectRoom(
                          candidate.idMapping.rooms[
                            planned.headquartersRoomKey!
                          ],
                        )
                      }
                    >
                      本拠地へ
                    </button>
                  )}
                  <ul>
                    {d.factions
                      .filter((o) => o.id !== f.id)
                      .map((o) => {
                        const rel = d.factionRelations.find(
                          (r) =>
                            [r.factionAId, r.factionBId].includes(f.id) &&
                            [r.factionAId, r.factionBId].includes(o.id),
                        );
                        return (
                          <li key={o.id}>
                            {factionDisplayName(o)}:{" "}
                            {RELATION_LABELS[rel?.kind ?? "unknown"]}
                          </li>
                        );
                      })}
                  </ul>
                </article>
              );
            })}
          </>
        )}
        {(tab === "encounters" || tab === "entities") && (
          <>
            <label>
              詳細検索
              <input
                aria-label="詳細検索"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <p>
              {room ? `選択部屋 ${room.information.number}` : "全部屋"} ·{" "}
              {tab === "entities"
                ? `${entities.length}群 / 数量 ${entities.reduce((n, e) => n + e.quantity, 0)}`
                : `${encounters.length}件`}
            </p>
            <button onClick={() => onSelect("")}>全部屋に戻す</button>
            <button disabled={page === 0} onClick={() => setPage((v) => v - 1)}>
              前の50件
            </button>
            <button
              disabled={
                (page + 1) * 50 >=
                (tab === "entities" ? entities : encounters).length
              }
              onClick={() => setPage((v) => v + 1)}
            >
              次の50件
            </button>
          </>
        )}
        {tab === "encounters" &&
          encounters.slice(page * 50, (page + 1) * 50).map((e) => (
            <article key={e.id}>
              <h3>{encounterDisplayName(e)}</h3>
              <button onClick={() => selectRoom(e.roomId)}>配置部屋へ</button>
              <p>{e.situation}</p>
              <p>目的: {e.objectives}</p>
              <p>
                役割の割当:{" "}
                {e.factionBindings
                  .map(
                    (b) =>
                      `${b.roleId}: ${b.factionId ? factionName(b.factionId) : "未割当"}`,
                  )
                  .join(" / ") || "なし"}
              </p>
              <ScenarioMarkdown markdown={e.gmNotes} />
            </article>
          ))}
        {tab === "entities" &&
          entities.slice(page * 50, (page + 1) * 50).map((e) => (
            <article key={e.id}>
              <h3>{e.customName || e.contentSnapshot.name}</h3>
              <button onClick={() => selectRoom(e.roomId)}>配置部屋へ</button>
              <p>
                {e.contentSnapshot.kind} / 数量 {e.quantity} / 所属{" "}
                {e.factionId ? factionName(e.factionId) : "なし"} / 公開範囲{" "}
                {e.visibility}
              </p>
              <p>由来: {e.origin?.type ?? "手動"}</p>
              <details>
                <summary>由来・Snapshot</summary>
                <pre>
                  {JSON.stringify(
                    { origin: e.origin, content: e.contentSnapshot },
                    null,
                    2,
                  )}
                </pre>
              </details>
              <ScenarioMarkdown markdown={e.gmNotes} />
            </article>
          ))}
        {tab === "scenario" && (
          <>
            <h2>構造化されたシナリオ参照</h2>
            {p.scenario.objectives.map((o) => (
              <article key={o.key}>
                <h3>
                  {o.priority === "primary" ? "主目的" : "副目的"}:{" "}
                  {o.title.text}
                </h3>
                <p>{o.description.text}</p>
                {o.targets.map(reference)}
              </article>
            ))}
            {p.scenario.clues.map((c) => (
              <article key={c.key}>
                <h3>手掛かり: {c.title.text}</h3>
                {c.source.kind !== "gm-briefing" && reference(c.source, 0)}
                {c.reveals.map((r, i) => reference(r, i + 1))}
              </article>
            ))}
          </>
        )}
      </div>
    </section>
  );
}
