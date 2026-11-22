'use client';

import { Icon } from './Icon.jsx';

export function HealthTag({ state }) {
  const map = {
    healthy: ['b-ok', 'check-c', 'Bình thường'],
    degraded: ['b-warn', 'warn', 'Suy giảm'],
    unhealthy: ['b-bad', 'shield-warn', 'Lỗi'],
    info: ['b-neu', 'info', 'Chưa cấu hình'],
  };
  const [cls, icon, label] = map[state] ?? map.info;
  return <span className={`badge ${cls}`}><Icon name={icon} size="sm" /> {label}</span>;
}

export function UserState({ row }) {
  if (!row.isActive) return <span className="badge b-bad"><Icon name="lock" size="sm" /> Đã khoá</span>;
  if (row.temporarilyLocked) return <span className="badge b-warn"><Icon name="clock" size="sm" /> Khoá tạm</span>;
  return <span className="badge b-ok">Hoạt động</span>;
}

// Hộp hiển thị mật khẩu tạm — chỉ hiện một lần, có nút sao chép.
export function SecretBox({ label = 'Mật khẩu tạm', value, onCopied }) {
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); onCopied?.(); } catch { /* trình duyệt chặn clipboard */ }
  };
  return (
    <div className="secret">
      <div className="small muted">{label} — chỉ hiện một lần, hãy gửi cho người dùng qua kênh riêng.</div>
      <div className="secret-v"><code>{value}</code><button type="button" className="btn btn-sm" onClick={copy}><Icon name="copy" size="sm" /> Sao chép</button></div>
      <div className="small muted">Người dùng phải đặt mật khẩu mới ở lần đăng nhập đầu tiên.</div>
    </div>
  );
}

export function Confirm({ open, title, body, confirmLabel = 'Xác nhận', danger = false, typed, onConfirm, onClose, busy }) {
  if (!open) return null;
  return (
    <div className="ov center" onClick={onClose}>
      <div className="modal" role="alertdialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-h"><div className="modal-t">{title}</div></div>
        <div className="modal-b col g12">{body}</div>
        <div className="modal-f row g8" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Huỷ</button>
          <button type="button" className={`btn ${danger ? 'btn-d' : 'btn-p'}`} disabled={busy || (typed && !typed.ok)} onClick={onConfirm}>{busy ? 'Đang xử lý…' : confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
