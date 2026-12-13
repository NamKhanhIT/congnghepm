'use client';

// Tab Sprint: dải sprint, chi tiết sprint đang chọn, backlog bên cạnh
import { useEffect, useMemo, useState } from 'react';
import { Icon } from './Icon.jsx';
import { Drawer, StatusPill } from './Bits.jsx';
import { DateField } from '../lib/date-fields.mjs';
import { formatVnDate } from '../lib/vn-datetime.mjs';
import { dueMeta, itemTypeMeta, priorityMeta } from '../lib/constants.mjs';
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

// Tổng story point của danh sách việc (việc chưa ước lượng tính 0)
const sumPoints = (list) => list.reduce((total, t) => total + (t.storyPoints ?? 0), 0);

export default function SprintPlanner({
  sprints, tasks, perms, busy,
  sprintForm, setSprintForm, showCreate, setShowCreate, onCreate,
  onStart, onComplete, onUpdate, onDelete, onReorder, onAssign, onOpenTask,
}) {
  const ordered = useMemo(
    () => [...sprints].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate))),
    [sprints],
  );
  const [selectedId, setSelectedId] = useState(null);
  const [query, setQuery] = useState('');
  // Form sửa sprint, hộp kết thúc sprint, xác nhận xoá
  const [editing, setEditing] = useState(null);
  const [closing, setClosing] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Chọn sprint theo ?sprint= hoặc mặc định
  useEffect(() => {
    if (selectedId && sprints.some((s) => s.id === selectedId)) return;
    const wanted = readSprintParam();
    const found = sprints.find((s) => s.id === wanted) ?? pickDefault(sprints);
    setSelectedId(found?.id ?? null);
  }, [sprints, selectedId]);

  const select = (id) => { setSelectedId(id); writeSprintParam(id); setConfirmDelete(false); };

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
  // Backlog xếp theo thứ tự ưu tiên (backlogRank), việc trên cùng làm trước
  const fullBacklog = useMemo(
    () => tasks
      .filter((t) => !t.sprintId && t.status !== 'done')
      .sort((a, b) => (a.backlogRank ?? a.number) - (b.backlogRank ?? b.number) || a.number - b.number),
    [tasks],
  );
  const backlog = useMemo(() => {
    const term = query.trim().toLowerCase();
    return fullBacklog.filter((t) => !term || t.code.toLowerCase().includes(term) || t.title.toLowerCase().includes(term));
  }, [fullBacklog, query]);

  // Đổi chỗ một việc với việc liền trên/dưới rồi gửi cả danh sách
  const move = (task, step) => {
    const ids = fullBacklog.map((t) => t.id);
    const from = ids.indexOf(task.id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    onReorder(ids);
  };

  // Velocity: các sprint đã xong, điểm cam kết và điểm hoàn thành
  const velocity = useMemo(
    () => ordered.filter((s) => s.status === 'completed').slice(-6)
      .map((s) => ({ id: s.id, name: s.name, committed: s.committedPoints ?? 0, completed: s.completedPoints ?? 0 })),
    [ordered],
  );
  const velocityMax = Math.max(1, ...velocity.map((v) => Math.max(v.committed, v.completed)));
  const velocityAvg = velocity.length
    ? Math.round(velocity.reduce((total, v) => total + v.completed, 0) / velocity.length)
    : 0;

  const plannedOthers = ordered.filter((s) => s.status === 'planned' && s.id !== closing?.sprint.id);

  const done = sprintTasks.filter((t) => t.status === 'done').length;
  const open = sprintTasks.length - done;
  const overdue = sprintTasks.filter((t) => dueMeta(t.dueAt, t.status).cls.includes('bad')).length;
  const pct = sprintTasks.length ? Math.round((done / sprintTasks.length) * 100) : 0;
  const totalPoints = sumPoints(sprintTasks);
  const donePoints = sumPoints(sprintTasks.filter((t) => t.status === 'done'));
  const canMoveInto = perms.assign && sprint && sprint.status !== 'completed';

  const saveEdit = async () => {
    if (!editing.name.trim()) return;
    const ok = await onUpdate(sprint, {
      name: editing.name.trim(),
      goal: editing.goal.trim(),
      startDate: editing.startDate,
      endDate: editing.endDate,
    });
    if (ok) setEditing(null);
  };
  const remaining = sprint && sprint.status !== 'completed' ? sprintRemaining(sprint.endDate) : '';

  return (
    <div className="sp-plan">
      <div className="sp-top">
        <div>
          <h2 className="sp-h">Sprint</h2>
          <p className="small muted">Chọn một sprint để xem tiến độ và sắp việc từ backlog.</p>
        </div>
        {perms.create ? (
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
            {perms.create ? <button type="button" className="btn btn-p" onClick={() => setShowCreate(true)}>Tạo sprint</button> : null}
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
                  <div className="row g8 wrap">
                    <span className={`badge ${sprint.status === 'active' ? 'b-ok' : sprint.status === 'completed' ? 'b-neu' : 'b-warn'}`}>{STATUS_TEXT[sprint.status]}</span>
                    {perms.edit && sprint.status !== 'completed' ? (
                      <button type="button" className="btn btn-sm" onClick={() => setEditing({
                        name: sprint.name, goal: sprint.goal ?? '', startDate: sprint.startDate, endDate: sprint.endDate,
                      })}><Icon name="edit" size="sm" /> Sửa</button>
                    ) : null}
                    {perms.remove && sprint.status === 'planned' ? (
                      <button type="button" className="btn btn-sm btn-do" onClick={() => setConfirmDelete(true)}><Icon name="trash" size="sm" /> Xoá</button>
                    ) : null}
                    {perms.start && sprint.status === 'planned' ? <button type="button" className="btn btn-sm btn-p" onClick={() => onStart(sprint)}>Bắt đầu sprint</button> : null}
                    {perms.complete && sprint.status === 'active' ? (
                      <button type="button" className="btn btn-sm" onClick={() => setClosing({ sprint, target: '' })}>Kết thúc sprint</button>
                    ) : null}
                  </div>
                </header>

                {confirmDelete && sprint.status === 'planned' ? (
                  <div className="sp-confirm" role="alert">
                    <p className="small">Xoá <b>{sprint.name}</b>? {sprintTasks.length} công việc trong sprint sẽ quay về Backlog, không mất việc nào.</p>
                    <div className="row g8">
                      <button type="button" className="btn btn-sm btn-d" onClick={() => { setConfirmDelete(false); onDelete(sprint); }}>Xoá sprint</button>
                      <button type="button" className="btn btn-sm" onClick={() => setConfirmDelete(false)}>Hủy</button>
                    </div>
                  </div>
                ) : null}

                <p className="sp-goal">{sprint.goal || 'Chưa có mục tiêu cho sprint này.'}</p>

                <dl className="sp-figs">
                  <div><dt>Tổng việc</dt><dd className="num">{sprintTasks.length}</dd></div>
                  <div><dt>Đã xong</dt><dd className="num">{done}</dd></div>
                  <div><dt>Còn dở</dt><dd className="num">{open}</dd></div>
                  <div className={overdue ? 'bad' : ''}><dt>Quá hạn</dt><dd className="num">{overdue}</dd></div>
                  <div><dt>Story point</dt><dd className="num">{donePoints}/{totalPoints}</dd></div>
                </dl>
                {sprint.status === 'completed' && sprint.committedPoints != null ? (
                  <p className="small muted">Lúc bắt đầu cam kết {sprint.committedPoints} điểm, kết thúc làm xong {sprint.completedPoints ?? 0} điểm.</p>
                ) : null}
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
                          <th>Mã</th><th>Công việc</th><th>Điểm</th><th>Phụ trách</th><th>Trạng thái</th><th>Hạn</th>
                          {perms.assign ? <th className="ta-r">Chuyển</th> : null}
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
                              <td className="nw num">{task.storyPoints ?? <span className="muted">—</span>}</td>
                              <td className="nw small">{task.assigneeName ?? <span className="muted">Chưa giao</span>}</td>
                              <td className="nw"><StatusPill status={task.status} /></td>
                              <td className="nw"><span className={due.cls}>{due.text}</span></td>
                              {perms.assign ? (
                                <td className="ta-r nw">
                                  <select
                                    className="select sp-move"
                                    disabled={sprint.status === 'completed'}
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
                <p className="small muted">Việc chưa vào sprint, xếp theo thứ tự ưu tiên. {sumPoints(fullBacklog)} điểm.</p>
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
                    const type = itemTypeMeta(task.itemType);
                    const index = fullBacklog.indexOf(task);
                    return (
                      <li key={task.id}>
                        {perms.reorder && !query ? (
                          <span className="sp-order">
                            <button type="button" className="btn btn-ic btn-xs btn-g" disabled={index === 0} onClick={() => move(task, -1)} aria-label={`Đưa ${task.code} lên`}>
                              <Icon name="arrow-u" size="sm" />
                            </button>
                            <button type="button" className="btn btn-ic btn-xs btn-g" disabled={index === fullBacklog.length - 1} onClick={() => move(task, 1)} aria-label={`Đưa ${task.code} xuống`}>
                              <Icon name="arrow-d" size="sm" />
                            </button>
                          </span>
                        ) : null}
                        <div className="sp-bi">
                          <button type="button" className="sp-link" onClick={() => onOpenTask(task.id)}>
                            <span className="mono small">{task.code}</span> {task.title}
                          </button>
                          <span className="row g6">
                            <span className={`pri ${pr.cls}`}>{pr.label}</span>
                            <span className={`badge ${type.badge}`}>{type.label}</span>
                            {task.storyPoints != null ? <span className="badge b-neu num">{task.storyPoints} điểm</span> : null}
                          </span>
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
              {perms.assign && sprint?.status === 'completed' ? <p className="small muted sp-note">Sprint đã kết thúc, chọn sprint khác để đưa việc vào.</p> : null}
            </aside>
          </div>

          <section className="card" aria-label="Velocity">
            <div className="card-h">
              <div className="card-t"><Icon name="trend" /> Velocity của nhóm</div>
              {velocity.length ? <span className="small muted">Trung bình {velocityAvg} điểm mỗi sprint</span> : null}
            </div>
            <div className="card-b">
              {velocity.length === 0 ? (
                <p className="small muted">Chưa có sprint nào kết thúc. Velocity được tính khi kết thúc sprint: điểm của các việc đã xong.</p>
              ) : (
                <>
                  <ul className="vel">
                    {velocity.map((v) => (
                      <li key={v.id}>
                        <span className="vel-n ell">{v.name}</span>
                        <span className="vel-bars">
                          <span className="vel-bar vel-c" style={{ width: `${(v.committed / velocityMax) * 100}%` }} />
                          <span className="vel-bar vel-d" style={{ width: `${(v.completed / velocityMax) * 100}%` }} />
                        </span>
                        <span className="num small">{v.completed}/{v.committed}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="small muted vel-key"><span className="vel-sw vel-c" /> Cam kết lúc bắt đầu <span className="vel-sw vel-d" /> Làm xong</p>
                </>
              )}
            </div>
          </section>
        </>
      )}

      <Drawer
        open={Boolean(closing)}
        title={closing ? `Kết thúc ${closing.sprint.name}` : ''}
        subtitle="Việc chưa xong sẽ được chuyển đi, sprint đã kết thúc thì không sửa được nữa."
        onClose={() => setClosing(null)}
        footer={(
          <>
            <button type="button" className="btn" onClick={() => setClosing(null)}>Huỷ</button>
            <button type="button" className="btn btn-p" disabled={busy} onClick={() => { onComplete(closing.sprint, closing.target); setClosing(null); }}>Kết thúc sprint</button>
          </>
        )}
      >
        {closing ? (() => {
          const left = tasks.filter((t) => t.sprintId === closing.sprint.id && t.status !== 'done');
          return (
            <div className="col g12">
              <p className="small">
                Còn <b>{left.length}</b> việc chưa xong ({sumPoints(left)} điểm). Các việc đã xong được tính vào velocity.
              </p>
              <div className="field">
                <label className="lbl" htmlFor="s-moveto">Chuyển việc chưa xong sang</label>
                <select id="s-moveto" className="select" value={closing.target} onChange={(e) => setClosing({ ...closing, target: e.target.value })}>
                  <option value="">Backlog</option>
                  {plannedOthers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                {plannedOthers.length === 0 ? <div className="hint">Chưa có sprint kế hoạch nào, việc dở sẽ về Backlog.</div> : null}
              </div>
            </div>
          );
        })() : null}
      </Drawer>

      <Drawer
        open={Boolean(editing)}
        title="Sửa sprint"
        subtitle={sprint?.status === 'active' ? 'Sprint đang chạy, đổi ngày cẩn thận.' : 'Sprint đang ở trạng thái kế hoạch.'}
        onClose={() => setEditing(null)}
        footer={(
          <>
            <button type="button" className="btn" onClick={() => setEditing(null)}>Huỷ</button>
            <button type="button" className="btn btn-p" disabled={busy || !editing?.name.trim()} onClick={saveEdit}>Lưu</button>
          </>
        )}
      >
        {editing ? (
          <div className="col g16">
            <div className="field">
              <label className="lbl" htmlFor="se-name">Tên sprint<span className="req">*</span></label>
              <input id="se-name" className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            </div>
            <div className="field">
              <label className="lbl" htmlFor="se-goal">Mục tiêu</label>
              <textarea id="se-goal" className="textarea" value={editing.goal} onChange={(e) => setEditing({ ...editing, goal: e.target.value })} />
            </div>
            <div className="fgrid">
              <div className="field">
                <label className="lbl" htmlFor="se-start">Ngày bắt đầu</label>
                <DateField id="se-start" iso value={editing.startDate} onChange={(e) => setEditing({ ...editing, startDate: e.target.value })} />
              </div>
              <div className="field">
                <label className="lbl" htmlFor="se-end">Ngày kết thúc</label>
                <DateField id="se-end" iso value={editing.endDate} onChange={(e) => setEditing({ ...editing, endDate: e.target.value })} />
              </div>
            </div>
          </div>
        ) : null}
      </Drawer>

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
