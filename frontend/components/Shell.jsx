'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from './Icon.jsx';
import Logo from './Logo.jsx';
import { useSession } from './SessionProvider.jsx';
import { avatarClass, initials } from '../lib/constants.mjs';
import { WORKSPACES_CHANGED } from '../lib/events.mjs';
import NotificationBell from './NotificationBell.jsx';

export default function Shell({ children, crumbs = [] }) {
  const { user, logout } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetch('/api/workspaces', { credentials: 'same-origin', cache: 'no-store' })
        .then((reply) => (reply.ok ? reply.json() : []))
        .then((rows) => { if (active) setWorkspaces(Array.isArray(rows) ? rows : []); })
        .catch(() => {});
    };
    load();
    // Danh sách không gian đổi khi người dùng tạo mới, cần tải lại ngay.
    window.addEventListener(WORKSPACES_CHANGED, load);
    return () => { active = false; window.removeEventListener(WORKSPACES_CHANGED, load); };
  }, [pathname]);

  const doLogout = async () => {
    setMenuOpen(false);
    await logout();
    router.push('/dang-nhap');
  };

  // Điều hướng Sprint 1 + Sprint 2: Tổng quan, Việc của tôi, Dự án, Sprint đang chạy.
  const navGroups = [
    {
      cls: 'ng-home',
      label: '',
      items: [
        { key: 'overview', label: 'Tổng quan', icon: 'dashboard', href: '/tong-quan' },
        { key: 'my-tasks', label: 'Việc của tôi', icon: 'list-checks', href: '/viec-cua-toi' },
        { key: 'projects', label: 'Dự án', icon: 'building', href: '/du-an' },
      ],
    },
    {
      cls: 'ng-task',
      label: 'Không gian làm việc',
      items: workspaces.map((ws) => ({
        key: ws.id,
        label: ws.name,
        icon: 'folder',
        href: `/khong-gian/${ws.id}`,
      })),
    },
  ];

  const isActive = (href) => pathname === href || pathname.startsWith(href + '/');

  return (
    <div className="app">
      <div className="appbody">
        <aside className="sidebar" aria-label="Điều hướng chính">
          <div className="brand">
            <Logo size={42} />
            <div className="brand-t">
              <span className="brand-app">Phần mềm quản lý dự án</span>
            </div>
          </div>

          <nav className="navwrap">
            {navGroups.map((group) => (
              <div key={group.cls} className={`navgrp ${group.cls}`} role="group" aria-label={group.aria ?? group.label ?? 'Chung'}>
                {group.label ? (
                  <div className="navlabel">
                    <span className="gdot" aria-hidden="true" />
                    {group.label}
                  </div>
                ) : null}
                {group.items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <Link key={item.key} href={item.href} className={`navitem${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
                      <Icon name={item.icon} />
                      <span className="ell">{item.label}</span>
                    </Link>
                  );
                })}
                {group.cls === 'ng-task' && workspaces.length === 0 ? (
                  <p className="navempty">Chưa có không gian làm việc nào.</p>
                ) : null}
              </div>
            ))}
          </nav>

          <div className="sbfoot">
            <div className="strong" style={{ color: 'inherit' }}>Phạm vi của bạn</div>
            <div>Chỉ thấy dự án bạn là thành viên.</div>
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <div className="crumbs">
              {crumbs.map((crumb, index) => (
                <span key={crumb.label} style={{ display: 'contents' }}>
                  {index < crumbs.length - 1 ? (
                    <>
                      <span className="cr-x">{crumb.label}</span>
                      <Icon name="chev-r" size="sm" />
                    </>
                  ) : (
                    <b>{crumb.label}</b>
                  )}
                </span>
              ))}
            </div>

            <div className="acctwrap">
              <NotificationBell />
              <button className="acct" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>
                <span className={`av ${avatarClass(user?.id)}`}>
                  {user?.avatarUrl ? (
                    <img src={user.avatarUrl} alt="" className="av-img" />
                  ) : (
                    initials(user?.fullName)
                  )}
                </span>
                <span className="acct-t">
                  <span className="acct-n">{user?.fullName ?? 'Đang tải…'}</span>
                  <span className="acct-r">{user?.email ?? ''}</span>
                </span>
                <Icon name="chev-d" size="sm" className="hide-m" />
              </button>
              {menuOpen ? (
                <>
                  <div className="scrim" onClick={() => setMenuOpen(false)} />
                  <div className="menu">
                    <div className="menu-h">
                      <div className="strong">{user?.fullName}</div>
                      <div className="small muted">{user?.email}</div>
                    </div>
                    <Link href="/tai-khoan" onClick={() => setMenuOpen(false)}>
                      <Icon name="user" size="sm" />
                      <span>Cá nhân &amp; cấu hình</span>
                    </Link>
                    <button type="button" onClick={doLogout}>
                      <Icon name="logout" size="sm" />
                      <span>Đăng xuất</span>
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          </header>

          <main className="page">{children}</main>
        </div>
      </div>
    </div>
  );
}
