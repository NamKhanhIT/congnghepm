'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';
import Logo from './Logo.jsx';
import { useSession } from './SessionProvider.jsx';
import NotificationBell from './NotificationBell.jsx';
import CommandPalette from './CommandPalette.jsx';
import AnnouncementBar from './AnnouncementBar.jsx';
import { MotionLayer } from './Motion.jsx';
import { api } from '../lib/api.mjs';
import { avatarClass, initials } from '../lib/constants.mjs';
import { WORKSPACES_CHANGED } from '../lib/events.mjs';
import { readPref, readStars, sprintRemaining, writePref } from '../lib/ui.mjs';

export const NAV_CHANGED = 'qlda:nav-changed';
export function notifyNavChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(NAV_CHANGED));
}

const ROLE_LABEL = { owner: 'Chủ không gian', member: 'Thành viên' };

function Count({ value, hot }) {
  if (!value) return null;
  return <span className={`sb-cnt${hot ? ' hot' : ''}`}>{value > 99 ? '99+' : value}</span>;
}

/**
 * Khung ứng dụng: sidebar theo ngữ cảnh + thanh trên cùng.
 * Mọi người dùng thấy cùng một khung; vài mục chỉ hiện khi có vai trò phù hợp
 * (Chờ tôi duyệt — trưởng dự án; Cài đặt không gian — chủ không gian; Quản trị hệ thống — admin).
 */
