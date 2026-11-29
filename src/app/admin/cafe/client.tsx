"use client";

// ระบบ Matcha Café (แอดมิน) — 4 แท็บ: คิวรอบ · ราคาและส่วนแบ่ง · สาขา · รายงาน
// บันทึกแล้วมีผลกับการจองใหม่ทันที · งานที่จองแล้วใช้ส่วนแบ่ง ณ ตอนจอง (snapshot ใน place.cafe)
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, PageHead } from "../admin-nav";
import { SHIFT_ICON, SHIFT_LABEL, cafePtPct, cafeSplit, roundStarts, type CafeSettings, type CafeVenue, type PerShift, type Shift } from "@/lib/cafe/shared";
import type { Tier } from "@/lib/join/earnings-shared";
import type { CafeReport } from "@/lib/cafe";
import { CafeStaffPanel } from "@/components/cafe-staff";

export type QueueRow = { mode: "round" | "out"; id: string; code: string; venue: string; starts_at: string; hours: number; status: string; shift: Shift; pt: string; customer: string; total_satang: number; out_hours: number; out_active: boolean; track: { lat: number; lng: number; at: string } | null };

const inp = "h-10 w-full rounded-lg border border-ink-600 bg-ink-900 px-3 text-[14px] tabular-nums outline-none focus:border-gold-500";
const baht = (n: number) => "฿" + Math.round(n).toLocaleString("en-US");
const sat = (s: number) => baht(s / 100);
const thTime = (iso: string) => new Date(iso).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const hh = (h: number) => String(h % 24).padStart(2, "0") + ":00";
const STATUS: Record<string, [string, string]> = {
  requested: ["รอน้องตอบ", "#9a6b00"], accepted: ["ยืนยันแล้ว", "#2f5f9a"], checked_in: ["อยู่ในรอบ", "#2f7a46"], completed: ["จบแล้ว", "#6b6157"],
  cancel_requested: ["ขอยกเลิก", "#a3283c"], disputed: ["มีข้อพิพาท", "#a3283c"], refunded: ["คืนเงิน", "#6b6157"],
};
const TABS = [["queue", "คิวงาน"], ["staff", "น้องประจำ · กะ · การันตี"], ["money", "ตั้งค่า · ส่วนแบ่ง"], ["venues", "สาขา"], ["report", "รายงาน 30 วัน"]] as const;
type Tab = (typeof TABS)[number][0];

