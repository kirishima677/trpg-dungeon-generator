import { useMemo, useRef, useState } from "react";
import { useLibraryEditor } from "../library/useLibraryEditor";
import { generationProfileRepository } from "../../repository/generationProfileRepository";
import type { GenerationProfileRepository } from "../../repository/generationProfileRepository";
import {
  GENERATION_PRESETS,
  newGenerationProfile,
  duplicateGenerationProfile,
  GENERATION_LIMITS,
} from "../../model/generation/profile";
import {
  toProfileForm,
  fromProfileForm,
  patchProfileForm,
} from "../../generation/profileForm";
import {
  buildProfileExport,
  parseProfileJson,
  profileFilename,
} from "../../generation/profileJson";
import {
  PROFILE_CHANNEL,
  GENERATION_PROFILE_LIBRARY_UPDATED,
} from "../../generation/profileEvents";
import { downloadJson } from "../../utils/exportImport";
import { renderMarkdownToHtml } from "../../editor/markdown/markdownRender";
import {
  BASIC_FIELDS,
  ADVANCED_FIELDS,
  SECTION_NAMES,
  ProfileField,
  ProfileRules,
} from "./ProfileFields";
import {
  useGenerationMaterials,
  readGenerationMaterialList,
} from "./useGenerationMaterials";
import { GenerationPreview } from "./GenerationPreview";
import type { PreviewReaderFactory } from "./GenerationPreview";

