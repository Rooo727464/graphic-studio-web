-- =====================================================================
--  Graphic Studio : ตั้งค่าฐานข้อมูล Supabase (รันครั้งเดียว)
--  วิธีใช้ : Supabase Dashboard > SQL Editor > New query
--            วางโค้ดทั้งหมดในไฟล์นี้ > กด Run
--  ถ้ารันแล้วอยากเริ่มใหม่ทั้งหมด ให้รันไฟล์ reset.sql ก่อน แล้วค่อยรันไฟล์นี้อีกครั้ง
-- =====================================================================


-- =====================================================================
-- 1) ตารางข้อมูล
-- =====================================================================

-- ---------- โปรไฟล์สมาชิก ----------
-- รหัสผ่านไม่ได้เก็บที่นี่ Supabase Auth เก็บให้แบบเข้ารหัสในระบบของมันเอง
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  username     text not null,                       -- ชื่อบัญชี (ใช้ล็อกอิน ห้ามซ้ำ)
  display_name text not null,                       -- ชื่อที่แสดง (แก้ได้ในหน้าโปรไฟล์)
  bio          text not null default '',
  avatar_url   text,
  avatar_path  text,
  is_admin     boolean not null default false,      -- แอดมิน (ตั้งได้จาก SQL เท่านั้น)
  is_banned    boolean not null default false,      -- ถูกระงับการโพสต์/คอมเมนต์
  created_at   timestamptz not null default now(),
  constraint username_format check (username ~ '^[A-Za-z0-9_ก-๙]{3,20}$'),
  constraint username_reserved check (lower(username) not in ('admin', 'administrator', 'root', 'system', 'แอดมิน')),
  constraint display_name_length check (char_length(display_name) between 1 and 40),
  constraint bio_length check (char_length(bio) <= 300),
  -- รูปโปรไฟล์ต้องอยู่ในโฟลเดอร์ของตัวเองในถัง avatars เท่านั้น
  constraint avatar_in_own_folder check (
    avatar_url is null
    or (avatar_path like id::text || '/%'
        and avatar_url like '%/storage/v1/object/public/avatars/' || avatar_path)
  )
);
-- ห้ามชื่อบัญชีซ้ำ (ไม่สนตัวพิมพ์เล็ก-ใหญ่ เช่น Mint กับ mint ถือว่าซ้ำ)
create unique index profiles_username_unique on public.profiles (lower(username));

-- ---------- ผลงาน ----------
create table public.posts (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title       text not null,
  category    text not null default '',
  image_url   text not null,
  image_path  text not null,                        -- ตำแหน่งไฟล์รูปใน Storage (ใช้ตอนลบ)
  concept     text not null,                        -- แนวคิด
  colors      text not null default '',             -- การใช้สี
  lines       text not null default '',             -- รูปแบบของเส้น
  technique   text not null default '',             -- เทคนิค / โปรแกรม
  other       text not null default '',             -- รายละเอียดอื่น ๆ
  palette     text not null default '',             -- จานสีที่ดึงจากภาพอัตโนมัติ เช่น #6c4cf1,#ff7a59
  views       integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz,
  constraint title_length check (char_length(title) between 1 and 120),
  constraint concept_length check (char_length(concept) between 1 and 3000),
  constraint details_length check (char_length(colors) <= 2000 and char_length(lines) <= 2000
                                   and char_length(technique) <= 1000 and char_length(other) <= 2000),
  constraint palette_format check (palette ~ '^(#[0-9a-f]{6}(,#[0-9a-f]{6}){0,7})?$')
);
create index posts_user_idx on public.posts (user_id);
create index posts_created_idx on public.posts (created_at desc);

-- ---------- ความคิดเห็น (ตอบกลับได้ 1 ชั้นแบบกระทู้) ----------
create table public.comments (
  id         bigint generated always as identity primary key,
  post_id    bigint not null references public.posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  parent_id  bigint references public.comments (id) on delete cascade,   -- null = ความคิดเห็นหลัก
  body       text not null,
  created_at timestamptz not null default now(),
  constraint body_length check (char_length(body) between 1 and 1000)
);
create index comments_post_idx on public.comments (post_id);

-- ---------- ถูกใจ ----------
create table public.likes (
  post_id    bigint not null references public.posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index likes_user_idx on public.likes (user_id);

-- ---------- ข้อความถึงผู้จัดทำ (จากหน้าเกี่ยวกับเรา) ----------
create table public.feedback (
  id         bigint generated always as identity primary key,
  name       text not null default '',
  message    text not null,
  user_id    uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint feedback_name_length check (char_length(name) <= 60),
  constraint feedback_message_length check (char_length(message) between 1 and 1000)
);


-- =====================================================================
-- 2) ฟังก์ชันช่วย
-- =====================================================================

-- เป็นแอดมินไหม
create function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- เป็นสมาชิกที่ไม่ถูกระงับไหม (ใช้ตอนโพสต์ / คอมเมนต์ / กดถูกใจ)
create function public.is_active_member()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and not is_banned);
$$;

