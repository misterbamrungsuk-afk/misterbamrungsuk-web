import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { PLATFORM, type Leg } from "@/lib/wallet";
import { getCafe } from "./settings";
import { SHIFT_LABEL, cafePtPct, cafeSplit, roundAt, roundStarts, shiftAt, type CafePlace, type CafeSettings, type CafeVenue, type Shift } from "./shared";
import type { Booking, Place } from "@/lib/bookings";

// Matcha Café บนระบบการจองเดิม: การจองที่ place.cafe มีค่า = งานคาเฟ่
// · จองได้เฉพาะต้นรอบ (กลางวัน 9/12/15 · กลางคืน 18/21/00) · รอบละ 3 ชม. · ที่นั่งต่อรอบ = venue.seats
// · ราคาตามช่วงที่เริ่ม · ต่อเวลา/ออกนอกร้านสะสมใน place.cafe.in_satang / out_satang
// · จบงาน: น้อง x% ของทั้งหมด · ร้าน cafe_pct.in ของยอดในร้าน + cafe_pct.out ของยอดนอกร้าน · บริษัทได้ส่วนที่เหลือ
//   ร้านของบริษัท → platform.cafe_revenue · ร้านพาร์ทเนอร์ → partner.available (ถอนผ่านพอร์ทัล)
export { getCafe } from "./settings";
export const ACTIVE = ["requested", "accepted", "checked_in", "cancel_requested"] as const;

const isDemo = !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY;
let sb: SupabaseClient | null = null;
const db = () => (sb ??= createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } }));

export const cafeOf = (b: Pick<Booking, "place">): CafePlace | null => ((b.place as Place & { cafe?: CafePlace })?.cafe ?? null);

/** การจองคาเฟ่ (ใหม่ → เก่า) · venue = เฉพาะสาขา · since = ตั้งแต่เวลานัด */
export async function listCafeBookings(opts: { venue?: string; since?: Date; until?: Date; limit?: number } = {}): Promise<Booking[]> {
  let rows: Booking[];
  if (isDemo) {
    const { listAll } = await import("@/lib/bookings");
    rows = (await listAll(5000)).filter((b) => cafeOf(b));
  } else {
    let q = db().from("bookings").select().not("place->cafe", "is", null).order("starts_at", { ascending: false }).limit(opts.limit ?? 2000);
    if (opts.venue) q = q.eq("place->cafe->>id", opts.venue);
    if (opts.since) q = q.gte("starts_at", opts.since.toISOString());
    if (opts.until) q = q.lt("starts_at", opts.until.toISOString());
    const { data, error } = await q;
    if (error) throw error;
    rows = (data ?? []) as Booking[];
  }
  return rows.filter((b) => (!opts.venue || cafeOf(b)?.id === opts.venue) && (!opts.since || Date.parse(b.starts_at) >= +opts.since) && (!opts.until || Date.parse(b.starts_at) < +opts.until))
    .sort((a, b) => b.starts_at.localeCompare(a.starts_at));
}

/** ที่นั่งที่จองแล้วของรอบนี้ (นับคำขอที่รอตอบด้วย กันจองเกิน) */
export async function seatsTaken(venue: string, startsAt: string): Promise<number> {
  const at = Date.parse(startsAt);
  const rows = await listCafeBookings({ venue, since: new Date(at - 60_000), until: new Date(at + 60_000) });
  return rows.filter((b) => (ACTIVE as readonly string[]).includes(b.status) && cafeOf(b)?.mode !== "out").length;
}

/** สาขาที่ลูกค้าจองได้ตอนนี้ (สวิตช์หลักเปิด + สาขาเปิด) */
export async function bookableVenues(s?: CafeSettings): Promise<CafeVenue[]> {
  const c = s ?? (await getCafe());
  return c.enabled && c.roundBooking ? c.venues.filter((v) => v.active) : [];
}

