// Sự kiện dùng chung

export const WORKSPACES_CHANGED = 'qlda:workspaces-changed';

export function notifyWorkspacesChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(WORKSPACES_CHANGED));
}