-- สร้างโปรไฟล์อัตโนมัติเมื่อมีคนสมัครสมาชิก
create function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  uname text := new.raw_user_meta_data ->> 'username';
begin
  insert into public.profiles (id, username, display_name)
  values (new.id, uname, coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), uname));
  return new;
end;
$$;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ชื่อบัญชีนี้ว่างไหม (ใช้ตอนสมัคร / เปลี่ยนชื่อ)
create function public.username_available(p_username text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.profiles where lower(username) = lower(trim(p_username)));
$$;

-- หาอีเมลระบบของชื่อบัญชี (ใช้ตอนล็อกอินด้วยชื่อบัญชี)
-- อีเมลนี้เป็นอีเมลจำลองที่เว็บสร้างเอง ไม่ใช่อีเมลจริงของใคร
create function public.login_email(p_username text)
returns text language sql stable security definer set search_path = ''
as $$
  select u.email
  from public.profiles p join auth.users u on u.id = p.id
  where lower(p.username) = lower(trim(p_username));
$$;

-- เพิ่มยอดเข้าชม 1 ครั้ง
create function public.add_view(p_post_id bigint)
returns void language sql security definer set search_path = ''
as $$
  update public.posts set views = views + 1 where id = p_post_id;
$$;

-- แก้ผลงานแล้วบันทึกเวลาแก้ไขอัตโนมัติ
create function public.touch_updated_at()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger posts_touch_updated
  before update of title, category, concept, colors, lines, technique, other on public.posts
  for each row execute function public.touch_updated_at();

-- แอดมิน: ระงับ / ยกเลิกระงับสมาชิก
create function public.admin_set_banned(p_user uuid, p_banned boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'เฉพาะแอดมินเท่านั้น';
  end if;
  if p_user = auth.uid() then
    raise exception 'ระงับบัญชีตัวเองไม่ได้';
  end if;
  update public.profiles set is_banned = p_banned where id = p_user and not is_admin;
end;
$$;

-- แอดมิน: ลบบัญชีสมาชิก (ลบแอดมินด้วยกันหรือตัวเองไม่ได้) ผลงาน คอมเมนต์ ถูกใจ จะถูกลบตามไปด้วย
create function public.admin_delete_user(p_user uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'เฉพาะแอดมินเท่านั้น';
  end if;
  if p_user = auth.uid() then
    raise exception 'ลบบัญชีตัวเองจากหน้าแอดมินไม่ได้';
  end if;
  if exists (select 1 from public.profiles where id = p_user and is_admin) then
    raise exception 'ลบบัญชีแอดมินไม่ได้';
  end if;
  delete from auth.users where id = p_user;
end;
$$;

-- ตรวจรหัสผ่านของคนที่ล็อกอินอยู่ (ใช้ภายในฟังก์ชันอื่น)
create function public.check_my_password(p_password text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users
    where id = auth.uid()
      and encrypted_password = extensions.crypt(p_password, encrypted_password)
  );
$$;

-- เปลี่ยนชื่อบัญชี (ต้องใส่รหัสผ่านให้ถูกก่อน)
create function public.change_username(p_new_username text, p_password text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ต้องเข้าสู่ระบบก่อน';
  end if;
  if not public.check_my_password(p_password) then
    raise exception 'รหัสผ่านไม่ถูกต้อง';
  end if;
  if exists (select 1 from public.profiles
             where lower(username) = lower(trim(p_new_username)) and id <> auth.uid()) then
    raise exception 'ชื่อบัญชีนี้มีคนใช้แล้ว';
  end if;
  update public.profiles set username = trim(p_new_username) where id = auth.uid();
end;
$$;

-- ลบบัญชีของตัวเอง (ต้องใส่รหัสผ่าน) ผลงาน คอมเมนต์ ถูกใจ จะถูกลบตามไปด้วย
create function public.delete_my_account(p_password text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'ต้องเข้าสู่ระบบก่อน';
  end if;
  if not public.check_my_password(p_password) then
    raise exception 'รหัสผ่านไม่ถูกต้อง';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

-- ตอบกลับความคิดเห็น: ต้องอยู่ในผลงานเดียวกัน และตอบได้แค่ความคิดเห็นหลัก (ไม่ซ้อนหลายชั้น)
create function public.check_comment_parent()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.comments
    where id = new.parent_id and post_id = new.post_id and parent_id is null
  ) then
    raise exception 'ตอบกลับความคิดเห็นนี้ไม่ได้';
  end if;
  return new;
end;
$$;
create trigger comments_check_parent
  before insert on public.comments
  for each row execute function public.check_comment_parent();


-- =====================================================================
-- 3) มุมมองสำหรับหน้ารวมผลงาน (นับถูกใจ/คอมเมนต์ให้เลย จะได้เรียงยอดนิยมได้)
-- =====================================================================
create view public.post_feed with (security_invoker = on) as
select
  p.id, p.user_id, p.title, p.category, p.image_url, p.concept, p.views, p.created_at,
  pr.username, pr.display_name, pr.avatar_url, pr.is_admin as author_is_admin,
  (select count(*) from public.likes l where l.post_id = p.id)::int    as like_count,
  (select count(*) from public.comments c where c.post_id = p.id)::int as comment_count
from public.posts p
join public.profiles pr on pr.id = p.user_id;


-- =====================================================================
-- 4) สิทธิ์การเข้าถึง
--    anon = คนที่ยังไม่ล็อกอิน, authenticated = สมาชิกที่ล็อกอินแล้ว
-- =====================================================================
revoke all on public.profiles, public.posts, public.comments, public.likes, public.feedback, public.post_feed
  from anon, authenticated;

grant select on public.profiles, public.posts, public.comments, public.likes, public.post_feed to anon, authenticated;
-- โปรไฟล์: แก้ได้เฉพาะช่องเหล่านี้ (ชื่อบัญชี / is_admin / is_banned แก้ตรง ๆ ไม่ได้)
grant update (display_name, bio, avatar_url, avatar_path) on public.profiles to authenticated;
-- (เปลี่ยนชื่อบัญชีต้องผ่านฟังก์ชัน change_username ที่ตรวจรหัสผ่านเท่านั้น)
-- ผลงาน: โพสต์ได้ แก้ได้เฉพาะข้อความ ลบได้
grant insert (title, category, image_url, image_path, concept, colors, lines, technique, other, palette) on public.posts to authenticated;
grant update (title, category, concept, colors, lines, technique, other) on public.posts to authenticated;
grant delete on public.posts to authenticated;
-- ความคิดเห็น / ถูกใจ
grant insert (post_id, parent_id, body) on public.comments to authenticated;
grant delete on public.comments to authenticated;
grant insert (post_id) on public.likes to authenticated;
grant delete on public.likes to authenticated;
-- ข้อความถึงผู้จัดทำ: ใครก็ส่งได้ แต่อ่าน/ลบได้เฉพาะแอดมิน
grant insert (name, message) on public.feedback to anon, authenticated;
grant select, delete on public.feedback to authenticated;

-- ฟังก์ชันที่หน้าเว็บเรียกใช้ได้
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_admin(), public.is_active_member(),
  public.username_available(text), public.login_email(text), public.add_view(bigint)
  to anon, authenticated;
grant execute on function public.admin_set_banned(uuid, boolean), public.admin_delete_user(uuid),
  public.change_username(text, text), public.delete_my_account(text)
  to authenticated;


-- =====================================================================
-- 5) กฎความปลอดภัยระดับแถว (Row Level Security)
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.posts    enable row level security;
alter table public.comments enable row level security;
alter table public.likes    enable row level security;
alter table public.feedback enable row level security;

