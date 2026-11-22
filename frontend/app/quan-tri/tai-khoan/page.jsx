'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import AdminShell from '../../../components/AdminShell.jsx';
import { Avatar, Drawer, EmptyLine } from '../../../components/Bits.jsx';
import { Confirm, SecretBox, UserState } from '../../../components/AdminBits.jsx';
import { useToast } from '../../../components/ToastProvider.jsx';
import { useSession } from '../../../components/SessionProvider.jsx';
import { auditLabel, describeAgent, relativeTime, vnDate } from '../../../lib/ui.mjs';
import { formatDateTime } from '../../../lib/constants.mjs';

const STATUS_TABS = [
  { key: '', label: 'Tất cả', count: 'all' },
  { key: 'active', label: 'Hoạt động', count: 'active' },
  { key: 'locked', label: 'Đã khoá', count: 'locked' },
  { key: 'temp_locked', label: 'Khoá tạm', count: 'tempLocked' },
  { key: 'unverified', label: 'Chưa xác thực', count: 'unverified' },
  { key: 'admins', label: 'Quản trị viên', count: 'admins' },
  { key: 'inactive90', label: 'Không hoạt động 90 ngày', count: 'inactive90' },
];
const EMPTY_FORM = { fullName: '', email: '', phone: '', systemRole: 'user', workspaceId: '', workspaceRole: 'member', passwordMode: 'generate', password: '', mustChangePassword: true };
const CSV_TEMPLATE = '﻿ho_ten,email,so_dien_thoai,vai_tro,khong_gian\nNguyễn Văn An,an.nv@cnpm.vn,0901234567,user,Nhóm CNPM - K19\n';

