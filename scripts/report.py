#!/usr/bin/env python3
"""Envoie vers l'Edge Function ingest : statut, dossier, réponse Grok Bot ou liste d'attente.

Liste « Ils attendent ta réponse » (token d'Hector par défaut, ou --agent <Grok Bot>) :
  report.py --inbox-upsert-json FICHIER    tableau JSON d'éléments, ou {"items": [...]} (- pour stdin)
  report.py --inbox-resolve CLE [CLE ...]  marque ces messages comme répondus
  report.py --inbox-sync SOURCE --pending [CLE ...]
      marque répondu tout ce qui, dans SOURCE, n'est plus dans --pending
      (--pending sans clé : plus personne n'attend)

Élément : source, external_key, person_name, subject (80 max), received_at (ISO 8601),
et en option avatar_url, permalink.
"""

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
HECTOR_ID = "e8647bea-acaa-48eb-b05f-8ce95ced5caa"
SOURCES = ("slack", "discord", "whatsapp", "autre")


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


def read_items(path: str) -> list:
    try:
        if path == "-":
            data = json.load(sys.stdin)
        else:
            with open(path, encoding="utf-8") as handle:
                data = json.load(handle)
    except (OSError, ValueError) as error:
        sys.stderr.write(f"JSON illisible : {error}\n")
        sys.exit(2)
    items = data.get("items") if isinstance(data, dict) else data
    if not isinstance(items, list) or not items:
        sys.stderr.write('Attendu : un tableau non vide, ou {"items": [...]}.\n')
        sys.exit(2)
    return items


def inbox_payload(args: argparse.Namespace) -> dict | None:
    chosen = [args.inbox_upsert_json, args.inbox_resolve, args.inbox_sync]
    if sum(value is not None for value in chosen) > 1:
        sys.stderr.write("Une seule action --inbox-* à la fois.\n")
        sys.exit(2)
    if args.pending is not None and args.inbox_sync is None:
        sys.stderr.write("--pending s'utilise avec --inbox-sync.\n")
        sys.exit(2)
    if args.inbox_upsert_json is not None:
        return {"type": "inbox_upsert", "items": read_items(args.inbox_upsert_json)}
    if args.inbox_resolve is not None:
        return {"type": "inbox_resolve", "external_keys": args.inbox_resolve}
    if args.inbox_sync is not None:
        # An omitted --pending would mark everyone answered: require it explicitly.
        if args.pending is None:
            sys.stderr.write("--inbox-sync exige --pending (sans clé si plus personne n'attend).\n")
            sys.exit(2)
        return {"type": "inbox_sync", "source": args.inbox_sync, "pending_keys": args.pending}
    return None


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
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
    parser.add_argument("--inbox-upsert-json", metavar="FICHIER", help="personnes en attente de réponse (JSON)")
    parser.add_argument("--inbox-resolve", nargs="+", metavar="CLE", help="messages auxquels Léo a répondu")
    parser.add_argument("--inbox-sync", choices=SOURCES, help="source à resynchroniser avec --pending")
    parser.add_argument("--pending", nargs="*", metavar="CLE", help="clés encore en attente")
    args = parser.parse_args()

    inbox = inbox_payload(args)
    if inbox is not None:
        post(inbox, args.agent or HECTOR_ID)
        return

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