-- โปรไฟล์
create policy profiles_read on public.profiles for select using (true);
create policy profiles_update_own on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- ผลงาน
create policy posts_read on public.posts for select using (true);
create policy posts_insert on public.posts for insert to authenticated
  with check ((select auth.uid()) = user_id
              and (select public.is_active_member())
              and image_path like (select auth.uid())::text || '/%'
              and image_url like '%/storage/v1/object/public/artworks/' || image_path);
create policy posts_update_own on public.posts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy posts_delete on public.posts for delete to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

-- ความคิดเห็น
create policy comments_read on public.comments for select using (true);
create policy comments_insert on public.comments for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_active_member()));
create policy comments_delete on public.comments for delete to authenticated
  using ((select auth.uid()) = user_id or (select public.is_admin()));

-- ถูกใจ
create policy likes_read on public.likes for select using (true);
create policy likes_insert on public.likes for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_active_member()));
create policy likes_delete on public.likes for delete to authenticated
  using ((select auth.uid()) = user_id);

-- ข้อความถึงผู้จัดทำ
create policy feedback_insert on public.feedback for insert to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));
create policy feedback_admin_read on public.feedback for select to authenticated
  using ((select public.is_admin()));
create policy feedback_admin_delete on public.feedback for delete to authenticated
  using ((select public.is_admin()));


-- =====================================================================
-- 6) ที่เก็บรูป (Storage)
--    artworks = รูปผลงาน, avatars = รูปโปรไฟล์  (ทุกคนเปิดดูรูปได้)
--    แต่ละคนอัปโหลดได้เฉพาะในโฟลเดอร์ที่ชื่อตรงกับ id ของตัวเอง
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('artworks', 'artworks', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('avatars',  'avatars',  true, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy artworks_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'artworks'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select public.is_active_member()));
create policy artworks_select on storage.objects for select to authenticated
  using (bucket_id = 'artworks'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
create policy artworks_delete on storage.objects for delete to authenticated
  using (bucket_id = 'artworks'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));

create policy avatars_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy avatars_select on storage.objects for select to authenticated
  using (bucket_id = 'avatars'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
create policy avatars_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars'
         and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));


-- =====================================================================
-- 7) ตั้งบัญชีแอดมิน
--    ขั้นตอน : สมัครบัญชีผ่านหน้าเว็บให้เรียบร้อยก่อน
--              แล้วค่อยรันคำสั่งด้านล่างนี้แยกอีกครั้ง (เปลี่ยนชื่อได้ถ้าใช้ชื่ออื่น)
--
--   update public.profiles set is_admin = true where lower(username) = lower('Rooo727464');
-- =====================================================================
