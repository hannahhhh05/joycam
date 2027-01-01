"""Session ingestion, interviews, experiment assignment and read models shared by the API and the agent."""
import random
from datetime import timedelta

from sqlalchemy import delete, func, select

from . import interviewer, stats
from .detection import detect, session_metrics
from .models import (AgentRun, AgentStep, Event, Experiment, Finding, Friction, Hypothesis, Interview, ReplayChunk,
                     Session, Study, Variant, now)
from .topics import code_topics

DEFAULT_SETTINGS = {"min_sessions": 3, "max_iterations": 3, "target_per_arm": 20, "retention_days": 30, **interviewer.DEFAULTS}


def study_settings(study: Study) -> dict:
    return {**DEFAULT_SETTINGS, **(study.settings or {})}


def row(obj, *skip) -> dict:
    out = {}
    for c in obj.__table__.columns:
        if c.name not in skip:
            v = getattr(obj, c.name)
            out[c.name] = v.isoformat() if hasattr(v, "isoformat") else v
    return out


def session_row(s: Session) -> dict:
    return row(s, "token")


def events_of(db, session_id: str) -> list[dict]:
    rows = db.scalars(select(Event).where(Event.session_id == session_id).order_by(Event.t, Event.id))
    return [row(e, "session_id") for e in rows]


def all_of(db, model, **where):
    q = select(model)
    for k, v in where.items():
        q = q.where(getattr(model, k) == v)
    if hasattr(model, "created_at"):
        q = q.order_by(model.created_at)
    return list(db.scalars(q))


def refresh_frictions(db, session: Session) -> list[Friction]:
    """Re-run detection over the whole session; keep ids stable so interviews stay linked."""
    found = detect(events_of(db, session.id))
    existing = {f.signature: f for f in all_of(db, Friction, session_id=session.id)}
    asked = set(db.scalars(select(Interview.friction_id).where(Interview.session_id == session.id)))
    for f in found:
        current = existing.pop(f["signature"], None)
        if current:
            for k, v in f.items():
                setattr(current, k, v)
        else:
            db.add(Friction(study_id=session.study_id, session_id=session.id, **f))
    for stale in existing.values():  # an early reading that later events contradicted
        if stale.id not in asked:
            db.delete(stale)
    db.flush()
    return sorted(all_of(db, Friction, session_id=session.id), key=lambda f: f.t)


async def ingest(db, session: Session, batch, engine=None) -> dict:
    db.add_all(Event(session_id=session.id, **e.model_dump()) for e in batch.events)
    if batch.replay:
        db.add(ReplayChunk(session_id=session.id, data=batch.replay))
    session.duration_ms = max(session.duration_ms, batch.now)
    db.flush()
    question = None
    frictions = refresh_frictions(db, session) if batch.events else all_of(db, Friction, session_id=session.id)
    if session.status == "active":
        study = db.get(Study, session.study_id)
        asked = [row(q) for q in all_of(db, Interview, session_id=session.id)]
        pick = interviewer.should_interrupt(interviewer.settings_for(study.settings), [row(f) for f in frictions], asked, batch.now)
        if pick:
            question = await ask(db, session, pick, batch.now, "live", engine)
    db.commit()
    return {"frictions": [row(f) for f in frictions], "question": row(question) if question else None}


async def ask(db, session, friction: dict, t: int, mode: str, engine=None) -> Interview:
    text, used = interviewer.phrase(friction), "rules"
    if engine:
        from .agent.llm import LLMUnavailable
        try:
            text, used = await engine.question(friction, text), engine.name
        except LLMUnavailable:
            pass
    q = Interview(session_id=session.id, friction_id=friction["id"], t=t, page=friction["page"], component=friction["component"],
                  mode=mode, question=text, basis=friction["observation"], engine=used)
    db.add(q)
    db.flush()
    return q


async def answer(db, session, q: Interview, action: str, text: str, t: int, engine=None) -> Interview | None:
    if action != "answer" or not text.strip():
        q.status = "postponed" if action == "postpone" else "dismissed"
        db.commit()
        return None
    q.status, q.answer, q.topics = "answered", text.strip(), code_topics(text)
    follow, used = interviewer.follow_up(text, 1 if q.parent_id else 0), "rules"
    if engine and not q.parent_id:
        from .agent.llm import LLMUnavailable
        try:
            follow, used = await engine.follow_up(q.question, text), engine.name
        except LLMUnavailable:
            pass
    nxt = None
    if follow:
        nxt = Interview(session_id=session.id, friction_id=q.friction_id, parent_id=q.id, t=max(t, q.t), page=q.page, component=q.component,
                        mode=q.mode, question=follow, basis="Follow-up to the previous answer", engine=used)
        db.add(nxt)
    db.commit()
    return nxt


async def post_task_questions(db, session, engine=None) -> list[Interview]:
    study = db.get(Study, session.study_id)
    if interviewer.settings_for(study.settings)["interview_mode"] == "off":
        return []
    waiting = [q for q in all_of(db, Interview, session_id=session.id) if q.status in ("asked", "postponed")]
    for q in waiting:
        q.status, q.mode = "asked", "post_task"
    asked = [row(q) for q in all_of(db, Interview, session_id=session.id)]
    room = max(0, 2 - len(waiting))
    picks = interviewer.post_task_candidates([row(f) for f in all_of(db, Friction, session_id=session.id)], asked, room)
    out = waiting + [await ask(db, session, f, session.duration_ms, "post_task", engine) for f in picks]
    if not asked and not out:
        q = Interview(session_id=session.id, t=session.duration_ms, page="done", mode="post_task", question=interviewer.GENERAL, basis="General closing question")
        db.add(q)
        out.append(q)
    db.commit()
    return out


