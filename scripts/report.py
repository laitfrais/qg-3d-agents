#!/usr/bin/env python3
"""Envoie le statut, un dossier ou une réponse Grok Bot vers l'Edge Function ingest."""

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
KINDS = ("mail", "facture", "document", "autre")
GROK_BOT_ID = "70db99e2-8381-45a5-8a2c-166aba0f54ec"


def token_for(agent: str) -> str:
    specific = os.environ.get("QG_AGENT_TOKEN_" + agent.replace("-", "_").upper(), "").strip()
    if specific:
        return specific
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


def post(payload: dict, agent: str) -> None:
    ingest_url = os.environ.get("QG_INGEST_URL", "").strip()
    if not ingest_url:
        sys.stderr.write("QG_INGEST_URL manquant.\n")
        sys.exit(2)
    request = urllib.request.Request(
        ingest_url,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={
            "Authorization": f"Bearer {token_for(agent)}",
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


def main() -> None:
    parser = argparse.ArgumentParser(description="Remonte un statut, un dossier ou une réponse Grok Bot.")
    parser.add_argument("--agent", help="external_id UUID de l'agent")
    parser.add_argument("--status", choices=STATUSES)
    parser.add_argument("--summary")
    parser.add_argument("--question", help="Question orale, 500 caractères max. Sinon le résumé est utilisé.")
    parser.add_argument("--link")
    parser.add_argument("--idempotency-key")
    parser.add_argument("--validation-title")
    parser.add_argument("--validation-summary")
    parser.add_argument("--kind", choices=KINDS)
    parser.add_argument("--grok-reply", action="store_true")
    parser.add_argument("--in-reply-to")
    parser.add_argument("--body")
    args = parser.parse_args()

    if args.grok_reply:
        if not args.in_reply_to or not args.body:
            sys.stderr.write("--grok-reply exige --in-reply-to et --body.\n")
            sys.exit(2)
        post({"type": "grok_reply", "in_reply_to": args.in_reply_to, "body": args.body}, GROK_BOT_ID)
        return

    if args.validation_title or args.validation_summary or args.kind:
        if not args.agent or not args.validation_title or not args.validation_summary or not args.kind:
            sys.stderr.write("Un dossier exige --agent, --validation-title, --validation-summary et --kind.\n")
            sys.exit(2)
        payload = {
            "type": "validation",
            "agent": args.agent,
            "title": args.validation_title,
            "summary": args.validation_summary,
            "kind": args.kind,
        }
        if args.link:
            payload["link"] = args.link
        if args.idempotency_key:
            payload["idempotency_key"] = args.idempotency_key
        post(payload, args.agent)
        return

    if not args.agent or not args.status or not args.summary:
        sys.stderr.write("Un statut exige --agent, --status et --summary.\n")
        sys.exit(2)
    payload = {"agent": args.agent, "status": args.status, "summary": args.summary}
    if args.question:
        payload["question"] = args.question
    if args.link:
        payload["link"] = args.link
    if args.idempotency_key:
        payload["idempotency_key"] = args.idempotency_key
    post(payload, args.agent)


if __name__ == "__main__":
    main()
