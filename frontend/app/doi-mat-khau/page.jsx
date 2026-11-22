'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import Logo from '../../components/Logo.jsx';
import { useSession } from '../../components/SessionProvider.jsx';

// Đặt mật khẩu mới — bắt buộc khi tài khoản được quản trị viên cấp mật khẩu tạm.
export default function ChangePasswordPage() {
  const router = useRouter();
  const { user, loading, refresh, logout } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/dang-nhap');
    else if (!user.mustChangePassword) router.replace('/tong-quan');
  }, [user, loading, router]);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!current || !next) { setError('Nhập đủ mật khẩu tạm và mật khẩu mới.'); return; }
    if (next !== again) { setError('Mật khẩu nhập lại chưa khớp.'); return; }
    setBusy(true);
    try {
      await api.post('/auth/change-password', { currentPassword: current, newPassword: next });
      await refresh();
      router.replace('/tong-quan');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lg lg-single">
      <section className="lg-left">
        <header className="lg-head">
          <span className="lg-brand"><Logo size={28} /><span>Hệ thống quản lý dự án</span></span>
          <button type="button" className="lg-link" onClick={async () => { await logout(); router.replace('/dang-nhap'); }}>Đăng xuất</button>
        </header>
        <div className="lg-form-wrap">
          <h1 className="lg-h1">Đặt mật khẩu mới để tiếp tục</h1>
          <p className="lg-sub">
            Tài khoản {user?.email ? <b>{user.email}</b> : null} đang dùng mật khẩu tạm do quản trị viên cấp.
            Hãy đặt mật khẩu của riêng bạn; các thiết bị khác sẽ được đăng xuất.
          </p>
          {error ? <div className="lg-alert" role="alert"><Icon name="warn" size="sm" /> <span>{error}</span></div> : null}
          <form className="lg-form" onSubmit={submit} noValidate>
            <input type="email" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
            <div className="lg-field">
              <label htmlFor="cp-cur">Mật khẩu tạm</label>
              <input id="cp-cur" className="lg-input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </div>
            <div className="lg-field">
              <label htmlFor="cp-new">Mật khẩu mới</label>
              <input id="cp-new" className="lg-input" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} aria-describedby="cp-hint" />
              <span className="lg-hint" id="cp-hint">Ít nhất 8 ký tự, khác mật khẩu tạm.</span>
            </div>
            <div className="lg-field">
              <label htmlFor="cp-again">Nhập lại mật khẩu mới</label>
              <input id="cp-again" className="lg-input" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
            </div>
            <button className="lg-submit" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu mật khẩu và tiếp tục'}</button>
          </form>
        </div>
        <footer className="lg-foot"><span>© 2026 Nhóm 8 · Đồ án Công nghệ phần mềm</span></footer>
      </section>
    </div>
  );
}
