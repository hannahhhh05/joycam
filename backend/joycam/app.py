"""HTTP API. The same app runs under Uvicorn and, through browser.py, inside the visitor's browser."""
import hmac
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from sqlalchemy import select

from . import sandbox, service
from .agent.orchestrator import STATES, Agent, create_experiment
from .config import Settings, get_settings
from .db import Base, make_engine, make_sessionmaker
from .models import AgentRun, AgentStep, Experiment, Finding, Friction, Hypothesis, Interview, ReplayChunk, Session, Study, Variant
from .schemas import (AnswerIn, ChecksIn, CompleteIn, DecisionIn, EaseIn, EventBatch, ExperimentIn, SessionIn, StudyIn)


def create_app(settings: Settings | None = None, llm=None, create_tables: bool = True) -> FastAPI:
    settings = settings or get_settings()
    engine = make_engine(settings.database_url)
    Maker = make_sessionmaker(engine)
    if create_tables:
        Base.metadata.create_all(engine)
    if llm is None and settings.llm_enabled and not settings.in_browser:
        from .agent.llm import ClaudeEngine
        llm = ClaudeEngine(settings.model, settings.llm_daily_token_limit)

    @asynccontextmanager
    async def lifespan(_):
        with Maker() as db:
            service.purge_expired(db)
        yield

    app = FastAPI(title="JoyCam API", version="0.1.0", lifespan=lifespan)
    app.state.Maker, app.state.llm, app.state.settings = Maker, llm, settings
    hits: dict[str, deque] = defaultdict(deque)

    @app.middleware("http")
    async def limit(request: Request, call_next):
        if not settings.in_browser and request.url.path.startswith("/api"):
            key, t = request.client.host if request.client else "?", time.monotonic()
            q = hits[key]
            while q and t - q[0] > 60:
                q.popleft()
            if len(q) >= settings.rate_limit_per_minute:
                return JSONResponse({"detail": "Too many requests. Try again in a minute."}, 429)
            q.append(t)
            if len(hits) > 10000:
                hits.clear()
        return await call_next(request)

    if settings.cors_origins:
        from fastapi.middleware.cors import CORSMiddleware
        app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins.split(","), allow_methods=["*"], allow_headers=["*"])

    # Dependencies are async on purpose: sync ones need a thread pool, which the browser runtime lacks.
    async def get_db():
        with Maker() as db:
            yield db

    async def researcher(authorization: str = Header("")):
        if settings.admin_token and not hmac.compare_digest(authorization.encode(), f"Bearer {settings.admin_token}".encode()):
            raise HTTPException(401, "Researcher access key required")

    def find(db, model, id_):
        obj = db.get(model, id_)
        if obj is None:
            raise HTTPException(404, f"{model.__name__} not found")
        return obj

    async def participant(session_id: str, x_session_token: str = Header(""), db=Depends(get_db)):
        s = find(db, Session, session_id)
        if not hmac.compare_digest(x_session_token.encode(), s.token.encode()):
            raise HTTPException(403, "This session belongs to someone else")
        return s

    R = [Depends(researcher)]

    @app.get("/api/health")
    async def health():
        return {"ok": True, "runtime": "browser" if settings.in_browser else "server", "engine": llm.name if llm else "rules",
                "github": bool(settings.github_token and settings.github_repo and not settings.in_browser), "locked": bool(settings.admin_token)}

    # -- studies ------------------------------------------------------------
    @app.get("/api/studies", dependencies=R)
    async def studies(db=Depends(get_db)):
        return [service.study_summary(db, s) for s in reversed(service.all_of(db, Study))]

    @app.post("/api/studies", status_code=201, dependencies=R)
    async def new_study(body: StudyIn, db=Depends(get_db)):
        s = Study(**body.model_dump())
        db.add(s)
        db.commit()
        return service.study_summary(db, s)

    @app.get("/api/studies/{study_id}", dependencies=R)
    async def study(study_id: str, db=Depends(get_db)):
        return service.study_summary(db, find(db, Study, study_id))

    @app.delete("/api/studies/{study_id}", status_code=204, dependencies=R)
    async def delete_study(study_id: str, db=Depends(get_db)):
        db.delete(find(db, Study, study_id))
        db.commit()

    @app.get("/api/studies/{study_id}/export", dependencies=R)
    async def export(study_id: str, db=Depends(get_db)):
        return service.export_study(db, find(db, Study, study_id))

    @app.post("/api/studies/import", status_code=201, dependencies=R)
    async def import_(request: Request, kind: str | None = None, db=Depends(get_db)):
        data = await request.json()
        if db.get(Study, data.get("study", {}).get("id", "")):
            return service.study_summary(db, db.get(Study, data["study"]["id"]))
        try:
            return service.study_summary(db, service.import_study(db, data, kind if kind == "sample" else None))
        except (ValueError, KeyError, TypeError) as e:
            raise HTTPException(422, f"Could not import: {e}")

    @app.get("/api/studies/{study_id}/workspace", dependencies=R)
    async def workspace(study_id: str, db=Depends(get_db)):
        s = find(db, Study, study_id)
        runs = service.all_of(db, AgentRun, study_id=study_id)
        return {"study": service.study_summary(db, s),
                "sessions": [service.session_row(x) for x in service.all_of(db, Session, study_id=study_id)],
                "frictions": [service.row(x) for x in service.all_of(db, Friction, study_id=study_id)],
                "findings": sorted((service.row(x) for x in service.all_of(db, Finding, study_id=study_id)), key=lambda f: -f["severity"]),
                "hypotheses": [service.row(x) for x in service.all_of(db, Hypothesis, study_id=study_id)],
                "variants": [service.row(x) for x in service.all_of(db, Variant, study_id=study_id)],
                "experiments": [service.experiment_view(db, x) for x in service.all_of(db, Experiment, study_id=study_id)],
                "run": service.row(runs[-1]) if runs else None}

    # -- participant ---------------------------------------------------------
    @app.get("/api/join/{study_id}")
    async def join_info(study_id: str, db=Depends(get_db)):
        s = find(db, Study, study_id)
        cfg = service.study_settings(s)
        return {"id": s.id, "name": s.name, "task": s.task, "interview_mode": cfg["interview_mode"], "retention_days": cfg["retention_days"]}

    @app.post("/api/join/{study_id}", status_code=201)
    async def join(study_id: str, body: SessionIn, db=Depends(get_db)):
        s = find(db, Study, study_id)
        ses = Session(study_id=s.id, participant=body.participant, consent=body.consent.model_dump(), source=body.source)
        variant = None
        if body.walkthrough_variant:  # looking at an approved change outside any experiment
            variant = find(db, Variant, body.walkthrough_variant)
            if variant.status != "approved" or variant.study_id != s.id:
                raise HTTPException(409, "Only approved changes can be shown to participants")
            ses.arm = "walkthrough"
        else:
            slot = service.assign(db, s, body.participant)
            if slot:
                exp, arm = slot
                ses.experiment_id, ses.arm = exp.id, arm["key"]
                variant = db.get(Variant, arm["variant_id"]) if arm["variant_id"] else None
        ses.variant_id = variant.id if variant else None
        db.add(ses)
        db.commit()
        # The participant is told nothing about which version they got.
        return {"session_id": ses.id, "token": ses.token, "patch": {variant.file: variant.after} if variant else {}}

    @app.post("/api/sessions/{session_id}/events")
    async def events(body: EventBatch, s=Depends(participant), db=Depends(get_db)):
        return await service.ingest(db, db.merge(s), body, llm)

    @app.post("/api/sessions/{session_id}/interview/{interview_id}")
    async def answer(interview_id: str, body: AnswerIn, s=Depends(participant), db=Depends(get_db)):
        q = find(db, Interview, interview_id)
        if q.session_id != s.id:
            raise HTTPException(404, "Interview not found")
        nxt = await service.answer(db, s, q, body.action, body.text, body.t, llm)
        return {"answered": service.row(q), "next": service.row(nxt) if nxt else None}

    @app.post("/api/sessions/{session_id}/complete")
    async def complete(body: CompleteIn, s=Depends(participant), db=Depends(get_db)):
        s = db.merge(s)
        s.status, s.duration_ms = body.status, body.duration_ms
        db.flush()
        service.refresh_frictions(db, s)
        return {"questions": [service.row(q) for q in await service.post_task_questions(db, s, llm)]}

    @app.post("/api/sessions/{session_id}/ease")
    async def ease(body: EaseIn, s=Depends(participant), db=Depends(get_db)):
        db.merge(s).ease = body.ease
        db.commit()
        return {"ok": True}

    @app.delete("/api/sessions/{session_id}", status_code=204)
    async def delete_own(s=Depends(participant), db=Depends(get_db)):
        db.delete(db.merge(s))
        db.commit()

    # -- researcher: sessions -------------------------------------------------
    @app.get("/api/sessions/{session_id}/detail", dependencies=R)
    async def session_detail(session_id: str, db=Depends(get_db)):
        s = find(db, Session, session_id)
        ev = service.events_of(db, s.id)
        chunks = db.scalars(select(ReplayChunk).where(ReplayChunk.session_id == s.id).order_by(ReplayChunk.id))
        return {"session": service.session_row(s), "events": ev, "replay": [e for c in chunks for e in c.data],
                "frictions": [service.row(f) for f in sorted(service.all_of(db, Friction, session_id=s.id), key=lambda f: f.t)],
                "interviews": [service.row(i) for i in sorted(service.all_of(db, Interview, session_id=s.id), key=lambda i: i.t)],
                "metrics": service.session_metrics(ev, s.status, s.duration_ms, s.ease)}

    @app.delete("/api/researcher/sessions/{session_id}", status_code=204, dependencies=R)
    async def delete_session(session_id: str, db=Depends(get_db)):
        db.delete(find(db, Session, session_id))
        db.commit()

    # -- agent ----------------------------------------------------------------
    @app.get("/api/studies/{study_id}/runs", dependencies=R)
    async def runs(study_id: str, db=Depends(get_db)):
        return {"states": STATES, "runs": [{**service.row(r), "steps": [service.row(x) for x in db.scalars(select(AgentStep).where(AgentStep.run_id == r.id).order_by(AgentStep.id))]}
                                           for r in reversed(service.all_of(db, AgentRun, study_id=study_id))]}

    @app.post("/api/studies/{study_id}/runs", status_code=201, dependencies=R)
    async def start(study_id: str, db=Depends(get_db)):
        find(db, Study, study_id)
        # A run that is waiting for sessions starts over, so new evidence is used. Later work is resumed.
        for old in service.all_of(db, AgentRun, study_id=study_id):
            if old.status in ("running", "waiting") and old.state not in ("OBSERVE", "DETECT", "INVESTIGATE", "HYPOTHESISE"):
                return service.row(old)
            if old.status in ("running", "waiting"):
                old.status, old.message = "done", "Replaced by a newer run with more evidence."
        r = AgentRun(study_id=study_id)
        db.add(r)
        db.commit()
        return service.row(r)

    @app.post("/api/runs/{run_id}/advance", dependencies=R)
    async def advance(run_id: str, db=Depends(get_db)):
        r = find(db, AgentRun, run_id)
        if r.status == "waiting":
            r.status = "running"
        last = db.scalar(select(AgentStep.id).where(AgentStep.run_id == r.id).order_by(AgentStep.id.desc()).limit(1)) or 0
        await Agent(db, r, llm).advance()
        steps = db.scalars(select(AgentStep).where(AgentStep.run_id == r.id, AgentStep.id > last).order_by(AgentStep.id))
        return {"run": service.row(r), "steps": [service.row(x) for x in steps]}

    # -- studio ---------------------------------------------------------------
    def agent_for(db, study_id):
        run = next((r for r in reversed(service.all_of(db, AgentRun, study_id=study_id)) if r.status in ("running", "waiting")), None)
        if run is None:
            run = AgentRun(study_id=study_id, state="GENERATE")
            db.add(run)
            db.flush()
        return Agent(db, run, llm)

    @app.get("/api/sandbox/files", dependencies=R)
    async def files():
        return [{"name": n, **m, "source": sandbox.read_component(n)} for n, m in sandbox.COMPONENTS.items()]

    @app.post("/api/hypotheses/{hypothesis_id}/variants", status_code=201, dependencies=R)
    async def generate(hypothesis_id: str, db=Depends(get_db)):
        h = find(db, Hypothesis, hypothesis_id)
        agent = agent_for(db, h.study_id)
        if not llm and not agent.templates(h):
            raise HTTPException(409, "The rule-based engine has no change for this explanation. Connect Claude to generate one.")
        try:
            v = await agent.build_variant(h)
        except sandbox.SandboxError as e:
            raise HTTPException(409, str(e))
        db.commit()
        if v is None:
            raise HTTPException(409, "No further change is available for this explanation.")
        return service.row(v)

    @app.post("/api/variants/{variant_id}/checks", dependencies=R)
    async def checks(variant_id: str, body: ChecksIn, db=Depends(get_db)):
        """Results of compiling and exercising the change in the browser sandbox."""
        v = find(db, Variant, variant_id)
        if v.status not in ("generated", "validated"):
            raise HTTPException(409, f"This change is already {v.status}")
        v.checks = [c for c in v.checks if c["stage"] == "static"] + [{"name": c.name, "stage": "browser", "pass": c.passed, "detail": c.detail} for c in body.checks]
        v.status = "validated" if all(c["pass"] for c in v.checks) else "invalid"
        agent = agent_for(db, v.study_id)
        with agent.tool("run_in_sandbox", file=v.file) as step:
            ok = sum(c.passed for c in body.checks)
            step.summary, step.status = f"{ok} of {len(body.checks)} browser checks passed.", "ok" if ok == len(body.checks) else "error"
        db.commit()
        return service.row(v)

    @app.post("/api/variants/{variant_id}/decision", dependencies=R)
    async def decide(variant_id: str, body: DecisionIn, db=Depends(get_db)):
        v = find(db, Variant, variant_id)
        if body.decision == "approve":
            if v.status != "validated":
                raise HTTPException(409, "Only a change that passed every check can be approved")
            v.status = "approved"
        elif body.decision == "reject":
            tested = any(a["variant_id"] == v.id for e in service.all_of(db, Experiment, study_id=v.study_id, status="running") for a in e.arms)
            if tested:
                raise HTTPException(409, "Stop the running experiment first")
            v.status = "rejected"
        elif body.decision == "restore":  # roll back to an earlier version; it must be approved again
            if not v.checks or not all(c["pass"] for c in v.checks) or not any(c["stage"] == "browser" for c in v.checks):
                raise HTTPException(409, "This version never passed its checks")
            for o in service.all_of(db, Variant, study_id=v.study_id, hypothesis_id=v.hypothesis_id):
                if o.id != v.id and o.status in ("generated", "validated", "approved"):
                    o.status = "superseded"
            v.status = "validated"
            agent_for(db, v.study_id).remember(variant=v.id)
        else:
            agent = agent_for(db, v.study_id)
            h = find(db, Hypothesis, v.hypothesis_id)
            try:
                nxt = await agent.build_variant(h, body.feedback)
            except sandbox.SandboxError as e:
                raise HTTPException(409, str(e))
            if nxt is None:
                h.status = "open"
                db.commit()
                raise HTTPException(409, "No other version is available from the rule-based engine.")
            if v.status not in ("rejected", "approved"):
                v.status = "superseded"
            db.commit()
            return service.row(nxt)
        db.commit()
        return service.row(v)

    @app.post("/api/variants/{variant_id}/pull-request", dependencies=R)
    async def pull_request(variant_id: str, db=Depends(get_db)):
        v = find(db, Variant, variant_id)
        if settings.in_browser or not (settings.github_token and settings.github_repo):
            raise HTTPException(503, "GitHub is not connected. Set GITHUB_TOKEN and JOYCAM_GITHUB_REPO on the server.")
        if v.status != "approved":
            raise HTTPException(409, "Approve the change first")
        from httpx import HTTPError

        from .github import open_pull_request
        h = find(db, Hypothesis, v.hypothesis_id)
        f = find(db, Finding, h.finding_id)
        try:
            return {"url": await open_pull_request(settings.github_token, settings.github_repo, service.row(v), service.row(h), [e for e in f.evidence if e["eid"] in h.supporting])}
        except HTTPError as e:
            raise HTTPException(502, f"GitHub refused the request: {type(e).__name__}")

    # -- experiments ------------------------------------------------------------
    @app.post("/api/studies/{study_id}/experiments", status_code=201, dependencies=R)
    async def new_experiment(study_id: str, body: ExperimentIn, db=Depends(get_db)):
        s = find(db, Study, study_id)
        variants = [find(db, Variant, i) for i in dict.fromkeys(body.variant_ids)]
        if any(v.study_id != s.id for v in variants):
            raise HTTPException(404, "Variant not found")
        try:
            exp = create_experiment(db, s, body.name, variants, body.primary_metric, body.target_per_arm)
        except sandbox.SandboxError as e:
            raise HTTPException(409, str(e))
        db.commit()
        return service.experiment_view(db, exp)

    @app.post("/api/experiments/{experiment_id}/stop", dependencies=R)
    async def stop(experiment_id: str, db=Depends(get_db)):
        exp = find(db, Experiment, experiment_id)
        if exp.status == "running":
            exp.status = "stopped"
            db.commit()
        return service.experiment_view(db, exp)

    if not settings.in_browser:
        from .server import mount_server_only
        mount_server_only(app, Maker, llm)
    return app