// createVariant: 'primary' (nút cam) | 'secondary' — trang đã có nút cam riêng (Tổng quan) truyền 'secondary'.
// crumbs rỗng: thông báo hệ thống loại info/bảo trì hiện thành một dòng chữ trong topbar thay cho banner.
export default function Shell({ children, crumbs = [], wide = true, createVariant = 'primary' }) {
  const { user, logout } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [nav, setNav] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [wsOpen, setWsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [palette, setPalette] = useState(null); // null | 'all' | 'create'
  const [stars, setStars] = useState([]);
  const [currentWs, setCurrentWs] = useState(null);
  const gPressed = useRef(0);

  // Bắt buộc đổi mật khẩu (tài khoản được cấp mật khẩu tạm).
  useEffect(() => {
    if (user?.mustChangePassword) router.replace('/doi-mat-khau');
  }, [user, router]);

  const loadNav = useCallback(async () => {
    try { setNav(await api.get('/me/nav')); } catch { /* giữ dữ liệu cũ */ }
  }, []);

  useEffect(() => { if (user) loadNav(); }, [user, pathname, loadNav]);

  useEffect(() => {
    const reload = () => loadNav();
    const onStars = () => setStars(readStars());
    window.addEventListener(WORKSPACES_CHANGED, reload);
    window.addEventListener(NAV_CHANGED, reload);
    window.addEventListener('qlda:stars', onStars);
    setStars(readStars());
    setCollapsed(readPref('sb-collapsed', false));
    return () => {
      window.removeEventListener(WORKSPACES_CHANGED, reload);
      window.removeEventListener(NAV_CHANGED, reload);
      window.removeEventListener('qlda:stars', onStars);
    };
  }, [loadNav]);

  // Không gian hiện tại: theo URL, rồi theo lựa chọn đã lưu, rồi không gian đầu tiên.
  useEffect(() => {
    if (!nav) return;
    const wsMatch = pathname.match(/^\/khong-gian\/([0-9a-f-]{36})/i);
    const prMatch = pathname.match(/^\/du-an\/([0-9a-f-]{36})/i);
    let id = wsMatch?.[1] ?? null;
    if (!id && prMatch) id = nav.projects.find((p) => p.id === prMatch[1])?.workspaceId ?? null;
    if (!id) id = readPref('ws', null);
    if (!nav.workspaces.some((w) => w.id === id)) id = nav.workspaces[0]?.id ?? null;
    setCurrentWs(id);
    if (id) writePref('ws', id);
  }, [nav, pathname]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((value) => { writePref('sb-collapsed', !value); return !value; });
  }, []);

  // Phím tắt: Ctrl/⌘+K mở bảng lệnh, Ctrl+[ thu gọn sidebar, "g" rồi t/m/d/n để chuyển trang.
  useEffect(() => {
    const onKey = (event) => {
      const tag = event.target?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPalette('all');
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key === '[') {
        event.preventDefault();
        toggleCollapsed();
        return;
      }
      if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'g') { gPressed.current = Date.now(); return; }
      if (Date.now() - gPressed.current < 900) {
        const go = { t: '/tong-quan', m: '/viec-cua-toi', d: '/du-an', n: '/thong-bao' }[event.key];
        if (go) { event.preventDefault(); router.push(go); }
        gPressed.current = 0;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router, toggleCollapsed]);

  useEffect(() => { setMobileOpen(false); setMenuOpen(false); setWsOpen(false); }, [pathname]);

  const doLogout = async () => {
    setMenuOpen(false);
    await logout();
    router.push('/dang-nhap');
  };

  const isActive = (href) => pathname === href || pathname.startsWith(href + '/');
  const ws = nav?.workspaces.find((w) => w.id === currentWs) ?? null;
  const counts = nav?.counts ?? {};
  const wsProjects = useMemo(() => (nav?.projects ?? []).filter((p) => p.workspaceId === currentWs), [nav, currentWs]);
  const starred = useMemo(() => (nav?.projects ?? []).filter((p) => stars.includes(p.id)), [nav, stars]);
  const currentProjectId = pathname.match(/^\/du-an\/([0-9a-f-]{36})/i)?.[1] ?? null;

  const createTask = () => {
    if (currentProjectId) router.push(`/du-an/${currentProjectId}?tab=board&new=1`);
    else setPalette('create');
  };

  const personal = [
    { key: 'overview', label: 'Tổng quan', icon: 'squares', href: '/tong-quan' },
    { key: 'inbox', label: 'Thông báo', icon: 'tray', href: '/thong-bao', count: counts.unreadNotifications },
    { key: 'mine', label: 'Việc của tôi', icon: 'list-checks', href: '/viec-cua-toi', count: (counts.myOverdue ?? 0) + (counts.myDueToday ?? 0), hot: (counts.myOverdue ?? 0) > 0 },
    nav?.isManagerAnywhere ? { key: 'review', label: 'Chờ tôi duyệt', icon: 'seal-warn', href: '/viec-cua-toi?view=review', count: counts.awaitingReview } : null,
    counts.pendingInvitations ? { key: 'invites', label: 'Lời mời', icon: 'mail', href: '/tai-khoan?tab=loi-moi', count: counts.pendingInvitations } : null,
  ].filter(Boolean);

  const navLink = (item) => {
    const href = item.href.split('?')[0];
    const active = item.key === 'review'
      ? pathname === '/viec-cua-toi' && typeof window !== 'undefined' && window.location.search.includes('view=review')
      : isActive(href) && !(item.key === 'mine' && typeof window !== 'undefined' && window.location.search.includes('view=review'));
    return (
      <Link key={item.key} href={item.href} className={`sb-item${active ? ' on' : ''}`} aria-current={active ? 'page' : undefined} title={collapsed ? item.label : undefined}>
        <Icon name={item.icon === 'tray' ? 'inbox' : item.icon} />
        <span className="sb-l">{item.label}</span>
        <Count value={item.count} hot={item.hot} />
      </Link>
    );
  };

  const projectLink = (p) => {
    const active = isActive(`/du-an/${p.id}`);
    return (
      <Link key={p.id} href={`/du-an/${p.id}`} className={`sb-item sb-proj${active ? ' on' : ''}`} title={collapsed ? `${p.code} · ${p.name}` : p.name}>
        <span className="sb-code">{p.code.slice(0, 4)}</span>
        <span className="sb-l">{p.name}</span>
        {p.activeSprint ? <span className="sb-live" title={`${p.activeSprint.name} · ${sprintRemaining(p.activeSprint.endDate)}`} /> : null}
      </Link>
    );
  };

  const sidebar = (
    <aside className={`sb${collapsed ? ' mini' : ''}`} aria-label="Điều hướng chính">
      <div className="sb-top">
        <button type="button" className="ws-btn" onClick={() => setWsOpen((v) => !v)} aria-haspopup="menu" aria-expanded={wsOpen}>
          {ws ? <span className="ws-mark">{initials(ws.name)}</span> : <Logo size={30} />}
          <span className="ws-t">
            <span className="ws-n">{ws?.name ?? 'Hệ thống quản lý dự án'}</span>
            <span className="ws-r">{ws ? `${ROLE_LABEL[ws.role] ?? ws.role} · ${ws.projectCount} dự án` : 'Chưa có không gian'}</span>
          </span>
          <Icon name="caret-up-down" size="sm" className="ws-c" />
        </button>
        {wsOpen ? (
          <>
            <div className="scrim" onClick={() => setWsOpen(false)} />
            <div className="ws-menu" role="menu">
              <div className="eyebrow ws-mh">Không gian làm việc</div>
              {(nav?.workspaces ?? []).map((w) => (
                <button key={w.id} type="button" role="menuitemradio" aria-checked={w.id === currentWs} className={`ws-opt${w.id === currentWs ? ' on' : ''}`}
                  onClick={() => { setCurrentWs(w.id); writePref('ws', w.id); setWsOpen(false); router.push(`/khong-gian/${w.id}`); }}>
                  <span className="ws-mark sm">{initials(w.name)}</span>
                  <span className="grow ell">{w.name}</span>
                  <span className="small muted">{ROLE_LABEL[w.role] ?? w.role}</span>
                </button>
              ))}
              <div className="ws-sep" />
              <Link href="/du-an?new=workspace" className="ws-opt" role="menuitem"><Icon name="plus" size="sm" /> Tạo không gian mới</Link>
            </div>
          </>
        ) : null}
      </div>

      <nav className="sb-nav">
        <div className="sb-grp">{personal.map(navLink)}</div>

        {starred.length > 0 ? (
          <div className="sb-grp">
            <div className="sb-h"><span>Đã gắn sao</span></div>
            {starred.map(projectLink)}
          </div>
        ) : null}

        <div className="sb-grp">
          <div className="sb-h">
            <span>Dự án</span>
            {ws?.role === 'owner' ? (
              <Link href={`/khong-gian/${ws.id}?new=project`} className="sb-add" aria-label="Tạo dự án trong không gian này" title="Tạo dự án"><Icon name="plus" size="sm" /></Link>
            ) : null}
          </div>
          {wsProjects.slice(0, 8).map(projectLink)}
          {nav && wsProjects.length === 0 ? <p className="sb-empty">Bạn chưa tham gia dự án nào ở đây.</p> : null}
          <Link href="/du-an" className={`sb-item sb-more${pathname === '/du-an' ? ' on' : ''}`} title={collapsed ? 'Tất cả dự án' : undefined}>
            <Icon name="folder" />
            <span className="sb-l">Tất cả dự án</span>
            <span className="sb-cnt plain">{nav?.projects.length ?? ''}</span>
          </Link>
        </div>

        {ws ? (
          <div className="sb-grp">
            <div className="sb-h"><span>Không gian</span></div>
            <Link href={`/khong-gian/${ws.id}?tab=members`} className="sb-item" title={collapsed ? 'Thành viên' : undefined}>
              <Icon name="users" /><span className="sb-l">Thành viên</span><span className="sb-cnt plain">{ws.memberCount}</span>
            </Link>
            {ws.role === 'owner' ? (
              <Link href={`/khong-gian/${ws.id}?tab=settings`} className="sb-item" title={collapsed ? 'Cài đặt không gian' : undefined}>
                <Icon name="settings" /><span className="sb-l">Cài đặt không gian</span>
              </Link>
            ) : null}
          </div>
        ) : null}
      </nav>

      <div className="sb-foot">
        {user?.systemRole === 'admin' ? (
          <Link href="/quan-tri" className="sb-item sb-admin" title={collapsed ? 'Quản trị hệ thống' : undefined}>
            <Icon name="shield" /><span className="sb-l">Quản trị hệ thống</span>
          </Link>
        ) : null}
        <div className="sb-tools">
          <button type="button" className="sb-tool" onClick={toggleCollapsed} title={collapsed ? 'Mở rộng (Ctrl+[)' : 'Thu gọn (Ctrl+[)'} aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}>
            <Icon name={collapsed ? 'chevs-r' : 'chevs-l'} size="sm" />
            <span className="sb-l">Thu gọn</span>
          </button>
          <button type="button" className="sb-tool sb-tool-k" onClick={() => setPalette('all')} title="Bảng lệnh và phím tắt (Ctrl+K)" aria-label="Mở bảng lệnh">
            <Icon name="command" size="sm" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <div className={`app shell${collapsed ? ' sb-collapsed' : ''}${mobileOpen ? ' sb-mobile' : ''}`}>
      <div className="appbody">
        {sidebar}
        {mobileOpen ? <div className="sb-scrim" onClick={() => setMobileOpen(false)} /> : null}

        <div className="main">
          <AnnouncementBar mode={crumbs.length ? 'all' : 'severe'} />
          <header className="topbar">
            <button type="button" className="tbtn only-m" onClick={() => setMobileOpen(true)} aria-label="Mở menu"><Icon name="menu" /></button>
            {crumbs.length === 0 ? <AnnouncementBar mode="inline" /> : null}
            <nav className={`crumbs${crumbs.length ? '' : ' crumbs-empty'}`} aria-label="Đường dẫn">
              {crumbs.map((crumb, index) => {
                const last = index === crumbs.length - 1;
                return (
                  <span key={`${crumb.label}-${index}`} className="crumb">
                    {last ? <b aria-current="page">{crumb.label}</b>
                      : crumb.href ? <Link href={crumb.href}>{crumb.label}</Link> : <span>{crumb.label}</span>}
                    {last ? null : <Icon name="chev-r" size="sm" />}
                  </span>
                );
              })}
            </nav>

            <button type="button" className="tsearch-btn" onClick={() => setPalette('all')}>
              <Icon name="search" size="sm" />
              <span className="hide-m">Tìm dự án, trang, lệnh…</span>
              <kbd className="hide-m">Ctrl K</kbd>
            </button>

            {nav?.projects?.length ? (
              <button type="button" className={`btn ${createVariant === 'secondary' ? '' : 'btn-p '}btn-sm tb-create`} onClick={createTask}>
                <Icon name="plus" size="sm" /> <span className="hide-m">Tạo công việc</span>
              </button>
            ) : null}

            <NotificationBell />

            <div className="acctwrap">
              <button type="button" className="acct" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
                <span className={`av av-sm ${avatarClass(user?.id)}`}>
                  {user?.avatarUrl ? <img src={user.avatarUrl} alt="" className="av-img" /> : initials(user?.fullName)}
                </span>
                <span className="acct-n hide-m">{user?.fullName ?? 'Đang tải…'}</span>
                <Icon name="chev-d" size="sm" className="hide-m" />
              </button>
              {menuOpen ? (
                <>
                  <div className="scrim" onClick={() => setMenuOpen(false)} />
                  <div className="menu" role="menu">
                    <div className="menu-h">
                      <div className="strong">{user?.fullName}</div>
                      <div className="small muted">{user?.email}</div>
                    </div>
                    <Link href="/tai-khoan" role="menuitem"><Icon name="user" size="sm" /><span>Hồ sơ cá nhân</span></Link>
                    <Link href="/tai-khoan?tab=bao-mat" role="menuitem"><Icon name="lock-key" size="sm" /><span>Bảo mật & phiên đăng nhập</span></Link>
                    <Link href="/tai-khoan?tab=thong-bao" role="menuitem"><Icon name="sliders" size="sm" /><span>Cấu hình thông báo</span></Link>
                    {user?.systemRole === 'admin' ? (
                      <Link href="/quan-tri" role="menuitem" className="menu-admin"><Icon name="shield" size="sm" /><span>Quản trị hệ thống</span></Link>
                    ) : null}
                    <button type="button" role="menuitem" onClick={doLogout}><Icon name="logout" size="sm" /><span>Đăng xuất</span></button>
                  </div>
                </>
              ) : null}
            </div>
          </header>

          <main className={`page${wide ? '' : ' page-narrow'}`}>{children}</main>
        </div>
      </div>

      <nav className="bnav" aria-label="Điều hướng nhanh">
        {[
          { href: '/tong-quan', label: 'Tổng quan', icon: 'squares' },
          { href: '/viec-cua-toi', label: 'Việc của tôi', icon: 'list-checks', count: counts.myOverdue },
          { href: '/du-an', label: 'Dự án', icon: 'folder' },
          { href: '/thong-bao', label: 'Thông báo', icon: 'inbox', count: counts.unreadNotifications },
          { href: '/tai-khoan', label: 'Tài khoản', icon: 'user' },
        ].map((item) => (
          <Link key={item.href} href={item.href} className={`bnav-i${isActive(item.href) ? ' on' : ''}`}>
            <Icon name={item.icon} />
            <span>{item.label}</span>
            {item.count ? <i className="bnav-dot" aria-label={`${item.count} mục`} /> : null}
          </Link>
        ))}
      </nav>

      <MotionLayer />
      {palette ? (
        <CommandPalette mode={palette} nav={nav} isAdmin={user?.systemRole === 'admin'} onClose={() => setPalette(null)} />
      ) : null}
    </div>
  );
}
