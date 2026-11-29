import { NextResponse } from "next/server";
import { currentParttime } from "@/lib/bookings/auth";
import { publicId } from "@/lib/home/live";
import { getCafe } from "@/lib/cafe/settings";
import { ShiftError, clockIn, clockOut, listAttendance, listRoster, openShift, thDay, venueOf } from "@/lib/cafe/shifts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// น้องประจำ Matcha Café: สถานะกะวันนี้ + ลิงก์ QR "พาออกนอกร้าน" · POST { action: "in" | "out", gps } = ลงเวลา (GPS ที่ร้าน)
export async function GET(req: Request) {
  const u = new URL(req.url);
  const a = await currentParttime(u.searchParams.get("mb") ?? "", u.searchParams.get("t"));
  if (!a) return NextResponse.json({ ok: false }, { status: 403 });
  const v = await venueOf(a);
  if (!v) return NextResponse.json({ ok: true, staff: null });
  const s = await getCafe();
  const today = thDay(Date.now());
  const from = new Date(`${today}T00:00:00+07:00`);
  const [roster, open, att] = await Promise.all([listRoster(v.id, today, today), openShift(a.id), listAttendance(v.id, from, new Date(+from + 86400_000))]);
  const mineToday = roster.filter((r) => r.parttime_id === a.id).map((r) => s.shifts.find((x) => x.id === r.shift_id)).filter(Boolean);
  const done = att.filter((x) => x.parttime_id === a.id && x.out_at).reduce((t, x) => t + (Date.parse(x.out_at!) - Date.parse(x.in_at)) / 60000, 0);
  return NextResponse.json({
    ok: true, staff: { venue: v.id, name: v.name, area: v.area, hasPin: v.lat != null && v.lng != null }, enabled: s.enabled,
    pid: publicId(a.mb_code), shifts: mineToday, open: open ? { in_at: open.in_at } : null, minutes_today: Math.round(done), guarantee: s.guarantee,
  });
}
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { mb?: string; t?: string; action?: string; gps?: { lat?: number; lng?: number; accuracy?: number } };
  const a = await currentParttime(String(b.mb ?? ""), b.t);
  if (!a) return NextResponse.json({ ok: false }, { status: 403 });
  try {
    const r = b.action === "in" ? await clockIn(a, b.gps) : b.action === "out" ? await clockOut(a, b.gps) : null;
    if (!r) return NextResponse.json({ ok: false, error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
    return NextResponse.json({ ok: true, attendance: r });
  } catch (e) {
    if (e instanceof ShiftError) return NextResponse.json({ ok: false, error: e.message }, { status: 409 });
    throw e;
  }
}
