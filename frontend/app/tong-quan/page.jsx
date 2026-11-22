'use client';

// Tổng quan: một điểm nhấn (khối "Hôm nay"), ít khung, mỗi danh sách có sẵn hành động.
// Đặc tả: docs/redesign/HANDOFF.md mục 6 và docs/redesign/canvas/TongQuan.dc.html.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import Shell from '../../components/Shell.jsx';
import { useSession } from '../../components/SessionProvider.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { StatusPill } from '../../components/Bits.jsx';
import { burndownSeries, SprintPulseChart } from '../../components/ProjectInsights.jsx';
import { allowedTransitions, priorityMeta, statusMeta } from '../../lib/constants.mjs';
import {
  dueBucket, dueText, leadNumber, pct, pickNextTask, priorityRank, readPref, relativeTime,
  sprintPace, sprintRemaining, vnDayLine, vnDayMonth, writePref,
} from '../../lib/ui.mjs';

const ROLE = { manager: 'Trưởng dự án', member: 'Thành viên' };
const TABS = [
  { key: 'late', label: 'Trễ hạn' },
  { key: 'today', label: 'Hôm nay' },
  { key: 'week', label: '7 ngày tới' },
  { key: 'all', label: 'Tất cả' },
];
// Nút hành động theo trạng thái: nhãn nút, động từ trong thông báo, trạng thái đích.
const ACTION = {
  todo: { label: 'Bắt đầu', verb: 'bắt đầu', next: 'doing' },
  doing: { label: 'Gửi duyệt', verb: 'gửi duyệt', next: 'review' },
};
const DOT = { todo: '#A9B3C1', doing: '#2457C5', review: '#D49A2A', done: '#1F7A4D' };
const MAX_ROWS = 8;

const taskHref = (t, panel) => `/du-an/${t.projectId}?task=${t.id}${panel ? `&panel=${panel}` : ''}`;
const byDue = (a, b) => (a.dueAt ? new Date(a.dueAt).getTime() : Infinity) - (b.dueAt ? new Date(b.dueAt).getTime() : Infinity);

