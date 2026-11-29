import "server-only";
import { createBooking, priceFor, BookingError, type Booking, type Place } from "@/lib/bookings";
import { getLiveApplicants, publicId } from "@/lib/home/live";
import { extraOf, type Applicant } from "@/lib/join/store";
import { getCafe } from "./settings";
import { shiftAt, type CafePlace, type CafeVenue } from "./shared";

// ลูกค้าพาน้องประจำ Matcha Café ออกนอกร้าน — ต้องจองและจ่ายผ่าน MB เท่านั้น (เงื่อนไขร้าน)
// · ลูกค้าสแกน QR จากมือถือน้อง (/cafe-go-out/<pid>) → เลือก 3/5 ชม. → ราคาเหมือนจองน้องปกติ (ตามระดับ) → ตัดกระเป๋า
// · นัดเริ่มทันที (อยู่ด้วยกันที่ร้านแล้ว) · น้องกดรับ = ยินยอม · กด "ถึงจุดนัด" ที่ร้าน → ระหว่างนัดต้องแชร์ตำแหน่ง
// · ทั้งยอดนับเป็นยอดนอกร้าน → น้อง ptPct (50) / ร้าน cafePct.out (0) / บริษัทที่เหลือ (50) ตามตั้งค่าคาเฟ่ ณ ตอนจอง
export type OutQuote = { pid: string; nick: string; venue: CafeVenue; price: { 3: number; 5: number }; enabled: boolean };

async function staffByPid(pid: string): Promise<{ a: Applicant; venue: CafeVenue } | null> {
  const a = (await getLiveApplicants()).find((x) => publicId(x.mb_code) === pid);
  const vid = a ? extraOf(a).cafe_id : null;
  const venue = vid ? (await getCafe()).venues.find((v) => v.id === vid && v.active) ?? null : null;
  return a && venue ? { a, venue } : null;
}

export async function outQuote(pid: string): Promise<OutQuote | null> {
  const hit = await staffByPid(pid);
  if (!hit) return null;
  const s = await getCafe();
  const [p3, p5] = await Promise.all([priceFor(hit.a, 3), priceFor(hit.a, 5)]);
  return { pid, nick: hit.a.nickname || hit.a.first_name, venue: hit.venue, price: { 3: p3, 5: p5 }, enabled: s.enabled };
}

export async function createGoOut(cust: { sub: string; email: string; name?: string }, pid: string, hours: 3 | 5, note = ""): Promise<Booking> {
  if (hours !== 3 && hours !== 5) throw new BookingError("เลือก 3 หรือ 5 ชม.", "hours");
  const s = await getCafe();
  if (!s.enabled) throw new BookingError("ระบบพาน้องคาเฟ่ออกนอกร้านยังไม่เปิดใช้งาน", "off");
  const hit = await staffByPid(pid);
  if (!hit) throw new BookingError("น้องคนนี้ไม่ได้เป็นน้องประจำคาเฟ่ที่เปิดอยู่ · จองผ่านหน้าโปรไฟล์ได้ตามปกติ", "notcafe");
  const { a, venue } = hit;
  const price = await priceFor(a, hours);
  const cafe: CafePlace = {
    id: venue.id, name: venue.name, owner: venue.owner, partner_id: venue.partner_id, shift: shiftAt(s, Date.now()) ?? "day",
    in_satang: 0, out_satang: price * 100, out_hours: hours, out_active: true, pt_pct: s.ptPct, cafe_pct: { ...s.cafePct }, mode: "out",
  };
  const place = { type: "cafe", label: "พาออกนอกร้าน · Matcha Café", detail: [venue.name, venue.area].filter(Boolean).join(" · "), ...(venue.lat != null && venue.lng != null ? { lat: venue.lat, lng: venue.lng } : {}), cafe } as Place;
  return createBooking(cust, { pid, hours, starts_at: new Date().toISOString(), place, note: note.slice(0, 300) }, async () => a, 0, { price, instant: true });
}
