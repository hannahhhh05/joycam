from conftest import STUDY, advance, pass_checks, record, smooth, struggling


def study(client, **settings):
    return client.post("/api/studies", json={**STUDY, "settings": {**STUDY["settings"], **settings}}).json()["id"]


def test_consent_is_required(client):
    sid = study(client)
    r = client.post(f"/api/join/{sid}", json={"participant": "person1", "consent": {"behaviour": False}})
    assert r.status_code == 422


def test_participant_can_only_touch_own_session_and_can_delete_it(client):
    sid = study(client)
    a, b = record(client, sid, smooth()), record(client, sid, smooth())
    url = f"/api/sessions/{a['session_id']}"
    assert client.delete(url, headers=b["headers"]).status_code == 403
    assert client.delete(url, headers=a["headers"]).status_code == 204
    assert client.get(f"{url}/detail").status_code == 404


def test_tokens_never_leak(client):
    sid = study(client)
    s = record(client, sid, smooth())
    for path in (f"/api/studies/{sid}/workspace", f"/api/studies/{sid}/export", f"/api/sessions/{s['session_id']}/detail"):
        assert s["token"] not in client.get(path).text


def test_researcher_key(make_client):
    c = make_client(admin_token="k3y")
    assert c.get("/api/studies").status_code == 401
    assert c.get("/api/studies", headers={"Authorization": "Bearer k3y"}).status_code == 200


def test_rate_limit(make_client):
    c = make_client(rate_limit_per_minute=3)
    assert [c.get("/api/health").status_code for _ in range(4)] == [200, 200, 200, 429]


def test_interview_respects_cooldown_follow_up_and_dismissal(client):
    sid = study(client, cooldown_s=600)
    s = client.post(f"/api/join/{sid}", json={"participant": "person1", "consent": {"behaviour": True}}).json()
    h, base = {"X-Session-Token": s["token"]}, f"/api/sessions/{s['session_id']}"
    ev = struggling().events
    upto = next(i for i, e in enumerate(ev) if e["page"] == "cart")
    q = client.post(f"{base}/events", headers=h, json={"events": ev[:upto], "now": ev[upto]["t"]}).json()["question"]
    assert "Add button".lower() in q["question"].lower() and q["basis"]
    nxt = client.post(f"{base}/interview/{q['id']}", headers=h, json={"action": "answer", "text": "I could not tell if it worked", "t": 9000}).json()
    assert nxt["answered"]["topics"] and nxt["next"]["parent_id"] == q["id"]
    end = client.post(f"{base}/interview/{nxt['next']['id']}", headers=h, json={"action": "dismiss", "t": 9500}).json()
    assert end["answered"]["status"] == "dismissed" and end["next"] is None
    again = client.post(f"{base}/events", headers=h, json={"events": ev[upto:], "now": ev[-1]["t"]}).json()
    assert again["question"] is None


def test_agent_asks_for_more_evidence_when_thin(client):
    sid = study(client)
    run = client.post(f"/api/studies/{sid}/runs").json()
    assert advance(client, run["id"])["waiting_for"] == "sessions"
    record(client, sid, struggling())
    run = client.post(f"/api/studies/{sid}/runs").json()
    r = advance(client, run["id"])
    assert r["waiting_for"] == "sessions" and "thin" in r["message"]
    ws = client.get(f"/api/studies/{sid}/workspace").json()
    assert ws["variants"] == [] and not any(f["sufficient"] for f in ws["findings"])
    assert all(h["band"] == "insufficient" for h in ws["hypotheses"])


def test_closed_loop(client):
    sid = study(client)
    for _ in range(3):
        record(client, sid, struggling())
    record(client, sid, smooth(), ease=6)
    run = client.post(f"/api/studies/{sid}/runs").json()
    assert advance(client, run["id"])["waiting_for"] == "preview"
    ws = client.get(f"/api/studies/{sid}/workspace").json()
    cart = next(f for f in ws["findings"] if f["page"] == "cart")
    ids = {e["eid"] for e in cart["evidence"]}
    rivals = [h for h in ws["hypotheses"] if h["finding_id"] == cart["id"]]
    assert len(rivals) >= 2
    assert all(set(h["supporting"]) | set(h["contradicting"]) <= ids for h in rivals)
    assert any(h["contradicting"] for h in rivals)

    v = ws["variants"][0]
    decide = lambda d: client.post(f"/api/variants/{v['id']}/decision", json={"decision": d})
    assert decide("approve").status_code == 409  # not yet exercised in the browser
    assert pass_checks(client, v["id"])["status"] == "validated"
    assert decide("approve").json()["status"] == "approved"
    assert advance(client, run["id"])["waiting_for"] == "participants"
    exp = client.get(f"/api/studies/{sid}/workspace").json()["experiments"][0]
    assert exp["result"]["decision"]["verdict"] == "insufficient"

    sticky = {record(client, sid, smooth(), participant="same-person")["patch"].__len__() for _ in range(3)}
    assert len(sticky) == 1
    for i in range(7):
        s = client.post(f"/api/join/{sid}", json={"participant": f"person{i}", "consent": {"behaviour": True}}).json()
        t = smooth() if s["patch"] else struggling()
        h = {"X-Session-Token": s["token"]}
        client.post(f"/api/sessions/{s['session_id']}/events", headers=h, json={"events": t.events, "now": t.t})
        client.post(f"/api/sessions/{s['session_id']}/complete", headers=h, json={"status": "completed" if s["patch"] else "abandoned", "duration_ms": t.t})
    done = advance(client, run["id"])
    ws = client.get(f"/api/studies/{sid}/workspace").json()
    assert ws["experiments"][0]["result"]["ready"] and ws["experiments"][0]["status"] == "complete"
    assert sum(ws["experiments"][0]["result"]["counts"].values()) == 8
    tested = next(h for h in ws["hypotheses"] if h["id"] == v["hypothesis_id"])
    assert tested["status"] in ("supported", "weakened") and tested["history"]
    assert done["status"] in ("waiting", "done") and done["message"]


