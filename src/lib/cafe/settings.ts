import "server-only";
import { createClient } from "@supabase/supabase-js";
import { DEFAULT_CAFE, type CafeSettings, type CafeVenue } from "./shared";

// ตั้งค่า Matcha Café (หน้า /admin/cafe) — เก็บเป็น JSON ใน Storage bucket "applicants" (_config/cafe.json) เหมือนราคาและส่วนแบ่ง
// ไม่ต้องสร้างตารางใหม่ · โหมดเดโมเก็บในหน่วยความจำ
const PATH = "_config/cafe.json";
const isDemo = !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY;
const g = globalThis as unknown as { __mbCafe?: CafeSettings };
const db = () => createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });

const merge = (x: Partial<CafeSettings>): CafeSettings => ({
  ...DEFAULT_CAFE, ...x,
  hours: { day: { ...DEFAULT_CAFE.hours.day, ...x.hours?.day }, night: { ...DEFAULT_CAFE.hours.night, ...x.hours?.night } },
  price3h: { ...DEFAULT_CAFE.price3h, ...x.price3h }, extendIn: { ...DEFAULT_CAFE.extendIn, ...x.extendIn },
  outFee: { ...DEFAULT_CAFE.outFee, ...x.outFee }, extendOut: { ...DEFAULT_CAFE.extendOut, ...x.extendOut },
  cafePct: { ...DEFAULT_CAFE.cafePct, ...x.cafePct }, venues: x.venues ?? [], history: x.history ?? [],
  shifts: x.shifts?.length ? x.shifts : DEFAULT_CAFE.shifts, guarantee: { ...DEFAULT_CAFE.guarantee, ...x.guarantee }, roundBooking: x.roundBooking ?? DEFAULT_CAFE.roundBooking,
});

export async function getCafe(): Promise<CafeSettings> {
  if (isDemo) return g.__mbCafe ?? DEFAULT_CAFE;
  try {
    const { data, error } = await db().storage.from("applicants").download(PATH);
    if (error || !data) return DEFAULT_CAFE;
    return merge(JSON.parse(await data.text()) as Partial<CafeSettings>);
  } catch {
    return DEFAULT_CAFE;
  }
}

