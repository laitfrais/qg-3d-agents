-- « Ils attendent ta réponse » : court historique de la discussion. Additive, rejouable.
-- Colonne facultative : l'application et la fonction actuelles continuent sans elle.

begin;

alter table public.inbox_items add column if not exists history jsonb;

-- 8 messages au plus ; la taille totale borne les longueurs appliquées par la fonction ingest.
alter table public.inbox_items drop constraint if exists inbox_items_history_check;
alter table public.inbox_items add constraint inbox_items_history_check check (
  history is null
  or case
    when jsonb_typeof(history) = 'array'
      then jsonb_array_length(history) <= 8 and octet_length(history::text) <= 48000
    else false
  end
);

alter table public.inbox_items enable row level security;
revoke all on public.inbox_items from anon, authenticated;
grant all on public.inbox_items to service_role;

commit;
