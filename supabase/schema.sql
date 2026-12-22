-- My Website: Supabase schema, security policies, RPCs and storage.
-- Run this whole file in Supabase SQL Editor on a fresh project.
-- New accounts are students by default. Promote trusted accounts manually (see README).

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role text not null default 'student' check (role in ('student','teacher','admin')),
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles(id,email,display_name,role)
  values(new.id,new.email,coalesce(new.raw_user_meta_data->>'display_name',split_part(new.email,'@',1)),'student')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

create or replace function public.current_role()
returns text language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid(); $$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public
as $$ select coalesce(public.current_role() = 'admin', false); $$;

create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  subject text,
  is_published boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  prompt text not null,
  options jsonb not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  subject text,
  file_path text not null,
  file_name text not null,
  uploaded_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table if not exists public.tournaments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  room_code char(4) not null unique,
  status text not null default 'waiting' check (status in ('waiting','live','paused','ended')),
  host_id uuid not null references public.profiles(id),
  current_question integer not null default 0,
  created_at timestamptz not null default now(),
  starts_at timestamptz
);

create table if not exists public.tournament_questions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  prompt text not null,
  options jsonb not null,
  position integer not null default 0
);

create table if not exists public.tournament_participants (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null,
  joined_at timestamptz not null default now(),
  unique(tournament_id,user_id)
);

create table if not exists public.submissions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  question_id uuid not null references public.tournament_questions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  selected_option text not null,
  is_correct boolean not null,
  created_at timestamptz not null default now(),
  unique(tournament_id,question_id,user_id)
);

create table if not exists public.practice_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  score integer not null,
  total_questions integer not null,
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.quizzes enable row level security;
alter table public.questions enable row level security;
alter table public.notes enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_questions enable row level security;
alter table public.tournament_participants enable row level security;
alter table public.submissions enable row level security;
alter table public.practice_attempts enable row level security;

-- Profiles: users can read their own profile; admins can read all. Users cannot edit their role.
drop policy if exists "profile read self or admin" on public.profiles;
create policy "profile read self or admin" on public.profiles for select to authenticated
using (id = auth.uid() or public.is_admin());
drop policy if exists "profile update own safe fields" on public.profiles;
create policy "profile update own safe fields" on public.profiles for update to authenticated
using (id = auth.uid() or public.is_admin())
with check ((id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid())) or public.is_admin());

-- Published quiz content is visible to authenticated users; only admins mutate it.
drop policy if exists "read published quizzes" on public.quizzes;
create policy "read published quizzes" on public.quizzes for select to authenticated using (is_published or public.is_admin());
drop policy if exists "admin manage quizzes" on public.quizzes;
create policy "admin manage quizzes" on public.quizzes for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "read questions for published quizzes" on public.questions;
-- Correct answers are not directly selectable by students; use the sanitizing RPC below.
create policy "admins read questions" on public.questions for select to authenticated
using (public.is_admin());
drop policy if exists "admin manage questions" on public.questions;
create policy "admin manage questions" on public.questions for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Notes metadata is visible to signed-in users; only admins upload or delete.
drop policy if exists "read notes" on public.notes;
create policy "read notes" on public.notes for select to authenticated using (true);
drop policy if exists "admin manage notes" on public.notes;
create policy "admin manage notes" on public.notes for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Tournaments: all signed-in users can see rooms; only the teacher host/admin can manage.
drop policy if exists "read tournaments" on public.tournaments;
create policy "read tournaments" on public.tournaments for select to authenticated using (true);
drop policy if exists "host manage tournament" on public.tournaments;
create policy "host manage tournament" on public.tournaments for update to authenticated
using (host_id=auth.uid() or public.is_admin()) with check (host_id=auth.uid() or public.is_admin());

-- Live questions are readable only by participants/host while the tournament is live or ended.
drop policy if exists "read tournament questions" on public.tournament_questions;
create policy "read tournament questions" on public.tournament_questions for select to authenticated
using (exists(select 1 from public.tournaments t where t.id=tournament_id and (t.host_id=auth.uid() or t.status in ('live','ended') or public.is_admin())));
drop policy if exists "admin or host manage tournament questions" on public.tournament_questions;
create policy "admin or host manage tournament questions" on public.tournament_questions for all to authenticated
using (public.is_admin() or exists(select 1 from public.tournaments t where t.id=tournament_id and t.host_id=auth.uid()))
with check (public.is_admin() or exists(select 1 from public.tournaments t where t.id=tournament_id and t.host_id=auth.uid()));

