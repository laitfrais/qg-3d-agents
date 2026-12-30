#!/usr/bin/env python3
"""Envoie vers l'Edge Function ingest : statut, dossier, réponse (avec fichiers) ou liste d'attente.

Liste « Ils attendent ta réponse » (token d'Hector par défaut, ou --agent <Grok Bot>) :
  report.py --inbox-upsert-json FICHIER    tableau JSON d'éléments, ou {"items": [...]} (- pour stdin)
  report.py --inbox-resolve CLE [CLE ...]  marque ces messages comme répondus
  report.py --inbox-sync SOURCE --pending [CLE ...]
      marque répondu tout ce qui, dans SOURCE, n'est plus dans --pending
      (--pending sans clé : plus personne n'attend)
  report.py --inbox-reply-draft CLE --body "..." [--body-file FICHIER] [--context "..."]
      attache ou met à jour la proposition de réponse (CLE : external_key ou inbox_item_id)
  report.py --inbox-reply-status CLE --reply-status sent|failed [--error "..."] [--revision N]
      résultat d'un envoi validé (ou échec d'une génération)
  report.py --inbox-history CLE --history-file FICHIER
      remplace le seul historique d'un élément (tableau JSON, - pour stdin ; [] l'efface),
      sans toucher à la proposition ni à l'état
  Voir docs/INBOX-TRIAGE.md.

Conversation avec Léo (token de l'agent ; celui de Grok Bot écrit dans son fil) :
  report.py --chat-reply --to-leo --body "..." [--attach FICHIER ...]
      [--transcript "..."] [--duration-ms N]
      25 Mo par fichier, 10 fichiers. Les petits partent en base64, les autres par URL signée.

Sources : slack, discord, mail, whatsapp, sms, autre.
Clés des messages du téléphone : whatsapp:<slug>:<timestamp> et sms:<slug>:<timestamp>
  (slug : nom en minuscules sans accents ni espaces, jamais un numéro de téléphone ;
  timestamp : heure Unix du message). permalink est facultatif ; à défaut d'un lien précis :
  https://web.whatsapp.com/ ou https://messages.google.com/web/
Élément : source, external_key, person_name, subject (80 max), received_at (ISO 8601),
et en option avatar_url, permalink, plus :
  context_summary  court contexte (600 caractères max, aucun secret, IBAN ni note d'étudiant)
  reply_draft      proposition de réponse (4000 max) ; un texte nouveau crée une nouvelle révision
  needs_reply      false si aucune réponse n'est attendue (true par défaut)
  triage_reason    pourquoi aucune réponse n'est attendue (160 max)
  history          derniers messages de la discussion, 8 conservés (100 reçus max) :
                   [{"author": "...", "from_leo": false, "text": "...", "sent_at": "ISO 8601"}]
                   absent : l'historique existant est conservé ; [] : il est effacé
"""

from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import re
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
SOURCES = ("slack", "discord", "mail", "whatsapp", "sms", "autre")
# Mêmes limites que la fonction ingest.
MAX_FILE_BYTES = 25 * 1024 * 1024
MAX_ATTACHMENTS = 10
INLINE_FILE_BYTES = 1024 * 1024
INLINE_TOTAL_BYTES = 4 * 1024 * 1024
# Publique par conception (voir src/lib/supabase-public.ts) : exigée par la passerelle Storage.
PUBLISHABLE_KEY = "sb_publishable_hdGjyn9qhoI0PZZKrlCx2A_G8JDMwns"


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


def call(payload: dict, agent: str) -> str:
    """Envoie à ingest et renvoie le corps brut de la réponse ; quitte en cas d'erreur."""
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
        with urllib.request.urlopen(request, timeout=60) as response:
            return response.read().decode("utf-8")
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        sys.stderr.write(f"Erreur HTTP {error.code}: {detail}\n")
        sys.exit(1)
    except urllib.error.URLError as error:
        sys.stderr.write(f"Edge Function injoignable : {error.reason}\n")
        sys.exit(1)


def post(payload: dict, agent: str) -> None:
    raw = call(payload, agent)
    print(raw if raw else json.dumps({"ok": True}))


