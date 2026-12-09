import { followLink, homeHref } from './router.ts';

export function Missing() {
  return (
    <main className="home" tabIndex={-1}>
      <p className="kicker">404</p>
      <h1 className="home-title"><span className="hl">ไม่พบหน้านี้</span></h1>
      <p className="home-sub">ลิงก์อาจเก่า หรือโน้ตถูกย้ายไปแล้ว</p>
      <p className="actions"><a className="btn" href={homeHref()} onClick={followLink}>กลับหน้าแรก</a></p>
    </main>
  );
}
