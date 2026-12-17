"""Probe both routes through the same HTTP listener used by clients."""
import json
from urllib.request import ProxyHandler, build_opener

client = build_opener(ProxyHandler({}))


def probe(path):
    with client.open("http://127.0.0.1:8080/" + path, timeout=3) as response:
        return json.load(response)


if __name__ == "__main__":
    if not probe("quick/jobs/health").get("ok"):
        raise SystemExit("Quick provider configuration missing")
    if probe("healthz.json").get("result", {}).get("status") != "ok":
        raise SystemExit("Backend unavailable")