# --- experiments -----------------------------------------------------------

def arm_sequence(seed: str, arms: int, n: int) -> list[int]:
    """Permuted-block randomisation: unpredictable order, balanced after every block of 2 x arms."""
    rng, out = random.Random(seed), []
    while len(out) < n:
        block = list(range(arms)) * 2
        rng.shuffle(block)
        out += block
    return out[:n]


def assign(db, study: Study, participant: str) -> tuple[Experiment, dict] | None:
    exp = db.scalars(select(Experiment).where(Experiment.study_id == study.id, Experiment.status == "running").with_for_update()).first()
    if not exp:
        return None
    previous = db.scalars(select(Session).where(Session.experiment_id == exp.id, Session.participant == participant)).first()
    if previous:  # the same person always sees the same version
        return exp, next(a for a in exp.arms if a["key"] == previous.arm)
    index = db.scalar(select(func.count(func.distinct(Session.participant))).where(Session.experiment_id == exp.id)) or 0
    return exp, exp.arms[arm_sequence(exp.seed, len(exp.arms), index + 1)[-1]]


def experiment_rows(db, exp: Experiment) -> dict[str, list[dict]]:
    """One row per participant (their first finished session), grouped by the arm they were assigned."""
    rows, seen = {a["key"]: [] for a in exp.arms}, set()
    for s in all_of(db, Session, experiment_id=exp.id):
        if s.status == "active" or s.participant in seen:
            continue
        seen.add(s.participant)
        rows[s.arm].append(session_metrics(events_of(db, s.id), s.status, s.duration_ms, s.ease))
    return rows


def experiment_view(db, exp: Experiment) -> dict:
    sessions = all_of(db, Session, experiment_id=exp.id)
    result = stats.analyse(exp.arms, experiment_rows(db, exp), exp.primary_metric, exp.target_per_arm, exp.alpha)
    exposed = {}
    for a in exp.arms:
        ids = [s.id for s in sessions if s.arm == a["key"]]
        page = a.get("page")
        exposed[a["key"]] = {"assigned": len({s.participant for s in sessions if s.arm == a["key"]}), "exposed": db.scalar(
            select(func.count(func.distinct(Event.session_id))).where(Event.session_id.in_(ids), Event.type == "page", *([Event.page == page] if page else []))) if ids else 0}
    sources = {s.source for s in sessions}
    return {**row(exp), "result": result, "exposure": exposed, "synthetic": "synthetic" in sources, "human": "human" in sources}


# --- studies ---------------------------------------------------------------

def study_summary(db, study: Study) -> dict:
    count = lambda m, *w: db.scalar(select(func.count()).select_from(m).where(m.study_id == study.id, *w)) or 0
    return {**row(study), "settings": study_settings(study), "counts": {
        "sessions": count(Session, Session.status != "active"), "active": count(Session, Session.status == "active"),
        "completed": count(Session, Session.status == "completed"), "synthetic": count(Session, Session.source == "synthetic"),
        "frictions": count(Friction), "findings": count(Finding), "hypotheses": count(Hypothesis),
        "open_hypotheses": count(Hypothesis, Hypothesis.status == "open"),
        "variants": count(Variant), "awaiting_approval": count(Variant, Variant.status == "validated"),
        "experiments": count(Experiment)}}


def purge_expired(db) -> int:
    """Delete sessions older than each study's retention period."""
    gone = 0
    for study in all_of(db, Study):
        if study.kind == "sample":
            continue
        cutoff = now() - timedelta(days=study_settings(study)["retention_days"])
        gone += db.execute(delete(Session).where(Session.study_id == study.id, Session.created_at < cutoff)).rowcount
    db.commit()
    return gone


TABLES = [Session, Friction, Finding, Hypothesis, Variant, Experiment, AgentRun, AgentStep]


def export_study(db, study: Study) -> dict:
    data = {"format": "joycam-study-1", "study": row(study)}
    for m in TABLES:
        data[m.__tablename__] = [row(o, *(("token",) if m is Session else ("id",) if m is AgentStep else ())) for o in all_of(db, m, study_id=study.id)]
    ids = [s["id"] for s in data["sessions"]]
    for m in (Event, ReplayChunk, Interview):
        data[m.__tablename__] = [row(o, *(("id",) if m is ReplayChunk else ())) for o in db.scalars(select(m).where(m.session_id.in_(ids)).order_by(m.session_id, m.t if hasattr(m, "t") else m.id))]
    return data


def import_study(db, data: dict, kind: str | None = None) -> Study:
    from datetime import datetime
    if data.get("format") != "joycam-study-1":
        raise ValueError("Not a JoyCam study export")

    def build(model, d, **extra):
        cols = {c.name for c in model.__table__.columns}
        d = {k: v for k, v in {**d, **extra}.items() if k in cols}
        if isinstance(d.get("created_at"), str):
            d["created_at"] = datetime.fromisoformat(d["created_at"])
        return model(**d)

    study = build(Study, data["study"], **({"kind": kind} if kind else {}))
    db.add(study)
    db.flush()
    for m in TABLES:
        db.add_all(build(m, d) for d in data.get(m.__tablename__, []))
        db.flush()
    remap = {}
    events = []
    for d in data.get("events", []):
        e = build(Event, {k: v for k, v in d.items() if k != "id"})
        db.add(e)
        events.append((d.get("id"), e))
    db.flush()
    remap = {old: e.id for old, e in events}
    for f in all_of(db, Friction, study_id=study.id):
        f.event_ids = [remap.get(i, i) for i in f.event_ids]
    for m in (ReplayChunk, Interview):
        db.add_all(build(m, d) for d in data.get(m.__tablename__, []))
    db.commit()
    return study