/** ที่นั่งคงเหลือของทุกรอบใน N วันข้างหน้า (ใช้หน้าเลือกเวลา) — key = ISO เวลาเริ่ม */
export async function seatMap(venue: CafeVenue, days = 14): Promise<Record<string, number>> {
  const since = new Date(Date.now() - 3 * 3600_000), until = new Date(Date.now() + (days + 1) * 86400_000);
  const rows = (await listCafeBookings({ venue: venue.id, since, until })).filter((b) => (ACTIVE as readonly string[]).includes(b.status) && cafeOf(b)?.mode !== "out");
  const out: Record<string, number> = {};
  for (const b of rows) { const k = new Date(b.starts_at).toISOString(); out[k] = (out[k] ?? 0) + 1; }
  return Object.fromEntries(Object.entries(out).map(([k, n]) => [k, Math.max(0, venue.seats - n)]));
}

export class CafeError extends Error { constructor(msg: string, public code = "cafe") { super(msg); } }

/** ตรวจการจองคาเฟ่ + สร้าง place และราคา (บาท) — ใช้ตอนลูกค้าส่งคำขอ */
export async function prepareCafeBooking(venueId: string, startsAt: string, hours: number): Promise<{ place: Place; price: number }> {
  const s = await getCafe();
  const v = (await bookableVenues(s)).find((x) => x.id === venueId);
  if (!v) throw new CafeError("สาขาคาเฟ่นี้ยังไม่เปิดรับจอง");
  if (hours !== s.roundHours) throw new CafeError(`คาเฟ่จองเป็นรอบละ ${s.roundHours} ชม.`);
  const ms = Date.parse(startsAt);
  const shift = Number.isFinite(ms) ? roundAt(s, ms) : null;
  if (!shift) throw new CafeError(`เลือกเวลาเริ่มรอบของคาเฟ่ (${roundStarts(s).map((r) => String(r.h).padStart(2, "0") + ":00").join(" · ")})`);
  if ((await seatsTaken(v.id, new Date(ms).toISOString())) >= v.seats) throw new CafeError("รอบนี้ที่นั่งเต็มแล้ว ลองเลือกรอบอื่น", "full");
  const price = s.price3h[shift];
  const cafe: CafePlace = {
    id: v.id, name: v.name, owner: v.owner, partner_id: v.partner_id, shift, in_satang: price * 100, out_satang: 0, out_hours: 0, out_active: false,
    pt_pct: s.ptMode === "fixed" ? s.ptPct : null, cafe_pct: { ...s.cafePct },
  };
  const place = { type: "cafe", label: "Matcha Café", detail: [v.name, v.area].filter(Boolean).join(" · "), ...(v.lat != null && v.lng != null ? { lat: v.lat, lng: v.lng } : {}), cafe } as Place;
  return { place, price };
}

/** ราคาต่อชั่วโมงสำหรับต่อเวลาตอนนี้ (ชั่วโมงถัดไปเริ่มที่ next) — null = ร้านปิดช่วงนั้น */
export async function cafeExtendRate(b: Booking, next: number): Promise<{ satang: number; shift: Shift; out: boolean } | null> {
  const c = cafeOf(b);
  if (!c || c.mode === "out") return null;
  const s = await getCafe();
  const sh = shiftAt(s, next + 30 * 60_000);
  if (!sh || !shiftAt(s, next + 59 * 60_000)) return null;
  return { satang: (c.out_active ? s.extendOut : s.extendIn)[sh] * 100, shift: sh, out: c.out_active };
}

/** ค่าออกนอกร้านต่อชั่วโมง ณ เวลานี้ */
export async function cafeOutRate(at = Date.now()): Promise<{ satang: number; shift: Shift } | null> {
  const s = await getCafe();
  const sh = shiftAt(s, at);
  return sh ? { satang: s.outFee[sh] * 100, shift: sh } : null;
}

