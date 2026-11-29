// Mister Bamrungsuk Matcha Café — ค่าเริ่มต้น + ตัวช่วยคำนวณ (ใช้ได้ทั้งเซิร์ฟเวอร์และหน้าเว็บ)
// โมเดลจากแชทวางระบบการเงินคาเฟ่ (พ.ย. 2569):
//   กลางวัน 09–18 · กลางคืน 18–05 · รอบละ 3 ชม. · ราคา 3,500 / 5,000 · ต่อเวลาในร้าน 1,200 / 1,700 ต่อชม.
//   ออกนอกร้าน +1,500 / +2,000 ต่อชม. · แบ่งเงินในร้าน น้อง 50 / ร้าน 30 / บริษัท 20 · ส่วนนอกร้าน น้อง 50 / ร้าน 0 / บริษัท 50
import type { Tier } from "@/lib/join/earnings-shared";

export type Shift = "day" | "night";
export type PerShift = { day: number; night: number };
export type CafeVenue = {
  id: string; name: string; area: string; address: string;
  /** own = บริษัทเปิดเอง (ส่วนแบ่งร้านเข้าบัญชีคาเฟ่ของบริษัท) · partner = ร้านพาร์ทเนอร์ (เข้ากระเป๋าพาร์ทเนอร์ ถอนผ่านพอร์ทัล) */
  owner: "own" | "partner"; partner_id: string | null; partner_name: string | null;
  seats: number; active: boolean; lat: number | null; lng: number | null;
};
export type CafeShift = { id: string; name: string; from: string; to: string };
/** การันตีรายได้น้องประจำร้าน (ร้านจ่ายเอง · ระบบคิดให้จากเวลาเข้า-ออกกะ) */
export type Guarantee = { hours: number; pay: number; otHourly: number; minStaff: number; excludeOutside: boolean };
export interface CafeSettings {
  /** สวิตช์หลัก — ปิด = ลูกค้าพาน้องคาเฟ่ออกนอกร้านผ่าน MB ไม่ได้ (ทีมงานตั้งค่า/ทดสอบได้) */
  enabled: boolean;
  /** จองรอบในร้านผ่านแอป — ปิด (ค่าเริ่มต้น) = ในร้านร้านเก็บเงินเองผ่าน POS · แอปใช้เฉพาะพาออกนอกร้าน */
  roundBooking: boolean;
  shifts: CafeShift[];
  guarantee: Guarantee;
  /** ชั่วโมงเปิด (เวลาไทย) · กลางคืน to เกิน 24 = ข้ามคืน เช่น 29 = ตี 5 */
  hours: { day: { from: number; to: number }; night: { from: number; to: number } };
  roundHours: number;
  price3h: PerShift;
  extendIn: PerShift;
  outFee: PerShift;
  extendOut: PerShift;
  /** ส่วนแบ่งน้อง: fixed = ptPct ทุกงาน · tiers = ตามขั้น ptTiers (นับงานที่จบในเดือน) */
  ptMode: "fixed" | "tiers";
  ptPct: number;
  ptTiers: Tier[];
  /** ส่วนแบ่งร้าน (% ของยอดในร้าน / ยอดนอกร้าน) · บริษัทได้ส่วนที่เหลือ */
  cafePct: { in: number; out: number };
  venues: CafeVenue[];
  history: { at: string; by: string; note: string }[];
}

export const DEFAULT_CAFE: CafeSettings = {
  enabled: false,
  roundBooking: false,
  shifts: [{ id: "morning", name: "กะเช้า", from: "10:00", to: "14:00" }],
  guarantee: { hours: 5, pay: 1500, otHourly: 700, minStaff: 5, excludeOutside: true },
  hours: { day: { from: 9, to: 18 }, night: { from: 18, to: 29 } },
  roundHours: 3,
  price3h: { day: 3500, night: 5000 },
  extendIn: { day: 1200, night: 1700 },
  outFee: { day: 1500, night: 2000 },
  extendOut: { day: 1500, night: 2000 },
  ptMode: "fixed",
  ptPct: 50,
  ptTiers: [{ min: 1, max: 10, pct: 50 }, { min: 11, max: 24, pct: 55 }, { min: 25, max: null, pct: 60 }],
  cafePct: { in: 30, out: 0 },
  venues: [],
  history: [],
};

