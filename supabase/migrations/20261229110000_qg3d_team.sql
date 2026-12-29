-- Équipe réelle du QG : 11 agents Grok Bot, états initiaux, monde publié.
-- Les résumés restent génériques : pas de noms d'élèves, de notes, ni de données bancaires.

insert into public.worlds (slug, name)
values ('qg-3d', 'QG 3D des agents IA')
on conflict (slug) do update set name = excluded.name;

insert into public.qg_app (id, world_id)
select true, id from public.worlds where slug = 'qg-3d'
on conflict (id) do update set world_id = excluded.world_id;

insert into public.agents (
  id, world_id, zone_id, name, role_label, avatar, provider, external_id, desk_slot, active
)
select
  seed.id,
  world.id,
  seed.zone_id,
  seed.name,
  seed.role_label,
  seed.avatar,
  'grok-bot',
  seed.external_id,
  seed.desk_slot,
  true
from public.worlds world
cross join (
  values
    (
      '2e36ed18-c678-49af-abfd-0f3b8cd7c392'::uuid,
      'direction',
      'Bertrand',
      'Chef de cabinet : brief du matin, priorités, coordination des agents',
      '{"skin":"#f1c7a8","hair":"#2a211c","hairStyle":"short","beard":"stubble","glasses":"square","headwear":"none","shirt":"#1f2a44","pants":"#243044","shoes":"#1a1a1a","accent":"#c9a227"}'::jsonb,
      '2e36ed18-c678-49af-abfd-0f3b8cd7c392',
      'direction-01'
    ),
    (
      'e8647bea-acaa-48eb-b05f-8ce95ced5caa'::uuid,
      'direction',
      'Hector',
      'Mails, Slack et agenda, préparation des réunions, revue de la semaine',
      '{"skin":"#e0ac84","hair":"#1c1c1c","hairStyle":"wavy","beard":"none","glasses":"none","headwear":"headphones","shirt":"#2f5d73","pants":"#243044","shoes":"#1a1a1a","accent":"#d9e4f5"}'::jsonb,
      'e8647bea-acaa-48eb-b05f-8ce95ced5caa',
      'direction-02'
    ),
    (
      'dba180a7-e6d8-4653-b740-e148a96ecdfe'::uuid,
      'direction',
      'Sylvie',
      'Comptabilité Vilaoui et Recube',
      '{"skin":"#f6d7c3","hair":"#6a4a32","hairStyle":"bun","beard":"none","glasses":"round","headwear":"none","shirt":"#3c4f3a","pants":"#243044","shoes":"#1a1a1a","accent":"#e8d7b0"}'::jsonb,
      'dba180a7-e6d8-4653-b740-e148a96ecdfe',
      'direction-03'
    ),
    (
      'c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e'::uuid,
      'vilaoui',
      'Guèze',
      'Enseignement : supports, TP, QCM, grilles, suivi des rendus',
      '{"skin":"#f1c7a8","hair":"#4a3728","hairStyle":"short","beard":"goatee","glasses":"round","headwear":"none","shirt":"#3d6b8c","pants":"#243044","shoes":"#1a1a1a","accent":"#d9e4f5"}'::jsonb,
      'c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e',
      'vilaoui-01'
    ),
    (
      '0c082bc7-ce81-42f6-966f-d9c725349912'::uuid,
      'vilaoui',
      'Caroline',
      'Juridique et administratif',
      '{"skin":"#f6d7c3","hair":"#3b2416","hairStyle":"bun","beard":"none","glasses":"square","headwear":"none","shirt":"#6b4c7a","pants":"#243044","shoes":"#1a1a1a","accent":"#d9e4f5"}'::jsonb,
      '0c082bc7-ce81-42f6-966f-d9c725349912',
      'vilaoui-02'
    ),
    (
      'a853968a-5872-4e92-9c78-7a6941aff3dc'::uuid,
      'vilaoui',
      'Adèle',
      'Dev et produit : outils internes, QG, edtech',
      '{"skin":"#f6d7c3","hair":"#8a3b4a","hairStyle":"long","beard":"none","glasses":"none","headwear":"beret","shirt":"#2f6f4e","pants":"#243044","shoes":"#1a1a1a","accent":"#d9e4f5"}'::jsonb,
      'a853968a-5872-4e92-9c78-7a6941aff3dc',
      'vilaoui-03'
    ),
    (
      '5a8272ec-a110-40c8-af76-9085e0e711ec'::uuid,
      'recube',
      'Olivia',
      'Retours joueurs et data : irritants, demandes, KPI, écrans muraux',
      '{"skin":"#8d5524","hair":"#1a120c","hairStyle":"long","beard":"none","glasses":"round","headwear":"none","shirt":"#355c7d","pants":"#243044","shoes":"#1a1a1a","accent":"#d9e4f5"}'::jsonb,
      '5a8272ec-a110-40c8-af76-9085e0e711ec',
      'recube-ops-01'
    ),
    (
      'db0ed474-4b3e-4228-961a-93062a72d4d1'::uuid,
      'recube',
      'Rémi',
      'Suivi des prestataires',
      '{"skin":"#c68642","hair":"#0f0f0f","hairStyle":"short","beard":"stubble","glasses":"none","headwear":"beanie","shirt":"#3f6b5a","pants":"#243044","shoes":"#1a1a1a","accent":"#d9e4f5"}'::jsonb,
      'db0ed474-4b3e-4228-961a-93062a72d4d1',
      'recube-ops-02'
    ),
    (
      'e5e6ef64-7976-4b58-9c75-ecc9ea077e87'::uuid,
      'recube',
      'Julien',
      'Chef de projet NationsGlory Bedrock',
      '{"skin":"#e0ac84","hair":"#2a241c","hairStyle":"short","beard":"goatee","glasses":"none","headwear":"cap","shirt":"#8a3b2a","pants":"#243044","shoes":"#1a1a1a","accent":"#d9e4f5"}'::jsonb,
      'e5e6ef64-7976-4b58-9c75-ecc9ea077e87',
      'recube-ng-01'
    ),
    (
      '8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93'::uuid,
      'recube',
      'Mathilde',
      'Cheffe de projet Paladium Bedrock',
      '{"skin":"#f1c7a8","hair":"#6a3a28","hairStyle":"wavy","beard":"none","glasses":"round","headwear":"none","shirt":"#c46b4a","pants":"#243044","shoes":"#1a1a1a","accent":"#d9e4f5"}'::jsonb,
      '8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93',
      'recube-pb-01'
    ),
    (
      '8b636d3c-aa2f-45f0-8b7f-85970a260710'::uuid,
      'recube',
      'Thomas',
      'Chef de projet Paladium Java',
      '{"skin":"#c68642","hair":"#141414","hairStyle":"short","beard":"full","glasses":"square","headwear":"none","shirt":"#2c4a5e","pants":"#243044","shoes":"#1a1a1a","accent":"#d9e4f5"}'::jsonb,
      '8b636d3c-aa2f-45f0-8b7f-85970a260710',
      'recube-pj-01'
    )
) as seed(id, zone_id, name, role_label, avatar, external_id, desk_slot)
where world.slug = 'qg-3d'
on conflict (world_id, provider, external_id) do update set
  zone_id = excluded.zone_id,
  name = excluded.name,
  role_label = excluded.role_label,
  avatar = excluded.avatar,
  desk_slot = excluded.desk_slot,
  active = true;

