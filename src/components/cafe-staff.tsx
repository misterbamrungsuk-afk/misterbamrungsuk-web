"use client";

// น้องประจำ Matcha Café · ตารางกะ · ลงเวลา · การันตี — ใช้ทั้งหลังบ้านแอดมิน (canAssign) และพอร์ทัลร้าน
// สีอิงตัวหนังสือของหน้าที่ฝังอยู่ (ใช้ได้ทั้งธีมสว่างแอดมินและธีมมืดพอร์ทัล)
import { useCallback, useEffect, useState } from "react";

type Shift = { id: string; name: string; from: string; to: string };
type Staff = { id: string; mb: string; nick: string; live: boolean };
type Roster = { day: string; shift_id: string; parttime_id: string; nick: string | null };
type Att = { id: string; parttime_id: string; nick: string | null; mb: string; in_at: string; out_at: string | null; in_gps: { dist_m: number | null } | null };
type PayDay = { day: string; minutes: number; out_min: number; base: number; ot_h: number; ot: number; total: number; short: boolean; open: boolean };
type Pay = { parttime_id: string; mb: string; nick: string; days: PayDay[]; minutes: number; total: number };
type Data = { venue: string; month: string; today: string; shifts: Shift[]; guarantee: { hours: number; pay: number; otHourly: number; minStaff: number; excludeOutside: boolean }; staff: Staff[]; roster: Roster[]; payroll: Pay[]; attendance: Att[] };

