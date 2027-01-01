"""Persistent storage for studies, sessions, evidence, hypotheses, variants, experiments and agent logs."""
import secrets
from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


def new_id(prefix: str):
    return lambda: f"{prefix}_{secrets.token_hex(6)}"


def now() -> datetime:
    return datetime.now(timezone.utc)


def study_fk():
    return mapped_column(ForeignKey("studies.id", ondelete="CASCADE"), index=True)


def session_fk():
    return mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"), index=True)


class Study(Base):
    __tablename__ = "studies"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id("std"))
    name: Mapped[str] = mapped_column(String(160))
    objective: Mapped[str] = mapped_column(Text, default="")
    target: Mapped[str] = mapped_column(String(80), default="demo-shop")
    task: Mapped[dict] = mapped_column(JSON, default=dict)
    metrics: Mapped[list] = mapped_column(JSON, default=list)
    settings: Mapped[dict] = mapped_column(JSON, default=dict)
    kind: Mapped[str] = mapped_column(String(16), default="study")  # study | sample | try
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Session(Base):
    __tablename__ = "sessions"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id("ses"))
    study_id: Mapped[str] = study_fk()
    token: Mapped[str] = mapped_column(String(64), default=lambda: secrets.token_urlsafe(24))
    participant: Mapped[str] = mapped_column(String(64), index=True)
    source: Mapped[str] = mapped_column(String(16), default="human")  # human | synthetic
    consent: Mapped[dict] = mapped_column(JSON, default=dict)
    experiment_id: Mapped[str | None] = mapped_column(String(32), index=True, default=None)
    arm: Mapped[str | None] = mapped_column(String(32), default=None)
    variant_id: Mapped[str | None] = mapped_column(String(32), default=None)
    status: Mapped[str] = mapped_column(String(16), default="active")  # active | completed | abandoned
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    ease: Mapped[int | None] = mapped_column(Integer, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (Index("ix_events_session_t", "session_id", "t"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = session_fk()
    t: Mapped[int] = mapped_column(Integer)  # ms on the shared session clock
    type: Mapped[str] = mapped_column(String(24))
    page: Mapped[str] = mapped_column(String(40), default="")
    component: Mapped[str] = mapped_column(String(60), default="")
    data: Mapped[dict] = mapped_column(JSON, default=dict)


class ReplayChunk(Base):
    __tablename__ = "replay_chunks"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = session_fk()
    data: Mapped[list] = mapped_column(JSON)


class Friction(Base):
    __tablename__ = "friction_events"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id("frc"))
    study_id: Mapped[str] = study_fk()
    session_id: Mapped[str] = session_fk()
    signature: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(32))
    t: Mapped[int] = mapped_column(Integer)
    t_end: Mapped[int] = mapped_column(Integer)
    page: Mapped[str] = mapped_column(String(40))
    component: Mapped[str] = mapped_column(String(60))
    label: Mapped[str] = mapped_column(String(120))
    severity: Mapped[int] = mapped_column(Integer)
    confidence: Mapped[float] = mapped_column(Float)
    observation: Mapped[str] = mapped_column(Text)
    interpretations: Mapped[list] = mapped_column(JSON, default=list)
    event_ids: Mapped[list] = mapped_column(JSON, default=list)
    visual: Mapped[list] = mapped_column(JSON, default=list)


class Interview(Base):
    __tablename__ = "interviews"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id("int"))
    session_id: Mapped[str] = session_fk()
    friction_id: Mapped[str | None] = mapped_column(String(32), default=None)
    parent_id: Mapped[str | None] = mapped_column(String(32), default=None)
    t: Mapped[int] = mapped_column(Integer)
    page: Mapped[str] = mapped_column(String(40), default="")
    component: Mapped[str] = mapped_column(String(60), default="")
    mode: Mapped[str] = mapped_column(String(16), default="live")  # live | post_task
    question: Mapped[str] = mapped_column(Text)
    basis: Mapped[str] = mapped_column(Text, default="")  # the observed behaviour that prompted it
    status: Mapped[str] = mapped_column(String(16), default="asked")  # asked | answered | dismissed | postponed
    answer: Mapped[str | None] = mapped_column(Text, default=None)
    topics: Mapped[list] = mapped_column(JSON, default=list)
    engine: Mapped[str] = mapped_column(String(40), default="rules")


