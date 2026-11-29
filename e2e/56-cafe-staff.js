// Matcha Café · น้องประจำ (โหมดสาธิต · ระดับ API)
// 1) แอดมินผูกน้องเข้าสาขา → หน้างานน้องเห็นการ์ดคาเฟ่ + pid สำหรับ QR
// 2) ลงเวลา: ไกลร้าน = ปฏิเสธ · ที่ร้าน = เข้ากะ · เข้าซ้ำไม่ได้ · ตารางกะบันทึก/อ่านได้
// 3) พาออกนอกร้าน: ลูกค้าสแกน (หน้า /cafe-go-out) → นัดเริ่มทันที ราคาเหมือนจองปกติ → น้องรับ/เช็กอิน → แชร์ตำแหน่งได้ → จบ
//    แบ่ง น้อง 50 / ร้าน 0 / บริษัท 50 · ledger = 0
// 4) ออกกะ → สรุปการันตีหักเวลานอกร้าน · พอร์ทัลร้านต้องล็อกอิน · คืนค่าตั้งค่า + ถอดน้อง
const WEB = require('path').join(__dirname, '..');
const fs = require('fs'), crypto = require('crypto');
const { adm } = require('./_tok');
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
const H = { 'content-type': 'application/json' };
const post = (u, h, b) => fetch(B + u, { method: 'POST', headers: h, body: JSON.stringify(b) });
const put = (u, h, b) => fetch(B + u, { method: 'PUT', headers: h, body: JSON.stringify(b) }).then(res);
const PT = (id, action, extra = {}) => post(`/api/pt/bookings/${id}`, H, { mb, t: T, action, ...extra }).then(res);
const ptCafe = () => fetch(B + `/api/pt/cafe?mb=${mb}&t=${encodeURIComponent(T)}`).then(J);
const clock = (action, lat, lng) => post('/api/pt/cafe', H, { mb, t: T, action, gps: { lat, lng, accuracy: 15 } }).then(res);
const staff = (q = '') => fetch(B + `/api/admin/cafe/staff?venue=e2e-go${q}`, { headers: ADM }).then(J);
const bk = (C, id) => fetch(B + `/api/bookings/${id}`, { headers: C }).then(J);
const shift = (id, minutes) => post('/api/admin/bookings', ADM, { action: 'demo_shift', id, minutes }).then(J);
const admW = () => fetch(B + '/api/admin/wallet', { headers: ADM }).then(J);
const pbal = (bucket) => admW().then((d) => (d.accounts || []).filter((a) => a.owner_type === 'platform' && a.bucket === bucket).reduce((s, a) => s + a.balance, 0));
const V = { lat: 13.7305, lng: 100.58 };
const pid = 'r' + crypto.createHash('sha256').update(`mb-public:${mb}`).digest('hex').slice(0, 10);

