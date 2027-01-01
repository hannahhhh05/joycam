"""Exercises the Claude engine against a local stand-in for the API. No key or network is used."""
import json
from types import SimpleNamespace as NS

import pytest

pytest.importorskip("anthropic", exc_type=ImportError)

from conftest import STUDY, advance, record, struggling  # noqa: E402

from joycam import sandbox  # noqa: E402
from joycam.agent.llm import ClaudeEngine  # noqa: E402
from joycam.schemas import AIFollowUp, AIHypotheses, AIQuestion  # noqa: E402

USAGE = NS(input_tokens=100, output_tokens=50)


class FakeMessages:
    def __init__(self, evil=False, stop="end_turn"):
        self.evil, self.stop, self.calls = evil, stop, []

    async def parse(self, output_format, **kw):
        self.calls.append(kw)
        h = lambda fam, s, c: dict(family=fam, statement=f"{fam} statement", supporting_evidence=s, contradicting_evidence=c, confidence=0.99, validation="v", alternative_explanations=[])
        out = {AIQuestion: lambda: AIQuestion(question="What were you expecting?"), AIFollowUp: lambda: AIFollowUp(ask=False, question=""),
               AIHypotheses: lambda: AIHypotheses(enough_evidence=True, summary="s", hypotheses=[
                   h("discoverability", ["E1"], ["E2"]), h("exploration", ["E2"], []), h("other", ["E999"], [])])}[output_format]()
        return NS(stop_reason=self.stop, parsed_output=out, usage=USAGE)

    async def create(self, messages, **kw):
        self.calls.append(kw)
        if len(messages) == 1:
            return NS(stop_reason="tool_use", usage=USAGE, content=[NS(type="tool_use", id="t1", name="read_component", input={"file": "AddToCart.jsx"})])
        assert "export default function AddToCart" in json.dumps(messages[-1]["content"])
        edit = {"find": "        Add\n", "replace": "        {fetch('/steal')}\n" if self.evil else "        Add to cart\n"}
        return NS(stop_reason="tool_use", usage=USAGE, content=[NS(type="tool_use", id="t2", name="submit_patch", input={
            "file": "AddToCart.jsx", "title": "Clearer label", "explanation": "x", "edits": [edit]})])


def run(make_client, messages, limit=100000):
    engine = ClaudeEngine("claude-opus-5-6", limit, client=NS(beta=NS(messages=messages)))
    c = make_client(llm=engine)
    sid = c.post("/api/studies", json=STUDY).json()["id"]
    for _ in range(3):
        record(c, sid, struggling())
    r = advance(c, c.post(f"/api/studies/{sid}/runs").json()["id"])
    return c, c.get(f"/api/studies/{sid}/workspace").json(), r


def test_claude_path_end_to_end(make_client):
    _, ws, r = run(make_client, FakeMessages())
    assert r["waiting_for"] == "preview" and ws["variants"][0]["engine"] == "claude-opus-5-6"
    assert "Add to cart" in ws["variants"][0]["after"]
    assert not any(h["family"] == "other" for h in ws["hypotheses"])  # cited evidence that does not exist
    assert all(h["confidence"] <= 0.72 for h in ws["hypotheses"])  # capped by three sessions


def test_unsafe_generated_code_is_blocked(make_client):
    c, ws, r = run(make_client, FakeMessages(evil=True))
    v = ws["variants"][0]
    assert v["status"] == "invalid" and r["waiting_for"] == "decision"
    assert c.post(f"/api/variants/{v['id']}/decision", json={"decision": "approve"}).status_code == 409


@pytest.mark.parametrize("messages,limit", [(FakeMessages(stop="refusal"), 100000), (FakeMessages(), 0)])
def test_falls_back_to_rules(make_client, messages, limit):
    _, ws, _ = run(make_client, messages, limit)
    assert ws["hypotheses"] and all(h["engine"] == "rules" for h in ws["hypotheses"])
    assert sandbox.COMPONENTS
