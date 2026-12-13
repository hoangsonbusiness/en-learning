#!/usr/bin/env python3
"""Deploy this repo to Vercel production through the REST API (no CLI).

Why: on the aarch64 VPS the `vercel` CLI's native binary dies with
"cannot execute binary file: Exec format error", and the team-scoped
VERCEL_TOKEN has no /v2/user, so `vercel deploy` fails with either
"Could not retrieve Project Settings" or "User not found".

Usage:
    python3 tools/vercel_deploy_api.py            # deploy current tree
    python3 tools/vercel_deploy_api.py --dry-run  # list files only

Token: VERCEL_TOKEN in ~/.hermes/.env (never printed, never in argv).
Every deploy is a fresh production deployment with forceNew, so the Vercel
build cache is bypassed the same way `vercel --force` does it.
"""
from __future__ import annotations

import argparse
import fnmatch
import hashlib
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROJECT_ID = "prj_SlUPig5HPhIhmiBZDEoHyIPjeSKQ"
TEAM_ID = "team_PDgAYSdhtkK8EVEcTh5hXcG3"
PROJECT_NAME = "en-learning"
API = "https://api.vercel.com"

# Mirrors .vercelignore; build output and docs are not needed server-side.
IGNORE = ["tmp/", "build/", "listening/", "tools/", "HANDOFF.md", "*.md",
          "node_modules/", ".git/", ".vercel/", "dist/"]


def read_token() -> str:
    env_path = os.path.expanduser("~/.hermes/.env")
    if os.path.exists(env_path):
        for line in open(env_path, encoding="utf-8", errors="ignore"):
            if line.strip().startswith("VERCEL_TOKEN="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    token = os.environ.get("VERCEL_TOKEN")
    if not token:
        sys.exit("VERCEL_TOKEN không tìm thấy (env hoặc ~/.hermes/.env)")
    return token


TOKEN = read_token()


def call(method: str, path: str, data: bytes | None = None, headers: dict | None = None):
    req = urllib.request.Request(f"{API}{path}", data=data, method=method)
    req.add_header("Authorization", f"Bearer {TOKEN}")
    for key, value in (headers or {}).items():
        req.add_header(key, value)
    try:
        with urllib.request.urlopen(req, timeout=180) as response:
            body = response.read()
            return response.status, (json.loads(body) if body else {})
    except urllib.error.HTTPError as exc:
        return exc.code, {"raw": exc.read().decode("utf-8", "replace")}


def ignored(rel: str) -> bool:
    for pattern in IGNORE:
        if pattern.endswith("/") and rel.startswith(pattern):
            return True
        if rel == pattern or fnmatch.fnmatch(rel, pattern):
            return True
    return False


def collect() -> list[str]:
    listed = subprocess.run(["git", "-C", REPO, "ls-files"], capture_output=True, text=True, check=True)
    files = []
    for rel in listed.stdout.splitlines():
        rel = rel.strip()
        if rel and not ignored(rel) and os.path.isfile(os.path.join(REPO, rel)):
            files.append(rel)
    return files


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true", help="chỉ liệt kê file, không deploy")
    args = parser.parse_args()

    files = collect()
    total = sum(os.path.getsize(os.path.join(REPO, f)) for f in files)
    print(f"files: {len(files)} ({total / 1e6:.2f} MB)")
    if args.dry_run:
        for rel in files:
            print(" ", rel)
        return

    entries = []
    for index, rel in enumerate(files, 1):
        blob = open(os.path.join(REPO, rel), "rb").read()
        digest = hashlib.sha1(blob).hexdigest()
        status, payload = call(
            "POST",
            f"/v2/files?teamId={TEAM_ID}",
            data=blob,
            headers={
                "Content-Type": "application/octet-stream",
                "x-vercel-digest": digest,
                "Content-Length": str(len(blob)),
            },
        )
        if status not in (200, 201):
            sys.exit(f"upload FAILED {rel}: {status} {str(payload)[:200]}")
        entries.append({"file": rel, "sha": digest, "size": len(blob)})
        if index % 20 == 0:
            print(f"  uploaded {index}/{len(files)}")

    body = json.dumps({
        "name": PROJECT_NAME,
        "project": PROJECT_ID,
        "target": "production",
        "files": entries,
        "projectSettings": {
            "framework": "vite",
            "buildCommand": "npm run build",
            "installCommand": "npm install",
            "outputDirectory": "dist",
            "nodeVersion": "24.x",
        },
    }).encode()

    status, created = call(
        "POST", f"/v13/deployments?teamId={TEAM_ID}&forceNew=1",
        data=body, headers={"Content-Type": "application/json"},
    )
    if status not in (200, 201):
        sys.exit(f"create FAILED: {status} {str(created)[:400]}")
    deployment_id = created["id"]
    print("deployment:", deployment_id, created.get("url"))

    for _ in range(60):
        time.sleep(10)
        _, info = call("GET", f"/v13/deployments/{deployment_id}?teamId={TEAM_ID}")
        state = info.get("readyState") or info.get("status")
        print("  state:", state)
        if state in ("READY", "ERROR", "CANCELED"):
            if state != "READY":
                sys.exit(json.dumps(info.get("error") or info, ensure_ascii=False)[:600])
            print("alias:", info.get("alias"))
            print("url:", info.get("url"))
            return
    sys.exit("timeout chờ deployment")


if __name__ == "__main__":
    main()
