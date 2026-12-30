-- Conversations importées depuis l'application Grok Bot (ingest « chat_import »). Additive, rejouable.

alter table public.agent_messages
  add column if not exists external_key text,
  add column if not exists imported boolean not null default false;

alter table public.leo_messages
  add column if not exists external_key text,
  add column if not exists imported boolean not null default false;

create unique index if not exists agent_messages_external_key_idx
  on public.agent_messages (world_id, external_key)
  where external_key is not null;

create unique index if not exists leo_messages_external_key_idx
  on public.leo_messages (world_id, external_key)
  where external_key is not null;
