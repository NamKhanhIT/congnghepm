'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import Shell from '../../components/Shell.jsx';
import { useSession } from '../../components/SessionProvider.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { TASK_STATUSES, dueMeta, statusMeta } from '../../lib/constants.mjs';

const FILTER_ALL = '';

export default function MyTasksPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const { push } = useToast();

  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState(FILTER_ALL);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoadingData(true);
    setError('');
    try {
      const query = status ? `?status=${status}` : '';
      const reply = await api.get(`/my/tasks${query}`);
      setRows(reply.items ?? []);
      setTotal(reply.total ?? 0);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/dang-nhap');
        return;
      }
      setError(err.message || 'Không tải được danh sách công việc.');
    } finally {
      setLoadingData(false);
    }
  }, [router, status]);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) {
      router.replace('/dang-nhap');
      return;
    }
    load();
  }, [user, sessionLoading, load]);

  if (sessionLoading || loadingData) {
    return (
      <Shell crumbs={[{ label: 'Việc của tôi' }]}>
        <div className="col g16" aria-busy="true">
          <div className="skel" style={{ height: 30, width: 220 }} />
          <div className="card"><div className="card-b col g12"><div className="skel" /><div className="skel" style={{ width: '70%' }} /></div></div>
        </div>
      </Shell>
    );
  }

  const overdue = rows.filter((row) => dueMeta(row.task.dueAt).cls.includes('bad')).length;

  return (
    <Shell crumbs={[{ label: 'Việc của tôi' }]}>
      <div className="phead">
        <div>
          <h1 className="ptitle">Việc của tôi</h1>
          <p className="psub">Những công việc đang được giao cho bạn trên mọi dự án bạn tham gia.</p>
        </div>
        <div className="pact">
          <button className="btn" onClick={load}>
            <Icon name="refresh" size="sm" /> Tải lại
          </button>
        </div>
      </div>

      <div className="fbar">
        <div className="seg" role="group" aria-label="Lọc theo trạng thái">
          <button className={status === FILTER_ALL ? 'on' : ''} onClick={() => setStatus(FILTER_ALL)}>Tất cả</button>
          {TASK_STATUSES.map((item) => (
            <button key={item.value} className={status === item.value ? 'on' : ''} onClick={() => setStatus(item.value)}>
              {item.label}
            </button>
          ))}
        </div>
        <span className="fcount">{total} công việc{overdue > 0 ? ` · ${overdue} quá hạn` : ''}</span>
      </div>

      {error ? (
        <section className="card">
          <div className="statebox">
            <div className="ei"><Icon name="alert" size="lg" /></div>
            <h3>Không tải được danh sách</h3>
            <p>{error}</p>
            <button className="btn btn-p" onClick={load}>Thử lại</button>
          </div>
        </section>
      ) : null}

      {!error ? (
        <section className="card card-flush">
          {rows.length === 0 ? (
            <div className="statebox">
              <div className="ei"><Icon name="inbox" size="lg" /></div>
              <h3>{status === FILTER_ALL ? 'Bạn chưa được giao việc nào' : 'Không có công việc khớp bộ lọc'}</h3>
              <p>
                {status === FILTER_ALL
                  ? 'Khi trưởng dự án phân công việc cho bạn, danh sách sẽ hiển thị ở đây.'
                  : 'Thử đổi trạng thái ở bộ lọc phía trên để xem thêm kết quả.'}
              </p>
              {status === FILTER_ALL ? <Link className="btn btn-p" href="/du-an">Xem dự án</Link> : null}
            </div>
          ) : (
            <div className="slist">
              {rows.map((row) => {
                const task = row.task;
                const meta = statusMeta(task.status);
                const due = dueMeta(task.dueAt);
                return (
                  <div key={task.id} className={`myrow${task.status === 'done' ? ' done' : ''}`}>
                    <span className={`badge ${meta.badge}`}><Icon name={meta.icon} size="sm" /> {meta.label}</span>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="ttl ell">{task.title}</div>
                      <div className="meta">
                        <span className="mono">{task.code}</span>
                        <span>·</span>
                        <Link href={`/du-an/${task.projectId}`} className="ell">{row.projectName}</Link>
                        <span>·</span>
                        <span className={due.cls}><Icon name={due.icon} size="sm" /> {due.text}</span>
                      </div>
                    </div>
                    <div className="row g8">
                      <Link className="btn btn-sm" href={`/du-an/${task.projectId}`}>Mở</Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}
    </Shell>
  );
}