export default function AdminUsersPage() {
  const [createOpen, setCreateOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  return (
    <AdminShell title="Tài khoản" subtitle="Cấp, khoá, đặt lại mật khẩu và quản lý phiên đăng nhập. Ưu tiên Khoá thay vì Xoá để giữ lịch sử."
      actions={<>
        <button className="btn" onClick={() => setImportOpen(true)}><Icon name="file-csv" size="sm" /> Nhập từ CSV</button>
        <a className="btn" href="/api/admin/users/export.csv"><Icon name="download" size="sm" /> Xuất CSV</a>
        <button className="btn btn-p" onClick={() => setCreateOpen(true)}><Icon name="user-plus" size="sm" /> Cấp tài khoản</button>
      </>}>
      <Users createOpen={createOpen} setCreateOpen={setCreateOpen} importOpen={importOpen} setImportOpen={setImportOpen} />
    </AdminShell>
  );
}

function Users({ createOpen, setCreateOpen, importOpen, setImportOpen }) {
  const { push } = useToast();
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('status')) setStatus(params.get('status'));
    if (params.get('new') === '1') setCreateOpen(true);
  }, [setCreateOpen]);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: '25' });
    if (status) params.set('status', status);
    if (q.trim()) params.set('q', q.trim());
    if (sort) params.set('sort', sort);
    try { setData(await api.get(`/admin/users?${params}`)); } catch (err) { push(err.message, 'err'); }
  }, [page, status, q, sort, push]);

  useEffect(() => { const id = setTimeout(load, q ? 250 : 0); return () => clearTimeout(id); }, [load, q]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <section className="card">
        <div className="toolbar">
          <div className="seg seg-sm adm-tabs">
            {STATUS_TABS.map((t) => (
              <button key={t.key} type="button" className={status === t.key ? 'on' : ''} onClick={() => { setStatus(t.key); setPage(1); }}>
                {t.label} <span className="num muted">{data?.counts?.[t.count] ?? ''}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="toolbar">
          <div className="icin tb-search">
            <Icon name="search" size="sm" />
            <input className="input" placeholder="Tìm theo tên, email, số điện thoại" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Tìm tài khoản" />
          </div>
          <select className="select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sắp xếp">
            <option value="">Mới tạo trước</option>
            <option value="oldest">Cũ nhất trước</option>
            <option value="name">Theo tên</option>
            <option value="last_login">Đăng nhập gần nhất</option>
          </select>
          <span className="small muted" style={{ marginLeft: 'auto' }}>{data ? `${data.total} tài khoản` : ''}</span>
        </div>
        {!data ? <div className="card-b col g8">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skel" style={{ height: 34 }} />)}</div> : data.items.length === 0 ? (
          <EmptyLine icon="user-list" text="Không có tài khoản nào khớp bộ lọc." />
        ) : (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr><th>Người dùng</th><th>Trạng thái</th><th>Vai trò hệ thống</th><th className="ta-r">Không gian</th><th className="ta-r">Dự án</th><th>Email</th><th>Đăng nhập gần nhất</th><th>Ngày tạo</th></tr>
              </thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id} className={`click${selected === u.id ? ' sel' : ''}`} onClick={() => setSelected(u.id)}>
                    <td>
                      <span className="row g8">
                        <Avatar id={u.id} name={u.fullName} url={u.avatarUrl} />
                        <span className="col"><span className="strong">{u.fullName}</span><span className="small muted">{u.email}</span></span>
                      </span>
                    </td>
                    <td><UserState row={u} />{u.mustChangePassword ? <span className="badge b-neu" style={{ marginLeft: 4 }}>Mật khẩu tạm</span> : null}</td>
                    <td>{u.systemRole === 'admin' ? <span className="badge b-navy"><Icon name="shield" size="sm" /> Quản trị viên</span> : <span className="muted small">Người dùng</span>}</td>
                    <td className="ta-r num">{u.workspaceCount}</td>
                    <td className="ta-r num">{u.projectCount}</td>
                    <td>{u.emailVerified ? <span className="small t-ok">Đã xác thực</span> : <span className="small muted">Chưa</span>}</td>
                    <td className="small">{u.lastLoginAt ? relativeTime(u.lastLoginAt) : <span className="muted">Chưa đăng nhập</span>}</td>
                    <td className="small muted">{vnDate(u.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && pages > 1 ? (
          <div className="card-f row-b">
            <span className="small muted">Trang {page}/{pages}</span>
            <div className="row g8">
              <button className="btn btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><Icon name="chev-l" size="sm" /> Trước</button>
              <button className="btn btn-sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Sau <Icon name="chev-r" size="sm" /></button>
            </div>
          </div>
        ) : null}
      </section>

      <UserDetail id={selected} onClose={() => setSelected(null)} onChanged={load} />
      <CreateUser open={createOpen} onClose={() => setCreateOpen(false)} onCreated={load} />
      <ImportUsers open={importOpen} onClose={() => setImportOpen(false)} onDone={load} />
    </>
  );
}

function CreateUser({ open, onClose, onCreated }) {
  const { push } = useToast();
  const [form, setForm] = useState(EMPTY_FORM);
  const [workspaces, setWorkspaces] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!open) return;
    setForm(EMPTY_FORM); setResult(null); setError('');
    api.get('/admin/workspaces').then((rows) => setWorkspaces(rows ?? [])).catch(() => setWorkspaces([]));
  }, [open]);

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      const reply = await api.post('/admin/users', {
        fullName: form.fullName, email: form.email, phone: form.phone || null, systemRole: form.systemRole,
        workspaceId: form.workspaceId || null, workspaceRole: form.workspaceRole,
        password: form.passwordMode === 'manual' ? form.password : null, mustChangePassword: form.mustChangePassword,
      });
      setResult(reply);
      push(`Đã cấp tài khoản cho ${reply.user.fullName}.`, 'ok');
      onCreated();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <Drawer open={open} title="Cấp tài khoản" subtitle="Tài khoản do quản trị viên cấp luôn được ghi nhật ký." onClose={onClose} width={520}
      footer={result
        ? <><button className="btn" onClick={() => { setResult(null); setForm(EMPTY_FORM); }}>Cấp thêm tài khoản</button><button className="btn btn-p" onClick={onClose}>Xong</button></>
        : <><button className="btn" onClick={onClose}>Huỷ</button><button className="btn btn-p" disabled={busy || !form.fullName.trim() || !form.email.trim()} onClick={submit}>{busy ? 'Đang tạo…' : 'Tạo tài khoản'}</button></>}>
      {result ? (
        <div className="col g12">
          <div className="banner banner-o"><Icon name="check-c" /> <span>Đã tạo tài khoản <b>{result.user.email}</b>.</span></div>
          {result.temporaryPassword ? <SecretBox value={result.temporaryPassword} onCopied={() => push('Đã sao chép mật khẩu tạm.', 'ok')} /> : <p className="small muted">Mật khẩu do bạn đặt. {result.user.mustChangePassword ? 'Người dùng sẽ phải đổi ở lần đăng nhập đầu.' : ''}</p>}
        </div>
      ) : (
        <>
          <div className="field"><label className="lbl" htmlFor="cu-name">Họ và tên<span className="req">*</span></label><input id="cu-name" className="input" value={form.fullName} onChange={set('fullName')} /></div>
          <div className="fgrid">
            <div className="field"><label className="lbl" htmlFor="cu-email">Email<span className="req">*</span></label><input id="cu-email" className="input" type="email" value={form.email} onChange={set('email')} placeholder="ten@cnpm.vn" /></div>
            <div className="field"><label className="lbl" htmlFor="cu-phone">Số điện thoại</label><input id="cu-phone" className="input" value={form.phone} onChange={set('phone')} /></div>
          </div>
          <div className="field">
            <span className="lbl">Vai trò hệ thống</span>
            <div className="seg seg-sm"><button type="button" className={form.systemRole === 'user' ? 'on' : ''} onClick={() => setForm({ ...form, systemRole: 'user' })}>Người dùng</button><button type="button" className={form.systemRole === 'admin' ? 'on' : ''} onClick={() => setForm({ ...form, systemRole: 'admin' })}>Quản trị viên</button></div>
            <span className="hint">Quản trị viên quản lý tài khoản và hệ thống, nhưng không tự động là thành viên của dự án nào.</span>
          </div>
          <div className="fgrid">
            <div className="field"><label className="lbl" htmlFor="cu-ws">Thêm vào không gian</label>
              <select id="cu-ws" className="select" value={form.workspaceId} onChange={set('workspaceId')}><option value="">— Không thêm —</option>{workspaces.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</select>
            </div>
            <div className="field"><label className="lbl" htmlFor="cu-wsr">Vai trò trong không gian</label>
              <select id="cu-wsr" className="select" value={form.workspaceRole} onChange={set('workspaceRole')} disabled={!form.workspaceId}><option value="member">Thành viên</option><option value="owner">Chủ không gian</option></select>
            </div>
          </div>
          <div className="field">
            <span className="lbl">Mật khẩu ban đầu</span>
            <label className="check small"><input type="radio" name="pw" checked={form.passwordMode === 'generate'} onChange={() => setForm({ ...form, passwordMode: 'generate' })} /> Tự sinh mật khẩu tạm (khuyến nghị)</label>
            <label className="check small"><input type="radio" name="pw" checked={form.passwordMode === 'manual'} onChange={() => setForm({ ...form, passwordMode: 'manual' })} /> Tự đặt mật khẩu</label>
            {form.passwordMode === 'manual' ? <input className="input" type="text" autoComplete="off" value={form.password} onChange={set('password')} placeholder="Ít nhất 8 ký tự" aria-label="Mật khẩu ban đầu" /> : null}
            <label className="check small"><input type="checkbox" checked={form.mustChangePassword || form.passwordMode === 'generate'} disabled={form.passwordMode === 'generate'} onChange={set('mustChangePassword')} /> Bắt buộc đổi mật khẩu ở lần đăng nhập đầu</label>
          </div>
          {error ? <div className="err" role="alert"><Icon name="alert" /> {error}</div> : null}
        </>
      )}
    </Drawer>
  );
}

