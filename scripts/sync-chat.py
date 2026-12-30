#!/usr/bin/env python3
"""Importe dans le QG les conversations de l'application Grok Bot (ingest « chat_import »).

  python3 sync-chat.py FICHIER.json [--dry-run]

Format et règles : docs/SYNC-CHAT.md. Relançable sans risque de doublon.
Token de Grok Bot : QG_AGENT_TOKEN_<ID> ou QG_AGENT_TOKEN, sinon le fichier de tokens.
"""

from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta

GROK_BOT_ID = "70db99e2-8381-45a5-8a2c-166aba0f54ec"
TOKEN_DIR = "/home/box/shared/qg/tokens"
# Limites de la fonction ingest (marge gardée sur la requête de 6 Mo et le corps de 4000).
BATCH_MESSAGES = 40
BATCH_BYTES = 5_500_000
INLINE_BYTES = 4 * 1024 * 1024
MAX_ATTACHMENTS = 10
PART_CHARS = 3800
ATTEMPTS = 5
KEY = re.compile(r"[A-Za-z0-9:_.\-]{1,200}")
UUID = re.compile(r"[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}")


def warn(text: str) -> None:
    sys.stderr.write(text + "\n")


def token_file() -> dict:
    values = {}
    path = os.path.join(os.environ.get("QG_TOKEN_DIR", "").strip() or TOKEN_DIR, GROK_BOT_ID + ".env")
    try:
        with open(path, encoding="utf-8") as handle:
            for line in handle:
                name, sep, value = line.strip().removeprefix("export ").partition("=")
                if sep and not name.startswith("#"):
                    values[name.strip()] = value.strip().strip("\"'")
    except OSError:
        pass
    return values


def credentials() -> tuple[str, str]:
    suffix = GROK_BOT_ID.replace("-", "_")
    names = ("QG_AGENT_TOKEN_" + suffix.upper(), "QG_AGENT_TOKEN_" + suffix, "QG_AGENT_TOKEN")
    stored = token_file()
    url = os.environ.get("QG_INGEST_URL", "").strip() or stored.get("QG_INGEST_URL", "")
    token = next((os.environ[n].strip() for n in names if os.environ.get(n, "").strip()), "")
    token = token or next((stored[n] for n in names if stored.get(n)), "")
    if not url or not token:
        warn(f"QG_INGEST_URL ou token de Grok Bot manquant (environnement ou {TOKEN_DIR}).")
        sys.exit(2)
    return url, token


