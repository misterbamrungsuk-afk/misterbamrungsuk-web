import { NextResponse } from "next/server";
import { currentCustomer } from "@/lib/customer/auth";
import { limited } from "@/lib/rate-limit";
import { getProfile } from "@/lib/customer/profile";
import { BookingError } from "@/lib/bookings";
import { createGoOut } from "@/lib/cafe/go-out";

export const runtime = "nodejs";

// ลูกค้าพาน้องประจำ Matcha Café ออกนอกร้าน { pid, hours: 3|5, note } → นัดเริ่มทันที · ตัดเงินจากกระเป๋า · รอน้องกดรับ (ยินยอม)
export async function POST(req: Request) {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ ok: false, error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  if (await limited(`cafe-go:${me.sub}`, 10, 60 * 60_000)) return NextResponse.json({ ok: false, error: "ส่งคำขอบ่อยเกินไป กรุณารอสักครู่" }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) as { pid?: string; hours?: number; note?: string };
  const prof = await getProfile(me.sub, me.email).catch(() => null);
  if (prof?.blocked.includes(String(b.pid ?? ""))) return NextResponse.json({ ok: false, error: "คุณบล็อกเพื่อนคนนี้ไว้" }, { status: 403 });
  try {
    const row = await createGoOut({ sub: me.sub, email: me.email, name: prof?.name || undefined }, String(b.pid ?? "").slice(0, 20), Number(b.hours) as 3 | 5, String(b.note ?? ""));
    return NextResponse.json({ ok: true, id: row.id, code: row.code });
  } catch (e) {
    if (e instanceof BookingError) return NextResponse.json({ ok: false, error: e.message, code: e.code, ...e.data }, { status: e.code === "funds" ? 402 : 400 });
    console.error("cafe go-out", e);
    return NextResponse.json({ ok: false, error: "ระบบขัดข้อง กรุณาลองใหม่" }, { status: 500 });
  }
}
