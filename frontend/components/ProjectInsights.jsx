'use client';

// Tab "Tổng quan" và "Báo cáo" của dự án — dựng hoàn toàn từ dữ liệu đã tải
// (công việc, thành viên, sprint), nên không cần API mới ngoài feed hoạt động.
import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { CountUp } from './Motion.jsx';
import { Avatar, EmptyLine, MiniBars, ProgressBar, StatusStack } from './Bits.jsx';
import { statusMeta } from '../lib/constants.mjs';
import { daysUntil, dueText, relativeTime, sprintRemaining, vnDate, vnDayMonth } from '../lib/ui.mjs';

const DAY = 86400000;
const isLate = (t) => t.status !== 'done' && t.dueAt && new Date(t.dueAt).getTime() < Date.now();

function within(value, days, future = false) {
  if (!value) return false;
  const diff = new Date(value).getTime() - Date.now();
  return future ? diff >= 0 && diff <= days * DAY : diff <= 0 && -diff <= days * DAY;
}

function workload(tasks, members) {
  return members.map((m) => {
    const mine = tasks.filter((t) => t.assigneeId === m.userId);
    return {
      ...m,
      open: mine.filter((t) => t.status !== 'done').length,
      late: mine.filter(isLate).length,
      review: mine.filter((t) => t.status === 'review').length,
      done: mine.filter((t) => t.status === 'done').length,
      total: mine.length,
    };
  }).sort((a, b) => b.open - a.open);
}

// Dữ liệu burndown: số việc chưa xong ở cuối mỗi ngày của sprint (theo completedAt).
export function burndownSeries(sprint, tasks) {
  if (!sprint) return null;
  const items = tasks.filter((t) => t.sprintId === sprint.id);
  const start = new Date(`${sprint.startDate}T00:00:00+07:00`).getTime();
  const end = new Date(`${sprint.endDate}T23:59:59+07:00`).getTime();
  const days = Math.max(1, Math.round((end - start) / DAY));
  const today = Date.now();
  const points = [];
  for (let i = 0; i <= days; i++) {
    const cutoff = start + (i + 1) * DAY - 1;
    if (cutoff - DAY > today) break;
    const remaining = items.filter((t) => !(t.completedAt && new Date(t.completedAt).getTime() <= cutoff)).length;
    points.push({ day: i, date: new Date(start + i * DAY), remaining });
  }
  return { total: items.length, days, points };
}

export function Burndown({ series, height = 180, compact = false }) {
  if (!series || series.total === 0) {
    return <EmptyLine icon="chart-line" text="Sprint chưa có công việc nào nên chưa vẽ được biểu đồ Burndown." />;
  }
  const W = compact ? 360 : 1000;
  const H = height;
  const pad = { l: compact ? 8 : 34, r: 10, t: 10, b: compact ? 8 : 24 };
  const x = (d) => pad.l + (d / series.days) * (W - pad.l - pad.r);
  const y = (v) => pad.t + (1 - v / Math.max(1, series.total)) * (H - pad.t - pad.b);
  const actual = series.points.map((p) => `${x(p.day)},${y(p.remaining)}`).join(' ');
  const last = series.points[series.points.length - 1];
  const ticks = compact ? [] : [0, Math.round(series.total / 2), series.total];
  return (
    <svg className="bd" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`Burndown: còn ${last?.remaining ?? series.total}/${series.total} việc sau ${last?.day ?? 0} ngày trên ${series.days} ngày`}>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="bd-grid" />
          <text x={pad.l - 6} y={y(v) + 4} className="bd-tick" textAnchor="end">{v}</text>
        </g>
      ))}
      <line x1={x(0)} y1={y(series.total)} x2={x(series.days)} y2={y(0)} className="bd-ideal" />
      {series.points.length > 1 ? <polyline points={actual} className="bd-line" /> : null}
      {last ? <circle cx={x(last.day)} cy={y(last.remaining)} r="4" className="bd-dot" /> : null}
      {compact ? null : (
        <>
          <text x={x(0)} y={H - 6} className="bd-tick">{vnDate(series.points[0]?.date, false)}</text>
          <text x={x(series.days)} y={H - 6} className="bd-tick" textAnchor="end">Ngày {series.days}</text>
        </>
      )}
    </svg>
  );
}

/**
 * Burndown thu nhỏ cho khối "Nhịp sprint" ở Tổng quan (viewBox 320×104).
 * series: kết quả burndownSeries; pace: kết quả sprintPace (lib/ui.mjs) tính trên cùng tập việc.
 */
