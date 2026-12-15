import { useState } from 'react';
import { followLink, homeHref, navigate, searchHref } from './router.ts';
import { SearchField } from './search.tsx';

export function Missing() {
  const [query, setQuery] = useState('');
  return (
    <main className="home" tabIndex={-1}>
      <p className="kicker">404</p>
      <h1 className="home-title"><span className="hl">ไม่พบหน้านี้</span></h1>
      <p className="home-sub">ลิงก์อาจเก่า หรือโน้ตถูกย้ายไปแล้ว ลองค้นหาด้วยชื่อเรื่องดู</p>
      <SearchField value={query} onChange={setQuery} home={false} onSubmit={() => navigate(searchHref(query.trim()))} />
      <p className="actions"><a className="btn" href={homeHref()} onClick={followLink}>กลับหน้าแรก</a></p>
    </main>
  );
}