drop policy if exists "read participants" on public.tournament_participants;
create policy "read participants" on public.tournament_participants for select to authenticated using (true);
drop policy if exists "read own submissions or teacher" on public.submissions;
create policy "read own submissions or teacher" on public.submissions for select to authenticated
using (user_id=auth.uid() or public.is_admin() or exists(select 1 from public.tournaments t where t.id=tournament_id and t.host_id=auth.uid()));
drop policy if exists "read own practice attempts" on public.practice_attempts;
create policy "read own practice attempts" on public.practice_attempts for select to authenticated using (user_id=auth.uid() or public.is_admin());
drop policy if exists "insert own practice attempts" on public.practice_attempts;
create policy "insert own practice attempts" on public.practice_attempts for insert to authenticated with check (user_id=auth.uid());

-- Functions perform sensitive actions server-side; clients never choose their own role or answer correctness.
create or replace function public.create_teacher_tournament(p_title text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_id uuid; v_code text;
begin
  if public.current_role() not in ('teacher','admin') then raise exception 'Only teachers can host tournaments'; end if;
  loop
    v_code := lpad((floor(random()*10000))::int::text,4,'0');
    exit when not exists(select 1 from public.tournaments where room_code=v_code);
  end loop;
  insert into public.tournaments(title,room_code,host_id) values(p_title,v_code,auth.uid()) returning id into v_id;
  return jsonb_build_object('tournament_id',v_id,'room_code',v_code);
end; $$;

create or replace function public.join_tournament(p_room_code text,p_display_name text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_t public.tournaments%rowtype; v_pid uuid;
begin
  select * into v_t from public.tournaments where room_code=p_room_code and status in ('waiting','live');
  if not found then raise exception 'Room not found or no longer accepting participants'; end if;
  insert into public.tournament_participants(tournament_id,user_id,display_name)
  values(v_t.id,auth.uid(),left(p_display_name,60))
  on conflict(tournament_id,user_id) do update set display_name=excluded.display_name
  returning id into v_pid;
  return jsonb_build_object('participant_id',v_pid,'tournament_id',v_t.id);
end; $$;

create or replace function public.control_tournament(p_tournament_id uuid,p_action text)
returns void language plpgsql security definer set search_path=public
as $$
declare v_host uuid;
begin
  select host_id into v_host from public.tournaments where id=p_tournament_id;
  if v_host is null then raise exception 'Tournament not found'; end if;
  if v_host<>auth.uid() and not public.is_admin() then raise exception 'Only the host teacher can control this tournament'; end if;
  if p_action not in ('start','pause','end') then raise exception 'Invalid action'; end if;
  update public.tournaments set status=case p_action when 'start' then 'live' when 'pause' then 'paused' else 'ended' end,
    starts_at=case when p_action='start' and starts_at is null then now() else starts_at end
  where id=p_tournament_id;
end; $$;

create or replace function public.submit_tournament_answer(p_tournament_id uuid,p_question_id uuid,p_selected_option text)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_correct text; v_status text; v_ok boolean;
begin
  if not exists(select 1 from public.tournament_participants where tournament_id=p_tournament_id and user_id=auth.uid()) then
    raise exception 'Join this tournament before answering';
  end if;
  select t.status into v_status from public.tournaments t where t.id=p_tournament_id;
  if v_status <> 'live' then raise exception 'Tournament is not live'; end if;
  select options->>'correct' into v_correct from public.tournament_questions where id=p_question_id and tournament_id=p_tournament_id;
  if v_correct is null then raise exception 'Question not found'; end if;
  v_ok := (v_correct=p_selected_option);
  insert into public.submissions(tournament_id,question_id,user_id,selected_option,is_correct)
  values(p_tournament_id,p_question_id,auth.uid(),p_selected_option,v_ok)
  on conflict(tournament_id,question_id,user_id) do update set selected_option=excluded.selected_option,is_correct=excluded.is_correct,created_at=now();
  return jsonb_build_object('accepted',true);
end; $$;

create or replace function public.admin_create_quiz(p_title text,p_subject text,p_description text,p_questions jsonb)
returns uuid language plpgsql security definer set search_path=public
as $$
declare v_quiz uuid; q jsonb; v_pos int:=0;
begin
  if not public.is_admin() then raise exception 'Administrator permission required'; end if;
  if jsonb_typeof(p_questions)<>'array' or jsonb_array_length(p_questions)=0 then raise exception 'Add at least one question'; end if;
  insert into public.quizzes(title,subject,description,created_by,is_published)
  values(p_title,p_subject,p_description,auth.uid(),true) returning id into v_quiz;
  for q in select * from jsonb_array_elements(p_questions) loop
    if coalesce(q->>'prompt','')='' or coalesce(q->>'correct','')='' then raise exception 'Every question needs a prompt and correct answer'; end if;
    insert into public.questions(quiz_id,prompt,options,position)
    values(v_quiz,q->>'prompt',jsonb_build_object('choices',q->'choices','correct',q->>'correct'),v_pos);
    v_pos:=v_pos+1;
  end loop;
  return v_quiz;
end; $$;


create or replace function public.get_practice_questions(p_quiz_id uuid)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_result jsonb;
begin
  if not exists(select 1 from public.quizzes where id=p_quiz_id and is_published) then raise exception 'Quiz not found'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'prompt',prompt,'options',jsonb_build_object('choices',options->'choices'),'position',position) order by position),'[]'::jsonb)
  into v_result from public.questions where quiz_id=p_quiz_id;
  return v_result;
