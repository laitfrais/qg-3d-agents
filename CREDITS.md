# Crédits des assets 3D

Tous les modèles et l'éclairage listés ici sont sous licence CC0 (domaine public).

## Mobilier

- **Furniture Kit** — Kenney (www.kenney.nl) — CC0 1.0 — https://kenney.nl/assets/furniture-kit
  Bureaux, chaises, écrans, claviers, portables, plantes, bibliothèques, lampes, fauteuil, canapé, table basse, tapis, fenêtre.
  Fichiers GLB repris depuis le miroir CC0 https://github.com/Hidencod/tge-assets (pack furniture-kit).

- **Furniture Bits** — Kay Lousberg (KayKit) — CC0 — https://kaylousberg.itch.io/furniture-bits
  Chaise `chair_A`, utilisée pour la file d'attente devant le bureau de Léo.

## Personnages

- **Ultimate Modular Men** et **Ultimate Modular Women** — Quaternius — CC0 1.0 — https://quaternius.com
  Personnages animés (Idle, Walk, Interact, Wave). Les tenues sont recolorées pour coller aux portraits.
  Hommes : export GLB du pack Ultimate Modular Men.
  Femmes : export GLB du même pack, via https://github.com/LuanDucate/Ducz.CharacterCreator (licence Quaternius CC0 jointe au dépôt).

Les animations du pack n'incluent pas de cycle assis dédié. La pose assise plie les jambes par-dessus Idle, Interact ou Wave.

## Éclairage

- **studio_small_03_1k.hdr** — Poly Haven — CC0 — https://polyhaven.com/a/studio_small_03

## Marques

Usage interne privé du QG de Léo. Les logos identifient les pôles ; ils ne présentent pas l'application comme un site officiel des jeux.

- **Recube** — marques fournies par Léo pour un usage interne privé : icône violette, version horizontale, et `logo-recube.png`. Les mêmes signes sont publiés sur `https://recube.gg/` (`favicon.svg`, `apple-touch-icon.png`). Couleur `#7c3aed`. Fichiers dans `public/brand/recube/`.
- **Paladium** — logo PNG officiel servi par Recube (`https://files.recube.gg/paladium/_assets/branding/logo-4NGP5DZG.png`) et pictogramme SVG du site `https://paladium-pvp.fr/`. Palette du site : `#ff5c00`, `#e0621b`, `#303030`, `#ffffff`. Fichiers dans `public/brand/paladium/`.
- **NationsGlory** — logo PNG officiel servi par Recube (`https://files.recube.gg/nationsglory/_assets/branding/logo-YVY2F8AG.png`) et icône `https://nationsglory.fr/favicon.svg`. Couleur `#6864ff`. Fichiers dans `public/brand/nationsglory/`.
- **Vilaoui** — le fichier joint par Léo (`logo-vilaoui.png`, V dégradé sur fond bleu nuit) n'était plus sur le disque au moment de l'intégration, et aucun logo public n'a été trouvé. La salle utilise un panneau au monogramme V, aux couleurs demandées (`#1e1b4b`, `#818cf8`), dans `public/brand/vilaoui/`. Ce n'est pas le fichier original.

## Voix

- **Piper** et **@diffusionstudio/vits-web** — synthèse dans le navigateur, licence MIT. https://github.com/diffusionstudio/vits-web
- **fr_FR-siwis-medium** — voix Piper entraînée par Rhasspy sur SIWIS (Université d'Édimbourg), CC BY 4.0. https://huggingface.co/rhasspy/piper-voices/tree/main/fr/fr_FR/siwis/medium
  Le modèle est téléchargé par le navigateur à la première annonce, puis conservé localement.

## Photos

Les portraits des agents viennent du stockage public du projet Supabase dédié et sont aussi servis depuis `public/avatars/`.

## Optimisation

Les GLB de `public/models/` ont été compressés avec glTF Transform (meshopt, textures WebP lorsque le modèle en contient).
