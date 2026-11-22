'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import Logo from '../../components/Logo.jsx';
import { MotionLayer } from '../../components/Motion.jsx';
import { useSession } from '../../components/SessionProvider.jsx';

const LoginLottie = dynamic(() => import('../../components/LoginLottie.jsx'), {
  ssr: false,
  loading: () => <div className="lg-lottie" aria-hidden="true" />,
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function messageFor(err) {
  if (!(err instanceof ApiError)) return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
  if (err.status === 401) return 'Email hoặc mật khẩu không đúng.';
  if (err.status === 429) return 'Bạn đã thử quá nhiều lần. Vui lòng đợi vài phút rồi thử lại.';
  if (err.status === 503) return 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
  return err.message;
}

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, refresh } = useSession();

  const [mode, setMode] = useState('login');
  const [config, setConfig] = useState({ allowSelfSignup: true, minPasswordLength: 8, supportContact: 'Liên hệ trưởng nhóm hoặc quản trị viên' });
  const [wide, setWide] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef(null);

  // Đã đăng nhập thì vào thẳng ứng dụng.
  useEffect(() => {
    if (loading || !user) return;
    router.replace(user.mustChangePassword ? '/doi-mat-khau' : '/tong-quan');
  }, [user, loading, router]);

  useEffect(() => {
    api.get('/auth/config').then((data) => data && setConfig(data)).catch(() => {});
    const mq = window.matchMedia('(min-width: 960px)');
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener('change', update);
    const params = new URLSearchParams(window.location.search);
    if (params.get('het-phien')) setFormError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!config.allowSelfSignup && mode === 'register') setMode('login');
  }, [config.allowSelfSignup, mode]);

  const switchMode = (next) => {
    setMode(next);
    setErrors({});
    setFormError('');
    setPassword('');
  };

  const validate = () => {
    const next = {};
    if (!email.trim()) next.email = 'Nhập email của bạn.';
    else if (!EMAIL_RE.test(email.trim())) next.email = 'Email chưa đúng định dạng, ví dụ: ten@truong.edu.vn.';
    if (mode === 'register' && !fullName.trim()) next.fullName = 'Nhập họ và tên.';
    if (!password) next.password = 'Nhập mật khẩu.';
    else if (mode === 'register' && password.length < config.minPasswordLength) next.password = `Mật khẩu cần ít nhất ${config.minPasswordLength} ký tự.`;
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    if (!validate()) return;
    setBusy(true);
    try {
      if (mode === 'register') {
        await api.post('/auth/register', { email: email.trim(), fullName: fullName.trim(), password });
      }
      const session = await api.post('/auth/login', { email: email.trim(), password });
      await refresh();
      router.push(session?.user?.mustChangePassword ? '/doi-mat-khau' : '/tong-quan');
    } catch (err) {
      setFormError(messageFor(err));
      if (mode === 'login') {
        setPassword('');
        passwordRef.current?.focus();
      }
    } finally {
      setBusy(false);
    }
  };

  const isLogin = mode === 'login';

  return (
    <div className="lg">
      <MotionLayer />
      <section className="lg-left">
        <header className="lg-head">
          <Link href="/dang-nhap" className="lg-brand">
            <Logo size={28} />
            <span className="lg-brand-t">Hệ thống quản lý dự án</span>
          </Link>
          <div className="lg-help">
            <button type="button" className="lg-link" onClick={() => setHelpOpen((v) => !v)} aria-expanded={helpOpen}>Cần trợ giúp?</button>
            {helpOpen ? (
              <div className="lg-pop" role="dialog" aria-label="Trợ giúp đăng nhập">
                <p><b>Chưa có tài khoản?</b> {config.allowSelfSignup ? 'Chọn “Tạo tài khoản” để tự đăng ký, hoặc nhờ quản trị viên cấp tài khoản.' : 'Quản trị viên sẽ cấp tài khoản và mật khẩu tạm cho bạn.'}</p>
                <p><b>Quên mật khẩu?</b> {config.supportContact} để được đặt lại.</p>
                <button type="button" className="btn btn-sm" onClick={() => setHelpOpen(false)}>Đã hiểu</button>
              </div>
            ) : null}
          </div>
        </header>

        <div className="lg-form-wrap">
          {config.allowSelfSignup ? (
            <div className="lg-seg" role="tablist" aria-label="Chọn thao tác">
              <button type="button" role="tab" aria-selected={isLogin} className={isLogin ? 'on' : ''} onClick={() => switchMode('login')}>Đăng nhập</button>
              <button type="button" role="tab" aria-selected={!isLogin} className={!isLogin ? 'on' : ''} onClick={() => switchMode('register')}>Tạo tài khoản</button>
            </div>
          ) : null}

          <h1 className="lg-h1">{isLogin ? 'Chào mừng trở lại' : 'Tạo tài khoản'}</h1>

          {formError ? (
            <div className="lg-alert" role="alert"><Icon name="warn" size="sm" /> <span>{formError}</span></div>
          ) : null}

          <form key={mode} className="lg-form" onSubmit={submit} noValidate>
            {!isLogin ? (
              <div className="lg-field">
                <label htmlFor="lg-name">Họ và tên</label>
                <input id="lg-name" className={`lg-input${errors.fullName ? ' bad' : ''}`} autoComplete="name" value={fullName}
                  onChange={(e) => setFullName(e.target.value)} aria-invalid={Boolean(errors.fullName)} aria-describedby={errors.fullName ? 'lg-name-err' : undefined}
                  placeholder="Nguyễn Văn An" />
                {errors.fullName ? <span className="lg-err" id="lg-name-err">{errors.fullName}</span> : null}
              </div>
            ) : null}

            <div className="lg-field">
              <label htmlFor="lg-email">Email</label>
              <input id="lg-email" className={`lg-input${errors.email ? ' bad' : ''}`} type="email" inputMode="email" autoComplete="username"
                spellCheck={false} autoCapitalize="off" value={email} onChange={(e) => setEmail(e.target.value)}
                aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'lg-email-err' : undefined} placeholder="ten.ban@truong.edu.vn" />
              {errors.email ? <span className="lg-err" id="lg-email-err">{errors.email}</span> : null}
            </div>

            <div className="lg-field">
              <div className="lg-row">
                <label htmlFor="lg-pass">Mật khẩu</label>
                {isLogin ? (
                  <button type="button" className="lg-link small" onClick={() => setForgotOpen((v) => !v)} aria-expanded={forgotOpen}>Quên mật khẩu?</button>
                ) : null}
              </div>
              <div className="lg-pass">
                <input id="lg-pass" ref={passwordRef} className={`lg-input${errors.password ? ' bad' : ''}`} type={showPassword ? 'text' : 'password'}
                  autoComplete={isLogin ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(errors.password)} aria-describedby={[errors.password ? 'lg-pass-err' : null, !isLogin ? 'lg-pass-hint' : null].filter(Boolean).join(' ') || undefined}
                  placeholder={isLogin ? 'Mật khẩu của bạn' : `Ít nhất ${config.minPasswordLength} ký tự`} />
                <button type="button" className="lg-eye" onClick={() => setShowPassword((v) => !v)} aria-controls="lg-pass" aria-pressed={showPassword}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
                  <Icon name={showPassword ? 'eye-off' : 'eye'} size="sm" />
                </button>
              </div>
              {!isLogin && !errors.password ? <span className="lg-hint" id="lg-pass-hint">Ít nhất {config.minPasswordLength} ký tự. Một cụm từ dài dễ nhớ sẽ an toàn hơn.</span> : null}
              {errors.password ? <span className="lg-err" id="lg-pass-err">{errors.password}</span> : null}
              {forgotOpen && isLogin ? (
                <div className="lg-note" role="note">
                  Hệ thống chưa gửi email đặt lại mật khẩu. {config.supportContact} — quản trị viên sẽ cấp mật khẩu tạm,
                  bạn đặt mật khẩu mới ở lần đăng nhập tiếp theo.
                </div>
              ) : null}
            </div>

            <button className="lg-submit" type="submit" disabled={busy}>
              {busy ? (isLogin ? 'Đang đăng nhập…' : 'Đang tạo tài khoản…') : (isLogin ? 'Đăng nhập' : 'Tạo tài khoản')}
            </button>
          </form>

          {config.allowSelfSignup ? (
            <p className="lg-switch">
              {isLogin ? 'Chưa có tài khoản? ' : 'Đã có tài khoản? '}
              <button type="button" className="lg-link" onClick={() => switchMode(isLogin ? 'register' : 'login')}>{isLogin ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
            </p>
          ) : (
            <p className="lg-switch">Tài khoản do quản trị viên cấp. Lần đầu đăng nhập, bạn sẽ được yêu cầu đặt mật khẩu mới.</p>
          )}
        </div>

        <footer className="lg-foot">
          <span>© 2026 Nhóm 8 · Đồ án Công nghệ phần mềm</span>
        </footer>
      </section>

      <aside className="lg-right" aria-hidden={!wide}>
        <div className="lg-panel">
          <div className="lg-status"><i /> Sprint 7 đang chạy · còn 4 ngày · 18/26 việc xong</div>

          <div className="lg-window">
            <div className="lg-window-h">
              <span className="eyebrow">Bảng công việc · Sprint 7</span>
              <span className="lg-legend"><i className="c1" />Chưa làm <i className="c2" />Đang làm <i className="c3" />Hoàn thành</span>
            </div>
            {wide ? <LoginLottie /> : <div className="lg-lottie" />}
          </div>

          <div className="lg-tasks">
            <div className="lg-tasks-h"><b>DA-42 · API phiên đăng nhập</b><span className="lg-chip ok">Hoàn thành</span></div>
            <ol>
              <li><i className="d-doing" /><span className="mono">10:02</span><span>Mao chuyển sang <b>Đang làm</b></span></li>
              <li><i className="d-review" /><span className="mono">14:37</span><span>Commit <span className="mono">a3f9c1e</span> “DA-42 thêm CSRF”</span></li>
              <li><i className="d-review" /><span className="mono">15:10</span><span>Gửi <b>Chờ duyệt</b> kèm 2 minh chứng</span></li>
              <li><i className="d-done" /><span className="mono">16:05</span><span>Trưởng dự án nghiệm thu</span></li>
            </ol>
          </div>
{/* 
          <figure className="lg-quote">
            <span className="lg-qmark">“</span>
            <blockquote>Commit có mã công việc như <span className="mono">DA-42</span> sẽ tự gắn vào đúng thẻ — trưởng dự án duyệt việc kèm minh chứng ngay trên bảng.</blockquote>
            <figcaption>Cách nhóm làm việc với sprint · Scrum</figcaption>
          </figure> */}
        </div>
      </aside>
    </div>
  );
}
