import Link from "next/link";
import { redirect } from "next/navigation";
import { currentPartner } from "@/lib/partner/auth";
import { getCafe } from "@/lib/cafe/settings";
import { cafeOf, listCafeBookings } from "@/lib/cafe";
import { SHIFT_ICON, cafeSplit } from "@/lib/cafe/shared";
import { CafeStaffPanel } from "@/components/cafe-staff";

export const dynamic = "force-dynamic";

// พอร์ทัลพาร์ทเนอร์ · สาขา Matcha Café ที่ร้านนี้เป็นเจ้าของ — คิวรอบ (วันนี้ + 3 วัน) + ส่วนแบ่งร้านเดือนนี้
// ร้านเห็นเฉพาะชื่อเล่นน้อง/รอบ/สถานะ · ไม่เห็นข้อมูลติดต่อลูกค้า · ส่วนแบ่งเข้ากระเป๋าเงินเมื่องานจบ
const baht = (s: number) => "฿" + Math.round(s / 100).toLocaleString("en-US");
const when = (iso: string) => new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const ST: Record<string, string> = { requested: "รอน้องยืนยัน", accepted: "ยืนยันแล้ว", checked_in: "อยู่ในรอบ", completed: "จบแล้ว", cancel_requested: "ขอยกเลิก", disputed: "รอทีมงานตรวจ" };

export default async function PartnerCafePage() {
  const p = await currentPartner();
  if (!p) redirect("/partner/login");
  const s = await getCafe();
  const mine = s.venues.filter((v) => v.owner === "partner" && v.partner_id === p.id);
  if (!mine.length) return <div className="py-8 text-center text-ink-300 text-[14px]">ร้านนี้ยังไม่มีสาขา Matcha Café · ติดต่อทีมงานเพื่อเปิดสาขา</div>;
  const now = Date.now();
  const monthStart = new Date(new Date(now + 7 * 3600_000).toISOString().slice(0, 7) + "-01T00:00:00+07:00");
  const all = (await Promise.all(mine.map((v) => listCafeBookings({ venue: v.id, since: monthStart, until: new Date(now + 4 * 86400_000) }).catch(() => [])))).flat();
  const queue = all.filter((b) => Date.parse(b.starts_at) > now - 12 * 3600_000 && Object.keys(ST).includes(b.status) && b.status !== "completed").sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const done = all.filter((b) => b.status === "completed");
  const share = done.reduce((t, b) => { const c = cafeOf(b)!; const out = Math.min(c.out_satang, b.price_satang); return t + cafeSplit(b.price_satang - out, out, b.share_pct ?? 0, c.cafe_pct).cafe; }, 0);
  return (
    <div className="py-5 flex flex-col gap-4">
      <div><h1 className="m-0 text-[20px] font-semibold">Matcha Café</h1><p className="m-0 text-[13px] text-ink-300">{mine.map((v) => `${v.name} · ${v.seats} ที่/รอบ`).join(" · ")}</p></div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-ink-600 p-4"><div className="text-xs text-ink-300">ส่วนแบ่งร้านเดือนนี้</div><div className="text-[24px] font-semibold text-gold-300 tabular-nums">{baht(share)}</div><div className="text-xs text-ink-300">{done.length} งานที่จบ · ในร้าน {s.cafePct.in}%</div></div>
        <div className="rounded-2xl border border-ink-600 p-4"><div className="text-xs text-ink-300">พาออกนอกร้านผ่าน MB เดือนนี้</div><div className="text-[24px] font-semibold tabular-nums">{all.filter((b) => cafeOf(b)?.mode === "out" && b.status === "completed").length} งาน</div><div className="text-xs text-ink-300">ร้านได้ {s.cafePct.out}% ของยอดนอกร้าน</div></div>
      </div>
      <section className="rounded-2xl border border-ink-600 p-4 flex flex-col gap-2">
        <h2 className="m-0 text-[16px] font-semibold">งานผ่าน MB (วันนี้ – 3 วันข้างหน้า)</h2>
        {!queue.length ? <p className="m-0 text-[13px] text-ink-300">ยังไม่มีการจอง</p> : queue.map((b) => {
          const c = cafeOf(b)!;
          return (
            <div key={b.id} className="flex items-center justify-between gap-3 border-t border-ink-700 pt-2 text-[14px]" data-cafe-queue>
              <div className="min-w-0"><b className="font-medium">{c.mode === "out" ? "🚶" : SHIFT_ICON[c.shift]} {when(b.starts_at)}</b><div className="text-xs text-ink-300">{b.parttime_nick ?? "น้อง"} · {b.hours + (b.extra_hours ?? 0)} ชม.{mine.length > 1 ? ` · ${c.name}` : ""}{c.out_active ? ` · ออกนอกร้าน ${c.out_hours} ชม.` : ""}</div></div>
              <span className="text-xs shrink-0 text-gold-300">{ST[b.status] ?? b.status}</span>
            </div>
          );
        })}
      </section>
      <section className="rounded-2xl border border-ink-600 p-4 flex flex-col gap-2">
        <h2 className="m-0 text-[16px] font-semibold">น้องประจำ · ตารางกะ · การันตี</h2>
        <CafeStaffPanel api="/api/partner/cafe/staff" venues={mine.map((v) => ({ id: v.id, name: v.name }))} />
      </section>
      <p className="m-0 text-xs text-ink-300">ส่วนแบ่งเข้า <Link href="/partner/portal/wallet" className="text-gold-300 underline">กระเป๋าเงิน</Link> อัตโนมัติเมื่องานจบ · ยอดนอกร้านร้านได้ {s.cafePct.out}% · มีเหตุฉุกเฉินแจ้งทีมงานทันที</p>
    </div>
  );
}
