import { getCafe } from "@/lib/cafe/settings";
import { cafeOf, cafeReport, listCafeBookings } from "@/lib/cafe";
import { listPartners } from "@/lib/partner/store";
import { lastTrack } from "@/lib/bookings/track";
import { CafeAdmin, type QueueRow } from "./client";

export const dynamic = "force-dynamic";
export const metadata = { title: "Matcha Café · แอดมิน Mister Bamrungsuk" };

// ระบบ Matcha Café — ตั้งค่ารอบ/ราคา/ส่วนแบ่ง · สาขา (บริษัทเปิดเอง / ร้านพาร์ทเนอร์) · คิวรอบวันนี้ · ติดตามคนที่ออกนอกร้าน · รายงาน 30 วัน
export default async function CafeAdminPage() {
  const [s, partners] = await Promise.all([getCafe(), listPartners().catch(() => [])]);
  const now = Date.now();
  const rows = await listCafeBookings({ since: new Date(now - 12 * 3600_000), until: new Date(now + 3 * 86400_000) }).catch(() => []);
  const queue: QueueRow[] = await Promise.all(rows.filter((b) => !["cancelled", "expired", "declined"].includes(b.status)).map(async (b) => {
    const c = cafeOf(b)!;
    const t = c.out_active && b.status === "checked_in" ? await lastTrack(b.id).catch(() => null) : null;
    return {
      mode: c.mode === "out" ? "out" : "round", id: b.id, code: b.code, venue: c.id, starts_at: b.starts_at, hours: b.hours + (b.extra_hours ?? 0), status: b.status, shift: c.shift,
      pt: b.parttime_nick ?? b.parttime_mb, customer: b.customer_name ?? "ลูกค้า", total_satang: b.total_satang,
      out_hours: c.out_hours, out_active: c.out_active, track: t ? { lat: t.lat, lng: t.lng, at: t.at } : null,
    };
  }));
  const report = await cafeReport(new Date(now - 30 * 86400_000), new Date(now)).catch(() => null);
  return <CafeAdmin initial={s} partners={partners.map((p) => ({ id: p.id, name: p.business_name }))} queue={queue.sort((a, b) => a.starts_at.localeCompare(b.starts_at))} report={report} />;
}