function UserDetail({ id, onClose, onChanged }) {
  const { push } = useToast();
  const { user: me } = useSession();
  const [detail, setDetail] = useState(null);
  const [tab, setTab] = useState('info');
  const [secret, setSecret] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null);

  const load = useCallback(async () => {
    if (!id) return;
    try { setDetail(await api.get(`/admin/users/${id}`)); } catch (err) { push(err.message, 'err'); }
  }, [id, push]);

  useEffect(() => { setDetail(null); setSecret(''); setTab('info'); setEdit(null); load(); }, [id, load]);

  if (!id) return null;
  const u = detail?.user;
  const isSelf = u && me?.id === u.id;

  const run = async (fn, okText) => {
    setBusy(true);
    try {
      const result = await fn();
      if (okText) push(okText, 'ok');
      setConfirm(null); setReason(''); setTyped('');
      await load(); onChanged();
      return result ?? true;
    } catch (err) {
      push(err.message, 'err');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const actions = u ? [
    u.isActive
      ? { key: 'lock', label: 'Khoá tài khoản', icon: 'lock', danger: true, disabled: isSelf }
      : { key: 'unlock', label: 'Mở khoá', icon: 'lock-open' },
    u.temporarilyLocked ? { key: 'clear', label: 'Gỡ khoá tạm', icon: 'clock' } : null,
    { key: 'reset', label: 'Đặt lại mật khẩu', icon: 'password' },
    { key: 'revoke', label: 'Đăng xuất mọi thiết bị', icon: 'sign-in' },
    !u.emailVerified ? { key: 'verify', label: 'Đánh dấu đã xác thực email', icon: 'mail-check' } : null,
    { key: 'role', label: u.systemRole === 'admin' ? 'Thu hồi quyền quản trị' : 'Cấp quyền quản trị', icon: 'shield', disabled: isSelf },
    { key: 'delete', label: 'Xoá tài khoản', icon: 'trash', danger: true, disabled: isSelf },
  ].filter(Boolean) : [];

  const doAction = (key) => {
    if (key === 'unlock') return run(() => api.post(`/admin/users/${id}/unlock`, {}), 'Đã mở khoá tài khoản.');
    if (key === 'clear') return run(() => api.post(`/admin/users/${id}/clear-login-lock`, {}), 'Đã gỡ khoá tạm.');
    if (key === 'verify') return run(() => api.post(`/admin/users/${id}/verify-email`, {}), 'Đã xác thực email.');
    return setConfirm(key);
  };

  const confirmDefs = u ? {
    lock: { title: `Khoá tài khoản ${u.email}?`, danger: true, label: 'Khoá tài khoản',
      body: <><p>Người dùng bị đăng xuất khỏi mọi thiết bị và không đăng nhập được nữa. Dữ liệu, công việc và lịch sử được giữ nguyên.</p>
        <label className="lbl" htmlFor="lock-reason">Lý do (ghi vào nhật ký)</label><input id="lock-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ví dụ: Sinh viên đã ra trường" /></>,
      go: () => run(() => api.post(`/admin/users/${id}/lock`, { reason }), 'Đã khoá tài khoản.') },
    reset: { title: `Đặt lại mật khẩu cho ${u.email}?`, label: 'Đặt lại mật khẩu',
      body: <p>Hệ thống sinh mật khẩu tạm mới, đăng xuất người dùng khỏi mọi thiết bị và yêu cầu họ đặt mật khẩu mới ở lần đăng nhập tiếp theo.</p>,
      go: async () => { const r = await run(() => api.post(`/admin/users/${id}/reset-password`, {}), 'Đã đặt lại mật khẩu.'); if (r?.temporaryPassword) setSecret(r.temporaryPassword); } },
    revoke: { title: 'Đăng xuất mọi thiết bị?', label: 'Đăng xuất tất cả',
      body: <p>Tất cả phiên đăng nhập hiện tại của {u.fullName} sẽ bị thu hồi.</p>,
      go: () => run(() => api.post(`/admin/users/${id}/revoke-sessions`, {}), 'Đã đăng xuất mọi thiết bị.') },
    role: { title: u.systemRole === 'admin' ? 'Thu hồi quyền quản trị?' : 'Cấp quyền quản trị hệ thống?', danger: u.systemRole !== 'admin', label: 'Xác nhận',
      body: <p>{u.systemRole === 'admin' ? 'Người này sẽ trở về vai trò người dùng thường.' : 'Người này sẽ quản lý được mọi tài khoản và cấu hình hệ thống.'} Các phiên hiện tại sẽ bị đăng xuất để vai trò mới có hiệu lực.</p>,
      go: () => run(() => api.patch(`/admin/users/${id}`, { systemRole: u.systemRole === 'admin' ? 'user' : 'admin' }), 'Đã đổi vai trò hệ thống.') },
    delete: { title: `Xoá vĩnh viễn ${u.email}?`, danger: true, label: 'Xoá vĩnh viễn', typedOk: typed.trim().toLowerCase() === u.email,
      body: <><p>Chỉ xoá được tài khoản chưa tạo dữ liệu nào. Nếu tài khoản đã tham gia dự án, hãy <b>Khoá</b> thay vì Xoá.</p>
        <label className="lbl" htmlFor="del-typed">Gõ <span className="mono">{u.email}</span> để xác nhận</label><input id="del-typed" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} /></>,
      go: async () => { const ok = await run(() => api.delete(`/admin/users/${id}`), 'Đã xoá tài khoản.'); if (ok) onClose(); } },
  } : {};
  const c = confirm ? confirmDefs[confirm] : null;

  return (
    <>
      <Drawer open={Boolean(id)} title={u?.fullName ?? 'Đang tải…'} subtitle={u?.email} onClose={onClose} width={600}>
        {!detail ? <div className="skel" style={{ height: 200 }} /> : (
          <>
            <div className="row g8 wrap">
              <UserState row={u} />
              {u.systemRole === 'admin' ? <span className="badge b-navy"><Icon name="shield" size="sm" /> Quản trị viên</span> : <span className="badge b-neu">Người dùng</span>}
              {u.mustChangePassword ? <span className="badge b-neu">Đang dùng mật khẩu tạm</span> : null}
              {u.emailVerified ? <span className="badge b-ok">Email đã xác thực</span> : <span className="badge b-warn">Email chưa xác thực</span>}
            </div>
            {secret ? <SecretBox value={secret} onCopied={() => push('Đã sao chép mật khẩu tạm.', 'ok')} /> : null}
            {!u.isActive && u.deactivationReason ? <div className="banner banner-n"><Icon name="lock" /> <span>Đã khoá {relativeTime(u.deactivatedAt)} · Lý do: {u.deactivationReason}</span></div> : null}

            <div className="adm-actions">
              {actions.map((a) => (
                <button key={a.key} type="button" className={`btn btn-sm${a.danger ? ' btn-do' : ''}`} disabled={a.disabled || busy} onClick={() => doAction(a.key)}
                  title={a.disabled ? 'Không áp dụng cho chính bạn' : undefined}>
                  <Icon name={a.icon} size="sm" /> {a.label}
                </button>
              ))}
            </div>

            <div className="tabs">
              {[['info', 'Thông tin'], ['membership', `Không gian & dự án (${detail.workspaces.length + detail.projects.length})`], ['sessions', `Phiên (${detail.sessions.length})`], ['logins', 'Lịch sử đăng nhập'], ['audit', 'Nhật ký']].map(([k, l]) => (
                <button key={k} type="button" className={`tab${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{l}</button>
              ))}
            </div>

            {tab === 'info' ? (
              edit ? (
                <div className="col g12">
                  <div className="field"><label className="lbl" htmlFor="ed-name">Họ và tên</label><input id="ed-name" className="input" value={edit.fullName} onChange={(e) => setEdit({ ...edit, fullName: e.target.value })} /></div>
                  <div className="field"><label className="lbl" htmlFor="ed-phone">Số điện thoại</label><input id="ed-phone" className="input" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></div>
                  <div className="row g8"><button className="btn btn-p btn-sm" disabled={busy} onClick={async () => { await run(() => api.patch(`/admin/users/${id}`, { fullName: edit.fullName, phone: edit.phone }), 'Đã lưu thông tin.'); setEdit(null); }}>Lưu</button><button className="btn btn-sm" onClick={() => setEdit(null)}>Huỷ</button></div>
                </div>
              ) : (
                <>
                  <dl className="kv">
                    <dt>Email</dt><dd>{u.email}</dd>
                    <dt>Điện thoại</dt><dd>{u.phone || '—'}</dd>
                    <dt>Ngày tạo</dt><dd>{formatDateTime(u.createdAt)}</dd>
                    <dt>Đăng nhập cuối</dt><dd>{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : 'Chưa đăng nhập'}</dd>
                    <dt>Dữ liệu</dt><dd>{detail.content.tasksCreated} việc đã tạo · {detail.content.tasksAssigned} việc đang giữ · {detail.content.attachments} tệp</dd>
                  </dl>
                  <div><button className="btn btn-sm" onClick={() => setEdit({ fullName: u.fullName, phone: u.phone ?? '' })}><Icon name="edit" size="sm" /> Sửa thông tin</button></div>
                </>
              )
            ) : null}

            {tab === 'membership' ? (
              <div className="col g12">
                <div className="lbl">Không gian</div>
                {detail.workspaces.length === 0 ? <p className="small muted">Chưa thuộc không gian nào.</p> : (
                  <table className="tbl"><tbody>{detail.workspaces.map((w) => <tr key={w.id}><td>{w.name}</td><td>{w.role === 'owner' ? 'Chủ không gian' : 'Thành viên'}</td><td className="small muted">từ {vnDate(w.joinedAt)}</td></tr>)}</tbody></table>
                )}
                <div className="lbl">Dự án <span className="small muted">(chỉ siêu dữ liệu)</span></div>
                {detail.projects.length === 0 ? <p className="small muted">Chưa tham gia dự án nào.</p> : (
                  <table className="tbl"><tbody>{detail.projects.map((p) => <tr key={p.id}><td><span className="tagp">{p.code}</span> {p.name}</td><td className="muted">{p.workspaceName}</td><td>{p.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}</td></tr>)}</tbody></table>
                )}
              </div>
            ) : null}

            {tab === 'sessions' ? (
              detail.sessions.length === 0 ? <p className="small muted">Không có phiên nào đang mở.</p> : (
                <table className="tbl">
                  <thead><tr><th>Thiết bị</th><th>IP</th><th>Hoạt động</th><th /></tr></thead>
                  <tbody>{detail.sessions.map((s) => (
                    <tr key={s.id}><td>{describeAgent(s.userAgent)}</td><td className="mono">{s.ip ?? '—'}</td><td className="small">{relativeTime(s.lastSeenAt ?? s.createdAt)}</td>
                      <td className="ta-r"><button className="btn btn-xs" disabled={busy} onClick={() => run(() => api.delete(`/admin/users/${id}/sessions/${s.id}`), 'Đã đăng xuất thiết bị.')}>Đăng xuất</button></td></tr>
                  ))}</tbody>
                </table>
              )
            ) : null}

            {tab === 'logins' ? (
              detail.logins.length === 0 ? <p className="small muted">Chưa có lịch sử đăng nhập.</p> : (
                <table className="tbl">
                  <thead><tr><th>Thời gian</th><th>Kết quả</th><th>IP</th><th>Thiết bị</th></tr></thead>
                  <tbody>{detail.logins.map((l) => (
                    <tr key={l.id}><td className="small">{formatDateTime(l.occurredAt)}</td><td>{l.result === 'success' ? <span className="small t-ok">{auditLabel(l.action)}</span> : <span className="small t-bad">{auditLabel(l.action)}</span>}</td><td className="mono">{l.ip ?? '—'}</td><td className="small">{describeAgent(l.userAgent)}</td></tr>
                  ))}</tbody>
                </table>
              )
            ) : null}

            {tab === 'audit' ? (
              detail.audit.length === 0 ? <p className="small muted">Chưa có bản ghi.</p> : (
                <ol className="feed" style={{ padding: 0 }}>
                  {detail.audit.map((a) => (
                    <li key={a.id}><i className={`fd ${a.result === 'failure' ? 'fd-bad' : 'fd-done'}`} /><div className="c"><div className="ft"><b>{auditLabel(a.action)}</b>{a.targetLabel ? ` · ${a.targetLabel}` : ''}</div><div className="fm">{a.actorLabel} · {formatDateTime(a.occurredAt)}</div></div></li>
                  ))}
                </ol>
              )
            ) : null}
          </>
        )}
      </Drawer>
      {c ? (
        <Confirm open title={c.title} body={c.body} danger={c.danger} confirmLabel={c.label} busy={busy}
          typed={confirm === 'delete' ? { ok: c.typedOk } : null} onConfirm={c.go} onClose={() => { setConfirm(null); setTyped(''); setReason(''); }} />
      ) : null}
    </>
  );
}

function ImportUsers({ open, onClose, onDone }) {
  const { push } = useToast();
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (open) { setCsv(''); setPreview(null); setResult(null); } }, [open]);

  const readFile = async (file) => {
    if (!file) return;
    setCsv(await file.text());
    setPreview(null);
  };

  const check = async (dryRun) => {
    setBusy(true);
    try {
      const reply = await api.post('/admin/users/import', { csv, dryRun });
      if (dryRun) setPreview(reply); else { setResult(reply); onDone(); push(`Đã tạo ${reply.created} tài khoản.`, 'ok'); }
    } catch (err) { push(err.message, 'err'); } finally { setBusy(false); }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'mau-nhap-tai-khoan.csv'; a.click(); URL.revokeObjectURL(url);
  };

  const downloadResult = () => {
    const lines = ['dong,ho_ten,email,trang_thai,mat_khau_tam,ghi_chu', ...result.rows.map((r) => [r.line, r.fullName, r.email, r.status, r.temporaryPassword ?? '', r.message ?? ''].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))];
    const url = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = 'ket-qua-nhap-tai-khoan.csv'; a.click(); URL.revokeObjectURL(url);
  };

  const rows = (result ?? preview)?.rows ?? [];
  return (
    <Drawer open={open} title="Nhập tài khoản từ CSV" subtitle="Bước 1: xem trước và kiểm tra · Bước 2: tạo tài khoản kèm mật khẩu tạm" onClose={onClose} width={720}
      footer={result
        ? <><button className="btn" onClick={downloadResult}><Icon name="download" size="sm" /> Tải kết quả (kèm mật khẩu tạm)</button><button className="btn btn-p" onClick={onClose}>Xong</button></>
        : <><button className="btn" disabled={busy || !csv.trim()} onClick={() => check(true)}>Kiểm tra</button><button className="btn btn-p" disabled={busy || !preview || preview.valid === 0} onClick={() => check(false)}>Tạo {preview?.valid ?? 0} tài khoản</button></>}>
      {result ? <div className="banner banner-o"><Icon name="check-c" /> Đã tạo {result.created} tài khoản. Tải tệp kết quả ngay — mật khẩu tạm không được lưu lại.</div> : (
        <>
          <div className="row g8 wrap">
            <button type="button" className="btn btn-sm" onClick={downloadTemplate}><Icon name="file-csv" size="sm" /> Tải tệp mẫu</button>
            <label className="btn btn-sm"><Icon name="upload" size="sm" /> Chọn tệp CSV<input type="file" accept=".csv,text/csv" hidden onChange={(e) => readFile(e.target.files?.[0])} /></label>
            <span className="small muted">Cột: ho_ten, email, so_dien_thoai, vai_tro (user/admin), khong_gian. Lưu UTF-8 để giữ dấu tiếng Việt.</span>
          </div>
          <textarea className="textarea mono" rows={6} value={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null); }} placeholder="Hoặc dán nội dung CSV vào đây" aria-label="Nội dung CSV" />
        </>
      )}
      {rows.length ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Dòng</th><th>Họ tên</th><th>Email</th><th>Vai trò</th><th>Không gian</th><th>Kết quả</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.line}><td className="num">{r.line}</td><td>{r.fullName}</td><td>{r.email}</td><td>{r.systemRole === 'admin' ? 'Quản trị' : 'Người dùng'}</td><td className="muted">{r.workspace ?? '—'}</td>
                <td>{r.status === 'error' ? <span className="small t-bad">{r.message}</span> : r.status === 'created' ? <span className="small t-ok">Đã tạo</span> : <span className="small t-ok">Hợp lệ</span>}</td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : null}
      {preview && !result ? <p className="small muted">{preview.valid} dòng hợp lệ · {preview.invalid} dòng lỗi (sẽ bị bỏ qua).</p> : null}
    </Drawer>
  );
}
