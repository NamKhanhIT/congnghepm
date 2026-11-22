'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { formatDateTime } from '../lib/constants.mjs';

// Chuông thông báo trên thanh trên cùng: hiện số chưa đọc,
// bấm vào một thông báo sẽ mở thẳng tài nguyên đích (công việc / dự án / lời mời).
const POLL_MS = 30000;

const KIND_ICON = {
  taskAssigned: 'user-check',
  taskStatus: 'swap',
  taskReminder: 'bell-ring',
  taskDueSoon: 'hourglass',
  taskOverdue: 'seal-warn',
  attachmentAdded: 'clip',
  projectInvitation: 'mail',
  invitationAccepted: 'user-check',
  roleChanged: 'badge-check',
  projectTransfer: 'folder',
  comment: 'message',
  system: 'megaphone',
};

export default function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const data = await api.get('/notifications?pageSize=30');
      setItems(Array.isArray(data?.items) ? data.items : []);
      setUnread(Number(data?.unreadCount) || 0);
    } catch {
      // Không hiện thông báo lỗi: chuông là thành phần phụ, lỗi mạng không nên chặn giao diện.
    }
  }, []);

  // Nạp ngay khi mount rồi quét định kỳ để thông báo mới hiện kịp thời.
  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  // Đóng popover khi bấm ra ngoài hoặc nhấn Esc.
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const markAllRead = async () => {
    try {
      await api.post('/notifications/read', { ids: [] });
      await load();
    } catch {
      load();
    }
  };

  const markOneRead = async (id) => {
    setItems((current) => current.map((item) => (item.id === id ? { ...item, isRead: true } : item)));
    setUnread((count) => Math.max(0, count - 1));
    try {
      await api.post('/notifications/read', { ids: [id] });
    } catch {
      load();
    }
  };

  // Đường dẫn điều hướng tùy theo loại tài nguyên mà thông báo trỏ tới.
  const hrefFor = (item) => {
    if (item.targetKind === 'task' && item.targetId && item.projectId) {
      return `/du-an/${item.projectId}?task=${item.targetId}`;
    }
    if (item.targetKind === 'project' && item.targetId) return `/du-an/${item.targetId}`;
    if (item.targetKind === 'invitation') return '/tai-khoan?tab=loi-moi';
    if (item.projectId) return `/du-an/${item.projectId}`;
    return '/tong-quan';
  };

  const openItem = async (item) => {
    setOpen(false);
    if (!item.isRead) await markOneRead(item.id);
    router.push(hrefFor(item));
  };

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      await load();
      setLoading(false);
    }
  };

  return (
    <div className="bellwrap" ref={wrapRef}>
      <button
        type="button"
        className={`tbtn${open ? ' on' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread > 0 ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
        onClick={toggle}
      >
        <Icon name="bell" />
        {unread > 0 ? <span className="bell-dot" aria-hidden="true" /> : null}
      </button>

      {open ? (
        <div className="npop" role="dialog" aria-label="Danh sách thông báo">
          <div className="npop-h">
            <div className="strong">Thông báo{unread > 0 ? ` (${unread})` : ''}</div>
            <button type="button" className="btn btn-sm btn-g" onClick={markAllRead}>
              <Icon name="check" size="sm" /> Đánh dấu đã đọc
            </button>
          </div>

          <div className="npop-l">
            {loading && items.length === 0 ? <div className="npop-e">Đang tải thông báo…</div> : null}
            {!loading && items.length === 0 ? (
              <div className="npop-e">
                <div className="ei"><Icon name="bell" size="lg" /></div>
                <p>Bạn chưa có thông báo nào.</p>
              </div>
            ) : null}

            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`npop-i${item.isRead ? '' : ' unread'}`}
                onClick={() => openItem(item)}
              >
                <span className="ni"><Icon name={KIND_ICON[item.kind] ?? 'bell'} size="sm" /></span>
                <span className="grow">
                  <span className="nt" style={{ display: 'block' }}>{item.title}</span>
                  <span className="nb" style={{ display: 'block' }}>{item.body}</span>
                  <span className="nd" style={{ display: 'block' }}>
                    {formatDateTime(item.createdAt)}
                    {item.actorName ? ` · ${item.actorName}` : ''}
                  </span>
                </span>
                {item.isRead ? null : <span className="udot" aria-hidden="true" />}
              </button>
            ))}
          </div>

          <div className="npop-f">
            <button type="button" className="btn btn-sm btn-g" onClick={() => { setOpen(false); router.push('/thong-bao'); }}>
              Xem tất cả <Icon name="arrow-r" size="sm" />
            </button>
            <button type="button" className="btn btn-sm btn-g" onClick={() => { setOpen(false); router.push('/tai-khoan?tab=thong-bao'); }}>
              <Icon name="sliders" size="sm" /> Cấu hình
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
