'use client';

/**
 * Logo QLDA: ba cột sprint cao dần (việc dồn về "Hoàn thành"), cột cuối có vạch chốt.
 * Màu phẳng đất nung, không gradient — vẽ bằng SVG để sắc nét ở mọi kích thước.
 */
export default function Logo({ size = 32, title = 'Hệ thống quản lý dự án', className = '', tone = 'accent' }) {
  const bg = tone === 'light' ? '#FFFFFF' : '#C93C12';
  const fg = tone === 'light' ? '#C93C12' : '#FFFFFF';
  return (
    <svg className={`logo ${className}`.trim()} width={size} height={size} viewBox="0 0 32 32" role="img" aria-label={title}>
      <rect width="32" height="32" rx="8" fill={bg} />
      <rect x="7" y="15" width="4.5" height="10" rx="1.5" fill={fg} opacity=".55" />
      <rect x="13.75" y="11" width="4.5" height="14" rx="1.5" fill={fg} opacity=".78" />
      <rect x="20.5" y="7" width="4.5" height="18" rx="1.5" fill={fg} />
    </svg>
  );
}
