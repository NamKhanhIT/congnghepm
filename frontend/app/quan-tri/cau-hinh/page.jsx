'use client';

import { useEffect, useState } from 'react';
import { api } from '../../../lib/api.mjs';
import { Icon } from '../../../components/Icon.jsx';
import AdminShell from '../../../components/AdminShell.jsx';
import { useToast } from '../../../components/ToastProvider.jsx';

export default function AdminSettingsPage() {
  return (
    <AdminShell title="Bảo mật & đăng nhập" subtitle="Áp dụng ngay phía máy chủ cho mọi tài khoản. Mặc định theo khuyến nghị OWASP: không ép tổ hợp ký tự, khoá tạm theo tài khoản.">
      <Settings />
    </AdminShell>
  );
}

function NumberField({ id, label, hint, value, onChange, min, max, unit }) {
  return (
    <div className="field">
      <label className="lbl" htmlFor={id}>{label}</label>
      <div className="row g8"><input id={id} className="input num" type="number" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ width: 110 }} />{unit ? <span className="small muted">{unit}</span> : null}</div>
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

function Settings() {
  const { push } = useToast();
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { api.get('/admin/settings').then((d) => { setForm(d); setSaved(d); }).catch((err) => setError(err.message)); }, []);
  if (!form) return error ? <div className="banner banner-e"><Icon name="warn" /> {error}</div> : <div className="skel" style={{ height: 300 }} />;

  const set = (key) => (value) => setForm({ ...form, [key]: value });
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  const save = async () => {
    setBusy(true);
    setError('');
    try { const next = await api.put('/admin/settings', form); setForm(next); setSaved(next); push('Đã lưu cấu hình. Thay đổi được ghi vào nhật ký.', 'ok'); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="col g16 page-narrow">
      <section className="card">
        <div className="card-h"><div className="card-t"><Icon name="password" /> Mật khẩu</div></div>
        <div className="card-b fgrid">
          <NumberField id="s-min" label="Độ dài tối thiểu" value={form.minPasswordLength} onChange={set('minPasswordLength')} min={8} max={64} unit="ký tự" hint="Tối đa luôn là 128 ký tự để dùng được cụm mật khẩu dài." />
        </div>
      </section>
      <section className="card">
        <div className="card-h"><div className="card-t"><Icon name="lock-key" /> Đăng nhập & phiên</div></div>
        <div className="card-b fgrid">
          <NumberField id="s-fail" label="Số lần sai trước khi khoá tạm" value={form.maxFailedLogins} onChange={set('maxFailedLogins')} min={0} max={50} unit="lần" hint="0 = tắt khoá tạm. Đếm theo từng tài khoản, không theo IP." />
          <NumberField id="s-lock" label="Thời gian khoá tạm" value={form.lockoutMinutes} onChange={set('lockoutMinutes')} min={1} max={1440} unit="phút" />
          <NumberField id="s-sess" label="Thời hạn phiên đăng nhập" value={form.sessionHours} onChange={set('sessionHours')} min={1} max={720} unit="giờ" hint="Áp dụng cho các lần đăng nhập mới." />
          <NumberField id="s-elev" label="Thời hạn chế độ quản trị" value={form.adminElevationMinutes} onChange={set('adminElevationMinutes')} min={5} max={480} unit="phút" hint="Hết hạn phải nhập lại mật khẩu." />
        </div>
      </section>
      <section className="card">
        <div className="card-h"><div className="card-t"><Icon name="user-plus" /> Đăng ký tài khoản</div></div>
        <div className="card-b col g12">
          <label className="check"><input type="checkbox" checked={form.allowSelfSignup} onChange={(e) => set('allowSelfSignup')(e.target.checked)} /> <span>Cho phép người dùng tự tạo tài khoản ở trang đăng nhập<br /><span className="small muted">Tắt để chuyển sang mô hình quản trị viên cấp tài khoản — tab “Tạo tài khoản” sẽ ẩn đi.</span></span></label>
          <div className="field">
            <label className="lbl" htmlFor="s-dom">Tên miền email được phép tự đăng ký</label>
            <input id="s-dom" className="input" value={form.allowedEmailDomains} onChange={(e) => set('allowedEmailDomains')(e.target.value)} placeholder="Ví dụ: cnpm.vn, sv.truong.edu.vn" />
            <span className="hint">Để trống = mọi tên miền. Phân tách bằng dấu phẩy.</span>
          </div>
        </div>
      </section>
      <section className="card">
        <div className="card-h"><div className="card-t"><Icon name="info" /> Thông tin chung</div></div>
        <div className="card-b fgrid">
          <div className="field"><label className="lbl" htmlFor="s-name">Tên hệ thống</label><input id="s-name" className="input" value={form.systemName} onChange={(e) => set('systemName')(e.target.value)} /></div>
          <div className="field"><label className="lbl" htmlFor="s-sup">Hướng dẫn liên hệ hỗ trợ</label><input id="s-sup" className="input" value={form.supportContact} onChange={(e) => set('supportContact')(e.target.value)} /><span className="hint">Hiện trong “Cần trợ giúp?” và “Quên mật khẩu?” ở trang đăng nhập.</span></div>
        </div>
      </section>
      {error ? <div className="err" role="alert"><Icon name="alert" /> {error}</div> : null}
      <div className="adm-savebar">
        <span className="small muted">{dirty ? 'Có thay đổi chưa lưu.' : 'Đã lưu.'}</span>
        <button className="btn" disabled={!dirty || busy} onClick={() => setForm(saved)}>Hoàn tác</button>
        <button className="btn btn-p" disabled={!dirty || busy} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu cấu hình'}</button>
      </div>
    </div>
  );
}
