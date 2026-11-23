'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import { useSession } from '../../components/SessionProvider.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { notifyWorkspacesChanged } from '../../lib/events.mjs';
import Shell, { notifyNavChanged } from '../../components/Shell.jsx';
import { Drawer, EmptyLine, ProgressBar } from '../../components/Bits.jsx';
import { readPref, readStars, sprintRemaining, toggleStar, writePref } from '../../lib/ui.mjs';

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
  const [nav, setNav] = useState(null);
  const [layout, setLayout] = useState('table');
  const [query, setQuery] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  const [stars, setStars] = useState([]);

  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('new');
    if (wanted === 'workspace' || wanted === 'project') setMode(wanted);
    setLayout(readPref('projects-layout', 'table'));
    setStars(readStars());
  }, []);

  const load = useCallback(async () => {
    setLoadingData(true);
    try {
      const [list, projects] = await Promise.all([
        api.get('/workspaces'),
        api.get('/projects'),
      ]);
      setWorkspaces(list);
      setRows(projects);
      api.get('/me/nav').then(setNav).catch(() => {});
      setWorkspaceId((current) => (list.some((ws) => ws.id === current) ? current : list[0]?.id ?? ''));

      // Dự án có thể chuyển sang không gian mới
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
      notifyNavChanged();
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
      return push('Mã dự án phải gồm 2 đến 10 ký tự, bắt đầu bằng chữ in hoa.', 'warn');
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
      notifyNavChanged();
      load();
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const sprintOf = (id) => nav?.projects?.find((p) => p.id === id)?.activeSprint ?? null;
  const filtered = rows.filter((row) => {
    const q = query.trim().toLowerCase();
    if (onlyMine && row.role !== 'manager') return false;
    return !q || row.name.toLowerCase().includes(q) || row.code.toLowerCase().includes(q) || (row.workspaceName ?? '').toLowerCase().includes(q);
  });
  const grouped = workspaces.map((ws) => ({ ws, items: filtered.filter((row) => row.workspaceId === ws.id) })).filter((g) => g.items.length);
  const orphan = filtered.filter((row) => !workspaces.some((ws) => ws.id === row.workspaceId));
  if (orphan.length) grouped.push({ ws: { id: 'other', name: 'Không gian khác', role: 'member' }, items: orphan });
  const setLayoutPref = (value) => { setLayout(value); writePref('projects-layout', value); };
  const star = (event, id) => { event.preventDefault(); event.stopPropagation(); setStars(toggleStar(id)); };

  if (loading || !user) return <div className="startup" role="status">Đang mở không gian làm việc…</div>;

  const totals = rows.reduce((acc, row) => ({
    total: acc.total + row.totalTasks, done: acc.done + row.doneTasks, overdue: acc.overdue + row.overdueTasks, mine: acc.mine + row.myTasks,
  }), { total: 0, done: 0, overdue: 0, mine: 0 });

  return (
    <Shell crumbs={[{ label: 'Dự án' }]} createVariant="secondary">
      <div className="phead">
        <div>
          <h1 className="ptitle">Dự án</h1>
          <p className="psub">{rows.length} dự án trong {workspaces.length} không gian, {totals.total} công việc, {totals.overdue} trễ hạn. {totals.mine} việc đang giao cho bạn.</p>
        </div>
        <div className="pact">
          <button className="btn" onClick={() => setMode('workspace')}><Icon name="building" size="sm" /> Tạo không gian</button>
          <button className="btn btn-p" onClick={() => setMode('project')}><Icon name="plus" size="sm" /> Tạo dự án</button>
        </div>
      </div>

      <section className="card">
        <div className="toolbar">
          <div className="icin tb-search">
            <Icon name="search" size="sm" />
            <input className="input" placeholder="Tìm theo tên, mã hoặc không gian" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Tìm dự án" />
          </div>
          <label className="check small"><input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Chỉ dự án tôi là trưởng</label>
          <div className="seg seg-sm" style={{ marginLeft: 'auto' }} role="tablist" aria-label="Kiểu hiển thị">
            <button type="button" className={layout === 'table' ? 'on' : ''} onClick={() => setLayoutPref('table')}><Icon name="rows" size="sm" /> Bảng</button>
            <button type="button" className={layout === 'cards' ? 'on' : ''} onClick={() => setLayoutPref('cards')}><Icon name="squares" size="sm" /> Thẻ</button>
          </div>
        </div>

        {loadingData ? (
          <div className="card-b col g8">{[0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 34 }} />)}</div>
        ) : rows.length === 0 ? (
          <EmptyLine icon="folder" text={workspaces.length ? 'Chưa có dự án nào. Tạo dự án đầu tiên cho không gian của bạn.' : 'Bạn chưa có không gian làm việc. Tạo không gian rồi thêm dự án để bắt đầu.'}
            action={<button className="btn btn-sm btn-p" onClick={() => setMode(workspaces.length ? 'project' : 'workspace')}>{workspaces.length ? 'Tạo dự án' : 'Tạo không gian'}</button>} />
        ) : filtered.length === 0 ? (
          <EmptyLine icon="search" text="Không có dự án nào khớp bộ lọc." />
        ) : layout === 'table' ? (
          <div className="tbl-wrap">
            <table className="tbl tbl-proj">
              <thead>
                <tr>
                  <th style={{ width: 32 }} aria-label="Gắn sao" />
                  <th>Mã</th><th>Dự án</th><th>Sprint hiện tại</th><th style={{ width: 170 }}>Tiến độ</th>
                  <th className="ta-r">Việc</th><th className="ta-r">Trễ</th><th className="ta-r">Của tôi</th><th>Vai trò</th>
                </tr>
              </thead>
              {grouped.map(({ ws, items }) => (
                <tbody key={ws.id}>
                  <tr className="grp-row">
                    <td colSpan={9}>
                      {ws.id !== 'other' ? <Link href={`/khong-gian/${ws.id}`}><Icon name="building" size="sm" /> {ws.name}</Link> : ws.name}
                      <span className="grp-meta">{items.length} dự án</span>
                      {ws.role === 'owner' ? <span className="grp-meta">Bạn là chủ không gian</span> : null}
                    </td>
                  </tr>
                  {items.map((project) => {
                    const sprint = sprintOf(project.id);
                    return (
                      <tr key={project.id} className="click" onClick={() => router.push(`/du-an/${project.id}`)}>
                        <td><button type="button" className={`star${stars.includes(project.id) ? ' on' : ''}`} onClick={(e) => star(e, project.id)} aria-pressed={stars.includes(project.id)} aria-label="Gắn sao dự án"><Icon name={stars.includes(project.id) ? 'star-fill' : 'star'} size="sm" /></button></td>
                        <td><span className="tagp">{project.code}</span></td>
                        <td>
                          <Link href={`/du-an/${project.id}`} className="strong" onClick={(e) => e.stopPropagation()}>{project.name}</Link>
                          <div className="small muted ell" style={{ maxWidth: 360 }}>{project.description || 'Chưa có mô tả.'}</div>
                        </td>
                        <td>
                          {sprint ? (
                            <div className="pt-sprint">
                              <span className="pt-sprint-n">{sprint.name}</span>
                              <span className={`pt-sprint-d${sprintRemaining(sprint.endDate).startsWith('quá hạn') ? ' t-bad' : ''}`}>{sprintRemaining(sprint.endDate)}</span>
                            </div>
                          ) : <span className="small muted">Chưa có sprint chạy</span>}
                        </td>
                        <td><ProgressBar value={project.doneTasks} total={project.totalTasks} /></td>
                        <td className="ta-r num">{project.doneTasks}/{project.totalTasks}</td>
                        <td className={`ta-r num${project.overdueTasks ? ' t-bad strong' : ' muted'}`}>{project.overdueTasks}</td>
                        <td className="ta-r num">{project.myTasks || <span className="muted">0</span>}</td>
                        <td><span className={`badge ${project.role === 'manager' ? 'b-acc' : 'b-neu'}`}>{project.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>
        ) : (
          <div className="pgrid">
            {filtered.map((project) => {
              const sprint = sprintOf(project.id);
              return (
                <Link key={project.id} href={`/du-an/${project.id}`} className="pcard2">
                  <div className="row-b">
                    <span className="tagp">{project.code}</span>
                    <button type="button" className={`star${stars.includes(project.id) ? ' on' : ''}`} onClick={(e) => star(e, project.id)} aria-label="Gắn sao dự án"><Icon name={stars.includes(project.id) ? 'star-fill' : 'star'} size="sm" /></button>
                  </div>
                  <div className="pc-name">{project.name}</div>
                  <p className="small muted clamp2">{project.description || 'Chưa có mô tả.'}</p>
                  <ProgressBar value={project.doneTasks} total={project.totalTasks} />
                  <div className="pc-meta">
                    <span>{project.doneTasks}/{project.totalTasks} việc</span>
                    <span className={project.overdueTasks ? 't-bad strong' : ''}>{project.overdueTasks} trễ</span>
                    <span>{sprint ? `${sprint.name} · ${sprintRemaining(sprint.endDate)}` : 'Chưa có sprint'}</span>
                  </div>
                  <div className="pc-foot"><span className="ell">{project.workspaceName}</span><span className={`badge ${project.role === 'manager' ? 'b-acc' : 'b-neu'}`}>{project.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}</span></div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <Drawer open={mode === 'project'} title="Tạo dự án" subtitle="Bạn sẽ là trưởng dự án của dự án mới." onClose={() => setMode(null)}
        footer={<><button className="btn" onClick={() => setMode(null)}>Huỷ</button><button className="btn btn-p" disabled={busy || workspaces.length === 0} onClick={createProject}>{busy ? 'Đang tạo…' : 'Tạo dự án'}</button></>}>
        <div className="field">
          <label className="lbl" htmlFor="f-ws">Không gian làm việc<span className="req">*</span></label>
          <select id="f-ws" className="select" value={workspaceId} onChange={(e) => setWorkspaceId(e.target.value)}>
            {workspaces.length === 0 ? <option value="">Chưa có không gian làm việc</option> : null}
            {workspaces.map((ws) => <option key={ws.id} value={ws.id}>{ws.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label className="lbl" htmlFor="f-name">Tên dự án<span className="req">*</span></label>
          <input id="f-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ví dụ: Hệ thống quản lý dự án" />
        </div>
        <div className="field">
          <label className="lbl" htmlFor="f-code">Mã dự án<span className="req">*</span></label>
          <input id="f-code" className="input mono" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="DA" />
          <div className="hint">2 đến 10 ký tự in hoa hoặc số, bắt đầu bằng chữ. Mã là tiền tố của công việc, ví dụ <span className="mono">DA-12</span>.</div>
        </div>
        <div className="field">
          <label className="lbl" htmlFor="f-desc">Mô tả</label>
          <textarea id="f-desc" className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Mục tiêu, phạm vi, sản phẩm bàn giao…" />
        </div>
      </Drawer>

      <Drawer open={mode === 'workspace'} title="Tạo không gian làm việc" subtitle="Bạn sẽ là chủ sở hữu và có thể thêm thành viên." onClose={() => setMode(null)} width={560}
        footer={<><button className="btn" onClick={() => setMode(null)}>Huỷ</button><button className="btn btn-p" disabled={busy} onClick={createWorkspaceWithProjects}>{busy ? 'Đang tạo…' : 'Tạo không gian'}</button></>}>
        <div className="field">
          <label className="lbl" htmlFor="f-ws-name">Tên không gian làm việc<span className="req">*</span></label>
          <input id="f-ws-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ví dụ: Nhóm học tập CNPM" />
        </div>
        <div className="col g8">
          <div className="lbl">Chuyển dự án có sẵn vào không gian mới (tuỳ chọn)</div>
          <p className="hint">Chỉ các dự án bạn là trưởng. Dự án chuyển sang kèm thành viên và toàn bộ công việc.</p>
          {ownedProjects.length === 0 ? <p className="hint">Bạn chưa là trưởng của dự án nào.</p> : (
            <ul className="pick-list2">
              {ownedProjects.map((row) => (
                <li key={row.id}>
                  <label className="check"><input type="checkbox" checked={Boolean(picked[row.id])} onChange={() => togglePick(row)} /> <span className="grow"><b>{row.name}</b><br /><span className="small muted">{row.code} · {row.workspaceName}</span></span></label>
                  <input className="input mono" style={{ width: 110 }} aria-label={`Mã dự án cho ${row.name}`} value={codes[row.id] ?? row.code} disabled={!picked[row.id]}
                    onChange={(e) => setCodes({ ...codes, [row.id]: e.target.value.toUpperCase() })} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Drawer>
    </Shell>
  );
}
