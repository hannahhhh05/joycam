"""Validated API inputs and structured AI outputs."""
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

EventType = Literal["page", "click", "scroll", "seen", "dwell", "field", "validation", "action", "idle", "task", "visual", "speech", "help"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class TaskIn(Strict):
    title: str = Field(min_length=3, max_length=120)
    instructions: str = Field(min_length=3, max_length=1000)


class StudySettings(Strict):
    interview_mode: Literal["live", "post_task", "off"] = "live"
    cooldown_s: int = Field(40, ge=5, le=600)
    max_questions: int = Field(3, ge=0, le=10)
    min_severity: int = Field(2, ge=1, le=3)
    min_sessions: int = Field(3, ge=1, le=100)
    max_iterations: int = Field(3, ge=1, le=10)
    target_per_arm: int = Field(20, ge=2, le=5000)
    retention_days: int = Field(30, ge=1, le=365)


class StudyIn(Strict):
    name: str = Field(min_length=3, max_length=160)
    objective: str = Field("", max_length=2000)
    target: Literal["demo-shop"] = "demo-shop"
    task: TaskIn
    metrics: list[Literal["completion", "time_s", "wasted_clicks", "nav_errors", "validation_errors", "help_requests", "ease"]] = ["completion"]
    settings: StudySettings = StudySettings()
    kind: Literal["study", "try"] = "study"


class Consent(Strict):
    behaviour: Literal[True]
    camera: bool = False
    microphone: bool = False


class SessionIn(Strict):
    participant: str = Field(min_length=4, max_length=64, pattern=r"^[\w-]+$")
    consent: Consent
    source: Literal["human", "synthetic"] = "human"
    walkthrough_variant: str | None = Field(None, max_length=32)


class EventIn(Strict):
    t: int = Field(ge=0, le=6 * 3600 * 1000)
    type: EventType
    page: str = Field("", max_length=40)
    component: str = Field("", max_length=60)
    data: dict[str, str | int | float | bool | None] = Field(default_factory=dict, max_length=14)


class EventBatch(Strict):
    events: list[EventIn] = Field(default_factory=list, max_length=500)
    replay: list[dict[str, Any]] = Field(default_factory=list, max_length=4000)
    now: int = Field(ge=0)


class AnswerIn(Strict):
    action: Literal["answer", "dismiss", "postpone"]
    text: str = Field("", max_length=1000)
    t: int = Field(ge=0)


class CompleteIn(Strict):
    status: Literal["completed", "abandoned"]
    duration_ms: int = Field(ge=0)


class EaseIn(Strict):
    ease: int = Field(ge=1, le=7)


class CheckIn(Strict):
    name: str = Field(max_length=120)
    passed: bool
    detail: str = Field("", max_length=600)


class ChecksIn(Strict):
    checks: list[CheckIn] = Field(min_length=1, max_length=40)


class DecisionIn(Strict):
    decision: Literal["approve", "reject", "regenerate", "restore"]
    feedback: str = Field("", max_length=600)


class ExperimentIn(Strict):
    name: str = Field(min_length=3, max_length=200)
    variant_ids: list[str] = Field(min_length=1, max_length=4)
    primary_metric: Literal["completion", "time_s", "wasted_clicks", "ease"] = "completion"
    target_per_arm: int = Field(20, ge=2, le=5000)


# --- structured AI outputs -------------------------------------------------

class AIQuestion(BaseModel):
    question: str


class AIFollowUp(BaseModel):
    ask: bool
    question: str


class AIHypothesis(BaseModel):
    family: Literal["discoverability", "unexpected_cost", "account_barrier", "label_ambiguity", "missing_feedback",
                    "filter_semantics", "validation_message", "exploration", "other"]
    statement: str
    supporting_evidence: list[str]
    contradicting_evidence: list[str]
    confidence: float
    validation: str
    alternative_explanations: list[str]


class AIHypotheses(BaseModel):
    enough_evidence: bool
    summary: str
    hypotheses: list[AIHypothesis]


class AIEdit(BaseModel):
    find: str
    replace: str


class AIPatch(BaseModel):
    file: str
    title: str
    explanation: str
    edits: list[AIEdit]
