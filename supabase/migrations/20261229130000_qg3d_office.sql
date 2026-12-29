-- Bureau de Léo : questions, dossiers à valider, messages sortants, portraits, Hector au bureau.

alter table public.agent_state add column if not exists question text;

do $$
begin
  alter table public.agent_state
    add constraint agent_state_question_len check (question is null or char_length(question) <= 500);
exception when duplicate_object then null;
end $$;

create table if not exists public.validations (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  agent_id uuid not null references public.agents(id) on delete cascade,
  title text not null,
  summary text not null,
  link text,
  kind text not null check (kind in ('mail', 'facture', 'document', 'autre')),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'changes_requested')),
  leo_comment text not null default '',
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  constraint validations_summary_len check (char_length(summary) <= 500),
  constraint validations_title_len check (char_length(title) <= 160)
);

create index if not exists validations_pending_idx
  on public.validations (world_id, status, created_at desc);

create table if not exists public.leo_messages (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  target_agent_id uuid references public.agents(id) on delete set null,
  target text,
  kind text not null check (kind in ('answer', 'validation_decision', 'instruction', 'chat', 'grok_reply')),
  related_id uuid,
  body text not null,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  constraint leo_messages_body_len check (char_length(body) <= 4000)
);

create index if not exists leo_messages_undelivered_idx
  on public.leo_messages (created_at)
  where delivered_at is null;

alter table public.validations enable row level security;
alter table public.leo_messages enable row level security;

revoke all on public.validations from anon, authenticated;
revoke all on public.leo_messages from anon, authenticated;

insert into public.agents (
  id, world_id, zone_id, name, role_label, short_role, avatar, provider, external_id, desk_slot, active
)
select
  '70db99e2-8381-45a5-8a2c-166aba0f54ec'::uuid,
  world.id,
  'leo',
  'Grok Bot',
  'Terminal du bureau',
  'Grok Bot',
  '{}'::jsonb,
  'grok-bot',
  '70db99e2-8381-45a5-8a2c-166aba0f54ec',
  null,
  true
from public.worlds world
where world.slug = 'qg-3d'
on conflict (world_id, provider, external_id) do update set
  name = excluded.name,
  role_label = excluded.role_label,
  short_role = excluded.short_role,
  zone_id = excluded.zone_id,
  active = true;

update public.agents set
  avatar_url = 'https://nzgjegjysjaxjxlomjxf.supabase.co/storage/v1/object/public/avatars/' || case external_id
    when '2e36ed18-c678-49af-abfd-0f3b8cd7c392' then 'bertrand.png'
    when 'e8647bea-acaa-48eb-b05f-8ce95ced5caa' then 'hector.png'
    when 'dba180a7-e6d8-4653-b740-e148a96ecdfe' then 'sylvie.png'
    when 'c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e' then 'gueze.png'
    when '0c082bc7-ce81-42f6-966f-d9c725349912' then 'caroline.png'
    when 'a853968a-5872-4e92-9c78-7a6941aff3dc' then 'adele.png'
    when '5a8272ec-a110-40c8-af76-9085e0e711ec' then 'olivia.png'
    when 'db0ed474-4b3e-4228-961a-93062a72d4d1' then 'remi.png'
    when 'e5e6ef64-7976-4b58-9c75-ecc9ea077e87' then 'julien.png'
    when '8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93' then 'mathilde.png'
    when '8b636d3c-aa2f-45f0-8b7f-85970a260710' then 'thomas.png'
    else null
  end,
  zone_id = case external_id
    when 'e8647bea-acaa-48eb-b05f-8ce95ced5caa' then 'leo'
    when 'dba180a7-e6d8-4653-b740-e148a96ecdfe' then 'vilaoui'
    when 'e5e6ef64-7976-4b58-9c75-ecc9ea077e87' then 'bedrock'
    when '8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93' then 'bedrock'
    when '8b636d3c-aa2f-45f0-8b7f-85970a260710' then 'palajava'
    else zone_id
  end,
  desk_slot = case external_id
    when 'e8647bea-acaa-48eb-b05f-8ce95ced5caa' then 'leo-hector'
    when 'dba180a7-e6d8-4653-b740-e148a96ecdfe' then 'vilaoui-04'
    when 'e5e6ef64-7976-4b58-9c75-ecc9ea077e87' then 'bedrock-ng-01'
    when '8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93' then 'bedrock-pb-01'
    when '8b636d3c-aa2f-45f0-8b7f-85970a260710' then 'palajava-01'
    else desk_slot
  end
where provider = 'grok-bot'
  and external_id <> '70db99e2-8381-45a5-8a2c-166aba0f54ec';

do $$
begin
  alter publication supabase_realtime add table public.validations;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.leo_messages;
exception when duplicate_object then null;
end $$;
