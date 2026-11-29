// Matcha Café (โหมดสาธิต · ระดับ API)
// 1) แอดมินตั้งค่า: ปิดสวิตช์ = จองคาเฟ่ไม่ได้ · ตรวจค่าผิด (น้อง+ร้าน > 100%) · เปิด + สาขา 1 ที่นั่ง
// 2) จองรอบ: นอกต้นรอบ = ปฏิเสธ · รอบกลางวัน/กลางคืนราคาต่างกัน · ที่นั่งเต็ม = ปฏิเสธ
// 3) ระหว่างนัด: ขอออกนอกร้าน → เพื่อนยินยอม = ตัดเงิน · ต่อเวลาหลังออกนอกร้าน = เรทนอกร้าน · แชร์ตำแหน่งช่วงนอกร้านได้
// 4) จบงาน: น้อง 50% ของทั้งหมด · ร้าน 30% ของยอดในร้าน (0% นอกร้าน) → platform.cafe_revenue · บริษัทได้ที่เหลือ · ledger = 0
// 5) หน้าแอดมิน / รายงาน / หน้าจองแสดงตัวเลือกคาเฟ่ · คืนค่าตั้งค่าเดิม
const WEB = require('path').join(__dirname, '..');
const fs = require('fs'), crypto = require('crypto');
const { adm } = require('./_tok');
// รหัสน้องตัวอย่างตัวแรกของเดือนนี้ (MBM-YYMM001 เวลาไทย) — ชุด 01 สร้างไว้
const YM = new Date(Date.now() + 7 * 3600e3).toISOString().slice(2, 7).replace('-', '');
const B = 'http://localhost:3210', mb = `MBM-${YM}001`;
const ENV = fs.readFileSync(WEB + '/.env.local', 'utf8');
const KEY = (/^ADMIN_SESSION_SECRET=(.*)$/m.exec(ENV)?.[1] || '').trim().replace(/^["']|["']$/g, '') || 'hamoo-demo-secret';
let fails = 0;
const ok = (n, c, x = '') => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n + (x ? ' · ' + x : '')); };
const J = (r) => r.json();
const res = async (r) => ({ status: r.status, ...(await r.json().catch(() => ({}))) });
const ADM = { cookie: 'mord_admin=' + adm, 'content-type': 'application/json' };
const sign = (p) => { const b = Buffer.from(JSON.stringify(p)).toString('base64url'); return b + '.' + crypto.createHmac('sha256', KEY).update(b).digest('base64url'); };
const cust = (email) => ({ cookie: 'hamoo_session=' + sign({ sub: 'demo:' + email, email, exp: Date.now() + 3600e3 }), 'content-type': 'application/json' });
const T = (() => { const b = Buffer.from(JSON.stringify({ mb, iat: Date.now(), exp: Date.now() + 3600e3 })).toString('base64url'); return b + '.' + crypto.createHmac('sha256', KEY).update('resume:' + b).digest('base64url'); })();
const post = (u, h, b) => fetch(B + u, { method: 'POST', headers: h, body: JSON.stringify(b) });
const put = (u, h, b) => fetch(B + u, { method: 'PUT', headers: h, body: JSON.stringify(b) }).then(res);
const wallet = (C) => fetch(B + '/api/wallet', { headers: C }).then(J);
const PT = (id, action, extra = {}) => post(`/api/pt/bookings/${id}`, { 'content-type': 'application/json' }, { mb, t: T, action, ...extra }).then(res);
const bk = (C, id) => fetch(B + `/api/bookings/${id}`, { headers: C }).then(J);
const shift = (id, minutes) => post('/api/admin/bookings', ADM, { action: 'demo_shift', id, minutes }).then(J);
const admW = () => fetch(B + '/api/admin/wallet', { headers: ADM }).then(J);
const ledger = () => admW().then((d) => d.sum);
const pbal = (bucket) => admW().then((d) => (d.accounts || []).filter((a) => a.owner_type === 'platform' && a.bucket === bucket).reduce((s, a) => s + a.balance, 0));
// เวลาไทย: วันที่ +d เวลา h:00
const thAt = (d, h) => { const x = new Date(Date.now() + 7 * 3600e3); x.setUTCHours(0, 0, 0, 0); return new Date(+x - 7 * 3600e3 + d * 86400e3 + h * 3600e3).toISOString(); };
const thHour = () => new Date(Date.now() + 7 * 3600e3).getUTCHours();
let pid;