const config = {
  newDraft: newGenerationProfile,
  toForm: toProfileForm,
  fromForm: fromProfileForm,
  duplicate: duplicateGenerationProfile,
  parse: parseProfileJson,
  importBytes: GENERATION_LIMITS.importBytes,
  channel: PROFILE_CHANNEL,
  event: GENERATION_PROFILE_LIBRARY_UPDATED,
};
export function GenerationProfileEditor({
  repository = generationProfileRepository,
  readMaterials = readGenerationMaterialList,
  download = downloadJson,
  readerFactory,
}: {
  repository?: GenerationProfileRepository;
  readMaterials?: typeof readGenerationMaterialList;
  download?: typeof downloadJson;
  readerFactory?: PreviewReaderFactory;
}) {
  const editor = useLibraryEditor(repository, config),
    form = editor.entry.form,
    materials = useGenerationMaterials(readMaterials),
    file = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState("basic"),
    [section, setSection] = useState("scale"),
    [query, setQuery] = useState(""),
    [tag, setTag] = useState(""),
    [page, setPage] = useState(0),
    [scope, setScope] = useState("current"),
    [selected, setSelected] = useState<string[]>([]),
    [policy, setPolicy] = useState<"skip" | "new-id">("skip");
  const valid = useMemo(() => {
    try {
      return { draft: fromProfileForm(form), error: "" };
    } catch (e) {
      return { draft: null, error: (e as Error).message };
    }
  }, [form]);
  const description = String(form.fields.description),
    html = useMemo(
      () => renderMarkdownToHtml(description, true),
      [description],
    );
  const patch = (path: string, value: unknown) =>
    editor.changeForm((f) => patchProfileForm(f, path, value));
  const filtered = editor.items.filter(
      (p) =>
        `${p.name} ${p.summary} ${p.tags.join(" ")}`
          .toLowerCase()
          .includes(query.toLowerCase()) &&
        (!tag || p.tags.includes(tag)),
    ),
    actualPage = Math.min(
      page,
      Math.max(0, Math.ceil(filtered.length / 50) - 1),
    );
  const blocked =
    editor.busy || !!editor.pending || !!editor.incoming || editor.deleting;
  return (
    <main className="content-editor generation-editor">
      <header>
        <h1>Generation Profile管理</h1>
        <p>ダンジョンの規模や構成方針を保存し、生成前の入力を確認します。</p>
        <p role="status">
          {editor.busy
            ? "処理中…"
            : editor.dirty
              ? "未保存の変更があります"
              : editor.entry.baseline
                ? "保存済み"
                : "新規（未登録）"}
        </p>
      </header>
      {editor.error && <p role="alert">{editor.error}</p>}
      {editor.notice && <p role="status">{editor.notice}</p>}
      <fieldset disabled={blocked} className="content-toolbar">
        <button onClick={() => editor.create()}>新規</button>
        <button
          disabled={!editor.ready || !!valid.error}
          onClick={() => void editor.save()}
        >
          保存
        </button>
        <button disabled={!valid.draft} onClick={editor.duplicate}>
          複製
        </button>
        <button
          disabled={!editor.entry.baseline}
          onClick={() => editor.setDeleting(true)}
        >
          削除
        </button>
        <button onClick={() => editor.request(() => file.current?.click())}>
          Import JSON
        </button>
        <label>
          出力対象
          <select
            aria-label="生成設定の出力対象"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
          >
            <option value="current">編集中の保存済み設定</option>
            <option value="selected">複数選択</option>
            <option value="filtered">検索結果</option>
            <option value="all">ライブラリ全体</option>
          </select>
        </label>
        <button
          disabled={!editor.ready}
          onClick={() =>
            void editor.execute(() => {
              const values =
                scope === "current"
                  ? editor.items.filter((p) => p.id === form.fields.id)
                  : scope === "selected"
                    ? editor.items.filter((p) => selected.includes(p.id))
                    : scope === "filtered"
                      ? filtered
                      : editor.items;
              if (!values.length)
                throw new Error("出力対象の保存済み設定がありません。");
              download(
                buildProfileExport(values, scope === "current"),
                profileFilename(
                  scope === "current"
                    ? values[0].name
                    : "generation-profile-library",
                ),
              );
            })
          }
        >
          Export JSON
        </button>
        <button onClick={() => void editor.retry()}>一覧を再取得</button>
      </fieldset>
      <input
        ref={file}
        hidden
        type="file"
        accept=".json,application/json"
        aria-label="生成設定JSONファイル"
        onChange={(e) => {
          const selected = e.target.files?.[0];
          e.target.value = "";
          if (selected) void editor.readImport(selected);
        }}
      />
      <fieldset disabled={blocked} className="content-layout">
        <aside aria-label="生成設定一覧">
          <details>
            <summary>標準設定から作成</summary>
            <p>標準設定は読み取り専用です。複製して保存できます。</p>
            {GENERATION_PRESETS.map((p) => (
              <button
                key={p.id}
                className="content-item"
                onClick={() =>
                  editor.create(() => duplicateGenerationProfile(p), true)
                }
              >
                {p.name}
                <small>
                  {p.scale.roomCount.min}〜{p.scale.roomCount.max}部屋
                </small>
              </button>
            ))}
          </details>
          <label>
            生成設定検索
            <input
              aria-label="生成設定検索"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <label>
            タグで絞り込み
            <select
              aria-label="生成設定タグ絞り込み"
              value={tag}
              onChange={(e) => {
                setTag(e.target.value);
                setPage(0);
              }}
            >
              <option value="">すべて</option>
              {[...new Set(editor.items.flatMap((p) => p.tags))]
                .sort()
                .map((t) => (
                  <option key={t}>{t}</option>
                ))}
            </select>
          </label>
          <p>
            {filtered.length}件 / 全{editor.items.length}件
          </p>
          {filtered.slice(actualPage * 50, (actualPage + 1) * 50).map((p) => (
            <article key={p.id}>
              <label>
                <input
                  type="checkbox"
                  aria-label={`${p.name}（${p.id}）を出力選択`}
                  checked={selected.includes(p.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, p.id]
                        : selected.filter((id) => id !== p.id),
                    )
                  }
                />
                出力選択
              </label>
              <button
                className="content-item"
                aria-pressed={form.fields.id === p.id}
                onClick={() => editor.select(p.id)}
              >
                <strong>{p.name}</strong>
                <p>
                  {p.scale.roomCount.min}〜{p.scale.roomCount.max}部屋 /{" "}
                  {p.topology.style}
                </p>
                <p>{p.summary}</p>
                <small>
                  {p.tags.join(", ")} / {p.id}
                </small>
              </button>
            </article>
          ))}
          <button
            disabled={!actualPage}
            onClick={() => setPage(actualPage - 1)}
          >
            前の50件
          </button>
          <button
            disabled={(actualPage + 1) * 50 >= filtered.length}
            onClick={() => setPage(actualPage + 1)}
          >
            次の50件
          </button>
        </aside>
        <section className="content-properties" aria-label="生成設定の編集">
          <nav>
            {[
              ["basic", "基本設定"],
              ["advanced", "詳細設定"],
              ["description", "説明"],
              ["preview", "入力の確認・Recipe"],
            ].map(([id, label]) => (
              <button
                key={id}
                aria-pressed={tab === id}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </nav>
          <div hidden={tab !== "basic"}>
            <div className="generation-fields">
              {[
                ["name", "設定名", 200],
                ["summary", "設定の概要", 1000],
              ].map(([key, label, max]) => (
                <label key={key}>
                  {label}
                  <input
                    aria-label={String(label)}
                    maxLength={Number(max)}
                    value={String(form.fields[key])}
                    onChange={(e) => patch(String(key), e.target.value)}
                  />
                </label>
              ))}
              <label>
                タグ（カンマ区切り）
                <input
                  aria-label="生成設定タグ"
                  value={form.tagsText}
                  onChange={(e) =>
                    editor.changeForm((f) => ({
                      ...f,
                      tagsText: e.target.value,
                    }))
                  }
                />
              </label>
              {BASIC_FIELDS.map((f) => (
                <ProfileField
                  key={f.path}
                  field={f}
                  form={form}
                  patch={patch}
                />
              ))}
            </div>
          </div>
          <div hidden={tab !== "advanced"}>
            <label>
              詳細設定の項目
              <select
                aria-label="詳細設定の項目"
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
            <h2>{SECTION_NAMES[section]}</h2>
            <p>
              {section === "topology"
                ? "通常接続による連結性は必須です。秘密の接続は追加の近道に限ります。構造の好みは可能な範囲で反映します。"
                : section === "limits"
                  ? "処理回数による上限です。実時間による制限や生成探索は後続工程で実装します。"
                  : "無効にした工程の設定も保存します。素材の条件と未解決参照は入力の確認画面で検証できます。"}
            </p>
            <div className="generation-fields">
              {ADVANCED_FIELDS[section].map((f) => (
                <ProfileField
                  key={f.path}
                  field={f}
                  form={form}
                  patch={patch}
                />
              ))}
            </div>
            <ProfileRules
              section={section}
              form={form}
              patch={patch}
              materials={materials.values}
            />
          </div>
          <div hidden={tab !== "description"} className="content-markdown">
            <label>
              説明（Markdown）
              <textarea
                aria-label="生成設定の説明（Markdown）"
                value={description}
                maxLength={100000}
                onChange={(e) => patch("description", e.target.value)}
              />
            </label>
            <section
              className="content-preview"
              aria-label="生成設定の説明プレビュー"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          </div>
          <div hidden={tab !== "preview"}>
            <GenerationPreview
              draft={valid.draft}
              baseline={editor.entry.baseline}
              materials={materials.values}
              download={download}
              readerFactory={readerFactory}
            />
          </div>
          {valid.error && (
            <p role="status" className="content-error">
              {valid.error}
            </p>
          )}
          {materials.error && <p role="alert">素材一覧: {materials.error}</p>}
          <button onClick={() => void materials.reload()}>
            素材一覧を再取得
          </button>
          <small className="content-id">設定ID: {String(form.fields.id)}</small>
        </section>
      </fieldset>
      {editor.pending && (
        <div className="content-modal">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="生成設定の未保存変更"
          >
            <h2>未保存の変更があります</h2>
            {(editor.error || valid.error) && (
              <p role="alert">{editor.error || valid.error}</p>
            )}
            <button
              disabled={editor.busy || !!valid.error}
              onClick={() => void editor.resolvePending("save")}
            >
              保存して続ける
            </button>
            <button
              disabled={editor.busy}
              onClick={() => void editor.resolvePending("discard")}
            >
              変更を破棄して続ける
            </button>
            <button
              disabled={editor.busy}
              onClick={() => void editor.resolvePending("cancel")}
            >
              キャンセル
            </button>
          </section>
        </div>
      )}
      {editor.deleting && (
        <div className="content-modal">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="生成設定の削除確認"
          >
            <h2>「{editor.entry.baseline?.name}」を削除しますか？</h2>
            <p>保存済みのRecipeやダンジョンは維持されます。</p>
            {editor.error && <p role="alert">{editor.error}</p>}
            <button
              disabled={editor.busy}
              onClick={() => void editor.deleteCurrent()}
            >
              削除を確定
            </button>
            <button
              disabled={editor.busy}
              onClick={() => editor.setDeleting(false)}
            >
              キャンセル
            </button>
          </section>
        </div>
      )}
      {editor.incoming && (
        <div className="content-modal">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="生成設定Importの確認"
          >
            <h2>生成設定をImport</h2>
            <p>{editor.incoming.length}件を検証しました。</p>
            <label>
              ID衝突時の処理
              <select
                aria-label="生成設定ID衝突時の処理"
                value={policy}
                onChange={(e) => setPolicy(e.target.value as typeof policy)}
              >
                <option value="skip">スキップ</option>
                <option value="new-id">新しいIDで登録</option>
              </select>
            </label>
            {editor.error && <p role="alert">{editor.error}</p>}
            <button
              disabled={editor.busy}
              onClick={() => void editor.importItems(policy)}
            >
              Importを実行
            </button>
            <button
              disabled={editor.busy}
              onClick={() => editor.setIncoming(null)}
            >
              キャンセル
            </button>
          </section>
        </div>
      )}
    </main>
  );
}