export function SprintPulseChart({ sprint, series, pace }) {
  if (!series) return <div className="skel" style={{ height: 104 }} aria-hidden="true" />;
  if (series.total === 0) return <p className="pulse-empty">Sprint chưa có công việc.</p>;
  const W = 320; const top = 8; const base = 88;
  const { N, d, leftAtEnd } = pace;
  const x = (day) => (day / N) * W;
  const y = (v) => base - (v / Math.max(1, series.total)) * (base - top);
  // Điểm ngày 0 = toàn bộ việc; ngày k = số việc còn lại cuối ngày thứ k.
  const pts = [{ day: 0, remaining: series.total }, ...series.points.map((p) => ({ day: p.day + 1, remaining: p.remaining }))]
    .filter((p) => p.day <= d);
  const now = pts[pts.length - 1];
  const plan = Math.round(series.total * (1 - d / N));
  const xNow = x(now.day);
  const labelLeft = xNow > W - 60;
  return (
    <figure className="pulse-fig">
      <svg viewBox={`0 0 ${W} 104`} width="100%" height="104" role="img"
        aria-label={`Burndown ${sprint.name}: còn ${now.remaining} việc ở ngày ${d}, đường kế hoạch là ${plan} việc`}>
        <line x1="0" y1={base} x2={W} y2={base} stroke="#E3E7EC" />
        <line x1="0" y1={y(series.total)} x2={W} y2={y(0)} stroke="#A9B3C1" strokeWidth="1.5" strokeDasharray="4 4" />
        {pts.length > 1 ? (
          <polyline points={pts.map((p) => `${x(p.day)},${y(p.remaining)}`).join(' ')} fill="none" stroke="#2457C5"
            strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" />
        ) : null}
        {d < N ? (
          <line x1={xNow} y1={y(now.remaining)} x2={W} y2={y(leftAtEnd)} stroke="#2457C5" strokeWidth="1.5" strokeDasharray="2 4" opacity=".7" />
        ) : null}
        <line x1={xNow} y1="4" x2={xNow} y2={base} stroke="#C93C12" strokeWidth="1" />
        <circle cx={xNow} cy={y(now.remaining)} r="4" fill="#FFFFFF" stroke="#2457C5" strokeWidth="2" />
        <text x={labelLeft ? xNow - 4 : xNow + 4} y="14" textAnchor={labelLeft ? 'end' : 'start'} className="pulse-t" fill="#B0340F">Hôm nay</text>
        <text x="0" y="102" className="pulse-t" fill="#5C6878">{vnDayMonth(sprint.startDate)}</text>
        <text x={W} y="102" textAnchor="end" className="pulse-t" fill="#5C6878">{vnDayMonth(sprint.endDate)}</text>
      </svg>
      <figcaption className="pulse-legend">
        <span><i className="pl-act" aria-hidden="true" />Việc còn lại</span>
        <span><i className="pl-plan" aria-hidden="true" />Kế hoạch</span>
      </figcaption>
    </figure>
  );
}

function Bars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="hbars">
      {rows.map((r) => (
        <div key={r.label} className="hbar">
          <span className="hbar-l">{r.label}</span>
          <span className="hbar-t"><i className={r.cls ?? ''} style={{ width: `${(r.value / max) * 100}%` }} /></span>
          <b className="num">{r.value}</b>
        </div>
      ))}
    </div>
  );
}