export function CafeAdmin({ initial, partners, queue, report }: { initial: CafeSettings; partners: { id: string; name: string }[]; queue: QueueRow[]; report: CafeReport | null }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("queue");
  const [s, setS] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const up = (f: (x: CafeSettings) => void) => { setS((x) => { const y = structuredClone(x); f(y); return y; }); setDirty(true); setMsg(null); };
  const num = (v: string) => Math.max(0, Math.round(+v || 0));

  const save = async () => {
    setBusy(true); setMsg(null);
    const { history: _h, ...body } = s; // eslint-disable-line @typescript-eslint/no-unused-vars
    const res = await fetch("/api/admin/cafe", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const d = (await res?.json().catch(() => null)) as { ok?: boolean; data?: CafeSettings; error?: string } | null;
    setBusy(false);
    if (d?.ok && d.data) { setS(d.data); setDirty(false); setMsg({ ok: true, t: "บันทึกแล้ว · มีผลกับการจองใหม่" }); router.refresh(); }
    else setMsg({ ok: false, t: d?.error ?? "บันทึกไม่สำเร็จ" });
  };

  const venueName = (id: string) => s.venues.find((v) => v.id === id)?.name ?? id;
  const rounds = roundStarts(s);

  return (
    <>
      <PageHead title="Matcha Café" sub="รอบกลางวัน / กลางคืน · ในร้าน / นอกร้าน · ส่วนแบ่งน้อง / ร้าน / บริษัท"
        right={<button onClick={save} disabled={busy || !dirty} className="btn-crimson h-11 px-5 rounded-xl font-semibold">{busy ? "กำลังบันทึก…" : dirty ? "บันทึก" : "✓ บันทึกแล้ว"}</button>} />
      {msg && <p role="status" className="mb-3 text-sm" style={{ color: msg.ok ? "#2f7a46" : "#a3283c" }}>{msg.t}</p>}

      <Card className="mb-4">
        <button type="button" role="switch" aria-checked={s.enabled} data-cafe-switch onClick={() => up((x) => { x.enabled = !x.enabled; })} className="w-full flex justify-between items-center gap-4 text-left">
          <span><b className="font-semibold">{s.enabled ? "เปิดระบบ Matcha Café แล้ว" : "ยังไม่เปิดระบบ Matcha Café"}</b><span className="block text-xs text-ink-300">เปิด = ลูกค้าสแกน QR พาน้องประจำออกนอกร้านผ่าน MB ได้ · ในร้านร้านเก็บเงินเองผ่าน POS · ต้องมีสาขาที่เปิดอย่างน้อย 1 สาขา</span></span>
          <span className="w-11 h-[26px] rounded-full relative shrink-0" style={{ background: s.enabled ? "#2f7a46" : "rgba(60,40,20,0.18)" }}><span className="absolute top-[3px] w-5 h-5 rounded-full bg-white transition-all" style={{ left: s.enabled ? 21 : 3 }} /></span>
        </button>
      </Card>

      <div className="flex gap-1.5 mb-4 overflow-x-auto" role="tablist">
        {TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="h-10 px-4 rounded-full text-[14px] font-semibold shrink-0" style={{ background: tab === k ? "#1f3d2c" : "rgba(60,40,20,.06)", color: tab === k ? "#f3ead9" : "inherit" }}>{l}</button>)}
      </div>

      {tab === "queue" && (
        <Card>
          <h2 className="font-semibold mb-1">คิวรอบ (12 ชม. ที่ผ่านมา – 3 วันข้างหน้า)</h2>
          <p className="text-xs text-ink-300 mb-3">รอบที่จองได้: {rounds.map((r) => `${SHIFT_ICON[r.shift]} ${hh(r.h)}`).join(" · ")} · คนที่ออกนอกร้านแสดงตำแหน่งล่าสุดที่น้องแชร์</p>
          {!queue.length ? <p className="text-[14px] text-ink-300 m-0">ยังไม่มีการจองคาเฟ่ในช่วงนี้</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px] min-w-[760px]">
                <thead><tr className="text-left text-xs text-ink-300">{["รอบ", "สาขา", "น้อง · ลูกค้า", "สถานะ", "นอกร้าน", "ยอด"].map((h) => <th key={h} className="py-2 pr-3 font-normal">{h}</th>)}</tr></thead>
                <tbody>
                  {queue.map((q) => {
                    const [st, col] = STATUS[q.status] ?? [q.status, "#6b6157"];
                    return (
                      <tr key={q.id} className="border-t border-[var(--al-line)] align-top" data-queue-row>
                        <td className="py-2 pr-3">{q.mode === "out" ? "🚶" : SHIFT_ICON[q.shift]} {thTime(q.starts_at)}<span className="block text-xs text-ink-300">{q.code} · {q.hours} ชม.{q.mode === "out" ? " · พาออกนอกร้าน" : ""}</span></td>
                        <td className="py-2 pr-3">{venueName(q.venue)}</td>
                        <td className="py-2 pr-3">{q.pt}<span className="block text-xs text-ink-300">{q.customer}</span></td>
                        <td className="py-2 pr-3"><span className="font-semibold" style={{ color: col }}>{st}</span></td>
                        <td className="py-2 pr-3">{q.out_active ? <>
                          <b className="text-[#a3283c]">ออกนอกร้าน {q.out_hours} ชม.</b>
                          {q.track ? <a className="block text-xs underline text-[#2f5f9a]" href={`https://www.google.com/maps?q=${q.track.lat},${q.track.lng}`} target="_blank" rel="noreferrer">ตำแหน่งล่าสุด {new Date(q.track.at).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" })} ↗</a>
                            : <span className="block text-xs text-[#a3283c]">น้องยังไม่เปิดแชร์ตำแหน่ง · โทรเช็ก</span>}
                        </> : <span className="text-ink-300">ในร้าน</span>}</td>
                        <td className="py-2 pr-3 tabular-nums">{sat(q.total_satang)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "staff" && (
        <Card>
          <h2 className="font-semibold mb-1">น้องประจำ · ตารางกะ · ลงเวลา · การันตี</h2>
          <p className="text-xs text-ink-300 mb-3">น้องสมัครผ่านลิงก์ของสาขา (หรือผูกรหัสที่มีอยู่) · ร้านจัดกะ · น้องเข้า/ออกกะด้วย GPS ที่ร้าน · ระบบสรุปการันตีให้ร้านจ่ายเอง · ตั้งค่ากะ/การันตีที่แท็บ “ตั้งค่า · ส่วนแบ่ง”</p>
          {s.venues.length ? <CafeStaffPanel api="/api/admin/cafe/staff" venues={s.venues.map((v) => ({ id: v.id, name: v.name }))} canAssign />
            : <p className="m-0 text-[14px] text-ink-300">เพิ่มสาขาก่อนที่แท็บ “สาขา” แล้วกดบันทึก</p>}
        </Card>
      )}

      {tab === "money" && <MoneyTab s={s} up={up} num={num} />}

      {tab === "venues" && <VenuesTab s={s} up={up} partners={partners} />}

      {tab === "report" && (
        <Card>
          <h2 className="font-semibold mb-1">ผลคาเฟ่ 30 วันล่าสุด</h2>
          <p className="text-xs text-ink-300 mb-3">ความจุ = ที่นั่ง × {rounds.length} รอบ/วัน × {report?.days ?? 30} วัน · ยอดเงินนับเฉพาะงานที่จบแล้ว · แบ่งเงินตามส่วนแบ่งจริงของแต่ละงาน</p>
          {!report?.rows.length ? <p className="text-[14px] text-ink-300 m-0">ยังไม่มีสาขา</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px] min-w-[860px] tabular-nums">
                <thead><tr className="text-left text-xs text-ink-300">{["สาขา", "จอง / ความจุ", "อัตราการจอง", "☀️ กลางวัน", "🌙 กลางคืน", "นอกร้าน", "น้อง", "ร้าน", "บริษัท"].map((h) => <th key={h} className="py-2 pr-3 font-normal">{h}</th>)}</tr></thead>
                <tbody>
                  {report.rows.map((r) => (
                    <tr key={r.venue} className="border-t border-[var(--al-line)]" data-report-row>
                      <td className="py-2 pr-3 font-semibold">{r.name}</td>
                      <td className="py-2 pr-3">{r.booked} / {r.capacity.toLocaleString("en-US")}</td>
                      <td className="py-2 pr-3 font-semibold">{r.occupancy}%</td>
                      <td className="py-2 pr-3">{r.day.n} งาน<span className="block text-xs text-ink-300">{sat(r.day.satang)}</span></td>
                      <td className="py-2 pr-3">{r.night.n} งาน<span className="block text-xs text-ink-300">{sat(r.night.satang)}</span></td>
                      <td className="py-2 pr-3">{r.out_cases} งาน<span className="block text-xs text-ink-300">{sat(r.out_satang)}</span></td>
                      <td className="py-2 pr-3">{sat(r.pt_satang)}</td>
                      <td className="py-2 pr-3">{sat(r.cafe_satang)}</td>
                      <td className="py-2 pr-3 font-semibold text-[#2f7a46]">{sat(r.company_satang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      <Card className="mt-4">
        <h2 className="font-semibold mb-2">ประวัติการแก้</h2>
        {s.history.length ? s.history.map((h) => <p key={h.at} className="text-[13px] text-ink-300 m-0 py-1">{thTime(h.at)} · {h.by} · {h.note}</p>)
          : <p className="text-[13px] text-ink-300 m-0">ใช้ค่าเริ่มต้นจากโมเดลการเงินคาเฟ่ (ยังไม่เคยบันทึก)</p>}
      </Card>
    </>
  );
}

function MoneyTab({ s, up, num }: { s: CafeSettings; up: (f: (x: CafeSettings) => void) => void; num: (v: string) => number }) {
  const rowsPS: [keyof Pick<CafeSettings, "price3h" | "extendIn" | "outFee" | "extendOut">, string, string][] = [
    ["price3h", `ค่าบริการต่อรอบ (${s.roundHours} ชม.)`, "ราคาตามเวลาเริ่มรอบ"],
    ["extendIn", "ต่อเวลาในร้าน / ชม.", "ร้านได้ส่วนแบ่ง"],
    ["outFee", "ค่าออกนอกร้าน / ชม.", "บวกเพิ่มจากค่ารอบ · ร้านได้ตาม % นอกร้าน"],
    ["extendOut", "ต่อเวลาหลังออกนอกร้าน / ชม.", "นับเป็นยอดนอกร้าน"],
  ];
  const tier = (i: number, k: keyof Tier, v: string) => up((x) => { (x.ptTiers[i] as Record<string, number | null>)[k] = k === "max" && v.trim() === "" ? null : +v; });
  const pt = cafePtPct(s, 1);
  // ตัวอย่างต่อเคส (เหมือนตารางในโมเดล): อยู่ในร้านครบ / ใน 2 นอก 1 / ใน 1 นอก 2 / นอกร้านตลอด
  const cases = [0, 1, 2, s.roundHours].filter((v, i, a) => a.indexOf(v) === i && v <= s.roundHours);
  const g = s.guarantee;
  return (
    <div className="flex flex-col xl:flex-row gap-4 items-start">
      <div className="flex-1 min-w-0 flex flex-col gap-4 w-full">
        <Card>
          <h2 className="font-semibold mb-1">กะน้องประจำ · การันตี (ร้านจ่ายเอง)</h2>
          <p className="text-xs text-ink-300 mb-3">ระบบคิดชั่วโมงจากเวลาเข้า-ออกกะ แล้วสรุปยอดให้ร้าน · ไม่ผ่านกระเป๋าเงิน MB</p>
          <div className="grid sm:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">การันตี (บาท/วัน)</span><input className={inp} inputMode="numeric" data-g-pay value={g.pay} onChange={(e) => up((x) => { x.guarantee.pay = num(e.target.value); })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">ต้องทำครบ (ชม.)</span><input className={inp} inputMode="decimal" value={g.hours} onChange={(e) => up((x) => { x.guarantee.hours = +e.target.value || 0; })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">เกินเวลา (บาท/ชม.)</span><input className={inp} inputMode="numeric" value={g.otHourly} onChange={(e) => up((x) => { x.guarantee.otHourly = num(e.target.value); })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">ขั้นต่ำ (คน/กะ)</span><input className={inp} inputMode="numeric" value={g.minStaff} onChange={(e) => up((x) => { x.guarantee.minStaff = num(e.target.value); })} /></label>
          </div>
          <label className="flex items-center gap-2 mt-3 text-[13.5px]"><input type="checkbox" checked={g.excludeOutside} onChange={(e) => up((x) => { x.guarantee.excludeOutside = e.target.checked; })} /> ไม่นับชั่วโมงที่พาลูกค้าออกนอกร้าน (น้องได้รายได้จาก MB แล้ว)</label>
          <div className="mt-4 flex flex-col gap-2">
            <span className="text-xs text-ink-300">กะ (เวลาไทย)</span>
            {s.shifts.map((sh, i) => (
              <div key={i} className="grid gap-2 items-center" style={{ gridTemplateColumns: "1.4fr 1fr 1fr 60px" }}>
                <input aria-label="ชื่อกะ" className={inp} value={sh.name} onChange={(e) => up((x) => { x.shifts[i].name = e.target.value; })} />
                <input aria-label="เริ่ม" type="time" className={inp} value={sh.from} onChange={(e) => up((x) => { x.shifts[i].from = e.target.value; })} />
                <input aria-label="จบ" type="time" className={inp} value={sh.to} onChange={(e) => up((x) => { x.shifts[i].to = e.target.value; })} />
                <button type="button" disabled={s.shifts.length <= 1} onClick={() => up((x) => { x.shifts.splice(i, 1); })} className="h-10 text-[13px] text-ink-300 disabled:opacity-40">ลบ</button>
              </div>
            ))}
            <button type="button" disabled={s.shifts.length >= 6} onClick={() => up((x) => { let n = x.shifts.length + 1; while (x.shifts.some((y) => y.id === `s${n}`)) n++; x.shifts.push({ id: `s${n}`, name: `กะ ${n}`, from: "18:00", to: "22:00" }); })} className="self-start h-10 px-4 rounded-xl border border-ink-600 text-[13px]">+ เพิ่มกะ</button>
          </div>
          {s.shifts.some((sh) => { const [a, b] = [sh.from, sh.to].map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))); return ((b - a + 1440) % 1440) / 60 < g.hours; }) && (
            <p className="text-xs mt-2 mb-0" style={{ color: "#a3283c" }}>มีกะที่สั้นกว่า {g.hours} ชม. — น้องจะทำไม่ครบเงื่อนไขการันตีถ้าทำแค่กะเดียว (เช่น กะเช้า 10:00–14:00 = 4 ชม.) ยืนยันกับร้านอีกครั้ง</p>
          )}
        </Card>
        <Card>
          <h2 className="font-semibold mb-1">พาออกนอกร้าน (จองผ่าน MB)</h2>
          <p className="text-[13.5px] m-0">ราคาเหมือนจองน้องปกติ (3/5 ชม. ตามระดับน้อง) · แบ่ง น้อง {s.ptPct}% / ร้าน {s.cafePct.out}% / บริษัท {100 - s.ptPct - s.cafePct.out}% — ปรับที่ “ส่วนแบ่ง” ด้านล่าง</p>
        </Card>
        <Card>
          <button type="button" role="switch" aria-checked={s.roundBooking} onClick={() => up((x) => { x.roundBooking = !x.roundBooking; })} className="w-full flex justify-between items-center gap-4 text-left">
            <span><b className="font-semibold">จองรอบในร้านผ่านแอป (ไม่ใช้ตอนนี้)</b><span className="block text-xs text-ink-300">ปิด = ในร้านร้านเก็บเงินเองผ่าน POS · เปิด = ลูกค้าจองรอบกลางวัน/กลางคืนในแอปและแบ่งเงินตามตารางด้านล่าง</span></span>
            <span className="w-11 h-[26px] rounded-full relative shrink-0" style={{ background: s.roundBooking ? "#2f7a46" : "rgba(60,40,20,0.18)" }}><span className="absolute top-[3px] w-5 h-5 rounded-full bg-white transition-all" style={{ left: s.roundBooking ? 21 : 3 }} /></span>
          </button>
        </Card>
        <Card>
          <h2 className="font-semibold mb-3">ราคารอบในร้าน (ใช้เมื่อเปิดจองรอบผ่านแอป · บาท)</h2>
          <div className="overflow-x-auto">
            <div className="grid gap-2 items-center text-[14px] min-w-[520px]" style={{ gridTemplateColumns: "1.6fr 1fr 1fr" }}>
              <span /><span className="text-xs text-ink-300">☀️ กลางวัน {hh(s.hours.day.from)}–{hh(s.hours.day.to)}</span><span className="text-xs text-ink-300">🌙 กลางคืน {hh(s.hours.night.from)}–{hh(s.hours.night.to)}</span>
              {rowsPS.map(([k, l, sub]) => (
                <Row key={k} label={l} sub={sub}>
                  {(["day", "night"] as const).map((sh) => <input key={sh} aria-label={`${l} ${SHIFT_LABEL[sh]}`} data-price={`${k}.${sh}`} className={inp} inputMode="numeric" value={(s[k] as PerShift)[sh]} onChange={(e) => up((x) => { (x[k] as PerShift)[sh] = num(e.target.value); })} />)}
                </Row>
              ))}
            </div>
          </div>
        </Card>
        <Card className="grid sm:grid-cols-3 gap-3">
          <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">กลางวัน เปิด–ปิด (ชม.)</span><span className="flex gap-2"><input className={inp} inputMode="numeric" value={s.hours.day.from} onChange={(e) => up((x) => { x.hours.day.from = num(e.target.value); })} /><input className={inp} inputMode="numeric" value={s.hours.day.to} onChange={(e) => up((x) => { x.hours.day.to = num(e.target.value); })} /></span></label>
          <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">กลางคืน เปิด–ปิด (เกิน 24 = ข้ามคืน · 29 = ตี 5)</span><span className="flex gap-2"><input className={inp} inputMode="numeric" value={s.hours.night.from} onChange={(e) => up((x) => { x.hours.night.from = num(e.target.value); })} /><input className={inp} inputMode="numeric" value={s.hours.night.to} onChange={(e) => up((x) => { x.hours.night.to = num(e.target.value); })} /></span></label>
          <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">ชั่วโมงต่อรอบ</span><select className={inp} value={s.roundHours} onChange={(e) => up((x) => { x.roundHours = +e.target.value; })}><option value={3}>3 ชม.</option><option value={5}>5 ชม.</option></select></label>
        </Card>
        <Card>
          <h2 className="font-semibold mb-3">ส่วนแบ่ง</h2>
          <div className="flex flex-wrap gap-2 mb-3" role="radiogroup" aria-label="รูปแบบส่วนแบ่งน้อง">
            {([["fixed", "น้องได้ % เดียวทุกงาน"], ["tiers", "น้องได้ตามขั้น (นับงานต่อเดือน)"]] as const).map(([k, l]) => (
              <button key={k} type="button" role="radio" aria-checked={s.ptMode === k} data-pt-mode={k} onClick={() => up((x) => { x.ptMode = k; })} className="h-10 px-4 rounded-full text-[13.5px] font-semibold" style={{ border: `1.5px solid ${s.ptMode === k ? "#1f3d2c" : "rgba(60,40,20,.15)"}`, background: s.ptMode === k ? "#1f3d2c" : "transparent", color: s.ptMode === k ? "#f3ead9" : "inherit" }}>{l}</button>
            ))}
          </div>
          {s.ptMode === "fixed" ? (
            <label className="flex flex-col gap-1 max-w-[240px]"><span className="text-xs text-ink-300">ส่วนแบ่งน้อง (%)</span><input className={inp} inputMode="numeric" data-pt-pct value={s.ptPct} onChange={(e) => up((x) => { x.ptPct = num(e.target.value); })} /></label>
          ) : (
            <>
              <div className="overflow-x-auto">
                <div className="grid gap-2 items-center text-[14px] min-w-[460px]" style={{ gridTemplateColumns: "1fr 1fr 1fr 60px" }}>
                  <span className="text-xs text-ink-300">ตั้งแต่ (งาน)</span><span className="text-xs text-ink-300">ถึง (ว่าง = ไม่จำกัด)</span><span className="text-xs text-ink-300">น้องได้ (%)</span><span />
                  {s.ptTiers.map((t, i) => (
                    <Row key={i}>
                      <input aria-label={`ขั้น ${i + 1} ตั้งแต่`} className={inp} inputMode="numeric" value={t.min} onChange={(e) => tier(i, "min", e.target.value)} />
                      <input aria-label={`ขั้น ${i + 1} ถึง`} className={inp} inputMode="numeric" placeholder="ไม่จำกัด" value={t.max ?? ""} onChange={(e) => tier(i, "max", e.target.value)} />
                      <input aria-label={`ขั้น ${i + 1} ส่วนแบ่ง`} className={inp} inputMode="numeric" value={t.pct} onChange={(e) => tier(i, "pct", e.target.value)} />
                      <button type="button" disabled={s.ptTiers.length <= 1} onClick={() => up((x) => { x.ptTiers.splice(i, 1); })} className="h-10 text-[13px] text-ink-300 disabled:opacity-40">ลบ</button>
                    </Row>
                  ))}
                </div>
              </div>
              <button type="button" disabled={s.ptTiers.length >= 8} onClick={() => up((x) => { const last = x.ptTiers[x.ptTiers.length - 1]; if (last.max === null) last.max = last.min + 9; x.ptTiers.push({ min: last.max + 1, max: null, pct: last.pct }); })} className="mt-3 h-10 px-4 rounded-xl border border-ink-600 text-[13px]">+ เพิ่มขั้น</button>
              <p className="text-xs text-ink-300 mt-2 mb-0">นับงานที่จบในเดือนนี้ของน้องคนนั้น (รวมงานนอกคาเฟ่) · งานที่จองตอนตั้งเป็น % เดียว ใช้ % นั้นจนจบงาน</p>
            </>
          )}
          <div className="grid sm:grid-cols-2 gap-3 mt-4">
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">ร้านได้ (%) ของยอดในร้าน</span><input className={inp} inputMode="numeric" data-cafe-in value={s.cafePct.in} onChange={(e) => up((x) => { x.cafePct.in = num(e.target.value); })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">ร้านได้ (%) ของยอดนอกร้าน</span><input className={inp} inputMode="numeric" value={s.cafePct.out} onChange={(e) => up((x) => { x.cafePct.out = num(e.target.value); })} /></label>
          </div>
          <p className="text-xs text-ink-300 mt-2 mb-0">บริษัทได้ส่วนที่เหลือ · สาขาของบริษัท: ส่วนของร้านเข้าบัญชี “รายได้คาเฟ่” ของบริษัท (แยกในรายงาน) · สาขาพาร์ทเนอร์: เข้ากระเป๋าพาร์ทเนอร์ ถอนผ่านพอร์ทัล</p>
        </Card>
      </div>

      <aside className="w-full xl:w-[400px] shrink-0 flex flex-col gap-3 xl:sticky xl:top-6">
        {(["day", "night"] as const).map((sh) => (
          <Card key={sh}>
            <div className="font-semibold mb-2">{SHIFT_ICON[sh]} ตัวอย่างต่อเคส · {SHIFT_LABEL[sh]} (น้อง {pt}%)</div>
            <table className="w-full text-[13px] tabular-nums" data-split-preview={sh}>
              <thead><tr className="text-left text-xs text-ink-300"><th className="font-normal py-1">ในร้าน/นอก</th><th className="font-normal">ลูกค้าจ่าย</th><th className="font-normal">น้อง</th><th className="font-normal">ร้าน</th><th className="font-normal">บริษัท</th></tr></thead>
              <tbody>
                {cases.map((o) => {
                  const outAmt = s.outFee[sh] * o, sp = cafeSplit(s.price3h[sh], outAmt, pt, s.cafePct);
                  return <tr key={o} className="border-t border-[var(--al-line)]"><td className="py-1.5">{s.roundHours - o}/{o} ชม.</td><td>{baht(sp.total)}</td><td>{baht(sp.pt)}</td><td>{baht(sp.cafe)}</td><td className="font-semibold text-[#2f7a46]">{baht(sp.company)}</td></tr>;
                })}
              </tbody>
            </table>
          </Card>
        ))}
        <p className="text-xs text-ink-300 m-0 px-1">ยังไม่หักต้นทุน ภาษี และค่าธรรมเนียม · การออกนอกร้านเกิดได้เมื่อน้องกดยินยอมเท่านั้น และน้องต้องแชร์ตำแหน่งตลอดช่วงนอกร้าน</p>
      </aside>
    </div>
  );
}

function VenuesTab({ s, up, partners }: { s: CafeSettings; up: (f: (x: CafeSettings) => void) => void; partners: { id: string; name: string }[] }) {
  const set = (i: number, f: (v: CafeVenue) => void) => up((x) => { f(x.venues[i]); });
  const add = () => up((x) => {
    let n = x.venues.length + 1, id = `cafe-${n}`;
    while (x.venues.some((v) => v.id === id)) id = `cafe-${++n}`;
    x.venues.push({ id, name: "Mister Bamrungsuk Matcha Café", area: "", address: "", owner: "own", partner_id: null, partner_name: null, seats: 10, active: false, lat: null, lng: null });
  });
  return (
    <div className="flex flex-col gap-3">
      {!s.venues.length && <Card><p className="m-0 text-[14px] text-ink-300">ยังไม่มีสาขา · เพิ่มสาขาแรกได้เลย (ปิดไว้ก่อนได้จนพร้อมเปิด)</p></Card>}
      {s.venues.map((v, i) => (
        <Card key={v.id}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <b className="font-semibold">{v.name || "สาขาใหม่"} <span className="text-xs text-ink-300 font-normal">· {v.id}</span></b>
            <span className="flex gap-2">
              <button type="button" role="switch" aria-checked={v.active} onClick={() => set(i, (x) => { x.active = !x.active; })} className="h-9 px-3 rounded-full text-[13px] font-semibold" style={{ background: v.active ? "#2f7a46" : "rgba(60,40,20,.08)", color: v.active ? "#fff" : "inherit" }}>{v.active ? "● เปิดรับจอง" : "ปิดอยู่"}</button>
              <button type="button" onClick={() => up((x) => { x.venues.splice(i, 1); })} className="h-9 px-3 rounded-full text-[13px] text-[#a3283c]" style={{ border: "1px solid rgba(163,40,60,.3)" }}>ลบ</button>
            </span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">ชื่อสาขา</span><input className={inp} value={v.name} maxLength={80} onChange={(e) => set(i, (x) => { x.name = e.target.value; })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">ย่าน</span><input className={inp} value={v.area} maxLength={80} placeholder="เช่น ทองหล่อ" onChange={(e) => set(i, (x) => { x.area = e.target.value; })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">ที่นั่งต่อรอบ (น้องพร้อมกัน)</span><input className={inp} inputMode="numeric" value={v.seats} onChange={(e) => set(i, (x) => { x.seats = Math.max(0, Math.round(+e.target.value || 0)); })} /></label>
            <label className="flex flex-col gap-1 sm:col-span-2 lg:col-span-3"><span className="text-xs text-ink-300">ที่อยู่</span><input className={inp} value={v.address} maxLength={200} onChange={(e) => set(i, (x) => { x.address = e.target.value; })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">พิกัด lat</span><input className={inp} inputMode="decimal" value={v.lat ?? ""} onChange={(e) => set(i, (x) => { x.lat = e.target.value === "" ? null : +e.target.value; })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">พิกัด lng</span><input className={inp} inputMode="decimal" value={v.lng ?? ""} onChange={(e) => set(i, (x) => { x.lng = e.target.value === "" ? null : +e.target.value; })} /></label>
            <label className="flex flex-col gap-1"><span className="text-xs text-ink-300">เจ้าของสาขา</span>
              <select className={inp} value={v.owner} onChange={(e) => set(i, (x) => { x.owner = e.target.value === "partner" ? "partner" : "own"; if (x.owner === "own") { x.partner_id = null; x.partner_name = null; } })}>
                <option value="own">บริษัทเปิดเอง</option><option value="partner">ร้านพาร์ทเนอร์</option>
              </select>
            </label>
            {v.owner === "partner" && (
              <label className="flex flex-col gap-1 sm:col-span-2"><span className="text-xs text-ink-300">ร้านพาร์ทเนอร์ (ส่วนแบ่งร้านเข้ากระเป๋านี้)</span>
                <select className={inp} value={v.partner_id ?? ""} onChange={(e) => set(i, (x) => { x.partner_id = e.target.value || null; x.partner_name = partners.find((p) => p.id === e.target.value)?.name ?? null; })}>
                  <option value="">— เลือกพาร์ทเนอร์ —</option>
                  {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
          </div>
        </Card>
      ))}
      <button type="button" onClick={add} data-add-venue className="self-start h-11 px-5 rounded-xl border border-ink-600 text-[14px] font-semibold">+ เพิ่มสาขา</button>
      <p className="text-xs text-ink-300 m-0">แก้สาขาแล้วกด “บันทึก” ด้านบน · ลบสาขาที่มีการจองค้าง = การจองเดิมยังอยู่ แต่จองรอบใหม่ไม่ได้</p>
    </div>
  );
}

function Row({ label, sub, children }: { label?: string; sub?: string; children: React.ReactNode }) {
  return <>{label !== undefined && <span>{label}{sub && <span className="block text-xs text-ink-300">{sub}</span>}</span>}{children}</>;
}
