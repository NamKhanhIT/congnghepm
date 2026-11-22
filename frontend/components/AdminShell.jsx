'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '../lib/api.mjs';
import { Icon } from './Icon.jsx';
import Logo from './Logo.jsx';
import { MotionLayer } from './Motion.jsx';
import { useSession } from './SessionProvider.jsx';
import { avatarClass, initials } from '../lib/constants.mjs';

// Khu Quản trị hệ thống: ứng dụng riêng, tông navy để luôn biết đang ở chế độ nào.
// Chỉ admin hệ thống mới thấy; phải nhập lại mật khẩu (chế độ quản trị có thời hạn).
const NAV = [
  { group: null, items: [{ href: '/quan-tri', label: 'Tổng quan', icon: 'gauge', exact: true }] },
  { group: 'Người dùng', items: [{ href: '/quan-tri/tai-khoan', label: 'Tài khoản', icon: 'user-list' }] },
  { group: 'Dữ liệu', items: [{ href: '/quan-tri/khong-gian', label: 'Không gian & dự án', icon: 'building' }] },
  { group: 'Truyền thông', items: [{ href: '/quan-tri/thong-bao', label: 'Thông báo hệ thống', icon: 'megaphone' }] },
  { group: 'Giám sát', items: [
    { href: '/quan-tri/he-thong', label: 'Tình trạng hệ thống', icon: 'heartbeat' },
    { href: '/quan-tri/nhat-ky', label: 'Nhật ký kiểm toán', icon: 'scroll' },
  ] },
  { group: 'Cấu hình', items: [{ href: '/quan-tri/cau-hinh', label: 'Bảo mật & đăng nhập', icon: 'lock-key' }] },
];

function minutesLeft(until) {
  if (!until) return 0;
  return Math.max(0, Math.round((new Date(until).getTime() - Date.now()) / 60000));
}

export default function AdminShell({ title, subtitle, actions, children }) {
  const { user, loading, refresh, logout } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [left, setLeft] = useState(0);
  const [mobile, setMobile] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/dang-nhap');
    else if (user.mustChangePassword) router.replace('/doi-mat-khau');
  }, [user, loading, router]);

  useEffect(() => {
    document.title = `[Quản trị] ${title ?? 'Quản trị hệ thống'} · QLDA`;
  }, [title]);

  // Đếm ngược chế độ quản trị; hết hạn thì tải lại phiên để hiện cổng nhập mật khẩu.
  useEffect(() => {
    if (!user?.adminElevated) return undefined;
    const tick = () => {
      const m = minutesLeft(user.adminElevatedUntil);
      setLeft(m);
      if (m <= 0) refresh();
    };
    tick();
    const id = setInterval(tick, 30000);
    return () => clearInterval(id);
  }, [user, refresh]);

  useEffect(() => { setMobile(false); }, [pathname]);

  if (loading || !user) return <div className="startup" role="status">Đang kiểm tra quyền quản trị…</div>;

  if (user.systemRole !== 'admin') {
    return (
      <div className="app adm-deny">
        <div className="adm-deny-box">
          <Icon name="prohibit" size="xl" />
          <h1>Không tìm thấy trang</h1>
          <p>Trang bạn mở không tồn tại hoặc bạn không có quyền truy cập.</p>
          <Link className="btn" href="/tong-quan">Về trang tổng quan</Link>
        </div>
      </div>
    );
  }

  if (!user.adminElevated) return <ElevateGate user={user} onDone={refresh} />;

  const leave = async () => {
    try { await api.post('/auth/leave-admin'); } catch { /* bỏ qua */ }
    await refresh();
    router.push('/tong-quan');
  };

  const isActive = (item) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + '/'));

  return (
    <div className={`app adm${mobile ? ' adm-mobile' : ''}`}>
      <MotionLayer />
      <div className="adm-strip">
        <span className="adm-chip"><Icon name="shield" size="sm" /> Chế độ quản trị hệ thống</span>
        <span className="adm-left">Tự thoát sau {left} phút không gia hạn</span>
        <button type="button" className="adm-strip-btn" onClick={leave}><Icon name="arrow-l" size="sm" /> Về ứng dụng</button>
      </div>
      <div className="adm-body">
        <aside className="adm-sb" aria-label="Điều hướng quản trị">
          <div className="adm-brand">
            <Logo size={28} />
            <div><div className="adm-brand-t">Quản trị hệ thống</div><div className="adm-brand-s">Hệ thống quản lý dự án</div></div>
          </div>
          <nav className="adm-nav">
            {NAV.map((g, gi) => (
              <div key={gi} className="adm-grp">
                {g.group ? <div className="adm-h">{g.group}</div> : null}
                {g.items.map((item) => (
                  <Link key={item.href} href={item.href} className={`adm-item${isActive(item) ? ' on' : ''}`} aria-current={isActive(item) ? 'page' : undefined}>
                    <Icon name={item.icon} /> <span>{item.label}</span>
                  </Link>
                ))}
              </div>
            ))}
          </nav>
          <div className="adm-me">
            <span className={`av av-sm ${avatarClass(user.id)}`}>{initials(user.fullName)}</span>
            <span className="adm-me-t"><b>{user.fullName}</b><span>{user.email}</span></span>
            <button type="button" className="adm-ic" title="Đăng xuất" aria-label="Đăng xuất" onClick={async () => { await logout(); router.push('/dang-nhap'); }}><Icon name="logout" size="sm" /></button>
          </div>
        </aside>
        {mobile ? <div className="sb-scrim" onClick={() => setMobile(false)} /> : null}
        <main className="adm-main">
          <header className="adm-head">
            <button type="button" className="tbtn only-m" onClick={() => setMobile(true)} aria-label="Mở menu"><Icon name="menu" /></button>
            <div className="grow">
              <h1 className="ptitle">{title}</h1>
              {subtitle ? <p className="psub">{subtitle}</p> : null}
            </div>
            {actions ? <div className="pact">{actions}</div> : null}
          </header>
          <div className="adm-content">{children}</div>
        </main>
      </div>
    </div>
  );
}

function ElevateGate({ user, onDone }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post('/auth/elevate', { password });
      await onDone();
    } catch (err) {
      setError(err.message);
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app adm-gate">
      <form className="adm-gate-box" onSubmit={submit}>
        <div className="adm-gate-ic"><Icon name="shield" size="lg" /></div>
        <h1>Vào chế độ quản trị</h1>
        <p>Nhập lại mật khẩu của <b>{user.email}</b> để quản lý tài khoản, dữ liệu và cấu hình hệ thống. Chế độ này tự tắt sau một khoảng thời gian và mọi thao tác đều được ghi nhật ký.</p>
        <input type="email" autoComplete="username" value={user.email} readOnly hidden />
        <label className="lbl" htmlFor="elev-pass">Mật khẩu</label>
        <input id="elev-pass" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
        {error ? <div className="err" role="alert"><Icon name="alert" /> {error}</div> : null}
        <div className="row g8">
          <button className="btn btn-p" disabled={busy || !password}>{busy ? 'Đang xác minh…' : 'Xác minh và tiếp tục'}</button>
          <button type="button" className="btn" onClick={() => router.push('/tong-quan')}>Về ứng dụng</button>
        </div>
      </form>
    </div>
  );
}
