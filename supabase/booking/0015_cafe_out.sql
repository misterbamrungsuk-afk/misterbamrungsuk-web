-- 0015 · Matcha Café: คำขอ "ออกนอกร้าน" (src/lib/bookings/changes.ts requestCafeOut) — เพิ่มอย่างเดียว · รันซ้ำได้
-- ข้อมูลคาเฟ่ของการจองเก็บใน bookings.place (jsonb → place.cafe) · ตั้งค่าคาเฟ่เก็บใน Storage applicants/_config/cafe.json
-- ไม่มีตารางใหม่ · ยังไม่รัน = ลูกค้ากด "ขอออกนอกร้าน" แล้วได้ข้อความ "ยังไม่เปิดใช้งาน" (ส่วนอื่นของคาเฟ่ใช้ได้)

alter table public.booking_changes drop constraint if exists booking_changes_kind_check;
alter table public.booking_changes add constraint booking_changes_kind_check
  check (kind in ('reschedule', 'extend', 'cafe_out'));

-- ค้นการจองของสาขาเร็วขึ้น (นับที่นั่งต่อรอบ · คิวหน้าร้าน · รายงาน)
create index if not exists bookings_cafe_idx on public.bookings ((place->'cafe'->>'id'), starts_at) where place ? 'cafe';
