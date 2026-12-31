# QG 3D des agents IA

Application web privée qui montre, dans un bureau 3D, l'état des 11 agents, permet de discuter avec chacun et met en scène leurs statuts.

Sans `SUPABASE_SERVICE_ROLE_KEY`, le front démarre en mode démo local et affiche un bandeau. Les statuts de démo ne sont pas ceux de la production.

L'URL et la clé publishable du projet dédié sont dans `src/lib/supabase-public.ts`. La clé `service_role` reste uniquement côté serveur.

L'interface 2D utilise shadcn/ui, lucide-react et un thème sombre. Les crédits des modèles 3D sont dans `CREDITS.md`. Le HUD propose un mode « Qualité basse ».

## Lancer en local

```bash
npm install
npm run dev
```

Ouvrir `http://localhost:3000`. `Ctrl/Cmd + K` ouvre la palette. `4` ouvre la balade : flèches ou ZQSD/WASD, glisser pour regarder, Maj pour courir, E près d’un agent pour lui parler, Échap ou `1` pour revenir au bureau.

Pour parler : maintenir `V` ou `Espace`, ou le bouton micro. Relâcher envoie la phrase. Un prénom en tête (« Sylvie, … », « Grok, … ») choisit le destinataire. Sinon, c’est l’agent sélectionné, celui au bureau, ou Grok Bot. Chrome ou Edge sont nécessaires.

Seule l'annonce d'arrivée dans la file est lue avec Piper, dans le navigateur, voix `fr_FR-siwis-medium`. Le modèle se télécharge à la première annonce et reste dans le stockage privé du navigateur. Si Piper ne peut pas charger, la phrase passe à la meilleure voix française installée : d'abord un nom contenant Natural ou Online, puis Google français, puis toute voix fr-FR, à vitesse 0,95 et volume 0,8. Les autres lectures restent sur cette voix du navigateur. Aucune clé ElevenLabs n'est utilisée.

```bash
npm test
```

## Déploiement Supabase

Projet : `nzgjegjysjaxjxlomjxf`, région `eu-west-3`, URL `https://nzgjegjysjaxjxlomjxf.supabase.co`.

Appliquer les migrations dans cet ordre :

1. `supabase/migrations/20261228120000_qg3d_init.sql`
2. `supabase/migrations/20261229100000_qg3d_harden.sql`
3. `supabase/migrations/20261229110000_qg3d_team.sql`
4. `supabase/migrations/20261229120000_qg3d_prod.sql`
5. `supabase/migrations/20261229130000_qg3d_office.sql`
6. `supabase/migrations/20261229180000_qg3d_inbox.sql`
7. `supabase/migrations/20261229200000_qg3d_chat.sql` (conversation avec fichiers : voir `docs/chat-attachments.md`)
8. `supabase/migrations/20261230100000_qg3d_inbox_mail.sql` (source « mail » de la liste d'attente ; à appliquer avant de redéployer `ingest`)
9. `supabase/migrations/20261230190000_qg3d_team_members.sql` (équipe humaine ; à appliquer avant de redéployer `ingest`)

La dernière migration est idempotente : colonnes `avatar_url` et `short_role`, historique des statuts, validations en attente, tokens hashés, limite de débit, lecture navigateur retirée. Les 11 agents sont réinsérés. Tant qu'un agent n'a pas envoyé de rapport, son statut reste Absent.

Déployer l'Edge Function :

```bash
supabase functions deploy ingest --project-ref nzgjegjysjaxjxlomjxf
```

Chemin : `supabase/functions/ingest/`.

Secrets attendus par l'Edge Function, fournis par Supabase :

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`

Les agents appellent `https://nzgjegjysjaxjxlomjxf.supabase.co/functions/v1/ingest`. Cette URL reste joignable même si l'application publiée est privée.

## Secrets de l'application

| Variable | Rôle |
|---|---|
| `SUPABASE_SERVICE_ROLE_KEY` | Lecture et écriture serveur. Jamais exposée au navigateur. Accepte l'ancien JWT `service_role` et le nouveau format `sb_secret_...`, passé tel quel à `createClient`. |

L'application lit les statuts côté serveur, après la connexion Grok Bot, puis les pousse au navigateur. La clé publishable ne sert pas à lire les tables.

## Tokens d'agents

Après les migrations, générer les tokens. Chaque token n'est affiché qu'une fois.

```bash
export SUPABASE_URL=https://nzgjegjysjaxjxlomjxf.supabase.co
export SUPABASE_SERVICE_ROLE_KEY=...
python3 scripts/qg-tokens.py
python3 scripts/qg-tokens.py --agent 2e36ed18-c678-49af-abfd-0f3b8cd7c392 --rotate
```

## Envoyer un statut

```bash
export QG_INGEST_URL=https://nzgjegjysjaxjxlomjxf.supabase.co/functions/v1/ingest
export QG_AGENT_TOKEN=...
python3 scripts/report.py --agent 2e36ed18-c678-49af-abfd-0f3b8cd7c392 --status "En cours" --summary "Brief du matin" --link "https://example.com/brief"
python3 scripts/report.py --agent 0c082bc7-ce81-42f6-966f-d9c725349912 --status "Attend ta validation" --summary "Document prêt" --question "Tu valides la version courte ?"
python3 scripts/report.py --agent 0c082bc7-ce81-42f6-966f-d9c725349912 --validation-title "Modèle interne" --validation-summary "Version courte à relire." --kind document --link "https://example.com/document"
python3 scripts/report.py --grok-reply --in-reply-to MESSAGE_ID --body "Bien reçu."
```

Actions ingest supplémentaires, même URL, token de l'agent :

```json
{"type":"validation","agent":"<uuid>","title":"Modèle interne","summary":"Version courte à relire.","kind":"document","link":"https://example.com/document"}
{"type":"grok_reply","in_reply_to":"<leo_messages.id>","body":"Bien reçu."}
```

`grok_reply` exige le token dédié de Grok Bot (`70db99e2-8381-45a5-8a2c-166aba0f54ec`). Le champ `question` est optionnel, 500 caractères max.

Le token peut aussi être dans `QG_AGENT_TOKEN_<ID>`, avec les tirets de l'UUID remplacés par des underscores.

Statuts acceptés : Disponible, En cours, Attend ta validation, Bloqué, Terminé, En pause, Absent.

Le résumé est court. Le lien est optionnel. Aucune donnée Recube détaillée, aucun nom ou note d'étudiant, aucune donnée bancaire.

Un agent silencieux depuis plus de 4 heures est grisé. `QG_STALE_HOURS` change ce délai.

Pour poser une photo plus tard :

```sql
update agents
set avatar_url = 'https://...'
where external_id = '2e36ed18-c678-49af-abfd-0f3b8cd7c392';
```

Le tiroir et la palette affichent l'image, sinon les initiales.

## Données

Supabase ne stocke qu'un résumé d'activité et un lien. Les noms d'élèves, les notes et les données bancaires n'y sont jamais écrits. Toutes les tables ont RLS. La clé `service_role` reste uniquement côté serveur et dans l'Edge Function.

## Accès

L'application publiée s'appuie sur la connexion Grok Bot. Il n'y a pas d'écran de mot de passe propre à l'application. Les agents écrivent via l'Edge Function, pas via l'application privée.
