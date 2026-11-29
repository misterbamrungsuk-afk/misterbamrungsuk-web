import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, canAccess, verifySession } from "@/lib/admin-auth";
import { cleanVenue, getCafe, saveCafe, validateCafe } from "@/lib/cafe/settings";
import type { CafeSettings, PerShift } from "@/lib/cafe/shared";

export const runtime = "nodejs";

// ตั้งค่า Matcha Café (หน้า /admin/cafe) — Super admin / การเงิน · มีผลกับการจองใหม่ (งานที่จองแล้วใช้ส่วนแบ่ง ณ ตอนจอง)
async function session() {
  const s = await verifySession((await cookies()).get(ADMIN_COOKIE)?.value);
  return s && canAccess(s.role, "/admin/cafe") ? s : null;
}

export async function GET() {
  if (!(await session())) return NextResponse.json({ ok: false }, { status: 401 });
  return NextResponse.json({ ok: true, data: await getCafe() });
}

export async function PUT(req: Request) {
  const s = await session();
  if (!s) return NextResponse.json({ ok: false }, { status: 401 });
  if (s.role === "cs") return NextResponse.json({ ok: false, error: "แก้ราคาและส่วนแบ่งได้เฉพาะ Super admin / การเงิน" }, { status: 403 });
  const b = (await req.json().catch(() => null)) as Partial<CafeSettings> | null;
  if (!b) return NextResponse.json({ ok: false, error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const n = (v: unknown) => Number(v);
  const ps = (v?: Partial<PerShift>): PerShift => ({ day: n(v?.day), night: n(v?.night) });
  const next: Omit<CafeSettings, "history"> = {
    enabled: !!b.enabled,
    roundBooking: !!b.roundBooking,
    shifts: (b.shifts ?? []).slice(0, 6).map((x) => ({ id: String(x.id ?? "").trim().toLowerCase().slice(0, 20), name: String(x.name ?? "").trim().slice(0, 40), from: String(x.from ?? "").slice(0, 5), to: String(x.to ?? "").slice(0, 5) })),
    guarantee: { hours: n(b.guarantee?.hours), pay: n(b.guarantee?.pay), otHourly: n(b.guarantee?.otHourly), minStaff: n(b.guarantee?.minStaff), excludeOutside: b.guarantee?.excludeOutside !== false },
    hours: { day: { from: n(b.hours?.day?.from), to: n(b.hours?.day?.to) }, night: { from: n(b.hours?.night?.from), to: n(b.hours?.night?.to) } },
    roundHours: n(b.roundHours),
    price3h: ps(b.price3h), extendIn: ps(b.extendIn), outFee: ps(b.outFee), extendOut: ps(b.extendOut),
    ptMode: b.ptMode === "tiers" ? "tiers" : "fixed", ptPct: n(b.ptPct),
    ptTiers: (b.ptTiers ?? []).map((t) => ({ min: n(t.min), max: t.max === null || t.max === undefined || String(t.max) === "" ? null : n(t.max), pct: n(t.pct) })),
    cafePct: { in: n(b.cafePct?.in), out: n(b.cafePct?.out) },
    venues: (b.venues ?? []).slice(0, 50).map(cleanVenue),
  };
  const err = validateCafe(next);
  if (err) return NextResponse.json({ ok: false, error: err }, { status: 400 });
  const pt = next.ptMode === "fixed" ? `${next.ptPct}%` : `ขั้น ${next.ptTiers.map((t) => t.pct).join("/")}%`;
  const note = `${next.enabled ? "เปิด" : "ปิด"} · ${next.price3h.day.toLocaleString("en-US")}/${next.price3h.night.toLocaleString("en-US")} · น้อง ${pt} · ร้าน ${next.cafePct.in}/${next.cafePct.out}% · ${next.venues.length} สาขา`;
  try {
    return NextResponse.json({ ok: true, data: await saveCafe(next, s.email, note) });
  } catch (e) {
    console.error("save cafe failed", e);
    return NextResponse.json({ ok: false, error: "บันทึกไม่สำเร็จ" }, { status: 500 });
  }
}
