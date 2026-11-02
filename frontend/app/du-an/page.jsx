'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import { useSession } from '../../components/SessionProvider.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { notifyWorkspacesChanged } from '../../lib/events.mjs';
import Shell from '../../components/Shell.jsx';

export default function ProjectsPage() {
  const router = useRouter();
  const { user, loading } = useSession();
  const { push } = useToast();

  const [workspaces, setWorkspaces] = useState([]);
  const [rows, setRows] = useState([]);
  const [loadingData, setLoadingData] = useState(true);
  const [mode, setMode] = useState(null);
  const [workspaceId, setWorkspaceId] = useState('');
  const [form, setForm] = useState({ name: '', code: '', description: '' });
  const [busy, setBusy] = useState(false);
  const [ownedProjects, setOwnedProjects] = useState([]);
  const [picked, setPicked] = useState({});
  const [codes, setCodes] = useState({});

  const load = useCallback(async () => {
    setLoadingData(true);
    try {
      const [list, projects] = await Promise.all([
        api.get('/workspaces'),
        api.get('/projects'),
      ]);
      setWorkspaces(list);
      setRows(projects);
      setWorkspaceId((current) => (list.some((ws) => ws.id === current) ? current : list[0]?.id ?? ''));

      // Cac du an ban la truong, co the dua sang khong gian moi ngay khi tao.
      const movable = projects.filter((row) => row.role === 'manager');
      setOwnedProjects(movable);
      setPicked((current) => {
        const next = {};
        for (const row of movable) if (current[row.id]) next[row.id] = true;
        return next;
      });
      setCodes((current) => {
        const next = {};
        for (const row of movable) next[row.id] = current[row.id] ?? row.code;
        return next;
      });
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setLoadingData(false);
    }
  }, [push]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/dang-nhap');
      return;
    }
    load();
  }, [user, loading, load]);

  const createWorkspaceWithProjects = async () => {
    if (!form.name.trim()) return push('Tên không gian làm việc không được để trống.', 'warn');
    const ids = Object.keys(picked);
    setBusy(true);
    try {
      await api.post('/workspaces/with-projects', {
        name: form.name.trim(),
        projectIds: ids,
        codes: Object.fromEntries(ids.map((id) => [id, (codes[id] ?? '').trim().toUpperCase()])),
      });
      setForm({ name: '', code: '', description: '' });
      setPicked({});
      setCodes({});
      setMode(null);
      push('Đã tạo không gian làm việc kèm dự án', 'ok');
      notifyWorkspacesChanged();
      load();
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const togglePick = (row) => {
    setPicked((current) => {
      const next = { ...current };
      if (next[row.id]) delete next[row.id];
      else next[row.id] = true;
      return next;
    });
    setCodes((current) => ({ ...current, [row.id]: current[row.id] ?? row.code }));
  };

  const createProject = async () => {
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(form.code.trim().toUpperCase())) {
      return push('Mã dự án phải gồm 2–10 ký tự, bắt đầu bằng chữ in hoa.', 'warn');
    }
    if (!form.name.trim()) return push('Tên dự án không được để trống.', 'warn');
    if (!workspaceId) return push('Chọn không gian làm việc trước khi tạo dự án.', 'warn');
    setBusy(true);
    try {
      await api.post(`/workspaces/${workspaceId}/projects`, {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        description: form.description.trim(),
      });
      setForm({ name: '', code: '', description: '' });
      setMode(null);
      push('Đã tạo dự án', 'ok');
      load();
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  if (loading || !user) return <div className="startup" role="status">Đang mở không gian làm việc…</div>;

  return (
    <Shell crumbs={[{ label: 'Dự án' }]}>
      <div className="phead">
        <div>
          <h1 className="ptitle">Dự án</h1>
          <p className="psub">Danh sách dự án bạn được phép truy cập, kèm tiến độ công việc của từng dự án.</p>
        </div>
        <div className="pact">
          <button className="btn btn-s" onClick={() => setMode(mode === 'workspace' ? null : 'workspace')}>
            <Icon name="plus" size="sm" /> Tạo không gian làm việc
          </button>
          <button className="btn btn-p" onClick={() => setMode(mode === 'project' ? null : 'project')}>
            <Icon name="plus" size="sm" /> Tạo dự án
          </button>
        </div>
      </div>

      {mode === 'workspace' ? (
        <section className="card">
          <div className="card-h">
            <div className="card-t"><Icon name="building" /> Tạo không gian làm việc</div>
          </div>
          <div className="card-b col g16">
            <div className="fgrid">
              <div className="field full">
                <label className="lbl" htmlFor="f-ws-name">Tên không gian làm việc<span className="req">*</span></label>
                <input id="f-ws-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ví dụ: Nhóm học tập CNPM" />
                <div className="hint">Bạn sẽ là chủ sở hữu không gian này và có thể mời người khác tham gia.</div>
              </div>
            </div>

            <div className="col g12">
              <div className="strong">Thêm dự án có sẵn vào không gian mới</div>
              <p className="hint">
                Chọn những dự án mà bạn đang là trưởng. Dự án sẽ chuyển sang không gian mới,
                kèm thành viên và toàn bộ công việc hiện có.
              </p>

              {ownedProjects.length === 0 ? (
                <p className="hint">Bạn chưa là trưởng của dự án nào nên chưa thể chuyển dự án vào.</p>
              ) : (
                <ul className="lst pick-list">
                  {ownedProjects.map((row) => (
                    <li key={row.id} className="li" style={{ '--cols': 'auto minmax(0,1fr) 150px' }}>
                      <div className="c">
                        <input
                          type="checkbox"
                          checked={Boolean(picked[row.id])}
                          onChange={() => togglePick(row)}
                          aria-label={`Chọn ${row.name}`}
                        />
                      </div>
                      <div className="c">
                        <span className="ttl ell" style={{ display: 'block' }}>{row.name}</span>
                        <span className="sub ell" style={{ display: 'block' }}>{row.code} · {row.workspaceName}</span>
                      </div>
                      <div className="c">
                        <input
                          className="input"
                          aria-label={`Mã dự án cho ${row.name}`}
                          placeholder="Mã dự án"
                          value={codes[row.id] ?? row.code}
                          disabled={!picked[row.id]}
                          onChange={(e) => setCodes({ ...codes, [row.id]: e.target.value.toUpperCase() })}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="row g8">
              <button className="btn btn-p" disabled={busy} onClick={createWorkspaceWithProjects}>
                {busy ? 'Đang tạo…' : 'Tạo không gian làm việc'}
              </button>
              <button className="btn" onClick={() => setMode(null)}>Hủy</button>
            </div>
          </div>
        </section>
      ) : null}

      {mode === 'project' ? (
        <section className="card">
          <div className="card-h">
            <div className="card-t"><Icon name="tasks" /> Tạo dự án</div>
          </div>
          <div className="card-b col g16">
            <div className="fgrid">
              <div className="field full">
                <label className="lbl" htmlFor="f-ws">Không gian làm việc<span className="req">*</span></label>
                <select id="f-ws" className="select" value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)}>
                  {workspaces.length === 0 ? <option value="">Chưa có không gian làm việc</option> : null}
                  {workspaces.map((ws) => <option key={ws.id} value={ws.id}>{ws.name}</option>)}
                </select>
              </div>
              <div className="field">
                <label className="lbl" htmlFor="f-name">Tên dự án<span className="req">*</span></label>
                <input id="f-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Tên dự án" />
              </div>
              <div className="field">
                <label className="lbl" htmlFor="f-code">Mã dự án<span className="req">*</span></label>
                <input id="f-code" className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="DA" />
                <div className="hint">Chữ in hoa + số, ví dụ <b>DA</b>. Mã này tiền tố cho task (DA-001).</div>
              </div>
              <div className="field full">
                <label className="lbl" htmlFor="f-desc">Mô tả</label>
                <textarea id="f-desc" className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </div>
            </div>
            <div className="row g8">
              <button className="btn btn-p" disabled={busy || workspaces.length === 0} onClick={createProject}>Tạo dự án</button>
              <button className="btn" onClick={() => setMode(null)}>Hủy</button>
            </div>
          </div>
        </section>
      ) : null}

      {loadingData ? (
        <div className="col g16" aria-busy="true">
          <div className="skel" style={{ height: 30, width: 260 }} />
          <div className="grid3">
            {[0, 1, 2].map((index) => (
              <div key={index} className="card"><div className="card-b col g12"><div className="skel" /><div className="skel" style={{ width: '90%' }} /><div className="skel" style={{ width: '70%' }} /></div></div>
            ))}
          </div>
        </div>
      ) : rows.length === 0 && workspaces.length === 0 ? (
        <section className="card">
          <div className="statebox">
            <div className="ei"><Icon name="inbox" size="lg" /></div>
            <h3>Chưa có dự án</h3>
            <p>Tạo không gian làm việc và dự án đầu tiên để bắt đầu quản lý công việc.</p>
            <button className="btn btn-p" onClick={() => setMode('project')}>Tạo dự án</button>
          </div>
        </section>
      ) : (
        <div className="grid3">
          {rows.map((project) => (
            <Link key={project.id} href={`/du-an/${project.id}`} className="card pcard">
              <div className="card-h">
                <div className="card-t">
                  <Icon name="tasks" />
                  <span className="tagp">{project.code}</span>
                </div>
                <span className={`badge ${project.role === 'manager' ? 'b-info' : 'b-neu'}`}>
                  {project.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}
                </span>
              </div>
              <div className="card-b">
                <div className="strong lg ell">{project.name}</div>
                <p className="small muted clamp2">{project.description || 'Chưa có mô tả.'}</p>
                <div className="pcard-stats">
                  <div className="pcard-stat">
                    <b>{project.totalTasks}</b>
                    <span>Tổng việc</span>
                  </div>
                  <div className="pcard-stat">
                    <b>{project.doneTasks}</b>
                    <span>Đã xong</span>
                  </div>
                  <div className={`pcard-stat${project.overdueTasks > 0 ? ' warn' : ''}`}>
                    <b>{project.overdueTasks}</b>
                    <span>Quá hạn</span>
                  </div>
                </div>
                <div className="pcard-foot">
                  <span className="small muted ell">{project.workspaceName}</span>
                  {project.myTasks > 0 ? <span className="badge b-warn">{project.myTasks} việc của bạn</span> : null}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </Shell>
  );
}
