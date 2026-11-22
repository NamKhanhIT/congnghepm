'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import AdminShell from '../../components/AdminShell.jsx';
import { EmptyLine, MiniBars } from '../../components/Bits.jsx';
import { HealthTag } from '../../components/AdminBits.jsx';
import { CountUp } from '../../components/Motion.jsx';
import { auditLabel, formatBytes, relativeTime } from '../../lib/ui.mjs';

const LEVEL_ICON = { info: 'info', warning: 'warn', danger: 'shield-warn' };

export default function AdminOverviewPage() {
  return (
    <AdminShell title="Tổng quan hệ thống" subtitle="Tài khoản, dữ liệu và tình trạng vận hành — chỉ số liệu, không chứa nội dung công việc của dự án."
      actions={<Link className="btn btn-p" href="/quan-tri/tai-khoan?new=1"><Icon name="user-plus" size="sm" /> Cấp tài khoản</Link>}>
      <Overview />
    </AdminShell>
  );
}

function Overview() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { setData(await api.get('/admin/overview')); setError(''); } catch (err) { setError(err.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="banner banner-e"><Icon name="warn" /> <span className="grow">{error}</span><button className="btn btn-sm" onClick={load}>Thử lại</button></div>;
  if (!data) return <div className="col g12"><div className="skel" style={{ height: 90 }} /><div className="skel" style={{ height: 260 }} /></div>;

  const u = data.users;
  const c = data.content;
  return (
    <div className="col g16">
      <div className="kpis kpis-4">
        <Link href="/quan-tri/tai-khoan" className="kpi"><span className="kpi-l">Tài khoản</span><span className="kpi-v num"><CountUp value={u.total} /></span><span className="kpi-s">{u.active} hoạt động · {u.locked} đã khoá · {u.newThisWeek} mới tuần này</span></Link>
        <Link href="/quan-tri/nhat-ky?action=auth.login" className="kpi"><span className="kpi-l">Đăng nhập 7 ngày</span><span className="kpi-v num"><CountUp value={data.logins7d} /></span><span className="kpi-s">{data.activeSessions} phiên đang mở · {data.failedLogins7d} lần thất bại</span></Link>
        <Link href="/quan-tri/khong-gian" className="kpi"><span className="kpi-l">Không gian / dự án</span><span className="kpi-v num">{c.workspaces} / {c.projects}</span><span className="kpi-s">{c.activeSprints} sprint đang chạy</span></Link>
        <Link href="/quan-tri/he-thong" className="kpi"><span className="kpi-l">Tệp minh chứng</span><span className="kpi-v num">{formatBytes(c.storageBytes)}</span><span className="kpi-s">{c.attachments} tệp đã tải lên</span></Link>
      </div>

      <div className="ov-grid">
        <div className="col g16">
          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="warn" /> Cần chú ý</div><span className="small muted">{data.attention.length} mục</span></div>
            {data.attention.length === 0 ? <EmptyLine icon="check-c" text="Không có gì cần xử lý ngay." /> : (
              <div className="lst">
                {data.attention.map((a, i) => (
                  <Link key={i} href={a.href} className={`li att-row att-${a.level}`}>
                    <Icon name={LEVEL_ICON[a.level] ?? 'info'} size="sm" />
                    <span className="c">{a.text}</span>
                    <Icon name="chev-r" size="sm" />
                  </Link>
                ))}
              </div>
            )}
          </section>

          <div className="split-2">
            <section className="card">
              <div className="card-h"><div className="card-t"><Icon name="user-plus" /> Tài khoản mới mỗi tuần</div></div>
              <div className="card-b"><MiniBars data={data.weeks} valueKey="newUsers" /></div>
            </section>
            <section className="card">
              <div className="card-h"><div className="card-t"><Icon name="sign-in" /> Lượt đăng nhập mỗi tuần</div></div>
              <div className="card-b"><MiniBars data={data.weeks} valueKey="logins" /></div>
            </section>
          </div>

          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="check-c" /> Công việc hoàn thành mỗi tuần (toàn hệ thống)</div><span className="small muted">{c.tasks} việc · {c.openTasks} đang mở · {c.overdueTasks} trễ</span></div>
            <div className="card-b"><MiniBars data={data.weeks} valueKey="tasksDone" /></div>
          </section>
        </div>

        <div className="col g16">
          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="heartbeat" /> Tình trạng</div><Link href="/quan-tri/he-thong" className="small">Chi tiết</Link></div>
            <div className="lst">
              <div className="li hl-row"><span>Cơ sở dữ liệu</span><HealthTag state={data.health.database} /></div>
              <div className="li hl-row"><span>Bộ nhắc việc (chạy nền)</span><HealthTag state={data.health.reminder} /></div>
              <div className="li hl-row"><span>API khởi động</span><span className="small muted">{relativeTime(data.health.startedAt)}</span></div>
            </div>
          </section>

          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="users" /> Tài khoản theo trạng thái</div></div>
            <div className="lst">
              {[
                ['Đang hoạt động', u.active, 'active'], ['Đã khoá', u.locked, 'locked'], ['Khoá tạm (sai mật khẩu)', u.tempLocked, 'temp_locked'],
                ['Chưa xác thực email', u.unverified, 'unverified'], ['Phải đổi mật khẩu', u.mustChange, ''], ['Quản trị viên', u.admins, 'admins'],
              ].map(([label, value, status]) => (
                <Link key={label} href={status ? `/quan-tri/tai-khoan?status=${status}` : '/quan-tri/tai-khoan'} className="li hl-row"><span>{label}</span><b className="num">{value}</b></Link>
              ))}
            </div>
          </section>

          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="scroll" /> Hoạt động quản trị gần đây</div><Link href="/quan-tri/nhat-ky" className="small">Nhật ký</Link></div>
            {data.recent.length === 0 ? <EmptyLine icon="scroll" text="Chưa có bản ghi nào." /> : (
              <ol className="feed">
                {data.recent.map((a) => (
                  <li key={a.id}>
                    <i className={`fd ${a.result === 'failure' ? 'fd-bad' : 'fd-done'}`} aria-hidden="true" />
                    <div className="c">
                      <div className="ft"><b>{auditLabel(a.action)}</b>{a.targetLabel ? <> · {a.targetLabel}</> : null}</div>
                      <div className="fm ell">{a.actorLabel} · {relativeTime(a.occurredAt)}</div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
