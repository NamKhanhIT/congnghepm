'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import Shell from '../../components/Shell.jsx';
import { useSession } from '../../components/SessionProvider.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { statusMeta } from '../../lib/constants.mjs';

export default function OverviewPage() {
  const router = useRouter();
  const { user, loading: sessionLoading } = useSession();
  const { push } = useToast();

  const [data, setData] = useState(null);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoadingData(true);
    setError('');
    try {
      setData(await api.get('/overview'));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        router.replace('/dang-nhap');
        return;
      }
      // Không hiển thị dữ liệu mẫu khi API lỗi — chỉ báo lỗi thật kèm nút thử lại.
      setError(err.message || 'Không tải được dữ liệu tổng quan.');
    } finally {
      setLoadingData(false);
    }
  }, [router]);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) {
      router.replace('/dang-nhap');
      return;
    }
    load();
  }, [user, sessionLoading, load]);

  if (sessionLoading || loadingData) {
    return (
      <Shell crumbs={[{ label: 'Tổng quan' }]}>
        <div className="col g16" aria-busy="true">
          <div className="skel" style={{ height: 30, width: 260 }} />
          <div className="skel" style={{ height: 150 }} />
          <div className="card"><div className="card-b col g12"><div className="skel" /><div className="skel" style={{ width: '80%' }} /></div></div>
        </div>
      </Shell>
    );
  }

  const projects = data?.projects ?? [];
  const sprints = data?.activeSprints ?? [];
  const total = data?.totalTasks ?? 0;
  const done = data?.doneTasks ?? 0;
  const overdue = data?.overdueTasks ?? 0;
  const myTasks = data?.myTaskCount ?? 0;
  const myOverdue = data?.myOverdueTasks ?? 0;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <Shell crumbs={[{ label: 'Tổng quan' }]}>
      <div className="phead">
        <div>
          <h1 className="ptitle">Tổng quan</h1>
          <p className="psub">Tiến độ công việc của toàn bộ dự án bạn được phép truy cập.</p>
        </div>
        <div className="pact">
          <button className="btn" onClick={load}>
            <Icon name="refresh" size="sm" /> Tải lại
          </button>
          <Link className="btn btn-p" href="/viec-cua-toi">
            <Icon name="list-checks" size="sm" /> Việc của tôi
          </Link>
        </div>
      </div>

      {error ? (
        <section className="card">
          <div className="statebox">
            <div className="ei"><Icon name="alert" size="lg" /></div>
            <h3>Không tải được tổng quan</h3>
            <p>{error}</p>
            <button className="btn btn-p" onClick={load}>Thử lại</button>
          </div>
        </section>
      ) : null}

      {!error && data ? (
        <>
          <div className="ov-hero">
            <section className="ov-panel">
              <h2>
                {myOverdue > 0
                  ? `Bạn có ${myOverdue} việc quá hạn`
                  : myTasks > 0
                    ? `Bạn có ${myTasks} việc đang chờ xử lý`
                    : 'Không còn việc nào cần bạn xử lý'}
              </h2>
              <p>
                Nhóm đang quản lý <b>{data.projectCount} dự án</b> trong <b>{data.workspaceCount} không gian làm việc</b>.
                Hoàn thành {done}/{total} công việc ({pct}%).
              </p>
              <div className="row">
                <span className="ov-chip"><Icon name="clock" size="sm" /> Quá hạn: <b>{overdue}</b></span>
                <span className="ov-chip"><Icon name="activity" size="sm" /> Đang làm: <b>{data.doingTasks}</b></span>
                <span className="ov-chip"><Icon name="eye" size="sm" /> Chờ duyệt: <b>{data.reviewTasks}</b></span>
              </div>
            </section>

            <section className="card">
              <div className="card-h">
                <div className="card-t"><Icon name="chart" /> Phân bố trạng thái</div>
              </div>
              <div className="card-b col g16">
                <div className="stkbar" role="img" aria-label={`Đã hoàn thành ${done} trên ${total} công việc`}>
                  {data.todoTasks > 0 ? <i className="s-todo" style={{ width: `${(data.todoTasks / Math.max(total, 1)) * 100}%` }} /> : null}
                  {data.doingTasks > 0 ? <i className="s-doing" style={{ width: `${(data.doingTasks / Math.max(total, 1)) * 100}%` }} /> : null}
                  {data.reviewTasks > 0 ? <i className="s-review" style={{ width: `${(data.reviewTasks / Math.max(total, 1)) * 100}%` }} /> : null}
                  {done > 0 ? <i className="s-done" style={{ width: `${(done / Math.max(total, 1)) * 100}%` }} /> : null}
                </div>
                <div className="legend">
                  <span><i style={{ background: '#9AA9BD' }} />Chưa làm: {data.todoTasks}</span>
                  <span><i style={{ background: 'var(--primary)' }} />Đang làm: {data.doingTasks}</span>
                  <span><i style={{ background: '#D18B00' }} />Chờ duyệt: {data.reviewTasks}</span>
                  <span><i style={{ background: 'var(--ok)' }} />Hoàn thành: {done}</span>
                </div>
                <div className="col g8">
                  <div className="row-b small">
                    <span className="strong">Tiến độ tổng thể</span>
                    <span className="num strong">{pct}%</span>
                  </div>
                  <div className="prog ok"><i style={{ width: `${pct}%` }} /></div>
                </div>
              </div>
            </section>
          </div>

          <section className="card">
            <div className="card-h">
              <div className="card-t"><Icon name="kanban" /> Dự án của bạn</div>
              <span className="badge b-neu">{projects.length} dự án</span>
            </div>
            <div className="card-b">
              {projects.length === 0 ? (
                <div className="statebox">
                  <div className="ei"><Icon name="inbox" size="lg" /></div>
                  <h3>Chưa có dự án</h3>
                  <p>Tạo không gian làm việc và dự án đầu tiên để bắt đầu theo dõi tiến độ.</p>
                  <Link className="btn btn-p" href="/du-an">Tạo dự án</Link>
                </div>
              ) : (
                <div className="grid3">
                  {projects.map((project) => (
                    <Link key={project.id} href={`/du-an/${project.id}`} className="card pcard">
                      <div className="card-h">
                        <div className="card-t">
                          <Icon name="tasks" />
                          <span className="tagp">{project.code}</span>
                        </div>
                        <span className={`badge ${project.role === 'manager' ? 'b-info' : 'b-neu'}`}>
                          {project.role === 'manager' ? 'Trưởng' : 'Thành viên'}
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
            </div>
          </section>

          <section className="card">
            <div className="card-h">
              <div className="card-t"><Icon name="calendar" /> Sprint đang chạy</div>
              <span className="badge b-neu">{sprints.length} sprint</span>
            </div>
            <div className="card-b">
              {sprints.length === 0 ? (
                <div className="statebox">
                  <div className="ei"><Icon name="calendar" size="lg" /></div>
                  <h3>Không có sprint đang chạy</h3>
                  <p>Mở một dự án và tạo sprint để theo dõi công việc theo từng tuần.</p>
                </div>
              ) : (
                <div className="col g16">
                  {sprints.map((sprint) => {
                    const sprintPct = sprint.totalTasks > 0 ? Math.round((sprint.doneTasks / sprint.totalTasks) * 100) : 0;
                    return (
                      <div key={sprint.id} className="card sprint-card is-active">
                        <div className="card-h">
                          <div className="card-t">
                            <Icon name="calendar" />
                            {sprint.name}
                            <span className="tagp">{sprint.projectCode}</span>
                          </div>
                          <Link className="btn btn-sm" href={`/du-an/${sprint.projectId}`}>Mở dự án</Link>
                        </div>
                        <div className="card-b col g12">
                          <p className="sprint-goal">{sprint.goal || 'Chưa có mục tiêu cho sprint này.'}</p>
                          <div className="sprint-meta">
                            <span className="sprint-days">
                              <Icon name="clock" size="sm" /> {sprint.startDate} → {sprint.endDate}
                            </span>
                            <div className="sprint-prog">
                              <div className="prog"><i style={{ width: `${sprintPct}%` }} /></div>
                              <span className="pct">{sprint.doneTasks}/{sprint.totalTasks}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </>
      ) : null}
    </Shell>
  );
}