export default function OverviewPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const { push } = useToast();
  const [data, setData] = useState(null);
  const [mine, setMine] = useState([]);
  const [activity, setActivity] = useState([]);
  const [queue, setQueue] = useState([]);
  const [invites, setInvites] = useState([]);
  const [sprintTasks, setSprintTasks] = useState(null); // null = đang tải
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(null);
  const [busy, setBusy] = useState(null); // id việc đang gửi
  const [returning, setReturning] = useState(null); // id việc đang hỏi "Trả lại"
  const loadedOnce = useRef(false);

  const load = useCallback(async () => {
    if (!loadedOnce.current) setLoadingData(true);
    setError('');
    try {
      const [overview, my, act, review, inv] = await Promise.all([
        api.get('/overview'),
        api.get('/my/tasks?pageSize=100').catch(() => ({ items: [] })),
        api.get('/me/activity?take=12').catch(() => []),
        api.get('/me/review-queue').catch(() => []),
        api.get('/invitations').catch(() => []),
      ]);
      setData(overview);
      setMine((my?.items ?? []).map((row) => ({ ...row.task, projectCode: row.projectCode, projectName: row.projectName })));
      setActivity(act ?? []);
      setQueue(review ?? []);
      setInvites(inv ?? []);
      loadedOnce.current = true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { router.replace('/dang-nhap'); return; }
      setError(err.message || 'Không tải được dữ liệu tổng quan.');
    } finally {
      setLoadingData(false);
    }
  }, [router]);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) { router.replace('/dang-nhap'); return; }
    load();
  }, [user, sessionLoading, load, router]);

  // Thay nút "Tải lại": tự tải lại khi quay lại cửa sổ.
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible' && loadedOnce.current) load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const projects = useMemo(() => data?.projects ?? [], [data]);
  const sprints = useMemo(() => data?.activeSprints ?? [], [data]);
  const roleOf = useCallback((projectId) => projects.find((p) => p.id === projectId)?.role, [projects]);
  const isManager = projects.some((p) => p.role === 'manager');

  // Sprint trọng tâm: ưu tiên dự án mình là trưởng, rồi sprint kết thúc sớm nhất.
  const focus = useMemo(() => {
    if (!sprints.length) return null;
    const ending = [...sprints].sort((a, b) => String(a.endDate).localeCompare(String(b.endDate)));
    return ending.find((s) => roleOf(s.projectId) === 'manager') ?? ending[0];
  }, [sprints, roleOf]);
  const otherSprints = sprints.filter((s) => s.id !== focus?.id);

  // Đổi sprint trọng tâm thì về trạng thái "đang tải" (khung xương), không hiện nhầm
  // "Sprint chưa có công việc." trong lúc chờ. Tải lại cùng sprint thì giữ dữ liệu cũ.
  const shownFocus = useRef(null);
  useEffect(() => {
    if (!focus) return;
    if (shownFocus.current !== focus.id) { shownFocus.current = focus.id; setSprintTasks(null); }
    let active = true;
    api.get(`/projects/${focus.projectId}/tasks?sprintId=${focus.id}&pageSize=100`)
      .then((res) => { if (active) setSprintTasks(res?.items ?? []); })
      .catch(() => { if (active) setSprintTasks([]); });
    return () => { active = false; };
  }, [focus, mine]);

  const open = useMemo(() => mine.filter((t) => t.status !== 'done'), [mine]);
  const buckets = useMemo(() => {
    const map = { late: [], today: [], week: [], all: [...open].sort(byDue) };
    for (const task of open) {
      const b = dueBucket(task);
      if (map[b] && b !== 'all') map[b].push(task);
    }
    for (const key of ['late', 'today', 'week']) map[key].sort(byDue);
    return map;
  }, [open]);
  const next = useMemo(() => pickNextTask(open), [open]);

  // Tab mặc định: tab đã chọn lần trước, nếu chưa có thì tab đầu tiên có việc.
  useEffect(() => {
    if (tab || !loadedOnce.current) return;
    const saved = readPref('ov.tab', null);
    setTab(TABS.some((t) => t.key === saved) ? saved : (TABS.find((t) => buckets[t.key].length)?.key ?? 'all'));
  }, [buckets, tab]);
  const pickTab = (key) => { setTab(key); writePref('ov.tab', key); };

  // ---- hành động trên việc (dùng chung cho "Nên làm trước", "Việc của tôi", "Chờ bạn duyệt") ----
  const changeStatus = async (task, target, verb, code) => {
    setBusy(task.id);
    setReturning(null);
    try {
      // Hàng chờ duyệt không có version: đọc lại công việc trước khi đổi trạng thái.
      const version = task.version ?? (await api.get(`/tasks/${task.id}`))?.version;
      setMine((list) => list.map((t) => (t.id === task.id ? { ...t, status: target } : t)));
      if (task.status === 'review') setQueue((list) => list.filter((q) => q.id !== task.id));
      await api.post(`/tasks/${task.id}/status`, { status: target, version });
      push(`Đã ${verb} ${code}.`, 'ok');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EVIDENCE_REQUIRED') {
        push('Cần ít nhất một minh chứng trước khi gửi duyệt.', 'warn');
        router.push(taskHref(task, 'evidence'));
        return;
      }
      if (err instanceof ApiError && err.code === 'VERSION_CONFLICT') push('Công việc vừa được người khác cập nhật. Đã tải lại.', 'warn');
      else push(err.message || 'Không thể hoàn thành thao tác.', 'err');
    } finally {
      setBusy(null);
      load();
    }
  };

  const runTask = (task) => {
    const action = ACTION[task.status];
    if (!action || !allowedTransitions(task.status, roleOf(task.projectId) === 'manager').includes(action.next)) return;
    changeStatus(task, action.next, action.verb, task.code);
  };

  const canRun = (task) => {
    const action = ACTION[task.status];
    return Boolean(action && allowedTransitions(task.status, roleOf(task.projectId) === 'manager').includes(action.next));
  };

  // ---------------- trạng thái tải / lỗi ----------------
  if (sessionLoading || (loadingData && !data)) {
    return (
      <Shell crumbs={[]} createVariant="secondary">
        <div className="ov2" aria-busy="true">
          <div className="skel ov2-skel-hero" />
          <div className="ov2-grid">
            <div className="ov2-main"><div className="skel" style={{ height: 320, borderRadius: 12 }} /></div>
            <div className="ov2-side"><div className="skel" style={{ height: 320, borderRadius: 12 }} /></div>
          </div>
        </div>
      </Shell>
    );
  }

  if (error && !data) {
    return (
      <Shell crumbs={[]} createVariant="secondary">
        <div className="ov2">
          <div className="banner banner-e"><Icon name="warn" /> <span className="grow">{error}</span><button className="btn btn-sm" onClick={load}>Thử lại</button></div>
        </div>
      </Shell>
    );
  }

  const firstName = user?.fullName?.trim().split(/\s+/).slice(-1)[0] ?? 'bạn';
  const late = buckets.late.length;
  const summary = [
    `${vnDayLine()}.`,
    open.length ? `Bạn có ${open.length} việc đang mở.` : 'Bạn chưa có việc nào đang mở.',
    open.length ? (late ? `${leadNumber(late)} việc đã trễ hạn, nên xử lý trước.` : 'Không có việc trễ hạn.') : null,
  ].filter(Boolean).join(' ');

  const pills = [
    late ? { n: late, label: 'việc trễ hạn', href: '/viec-cua-toi?due=late', bad: true } : null,
    buckets.today.length ? { n: buckets.today.length, label: 'đến hạn hôm nay', href: '/viec-cua-toi?due=today' } : null,
    queue.length ? { n: queue.length, label: 'chờ bạn duyệt', href: '/viec-cua-toi?view=review' } : null,
    invites.length ? { n: invites.length, label: 'lời mời vào dự án', href: '/tai-khoan?tab=loi-moi' } : null,
  ].filter(Boolean);

  const noProjects = projects.length === 0;
  const rows = (buckets[tab ?? 'all'] ?? []).slice(0, MAX_ROWS);
  const showQueue = isManager || queue.length > 0;

  return (
    <Shell crumbs={[]} createVariant="secondary">
      <div className="ov2">
        {error ? <div className="banner banner-e"><Icon name="warn" /> <span className="grow">{error}</span><button className="btn btn-sm" onClick={load}>Thử lại</button></div> : null}

        {/* ---------------- Khối "Hôm nay" ---------------- */}
        <section aria-label="Hôm nay" className={`ov2-hero${noProjects ? ' solo' : ''}`}>
          <div className="ov2-today">
            <div>
              <h1 className="ov2-h1">Chào {firstName},</h1>
              <p className="ov2-sum">{noProjects ? `${vnDayLine()}. Bạn chưa tham gia dự án nào.` : summary}</p>
            </div>

            {noProjects ? (
              <div><Link className="btn" href="/du-an?new=workspace">Tạo không gian</Link></div>
            ) : (
              <>
                {pills.length ? (
                  <div className="ov2-pills">
                    {pills.map((p) => (
                      <Link key={p.href} href={p.href} className={`ov2-pill${p.bad ? ' bad' : ''}`}><b className="num">{p.n}</b>{p.label}</Link>
                    ))}
                  </div>
                ) : null}

                <div className="ov2-next">
                  <div className="ov2-next-l">Nên làm trước</div>
                  {next ? (
                    <>
                      <div className="ov2-next-t">
                        <span className="mono">{next.code}</span>
                        <span className="ttl">{next.title}</span>
                      </div>
                      <div className="ov2-next-m">
                        {next.dueAt ? <span className={dueBucket(next) === 'late' ? 'late' : ''}>{dueText(next)}</span> : <span>Chưa có hạn</span>}
                        <span>Ưu tiên {priorityMeta(next.priority).label.toLowerCase()}</span>
                        <span>{statusMeta(next.status).label}</span>
                      </div>
                      <div className="ov2-next-a">
                        {canRun(next) ? (
                          <button type="button" className="btn btn-p" disabled={busy === next.id} onClick={() => runTask(next)}>
                            <Icon name={next.status === 'doing' ? 'send' : 'play'} size="sm" />
                            {busy === next.id ? 'Đang gửi…' : ACTION[next.status].label}
                          </button>
                        ) : null}
                        <Link className="btn" href={taskHref(next)}>Mở công việc</Link>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="ov2-next-none">Không có việc nào cần làm ngay.</div>
                      <div className="ov2-next-a"><Link className="btn" href="/viec-cua-toi">Xem việc của tôi</Link></div>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          {noProjects ? null : (
            <SprintPulse focus={focus} others={otherSprints} tasks={sprintTasks}
              isLead={focus ? roleOf(focus.projectId) === 'manager' : false}
              leadProject={projects.find((p) => p.role === 'manager')} />
          )}
        </section>

        {noProjects ? null : (
          <div className="ov2-grid">
            <div className="ov2-main">
              {/* ---------------- Việc của tôi ---------------- */}
              <section className="ov2-card" aria-labelledby="ov2-mine">
                <div className="ov2-card-h">
                  <h2 id="ov2-mine">Việc của tôi</h2>
                  <div role="tablist" aria-label="Lọc theo hạn" className="ov2-tabs">
                    {TABS.map((t) => (
                      <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'on' : ''} onClick={() => pickTab(t.key)}>
                        {t.label} <span className={`num${t.key === 'late' && buckets.late.length ? ' bad' : ''}`}>{buckets[t.key].length}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div role="tabpanel">
                  {rows.length === 0 ? (
                    <p className="ov2-empty">{open.length ? 'Không có việc nào trong nhóm này.' : 'Bạn chưa được giao việc nào đang mở.'}</p>
                  ) : rows.map((task) => {
                    const lateRow = dueBucket(task) === 'late';
                    return (
                      <div key={task.id} className="ov2-trow" role="link" tabIndex={0}
                        onClick={() => router.push(taskHref(task))}
                        onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) router.push(taskHref(task)); }}>
                        <span className="mono tk">{task.code}</span>
                        <span className="c">
                          <span className="ttl">{task.title}</span>
                          <span className="sub">{task.projectName}, ưu tiên {priorityMeta(task.priority).label.toLowerCase()}</span>
                        </span>
                        <span className="st"><StatusPill status={task.status} /></span>
                        <span className={`due num${lateRow ? ' late' : ''}`}>{dueText(task)}</span>
                        <span className="act">
                          {task.status === 'review' ? <span className="muted small">Đang chờ duyệt</span>
                            : canRun(task) ? (
                              <button type="button" className="btn btn-sm ov2-btn" disabled={busy === task.id}
                                onClick={(e) => { e.stopPropagation(); runTask(task); }}
                                onKeyDown={(e) => e.stopPropagation()}>
                                {busy === task.id ? 'Đang gửi…' : ACTION[task.status].label}
                              </button>
                            ) : null}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <Link className="ov2-foot" href={tab && tab !== 'all' ? `/viec-cua-toi?due=${tab}` : '/viec-cua-toi'}>Mở danh sách đầy đủ</Link>
              </section>

              {/* ---------------- Dự án của tôi ---------------- */}
              <section className="ov2-card" aria-labelledby="ov2-proj">
                <div className="ov2-card-h">
                  <h2 id="ov2-proj">Dự án của tôi</h2>
                  <Link href="/du-an" className="small">Tất cả dự án</Link>
                </div>
                {projects.map((p) => {
                  const sp = sprints.find((s) => s.projectId === p.id);
                  const percent = pct(p.doneTasks, p.totalTasks);
                  return (
                    <Link key={p.id} href={`/du-an/${p.id}`} className="ov2-prow">
                      <span className="tagp">{p.code}</span>
                      <span className="c">
                        <span className="ttl">{p.name}</span>
                        <span className="sub">{sp ? `${sp.name}, ${sprintRemaining(sp.endDate)}` : 'Chưa có sprint chạy'}</span>
                      </span>
                      <span className="ov2-prog" aria-label={`Tiến độ ${percent}%, ${p.doneTasks} trên ${p.totalTasks} việc`}>
                        <span className="bar"><i style={{ width: `${percent}%` }} /></span>
                        <span className="num">{percent}%</span>
                      </span>
                      <span className={`lateq ${p.overdueTasks ? 'late' : 'muted'}`}>{p.overdueTasks ? `${p.overdueTasks} việc trễ` : 'Không trễ'}</span>
                      <span className={`role${p.role === 'manager' ? ' lead' : ''}`}>{ROLE[p.role] ?? p.role}</span>
                    </Link>
                  );
                })}
              </section>
            </div>

            <div className="ov2-side">
              {/* ---------------- Chờ bạn duyệt ---------------- */}
              {showQueue ? (
                <section className={`ov2-card${returning ? ' has-pop' : ''}`} aria-labelledby="ov2-queue">
                  <div className="ov2-card-h">
                    <h2 id="ov2-queue">Chờ bạn duyệt</h2>
                    {queue.length ? <span className="small muted">cũ nhất {relativeTime(queue[0]?.updatedAt).replace(/ trước$/, '')}</span> : null}
                  </div>
                  {queue.length === 0 ? <p className="ov2-empty">Không có việc nào chờ duyệt.</p> : queue.slice(0, 5).map((q) => {
                    const code = `${q.projectCode}-${q.number}`;
                    const task = { ...q, status: 'review', code };
                    return (
                      <div key={q.id} className="ov2-qrow">
                        <div><span className="mono tk">{code}</span> <span className="strong">{q.title}</span></div>
                        <div className="sub">{q.assigneeName ?? 'Chưa giao'} gửi {relativeTime(q.updatedAt)}, kèm {q.evidence} minh chứng</div>
                        <div className="ov2-qact">
                          <button type="button" className="btn btn-sm ov2-btn ov2-ok" disabled={busy === q.id}
                            onClick={() => changeStatus(task, 'done', 'duyệt', code)}>
                            <Icon name="check" size="sm" /> {busy === q.id ? 'Đang gửi…' : 'Duyệt'}
                          </button>
                          <span className="ov2-popwrap">
                            <button type="button" className="btn btn-sm ov2-btn" disabled={busy === q.id} aria-expanded={returning === q.id}
                              onClick={() => setReturning(returning === q.id ? null : q.id)}>Trả lại</button>
                            {returning === q.id ? (
                              <div className="ov2-pop" role="dialog" aria-label={`Trả lại ${code}`}
                                onKeyDown={(e) => { if (e.key === 'Escape') setReturning(null); }}>
                                <p>Trả lại {code} cho người làm? Công việc chuyển về Đang làm.</p>
                                <div className="row g8">
                                  <button type="button" className="btn btn-sm" autoFocus onClick={() => changeStatus(task, 'doing', 'trả lại', code)}>Trả lại</button>
                                  <button type="button" className="btn btn-sm btn-g" onClick={() => setReturning(null)}>Huỷ</button>
                                </div>
                              </div>
                            ) : null}
                          </span>
                          <Link className="btn btn-sm btn-g ov2-btn" href={taskHref(q, 'evidence')}>Xem minh chứng</Link>
                        </div>
                      </div>
                    );
                  })}
                </section>
              ) : null}

              {/* ---------------- Hoạt động gần đây (không khung) ---------------- */}
              <section className="ov2-feed" aria-labelledby="ov2-act">
                <h2 id="ov2-act">Hoạt động gần đây</h2>
                {activity.length === 0 ? <p className="ov2-empty flat">Chưa có hoạt động nào trong các dự án của bạn.</p> : (
                  <ol>
                    {activity.slice(0, 5).map((a) => (
                      <li key={a.id}>
                        <i style={{ background: DOT[a.newStatus] ?? '#A9B3C1' }} aria-hidden="true" />
                        <span className="c">
                          <b>{a.actorName}</b> chuyển <Link href={`/du-an/${a.projectId}?task=${a.taskId}`} className="mono tk">{a.projectCode}-{a.number}</Link> sang <b>{statusMeta(a.newStatus).label}</b>
                          <span className="sub">{a.title}, {relativeTime(a.changedAt)}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </Shell>
  );
}

// Cột phải khối Hôm nay — "Nhịp sprint".
function SprintPulse({ focus, others, tasks, isLead, leadProject }) {
  if (!focus) {
    return (
      <div className="ov2-pulse">
        <p className="ov2-pulse-none">Chưa có sprint nào đang chạy.</p>
        {leadProject ? <div><Link className="btn" href={`/du-an/${leadProject.id}?tab=sprint`}>Tạo sprint</Link></div> : null}
      </div>
    );
  }

  // Tính trên tập việc của sprint khi đã tải; trước đó dùng số liệu của /overview.
  const items = tasks ?? [];
  const total = tasks ? items.length : focus.totalTasks;
  const done = tasks ? items.filter((t) => t.status === 'done').length : focus.doneTasks;
  const pace = sprintPace(focus, done, total);
  const series = tasks ? burndownSeries(focus, items) : null;
  const elapsedPct = Math.round(pace.elapsed * 100);
  const donePct = Math.round(pace.donePct * 100);
  const gap = Math.max(0, elapsedPct - donePct);

  let note = null;
  if (total > 0) {
    if (pace.slow) {
      let text = `Chậm khoảng ${Math.max(0, pace.behind)} việc so với kế hoạch. Giữ nhịp hiện tại thì hết sprint còn ${pace.leftAtEnd} việc chưa xong.`;
      if (isLead && pace.leftAtEnd > 0) {
        const candidates = items.filter((t) => t.status === 'todo')
          .sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority))
          .slice(0, Math.min(2, pace.leftAtEnd)).map((t) => t.code);
        if (candidates.length) text = text.replace(/\.$/, '') + ` — cân nhắc chuyển ${candidates.join(', ')} sang sprint sau.`;
      }
      note = { tone: 'slow', icon: 'warn', text };
    } else {
      note = { tone: 'ok', icon: 'check', text: pace.behind <= -1 ? `Nhanh hơn kế hoạch ${-pace.behind} việc.` : 'Đúng kế hoạch.' };
    }
  }

  return (
    <div className="ov2-pulse">
      <div className="ov2-pulse-h">
        <div>
          <div className="ov2-pulse-t">{focus.name} của dự án {focus.projectCode}</div>
          <div className="ov2-pulse-s">{vnDayMonth(focus.startDate)} – {vnDayMonth(focus.endDate)}, ngày thứ {pace.d} trên {pace.N}</div>
        </div>
        <Link href={`/du-an/${focus.projectId}?tab=reports`} className="small">Báo cáo sprint</Link>
      </div>

      <div className="ov2-bars">
        <div>
          <div className="ov2-bar-l"><span>Thời gian đã qua</span><b className="num">{elapsedPct}%</b></div>
          <div className="ov2-bar"><i className="time" style={{ width: `${elapsedPct}%` }} /></div>
        </div>
        <div>
          <div className="ov2-bar-l"><span>Việc đã xong, {done} trên {total}</span><b className="num blue">{donePct}%</b></div>
          <div className="ov2-bar">
            <i className="done" style={{ width: `${donePct}%` }} />
            {pace.slow && gap > 0 ? <i className="gap" style={{ left: `${donePct}%`, width: `${gap}%` }} /> : null}
          </div>
        </div>
      </div>

      {note ? (
        <div className={`ov2-note ${note.tone}`}>
          <Icon name={note.icon} size="sm" />
          <span>{note.text}</span>
        </div>
      ) : null}

      {tasks && total === 0 ? <p className="pulse-empty">Sprint chưa có công việc.</p>
        : <SprintPulseChart sprint={focus} series={series} pace={pace} />}

      {others.length ? (
        <p className="ov2-pulse-more">
          Còn {others.length} sprint khác:{' '}
          {others.map((s, i) => (
            <span key={s.id}>{i ? ', ' : ''}<Link href={`/du-an/${s.projectId}?tab=board`}>{s.name} của {s.projectCode}</Link></span>
          ))}
        </p>
      ) : null}
    </div>
  );
}
