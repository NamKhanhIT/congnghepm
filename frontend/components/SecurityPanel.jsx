'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { useToast } from './ToastProvider.jsx';
import { formatDateTime } from '../lib/constants.mjs';
import { describeAgent } from '../lib/ui.mjs';

// Tab "Bảo mật" trong trang tài khoản: đổi mật khẩu và quản lý các phiên đăng nhập.
export default function SecurityPanel() {
  const { push } = useToast();
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sessions, setSessions] = useState(null);

  const loadSessions = useCallback(async () => {
    try { const rows = await api.get('/auth/sessions'); setSessions(Array.isArray(rows) ? rows : []); } catch { setSessions([]); }
  }, []);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (form.next !== form.confirm) { setError('Mật khẩu nhập lại chưa khớp.'); return; }
    setBusy(true);
    try {
      await api.post('/auth/change-password', { currentPassword: form.current, newPassword: form.next });
      setForm({ current: '', next: '', confirm: '' });
      push('Đã đổi mật khẩu. Các thiết bị khác đã được đăng xuất.', 'ok');
      loadSessions();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id) => {
    try {
      await api.delete(`/auth/sessions/${id}`);
      push('Đã đăng xuất thiết bị.', 'ok');
      loadSessions();
    } catch (err) {
      push(err.message, 'err');
    }
  };

  return (
    <div className="split-2">
      <section className="card">
        <div className="card-h"><div className="card-t"><Icon name="password" /> Đổi mật khẩu</div></div>
        <form className="card-b col g12" onSubmit={submit} noValidate>
          <div className="field">
            <label className="lbl" htmlFor="pw-cur">Mật khẩu hiện tại</label>
            <input id="pw-cur" className="input" type="password" autoComplete="current-password" value={form.current}
              onChange={(e) => setForm({ ...form, current: e.target.value })} />
          </div>
          <div className="field">
            <label className="lbl" htmlFor="pw-new">Mật khẩu mới</label>
            <input id="pw-new" className="input" type="password" autoComplete="new-password" value={form.next}
              onChange={(e) => setForm({ ...form, next: e.target.value })} aria-describedby="pw-hint" />
            <span className="hint" id="pw-hint">Ít nhất 8 ký tự. Cụm từ dài dễ nhớ an toàn hơn mật khẩu ngắn phức tạp.</span>
          </div>
          <div className="field">
            <label className="lbl" htmlFor="pw-again">Nhập lại mật khẩu mới</label>
            <input id="pw-again" className="input" type="password" autoComplete="new-password" value={form.confirm}
              onChange={(e) => setForm({ ...form, confirm: e.target.value })} />
          </div>
          {error ? <div className="err" role="alert"><Icon name="alert" /> {error}</div> : null}
          <div><button className="btn btn-p" disabled={busy || !form.current || !form.next}>{busy ? 'Đang lưu…' : 'Đổi mật khẩu'}</button></div>
        </form>
      </section>

      <section className="card">
        <div className="card-h">
          <div className="card-t"><Icon name="devices" /> Phiên đăng nhập</div>
          <span className="small muted">{sessions ? `${sessions.length} thiết bị` : ''}</span>
        </div>
        <div className="lst">
          {sessions === null ? <div className="li"><span className="muted small">Đang tải…</span></div> : null}
          {sessions?.map((s) => (
            <div className="li" key={s.id} style={{ '--cols': 'minmax(0,1fr) auto' }}>
              <div className="c">
                <div className="ttl">{describeAgent(s.userAgent)} {s.current ? <span className="badge b-ok">Thiết bị này</span> : null}</div>
                <div className="sub">
                  {s.ip ? <span className="mono">{s.ip}</span> : 'Không rõ IP'} · hoạt động {formatDateTime(s.lastSeenAt ?? s.createdAt)}
                </div>
              </div>
              {s.current ? null : (
                <button className="btn btn-sm" onClick={() => revoke(s.id)}><Icon name="sign-in" size="sm" /> Đăng xuất</button>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
