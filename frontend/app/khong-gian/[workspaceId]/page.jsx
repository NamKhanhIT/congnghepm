'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import Shell from '../../../components/Shell.jsx';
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

  return (
    <Shell crumbs={[{ label: 'Dự án' }, { label: workspace?.name ?? 'Không gian làm việc' }]}>
      <div className="phead">
        <div>
          <h1 className="ptitle">{workspace?.name ?? 'Không gian làm việc'}</h1>
          <p className="psub">
            {isOwner ? 'Bạn là chủ sở hữu không gian này.' : 'Bạn là thành viên của không gian này.'}
          </p>
        </div>
        <div className="pact">
          {isOwner ? (
            <button className="btn" onClick={openAttach}>
              <Icon name="plus" size="sm" /> Thêm dự án có sẵn
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid-main">
        <section className="card">
          <div className="card-h"><div className="card-t"><Icon name="tasks" /> Dự án trong không gian</div></div>
          <div className="card-b">
            {projects.length === 0 ? (
              <div className="empty"><div className="ei"><Icon name="inbox" size="lg" /></div><h3>Chưa có dự án</h3></div>
            ) : (
              <ul className="lst">
                {projects.map((project) => (
                  <li key={project.id} className="li click" style={{ '--cols': 'minmax(0,1fr) 140px' }}>
                    <Link href={`/du-an/${project.id}`} className="c">
                      <span className="ttl ell" style={{ display: 'block' }}>{project.name}</span>
                      <span className="sub ell" style={{ display: 'block' }}>{project.code} · {project.description || 'Chưa có mô tả.'}</span>
                    </Link>
                    <div className="c">
                      <span className={`badge ${project.role === 'manager' ? 'b-info' : 'b-neu'}`}>
                        {project.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="card">
          <div className="card-h"><div className="card-t"><Icon name="users" /> Thành viên</div></div>
          <div className="card-b">
            <ul className="lst">
              {members.map((member) => (
                <li key={member.userId} className="li" style={{ '--cols': 'minmax(0,1fr) 120px' }}>
                  <div className="c">
                    <span className="ttl ell" style={{ display: 'block' }}>{member.fullName}</span>
                    <span className="sub ell" style={{ display: 'block' }}>{member.email}</span>
                  </div>
                  <div className="c">
                    <span className={`badge ${member.role === 'owner' ? 'b-info' : 'b-neu'}`}>
                      {member.role === 'owner' ? 'Chủ' : 'Thành viên'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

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
