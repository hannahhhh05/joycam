"""Parts that only make sense on a server: the live event WebSocket and serving the built web app."""
import hmac
import os
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError

from . import service
from .models import Session
from .schemas import EventBatch


class OpenStatic(StaticFiles):
    """The shop frame has an opaque origin, so even same-host scripts and styles are cross-origin requests to it."""
    async def get_response(self, path, scope):
        r = await super().get_response(path, scope)
        r.headers["Access-Control-Allow-Origin"] = "*"
        return r


def mount_server_only(app: FastAPI, Maker, llm):
    @app.websocket("/ws/sessions/{session_id}")
    async def stream(ws: WebSocket, session_id: str):
        """First message: {"token": ...}. Then event batches; each is answered with frictions and maybe a question."""
        await ws.accept()
        try:
            token = str((await ws.receive_json()).get("token", ""))
            with Maker() as db:
                s = db.get(Session, session_id)
                if s is None or not hmac.compare_digest(token.encode(), s.token.encode()):
                    return await ws.close(4403)
            await ws.send_json({"ready": True})
            while True:
                raw = await ws.receive_json()
                try:
                    batch = EventBatch.model_validate(raw.get("batch"))
                except ValidationError as e:
                    await ws.send_json({"id": raw.get("id"), "error": e.errors(include_url=False, include_input=False, include_context=False)[:3]})
                    continue
                with Maker() as db:
                    s = db.get(Session, session_id)
                    if s is None:
                        return await ws.close(4404)
                    await ws.send_json({"id": raw.get("id"), "result": await service.ingest(db, s, batch, llm)})
        except (WebSocketDisconnect, ValueError, AttributeError):
            return

    dist = Path(os.getenv("JOYCAM_WEB_DIST", Path(__file__).parents[2] / "web" / "dist"))
    if (dist / "index.html").exists():
        app.mount("/assets", OpenStatic(directory=dist / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        async def web(path: str):
            target = (dist / path).resolve()
            ok = target.is_file() and target.is_relative_to(dist.resolve())
            return FileResponse(target if ok else dist / "index.html", headers={"Access-Control-Allow-Origin": "*"})
