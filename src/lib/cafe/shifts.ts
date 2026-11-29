import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { extraOf, getByMb, listApplicants, saveProfile, type Applicant } from "@/lib/join/store";
import { getCafe } from "./settings";
import { cafeOf, listCafeBookings } from "./index";
import { dayPay, type CafeVenue } from "./shared";

// น้องประจำ Matcha Café: ตารางกะ (ร้าน/แอดมินจัด) + ลงเวลาเข้า-ออกกะด้วย GPS ที่ร้าน + สรุปการันตีรายวันให้ร้านจ่ายเอง
// ตาราง supabase/booking/0016_cafe_shifts.sql · โหมดสาธิตเก็บในหน่วยความจำ
// ค่าแรง: ไม่ผ่านกระเป๋าเงินของระบบ (ร้านจ่ายเองนอกระบบ) — ระบบแค่คิดชั่วโมง/ยอดให้
export type Roster = { id: string; venue: string; day: string; shift_id: string; parttime_id: string; mb: string; nick: string | null; created_at: string };
export type Attend = { id: string; venue: string; parttime_id: string; mb: string; nick: string | null; in_at: string; out_at: string | null; in_gps: Gps | null; out_gps: Gps | null; out_by: string | null; created_at: string };
type Gps = { lat: number; lng: number; accuracy: number | null; dist_m: number | null };
export class ShiftError extends Error {}
export const CLOCK_RADIUS_M = 300;

const isDemo = !process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY;
let sb: SupabaseClient | null = null;
const db = () => (sb ??= createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } }));
const g = globalThis as unknown as { __mbCafeShift?: { roster: Roster[]; att: Attend[] } };
const demo = (g.__mbCafeShift ??= { roster: [], att: [] });
const now = () => new Date().toISOString();
const TH = 7 * 3600_000;
/** วันที่เวลาไทย YYYY-MM-DD */
export const thDay = (ms: number) => new Date(ms + TH).toISOString().slice(0, 10);
const notReady = (e: unknown) => /cafe_roster|cafe_attendance|relation .* does not exist|schema cache/i.test(String((e as { message?: string })?.message ?? ""));
const READY = "ระบบกะคาเฟ่ยังไม่เปิดใช้งาน (ต้องรัน 0016_cafe_shifts.sql) · ติดต่อทีมงาน";

// ── น้องประจำสาขา ──
export type Staff = { id: string; mb: string; nick: string; live: boolean };
export async function staffOf(venue: string): Promise<Staff[]> {
  return (await listApplicants()).filter((a) => extraOf(a).cafe_id === venue)
    .map((a) => ({ id: a.id, mb: a.mb_code, nick: a.nickname || a.first_name, live: !!extraOf(a).listed && !extraOf(a).inactive }))
    .sort((a, b) => a.mb.localeCompare(b.mb));
}
/** ผูก/ถอดน้องออกจากสาขา (แอดมิน) · venue null = ถอด */
export async function setStaff(mb: string, venue: string | null): Promise<Applicant> {
  const a = await getByMb(mb.trim().toUpperCase());
  if (!a) throw new ShiftError("ไม่พบรหัส Part-Time นี้");
  if (venue && !(await getCafe()).venues.some((v) => v.id === venue)) throw new ShiftError("ไม่พบสาขา");
  await saveProfile(a.id, { cafe_id: venue });
  return a;
}
export async function venueOf(a: Applicant): Promise<CafeVenue | null> {
  const id = extraOf(a).cafe_id;
  return id ? (await getCafe()).venues.find((v) => v.id === id) ?? null : null;
}

// ── ตารางกะ ──
export async function listRoster(venue: string, fromDay: string, toDay: string): Promise<Roster[]> {
  if (isDemo) return demo.roster.filter((r) => r.venue === venue && r.day >= fromDay && r.day <= toDay);
  const { data, error } = await db().from("cafe_roster").select().eq("venue", venue).gte("day", fromDay).lte("day", toDay).order("day");
  if (error) { if (notReady(error)) return []; throw error; }
  return (data ?? []) as Roster[];
}
/** จัดคนเข้ากะของวันนั้นใหม่ทั้งชุด (แทนของเดิม) — เฉพาะน้องประจำสาขานี้ */
export async function setRoster(venue: string, day: string, shift_id: string, ids: string[]): Promise<Roster[]> {
  const s = await getCafe();
  if (!s.venues.some((v) => v.id === venue)) throw new ShiftError("ไม่พบสาขา");
  if (!s.shifts.some((x) => x.id === shift_id)) throw new ShiftError("ไม่พบกะนี้");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new ShiftError("วันที่ไม่ถูกต้อง");
  const staff = await staffOf(venue);
  const pick = staff.filter((x) => ids.includes(x.id));
  const rows: Roster[] = pick.map((x) => ({ id: crypto.randomUUID(), venue, day, shift_id, parttime_id: x.id, mb: x.mb, nick: x.nick, created_at: now() }));
  if (isDemo) {
    demo.roster = demo.roster.filter((r) => !(r.venue === venue && r.day === day && r.shift_id === shift_id)).concat(rows);
    return rows;
  }
  const del = await db().from("cafe_roster").delete().eq("venue", venue).eq("day", day).eq("shift_id", shift_id);
  if (del.error) { if (notReady(del.error)) throw new ShiftError(READY); throw del.error; }
  if (rows.length) { const { error } = await db().from("cafe_roster").insert(rows); if (error) throw error; }
  return rows;
}

