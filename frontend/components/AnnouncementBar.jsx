'use client';

import { useEffect, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { vnDate, vnTime } from '../lib/ui.mjs';

const KEY = 'qlda.dismissed-announcements';
const ICON = { info: 'info', warning: 'warn', maintenance: 'gear', critical: 'shield-warn' };
const LABEL = { info: 'Thông báo', warning: 'Cảnh báo', maintenance: 'Bảo trì', critical: 'Khẩn' };
// Loại nhẹ (info, bảo trì) được phép hiện thành một dòng chữ trong topbar.
const QUIET = new Set(['info', 'maintenance']);

function readDismissed() {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}

// Shell có thể dựng hai AnnouncementBar cùng lúc (banner + dòng trong topbar):
// dùng chung một lần tải trong vài giây để không gọi API hai lần.
let cache = null;
function loadActive() {
  if (cache && Date.now() - cache.at < 5000) return cache.promise;
  const promise = api.get('/announcements/active')
    .then((rows) => (rows ?? []).filter((r) => r.display !== 'bell'))
    .catch(() => []);
  cache = { at: Date.now(), promise };
  return promise;
}

/**
 * Thông báo hệ thống do quản trị viên đăng.
 * mode: 'all' — mọi loại dạng banner (trang có breadcrumb);
 *       'severe' — chỉ cảnh báo/khẩn dạng banner (trang không breadcrumb);
 *       'inline' — chỉ info/bảo trì, một dòng chữ đặt trong topbar.
 */
export default function AnnouncementBar({ preview = null, mode = 'all' }) {
  const [items, setItems] = useState(preview ? [preview] : []);
  const [dismissed, setDismissed] = useState([]);

  useEffect(() => {
    if (preview) { setItems([preview]); return; }
    setDismissed(readDismissed());
    let active = true;
    loadActive().then((rows) => { if (active) setItems(rows); });
    const sync = () => setDismissed(readDismissed());
    window.addEventListener('qlda:annc', sync);
    return () => { active = false; window.removeEventListener('qlda:annc', sync); };
  }, [preview]);

  const visible = items
    .filter((item) => preview || !item.dismissible || !dismissed.includes(item.id))
    .filter((item) => (mode === 'inline' ? QUIET.has(item.severity) : mode === 'severe' ? !QUIET.has(item.severity) : true));
  if (visible.length === 0) return null;

  const dismiss = (id) => {
    const next = [...dismissed, id];
    setDismissed(next);
    try { localStorage.setItem(KEY, JSON.stringify(next.slice(-50))); } catch { /* bỏ qua */ }
    // Báo cho bản còn lại (banner/inline) cùng ẩn.
    try { window.dispatchEvent(new Event('qlda:annc')); } catch { /* bỏ qua */ }
  };

  if (mode === 'inline') {
    const item = visible[0];
    return (
      <div className="annc-inline" role="status">
        <Icon name="info" size="sm" />
        <span className="annc-inline-t" title={`${item.title} — ${item.body}`}>
          {item.title}{item.body ? `. ${item.body}` : ''}
        </span>
        {item.dismissible && !preview ? (
          <button type="button" className="annc-x" onClick={() => dismiss(item.id)} aria-label="Ẩn thông báo"><Icon name="x" size="sm" /></button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="annc-stack">
      {visible.map((item) => (
        <div key={item.id ?? 'preview'} className={`annc annc-${item.severity}`} role={item.severity === 'critical' ? 'alert' : 'status'}>
          <Icon name={ICON[item.severity] ?? 'info'} size="sm" />
          <span className="annc-k">{LABEL[item.severity] ?? 'Thông báo'}</span>
          <span className="annc-t"><b>{item.title}</b> — {item.body}</span>
          {item.endsAt ? <span className="annc-w">đến {vnTime(item.endsAt)} {vnDate(item.endsAt, false)}</span> : null}
          {item.dismissible && !preview ? (
            <button type="button" className="annc-x" onClick={() => dismiss(item.id)} aria-label="Ẩn thông báo"><Icon name="x" size="sm" /></button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
