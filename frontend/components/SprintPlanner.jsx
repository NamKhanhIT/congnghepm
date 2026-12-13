'use client';

// Tab Sprint: dải sprint, vòng đời sprint, backlog kéo việc hàng loạt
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

function SprintFormFields({ idPrefix, form, setForm, lockDates = false }) {
  return (
    <div className="col g16">
      <div className="field">
        <label className="lbl" htmlFor={`${idPrefix}-name`}>Tên sprint<span className="req">*</span></label>
        <input id={`${idPrefix}-name`} className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </div>
      <div className="field">
        <label className="lbl" htmlFor={`${idPrefix}-goal`}>Mục tiêu</label>
        <textarea id={`${idPrefix}-goal`} className="textarea" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} />
      </div>
      <div className="fgrid">
        <div className="field">
          <label className="lbl" htmlFor={`${idPrefix}-start`}>Ngày bắt đầu<span className="req">*</span></label>
          <DateField id={`${idPrefix}-start`} iso disabled={lockDates} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
        </div>
        <div className="field">
          <label className="lbl" htmlFor={`${idPrefix}-end`}>Ngày kết thúc<span className="req">*</span></label>
          <DateField id={`${idPrefix}-end`} iso disabled={lockDates} value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
        </div>
      </div>
      <p className="hint">{lockDates ? 'Sprint đã kết thúc: chỉ có thể đổi tên và mục tiêu.' : 'Ngày kết thúc không được trước ngày bắt đầu.'}</p>
    </div>
  );
}

