-- 0016 · Matcha Café: ตารางกะน้องประจำร้าน + ลงเวลาเข้า-ออกกะ (src/lib/cafe/shifts.ts) — เพิ่มอย่างเดียว · รันซ้ำได้
-- ค่าแรงการันตีร้านจ่ายเองนอกระบบ · ตารางนี้ใช้คิดชั่วโมง/ยอดให้ร้าน · ยังไม่รัน = หน้ากะขึ้นว่า "ยังไม่เปิดใช้งาน" (ส่วนอื่นไม่พัง)

create table if not exists public.cafe_roster (
  id uuid primary key default gen_random_uuid(),
  venue text not null,
  day date not null,
  shift_id text not null,
  parttime_id uuid not null,
  mb text not null,
  nick text,
  created_at timestamptz not null default now(),
  unique (venue, day, shift_id, parttime_id)
);
create index if not exists cafe_roster_venue_day on public.cafe_roster (venue, day);

create table if not exists public.cafe_attendance (
  id uuid primary key default gen_random_uuid(),
  venue text not null,
  parttime_id uuid not null,
  mb text not null,
  nick text,
  in_at timestamptz not null,
  out_at timestamptz,
  in_gps jsonb,
  out_gps jsonb,
  out_by text,
  created_at timestamptz not null default now()
);
create index if not exists cafe_attendance_venue_in on public.cafe_attendance (venue, in_at);
-- เข้ากะซ้อนไม่ได้ (กะที่ยังไม่ออกได้คนละ 1)
create unique index if not exists cafe_attendance_one_open on public.cafe_attendance (parttime_id) where out_at is null;

alter table public.cafe_roster enable row level security;
alter table public.cafe_attendance enable row level security;
