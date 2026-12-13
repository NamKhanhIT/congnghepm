'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import Shell, { notifyNavChanged } from '../../components/Shell.jsx';
import { useSession } from '../../components/SessionProvider.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { FilterTabs, ListBody, Pagination, SearchBox } from '../../components/ListKit.jsx';
import { useListQuery } from '../../lib/list-query.mjs';
import { formatDateTime } from '../../lib/constants.mjs';
import { relativeTime } from '../../lib/ui.mjs';

const KIND = {
  taskAssigned: { icon: 'user-check', label: 'Giao việc' },
  taskUnassigned: { icon: 'user-x', label: 'Gỡ giao việc' },
  taskStatus: { icon: 'swap', label: 'Trạng thái' },
  taskReminder: { icon: 'bell-ring', label: 'Nhắc việc' },
  taskDueSoon: { icon: 'hourglass', label: 'Sắp đến hạn' },
  taskOverdue: { icon: 'seal-warn', label: 'Quá hạn' },
  attachmentAdded: { icon: 'clip', label: 'Minh chứng' },
  commitLinked: { icon: 'git-commit', label: 'Commit GitHub' },
  projectInvitation: { icon: 'mail', label: 'Lời mời' },
  invitationAccepted: { icon: 'user-check', label: 'Lời mời' },
  roleChanged: { icon: 'badge-check', label: 'Vai trò' },
  projectTransfer: { icon: 'folder', label: 'Dự án' },
  projectUpdated: { icon: 'folder', label: 'Dự án' },
};

const FILTERS = [
  { key: 'all', label: 'Tất cả' },
  { key: 'unread', label: 'Chưa đọc' },
  { key: 'task', label: 'Công việc' },
  { key: 'reminder', label: 'Nhắc việc' },
  { key: 'project', label: 'Dự án & lời mời' },
];

function hrefFor(item) {
  if (item.targetKind === 'task' && item.targetId && item.projectId) return `/du-an/${item.projectId}?task=${item.targetId}`;
  if (item.targetKind === 'project' && item.targetId) return `/du-an/${item.targetId}`;
  if (item.targetKind === 'invitation') return '/tai-khoan?tab=loi-moi';
  if (item.projectId) return `/du-an/${item.projectId}`;
  return '/tong-quan';
}

export default function NotificationsPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const { push } = useToast();
  const [system, setSystem] = useState([]);
  const list = useListQuery('/notifications', { pageSize: 20, enabled: Boolean(user) });
  const { data, loading, error, state } = list;
  const items = data?.items ?? [];
  const unread = data?.unreadCount ?? 0;

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) { router.replace('/dang-nhap'); return; }
    api.get('/announcements/active').then((rows) => setSystem((rows ?? []).filter((r) => r.display !== 'banner'))).catch(() => {});
  }, [user, sessionLoading, router]);

  useEffect(() => {
    if (error && /đăng nhập/i.test(error)) router.replace('/dang-nhap');
  }, [error, router]);

  const markAll = async () => {
    try {
      await api.post('/notifications/read', { ids: [] });
      notifyNavChanged();
      list.reload();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { router.replace('/dang-nhap'); return; }
      push(err.message, 'err');
    }
  };

  const open = async (item) => {
    if (!item.isRead) {
      try { await api.post('/notifications/read', { ids: [item.id] }); notifyNavChanged(); } catch { /* vẫn mở */ }
    }
    router.push(hrefFor(item));
  };

  const emptyText = state.q.trim()
    ? `Không có thông báo nào khớp “${state.q.trim()}”.`
    : state.filter === 'unread' ? 'Bạn đã đọc hết thông báo.' : 'Chưa có thông báo nào trong mục này.';

  return (
    <Shell crumbs={[{ label: 'Thông báo' }]}>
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
          <ul className="nt-list">
            {system.map((s) => (
              <li key={s.id}>
                <div className="nt-item" style={{ cursor: 'default' }}>
                  <span className="nt-ic"><Icon name="megaphone" size="sm" /></span>
                  <span className="nt-main"><span className="nt-t">{s.title}</span><span className="nt-b">{s.body}</span></span>
                  <span className="nt-kind">Hệ thống</span>
                  <span className="nt-when">{relativeTime(s.startsAt)}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card card-flush">
        <div className="lk-bar">
          <SearchBox value={list.term} onChange={list.setTerm} placeholder="Tìm trong tiêu đề hoặc nội dung" />
          <FilterTabs items={FILTERS} value={state.filter} onChange={list.setFilter} counts={data?.counts} label="Lọc thông báo" />
        </div>

        <ListBody loading={loading} error={error} empty={items.length === 0} emptyText={emptyText} onRetry={list.reload}>
          <ul className="nt-list">
            {items.map((item) => {
              const kind = KIND[item.kind] ?? { icon: 'bell', label: 'Khác' };
              return (
                <li key={item.id}>
                  <button type="button" className={`nt-item${item.isRead ? '' : ' unread'}`} onClick={() => open(item)}>
                    <span className="nt-ic"><Icon name={kind.icon} size="sm" /></span>
                    <span className="nt-main">
                      <span className="nt-t">{item.title}</span>
                      <span className="nt-b">{item.body}</span>
                    </span>
                    <span className="nt-kind">{kind.label}{item.isRead ? '' : <span className="sr">, chưa đọc</span>}</span>
                    <span className="nt-when" title={formatDateTime(item.createdAt)}>
                      <b>{relativeTime(item.createdAt)}</b>
                      {item.actorName ?? ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </ListBody>

        <Pagination
          page={data?.page ?? state.page}
          pageSize={data?.pageSize ?? state.pageSize}
          total={data?.total ?? 0}
          totalPages={data?.totalPages ?? 1}
          onPage={list.setPage}
          onPageSize={list.setPageSize}
        />
      </section>
    </Shell>
  );
}