export function ProjectOverview({ project, tasks, members, sprints, repository, onOpenTask, onGo, canManage }) {
  const [activity, setActivity] = useState(null);
  useEffect(() => {
    let active = true;
    api.get(`/me/activity?projectId=${project.id}&take=6`).then((rows) => { if (active) setActivity(rows ?? []); }).catch(() => { if (active) setActivity([]); });
    return () => { active = false; };
  }, [project.id, tasks]);

  const sprint = sprints.find((s) => s.status === 'active') ?? null;
  const sprintTasks = sprint ? tasks.filter((t) => t.sprintId === sprint.id) : [];
  const series = useMemo(() => burndownSeries(sprint, tasks), [sprint, tasks]);
  const load = useMemo(() => workload(tasks, members), [tasks, members]);
  const open = tasks.filter((t) => t.status !== 'done');
  const attention = [
    ...tasks.filter(isLate).map((t) => ({ t, why: 'Trễ hạn', cls: 't-bad' })),
    ...tasks.filter((t) => t.status === 'review').map((t) => ({ t, why: 'Chờ duyệt', cls: 't-warn' })),
    ...open.filter((t) => !t.assigneeId).map((t) => ({ t, why: 'Chưa giao', cls: 'muted' })),
  ].filter((x, i, arr) => arr.findIndex((y) => y.t.id === x.t.id) === i).slice(0, 7);

  const kpi = [
    { label: 'Hoàn thành 7 ngày qua', value: tasks.filter((t) => within(t.completedAt, 7)).length, sub: 'việc chuyển sang Hoàn thành' },
    { label: 'Cập nhật 7 ngày qua', value: tasks.filter((t) => within(t.updatedAt, 7)).length, sub: 'việc có thay đổi' },
    { label: 'Tạo mới 7 ngày qua', value: tasks.filter((t) => within(t.createdAt, 7)).length, sub: 'việc được thêm' },
    { label: 'Đến hạn 7 ngày tới', value: open.filter((t) => within(t.dueAt, 7, true)).length, sub: `${tasks.filter(isLate).length} việc đang trễ`, tone: tasks.some(isLate) ? 'warn' : '' },
  ];
  const priority = ['high', 'medium', 'low'].map((p) => ({
    label: { high: 'Cao', medium: 'Trung bình', low: 'Thấp' }[p], value: open.filter((t) => t.priority === p).length, cls: `pb-${p}`,
  }));

  return (
    <div className="col g16">
      <div className="kpis kpis-4">
        {kpi.map((k) => (
          <div key={k.label} className={`kpi ${k.tone ?? ''}`}>
            <span className="kpi-l">{k.label}</span>
            <span className="kpi-v num"><CountUp value={k.value} /></span>
            <span className="kpi-s">{k.sub}</span>
          </div>
        ))}
      </div>

      <div className="ov-grid">
        <div className="col g16">
          <section className="card">
            <div className="card-h">
              <div className="card-t"><Icon name="timer" /> {sprint ? sprint.name : 'Sprint hiện tại'}</div>
              {sprint ? <span className="small muted">{vnDate(sprint.startDate, false)} – {vnDate(sprint.endDate, false)} · {sprintRemaining(sprint.endDate)}</span> : null}
            </div>
            {sprint ? (
              <div className="card-b sp-now">
                <div className="col g12">
                  <div><div className="eyebrow">Mục tiêu sprint</div><p className="sp-goal">{sprint.goal || 'Chưa ghi mục tiêu.'}</p></div>
                  <ProgressBar value={sprintTasks.filter((t) => t.status === 'done').length} total={sprintTasks.length} />
                  <StatusStack counts={Object.fromEntries(['todo', 'doing', 'review', 'done'].map((st) => [st, sprintTasks.filter((t) => t.status === st).length]))} />
                </div>
                <div className="sp-bd">
                  <div className="row-b small"><span className="muted">Burndown</span><button type="button" className="btn btn-xs btn-g" onClick={() => onGo('reports')}>Chi tiết</button></div>
                  <Burndown series={series} height={120} compact />
                  <div className="legend small"><span><i className="lg-ideal" />Lý tưởng</span><span><i className="lg-actual" />Thực tế</span></div>
                </div>
              </div>
            ) : (
              <EmptyLine icon="timer" text={`Chưa có sprint đang chạy. ${sprints.filter((s) => s.status === 'planned').length} sprint đã lên kế hoạch.`}
                action={<button type="button" className="btn btn-sm" onClick={() => onGo('sprint')}>{canManage ? 'Lập / bắt đầu sprint' : 'Xem các sprint'}</button>} />
            )}
          </section>

          <section className="card">
            <div className="card-h">
              <div className="card-t"><Icon name="warn" /> Cần chú ý</div>
              <button type="button" className="btn btn-xs btn-g" onClick={() => onGo('list')}>Mở danh sách</button>
            </div>
            {attention.length === 0 ? <EmptyLine icon="check-c" text="Không có việc trễ hạn, chờ duyệt hay chưa giao." /> : (
              <div className="lst">
                {attention.map(({ t, why, cls }) => (
                  <button key={t.id} type="button" className="li trow att-trow click" onClick={() => onOpenTask(t.id)}>
                    <span className="mono tk">{t.code}</span>
                    <span className="c ell ttl">{t.title}</span>
                    <span className={`small strong ${cls}`}>{why}</span>
                    <span className="small muted ell" style={{ maxWidth: 140 }}>{t.assigneeName ?? '—'}</span>
                    <span className={`small num due-t${isLate(t) ? ' t-bad' : ''}`}>{dueText(t)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="col g16">
          <section className="card">
            <div className="card-h">
              <div className="card-t"><Icon name="users" /> Khối lượng theo thành viên</div>
              <button type="button" className="btn btn-xs btn-g" onClick={() => onGo('members')}>{members.length} người</button>
            </div>
            <div className="lst">
              {load.map((m) => (
                <div key={m.userId} className="li wl-row">
                  <Avatar id={m.userId} name={m.fullName} />
                  <span className="c">
                    <span className="ttl ell">{m.fullName}</span>
                    <span className="wl-bar" aria-hidden="true">
                      <i className="s-done" style={{ flex: m.done }} /><i className="s-doing" style={{ flex: m.open - m.late }} /><i className="s-late" style={{ flex: m.late }} />
                    </span>
                  </span>
                  <span className="small num">{m.open} mở{m.late ? <b className="t-bad"> · {m.late} trễ</b> : null}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="flag" /> Ưu tiên của việc đang mở</div><span className="small muted num">{open.length}</span></div>
            <div className="card-b"><Bars rows={priority} /></div>
          </section>

          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="activity" /> Hoạt động gần đây</div></div>
            {activity === null ? <div className="card-b"><div className="skel" style={{ height: 60 }} /></div> : activity.length === 0 ? (
              <EmptyLine icon="activity" text="Chưa có lần chuyển trạng thái nào." />
            ) : (
              <ol className="feed">
                {activity.map((a) => (
                  <li key={a.id}>
                    <i className={`fd fd-${a.newStatus}`} aria-hidden="true" />
                    <div className="c">
                      <div className="ft"><b>{a.actorName}</b> → <b>{statusMeta(a.newStatus).label}</b> <button type="button" className="linklike mono tk" onClick={() => onOpenTask(a.taskId)}>{a.projectCode}-{a.number}</button></div>
                      <div className="fm ell">{a.title} · {relativeTime(a.changedAt)}</div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="github" /> GitHub</div><button type="button" className="btn btn-xs btn-g" onClick={() => onGo('github')}>Mở</button></div>
            <div className="card-b small">
              {repository ? (
                <span><span className="mono">{repository.fullName}</span> · {repository.status === 'active' ? 'đang nhận webhook' : repository.status}</span>
              ) : <span className="muted">Chưa kết nối kho mã. Commit chứa mã công việc (ví dụ <span className="mono">{project.code}-12</span>) sẽ tự gắn vào thẻ sau khi kết nối.</span>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export function ProjectReports({ project, tasks, members, sprints }) {
  const candidates = sprints.filter((s) => s.status !== 'planned');
  const [sprintId, setSprintId] = useState(() => (sprints.find((s) => s.status === 'active') ?? candidates[candidates.length - 1] ?? sprints[0])?.id ?? '');
  const sprint = sprints.find((s) => s.id === sprintId) ?? null;
  const series = useMemo(() => burndownSeries(sprint, tasks), [sprint, tasks]);
  const load = useMemo(() => workload(tasks, members), [tasks, members]);

  const weeks = useMemo(() => Array.from({ length: 8 }, (_, i) => {
    const end = Date.now() - (7 - i) * 7 * DAY;
    const start = end - 7 * DAY;
    const count = tasks.filter((t) => t.completedAt && new Date(t.completedAt).getTime() > start && new Date(t.completedAt).getTime() <= end).length;
    return { label: vnDate(new Date(end), false), value: count };
  }), [tasks]);

  const done = tasks.filter((t) => t.status === 'done' && t.completedAt);
  const cycle = done.length ? done.reduce((sum, t) => sum + (new Date(t.completedAt) - new Date(t.createdAt)), 0) / done.length / DAY : null;
  const onTime = done.filter((t) => t.dueAt && new Date(t.completedAt) <= new Date(t.dueAt)).length;
  const withDue = done.filter((t) => t.dueAt).length;
  const perSprint = sprints.map((s) => ({
    label: s.name.replace(/^Sprint\s*/i, 'S'),
    value: tasks.filter((t) => t.sprintId === s.id && t.status === 'done').length,
  }));

  const exportCsv = () => {
    const head = ['ma', 'tieu_de', 'trang_thai', 'uu_tien', 'nguoi_phu_trach', 'sprint', 'han_chot', 'hoan_thanh_luc', 'tao_luc'];
    const esc = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = tasks.map((t) => [t.code, t.title, statusMeta(t.status).label, t.priority, t.assigneeName ?? '', sprints.find((s) => s.id === t.sprintId)?.name ?? 'Backlog', t.dueAt ?? '', t.completedAt ?? '', t.createdAt].map(esc).join(','));
    const blob = new Blob(['﻿' + [head.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.code}-cong-viec.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="col g16">
      <div className="kpis kpis-4">
        <div className="kpi"><span className="kpi-l">Đã hoàn thành</span><span className="kpi-v num">{tasks.filter((t) => t.status === 'done').length}</span><span className="kpi-s">trên {tasks.length} công việc</span></div>
        <div className="kpi"><span className="kpi-l">Thời gian từ tạo đến xong</span><span className="kpi-v num">{cycle === null ? '—' : cycle.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}</span><span className="kpi-s">ngày, trung bình</span></div>
        <div className="kpi"><span className="kpi-l">Xong đúng hạn</span><span className="kpi-v num">{withDue ? `${Math.round((onTime / withDue) * 100)}%` : '—'}</span><span className="kpi-s">{onTime}/{withDue} việc có hạn chót</span></div>
        <div className={`kpi${tasks.some(isLate) ? ' bad' : ''}`}><span className="kpi-l">Đang trễ hạn</span><span className="kpi-v num">{tasks.filter(isLate).length}</span><span className="kpi-s">việc chưa xong đã quá hạn</span></div>
      </div>

      <section className="card">
        <div className="card-h">
          <div className="card-t"><Icon name="chart-line" /> Biểu đồ Burndown</div>
          <div className="row g8">
            <select className="select" value={sprintId} onChange={(e) => setSprintId(e.target.value)} aria-label="Chọn sprint" style={{ width: 'auto' }}>
              {sprints.length === 0 ? <option value="">Chưa có sprint</option> : null}
              {sprints.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.status === 'active' ? 'đang chạy' : s.status === 'completed' ? 'đã kết thúc' : 'kế hoạch'}</option>)}
            </select>
            <button type="button" className="btn btn-sm" onClick={exportCsv}><Icon name="file-csv" size="sm" /> Xuất CSV</button>
          </div>
        </div>
        <div className="card-b">
          {sprint ? (
            <>
              <Burndown series={series} height={240} />
              <div className="row-b small mt8">
                <div className="legend"><span><i className="lg-ideal" />Đường lý tưởng</span><span><i className="lg-actual" />Việc còn lại thực tế</span></div>
                <span className="muted">{sprint.goal ? `Mục tiêu: ${sprint.goal}` : ''} · {daysUntil(sprint.endDate) >= 0 ? sprintRemaining(sprint.endDate) : `kết thúc ${vnDate(sprint.endDate)}`}</span>
              </div>
            </>
          ) : <EmptyLine icon="timer" text="Dự án chưa có sprint nào." />}
        </div>
      </section>

      <div className="split-2">
        <section className="card">
          <div className="card-h"><div className="card-t"><Icon name="chart" /> Việc hoàn thành mỗi tuần</div><span className="small muted">8 tuần gần nhất</span></div>
          <div className="card-b"><MiniBars data={weeks} valueKey="value" /></div>
        </section>
        <section className="card">
          <div className="card-h"><div className="card-t"><Icon name="flag-check" /> Việc hoàn thành mỗi sprint</div><span className="small muted">thay cho velocity (dự án không dùng story point)</span></div>
          <div className="card-b">{perSprint.length ? <MiniBars data={perSprint} valueKey="value" /> : <EmptyLine icon="timer" text="Chưa có sprint." />}</div>
        </section>
      </div>

      <section className="card">
        <div className="card-h"><div className="card-t"><Icon name="users" /> Khối lượng theo thành viên</div></div>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Thành viên</th><th>Vai trò</th><th className="ta-r">Đang mở</th><th className="ta-r">Chờ duyệt</th><th className="ta-r">Trễ hạn</th><th className="ta-r">Hoàn thành</th><th style={{ width: 200 }}>Tỷ lệ hoàn thành</th></tr></thead>
            <tbody>
              {load.map((m) => (
                <tr key={m.userId}>
                  <td><span className="row g8"><Avatar id={m.userId} name={m.fullName} /> {m.fullName}</span></td>
                  <td className="muted">{m.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}</td>
                  <td className="ta-r num">{m.open}</td>
                  <td className="ta-r num">{m.review}</td>
                  <td className={`ta-r num${m.late ? ' t-bad strong' : ''}`}>{m.late}</td>
                  <td className="ta-r num">{m.done}</td>
                  <td><ProgressBar value={m.done} total={m.total} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div className="card-h"><div className="card-t"><Icon name="squares" /> Phân bố trạng thái</div></div>
        <div className="card-b">
          <StatusStack counts={Object.fromEntries(['todo', 'doing', 'review', 'done'].map((st) => [st, tasks.filter((t) => t.status === st).length]))} />
        </div>
      </section>
    </div>
  );
}

