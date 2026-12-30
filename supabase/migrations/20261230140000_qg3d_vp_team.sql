-- Pôle VP (vie perso de Léo) : Margot passe VP Finance ; Camille, Antoine et Hugo la rejoignent.

update public.agents set
  role_label = 'Gestionnaire finances perso : budget, dépenses, trésorerie, épargne, abonnements, coloc (finances)',
  short_role = 'VP Finance'
where id = '61c2659b-3761-40bf-b391-7b3a508a0464'
   or external_id = '61c2659b-3761-40bf-b391-7b3a508a0464';

-- Lignes créées seulement si l'agent n'existe pas déjà dans le monde.
insert into public.agents (
  id, world_id, zone_id, name, role_label, short_role, avatar, avatar_url, provider, external_id, desk_slot, active
)
select
  team.id,
  world.id,
  'perso',
  team.name,
  team.role_label,
  team.short_role,
  '{}'::jsonb,
  'https://nzgjegjysjaxjxlomjxf.supabase.co/storage/v1/object/public/avatars/' || team.avatar_file,
  'grok-bot',
  team.id::text,
  team.desk_slot,
  true
from public.worlds world
cross join (values
  ('9a2506c2-c598-4023-b3c4-b7ef1c1c7b4d'::uuid, 'Camille', 'Gestionnaire vie sociale : amis et famille, créneaux, anniversaires, sorties, billets de train', 'VP Social', 'camille.png', 'perso-02'),
  ('a7e40237-ff7e-4879-b78b-e1350e4fd5c2'::uuid, 'Antoine', 'Gestionnaire administratif perso : appartement, assurances, démarches, échéances, coloc', 'VP Admin', 'antoine.png', 'perso-03'),
  ('80138ca8-e7ef-4af0-ac84-3d5316369961'::uuid, 'Hugo', 'Coach bien-être : sport, alimentation, sommeil, skincare', 'VP Bien-être', 'hugo.png', 'perso-04')
) as team(id, name, role_label, short_role, avatar_file, desk_slot)
where world.slug = 'qg-3d'
  and not exists (
    select 1 from public.agents agent
    where agent.id = team.id
       or agent.external_id = team.id::text
       or (agent.world_id = world.id and lower(agent.name) = lower(team.name))
  )
on conflict do nothing;
