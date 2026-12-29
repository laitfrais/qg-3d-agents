-- « Ils attendent ta réponse » (Slack, Discord…) et installation de Margot (pièce Vie de Léo).

create table if not exists public.inbox_items (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  source text not null check (source in ('slack', 'discord', 'whatsapp', 'autre')),
  external_key text not null,
  person_name text not null,
  avatar_url text,
  subject text not null,
  permalink text,
  received_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'answered', 'snoozed')),
  snooze_until timestamptz,
  pinned boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint inbox_items_external_key_uidx unique (world_id, external_key),
  constraint inbox_items_person_len check (char_length(person_name) <= 80),
  constraint inbox_items_subject_len check (char_length(subject) <= 80)
);

create index if not exists inbox_items_status_idx
  on public.inbox_items (world_id, status, received_at);

alter table public.inbox_items enable row level security;

revoke all on public.inbox_items from anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.inbox_items;
exception when duplicate_object then null;
end $$;

-- Margot : la ligne est créée par le propriétaire de l'app, on la place dans sa pièce.
update public.agents set
  zone_id = 'perso',
  desk_slot = 'perso-01',
  short_role = 'Vie perso',
  avatar_url = 'https://nzgjegjysjaxjxlomjxf.supabase.co/storage/v1/object/public/avatars/margot.png',
  active = true
where id = '61c2659b-3761-40bf-b391-7b3a508a0464'
   or external_id = '61c2659b-3761-40bf-b391-7b3a508a0464';

-- Filet : créée seulement si aucune Margot n'existe déjà dans le monde.
insert into public.agents (
  id, world_id, zone_id, name, role_label, short_role, avatar, avatar_url, provider, external_id, desk_slot, active
)
select
  '61c2659b-3761-40bf-b391-7b3a508a0464'::uuid,
  world.id,
  'perso',
  'Margot',
  'Vie perso : budget, dépenses, billets de train, colocation, amis',
  'Vie perso',
  '{}'::jsonb,
  'https://nzgjegjysjaxjxlomjxf.supabase.co/storage/v1/object/public/avatars/margot.png',
  'grok-bot',
  '61c2659b-3761-40bf-b391-7b3a508a0464',
  'perso-01',
  true
from public.worlds world
where world.slug = 'qg-3d'
  and not exists (
    select 1 from public.agents agent
    where agent.id = '61c2659b-3761-40bf-b391-7b3a508a0464'
       or agent.external_id = '61c2659b-3761-40bf-b391-7b3a508a0464'
       or (agent.world_id = world.id and lower(agent.name) = 'margot')
  )
on conflict do nothing;