def upload_signed(path: str, name: str, mime: str, size: int, agent: str) -> str:
    """Demande une URL signée, y envoie le fichier et renvoie l'identifiant de la pièce jointe."""
    slot = json.loads(call({"type": "chat_upload_url", "name": name, "mime": mime, "size": size}, agent))
    with open(path, "rb") as handle:
        data = handle.read()
    request = urllib.request.Request(
        slot["signed_url"],
        data=data,
        method="PUT",
        headers={
            "Content-Type": mime,
            "apikey": os.environ.get("QG_SUPABASE_PUBLISHABLE_KEY", "").strip() or PUBLISHABLE_KEY,
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=300):
            pass
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        sys.stderr.write(f"Envoi de {name} refusé ({error.code}) : {detail}\n")
        sys.exit(1)
    except urllib.error.URLError as error:
        sys.stderr.write(f"Storage injoignable : {error.reason}\n")
        sys.exit(1)
    return str(slot["attachment_id"])


def chat_reply(args: argparse.Namespace) -> None:
    agent = args.agent or ""
    paths = args.attach or []
    if not args.to_leo:
        sys.stderr.write("--chat-reply exige --to-leo.\n")
        sys.exit(2)
    if not (args.body or "").strip() and not paths:
        sys.stderr.write("--chat-reply exige --body ou --attach.\n")
        sys.exit(2)
    if len(paths) > MAX_ATTACHMENTS:
        sys.stderr.write(f"{MAX_ATTACHMENTS} fichiers maximum.\n")
        sys.exit(2)
    # Tout est vérifié avant le premier envoi.
    files = []
    for path in paths:
        if not os.path.isfile(path):
            sys.stderr.write(f"Fichier introuvable : {path}\n")
            sys.exit(2)
        size = os.path.getsize(path)
        if size == 0 or size > MAX_FILE_BYTES:
            sys.stderr.write(f"Fichier vide ou de plus de 25 Mo : {path}\n")
            sys.exit(2)
        name = os.path.basename(path)
        files.append((path, name, mimetypes.guess_type(name)[0] or "application/octet-stream", size))

    inline, uploaded, total = [], [], 0
    for path, name, mime, size in files:
        if size <= INLINE_FILE_BYTES and total + size <= INLINE_TOTAL_BYTES:
            total += size
            with open(path, "rb") as handle:
                data = base64.b64encode(handle.read()).decode("ascii")
            inline.append({"name": name, "mime": mime, "data_base64": data})
        else:
            uploaded.append(upload_signed(path, name, mime, size, agent))

    payload: dict = {"type": "chat_reply"}
    if args.body:
        payload["body"] = args.body
    if inline:
        payload["attachments"] = inline
    if uploaded:
        payload["attachment_ids"] = uploaded
    if args.transcript:
        payload["transcript"] = args.transcript
    if args.duration_ms is not None:
        payload["duration_ms"] = args.duration_ms
    post(payload, agent)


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


UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$", re.I)


def inbox_target(value: str) -> dict:
    return {"inbox_item_id": value} if UUID_RE.match(value) else {"external_key": value}


def read_text(path: str) -> str:
    try:
        if path == "-":
            return sys.stdin.read()
        with open(path, encoding="utf-8") as handle:
            return handle.read()
    except (OSError, ValueError) as error:
        sys.stderr.write(f"Fichier illisible : {error}\n")
        sys.exit(2)


def reply_draft_payload(args: argparse.Namespace) -> dict:
    if (args.body is None) == (args.body_file is None):
        sys.stderr.write("--inbox-reply-draft exige --body ou --body-file (un seul des deux).\n")
        sys.exit(2)
    body = args.body if args.body is not None else read_text(args.body_file)
    if not body.strip():
        sys.stderr.write("Proposition vide.\n")
        sys.exit(2)
    payload = {"type": "inbox_reply_draft", **inbox_target(args.inbox_reply_draft), "reply_draft": body}
    if args.context:
        payload["context_summary"] = args.context
    return payload


def reply_status_payload(args: argparse.Namespace) -> dict:
    if not args.reply_status:
        sys.stderr.write("--inbox-reply-status exige --reply-status sent|failed.\n")
        sys.exit(2)
    payload = {"type": "inbox_reply_status", **inbox_target(args.inbox_reply_status), "status": args.reply_status}
    if args.error:
        payload["error"] = args.error
    if args.revision is not None:
        payload["revision"] = args.revision
    return payload


def history_payload(args: argparse.Namespace) -> dict:
    if args.history_file is None:
        sys.stderr.write("--inbox-history exige --history-file.\n")
        sys.exit(2)
    try:
        history = json.loads(read_text(args.history_file))
    except ValueError as error:
        sys.stderr.write(f"JSON illisible : {error}\n")
        sys.exit(2)
    if not isinstance(history, list):
        sys.stderr.write("Attendu : un tableau JSON de messages.\n")
        sys.exit(2)
    return {"type": "inbox_history", **inbox_target(args.inbox_history), "history": history}


def inbox_payload(args: argparse.Namespace) -> dict | None:
    chosen = [
        args.inbox_upsert_json,
        args.inbox_resolve,
        args.inbox_sync,
        args.inbox_reply_draft,
        args.inbox_reply_status,
        args.inbox_history,
    ]
    if sum(value is not None for value in chosen) > 1:
        sys.stderr.write("Une seule action --inbox-* à la fois.\n")
        sys.exit(2)
    if args.pending is not None and args.inbox_sync is None:
        sys.stderr.write("--pending s'utilise avec --inbox-sync.\n")
        sys.exit(2)
    if args.inbox_reply_draft is None and (args.body_file is not None or args.context is not None):
        sys.stderr.write("--body-file et --context s'utilisent avec --inbox-reply-draft.\n")
        sys.exit(2)
    if args.inbox_reply_status is None and any(v is not None for v in (args.reply_status, args.error, args.revision)):
        sys.stderr.write("--reply-status, --error et --revision s'utilisent avec --inbox-reply-status.\n")
        sys.exit(2)
    if args.inbox_history is None and args.history_file is not None:
        sys.stderr.write("--history-file s'utilise avec --inbox-history.\n")
        sys.exit(2)
    if args.inbox_history is not None:
        return history_payload(args)
    if args.inbox_reply_draft is not None:
        return reply_draft_payload(args)
    if args.inbox_reply_status is not None:
        return reply_status_payload(args)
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
    parser.add_argument("--chat-reply", action="store_true", help="répondre à Léo dans la conversation")
    parser.add_argument("--to-leo", action="store_true", help="destinataire de --chat-reply")
    parser.add_argument("--attach", nargs="+", action="extend", metavar="FICHIER", help="fichiers joints")
    parser.add_argument("--transcript", help="transcription d'un fichier audio joint")
    parser.add_argument("--duration-ms", type=int, help="durée d'un fichier audio joint")
    parser.add_argument("--inbox-upsert-json", metavar="FICHIER", help="personnes en attente de réponse (JSON)")
    parser.add_argument("--inbox-resolve", nargs="+", metavar="CLE", help="messages auxquels Léo a répondu")
    parser.add_argument("--inbox-sync", choices=SOURCES, help="source à resynchroniser avec --pending")
    parser.add_argument("--pending", nargs="*", metavar="CLE", help="clés encore en attente")
    parser.add_argument("--inbox-reply-draft", metavar="CLE", help="proposition de réponse pour un élément")
    parser.add_argument("--body-file", metavar="FICHIER", help="texte de la proposition (- pour stdin)")
    parser.add_argument("--context", help="court contexte de la discussion (600 caractères max)")
    parser.add_argument("--inbox-reply-status", metavar="CLE", help="résultat de l'envoi d'une réponse")
    parser.add_argument("--reply-status", choices=("sent", "failed"))
    parser.add_argument("--error", help="raison d'un échec (300 caractères max)")
    parser.add_argument("--revision", type=int, help="révision traitée, telle que reçue dans la demande")
    parser.add_argument("--inbox-history", metavar="CLE", help="attacher l'historique à un élément existant")
    parser.add_argument("--history-file", metavar="FICHIER", help="tableau JSON de messages (- pour stdin)")
    args = parser.parse_args()

    inbox = inbox_payload(args)
    if inbox is not None:
        post(inbox, args.agent or HECTOR_ID)
        return

    if args.chat_reply:
        chat_reply(args)
        return
    if args.to_leo or args.attach or args.transcript or args.duration_ms is not None:
        sys.stderr.write("--to-leo, --attach, --transcript et --duration-ms s'utilisent avec --chat-reply.\n")
        sys.exit(2)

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