const int = (n: unknown, lo: number, hi: number) => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
/** ตรวจค่าที่แอดมินส่งมา — คืนข้อความผิดพลาด หรือ null */
export function validateCafe(s: Omit<CafeSettings, "history">): string | null {
  const { day, night } = s.hours;
  if (!int(day.from, 0, 23) || !int(day.to, day.from + 1, 24)) return "เวลากลางวันไม่ถูกต้อง";
  if (!int(night.from, day.to, 23) || !int(night.to, night.from + 1, 24 + day.from)) return "เวลากลางคืนต้องเริ่มหลังกลางวันจบ และปิดก่อนกลางวันวันถัดไปเริ่ม";
  if (s.roundHours !== 3 && s.roundHours !== 5) return "รอบละ 3 หรือ 5 ชม. (ตามระบบจอง)";
  for (const [k, v] of Object.entries({ "ค่าบริการต่อรอบ": s.price3h, "ต่อเวลาในร้าน": s.extendIn, "ค่าออกนอกร้าน": s.outFee, "ต่อเวลานอกร้าน": s.extendOut }))
    if (!int(v.day, 0, 1_000_000) || !int(v.night, 0, 1_000_000)) return `${k}: จำนวนเต็ม 0–1,000,000`;
  if (s.ptMode !== "fixed" && s.ptMode !== "tiers") return "เลือกรูปแบบส่วนแบ่งน้อง";
  if (!(s.ptPct >= 0 && s.ptPct <= 100)) return "ส่วนแบ่งน้อง 0–100%";
  if (!s.ptTiers.length || s.ptTiers.length > 8) return "ขั้นส่วนแบ่งต้องมี 1–8 ขั้น";
  let prev = 0;
  for (const [i, t] of s.ptTiers.entries()) {
    if (!int(t.min, 1, 10_000) || t.min <= prev) return `ขั้นที่ ${i + 1}: "ตั้งแต่" ต้องต่อจากขั้นก่อนหน้า`;
    if (t.max !== null && !int(t.max, t.min, 10_000)) return `ขั้นที่ ${i + 1}: "ถึง" ต้องไม่น้อยกว่า "ตั้งแต่"`;
    if (t.max === null && i !== s.ptTiers.length - 1) return "เฉพาะขั้นสุดท้ายที่ไม่จำกัดได้";
    if (!(t.pct >= 0 && t.pct <= 100)) return `ขั้นที่ ${i + 1}: ส่วนแบ่ง 0–100%`;
    prev = t.max ?? t.min;
  }
  const maxPt = Math.max(s.ptPct, ...s.ptTiers.map((t) => t.pct));
  if (!(s.cafePct.in >= 0 && s.cafePct.in <= 100) || !(s.cafePct.out >= 0 && s.cafePct.out <= 100)) return "ส่วนแบ่งร้าน 0–100%";
  if (maxPt + s.cafePct.in > 100 || maxPt + s.cafePct.out > 100) return "ส่วนแบ่งน้อง + ร้าน ต้องไม่เกิน 100% (บริษัทได้ส่วนที่เหลือ)";
  const sids = new Set<string>();
  if (!s.shifts.length || s.shifts.length > 6) return "ต้องมีกะ 1–6 กะ";
  for (const sh of s.shifts) {
    if (!/^[a-z0-9-]{2,20}$/.test(sh.id) || sids.has(sh.id)) return "รหัสกะซ้ำหรือไม่ถูกต้อง";
    sids.add(sh.id);
    if (!sh.name.trim() || !/^([01]\d|2[0-3]):[0-5]\d$/.test(sh.from) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(sh.to)) return `กะ ${sh.name || sh.id}: เวลาไม่ถูกต้อง (HH:MM)`;
  }
  const gg = s.guarantee;
  if (!(gg.hours > 0 && gg.hours <= 16) || !int(gg.pay, 0, 100_000) || !int(gg.otHourly, 0, 100_000) || !int(gg.minStaff, 0, 200)) return "ค่าการันตีไม่ถูกต้อง";
  const ids = new Set<string>();
  for (const v of s.venues) {
    if (!/^[a-z0-9-]{3,40}$/.test(v.id) || ids.has(v.id)) return "รหัสสาขาซ้ำหรือไม่ถูกต้อง";
    ids.add(v.id);
    if (!v.name.trim()) return "กรอกชื่อสาขา";
    if (!int(v.seats, 1, 200)) return `${v.name}: จำนวนที่นั่ง 1–200`;
    if (v.owner === "partner" && !v.partner_id) return `${v.name}: เลือกร้านพาร์ทเนอร์เจ้าของสาขา`;
  }
  return null;
}

export function cleanVenue(v: Partial<CafeVenue>): CafeVenue {
  const num = (x: unknown) => (x === null || x === undefined || x === "" ? null : Math.round(Number(x) * 1e5) / 1e5);
  const lat = num(v.lat), lng = num(v.lng);
  return {
    id: String(v.id ?? "").trim().toLowerCase().slice(0, 40), name: String(v.name ?? "").trim().slice(0, 80), area: String(v.area ?? "").trim().slice(0, 80),
    address: String(v.address ?? "").trim().slice(0, 200), owner: v.owner === "partner" ? "partner" : "own",
    partner_id: v.owner === "partner" ? String(v.partner_id ?? "").trim().slice(0, 64) || null : null,
    partner_name: v.owner === "partner" ? String(v.partner_name ?? "").trim().slice(0, 80) || null : null,
    seats: Number(v.seats), active: !!v.active,
    lat: lat !== null && Number.isFinite(lat) ? lat : null, lng: lng !== null && Number.isFinite(lng) ? lng : null,
  };
}

export async function saveCafe(next: Omit<CafeSettings, "history">, by: string, note: string): Promise<CafeSettings> {
  const cur = await getCafe();
  const saved: CafeSettings = { ...next, history: [{ at: new Date().toISOString(), by, note }, ...cur.history].slice(0, 30) };
  if (isDemo) { g.__mbCafe = saved; return saved; }
  const { error } = await db().storage.from("applicants").upload(PATH, new Blob([JSON.stringify(saved)], { type: "application/json" }), { upsert: true, contentType: "application/json" });
  if (error) throw error;
  return saved;
}
