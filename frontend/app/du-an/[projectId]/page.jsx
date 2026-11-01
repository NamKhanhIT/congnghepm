'use client';

import { useRouter } from 'next/navigation';
import { use, useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import Shell from '../../../components/Shell.jsx';
import TaskBoard from '../../../components/TaskBoard.jsx';
import { useSession } from '../../../components/SessionProvider.jsx';
import { useToast } from '../../../components/ToastProvider.jsx';
import {
  avatarClass,
  dueMeta,
  formatDateTime,
  initials,
  priorityMeta,
  PROJECT_ROLES,
  statusMeta,
} from '../../../lib/constants.mjs';

const VIEWS = [
  { value: 'kanban', label: 'Kanban', icon: 'kanban' },
  { value: 'list', label: 'Danh sách', icon: 'list' },
  { value: 'sprint', label: 'Sprint', icon: 'calendar' },
  { value: 'members', label: 'Thành viên', icon: 'users' },
  { value: 'github', label: 'GitHub', icon: 'link' },
];

export default function ProjectPage({ params }) {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const { push } = useToast();

  // Next.js 16 truyền params dạng Promise, phải unwrap bằng use() trong client component.
  const { projectId } = use(params);

  const [project, setProject] = useState(null);
  const [members, setMembers] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [sprints, setSprints] = useState([]);
  const [repository, setRepository] = useState(null);
  const [commits, setCommits] = useState([]);
  const [history, setHistory] = useState([]);

  const [view, setView] = useState('kanban');
  const [loadingData, setLoadingData] = useState(true);
  const [openTaskId, setOpenTaskId] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [showSprint, setShowSprint] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', priority: 'medium', assigneeId: '', dueAt: '' });
  const [sprintForm, setSprintForm] = useState({ name: '', goal: '', startDate: '', endDate: '' });
  const [assignTaskId, setAssignTaskId] = useState('');
  const [memberPick, setMemberPick] = useState('');
  const [memberRole, setMemberRole] = useState('member');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoadingData(true);
    try {
      const [projectDto, memberRows, taskRows, sprintRows] = await Promise.all([
        api.get(`/projects/${projectId}`),
        api.get(`/projects/${projectId}/members`),
        api.get(`/projects/${projectId}/tasks?pageSize=100`),
        api.get(`/projects/${projectId}/sprints`),
      ]);
      setProject(projectDto);
      setMembers(memberRows);
      setTasks(taskRows.items);
      setSprints(sprintRows);

      try {
        const workspaceMembers = await api.get(`/workspaces/${projectDto.workspaceId}/members`);
        const inProject = new Set(memberRows.map((row) => row.userId));
        setCandidates(workspaceMembers.filter((row) => !inProject.has(row.userId)));
      } catch {
        setCandidates([]);
      }

      try {
        setRepository(await api.get(`/projects/${projectId}/github`));
      } catch {
        setRepository(null);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/dang-nhap');
        return;
      }
      push(error.message, 'err');
    } finally {
      setLoadingData(false);
    }
  }, [projectId, router, push]);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) {
      router.replace('/dang-nhap');
      return;
    }
    load();
  }, [user, sessionLoading, load]);

  const openTask = tasks.find((item) => item.id === openTaskId) ?? null;

  useEffect(() => {
    if (!openTaskId) return;
    let active = true;
    api.get(`/tasks/${openTaskId}/history`)
      .then((rows) => { if (active) setHistory(rows); })
      .catch(() => { if (active) setHistory([]); });
    return () => { active = false; };
  }, [openTaskId, tasks]);

  const canManage = project?.role === 'manager';

  const changeStatus = async (task, next) => {
    try {
      const updated = await api.post(`/tasks/${task.id}/status`, { status: next, version: task.version });
      setTasks((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      return 'ok';
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        push(error.message, 'warn');
        await load();
        return 'denied';
      }
      push(error.message, 'err');
      return 'denied';
    }
  };

  const createTask = async () => {
    if (!form.title.trim()) return push('Tiêu đề công việc không được để trống.', 'warn');
    setBusy(true);
    try {
      const created = await api.post(`/projects/${projectId}/tasks`, {
        title: form.title.trim(),
        description: form.description.trim(),
        priority: form.priority,
        assigneeId: form.assigneeId || null,
        dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : null,
      });
      setTasks((current) => [...current, created]);
      setForm({ title: '', description: '', priority: 'medium', assigneeId: '', dueAt: '' });
      setShowCreate(false);
      push(`Đã tạo ${created.code}`, 'ok');
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const createSprint = async () => {
    if (!sprintForm.name.trim()) return push('Tên sprint không được để trống.', 'warn');
    if (!sprintForm.startDate || !sprintForm.endDate) return push('Cần nhập ngày bắt đầu và kết thúc.', 'warn');
    setBusy(true);
    try {
      const created = await api.post(`/projects/${projectId}/sprints`, {
        name: sprintForm.name.trim(),
        goal: sprintForm.goal.trim(),
        startDate: sprintForm.startDate,
        endDate: sprintForm.endDate,
      });
      setSprints((current) => [...current, created]);
      setSprintForm({ name: '', goal: '', startDate: '', endDate: '' });
      setShowSprint(false);
      push('Đã tạo sprint', 'ok');
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const startSprint = async (sprint) => {
    try {
      await api.post(`/sprints/${sprint.id}/start`);
      push('Đã bắt đầu sprint', 'ok');
      load();
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const completeSprint = async (sprint) => {
    try {
      await api.post(`/sprints/${sprint.id}/complete`);
      push('Đã hoàn thành sprint', 'ok');
      load();
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const assignSprint = async (task, sprintId) => {
    try {
      const updated = await api.put(`/tasks/${task.id}/sprint`, { sprintId: sprintId || null, version: task.version });
      setTasks((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      push(sprintId ? 'Đã gán task vào sprint' : 'Đã gỡ task khỏi sprint', 'ok');
    } catch (error) {
      push(error.message, 'err');
      load();
    }
  };

  const addMember = async () => {
    if (!memberPick) return push('Hãy chọn người dùng cần thêm.', 'warn');
    try {
      await api.post(`/projects/${projectId}/members`, { userId: memberPick, role: memberRole });
      push('Đã thêm thành viên', 'ok');
      setMemberPick('');
      load();
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const loadCommits = async () => {
    try {
      setCommits(await api.get(`/projects/${projectId}/github/commits?unlinked=true`));
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const linkCommit = async (taskId, commitId) => {
    try {
      await api.post(`/tasks/${taskId}/commits`, { commitId });
      push('Đã liên kết commit với công việc', 'ok');
      loadCommits();
    } catch (error) {
      push(error.message, 'err');
    }
  };

  if (sessionLoading || loadingData || !project) {
    return (
      <Shell crumbs={[{ label: 'Dự án' }]}>
        <div className="col g16" aria-busy="true">
          <div className="skel" style={{ height: 30, width: 300 }} />
          <div className="card"><div className="card-b col g12"><div className="skel" /><div className="skel" style={{ width: '80%' }} /></div></div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell crumbs={[{ label: 'Dự án' }, { label: project.code }, { label: project.name }]}>
      <div className="phead">
        <div>
          <h1 className="ptitle">{project.name}</h1>
          <p className="psub">
            <span className="tagp">{project.code}</span> · {project.description || 'Chưa có mô tả.'}
          </p>
        </div>
        <div className="pact">
          <span className={`badge ${canManage ? 'b-info' : 'b-neu'}`}>{canManage ? 'Trưởng dự án' : 'Thành viên'}</span>
          <button className="btn btn-p" onClick={() => setShowCreate((value) => !value)}>
            <Icon name="plus" size="sm" /> Công việc mới
          </button>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {VIEWS.map((item) => (
          <button key={item.value} role="tab" aria-selected={view === item.value} className={`tab${view === item.value ? ' on' : ''}`} onClick={() => setView(item.value)}>
            <Icon name={item.icon} size="sm" /> {item.label}
            {item.value === 'kanban' ? <span className="cnt">{tasks.length}</span> : null}
          </button>
        ))}
      </div>

      {showCreate ? (
        <section className="card">
          <div className="card-h"><div className="card-t"><Icon name="tasks" /> Tạo công việc mới</div></div>
          <div className="card-b col g16">
            <div className="fgrid">
              <div className="field full">
                <label className="lbl" htmlFor="t-title">Tiêu đề<span className="req">*</span></label>
                <input id="t-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="field full">
                <label className="lbl" htmlFor="t-desc">Mô tả</label>
                <textarea id="t-desc" className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
              <div className="field">
                <label className="lbl" htmlFor="t-pri">Ưu tiên</label>
                <select id="t-pri" className="select" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                  <option value="low">Thấp</option>
                  <option value="medium">Trung bình</option>
                  <option value="high">Cao</option>
                </select>
              </div>
              <div className="field">
                <label className="lbl" htmlFor="t-assignee">Người phụ trách</label>
                <select id="t-assignee" className="select" value={form.assigneeId} onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}>
                  <option value="">Chưa giao</option>
                  {members.map((member) => (
                    <option key={member.userId} value={member.userId}>{member.fullName}</option>
                  ))}
                </select>
              </div>
              <div className="field full">
                <label className="lbl" htmlFor="t-due">Hạn chót</label>
                <input id="t-due" className="input" type="datetime-local" value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} />
              </div>
            </div>
            <div className="row g8">
              <button className="btn btn-p" disabled={busy} onClick={createTask}>Tạo công việc</button>
              <button className="btn" onClick={() => setShowCreate(false)}>Hủy</button>
            </div>
          </div>
        </section>
      ) : null}

      {view === 'kanban' ? (
        <TaskBoard
          tasks={tasks}
          canManage={canManage}
          onStatusChange={changeStatus}
          onOpen={(task) => setOpenTaskId(task.id)}
          onCreate={() => setShowCreate(true)}
        />
      ) : null}

      {view === 'list' ? (
        <section className="card card-flush" aria-label="Danh sách công việc">
          {tasks.length === 0 ? (
            <div className="empty"><div className="ei"><Icon name="inbox" size="lg" /></div><h3>Chưa có công việc</h3><p>Tạo công việc đầu tiên cho dự án này.</p></div>
          ) : (
            <div className="dt-wrap">
              <table className="dt">
                <thead>
                  <tr>
                    <th>Mã</th><th>Công việc</th><th>Người phụ trách</th><th>Trạng thái</th><th>Ưu tiên</th><th>Hạn</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((task) => {
                    const meta = statusMeta(task.status);
                    const priority = priorityMeta(task.priority);
                    const due = dueMeta(task.dueAt);
                    return (
                      <tr key={task.id}>
                        <td className="nw"><span className="mono">{task.code}</span></td>
                        <td className="main">
                          <button type="button" className="btn btn-sm btn-g" style={{ padding: 0 }} onClick={() => setOpenTaskId(task.id)}>
                            <span className="strong ell">{task.title}</span>
                          </button>
                          <div className="sub clamp2">{task.description || 'Chưa có mô tả.'}</div>
                        </td>
                        <td className="nw">
                          {task.assigneeName ? (
                            <span className="row g6">
                              <span className={`av av-sm ${avatarClass(task.assigneeId)}`}>{initials(task.assigneeName)}</span>
                              <span className="ell">{task.assigneeName}</span>
                            </span>
                          ) : <span className="muted">Chưa giao</span>}
                        </td>
                        <td className="nw"><span className={`badge ${meta.badge}`}><Icon name={meta.icon} size="sm" /> {meta.label}</span></td>
                        <td className="nw"><span className={`pri ${priority.cls}`}>{priority.label}</span></td>
                        <td className="nw"><span className={due.cls}>{due.text}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {view === 'sprint' ? (
        <div className="col g16">
          <div className="row-b">
            <div className="strong lg">Sprint</div>
            <button className="btn btn-p btn-sm" onClick={() => setShowSprint((value) => !value)}>
              <Icon name="plus" size="sm" /> Tạo sprint
            </button>
          </div>

          {showSprint ? (
            <section className="card">
              <div className="card-b col g16">
                <div className="fgrid">
                  <div className="field full">
                    <label className="lbl" htmlFor="s-name">Tên sprint<span className="req">*</span></label>
                    <input id="s-name" className="input" value={sprintForm.name} onChange={(e) => setSprintForm({ ...sprintForm, name: e.target.value })} />
                  </div>
                  <div className="field full">
                    <label className="lbl" htmlFor="s-goal">Mục tiêu</label>
                    <textarea id="s-goal" className="textarea" value={sprintForm.goal} onChange={(e) => setSprintForm({ ...sprintForm, goal: e.target.value })} />
                  </div>
                  <div className="field">
                    <label className="lbl" htmlFor="s-start">Ngày bắt đầu<span className="req">*</span></label>
                    <input id="s-start" className="input" type="date" value={sprintForm.startDate} onChange={(e) => setSprintForm({ ...sprintForm, startDate: e.target.value })} />
                  </div>
                  <div className="field">
                    <label className="lbl" htmlFor="s-end">Ngày kết thúc<span className="req">*</span></label>
                    <input id="s-end" className="input" type="date" value={sprintForm.endDate} onChange={(e) => setSprintForm({ ...sprintForm, endDate: e.target.value })} />
                  </div>
                </div>
                <div className="row g8">
                  <button className="btn btn-p" disabled={busy} onClick={createSprint}>Tạo sprint</button>
                  <button className="btn" onClick={() => setShowSprint(false)}>Hủy</button>
                </div>
              </div>
            </section>
          ) : null}

          {sprints.length === 0 ? (
            <section className="card"><div className="empty"><div className="ei"><Icon name="calendar" size="lg" /></div><h3>Chưa có sprint</h3><p>Tạo sprint để gom nhóm công việc theo chu kỳ.</p></div></section>
          ) : (
            sprints.map((sprint) => (
              <section key={sprint.id} className="card">
                <div className="card-h">
                  <div className="card-t"><Icon name="calendar" /> {sprint.name}</div>
                  <div className="row g8">
                    <span className={`badge ${sprint.status === 'active' ? 'b-ok' : sprint.status === 'completed' ? 'b-neu' : 'b-warn'}`}>
                      {sprint.status === 'active' ? 'Đang chạy' : sprint.status === 'completed' ? 'Đã hoàn thành' : 'Đã lên kế hoạch'}
                    </span>
                    {canManage && sprint.status === 'planned' ? (
                      <button className="btn btn-sm btn-p" onClick={() => startSprint(sprint)}>Bắt đầu</button>
                    ) : null}
                    {canManage && sprint.status === 'active' ? (
                      <button className="btn btn-sm" onClick={() => completeSprint(sprint)}>Hoàn thành</button>
                    ) : null}
                  </div>
                </div>
                <div className="card-b col g12">
                  <p className="small muted">{sprint.goal || 'Chưa có mục tiêu.'}</p>
                  <div className="small muted">{sprint.startDate} → {sprint.endDate}</div>
                  <div className="col g8">
                    {tasks.filter((task) => task.sprintId === sprint.id).map((task) => (
                      <div key={task.id} className="row g8">
                        <span className="mono small">{task.code}</span>
                        <span className="ell grow">{task.title}</span>
                        <span className={`badge ${statusMeta(task.status).badge}`}>{statusMeta(task.status).label}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            ))
          )}

          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="swap" /> Gán task vào sprint</div></div>
            <div className="card-b col g12">
              <div className="field">
                <label className="lbl" htmlFor="s-task">Công việc</label>
                <select id="s-task" className="select" value={assignTaskId} onChange={(e) => setAssignTaskId(e.target.value)}>
                  <option value="">— Chọn công việc —</option>
                  {tasks.filter((task) => task.status !== 'done').map((task) => (
                    <option key={task.id} value={task.id}>{task.code} — {task.title}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label className="lbl" htmlFor="s-target">Sprint</label>
                <select
                  id="s-target"
                  className="select"
                  value={tasks.find((task) => task.id === assignTaskId)?.sprintId ?? ''}
                  disabled={!assignTaskId}
                  onChange={(e) => {
                    const task = tasks.find((item) => item.id === assignTaskId);
                    if (task) assignSprint(task, e.target.value);
                  }}
                >
                  <option value="">— Chưa có sprint —</option>
                  {sprints.map((sprint) => (
                    <option key={sprint.id} value={sprint.id}>{sprint.name}</option>
                  ))}
                </select>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {view === 'members' ? (
        <div className="grid2">
          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="users" /> Thành viên dự án</div></div>
            <div className="card-b">
              <ul className="lst">
                {members.map((member) => (
                  <li key={member.userId} className="li" style={{ '--cols': 'minmax(0,1fr) 150px' }}>
                    <div className="c row g8">
                      <span className={`av ${avatarClass(member.userId)}`}>{initials(member.fullName)}</span>
                      <span className="grow">
                        <span className="ttl ell" style={{ display: 'block' }}>{member.fullName}</span>
                        <span className="sub ell" style={{ display: 'block' }}>{member.email}</span>
                      </span>
                    </div>
                    <div className="c">
                      <span className={`badge ${member.role === 'manager' ? 'b-info' : 'b-neu'}`}>
                        {member.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {canManage ? (
            <section className="card">
              <div className="card-h"><div className="card-t"><Icon name="user-plus" /> Thêm thành viên</div></div>
              <div className="card-b col g12">
                <p className="hint">Chỉ thêm được người đã thuộc không gian làm việc chứa dự án này.</p>
                <div className="field">
                  <label className="lbl" htmlFor="m-user">Người dùng</label>
                  <select id="m-user" className="select" value={memberPick} onChange={(e) => setMemberPick(e.target.value)}>
                    <option value="">— Chọn —</option>
                    {candidates.map((row) => (
                      <option key={row.userId} value={row.userId}>{row.fullName} ({row.email})</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label className="lbl" htmlFor="m-role">Vai trò</label>
                  <select id="m-role" className="select" value={memberRole} onChange={(e) => setMemberRole(e.target.value)}>
                    {PROJECT_ROLES.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
                  </select>
                </div>
                <div><button className="btn btn-p" onClick={addMember}>Thêm vào dự án</button></div>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {view === 'github' ? (
        <div className="col g16">
          <section className="card">
            <div className="card-h">
              <div className="card-t"><Icon name="link" /> Repository GitHub</div>
              {repository ? <span className={`badge ${repository.status === 'connected' ? 'b-ok' : 'b-neu'}`}>{repository.status === 'connected' ? 'Đã kết nối' : 'Đã ngắt kết nối'}</span> : null}
            </div>
            <div className="card-b col g12">
              {repository ? (
                <>
                  <a className="strong" href={repository.htmlUrl} target="_blank" rel="noreferrer noopener">{repository.fullName}</a>
                  <div className="small muted">Installation #{repository.installationId} · Repository #{repository.githubRepositoryId}</div>
                </>
              ) : (
                <div className="empty">
                  <div className="ei"><Icon name="plug" size="lg" /></div>
                  <h3>Chưa liên kết repository</h3>
                  <p>Liên kết để commit có mã task (ví dụ DA-007) được tự động gắn vào công việc.</p>
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <div className="card-h">
              <div className="card-t"><Icon name="history" /> Commit chưa liên kết</div>
              <button className="btn btn-sm" onClick={loadCommits}>
                <Icon name="refresh" size="sm" /> Tải lại
              </button>
            </div>
            <div className="card-b">
              {commits.length === 0 ? (
                <div className="empty"><div className="ei"><Icon name="history" size="lg" /></div><h3>Chưa có commit</h3><p>Commit sẽ xuất hiện sau khi webhook push được gửi tới máy chủ.</p></div>
              ) : (
                <ul className="lst">
                  {commits.map((commit) => (
                    <li key={commit.id} className="li" style={{ '--cols': 'minmax(0,1fr) 220px' }}>
                      <div className="c">
                        <a className="ttl ell" href={commit.htmlUrl} target="_blank" rel="noreferrer noopener" style={{ display: 'block' }}>{commit.message.split('\n')[0]}</a>
                        <div className="sub mono ell">{commit.sha.slice(0, 10)} · {commit.authorName ?? 'Không rõ'} · {formatDateTime(commit.committedAt)}</div>
                      </div>
                      <div className="c">
                        {commit.linked ? (
                          <span className="badge b-ok">Đã liên kết</span>
                        ) : (
                          <select
                            className="select"
                            aria-label="Liên kết commit với công việc"
                            defaultValue=""
                            onChange={(event) => {
                              if (event.target.value) linkCommit(event.target.value, commit.id);
                            }}
                          >
                            <option value="">— Chọn công việc —</option>
                            {tasks.map((task) => <option key={task.id} value={task.id}>{task.code} — {task.title}</option>)}
                          </select>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {openTask ? (
        // Drawer nằm bên trong lớp phủ .ov giống thiết kế gốc, nên phải chặn sự kiện
        // để thao tác trong drawer không đóng drawer.
        <div className="ov" onClick={() => setOpenTaskId(null)}>
          <aside className="drawer" role="dialog" aria-modal="true" aria-label="Chi tiết công việc" onClick={(event) => event.stopPropagation()}>
            <div className="drawer-h">
              <div className="drawer-t">{openTask.code} — {openTask.title}</div>
              <button className="btn btn-ic btn-g btn-sm" onClick={() => setOpenTaskId(null)} aria-label="Đóng">
                <Icon name="x" size="sm" />
              </button>
            </div>
            <div className="drawer-b">
              <div className="kv">
                <dt>Trạng thái</dt>
                <dd><span className={`badge ${statusMeta(openTask.status).badge}`}>{statusMeta(openTask.status).label}</span></dd>
                <dt>Ưu tiên</dt>
                <dd><span className={`pri ${priorityMeta(openTask.priority).cls}`}>{priorityMeta(openTask.priority).label}</span></dd>
                <dt>Người phụ trách</dt>
                <dd>{openTask.assigneeName ?? 'Chưa giao'}</dd>
                <dt>Hạn chót</dt>
                <dd>{openTask.dueAt ? formatDateTime(openTask.dueAt) : 'Chưa có'}</dd>
                <dt>Cập nhật lần cuối</dt>
                <dd>{formatDateTime(openTask.updatedAt)}</dd>
                <dt>Phiên bản</dt>
                <dd className="num">v{openTask.version}</dd>
              </div>

              <div className="col g8">
                <div className="lbl">Mô tả</div>
                <p className="small">{openTask.description || 'Chưa có mô tả.'}</p>
              </div>

              <div className="col g8">
                <div className="lbl">Chuyển trạng thái</div>
                <div className="moveto">
                  {['todo', 'doing', 'review', 'done'].map((target) => (
                    <button
                      key={target}
                      type="button"
                      className={`btn btn-sm${target === openTask.status ? ' btn-s' : ''}`}
                      onClick={() => changeStatus(openTask, target)}
                    >
                      {statusMeta(target).label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="col g8">
                <div className="lbl">Lịch sử trạng thái</div>
                <div className="tl">
                  {history.length === 0 ? <p className="small muted">Chưa có thay đổi nào.</p> : null}
                  {history.map((item) => (
                    <div key={item.id} className="tli">
                      <div className="tdot"><Icon name="swap" size="sm" /></div>
                      <div className="tb">
                        <div className="tt">{statusMeta(item.oldStatus).label} → {statusMeta(item.newStatus).label}</div>
                        <div className="tm">{item.changedByName} · {formatDateTime(item.changedAt)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </Shell>
  );
}