(async () => {
  const orig = (await J(await fetch(B + '/api/admin/cafe', { headers: ADM }))).data;
  ok('defaults: in-cafe round booking off, morning shift, guarantee 1500/5h', orig.roundBooking === false && orig.shifts?.[0]?.from === '10:00' && orig.guarantee?.pay === 1500 && orig.guarantee?.hours === 5);
  let j = await put('/api/admin/cafe', ADM, { ...orig, enabled: true, venues: [{ id: 'e2e-go', name: 'Matcha Café ทดสอบ', area: 'ทองหล่อ', address: 'สุขุมวิท 55', owner: 'own', seats: 10, active: true, ...V }] });
  ok('enable cafe + venue', j.ok, j.error);

  // ══ 1) ผูกน้อง ══
  j = await res(await post('/api/admin/cafe/staff', ADM, { action: 'assign', mb, venue: 'e2e-go' }));
  ok('admin assigns PT to venue', j.ok, j.error);
  let d = await staff();
  ok('staff list has PT', (d.staff || []).some((s) => s.mb === mb), JSON.stringify(d.staff));
  let pc = await ptCafe();
  ok('PT jobs sees cafe card + pid', pc.staff?.venue === 'e2e-go' && pc.pid === pid, JSON.stringify(pc));
  ok('partner staff API needs partner login', (await fetch(B + '/api/partner/cafe/staff')).status === 401);

  // ══ 2) ลงเวลา + ตารางกะ ══
  j = await clock('in', 13.80, 100.60); ok('clock-in far from cafe refused', !j.ok && /ต้องอยู่ที่ร้าน/.test(j.error || ''), j.error);
  j = await clock('in', V.lat + 0.0005, V.lng); ok('clock-in at cafe', j.ok, j.error);
  j = await clock('in', V.lat, V.lng); ok('double clock-in refused', !j.ok, j.error);
  const me = d.staff.find((s) => s.mb === mb);
  j = await res(await post('/api/admin/cafe/staff', ADM, { venue: 'e2e-go', action: 'roster', day: d.today, shift_id: 'morning', ids: [me.id] }));
  ok('save roster today', j.ok && j.count === 1, j.error);
  d = await staff();
  ok('roster stored', d.roster.some((r) => r.day === d.today && r.shift_id === 'morning' && r.parttime_id === me.id));
  pc = await ptCafe(); ok('PT sees today shift + open clock', pc.shifts?.[0]?.id === 'morning' && pc.shifts?.length === 1 && !!pc.open, JSON.stringify(pc.shifts));

  // ══ 3) พาออกนอกร้าน ══
  for (const x of (await J(await fetch(B + '/api/admin/bookings', { headers: ADM }))).bookings ?? [])
    if (x.parttime_mb === mb && ['requested', 'accepted', 'checked_in'].includes(x.status) && Math.abs(Date.parse(x.starts_at) - Date.now()) < 12 * 3600e3) await shift(x.id, -30 * 1440);
  const E = 'go56@test.local', C = cust(E);
  await post('/api/admin/wallet', ADM, { action: 'adjust', owner_type: 'customer', owner_id: 'demo:' + E, bucket: 'available', amount_baht: 20000, reason: 'e2e', idem: 'e2e56-' + Date.now() });
  const page = await (await fetch(B + `/cafe-go-out/${pid}`, { headers: C })).text();
  ok('go-out page renders', /พาน้องออกนอกร้าน/.test(page));
  const normal = await (await fetch(B + `/book/${pid}`, { headers: C })).text();
  j = await res(await post('/api/cafe/go-out', C, { pid, hours: 3, note: 'ดูหนัง' }));
  ok('customer creates go-out booking', j.ok, j.error);
  const id = j.id;
  if (id) {
    let b = (await bk(C, id)).booking;
    ok('starts now (instant)', Math.abs(Date.parse(b.starts_at) - Date.now()) < 5 * 60e3, b.starts_at);
    ok('price = normal 3h price', normal.includes('฿' + (b.price_satang / 100).toLocaleString('en-US')), b.price_satang);
    ok('place marked go-out', b.place?.cafe?.mode === 'out' && b.place.cafe.out_active && b.place.cafe.in_satang === 0);
    let p = await PT(id, 'accept'); ok('PT consents (accept)', p.ok, p.error);
    p = await PT(id, 'checkin', { gps: { ...V, accuracy: 10 } }); ok('PT checks in at cafe', p.ok, p.error);
    const ch = (await bk(C, id)).change;
    ok('no in-cafe "go out" button on go-out booking', !ch?.cafe, JSON.stringify(ch?.cafe));
    const tr = await res(await post(`/api/pt/bookings/${id}/track`, H, { mb, t: T, lat: 13.74, lng: 100.56, accuracy: 20 }));
    ok('PT shares location while outside', tr.ok, tr.error);
    const cafe0 = await pbal('cafe_revenue'), rev0 = await pbal('revenue');
    await shift(id, 120); // อยู่นอกร้านมา 2 ชม.
    j = await res(await post(`/api/bookings/${id}/complete`, C, { rating: 5, tags: [], again: 'yes', body: '', tip: 0 }));
    ok('customer completes', j.ok && j.status === 'completed', j.error);
    b = (await bk(C, id)).booking;
    const half = Math.round(b.price_satang * 0.5);
    ok('PT gets 50%', b.share_pct === 50 && b.pt_pending_satang === half, `${b.share_pct}% ${b.pt_pending_satang}`);
    ok('cafe gets 0% of outside', (await pbal('cafe_revenue')) === cafe0);
    const rev = (await pbal('revenue')) - rev0;
    ok('company gets 50% (+฿500 bond if free signup)', rev === b.price_satang - half || rev === b.price_satang - half + 50000, `${rev}`);
    ok('ledger sum 0', (await admW()).sum === 0);
  }

  // ══ 4) ออกกะ + สรุป ══
  j = await clock('out', V.lat, V.lng); ok('clock-out', j.ok, j.error);
  d = await staff();
  const row = (d.payroll || []).find((r) => r.mb === mb);
  ok('payroll row for PT this month', !!row && row.days.length >= 1, JSON.stringify(row));
  ok('attendance today listed', d.attendance.some((a) => a.mb === mb && a.out_at));
  // ลืมออกกะ → แอดมินปิดให้
  j = await clock('in', V.lat, V.lng); ok('clock-in again', j.ok, j.error);
  const open = (await staff()).attendance.find((a) => a.mb === mb && !a.out_at);
  j = await res(await post('/api/admin/cafe/staff', ADM, { venue: 'e2e-go', action: 'close', id: open?.id, at: new Date(Date.now() + 60e3).toISOString() }));
  ok('admin closes forgotten shift', j.ok && !!j.attendance?.out_at, j.error);
  ok('admin cafe page renders staff tab', /น้องประจำ · กะ · การันตี/.test(await (await fetch(B + '/admin/cafe', { headers: ADM })).text()));
  ok('join page with cafe link renders', (await fetch(B + '/join?cafe=e2e-go')).status === 200);

  j = await res(await post('/api/admin/cafe/staff', ADM, { action: 'assign', mb, venue: null })); ok('unassign PT', j.ok, j.error);
  ok('PT card gone after unassign', (await ptCafe()).staff === null);
  j = await put('/api/admin/cafe', ADM, orig); ok('restore settings', j.ok, j.error);
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
