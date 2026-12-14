-- Relatórios compartilháveis compatíveis com GitHub Pages.
-- O conteúdo fica no Supabase; a URL contém somente um token aleatório.
create extension if not exists pgcrypto;

create table if not exists public.shared_reports (
  id uuid primary key default gen_random_uuid(),
  token text not null unique default encode(gen_random_bytes(12), 'hex'),
  user_id uuid not null references auth.users(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '180 days')
);

create index if not exists shared_reports_expires_at_idx
  on public.shared_reports (expires_at);
create index if not exists shared_reports_user_id_idx
  on public.shared_reports (user_id);

alter table public.shared_reports enable row level security;
revoke all on public.shared_reports from anon, authenticated;

create or replace function public.create_shared_report(p_payload jsonb)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  result_token text;
  item_count integer;
begin
  if auth.uid() is null then
    raise exception 'É necessário entrar na conta para compartilhar.';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or p_payload->>'versao' <> '1'
     or jsonb_typeof(p_payload->'comandas') <> 'array'
     or jsonb_typeof(p_payload->'dias') <> 'array'
     or jsonb_typeof(p_payload->'arrancadas') <> 'array' then
    raise exception 'Formato de relatório inválido.';
  end if;

  item_count := jsonb_array_length(p_payload->'comandas');
  if item_count > 5000
     or jsonb_array_length(p_payload->'dias') > 370
     or jsonb_array_length(p_payload->'arrancadas') > 370 then
    raise exception 'O relatório excede o limite permitido.';
  end if;

  insert into public.shared_reports (user_id, payload)
  values (auth.uid(), p_payload)
  returning token into result_token;
  return result_token;
end;
$$;

create or replace function public.get_shared_report(p_token text)
returns table(payload jsonb)
language sql
security definer
set search_path = public, extensions
as $$
  select r.payload
  from public.shared_reports r
  where r.token = p_token
    and r.expires_at > now()
  limit 1;
$$;

revoke all on function public.create_shared_report(jsonb) from public;
revoke all on function public.get_shared_report(text) from public;
grant execute on function public.create_shared_report(jsonb) to authenticated;
grant execute on function public.get_shared_report(text) to anon, authenticated;
