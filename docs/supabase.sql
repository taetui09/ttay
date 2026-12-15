-- 기출타임 기기 동기화용 Supabase 설정. Supabase 대시보드 → SQL Editor에 붙여넣고 Run.
-- 기록 한 건(시험지·응시·설정) = 한 행. 본인 행만 읽고 쓸 수 있다(행 보안 정책).

create table if not exists public.records (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('exam', 'session', 'setting')),
  id text not null,
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, kind, id)
);
create index if not exists records_user_updated on public.records (user_id, updated_at);

-- 쓸 때마다 서버 시각으로 updated_at을 새로 찍는다 (기기 시계와 무관)
create or replace function public.records_touch() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;
drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.records_touch();

-- 로그인한 사용자가 표를 쓸 수 있게 권한을 준다. 새 Supabase 프로젝트는 SQL로 만든 표에
-- 이 권한을 자동으로 주지 않아 "permission denied for table records"가 난다. (어떤 행인지는 아래 RLS가 막는다)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.records to authenticated;

alter table public.records enable row level security;
drop policy if exists "own records" on public.records;
create policy "own records" on public.records for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 직접 올린 시험지 PDF (비공개 파일함, 본인 폴더만)
insert into storage.buckets (id, name, public) values ('pdfs', 'pdfs', false) on conflict (id) do nothing;
drop policy if exists "own pdfs" on storage.objects;
create policy "own pdfs" on storage.objects for all to authenticated
  using (bucket_id = 'pdfs' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'pdfs' and (storage.foldername(name))[1] = auth.uid()::text);