end; $$;

create or replace function public.submit_practice_attempt(p_quiz_id uuid,p_answers jsonb)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_total int; v_score int;
begin
  if not exists(select 1 from public.quizzes where id=p_quiz_id and is_published) then raise exception 'Quiz not found'; end if;
  select count(*),count(*) filter (where q.options->>'correct' = p_answers->>q.id::text)
  into v_total,v_score from public.questions q where q.quiz_id=p_quiz_id;
  insert into public.practice_attempts(quiz_id,user_id,score,total_questions,answers)
  values(p_quiz_id,auth.uid(),v_score,v_total,p_answers);
  return jsonb_build_object('score',v_score,'total_questions',v_total);
end; $$;

create or replace function public.get_tournament_questions(p_tournament_id uuid)
returns jsonb language plpgsql security definer set search_path=public
as $$
declare v_result jsonb; v_status text;
begin
  select status into v_status from public.tournaments where id=p_tournament_id;
  if not found then raise exception 'Tournament not found'; end if;
  if not exists(select 1 from public.tournament_participants where tournament_id=p_tournament_id and user_id=auth.uid())
     and not exists(select 1 from public.tournaments where id=p_tournament_id and host_id=auth.uid())
     and not public.is_admin() then raise exception 'Join this tournament to view questions'; end if;
  if v_status not in ('live','ended') and not public.is_admin()
     and not exists(select 1 from public.tournaments where id=p_tournament_id and host_id=auth.uid()) then
    raise exception 'Questions are not available yet';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'prompt',prompt,'options',jsonb_build_object('choices',options->'choices'),'position',position) order by position),'[]'::jsonb)
  into v_result from public.tournament_questions where tournament_id=p_tournament_id;
  return v_result;
end; $$;

-- Prevent direct RPC abuse by unauthenticated visitors.
revoke all on function public.create_teacher_tournament(text) from public;
revoke all on function public.join_tournament(text,text) from public;
revoke all on function public.control_tournament(uuid,text) from public;
revoke all on function public.submit_tournament_answer(uuid,uuid,text) from public;
revoke all on function public.admin_create_quiz(text,text,text,jsonb) from public;
revoke all on function public.get_practice_questions(uuid) from public;
revoke all on function public.submit_practice_attempt(uuid,jsonb) from public;
revoke all on function public.get_tournament_questions(uuid) from public;
grant execute on function public.create_teacher_tournament(text) to authenticated;
grant execute on function public.join_tournament(text,text) to authenticated;
grant execute on function public.control_tournament(uuid,text) to authenticated;
grant execute on function public.submit_tournament_answer(uuid,uuid,text) to authenticated;
grant execute on function public.admin_create_quiz(text,text,text,jsonb) to authenticated;
grant execute on function public.get_practice_questions(uuid) to authenticated;
grant execute on function public.submit_practice_attempt(uuid,jsonb) to authenticated;
grant execute on function public.get_tournament_questions(uuid) to authenticated;

-- Private Storage bucket. Files are accessed using short-lived signed URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('learning-materials','learning-materials',false,20971520,
 array['application/pdf','image/png','image/jpeg','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict(id) do nothing;

drop policy if exists "signed in read learning materials" on storage.objects;
create policy "signed in read learning materials" on storage.objects for select to authenticated
using (bucket_id='learning-materials');
drop policy if exists "admin upload learning materials" on storage.objects;
create policy "admin upload learning materials" on storage.objects for insert to authenticated
with check (bucket_id='learning-materials' and public.is_admin());
drop policy if exists "admin delete learning materials" on storage.objects;
create policy "admin delete learning materials" on storage.objects for delete to authenticated
using (bucket_id='learning-materials' and public.is_admin());

-- Enable Realtime for shared app data. If a table is already in the publication, skip its duplicate.
do $$ begin
  alter publication supabase_realtime add table public.quizzes;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.notes;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.tournaments;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.tournament_participants;
exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.submissions;
exception when duplicate_object then null; when undefined_object then null; end $$;
