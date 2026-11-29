import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, canAccess, verifySession } from "@/lib/admin-auth";
import { getCafe } from "@/lib/cafe/settings";
import { monthOf, staffAction, staffData } from "@/lib/cafe/staff-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// แอดมิน: น้องประจำสาขา · ตารางกะ 14 วัน · ลงเวลาวันนี้ · สรุปการันตีรายเดือน (ทุกสาขา)
async function session() {
  const s = await verifySession((await cookies()).get(ADMIN_COOKIE)?.value);
  return s && canAccess(s.role, "/admin/cafe") ? s : null;
}
export async function GET(req: Request) {
  if (!(await session())) return NextResponse.json({ ok: false }, { status: 401 });
  const u = new URL(req.url);
  const venues = (await getCafe()).venues.map((v) => v.id);
  const venue = u.searchParams.get("venue") ?? venues[0];
  if (!venue || !venues.includes(venue)) return NextResponse.json({ ok: false, error: "ไม่พบสาขา" }, { status: 404 });
  return NextResponse.json({ ok: true, ...(await staffData(venue, monthOf(u.searchParams.get("month")))) });
}
export async function POST(req: Request) {
  const s = await session();
  if (!s) return NextResponse.json({ ok: false }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const r = await staffAction(b, (await getCafe()).venues.map((v) => v.id), true, `admin:${s.email}`);
  return NextResponse.json(r, { status: r.ok ? 200 : (r as { status?: number }).status ?? 400 });
}
