-- =====================================================================
--  Graphic Studio : ล้างฐานข้อมูลเพื่อเริ่มใหม่ทั้งหมด
--
--  ⚠️ คำเตือน : ไฟล์นี้ลบ "ทุกอย่าง" ของเว็บแบบกู้คืนไม่ได้
--     - บัญชีสมาชิกทุกคน (รวมแอดมิน)
--     - ผลงาน ความคิดเห็น ถูกใจ และข้อความถึงผู้จัดทำทั้งหมด
--
--  ใช้เมื่อไหร่ : ตอนทดลองแล้วอยากล้างให้ว่างเปล่า หรือรัน setup.sql แล้วติดปัญหา
--  วิธีใช้ : SQL Editor > New query > วางไฟล์นี้ > Run
--            แล้วค่อยรัน setup.sql อีกครั้ง
--
--  หมายเหตุ : ไฟล์รูปใน Storage จะยังอยู่ (Supabase ไม่ให้ลบรูปด้วย SQL)
--             ถ้าอยากลบรูปด้วย ไปที่เมนู Storage > เลือกถัง artworks / avatars
--             > ติ๊กเลือกไฟล์ทั้งหมด > Delete
-- =====================================================================

-- ตัวสร้างโปรไฟล์อัตโนมัติ
drop trigger if exists on_auth_user_created on auth.users;

-- กฎของที่เก็บรูป
drop policy if exists artworks_upload on storage.objects;
drop policy if exists artworks_select on storage.objects;
drop policy if exists artworks_delete on storage.objects;
drop policy if exists avatars_upload  on storage.objects;
drop policy if exists avatars_select  on storage.objects;
drop policy if exists avatars_delete  on storage.objects;

-- ตารางและมุมมอง
drop view  if exists public.post_feed;
drop table if exists public.likes    cascade;
drop table if exists public.comments cascade;
drop table if exists public.feedback cascade;
drop table if exists public.posts    cascade;
drop table if exists public.profiles cascade;

-- ฟังก์ชัน
drop function if exists public.handle_new_user();
drop function if exists public.touch_updated_at();
drop function if exists public.check_comment_parent();
drop function if exists public.username_available(text);
drop function if exists public.login_email(text);
drop function if exists public.add_view(bigint);
drop function if exists public.admin_set_banned(uuid, boolean);
drop function if exists public.admin_delete_user(uuid);
drop function if exists public.change_username(text, text);
drop function if exists public.delete_my_account(text);
drop function if exists public.check_my_password(text);
drop function if exists public.is_active_member();
drop function if exists public.is_admin();

-- บัญชีสมาชิกทั้งหมด
delete from auth.users;
