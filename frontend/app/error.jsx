'use client';

import { useEffect } from 'react';

export default function Error({ error, reset }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="page-shell" role="alert">
      <section className="panel empty-state">
        <h1>Đã xảy ra lỗi</h1>
        <p>Không thể tải nội dung này. Bạn có thể thử lại hoặc quay về trang tổng quan.</p>
        <div className="row gap-sm">
          <button className="button primary" type="button" onClick={() => reset()}>
            Thử lại
          </button>
          <a className="button" href="/tong-quan">Về tổng quan</a>
        </div>
      </section>
    </main>
  );
}
