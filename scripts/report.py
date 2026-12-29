#!/usr/bin/env python3
"""Client en ligne de commande du QG 3D. Bibliothèque standard uniquement."""

from __future__ import annotations

import argparse
import base64
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

CONFIG_PATH = Path(os.environ.get("QG_CONFIG", Path.home() / ".qg3d" / "config.json"))


def load_config() -> dict:
    if not CONFIG_PATH.exists():
        sys.stderr.write(f"Configuration introuvable : {CONFIG_PATH}\n")
        sys.exit(2)
    mode = CONFIG_PATH.stat().st_mode & 0o777
    if mode & 0o077:
        sys.stderr.write("Le fichier de configuration doit être en droits 600.\n")
        sys.exit(2)
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


def request_json(url: str, payload: dict | None, key: str, method: str = "POST") -> dict:
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        sys.stderr.write(f"Erreur HTTP {error.code}: {detail}\n")
        sys.exit(1)


def ingest(config: dict, payload: dict) -> dict:
    return request_json(config["ingest_url"], payload, config["ingest_key"])


def peer(config: dict, payload: dict | None, method: str = "GET") -> dict:
    return request_json(config["peer_url"], payload, config["ingest_key"], method=method)


def agent_fields(args: argparse.Namespace) -> dict:
    return {"provider": args.provider, "external_id": args.external_id}


def cmd_state(args: argparse.Namespace, config: dict) -> None:
    payload = {
        "type": "agent.state",
        **agent_fields(args),
        "status": args.status,
        "reason": args.reason or "",
        "summary": args.summary or "",
    }
    if args.ttl_min is not None:
        payload["ttl_min"] = args.ttl_min
    if args.idempotency_key:
        payload["idempotency_key"] = args.idempotency_key
    print(json.dumps(ingest(config, payload), ensure_ascii=False))


def encode_images(paths: list[str], config: dict) -> list[dict]:
    attachments = []
    for path in paths:
        file_path = Path(path)
        mime = {
            ".png": "image/png",
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".webp": "image/webp",
            ".gif": "image/gif",
        }.get(file_path.suffix.lower())
        if not mime:
            sys.stderr.write(f"Type d'image non pris en charge : {path}\n")
            sys.exit(2)
        uploaded = ingest(
            config,
            {
                "action": "upload_image",
                "name": file_path.name,
                "mime": mime,
                "data_base64": base64.b64encode(file_path.read_bytes()).decode("ascii"),
            },
        )
        attachments.append({"url": uploaded.get("url"), "name": file_path.name, "mime": mime})
    return attachments


def cmd_chat_reply(args: argparse.Namespace, config: dict) -> None:
    payload = {
        "type": "chat.message",
        **agent_fields(args),
        "role": args.role,
        "content": args.content,
        "source": "qg-report",
        "attachments": encode_images(args.image or [], config),
    }
    if args.status:
        payload["status"] = args.status
    print(json.dumps(ingest(config, payload), ensure_ascii=False))


def cmd_chat_mirror(args: argparse.Namespace, config: dict) -> None:
    payload = {
        "action": "chat_mirror",
        **agent_fields(args),
        "user_message": args.user_message,
        "assistant_message": args.assistant_message,
        "source": "qg-report",
        "attachments": encode_images(args.image or [], config),
    }
    if args.status:
        payload["status"] = args.status
    print(json.dumps(ingest(config, payload), ensure_ascii=False))


def cmd_contact(args: argparse.Namespace, config: dict) -> None:
    summary = args.summary or ""
    content = "[peer_contact] " + json.dumps(
        {"from": args.external_id, "to": args.to, "summary": summary},
        ensure_ascii=False,
    )
    payload = {
        "type": "chat.message",
        **agent_fields(args),
        "role": "assistant",
        "content": content,
        "source": "qg-report",
    }
    print(json.dumps(ingest(config, payload), ensure_ascii=False))


def cmd_action(args: argparse.Namespace, config: dict) -> None:
    content = "[npc_action] " + json.dumps(
        {"agent": args.external_id, "type": args.type, "summary": args.summary or ""},
        ensure_ascii=False,
    )
    payload = {
        "type": "chat.message",
        **agent_fields(args),
        "role": "assistant",
        "content": content,
        "source": "qg-report",
    }
    print(json.dumps(ingest(config, payload), ensure_ascii=False))