// ── ลงเวลา ──
async function openOf(parttime_id: string): Promise<Attend | null> {
  if (isDemo) return demo.att.find((x) => x.parttime_id === parttime_id && !x.out_at) ?? null;
  const { data, error } = await db().from("cafe_attendance").select().eq("parttime_id", parttime_id).is("out_at", null).maybeSingle();
  if (error) { if (notReady(error)) return null; throw error; }
  return (data as Attend) ?? null;
}
export const openShift = openOf;
const R = 6371000, rad = (d: number) => d * Math.PI / 180;
const meters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const x = rad(b.lng - a.lng) * Math.cos(rad((a.lat + b.lat) / 2)), y = rad(b.lat - a.lat);
  return Math.round(Math.sqrt(x * x + y * y) * R);
};
function gpsAt(v: CafeVenue, p: { lat?: unknown; lng?: unknown; accuracy?: unknown } | undefined): Gps {
  const lat = Number(p?.lat), lng = Number(p?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new ShiftError("เปิดตำแหน่ง (GPS) ก่อนลงเวลา");
  const acc = Number(p?.accuracy);
  const dist = v.lat != null && v.lng != null ? meters({ lat, lng }, { lat: v.lat, lng: v.lng }) : null;
  if (dist != null && dist > CLOCK_RADIUS_M + Math.min(Number.isFinite(acc) ? acc : 0, 200)) throw new ShiftError(`ต้องอยู่ที่ร้านเพื่อลงเวลา (ห่างร้าน ${dist.toLocaleString("th-TH")} ม.)`);
  return { lat: Math.round(lat * 1e5) / 1e5, lng: Math.round(lng * 1e5) / 1e5, accuracy: Number.isFinite(acc) ? Math.round(acc) : null, dist_m: dist };
}
export async function clockIn(a: Applicant, p?: { lat?: unknown; lng?: unknown; accuracy?: unknown }): Promise<Attend> {
  const v = await venueOf(a);
  if (!v) throw new ShiftError("คุณยังไม่ได้เป็นน้องประจำสาขาคาเฟ่");
  if (await openOf(a.id)) throw new ShiftError("เข้ากะอยู่แล้ว · กดออกกะก่อน");
  const row: Attend = { id: crypto.randomUUID(), venue: v.id, parttime_id: a.id, mb: a.mb_code, nick: a.nickname || a.first_name, in_at: now(), out_at: null, in_gps: gpsAt(v, p), out_gps: null, out_by: null, created_at: now() };
  if (isDemo) { demo.att.push(row); return row; }
  const { data, error } = await db().from("cafe_attendance").insert(row).select().single();
  if (error?.code === "23505") throw new ShiftError("เข้ากะอยู่แล้ว · กดออกกะก่อน");
  if (error) { if (notReady(error)) throw new ShiftError(READY); throw error; }
  return data as Attend;
}
export async function clockOut(a: Applicant, p?: { lat?: unknown; lng?: unknown; accuracy?: unknown }): Promise<Attend> {
  const cur = await openOf(a.id);
  if (!cur) throw new ShiftError("ยังไม่ได้เข้ากะ");
  const v = (await getCafe()).venues.find((x) => x.id === cur.venue);
  // ออกกะ: บันทึกตำแหน่งไว้เป็นหลักฐาน แต่ไม่บังคับอยู่ที่ร้าน (เช่น ลืมกดแล้วออกไปแล้ว)
  let gps: Gps | null = null;
  try { gps = v ? gpsAt({ ...v, lat: null, lng: null }, p) : null; if (gps && v?.lat != null && v.lng != null) gps.dist_m = meters(gps, { lat: v.lat, lng: v.lng }); } catch { gps = null; }
  return closeShift(cur.id, now(), `parttime:${a.id}`, gps);
}
/** ปิดกะ (น้องกดออก หรือแอดมิน/ร้านแก้เวลาออกให้) */
export async function closeShift(id: string, at: string, by: string, gps: Gps | null = null): Promise<Attend> {
  if (isDemo) {
    const r = demo.att.find((x) => x.id === id);
    if (!r) throw new ShiftError("ไม่พบรายการลงเวลา");
    if (Date.parse(at) <= Date.parse(r.in_at)) throw new ShiftError("เวลาออกต้องหลังเวลาเข้า");
    return Object.assign(r, { out_at: at, out_gps: gps, out_by: by });
  }
  const { data: cur } = await db().from("cafe_attendance").select("in_at").eq("id", id).maybeSingle();
  if (!cur) throw new ShiftError("ไม่พบรายการลงเวลา");
  if (Date.parse(at) <= Date.parse(cur.in_at as string)) throw new ShiftError("เวลาออกต้องหลังเวลาเข้า");
  const { data, error } = await db().from("cafe_attendance").update({ out_at: at, out_gps: gps, out_by: by }).eq("id", id).select().single();
  if (error) throw error;
  return data as Attend;
}
export async function listAttendance(venue: string, from: Date, to: Date): Promise<Attend[]> {
  if (isDemo) return demo.att.filter((x) => x.venue === venue && Date.parse(x.in_at) >= +from && Date.parse(x.in_at) < +to);
  const { data, error } = await db().from("cafe_attendance").select().eq("venue", venue).gte("in_at", from.toISOString()).lt("in_at", to.toISOString()).order("in_at");
  if (error) { if (notReady(error)) return []; throw error; }
  return (data ?? []) as Attend[];
}

// ── สรุปการันตีรายเดือน ──
export type PayRow = { parttime_id: string; mb: string; nick: string; days: { day: string; minutes: number; out_min: number; base: number; ot_h: number; ot: number; total: number; short: boolean; open: boolean }[]; minutes: number; total: number };
/** month = "YYYY-MM" (เวลาไทย) · ชั่วโมงที่พาลูกค้าออกนอกร้านผ่าน MB หักออก (ตั้งค่าได้) เพราะน้องได้รายได้จาก MB แล้ว */
export async function payroll(venue: string, month: string): Promise<{ month: string; rows: PayRow[] }> {
  const s = await getCafe();
  const from = new Date(`${month}-01T00:00:00+07:00`);
  const to = new Date(from); to.setUTCMonth(to.getUTCMonth() + 1);
  const [att, outs] = await Promise.all([listAttendance(venue, from, to), listCafeBookings({ venue, since: new Date(+from - 86400_000), until: to }).catch(() => [])]);
  const outOf = (pt: string) => outs.filter((b) => b.parttime_id === pt && cafeOf(b)?.mode === "out" && ["checked_in", "completed", "disputed"].includes(b.status))
    .map((b) => { const st = Date.parse(b.checked_in_at ?? b.starts_at); return [st, b.completed_at ? Date.parse(b.completed_at) : st + (b.hours + (b.extra_hours ?? 0)) * 3600_000] as const; });
  const by = new Map<string, PayRow>();
  for (const x of att) {
    const row = by.get(x.parttime_id) ?? { parttime_id: x.parttime_id, mb: x.mb, nick: x.nick ?? x.mb, days: [], minutes: 0, total: 0 };
    by.set(x.parttime_id, row);
    const day = thDay(Date.parse(x.in_at));
    let d = row.days.find((y) => y.day === day);
    if (!d) { d = { day, minutes: 0, out_min: 0, base: 0, ot_h: 0, ot: 0, total: 0, short: false, open: false }; row.days.push(d); }
    if (!x.out_at) { d.open = true; continue; }
    const a = Date.parse(x.in_at), b = Date.parse(x.out_at);
    const overlap = outOf(x.parttime_id).reduce((t, [s1, e1]) => t + Math.max(0, Math.min(b, e1) - Math.max(a, s1)), 0);
    d.minutes += Math.round((b - a) / 60000);
    d.out_min += Math.round(overlap / 60000);
  }
  for (const row of by.values()) {
    row.days.sort((a, b) => a.day.localeCompare(b.day));
    for (const d of row.days) {
      const worked = Math.max(0, d.minutes - (s.guarantee.excludeOutside ? d.out_min : 0));
      Object.assign(d, (({ base, otH, ot, total, short }) => ({ base, ot_h: otH, ot, total, short }))(dayPay(s.guarantee, worked)));
      row.minutes += worked; row.total += d.total;
    }
  }
  return { month, rows: [...by.values()].sort((a, b) => a.mb.localeCompare(b.mb)) };
}
