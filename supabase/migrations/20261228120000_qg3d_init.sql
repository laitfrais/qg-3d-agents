-- QG 3D des agents IA — schéma initial
-- Un monde, RLS en lecture pour le navigateur, écritures via la fonction d'ingestion.

create extension if not exists pgcrypto;

create table if not exists public.worlds (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.world_layouts (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  schema_version int not null default 1,
  layout jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.agents (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  zone_id text not null,
  name text not null,
  role_label text not null default '',
  avatar jsonb not null default '{}'::jsonb,
  provider text not null,
  external_id text not null,
  desk_slot text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (world_id, provider, external_id)
);

create table if not exists public.agent_state (
  agent_id uuid primary key references public.agents(id) on delete cascade,
  world_id uuid not null references public.worlds(id) on delete cascade,
  status text not null default 'waiting_work',
  needs_input boolean not null default false,
  summary text not null default '',
  reason text not null default '',
  source text not null default '',
  observed_at timestamptz not null default now(),
  expires_at timestamptz,
  seen_at timestamptz
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  agent_id uuid references public.agents(id) on delete set null,
  kind text not null,
  level text not null default 'info',
  payload jsonb not null default '{}'::jsonb,
  source text not null default '',
  idempotency_key text,
  occurred_at timestamptz not null default now()
);

create unique index if not exists events_idempotency_uidx
  on public.events (world_id, idempotency_key)
  where idempotency_key is not null;

create table if not exists public.agent_messages (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  source text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists agent_messages_agent_created_idx
  on public.agent_messages (agent_id, created_at desc);

create table if not exists public.screens (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  title text not null,
  kind text not null,
  live_key text not null,
  zone_id text,
  unique (world_id, title)
);

create table if not exists public.metrics (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  metric_key text not null,
  label text not null default '',
  unique (world_id, metric_key)
);

create table if not exists public.metric_points (
  id uuid primary key default gen_random_uuid(),
  metric_id uuid not null references public.metrics(id) on delete cascade,
  world_id uuid not null references public.worlds(id) on delete cascade,
  value double precision not null,
  recorded_at timestamptz not null default now()
);

create table if not exists public.live_data (
  world_id uuid not null references public.worlds(id) on delete cascade,
  key text not null,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (world_id, key)
);

create table if not exists public.ingest_keys (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  key_hash text not null unique,
  scopes text[] not null default '{}',
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

-- URL de webhook : jamais lisible par le navigateur.
create table if not exists public.agent_webhooks (
  world_id uuid not null references public.worlds(id) on delete cascade,
  agent_id text not null,
  url text not null,
  updated_at timestamptz not null default now(),
  primary key (world_id, agent_id)
);

-- Monde unique exposé au navigateur. Une seule ligne.
create table if not exists public.qg_app (
  id boolean primary key default true check (id),
  world_id uuid not null references public.worlds(id) on delete cascade
);

alter table public.worlds enable row level security;
alter table public.world_layouts enable row level security;
alter table public.agents enable row level security;
alter table public.agent_state enable row level security;
alter table public.events enable row level security;
alter table public.agent_messages enable row level security;
alter table public.screens enable row level security;
alter table public.metrics enable row level security;
alter table public.metric_points enable row level security;
alter table public.live_data enable row level security;
alter table public.ingest_keys enable row level security;
alter table public.agent_webhooks enable row level security;
alter table public.qg_app enable row level security;

create or replace function public.qg_current_world()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select world_id from public.qg_app where id = true
$$;

revoke all on function public.qg_current_world() from public;
grant execute on function public.qg_current_world() to anon, authenticated, service_role;

create policy worlds_read on public.worlds for select to anon, authenticated using (id = public.qg_current_world());
create policy layouts_read on public.world_layouts for select to anon, authenticated using (world_id = public.qg_current_world());
create policy agents_read on public.agents for select to anon, authenticated using (active = true and world_id = public.qg_current_world());
create policy agent_state_read on public.agent_state for select to anon, authenticated using (world_id = public.qg_current_world());
create policy messages_read on public.agent_messages for select to anon, authenticated using (world_id = public.qg_current_world());
create policy screens_read on public.screens for select to anon, authenticated using (world_id = public.qg_current_world());
create policy metrics_read on public.metrics for select to anon, authenticated using (world_id = public.qg_current_world());
create policy metric_points_read on public.metric_points for select to anon, authenticated using (world_id = public.qg_current_world());
create policy live_data_read on public.live_data for select to anon, authenticated using (world_id = public.qg_current_world());

-- events, ingest_keys, agent_webhooks et qg_app : aucune politique de lecture navigateur.

create or replace function public.qg_live_upsert(
  p_world_id uuid,
  p_key text,
  p_payload jsonb,
  p_ingest_key text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  hashed text;
begin
  hashed := encode(digest(p_ingest_key, 'sha256'), 'hex');
  if not exists (
    select 1 from public.ingest_keys
    where world_id = p_world_id
      and key_hash = hashed
      and revoked_at is null
  ) then
    raise exception 'ingest key rejected';
  end if;

  insert into public.live_data (world_id, key, payload, updated_at)
  values (p_world_id, p_key, p_payload, now())
  on conflict (world_id, key)
  do update set payload = excluded.payload, updated_at = now();
end;
$$;

revoke all on function public.qg_live_upsert(uuid, text, jsonb, text) from public;
revoke all on function public.qg_live_upsert(uuid, text, jsonb, text) from anon, authenticated;
grant execute on function public.qg_live_upsert(uuid, text, jsonb, text) to service_role;

create or replace function public.qg_work_time(p_world_id uuid)
returns table(agent_id uuid, working_seconds bigint)
language sql
stable
security definer
set search_path = public
as $$
  with ordered as (
    select
      e.agent_id,
      e.occurred_at,
      e.payload->>'status' as status,
      lead(e.occurred_at) over (partition by e.agent_id order by e.occurred_at) as next_at
    from public.events e
    where e.world_id = p_world_id
      and e.kind = 'agent.state'
      and e.agent_id is not null
  )
  select
    agent_id,
    coalesce(sum(
      case
        when status = 'working' then extract(epoch from (coalesce(next_at, now()) - occurred_at))
        else 0
      end
    ), 0)::bigint as working_seconds
  from ordered
  group by agent_id;
$$;

revoke all on function public.qg_work_time(uuid) from public;
grant execute on function public.qg_work_time(uuid) to authenticated, service_role;

-- Storage (à créer dans le tableau de bord ou via l'API Storage) :
--   bucket "chat-images" : public en lecture, 10 Mo, PNG/JPEG/WebP/GIF
--   bucket "peer-files" : privé, 25 Mo, URL signées 72 h
