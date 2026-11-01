'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useEffect, useState } from 'react';
import { api } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import Shell from '../../../components/Shell.jsx';
import { useSession } from '../../../components/SessionProvider.jsx';
import { useToast } from '../../../components/ToastProvider.jsx';
import { formatDateTime } from '../../../lib/constants.mjs';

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

  useEffect(() => {
    if (loading) return;
    if (!user) {
      router.replace('/dang-nhap');
      return;
    }
    (async () => {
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
        push(error.message, 'err');
      } finally {
        setData({ loading: false });
      }
    })();
  }, [workspaceId, user, loading]);

  if (loading || data.loading) return <div className="startup" role="status">Đang tải không gian làm việc…</div>;

  return (
    <Shell crumbs={[{ label: 'Dự án' }, { label: workspace?.name ?? 'Không gian làm việc' }]}>
      <div className="phead">
        <div>
          <h1 className="ptitle">{workspace?.name ?? 'Không gian làm việc'}</h1>
          <p className="psub">
            {workspace?.role === 'owner' ? 'Bạn là chủ sở hữu không gian này.' : 'Bạn là thành viên của không gian này.'}
          </p>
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
    </Shell>
  );
}
