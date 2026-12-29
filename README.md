# QG 3D des agents IA

Application web qui montre, dans un bureau 3D, l'état d'une équipe d'agents, permet de discuter avec chacun et met en scène leurs visites, actions et réunions.

Sans variables Supabase, le front démarre sur le jeu de données local (`src/lib/seed-world.ts`) et le mode démo. Aucune écriture réseau n'est faite dans ce mode.

## Lancer en local

```bash
npm install
npm run dev
```

Ouvrir `http://localhost:3000`. La scène se charge côté client. `Ctrl/Cmd + K` ouvre la palette de commandes.

Vérifier les trajets vers les boîtes aux lettres :

```bash
npm run test:nav
```

## Brancher Supabase

1. Créer un projet Supabase.
2. Appliquer les fichiers de `supabase/migrations/` dans l'ordre des noms.
3. Créer le bucket public `chat-images` (10 Mo, PNG/JPEG/WebP/GIF) et le bucket privé `peer-files` (25 Mo, URL signées 72 h).
4. Déployer la fonction : `supabase functions deploy ingest`.
5. La migration `20261229110000_qg3d_team.sql` crée le monde `qg-3d`, le déclare comme monde publié, puis insère les 11 agents et leurs états initiaux. Ajouter ensuite une clé d'ingestion :

```sql
insert into ingest_keys (world_id, key_hash, scopes)
select
  id,
  encode(digest('<clé-en-clair>', 'sha256'), 'hex'),
  array['agent.state', 'metric.point', 'chat.message']
from worlds
where slug = 'qg-3d';
```

6. Renseigner les variables d'environnement du serveur Next.js :

| Variable | Rôle |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL publique du projet |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Clé anonyme, lecture RLS |
| `NEXT_PUBLIC_WORLD_ID` | Identifiant du monde |
| `SUPABASE_SERVICE_ROLE_KEY` | Écritures serveur |
| `INGEST_URL` | URL de la fonction `ingest` |
| `INGEST_KEY` | Clé d'ingestion en clair, côté serveur uniquement |
| `WEBHOOK_FALLBACK_URL` | Webhook de repli |
| `WEBHOOK_SIGNING_SECRET` | Secret HMAC obligatoire des webhooks sortants |

La liste des agents affichés vient du seed. Un agent seulement présent en base n'apparaît pas dans la scène. Le layout distant n'est adopté que s'il couvre les bureaux et zones du seed.

## Brancher un agent

Installer `scripts/report.py` et un fichier `~/.qg3d/config.json` en droits `600` :

```json
{
  "ingest_url": "https://<projet>.supabase.co/functions/v1/ingest",
  "ingest_key": "<clé>",
  "peer_url": "https://<qg>/api/peer",
  "register_url": "https://<qg>/api/webhooks/register"
}
```

Consigne à donner à chaque agent :

- `working` dès le début d'une tâche de fond ;
- `needs_input` quand il attend une réponse ;
- `done` uniquement avec la réponse finale, jamais depuis un sous-agent ;
- recopier chaque réponse finale avec `chat-mirror` ;
- après un message à un collègue, envoyer `contact`.

Exemples :

```bash
python3 scripts/report.py state --provider grok-bot --external-id 2e36ed18-c678-49af-abfd-0f3b8cd7c392 --status working --summary "Brief du matin"
python3 scripts/report.py chat-reply --provider grok-bot --external-id a853968a-5872-4e92-9c78-7a6941aff3dc --content "C'est prêt." --status done
python3 scripts/report.py contact --provider grok-bot --external-id 2e36ed18-c678-49af-abfd-0f3b8cd7c392 --to e8647bea-acaa-48eb-b05f-8ce95ced5caa --summary "Point agenda"
python3 scripts/report.py meeting --provider grok-bot --external-id 2e36ed18-c678-49af-abfd-0f3b8cd7c392 --reason "Point hebdo"
python3 scripts/report.py bots
```

Les contacts, actions et réunions voyagent comme des messages de chat préfixés (`[peer_contact]`, `[npc_action]`, `[global_meeting]`). Le front les retire des fils et des non-lus, puis joue l'animation s'ils ont moins de 60 secondes.

## Données

Supabase ne stocke qu'un résumé d'activité et un lien. Les noms d'élèves, les notes et les données bancaires n'y sont jamais écrits. Toutes les tables ont RLS. La clé `service_role` reste uniquement côté serveur.

## Accès

L'application publiée s'appuie sur la connexion Grok Bot. Il n'y a pas d'écran de mot de passe propre à l'application. Les routes appelées par les agents restent protégées par la clé d'ingestion.
