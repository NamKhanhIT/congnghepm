// Proxy mọi request /api/* tới backend ASP.NET Core.
// Giữ nguyên cookie (phiên HttpOnly) và header CSRF; trả lại Set-Cookie cho trình duyệt.
const backend = process.env.BACKEND_URL || 'http://localhost:5052';

export const dynamic = 'force-dynamic';

async function proxy(request, context) {
  const { path } = await context.params;
  if (!path?.length || path.some((part) => !/^[a-zA-Z0-9_-]+$/.test(part))) {
    return new Response(null, { status: 400 });
  }

  const headers = new Headers();
  for (const name of ['content-type', 'cookie', 'x-csrf-token', 'origin', 'if-none-match']) {
    if (request.headers.has(name)) headers.set(name, request.headers.get(name));
  }

  const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)
    ? await request.arrayBuffer()
    : undefined;

  // Giữ nguyên query string (?page=, ?download=1, ?v=...) khi chuyển tiếp.
  const search = new URL(request.url).search;

  try {
    const reply = await fetch(`${backend}/api/${path.join('/')}${search}`, {
      method: request.method,
      headers,
      body,
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    });

    const outgoing = new Headers({ 'Cache-Control': 'no-store' });
    // Header của tệp tải về (tên tệp, inline/attachment, chính sách an toàn) phải đi qua proxy.
    const passHeaders = [
      'content-type', 'etag', 'x-content-type-options', 'content-disposition', 'content-length',
      'content-security-policy', 'cross-origin-resource-policy',
    ];
    for (const name of passHeaders) {
      if (reply.headers.has(name)) outgoing.set(name, reply.headers.get(name));
    }
    // Có thể có nhiều Set-Cookie: chuyển từng cái, không gộp.
    const cookies = typeof reply.headers.getSetCookie === 'function'
      ? reply.headers.getSetCookie()
      : [reply.headers.get('set-cookie')].filter(Boolean);
    for (const cookie of cookies) outgoing.append('set-cookie', cookie);
    return new Response(reply.body, { status: reply.status, headers: outgoing });
  } catch {
    return Response.json(
      { code: 'BACKEND_UNAVAILABLE', message: 'Chưa kết nối được máy chủ. Thay đổi chưa được xác nhận lưu.' },
      { status: 503 },
    );
  }
}

export { proxy as GET, proxy as POST, proxy as PATCH, proxy as PUT, proxy as DELETE };
