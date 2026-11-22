'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import AdminShell from '../../../components/AdminShell.jsx';
import { Drawer, EmptyLine } from '../../../components/Bits.jsx';
import { Confirm } from '../../../components/AdminBits.jsx';
import { useToast } from '../../../components/ToastProvider.jsx';
import { formatBytes, relativeTime, vnDate } from '../../../lib/ui.mjs';

export default function AdminWorkspacesPage() {
  return (
    <AdminShell title="Không gian & dự án" subtitle="Chỉ hiển thị siêu dữ liệu và số đếm. Quản trị viên không đọc được tiêu đề, mô tả hay tệp của công việc.">
      <Workspaces />
    </AdminShell>
  );
}

function Workspaces() {
  const { push } = useToast();
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    try { setRows(await api.get(`/admin/workspaces${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`)); } catch (err) { push(err.message, 'err'); }
  }, [q, push]);
  useEffect(() => { const id = setTimeout(load, q ? 250 : 0); return () => clearTimeout(id); }, [load, q]);

  const totals = (rows ?? []).reduce((a, w) => ({ projects: a.projects + w.projectCount, tasks: a.tasks + w.taskCount, storage: a.storage + w.storageBytes }), { projects: 0, tasks: 0, storage: 0 });

  return (
    <>
      <div className="kpis kpis-4">
        <div className="kpi"><span className="kpi-l">Không gian</span><span className="kpi-v num">{rows?.length ?? '—'}</span><span className="kpi-s">{(rows ?? []).filter((w) => w.owners.every((o) => !o.isActive)).length} không gian mất chủ đang hoạt động</span></div>
        <div className="kpi"><span className="kpi-l">Dự án</span><span className="kpi-v num">{totals.projects}</span><span className="kpi-s">trên toàn hệ thống</span></div>
        <div className="kpi"><span className="kpi-l">Công việc</span><span className="kpi-v num">{totals.tasks}</span><span className="kpi-s">{(rows ?? []).reduce((a, w) => a + w.overdueTasks, 0)} việc trễ hạn</span></div>
        <div className="kpi"><span className="kpi-l">Dung lượng tệp</span><span className="kpi-v num">{formatBytes(totals.storage)}</span><span className="kpi-s">tệp minh chứng</span></div>
      </div>
      <section className="card">
        <div className="toolbar">
          <div className="icin tb-search"><Icon name="search" size="sm" /><input className="input" placeholder="Tìm không gian" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm không gian" /></div>
        </div>
        {!rows ? <div className="card-b"><div className="skel" style={{ height: 120 }} /></div> : rows.length === 0 ? <EmptyLine icon="building" text="Chưa có không gian nào." /> : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Không gian</th><th>Chủ sở hữu</th><th className="ta-r">Thành viên</th><th className="ta-r">Dự án</th><th className="ta-r">Việc mở</th><th className="ta-r">Trễ</th><th className="ta-r">Dung lượng</th><th>Hoạt động cuối</th><th>Ngày tạo</th></tr></thead>
              <tbody>
                {rows.map((w) => (
                  <tr key={w.id} className="click" onClick={() => setOpenId(w.id)}>
                    <td className="strong">{w.name}</td>
                    <td>{w.owners.length === 0 ? <span className="t-bad small">Không có chủ</span> : w.owners.map((o) => <div key={o.userId} className="small">{o.fullName}{o.isActive ? '' : <span className="t-bad"> (đã khoá)</span>}</div>)}</td>
                    <td className="ta-r num">{w.memberCount}</td>
                    <td className="ta-r num">{w.projectCount}</td>
                    <td className="ta-r num">{w.openTasks}</td>
                    <td className={`ta-r num${w.overdueTasks ? ' t-bad' : ' muted'}`}>{w.overdueTasks}</td>
                    <td className="ta-r small">{formatBytes(w.storageBytes)}</td>
                    <td className="small muted">{w.lastActivity ? relativeTime(w.lastActivity) : '—'}</td>
                    <td className="small muted">{vnDate(w.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <WorkspaceDetail id={openId} onClose={() => setOpenId(null)} onChanged={load} />
    </>
  );
}

function WorkspaceDetail({ id, onClose, onChanged }) {
  const { push } = useToast();
  const [data, setData] = useState(null);
  const [target, setTarget] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try { setData(await api.get(`/admin/workspaces/${id}`)); } catch (err) { push(err.message, 'err'); }
  }, [id, push]);
  useEffect(() => { setData(null); setTarget(''); load(); }, [id, load]);

  const transfer = async () => {
    setBusy(true);
    try {
      await api.post(`/admin/workspaces/${id}/transfer-owner`, { userId: target });
      push('Đã chuyển quyền chủ không gian.', 'ok');
      setConfirm(false); setTarget('');
      load(); onChanged();
    } catch (err) { push(err.message, 'err'); } finally { setBusy(false); }
  };

  const candidate = data?.members.find((m) => m.userId === target);
  return (
    <>
      <Drawer open={Boolean(id)} title={data?.name ?? 'Đang tải…'} subtitle={data ? `Tạo ngày ${vnDate(data.createdAt)}` : ''} onClose={onClose} width={680}>
        {!data ? <div className="skel" style={{ height: 200 }} /> : (
          <>
            <div className="lbl">Dự án ({data.projects.length})</div>
            {data.projects.length === 0 ? <p className="small muted">Chưa có dự án.</p> : (
              <table className="tbl">
                <thead><tr><th>Mã</th><th>Dự án</th><th>Trưởng dự án</th><th className="ta-r">TV</th><th className="ta-r">Việc mở/tổng</th><th>Sprint</th><th className="ta-r">Tệp</th></tr></thead>
                <tbody>{data.projects.map((p) => (
                  <tr key={p.id}><td><span className="tagp">{p.code}</span></td><td>{p.name}</td><td className="small">{p.managers.join(', ') || '—'}</td><td className="ta-r num">{p.memberCount}</td>
                    <td className="ta-r num">{p.openTasks}/{p.taskCount}{p.overdueTasks ? <span className="t-bad">, {p.overdueTasks} trễ</span> : null}</td><td className="small">{p.activeSprint ?? <span className="muted">Chưa có sprint chạy</span>}</td><td className="ta-r small">{formatBytes(p.storageBytes)}</td></tr>
                ))}</tbody>
              </table>
            )}
            <div className="lbl">Thành viên ({data.members.length})</div>
            <table className="tbl">
              <tbody>{data.members.map((m) => (
                <tr key={m.userId}><td>{m.fullName}{m.isActive ? '' : <span className="small t-bad"> · đã khoá</span>}</td><td className="muted small">{m.email}</td><td>{m.role === 'owner' ? <span className="badge b-acc">Chủ</span> : <span className="small muted">Thành viên</span>}</td></tr>
              ))}</tbody>
            </table>
            <section className="adm-rescue">
              <div className="lbl"><Icon name="lifebuoy" size="sm" /> Cứu hộ: chuyển quyền chủ không gian</div>
              <p className="small muted">Dùng khi chủ không gian đã rời nhóm hoặc bị khoá. Người nhận phải là thành viên của không gian; các chủ hiện tại trở thành thành viên. Thao tác được ghi nhật ký.</p>
              <div className="row g8">
                <select className="select" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Người nhận quyền chủ" style={{ maxWidth: 320 }}>
                  <option value="">Chọn thành viên</option>
                  {data.members.filter((m) => m.role !== 'owner' && m.isActive).map((m) => <option key={m.userId} value={m.userId}>{m.fullName} · {m.email}</option>)}
                </select>
                <button className="btn" disabled={!target} onClick={() => setConfirm(true)}>Chuyển quyền chủ</button>
              </div>
            </section>
          </>
        )}
      </Drawer>
      <Confirm open={confirm} title="Chuyển quyền chủ không gian?" busy={busy} confirmLabel="Chuyển quyền" onClose={() => setConfirm(false)} onConfirm={transfer}
        body={<p><b>{candidate?.fullName}</b> sẽ thành chủ của “{data?.name}”. Chủ hiện tại trở thành thành viên.</p>} />
    </>
  );
}
