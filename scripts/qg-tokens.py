#!/usr/bin/env python3
"""Génère ou fait tourner les tokens d'agents. Affiche chaque token une seule fois."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import secrets
import sys
import urllib.error
import urllib.request

AGENTS = {
    "2e36ed18-c678-49af-abfd-0f3b8cd7c392": "Bertrand",
    "e8647bea-acaa-48eb-b05f-8ce95ced5caa": "Hector",
    "dba180a7-e6d8-4653-b740-e148a96ecdfe": "Sylvie",
    "c4798fbc-4c96-4a5b-b80a-b00b29f3ab5e": "Guèze",
    "0c082bc7-ce81-42f6-966f-d9c725349912": "Caroline",
    "a853968a-5872-4e92-9c78-7a6941aff3dc": "Adèle",
    "5a8272ec-a110-40c8-af76-9085e0e711ec": "Olivia",
    "db0ed474-4b3e-4228-961a-93062a72d4d1": "Rémi",
    "e5e6ef64-7976-4b58-9c75-ecc9ea077e87": "Julien",
    "8e3ea70e-e41f-4f03-8367-e9f5b3c6dc93": "Mathilde",
    "8b636d3c-aa2f-45f0-8b7f-85970a260710": "Thomas",
    "70db99e2-8381-45a5-8a2c-166aba0f54ec": "Grok Bot",
    "61c2659b-3761-40bf-b391-7b3a508a0464": "Margot",
    "9a2506c2-c598-4023-b3c4-b7ef1c1c7b4d": "Camille",
    "a7e40237-ff7e-4879-b78b-e1350e4fd5c2": "Antoine",
    "80138ca8-e7ef-4af0-ac84-3d5316369961": "Hugo",
    "b4ecf59a-3bd5-469e-bff9-ad1b8f9d4167": "Yannick · Support",
    "4776e284-f119-41bb-905c-1abb85c0f591": "Bob · Support",
}


def env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        sys.stderr.write(f"{name} manquant.\n")
        sys.exit(2)
    return value


def request(method: str, path: str, body: dict | list | None = None) -> object:
    url = env("SUPABASE_URL").rstrip("/") + path
    key = env("SUPABASE_SERVICE_ROLE_KEY")
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=20) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw else None
    except urllib.error.HTTPError as error:
        detail = error.read().decode("utf-8", errors="replace")
        sys.stderr.write(f"Erreur HTTP {error.code}: {detail}\n")
        sys.exit(1)


def world_id() -> str:
    rows = request("GET", "/rest/v1/worlds?slug=eq.qg-3d&select=id")
    if not isinstance(rows, list) or not rows:
        sys.stderr.write("Monde qg-3d introuvable. Appliquer les migrations d'abord.\n")
        sys.exit(1)
    return str(rows[0]["id"])


def rotate(agent_id: str, world: str) -> str:
    request(
        "PATCH",
        f"/rest/v1/agent_tokens?agent_id=eq.{agent_id}&revoked_at=is.null",
        {"revoked_at": __import__("datetime").datetime.utcnow().isoformat() + "Z"},
    )
    token = "qg_" + secrets.token_urlsafe(32)
    digest = hashlib.sha256(token.encode("utf-8")).hexdigest()
    request(
        "POST",
        "/rest/v1/agent_tokens",
        {
            "world_id": world,
            "agent_id": agent_id,
            "token_hash": digest,
        },
    )
    return token


def main() -> None:
    parser = argparse.ArgumentParser(description="Génère ou fait tourner les tokens d'agents.")
    parser.add_argument("--agent", help="external_id d'un seul agent. Sinon, tous les agents et Grok Bot.")
    parser.add_argument("--rotate", action="store_true", help="Révoque le token actif puis en crée un nouveau.")
    args = parser.parse_args()

    targets = [args.agent] if args.agent else list(AGENTS)
    for agent_id in targets:
        if agent_id not in AGENTS:
            sys.stderr.write(f"Agent inconnu : {agent_id}\n")
            sys.exit(2)

    world = world_id()
    print("Tokens affichés une seule fois. Les stocker hors du dépôt.")
    for agent_id in targets:
        existing = request(
            "GET",
            f"/rest/v1/agent_tokens?agent_id=eq.{agent_id}&revoked_at=is.null&select=id",
        )
        if isinstance(existing, list) and existing and not args.rotate:
            print(f"{AGENTS[agent_id]} {agent_id} : token déjà actif. Relancer avec --rotate pour le remplacer.")
            continue
        token = rotate(agent_id, world)
        env_name = "QG_AGENT_TOKEN_" + agent_id.replace("-", "_")
        print(f"{AGENTS[agent_id]} {agent_id}")
        print(f"  {env_name}={token}")
        print(f"  QG_AGENT_TOKEN={token}")


if __name__ == "__main__":
    main()
