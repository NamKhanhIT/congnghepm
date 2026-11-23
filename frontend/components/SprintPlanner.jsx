'use client';

// Tab Sprint: dải sprint, chi tiết sprint đang chọn, backlog bên cạnh
import { useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon.jsx';
import { Drawer, StatusPill } from './Bits.jsx';
import { DateField } from '../lib/date-fields.mjs';
import { formatVnDate } from '../lib/vn-datetime.mjs';
import { dueMeta, priorityMeta } from '../lib/constants.mjs';
import { sprintRemaining } from '../lib/ui.mjs';

const STATUS_TEXT = { active: 'Đang chạy', planned: 'Kế hoạch', completed: 'Đã xong' };
const STATUS_ORDER = { doing: 0, review: 1, todo: 2, done: 3 };

// Sprint mặc định: đang chạy, rồi kế hoạch gần nhất, rồi sprint mới kết thúc
function pickDefault(sprints) {
  const byStart = [...sprints].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
  return byStart.find((s) => s.status === 'active')
    ?? byStart.find((s) => s.status === 'planned')
    ?? byStart[byStart.length - 1]
    ?? null;
}

function readSprintParam() {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get('sprint');
}

function writeSprintParam(id) {
  const params = new URLSearchParams(window.location.search);
  if (id) params.set('sprint', id); else params.delete('sprint');
  window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
}

export default function SprintPlanner({
  sprints, tasks, canManage, busy,
  sprintForm, setSprintForm, showCreate, setShowCreate, onCreate,
  onStart, onComplete, onAssign, onOpenTask,
}) {
  const ordered = useMemo(
    () => [...sprints].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate))),
    [sprints],
  );
  const [selectedId, setSelectedId] = useState(null);
  const [query, setQuery] = useState('');

  // Chọn sprint theo ?sprint= hoặc mặc định
  useEffect(() => {
    if (selectedId && sprints.some((s) => s.id === selectedId)) return;
    const wanted = readSprintParam();
    const found = sprints.find((s) => s.id === wanted) ?? pickDefault(sprints);
    setSelectedId(found?.id ?? null);
  }, [sprints, selectedId]);

  const select = (id) => { setSelectedId(id); writeSprintParam(id); };

  const sprint = sprints.find((s) => s.id === selectedId) ?? null;
  const stats = useMemo(() => {
    const map = {};
    for (const s of sprints) map[s.id] = { total: 0, done: 0 };
    for (const t of tasks) if (t.sprintId && map[t.sprintId]) {
      map[t.sprintId].total += 1;
      if (t.status === 'done') map[t.sprintId].done += 1;
    }
    return map;
  }, [sprints, tasks]);

  const sprintTasks = useMemo(
    () => tasks.filter((t) => t.sprintId === selectedId)
      .sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) || a.number - b.number),
    [tasks, selectedId],
  );
  const backlog = useMemo(() => {
    const term = query.trim().toLowerCase();
    return tasks
      .filter((t) => !t.sprintId && t.status !== 'done')
      .filter((t) => !term || t.code.toLowerCase().includes(term) || t.title.toLowerCase().includes(term))
      .sort((a, b) => a.number - b.number);
  }, [tasks, query]);

  const done = sprintTasks.filter((t) => t.status === 'done').length;
  const open = sprintTasks.length - done;
  const overdue = sprintTasks.filter((t) => dueMeta(t.dueAt, t.status).cls.includes('bad')).length;
  const pct = sprintTasks.length ? Math.round((done / sprintTasks.length) * 100) : 0;
  const canMoveInto = canManage && sprint && sprint.status !== 'completed';
  const remaining = sprint && sprint.status !== 'completed' ? sprintRemaining(sprint.endDate) : '';

  return (
    <div className="sp-plan">
      <div className="sp-top">
        <div>
          <h2 className="sp-h">Sprint</h2>
          <p className="small muted">Chọn một sprint để xem tiến độ và sắp việc từ backlog.</p>
        </div>
        {canManage ? (
          <button type="button" className="btn btn-p btn-sm" onClick={() => setShowCreate(true)}>
            <Icon name="plus" size="sm" /> Tạo sprint
          </button>
        ) : null}
      </div>

      {ordered.length === 0 ? (
        <section className="card">
          <div className="statebox">
            <div className="ei"><Icon name="calendar" size="lg" /></div>
            <h3>Chưa có sprint</h3>
            <p>Tạo sprint để gom công việc theo từng chu kỳ.</p>
            {canManage ? <button type="button" className="btn btn-p" onClick={() => setShowCreate(true)}>Tạo sprint</button> : null}
          </div>
        </section>
      ) : (
        <>
          <div className="sp-rail" role="tablist" aria-label="Danh sách sprint">
            {ordered.map((s) => {
              const st = stats[s.id] ?? { total: 0, done: 0 };
              const p = st.total ? Math.round((st.done / st.total) * 100) : 0;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={s.id === selectedId}
                  className={`sp-chip is-${s.status}${s.id === selectedId ? ' on' : ''}`}
                  onClick={() => select(s.id)}
                >
                  <span className="sp-chip-s">{STATUS_TEXT[s.status] ?? s.status}</span>
                  <span className="sp-chip-n">{s.name}</span>
                  <span className="sp-chip-d num">{formatVnDate(s.startDate)} đến {formatVnDate(s.endDate)}</span>
                  <span className="sp-chip-p">
                    <span className="prog"><i style={{ width: `${p}%` }} /></span>
                    <span className="num">{st.done}/{st.total}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="sp-body">
            {sprint ? (
              <section className="card sp-detail" aria-label={`Chi tiết ${sprint.name}`}>
                <header className="sp-dh">
                  <div className="sp-dh-t">
                    <h3>{sprint.name}</h3>
                    <p className="small muted">
                      {formatVnDate(sprint.startDate)} đến {formatVnDate(sprint.endDate)}
                      {remaining ? <span className={remaining.startsWith('quá hạn') ? ' t-bad strong' : ''}>, {remaining}</span> : null}
                    </p>
                  </div>
                  <div className="row g8">
                    <span className={`badge ${sprint.status === 'active' ? 'b-ok' : sprint.status === 'completed' ? 'b-neu' : 'b-warn'}`}>{STATUS_TEXT[sprint.status]}</span>
                    {canManage && sprint.status === 'planned' ? <button type="button" className="btn btn-sm btn-p" onClick={() => onStart(sprint)}>Bắt đầu sprint</button> : null}
                    {canManage && sprint.status === 'active' ? <button type="button" className="btn btn-sm" onClick={() => onComplete(sprint)}>Kết thúc sprint</button> : null}
                  </div>
                </header>

                <p className="sp-goal">{sprint.goal || 'Chưa có mục tiêu cho sprint này.'}</p>

                <dl className="sp-figs">
                  <div><dt>Tổng việc</dt><dd className="num">{sprintTasks.length}</dd></div>
                  <div><dt>Đã xong</dt><dd className="num">{done}</dd></div>
                  <div><dt>Còn dở</dt><dd className="num">{open}</dd></div>
                  <div className={overdue ? 'bad' : ''}><dt>Quá hạn</dt><dd className="num">{overdue}</dd></div>
                </dl>
                <div className="sp-prog">
                  <span className={`prog${pct === 100 && sprintTasks.length ? ' ok' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Tiến độ sprint"><i style={{ width: `${pct}%` }} /></span>
                  <span className="num small">{pct}%</span>
                </div>

                {sprintTasks.length === 0 ? (
                  <div className="sp-empty">
                    <p>Sprint chưa có công việc.</p>
                    {canMoveInto ? <p className="small muted">Chọn “Đưa vào” ở backlog bên cạnh để thêm việc.</p> : null}
                  </div>
                ) : (
                  <div className="tbl-wrap">
                    <table className="tbl sp-tbl">
                      <thead>
                        <tr>
                          <th>Mã</th><th>Công việc</th><th>Phụ trách</th><th>Trạng thái</th><th>Hạn</th>
                          {canManage ? <th className="ta-r">Chuyển</th> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {sprintTasks.map((task) => {
                          const due = dueMeta(task.dueAt, task.status);
                          return (
                            <tr key={task.id} className={task.status === 'done' ? 'is-done' : ''}>
                              <td className="nw"><span className="mono">{task.code}</span></td>
                              <td className="sp-title">
                                <button type="button" className="sp-link" onClick={() => onOpenTask(task.id)}>{task.title}</button>
                              </td>
                              <td className="nw small">{task.assigneeName ?? <span className="muted">Chưa giao</span>}</td>
                              <td className="nw"><StatusPill status={task.status} /></td>
                              <td className="nw"><span className={due.cls}>{due.text}</span></td>
                              {canManage ? (
                                <td className="ta-r nw">
                                  <select
                                    className="select sp-move"
                                    value={task.sprintId ?? ''}
                                    aria-label={`Chuyển ${task.code} sang sprint khác`}
                                    onChange={(e) => onAssign(task, e.target.value)}
                                  >
                                    {ordered.map((s) => <option key={s.id} value={s.id} disabled={s.status === 'completed' && s.id !== task.sprintId}>{s.name}</option>)}
                                    <option value="">Gỡ khỏi sprint</option>
                                  </select>
                                </td>
                              ) : null}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : null}

            <aside className="card sp-backlog" aria-label="Backlog">
              <header className="sp-bh">
                <h3>Backlog <span className="muted num">{backlog.length}</span></h3>
                <p className="small muted">Việc chưa xong, chưa vào sprint nào.</p>
              </header>
              <label className="lk-search sp-bsearch">
                <Icon name="search" size="sm" />
                <input type="search" className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm mã hoặc tên việc" aria-label="Tìm trong backlog" />
              </label>
              {backlog.length === 0 ? (
                <p className="sp-empty small muted">{query ? 'Không có việc nào khớp.' : 'Mọi việc chưa xong đều đã nằm trong sprint.'}</p>
              ) : (
                <ul className="sp-blist">
                  {backlog.map((task) => {
                    const pr = priorityMeta(task.priority);
                    return (
                      <li key={task.id}>
                        <div className="sp-bi">
                          <button type="button" className="sp-link" onClick={() => onOpenTask(task.id)}>
                            <span className="mono small">{task.code}</span> {task.title}
                          </button>
                          <span className={`pri ${pr.cls}`}>{pr.label}</span>
                        </div>
                        {canMoveInto ? (
                          <button type="button" className="btn btn-sm" onClick={() => onAssign(task, sprint.id)} title={`Đưa vào ${sprint.name}`}>
                            <Icon name="plus" size="sm" /> Đưa vào
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )}
              {canManage && sprint?.status === 'completed' ? <p className="small muted sp-note">Sprint đã kết thúc, chọn sprint khác để đưa việc vào.</p> : null}
            </aside>
          </div>
        </>
      )}

      <Drawer
        open={showCreate}
        title="Tạo sprint"
        subtitle="Sprint mới ở trạng thái kế hoạch cho tới khi bấm Bắt đầu."
        onClose={() => setShowCreate(false)}
        footer={(
          <>
            <button type="button" className="btn" onClick={() => setShowCreate(false)}>Huỷ</button>
            <button type="button" className="btn btn-p" disabled={busy} onClick={onCreate}>{busy ? 'Đang tạo…' : 'Tạo sprint'}</button>
          </>
        )}
      >
        <div className="col g16">
          <div className="field">
            <label className="lbl" htmlFor="s-name">Tên sprint<span className="req">*</span></label>
            <input id="s-name" className="input" value={sprintForm.name} onChange={(e) => setSprintForm({ ...sprintForm, name: e.target.value })} />
          </div>
          <div className="field">
            <label className="lbl" htmlFor="s-goal">Mục tiêu</label>
            <textarea id="s-goal" className="textarea" value={sprintForm.goal} onChange={(e) => setSprintForm({ ...sprintForm, goal: e.target.value })} />
          </div>
          <div className="fgrid">
            <div className="field">
              <label className="lbl" htmlFor="s-start">Ngày bắt đầu<span className="req">*</span></label>
              <DateField id="s-start" iso value={sprintForm.startDate} onChange={(e) => setSprintForm({ ...sprintForm, startDate: e.target.value })} />
            </div>
            <div className="field">
              <label className="lbl" htmlFor="s-end">Ngày kết thúc<span className="req">*</span></label>
              <DateField id="s-end" iso value={sprintForm.endDate} onChange={(e) => setSprintForm({ ...sprintForm, endDate: e.target.value })} />
            </div>
          </div>
          <p className="hint">Ngày kết thúc không được trước ngày bắt đầu.</p>
        </div>
      </Drawer>
    </div>
  );
}
