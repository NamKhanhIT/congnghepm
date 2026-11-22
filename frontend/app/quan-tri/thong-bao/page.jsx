'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import AdminShell from '../../../components/AdminShell.jsx';
import AnnouncementBar from '../../../components/AnnouncementBar.jsx';
import { Drawer, EmptyLine } from '../../../components/Bits.jsx';
import { Confirm } from '../../../components/AdminBits.jsx';
import { useToast } from '../../../components/ToastProvider.jsx';
import { formatDateTime } from '../../../lib/constants.mjs';
import { relativeTime } from '../../../lib/ui.mjs';

const SEVERITY = { info: 'Thông tin', warning: 'Cảnh báo', maintenance: 'Bảo trì', critical: 'Khẩn' };
const DISPLAY = { banner: 'Banner đầu trang', bell: 'Chuông & trang Thông báo', both: 'Cả hai' };
const AUDIENCE = { all: 'Mọi người dùng', admins: 'Chỉ quản trị viên', workspace: 'Thành viên một không gian' };
const STATE = { draft: ['b-neu', 'Nháp'], scheduled: ['b-info', 'Đã lên lịch'], active: ['b-ok', 'Đang hiển thị'], expired: ['b-neu', 'Hết hạn'] };

function toLocalInput(value) {
  if (!value) return '';
  const d = new Date(value);
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 16);
}
function fromLocalInput(value) { return value ? new Date(value).toISOString() : null; }

const EMPTY = { title: '', body: '', severity: 'info', display: 'banner', audience: 'all', workspaceId: '', startsAt: '', endsAt: '', dismissible: true, isPublished: true };

export default function AdminAnnouncementsPage() {
  const [editing, setEditing] = useState(null);
  return (
    <AdminShell title="Thông báo hệ thống" subtitle="Banner đầu trang hoặc tin trong chuông thông báo, có lịch hiển thị. Không đưa thông tin nhạy cảm vào thông báo."
      actions={<>
        <button className="btn" onClick={() => setEditing({ ...EMPTY, severity: 'maintenance', title: 'Bảo trì hệ thống', body: 'Hệ thống sẽ tạm ngừng để bảo trì trong khung giờ trên. Vui lòng lưu công việc trước thời điểm bắt đầu.', dismissible: false })}><Icon name="gear" size="sm" /> Mẫu bảo trì</button>
        <button className="btn btn-p" onClick={() => setEditing({ ...EMPTY })}><Icon name="megaphone" size="sm" /> Soạn thông báo</button>
      </>}>
      <Announcements editing={editing} setEditing={setEditing} />
    </AdminShell>
  );
}

