# Buckets Storage

Créer ces buckets dans le projet Supabase avant d'utiliser les pièces jointes.

## chat-images

- Visibilité : publique en lecture
- Taille max : 10 Mo
- Types : `image/png`, `image/jpeg`, `image/webp`, `image/gif`
- Écriture : uniquement via la fonction `ingest`, action `upload_image`

## peer-files

- Visibilité : privée
- Taille max : 25 Mo
- 5 fichiers max par message inter-agents
- Téléchargement : URL signée 72 h (`sign_peer_file`)
- Upload : `upload_peer_file` ou URL signée `prepare_peer_upload`
- Les noms de fichiers sont nettoyés (`a-zA-Z0-9._-`)
