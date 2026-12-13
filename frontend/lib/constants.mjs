// Hằng số dùng chung
export const TASK_STATUSES = [
  { value: 'todo', label: 'Chưa làm', icon: 'list', badge: 'b-neu' },
  { value: 'doing', label: 'Đang làm', icon: 'activity', badge: 'b-info' },
  { value: 'review', label: 'Chờ duyệt', icon: 'eye', badge: 'b-warn' },
  { value: 'done', label: 'Hoàn thành', icon: 'check-c', badge: 'b-ok' },
];

export const TASK_PRIORITIES = [
  { value: 'high', label: 'Cao', cls: 'pri-urgent' },
  { value: 'medium', label: 'Trung bình', cls: 'pri-med' },
  { value: 'low', label: 'Thấp', cls: 'pri-low' },
];

export const PROJECT_ROLES = [
  { value: 'manager', label: 'Trưởng dự án' },
  { value: 'member', label: 'Thành viên' },
];

export const WORKSPACE_ROLES = [
  { value: 'owner', label: 'Chủ không gian' },
  { value: 'member', label: 'Thành viên' },
];

export function statusMeta(value) {
  return TASK_STATUSES.find((s) => s.value === value) ?? TASK_STATUSES[0];
}

// Các bước chuyển trạng thái hợp lệ
export const TASK_TRANSITIONS = {
  todo: ['doing'],
  doing: ['review', 'todo'],
  review: ['done', 'doing'],
  done: [],
};

// Bước chỉ trưởng dự án làm được
const MANAGER_ONLY_TRANSITIONS = new Set(['review>done', 'review>doing']);

/* Trạng thái có thể chuyển */
export function allowedTransitions(status, isManager) {
  return (TASK_TRANSITIONS[status] ?? []).filter(
    (next) => isManager || !MANAGER_ONLY_TRANSITIONS.has(`${status}>${next}`),
  );
}

export function priorityMeta(value) {
  return TASK_PRIORITIES.find((p) => p.value === value) ?? TASK_PRIORITIES[1];
}

const AVATAR_COLORS = ['av-c0', 'av-c1', 'av-c2', 'av-c3', 'av-c4', 'av-c5', 'av-c6', 'av-c7'];

export function avatarClass(seed) {
  let hash = 0;
  const text = String(seed || '');
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  // Ghép tay dạng dd/MM/yyyy HH:mm cho mọi trình duyệt
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

export function formatDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function dueMeta(value, status) {
  // Việc đã xong không tính trễ hạn
  if (status === 'done') return { cls: 'due neu', text: value ? formatDate(value) : 'Chưa có hạn', icon: 'calendar' };
  if (!value) return { cls: 'due neu', text: 'Chưa có hạn', icon: 'clock' };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { cls: 'due neu', text: 'Chưa có hạn', icon: 'clock' };
  const now = new Date();
  // Quá hạn khi đã qua thời điểm hạn chót
  if (date.getTime() < now.getTime()) return { cls: 'due bad', text: 'Trễ hạn', icon: 'warn' };
  // Số ngày lịch theo giờ Việt Nam
  const days = Math.round((vnDayStart(date) - vnDayStart(now)) / 86400000);
  if (days === 0) return { cls: 'due warn', text: `Hôm nay ${formatTime(date)}`, icon: 'clock' };
  if (days === 1) return { cls: 'due warn', text: `Ngày mai ${formatTime(date)}`, icon: 'clock' };
  if (days <= 3) return { cls: 'due warn', text: `${days} ngày nữa`, icon: 'clock' };
  return { cls: 'due ok', text: formatDate(value), icon: 'calendar' };
}

// Mốc 00:00 giờ Việt Nam của một thời điểm
function vnDayStart(date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(date).map((x) => [x.type, x.value]));
  return Date.parse(`${p.year}-${p.month}-${p.day}T00:00:00+07:00`);
}

// Giờ:phút theo giờ Việt Nam
function formatTime(date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.hour}:${p.minute}`;
}

// Nhãn hành động khi chuyển trạng thái
export function moveLabel(from, to) {
  if (from === 'todo' && to === 'doing') return 'Bắt đầu';
  if (to === 'review') return 'Gửi duyệt';
  if (to === 'done') return 'Duyệt xong';
  if (from === 'review' && to === 'doing') return 'Trả lại';
  if (to === 'todo') return 'Về chưa làm';
  return `Chuyển sang ${statusMeta(to).label}`;
}
