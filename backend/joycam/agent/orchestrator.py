"""The closed research loop as an explicit state machine.

OBSERVE > DETECT > INVESTIGATE > HYPOTHESISE > GENERATE > APPROVAL > EXPERIMENT > EVALUATE > REFINE > (GENERATE | DONE)

`advance` performs exactly one transition and logs every tool call it makes. The run stops with
status "waiting" whenever it needs a person: more sessions, a browser check, an approval or a decision.
"""
import time
from contextlib import contextmanager

from sqlalchemy import delete, select

from .. import sandbox, service
from ..detection import page_name
from ..evidence import number, session_evidence
from ..models import AgentRun, AgentStep, Experiment, Finding, Friction, Hypothesis, Interview, Session, Study, Variant
from . import codemods
from .families import FAMILIES, band, confidence_cap, score
from .llm import LLMUnavailable

STATES = ["OBSERVE", "DETECT", "INVESTIGATE", "HYPOTHESISE", "GENERATE", "APPROVAL", "EXPERIMENT", "EVALUATE", "REFINE", "DONE"]


class Agent:
    def __init__(self, db, run: AgentRun, engine=None):
        self.db, self.run, self.engine = db, run, engine
        self.study = db.get(Study, run.study_id)
        self.cfg = service.study_settings(self.study)

    # -- logging -----------------------------------------------------------
    @contextmanager
    def tool(self, name: str, **inputs):
        step = AgentStep(run_id=self.run.id, study_id=self.study.id, state=self.run.state, tool=name, summary="", input=inputs, output={})
        start = time.perf_counter()
        try:
            yield step
        except Exception as e:
            step.status, step.summary = "error", f"{type(e).__name__}: {e}"[:400]
            raise
        finally:
            step.ms = int((time.perf_counter() - start) * 1000)
            self.db.add(step)
            self.db.flush()

    def go(self, state: str, message: str = ""):
        self.run.state, self.run.status, self.run.waiting_for, self.run.message = state, "done" if state == "DONE" else "running", None, message

    def wait(self, reason: str, message: str):
        self.run.status, self.run.waiting_for, self.run.message = "waiting", reason, message

    def remember(self, **kw):
        self.run.context = {**(self.run.context or {}), **kw}

    async def advance(self) -> AgentRun:
        if self.run.status in ("done", "failed"):
            return self.run
        try:
            await getattr(self, self.run.state.lower())()
        except (sandbox.SandboxError, LLMUnavailable) as e:
            self.wait("decision", f"Stopped for review: {e}")
        except Exception as e:  # recorded on the step; surface it instead of looping
            self.run.status, self.run.message = "failed", f"{type(e).__name__}: {e}"[:400]
        self.db.commit()
        return self.run

    # -- baseline sessions: the original interface only ---------------------
    def baseline(self) -> list[Session]:
        return [s for s in service.all_of(self.db, Session, study_id=self.study.id) if s.status != "active" and not s.variant_id]

    async def observe(self):
        with self.tool("list_sessions") as step:
            sessions = self.baseline()
            step.output = {"sessions": len(sessions), "completed": sum(s.status == "completed" for s in sessions)}
            step.summary = f"Found {len(sessions)} finished sessions on the original interface."
        if not sessions:
            return self.wait("sessions", "No finished sessions yet. Share the participant link, then run the agent again.")
        self.go("DETECT")

    async def detect(self):
        with self.tool("detect_friction") as step:
            kinds = {}
            for s in self.baseline():
                for f in service.refresh_frictions(self.db, s):
                    kinds[f.kind] = kinds.get(f.kind, 0) + 1
            step.output = kinds
            step.summary = f"{sum(kinds.values())} friction events across {len(kinds)} kinds." if kinds else "No friction events."
        if not kinds:
            return self.wait("sessions", "No friction was detected, so there is nothing to investigate yet. More sessions may show a pattern.")
        self.go("INVESTIGATE")

    async def investigate(self):
        sessions = self.baseline()
        with self.tool("build_evidence", sessions=len(sessions)) as step:
            items = []
            for s in sessions:
                items += session_evidence(service.session_row(s), service.events_of(self.db, s.id),
                                          [service.row(f) for f in service.all_of(self.db, Friction, session_id=s.id)],
                                          [service.row(i) for i in service.all_of(self.db, Interview, session_id=s.id)])
            by_type = {t: sum(i["type"] == t for i in items) for t in ("observed", "reported", "visual")}
            step.output, step.summary = by_type, f"Collected {len(items)} evidence items: {by_type['observed']} observed, {by_type['reported']} reported, {by_type['visual']} visual."
        with self.tool("write_findings") as step:
            # Findings linked to work in progress are kept; the rest are rebuilt from current evidence.
            used = set(self.db.scalars(select(Hypothesis.finding_id).join(Variant, Variant.hypothesis_id == Hypothesis.id).where(Hypothesis.study_id == self.study.id)))
            self.db.execute(delete(Finding).where(Finding.study_id == self.study.id, Finding.id.not_in(used)))
            kept = {f.page for f in service.all_of(self.db, Finding, study_id=self.study.id)}
            made = []
            for page in ("shop", "product", "cart", "account", "checkout"):
                here = [i for i in items if i["page"] == page or i["tag"] == "completed"]
                trouble = [i for i in here if "severity" in i or (i["tag"] == "answer" and set(i["topics"]) - {"none"})]
                affected = sorted({i["session_id"] for i in trouble})
                if not trouble or page in kept:
                    continue
                here = [i for i in here if i["tag"] != "completed" or i["session_id"] in affected]
                made.append(self._finding(page, here, trouble, affected, len(sessions)))
            step.output = {"findings": [f.title for f in made]}
            step.summary = f"Wrote {len(made)} findings. " + (f"{sum(not f.sufficient for f in made)} have too few sessions to rely on." if made else "")
        self.go("HYPOTHESISE")

    def _finding(self, page, items, trouble, affected, total):
        sufficient = len(affected) >= max(2, self.cfg["min_sessions"])
        gave_up = len({i["session_id"] for i in items if i["tag"] == "abandon"})
        kinds = {}
        for i in trouble:
            kinds.setdefault(i["tag"], set()).add(i["session_id"])
        top = sorted((k for k in kinds if k not in ("answer", "verbal")), key=lambda k: -len(kinds[k]))[:3]
        names = {"rage_click": "rapid repeat clicks", "dead_click": "clicks on things that are not controls", "no_response": "repeat clicks with no visible response",
                 "pogo": "opening a menu link and going straight back", "menu_hopping": "moving between menu links", "revisit": "going back and forth",
                 "pause_then_back": "a pause followed by going back", "scroll_hunt": "long scrolling before the next step", "validation_loop": "repeated form errors",
                 "undo": "reversing an action", "abandon": "giving up"}
        what = ", ".join(f"{names.get(k, k)} ({len(kinds[k])})" for k in top) or "comments from participants"
        plural = "person" if len(affected) == 1 else "people"
        f = Finding(study_id=self.study.id, page=page, components=sorted({i["component"] for i in trouble if i["component"]}),
                    title=f"{len(affected)} of {total} {plural if total == 1 else 'people'} had trouble on the {page_name(page)}",
                    summary=f"Observed: {what}." + (f" {gave_up} left the task here." if gave_up else "")
                    + ("" if sufficient else f" This is based on {len(affected)} session{'s' if len(affected) != 1 else ''}, which is not enough to generalise."),
                    session_ids=affected, sessions_observed=total, sufficient=sufficient, evidence=number(items),
                    severity=round(sum(max((i.get("severity", 1) for i in trouble if i["session_id"] == s), default=1) for s in affected) / max(total, 1) + gave_up / max(total, 1), 2))
        self.db.add(f)
        self.db.flush()
        return f

    async def hypothesise(self):
        findings = sorted(service.all_of(self.db, Finding, study_id=self.study.id), key=lambda f: -f.severity)
        existing = service.all_of(self.db, Hypothesis, study_id=self.study.id)
        done, count = {h.finding_id for h in existing}, len(existing)
        for f in findings:
            if f.id in done:
                continue
            with self.tool("generate_hypotheses", finding=f.title, evidence=len(f.evidence)) as step:
                made, step.engine = None, "rules"
                if self.engine:
                    try:
                        made = await self._claude_hypotheses(f)
                        step.engine, step.tokens = self.engine.name, self.engine.last_tokens
                    except LLMUnavailable as e:
                        step.output = {"fallback": str(e)}
                made = made or self._rule_hypotheses(f)
                for h in made:
                    count += 1
                    self.db.add(Hypothesis(study_id=self.study.id, finding_id=f.id, code=f"H{count}", engine=step.engine, **h))
                step.output = {**step.output, "hypotheses": [{"statement": h["statement"], "confidence": h["confidence"], "band": h["band"]} for h in made]}
                step.summary = f"{len(made)} competing explanations for the {page_name(f.page)}."
        self.db.flush()
        if not any(f.sufficient for f in findings) and self.study.kind != "try":
            return self.wait("sessions", f"Evidence is thin: no finding reaches {self.cfg['min_sessions']} affected sessions. Record more sessions before changing the interface.")
        self.go("GENERATE")

    def _rule_hypotheses(self, f: Finding) -> list[dict]:
        out = []
        for family, spec in FAMILIES.items():
            if f.page not in spec["pages"]:
                continue
            s = score(family, f.evidence)
            if not s["supporting"] and family != "exploration":
                continue
            comps = sorted({i["component"] for i in f.evidence if i["eid"] in s["supporting"] and i["component"]})
            out.append({"family": family, "statement": spec["statement"].format(page=page_name(f.page)), **s, "components": comps,
                        "band": band(s["confidence"], s["n_sessions"]), "validation": spec["validation"]})
        out.sort(key=lambda h: -h["confidence"])
        for h in out:
            h["alternatives"] = [o["statement"] for o in out if o is not h][:3]
        return out

    async def _claude_hypotheses(self, f: Finding) -> list[dict]:
        result = await self.engine.hypotheses(page_name(f.page), self.study.objective, f.evidence)
        index, out = {e["eid"]: e for e in f.evidence}, []
        for h in result.hypotheses:
            support = [e for e in h.supporting_evidence if e in index and index[e]["type"] != "visual"]
            if not support:  # not traceable to recorded evidence, so it is not shown
                continue
            n = len({index[e]["session_id"] for e in support})
            conf = round(min(max(h.confidence, 0), confidence_cap(n)), 2)
            out.append({"family": h.family, "statement": h.statement, "supporting": support,
                        "contradicting": [e for e in h.contradicting_evidence if e in index], "n_sessions": n, "confidence": conf,
                        "band": band(conf, n), "validation": h.validation, "alternatives": h.alternative_explanations[:3],
                        "components": sorted({index[e]["component"] for e in support if index[e]["component"]})})
        if len(out) < 2:
            raise LLMUnavailable("Fewer than two traceable hypotheses")
        return out

    # -- code generation ----------------------------------------------------
    def candidates(self) -> list[Hypothesis]:
        findings = {f.id: f for f in service.all_of(self.db, Finding, study_id=self.study.id)}
        ok = [h for h in service.all_of(self.db, Hypothesis, study_id=self.study.id)
              if h.status == "open" and h.family != "exploration" and h.supporting and h.finding_id in findings
              and (findings[h.finding_id].sufficient or self.study.kind == "try") and (self.engine or self.templates(h))]
        return sorted(ok, key=lambda h: -(h.confidence * (1 + findings[h.finding_id].severity)))

    def templates(self, h: Hypothesis) -> list[dict]:
        page = self.db.get(Finding, h.finding_id).page
        near = {"cart": {"cart", "product"}, "checkout": {"checkout", "cart"}, "product": {"product", "shop"}}.get(page, {page})
        return [o for o in codemods.options(h.family) if sandbox.COMPONENTS[o["file"]]["page"] in near]

    async def generate(self):
        options = self.candidates()
        if not options:
            return self.go("DONE", self.conclusion())
        await self.build_variant(options[0])

    async def build_variant(self, h: Hypothesis, feedback: str = "") -> Variant | None:
        earlier = [v for v in service.all_of(self.db, Variant, study_id=self.study.id) if v.hypothesis_id == h.id]
        finding = self.db.get(Finding, h.finding_id)
        patch, engine, tokens, note = None, "rules", 0, ""
        if self.engine:
            try:
                ai = await self.engine.patch(service.row(h), [e for e in finding.evidence if e["eid"] in h.supporting], feedback, [v.title for v in earlier])
                patch = {"id": "ai", "file": ai.file, "title": ai.title, "explanation": ai.explanation, "edits": [(e.find, e.replace) for e in ai.edits]}
                engine, tokens = self.engine.name, self.engine.last_tokens
            except LLMUnavailable as e:
                note = str(e)
        if not patch:
            used = {v.strategy for v in earlier}
            patch = next((o for o in self.templates(h) if o["id"] not in used), None)
        if not patch:
            h.status = "inconclusive"
            h.history = [*h.history, {"event": "no_more_changes", "text": "Every available change for this explanation was rejected."}]
            with self.tool("propose_change", hypothesis=h.code) as step:
                step.summary = f"No further change available for {h.code}."
            self.go("GENERATE")
            return None
        with self.tool("read_component", file=patch["file"]) as step:
            before = sandbox.read_component(patch["file"])
            step.output, step.summary = {"lines": before.count("\n")}, f"Read {patch['file']} ({before.count(chr(10))} lines)."
        with self.tool("propose_change", hypothesis=h.code, file=patch["file"]) as step:
            after = sandbox.apply_edits(before, patch["edits"])
            step.engine, step.tokens = engine, tokens
            step.output = {"strategy": patch["id"], "edits": len(patch["edits"]), **({"fallback": note} if note else {})}
            step.summary = patch["title"]
        with self.tool("check_source", file=patch["file"]) as step:
            checks = sandbox.static_checks(patch["file"], before, after)
            bad = [c for c in checks if not c["pass"]]
            step.output, step.status = {"passed": len(checks) - len(bad), "failed": [c["name"] for c in bad]}, "error" if bad else "ok"
            step.summary = f"{len(checks) - len(bad)} of {len(checks)} source checks passed."
        v = Variant(study_id=self.study.id, hypothesis_id=h.id, version=len(earlier) + 1, file=patch["file"], title=patch["title"], explanation=patch["explanation"],
                    before=before, after=after, diff=sandbox.make_diff(patch["file"], before, after), strategy=patch["id"], checks=checks,
                    status="invalid" if bad else "generated", engine=engine)
        for old in earlier:
            if old.status in ("generated", "validated"):
                old.status = "superseded"
        self.db.add(v)
        self.db.flush()
        self.remember(hypothesis=h.id, variant=v.id)
        self.run.state = "APPROVAL"
        if bad:
            self.wait("decision", "The generated change failed its source checks. Regenerate or reject it.")
        else:
            self.wait("preview", "The change is ready to compile and exercise in the sandbox.")
        return v

    async def approval(self):
        v = self.db.get(Variant, self.run.context.get("variant", ""))
        if v is None:
            return self.go("GENERATE")
        if v.status == "generated":
            return self.wait("preview", "Waiting for the sandbox to compile and exercise the change.")
        if v.status in ("validated", "invalid"):
            return self.wait("approval" if v.status == "validated" else "decision", f"Review \u201c{v.title}\u201d before anyone sees it." if v.status == "validated" else "The change failed its checks. Regenerate or reject it.")
        h = self.db.get(Hypothesis, v.hypothesis_id)
        if v.status in ("rejected", "superseded"):
            with self.tool("record_decision", variant=v.title) as step:
                step.summary = f"Change rejected. Looking for another way to test {h.code}."
            await self.build_variant(h)
            return
        tested = {a["variant_id"] for e in service.all_of(self.db, Experiment, study_id=self.study.id) for a in e.arms if a["variant_id"]}
        ready = [x for x in service.all_of(self.db, Variant, study_id=self.study.id) if x.status == "approved" and x.id not in tested]
        if not ready:
            return self.go("EXPERIMENT")
        with self.tool("create_experiment", variants=[x.title for x in ready]) as step:
            exp = create_experiment(self.db, self.study, f"Test {h.code}: {v.title}" if len(ready) == 1 else f"Compare {len(ready)} competing changes", ready[:4], "completion", self.cfg["target_per_arm"])
            step.output = {"experiment": exp.id, "arms": len(exp.arms), "target_per_arm": exp.target_per_arm}
            step.summary = f"Started a randomised test with {len(exp.arms)} versions, {exp.target_per_arm} people each."
        self.remember(experiment=exp.id)
        self.go("EXPERIMENT")

    async def experiment(self):
        exp = self.db.get(Experiment, self.run.context.get("experiment", ""))
        if exp is None:
            return self.go("GENERATE")
        with self.tool("check_enrolment", experiment=exp.name) as step:
            counts = {k: len(v) for k, v in service.experiment_rows(self.db, exp).items()}
            short = sum(max(0, exp.target_per_arm - c) for c in counts.values())
            step.output, step.summary = counts, "Enrolment complete." if not short else f"{short} more participants needed."
        if short and exp.status == "running":
            return self.wait("participants", f"{short} more participants are needed before results can be read.")
        self.go("EVALUATE")

    async def evaluate(self):
        exp = self.db.get(Experiment, self.run.context["experiment"])
        with self.tool("analyse_experiment", experiment=exp.name) as step:
            view = service.experiment_view(self.db, exp)
            d = view["result"]["decision"]
            step.output = {"decision": d, "counts": view["result"]["counts"],
                           "primary": [{k: c.get(k) for k in ("arm", "diff", "ci", "p_adjusted", "effect")} for c in view["result"]["comparisons"] if c["primary"]]}
            step.summary = d["text"]
        if exp.status == "running":
            exp.status = "complete"
        self.remember(decision=d["verdict"])
        self.go("REFINE")

    async def refine(self):
        exp = self.db.get(Experiment, self.run.context["experiment"])
        result = service.experiment_view(self.db, exp)["result"]
        verdict = result["decision"]["verdict"]
        with self.tool("revise_hypotheses", verdict=verdict) as step:
            notes = []
            for arm in exp.arms[1:]:
                v = self.db.get(Variant, arm["variant_id"])
                h = self.db.get(Hypothesis, v.hypothesis_id)
                comp = next((c for c in result["comparisons"] if c["primary"] and c["arm"] == arm["key"]), None)
                better = bool(comp and comp.get("p_adjusted") is not None and comp["p_adjusted"] < exp.alpha and comp["diff"] > 0)
                old = h.confidence
                if verdict == "insufficient":
                    h.status, text = "inconclusive", "The test stopped before reaching its planned size, so belief is unchanged."
                elif better:
                    h.status, h.confidence, text = "supported", round(min(0.95, old + (1 - old) * 0.5), 2), "The change built on this explanation improved the primary metric."
                else:
                    h.status, h.confidence, text = "weakened", round(old * 0.6, 2), "The change built on this explanation did not improve the primary metric."
                h.band = band(h.confidence, h.n_sessions)
                h.history = [*h.history, {"event": "experiment", "experiment": exp.id, "from": old, "to": h.confidence, "text": text}]
                notes.append(f"{h.code} {h.status} ({old:.0%} to {h.confidence:.0%})")
            step.output, step.summary = {"changes": notes}, "; ".join(notes) + "."
        self.db.flush()
        nxt = self.candidates()
        if self.run.iteration >= self.cfg["max_iterations"]:
            return self.go("DONE", self.conclusion() + f" Stopped at the limit of {self.cfg['max_iterations']} iterations.")
        if not nxt:
            return self.go("DONE", self.conclusion())
        self.run.iteration += 1
        self.run.state = "GENERATE"
        self.remember(variant=None, experiment=None)
        self.wait("decision", f"{self.conclusion()} Next, the agent suggests testing {nxt[0].code}: {nxt[0].statement}")

    def conclusion(self) -> str:
        hyps = service.all_of(self.db, Hypothesis, study_id=self.study.id)
        won = [h for h in hyps if h.status == "supported"]
        lost = [h for h in hyps if h.status == "weakened"]
        synthetic = any(s.source == "synthetic" for s in service.all_of(self.db, Session, study_id=self.study.id))
        parts = []
        for h in won:
            v = next((v for v in service.all_of(self.db, Variant, hypothesis_id=h.id) if v.status == "approved"), None)
            parts.append(f"Recommendation: ship \u201c{v.title if v else h.statement}\u201d, supported by a controlled test of {h.code}.")
        if lost:
            parts.append(f"Not supported: {', '.join(h.code for h in lost)}.")
        if not parts:
            parts.append("No change can be recommended from the evidence so far.")
        if synthetic:
            parts.append("This study includes simulated participants, so treat it as a demonstration.")
        return " ".join(parts)


def create_experiment(db, study: Study, name: str, variants: list[Variant], primary: str, target: int) -> Experiment:
    for v in variants:
        if v.status != "approved":
            raise sandbox.SandboxError(f"\u201c{v.title}\u201d has not been approved")
    for running in service.all_of(db, Experiment, study_id=study.id, status="running"):
        running.status = "stopped"
    arms = [{"key": "control", "label": "Original", "variant_id": None, "page": sandbox.COMPONENTS[variants[0].file]["page"] if len(variants) == 1 else None}]
    for i, v in enumerate(variants):
        arms.append({"key": f"variant_{chr(97 + i)}", "label": v.title, "variant_id": v.id, "page": sandbox.COMPONENTS[v.file]["page"]})
        db.get(Hypothesis, v.hypothesis_id).status = "testing"
    exp = Experiment(study_id=study.id, name=name, arms=arms, primary_metric=primary, target_per_arm=target)
    db.add(exp)
    db.flush()
    return exp
