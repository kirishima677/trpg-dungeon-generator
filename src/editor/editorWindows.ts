const windows = new Map<string, Window>();

export function openEditorWindow(name: string, params: Record<string, string>, features: string): boolean {
  // Browsers do not provide a reliable close callback on a popup's WindowProxy.
  // Sweep on the next open without polling or dropping any live window.
  for (const [key, popup] of windows) {
    if (popup.closed) windows.delete(key);
  }
  const existing = windows.get(name);
  if (existing && !existing.closed) { existing.focus(); return true; }
  const url = new URL(window.location.href);
  url.search = new URLSearchParams(params).toString();
  const opened = window.open(url.toString(), name, features);
  if (!opened || opened === window) return false;
  windows.set(name, opened);
  opened.focus();
  return true;
}
