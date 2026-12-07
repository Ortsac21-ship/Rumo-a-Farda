-- Rumo à Farda: sincronização privada do progresso
-- Execute no SQL Editor do seu projeto Supabase.
create table if not exists public.rf_user_data (
  user_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.rf_user_data enable row level security;

-- Permissões de acesso: as políticas RLS abaixo só funcionam se o papel
-- authenticated tiver privilégios na tabela. Sem estes GRANTs, o app recebe
-- "permission denied for table rf_user_data" (erro 42501) mesmo logado.
grant select, insert, update on public.rf_user_data to authenticated;
revoke all on public.rf_user_data from anon;

drop policy if exists "Users can read their own Rumo data" on public.rf_user_data;
create policy "Users can read their own Rumo data"
on public.rf_user_data for select
to authenticated
using (auth.uid() = user_id);

drop policy if exists "Users can insert their own Rumo data" on public.rf_user_data;
create policy "Users can insert their own Rumo data"
on public.rf_user_data for insert
to authenticated
with check (auth.uid() = user_id);

drop policy if exists "Users can update their own Rumo data" on public.rf_user_data;
create policy "Users can update their own Rumo data"
on public.rf_user_data for update
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

-- Não há políticas públicas nem acesso anônimo a dados de alunos.
