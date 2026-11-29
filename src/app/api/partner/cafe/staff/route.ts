import { NextResponse } from "next/server";
import { currentPartner } from "@/lib/partner/auth";
import { getCafe } from "@/lib/cafe/settings";
import { monthOf, staffAction, staffData } from "@/lib/cafe/staff-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// พอร์ทัลร้าน: จัดกะ + ดูลงเวลา/การันตีของน้องประจำ เฉพาะสาขาที่ร้านนี้เป็นเจ้าของ (ผูกน้องเข้าสาขาทำได้เฉพาะทีมงาน MB)
async function mine() {
  const p = await currentPartner();
  if (!p) return null;
  return { p, venues: (await getCafe()).venues.filter((v) => v.owner === "partner" && v.partner_id === p.id).map((v) => v.id) };
}
export async function GET(req: Request) {
  const m = await mine();
  if (!m) return NextResponse.json({ ok: false }, { status: 401 });
  const u = new URL(req.url);
  const venue = u.searchParams.get("venue") ?? m.venues[0];
  if (!venue || !m.venues.includes(venue)) return NextResponse.json({ ok: false, error: "ไม่พบสาขาของร้านนี้" }, { status: 404 });
  return NextResponse.json({ ok: true, ...(await staffData(venue, monthOf(u.searchParams.get("month")))) });
}
export async function POST(req: Request) {
  const m = await mine();
  if (!m) return NextResponse.json({ ok: false }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const r = await staffAction(b, m.venues, false, `partner:${m.p.id}`);
  return NextResponse.json(r, { status: r.ok ? 200 : (r as { status?: number }).status ?? 400 });
}
