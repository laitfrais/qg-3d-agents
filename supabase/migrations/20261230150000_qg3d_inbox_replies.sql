-- « Ils attendent ta réponse » : propositions de réponse et triage. Additive, rejouable.

alter table public.inbox_items
  add column if not exists context_summary text,
  add column if not exists reply_draft text,
  -- Dernière proposition reçue d'un agent : un renvoi identique n'écrase pas les retouches de Léo.
  add column if not exists reply_agent_draft text,
  add column if not exists reply_revision integer not null default 0,
  add column if not exists reply_status text not null default 'none',
  add column if not exists reply_error text,
  add column if not exists reply_requested_at timestamptz,
  add column if not exists reply_validated_at timestamptz,
  add column if not exists reply_sent_at timestamptz,
  add column if not exists needs_reply boolean not null default true,
  add column if not exists triage_reason text,
  add column if not exists triage_override text;

alter table public.inbox_items drop constraint if exists inbox_items_reply_status_check;
alter table public.inbox_items add constraint inbox_items_reply_status_check
  check (reply_status in ('none', 'generating', 'revising', 'ready', 'validated', 'sent', 'failed'));

alter table public.inbox_items drop constraint if exists inbox_items_triage_override_check;
alter table public.inbox_items add constraint inbox_items_triage_override_check
  check (triage_override is null or triage_override in ('dismissed', 'restored'));

alter table public.inbox_items drop constraint if exists inbox_items_reply_len;
alter table public.inbox_items add constraint inbox_items_reply_len check (
  (context_summary is null or char_length(context_summary) <= 600)
  and (reply_draft is null or char_length(reply_draft) <= 4000)
  and (reply_agent_draft is null or char_length(reply_agent_draft) <= 4000)
  and (reply_error is null or char_length(reply_error) <= 300)
  and (triage_reason is null or char_length(triage_reason) <= 160)
);

create index if not exists inbox_items_sent_idx
  on public.inbox_items (world_id, reply_sent_at desc)
  where reply_status = 'sent';

alter table public.inbox_items enable row level security;
revoke all on public.inbox_items from anon, authenticated;
grant all on public.inbox_items to service_role;

-- Une demande [INBOX_REPLY:…] porte un en-tête en plus d'un texte de 4000 caractères.
alter table public.leo_messages drop constraint if exists leo_messages_body_len;
alter table public.leo_messages add constraint leo_messages_body_len check (char_length(body) <= 8000);

alter table public.leo_messages enable row level security;
revoke all on public.leo_messages from anon, authenticated;
