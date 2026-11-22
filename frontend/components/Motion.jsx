'use client';

// Hiệu ứng chuyển động
import { useEffect, useRef, useState } from 'react';

const HOSTS = '.tabs, .seg, .lg-seg';

function reduced() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function place(host) {
  const active = host.querySelector(':scope > .on, :scope > [aria-selected="true"]');
  host.classList.add('mi-host');
  if (!active) { host.style.setProperty('--mi-o', '0'); return; }
  const underline = host.classList.contains('tabs');
  const h = underline ? 2 : active.offsetHeight;
  const y = underline ? active.offsetTop + active.offsetHeight - 2 : active.offsetTop;
  host.style.setProperty('--mi-x', `${active.offsetLeft}px`);
  host.style.setProperty('--mi-y', `${y}px`);
  host.style.setProperty('--mi-w', `${active.offsetWidth}px`);
  host.style.setProperty('--mi-h', `${h}px`);
  host.style.setProperty('--mi-o', '1');
  if (!host.classList.contains('mi-ready')) requestAnimationFrame(() => host.classList.add('mi-ready'));
}

export function MotionLayer() {
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => document.querySelectorAll(HOSTS).forEach(place));
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'aria-selected'] });
    window.addEventListener('resize', update);
    document.fonts?.ready?.then(update).catch(() => {});
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener('resize', update); };
  }, []);
  return null;
}

// Đếm số KPI
export function CountUp({ value, duration = 700 }) {
  const target = Number(value) || 0;
  const [shown, setShown] = useState(target);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || reduced() || target === 0) { setShown(target); return undefined; }
    done.current = true;
    let raf = 0;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    setShown(0);
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return <>{shown.toLocaleString('vi-VN')}</>;
}
