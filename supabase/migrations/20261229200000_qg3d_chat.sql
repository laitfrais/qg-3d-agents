-- Chat Léo <-> agents : pièces jointes conservées dans un bucket privé. Idempotent.

insert into storage.buckets (id, name, public, file_size_limit)
values ('qg-chat', 'qg-chat', false, 26214400)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Aucune politique sur storage.objects pour anon / authenticated : seuls le serveur
-- et l'Edge Function (service role) lisent et écrivent, puis signent des URL courtes.

create table if not exists public.chat_attachments (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  message_table text not null check (message_table in ('leo_messages', 'agent_messages')),
  -- null : fichier envoyé vers le Storage mais pas encore rattaché à un message.
  message_id uuid,
  thread_agent_id uuid not null references public.agents(id) on delete cascade,
  uploader text not null,
  storage_path text not null unique,
  file_name text not null,
  mime text not null,
  size_bytes bigint not null check (size_bytes >= 0 and size_bytes <= 26214400),
  duration_ms int,
  transcript text,
  created_at timestamptz not null default now(),
  constraint chat_attachments_name_len check (char_length(file_name) <= 180),
  constraint chat_attachments_transcript_len check (transcript is null or char_length(transcript) <= 4000)
);

create index if not exists chat_attachments_message_idx
  on public.chat_attachments (message_table, message_id);
create index if not exists chat_attachments_thread_idx
  on public.chat_attachments (thread_agent_id, created_at desc);

alter table public.chat_attachments enable row level security;
revoke all on public.chat_attachments from anon, authenticated;

-- Le message de Léo vit dans leo_messages (relais) et son miroir dans agent_messages (fil).
alter table public.agent_messages
  add column if not exists leo_message_id uuid references public.leo_messages(id) on delete set null;

create index if not exists agent_messages_leo_message_idx
  on public.agent_messages (leo_message_id)
  where leo_message_id is not null;

do $$
begin
  alter publication supabase_realtime add table public.chat_attachments;
exception when duplicate_object then null;
end $$;
