"use client";
/* eslint-disable @next/next/no-img-element */

// การ์ดน้องประจำ Matcha Café (หน้างานของ Part-Time) — แสดงเฉพาะน้องที่ผูกกับสาขา
// · เข้า/ออกกะด้วย GPS ที่ร้าน (ร้านใช้คิดการันตี) · QR "พาออกนอกร้าน" ให้ลูกค้าสแกน → จองและจ่ายผ่าน MB
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";

const GOLD = "#e8c472";
const MINT = "#c9e4b4";
type Info = { staff: { venue: string; name: string; area: string; hasPin: boolean } | null; enabled?: boolean; pid?: string; shifts?: { name: string; from: string; to: string }[]; open?: { in_at: string } | null; minutes_today?: number; guarantee?: { hours: number; pay: number; otHourly: number } };
const hm = (iso: string) => new Date(iso).toLocaleTimeString("th-TH", { timeZone: "Asia/Bangkok", hour: "2-digit", minute: "2-digit" });

export function CafeCard({ mb, t }: { mb: string; t: string | null }) {
  const [d, setD] = useState<Info | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [qr, setQr] = useState("");
  const [showQr, setShowQr] = useState(false);
  const q = `mb=${encodeURIComponent(mb)}${t ? `&t=${encodeURIComponent(t)}` : ""}`;
  const load = useCallback(() => { fetch(`/api/pt/cafe?${q}`, { cache: "no-store" }).then((r) => r.json()).then((x) => x?.ok && setD(x)).catch(() => {}); }, [q]);
  useEffect(load, [load]);
  useEffect(() => {
    if (!showQr || !d?.pid) return;
    QRCode.toDataURL(`${location.origin}/cafe-go-out/${d.pid}`, { margin: 1, width: 520, errorCorrectionLevel: "M" }).then(setQr).catch(() => setQr(""));
  }, [showQr, d?.pid]);
  if (!d?.staff) return null;

  const clock = (action: "in" | "out") => {
    if (!navigator.geolocation) return setMsg({ ok: false, t: "เครื่องนี้ไม่รองรับ GPS" });
    setBusy(true); setMsg(null);
    navigator.geolocation.getCurrentPosition(async (p) => {
      const r = await fetch("/api/pt/cafe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mb, t, action, gps: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy } }) }).catch(() => null);
      const x = await r?.json().catch(() => null);
      setBusy(false);
      setMsg(x?.ok ? { ok: true, t: action === "in" ? "เข้ากะแล้ว" : "ออกกะแล้ว" } : { ok: false, t: x?.error || "ลงเวลาไม่สำเร็จ" });
      load();
    }, () => { setBusy(false); setMsg({ ok: false, t: "เปิดตำแหน่ง (Location) ไม่ได้ · อนุญาตในตั้งค่าเบราว์เซอร์แล้วกดใหม่" }); }, { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 });
  };
  const m = d.minutes_today ?? 0;
  return (
    <section data-cafe-card className="rounded-[20px] flex flex-col gap-2.5" style={{ padding: 14, background: "linear-gradient(135deg,#1f3d2c,#16301f)", border: "1px solid rgba(201,228,180,.35)" }}>
      <div className="flex items-center justify-between gap-2">
        <b className="font-semibold text-[15px]" style={{ color: MINT }}>🍵 น้องประจำ {d.staff.name}</b>
        {d.open ? <span className="text-[12px] font-semibold text-[#7fd6a3]">● อยู่ในกะ ตั้งแต่ {hm(d.open.in_at)}</span> : <span className="text-[12px] text-[#d9e6cf]">ยังไม่เข้ากะ</span>}
      </div>
      <span className="text-[12.5px] font-light text-[#d9e6cf]">
        {d.shifts?.length ? `กะวันนี้: ${d.shifts.map((s) => `${s.name} ${s.from}–${s.to}`).join(" · ")}` : "วันนี้ไม่มีกะที่ร้านจัดไว้"}
        {m > 0 && ` · ลงเวลาแล้ว ${Math.floor(m / 60)} ชม. ${m % 60} นาที`}
        {d.guarantee && ` · การันตี ฿${d.guarantee.pay.toLocaleString("en-US")}/${d.guarantee.hours} ชม. · เกิน ฿${d.guarantee.otHourly}/ชม. (ร้านจ่าย)`}
      </span>
      <div className="grid grid-cols-2 gap-2">
        {d.open
          ? <button type="button" disabled={busy} onClick={() => clock("out")} className="h-11 rounded-xl text-[13.5px] font-semibold disabled:opacity-50" style={{ border: `1px solid ${MINT}`, color: MINT }}>{busy ? "กำลังลงเวลา…" : "ออกกะ"}</button>
          : <button type="button" disabled={busy} onClick={() => clock("in")} className="h-11 rounded-xl text-[13.5px] font-semibold text-[#16301f] disabled:opacity-50" style={{ background: MINT }}>{busy ? "กำลังลงเวลา…" : "เข้ากะ (GPS ที่ร้าน)"}</button>}
        <button type="button" disabled={!d.enabled} onClick={() => setShowQr(!showQr)} aria-expanded={showQr} className="h-11 rounded-xl text-[13.5px] font-semibold text-[#1b130b] disabled:opacity-40" style={{ background: GOLD }}>{showQr ? "ซ่อน QR" : "พาออกนอกร้าน (QR)"}</button>
      </div>
      {msg && <p role="status" className="m-0 text-[12.5px]" style={{ color: msg.ok ? "#7fd6a3" : "#ff8a9a" }}>{msg.t}</p>}
      {!d.enabled && <span className="text-[12px] text-[#d9e6cf]">ระบบพาออกนอกร้านผ่านแอปยังไม่เปิด</span>}
      {showQr && (
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-white" style={{ padding: 14 }}>
          {qr ? <img src={qr} alt="QR พาออกนอกร้าน" className="w-[220px] h-[220px]" /> : <span className="text-[#333] text-[13px]">กำลังสร้าง QR…</span>}
          <span className="text-[12.5px] text-center text-[#333]">ให้ลูกค้าสแกนเพื่อจองและชำระผ่าน Mister Bamrungsuk · ห้ามรับเงินสดออกนอกร้าน</span>
        </div>
      )}
    </section>
  );
}
