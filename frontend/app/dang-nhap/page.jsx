'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, ApiError } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import { useSession } from '../../components/SessionProvider.jsx';
import { useToast } from '../../components/ToastProvider.jsx';

export default function LoginPage() {
  const router = useRouter();
  const { refresh } = useSession();
  const { push } = useToast();

  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');

    if (!email.trim()) return setError('Hãy nhập email.');
    if (!password) return setError('Hãy nhập mật khẩu.');
    if (mode === 'register' && fullName.trim().length === 0) return setError('Hãy nhập họ và tên.');

    setBusy(true);
    try {
      if (mode === 'login') {
        await api.post('/auth/login', { email: email.trim(), password });
      } else {
        await api.post('/auth/register', { email: email.trim(), fullName: fullName.trim(), password });
        await api.post('/auth/login', { email: email.trim(), password });
      }
      await refresh();
      push(mode === 'login' ? 'Đăng nhập thành công' : 'Đã tạo tài khoản và đăng nhập', 'ok');
      router.push('/du-an');
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Không kết nối được máy chủ. Thử lại sau.';
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <div className="auth">
        <section className="auth-l" aria-label="Giới thiệu hệ thống">
          <div className="col g20">
            <div className="row g12">
              <div className="emblem" title="Vị trí dành cho logo chính thức">Logo<br />chuẩn</div>
              <div style={{ fontSize: 13, letterSpacing: '.06em', textTransform: 'uppercase', color: '#9DB3D2', fontWeight: 700 }}>
                Hệ thống quản lý dự án
              </div>
            </div>
            <h1>Quản lý dự án, sprint và công việc trong một nơi</h1>
            <p>Dự án cho nhóm học tập — kế thừa bộ thiết kế Văn phòng thông minh cấp xã.</p>
          </div>
          <div className="col g12 hide-m">
            <div className="row g8">
              <Icon name="shield" />
              <span style={{ fontSize: '14.5px', color: '#DCE6F4' }}>Phiên đăng nhập dùng cookie HttpOnly kèm CSRF token.</span>
            </div>
            <div className="row g8">
              <Icon name="lock" />
              <span style={{ fontSize: '14.5px', color: '#DCE6F4' }}>Chỉ thấy dự án bạn là thành viên hoặc trưởng dự án.</span>
            </div>
            <div className="row g8">
              <Icon name="link" />
              <span style={{ fontSize: '14.5px', color: '#DCE6F4' }}>Tự động liên kết commit GitHub theo mã task.</span>
            </div>
          </div>
        </section>

        <section className="auth-r" aria-label="Đăng nhập">
          <div className="col g16" style={{ width: 'min(440px,100%)' }}>
            <form className="auth-card" onSubmit={submit}>
              <div>
                <h2 style={{ fontSize: 22, fontWeight: 700 }}>{mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}</h2>
                <p className="small muted mt4">
                  {mode === 'login' ? 'Dùng email và mật khẩu đã được cấp.' : 'Tài khoản mới sẽ là chủ sở hữu không gian làm việc đầu tiên.'}
                </p>
              </div>

              {error ? (
                <div className="banner banner-e small" role="alert" style={{ padding: '10px 12px' }}>
                  <Icon name="alert" size="sm" />
                  <div>{error}</div>
                </div>
              ) : null}

              {mode === 'register' ? (
                <div className="field">
                  <label className="lbl" htmlFor="lg-name">Họ và tên<span className="req">*</span></label>
                  <input id="lg-name" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" />
                </div>
              ) : null}

              <div className="field">
                <label className="lbl" htmlFor="lg-email">Email<span className="req">*</span></label>
                <input id="lg-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" placeholder="ban@example.com" />
              </div>

              <div className="field">
                <label className="lbl" htmlFor="lg-pw">Mật khẩu<span className="req">*</span></label>
                <div className="icin" style={{ position: 'relative' }}>
                  <input
                    id="lg-pw"
                    className="input"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    style={{ paddingLeft: 12, paddingRight: 48 }}
                  />
                  <button
                    type="button"
                    className="btn btn-ic btn-g btn-sm"
                    style={{ position: 'absolute', right: 4, top: 4 }}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setShowPassword((value) => !value)}
                  >
                    <Icon name={showPassword ? 'eye-off' : 'eye'} size="sm" />
                  </button>
                </div>
                {mode === 'register' ? <div className="hint">Tối thiểu 8 ký tự.</div> : null}
              </div>

              <button className="btn btn-p btn-block" type="submit" disabled={busy}>
                {busy ? 'Đang xử lý…' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
              </button>

              <div className="row-b small">
                <button type="button" className="btn btn-sm btn-g" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
                  {mode === 'login' ? 'Chưa có tài khoản? Đăng ký' : 'Đã có tài khoản? Đăng nhập'}
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
