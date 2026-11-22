'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import Shell from '../../components/Shell.jsx';
import { useSession } from '../../components/SessionProvider.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { EmptyLine, PriorityBars, StatusPill } from '../../components/Bits.jsx';
import { allowedTransitions, formatDateTime, statusMeta, TASK_STATUSES } from '../../lib/constants.mjs';
import { DUE_BUCKETS, dueBucket, dueText, relativeTime } from '../../lib/ui.mjs';

const STATUS_FILTERS = [{ value: 'open', label: 'Đang mở' }, ...TASK_STATUSES, { value: 'all', label: 'Tất cả' }];
const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };
// ?due= từ Tổng quan: đặt sẵn bộ lọc nhóm hạn.
const DUE_FILTERS = { late: 'Trễ hạn', today: 'Hôm nay', week: '7 ngày tới' };

export default function MyTasksPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const { push } = useToast();

  const [view, setView] = useState('mine');
  const [tasks, setTasks] = useState([]);
  const [queue, setQueue] = useState([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('open');
  const [project, setProject] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('due');
  const [due, setDue] = useState('');
  const [selected, setSelected] = useState(null);
  const [busyId, setBusyId] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'review') setView('review');
    const wantedDue = params.get('due');
    if (DUE_FILTERS[wantedDue]) setDue(wantedDue);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [my, review] = await Promise.all([
        api.get('/my/tasks?pageSize=100'),
        api.get('/me/review-queue').catch(() => []),
      ]);
      setTasks((my?.items ?? []).map((row) => ({ ...row.task, projectCode: row.projectCode, projectName: row.projectName })));
      setQueue(review ?? []);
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
    load();
  }, [user, sessionLoading, load, router]);

  const switchView = (next) => {
    setView(next);
    setSelected(null);
    const url = next === 'review' ? '/viec-cua-toi?view=review' : '/viec-cua-toi';
    window.history.replaceState(null, '', url);
  };

  const projects = useMemo(() => {
    const map = new Map();
    for (const t of tasks) map.set(t.projectId, { id: t.projectId, code: t.projectCode, name: t.projectName });
    return [...map.values()];
  }, [tasks]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tasks
      .filter((t) => (status === 'all' ? true : status === 'open' ? t.status !== 'done' : t.status === status))
      .filter((t) => !project || t.projectId === project)
      .filter((t) => !due || dueBucket(t) === due)
      .filter((t) => !q || t.title.toLowerCase().includes(q) || t.code.toLowerCase().includes(q))
      .sort((a, b) => {
        if (sort === 'priority') return (PRIORITY_ORDER[a.priority] ?? 1) - (PRIORITY_ORDER[b.priority] ?? 1);
        if (sort === 'updated') return new Date(b.updatedAt) - new Date(a.updatedAt);
        const da = a.dueAt ? new Date(a.dueAt).getTime() : Infinity;
        const db = b.dueAt ? new Date(b.dueAt).getTime() : Infinity;
        return da - db;
      });
  }, [tasks, status, project, query, sort, due]);

  const groups = useMemo(() => {
    const list = [...DUE_BUCKETS, { key: 'done', label: 'Đã hoàn thành' }].map((b) => ({ ...b, items: [] }));
    for (const t of filtered) list.find((g) => g.key === dueBucket(t))?.items.push(t);
    return list.filter((g) => g.items.length);
  }, [filtered]);

  const counts = useMemo(() => ({
    late: tasks.filter((t) => dueBucket(t) === 'late').length,
    open: tasks.filter((t) => t.status !== 'done').length,
  }), [tasks]);

  const changeStatus = async (task, next) => {
    setBusyId(task.id);
    try {
      const updated = await api.post(`/tasks/${task.id}/status`, { status: next, version: task.version });
      setTasks((list) => list.map((t) => (t.id === task.id ? { ...t, ...updated, projectCode: t.projectCode, projectName: t.projectName } : t)));
      push(`Đã chuyển ${task.code} sang “${statusMeta(next).label}”.`, 'ok');
    } catch (err) {
      push(err.message, 'err');
      load();
    } finally {
      setBusyId(null);
    }
  };

  const detail = tasks.find((t) => t.id === selected) ?? null;

  return (
    <Shell crumbs={[{ label: 'Việc của tôi' }]}>
      <div className="phead">
        <div>
          <h1 className="ptitle">{view === 'review' ? 'Chờ tôi duyệt' : 'Việc của tôi'}</h1>
          <p className="psub">
            {view === 'review'
              ? 'Công việc thành viên đã gửi “Chờ duyệt” trong các dự án bạn là trưởng dự án. Nghiệm thu hoặc trả lại ngay trên bảng của dự án.'
              : `${counts.open} việc đang mở${counts.late ? ` · ${counts.late} trễ hạn` : ''} trên ${projects.length} dự án.`}
          </p>
        </div>
        <div className="seg" role="tablist" aria-label="Chế độ xem">
          <button type="button" role="tab" aria-selected={view === 'mine'} className={view === 'mine' ? 'on' : ''} onClick={() => switchView('mine')}>Được giao cho tôi</button>
          <button type="button" role="tab" aria-selected={view === 'review'} className={view === 'review' ? 'on' : ''} onClick={() => switchView('review')}>
            Chờ tôi duyệt {queue.length ? <span className="cnt-i">{queue.length}</span> : null}
          </button>
        </div>
      </div>

      {view === 'review' ? (
        <section className="card">
          {loading ? <div className="card-b"><div className="skel" style={{ height: 120 }} /></div> : queue.length === 0 ? (
            <EmptyLine icon="check-c" text="Không có công việc nào đang chờ bạn duyệt." />
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Mã</th><th>Công việc</th><th>Dự án</th><th>Người phụ trách</th><th>Ưu tiên</th><th>Gửi duyệt</th><th className="ta-r">Minh chứng</th><th className="ta-r">Commit</th><th /></tr></thead>
                <tbody>
                  {queue.map((t) => (
                    <tr key={t.id}>
                      <td className="mono">{t.projectCode}-{t.number}</td>
                      <td className="strong">{t.title}</td>
                      <td className="muted">{t.projectName}</td>
                      <td>{t.assigneeName ?? '—'}</td>
                      <td><PriorityBars priority={t.priority} /></td>
                      <td className="muted">{relativeTime(t.updatedAt)}</td>
                      <td className="ta-r num">{t.evidence}</td>
                      <td className="ta-r num">{t.commits}</td>
                      <td className="ta-r"><Link className="btn btn-sm" href={`/du-an/${t.projectId}?task=${t.id}`}>Mở để duyệt</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <div className={`mt-layout${detail ? ' with-detail' : ''}`}>
          <section className="card">
            <div className="toolbar">
              <div className="seg seg-sm">
                {STATUS_FILTERS.map((s) => (
                  <button key={s.value} type="button" className={status === s.value ? 'on' : ''} onClick={() => setStatus(s.value)}>{s.label}</button>
                ))}
              </div>
              <div className="icin tb-search">
                <Icon name="search" size="sm" />
                <input className="input" placeholder="Tìm theo mã hoặc tiêu đề" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Tìm công việc" />
              </div>
              <select className="select" value={project} onChange={(e) => setProject(e.target.value)} aria-label="Lọc theo dự án">
                <option value="">Mọi dự án</option>
                {projects.map((p) => <option key={p.id} value={p.id}>{p.code} · {p.name}</option>)}
              </select>
              {due ? (
                <button type="button" className="btn btn-sm" onClick={() => { setDue(''); window.history.replaceState(null, '', '/viec-cua-toi'); }}
                  aria-label={`Bỏ lọc nhóm hạn ${DUE_FILTERS[due]}`}>
                  Hạn: {DUE_FILTERS[due]} <Icon name="x" size="sm" />
                </button>
              ) : null}
              <select className="select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sắp xếp">
                <option value="due">Sắp xếp: hạn chót</option>
                <option value="priority">Sắp xếp: ưu tiên</option>
                <option value="updated">Sắp xếp: mới cập nhật</option>
              </select>
            </div>

            {loading ? <div className="card-b col g8">{[0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 32 }} />)}</div> : null}
            {!loading && filtered.length === 0 ? <EmptyLine icon="list-checks" text="Không có công việc nào khớp bộ lọc." /> : null}

            {groups.map((g) => (
              <div key={g.key} className="mt-group">
                <div className={`grp-h${g.key === 'late' ? ' bad' : ''}`}>{g.label} <span className="num">{g.items.length}</span></div>
                {g.items.map((task) => {
                  const nexts = allowedTransitions(task.status, false);
                  return (
                    <div key={task.id} className={`li trow mt-row${selected === task.id ? ' sel' : ''}`} onClick={() => setSelected(task.id)}
                      role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') setSelected(task.id); }}>
                      <span className="mono tk">{task.code}</span>
                      <span className="c ell ttl">{task.title}</span>
                      <span className="tagp hide-m" title={task.projectName}>{task.projectCode}</span>
                      <PriorityBars priority={task.priority} label={false} />
                      <StatusPill status={task.status} />
                      <span className={`small num due-t${g.key === 'late' ? ' t-bad' : ''}`}>{dueText(task)}</span>
                      <span className="row-act" onClick={(e) => e.stopPropagation()}>
                        {nexts.map((n) => (
                          <button key={n} type="button" className="btn btn-xs" disabled={busyId === task.id} onClick={() => changeStatus(task, n)} title={`Chuyển sang ${statusMeta(n).label}`}>
                            <Icon name={n === 'review' ? 'send' : n === 'doing' ? 'play' : 'undo'} size="sm" /> <span className="hide-m">{n === 'review' ? 'Gửi duyệt' : n === 'doing' ? 'Bắt đầu' : 'Về chưa làm'}</span>
                          </button>
                        ))}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </section>

          {detail ? (
            <aside className="card mt-detail">
              <div className="card-h">
                <span className="mono tk">{detail.code}</span>
                <button className="btn btn-g btn-ic btn-sm" onClick={() => setSelected(null)} aria-label="Đóng"><Icon name="x" /></button>
              </div>
              <div className="card-b col g12">
                <h2 className="dt-title">{detail.title}</h2>
                <dl className="kv">
                  <dt>Dự án</dt><dd>{detail.projectCode} · {detail.projectName}</dd>
                  <dt>Trạng thái</dt><dd><StatusPill status={detail.status} /></dd>
                  <dt>Ưu tiên</dt><dd><PriorityBars priority={detail.priority} /></dd>
                  <dt>Hạn chót</dt><dd className={dueBucket(detail) === 'late' ? 't-bad strong' : ''}>{detail.dueAt ? `${formatDateTime(detail.dueAt)} · ${dueText(detail)}` : 'Chưa có hạn'}</dd>
                  <dt>Cập nhật</dt><dd>{relativeTime(detail.updatedAt)}</dd>
                  {detail.completedAt ? <><dt>Hoàn thành</dt><dd>{formatDateTime(detail.completedAt)}</dd></> : null}
                </dl>
                <div>
                  <div className="lbl">Mô tả</div>
                  <p className="dt-desc">{detail.description || 'Chưa có mô tả.'}</p>
                </div>
                <Link className="btn" href={`/du-an/${detail.projectId}?task=${detail.id}`}><Icon name="external" size="sm" /> Mở trong dự án (minh chứng, lịch sử, commit)</Link>
              </div>
            </aside>
          ) : null}
        </div>
      )}
    </Shell>
  );
}
