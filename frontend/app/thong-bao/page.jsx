'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import Shell, { notifyNavChanged } from '../../components/Shell.jsx';
import { useSession } from '../../components/SessionProvider.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { EmptyLine } from '../../components/Bits.jsx';
import { formatDateTime } from '../../lib/constants.mjs';
import { relativeTime } from '../../lib/ui.mjs';

const KIND = {
  taskAssigned: { icon: 'user-check', label: 'Giao việc' },
  taskStatus: { icon: 'swap', label: 'Trạng thái' },
  taskReminder: { icon: 'bell-ring', label: 'Nhắc việc' },
  taskDueSoon: { icon: 'hourglass', label: 'Sắp đến hạn' },
  taskOverdue: { icon: 'seal-warn', label: 'Quá hạn' },
  attachmentAdded: { icon: 'clip', label: 'Minh chứng' },
  projectInvitation: { icon: 'mail', label: 'Lời mời' },
  invitationAccepted: { icon: 'user-check', label: 'Lời mời' },
  roleChanged: { icon: 'badge-check', label: 'Vai trò' },
  projectTransfer: { icon: 'folder', label: 'Dự án' },
};
const FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'unread', label: 'Chưa đọc' },
  { key: 'task', label: 'Công việc' },
  { key: 'reminder', label: 'Nhắc việc' },
  { key: 'project', label: 'Dự án & lời mời' },
];
const PAGE = 30;

function hrefFor(item) {
  if (item.targetKind === 'task' && item.targetId && item.projectId) return `/du-an/${item.projectId}?task=${item.targetId}`;
  if (item.targetKind === 'project' && item.targetId) return `/du-an/${item.targetId}`;
  if (item.targetKind === 'invitation') return '/tai-khoan?tab=loi-moi';
  if (item.projectId) return `/du-an/${item.projectId}`;
  return '/tong-quan';
}

function matches(item, filter) {
  if (filter === 'unread') return !item.isRead;
  if (filter === 'task') return ['taskAssigned', 'taskUnassigned', 'taskStatus', 'attachmentAdded'].includes(item.kind);
  if (filter === 'reminder') return ['taskReminder', 'taskDueSoon', 'taskOverdue'].includes(item.kind);
  if (filter === 'project') return ['projectInvitation', 'invitationAccepted', 'roleChanged', 'projectTransfer'].includes(item.kind);
  return true;
}

export default function NotificationsPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const { push } = useToast();
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [filter, setFilter] = useState('all');
  const [system, setSystem] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (nextPage = 1) => {
    setLoading(true);
    try {
      const data = await api.get(`/notifications?page=${nextPage}&pageSize=${PAGE}`);
      setItems((current) => (nextPage === 1 ? data.items : [...current, ...data.items]));
      setUnread(data.unreadCount ?? 0);
      setHasMore((data.items?.length ?? 0) === PAGE);
      setPage(nextPage);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { router.replace('/dang-nhap'); return; }
      push(err.message, 'err');
    } finally {
      setLoading(false);
    }
  }, [router, push]);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) { router.replace('/dang-nhap'); return; }
    load(1);
    api.get('/announcements/active').then((rows) => setSystem((rows ?? []).filter((r) => r.display !== 'banner'))).catch(() => {});
  }, [user, sessionLoading, load, router]);

  const markAll = async () => {
    try {
      await api.post('/notifications/read', { ids: [] });
      setItems((list) => list.map((n) => ({ ...n, isRead: true })));
      setUnread(0);
      notifyNavChanged();
    } catch (err) { push(err.message, 'err'); }
  };

  const open = async (item) => {
    if (!item.isRead) {
      try { await api.post('/notifications/read', { ids: [item.id] }); notifyNavChanged(); } catch { /* vẫn mở */ }
    }
    router.push(hrefFor(item));
  };

  const shown = items.filter((n) => matches(n, filter));

  return (
    <Shell crumbs={[{ label: 'Thông báo' }]} wide={false}>
      <div className="phead">
        <div>
          <h1 className="ptitle">Thông báo</h1>
          <p className="psub">{unread ? `${unread} thông báo chưa đọc.` : 'Bạn đã đọc hết thông báo.'} Bấm vào một dòng để mở đúng công việc hoặc dự án.</p>
        </div>
        <div className="pact">
          <button className="btn btn-sm" onClick={() => router.push('/tai-khoan?tab=thong-bao')}><Icon name="sliders" size="sm" /> Cấu hình</button>
          <button className="btn btn-sm" onClick={markAll} disabled={!unread}><Icon name="checks" size="sm" /> Đánh dấu đã đọc tất cả</button>
        </div>
      </div>

      {system.length ? (
        <section className="card">
          <div className="card-h"><div className="card-t"><Icon name="megaphone" /> Từ quản trị hệ thống</div></div>
          <div className="lst">
            {system.map((s) => (
              <div key={s.id} className="li nt-row">
                <span className={`nt-ic sev-${s.severity}`}><Icon name="megaphone" size="sm" /></span>
                <span className="c"><span className="ttl">{s.title}</span><span className="sub" style={{ display: 'block' }}>{s.body}</span></span>
                <span className="small muted">{relativeTime(s.startsAt)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="card">
        <div className="toolbar">
          <div className="seg seg-sm">
            {FILTERS.map((f) => (
              <button key={f.key} type="button" className={filter === f.key ? 'on' : ''} onClick={() => setFilter(f.key)}>
                {f.label}{f.key === 'unread' && unread ? <span className="cnt-i">{unread}</span> : null}
              </button>
            ))}
          </div>
        </div>
        {loading && items.length === 0 ? <div className="card-b col g8">{[0, 1, 2].map((i) => <div key={i} className="skel" style={{ height: 40 }} />)}</div> : null}
        {!loading && shown.length === 0 ? <EmptyLine icon="inbox" text="Không có thông báo nào trong mục này." /> : null}
        <div className="lst">
          {shown.map((item) => {
            const kind = KIND[item.kind] ?? { icon: 'bell', label: 'Khác' };
            return (
              <button key={item.id} type="button" className={`li nt-row click${item.isRead ? '' : ' unread'}`} onClick={() => open(item)}>
                <span className="nt-ic"><Icon name={kind.icon} size="sm" /></span>
                <span className="c">
                  <span className="ttl">{item.title}</span>
                  <span className="sub" style={{ display: 'block' }}>{item.body}</span>
                </span>
                <span className="nt-meta">
                  <span className="tagp">{kind.label}</span>
                  <span className="small muted" title={formatDateTime(item.createdAt)}>{relativeTime(item.createdAt)}{item.actorName ? ` · ${item.actorName}` : ''}</span>
                </span>
                {item.isRead ? <span className="udot off" /> : <span className="udot" aria-label="Chưa đọc" />}
              </button>
            );
          })}
        </div>
        {hasMore ? <div className="card-f"><button className="btn btn-sm" onClick={() => load(page + 1)} disabled={loading}>{loading ? 'Đang tải…' : 'Tải thêm'}</button></div> : null}
      </section>
    </Shell>
  );
}
