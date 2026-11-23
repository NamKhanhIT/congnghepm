'use client';

// Bộ thành phần danh sách dùng chung: tìm kiếm, tab lọc, phân trang, trạng thái
import { Icon } from './Icon.jsx';
import { PAGE_SIZES } from '../lib/list-query.mjs';

// Ô tìm kiếm
export function SearchBox({ value, onChange, placeholder = 'Tìm kiếm', label }) {
  return (
    <label className="lk-search">
      <Icon name="search" size="sm" />
      <input
        type="search"
        className="input"
        value={value}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      {value ? (
        <button type="button" className="lk-clear" onClick={() => onChange('')} aria-label="Xoá từ khoá">
          <Icon name="x" size="sm" />
        </button>
      ) : null}
    </label>
  );
}

// Tab lọc có số đếm
export function FilterTabs({ items, value, onChange, counts, label = 'Bộ lọc' }) {
  return (
    <div className="lk-tabs" role="tablist" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="tab"
          aria-selected={value === item.key}
          className={`lk-tab${value === item.key ? ' on' : ''}`}
          onClick={() => onChange(item.key)}
        >
          {item.label}
          {counts && counts[item.key] !== undefined ? <span className="lk-cnt num">{counts[item.key]}</span> : null}
        </button>
      ))}
    </div>
  );
}

// Dãy số trang có dấu ba chấm
function pageList(page, totalPages) {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = new Set([1, totalPages, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= totalPages).sort((a, b) => a - b);
  const out = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push('gap-' + p);
    out.push(p);
  });
  return out;
}

// Phân trang
export function Pagination({ page, pageSize, total, totalPages, onPage, onPageSize }) {
  if (!total) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="lk-pager" aria-label="Phân trang">
      <span className="lk-range num">{from} đến {to} trên {total}</span>
      <div className="lk-pages">
        <button type="button" className="btn btn-sm btn-g" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Trang trước">
          <Icon name="chev-l" size="sm" />
        </button>
        {pageList(page, totalPages).map((p) => (typeof p === 'string'
          ? <span key={p} className="lk-gap" aria-hidden="true">…</span>
          : (
            <button
              key={p}
              type="button"
              className={`btn btn-sm lk-page${p === page ? ' on' : ' btn-g'}`}
              aria-current={p === page ? 'page' : undefined}
              onClick={() => onPage(p)}
            >
              {p}
            </button>
          )))}
        <button type="button" className="btn btn-sm btn-g" disabled={page >= totalPages} onClick={() => onPage(page + 1)} aria-label="Trang sau">
          <Icon name="chev-r" size="sm" />
        </button>
      </div>
      {onPageSize ? (
        <label className="lk-size">
          <span>Mỗi trang</span>
          <select className="select" value={pageSize} onChange={(event) => onPageSize(Number(event.target.value))}>
            {PAGE_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
      ) : null}
    </nav>
  );
}

// Bốn trạng thái của vùng dữ liệu: đang tải, lỗi, rỗng, có dữ liệu
export function ListBody({ loading, error, empty, emptyText, onRetry, rows = 6, children }) {
  if (error && empty) {
    return (
      <div className="lk-state" role="alert">
        <Icon name="alert" />
        <p>{error}</p>
        {onRetry ? <button type="button" className="btn btn-sm" onClick={onRetry}>Thử lại</button> : null}
      </div>
    );
  }
  if (loading && empty) {
    return (
      <div className="lk-skel" aria-busy="true">
        {Array.from({ length: rows }, (_, i) => <div key={i} className="skel" style={{ height: 52 }} />)}
      </div>
    );
  }
  if (empty) {
    return (
      <div className="lk-state">
        <Icon name="inbox" />
        <p>{emptyText}</p>
      </div>
    );
  }
  return <div className={loading ? 'lk-busy' : undefined}>{children}</div>;
}
