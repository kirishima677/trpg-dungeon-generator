import React, { useRef, useState } from 'react';
import { useShallow } from 'zustand/shallow';
import { useDungeonStore } from '../../store';
import { dungeonRepository } from '../../repository/dungeonRepository';
import { pieceRepository } from '../../repository/pieceRepository';
import type { DungeonDocument } from '../../model/types';
import {
  buildExportEnvelope,
  downloadJson,
  parseDungeonJson,
} from '../../utils/exportImport';
import { ENTITY_LIMITS } from '../../model/entity';
import { v4 as uuid } from 'uuid';
import { mainEditingSession } from '../../editor/mainPersistence';
import { useDungeonChanges, useUnsavedChanges } from '../editor/useDungeonChanges';
import { PersistenceNotice, SavedDungeonPreview } from '../editor/PersistenceNotice';

function savedLocation(id: string): void {
  const url = new URL(window.location.href);
  url.searchParams.set('dungeonId', id);
  window.history.replaceState(null, '', url);
}

export function MenuBar() {
  const { dungeon, setDungeon, newDungeon } = useDungeonStore(useShallow(s => ({
    dungeon: s.dungeon,
    setDungeon: s.setDungeon,
    newDungeon: s.newDungeon,
  })));

  const fileRef = useRef<HTMLInputElement>(null);
  const persistence = React.useSyncExternalStore(mainEditingSession.subscribe, mainEditingSession.getSnapshot);
  const saving = persistence.status === 'saving';
  useUnsavedChanges(persistence.dirty || saving);
  const [latestPreview, setLatestPreview] = useState<DungeonDocument | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [savedDungeons, setSavedDungeons] = useState<DungeonDocument[] | null>(null);
  const [loading, setLoading] = useState(false);

  const flash = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(null), 2500);
  };

  const handleSave = async () => {
    const epoch = mainEditingSession.getSnapshot().epoch;
    try {
      const saved = await mainEditingSession.save();
      if (mainEditingSession.getSnapshot().epoch === epoch) { savedLocation(saved.draft.id); flash('保存しました ✓'); }
    } catch (error) {
      if (mainEditingSession.getSnapshot().epoch === epoch) flash(error instanceof Error ? error.message : '保存に失敗しました ✗');
    }
  };

  const inspectChange = React.useCallback(async () => {
    const before = mainEditingSession.getSnapshot();
    if (before.revision === null) return;
    const latest = await dungeonRepository.loadVersioned(before.draft.id);
    if (mainEditingSession.getSnapshot().epoch === before.epoch && mainEditingSession.getSnapshot().revision === before.revision) {
      mainEditingSession.observeRevision(latest?.revision ?? null);
    }
  }, []);
  useDungeonChanges(dungeon.id, inspectChange);

  const inspectLatest = async () => {
    const before = mainEditingSession.getSnapshot();
    try {
      const latest = await dungeonRepository.loadVersioned(before.draft.id);
      if (mainEditingSession.getSnapshot().epoch !== before.epoch) return;
      if (!latest) { flash('保存先は削除されています。編集を別ダンジョンとして保存できます。'); return; }
      setLatestPreview(latest.document);
    } catch { flash('最新の保存内容を取得できませんでした。編集は保持されています。'); }
  };
  const reloadLatest = async () => {
    const before = mainEditingSession.getSnapshot();
    if (before.dirty && !window.confirm('現在の未保存の編集を破棄して、最新の保存内容を読み込みますか？')) return;
    try {
      const latest = await dungeonRepository.loadVersioned(before.draft.id);
      const current = mainEditingSession.getSnapshot();
      if (current.epoch !== before.epoch || current.draft !== before.draft) { flash('読込中に編集されたため、現在の編集を保持しました。'); return; }
      if (!latest) { flash('保存先は削除されています。編集を別ダンジョンとして保存してください。'); return; }
      setDungeon(latest.document, latest.revision);
      setLatestPreview(null);
    } catch { flash('再読込に失敗しました。編集は保持されています。'); }
  };
  const saveCopy = async () => {
    const before = mainEditingSession.getSnapshot();
    try {
      const copy = { ...before.draft, id: uuid(), name: `${before.draft.name}（編集コピー）`, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
      const saved = await dungeonRepository.save(copy, null);
      const current = mainEditingSession.getSnapshot();
      if (current.epoch === before.epoch && current.draft === before.draft) {
        setDungeon(saved.document, saved.revision);
        savedLocation(saved.document.id);
      }
      flash('編集コピーを新規保存しました。保存中の追加編集は現在の画面に保持されます。');
    } catch { flash('編集コピーの保存に失敗しました。編集は保持されています。'); }
  };

  const handleExport = () => {
    try {
      const envelope = buildExportEnvelope(dungeon);
      downloadJson(envelope, `${dungeon.name}.dungeon.json`);
      flash('エクスポートしました ✓');
    } catch (error) { flash(error instanceof Error ? error.message : 'エクスポートに失敗しました。'); }
  };

  const handleImport = () => {
    fileRef.current?.click();
  };

  const handleList = async () => {
    setLoading(true);
    try { setSavedDungeons(await dungeonRepository.list()); }
    catch { flash('保存済みダンジョンの取得に失敗しました ✗'); }
    finally { setLoading(false); }
  };

  const handleLoad = async (id: string) => {
    const before = mainEditingSession.getSnapshot();
    if (before.dirty && !window.confirm('現在の未保存の編集を破棄して、選択したダンジョンを読み込みますか？')) return;
    setLoading(true);
    try {
      const saved = await dungeonRepository.loadVersioned(id);
      if (!saved) throw new Error('Dungeon not found');
      if (mainEditingSession.getSnapshot().epoch !== before.epoch || mainEditingSession.getSnapshot().draft !== before.draft) throw new Error('読込中に編集されました。');
      setDungeon(saved.document, saved.revision);
      savedLocation(saved.document.id);
      setSavedDungeons(null);
      flash('読み込みました ✓');
    } catch { flash('読み込みに失敗しました ✗'); }
    finally { setLoading(false); }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const before = mainEditingSession.getSnapshot();
    if (before.dirty && !window.confirm('現在の未保存の編集を破棄して、ファイルをインポートしますか？')) return;
    try {
      if (file.size > ENTITY_LIMITS.dungeonJsonBytes) throw new Error('Dungeon JSONは20 MiBまでです。');
      const text = await file.text();
      const envelope = parseDungeonJson(text);
      await pieceRepository.registerDungeonPieces(envelope.dungeon);
      if (mainEditingSession.getSnapshot().epoch !== before.epoch || mainEditingSession.getSnapshot().draft !== before.draft) throw new Error('読込中に編集されたため、現在の編集を保持しました。');
      setDungeon(envelope.dungeon);
      flash('インポートしました ✓');
    } catch (error) {
      flash(error instanceof Error ? error.message : 'インポートに失敗しました ✗');
    } finally {
      // reset so same file can be re-imported
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <><div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '6px 12px',
        background: '#1e293b',
        color: 'white',
        fontSize: 14,
      }}
    >
      <span style={{ fontWeight: 700, fontSize: 16, marginRight: 8 }}>
        🗺 ダンジョンエディタ
      </span>

      {/* Dungeon name */}
      <input
        aria-label="ダンジョン名"
        value={dungeon.name}
        onChange={e =>
          useDungeonStore.setState(s => ({
            dungeon: { ...s.dungeon, name: e.target.value, updatedAt: new Date().toISOString() },
          }))
        }
        style={{
          background: '#334155',
          border: '1px solid #475569',
          borderRadius: 4,
          color: 'white',
          padding: '2px 8px',
          fontSize: 14,
          width: 200,
        }}
      />

      <button onClick={() => { if (!persistence.dirty || window.confirm('現在の未保存の編集を破棄して、新規作成しますか？')) newDungeon(); }} style={btnStyle}>新規</button>
      <button onClick={() => void handleSave()} disabled={saving || persistence.status === 'conflict' || persistence.status === 'deleted'} style={btnStyle}>
        {saving ? '保存中…' : '保存'}
      </button>
      <button onClick={() => void handleList()} disabled={loading} style={btnStyle}>読込</button>
      <button onClick={handleExport} title="GM専用情報も含む完全なプロジェクトJSONを出力" style={btnStyle}>エクスポート</button>
      <button onClick={handleImport} style={btnStyle}>インポート</button>

      <input
        ref={fileRef}
        type="file"
        accept=".json"
        style={{ display: 'none' }}
        onChange={event => void handleFileChange(event)}
      />

      {message && (
        <span style={{ marginLeft: 12, color: '#86efac', fontWeight: 600 }}>
          {message}
        </span>
      )}
      {savedDungeons !== null && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 10,
          display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div role="dialog" aria-modal="true" aria-label="保存済みダンジョンを開く"
            style={{ background: '#1e293b', padding: 24, borderRadius: 12, width: 440, maxHeight: '70vh', overflowY: 'auto' }}>
            <p style={{ fontWeight: 700, marginBottom: 12 }}>保存済みダンジョンを開く</p>
            <p style={{ fontSize: 12, marginBottom: 12 }}>現在の未保存の編集は置き換えられます。</p>
            {savedDungeons.length === 0 && <p>保存済みダンジョンはありません。</p>}
            {savedDungeons.map(saved => (
              <button key={saved.id} onClick={() => void handleLoad(saved.id)} disabled={loading}
                style={{ ...btnStyle, display: 'block', width: '100%', textAlign: 'left', marginBottom: 8 }}>
                {saved.name} ({saved.rooms.length}部屋 / {saved.connections.length}接続)
              </button>
            ))}
            <button onClick={() => setSavedDungeons(null)} style={{ ...btnStyle, marginTop: 12 }}>閉じる</button>
          </div>
        </div>
      )}
    </div>
    <PersistenceNotice state={persistence} inspect={() => void inspectLatest()} reload={() => void reloadLatest()} copy={() => void saveCopy()} />
    {latestPreview && <SavedDungeonPreview document={latestPreview} close={() => setLatestPreview(null)} />}
    </>
  );
}

const btnStyle: React.CSSProperties = {
  background: '#334155',
  border: '1px solid #475569',
  borderRadius: 4,
  color: 'white',
  padding: '4px 12px',
  cursor: 'pointer',
  fontSize: 13,
};
