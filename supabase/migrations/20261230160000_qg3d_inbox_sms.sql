-- « Ils attendent ta réponse » : ajoute la source « sms ». Additive, rejouable.
-- En transaction : la table ne reste jamais sans contrainte sur la source.

begin;

alter table public.inbox_items drop constraint if exists inbox_items_source_check;
alter table public.inbox_items add constraint inbox_items_source_check
  check (source in ('slack', 'discord', 'mail', 'whatsapp', 'sms', 'autre'));

commit;
