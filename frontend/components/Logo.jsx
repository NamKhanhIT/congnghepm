'use client';

/**
 * Logo của phần mềm quản lý dự án.
 *
 * Ý tưởng: một bảng Kanban ba cột (Inbox → Đang làm → Xong) với dấu tick ở cột
 * đã hoàn thành, đặt trong nền bo góc màu navy của hệ thiết kế. Biểu tượng tự vẽ
 * bằng SVG nên hiển thị sắc nét ở mọi kích thước và không phụ thuộc tệp ngoài.
 */
export default function Logo({ size = 44, title = 'Phần mềm quản lý dự án', className = '' }) {
  return (
    <svg
      className={`logo ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label={title}
      fill="none"
    >
      <defs>
        <linearGradient id="qlda-logo-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1B4380" />
          <stop offset="55%" stopColor="#143560" />
          <stop offset="100%" stopColor="#0A1D37" />
        </linearGradient>
        <linearGradient id="qlda-logo-tick" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5FD4A8" />
          <stop offset="100%" stopColor="#2E9E76" />
        </linearGradient>
      </defs>

      {/* Nền bo góc */}
      <rect x="0" y="0" width="48" height="48" rx="12" fill="url(#qlda-logo-bg)" />

      {/* Đường kẻ trang trí mờ ở góc phải */}
      <path d="M48 30 L30 48 Z" fill="#ffffff" opacity="0.06" />

      {/* Ba cột bảng công việc */}
      <rect x="8" y="13" width="8" height="22" rx="2.5" fill="#ffffff" opacity="0.34" />
      <rect x="20" y="13" width="8" height="22" rx="2.5" fill="#ffffff" opacity="0.62" />
      <rect x="32" y="13" width="8" height="22" rx="2.5" fill="#ffffff" opacity="0.9" />

      {/* Dấu tick ở cột đã hoàn thành */}
      <path
        d="M33.6 23.4 L35.4 25.2 L39.6 20.4"
        stroke="url(#qlda-logo-tick)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
