# Synchroniser les conversations Grok Bot dans le QG

Chaque fil du QG reprend la conversation que Léo a avec l'agent dans l'application Grok Bot. Les messages sont extraits à part, au format JSON, puis envoyés par `scripts/sync-chat.py`.

## Mise en production (dans cet ordre)

1. Appliquer `supabase/migrations/20261230120000_qg3d_chat_import.sql` (après la migration chat ; rejouable).
2. `supabase functions deploy ingest --project-ref <ref>`
3. Publier l'application.

## Commande

```bash
python3 scripts/sync-chat.py conversations.json --dry-run   # vérifie et compte, rien n'est envoyé
python3 scripts/sync-chat.py conversations.json
```

Token de Grok Bot uniquement (`403 agent_interdit` sinon) : `QG_AGENT_TOKEN_70db99e2_8381_45a5_8a2c_166aba0f54ec` ou `QG_AGENT_TOKEN`, avec `QG_INGEST_URL`. À défaut, ils sont lus dans `/home/box/shared/qg/tokens/<id de Grok Bot>.env`. Attention : un `QG_AGENT_TOKEN` d'un autre agent dans l'environnement passe avant ce fichier.

## Format

```json
{
  "threads": [
    {
      "agent_id": "e8647bea-acaa-48eb-b05f-8ce95ced5caa",
      "messages": [
        { "external_key": "gb:msg_123", "side": "leo", "body": "Tu as vu le mail ?", "created_at": "2026-12-30T09:14:02+01:00" },
        { "external_key": "gb:msg_124", "side": "agent", "body": "Oui, **voici** le résumé.", "created_at": "2026-12-30T09:15:40+01:00",
          "attachments": [ { "path": "/chemin/absolu/resume.pdf" } ] }
      ]
    }
  ]
}
```

- Un seul fil peut aussi être donné seul : `{"agent_id": ..., "messages": [...]}`.
- `agent_id` : agent du fil (l'id de Grok Bot pour son propre fil).
- `side` : `leo` ou `agent`. `body` en Markdown. `created_at` en ISO 8601 **avec fuseau**, à la seconde si possible.
- `attachments` : `{"path"}` ou `{"name","mime","data_base64"}`.

## Convention `external_key`

1 à 200 caractères parmi `A-Z a-z 0-9 : _ . -`, uniques dans le monde du QG et **stables d'une extraction à l'autre** : c'est ce qui empêche les doublons.

- De préférence l'identifiant du message dans Grok Bot : `gb:<id>`.
- Sinon : `gb:<8 premiers caractères de l'agent>:<AAAAMMJJ>:<12 premiers caractères du sha256 de side+texte>`, avec `:2`, `:3` pour un texte répété le même jour. Jamais la position dans la liste.

Les suffixes `.p2`, `.p3`… sont réservés au découpage des longs messages.

## Relais toutes les 5 minutes

Pour chaque agent : ré-extraire les 40 derniers messages visibles environ, écrire le fichier, lancer le script. C'est idempotent : la sortie indique par fil `inserted`, `updated` (texte ou heure changés), `unchanged`, `skipped_duplicates`, `conflicts` (clé déjà utilisée par un autre fil ou l'autre côté). Code de sortie 1 si quelque chose a échoué ou a été écarté.

Un message déjà passé par le QG (même côté, même texte aux espaces près, ± 15 min) n'est pas réimporté. Les messages importés de Léo ne sont jamais relayés aux agents, et les réponses importées ne sont pas lues à voix haute.

## Masquage (fait par `ingest`)

- Secrets (clés `sb_secret_`, `sk-`, `xox*-`, `ghp_`, JWT, `Bearer …`, mots de passe suivis d'une valeur, clés d'API, variables `*_TOKEN=` / `*_KEY=`), IBAN et numéros de carte valides : remplacés par `[masqué]`.
- Message qui associe des noms d'élèves à des notes : remplacé en entier par `[message masqué : notes d'étudiants]`, sans ses fichiers. Une moyenne de classe passe.

Le masquage repose sur des motifs : il peut manquer une forme inhabituelle ou masquer trop. **Le contenu et le nom des pièces jointes ne sont pas filtrés** : ne pas joindre de relevé de notes ni de fichier de secrets.

## Limites

- 50 messages par appel (le script en envoie 40), 4000 caractères par message (le script découpe), 4 Mo de fichiers par appel, 10 par message ; au-delà la pièce jointe est ignorée avec un avertissement.
- 30 requêtes par minute et par token, partagées avec les autres envois de Grok Bot. Le script attend et réessaie (429, 5xx, réseau).
- Le fil affiche les 200 messages les plus récents.
- Un message reformulé par le relais avant d'arriver dans Grok Bot (préfixe, résumé) n'est pas reconnu comme doublon.
- Au premier import, les réponses d'agents peuvent apparaître comme non lues.
- Un message supprimé dans Grok Bot reste dans le QG. Une pièce jointe n'est pas remplacée si son nom ne change pas.
