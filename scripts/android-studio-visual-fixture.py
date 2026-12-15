#!/usr/bin/env python3
"""Synthetic organization dashboard data, served only on the emulator loopback."""
import importlib
import json
import sys
from http.server import ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

base = importlib.import_module("android-visual-fixture")
ROLE = sys.argv[1] if len(sys.argv) == 2 else ""
if ROLE not in {"OWNER", "EVENT_MANAGER"}:
    raise SystemExit("Expected fixture role OWNER or EVENT_MANAGER")
ORG_ID = "studio-visual-org"
USER_ID = "studio-visual-" + ROLE.lower()
MEMBERSHIP = {"orgId": ORG_ID, "orgName": "Studio Visual QA", "orgSlug": "studio-visual-qa",
              "orgStatus": "ACTIVE", "role": ROLE}
USER = {"id": USER_ID, "email": "studio-visual@example.test", "displayName": "Studio Visual Tester",
        "role": "USER", "emailVerifiedAt": "2026-12-01T00:00:00Z"}

class StudioFixture(base.Fixture):
    def reply(self, value, status=200):
        payload = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        url = urlsplit(self.path)
        query = parse_qs(url.query)
        if url.path == "/api/v1/health":
            return self.reply({"status": "studio-fixture-only", "role": ROLE})
        if url.path == "/api/v1/auth/me":
            return self.reply({"user": USER, "memberships": [MEMBERSHIP]})
        if url.path == "/api/v1/orgs":
            return self.reply({"items": [MEMBERSHIP]})
        if url.path == "/api/v1/events" and query.get("mine") == ["1"]:
            if query.get("orgId") != [ORG_ID]:
                return self.reply({"error": "Unknown fixture organization"}, 403)
            return self.reply({"items": [], "page": 1, "pageSize": 20, "total": 0, "hasMore": False})
        if url.path == f"/api/v1/orgs/{ORG_ID}/overview":
            if query.get("expectedUserId") != [USER_ID]:
                return self.reply({"error": "Wrong fixture account"}, 403)
            return self.reply({"counts": {"followers": 52, "published": 3, "draft": 1, "live": 0, "ticketsSold": 19},
                               "finance": {"grossSalesMinor": 34500} if ROLE == "OWNER" else None})
        return super().do_GET()

if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 3137), StudioFixture).serve_forever()
