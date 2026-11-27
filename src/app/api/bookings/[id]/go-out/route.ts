import { NextResponse } from "next/server";
import { currentCustomer } from "@/lib/customer/auth";
import { limited } from "@/lib/rate-limit";
import { BookingError } from "@/lib/bookings";
import { cancelChange, requestCafeOut } from "@/lib/bookings/changes";

export const runtime = "nodejs";

// Matcha Café: ลูกค้าขอพาเพื่อนออกนอกร้าน { hours } → รอเพื่อนยินยอม · ตัดเงินตอนเพื่อนรับ · ยอดไม่พอ = 402 + ลิงก์เติมเงิน
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ ok: false, error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  if (await limited(`cafe-out:${me.sub}`, 10, 60 * 60_000)) return NextResponse.json({ ok: false, error: "ส่งบ่อยเกินไป กรุณารอสักครู่" }, { status: 429 });
  const b = (await req.json().catch(() => ({}))) as { hours?: number };
  try {
    const c = await requestCafeOut((await params).id, me.sub, Number(b.hours));
    return NextResponse.json({ ok: true, change: c });
  } catch (e) {
    if (e instanceof BookingError) return NextResponse.json({ ok: false, error: e.message, code: e.code, ...e.data }, { status: e.code === "notfound" ? 404 : e.code === "funds" ? 402 : 409 });
    console.error("cafe out", e);
    return NextResponse.json({ ok: false, error: "ระบบขัดข้อง" }, { status: 500 });
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentCustomer();
  if (!me) return NextResponse.json({ ok: false, error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  try {
    return NextResponse.json({ ok: true, change: await cancelChange((await params).id, me.sub, "cafe_out") });
  } catch (e) {
    if (e instanceof BookingError) return NextResponse.json({ ok: false, error: e.message, code: e.code }, { status: e.code === "notfound" ? 404 : 409 });
    console.error("cafe out cancel", e);
    return NextResponse.json({ ok: false, error: "ระบบขัดข้อง" }, { status: 500 });
  }
}