async function fund(C, email, baht) {
  await post('/api/admin/wallet', ADM, { action: 'adjust', owner_type: 'customer', owner_id: 'demo:' + email, bucket: 'available', amount_baht: baht, reason: 'e2e', idem: 'e2e55-' + email + '-' + Date.now() });
}
async function clearNow() {
  for (const x of (await J(await fetch(B + '/api/admin/bookings', { headers: ADM }))).bookings ?? [])
    if (x.parttime_mb === mb && ['requested', 'accepted', 'checked_in'].includes(x.status) && Math.abs(Date.parse(x.starts_at) - Date.now()) < 12 * 3600e3)
      await shift(x.id, -30 * 1440);
}
const cafeBook = (C, starts_at, cafe_id = 'e2e-cafe') => post('/api/bookings', C, { pid, hours: 3, starts_at, place: { type: 'cafe', cafe_id }, note: '' }).then(res);

(async () => {
  pid = 'r' + crypto.createHash('sha256').update(`mb-public:${mb}`).digest('hex').slice(0, 10);
  ok('found live PT', (await fetch(B + '/')).ok && (await (await fetch(B + '/')).text()).includes(`/p/${pid}`), mb);
  const orig = (await J(await fetch(B + '/api/admin/cafe', { headers: ADM }))).data;
  ok('admin reads cafe settings', !!orig && orig.price3h?.day === 3500 && orig.cafePct?.in === 30, JSON.stringify(orig?.price3h));
  // ชั่วโมงทดสอบ: กลางวัน 00–15 · กลางคืน 15–24 (ครอบคลุมทุกเวลาที่รันเทสต์) · รอบ 0,3,6,9,12 / 15,18,21
  const base = { ...orig, roundBooking: true, hours: { day: { from: 0, to: 15 }, night: { from: 15, to: 24 } }, venues: [{ id: 'e2e-cafe', name: 'Matcha Café E2E', area: 'ทองหล่อ', address: 'สุขุมวิท 55', owner: 'own', seats: 1, active: true, lat: 13.7305, lng: 100.5800 }] };
  let j = await put('/api/admin/cafe', ADM, { ...base, ptPct: 80 });
  ok('invalid split refused (pt 80 + cafe 30)', !j.ok && /100%/.test(j.error || ''), j.error);
  j = await put('/api/admin/cafe', ADM, { ...base, enabled: false });
  ok('save (switch off)', j.ok, j.error);

  const E = 'cafe55@test.local', C = cust(E), E2 = 'cafe55b@test.local', C2 = cust(E2);
  await fund(C, E, 60000); await fund(C2, E2, 20000);
  await clearNow();
  j = await cafeBook(C, thAt(41, 12));
  ok('switch off → cafe booking refused', !j.ok && /ยังไม่เปิด/.test(j.error || ''), j.error);

  j = await put('/api/admin/cafe', ADM, { ...base, enabled: true });
  ok('save (switch on + venue)', j.ok && j.data.enabled && j.data.venues.length === 1, j.error);
  ok('book page shows Matcha Café option', /Matcha Café/.test(await (await fetch(B + `/book/${pid}`, { headers: C })).text()));

  // ══ 2) จองรอบ ══
  j = await cafeBook(C, thAt(41, 13));
  ok('not a round start → refused', !j.ok && /เวลาเริ่มรอบ/.test(j.error || ''), j.error);
  j = await cafeBook(C, thAt(41, 12));
  ok('book day round 12:00', j.ok, j.error);
  const dayId = j.id;
  let d = dayId ? await bk(C, dayId) : null;
  ok('day round price ฿3,500', d?.booking.price_satang === 350000 && d?.booking.place?.cafe?.shift === 'day', d?.booking.price_satang);
  j = await cafeBook(C2, thAt(41, 12));
  ok('seat full (1 seat) → refused', !j.ok && /เต็ม/.test(j.error || ''), j.error);
  j = await cafeBook(C2, thAt(42, 18));
  ok('book night round 18:00', j.ok, j.error);
  const nightId = j.id;
  d = nightId ? await bk(C2, nightId) : null;
  ok('night round price ฿5,000', d?.booking.price_satang === 500000 && d?.booking.place?.cafe?.shift === 'night', d?.booking.price_satang);
  if (nightId) await post(`/api/bookings/${nightId}/cancel`, C2, { reason: 'ทดสอบ' });

  // ══ 3) ระหว่างนัด ══
  if (dayId) {
    const a = await PT(dayId, 'accept'); ok('PT accepts cafe booking', a.ok, a.error);
    const st = Date.parse((await bk(C, dayId)).booking.starts_at);
    await shift(dayId, Math.round((st - Date.now()) / 60000) + 30); // เริ่มไปแล้ว 30 นาที
    const p = await PT(dayId, 'checkin', { gps: { lat: 13.7305, lng: 100.58, accuracy: 15 } }); ok('PT checks in', p.ok, p.error);
    d = await bk(C, dayId);
    const sh = thHour() < 15 ? 'day' : 'night';
    const outRate = { day: 1500, night: 2000 }[sh] * 100;
    ok('order shows cafe out option', d.change?.cafe?.can_out === '' && d.change.cafe.out_rate_satang === outRate, JSON.stringify(d.change?.cafe));
    ok('in-cafe extend rate = cafe rate', [120000, 170000].includes(d.change?.hourly_satang), d.change?.hourly_satang);
    const w0 = (await wallet(C)).available;
    j = await res(await post(`/api/bookings/${dayId}/go-out`, C, { hours: 9 }));
    ok('out hours above remaining refused', !j.ok, j.error);
    j = await res(await post(`/api/bookings/${dayId}/go-out`, C, { hours: 2 }));
    ok('request cafe out 2h', j.ok && j.change?.kind === 'cafe_out' && j.change.amount_satang === outRate * 2, j.error);
    let r = await PT(dayId, 'out_accept'); ok('PT consents to go out', r.ok, r.error);
    ok('customer charged out fee', (await wallet(C)).available === w0 - outRate * 2, `${w0} → ${(await wallet(C)).available}`);
    d = await bk(C, dayId);
    ok('booking marked outside', d.booking.place.cafe.out_active === true && d.booking.place.cafe.out_satang === outRate * 2 && d.booking.price_satang === 350000 + outRate * 2);
    ok('second out request blocked', /ออกนอกร้านแล้ว/.test(d.change?.cafe?.can_out || ''), d.change?.cafe?.can_out);
    const tr = await res(await post(`/api/pt/bookings/${dayId}/track`, { 'content-type': 'application/json' }, { mb, t: T, lat: 13.74, lng: 100.56, accuracy: 20 }));
    ok('PT can share location while outside', tr.ok, tr.error);
    // ต่อเวลาหลังออกนอกร้าน = เรทนอกร้าน (นับเป็นยอดนอกร้าน)
    const ext = d.change.hourly_satang;
    ok('extend rate after going out = outside rate', [150000, 200000].includes(ext), ext);
    j = await res(await post(`/api/bookings/${dayId}/extend`, C, {})); ok('request extend (outside)', j.ok, j.error);
    r = await PT(dayId, 'extend_accept'); ok('PT accepts extend', r.ok, r.error);
    d = await bk(C, dayId);
    const out = d.booking.place.cafe.out_satang, price = d.booking.price_satang;
    ok('extend counted as outside amount', out === outRate * 2 + ext && price === 350000 + out, `out ${out} price ${price}`);

    // ══ 4) จบงาน ══
    const cafe0 = await pbal('cafe_revenue'), rev0 = await pbal('revenue');
    await shift(dayId, 60);
    j = await res(await post(`/api/bookings/${dayId}/complete`, C, { rating: 5, tags: [], again: 'yes', body: '', tip: 0 }));
    ok('customer completes', j.ok && j.status === 'completed', j.error);
    d = await bk(C, dayId);
    const inn = price - out;
    ok('PT gets 50% of everything', d.booking.share_pct === 50 && d.booking.pt_pending_satang === Math.round(price * 0.5), `${d.booking.share_pct}% ${d.booking.pt_pending_satang}`);
    const cafeCut = (await pbal('cafe_revenue')) - cafe0, revCut = (await pbal('revenue')) - rev0;
    ok('own cafe gets 30% of in-cafe only', cafeCut === Math.round(inn * 0.3), `${cafeCut} vs ${Math.round(inn * 0.3)}`);
    // + ค่าประกันแบรนด์ ฿500/งาน (work-bond) ถ้าน้องสมัครฟรีและระบบปล่อยรายได้อัตโนมัติทันที
    const rest = price - Math.round(price * 0.5) - Math.round(inn * 0.3);
    ok('company gets the rest', revCut === rest || revCut === rest + 50000, `${revCut} vs ${rest}`);
    ok('ledger sum 0', (await ledger()) === 0);
  }

  // ══ 5) หน้าแอดมิน / รายงาน ══
  const page = await (await fetch(B + '/admin/cafe', { headers: ADM })).text();
  ok('admin cafe page renders', /Matcha Café/.test(page) && /ตัวอย่างต่อเคส|คิวรอบ/.test(page));
  ok('overview shows cafe revenue line', /รายได้คาเฟ่ของบริษัท/.test(await (await fetch(B + '/admin', { headers: ADM })).text()));

  j = await put('/api/admin/cafe', ADM, orig);
  ok('restore original cafe settings', j.ok, j.error);
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