function Announcements({ editing, setEditing }) {
  const { push } = useToast();
  const [rows, setRows] = useState(null);
  const [workspaces, setWorkspaces] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remove, setRemove] = useState(null);

  const load = useCallback(async () => {
    try { setRows(await api.get('/admin/announcements')); } catch (err) { push(err.message, 'err'); }
  }, [push]);
  useEffect(() => { load(); api.get('/admin/workspaces').then(setWorkspaces).catch(() => {}); }, [load]);
  useEffect(() => { setError(''); }, [editing]);

  const save = async () => {
    setBusy(true);
    setError('');
    const body = {
      title: editing.title, body: editing.body, severity: editing.severity, display: editing.display, audience: editing.audience,
      workspaceId: editing.audience === 'workspace' ? editing.workspaceId || null : null,
      startsAt: fromLocalInput(editing.startsAt), endsAt: fromLocalInput(editing.endsAt), dismissible: editing.dismissible, isPublished: editing.isPublished,
    };
    try {
      if (editing.id) await api.put(`/admin/announcements/${editing.id}`, body); else await api.post('/admin/announcements', body);
      push(editing.isPublished ? 'Đã đăng thông báo.' : 'Đã lưu nháp.', 'ok');
      setEditing(null);
      load();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  const del = async () => {
    setBusy(true);
    try { await api.delete(`/admin/announcements/${remove.id}`); push('Đã xoá thông báo.', 'ok'); setRemove(null); load(); } catch (err) { push(err.message, 'err'); } finally { setBusy(false); }
  };

  const set = (key) => (e) => setEditing({ ...editing, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <>
      <section className="card">
        {!rows ? <div className="card-b"><div className="skel" style={{ height: 120 }} /></div> : rows.length === 0 ? (
          <EmptyLine icon="megaphone" text="Chưa có thông báo nào. Soạn thông báo đầu tiên, ví dụ lịch bảo trì hay hạn nộp báo cáo." />
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead><tr><th>Thông báo</th><th>Mức độ</th><th>Hiển thị</th><th>Đối tượng</th><th>Thời gian</th><th>Trạng thái</th><th /></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <td><div className="strong">{a.title}</div><div className="small muted ell" style={{ maxWidth: 360 }}>{a.body}</div></td>
                    <td><span className={`sev sev-${a.severity}`}>{SEVERITY[a.severity]}</span></td>
                    <td className="small">{DISPLAY[a.display]}</td>
                    <td className="small">{a.audience === 'workspace' ? a.workspaceName : AUDIENCE[a.audience]}</td>
                    <td className="small">{formatDateTime(a.startsAt)}<br /><span className="muted">{a.endsAt ? `đến ${formatDateTime(a.endsAt)}` : 'không hẹn giờ tắt'}</span></td>
                    <td><span className={`badge ${STATE[a.state][0]}`}>{STATE[a.state][1]}</span><div className="small muted">{a.createdByName} · {relativeTime(a.updatedAt)}</div></td>
                    <td className="ta-r">
                      <div className="row g4" style={{ justifyContent: 'flex-end' }}>
                        <button className="btn btn-xs" onClick={() => setEditing({ ...a, workspaceId: a.workspaceId ?? '', startsAt: toLocalInput(a.startsAt), endsAt: toLocalInput(a.endsAt) })}><Icon name="edit" size="sm" /> Sửa</button>
                        {a.state === 'expired' ? <button className="btn btn-xs" onClick={() => setEditing({ ...a, id: undefined, workspaceId: a.workspaceId ?? '', startsAt: '', endsAt: '', isPublished: true })}>Dùng lại</button> : null}
                        <button className="btn btn-xs btn-g" onClick={() => setRemove(a)} aria-label="Xoá"><Icon name="trash" size="sm" /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Drawer open={Boolean(editing)} title={editing?.id ? 'Sửa thông báo' : 'Soạn thông báo'} onClose={() => setEditing(null)} width={600}
        footer={<><button className="btn" onClick={() => setEditing(null)}>Huỷ</button><button className="btn btn-p" disabled={busy || !editing?.title?.trim() || !editing?.body?.trim()} onClick={save}>{busy ? 'Đang lưu…' : editing?.isPublished ? 'Đăng' : 'Lưu nháp'}</button></>}>
        {editing ? (
          <>
            <div className="lbl">Xem trước</div>
            <div className="annc-preview"><AnnouncementBar preview={{ title: editing.title || 'Tiêu đề thông báo', body: editing.body || 'Nội dung hiển thị cho người dùng.', severity: editing.severity, dismissible: editing.dismissible, endsAt: fromLocalInput(editing.endsAt) }} /></div>
            <div className="field"><label className="lbl" htmlFor="an-title">Tiêu đề</label><input id="an-title" className="input" maxLength={160} value={editing.title} onChange={set('title')} /></div>
            <div className="field"><label className="lbl" htmlFor="an-body">Nội dung</label><textarea id="an-body" className="textarea" value={editing.body} onChange={set('body')} /></div>
            <div className="fgrid">
              <div className="field"><label className="lbl" htmlFor="an-sev">Mức độ</label><select id="an-sev" className="select" value={editing.severity} onChange={set('severity')}>{Object.entries(SEVERITY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div className="field"><label className="lbl" htmlFor="an-dis">Hiển thị ở</label><select id="an-dis" className="select" value={editing.display} onChange={set('display')}>{Object.entries(DISPLAY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              <div className="field"><label className="lbl" htmlFor="an-aud">Đối tượng</label><select id="an-aud" className="select" value={editing.audience} onChange={set('audience')}>{Object.entries(AUDIENCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
              {editing.audience === 'workspace' ? (
                <div className="field"><label className="lbl" htmlFor="an-ws">Không gian</label><select id="an-ws" className="select" value={editing.workspaceId} onChange={set('workspaceId')}><option value="">Chọn không gian</option>{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></div>
              ) : <div />}
              <div className="field"><label className="lbl" htmlFor="an-start">Bắt đầu</label><input id="an-start" className="input" type="datetime-local" value={editing.startsAt} onChange={set('startsAt')} /><span className="hint">Để trống = hiển thị ngay.</span></div>
              <div className="field"><label className="lbl" htmlFor="an-end">Kết thúc</label><input id="an-end" className="input" type="datetime-local" value={editing.endsAt} onChange={set('endsAt')} /><span className="hint">Để trống = hiển thị đến khi tắt.</span></div>
            </div>
            <label className="check small"><input type="checkbox" checked={editing.dismissible && editing.severity !== 'critical'} disabled={editing.severity === 'critical'} onChange={set('dismissible')} /> Người dùng được ẩn thông báo này {editing.severity === 'critical' ? '(thông báo khẩn luôn hiển thị)' : ''}</label>
            <label className="check small"><input type="checkbox" checked={editing.isPublished} onChange={set('isPublished')} /> Đăng ngay (bỏ chọn để lưu nháp)</label>
            {error ? <div className="err" role="alert"><Icon name="alert" /> {error}</div> : null}
          </>
        ) : null}
      </Drawer>

      <Confirm open={Boolean(remove)} danger title="Xoá thông báo?" confirmLabel="Xoá" busy={busy} onClose={() => setRemove(null)} onConfirm={del}
        body={<p>“{remove?.title}” sẽ bị xoá khỏi danh sách. Muốn giữ lịch sử, hãy đặt thời điểm kết thúc thay vì xoá.</p>} />
    </>
  );
}
