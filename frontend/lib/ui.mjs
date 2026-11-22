// Tiện ích hiển thị dùng chung cho giao diện mới (không chứa JSX).

const VN = 'Asia/Ho_Chi_Minh';

export function vnDate(value, withYear = true) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: VN, day: '2-digit', month: '2-digit', ...(withYear ? { year: 'numeric' } : {}),
  }).format(date);
}

export function vnTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: VN, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
}

// "vừa xong", "5 phút trước", "3 giờ trước", "hôm qua", "4 ngày trước", rồi ngày cụ thể.
export function relativeTime(value) {
  if (!value) return '';
  const date = new Date(value);
  const diff = Date.now() - date.getTime();
  if (Number.isNaN(diff)) return '';
  const min = Math.round(diff / 60000);
  if (min < 1) return 'vừa xong';
  if (min < 60) return `${min} phút trước`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'hôm qua';
  if (days < 7) return `${days} ngày trước`;
  return vnDate(value);
}

export function todayLine() {
  return new Intl.DateTimeFormat('vi-VN', { timeZone: VN, weekday: 'long', day: '2-digit', month: '2-digit' }).format(new Date());
}

function startOfVnDay(date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: VN, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
  return new Date(`${parts}T00:00:00+07:00`);
}

// Số ngày còn lại tính theo lịch Việt Nam (âm = đã qua).
export function daysUntil(value) {
  if (!value) return null;
  const target = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00+07:00`) : startOfVnDay(new Date(value));
  const today = startOfVnDay(new Date());
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function sprintRemaining(endDate) {
  const days = daysUntil(endDate);
  if (days === null) return '';
  if (days < 0) return `quá hạn ${-days} ngày`;
  if (days === 0) return 'kết thúc hôm nay';
  return `còn ${days} ngày`;
}

// Nhóm hạn chót cho "Việc của tôi".
export const DUE_BUCKETS = [
  { key: 'late', label: 'Trễ hạn' },
  { key: 'today', label: 'Hôm nay' },
  { key: 'week', label: '7 ngày tới' },
  { key: 'later', label: 'Sau đó' },
  { key: 'none', label: 'Chưa có hạn' },
];

export function dueBucket(task) {
  if (task.status === 'done') return 'done';
  if (!task.dueAt) return 'none';
  const due = new Date(task.dueAt);
  if (due.getTime() < Date.now()) return 'late';
  const days = daysUntil(task.dueAt);
  if (days <= 0) return 'today';
  if (days <= 7) return 'week';
  return 'later';
}

export function dueText(task) {
  if (!task.dueAt) return '—';
  if (task.status !== 'done' && new Date(task.dueAt).getTime() < Date.now()) {
    const days = -daysUntil(task.dueAt);
    return days <= 0 ? 'Trễ hôm nay' : `Trễ ${days} ngày`;
  }
  const days = daysUntil(task.dueAt);
  if (days === 0) return `Hôm nay ${vnTime(task.dueAt)}`;
  if (days === 1) return 'Ngày mai';
  if (days > 1 && days <= 7) return `${days} ngày nữa`;
  return vnDate(task.dueAt, false);
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = value / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} ${units[i]}`;
}