export default function SprintPlanner({
  sprints, tasks, canManage = false, perms, busy,
  sprintForm, setSprintForm, showCreate, setShowCreate, onCreate,
  onUpdate, onDelete, onStart, onComplete, onAssign, onBatchAssign, onOpenTask,
}) {
  const canCreate = perms?.create ?? canManage;
  const canEdit = perms?.edit ?? canManage;
  const canStart = perms?.start ?? canManage;
  const canComplete = perms?.complete ?? canManage;
  const canAssign = perms?.assign ?? canManage;

  const ordered = useMemo(
    () => [...sprints].sort((a, b) => String(a.startDate).localeCompare(String(b.startDate))),
    [sprints],
  );
  const [selectedId, setSelectedId] = useState(null);
  const [query, setQuery] = useState('');
  const [selectedTaskIds, setSelectedTaskIds] = useState([]);

  // Drawer sửa / kết thúc / xoá sprint
  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', goal: '', startDate: '', endDate: '' });
  const [completing, setCompleting] = useState(null);
  const [moveMode, setMoveMode] = useState('backlog');
  const [targetSprintId, setTargetSprintId] = useState('');
  const [deleting, setDeleting] = useState(null);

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

  // Đồng bộ lựa chọn khi danh sách backlog thay đổi
  useEffect(() => {
    const visibleSet = new Set(backlog.map((t) => t.id));
    setSelectedTaskIds((prev) => prev.filter((id) => visibleSet.has(id)));
  }, [backlog]);

  const done = sprintTasks.filter((t) => t.status === 'done').length;
  const open = sprintTasks.length - done;
  const overdue = sprintTasks.filter((t) => dueMeta(t.dueAt, t.status).cls.includes('bad')).length;
  const pct = sprintTasks.length ? Math.round((done / sprintTasks.length) * 100) : 0;
  const canMoveInto = canAssign && sprint && sprint.status !== 'completed';
  const remaining = sprint && sprint.status !== 'completed' ? sprintRemaining(sprint.endDate) : '';

  const plannedTargets = useMemo(
    () => ordered.filter((s) => s.id !== completing?.id && s.status !== 'completed'),
    [ordered, completing?.id],
  );

  const openEditDrawer = (s) => {
    setEditing(s);
    setEditForm({ name: s.name, goal: s.goal ?? '', startDate: s.startDate, endDate: s.endDate });
  };

  const openCompleteDrawer = (s) => {
    const openCount = tasks.filter((t) => t.sprintId === s.id && t.status !== 'done').length;
    setCompleting(s);
    setMoveMode(openCount > 0 ? 'backlog' : 'keep');
    const firstTarget = ordered.find((x) => x.id !== s.id && x.status === 'planned');
    setTargetSprintId(firstTarget?.id ?? '');
  };

  const toggleSelectTask = (taskId) => {
    setSelectedTaskIds((prev) => (prev.includes(taskId) ? prev.filter((x) => x !== taskId) : [...prev, taskId]));
  };

  const toggleSelectAll = () => {
    if (selectedTaskIds.length === backlog.length) setSelectedTaskIds([]);
    else setSelectedTaskIds(backlog.map((t) => t.id));
  };

  const handleBatchAssign = async () => {
    if (!canMoveInto || selectedTaskIds.length === 0) return;
    const ok = await onBatchAssign?.(selectedTaskIds, sprint.id);
    if (ok !== false) setSelectedTaskIds([]);
  };

  return (
    <div className="sp-plan">
      <div className="sp-top">
        <div>
          <h2 className="sp-h">Sprint</h2>
          <p className="small muted">Chọn một sprint để quản lý chu kỳ, theo dõi tiến độ và sắp việc từ backlog.</p>
        </div>
        {canCreate ? (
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
            {canCreate ? <button type="button" className="btn btn-p" onClick={() => setShowCreate(true)}>Tạo sprint</button> : null}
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
                    {canEdit ? (
                      <button type="button" className="btn btn-sm" onClick={() => openEditDrawer(sprint)}>
                        <Icon name="edit" size="sm" /> Sửa
                      </button>
                    ) : null}
                    {canEdit && sprint.status !== 'active' ? (
                      <button type="button" className="btn btn-sm btn-do" onClick={() => setDeleting(sprint)}>
                        <Icon name="trash" size="sm" /> Xoá
                      </button>
                    ) : null}
                    {canStart && sprint.status === 'planned' ? (
                      <button type="button" className="btn btn-sm btn-p" onClick={() => onStart(sprint)}>Bắt đầu sprint</button>
                    ) : null}
                    {canComplete && sprint.status === 'active' ? (
                      <button type="button" className="btn btn-sm btn-p" onClick={() => openCompleteDrawer(sprint)}>Kết thúc sprint</button>
                    ) : null}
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
                    {canMoveInto ? <p className="small muted">Chọn “Đưa vào” hoặc tích nhiều việc ở backlog bên cạnh để thêm việc.</p> : null}
                  </div>
                ) : (
                  <div className="tbl-wrap">
                    <table className="tbl sp-tbl">
                      <thead>
                        <tr>
                          <th>Mã</th><th>Công việc</th><th>Phụ trách</th><th>Trạng thái</th><th>Hạn</th>
                          {canAssign ? <th className="ta-r">Chuyển</th> : null}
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
                                {(task.attachmentCount > 0 || task.commitCount > 0) ? (
                                  <span className="row g8 small muted" style={{ marginTop: 2 }}>
                                    {task.attachmentCount > 0 ? <span className="row g4"><Icon name="clip" size="sm" />{task.attachmentCount}</span> : null}
                                    {task.commitCount > 0 ? <span className="row g4"><Icon name="git-commit" size="sm" />{task.commitCount}</span> : null}
                                  </span>
                                ) : null}
                              </td>
                              <td className="nw small">{task.assigneeName ?? <span className="muted">Chưa giao</span>}</td>
                              <td className="nw"><StatusPill status={task.status} /></td>
                              <td className="nw"><span className={due.cls}>{due.text}</span></td>
                              {canAssign ? (
                                <td className="ta-r nw">
                                  <select
                                    className="select sp-move"
                                    value={task.sprintId ?? ''}
                                    aria-label={`Chuyển ${task.code} sang sprint khác`}
                                    onChange={(e) => onAssign(task, e.target.value)}
                                  >
                                    {ordered.map((s) => (
                                      <option key={s.id} value={s.id} disabled={s.status === 'completed' && s.id !== task.sprintId}>{s.name}</option>
                                    ))}
                                    <option value="">Đưa về Backlog</option>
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
                <div className="row-b g8">
                  <h3>Backlog <span className="muted num">{backlog.length}</span></h3>
                  {canMoveInto && backlog.length > 0 ? (
                    <button type="button" className="btn btn-xs btn-g" onClick={toggleSelectAll}>
                      {selectedTaskIds.length === backlog.length ? 'Bỏ chọn' : 'Chọn hết'}
                    </button>
                  ) : null}
                </div>
                <p className="small muted">Việc chưa xong, chưa vào sprint nào.</p>
              </header>
              <label className="lk-search sp-bsearch">
                <Icon name="search" size="sm" />
                <input type="search" className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm mã hoặc tên việc" aria-label="Tìm trong backlog" />
              </label>
              {canMoveInto && selectedTaskIds.length > 0 ? (
                <div className="row-b g8" style={{ padding: '6px 0' }}>
                  <span className="small strong">Đã chọn {selectedTaskIds.length} việc</span>
                  <button type="button" className="btn btn-sm btn-p" disabled={busy} onClick={handleBatchAssign}>
                    <Icon name="plus" size="sm" /> Đưa vào {sprint.name}
                  </button>
                </div>
              ) : null}
              {backlog.length === 0 ? (
                <p className="sp-empty small muted">{query ? 'Không có việc nào khớp.' : 'Mọi việc chưa xong đều đã nằm trong sprint.'}</p>
              ) : (
                <ul className="sp-blist">
                  {backlog.map((task) => {
                    const pr = priorityMeta(task.priority);
                    const checked = selectedTaskIds.includes(task.id);
                    return (
                      <li key={task.id}>
                        <div className="sp-bi">
                          <div className="row g8">
                            {canMoveInto ? (
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleSelectTask(task.id)}
                                aria-label={`Chọn ${task.code}`}
                                style={{ accentColor: 'var(--primary)', width: 16, height: 16 }}
                              />
                            ) : null}
                            <button type="button" className="sp-link" onClick={() => onOpenTask(task.id)}>
                              <span className="mono small">{task.code}</span> {task.title}
                            </button>
                          </div>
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
              {canAssign && sprint?.status === 'completed' ? <p className="small muted sp-note">Sprint đã kết thúc, chọn sprint khác để đưa việc vào.</p> : null}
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
        <SprintFormFields idPrefix="sc" form={sprintForm} setForm={setSprintForm} />
      </Drawer>

      <Drawer
        open={Boolean(editing)}
        title="Chỉnh sửa sprint"
        subtitle={editing?.name ?? ''}
        onClose={() => setEditing(null)}
        footer={(
          <>
            <button type="button" className="btn" onClick={() => setEditing(null)}>Huỷ</button>
            <button
              type="button"
              className="btn btn-p"
              disabled={busy}
              onClick={async () => {
                if (!editing) return;
                const ok = await onUpdate?.(editing.id, editForm);
                if (ok !== false) setEditing(null);
              }}
            >
              {busy ? 'Đang lưu…' : 'Lưu thay đổi'}
            </button>
          </>
        )}
      >
        <SprintFormFields idPrefix="se" form={editForm} setForm={setEditForm} lockDates={editing?.status === 'completed'} />
      </Drawer>

      <Drawer
        open={Boolean(completing)}
        title={`Kết thúc ${completing?.name ?? 'sprint'}`}
        subtitle="Tổng kết sprint và quyết định xử lý công việc còn dang dở."
        onClose={() => setCompleting(null)}
        footer={(
          <>
            <button type="button" className="btn" onClick={() => setCompleting(null)}>Huỷ</button>
            <button
              type="button"
              className="btn btn-p"
              disabled={busy || (moveMode === 'sprint' && !targetSprintId)}
              onClick={async () => {
                if (!completing) return;
                const ok = await onComplete(completing, {
                  moveUnfinishedTo: moveMode,
                  targetSprintId: moveMode === 'sprint' ? targetSprintId : null,
                });
                if (ok !== false) setCompleting(null);
              }}
            >
              {busy ? 'Đang kết thúc…' : 'Xác nhận kết thúc'}
            </button>
          </>
        )}
      >
        {completing ? (() => {
          const total = tasks.filter((t) => t.sprintId === completing.id).length;
          const finished = tasks.filter((t) => t.sprintId === completing.id && t.status === 'done').length;
          const unfinished = total - finished;
          return (
            <div className="col g16">
              <div className="banner banner-i">
                Sprint hiện có <b>{finished}/{total}</b> công việc hoàn thành
                {unfinished > 0 ? <> và <b>{unfinished}</b> công việc chưa xong.</> : '.'}
              </div>
              {unfinished > 0 ? (
                <div className="col g12">
                  <div className="lbl">Xử lý {unfinished} công việc chưa hoàn thành</div>
                  <label className="row g8">
                    <input type="radio" name="mv" checked={moveMode === 'backlog'} onChange={() => setMoveMode('backlog')} />
                    <span><b>Đưa về Backlog</b> — gỡ khỏi sprint để sắp xếp ở kỳ tiếp theo (khuyên dùng)</span>
                  </label>
                  <label className="row g8">
                    <input
                      type="radio"
                      name="mv"
                      disabled={plannedTargets.length === 0}
                      checked={moveMode === 'sprint'}
                      onChange={() => setMoveMode('sprint')}
                    />
                    <span><b>Chuyển sang sprint khác</b> {plannedTargets.length === 0 ? '(chưa có sprint kế hoạch)' : ''}</span>
                  </label>
                  {moveMode === 'sprint' && plannedTargets.length > 0 ? (
                    <select className="select" value={targetSprintId} onChange={(e) => setTargetSprintId(e.target.value)} aria-label="Sprint đích">
                      {plannedTargets.map((s) => <option key={s.id} value={s.id}>{s.name} ({formatVnDate(s.startDate)} – {formatVnDate(s.endDate)})</option>)}
                    </select>
                  ) : null}
                  <label className="row g8">
                    <input type="radio" name="mv" checked={moveMode === 'keep'} onChange={() => setMoveMode('keep')} />
                    <span><b>Giữ nguyên trong sprint đã xong</b> — chỉ đánh dấu sprint hoàn thành</span>
                  </label>
                </div>
              ) : (
                <p className="small muted">Tất cả công việc trong sprint đã hoàn thành. Bấm xác nhận để đóng sprint.</p>
              )}
            </div>
          );
        })() : null}
      </Drawer>

      <Drawer
        open={Boolean(deleting)}
        title={`Xoá ${deleting?.name ?? 'sprint'}?`}
        subtitle="Thao tác này không thể hoàn tác."
        onClose={() => setDeleting(null)}
        footer={(
          <>
            <button type="button" className="btn" onClick={() => setDeleting(null)}>Huỷ</button>
            <button
              type="button"
              className="btn btn-d"
              disabled={busy}
              onClick={async () => {
                if (!deleting) return;
                const ok = await onDelete?.(deleting.id);
                if (ok !== false) setDeleting(null);
              }}
            >
              {busy ? 'Đang xoá…' : 'Xoá sprint'}
            </button>
          </>
        )}
      >
        <p className="small">
          Toàn bộ công việc hiện nằm trong sprint này sẽ được đưa tự động về <b>Backlog</b> (không bị xoá công việc).
        </p>
      </Drawer>
    </div>
  );
}
