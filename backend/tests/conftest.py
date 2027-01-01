import os
import uuid

import pytest
from fastapi.testclient import TestClient

from joycam.app import create_app
from joycam.config import Settings
from joycam.db import Base, make_engine


@pytest.fixture
def make_client():
    """CI sets TEST_DATABASE_URL so the same tests also run against PostgreSQL."""
    url = os.getenv("TEST_DATABASE_URL", "sqlite://")

    def build(llm=None, **kw):
        if not url.startswith("sqlite"):
            e = make_engine(url)
            Base.metadata.drop_all(e)
            e.dispose()
        opts = {"admin_token": "", "llm_enabled": False, "rate_limit_per_minute": 100000, "github_token": "", "github_repo": "", **kw}
        return TestClient(create_app(Settings(database_url=url, **opts), llm=llm))
    return build


@pytest.fixture
def client(make_client):
    return make_client()


STUDY = {"name": "Lamp checkout", "objective": "Find what stops people buying", "task": {"title": "Buy a lamp", "instructions": "Buy a lamp under $80"},
         "metrics": ["completion"], "settings": {"min_sessions": 2, "target_per_arm": 4}}


class Trace:
    """Builds an event stream the way the browser tracker would."""
    def __init__(self):
        self.events, self.t = [], 0

    def add(self, type_, page="", component="", after=500, **data):
        self.t += after
        self.events.append({"t": self.t, "type": type_, "page": page, "component": component, "data": data})
        return self

    def page(self, page, after=500, key=None):
        return self.add("page", page, after=after, key=key or page)

    def click(self, page, component, after=500, effect=True, interactive=True, role="", label=None, x=10, y=10):
        return self.add("click", page, component, after=after, effect=effect, interactive=interactive, role=role, label=label or component, x=x, y=y)

    def numbered(self):
        return [{**e, "id": i + 1} for i, e in enumerate(self.events)]


def struggling(give_up=True):
    t = Trace().page("shop").click("shop", "card", after=3000).page("product", after=100, key="product:1")
    t.click("product", "add-button", effect=False, role="primary", label="Add button", after=2000)
    t.click("product", "add-button", effect=False, role="primary", label="Add button", after=3000)
    t.click("product", "nav-cart", role="nav", label="Cart link", after=2000).page("cart", after=100)
    t.add("seen", "cart", "cart-subtotal", role="price", label="Cart subtotal", after=100)
    for y, d in ((300, .4), (900, .95), (200, .95), (900, .95)):
        t.add("scroll", "cart", y=y, depth=d, after=3000)
    if give_up:
        return t.add("task", "cart", status="abandoned", after=2000)
    return t.click("cart", "checkout-button", role="primary", label="Checkout button", after=1000).page("account", after=50).page("checkout", after=4000).page("done", after=9000).add("task", "done", status="completed")


def smooth():
    t = Trace().page("shop").click("shop", "card", after=2000).page("product", after=100, key="product:1")
    t.click("product", "add-button", role="primary", label="Add button", after=2000).add("action", "product", "add-button", name="add_to_cart", key="1", after=5)
    t.click("product", "nav-cart", role="nav", label="Cart link", after=1500).page("cart", after=100)
    t.click("cart", "checkout-button", role="primary", label="Checkout button", after=2000)
    return t.page("account", after=50).page("checkout", after=4000).page("done", after=9000).add("task", "done", status="completed")


def record(client, study_id, trace, participant=None, ease=None, **join):
    s = client.post(f"/api/join/{study_id}", json={"participant": participant or uuid.uuid4().hex[:12], "consent": {"behaviour": True}, **join}).json()
    h = {"X-Session-Token": s["token"]}
    base = f"/api/sessions/{s['session_id']}"
    r = client.post(f"{base}/events", headers=h, json={"events": trace.events, "replay": [], "now": trace.t})
    assert r.status_code == 200, r.text
    status = next((e["data"]["status"] for e in trace.events if e["type"] == "task"), "abandoned")
    done = client.post(f"{base}/complete", headers=h, json={"status": status, "duration_ms": trace.t}).json()
    if ease:
        client.post(f"{base}/ease", headers=h, json={"ease": ease})
    return {**s, "headers": h, "live": r.json(), "post": done["questions"]}


def advance(client, run_id, limit=12):
    for _ in range(limit):
        r = client.post(f"/api/runs/{run_id}/advance").json()["run"]
        if r["status"] != "running":
            return r
    raise AssertionError("run did not settle")


def pass_checks(client, variant_id):
    return client.post(f"/api/variants/{variant_id}/checks", json={"checks": [{"name": "Compiles", "passed": True}]}).json()
