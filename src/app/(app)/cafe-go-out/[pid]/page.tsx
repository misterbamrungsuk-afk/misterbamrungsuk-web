import Link from "next/link";
import { redirect } from "next/navigation";
import { currentCustomer } from "@/lib/customer/auth";
import { getLivePeople } from "@/lib/home/live";
import { outQuote } from "@/lib/cafe/go-out";
import { GoOutForm } from "./form";

export const dynamic = "force-dynamic";
export const metadata = { title: "พาน้องออกนอกร้าน — Mister Bamrungsuk" };

// ลูกค้าสแกน QR จากมือถือน้องประจำ Matcha Café → พาออกนอกร้าน (จองและจ่ายผ่าน MB) · ต้องล็อกอินก่อน
export default async function CafeGoOutPage({ params }: { params: Promise<{ pid: string }> }) {
  const { pid } = await params;
  const me = await currentCustomer();
  if (!me) redirect(`/login?next=${encodeURIComponent(`/cafe-go-out/${pid}`)}`);
  const q = /^r[0-9a-f]{10}$/.test(pid) ? await outQuote(pid).catch(() => null) : null;
  if (!q || !q.enabled) return (
    <div className="flex flex-col items-center text-center gap-3" style={{ padding: "80px 24px" }}>
      <h1 className="m-0 font-semibold text-[20px]">{q ? "ยังไม่เปิดให้พาน้องออกนอกร้านผ่านแอป" : "ไม่พบน้องประจำคาเฟ่คนนี้"}</h1>
      <p className="m-0 text-[14px] text-[#d9c9b4]">สอบถามพนักงานในร้าน หรือเลือกเพื่อนจากหน้าแรก</p>
      <Link href="/" className="mt-2 h-12 px-6 rounded-[14px] bg-[#e8c472] text-[#1b130b] font-semibold grid place-items-center hover:text-[#1b130b]">กลับหน้าแรก</Link>
    </div>
  );
  const person = (await getLivePeople()).find((p) => p.id === pid);
  return <GoOutForm pid={pid} nick={q.nick} img={person?.img ?? ""} venue={`${q.venue.name}${q.venue.area ? ` · ${q.venue.area}` : ""}`} price={q.price} />;
}
