// Lớp gọi API cho backend ASP.NET Core.
// Phiên dùng cookie HttpOnly (qlda_session) nên mọi request đều gửi kèm cookie.
// Token CSRF lấy từ cookie qlda_csrf (đọc được bằng JavaScript) và gửi qua header X-CSRF-Token.

const CSRF_COOKIE = 'qlda_csrf';

export function readCookie(name) {
  if (typeof document === 'undefined') return '';
  const hit = document.cookie.split('; ').find((part) => part.startsWith(name + '='));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
}

export class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET' && method !== 'HEAD') {
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  const reply = await fetch('/api' + path, {
    method,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

  if (reply.status === 204) return null;

  let data = null;
  try {
    data = await reply.json();
  } catch {
    throw new ApiError('Máy chủ không trả về dữ liệu hợp lệ.', reply.status, 'INVALID_RESPONSE');
  }

  if (!reply.ok) {
    const message = data?.message || 'Không thể hoàn thành thao tác.';
    throw new ApiError(message, reply.status, data?.code || 'REQUEST_FAILED');
  }
  return data;
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body: body ?? {} }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body: body ?? {} }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body: body ?? {} }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
};
