'use client';

// Mảnh giao diện nhỏ dùng lại nhiều nơi: trạng thái, ưu tiên, avatar, drawer, biểu đồ gọn.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon.jsx';
import { avatarClass, initials, statusMeta, priorityMeta } from '../lib/constants.mjs';

const STATUS_CLS = { todo: 'st-todo', doing: 'st-doing', review: 'st-review', done: 'st-done' };

export function StatusPill({ status }) {
  const meta = statusMeta(status);
  return <span className={`stp ${STATUS_CLS[status] ?? 'st-todo'}`}><i aria-hidden="true" />{meta.label}</span>;
}

export function PriorityBars({ priority, label = true }) {
  const meta = priorityMeta(priority);
  return (
    <span className="pri-w" title={`Ưu tiên ${meta.label.toLowerCase()}`}>
      <span className={`pbars p-${priority}`} aria-hidden="true"><i /><i /><i /></span>
      {label ? <span>{meta.label}</span> : <span className="sr">Ưu tiên {meta.label}</span>}
    </span>
  );
}

export function Avatar({ id, name, url, size = 'sm' }) {
  return (
    <span className={`av av-${size} ${avatarClass(id)}`} title={name}>
      {url ? <img src={url} alt="" className="av-img" /> : initials(name)}
    </span>
  );
}

export function AvatarStack({ people = [], max = 4 }) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <span className="avs">
      {shown.map((p) => <Avatar key={p.userId ?? p.id} id={p.userId ?? p.id} name={p.fullName ?? p.name} url={p.avatarUrl} />)}
      {rest > 0 ? <span className="av av-sm av-more">+{rest}</span> : null}
    </span>
  );
}

export function ProgressBar({ value, total, tone = '' }) {
  const percent = total ? Math.round((value / total) * 100) : 0;
  return (
    <span className="pbar-w">
      <span className={`prog ${tone}`} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <i style={{ width: `${percent}%` }} />
      </span>
      <span className="num small muted">{percent}%</span>
    </span>
  );
}

// Thanh xếp chồng 4 trạng thái kèm chú thích.
export function StatusStack({ counts, showLegend = true }) {
  const total = (counts.todo ?? 0) + (counts.doing ?? 0) + (counts.review ?? 0) + (counts.done ?? 0);
  const parts = [
    { key: 'todo', label: 'Chưa làm', cls: 's-todo' },
    { key: 'doing', label: 'Đang làm', cls: 's-doing' },
    { key: 'review', label: 'Chờ duyệt', cls: 's-review' },
    { key: 'done', label: 'Hoàn thành', cls: 's-done' },
  ];
  return (
    <div className="col g8">
      <div className="stk" aria-hidden="true">
        {total === 0 ? null : parts.map((p) => (counts[p.key] ? <i key={p.key} className={p.cls} style={{ width: `${(counts[p.key] / total) * 100}%` }} /> : null))}
      </div>
      {showLegend ? (
        <div className="legend">
          {parts.map((p) => (
            <span key={p.key}><i className={p.cls} />{p.label} <b className="num">{counts[p.key] ?? 0}</b></span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

// Biểu đồ cột nhỏ bằng SVG (không thư viện). Dùng cho số liệu theo tuần.
export function MiniBars({ data, valueKey, labelKey = 'label', height = 96, unit = '' }) {
  const max = Math.max(1, ...data.map((d) => d[valueKey] ?? 0));
  const w = 100 / Math.max(1, data.length);
  return (
    <div className="minibars">
      <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ height }} role="img"
        aria-label={data.map((d) => `${d[labelKey]}: ${d[valueKey]}${unit}`).join(', ')}>
        <line x1="0" x2="100" y1={height - 0.5} y2={height - 0.5} className="mb-axis" />
        {data.map((d, i) => {
          const h = ((d[valueKey] ?? 0) / max) * (height - 14);
          return <rect key={i} x={i * w + w * 0.27} width={w * 0.46} y={height - h - 1} height={Math.max(h, 0.5)} className="mb-bar" rx="0.6" />;
        })}
      </svg>
      <div className="mb-labels" style={{ gridTemplateColumns: `repeat(${data.length}, 1fr)` }}>
        {data.map((d, i) => <span key={i}><b className="num">{d[valueKey]}</b><em>{d[labelKey]}</em></span>)}
      </div>
    </div>
  );
}

// Drawer bên phải cho form tạo mới / chi tiết — không đẩy nội dung trang xuống.
export function Drawer({ open, title, subtitle, onClose, children, footer, width = 480 }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  if (!open || !mounted) return null;
  return createPortal((
    <div className="drawer-layer app" role="presentation">
      <div className="drawer-scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={title} style={{ '--dw': `${width}px` }}>
        <header className="drawer-h">
          <div className="grow">
            <div className="drawer-t">{title}</div>
            {subtitle ? <div className="small muted">{subtitle}</div> : null}
          </div>
          <button type="button" className="btn btn-g btn-ic btn-sm" onClick={onClose} aria-label="Đóng"><Icon name="x" /></button>
        </header>
        <div className="drawer-b">{children}</div>
        {footer ? <footer className="drawer-f">{footer}</footer> : null}
      </aside>
    </div>
  ), document.body);
}

// Trạng thái rỗng gọn: một dòng + một hành động.
export function EmptyLine({ icon = 'inbox', text, action }) {
  return (
    <div className="empty-line">
      <Icon name={icon} size="sm" />
      <span className="grow">{text}</span>
      {action}
    </div>
  );
}

export function SectionTitle({ children, aside, icon }) {
  return (
    <div className="sec-t">
      <h2>{icon ? <Icon name={icon} size="sm" /> : null}{children}</h2>
      {aside ? <div className="sec-a">{aside}</div> : null}
    </div>
  );
}
