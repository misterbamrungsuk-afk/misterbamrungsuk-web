"use client";

import { useEffect, useState } from "react";

// ลิงก์สมัครของ Matcha Café (/join?cafe=สาขา) — จำรหัสสาขาไว้ในแท็บนี้ แล้วหน้าสมัคร (/join/pay) ส่งไปกับใบสมัคร
// เซิร์ฟเวอร์ตรวจว่ามีสาขานี้จริงก่อนผูก · ไม่มีพารามิเตอร์ = ไม่แสดงอะไร
export function CafeRef() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const c = new URLSearchParams(location.search).get("cafe");
    if (!c || !/^[a-z0-9-]{3,40}$/i.test(c)) return;
    try { sessionStorage.setItem("mb_join_cafe", c.toLowerCase()); } catch {}
    setOn(true);
  }, []);
  if (!on) return null;
  return (
    <div role="status" className="mx-auto max-w-[480px] mt-3 mx-4 rounded-2xl text-[13.5px] text-center" style={{ padding: "10px 14px", background: "rgba(127,214,163,.10)", border: "1px solid rgba(127,214,163,.4)", color: "#c9e4b4" }}>
      🍵 สมัครเป็นน้องประจำ Matcha Café · ใช้ขั้นตอนสมัครเดียวกับทุกคน
    </div>
  );
}
