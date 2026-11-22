'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import { api } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import AdminShell from '../../../components/AdminShell.jsx';
import { HealthTag } from '../../../components/AdminBits.jsx';
import { relativeTime } from '../../../lib/ui.mjs';

const ICON = { api: 'server', database: 'database', storage: 'hard-drive', reminder: 'bell-ring', github: 'github', email: 'mail' };
const OVERALL = { healthy: 'Mọi thành phần hoạt động bình thường', degraded: 'Có thành phần đang suy giảm', unhealthy: 'Có thành phần đang lỗi' };

export default function AdminHealthPage() {
  return (
    <AdminShell title="Tình trạng hệ thống" subtitle="Kiểm tra trực tiếp API, cơ sở dữ liệu, lưu trữ tệp, bộ nhắc việc, webhook GitHub và email.">
      <Health />
    </AdminShell>
  );
}

function Health() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [at, setAt] = useState(null);

  const load = useCallback(async () => {
    setBusy(true);
    try { setData(await api.get('/admin/system/health')); setError(''); setAt(new Date()); } catch (err) { setError(err.message); } finally { setBusy(false); }
  }, []);
  useEffect(() => { load(); const id = setInterval(load, 60000); return () => clearInterval(id); }, [load]);

  if (error && !data) return <div className="banner banner-e"><Icon name="warn" /> <span className="grow">{error}</span><button className="btn btn-sm" onClick={load}>Thử lại</button></div>;
  if (!data) return <div className="skel" style={{ height: 300 }} />;

  return (
    <div className="col g16">
      <div className={`hl-overall hl-${data.overall}`}>
        <HealthTag state={data.overall} />
        <span className="grow strong">{OVERALL[data.overall]}</span>
        <span className="small muted">Kiểm tra lúc {at ? at.toLocaleTimeString('vi-VN') : ''} · tự làm mới mỗi phút</span>
        <button className="btn btn-sm" onClick={load} disabled={busy}><Icon name="refresh" size="sm" /> {busy ? 'Đang kiểm tra…' : 'Kiểm tra lại'}</button>
      </div>
      <div className="hl-grid">
        {data.checks.map((c) => (
          <section key={c.key} className={`card hl-card hl-${c.status}`}>
            <div className="card-h">
              <div className="card-t"><Icon name={ICON[c.key] ?? 'server'} /> {c.name}</div>
              <HealthTag state={c.status} />
            </div>
            <div className="card-b col g8">
              <div className="strong">{c.summary}</div>
              {Object.keys(c.details).length ? (
                <dl className="kv small">
                  {Object.entries(c.details).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className={/^\d{4}-\d{2}-\d{2}T/.test(v) ? '' : 'ell'}>{/^\d{4}-\d{2}-\d{2}T/.test(v) ? relativeTime(v) : v}</dd></Fragment>)}
                </dl>
              ) : null}
            </div>
          </section>
        ))}
      </div>
      <section className="card">
        <div className="card-h"><div className="card-t"><Icon name="info" /> Thông tin phiên bản</div></div>
        <div className="card-b"><dl className="kv">{Object.entries(data.info).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd className="mono">{v}</dd></Fragment>)}</dl></div>
      </section>
      <section className="card">
        <div className="card-h"><div className="card-t"><Icon name="database" /> Sao lưu dữ liệu</div></div>
        <div className="card-b col g8 small">
          <p>Sao lưu chạy <b>ngoài ứng dụng</b> bằng <span className="mono">pg_dump</span> (cần quyền superuser; tài khoản <span className="mono">qlda_app</span> của ứng dụng cố ý không có quyền này). Khôi phục cũng làm bằng dòng lệnh, không có nút trên giao diện.</p>
          <pre className="json">pg_dump -Fc -h 127.0.0.1 -U postgres -d quanlyduan_dev -f backup/qlda-$(date +%F).dump{'\n'}pg_restore -c -h 127.0.0.1 -U postgres -d quanlyduan_dev backup/qlda-YYYY-MM-DD.dump</pre>
        </div>
      </section>
    </div>
  );
}