const LINE = "rgba(128,128,128,.28)";
const SOFT = "rgba(128,128,128,.08)";
const OK = "#2f9a5a", BAD = "#c4384e";
const baht = (n: number) => "฿" + Math.round(n).toLocaleString("en-US");
const hhmm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
const tm = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" });
const WD = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const dayLabel = (d: string) => { const x = new Date(`${d}T12:00:00+07:00`); return `${WD[x.getUTCDay()]} ${x.getUTCDate()}/${x.getUTCMonth() + 1}`; };
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00+07:00`) + n * 86400_000 + 7 * 3600_000).toISOString().slice(0, 10);
const btn = "h-10 px-4 rounded-xl text-[13.5px] font-semibold disabled:opacity-40";

export function CafeStaffPanel({ api, venues, canAssign = false }: { api: string; venues: { id: string; name: string }[]; canAssign?: boolean }) {
  const [venue, setVenue] = useState(venues[0]?.id ?? "");
  const [month, setMonth] = useState("");
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [edit, setEdit] = useState<{ day: string; shift: string; ids: string[] } | null>(null);
  const [addMb, setAddMb] = useState("");
  const [open, setOpen] = useState<string>("");
  const [closeAt, setCloseAt] = useState<Record<string, string>>({});
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(location.origin), []);

  const load = useCallback(() => {
    if (!venue) return;
    setErr("");
    fetch(`${api}?venue=${encodeURIComponent(venue)}${month ? `&month=${month}` : ""}`, { cache: "no-store" }).then((r) => r.json()).then((x) => { if (x?.ok) { setD(x); if (!month) setMonth(x.month); } else setErr(x?.error || "โหลดไม่สำเร็จ"); }).catch(() => setErr("โหลดไม่สำเร็จ"));
  }, [api, venue, month]);
  useEffect(load, [load]);
  const act = async (body: Record<string, unknown>, ok: string) => {
    setMsg(""); setErr("");
    const r = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ venue, ...body }) }).catch(() => null);
    const x = await r?.json().catch(() => null);
    if (x?.ok) { setMsg(ok); load(); return true; }
    setErr(x?.error || "บันทึกไม่สำเร็จ"); return false;
  };
  if (!venues.length) return <p className="m-0 text-[14px] opacity-70">ยังไม่มีสาขา</p>;
  const link = `${origin}/join?cafe=${venue}`;
  const days = d ? Array.from({ length: 14 }, (_, i) => addDay(d.today, i)) : [];
  const csv = () => {
    if (!d) return;
    const rows = [["รหัส", "ชื่อ", "วันที่", "ชั่วโมงลงเวลา", "นาทีนอกร้าน (MB)", "ค่าการันตี", "OT ชม.", "OT", "รวม"]];
    for (const p of d.payroll) for (const x of p.days) rows.push([p.mb, p.nick, x.day, hhmm(x.minutes), String(x.out_min), String(x.base), String(x.ot_h), String(x.ot), String(x.total)]);
    const blob = new Blob(["﻿" + rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `cafe-${venue}-${d.month}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <div className="flex flex-col gap-4" data-cafe-staff>
      {venues.length > 1 && (
        <select value={venue} onChange={(e) => { setVenue(e.target.value); setD(null); }} className="h-10 rounded-xl px-3 bg-transparent text-[14px] max-w-xs" style={{ border: `1px solid ${LINE}` }} aria-label="สาขา">
          {venues.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      )}
      {err && <p role="alert" className="m-0 text-[13px]" style={{ color: BAD }}>{err}</p>}
      {msg && <p role="status" className="m-0 text-[13px]" style={{ color: OK }}>{msg}</p>}
      {!d ? <p className="m-0 text-[14px] opacity-70">กำลังโหลด…</p> : <>
        {/* น้องประจำ */}
        <section className="rounded-2xl flex flex-col gap-2" style={{ padding: 14, border: `1px solid ${LINE}` }}>
          <div className="flex flex-wrap justify-between items-baseline gap-2"><b className="text-[15px]">น้องประจำสาขา ({d.staff.length})</b><span className="text-[12px] opacity-70">ขั้นต่ำ {d.guarantee.minStaff} คน/กะ</span></div>
          <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
            <span className="opacity-70">ลิงก์สมัครน้องประจำ:</span>
            <code className="px-2 py-1 rounded-lg break-all" style={{ background: SOFT }}>{link}</code>
            <button type="button" onClick={() => navigator.clipboard?.writeText(link).then(() => setMsg("คัดลอกลิงก์แล้ว")).catch(() => setErr("คัดลอกไม่ได้ · กดค้างที่ลิงก์เพื่อคัดลอก"))} className="h-8 px-3 rounded-lg text-[12.5px]" style={{ border: `1px solid ${LINE}` }}>คัดลอก</button>
          </div>
          {!d.staff.length ? <p className="m-0 text-[13px] opacity-70">ยังไม่มีน้องประจำ · ส่งลิงก์ด้านบนให้น้องสมัคร (สมัครตามขั้นตอนปกติ + KYC)</p> : (
            <div className="flex flex-wrap gap-1.5">
              {d.staff.map((s) => (
                <span key={s.id} data-staff={s.mb} className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[12.5px]" style={{ border: `1px solid ${LINE}` }}>
                  {s.nick} <span className="opacity-60">{s.mb}</span>{!s.live && <span style={{ color: BAD }}>· ยังไม่เปิดรับงาน</span>}
                  {canAssign && <button type="button" aria-label={`ถอด ${s.nick} ออกจากสาขา`} onClick={() => act({ action: "assign", mb: s.mb, venue: null }, `ถอด ${s.nick} ออกจากสาขาแล้ว`)} className="opacity-60 hover:opacity-100">✕</button>}
                </span>
              ))}
            </div>
          )}
          {canAssign && (
            <form onSubmit={(e) => { e.preventDefault(); if (addMb.trim()) void act({ action: "assign", mb: addMb.trim() }, `ผูก ${addMb.trim().toUpperCase()} เข้าสาขาแล้ว`).then((ok) => ok && setAddMb("")); }} className="flex gap-2 max-w-sm">
              <input value={addMb} onChange={(e) => setAddMb(e.target.value)} placeholder="ผูกน้องที่มีอยู่แล้ว: รหัส MBM-…" aria-label="รหัส Part-Time" className="h-10 flex-1 min-w-0 rounded-xl px-3 bg-transparent text-[14px] outline-none" style={{ border: `1px solid ${LINE}` }} />
              <button type="submit" className={btn} style={{ border: `1px solid ${LINE}` }}>ผูก</button>
            </form>
          )}
        </section>

        {/* ตารางกะ 14 วัน */}
        <section className="rounded-2xl flex flex-col gap-2" style={{ padding: 14, border: `1px solid ${LINE}` }}>
          <b className="text-[15px]">ตารางกะ 14 วัน</b>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] min-w-[520px]">
              <thead><tr className="text-left opacity-70"><th className="font-normal py-1 pr-2">วัน</th>{d.shifts.map((s) => <th key={s.id} className="font-normal py-1 pr-2">{s.name} {s.from}–{s.to}</th>)}</tr></thead>
              <tbody>
                {days.map((day) => (
                  <tr key={day} style={{ borderTop: `1px solid ${LINE}` }}>
                    <td className="py-1.5 pr-2 whitespace-nowrap">{dayLabel(day)}{day === d.today && " (วันนี้)"}</td>
                    {d.shifts.map((s) => {
                      const who = d.roster.filter((r) => r.day === day && r.shift_id === s.id);
                      const low = who.length < d.guarantee.minStaff;
                      return (
                        <td key={s.id} className="py-1.5 pr-2">
                          <button type="button" data-roster-cell={`${day}:${s.id}`} onClick={() => setEdit({ day, shift: s.id, ids: who.map((w) => w.parttime_id) })} className="text-left rounded-lg w-full" style={{ padding: "6px 8px", background: SOFT }}>
                            <b style={{ color: low ? BAD : OK }}>{who.length}/{d.guarantee.minStaff}</b> <span className="opacity-80">{who.map((w) => w.nick).join(", ") || "ยังไม่จัด"}</span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {edit && (
            <div role="dialog" aria-label="จัดคนเข้ากะ" className="rounded-xl flex flex-col gap-2" style={{ padding: 12, border: `1px solid ${LINE}`, background: SOFT }}>
              <b className="text-[14px]">{dayLabel(edit.day)} · {d.shifts.find((s) => s.id === edit.shift)?.name} · เลือก {edit.ids.length} คน</b>
              <div className="flex flex-wrap gap-1.5">
                {d.staff.map((s) => {
                  const on = edit.ids.includes(s.id);
                  return <button key={s.id} type="button" aria-pressed={on} onClick={() => setEdit({ ...edit, ids: on ? edit.ids.filter((x) => x !== s.id) : [...edit.ids, s.id] })} className="h-9 px-3 rounded-full text-[13px]" style={{ border: `1.5px solid ${on ? OK : LINE}`, color: on ? OK : undefined, fontWeight: on ? 600 : 400 }}>{on ? "✓ " : ""}{s.nick}</button>;
                })}
                {!d.staff.length && <span className="text-[13px] opacity-70">ยังไม่มีน้องประจำให้เลือก</span>}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEdit(null)} className={btn} style={{ border: `1px solid ${LINE}` }}>ยกเลิก</button>
                <button type="button" data-roster-save onClick={() => act({ action: "roster", day: edit.day, shift_id: edit.shift, ids: edit.ids }, "บันทึกกะแล้ว").then((ok) => ok && setEdit(null))} className={btn} style={{ background: OK, color: "#fff" }}>บันทึกกะ</button>
              </div>
            </div>
          )}
        </section>

        {/* ลงเวลาวันนี้ */}
        <section className="rounded-2xl flex flex-col gap-2" style={{ padding: 14, border: `1px solid ${LINE}` }}>
          <b className="text-[15px]">ลงเวลาวันนี้</b>
          {!d.attendance.length ? <p className="m-0 text-[13px] opacity-70">ยังไม่มีใครเข้ากะ · น้องกด “เข้ากะ” ในหน้างานของตัวเอง (ต้องอยู่ที่ร้าน)</p> : d.attendance.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 text-[13.5px] pt-1.5" style={{ borderTop: `1px solid ${LINE}` }}>
              <b>{a.nick ?? a.mb}</b><span className="opacity-80">เข้า {tm(a.in_at)}{a.in_gps?.dist_m != null ? ` (ห่างร้าน ${a.in_gps.dist_m} ม.)` : ""} · {a.out_at ? `ออก ${tm(a.out_at)}` : <span style={{ color: OK }}>อยู่ในกะ</span>}</span>
              {!a.out_at && (
                <span className="flex gap-1.5 items-center ml-auto">
                  <input type="time" aria-label="เวลาออกกะ" value={closeAt[a.id] ?? ""} onChange={(e) => setCloseAt({ ...closeAt, [a.id]: e.target.value })} className="h-9 rounded-lg px-2 bg-transparent" style={{ border: `1px solid ${LINE}` }} />
                  <button type="button" disabled={!closeAt[a.id]} onClick={() => act({ action: "close", id: a.id, at: new Date(`${d.today}T${closeAt[a.id]}:00+07:00`).toISOString() }, "ปิดกะให้แล้ว")} className="h-9 px-3 rounded-lg text-[12.5px] disabled:opacity-40" style={{ border: `1px solid ${LINE}` }}>ปิดกะแทน (ลืมกด)</button>
                </span>
              )}
            </div>
          ))}
        </section>

        {/* การันตีรายเดือน */}
        <section className="rounded-2xl flex flex-col gap-2" style={{ padding: 14, border: `1px solid ${LINE}` }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b className="text-[15px]">สรุปการันตี (ร้านจ่ายเอง)</b>
            <span className="flex gap-2">
              <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="เดือน" className="h-10 rounded-xl px-2 bg-transparent" style={{ border: `1px solid ${LINE}` }} />
              <button type="button" onClick={csv} disabled={!d.payroll.length} className={btn} style={{ border: `1px solid ${LINE}` }}>ดาวน์โหลด CSV</button>
            </span>
          </div>
          <p className="m-0 text-[12.5px] opacity-70">ครบ {d.guarantee.hours} ชม./วัน = {baht(d.guarantee.pay)} · ไม่ครบคิดตามสัดส่วน · เกินคิด {baht(d.guarantee.otHourly)}/ชม. เต็ม{d.guarantee.excludeOutside ? " · หักเวลาที่พาลูกค้าออกนอกร้าน (น้องได้รายได้จาก MB แล้ว)" : ""} · กะที่ยังไม่ออกไม่นับ</p>
          {!d.payroll.length ? <p className="m-0 text-[13px] opacity-70">ยังไม่มีการลงเวลาในเดือนนี้</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13.5px] min-w-[480px] tabular-nums" data-payroll>
                <thead><tr className="text-left opacity-70"><th className="font-normal py-1">น้อง</th><th className="font-normal">วัน</th><th className="font-normal">ชั่วโมงที่นับ</th><th className="font-normal">รวมที่ร้านจ่าย</th><th /></tr></thead>
                <tbody>
                  {d.payroll.map((p) => <PayRows key={p.parttime_id} p={p} open={open === p.parttime_id} toggle={() => setOpen(open === p.parttime_id ? "" : p.parttime_id)} />)}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>}
    </div>
  );
}

function PayRows({ p, open, toggle }: { p: Pay; open: boolean; toggle: () => void }) {
  return (
    <>
      <tr style={{ borderTop: `1px solid ${LINE}` }}>
        <td className="py-1.5">{p.nick} <span className="opacity-60 text-[12px]">{p.mb}</span></td>
        <td>{p.days.length}</td><td>{hhmm(p.minutes)}</td><td className="font-semibold">{baht(p.total)}</td>
        <td><button type="button" onClick={toggle} aria-expanded={open} className="text-[12.5px] underline opacity-80">{open ? "ซ่อน" : "รายวัน"}</button></td>
      </tr>
      {open && p.days.map((x) => (
        <tr key={x.day} className="text-[12.5px] opacity-85">
          <td className="py-1 pl-3">{dayLabel(x.day)}</td>
          <td colSpan={2}>{hhmm(x.minutes)}{x.out_min ? ` · นอกร้าน ${hhmm(x.out_min)}` : ""}{x.open ? " · ยังไม่ออกกะ" : ""}{x.short ? " · ไม่ครบ" : ""}</td>
          <td>{baht(x.base)}{x.ot ? ` + OT ${x.ot_h} ชม. ${baht(x.ot)}` : ""}</td><td />
        </tr>
      ))}
    </>
  );
}
