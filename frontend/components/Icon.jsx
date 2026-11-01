// Bộ biểu tượng SVG dùng chung (Lucide, nét 2px) — lấy từ sprite đã duyệt của dự án nguồn.
'use client';

import Sprite from './Sprite.mjs';

export function Icon({ name, size = '', className = '' }) {
  const cls = ['ic', size ? 'ic-' + size : '', className].filter(Boolean).join(' ');
  return (
    <svg className={cls} viewBox="0 0 24 24" aria-hidden="true">
      <use href={`#i-${name}`} />
    </svg>
  );
}

export function SpriteHost() {
  return <Sprite embedded />;
}
