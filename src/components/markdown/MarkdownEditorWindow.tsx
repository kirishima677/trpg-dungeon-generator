import React, { useEffect, useMemo, useRef, useState } from 'react';
import { dungeonRepository } from '../../repository/dungeonRepository';
import { createEditingSession, type SaveStatus } from '../../application/persistence/editingSession';
import { DungeonPersistenceError } from '../../repository/dungeonPersistence';
import type { DungeonDocument } from '../../model/types';
import { PersistenceNotice, SavedDungeonPreview } from '../editor/PersistenceNotice';
import { useDungeonChanges, useUnsavedChanges } from '../editor/useDungeonChanges';
import { renderMarkdownToHtml } from '../../editor/markdown/markdownRender';
import { MarkdownEasyMDE } from './MarkdownEasyMDE';
import './markdownEditorWindow.css';

type ViewMode = 'edit' | 'preview' | 'split';
const PRINT_BLOB_URL_REVOKE_TIMEOUT_MS = 60_000;
const PRINT_WINDOW_READY_TIMEOUT_MS = 5_000;

function statusLabel(status: SaveStatus): string {
  switch (status) {
    case 'clean':
      return 'Saved';
    case 'saving':
      return 'Saving...';
    case 'dirty':
      return 'Unsaved changes';
    case 'failed':
      return 'Save failed';
    case 'conflict':
      return 'Conflict — edits retained';
    case 'deleted':
      return 'Deleted — edits retained';
  }
}

