#!/usr/bin/env python3
"""Envoie le statut d'un agent vers l'Edge Function ingest du QG 3D."""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request

STATUSES = (
    "Disponible",
    "En cours",
    "Attend ta validation",
    "Bloqué",
    "Terminé",
    "En pause",
    "Absent",
)


def token_for(agent: str) -> str:
    specific = os.environ.get("QG_AGENT_TOKEN_" + agent.replace("-", "_").upper(), "").strip()
    if specific:
        return specific
    # UUID env names cannot start with a digit after the prefix; also accept the raw id.
    raw = os.environ.get("QG_AGENT_TOKEN_" + agent.replace("-", "_"), "").strip()
    if raw:
        return raw
    shared = os.environ.get("QG_AGENT_TOKEN", "").strip()
    if shared:
        return shared
    sys.stderr.write(
        "Token manquant : définir QG_AGENT_TOKEN ou QG_AGENT_TOKEN_<ID> "
        "(tirets de l'UUID remplacés par des underscores).\n"
    )
    sys.exit(2)


def main() -> None:
    parser = argparse.ArgumentParser(description="Remonte le statut d'un agent vers le QG 3D.")
    parser.add_argument("--agent", required=True, help="external_id UUID de l'agent")
    parser.add_argument("--status", required=True, choices=STATUSES)
    parser.add_argument("--summary", required=True)
    parser.add_argument("--link")
    parser.add_argument("--idempotency-key")
    args = parser.parse_args()

    ingest_url = os.environ.get("QG_INGEST_URL", "").strip()
    if not ingest_url:
        sys.stderr.write("QG_INGEST_URL manquant.\n")
        sys.exit(2)

    payload = {
        "agent": args.agent,
        "status": args.status,
        "summary": args.summary,
    }
    if args.link:
        payload["link"] = args.link
    if args.idempotency_key:
        payload["idempotency_key"] = args.idempotency_key

    request = urllib.request.Request(
        ingest_url,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={
            "Authorization": f"Bearer {token_for(args.agent)}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            raw = response.read().decode("utf-8")
            print(raw if raw else json.dumps({"ok": True}))
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        sys.stderr.write(f"Erreur HTTP {error.code}: {detail}\n")
        sys.exit(1)
    except urllib.error.URLError as error:
        sys.stderr.write(f"Edge Function injoignable : {error.reason}\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
