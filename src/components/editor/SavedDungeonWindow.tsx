import { lazy, useEffect, useState } from "react";
import { dungeonRepository } from "../../repository/dungeonRepository";
import { useDungeonStore } from "../../store";
import { WindowLoader } from "../WindowLoader";
const Editor = lazy(() =>
  import("./Editor").then((m) => ({ default: m.Editor })),
);
/** Load before mounting the editor so reloads retain the stored ID and its fixed routes. */
export function SavedDungeonWindow({ id }: { id: string }) {
  const [loaded, setLoaded] = useState(false),
    [error, setError] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let disposed = false;
    setLoaded(false);
    setError("");
    void dungeonRepository
      .loadVersioned(id)
      .then((saved) => {
        if (disposed) return;
        if (!saved) throw new Error("保存済みダンジョンが見つかりません。");
        useDungeonStore.getState().setDungeon(saved.document, saved.revision);
        setLoaded(true);
      })
      .catch((e) => {
        if (!disposed) setError((e as Error).message);
      });
    return () => {
      disposed = true;
    };
  }, [id, retry]);
  if (error)
    return (
      <main>
        <p role="alert">{error}</p>
        <button onClick={() => setRetry((v) => v + 1)}>読み込みを再試行</button>
      </main>
    );
  return loaded ? (
    <WindowLoader name="保存済みダンジョン">
      <Editor />
    </WindowLoader>
  ) : (
    <p role="status">保存済みダンジョンを読み込んでいます…</p>
  );
}
