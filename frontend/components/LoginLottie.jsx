'use client';

import { useEffect, useRef, useState } from 'react';

// Hoạt ảnh Lottie cho panel phải trang đăng nhập.
// - File hoạt ảnh tự host: /public/lottie/sprint-board.json (tự vẽ theo màu hệ thống, không vướng giấy phép).
//   Muốn dùng hoạt ảnh tải từ LottieFiles (ví dụ "Task list" — Lottie Simple License), đặt file .json vào
//   public/lottie/ rồi đổi ANIMATION_SRC.
// - Trình phát lottie-web nạp từ cdnjs chỉ khi màn hình ≥ 960px, nên điện thoại không tải gì.
// - Tôn trọng prefers-reduced-motion: dừng ở một khung tĩnh. Tạm dừng khi tab bị ẩn.
const ANIMATION_SRC = '/lottie/sprint-board.json';
const PLAYER_SRC = 'https://cdnjs.cloudflare.com/ajax/libs/lottie-web/5.12.2/lottie.min.js';
const STILL_FRAME = 120;

let playerPromise = null;
function loadPlayer() {
  if (typeof window === 'undefined') return Promise.reject(new Error('ssr'));
  if (window.lottie) return Promise.resolve(window.lottie);
  if (!playerPromise) {
    playerPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = PLAYER_SRC;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.referrerPolicy = 'no-referrer';
      script.onload = () => (window.lottie ? resolve(window.lottie) : reject(new Error('lottie')));
      script.onerror = () => { playerPromise = null; reject(new Error('lottie')); };
      document.head.appendChild(script);
    });
  }
  return playerPromise;
}

export default function LoginLottie() {
  const hostRef = useRef(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let anim = null;
    let disposed = false;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    Promise.all([loadPlayer(), fetch(ANIMATION_SRC).then((r) => (r.ok ? r.json() : Promise.reject(new Error('json'))))])
      .then(([lottie, data]) => {
        if (disposed || !hostRef.current) return;
        anim = lottie.loadAnimation({
          container: hostRef.current,
          renderer: 'svg',
          loop: !reduce,
          autoplay: !reduce,
          animationData: data,
          rendererSettings: { preserveAspectRatio: 'xMidYMid meet', progressiveLoad: true },
        });
        anim.setSpeed(0.9);
        if (reduce) anim.addEventListener('DOMLoaded', () => anim.goToAndStop(STILL_FRAME, true));
      })
      .catch(() => { if (!disposed) setFailed(true); });

    const onVisibility = () => {
      if (!anim || reduce) return;
      if (document.hidden) anim.pause(); else anim.play();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      anim?.destroy();
    };
  }, []);

  return (
    <div className="lg-lottie" aria-hidden="true">
      <div ref={hostRef} className="lg-lottie-host" />
      {failed ? <StaticBoard /> : null}
    </div>
  );
}

// Khung tĩnh dự phòng khi không tải được trình phát (mất mạng) — cùng bố cục với hoạt ảnh.
function StaticBoard() {
  const cols = [80, 210, 340];
  return (
    <svg className="lg-lottie-host" viewBox="0 0 420 300" preserveAspectRatio="xMidYMid meet">
      <rect x="30" y="31" width="360" height="6" rx="3" fill="#E3E8EE" />
      <rect x="30" y="31" width="245" height="6" rx="3" fill="#C93C12" />
      {cols.map((x, i) => (
        <g key={x}>
          <rect x={x - 60} y="68" width="120" height="214" rx="8" fill="#EEF1F5" />
          <circle cx={x - 44} cy="82" r="3.5" fill={['#A9B3C1', '#2457C5', '#1F7A4D'][i]} />
          <rect x={x - 37} y="79" width="46" height="6" rx="3" fill="#B7C0CC" />
          {[0, 1].map((k) => (
            <g key={k}>
              <rect x={x - 52} y={102 + k * 50} width="104" height="40" rx="6" fill="#FFFFFF" stroke="#DEE3EA" />
              <rect x={x - 50} y={107 + k * 50} width="3" height="30" rx="1.5" fill={i === 2 ? '#1F7A4D' : '#A9B3C1'} />
              <rect x={x - 40} y={115 + k * 50} width="62" height="6" rx="3" fill="#B7C0CC" />
              <rect x={x - 40} y={127 + k * 50} width="30" height="5" rx="2.5" fill="#CDD4DE" />
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
}