function sanitizeFilename(name: string): string {
  const trimmed = name.trim();
  const fallback = trimmed.length > 0 ? trimmed : 'dungeon';
  return fallback.replace(/[\\/:*?"<>|]/g, '_');
}

function escapeHtmlAttribute(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&#39;');
}

function normalizePrintLang(lang: string): string {
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(lang)) {
    return 'en';
  }

  try {
    const [canonical] = Intl.getCanonicalLocales(lang);
    if (canonical) {
      return canonical;
    }
  } catch {
    return 'en';
  }

  return lang;
}

function buildPrintDocumentHtml(title: string, bodyHtml: string, lang: string): string {
  const escapedTitle = escapeHtmlAttribute(title);
  const escapedLang = escapeHtmlAttribute(normalizePrintLang(lang));

  return `<!doctype html>
<html lang="${escapedLang}">
<head>
  <meta charset="utf-8" />
  <title>${escapedTitle}</title>
  <style>
    @page { size: A4; margin: 18mm; }
    html, body { margin: 0; padding: 0; color: #111827; }
    body {
      font-family: system-ui, -apple-system, "Segoe UI", "Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic", "Meiryo", "Noto Sans JP", sans-serif;
      line-height: 1.7;
      word-break: break-word;
    }
    h1, h2, h3, h4, h5, h6 {
      break-after: avoid-page;
      page-break-after: avoid;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    pre, table {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    img {
      max-width: 100%;
      height: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
  </style>
</head>
<body>${bodyHtml}</body>
</html>`;
}

export function MarkdownEditorWindow() {
  const importFileRef = useRef<HTMLInputElement | null>(null);
  const targetRef = useRef<string | null>(null);
  const [session] = useState(() => createEditingSession('', null, async (draft, revision) => {
    if (!targetRef.current || !revision) throw new DungeonPersistenceError('not-found');
    const saved = await dungeonRepository.saveMarkdown(targetRef.current, draft, new Date().toISOString(), revision);
    return { draft: saved.document.markdown, revision: saved.revision };
  }));
  const editing = React.useSyncExternalStore(session.subscribe, session.getSnapshot);
  const markdown = editing.draft;
  const saveStatus = editing.status;
  useUnsavedChanges(editing.dirty || saveStatus === 'saving');
  const setMarkdown = React.useCallback((value: string) => session.edit(value), [session]);
  const [latestPreview, setLatestPreview] = useState<DungeonDocument | null>(null);

  const [dungeonId, setDungeonId] = useState<string | null>(null);
  const [dungeonName, setDungeonName] = useState('');
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [mode, setMode] = useState<ViewMode>('edit');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const previewHtml = useMemo(() => renderMarkdownToHtml(markdown), [markdown]);
  const logPdfExport = (...args: unknown[]) => {
    if (import.meta.env.DEV) {
      console.log(...args);
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('dungeonId');
    if (!id) {
      setLoadError('dungeonId is required');
      setLoading(false);
      return;
    }

    setDungeonId(id);
    targetRef.current = id;
    const lifecycle = new AbortController();

    void (async () => {
      try {
        const saved = await dungeonRepository.loadVersioned(id);
        if (lifecycle.signal.aborted) return;
        const dungeon = saved?.document;
        if (!dungeon) {
          setLoadError('Dungeon not found');
          return;
        }
        setDungeonName(dungeon.name);
        session.open(dungeon.markdown, saved.revision);
      } catch {
        if (!lifecycle.signal.aborted) setLoadError('Failed to load dungeon');
      } finally {
        if (!lifecycle.signal.aborted) setLoading(false);
      }
    })();
    return () => { lifecycle.abort(); };
  }, [session]);

  const flashMessage = React.useCallback((message: string) => {
    setActionMessage(message);
    window.setTimeout(() => setActionMessage(null), 2500);
  }, []);

  const saveMarkdown = React.useCallback(async () => {
    if (!dungeonId) return;
    try { await session.save(); }
    catch { /* Persistent conflict/error state retains the local text. */ }
  }, [dungeonId, session]);

  useEffect(() => {
    if (loading || !dungeonId || !editing.dirty || editing.status !== 'dirty') return;
    const timer = window.setTimeout(() => { void saveMarkdown(); }, 1000);
    return () => window.clearTimeout(timer);
  }, [dungeonId, loading, markdown, editing.dirty, editing.status, saveMarkdown]);

  const inspectChange = React.useCallback(async () => {
    if (!targetRef.current) return;
    const before = session.getSnapshot();
    const latest = await dungeonRepository.loadVersioned(targetRef.current);
    if (session.getSnapshot().epoch === before.epoch && session.getSnapshot().revision === before.revision) {
      session.observeRevision(latest?.revision ?? null);
    }
  }, [session]);
  useDungeonChanges(dungeonId, inspectChange);

  const inspectLatest = async () => {
    if (!dungeonId) return;
    try {
      const latest = await dungeonRepository.loadVersioned(dungeonId);
      if (!latest) { flashMessage('保存先は削除されています。Export Markdownで現在の編集を保存できます。'); return; }
      setLatestPreview(latest.document);
    } catch { flashMessage('最新の保存内容を取得できませんでした。編集は保持されています。'); }
  };
  const reloadLatest = async () => {
    if (!dungeonId) return;
    const before = session.getSnapshot();
    if (before.dirty && !window.confirm('現在の未保存の本文を破棄して、最新の保存内容を読み込みますか？')) return;
    try {
      const latest = await dungeonRepository.loadVersioned(dungeonId);
      const current = session.getSnapshot();
      if (current.epoch !== before.epoch || current.draft !== before.draft) { flashMessage('読込中に編集されたため、現在の編集を保持しました。'); return; }
      if (!latest) { flashMessage('保存先は削除されています。Export Markdownで現在の編集を保存してください。'); return; }
      session.open(latest.document.markdown, latest.revision);
      setDungeonName(latest.document.name);
      setLatestPreview(null);
    } catch { flashMessage('再読込に失敗しました。編集は保持されています。'); }
  };

  const handleExportMarkdown = () => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sanitizeFilename(dungeonName)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportMarkdown = () => {
    importFileRef.current?.click();
  };

  const handleImportFileChange = React.useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setMarkdown(text);
      flashMessage('Imported markdown');
    } catch {
      flashMessage('Import failed');
    } finally {
      if (importFileRef.current) {
        importFileRef.current.value = '';
      }
    }
  }, [flashMessage, setMarkdown]);

  const handlePrint = async () => {
    const lang = document.documentElement.lang || navigator.language || 'en';
    const printHtml = buildPrintDocumentHtml(dungeonName, previewHtml, lang);
    logPdfExport('PDF export: markdown length', markdown.length);
    logPdfExport('PDF export: print document HTML length', printHtml.length);

    const blob = new Blob([printHtml], { type: 'text/html;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const printWindow = window.open(blobUrl, '_blank');
    logPdfExport('PDF export: window opened', printWindow);
    if (!printWindow) {
      URL.revokeObjectURL(blobUrl);
      flashMessage('Could not open print window. Please allow popups.');
      return;
    }
    if (printWindow === window) {
      URL.revokeObjectURL(blobUrl);
      flashMessage('Could not open print window. Please allow popups.');
      return;
    }
    try {
      printWindow.opener = null;
    } catch {
      // ignore if browser blocks assigning opener
    }
    logPdfExport('PDF export: print window opened with content');

    let blobUrlRevoked = false;
    const revokeBlobUrl = () => {
      if (blobUrlRevoked) return;
      blobUrlRevoked = true;
      URL.revokeObjectURL(blobUrl);
    };

    const closeWindow = () => {
      if (!printWindow.closed && printWindow !== window) {
        printWindow.close();
      }
    };

    const fallbackRevokeTimer = window.setTimeout(revokeBlobUrl, PRINT_BLOB_URL_REVOKE_TIMEOUT_MS);
    const handleAfterPrint = () => {
      window.clearTimeout(fallbackRevokeTimer);
      closeWindow();
      revokeBlobUrl();
    };
    printWindow.addEventListener('afterprint', handleAfterPrint, { once: true });
    printWindow.addEventListener('pagehide', revokeBlobUrl, { once: true });

    const waitForReady = new Promise<void>((resolve) => {
      let settled = false;
      let readyTimeout: number | null = null;
      let loadListenerAttached = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        if (readyTimeout !== null) {
          window.clearTimeout(readyTimeout);
        }
        if (loadListenerAttached) {
          printWindow.removeEventListener('load', loadHandler);
        }
        resolve();
      };
      const loadHandler = () => {
        settle();
      };
      readyTimeout = window.setTimeout(() => {
        settle();
      }, PRINT_WINDOW_READY_TIMEOUT_MS);

      if (printWindow.document.readyState === 'complete') {
        settle();
        return;
      }

      loadListenerAttached = true;
      printWindow.addEventListener('load', loadHandler, { once: true });

      const readyStateAfterListener = String(printWindow.document.readyState);
      if (readyStateAfterListener === 'complete') {
        settle();
      }
    });

    await waitForReady;

    if ('fonts' in printWindow.document) {
      try {
        await printWindow.document.fonts.ready;
      } catch {
        // ignore font readiness errors and continue to print
      }
    }
    logPdfExport('PDF export: fonts ready');

    if (printWindow.closed) {
      window.clearTimeout(fallbackRevokeTimer);
      revokeBlobUrl();
      return;
    }
    printWindow.focus();
    logPdfExport('PDF export: calling print');
    printWindow.print();
  };

  if (loading) {
    return <div className="markdown-window-loading">Loading...</div>;
  }

  if (loadError) {
    return <div className="markdown-window-loading">{loadError}</div>;
  }

  return (
    <div className="markdown-window">
      <header className="markdown-window-header">{dungeonName}</header>
      <div className="markdown-window-divider" />

      <div className="markdown-window-controls">
        <button onClick={() => void saveMarkdown()} disabled={saveStatus === 'saving' || saveStatus === 'conflict' || saveStatus === 'deleted'}>Save</button>
        <button onClick={handleImportMarkdown}>Import Markdown</button>
        <button onClick={handleExportMarkdown}>Export Markdown</button>
        <button onClick={() => { void handlePrint().catch(() => flashMessage('印刷の準備に失敗しました。')); }}>Export PDF</button>

        <span className="markdown-window-spacer" />

        <button onClick={() => setMode('edit')} disabled={mode === 'edit'}>Edit</button>
        <button onClick={() => setMode('preview')} disabled={mode === 'preview'}>Preview</button>
        <button onClick={() => setMode('split')} disabled={mode === 'split'}>Split</button>

        <span className={`markdown-window-status markdown-window-status--${saveStatus}`}>
          {statusLabel(saveStatus)}
        </span>
        {actionMessage && <span className="markdown-window-message">{actionMessage}</span>}
      </div>

      <PersistenceNotice state={editing} inspect={() => void inspectLatest()} reload={() => void reloadLatest()} />
      {latestPreview && <SavedDungeonPreview document={latestPreview} close={() => setLatestPreview(null)} />}
      <div className="markdown-window-divider" />

      <div className={`markdown-window-main markdown-window-main--${mode}`}>
        {mode !== 'preview' && (
          <section className="markdown-window-pane markdown-window-pane--editor">
            <MarkdownEasyMDE value={markdown} onChange={setMarkdown} />
          </section>
        )}

        {mode !== 'edit' && (
          <section className="markdown-window-pane markdown-window-pane--preview">
            <div
              className="markdown-preview-body markdown-body"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </section>
        )}
      </div>

      <input
        ref={importFileRef}
        type="file"
        accept=".md,text/markdown,text/plain"
        style={{ display: 'none' }}
        onChange={event => void handleImportFileChange(event)}
      />
    </div>
  );
}
