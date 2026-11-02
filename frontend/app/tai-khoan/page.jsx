'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../lib/api.mjs';
import { Icon } from '../../components/Icon.jsx';
import Shell from '../../components/Shell.jsx';
import { useSession } from '../../components/SessionProvider.jsx';
import { useToast } from '../../components/ToastProvider.jsx';
import { avatarClass, formatDateTime, initials } from '../../lib/constants.mjs';

const TABS = [
  { key: 'ho-so', label: 'Hồ sơ', icon: 'user' },
  { key: 'thong-bao', label: 'Thông báo & nhắc việc', icon: 'bell' },
  { key: 'loi-moi', label: 'Lời mời', icon: 'mail' },
];

const AVATAR_MAX = 2 * 1024 * 1024;

export default function ProfilePage() {
  const router = useRouter();
  const { user, loading: sessionLoading, refresh } = useSession();
  const { push } = useToast();

  const [tab, setTab] = useState('ho-so');
  const [profile, setProfile] = useState(null);
  const [settings, setSettings] = useState(null);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [savingSettings, setSavingSettings] = useState(false);
  const [verification, setVerification] = useState({ code: '', sent: false, message: '' });
  const fileRef = useRef(null);

  useEffect(() => {
    if (sessionLoading) return;
    if (!user) {
      router.replace('/dang-nhap');
      return;
    }

    let active = true;
    (async () => {
      try {
        const [profileDto, settingsDto] = await Promise.all([
          api.get('/profile'),
          api.get('/profile/settings'),
        ]);
        if (!active) return;
        setProfile(profileDto);
        setName(profileDto.fullName ?? '');
        setPhone(profileDto.phone ?? '');
        setAvatarUrl(profileDto.avatarUrl ?? '');
        setSettings(settingsDto);
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          router.replace('/dang-nhap');
          return;
        }
        push(error.message, 'err');
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => { active = false; };
  }, [user, sessionLoading, router, push]);

  // Đọc tab từ query string để thông báo lời mời có thể mở đúng tab.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get('tab');
    if (wanted && TABS.some((item) => item.key === wanted)) setTab(wanted);
  }, []);

  const loadInvitations = async () => {
    try {
      const rows = await api.get('/invitations');
      setInvitations(Array.isArray(rows) ? rows : []);
    } catch {
      setInvitations([]);
    }
  };

  useEffect(() => {
    if (tab !== 'loi-moi') return;
    loadInvitations();
  }, [tab]);

  const saveProfile = async (event) => {
    event.preventDefault();
    setSavingProfile(true);
    try {
      const updated = await api.patch('/profile', {
        fullName: name.trim(),
        phone: phone.trim(),
        avatarUrl: avatarUrl.trim(),
      });
      setProfile(updated);
      setAvatarUrl(updated.avatarUrl ?? '');
      await refresh();
      push('Đã lưu hồ sơ', 'ok');
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setSavingProfile(false);
    }
  };

  const uploadAvatar = async (file) => {
    if (!file) return;
    if (file.size > AVATAR_MAX) {
      push('Ảnh đại diện phải nhỏ hơn 2 MB.', 'warn');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      let binary = '';
      const bytes = new Uint8Array(buffer);
      const chunk = 0x8000;
      for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
      }
      const contentBase64 = btoa(binary);

      const attachment = await api.post('/profile/avatar', {
        fileName: file.name,
        contentType: file.type || 'image/png',
        contentBase64,
      });
      setAvatarUrl(attachment.url);
      push('Đã tải ảnh đại diện lên, nhớ bấm Lưu để áp dụng.', 'ok');
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const saveSettings = async (event) => {
    event.preventDefault();
    setSavingSettings(true);
    try {
      const updated = await api.put('/profile/settings', {
        notifyInApp: settings.notifyInApp,
        notifyEmail: settings.notifyEmail,
        notifyReminder: settings.notifyReminder,
        defaultReminderMinutes: Number(settings.defaultReminderMinutes),
        reminderStartBeforeMinutes: Number(settings.reminderStartBeforeMinutes),
        quietHoursStart: settings.quietHoursStart || null,
        quietHoursEnd: settings.quietHoursEnd || null,
      });
      setSettings(updated);
      push('Đã lưu cấu hình thông báo', 'ok');
    } catch (error) {
      push(error.message, 'err');
    } finally {
      setSavingSettings(false);
    }
  };

  const sendVerification = async () => {
    try {
      const result = await api.post('/profile/email-verification/send', {});
      setVerification((current) => ({
        ...current,
        sent: true,
        message: result.message ?? '',
      }));
      if (result.code) {
        setVerification((current) => ({ ...current, code: result.code }));
        push(`Mã xác thực: ${result.code}`, 'ok');
      } else {
        push(result.message ?? 'Đã tạo mã xác thực.', 'ok');
      }
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const confirmVerification = async (event) => {
    event.preventDefault();
    try {
      const updated = await api.post('/profile/email-verification/confirm', { code: verification.code.trim() });
      setProfile(updated);
      setVerification({ code: '', sent: false, message: '' });
      push('Đã xác thực email thành công', 'ok');
    } catch (error) {
      push(error.message, 'err');
    }
  };

  const respondInvitation = async (row, accept) => {
    try {
      const rows = await api.post(`/invitations/${row.id}/respond`, { accept });
      setInvitations(Array.isArray(rows) ? rows : []);
      push(accept ? 'Đã tham gia dự án' : 'Đã từ chối lời mời', 'ok');
    } catch (error) {
      push(error.message, 'err');
    }
  };

  if (sessionLoading || loading) {
    return (
      <Shell crumbs={[{ label: 'Tài khoản' }]}>
        <div className="col g16" aria-busy="true">
          <div className="skel" style={{ height: 30, width: 260 }} />
          <div className="card"><div className="card-b col g12"><div className="skel" /><div className="skel" style={{ width: '70%' }} /></div></div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell crumbs={[{ label: 'Tài khoản' }, { label: 'Cá nhân' }]}>
      <div className="phead">
        <div>
          <h1 className="ptitle">Cá nhân &amp; cấu hình tài khoản</h1>
          <p className="psub">Quản lý hồ sơ, xác thực email và cách bạn nhận thông báo nhắc việc.</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map((item) => (
          <button
            key={item.key}
            role="tab"
            aria-selected={tab === item.key}
            className={`tab${tab === item.key ? ' on' : ''}`}
            onClick={() => setTab(item.key)}
          >
            <Icon name={item.icon} size="sm" /> {item.label}
            {item.key === 'loi-moi' && invitations.length > 0 ? <span className="cnt">{invitations.length}</span> : null}
          </button>
        ))}
      </div>

      {tab === 'ho-so' ? (
        <div className="grid-side">
          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="user" /> Hồ sơ cá nhân</div></div>
            <form className="card-b col g16" onSubmit={saveProfile}>
              <div className="row g16">
                {avatarUrl ? (
                  <img className="av av-xl" src={avatarUrl} alt="Ảnh đại diện" />
                ) : (
                  <span className={`av av-xl ${avatarClass(profile?.id)}`}>{initials(profile?.fullName)}</span>
                )}
                <div className="col g8">
                  <div className="row g8">
                    <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}>
                      <Icon name="upload" size="sm" /> Chọn ảnh
                    </button>
                    {avatarUrl ? (
                      <button type="button" className="btn btn-sm btn-g" onClick={() => setAvatarUrl('')}>
                        <Icon name="trash" size="sm" /> Bỏ ảnh
                      </button>
                    ) : null}
                  </div>
                  <p className="hint">Ảnh PNG hoặc JPG, tối đa 2 MB.</p>
                  <input
                    ref={fileRef}
                    type="file"
                    className="sr"
                    accept="image/*"
                    onChange={(event) => uploadAvatar(event.target.files?.[0])}
                  />
                </div>
              </div>

              <div className="fgrid">
                <div className="field">
                  <label className="lbl" htmlFor="pf-name">Họ và tên<span className="req">*</span></label>
                  <input id="pf-name" className="input" value={name} onChange={(event) => setName(event.target.value)} />
                </div>
                <div className="field">
                  <label className="lbl" htmlFor="pf-phone">Số điện thoại</label>
                  <input id="pf-phone" className="input" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="09xx xxx xxx" />
                </div>
                <div className="field full">
                  <label className="lbl" htmlFor="pf-email">Email</label>
                  <input id="pf-email" className="input" value={profile?.email ?? ''} disabled />
                  <div className="hint">Email là định danh đăng nhập nên không thể đổi trực tiếp.</div>
                </div>
              </div>

              <div className="row g8">
                <button type="submit" className="btn btn-p" disabled={savingProfile}>
                  {savingProfile ? 'Đang lưu…' : 'Lưu hồ sơ'}
                </button>
              </div>
            </form>
          </section>

          <section className="card">
            <div className="card-h">
              <div className="card-t"><Icon name="badge-check" /> Xác thực email</div>
              {profile?.emailVerified ? <span className="badge b-ok">Đã xác thực</span> : <span className="badge b-warn">Chưa xác thực</span>}
            </div>
            <div className="card-b col g12">
              {profile?.emailVerified ? (
                <p className="hint">
                  Email đã được xác thực{profile.emailVerifiedAt ? ` lúc ${formatDateTime(profile.emailVerifiedAt)}` : ''}.
                </p>
              ) : (
                <>
                  <p className="hint">Xác thực email để nhận được thông báo và lời mời đầy đủ.</p>
                  {verification.sent ? (
                    <form className="col g8" onSubmit={confirmVerification}>
                      <div className="field">
                        <label className="lbl" htmlFor="vf-code">Mã xác thực (6 chữ số)</label>
                        <input
                          id="vf-code"
                          className="input"
                          inputMode="numeric"
                          maxLength={6}
                          value={verification.code}
                          onChange={(event) => setVerification({ ...verification, code: event.target.value.replace(/\D/g, '') })}
                        />
                      </div>
                      {verification.message ? <p className="hint">{verification.message}</p> : null}
                      <div className="row g8">
                        <button type="submit" className="btn btn-p btn-sm">Xác nhận</button>
                        <button type="button" className="btn btn-sm" onClick={sendVerification}>Gửi lại mã</button>
                      </div>
                    </form>
                  ) : (
                    <button type="button" className="btn btn-p btn-sm" onClick={sendVerification}>
                      <Icon name="mail" size="sm" /> Gửi mã xác thực
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        </div>
      ) : null}

      {tab === 'thong-bao' && settings ? (
        <form className="grid-side" onSubmit={saveSettings}>
          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="bell" /> Cấu hình thông báo</div></div>
            <div className="card-b col g16">
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={settings.notifyInApp}
                  onChange={(event) => setSettings({ ...settings, notifyInApp: event.target.checked })}
                />
                <span>
                  <span className="strong" style={{ display: 'block' }}>Thông báo trong ứng dụng</span>
                  <span className="small muted">Hiện chuông thông báo trên thanh trên cùng.</span>
                </span>
              </label>

              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={settings.notifyEmail}
                  onChange={(event) => setSettings({ ...settings, notifyEmail: event.target.checked })}
                />
                <span>
                  <span className="strong" style={{ display: 'block' }}>Thông báo qua email</span>
                  <span className="small muted">Gửi thêm bản sao thông báo tới hộp thư của bạn.</span>
                </span>
              </label>

              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={settings.notifyReminder}
                  onChange={(event) => setSettings({ ...settings, notifyReminder: event.target.checked })}
                />
                <span>
                  <span className="strong" style={{ display: 'block' }}>Nhắc việc liên tục</span>
                  <span className="small muted">Nhắc lại công việc đến hạn theo chu kỳ bạn chọn.</span>
                </span>
              </label>
            </div>
          </section>

          <section className="card">
            <div className="card-h"><div className="card-t"><Icon name="clock" /> Nhắc việc</div></div>
            <div className="card-b col g16">
              <div className="field">
                <label className="lbl" htmlFor="st-interval">Chu kỳ nhắc mặc định (phút)</label>
                <input
                  id="st-interval"
                  className="input"
                  type="number"
                  min={15}
                  max={10080}
                  step={15}
                  value={settings.defaultReminderMinutes}
                  onChange={(event) => setSettings({ ...settings, defaultReminderMinutes: event.target.value })}
                />
                <div className="hint">Áp dụng cho công việc mới khi bạn bật nhắc.</div>
              </div>

              <div className="field">
                <label className="lbl" htmlFor="st-before">Bắt đầu nhắc trước hạn (phút)</label>
                <input
                  id="st-before"
                  className="input"
                  type="number"
                  min={0}
                  max={20160}
                  step={30}
                  value={settings.reminderStartBeforeMinutes}
                  onChange={(event) => setSettings({ ...settings, reminderStartBeforeMinutes: event.target.value })}
                />
              </div>

              <div className="fgrid">
                <div className="field">
                  <label className="lbl" htmlFor="st-qs">Giờ im lặng bắt đầu</label>
                  <input
                    id="st-qs"
                    className="input"
                    type="time"
                    value={settings.quietHoursStart ?? ''}
                    onChange={(event) => setSettings({ ...settings, quietHoursStart: event.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="lbl" htmlFor="st-qe">Giờ im lặng kết thúc</label>
                  <input
                    id="st-qe"
                    className="input"
                    type="time"
                    value={settings.quietHoursEnd ?? ''}
                    onChange={(event) => setSettings({ ...settings, quietHoursEnd: event.target.value })}
                  />
                </div>
              </div>
              <p className="hint">Trong khung giờ im lặng sẽ không có thông báo nhắc việc. Để trống cả hai ô để tắt.</p>

              <div className="row g8">
                <button type="submit" className="btn btn-p" disabled={savingSettings}>
                  {savingSettings ? 'Đang lưu…' : 'Lưu cấu hình'}
                </button>
              </div>
            </div>
          </section>
        </form>
      ) : null}

      {tab === 'loi-moi' ? (
        <section className="card">
          <div className="card-h">
            <div className="card-t"><Icon name="mail" /> Lời mời tham gia dự án</div>
            {invitations.length > 0 ? <span className="badge b-warn">{invitations.length} đang chờ</span> : null}
          </div>
          <div className="card-b">
            {invitations.length === 0 ? (
              <div className="statebox">
                <div className="ei"><Icon name="inbox" size="lg" /></div>
                <h3>Không có lời mời nào</h3>
                <p>Khi ai đó mời bạn vào dự án, lời mời sẽ hiện ở đây.</p>
              </div>
            ) : (
              <ul className="lst">
                {invitations.map((row) => (
                  <li key={row.id} className="li" style={{ '--cols': 'minmax(0,1fr) auto' }}>
                    <div className="c">
                      <span className="ttl ell" style={{ display: 'block' }}>{row.projectName}</span>
                      <span className="sub">
                        Mã {row.projectCode} · {row.role === 'manager' ? 'Trưởng dự án' : 'Thành viên'}
                        {row.invitedByName ? ` · mời bởi ${row.invitedByName}` : ''}
                      </span>
                    </div>
                    <div className="c row g8">
                      <button type="button" className="btn btn-sm btn-p" onClick={() => respondInvitation(row, true)}>
                        <Icon name="check" size="sm" /> Đồng ý
                      </button>
                      <button type="button" className="btn btn-sm btn-do" onClick={() => respondInvitation(row, false)}>
                        Từ chối
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      ) : null}
    </Shell>
  );
}