def test_regenerate_reject_and_restore(client):
    sid = study(client)
    for _ in range(3):
        record(client, sid, struggling())
    run = client.post(f"/api/studies/{sid}/runs").json()
    advance(client, run["id"])
    v1 = client.get(f"/api/studies/{sid}/workspace").json()["variants"][0]
    pass_checks(client, v1["id"])
    v2 = client.post(f"/api/variants/{v1['id']}/decision", json={"decision": "regenerate"}).json()
    assert v2["version"] == 2 and v2["after"] != v1["after"]
    assert client.post(f"/api/variants/{v2['id']}/decision", json={"decision": "restore"}).status_code == 409
    back = client.post(f"/api/variants/{v1['id']}/decision", json={"decision": "restore"}).json()
    assert back["status"] == "validated"
    state = {v["id"]: v["status"] for v in client.get(f"/api/studies/{sid}/workspace").json()["variants"]}
    assert state[v2["id"]] == "superseded"
    assert client.post(f"/api/variants/{v1['id']}/pull-request").status_code == 503


def test_unapproved_change_cannot_reach_participants(client):
    sid = study(client)
    for _ in range(3):
        record(client, sid, struggling())
    advance(client, client.post(f"/api/studies/{sid}/runs").json()["id"])
    v = client.get(f"/api/studies/{sid}/workspace").json()["variants"][0]
    body = {"participant": "person1", "consent": {"behaviour": True}, "walkthrough_variant": v["id"]}
    assert client.post(f"/api/join/{sid}", json=body).status_code == 409
    assert client.post(f"/api/studies/{sid}/experiments", json={"name": "Too soon", "variant_ids": [v["id"]]}).status_code == 409


def test_export_import_round_trip(client, make_client):
    sid = study(client)
    for _ in range(3):
        record(client, sid, struggling())
    advance(client, client.post(f"/api/studies/{sid}/runs").json()["id"])
    data, before = client.get(f"/api/studies/{sid}/export").json(), client.get(f"/api/studies/{sid}/workspace").json()
    other = make_client()
    assert other.post("/api/studies/import?kind=sample", json=data).status_code == 201
    after = other.get(f"/api/studies/{sid}/workspace").json()
    assert after["study"]["kind"] == "sample"
    assert [h["id"] for h in after["hypotheses"]] == [h["id"] for h in before["hypotheses"]]
    s = after["sessions"][0]["id"]
    d = other.get(f"/api/sessions/{s}/detail").json()
    assert {i for f in d["frictions"] for i in f["event_ids"]} <= {e["id"] for e in d["events"]}
    assert other.post("/api/studies/import", json={"format": "nope"}).status_code == 422


def test_websocket_stream(client):
    sid = study(client)
    s = client.post(f"/api/join/{sid}", json={"participant": "person1", "consent": {"behaviour": True}}).json()
    t = struggling()
    with client.websocket_connect(f"/ws/sessions/{s['session_id']}") as ws:
        ws.send_json({"token": s["token"]})
        assert ws.receive_json() == {"ready": True}
        ws.send_json({"id": 1, "batch": {"events": t.events, "now": t.t}})
        assert ws.receive_json()["result"]["frictions"]
        ws.send_json({"id": 2, "batch": {"events": [{"t": -1, "type": "nope"}], "now": 0}})
        assert ws.receive_json()["error"]


def test_server_serves_the_site_to_the_sealed_frame(make_client, tmp_path, monkeypatch):
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets/a.js").write_text("1")
    (tmp_path / "index.html").write_text("JoyCam")
    (tmp_path.parent / "secret.txt").write_text("no")
    monkeypatch.setenv("JOYCAM_WEB_DIST", str(tmp_path))
    c = make_client()
    assert c.get("/assets/a.js", headers={"Origin": "null"}).headers["access-control-allow-origin"] == "*"
    assert c.get("/app/anything").text == "JoyCam"
    assert c.get("/%2e%2e/secret.txt").text == "JoyCam"
    assert c.get("/api/studies/none").status_code == 404


def test_follow_up_keeps_the_time_of_its_question(monkeypatch):
    import asyncio
    from types import SimpleNamespace as NS

    from joycam import service
    monkeypatch.setattr(service.interviewer, "follow_up", lambda text, depth: "Why?")
    q = NS(id="q", friction_id=None, parent_id=None, t=5000, page="cart", component="", mode="post_task", question="?")
    db = NS(add=lambda o: None, commit=lambda: None)
    assert asyncio.run(service.answer(db, NS(id="s"), q, "answer", "I could not find it", 0)).t == 5000
