import { CONTENT_KINDS, CONTENT_LABELS } from "../../model/content";
import { SEARCH_LIMITS } from "../../model/generation/profile";
import type { ProfileForm } from "../../generation/profileForm";
import { formValue } from "../../generation/profileForm";
import { useState } from "react";

export interface GenerationMaterials {
  pieces: { id: string; name: string; kind?: string }[];
  contents: { id: string; name: string; kind?: string }[];
  roomThemes: { id: string; name: string }[];
  factions: { id: string; name: string }[];
  encounters: { id: string; name: string }[];
}
type FieldSpec = {
  path: string;
  label: string;
  type?: "boolean" | "number";
  options?: readonly string[];
  optional?: boolean;
  help?: string;
};
const spec = (
  path: string,
  label: string,
  type: FieldSpec["type"] = "number",
  help?: string,
): FieldSpec => ({ path, label, type, help });
const OPTION_LABELS: Record<string, string> = {
  linear: "一本道",
  branching: "分岐を中心に",
  "loop-rich": "ループを多めに",
  "hub-and-spoke": "中心から放射状に",
  mixed: "組み合わせ",
  compact: "まとまりを優先",
  balanced: "バランスを優先",
  "spread-out": "間隔を広めに",
  distributed: "分散させる",
  required: "隣接必須",
  forbidden: "隣接禁止",
  preferred: "隣接を優先",
  discouraged: "隣接を避ける",
};
export const BASIC_FIELDS: FieldSpec[] = [
  spec("scale.roomCount.min", "最小部屋数", "number", "1〜200部屋。固定したい場合は最小と最大を同じ値にします。"),
  spec("scale.roomCount.max", "最大部屋数"),
  {
    path: "topology.style",
    label: "ダンジョン構造",
    options: ["linear", "branching", "loop-rich", "hub-and-spoke", "mixed"],
    help: "接続の好みです。ループには詳細設定で追加接続が必要です。",
  },
  spec("factions.enabled", "勢力を生成", "boolean"),
  spec("encounters.enabled", "Encounterを生成", "boolean"),
  spec("encounters.roomEncounterChance", "部屋ごとのEncounter確率", "number", "0〜1。素材と条件が揃った部屋で候補を選ぶ確率です。"),
  spec("contents.generateOptionalContents", "任意コンテンツを追加", "boolean"),
];
export const ADVANCED_FIELDS: Record<string, FieldSpec[]> = {
  scale: [
    spec("scale.maxMapWidthCells", "マップ幅（セル）"),
    spec("scale.maxMapHeightCells", "マップ高さ（セル）"),
    {
      ...spec("scale.maxTotalOccupiedRoomCells", "部屋の床セル総数上限"),
      optional: true,
      help: "空欄は追加制限なし。通路や部屋の外接矩形を含めません。",
    },
  ],
  topology: [
    spec("topology.maxRoomDegree", "最大接続次数", "number", "部屋ごとの論理接続数の上限。実際の接続口はPieceに依存します。"),
    spec("topology.additionalConnectionCount.min", "追加接続の最小数"),
    spec("topology.additionalConnectionCount.max", "追加接続の最大数"),
    spec("topology.branchingPreference", "分岐の好み（0〜1）"),
    spec("topology.deadEndPreference", "行き止まりの好み（0〜1）"),
    ...["corridor", "door", "secret"].map((k) =>
      spec(`topology.connectionTypeWeights.${k}`, `${k}接続の重み`),
    ),
  ],
  rooms: [
    spec("roomComposition.defaultRoomThemeWeight", "Room Themeの既定重み"),
    spec(
      "roomComposition.allowUnthemedRooms",
      "Room Theme未設定部屋を許可",
      "boolean",
    ),
    spec("roomComposition.unthemedRoomWeight", "未設定部屋の重み"),
  ],
  placement: [
    spec("placement.defaultPieceWeight", "Pieceの既定重み"),
    spec(
      "placement.roomClearanceCells",
      "部屋の間隔（セル）",
      "number",
      "床セル間のマンハッタン距離で評価します。0は重なりのみ禁止、1は辺の隣接も禁止。",
    ),
    {
      path: "placement.placementPreference",
      label: "配置の好み",
      options: ["compact", "balanced", "spread-out"],
    },
    spec("routing.allowCorridorMerging", "通路の合流を許可", "boolean"),
    spec("routing.preferShortRoutes", "短い通路を優先", "boolean"),
    {
      ...spec("routing.maxCorridorLengthCells", "接続ごとの通路長上限"),
      optional: true,
    },
    {
      ...spec("routing.maxTotalCorridorCells", "通路セル総数上限"),
      optional: true,
      help: "共有セルは1セルとして数えます。",
    },
  ],
  factions: [
    spec("factions.factionCount.min", "勢力数の最小値"),
    spec("factions.factionCount.max", "勢力数の最大値"),
    spec("factions.defaultFactionWeight", "Factionの既定重み"),
    spec("factions.allowUnclaimedRooms", "未支配部屋を許可", "boolean"),
    spec("factions.allowContestedRooms", "係争部屋を許可", "boolean"),
    {
      path: "factions.territoryPreference",
      label: "支配領域の好み",
      options: ["compact", "distributed", "mixed"],
    },
  ],
  encounters: [
    spec(
      "encounters.encountersPerSelectedRoom.min",
      "対象部屋のEncounter最小数",
    ),
    spec(
      "encounters.encountersPerSelectedRoom.max",
      "対象部屋のEncounter最大数",
    ),
    {
      ...spec("encounters.maxTotalEncounters", "Encounter総数上限"),
      optional: true,
    },
    spec("encounters.defaultEncounterWeight", "Encounterの既定重み"),
    spec(
      "encounters.allowRepeatedTemplates",
      "同じ部屋で同じTemplateを許可",
      "boolean",
      "別の部屋では同じTemplateを利用できます。",
    ),
  ],
  contents: [],
  limits: Object.keys(SEARCH_LIMITS).map((k) =>
    spec(
      `limits.${k}`,
      (
        {
          maxGenerationAttempts: "全体の試行回数",
          maxCompositionAttempts: "部屋構成の試行回数",
          maxGraphAttempts: "接続グラフの試行回数",
          maxPlacementAttempts: "配置の試行回数",
          maxBacktrackSteps: "巻き戻し回数",
          maxRoutingAttempts: "通路探索の試行回数",
          maxFactionAttempts: "勢力配置の試行回数",
          maxEncounterAttempts: "Encounter配置の試行回数",
          maxTotalEntities: "Entity総数上限",
          maxTotalWorkUnits: "全体の処理単位上限",
        } as Record<string, string>
      )[k],
      "number",
      k === "maxTotalWorkUnits"
        ? "1〜10,000,000 Work。探索や検証で使う処理量の上限です。"
        : undefined,
    ),
  ),
};
export const SECTION_NAMES: Record<string, string> = {
  scale: "規模",
  topology: "接続構造",
  rooms: "部屋構成・隣接",
  placement: "Piece・配置・通路",
  factions: "勢力",
  encounters: "Encounter",
  contents: "任意コンテンツ",
  limits: "探索上限",
};
export function ProfileField({
  field,
  form,
  patch,
}: {
  field: FieldSpec;
  form: ProfileForm;
  patch: (path: string, value: unknown) => void;
}) {
  const value = formValue(form, field.path);
  return (
    <label className={field.type === "boolean" ? "generation-check" : ""}>
      {field.type === "boolean" ? (
        <input
          type="checkbox"
          aria-label={field.label}
          checked={value === true}
          onChange={(e) => patch(field.path, e.target.checked)}
        />
      ) : null}
      {field.label}
      {field.options ? (
        <select
          aria-label={field.label}
          value={String(value ?? "")}
          onChange={(e) => patch(field.path, e.target.value)}
        >
          {field.options.map((v) => (
            <option key={v} value={v}>
              {OPTION_LABELS[v] ?? v}
            </option>
          ))}
        </select>
      ) : field.type !== "boolean" ? (
        <input
          aria-label={field.label}
          inputMode={field.type === "number" ? "decimal" : undefined}
          value={String(value ?? "")}
          onChange={(e) => patch(field.path, e.target.value)}
          placeholder={field.optional ? "追加制限なし" : undefined}
        />
      ) : null}
      {field.help && <small>{field.help}</small>}
    </label>
  );
}
function ReferenceField({
  label,
  value,
  library,
  onChange,
}: {
  label: string;
  value: string;
  library: GenerationMaterials[keyof GenerationMaterials];
  onChange: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const current = library.find((v) => v.id === value),
    filtered = library.filter((v) =>
      `${v.name} ${v.id} ${"kind" in v ? v.kind : ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
    );
  return (
    <div className="generation-reference">
      <label>
        {label} ID
        <input
          aria-label={`${label} ID`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={128}
        />
      </label>
      <p>
        {current
          ? `${current.name}${"kind" in current ? ` / ${current.kind}` : ""}`
          : `未解決参照: ${value || "未指定"}`}
      </p>
      <details>
        <summary>{label}をライブラリから選択</summary>
        <label>
          {label}検索
          <input
            aria-label={`${label}検索`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <p>{filtered.length}件（先頭50件）</p>
        {filtered.slice(0, 50).map((v) => (
          <button key={v.id} onClick={() => onChange(v.id)}>
            {v.name} / {"kind" in v ? `${v.kind} / ` : ""}
            {v.id}
          </button>
        ))}
      </details>
    </div>
  );
}
export function ProfileRules({
  section,
  form,
  patch,
  materials,
}: {
  section: string;
  form: ProfileForm;
  patch: (path: string, value: unknown) => void;
  materials: GenerationMaterials;
}) {
  const arrays =
    section === "rooms"
      ? [
          {
            path: "roomComposition.roomThemeRules",
            label: "Room Theme規則",
            kind: "roomThemes" as const,
            fields: [
              spec("minCount", "最小出現数"),
              { ...spec("maxCount", "最大出現数"), optional: true },
              spec("weight", "重み"),
            ],
            ref: "roomThemeId",
          },
          {
            path: "roomComposition.adjacencyRules",
            label: "隣接規則",
            kind: "roomThemes" as const,
            fields: [
              {
                path: "relation",
                label: "隣接の条件",
                options: ["required", "forbidden", "preferred", "discouraged"],
              },
              { ...spec("preferenceWeight", "好みの重み"), optional: true },
            ],
            ref: "sourceRoomThemeId",
          },
        ]
      : section === "placement"
        ? [
            {
              path: "placement.pieceWeights",
              label: "Piece重み",
              kind: "pieces" as const,
              fields: [spec("weight", "重み")],
              ref: "definitionId",
            },
          ]
        : section === "factions"
          ? [
              {
                path: "factions.factionWeights",
                label: "Faction重み",
                kind: "factions" as const,
                fields: [spec("weight", "重み")],
                ref: "definitionId",
              },
            ]
          : section === "encounters"
            ? [
                {
                  path: "encounters.encounterWeights",
                  label: "Encounter重み",
                  kind: "encounters" as const,
                  fields: [spec("weight", "重み")],
                  ref: "definitionId",
                },
              ]
            : section === "contents"
              ? [
                  {
                    path: "contents.contentWeights",
                    label: "Content重み",
                    kind: "contents" as const,
                    fields: [spec("weight", "重み")],
                    ref: "definitionId",
                  },
                ]
              : [];
  return (
    <>
      {arrays.map((a) => {
        const rows = (formValue(form, a.path) ?? []) as Record<
          string,
          unknown
        >[];
        return (
          <section key={a.path}>
            <h3>{a.label}</h3>
            <p>
              未指定の素材には既定重みを適用します。0は任意抽選から除外します。適格性の制限は維持します。
            </p>
            {rows.map((r, i) => (
              <article key={String(r.id ?? i)} className="generation-rule">
                <strong>
                  {a.label} {i + 1}
                </strong>
                <ReferenceField
                  label={`${a.label}${i + 1}`}
                  value={String(r[a.ref])}
                  library={materials[a.kind]}
                  onChange={(id) => patch(`${a.path}.${i}.${a.ref}`, id)}
                />
                {a.ref === "sourceRoomThemeId" && (
                  <ReferenceField
                    label={`隣接先${i + 1}`}
                    value={String(r.targetRoomThemeId)}
                    library={materials.roomThemes}
                    onChange={(id) =>
                      patch(`${a.path}.${i}.targetRoomThemeId`, id)
                    }
                  />
                )}
                <div className="generation-fields">
                  {a.fields.map((f) => (
                    <ProfileField
                      key={f.path}
                      field={{
                        ...f,
                        path: `${a.path}.${i}.${f.path}`,
                        label: `${a.label}${i + 1} ${f.label}`,
                      }}
                      form={form}
                      patch={patch}
                    />
                  ))}
                </div>
                <button
                  aria-label={`${a.label}${i + 1}を除去`}
                  onClick={() =>
                    patch(
                      a.path,
                      rows.filter((_, n) => n !== i),
                    )
                  }
                >
                  規則を除去
                </button>
              </article>
            ))}
            <button
              disabled={rows.length >= (section === "rooms" ? 200 : 500)}
              onClick={() =>
                patch(a.path, [
                  ...rows,
                  a.ref === "sourceRoomThemeId"
                    ? {
                        id: crypto.randomUUID(),
                        sourceRoomThemeId: "",
                        targetRoomThemeId: "",
                        relation: "preferred",
                        preferenceWeight: "1",
                      }
                    : a.ref === "roomThemeId"
                      ? {
                          id: crypto.randomUUID(),
                          roomThemeId: "",
                          minCount: "0",
                          weight: "1",
                        }
                      : { definitionId: "", weight: "1" },
                ])
              }
            >
              {a.label}を追加
            </button>
          </section>
        );
      })}
      {section === "placement" && (
        <section>
          <h3>許可する回転</h3>
          {["0", "90", "180", "270"].map((r) => (
            <label className="generation-check" key={r}>
              <input
                type="checkbox"
                aria-label={`${r}度を許可`}
                checked={(
                  formValue(form, "placement.allowedRotations") as string[]
                ).includes(r)}
                onChange={(e) => {
                  const values = formValue(
                    form,
                    "placement.allowedRotations",
                  ) as string[];
                  patch(
                    "placement.allowedRotations",
                    e.target.checked
                      ? [...values, r]
                      : values.filter((v) => v !== r),
                  );
                }}
              />
              {r}度
            </label>
          ))}
        </section>
      )}
      {section === "contents" && (
        <>
          <p>
            任意追加を無効にしても、Room
            ThemeやEncounterの必須構成は維持されます。
          </p>
          {CONTENT_KINDS.map((kind) => {
            const p = `contents.optionalContentsByKind.${kind}`;
            return (
              <details key={kind}>
                <summary>{CONTENT_LABELS[kind]}</summary>
                <div className="generation-fields">
                  {[
                    spec(`${p}.enabled`, `${kind}を任意配置`, "boolean"),
                    spec(`${p}.chancePerRoom`, `${kind} 部屋ごとの確率`),
                    spec(
                      `${p}.groupsPerSelectedRoom.min`,
                      `${kind} 最小グループ数`,
                    ),
                    spec(
                      `${p}.groupsPerSelectedRoom.max`,
                      `${kind} 最大グループ数`,
                    ),
                    spec(`${p}.quantityPerGroup.min`, `${kind} 最小数量`),
                    spec(`${p}.quantityPerGroup.max`, `${kind} 最大数量`),
                    spec(`${p}.defaultWeight`, `${kind} 既定重み`),
                    spec(
                      `${p}.allowRepeatedDefinitions`,
                      `${kind} 同じ部屋で定義を再利用`,
                      "boolean",
                    ),
                  ].map((f) => (
                    <ProfileField
                      key={f.path}
                      field={f}
                      form={form}
                      patch={patch}
                    />
                  ))}
                </div>
              </details>
            );
          })}
        </>
      )}
    </>
  );
}
