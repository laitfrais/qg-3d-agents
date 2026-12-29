-- Production : avatars, historique, validations, tokens d'agents, lecture serveur uniquement.

alter table public.agents add column if not exists avatar_url text;
alter table public.agents add column if not exists short_role text not null default '';
alter table public.agent_state add column if not exists link text;

create table if not exists public.agent_status_history (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  status text not null,
  summary text not null default '',
  link text,
  source text not null default '',
  observed_at timestamptz not null default now()
);

create index if not exists agent_status_history_agent_idx
  on public.agent_status_history (agent_id, observed_at desc);

create table if not exists public.agent_validations (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  summary text not null default '',
  link text,
  status text not null default 'pending' check (status in ('pending', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists agent_validations_pending_idx
  on public.agent_validations (world_id, status, created_at desc);

create table if not exists public.agent_tokens (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  token_hash text not null unique,
  revoked_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists agent_tokens_agent_idx
  on public.agent_tokens (agent_id)
  where revoked_at is null;

create table if not exists public.ingest_rate (
  token_id uuid primary key references public.agent_tokens(id) on delete cascade,
  window_start timestamptz not null default now(),
  hits int not null default 0
);

alter table public.agent_status_history enable row level security;
alter table public.agent_validations enable row level security;
alter table public.agent_tokens enable row level security;
alter table public.ingest_rate enable row level security;

-- Lecture navigateur retirée : l'app lit côté serveur avec la clé service_role,
-- après la connexion Grok Bot. La clé anon ne voit plus les statuts.
drop policy if exists worlds_read on public.worlds;
drop policy if exists layouts_read on public.world_layouts;
drop policy if exists agents_read on public.agents;
drop policy if exists agent_state_read on public.agent_state;
drop policy if exists messages_read on public.agent_messages;
drop policy if exists screens_read on public.screens;
drop policy if exists metrics_read on public.metrics;
drop policy if exists metric_points_read on public.metric_points;
drop policy if exists live_data_read on public.live_data;
drop policy if exists events_read on public.events;

revoke select on public.worlds from anon, authenticated;
revoke select on public.world_layouts from anon, authenticated;
revoke select on public.agents from anon, authenticated;
revoke select on public.agent_state from anon, authenticated;
revoke select on public.events from anon, authenticated;
revoke select on public.agent_messages from anon, authenticated;
revoke select on public.screens from anon, authenticated;
revoke select on public.metrics from anon, authenticated;
revoke select on public.metric_points from anon, authenticated;
revoke select on public.live_data from anon, authenticated;
revoke all on public.agent_status_history from anon, authenticated;
revoke all on public.agent_validations from anon, authenticated;
revoke all on public.agent_tokens from anon, authenticated;
revoke all on public.ingest_rate from anon, authenticated;
revoke all on public.ingest_keys from anon, authenticated;
revoke all on public.agent_webhooks from anon, authenticated;
revoke all on public.qg_app from anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.agent_state;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.agent_messages;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.events;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.agent_validations;
exception when duplicate_object then null;
end $$;

insert into public.worlds (slug, name)
values ('qg-3d', 'QG 3D des agents IA')
on conflict (slug) do update set name = excluded.name;

insert into public.qg_app (id, world_id)
select true, id from public.worlds where slug = 'qg-3d'
on conflict (id) do update set world_id = excluded.world_id;

insert into public.agents (
  id, world_id, zone_id, name, role_label, short_role, avatar, provider, external_id, desk_slot, active
)
select
  seed.id,
  world.id,
  seed.zone_id,
  seed.name,
  seed.role_label,
  seed.short_role,
  '{}'::jsonb,
  'grok-bot',
  seed.external_id,
  seed.desk_slot,
  true
from public.worlds world
cross join (
  values
    ('2e36ed18-c678-49af-abfd-0f3b8cd7c392'::uuid, 'direction', 'Bertrand', 'Chef de cabinet', 'Chef de cab', '2e36ed18-c678-49af-abfd-0f3b8cd7c392', 'direction-01'),
    ('e8647bea-acaa-48eb-b05f-8ce95ced5caa'::uuid, 'direction', 'Hector', 'Mails, Slack et agenda', 'Assistant', 'e8647bea-acaa-48eb-b05f-8ce95ced5caa', 'direction-02'),
    ('dba180a7-e6d8-4653-b740-e148a96ecdfe'::uuid, 'direction', 'Sylvie', 'Comptabilité Vilaoui et Recube', 'Compta', 'dba180a7-e6d8-4653-b740-e148a96ecdfe', 'direction-03'),
    ('c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e'::uuid, 'vilaoui', 'Guèze', 'Enseignement', 'Pédago', 'c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e', 'vilaoui-01'),
    ('0c082bc7-ce81-42f6-966f-d9c725349912'::uuid, 'vilaoui', 'Caroline', 'Juridique et administratif', 'Juridique', '0c082bc7-ce81-42f6-966f-d9c725349912', 'vilaoui-02'),
    ('a853968a-5872-4e92-9c78-7a6941aff3dc'::uuid, 'vilaoui', 'Adèle', 'Dev et produit', 'Dev', 'a853968a-5872-4e92-9c78-7a6941aff3dc', 'vilaoui-03'),
    ('5a8272ec-a110-40c8-af76-9085e0e711ec'::uuid, 'recube', 'Olivia', 'Retours joueurs et data', 'Data', '5a8272ec-a110-40c8-af76-9085e0e711ec', 'recube-ops-01'),
    ('db0ed474-4b3e-4228-961a-93062a72d4d1'::uuid, 'recube', 'Rémi', 'Suivi des prestataires', 'Presta', 'db0ed474-4b3e-4228-961a-93062a72d4d1', 'recube-ops-02'),
    ('e5e6ef64-7976-4b58-9c75-ecc9ea077e87'::uuid, 'recube', 'Julien', 'Chef de projet NationsGlory Bedrock', 'CP NGBedrock', 'e5e6ef64-7976-4b58-9c75-ecc9ea077e87', 'recube-ng-01'),
    ('8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93'::uuid, 'recube', 'Mathilde', 'Cheffe de projet Paladium Bedrock', 'CP PalaBedrock', '8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93', 'recube-pb-01'),
    ('8b636d3c-aa2f-45f0-8b7f-85970a260710'::uuid, 'recube', 'Thomas', 'Chef de projet Paladium Java', 'CP PalaJava', '8b636d3c-aa2f-45f0-8b7f-85970a260710', 'recube-pj-01')
) as seed(id, zone_id, name, role_label, short_role, external_id, desk_slot)
where world.slug = 'qg-3d'
on conflict (world_id, provider, external_id) do update set
  zone_id = excluded.zone_id,
  name = excluded.name,
  role_label = excluded.role_label,
  short_role = excluded.short_role,
  desk_slot = excluded.desk_slot,
  active = true;

insert into public.agent_state (
  agent_id, world_id, status, needs_input, summary, reason, source, observed_at
)
select agent.id, agent.world_id, 'offline', false, 'Aucun statut reçu.', '', 'seed', now()
from public.agents agent
join public.worlds world on world.id = agent.world_id
where world.slug = 'qg-3d' and agent.provider = 'grok-bot'
on conflict (agent_id) do nothing;

update public.agents set short_role = case external_id
  when '2e36ed18-c678-49af-abfd-0f3b8cd7c392' then 'Chef de cab'
  when 'e8647bea-acaa-48eb-b05f-8ce95ced5caa' then 'Assistant'
  when 'dba180a7-e6d8-4653-b740-e148a96ecdfe' then 'Compta'
  when 'c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e' then 'Pédago'
  when '0c082bc7-ce81-42f6-966f-d9c725349912' then 'Juridique'
  when 'a853968a-5872-4e92-9c78-7a6941aff3dc' then 'Dev'
  when '5a8272ec-a110-40c8-af76-9085e0e711ec' then 'Data'
  when 'db0ed474-4b3e-4228-961a-93062a72d4d1' then 'Presta'
  when 'e5e6ef64-7976-4b58-9c75-ecc9ea077e87' then 'CP NGBedrock'
  when '8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93' then 'CP PalaBedrock'
  when '8b636d3c-aa2f-45f0-8b7f-85970a260710' then 'CP PalaJava'
  else short_role
end
where provider = 'grok-bot';

-- En prod, aucun statut de démonstration : chaque agent reste Absent
-- tant qu'il n'a pas envoyé un vrai rapport.
update public.agent_state state
set
  status = 'offline',
  needs_input = false,
  summary = 'Aucun statut reçu.',
  reason = '',
  source = 'seed',
  link = null,
  observed_at = now(),
  seen_at = null
from public.agents agent
where agent.id = state.agent_id
  and agent.provider = 'grok-bot'
  and state.source = 'seed';

update public.agent_validations
set status = 'resolved', resolved_at = now()
where status = 'pending';
