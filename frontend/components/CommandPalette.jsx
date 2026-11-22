'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';

// Bảng lệnh (Ctrl/⌘+K): chuyển trang, mở dự án, tạo công việc trong một dự án.
// Bỏ dấu tiếng Việt khi so khớp để gõ "viec cua toi" vẫn ra "Việc của tôi".
function fold(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}

export default function CommandPalette({ mode = 'all', nav, isAdmin, onClose }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, []);

  const items = useMemo(() => {
    const projects = nav?.projects ?? [];
    if (mode === 'create') {
      return projects.map((p) => ({
        id: 'c' + p.id, group: 'Tạo công việc trong dự án', icon: 'plus', label: p.name, hint: p.code,
        href: `/du-an/${p.id}?tab=board&new=1`,
      }));
    }
    const pages = [
      { id: 'p1', icon: 'squares', label: 'Tổng quan', hint: 'G rồi T', href: '/tong-quan' },
      { id: 'p2', icon: 'list-checks', label: 'Việc của tôi', hint: 'G rồi M', href: '/viec-cua-toi' },
      { id: 'p3', icon: 'folder', label: 'Tất cả dự án', hint: 'G rồi D', href: '/du-an' },
      { id: 'p4', icon: 'inbox', label: 'Thông báo', hint: 'G rồi N', href: '/thong-bao' },
      { id: 'p5', icon: 'user', label: 'Hồ sơ cá nhân', href: '/tai-khoan' },
      { id: 'p6', icon: 'lock-key', label: 'Bảo mật & đổi mật khẩu', href: '/tai-khoan?tab=bao-mat' },
      nav?.isManagerAnywhere ? { id: 'p7', icon: 'seal-warn', label: 'Chờ tôi duyệt', href: '/viec-cua-toi?view=review' } : null,
      isAdmin ? { id: 'p8', icon: 'shield', label: 'Quản trị hệ thống', href: '/quan-tri' } : null,
    ].filter(Boolean).map((x) => ({ ...x, group: 'Trang' }));
    const projectItems = projects.map((p) => ({
      id: 'r' + p.id, group: 'Dự án', icon: 'folder', label: p.name, hint: p.code, href: `/du-an/${p.id}`,
      extra: p.activeSprint ? p.activeSprint.name : '',
    }));
    const workspaceItems = (nav?.workspaces ?? []).map((w) => ({
      id: 'w' + w.id, group: 'Không gian', icon: 'buildings', label: w.name, href: `/khong-gian/${w.id}`,
    }));
    const actions = projects.map((p) => ({
      id: 'a' + p.id, group: 'Hành động', icon: 'plus', label: `Tạo công việc trong ${p.name}`, hint: p.code,
      href: `/du-an/${p.id}?tab=board&new=1`,
    }));
    return [...pages, ...projectItems, ...workspaceItems, ...actions];
  }, [mode, nav, isAdmin]);

  const filtered = useMemo(() => {
    const q = fold(query.trim());
    const list = q ? items.filter((it) => fold(`${it.label} ${it.hint ?? ''} ${it.extra ?? ''}`).includes(q)) : items.filter((it) => it.group !== 'Hành động' || mode === 'create');
    return list.slice(0, 40);
  }, [items, query, mode]);

  useEffect(() => { setIndex(0); }, [query]);

  const go = (item) => {
    if (!item) return;
    onClose();
    router.push(item.href);
  };

  const onKey = (event) => {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); setIndex((i) => Math.min(filtered.length - 1, i + 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setIndex((i) => Math.max(0, i - 1)); }
    else if (event.key === 'Enter') { event.preventDefault(); go(filtered[index]); }
  };

  let lastGroup = '';
  return (
    <div className="cmdk-layer" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Bảng lệnh">
        <div className="cmdk-in">
          <Icon name="search" size="sm" />
          <input ref={inputRef} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onKey}
            placeholder={mode === 'create' ? 'Chọn dự án để tạo công việc…' : 'Gõ tên trang, dự án hoặc lệnh…'}
            aria-label="Tìm kiếm" role="combobox" aria-expanded="true" aria-controls="cmdk-list" />
          <kbd>Esc</kbd>
        </div>
        <div className="cmdk-l" id="cmdk-list" role="listbox">
          {filtered.length === 0 ? <div className="cmdk-e">Không tìm thấy “{query}”.</div> : null}
          {filtered.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <div key={item.id}>
                {header ? <div className="cmdk-g">{header}</div> : null}
                <button type="button" role="option" aria-selected={i === index} className={`cmdk-i${i === index ? ' on' : ''}`}
                  onMouseEnter={() => setIndex(i)} onClick={() => go(item)}>
                  <Icon name={item.icon === 'buildings' ? 'building' : item.icon} size="sm" />
                  <span className="grow ell">{item.label}</span>
                  {item.extra ? <span className="small muted">{item.extra}</span> : null}
                  {item.hint ? <span className="cmdk-h">{item.hint}</span> : null}
                </button>
              </div>
            );
          })}
        </div>
        <div className="cmdk-f"><span><kbd>↑</kbd><kbd>↓</kbd> chọn</span><span><kbd>Enter</kbd> mở</span><span><kbd>Ctrl</kbd><kbd>[</kbd> thu gọn thanh bên</span></div>
      </div>
    </div>
  );
}
