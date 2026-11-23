// Chuẩn danh sách: page, pageSize, q, filter lưu trên URL
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.mjs';

export const PAGE_SIZES = [20, 50, 100];

// Đọc tham số danh sách từ URL hiện tại
function readParams(defaults) {
  const params = typeof window === 'undefined' ? new URLSearchParams() : new URLSearchParams(window.location.search);
  const size = Number(params.get('pageSize'));
  return {
    page: Math.max(1, Number(params.get('page')) || 1),
    pageSize: PAGE_SIZES.includes(size) ? size : defaults.pageSize,
    q: params.get('q') ?? '',
    filter: params.get('filter') ?? defaults.filter,
  };
}

// Ghi tham số lên URL, bỏ giá trị mặc định cho gọn
function writeParams(state, defaults) {
  const params = new URLSearchParams(window.location.search);
  const set = (key, value, fallback) => (value && value !== fallback ? params.set(key, String(value)) : params.delete(key));
  set('page', state.page, 1);
  set('pageSize', state.pageSize, defaults.pageSize);
  set('q', state.q.trim(), '');
  set('filter', state.filter, defaults.filter);
  const query = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`);
}

export function buildListQuery({ page, pageSize, q, filter }) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
  if (q.trim()) params.set('q', q.trim());
  if (filter && filter !== 'all') params.set('filter', filter);
  return params.toString();
}

// Hook tải danh sách theo chuẩn chung
export function useListQuery(path, { pageSize = 20, filter = 'all', enabled = true, debounceMs = 300 } = {}) {
  const defaults = useRef({ pageSize, filter }).current;
  const [state, setState] = useState(() => ({ page: 1, pageSize, q: '', filter }));
  const [term, setTerm] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const ready = useRef(false);

  // Lấy trạng thái từ URL sau khi mount
  useEffect(() => {
    const initial = readParams(defaults);
    setState(initial);
    setTerm(initial.q);
    ready.current = true;
  }, [defaults]);

  // Chờ người dùng gõ xong mới tìm
  useEffect(() => {
    if (!ready.current) return undefined;
    const timer = setTimeout(() => {
      setState((s) => (s.q === term ? s : { ...s, q: term, page: 1 }));
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [term, debounceMs]);

  // Tải dữ liệu, huỷ request cũ khi tham số đổi
  useEffect(() => {
    if (!enabled || !ready.current) return undefined;
    writeParams(state, defaults);
    const controller = new AbortController();
    setLoading(true);
    api.get(`${path}?${buildListQuery(state)}`, { signal: controller.signal })
      .then((result) => {
        setData(result);
        setError('');
        if (result?.page && result.page !== state.page) setState((s) => ({ ...s, page: result.page }));
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, state, enabled, tick, defaults]);

  const setPage = useCallback((page) => setState((s) => ({ ...s, page })), []);
  const setPageSize = useCallback((size) => setState((s) => ({ ...s, pageSize: size, page: 1 })), []);
  const setFilter = useCallback((value) => setState((s) => ({ ...s, filter: value, page: 1 })), []);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  return { data, loading, error, state, term, setTerm, setPage, setPageSize, setFilter, reload, setData };
}
