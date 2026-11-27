import { NextResponse } from "next/server";
import { currentParttime } from "@/lib/bookings/auth";
import { BookingError, getBooking, respond } from "@/lib/bookings";
import { blockCustomer, blockPreview, customerHash, unblock } from "@/lib/bookings/blocks";
import { checkIn, ptDone } from "@/lib/bookings/day";
import { respondCafeOut, respondExtend, respondReschedule } from "@/lib/bookings/changes";

export const runtime = "nodejs";

// Part-Time จัดการงาน: { mb, t?, action: "accept" | "decline" | "checkin" | "done" | "reschedule_accept" | "reschedule_decline" | "extend_accept" | "extend_decline" | "out_accept" | "out_decline" (Matcha Café), reason? }
// (รองรับรูปแบบเดิม { accept: boolean } ด้วย)
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const b = (await req.json().catch(() => ({}))) as { mb?: string; t?: string; accept?: boolean; action?: string; reason?: string; gps?: { lat?: number; lng?: number; accuracy?: number; error?: string } };
  const a = await currentParttime(String(b.mb ?? ""), b.t);
  if (!a) return NextResponse.json({ ok: false }, { status: 403 });
  const id = (await params).id;
  const action = b.action ?? (b.accept === true ? "accept" : "decline");
  const reason = String(b.reason ?? "");
  // บล็อก / เลิกบล็อกลูกค้าของงานนี้ (เมนูหัวแชท) — ไม่เปลี่ยนสถานะนัด
  // block_preview = ตัวเลขให้หน้ายืนยัน (นัดที่จะถูกปฏิเสธ / นัดที่ยืนยันแล้วที่ทีมงานจะจัดการ) ไม่เปลี่ยนอะไร
  if (action === "block_customer" || action === "unblock_customer" || action === "block_preview") {
    try {
      if (action === "block_preview") return NextResponse.json({ ok: true, ...(await blockPreview(a, id)) });
      if (action === "block_customer") { const r = await blockCustomer(a, id); return NextResponse.json({ ok: true, blocked: true, name: r.row.name, calls_ended: r.calls, declined: r.declined, accepted: r.accepted }); }
      const bk = await getBooking(id);
      if (!bk || bk.parttime_id !== a.id) return NextResponse.json({ ok: false, error: "ไม่พบงานนี้" }, { status: 404 });
      await unblock(a, customerHash(bk.customer_id));
      return NextResponse.json({ ok: true, blocked: false });
    } catch (e) {
      if (e instanceof BookingError) return NextResponse.json({ ok: false, error: e.message, code: e.code }, { status: e.code === "notfound" ? 404 : 409 });
      console.error("pt block", e);
      return NextResponse.json({ ok: false, error: "ระบบขัดข้อง" }, { status: 500 });
    }
  }
  try {
    const r = action === "checkin" ? await checkIn(id, a.id, b.gps)
      : action === "done" ? await ptDone(id, a.id)
      : action === "reschedule_accept" || action === "reschedule_decline" ? await respondReschedule(id, a.id, action === "reschedule_accept", reason)
      : action === "extend_accept" || action === "extend_decline" ? await respondExtend(id, a.id, action === "extend_accept", reason)
      : action === "out_accept" || action === "out_decline" ? await respondCafeOut(id, a.id, action === "out_accept", reason)
      : await respond(id, a.id, action === "accept", reason);
    return NextResponse.json({ ok: true, status: r?.status, starts_at: r?.starts_at, price_satang: r?.price_satang });
  } catch (e) {
    if (e instanceof BookingError) return NextResponse.json({ ok: false, error: e.message, code: e.code }, { status: e.code === "notfound" ? 404 : 409 });
    console.error("pt booking action", e);
    return NextResponse.json({ ok: false, error: "ระบบขัดข้อง" }, { status: 500 });
  }
}