update public.agents agent
set active = false
from public.worlds world
where world.id = agent.world_id
  and world.slug = 'qg-3d'
  and agent.external_id not in (
    '2e36ed18-c678-49af-abfd-0f3b8cd7c392',
    'e8647bea-acaa-48eb-b05f-8ce95ced5caa',
    'dba180a7-e6d8-4653-b740-e148a96ecdfe',
    'c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e',
    '0c082bc7-ce81-42f6-966f-d9c725349912',
    'a853968a-5872-4e92-9c78-7a6941aff3dc',
    '5a8272ec-a110-40c8-af76-9085e0e711ec',
    'db0ed474-4b3e-4228-961a-93062a72d4d1',
    'e5e6ef64-7976-4b58-9c75-ecc9ea077e87',
    '8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93',
    '8b636d3c-aa2f-45f0-8b7f-85970a260710'
  );

insert into public.agent_state (
  agent_id, world_id, status, needs_input, summary, reason, source, observed_at, seen_at
)
select
  agent.id,
  agent.world_id,
  seed.status,
  seed.status = 'needs_input',
  seed.summary,
  case when seed.status = 'needs_input' then 'validation' else '' end,
  'seed',
  now(),
  now()
from public.agents agent
join public.worlds world on world.id = agent.world_id
join (
  values
    ('2e36ed18-c678-49af-abfd-0f3b8cd7c392', 'working', 'Prépare le brief du matin et aligne les priorités.'),
    ('e8647bea-acaa-48eb-b05f-8ce95ced5caa', 'waiting_work', 'Disponible pour caler l''agenda et préparer une réunion.'),
    ('dba180a7-e6d8-4653-b740-e148a96ecdfe', 'working', 'Met à jour la synthèse comptable du mois.'),
    ('c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e', 'working', 'Prépare les supports et la grille du prochain TP.'),
    ('0c082bc7-ce81-42f6-966f-d9c725349912', 'needs_input', 'Attend ta validation sur un modèle de document interne.'),
    ('a853968a-5872-4e92-9c78-7a6941aff3dc', 'working', 'Avance sur les outils internes du QG.'),
    ('5a8272ec-a110-40c8-af76-9085e0e711ec', 'working', 'Met à jour les retours joueurs et les écrans muraux.'),
    ('db0ed474-4b3e-4228-961a-93062a72d4d1', 'waiting_work', 'Disponible pour un point prestataire.'),
    ('e5e6ef64-7976-4b58-9c75-ecc9ea077e87', 'working', 'Suit le lot NationsGlory Bedrock.'),
    ('8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93', 'needs_input', 'Attend ta validation sur le prochain jalon Paladium Bedrock.'),
    ('8b636d3c-aa2f-45f0-8b7f-85970a260710', 'done', 'A clos le point Paladium Java.')
) as seed(external_id, status, summary)
  on seed.external_id = agent.external_id
where world.slug = 'qg-3d'
  and agent.provider = 'grok-bot'
on conflict (agent_id) do update set
  status = excluded.status,
  needs_input = excluded.needs_input,
  summary = excluded.summary,
  reason = excluded.reason,
  source = excluded.source,
  observed_at = excluded.observed_at,
  seen_at = excluded.seen_at;
