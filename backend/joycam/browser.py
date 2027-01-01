"""Runs the API inside a web worker. There is no network server: requests are handed to the ASGI app directly."""
import json

from .app import create_app
from .config import Settings

app = create_app(Settings(database_url="sqlite:////data/joycam.db", admin_token="", llm_enabled=False, in_browser=True))


async def handle(method: str, path: str, headers_json: str, body: str | None) -> str:
    path, _, query = path.partition("?")
    headers = [(k.lower().encode(), v.encode()) for k, v in json.loads(headers_json).items()]
    payload = (body or "").encode()
    if payload:
        headers.append((b"content-type", b"application/json"))
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method, "path": path, "raw_path": path.encode(),
             "query_string": query.encode(), "root_path": "", "scheme": "http", "headers": headers, "client": ("browser", 0), "server": ("browser", 80)}
    sent, status, chunks = False, 500, []

    async def receive():
        nonlocal sent
        if sent:
            return {"type": "http.disconnect"}
        sent = True
        return {"type": "http.request", "body": payload, "more_body": False}

    async def send(message):
        nonlocal status
        if message["type"] == "http.response.start":
            status = message["status"]
        elif message["type"] == "http.response.body":
            chunks.append(message.get("body", b""))

    try:
        await app(scope, receive, send)
    except Exception as e:  # same contract as a 500 from a server
        status, chunks = 500, [json.dumps({"detail": f"{type(e).__name__}: {e}"}).encode()]
    return json.dumps({"status": status, "body": b"".join(chunks).decode()})
