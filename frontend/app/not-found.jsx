export default function NotFound() {
  return (
    <main className="page-shell" role="main">
      <section className="panel empty-state">
        <h1>Không tìm thấy trang</h1>
        <p>Đường dẫn này không tồn tại hoặc tài nguyên đã bị xóa.</p>
        <a className="button primary" href="/tong-quan">Về tổng quan</a>
      </section>
    </main>
  );
}