class Finding(Base):
    __tablename__ = "findings"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id("fnd"))
    study_id: Mapped[str] = study_fk()
    page: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(Text)
    summary: Mapped[str] = mapped_column(Text)
    components: Mapped[list] = mapped_column(JSON, default=list)
    session_ids: Mapped[list] = mapped_column(JSON, default=list)
    sessions_observed: Mapped[int] = mapped_column(Integer, default=0)
    severity: Mapped[float] = mapped_column(Float, default=0)
    sufficient: Mapped[bool] = mapped_column(Boolean, default=False)
    evidence: Mapped[list] = mapped_column(JSON, default=list)
    engine: Mapped[str] = mapped_column(String(40), default="rules")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Hypothesis(Base):
    __tablename__ = "hypotheses"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id("hyp"))
    study_id: Mapped[str] = study_fk()
    finding_id: Mapped[str] = mapped_column(ForeignKey("findings.id", ondelete="CASCADE"), index=True)
    code: Mapped[str] = mapped_column(String(12))
    family: Mapped[str] = mapped_column(String(32))
    statement: Mapped[str] = mapped_column(Text)
    supporting: Mapped[list] = mapped_column(JSON, default=list)  # evidence refs
    contradicting: Mapped[list] = mapped_column(JSON, default=list)
    components: Mapped[list] = mapped_column(JSON, default=list)
    n_sessions: Mapped[int] = mapped_column(Integer, default=0)
    confidence: Mapped[float] = mapped_column(Float, default=0)
    band: Mapped[str] = mapped_column(String(16), default="insufficient")
    validation: Mapped[str] = mapped_column(Text, default="")
    alternatives: Mapped[list] = mapped_column(JSON, default=list)
    status: Mapped[str] = mapped_column(String(16), default="open")  # open|testing|supported|weakened|inconclusive
    history: Mapped[list] = mapped_column(JSON, default=list)
    engine: Mapped[str] = mapped_column(String(40), default="rules")


class Variant(Base):
    __tablename__ = "variants"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id("var"))
    study_id: Mapped[str] = study_fk()
    hypothesis_id: Mapped[str] = mapped_column(ForeignKey("hypotheses.id", ondelete="CASCADE"), index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    file: Mapped[str] = mapped_column(String(60))
    title: Mapped[str] = mapped_column(Text)
    explanation: Mapped[str] = mapped_column(Text)
    before: Mapped[str] = mapped_column(Text)
    after: Mapped[str] = mapped_column(Text)
    diff: Mapped[str] = mapped_column(Text)
    strategy: Mapped[str] = mapped_column(String(60), default="")
    checks: Mapped[list] = mapped_column(JSON, default=list)
    # generated -> validated -> approved | rejected | invalid | superseded
    status: Mapped[str] = mapped_column(String(16), default="generated")
    engine: Mapped[str] = mapped_column(String(40), default="rules")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Experiment(Base):
    __tablename__ = "experiments"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id("exp"))
    study_id: Mapped[str] = study_fk()
    name: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="running")  # running | stopped | complete
    arms: Mapped[list] = mapped_column(JSON)
    primary_metric: Mapped[str] = mapped_column(String(32), default="completion")
    target_per_arm: Mapped[int] = mapped_column(Integer, default=20)
    alpha: Mapped[float] = mapped_column(Float, default=0.05)
    seed: Mapped[str] = mapped_column(String(32), default=lambda: secrets.token_hex(8))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AgentRun(Base):
    __tablename__ = "agent_runs"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id("run"))
    study_id: Mapped[str] = study_fk()
    state: Mapped[str] = mapped_column(String(16), default="OBSERVE")
    status: Mapped[str] = mapped_column(String(16), default="running")  # running | waiting | done | failed
    waiting_for: Mapped[str | None] = mapped_column(String(32), default=None)
    message: Mapped[str] = mapped_column(Text, default="")
    iteration: Mapped[int] = mapped_column(Integer, default=1)
    context: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AgentStep(Base):
    __tablename__ = "agent_steps"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    run_id: Mapped[str] = mapped_column(ForeignKey("agent_runs.id", ondelete="CASCADE"), index=True)
    study_id: Mapped[str] = study_fk()
    state: Mapped[str] = mapped_column(String(16))
    tool: Mapped[str] = mapped_column(String(40))
    summary: Mapped[str] = mapped_column(Text)
    input: Mapped[dict] = mapped_column(JSON, default=dict)
    output: Mapped[dict] = mapped_column(JSON, default=dict)
    status: Mapped[str] = mapped_column(String(16), default="ok")
    engine: Mapped[str] = mapped_column(String(40), default="rules")
    ms: Mapped[int] = mapped_column(Integer, default=0)
    tokens: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
