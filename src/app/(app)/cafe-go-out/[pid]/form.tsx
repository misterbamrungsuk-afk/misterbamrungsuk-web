"use client";
/* eslint-disable @next/next/no-img-element */

// พาน้องออกนอกร้าน: เลือก 3/5 ชม. (ราคาเหมือนจองปกติ) → ตัดกระเป๋า → รอน้องกดรับ (ยินยอม) → หน้าการจอง
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const GOLD = "#e8c472";
const LN = "rgba(243,234,217,0.07)";
const baht = (n: number) => "฿" + n.toLocaleString("en-US");

export function GoOutForm({ pid, nick, img, venue, price }: { pid: string; nick: string; img: string; venue: string; price: { 3: number; 5: number } }) {
  const router = useRouter();
  const [h, setH] = useState<3 | 5>(3);
  const [note, setNote] = useState("");
  const [safe, setSafe] = useState(false);
  const [wallet, setWallet] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<{ t: string; topup?: boolean } | null>(null);
  useEffect(() => { fetch("/api/wallet", { cache: "no-store" }).then((r) => r.json()).then((d) => setWallet(d?.ok ? d.available : 0)).catch(() => setWallet(0)); }, []);
  const total = price[h];
  const short = wallet != null && wallet < total * 100;
  const go = async () => {
    setBusy(true); setErr(null);
    const r = await fetch("/api/cafe/go-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pid, hours: h, note }) }).catch(() => null);
    const d = await r?.json().catch(() => null);
    setBusy(false);
    if (d?.ok) return router.push(`/order/${d.id}`);
    setErr({ t: d?.error || "ส่งคำขอไม่สำเร็จ กรุณาลองใหม่", topup: r?.status === 402 });
  };
  return (
    <div className="min-h-dvh flex flex-col gap-4 pb-10" style={{ background: "#171211", padding: "18px 18px 40px" }}>
      <h1 className="m-0 font-semibold text-[20px]">พาน้องออกนอกร้าน</h1>
      <div className="flex items-center gap-3 rounded-2xl bg-[#211a18]" style={{ padding: 12, border: `1px solid ${LN}` }}>
        {img ? <img src={img} alt={nick} className="w-[56px] h-[56px] rounded-[14px] object-cover" /> : <span className="w-[56px] h-[56px] rounded-[14px] grid place-items-center text-[24px] bg-[#1f3d2c]" aria-hidden="true">🍵</span>}
        <div className="min-w-0"><div className="font-semibold text-[16px]">{nick}</div><div className="text-[12.5px] font-light text-[#d9c9b4] truncate">น้องประจำ {venue}</div></div>
      </div>
      <div className="grid grid-cols-2 gap-[10px]" role="radiogroup" aria-label="ระยะเวลา">
        {([3, 5] as const).map((x) => (
          <button key={x} type="button" role="radio" aria-checked={h === x} onClick={() => setH(x)} className="rounded-2xl text-center text-[#f3ead9]" style={{ padding: "14px 10px", border: `1.5px solid ${h === x ? GOLD : "rgba(232,196,114,0.14)"}`, background: h === x ? "rgba(232,196,114,0.16)" : "#211a18" }}>
            <span className="block text-[12.5px] font-light text-[#d9c9b4]">{x} ชม.</span><span className="block font-bold text-[22px]" style={{ color: h === x ? GOLD : "#f3ead9" }}>{baht(price[x])}</span>
          </button>
        ))}
      </div>
      <div className="rounded-2xl text-[13px] font-light text-[#d9c9b4] flex flex-col gap-1" style={{ padding: 14, background: "#211a18", border: `1px solid ${LN}` }}>
        <span>• เริ่มนัดทันทีเมื่อน้องกดยินยอม · ไม่ยินยอม/ไม่ตอบใน 30 นาที = คืนเงินเต็ม</span>
        <span>• ระหว่างนัดน้องแชร์ตำแหน่งให้ทีมงานตลอด · มีเหตุฉุกเฉินกด SOS ได้ทุกเมื่อ</span>
        <span>• ต่อเวลาได้ในหน้าการจอง · เงินพักไว้กับเราจนจบนัด</span>
      </div>
      <label className="flex flex-col gap-1.5"><span className="text-[13px] font-light text-[#d9c9b4]">จะไปไหนกัน (ไม่บังคับ)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="เช่น ดูหนังที่ห้างใกล้ ๆ" className="h-12 rounded-[14px] bg-[#211a18] px-[14px] text-[16px] text-[#f3ead9] outline-none placeholder:text-[#b5a596]" style={{ border: `1px solid ${LN}` }} />
      </label>
      <button type="button" onClick={() => setSafe(!safe)} aria-pressed={safe} className="flex gap-3 items-start text-left text-[13px] text-[#d9c9b4]">
        <span className="shrink-0 w-5 h-5 rounded-md grid place-items-center text-[12px] font-bold text-[#1b130b]" style={{ border: `1.5px solid ${GOLD}`, background: safe ? GOLD : "transparent" }}>{safe ? "✓" : ""}</span>
        <span>ฉันรับทราบว่าบริษัทเป็นตัวกลาง น้องเลือกได้ว่าจะไปหรือไม่ และไม่มีบริการทางเพศทุกกรณี</span>
      </button>
      <div className="flex justify-between items-center"><span className="text-[#d9c9b4] text-[14px]">กระเป๋าเงิน {wallet == null ? "…" : baht(Math.floor(wallet / 100))}</span><b className="text-[24px]" style={{ color: GOLD }}>{baht(total)}</b></div>
      {short && <p className="m-0 text-[13px] text-[#ff8a9a]">ยอดในกระเป๋าไม่พอ · <Link href="/wallet?topup=1" className="underline" style={{ color: GOLD }}>เติมเงิน</Link> แล้วกลับมาหน้านี้</p>}
      {err && <p role="alert" className="m-0 text-[13px] text-[#ff8a9a]">{err.t}{err.topup && <> · <Link href="/wallet?topup=1" className="underline" style={{ color: GOLD }}>เติมเงิน</Link></>}</p>}
      <button type="button" data-go-out disabled={busy || !safe || short || wallet == null} onClick={go} className="h-[52px] rounded-full bg-[#e8c472] text-[#1b130b] font-semibold disabled:opacity-40">{busy ? "กำลังส่ง…" : `ส่งคำขอให้${nick} · ${baht(total)}`}</button>
    </div>
  );
}
