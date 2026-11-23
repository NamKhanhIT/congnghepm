'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import { PROJECT_ROLES, formatDateTime } from '../lib/constants.mjs';

// Mời thành viên
export default function InviteMemberModal({ projectId, onClose, onSent }) {
  const [identifier, setIdentifier] = useState('');
  const [role, setRole] = useState('member');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!identifier.trim()) {
      setError('Nhập email hoặc tên đăng nhập của người được mời.');
      return;
    }

    setBusy(true);
    try {
      const invitation = await api.post(`/projects/${projectId}/invitations`, {
        email: identifier.trim(),
        role,
      });
      onSent?.(invitation);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="ov center" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Mời thành viên vào dự án"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="modal-h">
          <div className="modal-t"><Icon name="user-plus" /> Mời thành viên vào dự án</div>
          <button type="button" className="btn btn-ic btn-g btn-sm" onClick={onClose} aria-label="Đóng">
            <Icon name="x" size="sm" />
          </button>
        </div>

        <form className="modal-b col g16" onSubmit={submit}>
          <div className="field">
            <label className="lbl" htmlFor="inv-id">Email hoặc tên đăng nhập<span className="req">*</span></label>
            <input
              id="inv-id"
              className="input"
              autoFocus
              value={identifier}
              onChange={(event) => setIdentifier(event.target.value)}
              placeholder="vidu: nguyen.van.a@cnpm.vn hoặc Nguyễn Văn A"
            />
            <div className="hint">Lời mời sẽ được gửi tới hộp thông báo của người được mời.</div>
          </div>

          <div className="field">
            <label className="lbl" htmlFor="inv-role">Vai trò trong dự án</label>
            <select id="inv-role" className="select" value={role} onChange={(event) => setRole(event.target.value)}>
              {PROJECT_ROLES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </div>

          {error ? <div className="err" role="alert"><Icon name="alert" size="sm" /> {error}</div> : null}

          <div className="row g8">
            <button type="submit" className="btn btn-p" disabled={busy}>
              <Icon name="send" size="sm" /> {busy ? 'Đang gửi…' : 'Gửi lời mời'}
            </button>
            <button type="button" className="btn" onClick={onClose}>Hủy</button>
          </div>
        </form>
      </div>
    </div>
  );
}

// Lời mời đang chờ
export function InvitationList({ projectId, onChanged, reloadKey = 0 }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get(`/projects/${projectId}/invitations`);
      setRows(Array.isArray(data) ? data : []);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  // Tải lời mời khi mở và khi vừa gửi lời mời mới
  useEffect(() => {
    load();
  }, [load, reloadKey]);

  const revoke = async (row) => {
    try {
      await api.delete(`/projects/${projectId}/invitations/${row.id}`);
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading && rows.length === 0) return <div className="skel" style={{ height: 60 }} />;

  if (error && rows.length === 0) {
    return (
      <div className="err" role="alert">
        <Icon name="alert" size="sm" /> {error}{' '}
        <button type="button" className="btn btn-sm" onClick={load}>Thử lại</button>
      </div>
    );
  }

  if (rows.length === 0) {
    return <p className="hint">Chưa có lời mời nào được gửi.</p>;
  }

  return (
    <div className="col g8">
      {error ? <div className="err" role="alert"><Icon name="alert" size="sm" /> {error}</div> : null}
      <ul className="lst">
        {rows.map((row) => (
          <li key={row.id} className="li" style={{ '--cols': 'minmax(0,1fr) auto' }}>
            <div className="c">
              <span className="ttl ell" style={{ display: 'block' }}>{row.email}</span>
              <span className="sub">
                {row.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'} · gửi {formatDateTime(row.createdAt)}
              </span>
            </div>
            <div className="c row g8">
              <span className={`badge ${row.status === 'pending' ? 'b-warn' : row.status === 'accepted' ? 'b-ok' : 'b-neu'}`}>
                {row.status === 'pending' ? 'Đang chờ' : row.status === 'accepted' ? 'Đã chấp nhận' : row.status === 'rejected' ? 'Đã từ chối' : 'Hết hạn'}
              </span>
              {row.status === 'pending' ? (
                <button type="button" className="btn btn-sm btn-do" onClick={() => revoke(row)}>Thu hồi</button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
