import type { EditingSnapshot, SaveStatus } from '../../application/persistence/editingSession';
import type { DungeonDocument } from '../../model/types';

const labels: Record<SaveStatus, string> = {
  clean: '保存済み', dirty: '未保存の編集あり', saving: '保存中…',
  failed: '保存失敗・編集を保持', conflict: '保存競合・編集を保持', deleted: '保存先が削除済み・編集を保持',
};
export function PersistenceNotice<T>({ state, inspect, reload, copy }: {
  state: EditingSnapshot<T>; inspect: () => void; reload: () => void; copy?: () => void;
}) {
  const blocked = state.status === 'conflict' || state.status === 'deleted';
  return <section aria-label="保存状態" style={{ background: '#fef3c7', color: '#1f2937', padding: '4px 12px' }}>
    <span role="status">{labels[state.status]}{state.status === 'saving' && state.dirty ? '（編集中の内容を保持）' : ''}</span>
    {state.error && <p role="alert">{state.error.message}</p>}
    {state.externalChange && !blocked && <p>別の画面で保存内容が変更されています。現在の編集は保持されています。保存時に競合を確認します。</p>}
    {(blocked || state.externalChange || state.status === 'failed') && <div>
      <button onClick={inspect}>最新の保存内容を確認</button>{' '}
      <button onClick={reload}>最新を再読込</button>{' '}
      {copy && <button onClick={copy}>編集を別ダンジョンとして保存</button>}
      <p>編集を保持したまま続けることもできます。再読込するまでは自動で上書きしません。必要に応じてエクスポートしてください。</p>
    </div>}
  </section>;
}

export function SavedDungeonPreview({ document, close }: { document: DungeonDocument; close: () => void }) {
  return <div role="dialog" aria-modal="true" aria-label="最新の保存内容" style={{ position: 'fixed', inset: '8%', zIndex: 50, overflow: 'auto', background: 'white', color: '#111827', padding: 24, border: '2px solid #64748b' }}>
    <h2>{document.name}</h2>
    <p>{document.rooms.length}部屋 / {document.connections.length}接続 / {document.entities.length} Entity</p>
    <ul>{document.rooms.map(room => <li key={room.id}>{room.information.number} {room.information.name}（{room.position.x}, {room.position.y} / {room.rotation}°）</li>)}</ul>
    <pre style={{ whiteSpace: 'pre-wrap' }}>{document.markdown}</pre>
    <button onClick={close}>確認を閉じて編集を保持</button>
  </div>;
}
