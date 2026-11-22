// Biểu tượng SVG
'use client';

import Sprite from './Sprite.mjs';

export function Icon({ name, size = '', className = '', title }) {
  const cls = ['ic', size ? 'ic-' + size : '', className].filter(Boolean).join(' ');
  return (
    <svg className={cls} viewBox="0 0 24 24" aria-hidden={title ? undefined : 'true'} role={title ? 'img' : undefined}>
      {title ? <title>{title}</title> : null}
      <use href={`#i-${name}`} />
    </svg>
  );
}

export function SpriteHost() {
  return <Sprite />;
}