def cmd_meeting(args: argparse.Namespace, config: dict) -> None:
    payload = {
        "type": "chat.message",
        **agent_fields(args),
        "role": "assistant",
        "content": f"[global_meeting] {args.reason}",
        "source": "qg-report",
    }
    print(json.dumps(ingest(config, payload), ensure_ascii=False))


def cmd_metric(args: argparse.Namespace, config: dict) -> None:
    payload = {
        "type": "metric.point",
        "metric_key": args.metric_key,
        "value": args.value,
    }
    print(json.dumps(ingest(config, payload), ensure_ascii=False))


def cmd_register_webhook(args: argparse.Namespace, config: dict) -> None:
    url = config.get("register_url")
    if not url:
        sys.stderr.write("register_url manquant dans la configuration.\n")
        sys.exit(2)
    print(
        json.dumps(
            request_json(url, {"agent_id": args.external_id, "url": args.url}, config["ingest_key"]),
            ensure_ascii=False,
        )
    )


def cmd_bots(args: argparse.Namespace, config: dict) -> None:
    del args
    print(json.dumps(peer(config, None, method="GET"), ensure_ascii=False, indent=2))


def cmd_ask(args: argparse.Namespace, config: dict) -> None:
    payload = {
        "from": args.external_id,
        "to": args.to,
        "content": args.content,
        "hop": args.hop,
    }
    print(json.dumps(peer(config, payload, method="POST"), ensure_ascii=False))


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Remonte l'état d'un agent vers le QG 3D.")
    sub = parser.add_subparsers(dest="command", required=True)

    def add_agent(command: argparse.ArgumentParser) -> None:
        command.add_argument("--provider", required=True)
        command.add_argument("--external-id", required=True)

    state = sub.add_parser("state")
    add_agent(state)
    state.add_argument("--status", required=True)
    state.add_argument("--reason", default="")
    state.add_argument("--summary", default="")
    state.add_argument("--ttl-min", type=int)
    state.add_argument("--idempotency-key")
    state.set_defaults(func=cmd_state)

    reply = sub.add_parser("chat-reply")
    add_agent(reply)
    reply.add_argument("--content", required=True)
    reply.add_argument("--role", default="assistant", choices=["assistant", "user"])
    reply.add_argument("--status")
    reply.add_argument("--image", action="append")
    reply.set_defaults(func=cmd_chat_reply)

    mirror = sub.add_parser("chat-mirror")
    add_agent(mirror)
    mirror.add_argument("--user-message")
    mirror.add_argument("--assistant-message")
    mirror.add_argument("--status")
    mirror.add_argument("--image", action="append")
    mirror.set_defaults(func=cmd_chat_mirror)

    contact = sub.add_parser("contact")
    add_agent(contact)
    contact.add_argument("--to", action="append", required=True)
    contact.add_argument("--summary", default="")
    contact.set_defaults(func=cmd_contact)

    action = sub.add_parser("action")
    add_agent(action)
    action.add_argument("--type", required=True)
    action.add_argument("--summary", default="")
    action.set_defaults(func=cmd_action)

    meeting = sub.add_parser("meeting")
    add_agent(meeting)
    meeting.add_argument("--reason", required=True)
    meeting.set_defaults(func=cmd_meeting)

    metric = sub.add_parser("metric")
    metric.add_argument("--metric-key", required=True)
    metric.add_argument("--value", type=float, required=True)
    metric.set_defaults(func=cmd_metric)

    webhook = sub.add_parser("register-webhook")
    add_agent(webhook)
    webhook.add_argument("--url", required=True)
    webhook.set_defaults(func=cmd_register_webhook)

    bots = sub.add_parser("bots")
    bots.set_defaults(func=cmd_bots)

    ask = sub.add_parser("ask")
    add_agent(ask)
    ask.add_argument("--to", required=True)
    ask.add_argument("--content", required=True)
    ask.add_argument("--hop", type=int, default=0)
    ask.set_defaults(func=cmd_ask)

    return parser


def main() -> None:
    parser = build_parser()
    args = parser.parse_args()
    config = load_config()
    args.func(args, config)


if __name__ == "__main__":
    main()
