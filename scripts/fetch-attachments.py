#!/usr/bin/env python3
"""Télécharge les pièces jointes d'un message de la conversation (relais).

  fetch-attachments.py MESSAGE_ID [--out DIR]

MESSAGE_ID : leo_messages.id (ou agent_messages.id). Sans --out, les fichiers vont dans
/home/box/shared/qg/inbox-files/MESSAGE_ID/.

Accès : avec SUPABASE_SERVICE_ROLE_KEY (et SUPABASE_URL) lecture directe ; sinon ingest
(QG_INGEST_URL, token de Grok Bot ou d'Hector dans QG_AGENT_TOKEN, comme report.py).
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

import report

DEFAULT_ROOT = "/home/box/shared/qg/inbox-files"
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", re.I)


def rest(base: str, key: str, path: str, body: dict | None = None):
    request = urllib.request.Request(
        base + path,
        data=None if body is None else json.dumps(body).encode("utf-8"),
        method="GET" if body is None else "POST",
        headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        sys.stderr.write(f"Erreur HTTP {error.code}: {error.read().decode('utf-8', errors='replace')}\n")
        sys.exit(1)


def list_direct(base: str, key: str, message_id: str) -> list:
    columns = "select=id,storage_path,file_name,mime,size_bytes,duration_ms,transcript&order=created_at.asc"
    rows = rest(base, key, f"/rest/v1/chat_attachments?message_id=eq.{message_id}&{columns}")
    if not rows:
        # Identifiant d'un miroir agent_messages : les fichiers sont sur le message d'origine.
        mirror = rest(base, key, f"/rest/v1/agent_messages?id=eq.{message_id}&select=leo_message_id")
        if mirror and mirror[0].get("leo_message_id"):
            rows = rest(base, key, f"/rest/v1/chat_attachments?message_id=eq.{mirror[0]['leo_message_id']}&{columns}")
    for row in rows:
        signed = rest(
            base,
            key,
            "/storage/v1/object/sign/qg-chat/" + urllib.parse.quote(row["storage_path"]),
            {"expiresIn": 300},
        )
        row["url"] = base + "/storage/v1" + signed["signedURL"]
        row["name"] = row["file_name"]
    return rows


def safe_name(name: str, taken: set) -> str:
    base = re.sub(r"[\x00-\x1f\x7f]", "", os.path.basename(str(name).replace("\\", "/"))).lstrip(".").strip()
    stem, extension = os.path.splitext(base or "fichier")
    stem, extension = stem[:80], extension[:20]
    candidate, index = stem + extension, 2
    while candidate.lower() in taken:
        candidate, index = f"{stem}-{index}{extension}", index + 1
    taken.add(candidate.lower())
    return candidate


def download(url: str, target: str) -> None:
    parsed = urllib.parse.urlparse(url)
    if parsed.scheme != "https" and not (parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost")):
        sys.stderr.write("URL de téléchargement refusée.\n")
        sys.exit(1)
    partial = target + ".part"
    try:
        with urllib.request.urlopen(url, timeout=120) as response, open(partial, "wb") as handle:
            total = 0
            while chunk := response.read(65536):
                total += len(chunk)
                if total > report.MAX_FILE_BYTES:
                    raise OSError("fichier plus gros que prévu")
                handle.write(chunk)
        os.replace(partial, target)
    except (OSError, urllib.error.URLError) as error:
        if os.path.exists(partial):
            os.remove(partial)
        sys.stderr.write(f"Téléchargement impossible : {error}\n")
        sys.exit(1)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("message_id")
    parser.add_argument("--out", metavar="DIR", help="dossier de destination exact")
    args = parser.parse_args()
    # L'identifiant sert à construire un chemin et une requête : UUID strict.
    if not UUID.match(args.message_id):
        sys.stderr.write("MESSAGE_ID doit être un UUID.\n")
        sys.exit(2)

    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    base = os.environ.get("SUPABASE_URL", "").strip().rstrip("/")
    if key and base:
        items = list_direct(base, key, args.message_id)
    else:
        payload = {"type": "chat_attachments_get", "message_id": args.message_id}
        items = json.loads(report.call(payload, report.GROK_BOT_ID))["attachments"]

    out = args.out or os.path.join(DEFAULT_ROOT, args.message_id)
    result, taken = [], set()
    if items:
        os.makedirs(out, exist_ok=True)
    for item in items:
        target = os.path.join(out, safe_name(item["name"], taken))
        download(item["url"], target)
        result.append(
            {
                "path": os.path.abspath(target),
                "mime": item.get("mime"),
                "size_bytes": item.get("size_bytes"),
                "duration_ms": item.get("duration_ms"),
                "transcript": item.get("transcript"),
            }
        )
    print(json.dumps({"message_id": args.message_id, "files": result}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