export const SHIFT_LABEL: Record<Shift, string> = { day: "กลางวัน", night: "กลางคืน" };
export const SHIFT_ICON: Record<Shift, string> = { day: "☀️", night: "🌙" };
const TH = 7 * 3600_000;
/** ชั่วโมงเวลาไทย 0–23 */
export const thHour = (ms: number) => new Date(ms + TH).getUTCHours();
const inWin = (h: number, w: { from: number; to: number }) => (w.to <= 24 ? h >= w.from && h < w.to : h >= w.from || h < w.to - 24);
/** ช่วงของเวลานี้ — null = ร้านปิด */
export function shiftAt(s: Pick<CafeSettings, "hours">, ms: number): Shift | null {
  const h = thHour(ms);
  if (inWin(h, s.hours.day)) return "day";
  if (inWin(h, s.hours.night)) return "night";
  return null;
}
/** ชั่วโมงเริ่มรอบที่จองได้ (เวลาไทย) ของแต่ละช่วง เช่น กลางวัน 9,12,15 · กลางคืน 18,21,0 */
export function roundStarts(s: Pick<CafeSettings, "hours" | "roundHours">): { h: number; shift: Shift }[] {
  const out: { h: number; shift: Shift }[] = [];
  for (const shift of ["day", "night"] as const) {
    const w = s.hours[shift];
    for (let h = w.from; h + s.roundHours <= w.to; h += s.roundHours) out.push({ h: h % 24, shift });
  }
  return out;
}
/** เวลาเริ่มนี้เป็นต้นรอบที่จองได้ไหม → คืนช่วง หรือ null */
export function roundAt(s: Pick<CafeSettings, "hours" | "roundHours">, ms: number): Shift | null {
  const d = new Date(ms + TH);
  if (d.getUTCMinutes() || d.getUTCSeconds()) return null;
  return roundStarts(s).find((r) => r.h === d.getUTCHours())?.shift ?? null;
}
/** ชั่วโมงที่เหลือก่อนร้านปิด ถ้าเริ่มที่ ms (ใช้กันต่อเวลาเกินเวลาปิด) */
export function openUntil(s: Pick<CafeSettings, "hours">, ms: number, hours: number): boolean {
  for (let k = 0; k < hours; k++) if (!shiftAt(s, ms + k * 3600_000 + 30 * 60_000)) return false;
  return true;
}

/** ส่วนแบ่งน้องของงานคาเฟ่ (cases = ลำดับงานที่จบในเดือนนี้ รวมงานนี้) */
export function cafePtPct(s: Pick<CafeSettings, "ptMode" | "ptPct" | "ptTiers">, cases: number): number {
  if (s.ptMode === "fixed") return s.ptPct;
  let pct = s.ptTiers[0]?.pct ?? s.ptPct;
  for (const t of s.ptTiers) if (cases >= t.min) pct = t.pct;
  return pct;
}

/** แบ่งเงิน 1 งาน (บาทหรือสตางค์ก็ได้ — ปัดเป็นจำนวนเต็ม) · ยอดในร้าน inAmt · ยอดนอกร้าน outAmt */
export function cafeSplit(inAmt: number, outAmt: number, ptPct: number, cafePct: { in: number; out: number }) {
  const total = inAmt + outAmt;
  const pt = Math.round(total * ptPct / 100);
  const cafe = Math.round(inAmt * cafePct.in / 100) + Math.round(outAmt * cafePct.out / 100);
  return { total, pt, cafe, company: total - pt - cafe };
}

/** ข้อมูลคาเฟ่ที่เก็บใน place (jsonb) ของการจอง — snapshot ส่วนแบ่งตอนจอง · ยอดในร้าน/นอกร้านสะสมระหว่างนัด */
export type CafePlace = {
  id: string; name: string; owner: "own" | "partner"; partner_id: string | null;
  shift: Shift; in_satang: number; out_satang: number; out_hours: number; out_active: boolean;
  /** null = ใช้ขั้นตามตั้งค่าตอนจบงาน */
  pt_pct: number | null; cafe_pct: { in: number; out: number };
  /** out = ลูกค้าพาน้องคาเฟ่ออกนอกร้าน (จองผ่าน MB · ราคาตามระดับน้อง · ไม่นับที่นั่งในร้าน) */
  mode?: "round" | "out";
};

/** ค่าแรงต่อวันตามการันตี: ทำครบชั่วโมง = เต็ม · ไม่ครบ = ตามสัดส่วน · เกิน = OT ต่อชั่วโมงเต็ม */
export function dayPay(g: Guarantee, workedMin: number) {
  const full = g.hours * 60;
  const base = workedMin >= full ? g.pay : Math.round(g.pay * workedMin / full);
  const otH = Math.max(0, Math.floor((workedMin - full) / 60));
  return { base, otH, ot: otH * g.otHourly, total: base + otH * g.otHourly, short: workedMin < full };
}
/** "10:00" → นาทีของวัน */
export const hm2min = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
