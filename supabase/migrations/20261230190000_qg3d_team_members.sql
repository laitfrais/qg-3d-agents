-- Équipe Recube affichée dans le QG 3D. Additif et rejouable.
-- Confidentialité : un booléen d'absence, jamais son motif.

create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds(id) on delete cascade,
  handle text not null,
  -- Prénom affiché ; sans lui, le QG retombe sur le pseudo.
  first_name text,
  project text not null check (project in ('paladium-java', 'paladium-bedrock', 'ng-bedrock')),
  room_id text not null check (room_id in ('palajava', 'bedrock', 'recube')),
  role text,
  skin_url text,
  skin_model text not null default 'classic' check (skin_model in ('classic', 'slim')),
  current_work text not null default '',
  notion_url text,
  absent boolean not null default false,
  sort_order int not null default 0,
  updated_at timestamptz not null default now(),
  -- Une même personne peut travailler sur plusieurs projets.
  constraint team_members_handle_project_uidx unique (world_id, handle, project),
  constraint team_members_handle_len check (char_length(handle) <= 40),
  constraint team_members_first_name_len check (char_length(first_name) <= 40),
  constraint team_members_role_len check (char_length(role) <= 60),
  constraint team_members_skin_url_len check (char_length(skin_url) <= 300),
  constraint team_members_work_len check (char_length(current_work) <= 140),
  constraint team_members_notion_url_len check (char_length(notion_url) <= 300)
);

alter table public.team_members enable row level security;

-- Lecture et écriture côté serveur uniquement (service_role).
revoke all on public.team_members from anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.team_members;
exception when duplicate_object then null;
end $$;