/** ขาเงินตอนจบงานคาเฟ่ (แทน "น้อง x% + บริษัทที่เหลือ" ของนัดปกติ) · tip แยกคิดที่ day.ts */
export async function cafeLegs(b: Booking, casesThisMonth: number): Promise<{ pct: number; ptShare: number; legs: Leg[]; revenue: number }> {
  const c = cafeOf(b)!;
  const s = await getCafe();
  const pct = c.pt_pct ?? cafePtPct(s, casesThisMonth);
  // ยอดในร้าน/นอกร้านที่สะสม ต้องรวมได้เท่าค่าบริการจริง — ไม่ตรง (เช่น คืนค่าต่อเวลา) = ปรับส่วนต่างที่ยอดในร้าน
  const out = Math.min(Math.max(0, c.out_satang), b.price_satang);
  const inn = b.price_satang - out;
  const sp = cafeSplit(inn, out, pct, c.cafe_pct);
  const own = c.owner !== "partner" || !c.partner_id || !(/^[0-9a-f-]{36}$/.test(c.partner_id) || isDemo);
  const legs: Leg[] = sp.cafe ? [own
    ? { owner_type: "platform", owner_id: PLATFORM, bucket: "cafe_revenue", amount: sp.cafe }
    : { owner_type: "partner", owner_id: c.partner_id!, bucket: "available", amount: sp.cafe }] : [];
  return { pct, ptShare: sp.pt, legs, revenue: sp.company };
}

// ── รายงาน ──
export type CafeReport = {
  from: string; to: string; days: number;
  rows: { venue: string; name: string; seats: number; capacity: number; booked: number; completed: number; occupancy: number;
    day: { n: number; satang: number }; night: { n: number; satang: number }; out_satang: number; out_cases: number;
    pt_satang: number; cafe_satang: number; company_satang: number }[];
};
/** สรุปผลคาเฟ่ช่วงวันที่ — ความจุ = ที่นั่ง × จำนวนรอบต่อวัน × วัน · ยอดคิดจากงานที่จบแล้ว (ส่วนแบ่งจริงตาม snapshot) */
export async function cafeReport(from: Date, to: Date): Promise<CafeReport> {
  const s = await getCafe();
  const days = Math.max(1, Math.round((+to - +from) / 86400_000));
  const rounds = roundStarts(s).length;
  const all = await listCafeBookings({ since: from, until: to, limit: 5000 });
  const rows = s.venues.map((v) => {
    const mine = all.filter((b) => cafeOf(b)?.id === v.id);
    const done = mine.filter((b) => b.status === "completed");
    const booked = mine.filter((b) => ["accepted", "checked_in", "completed", "disputed", "cancel_requested"].includes(b.status)).length;
    const r = { venue: v.id, name: v.name, seats: v.seats, capacity: v.seats * rounds * days, booked, completed: done.length, occupancy: 0,
      day: { n: 0, satang: 0 }, night: { n: 0, satang: 0 }, out_satang: 0, out_cases: 0, pt_satang: 0, cafe_satang: 0, company_satang: 0 };
    for (const b of done) {
      const c = cafeOf(b)!;
      const out = Math.min(Math.max(0, c.out_satang), b.price_satang);
      const sp = cafeSplit(b.price_satang - out, out, b.share_pct ?? c.pt_pct ?? s.ptPct, c.cafe_pct);
      r[c.shift].n++; r[c.shift].satang += b.price_satang;
      if (out) { r.out_satang += out; r.out_cases++; }
      r.pt_satang += sp.pt; r.cafe_satang += sp.cafe; r.company_satang += sp.company;
    }
    r.occupancy = r.capacity ? Math.round((booked / r.capacity) * 1000) / 10 : 0;
    return r;
  });
  return { from: from.toISOString(), to: to.toISOString(), days, rows };
}

export const shiftText = (sh: Shift) => SHIFT_LABEL[sh];
