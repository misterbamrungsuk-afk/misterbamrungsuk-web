import "server-only";
import { getCafe } from "./settings";
import { ShiftError, closeShift, listAttendance, listRoster, payroll, setRoster, setStaff, staffOf, thDay } from "./shifts";

// ข้อมูล/คำสั่งหน้า "น้องประจำ · กะ · การันตี" — ใช้ร่วมกันระหว่างแอดมิน (/api/admin/cafe/staff) และพอร์ทัลร้าน (/api/partner/cafe/staff)
// venues = สาขาที่ผู้เรียกจัดการได้ · canAssign = ผูก/ถอดน้องเข้าสาขาได้ (แอดมินเท่านั้น)
export async function staffData(venue: string, month: string) {
  const s = await getCafe();
  const today = thDay(Date.now());
  const end = thDay(Date.now() + 13 * 86400_000);
  const from = new Date(`${today}T00:00:00+07:00`);
  const [staff, roster, pay, todayAtt] = await Promise.all([
    staffOf(venue), listRoster(venue, today, end), payroll(venue, month), listAttendance(venue, from, new Date(+from + 86400_000)),
  ]);
  return { venue, month, today, shifts: s.shifts, guarantee: s.guarantee, staff, roster, payroll: pay.rows, attendance: todayAtt };
}

export async function staffAction(b: Record<string, unknown>, venues: string[], canAssign: boolean, by: string) {
  const venue = String(b.venue ?? "");
  const action = String(b.action ?? "");
  try {
    if (action === "assign") {
      if (!canAssign) return { ok: false, error: "ผูกน้องเข้าสาขาได้เฉพาะทีมงาน MB", status: 403 };
      const to = b.venue === null || b.venue === "" ? null : venue;
      if (to && !venues.includes(to)) return { ok: false, error: "ไม่พบสาขา", status: 404 };
      const a = await setStaff(String(b.mb ?? ""), to);
      return { ok: true, mb: a.mb_code };
    }
    if (!venues.includes(venue)) return { ok: false, error: "ไม่มีสิทธิ์จัดการสาขานี้", status: 403 };
    if (action === "roster") {
      const ids = Array.isArray(b.ids) ? b.ids.map(String).slice(0, 100) : [];
      const rows = await setRoster(venue, String(b.day ?? ""), String(b.shift_id ?? ""), ids);
      return { ok: true, count: rows.length };
    }
    if (action === "close") {
      const at = String(b.at ?? "");
      if (!Number.isFinite(Date.parse(at))) return { ok: false, error: "เวลาออกไม่ถูกต้อง", status: 400 };
      const att = (await listAttendance(venue, new Date(Date.now() - 40 * 86400_000), new Date(Date.now() + 86400_000))).find((x) => x.id === String(b.id ?? ""));
      if (!att) return { ok: false, error: "ไม่พบรายการลงเวลาของสาขานี้", status: 404 };
      const r = await closeShift(att.id, new Date(at).toISOString(), by);
      return { ok: true, attendance: r };
    }
    return { ok: false, error: "คำสั่งไม่ถูกต้อง", status: 400 };
  } catch (e) {
    if (e instanceof ShiftError) return { ok: false, error: e.message, status: 400 };
    throw e;
  }
}
export const monthOf = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}$/.test(v) ? v : thDay(Date.now()).slice(0, 7));
