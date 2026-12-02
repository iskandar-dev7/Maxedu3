-- MAX EDU Supabase schema setup.
-- Run this in the Supabase SQL Editor. It never uses a service-role/secret key.
-- Google OAuth client credentials and callback URLs are configured in Supabase Auth,
-- not by this database schema.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null default 'student',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists full_name text,
  add column if not exists role text not null default 'student',
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

-- Normalize older profile role columns and constraints before Auth inserts a profile.
alter table public.profiles alter column role drop default;

-- Policies can depend on the role column type, so remove them before changing it.
do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'profiles'
  loop
    execute format('drop policy %I on public.profiles', existing_policy.policyname);
  end loop;
end;
$$;

do $$
declare
  role_constraint record;
begin
  for role_constraint in
    select conname
    from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%role%'
  loop
    execute format('alter table public.profiles drop constraint %I', role_constraint.conname);
  end loop;
end;
$$;

alter table public.profiles alter column role type text using role::text;

update public.profiles
set role = 'student'
where role is null or role not in ('student', 'teacher', 'admin');

alter table public.profiles
  alter column role set default 'student',
  alter column role set not null;

alter table public.profiles
  add constraint profiles_role_check check (role in ('student', 'teacher', 'admin'));

-- A profile must always have a non-empty name, including for Auth users created
-- outside the website.
create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  selected_role text;
begin
  selected_role := coalesce(new.raw_user_meta_data ->> 'role', 'student');
  if selected_role not in ('student', 'teacher') then
    selected_role := 'student';
  end if;

  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      nullif(btrim(concat_ws(
        ' ',
        new.raw_user_meta_data ->> 'given_name',
        new.raw_user_meta_data ->> 'family_name'
      )), ''),
      nullif(btrim(new.email), ''),
      'MAX EDU foydalanuvchisi'
    ),
    selected_role
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

-- Remove legacy profile triggers on auth.users before installing the single
-- trigger used by this schema. Older triggers may point at outdated columns.
do $$
declare
  legacy_trigger record;
begin
  for legacy_trigger in
    select trigger_row.tgname
    from pg_trigger as trigger_row
    join pg_proc as trigger_function on trigger_function.oid = trigger_row.tgfoid
    join pg_namespace as function_schema on function_schema.oid = trigger_function.pronamespace
    where trigger_row.tgrelid = 'auth.users'::regclass
      and not trigger_row.tgisinternal
      and (
        trigger_row.tgname in ('on_auth_user_created', 'on_auth_user_created_profile')
        or (
          function_schema.nspname = 'public'
          and trigger_function.proname in ('handle_new_user', 'handle_new_user_profile')
        )
      )
  loop
    execute format('drop trigger %I on auth.users', legacy_trigger.tgname);
  end loop;
end;
$$;

create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.handle_new_user_profile();
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(btrim(full_name)) > 0),
  phone text,
  course_id uuid not null references public.courses(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  attendance_date date not null default current_date,
  status text not null check (status in ('present', 'late', 'absent')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, attendance_date)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  payment_month date not null check (extract(day from payment_month) = 1),
  amount numeric(12, 2) not null check (amount >= 0),
  status text not null check (status in ('paid', 'unpaid')),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (student_id, payment_month)
);

create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  author_name text not null check (length(btrim(author_name)) between 1 and 80),
  rating smallint not null check (rating between 1 and 5),
  message text not null check (length(btrim(message)) between 10 and 600),
  is_approved boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.courses
  add column if not exists price_uzs integer not null default 300000;

update public.courses
set price_uzs = 300000
where price_uzs <> 300000;

create table if not exists public.course_payment_orders (
  order_token uuid primary key default gen_random_uuid(),
  merchant_prepare_id integer generated always as identity unique,
  course_id uuid not null references public.courses(id) on delete restrict,
  student_name text not null check (length(btrim(student_name)) between 1 and 80),
  phone text not null check (length(btrim(phone)) between 9 and 20),
  amount_uzs integer not null check (amount_uzs > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'cancelled')),
  click_trans_id bigint unique,
  click_paydoc_id bigint,
  prepared_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists students_course_id_idx on public.students(course_id);
create index if not exists attendance_date_idx on public.attendance(attendance_date);
create index if not exists attendance_student_id_idx on public.attendance(student_id);
create index if not exists payments_month_idx on public.payments(payment_month);
create index if not exists payments_student_id_idx on public.payments(student_id);
create index if not exists reviews_approved_created_at_idx
  on public.reviews(created_at desc) where is_approved;
create index if not exists course_payment_orders_status_created_at_idx
  on public.course_payment_orders(status, created_at desc);

-- Normalize the course slugs already present in this project without changing
-- their UUIDs, so existing teacher links remain valid.
update public.courses as old_course
set slug = 'matematika'
where old_course.slug = 'math-base'
  and not exists (select 1 from public.courses where slug = 'matematika');

update public.courses as old_course
set slug = 'ingliz-tili'
where old_course.slug = 'english-base'
  and not exists (select 1 from public.courses where slug = 'ingliz-tili');

update public.courses as old_course
set slug = 'biologiya'
where old_course.slug = 'biology-base'
  and not exists (select 1 from public.courses where slug = 'biologiya');

update public.courses as old_course
set slug = 'rus-tili'
where old_course.slug = 'russian-base'
  and not exists (select 1 from public.courses where slug = 'rus-tili');

update public.courses as old_course
set slug = 'pochemuchka-ru'
where old_course.slug = 'preschool-base'
  and not exists (select 1 from public.courses where slug = 'pochemuchka-ru');

