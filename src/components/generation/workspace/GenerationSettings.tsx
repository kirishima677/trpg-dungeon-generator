import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { useShallow } from "zustand/shallow";
import type { GenerationWorkspaceController } from "../../../generation/workspace/store";
import {
  patchProfileForm,
  fromProfileForm,
  formValue,
  toProfileForm,
} from "../../../generation/profileForm";
import {
  GENERATION_PRESETS,
  duplicateGenerationProfile,
} from "../../../model/generation/profile";
import type { GenerationProfile } from "../../../model/generation/profile";
import { generationProfileRepository } from "../../../repository/generationProfileRepository";
import { PROFILE_CHANNEL } from "../../../generation/profileEvents";
import {
  BASIC_FIELDS,
  ADVANCED_FIELDS,
  SECTION_NAMES,
  ProfileField,
  ProfileRules,
} from "../ProfileFields";
import { useGenerationMaterials } from "../useGenerationMaterials";
import { openEditorWindow } from "../../../editor/editorWindows";
import { generateRandomSeed } from "../../../model/random";
import { GenerationSettingsHelp } from "./GenerationSettingsHelp";
export function GenerationSettings({
  controller,
}: {
  controller: GenerationWorkspaceController;
}) {
  const s = useStore(controller.store, useShallow(state => ({
      baseline: state.baseline,
      form: state.form,
      seed: state.seed,
      themeId: state.themeId,
    }))),
    { actions } = controller,
    materials = useGenerationMaterials();
  const [advanced, setAdvanced] = useState(false),
    [section, setSection] = useState("scale"),
    [profiles, setProfiles] = useState<GenerationProfile[]>([
      ...GENERATION_PRESETS,
    ]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [copyName, setCopyName] = useState("新しい生成設定"),
    [saving, setSaving] = useState(false);
  useEffect(() => {
    let disposed = false,
      version = 0;
    const reload = () => {
      const id = ++version;
      void generationProfileRepository
        .list()
        .then((user) => {
          if (!disposed && id === version)
            setProfiles([...GENERATION_PRESETS, ...user]);
        })
        .catch((e) => {
          if (!disposed) setError((e as Error).message);
        });
    };
    reload();
    let channel: BroadcastChannel | undefined;
    try {
      channel = new BroadcastChannel(PROFILE_CHANNEL);
      channel.onmessage = reload;
    } catch {
      /* Focus refresh remains available. */
    }
    window.addEventListener("focus", reload);
    return () => {
      disposed = true;
      channel?.close();
      window.removeEventListener("focus", reload);
    };
  }, []);
  const patch = (path: string, value: unknown) =>
    actions.edit({ form: patchProfileForm(s.form, path, value) });
  const open = (name: string, param: string) => {
    if (
      !openEditorWindow(
        `${name}-window`,
        { [param]: "1" },
        "popup=yes,width=1200,height=850",
      )
    )
      setError("管理画面を開けませんでした。ポップアップを許可してください。");
  };
  const profile = profiles.find((p) => p.id === s.baseline.id) ?? s.baseline;
  const fields = advanced
    ? [
        ...BASIC_FIELDS.filter((f) =>
          f.path.startsWith(
            section === "rooms" ? "roomComposition" : section + ".",
          ),
        ),
        ...ADVANCED_FIELDS[section],
      ]
    : BASIC_FIELDS;
  return (
    <aside
      className="generation-settings"
      aria-label="生成設定"
      id="generation-settings"
      tabIndex={-1}
    >
      <h2>生成設定</h2>
      <p>Profileは生成条件のひな形です。ここでの変更は今回の生成だけに適用します。</p>
      {JSON.stringify(s.form) !== JSON.stringify(toProfileForm(s.baseline)) && (
        <p role="status">
          選択したProfileから一時変更しています。今回の上限は{" "}
          {String(formValue(s.form, "scale.maxMapWidthCells"))}×
          {String(formValue(s.form, "scale.maxMapHeightCells"))}マス、
          {String(formValue(s.form, "limits.maxTotalWorkUnits"))}{" "}
          Workです。初回は32×32マス・500,000
          Workで始めます。詳細設定で変更できます。
        </p>
      )}
      <label>
        Generation Profile
        <select
          id="generation-profile"
          aria-label="Generation Profile"
          value={s.baseline.id}
          onChange={(e) => {
            const p = profiles.find((p) => p.id === e.target.value);
            if (p) actions.profile(p);
          }}
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id.startsWith("builtin-") ? "標準" : "保存済み"} · {p.name} ·{" "}
              {p.scale.roomCount.min}〜{p.scale.roomCount.max}部屋
            </option>
          ))}
        </select>
      </label>
      <p>
        元のProfile: {profile.summary || profile.description || profile.name}
        <br />
        {profile.scale.maxMapWidthCells}×{profile.scale.maxMapHeightCells}マス /{" "}
        {profile.topology.style} / 勢力{" "}
        {profile.factions.enabled ? "有効" : "無効"} / 遭遇{" "}
        {profile.encounters.enabled ? "有効" : "無効"}
      </p>
      <div className="generation-actions">
        <button onClick={() => actions.reset()}>保存済み設定に戻す</button>
        <button
          id="generation-profile-manager"
          onClick={() =>
            open("generation-profile-editor", "generationProfileEditor")
          }
        >
          Profileを管理
        </button>
      </div>
      <details>
        <summary>現在の設定を別名のProfileとして保存</summary>
        <label>
          新しいProfile名
          <input
            aria-label="新しいProfile名"
            maxLength={200}
            value={copyName}
            onChange={(e) => setCopyName(e.target.value)}
          />
        </label>
        <button
          disabled={saving || !copyName.trim()}
          onClick={() => {
            setSaving(true);
            setNotice("");
            setError("");
            void Promise.resolve()
              .then(() =>
                generationProfileRepository.save(
                  {
                    ...duplicateGenerationProfile(fromProfileForm(s.form)),
                    name: copyName,
                  },
                  null,
                ),
              )
              .then((p) => {
                setProfiles((v) => [...v.filter((x) => x.id !== p.id), p]);
                setNotice(
                  "別名のProfileを保存しました。元のProfileと今回の設定は維持しています。",
                );
              })
              .catch((e) => setError((e as Error).message))
              .finally(() => setSaving(false));
          }}
        >
          別名で保存
        </button>
      </details>
      <label>
        Dungeon Theme
        <select
          aria-label="Dungeon Theme"
          value={s.themeId}
          onChange={(e) => actions.edit({ themeId: e.target.value })}
        >
          <option value="">指定なし（利用可能な素材全体）</option>
          {s.themeId &&
            !materials.values.dungeonThemes.some((t) => t.id === s.themeId) && (
              <option value={s.themeId}>未解決: {s.themeId}</option>
            )}
          {materials.values.dungeonThemes.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </label>
      <small>使用できる部屋のテーマや素材を絞ります。指定なしなら利用可能な素材全体から選びます。</small>
      <label>
        シード
        <input
          aria-label="生成シード"
          maxLength={2048}
          value={s.seed}
          placeholder="空欄なら自動生成"
          onChange={(e) => actions.edit({ seed: e.target.value })}
        />
      </label>
      <small>同じ入力を再現するときに使います。素材も一緒に残すにはRecipeを保存します。</small>
      <div className="generation-actions">
        <button onClick={() => actions.edit({ seed: generateRandomSeed() })}>
          ランダムなシード
        </button>
        <button
          disabled={!s.seed}
          onClick={() => {
            void navigator.clipboard
              .writeText(s.seed)
              .then(() => setNotice("シードをコピーしました。"))
              .catch(() =>
                setError(
                  "コピーできませんでした。シード欄からコピーしてください。",
                ),
              );
          }}
        >
          シードをコピー
        </button>
      </div>
      <div
        role="tablist"
        aria-label="設定モード"
        className="generation-actions"
      >
        <button
          role="tab"
          aria-selected={!advanced}
          onClick={() => setAdvanced(false)}
        >
          基本設定
        </button>
        <button
          role="tab"
          aria-selected={advanced}
          onClick={() => setAdvanced(true)}
        >
          詳細設定
        </button>
      </div>
      <div role="tabpanel" aria-label={advanced ? "詳細設定" : "基本設定"}>
        {advanced && (
          <label>
            設定の分類
            <select
              aria-label="設定の分類"
              value={section}
              onChange={(e) => setSection(e.target.value)}
            >
              {Object.entries(SECTION_NAMES).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="generation-fields">
          {fields.map((f) => (
            <ProfileField key={f.path} field={f} form={s.form} patch={patch} />
          ))}
        </div>
        {advanced && (
          <ProfileRules
            section={section}
            form={s.form}
            patch={patch}
            materials={materials.values}
          />
        )}
      </div>
      <details>
        <summary>利用可能な素材</summary>
        <p id="generation-materials" tabIndex={-1}>
          Piece {materials.values.pieces.length} / Room Theme{" "}
          {materials.values.roomThemes.length} / Faction{" "}
          {materials.values.factions.length} / Encounter{" "}
          {materials.values.encounters.length} / Content{" "}
          {materials.values.contents.length}
        </p>
        <p>
          空の任意ライブラリも利用できます。標準のSmall Linear設定はRoom
          Themeなしで生成できます。必須素材が不足する場合は事前検証で理由を表示します。
        </p>
        {[
          ["Room Theme", "roomThemeEditor"],
          ["Faction", "factionEditor"],
          ["Encounter", "encounterEditor"],
          ["Content", "contentEditor"],
          ["Piece", "pieceEditor"],
          ["Dungeon Theme", "themeEditor"],
        ].map(([label, param]) => (
          <button key={param} onClick={() => open(param, param)}>
            {label}管理
          </button>
        ))}
      </details>
      <GenerationSettingsHelp />
      {(error || materials.error) && (
        <p role="alert">{error || materials.error}</p>
      )}
      {notice && <p role="status">{notice}</p>}
    </aside>
  );
}
