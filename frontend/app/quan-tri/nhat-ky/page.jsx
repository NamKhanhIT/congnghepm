'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import AdminShell from '../../../components/AdminShell.jsx';
import { Drawer, EmptyLine } from '../../../components/Bits.jsx';
import { useToast } from '../../../components/ToastProvider.jsx';
import { formatDateTime } from '../../../lib/constants.mjs';
import { AUDIT_LABELS, auditLabel, describeAgent } from '../../../lib/ui.mjs';

const RANGES = [{ v: 1, l: '24 giờ' }, { v: 7, l: '7 ngày' }, { v: 30, l: '30 ngày' }, { v: 90, l: '90 ngày' }];
const GROUPS = [
  { v: '', l: 'Mọi hành động' }, { v: 'auth.login', l: 'Đăng nhập' }, { v: 'auth.', l: 'Xác thực' }, { v: 'admin.user', l: 'Quản lý tài khoản' },
  { v: 'admin.workspace', l: 'Không gian' }, { v: 'admin.announcement', l: 'Thông báo' }, { v: 'admin.settings', l: 'Cấu hình' }, { v: 'admin.elevate', l: 'Vào chế độ quản trị' },
];

export default function AdminAuditPage() {
  return (
    <AdminShell title="Nhật ký kiểm toán" subtitle="Ai làm gì, với tài khoản hay đối tượng nào, khi nào và từ đâu. Không ghi mật khẩu hay nội dung công việc.">
      <Audit />
    </AdminShell>
  );
}

function Audit() {
  const { push } = useToast();
  const [range, setRange] = useState(7);
  const [action, setAction] = useState('');
  const [result, setResult] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('action')) setAction(params.get('action'));
    if (params.get('result')) setResult(params.get('result'));
  }, []);

  const query = useCallback(() => {
    const params = new URLSearchParams({ from: new Date(Date.now() - range * 86400000).toISOString() });
    if (action) params.set('action', action);
    if (result) params.set('result', result);
    if (q.trim()) params.set('q', q.trim());
    return params;
  }, [range, action, result, q]);

  const load = useCallback(async () => {
    const params = query();
    params.set('page', String(page));
    params.set('pageSize', '50');
    try { setData(await api.get(`/admin/audit-logs?${params}`)); } catch (err) { push(err.message, 'err'); }
  }, [query, page, push]);
  useEffect(() => { const id = setTimeout(load, q ? 250 : 0); return () => clearTimeout(id); }, [load, q]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  let meta = {};
  try { meta = open ? JSON.parse(open.metadata || '{}') : {}; } catch { meta = { raw: open?.metadata }; }

  return (
    <>
      <section className="card">
        <div className="toolbar">
          <div className="seg seg-sm">{RANGES.map((r) => <button key={r.v} type="button" className={range === r.v ? 'on' : ''} onClick={() => { setRange(r.v); setPage(1); }}>{r.l}</button>)}</div>
          <select className="select" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} aria-label="Loại hành động">{GROUPS.map((g) => <option key={g.v} value={g.v}>{g.l}</option>)}</select>
          <select className="select" value={result} onChange={(e) => { setResult(e.target.value); setPage(1); }} aria-label="Kết quả"><option value="">Mọi kết quả</option><option value="success">Thành công</option><option value="failure">Thất bại</option></select>
          <div className="icin tb-search"><Icon name="search" size="sm" /><input className="input" placeholder="Người thực hiện, đối tượng, IP" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Tìm trong nhật ký" /></div>
          <a className="btn btn-sm" style={{ marginLeft: 'auto' }} href={`/api/admin/audit-logs/export.csv?${query()}`}><Icon name="download" size="sm" /> Xuất CSV</a>
        </div>
        {!data ? <div className="card-b col g8">{[0, 1, 2, 3].map((i) => <div key={i} className="skel" style={{ height: 30 }} />)}</div> : data.items.length === 0 ? <EmptyLine icon="scroll" text="Không có bản ghi trong khoảng thời gian này." /> : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Thời gian</th><th>Người thực hiện</th><th>Hành động</th><th>Đối tượng</th><th>IP</th><th>Kết quả</th></tr></thead>
              <tbody>
                {data.items.map((a) => (
                  <tr key={a.id} className="click" onClick={() => setOpen(a)}>
                    <td className="small num nowrap">{formatDateTime(a.occurredAt)}</td>
                    <td className="small">{a.actorLabel}</td>
                    <td><span className="strong small">{auditLabel(a.action)}</span><div className="mono muted" style={{ fontSize: 11 }}>{a.action}</div></td>
                    <td className="small">{a.targetLabel ?? '—'}</td>
                    <td className="mono">{a.ip ?? '—'}</td>
                    <td>{a.result === 'success' ? <span className="small t-ok">Thành công</span> : <span className="small t-bad strong">Thất bại</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && pages > 1 ? (
          <div className="card-f row-b"><span className="small muted">{data.total} bản ghi · trang {page}/{pages}</span>
            <div className="row g8"><button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trước</button><button className="btn btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Sau</button></div></div>
        ) : null}
      </section>

      <Drawer open={Boolean(open)} title={open ? auditLabel(open.action) : ''} subtitle={open ? formatDateTime(open.occurredAt) : ''} onClose={() => setOpen(null)} width={520}>
        {open ? (
          <>
            <dl className="kv">
              <dt>Mã hành động</dt><dd className="mono">{open.action}</dd>
              <dt>Người thực hiện</dt><dd>{open.actorLabel}</dd>
              <dt>Đối tượng</dt><dd>{open.targetType ? `${open.targetType} · ` : ''}{open.targetLabel ?? '—'}</dd>
              <dt>Mã đối tượng</dt><dd className="mono">{open.targetId ?? '—'}</dd>
              <dt>IP</dt><dd className="mono">{open.ip ?? '—'}</dd>
              <dt>Thiết bị</dt><dd>{describeAgent(open.userAgent)}</dd>
              <dt>Kết quả</dt><dd>{open.result === 'success' ? 'Thành công' : 'Thất bại'}</dd>
            </dl>
            <div className="lbl">Chi tiết (JSON)</div>
            <pre className="json">{JSON.stringify(meta, null, 2)}</pre>
          </>
        ) : null}
      </Drawer>
      <p className="small muted">Có {Object.keys(AUDIT_LABELS).length} loại hành động được ghi. Bản ghi không bị xoá từ giao diện.</p>
    </>
  );
}