insert into public.courses (
  slug, title, category, category_label, description,
  icon_text, icon_class, sort_order, is_published
) values
  ('matematika', 'Matematika', 'math', 'Aniq fanlar',
   'Mantiqiy fikrlash va masalalarni yechish ko‘nikmalarini rivojlantiring.',
   'π', 'math-icon', 1, true),
  ('ingliz-tili', 'Ingliz tili', 'english', 'Tillar',
   'Ingliz tilida erkin muloqot qilish uchun mustahkam poydevor yarating.',
   'EN', 'english-icon', 2, true),
  ('biologiya', 'Biologiya', 'biology', 'Tabiiy fanlar',
   'Tabiat, tirik organizmlar va inson tanasi haqidagi bilimlaringizni oshiring.',
   '✳', 'biology-icon', 3, true),
  ('rus-tili', 'Rus tili', 'russian', 'Tillar',
   'Rus tilida o‘qish, yozish va kundalik suhbat ko‘nikmalarini o‘rganing.',
   'RU', 'russian-icon', 4, true),
  ('pochemuchka-ru', 'Почемучка', 'preschool', 'Maktabgacha ta’lim · RU',
   'Занятия для любознательных детей на русском языке.',
   '?', 'preschool-icon', 5, true),
  ('pochemuchka-uz', 'Почемучка (o‘zbek)', 'preschool', 'Maktabgacha ta’lim · UZ',
   'Qiziquvchan bolalar uchun o‘zbek tilidagi maktabgacha mashg‘ulotlar.',
   '?', 'preschool-icon', 6, true)
on conflict (slug) do nothing;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles as profile
    where profile.id = auth.uid()
      and profile.role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_admin() to anon;

alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.teachers enable row level security;
alter table public.students enable row level security;
alter table public.attendance enable row level security;
alter table public.payments enable row level security;
alter table public.reviews enable row level security;
alter table public.course_payment_orders enable row level security;

-- Replace existing policies on these app tables so older permissive rules cannot
-- accidentally bypass the admin-only access rules below.
do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('profiles', 'courses', 'teachers', 'students', 'attendance', 'payments', 'reviews', 'course_payment_orders')
  loop
    execute format(
      'drop policy %I on %I.%I',
      existing_policy.policyname,
      existing_policy.schemaname,
      existing_policy.tablename
    );
  end loop;
end;
$$;

drop policy if exists profiles_read_self_or_admin on public.profiles;
create policy profiles_read_self_or_admin
  on public.profiles for select to authenticated
  using (id = auth.uid() or (select public.is_admin()));

drop policy if exists profiles_self_register on public.profiles;
create policy profiles_self_register
  on public.profiles for insert to authenticated
  with check (
    id = auth.uid()
    and role in ('student', 'teacher')
  );

drop policy if exists profiles_admin_manage on public.profiles;
create policy profiles_admin_manage
  on public.profiles for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists courses_read_published_or_admin on public.courses;
create policy courses_read_published_or_admin
  on public.courses for select to anon, authenticated
  using (is_published or (select public.is_admin()));

drop policy if exists courses_admin_manage on public.courses;
create policy courses_admin_manage
  on public.courses for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists teachers_read_active_or_admin on public.teachers;
create policy teachers_read_active_or_admin
  on public.teachers for select to anon, authenticated
  using (
    (is_active and exists (
      select 1 from public.courses
      where courses.id = teachers.course_id and courses.is_published
    ))
    or (select public.is_admin())
  );

drop policy if exists teachers_admin_manage on public.teachers;
create policy teachers_admin_manage
  on public.teachers for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists students_admin_manage on public.students;
create policy students_admin_manage
  on public.students for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists attendance_admin_manage on public.attendance;
create policy attendance_admin_manage
  on public.attendance for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists payments_admin_manage on public.payments;
create policy payments_admin_manage
  on public.payments for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists reviews_read_approved_or_admin on public.reviews;
create policy reviews_read_approved_or_admin
  on public.reviews for select to anon, authenticated
  using (is_approved or (select public.is_admin()));

drop policy if exists reviews_public_submit on public.reviews;
create policy reviews_public_submit
  on public.reviews for insert to anon, authenticated
  with check (not is_approved);

drop policy if exists reviews_admin_manage on public.reviews;
create policy reviews_admin_manage
  on public.reviews for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select on public.courses, public.teachers to anon, authenticated;
revoke all on public.reviews from public, anon;
grant select, insert on public.reviews to anon;
grant select on public.reviews to authenticated;
revoke all on public.course_payment_orders from public, anon, authenticated;
grant all on public.course_payment_orders to service_role;
grant usage, select on sequence public.course_payment_orders_merchant_prepare_id_seq to service_role;
grant select, insert, update, delete on
  public.profiles, public.courses, public.teachers,
  public.students, public.attendance, public.payments, public.reviews
to authenticated;
revoke all on public.students, public.attendance, public.payments from anon;

-- After creating the Auth user, ensure its public.profiles row has role = 'admin'.
-- In the SQL Editor, replace the email below and run:
-- insert into public.profiles (id, full_name, role)
-- select id, coalesce(raw_user_meta_data ->> 'full_name', email), 'admin'
-- from auth.users
-- where email = 'YOUR_ADMIN_EMAIL'
-- on conflict (id) do update set role = 'admin', updated_at = now();

select exists (
  select 1
  from pg_trigger as trigger_row
  join pg_proc as trigger_function on trigger_function.oid = trigger_row.tgfoid
  where trigger_row.tgrelid = 'auth.users'::regclass
    and trigger_row.tgname = 'on_auth_user_created_profile'
    and trigger_function.proname = 'handle_new_user_profile'
    and not trigger_row.tgisinternal
) as auth_profile_trigger_installed;
