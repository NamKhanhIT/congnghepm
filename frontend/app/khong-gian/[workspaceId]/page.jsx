'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import Shell, { notifyNavChanged } from '../../../components/Shell.jsx';
import { Avatar, Drawer, EmptyLine, ProgressBar } from '../../../components/Bits.jsx';
import { sprintRemaining, vnDate } from '../../../lib/ui.mjs';
import { useSession } from '../../../components/SessionProvider.jsx';
import { useToast } from '../../../components/ToastProvider.jsx';
import { formatDateTime } from '../../../lib/constants.mjs';
import { notifyWorkspacesChanged } from '../../../lib/events.mjs';

export default function WorkspacePage({ params }) {
  const router = useRouter();
  const { user, loading } = useSession();
  const { push } = useToast();

  // Next.js 16 truyền params dạng Promise, phải unwrap bằng use() trong client component.
  const { workspaceId } = use(params);

  const [workspace, setWorkspace] = useState(null);
  const [projects, setProjects] = useState([]);
  const [members, setMembers] = useState([]);
  const [data, setData] = useState({ loading: true });

  const [showAttach, setShowAttach] = useState(false);
  const [available, setAvailable] = useState([]);
  const [picked, setPicked] = useState({});
  const [codes, setCodes] = useState({});
  const [busy, setBusy] = useState(false);
  const [tab, setTabState] = useState('projects');
  const [stats, setStats] = useState([]);
  const [nav, setNav] = useState(null);
  const [newEmail, setNewEmail] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ name: '', code: '', description: '' });

  const setTab = (next) => {
    setTabState(next);
    window.history.replaceState(null, '', `${window.location.pathname}?tab=${next}`);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const wanted = params.get('tab');
    if (['projects', 'members', 'settings'].includes(wanted)) setTabState(wanted);
    if (params.get('new') === 'project') setCreateOpen(true);
  }, [workspaceId]);

  const load = useCallback(async () => {
    try {
      const [wsRows, projectRows, memberRows] = await Promise.all([
        api.get('/workspaces'),
        api.get(`/workspaces/${workspaceId}/projects`),
        api.get(`/workspaces/${workspaceId}/members`),
      ]);
      setWorkspace(wsRows.find((row) => row.id === workspaceId) ?? null);
      setProjects(projectRows);
      setMembers(memberRows);
      api.get('/projects').then((rows) => setStats(Array.isArray(rows) ? rows : [])).catch(() => {});
      api.get('/me/nav').then(setNav).catch(() => {});
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace('/dang-nhap');
        return;
      }
      push(error.message, 'err');
    } finally {
      setData({ loading: false });
    }
  }, [workspaceId, router, push]);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/dang-nhap');
      return;
    }
    load();
  }, [user, loading, load]);

  const openAttach = async () => {
    setShowAttach(true);
    try {
      const rows = await api.get(`/workspaces/${workspaceId}/available-projects`);
      setAvailable(Array.isArray(rows) ? rows : []);
      setPicked({});
      setCodes({});
    } catch (error) {
      push(error.message, 'err');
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

  const attachProjects = async () => {
    const ids = Object.keys(picked);
    if (ids.length === 0) {
      push('Chọn ít nhất một dự án để thêm.', 'warn');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        projectIds: ids,
        codes: Object.fromEntries(ids.map((id) => [id, (codes[id] ?? '').trim().toUpperCase()])),
      };
      await api.post(`/workspaces/${workspaceId}/projects/attach`, payload);
      push('Đã thêm dự án vào không gian làm việc', 'ok');
      setShowAttach(false);
      notifyWorkspacesChanged();
      load();
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  if (loading || data.loading) return <div className="startup" role="status">Đang tải không gian làm việc…</div>;

  const isOwner = workspace?.role === 'owner';

  const statOf = (id) => stats.find((row) => row.id === id) ?? null;
  const sprintOf = (id) => nav?.projects?.find((row) => row.id === id)?.activeSprint ?? null;
  const totals = projects.reduce((acc, p) => {
    const st = statOf(p.id);
    return st ? { tasks: acc.tasks + st.totalTasks, open: acc.open + (st.totalTasks - st.doneTasks), overdue: acc.overdue + st.overdueTasks } : acc;
  }, { tasks: 0, open: 0, overdue: 0 });

  const addMember = async (event) => {
    event.preventDefault();
    if (!newEmail.trim()) return;
    setBusy(true);
    try {
      await api.post(`/workspaces/${workspaceId}/members`, { email: newEmail.trim() });
      setNewEmail('');
      push('Đã thêm thành viên vào không gian.', 'ok');
      notifyNavChanged();
      load();
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const createProject = async () => {
    if (!/^[A-Z][A-Z0-9]{1,9}$/.test(form.code.trim().toUpperCase())) return push('Mã dự án phải gồm 2–10 ký tự, bắt đầu bằng chữ in hoa.', 'warn');
    if (!form.name.trim()) return push('Tên dự án không được để trống.', 'warn');
    setBusy(true);
    try {
      const created = await api.post(`/workspaces/${workspaceId}/projects`, { code: form.code.trim().toUpperCase(), name: form.name.trim(), description: form.description.trim() });
      setForm({ name: '', code: '', description: '' });
      setCreateOpen(false);
      push('Đã tạo dự án', 'ok');
      notifyNavChanged();
      if (created?.id) router.push(`/du-an/${created.id}`); else load();
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell crumbs={[{ label: 'Không gian', href: '/du-an' }, { label: workspace?.name ?? 'Không gian làm việc' }]}>
      <div className="phead">
        <div>
          <div className="row g8"><span className={`badge ${isOwner ? 'b-acc' : 'b-neu'}`}>{isOwner ? 'Chủ không gian' : 'Thành viên'}</span></div>
          <h1 className="ptitle">{workspace?.name ?? 'Không gian làm việc'}</h1>
          <p className="psub">
            {isOwner ? 'Bạn quản lý thành viên và dự án của không gian này. Chủ không gian không mặc nhiên xem được nội dung mọi dự án.' : 'Bạn là thành viên của không gian này.'}
          </p>
        </div>
        <div className="pact">
          {isOwner ? <button className="btn" onClick={openAttach}><Icon name="swap" size="sm" /> Chuyển dự án vào</button> : null}
          {isOwner ? <button className="btn btn-p" onClick={() => setCreateOpen(true)}><Icon name="plus" size="sm" /> Tạo dự án tại đây</button> : null}
        </div>
      </div>

      <div className="kpis kpis-4">
        <div className="kpi"><span className="kpi-l">Dự án</span><span className="kpi-v num">{projects.length}</span><span className="kpi-s">{projects.filter((p) => sprintOf(p.id)).length} có sprint đang chạy</span></div>
        <div className="kpi"><span className="kpi-l">Thành viên</span><span className="kpi-v num">{members.length}</span><span className="kpi-s">{members.filter((m) => m.role === 'owner').length} chủ không gian</span></div>
        <div className="kpi"><span className="kpi-l">Công việc đang mở</span><span className="kpi-v num">{totals.open}</span><span className="kpi-s">trên {totals.tasks} việc (dự án bạn tham gia)</span></div>
        <div className={`kpi${totals.overdue ? ' bad' : ''}`}><span className="kpi-l">Trễ hạn</span><span className="kpi-v num">{totals.overdue}</span><span className="kpi-s">cần trưởng dự án xử lý</span></div>
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'projects'} className={`tab${tab === 'projects' ? ' on' : ''}`} onClick={() => setTab('projects')}><Icon name="folder" size="sm" /> Dự án <span className="cnt">{projects.length}</span></button>
        <button role="tab" aria-selected={tab === 'members'} className={`tab${tab === 'members' ? ' on' : ''}`} onClick={() => setTab('members')}><Icon name="users" size="sm" /> Thành viên <span className="cnt">{members.length}</span></button>
        {isOwner ? <button role="tab" aria-selected={tab === 'settings'} className={`tab${tab === 'settings' ? ' on' : ''}`} onClick={() => setTab('settings')}><Icon name="settings" size="sm" /> Cài đặt</button> : null}
      </div>

      {tab === 'projects' ? (
        <section className="card">
          {projects.length === 0 ? (
            <EmptyLine icon="folder" text="Không gian này chưa có dự án." action={isOwner ? <button className="btn btn-sm btn-p" onClick={() => setCreateOpen(true)}>Tạo dự án tại đây</button> : null} />
          ) : (
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Mã</th><th>Dự án</th><th>Sprint hiện tại</th><th style={{ width: 170 }}>Tiến độ</th><th className="ta-r">Trễ</th><th>Vai trò của bạn</th></tr></thead>
                <tbody>
                  {projects.map((project) => {
                    const st = statOf(project.id);
                    const sprint = sprintOf(project.id);
                    return (
                      <tr key={project.id} className="click" onClick={() => router.push(`/du-an/${project.id}`)}>
                        <td><span className="tagp">{project.code}</span></td>
                        <td><Link href={`/du-an/${project.id}`} className="strong" onClick={(e) => e.stopPropagation()}>{project.name}</Link><div className="small muted ell" style={{ maxWidth: 380 }}>{project.description || 'Chưa có mô tả.'}</div></td>
                        <td className="small">{sprint ? <>{sprint.name} · <span className="muted">{sprintRemaining(sprint.endDate)}</span></> : <span className="muted">—</span>}</td>
                        <td>{st ? <ProgressBar value={st.doneTasks} total={st.totalTasks} /> : <span className="small muted">—</span>}</td>
                        <td className={`ta-r num${st?.overdueTasks ? ' t-bad strong' : ' muted'}`}>{st ? st.overdueTasks : '—'}</td>
                        <td><span className={`badge ${project.role === 'manager' ? 'b-acc' : 'b-neu'}`}>{project.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}</span></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {tab === 'members' ? (
        <div className="ov-grid">
          <section className="card">
            <div className="tbl-wrap">
              <table className="tbl">
                <thead><tr><th>Thành viên</th><th>Email</th><th>Vai trò</th></tr></thead>
                <tbody>
                  {members.map((member) => (
                    <tr key={member.userId}>
                      <td><span className="row g8"><Avatar id={member.userId} name={member.fullName} /> <span className="strong">{member.fullName}</span>{member.userId === user?.id ? <span className="small muted">(bạn)</span> : null}</span></td>
                      <td className="muted">{member.email}</td>
                      <td><span className={`badge ${member.role === 'owner' ? 'b-acc' : 'b-neu'}`}>{member.role === 'owner' ? 'Chủ không gian' : 'Thành viên'}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="user-plus" /> Thêm thành viên</div></div>
            {isOwner ? (
              <form className="card-b col g12" onSubmit={addMember}>
                <div className="field">
                  <label className="lbl" htmlFor="ws-add">Email tài khoản</label>
                  <input id="ws-add" className="input" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="ten.ban@truong.edu.vn" />
                  <span className="hint">Người được thêm phải có tài khoản. Sau đó trưởng dự án mời họ vào từng dự án.</span>
                </div>
                <div><button className="btn btn-p" disabled={busy || !newEmail.trim()}>{busy ? 'Đang thêm…' : 'Thêm vào không gian'}</button></div>
              </form>
            ) : <EmptyLine icon="lock" text="Chỉ chủ không gian mới thêm được thành viên." />}
          </section>
        </div>
      ) : null}

      {tab === 'settings' && isOwner ? (
        <section className="card page-narrow">
          <div className="card-h"><div className="card-t"><Icon name="settings" /> Thông tin không gian</div></div>
          <div className="card-b">
            <dl className="kv">
              <dt>Tên</dt><dd>{workspace?.name}</dd>
              <dt>Ngày tạo</dt><dd>{vnDate(workspace?.createdAt)}</dd>
              <dt>Chủ không gian</dt><dd>{members.filter((m) => m.role === 'owner').map((m) => m.fullName).join(', ')}</dd>
              <dt>Dự án</dt><dd>{projects.length} dự án · {members.length} thành viên</dd>
            </dl>
            <p className="hint mt12">Đổi tên hoặc chuyển quyền chủ không gian hiện do quản trị hệ thống thực hiện (Quản trị hệ thống → Không gian &amp; dự án).</p>
          </div>
        </section>
      ) : null}

      <Drawer open={createOpen} title="Tạo dự án" subtitle={`Trong không gian “${workspace?.name ?? ''}” — bạn sẽ là trưởng dự án.`} onClose={() => setCreateOpen(false)}
        footer={<><button className="btn" onClick={() => setCreateOpen(false)}>Huỷ</button><button className="btn btn-p" disabled={busy} onClick={createProject}>{busy ? 'Đang tạo…' : 'Tạo dự án'}</button></>}>
        <div className="field"><label className="lbl" htmlFor="wp-name">Tên dự án<span className="req">*</span></label><input id="wp-name" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div className="field"><label className="lbl" htmlFor="wp-code">Mã dự án<span className="req">*</span></label><input id="wp-code" className="input mono" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="DA" /><span className="hint">2–10 ký tự in hoa hoặc số, ví dụ <span className="mono">DA</span> → công việc <span className="mono">DA-12</span>.</span></div>
        <div className="field"><label className="lbl" htmlFor="wp-desc">Mô tả</label><textarea id="wp-desc" className="textarea" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
      </Drawer>

      {showAttach ? (
        <div className="ov center" onClick={() => setShowAttach(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Thêm dự án có sẵn vào không gian"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-h">
              <div className="modal-t"><Icon name="folder" /> Thêm dự án có sẵn</div>
              <button type="button" className="btn btn-ic btn-g btn-sm" onClick={() => setShowAttach(false)} aria-label="Đóng">
                <Icon name="x" size="sm" />
              </button>
            </div>

            <div className="modal-b col g16">
              <p className="hint">
                Chỉ hiện những dự án mà bạn đang là trưởng. Dự án sẽ chuyển sang không gian này,
                thành viên dự án cũng được giữ nguyên.
              </p>

              {available.length === 0 ? (
                <div className="statebox">
                  <div className="ei"><Icon name="inbox" size="lg" /></div>
                  <h3>Không có dự án nào để thêm</h3>
                  <p>Bạn không là trưởng của dự án nào ở không gian khác.</p>
                </div>
              ) : (
                <>
                  <ul className="lst pick-list">
                    {available.map((row) => (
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
                          <span className="sub ell" style={{ display: 'block' }}>
                            {row.code} · hiện ở “{row.workspaceName}”
                          </span>
                        </div>
                        <div className="c">
                          <input
                            className="input"
                            aria-label={`Mã dự án cho ${row.name}`}
                            placeholder="Mã dự án"
                            value={codes[row.id] ?? row.code}
                            disabled={!picked[row.id]}
                            onChange={(event) => setCodes({ ...codes, [row.id]: event.target.value.toUpperCase() })}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="row g8">
                    <button type="button" className="btn btn-p" disabled={busy} onClick={attachProjects}>
                      <Icon name="check" size="sm" /> {busy ? 'Đang thêm…' : 'Thêm vào không gian'}
                    </button>
                    <button type="button" className="btn" onClick={() => setShowAttach(false)}>Hủy</button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </Shell>
  );
}
