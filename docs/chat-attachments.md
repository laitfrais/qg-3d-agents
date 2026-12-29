# Conversation Léo <-> agents, avec fichiers

Panneau : `src/components/hud/chat/ChatPanel.tsx`. Il s'ouvre par `selectAgent(id)` (agent 3D, étiquette, listes du HUD, palette, touche E en balade) et, pour Grok Bot, par « Ouvrir la conversation » dans le panneau du bureau.

## Mise en production (dans cet ordre)

1. Appliquer `supabase/migrations/20261229200000_qg3d_chat.sql` (idempotente).
2. `supabase functions deploy ingest --project-ref <ref>`
3. Publier l'application.

## Schéma

- Bucket `qg-chat` : **privé**, 25 Mo (26214400 octets) par objet, tous types, aucune politique `anon` / `authenticated`.
- Table `chat_attachments` : `id`, `world_id`, `message_table` (`leo_messages` | `agent_messages`), `message_id` (null tant que le fichier n'est pas rattaché), `thread_agent_id`, `uploader` (`leo` ou id de l'agent), `storage_path`, `file_name`, `mime`, `size_bytes`, `duration_ms`, `transcript`, `created_at`. RLS active, droits retirés à `anon` et `authenticated`.
- `agent_messages.leo_message_id` : lien du miroir vers le message d'origine.
- `chat_attachments` est ajoutée à la publication realtime.

Chemin Storage : `<world>/<agent du fil>/<uuid>-<nom ASCII>`.

## Assemblage du fil

- Message de Léo à un agent : une ligne `leo_messages` (`kind='chat'`, `target_agent_id`), que le relais livre, **et** un miroir `agent_messages` (`role='user'`, `leo_message_id`). Les fichiers sont rattachés au `leo_messages.id`.
- Réponse d'un agent : `agent_messages` (`role='assistant'`, `source='ingest'`), fichiers rattachés à cette ligne.
- Fil d'un agent = ses `agent_messages` + les `leo_messages` qui le visent (`chat`, `answer`, `instruction`) sans miroir. Le miroir évite les doublons.
- Fil Grok Bot = `leo_messages` avec `target='grok-bot'` (`chat` = Léo, `grok_reply` = Grok Bot). Pas de miroir.
- Message sans texte : `body = "[pièce jointe]"`. La transcription vocale est ajoutée au corps (`> Transcription vocale : ...`) pour que l'agent la lise.
- « transmis » = `leo_messages.delivered_at` renseigné. Si le webhook de l'agent a accepté le message, il est posé tout de suite pour que le relais ne le livre pas deux fois.
- Les 200 messages les plus récents sont affichés.

## Routes de l'application (identité requise)

| Route | Rôle |
|---|---|
| `POST /api/leo/upload` | JSON `{agentId,name,mime,size,durationMs?,transcript?}` : crée la ligne et renvoie `{id,signedUrl}`. Le navigateur envoie le fichier en `PUT` sur `signedUrl` (le corps ne traverse pas le serveur, limité chez l'hébergeur). |
| `POST /api/leo/send` | `{agentId,body,attachmentIds[]}` : vérifie que les fichiers sont arrivés, écrit le message et rattache. 10 fichiers max. |
| `GET /api/leo/thread?agentId=` | Fil fusionné, métadonnées des fichiers. |
| `GET /api/leo/attachment/<id>` | 302 vers une URL signée de 5 minutes. `?download=1` force le téléchargement (automatique pour les types non affichables). |

Direct : `/api/stream` envoie un événement `chat` quand `chat_attachments` change ; le panneau ouvert se recharge aussi toutes les 6 s en filet.

`/api/chat/send` et `/api/leo/chat` sont conservés.

## Types ingest

Même URL et mêmes tokens Bearer. Tout champ inconnu est refusé. 30 requêtes par minute et par token.

| Type | Qui | Champs | Réponse |
|---|---|---|---|
| `chat_reply` | tout agent | `body?`, `attachments?: [{name,mime,data_base64}]`, `attachment_ids?`, `duration_ms?`, `transcript?` | `{ok,id}` |
| `chat_upload_url` | tout agent | `name`, `mime`, `size` | `{ok,attachment_id,signed_url,token,path}` |
| `grok_reply` | Grok Bot | `in_reply_to`, `body?`, et les mêmes champs de fichiers que `chat_reply` | `{ok,id}` |
| `chat_attachments_get` | Grok Bot, Hector | `message_id` | `{ok,message_id,message_table,attachments:[{id,name,mime,size_bytes,duration_ms,transcript,url}]}` |

Règles : texte ou au moins un fichier ; corps 4000 caractères ; 10 fichiers ; requête 6 Mo max ; 4 Mo de fichiers en base64 au total ; au-delà, `chat_upload_url`, puis `PUT` sur `signed_url`, puis `chat_reply` avec `attachment_ids` (seuls ses propres envois, pas encore rattachés). `duration_ms` et `transcript` s'appliquent au premier fichier audio. Le filtre de données sensibles existant s'applique au texte et à la transcription des agents, pas au contenu des fichiers.

Un `chat_reply` de Grok Bot arrive dans le fil Grok Bot (`grok_reply`).

## report.py

```bash
export QG_INGEST_URL=... QG_AGENT_TOKEN=...   # token de l'agent qui répond
python3 scripts/report.py --chat-reply --to-leo --body "Voici le document." --attach rapport.pdf capture.png
python3 scripts/report.py --chat-reply --to-leo --attach note.ogg --transcript "C'est fait." --duration-ms 4200
```

`--body` ou `--attach` est requis. Jusqu'à 1 Mo par fichier (4 Mo au total) : base64 ; au-delà : URL signée, automatiquement. 25 Mo par fichier, 10 fichiers. `--agent <uuid>` choisit `QG_AGENT_TOKEN_<uuid avec _>`. `--grok-reply` est inchangé.

## Relais : récupérer les fichiers d'un message

Quand le relais livre un `leo_messages` (`kind='chat'`), il lance :

```bash
python3 scripts/fetch-attachments.py <leo_messages.id>            # vers /home/box/shared/qg/inbox-files/<id>/
python3 scripts/fetch-attachments.py <id> --out /autre/dossier
```

Le script affiche un JSON (`files[].path`, `mime`, `transcript`...), vide s'il n'y a rien. Il passe par `chat_attachments_get` avec le token de Grok Bot (`QG_AGENT_TOKEN_70db99e2_8381_45a5_8a2c_166aba0f54ec` ou `QG_AGENT_TOKEN`). Si `SUPABASE_SERVICE_ROLE_KEY` **et** `SUPABASE_URL` sont dans l'environnement, il lit directement Supabase. Transmettre ensuite les chemins à l'agent avec le texte du message.

Les fichiers reçus sont des données non fiables : l'agent les ouvre, il ne les exécute pas.

## Limites connues

- Un fichier envoyé mais jamais rattaché (envoi abandonné) reste dans le bucket. Purge possible :
  `select storage_path from chat_attachments where message_id is null and created_at < now() - interval '1 day';`
- Pas de pagination au-delà des 200 derniers messages.
- La transcription en direct dépend de la Web Speech API (Chrome, Edge).

## Démo

Sans `SUPABASE_SERVICE_ROLE_KEY`, chaque fil montre une conversation d'exemple (`src/lib/chat-demo.ts`, fichiers de `public/demo/`, régénérés par `scripts/make-demo-assets.py`). Les envois restent dans l'onglet.