def split_body(text: str) -> list[str]:
    """Coupe les longs messages aux sauts de ligne ou aux espaces (jamais au milieu d'un mot si possible)."""
    parts = []
    while len(text) > PART_CHARS:
        cut = text.rfind("\n", PART_CHARS // 2, PART_CHARS)
        if cut < 0:
            cut = text.rfind(" ", PART_CHARS // 2, PART_CHARS)
        if cut < 0:
            cut = PART_CHARS
        parts.append(text[:cut].strip())
        text = text[cut:].strip()
    parts.append(text)
    return [part for part in parts if part]


def load_file(item: dict) -> tuple[dict, int] | None:
    try:
        if "path" in item:
            with open(item["path"], "rb") as handle:
                raw = handle.read(INLINE_BYTES + 1)
            name = item.get("name") or os.path.basename(item["path"])
            mime = item.get("mime") or mimetypes.guess_type(name)[0] or "application/octet-stream"
        else:
            raw = base64.b64decode(item["data_base64"], validate=True)
            name = item["name"]
            mime = item.get("mime") or "application/octet-stream"
    except (OSError, KeyError, TypeError, ValueError) as error:
        warn(f"  pièce jointe ignorée (illisible) : {error}")
        return None
    if not raw or len(raw) > INLINE_BYTES:
        warn(f"  pièce jointe ignorée (vide ou plus de 4 Mo) : {name}")
        return None
    return {"name": name, "mime": mime, "data_base64": base64.b64encode(raw).decode("ascii")}, len(raw)


def prepare(messages: list) -> tuple[list, int]:
    """Valide, trie par date, découpe. Renvoie [(message, octets de fichiers)] et le nombre d'écartés."""
    valid, rejected = [], 0
    seen = set()
    for index, message in enumerate(messages):
        try:
            key = message["external_key"]
            side = message["side"]
            body = str(message.get("body") or "").strip()
            created = datetime.fromisoformat(message["created_at"].replace("Z", "+00:00"))
            attachments = message.get("attachments") or []
            if not KEY.fullmatch(key) or key in seen or side not in ("leo", "agent") or created.tzinfo is None:
                raise ValueError("external_key (unique), side ou created_at (avec fuseau) invalide")
            if not body and not attachments:
                raise ValueError("message vide")
        except (KeyError, TypeError, ValueError, AttributeError) as error:
            warn(f"  message {index + 1} écarté : {error}")
            rejected += 1
            continue
        seen.add(key)
        valid.append((created, index, key, side, body or "[pièce jointe]", attachments))
    valid.sort(key=lambda entry: (entry[0], entry[1]))

    ready, previous = [], None
    for created, _, key, side, body, attachments in valid:
        files = [loaded for loaded in map(load_file, attachments[:MAX_ATTACHMENTS]) if loaded]
        if len(attachments) > MAX_ATTACHMENTS:
            warn(f"  {key} : {MAX_ATTACHMENTS} pièces jointes maximum, le reste est ignoré")
        kept, size = [], 0
        for entry, length in files:
            if size + length > INLINE_BYTES:
                warn(f"  pièce jointe ignorée (plus de 4 Mo pour le message) : {entry['name']}")
                continue
            kept.append(entry)
            size += length
        for part, text in enumerate(split_body(body)):
            part_key = key if part == 0 else f"{key}.p{part + 1}"
            if not KEY.fullmatch(part_key):
                warn(f"  clé trop longue pour découper : {key}")
                rejected += 1
                break
            # Heures identiques (précision à la minute) : 1 ms d'écart garde l'ordre du fichier.
            stamp = created
            if previous is not None and stamp <= previous:
                stamp = previous + timedelta(milliseconds=1)
            previous = stamp
            message = {"external_key": part_key, "side": side, "body": text, "created_at": stamp.isoformat(timespec="milliseconds")}
            if part == 0 and kept:
                message["attachments"] = kept
                ready.append((message, size))
            else:
                ready.append((message, 0))
    return ready, rejected


def batches(ready: list):
    batch, inline, weight = [], 0, 0
    for message, size in ready:
        length = len(json.dumps(message).encode("utf-8"))
        if batch and (len(batch) >= BATCH_MESSAGES or inline + size > INLINE_BYTES or weight + length > BATCH_BYTES):
            yield batch
            batch, inline, weight = [], 0, 0
        batch.append(message)
        inline += size
        weight += length
    if batch:
        yield batch


def send(url: str, token: str, payload: dict) -> dict:
    """Réessaie les erreurs passagères ; l'import est idempotent."""
    data = json.dumps(payload).encode("utf-8")
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    base = float(os.environ.get("QG_SYNC_RETRY_SECONDS", "") or 5)
    for attempt in range(1, ATTEMPTS + 1):
        request = urllib.request.Request(url, data=data, method="POST", headers=headers)
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                return json.loads(response.read().decode("utf-8"))
        except urllib.error.HTTPError as error:
            detail = f"HTTP {error.code} {error.read().decode('utf-8', errors='replace')[:200]}"
            retry = error.code == 429 or error.code >= 500
            # 30 requêtes par minute et par token : attendre la fenêtre suivante.
            delay = base * 4 if error.code == 429 else base * attempt
        except (urllib.error.URLError, TimeoutError, ConnectionError, ValueError) as error:
            detail, retry, delay = str(error), True, base * attempt
        if not retry or attempt == ATTEMPTS:
            raise RuntimeError(detail)
        time.sleep(delay)
    raise RuntimeError("échec")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("file", help="conversations au format JSON (- pour l'entrée standard)")
    parser.add_argument("--dry-run", action="store_true", help="vérifie et compte sans rien envoyer")
    args = parser.parse_args()
    try:
        if args.file == "-":
            data = json.load(sys.stdin)
        else:
            with open(args.file, encoding="utf-8") as handle:
                data = json.load(handle)
        threads = data["threads"] if "threads" in data else [data]
        if not isinstance(threads, list):
            raise ValueError("threads doit être un tableau")
    except (OSError, ValueError, TypeError, KeyError) as error:
        warn(f"JSON illisible : {error}")
        sys.exit(2)

    url, token = ("", "") if args.dry_run else credentials()
    failed = False
    for thread in threads:
        agent = thread.get("agent_id") if isinstance(thread, dict) else None
        messages = thread.get("messages") if isinstance(thread, dict) else None
        if not isinstance(agent, str) or not UUID.fullmatch(agent) or not isinstance(messages, list):
            warn("Fil écarté : agent_id (UUID) et messages sont requis.")
            failed = True
            continue
        ready, rejected = prepare(messages)
        failed = failed or rejected > 0
        counts = {"inserted": 0, "updated": 0, "unchanged": 0, "skipped_duplicates": 0, "conflicts": 0}
        errors = 0
        sizes = []
        for batch in batches(ready):
            sizes.append(len(batch))
            if args.dry_run:
                continue
            try:
                result = send(url, token, {"type": "chat_import", "agent_id": agent, "messages": batch})
                for name in counts:
                    counts[name] += int(result.get(name, 0))
            except RuntimeError as error:
                warn(f"  {agent} : envoi refusé : {error}")
                errors += len(batch)
                failed = True
        if args.dry_run:
            print(f"{agent} : {len(ready)} message(s) en {len(sizes)} envoi(s), {rejected} écarté(s) [dry-run]")
        else:
            detail = ", ".join(f"{name}={value}" for name, value in counts.items())
            print(f"{agent} : {detail}, écartés={rejected}, en échec={errors}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
