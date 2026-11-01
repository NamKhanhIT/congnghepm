// Kênh thông báo giữa các trang và khung điều hướng.
// Khi danh sách không gian làm việc thay đổi (tạo mới), các thành phần khác
// cần biết để tải lại thay vì phải tải lại cả trang.

export const WORKSPACES_CHANGED = 'qlda:workspaces-changed';

export function notifyWorkspacesChanged() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(WORKSPACES_CHANGED));
}