export function pct(part, total) {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

// Mô tả ngắn user-agent: "Chrome · Windows".
export function describeAgent(agent) {
  if (!agent) return 'Thiết bị không rõ';
  const browser = /Edg\//.test(agent) ? 'Edge' : /OPR\//.test(agent) ? 'Opera' : /Firefox\//.test(agent) ? 'Firefox'
    : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : /curl|PowerShell|HttpClient/i.test(agent) ? 'Công cụ dòng lệnh' : 'Trình duyệt';
  const os = /Windows/.test(agent) ? 'Windows' : /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS'
    : /Mac OS X/.test(agent) ? 'macOS' : /Linux/.test(agent) ? 'Linux' : '';
  return os ? `${browser} · ${os}` : browser;
}

// Nhãn tiếng Việt cho hành động trong nhật ký kiểm toán.
export const AUDIT_LABELS = {
  'auth.login': 'Đăng nhập',
  'auth.login.failed': 'Đăng nhập thất bại',
  'auth.login.locked': 'Khoá tạm do sai mật khẩu',
  'auth.login.blocked': 'Đăng nhập bị chặn (tài khoản khoá)',
  'auth.register': 'Tự đăng ký tài khoản',
  'auth.password.changed': 'Đổi mật khẩu',
  'admin.elevate': 'Vào chế độ quản trị',
  'admin.user.created': 'Cấp tài khoản',
  'admin.user.imported': 'Nhập tài khoản từ CSV',
  'admin.user.updated': 'Sửa thông tin tài khoản',
  'admin.user.role_changed': 'Đổi vai trò hệ thống',
  'admin.user.locked': 'Khoá tài khoản',
  'admin.user.unlocked': 'Mở khoá tài khoản',
  'admin.user.login_lock_cleared': 'Gỡ khoá tạm đăng nhập',
  'admin.user.password_reset': 'Đặt lại mật khẩu',
  'admin.user.sessions_revoked': 'Đăng xuất mọi thiết bị',
  'admin.user.session_revoked': 'Đăng xuất một thiết bị',
  'admin.user.email_verified': 'Xác thực email thủ công',
  'admin.user.deleted': 'Xoá tài khoản',
  'admin.user.exported': 'Xuất danh sách tài khoản',
  'admin.workspace.owner_transferred': 'Chuyển quyền chủ không gian',
  'admin.announcement.created': 'Tạo thông báo hệ thống',
  'admin.announcement.published': 'Đăng thông báo hệ thống',
  'admin.announcement.updated': 'Sửa thông báo hệ thống',
  'admin.announcement.deleted': 'Xoá thông báo hệ thống',
  'admin.settings.updated': 'Đổi cấu hình bảo mật',
  'admin.audit.exported': 'Xuất nhật ký kiểm toán',
  'system.migration.applied': 'Áp dụng migration',
};

export function auditLabel(action) {
  return AUDIT_LABELS[action] ?? action;
}

// Ngôi sao dự án lưu ở trình duyệt (giai đoạn đầu, theo báo cáo).
const STAR_KEY = 'qlda.stars';
export function readStars() {
  try { return JSON.parse(localStorage.getItem(STAR_KEY) || '[]'); } catch { return []; }
}
export function toggleStar(projectId) {
  const stars = readStars();
  const next = stars.includes(projectId) ? stars.filter((id) => id !== projectId) : [...stars, projectId];
  try { localStorage.setItem(STAR_KEY, JSON.stringify(next)); } catch { /* bỏ qua */ }
  try { window.dispatchEvent(new Event('qlda:stars')); } catch { /* bỏ qua */ }
  return next;
}

export function readPref(key, fallback) {
  try { const v = localStorage.getItem('qlda.' + key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
}
export function writePref(key, value) {
  try { localStorage.setItem('qlda.' + key, JSON.stringify(value)); } catch { /* bỏ qua */ }
}

// "Chủ nhật, 22 tháng 11" — thứ viết thường (chỉ hoa chữ đầu câu), tháng bằng chữ số.
export function vnDayLine(date = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('vi-VN', { timeZone: VN, weekday: 'long', day: 'numeric', month: 'numeric' })
    .formatToParts(date).map((p) => [p.type, p.value]));
  const weekday = String(parts.weekday || '').toLowerCase();
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)}, ${Number(parts.day)} tháng ${Number(parts.month)}`;
}

// Số đứng đầu câu viết bằng chữ cho dễ đọc ("Hai việc đã trễ hạn"); từ 11 trở lên giữ chữ số.
const WORDS = ['Không', 'Một', 'Hai', 'Ba', 'Bốn', 'Năm', 'Sáu', 'Bảy', 'Tám', 'Chín', 'Mười'];
export function leadNumber(n) {
  return n >= 0 && n <= 10 ? WORDS[n] : String(n);
}

// Ngày theo lịch Việt Nam dạng dd/MM (cho chuỗi DateOnly "YYYY-MM-DD" lẫn thời điểm).
// Ghép tay vì Intl vi-VN của một số trình duyệt dùng dấu "-" thay cho "/".
export function vnDayMonth(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value.slice(8, 10)}/${value.slice(5, 7)}`;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: VN, day: '2-digit', month: '2-digit' }).formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}`;
}

/**
 * Nhịp sprint so với kế hoạch tuyến tính (ngày tính theo giờ Việt Nam).
 * N = số ngày từ startDate tới endDate tính cả hai đầu; d = ngày thứ mấy hôm nay (0..N).
 */
export function sprintPace(sprint, done, total) {
  const N = Math.max(1, (daysUntil(sprint.endDate) ?? 0) - (daysUntil(sprint.startDate) ?? 0) + 1);
  const d = Math.min(N, Math.max(0, -(daysUntil(sprint.startDate) ?? 0) + 1));
  const elapsed = d / N;
  const donePct = total ? done / total : 0;
  const behind = Math.round(total * elapsed - done);
  const pace = d ? done / d : 0;
  const leftAtEnd = Math.max(0, Math.round(total - done - pace * (N - d)));
  // Sprint chưa có việc thì không có khái niệm chậm/nhanh.
  const slow = total > 0 && (behind >= 2 || elapsed - donePct >= 0.15);
  return { N, d, elapsed, donePct, behind, pace, leftAtEnd, slow };
}

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
export const priorityRank = (p) => PRIORITY_RANK[p] ?? 1;

/**
 * Việc "Nên làm trước": nhóm đầu tiên có phần tử theo thứ tự trễ hạn → hôm nay →
 * đang làm có hạn gần nhất → chưa làm có hạn gần nhất; trong nhóm sắp theo ưu tiên rồi hạn.
 * Bỏ qua việc đã xong và việc đang chờ duyệt (đang chờ người khác).
 */
export function pickNextTask(tasks) {
  const open = tasks.filter((t) => t.status === 'todo' || t.status === 'doing');
  const due = (t) => (t.dueAt ? new Date(t.dueAt).getTime() : Infinity);
  const byPriority = (a, b) => priorityRank(a.priority) - priorityRank(b.priority) || due(a) - due(b);
  const byDue = (a, b) => due(a) - due(b) || priorityRank(a.priority) - priorityRank(b.priority);
  const groups = [
    [open.filter((t) => dueBucket(t) === 'late'), byPriority],
    [open.filter((t) => dueBucket(t) === 'today'), byPriority],
    [open.filter((t) => t.status === 'doing'), byDue],
    [open.filter((t) => t.status === 'todo'), byDue],
  ];
  for (const [list, sort] of groups) if (list.length) return [...list].sort(sort)[0];
  return null;
}
